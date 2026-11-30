import { CARD_DEFS } from './cards';
import type { CardKind } from './types';

export function cardRule(kind:CardKind) {
  const card=CARD_DEFS[kind];
  return card.rules ?? {timing:'——',target:'——',effect:card.text};
}
