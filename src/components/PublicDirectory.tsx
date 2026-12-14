import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, MapPin, Phone, Search, Stethoscope } from "lucide-react";
import { listDirectory, type DirectoryEntry } from "../lib/pilotBackend";
import { specialtyLabel } from "../lib/clinicProfile";
import type { Language } from "../lib/clinic.config";
import "./clinic-polish.css";
import "./clinic.css";
import "./directory.css";

type Props = {
  lang: Language;
  /** The clinic whose page is open, or null for the list. */
  clinicId?: string | null;
  onOpenClinic: (id: string | null) => void;
  onBackToHome: () => void;
};

const hoursOf = (entry: DirectoryEntry, ar: boolean) =>
  entry.openFrom && entry.openTo
    ? `${entry.openFrom} - ${entry.openTo}${entry.slotMinutes ? (ar ? ` · الكشف ${entry.slotMinutes} دقيقة` : ` · ${entry.slotMinutes} min per visit`) : ""}`
    : "";

/**
 * The public directory: real clinics, read from the clinic directory documents, nothing else.
 * Everything on a card is a field of the document; nothing here is demo data or marketing copy.
 */
export function PublicDirectory({ lang, clinicId, onOpenClinic, onBackToHome }: Props) {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [specialty, setSpecialty] = useState("all");
  const ar = lang === "ar";
  const Arrow = ar ? ArrowLeft : ArrowRight;

  const load = () => {
    setError("");
    setEntries(null);
    listDirectory()
      .then((rows) => setEntries(rows))
      .catch(() => {
        setEntries([]);
        setError(ar ? "تعذّر تحميل دليل العيادات. جرّب تاني." : "Could not load the directory. Try again.");
      });
  };
  useEffect(load, []);

  const open = entries?.find((entry) => entry.id === clinicId) || null;

  const specialties = useMemo(() => {
    const seen = new Map<string, string>();
    (entries || []).forEach((entry) => {
      const label = specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang);
      if (label) seen.set(label, label);
    });
    return Array.from(seen.values()).sort();
  }, [entries, lang]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (entries || []).filter((entry) => {
      const label = specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang);
      if (specialty !== "all" && label !== specialty) return false;
      if (!needle) return true;
      return [entry.name, label, entry.address].some((value) => value.toLowerCase().includes(needle));
    });
  }, [entries, query, specialty, lang]);

  if (open) {
    return (
      <div className="clinic-site" dir={ar ? "rtl" : "ltr"}>
        <main className="clinic-section">
          <div className="clinic-container directory-container">
            <button className="text-link" onClick={() => onOpenClinic(null)}>
              <Arrow size={18} />
              {ar ? "كل العيادات" : "All clinics"}
            </button>
            <article className="directory-clinic-page">
              <span className="icon-tile">
                <Stethoscope />
              </span>
              <h1>{open.name}</h1>
              <p className="directory-clinic-specialty">
                {specialtyLabel(open.specialtyId, open.specialtyCustom, lang) || (ar ? "تخصص غير مذكور" : "Specialty not given")}
              </p>
              <dl className="directory-facts">
                <div>
                  <dt>{ar ? "العنوان" : "Address"}</dt>
                  <dd>{open.address || (ar ? "مش مذكور" : "Not given")}</dd>
                </div>
                <div>
                  <dt>{ar ? "المواعيد" : "Hours"}</dt>
                  <dd>{hoursOf(open, ar) || (ar ? "مش مذكورة" : "Not given")}</dd>
                </div>
                <div>
                  <dt>{ar ? "الموبايل" : "Mobile"}</dt>
                  <dd><span className="ltr" dir="ltr">{open.phone || "—"}</span></dd>
                </div>
              </dl>
              <div className="directory-actions">
                {open.mapsUrl && (
                  <a className="clinic-button primary" href={open.mapsUrl} target="_blank" rel="noreferrer noopener">
                    <MapPin size={18} />
                    {ar ? "الموقع على الخريطة" : "Open in Maps"}
                  </a>
                )}
                {open.phone && (
                  <a className="clinic-button secondary" href={`tel:${open.phone}`}>
                    <Phone size={18} />
                    {ar ? "اتصل بالعيادة" : "Call the clinic"}
                  </a>
                )}
              </div>
              <p className="directory-note">
                {ar
                  ? "الحجز أونلاين لسه شغال على عيادة التجربة بس. للعيادة دي، كلمها على الرقم اللي فوق."
                  : "Online booking still runs on the pilot clinic only. For this clinic, call the number above."}
              </p>
            </article>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="clinic-site" dir={ar ? "rtl" : "ltr"}>
      <main className="clinic-section">
        <div className="clinic-container directory-container">
          <button className="text-link" onClick={onBackToHome}>
            <Arrow size={18} />
            {ar ? "رجوع" : "Back"}
          </button>
          <div className="section-heading">
            <span className="eyebrow">{ar ? "الدليل" : "Directory"}</span>
            <h1>{ar ? "العيادات المسجّلة" : "Registered clinics"}</h1>
            <p>
              {ar
                ? "كل عيادة هنا بياناتها من ملف العيادة اللي صاحبها مسجّله."
                : "Every clinic here is listed from the profile its owner saved."}
            </p>
          </div>

          <div className="directory-controls">
            <label className="directory-filter" htmlFor="directory-search">
              <Search size={20} />
              <input
                id="directory-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={ar ? "اسم العيادة أو المنطقة" : "Clinic name or area"}
              />
            </label>
            <label className="directory-filter" htmlFor="directory-specialty">
              <span>{ar ? "التخصص" : "Specialty"}</span>
              <select id="directory-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)}>
                <option value="all">{ar ? "كل التخصصات" : "All specialties"}</option>
                {specialties.map((label) => (
                  <option value={label} key={label}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="auth-alert" role="alert">
              <p>{error}</p>
              <button className="clinic-button secondary" onClick={load}>
                {ar ? "حاول تاني" : "Try again"}
              </button>
            </div>
          )}
          {entries === null && !error && <p role="status">{ar ? "جاري تحميل العيادات..." : "Loading clinics..."}</p>}
          {entries !== null && !error && entries.length === 0 && (
            <div className="directory-empty">
              <p>
                {ar
                  ? "مفيش عيادات منشورة لحد دلوقتي. العيادة بتظهر هنا بعد ما صاحبها يحفظ بياناتها ويأكد الإيميل."
                  : "No clinics are listed yet. A clinic appears here once its owner saves the profile and confirms the email."}
              </p>
            </div>
          )}
          {entries !== null && visible.length === 0 && entries.length > 0 && (
            <div className="directory-empty">
              <p>{ar ? "مفيش نتائج مطابقة." : "No matches."}</p>
            </div>
          )}
          <div className="clinic-grid services-grid">
            {visible.map((entry) => (
              <article className="clinic-card" key={entry.id}>
                <span className="icon-tile" style={{ marginBlockStart: 4 }}>
                  <Stethoscope />
                </span>
                <h2 style={{ fontSize: "1.2rem" }}>{entry.name}</h2>
                <p>{specialtyLabel(entry.specialtyId, entry.specialtyCustom, lang) || "—"}</p>
                {entry.address && <p className="field-hint">{entry.address}</p>}
                {hoursOf(entry, ar) && <p className="field-hint">{hoursOf(entry, ar)}</p>}
                {entry.mapsUrl && (
                  <a className="text-link" href={entry.mapsUrl} target="_blank" rel="noreferrer noopener">
                    {ar ? "الموقع على الخريطة" : "Location in Maps"}
                  </a>
                )}
                <div className="card-actions">
                  <button className="clinic-button primary" onClick={() => onOpenClinic(entry.id)}>
                    {ar ? "صفحة العيادة" : "Clinic page"}
                    <Arrow size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
