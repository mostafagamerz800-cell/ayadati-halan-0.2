import {COMMISSION_CONFIG,COMMISSION_CONFIG_VERSION,commissionPiastres} from './commission';
import {normalizeEgyptianMobile} from './egyptianMobile';
import {onAuthStateChanged} from 'firebase/auth';
import {pushNotice} from './feed';
import {collection,collectionGroup,doc,getDoc,getDocFromServer,getDocs,limit,onSnapshot,orderBy,query,where,setDoc,deleteDoc,updateDoc,writeBatch,runTransaction} from 'firebase/firestore';
import {auth,db} from './firebase';
import type {MvpBooking} from './devSync';
import {ADDRESS_MAX, SPECIALTY_CUSTOM_MAX, cleanDoctorName, normalizeMapsUrl, type ClinicProfileInput} from './clinicProfile';
export const PILOT = import.meta.env.VITE_SECURE_PILOT === 'true';
export const DEFAULT_CLINIC = 'pilot-clinic-1';
const REQUEST_KEY = 'ayadati.clinicRequest';
const DRAFT_KEY = 'ayadati.bookingDraft';
const validId = (v: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(v);
// The clinic this session works on. Resolved per signed-in user: the clinic the admin
// assigned in users/{uid}, else the clinic in a ?clinic= link, else the pending clinic
// this account asked for, else the legacy pilot clinic.
let clinicId = DEFAULT_CLINIC;
export const pilotClinicId = () => clinicId;
// The clinic's real name, and whether the clinic document exists at all. A staff account
// with no clinic must see an honest empty state, never the pilot clinic standing in for it.
let seesAllDoctors = false;
let clinicNameValue = '';
let clinicMissing = false;
export const pilotClinicName = () => clinicNameValue;
export const pilotClinicMissing = () => clinicMissing;
/** Reception and the clinic owner see every doctor's queue; a doctor sees their own. */
export const pilotSeesAllDoctors = () => seesAllDoctors;

/** A doctor who sees patients in a clinic. The owner is one of them by default. */
export type ClinicDoctor = {
  id: string;
  name: string;
  specialtyId: string;
  specialtyCustom: string;
  openFrom: string;
  openTo: string;
  slotMinutes: number;
  active: boolean;
  memberUid?: string;
};

export const doctorsPath = (clinic: string) => `clinics/${clinic}/doctors`;
/** Slot documents are per doctor: the id carries the doctor so two doctors never share one. */
export const slotDocId = (doctorId: string, slotId: string) => `${doctorId}__${slotId}`;

export async function listClinicDoctors(targetClinicId?: string): Promise<ClinicDoctor[]> {
  const target = targetClinicId || clinicId;
  const snap = await getDocs(collection(db, doctorsPath(target)));
  return snap.docs
    .map((d) => d.data() as ClinicDoctor)
    .filter((d) => d && d.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

/**
 * The owner is a doctor in their own clinic. Clinics created before doctors existed get
 * their first doctor built from the clinic document the first time anyone asks.
 */
export async function ensureOwnerDoctor(targetClinicId?: string): Promise<ClinicDoctor | null> {
  const target = targetClinicId || clinicId;
  const user = auth.currentUser;
  if (!user) return null;
  const snap = await getDoc(doc(db, `clinics/${target}`));
  if (!snap.exists()) return null;
  const c = snap.data() as Record<string, unknown>;
  if (String(c.ownerUid || '') !== user.uid) return null;
  const existing = await getDocs(collection(db, doctorsPath(target)));
  if (!existing.empty) return null;
  const doctor: ClinicDoctor = {
    id: user.uid,
    name: cleanDoctorName(String(c.doctorName || user.displayName || 'الطبيب')) || 'الطبيب',
    specialtyId: String(c.specialtyId || ''),
    specialtyCustom: String(c.specialtyCustom || ''),
    openFrom: String(c.openFrom || '09:00'),
    openTo: String(c.openTo || '17:00'),
    slotMinutes: Number(c.slotMinutes || 20),
    active: true,
    memberUid: user.uid,
  };
  await setDoc(doc(db, `${doctorsPath(target)}/${doctor.id}`), { ...doctor, createdAt: Date.now(), updatedAt: Date.now() });
  return doctor;
}

export async function saveClinicDoctor(targetClinicId: string, doctor: ClinicDoctor): Promise<void> {
  await setDoc(
    doc(db, `${doctorsPath(targetClinicId)}/${doctor.id}`),
    { ...doctor, updatedAt: Date.now() },
    { merge: true },
  );
}

const base = () => `clinics/${clinicId}`;
// A booking can target a clinic other than the one this session works on: the directory
// lets a patient book at any active clinic.
const baseFor = (id: string) => `clinics/${id}`;
const bookings = () => collection(db, `${base()}/bookings`);
async function resolveClinic(uid: string): Promise<string> {
  const fromUrl = new URLSearchParams(window.location.search).get('clinic') || '';
  if (validId(fromUrl)) return fromUrl;
  try {
    const pointer = await getDoc(doc(db, `users/${uid}`));
    const assigned = pointer.exists() ? String(pointer.data().clinicId || '') : '';
    if (validId(assigned)) return assigned;
  } catch { /* no pointer yet: fall through */ }
  const requested = window.localStorage.getItem(REQUEST_KEY) || '';
  if (validId(requested)) return requested;
  return DEFAULT_CLINIC;
}
const QUEUE_DAYS=30, QUEUE_LIMIT=300;
let cache:MvpBooking[]=[], role='patient', stop=()=>{}, error='', generation=0, ready=false, pendingWrites=false;
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(f=>f());
export const pilotBookings=()=>[...cache];
export const pilotRole=()=>role;
export const pilotError=()=>error;
/** Put a failure where the screen shows it, from any action that could not be saved. */
export function reportError(message:string){error=message||'لم يُحفظ التغيير.';emit();}
export const pilotReady=()=>ready;
export const pilotPendingWrites=()=>pendingWrites;
export const pilotSubscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);}};
// Every booking this patient made, at any clinic. The rules allow this one collection-group
// read only for bookings the caller created.
export function watchMyBookingsAcrossClinics(onRows:(rows:MvpBooking[])=>void):()=>void{
 const user=auth.currentUser; if(!user) return ()=>{};
 return onSnapshot(query(collectionGroup(db,'bookings'),where('createdBy','==',user.uid)),snap=>{
  onRows(snap.docs.map(d=>d.data() as MvpBooking));
 },()=>onRows([]));
}
export const ownPilotBooking=()=>cache.filter(x=>x.createdBy===auth.currentUser?.uid).sort((a,b)=>b.createdAt-a.createdAt)[0]||null;
export const pilotLastId=()=>ownPilotBooking()?.id||null;
export async function loadPilotRole(uid:string){
 // Resolve the clinic first: the role lives in clinics/{clinicId}/members/{uid}, and both
 // the auth context and the bookings subscription must agree on which clinic this is.
 clinicId=await resolveClinic(uid);
 clinicNameValue='';clinicMissing=false;
 try{
  const clinicSnap=await getDoc(doc(db,`clinics/${clinicId}`));
  clinicMissing=!clinicSnap.exists();
  clinicNameValue=clinicSnap.exists()?String(clinicSnap.data().name||''):'';
 }catch{clinicMissing=false;clinicNameValue='';}
 const snap=await getDocFromServer(doc(db,`${base()}/members/${uid}`));
 const value=snap.exists()?snap.data().role:'patient';
 return ['doctor','receptionist'].includes(value)?value:'patient';
}
// Admin is a document, never a hardcoded uid. A signed-in account may read its own.
export async function loadIsAdmin(uid:string):Promise<boolean>{
 try{return (await getDoc(doc(db,`admins/${uid}`))).exists();}catch{return false;}
}

/** No connection at all: say it at once instead of queueing a write that may never land. */
const NO_LINE = 'لا يوجد اتصال بالإنترنت. الحركة غير محفوظة، حاول مرة أخرى عند عودة الاتصال.';
function requireLine(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw Error(NO_LINE);
}

/** A network that never answers must not leave someone staring at "saving" forever. */
const WITH_TIMEOUT_MS = 12000;
function withTimeout<T>(work: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(message)), WITH_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function pilotAction<T>(fn:()=>Promise<T>):Promise<T>{
 const current=generation;error='';emit();try{return await withTimeout(fn(),'لم يصل الطلب إلى السيرفر. التغيير غير محفوظ، حاول مرة أخرى عند عودة الشبكة.');}catch(e){if(current===generation){error='لم يُحفظ التغيير. حدّث الصفحة وراجع الحالة، ثم حاول مرة أخرى إن كنت لا تزال بحاجة. ولا يوجد تأكيد نجاح قبل الحفظ.';emit();}throw e;}
}
if(PILOT) onAuthStateChanged(auth,async user=>{
 const current=++generation;stop();cache=[];role='patient';error='';ready=false;pendingWrites=false;emit();
 if(!user){role='patient';error='';clinicNameValue='';clinicMissing=false;ready=false;cache=[];emit();return;}
 try {
  if(user.isAnonymous){role='patient';clinicId='';clinicNameValue='';clinicMissing=false;ready=true;pendingWrites=false;error='';emit();return;}
  const uid=user.uid; clinicId=await resolveClinic(uid); const nextRole=await loadPilotRole(uid);
  if(current!==generation||auth.currentUser?.uid!==uid)return;
  role=nextRole;
  // Who sees which queue: a patient their own bookings, reception and the clinic owner every
  // doctor in the clinic, and a doctor their own patients only.
  let ownerUid='';
  try{const cSnap=await getDoc(doc(db,`clinics/${clinicId}`));ownerUid=cSnap.exists()?String(cSnap.data().ownerUid||''):'';}catch{/* rules may refuse: then only reception sees all */}
  seesAllDoctors = role==='receptionist' || (!!ownerUid && ownerUid===uid);
  const source=role==='patient'
   ? query(bookings(),where('createdBy','==',uid))
   // Staff read a bounded window: the newest QUEUE_LIMIT bookings from the last
   // QUEUE_DAYS days. Watching the whole collection grows without limit and costs a
   // read for every booking a clinic has ever taken.
   : query(bookings(),where('createdAt','>=',Date.now()-QUEUE_DAYS*86400000),orderBy('createdAt','desc'),limit(QUEUE_LIMIT));
  stop=onSnapshot(source,{includeMetadataChanges:true},s=>{if(current!==generation||auth.currentUser?.uid!==uid)return;cache=s.docs.map(x=>x.data() as MvpBooking);ready=true;pendingWrites=s.metadata.hasPendingWrites;emit();},()=>{if(current!==generation)return;cache=[];ready=false;pendingWrites=false;error='تعذّر تحميل الحجوزات. البيانات غير متاحة من هذا الجهاز حالياً.';emit();});
  emit();
 } catch {if(current!==generation)return;error='تعذّر التحقق من صلاحية الحساب. لن نعرض بيانات عيادة.';emit();}
});

// ---- phone + slot helpers ----
const pad=(n:number)=>String(n).padStart(2,'0');
export const slotIdFor=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const slotLabel=(id:string)=>id.slice(11);
export type Slot={id:string;at:number};
/** The weekdays a clinic is closed on, from its own document. */
export async function clinicClosedDays(targetClinicId?:string):Promise<number[]>{
 const target=targetClinicId||clinicId;
 try{
  const snap=await getDoc(doc(db,`clinics/${target}`));
  const rows=snap.exists()?(snap.data() as {closedDays?:unknown}).closedDays:null;
  return Array.isArray(rows)?rows.filter((n):n is number=>typeof n==='number'&&n>=0&&n<=6):[];
 }catch{return [];}
}
export async function clinicHours(targetClinicId?:string):Promise<{slotMinutes:number;openFrom:string;openTo:string}>{
 const target=targetClinicId||clinicId;
 // The clinic's own document first: it is the schedule the owner edits. The public listing is
 // only a fallback, because a clinic that has not published a card yet still takes bookings.
 try{
  const own=await getDoc(doc(db,`clinics/${target}`));
  if(own.exists()){
   const d=own.data() as {slotMinutes?:unknown;openFrom?:unknown;openTo?:unknown};
   return{slotMinutes:Number(d.slotMinutes)||20,openFrom:String(d.openFrom||'09:00'),openTo:String(d.openTo||'17:00')};
  }
 }catch{/* fall through to the public listing */}
 try{
  const snap=await getDoc(doc(db,`clinicDirectory/${target}`));
  if(snap.exists()){const d=snap.data();return{slotMinutes:Number(d.slotMinutes)||20,openFrom:String(d.openFrom||'09:00'),openTo:String(d.openTo||'17:00')};}
 }catch{/* public directory may not exist yet: fall back to defaults */}
 return {slotMinutes:20,openFrom:'09:00',openTo:'17:00'};
}
// Times the patient can pick: the clinic's open hours minus the slots already taken.
// Slot documents hold no patient data, so listing them is safe for a signed-in visitor.
export async function availableSlots(date:string,targetClinicId?:string,doctorId?:string):Promise<Slot[]>{
 if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))return [];
 const target=targetClinicId||clinicId;
 const doctor=doctorId?await clinicDoctor(target,doctorId):null;
 // The schedule comes from the doctor's own document, which is the one thing about a clinic a
 // patient is allowed to read. Without it there is no schedule to trust, so the picker offers
 // nothing: an empty list is honest, a made-up 09:00-17:00 would put a patient in a closed clinic.
 if(!doctor)return [];
 const {slotMinutes,openFrom,openTo}=doctor;
 const closed=new Set<number>(Array.isArray((doctor as {closedDays?:number[]}).closedDays)?((doctor as {closedDays?:number[]}).closedDays as number[]):[]);
 const [yy,mm,dd]=date.split('-').map(Number);
 if(closed.has(new Date(yy,mm-1,dd).getDay()))return [];
 const [fh,fm]=openFrom.split(':').map(Number);
 const [th,tm]=openTo.split(':').map(Number);
 const [y,m,d]=date.split('-').map(Number);
 const start=new Date(y,m-1,d,fh,fm,0,0).getTime();
 const end=new Date(y,m-1,d,th,tm,0,0).getTime();
 const taken=new Set<string>();
 try{
  const snap=await getDocs(query(collection(db,`${baseFor(target)}/slots`),where('slotAt','>=',start),where('slotAt','<',end)));
  snap.forEach(x=>{const d=x.data() as {doctorId?:string;slotId?:string};if(!doctorId||d.doctorId===doctorId)taken.add(String(d.slotId||x.id));});
 }catch{/* if the list is refused the picker still offers times; the batch write is what enforces uniqueness */}
 const out:Slot[]=[];
 for(let t=start;t<end;t+=slotMinutes*60000){
  if(t<=Date.now())continue;
  const id=slotIdFor(new Date(t));
  if(taken.has(id))continue;
  out.push({id,at:t});
 }
 return out;
}

// ---- booking ----
export type BookingDraft={name:string;phone:string;type:string;date:string;note:string;slotId?:string;slotAt?:number;clinicId?:string;doctorId?:string;doctorName?:string};
// What a visitor typed before signing up survives the sign-in round trip on this device.
export function saveBookingDraft(draft:BookingDraft){try{window.localStorage.setItem(DRAFT_KEY,JSON.stringify(draft));}catch{/* storage full or blocked */}}
export function readBookingDraft():BookingDraft|null{
 try{const raw=window.localStorage.getItem(DRAFT_KEY);if(!raw)return null;const d=JSON.parse(raw) as BookingDraft;return typeof d?.name==='string'?d:null;}catch{return null;}
}
export function clearBookingDraft(){try{window.localStorage.removeItem(DRAFT_KEY);}catch{/* nothing to clear */}}
export async function addPilotBooking(data:BookingDraft,targetClinicId?:string,forPatientUid?:string):Promise<MvpBooking>{
 const target=targetClinicId||data.clinicId||clinicId;
 return pilotAction(async()=>{
  const user=auth.currentUser;if(!user||user.isAnonymous)throw Error('Sign in first');
  // A clinic's staff books for the patient in the conversation: the booking belongs to that
  // patient (createdBy), and the staff member is recorded as the one who acted (lastActor).
  const owner=forPatientUid||user.uid;
  if(data.note.trim())throw Error('No clinical notes in pilot');
  // The patient's own booking always carries their number. A staff booking may rely on the
  // card the clinic already holds for that patient, so no number is typed or shown.
  const needsPhone = !forPatientUid || Boolean(data.phone.trim());
  const phone = needsPhone ? normalizeEgyptianMobile(data.phone) : '';
  if (needsPhone && !phone) throw Error('Phone must be an Egyptian mobile');
  if(!data.slotId||!data.slotAt)throw Error('Pick an appointment time');
  if(!data.doctorId)throw Error('Pick a doctor');
  const ref=doc(collection(db,`${baseFor(target)}/bookings`)),now=Date.now();
  // The price and the commission are decided here, once, from what the clinic holds now:
  // a later price change must never rewrite what an old booking cost or owed.
  // A patient may not read the clinic document (it holds the clinic's phone), so the price comes
  // from the doctor's own document, which any signed-in account may read, and the month count
  // from a public counter that carries nothing else.
  const doctorSnap=await getDoc(doc(db,`${baseFor(target)}/doctors/${data.doctorId}`)).catch(()=>null);
  let pricePiastres=Math.max(0,Math.round(doctorSnap&&doctorSnap.exists()?Number(doctorSnap.data().pricePiastres||0):0));
  if(!pricePiastres){
    // The public card carries the clinic's price for a doctor who has none of their own.
    const cardSnap=await getDoc(doc(db,`doctorDirectory/${target}__${data.doctorId}`)).catch(()=>null);
    if(cardSnap&&cardSnap.exists())pricePiastres=Math.max(0,Math.round(Number(cardSnap.data().pricePiastres||0)));
  }
  const counterRef=doc(db,`clinicCounters/${target}`);
  const counterSnap=await getDoc(counterRef).catch(()=>null);
  const counterData=counterSnap&&counterSnap.exists()?(counterSnap.data() as Record<string,unknown>):{};
  const monthKey=new Date().toISOString().slice(0,7);
  const monthlyIndex=(String(counterData.monthKey||'')===monthKey?Number(counterData.monthCount||0):0)+1;
  const commissionPiastresValue=commissionPiastres(COMMISSION_CONFIG,monthlyIndex,pricePiastres);
  // No approval step: the booking arrives confirmed and takes the next turn from the clinic's
  // counter, which moves in the same batch so two patients cannot take the same number.
  const turnRef=doc(db,`${baseFor(target)}/meta/turnCounter`);
  const turnSnap=await getDoc(turnRef).catch(()=>null);
  const turn=turnSnap&&turnSnap.exists()?Number(turnSnap.data().next||1):1;
  const b:MvpBooking={id:ref.id,name:data.name.trim().slice(0,100),type:data.type,date:data.date,note:'',status:'confirmed',turn,createdBy:owner,createdAt:now,updatedAt:now,lastActor:user.uid,slotId:data.slotId,slotAt:data.slotAt};
  // One batch: the booking, the slot lock that stops a double booking, the contact card
  // that only reception can read, and the PII-free alert the notification worker sees.
  const batch=writeBatch(db);
  batch.set(ref,{id:b.id,name:b.name,type:b.type,date:b.date,note:b.note,status:b.status,turn:b.turn,createdBy:b.createdBy,createdAt:b.createdAt,updatedAt:b.updatedAt,lastActor:b.lastActor,slotId:b.slotId,slotAt:b.slotAt,clinicId:target,doctorId:data.doctorId,doctorName:(data.doctorName||'').slice(0,100),
   pricePiastres,commissionPiastres:commissionPiastresValue,commissionIndex:monthlyIndex,commissionConfig:COMMISSION_CONFIG_VERSION});
  // The counter moves in the same batch as the booking, so the fee a booking owes is decided
  // once and cannot be recomputed later from a different number.
  batch.set(counterRef,{monthKey,monthCount:monthlyIndex,updatedAt:now},{merge:true});
  batch.set(turnRef,{next:turn+1,lastBookingId:ref.id});
  batch.set(doc(db,`${baseFor(target)}/slots/${slotDocId(data.doctorId,data.slotId)}`),{bookingId:ref.id,slotAt:data.slotAt,createdAt:now,doctorId:data.doctorId,slotId:data.slotId});
  if(phone){
   batch.set(doc(db,`${baseFor(target)}/bookings/${ref.id}/private/contact`),{phone,updatedAt:now});
   // The clinic's own record of this patient's number, written once and reused by staff bookings.
   batch.set(doc(db,`${baseFor(target)}/patients/${owner}/private/contact`),{phone,updatedAt:now});
  }
  batch.set(doc(db,`alerts/${ref.id}`),{clinicId:target,bookingId:ref.id,createdAt:now,status:'new',handledAt:null});
  await batch.commit();
  clearBookingDraft();
  return b;
 });
}
async function writeHistory(batch:ReturnType<typeof writeBatch>,id:string,from:string,to:string,turn:number|null,at:number,actor:string,actorRole:string){
 batch.set(doc(db,`${base()}/bookings/${id}/history/${at}`),{at,actor,actorRole,from,to,turn});
}
// ---- the visit lifecycle: arrival, examination, no-show, dispute, cash ----
// The fee is decided by these states, so each transition is a separate, named write with its
// own actor and time. Nothing here edits an amount.
const lifecycle = async (id: string, fields: Record<string, unknown>, keys: string[]) =>
  pilotAction(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw Error('Sign in first');
    const now = Date.now();
    const patch: Record<string, unknown> = { ...fields, updatedAt: now, lastActor: uid };
    keys.forEach((k) => { if (!(k in patch)) patch[k] = fields[k]; });
    await updateDoc(doc(bookings(), id), patch);
  });

/** The patient says they are at the clinic. This protects them from a wrong no-show mark. */
export const markArrived = (id: string) => lifecycle(id, { arrivedAt: Date.now() }, ['arrivedAt']);

/** The clinic says the visit happened. */
export const markExamined = (id: string) => lifecycle(id, { examinedAt: Date.now() }, ['examinedAt']);

/** The clinic says the patient did not come, and says why. Refused when the patient said they arrived. */
export const markNoShow = (id: string, reason: string) => {
  const clean = reason.trim().slice(0, 200);
  if (clean.length < 3) throw Error('اكتب سبب عدم الحضور.');
  return lifecycle(id, { noShowAt: Date.now(), noShowReason: clean }, ['noShowAt', 'noShowReason']);
};

/** A no-show claimed against a patient who said they arrived: it goes to the admin as a dispute. */
export const markDispute = (id: string, reason: string) => {
  const clean = reason.trim().slice(0, 200);
  if (clean.length < 3) throw Error('اكتب سبب الاعتراض.');
  return lifecycle(id, { disputeAt: Date.now(), noShowReason: clean }, ['disputeAt', 'noShowReason']);
};

/** Cash collected at the clinic. Who took it and when is part of the record. */
export const markPaidCash = (id: string, piastres: number) => {
  const amount = Math.max(0, Math.round(piastres));
  return lifecycle(id, { paidAt: Date.now(), paidBy: auth.currentUser?.uid || '', paidPiastres: amount }, ['paidAt', 'paidBy', 'paidPiastres']);
};

// ---- visit events: append-only, one document per fact ----
export type VisitEventDoc = { type: 'arrived' | 'examined' | 'no_show' | 'dispute' | 'paid'; at: number; by: string; role: string; reason?: string; amountPiastres?: number };


/** The events on one visit, oldest first. What happened is appended, never overwritten. */
/** Whether this patient has ever booked at this clinic: the gate on talking to it. */
export async function hasBookedAt(clinicId:string,uid:string):Promise<{booked:boolean;name:string}>{
 if(!clinicId||!uid)return {booked:false,name:''};
 try{
  const snap=await getDocs(query(collection(db,`clinics/${clinicId}/bookings`),where('createdBy','==',uid),limit(1)));
  const row=snap.docs[0]?.data() as {name?:string}|undefined;
  return {booked:!!snap.docs.length,name:String(row?.name||'')};
 }catch{return {booked:false,name:''};}
}

export async function visitEvents(clinicId:string,bookingId:string):Promise<{type:string;at:number;amountPiastres?:number;reason?:string}[]>{
 try{
  const snap=await getDocs(query(collection(db,`clinics/${clinicId}/bookings/${bookingId}/events`),limit(50)));
  return snap.docs.map((d)=>d.data() as {type:string;at:number;amountPiastres?:number;reason?:string}).sort((a,b)=>a.at-b.at);
 }catch{return [];}
}

export async function recordVisitEvent(
  bookingId: string,
  event: { type: VisitEventDoc['type']; reason?: string; amountPiastres?: number },
  // The booking's own clinic: a patient's session clinic is not necessarily where they booked.
  atClinic?: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw Error('Sign in first');
  const role = pilotRole();
  const at = Date.now();
  const payload: Record<string, unknown> = { type: event.type, at, by: user.uid, role };
  if (event.reason) payload.reason = event.reason.trim().slice(0, 200);
  if (typeof event.amountPiastres === 'number') payload.amountPiastres = Math.max(0, Math.round(event.amountPiastres));
  const target = atClinic || clinicId;
  if (!target) throw Error('No clinic for this booking');
  const labels: Record<string, [string, string]> = {
    arrived: ['المريض وصل', 'تم تسجيل وصول المريض في العيادة.'],
    examined: ['تم الكشف', 'سجّلت العيادة أن الكشف تم، وأصبح التقييم متاحاً للمريض.'],
    no_show: ['لم يحضر', 'تم تسجيل أن المريض لم يحضر الموعد.'],
    dispute: ['اعتراض', 'تم تسجيل اعتراض على الزيارة.'],
    paid: ['تحصيل نقدي', 'تم تسجيل تحصيل نقدي على الزيارة.'],
  };
  const eventRef = doc(db, `clinics/${target}/bookings/${bookingId}/events/${at}`);
  const offline = 'لم يصل الطلب إلى السيرفر. الحركة غير محفوظة، حاول مرة أخرى عند عودة الشبكة.';
  requireLine();
  if (event.type !== 'examined') {
    await withTimeout(setDoc(eventRef, payload), offline);
    pushNotice('visit', labels[event.type]?.[0] || 'زيارة', labels[event.type]?.[1] || 'تم تسجيل حركة على الزيارة.');
    return;
  }
  // An examined visit is stamped on the booking itself, in the same batch as its event. The
  // stamp is what the database rules read before they let the patient rate the visit, so a
  // rating can never land on a visit the clinic did not examine.
  const bookingRef = doc(db, `clinics/${target}/bookings/${bookingId}`);
  const snap = await getDoc(bookingRef);
  const row = snap.exists() ? (snap.data() as { status?: string; turn?: number }) : {};
  const status = String(row.status || 'confirmed');
  const batch = writeBatch(db);
  batch.set(eventRef, payload);
  batch.update(bookingRef, { examinedAt: at, updatedAt: at, lastActor: user.uid });
  batch.set(doc(db, `clinics/${target}/bookings/${bookingId}/history/${at}`), {
    at,
    actor: user.uid,
    actorRole: role === 'receptionist' ? 'receptionist' : 'doctor',
    from: status,
    to: status,
    turn: Number(row.turn || 0) || null,
  });
  await withTimeout(batch.commit(), offline);
  pushNotice('visit', labels[event.type]?.[0] || 'زيارة', labels[event.type]?.[1] || 'تم تسجيل حركة على الزيارة.');
}

/** Every visit event for one booking, newest first. */
export function watchVisitEvents(bookingId: string, onRows: (rows: VisitEventDoc[]) => void): () => void {
  return onSnapshot(
    query(collection(db, `${base()}/bookings/${bookingId}/events`), orderBy('at', 'desc'), limit(50)),
    (snap) => onRows(snap.docs.map((d) => d.data() as VisitEventDoc)),
    () => onRows([]),
  );
}

export async function updatePilotBooking(id:string,patch:{status?:string;turn?:number|null}){
 return pilotAction(async()=>{
  const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in first');
  const current=cache.find(x=>x.id===id);if(!current)throw Error('Booking not loaded');
  const now=Date.now();
  const batch=writeBatch(db);
  batch.update(doc(bookings(),id),{...patch,lastActor:uid,updatedAt:now});
  await writeHistory(batch,id,current.status,patch.status||current.status,patch.turn!==undefined?patch.turn:current.turn,now,uid,role);
  await batch.commit();
 });
}
// The patient cancels their own future appointment and the slot goes back on the market.
export async function cancelPilotBooking(id:string){
 return pilotAction(async()=>{
  const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in first');
  const current=cache.find(x=>x.id===id);if(!current)throw Error('Booking not loaded');
  const now=Date.now();
  const batch=writeBatch(db);
  batch.update(doc(bookings(),id),{status:'cancelled',lastActor:uid,updatedAt:now});
  await writeHistory(batch,id,current.status,'cancelled',current.turn,now,uid,'patient');
  if(current.slotId)batch.delete(doc(db,`${base()}/slots/${current.slotId}`));
  await batch.commit();
 });
}
export async function confirmPilot(id:string){return pilotAction(()=>runTransaction(db,async tx=>{
 const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in first');
 const b=doc(bookings(),id),c=doc(db,`${base()}/meta/turnCounter`);
 const bs=await tx.get(b),cs=await tx.get(c);if(!bs.exists()||bs.data().status!=='requested')return;
 const next=cs.exists()?cs.data().next:1,now=Date.now();
 tx.update(b,{status:'confirmed',turn:next,lastActor:uid,updatedAt:now});tx.set(c,{next:next+1,lastBookingId:id});
 tx.set(doc(db,`${base()}/bookings/${id}/history/${now}`),{at:now,actor:uid,actorRole:'receptionist',from:'requested',to:'confirmed',turn:next});
}));}
export async function callPilot(){return pilotAction(async()=>{
 const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in first');
 const rows=(await getDocs(bookings())).docs.map(d=>d.data() as MvpBooking).filter(x=>['confirmed','arrived'].includes(x.status)).sort((a,b)=>(a.turn||0)-(b.turn||0));
 const candidate=rows[0];if(!candidate)return;
 await runTransaction(db,async tx=>{
  const s=doc(db,`${base()}/meta/queueState`),b=doc(bookings(),candidate.id);
  const ss=await tx.get(s),bs=await tx.get(b);
  if(ss.exists()&&ss.data().currentInConsult)return;
  if(!bs.exists()||!['confirmed','arrived'].includes(bs.data().status))throw Error('Queue changed; retry');
  const now=Date.now();
  tx.update(b,{status:'in-consult',lastActor:uid,updatedAt:now});tx.set(s,{currentInConsult:candidate.id});
  tx.set(doc(db,`${base()}/bookings/${candidate.id}/history/${now}`),{at:now,actor:uid,actorRole:'doctor',from:String(bs.data().status),to:'in-consult',turn:bs.data().turn??null});
 });
});}
export async function finishPilot(id:string){return pilotAction(()=>runTransaction(db,async tx=>{
 const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in first');
 const b=doc(bookings(),id),s=doc(db,`${base()}/meta/queueState`);
 const bs=await tx.get(b),ss=await tx.get(s);
 if(!bs.exists()||bs.data().status!=='in-consult')return;
 if(!ss.exists()||ss.data().currentInConsult!==id)throw Error('Room state mismatch');
 const now=Date.now();
 tx.update(b,{status:'done',lastActor:uid,updatedAt:now});tx.set(s,{currentInConsult:null});
 tx.set(doc(db,`${base()}/bookings/${id}/history/${now}`),{at:now,actor:uid,actorRole:'doctor',from:'in-consult',to:'done',turn:bs.data().turn??null});
}));}

// ---- contact cards (reception only) ----
export async function contactPhones(ids:string[]):Promise<Record<string,string>>{
 const out:Record<string,string>={};
 await Promise.all(ids.map(async id=>{
  try{
   const snap=await getDoc(doc(db,`${base()}/bookings/${id}/private/contact`));
   if(snap.exists())out[id]=String(snap.data().phone||'');
  }catch(e){
   // A refused read is not the same as a booking with no number: say which one happened.
   console.warn('patient contact unreadable for booking '+id+':',e instanceof Error?e.message:String(e));
  }
 }));
 return out;
}

// ---- admin: approve clinics, read the directory ----
export type PendingClinic={id:string;name:string;doctorName:string;phone:string;status:string;ownerUid:string;createdAt:number;
 updatedAt:number;specialtyId:string;specialtyCustom:string;governorate:string;center:string;monthCount:number;pricePiastres:number};
export async function listClinics():Promise<PendingClinic[]>{
 const snap=await getDocs(collection(db,'clinics'));
 return snap.docs.map(d=>{
  const x=d.data();
  return {id:String(x.id||d.id),name:String(x.name||''),doctorName:String(x.doctorName||''),phone:String(x.phone||''),status:String(x.status||'active'),ownerUid:String(x.ownerUid||''),createdAt:Number(x.createdAt||0),updatedAt:Number(x.updatedAt||0),specialtyId:String(x.specialtyId||''),specialtyCustom:String(x.specialtyCustom||''),governorate:String(x.governorate||''),center:String(x.center||''),monthCount:Number(x.monthCount||0),pricePiastres:Number(x.pricePiastres||0)};
 });
}
// One approval: the clinic goes active, the owner becomes its doctor, and the owner's
// account gets the pointer the app resolves its clinic and role from. Also the public
// directory entry a visitor searches.
export async function approveClinic(clinic:PendingClinic,specialtyId='other',specialtyCustom='',address='',mapsUrl=''){
 return pilotAction(async()=>{
  const admin=auth.currentUser;if(!admin)throw Error('Sign in first');
  const phone=normalizeEgyptianMobile(clinic.phone);
  if(!phone)throw Error('Phone must be an Egyptian mobile');
  const now=Date.now();
  const batch=writeBatch(db);
  const maps=normalizeMapsUrl(mapsUrl)||'';
  const custom=specialtyId==='other'?specialtyCustom.trim().slice(0,SPECIALTY_CUSTOM_MAX):'';
  batch.set(doc(db,`clinics/${clinic.id}`),{id:clinic.id,name:clinic.name,doctorName:cleanDoctorName(clinic.doctorName),phone,status:'active',ownerUid:clinic.ownerUid,createdAt:clinic.createdAt||now,updatedAt:now,slotMinutes:20,openFrom:'09:00',openTo:'17:00',address:address.trim().slice(0,ADDRESS_MAX),mapsUrl:maps,specialtyId,specialtyCustom:custom});
  batch.set(doc(db,`clinics/${clinic.id}/members/${clinic.ownerUid}`),{role:'doctor'});
  batch.set(doc(db,`users/${clinic.ownerUid}`),{clinicId:clinic.id,role:'doctor',updatedAt:now});
  // The directory document is world-readable, so the clinic mobile stays out of it.
 batch.set(doc(db,`clinicDirectory/${clinic.id}`),{id:clinic.id,name:clinic.name,address:address.trim().slice(0,ADDRESS_MAX),mapsUrl:maps,specialtyId,specialtyCustom:custom,updatedAt:now,slotMinutes:20,openFrom:'09:00',openTo:'17:00'});
  await batch.commit();
 });
}
export type DirectoryEntry={id:string;name:string;specialtyId:string;specialtyCustom:string;address:string;mapsUrl:string;openFrom:string;openTo:string;slotMinutes:number};
export async function listDirectory():Promise<DirectoryEntry[]>{
 try{
  const snap=await getDocs(collection(db,'clinicDirectory'));
  return snap.docs.map(d=>{const x=d.data();return{
   id:String(x.id||d.id),name:String(x.name||''),
   specialtyId:String(x.specialtyId||''),specialtyCustom:String(x.specialtyCustom||''),
   address:String(x.address||''),mapsUrl:String(x.mapsUrl||''),
   openFrom:String(x.openFrom||''),openTo:String(x.openTo||''),slotMinutes:Number(x.slotMinutes||0),
  };});
 }catch{return [];}
}

// A doctor signs up a clinic and starts working in it immediately: the clinic is active, the
// owner is its doctor, and the account pointer is written in the same batch. No approval step,
// no waiting for a human. The public listing is a separate step (publishDirectory).
export async function createClinic(input:ClinicProfileInput):Promise<{id:string;listed:boolean;reason?:string}>{
 const user=auth.currentUser;
 if(!user||user.isAnonymous)throw Error('Sign in first');
 const phone=normalizeEgyptianMobile(input.phone);
 if(!phone)throw Error('Phone must be an Egyptian mobile');
 const maps=normalizeMapsUrl(input.mapsUrl);
 if(maps===null)throw Error('The map link must be a Google Maps https link');
 const id=`clinic-${user.uid.slice(0,10).toLowerCase()}`;
 const now=Date.now();
 const batch=writeBatch(db);
 batch.set(doc(db,`clinics/${id}`),{
  id,name:input.name.trim().slice(0,100),doctorName:cleanDoctorName(input.doctorName).slice(0,100),
  phone,status:'active',ownerUid:user.uid,createdAt:now,updatedAt:now,
  slotMinutes:20,openFrom:'09:00',openTo:'17:00',
  // Money from the first moment: a price the owner can change, and this month's booking count,
  // which decides nothing on its own but is where the counter starts.
  pricePiastres:Math.max(0,Math.round(input.pricePiastres||0)),
  monthKey:new Date().toISOString().slice(0,7),monthCount:0,
  address:input.address.trim().slice(0,ADDRESS_MAX),
  mapsUrl:maps,
  specialtyId:input.specialtyId,
  specialtyCustom:input.specialtyId==='other'?input.specialtyCustom.trim().slice(0,SPECIALTY_CUSTOM_MAX):'',
  ...(input.governorate?{governorate:String(input.governorate).slice(0,32)}:{}),
  ...(input.center?{center:String(input.center).slice(0,32)}:{}),
 });
 batch.set(doc(db,`clinics/${id}/members/${user.uid}`),{role:'doctor'});
 batch.set(doc(db,`users/${user.uid}`),{clinicId:id,role:'doctor',updatedAt:now});
 // The owner is a doctor in their own clinic from the first moment, so the doctor list,
 // the queue and the public doctor card all have someone in them without extra setup.
 batch.set(doc(db,`clinics/${id}/doctors/${user.uid}`),{
  id:user.uid,name:cleanDoctorName(input.doctorName).slice(0,100),
  specialtyId:input.specialtyId,
  specialtyCustom:input.specialtyId==='other'?input.specialtyCustom.trim().slice(0,SPECIALTY_CUSTOM_MAX):'',
  openFrom:'09:00',openTo:'17:00',slotMinutes:20,active:true,memberUid:user.uid,
  // The doctor's own document carries the price, because that is the document a patient's
  // booking may read. The clinic value stays the owner's record of the same number.
  pricePiastres:Math.max(0,Math.round(input.pricePiastres||0)),
  createdAt:now,updatedAt:now,
 });
 await batch.commit();
 window.localStorage.setItem(REQUEST_KEY,id);
 // One step means the clinic is in the directory the moment it is created: publish its own
 // listing and its doctor card now, instead of waiting for a later profile save. If that
 // publish is refused, say so loudly and carry the reason out with the id, so a caller (and a
 // walk) can see it instead of a clinic that quietly never appears.
 const published=await saveClinicProfile({...input,id});
 if(!published.listed){
  const reason=published.reason||'unknown';
  console.error('PUBLISH FAILED: the clinic was created but its public listing did not publish. reason='+reason);
  return {id,listed:false,reason};
 }
 return {id,listed:true};
}

/** What the owner's edit screen loads: the clinic document plus whether it is listed. */
export type LoadedClinicProfile = ClinicProfileInput & {id:string;status:string;listed:boolean};

export async function loadClinicProfile(clinicId:string):Promise<LoadedClinicProfile|null>{
 const snap=await getDoc(doc(db,`clinics/${clinicId}`));
 if(!snap.exists())return null;
 const c=snap.data() as Record<string,unknown>;
 let listed=false;
 try{ listed=(await getDoc(doc(db,`clinicDirectory/${clinicId}`))).exists(); }catch{ listed=false; }
 return {
  id:clinicId,
  name:String(c.name||''),
  doctorName:String(c.doctorName||''),
  phone:String(c.phone||''),
  address:String(c.address||''),
  mapsUrl:String(c.mapsUrl||''),
  specialtyId:String(c.specialtyId||''),
  specialtyCustom:String(c.specialtyCustom||''),
  slotMinutes:Number(c.slotMinutes||20),
  pricePiastres:Number(c.pricePiastres||0),
  openFrom:String(c.openFrom||'09:00'),
  openTo:String(c.openTo||'17:00'),
  closedDays:Array.isArray(c.closedDays)?(c.closedDays as number[]).filter((n)=>typeof n==='number'):[],
  governorate:String(c.governorate||''),
  center:String(c.center||''),
  status:String(c.status||'active'),
  listed,
 };
}

/**
 * The owner saves their clinic: the clinic document always, and the public listing in the same
 * pass while the clinic is active. One save, so the card a patient sees and the facts the rest
 * of the app uses cannot drift apart.
 */
export async function saveClinicProfile(input:ClinicProfileInput & {id:string}):Promise<{listed:boolean;reason?:string}>{
 return pilotAction(async()=>{
  const user=auth.currentUser;if(!user)throw Error('Sign in first');
  const phone=normalizeEgyptianMobile(input.phone);
  if(!phone)throw Error('Phone must be an Egyptian mobile');
  const maps=normalizeMapsUrl(input.mapsUrl);
  if(maps===null)throw Error('The map link must be a Google Maps https link');
  const snap=await getDoc(doc(db,`clinics/${input.id}`));
  if(!snap.exists())throw Error('No clinic');
  const c=snap.data() as Record<string,unknown>;
  if(String(c.ownerUid||'')!==user.uid)throw Error('Not your clinic');
  const now=Date.now();
  const name=input.name.trim().slice(0,100);
  const doctorName=cleanDoctorName(input.doctorName).slice(0,100);
  const address=input.address.trim().slice(0,ADDRESS_MAX);
  const specialtyCustom=input.specialtyId==='other'?input.specialtyCustom.trim().slice(0,SPECIALTY_CUSTOM_MAX):'';
  // The clinic document is the owner's own record: save it on its own, so a public-listing
  // refusal can never make the doctor think their own data was lost.
  await setDoc(doc(db,`clinics/${input.id}`),{
   name,doctorName,phone,address,mapsUrl:maps,specialtyId:input.specialtyId,specialtyCustom,updatedAt:now,
   ...(typeof input.pricePiastres==='number'?{pricePiastres:Math.max(0,Math.round(input.pricePiastres))}:{}),
   ...(typeof input.slotMinutes==='number'?{slotMinutes:input.slotMinutes}:{}),
   ...(input.openFrom?{openFrom:input.openFrom}:{}),
   ...(input.openTo?{openTo:input.openTo}:{}),
   ...(Array.isArray(input.closedDays)?{closedDays:input.closedDays}:{}),
   ...(input.governorate?{governorate:input.governorate}:{}),
   ...(input.center?{center:input.center}:{}),
  },{merge:true});
  // The price a booking records lives on the doctor's document, which patients may read. A
  // doctor with no price of their own takes the clinic's, so every booking sees a real number.
  if(typeof input.pricePiastres==='number'){
   const clinicPrice=Math.max(0,Math.round(input.pricePiastres));
   try{
    const ownerDoctor=doc(db,`clinics/${input.id}/doctors/${user.uid}`);
    await setDoc(ownerDoctor,{pricePiastres:clinicPrice,updatedAt:now},{merge:true});
   }catch(e){console.warn('doctor price not saved:',e);}
  }
  // The schedule lives on the doctor's document as well: the slot picker reads that one.
  if(typeof input.slotMinutes==='number'||input.openFrom||input.openTo||Array.isArray(input.closedDays)){
   try{
    await setDoc(doc(db,`clinics/${input.id}/doctors/${user.uid}`),{
     ...(typeof input.slotMinutes==='number'?{slotMinutes:input.slotMinutes}:{}),
     ...(input.openFrom?{openFrom:input.openFrom}:{}),
     ...(input.openTo?{openTo:input.openTo}:{}),
     ...(Array.isArray(input.closedDays)?{closedDays:input.closedDays}:{}),
     updatedAt:now,
    },{merge:true});
   }catch(e){console.warn('doctor schedule not saved:',e);}
  }
  // Registration is one step: a clinic that is active is listed at once, with no review and no
  // waiting on an email confirmation. Suspension is the only thing that takes it out again.
  const active=String(c.status||'')==='active';
  if(!active){
   // A clinic that is no longer listed must not keep doctor cards in the public directory.
   await unpublishClinicDoctorCards(input.id, []);
   return {listed:false,reason:'inactive'};
  }
  try {
   await setDoc(doc(db,`clinicDirectory/${input.id}`),{
    id:input.id,name,address,mapsUrl:maps,
    specialtyId:input.specialtyId,specialtyCustom,
    slotMinutes:Number(c.slotMinutes||20),openFrom:String(c.openFrom||'09:00'),openTo:String(c.openTo||'17:00'),
    updatedAt:now,
   });
   // One public card per doctor in the clinic, and none for a doctor who was removed or
   // deactivated since the last save.
   const doctors=await listClinicDoctors(input.id);
   await unpublishClinicDoctorCards(input.id, doctors.map((d)=>d.id));
   for(const doctor of doctors){
    await publishDoctorCard({
     id:`${input.id}__${doctor.id}`,doctorId:doctor.id,clinicId:input.id,
     doctorName:doctor.name,specialtyId:doctor.specialtyId,specialtyCustom:doctor.specialtyCustom,
     clinicName:name,address,mapsUrl:maps,openFrom:doctor.openFrom,openTo:doctor.openTo,
     slotMinutes:doctor.slotMinutes,
     // The effective price for this doctor: their own if they have one, otherwise the clinic's.
     pricePiastres:Number((doctor as unknown as {pricePiastres?:number}).pricePiastres||0)||Number(c.pricePiastres||0),
     governorate:String(input.governorate||c.governorate||''),
     center:String(input.center||c.center||''),
    });
   }
   return {listed:true};
  } catch (e) {
   // Say why the public card did not publish instead of pretending it did.
   const reason = e instanceof Error ? e.message.slice(0, 160) : 'unknown';
   console.warn('doctor card publish failed:', reason);
   return { listed: false, reason };
  }
 });
}

/**
 * An admin suspends or reactivates a clinic. Suspending takes its card out of the directory at
 * once; reactivating puts the card back at once, built from the clinic's own record, so the
 * owner does not have to save their profile again to be listed.
 */
export async function setClinicStatus(id:string,status:'active'|'suspended'):Promise<{listed?:boolean;reason?:string}>{
 return pilotAction(async()=>{
  const snap=await getDoc(doc(db,`clinics/${id}`));
  if(!snap.exists())throw Error('No clinic');
  const batch=writeBatch(db);
  batch.update(doc(db,`clinics/${id}`),{status,updatedAt:Date.now()});
  if(status!=='active')batch.delete(doc(db,`clinicDirectory/${id}`));
  await batch.commit();
  if(status!=='active'){
   // A suspended clinic must leave the directory completely: its own card and every doctor
   // card that pointed at it, or the doctors stay listed under a clinic that is stopped.
   await unpublishClinicDoctorCards(id, []);
   return {listed:false,reason:'suspended'};
  }
  return republishClinicCard(id);
 });
}

/** Write a clinic's public card and its doctors' cards from the clinic's own record. */
export async function republishClinicCard(clinicId:string):Promise<{listed:boolean;reason?:string}>{
 try{
  const snap=await getDoc(doc(db,`clinics/${clinicId}`));
  if(!snap.exists())return {listed:false,reason:'no-clinic'};
  const c=snap.data() as Record<string,unknown>;
  const now=Date.now();
  const name=String(c.name||'');
  const address=String(c.address||'');
  const mapsUrl=String(c.mapsUrl||'');
  await setDoc(doc(db,`clinicDirectory/${clinicId}`),{
   id:clinicId,name,address,mapsUrl,
   specialtyId:String(c.specialtyId||''),specialtyCustom:String(c.specialtyCustom||''),
   slotMinutes:Number(c.slotMinutes||20),openFrom:String(c.openFrom||'09:00'),openTo:String(c.openTo||'17:00'),
   updatedAt:now,
   ...(c.governorate?{governorate:String(c.governorate)}:{}),
   ...(c.center?{center:String(c.center)}:{}),
  });
  const doctors=await listClinicDoctors(clinicId);
  await unpublishClinicDoctorCards(clinicId, doctors.map((d)=>d.id));
  for(const doctor of doctors){
   await publishDoctorCard({
    id:`${clinicId}__${doctor.id}`,doctorId:doctor.id,clinicId,
    doctorName:doctor.name,specialtyId:doctor.specialtyId,specialtyCustom:doctor.specialtyCustom,
    clinicName:name,address,mapsUrl,openFrom:doctor.openFrom,openTo:doctor.openTo,
    slotMinutes:doctor.slotMinutes,
    pricePiastres:Number((doctor as unknown as {pricePiastres?:number}).pricePiastres||0)||Number(c.pricePiastres||0),
    governorate:String(c.governorate||''),center:String(c.center||''),
   });
  }
  return {listed:true};
 }catch(e){
  const reason=e instanceof Error?e.message.slice(0,160):'unknown';
  console.error('PUBLISH FAILED: the clinic card could not be written. reason='+reason);
  return {listed:false,reason};
 }
}
export async function requestClinic(input:{name:string;doctorName:string;phone:string}):Promise<string>{
 const user=auth.currentUser;
 if(!user||user.isAnonymous)throw Error('Sign in first');
 const phone=normalizeEgyptianMobile(input.phone);
 if(!phone)throw Error('Phone must be an Egyptian mobile');
 const id=`clinic-${user.uid.slice(0,10).toLowerCase()}`;
 const now=Date.now();
 await setDoc(doc(db,`clinics/${id}`),{
  id,
  name:input.name.trim().slice(0,100),
  doctorName:input.doctorName.trim().slice(0,100),
  phone,
  status:'pending',
  ownerUid:user.uid,
  createdAt:now,
  updatedAt:now,
 });
 window.localStorage.setItem(REQUEST_KEY,id);
 return id;
}
export async function myClinicRequest():Promise<{id:string;status:string;name:string}|null>{
 const user=auth.currentUser;
 if(!user)return null;
 const id=window.localStorage.getItem(REQUEST_KEY);
 if(!id||!validId(id))return null;
 try{
  const snap=await getDoc(doc(db,`clinics/${id}`));
  if(!snap.exists())return null;
  const d=snap.data() as Record<string,unknown>;
  if(d.ownerUid!==user.uid)return null;
  return {id,status:String(d.status||'pending'),name:String(d.name||'')};
 }catch{return null;}
}

/** One doctor of a clinic, by id, or null when the clinic has no such doctor. */
export async function clinicDoctor(targetClinicId: string, doctorId: string): Promise<ClinicDoctor | null> {
  try {
    const snap = await getDoc(doc(db, `${doctorsPath(targetClinicId)}/${doctorId}`));
    return snap.exists() ? (snap.data() as ClinicDoctor) : null;
  } catch {
    return null;
  }
}

export type DoctorEntry = {
  id: string;
  doctorId: string;
  clinicId: string;
  doctorName: string;
  specialtyId: string;
  specialtyCustom: string;
  clinicName: string;
  address: string;
  mapsUrl: string;
  openFrom: string;
  openTo: string;
  slotMinutes: number;
  pricePiastres?: number;
  /** Where the clinic sits, so the patient's list can be ordered by real distance. */
  governorate?: string;
  center?: string;
};

/** The public list: one card per doctor, not per clinic. */
export async function listDoctorDirectory(): Promise<DoctorEntry[]> {
  const snap = await withTimeout(getDocs(collection(db, 'doctorDirectory')), 'تعذّر فتح الدليل الآن. حاول مرة أخرى بعد قليل.');
  return snap.docs.map((d) => d.data() as DoctorEntry).filter((d) => d && d.doctorName);
}

/** Publish one doctor's public card. Called from the owner's verified save. */
export async function publishDoctorCard(entry: DoctorEntry): Promise<void> {
  await setDoc(doc(db, 'doctorDirectory', entry.id), { ...entry, updatedAt: Date.now() });
}

/** Removes the public cards of a clinic whose doctor ids are not in `keep`. */
export async function unpublishClinicDoctorCards(clinicId: string, keep: string[]): Promise<void> {
  try {
    const rows = await listDoctorDirectory();
    for (const row of rows) {
      if (row.clinicId === clinicId && !keep.includes(row.doctorId)) await unpublishDoctorCard(row.id);
    }
  } catch {
    /* the directory may be unreadable for a moment; the next save retries */
  }
}

export async function unpublishDoctorCard(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'doctorDirectory', id));
  } catch {
    /* already gone */
  }
}
