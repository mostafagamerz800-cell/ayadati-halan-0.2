// Rules v3: the hardened model from the audit (admin scoping, alert queue, lastActor +
// history, contact privacy, real phone numbers, patient cancel, slot locks, directory).
// Run: node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec \
//        --project demo-ayadati-secure --only firestore 'node qa/pilot/test-rules-v3.mjs'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,collection,query,where,writeBatch} from 'firebase/firestore';
import {readFileSync} from 'node:fs';

const ADMIN='admin-uid';
const SERVICE='alerts-uid';
const env=await initializeTestEnvironment({projectId:'demo-ayadati-secure',firestore:{host:'127.0.0.1',port:8081,rules:readFileSync('firestore.rules','utf8')}});
const db=uid=>uid?env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'}}).firestore():env.unauthenticatedContext().firestore();

const DAY=86400000;
const future=Date.now()+3*DAY;
const past=Date.now()-3*DAY;
const slotId=(at)=>{const d=new Date(at);const p=n=>String(n).padStart(2,'0');return `${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;};
const clinic=(id,owner,status='active')=>({id,name:'عيادة '+id,doctorName:'أحمد '+id,phone:'+201000000001',status,ownerUid:owner,createdAt:1,updatedAt:1,slotMinutes:20,openFrom:'09:00',openTo:'17:00'});
const booking=(id,uid,at)=>({id,name:'مريض تجريبي',type:'new',date:'2026-12-16',note:'',status:'requested',turn:null,createdBy:uid,createdAt:1,updatedAt:1,lastActor:uid,slotId:slotId(at),slotAt:at});
const hist=(at,uid,from,to,turn=null)=>({at,actor:uid,actorRole:'patient',from,to,turn});

let pass=0;const fails=[];
const ok=async(name,p)=>{try{await p;pass++;console.log('PASS',pass,name);}catch(e){fails.push(name);console.log('FAIL',name,'->',String(e.message||e).split('\n')[0]);}};

// A patient books: booking + slot + contact + alert in one batch.
async function book(f,clinicId,id,uid,at,phone='+201012345678'){
  const b=writeBatch(f);
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}`),booking(id,uid,at));
  b.set(doc(f,`clinics/${clinicId}/slots/${slotId(at)}`),{bookingId:id,slotAt:at,createdAt:1});
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}/private/contact`),{phone,updatedAt:1});
  b.set(doc(f,`alerts/${id}`),{clinicId,bookingId:id,createdAt:1,status:'new',handledAt:null});
  return b.commit();
}
// A status change: booking update + history entry in one batch.
async function move(f,clinicId,id,uid,from,to,extra={}){
  const at=Date.now()+Math.floor(Math.random()*1000);
  const b=writeBatch(f);
  const cur=await getDoc(doc(f,`clinics/${clinicId}/bookings/${id}`));
  const data={...cur.data(),status:to,updatedAt:at,lastActor:uid,...extra};
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}`),data);
  b.set(doc(f,`clinics/${clinicId}/bookings/${id}/history/${at}`),hist(at,uid,from,to,data.turn));
  return b.commit();
}

try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
    const f=c.firestore();
    await setDoc(doc(f,'admins/'+ADMIN),{createdAt:1});
    await setDoc(doc(f,'serviceAccounts/'+SERVICE),{name:'alerts',createdAt:1});
    await setDoc(doc(f,'clinics/clinic-a'),clinic('clinic-a','da'));
    await setDoc(doc(f,'clinics/clinic-b'),clinic('clinic-b','db'));
    await setDoc(doc(f,'clinics/clinic-p'),clinic('clinic-p','dp','pending'));
    for(const [cl,uid,r] of [['clinic-a','da','doctor'],['clinic-a','ra','receptionist'],['clinic-b','db','doctor'],['clinic-b','rb','receptionist']])
      await setDoc(doc(f,`clinics/${cl}/members/${uid}`),{role:r});
    await setDoc(doc(f,'users/da'),{clinicId:'clinic-a',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'users/db'),{clinicId:'clinic-b',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'clinicDirectory/clinic-a'),{id:'clinic-a',name:'عيادة أ',specialtyId:'internal-medicine',specialtyCustom:'',address:'القاهرة',phone:'+201000000001',updatedAt:1});
    // one existing booking per clinic, made through the back door
    const at=future+DAY;
    await setDoc(doc(f,'clinics/clinic-a/bookings/a1'),booking('a1','pa',at));
    await setDoc(doc(f,'clinics/clinic-a/slots/'+slotId(at)),{bookingId:'a1',uid:'pa',slotAt:at,createdAt:1});
    await setDoc(doc(f,'clinics/clinic-a/bookings/a1/private/contact'),{phone:'+201012345678',updatedAt:1});
    await setDoc(doc(f,'clinics/clinic-b/bookings/b1'),booking('b1','pb',future+2*DAY));
    await setDoc(doc(f,'alerts/a1'),{clinicId:'clinic-a',bookingId:'a1',createdAt:1,status:'new',handledAt:null});
  });

  const admin=db(ADMIN),svc=db(SERVICE),da=db('da'),ra=db('ra'),pa=db('pa'),pb=db('pb'),dp=db('dp'),anon=db(null),dbB=db('db');

  // ---- 1. admin scope: per collection, never the whole database ----
  await ok('admin lists clinics',assertSucceeds(getDocs(collection(admin,'clinics'))));
  await ok('admin reads bookings in both clinics',Promise.all([getDocs(collection(admin,'clinics/clinic-a/bookings')),getDocs(collection(admin,'clinics/clinic-b/bookings'))]));
  await ok('admin lists users',assertSucceeds(getDocs(collection(admin,'users'))));
  await ok('admin cannot read arbitrary collection',assertFails(getDoc(doc(admin,'adminConsole/marketing'))));
  await ok('admin cannot read an unrelated doc',assertFails(getDoc(doc(admin,'random/thing'))));
  await ok('doctor cannot read admins list',assertFails(getDoc(doc(da,'admins/'+ADMIN))));
  await ok('nobody can grant themselves admin',assertFails(setDoc(doc(da,'admins/da'),{createdAt:1})));
  await ok('nobody can grant themselves service access',assertFails(setDoc(doc(da,'serviceAccounts/da'),{name:'x',createdAt:1})));

  // ---- 2. alerts worker: queue only, never patient bookings ----
  await ok('service reads the alert queue',assertSucceeds(getDocs(collection(svc,'alerts'))));
  await ok('service cannot read clinic bookings',assertFails(getDocs(collection(svc,'clinics/clinic-a/bookings'))));
  await ok('service marks an alert handled',assertSucceeds(setDoc(doc(svc,'alerts/a1'),{clinicId:'clinic-a',bookingId:'a1',createdAt:1,status:'sent',handledAt:2})));
  await ok('service cannot rewrite alert fields',assertFails(setDoc(doc(svc,'alerts/a1'),{clinicId:'clinic-b',bookingId:'a1',createdAt:1,status:'sent',handledAt:3})));
  await ok('doctor cannot read the alert queue',assertFails(getDocs(collection(da,'alerts'))));

  // ---- 3. booking a real slot ----
  await ok('patient books a future slot (batch)',assertSucceeds(book(pa,'clinic-a','a2','pa',future+5*DAY)));
  await ok('the same slot cannot be booked twice',assertFails(book(pb,'clinic-a','a3','pb',future+5*DAY)));
  await ok('a booking without its slot lock is refused',assertFails((async()=>{const f=pa;const b=writeBatch(f);b.set(doc(f,'clinics/clinic-a/bookings/a4'),booking('a4','pa',future+6*DAY));b.set(doc(f,'clinics/clinic-a/bookings/a4/private/contact'),{phone:'+201012345678',updatedAt:1});return b.commit();})()));
  await ok('a synthetic 010000000NN phone is refused',assertFails(book(pa,'clinic-a','a5','pa',future+7*DAY,'01000000001')));
  await ok('a real mobile is accepted',assertSucceeds(book(pa,'clinic-a','a6','pa',future+8*DAY,'+201512345678')));
  await ok('a past slot cannot be booked',assertFails(book(pa,'clinic-a','a7','pa',past)));
  await ok('a booking in a pending clinic is refused',assertFails(book(dp,'clinic-p','p1','dp',future+9*DAY)));
  await ok('a booking cannot name another creator',assertFails((async()=>{const f=pa;const b=writeBatch(f);const rec={...booking('a8','pb',future+10*DAY)};b.set(doc(f,'clinics/clinic-a/bookings/a8'),rec);b.set(doc(f,'clinics/clinic-a/slots/'+slotId(future+10*DAY)),{bookingId:'a8',slotAt:future+10*DAY,createdAt:1});b.set(doc(f,'clinics/clinic-a/bookings/a8/private/contact'),{phone:'+201012345678',updatedAt:1});return b.commit();})()));

  for(const [index,phone] of ['+201012345678','+201112345678','+201212345678','+201512345678'].entries())
    await ok(`accepts canonical mobile ${index+1}`,assertSucceeds(book(pa,'clinic-a',`mobile-${index}`,'pa',future+(20+index)*DAY,phone)));
  for(const [index,phone] of ['+20223456789','+201312345678','+20101234567','+2010123456789','00201012345678','+20 1012345678','+2001012345678'].entries())
    await ok(`rejects invalid or noncanonical mobile ${index+1}`,assertFails(book(pa,'clinic-a',`invalid-mobile-${index}`,'pa',future+(30+index)*DAY,phone)));
  await ok('clinic registration still requires a canonical Egyptian mobile',assertFails(setDoc(doc(dp,'clinics/invalid-phone'),{...clinic('invalid-phone','dp'),'phone':'+20223456789'})));
  await ok('directory cannot publish a landline as a mobile',assertFails(setDoc(doc(admin,'clinicDirectory/invalid-phone'),{id:'invalid-phone',name:'Test',phone:'+20223456789',updatedAt:1})));

  // ---- 4. contact privacy ----
  await ok('receptionist reads the contact card',assertSucceeds(getDoc(doc(ra,'clinics/clinic-a/bookings/a1/private/contact'))));
  await ok('doctor cannot read the contact card',assertFails(getDoc(doc(da,'clinics/clinic-a/bookings/a1/private/contact'))));
  await ok('doctor cannot list contact cards',assertFails(getDocs(collection(da,'clinics/clinic-a/bookings/a1/private'))));
  await ok('patient reads own contact card',assertSucceeds(getDoc(doc(pa,'clinics/clinic-a/bookings/a1/private/contact'))));
  await ok('other patient cannot read the contact card',assertFails(getDoc(doc(pb,'clinics/clinic-a/bookings/a1/private/contact'))));
  await ok('a receptionist can correct a contact card',assertSucceeds(setDoc(doc(ra,'clinics/clinic-a/bookings/a1/private/contact'),{phone:'+201099999999',updatedAt:2})));
  await ok('a doctor cannot edit a contact card',assertFails(setDoc(doc(da,'clinics/clinic-a/bookings/a1/private/contact'),{phone:'+201099999998',updatedAt:3})));

  // ---- 5. attribution: every change names its actor and leaves a trail ----
  await ok('a change without lastActor is refused',assertFails(setDoc(doc(ra,'clinics/clinic-a/bookings/a1'),{...booking('a1','pa',future+DAY),status:'confirmed',turn:1,updatedAt:5})));
  await ok('receptionist confirms with history',assertSucceeds((async()=>{const f=ra;const at=Date.now()+5000;const b=writeBatch(f);b.set(doc(f,'clinics/clinic-a/bookings/a1'),{...booking('a1','pa',future+DAY),status:'confirmed',turn:1,updatedAt:at,lastActor:'ra'});b.set(doc(f,'clinics/clinic-a/bookings/a1/history/'+at),{at,actor:'ra',actorRole:'receptionist',from:'requested',to:'confirmed',turn:1});b.set(doc(f,'clinics/clinic-a/meta/turnCounter'),{next:2,lastBookingId:'a1'});return b.commit();})()));
  await ok('a change without a history entry is refused',assertFails((async()=>{const f=ra;const at=Date.now()+9000;const b=writeBatch(f);b.set(doc(f,'clinics/clinic-a/bookings/a1'),{...booking('a1','pa',future+DAY),status:'arrived',turn:1,updatedAt:at,lastActor:'ra'});return b.commit();})()));
  await ok('history is append only',assertFails(setDoc(doc(ra,'clinics/clinic-a/bookings/a1/history/1'),{at:1,actor:'ra',actorRole:'receptionist',from:'requested',to:'confirmed',turn:1})));
  await ok('the doctor can read the history',assertSucceeds(getDocs(collection(da,'clinics/clinic-a/bookings/a1/history'))));
  await ok('another patient cannot read the history',assertFails(getDocs(collection(pb,'clinics/clinic-a/bookings/a1/history'))));
  await ok('a doctor cannot change another clinic booking',assertFails(move(dbB,'clinic-a','a1','db','confirmed','arrived')));

  // ---- 6. the patient cancels their own appointment ----
  await ok('patient cancels own future booking',assertSucceeds(move(pa,'clinic-a','a2','pa','requested','cancelled')));
  await ok('patient cannot cancel a booking already cancelled',assertFails(move(pa,'clinic-a','a2','pa','cancelled','cancelled')));
  await ok('patient cannot mark their own booking arrived',assertFails(move(pa,'clinic-a','a6','pa','requested','arrived')));

  // ---- 7. privacy of the queue ----
  await ok('patient cannot list the clinic queue',assertFails(getDocs(collection(pa,'clinics/clinic-a/bookings'))));
  await ok('patient reads own booking only via own query',assertSucceeds(getDocs(query(collection(pa,'clinics/clinic-a/bookings'),where('createdBy','==','pa')))));
  await ok('doctor cannot read another clinic booking',assertFails(getDoc(doc(da,'clinics/clinic-b/bookings/b1'))));

  // ---- 8. directory and content ----
  await ok('a visitor reads the clinic directory',assertSucceeds(getDocs(collection(anon,'clinicDirectory'))));
  await ok('a visitor cannot write the directory',assertFails(setDoc(doc(anon,'clinicDirectory/clinic-z'),{id:'clinic-z',name:'x',updatedAt:1})));
  await ok('a clinic owner writes own content',assertSucceeds(setDoc(doc(da,'clinics/clinic-a/content/home'),{title:'عيادة أ',updatedAt:1})));
  await ok('a visitor reads clinic content',assertSucceeds(getDoc(doc(anon,'clinics/clinic-a/content/home'))));
  await ok('another clinic owner cannot write it',assertFails(setDoc(doc(dbB,'clinics/clinic-a/content/home'),{title:'x',updatedAt:2})));

  // ---- 9. no approval gate: a doctor starts working immediately ----
  const selfSignup=async(f,uid,clinicId)=>{
    const b=writeBatch(f);
    b.set(doc(f,`clinics/${clinicId}`),clinic(clinicId,uid,'active'));
    b.set(doc(f,`clinics/${clinicId}/members/${uid}`),{role:'doctor'});
    b.set(doc(f,`users/${uid}`),{clinicId,role:'doctor',updatedAt:1});
    return b.commit();
  };
  await ok('a doctor signs up an active clinic with no approval',assertSucceeds(selfSignup(dp,'dp','clinic-dp2')));
  await ok('a doctor cannot create a clinic owned by someone else',assertFails(setDoc(doc(dp,'clinics/clinic-z'),clinic('clinic-z','other','active'))));
  await ok('a doctor cannot make themselves staff in another clinic',assertFails(setDoc(doc(dp,'clinics/clinic-a/members/dp'),{role:'doctor'})));
  await ok('a doctor cannot point their account at another clinic',assertFails(setDoc(doc(dp,'users/dp'),{clinicId:'clinic-a',role:'doctor',updatedAt:3})));
  await ok('admin suspends a clinic (oversight)',assertSucceeds(setDoc(doc(admin,'clinics/clinic-dp2'),clinic('clinic-dp2','dp','suspended'))));
  // ---- 10. the public listing needs a confirmed email, the portal does not ----
  const verified=(uid)=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'},email_verified:true}).firestore();
  const unverified=db('da'); // owns clinic-a, email not confirmed in this context
  const entryA={id:'clinic-a',name:'عيادة أ',specialtyId:'internal-medicine',specialtyCustom:'',address:'القاهرة',phone:'+201000000001',updatedAt:1};
  await ok('an unconfirmed email cannot list the clinic publicly',assertFails(setDoc(doc(unverified,'clinicDirectory/clinic-a'),entryA)));
  await ok('a confirmed email lists the clinic publicly',assertSucceeds(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),entryA)));
  await ok('a doctor cannot list a clinic they do not own',assertFails(setDoc(doc(verified('da'),'clinicDirectory/clinic-p'),{...entryA,id:'clinic-p'})));
  await ok('an admin lists any clinic',assertSucceeds(setDoc(doc(admin,'clinicDirectory/clinic-p'),{...entryA,id:'clinic-p'})));
  // ---- 11. suspension takes the public listing with it ----
  await ok('suspending a clinic without removing its listing is refused',assertFails(setDoc(doc(admin,'clinics/clinic-a'),clinic('clinic-a','da','suspended'))));
  await ok('suspending and removing the listing in one batch works',assertSucceeds((async()=>{const b=writeBatch(admin);b.set(doc(admin,'clinics/clinic-a'),clinic('clinic-a','da','suspended'));b.delete(doc(admin,'clinicDirectory/clinic-a'));return b.commit();})()));
  await ok('the listing is gone once the clinic is suspended',(async()=>{const snap=await getDoc(doc(anon,'clinicDirectory/clinic-a'));if(snap.exists())throw Error('the clinic is still listed');})());
  await ok('a suspended clinic owner cannot republish the listing',assertFails(setDoc(doc(verified('da'),'clinicDirectory/clinic-a'),entryA)));

  // ---- 12. the clinic profile: address, map link, specialty ----
  await ok('a clinic signup with a bad map link is refused',assertFails(setDoc(doc(db('dz'),'clinics/clinic-dz'),{...clinic('clinic-dz','dz','active'),address:'الجيزة',mapsUrl:'not a link',specialtyId:'internal-medicine',specialtyCustom:''})));
  await ok('a clinic signup with a full profile is accepted',assertSucceeds(setDoc(doc(db('dz'),'clinics/clinic-dz'),{...clinic('clinic-dz','dz','active'),address:'الجيزة',mapsUrl:'https://www.google.com/maps/place/30.0,31.2',specialtyId:'internal-medicine',specialtyCustom:''})));
  const dzVerified=env.authenticatedContext('dz',{firebase:{sign_in_provider:'password'},email_verified:true}).firestore();
  const profileCard=(over)=>({id:'clinic-dz',name:'عيادة د',specialtyId:'internal-medicine',specialtyCustom:'',address:'١٢ شارع التحرير، الدقي',mapsUrl:'https://maps.app.goo.gl/abc123',phone:'+201000000002',updatedAt:9,...over});
  await ok('a card with a Google Maps link is accepted',assertSucceeds(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({}))));
  await ok('a card with a free-text address instead of a map link is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({mapsUrl:'١٢ شارع التحرير'}))));
  await ok('a card with a non-Google https link is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({mapsUrl:'https://example.com/place'}))));
  await ok('a card with a plain http map link is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({mapsUrl:'http://maps.app.goo.gl/abc123'}))));
  await ok('a card whose specialty is "other" with no words is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({specialtyId:'other',specialtyCustom:''}))));
  await ok('a card with a picked specialty and extra words is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({specialtyId:'cardiology',specialtyCustom:'وأي حاجة'}))));
  await ok('a card with "other" and the own words is accepted',assertSucceeds(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({specialtyId:'other',specialtyCustom:'طب رياضي'}))));
  await ok('a card with an over long address is refused',assertFails(setDoc(doc(dzVerified,'clinicDirectory/clinic-dz'),profileCard({address:'x'.repeat(201)}))));

  // ---- 13. the doctor's name is stored without a title ----
  const withDoctor=(name)=>({...clinic('clinic-dw','dw','active'),doctorName:name});
  for(const [label,name] of [['the Arabic title','د. أحمد'],['the Arabic word','دكتور أحمد'],['a Latin title','Dr Ahmed'],['a Latin title with a dot','Dr. Ahmed'],['the word Doctor','Doctor Ahmed'],['the title alone','د.']])
    await ok(`a clinic name stored with ${label} is refused`,assertFails(setDoc(doc(db('dw'),'clinics/clinic-dw'),withDoctor(name))));
  await ok('a plain doctor name is accepted',assertSucceeds(setDoc(doc(db('dw'),'clinics/clinic-dw'),withDoctor('أحمد سامي'))));
  await ok('a name that merely starts with the same letter is accepted',assertSucceeds(setDoc(doc(db('dw'),'clinics/clinic-dw'),withDoctor('دينا سامي'))));

  // ---- 14. the account pointer and the booking date ----
  await ok('an admin cannot point an account at a clinic that does not exist',assertFails(setDoc(doc(admin,'users/pz'),{clinicId:'no-such-clinic',role:'receptionist',updatedAt:1})));
  await ok('an admin cannot point an account at a role it does not hold',assertFails(setDoc(doc(admin,'users/pb'),{clinicId:'clinic-a',role:'receptionist',updatedAt:1})));
  await ok('an admin points an account at the role it does hold',assertSucceeds(setDoc(doc(admin,'users/ra'),{clinicId:'clinic-a',role:'receptionist',updatedAt:1})));
  await ok('a booking with a free-text date is refused',assertFails((async()=>{const f=pa;const at=future+40*DAY;const b=writeBatch(f);b.set(doc(f,'clinics/clinic-a/bookings/bad-date'),{...booking('bad-date','pa',at),date:'بكرة الصبح'});b.set(doc(f,`clinics/clinic-a/slots/${slotId(at)}`),{bookingId:'bad-date',slotAt:at,createdAt:1});b.set(doc(f,'clinics/clinic-a/bookings/bad-date/private/contact'),{phone:'+201012345678',updatedAt:1});return b.commit();})()));

  console.log(`\n${pass} passed, ${fails.length} failed`);
  if(fails.length) console.log('FAILED:',fails.join(' | '));
} finally {
  await env.cleanup();
}
if(fails.length) process.exitCode=1;
