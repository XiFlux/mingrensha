import { aiDecide, createGame, reducer, type Action } from '../game/reducer';
import type { GameState } from '../game/types';
export { aiDecide, createGame, reducer };
export { MODES, modePool, createDraft, draftCandidates } from '../game/modes';
export { observeEight } from '../game/eightMetrics';
export { isIdentityMode, IDENTITY8_VERSION } from '../game/roles';
export { rollIdentity, candidates } from '../game/reducer';
export { selectedCard, playButtonState, cardUsability, legalTargets, discardNeed, playableCards, inkHidden, handLimit } from '../game/reducer';
/** One decision owner, including out-of-turn rescue and every skill window. */
export declare function decisionOwner(s: GameState): number | null;
export declare function timedDecision(s: GameState): {
    actor: number;
    kind: import("../game/types").Phase;
    shared: boolean;
    key: string;
} | null;
/** Resolve a single outstanding choice through the same reducer as a player.
 * Mandatory selections keep already chosen cards. Optional responses pass. */
export declare function defaultDecision(s: GameState, pid: number): Action | null;
export declare function allowedAction(s: GameState, pid: number, a: Action): boolean;
/** Card faces, random state, private selections and continuations stay on the server. */
export declare function playerView(s: GameState, viewer: number): GameState;
