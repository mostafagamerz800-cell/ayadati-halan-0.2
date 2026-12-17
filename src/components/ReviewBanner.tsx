import { useEffect, useState } from "react";
import { loadClinicProfile } from "../lib/pilotBackend";
import "./pilot.css";

/**
 * A clinic that signed up and is waiting on verification is not in the directory. Its owner is
 * told why here, in the same brand treatment as the rest, instead of wondering what broke.
 */
export function ReviewBanner({ clinicId, role }: { clinicId: string; role: string }) {
  const [state, setState] = useState<{ verified: boolean; status: string } | null>(null);
  const staff = role === "doctor" || role === "receptionist";

  useEffect(() => {
    if (!staff || !clinicId) return;
    let live = true;
    void loadClinicProfile(clinicId)
      .then((profile) => {
        if (!live || !profile) return;
        setState({ verified: true, status: profile.status });
      })
      // The banner is a courtesy. If the clinic cannot be read (a session that ended while the
      // read was in flight, say) it stays away instead of leaving an unhandled failure behind.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [clinicId, staff]);

  // The gate is the owner's confirmed email and the clinic being active: that is exactly what
  // keeps a clinic out of the public directory.
  // Verification no longer gates the listing: the only banner left is a suspended clinic.
  if (!state || state.status === "active") return null;

  const reason =
    state.status !== "active"
      ? "العيادة موقوفة، فمش ظاهرة للمرضى."
      : "العيادة لسه تحت المراجعة، ومش ظاهرة للمرضى لحد ما تتوثق.";

  return (
    <aside className="review-banner" id="review-banner" role="status" dir="rtl">
      <span className="review-banner-dot" aria-hidden="true" />
      <div>
        <strong>{reason}</strong>
        <p>
          {state.verified
            ? "كل بياناتك محفوظة وشغالة، والحجوزات اللي عندك مش بتتأثر. البطاقة العامة بس هي اللي مستنية."
            : "أكد الإيميل بتاعك من بيانات العيادة، والبطاقة هتظهر للمرضى على طول."}
        </p>
      </div>
      {!state.verified && (
        <a className="review-banner-link" href="#/clinic/profile">
          بيانات العيادة
        </a>
      )}
    </aside>
  );
}
