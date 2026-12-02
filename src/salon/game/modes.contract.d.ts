import type { GameConfig, GameState, Mode, Player, Team } from './types';
export type FormalMode = Exclude<Mode, 'demo6'>;
export type PracticeRole = 'random' | 'landlord' | 'farmer';
export interface ModeDef {
    id: FormalMode;
    name: string;
    caption: string;
    count: number;
    hook: string;
    goal: string;
    order: string;
    keyRule: string;
    rules: string[];
    cast: string[];
}
export declare const MODES: Record<FormalMode, ModeDef>;
export declare const TEAM_NAMES: Record<Team, string>;
/** 数字版与纸模共用的固定规则版本，人物效果在此基础上叠加。 */
export declare const MODE_BALANCE: {
    readonly team4: {
        readonly baseHand: 4;
        readonly fourthHand: 5;
        readonly firstDrawPenalty: 1;
        readonly deathDraw: 1;
    };
    readonly landlord3: {
        readonly baseHand: 4;
        readonly healthBonus: 1;
        readonly prepareDraw: 1;
        readonly shaBonus: 1;
        readonly deathDraw: 1;
    };
};
export declare function isTeamMode(mode: Mode): mode is 'team4' | 'landlord3';
export declare function teamAt(mode: Mode, seat: number): Team | undefined;
export declare function allied(s: Pick<GameState, 'mode' | 'players'>, a: number, b: number): boolean;
export declare function allegiance(p: Player): string;
export declare function modeGoal(s: Pick<GameState, 'mode' | 'players' | 'viewerId'>): string;
export declare const MODE_ROSTER_VERSION = "2026-11-28.1";
export declare function modePool(mode?:FormalMode): string[];
export interface DraftPlan {
    mode: 'team4' | 'landlord3';
    seed: number;
    humanSeat: number;
    pool: string[];
    order: number[];
}
export declare function createDraft(mode: DraftPlan['mode'], seed: number, practice?: PracticeRole, pool?: string[]): DraftPlan;
export declare function draftCandidates(plan: DraftPlan, picks: Record<number, string>, seat: number): string[];
export declare function draftConfig(plan: DraftPlan, picks: Record<number, string>): GameConfig;
