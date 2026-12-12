// Published v2 package in the same Wasm used by the Windows client.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {callLocalEngine} from '../../src/local-engine/client';
import {createGame, reducer} from '../../src/salon/game/reducer';
import {playerView} from '../../src/salon/online/engine';
import type {GameState} from '../../src/salon/game/types';
const catalog = JSON.parse(readFileSync('public/assets/packages/index.json', 'utf8'));
callLocalEngine('salon/installCatalog', [catalog]);
function init() {
  return createGame({mode:'team4',seed:872,chars:['wangyq','du','caiyp','xixi'],humanIds:[0,1,2,3]});
}
function ask(s: GameState) {
  const p = s.skillPrompt;
  assert.ok(p?.type === 'package', 'missing package prompt in '+s.phase);
  return p;
}
function choose(s:GameState,...choices:string[]){
  const {source,windowId}=ask(s);
  const loaded = JSON.parse(JSON.stringify(s));
  return reducer({...loaded, viewerId:source},{type:'PACKAGE_CHOOSE',windowId,choices});
}
let s=init();
assert.deepEqual(s.players.map(p=>[p.hp,p.maxHp]),[[3,3],[4,4],[2,4],[3,7]]);
assert.equal(ask(s).skill,'bianjian');
assert.equal(ask(s).kind,'cards');
const ids=s.players[0].hand.slice(0,2).map(c=>c.id);
assert.equal(playerView(s,1).skillPrompt,null);
s=choose(s,...ids);
const previous=ask(s).windowId;
s=choose(s,'1');
assert.notEqual(ask(s).windowId,previous);
assert.equal(s.players[0].hand.length,4);
assert.equal(playerView(s,1).skillPrompt,null);
for(const id of ids) assert.ok(!JSON.stringify(playerView(s,1)).includes('"'+id+'"'));
const cancelled=choose(s);
assert.equal(cancelled.phase,'play');
assert.equal(cancelled.players[1].jian?.length??0,0);
assert.ok(ids.every(id=>cancelled.players[0].hand.some(c=>c.id===id)));
const split=choose(s,'3');
assert.equal(split.players[1].jian?.length,1);
assert.equal(split.players[3].jian?.length,1);
s=choose(s,'1');
assert.equal(s.players[1].jian?.length,2);
assert.equal(s.phase,'play');
for(const id of ids) assert.ok(!JSON.stringify(playerView(s,1)).includes('"'+id+'"'));
assert.equal(reducer(s,{type:'WYQ_MODE',mode:'zhijian'}).wyq??null,null);
s.players[1].jian!.push(s.deck.shift()!);
s.players[1].hand=[];
s.players[1].equips={armor:{id:'test-armor',kind:'vest',rank:5,suit:'heart'}};
for(const p of s.players) p.hand=[];
s=reducer(s,{type:'WYQ_MODE',mode:'chujian'});
assert.equal(s.wyq?.mode,'chujian');
s=reducer(s,{type:'TOGGLE_TARGET',playerId:1});
s=reducer(s,{type:'TOGGLE_TARGET',playerId:1});
s=reducer(s,{type:'WYQ_CONFIRM'});
function resolve(s:GameState){
  for(let i=0; i<30 && s.phase==='resolving'; i++)s=reducer(s,{type:'RESOLVE'});
  return s;
}
s=resolve(s);
assert.equal(s.skillPrompt?.type,'jianbonus');
s=resolve(reducer(s,{type:'JIANBONUS',use:true}));
assert.equal(s.players[1].hp,2);
assert.equal(s.players[1].equips.armor?.id,'test-armor');
assert.equal(s.players[1].jian?.length,0);
assert.equal(s.players[0].chujianUsed,true);
console.log('PASS 正式王亚樵，辨奸分配、跳过、恢复、遮蔽、除奸无视防具与增伤');
