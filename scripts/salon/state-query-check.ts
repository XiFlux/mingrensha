import assert from 'node:assert/strict';
import { callLocalEngine } from '../../src/local-engine/client';
import { createGame, humanId, playableCards, selectedCard, cardUsability } from '../../src/salon/game/reducer';
import {forTableRender} from '../../src/salon/native';
import {playerView} from '../../src/salon/online/engine';

const state = createGame({seed:911, mode:'identity5',
  chars:['du','zhang','caiyp','huang','songml'],
  roles:['commander','staff','agent','rebel','rebel']});
const first = state.players[0].hand[0];
const other = state.players[0].hand[1];
state.selectedCardId = first.id;
state.turn = 0;

assert.deepEqual(selectedCard(state), first);
const chosen = selectedCard(state)!;
chosen.id = 'client-only';
assert.deepEqual(selectedCard(state), first, 'mutating a selector result corrupted its cached value');
state.selectedCardId = other.id;
assert.deepEqual(selectedCard(state), other, 'in-place selected card change was lost');
const cards = playableCards(state, 0);
cards.length = 0;
assert.ok(playableCards(state, 0).length > 0);
state.players[0].hand = [first];
assert.deepEqual(playableCards(state, 0).map(c=>c.id), [first.id]);
assert.deepEqual(cardUsability(state,0,first),callLocalEngine('salon/cardUsability',[state,0,first]));

const a = playerView(state,0), b = playerView(state,1);
assert.equal(humanId(a),0);
assert.equal(humanId(b),1);
playableCards(a,0);
assert.ok(!JSON.stringify(playableCards(b,0)).includes(first.id), 'cached cards crossed player views');

// An immutable table view serializes once per projection. The source stays mutable.
let reads = 0;
const renderA = forTableRender({...a, get round() { reads++; return a.round; }});
const renderB = forTableRender({...b});
assert.equal(reads,0);
assert.equal(humanId(renderA),0);
playableCards(renderA,0);
assert.equal(reads,1);
assert.equal(humanId(renderB),1);
assert.ok(!JSON.stringify(playableCards(renderB,0)).includes(first.id));
assert.equal(humanId(renderA),0);
assert.equal(reads,1);
a.viewerId = 1;
assert.equal(humanId(a),1,'mutable source was incorrectly marked immutable');

const bad = {protocol:1, method:'salon-query/reducer', version:111, snapshot:state, args:[{type:'END_TURN'}]};
const host=globalThis as typeof globalThis & {__mrsLocalEngineCall:(raw:string)=>string};
assert.ok(JSON.parse(host.__mrsLocalEngineCall(JSON.stringify(bad))).error);
assert.ok(JSON.parse(host.__mrsLocalEngineCall(JSON.stringify({
    protocol:1,method:'salon-query/humanId',version:987654321,args:[]
}))).error, 'bridge served a different version');
console.log('PASS mutable inputs, independent selector results, viewer isolation, read-only snapshots and stale-version rejection');
