import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {FormalBaseRules} from '../../contracts/formalRules';
import {callLocalEngine} from '../../src/local-engine/client';
import {aiDecide, createGame, legalTargets, reducer} from '../../src/salon/game/reducer';
import type {Card, CardKind} from '../../src/salon/game/types';

const catalog = JSON.parse(readFileSync('public/assets/packages/index.json', 'utf8'));
const standard: FormalBaseRules = JSON.parse(readFileSync('public/assets/rules/standard.json', 'utf8'));

const cases = [
  {name:'PublishedPeachAttackSelectsOneOfTwoLegalTargetsOnFirstStep', kind:'tao', effect:'sha', pending:'sha'},
  {name:'DefaultPeachHealsWithoutTarget', kind:'tao', effect:'tao', pending:'tao'},
  {name:'PublishedPeachDrawsWithoutTarget', kind:'tao', effect:'wuzhong', pending:'wuzhong'},
  {name:'PublishedSlashHealsWithoutTarget', kind:'sha', effect:'tao', pending:'tao'},
  {name:'PublishedDiscardCardCanBecomeGroupResponse', kind:'chai', effect:'wanjian', pending:'aoe'},
  {name:'PublishedDrawCardCanStealFromLegalTarget', kind:'wuzhong', effect:'shun', pending:'take'},
] as const;

function card(id: string, kind: CardKind): Card {
  return {id, kind, rank:5, suit:'heart'};
}

for (const tc of cases) {
  const baseRules = structuredClone(standard);
  const effect = baseRules.effects[tc.kind] = structuredClone(standard.effects[tc.effect]);
  baseRules.cards[tc.kind].needsTarget = Boolean(effect.needsTarget);
  callLocalEngine('salon/installCatalog', [{...catalog, id:'published-bot-wasm', baseRules}]);
  let state = createGame({mode:'landlord3', seed:117, chars:['caiyp','daili','lanping'], humanIds:[]});
  assert.equal(state.packCatalogId, 'published-bot-wasm');
  state.players.forEach((p, seat) => {
    p.hp = seat === 0 ? 2 : 4;
    p.maxHp = 4;
    p.skillsDisabled = true;
    p.hand = [card(`seat-${seat}`, seat === 0 ? tc.kind : 'jiu')];
    p.equips = {};
  });
  Object.assign(state, {phase:'play', turn:0, pending:null, effectQueue:[], skillPrompt:null, ask:null});
  const legal = legalTargets(state, 0, state.players[0].hand[0]);
  const action = aiDecide(state);
  assert.equal(action?.type, 'AI_PLAY', tc.name);
  if (action?.type !== 'AI_PLAY') throw Error('Expected an immediate bot play');
  assert.equal(action.cardId, 'seat-0');
  if (effect.needsTarget) {
    assert.equal(legal.length, 2);
    assert.ok(action.target !== undefined && legal.includes(action.target), tc.name);
  } else {
    assert.equal(action.target, undefined);
    assert.equal(action.targets, undefined);
  }
  state = reducer(state, action);
  assert.equal(state.phase, 'resolving');
  assert.equal(state.pending?.type, tc.pending);
  assert.equal(state.players[0].hand.length, 0);
  for (let i = 0; state.phase === 'resolving' && i < 8; i++) state = reducer(state, {type:'RESOLVE'});
  assert.equal(state.phase, 'play');
  if (tc.pending === 'sha') assert.equal(state.players[action.target!].hp, 3);
  if (tc.pending === 'tao') assert.equal(state.players[0].hp, 3);
  if (tc.pending === 'wuzhong') assert.equal(state.players[0].hand.length, 2);
  if (tc.pending === 'aoe') assert.deepEqual(state.players.map(p => p.hp), [2,3,3]);
  if (tc.pending === 'take') {
    assert.equal(state.players[action.target!].hand.length, 0);
    assert.equal(state.players[0].hand.length, 1);
  }
  console.log('✓ ' + tc.name);
}
