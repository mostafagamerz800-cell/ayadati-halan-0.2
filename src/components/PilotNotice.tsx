import {useEffect,useState} from 'react';
import {PILOT,pilotError,pilotSubscribe} from '../lib/pilotBackend';
export function PilotNotice(){const [error,setError]=useState(pilotError);useEffect(()=>pilotSubscribe(()=>setError(pilotError())),[]);if(!PILOT)return null;return <aside dir="rtl" className="p-3 ps-14 text-sm border-b border-amber-300 bg-amber-50 text-amber-950" role={error?'alert':'status'}>نسخة تجربة على عيادة واحدة. الحجز والميعاد بيتم حفظهم فعليًا، ومفيش تقارير أو ملاحظات طبية. {error&&<strong>{error}</strong>}</aside>;}
