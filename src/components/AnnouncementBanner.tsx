import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { loadAnnouncement, type Announcement } from "../lib/announcements";

/**
 * The strip at the top of the front page. It shows only when an admin has written something and
 * left it on, and it disappears quietly if it cannot be read.
 */
export function AnnouncementBanner() {
  const [row, setRow] = useState<Announcement | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    let live = true;
    void loadAnnouncement().then((value) => {
      if (live) setRow(value);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!row || closed) return null;
  const external = /^https?:\/\//i.test(row.linkHref);
  return (
    <aside className="home-banner" dir="rtl" id="home-banner" role="status">
      <Megaphone size={18} />
      <p>{row.text}</p>
      {row.linkLabel && row.linkHref && (
        <a
          className="home-banner-link"
          href={row.linkHref}
          target={external ? "_blank" : undefined}
          rel={external ? "noreferrer" : undefined}
        >
          {row.linkLabel}
        </a>
      )}
      <button className="home-banner-close" type="button" id="home-banner-close" aria-label="إغلاق" onClick={() => setClosed(true)}>
        ×
      </button>
    </aside>
  );
}
