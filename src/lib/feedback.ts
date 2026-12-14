import { signInAnonymously, signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

/** Patient feedback: a rating, a written comment, and an optional way to reach them. */
export type FeedbackInput = { rating: number; comment: string; contact: string; screen: string };
export type FeedbackRow = {
  id: string;
  uid: string;
  anonymous: boolean;
  rating: number;
  comment: string;
  contact: string;
  screen: string;
  createdAt: number | null;
};

const dayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** One feedback document per account per day: the id carries both, so the rules can check it. */
export const feedbackIdFor = (uid: string) => `${uid}_${dayKey()}`;

/**
 * Saves the feedback. A signed-out visitor is given an anonymous session when the project
 * allows it, and the row is marked anonymous; if anonymous auth is unavailable we say so
 * instead of pretending the feedback was saved.
 */
export async function submitFeedback(input: FeedbackInput): Promise<string> {
  const rating = Math.round(Number(input.rating) || 0);
  const comment = input.comment.trim().slice(0, 600);
  const contact = input.contact.trim().slice(0, 120);
  if (rating < 1 && comment.length === 0) throw Error('اختار تقييم أو اكتب تعليق قبل الإرسال.');
  let user = auth.currentUser;
  let anonymous = false;
  if (!user) {
    try {
      const cred = await signInAnonymously(auth);
      user = cred.user;
      anonymous = true;
    } catch {
      throw Error('مقدرناش نفتح جلسة مجهولة على المتصفح ده. سجّل الدخول أو جرّب متصفح تاني.');
    }
  } else {
    anonymous = user.isAnonymous;
  }
  const createdAnonymous = anonymous && !auth.currentUser?.email;
  const id = feedbackIdFor(user.uid);
  await setDoc(doc(db, 'feedback', id), {
    id,
    uid: user.uid,
    anonymous,
    rating: rating >= 1 && rating <= 5 ? rating : 0,
    comment,
    contact,
    screen: input.screen.slice(0, 60),
    createdAt: serverTimestamp(),
  });
  // A visitor we signed in just to take the feedback does not stay signed in afterwards.
  if (createdAnonymous) {
    try {
      await signOut(auth);
    } catch {
      /* the feedback is saved; the session is not worth an error */
    }
  }
  return id;
}

export async function sentToday(): Promise<FeedbackRow | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const snap = await getDoc(doc(db, 'feedback', feedbackIdFor(user.uid)));
    return snap.exists() ? (snap.data() as FeedbackRow) : null;
  } catch {
    return null;
  }
}

/** The admin reading list. Rules only allow this for admins/{uid}. */
export async function listFeedback(): Promise<FeedbackRow[]> {
  const snap = await getDocs(query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(200)));
  return snap.docs.map((d) => d.data() as FeedbackRow);
}
