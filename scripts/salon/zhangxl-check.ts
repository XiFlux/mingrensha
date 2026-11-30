import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createGame,reducer,bangzhuUsability,fudiTargets,legalTargets,cardUsability,predictDamage,aiDecide,type Action} from '../../src/salon/game/reducer';
import {buildDeck} from '../../src/salon/game/cards';
import {decisionOwner,playerView,allowedAction} from '../../src/salon/online/engine';
import {physicalZones} from './mixed-sim-policy';
import type {GameState,CardKind,Mode} from '../../src/salon/game/types';
const passed:string[]=[];function test(name:string,f:()=>void){f();passed.push(name);console.log('PASS',name);}
function fixture(mode:Mode='identity5'):GameState {
 const n=mode==='identity8'?8:mode==='team4'?4:mode==='landlord3'?3:mode==='demo6'?6:5;
 const s=createGame({mode,seed:1940,chars:['zhangxl','du','ruan','hudie','zhou','zhang','mengxd','wangyq'].slice(0,n),roles:mode==='identity8'?['staff','commander','staff','rebel','rebel','rebel','rebel','agent']:mode==='identity5'?['staff','commander','rebel','rebel','agent']:undefined,skillDemo:true});
 s.players=s.players.map((p,i)=>({...p,hp:4,maxHp:4,hand:[],equips:{},armorPoints:0,isHuman:false,skillsDisabled:i!==0}));
 return {...s,deck:buildDeck('junzheng'),discard:[],table:[],turn:0,phase:'play',viewerId:0,pending:null,effectQueue:[],skillPrompt:null,dying:null,ask:null,wuxie:null,damageContext:null,cardUse:null,turnEnd:null,hurt:null,aim:null,stats:undefined};
}
function give(s:GameState,pid:number,kind:CardKind){const i=s.deck.findIndex(c=>c.kind===kind);assert(i>=0);const c=s.deck.splice(i,1)[0];s.players[pid].hand.push(c);return c;}
function act(s:GameState,a:Action,pid?:number){return reducer({...s,viewerId:pid??decisionOwner(s)??s.turn},a);}
function settle(s:GameState){for(let i=0;i<100&&s.phase==='resolving';i++)s=act(s,{type:'RESOLVE'});return s;}
function hit(s:GameState,amount=1,source=1){s={...s,phase:'resolving',turn:source,pending:{type:'sha',source,target:0,dmg:amount,black:false},ask:null};const out=settle(s);return out.phase==='respond'?settle(act(out,{type:'GIVE_UP'},0)):out;}
const ids=(s:GameState)=>physicalZones(s).map(z=>z.card.id).sort();
test('帮主无需手牌，失去1点体力而不抵扣护甲，不记录伤害或触发附敌',()=>{
 let s=fixture();s.players[0].armorPoints=2;assert(bangzhuUsability(s,0).ok);s=act(s,{type:'BANGZHU',playerId:0});assert.equal(s.players[0].hp,3);assert.equal(s.players[0].armorPoints,2);assert(s.players[0].bangzhuUsed);assert.equal(s.pending?.type,'bangzhu');assert(!s.skillPrompt);assert(!s.aim);assert.equal(s.stats?.dmg[0]??0,0);assert(!s.players[0].fudi?.length);
});
test('帮主全目标群攻，手牌不弃置，群攻为虚拟实体，不消耗牌堆实体',()=>{
 let s=fixture();const c=give(s,0,'shan'),before=ids(s);s=settle(act(s,{type:'BANGZHU',playerId:0}));assert.deepEqual(s.players.map(p=>p.hp),[3,3,3,3,3]);assert(s.players[0].hand.some(x=>x.id===c.id));assert(!s.discard.length);assert(s.table.some(t=>t.card.virtual&&t.card.kind==='nanman'));assert.deepEqual(ids(s),before);
});
test('八人七目标、2v2包含队友、斗地主与试演沿用同一群攻',()=>{
 for(const mode of ['identity8','team4','landlord3','demo6'] as const){let s=fixture(mode),before=ids(s);s=act(s,{type:'BANGZHU',playerId:0});s=act(s,{type:'RESOLVE'});assert.equal(s.pending?.type,'aoe');assert.equal(s.pending?.type==='aoe'?s.pending.queue.length:0,s.players.length-1);s=settle(s);assert(s.players.every(p=>p.hp===3));assert.deepEqual(ids(s),before);}
});
test('群攻遵循戏骨免疫，目标各自无懈与杀响应，不整张抵消',()=>{
 let s=fixture();s.players[4].charId='lanping';s.players[4].skillsDisabled=false;s.players[4].lp={awakened:false,weian:1,weianLost:false,xigu:true,luanquan:false};give(s,1,'wuxie');give(s,2,'sha');s.players[1].isHuman=true;s=settle(act(s,{type:'BANGZHU',playerId:0}));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,1);s=settle(act(s,{type:'WUXIE',use:true},1));assert.deepEqual(s.players.map(p=>p.hp),[3,4,4,3,4]);
});
test('每个出牌阶段限一次，重进出牌阶段恢复；非当前、禁技与非张啸林拒绝',()=>{
 let s=fixture();s=settle(act(s,{type:'BANGZHU',playerId:0}));assert(!bangzhuUsability(s,0).ok);assert.equal(act(s,{type:'BANGZHU',playerId:0}).players[0].hp,3);for(let i=0;i<5;i++)s=act(s,{type:'END_TURN'});assert.equal(s.turn,0);assert(bangzhuUsability(s,0).ok);
 s.players[0].skillsDisabled=true;assert(!bangzhuUsability(s,0).ok);s.players[0].skillsDisabled=false;s.turn=1;assert(!bangzhuUsability(s,0).ok);assert(!bangzhuUsability(s,1).ok);
});
test('1体力可发动：先濒死救援，救回后继续群攻；阵亡则终止',()=>{
 for(const save of[false,true]){let s=fixture();s.players[0].hp=1;s.players[0].armorPoints=2;s.players[0].isHuman=true;if(save)give(s,0,'tao');s=act(s,{type:'BANGZHU',playerId:0});if(save){assert.equal(s.phase,'dying');assert.equal(s.players[0].armorPoints,2);assert(!s.table.length);s=act(s,{type:'DYING_SAVE'},0);assert.equal(s.pending?.type,'bangzhu');s=settle(s);assert.equal(s.players[0].hp,1);assert(s.players.slice(1).every(p=>p.hp===3));}else{s=settle(s);assert(!s.players[0].alive);assert(s.players.slice(1).every(p=>p.hp===4));assert(!s.table.length);}}
});
test('惧强同一回合多次受伤均加1；单次多点伤害只增加1',()=>{
 let s=fixture();s.players[0].hp=s.players[0].maxHp=8;s.players[1].hp=s.players[1].maxHp=10;give(s,1,'shan');give(s,1,'shan');assert.equal(predictDamage(s,0,1,1,false).amount,2);s=hit(s);assert.equal(s.players[0].hp,6);assert.equal(predictDamage(s,0,1,1,false).amount,2);s=hit(s);assert.equal(s.players[0].hp,4);s=hit(s,2);assert.equal(s.players[0].hp,1);assert.equal(s.log.filter(l=>l.text.includes('的【惧强】')).length,3);
});
test('惧强严格比较体力与实体手牌；相等、仅一项大于、虚拟牌与禁技不满足',()=>{
 for(const scenario of['hpEqual','handEqual','virtual','disabled']){let s=fixture();s.players[0].hp=3;s.players[1].hp=scenario==='hpEqual'?3:4;if(scenario==='handEqual'){give(s,0,'jiu');give(s,1,'shan');}else if(scenario==='virtual'){s.players[1].hand=[{id:'virtual-sha',kind:'sha',rank:1,suit:'spade',virtual:true}];}else give(s,1,'shan');if(scenario==='disabled')s.players[0].skillsDisabled=true;s=hit(s);assert.equal(s.players[0].hp,2,scenario);}
});
test('附敌只允许严格高体力，确认时重验；可交手牌或装备且保留实体',()=>{
 for(const equip of[false,true]){let s=fixture();s.players[0].isHuman=true;s.players[0].hp=3;s.players[2].hp=2;s.players[3].hp=1;const c=give(s,0,equip?'browning':'shan');if(equip){s.players[0].hand=[];s.players[0].equips.weapon=c;}const before=ids(s);s=hit(s);assert.equal(s.skillPrompt?.type,'fudi');assert(!fudiTargets(s,0).includes(2));assert(fudiTargets(s,0).includes(1));s=act(s,{type:'FUDI_CARD',cardId:c.id},0);s=act(s,{type:'FUDI_TARGET',playerId:1},0);s.players[1].hp=2;const invalid=act(s,{type:'FUDI_CONFIRM'},0);assert.equal(invalid.skillPrompt?.type,'fudi');assert(!invalid.players[1].hand.some(x=>x.id===c.id));s.players[1].hp=4;s=act(s,{type:'FUDI_CONFIRM'},0);assert(s.players[1].hand.some(x=>x.id===c.id));assert(!s.players[0].hand.some(x=>x.id===c.id));if(equip)assert(!s.players[0].equips.weapon);assert.deepEqual(ids(s),before);}
});
test('附敌禁止同类型使用及响应张啸林，对其他角色与其他类型仍合法',()=>{
 let s=fixture();s.players[0].isHuman=true;const gift=give(s,0,'jiu');give(s,0,'tao');s=hit(s);s=act(s,{type:'FUDI_CARD',cardId:gift.id},0);s=act(s,{type:'FUDI_TARGET',playerId:1},0);s=act(s,{type:'FUDI_CONFIRM'},0);const sha=give(s,1,'sha'),duel=give(s,1,'juedou');assert(!legalTargets(s,1,sha).includes(0));assert(legalTargets(s,1,sha).includes(2));assert(legalTargets(s,1,duel).includes(0));
 s.turn=0;const attack=give(s,0,'sha'),shan=give(s,1,'shan');s.players[1].isHuman=true;s=settle(act(s,{type:'AI_PLAY',playerId:0,cardId:attack.id,target:1}));assert.equal(s.phase,'respond');assert(!cardUsability({...s,viewerId:1},1,shan).ok);const hp=s.players[1].hp;s=act(s,{type:'GIVE_UP'},1);assert.equal(s.players[1].hp,hp-1);assert(s.players[1].hand.some(c=>c.id===shan.id));
});
test('附敌至张啸林下个结束阶段结束，经过受赠者回合仍保留',()=>{
 let s=fixture();s.players[0].fudi=[{pid:1,type:'基本牌'}];s.turn=1;s=act(s,{type:'END_TURN'});assert(s.players[0].fudi?.length);s.turn=0;s=act(s,{type:'END_TURN'});assert(!s.players[0].fudi?.length);
});
test('AI按全体群攻评估友伤与体力成本；联机只接受新版直接发动',()=>{
 let s=fixture();s.players[0].role='commander';s.players[1].role='staff';s.players.slice(2).forEach(p=>p.role='rebel');assert.equal(aiDecide(s)?.type,'BANGZHU');s.players[0].hp=1;assert.notEqual(aiDecide(s)?.type,'BANGZHU');s.players[0].hp=4;s.players[1].hp=1;assert.notEqual(aiDecide(s)?.type,'BANGZHU');s.players[0].isHuman=true;assert(allowedAction(s,0,{type:'BANGZHU',playerId:0}));assert(!allowedAction(s,1,{type:'BANGZHU',playerId:0}));const v=playerView(s,0);assert(bangzhuUsability(v,0).ok);
});
mkdirSync('output/checks/zhangxl-2026-11-05',{recursive:true});writeFileSync('output/checks/zhangxl-2026-11-05/rules.json',JSON.stringify({passed},null,2));
