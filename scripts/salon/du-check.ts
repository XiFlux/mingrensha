import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { callLocalEngine } from '../../src/local-engine/client';
import { buildDeck, isRed } from '../../src/salon/game/cards';
import { createGame, reducer, duBangzhuUsability, takeView, aiDecide, type Action } from '../../src/salon/game/reducer';
import { currentSkills } from '../../src/salon/game/skills';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';
import { allowedAction, decisionOwner, defaultDecision, playerView } from '../../src/salon/online/engine';
import { physicalZones } from './mixed-sim-policy';

function table():GameState {
  const s=createGame({mode:'demo6',seed:1931,skillDemo:true,chars:['du','huang','zhang','daili','songml','luxun']});
  s.players=s.players.map((p,id)=>({...p,isHuman:id===0,skillsDisabled:id!==0,hand:[],equips:{},hp:4,maxHp:4}));
  return {...s,deck:buildDeck('junzheng'),table:[],discard:[],turn:0,turnSerial:1,phase:'play',viewerId:0,
    skillPrompt:null,pending:null,effectQueue:[],ask:null,wuxie:null,caiGains:[],dying:null};
}
function give(s:GameState,pid:number,pick:CardKind|((c:Card)=>boolean)){
  const index=s.deck.findIndex(typeof pick==='string'?c=>c.kind===pick:pick);
  assert(index>=0);
  const card=s.deck.splice(index,1)[0]; s.players[pid].hand.push(card); return card;
}
function act(s:GameState,a:Action,pid=decisionOwner(s)??s.turn){return reducer({...s,viewerId:pid},a);}
function resolve(s:GameState) {
  for(let i=0;i<100 && s.phase==='resolving';i++)s=act(s,{type:'RESOLVE'});
  assert.notEqual(s.phase,'resolving');return s;
}
const ids=(s:GameState)=>physicalZones(s).map(z=>z.card.id).sort();
function choose(s:GameState,target:number,card?:Card) {
  s=act(s,{type:'DU_ACTIVATE'});
  if(card)s=act(s,{type:'DU_CARD',cardId:card.id});
  s=act(s,{type:'DU_TARGET',playerId:target});
  return act(s,{type:'DU_CONFIRM'});
}
function test(title:string,run:()=>void){run();console.log('PASS',title);}

test('旧存档兼容，帮主全体摸牌后虚拟使用，保留实体牌与体力，死者不摸，阶段限次',()=>{
  let s=table();s.players[5].alive=false;
  const before=ids(s);s=act(s,{type:'DU_BANGZHU',playerId:0});
  assert.deepEqual(s.players.map(p=>p.hand.length),[1,1,1,1,1,0]);
  assert.equal(s.players[0].hp,4); assert.equal(s.pending?.type,'bangzhu');
  s=act(s,{type:'RESOLVE'});assert.equal(s.pending?.type,'aoe');
  assert(s.table.at(-1)?.card.virtual);assert.equal(s.cardCalls?.at(-1)?.kind,'nanman');
  assert(!duBangzhuUsability({...s,phase:'play'},0).ok);
  assert.deepEqual(ids(s),before);
});

test('实体火并与烟利按本次伤害判定，受伤前已残血仍可选，护甲吸收后不可选',()=>{
  let s=table();const volley=give(s,0,'nanman');
  give(s,1,'sha');const gift=give(s,1,'shan');s.players[1].hp=2;
  give(s,2,'shan');s.players[2].armorPoints=1;
  give(s,3,'shan');s.players[3].hp=4;
  give(s,4,'sha');
  const equipment=give(s,4,'browning');s.players[4].hand.pop();s.players[4].equips.weapon=equipment;
  s.players[0].duDouble='yanli';s.players[0].duJiuhuLost=true;
  const before=ids(s);
  s=act(s,{type:'SELECT_CARD',cardId:volley.id});s=resolve(act(s,{type:'PLAY'}));
  assert.equal(s.skillPrompt?.type,'duYanli');
  if(s.skillPrompt?.type!=='duYanli')throw Error('missing 烟利');
  assert.deepEqual(s.skillPrompt.targets,[1,4]);assert.equal(s.players[3].hp,3);
  assert.equal(s.players[2].hp,4);assert.equal(s.players[2].armorPoints,0);
  assert.equal(s.players[0].duDamageTurn,s.turnSerial);
  assert(allowedAction(s,0,{type:'DU_ACTIVATE'}));assert(!allowedAction(s,1,{type:'DU_ACTIVATE'}));
  assert.equal(playerView(s,1).skillPrompt,null);
  s=act(s,{type:'DU_ACTIVATE'});s=act(s,{type:'DU_TARGET',playerId:3});
  assert.equal(s.skillPrompt?.type==='duYanli' && s.skillPrompt.target,undefined);
  s=act(s,{type:'DU_TARGET',playerId:1});s=act(s,{type:'DU_CONFIRM'});
  assert.equal(takeView(playerView(s,0))?.label,'烟利');assert(!JSON.stringify(playerView(s,0)).includes(gift.id));
  const req=s.takeRequest!;s=resolve(act(s,{type:'PICK_CARD',area:'hand',requestId:req.id,revision:req.revision,slot:0}));
  assert(s.players[0].hand.some(c=>c.id===gift.id));
  assert(s.skillPrompt?.type==='duYanli' && s.skillPrompt.remaining===1);
  s=choose(s,4); const second=s.takeRequest!;
  s=resolve(act(s,{type:'PICK_CARD',requestId:second.id,revision:second.revision,area:'weapon'}));
  assert(!s.players[4].equips.weapon);assert(s.players[0].hand.some(c=>c.id===equipment.id));
  assert.deepEqual(ids(s),before);
});

test('群发摸牌先处理蔡元培谦儒，随后接续同一次帮主群攻',()=>{
  let s=table();Object.assign(s.players[2],{charId:'caiyp',skillsDisabled:false,isHuman:true});
  s=act(s,{type:'DU_BANGZHU',playerId:0});
  assert.equal(s.skillPrompt?.type,'qianru');assert.equal(decisionOwner(s),2);
  assert.equal(s.table.length,0);
  if(s.skillPrompt?.type!=='qianru')throw Error('missing 谦儒');
  const gift=s.players[2].hand[0];
  s=act(s,{type:'QIANRU_GIVE',event:s.skillPrompt.event,target:3,cardIds:[gift.id]},2);
  assert(s.players[3].hand.some(c=>c.id===gift.id));
  s=act(s,{type:'RESOLVE'});
  assert.equal(s.pending?.type,'aoe');assert.equal(s.table.filter(t=>t.card.virtual && t.card.kind==='nanman').length,1);
});

test('受袭判红减至零的角色可触发烟利；按座次继续火并，只询问一次',()=>{
  let s=table();Object.assign(s.players[1],{charId:'wangyq',skillsDisabled:false,isHuman:true});
  const volley=give(s,0,'nanman');give(s,1,'shan');
  const top=s.deck.findIndex(c=>isRed(c.suit)); s.deck.unshift(...s.deck.splice(top,1));
  s=act(s,{type:'SELECT_CARD',cardId:volley.id});s=resolve(act(s,{type:'PLAY'}));
  assert.equal(s.phase,'respond');assert.equal(s.ask?.playerId,1);
  s=act(s,{type:'GIVE_UP'},1);assert.equal(s.skillPrompt?.type,'shouxi');
  s=resolve(act(s,{type:'SHOUXI',judge:true},1));
  assert(s.skillPrompt?.type==='duYanli' && s.skillPrompt.targets.includes(1));
  assert.equal(s.players[1].hp,4);assert(s.players.slice(2).every(p=>p.hp===3));
  s=resolve(act(s,{type:'DU_PASS'})); assert.equal(s.phase,'play');
});

test('救护仅在未造成伤害的出牌阶段末询问，红色手牌与目标均重验，两次分别结算',()=>{
  let s=table();s.players[0].hp=3;s.players[1].hp=2;s.players[2].maxHp=5;
  s.players[0].duDouble='jiuhu';s.players[0].duYanliLost=true;
  const black=give(s,0,c=>!isRed(c.suit)), red=give(s,0,c=>isRed(c.suit)), other=give(s,0,c=>isRed(c.suit));
  const before=ids(s);
  assert.notEqual(act({...s,players:s.players.map((p,i)=>i?p:{...p,duDamageTurn:s.turnSerial})},{type:'END_TURN'}).skillPrompt?.type,'duJiuhu');
  s=act(s,{type:'END_TURN'});assert.equal(s.skillPrompt?.type,'duJiuhu');
  s=act(s,{type:'DU_ACTIVATE'});
  s=act(s,{type:'DU_CARD',cardId:black.id});assert(!s.skillPrompt || !('cardId' in s.skillPrompt) || !s.skillPrompt.cardId);
  s=act(s,{type:'DU_CARD',cardId:red.id});s=act(s,{type:'DU_TARGET',playerId:2});
  assert(s.skillPrompt?.type==='duJiuhu' && s.skillPrompt.target===undefined);
  s=act(s,{type:'DU_TARGET',playerId:1});assert.equal(playerView(s,0).skillPrompt?.type,'duJiuhu');
  s=resolve(act(s,{type:'DU_CONFIRM'}));assert.equal(s.players[1].hp,3);
  assert(s.skillPrompt?.type==='duJiuhu' && s.skillPrompt.remaining===1);
  s=resolve(choose(s,0,other));assert.equal(s.players[0].hp,4);assert.equal(s.turn,1);
  assert.deepEqual(ids(s),before);
});

test('两条择途分支均从真实结束及准备阶段进入，强化后永久保有所选技能',()=>{
  let s=table();
  s=act(s,{type:'END_TURN'}); assert(s.players[0].duYanliLost);assert(!s.players[0].duJiuhuLost);
  for(let i=0;i<5;i++)s=resolve(act(s,{type:'END_TURN'}));
  assert.equal(s.turn,0); s=resolve(act(s,{type:'DU_BANGZHU',playerId:0}));
  assert.equal(s.skillPrompt?.type,undefined); s=resolve(act(s,{type:'END_TURN'}));assert(s.players[0].duJiuhuLost);
  for(let i=0;i<5;i++)s=resolve(act(s,{type:'END_TURN'}));
  assert.equal(s.skillPrompt?.type,'duZetu');
  const restored=act(s,{type:'DU_ZETU',choice:'restore'}).players[0];
  assert.equal(restored.maxHp,3); assert.equal(restored.hp,3);
  assert.equal(currentSkills(restored).length,4);
  for(const choice of ['jiuhu','yanli'] as const){
    const du=act(s,{type:'DU_ZETU',choice}).players[0];
    assert.equal(du.maxHp,4);assert.equal(du.duDouble,choice);
    assert.deepEqual(currentSkills(du).map(x=>x.id),['du_bangzhu',choice]);
  }
});

test('联机只允许当前席位发动、超时跳过可选技；AI使用同一帮主结算',()=>{
  const s=table();assert(allowedAction(s,0,{type:'DU_BANGZHU',playerId:0}));
  assert(!allowedAction(s,0,{type:'DU_BANGZHU',playerId:1}));
  s.players[0].hp=3;give(s,0,'tao');
  const pr=act(s,{type:'END_TURN'});assert.equal(defaultDecision(pr,0)?.type,'DU_PASS');
  s.players[0].isHuman=false;
  assert.equal(aiDecide(s)?.type,'DU_BANGZHU');
});

// Earlier cases exercise saves from before the package runtime. Install the
// published rules only for the current package and its opt-in extensions.
callLocalEngine('salon/installCatalog',[JSON.parse(readFileSync('public/assets/packages/index.json','utf8'))]);

test('新版帮主仅其他存活角色摸牌，放弃本次烟利后仍可在实体火并结算时发动',()=>{
  let s=table();s.players[5].alive=false;
  assert.equal(s.players[0].packSheet?.capabilities?.['loot-once-per-play'],'yanli');
  const first=give(s,0,'nanman'), second=give(s,0,'nanman');
  for(let i=0;i<3;i++)give(s,1,'sha');
  give(s,1,'shan');give(s,1,'shan');
  s.players[0].duDouble='yanli';s.players[0].duJiuhuLost=true;
  const before=ids(s);
  s=act(s,{type:'DU_BANGZHU',playerId:0});
  assert.deepEqual(s.players.map(p=>p.hand.length),[2,6,1,1,1,0]);
  assert.equal(s.pending?.type,'bangzhu');
  s=resolve(s);
  assert.equal(s.skillPrompt?.type,'duYanli');
  assert.equal(defaultDecision(s,0)?.type,'DU_PASS');
  s=resolve(act(s,{type:'DU_PASS'}));assert.equal(s.phase,'play');
  assert(!duBangzhuUsability(s,0).ok);
  s=act(s,{type:'SELECT_CARD',cardId:first.id});s=resolve(act(s,{type:'PLAY'}));
  assert.equal(s.skillPrompt?.type,'duYanli');
  s=choose(s,1);
  const r=s.takeRequest!;
  s=resolve(act(s,{type:'PICK_CARD',requestId:r.id,revision:r.revision,area:'hand',slot:0}));
  assert(s.skillPrompt?.type==='duYanli' && s.skillPrompt.continuation);
  s=resolve(act(s,{type:'DU_PASS'}));assert.equal(s.phase,'play');
  const restored:GameState=JSON.parse(JSON.stringify(s));
  give(restored,1,'sha');
  s=act(restored,{type:'SELECT_CARD',cardId:second.id});s=resolve(act(s,{type:'PLAY'}));
  assert.equal(s.phase,'play');assert.equal(s.skillPrompt?.type,undefined);
  assert.equal(s.players[1].hp,4);assert(s.players[1].hand.length>0);
  assert.deepEqual(ids(s),before);
});
