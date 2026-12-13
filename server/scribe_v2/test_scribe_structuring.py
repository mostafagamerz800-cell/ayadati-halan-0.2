#!/usr/bin/env python3
"""Regression tests for the scribe v2 structuring layer (no ASR, no network).

Run from this folder:  python test_scribe_structuring.py
Exit code 0 = all passed.

Why these cases: the structuring layer is the last place a clinical number can
change before the doctor reads the draft. A dropped decimal (38.5 -> 38) or a
drug listed twice is a silent edit, which the package forbids: numbers are
flagged for review, never quietly rewritten.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scribe

CLINICAL = (
    "لابنك سبع سنين سخونية بقالها تلات أيام، الحرارة كانت 38.5. "
    "مش بياخد أي مضاد حيوي قبل كده. "
    "الضغط 100 على 65 والوزن 22 كيلو. "
    "الزور محتقن ومفيش أي صعوبة في التنفس. "
    "عملنا CBC و CRP طلع 12.5. التشخيص التهاب بكتيري. "
    "هنكتب أوجمنتين شراب 220 مجم وباراسيتامول لو الحرارة كملت بعد 48 ساعة. "
    "معندوش حساسية بنسلين."
)

CORRUPTED = "الحرارة كانت 830.5 امبارح والزور محتقن"
NONCLINICAL = "شوف ال virtual machine وال github وبعدين ابعتلي ال link"

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    print(("PASS  " if condition else "FAIL  ") + name + (("  -> " + detail) if detail and not condition else ""))


note = scribe.run(None, specialty="pediatrics", raw_text=CLINICAL)
f = note["fields"]

# 1-4: decimals and spoken numbers survive intact
check("temperature keeps its decimal (38.5)", "38.5" in (f["chief_complaint"] or ""), repr(f["chief_complaint"]))
check("pressure and weight read correctly (100/65, 22 kg)",
      "100/65" in (f["vitals"] or "") and "22" in (f["vitals"] or ""), repr(f["vitals"]))
check("CRP keeps its decimal (12.5)", "12.5" in (f["investigations"] or ""), repr(f["investigations"]))
check("dose number survives (220 mg)", "220" in (f["medications"] or ""), repr(f["medications"]))

# 5: no drug duplicated
meds = f["medications"] or ""
check("paracetamol listed exactly once", meds.count("باراسيتامول") == 1, meds)
check("augmentin listed exactly once", meds.count("أوجمنتين") == 1, meds)

# 6-8: negations stay explicit, nothing invented
check("history keeps the explicit negation", "لا يأخذ" in (f["history"] or ""), repr(f["history"]))
check("examination keeps 'no breathing difficulty'", "لا صعوبة" in (f["examination"] or ""), repr(f["examination"]))
check("allergy negation present", "لا حساسية" in (f["allergies"] or ""), repr(f["allergies"]))
check("patient name not invented from an age", f["patient"] is None, repr(f["patient"]))
named = scribe.run(None, specialty="pediatrics", raw_text="لابنك أحمد سخونية بقالها تلات أيام")
check("a real name is still captured", named["fields"]["patient"] == "أحمد", repr(named["fields"]["patient"]))
check("no danger flag on a plausible temperature",
      not any(x["level"] == "danger" for x in note["flags"]), str(note["flags"]))

# 9: an implausible number is flagged with a candidate and NOT rewritten
bad = scribe.run(None, specialty="pediatrics", raw_text=CORRUPTED)
danger = [x for x in bad["flags"] if x["level"] == "danger"]
check("implausible temperature flagged as danger", len(danger) >= 1, str(bad["flags"]))
check("flag carries the 38.5 candidate", any("38.5" in x["what"] for x in danger), str(danger))
check("implausible number left untouched (not silently fixed)", "830.5" in bad["corrected_text"], bad["corrected_text"])

# 10: non-clinical speech invents nothing
empty = scribe.run(None, specialty="pediatrics", raw_text=NONCLINICAL)
check("non-clinical speech fills 0 fields", empty["fill_rate"].startswith("0/"), empty["fill_rate"])
check("non-clinical speech asks follow-up questions", len(empty["follow_up_questions"]) > 0,
      str(empty["follow_up_questions"]))

passed = sum(1 for _, ok, _ in results if ok)
print("\n%d/%d checks passed" % (passed, len(results)))
sys.exit(0 if passed == len(results) else 1)
