import { normalizeEgyptianMobile } from "../lib/egyptianMobile";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen";
import { createClinic, myClinicRequest } from "../lib/pilotBackend";
import "./clinic-polish.css";
import "./pilot.css";

type Props = {
  signedIn: boolean;
  onChangePortal: () => void;
  onLogout: () => void;
  onPortals: () => void;
};

/**
 * Doctor self-signup. The account signs in normally, then asks for a clinic.
 * The write is a pending clinic record owned by the caller; the admin approves it
 * from the console (membership + users pointer + status active). Until then the
 * clinic accepts no bookings and the account has no staff role.
 */
export function ClinicRequestScreen({ signedIn, onChangePortal, onLogout, onPortals }: Props) {
  const [phase, setPhase] = useState<"checking" | "form" | "pending">(signedIn ? "checking" : "form");
  const [clinicName, setClinicName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    if (!signedIn) {
      setPhase("form");
      return;
    }
    setPhase("checking");
    void myClinicRequest().then((request) => {
      if (!live) return;
      setPhase(request?.status === "pending" ? "pending" : "form");
    });
    return () => {
      live = false;
    };
  }, [signedIn]);

  if (!signedIn) return <AuthScreen portal="patient" onChangePortal={onChangePortal} />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const mobile = normalizeEgyptianMobile(phone);
    if (!mobile) {
      setError("الطلب ما اتبعتش. راجع البيانات وحاول تاني.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createClinic({ name: clinicName, doctorName, phone: mobile });
      // No approval step: the clinic is live, this account is its doctor, so reload into
      // the doctor portal with the new clinic resolved.
      window.location.hash = "#/doctor";
      window.location.reload();
    } catch {
      setError("الطلب ما اتبعتش. راجع البيانات وحاول تاني.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="portal-session-status clinic-request" dir="rtl" lang="ar">
      {phase === "checking" && <p role="status">جاري التحقق من طلب عيادتك...</p>}
      {phase === "pending" && (
        <>
          <h1>طلب عيادتك تحت المراجعة</h1>
          <p>
            استلمنا الطلب. الأدمن هو اللي بيفعّل العيادة وبيضيف حسابك كدكتور. بعد التفعيل بس
            هتفتح بوابة الدكتور، وهتشوف حجوزات عيادتك انت لوحدها.
          </p>
          <p>قبل التفعيل مفيش بيانات مرضى ولا حجوزات بتتقبل على العيادة.</p>
          <div className="clinic-request-actions">
            <button className="portal-button" type="button" onClick={onPortals}>
              رجوع للبوابات
            </button>
            <button className="portal-button" type="button" onClick={onLogout}>
              تسجيل الخروج
            </button>
          </div>
        </>
      )}
      {phase === "form" && (
        <>
          <h1>سجّل عيادتك</h1>
          <p>
            الطلب بيتحفظ كسجل قيد المراجعة، مش عيادة شغالة. الحجز وبيانات المرضى مش هتفتح غير
            بعد موافقة الأدمن.
          </p>
          <form className="auth-form clinic-request-form" onSubmit={submit}>
            <label htmlFor="clinic-name">اسم العيادة</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-name"
                required
                maxLength={100}
                value={clinicName}
                onChange={(event) => setClinicName(event.target.value)}
                placeholder="عيادة النيل"
              />
            </div>
            <label htmlFor="clinic-doctor">اسم الدكتور</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-doctor"
                required
                maxLength={100}
                value={doctorName}
                onChange={(event) => setDoctorName(event.target.value)}
                placeholder="د. أحمد سامي"
              />
            </div>
            <label htmlFor="clinic-phone">رقم الموبايل</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-phone"
                required
                dir="ltr"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </div>
            {error && (
              <div className="auth-alert" role="alert">
                <p>{error}</p>
              </div>
            )}
            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? "جارٍ تجهيز العيادة..." : "افتح عيادتي"}
            </button>
          </form>
          <div className="clinic-request-actions">
            <button className="portal-button" type="button" onClick={onPortals}>
              رجوع للبوابات
            </button>
            <button className="portal-button" type="button" onClick={onLogout}>
              تسجيل الخروج
            </button>
          </div>
        </>
      )}
    </main>
  );
}
