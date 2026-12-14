// Rules gaps: the invariants the proposed ruleset did not hold, and what it does now.
//
// Two groups of expectations:
//   FIXED / CONTROL  the rule now holds the invariant. These are regression tests.
//   OPEN             the rule still allows this. Each one is a finding that needs a decision
//                    or a product change, not a rule tweak I should make on my own.
//
// Run: node qa/pilot/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec \
//        --project demo-ayadati-secure --only firestore 'node qa/pilot/probe-rules-gaps.mjs'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,updateDoc,deleteDoc,collection,writeBatch} from 'firebase/firestore';
import {readFileSync} from 'node:fs';

const ADMIN='admin-uid';
const SERVICE='alerts-uid';
const env=await initializeTestEnvironment({projectId:'demo-ayadati-secure',firestore:{host:'127.0.0.1',port:8081,rules:readFileSync('firestore.rules','utf8')}});
const db=uid=>uid?env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'}}).firestore():env.unauthenticatedContext().firestore();
const verified=uid=>env.authenticatedContext(uid,{email_verified:true,firebase:{sign_in_provider:'password'}}).firestore();

const DAY=86400000;
const future=Date.now()+3*DAY;
const slotId=(at)=>{const d=new Date(at);const p=n=>String(n).padStart(2,'0');return `${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;};
const clinic=(id,owner,status='active')=>({id,name:'عيادة '+id,doctorName:'أحمد '+id,phone:'+201000000001',status,ownerUid:owner,createdAt:1,updatedAt:1,slotMinutes:20,openFrom:'09:00',openTo:'17:00'});
const booking=(id,uid,at)=>({id,name:'مريض تجريبي',type:'new',date:'2026-12-16',note:'',status:'requested',turn:null,createdBy:uid,createdAt:1,updatedAt:1,lastActor:uid,slotId:slotId(at),slotAt:at});
const hist=(at,uid,from,to,turn=null,role='patient')=>({at,actor:uid,actorRole:role,from,to,turn});

let pass=0;const fails=[];
const ok=async(name,p)=>{try{await p;pass++;console.log('PASS',name);}catch(e){fails.push(name);console.log('FAIL',name,'->',String(e.message||e).replace(/\s+/g,' ').slice(0,400));}};

async function book(f,clinicId,id,uid,at){
  const b=writeBatch(f);
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}`),booking(id,uid,at));
  b.set(doc(f,`clinics/${clinicId}/slots/${slotId(at)}`),{bookingId:id,slotAt:at,createdAt:1});
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}/private/contact`),{phone:'+201012345678',updatedAt:1});
  b.set(doc(f,`alerts/${id}`),{clinicId,bookingId:id,createdAt:1,status:'new',handledAt:null});
  return b.commit();
}
// one status change: booking + its history entry in the same batch
async function move(f,clinicId,id,uid,from,to,role,turn=null,extra={}){
  const at=Date.now()+Math.floor(Math.random()*5000);
  const cur=await getDoc(doc(f,`clinics/${clinicId}/bookings/${id}`));
  const b=writeBatch(f);
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}`),{...cur.data(),status:to,turn,updatedAt:at,lastActor:uid,...extra});
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}/history/${at}`),hist(at,uid,from,to,turn,role));
  return {batch:b,at};
}

try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
    const f=c.firestore();
    await setDoc(doc(f,'admins/'+ADMIN),{createdAt:1});
    await setDoc(doc(f,'serviceAccounts/'+SERVICE),{name:'alerts',createdAt:1});
    for(const [id,owner] of [['clinic-a','da'],['clinic-b','db'],['clinic-y','dy']]) await setDoc(doc(f,'clinics/'+id),clinic(id,owner));
    for(const [cl,uid,r] of [['clinic-a','da','doctor'],['clinic-a','ra','receptionist'],['clinic-b','db','doctor'],['clinic-b','rb','receptionist']])
      await setDoc(doc(f,`clinics/${cl}/members/${uid}`),{role:r});
    await setDoc(doc(f,'users/da'),{clinicId:'clinic-a',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'users/db'),{clinicId:'clinic-b',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'clinicDirectory/clinic-a'),{id:'clinic-a',name:'عيادة أ',specialtyId:'internal-medicine',specialtyCustom:'',address:'القاهرة',phone:'+201000000001',updatedAt:1});
    await setDoc(doc(f,'clinics/clinic-b/bookings/b1'),booking('b1','pb',future+DAY));
    await setDoc(doc(f,'clinics/clinic-b/bookings/b1/private/contact'),{phone:'+201012345679',updatedAt:1});
    await setDoc(doc(f,'clinics/clinic-b/slots/'+slotId(future+DAY)),{bookingId:'b1',slotAt:future+DAY,createdAt:1});
  });

  const pa=db('pa'), pb=db('pb'), da=db('da'), ra=db('ra'), admin=db(ADMIN), anon=db(null);
  const at1=future, at2=future+3600000;

  // ---- 1. FIXED: a slot lock cannot be released while its booking is still live ----
  await book(pa,'clinic-a','a1','pa',at1);
  await ok('FIXED a patient cannot delete their own slot lock while the booking stays live',
    assertFails(deleteDoc(doc(pa,`clinics/clinic-a/slots/${slotId(at1)}`))));
  await ok('FIXED a second patient cannot take a time a live booking still holds',
    assertFails(book(pb,'clinic-a','a2','pb',at1)));
  await ok('CONTROL cancelling and releasing the slot in one batch still works',assertSucceeds((async()=>{
    const {batch}=await move(pa,'clinic-a','a1','pa','requested','cancelled','patient');
    batch.delete(doc(pa,`clinics/clinic-a/slots/${slotId(at1)}`));
    return batch.commit();
  })()));
  await ok('CONTROL the freed slot can then be booked by someone else',
    assertSucceeds(book(pb,'clinic-a','a2','pb',at1)));

  // ---- 2. FIXED: the audit trail records the real transition and the real role ----
  await book(pb,'clinic-a','a3','pb',at2);
  await ok('FIXED a receptionist cannot record from=done for a requested booking',assertFails((async()=>{
    const {batch}=await move(ra,'clinic-a','a3','ra','done','confirmed','receptionist',1);
    batch.set(doc(ra,'clinics/clinic-a/meta/turnCounter'),{next:2,lastBookingId:'a3'});
    return batch.commit();
  })()));
  await ok('FIXED a receptionist cannot label their own change actorRole=patient',assertFails((async()=>{
    const {batch}=await move(ra,'clinic-a','a3','ra','requested','confirmed','patient',1);
    batch.set(doc(ra,'clinics/clinic-a/meta/turnCounter'),{next:2,lastBookingId:'a3'});
    return batch.commit();
  })()));
  await ok('CONTROL a receptionist confirming with the true transition and role still works',assertSucceeds((async()=>{
    const {batch}=await move(ra,'clinic-a','a3','ra','requested','confirmed','receptionist',1);
    batch.set(doc(ra,'clinics/clinic-a/meta/turnCounter'),{next:2,lastBookingId:'a3'});
    return batch.commit();
  })()));
  // the doctor "call next" batch, written the way the app writes it
  await ok('CONTROL the doctor moves the queue with actorRole=doctor',assertSucceeds((async()=>{
    const at=Date.now()+6000;
    const cur=await getDoc(doc(da,'clinics/clinic-a/bookings/a3'));
    const b=writeBatch(da);
    b.set(doc(da,'clinics/clinic-a/bookings/a3'),{...cur.data(),status:'in-consult',updatedAt:at,lastActor:'da'});
    b.set(doc(da,'clinics/clinic-a/bookings/a3/history/'+at),hist(at,'da','confirmed','in-consult',1,'doctor'));
    b.set(doc(da,'clinics/clinic-a/meta/queueState'),{currentInConsult:'a3'});
    return b.commit();
  })()));

  // ---- 3. FIXED: a wrong contact number can be corrected ----
  await ok('FIXED a patient can correct their own contact phone',
    assertSucceeds(updateDoc(doc(pb,'clinics/clinic-a/bookings/a3/private/contact'),{phone:'+201012345670',updatedAt:2})));
  await ok('CONTROL another patient cannot correct it',
    assertFails(updateDoc(doc(pa,'clinics/clinic-a/bookings/a3/private/contact'),{phone:'+201012345671',updatedAt:3})));
  await ok('CONTROL a receptionist can correct it',
    assertSucceeds(updateDoc(doc(ra,'clinics/clinic-a/bookings/a3/private/contact'),{phone:'+201012345672',updatedAt:4})));
  await ok('CONTROL nobody can delete a contact card',
    assertFails(deleteDoc(doc(ra,'clinics/clinic-a/bookings/a3/private/contact'))));

  // ---- 4. OPEN: an admin reads patient phone numbers in a clinic they are not staff of ----
  await ok('OPEN an admin reads a patient contact card anywhere',
    assertSucceeds(getDoc(doc(admin,'clinics/clinic-b/bookings/b1/private/contact'))));

  // ---- 5. FIXED: the owner edits their own clinic, but not its status ----
  await ok('FIXED a clinic owner can update their own clinic document',
    assertSucceeds(updateDoc(doc(da,'clinics/clinic-a'),{name:'اسم جديد',updatedAt:2})));
  await ok('CONTROL a clinic owner cannot change the clinic status',
    assertFails(updateDoc(doc(da,'clinics/clinic-a'),{status:'suspended',updatedAt:3})));
  await ok('CONTROL another clinic owner cannot edit it',
    assertFails(updateDoc(doc(db('db'),'clinics/clinic-a'),{name:'x',updatedAt:4})));

  // ---- 6. FIXED: a public card is typed and capped ----
  await ok('FIXED a card with an empty name and an object as the address is refused',
    assertFails(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),{
      id:'clinic-a',name:'',specialty:{a:'b'},address:{nested:{deep:'x'.repeat(2000)}},phone:'+201000000001',updatedAt:2})));
  await ok('CONTROL a well formed card is accepted',
    assertSucceeds(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),{id:'clinic-a',name:'عيادة أ',specialtyId:'internal-medicine',specialtyCustom:'',address:'القاهرة',phone:'+201000000001',updatedAt:2})));
  await ok('CONTROL an over long address is refused',
    assertFails(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),{id:'clinic-a',name:'عيادة أ',address:'x'.repeat(201),phone:'+201000000001',updatedAt:3})));

  // ---- 7. FIXED: membership documents have a shape ----
  await ok('FIXED a membership with extra fields is refused',
    assertFails(setDoc(doc(db('dy'),'clinics/clinic-y/members/dy'),{role:'doctor',displayName:'anything',isOwner:true})));
  await ok('CONTROL a plain membership is accepted',
    assertSucceeds(setDoc(doc(db('dy'),'clinics/clinic-y/members/dy'),{role:'doctor'})));

  // ---- 8. FIXED: a slot document no longer carries the booker's account id ----
  await ok('FIXED a slot listing exposes no account id',(async()=>{
    const snap=await getDocs(collection(pa,'clinics/clinic-b/slots'));
    if(snap.empty)throw Error('no slots to inspect');
    snap.forEach(d=>{
      const keys=Object.keys(d.data()).sort().join(',');
      if(keys!=='bookingId,createdAt,slotAt')throw Error('unexpected slot fields: '+keys);
    });
  })());
  await ok('CONTROL the patient who holds the slot can still release it on cancel',assertSucceeds((async()=>{
    const at=Date.now()+15000;
    const b=writeBatch(pb);
    const cur=await getDoc(doc(pb,'clinics/clinic-a/bookings/a2'));
    b.set(doc(pb,'clinics/clinic-a/bookings/a2'),{...cur.data(),status:'cancelled',updatedAt:at,lastActor:'pb'});
    b.set(doc(pb,'clinics/clinic-a/bookings/a2/history/'+at),hist(at,'pb','requested','cancelled',null,'patient'));
    b.delete(doc(pb,`clinics/clinic-a/slots/${cur.data().slotId}`));
    return b.commit();
  })()));
  await ok('CONTROL another patient cannot release it',assertFails((async()=>{
    const at=Date.now()+18000;
    const b=writeBatch(pa);
    const cur=await getDoc(doc(pa,'clinics/clinic-a/bookings/a2'));
    b.set(doc(pa,'clinics/clinic-a/bookings/a2'),{...cur.data(),status:'no-show',updatedAt:at,lastActor:'pa'});
    b.delete(doc(pa,`clinics/clinic-a/slots/${cur.data().slotId}`));
    return b.commit();
  })()));

  // ---- 9. OPEN: an admin can set any status and any turn ----
  await ok('OPEN an admin sets a booking to confirmed with turn 999',assertSucceeds((async()=>{
    const at=Date.now()+900;
    const cur=await getDoc(doc(admin,'clinics/clinic-b/bookings/b1'));
    const b=writeBatch(admin);
    b.set(doc(admin,'clinics/clinic-b/bookings/b1'),{...cur.data(),status:'confirmed',turn:999,updatedAt:at,lastActor:ADMIN});
    b.set(doc(admin,'clinics/clinic-b/bookings/b1/history/'+at),hist(at,ADMIN,'requested','confirmed',999,'admin'));
    return b.commit();
  })()));

  // ---- 10. FIXED: the account pointer must name a real clinic and a role it holds ----
  await ok('FIXED an admin cannot point an account at a clinic that does not exist',
    assertFails(setDoc(doc(admin,'users/pz'),{clinicId:'no-such-clinic',role:'receptionist',updatedAt:1})));
  await ok('FIXED an admin cannot point an account at a role it does not hold',
    assertFails(setDoc(doc(admin,'users/pb'),{clinicId:'clinic-a',role:'receptionist',updatedAt:1})));

  // ---- 11. FIXED: suspension takes the public listing with it ----
  await ok('FIXED suspending a clinic without removing its listing is refused',
    assertFails(setDoc(doc(admin,'clinics/clinic-a'),{...clinic('clinic-a','da','suspended'),updatedAt:Date.now()})));
  await ok('FIXED suspension removes the listing in the same write',assertSucceeds((async()=>{
    const b=writeBatch(admin);
    b.set(doc(admin,'clinics/clinic-a'),{...clinic('clinic-a','da','suspended'),updatedAt:Date.now()});
    b.delete(doc(admin,'clinicDirectory/clinic-a'));
    return b.commit();
  })()));
  await ok('FIXED the listing is gone',(async()=>{const snap=await getDoc(doc(anon,'clinicDirectory/clinic-a'));if(snap.exists())throw Error('the listing is still there');})());
  await ok('FIXED a suspended clinic owner cannot republish the listing',
    assertFails(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),{id:'clinic-a',name:'عيادة أ',phone:'+201000000001',updatedAt:Date.now()})));
  await ok('CONTROL a suspended clinic cannot take a new booking',
    assertFails(book(pa,'clinic-a','a4','pa',future+5*DAY)));

  // ---- 12. controls that must keep holding ----
  await ok('CONTROL a receptionist cannot read another clinic contact card',
    assertFails(getDoc(doc(ra,'clinics/clinic-b/bookings/b1/private/contact'))));
  await ok('CONTROL a patient cannot read another patient booking',
    assertFails(getDoc(doc(pa,'clinics/clinic-a/bookings/a3'))));
  await ok('CONTROL a doctor cannot read the contact card',
    assertFails(getDoc(doc(da,'clinics/clinic-a/bookings/a3/private/contact'))));
} finally {
  await env.cleanup();
}
console.log(`\n${pass} passed, ${fails.length} failed`);
if(fails.length)console.log('FAILED:',fails.join(' | '));
if(fails.length)process.exitCode=1;
