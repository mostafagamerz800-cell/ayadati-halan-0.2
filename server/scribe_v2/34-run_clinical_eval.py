#!/usr/bin/env python3
"""Run the scribe on a real recording and print the six metrics that matter.

    python run_clinical_eval.py recording.ogg --model large-v3
    python run_clinical_eval.py recording.ogg --model /path/to/ct2-large-v3-int8

Writes <audio>.scribe.json (verbatim transcript + every field) and
<audio>.scribe.txt (the report a human reads). Nothing is uploaded anywhere:
the model runs on this machine, the audio never leaves it.

Six metrics, in the order the package's RESULTS.md reports them:
 1. ASR wall time (s), total request time, and realtime factor
 2. fill rate (fields filled / 12)
 3. missing fields (count + names)
 4. flags: drug/term corrections and danger-level number flags (never silently fixed)
 5. negations preserved explicitly
 6. clinical numbers recovered (temperature, pressure, weight, CRP, doses)
"""
import argparse, json, re, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scribe

NUM = r"\d+(?:\.\d+)?"


def metrics(note, asr_s, total_s, audio_s, model_name, backend):
    f = note["fields"]
    flags = note["flags"]
    danger = [x for x in flags if x["level"] == "danger"]
    review = [x for x in flags if x["level"] != "danger"]
    corr = [c for c in note["corrections"] if c.get("type") == "lexicon"]
    drug = [c for c in corr if c.get("kind") == "drug"]
    negations = [k for k, v in f.items() if v and "نفي صريح" in v]
    # Numbers are read from the structured fields, not the raw text: scanning
    # the transcript picked up "7 سنين" as the temperature.
    numbers = {}
    cc, vit = f.get("chief_complaint") or "", f.get("vitals") or ""
    inv, meds = f.get("investigations") or "", f.get("medications") or ""
    m = re.search(r"الحرارة كانت\s*(\d+(?:\.\d+)?)", cc)
    if m: numbers["temperature"] = m.group(1)
    m = re.search(r"(\d+)\s*/\s*(\d+)", vit)
    if m: numbers["pressure"] = m.group(1) + "/" + m.group(2)
    m = re.search(r"وزن\s*(\d+(?:\.\d+)?)", vit)
    if m: numbers["weight"] = m.group(1)
    m = re.search(r"CRP\s*=\s*(\d+(?:\.\d+)?)", inv)
    if m: numbers["crp"] = m.group(1)
    doses = re.findall(r"\d+(?:\.\d+)?", meds)[:6]
    if doses: numbers["dose_numbers_in_medications"] = doses
    return {
        "model": model_name,
        "backend": backend,
        "audio_s": round(audio_s, 2),
        "asr_s": asr_s,
        "total_s": total_s,
        "realtime_factor": round(asr_s / audio_s, 2) if audio_s else None,
        "fill_rate": note["fill_rate"],
        "missing_fields": note["missing_fields"],
        "flags_total": len(flags),
        "flags_danger": [x["what"] for x in danger],
        "flags_review": [x["what"] for x in review],
        "corrections_total": len(corr),
        "corrections_drug": len(drug),
        "negations_preserved": negations,
        "numbers_in_note": numbers,
        "follow_up_questions": note["follow_up_questions"],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--model", default="large-v3",
                    help="large-v3, or a path to a local CTranslate2 model folder")
    ap.add_argument("--device", default="cpu", help="cpu | cuda")
    ap.add_argument("--compute-type", default="int8")
    ap.add_argument("--beam", type=int, default=5)
    ap.add_argument("--specialty", default="pediatrics")
    a = ap.parse_args()

    from faster_whisper import WhisperModel
    import av  # noqa: F401  (faster-whisper's audio decoder)

    backend = "%s / compute_type=%s / cpu_threads=default" % (a.device, a.compute_type)
    print("loading %s ..." % a.model, flush=True)
    t0 = time.time()
    model = WhisperModel(a.model, device=a.device, compute_type=a.compute_type)
    load_s = round(time.time() - t0, 1)

    with av.open(a.audio) as c:
        audio_s = float(c.duration) / 1_000_000

    print("transcribing %.1fs of audio ..." % audio_s, flush=True)
    t0 = time.time()
    note = scribe.run(a.audio, specialty=a.specialty, beam=a.beam, model=model)
    total_s = round(time.time() - t0, 1)
    m = metrics(note, note["asr_s"], total_s, audio_s, str(a.model), backend)
    m["model_load_s"] = load_s

    stem = Path(a.audio).with_suffix("")
    Path(str(stem) + ".scribe.json").write_text(
        json.dumps({"metrics": m, "note": {k: note[k] for k in note if k != "audio"}},
                   ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [
        "model: %s" % m["model"],
        "backend: %s" % m["backend"],
        "model load: %ss" % load_s,
        "audio: %.2fs | ASR wall: %ss | total: %ss | realtime factor: %sx"
        % (m["audio_s"], m["asr_s"], m["total_s"], m["realtime_factor"]),
        "1) fill rate: %s" % m["fill_rate"],
        "2) missing fields: %d %s" % (len(m["missing_fields"]), m["missing_fields"]),
        "3) flags: %d (%d danger, %d review) | corrections: %d (%d drug)"
        % (m["flags_total"], len(m["flags_danger"]), len(m["flags_review"]),
           m["corrections_total"], m["corrections_drug"]),
        "4) negations preserved: %s" % (m["negations_preserved"] or "none"),
        "5) numbers recovered: %s" % m["numbers_in_note"],
        "6) follow-up questions: %d %s" % (len(m["follow_up_questions"]), m["follow_up_questions"]),
        "",
        "--- verbatim transcript (raw ASR) ---",
        note["raw_text"],
        "",
        "--- after the correction layer ---",
        note["corrected_text"],
        "",
        "--- fields ---",
    ]
    for k, v in note["fields"].items():
        lines.append("%s: %s" % (note["field_labels"][k], v if v else "غير مذكور — لم يُخترع"))
    report = "\n".join(lines)
    Path(str(stem) + ".scribe.txt").write_text(report, encoding="utf-8")
    print(report)
    print("\nwrote %s.scribe.json and .scribe.txt" % stem)


if __name__ == "__main__":
    main()
