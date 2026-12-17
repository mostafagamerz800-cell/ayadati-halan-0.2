import { useEffect, useMemo, useState } from "react";
import { auth } from "../lib/firebase";
import { noticeKindLabel, watchNotices, type Notice } from "../lib/notices";
import { addPilotBooking, availableSlots, listClinicDoctors, listDirectory, pilotBookings, type ClinicDoctor, type DirectoryEntry, type Slot } from "../lib/pilotBackend";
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
  const [notices, setNotices] = useState<Notice[]>([]);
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
    if (!activeClinic) return;
    return watchNotices(activeClinic, setNotices);
  }, [activeClinic]);

  const activeClinicNotice = notices.find((notice) => notice.active) || null;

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
      setError("تعذّر فتح المحادثة. حاول مرة أخرى.");
    }
  };

  const send = async () => {
    if (!activeClinic || !activePatient) return;
    if (!draft.trim()) return;
    if (messageTooLong(draft)) {
      setError("الرسالة طويلة. اختصرها قليلاً.");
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
      setError("لم تُرسل الرسالة. حاول مرة أخرى، ولا يوجد تأكيد إرسال قبل الحفظ.");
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

  // ---- booking from inside the conversation (staff only) ----
  const todayKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookDay, setBookDay] = useState(todayKey);
  const [bookSlots, setBookSlots] = useState<Slot[] | null>(null);
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [bookDoctor, setBookDoctor] = useState("");
  const [bookSlot, setBookSlot] = useState("");
  const [bookAt, setBookAt] = useState(0);
  const [bookPhone, setBookPhone] = useState("");
  const [bookBusy, setBookBusy] = useState(false);
  const [bookDone, setBookDone] = useState("");
  const [bookError, setBookError] = useState("");
  const [needsPhone, setNeedsPhone] = useState(false);

  // The clinic already holds this patient's number when they have booked here before, so the
  // doctor books without a number ever appearing on screen.
  const patientHasCard = useMemo(
    () => staff && Boolean(activePatient) && pilotBookings().some((booking) => booking.createdBy === activePatient),
    [staff, activePatient, messages],
  );

  useEffect(() => {
    if (!bookingOpen || !staff) return;
    setBookSlots(null);
    setBookSlot("");
    setBookAt(0);
    void listClinicDoctors(clinicId)
      .then((rows) => {
        setDoctors(rows);
        setBookDoctor((current) => (current && rows.some((r) => r.id === current) ? current : rows.length === 1 ? rows[0].id : ""));
      })
      .catch(() => setDoctors([]));
    availableSlots(bookDay, clinicId, bookDoctor || undefined)
      .then(setBookSlots)
      .catch(() => setBookSlots([]));
  }, [bookingOpen, bookDay, bookDoctor, clinicId, staff]);

  const bookForPatient = async () => {
    if (!staff || !activePatient) return;
    setBookError("");
    setBookDone("");
    if (!bookDoctor) {
      setBookError("اختر الطبيب الذي سيكشف عليه المريض.");
      return;
    }
    if (!bookSlot) {
      setBookError("اختر الموعد أولاً.");
      return;
    }
    if ((needsPhone || !patientHasCard) && !bookPhone.trim()) {
      setBookError("لا يوجد رقم محفوظ لهذه العيادة، اكتب رقم المريض.");
      return;
    }
    setBookBusy(true);
    try {
      await addPilotBooking(
        {
          name: activeThread?.patientName || "مريض",
          phone: patientHasCard && !needsPhone ? "" : bookPhone,
          type: "new",
          date: bookDay,
          note: "",
          slotId: bookSlot,
          slotAt: bookAt,
          doctorId: bookDoctor,
          doctorName: doctors.find((d) => d.id === bookDoctor)?.name || "",
        },
        clinicId,
        activePatient,
      );
      setBookDone(`تم الحجز في طابور العيادة: ${bookDay} الساعة ${bookSlot.slice(11)}.`);
      setBookingOpen(false);
    } catch {
      // The clinic had no number on file for this patient: ask for one and try again.
      if (!needsPhone) {
        setNeedsPhone(true);
        setBookError("لا يوجد رقم محفوظ لهذا المريض في العيادة. اكتب الرقم وأكمل الحجز.");
      } else {
        setBookError("لم يُحفظ الحجز. حاول مرة أخرى، ولا يوجد تأكيد قبل الحفظ.");
      }
    } finally {
      setBookBusy(false);
    }
  };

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
                ? "محادثات عيادتك فقط. محادثات أي عيادة أخرى لا تظهر هنا ولا يمكن قراءتها."
                : "كل محادثة بينك وبين عيادة، ولا يراها غيرك وغير العيادة."}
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
              {staff ? "لا توجد محادثات بعد." : "لا توجد محادثات بعد. اختر عيادة أدناه وابدأ."}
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
                  <option value="">اختر عيادة</option>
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
              {activeClinicNotice && (
                <div className="thread-notice">
                  <span className="notice-kind">{noticeKindLabel(activeClinicNotice.kind, true)}</span>
                  <strong>{activeClinicNotice.title}</strong>
                  {activeClinicNotice.body && <span>{activeClinicNotice.body}</span>}
                </div>
              )}
              {messages === null && <p role="status">جاري تحميل الرسائل...</p>}
              {messages !== null && messages.length === 0 && <p className="directory-empty">لا توجد رسائل بعد. اكتب أول رسالة.</p>}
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
                  {busy ? "جارٍ الإرسال..." : "أرسل"}
                </button>
              </div>

              {staff && (
                <div className="thread-booking">
                  {bookDone && (
                    <p className="directory-booked" role="status">
                      {bookDone}
                    </p>
                  )}
                  {!bookingOpen ? (
                    <button className="clinic-button secondary" onClick={() => setBookingOpen(true)}>
                      احجز للمريض
                    </button>
                  ) : (
                    <div className="thread-booking-panel">
                      <h3>احجز للمريض</h3>
                      {doctors.length > 1 && (
                        <label className="directory-filter" htmlFor="thread-booking-doctor">
                          الدكتور
                          <select id="thread-booking-doctor" value={bookDoctor} onChange={(event) => setBookDoctor(event.target.value)}>
                            <option value="">اختر الطبيب</option>
                            {doctors.map((doctor) => (
                              <option key={doctor.id} value={doctor.id}>{doctor.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      {doctors.length === 1 && <p className="field-hint">الحجز مع {doctors[0].name}</p>}
                      <label className="directory-filter" htmlFor="thread-booking-day">
                        <span>اليوم</span>
                        <input id="thread-booking-day" type="date" min={todayKey} value={bookDay} onChange={(event) => setBookDay(event.target.value)} />
                      </label>
                      {bookSlots === null && <p role="status">جارٍ تحميل المواعيد...</p>}
                      {bookSlots !== null && bookSlots.length === 0 && <p className="field-hint">لا توجد مواعيد متاحة في هذا اليوم.</p>}
                      {bookSlots !== null && bookSlots.length > 0 && (
                        <div className="directory-slots">
                          {bookSlots.map((slot) => (
                            <button
                              key={slot.id}
                              type="button"
                              className={bookSlot === slot.id ? "slot-chip selected" : "slot-chip"}
                              onClick={() => {
                                setBookSlot(slot.id);
                                setBookAt(slot.at);
                                setBookError("");
                              }}
                            >
                              {slot.id.slice(11)}
                            </button>
                          ))}
                        </div>
                      )}
                      {(needsPhone || !patientHasCard) && (
                        <label className="directory-filter" htmlFor="thread-booking-phone">
                          <span>رقم المريض</span>
                          <input id="thread-booking-phone" value={bookPhone} onChange={(event) => setBookPhone(event.target.value)} inputMode="tel" placeholder="01xxxxxxxxx" />
                        </label>
                      )}
                      {bookError && (
                        <p className="auth-alert" role="alert">
                          {bookError}
                        </p>
                      )}
                      <div className="directory-actions">
                        <button className="clinic-button primary" disabled={bookBusy} onClick={() => void bookForPatient()}>
                          {bookBusy ? "جارٍ الحفظ..." : "احجز"}
                        </button>
                        <button className="text-link" onClick={() => setBookingOpen(false)}>
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
