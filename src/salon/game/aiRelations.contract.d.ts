import type { CardKind, GameState, Player, Role } from './types';
/** Shared observations contain public actions only, never inferred or actual roles. */
export interface AiPublicEvidence {
    /** Positive = targeted aggression; negative = help. Rows are actors, columns targets. */
    pressure: number[][];
}
/** Record declared intent even if the target later dodges or counters it. */
export declare function observeAiIntent(s: GameState, source: number, targets: number[], pressure: number): GameState;
export declare function observeAiCard(s: GameState, source: number, kind: CardKind, targets: number[]): GameState;
/** A bot knows its own role, public roles, and deductions from the published role counts. */
export declare function aiKnownRole(s: GameState, observer: number, target: number): Role | null;
/** Positive = trusted ally; zero = uncertain; negative = likely enemy. */
export declare function aiAttitude(s: GameState, observer: number, target: number): number;
/** Unknown players are not automatically allies for saves, donations or target edits. */
export declare function aiAllied(s: GameState, observer: number, target: number): boolean;
export declare function aiTieBreak(s: GameState, observer: number, a: number, b: number): number;
export declare function aiCompareTargets(s: GameState, observer: number, a: Player, b: Player): number;
/** Suspected enemies first; neutral players may be probed when no stronger target is legal. */
export declare function aiEnemies(s: GameState, me: Player): Player[];
export declare function aiWantsSave(s: GameState, saver: number, victim: number): boolean;
