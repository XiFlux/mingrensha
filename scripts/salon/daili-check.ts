import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildDeck, buildAnshaCards } from '../../src/salon/game/cards';
import { createGame, reducer, juntongUsability, legalTargets, maxTargets, playButtonState, aiDecide } from '../../src/salon/game/reducer';
import { allowedAction, decisionOwner, playerView } from '../../src/salon/online/engine';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';
const results:string[]=[];let serial=0;
function test(name:string,f:()=>void){f();results.push(name);console.log('PASS',name);}
function fixture(chars=['daili','du','ruan','hudie','zhou','zhang']):GameState {
 const s=createGame({mode:chars.length===5?'identity5':'demo6',seed:1946,chars,roles:chars.length===5?['staff','commander','rebel','rebel','agent']:undefined,skillDemo:true});
 s.players=s.players.map(p=>({...p,hand:[],equips:{},hp:4,maxHp:4,isHuman:false,armorPoints:0}));
 Object.assign(s,{deck:[...buildDeck('junzheng'),...buildAnshaCards(0)],discard:[],table:[],phase:'play',turn:0,viewerId:0,pending:null,skillPrompt:null,effectQueue:[],dying:null,ask:null,wuxie:null,turnEnd:null,damageContext:null,juntongMode:false,juntongAvailable:undefined,aim:null});
 return s;
}
function give(s:GameState,pid:number,kind:CardKind,ink=false):Card {
 let i=s.deck.findIndex(c=>c.kind===kind);let c=i>=0?s.deck.splice(i,1)[0]:{id:`fixture-${++serial}`,kind,suit:'heart' as const,rank:7};c={...c,ink:ink||undefined};s.players[pid].hand.push(c);return c;
}
function act(s:GameState,a:Parameters<typeof reducer>[1],viewer?:number){return reducer({...s,viewerId:viewer??decisionOwner(s)??s.turn},a);}
function settle(s:GameState){for(let i=0;i<60&&s.phase==='resolving';i++)s=act(s,{type:'RESOLVE'});return s;}
function use(s:GameState,c:Card,targets=[1,5]){return act(s,{type:'AI_PLAY',playerId:0,cardId:c.id,targets,juntong:true});}
function entities(s:GameState){return [...s.deck,...s.discard,...s.table.map(t=>t.card),...s.players.flatMap(p=>[...p.hand,...Object.values(p.equips),...(p.buildings??[]),...(p.jian??[])])].filter(c=>!c.virtual);}
test('军争104张含2张暗杀，戴笠额外洗入3张，编号唯一',()=>{
 assert.equal(buildDeck('junzheng').length,104);assert.equal(buildDeck('junzheng').filter(c=>c.kind==='ansha').length,2);
 for(const daili of [false,true]){const s=createGame({mode:'identity5',seed:1946,chars:[daili?'daili':'du','ruan','hudie','zhou','zhang'],roles:['commander','staff','rebel','rebel','agent']});const cards=entities(s);assert.equal(cards.length,daili?107:104);assert.equal(cards.filter(c=>c.kind==='ansha').length,daili?5:2);assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);assert.equal(s.log.filter(l=>l.text.includes('发动【暗流】')).length,daili?1:0);}
 const blank=createGame({mode:'demo6',seed:1,chars:['daili','du','ruan','hudie','zhou','zhang']});assert(!entities(blank).some(c=>c.kind==='ansha'));
});
test('开局洗入时机在基础发牌后，所有模式与随机种子一致',()=>{
 for(const mode of ['demo6','identity5','identity8','team4','landlord3'] as const){const n=mode==='identity8'?8:mode==='identity5'?5:mode==='team4'?4:mode==='landlord3'?3:6;const chars=['du','ruan','daili','hudie','zhou','zhang','mengxd','zhangxl'].slice(0,n);const roles=mode==='identity8'?['commander','staff','staff','rebel','rebel','rebel','rebel','agent'] as const:mode==='identity5'?['commander','staff','rebel','rebel','agent'] as const:undefined;const config={mode,seed:1999,chars,roles:roles?[...roles]:undefined,skillDemo:true};const a=createGame(config),b=createGame(config);assert.equal(entities(a).filter(c=>c.kind==='ansha').length,5);assert.deepEqual(a.deck,b.deck);assert(a.players.slice(1).every(p=>!p.hand.some(c=>c.id.startsWith('anliu-'))));}
});
test('军统支付一张成本，取得另一张实体暗杀，双低体力目标按座次结算',()=>{
 let s=fixture();s.players[1].hp=s.players[5].hp=2;const fee=give(s,0,'shan'),before=entities(s).map(c=>c.id).sort(),shot=s.deck.find(c=>c.kind==='ansha')!;
 s=use(s,fee,[5,1]);assert.equal(s.pending?.type,'juntong');assert(s.discard.some(c=>c.id===fee.id));assert(!s.table.length);assert(s.deck.some(c=>c.id===shot.id));
 s=act(s,{type:'RESOLVE'});assert.equal(s.pending?.type,'ansha');assert.equal(s.pending?.type==='ansha'?s.pending.target:null,1);assert.equal(s.effectQueue[0]?.type==='ansha'?s.effectQueue[0].target:null,5);assert.equal(s.table[0].card.id,shot.id);assert.equal(s.table[0].card.kind,'ansha');assert(!s.table.some(t=>t.card.id===fee.id));
 s=settle(s);assert.equal(s.players[1].hp,1);assert.equal(s.players[5].hp,1);assert(s.players[0].juntongUsed);assert(!juntongUsability(s,0).ok);assert.deepEqual(entities(s).map(c=>c.id).sort(),before);
});
test('八人纷争实局：军统可指定相邻第八席，实体总数107张守恒',()=>{
 let s=createGame({mode:'identity8',seed:1946,chars:['daili','du','ruan','hudie','zhou','zhang','mengxd','zhangxl'],roles:['commander','staff','staff','rebel','rebel','rebel','rebel','agent'],humanIds:[]});
 s={...s,deck:[...s.deck,...s.players.flatMap(p=>p.hand)],players:s.players.map(p=>({...p,hand:[]}))};s.players[1].hp=s.players[7].hp=2;const fee=give(s,0,'shan');assert(juntongUsability(s,0).ok);s=settle(use(s,fee,[7,1]));assert.equal(s.players[1].hp,1);assert.equal(s.players[7].hp,1);assert.equal(entities(s).length,107);assert.equal(new Set(entities(s).map(c=>c.id)).size,107);assert(s.players[0].juntongUsed);
});
test('超距、自身、重复、空选、三目标、虚拟牌和他人牌均不扣成本或次数',()=>{
 const s=fixture(),fee=give(s,0,'shan');for(const targets of [[1,2],[0],[1,1],[],[1,5,2]]){const out=use(s,fee,targets);assert.deepEqual(out,s);}
 const v={...fee,id:'virtual-cost',virtual:true};s.players[0].hand.push(v);assert.deepEqual(use(s,v,[1]),s);const other=give(s,1,'shan');assert.deepEqual(use(s,other,[1]),s);
});
test('取消技能/目标可重选，无牌堆暗杀时禁用，弃牌堆不参与检索',()=>{
 let s=fixture();const fee=give(s,0,'shan');s.players[0].isHuman=true;s=act(s,{type:'TOGGLE_JUNTONG'});assert(s.juntongMode);s=act(s,{type:'SELECT_CARD',cardId:fee.id});s=act(s,{type:'TOGGLE_TARGET',playerId:1});assert(playButtonState(s).ok);s=act(s,{type:'CANCEL_TARGET'});assert(!s.selectedTargets.length);s=act(s,{type:'CANCEL'});assert(!s.juntongMode);assert(!s.players[0].juntongUsed);assert(s.players[0].hand.some(c=>c.id===fee.id));
 s.discard=s.deck.filter(c=>c.kind==='ansha');s.deck=s.deck.filter(c=>c.kind!=='ansha');assert(!juntongUsability(s,0).ok);assert.deepEqual(use(s,fee,[1]),s);
});
test('实体暗杀仍可双目标，不占军统次数；普通角色保留体力门槛',()=>{
 let s=fixture();const card=give(s,0,'ansha');s.players[1].hp=1;s.players[5].hp=1;assert.deepEqual(legalTargets(s,0,card),[1,5]);assert.equal(maxTargets(s,0,card),2);s=settle(act(s,{type:'AI_PLAY',playerId:0,cardId:card.id,targets:[1,5]}));assert(!s.players[0].juntongUsed);assert(!s.players[1].alive&&!s.players[5].alive);
 s=fixture();s.players[0].charId='du';s.players[1].hp=1;assert(!legalTargets(s,0,card).includes(1));assert.equal(maxTargets(s,0,card),1);assert(!juntongUsability(s,0).ok);
});
test('双目标分别无懈，取消第一名目标不吞第二名',()=>{
 let s=fixture();const fee=give(s,0,'shan');give(s,1,'wuxie');s.players[1].isHuman=true;s=use(s,fee);s=settle(s);assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,1);s=act(s,{type:'WUXIE',use:true},1);s=settle(s);assert.equal(s.players[1].hp,4);assert.equal(s.players[5].hp,3);
});
test('军统弃墨触发达奋而非使用墨水的雪王摸牌，成本先结算',()=>{
 let s=fixture(['daili','shinji','junpei','du','ruan','zhou']);const fee=give(s,0,'shan',true);s=use(s,fee,[1]);assert.equal(s.players[0].hp,3);assert.equal(s.players[2].hand.length,0);assert.equal(s.pending?.type,'juntong');assert(s.discard.some(c=>c.id===fee.id&&!c.ink));s=settle(s);assert.equal(s.players[1].hp,3);
});
test('弃墨濒死先救援；救回继续检索，阵亡不获得或使用暗杀',()=>{
 for(const save of [false,true]){let s=fixture(['daili','du','shinji','ruan','zhou']);s.players[0].hp=1;const fee=give(s,0,'shan',true);if(save){give(s,1,'tao');s.players[1].isHuman=true;}const n=s.deck.filter(c=>c.kind==='ansha').length;s=use(s,fee,[4]);if(save){assert.equal(s.phase,'dying');assert.equal(s.pending?.type,'juntong');assert.equal(s.deck.filter(c=>c.kind==='ansha').length,n);s=act(s,{type:'DYING_SAVE'},1);assert.equal(s.phase,'resolving');s=settle(s);assert(s.players[0].alive);assert.equal(s.players[4].hp,3);assert.equal(s.deck.filter(c=>c.kind==='ansha').length,n-1);}else{s=settle(s);assert(!s.players[0].alive);assert.equal(s.players[4].hp,4);assert.equal(s.deck.filter(c=>c.kind==='ansha').length,n);}}
});
test('军统获得墨水暗杀按已知牌使用，触发雪王且不重复造牌',()=>{
 let s=fixture(['daili','junpei','du','ruan','zhou','zhang']);const fee=give(s,0,'shan');s.deck.find(c=>c.kind==='ansha')!.ink=true;const before=entities(s).length;s=settle(use(s,fee,[5]));assert.equal(s.players[1].hand.length,1);assert.equal(entities(s).length,before);assert.equal(s.players[5].hp,3);
});
test('出牌阶段限一次，下次出牌阶段恢复',()=>{
 let s=fixture();const fee=give(s,0,'shan');s=settle(use(s,fee));assert(!juntongUsability(s,0).ok);for(let i=0;i<6;i++)s=act(s,{type:'END_TURN'});assert.equal(s.turn,0);assert(!s.players[0].juntongUsed);assert(juntongUsability(s,0).ok);
});
test('AI使用军统检索实体；联机仅公开可检索布尔值，拒绝旧转化操作',()=>{
 let s=fixture();s.players[0].role='commander';s.players.slice(1).forEach(p=>p.role='rebel');const fee=give(s,0,'shan');const a=aiDecide(s);assert.equal(a?.type,'AI_PLAY');assert(a?.type==='AI_PLAY'&&a.juntong&&a.cardId===fee.id);s.players[0].isHuman=true;const v=playerView(s,0);assert.equal(v.juntongAvailable,true);assert(v.deck.every(c=>c.rank===0));assert(allowedAction(s,0,{type:'TOGGLE_JUNTONG'}));assert(!allowedAction(s,1,{type:'TOGGLE_JUNTONG'}));assert(!allowedAction(s,0,{type:'TOGGLE_ANLIU'} as never));v.juntongMode=true;assert(juntongUsability(v,0).ok);s.deck=s.deck.filter(c=>c.kind!=='ansha');assert.equal(playerView(s,0).juntongAvailable,false);
});
mkdirSync('output/checks/daili-2026-11-04',{recursive:true});writeFileSync('output/checks/daili-2026-11-04/rules.json',JSON.stringify({date:'2026-11-04',passed:results},null,2));
