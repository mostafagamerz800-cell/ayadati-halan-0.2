import { normalizeEgyptianMobile } from "../lib/egyptianMobile";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen";
import { createClinic, myClinicRequest } from "../lib/pilotBackend";
import { EGYPT_GOVERNORATES, governorateOf } from "../lib/egyptLocations";
import {
  ADDRESS_MAX,
  SPECIALTIES,
  OTHER_SPECIALTY,
  SPECIALTY_CUSTOM_MAX,
  clinicProfileError,
  doctorDisplayName,
  normalizeMapsUrl,
} from "../lib/clinicProfile";
import "./clinic-polish.css";
import "./pilot.css";

type Props = {
  signedIn: boolean;
  onChangePortal: () => void;
  onLogout: () => void;
  onPortals: () => void;
};

/** Clinic setup creates an active workspace and assigns its owner as doctor. */
export function ClinicRequestScreen({ signedIn, onChangePortal, onLogout, onPortals }: Props) {
  const [phase, setPhase] = useState<"checking" | "form" | "pending">(signedIn ? "checking" : "form");
  const [clinicName, setClinicName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [specialtyCustom, setSpecialtyCustom] = useState("");
  const [address, setAddress] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [center, setCenter] = useState("");
  const [priceEgp, setPriceEgp] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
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
    if (!clinicName.trim()) {
      setError("اكتب اسم العيادة.");
      return;
    }
    if (!doctorName.trim()) {
      setError("اكتب اسم الدكتور.");
      return;
    }
    const mobile = normalizeEgyptianMobile(phone);
    if (!mobile) {
      setError("اكتب رقم موبايل مصري من ١١ رقم يبدأ بـ 010 أو 011 أو 012 أو 015، أو اكتبه بصيغة +20 أو 0020.");
      return;
    }
    if (!governorate || !center) {
      setError("اختار المحافظة والمركز اللي العيادة فيهم.");
      return;
    }
    const profileError = clinicProfileError({
      name: clinicName,
      doctorName,
      phone: mobile,
      address,
      mapsUrl,
      specialtyId,
      specialtyCustom,
    });
    if (profileError) {
      setError(profileError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createClinic({
        name: clinicName,
        doctorName,
        phone: mobile,
        address,
        mapsUrl,
        specialtyId,
        specialtyCustom,
        governorate,
        center,
        pricePiastres: Number(priceEgp || "0") * 100,
      });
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
            بعد التسجيل تقدر تفتح بوابة الدكتور على طول، من غير انتظار موافقة.
          </p>
          <form className="auth-form clinic-request-form" onSubmit={submit} noValidate>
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
                placeholder="أحمد سامي"
              />
            </div>
            <p className="auth-hint">
              الاسم بس من غير لقب. الموقع بيضيف «د.» لوحده، وهيتعرض كـ «
              {doctorDisplayName(doctorName) || "د. أحمد سامي"}».
            </p>
            <label htmlFor="clinic-specialty">التخصص</label>
            <div className="auth-input-wrap">
              <select
                id="clinic-specialty"
                required
                value={specialtyId}
                onChange={(event) => setSpecialtyId(event.target.value)}
              >
                <option value="">اختار التخصص</option>
                {SPECIALTIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.ar}
                  </option>
                ))}
              </select>
            </div>
            {specialtyId === OTHER_SPECIALTY && (
              <>
                <label htmlFor="clinic-specialty-custom">اكتب تخصصك</label>
                <div className="auth-input-wrap">
                  <input
                    id="clinic-specialty-custom"
                    required
                    maxLength={SPECIALTY_CUSTOM_MAX}
                    value={specialtyCustom}
                    onChange={(event) => setSpecialtyCustom(event.target.value)}
                    placeholder="مثال: طب رياضي"
                  />
                </div>
              </>
            )}
            <label htmlFor="clinic-price">سعر الكشف (جنيه)</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-price"
                inputMode="numeric"
                value={priceEgp}
                onChange={(event) => setPriceEgp(event.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
                placeholder="مثال: 150"
              />
            </div>
            <label htmlFor="clinic-governorate">المحافظة</label>
            <div className="auth-input-wrap">
              <select
                id="clinic-governorate"
                name="governorate"
                value={governorate}
                onChange={(event) => { setGovernorate(event.target.value); setCenter(""); }}
              >
                <option value="">اختار المحافظة</option>
                {EGYPT_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <label htmlFor="clinic-center">المركز</label>
            <div className="auth-input-wrap">
              <select
                id="clinic-center"
                name="center"
                value={center}
                onChange={(event) => setCenter(event.target.value)}
                disabled={!governorate}
              >
                <option value="">{governorate ? "اختار المركز" : "اختار المحافظة الأول"}</option>
                {(governorateOf(governorate)?.centers || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <label htmlFor="clinic-address">عنوان العيادة</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-address"
                required
                maxLength={ADDRESS_MAX}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="مثال: ١٢ شارع التحرير، الدقي، الجيزة"
              />
            </div>
            <label htmlFor="clinic-maps">لينك العيادة على خرائط جوجل</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-maps"
                required
                dir="ltr"
                inputMode="url"
                value={mapsUrl}
                onChange={(event) => setMapsUrl(event.target.value)}
                onBlur={() => {
                  const clean = normalizeMapsUrl(mapsUrl);
                  if (clean) setMapsUrl(clean);
                }}
                placeholder="https://maps.app.goo.gl/..."
              />
            </div>
            <p className="auth-hint">افتح المكان على خرائط جوجل، اضغط مشاركة، والصق اللينك هنا.</p>
            <label htmlFor="clinic-phone">رقم الموبايل</label>
            <div className="auth-input-wrap">
              <input
                id="clinic-phone"
                type="tel"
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
