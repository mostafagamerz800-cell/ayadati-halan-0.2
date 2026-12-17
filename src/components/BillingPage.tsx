import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  HeartPulse,
  Plus,
  Trash2,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import "./billing.css";

// ============================================================
// محاسبة الأطباء بالحجز — صفحة داخل موقع عيادتي حالا.
// نفس منطق صفحة الفواتير المتفق عليه: شرائح هامشية على عدد
// الحجوزات المؤكدة في الشهر (أول 50 بسعر، الـ100 اللي بعدهم بسعر
// أقل، وفوق 150 بسعر أقل)، حد أدنى اختياري، وتحصيل يدوي.
// البيانات على الجهاز فقط (localStorage) زي باقي تجربة البايلوت —
// مفيش دفع أونلاين ومفيش ربط بواتساب.
// ============================================================

type Counts = { c: number; x: number; n: number }; // مؤكد / ملغي / ما حضر
type Tier = { upTo: number | null; price: number };
type Doctor = { id: string; name: string; specialty: string };
type BillingState = {
  v: 1;
  tiers: Tier[];
  min: number;
  doctors: Doctor[];
  months: Record<string, Record<string, Counts>>;
  paid: Record<string, Record<string, boolean>>;
  demo: boolean;
};

const STORE_KEY = "ayadati_billing_v1";

const TIERS: Tier[] = [
  { upTo: 50, price: 10 },
  { upTo: 150, price: 8 },
  { upTo: null, price: 6 },
];

const DEMO_DOCTORS: Doctor[] = [
  { id: "d1", name: "د. أحمد سامي", specialty: "باطنة" },
  { id: "d2", name: "د. منى عبد الله", specialty: "أطفال" },
  { id: "d3", name: "د. كريم فؤاد", specialty: "قلب" },
  { id: "d4", name: "د. هدى الشريف", specialty: "جلدية" },
  { id: "d5", name: "د. عمرو حسن", specialty: "عظام" },
  { id: "d6", name: "د. سارة منير", specialty: "نساء وتوليد" },
];

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("ar-EG", {
    month: "long",
    year: "numeric",
  });
}

function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

// أرقام تجريبية ثابتة عشان العرض يطلع نفس الشكل كل مرة
function demoCounts(seed: number, monthIndex: number): Counts {
  const base = [38, 64, 121, 22, 47, 96][seed % 6];
  const wobble = ((seed * 7 + monthIndex * 13) % 17) - 8;
  const c = Math.max(4, base + wobble);
  return { c, x: Math.round(c * 0.18), n: Math.round(c * 0.07) };
}

function emptyState(): BillingState {
  return { v: 1, tiers: TIERS, min: 0, doctors: [], months: {}, paid: {}, demo: false };
}

function buildDemo(): BillingState {
  const now = new Date();
  const thisMonth = monthKey(now);
  const lastMonth = shiftMonth(thisMonth, -1);
  const months: BillingState["months"] = { [thisMonth]: {}, [lastMonth]: {} };
  DEMO_DOCTORS.forEach((d, i) => {
    months[thisMonth][d.id] = demoCounts(i + 1, 0);
    months[lastMonth][d.id] = demoCounts(i + 1, 1);
  });
  const paid: BillingState["paid"] = { [lastMonth]: {} };
  DEMO_DOCTORS.forEach((d, i) => {
    paid[lastMonth][d.id] = i % 3 === 0;
  });
  return { v: 1, tiers: TIERS, min: 0, doctors: DEMO_DOCTORS, months, paid, demo: true };
}

function load(): BillingState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BillingState;
      if (parsed && parsed.v === 1 && Array.isArray(parsed.doctors)) return parsed;
    }
  } catch {
    /* corrupted storage falls back to empty */
  }
  return emptyState();
}

function bill(count: number, tiers: Tier[], minimum: number) {
  const b1 = Math.min(count, 50);
  const b2 = Math.min(Math.max(count - 50, 0), 100);
  const b3 = Math.max(count - 150, 0);
  const a1 = b1 * tiers[0].price;
  const a2 = b2 * tiers[1].price;
  const a3 = b3 * tiers[2].price;
  const raw = a1 + a2 + a3;
  const total = count === 0 ? 0 : Math.max(minimum, raw);
  return { b1, b2, b3, a1, a2, a3, total, avg: count === 0 ? 0 : total / count };
}

const egp = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const num = (n: number) => n.toLocaleString("en-US");

export function BillingPage({ onBack }: { onBack: () => void }) {
  const [state, setStateRaw] = useState<BillingState>(load);
  const [month, setMonth] = useState(monthKey(new Date()));
  const [doctorId, setDoctorId] = useState("");
  const [entryDoctor, setEntryDoctor] = useState("");
  const [entryStatus, setEntryStatus] = useState<"c" | "x" | "n">("c");
  const [nameDraft, setNameDraft] = useState("");
  const [specDraft, setSpecDraft] = useState("");
  const [copied, setCopied] = useState(false);

  const setState = (next: BillingState) => {
    setStateRaw(next);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked — page still works for the session */
    }
  };

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY) setStateRaw(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const data = state;
  const monthData = data.months[month] || {};
  const paidMonth = data.paid[month] || {};

  const rows = useMemo(
    () =>
      data.doctors.map((d, i) => {
        const c = monthData[d.id] || { c: 0, x: 0, n: 0 };
        const b = bill(c.c, data.tiers, data.min);
        return {
          doctor: d,
          number: i + 1,
          counts: c,
          bill: b,
          amount: b.total,
          paid: !!paidMonth[d.id],
        };
      }),
    [data, monthData, paidMonth],
  );

  const totalConfirmed = rows.reduce((s, r) => s + r.counts.c, 0);
  const totalDue = rows.reduce((s, r) => s + r.amount, 0);
  const totalPaid = rows.filter((r) => r.paid).reduce((s, r) => s + r.amount, 0);

  const selected =
    rows.find((r) => r.doctor.id === doctorId) || rows[0] || null;
  const entryTarget = data.doctors.find((d) => d.id === entryDoctor) || data.doctors[0] || null;

  const setPrice = (index: number, raw: string) => {
    const value = Number(raw.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(value) || value < 0) return;
    const tiers = data.tiers.map((t, i) => (i === index ? { ...t, price: value } : t));
    setState({ ...data, tiers });
  };

  const setMinimum = (raw: string) => {
    const value = Number(raw.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(value) || value < 0) return;
    setState({ ...data, min: value });
  };

  const addBooking = (delta: 1 | -1) => {
    if (!entryTarget) return;
    const counts = monthData[entryTarget.id] || { c: 0, x: 0, n: 0 };
    const next: Counts = { ...counts };
    next[entryStatus] = Math.max(0, next[entryStatus] + delta);
    setState({
      ...data,
      months: { ...data.months, [month]: { ...monthData, [entryTarget.id]: next } },
    });
  };

  const setConfirmed = (id: string, raw: string) => {
    const value = Number(raw.replace(/[^\d]/g, ""));
    if (!Number.isFinite(value) || value < 0) return;
    const counts = monthData[id] || { c: 0, x: 0, n: 0 };
    setState({
      ...data,
      months: {
        ...data.months,
        [month]: { ...monthData, [id]: { ...counts, c: Math.round(value) } },
      },
    });
  };

  const togglePaid = () => {
    if (!selected) return;
    const nextPaid = { ...paidMonth, [selected.doctor.id]: !selected.paid };
    setState({ ...data, paid: { ...data.paid, [month]: nextPaid } });
  };

  const addDoctor = () => {
    const name = nameDraft.trim();
    if (!name) return;
    const id = `d${Date.now().toString(36)}`;
    const doctor: Doctor = { id, name, specialty: specDraft.trim() || "عام" };
    setState({ ...data, doctors: [...data.doctors, doctor], demo: false });
    setNameDraft("");
    setSpecDraft("");
    setDoctorId(id);
    setEntryDoctor(id);
  };

  const removeDoctor = (id: string) => {
    const months = Object.fromEntries(
      Object.entries(data.months).map(([m, per]) => {
        const rest = { ...per };
        delete rest[id];
        return [m, rest];
      }),
    );
    const paid = Object.fromEntries(
      Object.entries(data.paid).map(([m, per]) => {
        const rest = { ...per };
        delete rest[id];
        return [m, rest];
      }),
    );
    setState({
      ...data,
      doctors: data.doctors.filter((d) => d.id !== id),
      months,
      paid,
      demo: false,
    });
  };

  const fillDemo = () => setState(buildDemo());
  const clearAll = () => setState(emptyState());

  const bands = selected
    ? [
        { label: "أول 50 حجز", count: selected.bill.b1, price: data.tiers[0].price, amount: selected.bill.a1 },
        { label: "من 51 إلى 150", count: selected.bill.b2, price: data.tiers[1].price, amount: selected.bill.a2 },
        { label: "أكثر من 150", count: selected.bill.b3, price: data.tiers[2].price, amount: selected.bill.a3 },
      ].filter((b) => b.count > 0)
    : [];

  const statement = selected
    ? [
        `كشف حساب ${selected.doctor.name}`,
        `الشهر: ${monthLabel(month)}`,
        `حجوزات مؤكدة: ${num(selected.counts.c)}`,
        `ملغية: ${num(selected.counts.x)} · ما حضر: ${num(selected.counts.n)}`,
        ...bands.map((b) => `${b.label}: ${num(b.count)} × ${num(b.price)} = ${num(b.amount)} ج.م`),
        `الإجمالي المستحق: ${num(selected.amount)} ج.م`,
        `الحالة: ${selected.paid ? "محصّل" : "غير محصّل"}`,
      ].join("\n")
    : "";

  const copyStatement = async () => {
    if (!statement) return;
    try {
      await navigator.clipboard.writeText(statement);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — user can select the text manually */
    }
  };

  return (
    <div className="bill-page" dir="rtl" lang="ar">
      <header className="bill-topbar">
        <div className="portal-brand">
          <HeartPulse />
          <div>
            عيادتي حالا<small>محاسبة الأطباء بالحجز</small>
          </div>
        </div>
        <div className="bill-topbar-actions">
          <ThemeToggle inline />
          <button className="bill-button secondary" onClick={onBack}>
            <ArrowRight size={16} /> رجوع للبوابات
          </button>
        </div>
      </header>

      <main className="bill-main">
        <section className="bill-intro">
          <span className="portal-eyebrow">فواتير الأطباء</span>
          <h1>محاسبة الأطباء بالحجز</h1>
          <p>
            عدد الحجوزات المؤكدة لكل طبيب في الشهر هو أساس الحساب. يمكنك تعديل
            الأسعار أدناه، وتسجّل التحصيل بنفسك.
          </p>
        </section>

        <nav className="bill-month" aria-label="تغيير الشهر">
          <button className="bill-button secondary" onClick={() => setMonth(shiftMonth(month, -1))}>
            الشهر السابق
          </button>
          <span className="bill-month-label">{monthLabel(month)}</span>
          <button className="bill-button secondary" onClick={() => setMonth(shiftMonth(month, 1))}>
            الشهر التالي
          </button>
        </nav>

        <section className="bill-facts" aria-label="ملخص الشهر">
          <div className="bill-fact">
            <span>حجوزات مؤكدة</span>
            <strong>{num(totalConfirmed)}</strong>
          </div>
          <div className="bill-fact">
            <span>إجمالي مستحق</span>
            <strong>{egp(totalDue)}</strong>
          </div>
          <div className="bill-fact">
            <span>محصّل</span>
            <strong>{egp(totalPaid)}</strong>
          </div>
          <div className="bill-fact">
            <span>متأخر</span>
            <strong>{egp(totalDue - totalPaid)}</strong>
          </div>
        </section>

        <section className="bill-card">
          <span className="bill-card-label">الخطة</span>
          <h2>سعر الحجز حسب عدد الحجوزات</h2>
          <p>
            الحساب بالشرائح: أول 50 حجزاً في الشهر بسعر الشريحة الأولى، ثم 100
            حجز بسعر الشريحة الثانية، وكل حجز فوق 150 بسعر الشريحة الثالثة. وليس
            سعراً واحداً على كل الحجوزات.
          </p>
          <div className="bill-prices">
            {data.tiers.map((tier, i) => (
              <label className="bill-field" key={i}>
                <span>
                  {tier.upTo === null
                    ? "أكثر من 150 حجز (ج.م للحجز)"
                    : i === 0
                      ? "حتى 50 حجز (ج.م للحجز)"
                      : "51 إلى 150 حجز (ج.م للحجز)"}
                </span>
                <input
                  inputMode="decimal"
                  defaultValue={String(tier.price)}
                  key={`${i}-${tier.price}`}
                  onChange={(e) => setPrice(i, e.target.value)}
                />
              </label>
            ))}
            <label className="bill-field">
              <span>حد أدنى شهري (ج.م)</span>
              <input
                inputMode="decimal"
                defaultValue={String(data.min)}
                key={`min-${data.min}`}
                onChange={(e) => setMinimum(e.target.value)}
              />
            </label>
          </div>
          <aside className="bill-note">
            <strong>هذه أرقام مبدئية.</strong> عدّل السعر والحد الأدنى كما تريد.
            يسري التغيير على كل الشهور، وليس الشهر المعروض فقط.
          </aside>
        </section>

        <section className="bill-card">
          <span className="bill-card-label">الأطباء</span>
          <h2>قائمة الأطباء</h2>
          {rows.length === 0 ? (
            <p className="bill-empty">
              لا يوجد أطباء بعد. أضف أول طبيب أدناه، أو املأ بيانات تجريبية للعرض.
            </p>
          ) : (
            <ul className="bill-doctors">
              {rows.map((r) => (
                <li key={r.doctor.id}>
                  <button
                    className={`bill-doctor${selected && selected.doctor.id === r.doctor.id ? " active" : ""}`}
                    onClick={() => {
                      setDoctorId(r.doctor.id);
                      setEntryDoctor(r.doctor.id);
                    }}
                  >
                    <span className="bill-doctor-name">
                      <strong>{r.doctor.name}</strong>
                      <small>
                        {r.doctor.specialty} · {num(r.counts.c)} مؤكد ·{" "}
                        {num(r.counts.x)} ملغي · {num(r.counts.n)} ما حضر ·{" "}
                        {r.paid ? "محصّل" : "غير محصّل"}
                      </small>
                    </span>
                    <span className="bill-doctor-amount">{egp(r.amount)}</span>
                  </button>
                  <button
                    className="bill-icon-button"
                    aria-label={`احذف ${r.doctor.name}`}
                    onClick={() => removeDoctor(r.doctor.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="bill-add">
            <label className="bill-field">
              <span>اسم الطبيب</span>
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="د. ..."
              />
            </label>
            <label className="bill-field">
              <span>التخصص</span>
              <input
                value={specDraft}
                onChange={(e) => setSpecDraft(e.target.value)}
                placeholder="باطنة، أطفال..."
              />
            </label>
            <button className="bill-button primary" onClick={addDoctor} disabled={!nameDraft.trim()}>
              <Plus size={16} /> أضف طبيباً
            </button>
          </div>
        </section>

        {selected && (
          <section className="bill-card">
            <span className="bill-card-label">كشف الحساب</span>
            <h2>كشف طبيب واحد</h2>
            <div className="bill-facts small">
              <div className="bill-fact">
                <span>حجوزات مؤكدة</span>
                <strong>{num(selected.counts.c)}</strong>
              </div>
              <div className="bill-fact">
                <span>متوسط الحجز</span>
                <strong>{egp(Math.round(selected.bill.avg * 10) / 10)}</strong>
              </div>
              <div className="bill-fact">
                <span>الإجمالي</span>
                <strong>{egp(selected.amount)}</strong>
              </div>
              <div className="bill-fact">
                <span>الحالة</span>
                <strong>{selected.paid ? "محصّل" : "غير محصّل"}</strong>
              </div>
            </div>
            <pre className="bill-statement">{statement}</pre>
            <label className="bill-field">
              <span>عدد الحجوزات المؤكدة لـ{selected.doctor.name}</span>
              <input
                inputMode="numeric"
                value={String(selected.counts.c)}
                onChange={(e) => setConfirmed(selected.doctor.id, e.target.value)}
              />
            </label>
            <div className="bill-actions">
              <button className="bill-button secondary" onClick={copyStatement}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "تم النسخ" : "انسخ الكشف"}
              </button>
              <button
                className={`bill-button ${selected.paid ? "secondary" : "primary"}`}
                onClick={togglePaid}
              >
                {selected.paid ? "رجّعه لغير محصّل" : "سجّل التحصيل"}
              </button>
            </div>
            <aside className="bill-note">
              <strong>طريقة التحصيل.</strong> التحصيل يدوي: فودافون كاش أو
              إنستاباي. وتسجّل الصفحة أنه تم التحصيل فقط، دون أي دفع إلكتروني أو
              ربط بواتساب.
            </aside>
          </section>
        )}

        {data.doctors.length > 0 && (
          <section className="bill-card">
            <span className="bill-card-label">تسجيل</span>
            <h2>أضف حجز أو اطرحه</h2>
            <p>سجّل هنا الحجز الذي وصلك في العيادة ليُحسب في الشهر.</p>
            <div className="bill-entry">
              <label className="bill-field">
                <span>الطبيب</span>
                <select value={entryTarget?.id || ""} onChange={(e) => setEntryDoctor(e.target.value)}>
                  {data.doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="bill-field">
                <span>نتيجة الحجز</span>
                <select value={entryStatus} onChange={(e) => setEntryStatus(e.target.value as "c" | "x" | "n")}>
                  <option value="c">مؤكد</option>
                  <option value="x">ملغي</option>
                  <option value="n">ما حضر</option>
                </select>
              </label>
              <div className="bill-actions">
                <button className="bill-button primary" onClick={() => addBooking(1)}>
                  سجّل حجزاً
                </button>
                <button className="bill-button secondary" onClick={() => addBooking(-1)}>
                  اطرح حجزاً
                </button>
              </div>
            </div>
          </section>
        )}

        <section className="bill-card">
          <span className="bill-card-label">البيانات</span>
          <h2>هذه البيانات على هذا الجهاز</h2>
          <ul className="bill-datanotes">
            <li>
              <strong>مكان الحفظ:</strong> هذا الجهاز فقط، وليس على سيرفر الموقع. إذا
              فتحت الصفحة من هاتف آخر ستجدها فارغة.
            </li>
            <li>
              <strong>النسخ الاحتياطي:</strong> انسخ الأرقام من الكشف قبل مسح
              بيانات المتصفح.
            </li>
            {data.demo && (
              <li>
                <strong>بيانات تجريبية:</strong> ستة أطباء وأرقام حجوزات للعرض
                فقط، وليست حجوزات حقيقية.
              </li>
            )}
          </ul>
          <div className="bill-actions">
            {!data.demo && (
              <button className="bill-button secondary" onClick={fillDemo}>
                املأ بيانات تجريبية للعرض
              </button>
            )}
            <button className="bill-button ghost" onClick={clearAll}>
              امسح كل البيانات
            </button>
          </div>
        </section>

        <p className="bill-closing">
          الحجوزات الحقيقية تُسجَّل هنا يدوياً، إلى أن يبدأ الموقع بتسجيلها
          في قاعدة البيانات. الأسعار والحد الأدنى من اختيارك وقابلة للتعديل.
          ولا يوجد دفع إلكتروني ولا ربط بواتساب.
        </p>
      </main>
    </div>
  );
                }
