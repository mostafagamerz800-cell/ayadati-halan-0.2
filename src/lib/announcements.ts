/**
 * The home banner: one line of news the platform wants on the front page.
 *
 * It is a single document (`announcements/current`) so there is one thing to show and no ordering
 * to guess at. Anyone can read it, signed in or not; only an admin can write it.
 */
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";

export type Announcement = {
  text: string;
  linkLabel: string;
  linkHref: string;
  active: boolean;
  updatedAt: number;
};

const ref = () => doc(db, "announcements", "current");

const str = (value: unknown) => (typeof value === "string" ? value : "");

export async function loadAnnouncement(): Promise<Announcement | null> {
  try {
    const snap = await getDoc(ref());
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const text = str(data.text).trim();
    if (!text || data.active === false) return null;
    return {
      text,
      linkLabel: str(data.linkLabel).trim(),
      linkHref: str(data.linkHref).trim(),
      active: data.active !== false,
      updatedAt: Number(data.updatedAt || 0),
    };
  } catch {
    // A banner that cannot be read is simply not shown; it must never break the front page.
    return null;
  }
}

export async function loadAnnouncementForAdmin(): Promise<Announcement | null> {
  try {
    const snap = await getDoc(ref());
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      text: str(data.text),
      linkLabel: str(data.linkLabel),
      linkHref: str(data.linkHref),
      active: data.active !== false,
      updatedAt: Number(data.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

export async function saveAnnouncement(input: { text: string; linkLabel: string; linkHref: string; active: boolean }): Promise<void> {
  await setDoc(ref(), {
    text: input.text.trim().slice(0, 280),
    linkLabel: input.linkLabel.trim().slice(0, 40),
    linkHref: input.linkHref.trim().slice(0, 300),
    active: input.active,
    updatedAt: Date.now(),
    updatedAtServer: serverTimestamp(),
  });
}
