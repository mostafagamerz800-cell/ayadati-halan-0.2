import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle";
import { ClinicExperience } from "./ClinicExperience";
import { AuthScreen } from "./AuthScreen";
import { PilotNotice } from "./PilotNotice";
import { BillingPage } from "./BillingPage";
import { ClinicRequestScreen } from "./ClinicRequestScreen";
import { FeedbackScreen } from "./FeedbackScreen";
import { ClinicProfileScreen } from "./ClinicProfileScreen";
import { ScribeScreen } from "./ScribeScreen";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { ensureOwnerDoctor, listClinicDoctors, pilotClinicId, pilotClinicMissing, pilotClinicName, pilotSeesAllDoctors, watchMyBookingsAcrossClinics, type ClinicDoctor } from "../lib/pilotBackend";
import type { MvpBooking } from "../lib/devSync";
import { PublicDirectory } from "./PublicDirectory";
import { MessagesScreen } from "./MessagesScreen";
import { SettingsScreen } from "./SettingsScreen";
import { DashboardScreen } from "./DashboardScreen";
import { LandingScreen } from "./LandingScreen";
import { LoadingScreen } from "./LoadingScreen";
import { BottomNav } from "./BottomNav";
import { ConfirmBar } from "./ConfirmBar";
import { ReviewBanner } from "./ReviewBanner";
import { askConfirm } from "../lib/confirm";
import { NotificationsScreen } from "./NotificationsScreen";
import { unreadCount, watchFeed, type FeedItem } from "../lib/feed";
import { Bell } from "lucide-react";
import { NoticesScreen } from "./NoticesScreen";
import { AdminPortal } from "./AdminPortal";
import {
  DoctorPortal,
  PatientPortal,
  ReceptionPortal,
  PortalAccessDenied,
  PortalGateway,
} from "./SecurePortals";
import { useAuth } from "../context/AuthContext";
import {
  portalAccess,
  portalFromHash,
  portalPaths,
  type PortalRole,
} from "../lib/portalAccess";
import {
  pilotSubscribe,
  pilotBookings,
  pilotRole,
  pilotReady,
  pilotPendingWrites,
  confirmPilot,
  callPilot,
  finishPilot,
  recordVisitEvent,
  reportError,
  updatePilotBooking,
  cancelPilotBooking,
  loadIsAdmin,
} from "../lib/pilotBackend";
import "./clinic-polish.css";
import "./pilot.css";

export function PilotApp() {
  const { currentUser, firebaseUser, loading, logout, error } = useAuth();
  const [pilotTick, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState(() => window.location.hash);
  const [lang, setLang] = useState<"ar" | "en">("ar");
  const operation = useRef({ epoch: 0, busy: false });
  const [isAdmin, setIsAdmin] = useState(false);
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [queueDoctor, setQueueDoctor] = useState("");
  const [seesAllDoctors, setSeesAllDoctors] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!firebaseUser) {
      setIsAdmin(false);
      return;
    }
    void loadIsAdmin(firebaseUser.uid).then((value) => {
      if (alive) setIsAdmin(value);
    });
    return () => {
      alive = false;
    };
  }, [firebaseUser?.uid]);
  // A clinic that predates doctors gets its owner's doctor document on first open.
  useEffect(() => {
    if (!firebaseUser) return;
    void ensureOwnerDoctor().catch(() => {
      /* not the owner, or rules refused: nothing to build */
    });
  }, [firebaseUser?.uid]);
  // Who may see every doctor's queue, and the doctor list behind the filter. This is React
  // state, not a module flag, so the control appears as soon as the answer is known.
  useEffect(() => {
    if (!firebaseUser) {
      setSeesAllDoctors(false);
      setDoctors([]);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        // The clinic id resolves after sign-in, so this read runs again on every pilot tick
        // until it lands; returning early here would leave the filter missing for good.
        const clinic = pilotClinicId();
        if (!clinic) return;
        const snap = await getDoc(doc(db, `clinics/${clinic}`));
        const ownerUid = snap.exists() ? String(snap.data().ownerUid || "") : "";
        const rows = await listClinicDoctors(clinic);
        if (!alive) return;
        setDoctors(rows);
        setSeesAllDoctors(pilotRole() === "receptionist" || (!!ownerUid && ownerUid === firebaseUser.uid));
      } catch (err) {
        // Log the exact refusal instead of swallowing it, so a failed doctor read is visible.
        console.warn("doctor queue filter unavailable:", err instanceof Error ? err.message : String(err));
        if (alive) {
          setDoctors([]);
          setSeesAllDoctors(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [firebaseUser?.uid, pilotTick]);
  // A patient's own bookings from every clinic they have booked at, merged with the clinic
  // this session resolved. The rules return only bookings this account created.
  const [crossClinicRows, setCrossClinicRows] = useState<MvpBooking[]>([]);
  useEffect(() => {
    if (!firebaseUser) {
      setCrossClinicRows([]);
      return;
    }
    return watchMyBookingsAcrossClinics(setCrossClinicRows);
  }, [firebaseUser?.uid]);
  useEffect(() => pilotSubscribe(() => refresh((n) => n + 1)), []);
  useEffect(() => {
    const changed = () => {
      setRoute(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    operation.current = { epoch: operation.current.epoch + 1, busy: false };
    setBusy(false);
  }, [currentUser?.uid]);
  const go = (hash: string) => {
    setRoute(hash);
    window.location.hash = hash;
    window.scrollTo(0, 0);
  };
  const choose = (role: PortalRole) => go(portalPaths[role]);
  // Every path that signs out goes through here first: nothing ends a session on one tap.
  const confirmLeave = () =>
    askConfirm({
      message: "هل تريد الخروج من الحساب؟",
      detail: "ستعود إلى الصفحة الرئيسية، وستحتاج إلى تسجيل الدخول مرة أخرى.",
      confirmLabel: "نعم، اخرج",
      cancelLabel: "لا، ابقَ",
      onConfirm: leave,
    });

  const leave = () => {
    void logout()
      .then(() => go("#/portals"))
      .catch(() => {
        /* AuthContext supplies the error. */
      });
  };
  const run = async (action: () => Promise<unknown>) => {
    if (operation.current.busy) return;
    const epoch = operation.current.epoch;
    operation.current.busy = true;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      // A write that could not reach the server says so where the screen shows errors, instead
      // of leaving the button spinning and the person guessing.
      reportError(e instanceof Error ? e.message : "لم يُحفظ التغيير. حاول مرة أخرى.");
    } finally {
      if (operation.current.epoch === epoch) {
        operation.current.busy = false;
        setBusy(false);
      }
    }
  };
  const [feed, setFeed] = useState<FeedItem[]>([]);
  useEffect(() => watchFeed(setFeed), []);
  const unread = unreadCount(feed);
  const requested = portalFromHash(route);
  const showingAuthForm = !currentUser && (requested !== null || route.startsWith("#/join"));
  const chrome = (
    <>
      <PilotNotice />
      {currentUser && !showingAuthForm && (
        <a className="app-bell" href="#/notifications" aria-label="التنبيهات" id="app-bell">
          <Bell size={19} />
          {unread > 0 && (
            <span className="app-bell-badge" id="app-bell-badge">
              {unread > 9 ? "٩+" : unread}
            </span>
          )}
        </a>
      )}
      {currentUser && !showingAuthForm && (
        // The app's own navigation, inside the frame at the bottom of the screen, the way a
        // phone app keeps its tabs. Nothing floats above the header.
        <BottomNav role={pilotRole()} route={route} onSignOut={confirmLeave} />
      )}
      <ConfirmBar />
      {currentUser && !showingAuthForm && <ReviewBanner clinicId={pilotClinicId()} role={pilotRole()} />}
      {error && (!showingAuthForm || loading) && (
        <aside dir="rtl" className="p-3" role="alert">
          {error}
        </aside>
      )}
    </>
  );
  if (loading)
    return (
      <>
        <ThemeToggle />
        {chrome}
        <LoadingScreen />
      </>
    );
  // A staff account with no clinic must not be shown the pilot clinic as if it were theirs.
  if (
    currentUser &&
    !showingAuthForm &&
    pilotClinicMissing() &&
    (pilotRole() === "doctor" || pilotRole() === "receptionist") &&
    !route.startsWith("#/join")
  )
    return (
      <>
        <ThemeToggle />
        {chrome}
        <main className="portal-session-status" dir="rtl" lang="ar">
          <h1>لا توجد عيادة مرتبطة بحسابك بعد</h1>
          <p>
            حسابك يعمل، لكن لا توجد عيادة مسجّلة عليه، فلا توجد حجوزات ولا بيانات عيادة تُعرض.
            سجّل عيادتك من هنا وستُفتح بوابة الطبيب مباشرة.
          </p>
          <div className="clinic-request-actions">
            <a className="portal-button primary" href="#/join">سجّل عيادتك</a>
            <button className="portal-button" type="button" onClick={leave}>
              تسجيل الخروج
            </button>
          </div>
        </main>
      </>
    );
  if (route.startsWith("#/feedback"))
    return (
      <>
        {chrome}
        <FeedbackScreen onBack={() => go("#/portals")} />
      </>
    );
  if (route.startsWith("#/billing"))
    return (
      <div className="pilot-app">
        {chrome}
        <BillingPage onBack={() => go("#/portals")} />
      </div>
    );
  if (route.startsWith("#/admin")) {
    if (!isAdmin)
      return (
        <>
          {chrome}
          <main className="portal-session-status" dir="rtl">
            <p role="alert">الصفحة دي لحساب الإدارة فقط.</p>
            <button className="portal-button" onClick={() => go("#/portals")}>رجوع</button>
          </main>
        </>
      );
    return (
      <>
        {chrome}
        <AdminPortal onBack={() => go("#/portals")} onLogout={confirmLeave} />
      </>
    );
  }
  if (route.startsWith("#/join"))
    return (
      <>
        {chrome}
        {/* Registration starts here: a doctor who has no account yet gets the signup form,
            not another sign-in screen, and lands straight on the clinic form afterwards. */}
        {!currentUser && (
          <AuthScreen
            portal="doctor"
            startInSignup
            onChangePortal={() => go("#/portals")}
          />
        )}
        {currentUser && <ClinicRequestScreen
          signedIn={!!currentUser}
          onChangePortal={() => go("#/portals")}
          onLogout={confirmLeave}
          onPortals={() => go("#/portals")}
        />}
      </>
    );
  if (route.startsWith("#/directory")) {
    const directoryId = route.replace("#/directory", "").replace(/^\//, "") || null;
    return (
      <>
        <ThemeToggle />
        {chrome}
        <PublicDirectory
          lang={lang}
          clinicId={directoryId}
          onOpenClinic={(id) => go(id ? `#/directory/${id}` : "#/directory")}
          onBackToHome={() => go("#/portals")}
        />
      </>
    );
  }
  if (route.startsWith("#/notices")) {
    if (!currentUser)
      return (
        <>
          <ThemeToggle />
          {chrome}
          <main className="portal-session-status" dir="rtl">
            <p>الإعلانات تحتاج حساب العيادة.</p>
            <button className="clinic-button primary" onClick={() => go("#/portals")}>
              انتقل إلى البوابة
            </button>
          </main>
        </>
      );
    if (!["doctor", "receptionist"].includes(pilotRole()))
      return (
        <>
          <ThemeToggle />
          {chrome}
          <main className="portal-session-status" dir="rtl">
            <p>إعلانات العيادة متاحة لحساب الطبيب أو الاستقبال فقط.</p>
            <button className="clinic-button primary" onClick={() => go("#/portals")}>
              رجوع
            </button>
          </main>
        </>
      );
    return (
      <>
        <ThemeToggle />
        {chrome}
        <NoticesScreen clinicId={pilotClinicId()} onBack={() => go("#/portals")} />
      </>
    );
  }
  if (route.startsWith("#/dashboard"))
    return (
      <>
        <ThemeToggle />
        {chrome}
        <DashboardScreen clinicId={pilotClinicId()} onBack={() => go("#/portals")} />
      </>
    );
  if (route.startsWith("#/notifications"))
    return (
      <>
        <ThemeToggle />
        {chrome}
        <NotificationsScreen onBack={() => go("#/portals")} />
      </>
    );
  if (route.startsWith("#/settings"))
    return (
      <>
        <ThemeToggle />
        {chrome}
        <SettingsScreen role={pilotRole()} onBack={() => go("#/portals")} />
      </>
    );
  if (route.startsWith("#/messages")) {
    if (!currentUser)
      return (
        <>
          <ThemeToggle />
          {chrome}
          <main className="portal-session-status" dir="rtl">
            <p>الرسائل تحتاج حساباً. سجّل دخولك من بوابة المريض.</p>
            <button className="clinic-button primary" onClick={() => go("#/portals")}>
              انتقل إلى البوابة
            </button>
          </main>
        </>
      );
    return (
      <>
        <ThemeToggle />
        {chrome}
        <MessagesScreen role={pilotRole() as "patient" | "doctor" | "receptionist"} clinicId={pilotClinicId()} onBack={() => go("#/portals")} />
      </>
    );
  }
  if (route.startsWith("#/clinic/scribe")) {
    // السكرايب is the doctor's own tool: it records the room and drafts the note. Reception has
    // no business here, and a patient is told plainly.
    const doctorHere = String(currentUser?.role || "") === "doctor";
    if (currentUser && !doctorHere)
      return (
        <>
          <ThemeToggle />
          {chrome}
          <main className="clinic-section">
            <div className="clinic-container portal-page-heading">
              <h1>السكرايب للطبيب بس</h1>
              <p>تسجيل الزيارة ومسودة النص يتمّان من حساب الطبيب الذي يقوم بالكشف.</p>
              <button className="portal-button primary" onClick={() => go("#/portals")}>
                رجوع
              </button>
            </div>
          </main>
        </>
      );
    return (
      <>
        <ThemeToggle />
        {chrome}
        <ScribeScreen onBack={() => go("#/portals")} />
      </>
    );
  }
  if (route.startsWith("#/clinic/profile")) {
    // The clinic's own settings belong to the clinic's account. A patient who types the URL is
    // told that plainly instead of landing on a screen that cannot load for them.
    const staffHere = ["doctor", "receptionist", "admin"].includes(String(currentUser?.role || ""));
    if (currentUser && !staffHere)
      return (
        <>
          <ThemeToggle />
          {chrome}
          <main className="clinic-section">
            <div className="clinic-container portal-page-heading">
              <h1>الصفحة دي لحساب العيادة</h1>
              <p>تُعدَّل بيانات العيادة والعنوان والمواعيد من حساب العيادة نفسه، لا من حساب المريض.</p>
              <button className="portal-button primary" onClick={() => go("#/portals")}>
                رجوع
              </button>
            </div>
          </main>
        </>
      );
    return (
      <>
        <ThemeToggle />
        {chrome}
        <ClinicProfileScreen onBack={() => go("#/portals")} />
      </>
    );
  }
  if (route.startsWith("#/clinic/"))
    return (
      <>
        <ThemeToggle />
        {chrome}
        <nav className="pilot-nav" dir="rtl">
          <button
            className="portal-button primary"
            onClick={() =>
              currentUser
                ? choose(currentUser.role as PortalRole)
                : go("#/portals")
            }
          >
            {currentUser ? "بوابتي" : "اختيار البوابة"}
          </button>
          {currentUser && (currentUser.role === "doctor" || currentUser.role === "admin") && (
            <button className="portal-button" onClick={() => go("#/clinic/profile")}>
              بيانات العيادة
            </button>
          )}
        </nav>
        <ClinicExperience
          tenantLabel={pilotClinicName() || "عيادتي"}
          tenantId="pilot-clinic-1"
          lang={lang}
          onToggleLanguage={() => setLang(lang === "ar" ? "en" : "ar")}
          onDirectory={() => go("#/portals")}
          onLogout={currentUser ? confirmLeave : () => go("#/portals")}
          onSelectPortal={(value) =>
            choose(
              value === "doctor"
                ? "doctor"
                : value === "receptionist" || value === "reception"
                  ? "receptionist"
                  : "patient",
            )
          }
          onOpenSaasModal={() => go("#/portals")}
        />
      </>
    );
  if (!currentUser)
    return (
      <>
        {chrome}
        {requested ? (
          <>
            <AuthScreen
              key={requested}
              portal={requested}
              onChangePortal={() => go("#/portals")}
              onRegisterClinic={() => go("#/join")}
            />
          </>
        ) : (
          <>
            <LandingScreen
              onBook={() => go("#/directory")}
              onRegister={() => go("#/join")}
              onSignIn={() => go("#/portals")}
            />
            {isAdmin && (
              <p className="billing-gateway-link" dir="rtl">
                <a href="#/admin">طلبات العيادات — لوحة الإدارة</a>
              </p>
            )}
          </>
        )}
        {firebaseUser && (
          <div dir="rtl" className="portal-session-status">
            <p role="alert">
              تعذر التحقق من صلاحيات الحساب. مفيش بيانات عيادة ظاهرة.
            </p>
            <button className="portal-button" onClick={leave}>
              تسجيل الخروج
            </button>
          </div>
        )}
      </>
    );
  if (!pilotReady() || pilotRole() !== currentUser.role)
    return (
      <>
        <ThemeToggle />
        {chrome}
        <main className="portal-session-status" dir="rtl">
          <p role="status">جاري تحميل بوابتك من صلاحيات العيادة...</p>
          <button className="portal-button" onClick={leave}>
            تسجيل الخروج
          </button>
        </main>
      </>
    );
  const role = pilotRole() as PortalRole;
  if (portalAccess(role, requested) === "denied")
    return (
      <>
        <ThemeToggle />
        {chrome}
        <PortalAccessDenied
          requested={requested!}
          assigned={role}
          onAssigned={() => choose(role)}
          onLogout={confirmLeave}
        />
      </>
    );
  // Owner and reception see every doctor's queue, so they get a filter; a doctor sees their own.
  const staffView = role !== "patient";
  const canFilterDoctors = staffView && seesAllDoctors;
  const rows = (() => {
    const base = pilotBookings();
    if (canFilterDoctors && queueDoctor) {
      return [...base]
        .filter((booking) => (booking as unknown as { doctorId?: string }).doctorId === queueDoctor)
        .sort((a, b) => b.createdAt - a.createdAt);
    }
    if (role !== "patient") return [...base].sort((a, b) => b.createdAt - a.createdAt);
    const byId = new Map(base.map((booking) => [booking.id, booking] as const));
    crossClinicRows.forEach((booking) => byId.set(booking.id, booking));
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
  })();
  const common = {
    name: currentUser.name,
    rows,
    busy: busy || pilotPendingWrites(),
    onLogout: confirmLeave,
    onClinic: () => go("#/clinic/home"),
  };
  return (
    <div className="pilot-app">
      {chrome}
      {canFilterDoctors && doctors.length > 1 && (
        <div className="pilot-messages-bar" dir="rtl" style={{ gap: 10 }}>
          <label htmlFor="queue-doctor" style={{ fontWeight: 700 }}>
            طابور:
          </label>
          <select id="queue-doctor" value={queueDoctor} onChange={(event) => setQueueDoctor(event.target.value)}>
            <option value="">كل الدكاترة</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {(busy || pilotPendingWrites()) && (
        <div className="portal-pending" dir="rtl" role="status">
          جاري حفظ التغيير. استنى تأكيد الحفظ، ومتقفلش الصفحة.
        </div>
      )}
      {role === "patient" ? (
        <PatientPortal
          key={currentUser.uid}
          {...common}
          onCancel={(id) => void run(() => cancelPilotBooking(id))}
          onArrived={(id, clinic) => void run(() => recordVisitEvent(id, { type: "arrived" }, clinic))}
        />
      ) : role === "receptionist" ? (
        <ReceptionPortal
          key={currentUser.uid}
          {...common}
          onConfirm={(id) => void run(() => confirmPilot(id))}
          onStatus={(id, status) =>
            void run(() => updatePilotBooking(id, { status }))
          }
          onExamined={(id) => void run(() => recordVisitEvent(id, { type: "examined" }))}
          onNoShow={(id, reason) => void run(() => recordVisitEvent(id, { type: "no_show", reason }))}
          onPaid={(id, piastres) => void run(() => recordVisitEvent(id, { type: "paid", amountPiastres: piastres }))}
        />
      ) : (
        <DoctorPortal
          key={currentUser.uid}
          {...common}
          onCall={() => void run(callPilot)}
          onFinish={(id) => void run(() => finishPilot(id))}
          onExamined={(id) => void run(() => recordVisitEvent(id, { type: "examined" }))}
          onNoShow={(id, reason) => void run(() => recordVisitEvent(id, { type: "no_show", reason }))}
          onPaid={(id, piastres) => void run(() => recordVisitEvent(id, { type: "paid", amountPiastres: piastres }))}
        />
      )}
    </div>
  );
}
