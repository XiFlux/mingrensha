import assert from 'node:assert/strict';
import { buildDeck } from '../../src/salon/game/cards';
import { createGame, reducer, cardUsability, shaLimit, aiDecide, type Action } from '../../src/salon/game/reducer';
import { skillsOf } from '../../src/salon/game/skills';
import type { GameState, CardKind } from '../../src/salon/game/types';
import { allowedAction, decisionOwner, defaultDecision, playerView, timedDecision } from '../../src/salon/online/engine';

function game(): GameState {
  const s = createGame({mode:'team4', seed:1936, skillDemo:true, chars:['zhang','daili','jiang','songml'], humanIds:[0,1,2,3]});
  return {...s, turn:0, phase:'play', deck:buildDeck('junzheng'), discard:[], table:[], pending:null,
    mulligan:undefined, skillPrompt:null, roundQueue:[0,1,2,3], ask:null, effectQueue:[], selectedCardId:null,
    players:s.players.map((p,i)=>({...p, charId:['zhang','daili','jiang','songml'][i], hand:[], hp:4, maxHp:4, equips:{}, skillsDisabled:i!==0}))};
}
function give(s:GameState, pid:number, kind:CardKind) {
  const i=s.deck.findIndex(c=>c.kind===kind);
  assert(i>=0);
  const [c]=s.deck.splice(i,1);
  s.players[pid].hand.push(c);
  return c;
}
function act(s:GameState, a:Action, viewer=decisionOwner(s)??s.turn) {
  return reducer({...s, viewerId:viewer},a);
}
function settle(s:GameState) {
  for(let i=0;i<50&&s.phase==='resolving';i++) s=act(s,{type:'RESOLVE'});
  return s;
}

assert.deepEqual(skillsOf('zhang').map(sk=>sk.name),['整军','兵谏']);
{
  let s=game();
  const first=give(s,1,'sha'), second=give(s,2,'sha'), other=give(s,1,'shan');
  const virtual={...first,id:'virtual',virtual:true};
  s.players[1].hand.push(virtual);
  s=act(s,{type:'BINGJIAN',playerId:0});
  assert.equal(decisionOwner(s),0);
  assert.equal(s.players[0].bingjianUsed,undefined);
  assert.deepEqual(defaultDecision(s,0),{type:'BINGJIAN_CONFIRM',use:false});
  s=act(s,{type:'BINGJIAN_CONFIRM',use:false});
  assert.equal(s.phase,'play');
  assert(!s.players[0].bingjianUsed);
  s=act(act(s,{type:'BINGJIAN',playerId:0}),{type:'BINGJIAN_CONFIRM',use:true});
  assert(s.players[0].bingjianUsed);
  assert(s.boardCues?.some(c=>c.kind==='bingjian'));
  assert.equal(decisionOwner(s),1);
  assert.equal(playerView(s,0).skillPrompt,null);
  assert(!allowedAction(s,2,{type:'BINGJIAN_GIVE',cardId:first.id}));
  const timer=timedDecision(s)?.key;
  for(const id of [other.id,virtual.id,second.id]) {
    s=act(s,{type:'BINGJIAN_GIVE',cardId:id});
    assert.equal(decisionOwner(s),1);
  }
  s=act(s,{type:'SELECT_CARD',cardId:first.id});
  assert.equal(s.selectedCardId,first.id);
  assert.equal(playerView(s,2).selectedCardId,null);
  assert.equal(timedDecision(s)?.key,timer);
  s=act(s,{type:'BINGJIAN_GIVE',cardId:first.id});
  assert.equal(decisionOwner(s),2);
  assert.notEqual(timedDecision(s)?.key,timer);
  assert(!s.players[1].hand.some(c=>c.id===first.id));
  assert(s.players[0].hand.some(c=>c.id===first.id));
  s=act(s,{type:'BINGJIAN_GIVE',cardId:second.id});
  assert.deepEqual(defaultDecision(s,3),{type:'BINGJIAN_GIVE',cardId:null});
  s=act(s,{type:'BINGJIAN_GIVE',cardId:null});
  assert.equal(s.phase,'play');
  assert.equal(s.players[3].bingjianBan,'next');
  assert.equal(shaLimit(s,0),3);
  assert(s.players[0].bingjianUsed);
  s=act(s,{type:'BINGJIAN',playerId:0});
  assert.equal(s.phase,'play');
  assert(cardUsability({...s,shaUsed:true,shaTimes:2},0,first).ok);
  assert(!cardUsability({...s,shaUsed:true,shaTimes:3},0,first).ok);
  s=settle(act(s,{type:'END_TURN'}));
  assert.equal(s.players[0].bingjianBonus,0);
  assert(s.players[0].bingjianUsed);
  assert.equal(s.players[3].bingjianBan,'next');
  console.log('PASS 兵谏限定、同意与拒绝、联机轮询与隐藏手牌、按人计数、跨回合清理');
}
{
  let s=game();
  const sha=give(s,1,'sha');
  s.players[1].bingjianBan='next';
  s.players[1].equips.weapon={...sha,id:'test-weapon',kind:'tommy'};
  s=settle(act({...s,turn:1,phase:'resolving',pending:{type:'turnStep',source:1,step:'play'}},{type:'RESOLVE'}));
  assert.equal(s.players[1].bingjianBan,'active');
  assert(!cardUsability(s,1,sha).ok);
  assert(!cardUsability(s,1,{...sha,virtual:true}).ok);
  const out=act(s,{type:'AI_PLAY',playerId:1,cardId:sha.id,target:0});
  assert(out.players[1].hand.includes(sha));
  const response=settle(act({...s,phase:'resolving',pending:{type:'duel',source:0,target:1,cur:1,wx:true}}, {type:'RESOLVE'}));
  assert.equal(response.ask?.need,'sha');
  assert(cardUsability({...response,viewerId:1},1,sha).ok);
  assert(!settle(act(response,{type:'RESPOND',cardId:sha.id},1)).players[1].hand.some(c=>c.id===sha.id));
  s=settle(act(s,{type:'END_TURN'}));
  assert.equal(s.players[1].bingjianBan,undefined);
  s=settle(act({...s,turn:1,phase:'resolving',pending:{type:'turnStep',source:1,step:'play'}},{type:'RESOLVE'}));
  assert(cardUsability(s,1,sha).ok);
  console.log('PASS 禁杀只占下一个实际出牌阶段，配枪、虚拟与额外次数不能绕过，打出杀仍可');
}
for(const scenario of ['human','bot','mirror','vest','hit','disabled','aoe']) {
  let s=game();
  const sha=give(s,0,'sha'), shan=give(s,1,'shan');
  sha.suit='spade';
  if(scenario==='disabled')s.players[0].skillsDisabled=true;
  if(scenario==='bot')s.players[1].isHuman=false;
  const before=s.players[0].hand.length;
  if(scenario==='aoe') {
    s=settle(act({...s,phase:'resolving',pending:{type:'aoe',kind:'wanjian',source:0,queue:[1],wx:1}}, {type:'RESOLVE'}));
  } else {
    if(scenario==='mirror') {s.players[1].equips.armor={...shan,id:'test-mirror',kind:'mirror'};s.deck[0].suit='heart';}
    if(scenario==='vest') s.players[1].equips.armor={...shan,id:'test-vest',kind:'vest'};
    s=settle(act(s,{type:'AI_PLAY',playerId:0,cardId:sha.id,target:1}));
  }
  if(s.phase==='respond') s=settle(act(s,scenario==='mirror'?{type:'MIRROR_JUDGE'}:scenario==='hit'?{type:'GIVE_UP'}:{type:'RESPOND',cardId:shan.id},1));
  const triggered=['bot','human','mirror'].includes(scenario);
  assert.equal(s.log.filter(l=>l.text.includes('发动【整军】')).length,triggered?1:0,scenario);
  assert.equal(s.players[0].hand.length,before-(scenario==='aoe'?0:1)+(triggered?1:0),scenario);
}
console.log('PASS 整军区分真人闪、电脑闪、护心镜、防弹衣、受伤、禁技、万箭齐发');
{
  let s=game();
  for(const p of s.players)p.isHuman=false;
  s.players[0].team=s.players[1].team='alpha';
  s.players[2].team=s.players[3].team='beta';
  const ally=give(s,1,'sha'), foe=give(s,2,'sha');
  assert.equal(aiDecide(s)?.type,'BINGJIAN');
  s=act(s,{type:'BINGJIAN',playerId:0});
  assert.equal(s.phase,'play');
  assert(s.players[0].hand.some(c=>c.id===ally.id));
  assert(s.players[2].hand.some(c=>c.id===foe.id));
  assert.equal(s.players[2].bingjianBan,'next');
  console.log('PASS AI按公开阵营决定是否交牌');
}
