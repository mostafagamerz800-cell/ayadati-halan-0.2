// Mirrors exactly what the app writes when a patient opens a thread and sends the first message.
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, collection, getDocs, query, where, orderBy, limit } from "firebase/firestore";
import { readFileSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
await env.clearFirestore();

const P = "patient-x";
const S = "staff-x";
await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  await setDoc(doc(f, "clinics/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
    status: "active", ownerUid: S, createdAt: 1, updatedAt: 1, slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
  });
  await setDoc(doc(f, "clinics/clinic-nile/members/" + S), { role: "doctor", createdAt: 1 });
  await setDoc(doc(f, "clinics/clinic-nile/bookings/b-chat"), {
    id: "b-chat", name: "منى عبد الرحمن", type: "new", date: "", note: "", status: "confirmed", turn: 1,
    createdBy: P, createdAt: Date.now(), updatedAt: Date.now(), lastActor: S,
    slotId: "2026-12-15T09:00", slotAt: Date.parse("2026-12-15T09:00:00"),
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const db = as(P);
const now = Date.now();
const out = [];

// 1. the booking-name query the app now runs before creating the thread
try {
  const snap = await getDocs(query(collection(db, "clinics/clinic-nile/bookings"), where("createdBy", "==", P), orderBy("createdAt", "desc"), limit(1)));
  out.push(`booking name query: ok, name=${snap.docs[0]?.data()?.name}`);
} catch (e) {
  out.push(`booking name query: FAIL ${String(e).slice(0, 160)}`);
}

// 2. the thread the app creates
try {
  await setDoc(doc(db, `clinics/clinic-nile/threads/${P}`), {
    patientUid: P, clinicId: "clinic-nile", patientName: "منى عبد الرحمن", status: "open",
    createdAt: now, updatedAt: now, lastMessageAt: now,
  });
  out.push("thread create: ok");
} catch (e) {
  out.push(`thread create: FAIL ${String(e).slice(0, 160)}`);
}

// 3. the first message the app writes
const msgRef = doc(collection(db, `clinics/clinic-nile/threads/${P}/messages`));
try {
  await setDoc(msgRef, {
    id: msgRef.id, threadId: P, clinicId: "clinic-nile", senderRole: "patient", senderUid: P,
    body: "السلام عليكم، عايزة أحجز كشف عند الدكتور.", createdAt: Date.now(), readAt: null,
  });
  out.push("message create: ok");
} catch (e) {
  out.push(`message create: FAIL ${String(e).slice(0, 200)}`);
}

// 4. the thread timestamp update the app does after the message
try {
  await setDoc(doc(db, `clinics/clinic-nile/threads/${P}`), { lastMessageAt: Date.now(), updatedAt: Date.now() }, { merge: true });
  out.push("thread timestamp update: ok");
} catch (e) {
  out.push(`thread timestamp update: FAIL ${String(e).slice(0, 200)}`);
}

console.log(out.join("\n"));
await env.cleanup();
