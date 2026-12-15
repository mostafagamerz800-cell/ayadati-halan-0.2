/**
 * The app's own notifications: things worth reading back later. A booking, a visit, a payment
 * or a rating should be readable again instead of flashing past.
 *
 * They belong to the account, not to the device: a signed-in person finds them on any phone.
 * They live at `users/{uid}/notices/{id}`, and the rules let only that account read or write
 * them. A visitor who is not signed in yet still gets the notice, kept on this device, and it
 * is carried up to the account the first time they sign in.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "./firebase";

export type FeedKind = "booking" | "visit" | "money" | "rating" | "message" | "clinic";
export type FeedItem = { id: string; at: number; kind: FeedKind; title: string; body: string; read: boolean };

const KEY = "ayadati.feed";
const listeners = new Set<() => void>();
const noticesCol = (uid: string) => collection(db, `users/${uid}/notices`);

function readLocal(): FeedItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const rows = raw ? (JSON.parse(raw) as FeedItem[]) : [];
    return Array.isArray(rows) ? rows.filter((row) => row && typeof row.at === "number").slice(0, 100) : [];
  } catch {
    return [];
  }
}

function writeLocal(rows: FeedItem[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows.slice(0, 100)));
  } catch {
    /* storage full or blocked: the account copy is the one that matters */
  }
  listeners.forEach((fn) => fn());
}

const newId = () => `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Record a notice. Signed in, it goes to the account; otherwise it waits on this device. */
export function pushNotice(kind: FeedKind, title: string, body: string): void {
  const item: FeedItem = { id: newId(), at: Date.now(), kind, title, body, read: false };
  const user = auth.currentUser;
  if (!user) {
    writeLocal([item, ...readLocal()]);
    return;
  }
  void setDoc(doc(db, `users/${user.uid}/notices/${item.id}`), item).catch(() => {
    // The write can fail on a bad connection. Keep it on the device so it is not lost.
    writeLocal([item, ...readLocal()]);
  });
}

/**
 * Watch the notices of whoever is signed in, and follow a sign-in or sign-out as it happens.
 * Rows this device recorded before the person signed in are carried up once.
 */
export function watchFeed(onRows: (rows: FeedItem[]) => void): () => void {
  let stop: (() => void) | null = null;
  const attach = (uid: string | null) => {
    stop?.();
    stop = null;
    if (!uid) {
      onRows(readLocal());
      return;
    }
    const carried = readLocal();
    if (carried.length) {
      void Promise.all(carried.map((row) => setDoc(doc(db, `users/${uid}/notices/${row.id}`), row).catch(() => {})))
        .then(() => writeLocal([]));
    }
    stop = onSnapshot(
      query(noticesCol(uid), orderBy("at", "desc"), limit(100)),
      (snap) => onRows(snap.docs.map((d) => d.data() as FeedItem)),
      () => onRows(readLocal()),
    );
  };
  attach(auth.currentUser?.uid || null);
  const stopAuth = onAuthStateChanged(auth, (user) => attach(user?.uid || null));
  const local = () => {
    if (!auth.currentUser) onRows(readLocal());
  };
  listeners.add(local);
  return () => {
    stop?.();
    stopAuth();
    listeners.delete(local);
  };
}

export function unreadCount(rows: FeedItem[]): number {
  return rows.filter((row) => !row.read).length;
}

export function markAllRead(): void {
  const user = auth.currentUser;
  if (!user) {
    writeLocal(readLocal().map((row) => ({ ...row, read: true })));
    return;
  }
  void getDocs(query(noticesCol(user.uid), where("read", "==", false))).then((snap) =>
    Promise.all(snap.docs.map((d) => updateDoc(d.ref, { read: true }).catch(() => {}))),
  );
}

export function clearFeed(): void {
  const user = auth.currentUser;
  if (!user) {
    writeLocal([]);
    return;
  }
  void getDocs(noticesCol(user.uid)).then((snap) =>
    Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {}))),
  );
}
