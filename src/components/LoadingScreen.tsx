import "./pilot.css";

/**
 * What the app shows while it is still finding out who is signed in. A calm mark that breathes,
 * not a spinner over a blank page, so a slow connection does not look like a broken app.
 */
export function LoadingScreen({ label = "بنجهّز حسابك..." }: { label?: string }) {
  return (
    <main className="portal-session-status loading-screen" dir="rtl" lang="ar" id="loading-screen">
      <div className="loading-mark" aria-hidden="true">
        <span className="loading-ring" />
        <span className="loading-dot" />
        <span className="loading-dot" />
        <span className="loading-dot" />
      </div>
      <p role="status">{label}</p>
      <div className="loading-cards" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </main>
  );
}
