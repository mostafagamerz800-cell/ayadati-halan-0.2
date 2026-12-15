import { readFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, collection, getDocs, query, orderBy, limit } from "firebase/firestore";
const c=JSON.parse(readFileSync('/tmp/bc.json','utf8'));
const KEY='AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A', P='calm-plate-hkm2h';
const D='ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0';
const app=initializeApp({apiKey:KEY,projectId:P,authDomain:`${P}.firebaseapp.com`});
const auth=getAuth(app), db=getFirestore(app, D);
await signInWithEmailAndPassword(auth, c.eP, c.pP);
console.log('patient signed in', auth.currentUser.uid);
try { const s=await getDocs(query(collection(db,`clinics/${c.cid}/threads/${c.uidP}/messages`), orderBy('createdAt','asc'), limit(100)));
  console.log('PATIENT list messages ok', s.size, s.docs.map(d=>d.data().body)); }
catch(e){ console.log('PATIENT list messages FAILED', e.code); }
try { const s=await getDocs(collection(db,`clinics/${c.cid}/bookings`)); console.log('patient list bookings ok', s.size); }
catch(e){ console.log('patient list bookings FAILED', e.code); }
