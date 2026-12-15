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
import { pushNotice } from "./feed";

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
/**
 * The latest booking this patient holds at this clinic: the name the clinic knows them by,
 * and the booking id the rules require before a conversation can be opened. Talking to a
 * clinic needs a real visit with it, and the rules check that booking themselves.
 */
async function bookingAt(clinicId: string, uid: string): Promise<{ id: string; name: string }> {
  try {
    const snap = await getDocs(
      query(
        collection(db, `clinics/${clinicId}/bookings`),
        where("createdBy", "==", uid),
        orderBy("createdAt", "desc"),
        limit(1),
      ),
    );
    const row = snap.docs[0];
    const name = row?.data()?.name;
    return { id: row?.id || "", name: typeof name === "string" ? name.trim() : "" };
  } catch {
    return { id: "", name: "" };
  }
}

export async function ensureMyThread(clinicId: string, patientName: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  const ref = threadDoc(clinicId, user.uid);
  const existing = await getDoc(ref);
  const now = Date.now();
  // The clinic knows the patient by the name on their booking, not by an account handle.
  const booking = await bookingAt(clinicId, user.uid);
  const name = (booking.name || patientName).trim().slice(0, 100) || "مريض";
  if (existing.exists()) {
    await setDoc(ref, { updatedAt: now, patientName: name }, { merge: true });
    return;
  }
  // No booking at this clinic means no conversation with it. The rules enforce the same
  // thing, so this is the message the patient sees instead of a permission error.
  if (!booking.id) throw Error("مفيش حجز في العيادة دي، فمفيش محادثة معاها.");
  await setDoc(ref, {
    patientUid: user.uid,
    clinicId,
    patientName: name,
    status: "open",
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
    bookedVia: booking.id,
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

/** Who a price change would reach: the patients who have booked at this clinic. */
export async function clinicBookingPatients(
  clinicId: string,
): Promise<{ uid: string; name: string; bookingId: string }[]> {
  // Constrained the same way the reception queue is: the rules grant a list on these paths
  // only for a bounded query, and an unbounded read is refused.
  const snap = await getDocs(
    query(
      collection(db, `clinics/${clinicId}/bookings`),
      where("createdAt", ">=", Date.now() - 365 * 86400000),
      orderBy("createdAt", "desc"),
      limit(500),
    ),
  );
  const byUid = new Map<string, { name: string; bookingId: string }>();
  snap.docs.forEach((d) => {
    const row = d.data() as { createdBy?: string; name?: string };
    const uid = String(row.createdBy || "");
    if (uid && !byUid.has(uid)) {
      byUid.set(uid, { name: String(row.name || "").slice(0, 100), bookingId: d.id });
    }
  });
  return [...byUid.entries()].map(([uid, row]) => ({ uid, name: row.name, bookingId: row.bookingId }));
}

/** Has this clinic already announced this exact price? */
export async function priceBroadcastSent(clinicId: string, pricePiastres: number): Promise<boolean> {
  const snap = await getDoc(doc(db, `clinics/${clinicId}/priceBroadcasts/${Math.round(pricePiastres)}`));
  return snap.exists();
}

/** One message per patient, in the thread they already have with this clinic. */
export async function sendPriceBroadcast(
  clinicId: string,
  pricePiastres: number,
  body: string,
  recipients: { uid: string; name: string; bookingId: string }[],
): Promise<{ sent: number }> {
  const user = auth.currentUser;
  if (!user) throw Error("Sign in first");
  const text = body.trim().slice(0, MESSAGE_MAX);
  if (!text) throw Error("اكتب الرسالة الأول.");
  if (!recipients.length) throw Error("مفيش مرضى تبعتلهم.");
  const now = Date.now();
  let sent = 0;
  for (const person of recipients) {
    const threadRef = threadDoc(clinicId, person.uid);
    const existing = await getDoc(threadRef);
    if (!existing.exists()) {
      // The rules only let a clinic open a conversation with a patient who booked there,
      // so the booking the message grows out of travels with the thread.
      if (!person.bookingId) throw Error("المريض ده ملوش حجز في العيادة، فمفيش محادثة معاه.");
      await setDoc(threadRef, {
        patientUid: person.uid,
        clinicId,
        patientName: person.name || "مريض",
        status: "open",
        createdAt: now,
        updatedAt: now,
        lastMessageAt: now,
        bookedVia: person.bookingId,
      });
    }
    const ref = doc(messagesCol(clinicId, person.uid));
    await setDoc(ref, {
      id: ref.id,
      threadId: person.uid,
      clinicId,
      senderRole: "clinic",
      senderUid: user.uid,
      body: text,
      createdAt: Date.now(),
      readAt: null,
    });
    await setDoc(threadRef, { lastMessageAt: Date.now(), updatedAt: Date.now() }, { merge: true });
    sent += 1;
  }
  // The marker goes last: if a message fails, the next attempt is still allowed.
  await setDoc(doc(db, `clinics/${clinicId}/priceBroadcasts/${Math.round(pricePiastres)}`), {
    pricePiastres: Math.round(pricePiastres),
    sentAt: Date.now(),
    by: user.uid,
    recipients: sent,
  });
  pushNotice("message", "اتبعتت رسالة للمرضى", `السعر الجديد اتبعت لـ ${sent} مريض في محادثاتهم.`);
  return { sent };
}
