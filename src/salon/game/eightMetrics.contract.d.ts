import type { Card, GameState, Player } from './types';
export interface Stamp {
    event: number;
    round: number;
    turn: number;
    action: number;
    elapsedMs: number;
}
export interface OpeningRow {
    pid: number;
    character: string;
    role: Player['role'];
    relativeSeat: number;
    initialHp: number;
    initialArmor: number;
    openingHand: Card[];
    protectionUsed?: boolean;
    firstPlay?: Stamp;
    secondPlay?: Stamp;
    firstDying?: Stamp;
    death?: Stamp;
    lastPlaySerial?: number;
    hpLostBeforePlay: number;
    armorSpentBeforePlay: number;
    removedBeforePlay: number;
    handAtFirstPlay?: number;
    readableAtFirstPlay?: number;
}
export interface EightMetrics {
    openingProtection: boolean;
    version: string;
    seed: number;
    startedAt: number;
    events: number;
    actions: number;
    rows: OpeningRow[];
    end?: Stamp;
    responseWindows: number;
    lastWindow?: string;
    recycles: number;
    aoeByRound: Record<string, number>;
    luxunAoe: number;
    huangBlockedHp: number;
    lossByCause: Record<string, number>;
}
export declare function initEightMetrics(s: GameState, seed: number, openingProtection?: boolean): GameState;
/** 逐次属性变更记录，避免同一动作内扣血后救回被净差值掩盖。 */
export declare function recordEightPlayer(s: GameState, before: Player, after: Player, cause?: string): GameState;
export declare function recordEightRemoved(s: GameState, pid: number): GameState;
export declare function recordEightUse(s: GameState, source: number, kind: string): GameState;
/** 只在所有阻塞流程完成、确实能主动操作时登记出牌机会。 */
export declare function observeEight(s: GameState, action?: boolean): GameState;
/** 公开进度只给当前操作者与剩余数量；不暴露候选牌或响应者手牌。 */
export declare function responseProgress(s: GameState): {
    actor: number;
    label: string;
    remaining: number;
} | null;
