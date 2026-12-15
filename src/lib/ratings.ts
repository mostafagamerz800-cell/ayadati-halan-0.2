import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { pushNotice } from "./feed";

export type Rating = { bookingId: string; clinicId: string; doctorId: string; stars: number; note: string; at: number };

const ratingsPath = (clinicId: string) => `clinics/${clinicId}/ratings`;

/** One rating per visit: the booking id is the document id, so a second write is the same one. */
export async function rateVisit(clinicId: string, bookingId: string, doctorId: string, stars: number, note = ""): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    throw Error("مفيش اتصال بالإنترنت. التقييم مش محفوظ، جرّب تاني لما الاتصال يرجع.");
  await setDoc(doc(db, `${ratingsPath(clinicId)}/${bookingId}`), {
    bookingId,
    clinicId,
    doctorId,
    stars: Math.round(stars),
    note: note.trim().slice(0, 300),
    at: Date.now(),
  });
  pushNotice("rating", "تم حفظ تقييمك", `قيّمت الزيارة ${Math.round(stars)} من 5.`);
}

export async function myRating(clinicId: string, bookingId: string): Promise<Rating | null> {
  try {
    const snap = await getDoc(doc(db, `${ratingsPath(clinicId)}/${bookingId}`));
    return snap.exists() ? (snap.data() as Rating) : null;
  } catch {
    return null;
  }
}

/** A clinic's average, live, so a card shows the number the patients actually gave. */
export function watchClinicRating(clinicId: string, onRow: (row: { average: number; count: number }) => void): () => void {
  return onSnapshot(
    query(collection(db, ratingsPath(clinicId)), limit(200)),
    (snap) => {
      const rows = snap.docs.map((d) => d.data() as Rating);
      const count = rows.length;
      const average = count ? rows.reduce((sum, row) => sum + row.stars, 0) / count : 0;
      onRow({ average, count });
    },
    () => onRow({ average: 0, count: 0 }),
  );
}

/** Every clinic's average in one pass, for the directory cards. */
export async function clinicRatingAverages(clinicIds: string[]): Promise<Record<string, { average: number; count: number }>> {
  const out: Record<string, { average: number; count: number }> = {};
  await Promise.all(
    [...new Set(clinicIds)].map(async (clinicId) => {
      try {
        const snap = await getDocs(query(collection(db, ratingsPath(clinicId)), limit(200)));
        const rows = snap.docs.map((d) => d.data() as Rating);
        out[clinicId] = { average: rows.length ? rows.reduce((sum, row) => sum + row.stars, 0) / rows.length : 0, count: rows.length };
      } catch {
        out[clinicId] = { average: 0, count: 0 };
      }
    }),
  );
  return out;
}
