import { useEffect, useState } from "react";
import { CalendarCheck, Stethoscope, Wallet, Star, MessageCircle, BellRing } from "lucide-react";
import { clearFeed, markAllRead, watchFeed, type FeedItem, type FeedKind } from "../lib/feed";
import "./pilot.css";

const iconFor = (kind: FeedKind) => {
  const size = 18;
  if (kind === "booking") return <CalendarCheck size={size} />;
  if (kind === "visit") return <Stethoscope size={size} />;
  if (kind === "money") return <Wallet size={size} />;
  if (kind === "rating") return <Star size={size} />;
  if (kind === "message") return <MessageCircle size={size} />;
  return <Stethoscope size={size} />;
};

const when = (ms: number) =>
  new Date(ms).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Everything the app wanted you to read, in one place, in the clinic's own colours. */
export function NotificationsScreen({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<FeedItem[]>([]);
  useEffect(() => watchFeed(setRows), []);
  useEffect(() => {
    const timer = window.setTimeout(() => markAllRead(), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className="clinic-profile notifications" dir="rtl" lang="ar" id="notifications-screen">
      <div className="clinic-profile-head">
        <h1>التنبيهات</h1>
        <button className="portal-button" type="button" onClick={onBack}>
          رجوع
        </button>
      </div>
      <p className="clinic-profile-sub">كل ما جرى في حسابك يمكنك الرجوع إليه في أي وقت.</p>

      {rows.length === 0 && (
        <div className="notify-empty">
          <BellRing size={26} />
          <p>لا توجد تنبيهات بعد. ستجد هنا أول حجز أو زيارة.</p>
        </div>
      )}

      <ul className="notify-list">
        {rows.map((row) => (
          <li key={row.id} className={"notify-item is-" + row.kind + (row.read ? "" : " is-new")}>
            <span className="notify-icon">{iconFor(row.kind)}</span>
            <div>
              <strong>{row.title}</strong>
              <p>{row.body}</p>
              <small>{when(row.at)}</small>
            </div>
          </li>
        ))}
      </ul>

      {rows.length > 0 && (
        <button className="portal-button" type="button" id="notify-clear" onClick={() => clearFeed()}>
          امسح الكل
        </button>
      )}
    </main>
  );
}
