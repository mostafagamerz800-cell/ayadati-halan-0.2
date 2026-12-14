// Probes for the clinic-thread rules: the two boundaries (clinic vs clinic, patient vs patient),
// forged assistant messages, and the append-only guarantee.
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
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const thread = (c, t, patientName = "منى عبد الرحمن") => ({
  patientUid: t, clinicId: c, patientName, status: "open",
  createdAt: 1000, updatedAt: 1000, lastMessageAt: 1000,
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

// the patient opens a thread with the clinic
await check("patient creates own thread", setDoc(doc(as(PATIENT), "clinics/clinic-nile/threads/" + PATIENT), thread("clinic-nile", PATIENT)), true);
await check("patient sends a message", setDoc(doc(as(PATIENT), `clinics/clinic-nile/threads/${PATIENT}/messages/m1`), message("clinic-nile", PATIENT, "m1", "patient", PATIENT)), true);
await check("clinic replies", setDoc(doc(as(DOC_NILE), `clinics/clinic-nile/threads/${PATIENT}/messages/m2`), message("clinic-nile", PATIENT, "m2", "clinic", DOC_NILE, "وعليكم السلام")), true);

// boundary 1: another clinic
await check("other clinic reads the thread", getDoc(doc(as(DOC_OTHER), "clinics/clinic-nile/threads/" + PATIENT)), false);
await check("other clinic reads the messages", getDocs(collection(as(DOC_OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages`)), false);
await check("other clinic writes in the thread", setDoc(doc(as(DOC_OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages/m3`), message("clinic-nile", PATIENT, "m3", "clinic", DOC_OTHER)), false);

// boundary 2: another patient
await check("other patient reads the thread", getDoc(doc(as(OTHER), "clinics/clinic-nile/threads/" + PATIENT)), false);
await check("other patient writes in the thread", setDoc(doc(as(OTHER), `clinics/clinic-nile/threads/${PATIENT}/messages/m4`), message("clinic-nile", PATIENT, "m4", "patient", OTHER)), false);
await check("other patient opens a thread named after themselves", setDoc(doc(as(OTHER), "clinics/clinic-nile/threads/" + OTHER), thread("clinic-nile", OTHER, "سيد إبراهيم")), true);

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
await env.cleanup();
