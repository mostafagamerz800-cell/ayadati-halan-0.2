import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, writeBatch } from "firebase/firestore";
import { readFileSync } from "node:fs";
const env = await initializeTestEnvironment({ projectId: "demo-ayadati-secure", firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") } });
await env.clearFirestore();
const P = "pat-1";
const db = env.authenticatedContext(P).firestore();
const now = Date.now();
const slotAt = now + 86400000;
const slotId = "2026-12-15T09:00";
const id = "b-new";
const batch = writeBatch(db);
batch.set(doc(db, `clinics/pilot-clinic-1/bookings/${id}`), { id, name: "منى عبد الرحمن", type: "new", date: "2026-12-15", note: "", status: "requested", turn: null, createdBy: P, createdAt: now, updatedAt: now, lastActor: P, slotId, slotAt, ...(process.env.WITH_CLINICID === "0" ? {} : { clinicId: "pilot-clinic-1" }) });
batch.set(doc(db, `clinics/pilot-clinic-1/slots/${slotId}`), { bookingId: id, slotAt, createdAt: now });
batch.set(doc(db, `clinics/pilot-clinic-1/bookings/${id}/private/contact`), { phone: "+201012345678", updatedAt: now });
if (process.env.WITH_CARD === "1") batch.set(doc(db, `clinics/pilot-clinic-1/patients/${P}/private/contact`), { phone: "+201012345678", updatedAt: now });
batch.set(doc(db, `alerts/${id}`), { clinicId: "pilot-clinic-1", bookingId: id, createdAt: now, status: "new", handledAt: null });
try { await batch.commit(); console.log("BATCH: ok card=" + (process.env.WITH_CARD === "1")); } catch (e) { console.log("BATCH: FAIL card=" + (process.env.WITH_CARD === "1") + " " + String(e).slice(0, 160)); }
await env.cleanup();
