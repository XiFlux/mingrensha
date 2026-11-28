export interface Session {code:string;token:string}
const key='mrs.online.departures.v1';
function read():Session[]{try{return JSON.parse(sessionStorage.getItem(key)||'[]');}catch{return [];}}
function save(items:Session[]){try{if(items.length)sessionStorage.setItem(key,JSON.stringify(items));else sessionStorage.removeItem(key);}catch{/* Storage can be unavailable. */}}

/** Remember a deliberate offline departure separately from a reconnectable seat. */
export function deferDeparture(seat:Session){
  save([...read().filter(s=>s.token!==seat.token),seat]);
}
let flushing=false;
export async function deliverDepartures(){
  if(flushing)return;
  flushing=true;
  try{
    for(const s of read()){
      const res=await fetch('/api/rooms/'+s.code,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.token},
        body:JSON.stringify({command:'leave'}),signal:AbortSignal.timeout(6000)});
      if(res.ok||res.status===401||res.status===404)save(read().filter(v=>v.token!==s.token));
    }
  }catch{/* Retry when the connection returns. */}finally{flushing=false;}
}
