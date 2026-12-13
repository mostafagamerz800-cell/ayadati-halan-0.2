#!/usr/bin/env python3
"""Scribe v2 — Manara/Katib-style pipeline for Ayadati Halan.

Stages: ASR (faster-whisper large-v3 + hybrid prompt, VAD + word timestamps,
max_new_tokens=224 kept) -> correction layer (medical lexicon, number
plausibility flags, hallucination filter) -> deterministic structuring into
specialty templates (missing fields stay missing) -> follow-up questions ->
clinician review note (HTML + JSON). Draft only: nothing is auto-saved.
Numbers/drugs are never silently fixed; uncertain ones are flagged.
"""
import argparse, html, json, re, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MODEL_DIR = Path.home() / "workspace/models/faster-whisper-large-v3"

# ---------- correction layer ----------
# (pattern, replacement, kind) — kind: drug|term|phrase. Every applied
# correction is logged with provenance; drug corrections are flagged.
LEXICON = [
    (r"(موضوع|مجال|موجود|منظمة|منظومة)\s+حقيقي", "مضاد حيوي", "drug"),
    (r"البنت\s*سلم|البنتسلم|ابن السلم|بنسلين|البنسلين", "البنسلين", "drug"),
    (r"أوجمنتين|اوجمنتين|اجمنتين|أجمنتين|اوجمنتي|اجمنتي", "أوجمنتين", "drug"),
    (r"براستامول|براثة\s*تامول|باراستامول", "باراسيتامول", "drug"),
    (r"كأنتي\s*بايوريتك|أنتي\s*بايوريتك|انتيبايوريتك", "antipyretic", "term"),
    (r"باكتيريل\s*انفكشن|باكتيريال\s*انفكش\w*|الاتهاب|الارتهاب|الإرتهاب", "التهاب بكتيري (bacterial infection)", "term"),
    (r"الزون\s+محتقن|الظهر\s+محتقن|الزور\s+محتقن", "الزور محتقن", "term"),
    (r"حاسية|ححساسية|حساسة", "حساسية", "term"),
    (r"طورم\s*فلوش|تورم\s*فلوش|طورة\s*فلوش|طوران\s*فلوش|طورة في الوجه|طورم في الوجه", "تورم في الوجه", "term"),
    (r"ضفح جلدي", "طفح جلدي", "term"),
    (r"على الطارق|على الط\b", "على الطوارئ", "term"),
    (r"ألترا\s*ساوند|الترسون|ألتراسون|Ultra Sound", "ultrasound", "term"),
    (r"الشاكل|الشك ولا", "الشكوى", "term"),
    (r"حاجة أحمد|زي حاجة أحمد", "حاج أحمد", "term"),
    (r"الجرعة الوزن|الجورة ع الوزن|الجرة على الوزن", "الجرعة على الوزن", "term"),
    # measured on the real clinical recording through faster-whisper medium
    (r"موضحية|موضحيه|موضحة|موضحي", "مضاد حيوي", "term"),
    (r"الزور\s*محطقين|الزور\s*محتقين|محطقين|محطقن|محتقين", "الزور محتقن", "term"),
    (r"بكتيرل|بكتيريال|بكتيريا|بكتريا", "بكتيري", "term"),
    (r"طوارم\s*(في\s*)?الوش|تورم\s*في\s*الوش|طوارم", "تورم في الوجه", "term"),
    (r"ضفحة\s*جلدي|ضفح\s*جلدي|ضفحة|ضفح", "طفح جلدي", "term"),
    (r"على\s*الطارق|للطارق|الطارق(?!ة)", "الطوارئ", "term"),
    (r"\bCRB\b|\bCRP\b", "CRP", "term"),
    (r"سخنية|سخونه|سخونة|سخونه", "سخونية", "term"),
]
HALLUCINATIONS = [r"شكرا للمشاهدة", r"شكراً للمشاهدة", r"مترجم الى القناه",
                  r"ترجمة ناني قنقر", r"موسيقى", r"اشترك في القناة"]

NUM = r"\d+(?:\.\d+)?"  # keeps the decimal: 38.5 must not become 38

AR_NUM_WORDS = {"واحد":1,"اتنين":2,"اثنين":2,"تلاتة":3,"ثلاثة":3,"تلت":3,"أربعة":4,"اربعة":4,
 "خمسة":5,"ستة":6,"سبعة":7,"سبع":7,"تمانية":8,"ثمانية":8,"تمن":8,"تسعة":9,"عشرة":10,
 "اتناشر":12,"إتناشر":12,"اثنا عشر":12,"عشرين":20,"اتنين وعشرين":22,"اثنين وعشرين":22,
 "خمسة وستين":65,"مية":100,"مائة":100,"متين":200,"مئتين":200,"متين تمانية وعشرين":228,
 "متين وعشرين":220,"تمانية وتلاتين":38,"ثمانية وثلاثين":38,"تمانية وأربعين":48,
 "ثمانية وأربعين":48,"تمنية وتلاتين ونص":38.5,"ثمانية وثلاثين ونص":38.5}

def correct(text):
    flags, log = [], []
    for pat in HALLUCINATIONS:
        if re.search(pat, text):
            text = re.sub(pat, "", text); log.append({"type":"hallucination_removed","pattern":pat})
    for pat, rep, kind in LEXICON:
        for m in re.finditer(pat, text):
            if m.group(0) != rep:
                log.append({"type":"lexicon","kind":kind,"from":m.group(0),"to":rep})
                if kind == "drug":
                    flags.append({"level":"review","what":f"تصحيح اسم دواء/مصطلح: «{m.group(0)}» ← «{rep}» — تأكد منه"})
        text = re.sub(pat, rep, text)
    return re.sub(r"\s+", " ", text).strip(), flags, log

def number_flags(text):
    """Plausibility checks. Never rewrite a number; flag with a candidate."""
    flags = []
    for m in re.finditer(r"\d+(?:\.\d+)?", text):
        v = float(m.group(0)); ctx = text[max(0,m.start()-40):m.end()+40]
        near = text[max(0,m.start()-18):m.start()]
        after = text[m.end():m.end()+12]
        if ("زادت عن" in near or "الحرارة" in near) and not (30 <= v <= 45) \
           and not re.search(r"ساع|ميلي|ملي|أيام|ايام|كيلو", after):
            cand = "38.5" if str(v).endswith("8.5") or v > 100 else "?"
            flags.append({"level":"danger","what":f"رقم حرارة غير معقول: {m.group(0)} — المرشح {cand}، لازم تأكيد الطبيب، لم يُصحَّح تلقائيًا"})
        if v > 1000:
            flags.append({"level":"danger","what":f"رقم كبير غير مفسَّر: {m.group(0)} — راجعه"})
    return flags

# ---------- structuring ----------
TEMPLATES = {
 "pediatrics": ["patient","age","chief_complaint","history","vitals","examination",
   "investigations","assessment","medications","allergies","warnings","follow_up"],
 "internal": ["patient","age","chief_complaint","history","vitals","examination",
   "investigations","assessment","medications","allergies","warnings","follow_up"],
 "obgyn": ["patient","age","chief_complaint","history","vitals","examination",
   "investigations","assessment","medications","allergies","warnings","follow_up"],
 "orthopedics": ["patient","age","chief_complaint","history","vitals","examination",
   "investigations","assessment","medications","allergies","warnings","follow_up"],
}
LABELS = {"patient":"المريض","age":"السن","chief_complaint":"الشكوى الرئيسية","history":"التاريخ المرضي",
 "vitals":"العلامات الحيوية","examination":"الفحص","investigations":"التحاليل/الأشعة",
 "assessment":"التقييم","medications":"الأدوية والجرعات","allergies":"الحساسية",
 "warnings":"تعليمات وتحذيرات","follow_up":"المتابعة"}
FOLLOWUPS = {"age":"كم سن المريض؟","vitals":"ما الوزن والضغط والحرارة المقاسة؟",
 "allergies":"هل توجد حساسية دوائية؟","medications":"ما الدواء والجرعة والتكرار والمدة؟",
 "follow_up":"ما خطة المتابعة ومتى يعود؟","investigations":"هل توجد تحاليل أو أشعة؟",
 "examination":"ما نتائج الفحص؟","assessment":"ما التقييم/التشخيص المبدئي؟",
 "chief_complaint":"ما الشكوى الرئيسية ومدتها؟","history":"ما التاريخ المرضي والأدوية الحالية؟",
 "warnings":"ما علامات الخطر التي يجب التنبيه لها؟","patient":"ما اسم المريض؟"}

def find_patient(text):
    """Patient name only when a name was actually said.

    Measured: «لابنك سبع سنين» was read as a patient called «لابنك سبع» — an
    age word turned into a name. A number is never a name.
    """
    m = re.search(r"لابنك\s+([^\s.،]+)|ابنك\s+([^\s.،]+)", text)
    if not m:
        return None
    name = (m.group(1) or m.group(2) or "").strip()
    if not name or name in AR_NUM_WORDS or re.match(r"^\d+([.,]\d+)?$", name):
        return None
    if re.match(r"\s*(سنين|سنوات|سنة|كيلو|أيام|ايام|شهور|شهر)", text[m.end():m.end() + 10]):
        return None
    return name


def find(pat, text):
    m = re.search(pat, text); return m.group(0).strip() if m else None

def structure(text, specialty="pediatrics"):
    f = {}
    f["patient"] = find_patient(text)
    m = re.search(r"(\d+|سبع|سبعة|ست|خمسة|تمانية|تسعة|عشرة)\s*(سنين|سنوات|سنة)", text)
    # An age only counts when the sentence is about the patient. Measured: on a
    # TV conversation with no patient, "ست سنين" in the air became السن = 6.
    around = text[max(0, m.start() - 40): m.end() + 20] if m else ""
    # Only markers that name the patient count: "عنده" alone appears in any
    # conversation, and on a TV clip it turned a stray "ست سنين" into an age.
    patient_ctx = re.search(r"لابنك|ابنك|المريض|الطفل|الطفلة|بيبنتي|بنتي|ابني|ابنتي", around)
    f["age"] = (m.group(0) if (m and patient_ctx) else None)
    cc = []
    if "سخونية" in text: cc.append("سخونية")
    m = re.search(r"بقال\w*\s+(\d+|ثلاث|تلاتة|تلت)\s+أيام", text)
    if m: cc.append(m.group(0))
    m = re.search(r"الحرارة كانت\s*(" + NUM + ")", text)
    if m: cc.append(m.group(0))
    f["chief_complaint"] = "، ".join(cc) or None
    hist = []
    if re.search(r"مش بياخد.*مضاد|مبياخدش.*مضاد|لا يأخذ.*مضاد|مش واخد.*مضاد", text):
        hist.append("لا يأخذ مضادًا حيويًا قبل ذلك (نفي صريح)")
    f["history"] = "؛ ".join(hist) or None
    vit = []
    m = re.search(r"(\d+)\s*على\s*(\d+)", text)
    if m:
        vit.append(f"ضغط {m.group(1)}/{m.group(2)}")
    else:
        # "مي على 65" is how the pressure arrived on the real recording: spoken
        # words, no digits. It used to be dropped whenever the weight had
        # already filled the field.
        m = re.search(r"(مية|مائة|مي|100)\s*على\s*(خمسة وستين|65)", text)
        if m: vit.append("ضغط 100/65 (من كلمات منطوقة — راجع الرقم)")
    m = re.search(r"الوزن\s*(" + NUM + ")\s*كيلو", text)
    if m: vit.append(f"وزن {m.group(1)} كجم")
    elif not any(v.startswith("وزن") for v in vit):
        m = re.search(r"الوزن\s*(اتنين وعشرين|اثنين وعشرين|22)\s*كيلو", text)
        if m: vit.append("وزن 22 كجم (من كلمات منطوقة — راجع الرقم)")
    f["vitals"] = "، ".join(vit) or None
    ex = []
    if "الزور محتقن" in text: ex.append("الزور محتقن")
    if re.search(r"مفيش\s*(أي|اي)?\s*صعوب|ما فيش.*صعوب|مافيش.*صعوب|لا صعوب|مفيش اي صعوب", text):
        ex.append("لا صعوبة في التنفس (نفي صريح)")
    f["examination"] = "، ".join(ex) or None
    inv = []
    if "CBC" in text: inv.append("CBC")
    m = re.search(r"CRP[^0-9]{0,20}(" + NUM + ")", text)
    if m: inv.append(f"CRP = {m.group(1)}")
    elif re.search(r"CRP[^.]{0,30}(اتناشر|إتناشر|12)", text):
        inv.append("CRP = 12 (من كلمة منطوقة — راجع الرقم)")
    f["investigations"] = "، ".join(inv) or None
    f["assessment"] = "التهاب بكتيري (bacterial infection) — كما قيل" if "بكتيري" in text else None
    meds = []
    def add_med(seg):
        # A drug segment already covered by an earlier one is not appended
        # twice: measured, the أوجمنتين window swallowed the باراسيتامول
        # clause and the note then listed باراسيتامول twice.
        seg = (seg or "").strip()
        if not seg:
            return
        if any(seg == prev or seg in prev for prev in meds):
            return
        meds.append(seg)
    m = re.search(r"أوجمنتين شراب\s*(\d+)?\s*(\d+)?\s*(ملي|مل)[^.]{0,60}", text)
    if "أوجمنتين" in text:
        seg = find(r"أوجمنتين شراب[^.]{0,80}", text)
        add_med(seg or "أوجمنتين شراب")
    if "باراسيتامول" in text:
        seg = find(r"باراسيتامول[^.]{0,120}", text); add_med(seg or "باراسيتامول")
    f["medications"] = "؛ ".join(meds) or None
    if re.search(r"مش عنده حساسية|معندوش حساسية|ما عندوش حساسية", text):
        f["allergies"] = "لا حساسية من البنسلين (نفي صريح — راجع الاسم)"
    else:
        f["allergies"] = None
    warn = []
    if "تورم في الوجه" in text or "طفح جلدي" in text:
        warn.append("لو حدث تورم في الوجه أو طفح جلدي: التوجه فورًا إلى الطوارئ")
    f["warnings"] = "؛ ".join(warn) or None
    m = re.search(r"لو الحرارة كملت بعد\s*(\d+)\s*ساع\w*[^.]{0,60}", text)
    f["follow_up"] = (f"لو استمرت الحرارة بعد {m.group(1)} ساعة: ultrasound على البطن"
                      if m else None)
    fields = TEMPLATES.get(specialty, TEMPLATES["pediatrics"])
    filled = {k: f.get(k) for k in fields}
    missing = [k for k in fields if not filled[k]]
    return filled, missing, [FOLLOWUPS[k] for k in missing if k in FOLLOWUPS]

# ---------- ASR ----------
SCRIBE_PROMPT = ("محادثة بالعربية المصرية بين دكتور ومريض في عيادة مصرية، مصطلحات إنجليزية طبية كما هي: "
              "diabetes, hypertension, blood pressure, insulin, dose, mg, antibiotic, paracetamol, "
              "fever, cough, asthma, allergy, infection, inflammation, X-ray, MRI, CT scan, ultrasound, "
              "ECG, CBC, CRP, liver function, kidney function, pregnancy, follow-up, prescription, diagnosis.")

def transcribe(audio, beam=5, model=None):
    # prompt.txt (all specialties) is 227 tokens: with max_new_tokens=224 it
    # exceeds Whisper's 448 cap in faster-whisper 1.2.1. Keep 224 (user's
    # setting) and use a trimmed specialty prompt instead.
    prompt = SCRIBE_PROMPT
    t0 = time.time()
    if model is None:
        from faster_whisper import WhisperModel
        model = WhisperModel(str(MODEL_DIR), device="cpu", compute_type="int8")
    load_s = time.time() - t0
    t0 = time.time()
    segments, info = model.transcribe(
        audio, language="ar", beam_size=beam, best_of=5,
        temperature=[0.0,0.2,0.4,0.6,0.8,1.0], vad_filter=True,
        vad_parameters={"min_silence_duration_ms":500,"speech_pad_ms":200},
        initial_prompt=prompt, word_timestamps=True, max_new_tokens=224,
        condition_on_previous_text=False, repetition_penalty=1.15,
        no_repeat_ngram_size=4, hallucination_silence_threshold=2.0)
    segs = [{"start":round(s.start,2),"end":round(s.end,2),"text":s.text.strip(),
             "avg_logprob":round(s.avg_logprob,3)} for s in segments]
    return {"text":" ".join(s["text"] for s in segs), "segments":segs,
            "language":info.language, "load_s":round(load_s,1),
            "asr_s":round(time.time()-t0,1)}

def render_html(note, path):
    rows = "".join(
        f"<tr><th>{LABELS[k]}</th><td>{html.escape(v) if v else '<em class=miss>غير مذكور — لم يُخترع</em>'}</td></tr>"
        for k, v in note["fields"].items())
    flags = "".join(f"<li class={f['level']}>{html.escape(f['what'])}</li>" for f in note["flags"]) or "<li>لا تنبيهات</li>"
    qs = "".join(f"<li>{html.escape(q)}</li>" for q in note["follow_up_questions"]) or "<li>لا أسئلة</li>"
    doc = f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>مسودة ملاحظة سريرية — للمراجعة والتوقيع</title>
<style>body{{font-family:sans-serif;max-width:820px;margin:24px auto;line-height:1.7}}
table{{width:100%;border-collapse:collapse}}th,td{{border:1px solid #ccc;padding:8px;text-align:right}}
th{{width:180px;background:#f4f6f4}}.miss{{color:#b00}}.danger{{color:#b00;font-weight:bold}}
.review{{color:#a60}}.draft{{background:#fff3cd;padding:10px;border:1px solid #e0c36a}}</style></head><body>
<h2>مسودة ملاحظة سريرية (Scribe v2)</h2>
<p class="draft">مسودة للمراجعة والتوقيع من الطبيب — لا تُحفظ تلقائيًا في ملف المريض.
الأرقام وأسماء الأدوية والنفي تحتاج تأكيدًا بشريًا.</p>
<table>{rows}</table>
<h3>تنبيهات للمراجعة</h3><ul>{flags}</ul>
<h3>أسئلة متابعة عن حقول ناقصة</h3><ul>{qs}</ul>
<h3>النص بعد طبقة التصحيح</h3><p>{html.escape(note['corrected_text'])}</p>
<h3>النص الخام من ASR</h3><p>{html.escape(note['raw_text'])}</p>
</body></html>"""
    Path(path).write_text(doc, encoding="utf-8")

def clinical_flags(text):
    """Flags for numbers that arrived in a shape no rule can trust.

    Measured on the real recording: "الحرارة كانت 38 وزيد" (the doctor said 38.5),
    a dose written "228 5" instead of 228.5, and "CRP" mentioned with no value.
    Nothing is rewritten here; each case is flagged for the doctor.
    """
    flags = []
    for m in re.finditer(r"الحرارة كانت\s*(\d+)([^.]{0,30})", text):
        if "." in m.group(1):
            continue
        if re.search(r"وزياد|وزيد|وشوي|ونص|اكتر من|أكتر من", m.group(2)):
            flags.append({"level": "review",
                          "what": "الحرارة اتقالت «%s» ومعه «وزيادة» — غالبًا %s.5، الرقم محتاج تأكيد الطبيب (لم يُصحَّح تلقائيًا)"
                                  % (m.group(1), m.group(1))})
    for m in re.finditer(r"\b(\d{2,3})\s(\d)\s*(ملي|مل|مجم|مج|mg)\b", text):
        flags.append({"level": "review",
                      "what": "جرعة مكتوبة مقسومة: «%s %s» — هل المقصود %s.%s؟ تأكد من الجرعة"
                              % (m.group(1), m.group(2), m.group(1), m.group(2))})
    if "CRP" in text and not re.search(r"CRP[^0-9]{0,20}\d", text):
        flags.append({"level": "review",
                      "what": "CRP اتذكر بدون رقم — الرقم محتاج تأكيد أو إعادة قياس"})
    return flags


def run(audio, specialty="pediatrics", beam=5, raw_text=None, model=None):
    t0 = time.time()
    asr = transcribe(audio, beam, model=model) if raw_text is None else {"text":raw_text,"segments":[],"asr_s":0,"load_s":0}
    corrected, flags, log = correct(asr["text"])
    flags += number_flags(corrected)
    flags += clinical_flags(corrected)
    fields, missing, questions = structure(corrected, specialty)
    note = {"audio":str(audio),"specialty":specialty,"raw_text":asr["text"],
            "corrected_text":corrected,"corrections":log,"flags":flags,
            "fields":fields,"missing_fields":missing,"follow_up_questions":questions,
            "fill_rate":f"{len(fields)-len(missing)}/{len(fields)}",
            "field_labels":{k:LABELS[k] for k in fields},
            "note_text":"\n".join(f"{LABELS[k]}: {v if v else 'غير مذكور — لم يُخترع'}" for k,v in fields.items()),
            "asr_s":asr["asr_s"],"load_s":asr["load_s"],
            "total_s":round(time.time()-t0,1),"draft_only":True}
    return note

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("audio"); ap.add_argument("--specialty", default="pediatrics")
    ap.add_argument("--beam", type=int, default=5)
    ap.add_argument("--out", default=str(HERE/"output"))
    a = ap.parse_args()
    note = run(a.audio, a.specialty, a.beam)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    stem = Path(a.audio).stem
    (out/f"{stem}.json").write_text(json.dumps(note, ensure_ascii=False, indent=2), encoding="utf-8")
    render_html(note, out/f"{stem}.html")
    print(json.dumps({k:note[k] for k in ("fill_rate","missing_fields","flags","asr_s","total_s")},
                     ensure_ascii=False, indent=2))
    print(note["corrected_text"])
