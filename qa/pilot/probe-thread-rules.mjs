// Probes for the clinic-thread rules: the two boundaries (clinic vs clinic, patient vs patient),
// forged assistant messages, the append-only guarantee, and the booking gate on talking to a
// clinic (a thread can only be opened by a patient who has booked there).
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, collectionGroup, getDocs, query, where } from "firebase/firestore";
import { readFileSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
await env.clearFirestore();

const PATIENT = "patient-a";
const OTHER = "patient-b";
const DOC_NILE = "staff-nile";
const DOC_OTHER = "staff-other";

await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  await setDoc(doc(f, "clinics/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
    status: "active", ownerUid: DOC_NILE, createdAt: 1, updatedAt: 1,
  });
  await setDoc(doc(f, "clinics/clinic-other"), {
    id: "clinic-other", name: "عيادة تانية", doctorName: "سامي أحمد", phone: "+201000000002",
    status: "active", ownerUid: DOC_OTHER, createdAt: 1, updatedAt: 1,
  });
  await setDoc(doc(f, "clinics/clinic-nile/members/staff-nile"), { role: "doctor", createdAt: 1 });
  await setDoc(doc(f, "clinics/clinic-other/members/staff-other"), { role: "doctor", createdAt: 1 });
  // Who has actually visited which clinic. PATIENT booked at Nile, OTHER booked at Other,
  // and OTHER has never booked at Nile: that is the patient who must not be able to talk.
  await setDoc(doc(f, "clinics/clinic-nile/bookings/bk-nile"), {
    id: "bk-nile", name: "منى عبد الرحمن", createdBy: PATIENT, status: "confirmed",
    clinicId: "clinic-nile", createdAt: 500, updatedAt: 500,
  });
  await setDoc(doc(f, "clinics/clinic-other/bookings/bk-other"), {
    id: "bk-other", name: "سيد إبراهيم", createdBy: OTHER, status: "confirmed",
    clinicId: "clinic-other", createdAt: 500, updatedAt: 500,
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const thread = (c, t, patientName = "منى عبد الرحمن", bookedVia = "bk-nile") => ({
  patientUid: t, clinicId: c, patientName, status: "open",
  createdAt: 1000, updatedAt: 1000, lastMessageAt: 1000, bookedVia,
});
const message = (c, t, id, senderRole, senderUid, body = "السلام عليكم") => ({
  id, threadId: t, clinicId: c, senderRole, senderUid, body, createdAt: 2000, readAt: null,
});

const results = [];
const check = async (label, promise, shouldPass) => {
  try {
    if (shouldPass) await assertSucceeds(promise); else await assertFails(promise);
    results.push(`ok   ${label}`);
  } catch (e) {
    results.push(`FAIL ${label} :: ${String(e).slice(0, 120)}`);
  }
};

// ---- the booking gate: the floating button is only the screen, this is the rule ----
await check("patient with no booking at this clinic opens a thread",
  setDoc(doc(as(OTHER), "clinics/clinic-nile/threads/" + OTHER), thread("clinic-nile", OTHER, "سيد إبراهيم")), false);
await check("patient opens a thread naming a booking that is not theirs",
  setDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT),
    { ...thread("clinic-nile", PATIENT), bookedVia: "bk-other" }), false);
await check("patient opens a thread naming a booking that does not exist",
  setDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT),
    { ...thread("clinic-nile", PATIENT), bookedVia: "bk-nope" }), false);
await check("patient opens a thread with no booking named",
  setDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT),
    { patientUid: PATIENT, clinicId: "clinic-nile", patientName: "منى", status: "open",
      createdAt: 1000, updatedAt: 1000, lastMessageAt: 1000 }), false);
await check("clinic opens a thread to a patient who never booked",
  setDoc(doc(as(DOC_NILE), "clinics/clinic-nile/threads/" + OTHER),
    { ...thread("clinic-nile", OTHER, "سيد إبراهيم"), bookedVia: "bk-other" }), false);
await check("message into a conversation that was never opened",
  setDoc(doc(as(OTHER), `clinics/clinic-nile/threads/${OTHER}/messages/m0`),
    message("clinic-nile", OTHER, "m0", "patient", OTHER)), false);

// the patient opens a thread with the clinic they have booked at
await check("patient with a booking opens their thread",
  setDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT), thread("clinic-nile", PATIENT)), true);
await check("patient sends a message", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m1`), message("clinic-nile", PATIENT, "m1", "patient", PATIENT)), true);
await check("clinic replies", setDoc(doc(as(DOC_NILE), `clinics/clinic-nile/threads/${PATIENT}/messages/m2`), message("clinic-nile", PATIENT, "m2", "clinic", DOC_NILE, "وعليكم السلام")), true);

// the clinic opens a conversation with a patient who did book with it (a price notice)
await check("clinic opens a thread to a booked patient",
  setDoc(doc(as(DOC_OTHER), "clinics/clinic-other/threads/" + OTHER), thread("clinic-other", OTHER, "سيد إبراهيم", "bk-other")), true);
await check("clinic writes first in that thread",
  setDoc(doc(as(DOC_OTHER), `clinics/clinic-other/threads/${OTHER}/messages/m10`), message("clinic-other", OTHER, "m10", "clinic", DOC_OTHER, "السعر اتغير")), true);
await check("patient cannot re-point the thread at another booking",
  updateDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT), { bookedVia: "bk-other", updatedAt: 4000 }), false);
await check("patient moves the thread's timestamp",
  updateDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT), { lastMessageAt: 4000, updatedAt: 4000 }), true);

// boundary 1: another clinic
await check("other clinic reads the thread", getDoc(doc(as(DOC_OTHER), "clinics/clinic-nile/threads/" + PATIENT)), false);
await check("other clinic reads the messages", getDocs(collection(as(DOC_OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages`)), false);
await check("other clinic writes in the thread", setDoc(doc(as(DOC_OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages/m3`), message("clinic-nile", PATIENT, "m3", "clinic", DOC_OTHER)), false);

// boundary 2: another patient
await check("other patient reads the thread", getDoc(doc(as(OTHER), "clinics/clinic-nile/threads/" + PATIENT)), false);
await check("other patient writes in the thread", setDoc(doc(as(OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages/m4`), message("clinic-nile", PATIENT, "m4", "patient", OTHER)), false);
await check("other patient opens a thread named after themselves at a clinic they did not visit",
  setDoc(doc(as(OTHER), "clinics/clinic-nile/threads/" + OTHER), thread("clinic-nile", OTHER, "سيد إبراهيم")), false);

// the patient lists only their own threads
await check("patient lists own threads", getDocs(query(collection(as(PATIENT), "clinics/clinic-nile/threads"), where("patientUid", "==", PATIENT))), true);
await check("patient lists every thread", getDocs(collection(as(PATIENT), "clinics/clinic-nile/threads")), false);
await check("clinic lists its threads", getDocs(collection(as(DOC_NILE), "clinics/clinic-nile/threads")), true);

// forgery and edits
await check("patient writes as the clinic", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m5`), message("clinic-nile", PATIENT, "m5", "clinic", PATIENT)), false);
await check("patient writes as the assistant", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m6`), message("clinic-nile", PATIENT, "m6", "assistant", PATIENT)), false);
await check("clinic writes as the assistant", setDoc(doc(as(DOC_NILE), `clinics/clinic-nile/threads/${PATIENT}/messages/m7`), message("clinic-nile", PATIENT, "m7", "assistant", DOC_NILE)), false);
await check("patient edits the words", updateDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m1`), { body: "كلام تاني" }), false);
await check("clinic marks a message read", updateDoc(doc(as(DOC_NILE), `clinics/clinic-nile/threads/${PATIENT}/messages/m1`), { readAt: 3000 }), true);
await check("patient deletes a message", deleteDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m1`)), false);
await check("clinic deletes the thread", deleteDoc(doc(as(DOC_NILE), "clinics/clinic-nile/threads/" + PATIENT)), false);

// an empty message and an oversized one
await check("empty message refused", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m8`), message("clinic-nile", PATIENT, "m8", "patient", PATIENT, "")), false);
await check("3000-char message refused", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m9`), message("clinic-nile", PATIENT, "m9", "patient", PATIENT, "ا".repeat(3000))), false);

// the patient's own threads across clinics: the collection-group read the messages screen uses
await check("patient collection-group own threads", getDocs(query(collectionGroup(as(PATIENT), "threads"), where("patientUid", "==", PATIENT))), true);
await check("patient collection-group everyone", getDocs(collectionGroup(as(PATIENT), "threads")), false);
await check("staff collection-group everything", getDocs(collectionGroup(as(DOC_OTHER), "threads")), false);

console.log(results.join("\n"));
console.log(`SUMMARY: ${results.filter((r) => r.startsWith("ok")).length}/${results.length} passed`);
