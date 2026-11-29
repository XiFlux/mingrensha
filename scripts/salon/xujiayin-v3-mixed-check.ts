import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createGame,reducer,buildingThreshold,choujianRecoverableDebt,cardSource,realHand,equipList,type Action} from '../../src/salon/game/reducer';
import {allied,MODE_ROSTER_VERSION} from '../../src/salon/game/modes';
import {buildDeck} from '../../src/salon/game/cards';
import type {GameState,GameConfig} from '../../src/salon/game/types';
import {physicalZones,simulationActions} from './mixed-sim-policy';
const dir='output/checks/xujiayin-v3-2026-11-02';mkdirSync(dir,{recursive:true});
type Policy='decline-all'|'debt-one'|'ally-build';const policies:Policy[]=['decline-all','debt-one','ally-build'];
const games:any[]=[],failures:any[]=[],coverage=new Set<string>();
function donation(s:GameState,policy:Policy):Action[]{const pr=s.skillPrompt;if(pr?.type!=='choujian')return [];const pid=pr.queue[0],p=s.players[pid],cards=realHand(p),debt=choujianRecoverableDebt(s,pid);const rich=policy==='ally-build'&&(pid===pr.source||allied(s,pid,pr.source));const cap=policy==='decline-all'?0:rich?2:debt>0?1:0;const chosen=cap?cards.slice(-Math.min(cap,cards.length)):[];if(chosen.length<cap){const eq=equipList(p)[0];if(eq)chosen.push(eq);}return [...chosen.map(c=>({type:'CHOUJIAN_SELECT',cardId:c.id}as Action)),{type:'CHOUJIAN_CONFIRM'}];}
function nextIsXu(s:GameState){const living=s.players.filter(p=>p.alive);const order=s.mode==='identity5'?living.sort((a,b)=>a.id-b.id):living.sort((a,b)=>a.logicalSeat!-b.logicalSeat!);const i=order.findIndex(p=>p.id===s.turn);return order[(i+1)%order.length]?.charId==='xujiayin';}
function run(config:GameConfig,policy:Policy,label:string){let s=createGame(config);const initial=buildDeck('junzheng').map(c=>c.id).sort(),trace:any[]=[];let steps=0,peak=0,blackhandUses=0,payments=0;const contributed=Array(s.players.length).fill(0),rewards:Record<string,number>={};
 const verify=(action:string)=>{const ids=physicalZones(s).map(z=>z.card.id);assert.equal(ids.length,new Set(ids).size,label+' duplicate '+action);assert.deepEqual(ids.sort(),initial,label+' 105-card conservation '+action);s.players.forEach(p=>assert.ok((p.choujianDebt??0)>=0&&Number.isInteger(p.choujianDebt??0)));};
 try{verify('initial');for(;steps<9000&&s.phase!=='over';steps++){
  let actions:Action[];
  if(s.phase==='skill'&&s.skillPrompt?.type==='choujian'){s.players.forEach(p=>p.isHuman=true);actions=donation(s,policy);}
  else {s.players.forEach(p=>p.isHuman=false);actions=simulationActions(s);if(actions.some(a=>a.type==='END_TURN')&&nextIsXu(s)){s.players.forEach(p=>p.isHuman=p.id!==s.turn);}}
  assert.ok(actions.length,label+' stalled '+s.phase+' '+s.skillPrompt?.type);
  for(const action of actions){const pr=s.skillPrompt;if(action.type==='CHOUJIAN_CONFIRM'&&pr?.type==='choujian')contributed[pr.queue[0]]+=pr.selectedIds.length;coverage.add(action.type);trace.push({step:steps,phase:s.phase,turn:s.turn,round:s.round,prompt:pr?.type,action,hp:s.players.map(p=>p.hp),debt:s.players.map(p=>p.choujianDebt??0),floors:s.players.map(p=>p.buildings?.length??0)});const seq=s.logSeq,mseq=s.cardMoveSeq??0,n=reducer(s,action);assert.notEqual(n,s,label+' no progress '+action.type);s=n;verify(action.type);peak=Math.max(peak,...s.players.map(p=>p.buildings?.length??0));blackhandUses+=new Set(s.cardMoves.filter(m=>m.id>mseq&&m.from.area==='building'&&(m.reason==='use'||m.reason==='equip')).map(m=>m.card.id)).size;
   for(const l of s.log.filter(l=>l.id>=seq)){if(l.text.includes('结束阶段【筹建】'))payments++;if(l.text.includes('选择筹建奖励：')){const key=l.text.includes('摸两张牌')?'draw':l.text.includes('回复1点体力')?'heal':'limit';rewards[key]=(rewards[key]??0)+1;}}
   if(s.phase==='over')break;
  }
 }assert.equal(s.phase,'over',label+' timeout');games.push({label,mode:config.mode,seed:config.seed,chars:config.chars,policy,steps,result:s.result?.title,contributed,peak,blackhandUses,payments,rewards,debt:s.players.map(p=>p.choujianDebt??0),bonus:s.players.map(p=>p.permanentHandLimitBonus??0)});
 }catch(e){failures.push({label,error:String(e)});writeFileSync(`${dir}/mixed-failure-${failures.length}.json`,JSON.stringify({config,policy,error:String(e),trace:trace.slice(-30),state:s},null,2));}
}
const cast=['tokugawa_gashuin','huang','junpei','luxun','shinji','songml'];
for(const mode of ['identity5','team4','landlord3']as const)for(const policy of policies)for(let seed=1;seed<=10;seed++){const count=mode==='identity5'?5:mode==='team4'?4:3,chars=['xujiayin',...Array.from({length:count-1},(_,i)=>cast[(seed+i-1)%cast.length])];const roles=mode==='identity5'?(['commander','staff','rebel','rebel','agent']as const).map((_,i,a)=>a[(i+seed)%a.length]):undefined;run({mode,seed:11100+seed,chars,roles,humanSeat:mode==='identity5'?undefined:(seed-1)%count+1},policy,`${mode}-${policy}-${seed}`);}
const summary=policies.map(policy=>{const rows=games.filter(g=>g.policy===policy);return {policy,completed:rows.length,contributions:rows.reduce((n,g)=>n+g.contributed.reduce((a:number,b:number)=>a+b,0),0),peak:Math.max(0,...rows.map(g=>g.peak)),blackhandUses:rows.reduce((n,g)=>n+g.blackhandUses,0),payments:rows.reduce((n,g)=>n+g.payments,0)};});
const limitations='新版2026-11-02受控规则回归，不援用旧版22组结论。三种出牌阶段开始供楼策略：全拒绝；本轮有可恢复债务时给一张，仅恢复本轮债；许/友方积极供两张、其他人有债供一张。选择本人手牌末尾，不按隐藏真实牌名选择。其余阶段用本地AI；真实105实体每动作守恒含楼/奸/慈幼，排除虚拟及历史。只检闭环与联动，不作真人胜率或角色强度宣称。';
writeFileSync(`${dir}/xujiayin-v3-mixed-report.json`,JSON.stringify({version:'xujiayin-v3-2026-11-02',rosterVersion:MODE_ROSTER_VERSION,limitations,games,failures,summary,coverage:[...coverage]},null,2));console.log(JSON.stringify({completed:games.length,failed:failures.length,failures,summary,coverage:[...coverage]},null,2));if(failures.length)process.exitCode=1;
