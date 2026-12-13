import {onAuthStateChanged} from 'firebase/auth';
import {collection,doc,getDoc,getDocFromServer,getDocs,onSnapshot,query,where,setDoc,updateDoc,runTransaction} from 'firebase/firestore';
import {auth,db} from './firebase';
import type {MvpBooking} from './devSync';
export const PILOT = import.meta.env.VITE_SECURE_PILOT === 'true';
export const DEFAULT_CLINIC = 'pilot-clinic-1';
const REQUEST_KEY = 'ayadati.clinicRequest';
const validId = (v: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(v);
// The clinic this session works on. Resolved per signed-in user: the clinic the admin
// assigned in users/{uid}, else the clinic in a ?clinic= link, else the pending clinic
// this account asked for, else the legacy pilot clinic.
let clinicId = DEFAULT_CLINIC;
export const pilotClinicId = () => clinicId;
const base = () => `clinics/${clinicId}`;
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
let cache:MvpBooking[]=[], role='patient', stop=()=>{}, error='', generation=0, ready=false, pendingWrites=false;
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(f=>f());
export const pilotBookings=()=>[...cache];
export const pilotRole=()=>role;
export const pilotError=()=>error;
export const pilotReady=()=>ready;
export const pilotPendingWrites=()=>pendingWrites;
export const pilotSubscribe=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);}};
export const ownPilotBooking=()=>cache.filter(x=>x.createdBy===auth.currentUser?.uid).sort((a,b)=>b.createdAt-a.createdAt)[0]||null;
export const pilotLastId=()=>ownPilotBooking()?.id||null;
export async function loadPilotRole(uid:string){
 // Resolve the clinic first: the role lives in clinics/{clinicId}/members/{uid}, and both
 // the auth context and the bookings subscription must agree on which clinic this is.
 clinicId=await resolveClinic(uid);
 const snap=await getDocFromServer(doc(db,`${base()}/members/${uid}`));
 const value=snap.exists()?snap.data().role:'patient';
 return ['doctor','receptionist'].includes(value)?value:'patient';
}
export async function pilotAction<T>(fn:()=>Promise<T>):Promise<T>{
 const current=generation;error='';emit();try{return await fn();}catch(e){if(current===generation){error='التغيير ما اتحفظش. حدّث الصفحة وراجع الحالة، وبعدين حاول تاني لو لسه محتاج. مفيش تأكيد نجاح قبل الحفظ.';emit();}throw e;}
}
if(PILOT) onAuthStateChanged(auth,async user=>{
 const current=++generation;stop();cache=[];role='patient';error='';ready=false;pendingWrites=false;emit();
 if(!user)return;
 try {
  const uid=user.uid; clinicId=await resolveClinic(uid); const nextRole=await loadPilotRole(uid);
  if(current!==generation||auth.currentUser?.uid!==uid)return;
  role=nextRole;
  const source=role==='patient'?query(bookings(),where('createdBy','==',uid)):bookings();
  stop=onSnapshot(source,{includeMetadataChanges:true},s=>{if(current!==generation||auth.currentUser?.uid!==uid)return;cache=s.docs.map(x=>x.data() as MvpBooking);ready=true;pendingWrites=s.metadata.hasPendingWrites;emit();},()=>{if(current!==generation)return;cache=[];ready=false;pendingWrites=false;error='تعذر تحميل الحجوزات. البيانات مش متاحة من الجهاز ده حاليًا.';emit();});
  emit();
 } catch {if(current!==generation)return;error='تعذر التحقق من صلاحية الحساب. مش هنعرض بيانات عيادة.';emit();}
});
export async function addPilotBooking(data:{name:string;phone:string;type:string;date:string;note:string}):Promise<MvpBooking>{
 return pilotAction(async()=>{
  const user=auth.currentUser;if(!user||user.isAnonymous)throw Error('Sign in first');
  if(data.note.trim())throw Error('No clinical notes in fake pilot');
  const ref=doc(bookings()),now=Date.now();
  const b:MvpBooking={...data,note:'',id:ref.id,status:'requested',turn:null,createdBy:user.uid,createdAt:now,updatedAt:now};
  await setDoc(ref,b);return b;
 });
}
export async function updatePilotBooking(id:string,patch:Partial<Pick<MvpBooking,'status'|'turn'>>){
 return pilotAction(()=>updateDoc(doc(bookings(),id),{...patch,updatedAt:Date.now()}));
}
export async function confirmPilot(id:string){return pilotAction(()=>runTransaction(db,async tx=>{
 const b=doc(bookings(),id),c=doc(db,`${base()}/meta/turnCounter`);
 const bs=await tx.get(b),cs=await tx.get(c);if(!bs.exists()||bs.data().status!=='requested')return;
 const next=cs.exists()?cs.data().next:1;
 tx.update(b,{status:'confirmed',turn:next,updatedAt:Date.now()});tx.set(c,{next:next+1,lastBookingId:id});
}));}
export async function callPilot(){return pilotAction(async()=>{
 const rows=(await getDocs(bookings())).docs.map(d=>d.data() as MvpBooking).filter(x=>['confirmed','arrived'].includes(x.status)).sort((a,b)=>(a.turn||0)-(b.turn||0));
 const candidate=rows[0];if(!candidate)return;
 await runTransaction(db,async tx=>{
  const s=doc(db,`${base()}/meta/queueState`),b=doc(bookings(),candidate.id);
  const ss=await tx.get(s),bs=await tx.get(b);
  if(ss.exists()&&ss.data().currentInConsult)return;
  if(!bs.exists()||!['confirmed','arrived'].includes(bs.data().status))throw Error('Queue changed; retry');
  tx.update(b,{status:'in-consult',updatedAt:Date.now()});tx.set(s,{currentInConsult:candidate.id});
 });
});}
export async function finishPilot(id:string){return pilotAction(()=>runTransaction(db,async tx=>{
 const b=doc(bookings(),id),s=doc(db,`${base()}/meta/queueState`);
 const bs=await tx.get(b),ss=await tx.get(s);
 if(!bs.exists()||bs.data().status!=='in-consult')return;
 if(!ss.exists()||ss.data().currentInConsult!==id)throw Error('Room state mismatch');
 tx.update(b,{status:'done',updatedAt:Date.now()});tx.set(s,{currentInConsult:null});
}));}

// A doctor asks for a clinic. The rules only accept a pending record owned by the caller;
// the admin approves it from the console (membership + users pointer + status active).
export async function requestClinic(input:{name:string;doctorName:string;phone:string}):Promise<string>{
 const user=auth.currentUser;
 if(!user||user.isAnonymous)throw Error('Sign in first');
 const id=`clinic-${user.uid.slice(0,10).toLowerCase()}`;
 const now=Date.now();
 await setDoc(doc(db,`clinics/${id}`),{
  id,
  name:input.name.trim().slice(0,100),
  doctorName:input.doctorName.trim().slice(0,100),
  phone:input.phone.trim(),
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
