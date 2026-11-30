import assert from 'node:assert/strict';
import {createGame, reducer, type Action} from '../../src/salon/game/reducer';
import {receiveCards} from '../../src/salon/game/ink';
import {CAI_DEMO_CONFIG} from '../../src/salon/game/revisionDemos';
import {allowedAction,decisionOwner,playerView} from '../../src/salon/online/engine';
import type {GameState,Card,Suit} from '../../src/salon/game/types';

let seq=0;
const card=(suit:Suit,kind:Card['kind']='sha',rank=7):Card=>({id:`cai-test-${++seq}`,suit,kind,rank});
const trial=()=>createGame(CAI_DEMO_CONFIG);
const pass:Action={type:'CAI_PASS'};
function prompted(s:GameState){
  assert.ok(s.skillPrompt?.type==='qianru');
  return s.skillPrompt;
}
function give(s:GameState,target:number,cardIds:string[]){
  return reducer(s,{type:'QIANRU_GIVE',event:prompted(s).event,target,cardIds});
}
function fixture(){
  const s=reducer(trial(),pass);
  s.players=s.players.map(p=>({...p,hand:[],equips:{},hp:p.maxHp}));
  return s;
}
function hit(s:GameState,source:number,target:number){
  let n=reducer({...s,phase:'resolving',pending:{type:'sha',source,target,dmg:1,black:false,wx:true}},{type:'RESOLVE'});
  if(n.phase==='respond')n=reducer({...n,viewerId:target},{type:'GIVE_UP'});
  return n;
}
function test(name:string,fn:()=>void){fn();console.log('PASS',name);}

test('试演从2/4开局，普通摸牌按批触发，赠牌数量和收牌人由规则复核',()=>{
  const s=trial(),q=prompted(s);
  assert.deepEqual([s.players[0].hp,s.players[0].maxHp,q.count],[2,4,1]);
  const old=s.players[0].hand[0].id;
  assert.equal(give(s,0,[old]),s);assert.equal(give(s,1,[]),s);
  assert.equal(give(s,1,[old,old]),s);assert.equal(give(s,8,[old]),s);
  assert.equal(give(s,1,['invalid']),s);
  const dead={...s,players:s.players.map(p=>p.id===1?{...p,alive:false}:p)};
  assert.equal(give(dead,1,[old]),dead);
  const next=give(s,3,[old]);assert.equal(next.phase,'play');
  assert.ok(next.players[3].hand.some(c=>c.id===old));assert.equal(next.players[0].qianruTurn,next.turnSerial);
  assert.equal(reducer(s,pass).players[0].qianruTurn,undefined);
});
test('其他人的回合获得两张，只询问一次；结束补到体力上限，补牌也可转赠一次',()=>{
  let s=fixture();s.turn=1;s.roundQueue=[1,2,3];s.players[0].hp=1;
  const keep=card('heart');s.players[0].hand=[keep];
  const gains=[card('club'),card('spade')];s=reducer(receiveCards(s,0,gains),{type:'CAI_PASS'});
  assert.equal(prompted(s).count,2);
  assert.equal(give(s,3,[keep.id,keep.id]),s);
  s=give(s,3,[keep.id,gains[1].id]);assert.deepEqual(s.players[0].hand.map(c=>c.id),[gains[0].id]);
  s=reducer(s,{type:'END_TURN'});assert.equal(s.turn,1);assert.equal(s.players[0].hand.length,4);assert.equal(prompted(s).count,3);
  s=give(s,3,s.players[0].hand.slice(0,3).map(c=>c.id));assert.equal(s.turn,2);assert.equal(s.players[0].hand.length,1);
  s=reducer(s,{type:'END_TURN'});assert.equal(s.players[0].hand.length,1);assert.notEqual(s.skillPrompt?.type,'qianru');
});
test('地主准备摸牌与普通摸牌分开，第一批询问时第二批仍在牌堆',()=>{
  let s=createGame({mode:'landlord3',humanSeat:1,chars:['caiyp','du','ruan'],seed:92});
  assert.equal(prompted(s).count,1);assert.equal(s.players[0].hand.length,5);
  s=reducer(s,pass);assert.equal(s.phase,'resolving');
  s=reducer(s,{type:'RESOLVE'});assert.equal(prompted(s).count,2);assert.equal(s.players[0].hand.length,7);
});
test('隐恻按实体张数清空双方同花色手牌装备，自救后恢复原伤害流程',()=>{
  let s=fixture();s.players[0].hp=1;s.players[0].hand=[card('heart','sha',1),card('diamond')];
  s.players[0].equips.weapon=card('heart','mauser',2);
  s.players[1].hand=[card('club')];s.players[1].equips.armor=card('heart','vest',13);
  s=hit(s,1,0);assert.equal(s.skillPrompt?.type,'yince');assert.equal(decisionOwner(s),0);
  s=reducer(s,{type:'YINCE',suit:'heart'});assert.equal(s.players[0].hp,1);assert.equal(s.players[0].alive,true);
  assert.equal(s.players[0].hand.length,1);assert.equal(s.players[1].hand.length,1);
  assert.equal(s.players[0].equips.weapon,undefined);assert.equal(s.players[1].equips.armor,undefined);
  assert.equal(s.discard.length,3);assert.equal(s.phase,'play');assert.equal(s.damageContext,null);
  assert.equal(s.players[0].yinceRound,s.round);
  const cue=s.boardCues?.at(-1);
  assert.ok(cue?.kind==='yince');
  assert.deepEqual(cue.contest,{cai:0,opponent:1,ownCards:[{kind:'sha',rank:1},{kind:'mauser',rank:2}],opponentCards:[{kind:'vest',rank:13}]});
  for (const p of s.players) assert.deepEqual(playerView(s,p.id).boardCues?.at(-1),cue);
  const later={...s,round:s.round+1};
  assert.equal(hit(later,1,0).skillPrompt?.type,'yince');
  assert.notEqual(hit(s,1,0).skillPrompt?.type,'yince');
});
test('平局、放弃、无伤害来源、自身为伤害来源',()=>{
  let s=fixture();s.players[3].hp=1;s.players[0].hand=[card('spade'),card('diamond','tao')];s.players[1].hand=[card('spade')];
  const entered=hit(s,1,3);assert.equal(entered.skillPrompt?.type,'yince');
  const tie=reducer(entered,{type:'YINCE',suit:'spade'});assert.equal(tie.players[3].hp,0);assert.equal(tie.phase,'dying');
  const cue=tie.boardCues?.at(-1);
  assert.ok(cue?.kind==='yince' && cue.pid===3 && cue.contest?.cai===0 && cue.contest.opponent===1 && cue.own===cue.opposing);
  const activations=(s:GameState)=>(s.boardCues??[]).filter(c=>c.kind==='skill-activation'&&c.skill==='yince');
  assert.deepEqual(activations(entered),[]);
  for (const p of tie.players) assert.deepEqual(activations(playerView(tie,p.id)),[{kind:'skill-activation',id:cue.id-1,pid:0,skill:'yince'}]);
  const skipped=reducer(entered,pass);assert.equal(skipped.phase,'dying');assert.equal(skipped.players[0].yinceRound,undefined);
  assert.deepEqual(activations(skipped),[]);
  assert.notEqual(hit(s,0,3).skillPrompt?.type,'yince');
  const dying={...entered,skillPrompt:null,phase:'dying' as const,dying:{victim:3,source:null,queue:[0,1]}};
  assert.notEqual(reducer(dying,{type:'DYING_PASS'}).skillPrompt?.type,'yince');
  const loss={...dying,dying:{...dying.dying,source:1,hpLossOnly:true}};
  assert.notEqual(reducer(loss,{type:'DYING_PASS'}).skillPrompt?.type,'yince');
});
test('负体力仅回一点，继续求桃',()=>{
  let s=fixture();s.players[0].hand=[card('club'),card('diamond','tao')];s.players[3].hp=1;
  s=hit(s,1,3);s.players[3].hp=-1;s=reducer(s,{type:'YINCE',suit:'club'});
  assert.equal(s.players[3].hp,0);assert.equal(s.phase,'dying');
});
test('AI可赠牌与救援，联机仅本人能操作，旁观座位看不到私有状态',()=>{
  const s=trial();assert.ok(allowedAction(s,0,pass));assert.ok(!allowedAction(s,1,pass));
  const other=playerView(s,1);assert.equal(other.skillPrompt,null);assert.equal(other.caiResume,undefined);assert.equal(other.caiGains,undefined);
  assert.ok(other.players[0].hand.every(c=>c.rank===0));
  const bot=createGame({...CAI_DEMO_CONFIG,humanIds:[]});assert.equal(bot.skillPrompt,null);assert.equal(bot.players[0].qianruTurn,bot.turnSerial);
  let f=fixture();f.players[0].isHuman=false;f.players[0].hand=[card('heart')];f.players[3].hp=1;
  f=hit(f,1,3);assert.equal(f.players[3].hp,1);assert.equal(f.players[0].yinceRound,f.round);
});

test('隐恻弃牌引发葛城莲连击，求桃结束后继续处理弃牌触发',()=>{
  const f=fixture();f.players[1].charId='katsuragi_ren';f.players[1].isHuman=true;
  f.players[0].hand=[card('heart'),card('heart')];f.players[1].hand=[card('heart')];f.players[3].hp=1;
  let s=hit(f,1,3);assert.equal(s.skillPrompt?.type,'yince');
  s=reducer(s,{type:'YINCE',suit:'heart'});assert.equal(s.players[3].hp,1);
  assert.ok([s.pending,...s.effectQueue].some(e=>e?.type==='katsuragi' && e.source===1 && e.trigger===3));
});
test('求桃中收到手牌仍可赠出，再恢复原求桃座次',()=>{
  let f=fixture();f.players[3].hp=1;f.players[0].hand=[card('club','tao')];
  f=reducer(hit(f,1,3),pass);assert.equal(f.phase,'dying');
  const gift=card('heart');f=reducer(receiveCards(f,0,[gift]),{type:'CAI_PASS'});
  assert.equal(prompted(f).count,1);f=give(f,2,[gift.id]);
  assert.equal(f.phase,'dying');assert.equal(f.dying?.queue[0],0);assert.equal(f.dying.victim,3);
});
