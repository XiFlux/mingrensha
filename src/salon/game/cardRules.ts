import type { CardKind } from './types';

/** 卡牌详情区使用的结构化规则：时机、目标、效果。与 CARD_DEFS.text 保持一致，按“玩家要做什么”的顺序拆开写。 */
export interface CardRule {
  timing: string;
  target: string;
  effect: string;
}

export const CARD_RULES: Record<CardKind, CardRule> = {
  sha: { timing: '你的出牌阶段，每回合限一次（装备汤普森时不限）', target: '攻击范围内的一名其他角色', effect: '目标须打出【闪】，否则受到你造成的 1 点伤害（饮酒后为 2 点）' },
  shan: { timing: '成为【杀】或【枪林弹雨】的目标时打出', target: '——', effect: '抵消对你的这一次【杀】或【枪林弹雨】' },
  tao: { timing: '你的出牌阶段；或任意角色濒死时', target: '自己（出牌阶段）／濒死的角色', effect: '回复 1 点体力；出牌阶段体力已满时不能使用' },
  jiu: { timing: '你的出牌阶段，每回合限一次；或你濒死时', target: '自己', effect: '本回合你使用的下一张【杀】伤害 +1，当前回合结束时失效；濒死时使用则回复 1 点体力' },
  wuzhong: { timing: '你的出牌阶段', target: '自己', effect: '摸两张牌' },
  juedou: { timing: '你的出牌阶段', target: '一名其他角色（无距离限制）', effect: '由目标开始，双方轮流打出【杀】；先不出【杀】的一方受到对方造成的 1 点伤害' },
  nanman: { timing: '你的出牌阶段', target: '所有其他角色，按座次依次结算', effect: '每名目标须打出一张【杀】，否则受到你造成的 1 点伤害' },
  wanjian: { timing: '你的出牌阶段', target: '所有其他角色，按座次依次结算', effect: '每名目标须打出一张【闪】，否则受到你造成的 1 点伤害' },
  chai: { timing: '你的出牌阶段', target: '一名区域内有牌的其他角色（无距离限制）', effect: '选一张背面朝上的手牌或一件公开装备，置入弃牌堆' },
  shun: { timing: '你的出牌阶段', target: '距离 1 以内、区域内有牌的一名其他角色', effect: '选一张背面朝上的手牌或一件公开装备，收入你的手牌' },
  ansha: { timing: '你的出牌阶段', target: '距离 1 以内、体力值不小于你的一名其他角色（演示局同样计算距离）', effect: '对其造成 1 点伤害。如果目标装备了座驾或防具，由你选择弃置其中一张，免除本次伤害。' },
  wuxie: { timing: '一张锦囊牌对一个目标生效前（任何角色的回合）', target: '那张锦囊牌（不指定角色）', effect: '抵消该锦囊对这一个目标的效果；群体锦囊逐个目标询问；【无懈可击】也可以被【无懈可击】抵消' },
  tommy: { timing: '你的出牌阶段，置入装备区（替换原武器）', target: '自己', effect: '攻击范围 1；你使用【杀】没有次数限制' },
  browning: { timing: '你的出牌阶段，置入装备区（替换原武器）', target: '自己', effect: '攻击范围 2；你的【杀】无视目标的防具' },
  mauser: { timing: '你的出牌阶段，置入装备区（替换原武器）', target: '自己', effect: '攻击范围 3；你的【杀】对没有手牌的角色造成伤害时 +1' },
  sniper: { timing: '你的出牌阶段，置入装备区（替换原武器）', target: '自己', effect: '攻击范围 5；你的【杀】造成伤害后，弃置目标的一辆座驾' },
  vest: { timing: '你的出牌阶段，置入装备区（替换原防具）', target: '自己', effect: '黑色【杀】对你无效' },
  mirror: { timing: '你的出牌阶段，置入装备区（替换原防具）', target: '自己', effect: '需要打出【闪】时，你可以先判定：红色视为你打出了【闪】；黑色则仍可出闪或放弃' },
  car: { timing: '你的出牌阶段，置入装备区（替换原 +1 座驾）', target: '自己', effect: '其他角色计算与你的距离 +1' },
  shinjibag: { timing: '你的出牌阶段，置入装备区（替换原防具）', target: '自己', effect: '手牌上限 +2；你受到伤害时，伤害来源的随机一张手牌被墨水污染' },
  moto: { timing: '你的出牌阶段，置入装备区（替换原 −1 座驾）', target: '自己', effect: '你计算与其他角色的距离 −1（最少为 1）' },
};
