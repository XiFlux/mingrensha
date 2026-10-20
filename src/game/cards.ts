import type { Card, CardKind, Suit } from './types';

export type EquipSlot = 'weapon' | 'armor' | 'plus' | 'minus';

export interface CardDef {
  kind: CardKind;
  name: string;
  type: '基本牌' | '锦囊牌' | '装备牌';
  /** 牌面下方的简短说明 */
  text: string;
  needsTarget: boolean;
  /** 装备牌：所在装备栏与武器射程 */
  equip?: { slot: EquipSlot; range?: number };
}

export const CARD_DEFS: Record<CardKind, CardDef> = {
  sha: { kind: 'sha', name: '杀', type: '基本牌', text: '出牌阶段限一次，对攻击范围内一名其他角色使用，对其造成 1 点伤害，除非其打出【闪】。', needsTarget: true },
  shan: { kind: 'shan', name: '闪', type: '基本牌', text: '成为【杀】的目标时打出，抵消此【杀】。', needsTarget: false },
  tao: { kind: 'tao', name: '桃', type: '基本牌', text: '出牌阶段，若你已受伤，回复 1 点体力；或对濒死角色使用。', needsTarget: false },
  jiu: { kind: 'jiu', name: '酒', type: '基本牌', text: '出牌阶段限一次，本回合你使用的下一张【杀】伤害 +1（至本回合结束失效，经技能交给他人时同样以当前回合为限）；濒死时可对自己使用，回复 1 点体力。', needsTarget: false },
  wuzhong: { kind: 'wuzhong', name: '无中生有', type: '锦囊牌', text: '出牌阶段，对自己使用：摸两张牌。', needsTarget: false },
  juedou: { kind: 'juedou', name: '决斗', type: '锦囊牌', text: '出牌阶段，对一名其他角色使用：由其开始，双方轮流打出【杀】，先不出者受到对方造成的 1 点伤害。', needsTarget: true },
  nanman: { kind: 'nanman', name: '帮派火并', type: '锦囊牌', text: '出牌阶段，对所有其他角色使用：每名目标须打出一张【杀】，否则受到 1 点伤害。（即南蛮入侵）', needsTarget: false },
  wanjian: { kind: 'wanjian', name: '枪林弹雨', type: '锦囊牌', text: '出牌阶段，对所有其他角色使用：每名目标须打出一张【闪】，否则受到 1 点伤害。（即万箭齐发）', needsTarget: false },
  ansha: { kind: 'ansha', name: '暗杀', type: '锦囊牌', text: '出牌阶段，对距离 1 以内的一名体力值不小于你的角色使用：对其造成 1 点伤害。', needsTarget: true },
  chai: { kind: 'chai', name: '过河拆桥', type: '锦囊牌', text: '出牌阶段，对一名区域内有牌的其他角色使用：弃置其一张牌。', needsTarget: true },
  shun: { kind: 'shun', name: '顺手牵羊', type: '锦囊牌', text: '出牌阶段，对距离 1 以内一名区域内有牌的其他角色使用：获得其一张牌。', needsTarget: true },
  tommy: { kind: 'tommy', name: '汤普森', type: '装备牌', text: '武器，射程 1。你使用【杀】无次数限制。', needsTarget: false, equip: { slot: 'weapon', range: 1 } },
  browning: { kind: 'browning', name: '勃朗宁', type: '装备牌', text: '武器，射程 2。你的【杀】无视目标的防具。', needsTarget: false, equip: { slot: 'weapon', range: 2 } },
  mauser: { kind: 'mauser', name: '毛瑟枪', type: '装备牌', text: '武器，射程 3。你的【杀】对没有手牌的角色造成伤害时，伤害 +1。', needsTarget: false, equip: { slot: 'weapon', range: 3 } },
  sniper: { kind: 'sniper', name: '狙击枪', type: '装备牌', text: '武器，射程 5。你的【杀】造成伤害后，弃置目标装备区里的一辆座驾。', needsTarget: false, equip: { slot: 'weapon', range: 5 } },
  vest: { kind: 'vest', name: '防弹衣', type: '装备牌', text: '防具。黑色【杀】对你无效。', needsTarget: false, equip: { slot: 'armor' } },
  mirror: { kind: 'mirror', name: '护心镜', type: '装备牌', text: '防具。需要打出【闪】时，你可以进行判定，若为红色，视为你打出了【闪】。', needsTarget: false, equip: { slot: 'armor' } },
  car: { kind: 'car', name: '轿车', type: '装备牌', text: '防御座驾。其他角色计算与你的距离时 +1。', needsTarget: false, equip: { slot: 'plus' } },
  shinjibag: { kind: 'shinjibag', name: '伸治背包', type: '装备牌', text: '防具。你的手牌上限 +2。你受到伤害时，用墨水污染伤害来源的随机一张手牌。', needsTarget: false, equip: { slot: 'armor' } },
  moto: { kind: 'moto', name: '摩托', type: '装备牌', text: '进攻座驾。你计算与其他角色的距离时 −1。', needsTarget: false, equip: { slot: 'minus' } },
};

export const SUIT_SYMBOL: Record<Suit, string> = { spade: '♠', heart: '♥', club: '♣', diamond: '♦' };
export const SUIT_NAME: Record<Suit, string> = { spade: '黑桃', heart: '红桃', club: '梅花', diamond: '方块' };
export const RANK_TEXT = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function isRed(s: Suit) {
  return s === 'heart' || s === 'diamond';
}

export type DeckKind = 'basic' | 'junzheng';

/** 演示牌堆：杀 30、闪 15、桃 8、无中生有 4；军争第一批另加酒、武器、防具与座驾 */
export function buildDeck(deck: DeckKind = 'basic'): Card[] {
  const suits: Suit[] = ['spade', 'heart', 'club', 'diamond'];
  const plan: [CardKind, number, Suit[]][] = [
    ['sha', 30, ['spade', 'club', 'spade', 'club', 'heart', 'diamond']],
    ['shan', 15, ['diamond', 'heart', 'diamond']],
    ['tao', 8, ['heart', 'heart', 'diamond']],
    ['wuzhong', 4, ['heart', 'spade', 'club', 'diamond']],
  ];
  if (deck === 'junzheng') {
    plan.push(
      ['jiu', 5, ['spade', 'club', 'diamond']],
      ['shan', 3, ['heart', 'diamond']],
      ['tommy', 2, ['club', 'diamond']],
      ['browning', 2, ['spade', 'heart']],
      ['mauser', 2, ['club', 'spade']],
      ['sniper', 1, ['heart']],
      ['vest', 1, ['club']],
      ['mirror', 2, ['spade', 'club']],
      ['car', 2, ['spade', 'heart']],
      ['moto', 3, ['diamond', 'heart', 'spade']],
      ['juedou', 3, ['spade', 'club', 'diamond']],
      ['nanman', 3, ['spade', 'club', 'spade']],
      ['wanjian', 1, ['heart']],
      ['ansha', 3, ['spade', 'club', 'spade']],
      ['chai', 5, ['spade', 'club', 'heart', 'spade', 'club']],
      ['shun', 4, ['diamond', 'spade', 'diamond', 'club']],
      ['shinjibag', 2, ['club', 'diamond']],
    );
  }
  const out: Card[] = [];
  let n = 0;
  for (const [kind, count, pref] of plan) {
    for (let i = 0; i < count; i++) {
      const suit = pref[i % pref.length] ?? suits[i % 4];
      const rank = ((i * 5 + kind.length * 3 + n) % 13) + 1;
      out.push({ id: `c${n++}`, kind, suit, rank });
    }
  }
  return out;
}

export function nextRng(seed: number) {
  // mulberry32
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const v = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { seed: (seed + 0x6d2b79f5) | 0, value: v };
}

export function shuffle<T>(arr: T[], seed: number): { out: T[]; seed: number } {
  const out = arr.slice();
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    const r = nextRng(s);
    s = r.seed;
    const j = Math.floor(r.value * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { out, seed: s };
}
