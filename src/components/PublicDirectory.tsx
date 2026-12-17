import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, MapPin, Phone, Search, Stethoscope, MessageCircle } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../lib/firebase";
import {
  addPilotBooking,
  availableSlots,
  clearBookingDraft,
  listDirectory,
  listDoctorDirectory,
  listClinicDoctors,
  hasBookedAt,
  type ClinicDoctor,
  readBookingDraft,
  saveBookingDraft,
  type DirectoryEntry,
  type Slot,
} from "../lib/pilotBackend";
import { noticeKindLabel, watchNotices, type Notice } from "../lib/notices";
import { specialtyLabel } from "../lib/clinicProfile";
import { distanceKm, placePoint } from "../lib/egyptLocations";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { clinicRatingAverages } from "../lib/ratings";
import { pushNotice } from "../lib/feed";
import { ensureMyThread } from "../lib/threads";
import type { Language } from "../lib/clinic.config";
import "./clinic-polish.css";
import "./clinic.css";
import "./directory.css";

type Props = {
  lang: Language;
  /** The clinic whose page is open, or null for the list. */
  clinicId?: string | null;
  onOpenClinic: (id: string | null) => void;
  onBackToHome: () => void;
};

// The two times are a left-to-right pair inside a right-to-left line. Without the isolation
// the hyphen takes the paragraph direction and the closing time prints first.
const Hours = ({ entry, ar }: { entry: DirectoryEntry; ar: boolean }) => {
  if (!entry.openFrom || !entry.openTo) return null;
  return (
    <>
      <span className="ltr" dir="ltr">
        {entry.openFrom} - {entry.openTo}
      </span>
      {entry.slotMinutes ? (ar ? ` · الكشف ${entry.slotMinutes} دقيقة` : ` · ${entry.slotMinutes} min per visit`) : ""}
    </>
  );
};

/**
 * The public directory: real clinics, read from the clinic directory documents, nothing else.
 * Everything on a card is a field of the document; nothing here is demo data or marketing copy.
 */
export function PublicDirectory({ lang, clinicId, onOpenClinic, onBackToHome }: Props) {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [specialty, setSpecialty] = useState("all");
  const [openNow, setOpenNow] = useState(false);
  const [myPoint, setMyPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [placeNote, setPlaceNote] = useState("");
  const [ratings, setRatings] = useState<Record<string, { average: number; count: number }>>({});
  const [minStars, setMinStars] = useState("all");
  // Talking to a clinic needs a booking with it, so the button only exists for a patient who has one.
  const [chat, setChat] = useState<{ allowed: boolean; name: string }>({ allowed: false, name: "" });
  const ar = lang === "ar";
  const Arrow = ar ? ArrowLeft : ArrowRight;
  // Cards are doctors now, so the page opens by the clinic the card belongs to.
  const open =
    entries?.find((entry) => (entry as unknown as { clinicId?: string }).clinicId === clinicId) ||
    entries?.find((entry) => entry.id === clinicId) ||
    null;

  // ---- booking at this clinic ----
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [day, setDay] = useState(todayKey);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotId, setSlotId] = useState("");
  const [slotAt, setSlotAt] = useState(0);
  const [name, setName] = useState(() => readBookingDraft()?.name || "");
  const [phone, setPhone] = useState(() => readBookingDraft()?.phone || "");
  const [bookingBusy, setBookingBusy] = useState(false);
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [booked, setBooked] = useState<{ day: string; time: string } | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user ? user.uid : null)), []);

  // What the clinic announced, straight from its own notices. Nothing else is shown here.
  useEffect(() => {
    if (!open) return;
    return watchNotices(open.id, setNotices);
  }, [open?.id]);

  const activeNotices = notices.filter((notice) => notice.active);

  const loadSlots = useCallback(
    (clinic: string, date: string, doctor?: string) => {
      setSlots(null);
      setSlotId("");
      setSlotAt(0);
      availableSlots(date, clinic, doctor)
        .then((rows) => setSlots(rows))
        .catch(() => setSlots([]));
    },
    [],
  );

  // The patient books a doctor, not a clinic. One doctor is preselected; more than one is a
  // real choice and is shown.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void listClinicDoctors(open.id)
      .then((rows) => {
        if (!live) return;
        setDoctors(rows);
        setDoctorId((current) =>
          current && rows.some((r) => r.id === current)
            ? current
            : rows.length === 1
              ? rows[0].id
              : // A patient cannot list the clinic's doctors, but the public card names the one
                // they came here for, so the picker still knows whose schedule to read.
                String((open as unknown as { doctorId?: string }).doctorId || ""),
        );
      })
      .catch(() => {
        if (live) setDoctors([]);
      });
    return () => {
      live = false;
    };
  }, [open?.id]);

  useEffect(() => {
    if (!open) return;
    setBooked(null);
    setBookingError("");
    // Listing a clinic's times needs a signed-in account. A visitor with none gets the
    // sign-in prompt instead, not a spinner that never settles.
    if (!uid) {
      setSlots(null);
      return;
    }
    loadSlots(open.id, day, doctorId);
  }, [open?.id, day, doctorId, loadSlots, uid]);

  const submitBooking = async () => {
    if (!open) return;
    setBookingError("");
    if (!doctorId) {
      setBookingError(ar ? "اختر الطبيب أولاً." : "Pick a doctor first.");
      return;
    }
    if (!slotId) {
      setBookingError(ar ? "اختر الموعد أولاً." : "Pick a time first.");
      return;
    }
    if (name.trim().split(/\s+/).length < 2) {
      setBookingError(ar ? "اكتب اسمك بالكامل (كلمتان على الأقل)." : "Write your full name (at least two words).");
      return;
    }
    if (!uid) {
      // Keep what they typed and which clinic they were booking at, then send them to sign in.
      saveBookingDraft({ name, phone, type: "new", date: day, note: "", slotId, slotAt, clinicId: open.id, doctorId, doctorName: doctors.find((d) => d.id === doctorId)?.name || "" });
      setBookingError(ar ? "سجّل دخولك أولاً، ثم عد إلى العيادة وأكمل الحجز. البيانات التي كتبتها محفوظة على هذا الجهاز." : "Sign in first, then come back to this clinic and finish the booking. What you typed is kept on this device.");
      return;
    }
    setBookingBusy(true);
    try {
      await addPilotBooking({ name, phone, type: "new", date: day, note: "", slotId, slotAt, clinicId: open.id, doctorId, doctorName: doctors.find((d) => d.id === doctorId)?.name || "" }, open.id);
      clearBookingDraft();
      setBooked({ day, time: slotId.slice(11) });
      pushNotice("booking", "تم حفظ حجزك", `الميعاد ${day} الساعة ${slotId.slice(11)}.`);
      loadSlots(open.id, day, doctorId);
    } catch (err) {
      setBookingError(ar ? "لم يُحفظ الحجز. حدّث الصفحة وحاول مرة أخرى، ولا يوجد تأكيد قبل الحفظ." : "The booking was not saved. Refresh and try again; nothing is confirmed until it is saved.");
    } finally {
      setBookingBusy(false);
    }
  };

  useEffect(() => {
    if (!open || !uid) {
      setChat({ allowed: false, name: "" });
      return;
    }
    let live = true;
    void hasBookedAt(open.id, uid).then((row) => {
      if (live) setChat({ allowed: row.booked, name: row.name });
    });
    return () => {
      live = false;
    };
  }, [open?.id, uid]);

  const load = () => {
    setError("");
    setEntries(null);
    // The public list is doctors now: each card is one doctor with the clinic they sit in.
    listDoctorDirectory()
      .then((rows) =>
        setEntries(
          rows.map((row) => ({
            // The card is a doctor, but everything behind the page (doctors list, booking,
            // slot lookup) is keyed by the clinic, so the row's id is the clinic id.
            id: row.clinicId,
            cardId: row.id,
            clinicId: row.clinicId,
            name: row.doctorName,
            clinicName: row.clinicName,
            specialtyId: row.specialtyId,
            specialtyCustom: row.specialtyCustom,
            address: row.address,
            mapsUrl: row.mapsUrl,
            openFrom: row.openFrom,
            openTo: row.openTo,
            slotMinutes: row.slotMinutes,
            governorate: row.governorate || "",
            center: row.center || "",
            updatedAt: 0,
          })) as unknown as DirectoryEntry[],
        ),
      )
      .catch(() => {
        setEntries([]);
        setError(ar ? "تعذّر تحميل دليل العيادات. حاول مرة أخرى." : "Could not load the directory. Try again.");
      });
  };
  useEffect(load, []);

  useEffect(() => {
    const ids = (entries || []).map((entry) => entry.id);
    if (!ids.length) return;
    let live = true;
    void clinicRatingAverages(ids).then((rows) => {
      if (live) setRatings(rows);
    });
    return () => {
      live = false;
    };
  }, [entries]);


  const specialties = useMemo(() => {
    const seen = new Map<string, string>();
    (entries || []).forEach((entry) => {
      const label = specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang);
      if (label) seen.set(label, label);
    });
    return Array.from(seen.values()).sort();
  }, [entries, lang]);

  // A clinic counts as open now when the clock sits inside its own hours.
  const isOpenNow = (entry: DirectoryEntry) => {
    const from = String((entry as unknown as { openFrom?: string }).openFrom || "");
    const to = String((entry as unknown as { openTo?: string }).openTo || "");
    if (!from || !to) return false;
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const [fh, fm] = from.split(":").map(Number);
    const [th, tm] = to.split(":").map(Number);
    return minutes >= fh * 60 + fm && minutes < th * 60 + tm;
  };
  const entryPoint = (entry: DirectoryEntry) => {
    const row = entry as unknown as { governorate?: string; center?: string };
    return placePoint(row.governorate, row.center);
  };

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = (entries || []).filter((entry) => {
      const label = specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang);
      if (specialty !== "all" && label !== specialty) return false;
      if (openNow && !isOpenNow(entry)) return false;
      if (minStars !== "all") {
        const row = ratings[entry.id];
        if (!row || row.count === 0 || row.average < Number(minStars)) return false;
      }
      if (!needle) return true;
      return [entry.name, label, entry.address].some((value) => value.toLowerCase().includes(needle));
    });
    if (!myPoint) return rows;
    // Nearest first. A clinic whose place is unknown goes last, and says so, instead of
    // being given a distance nobody measured.
    return [...rows].sort((a, b) => {
      const pa = entryPoint(a);
      const pb = entryPoint(b);
      const da = pa ? distanceKm(pa, myPoint) : null;
      const db = pb ? distanceKm(pb, myPoint) : null;
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    });
  }, [entries, query, specialty, lang, openNow, myPoint, minStars, ratings]);

  if (open) {
    return (
      <div className="clinic-site" dir={ar ? "rtl" : "ltr"}>
        <main className="clinic-section">
          <div className="clinic-container directory-container">
            <button className="text-link" onClick={() => onOpenClinic(null)}>
              <Arrow size={18} />
              {ar ? "كل العيادات" : "All clinics"}
            </button>
            {chat.allowed && (
              <button
                className="clinic-chat-fab"
                type="button"
                id="clinic-chat"
                aria-label={ar ? "تواصل مع العيادة" : "Message the clinic"}
                onClick={async () => {
                  await ensureMyThread(open.id, chat.name);
                  window.location.hash = "#/messages";
                }}
              >
                <MessageCircle size={20} />
                <span>{ar ? "تواصل مع العيادة" : "Message"}</span>
              </button>
            )}
            <article className="directory-clinic-page">
              <span className="icon-tile">
                <Stethoscope />
              </span>
              <h1>{open.name}</h1>
              {activeNotices.length > 0 && (
                <div className="directory-notices">
                  {activeNotices.slice(0, 3).map((notice) => (
                    <p key={notice.id} className="directory-notice">
                      <span className="notice-kind">{noticeKindLabel(notice.kind, ar)}</span>
                      <strong>{notice.title}</strong>
                      {notice.body && <span> {notice.body}</span>}
                    </p>
                  ))}
                </div>
              )}
              <p className="directory-clinic-specialty">
                {specialtyLabel(open.specialtyId, open.specialtyCustom, lang) || (ar ? "تخصص غير مذكور" : "Specialty not given")}
              </p>
              <dl className="directory-facts">
                <div>
                  <dt>{ar ? "العنوان" : "Address"}</dt>
                  <dd>{open.address || (ar ? "غير مذكور" : "Not given")}</dd>
                </div>
                <div>
                  <dt>{ar ? "المواعيد" : "Hours"}</dt>
                  <dd>{open.openFrom && open.openTo ? <Hours entry={open} ar={ar} /> : ar ? "غير مذكورة" : "Not given"}</dd>
                </div>
              </dl>
              <div className="directory-actions">
                {open.mapsUrl && (
                  <a className="clinic-button primary" href={open.mapsUrl} target="_blank" rel="noreferrer noopener">
                    <MapPin size={18} />
                    {ar ? "الموقع على الخريطة" : "Open in Maps"}
                  </a>
                )}
              </div>
              {booked ? (
                <div className="directory-booked" role="status">
                  <p>
                    {ar
                      ? `تم حفظ طلبك: ${new Date(`${booked.day}T00:00:00`).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" })} الساعة ${booked.time}.`
                      : `Your request is saved: ${new Date(`${booked.day}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} at ${booked.time}.`}
                  </p>
                  <p className="field-hint">
                    {ar
                      ? "الموعد مؤكد، ورقم دورك ظاهر في بوابة المريض. إن كان لديك سؤال، تواصل مع العيادة من هنا."
                      : "The appointment is confirmed and your turn number is in your portal. If you have a question, message the clinic from here."}
                  </p>
                  <button
                    type="button"
                    className="clinic-button primary"
                    id="talk-after-booking"
                    onClick={async () => {
                      await ensureMyThread(open.id, name);
                      window.location.hash = "#/messages";
                    }}
                  >
                    {ar ? "تواصل مع العيادة" : "Message the clinic"}
                  </button>
                </div>
              ) : (
                <div className="directory-booking">
                  <h2>{ar ? "احجز في هذه العيادة" : "Book at this clinic"}</h2>
                  {!uid && (
                    <div className="directory-empty">
                      <p>
                        {ar
                          ? "الحجز يحتاج حساباً. سجّل دخولك أو أنشئ حساباً في بوابة المريض، ثم عد إلى هذه العيادة واختر موعدك."
                          : "Booking needs an account. Sign in or create one in the patient portal, then come back to this clinic and pick a time."}
                      </p>
                      <div className="directory-actions">
                        <button className="clinic-button primary" onClick={() => { window.location.hash = "#/portals"; }}>
                          {ar ? "انتقل إلى بوابة المريض" : "Go to the patient portal"}
                        </button>
                      </div>
                    </div>
                  )}
                  {uid && (
                    <>
                  {doctors.length > 1 && (
                    <label className="directory-filter" htmlFor="booking-doctor">
                      <span>{ar ? "الطبيب" : "Doctor"}</span>
                      <select id="booking-doctor" value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
                        <option value="">{ar ? "اختر الطبيب" : "Pick a doctor"}</option>
                        {doctors.map((doctor) => (
                          <option key={doctor.id} value={doctor.id}>
                            {doctor.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {doctors.length === 1 && (
                    <p className="field-hint">{ar ? `الحجز مع ${doctors[0].name}` : `Booking with ${doctors[0].name}`}</p>
                  )}
                  <label className="directory-filter" htmlFor="booking-day">
                    <span>{ar ? "اليوم" : "Day"}</span>
                    <input id="booking-day" type="date" min={todayKey} value={day} onChange={(event) => setDay(event.target.value)} />
                  </label>
                  {slots === null && <p role="status">{ar ? "جارٍ تحميل المواعيد المتاحة..." : "Loading available times..."}</p>}
                  {slots !== null && slots.length === 0 && (
                    <p className="directory-empty">
                      {ar ? "لا توجد مواعيد متاحة في هذا اليوم. جرّب يوماً آخر." : "No free times that day. Try another day."}
                    </p>
                  )}
                  {slots !== null && slots.length > 0 && (
                    <div className="directory-slots" role="group" aria-label={ar ? "المواعيد المتاحة" : "Available times"}>
                      {slots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          className={slotId === slot.id ? "slot-chip selected" : "slot-chip"}
                          onClick={() => {
                            setSlotId(slot.id);
                            setSlotAt(slot.at);
                            setBookingError("");
                          }}
                        >
                          {slot.id.slice(11)}
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="directory-filter" htmlFor="booking-name">
                    <span>{ar ? "اسمك" : "Your name"}</span>
                    <input id="booking-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
                  </label>
                  <label className="directory-filter" htmlFor="booking-phone">
                    <span>{ar ? "موبايلك" : "Your mobile"}</span>
                    <input
                      id="booking-phone"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="01xxxxxxxxx"
                    />
                  </label>
                  {bookingError && (
                    <p className="auth-alert" role="alert">
                      {bookingError}
                    </p>
                  )}
                  <div className="directory-actions">
                    <button className="clinic-button primary" onClick={() => void submitBooking()} disabled={bookingBusy}>
                      {bookingBusy ? (ar ? "جارٍ الحفظ..." : "Saving...") : ar ? "أكد الحجز" : "Confirm the booking"}
                    </button>
                  </div>
                    </>
                  )}
                </div>
              )}
            </article>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="clinic-site" dir={ar ? "rtl" : "ltr"}>
      <main className="clinic-section">
        <div className="clinic-container directory-container">
          <AnnouncementBanner />
          <button className="text-link" onClick={onBackToHome}>
            <Arrow size={18} />
            {ar ? "رجوع" : "Back"}
          </button>
          <div className="section-heading">
            <span className="eyebrow">{ar ? "الدليل" : "Directory"}</span>
            <h1>{ar ? "الأطباء المسجّلون" : "Registered doctors"}</h1>
            <p>
              {ar
                ? "كل طبيب هنا بياناته من ملف العيادة المسجَّل فيها."
                : "Every clinic here is listed from the profile its owner saved."}
            </p>
          </div>

          <div className="directory-controls">
            <label className="directory-filter" htmlFor="directory-search">
              <Search size={20} />
              <input
                id="directory-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={ar ? "اسم الطبيب أو المنطقة" : "Doctor name or area"}
              />
            </label>
            <label className="directory-filter" htmlFor="directory-specialty">
              <span>{ar ? "التخصص" : "Specialty"}</span>
              <select id="directory-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)}>
                <option value="all">{ar ? "كل التخصصات" : "All specialties"}</option>
                {specialties.map((label) => (
                  <option value={label} key={label}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="directory-controls">
            <button
              className={openNow ? "clinic-button primary" : "clinic-button secondary"}
              type="button"
              id="directory-open-now"
              aria-pressed={openNow}
              onClick={() => setOpenNow((on) => !on)}
            >
              {ar ? "مفتوح الآن" : "Open now"}
            </button>
            <label className="directory-filter" htmlFor="directory-stars">
              <span>{ar ? "التقييم" : "Rating"}</span>
              <select id="directory-stars" value={minStars} onChange={(event) => setMinStars(event.target.value)}>
                <option value="all">{ar ? "أي تقييم" : "Any rating"}</option>
                <option value="4">{ar ? "٤ نجوم أو أكثر" : "4 stars and up"}</option>
                <option value="3">{ar ? "٣ نجوم أو أكثر" : "3 stars and up"}</option>
              </select>
            </label>
            <button
              className={myPoint ? "clinic-button primary" : "clinic-button secondary"}
              type="button"
              id="directory-use-my-place"
              onClick={() => {
                setPlaceNote(ar ? "جارٍ تحديد موقعك..." : "Finding your place...");
                if (!navigator.geolocation) {
                  setPlaceNote(ar ? "المتصفح لا يدعم تحديد الموقع." : "This browser cannot share a location.");
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (position) => {
                    setMyPoint({ lat: position.coords.latitude, lon: position.coords.longitude });
                    setPlaceNote(ar ? "القائمة مرتبة بالأقرب إليك." : "Sorted by the nearest to you.");
                  },
                  () => setPlaceNote(ar ? "تعذّر تحديد موقعك، فالقائمة غير مرتبة بالمسافة." : "We could not get your place, so the list is not sorted by distance."),
                  { timeout: 8000 },
                );
              }}
            >
              {ar ? "استخدم موقعي" : "Use my location"}
            </button>
          </div>
          {placeNote && (
            <p className="field-hint" id="directory-place-note" role="status">
              {placeNote}
            </p>
          )}
          {error && (
            <div className="auth-alert" role="alert">
              <p>{error}</p>
              <button className="clinic-button secondary" onClick={load}>
                {ar ? "حاول مرة أخرى" : "Try again"}
              </button>
            </div>
          )}
          {entries === null && !error && <p role="status">{ar ? "جاري تحميل العيادات..." : "Loading clinics..."}</p>}
          {entries !== null && !error && entries.length === 0 && (
            <div className="directory-empty">
              <p>
                {!navigator.onLine
                  ? ar
                    ? "لا يوجد اتصال بالإنترنت. تُحمَّل القائمة من السيرفر، حاول مرة أخرى عند عودة الاتصال."
                    : "No connection. The list comes from the server; try again when you are back online."
                  : ar
                    ? "لا توجد عيادات ظاهرة الآن. إن كان الإنترنت يعمل، حدّث الصفحة وحاول مرة أخرى."
                    : "No clinics are showing right now. If your connection is fine, refresh and try again."}
              </p>
            </div>
          )}
          {entries !== null && visible.length === 0 && entries.length > 0 && (
            <div className="directory-empty">
              <p>{ar ? "لا توجد نتائج مطابقة." : "No matches."}</p>
            </div>
          )}
          <div className="clinic-grid services-grid">
            {visible.map((entry) => (
              <article className="clinic-card" key={(entry as unknown as { cardId?: string }).cardId || entry.id}>
                <span className="icon-tile" style={{ marginBlockStart: 4 }}>
                  <Stethoscope />
                </span>
                <h2 style={{ fontSize: "1.2rem" }}>{entry.name}</h2>
                <p>{specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang) || (ar ? "تخصص غير محدد" : "Specialty not set")}</p>
                {entry.address && <p className="field-hint">{entry.address}</p>}
                <p className="field-hint" id={"stars-" + ((entry as unknown as { cardId?: string }).cardId || entry.id)}>
                  {ratings[entry.id] && ratings[entry.id].count > 0
                    ? `${"\u2605"} ${ratings[entry.id].average.toFixed(1)} (${ratings[entry.id].count})`
                    : ar
                      ? "لا يوجد تقييم بعد"
                      : "No ratings yet"}
                </p>
                {(() => {
                  const point = entryPoint(entry);
                  const away = myPoint && point ? distanceKm(point, myPoint) : null;
                  return (
                    <p className="field-hint" id={"place-" + ((entry as unknown as { cardId?: string }).cardId || entry.id)}>
                      {away === null
                        ? ar
                          ? "الموقع غير محدد"
                          : "Location not set"
                        : ar
                          ? `على بعد ${away < 1 ? "أقل من كيلو" : Math.round(away) + " كم"}`
                          : `${away < 1 ? "Under 1 km" : Math.round(away) + " km"} away`}
                    </p>
                  );
                })()}
                {entry.openFrom && entry.openTo && (
                  <p className="field-hint">
                    <Hours entry={entry} ar={ar} />
                  </p>
                )}
                {entry.mapsUrl && (
                  <a className="text-link" href={entry.mapsUrl} target="_blank" rel="noreferrer noopener">
                    {ar ? "الموقع على الخريطة" : "Location in Maps"}
                  </a>
                )}
                <div className="card-actions">
                  <button className="clinic-button primary" onClick={() => onOpenClinic((entry as unknown as { clinicId?: string }).clinicId || entry.id)}>
                    {ar ? "احجز مع الطبيب" : "Book with the doctor"}
                    <Arrow size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
