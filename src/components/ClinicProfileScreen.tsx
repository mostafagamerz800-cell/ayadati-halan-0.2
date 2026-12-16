import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { auth } from "../lib/firebase";
import {
  ADDRESS_MAX,
  OTHER_SPECIALTY,
  SPECIALTIES,
  SPECIALTY_CUSTOM_MAX,
  clinicFactSheet,
  clinicProfileError,
  doctorDisplayName,
  normalizeMapsUrl,
  specialtyLabel,
} from "../lib/clinicProfile";
import { EGYPT_GOVERNORATES } from "../lib/egyptLocations";
import { loadClinicProfile, pilotClinicId, pilotSubscribe, saveClinicProfile, type LoadedClinicProfile } from "../lib/pilotBackend";
import { clinicBookingPatients, priceBroadcastSent, sendPriceBroadcast } from "../lib/threads";
import "./pilot.css";

/**
 * The owner's edit screen for the clinic profile: the same facts the signup form asks for,
 * editable afterwards, saved to the clinic document and the public listing in one write.
 * The fact sheet at the bottom is the text the assistant is given, so the owner can see
 * exactly what it knows.
 */
export function ClinicProfileScreen({ onBack }: { onBack: () => void }) {
  const [profile, setProfile] = useState<LoadedClinicProfile | null>(null);
  const [name, setName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [specialtyCustom, setSpecialtyCustom] = useState("");
  const [address, setAddress] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [priceEgp, setPriceEgp] = useState("");
  const [openFrom, setOpenFrom] = useState("09:00");
  const [openTo, setOpenTo] = useState("17:00");
  const [slotMinutes, setSlotMinutes] = useState("20");
  const [closedDays, setClosedDays] = useState<number[]>([]);
  const [governorate, setGovernorate] = useState("");
  const [center, setCenter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saved, setSaved] = useState("");
  const [mailState, setMailState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [notice, setNotice] = useState<{
    pricePiastres: number;
    recipients: { uid: string; name: string; bookingId: string }[];
    body: string;
    state: "idle" | "sending" | "sent" | "failed";
    message: string;
  } | null>(null);
  const { resendVerification } = useAuth();

  useEffect(() => {
    // The clinic id is resolved when the session loads, so a direct visit to this route can
    // arrive before it is known. Wait for it instead of showing "no clinic" too early.
    let live = true;
    let filled = false;
    const attempt = async () => {
      if (filled) return;
      const id = pilotClinicId();
      if (!id) return;
      let loaded: Awaited<ReturnType<typeof loadClinicProfile>> = null;
      try {
        loaded = await loadClinicProfile(id);
      } catch {
        // Someone whose account cannot read the clinic document (a patient, say) reaches this
        // route by URL. Say so on the screen instead of leaving an unhandled failure behind.
        if (live && !filled) setLoadError("مقدرناش نحمّل بيانات العيادة من الحساب ده.");
        return;
      }
      if (!live || !loaded || filled) return;
      filled = true;
      setProfile(loaded);
      setName(loaded.name);
      setDoctorName(loaded.doctorName);
      setPhone(loaded.phone);
      setSpecialtyId(loaded.specialtyId);
      setSpecialtyCustom(loaded.specialtyCustom);
      setAddress(loaded.address);
      setMapsUrl(loaded.mapsUrl);
      setPriceEgp(String(Math.round(Number((loaded as unknown as { pricePiastres?: number }).pricePiastres || 0) / 100)));
      setOpenFrom(loaded.openFrom || "09:00");
      setOpenTo(loaded.openTo || "17:00");
      setSlotMinutes(String(loaded.slotMinutes || 20));
      setClosedDays(Array.isArray(loaded.closedDays) ? loaded.closedDays : []);
      setGovernorate(loaded.governorate || "");
      setCenter(loaded.center || "");
    };
    void attempt();
    const unsubscribe = pilotSubscribe(() => {
      void attempt();
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !profile) return;
    const input = {
      name, doctorName, phone, address, mapsUrl, specialtyId, specialtyCustom,
      pricePiastres: Number(priceEgp || "0") * 100,
      openFrom, openTo, slotMinutes: Number(slotMinutes), closedDays, governorate, center,
    };
    const problem = clinicProfileError(input);
    if (problem) {
      setError(problem);
      setSaved("");
      return;
    }
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const result = await saveClinicProfile({ ...input, id: profile.id });
      setSaved(
        result.listed
          ? "اتحفظ، والبطاقة العامة اتحدّثت."
          : result.reason === "unverified"
            ? "اتحفظ. البطاقة العامة هتظهر بعد تأكيد الإيميل."
            : result.reason === "inactive"
              ? "اتحفظ. العيادة مش مفعّلة، فالبطاقة العامة مش هتظهر."
              : "اتحفظ، بس البطاقة العامة ما اتنشرتش. السبب: " + (result.reason || "غير معروف"),
      );
      const oldPrice = Number((profile as unknown as { pricePiastres?: number }).pricePiastres || 0);
      setProfile({ ...profile, ...input, listed: result.listed });
      if (input.pricePiastres !== oldPrice) await offerPriceNotice(profile.id, input.pricePiastres);
    } catch {
      setError("التغيير ما اتحفظش. راجع البيانات وحاول تاني.");
    } finally {
      setBusy(false);
    }
  };

  // A price change is worth telling the patients who already booked: they are the ones who
  // may come in expecting the old price. Shown as an editable message, never sent silently.
  const offerPriceNotice = async (clinicId: string, pricePiastres: number) => {
    setNotice(null);
    if (!pricePiastres) return;
    try {
      if (await priceBroadcastSent(clinicId, pricePiastres)) return;
      const recipients = await clinicBookingPatients(clinicId);
      if (!recipients.length) return;
      const egp = Math.round(pricePiastres / 100);
      setNotice({
        pricePiastres,
        recipients,
        body: `سعر الكشف في ${name || "العيادة"} بقى ${egp} جنيه من أول النهاردة. الحجوزات اللي قبل كده بسعرها القديم.`,
        state: "idle",
        message: "",
      });
    } catch (e) {
      // The notice is a courtesy; a failed lookup must not make the save look broken.
      console.log("price notice lookup failed", (e as Error)?.message);
      setNotice(null);
    }
  };

  const sendNotice = async () => {
    if (!notice || notice.state === "sending" || !profile) return;
    setNotice({ ...notice, state: "sending", message: "" });
    try {
      const result = await sendPriceBroadcast(profile.id, notice.pricePiastres, notice.body, notice.recipients);
      setNotice({ ...notice, state: "sent", message: `اتبعتت لـ ${result.sent} مريض.` });
    } catch {
      setNotice({ ...notice, state: "failed", message: "الرسالة ما اتبعتتش. حاول تاني." });
    }
  };

  if (!profile && error) {
    return (
      <main className="portal-session-status" dir="rtl">
        <p role="alert">{error}</p>
        <button className="portal-button" type="button" onClick={onBack}>
          رجوع
        </button>
      </main>
    );
  }
  if (!profile) {
    return (
      <main className="portal-session-status" dir="rtl">
        <p role="status">جاري تحميل بيانات العيادة...</p>
      </main>
    );
  }

  const factSheet = clinicFactSheet({ name, doctorName, phone, address, mapsUrl, specialtyId, specialtyCustom });

  return (
    <main className="clinic-profile" dir="rtl" lang="ar">
      <div className="clinic-profile-head">
        <h1>بيانات العيادة</h1>
        <button className="portal-button" type="button" onClick={onBack}>
          رجوع
        </button>
      </div>
      <p className="clinic-profile-sub">
        البيانات دي هي اللي بتظهر للمرضى في الدليل، وهي نفس اللي بتوصل للمساعد عشان يجاوب على
        أسئلة المكان. العنوان ولينك الخريطة لازم يكونوا صح.
      </p>
      <form className="auth-form clinic-request-form" onSubmit={submit} noValidate>
        <label htmlFor="profile-name">اسم العيادة</label>
        <div className="auth-input-wrap">
          <input id="profile-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <label htmlFor="profile-doctor">اسم الدكتور</label>
        <div className="auth-input-wrap">
          <input id="profile-doctor" maxLength={100} value={doctorName} onChange={(e) => setDoctorName(e.target.value)} />
        </div>
        <p className="auth-hint">
          اكتب الاسم بس من غير لقب. هيتعرض كـ «{doctorDisplayName(doctorName) || "د. اسم الدكتور"}».
        </p>
        <label htmlFor="profile-specialty">التخصص</label>
        <div className="auth-input-wrap">
          <select id="profile-specialty" value={specialtyId} onChange={(e) => setSpecialtyId(e.target.value)}>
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
            <label htmlFor="profile-specialty-custom">اكتب تخصصك</label>
            <div className="auth-input-wrap">
              <input
                id="profile-specialty-custom"
                maxLength={SPECIALTY_CUSTOM_MAX}
                value={specialtyCustom}
                onChange={(e) => setSpecialtyCustom(e.target.value)}
              />
            </div>
          </>
        )}
        <label htmlFor="profile-price">سعر الكشف (جنيه)</label>
        <div className="auth-input-wrap">
          <input
            id="profile-price"
            inputMode="numeric"
            value={priceEgp}
            onChange={(e) => setPriceEgp(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
            placeholder="مثال: 150"
          />
        </div>
        <label htmlFor="profile-open-from">ميعاد الفتح</label>
        <div className="auth-input-wrap">
          <input id="profile-open-from" type="time" value={openFrom} onChange={(e) => setOpenFrom(e.target.value)} />
        </div>
        <label htmlFor="profile-open-to">ميعاد القفل</label>
        <div className="auth-input-wrap">
          <input id="profile-open-to" type="time" value={openTo} onChange={(e) => setOpenTo(e.target.value)} />
        </div>
        <label htmlFor="profile-slot-minutes">مدة الكشف</label>
        <div className="auth-input-wrap">
          <select id="profile-slot-minutes" value={slotMinutes} onChange={(e) => setSlotMinutes(e.target.value)}>
            {[5, 10, 15, 20].map((m) => (
              <option key={m} value={String(m)}>
                {m} دقيقة
              </option>
            ))}
          </select>
        </div>
        <p className="auth-hint">أيام العمل: علّم الأيام اللي العيادة مقفولة فيها.</p>
        <div className="clinic-week" role="group" aria-label="أيام الأسبوع">
          {["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"].map((label, day) => {
            const closed = closedDays.includes(day);
            return (
              <button
                key={label}
                type="button"
                id={"day-" + label}
                aria-pressed={closed}
                className={closed ? "clinic-day is-closed" : "clinic-day is-open"}
                onClick={() =>
                  setClosedDays((rows) => (rows.includes(day) ? rows.filter((d) => d !== day) : [...rows, day]))
                }
              >
                {label}
                <small>{closed ? "مقفول" : "شغّال"}</small>
              </button>
            );
          })}
        </div>
        <label htmlFor="profile-governorate">المحافظة</label>
        <div className="auth-input-wrap">
          <select
            id="profile-governorate"
            value={governorate}
            onChange={(e) => {
              setGovernorate(e.target.value);
              setCenter("");
            }}
          >
            <option value="">اختار المحافظة</option>
            {EGYPT_GOVERNORATES.map((gov) => (
              <option key={gov.id} value={gov.id}>
                {gov.name}
              </option>
            ))}
          </select>
        </div>
        {governorate && (
          <>
            <label htmlFor="profile-center">المركز / القسم</label>
            <div className="auth-input-wrap">
              <select id="profile-center" value={center} onChange={(e) => setCenter(e.target.value)}>
                <option value="">اختار المركز</option>
                {(EGYPT_GOVERNORATES.find((g) => g.id === governorate)?.centers || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="auth-hint">المكان ده هو اللي بيحدد ترتيب عيادتك في القايمة للمرضى القريبين.</p>
          </>
        )}
        <label htmlFor="profile-address">عنوان العيادة</label>
        <div className="auth-input-wrap">
          <input
            id="profile-address"
            maxLength={ADDRESS_MAX}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>
        <label htmlFor="profile-maps">لينك العيادة على خرائط جوجل</label>
        <div className="auth-input-wrap">
          <input
            id="profile-maps"
            dir="ltr"
            inputMode="url"
            value={mapsUrl}
            onChange={(e) => setMapsUrl(e.target.value)}
            onBlur={() => {
              const clean = normalizeMapsUrl(mapsUrl);
              if (clean) setMapsUrl(clean);
            }}
            placeholder="https://maps.app.goo.gl/..."
          />
        </div>
        <label htmlFor="profile-phone">رقم الموبايل</label>
        <div className="auth-input-wrap">
          <input id="profile-phone" type="tel" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {error && (
          <div className="auth-alert" role="alert">
            <p>{error}</p>
          </div>
        )}
        {loadError && (
          <div className="auth-alert" role="alert">
            <p>{loadError}</p>
          </div>
        )}
        {saved && (
          <p className="clinic-profile-saved" role="status">
            {saved}
          </p>
        )}
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? "جارٍ الحفظ..." : "احفظ بيانات العيادة"}
        </button>
      </form>
      {notice && (
        <section className="clinic-profile-notice" id="price-notice" dir="rtl">
          <h2>سعر الكشف اتغيّر</h2>
          <p>
            فيه {notice.recipients.length} مريض حجزوا في العيادة قبل كده. تحب تبلّغهم بالسعر الجديد؟
          </p>
          <label htmlFor="price-notice-body">نص الرسالة</label>
          <div className="auth-input-wrap">
            <textarea
              id="price-notice-body"
              rows={4}
              maxLength={2000}
              value={notice.body}
              onChange={(e) => setNotice({ ...notice, body: e.target.value })}
            />
          </div>
          {notice.message && (
            <p className="clinic-profile-saved" role="status">
              {notice.message}
            </p>
          )}
          <div className="clinic-profile-notice-actions">
            <button
              className="portal-button"
              type="button"
              id="price-notice-send"
              disabled={notice.state === "sending" || notice.state === "sent"}
              onClick={() => void sendNotice()}
            >
              {notice.state === "sent"
                ? "اتبعتت"
                : `ابعت لـ ${notice.recipients.length} مريض`}
            </button>
            <button className="portal-button" type="button" onClick={() => setNotice(null)}>
              مش دلوقتي
            </button>
          </div>
        </section>
      )}
      {profile && !profile.emailVerified && (
        <div className="auth-notice" role="status">
          <p>
            بطاقتك مش ظاهرة للمرضى لأن الإيميل لسه مش متأكد. ابعت إيميل التأكيد، واضغط اللينك اللي
            فيه، وبعدها احفظ تاني.
          </p>
          <button
            type="button"
            className="portal-button"
            disabled={mailState === "sending"}
            onClick={async () => {
              setMailState("sending");
              try {
                await resendVerification();
                setMailState("sent");
              } catch {
                setMailState("failed");
              }
            }}
          >
            {mailState === "sending" ? "جارٍ الإرسال..." : "ابعت إيميل التأكيد تاني"}
          </button>
          <button
            type="button"
            className="portal-button"
            onClick={async () => {
              try {
                await auth.currentUser?.reload();
              } catch {
                /* the next save reports the truth either way */
              }
              setProfile({ ...profile, emailVerified: !!auth.currentUser?.emailVerified });
            }}
          >
            أكدت الإيميل؟ حدّث الحالة
          </button>
          {mailState === "sent" && <p>اتبعت. راجع بريدك، وجرّب مجلد الرسائل غير المرغوبة.</p>}
          {mailState === "failed" && <p>الإرسال ما تمش. جرّب تاني بعد شوية.</p>}
        </div>
      )}
      <section className="clinic-profile-facts">
        <h2>اللي المساعد هيقوله عن العيادة</h2>
        <pre>{factSheet}</pre>
        <p className="clinic-profile-sub">
          التخصص المسجّل: {specialtyLabel(specialtyId, specialtyCustom, "ar") || "لسه مش متحدد"}
        </p>
      </section>
    </main>
  );
}
