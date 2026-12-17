import logo from "../assets/brand/logo-mark-320.png";
import { useEffect, useState, type ReactNode } from "react";
import { ensureMyThread } from "../lib/threads";
import { askConfirm } from "../lib/confirm";
import { myRating, rateVisit, type Rating } from "../lib/ratings";
import { pilotClinicName } from "../lib/pilotBackend";
import { requestSignup } from "../lib/authIntent";
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Ticket,
  Users,
  UserRound,
} from "lucide-react";
import type { MvpBooking } from "../lib/devSync";
import { contactPhones, slotLabel } from "../lib/pilotBackend";
import { portalLabels, type PortalRole } from "../lib/portalAccess";
import { ThemeToggle } from "./ThemeToggle";
import { BookingStepper } from "./BookingStepper";
import { ClinicIllustration } from "./ClinicIllustration";
import "./secure-portals.css";

export const bookingLabels: Record<MvpBooking["status"], string> = {
  requested: "طلب جديد",
  confirmed: "مؤكد",
  arrived: "وصل",
  "in-consult": "في الكشف",
  done: "انتهى",
  cancelled: "ملغي",
  "no-show": "لم يحضر",
};
const roleIcons = {
  patient: UserRound,
  receptionist: Users,
  doctor: Stethoscope,
};
const descriptions: Record<PortalRole, string> = {
  patient: "حجزك، رقم دورك، ومتابعة طلبك.",
  receptionist: "طلبات الحجز، التأكيد، وتنظيم الوصول.",
  doctor: "طابور الكشف والحالة الموجودة في الغرفة.",
};
type Common = {
  name: string;
  rows: MvpBooking[];
  busy: boolean;
  onLogout: () => void;
  onClinic: () => void;
  /** Present in the pilot: a patient can cancel their own future appointment. */
  onCancel?: (id: string) => void;
  /** The patient says they are at the clinic. Protects them from a wrong no-show mark. */
  onArrived?: (id: string, clinicId: string) => void;
  /** The clinic says the visit happened. */
  onExamined?: (id: string) => void;
  /** The clinic says the patient did not come, with a reason. */
  onNoShow?: (id: string, reason: string) => void;
  /** Cash the clinic took for this visit, in piastres. */
  onPaid?: (id: string, piastres: number) => void;
};
/** The visit actions, the same for reception and the doctor: examined, no-show, cash. */
function VisitActions({ booking, props, showExamined = true }: { booking: MvpBooking; props: Common; showExamined?: boolean }) {
  const price = Number((booking as unknown as { pricePiastres?: number }).pricePiastres || 0);
  // One action per state, and one primary per row: the step this booking is actually waiting
  // for. "تم الكشف" on a booking nobody has arrived for, or a second "لم يحضر" beside the
  // row's own, is how a receptionist presses the wrong button.
  // Reception does not finish a visit: the doctor's own action does. And no row offers a step
  // it has already had, so a booking that already carries an examined stamp is not examined again.
  const examined = Number((booking as unknown as { examinedAt?: number }).examinedAt || 0) > 0;
  const canExamine = showExamined && !examined && (booking.status === "arrived" || booking.status === "in-consult");
  const canNoShow = booking.status === "confirmed" || booking.status === "arrived";
  const canPay = booking.status === "done" && price > 0;
  return (
    <div className="portal-row-actions" dir="rtl" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      {props.onExamined && canExamine && (
        <button className="portal-button primary" type="button" disabled={props.busy} onClick={() => props.onExamined!(booking.id)}>
          تم الكشف
        </button>
      )}
      {props.onNoShow && canNoShow && (
        <button
          className="portal-button quiet"
          type="button"
          disabled={props.busy}
          onClick={() => {
            const reason = window.prompt("اكتب سبب عدم الحضور (مطلوب):", "");
            if (reason && reason.trim().length >= 3) props.onNoShow!(booking.id, reason.trim());
          }}
        >
          لم يحضر
        </button>
      )}
      {props.onPaid && canPay && (
        <button className="portal-button primary" type="button" disabled={props.busy} onClick={() => props.onPaid!(booking.id, price)}>
          تحصيل نقدي
        </button>
      )}
    </div>
  );
}

/** The stars for one visit. They appear only after the clinic recorded that it examined it. */
function RateVisit({ clinicId, bookingId, doctorId, examinedAt }: { clinicId: string; bookingId: string; doctorId: string; examinedAt?: number }) {
  // The clinic's own examined stamp is the gate, the same field the database rules read, so the
  // stars never appear where a write would be refused.
  const examined = typeof examinedAt === "number" && examinedAt > 0;
  const [rating, setRating] = useState<Rating | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void myRating(clinicId, bookingId).then((mine) => {
      if (live) setRating(mine);
    });
    return () => {
      live = false;
    };
  }, [clinicId, bookingId]);
  if (!examined) return null;
  if (rating) {
    return (
      <p className="visit-rating" id={"rating-" + bookingId} role="status">
        تقييمك: {"\u2605".repeat(rating.stars)}{"\u2606".repeat(5 - rating.stars)}
      </p>
    );
  }
  return (
    <div className="visit-rating" id={"rate-" + bookingId} role="group" aria-label="قيّم الزيارة">
      <span>قيّم الزيارة</span>
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          className="visit-star"
          id={`rate-${bookingId}-${stars}`}
          disabled={busy}
          aria-label={`${stars} من 5`}
          onClick={async () => {
            setBusy(true);
            try {
              await rateVisit(clinicId, bookingId, doctorId, stars);
              setRating(await myRating(clinicId, bookingId));
            } finally {
              setBusy(false);
            }
          }}
        >
          {"\u2605"}
        </button>
      ))}
    </div>
  );
}

type ReceptionProps = Common & {
  onConfirm: (id: string) => void;
  onStatus: (id: string, status: "arrived" | "cancelled" | "no-show") => void;
};
type DoctorProps = Common & {
  onCall: () => void;
  onFinish: (id: string) => void;
};

export function PortalGateway({
  onChoose,
}: {
  onChoose: (role: PortalRole) => void;
}) {
  return (
    <main className="portal-gateway" dir="rtl" lang="ar">
      <header className="gateway-header">
        <div className="portal-brand">
          <HeartPulse />
          <div>
            عيادتي الآن<small>مساحة بسيطة، لرعاية أفضل.</small>
          </div>
        </div>
        <ThemeToggle inline />
      </header>
      <div className="gateway-heading">
        <span className="portal-eyebrow">كل واحد في مكانه</span>
        <h1>مرحباً بك في عيادتك.</h1>
        <p>اختر بوابتك، ثم سجّل الدخول إلى حسابك.</p>
      </div>
      <div className="gateway-doors" dir="rtl">
        <button
          className="portal-button primary"
          onClick={() => {
            requestSignup();
            onChoose("patient");
          }}
        >
          مريض جديد؟ أنشئ حساباً
        </button>
        <a className="portal-button" href="#/join">
          لديك عيادة؟ سجّل عيادتك
        </a>
        <small>حساب المريض الجديد يفتح بوابة المريض مباشرة. حساب العيادة يفتح بوابة الطبيب بعد تسجيل العيادة.</small>
      </div>
      <div className="gateway-cards">
        {(["patient", "receptionist", "doctor"] as PortalRole[]).map((role) => {
          const Icon = roleIcons[role];
          return (
            <section className="gateway-card" key={role}>
              <span className="portal-icon">
                <Icon size={24} />
              </span>
              <ClinicIllustration
                kind={
                  role === "patient"
                    ? "calendar"
                    : role === "doctor"
                      ? "doctor"
                      : "ticket"
                }
                eager
              />
              <h2>{portalLabels[role]}</h2>
              <p>{descriptions[role]}</p>
              <button
                className="portal-button primary"
                onClick={() => onChoose(role)}
              >
                دخول {portalLabels[role]}
                <ArrowLeft size={17} />
              </button>
              {role !== "patient" && (
                <small>
                  <LockKeyhole size={12} /> للحسابات المصرح لها فقط
                </small>
              )}
            </section>
          );
        })}
      </div>
      <p className="gateway-foot">
        <ShieldCheck size={17} /> اختيار البوابة لا يغيّر صلاحية حسابك. هذه تجربة
        ببيانات وهمية فقط، وليست خدمة طبية.
      </p>
    </main>
  );
}

export function PortalAccessDenied({
  requested,
  assigned,
  onAssigned,
  onLogout,
}: {
  requested: PortalRole;
  assigned: PortalRole;
  onAssigned: () => void;
  onLogout: () => void;
}) {
  return (
    <main className="portal-access" dir="rtl">
      <ShieldCheck size={38} />
      <span className="portal-eyebrow">صلاحيات الحساب</span>
      <h1>هذه البوابة غير متاحة لحسابك.</h1>
      <p>
        حاولت فتح {portalLabels[requested]}. الصلاحية الحالية لحسابك هي{" "}
        {portalLabels[assigned]}.
      </p>
      <p>تغيير الرابط أو اختيار بوابة أخرى لا يمنح صلاحيات الموظفين.</p>
      <button className="portal-button primary" onClick={onAssigned}>
        افتح {portalLabels[assigned]}
      </button>
      <button className="portal-button" onClick={onLogout}>
        تسجيل الخروج
      </button>
    </main>
  );
}

function Frame({
  role,
  name,
  onLogout,
  onClinic,
  children,
  tab,
  onTab,
}: {
  role: PortalRole;
  name: string;
  onLogout: () => void;
  onClinic: () => void;
  children: ReactNode;
  tab?: string;
  onTab?: (tab: string) => void;
}) {
  const Icon = roleIcons[role];
  return (
    <div
      className={`secure-portal secure-${role}`}
      dir="rtl"
      lang="ar"
      data-portal={role}
    >
      <header className="portal-header">
        {/* The mark is the way home: pressing it takes you to the main page. */}
        <a className="portal-brand" href={role === "patient" ? "#/directory" : "#/doctor"} aria-label="الصفحة الرئيسية">
          <img src={logo} alt="" width={30} height={34} aria-hidden="true" />
          <div>
            عيادتي الآن<small>{pilotClinicName() || "عيادتي"}</small>
          </div>
        </a>
        <div className="portal-header-actions">
          <button aria-label="واجهة العيادة" onClick={onClinic}>
            <CalendarDays size={16} />
            <span>واجهة العيادة</span>
          </button>
          <ThemeToggle inline />
        </div>
      </header>
      {role === "patient" ? (
        <nav className="patient-tabs" aria-label="أقسام بوابة المريض">
          <button
            aria-current={tab === "follow" ? "page" : undefined}
            onClick={() => onTab?.("follow")}
          >
            <Ticket size={17} />
            متابعتي
          </button>
          <button
            aria-current={tab === "after" ? "page" : undefined}
            onClick={() => onTab?.("after")}
          >
            <FileText size={17} />
            بعد الكشف <LockKeyhole size={13} />
          </button>
        </nav>
      ) : null}
      <div className="portal-layout">
        {role !== "patient" && (
          <aside className="portal-sidebar">
            <div className="sidebar-identity">
              <span className="portal-icon">
                <Icon size={25} />
              </span>
              <h1>{portalLabels[role]}</h1>
              <p>
                <bdi>{name}</bdi>
              </p>
              <small>
                <ShieldCheck size={13} />
                {role === "doctor" ? "صلاحية طبيب" : "صلاحية استقبال"}
              </small>
            </div>
            <nav aria-label="أقسام البوابة">
              <button aria-current="page">
                <LayoutDashboard size={18} />
                {role === "doctor"
                  ? "المواعيد وغرفة الكشف"
                  : "إدارة الطابور والأدوار"}
              </button>
              <div className="sidebar-locked">
                <LockKeyhole size={16} />
                <span>
                  {role === "doctor"
                    ? "الملفات الطبية والتقارير"
                    : "المدفوعات والفواتير"}
                  <small>غير مفعلة في تجربة الحجز</small>
                </span>
              </div>
            </nav>
            <div className="sidebar-note">
              <ShieldCheck size={20} />
              <p>
                الحجز والطابور من مصدر واحد.
                <br />
                بيانات وهمية فقط.
              </p>
            </div>
          </aside>
        )}
        <main className="portal-workspace">{children}</main>
      </div>
      <footer className="portal-footer">
        عيادتي الآن · تجربة ربط آمن لعيادة واحدة. لا توجد خدمة طبية أو مدفوعات
        في هذه النسخة.
      </footer>
    </div>
  );
}
function Badge({ booking }: { booking: MvpBooking }) {
  return (
    <span className="portal-status" data-status={booking.status}>
      {bookingLabels[booking.status]}
    </span>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="portal-empty">
      <ClinicIllustration kind="search" />
      <h3>لا توجد طلبات هنا بعد.</h3>
      <p>{children}</p>
    </div>
  );
}
function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className="portal-metric">
      <span className="portal-icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
function BookingDetails({ booking: b }: { booking: MvpBooking }) {
  return (
    <dl className="portal-booking-details">
      <div>
        <dt>نوع الطلب</dt>
        <dd>{b.type === "followup" ? "متابعة" : "كشف جديد"}</dd>
      </div>
      <div>
        <dt>اليوم المطلوب</dt>
        <dd>{b.date || "بدون يوم محدد"}</dd>
      </div>
      <div>
        <dt>الميعاد</dt>
        <dd dir="ltr">
          {b.slotId ? `${b.date} · ${slotLabel(b.slotId)}` : "بانتظار تحديد ميعاد"}
        </dd>
      </div>
    </dl>
  );
}
const stages = [
  "requested",
  "confirmed",
  "arrived",
  "in-consult",
  "done",
] as const;
const stageLabels = [
  "إرسال الطلب",
  "تأكيد الاستقبال",
  "تسجيل الوصول",
  "في الكشف",
  "انتهاء الزيارة",
];
function PatientTicket({ booking: b }: { booking: MvpBooking }) {
  const current = stages.indexOf(b.status as (typeof stages)[number]);
  return (
    <section className="patient-ticket">
      <div className="ticket-main">
        <div>
          <span className="portal-eyebrow">آخر طلب لك</span>
          <h2>{b.name}</h2>
          <Badge booking={b} />
        </div>
        <div className="ticket-number">
          <span>رقم دورك</span>
          <strong>{b.turn ?? "—"}</strong>
          <small>{b.turn ? "الدور المسجل لطلبك" : "بعد تأكيد الاستقبال"}</small>
        </div>
      </div>
      <BookingDetails booking={b} />
      {current >= 0 ? (
        <ol className="ticket-progress" aria-label="مراحل الطلب">
          {stages.map((stage, i) => (
            <li
              key={stage}
              className={i <= current ? "reached" : ""}
              aria-current={i === current ? "step" : undefined}
            >
              <span>{i < current ? <CheckCircle2 size={17} /> : i + 1}</span>
              <small>{stageLabels[i]}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="portal-muted">
          {b.status === "cancelled"
            ? "تم إلغاء الطلب."
            : "تم تسجيل عدم الحضور."}{" "}
          هذا ليس موعداً طبياً حقيقياً.
        </p>
      )}
      <div className="ticket-disclaimer">
        <ShieldCheck size={16} />
        الحالة ورقم الدور يتحدثان من بيانات الاستقبال والطبيب نفسها.
      </div>
    </section>
  );
}
export function PatientPortal(props: Common) {
  // Cancelling asks through the app's one confirmation bar, because it cannot be undone.
  const confirmCancel = (booking: MvpBooking) =>
    askConfirm({
      message: "هل تريد إلغاء الموعد؟",
      detail: `${booking.name || "الموعد"} · ${booking.date || ""}`,
      confirmLabel: "نعم، ألغِ الموعد",
      cancelLabel: "رجوع",
      onConfirm: () => props.onCancel?.(booking.id),
    });
  // Talking to the clinic starts from the appointment itself, not from a page you have to find.
  const talkToClinic = async (booking: MvpBooking) => {
    // The clinic id is on the booking document; the shared booking type predates it.
    const clinic = (booking as unknown as { clinicId?: string }).clinicId || "";
    if (!clinic) return;
    await ensureMyThread(clinic, booking.name || "");
    window.location.hash = "#/messages";
  };
  const [tab, setTab] = useState("follow");
  return (
    <Frame {...props} role="patient" tab={tab} onTab={setTab}>
      <div className="portal-page-heading">
        <div>
          <span className="portal-eyebrow">{portalLabels.patient}</span>
          <h1>
            مرحباً، <bdi>{props.name}</bdi>.
          </h1>
          <p>طلبك ومتابعة دورك، بهدوء ومن مكان واحد.</p>
        </div>
        <ClinicIllustration kind="ticket" eager />
      </div>
      {tab === "after" ? (
        <section className="portal-panel portal-unavailable">
          <LockKeyhole size={30} />
          <h2>بعد الكشف</h2>
          <p>
            الوصفات والتقارير والملاحظات الطبية غير مفعّلة في تجربة الحجز. لن
            نعرض معلومات طبية تجريبية كأنها تخص زيارتك.
          </p>
          <button className="portal-button" onClick={() => setTab("follow")}>
            الرجوع لمتابعتي
          </button>
        </section>
      ) : tab === "book" ? (
        <div className="patient-booking-layout">
          <section className="portal-panel">
            <span className="portal-eyebrow">حجز موعد</span>
            <h2>احجز ميعادك</h2>
            <BookingStepper lang="ar" />
          </section>
          <aside className="portal-help">
            <ClinicIllustration kind="calendar" />
            <h3>خطوة بخطوة.</h3>
            <p>
              إرسال الطلب ليس تأكيداً للموعد. بعد الحفظ يمكنك متابعة حالته من
              متابعتي.
            </p>
            <button className="portal-button" onClick={() => setTab("follow")}>
              افتح متابعتي
              <ArrowLeft size={16} />
            </button>
          </aside>
        </div>
      ) : (
        <>
          <div className="patient-overview-grid">
            <div>
              {props.rows[0] ? (
                <PatientTicket booking={props.rows[0]} />
              ) : (
                <section className="portal-panel">
                  <Empty>
                    ابدأ بطلب تجريبي جديد. تظهر هنا بيانات حسابك فقط.
                  </Empty>
                  <button
                    className="portal-button primary"
                    onClick={() => setTab("book")}
                  >
                    طلب جديد
                    <Plus size={16} />
                  </button>
                </section>
              )}
            </div>
            <aside className="portal-help">
              <CalendarDays size={25} />
              <h3>حجزك على راحتك.</h3>
              <p>
                اختر الموعد الذي يناسبك، ثم تابع دورك من هنا. هذه النسخة
                على عيادة تجربة واحدة.
              </p>
              <button
                className="portal-button primary"
                onClick={() => setTab("book")}
              >
                طلب جديد
                <Plus size={16} />
              </button>
              <p className="portal-help-small">
                <ShieldCheck size={15} /> طلباتك ظاهرة لحسابك وفريق العيادة
                المصرح له فقط.
              </p>
            </aside>
          </div>
          <section className="portal-panel patient-history">
            <div className="portal-section-heading">
              <h2>طلباتي</h2>
              <span>{props.rows.length} طلب</span>
            </div>
            {props.rows.length === 0 ? (
              <p className="portal-muted">لا توجد طلبات محفوظة بعد.</p>
            ) : (
              <div className="portal-booking-list">
                {props.rows.map((b) => (
                  <article key={b.id} data-booking-id={b.id}>
                    <div className="portal-row-heading">
                      <div>
                        <h3>{b.name}</h3>
                        <small>
                          {b.date || "بدون يوم محدد"} ·{" "}
                          {b.turn ? "دور " + b.turn : "بانتظار رقم الدور"}
                        </small>
                      </div>
                      <Badge booking={b} />
                    </div>
                    {props.onArrived && b.status !== "cancelled" && (
                      <button
                        className="portal-button"
                        type="button"
                        disabled={props.busy}
                        onClick={() => props.onArrived!(b.id, String((b as unknown as { clinicId?: string }).clinicId || ""))}
                      >
                        وصلت
                      </button>
                    )}
                    <button
                      className="portal-button"
                      type="button"
                      id={"talk-" + b.id}
                      onClick={() => void talkToClinic(b)}
                    >
                      تواصل مع العيادة
                    </button>
                    <RateVisit
                      clinicId={(b as unknown as { clinicId?: string }).clinicId || ""}
                      bookingId={b.id}
                      doctorId={(b as unknown as { doctorId?: string }).doctorId || ""}
                      examinedAt={(b as unknown as { examinedAt?: number }).examinedAt}
                    />
                    {props.onCancel &&
                      ["requested", "confirmed"].includes(b.status) &&
                      (b.slotAt || 0) > Date.now() && (
                        <button
                          className="portal-button"
                          disabled={props.busy}
                          onClick={() => confirmCancel(b)}
                        >
                          إلغاء الموعد
                        </button>
                      )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </Frame>
  );
}
export function ReceptionPortal(props: ReceptionProps) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [phones, setPhones] = useState<Record<string, string>>({});
  const ids = props.rows.map((r) => r.id).join(",");
  useEffect(() => {
    let alive = true;
    if (!ids) return;
    void contactPhones(ids.split(",")).then((map) => {
      if (alive) setPhones(map);
    });
    return () => {
      alive = false;
    };
  }, [ids]);
  const waiting = props.rows.filter((b) =>
    ["confirmed", "arrived"].includes(b.status),
  );
  const filtered = props.rows.filter(
    (b) =>
      (filter === "all" ||
        (filter === "requests" && b.status === "requested") ||
        (filter === "queue" &&
          ["confirmed", "arrived", "in-consult"].includes(b.status)) ||
        (filter === "closed" &&
          ["done", "cancelled", "no-show"].includes(b.status))) &&
      (!search ||
        `${b.name} ${phones[b.id] ?? b.phone ?? ""} ${b.turn ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase())),
  );
  return (
    <Frame {...props} role="receptionist">
      <div className="portal-page-heading">
        <div>
          <span className="portal-eyebrow">مكتب الاستقبال</span>
          <h2>يوم العيادة، منظّم.</h2>
          <p>أكد الطلبات، سجّل الوصول، وتابع الطابور من مكان واحد.</p>
        </div>
        <ClinicIllustration kind="ticket" eager />
      </div>
      <div className="portal-metrics">
        <Metric
          label="طلبات جديدة"
          value={props.rows.filter((b) => b.status === "requested").length}
          icon={<CalendarDays size={21} />}
        />
        <Metric
          label="في الانتظار"
          value={waiting.length}
          icon={<Clock3 size={21} />}
        />
        <Metric
          label="في الكشف"
          value={props.rows.filter((b) => b.status === "in-consult").length}
          icon={<Activity size={21} />}
        />
      </div>
      <section className="portal-panel">
        <div className="portal-section-heading">
          <div>
            <h2>إدارة الطابور والأدوار</h2>
            <p>كل التغييرات مرتبطة بطلب المريض نفسه.</p>
          </div>
          <span className="portal-count">{props.rows.length} طلب</span>
        </div>
        <div className="reception-toolbar">
          <div className="portal-filter" aria-label="تصفية الحجوزات">
            {[
              ["all", "الكل"],
              ["requests", "طلبات جديدة"],
              ["queue", "الطابور"],
              ["closed", "منتهية"],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="portal-search">
            <Search size={17} />
            <input
              aria-label="ابحث بالاسم أو رقم الهاتف أو الدور"
              placeholder="ابحث بالاسم أو الدور"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {filtered.length === 0 ? (
          <Empty>جرّب تصفية أخرى أو انتظر طلباً جديداً.</Empty>
        ) : (
          <div className="portal-booking-list">
            {filtered.map((b) => (
              <article key={b.id} data-booking-id={b.id}>
                <div className="portal-row-heading">
                  <div className="queue-person">
                    <span className="queue-turn">{b.turn ?? "—"}</span>
                    <div>
                      <h3>{b.name}</h3>
                      <small>
                        {/* Only what exists is printed: a missing number leaves no separator. */}
                        {[phones[b.id] || b.phone || "", b.date || "بدون يوم محدد", b.slotId ? slotLabel(b.slotId) : ""]
                          .filter(Boolean)
                          .map((part, i) =>
                            i === 0 && !/^[0-9+]/.test(part) ? (
                              <span key={i}>{part}</span>
                            ) : i === 0 ? (
                              <bdi key={i}>{part}</bdi>
                            ) : (
                              <span key={i}> · {part}</span>
                            ),
                          )}
                      </small>
                    </div>
                  </div>
                  <Badge booking={b} />
                </div>
                <div className="portal-row-actions">
                  {/* No approval step: a booking is confirmed when the patient submits it. */}
                  {b.status === "confirmed" && (
                    <button
                      className="portal-button primary"
                      disabled={props.busy}
                      onClick={() => props.onStatus(b.id, "arrived")}
                    >
                      تسجيل الوصول
                    </button>
                  )}
                  {["requested", "confirmed", "arrived"].includes(b.status) && (
                    <button
                      className="portal-button"
                      disabled={props.busy}
                      onClick={() => props.onStatus(b.id, "cancelled")}
                    >
                      إلغاء
                    </button>
                  )}
                  {/* The no-show action lives in VisitActions, where it asks for a reason. */}

                </div>
                <VisitActions booking={b} props={props} showExamined={false} />
              </article>
            ))}
          </div>
        )}
      </section>
    </Frame>
  );
}
export function DoctorPortal(props: DoctorProps) {
  const queue = props.rows
    .filter((b) => ["confirmed", "arrived"].includes(b.status))
    .sort((a, b) => (a.turn ?? Infinity) - (b.turn ?? Infinity));
  const active = props.rows.find((b) => b.status === "in-consult");
  return (
    <Frame {...props} role="doctor">
      <div className="portal-page-heading">
        <div>
          <span className="portal-eyebrow">مساحة الطبيب</span>
          <h2>تركيزك على الكشف.</h2>
          <p>الطابور وغرفة الكشف أمامك، دون تنقّل بين شاشات منفصلة.</p>
        </div>
        <ClinicIllustration kind="doctor" eager />
      </div>
      <div className="portal-metrics">
        <Metric
          label="طلبات التجربة"
          value={props.rows.length}
          icon={<CalendarDays size={21} />}
        />
        <Metric
          label="في الانتظار"
          value={queue.length}
          icon={<Users size={21} />}
        />
        <Metric
          label="انتهى الكشف"
          value={props.rows.filter((b) => b.status === "done").length}
          icon={<CheckCircle2 size={21} />}
        />
      </div>
      <div className="doctor-work-grid">
        <section className="portal-panel consultation-room">
          <div className="portal-section-heading">
            <div>
              <span className="portal-eyebrow">غرفة الكشف</span>
              <h2>{active ? "الحالة الحالية" : "الغرفة متاحة"}</h2>
            </div>
            <span className="portal-icon">
              <Stethoscope size={24} />
            </span>
          </div>
          {active ? (
            <div className="current-consultation">
              <div className="consultation-turn">
                <small>رقم الدور</small>
                <strong>{active.turn}</strong>
              </div>
              <h3>{active.name}</h3>
              <Badge booking={active} />
              <BookingDetails booking={active} />
              <button
                className="portal-button primary"
                disabled={props.busy}
                onClick={() => props.onFinish(active.id)}
              >
                إنهاء الكشف التجريبي
                <CheckCircle2 size={17} />
              </button>
            </div>
          ) : (
            <div className="consultation-ready">
              <ClinicIllustration kind="doctor" />
              <h3>
                {queue.length
                  ? "هل أنت جاهز للحالة التالية؟"
                  : "لا توجد حالة في الانتظار."}
              </h3>
              <p>
                {queue[0]
                  ? `الدور التالي: ${queue[0].turn} · ${queue[0].name}`
                  : "بعد تأكيد الاستقبال يظهر الطلب في الطابور."}
              </p>
              <button
                className="portal-button primary"
                disabled={props.busy || queue.length === 0}
                onClick={props.onCall}
              >
                استدعاء التالي
                <ArrowLeft size={17} />
              </button>
            </div>
          )}
          <div className="clinical-unavailable">
            <LockKeyhole size={17} />
            <p>
              الملاحظات الطبية والوصفات والتسجيل الصوتي غير مفعّلة. هذه التجربة
              للحجز وحركة الطابور فقط.
            </p>
          </div>
        </section>
        <section className="portal-panel doctor-queue">
          <div className="portal-section-heading">
            <h2>طابور الانتظار</h2>
            <span className="portal-count">{queue.length}</span>
          </div>
          {queue.length === 0 ? (
            <Empty>لا توجد طلبات مؤكدة في الانتظار.</Empty>
          ) : (
            <div className="portal-booking-list">
              {queue.map((b) => (
                <article key={b.id} data-booking-id={b.id}>
                  <div className="portal-row-heading">
                    <div className="queue-person">
                      <span className="queue-turn">{b.turn}</span>
                      <div>
                        <h3>{b.name}</h3>
                        <small>
                          {b.type === "followup" ? "متابعة" : "كشف جديد"}
                        </small>
                      </div>
                    </div>
                    <Badge booking={b} />
                  </div>
                  <VisitActions booking={b} props={props} />
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </Frame>
  );
}
