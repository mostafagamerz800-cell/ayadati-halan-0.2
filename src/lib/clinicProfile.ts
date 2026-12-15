// The clinic profile fields that several screens share: the specialty list, the Google Maps
// link check, the address cap, and the fact sheet the assistant reads.

export type Language2 = "ar" | "en";

export const ADDRESS_MAX = 200;
export const SPECIALTY_CUSTOM_MAX = 100;

/** Egyptian practice, the way clinics actually label themselves, Arabic first. */
export const SPECIALTIES: { id: string; ar: string; en: string }[] = [
  { id: "general-practice", ar: "طب عام", en: "General practice" },
  { id: "family-medicine", ar: "طب الأسرة", en: "Family medicine" },
  { id: "internal-medicine", ar: "باطنة", en: "Internal medicine" },
  { id: "pediatrics", ar: "أطفال", en: "Pediatrics" },
  { id: "cardiology", ar: "قلب", en: "Cardiology" },
  { id: "dermatology", ar: "جلدية", en: "Dermatology" },
  { id: "orthopedics", ar: "عظام", en: "Orthopedics" },
  { id: "obstetrics-gynecology", ar: "نساء وتوليد", en: "Obstetrics and gynaecology" },
  { id: "ophthalmology", ar: "عيون", en: "Ophthalmology" },
  { id: "ent", ar: "أنف وأذن وحنجرة", en: "Ear, nose and throat" },
  { id: "dentistry", ar: "أسنان", en: "Dentistry" },
  { id: "neurology", ar: "مخ وأعصاب", en: "Neurology" },
  { id: "psychiatry", ar: "طب نفسي", en: "Psychiatry" },
  { id: "urology", ar: "مسالك بولية", en: "Urology" },
  { id: "nephrology", ar: "كلى", en: "Nephrology" },
  { id: "gastroenterology", ar: "جهاز هضمي وكبد", en: "Gastroenterology and hepatology" },
  { id: "endocrinology", ar: "غدد صماء وسكر", en: "Endocrinology and diabetes" },
  { id: "chest", ar: "صدر", en: "Chest and respiratory" },
  { id: "rheumatology", ar: "روماتيزم", en: "Rheumatology" },
  { id: "vascular-surgery", ar: "أوعية دموية", en: "Vascular surgery" },
  { id: "general-surgery", ar: "جراحة عامة", en: "General surgery" },
  { id: "neurosurgery", ar: "جراحة مخ وأعصاب", en: "Neurosurgery" },
  { id: "plastic-surgery", ar: "تجميل", en: "Plastic surgery" },
  { id: "oncology", ar: "أورام", en: "Oncology" },
  { id: "hematology", ar: "دم", en: "Hematology" },
  { id: "allergy-immunology", ar: "حساسية ومناعة", en: "Allergy and immunology" },
  { id: "physical-therapy", ar: "علاج طبيعي", en: "Physiotherapy" },
  { id: "speech-therapy", ar: "تخاطب", en: "Speech therapy" },
  { id: "nutrition", ar: "تغذية", en: "Nutrition" },
  { id: "andrology", ar: "ذكورة", en: "Andrology" },
  { id: "geriatrics", ar: "مسنين", en: "Geriatrics" },
  { id: "pain-management", ar: "علاج الألم", en: "Pain management" },
  { id: "other", ar: "تخصص آخر", en: "Other specialty" },
];

export const OTHER_SPECIALTY = "other";

export function specialtyById(id: string) {
  return SPECIALTIES.find((s) => s.id === id) || null;
}

/** What to show for a clinic: the picked label, or the doctor's own words. */
export function specialtyLabel(specialtyId: string, specialtyCustom: string, lang: Language2 = "ar"): string {
  if (specialtyId === OTHER_SPECIALTY) return (specialtyCustom || "").trim();
  const found = specialtyById(specialtyId);
  return found ? (lang === "ar" ? found.ar : found.en) : (specialtyCustom || "").trim();
}

/**
 * A Google Maps link, and nothing else. https only, on a Google Maps host, with a maps path.
 * Returns the normalised URL, "" for empty input, or null when it is not a maps link.
 */
const MAPS_HOSTS = ["maps.app.goo.gl", "goo.gl", "maps.google.com", "google.com", "www.google.com", "google.com.eg", "www.google.com.eg"];

export function normalizeMapsUrl(raw: string): string | null {
  const text = (raw || "").trim();
  if (!text) return "";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (!MAPS_HOSTS.includes(host)) return null;
  const path = url.pathname;
  if (host === "maps.app.goo.gl") return path.length > 1 ? url.toString() : null;
  if (host === "goo.gl") return path.startsWith("/maps") ? url.toString() : null;
  return path.startsWith("/maps") ? url.toString() : null;
}

// A doctor types their name, not their title. Any leading title is stripped before the name is
// stored, so the "د." the site adds at display time can never stack.
const DOCTOR_TITLE = /^\s*(?:دكتور|دكتورة|د|dr|doctor)(?=[\s.]|$)\s*\.?\s*/i;

export function cleanDoctorName(raw: string): string {
  let out = (raw || "").trim();
  for (let i = 0; i < 4; i++) {
    const next = out.replace(DOCTOR_TITLE, "").trim();
    if (next === out) break;
    out = next;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** What people see: the prefix is added here and nowhere else. */
export function doctorDisplayName(name: string, lang: Language2 = "ar"): string {
  const clean = cleanDoctorName(name);
  if (!clean) return "";
  return lang === "ar" ? `د. ${clean}` : `Dr. ${clean}`;
}

export type ClinicProfileInput = {
  name: string;
  doctorName: string;
  phone: string;
  address: string;
  mapsUrl: string;
  specialtyId: string;
  specialtyCustom: string;
  slotMinutes?: number;
  openFrom?: string;
  openTo?: string;
  /** Weekdays the clinic is closed, 0 = Sunday. Everything else is an open day. */
  closedDays?: number[];
  /** Governorate code the clinic sits in, from Egypt's divisions. */
  governorate?: string;
  /** Markaz/qism code inside that governorate. */
  center?: string;
  /** What one consultation costs, in whole piastres. */
  pricePiastres?: number;
};

/** The one-line reason a profile cannot be saved, in Arabic, or "" when it is fine. */
export function clinicProfileError(input: ClinicProfileInput): string {
  if (!input.name.trim()) return "اكتب اسم العيادة.";
  if (!cleanDoctorName(input.doctorName)) return "اكتب اسم الدكتور.";
  if (!input.specialtyId) return "اختار التخصص من القايمة.";
  if (input.specialtyId === OTHER_SPECIALTY && !input.specialtyCustom.trim())
    return "اكتب التخصص بتاعك في الخانة.";
  if (input.specialtyCustom.trim().length > SPECIALTY_CUSTOM_MAX) return "التخصص أطول من اللازم.";
  if (!input.address.trim()) return "اكتب عنوان العيادة.";
  if (input.address.trim().length > ADDRESS_MAX) return "العنوان أطول من اللازم.";
  if (!input.mapsUrl.trim()) return "حط لينك العيادة على خرائط جوجل.";
  if (normalizeMapsUrl(input.mapsUrl) === null) return "لينك الخرائط لازم يكون لينك خرائط جوجل بيبدأ بـ https.";
  if (input.slotMinutes !== undefined && ![5, 10, 15, 20].includes(input.slotMinutes))
    return "مدة الكشف لازم تكون 5 أو 10 أو 15 أو 20 دقيقة.";
  if (input.openFrom && input.openTo && input.openFrom >= input.openTo)
    return "ميعاد القفل لازم يكون بعد ميعاد الفتح.";
  if (input.closedDays && input.closedDays.length >= 7)
    return "العيادة لازم تفتح يوم واحد على الأقل في الأسبوع.";
  return "";
}

/**
 * The clinic fact sheet: the block of plain text an assistant can be given so it answers with
 * the clinic's real details instead of inventing them. The address and the map link are both
 * here for that reason.
 */
export function clinicFactSheet(input: ClinicProfileInput, lang: Language2 = "ar"): string {
  const lines: string[] = [];
  const push = (label: string, value: string) => {
    if (value && value.trim()) lines.push(`${label}: ${value.trim()}`);
  };
  push(lang === "ar" ? "العيادة" : "Clinic", input.name);
  push(lang === "ar" ? "الدكتور" : "Doctor", doctorDisplayName(input.doctorName, lang));
  push(lang === "ar" ? "التخصص" : "Specialty", specialtyLabel(input.specialtyId, input.specialtyCustom, lang));
  push(lang === "ar" ? "العنوان" : "Address", input.address);
  const maps = normalizeMapsUrl(input.mapsUrl);
  push(lang === "ar" ? "الخريطة" : "Map", maps || "");
  push(lang === "ar" ? "الموبايل" : "Mobile", input.phone);
  if (input.openFrom && input.openTo) {
    const slot = input.slotMinutes ? (lang === "ar" ? ` (مدة الكشف ${input.slotMinutes} دقيقة)` : ` (${input.slotMinutes} min per visit)`) : "";
    push(lang === "ar" ? "المواعيد" : "Hours", `${input.openFrom} - ${input.openTo}${slot}`);
  }
  return lines.join("\n");
}
