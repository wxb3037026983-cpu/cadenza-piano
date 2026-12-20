"""Offline consensus of two machine readings, in printed order before repeat expansion.

The first reading supplies page structure, expression, repeats and score metadata.
Only complete, locally supported rhythmic alternatives can replace a measure.
A failure here leaves both the original input and the first reading untouched.
"""
from collections import Counter, defaultdict
from copy import deepcopy
from fractions import Fraction as Q
from math import lcm
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import zipfile

RHYTHM = {'note', 'backup', 'forward'}
MARKS = {'direction', 'sound', 'harmony'}
ROOT = 'score.musicxml'
CONTAINER = b'''<?xml version="1.0" encoding="utf-8"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
<rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles>
</container>'''


def parse_xml(data):
    if len(data) > 96_000_000 or b'<!ENTITY' in data:
        raise ValueError('Unsupported score')
    root = ET.fromstring(data)
    for node in root.iter():
        node.tag = node.tag.split('}')[-1]
    if root.tag != 'score-partwise' or root.find('part/measure/note/pitch') is None:
        raise ValueError('Missing notes')
    return root


def open_prior(path):
    with zipfile.ZipFile(path) as archive:
        sheet = next(n for n in archive.infolist() if n.filename.lower().endswith(('.xml', '.musicxml'))
                     and not n.filename.upper().startswith('META-INF/') and n.file_size <= 96_000_000)
        return parse_xml(archive.read(sheet))


def save(root, out):
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('META-INF/container.xml', CONTAINER)
        archive.writestr(ROOT, ET.tostring(root, encoding='utf-8', xml_declaration=True))


def reading(start, end):
    files = [f'read{p}.musicxml' for p in range(start, end+1)]
    if len(files) == 1:
        return parse_xml(Path(files[0]).read_bytes())
    from homr.relieur import process_concat
    root, _, _ = process_concat(files)
    return parse_xml(ET.tostring(root, encoding='utf-8'))


def divisions(*scores):
    # Both input streams may change divisions at each new system.
    unit = 1
    for r in scores:
        for node in r.iter('divisions'):
            unit = lcm(unit, int(node.text))
            if not 1 <= unit <= 1000000:
                raise ValueError('Incompatible time grids')
    for r in scores:
        factor = unit
        for item in r.iter():
            if item.tag == 'divisions':
                factor = unit // int(item.text)
                item.text = str(unit)
            elif item.tag in ('duration', 'offset') and item.text:
                ticks = Q(item.text)*factor
                if ticks.denominator != 1:
                    raise ValueError('Non-integer divisions')
                item.text = str(ticks)
    return unit


class Bar:
    def __init__(self, node, state, unit):
        self.xml = node
        self.events = []
        self.directions = []
        self.pitches, self.attacks, self.exact = Counter(), Counter(), Counter()
        self.ends, self.voices = {}, set()
        self.grace = self.unsafe = False
        self.top = pos = on = 0
        self.skips = 0
        self.ties = set()
        self.implicit = node.get('implicit') == 'yes' or node.get('number') == '0'
        for elem in node:
            tag = elem.tag
            if tag == 'attributes':
                if pos:
                    self.unsafe = True
                if elem.find('time') is not None:
                    state['time'] = (int(elem.findtext('time/beats')), int(elem.findtext('time/beat-type')))
                state['staves'] = int(elem.findtext('staves', str(state['staves'])))
            if tag in MARKS:
                self.directions.append((elem, pos + int(elem.findtext('offset', '0'))))
            if tag not in RHYTHM:
                continue
            dt = int(elem.findtext('duration', '0'))
            if tag == 'backup':
                pos -= dt
                if pos < 0:
                    self.unsafe = True
                    pos = 0
            elif tag == 'forward':
                pos += dt
                self.skips += 1
            elif elem.find('grace') is not None:
                self.grace = True
            else:
                if elem.find('chord') is None:
                    on = pos
                    pos += dt
                staff, voice = elem.findtext('staff', '1'), elem.findtext('voice', '1')
                self.ends[staff] = max(self.ends.get(staff, 0), on+dt)
                self.top = max(self.top, on+dt)
                self.voices.add((staff, voice))
                p = elem.find('pitch')
                if p is not None:
                    if dt <= 0:
                        self.unsafe = True
                    note = 12*(1+int(p.findtext('octave'))) + 'C D EF G A B'.index(p.findtext('step')) + int(float(p.findtext('alter','0')))
                    self.pitches[note] += 1
                    self.attacks[on, dt] += 1
                    self.exact[note, on, dt] += 1
                    self.events.append((note, on, dt, staff, elem))
                    for tie in elem.findall('tie') + elem.findall('notations/tied'):
                        self.ties.add((tie.get('type'), voice, note))
            self.top = max(self.top, pos)
        self.time, self.staves = state['time'], state['staves']
        self.length = Q(4*unit*self.time[0], self.time[1])
        self.complete = self.top == self.length and not self.unsafe
        self.short = sum(x < self.length for x in self.ends.values())

    def signature(self):
        return self.time, self.staves


def measures(root, unit):
    state = {'time': (4, 4), 'staves': 1}
    return [Bar(element, state, unit) for element in root.findall('part/measure')]


def intersection(a, b):
    return sum((a & b).values())


def partition_ties(bar):
    # Within a bar, moving two tied heads together is legal. Crossing
    # the boundary requires the exact event to survive in the same voice.
    components, waiting, free = Counter(), {}, set()
    for pitch,on,dt,staff,n in sorted(bar.events, key=lambda e:e[1]):
        key = (pitch,staff,n.findtext('voice','1'))
        tags = {x.get('type') for x in n.findall('tie') + n.findall('notations/tied')}
        if tags.intersection(('stop','continue')):
            pair = waiting.pop(key,None)
            if pair is not None and pair[0] == on:
                components[staff,pitch] += 1
            else:
                free.add(n)
                if pair is not None:
                    free.add(pair[1])
        if tags.intersection(('start','continue')):
            waiting[key] = (on+dt,n)
    free.update(n for _,n in waiting.values())
    return components,free


def transfer_ties(a, b):
    # Never drop a hold across a barline to fix an unrelated voice. An
    # identical event can safely carry over the original tie and notation.
    if not a.ties and not b.ties:
        return True
    inner, across = partition_ties(a)
    new_inner, new_across = partition_ties(b)
    if inner - new_inner:
        return False
    def index(bar):
        return {(pitch,on,d,staff,n.findtext('voice','1')): n for pitch,on,d,staff,n in bar.events}
    prev, fresh = index(a), index(b)
    for key,n in fresh.items():
        if n in new_across and prev.get(key) not in across:
            return False
    for key,n in prev.items():
        if n not in across:
            continue
        other = fresh.get(key)
        if other is None:
            return False
        for tie in n.findall('tie') + n.findall('notations/tied'):
            if tie.tag == 'tie':
                if not any(x.get('type') == tie.get('type') for x in other.findall('tie')):
                    other.insert(list(other).index(other.find('duration'))+1, deepcopy(tie))
            else:
                notation = other.find('notations')
                if notation is None:
                    notation = ET.SubElement(other,'notations')
                if not any(x.get('type') == tie.get('type') for x in notation.findall('tied')):
                    notation.insert(0,deepcopy(tie))
    return True


def pattern(bar):
    return (bar.signature(), tuple(sorted((staff,on,d) for _,on,d,staff,_ in bar.events)))


def choose(a, b, edge, supported=False):
    if a.exact == b.exact and a.top == b.top:
        return False
    if not b.events or not b.complete or a.signature() != b.signature() or a.unsafe:
        return False
    if 0 < a.top < a.length:
        if a.implicit:
            return False
        if edge and not (a.pitches == b.pitches and a.skips > b.skips and
                         len(a.voices) > len(b.voices) and b.xml.find('note/rest') is not None):
            return False  # a genuine pickup should stay short
    if a.grace and not b.grace or not transfer_ties(a,b):
        return False
    match = intersection(a.pitches, b.pitches)
    size = max(len(a.events), len(b.events))
    if not a.events:
        return not a.top and size >= 2
    # Against a broken voice map, allow lost subdivisions to be restored
    # when every observed pitch is accounted for and multiple intact bars
    # from this score independently demonstrate exactly this rhythm.
    if (supported and not a.complete and a.skips > b.skips and
            match == len(a.events) and size <= 2 * match and b.short == 0):
        return True
    if match < .65*size or len(b.events) < .8*len(a.events):
        return False
    # When duration and onset agree, a pitch disagreement alone cannot
    # justify changing the rhythm. Leave it visible in the review report.
    if a.attacks == b.attacks and a.complete:
        return False
    if not a.complete:
        return True
    if b.short > a.short or len(b.voices) > len(a.voices)+1:
        return False
    if b.short < a.short or b.skips < a.skips or len(b.voices) < len(a.voices):
        return True
    # Tie break: a full reading with the same keys in a simpler grid.
    def broken(bar):
        return sum(1 for _,_,d,_,e in bar.events if e.find('time-modification') is not None)
    return a.pitches == b.pitches and broken(b) < broken(a)

def insert_mark(mark, offset):
    item = deepcopy(mark)
    old = item.find('offset')
    if old is not None:
        item.remove(old)
    if offset:
        node = ET.Element('offset')
        node.text = str(offset)
        index = next((i for i, x in enumerate(item) if x.tag in ('staff','voice','sound','listen')), len(item))
        item.insert(index, node)
    return item


def merge_bar(old, new, replace):
    marks = [(m, q) for m, q in old.directions]
    # If a dynamic is already present, never double it or overwrite it.
    has_dynamic = any(m.find('direction-type/dynamics') is not None or m.get('dynamics') for m,q in marks)
    extra = [] if has_dynamic else [(m,q) for m,q in new.directions
                                     if m.find('direction-type/dynamics') is not None and 0 <= q < old.length]
    if not replace and not extra:
        return 0
    if not replace:
        target = next((i for i, n in enumerate(old.xml) if n.tag in RHYTHM), len(old.xml))
        old.xml[target:target] = [insert_mark(m, q) for m, q in extra]
        return len(extra)
    # Keep the original print layout and barlines. Re-anchor expression marks
    # to the new onset when all corresponding heads moved together.
    old_keys, new_keys, shifts = defaultdict(list), defaultdict(list), defaultdict(set)
    for source, keys in ((old,old_keys),(new,new_keys)):
        for pitch,on,d,staff,x in source.events:
            keys[staff,pitch].append((on, x))
    for k, before in old_keys.items():
        after = new_keys.get(k, [])
        if len(before) != len(after):
            continue
        for (p,x),(q,y) in zip(before, after):
            shifts[p].add(q)
            art = x.find('notations/articulations')
            if art is not None and y.find('notations/articulations') is None:
                dst = y.find('notations')
                if dst is None:
                    dst = ET.SubElement(y, 'notations')
                dst.append(deepcopy(art))
    preserved = [x for x in old.xml if x.tag not in RHYTHM | MARKS]
    boundary = next((i for i,x in enumerate(preserved) if x.tag == 'barline' and x.get('location','right') != 'left'),len(preserved))
    result = []
    for m,t in marks:
        if t and len(shifts[t]) == 1:
            t = next(iter(shifts[t]))
        result.append(insert_mark(m, max(0,min(t,new.top))))
    result.extend(insert_mark(m,q) for m,q in extra)
    result.extend(n for n in new.xml if n.tag in RHYTHM)
    old.xml[:] = preserved[:boundary] + result + preserved[boundary:]
    return len(extra)


def describe(indices):
    return '、'.join(str(i) for i in indices[:10]) + (' 等' if len(indices)>10 else '')


def align(left, right):
    if len(left) == len(right):
        return list(zip(left,right)), []
    # A lost barline often creates a 2x or 3x measure. Do not stretch or
    # divide notes. Ignore the fused section ONLY if each sub-bar agrees
    # in meter and its entire pitch multiset with the primary reading.
    if len(left) < len(right):
        return None, []
    pairs, skipped = [], []
    for j, candidate in enumerate(right):
        i = len(pairs)
        if i >= len(left):
            return None, []
        count = candidate.top / candidate.length
        if (count.denominator == 1 and 2 <= count <= 4
                and len(left)-i >= len(right)-j + int(count)-1):
            count = int(count)
            groups = [Counter() for _ in range(count)]
            for pitch, on, dt, _, _ in candidate.events:
                slot = int(on // candidate.length)
                if slot < 0 or slot >= count or on+dt > (slot+1)*candidate.length:
                    return None, []
                groups[slot][pitch] += 1
            if not all(group and group == left[i+k].pitches and left[i+k].signature() == candidate.signature()
                       for k,group in enumerate(groups)):
                return None, []
            pairs.extend((bar,None) for bar in left[i:i+count])
            skipped.extend(range(i+1,i+count+1))
        else:
            pairs.append((left[i],candidate))
    if len(pairs) != len(left):
        return None, []
    return pairs, skipped


def align_omissions(left, right):
    """Monotone inclusion alignment. Only allow gaps in the shorter reading.
    The state is the number of missing bars consumed so far. This bounds
    both time and memory for books, and never edits either input on failure.
    """
    extra = len(right)-len(left)
    if extra <= 0 or extra > min(32,len(left)//4) or len(left) < 6:
        return None
    costs = [0] + [float('inf')]*extra
    trace = []
    for i,a in enumerate(left):
        best = float('inf')
        prev = 0
        row, links = [], []
        for k in range(extra+1):
            if costs[k] < best:
                best,prev = costs[k],k
            b = right[i+k]
            n = len(a.events)+len(b.events)
            agreement = 2*intersection(a.pitches,b.pitches)/n if n else 1
            error = 1-agreement + (.2 if a.exact != b.exact else 0)
            if a.signature()!=b.signature() or i==0 and k:
                error = float('inf')
            row.append(best+error)
            links.append(prev)
        costs = row
        trace.append(links)
    if costs[extra] > .44*len(left):
        return None
    k = extra
    mapping = [None]*len(right)
    for i in range(len(left)-1,-1,-1):
        mapping[i+k] = left[i]
        k = trace[i][k]
    covered = anchors = deficient = 0
    missing = []
    for j,(a,b) in enumerate(zip(mapping,right)):
        if a is None:
            if (j==0 or j==len(mapping)-1 or not b.complete or not b.events or
                b.grace or partition_ties(b)[1] or b.xml.find('barline/repeat') is not None):
                return None
            missing.append(j)
            continue
        overlap = intersection(a.pitches,b.pitches)
        covered += overlap
        anchors += int(a.pitches==b.pitches and bool(a.events))
        deficient += int(len(b.events)>len(a.events) and overlap==len(a.events) and b.complete)
    # Requiring many independent exact anchors and a consistent direction
    # of loss prevents adding spurious bars to an otherwise good score.
    if (anchors < .58*len(left) or covered < .91*sum(len(a.events) for a in left)
            or deficient < 2 or sum(bar.complete for bar in right) < .8*len(right)
            or sum(len(b.events) for b in right) > 1.55*sum(len(a.events) for a in left)):
        return None
    # Each inferred gap must have a reliable anchor on both sides.
    matches = [a is not None and a.pitches == b.pitches and bool(b.events)
               for a,b in zip(mapping,right)]
    if any(not any(matches[max(0,k-5):k]) or not any(matches[k+1:k+6]) for k in missing):
        return None
    return [(a,b) for a,b in zip(mapping,right)]


def staff_material(bar):
    """Ordered attacks on each staff, ignoring duration but retaining chords."""
    rows = defaultdict(lambda: defaultdict(list))
    for pitch, on, _, staff, _ in bar.events:
        rows[staff][on].append(pitch)
    return (bar.signature(), tuple((staff,tuple(tuple(sorted(notes)) for _,notes in
            sorted(attacks.items()))) for staff,attacks in sorted(rows.items())))


def repair_local(prior, left, right, reason):
    """A gap elsewhere in a book must not veto an unambiguous rhythmic repair.

    Anchor on a three-bar window of meter, staff and pitches. Only replace
    an overfull bar, never insert bars, change keys, or stretch pickups.
    Both neighbors must agree in timing and the replacement must fill
    each staff. Ambiguous repeated passages remain untouched.
    """
    if min(len(left),len(right)) < 3:
        return None,reason+'保留常规识别。'
    def windows(bars):
        keys = [staff_material(m) for m in bars]
        for i in range(1,len(bars)-1):
            prev,cur,nxt = bars[i-1:i+2]
            if not (prev.events and nxt.events and cur.events):
                continue
            yield (tuple(keys[i-1:i+2]),frozenset(prev.exact.items()),
                   frozenset(nxt.exact.items())),i
    # Retain only one supported rhythm per window. Repeated passages
    # with DIFFERENT note lengths are not interchangeable.
    pool = {}
    for key,j in windows(right):
        b = right[j]
        if not b.complete or b.short or len(b.ends) != b.staves or b.implicit or b.grace:
            continue
        evidence = (frozenset(b.exact.items()),pattern(b),frozenset(b.ties))
        if key not in pool:
            pool[key] = (evidence,j)
        elif pool[key] is not None and pool[key][0] != evidence:
            pool[key] = None
    changes = []
    for key,i in windows(left):
        a = left[i]
        if (a.top <= a.length or a.implicit or a.unsafe or a.grace
                or not pool.get(key) or not a.pitches):
            continue
        _,j = pool[key]
        b = deepcopy(right[j])
        if not choose(a,b,False):
            continue
        merge_bar(a,b,True)
        changes.append(i+1)
    if not changes:
        return None,reason+'未找到可独立确认的超拍小节，保留常规识别。'
    return prior, (reason+f'按小节前后音符、声部和拍号单独复核，修正 {len(changes)} 个超拍小节'
                   f'（第 {describe(changes)} 小节）。其余部分保留常规识别。')


def combine(prior, candidate):
    if prior is None:
        return candidate, '常规识别未得到完整结果，采用整份 AI 读谱。速度与表情可能缺失。'
    if any(len(r.findall('part')) != 1 for r in [prior,candidate]):
        return None, '声部结构不同，保留常规识别。'
    unit = divisions(prior, candidate)
    left, right = measures(prior,unit), measures(candidate,unit)
    pairs,skipped = align(left,right)
    added = []
    if pairs is None:
        pairs = align_omissions(left,right)
        if pairs is not None:
            added = [i for i,(a,b) in enumerate(pairs,1) if a is None]
            part = prior.find('part')
            part[:] = [a.xml if a is not None else deepcopy(b.xml) for a,b in pairs]
            for i,bar in enumerate(part,1):
                bar.set('number',str(i))
    if pairs is None:
        return repair_local(prior,left,right, f'两份读谱分别有 {len(left)} 和 {len(right)} 小节，未整谱拼接。')
    shared = sum(intersection(a.pitches,b.pitches) for a,b in pairs if a is not None and b is not None)
    if not shared or shared*2 < .70*sum(len(a.events)+len(b.events) for a,b in pairs if a is not None and b is not None):
        return repair_local(prior,left,right,'整谱的小节对齐把握不足。') if not added else (None,'全谱对齐把握不足，保留常规识别。')
    confirmed = Counter(pattern(b) for a,b in pairs if a and b and a.complete and b.complete and
                        a.exact == b.exact and pattern(a) == pattern(b))
    # Small images can turn stems into phantom chord heads. Look for a
    # document-wide excess of identical unisons in the SAME staff/voice.
    def duplicated(bar):
        keys = [(staff,x.findtext('voice','1'),pitch,on,d) for pitch,on,d,staff,x in bar.events]
        return len(set(keys)) < len(keys)
    common = [(a,b) for a,b in pairs if a and b]
    noisy = (sum(duplicated(a) for a,b in common) >= max(3,.1*len(common))
             and not any(duplicated(b) or not b.complete for a,b in common)
             and sum(len(a.events) for a,b in common) > 1.12*sum(len(b.events) for a,b in common)
             and sum(intersection(a.exact,b.exact) for a,b in common) >=
             .88*sum(len(b.events) for a,b in common))
    changed, doubts, dynamics = [], [], 0
    for i,(a,b) in enumerate(pairs,1):
        if a is None or b is None:
            continue
        replace = choose(a,b,i in (1,len(pairs)),confirmed[pattern(b)] >= 2)
        # With confirmed omissions, restore any complete missing voices
        # whose notes include the entire primary reading, with matching time.
        if (added and b.complete and not a.unsafe and not a.grace and
                len(a.events)<len(b.events) and not a.pitches-b.pitches
                and (not a.ties or transfer_ties(a,b))):
            replace = True
        if (noisy and not a.unsafe and not a.grace and not a.ties and not b.ties
                and a.signature()==b.signature() and len(a.events)>len(b.events)>=2
                and (intersection(a.exact,b.exact)>=.75*len(b.events) or not b.pitches-a.pitches)
                and a.xml.find('note/chord') is not None):
            replace = True
        if replace:
            changed.append(i)
        elif a.exact != b.exact:
            doubts.append(i)
        if replace or (a.exact == b.exact and a.complete and b.complete and a.signature()==b.signature()):
            dynamics += merge_bar(a,b,replace)
    report = f'对照 {len(left)-len(skipped)}小节。'
    if skipped:
        report += f'部分小节线读法不同，第 {describe(skipped)}小节保留常规读谱，其后重新对齐。'
    if added:
        report += f'按前后小节对齐，采用较完整读谱中的第 {describe(added)}小节。'
    if changed:
        report += f'按声部、拍数和时值复核后，更新第 {describe(changed)}小节的演奏。'
    if dynamics:
        report += f'补充 {dynamics} 处力度。'
    if doubts:
        report += f'另有 {len(doubts)} 个小节读法不同，保留原结果，建议核对第 {describe(doubts)}小节。'
    elif not changed and not added:
        report += '两种读法的音高、起拍和时值一致。'
    return (prior if changed or dynamics or added else None), report


if __name__ == '__main__':
    first, last = map(int, sys.argv[1:3])
    ai = reading(first, last)
    prior = open_prior('prior.mxl') if Path('prior.mxl').is_file() else None
    result, message = combine(prior, ai)
    if result is not None:
        save(result, 'ai.mxl')
        print('USE', flush=True)
    print('REPORT ' + message, flush=True)
