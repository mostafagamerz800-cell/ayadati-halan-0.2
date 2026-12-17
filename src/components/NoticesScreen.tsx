import { useEffect, useState } from "react";
import {
  NOTICE_KINDS,
  createNotice,
  noticeKindLabel,
  removeNotice,
  setNoticeActive,
  watchNotices,
  type Notice,
  type NoticeKind,
} from "../lib/notices";
import "./directory.css";
import "./messages.css";

type Props = { clinicId: string; onBack: () => void };

const when = (ms: number) =>
  new Date(ms).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** What the clinic announces to its patients: a closure, a new price, a holiday. */
export function NoticesScreen({ clinicId, onBack }: Props) {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [kind, setKind] = useState<NoticeKind>("closure");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => watchNotices(clinicId, setNotices), [clinicId]);

  const publish = async () => {
    setError("");
    setDone("");
    if (!title.trim()) {
      setError("اكتب عنوان الإعلان.");
      return;
    }
    setBusy(true);
    try {
      await createNotice(clinicId, { kind, title, body, active: true });
      setTitle("");
      setBody("");
      setDone("الإعلان اتنشر، وبيبان للمرضى على صفحة العيادة وفي المحادثة.");
    } catch {
      setError("لم يُنشر الإعلان. حاول مرة أخرى، ولا يوجد تأكيد نشر قبل الحفظ.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="clinic-site" dir="rtl">
      <main className="clinic-section">
        <div className="clinic-container directory-container">
          <button className="text-link" onClick={onBack}>
            رجوع
          </button>
          <div className="section-heading">
            <span className="eyebrow">الإعلانات</span>
            <h1>إعلانات العيادة</h1>
            <p>ما تكتبه هنا يظهر للمرضى على صفحة العيادة وفي أول المحادثة، ولا يعدّله أحد غير عيادتك.</p>
          </div>

          <div className="notice-form">
            <label className="directory-filter" htmlFor="notice-kind">
              <span>النوع</span>
              <select id="notice-kind" value={kind} onChange={(event) => setKind(event.target.value as NoticeKind)}>
                {NOTICE_KINDS.map((entry) => (
                  <option value={entry.id} key={entry.id}>
                    {entry.ar}
                  </option>
                ))}
              </select>
            </label>
            <label className="directory-filter" htmlFor="notice-title">
              <span>العنوان</span>
              <input id="notice-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="العيادة مقفولة بكرة" />
            </label>
            <label className="directory-filter" htmlFor="notice-body">
              <span>تفاصيل (اختياري)</span>
              <input id="notice-body" value={body} maxLength={600} onChange={(event) => setBody(event.target.value)} placeholder="بنفتح تاني الخميس من ٩ الصبح." />
            </label>
            {error && (
              <p className="auth-alert" role="alert">
                {error}
              </p>
            )}
            {done && (
              <p className="directory-booked" role="status">
                {done}
              </p>
            )}
            <div className="directory-actions">
              <button className="clinic-button primary" disabled={busy} onClick={() => void publish()}>
                {busy ? "بيتنشر..." : "انشر الإعلان"}
              </button>
            </div>
          </div>

          {notices === null && <p role="status">جاري تحميل الإعلانات...</p>}
          {notices !== null && notices.length === 0 && <p className="directory-empty">لا توجد إعلانات بعد.</p>}
          {notices !== null && notices.length > 0 && (
            <ul className="notice-list">
              {notices.map((notice) => (
                <li key={notice.id} className={notice.active ? "notice-row active" : "notice-row"}>
                  <div>
                    <span className="notice-kind">{noticeKindLabel(notice.kind, true)}</span>
                    <strong>{notice.title}</strong>
                    {notice.body && <p className="field-hint">{notice.body}</p>}
                    <small className="field-hint">
                      {when(notice.createdAt)} · {notice.active ? "ظاهر للمرضى" : "متوقف"}
                    </small>
                  </div>
                  <div className="notice-actions">
                    <button className="text-link" onClick={() => void setNoticeActive(notice, !notice.active)}>
                      {notice.active ? "وقف" : "شغّل"}
                    </button>
                    <button className="text-link" onClick={() => void removeNotice(notice)}>
                      امسح
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
