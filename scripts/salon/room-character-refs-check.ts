import assert from 'node:assert/strict';
import {roomCommand, watchRoom} from '../../src/net/room';
import type { RoomView } from '../../contracts/room';

// Exercise the actual transport boundary. No network or account is used.
const sample = {
  code:'123456', mode:'team4', engine:'salon-v4', status:'waiting', version:3, catalogId:'release',
  salonRulesDigest:'digest', characters:[{id:'du',name:'example'}]
} as RoomView;
const slim = {...sample,version:4,characters:null,receipt:{commandId:'id',matchId:'m',appliedVersion:4}};
const command = {commandId:'id',expectedVersion:3,matchId:'m',kind:'ready'} as const;
const requests: {url:string;init?:RequestInit}[]=[];
const replies: unknown[]=[];
globalThis.fetch=async (url, init)=>{
  requests.push({url:String(url),init});
  assert.ok(replies.length,'unexpected fetch');
  return Response.json(replies.shift());
};
const ack = (view:unknown)=>({view,appliedVersion:4,duplicate:false});
replies.push(ack(slim));
const restored=await roomCommand(sample.code,command,'test',undefined,undefined,sample);
assert.equal(restored.view.characters,sample.characters);
assert.deepEqual(restored.view.receipt,slim.receipt);
assert.equal(new Headers(requests[0].init?.headers).get('X-MRS-Character-Ref'),'v1:123456:release:team4:digest');
assert.deepEqual(JSON.parse(String(requests[0].init?.body)),command,'negotiation changed the command hash input');
replies.push(ack({...sample,characters:[{id:'from-old-server'}]}));
const old=await roomCommand(sample.code,command,'test',undefined,undefined,sample);
assert.equal(old.view.characters[0].id,'from-old-server');
replies.push(ack(sample));
await roomCommand(sample.code,{...command,kind:'join'},'test',undefined,undefined,sample);
assert.equal(new Headers(requests[2].init?.headers).get('X-MRS-Character-Ref'),null);
const fresh={...sample,catalogId:'other',version:8,characters:[{id:'new'}]};
replies.push(ack({...slim,catalogId:'other'}),fresh);
const recovered=await roomCommand(sample.code,command,'test',undefined,undefined,sample);
assert.equal(recovered.view.characters[0].id,'new');
assert.equal(recovered.view.version,4,'recovery overwrote the original receipt version');
assert.deepEqual(recovered.view.receipt,slim.receipt);

let socket: Stream;
let retry: (()=>Promise<void>)|undefined;
const windowStub=Object.assign(new EventTarget(),{
  setTimeout:(fn:()=>Promise<void>)=>{retry=fn;return 1},
  clearTimeout:()=>{retry=undefined},
});
class Stream extends EventTarget {
  static CLOSED=2;
  readyState=1;
  onopen?:()=>void;
  constructor(url:string){super();socket=this;assert.equal(url,'/api/v1/rooms/123456/events?characterRefs=1');}
  close(){this.readyState=Stream.CLOSED;}
  push(frame:unknown){this.dispatchEvent(new MessageEvent('view',{data:JSON.stringify(frame)}));}
}
Object.defineProperty(globalThis,'window',{value:windowStub,configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
Object.defineProperty(globalThis,'EventSource',{value:Stream,configurable:true});
const frames:RoomView[]=[];
const stop=watchRoom(sample.code,v=>frames.push(v),()=>{});
socket!.onopen!();
socket!.push(sample);
socket!.push(slim);
assert.equal(frames[0].characters,frames[1].characters,'repeat frame lost static list');
assert.equal(frames[1].version,4);
socket!.push({...slim,salonRulesDigest:'new'});
assert.equal(frames.length,2,'reused stale characters on a new digest');
assert.equal(socket!.readyState,Stream.CLOSED);
replies.push(fresh);
await retry!();
assert.equal(frames.at(-1)?.characters[0].id,'new');
socket!.onopen!();
socket!.push(fresh);
socket!.onopen!(); // EventSource reconnects, first frame must be full again.
socket!.push({...slim,catalogId:'other'});
assert.equal(socket!.readyState,Stream.CLOSED);
assert.equal(frames.length,4);
stop();
assert.equal(replies.length,0);
console.log('PASS room character references, POST receipts, legacy peers, SSE cache resets and fallback');
