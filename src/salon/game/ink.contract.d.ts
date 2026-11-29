import type { Card, Player, GameState } from './types';
/** 只扩展合法可见牌区的读墨能力，不授予观看他人隐藏手牌的权限。 */
export declare function canReadInk(p: Pick<Player, 'charId' | 'armorPoints'>): boolean;
/** 真正入手路径共用；合法性试算中的假手牌不能调用。 */
export declare function receiveCards(s: GameState, pid: number, cards: Card[]): GameState;
/** 仅在正护甲变为零的瞬间污染当时的手牌，后续入手不受影响。 */
export declare function enforceSnow(s: GameState, previous?: GameState): GameState;
