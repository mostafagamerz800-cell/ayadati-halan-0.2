// Notices, and the public directory card a clinic saves without a phone.
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, getDocs, collection, deleteDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
await env.clearFirestore();

const OWNER = "owner-nile";
const DOC = "doctor-nile";
const PATIENT = "patient-n";
const STRANGER = "someone-else";

await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  await setDoc(doc(f, "clinics/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
    status: "active", ownerUid: OWNER, createdAt: 1, updatedAt: 1,
    slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
  });
  await setDoc(doc(f, "clinics/clinic-nile/members/" + DOC), { role: "doctor", createdAt: 1 });
  await setDoc(doc(f, "clinicDirectory/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", address: "الدقي", mapsUrl: "",
    openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1,
  });
});

// a verified owner, the way a real clinic account is
const owner = env.authenticatedContext(OWNER, { email_verified: true }).firestore();
const doctor = env.authenticatedContext(DOC, { email_verified: true }).firestore();
const patient = env.authenticatedContext(PATIENT, { email_verified: true }).firestore();
const stranger = env.authenticatedContext(STRANGER, { email_verified: true }).firestore();
const anon = env.unauthenticatedContext().firestore();

const results = [];
const check = async (label, fn, shouldPass) => {
  try {
    await fn();
    results.push(`${shouldPass ? "ok  " : "FAIL"} ${label}${shouldPass ? "" : " (should have been refused)"}`);
  } catch (e) {
    results.push(`${shouldPass ? "FAIL" : "ok  "} ${label}${shouldPass ? " :: " + String(e).slice(0, 110) : ""}`);
  }
};

const notice = (id, extra = {}) => ({
  id, clinicId: "clinic-nile", kind: "closure", title: "العيادة مقفولة بكرة",
  body: "بنفتح تاني الخميس ٩ الصبح.", active: true, createdAt: 1000, updatedAt: 1000, createdBy: DOC,
  ...extra,
});

// 1. the directory card a clinic saves no longer needs a phone field
await check("owner saves the public card without a phone", () => setDoc(doc(owner, "clinicDirectory/clinic-nile"), {
  id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "",
  address: "الدقي", mapsUrl: "", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 2,
}), true);
await check("owner cannot smuggle a phone back in", () => setDoc(doc(owner, "clinicDirectory/clinic-nile"), {
  id: "clinic-nile", name: "عيادة النيل", phone: "+201000000001", specialtyId: "internal-medicine", specialtyCustom: "",
  address: "الدقي", mapsUrl: "", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 3,
}), false);

// 2. notices
await check("doctor publishes a notice", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n1"), notice("n1")), true);
await check("a stranger cannot publish a notice", () => setDoc(doc(stranger, "clinicDirectory/clinic-nile/notices/n2"), notice("n2", { createdBy: STRANGER })), false);
await check("a patient cannot publish a notice", () => setDoc(doc(patient, "clinicDirectory/clinic-nile/notices/n3"), notice("n3", { createdBy: PATIENT })), false);
await check("a signed-out visitor reads the notices", () => getDocs(collection(anon, "clinicDirectory/clinic-nile/notices")), true);
await check("a patient reads the notices", () => getDocs(collection(patient, "clinicDirectory/clinic-nile/notices")), true);
await check("an empty title is refused", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n4"), notice("n4", { title: "" })), false);
await check("a 700-character body is refused", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n5"), notice("n5", { body: "ا".repeat(700) })), false);
await check("an unknown kind is refused", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n6"), notice("n6", { kind: "advert" })), false);
await check("a notice for another clinic is refused", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n7"), notice("n7", { clinicId: "clinic-other" })), false);
await check("doctor pauses a notice", () => setDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n1"), { active: false, updatedAt: 2000 }, { merge: true }), true);
await check("a stranger cannot pause a notice", () => setDoc(doc(stranger, "clinicDirectory/clinic-nile/notices/n1"), { active: true, updatedAt: 3000 }, { merge: true }), false);
await check("doctor deletes a notice", () => deleteDoc(doc(doctor, "clinicDirectory/clinic-nile/notices/n1")), true);

console.log(results.join("\n"));
console.log(`SUMMARY: ${results.filter((r) => r.startsWith("ok")).length}/${results.length} passed`);
await env.cleanup();
