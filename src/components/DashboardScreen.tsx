import { useEffect, useState } from "react";
import { pilotBookings, pilotClinicName, visitEvents } from "../lib/pilotBackend";
import type { MvpBooking } from "../lib/devSync";
import { feeStateFor, type VisitEvent } from "../lib/commission";
import "./pilot.css";

type Row = {
  booking: MvpBooking;
  state: "booked" | "arrived" | "examined" | "no-show";
  price: number;
  cash: number;
  owed: number;
};

const money = (piastres: number) => `${Math.round(piastres / 100)} ج.م`;
const when = (ms?: number) =>
  ms ? new Date(ms).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

/**
 * The clinic's numbers: who is coming, what each visit costs, what has been collected in cash
 * and what is still owed. Every figure comes from the visit's own recorded price and its
 * append-only events, so changing the price later never rewrites an earlier visit.
 */
export function DashboardScreen({ clinicId, onBack }: { clinicId: string; onBack: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const bookings = pilotBookings().slice(0, 80);
      const built = await Promise.all(
        bookings.map(async (booking) => {
          const events = await visitEvents(clinicId, booking.id);
          const has = (t: string) => events.some((e) => e.type === t);
          const state: Row["state"] = has("no_show")
            ? "no-show"
            : has("examined")
              ? "examined"
              : has("arrived")
                ? "arrived"
                : "booked";
          const price = Number((booking as unknown as { pricePiastres?: number }).pricePiastres || 0);
          const cash = events.filter((e) => e.type === "paid").reduce((sum, e) => sum + Number(e.amountPiastres || 0), 0);
          const fee = feeStateFor({ status: booking.status, slotAt: booking.slotAt }, events as VisitEvent[], Date.now());
          const owed = fee === "due" ? Math.max(0, price - cash) : 0;
          return { booking, state, price, cash, owed };
        }),
      );
      if (live) setRows(built);
    };
    void load();
    const timer = window.setInterval(() => void load(), 20000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [clinicId]);

  const totals = (rows || []).reduce(
    (acc, row) => ({
      visits: acc.visits + 1,
      cash: acc.cash + row.cash,
      owed: acc.owed + row.owed,
      noShow: acc.noShow + (row.state === "no-show" ? 1 : 0),
    }),
    { visits: 0, cash: 0, owed: 0, noShow: 0 },
  );

  return (
    <main className="clinic-profile" dir="rtl" lang="ar" id="dashboard-screen">
      <div className="clinic-profile-head">
        <h1>لوحة العيادة</h1>
        <button className="portal-button" type="button" onClick={onBack}>
          رجوع
        </button>
      </div>
      <p className="clinic-profile-sub">{pilotClinicName() || "عيادتك"} · الحجوزات وحساب الكشف</p>

      <section className="dash-totals">
        <div>
          <span>حجوزات</span>
          <strong id="dash-visits">{totals.visits}</strong>
        </div>
        <div>
          <span>محصّل نقدي</span>
          <strong id="dash-cash">{money(totals.cash)}</strong>
        </div>
        <div>
          <span>مستحق</span>
          <strong id="dash-owed">{money(totals.owed)}</strong>
        </div>
        <div>
          <span>لم يحضر</span>
          <strong id="dash-noshow">{totals.noShow}</strong>
        </div>
      </section>

      {rows === null && <p role="status">بنجمع أرقام العيادة...</p>}
      {rows !== null && rows.length === 0 && <p className="directory-empty">مفيش حجوزات لسه.</p>}
      {rows !== null && rows.length > 0 && (
        <ul className="dash-list">
          {rows.map((row) => (
            <li key={row.booking.id} className="dash-row">
              <div className="dash-row-head">
                <strong>{row.booking.name || "مريض"}</strong>
                <span className={"dash-state is-" + row.state}>
                  {row.state === "no-show"
                    ? "لم يحضر"
                    : row.state === "examined"
                      ? "تم الكشف"
                      : row.state === "arrived"
                        ? "وصل"
                        : "محجوز"}
                </span>
              </div>
              <p className="dash-row-meta">
                {when(row.booking.slotAt)} · دور {row.booking.turn ?? "—"} · الكشف {money(row.price)}
              </p>
              <p className="dash-row-meta">
                محصّل {money(row.cash)} · مستحق {money(row.owed)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
