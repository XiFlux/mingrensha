export { wangweiBlocked } from './huang';
import type { Card, CardKind, GameConfig, GameState, InkDeclaredType, InkReveal, KatsuragiMode, KatsuragiOption, KatsuragiSkill, Pending, Player, Role, Suit, WuxieWindow } from './types';
export type Action = {type:'PACKAGE_USE'; skillId:string; playerId:number} | { type:'PACKAGE_CHOOSE'; windowId:string; choices:string[] } | {
    type: 'BINGJIAN';
    playerId: number;
} | {
    type: 'BINGJIAN_CONFIRM';
    use: boolean;
} | {
    type: 'BINGJIAN_GIVE';
    cardId: string | null;
} | {
    type: 'MULLIGAN_REDRAW';
} | {
    type: 'MULLIGAN_KEEP';
} | {
    type: 'QIANRU_GIVE';
    event: number;
    target: number;
    cardIds: string[];
} | {
    type: 'YINCE';
    suit: Suit;
} | {
    type: 'CAI_PASS';
} | {
    type: 'XU_TOGGLE_VIEW';
} | {
    type: 'CHOUJIAN_START';
    playerId: number;
} | {
    type: 'CHOUJIAN_SELECT';
    cardId: string;
} | {
    type: 'CHOUJIAN_CONFIRM';
} | {
    type: 'BUILDING_PAY_SELECT';
    cardId: string;
} | {
    type: 'BUILDING_PAY_CONFIRM';
} | {
    type: 'BUILDING_REWARD_SELECT';
    option: 1 | 2 | 3;
} | {
    type: 'BUILDING_REWARD_CONFIRM';
} | {
    type: 'INK_TYPE_REVEAL';
    playerId: number;
    cardId: string;
    declaredType: InkDeclaredType;
} | {
    type: 'YUXUE_TARGET';
    playerId: number;
} | {
    type: 'YUXUE_CONFIRM';
} | {
    type: 'YUXUE_PASS';
} | {
    type: 'HUANG_BANGZHU';
    playerId: number;
    cardIds: string[];
    declared?: CardKind;
} | {
    type: 'SHULU';
    playerId: number;
    target: number;
} | {
    type: 'SELECT_CARD';
    cardId: string;
} | {
    type: 'TOGGLE_TARGET';
    playerId: number;
} | {
    type: 'CANCEL_TARGET';
} | {
    type: 'CANCEL';
} | {
    type: 'PLAY';
} | {
    type: 'AI_PLAY';
    playerId: number;
    cardId: string;
    target?: number;
    targets?: number[];
    juntong?: boolean;
    as?: 'ansha' | 'juedou';
} | {
    type: 'TOGGLE_JUNTONG';
} | {
    type: 'WEIAN';
} | {
    type: 'FENGGONG_TOGGLE';
    pick: 1 | 2 | 3;
} | {
    type: 'FENGGONG_CONFIRM';
} | {
    type: 'MIRROR_JUDGE';
} | {
    type: 'RESOLVE';
} | {
    type: 'RESPOND';
    cardId: string;
} | {
    type: 'GIVE_UP';
} | {
    type: 'END_TURN';
} | {
    type: 'DU_BANGZHU';
    playerId: number;
} | {
    type: 'DU_ACTIVATE';
} | {
    type: 'DU_TARGET';
    playerId: number;
} | {
    type: 'DU_CARD';
    cardId: string;
} | {
    type: 'DU_CONFIRM';
} | {
    type: 'DU_PASS';
} | {
    type: 'DU_ZETU';
    choice: 'restore' | 'jiuhu' | 'yanli';
} | {
    type: 'TOGGLE_DISCARD';
    cardId: string;
} | {
    type: 'CLEAR_DISCARD';
} | {
    type: 'CONFIRM_DISCARD';
} | {
    type: 'DYING_SAVE';
    cardId?: string;
} | {
    type: 'DYING_PASS';
} | {
    type: 'DYING_JIU';
    cardId?: string;
} | {
    type: 'PICK_CARD';
    requestId: number;
    revision: number;
    area: 'hand' | 'weapon' | 'armor' | 'plus' | 'minus';
    slot?: number;
} | {
    type: 'RESTART';
    config: GameConfig;
} | {
    type: 'USE_HUIDI';
    playerId: number;
} | {
    type: 'LIANMOU_OFFER';
    accept: boolean;
} | {
    type: 'SKILL_MODE';
    operation: 'add' | 'remove';
} | {
    type: 'SKILL_SELECT';
    playerId: number;
} | {
    type: 'SKILL_CONFIRM';
} | {
    type: 'SKILL_PASS';
} | {
    type: 'FLOOD_KEEP';
    area: 'hand' | 'equip';
    cardId: string;
} | {
    type: 'WANZUN_PICK';
    playerId: number;
} | {
    type: 'WANZUN_GO';
} | {
    type: 'WANZUN_CANCEL';
} | {
    type: 'FLOOD_CONFIRM';
} | {
    type: 'USE_WANZUN';
    playerId: number;
    targets?: number[];
} | {
    type: 'WANZUN_SELECT';
    cardId: string;
} | {
    type: 'WANZUN_CONFIRM';
} | {
    type: 'CIYOU_CHOOSE';
    end: 'top' | 'bottom' | null;
} | {
    type: 'CIYOU_MOVE';
    index: number;
    direction: -1 | 1;
} | {
    type: 'CIYOU_REORDER';
    cardId: string;
    targetId: string;
} | {
    type: 'CIYOU_CONFIRM';
} | {
    type: 'WYQ_MODE';
    mode: 'zhijian' | 'chujian' | null;
} | {
    type: 'WYQ_CONFIRM';
} | {
    type: 'SHOUXI';
    judge: boolean;
} | {
    type: 'JIANBONUS';
    use: boolean;
} | {
    type: 'JIANSWAP';
    use: boolean;
} | {
    type: 'AI_ZHIJIAN';
    playerId: number;
    cardIds: string[];
    target: number;
} | {
    type: 'AI_CHUJIAN';
    playerId: number;
    from: number;
    target: number;
} | {
    type: 'BANGZHU';
    playerId: number;
} | {
    type: 'WUXIE';
    use: boolean;
    cardId?: string;
    method?: 'normal' | 'xuewang';
}
/** 本人阵亡后「直接看结果」：电脑一口气打完本局 */
 | {
    type: 'AUTO_FINISH';
}
/** 本人为所选墨水牌声明牌名（null 取消声明） */
 | {
    type: 'INK_DECLARE';
    kind: CardKind | null;
} | {
    type: 'JINFU_START';
    playerId: number;
} | {
    type: 'JINFU_PICK';
    cardId: string;
} | {
    type: 'JINFU_GO';
    option: 1 | 2;
} | {
    type: 'JINFU_CANCEL';
}
/** 电脑直接发动紧缚 */
 | {
    type: 'JINFU';
    playerId: number;
    cardIds: string[];
    option: 1 | 2;
} | {
    type: 'XIONGBO';
    playerId: number;
} | {
    type: 'FUDI_CARD';
    cardId: string;
} | {
    type: 'FUDI_TARGET';
    playerId: number;
} | {
    type: 'FUDI_CONFIRM';
} | {
    type: 'FUDI_PASS';
} | {
    type: 'KATSURAGI_SELECT';
    option: KatsuragiOption;
} | {
    type: 'KATSURAGI_MODE';
    mode: KatsuragiMode;
} | {
    type: 'KATSURAGI_TARGET';
    playerId: number;
} | {
    type: 'KATSURAGI_CONFIRM';
} | {
    type: 'KATSURAGI_PASS';
} | {
    type: 'GUILU';
    x: number;
} | {
    type: 'GUILU_AS';
    as: 'ansha' | 'juedou';
} | {
    type: 'KAIGE_TARGET';
    target: number;
} | {
    type: 'KAIGE';
    use: boolean;
} | {
    type: 'HUOMO_START';
    playerId: number;
} | {
    type: 'HUOMO_TARGET';
    playerId: number;
} | {
    type: 'HUOMO_PICK';
    cardId: string;
} | {
    type: 'HUOMO_CONFIRM';
} | {
    type: 'HUOMO_SKIP';
} | {
    type: 'HUOMO_MOVE';
    cardId: string;
    dir: -1 | 1;
} | {
    type: 'HUOMO_REORDER';
    cardId: string;
    targetId: string;
} | {
    type: 'INK_REVEAL';
    playerId: number;
    cardId: string;
    as?: CardKind;
    targets?: number[];
} | {
    type: 'INK_DYING';
    cardId: string;
    as?: 'tao' | 'jiu';
};
export declare const HUMAN = 0;
export declare const humanId: (s: Pick<GameState, "viewerId">) => number;
export declare const MAX_MULLIGANS = 5;
export declare function nameOf(s: GameState, pid: number): string;
export declare const DEMO6_CONFIG: GameConfig;
export declare const JIANG_DEMO_CONFIG: GameConfig;
/** 蓝萍技能试演：六人局，本人为蓝萍；地址栏 ?mode=lanping */
export declare const LANPING_DEMO_CONFIG: GameConfig;
/** 王亚樵技能试演：六人局，本人为王亚樵；地址栏 ?mode=wangyq */
export declare const WANGYQ_DEMO_CONFIG: GameConfig;
/** 汪精卫技能试演 */
export declare const WANGJW_DEMO_CONFIG: GameConfig;
/** 新手教学：本人杜月笙为司令先行动；下家黄金荣为叛徒，手里有杀，会在第二回合对你出杀 */
export declare const TUTORIAL_CONFIG: GameConfig;
/** 伸治技能试演 */
export declare const JUNPEI_DEMO_CONFIG: GameConfig;
export declare const SHINJI_DEMO_CONFIG: GameConfig;
/** 鲁迅、张啸林技能试演 */
export declare const LUXUN_DEMO_CONFIG: GameConfig;
export declare const ZHANGXL_DEMO_CONFIG: GameConfig;
/** 戴笠技能试演：六人局，无身份与距离，军争牌堆 */
export declare const DAILI_DEMO_CONFIG: GameConfig;
/** 正常起手与属性；仅固定角色、牌堆种类和随机种子，便于演示技能。 */
export declare const SONG_DEMO_CONFIG: GameConfig;
export declare const SONG_OTHER_CONFIG: GameConfig;
export declare const JIANG_ALLY_CONFIG: GameConfig;
export declare function createGame(config?: GameConfig): GameState;
/** 两名角色之间的距离：沿座位两个方向数存活角色，取较小者 */
export declare function distance(s: GameState, a: number, b: number): number;
/** 攻击范围：武器射程，无武器为 1 */
export declare function attackRange(s: GameState, pid: number): number;
export type Usability = {
    ok: true;
} | {
    ok: false;
    reason: string;
};
export declare function bingjianReady(s: GameState, pid: number): boolean;
export declare function bingjianSha(s: GameState, pid: number, c: Card): boolean;
export declare function shaLimit(s: GameState, pid?: number): number;
/** 弃牌阶段需要弃置的张数 */
export declare function handLimitBreakdown(s: GameState, pid?: number): {
    base: number;
    choujianDebt: number;
    permanentBonus: number;
    otherModifier: number;
    fixed: boolean;
    limit: number;
};
export declare function handLimit(s: GameState, pid?: number): number;
export declare function discardNeed(s: GameState, pid?: number): number;
/** 区域内的牌数：手牌 + 装备 */
export declare function cardCount(p: Player): number;
/** 实体手牌：鲁迅的虚拟牌不算手牌，其他角色看不到、拿不到，也不计入手牌上限 */
export declare function realHand(p: Player): Card[];
export declare function legalTargets(s: GameState, pid: number, c: Card | null): number[];
/** 戴笠【暗流】令暗杀可额外指定一人，每人仍独立校验距离。 */
export declare function maxTargets(s: GameState, pid: number, c: Card): number;
/** 预览与实际群攻共用，保留友伤、戏骨与附敌的合法性。 */
export declare function aoeTargets(s: GameState, pid: number, kind: 'nanman' | 'wanjian'): number[];
/** 戴笠【军统】：真实弃牌成本，取得并使用牌堆中的实体暗杀。 */
export declare function juntongUsability(s: GameState, pid: number): Usability;
export declare function cardUsability(s: GameState, pid: number, c: Card): Usability;
/** 军统选择成本期间，以暗杀预览其目标合法性，不改变实体成本牌。 */
/** 只扩大正常使用牌源；手牌成本、手牌数、拆顺等仍使用 realHand/ownedCard。 */
export declare function playableCards(s: GameState, pid: number): Card[];
export declare function playableCard(s: GameState, pid: number, id: string): Card | undefined;
export declare function cardSource(s: GameState, pid: number, id: string): 'hand' | 'building' | undefined;
export declare function selectedCard(s: GameState): Card | null;
/** 本人“出牌”按钮状态 */
export declare function playButtonState(s: GameState): Usability;
/** 濒死时还需要几个【桃】 */
export declare function taoNeeded(s: GameState): number;
/** 当前被询问是否救人的角色 */
export declare function dyingAsker(s: GameState): number | null;
/** 界面预估：放弃响应时将受到的伤害；uncertain 表示之后还有判定等不确定步骤（如王亚樵受袭） */
export declare function predictDamage(s: GameState, target: number, source: number, base: number, bySha: boolean): {
    amount: number;
    uncertain: boolean;
};
export declare function gainArmor(s: GameState, source: number, target: number, amount: number): GameState;
export type PickArea = 'hand' | 'weapon' | 'armor' | 'plus' | 'minus';
/** 对手手牌只提供匿名位置；选择自己的牌时可看牌面，遵循墨水规则。 */
export declare function takeView(s: GameState): {
    id: number;
    revision: number;
    source: number;
    target: number;
    mode: "chai" | "shun";
    context: ("weian" | "yanli" | "ansha" | KatsuragiSkill) | undefined;
    name: string;
    charId: string;
    portrait: string;
    label: string;
    slots: number[];
    ownHand: {
        [k: string]: Card | null;
    } | null;
    equipment: {
        area: "weapon" | "armor" | "plus" | "minus";
        card: Card | null;
    }[];
} | null;
export type TakeView = NonNullable<ReturnType<typeof takeView>>;
export declare function interruptedTurnStage(s: Pick<GameState, 'pending' | 'effectQueue'>): GameState['publicTurnStage'];
export declare function katsuragiTargets(s: GameState, option: KatsuragiOption | null): number[];
export declare function katsuragiChoices(s: GameState, source: number, skill: KatsuragiSkill, trigger?: KatsuragiOption, mode?: KatsuragiMode): KatsuragiOption[];
export declare function buildingThreshold(s: GameState): number;
/** 保留旧调用方的说明接口，出牌阶段开始时自动供楼，不再允许主动发动。 */
export declare function choujianUsability(s: GameState, pid: number): Usability;
/** 本轮受筹建影响、尚可经供楼恢复的减益；旧轮欠额不进入本桶。 */
export declare function choujianRecoverableDebt(s: GameState, pid: number): number;
/** 仅恢复本全局轮的筹建减益，保留旧轮欠额和独立的永久奖励。 */
export declare function clearCurrentChoujianDebt(s: GameState, pid: number): GameState;
export declare function wanzunUsability(s: GameState, pid: number): Usability;
/** 挽尊可选的角色：体力值大于宋美龄且有牌，按座次 */
export declare function wanzunCandidates(s: GameState, pid: number): number[];
type DeckTransfer = {
    playerId: number;
    cardId: string;
};
/** 统一的显式置入入口；洗牌仍由 draw / judge 处理，不触发慈幼。 */
export declare function putCardsIntoDeck(s: GameState, entries: DeckTransfer[], end?: 'top' | 'bottom'): GameState;
export declare function ciyouRecipients(s: GameState, source: number): number[];
/** 冲淹要弃的手牌数：无盟弃一半（向上取整），有盟弃一半（向下取整） */
export declare function floodDropCount(p: Player): number;
/** 可发动的危安等级；0 表示不能发动 */
export declare function weianLevel(s: GameState, pid: number, source: number): 0 | 1 | 2;
export declare function huidiUsability(s: GameState, pid: number): Usability;
/** 无视距离及人数限制，保留牌的作用条件。响应打出不经过此入口。 */
export declare function skillTargetOptions(s: GameState): number[];
/** 当前程序没有存档恢复入口；旧测试/试演快照只补新增默认值，不覆写已有集合。 */
export declare function normalizeRoleState(s: GameState): GameState;
export declare function reducer(s: GameState, a: Action): GameState;
/** 本回合还在【归路】转化期：X在回合开始固定，出牌阶段前X张牌视为决斗 */
export declare function guiluActive(s: GameState, pid: number): boolean;
/** 此牌对该角色是否“看不清”：伸治能看清墨水牌 */
export declare function inkHidden(s: GameState, pid: number, c: Card): boolean;
export declare function inkRevealInfo(s: GameState, pid: number, cardOrId: Card | string): InkReveal | undefined;
export declare function inkRevealed(s: GameState, pid: number, cardOrId: Card | string): boolean;
/** 当前公开窗口允许的普通类型声明，不按隐藏的真实牌名筛选。 */
export declare function ordinaryInkOptions(s: GameState, pid: number, c: Card): InkDeclaredType[];
/** 雪王专用：指定具体基本/锦囊牌名，普通三类声明不使用此列表。 */
export declare function inkDeclareOptions(s: GameState, pid: number, c: Card): {
    kind: CardKind;
    xuewang: boolean;
}[];
/** 雪王：淳平手里有看不清的墨水牌，且本局还没把墨水牌当作过这个牌名（只限基本牌与锦囊牌） */
export declare function xuewangReady(s: GameState, pid: number, kind: CardKind): boolean;
export declare function jinfuUsability(s: GameState, pid: number): Usability;
export declare function xiongboUsability(s: GameState, pid: number): Usability;
export declare function huomoUsability(s: GameState, pid: number): Usability;
/** 活墨：目标手牌中伸治此刻能使用的墨水牌（不限距离与次数） */
export declare function huomoTakeable(s: GameState, source: number, target: number): Card[];
/** 起笔可选的牌：目标的手牌 + 牌堆顶 x 张（x 为伸治的体力值） */
export declare function huomoPool(s: GameState, source: number, target: number): Card[];
/** 结算对应的锦囊牌；非锦囊（或危安弃牌）返回 null */
export declare function trickOf(pd: Pending): CardKind | null;
/** pid 此刻能用的一张无懈（附敌限制锦囊时不能对张啸林的锦囊或以其为目标的锦囊使用） */
export declare function wuxieCard(s: GameState, pid: number, w: WuxieWindow): Card | undefined;
/** 模拟与自动托管：按电脑规则决定本人的无懈询问 */
export declare function aiWuxieChoice(s: GameState): boolean;
/** 本回合的唯一标识：任何角色的一个回合 */
export declare function turnKey(s: GameState): string;
/** 成功使用过虚拟牌后，该大类的实体/虚拟牌本回合均免次数；活墨原能力保持。 */
export declare function hengmeiUnlimited(s: GameState, pid: number, c: Card): boolean;
export declare function duBangzhuUsability(s: GameState, pid: number): Usability;
export declare function duJiuhuCard(s: GameState, pid: number, c: Card): boolean;
export declare function bangzhuUsability(s: GameState, pid: number): Usability;
/** 帮主自动覆盖通常群攻的全部合法目标。 */
export declare function bangzhuTargets(s: GameState, pid: number): number[];
export declare function huangBangzhuUsability(s: GameState, pid: number): Usability;
/** 仅用已知信息检查双选素材，隐藏牌需先声明，真实同名校验留到提交后。 */
export declare function huangPairSelectable(s: GameState, pid: number, ids: string[], declared?: CardKind): boolean;
export declare function shuluTargets(s: GameState, pid: number): number[];
export declare function fudiTargets(s: GameState, pid: number): number[];
export declare function zhijianUsability(s: GameState, pid: number): Usability;
export declare function zhijianTargets(s: GameState, pid: number): number[];
/** 可被移去两张“奸”的角色 */
export declare function chujianFroms(s: GameState): number[];
/** 移去 from 的两张“奸”后，仍有“奸”的其他角色（无距离限制） */
export declare function chujianTargets(s: GameState, pid: number, from: number): number[];
export declare function chujianUsability(s: GameState, pid: number): Usability;
export declare function equipList(p: Player): Card[];
export declare function aiDecide(s: GameState): Action | null;
export declare function rollIdentity(seed: number, mode?: 'identity5' | 'identity8'): {
    roles: Role[];
    rng: number;
};
/** 从角色池中随机取 k 个候选（排除已选） */
export declare function candidates(pool: string[], exclude: string[], k: number, seed: number): string[];
export declare function packageActions(s:GameState,pid:number):{id:string;name:string;text:string}[];
