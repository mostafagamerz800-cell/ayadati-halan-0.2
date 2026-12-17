import {PILOT} from '../lib/pilotBackend';
import { translate } from "../lib/clinic.i18n";
import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Info,
  MapPin,
} from "lucide-react";
import {
  clinicConfig,
  type Language,
  type ClinicConfig,
} from "../lib/clinic.config";
import { addBooking } from "../lib/devSync";
import {
  availableSlots,
  readBookingDraft,
  saveBookingDraft,
  clearBookingDraft,
  slotLabel,
  type Slot,
} from "../lib/pilotBackend";

import { normalizeEgyptianMobile } from "../lib/egyptianMobile";

const mobileError = (lang: Language) => lang === "ar"
  ? "اكتب رقم موبايل مصري من ١١ رقم يبدأ بـ 010 أو 011 أو 012 أو 015، أو اكتبه بصيغة +20 أو 0020."
  : "Enter an Egyptian mobile number starting with 010, 011, 012 or 015. You can also use +20 or 0020.";

export function BookingStepper({
  lang,
  config = clinicConfig,
}: {
  lang: Language;
  config?: ClinicConfig;
}) {
  const uniqueId = React.useId();
  const ids = {
    name: `${uniqueId}-name`,
    phone: `${uniqueId}-phone`,
    date: `${uniqueId}-date`,
    note: `${uniqueId}-note`,
    hint: `${uniqueId}-hint`,
  };
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [saving,setSaving] = useState(false);
  const writeLock=useRef(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(() => {
    // A visitor who typed their details before signing up gets them back after the
    // round trip through the auth screen, on this device.
    const draft = PILOT ? readBookingDraft() : null;
    return {
      branch: "",
      type: draft?.type || "new",
      name: draft?.name || "",
      phone: draft?.phone || "",
      date: draft?.date || "",
      note: draft?.note || "",
      slotId: draft?.slotId || "",
      slotAt: draft?.slotAt || 0,
    };
  });
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const update = (key: keyof typeof form, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setError("");
  };
  const loadSlots = async (date: string) => {
    if (!PILOT || !date) return;
    setSlotsLoading(true);
    setSlots([]);
    try {
      setSlots(await availableSlots(date));
    } catch {
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  };
  const branches = config.verified ? config.branches : [];
  const today = new Date();
  const minDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const advance = () => {
    if (step === 0 && branches.length > 0 && !form.branch) {
      setError(translate(lang, "text_848b206c12"));
      return;
    }
    if (step === 1) {
      if (form.name.trim().split(/\s+/).length < 2) {
        setError(translate(lang, "text_8f7f6b0355"));
        return;
      }
      if (!normalizeEgyptianMobile(form.phone)) {
        setError(mobileError(lang));
        return;
      }
      if(PILOT&&(!form.date||!form.slotId)){setError('اختر اليوم والساعة التي تناسبك.');return;}
      if (form.date && form.date < minDate) {
        setError(translate(lang, "text_f1acab8c7c"));
        return;
      }
    }
    setError("");
    setStep((previous) => previous + 1);
    requestAnimationFrame(() => heading.current?.focus());
  };
  if (done)
    return (
      <div className="booking-complete" role="status">
        <CheckCircle2 size={42} />
        <h3>{PILOT ? "اتحفظ طلب التجربة" : translate(lang, "text_8745013f6b")}</h3>
        <p>{PILOT ? "الطلب محفوظ في قاعدة التجربة. هذا ليس موعداً طبياً حقيقياً." : translate(lang, "text_371098e27b")}</p>
        <button
          className="clinic-button secondary"
          onClick={() => {
            setDone(false);
            setStep(0);
            setForm({
              branch: "",
              type: "new",
              name: "",
              phone: "",
              date: "",
              note: "",
              slotId: "",
              slotAt: 0,
            });
            setSlots([]);
          }}
        >
          {PILOT ? "طلب تجريبي جديد" : translate(lang, "text_3470574853")}
        </button>
      </div>
    );
  return (
    <div className="booking-stepper">
      <div className="notice">
        <Info size={18} />
        <p>{PILOT ? "المواعيد هنا حقيقية على عيادة التجربة: اختر يوماً وساعة، ويُحجز الموعد باسمك ولا يستطيع غيرك أخذه. هذه النسخة لا ترسل رسائل تأكيد بعد." : translate(lang, "text_7e106b8f6a")}</p>
      </div>
      <ol
        className="booking-progress"
        aria-label={translate(lang, "text_a293b4d6ae")}
      >
        {[
          translate(lang, "text_b5f12d4787"),
          translate(lang, "text_9a6824632f"),
          translate(lang, "text_a01b4e474e"),
        ].map((label, index) => (
          <li
            key={label}
            aria-current={step === index ? "step" : undefined}
            className={index <= step ? "active" : ""}
          >
            <span>{index < step ? <Check size={15} /> : index + 1}</span>
            <b>{label}</b>
          </li>
        ))}
      </ol>
      <form aria-busy={saving} key={step}
        onSubmit={async (event) => {
          event.preventDefault();
          if (step < 2) advance();
          else {
            // DEV-COPY Stage 1: actually file the request into the shared
            // demo store so reception sees it (fake data, this device only).
            const phone = normalizeEgyptianMobile(form.phone);
            if (!phone) { setError(mobileError(lang)); return; }
            if(writeLock.current)return;
            writeLock.current=true;setSaving(true);
            try { await addBooking({
              name: form.name,
              phone: PILOT ? phone : `0${phone.slice(3)}`,
              type: form.type,
              date: form.date,
              note: PILOT ? "" : form.note,
              slotId: form.slotId || undefined,
              slotAt: form.slotAt || undefined,
            });
            clearBookingDraft();
            setDone(true);
            setForm({
              branch: "",
              type: "new",
              name: "",
              phone: "",
              date: "",
              note: "",
              slotId: "",
              slotAt: 0,
            });
            } catch {
              saveBookingDraft({ name: form.name, phone: form.phone, type: form.type, date: form.date, note: form.note, slotId: form.slotId, slotAt: form.slotAt });
              setError(PILOT ? "لم يتم حفظ الطلب. سجّل الدخول وارجع للصفحة، بياناتك محفوظة على الجهاز ده. لو الميعاد اتحجز في الوقت ده اختار ميعاد تاني." : "لم يتم حفظ الطلب. لازم تسجّل الدخول وتتأكد من الاتصال. استخدم بيانات وهمية فقط.");
            } finally {writeLock.current=false;setSaving(false);}
          }
        }}
        noValidate
      >
        <h3 ref={heading} tabIndex={-1} className="step-heading">
          {
            [
              translate(lang, "text_2cbe8dd394"),
              translate(lang, "text_b7fed64426"),
              translate(lang, "text_7eb805fdc5"),
            ][step]
          }
        </h3>
        {step === 0 && (
          <div className="form-stack">
            <fieldset>
              <legend>{translate(lang, "text_fa1be395af")}</legend>
              {branches.length ? (
                branches.map((branch) => (
                  <label
                    className={`branch-option ${form.branch === branch.id ? "selected" : ""}`}
                    key={branch.id}
                  >
                    <input
                      type="radio"
                      name="branch"
                      value={branch.id}
                      checked={form.branch === branch.id}
                      onChange={(e) => update("branch", e.target.value)}
                    />
                    <div>
                      <strong>{branch.name[lang]}</strong>
                      {branch.address && <p>{branch.address[lang]}</p>}
                      {branch.hours?.map((hour, i) => (
                        <p key={i}>{hour[lang]}</p>
                      ))}
                      {branch.fee != null && (
                        <p>
                          {branch.fee} {translate(lang, "text_407a467cf3")}
                        </p>
                      )}
                    </div>
                  </label>
                ))
              ) : (
                <div className="empty-branch">
                  <MapPin size={21} />
                  <div>
                    <strong>{translate(lang, "text_9106650bd9")}</strong>
                    <p>{translate(lang, "text_50d2ae6eb4")}</p>
                  </div>
                </div>
              )}
            </fieldset>
            <fieldset>
              <legend>{translate(lang, "text_54361868a9")}</legend>
              <div className="visit-types">
                {[
                  ["new", translate(lang, "text_9ff6339554")],
                  ["followup", translate(lang, "text_edc5598c8b")],
                ].map(([value, label]) => (
                  <label
                    key={value}
                    className={`choice ${form.type === value ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="type"
                      checked={form.type === value}
                      onChange={() => update("type", value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}
        {step === 1 && (
          <div className="form-stack">
            <label htmlFor={ids.name}>
              {translate(lang, "text_75881bfeb8")} <span>*</span>
            </label>
            <input
              id={ids.name}
              autoComplete="off"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              maxLength={100}
              required
              aria-invalid={error ? true : undefined}
            />
            <label htmlFor={ids.phone}>
              {translate(lang, "text_4259c08f6b")} <span>*</span>
            </label>
            <input
              id={ids.phone}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              dir="ltr"
              placeholder="01012345678"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              maxLength={22}
              required
              aria-describedby={ids.hint}
            />
            <p id={ids.hint} className="field-hint">
              {translate(lang, "text_d40ad20ce1")}
            </p>
            <label htmlFor={ids.date}>
              {translate(lang, "text_d9d7be34a2")}
            </label>
            <input
              id={ids.date}
              type="date"
              min={minDate}
              value={form.date}
              onChange={(e) => {
                update("date", e.target.value);
                update("slotId", "");
                update("slotAt", "");
                void loadSlots(e.target.value);
              }}
            />
            <p className="field-hint">{translate(lang, "text_5583ec9342")}</p>
            {PILOT && form.date && (
              <fieldset className="slot-picker">
                <legend>المواعيد المتاحة يوم {form.date}</legend>
                {slotsLoading && <p role="status">بنجيب المواعيد المتاحة...</p>}
                {!slotsLoading && slots.length === 0 && (
                  <p role="status">لا توجد مواعيد متاحة في هذا اليوم. جرّب يوماً آخر.</p>
                )}
                <div className="slot-grid">
                  {slots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      className={`slot-chip ${form.slotId === slot.id ? "selected" : ""}`}
                      aria-pressed={form.slotId === slot.id}
                      onClick={() => {
                        setForm((previous) => ({ ...previous, slotId: slot.id, slotAt: slot.at }));
                        setError("");
                      }}
                    >
                      <bdi>{slotLabel(slot.id)}</bdi>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        )}
        {step === 2 && (
          <div className="form-stack">
            <dl className="review-details">
              <div>
                <dt>{translate(lang, "text_54361868a9")}</dt>
                <dd>
                  {form.type === "new"
                    ? translate(lang, "text_9ff6339554")
                    : translate(lang, "text_edc5598c8b")}
                </dd>
              </div>
              <div>
                <dt>{translate(lang, "text_fa1be395af")}</dt>
                <dd>
                  {branches.find((branch) => branch.id === form.branch)?.name[
                    lang
                  ] || translate(lang, "text_aae94980f2")}
                </dd>
              </div>
              <div>
                <dt>{translate(lang, "text_78e727ee84")}</dt>
                <dd>{form.name}</dd>
              </div>
              <div>
                <dt>{translate(lang, "text_37af86df04")}</dt>
                <dd dir="ltr">{normalizeEgyptianMobile(form.phone)}</dd>
              </div>
              {form.date && (
                <div>
                  <dt>{translate(lang, "text_a1a71adb4d")}</dt>
                  <dd dir="ltr">
                    {form.date}
                    {form.slotId ? ` · ${slotLabel(form.slotId)}` : ""}
                  </dd>
                </div>
              )}
            </dl>
            {!PILOT && <details>
              <summary>{translate(lang, "text_cb860abc49")}</summary>
              <label className="sr-only" htmlFor={ids.note}>
                {translate(lang, "text_9a211efc33")}
              </label>
              <textarea
                id={ids.note}
                rows={3}
                maxLength={300}
                placeholder={translate(lang, "text_18e28faca8")}
                disabled={PILOT} value={PILOT ? "" : form.note}
                onChange={(e) => update("note", e.target.value)}
              />
            </details>}
            <p className="field-hint">{PILOT ? "طلب وهمي محفوظ في قاعدة التجربة بعد تأكيد الحفظ فقط. ليس موعداً طبياً، ولا يوجد تواصل أو رسائل." : translate(lang, "text_c374473b87")}</p>
          </div>
        )}
        <p className="form-error" role="alert">
          {error}
        </p>
        {saving&&<p role="status">جاري حفظ الطلب. استنى تأكيد الحفظ، ومتقفلش الصفحة.</p>}
        <div className="booking-controls">
          {step > 0 && (
            <button
              type="button"
              className="clinic-button secondary"
              disabled={saving}
              onClick={() => {
                setStep((previous) => previous - 1);
                setError("");
              }}
            >
              {translate(lang, "text_92b9ba7727")}
            </button>
          )}
          <button type="submit" disabled={saving} className="clinic-button primary">
            {step === 2
              ? (PILOT ? "حفظ طلب التجربة" : translate(lang, "text_7bf22a99f4"))
              : translate(lang, "text_4ea85cc4e9")}
            {lang === "ar" ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
          </button>
        </div>
      </form>
    </div>
  );
}
