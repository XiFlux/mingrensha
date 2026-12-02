import { memo } from 'react';
import { CARD_DEFS, isRed, RANK_TEXT, SUIT_NAME, SUIT_SYMBOL } from '../game/cards';
import type { Card, CardKind } from '../game/types';
import { PrintedCard } from './PrintedCard';

export { SEAL_TEXT } from './PrintedCard';
export const cardScene = (kind:CardKind) => CARD_DEFS[kind]?.artwork?.scene ?? CARD_DEFS[kind]?.artwork?.path;

export const CardFace = memo(function CardFace({card}: {card:Card}) {
  const def = CARD_DEFS[card.kind];
  const rank = RANK_TEXT[card.rank] ?? '';
  const symbol = card.rank > 0 ? SUIT_SYMBOL[card.suit] ?? '' : '';
  return <PrintedCard def={def} rank={rank} symbol={symbol} red={isRed(card.suit)}
    label={`${SUIT_NAME[card.suit] ?? ''}${rank} ${def.name}`}/>;
});
