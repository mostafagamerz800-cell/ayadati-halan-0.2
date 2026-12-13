#!/usr/bin/env python3
"""Batch field-accuracy scorer for the scribe (local only, nothing uploaded).

    python score_batch.py <folder> --model large-v3 [--out OUTDIR] [--beam 5]

Folder layout: one recording per case plus its reference sidecar:

    visit01.ogg
    visit01.ref.json   {"specialty": "pediatrics",
                        "fields": {"patient": "زغلول", "age": "سبع سنين",
                                   "history": null, ... }}

A reference value of null (or "") means that field was NOT said in that
recording, so the only correct output is a blank field.

Field verdicts
    match          the field carries the reference value
    partial        the value is there but phrased differently
    wrong          a value was written and it does not carry the reference value
    missing        blank, but the reference says something was said
    correct_blank  blank, and nothing was said
    invented       a value was written where nothing was said

The number that matters most is `wrong_written` (wrong + invented): a wrong
value in a clinical note is worse than an empty field, because a filled box
stops the doctor from looking.

For every failure the report says which layer lost it: ASR error (the words
never reached the text), lexicon/rule miss (the words are in the text but no
rule used them), or a rule that fired on unrelated words.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scribe

AUDIO_EXT = (".ogg", ".wav", ".mp3", ".m4a", ".webm", ".flac", ".opus", ".aac")

FIELDS = ["patient", "age", "chief_complaint", "history", "vitals", "examination",
          "investigations", "assessment", "medications", "allergies", "warnings", "follow_up"]

LABELS = scribe.LABELS

TASHKEEL = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]")
STOP = {"على", "في", "من", "مع", "اللي", "التي", "الذي", "كان", "كانت", "هو", "هي",
        "مش", "ما", "اي", "أي", "بعد", "قبل", "لو", "او", "أو", "و", "عن", "ده", "دي"}


def norm(text):
    """Normalise Arabic for comparison: no tashkeel, unified letters, no punctuation."""
    if not text:
        return ""
    t = TASHKEEL.sub("", str(text))
    t = re.sub("[إأآٱ]", "ا", t)
    t = t.replace("ى", "ي").replace("ة", "ه").replace("ـ", "")
    t = re.sub("[٠-٩]", lambda m: str(ord(m.group()) - 0x0660), t)
    t = re.sub(r"[^\w\s\./]", " ", t)
    return re.sub(r"\s+", " ", t).strip().lower()


def key_tokens(value):
    return [w for w in norm(value).split() if len(w) > 2 and w not in STOP]


def digit_groups(value):
    return re.findall(r"\d+(?:\.\d+)?", norm(value))


def compare(expected, actual):
    """Return (verdict, why)."""
    exp = norm(expected)
    act = norm(actual)
    if not exp:
        return ("correct_blank", "nothing was said") if not act else ("invented", "a value was written where nothing was said")
    if not act:
        return "missing", "blank although the reference says it was said"
    if exp == act:
        return "match", "exact"
    digits = digit_groups(expected)
    missing_digits = [d for d in digits if d not in act]
    toks = key_tokens(expected)
    present = [t for t in toks if t in act]
    if not missing_digits and toks and len(present) == len(toks):
        return "match", "same value, different phrasing"
    if not missing_digits and toks and len(present) / len(toks) >= 0.5:
        return "partial", "most of the value is there (%d/%d key words%s)" % (
            len(present), len(toks), "" if not missing_digits else ", but missing %s" % missing_digits)
    if missing_digits:
        return "wrong", "value written without %s" % missing_digits
    return "wrong", "value written but only %d/%d key words match" % (len(present), len(toks))


def cause(expected, raw_text):
    """Which layer lost it: ASR never produced the words, or a rule/lexicon missed them."""
    raw = norm(raw_text)
    digits = digit_groups(expected)
    if digits and all(d in raw for d in digits):
        return "rule/lexicon miss (the numbers are in the ASR text)"
    toks = key_tokens(expected)
    if toks:
        hit = sum(1 for t in toks if t in raw)
        if hit / len(toks) >= 0.5:
            return "rule/lexicon miss (most words are in the ASR text)"
    if digits:
        return "ASR error (numbers never reached the text)"
    return "ASR error (the words are not in the text)"


def excerpt(expected, raw_text, width=90):
    raw = raw_text or ""
    for tok in key_tokens(expected) + digit_groups(expected):
        i = norm(raw).find(tok)
        if i >= 0:
            # approximate: search in the raw string for the same token
            j = raw.find(tok)
            if j >= 0:
                return raw[max(0, j - width // 2): j + width].strip()
    return (raw[:width * 2] + "...") if len(raw) > width * 2 else raw


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", help="folder with <case>.<audio> and <case>.ref.json")
    ap.add_argument("--model", default="large-v3")
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--compute-type", default="int8")
    ap.add_argument("--beam", type=int, default=5)
    ap.add_argument("--out", default="score_out")
    ap.add_argument("--specialty", default=None, help="override the specialty for every case")
    a = ap.parse_args()

    folder = Path(a.folder)
    refs = sorted(folder.glob("*.ref.json"))
    if not refs:
        sys.exit("no *.ref.json in %s" % folder)
    cases = []
    for r in refs:
        stem = r.name[:-len(".ref.json")]
        audio = next((folder / (stem + ext) for ext in AUDIO_EXT if (folder / (stem + ext)).exists()), None)
        if audio is None:
            sys.exit("no audio next to %s" % r.name)
        cases.append((stem, audio, json.loads(r.read_text(encoding="utf-8"))))

    from faster_whisper import WhisperModel
    print("loading %s ..." % a.model, flush=True)
    t0 = time.time()
    model = WhisperModel(a.model, device=a.device, compute_type=a.compute_type)
    load_s = round(time.time() - t0, 1)
    print("loaded in %ss, %d case(s)" % (load_s, len(cases)), flush=True)

    results = []
    for stem, audio, ref in cases:
        specialty = a.specialty or ref.get("specialty") or "pediatrics"
        print("running %s (%s) ..." % (stem, specialty), flush=True)
        t0 = time.time()
        note = scribe.run(audio, specialty=specialty, beam=a.beam, model=model)
        wall = round(time.time() - t0, 1)
        exp_fields = ref.get("fields") or {}
        rows = {}
        for f in FIELDS:
            expected = exp_fields.get(f)
            actual = note["fields"].get(f)
            verdict, why = compare(expected, actual)
            rows[f] = {
                "expected": expected, "actual": actual, "verdict": verdict, "why": why,
                "cause": cause(expected, note["raw_text"]) if verdict in ("missing", "wrong", "partial") else
                         ("a rule fired on unrelated words" if verdict == "invented" else None),
                "excerpt": excerpt(expected, note["raw_text"]) if verdict in ("missing", "wrong", "partial") else None,
            }
        results.append({"case": stem, "specialty": specialty, "wall_s": wall,
                        "asr_s": note["asr_s"], "fill_rate": note["fill_rate"],
                        "raw_text": note["raw_text"], "corrected_text": note["corrected_text"],
                        "flags": note["flags"], "fields": rows})

    # ---- summary ----
    def tally(verdicts):
        return {v: verdicts.count(v) for v in ("match", "partial", "wrong", "missing", "invented", "correct_blank")}

    per_field = {}
    for f in FIELDS:
        per_field[f] = tally([r["fields"][f]["verdict"] for r in results])
    overall = tally([r["fields"][f]["verdict"] for r in results for f in FIELDS])
    total = sum(overall.values())
    correct = overall["match"] + overall["partial"] + overall["correct_blank"]
    wrong_written = overall["wrong"] + overall["invented"]

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    md = []
    md.append("# Scribe field accuracy — %d recording(s)\n" % len(results))
    md.append("Model: `%s` (%s, %s). Beam %d. Engine: faster-whisper.\n" % (a.model, a.device, a.compute_type, a.beam))
    md.append("Overall field accuracy: **%d/%d = %.1f%%**. Wrong values written instead of a blank: **%d**"
              " (wrong %d + invented %d). Missing: %d. Correctly blank: %d.\n"
              % (correct, total, 100.0 * correct / total, wrong_written, overall["wrong"],
                 overall["invented"], overall["missing"], overall["correct_blank"]))
    md.append("| field | n | match | partial | wrong | invented | missing | correct blank | accuracy |")
    md.append("|---|---|---|---|---|---|---|---|---|")
    for f in FIELDS:
        t = per_field[f]
        n = sum(t.values())
        c = t["match"] + t["partial"] + t["correct_blank"]
        md.append("| %s | %d | %d | %d | %d | %d | %d | %d | %.0f%% |"
                  % (LABELS[f], n, t["match"], t["partial"], t["wrong"], t["invented"],
                     t["missing"], t["correct_blank"], 100.0 * c / n if n else 0))
    md.append("\n## Per recording\n")
    sym = {"match": "OK", "partial": "~", "wrong": "WRONG", "invented": "INVENTED",
           "missing": "missing", "correct_blank": "blank"}
    head = "| field | " + " | ".join(r["case"] for r in results) + " |"
    md.append(head)
    md.append("|---" * (len(results) + 1) + "|")
    for f in FIELDS:
        md.append("| %s | " % LABELS[f] + " | ".join(sym[r["fields"][f]["verdict"]] for r in results) + " |")
    md.append("")
    for r in results:
        md.append("- `%s`: %s, fill rate %s, ASR %ss, wall %ss"
                  % (r["case"], r["specialty"], r["fill_rate"], r["asr_s"], r["wall_s"]))
    (out / "table.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    fails = ["# Failures, with the ASR text that caused them\n"]
    for r in results:
        case_fails = [(f, r["fields"][f]) for f in FIELDS if r["fields"][f]["verdict"] in ("wrong", "invented", "missing", "partial")]
        if not case_fails:
            continue
        fails.append("\n## %s\n" % r["case"])
        for f, row in case_fails:
            fails.append("- **%s** — %s" % (LABELS[f], row["verdict"].upper()))
            fails.append("  - reference: %s" % (row["expected"] if row["expected"] else "(nothing was said)"))
            fails.append("  - note wrote: %s" % (row["actual"] if row["actual"] else "(blank)"))
            if row.get("why"):
                fails.append("  - why: %s" % row["why"])
            if row.get("cause"):
                fails.append("  - cause: %s" % row["cause"])
            if row.get("excerpt"):
                fails.append("  - ASR text: «%s»" % row["excerpt"])
    (out / "failures.md").write_text("\n".join(fails) + "\n", encoding="utf-8")

    (out / "summary.json").write_text(json.dumps(
        {"model": a.model, "device": a.device, "compute_type": a.compute_type, "beam": a.beam,
         "load_s": load_s, "cases": len(results), "overall": overall,
         "field_accuracy": (correct, total), "wrong_written": wrong_written,
         "per_field": per_field, "results": results}, ensure_ascii=False, indent=1), encoding="utf-8")

    print("\n".join(md[:8]))
    print("\nwrote %s/table.md, failures.md, summary.json" % out)


if __name__ == "__main__":
    main()
