import type { Card, CardKind, Suit } from './types';
export type EquipSlot = 'weapon' | 'armor' | 'plus' | 'minus';
export interface CardDef {
    kind: CardKind;
    name: string;
    type: '基本牌' | '锦囊牌' | '装备牌';
    /** 牌面下方的简短说明 */
    text: string;
    needsTarget: boolean;
    artwork?: { path: string; zoom?: number; focus?: string; scene?: string };
    voices?: { male?: string; female?: string };
    rules?: { timing:string; target:string; effect:string };
    /** 装备牌：所在装备栏与武器射程 */
    equip?: {
        slot: EquipSlot;
        range?: number;
    };
}
export declare const CARD_DEFS: Record<CardKind, CardDef>;
export declare const SUIT_SYMBOL: Record<Suit, string>;
export declare const SUIT_NAME: Record<Suit, string>;
export declare const RANK_TEXT: string[];
export declare function isRed(s: Suit): s is "heart" | "diamond";
export type DeckKind = 'basic' | 'junzheng';
/** 演示牌堆：杀 30、闪 15、桃 8、无中生有 4；军争第一批另加酒、武器、防具与座驾 */
export declare function buildDeck(deck?: DeckKind): Card[];
/** 戴笠【暗流】额外洗入的暗杀，使用独立实体编号。 */
export declare function buildAnshaCards(owner: number): Card[];
export declare function nextRng(seed: number): {
    seed: number;
    value: number;
};
export declare function shuffle<T>(arr: T[], seed: number): {
    out: T[];
    seed: number;
};
