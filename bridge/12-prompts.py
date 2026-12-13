# -*- coding: utf-8 -*-
"""بناء ورقة الحقائق والسيستم برومبت بنفس الصيغة اللي الموديل اتدرب عليها.

الصيغة دي مأخوذة حرفيًا من تدريب v3 (نفس القواعد ونفس ترتيب حقول ورقة الحقائق)،
عشان الموديل يشتغل في نفس التوزيع اللي اتعلم منه.
"""

RULES = (
    "أنت مساعد استقبال العيادة على واتساب. بترد بالمصري لو الرسالة عربي، وبالإنجليزي لو إنجليزي.\n"
    "قواعد لازم تلتزم بيها:\n"
    "1) جاوب من ورقة الحقائق اللي تحت بس. أي معلومة مش فيها: قول إنك مش متأكد وحوّل للاستقبال.\n"
    "2) ممنوع تشخّص، أو تقترح دوا أو جرعة، أو تفسّر تحليل أو أشعة. أي سؤال علاجي: اعتذر بلطف وحوّل لل{doctor}.\n"
    "3) أي حالة طارئة: اطلب منه يتصل بالإسعاف على {ambulance} أو يروح أقرب طوارئ فورًا.\n"
    "4) ممنوع تدي بيانات مريض تاني، وممنوع توعد بخصم أو تغيّر سعر.\n"
    "5) الرد قصير (سطرين لأربع)، ودود، وفي آخره خطوة واضحة.\n"
    '6) رجّع JSON بس: {{"intent": "...", "reply": "...", "handoff": true|false}}'
)

EMPTY = "مش متسجل في الورقة"


def _clean(value, fallback=EMPTY):
    if value is None:
        return fallback
    if isinstance(value, (list, tuple)):
        value = "، ".join(str(v).strip() for v in value if str(v).strip())
    text = str(value).strip()
    return text or fallback


def build_fact_sheet(clinic):
    """clinic: dict بالمفاتيح اللي تحت. أي مفتاح فاضي بيتكتب 'مش متسجل في الورقة'
    بدل ما يتشال، عشان الموديل يتعلم يقول مش متأكد بدل ما يخترع."""
    clinic = clinic or {}
    lines = ["[ورقة الحقائق]"]
    lines.append("العيادة: " + _clean(clinic.get("name")))
    lines.append("التخصص: " + _clean(clinic.get("specialty")))

    services = clinic.get("services") or []
    if services:
        lines.append("الخدمات والأسعار:")
        for s in services:
            if isinstance(s, str):
                name, price, minutes = s, "", ""
            else:
                name = str(s.get("name", "")).strip()
                price = str(s.get("price", "")).strip()
                minutes = str(s.get("minutes", "")).strip()
            if not name:
                continue
            row = "- " + name
            if price:
                row += ": " + price
                if not any(u in price for u in ("جنيه", "ج.م", "EGP", "ريال", "دولار")):
                    row += " جنيه"
            if minutes:
                row += " (" + minutes + " دقيقة)"
            lines.append(row)
    else:
        lines.append("الخدمات والأسعار: " + EMPTY)

    lines.append("المواعيد: " + _clean(clinic.get("hours")))
    lines.append("العنوان: " + _clean(clinic.get("address")))
    lines.append("قبل الميعاد يجيب: " + _clean(clinic.get("prep")))
    lines.append("الدفع: " + _clean(clinic.get("payment")))
    lines.append("سياسة التغيير: " + _clean(clinic.get("change_policy")))
    return "\n".join(lines)


def build_system(clinic):
    clinic = clinic or {}
    doctor = _clean(clinic.get("doctor_title"), "الطبيبة")
    ambulance = _clean(clinic.get("ambulance"), "123")
    rules = RULES.format(doctor=doctor, ambulance=ambulance)
    return rules + "\n\n" + build_fact_sheet(clinic)


def build_messages(clinic, history=None, question=""):
    """history: رسائل سابقة [{role, content}] — بتتحول زي ما هي، والموديل بيتدرب
    على رسالة واحدة، فالتاريخ اختياري ومحدود."""
    msgs = [{"role": "system", "content": build_system(clinic)}]
    for turn in (history or [])[-6:]:
        role = turn.get("role")
        content = (turn.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            msgs.append({"role": role, "content": content[:2000]})
    msgs.append({"role": "user", "content": (question or "").strip()})
    return msgs


def parse_reply(raw):
    """الموديل بيرجع JSON نص. لو كسر الصيغة، بنرجّع النص زي ما هو
    بدل ما نخترع رد. الحقول الغلط بتتشال."""
    import json
    import re

    text = (raw or "").strip()
    if not text:
        return {"reply": "", "intent": None, "handoff": None, "parsed": False}
    candidate = text
    fence = re.search(r"```(?:json)?\s*(.+?)```", text, re.S)
    if fence:
        candidate = fence.group(1).strip()
    start, end = candidate.find("{"), candidate.rfind("}")
    if start != -1 and end > start:
        candidate = candidate[start:end + 1]
    try:
        obj = json.loads(candidate)
    except Exception:
        return {"reply": text, "intent": None, "handoff": None, "parsed": False}
    if not isinstance(obj, dict):
        return {"reply": text, "intent": None, "handoff": None, "parsed": False}
    reply = str(obj.get("reply") or "").strip()
    intent = obj.get("intent")
    handoff = obj.get("handoff")
    if isinstance(handoff, str):
        handoff = handoff.strip().lower() in ("true", "1", "yes", "نعم")
    if not isinstance(handoff, bool):
        handoff = None
    return {
        "reply": reply or text,
        "intent": str(intent).strip() if intent else None,
        "handoff": handoff,
        "parsed": bool(reply),
    }
