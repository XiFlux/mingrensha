export type Suit = 'spade' | 'heart' | 'club' | 'diamond';
export type InkDeclaredType = '基本牌' | '锦囊牌' | '装备牌';
export type PlayableZone = 'hand' | 'building';
export interface InkReveal {
  pid:number; cardId:string; card:Card; declaredType:InkDeclaredType;
  zone?:PlayableZone;
  context:'play'|'respond'|'dying'|'wuxie'; reason:string;
}
export type CardKind = 'sha' | 'shan' | 'tao' | 'jiu' | 'wuzhong' | 'tommy' | 'browning' | 'mauser' | 'sniper' | 'vest' | 'mirror' | 'car' | 'moto' | 'juedou' | 'nanman' | 'wanjian' | 'chai' | 'shun' | 'ansha' | 'shinjibag' | 'wuxie';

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
  /** 伸治【活墨】污染的墨水牌：只有伸治看得清 */
  ink?: boolean;
  /** 界面临时标记：汪精卫【归路】把这张牌当作决斗 */
  converted?: boolean;
  /** 刚明示且声明相符的墨水牌：使用或打出时触发淳平【雪王】摸牌，进入弃牌堆后清除 */
  wasInk?: boolean;
  /** 一次转化使用的实体组成素材，供日志/展示追溯。 */
  materials?: Card[];
}

/** 屏幕座位：本人固定左下，其余按逆时针（下家在右）排列 */
export type SeatPos = 'self' | 'right' | 'rightUpper' | 'topRight' | 'top' | 'topLeft' | 'leftUpper' | 'left';

/** 身份：司令＝主公、参谋＝忠臣、特务＝内奸、叛徒＝反贼 */
export type Role = 'commander' | 'staff' | 'agent' | 'rebel';

/** 五人身份、四人协作、三人斗地主与六人白板练习。 */
export type Mode = 'identity5' | 'identity8' | 'demo6' | 'team4' | 'landlord3';
export type Team = 'alpha' | 'beta' | 'landlord' | 'farmers';

export interface GameConfig {
  baseRules?:import('../packages/catalog').BaseRules;
  /** 正式对局可在首回合之前更换起手牌。 */
  openingMulligan?: boolean;
  /** 八人离线平衡实验专用；正式房间固定关闭。 */
  openingProtection?: boolean;
  /** 联机服务器指定真人座位；单机省略。 */
  humanIds?: number[];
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
  packSheet?:{skills?:(import('./skills.contract').SkillDef & {program?:{triggers?:unknown[]}})[];capabilities?:Record<string,string>};
  packEnabled?:Record<string,boolean>;
  packMarks?:Record<string,number>;
  packState?:Record<string,Record<string,{value:unknown;scope:string;stamp:number|boolean}>>;
  packFreeTypes?:{turn:number;types:string[]};
  packForm?:string|boolean;
  packLevels?:Record<string,number>;
  id: number;
  charId: string;
  hp: number;
  maxHp: number;
  armorPoints?: number;
  /** 六人纯白板练习不启用人物技能。 */
  skillsDisabled?: boolean;
  huobiTriggeredTypes?: string[];
  hengmeiUnlimitedTypes?: string[];
  huangBangzhuUsed?: boolean;
  shuluUsed?: boolean;
  hand: Card[];
  /** 许家印的私有实体楼区，不是手牌或装备。 */
  buildings?:Card[];
  /** 筹建累计减益；供楼仅恢复本全局轮新增部分，许阵亡时全部清除。 */
  choujianDebt?:number;
  /** 当前可恢复债务桶所属的全局轮次。 */
  choujianDebtRound?:number;
  /** 上述全局轮内尚未恢复的筹建减益，不包含旧轮欠额。 */
  choujianRoundDebt?:number;
  choujianParticipants?:number[];
  choujianUsed?:boolean;
  buildingPrepareDone?:boolean;
  /** 本回合出牌阶段开始时的供楼询问已执行。 */
  buildingPlayDone?:boolean;
  buildingEndDone?:boolean;
  permanentHandLimitBonus?:number;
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
  /** 戴笠【军统】本出牌阶段已发动 */
  juntongUsed: boolean;
  bingjianUsed?: boolean;
  bingjianBonus?: number;
  bingjianBan?: 'next' | 'active';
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
  /** 伸治【活墨】本回合准备阶段 / 出牌阶段已发动 */
  huomoPrep?: boolean;
  huomoPlay?: boolean;
  /** 汪精卫：归路、朝措、慨歌的状态 */
  wjw?: WangjwState;
  /** 张啸林【帮主】本回合已发动 */
  bangzhuUsed?: boolean;
  duBangzhuTurn?: number;
  duDamageTurn?: number;
  duJiuhuLost?: boolean;
  duYanliLost?: boolean;
  duYanliClosedPhase?: number;
  duDouble?: 'jiuhu' | 'yanli';
  /** 淳平【雪王】本局已转化过的牌名 */
  xuewang?: CardKind[];
  /** 淳平【紧缚】本回合已发动 */
  jinfuUsed?: boolean;
  /** 淳平【雄㚖】（限定技）已发动 */
  xiongboUsed?: boolean;
  /** 鲁迅【活笔】最近一次发动的回合（每回合限一次，任何角色的回合都算） */
  huobiKey?: string;
  /** 张啸林【附敌】：这些角色直至其下个结束阶段，不能对其使用、也不能用此类型的牌响应其 */
  fudi?: { pid: number; type: '基本牌' | '锦囊牌' | '装备牌' }[];
  /** 葛城莲已失效的选项，由暴袭复原。 */
  qianruTurn?: number;
  yinceRound?: number;
  katsuragi?: { disabled: KatsuragiOption[] };
}

export type KatsuragiOption = 1 | 2 | 3;
export type KatsuragiSkill = 'lianji' | 'baoxi';
export type KatsuragiMode = 'execute' | 'restore';
type TakeContext = 'weian' | 'ansha' | 'yanli' | KatsuragiSkill;

export interface GameStats {
  dmg: number[];
  kills: number[];
  cards: number[];
  lastHit: ({ source: number; amount: number } | null)[];
}

export interface Moment {
  round: number;
  seq: number;
  weight: number;
  text: string;
}

export interface WuxieWindow {
  /** 被询问的锦囊结算；群体锦囊的 queue 以当前目标开头 */
  pd: Pending;
  kind: CardKind;
  source: number;
  target: number;
  /** 已打出的无懈张数：奇数＝锦囊被抵消 */
  chain: number;
  /** 本轮尚未询问的角色（从锦囊使用者起按座次） */
  queue: number[];
  /** 公共区里这张锦囊的序号，被抵消时加「已抵消」印 */
  tableSeq: number | null;
}

export interface WangjwState {
  /** 自己回合开始时固定的已损体力（归路与朝措共用X） */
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
  /** 回合外通过慨歌使用的杀，也计通常次数限制。 */
  kaigeShaUsed?: number;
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
  fromZone?:PlayableZone;
  /** 出牌时序号，用于 3D 飞行动画 */
  seq: number;
  note: string;
  /** 被【无懈可击】抵消的锦囊：公共区显示「已抵消」印 */
  cancelled?: boolean;
}

export interface LogEntry {
  id: number;
  round: number;
  text: string;
  tone: 'normal' | 'hurt' | 'heal' | 'system';
}

export type Pending =
  | { type: 'katsuragi'; source: number; trigger: KatsuragiOption | 'baoxi' }
  | { type: 'turnStep'; source: number; step: 'afterModeDraw' | 'prepare' | 'draw' | 'play' | 'end' }
  | { type: 'buildingRewards'; source: number; queue: number[] }
  /** 帮主先支付体力并完成救援，再使用群体锦囊。 */
  | { type:'bangzhu'; source:number }
  | { type:'duYanli'; source:number; targets:number[]; remaining:number; continuation?:boolean }
  | { type:'duEndPlay'; source:number; remaining:number }
  | { type:'juntong'; source:number; targets:number[] }
  | { type:'kaige'; source:number; user:number; target:number; targets:number[]; kind:CardKind }
  | { type: 'sha'; source: number; target: number; dmg: number; black: boolean }
  | { type: 'shan'; source: number; target: number }
  | { type: 'tao'; source: number; target?: number }
  | { type: 'jiu'; source: number; target?: number }
  /** 群体锦囊：queue 为尚未结算的目标 */
  | { type: 'aoe'; kind: 'nanman' | 'wanjian'; source: number; queue: number[]; wx?: number; resumed?: boolean }
  /** 决斗：cur 为当前须打出【杀】的一方 */
  | { type: 'duel'; source: number; target: number; cur: number; wx?: boolean }
  /** 过河拆桥 / 顺手牵羊 */
  | { type: 'take'; mode: 'chai' | 'shun'; source: number; target: number; context?: TakeContext; wx?: boolean }
  | { type: 'wuzhong'; source: number; target?: number; wx?: boolean }
  | { type: 'rescue'; source: number; target: number }
  /** 暗杀：造成伤害或弃置座驾、防具；chujian 为王亚樵【除奸】视为使用的暗杀 */
  | { type: 'ansha'; source: number; target: number; chujian?: boolean; wx?: boolean };

export interface PackagePromptOption {
  id:string; label:string;
  card?:Card; hidden?:boolean; category?:InkDeclaredType; zone?:'手牌'|'装备区';
}
export interface PackagePrompt {
  type:'package'; source:number; skill:string; title:string; kind:'option'|'target'|'suit'|'cards';
  options?:PackagePromptOption[]; min:number; max:number; optional:boolean; windowId:string;
  distinctCategory?:boolean;
}
export type SkillPrompt =
  | PackagePrompt
  | { type: 'bingjian'; source: number; queue: number[]; confirm: boolean }
  | { type:'duZetu'; source:number }
  | { type:'duJiuhu' | 'duYanli'; source:number; targets:number[]; remaining:number; continuation?:boolean; choosing:boolean; target?:number; cardId?:string }
  | { type: 'qianru'; source: number; count: number; event: number }
  | { type: 'yince'; source: number; victim: number; attacker: number }
  | { type: 'katsuragi'; source: number; skill: KatsuragiSkill; trigger?: KatsuragiOption; mode: KatsuragiMode; option: KatsuragiOption | null; target: number | null }
  | {type:'choujian';source:number;queue:number[];selectedIds:string[]}
  | {type:'buildingpay';source:number;x:number;selectedIds:string[]}
  | {type:'buildingreward';source:number;queue:number[];selected:number[]}
  | { type:'yuxue'; source:number; amount:number; point:number; total:number; remaining:number; target:number|null }
  | { type: 'lianmou'; source: number; queue: number[]; bonus: number }
  | { type: 'target'; source: number; queue: number[]; card: Card; targets: number[]; original: Pending; operation: 'add' | 'remove'; candidate: number | null }
  /** 冲淹（有盟的本人）：选择保留的手牌，保留 ceil(n/2) 张，装备全部保留 */
  | { type: 'chongyan'; playerId: number; keep: string[] }
  /** 宋美龄【挽尊】（本人）：可选角色多于两名时，选至多两名 */
  | { type: 'wanzunpick'; source: number; picks: number[] }
  /** 逢共觉醒：本人从三项中选择两项 */
  | { type: 'fenggong'; source: number; when?: 'play'; picks: (1 | 2 | 3)[] }
  /** 王亚樵【受袭】：即将受到伤害时是否判定 */
  | { type: 'shouxi'; target: number; source: number | null; amount: number; bySha: boolean; fromSkill?: KatsuragiSkill }
  /** 王亚樵使用【暗杀】指定目标时，是否移去目标的所有“奸”令伤害增加 */
  | { type: 'jianbonus'; source: number; target: number }
  /** 受袭判定后，有“奸”的角色按座次可用一张“奸”替换判定牌 */
  | { type: 'jianswap'; target: number; source: number | null; amount: number; bySha: boolean; card: Card; queue: number[]; fromSkill?: KatsuragiSkill }
  /** 汪精卫【归路】：准备阶段选择失去的体力 */
  | { type: 'guilu'; source: number; max: number }
  /** 汪精卫【慨歌】：其他角色用牌指定目标时，是否令该目标用同名牌回敬 */
  | { type: 'kaige'; source: number; user: number; target: number; targets:number[]; kind: CardKind }
  /** 伸治【活墨】：选择角色，再从其手牌与牌堆顶 x 张中选至多 x 张污染 */
  /** prepare＝【起笔】（观看、调换牌堆顶顺序、污染至多 x 张）；play＝【活墨】（查看手牌，使用其中一张墨水牌） */
  | { type: 'huomo'; source: number; when: 'prepare' | 'play'; target: number | null; picks: string[]; order?: string[] }
  /** 张啸林【附敌】：受到伤害后，选择交出的牌与体力值大于自己的角色 */
  | { type: 'fudi'; source: number; cardId: string | null; target: number | null }
  /** 淳平【紧缚】（本人）：选一至两张手牌洗入牌堆，再选获得墨水牌或摸牌 */
  | { type: 'jinfu'; source: number; picks: string[] }
  /** 【无懈可击】：本人手里有无懈时询问是否使用 */
  | { type: 'wuxie'; source: number }
  | { type: 'wanzun'; source: number; queue: number[]; count: number; selectedId: string | null }
  | { type: 'ciyou'; source: number; count: number; stage: 'choose' | 'order'; end: 'top' | 'bottom' | null; cards: Card[]; recipients: number[]; resume: { phase: Phase; skillPrompt: SkillPrompt | null } };

export type Phase =
  | 'mulligan'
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
  hpLossOnly?: boolean;
  yinceChecked?: boolean;
  victim: number;
  source: number | null;
  /** 尚未被询问的角色（从当前回合角色起按座次） */
  queue: number[];
  /** 此次救援中每名角色已经尝试公开过的牌，防止同牌无效重试。 */
  inkTried?:Record<number,string[]>;
}

export interface GameResult {
  /** 玩家主动离房导致中止，不判定胜负。 */
  abandoned?: boolean;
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
export interface TakeRequest { id: number; revision: number; source: number; target: number; mode: 'chai' | 'shun'; context?: TakeContext; handIds: string[]; equipment: Partial<Record<keyof Equips, string>> }
export type SkillVoiceKey = `${string}/${string}`;
export type BoardEffect =
  | { kind: 'skill-activation'; pid: number; skill: string; level?:number; guardBroken?:boolean }
  | {kind:'death';pid:number}
  | { kind: 'skill-voice'; pid: number; key: SkillVoiceKey }
  | {kind: 'bingjian'; pid: number}
  | {kind: 'trick'; pid: number; mode: 'chai' | 'shun'; requestId: number}
  | {kind: 'armor'; pid: number; amount: number}
  | {kind: 'ink'; pid: number}
  | {kind: 'seal'; pid: number; source?:number}
  | {kind: 'place-jian'; source: number; pid: number; amount: number}
  | {kind: 'yince'; pid:number; suit:Suit; own:number; opposing:number; contest?: {
      cai:number; opponent:number; ownCards:Pick<Card,'kind'|'rank'>[]; opponentCards:Pick<Card,'kind'|'rank'>[];
    }}
  | {kind: 'flood'; pid: number; amount: number}
  | {kind: 'volley-projectile'; pid: number; target: number; amount: number}
  | {kind: 'aftermath'; pid: number; normal: number; actual: number};
export type BoardCue = BoardEffect & {id: number};

export interface CardMove { id: number; requestId?: number; reason: 'draw' | 'flood' | 'gain' | 'discard' | 'equip' | 'building' | 'use'; from: { pid?: number; area: 'deck' | TakeArea | 'building' }; to: { pid?: number; area: 'hand' | 'discard' | 'table' | 'building' | keyof Equips }; card: Card }

export interface VolleyCharge {
  pid:number; count:number; damage:number; random:boolean; stage:'offer'|'aim';
}

export interface GameState {
  publicVolleyCharge?:VolleyCharge|null;
  packRulesDigest?:string;
  packageActionsForViewer?:{id:string;name:string;text:string}[];
  /** Seat projection only. New authority replaces it on every room version. */
  viewerAttackRange?: {seat:number;range:number};
  /** 依次等待确认起手牌的真人座位，以及当前座位已刷次数。 */
  mulligan?: {queue: number[]; used: number; anliu?: Record<number, Card[]>};
  /** Public action evidence used by bots; contains no hidden identities or card faces. */
  aiPublic?: import('./aiRelations').AiPublicEvidence;
  /** 当前查看/操作的座位，未设置时保持单机 0 号。 */
  viewerId?: number;
  online?: boolean;
  /** 当前仍在原持有者手里的合法公开墨水记录，离手后失效。 */
  inkReveals?:InkReveal[];
  xuView?:boolean;
  /** 旧版轮首触发记录，仅兼容历史状态，不再参与规则。 */
  choujianRound?:number;
  xuEndReturn?:{source:number;x:number;queue:number[]}|null;
  turnEnd?:{source:number;stage:'afterDiscard'}|null;
  turnSerial?: number;
  caiGains?: {source:number; count:number; event:number}[];
  caiGainSeq?: number;
  caiResume?: {phase:Phase; prompt:SkillPrompt|null};
  caiEnd?: 'gifts' | 'refilled';
  playPhaseSerial?: number;
  damageContext?: DamageContext | null;
  shuluReturn?: {target:number} | null;
  /** Public presentation cues can share a rule step. Only the latest window is retained. */
  boardCues?: BoardCue[];
  /** 实际使用或打出的公开牌名。转化只记生效牌名，供连锁响应按序报牌。 */
  cardCalls?: { id: number; pid: number; kind: CardKind }[];
  armorFx?: {source:number;target:number;amount:number;key:number}|null;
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
  /** 达奋令救援者再次濒死时，保存原救援窗口；内层结束后先恢复它。 */
  dyingStack?:Dying[];
  /** 本人需要打出的牌与提示 */
  ask: { playerId?: number; need: 'shan' | 'sha'; text: string; /** 可发动护心镜判定代替出闪 */ mirror?: boolean; /** 可发动【危安】令此杀无效 */ weian?: 1 | 2 } | null;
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
  healthLossCues?: {id: number; event: number; pid: number; amount: number; cause: 'damage' | 'cost'}[];
  dodge?: { playerId: number; key: number };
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
  /** 本人正在选择【军统】的弃牌成本及暗杀目标。 */
  juntongMode: boolean;
  /** 服务端只公开本人【军统】能否从牌堆取得暗杀，不泄露牌序。 */
  juntongAvailable?: boolean;
  /** 本人王亚樵的出牌阶段操作：置奸（选手牌与目标）或除奸（选移去来源与暗杀目标） */
  wyq?: { mode: 'zhijian' | 'chujian'; cards: string[]; from: number | null; target: number | null } | null;
  /** 本回合已使用【杀】的次数（江青【乱权】可用两次） */
  shaTimes?: number;
  /** 汪精卫归路自扣进入濒死：救回后继续准备阶段 */
  prepareAfterDying?: boolean;
  /** 旧版转化选择兼容字段，新版固定为决斗 */
  guiluAs?: 'ansha' | 'juedou';
  /** 一次真正使用牌产生的目标事件；目标调整结束后登记慨歌。 */
  cardUse?: { source:number; kind:CardKind; targets:number[]; tailCount:number } | null;
  /** 伸治【活墨】取来的墨水牌：本次使用不限距离与次数 */
  huomoFree?: string | null;
  /** 本人揭示的墨水牌须立即使用：选好目标前不能取消 */
  inkCommit?: string | null;
  /** 本局数据：每人造成的伤害、击杀、用牌数，以及最近一次受到的伤害 */
  stats?: GameStats;
  /** 八人实验记录只保留在本地/服务端，进行中的联机视图必须剥离。 */
  eightMetrics?: import('./eightMetrics').EightMetrics;
  publicResponse?: {actor:number;label:string;remaining:number}|null;
  publicTurnStage?: 'prepare' | 'draw' | 'discard' | 'end';
  /** 关键时刻：击杀、大额伤害、无懈抵消，结算页挑三条 */
  moments?: Moment[];
  /** 【无懈可击】询问窗口：一张锦囊对一个目标生效前 */
  wuxie?: WuxieWindow | null;
  /** 本人为所选墨水牌声明的牌名（先声明、再明示） */
  inkDeclare?: CardKind | null;
  /** 淳平【雄㚖】已发动：每名角色回合结束时牌堆墨水翻倍 */
  xiongbo?: number | null;
  rng: number;
  result: GameResult | null;
}

export interface DamageContext {
  target:number; source:number | null; total:number; remaining:number; hpLoss:number; bySha:boolean;
  fromSkill?: KatsuragiSkill;
  /** 最后一次扣血后的已损体力；整段伤害结束后触发浴雪，救回保留快照。 */
  yuxueX?:number;
  point:number;
}
