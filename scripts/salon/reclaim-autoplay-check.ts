import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {callLocalEngine} from '../../src/local-engine/client';
import {createGame} from '../../src/salon/game/reducer';
import {simulationActions, simulationReducer} from './mixed-sim-policy';

const catalog = JSON.parse(readFileSync('public/assets/packages/index.json', 'utf8'));
callLocalEngine('salon/installCatalog', [catalog]);
let state = createGame({mode:'team4', seed:847, chars:['yuge','xixi','majin','lanping'], humanIds:[]});
let steps = 0, minSupply = state.deck.length, reclaimed = false;
while (state.phase !== 'over' && steps < 4000) {
  const actions = simulationActions(state);
  assert.ok(actions?.length, `seed 847 stalled in ${state.phase}`);
  for (const action of actions) {
    const next = simulationReducer(state, action);
    assert.notEqual(next, state, `seed 847 repeated ${action.type}`);
    state = next;
    minSupply = Math.min(minSupply, state.deck.length + state.discard.length);
    reclaimed ||= state.log.some(entry => entry.text.includes('衔还给了'));
    steps++;
  }
}
assert.equal(state.phase, 'over');
assert.ok(state.result?.winners.length && reclaimed && minSupply > 0);
console.log(`✓ ReclaimAutoplaySeed847FinishesInWasm: ${state.result?.title}, ${steps} steps, ${state.round} rounds, minimum supply ${minSupply}`);
