import type {Card,GameConfig} from '../src/game/types';

export type Action =
  | { type: 'SELECT_CARD'; cardId: string }
  | { type: 'TOGGLE_TARGET'; playerId: number }
  | { type: 'CANCEL_TARGET' }
  | { type: 'CANCEL' }
  | { type: 'PLAY' }
  | { type: 'AI_PLAY'; playerId: number; cardId: string; target?: number; targets?: number[]; anliu?: boolean; as?: 'ansha' | 'juedou' }
  | { type: 'TOGGLE_ANLIU' }
  | { type: 'WEIAN' }
  | { type: 'FENGGONG_TOGGLE'; pick: 1 | 2 | 3 }
  | { type: 'FENGGONG_CONFIRM' }
  | { type: 'MIRROR_JUDGE' }
  | { type: 'RESOLVE' }
  | { type: 'RESPOND'; cardId: string }
  | { type: 'GIVE_UP' }
  | { type: 'END_TURN' }
  | { type: 'TOGGLE_DISCARD'; cardId: string }
  | { type: 'CLEAR_DISCARD' }
  | { type: 'CONFIRM_DISCARD' }
  | { type: 'DYING_SAVE' }
  | { type: 'DYING_PASS' }
  | { type: 'DYING_JIU' }
  | { type: 'PICK_CARD'; requestId: number; revision: number; area: 'hand' | 'weapon' | 'armor' | 'plus' | 'minus'; slot?: number }
  | { type: 'RESTART'; config: GameConfig }
  | { type: 'USE_HUIDI'; playerId: number }
  | { type: 'LIANMOU_OFFER'; accept: boolean }
  | { type: 'SKILL_MODE'; operation: 'add' | 'remove' }
  | { type: 'SKILL_SELECT'; playerId: number }
  | { type: 'SKILL_CONFIRM' }
  | { type: 'SKILL_PASS' }
  | { type: 'FLOOD_KEEP'; area: 'hand' | 'equip'; cardId: string }
  | { type: 'FLOOD_CONFIRM' }
  | { type: 'USE_WANZUN'; playerId: number }
  | { type: 'WANZUN_SELECT'; cardId: string }
  | { type: 'WANZUN_CONFIRM' }
  | { type: 'CIYOU_CHOOSE'; end: 'top' | 'bottom' | null }
  | { type: 'CIYOU_MOVE'; index: number; direction: -1 | 1 }
  | { type: 'CIYOU_REORDER'; cardId: string; targetId: string }
  | { type: 'CIYOU_CONFIRM' }
  | { type: 'WYQ_MODE'; mode: 'zhijian' | 'chujian' | null }
  | { type: 'WYQ_CONFIRM' }
  | { type: 'SHOUXI'; judge: boolean }
  | { type: 'JIANBONUS'; use: boolean }
  | { type: 'JIANSWAP'; use: boolean }
  | { type: 'AI_ZHIJIAN'; playerId: number; cardIds: string[]; target: number }
  | { type: 'AI_CHUJIAN'; playerId: number; from: number; target: number }
  | { type: 'BANGZHU'; playerId: number }
  | { type: 'FUDI_CARD'; cardId: string }
  | { type: 'FUDI_TARGET'; playerId: number }
  | { type: 'FUDI_CONFIRM' }
  | { type: 'FUDI_PASS' }
  | { type: 'GUILU'; x: number }
  | { type: 'GUILU_AS'; as: 'ansha' | 'juedou' }
  | { type: 'KAIGE'; use: boolean }
  | { type: 'HUOMO_START'; playerId: number }
  | { type: 'HUOMO_TARGET'; playerId: number }
  | { type: 'HUOMO_PICK'; cardId: string }
  | { type: 'HUOMO_CONFIRM' }
  | { type: 'HUOMO_SKIP' }
  | { type: 'HUOMO_MOVE'; cardId: string; dir: -1 | 1 }
  | { type: 'HUOMO_REORDER'; cardId: string; targetId: string }
  | { type: 'INK_REVEAL'; playerId: number; cardId: string }
  | { type: 'INK_DYING'; cardId: string };


export type Usability={ok:true}|{ok:false;reason:string};
export interface TakeView {id:number;revision:number;source:number;target:number;mode:'chai'|'shun';context?:'weian';name:string;charId:string;slots:number[];equipment:{area:'weapon'|'armor'|'plus'|'minus';card:Card|null}[]}
