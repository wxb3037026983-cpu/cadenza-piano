"""Scheme A RC02: read printed tempo, route text, voltas and hairpins.

The OMR model supplies notes.  It does not supply metronome marks, D.C. /
Fine text, tempo words or wedge-shaped dynamics.  This module reads only
those printed symbols from the same page.  It never looks at the title,
the file name or any reference score.

PDF pages use their embedded text layer and vector paths.  Raster pages use
local RapidOCR only for text.  Coordinates are mapped to the measures by the
OMR ``imgpos`` comments and by the printed barlines on that page.
"""
from __future__ import annotations

import bisect
import ctypes
import json
import math
import re
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import pypdfium2 as pdfium
from pypdfium2 import raw as pdfraw

SCHEMA = "cadenza.schemeA.marks/1"

# These ctypes prototypes are part of pypdfium2's public raw binding.  Only
# three-segment open symmetric paths are inspected, so malformed paths cannot
# affect any other object.
pdfraw.FPDFPath_CountSegments.restype = ctypes.c_int
pdfraw.FPDFPath_GetPathSegment.restype = ctypes.c_void_p
pdfraw.FPDFPath_GetPathSegment.argtypes = [ctypes.c_void_p, ctypes.c_int]
pdfraw.FPDFPathSegment_GetPoint.argtypes = [
    ctypes.c_void_p, ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_float)]
pdfraw.FPDFPathSegment_GetType.argtypes = [ctypes.c_void_p]
pdfraw.FPDFPathSegment_GetType.restype = ctypes.c_int
pdfraw.FPDFPathSegment_GetClose.argtypes = [ctypes.c_void_p]
pdfraw.FPDFPathSegment_GetClose.restype = ctypes.c_int


def _strip_namespaces(root):
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.rsplit("}", 1)[1]
    return root


def _read_geometry(raw_path):
    """Return per-measure note positions and system groups from one raw page."""
    parser = ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))
    root = _strip_namespaces(ET.parse(str(raw_path), parser).getroot())
    part = root.find("part")
    if part is None:
        return [], []
    rows = []
    for m in part.findall("measure"):
        pos = []
        for nt in m.findall("note"):
            st = nt.find("staff")
            try:
                staff = int(st.text) if st is not None else 1
            except Exception:
                staff = 1
            for ch in list(nt):
                if isinstance(ch.tag, str) or "imgpos" not in (ch.text or ""):
                    continue
                mt = re.search(r"imgpos:\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)", ch.text)
                if mt:
                    pos.append((float(mt.group(1)), float(mt.group(2)), staff))
        if pos:
            xs = [p[0] for p in pos]
            ys = [p[1] for p in pos]
            box = (min(xs), min(ys), max(xs), max(ys))
        else:
            box = None
        staff_y = {}
        for _, y, s in pos:
            staff_y.setdefault(s, []).append(y)
        staff_y = {k: sum(v) / len(v) for k, v in staff_y.items()}
        whole_rest = any(
            nt.find("rest") is not None and
            nt.find("rest").get("measure") == "yes" for nt in m.findall("note"))
        pr = m.find("print")
        new_system = bool(pr is not None and
                          (pr.get("new-system") == "yes" or pr.get("new-page") == "yes"))
        rows.append({"box": box, "staffY": staff_y,
                     "restOnly": whole_rest, "newSystem": new_system})
    systems = []
    cur = []
    for i, row in enumerate(rows):
        if i == 0 or row["newSystem"]:
            if cur:
                systems.append(cur)
            cur = []
        cur.append(i)
    if cur:
        systems.append(cur)
    if not systems:
        systems = [list(range(len(rows)))]
    return rows, systems


def _union_charbox(tp, text, start, end, sx, sy, hpt):
    boxes = []
    for k in range(start, end):
        if text[k].isspace():
            continue
        try:
            b = tp.get_charbox(k, True)
        except Exception:
            continue
        if b is None:
            continue
        if b[2] <= b[0] or b[3] <= b[1]:
            continue
        boxes.append(b)
    if not boxes:
        return None
    return [min(b[0] for b in boxes) * sx, (hpt - max(b[3] for b in boxes)) * sy,
            max(b[2] for b in boxes) * sx, (hpt - min(b[1] for b in boxes)) * sy]


def _text_lines(tp, text, sx, sy, hpt):
    out = []
    for m in re.finditer(r"[^\r\n]+", text):
        box = _union_charbox(tp, text, m.start(), m.end(), sx, sy, hpt)
        if box:
            out.append({"text": m.group(0), "box": box,
                        "start": m.start(), "end": m.end()})
    return out


def _sys_bounds(rows, systems):
    out = []
    for g in systems:
        bs = [rows[i]["box"] for i in g if rows[i]["box"]]
        if not bs:
            out.append(None)
            continue
        out.append({"xmin": min(b[0] for b in bs), "ymin": min(b[1] for b in bs),
                    "xmax": max(b[2] for b in bs), "ymax": max(b[3] for b in bs)})
    return out


def _choose_system(systems, sb, x, y):
    best = None
    for k, g in enumerate(systems):
        b = sb[k]
        if b is None:
            continue
        dy = max(b["ymin"] - y, y - b["ymax"], 0)
        # Horizontal evidence is much stronger than a vertical proximity guess.
        dx = max(b["xmin"] - x, x - b["xmax"], 0)
        dist = dy + dx * 0.5
        if best is None or dist < best[0]:
            best = (dist, k)
    return None if best is None else best[1]


def _pdf_paths(pg, sx, sy, hpt):
    out = []
    for oi, o in enumerate(pg.get_objects()):
        if o.type != 2:
            continue
        try:
            b = o.get_bounds()
        except Exception:
            continue
        x0 = b[0] * sx
        x1 = b[2] * sx
        y0 = (hpt - b[3]) * sy
        y1 = (hpt - b[1]) * sy
        if not all(math.isfinite(v) for v in (x0, y0, x1, y1)):
            continue
        out.append({"obj": oi, "o": o, "b": b, "box": (x0, y0, x1, y1)})
    return out


def _path_segments(o):
    try:
        ns = pdfraw.FPDFPath_CountSegments(o.raw)
        if ns != 3:
            return None
        pts = []
        closed = False
        for k in range(ns):
            s = pdfraw.FPDFPath_GetPathSegment(o.raw, k)
            if not s:
                return None
            x = ctypes.c_float()
            y = ctypes.c_float()
            pdfraw.FPDFPathSegment_GetPoint(s, ctypes.byref(x), ctypes.byref(y))
            pts.append((x.value, y.value))
            closed = closed or bool(pdfraw.FPDFPathSegment_GetClose(s))
        return pts, closed
    except Exception:
        return None


def _wedge_paths(paths):
    out = []
    for p in paths:
        o = p["o"]
        b = p["b"]
        w = b[2] - b[0]
        h = b[3] - b[1]
        if w < 5 or w > 200 or h < 1.5 or h > 20:
            continue
        seg = _path_segments(o)
        if seg is None:
            continue
        pts, closed = seg
        if closed:
            continue
        # A hairpin is a three-point symmetric open wedge.  Its middle point
        # is the apex.  Direction is taken only from the relative x of the
        # apex; absolute coordinates are used only through get_bounds().
        if abs(pts[0][0] - pts[2][0]) > max(1.0, abs(pts[0][0] - pts[1][0]) * 0.04):
            continue
        if not (min(pts[0][1], pts[2][1]) < pts[1][1] < max(pts[0][1], pts[2][1])):
            continue
        dx = abs(pts[1][0] - pts[0][0])
        if dx < 2:
            continue
        typ = "crescendo" if pts[1][0] < pts[0][0] else "diminuendo"
        out.append({"obj": p["obj"], "box": p["box"], "type": typ})
    return out


def _barlines(paths, sx):
    cand = []
    for p in paths:
        x0, y0, x1, y1 = p["box"]
        w = x1 - x0
        h = y1 - y0
        if 4.8 <= w <= 8.5 and 35 <= h <= 900:
            cand.append(((x0 + x1) / 2, y0, y1))
    # Cluster in two dimensions.  The same x (right margin) occurs once per
    # system, so x alone would incorrectly glue separate staves together.
    cand.sort(key=lambda q: (q[0], q[1]))
    clusters = []
    for x, a, b in cand:
        hit = None
        for c in clusters:
            if abs(x - c["x"]) < 10 and a <= c["b"] + 5 and b >= c["a"] - 5:
                hit = c
                break
        if hit is None:
            clusters.append({"x": x, "xs": [x], "a": a, "b": b})
        else:
            hit["xs"].append(x)
            hit["x"] = sum(hit["xs"]) / len(hit["xs"])
            hit["a"] = min(hit["a"], a)
            hit["b"] = max(hit["b"], b)
    # A repeat sign has two thin vertical strokes a few px apart.  Collapse
    # touching strokes into one logical boundary.
    clusters.sort(key=lambda c: (c["x"], c["a"]))
    out = []
    for c in clusters:
        target = None
        for prev in reversed(out):
            if abs(c["x"] - prev["x"]) > 42:
                continue
            overlap = min(c["b"], prev["b"]) - max(c["a"], prev["a"])
            if overlap > 10:
                target = prev
                break
        if target is not None:
            n = target["n"] + len(c["xs"])
            target["x"] = (target["x"] * target["n"] + c["x"] * len(c["xs"])) / n
            target["n"] = n
            target["a"] = min(target["a"], c["a"])
            target["b"] = max(target["b"], c["b"])
        else:
            out.append({"x": c["x"], "a": c["a"], "b": c["b"], "n": len(c["xs"])})
    return [(c["x"], c["a"], c["b"]) for c in sorted(out, key=lambda q: (q["x"], q["a"]))]


def _sys_boundaries(bl, g, sb, rows):
    """Return right-hand barlines for one system, or None when not exact."""
    if sb is None:
        return None
    sel = []
    for x, top, bot in bl:
        overlap = min(bot, sb["ymax"]) - max(top, sb["ymin"])
        height = bot - top
        # Full-measure barlines cross the staff; short note stems are excluded
        # both by width and by requiring real vertical overlap with this system.
        if overlap >= max(25.0, height * 0.55) and x >= sb["xmin"] - 40:
            sel.append(x)
    sel.sort()
    # Merge residual duplicates/near neighbours.
    merged = []
    for x in sel:
        if merged and x - merged[-1] <= 8:
            merged[-1] = (merged[-1] + x) / 2
        else:
            merged.append(x)
    if len(merged) != len(g):
        return None
    return merged


def _map_x(g, bounds, x, ending=False, eps=4.0):
    if not g:
        return None
    if bounds and len(bounds) == len(g):
        if ending:
            k = bisect.bisect_left(bounds, x - eps)
        else:
            k = bisect.bisect_right(bounds, x + eps)
        return g[max(0, min(len(g) - 1, k))]
    # Fallback only if barlines could not be isolated: nearest measure box.
    return None


def _mapped(g, bounds, x, rows, ending=False):
    k = _map_x(g, bounds, x, ending=ending)
    if k is not None:
        return k + 1
    # Secondary fallback: nearest raw note box centre in this system.
    best = None
    for j in g:
        b = rows[j]["box"]
        if not b:
            continue
        d = max(b[0] - x, x - b[2], 0)
        if best is None or d < best[0]:
            best = (d, j)
    return None if best is None else best[1] + 1


def _mapped_wedge(g, bounds, x, rows, ending=False):
    """Attribute a hairpin end to the measure whose printed notes it limits.

    Engravers often draw a long hairpin slightly across a barline, and a
    hairpin broken at a system break may end just before the system margin.
    The printed note boxes are consequently a better generic anchor than the
    barline itself.  Use the first note at/after a start and the last note
    at/before an end.  Barline mapping remains the fallback when a system has
    no note boxes.
    """
    if ending:
        for j in reversed(g):
            b = rows[j]["box"]
            if b and b[0] <= x + 2:
                return j + 1
    else:
        for j in g:
            b = rows[j]["box"]
            if b and b[2] >= x - 2:
                return j + 1
    return _mapped(g, bounds, x, rows, ending)


TEMPO_WORDS = sorted([
    "adagio", "adagietto", "allegro", "allegretto", "allegro moderato",
    "andante", "andantino", "andantino con moto", "grave", "largo", "larghetto",
    "lento", "lentement", "langsam", "maestoso", "moderato", "modéré", "modere",
    "presto", "prestissimo", "vivace", "vivo", "comodo", "animato", "con moto",
    "tempo di marcia", "tempo di valse", "allegro con brio", "dolce",
], key=len, reverse=True)

EXPRESSIVE = sorted([
    "cresc.", "cresc", "crescendo", "dim.", "dim", "diminuendo", "decresc.",
    "decresc", "decrescendo", "ritard.", "ritard", "ritardando", "rit.",
    "rall.", "rall", "rallentando", "ritenuto", "morendo", "smorzando",
    "dol.", "dol", "dolce", "espressivo", "legato", "staccato", "zart",
    "retenir", "reprendre", "poco a poco", "a tempo", "in tempo", "calando",
    "perdendosi", "sostenuto", "leggiero", "marcato", "cantabile",
    "langsam, zart.", "andantino con moto.", "ritard.", "cresc.", "dim.",
], key=len, reverse=True)


def _matches_with_boxes(tx, tp, regex, flags, sx, sy, hpt):
    for m in re.finditer(regex, tx, flags):
        b = _union_charbox(tp, tx, m.start(), m.end(), sx, sy, hpt)
        if b:
            yield m, b


def _drop_subwords(words):
    """Keep the longest printed phrase when vocabulary entries overlap.

    For example a text layer can yield both ``cresc`` and ``cresc.`` for the
    same ink, or ``Langsam`` and ``Langsam, zart.``.  They describe one mark
    and must not be applied twice to the performance map.
    """
    def norm(s):
        return re.sub(r"[^a-z0-9]+", "", s.lower())
    def overlap(a, b):
        return max(0.0, min(a[2], b[2]) - max(a[0], b[0])) * max(
            0.0, min(a[3], b[3]) - max(a[1], b[1]))
    kept = []
    for it in sorted(words, key=lambda q: (-(q["box"][2] - q["box"][0]) *
                                            (q["box"][3] - q["box"][1]),
                                            q["box"][1], q["box"][0])):
        nt = norm(it["text"])
        if nt and any(
                (nt in norm(p["text"]) or norm(p["text"]) in nt) and
                overlap(it["box"], p["box"]) > 0
                for p in kept):
            continue
        kept.append(it)
    kept.sort(key=lambda q: (q["box"][1], q["box"][0]))
    return kept


def _pdf_text_marks(pg, sx, sy, hpt):
    tp = pg.get_textpage()
    tx = tp.get_text_range()
    lines = _text_lines(tp, tx, sx, sy, hpt)
    tempos, words = [], []
    # Printed metronome marks.  The music glyph is in a private-use area in
    # these scores; Unicode note glyphs are accepted too.
    metro = r"([\ue000-\uf8ff\u2669\u266a\u2667\u266d\u266f]|[\U0001D15F-\U0001D164]|[♩♪])\s*[·.]?\s*[=:]\s*(\d{2,3})\b"
    for m, b in _matches_with_boxes(tx, tp, metro, 0, sx, sy, hpt):
        bpm = int(m.group(2))
        if 20 <= bpm <= 400:
            tempos.append({"bpm": bpm, "unit": "quarter", "dotted": False,
                           "raw": m.group(0), "box": [round(v, 1) for v in b],
                           "confidence": 1.0, "method": "pdf-text"})
    # Also recognize explicit "N bpm" if an edition uses it.
    for m, b in _matches_with_boxes(tx, tp, r"(?i)\b(\d{2,3})\s*bpm\b", 0, sx, sy, hpt):
        bpm = int(m.group(1))
        if 20 <= bpm <= 400:
            tempos.append({"bpm": bpm, "unit": "quarter", "dotted": False,
                           "raw": m.group(0), "box": [round(v, 1) for v in b],
                           "confidence": 1.0, "method": "pdf-text"})
    # Route text.  Keep the full printed phrase for the route interpreter.
    for m, b in _matches_with_boxes(tx, tp, r"(?i)\bD\.[ \t]*C\.(?:\s+(?:sino|al|fine|e|poi|la|prima|seconda|volta)){0,6}\s*\.?", 0, sx, sy, hpt):
        words.append({"text": m.group(0).strip(), "role": "dc", "box": [round(v, 1) for v in b]})
    for m, b in _matches_with_boxes(tx, tp, r"\bFine\.?", 0, sx, sy, hpt):
        words.append({"text": m.group(0), "role": "fine", "box": [round(v, 1) for v in b]})
    for w in TEMPO_WORDS:
        pat = r"(?i)(?<![\w])" + re.escape(w) + r"(?![\w])"
        for m, b in _matches_with_boxes(tx, tp, pat, 0, sx, sy, hpt):
            words.append({"text": m.group(0), "role": "tempo", "box": [round(v, 1) for v in b]})
    for w in EXPRESSIVE:
        pat = r"(?i)(?<![\w])" + re.escape(w) + r"(?![\w])"
        for m, b in _matches_with_boxes(tx, tp, pat, 0, sx, sy, hpt):
            words.append({"text": m.group(0), "role": "expression", "box": [round(v, 1) for v in b]})
    # Avoid duplicate tokens produced by overlapping vocabulary entries.
    def dedupe(items):
        seen, out = set(), []
        for it in sorted(items, key=lambda q: (q["box"][1], q["box"][0],
                                                 q.get("text", q.get("raw", "")).lower())):
            key = (it.get("text", it.get("raw", "")).lower(),
                   tuple(round(v / 4) for v in it["box"]))
            if key in seen:
                continue
            seen.add(key)
            out.append(it)
        return out
    # A D.C. phrase itself contains the word "fine" (…sino al fine).  It is
    # one direction, not a separate Fine ending.  Remove that substring mark
    # before it could become a false route target.
    dc_boxes = [w["box"] for w in words if w.get("role") == "dc"]
    words = [w for w in words if not (
        w.get("role") == "fine" and any(
            w["box"][2] > d[0] and w["box"][0] < d[2] and
            w["box"][3] > d[1] and w["box"][1] < d[3] for d in dc_boxes))]
    words = _drop_subwords(dedupe(words))
    for w in words:
        if w.get("role") not in ("dc", "fine"):
            head = re.split(r"[\s,.;:]+", w.get("text", ""))[0].lower()
            if any(t.lower() == head for t in TEMPO_WORDS):
                w["role"] = "tempo"
    return lines, dedupe(tempos), words


def _ocr_marks(image_path, sx=1.0, sy=1.0, hpt=0.0):
    """Local OCR fallback for raster uploads; returns the same token shape."""
    from rapidocr import RapidOCR
    ocr = RapidOCR(params={"Global.log_level": "error"})
    # RapidOCR accepts a path or a numpy BGR image.  The PDF path passes the
    # already rendered page (the PDF text layer has no glyphs for dynamics,
    # which are printed as outlines in these scores).
    arg = str(image_path) if isinstance(image_path, (str, Path)) else image_path
    res = ocr(arg)
    toks = []
    if getattr(res, "txts", None) is None:
        return toks, [], []
    for box, txt, score in zip(res.boxes, res.txts, res.scores):
        try:
            xs = [float(p[0]) for p in box]
            ys = [float(p[1]) for p in box]
            toks.append({"text": str(txt), "score": round(float(score), 3),
                         "box": [min(xs), min(ys), max(xs), max(ys)]})
        except Exception:
            continue
    tempos, words = [], []
    for t in toks:
        s = t["text"].strip()
        m = re.search(r"[=:]\s*(\d{2,3})\b", s)
        if m and "." not in s[max(0, m.start() - 1):m.start()] and t["score"] >= 0.35:
            bpm = int(m.group(1))
            if 20 <= bpm <= 400:
                tempos.append({"bpm": bpm, "unit": "quarter", "dotted": False,
                               "raw": s, "box": t["box"], "confidence": t["score"],
                               "method": "rapidocr"})
        # OCR tokens often contain whole titles, lyric lines and footer URLs.
        # Keep only a token that consists (up to punctuation) of one known
        # direction.  Substring searches here would turn "Andante in C major,
        # K.1a" into a tempo instruction and "creativecommons" into D.C.
        low = s.lower().strip(" .,:;()[]")
        plain = re.sub(r"[\s.,;:!]+", " ", low).strip()
        if re.fullmatch(r"d c(?: (?:sino|al|fine|e|poi|la|prima|seconda|volta))*", plain):
            words.append({"text": s, "role": "dc", "box": t["box"], "confidence": t["score"]})
        elif re.fullmatch(r"fine", plain):
            words.append({"text": s, "role": "fine", "box": t["box"], "confidence": t["score"]})
        for w in TEMPO_WORDS:
            if plain == w.lower() and w not in ("dolce",):
                words.append({"text": s, "role": "tempo", "box": t["box"], "confidence": t["score"]})
                break
        for w in EXPRESSIVE:
            if plain == w.lower() and w not in ("dol", "dolce", "zart"):
                words.append({"text": s, "role": "expression", "box": t["box"], "confidence": t["score"]})
                break
    return toks, tempos, _drop_subwords(words)


_DYN_NAMES = ("pppp", "ppp", "ppp", "pp", "mp", "mf", "ff", "fff", "ffff",
              "fp", "sfz", "sfp", "sf", "fz", "pf", "p", "f")
_DYN_SUFFIX = re.compile(
    r"(?:dolce|dolcissimo|dol|diminuendo|dim|crescendo|cresc|rescendo|resc|"
    r"ritardando|ritard|rit|rallentando|rall|smorzando|smorz|morendo|"
    r"zart|calando|perdendosi)$")


def _ocr_dynamic_candidates(toks):
    """Read printed dynamic letters that OCR glued to an expressive word.

    ``p dol.`` is commonly returned as ``pdol.`` and ``p cresc.`` as
    ``presc.`` because the small italic dynamic letter touches the next word.
    Requiring a valid dynamic prefix plus a known expressive suffix avoids
    treating ordinary words or the page title as dynamics.
    """
    out = []
    for t in toks:
        try:
            conf = float(t.get("score", 0.0))
        except Exception:
            continue
        if conf < 0.85:
            continue
        raw = str(t.get("text", "")).strip()
        core = re.sub(r"[\s.,;:!()\[\]]+", "", raw.lower())
        sym = None
        compound = False
        if core in _DYN_NAMES:
            sym = core
        else:
            for d in _DYN_NAMES:
                if core.startswith(d) and len(core) > len(d):
                    rest = core[len(d):]
                    if _DYN_SUFFIX.fullmatch(rest):
                        sym, compound = d, True
                        break
        if sym:
            out.append({"symbol": sym, "raw": raw, "confidence": round(conf, 3),
                        "box": t["box"], "compound": compound})
    return out


def _map_dynamic_candidates(toks, rows, systems, sb, bounds):
    out = []
    for d in _ocr_dynamic_candidates(toks):
        loc = _map_box(d["box"], rows, systems, sb, bounds)
        if loc is None:
            continue
        row = rows[loc - 1] if 0 < loc <= len(rows) else {}
        sy = row.get("staffY") or {}
        cy = (d["box"][1] + d["box"][3]) / 2.0
        item = dict(d)
        item["local"] = loc
        if sy:
            item["staff"] = min(sy, key=lambda k: abs(sy[k] - cy))
        out.append(item)
    return out


def _map_box(b, rows, systems, sb, bounds):
    cx = (b[0] + b[2]) / 2
    cy = (b[1] + b[3]) / 2
    si = _choose_system(systems, sb, cx, cy)
    if si is None:
        return None
    g = systems[si]
    return _mapped(g, bounds[si], cx, rows)


def _voltas(paths, rows, systems, sb, bounds, lines):
    """Printed volta brackets with a nearby number.  Returns merged spans."""
    sys_lines = {}
    for k, g in enumerate(systems):
        b = sb[k]
        if b is None:
            continue
        sel = []
        for p in paths:
            x0, y0, x1, y1 = p["box"]
            if y1 - y0 > 6.5 or x1 - x0 < 30:
                continue
            gap = b["ymin"] - y1
            if 12 <= gap <= 320 and y0 < b["ymin"] - 6 and x1 >= b["xmin"] - 10:
                sel.append((y0, y1, x0, x1))
        # collapse duplicate strokes of the same printed bracket
        kept = []
        for ln in sorted(sel, key=lambda q: (q[0], q[2])):
            if any(abs(ln[0] - q[0]) <= 8 and min(ln[3], q[3]) - max(ln[2], q[2]) > 30 for q in kept):
                continue
            kept.append(ln)
        sys_lines[k] = kept
    segs = []
    for k, g in enumerate(systems):
        for y0, y1, x0, x1 in sys_lines.get(k, []):
            nums = []
            for ln in lines:
                tx = ln["text"].strip()
                if not re.fullmatch(r"[\(\[\.]*\s*\d+\s*[\)\]\.]*", tx):
                    continue
                b = ln["box"]
                if b[2] < x0 - 2 or b[0] > x1 + 2:
                    continue
                if not (y0 - 12 <= (b[1] + b[3]) / 2 <= y1 + 75):
                    continue
                dm = re.search(r"\d+", tx)
                if dm:
                    nums.append(int(dm.group(0)))
            if len(set(nums)) != 1:
                continue
            no = nums[0]
            sid = _mapped(g, bounds[k], x0, rows) or _mapped(g, bounds[k], (x0 + x1) / 2, rows)
            eid = _mapped(g, bounds[k], x1, rows, ending=True)
            if sid is None or eid is None:
                continue
            if eid < sid:
                eid = sid
            segs.append({"number": no, "localStart": sid, "localEnd": eid,
                         "box": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)]})
    # Group all segments of one number into its first printed range.
    merged = {}
    for s in segs:
        cur = merged.get(s["number"])
        if cur is None:
            merged[s["number"]] = dict(s)
        else:
            cur["localStart"] = min(cur["localStart"], s["localStart"])
            cur["localEnd"] = max(cur["localEnd"], s["localEnd"])
    return [merged[k] for k in sorted(merged)]


def analyze_pdf(source_path, raw_path, page):
    t0 = time.time()
    rows, systems = _read_geometry(raw_path)
    sb = _sys_bounds(rows, systems)
    pdf = pdfium.PdfDocument(str(source_path))
    pg = pdf[int(page) - 1]
    wpt, hpt = pg.get_width(), pg.get_height()
    scale = min(300 / 72, math.sqrt(16000000 / (wpt * hpt)), 6500 / max(wpt, hpt))
    # pdfium renders at a float scale then autocrop keeps the full page for
    # these scores; derive pixel ratios from the printed page size.
    sx = sy = scale
    paths = _pdf_paths(pg, sx, sy, hpt)
    lines, tempos, words = _pdf_text_marks(pg, sx, sy, hpt)
    wedges = _wedge_paths(paths)
    bl = _barlines(paths, sx)
    bounds = []
    for k, g in enumerate(systems):
        b = _sys_boundaries(bl, g, sb[k], rows)
        if b is None:
            bounds.append(None)
        else:
            bounds.append(b)
    diagnostics = {"pageWidthPt": round(wpt, 2), "pageHeightPt": round(hpt, 2),
                   "renderScale": round(scale, 6), "systems": systems,
                   "barlines": {str(k): [round(x, 1) for x in b] if b else None
                                for k, b in enumerate(bounds)}}
    warnings = []
    # homr detects the compact dynamic letters, but a small italic p/f can be
    # missed or confused.  Only pages that already contain a dynamic mark are
    # OCR-checked; the result is a cross-check, never a replacement for a
    # clean text layer.  PDF dynamic glyphs are outlines and are therefore not
    # present in get_text_range().
    ocr_dynamics = []
    try:
        if b"<dynamics" in Path(raw_path).read_bytes():
            import numpy as np
            from PIL import Image  # noqa: F401  (Pillow is a runtime dep)
            image = pg.render(scale=scale).to_pil().convert("RGB")
            arr = np.asarray(image)[:, :, ::-1].copy()
            toks, _unused_tempos, _unused_words = _ocr_marks(arr)
            ocr_dynamics = _map_dynamic_candidates(toks, rows, systems, sb, bounds)
    except Exception as ex:
        warnings.append("dynamics-ocr-unavailable:" + type(ex).__name__)
    # Map text-derived tempo and words.
    tempo_out, word_out = [], []
    for t in tempos:
        b = t["box"]
        loc = _map_box(b, rows, systems, sb, bounds)
        if loc is None:
            warnings.append("tempo-unmapped:" + t["raw"])
            continue
        d = dict(t)
        d["local"] = loc
        tempo_out.append(d)
    for wd in words:
        b = wd["box"]
        loc = _map_box(b, rows, systems, sb, bounds)
        if loc is None:
            continue
        d = dict(wd)
        d["local"] = loc
        word_out.append(d)
    wedge_out = []
    for wd in wedges:
        x0, y0, x1, y1 = wd["box"]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        si = _choose_system(systems, sb, cx, cy)
        if si is None:
            warnings.append("wedge-unmapped")
            continue
        g = systems[si]
        a = _mapped_wedge(g, bounds[si], x0, rows)
        b = _mapped_wedge(g, bounds[si], x1, rows, ending=True)
        if a is None or b is None:
            warnings.append("wedge-unmapped")
            continue
        if b < a:
            b = a
        wedge_out.append({"localStart": a, "localEnd": b, "type": wd["type"],
                          "box": [round(v, 1) for v in wd["box"]]})
    # Voltas always come from printed vector brackets plus their printed digits.
    try:
        voltas = _voltas(paths, rows, systems, sb, bounds, lines)
    except Exception as ex:
        voltas = []
        warnings.append("volta-error:" + type(ex).__name__)
    # A printed bracket can restore a missing *start* only when the OMR
    # already found an ending mark on this page.  Otherwise isolated long
    # horizontal vectors plus nearby digits (tuplet numbers, fingerings or
    # page furniture) would create new form entirely from a guess.
    try:
        raw_has_ending = any(True for _ in ET.parse(raw_path).getroot().iter("ending"))
    except Exception:
        raw_has_ending = False
    if voltas and not raw_has_ending:
        warnings.append("volta-ignored:no-raw-ending")
        voltas = []
    return {"schema": SCHEMA, "page": int(page), "method": "pdf-text-vector",
            "width": int(round(wpt * scale)), "height": int(round(hpt * scale)),
            "measures": len(rows),
            "tempo": tempo_out, "words": word_out, "wedges": wedge_out,
            "dynamics": ocr_dynamics,
            "voltas": voltas, "warnings": warnings,
            "elapsedMs": int((time.time() - t0) * 1000), "diagnostics": diagnostics}


def _raster_wedges(image_path, rows, systems, sb):
    """Find long, thin, tapering hairpins on a clean raster staff page.

    Staff rules and bar lines are removed first: they touch many otherwise
    isolated printing marks.  A horizontal closing repairs the few pixels
    where a hairpin crossed a removed rule/bar line.  The remaining filter is
    purely geometric: a hairpin is a wide, hollow print whose top and bottom
    edges converge linearly at one end and diverge at the other.  Slurs,
    beams, text and note heads do not have that taper pattern.
    """
    warnings = []
    try:
        import cv2
        import numpy as np
        from PIL import Image
        with Image.open(image_path) as im:
            gray = np.asarray(im.convert("L"))
        if gray.ndim != 2 or min(gray.shape) < 80:
            return [], ["raster-wedge-unavailable"]
        hgt, wid = gray.shape
        ink = (gray < 160).astype(np.uint8) * 255
        kh = max(30, int(wid * 0.040))
        kv = max(24, int(hgt * 0.015))
        hlines = cv2.morphologyEx(
            ink, cv2.MORPH_OPEN,
            cv2.getStructuringElement(cv2.MORPH_RECT, (kh, 1)))
        vlines = cv2.morphologyEx(
            ink, cv2.MORPH_OPEN,
            cv2.getStructuringElement(cv2.MORPH_RECT, (1, kv)))
        clean = cv2.subtract(ink, cv2.bitwise_or(hlines, vlines))
        joined = cv2.morphologyEx(
            clean, cv2.MORPH_CLOSE,
            cv2.getStructuringElement(cv2.MORPH_RECT, (5, 1)))
        n, labels, stats, _ = cv2.connectedComponentsWithStats(
            (joined > 0).astype(np.uint8), 8, cv2.CV_32S)
        found = []
        for idx in range(1, n):
            x, y, w, h, area = [int(v) for v in stats[idx]]
            if w < 60 or h < 6 or h > 75 or w / max(1, h) < 3.5 or area > 6000:
                continue
            # A real hairpin is two thin strokes with a hollow interior.
            # Beams, lyric dashes and other solid tapered shapes fill much
            # more of their box (measured >=0.27 on raster scans, while the
            # hairpins measured <=0.14).  Do not guess those as dynamics.
            if area > 0.20 * w * h:
                continue
            mask = labels[y:y + h, x:x + w] == idx
            spans, tops, bots = [], [], []
            for xx in range(w):
                ys = np.flatnonzero(mask[:, xx])
                if len(ys) == 0:
                    continue
                spans.append(int(ys[-1] - ys[0] + 1))
                tops.append(float(ys[0]))
                bots.append(float(ys[-1]))
            if len(spans) < 40:
                continue
            k = max(1, len(spans) // 5)
            lspan = float(np.median(spans[:k]))
            rspan = float(np.median(spans[-k:]))
            wide, narrow = max(lspan, rspan), min(lspan, rspan)
            if wide < 10 or narrow > 7 or wide < 1.8 * max(1, narrow):
                continue
            xs = np.arange(len(spans), dtype=float)
            mtop = float(np.polyfit(xs, np.asarray(tops), 1)[0])
            mbot = float(np.polyfit(xs, np.asarray(bots), 1)[0])
            # Top and bottom must open apart in the direction of the wide end.
            # For a crescendo (wide at right) top decreases and bottom grows;
            # for a diminuendo (wide at left) the signs are reversed.
            if (mtop - mbot) * (rspan - lspan) >= -0.15:
                continue
            kind = "diminuendo" if lspan > rspan else "crescendo"
            box = (float(x), float(y), float(x + w), float(y + h))
            cx, cy = (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0
            si = _choose_system(systems, sb, cx, cy)
            if si is None:
                warnings.append("raster-wedge-unmapped")
                continue
            # A hairpin must be printed next to its staff system.  This also
            # rejects page furniture (a slash in the footer is a wedge shape
            # for the geometric filter but is not attached to any music).
            sysb = sb[si]
            if sysb is None or cy < sysb["ymin"] - 90 or cy > sysb["ymax"] + 90:
                continue
            g = systems[si]
            a = _mapped_wedge(g, None, box[0], rows)
            b = _mapped_wedge(g, None, box[2], rows, ending=True)
            if a is None or b is None:
                warnings.append("raster-wedge-unmapped")
                continue
            if b < a:
                b = a
            found.append({"localStart": a, "localEnd": b, "type": kind,
                          "box": [round(v, 1) for v in box]})
        return found, warnings
    except Exception as ex:
        return [], ["raster-wedge-error:" + type(ex).__name__ + ":" + str(ex)[:120]]


def analyze_image(source_path, raw_path, page=1):
    t0 = time.time()
    rows, systems = _read_geometry(raw_path)
    sb = _sys_bounds(rows, systems)
    # Raster OCR only.  The page has already been scaled/rotated to the
    # uploaded PNG by the import panel and is the exact image the OMR saw.
    img = str(source_path)
    try:
        from PIL import Image
        with Image.open(img) as im:
            w, h = im.size
    except Exception:
        w, h = 0, 0
    toks, tempos, words = _ocr_marks(img)
    bounds = [None] * len(systems)
    warnings = []
    tempo_out, word_out = [], []
    for t in tempos:
        loc = _map_box(t["box"], rows, systems, sb, bounds)
        if loc is not None:
            d = dict(t)
            d["local"] = loc
            tempo_out.append(d)
        else:
            warnings.append("tempo-unmapped:" + t["raw"])
    for wd in words:
        loc = _map_box(wd["box"], rows, systems, sb, bounds)
        if loc is not None:
            d = dict(wd)
            d["local"] = loc
            word_out.append(d)
    ocr_dynamics = []
    # As in analyze_pdf, OCR is only a cross-check of pages where homr saw at
    # least one printed dynamic.  On purely text-heavy raster pages OCR can
    # mistake a lyric's initial letter for a dynamic; it must not invent one.
    try:
        if b"<dynamics" in Path(raw_path).read_bytes():
            ocr_dynamics = _map_dynamic_candidates(toks, rows, systems, sb, bounds)
    except Exception as ex:
        warnings.append("dynamics-ocr-unavailable:" + type(ex).__name__)
    wedges, wedge_warnings = _raster_wedges(img, rows, systems, sb)
    warnings.extend(wedge_warnings)
    return {"schema": SCHEMA, "page": int(page), "method": "rapidocr",
            "width": int(w), "height": int(h), "measures": len(rows),
            "tempo": tempo_out, "words": word_out, "wedges": wedges, "voltas": [],
            "dynamics": ocr_dynamics,
            "warnings": warnings, "elapsedMs": int((time.time() - t0) * 1000),
            "diagnostics": {"ocrTokens": len(toks)}}


def extract_marks(kind, source_path, raw_path, out_path, page):
    """Entry point called by read_page.py.  Always writes a valid JSON file."""
    try:
        if kind == "pdf":
            doc = analyze_pdf(source_path, raw_path, page)
        else:
            doc = analyze_image(source_path, raw_path, page)
    except Exception as ex:
        doc = {"schema": SCHEMA, "page": int(page), "method": "unavailable",
               "tempo": [], "words": [], "wedges": [], "voltas": [],
               "warnings": ["marks-error:" + type(ex).__name__ + ": " + str(ex)[:180]]}
    Path(out_path).write_text(json.dumps(doc, ensure_ascii=False, indent=1), "utf-8")
    return doc


if __name__ == "__main__":
    # Development helper: ai_marks.py pdf input.pdf read1.musicxml out.json 1
    import sys
    kind, src, raw, out = sys.argv[1:5]
    page = int(sys.argv[5]) if len(sys.argv) > 5 else 1
    d = extract_marks(kind, src, raw, out, page)
    print(json.dumps({k: d.get(k) for k in ("page", "method", "measurenumbers", "measures")},
                     ensure_ascii=False))
