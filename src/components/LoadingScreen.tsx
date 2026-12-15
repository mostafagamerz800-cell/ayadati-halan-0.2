import logo from "../assets/brand/logo-mark-320.png";
import "./pilot.css";

/**
 * The first screen while the app finds out who is signed in: the mark itself, breathing, so the
 * wait reads as the logo loading rather than a generic spinner.
 */
export function LoadingScreen({ label = "بنجهّز حسابك..." }: { label?: string }) {
  return (
    <main className="portal-session-status loading-screen" dir="rtl" lang="ar" id="loading-screen">
      <img className="loading-logo" src={logo} alt="" width={110} height={125} aria-hidden="true" />
      <p role="status">{label}</p>
      <div className="loading-cards" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </main>
  );
}
