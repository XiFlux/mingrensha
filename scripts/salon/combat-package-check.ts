import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { callLocalEngine } from '../../src/local-engine/client';
import { createGame, reducer } from '../../src/salon/game/reducer';
import type { Card, GameState, PackagePrompt } from '../../src/salon/game/types';
import { playerView } from '../../src/salon/online/engine';

const catalog = JSON.parse(readFileSync('public/assets/packages/index.json', 'utf8'));
for (const id of ['xixi','majin']) {
  const row = catalog.packages.find((pack: {characterId:string})=>pack.characterId===id);
  const raw = readFileSync('public/assets/packages/'+row.filename).toString('base64');
  const decoded = callLocalEngine<{character:{id:string; hp:number; initialHp:number; maxHp:number}}>('package/decode-v2',[raw]);
  assert.equal(decoded.character.id,id);
  if (id==='xixi') assert.deepEqual([decoded.character.hp,decoded.character.initialHp,decoded.character.maxHp],[3,3,7]);
}
callLocalEngine('salon/installCatalog', [catalog]);
const card = (id: string, kind: Card['kind']): Card => ({id, kind, suit:'heart', rank:5});
function start(character: string) {
  const s = createGame({mode:'identity5', seed:7418, chars:[character,'du','huang','zhang','yuge'],
    roles:['commander','staff','rebel','rebel','agent']});
  for (const p of s.players) {
    p.hand = [];
    p.equips = {};
    p.isHuman = true;
  }
  return s;
}
function prompt(s: GameState): PackagePrompt {
  const p = s.skillPrompt;
  assert.equal(p?.type,'package');
  if (p?.type !== 'package') throw new Error('Missing package prompt');
  return p;
}
function decide(s: GameState, choices: string[]) {
  const p = prompt(s);
  return reducer(s,{type:'PACKAGE_CHOOSE',windowId:p.windowId,choices});
}
function reload(s: GameState): GameState { return JSON.parse(JSON.stringify(s)); }

{
  let s = start('xixi');
  assert.equal(s.players[0].packMarks?.['xixi/huanling/familiarDormant'],1);
  s.players[0].hp = 3;
  s.players[0].maxHp = 6;
  s.players[0].hand = [card('academy-wine','jiu'),card('academy-coat','vest'),card('academy-weapon','mauser'),card('academy-cost','shan')];
  s = reducer(s,{type:'AI_PLAY',playerId:0,cardId:'academy-wine'});
  s = reducer(s,{type:'RESOLVE'});
  s = reducer(s,{type:'AI_PLAY',playerId:0,cardId:'academy-coat'});
  s = reducer(s,{type:'AI_PLAY',playerId:0,cardId:'academy-weapon'});
  s = reducer(s,{type:'END_TURN'});
  assert.equal(s.players[0].hp,4);
  assert.equal(s.players[0].packMarks?.['xixi/huanling/familiarLevel'],1);
  assert.equal(s.skillPrompt?.type,'package');
  const seat1 = playerView(s,1);
  assert.equal(seat1.skillPrompt,null);
  assert.ok(!('reclaimLosses' in seat1));
  s = decide(reload(s),['academy-wine']);
  s = decide(reload(s),['card']);
  assert.ok(!JSON.stringify(playerView(s,1)).includes('academy-cost'));
  s = decide(reload(s),['academy-cost']);
  assert.ok(s.players[0].hand.some(c=>c.id==='academy-wine'));
  assert.ok(!s.discard.some(c=>c.id==='academy-cost'||c.id==='academy-wine'));
  assert.equal(s.turn,1);
}

{
  let s = start('xixi');
  const owner = s.players[0];
  owner.packMarks = {'xixi/huanling/familiarLevel':3};
  owner.hp = 5;
  owner.maxHp = 6;
  owner.hand = [card('visible-offering','shan'),{...card('masked-offering','ansha'),ink:true}];
  owner.equips = {armor:card('equipped-offering','vest')};
  s.discard = [card('reclaim-basic','tao'),card('reclaim-basic-alt','shan'),card('reclaim-trick','wuzhong'),card('reclaim-equip','mirror')];
  Object.assign(s,{reclaimLosses:{0:s.discard.map(c=>c.id)}});
  s = reducer(s,{type:'END_TURN'});
  const selection = prompt(s);
  assert.deepEqual([selection.min,selection.max,selection.optional,selection.distinctCategory],[1,3,false,true]);
  assert.deepEqual(selection.options?.map(o=>[o.category,o.card?.kind]),[
    ['基本牌','tao'],['基本牌','shan'],['锦囊牌','wuzhong'],['装备牌','mirror'],
  ]);
  assert.deepEqual(decide(s,['reclaim-basic','reclaim-basic-alt']),s);
  assert.deepEqual(decide(s,['reclaim-basic','reclaim-basic']),s);
  s = decide(reload(s),['reclaim-equip','reclaim-basic','reclaim-trick']);
  assert.deepEqual(s.players[0].hand.map(c=>c.id),['visible-offering','masked-offering']);
  s = decide(reload(s),['card']);
  assert.deepEqual(prompt(s).options?.map(o=>[o.zone,o.card?.kind,o.hidden]),[
    ['手牌','shan',undefined],['手牌',undefined,true],['装备区','vest',undefined],
  ]);
  const rendered = prompt(playerView(s,0)).options;
  assert.deepEqual(rendered?.find(o=>o.id==='masked-offering'),{id:'masked-offering',label:'墨水牌',hidden:true,zone:'手牌'});
  assert.equal(playerView(s,1).skillPrompt,null);
  assert.ok(!JSON.stringify(playerView(s,1)).includes('masked-offering'));
  s = decide(reload(s),['masked-offering']);
  assert.deepEqual(s.players[0].hand.map(c=>c.id),['visible-offering','reclaim-equip','reclaim-basic','reclaim-trick']);
  assert.equal(s.players[0].hp,5);
  assert.equal(s.turn,1);
}

{
  let s = start('majin');
  assert.equal(s.players[0].armorPoints,1);
  s.players[0].hp = 4;
  s.players[0].maxHp = 5;
  s.players[0].armorPoints = 0;
  s = reducer({...s,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:1,black:false}},{type:'RESOLVE'});
  assert.equal(s.phase,'respond');
  s = reducer(s,{type:'GIVE_UP'});
  s = decide(reload(s),['launch']);
  s = decide(s,['1']);
  assert.equal(s.skillPrompt?.type,'package');
  if (s.skillPrompt?.type === 'package') {
    assert.deepEqual(s.skillPrompt.options?.map(x=>x.id),['0','2','3','4']);
  }
  assert.equal(playerView(s,1).skillPrompt,null);
  s = decide(reload(s),['2']);
  assert.deepEqual(s.boardCues?.flatMap(c=>c.kind==='volley-projectile'?[[c.pid,c.target,c.amount]]:[]),[[0,1,2],[0,2,2]]);
  assert.ok(!('combatStack' in s));
}
{
  let s = createGame({mode:'landlord3', seed:117, chars:['daili','gaoyu_haosi','lanping'], humanIds:[0,1,2]});
  Object.assign(s, {phase:'play', turn:0, pending:null, effectQueue:[], skillPrompt:null, ask:null});
  s.players[0].hp = 4;
  s.players[0].hand = [card('opening-duel','juedou'), card('landlord-slash','sha')];
  s.players[1].hp = s.players[1].maxHp = 1;
  s.players[1].hand = [card('last-slash','sha')];
  s.players[2].hand = [];
  s = reducer(s,{type:'AI_PLAY',playerId:0,cardId:'opening-duel',target:1});
  s = reducer(s,{type:'RESOLVE'});
  assert.equal(s.phase,'respond');
  assert.equal(s.ask?.playerId,1);
  const pending = s.pending;
  assert.equal(pending?.type,'duel');
  if (pending?.type !== 'duel') throw Error('Expected the duel response');
  s = reducer(reload({...s,viewerId:1}),{type:'RESPOND',cardId:'last-slash'});
  assert.equal(s.players[1].alive,false);
  assert.equal(s.players[2].alive,true);
  // Cover both the new snapshot and the window already serialized by previous builds.
  const stale: GameState = {...s,phase:'respond',pending:{...pending,cur:0},ask:{playerId:0,need:'sha',text:'legacy prompt'}};
  for (const snapshot of [s, stale]) {
    const restored = callLocalEngine<GameState>('salon/restoreDuelState', [reload(snapshot)]);
    assert.equal(restored.phase,'play');
    assert.equal(restored.ask,null);
    assert.equal(restored.pending,null);
    assert.equal(restored.players[0].hp,4);
    assert.deepEqual(restored.players[0].hand.map(c=>c.id),['landlord-slash']);
  }
  console.log('✓ DuelWithLastSlashStaysClosedAfterLocalReload');
}
console.log('Official familiar and volley mechanics, serialized choices, public cues and private projections pass in Go/Wasm.');
