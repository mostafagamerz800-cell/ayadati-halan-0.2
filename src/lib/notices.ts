import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc, limit } from "firebase/firestore";
import { auth, db } from "./firebase";

/**
 * A clinic's announcements: closed tomorrow, a new price, a holiday.
 * They live under the public directory document so a patient can see them without an
 * account, and only that clinic's own staff can write them.
 */
export type NoticeKind = "closure" | "price" | "holiday" | "general";

export type Notice = {
  id: string;
  clinicId: string;
  kind: NoticeKind;
  title: string;
  body: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
};

const noticesCol = (clinicId: string) => collection(db, `clinicDirectory/${clinicId}/notices`);

export const NOTICE_KINDS: { id: NoticeKind; ar: string; en: string }[] = [
  { id: "closure", ar: "إغلاق", en: "Closed" },
  { id: "price", ar: "سعر جديد", en: "New price" },
  { id: "holiday", ar: "إجازة", en: "Holiday" },
  { id: "general", ar: "إعلان", en: "Notice" },
];

export const noticeKindLabel = (kind: NoticeKind, ar: boolean) =>
  NOTICE_KINDS.find((entry) => entry.id === kind)?.[ar ? "ar" : "en"] || (ar ? "إعلان" : "Notice");

/** The clinic's notices, newest first. Readable by anyone, including a visitor with no account. */
export function watchNotices(clinicId: string, onRows: (notices: Notice[]) => void): () => void {
  if (!clinicId) return () => {};
  return onSnapshot(
    query(noticesCol(clinicId), orderBy("createdAt", "desc"), limit(20)),
    (snap) => onRows(snap.docs.map((d) => d.data() as Notice)),
    () => onRows([]),
  );
}

export async function createNotice(
  clinicId: string,
  input: { kind: NoticeKind; title: string; body: string; active: boolean },
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) throw Error("A notice needs a title");
  if (title.length > 120 || body.length > 600) throw Error("Too long");
  const now = Date.now();
  const ref = doc(noticesCol(clinicId));
  await setDoc(ref, {
    id: ref.id,
    clinicId,
    kind: input.kind,
    title,
    body,
    active: input.active,
    createdAt: now,
    updatedAt: now,
    createdBy: user.uid,
  });
}

export async function setNoticeActive(notice: Notice, active: boolean): Promise<void> {
  await setDoc(
    doc(db, `clinicDirectory/${notice.clinicId}/notices/${notice.id}`),
    { active, updatedAt: Date.now() },
    { merge: true },
  );
}

export async function removeNotice(notice: Notice): Promise<void> {
  await deleteDoc(doc(db, `clinicDirectory/${notice.clinicId}/notices/${notice.id}`));
}
