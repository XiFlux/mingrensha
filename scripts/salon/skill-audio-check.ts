import assert from 'node:assert/strict';
import {hitFeedback} from '../../src/salon/audio/useGameSfx';
import {createGame, reducer} from '../../src/salon/game/reducer';
import {playerView} from '../../src/salon/online/engine';
import type {GameState} from '../../src/salon/game/types';

function table() {
  const s=createGame({mode:'identity5',seed:19,chars:['du','hudie','ruan','zhou','zhang'],
    roles:['commander','staff','rebel','rebel','agent']});
  const players=s.players.map((p,i)=>({...p,hand:[],equips:{},hp:4,maxHp:5,isHuman:i===0,armorPoints:0}));
  return {...s,players,turn:0,phase:'play' as const,ask:null,pending:null,skillPrompt:null,effectQueue:[]};
}
const lines=(s:GameState)=>(s.boardCues??[]).flatMap(c=>c.kind==='skill-voice'?[c.key]:[]);
const activations=(s:GameState,skill:string)=>(s.boardCues??[]).flatMap(c=>c.kind==='skill-activation'&&c.skill===skill?[c.pid]:[]);
function nextTurn(s:GameState,turn:number) {
  return reducer({...s,turn,phase:'play',skillPrompt:null,players:s.players.map(p=>({...p,hand:[]}))},{type:'END_TURN'});
}
{
  const opening=table();
  opening.firstTurn=0;
  opening.players[0].charId='jiang';
  let s=reducer(opening,{type:'USE_HUIDI',playerId:0});
  assert.deepEqual(lines(s),['jiang/huidi-1']);
  assert.deepEqual(activations(s,'huidi'),[0]);
  assert.deepEqual(activations(reducer(s,{type:'USE_HUIDI',playerId:0}),'huidi'),[0]);
  assert.deepEqual(lines(reducer(s,{type:'USE_HUIDI',playerId:0})),lines(s));
  assert.deepEqual(lines(nextTurn(s,3)),lines(s));
  s=nextTurn(s,4);
  assert.deepEqual(lines(s).slice(-2),['jiang/chongyan','jiang/lianmou-2']);
  assert.deepEqual(activations(s,'lianmou'),[0]);
  s=nextTurn(s,4);
  assert.deepEqual(lines(s).slice(-2),['jiang/yuhuo','jiang/lianmou-1']);
  s=nextTurn(s,4);
  assert.equal(lines(s).filter(k=>k==='jiang/yuhuo').length,2);
  for (const viewer of [0,1,2,3,4]) {
    const view=playerView(s,viewer);
    assert.deepEqual(lines(view),lines(s));
    for (const c of view.boardCues??[]) if(c.kind==='skill-voice') assert.deepEqual(Object.keys(c).sort(),['id','key','kind','pid']);
    assert.ok(view.players.every(p=>p.id===viewer||p.roleOpen||p.role==null));
  }
  s.players=s.players.map(p=>({...p,yuhuo:false}));
  assert.equal(lines(nextTurn(s,4)).filter(k=>k==='jiang/yuhuo').length,2);
}
for (const [damage,armor,lost] of [[1,0,1],[2,0,2],[2,1,1],[2,2,0]]) {
  const before=table();
  assert.deepEqual(before.healthLossCues,[]);
  before.players[1].armorPoints=armor;
  const after=reducer({...before,phase:'resolving',pending:{type:'sha',source:0,target:1,dmg:damage,black:false,wx:true}},{type:'RESOLVE'});
  assert.equal(before.players[1].hp-after.players[1].hp,lost);
  const expected=lost?[{pid:1,sound:'hurt',amount:lost}]:[];
  assert.deepEqual(hitFeedback(before,after),expected);
  assert.deepEqual(hitFeedback(playerView(before,2),playerView(after,2)),expected);
  assert.deepEqual(hitFeedback(after,after),[]);
}
{
  const before=table();
  before.players[0].charId='huang';
  before.players[0].hp=6;before.players[0].maxHp=6;
  before.players[0].armorPoints=2;
  before.turn=1;
  delete before.healthLossCues; // persisted pre-cue room
  const after=reducer(before,{type:'SHULU',playerId:1,target:0});
  for (const p of after.players) assert.deepEqual(activations(playerView(after,p.id),'shulu'),[1]);
  assert.deepEqual(activations(reducer(after,{type:'SHULU',playerId:1,target:0}),'shulu'),[1]);
  assert.equal(after.players[0].hp,5);
  assert.equal(after.players[0].armorPoints,3);
  assert.deepEqual(hitFeedback(before,after),[{pid:0,sound:'hp-loss',amount:1}]);
  assert.deepEqual(hitFeedback(playerView(before,3),playerView(after,3)),hitFeedback(before,after));
  assert.deepEqual(hitFeedback(after,reducer(after,{type:'SHULU',playerId:1,target:0})),[]);
  assert.deepEqual(hitFeedback(before,{hurt:{key:123,playerId:2,amount:1}}),[{pid:2,sound:'hurt',amount:1}]);
}
console.log('Jiang round voices, public projections, armor, multi-point damage, HP costs, and legacy feedback passed');
