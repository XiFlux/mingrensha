/** Long, cumulative traces from the frozen TS oracle. State hashes include every
 * field, card, log and animation event; only object key order is canonicalized. */
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';

const root=process.cwd(),oracle=resolve(root,'.tools/v0159-local-legacy-oracle.mjs');
const old=await import(pathToFileURL(oracle).href);
const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])])):value;
const hash=(value:any)=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const clone=(v:any)=>JSON.parse(JSON.stringify(v));
const inspect=process.argv.find(a=>a.startsWith('--inspect='))?.slice(10);
const fixtures:any[]=[],stalled:any[]=[];
const configs=Object.keys(old).filter(k=>k.endsWith('_CONFIG')).sort().map(k=>({name:k,config:old[k]}));
for(let g=0;g<120;g++){
 const seed=1000+g*7919,mode=['identity5','team4','landlord3'][g%3];
 if(mode==='identity5')configs.push({name:`seed-${seed}-${mode}`,config:{mode,seed,chars:old.shuffle(old.modePool(mode),seed).out.slice(0,5),roles:old.rollIdentity(seed).roles}});
 else {const plan=old.createDraft(mode,seed,g%2?'farmer':'random'),picks:Record<number,string>={};for(const seat of plan.order){const options=old.draftCandidates(plan,picks,seat);picks[seat]=options[(seed+seat)%options.length];}configs.push({name:`seed-${seed}-${mode}`,config:old.draftConfig(plan,picks)});}
}
for(const [game,{name,config}]of configs.entries()){
 let state=old.createGame(config);state={...state,players:state.players.map((p:any)=>({...p,isHuman:false}))};
 const initialHash=hash(state),steps:any[]=[];
 for(let guard=0;guard<20000&&state.phase!=='over';guard++){
  let action:any=null,ai:any=undefined;
  if(state.phase==='play'){ai=old.aiDecide(state);action=ai;}
  else if(state.phase==='resolving')action={type:'RESOLVE'};
  else if(state.phase==='respond')action={type:'GIVE_UP'};
  else if(state.phase==='dying')action={type:'DYING_PASS'};
  else if(state.phase==='discard')action=state.discardSel.length===old.discardNeed(state)?{type:'CONFIRM_DISCARD'}:{type:'TOGGLE_DISCARD',cardId:state.players[0].hand.find((c:any)=>!state.discardSel.includes(c.id))?.id};
  else if(state.phase==='pick')action={type:'PICK_CARD',requestId:state.takeRequest.id,revision:state.takeRequest.revision,area:'hand',slot:0};
  else if(state.phase==='skill'){
   const p=state.skillPrompt;
   if(p.type==='lianmou')action={type:'LIANMOU_OFFER',accept:game%2===0};
   else if(p.type==='target')action={type:'SKILL_PASS'};
   else if(p.type==='chongyan')action={type:'FLOOD_CONFIRM'};
   else if(p.type==='huomo')action={type:'HUOMO_SKIP'};
   else if(p.type==='guilu')action={type:'GUILU',x:0};
   else if(p.type==='fenggong')action=p.picks.length===2?{type:'FENGGONG_CONFIRM'}:{type:'FENGGONG_TOGGLE',pick:[2,3].find(n=>!p.picks.includes(n))};
   else if(p.type==='shouxi')action={type:'SHOUXI',judge:game%2===0};
   else if(p.type==='jianbonus')action={type:'JIANBONUS',use:game%2===0};
   else if(p.type==='jianswap')action={type:'JIANSWAP',use:false};
   else if(p.type==='ciyou')action=p.stage==='choose'?{type:'CIYOU_CHOOSE',end:game%2?'bottom':'top'}:{type:'CIYOU_CONFIRM'};
   else if(p.type==='kaige')action={type:'KAIGE',use:false};
   else if(p.type==='fudi')action={type:'FUDI_PASS'};
   else if(p.type==='wanzun'){const target=state.players[p.queue[0]],card=[...target.hand,...old.equipList(target)][0];action=p.selectedId?{type:'WANZUN_CONFIRM'}:{type:'WANZUN_SELECT',cardId:card?.id};}
  }
  if(!action)break;
  const next=old.reducer(state,action);if(next===state){stalled.push({name,guard,phase:state.phase,action});break;}
  state=next;steps.push({action,...(ai===undefined?{}:{ai}),hash:hash(state)});
  if(inspect===`${name}:${guard+1}`){mkdirSync('output/checks/local-parity',{recursive:true});writeFileSync('output/checks/local-parity/expected-chain-state.json',JSON.stringify(state,null,2)+'\n');console.log(JSON.stringify({name,step:guard+1,hash:hash(state)}));process.exit(0);}
 }
 if(state.phase!=='over')stalled.push({name,phase:state.phase,round:state.round,steps:steps.length,prompt:state.skillPrompt?.type});
 fixtures.push({name,config:clone(config),initialHash,steps,result:clone(state.result)});
}
const result={schemaVersion:1,oracleHash:createHash('sha256').update(readFileSync(oracle)).digest('hex'),fixtures};
const bytes=gzipSync(Buffer.from(JSON.stringify(result)),{level:9});
mkdirSync('backend/internal/localgame/testdata',{recursive:true});
writeFileSync('backend/internal/localgame/testdata/typescript-v0158-chains.json.gz',bytes);
const manifest={schemaVersion:1,oracleHash:result.oracleHash,games:fixtures.length,completed:fixtures.filter(f=>f.result).length,steps:fixtures.reduce((n,f)=>n+f.steps.length,0),gzipBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),stalled,comparison:'Cumulative Go state from Go initial creation. At each step compare the TS AI action and a SHA-256 of the complete canonical JSON state; no business fields are excluded.'};
writeFileSync('backend/internal/localgame/testdata/typescript-v0158-chains.manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest,null,2));
if(stalled.length)process.exitCode=1;
