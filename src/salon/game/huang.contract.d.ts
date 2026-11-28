import type { GameState } from './types';
/** 每次响应前重判存活角色当前体力，并列最高也生效。 */
export declare function wangweiBlocked(s: GameState, responder: number, user: number, effectTarget: number): boolean;
