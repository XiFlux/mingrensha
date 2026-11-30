export type Suit = 'spade' | 'heart' | 'club' | 'diamond';
export type CardKind = 'sha' | 'shan' | 'tao' | 'jiu' | 'wuzhong' | 'tommy' | 'browning' | 'mauser' | 'sniper' | 'vest' | 'mirror' | 'car' | 'moto' | 'juedou' | 'nanman' | 'wanjian' | 'chai' | 'shun' | 'ansha' | 'shinjibag';

/** 装备区：武器、防具、防御座驾（+1）、进攻座驾（−1） */
export interface Equips {
  weapon?: Card;
  armor?: Card;
  plus?: Card;
  minus?: Card;
}

export interface Card {
  id: string;
  kind: CardKind;
  suit: Suit;
  rank: number; // 1..13
  /** 鲁迅【活笔】生成的虚拟牌：不占用牌堆、不进入弃牌堆，回合结束时清除 */
  virtual?: boolean;
  /** 伊格伸治【活墨】污染的墨水牌：只有伸治看得清 */
  ink?: boolean;
  /** 界面临时标记：汪精卫【归路】把这张牌当作暗杀或决斗 */
  converted?: boolean;
}

/** 屏幕座位：本人固定左下，其余按逆时针（下家在右）排列 */
export type SeatPos = 'self' | 'right' | 'topRight' | 'top' | 'topLeft' | 'left';

/** 身份：司令＝主公、参谋＝忠臣、特务＝内奸、叛徒＝反贼 */
export type Role = 'commander' | 'staff' | 'agent' | 'rebel';

/** 五人身份、四人协作、三人斗地主与六人白板练习。 */
export type Mode = 'identity5' | 'demo6' | 'team4' | 'landlord3';
export type Team = 'alpha' | 'beta' | 'landlord' | 'farmers';

export interface GameConfig {
  mode: Mode;
  seed: number;
  /** 按座位顺序（0 号为本人）排列的角色 */
  chars: string[];
  /** 身份场：按座位顺序排列的身份 */
  roles?: Role[];
  /** 公开组队模式：本人对应的逻辑座次（1 起算），与屏幕位置分开。 */
  humanSeat?: number;
  /** 独立技能试演入口，使用军争牌堆；不更改原六人白板局。 */
  skillDemo?: boolean;
  /** 新手教学：按正式身份场规则，固定座位、身份与起手，配合逐步提示 */
  tutorial?: boolean;
}


export interface Player {
  id: number;
  charId: string;
  hp: number;
  maxHp: number;
  hand: Card[];
  alive: boolean;
  seat: SeatPos;
  isHuman: boolean;
  equips: Equips;
  /** 本回合已饮【酒】、下一张【杀】伤害 +1 */
  /** 本回合已饮【酒】的次数：下一张【杀】伤害 +次数（鲁迅的虚拟酒可叠加） */
  drunk: number;
  jiuUsed: boolean;
  role: Role | null;
  /** 身份是否已公开（司令开局公开，其余阵亡时公开） */
  roleOpen: boolean;
  logicalSeat?: number;
  team?: Team;
  /** 当前回合准备阶段的模式摸牌已完成，防止技能恢复时重复发放。 */
  modePrepareDone?: boolean;
  normalDraws?: number;
  meng: boolean;
  chongyan: boolean;
  yuhuo: boolean;
  huidiUsed: boolean;
  /** 戴笠【暗流】本回合已发动 */
  anliuUsed: boolean;
  /** 宋美龄【挽尊】本回合已发动 */
  wanzunUsed: boolean;
  /** 已开始的自己回合数（含当前回合），用于【逢共】判定 */
  turns?: number;
  /** 蓝萍 / 江青的技能状态 */
  lp?: LanpingState;
  /** 扣置在此角色角色牌上的“奸”（王亚樵【除奸】），背面朝上 */
  jian?: Card[];
  /** 王亚樵【除奸】本回合已移去“奸”发动暗杀 */
  chujianUsed?: boolean;
  /** 王亚樵本回合出牌阶段已置过“奸”的角色（每名角色限一次） */
  zhijianDone?: number[];
  /** 伊格伸治【活墨】本回合准备阶段 / 出牌阶段已发动 */
  huomoPrep?: boolean;
  huomoPlay?: boolean;
  /** 汪精卫：归路、朝措、慨歌的状态 */
  wjw?: WangjwState;
  /** 张啸林【帮主】本回合已发动 */
  bangzhuUsed?: boolean;
  /** 张啸林【附敌】：这些角色直至其下个结束阶段，不能对其使用、也不能用此类型的牌响应其 */
  fudi?: { pid: number; type: '基本牌' | '锦囊牌' | '装备牌' }[];
}

export interface WangjwState {
  /** 本回合【归路】失去的体力（x） */
  lost: number;
  /** 本回合已按【归路】转化的张数 */
  converted: number;
  /** 本回合已造成的伤害 */
  dealt: number;
  /** 本回合准备阶段已处理归路 */
  prepDone: boolean;
  /** 朝措：本回合已计入达成 */
  hitThisTurn?: boolean;
  /** 朝措：连续达成 / 连续未造成伤害的回合数 */
  hitStreak: number;
  missStreak: number;
  mission: 'pending' | 'success' | 'fail';
  /** 慨歌每回合限一次 */
  kaigeUsed: boolean;
}

export interface LanpingState {
  /** 已觉醒（更名为江青） */
  awakened: boolean;
  /** 危安等级：1 级弃置所有手牌；2 级弃置来源一张牌 */
  weian: 1 | 2;
  /** 2 级危安发动后，直至自己下个回合开始失去危安 */
  weianLost: boolean;
  /** 仍拥有【戏骨】 */
  xigu: boolean;
  /** 已获得【乱权】 */
  luanquan: boolean;
}

/** 当前回合摆在公共区的牌（回合结束移入弃牌堆） */
export interface TableCard {
  card: Card;
  from: number;
  /** 出牌时序号，用于 3D 飞行动画 */
  seq: number;
  note: string;
}

export interface LogEntry {
  id: number;
  round: number;
  text: string;
  tone: 'normal' | 'hurt' | 'heal' | 'system';
}

export type Pending =
  | { type: 'sha'; source: number; target: number; dmg: number; black: boolean }
  | { type: 'shan'; source: number; target: number }
  | { type: 'tao'; source: number; target?: number }
  | { type: 'jiu'; source: number; target?: number }
  /** 群体锦囊：queue 为尚未结算的目标 */
  | { type: 'aoe'; kind: 'nanman' | 'wanjian'; source: number; queue: number[] }
  /** 决斗：cur 为当前须打出【杀】的一方 */
  | { type: 'duel'; source: number; target: number; cur: number }
  /** 过河拆桥 / 顺手牵羊 */
  | { type: 'take'; mode: 'chai' | 'shun'; source: number; target: number; context?: 'weian' }
  | { type: 'wuzhong'; source: number; target?: number }
  | { type: 'rescue'; source: number; target: number }
  /** 暗杀：直接造成 1 点伤害；chujian 为王亚樵【除奸】视为使用的暗杀 */
  | { type: 'ansha'; source: number; target: number; chujian?: boolean };

export type SkillPrompt =
  | { type: 'lianmou'; source: number; queue: number[]; bonus: number }
  | { type: 'target'; source: number; queue: number[]; card: Card; targets: number[]; original: Pending; operation: 'add' | 'remove'; candidate: number | null }
  | { type: 'chongyan'; playerId: number; keepHand: string | null; keepEquip: string | null }
  /** 逢共觉醒：本人从三项中选择两项 */
  | { type: 'fenggong'; source: number; when?: 'play'; picks: (1 | 2 | 3)[] }
  /** 王亚樵【受袭】：即将受到伤害时是否判定 */
  | { type: 'shouxi'; target: number; source: number; amount: number; bySha: boolean }
  /** 王亚樵使用【暗杀】指定目标时，是否移去目标的所有“奸”令伤害增加 */
  | { type: 'jianbonus'; source: number; target: number }
  /** 受袭判定后，有“奸”的角色按座次可用一张“奸”替换判定牌 */
  | { type: 'jianswap'; target: number; source: number; amount: number; bySha: boolean; card: Card; queue: number[] }
  /** 汪精卫【归路】：准备阶段选择失去的体力 */
  | { type: 'guilu'; source: number; max: number }
  /** 汪精卫【慨歌】：其他角色用牌指定目标时，是否令该目标用同名牌回敬 */
  | { type: 'kaige'; source: number; user: number; target: number; kind: CardKind }
  /** 伊格伸治【活墨】：选择角色，再从其手牌与牌堆顶 x 张中选至多 x 张污染 */
  /** prepare＝【起笔】（观看、调换牌堆顶顺序、污染至多 x 张）；play＝【活墨】（查看手牌，使用其中一张墨水牌） */
  | { type: 'huomo'; source: number; when: 'prepare' | 'play'; target: number | null; picks: string[]; order?: string[] }
  /** 张啸林【附敌】：受到伤害后，选择交出的牌与体力值大于自己的角色 */
  | { type: 'fudi'; source: number; cardId: string | null; target: number | null }
  | { type: 'wanzun'; source: number; queue: number[]; count: number; selectedId: string | null }
  | { type: 'ciyou'; source: number; count: number; stage: 'choose' | 'order'; end: 'top' | 'bottom' | null; cards: Card[]; recipients: number[]; resume: { phase: Phase; skillPrompt: SkillPrompt | null } };

export type Phase =
  | 'skill'
  /** 当前回合角色的出牌阶段（本人回合时可交互） */
  | 'play'
  /** 本人被杀指定，需要选择响应或放弃 */
  | 'respond'
  /** 卡牌飞行动画中，等待结算 */
  | 'resolving'
  /** 本人回合结束前的弃牌阶段：手牌数超过体力值时，由玩家选择弃牌 */
  | 'discard'
  /** 有角色濒死，按座次依次询问是否使用【桃】 */
  | 'dying'
  /** 本人使用过河拆桥 / 顺手牵羊，选择目标的一张牌 */
  | 'pick'
  | 'over';

export interface Dying {
  victim: number;
  source: number;
  /** 尚未被询问的角色（从当前回合角色起按座次） */
  queue: number[];
}

export interface GameResult {
  /** 获胜的角色 */
  winners: number[];
  title: string;
  detail: string;
}

export interface FxHurt {
  playerId: number;
  key: number;
  amount: number;
}

export type TakeArea = 'hand' | keyof Equips;
/** 私有位置映射只留在规则层，面板只能接收经过过滤的 TakeView。 */
export interface TakeRequest { id: number; revision: number; source: number; target: number; mode: 'chai' | 'shun'; context?: 'weian'; handIds: string[]; equipment: Partial<Record<keyof Equips, string>> }
export interface CardMove { id: number; requestId?: number; reason: 'draw' | 'gain' | 'discard'; from: { pid?: number; area: 'deck' | TakeArea }; to: { pid?: number; area: 'hand' | 'discard' }; card: Card }

export interface GameState {
  mode: Mode;
  players: Player[];
  deck: Card[];
  discard: Card[];
  turn: number;
  /** 每轮由此座位开始（身份场为司令） */
  firstTurn: number;
  /** 本轮尚未完成正常回合的角色；额外回合不消费此队列。 */
  roundQueue?: number[];
  round: number;
  phase: Phase;
  pending: Pending | null;
  effectQueue: Pending[];
  skillPrompt: SkillPrompt | null;
  huidi: { source: number; floodRound: number; aftermathRound: number } | null;
  /** 联谋救援结算完毕后恢复原濒死与群体牌的剩余结算。 */
  rescueReturn: { pending: Pending | null; effectQueue: Pending[] } | null;
  dying: Dying | null;
  /** 本人需要打出的牌与提示 */
  ask: { need: 'shan' | 'sha'; text: string; /** 可发动护心镜判定代替出闪 */ mirror?: boolean; /** 可发动【危安】令此杀无效 */ weian?: 1 | 2 } | null;
  shaUsed: boolean;
  table: TableCard[];
  seq: number;
  selectedCardId: string | null;
  selectedTargets: number[];
  /** 弃牌阶段已选中的牌 */
  discardSel: string[];
  log: LogEntry[];
  logSeq: number;
  hurt: FxHurt | null;
  /** 兼容既有摸牌记录；飞牌仅消费有明确来源的 cardMoves */
  lastDraw: { pid: number; count: number; key: number } | null;
  /** 最近一次指向（杀）用于在界面上画出指向线 */
  aim: { source: number; target: number; key: number; targets?: number[] } | null;
  /** 最近一次弃牌：先摊在桌上展示，再飞入弃牌堆 */
  discardFx: { pid: number; cards: Card[]; key: number } | null;
  takeRequest: TakeRequest | null;
  takeSeq: number;
  cardMoves: CardMove[];
  cardMoveSeq: number;
  /** 本人开启了戴笠【暗流】：所选手牌视为【暗杀】 */
  anliuMode: boolean;
  /** 本人王亚樵的出牌阶段操作：置奸（选手牌与目标）或除奸（选移去来源与暗杀目标） */
  wyq?: { mode: 'zhijian' | 'chujian'; cards: string[]; from: number | null; target: number | null } | null;
  /** 本回合已使用【杀】的次数（江青【乱权】可用两次） */
  shaTimes?: number;
  /** 汪精卫归路自扣进入濒死：救回后继续准备阶段 */
  prepareAfterDying?: boolean;
  /** 汪精卫【归路】转化时本人选择当作暗杀还是决斗 */
  guiluAs?: 'ansha' | 'juedou';
  /** 伸治【活墨】取来的墨水牌：本次使用不限距离与次数 */
  huomoFree?: string | null;
  /** 本人揭示的墨水牌须立即使用：选好目标前不能取消 */
  inkCommit?: string | null;
  rng: number;
  result: GameResult | null;
}
