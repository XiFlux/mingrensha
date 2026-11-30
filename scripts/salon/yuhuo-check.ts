import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createGame,reducer as raw,handLimit,discardNeed,type Action} from '../../src/salon/game/reducer';
import {buildDeck} from '../../src/salon/game/cards';
import {physicalZones} from './mixed-sim-policy';
import type {CardKind,GameState} from '../../src/salon/game/types';
const dir='output/checks/yuhuo-2026-10-31';mkdirSync(dir,{recursive:true});
const passed:string[]=[],failed:any[]=[],events:any[]=[];
function snap(s:GameState){return {round:s.round,turn:s.turn,phase:s.phase,prompt:s.skillPrompt,huidi:s.huidi,players:s.players.map(p=>({id:p.id,charId:p.charId,hp:p.hp,meng:p.meng,yuhuo:p.yuhuo,hand:p.hand.length,limit:handLimit(s,p.id),normalDraws:p.normalDraws})),log:s.log.slice(-7)};}
function step(s:GameState,a:Action){const n=raw(s,a),ids=physicalZones(n).map(z=>z.card.id);assert.equal(ids.length,new Set(ids).size,'duplicate entity');assert.deepEqual(ids.sort(),buildDeck('junzheng').map(c=>c.id).sort(),'105-card conservation');events.push({action:a,before:snap(s),after:snap(n)});return n;}
function test(name:string,fn:()=>void){try{fn();passed.push(name);console.log('✓ '+name);}catch(e){failed.push({name,error:String(e),stack:(e as Error).stack});console.log('✗ '+name+' '+e);}}
function fx():GameState{const s=createGame({mode:'identity5',seed:134,chars:['du','jiang','zhang','hudie','ruan'],roles:['rebel','commander','staff','rebel','agent']});s.players=s.players.map((p,i)=>({...p,hp:4,maxHp:4,hand:[],buildings:[],equips:{},armorPoints:0,isHuman:i===0,meng:false,chongyan:false,yuhuo:false,normalDraws:0}));return {...s,round:1,turn:0,firstTurn:1,phase:'play',deck:buildDeck('junzheng'),discard:[],table:[],pending:null,effectQueue:[],ask:null,skillPrompt:null,dying:null,wuxie:null,damageContext:null,huidi:null,selectedCardId:null,selectedTargets:[],discardSel:[],cardMoves:[],cardMoveSeq:0,log:[],logSeq:0};}
function give(s:GameState,pid:number,kind:CardKind){const c=s.deck.find(c=>c.kind===kind)!;assert.ok(c);s.deck=s.deck.filter(x=>x.id!==c.id);s.players[pid].hand.push(c);return c;}
function offer(s:GameState,accept:boolean){return step({...s,turn:1,phase:'skill',skillPrompt:{type:'lianmou',source:1,queue:[0],bonus:0}},{type:'LIANMOU_OFFER',accept});}
test('盟友确认改目标后在盟友席位发动联谋，选中目标与跳过均不触发',()=>{
 const activations=(s:GameState)=>(s.boardCues??[]).flatMap(c=>c.kind==='skill-activation'&&c.skill==='lianmou'?[c.pid]:[]);
 const s=offer(fx(),true);
 const card=s.players[1].hand.find(c=>c.kind==='sha')!;
 assert.ok(card);
 const prompt=step(s,{type:'AI_PLAY',playerId:1,cardId:card.id,target:2});
 const before=activations(prompt);
 assert.deepEqual(activations(step(prompt,{type:'SKILL_PASS'})),before);
 const selected=step(step(prompt,{type:'SKILL_MODE',operation:'remove'}),{type:'SKILL_SELECT',playerId:2});
 assert.deepEqual(activations(selected),before);
 assert.deepEqual(activations(step(selected,{type:'SKILL_CONFIRM'})),[...before,0]);
});
function advance(s:GameState){
 if(s.phase==='play')return step(s,{type:'END_TURN'});
 if(s.phase==='discard'){for(const c of s.players[0].hand.slice(0,discardNeed(s,0)))s=step(s,{type:'TOGGLE_DISCARD',cardId:c.id});return step(s,{type:'CONFIRM_DISCARD'});}
 if(s.phase==='resolving')return step(s,{type:'RESOLVE'});
 if(s.phase==='skill'&&s.skillPrompt?.type==='chongyan')return step(s,{type:'FLOOD_CONFIRM'});
 throw Error('unexpected phase '+s.phase+' '+s.skillPrompt?.type);
}
test('Y1 实际联谋接受当下清除余祸，同state恢复手牌上限，不等自己的回合结束',()=>{let s=fx();s.players[0].yuhuo=true;assert.equal(handLimit(s,0),3);s=offer(s,true);assert.equal(s.players[0].meng,true);assert.equal(s.players[0].yuhuo,false);assert.equal(handLimit(s,0),4);});
test('Y2 拒绝联谋且无盟不会清除余祸，后续正常摸牌2减为1',()=>{let s=fx();s.players[0].yuhuo=true;s=offer(s,false);assert.equal(s.players[0].meng,false);assert.equal(s.players[0].yuhuo,true);assert.equal(handLimit(s,0),3);s={...s,phase:'play',turn:4};s=step(s,{type:'END_TURN'});assert.equal(s.turn,0);assert.equal(s.players[0].hand.length,1);assert.equal(s.players[0].yuhuo,true);});
test('Y3 已有盟与余祸旧状态在弃牌判定前清除，4血4手不被多弃一张',()=>{let s=fx();s.players[0].yuhuo=true;s.players[0].meng=true;for(let i=0;i<4;i++)give(s,0,'sha');s=step(s,{type:'END_TURN'});assert.notEqual(s.phase,'discard');assert.equal(s.players[0].hand.length,4);assert.equal(s.players[0].yuhuo,false);assert.equal(handLimit(s,0),4);});
test('Y4 已有盟旧状态在正常摸牌计数前清除，不先减半再修正flag',()=>{let s=fx();s.players[0].yuhuo=true;s.players[0].meng=true;s.turn=4;s=step(s,{type:'END_TURN'});assert.equal(s.turn,0);assert.equal(s.players[0].yuhuo,false);assert.equal(s.players[0].hand.length,2);assert.equal(handLimit(s,0),4);});
test('Y5 真实毁堤至第3轮：已有盟者获得余祸即失去，同调用蒋清盟后及第4轮也不残留',()=>{let s=fx();s.turn=1;s=step(s,{type:'USE_HUIDI',playerId:1});for(let i=0;i<30&&!(s.round===2&&s.skillPrompt?.type==='lianmou');i++)s=advance(s);assert.equal(s.round,2);assert.equal(s.skillPrompt?.type,'lianmou');s=step(s,{type:'LIANMOU_OFFER',accept:true});assert.equal(s.players[0].meng,true);for(let i=0;i<30&&!(s.round===3&&s.skillPrompt?.type==='lianmou');i++)s=advance(s);assert.equal(s.round,3);assert.equal(s.skillPrompt?.type,'lianmou');assert.equal(s.players[0].meng,false);assert.equal(s.players[0].yuhuo,false);s=step(s,{type:'LIANMOU_OFFER',accept:false});assert.equal(s.players[0].yuhuo,false);for(let i=0;i<30&&!(s.round===4&&s.skillPrompt?.type==='lianmou');i++)s=advance(s);assert.equal(s.round,4);assert.equal(s.players[0].yuhuo,false);assert.equal(s.log.filter(l=>l.text.includes('所有存活角色失去【冲淹】')).length,1);});
test('Y6 获得盟后立即消耗改目标，失盟不恢复余祸；新轮清盟/拒绝也不重加、不重复log',()=>{let s=fx();s.players[0].yuhuo=true;s=offer(s,true);assert.equal(s.players[0].yuhuo,false);const cleared=s.log.filter(l=>l.text.includes('失去【余祸】')).length;assert.equal(cleared,1);const card=s.players[1].hand.find(c=>c.kind==='sha')!;assert.ok(card);s=step(s,{type:'AI_PLAY',playerId:1,cardId:card.id,target:2});assert.equal(s.skillPrompt?.type,'target');s=step(s,{type:'SKILL_MODE',operation:'remove'});s=step(s,{type:'SKILL_SELECT',playerId:2});s=step(s,{type:'SKILL_CONFIRM'});assert.equal(s.players[0].meng,false);assert.equal(s.players[0].yuhuo,false);s=step(s,{type:'CANCEL'});s=step(s,{type:'CANCEL'});assert.equal(s.log.filter(l=>l.text.includes('失去【余祸】')).length,cleared);s.turn=0;s=advance(s);assert.equal(s.skillPrompt?.type,'lianmou');assert.equal(s.players[0].meng,false);s=step(s,{type:'LIANMOU_OFFER',accept:false});assert.equal(s.players[0].yuhuo,false);assert.equal(s.log.filter(l=>l.text.includes('失去【余祸】')).length,cleared);});
test('Y7 无盟余祸不会因普通选择/取消被误清，持续扣减上限',()=>{let s=fx();s.players[0].yuhuo=true;give(s,0,'sha');s=step(s,{type:'SELECT_CARD',cardId:s.players[0].hand[0].id});s=step(s,{type:'CANCEL'});assert.equal(s.players[0].yuhuo,true);assert.equal(handLimit(s,0),3);assert.equal(s.log.filter(l=>l.text.includes('失去【余祸】')).length,0);});
test('Y8 德川固定上限优先保留，但余祸flag仍应在获得盟时即时失去',()=>{let s=fx();s.players[0].charId='tokugawa_gashuin';s.players[0].hp=2;s.players[0].maxHp=4;s.players[0].yuhuo=true;s.players[0].permanentHandLimitBonus=2;s=offer(s,true);assert.equal(s.players[0].yuhuo,false);assert.equal(handLimit(s,0),4);assert.equal(s.players[0].permanentHandLimitBonus,2);});
writeFileSync(`${dir}/yuhuo-report.json`,JSON.stringify({passed,failed,events},null,2));console.log(JSON.stringify({passed:passed.length,failed:failed.length,failures:failed.map(x=>({name:x.name,error:x.error}))},null,2));if(failed.length)process.exitCode=1;
