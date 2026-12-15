import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import "./pilot.css";

/**
 * The account screen: who you are signed in as, the ways to reach the app's other corners,
 * and signing out. Signing out asks first, in place, so a stray tap cannot end a session.
 */
export function SettingsScreen({
  role,
  onBack,
  onSignOut,
}: {
  role: string;
  onBack: () => void;
  onSignOut: () => void;
}) {
  const { currentUser } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const staff = role === "doctor" || role === "receptionist";

  return (
    <main className="clinic-profile" dir="rtl" lang="ar" id="settings-screen">
      <div className="clinic-profile-head">
        <h1>الإعدادات</h1>
        <button className="portal-button" type="button" onClick={onBack}>
          رجوع
        </button>
      </div>
      <p className="clinic-profile-sub">حسابك، والوصول السريع لباقي الصفحات.</p>

      <section className="settings-block">
        <h2>الحساب</h2>
        <p className="settings-line">
          <span>مسجل بحساب</span>
          <strong dir="ltr">{currentUser?.email || "—"}</strong>
        </p>
        <p className="settings-line">
          <span>نوع الحساب</span>
          <strong>{staff ? "عيادة" : "مريض"}</strong>
        </p>
      </section>

      <section className="settings-block">
        <h2>روابط</h2>
        {staff && (
          <a className="settings-link" href="#/clinic/profile">
            بيانات العيادة
          </a>
        )}
        {staff && (
          <a className="settings-link" href="#/notices">
            الإعلانات
          </a>
        )}
        <a className="settings-link" href="#/messages">
          الرسائل
        </a>
        <a className="settings-link" href="#/feedback">
          رأيك
        </a>
      </section>

      <section className="settings-block">
        <h2>الخروج</h2>
        {confirming ? (
          <div className="settings-confirm" id="signout-confirm" role="alertdialog">
            <p>متأكد إنك عايز تخرج من الحساب؟</p>
            <div className="settings-confirm-actions">
              <button className="portal-button" type="button" id="signout-yes" onClick={onSignOut}>
                أيوه، اخرج
              </button>
              <button className="portal-button" type="button" onClick={() => setConfirming(false)}>
                لأ، خليك
              </button>
            </div>
          </div>
        ) : (
          <button className="portal-button" type="button" id="signout-ask" onClick={() => setConfirming(true)}>
            تسجيل الخروج
          </button>
        )}
      </section>
    </main>
  );
}
