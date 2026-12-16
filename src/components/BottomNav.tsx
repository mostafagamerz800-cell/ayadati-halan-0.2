import { useState } from "react";
import { Home, User, Settings, Menu, X, CalendarDays, MessageCircle, Star, Stethoscope, Megaphone, ClipboardList, LogOut, Mic } from "lucide-react";
import "./pilot.css";

type Item = { href: string; label: string; icon: React.ReactNode };

/**
 * The app's navigation: a translucent pill in the brand's own colours with the three places
 * people go constantly, and a three-line menu on the side for everything else.
 */
export function BottomNav({ role, route, onSignOut }: { role: string; route: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const staff = role === "doctor" || role === "receptionist";

  const main: Item[] = staff
    ? [
        { href: "#/doctor", label: "الطابور", icon: <Stethoscope size={18} /> },
        { href: "#/dashboard", label: "لوحة", icon: <ClipboardList size={18} /> },
        { href: "#/settings", label: "الإعدادات", icon: <Settings size={18} /> },
      ]
    : [
        { href: "#/directory", label: "الرئيسية", icon: <Home size={18} /> },
        { href: "#/portals", label: "الصفحة الشخصية", icon: <User size={18} /> },
        { href: "#/settings", label: "الإعدادات", icon: <Settings size={18} /> },
      ];

  const more: Item[] = staff
    ? [
        { href: "#/messages", label: "الرسائل", icon: <MessageCircle size={18} /> },
        { href: "#/notices", label: "الإعلانات", icon: <Megaphone size={18} /> },
        { href: "#/clinic/profile", label: "بيانات العيادة", icon: <Settings size={18} /> },
        // السكرايب is the doctor's own tool, so it is not in the receptionist's menu.
        ...(role === "doctor" ? [{ href: "#/clinic/scribe", label: "السكرايب", icon: <Mic size={18} /> }] : []),
      ]
    : [
        { href: "#/directory", label: "احجز مع دكتور", icon: <CalendarDays size={18} /> },
        { href: "#/messages", label: "الرسائل", icon: <MessageCircle size={18} /> },
        { href: "#/feedback", label: "رأيك", icon: <Star size={18} /> },
      ];

  const isOn = (href: string) => route.startsWith(href);

  return (
    <>
      <button
        className="app-menu-button"
        type="button"
        id="app-menu-button"
        aria-label="القايمة"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu size={20} />
      </button>

      <nav className="app-pill" dir="rtl" aria-label="التنقل">
        {main.map((item) => (
          <a key={item.href} href={item.href} className={isOn(item.href) ? "is-on" : ""}>
            {item.icon}
            <span>{item.label}</span>
          </a>
        ))}
      </nav>

      {open && (
        <div className="app-sheet" id="app-sheet" role="dialog" aria-label="باقي الصفحات">
          <button className="app-sheet-backdrop" type="button" aria-label="اقفل" onClick={() => setOpen(false)} />
          <div className="app-sheet-panel">
            <div className="app-sheet-head">
              <strong>باقي الصفحات</strong>
              <button className="app-sheet-close" type="button" id="app-sheet-close" aria-label="اقفل" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {more.map((item) => (
              <a key={item.href} href={item.href} className="app-sheet-link" onClick={() => setOpen(false)}>
                {item.icon}
                <span>{item.label}</span>
              </a>
            ))}
            <button
              className="app-sheet-link app-sheet-signout"
              type="button"
              id="menu-signout"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
            >
              <LogOut size={18} />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
