// Two-clinic isolation + clinic signup/approval, against the Firestore emulator.
// Run: node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec \
//        --project demo-ayadati-secure --only firestore 'node qa/pilot/test-isolation.mjs'
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,collection,query,where,updateDoc} from 'firebase/firestore';
import {readFileSync} from 'node:fs';

const ADMIN='VLCq1Wwd64gt4v6QtAj1NkwLbpF2';
const ALERTS='OVWCZYxaOwhQEI7xDqVlSNomlPR2';

const env=await initializeTestEnvironment({projectId:'demo-ayadati-secure',firestore:{host:'127.0.0.1',port:8081,rules:readFileSync('firestore.pilot.rules','utf8')}});
const db=uid=>uid?env.authenticatedContext(uid,{firebase:{sign_in_provider:'password'}}).firestore():env.unauthenticatedContext().firestore();

const clinic=(id,owner,status='active')=>({id,name:'عيادة '+id,doctorName:'د. '+id,phone:'01000000001',status,ownerUid:owner,createdAt:1,updatedAt:1});
const booking=(id,uid)=>({id,name:'Synthetic patient',phone:'01000000001',type:'new',date:'2026-12-14',note:'',status:'requested',turn:null,createdBy:uid,createdAt:1,updatedAt:1});

let pass=0;const fails=[];
const ok=async(name,p)=>{try{await p;pass++;console.log('PASS',pass,name);}catch(e){fails.push(name);console.log('FAIL',name,'->',String(e.message||e).split('\n')[0]);}};

try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
    const f=c.firestore();
    for(const [id,owner] of [['clinic-a','da'],['clinic-b','db']]) await setDoc(doc(f,`clinics/${id}`),clinic(id,owner,'active'));
    await setDoc(doc(f,'clinics/clinic-new'),clinic('clinic-new','dp','pending'));
    for(const [cl,uid,r] of [['clinic-a','da','doctor'],['clinic-a','ra','receptionist'],['clinic-b','db','doctor'],['clinic-b','rb','receptionist']])
      await setDoc(doc(f,`clinics/${cl}/members/${uid}`),{role:r});
    await setDoc(doc(f,'users/da'),{clinicId:'clinic-a',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'users/db'),{clinicId:'clinic-b',role:'doctor',updatedAt:1});
    await setDoc(doc(f,'clinics/clinic-a/bookings/a1'),booking('a1','pa'));
    await setDoc(doc(f,'clinics/clinic-b/bookings/b1'),booking('b1','pb'));
    await setDoc(doc(f,'clinics/clinic-new/bookings/n1'),booking('n1','pn'));
  });

  const da=db('da'),dbB=db('db'),ra=db('ra'),rb=db('rb'),pa=db('pa'),pb=db('pb'),dp=db('dp'),admin=db(ADMIN),alerts=db(ALERTS);

  // 1-4 staff isolation across two clinics
  await ok('doctor A lists own clinic bookings',assertSucceeds(getDocs(collection(da,'clinics/clinic-a/bookings'))));
  await ok('doctor A cannot get clinic B booking',assertFails(getDoc(doc(da,'clinics/clinic-b/bookings/b1'))));
  await ok('doctor A cannot list clinic B bookings',assertFails(getDocs(collection(da,'clinics/clinic-b/bookings'))));
  await ok('receptionist B cannot get clinic A booking',assertFails(getDoc(doc(rb,'clinics/clinic-a/bookings/a1'))));
  await ok('receptionist A lists own clinic bookings',assertSucceeds(getDocs(collection(ra,'clinics/clinic-a/bookings'))));

  // 5-8 patients
  await ok('patient reads own booking',assertSucceeds(getDoc(doc(pa,'clinics/clinic-a/bookings/a1'))));
  await ok('patient cannot get another clinic booking',assertFails(getDoc(doc(pa,'clinics/clinic-b/bookings/b1'))));
  await ok('patient cannot list clinic B bookings',assertFails(getDocs(collection(pa,'clinics/clinic-b/bookings'))));
  await ok('patient cannot list own clinic bookings',assertFails(getDocs(collection(pa,'clinics/clinic-a/bookings'))));
  await ok('patient own scoped query works',assertSucceeds(getDocs(query(collection(pa,'clinics/clinic-a/bookings'),where('createdBy','==','pa')))));

  // 9-12 admin + service account path unchanged
  await ok('admin reads both clinics bookings',Promise.all([getDocs(collection(admin,'clinics/clinic-a/bookings')),getDocs(collection(admin,'clinics/clinic-b/bookings'))]));
  await ok('admin writes adminConsole',assertSucceeds(setDoc(doc(admin,'adminConsole/marketing'),{v:1})));
  await ok('non-admin cannot write adminConsole',assertFails(setDoc(doc(da,'adminConsole/marketing'),{v:2})));
  await ok('alerts account reads bookings in both clinics',Promise.all([getDocs(collection(alerts,'clinics/clinic-a/bookings')),getDocs(collection(alerts,'clinics/clinic-b/bookings'))]));

  // 13-16 doctor self-signup writes a pending clinic only
  await ok('doctor signs up a pending clinic',assertSucceeds(setDoc(doc(dp,'clinics/clinic-dp'),clinic('clinic-dp','dp','pending'))));
  await ok('signup cannot self-activate',assertFails(setDoc(doc(dp,'clinics/clinic-x'),clinic('clinic-x','dp','active'))));
  await ok('signup cannot claim another owner',assertFails(setDoc(doc(dp,'clinics/clinic-y'),clinic('clinic-y','someone-else','pending'))));
  await ok('signup without doctor name rejected',assertFails(setDoc(doc(dp,'clinics/clinic-z'),{id:'clinic-z',name:'x',phone:'01000000001',status:'pending',ownerUid:'dp',createdAt:1,updatedAt:1})));
  await ok('signup cannot grant itself membership',assertFails(setDoc(doc(dp,'clinics/clinic-dp/members/dp'),{role:'doctor'})));

  // 17-20 clinic record visibility
  await ok('owner reads own pending clinic',assertSucceeds(getDoc(doc(dp,'clinics/clinic-dp'))));
  await ok('other doctor cannot read that clinic',assertFails(getDoc(doc(da,'clinics/clinic-dp'))));
  await ok('clinic directory is not listable',assertFails(getDocs(collection(da,'clinics'))));
  await ok('owner cannot activate own clinic',assertFails(updateDoc(doc(dp,'clinics/clinic-dp'),{status:'active',updatedAt:2})));

  // 21-23 pending clinic is closed for business
  await ok('patient cannot book into pending clinic',assertFails(setDoc(doc(pa,'clinics/clinic-dp/bookings/p1'),booking('p1','pa'))));
  await ok('patient cannot read pending clinic booking',assertFails(getDoc(doc(pa,'clinics/clinic-new/bookings/n1'))));
  await ok('pending doctor cannot list bookings',assertFails(getDocs(collection(dp,'clinics/clinic-dp/bookings'))));

  // 24-26 admin approves, then the clinic works and stays isolated
  await ok('admin provisions the doctor membership',assertSucceeds(setDoc(doc(admin,'clinics/clinic-dp/members/dp'),{role:'doctor'})));
  await ok('admin writes the clinic pointer',assertSucceeds(setDoc(doc(admin,'users/dp'),{clinicId:'clinic-dp',role:'doctor',updatedAt:2})));
  await ok('admin activates the clinic',assertSucceeds(updateDoc(doc(admin,'clinics/clinic-dp'),{status:'active',updatedAt:2})));
  await ok('approved doctor reads own membership',assertSucceeds(getDoc(doc(dp,'clinics/clinic-dp/members/dp'))));
  await ok('approved doctor reads own pointer',assertSucceeds(getDoc(doc(dp,'users/dp'))));
  await ok('approved clinic accepts bookings',assertSucceeds(setDoc(doc(pa,'clinics/clinic-dp/bookings/p2'),booking('p2','pa'))));
  await ok('approved doctor lists own bookings',assertSucceeds(getDocs(collection(dp,'clinics/clinic-dp/bookings'))));
  await ok('approved doctor cannot read clinic A',assertFails(getDocs(collection(dp,'clinics/clinic-a/bookings'))));
  await ok('doctor A cannot read the new clinic',assertFails(getDocs(collection(da,'clinics/clinic-dp/bookings'))));
  await ok('unrelated patient cannot read clinic D booking',assertFails(getDoc(doc(db('px'),'clinics/clinic-dp/bookings/p2'))));
  await ok('booking author still reads own booking in the new clinic',assertSucceeds(getDoc(doc(pa,'clinics/clinic-dp/bookings/p2'))));

  // 27-30 membership and pointer tampering
  await ok('doctor cannot add staff',assertFails(setDoc(doc(da,'clinics/clinic-a/members/pa'),{role:'doctor'})));
  await ok('client cannot write own pointer',assertFails(setDoc(doc(da,'users/da'),{clinicId:'clinic-b',role:'doctor',updatedAt:9})));
  await ok('client cannot read another pointer',assertFails(getDoc(doc(da,'users/db'))));
  await ok('membership list stays private',assertFails(getDocs(collection(da,'clinics/clinic-a/members'))));

  // 31-33 suspension and legacy pilot clinic
  await ok('admin suspends clinic B',assertSucceeds(updateDoc(doc(admin,'clinics/clinic-b'),{status:'suspended',updatedAt:3})));
  await ok('suspended clinic refuses new bookings',assertFails(setDoc(doc(pb,'clinics/clinic-b/bookings/b2'),booking('b2','pb'))));
  await ok('legacy pilot clinic still accepts bookings',assertSucceeds(setDoc(doc(pa,'clinics/pilot-clinic-1/bookings/legacy1'),booking('legacy1','pa'))));

  // 34-35 unauthenticated
  await ok('unauthenticated cannot read any booking',assertFails(getDoc(doc(db(),'clinics/clinic-a/bookings/a1'))));
  await ok('unauthenticated cannot sign up a clinic',assertFails(setDoc(doc(db(),'clinics/clinic-anon'),clinic('clinic-anon','anon','pending'))));
}finally{
  await env.cleanup();
}
console.log(`\nRESULT ${pass} passed, ${fails.length} failed`);
if(fails.length){console.log('FAILED:',fails.join(' | '));process.exitCode=1;}
