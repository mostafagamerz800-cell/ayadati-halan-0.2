import { useEffect, useMemo, useState } from "react";
import { auth } from "../lib/firebase";
import { listDirectory, pilotBookings, type DirectoryEntry } from "../lib/pilotBackend";
import {
  clinicNames,
  ensureMyThread,
  messageTooLong,
  sendClinicMessage,
  sendPatientMessage,
  watchClinicThreads,
  watchMessages,
  watchMyThreads,
  type Thread,
  type ThreadMessage,
} from "../lib/threads";
import "./directory.css";
import "./messages.css";

type Props = {
  role: "patient" | "doctor" | "receptionist";
  /** The clinic this session works on: the staff inbox reads this clinic only. */
  clinicId: string;
  onBack: () => void;
};

const when = (ms: number) =>
  new Date(ms).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Patient: their own conversations. Clinic staff: their clinic's conversations. */
export function MessagesScreen({ role, clinicId, onBack }: Props) {
  const staff = role === "doctor" || role === "receptionist";
  const myUid = auth.currentUser?.uid || "";
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [openClinic, setOpenClinic] = useState<string>("");
  const [openPatient, setOpenPatient] = useState<string>("");
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clinics, setClinics] = useState<DirectoryEntry[] | null>(null);

  useEffect(() => {
    if (staff) return watchClinicThreads(clinicId, setThreads);
    return watchMyThreads(setThreads);
  }, [staff, clinicId]);

  // Keyed on the set of clinics, not on the thread array, so a new snapshot does not throw
  // away names that were already fetched.
  const clinicIdsKey = useMemo(
    () => [...new Set((threads || []).map((t) => t.clinicId))].sort().join(","),
    [threads],
  );
  useEffect(() => {
    if (staff || !clinicIdsKey) return;
    let alive = true;
    clinicNames(clinicIdsKey.split(",")).then((rows) => {
      if (alive) setNames((previous) => ({ ...previous, ...rows }));
    });
    return () => {
      alive = false;
    };
  }, [staff, clinicIdsKey]);

  useEffect(() => {
    if (staff) return;
    listDirectory()
      .then(setClinics)
      .catch(() => setClinics([]));
  }, [staff]);

  // Coming back to the screen (or reloading it) opens the newest conversation instead of
  // leaving an empty pane that looks like the messages were lost.
  useEffect(() => {
    if (staff) return;
    if (!threads || threads.length === 0 || openClinic) return;
    setOpenClinic(threads[0].clinicId);
    setOpenPatient(threads[0].patientUid);
  }, [staff, threads, openClinic]);

  const activeClinic = staff ? clinicId : openClinic;
  const activePatient = staff ? openPatient : myUid;

  useEffect(() => {
    if (!activeClinic || !activePatient) {
      setMessages(null);
      return;
    }
    return watchMessages(activeClinic, activePatient, setMessages);
  }, [activeClinic, activePatient]);

  const activeThread = useMemo(
    () => (threads || []).find((t) => t.clinicId === activeClinic && t.patientUid === activePatient) || null,
    [threads, activeClinic, activePatient],
  );

  const startWith = async (id: string) => {
    setError("");
    try {
      const me = auth.currentUser;
      const name = (me?.displayName || "").trim() || (me?.email || "").split("@")[0] || "مريض";
      await ensureMyThread(id, name);
      setOpenClinic(id);
    } catch {
      setError("مقدرناش نفتح المحادثة. جرّب تاني.");
    }
  };

  const send = async () => {
    if (!activeClinic || !activePatient) return;
    if (!draft.trim()) return;
    if (messageTooLong(draft)) {
      setError("الرسالة طويلة. اختصرها شوية.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (staff) await sendClinicMessage(activeClinic, activePatient, draft);
      else await sendPatientMessage(activeClinic, draft);
      setDraft("");
    } catch (err) {
      console.error("message send failed", err);
      setError("الرسالة ما اتبعتتش. جرّب تاني، ومفيش تأكيد إرسال قبل الحفظ.");
    } finally {
      setBusy(false);
    }
  };

  // The clinic knows the patient by the name on their booking; the account name is the fallback.
  const bookingNames = useMemo(() => {
    const map: Record<string, string> = {};
    if (!staff) return map;
    pilotBookings().forEach((booking) => {
      if (booking.createdBy && !map[booking.createdBy]) map[booking.createdBy] = booking.name;
    });
    return map;
  }, [staff, threads]);

  const threadList = threads || [];
  const showThread = Boolean(activeClinic && activePatient);

  return (
    <div className="clinic-site" dir="rtl">
      <main className="clinic-section">
        <div className="clinic-container directory-container">
          <button className="text-link" onClick={onBack}>
            رجوع
          </button>
          <div className="section-heading">
            <span className="eyebrow">الرسائل</span>
            <h1>{staff ? "رسائل المرضى" : "محادثاتي مع العيادات"}</h1>
            <p>
              {staff
                ? "محادثات عيادتك بس. محادثات أي عيادة تانية مش بتظهر هنا ومش ممكن تتقرأ."
                : "كل محادثة بينك وبين عيادة، ومحدش غيرك وغير العيادة بيشوفها."}
            </p>
          </div>

          {error && (
            <p className="auth-alert" role="alert">
              {error}
            </p>
          )}

          {threads === null && <p role="status">جاري تحميل المحادثات...</p>}

          {threads !== null && threadList.length === 0 && (
            <p className="directory-empty">
              {staff ? "مفيش محادثات لسه." : "مفيش محادثات لسه. اختار عيادة تحت وابدأ."}
            </p>
          )}

          {threadList.length > 0 && (
            <div className="messages-list">
              {threadList.map((thread) => {
                const selected = thread.clinicId === activeClinic && thread.patientUid === activePatient;
                return (
                  <button
                    key={`${thread.clinicId}-${thread.patientUid}`}
                    className={selected ? "messages-row selected" : "messages-row"}
                    onClick={() => {
                      setOpenClinic(thread.clinicId);
                      setOpenPatient(thread.patientUid);
                      setError("");
                    }}
                  >
                    <strong>{staff ? bookingNames[thread.patientUid] || thread.patientName : names[thread.clinicId] || thread.clinicId}</strong>
                    <span className="field-hint">{when(thread.lastMessageAt)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!staff && clinics && clinics.length > 0 && (
            <div className="messages-start">
              <label className="directory-filter" htmlFor="start-clinic">
                <span>عيادة</span>
                <select id="start-clinic" value={openClinic} onChange={(event) => setOpenClinic(event.target.value)}>
                  <option value="">اختار عيادة</option>
                  {clinics.map((clinic) => (
                    <option value={clinic.id} key={clinic.id}>
                      {clinic.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="clinic-button secondary" disabled={!openClinic} onClick={() => void startWith(openClinic)}>
                ابدأ محادثة
              </button>
            </div>
          )}

          {showThread && (
            <div className="messages-thread">
              <h2>
                {staff
                  ? bookingNames[activePatient] || activeThread?.patientName || "مريض"
                  : names[activeClinic] || activeClinic}
              </h2>
              {messages === null && <p role="status">جاري تحميل الرسائل...</p>}
              {messages !== null && messages.length === 0 && <p className="directory-empty">مفيش رسائل لسه. اكتب أول رسالة.</p>}
              {messages !== null && messages.length > 0 && (
                <ul className="messages-bubbles">
                  {messages.map((message) => {
                    const mine = staff ? message.senderRole === "clinic" : message.senderRole === "patient";
                    return (
                      <li key={message.id} className={mine ? "bubble mine" : "bubble"}>
                        <p>{message.body}</p>
                        <small>{when(message.createdAt)}</small>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="messages-composer">
                <textarea
                  id="message-draft"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="اكتب رسالتك"
                />
                <button className="clinic-button primary" disabled={busy || !draft.trim()} onClick={() => void send()}>
                  {busy ? "بيتبعت..." : "ابعت"}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
