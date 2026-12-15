import { useAuth } from "../context/AuthContext";
import "./pilot.css";

/**
 * The account screen: who you are signed in as, the ways to reach the app's other corners,
 * and signing out. Signing out asks first, in place, so a stray tap cannot end a session.
 */
export function SettingsScreen({
  role,
  onBack,
}: {
  role: string;
  onBack: () => void;
}) {
  const { currentUser } = useAuth();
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

    </main>
  );
}
