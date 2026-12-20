# -*- coding: utf-8 -*-
"""Cadenza Scheme A - pure-AI assembly and read-only validation.

This program deliberately has no legacy engine logic and never reads a prior
score or an embedded MusicXML.  homr's per-page MusicXML files are the only
source of notes.  Pages are concatenated in order; the only edits to the music
are the printable measure numbers required to make the pages one score.
Every timing check below uses exact rational arithmetic (fractions.Fraction).
Issues are reported, never repaired: the caller decides whether to allow
automatic playback.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
import traceback
import zipfile
from fractions import Fraction
from pathlib import Path
import xml.etree.ElementTree as ET

SCHEMA = "cadenza.schemeA.report/1"
TOL = Fraction(1, 32)             # quarter-note beats; absorbs XML encoder rounding
MAX_BARS = 10000
MAX_NOTES = 120000
STEP = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
TYPE_BEATS = {"breve": Fraction(8), "whole": Fraction(4), "half": Fraction(2),
              "quarter": Fraction(1), "eighth": Fraction(1, 2),
              "16th": Fraction(1, 4), "32nd": Fraction(1, 8),
              "64th": Fraction(1, 16)}
BOUNDARY = {"light-heavy", "light-light", "heavy-heavy"}
CONTAINER = ('<?xml version="1.0" encoding="UTF-8"?>\n'
             '<container><rootfiles>'
             '<rootfile full-path="score.musicxml" '
             'media-type="application/vnd.recordare.musicxml+xml"/>'
             '</rootfiles></container>')

class ScoreError(Exception):
    """A failure that prevents producing a complete score (no partial play)."""


def say(text):
    try:
        print(text, flush=True)
    except Exception:
        pass


def fraction_text(value: Fraction) -> str:
    if value.denominator == 1:
        return str(value.numerator)
    dec = format(float(value), ".4f").rstrip("0").rstrip(".")
    return dec


def location(meta):
    return "第 %d 页 · 书写第 %s 小节（全谱第 %d 小节）" % (
        meta["page"], meta["number"], meta["index"])


def add_issue(issues, code, meta, message, **detail):
    item = {"code": code, "severity": "review", "page": meta["page"],
            "measure": str(meta["number"]), "localIndex": meta["local"],
            "globalMeasure": meta["index"], "message": location(meta) + "：" + message}
    if detail:
        item["detail"] = detail
    issues.append(item)
    return item


def parse_time(el):
    """Return (quarter-beat Fraction, display string) or (None, reason)."""
    beats_el = el.find("beats")
    den_el = el.find("beat-type")
    if beats_el is None or den_el is None:
        return None, "拍号缺少 beats 或 beat-type"
    try:
        bits = (beats_el.text or "").strip().split("+")
        beats = sum(int(bit) for bit in bits)
        den = int((den_el.text or "").strip())
    except Exception:
        return None, "拍号不是可解析的整数"
    if not (1 <= beats <= 64) or den not in (1, 2, 4, 8, 16, 32, 64):
        return None, "拍号超出可核对的范围"
    return Fraction(beats * 4, den), "%d/%d" % (beats, den)


def strip_namespaces(root):
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    return root


def load_pages(directory: Path, start: int, total: int):
    roots, page_parts, page_counts = [], [], []
    for page in range(start, total + 1):
        path = directory / ("read%d.musicxml" % page)
        if not path.is_file():
            raise ScoreError("缺少第 %d 页的纯 AI 原始读谱，未完成，不生成可演奏谱。" % page)
        try:
            root = strip_namespaces(ET.parse(str(path)).getroot())
        except Exception:
            raise ScoreError("第 %d 页的纯 AI 原始读谱不是有效的 MusicXML，未完成。" % page)
        if root.tag != "score-partwise":
            raise ScoreError("第 %d 页的纯 AI 原始读谱不是 score-partwise 结构，未完成。" % page)
        parts = root.findall("part")
        if not parts:
            raise ScoreError("第 %d 页没有读到任何分谱，未完成。" % page)
        counts = [len(p.findall("measure")) for p in parts]
        if min(counts) <= 0:
            raise ScoreError("第 %d 页有分谱不含小节，未完成。" % page)
        if len(set(counts)) != 1:
            raise ScoreError("第 %d 页各分谱的小节数不一致，无法可靠拼接，未完成。" % page)
        roots.append(root)
        page_parts.append(parts)
        page_counts.append(counts[0])
    base_count = len(page_parts[0])
    for i, parts in enumerate(page_parts[1:], 1):
        page = start + i
        if len(parts) != base_count:
            raise ScoreError("第 %d 页读到 %d 个分谱，与第 %d 页的 %d 个不一致，无法可靠拼接，未完成。" %
                             (page, len(parts), start, base_count))
    return roots, page_parts, page_counts


def assemble(directory: Path, start: int, total: int, roots, page_parts, page_counts):
    base = copy.deepcopy(roots[0])
    base_parts = base.findall("part")
    for bp in base_parts:
        for measure in list(bp.findall("measure")):
            bp.remove(measure)
    metas = []
    g = 0
    for page, parts in zip(range(start, total + 1), page_parts):
        measures_by_part = [p.findall("measure") for p in parts]
        for j in range(page_counts[page - start]):
            g += 1
            raw0 = measures_by_part[0][j]
            raw_number = (raw0.get("number") or str(j + 1)).strip() or str(j + 1)
            printing = raw0.find("print")
            new_system = bool(printing is not None and (
                printing.get("new-system") == "yes" or printing.get("new-page") == "yes"))
            metas.append({"index": g, "page": page, "local": j + 1, "number": raw_number,
                          "implicit": raw0.get("implicit") == "yes" or raw0.get("number") == "0",
                          "newSystem": new_system})
            for pi, bp in enumerate(base_parts):
                nm = copy.deepcopy(measures_by_part[pi][j])
                nm.set("number", str(g))   # single printable edit: continuous bar numbering
                bp.append(nm)
    return base, metas


def _sub(parent, tag, text=None, **attrs):
    el = ET.SubElement(parent, tag, attrs)
    if text is not None:
        el.text = str(text)
    return el


def _print_tempo(measure, bpm):
    """Write a printed metronome mark, never a guessed playback tempo."""
    d = _sub(measure, "direction", placement="above")
    dt = _sub(d, "direction-type")
    met = _sub(dt, "metronome")
    _sub(met, "beat-unit", "quarter")
    _sub(met, "per-minute", str(int(bpm)))
    _sub(d, "sound", tempo=str(int(bpm)))
    return d


def _print_words(measure, text, role=None, staff=None):
    d = _sub(measure, "direction", placement="above")
    dt = _sub(d, "direction-type")
    _sub(dt, "words", text)
    if staff:
        _sub(d, "staff", str(int(staff)))
    return d


def _print_wedge(measure, kind, staff=None):
    d = _sub(measure, "direction", placement="above")
    dt = _sub(d, "direction-type")
    _sub(dt, "wedge", type=kind)
    if staff:
        _sub(d, "staff", str(int(staff)))
    return d


def _print_dynamic(measure, symbol, staff=None):
    """Write a dynamic recovered by the independent printed-symbol OCR."""
    d = _sub(measure, "direction", placement="below")
    dt = _sub(d, "direction-type")
    dyn = _sub(dt, "dynamics")
    _sub(dyn, str(symbol))
    if staff:
        _sub(d, "staff", str(int(staff)))
    return d


def _place_measure_start(measure, el):
    """Put a direction before the notes so its musical onset is the barline."""
    measure.remove(el)
    i = 0
    while i < len(measure) and measure[i].tag in (
            "attributes", "print", "barline", "direction", "sound"):
        i += 1
    measure.insert(i, el)


def _has_ending(measure, typ, number):
    for bl in measure.findall("barline"):
        for e in bl.findall("ending"):
            nums = [int(x) for x in re.findall(r"\d+", e.get("number") or "")]
            if (e.get("type") or "") == typ and number in nums:
                return True
    return False


def _print_ending(measure, typ, number):
    if _has_ending(measure, typ, number):
        return False
    bl = _sub(measure, "barline", location="right")
    _sub(bl, "ending", number=str(int(number)), type=typ)
    return True


def attach_printed_marks(directory, start, total, metas, base):
    """Attach independently extracted printed marks to the assembled score.

    This edits only directions and restores an explicitly bracketed volta
    start when the OMR stream supplied its stop and its second ending.  It
    never changes pitches, durations, rests, beams or a time signature.
    """
    docs = {}
    for page in range(start, total + 1):
        path = directory / ("read%d.marks.json" % page)
        if not path.is_file():
            docs[page] = None
            continue
        try:
            docs[page] = json.loads(path.read_text(encoding="utf-8"))
            if docs[page].get("schema") != "cadenza.schemeA.marks/1":
                docs[page] = None
        except Exception:
            docs[page] = None
    out = {"tempo": 0, "tempoWords": 0, "words": 0, "wedges": 0, "voltas": 0,
           "voltaStartsRestored": 0, "missing": [], "warnings": [],
           "routes": {"dc": [], "fine": []}}
    first = base.findall("part")[0].findall("measure")
    by_local = {(m["page"], m["local"]): m["index"] - 1 for m in metas}
    for page in range(start, total + 1):
        d = docs.get(page)
        if d is None:
            out["missing"].append(page)
            continue
        out["warnings"].extend(str(x) for x in d.get("warnings", []))
        seen_tempo = set()
        for it in d.get("tempo", []):
            try:
                bpm = int(it.get("bpm"))
                k = by_local.get((page, int(it.get("local"))))
            except Exception:
                continue
            if k is None or not (20 <= bpm <= 400) or (k, bpm) in seen_tempo:
                continue
            if it.get("unit") not in (None, "quarter") or it.get("dotted"):
                out["warnings"].append("unsupported-tempo-unit:" + str(it.get("raw", ""))[:40])
                continue
            seen_tempo.add((k, bpm))
            _place_measure_start(first[k], _print_tempo(first[k], bpm))
            out["tempo"] += 1
        for it in d.get("words", []):
            try:
                k = by_local.get((page, int(it.get("local"))))
            except Exception:
                continue
            text = str(it.get("text", "")).strip()
            if k is None or not text:
                continue
            role = it.get("role")
            _place_measure_start(first[k], _print_words(first[k], text[:240], role))
            out["words"] += 1
            if role == "tempo":
                out["tempoWords"] += 1
            if role == "dc":
                out["routes"]["dc"].append(k + 1)
            elif role == "fine":
                out["routes"]["fine"].append(k + 1)
        for it in d.get("wedges", []):
            try:
                a = by_local.get((page, int(it.get("localStart"))))
                z = by_local.get((page, int(it.get("localEnd"))))
                typ = it.get("type")
            except Exception:
                continue
            if a is None or z is None or typ not in ("crescendo", "diminuendo"):
                continue
            if z < a:
                z = a
            staff = it.get("staff")
            _place_measure_start(first[a], _print_wedge(first[a], typ, staff))
            _print_wedge(first[z], "stop", staff)
            out["wedges"] += 1
        for it in d.get("voltas", []):
            try:
                a = by_local.get((page, int(it.get("localStart"))))
                z = by_local.get((page, int(it.get("localEnd"))))
                num = int(it.get("number"))
            except Exception:
                continue
            if a is None or z is None or z < a or not (1 <= num <= 16):
                continue
            # A bracket is meaningful only across contiguous measures of this
            # page.  Add missing start/stop ONLY from an explicitly read
            # printed bracket; never infer a start from a repeated barline.
            if any(metas[j]["page"] != page for j in range(a, z + 1)):
                out["warnings"].append("volta-crosses-page:" + str(num))
                continue
            if _print_ending(first[a], "start", num):
                out["voltaStartsRestored"] += 1
            _print_ending(first[z], "stop", num)
            out["voltas"] += 1
    return out, docs


def apply_ocr_dynamics(base, docs, metas, printed):
    """Conservative OCR cross-check of homr's printed dynamic letters.

    homr sometimes misses a small p glued to ``dol.``/``cresc.`` or reads that
    glyph as ``f``.  Only two unambiguous cases are acted on: OCR supplies a
    dynamic in a measure that has none, or an OCR *compound* token (for
    example ``pdol.``, whose letters are attached to the following word)
    contradicts a single homr dynamic.  Pure OCR tokens never delete or
    replace a homr mark.  This changes no pitch or duration.
    """
    first = base.findall("part")[0].findall("measure")
    by_local = {(m["page"], m["local"]): m["index"] - 1 for m in metas}
    allowed = {"pppp", "ppp", "pp", "mp", "mf", "ff", "fff", "ffff",
               "fp", "sfz", "sfp", "sf", "fz", "pf", "p", "f"}
    added = corrected = 0
    for page in sorted(docs):
        d = docs.get(page)
        if not d:
            continue
        groups = {}
        for it in d.get("dynamics", []) or []:
            try:
                k = by_local.get((page, int(it.get("local"))))
            except Exception:
                continue
            sym = str(it.get("symbol", ""))
            if k is not None and sym in allowed:
                groups.setdefault(k, []).append(it)
        for k, items in groups.items():
            measure = first[k]
            existing = []
            for direction in measure.findall("direction"):
                dt = direction.find("direction-type")
                if dt is None:
                    continue
                dyn = dt.find("dynamics")
                if dyn is None:
                    continue
                for child in list(dyn):
                    if isinstance(child.tag, str) and child.tag in allowed:
                        existing.append(child)
            candidates = {str(x.get("symbol")) for x in items}
            if not existing:
                if len(candidates) == 1:
                    best = max(items, key=lambda x: (float(x.get("confidence", 0)),
                                                     bool(x.get("compound"))))
                    _place_measure_start(
                        measure, _print_dynamic(measure, best["symbol"], best.get("staff")))
                    added += 1
                continue
            old = {x.tag for x in existing}
            if len(old) != 1 or len(candidates) != 1:
                continue
            new = next(iter(candidates))
            if new in old:
                continue
            strong = [x for x in items if x.get("symbol") == new and x.get("compound")
                      and float(x.get("confidence", 0)) >= 0.90]
            if not strong:
                continue
            for child in existing:
                child.tag = new
            corrected += 1
    printed["dynamicsAdded"] = added
    printed["dynamicsCorrected"] = corrected
    return added, corrected


def analyze_part(part, metas, page_stats, stats, issues, measure_pitched):
    div = None
    meter = None             # (Fraction quarter beats, "3/4")
    meter_seen = False
    last = Fraction(0)
    for measure, meta in zip(part.findall("measure"), metas):
        page = meta["page"]
        pg = page_stats[page]
        q = Fraction(0)
        top = Fraction(0)
        last = Fraction(0)
        oor = []
        pitched_here = 0
        for ch in list(measure):
            tag = ch.tag
            if tag == "attributes":
                dtext = ch.findtext("divisions")
                if dtext is not None:
                    try:
                        dval = int(dtext.strip())
                        if dval <= 0:
                            raise ValueError("non-positive")
                        div = dval
                    except Exception:
                        add_issue(issues, "divisions-invalid", meta,
                                  "divisions 不是正整数，无法确定时值单位。", text=str(dtext))
                stext = ch.findtext("staves")
                if stext is not None:
                    try:
                        pg["staves"] = max(pg["staves"], int(stext.strip()))
                    except Exception:
                        add_issue(issues, "staves-invalid", meta,
                                  "staves 不是整数，分谱布局可能不准确。", text=str(stext))
                t = ch.find("time")
                if t is not None:
                    value, label = parse_time(t)
                    if value is None:
                        add_issue(issues, "time-invalid", meta, label + "；保留上一有效拍号，请核对原谱。")
                    else:
                        old = meter[1] if meter is not None else None
                        meter = (value, label)
                        stats["timeElements"] += 1
                        if old is not None and old != label:
                            stats["timeChanges"] += 1
                        if label not in stats["timeSignatures"]:
                            stats["timeSignatures"].append(label)
                        meter_seen = True
            elif tag in ("backup", "forward"):
                dt = ch.findtext("duration")
                if div is None:
                    raise ScoreError("%s：缺少 divisions，无法用有理数核对时值，未完成。" % location(meta))
                try:
                    duration = int((dt or "").strip())
                    if duration < 0:
                        raise ValueError("negative")
                except Exception:
                    add_issue(issues, "cursor-duration-invalid", meta,
                              "%s 的 duration 不是非负整数，游标未推进。" % tag)
                    continue
                delta = Fraction(duration, div)
                if tag == "backup":
                    if q - delta < 0:
                        add_issue(issues, "cursor-below-zero", meta,
                                  "backup 越过小节开头，声部时间游标回到 0 后继续核对。",
                                  before=str(q), back=str(delta))
                    q = max(Fraction(0), q - delta)
                else:
                    q += delta
                top = max(top, q)
            elif tag == "note":
                is_grace = ch.find("grace") is not None
                is_chord = ch.find("chord") is not None
                rest = ch.find("rest")
                pitch = ch.find("pitch")
                is_rest = rest is not None
                if is_grace:
                    stats["graceNotes"] += 1
                    pg["graceNotes"] += 1
                    continue
                if is_chord:
                    stats["chordNotes"] += 1
                if len(list(ch.findall("dot"))) > 0:
                    stats["dottedNotes"] += 1
                if ch.find("time-modification") is not None:
                    stats["tupletNotes"] += 1
                tie_types = set()
                for tt in ch.findall("tie"):
                    tie_types.add(tt.get("type") or "")
                for notations in ch.findall("notations"):
                    for tt in notations.findall("tied"):
                        tie_types.add(tt.get("type") or "")
                if "start" in tie_types or "continue" in tie_types:
                    stats["tieStarts"] += 1
                if "stop" in tie_types or "continue" in tie_types:
                    stats["tieStops"] += 1
                # Timing is read from divisions/duration.  A missing duration
                # falls back only to flag it and to mirror the player's type
                # inference so one unknown note cannot hide following errors.
                dd = None
                dt = ch.findtext("duration")
                if dt is not None and dt.strip():
                    try:
                        duration = int(dt.strip())
                        if duration < 0:
                            raise ValueError("negative")
                        if div is None:
                            raise ScoreError("%s：缺少 divisions，无法用有理数核对时值，未完成。" % location(meta))
                        dd = Fraction(duration, div) if duration > 0 else None
                    except ScoreError:
                        raise
                    except Exception:
                        dd = None
                if dd is None:
                    if is_rest and rest.get("measure") == "yes" and meter is not None:
                        dd = meter[0]
                        add_issue(issues, "missing-duration", meta,
                                  "全小节休止缺少 duration，按当前拍号视为整小节休止。")
                    else:
                        typ = (ch.findtext("type") or "").strip()
                        dd = TYPE_BEATS.get(typ, Fraction(1)) * (Fraction(3, 2) if ch.find("dot") is not None else 1)
                        add_issue(issues, "missing-duration", meta,
                                  "有音符缺少 duration，已仅按其 type 记录供核对，请检查该音时值。",
                                  type=typ or None)
                onset = last if is_chord else q
                if not is_chord:
                    last = q
                    q += dd
                    top = max(top, q)
                else:
                    top = max(top, last + dd)
                is_pitched = (pitch is not None and not is_rest and
                              ch.find("cue") is None and ch.get("play") != "no")
                if is_pitched:
                    step = (pitch.findtext("step") or "").strip()
                    octave_text = pitch.findtext("octave")
                    try:
                        octave = int((octave_text or "").strip())
                        alter = float((pitch.findtext("alter") or "0").strip())
                        if step not in STEP:
                            raise ValueError("step")
                        midi = int(12 * (octave + 1) + STEP[step] + alter + 0.5)
                    except Exception:
                        add_issue(issues, "pitch-invalid", meta,
                                  "读到一个音高字段不完整的音符，请核对这一处。")
                        midi = None
                    if midi is not None:
                        pitched_here += 1
                        stats["pitchedNotes"] += 1
                        pg["pitchedNotes"] += 1
                        if 21 <= midi <= 108:
                            stats["soundingNotes"] += 1
                            pg["soundingNotes"] += 1
                        else:
                            stats["outOfRangeNotes"] += 1
                            pg["outOfRangeNotes"] += 1
                            oor.append({"midi": midi, "onsetBeats": fraction_text(onset)})
                elif is_rest:
                    stats["rests"] += 1
        measure_pitched[meta["index"] - 1] += pitched_here
        # Keep the first part's rational written length for the shared
        # complementary-bar check below.  This is evidence only, not a score
        # rewrite and not serialized in features.
        if meta["index"] not in stats.setdefault("_tops", {}):
            stats["_tops"][meta["index"]] = (str(top), str(meter[0]) if meter else None)
        if top == 0:
            add_issue(issues, "empty-measure", meta,
                      "该书写小节没有读到任何可计时的音符或休止，可能是异常留白。",
                      actualBeats="0")
        else:
            if meter is None:
                if not stats["_missingMeter"]:
                    stats["_missingMeter"] = True
                    add_issue(issues, "missing-meter", meta,
                              "此前没有读到有效拍号，无法校对此后小节的拍数，请核对原谱。")
            else:
                nominal, label = meter
                if top > nominal + TOL:
                    add_issue(issues, "overfull", meta,
                              "书写小节时值 %s 拍，拍号 %s 应为 %s 拍（超出 %s 拍）；只报告，不改写音符。" %
                              (fraction_text(top), label, fraction_text(nominal),
                               fraction_text(top - nominal)),
                              actualBeats=fraction_text(top), expectedBeats=fraction_text(nominal),
                              excessBeats=fraction_text(top - nominal), meter=label)
                elif top < nominal - TOL:
                    if meta["index"] == len(metas) and meta["index"] != 1:
                        stats["finalShortMeasures"] += 1
                    elif meta["index"] == 1:
                        stats["pickupMeasures"].append({"page": meta["page"], "measure": meta["number"],
                                                         "globalMeasure": meta["index"]})
                    elif meta["implicit"]:
                        stats["implicitMeasures"] += 1
                    else:
                        add_issue(issues, "underfull", meta,
                                  "书写小节时值 %s 拍，拍号 %s 应为 %s 拍（少 %s 拍）；只报告，不改写或补音。" %
                                  (fraction_text(top), label, fraction_text(nominal),
                                   fraction_text(nominal - top)),
                                  actualBeats=fraction_text(top), expectedBeats=fraction_text(nominal),
                                  shortfallBeats=fraction_text(nominal - top), meter=label)
        if oor:
            add_issue(issues, "out-of-range", meta,
                      "读到 %d 个超出 A0–C8（MIDI 21–108）的钢琴音高，会自动播放时丢失，请核对谱号与加线。" % len(oor),
                      notes=oor)


def repeat_rows(part, metas):
    rows = []
    ending = None
    next_start = False
    for measure, meta in zip(part.findall("measure"), metas):
        row = {"forward": next_start, "repeat": 0, "boundary": False,
               "ending": None, "size": len(list(measure.iter("note")))}
        next_start = False
        for ch in list(measure):
            if ch.tag != "barline":
                continue
            side = ch.get("location")
            style = (ch.findtext("bar-style") or "").strip()
            if style in BOUNDARY:
                target = (rows[-1] if rows else None) if side == "left" else row
                if target is not None:
                    target["boundary"] = True
            rep = ch.find("repeat")
            if rep is not None:
                direction = rep.get("direction")
                if direction == "forward":
                    if side == "right":
                        next_start = True
                    else:
                        row["forward"] = True
                elif direction == "backward":
                    target = (rows[-1] if rows else None) if side == "left" else row
                    if target is not None:
                        m = re.search(r"\d+", rep.get("times") or "")
                        times = int(m.group()) if m else 2
                        target["repeat"] = max(1, min(12, times or 2))
            end = ch.find("ending")
            if end is not None:
                nums = [int(x) for x in re.findall(r"\d+", end.get("number") or "")]
                if end.get("type") == "start":
                    ending = nums
                else:
                    row["ending"] = ending or nums
                    ending = None
        row["ending"] = row["ending"] or ending
        if row["repeat"] or row["boundary"]:
            ending = None
        rows.append(row)
    return rows


def check_repeats(parts_rows, metas, issues, stats, routes=None):
    count = len(metas)
    marks = []
    for i in range(count):
        items = [rows[i] for rows in parts_rows if i < len(rows)]
        ending = next((x["ending"] for x in items if x.get("ending")), None)
        marks.append({"forward": any(x["forward"] for x in items),
                      "times": max((x["repeat"] for x in items), default=0),
                      "boundary": any(x["boundary"] for x in items),
                      "ending": ending, "size": sum(x["size"] for x in items)})
    starts, loops, new_issues = [], [], []
    implicit = 0
    inferred_marks = []
    i = 0
    while i < count:
        m = marks[i]
        if m["forward"]:
            starts.append(i)
        if m["times"]:
            explicit = bool(starts)
            start = starts.pop() if explicit else implicit
            if not explicit and start > 0:
                inferred_marks.append(i)
            loop = {"start": start, "end": i, "times": m["times"], "pass": 1}
            loops.append(loop)
            m["loop"] = loop
            j = i
            while j >= start and marks[j].get("ending") and "owner" not in marks[j]:
                marks[j]["owner"] = loop
                j -= 1
            implicit = i + 1
            j = i + 1
            while j < count and marks[j].get("ending") and (1 not in marks[j]["ending"]) and not marks[j]["forward"]:
                marks[j]["post"] = loop
                implicit = j + 1
                j += 1
        elif m["boundary"]:
            implicit = i + 1
        i += 1
    # A backward repeat with no forward sign is an ordinary return to the
    # beginning.  Keep the player's documented inferred start, but do not
    # turn this legal notation into a review blocker or invent a new range.
    stats["inferredRepeatStarts"] = len(inferred_marks)
    for s in starts:
        add_issue(new_issues, "repeat-unclosed", metas[s],
                  "起始反复没有读到对应的终点，自动演奏会按原顺序继续；请核对反复记号。")
    for i, m in enumerate(marks):
        if m.get("ending") and "owner" not in m and "post" not in m:
            add_issue(new_issues, "ending-unpaired", metas[i],
                      "结尾反复括号未能配对，自动演奏会按原顺序保留这些小节；请核对括号编号。")
    order = 0
    visits = [0] * count
    size = 0
    overflow = False
    routes = routes or {}
    dc_marks = set(int(x) for x in routes.get("dc", []) if 1 <= int(x) <= count)
    fine_marks = sorted(int(x) for x in routes.get("fine", []) if 1 <= int(x) <= count)
    hit_dc = False
    returned = False
    i = 0
    while i < count:
        m = marks[i]
        owner = m.get("owner")
        post = m.get("post")
        pass_number = owner["pass"] if owner is not None else (post["times"] if post is not None else None)
        ending = m.get("ending")
        if pass_number is None or (ending and pass_number in ending):
            order += 1
            size += m["size"]
        visits[i] += 1
        if visits[i] > 24 or order > MAX_BARS or size > MAX_NOTES:
            overflow = True
            break
        if m.get("loop"):
            loop = m["loop"]
            if loop["pass"] < loop["times"]:
                loop["pass"] += 1
                i = loop["start"]
                continue
            loop["pass"] = 1
        if (i + 1) in dc_marks and fine_marks and not hit_dc:
            hit_dc = True
            returned = True
            break
        i += 1
    if returned and not overflow:
        # D.C. ... al Fine: replay from bar 1 without unfolding the repeats
        # already completed on the first pass, stopping after the Fine bar.
        for j in range(0, fine_marks[0]):
            order += 1
            size += marks[j]["size"]
            visits[j] += 1
            if visits[j] > 24 or order > MAX_BARS or size > MAX_NOTES:
                overflow = True
                break
        stats["returnToFine"] = True
        stats["fineMeasure"] = fine_marks[0]
    elif hit_dc and not fine_marks:
        pass
    if dc_marks and not fine_marks:
        add_issue(new_issues, "route-missing-fine", metas[min(dc_marks) - 1],
                  "读到 D.C. 返始标记，但没有读到明确的 Fine 终点；未猜测回跳范围，按印刷顺序演奏，请核对路线。")
    elif dc_marks and fine_marks and not returned and not overflow:
        add_issue(new_issues, "route-not-reached", metas[min(dc_marks) - 1],
                  "读到 D.C./Fine，但反复展开没有到达 D.C. 位置；请核对反复与返始路线。")
    if overflow:
        add_issue(new_issues, "repeat-overflow", metas[min(i, count - 1)],
                  "反复展开超过安全范围，自动演奏会按印刷顺序演奏全谱、每小节一次；请核对嵌套反复。")
    for item in new_issues:
        issues.append(item)
    stats["repeatLoops"] = len(loops)
    stats["expandedMeasures"] = count if overflow else order
    stats["_repeatIssues"] = len(new_issues)


def apply_complementary_bars(metas, parts_rows, issues, stats):
    """Accept a split bar only when adjacent, same-system pieces sum exactly.

    This mirrors the player's shared pairing rule.  It never stretches a note:
    the two written lengths already add to the current meter and there is a
    printed repeat/boundary at the first fragment.  A new system is a hard
    boundary, which keeps genuinely short bars visible for review.
    """
    found = []
    for i in range(len(metas) - 1):
        a, b = metas[i], metas[i + 1]
        if a["page"] != b["page"] or b.get("newSystem"):
            continue
        rows = [p[i] for p in parts_rows if i < len(p)]
        if not any(r.get("repeat") or r.get("boundary") for r in rows):
            continue
        ta = stats.get("_tops", {}).get(a["index"])
        tb = stats.get("_tops", {}).get(b["index"])
        if not ta or not tb or ta[1] is None or ta[1] != tb[1]:
            continue
        try:
            da, db, nominal = Fraction(ta[0]), Fraction(tb[0]), Fraction(ta[1])
        except Exception:
            continue
        if da <= 0 or db <= 0 or da >= nominal or db >= nominal or da + db != nominal:
            continue
        found.append({"fromGlobal": a["index"], "toGlobal": b["index"],
                      "firstBeats": str(da), "secondBeats": str(db),
                      "meterBeats": str(nominal)})
        metas[i]["implicit"] = True
        metas[i + 1]["implicit"] = True
    if not found:
        stats["complementaryBars"] = 0
        return
    covered = set()
    for pair in found:
        covered.add(pair["fromGlobal"])
        covered.add(pair["toGlobal"])
    issues[:] = [x for x in issues if not (
        x.get("code") in ("underfull", "overfull") and
        x.get("globalMeasure") in covered)]
    stats["implicitMeasures"] += len(found) * 2
    stats["complementaryBars"] = len(found)
    stats["complementaryPairs"] = found


def count_dynamics(base):
    return sum(1 for _ in base.iter("dynamics"))


def build(directory: Path, start: int, total: int, json_out: str, text_out: str,
          mxl_out: str, telemetry_path: str, emit_meta=None):
    for name in (json_out, text_out, mxl_out, "ai-error.txt"):
        try:
            (directory / name).unlink()
        except FileNotFoundError:
            pass
    roots, page_parts, page_counts = load_pages(directory, start, total)
    base, metas = assemble(directory, start, total, roots, page_parts, page_counts)
    printed, mark_docs = attach_printed_marks(directory, start, total, metas, base)
    apply_ocr_dynamics(base, mark_docs, metas, printed)
    data = ET.tostring(base, encoding="utf-8", xml_declaration=True)
    with zipfile.ZipFile(str(directory / mxl_out), "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("META-INF/container.xml", CONTAINER)
        zf.writestr("score.musicxml", data)

    page_stats = {}
    for page, count in zip(range(start, total + 1), page_counts):
        page_stats[page] = {"page": page, "parts": len(page_parts[page - start]), "staves": 1,
                            "measures": count, "pitchedNotes": 0, "soundingNotes": 0,
                            "outOfRangeNotes": 0, "graceNotes": 0}
    for pi, part in enumerate(base.findall("part")):
        s = page_stats[start + 0]
        # staves is an attribute in the page streams; take the maximum seen in
        # each page before analysis so an attribute-less later page inherits.
        for page in range(start, total + 1):
            raw = page_parts[page - start][pi]
            for at in raw.iter("attributes"):
                st = at.findtext("staves")
                if st is not None:
                    try:
                        page_stats[page]["staves"] = max(page_stats[page]["staves"], int(st.strip()))
                    except Exception:
                        pass

    stats = {"timeElements": 0, "timeSignatures": [], "timeChanges": 0,
             "pickupMeasures": [], "implicitMeasures": 0, "finalShortMeasures": 0,
             "pitchedNotes": 0, "soundingNotes": 0, "outOfRangeNotes": 0,
             "graceNotes": 0, "rests": 0, "chordNotes": 0, "dottedNotes": 0,
             "tupletNotes": 0, "tieStarts": 0, "tieStops": 0,
             "repeatLoops": 0, "expandedMeasures": 0, "_missingMeter": False}
    issues = []
    measure_pitched = [0] * len(metas)
    for part in base.findall("part"):
        analyze_part(part, metas, page_stats, stats, issues, measure_pitched)
    parts_rows = [repeat_rows(p, metas) for p in base.findall("part")]
    apply_complementary_bars(metas, parts_rows, issues, stats)

    # Consecutive silent written measures (two or more) are suspicious, even
    # if each one happens to look rhythmically complete.
    run_start = None
    for i in range(len(measure_pitched) + 1):
        silent = i < len(measure_pitched) and measure_pitched[i] == 0
        if silent and run_start is None:
            run_start = i
        if not silent and run_start is not None:
            length = i - run_start
            if length >= 2:
                a, b = metas[run_start], metas[i - 1]
                msg = ("连续 %d 个书写小节未读到任何可发声的音符（第 %d 页第 %s 小节至第 %d 页第 %s 小节），"
                       "可能是漏读或异常留白；请核对原谱。" %
                       (length, a["page"], a["number"], b["page"], b["number"]))
                add_issue(issues, "silent-run", a, msg, length=length,
                          fromGlobal=a["index"], toGlobal=b["index"],
                          fromPage=a["page"], toPage=b["page"])
            run_start = None

    check_repeats(parts_rows, metas, issues, stats, printed.get("routes"))
    dyn = count_dynamics(base)
    tempo_marks = sum(1 for s in base.iter("sound") if s.get("tempo"))
    metronome = sum(1 for _ in base.iter("metronome"))
    stats.update({"dynamics": dyn, "tempoMarks": tempo_marks, "metronomeMarks": metronome})
    for page in page_stats.values():
        page["parts"] = len(page_parts[page["page"] - start])
    # Global measure span for each page (used by the UI/evidence).
    for page in page_stats.values():
        gs = [m["index"] for m in metas if m["page"] == page["page"]]
        page["globalFrom"], page["globalTo"] = gs[0], gs[-1]
        page["rawMeasureNumbers"] = [m["number"] for m in metas if m["page"] == page["page"]]

    # Merge runner-provided provenance (devices, wall time, attempts, hashes).
    runtime = {"requested": None, "devices": [], "fallbacks": 0, "retriedPages": [],
               "totalElapsedMs": None, "pageRuns": []}
    tp = directory / telemetry_path
    if tp.is_file():
        try:
            tele = json.loads(tp.read_text(encoding="utf-8"))
        except Exception:
            tele = {}
        by_page = {int(x.get("page", 0)): x for x in tele.get("pages", [])}
        for pstat in page_stats.values():
            pdata = by_page.get(pstat["page"])
            if not pdata:
                continue
            for key in ("requested", "device", "fallback", "fallbackReason", "elapsedMs",
                        "attempts", "rawSha256", "rawBytes"):
                if key in pdata:
                    pstat[key] = pdata[key]
        runtime["requested"] = tele.get("requested")
        runtime["devices"] = tele.get("devices", [])
        runtime["fallbacks"] = tele.get("fallbacks", 0)
        runtime["retriedPages"] = tele.get("retriedPages", [])
        runtime["totalElapsedMs"] = tele.get("totalElapsedMs")
        runtime["pageRuns"] = tele.get("pageRuns", [])

    status = "review" if issues else "playable"
    if status == "playable":
        head = "纯 AI 直接识谱完成：%d 页，%d 个分谱，%d 个书写小节；拍号、书写时值与反复标记的基础核对通过。" % (
            total - start + 1, len(page_parts[0]), len(metas))
    else:
        head = "需复核，未自动演奏：%d 页，%d 个书写小节；发现 %d 处需要确认（只报告，未改写音符或拍号）。" % (
            total - start + 1, len(metas), len(issues))
    shown = issues[:8]
    if issues:
        head += " " + " ".join(("• " + x["message"]) for x in shown)
        if len(issues) > len(shown):
            head += " ……另有 %d 处，见 ai-report.json。" % (len(issues) - len(shown))
    if runtime["devices"]:
        devs = "、".join("GPU" if d == "gpu" else "CPU" for d in runtime["devices"])
        head += " 实际设备：%s。" % devs
        if runtime["fallbacks"]:
            head += " 其中 %d 页设备受限，已按同模型 CPU 重试并完成。" % runtime["fallbacks"]
        if runtime["totalElapsedMs"] is not None:
            head += " 读取与校验耗时 %.1f 秒。" % (runtime["totalElapsedMs"] / 1000.0)
    if dyn == 0:
        head += " 未读到力度记号。"
    else:
        head += " 保留谱面力度记号 %d 处。" % dyn
    if metronome == 0 and printed.get("tempoWords", 0) == 0:
        head += " 未读到明确节拍器或速度词，界面缺省 96 BPM 仅为占位，不是谱面要求。"
    elif metronome == 0:
        head += " 未读到明确节拍器；速度词按词语建议速度处理，并与缺省值区分。"
    if printed.get("tempo", 0) or printed.get("tempoWords", 0):
        head += " 已保留谱面速度记号：节拍器 %d 处、速度词 %d 处。" % (
            printed.get("tempo", 0), printed.get("tempoWords", 0))
    if printed.get("tempoWords", 0) and metronome:
        pass
    if printed.get("wedges", 0):
        head += " 已保留渐强/渐弱楔形 %d 组。" % printed["wedges"]
    if printed.get("voltas", 0):
        head += " 已按印刷房号恢复/补全反复括号 %d 组。" % printed["voltas"]
    if printed.get("dynamicsCorrected", 0) or printed.get("dynamicsAdded", 0):
        head += " OCR 复核力度符号：补回 %d 处，纠正 %d 处。" % (
            printed.get("dynamicsAdded", 0), printed.get("dynamicsCorrected", 0))
    head += " 识谱未联网，未使用常规识谱、校订谱或内嵌谱。"

    totals = {"pages": total - start + 1, "parts": len(page_parts[0]), "measures": len(metas),
              "pitchedNotes": stats["pitchedNotes"], "soundingNotes": stats["soundingNotes"],
              "outOfRangeNotes": stats["outOfRangeNotes"], "graceNotes": stats["graceNotes"],
              "reviewIssueCount": len(issues)}
    features = {k: v for k, v in stats.items() if not k.startswith("_")}
    report = {"schema": SCHEMA, "status": status, "summary": head, "issues": issues,
              "totals": totals, "features": features,
              "printedMarks": printed,
              "pages": [page_stats[p] for p in range(start, total + 1)],
              "runtime": runtime, "rawStart": start, "rawTotal": total}
    (directory / json_out).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (directory / text_out).write_text(head + "\n", encoding="utf-8")
    if emit_meta is not None:
        emit_meta["status"] = status
        emit_meta["issues"] = len(issues)
        emit_meta["measures"] = len(metas)
        emit_meta["pages"] = total - start + 1
    say("AI_ASSEMBLE_OK status=%s pages=%d parts=%d measures=%d issues=%d pitched=%d sounding=%d" %
        (status, total - start + 1, len(page_parts[0]), len(metas), len(issues),
         stats["pitchedNotes"], stats["soundingNotes"]))
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(description="Cadenza Scheme A pure-AI assembler/validator")
    ap.add_argument("--dir", default=".")
    ap.add_argument("--start", type=int, required=True)
    ap.add_argument("--total", type=int, required=True)
    ap.add_argument("--out", default="ai.mxl")
    ap.add_argument("--report", default="ai-report.json")
    ap.add_argument("--text", default="ai-report.txt")
    ap.add_argument("--telemetry", default="ai-telemetry.json")
    ap.add_argument("--meta", default="")
    ns = ap.parse_args(argv)
    directory = Path(ns.dir).resolve()
    meta = {}
    try:
        if not (1 <= ns.start <= ns.total <= 9999):
            raise ScoreError("纯 AI 页码范围无效。")
        build(directory, ns.start, ns.total, ns.report, ns.text, ns.out, ns.telemetry, meta)
    except ScoreError as exc:
        msg = str(exc)
        try:
            (directory / "ai-error.txt").write_text(msg + "\n", encoding="utf-8")
        except Exception:
            pass
        say("AI_ASSEMBLE_ERROR " + msg)
        print(msg, file=sys.stderr, flush=True)
        return 2
    except Exception as exc:
        msg = "纯 AI 拼接或校验发生内部错误：" + type(exc).__name__ + ": " + str(exc)
        try:
            (directory / "ai-error.txt").write_text(msg + "\n", encoding="utf-8")
        except Exception:
            pass
        traceback.print_exc()
        say("AI_ASSEMBLE_ERROR " + msg)
        return 3
    if ns.meta:
        try:
            (directory / ns.meta).write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
