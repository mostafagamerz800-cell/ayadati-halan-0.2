#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ayadati_guard - post-transcription safety layer for Egyptian-Arabic clinical ASR.

It does not try to hear better. It takes whatever the ASR produced and:

  1. finds every number, turns Arabic number words into digits when it can
     ("ثمانية وثلاثين ونص" -> 38.5), and marks the ones it cannot read
     ("متون وعشرين" -> UNRESOLVED) instead of letting them pass as text;
  2. attaches units and frequency ("ملي جرام" -> mg, "كل تمن ساعات" -> q8h);
  3. holds every number, unit and dose for the doctor's confirmation;
  4. matches drug names and clinical terms against editable lexicons and
     reports three states: matched, ambiguous (two close candidates), and
     possible (a garble with one leading candidate). Nothing is auto-corrected.

Stdlib only. No network, no model, no patient data leaves the machine.

Usage:
    python3 guard.py transcript.txt
    python3 guard.py - < transcript.txt
    python3 guard.py --json transcript.txt
    python3 guard.py --diff reference.txt transcript.txt
"""

import argparse
import functools
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- normalising

_DIACRITICS = re.compile("[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
_ARABIC_INDIC = {ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}
_EXTENDED_INDIC = {ord(c): str(i) for i, c in enumerate("۰۱۲۳۴۵۶۷۸۹")}
_PUNCT = re.compile(r"[^\w\u0600-\u06ff\s]")
_FOLD = str.maketrans({"ق": "ك", "ث": "س", "ذ": "ز", "ظ": "ز",
                       "ط": "ت", "ض": "د", "ص": "س", "ح": "ه"})


@functools.lru_cache(maxsize=20000)
def norm(s):
    s = s.translate(_ARABIC_INDIC).translate(_EXTENDED_INDIC)
    s = _DIACRITICS.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ٱ", "ا")
    s = s.replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    s = _PUNCT.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()


@functools.lru_cache(maxsize=20000)
def fold(s):
    return norm(s).translate(_FOLD)


@functools.lru_cache(maxsize=200000)
def lev(a, b):
    if a == b:
        return 0
    if not a or not b:
        return max(len(a), len(b))
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def sim(a, b):
    if not a or not b:
        return 0.0
    return 1.0 - lev(a, b) / max(len(a), len(b))


# ------------------------------------------------------------------- numerals

ONES = {
    "واحد": 1, "واحده": 1, "اتنين": 2, "اثنين": 2, "تنين": 2,
    "تلاته": 3, "تلات": 3, "ثلاثه": 3, "ثلاث": 3,
    "اربعه": 4, "اربع": 4, "خمسه": 5, "خمس": 5, "سته": 6, "ست": 6,
    "سبعه": 7, "سبع": 7, "تمانيه": 8, "تمنيه": 8, "ثمانيه": 8,
    "تسعه": 9, "تسع": 9, "عشره": 10, "عشر": 10,
    "تمان": 8, "ثمان": 8, "تمن": 8,
}
TEENS = {
    "حداشر": 11, "احداشر": 11, "اتناشر": 12, "تلاتاشر": 13, "تلتاشر": 13,
    "اربعتاشر": 14, "خمستاشر": 15, "ستاشر": 16, "سبعتاشر": 17,
    "تمنتاشر": 18, "تسعتاشر": 19,
}
TENS = {
    "عشرين": 20, "تلاتين": 30, "ثلاثين": 30, "اربعين": 40, "خمسين": 50,
    "ستين": 60, "سبعين": 70, "تمانين": 80, "ثمانين": 80, "تسعين": 90,
}
HUNDREDS = {
    "ميه": 100, "مايه": 100, "ميتين": 200, "متين": 200, "تلتميه": 300,
    "ربعميه": 400, "خمسميه": 500, "ستميه": 600, "سبعميه": 700,
    "تمنميه": 800, "تسعميه": 900,
}
THOUSANDS = {"الف": 1000, "الاف": 1000, "الفين": 2000}
FRACTIONS = {"ونص": 0.5, "نص": 0.5, "ونصف": 0.5, "ونصفه": 0.5, "ربع": 0.25, "وتلت": 1 / 3}
NUMERAL_SHAPE = re.compile(r"(?:ون|ين|تين|ميه|ميت|مئه|اشر)$")
DIGIT = re.compile(r"^\d+(?:[.,]\d+)?$")

ALL_NUMERALS = {}
for _d in (ONES, TEENS, TENS, HUNDREDS, THOUSANDS):
    ALL_NUMERALS.update(_d)


def _base(tok):
    return tok[1:] if tok.startswith("و") and tok not in ALL_NUMERALS else tok


def _kind(tok):
    b = _base(tok)
    for name, table in (("one", ONES), ("teen", TEENS), ("ten", TENS),
                        ("hundred", HUNDREDS), ("thousand", THOUSANDS)):
        if b in table:
            return name
    return None


def parse_run(tokens):
    """Sum a run of numeral words (digits allowed). Returns (value, ok, unknown)."""
    total = 0.0
    ok = True
    unknown = False
    prev = None
    for raw in tokens:
        if DIGIT.match(raw):
            total += float(raw.replace(",", "."))
            prev = None
            continue
        b = _base(raw)
        if b in FRACTIONS:
            total += FRACTIONS[b]
            prev = None
            continue
        k = _kind(raw)
        if k is None:
            ok = False
            if NUMERAL_SHAPE.search(b) or len(b) >= 3:
                unknown = True
            prev = None
            continue
        val = {"one": ONES, "teen": TEENS, "ten": TENS,
               "hundred": HUNDREDS, "thousand": THOUSANDS}[k][b]
        if k == "thousand" and prev is not None and 1 <= prev <= 9:
            total = total - prev + prev * val
        else:
            total += val
        prev = val if k in ("one", "teen", "ten", "hundred") else None
    return total, ok, unknown


# ---------------------------------------------------------------------- units

UNITS = [
    (("ملي", "جرام"), "mg"), (("مللي", "جرام"), "mg"), (("مليجرام",), "mg"),
    (("مليغرام",), "mg"), (("مجم",), "mg"), (("ملغ",), "mg"),
    (("جرام",), "g"), (("كيلو", "جرام"), "kg"), (("كجم",), "kg"), (("كيلو",), "kg"),
    (("مللي",), "mL"), (("مل",), "mL"), (("ملي",), "mL"), (("لتر",), "L"),
    (("ساعه",), "h"), (("ساعات",), "h"), (("ساعتين",), "h"),
    (("يوم",), "d"), (("ايام",), "d"), (("يومين",), "d"),
    (("اسبوع",), "wk"), (("اسابيع",), "wk"), (("شهر",), "mo"),
    (("سنه",), "y"), (("سنين",), "y"), (("درجه",), "C"),
]
TIME_UNITS = {"h", "d", "wk", "mo", "y"}
DOSE_UNITS = {"mg", "mL", "g"}


def match_unit(tokens, start):
    for words, unit in UNITS:
        n = len(words)
        if start + n <= len(tokens) and tuple(tokens[start:start + n]) == words:
            return unit, n
    return None, 0


# ------------------------------------------------------------------ lexicons

def load_lexicons(path=None):
    path = path or os.path.join(HERE, "lexicons.json")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def lexicon_entries(lex):
    out = []
    for kind in ("drugs", "terms"):
        for item in lex.get(kind, []):
            names = [item["name_en"]] + item.get("names_ar", []) + item.get("aliases", [])
            out.append((kind, item["name_en"], names))
    return out


def _strip_al(s):
    return " ".join(t[2:] if t.startswith("ال") and len(t) > 3 else t for t in s.split())


@functools.lru_cache(maxsize=200000)
def score_window(window, cand):
    """Best similarity over four alignments, so a missing or extra "ال"
    (the definite article) does not by itself break a match."""
    wn, cn = norm(window), norm(cand)
    wa, ca = _strip_al(wn), _strip_al(cn)
    pairs = [(wn, cn), (wa, ca), (wn, ca), (wa, cn)]
    best = 0.0
    for a, b in pairs:
        best = max(best, sim(a, b), 0.98 * sim(fold(a), fold(b)))
    return best


ACCEPT_DRUG = 0.86   # a drug name is accepted at this similarity
ACCEPT_TERM = 0.90   # a clinical term needs to be closer: more look-alikes
CANDIDATE_1 = 0.62   # single token: offer a candidate, do not accept
CANDIDATE_N = 0.50   # multi-token window: weaker evidence, still surfaced
LEAD = 0.08
MARGIN = 0.06


def match_lexicon(tokens, entries, clinical=None, max_window=3):
    """Return (matched, ambiguous, candidates).

    matched:    one clear best name above the accept threshold
    ambiguous:  two names within MARGIN of each other, so no choice is made
    candidates: a weaker garble with one leading candidate, surfaced only
                inside clinical context for the doctor to judge
    """
    best = []
    for i in range(len(tokens)):
        for n in range(1, max_window + 1):
            if i + n > len(tokens):
                break
            window = " ".join(tokens[i:i + n])
            if len(window.replace(" ", "")) < 4:
                continue
            for kind, name, names in entries:
                sc = max(score_window(window, c) for c in names)
                best.append((sc, kind, name, i, n, window))
    best.sort(key=lambda x: -x[0])

    matched, ambiguous, candidates = [], [], []
    used = set()
    for sc, kind, name, i, n, window in best:
        if sc < CANDIDATE_N:
            break
        span = set(range(i, i + n))
        if span & used:
            continue
        floor = ACCEPT_DRUG if kind == "drugs" else ACCEPT_TERM
        rivals = [(s2, k2, n2) for s2, k2, n2, i2, nb, _w in best
                  if i2 == i and nb == n and n2 != name and s2 >= CANDIDATE_N]
        top = rivals[0] if rivals else (0.0, None, None)
        if sc >= floor:
            used |= span
            if top[0] >= sc - MARGIN:
                ambiguous.append({"kind": kind, "name": name, "score": round(sc, 3),
                                  "start": i, "end": i + n, "text": window,
                                  "rivals": [{"kind": k2, "name": n2, "score": round(s2, 3)}
                                             for s2, k2, n2 in rivals[:3]]})
            else:
                matched.append({"kind": kind, "name": name, "score": round(sc, 3),
                                "start": i, "end": i + n, "text": window})
            continue
        band = CANDIDATE_1 if n == 1 else CANDIDATE_N
        if sc < band or (clinical is not None and i not in clinical):
            continue
        used |= span
        if top[0] >= sc - MARGIN:
            ambiguous.append({"kind": kind, "name": name, "score": round(sc, 3),
                              "start": i, "end": i + n, "text": window,
                              "rivals": [{"kind": k2, "name": n2, "score": round(s2, 3)}
                                         for s2, k2, n2 in rivals[:3]]})
        elif sc - top[0] >= LEAD:
            candidates.append({"kind": kind, "name": name, "score": round(sc, 3),
                               "start": i, "end": i + n, "text": window})
    return matched, ambiguous, candidates


# ------------------------------------------------------------------- analysis

DRUG_CONTEXT = {"شراب", "اقراص", "قرص", "كبسول", "جرعه", "دوا", "دواء",
                "مرهم", "قطره", "نقط", "حقنه", "امبول", "لبوس", "فوار",
                "ملي", "مللي", "مجم", "حساسيه", "جرعات"}


def analyze(text, lex=None):
    lex = lex or load_lexicons()
    entries = lexicon_entries(lex)
    tokens = [t for t in (norm(x) for x in text.split()) if t]

    matched, ambiguous, _ = match_lexicon(tokens, entries)
    matched_spans = set()
    for h in matched + ambiguous:
        matched_spans |= set(range(h["start"], h["end"]))

    # clinical context: near a drug word or near a matched clinical token
    clinical = set()
    for idx, tok in enumerate(tokens):
        if tok in DRUG_CONTEXT:
            clinical |= set(range(max(0, idx - 3), min(len(tokens), idx + 4)))
    for h in matched + ambiguous:
        clinical |= set(range(max(0, h["start"] - 1), min(len(tokens), h["end"] + 1)))
    _, _, candidates = match_lexicon(tokens, entries, clinical=clinical)

    # ---- numbers and doses
    kinds = []
    for t in tokens:
        if DIGIT.match(t):
            kinds.append("digit")
        elif _kind(t) or _base(t) in FRACTIONS:
            kinds.append("word")
        else:
            kinds.append(None)

    groups = []
    i = 0
    while i < len(tokens):
        if kinds[i] is None:
            i += 1
            continue
        if kinds[i] == "digit":
            j = i
            while j + 1 < len(tokens) and kinds[j + 1] == "word" and _base(tokens[j + 1]) in FRACTIONS:
                j += 1
            groups.append((i, j))
            i = j + 1
            continue
        j = i
        while j + 1 < len(tokens) and kinds[j + 1] == "word":
            j += 1
        lo = i
        if (lo - 1 >= 0 and kinds[lo - 1] is None and (lo - 1) not in matched_spans
                and NUMERAL_SHAPE.search(tokens[lo - 1]) and len(tokens[lo - 1]) >= 3):
            lo -= 1
        groups.append((lo, j))
        i = j + 1

    holds = []
    for lo, hi in groups:
        span_tokens = tokens[lo:hi + 1]
        prev_is_kol = lo > 0 and tokens[lo - 1] == "كل"
        if all(DIGIT.match(t) for t in span_tokens) and len(span_tokens) == 1:
            value, status = float(span_tokens[0].replace(",", ".")), "digit"
        else:
            val, ok, unknown = parse_run(span_tokens)
            value, status = (val, "words") if (ok and val > 0) else (None, "unresolved")
        unit, ucons = match_unit(tokens, hi + 1)
        hold = {
            "type": "dose" if unit in DOSE_UNITS else "number",
            "status": status,
            "value": None if value is None else (int(value) if float(value).is_integer() else value),
            "unit": unit,
            "source": " ".join(span_tokens),
            "span": (lo, hi + 1),
            "needs_confirmation": True,
        }
        if unit in TIME_UNITS and prev_is_kol and hold["value"] is not None:
            hold["frequency"] = "q%d%s" % (hold["value"], unit)
        if status == "unresolved":
            hold["reason"] = "number word not readable as a value"
        holds.append(hold)

    # ---- unread clinical text: a matched clinical term, a preposition, then
    # words that match nothing. Narrow on purpose, so it stays quiet in
    # ordinary speech.
    unread = []
    preps = {"من", "في", "على", "لي", "عن"}
    covered = set(matched_spans)
    for h in matched + ambiguous:
        if h["kind"] != "terms":
            continue
        j = h["end"]
        if j < len(tokens) and tokens[j] in preps:
            k = j + 1
            run = []
            while k < len(tokens) and k not in covered and len(tokens[k]) >= 3 and len(run) < 2:
                if any(hh["span"][0] <= k < hh["span"][1] for hh in holds):
                    break
                run.append(tokens[k])
                k += 1
            if run:
                unread.append({"after": " ".join(tokens[h["start"]:h["end"] + 1]),
                               "text": " ".join(run)})

    return {
        "tokens": tokens,
        "holds": holds,
        "unread": unread,
        "drugs": [h for h in matched if h["kind"] == "drugs"],
        "terms": [h for h in matched if h["kind"] == "terms"],
        "ambiguous": ambiguous,
        "candidates": candidates,
    }


def checklist(result):
    lines = []
    for h in result["holds"]:
        if h["status"] == "unresolved":
            lines.append("UNRESOLVED  «%s»  ->  value unreadable, ask the doctor" % h["source"])
            continue
        unit = h["unit"] or ""
        freq = (" " + h["frequency"]) if h.get("frequency") else ""
        lines.append(("CONFIRM  %s %s%s  <- «%s»"
                      % (h["value"], unit, freq, h["source"])).replace("  ", " "))
    for d in result["drugs"]:
        lines.append("CONFIRM  drug: %s (%.2f)  <- «%s»" % (d["name"], d["score"], d["text"]))
    for t in result["terms"]:
        lines.append("CONFIRM  term: %s (%.2f)  <- «%s»" % (t["name"], t["score"], t["text"]))
    for a in result["ambiguous"]:
        rivals = " / ".join("%s %.2f" % (r["name"], r["score"]) for r in a["rivals"])
        lines.append("AMBIGUOUS  «%s»  ->  %s %.2f  vs  %s"
                     % (a["text"], a["name"], a["score"], rivals))
    for u in result["unread"]:
        lines.append("UNREAD  «%s» after «%s»  ->  no lexicon match, ask the doctor"
                     % (u["text"], u["after"]))
    for c in result["candidates"]:
        lines.append("POSSIBLE  «%s»  ->  maybe %s (%.2f)?  ->  doctor decides"
                     % (c["text"], c["name"], c["score"]))
    return lines


def diff_against_reference(ref_text, hyp_text, lex=None):
    ref = analyze(ref_text, lex)
    hyp = analyze(hyp_text, lex)
    ref_vals = [h["value"] for h in ref["holds"] if h["value"] is not None]
    hyp_vals = [h["value"] for h in hyp["holds"] if h["value"] is not None]
    pool = list(hyp_vals)
    missing = []
    for v in ref_vals:
        if v in pool:
            pool.remove(v)
        else:
            missing.append(v)
    ref_terms = [d["name"] for d in ref["drugs"] + ref["terms"]]
    hyp_terms = [d["name"] for d in hyp["drugs"] + hyp["terms"]]
    return {"missing_numbers": missing,
            "missing_terms": [d for d in ref_terms if d not in hyp_terms]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("path", nargs="?", default="-")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--diff", metavar="REFERENCE")
    ap.add_argument("--lexicon")
    args = ap.parse_args()

    text = sys.stdin.read() if args.path == "-" else open(args.path, encoding="utf-8").read()
    lex = load_lexicons(args.lexicon)
    result = analyze(text, lex)
    out = {"holds": result["holds"], "drugs": result["drugs"], "terms": result["terms"],
           "ambiguous": result["ambiguous"], "candidates": result["candidates"],
           "unread": result["unread"], "checklist": checklist(result)}
    if args.diff:
        out["diff"] = diff_against_reference(
            open(args.diff, encoding="utf-8").read(), text, lex)
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        for line in out["checklist"]:
            print(line)
        if "diff" in out:
            print("\nLOST vs reference: numbers %s, terms %s"
                  % (out["diff"]["missing_numbers"], out["diff"]["missing_terms"]))


if __name__ == "__main__":
    main()
