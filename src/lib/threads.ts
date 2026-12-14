import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "./firebase";

/**
 * The conversation between a patient and a clinic.
 *
 * One thread per patient per clinic, stored at clinics/{clinicId}/threads/{patientUid},
 * so the clinic boundary is the same membership check the bookings use. The rules make
 * clinic-to-clinic and patient-to-patient reads impossible; see firestore.rules.
 */

export type Thread = {
  patientUid: string;
  clinicId: string;
  patientName: string;
  status: "open" | "closed";
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number;
};

export type ThreadMessage = {
  id: string;
  threadId: string;
  clinicId: string;
  senderRole: "patient" | "clinic" | "assistant";
  senderUid: string;
  body: string;
  createdAt: number;
  readAt: number | null;
};

const MESSAGE_MAX = 2000;
const threadDoc = (clinicId: string, patientUid: string) => doc(db, `clinics/${clinicId}/threads/${patientUid}`);
const messagesCol = (clinicId: string, patientUid: string) =>
  collection(db, `clinics/${clinicId}/threads/${patientUid}/messages`);

export const messageTooLong = (body: string) => body.trim().length > MESSAGE_MAX;

/** The signed-in patient's own thread at one clinic, opened if it does not exist yet. */
/** The name the patient gave when booking at this clinic, if they have booked there. */
async function bookingName(clinicId: string, uid: string): Promise<string> {
  try {
    const snap = await getDocs(
      query(
        collection(db, `clinics/${clinicId}/bookings`),
        where("createdBy", "==", uid),
        orderBy("createdAt", "desc"),
        limit(1),
      ),
    );
    const name = snap.docs[0]?.data()?.name;
    return typeof name === "string" ? name.trim() : "";
  } catch {
    return "";
  }
}

export async function ensureMyThread(clinicId: string, patientName: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  const ref = threadDoc(clinicId, user.uid);
  const existing = await getDoc(ref);
  const now = Date.now();
  // The clinic knows the patient by the name on their booking, not by an account handle.
  const booked = await bookingName(clinicId, user.uid);
  const name = (booked || patientName).trim().slice(0, 100) || "مريض";
  if (existing.exists()) {
    await setDoc(ref, { updatedAt: now, patientName: name }, { merge: true });
    return;
  }
  await setDoc(ref, {
    patientUid: user.uid,
    clinicId,
    patientName: name,
    status: "open",
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
  });
}

/** Every thread this patient has, across clinics: the collection-group read the rules allow. */
export function watchMyThreads(onRows: (threads: Thread[]) => void): () => void {
  const user = auth.currentUser;
  if (!user) return () => {};
  return onSnapshot(
    query(collectionGroup(db, "threads"), where("patientUid", "==", user.uid)),
    (snap) => onRows(snap.docs.map((d) => d.data() as Thread).sort((a, b) => b.lastMessageAt - a.lastMessageAt)),
    () => onRows([]),
  );
}

/** One clinic's threads, for its own staff only. */
export function watchClinicThreads(clinicId: string, onRows: (threads: Thread[]) => void): () => void {
  return onSnapshot(
    query(collection(db, `clinics/${clinicId}/threads`), orderBy("lastMessageAt", "desc"), limit(100)),
    (snap) => onRows(snap.docs.map((d) => d.data() as Thread)),
    () => onRows([]),
  );
}

export function watchMessages(
  clinicId: string,
  patientUid: string,
  onRows: (messages: ThreadMessage[]) => void,
): () => void {
  return onSnapshot(
    query(messagesCol(clinicId, patientUid), orderBy("createdAt", "asc"), limit(200)),
    (snap) => onRows(snap.docs.map((d) => d.data() as ThreadMessage)),
    () => onRows([]),
  );
}

async function writeMessage(
  clinicId: string,
  patientUid: string,
  role: "patient" | "clinic",
  body: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  // A page that was just reloaded can hold a restored session whose token is not attached to
  // the first write yet; waiting for a current token avoids a spurious permission error.
  await user.getIdToken();
  const text = body.trim();
  if (!text) throw Error("Empty message");
  if (text.length > MESSAGE_MAX) throw Error("Message too long");
  const now = Date.now();
  const ref = doc(messagesCol(clinicId, patientUid));
  await setDoc(ref, {
    id: ref.id,
    threadId: patientUid,
    clinicId,
    senderRole: role,
    senderUid: user.uid,
    body: text,
    createdAt: now,
    readAt: null,
  });
  // The thread carries the ordering the inbox sorts by. Only the two timestamps move.
  const threadRef = threadDoc(clinicId, patientUid);
  const current = await getDoc(threadRef);
  if (current.exists()) {
    await setDoc(threadRef, { lastMessageAt: now, updatedAt: now }, { merge: true });
  }
}

export const sendPatientMessage = (clinicId: string, body: string) => {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  return writeMessage(clinicId, user.uid, "patient", body);
};

export const sendClinicMessage = (clinicId: string, patientUid: string, body: string) =>
  writeMessage(clinicId, patientUid, "clinic", body);

/** Clinic names for the threads a patient holds, from the public directory documents. */
export async function clinicNames(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, `clinicDirectory/${id}`));
        if (snap.exists()) out[id] = String(snap.data().name || "");
      } catch {
        /* not listed: the screen shows the id instead of a name */
      }
    }),
  );
  return out;
}
