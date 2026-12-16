/**
 * A speed bump in front of sign-in, and an honest record of what happened.
 *
 * What this can do: stop a person (or a script in this browser) from hammering the sign-in form,
 * with a short lock that grows if the failures continue. What it cannot do: enforce anything.
 * It lives in this browser's storage, so a script that talks to Firebase directly never sees it,
 * and clearing site data resets it. Real enforcement has to happen in front of Firebase Auth
 * (a server that counts attempts, or the paid Identity Platform), which is not something this app
 * can do for free. Firebase's own abuse protection still applies underneath.
 *
 * The record is evidence, not proof either: it is written by the browser, so it says what this
 * device saw, not what the account experienced everywhere.
 */
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";

const KEY = "ayadati.signin.failures.v1";
const WINDOW_MS = 15 * 60 * 1000;

type Row = { at: number; id: string };

function readAll(): Record<string, Row[]> {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, Row[]>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(value: Record<string, Row[]>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* blocked storage: the lock simply does not apply, and that is stated on the screen */
  }
}

const keyFor = (identifier: string) => identifier.trim().toLowerCase();

/** Failures on this device for this identifier inside the window. */
export function recentFailures(identifier: string): number {
  const all = readAll();
  const rows = (all[keyFor(identifier)] || []).filter((row) => Date.now() - row.at < WINDOW_MS);
  return rows.length;
}

/** How long a lock lasts after this many failures: none, a minute, five, then fifteen. */
export function lockSecondsFor(count: number): number {
  if (count >= 8) return 900;
  if (count >= 5) return 300;
  if (count >= 3) return 60;
  return 0;
}

/** Seconds left on the lock for this identifier, 0 when there is none. */
export function lockRemaining(identifier: string): number {
  const all = readAll();
  const rows = (all[keyFor(identifier)] || []).filter((row) => Date.now() - row.at < WINDOW_MS);
  const lock = lockSecondsFor(rows.length);
  if (!lock) return 0;
  const last = rows.reduce((max, row) => Math.max(max, row.at), 0);
  const left = Math.ceil((last + lock * 1000 - Date.now()) / 1000);
  return left > 0 ? left : 0;
}

/** Record one failed attempt and return the lock it earned, in seconds. */
export function recordFailure(identifier: string): number {
  const all = readAll();
  const key = keyFor(identifier);
  const rows = (all[key] || []).filter((row) => Date.now() - row.at < WINDOW_MS);
  rows.push({ at: Date.now(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` });
  all[key] = rows.slice(-20);
  writeAll(all);
  return lockSecondsFor(rows.length);
}

export function clearFailures(identifier: string): void {
  const all = readAll();
  delete all[keyFor(identifier)];
  writeAll(all);
}

/**
 * After a successful sign-in, put what this device saw on the account so it can be looked at from
 * another device or by an admin. Only written when there were failures, so a quiet account stays
 * quiet.
 */
export async function logSignInIfNotable(identifier: string): Promise<void> {
  const failures = recentFailures(identifier);
  if (failures === 0) return;
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, `users/${user.uid}/signinLog`), {
      at: Date.now(),
      failures,
      identifier: keyFor(identifier).slice(0, 120),
      atServer: serverTimestamp(),
    });
  } catch {
    /* the record is a courtesy: a refused write must not block a signed-in session */
  }
}
