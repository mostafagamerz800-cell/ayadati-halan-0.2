#!/usr/bin/env python3
"""Regression tests for the lexicon and number rules, built from real failures.

Every string below is what faster-whisper medium actually produced on his real
clinical recording (visit01, 13 Dec 2026), not a sentence written to fit a
rule. Each case says which field it must now fill and which flag it must raise.

Run: python test_scribe_lexicon.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scribe

REAL = ("كيف حالك يا أحمد؟ اتمنى ان تكون بخير ان تكشف اليوم ابنك زغلول طبعا عنده كم سنة؟ 7 سنين؟ "
        "لديه ثلاث يام عنده سخونية الحرارة كانت 38 وزيد ضغط في هذا السن كان مي على 65 الوزن 22 كيلو "
        "لقيت الزور محطقين شوية ومفيش اي صعوب التنفس ااااا طلبتلو انت تحليلي معاي CBC و CRB والCRB طلعت ناشر "
        "بس ده كده ممكن يمشينا في سكة للتهاب بكتيرل انفكشن المريض لا يأخذ اي موضحية او كده "
        "ومش عنده حساسية يعني ابنك ما عندش حساسيه من البن سلم تمام طب ماشي كده اوجمانتين شرب "
        "ممكن نبدأ بي اوجمنتين شراب 228 5 ملي كل 8 ساعت لمود 7 أيام ومع برسة تمويل لو حضرت زادت كأنتي بيريتك "
        "لو زادتها عن 28.5 الجورة على الوزن يعني 220 ميلي جلام كل 8 ساعات تمام عادي تخلي بالك يا عم احبد "
        "لو حصل فيه طوارم في الوش أو ضفحة جلدي لازم تطلع بي فوراً على الطارق لو الحرارة كملت بعد 48 ساعات "
        "احتاجين ultra sound على البطن")

note = scribe.run(None, specialty="pediatrics", raw_text=REAL)
f = note["fields"]
flags = " | ".join(x["what"] for x in note["flags"])

results = []


def check(name, condition, detail=""):
    results.append(bool(condition))
    print(("PASS  " if condition else "FAIL  ") + name + (("  -> " + detail) if detail and not condition else ""))


# 1-4: the four fields medium lost are now filled from the same text
check("history: «موضحية» read as مضاد حيوي", f["history"] and "مضاد" in f["history"], repr(f["history"]))
check("examination: «محطقين» read as الزور محتقن", f["examination"] and "الزور محتقن" in f["examination"], repr(f["examination"]))
check("examination: «مفيش اي صعوب التنفس» read as no dyspnoea", f["examination"] and "لا صعوبة" in f["examination"], repr(f["examination"]))
check("assessment: «بكتيرل» read as بكتيري", f["assessment"] and "بكتيري" in f["assessment"], repr(f["assessment"]))
check("warnings: «طوارم في الوش / ضفحة جلدي / الطارق» read as swelling, rash, emergency",
      f["warnings"] and "تورم في الوجه" in f["warnings"] and "طفح جلدي" in f["warnings"] and "الطوارئ" in f["warnings"],
      repr(f["warnings"]))

# 5: blood pressure recovered from spoken words
check("vitals: «مي على 65» read as 100/65", f["vitals"] and "100/65" in f["vitals"], repr(f["vitals"]))

# 6-8: the numbers are flagged, never rewritten
check("flag: temperature 38 with «وزيد» is flagged for review", "الحرارة اتقالت «38»" in flags, flags[:200])
check("flag: the split dose «228 5» is flagged", "228 5" in flags, flags[:200])
check("flag: CRP mentioned with no number is flagged", "CRP اتذكر بدون رقم" in flags, flags[:200])
check("the split dose is left exactly as heard, not fixed", "228 5" in (f["medications"] or ""), repr(f["medications"]))

# 9: an age is only taken when a patient is being discussed
other = scribe.run(None, specialty="pediatrics", raw_text="بصوا يا جماعة إحنا قاعدين ست سنين في الشغل وخلاص")
check("age is not invented from an age mentioned with no patient", other["fields"]["age"] is None, repr(other["fields"]["age"]))
with_patient = scribe.run(None, specialty="pediatrics", raw_text="لابنك أحمد عنده ست سنين وسخونية")
check("age is still taken when the patient is the subject", with_patient["fields"]["age"] == "ست سنين", repr(with_patient["fields"]["age"]))

passed = sum(1 for r in results if r)
print("\n%d/%d checks passed" % (passed, len(results)))
sys.exit(0 if passed == len(results) else 1)
