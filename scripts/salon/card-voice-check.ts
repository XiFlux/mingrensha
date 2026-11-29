import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDeck, CARD_DEFS } from '../../src/salon/game/cards';
import { createGame, reducer } from '../../src/salon/game/reducer';
import type { CardKind, GameState } from '../../src/salon/game/types';
import { playerView } from '../../src/salon/online/engine';

function table(turn = 0): GameState {
  const s = createGame({mode:'identity5', seed:19, chars:['du','hudie','ruan','zhou','zhang'], roles:['commander','staff','rebel','rebel','agent']});
  const players = s.players.map((p,i) => ({ ...p, hand:[], equips:{}, hp:4, maxHp:5, isHuman:i===0, armorPoints:0 }));
  return { ...s, players, deck:buildDeck('junzheng'), discard:[], table:[], turn, phase:'play', ask:null, pending:null, skillPrompt:null, effectQueue:[], cardCalls:undefined };
}

function give(s: GameState, pid: number, kind: CardKind) {
  const i = s.deck.findIndex(c => c.kind === kind);
  assert.ok(i >= 0);
  const card = s.deck.splice(i, 1)[0];
  s.players[pid].hand.push(card);
  return card;
}

function play(s: GameState, kind: CardKind, target?: number) {
  const card = give(s, s.turn, kind);
  return reducer(s, {type:'AI_PLAY', playerId:s.turn, cardId:card.id, target});
}

function settle(s: GameState) {
  for (let i = 0; i < 70 && s.phase === 'resolving'; i++) s = reducer(s, {type:'RESOLVE'});
  return s;
}

function calls(s: GameState) { return (s.cardCalls ?? []).map(c => [c.pid, c.kind]); }
const covered = new Set<CardKind>();
for (const {kind, type} of Object.values(CARD_DEFS)) {
  if (type === '装备牌' || kind === 'shan' || kind === 'wuxie') continue;
  const s = table();
  give(s, 1, 'tao');
  const used = play(s, kind, CARD_DEFS[kind].needsTarget ? 1 : undefined);
  assert.deepEqual(calls(used), [[0, kind]], kind);
  covered.add(kind);
}
{
  let s = table(1);
  const shan = give(s, 0, 'shan');
  s = settle(play(s, 'sha', 0));
  s = reducer(s, {type:'RESPOND', cardId:shan.id});
  assert.deepEqual(calls(settle(s)), [[1,'sha'], [0,'shan']]);
  covered.add('shan');
}
{
  let s = table(1);
  const wx = give(s, 0, 'wuxie');
  s = settle(play(s, 'juedou', 0));
  s = reducer(s, {type:'WUXIE', use:true, cardId:wx.id, method:'normal'});
  assert.deepEqual(calls(settle(s)), [[1,'juedou'], [0,'wuxie']]);
  covered.add('wuxie');
}
assert.equal(covered.size, Object.values(CARD_DEFS).filter(d => d.type !== '装备牌').length);
for (const kind of covered) {
  for (const bank of ['male','female']) {
    const asset = readFileSync(`public/assets/audio/voices/${bank}/${kind}.ogg`);
    assert.equal(asset.toString('ascii',0,4), 'OggS');
  }
}

{
  const s = table();
  for (const player of s.players.slice(1)) {
    player.skillsDisabled = true;
    give(s, player.id, 'shan');
  }
  const after = settle(play(s,'wanjian'));
  assert.deepEqual(calls(after), [[0,'wanjian'],[1,'shan'],[2,'shan'],[3,'shan'],[4,'shan']]);
}
for (const kind of ['tao','jiu'] as const) {
  let s = table();
  const id = give(s, 0, kind).id;
  s.players[0].hp = 0;
  s = {...s, phase:'dying', dying:{victim:0, source:1, queue:[0]}};
  s = reducer(s, kind === 'tao' ? {type:'DYING_SAVE', cardId:id} : {type:'DYING_JIU', cardId:id});
  assert.deepEqual(calls(s), [[0,kind]]);
}
{
  let s = table(1);
  s.players[0].charId = 'junpei';
  const ink = give(s,0,'tao');
  ink.ink = true;
  s = settle(play(s,'sha',0));
  s = reducer(s, {type:'RESPOND', cardId:ink.id});
  assert.deepEqual(calls(s), [[1,'sha'], [0,'shan']]);
  assert.deepEqual(playerView(s, 3).cardCalls, [{id:1,pid:1,kind:'sha'}, {id:2,pid:0,kind:'shan'}]);
}
for (const red of [true,false]) {
  let s = table(1);
  s.players[0].equips.armor = give(s,0,'mirror'); s.players[0].hand=[];
  s = settle(play(s,'sha',0));
  s.deck[0].suit = red ? 'heart' : 'club';
  s = reducer(s,{type:'MIRROR_JUDGE'});
  assert.deepEqual(calls(s), red ? [[1,'sha'], [0,'shan']] : [[1,'sha']]);
}
{
  let s = table();
  s.players[0].charId = 'zhang';
  assert.deepEqual(calls(play(s,'car')), []);
  const c = give(s,0,'wuzhong');
  s = reducer(s,{type:'SELECT_CARD', cardId:c.id});
  assert.deepEqual(calls(s), []);
}
console.log('12 card names, use/response, rescues, virtual dodge, public snapshot and silent actions passed');
