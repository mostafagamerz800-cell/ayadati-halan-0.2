import { useEffect, useState } from "react";
import { CheckCircle2, Clock3, LogOut, ShieldCheck, Stethoscope } from "lucide-react";
import { approveClinic, listClinics, setClinicStatus, type PendingClinic } from "../lib/pilotBackend";
import { listFeedback, type FeedbackRow } from "../lib/feedback";
import { doctorDisplayName } from "../lib/clinicProfile";
import { ThemeToggle } from "./ThemeToggle";
import "./secure-portals.css";
import "./admin.css";

/**
 * The approval screen that used to be the Firebase console.
 * One action per pending clinic: make it active, give its owner the doctor role, and
 * publish its public directory entry. Every write is checked by the rules as an admin.
 */
export function AdminPortal({ onBack, onLogout }: { onBack: () => void; onLogout: () => void }) {
  const [rows, setRows] = useState<PendingClinic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [specialty, setSpecialty] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [feedbackError, setFeedbackError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await listClinics());
    } catch {
      setError("تعذر تحميل طلبات العيادات. تأكد إن حسابك أدمن.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    void listFeedback()
      .then(setFeedback)
      .catch(() => setFeedbackError("تعذر تحميل آراء المرضى."));
  }, []);

  const toggle = async (clinic: PendingClinic) => {
    if (busy) return;
    setBusy(clinic.id);
    setError("");
    try {
      await setClinicStatus(clinic.id, clinic.status === "active" ? "suspended" : "active");
      await load();
    } catch {
      setError("التغيير ما اتحفظش. حاول تاني.");
    } finally {
      setBusy("");
    }
  };

  const approve = async (clinic: PendingClinic) => {
    if (busy) return;
    setBusy(clinic.id);
    setError("");
    try {
      // The admin types the specialty in their own words, so it is stored as the clinic's own
      // wording rather than as a picked id: the two are kept apart on purpose.
      await approveClinic(clinic, "other", (specialty[clinic.id] || "").trim().slice(0, 100));
      await load();
    } catch {
      setError("الموافقة ما اتحفظتش. حدّث الصفحة وحاول تاني.");
    } finally {
      setBusy("");
    }
  };

  const pending = rows.filter((r) => r.status === "pending");
  const others = rows.filter((r) => r.status !== "pending");

  return (
    <div className="admin-app" dir="rtl">
      <header className="admin-head">
        <div>
          <span className="portal-eyebrow">
            <ShieldCheck size={15} /> إدارة عيادتي حالا
          </span>
          <h1>العيادات</h1>
          <p>إشراف مش بوابة: أي دكتور بيفتح عيادته بنفسه على طول. من هنا تقدر توقف عيادة أو ترجّعها.</p>
        </div>
        <div className="admin-head-actions">
          <ThemeToggle inline />
          <button className="portal-button" onClick={onBack}>البوابات</button>
          <button className="portal-button" onClick={onLogout}><LogOut size={16} /> خروج</button>
        </div>
      </header>

      {error && <p className="admin-error" role="alert">{error}</p>}

      <section className="portal-panel">
        <div className="portal-section-heading">
          <h2>عيادات موقوفة أو قديمة</h2>
          <span className="portal-count">{pending.length}</span>
        </div>
        {loading ? (
          <p role="status">بنجيب الطلبات...</p>
        ) : pending.length === 0 ? (
          <p className="portal-muted">مفيش طلبات جديدة.</p>
        ) : (
          <div className="admin-list">
            {pending.map((clinic) => (
              <article key={clinic.id} className="admin-row" data-clinic-id={clinic.id}>
                <div className="admin-row-main">
                  <h3><Stethoscope size={17} /> {clinic.name || clinic.id}</h3>
                  <small>
                    {doctorDisplayName(clinic.doctorName)} · <bdi dir="ltr">{clinic.phone}</bdi>
                  </small>
                  <small className="admin-muted">المعرّف: <bdi dir="ltr">{clinic.id}</bdi></small>
                </div>
                <label className="admin-specialty">
                  التخصص
                  <input
                    value={specialty[clinic.id] || ""}
                    onChange={(e) => setSpecialty((s) => ({ ...s, [clinic.id]: e.target.value }))}
                    placeholder="باطنة، أطفال، جلدية..."
                    maxLength={100}
                  />
                </label>
                <button
                  className="portal-button primary"
                  disabled={!!busy}
                  onClick={() => void approve(clinic)}
                >
                  <CheckCircle2 size={16} /> {busy === clinic.id ? "جاري الموافقة..." : "موافقة وتفعيل"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="portal-panel">
        <div className="portal-section-heading">
          <h2>عيادات مسجلة</h2>
          <span className="portal-count">{others.length}</span>
        </div>
        {others.length === 0 ? (
          <p className="portal-muted">لسه مفيش عيادة نشطة.</p>
        ) : (
          <div className="admin-list">
            {others.map((clinic) => (
              <article key={clinic.id} className="admin-row compact" data-clinic-id={clinic.id}>
                <div className="admin-row-main">
                  <h3>{clinic.name || clinic.id}</h3>
                  <small>{clinic.doctorName}</small>
                </div>
                <span className={`admin-status ${clinic.status}`}>
                  <Clock3 size={14} /> {clinic.status === "active" ? "نشطة" : clinic.status}
                </span>
                <button
                  className="portal-button"
                  disabled={!!busy}
                  onClick={() => void toggle(clinic)}
                >
                  {clinic.status === "active" ? "إيقاف" : "تفعيل"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="portal-panel">
        <div className="portal-section-heading">
          <h2>آراء المرضى</h2>
          <span className="portal-count">{feedback.length}</span>
        </div>
        {feedbackError && <p className="portal-muted">{feedbackError}</p>}
        {!feedbackError && feedback.length === 0 ? (
          <p className="portal-muted">لسه مفيش آراء.</p>
        ) : (
          <div className="admin-list">
            {feedback.map((row) => (
              <article key={row.id} className="admin-row compact" data-feedback-id={row.id}>
                <div className="admin-row-main">
                  <h3>
                    {row.rating >= 1 ? "★".repeat(row.rating) + "☆".repeat(5 - row.rating) : "بدون تقييم رقمي"}
                    {row.anonymous && <small className="admin-muted"> · مجهول</small>}
                  </h3>
                  {row.comment && <small>{row.comment}</small>}
                  <small className="admin-muted">
                    {row.screen} ·{" "}
                    {row.createdAt ? new Date(row.createdAt).toLocaleString("ar-EG") : "وقت غير معروف"}
                    {row.contact && <> · <bdi dir="ltr">{row.contact}</bdi></>}
                  </small>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
