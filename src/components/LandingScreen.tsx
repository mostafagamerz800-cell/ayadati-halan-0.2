import { Stethoscope, CalendarCheck, MessageCircle } from "lucide-react";
import logo from "../assets/brand/logo-full-720.png";
import "./pilot.css";

/**
 * The page a visitor sees before signing in: what the app is, and the two things a visitor can
 * do here. Everything sits inside the page frame, nothing floats above it.
 */
export function LandingScreen({ onBook, onRegister, onSignIn }: { onBook: () => void; onRegister: () => void; onSignIn: () => void }) {
  return (
    <main className="landing" dir="rtl" lang="ar" id="landing-screen">
      <header className="landing-hero">
        <img className="landing-logo" src={logo} alt="عيادتي حالًا — Ayadati Halan" />
        <h1>احجز مع الدكتور، واعرف دورك.</h1>
        <p>
          دكاترة العيادات المسجّلة، مواعيد حقيقية بتتحفظ في نفس اللحظة، ورقم دورك بيوصلك على طول من غير
          ما تستنى حد يأكد.
        </p>
        <div className="landing-actions">
          <button className="clinic-button primary" type="button" id="landing-book" onClick={onBook}>
            احجز مع دكتور
          </button>
          <button className="clinic-button secondary" type="button" id="landing-register" onClick={onRegister}>
            سجّل عيادتك
          </button>
        </div>
        <button className="text-link landing-signin" type="button" id="landing-signin" onClick={onSignIn}>
          عندك حساب؟ ادخل من هنا
        </button>
      </header>

      <section className="landing-steps">
        <article>
          <CalendarCheck size={22} />
          <h2>اختار الميعاد</h2>
          <p>المواعيد المتاحة بتيجي من مواعيد العيادة نفسها، والميعاد اللي تختاره بيتقفل باسمك.</p>
        </article>
        <article>
          <Stethoscope size={22} />
          <h2>روح في معادك</h2>
          <p>الحجز مؤكد من أول لحظة، ورقم دورك ظاهر في بوابة المريض.</p>
        </article>
        <article>
          <MessageCircle size={22} />
          <h2>كلّم العيادة</h2>
          <p>أي سؤال قبل أو بعد الكشف، من المحادثة اللي بينك وبين العيادة.</p>
        </article>
      </section>

      <p className="landing-note">
        نسخة تجربة: الحجز والميعاد بيتحفظوا فعليًا، ومفيش تقارير أو ملاحظات طبية.
      </p>
    </main>
  );
}
