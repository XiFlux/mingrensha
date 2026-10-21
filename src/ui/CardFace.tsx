import { memo } from 'react';
import { CARD_DEFS, isRed, RANK_TEXT, SUIT_NAME, SUIT_SYMBOL } from '../game/cards';
import type { Card, CardKind } from '../game/types';

const KINDS: CardKind[] = ['sha', 'shan', 'tao', 'jiu', 'wuzhong', 'tommy', 'browning', 'mauser', 'sniper', 'vest', 'mirror', 'car', 'moto', 'juedou', 'nanman', 'wanjian', 'chai', 'shun', 'ansha', 'shinjibag'];

export const CARD_ART = Object.fromEntries(KINDS.map((k) => [k, `assets/cards/${k}.jpg`])) as Record<CardKind, string>;

/** 插画放大倍数：生成图四周留白较多，放大让主体占满画面 */
export const ART_ZOOM: Record<CardKind, number> = {
  sha: 1.3,
  shan: 1.12,
  tao: 1.12,
  wuzhong: 1.22,
  jiu: 1.2,
  tommy: 1.2,
  browning: 1.2,
  mauser: 1.15,
  sniper: 1.15,
  vest: 1.2,
  mirror: 1.2,
  car: 1.15,
  moto: 1.15,
  juedou: 1.15,
  nanman: 1.15,
  wanjian: 1.15,
  chai: 1.15,
  shun: 1.2,
  ansha: 1.15,
  shinjibag: 1.15,
};

/** 牌面右下角的朱印：基本 / 锦囊 / 装备 */
export const SEAL_TEXT: Record<string, string> = { 基本牌: '基本', 锦囊牌: '锦囊', 装备牌: '装备' };

export type CardAppearance = { name:string;type:string;artwork:{path:string;zoom:number;focus:string} };
interface Props {
  card: Card;
  appearance?: CardAppearance;
}

/** 卡牌正面：宣纸底、水墨化开的剪影插画、毛笔牌名、朱印 */
export const CardFace = memo(function CardFace({ card, appearance }: Props) {
  const def = appearance ? {...CARD_DEFS[card.kind],name:appearance.name,type:appearance.type} : CARD_DEFS[card.kind];
  const red = isRed(card.suit);
  const long = def.name.length > 2;
  const eq = def.equip;
  return (
    <div className={`card-face kind-${card.kind}`} aria-label={`${SUIT_NAME[card.suit]}${RANK_TEXT[card.rank]} ${def.name}`}>
      <div className="card-art">
        <img src={appearance?.artwork.path ?? CARD_ART[card.kind]} alt="" draggable={false} style={{ transform: `scale(${appearance?.artwork.zoom ?? ART_ZOOM[card.kind]})`,...(appearance?{objectPosition:appearance.artwork.focus}:{}) }} />
      </div>
      <div className="card-inner" />
      <div className={`card-index ${red ? 'red' : ''}`}>
        <span className="card-rank">{RANK_TEXT[card.rank]}</span>
        <span className="card-suit">{SUIT_SYMBOL[card.suit]}</span>
        <span className={`card-vname ${long ? 'long' : ''}`}>{def.name}</span>
      </div>
      {eq && <div className="card-equip">{eq.slot === 'weapon' ? `射程 ${eq.range}` : eq.slot === 'armor' ? '防具' : eq.slot === 'plus' ? '+1 座驾' : '−1 座驾'}</div>}
      <div className={`card-title ${long ? 'long' : ''}`}>{def.name}</div>
      <div className="card-seal" aria-label={def.type}>
        {SEAL_TEXT[def.type]}
      </div>
    </div>
  );
});
