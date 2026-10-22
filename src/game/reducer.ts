import { buildDeck, CARD_DEFS, isRed, nextRng, shuffle } from './cards';
import { CHARACTERS, DEMO_CHARS, displayOf, formOf, startingHealth } from './characters';
import { ROLES, SEATS_BY_COUNT } from './roles';
import { allied, isTeamMode, MODES, MODE_BALANCE, teamAt, TEAM_NAMES } from './modes';
import type { Card, CardKind, CardMove, GameConfig, GameState, LogEntry, Pending, Player, Role, SkillPrompt, TakeRequest } from './types';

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

export const HUMAN = 0;
const START_HAND = 4;
const DRAW_PER_TURN = 2;

export function nameOf(s: GameState, pid: number) {
  const p = s.players[pid];
  const form = formOf(p);
  if (form) return displayOf(p.charId, form).name;
  return CHARACTERS.find((c) => c.id === p.charId)!.name;
}

function roleName(r: Role | null) {
  return r ? ROLES[r].name : '';
}

function cardLabel(c: Card) {
  return `【${CARD_DEFS[c.kind].name}】`;
}

function pushLog(s: GameState, text: string, tone: LogEntry['tone'] = 'normal'): GameState {
  const entry: LogEntry = { id: s.logSeq, round: s.round, text, tone };
  return { ...s, log: [...s.log, entry].slice(-160), logSeq: s.logSeq + 1 };
}

function updatePlayer(s: GameState, pid: number, fn: (p: Player) => Player): GameState {
  return { ...s, players: s.players.map((p) => (p.id === pid ? fn(p) : p)) };
}

function recordMove(s: GameState, event: Omit<CardMove, 'id'>): GameState {
  const id = (s.cardMoveSeq ?? 0) + 1;
  return { ...s, cardMoveSeq: id, cardMoves: [...(s.cardMoves ?? []), { ...event, id }].slice(-128) };
}

function draw(s: GameState, pid: number, n: number): GameState {
  let deck = s.deck;
  let discard = s.discard;
  let rng = s.rng;
  const got: Card[] = [];
  for (let i = 0; i < n; i++) {
    if (deck.length === 0) {
      const r = shuffle(discard, rng);
      deck = r.out;
      rng = r.seed;
      discard = [];
    }
    const c = deck[0];
    if (!c) break;
    got.push(c);
    deck = deck.slice(1);
  }
  const next = { ...s, deck, discard, rng, lastDraw: got.length ? { pid, count: got.length, key: s.seq } : s.lastDraw, seq: s.seq + 1 };
  let out = updatePlayer(next, pid, (p) => ({ ...p, hand: [...p.hand, ...got] }));
  for (const card of got) out = recordMove(out, { reason: 'draw', from: { area: 'deck' }, to: { pid, area: 'hand' }, card });
  return out;
}

/* ---------- 开局 ---------- */

export const DEMO6_CONFIG: GameConfig = { mode: 'demo6', seed: 19310918, chars: DEMO_CHARS };
export const JIANG_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 20261018, chars: ['jiang', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 蓝萍技能试演：六人局，本人为蓝萍；地址栏 ?mode=lanping */
export const LANPING_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1938, chars: ['lanping', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 王亚樵技能试演：六人局，本人为王亚樵；地址栏 ?mode=wangyq */
export const WANGYQ_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1932, chars: ['wangyq', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 汪精卫技能试演 */
export const WANGJW_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1910, chars: ['wangjw', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 新手教学：本人杜月笙为司令先行动；下家黄金荣为叛徒，手里有杀，会在第二回合对你出杀 */
export const TUTORIAL_CONFIG: GameConfig = { mode: 'identity5', seed: 1930, chars: ['du', 'huang', 'zhang', 'hudie', 'ruan'], roles: ['commander', 'rebel', 'staff', 'agent', 'rebel'], tutorial: true };
/** 伊格伸治技能试演 */
export const SHINJI_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1145, chars: ['shinji', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 鲁迅、张啸林技能试演 */
export const LUXUN_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1936, chars: ['luxun', 'du', 'huang', 'zhangxl', 'ruan', 'zhou'], skillDemo: true };
export const ZHANGXL_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1940, chars: ['zhangxl', 'du', 'huang', 'luxun', 'ruan', 'zhou'], skillDemo: true };
/** 戴笠技能试演：六人局，无身份与距离，军争牌堆 */
export const DAILI_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 1946, chars: ['daili', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true };
/** 正常起手与属性；仅固定角色、牌堆种类和随机种子，便于演示技能。 */
export const SONG_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 20261019, chars: ['songml', 'jiang', 'daili', 'huang', 'ruan', 'zhou'], skillDemo: true };
export const SONG_OTHER_CONFIG: GameConfig = { ...SONG_DEMO_CONFIG, chars: ['du', 'songml', 'daili', 'huang', 'ruan', 'zhou'] };
export const JIANG_ALLY_CONFIG: GameConfig = { mode: 'identity5', seed: 20261018, chars: ['du', 'jiang', 'huang', 'zhang', 'ruan'], roles: ['staff', 'commander', 'rebel', 'rebel', 'agent'], skillDemo: true };

export function createGame(config: GameConfig = DEMO6_CONFIG): GameState {
  const n = config.chars.length;
  if (isTeamMode(config.mode) && (n !== MODES[config.mode].count || new Set(config.chars).size !== n || (config.humanSeat ?? 1) < 1 || (config.humanSeat ?? 1) > n)) throw new Error('模式人数、人物或逻辑座次不合法');
  const seats = SEATS_BY_COUNT[n];
  const deck0 = buildDeck(config.mode !== 'demo6' || config.skillDemo ? 'junzheng' : 'basic');
  const fixedHuman: Card[] = [];
  if (config.mode === 'demo6') {
    // 演示固定起手：本人起手含杀、闪、桃，便于展示合法与禁用状态
    for (const k of (config.skillDemo ? ['sha', 'wuzhong', 'shan', 'tao'] : ['sha', 'sha', 'shan', 'tao']) as Card['kind'][]) {
      fixedHuman.push(deck0.find((d) => d.kind === k && !fixedHuman.includes(d))!);
    }
  }
  const sh = shuffle(
    deck0.filter((c) => !fixedHuman.includes(c)),
    config.seed,
  );
  let deck = sh.out;
  const players: Player[] = config.chars.map((charId, i) => {
    const logicalSeat = isTeamMode(config.mode) ? ((config.humanSeat ?? 1) - 1 + i) % n + 1 : i + 1;
    const team = teamAt(config.mode, logicalSeat);
    const startHand = isTeamMode(config.mode) ? config.mode === 'team4' && logicalSeat === 4 ? MODE_BALANCE.team4.fourthHand : MODE_BALANCE[config.mode].baseHand : START_HAND;
    let hand: Card[];
    if (i === HUMAN && fixedHuman.length) hand = fixedHuman;
    else {
      hand = deck.slice(0, startHand);
      deck = deck.slice(startHand);
    }
    const role = config.mode === 'identity5' ? config.roles?.[i] ?? null : null;
    // 身份场五人局：司令体力上限 +1
    const base = startingHealth(charId,false,config.mode==='demo6'?'identity5':config.mode);
    const bonus = role === 'commander' ? 1 : team === 'landlord' ? MODE_BALANCE.landlord3.healthBonus : 0;
    const hp = base.hp + bonus, maxHp = base.maxHp + bonus;
    return { id: i, charId, hp, maxHp, hand, alive: true, seat: seats[i], isHuman: i === HUMAN, equips: {}, drunk: 0, jiuUsed: false, role, roleOpen: role === 'commander', meng: false, chongyan: false, yuhuo: false, huidiUsed: false, anliuUsed: false, wanzunUsed: false, turns: 0, lp: charId === 'lanping' ? { awakened: false, weian: 1, weianLost: false, xigu: true, luanquan: false } : undefined, wjw: charId === 'wangjw' ? { lost: 0, converted: 0, dealt: 0, prepDone: false, hitStreak: 0, missStreak: 0, mission: 'pending', kaigeUsed: false } : undefined };
  });
  // 新手教学：固定起手，保证依次出现选牌、出杀、弃牌与响应
  if (config.tutorial) {
    const takeKinds = (kinds: Card['kind'][]) => kinds.map((k) => {
      const i = deck.findIndex((c) => c.kind === k);
      const c = deck[i];
      deck = [...deck.slice(0, i), ...deck.slice(i + 1)];
      return c;
    });
    const back = players.flatMap((p) => p.hand);
    deck = [...deck, ...back];
    players[0].hand = takeKinds(['sha', 'shan', 'tao', 'sha', 'jiu', 'shan', 'sha']);
    players[1].hand = takeKinds(['sha', 'sha', 'tao', 'jiu']);
    for (const p of players.slice(2)) p.hand = takeKinds(['shan', 'tao', 'jiu', 'shan']);
    // 摸牌阶段摸到的两张也固定为普通牌，避免第一次出牌就被复杂锦囊打断
    deck = [...takeKinds(['tao', 'shan']), ...deck];
  }
  // 调试用：地址栏 ?lpturns=N 预设蓝萍已度过的回合数，便于直接检查逢共觉醒
  const lpTurns = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('lpturns')) || 0 : 0;
  if (lpTurns > 0) for (const p of players) if (p.lp) p.turns = lpTurns;
  // 调试用：地址栏 ?handdemo=N 给本人额外发 N 张手牌，检查多张手牌的展开
  const handDemo = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('handdemo')) || 0 : 0;
  if (handDemo > 0) { players[HUMAN].hand = [...players[HUMAN].hand, ...deck.slice(0, handDemo)]; deck = deck.slice(handDemo); }
  // 调试用：地址栏 ?inkdemo=1 把本人前两张手牌变成墨水牌，检查看不清的牌面
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('inkdemo')) players[HUMAN].hand = players[HUMAN].hand.map((c, i) => (i < 2 ? { ...c, ink: true } : c));
  // 调试用：地址栏 ?equipdemo=1 开局给每人随机装满装备，便于检查装备区排版
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('equipdemo')) {
    for (const p of players) {
      for (const slot of ['weapon', 'armor', 'plus', 'minus'] as const) {
        const i = deck.findIndex((c) => CARD_DEFS[c.kind].equip?.slot === slot);
        if (i >= 0 && (p.id + slot.length) % 3 !== 0) { p.equips[slot] = deck[i]; deck = [...deck.slice(0, i), ...deck.slice(i + 1)]; }
      }
    }
  }
  if (isTeamMode(config.mode)) players.forEach((p,i) => {
    p.logicalSeat = ((config.humanSeat ?? 1) - 1 + i) % n + 1;
    p.team = teamAt(config.mode,p.logicalSeat);
    p.normalDraws = 0;
  });
  const first = config.mode === 'identity5' ? players.findIndex((p) => p.role === 'commander') : isTeamMode(config.mode) ? players.findIndex(p=>p.logicalSeat===1) : HUMAN;
  let s: GameState = {
    mode: config.mode,
    players,
    deck,
    discard: [],
    turn: first,
    firstTurn: first,
    roundQueue: isTeamMode(config.mode) ? [...players].sort((a,b)=>a.logicalSeat!-b.logicalSeat!).map(p=>p.id) : undefined,
    round: 1,
    phase: 'play',
    pending: null,
    effectQueue: [],
    skillPrompt: null,
    huidi: null,
    rescueReturn: null,
    dying: null,
    ask: null,
    shaUsed: false,
    table: [],
    seq: 0,
    selectedCardId: null,
    selectedTargets: [],
    discardSel: [],
    log: [],
    logSeq: 0,
    hurt: null,
    lastDraw: null,
    aim: null,
    discardFx: null,
    takeRequest: null,
    takeSeq: 0,
    cardMoves: [],
    cardMoveSeq: 0,
    anliuMode: false,
    rng: sh.seed,
    result: null,
  };
  if (config.mode === 'identity5') {
    const me = players[HUMAN];
    s = pushLog(s, `身份场开局：司令 ${nameOf(s, first)}（体力 ${players[first].hp}/${players[first].maxHp}）。你的身份是【${roleName(me.role)}】。`, 'system');
    if (config.skillDemo) s = pushLog(s, '盟友技能试演：你为参谋，蒋介石为司令；技能和身份规则均使用正式对局结算。', 'system');
  } else if (isTeamMode(config.mode)) {
    s = pushLog(s, `${MODES[config.mode].name}开局：${MODES[config.mode].order} 你为${players[0].logicalSeat}号${TEAM_NAMES[players[0].team!]}。`, 'system');
  } else {
    s = pushLog(s, config.skillDemo ? `${nameOf(s, HUMAN)}技能试演：六人，无身份与距离；属性与技能规则使用正式对局结算。` : '演示对局开始：六人均为 4/4 白板，无角色技能。', 'system');
  }
  for (const p of players) if (p.charId === 'songml') {
    const before = s.players[p.id].hand.length;
    s = draw(s, p.id, 2);
    s = pushLog(s, `${nameOf(s, p.id)} 发动【丽质】，游戏开始时额外摸 ${s.players[p.id].hand.length - before} 张牌，手牌上限始终+2。`, 'system');
  }
  return beginTurn(s);
}

/* ---------- 距离与攻击范围 ---------- */

/** 两名角色之间的距离：沿座位两个方向数存活角色，取较小者 */
export function distance(s: GameState, a: number, b: number): number {
  if (a === b) return 0;
  const n = s.players.length;
  const walk = (dir: 1 | -1) => {
    let d = 0;
    for (let i = a; i !== b; ) {
      i = (i + dir + n) % n;
      if (s.players[i].alive) d++;
    }
    return d;
  };
  // 座驾修正：进攻座驾 −1，对方防御座驾 +1，最小为 1
  const base = Math.min(walk(1), walk(-1));
  return Math.max(1, base - (s.players[a].equips.minus ? 1 : 0) + (s.players[b].equips.plus ? 1 : 0));
}

/** 攻击范围：武器射程，无武器为 1 */
export function attackRange(s: GameState, pid: number): number {
  const w = s.players[pid].equips.weapon;
  return w ? CARD_DEFS[w.kind].equip?.range ?? 1 : 1;
}

function hasWeapon(s: GameState, pid: number, kind: Card['kind']) {
  return s.players[pid].equips.weapon?.kind === kind;
}

function usesDistance(s: GameState) {
  return s.mode !== 'demo6';
}

/* ---------- 合法性判断（界面与 AI 共用） ---------- */

export type Usability = { ok: true } | { ok: false; reason: string };

export function shaLimit(s: GameState, pid = s.turn): number {
  const p=s.players[pid];
  return 1 + (p.lp?.luanquan ? 1 : 0) + (s.mode==='landlord3' && p.team==='landlord' ? MODE_BALANCE.landlord3.shaBonus : 0);
}

/** 弃牌阶段需要弃置的张数 */
export function handLimit(s: GameState, pid = s.turn): number {
  const p = s.players[pid];
  return Math.max(0, Math.max(0, p.hp) + (p.charId === 'songml' ? 2 : 0) + (p.equips.armor?.kind === 'shinjibag' ? 2 : 0) - (p.yuhuo ? 1 : 0));
}

export function discardNeed(s: GameState, pid = s.turn): number {
  const p = s.players[pid];
  if (p.lp?.luanquan) return 0;
  // 伊格伸治【达奋】：墨水牌不占用手牌上限
  const counted = p.charId === 'shinji' ? realHand(p).filter((c) => !c.ink) : realHand(p);
  return p.alive ? Math.max(0, counted.length - handLimit(s, pid)) : 0;
}

/** 区域内的牌数：手牌 + 装备 */
export function cardCount(p: Player): number {
  return realHand(p).length + equipList(p).length;
}

/** 实体手牌：鲁迅的虚拟牌不算手牌，其他角色看不到、拿不到，也不计入手牌上限 */
export function realHand(p: Player): Card[] {
  return p.hand.some((c) => c.virtual) ? p.hand.filter((c) => !c.virtual) : p.hand;
}

export function legalTargets(s: GameState, pid: number, c: Card | null): number[] {
  if (!c || !CARD_DEFS[c.kind].needsTarget) return [];
  return s.players
    .filter((p) => {
      if (!p.alive || p.id === pid) return false;
      if (fudiBlocked(s, pid, p.id, c.kind)) return false;
      const hm = hengmei(s, pid, c);
      switch (c.kind) {
        case 'sha':
          return hm || !usesDistance(s) || distance(s, pid, p.id) <= attackRange(s, pid);
        case 'chai':
          return cardCount(p) > 0;
        case 'shun':
          return cardCount(p) > 0 && (hm || !usesDistance(s) || distance(s, pid, p.id) <= 1);
        case 'ansha':
          // 暗杀：距离 1 以内且体力值不小于你（演示局也按座次计算距离）。戴笠两项都不受限；王亚樵没有体力限制
          if (s.players[pid].charId === 'daili') return true;
          // 汪精卫【归路】转化的暗杀：没有距离与体力限制
          if (c.converted && s.players[pid].charId === 'wangjw') return true;
          return (hm || distance(s, pid, p.id) <= 1) && (s.players[pid].charId === 'wangyq' || p.hp >= s.players[pid].hp);
        default:
          return true;
      }
    })
    .map((p) => p.id);
}

/** 一张牌最多可指定的目标数：戴笠的【暗杀】可额外选择一个目标 */
export function maxTargets(s: GameState, pid: number, c: Card): number {
  return c.kind === 'ansha' && s.players[pid].charId === 'daili' ? 2 : 1;
}

/** 预览与实际群攻共用，保留友伤、戏骨与附敌的合法性。 */
export function aoeTargets(s:GameState,pid:number,kind:'nanman'|'wanjian'):number[] {
  const n=s.players.length;
  return Array.from({length:n-1},(_,i)=>(pid+1+i)%n).filter(i=>s.players[i].alive&&!s.players[i].lp?.xigu&&!fudiBlocked(s,pid,i,kind));
}

/** 戴笠【暗流】能否发动 */
export function anliuUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'daili') return { ok: false, reason: '没有此技能' };
  if (p.anliuUsed) return { ok: false, reason: '本回合已发动过【暗流】' };
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '只能在出牌阶段发动' };
  if (!p.hand.length) return { ok: false, reason: '没有手牌' };
  if (!legalTargets(s, pid, ANSHA_PROBE).length) return { ok: false, reason: '没有可指定的角色' };
  return { ok: true };
}

const ANSHA_PROBE: Card = { id: '__ansha', kind: 'ansha', suit: 'spade', rank: 1 };

export function cardUsability(s: GameState, pid: number, c: Card): Usability {
  const p = s.players[pid];
  // 暗流开启时任意手牌都可当【暗杀】使用
  if (pid === HUMAN && s.anliuMode && s.phase === 'play' && s.turn === pid && c.id !== ANSHA_PROBE.id && c.kind !== 'ansha') return anliuUsability(s, pid);
  if (s.phase === 'discard' && pid === HUMAN) return c.ink && p.charId === 'shinji' ? { ok: false, reason: '【达奋】墨水牌不占手牌上限，无需弃置' } : { ok: true };
  // 看不清的墨水牌：任何时机都可以尝试使用或打出（揭示后再判断）
  if (inkHidden(s, pid, c) && (s.phase === 'respond' || (s.phase === 'play' && s.turn === pid))) return { ok: true };
  if (s.phase === 'respond' && pid === HUMAN) {
    const need = s.ask?.need ?? 'shan';
    if (c.kind !== need) return { ok: false, reason: `此时需要打出【${CARD_DEFS[need].name}】` };
    const against = respondAgainst(s);
    if (against !== null && fudiBlocked(s, pid, against, c.kind)) return { ok: false, reason: `【附敌】：不能用${CARD_DEFS[c.kind].type}响应${nameOf(s, against)}` };
    return { ok: true };
  }
  if (s.phase === 'dying') {
    if (c.kind === 'tao') return { ok: true };
    if (c.kind === 'jiu' && s.dying?.victim === pid) return { ok: true };
    return { ok: false, reason: '濒死求援时只能使用【桃】（自救也可用【酒】）' };
  }
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '不是你的出牌阶段' };
  switch (c.kind) {
    case 'sha':
      if (s.shaUsed && !hasWeapon(s, pid, 'tommy') && !hengmei(s, pid, c) && (s.shaTimes ?? 1) >= shaLimit(s,pid)) return { ok: false, reason: `本回合【杀】次数已用尽（上限 ${shaLimit(s,pid)}）` };
      if (legalTargets(s, pid, c).length === 0) return { ok: false, reason: '攻击范围内没有可指定的角色' };
      return { ok: true };
    case 'shan':
      return { ok: false, reason: '【闪】只能在成为【杀】的目标时打出' };
    case 'tao':
      return p.hp < p.maxHp ? { ok: true } : { ok: false, reason: '体力已满，不能使用【桃】' };
    case 'jiu':
      return p.jiuUsed && !hengmei(s, pid, c) ? { ok: false, reason: '本回合已使用过【酒】' } : { ok: true };
    case 'wuzhong':
    case 'nanman':
    case 'wanjian':
      return { ok: true };
    case 'juedou':
    case 'chai':
    case 'shun':
    case 'ansha':
      return legalTargets(s, pid, c).length ? { ok: true } : { ok: false, reason: c.kind === 'shun' ? '距离 1 以内没有区域内有牌的角色' : c.kind === 'ansha' ? '距离 1 以内没有体力值不小于你的角色' : '没有可指定的角色' };
    default:
      // 装备牌：出牌阶段随时装备
      return { ok: true };
  }
}

/** 本人选中的牌；暗流开启时视为【暗杀】（保留原牌 id） */
export function selectedCard(s: GameState): Card | null {
  if (!s.selectedCardId) return null;
  const c = s.players[HUMAN].hand.find((x) => x.id === s.selectedCardId) ?? null;
  if (c && guiluActive(s, HUMAN)) return { ...c, kind: s.guiluAs ?? 'ansha', converted: true };
  return c && s.anliuMode && s.phase === 'play' ? { ...c, kind: 'ansha' } : c;
}

/** 本人“出牌”按钮状态 */
export function playButtonState(s: GameState): Usability {
  if (s.phase !== 'play' || s.turn !== HUMAN) return { ok: false, reason: '等待其他角色行动' };
  const c = selectedCard(s);
  if (!c) return { ok: false, reason: '请先选择一张手牌' };
  if (inkHidden(s, HUMAN, c)) return { ok: false, reason: '墨水牌看不清：请点“揭示使用”' };
  const u = cardUsability(s, HUMAN, c);
  if (!u.ok) return u;
  if (s.anliuMode) {
    const u2 = anliuUsability(s, HUMAN);
    if (!u2.ok) return u2;
  }
  if (CARD_DEFS[c.kind].needsTarget && s.selectedTargets.length === 0) return { ok: false, reason: '请选择一名目标角色' };
  return { ok: true };
}

/** 濒死时还需要几个【桃】 */
export function taoNeeded(s: GameState): number {
  if (!s.dying) return 0;
  return Math.max(0, 1 - s.players[s.dying.victim].hp);
}

/** 当前被询问是否救人的角色 */
export function dyingAsker(s: GameState): number | null {
  return s.phase === 'dying' && s.dying ? s.dying.queue[0] ?? null : null;
}

/* ---------- 结算 ---------- */

function playCard(s: GameState, pid: number, cardId: string, pending: Pending, note: string): GameState {
  const p = s.players[pid];
  const card = p.hand.find((c) => c.id === cardId);
  if (!card) return s;
  let next = updatePlayer(s, pid, (pl) => ({ ...pl, hand: pl.hand.filter((c) => c.id !== cardId) }));
  if (note !== '响应') next = huobi(next, pid, card);
  next = {
    ...next,
    table: [...next.table, { card, from: pid, seq: next.seq, note }],
    seq: next.seq + 1,
    phase: 'resolving',
    pending,
    selectedCardId: null,
    selectedTargets: [],
  };
  return next;
}

/** 身份场胜负判定 */
function checkResult(s: GameState): GameState['result'] {
  const alive = s.players.filter((p) => p.alive);
  if (isTeamMode(s.mode)) {
    if (!alive.length) return { winners:[], title:'平局', detail:'双方均无存活角色。' };
    const teams = new Set(alive.map(p=>p.team));
    if (teams.size === 1) {
      const team = alive[0].team!;
      return { winners:s.players.filter(p=>p.team===team).map(p=>p.id), title:`${TEAM_NAMES[team]}获胜`, detail:'敌方已全部阵亡，队伍全体成员共享胜利。' };
    }
    return null;
  }
  if (s.mode === 'demo6') {
    if (!s.players[HUMAN].alive) return { winners: alive.map((p) => p.id), title: '你已阵亡', detail: '演示对局结束。' };
    if (alive.length === 1) return { winners: [alive[0].id], title: `${nameOf(s, alive[0].id)} 存活到最后`, detail: '演示对局结束。' };
    return null;
  }
  const commander = s.players.find((p) => p.role === 'commander')!;
  const of = (r: Role) => s.players.filter((p) => p.role === r);
  if (!commander.alive) {
    if (alive.length === 1 && alive[0].role === 'agent') {
      return { winners: [alive[0].id], title: '特务获胜', detail: '特务清除了所有对手，最后击败了司令。' };
    }
    return { winners: of('rebel').map((p) => p.id), title: '叛徒获胜', detail: '司令阵亡，叛徒阵营获胜。' };
  }
  if (alive.every((p) => p.role === 'commander' || p.role === 'staff')) {
    return { winners: [...of('commander'), ...of('staff')].map((p) => p.id), title: '司令获胜', detail: '叛徒与特务已全部肃清，司令与参谋获胜。' };
  }
  return null;
}

function kill(s: GameState, victim: number, source: number): GameState {
  if (!s.players[victim].alive) return s;
  const dead = s.players[victim];
  let next = updatePlayer(s, victim, (p) => ({ ...p, alive: false, hand: [], equips: {}, jian: [], hp: 0, roleOpen: true }));
  next = { ...next, discard: [...next.discard, ...dead.hand, ...equipList(dead), ...(dead.jian ?? [])], dying: null };
  const roleText = dead.role ? `，身份是【${roleName(dead.role)}】` : '';
  next = pushLog(next, `${nameOf(next, victim)} 阵亡${roleText}。`, 'hurt');
  const killer = next.players[source];
  // 奖惩：击杀叛徒摸三张；司令误杀参谋弃光手牌
  if (next.mode === 'identity5' && killer.alive && source !== victim) {
    if (dead.role === 'rebel') {
      next = draw(next, source, 3);
      next = pushLog(next, `${nameOf(next, source)} 击杀叛徒，摸三张牌。`, 'system');
    } else if (dead.role === 'staff' && killer.role === 'commander') {
      const lost = next.players[source].hand;
      next = updatePlayer(next, source, (p) => ({ ...p, hand: [] }));
      next = { ...next, discard: [...next.discard, ...lost] };
      next = pushLog(next, `司令 ${nameOf(next, source)} 误杀参谋，弃置全部 ${lost.length} 张手牌。`, 'system');
    }
  }
  const result = checkResult(next);
  if (result) {
    next = {
      ...next,
      phase: 'over',
      result,
      pending: null,
      effectQueue: [], skillPrompt: null, ask: null, dying: null,
      players: next.players.map((p) => ({ ...p, roleOpen: true })),
    };
    next = pushLog(next, `对局结束：${result.title}。`, 'system');
    return next;
  }
  if (isTeamMode(next.mode)) {
    const teammate = next.players.find(p=>p.alive && p.team===dead.team);
    if (teammate) {
      next = draw(next,teammate.id,MODE_BALANCE[next.mode].deathDraw);
      next = pushLog(next, `${nameOf(next,teammate.id)} 因队友阵亡获得模式补偿，摸一张牌。`, 'system');
    }
  }
  return { ...next, phase: 'play' };
}

/** 濒死询问：电脑自动决定，轮到本人时停下等待 */
function processDying(s: GameState): GameState {
  if (s.phase === 'skill' || s.phase === 'resolving') return s;
  let next = s;
  while (next.dying) {
    const d = next.dying;
    const victim = next.players[d.victim];
    if (victim.hp >= 1) {
      next = pushLog({ ...next, dying: null, phase: 'play' }, `${nameOf(next, d.victim)} 脱离濒死，体力 ${victim.hp}/${victim.maxHp}。`, 'heal');
      return resume(next);
    }
    const asker = d.queue[0];
    if (asker === undefined) {
      const k = kill(next, d.victim, d.source);
      return k.phase === 'over' ? k : resume(k);
    }
    const ap = next.players[asker];
    if (!ap.alive) {
      next = { ...next, dying: { ...d, queue: d.queue.slice(1) } };
      continue;
    }
    // 本人有【桃】时停下询问；没有【桃】则直接跳过
    if (ap.isHuman && ap.hand.some((c) => inkHidden(next, asker, c) || c.kind === 'tao' || (c.kind === 'jiu' && asker === d.victim))) return { ...next, phase: 'dying', selectedCardId: null, selectedTargets: [] };
    if (ap.isHuman) {
      next = { ...next, dying: { ...d, queue: d.queue.slice(1) } };
      continue;
    }
    const kn = knownHand(next, asker);
    const tao = kn.find((c) => c.kind === 'tao') ?? (asker === d.victim ? kn.find((c) => c.kind === 'jiu') : undefined);
    if (tao && aiWantsSave(next, asker, d.victim)) {
      next = useTaoOnDying(next, asker, tao.id);
      if (next.phase === 'skill' || next.phase === 'resolving') return next;
    } else {
      next = { ...next, dying: { ...d, queue: d.queue.slice(1) } };
    }
  }
  return next;
}

function useTaoOnDying(s: GameState, saver: number, cardId: string): GameState {
  const d = s.dying!;
  const card = s.players[saver].hand.find((c) => c.id === cardId)!;
  if (s.players[saver].charId === 'jiang' && s.players.some(p => p.alive && p.meng)) {
    const base = respondCard(s, saver, cardId, '濒死救援');
    return startAllyTargets({ ...base, effectQueue: [], rescueReturn: { pending: s.pending, effectQueue: s.effectQueue } }, saver, card, [d.victim], { type: 'rescue', source: saver, target: d.victim });
  }
  let next = updatePlayer(s, saver, (p) => ({ ...p, hand: p.hand.filter((c) => c.id !== cardId) }));
  next = huobi(next, saver, card);
  next = updatePlayer(next, d.victim, (p) => ({ ...p, hp: p.hp + 1 }));
  next = { ...next, discard: [...next.discard, card], hurt: null };
  const label = cardLabel(card);
  const text = saver === d.victim ? `${nameOf(next, saver)} 使用${label}自救，回复 1 点体力。` : `${nameOf(next, saver)} 对 ${nameOf(next, d.victim)} 使用${label}，回复 1 点体力。`;
  return pushLog(next, text, 'heal');
}

function damage(s: GameState, target: number, amount0: number, source: number, bySha = false): GameState {
  let amount = amount0;
  let next = s;
  if (bySha && hasWeapon(s, source, 'mauser') && realHand(s.players[target]).length === 0) {
    amount += 1;
    next = pushLog(next, `${nameOf(next, source)} 的【毛瑟枪】生效：${nameOf(next, target)} 没有手牌，伤害 +1。`);
  }
  const tl = next.players[target].lp;
  if (tl?.luanquan && tl.weianLost) {
    amount += 1;
    next = pushLog(next, `${nameOf(next, target)} 的【乱权】：没有【危安】，受到的伤害 +1。`);
  }
  // 张啸林【惧强】：来源的体力值与手牌数均大于你，伤害 +1
  const juq = next.players[target];
  const src = next.players[source];
  if (juq.charId === 'zhangxl' && source !== target && src && src.alive && src.hp > juq.hp && realHand(src).length > realHand(juq).length) {
    amount += 1;
    next = pushLog(next, `${nameOf(next, target)} 的【惧强】：${nameOf(next, source)} 的体力与手牌都多于他，伤害 +1。`);
  }
  // 王亚樵【受袭】：即将受到伤害时可以判定。本人弹出询问；电脑只在这次伤害会致命时判定
  const tp = next.players[target];
  if (tp.charId === 'wangyq' && tp.alive) {
    if (tp.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'shouxi', target, source, amount, bySha }, selectedCardId: null, selectedTargets: [] };
    if (amount >= tp.hp) return startShouxi(next, target, source, amount, bySha);
  }
  return applyDamage(next, target, amount, source, bySha);
}

/** 界面预估：放弃响应时将受到的伤害；uncertain 表示之后还有判定等不确定步骤（如王亚樵受袭） */
export function predictDamage(s: GameState, target: number, source: number, base: number, bySha: boolean): { amount: number; uncertain: boolean } {
  let amount = base;
  const t = s.players[target];
  const src = s.players[source];
  if (bySha && hasWeapon(s, source, 'mauser') && realHand(t).length === 0) amount += 1;
  if (t.lp?.luanquan && t.lp.weianLost) amount += 1;
  if (t.charId === 'zhangxl' && source !== target && src?.alive && src.hp > t.hp && realHand(src).length > realHand(t).length) amount += 1;
  return { amount, uncertain: t.charId === 'wangyq' };
}

/** 受袭：判定后，有“奸”的角色按座次可用一张“奸”替换判定牌；最终红色伤害 −1，黑色伤害 +1 */
function startShouxi(s: GameState, target: number, source: number, amount: number, bySha: boolean): GameState {
  const j = judge(s, target, '受袭');
  if (!j.card) return applyDamage(j.state, target, amount, source, bySha);
  const next = pushLog(j.state, `${nameOf(s, target)} 发动【受袭】，判定牌为${cardLabel(j.card)}（${isRed(j.card.suit) ? '红' : '黑'}色）。`);
  const n = s.players.length;
  const queue = Array.from({ length: n - 1 }, (_, i) => (target + 1 + i) % n).filter((i) => next.players[i].alive && (next.players[i].jian?.length ?? 0) > 0);
  return stepSwap(next, { type: 'jianswap', target, source, amount, bySha, card: j.card, queue });
}

function stepSwap(s: GameState, pr0: Extract<SkillPrompt, { type: 'jianswap' }>): GameState {
  let next = s;
  let pr = pr0;
  while (pr.queue.length) {
    const p = next.players[pr.queue[0]];
    if (!p.alive || !p.jian?.length) {
      pr = { ...pr, queue: pr.queue.slice(1) };
      continue;
    }
    if (p.isHuman) return { ...next, phase: 'skill', skillPrompt: pr, selectedCardId: null, selectedTargets: [] };
    // 电脑：王亚樵的敌人想要黑色（伤害 +1），盟友想要红色；“奸”背面朝上，换上来的颜色看运气
    const enemy = aiEnemies(next, p).some((e) => e.id === pr.target);
    const red = isRed(pr.card.suit);
    pr = { ...pr, queue: pr.queue.slice(1) };
    if (enemy === red) {
      const r = swapJudge(next, pr, p.id);
      next = r.state;
      pr = r.pr;
    }
  }
  const red = isRed(pr.card.suit);
  next = pushLog({ ...next, skillPrompt: null, phase: next.phase === 'skill' ? 'play' : next.phase }, `【受袭】最终判定为${red ? '红色，伤害 −1' : '黑色，伤害 +1'}。`);
  return applyDamage(next, pr.target, Math.max(0, pr.amount + (red ? -1 : 1)), pr.source, pr.bySha);
}

/** 用一张“奸”替换当前判定牌：原判定牌进入弃牌堆 */
function swapJudge(s: GameState, pr: Extract<SkillPrompt, { type: 'jianswap' }>, pid: number): { state: GameState; pr: Extract<SkillPrompt, { type: 'jianswap' }> } {
  const c = s.players[pid].jian![0];
  let next = updatePlayer(s, pid, (p) => ({ ...p, jian: p.jian!.slice(1) }));
  next = { ...next, table: next.table.map((t) => (t.card.id === pr.card.id ? { ...t, card: c } : t)), discard: [...next.discard, pr.card] };
  next = pushLog(next, `${nameOf(s, pid)} 用一张“奸”替换判定牌，新判定牌为${cardLabel(c)}（${isRed(c.suit) ? '红' : '黑'}色）。`, 'system');
  return { state: next, pr: { ...pr, card: c } };
}

function applyDamage(s: GameState, target: number, amount: number, source: number, bySha: boolean): GameState {
  let next = s;
  if (amount <= 0) return pushLog(next, `${nameOf(next, target)} 没有受到伤害。`);
  next = updatePlayer(next, target, (p) => ({ ...p, hp: p.hp - amount }));
  // 汪精卫：记录本回合造成的伤害（朝措与归路后半段用）
  if (source !== target && next.players[source]?.wjw) {
    next = updatePlayer(next, source, (p) => ({ ...p, wjw: { ...p.wjw!, dealt: p.wjw!.dealt + amount } }));
    next = chaocuoHit(next, source);
  }
  next = revealInk(next, target);
  // 伸治背包：受伤时污染伤害来源的随机一张手牌（勃朗宁的杀无视防具）
  if (next.players[target].equips.armor?.kind === 'shinjibag' && source !== target && next.players[source]?.alive && !(bySha && hasWeapon(next, source, 'browning'))) {
    const pool = realHand(next.players[source]).filter((c) => !c.ink);
    if (pool.length) {
      const r = nextRng(next.rng + next.seq * 7);
      const pick = pool[Math.floor(r.value * pool.length)];
      next = updatePlayer({ ...next, rng: r.seed }, source, (p) => ({ ...p, hand: p.hand.map((c) => (c.id === pick.id ? { ...c, ink: true } : c)) }));
      next = pushLog(next, `${nameOf(next, target)} 的【伸治背包】：${nameOf(next, source)} 的一张手牌被墨水污染。`, 'system');
    }
  }
  if (bySha && hasWeapon(next, source, 'sniper')) {
    const eq = next.players[target].equips;
    const slot = eq.plus ? 'plus' : eq.minus ? 'minus' : null;
    if (slot) {
      const lost = eq[slot]!;
      next = updatePlayer(next, target, (p) => ({ ...p, equips: { ...p.equips, [slot]: undefined } }));
      next = pushLog({ ...next, discard: [...next.discard, lost] }, `${nameOf(next, source)} 的【狙击枪】弃置了 ${nameOf(next, target)} 的${cardLabel(lost)}。`);
    }
  }
  const hp = next.players[target].hp;
  next = { ...next, hurt: { playerId: target, key: next.seq, amount }, seq: next.seq + 1 };
  next = pushLog(next, `${nameOf(next, target)} 受到 ${nameOf(next, source)} 造成的 ${amount} 点伤害，体力 ${Math.max(0, hp)}/${next.players[target].maxHp}。`, 'hurt');
  if (hp > 0) return fudiTrigger(next, target);
  // 演示局没有濒死：汪精卫朝措未定时视为进入濒死，任务失败并回复至 1 点
  if (next.mode === 'demo6' && next.players[target].wjw?.mission === 'pending') return chaocuoEnd(next, target, 'fail', '进入濒死状态');
  if (next.mode === 'demo6') return kill(next, target, source);
  // 进入濒死：从当前回合角色起，按座次依次询问
  const n = next.players.length;
  const queue = Array.from({ length: n }, (_, i) => (next.turn + i) % n).filter((i) => next.players[i].alive);
  next = { ...next, dying: { victim: target, source, queue }, phase: 'dying' };
  next = pushLog(next, `${nameOf(next, target)} 进入濒死状态，需要 ${1 - hp} 个【桃】。`, 'hurt');
  if (next.players[target].wjw?.mission === 'pending') next = chaocuoEnd(next, target, 'fail', '进入濒死状态');
  return processDying(next);
}

function resolve(s: GameState): GameState {
  const pd = s.pending;
  if (!pd) return s;
  let next: GameState = { ...s, pending: null, phase: 'play' };
  switch (pd.type) {
    case 'tao': {
      const target = pd.target ?? pd.source;
      next = updatePlayer(next, target, (p) => ({ ...p, hp: Math.min(p.maxHp, p.hp + 1) }));
      const p = next.players[target];
      return pushLog(next, `${nameOf(next, target)} 因 ${nameOf(next, pd.source)} 的【桃】回复 1 点体力，体力 ${p.hp}/${p.maxHp}。`, 'heal');
    }
    case 'jiu': {
      const target = pd.target ?? pd.source;
      next = updatePlayer(next, target, (p) => ({ ...p, drunk: (p.drunk || 0) + 1 }));
      const nd = next.players[target].drunk;
      return pushLog(next, `${nameOf(next, target)} 饮下 ${nameOf(next, pd.source)} 的【酒】，下一张【杀】伤害 +${nd}${nd > 1 ? '（已叠加）' : ''}。`);
    }
    case 'wuzhong': {
      const target = pd.target ?? pd.source;
      next = draw(next, target, 2);
      return pushLog(next, `${nameOf(next, target)} 因 ${nameOf(next, pd.source)} 的【无中生有】摸两张牌。`);
    }
    case 'ansha': {
      if (!next.players[pd.target].alive) return next;
      const jn = next.players[pd.target].jian?.length ?? 0;
      // 任何角色使用暗杀指定有“奸”的目标：可以移去其 1 张“奸”，伤害 +1
      if (jn > 0 && next.players[pd.source].alive) {
        if (next.players[pd.source].isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'jianbonus', source: pd.source, target: pd.target } };
        return anshaHit(removeJian(next, pd.target, pd.source), pd.source, pd.target, 2);
      }
      return anshaHit(next, pd.source, pd.target, 1);
    }
    case 'rescue': {
      if (!next.players[pd.target].alive) return next;
      next = updatePlayer(next, pd.target, p => ({ ...p, hp: Math.min(p.maxHp, p.hp + 1) }));
      return pushLog(next, `${nameOf(next, pd.target)} 因 ${nameOf(next, pd.source)} 的救援回复 1 点体力。`, 'heal');
    }
    case 'shan':
      return pushLog(next, `${nameOf(next, pd.target)} 打出【闪】，抵消了 ${nameOf(next, pd.source)} 的【杀】。`);
    case 'sha': {
      const target = next.players[pd.target];
      if (!target.alive) return next;
      // 防具：勃朗宁无视防具
      const armor = hasWeapon(next, pd.source, 'browning') ? undefined : target.equips.armor;
      if (armor?.kind === 'vest' && pd.black) {
        return pushLog(next, `${nameOf(next, pd.target)} 的【防弹衣】令黑色【杀】无效。`);
      }
      const wa = weianLevel(next, pd.target, pd.source);
      if (target.isHuman) {
        const ask = askHuman(next, pd, 'shan', `${nameOf(next, pd.source)} 对你使用【杀】${pd.dmg > 1 ? `（酒，伤害 ${pd.dmg}）` : ''}：${wa ? `可发动【危安】（${wa === 1 ? '弃置你所有手牌' : '弃置来源一张牌'}）令此杀无效，或` : ''}${armor?.kind === 'mirror' ? '可发动【护心镜】判定，或' : ''}选择一张【闪】响应，或放弃`);
        return { ...ask, ask: { ...ask.ask!, mirror: armor?.kind === 'mirror' || undefined, weian: wa || undefined } };
      }
      if (wa && aiWantsWeian(next, pd.target, pd)) return useWeian(next, pd.target, pd.source);
      if (armor?.kind === 'mirror') {
        const j = judge(next, pd.target, '护心镜');
        next = j.state;
        if (j.card && isRed(j.card.suit)) return pushLog(next, `【护心镜】判定为红色，视为 ${nameOf(next, pd.target)} 打出了【闪】。`);
        next = pushLog(next, `【护心镜】判定为黑色，未能生效。`);
      }
      let shan = fudiBlocked(next, pd.target, pd.source, 'shan') ? undefined : knownHand(next, pd.target).find((c) => c.kind === 'shan');
      if (!shan && !fudiBlocked(next, pd.target, pd.source, 'shan')) {
        const g = aiInkGamble(next, pd.target, 'shan');
        next = g.state;
        shan = g.card;
      }
      if (shan) {
        return playCard(next, pd.target, shan.id, { type: 'shan', source: pd.source, target: pd.target }, '响应');
      }
      next = pushLog(next, `${nameOf(next, pd.target)} 没有打出【闪】。`);
      return damage(next, pd.target, pd.dmg, pd.source, true);
    }
    case 'aoe':
      return stepAoe(next, pd);
    case 'duel':
      return stepDuel(next, pd);
    case 'take':
      return stepTake(next, pd);
  }
}

/* ---------- 锦囊结算 ---------- */

function askHuman(s: GameState, pd: Pending, need: 'shan' | 'sha', text: string): GameState {
  return { ...s, phase: 'respond', pending: pd, ask: { need, text }, selectedCardId: null, selectedTargets: [] };
}

/** 打出一张响应牌：放到公共区展示后进入弃牌堆 */
function respondCard(s: GameState, pid: number, cardId: string, note: string): GameState {
  const card = s.players[pid].hand.find((c) => c.id === cardId)!;
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.filter((c) => c.id !== cardId) }));
  next = { ...next, table: [...next.table, { card, from: pid, seq: next.seq, note }], seq: next.seq + 1 };
  return pushLog(next, `${nameOf(next, pid)} 打出${cardLabel(card)}（${note}）。`);
}

/** 濒死结束后继续未完成的群体锦囊 */
function resume(s: GameState): GameState {
  // 汪精卫归路把自己扣到濒死：救回后继续准备阶段与摸牌；阵亡则交给回合推进
  if (s.prepareAfterDying) {
    const t: GameState = { ...s, prepareAfterDying: false, pending: null };
    return t.players[t.turn].alive ? finishPrepare({ ...t, phase: 'play' }) : t;
  }
  if (s.pending?.type === 'aoe') return stepAoe(s, s.pending);
  return { ...s, pending: null };
}

function stepAoe(s: GameState, pd: Extract<Pending, { type: 'aoe' }>): GameState {
  let next: GameState = { ...s, phase: 'play' };
  let queue = pd.queue;
  const need = pd.kind === 'nanman' ? 'sha' : 'shan';
  const cardName = CARD_DEFS[pd.kind].name;
  while (queue.length) {
    const t = queue[0];
    queue = queue.slice(1);
    const rest = { ...pd, queue };
    const tp = next.players[t];
    if (!tp.alive) continue;
    if (tp.isHuman) {
      const mirror = need === 'shan' && tp.equips.armor?.kind === 'mirror';
      const ask = askHuman(next, rest, need, `${nameOf(next, pd.source)} 使用【${cardName}】：${mirror ? '可发动【护心镜】判定，或' : ''}打出一张【${CARD_DEFS[need].name}】，否则受到 1 点伤害`);
      return mirror ? { ...ask, ask: { ...ask.ask!, mirror: true } } : ask;
    }
    if (need === 'shan' && tp.equips.armor?.kind === 'mirror') {
      const j = judge(next, t, '护心镜');
      next = j.state;
      if (j.card && isRed(j.card.suit)) {
        next = pushLog(next, `【护心镜】判定为红色，视为 ${nameOf(next, t)} 打出了【闪】。`);
        continue;
      }
    }
    if (tp.isHuman) {
      return askHuman(next, rest, need, `${nameOf(next, pd.source)} 使用【${cardName}】：打出一张【${CARD_DEFS[need].name}】，否则受到 1 点伤害`);
    }
    let card = fudiBlocked(next, t, pd.source, need) ? undefined : knownHand(next, t).find((c) => c.kind === need);
    if (!card && !fudiBlocked(next, t, pd.source, need)) {
      const g = aiInkGamble(next, t, need);
      next = g.state;
      card = g.card;
    }
    if (card) {
      next = respondCard(next, t, card.id, cardName);
      continue;
    }
    next = pushLog(next, `${nameOf(next, t)} 没有打出【${CARD_DEFS[need].name}】。`);
    // 濒死的结算（自救、救援或阵亡）结束时会经 resume() 继续剩余目标，
    // 此处不能再沿用本地队列，否则后续目标会被结算两次
    const entersDying = next.mode !== 'demo6' && tp.hp - 1 <= 0;
    next = damage({ ...next, pending: rest }, t, 1, pd.source);
    if (entersDying || next.phase !== 'play') return next;
  }
  return { ...next, pending: null, phase: 'play' };
}

function stepDuel(s: GameState, pd: Extract<Pending, { type: 'duel' }>): GameState {
  let next: GameState = { ...s, phase: 'play' };
  let cur = pd.cur;
  const other = (x: number) => (x === pd.source ? pd.target : pd.source);
  for (let guard = 0; guard < 60; guard++) {
    const p = next.players[cur];
    if (!p.alive || !next.players[other(cur)].alive) break;
    if (p.isHuman) return askHuman(next, { ...pd, cur }, 'sha', `${nameOf(next, other(cur))} 与你【决斗】：打出一张【杀】，否则受到 1 点伤害`);
    let card = fudiBlocked(next, cur, other(cur), 'sha') ? undefined : knownHand(next, cur).find((c) => c.kind === 'sha');
    if (!card && !fudiBlocked(next, cur, other(cur), 'sha')) {
      const g = aiInkGamble(next, cur, 'sha');
      next = g.state;
      card = g.card;
    }
    if (card) {
      next = respondCard(next, cur, card.id, '决斗');
      cur = other(cur);
      continue;
    }
    next = pushLog(next, `${nameOf(next, cur)} 没有打出【杀】，决斗落败。`);
    return damage({ ...next, pending: null }, cur, 1, other(cur));
  }
  return { ...next, pending: null };
}

export type PickArea = 'hand' | 'weapon' | 'armor' | 'plus' | 'minus';

function stepTake(s: GameState, pd: Extract<Pending, { type: 'take' }>): GameState {
  const tp = s.players[pd.target];
  if (!tp?.alive || !s.players[pd.source]?.alive || cardCount(tp) === 0) return pushLog({ ...s, pending: null, phase: 'play', takeRequest: null }, '当前目标已无可处理的牌，继续结算。');
  const shuffled = shuffle(realHand(tp).map(c => c.id), s.rng);
  const id = (s.takeSeq ?? 0) + 1;
  const request: TakeRequest = { id, revision: 0, source: pd.source, target: pd.target, mode: pd.mode, context: pd.context, handIds: shuffled.out, equipment: Object.fromEntries(Object.entries(tp.equips).filter(([, c]) => c).map(([slot, c]) => [slot, c!.id])) };
  s = { ...s, rng: shuffled.seed, takeSeq: id, takeRequest: request, pending: pd };
  if (s.players[pd.source].isHuman) return { ...s, phase: 'pick' };
  // 电脑：优先拿走防具、武器、座驾，否则随机一张手牌
  const eq = tp.equips;
  const area: PickArea = eq.armor ? 'armor' : eq.weapon ? 'weapon' : realHand(tp).length ? 'hand' : eq.minus ? 'minus' : 'plus';
  return takeCard(s, pd, area, area === 'hand' ? 0 : undefined);
}

function takeCard(s: GameState, pd: Extract<Pending, { type: 'take' }>, area: PickArea, slot?: number): GameState {
  const tp = s.players[pd.target];
  const req = s.takeRequest;
  if (!req || req.source !== pd.source || req.target !== pd.target || req.mode !== pd.mode) return s;
  if (!['hand', 'weapon', 'armor', 'plus', 'minus'].includes(area)) return s;
  if (area !== 'hand' && !req.equipment[area]) return s;
  if (!tp?.alive || !s.players[pd.source]?.alive || cardCount(tp) === 0) return pushLog({ ...s, takeRequest: null, pending: null, phase: 'play' }, '当前目标已无可处理的牌，继续结算。');
  let card: Card | undefined;
  let next = s;
  if (area === 'hand') {
    if (slot === undefined || !Number.isInteger(slot) || slot < 0 || slot >= req.handIds.length) return s;
    card = realHand(tp).find(c => c.id === req.handIds[slot]);
  } else if (['weapon', 'armor', 'plus', 'minus'].includes(area)) {
    const current = tp.equips[area];
    if (current?.id === req.equipment[area]) card = current;
  }
  if (!card) {
    const extra = shuffle(realHand(tp).filter(c => !req.handIds.includes(c.id)).map(c => c.id), s.rng);
    return { ...s, rng: extra.seed, takeRequest: { ...req, revision: req.revision + 1, handIds: [...req.handIds, ...extra.out], equipment: Object.fromEntries(Object.entries(tp.equips).filter(([, c]) => c).map(([slot, c]) => [slot, c!.id])) } };
  }
  const c = card;
  next = updatePlayer(next, pd.target, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== c.id), equips: area === 'hand' ? p.equips : { ...p.equips, [area]: undefined } }));
  const what = area === 'hand' ? '一张手牌' : cardLabel(c);
  if (pd.mode === 'chai') {
    next = { ...next, discard: [...next.discard, c] };
    next = pushLog(next, `${nameOf(next, pd.source)} 弃置了 ${nameOf(next, pd.target)} 的${what}${area === 'hand' ? cardLabel(c) : ''}。`);
  } else {
    next = updatePlayer(next, pd.source, (p) => ({ ...p, hand: [...p.hand, c] }));
    next = pushLog(next, `${nameOf(next, pd.source)} 获得了 ${nameOf(next, pd.target)} 的${what}。`);
  }
  next = recordMove(next, { requestId: req.id, reason: pd.mode === 'chai' ? 'discard' : 'gain', from: { pid: pd.target, area }, to: pd.mode === 'chai' ? { area: 'discard' } : { pid: pd.source, area: 'hand' }, card: c });
  return { ...next, pending: null, phase: 'play', takeRequest: null };
}

/** 不向组件暴露目标手牌、实体ID、墨水状态或匿名映射。 */
export function takeView(s: GameState) {
  const pr = s.takeRequest, pd = s.pending;
  if (s.phase !== 'pick' || pd?.type !== 'take' || !pr || pr.source !== HUMAN) return null;
  const target = s.players[pr.target];
  const ids = new Set(realHand(target).map(c => c.id));
  return { id: pr.id, revision: pr.revision, source: pr.source, target: pr.target, mode: pr.mode, context: pr.context,
    name: nameOf(s, pr.target), charId: target.charId,
    slots: pr.handIds.map((id, slot) => ids.has(id) ? slot : -1).filter(slot => slot >= 0),
    equipment: (['weapon', 'armor', 'plus', 'minus'] as const).map(area => ({ area, card: target.equips[area] ?? null })) };
}
export type TakeView = NonNullable<ReturnType<typeof takeView>>;

function discardCards(s: GameState, pid: number, ids: string[]): GameState {
  const dropped = s.players[pid].hand.filter((c) => ids.includes(c.id));
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.filter((c) => !ids.includes(c.id)) }));
  next = { ...next, discard: [...next.discard, ...dropped], discardFx: { pid, cards: dropped, key: next.seq }, seq: next.seq + 1 };
  return pushLog(next, `${nameOf(next, pid)} 弃牌阶段弃置 ${dropped.length} 张：${dropped.map(cardLabel).join('')}。`);
}

/** 电脑弃牌：保留桃；杀与闪各留两张为宜，多出的先弃；已有同栏装备的装备牌最先弃 */
function aiDiscardPick(p: Player, need: number): string[] {
  const count: Partial<Record<Card['kind'], number>> = {};
  const score = (c: Card) => {
    const n = (count[c.kind] = (count[c.kind] ?? 0) + 1);
    const eq = CARD_DEFS[c.kind].equip;
    if (eq) return p.equips[eq.slot] ? 0 : 3;
    switch (c.kind) {
      case 'tao':
        return 9;
      case 'sha':
      case 'shan':
        return n <= 2 ? 6 : 2;
      case 'jiu':
        return 4;
      default:
        return 5;
    }
  };
  // 弃置墨水牌会因【达奋】失去体力：尽量留着
  const scored = realHand(p).filter((c) => !(c.ink && p.charId === 'shinji')).map((c) => ({ c, v: c.ink ? 20 : score(c) }));
  return scored
    .sort((a, b) => a.v - b.v)
    .slice(0, need)
    .map((x) => x.c.id);
}

function endTurn(s: GameState): GameState {
  let next = s;
  const cur = next.players[next.turn];
  const need = discardNeed(next, cur.id);
  if (need > 0 && !cur.isHuman) {
    next = discardCards(next, cur.id, aiDiscardPick(cur, need));
  }
  // 【余祸】回合结束时：若有“盟”，失去此技能（手牌上限 −1 已在 handLimit 中计入）
  if (cur.yuhuo && next.players[cur.id].meng) {
    next = updatePlayer(next, cur.id, p => ({ ...p, yuhuo: false }));
    next = pushLog(next, `${nameOf(next, cur.id)} 因拥有“盟”失去【余祸】。`, 'system');
  }
  // 公共区的牌进入弃牌堆（虚拟牌不进入弃牌堆）
  next = { ...next, discard: [...next.discard, ...next.table.map((t) => t.card).filter((c) => !c.virtual)], table: [] };
  // 每名角色的回合结束时清除所有虚拟牌；张啸林的结束阶段，附敌效果到期
  next = { ...next, players: next.players.map((p) => (p.hand.some((c) => c.virtual) ? { ...p, hand: p.hand.filter((c) => !c.virtual) } : p)) };
  if (next.players[cur.id].fudi?.length) next = pushLog(updatePlayer(next, cur.id, (p) => ({ ...p, fudi: [] })), `${nameOf(next, cur.id)} 的【附敌】效果结束。`, 'system');
  if (next.players[cur.id].wjw?.mission === 'pending' && next.players[cur.id].alive) next = chaocuoTurn(next, cur.id);
  next = { ...next, players: next.players.map((p) => (p.wjw?.kaigeUsed ? { ...p, wjw: { ...p.wjw, kaigeUsed: false } } : p)), guiluAs: 'ansha' };
  next = updatePlayer(next, cur.id, (p) => ({ ...p, jiuUsed: false, anliuUsed: false, wanzunUsed: false, chujianUsed: false, zhijianDone: [], bangzhuUsed: false, huomoPrep: false, huomoPlay: false }));
  // 【酒】只在本回合有效：经联谋分给其他角色的酒，也在当前回合结束时失效
  next = { ...next, players: next.players.map((p) => (p.drunk ? { ...p, drunk: 0 } : p)) };
  // 下一名存活角色
  const n = next.players.length;
  let t = next.turn;
  let round = next.round;
  let roundQueue = next.roundQueue;
  if (isTeamMode(next.mode)) {
    roundQueue = (roundQueue ?? [...next.players].sort((a,b)=>a.logicalSeat!-b.logicalSeat!).map(p=>p.id)).filter(id=>id!==next.turn && next.players[id].alive);
    if (!roundQueue.length) {
      round += 1;
      roundQueue = [...next.players].filter(p=>p.alive).sort((a,b)=>a.logicalSeat!-b.logicalSeat!).map(p=>p.id);
    }
    t = roundQueue[0];
  } else for (let i = 0; i < n; i++) {
      t = (t + 1) % n;
      if (t === next.firstTurn) round += 1;
      if (next.players[t].alive) break;
  }
  next = { ...next, roundQueue };
  next = { ...next, turn: t, round, shaUsed: false, shaTimes: 0, phase: 'play', pending: null, selectedCardId: null, selectedTargets: [], discardSel: [], anliuMode: false, wyq: null, inkCommit: null, huomoFree: null, aim: null, effectQueue: [], skillPrompt: null, rescueReturn: null };
  if (round !== s.round) next = roundSkills(next);
  return beginTurn(next);
}

/* ---------- 宋美龄：置底批次、公开展示与分牌 ---------- */

export function wanzunUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (!p.alive || p.charId !== 'songml') return { ok: false, reason: '没有【挽尊】' };
  if (s.phase !== 'play' || s.turn !== pid) return { ok: false, reason: '只能在你的出牌阶段发动' };
  if (p.wanzunUsed) return { ok: false, reason: '本回合已发动【挽尊】' };
  if (!s.players.some(x => x.alive && x.hp > p.hp && cardCount(x) > 0)) return { ok: false, reason: '没有体力高于你且有牌的角色' };
  return { ok: true };
}

function ownedCard(p: Player, id: string): Card | undefined {
  return realHand(p).find(c => c.id === id) ?? equipList(p).find(c => c.id === id);
}

type DeckTransfer = { playerId: number; cardId: string };

/** 统一的显式置入入口；洗牌仍由 draw / judge 处理，不触发慈幼。 */
export function putCardsIntoDeck(s: GameState, entries: DeckTransfer[], end: 'top' | 'bottom' = 'bottom'): GameState {
  if (!entries.length || new Set(entries.map(x => x.cardId)).size !== entries.length || entries.some(x => !s.players[x.playerId]?.alive || !ownedCard(s.players[x.playerId], x.cardId))) return s;
  return triggerCiyou(moveToDeck(s, entries, end), entries.length);
}

/** 挽尊先逐人移牌，整批结束才触发一次慈幼；日志不泄露背面牌。 */
function moveToDeck(s: GameState, entries: DeckTransfer[], end: 'top' | 'bottom'): GameState {
  let next = s;
  const cards: Card[] = [];
  for (const { playerId, cardId } of entries) {
    const p = next.players[playerId];
    const c = ownedCard(p, cardId)!;
    cards.push(c);
    next = updatePlayer(next, playerId, pl => ({ ...pl, hand: pl.hand.filter(x => x.id !== cardId), equips: Object.fromEntries(Object.entries(pl.equips).filter(([, x]) => x?.id !== cardId)) }));
    next = pushLog(next, `${nameOf(next, playerId)} 将一张牌背面朝上置于牌堆${end === 'top' ? '顶' : '底'}。`, 'system');
  }
  return { ...next, deck: end === 'top' ? [...cards, ...next.deck] : [...next.deck, ...cards], seq: next.seq + 1 };
}

function processWanzun(s: GameState): GameState {
  let next = s;
  while (next.skillPrompt?.type === 'wanzun') {
    const pr = next.skillPrompt;
    const pid = pr.queue[0];
    if (pid === undefined) return triggerCiyou({ ...next, phase: 'play', skillPrompt: null }, pr.count);
    const p = next.players[pid];
    if (!p.alive || !cardCount(p)) {
      next = pushLog({ ...next, skillPrompt: { ...pr, queue: pr.queue.slice(1), selectedId: null } }, `${nameOf(next, pid)} 无牌可置入，跳过【挽尊】。`);
      continue;
    }
    if (p.isHuman) return next;
    // 每名角色只根据自己的手牌和装备作出选择，不查看其他人的背面牌。
    const c = [...realHand(p), ...equipList(p)].sort((a, b) => cheapness(p, b) - cheapness(p, a))[0];
    next = moveToDeck(next, [{ playerId: pid, cardId: c.id }], 'bottom');
    next = { ...next, skillPrompt: { ...pr, queue: pr.queue.slice(1), count: pr.count + 1, selectedId: null } };
  }
  return next;
}

export function ciyouRecipients(s: GameState, source: number): number[] {
  return [source, ...seatSequence(s, source).filter(id => s.players[id].hp <= s.players[source].hp)];
}

function triggerCiyou(s: GameState, count: number): GameState {
  const owner = s.players.find(p => p.alive && p.charId === 'songml');
  if (!owner || !count || !s.deck.length) return s;
  const pr: Extract<SkillPrompt, { type: 'ciyou' }> = { type: 'ciyou', source: owner.id, count, stage: 'choose', end: null, cards: [], recipients: ciyouRecipients(s, owner.id), resume: { phase: s.phase, skillPrompt: s.skillPrompt } };
  let next = pushLog({ ...s, phase: 'skill', skillPrompt: pr }, `${nameOf(s, owner.id)} 可发动【慈幼】：此次共 ${count} 张牌置入牌堆。`, 'system');
  if (owner.isHuman) return next;
  // 电脑先决定取底，再公开展示；不预览另一端的未知牌。
  next = chooseCiyou(next, 'bottom');
  const order = next.skillPrompt;
  if (order?.type !== 'ciyou') return next;
  next = { ...next, skillPrompt: { ...order, cards: [...order.cards].sort((a, b) => cheapness(owner, a) - cheapness(owner, b)) } };
  return finishCiyou(next);
}

function chooseCiyou(s: GameState, end: 'top' | 'bottom' | null): GameState {
  const pr = s.skillPrompt;
  if (pr?.type !== 'ciyou' || pr.stage !== 'choose') return s;
  if (!end) return pushLog({ ...s, phase: pr.resume.phase, skillPrompt: pr.resume.skillPrompt }, `${nameOf(s, pr.source)} 不发动【慈幼】。`, 'system');
  const n = Math.min(pr.count, s.deck.length);
  const cards = end === 'top' ? s.deck.slice(0, n) : s.deck.slice(-n).reverse();
  const deck = end === 'top' ? s.deck.slice(n) : s.deck.slice(0, -n);
  return pushLog({ ...s, deck, skillPrompt: { ...pr, stage: 'order', end, cards } }, `${nameOf(s, pr.source)} 发动【慈幼】，展示牌堆${end === 'top' ? '顶' : '底'}的 ${n} 张牌：${cards.map(cardLabel).join('')}。`, 'system');
}

function finishCiyou(s: GameState): GameState {
  const pr = s.skillPrompt;
  if (pr?.type !== 'ciyou' || pr.stage !== 'order') return s;
  let next = s;
  const recipients = pr.recipients.filter(id => s.players[id].alive);
  if (!recipients.length) return { ...s, deck: [...pr.cards, ...s.deck], phase: pr.resume.phase, skillPrompt: pr.resume.skillPrompt };
  pr.cards.forEach((card, i) => {
    const pid = recipients[i % recipients.length];
    next = updatePlayer(next, pid, p => ({ ...p, hand: [...p.hand, card] }));
    next = pushLog(next, `${nameOf(next, pid)} 因【慈幼】获得${cardLabel(card)}。`, 'system');
  });
  return { ...next, phase: pr.resume.phase, skillPrompt: pr.resume.skillPrompt, seq: next.seq + 1 };
}

/* ---------- 蒋介石：回合时点与衍生技能 ---------- */

function seatSequence(s: GameState, source: number): number[] {
  return Array.from({ length: s.players.length - 1 }, (_, i) => (source + i + 1) % s.players.length).filter(id => s.players[id].alive);
}

function roundSkills(s: GameState): GameState {
  const h = s.huidi;
  if (!h) return s;
  if (s.round === h.floodRound) {
    const next = { ...s, players: s.players.map(p => p.alive && p.id !== h.source ? { ...p, chongyan: true } : p) };
    return pushLog(next, `第 ${s.round} 轮开始：【毁堤】生效，除 ${nameOf(s, h.source)} 外的存活角色获得【冲淹】。`, 'system');
  }
  if (s.round === h.aftermathRound) {
    const next = { ...s, players: s.players.map(p => p.alive ? { ...p, chongyan: false, yuhuo: true } : p) };
    return pushLog(next, `第 ${s.round} 轮开始：所有存活角色失去【冲淹】，获得【余祸】。`, 'system');
  }
  return s;
}

function beginTurn(s: GameState): GameState {
  let next = pushLog(s, `第 ${s.round} 轮 · ${nameOf(s, s.turn)} 的回合开始。`, 'system');
  next = updatePlayer(next,next.turn,p=>({...p,modePrepareDone:false}));
  // 地主模式奖励必须先于所有人物准备技能，且恢复准备阶段时不可重复结算。
  if (next.mode === 'landlord3' && next.players[next.turn].team === 'landlord' && !next.players[next.turn].modePrepareDone) {
    next = updatePlayer(next,next.turn,p=>({...p,modePrepareDone:true}));
    next = draw(next,next.turn,MODE_BALANCE.landlord3.prepareDraw);
    next = pushLog(next,`${nameOf(next,next.turn)} 发动模式技能【跋扈】，准备阶段摸一张牌。`,'system');
  }
  next = updatePlayer(next, next.turn, (pl) => ({ ...pl, turns: (pl.turns ?? 0) + 1, wjw: pl.wjw ? { ...pl.wjw, lost: 0, converted: 0, dealt: 0, prepDone: false, hitThisTurn: false } : pl.wjw }));
  if (next.players[next.turn].lp?.weianLost) {
    next = updatePlayer(next, next.turn, (pl) => ({ ...pl, lp: { ...pl.lp!, weianLost: false } }));
    next = pushLog(next, `${nameOf(next, next.turn)} 重新获得【危安】。`, 'system');
  }
  const fg = checkFenggong(next);
  if (fg.phase === 'skill') return fg;
  return finishPrepare(fg);
}

/** 准备阶段的其余结算（冲淹），然后进入摸牌阶段 */
function finishPrepare(s: GameState): GameState {
  let next = s;
  const p = next.players[next.turn];
  // 汪精卫【归路】：准备阶段选择失去的体力（任务失败后只剩后半段）
  if (p.wjw && p.alive && !p.wjw.prepDone) {
    next = updatePlayer(next, p.id, (pl) => ({ ...pl, wjw: { ...pl.wjw!, prepDone: true } }));
    const max = Math.max(0, p.hp);
    if (p.wjw.mission !== 'fail' && max > 0) {
      if (p.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'guilu', source: p.id, max } };
      next = guiluLose(next, p.id, aiGuiluX(next, p.id));
    }
  }
  // 伊格伸治【活墨】：准备阶段限一次
  if (p.charId === 'shinji' && p.alive && !p.huomoPrep) {
    next = updatePlayer(next, p.id, (pl) => ({ ...pl, huomoPrep: true }));
    if (p.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'huomo', source: p.id, when: 'prepare', target: null, picks: [] } };
    next = aiHuomo(next, p.id);
  }
  if (p.chongyan && cardCount(p) > 0) {
    if (p.meng && p.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'chongyan', playerId: p.id, keepHand: null, keepEquip: null } };
    const keptHand = p.meng ? p.hand.find(c => c.kind === 'tao') ?? p.hand.find(c => c.kind === 'shan') ?? p.hand[0] : undefined;
    const keptEquip = p.meng ? p.equips.armor ?? p.equips.weapon ?? p.equips.plus ?? p.equips.minus : undefined;
    next = floodDiscard(next, p.id, keptHand?.id ?? null, keptEquip?.id ?? null);
  }
  return beginDraw(next);
}

function floodDiscard(s: GameState, pid: number, keepHand: string | null, keepEquip: string | null): GameState {
  const p = s.players[pid];
  const hand = p.meng ? p.hand.filter(c => c.id === keepHand) : [];
  const equips = Object.fromEntries(Object.entries(p.equips).filter(([, c]) => p.meng && c?.id === keepEquip));
  const keptIds = new Set([...hand, ...Object.values(equips)].map(c => c.id));
  const dropped = [...p.hand, ...equipList(p)].filter(c => !keptIds.has(c.id));
  let next = updatePlayer(s, pid, pl => ({ ...pl, hand, equips }));
  next = { ...next, discard: [...next.discard, ...dropped], skillPrompt: null, phase: 'play' };
  return pushLog(next, `${nameOf(next, pid)} 的【冲淹】生效，弃置 ${dropped.length} 张牌${p.meng ? `，保留手牌 ${hand.length} 张、装备 ${Object.keys(equips).length} 张` : ''}。`, 'system');
}

function beginDraw(s: GameState): GameState {
  const p = s.players[s.turn];
  if (p.charId !== 'jiang') return finishDraw(s, DRAW_PER_TURN);
  let next = { ...s, players: s.players.map(pl => pl.meng ? { ...pl, meng: false } : pl) };
  next = pushLog(next, `${nameOf(next, p.id)} 的摸牌阶段开始，清除所有“盟”标记，发动【联谋】。`, 'system');
  return processOffers({ ...next, phase: 'skill', skillPrompt: { type: 'lianmou', source: p.id, queue: seatSequence(next, p.id), bonus: 0 } });
}

function finishDraw(s: GameState, count0: number): GameState {
  const p = s.players[s.turn];
  const firstPenalty = s.mode === 'team4' && p.logicalSeat === 1 && (p.normalDraws ?? 0) === 0 ? MODE_BALANCE.team4.firstDrawPenalty : 0;
  // 【乱权】额外摸 2 张，【余祸】再减半
  const count = Math.max(0,count0 + (p.lp?.luanquan ? 2 : 0) - firstPenalty);
  const n = p.yuhuo ? Math.ceil(count / 2) : count;
  const before = p.hand.length;
  let next = draw({ ...s, skillPrompt: null, phase: 'play' }, p.id, n);
  next = updatePlayer(next,p.id,pl=>({...pl,normalDraws:(pl.normalDraws ?? 0)+1}));
  return pushLog(next, `${nameOf(next, p.id)} 摸牌阶段摸 ${next.players[p.id].hand.length - before} 张牌${firstPenalty ? '（一号首次正常摸牌少一张）' : ''}${p.lp?.luanquan ? '（【乱权】额外 2 张）' : ''}${p.yuhuo ? `（【余祸】：${count} 减半，向上取整）` : ''}。`, 'system');
}

/* ---------- 蓝萍：危安、逢共 ---------- */

/** 可发动的危安等级；0 表示不能发动 */
export function weianLevel(s: GameState, pid: number, source: number): 0 | 1 | 2 {
  const lp = s.players[pid].lp;
  if (!lp || lp.weianLost) return 0;
  if (lp.weian === 1) return realHand(s.players[pid]).length > 0 ? 1 : 0;
  return source !== pid && s.players[source].alive && cardCount(s.players[source]) > 0 ? 2 : 0;
}

function aiWantsWeian(s: GameState, pid: number, pd: Extract<Pending, { type: 'sha' }>): boolean {
  const me = s.players[pid];
  const hasShan = me.hand.some((c) => c.kind === 'shan');
  const lethal = me.hp - pd.dmg <= 0;
  if (me.lp!.weian === 2) return !hasShan || lethal;
  // 1 级代价是弃光所有手牌：只在没有闪且手牌很少、或会致死时使用
  return (!hasShan && me.hand.length <= 2) || (lethal && !hasShan);
}

/** 发动危安：此杀无效。2 级时由来源处弃一张牌（本人可选装备） */
function useWeian(s: GameState, pid: number, source: number): GameState {
  const lv = weianLevel(s, pid, source);
  if (!lv) return s;
  const who = nameOf(s, pid);
  let next: GameState = { ...s, ask: null, selectedCardId: null };
  if (lv === 1) {
    const p = next.players[pid];
    const all = realHand(p);
    next = updatePlayer(next, pid, (pl) => ({ ...pl, hand: pl.hand.filter((c) => c.virtual) }));
    next = { ...next, discard: [...next.discard, ...all], discardFx: { pid, cards: all, key: next.seq }, seq: next.seq + 1 };
    next = pushLog(next, `${who} 发动【危安】，弃置所有 ${all.length} 张手牌，${nameOf(next, source)} 的【杀】对其无效。`, 'system');
    return { ...next, pending: null, phase: 'play' };
  }
  next = updatePlayer(next, pid, (pl) => ({ ...pl, lp: { ...pl.lp!, weianLost: true } }));
  next = pushLog(next, `${who} 发动【危安】，${nameOf(next, source)} 的【杀】对其无效；${who} 失去【危安】直至其下个回合开始。`, 'system');
  const take: Extract<Pending, { type: 'take' }> = { type: 'take', mode: 'chai', source: pid, target: source, context: 'weian' };
  // 本人沿用过河拆桥的选牌界面；电脑直接弃置
  return stepTake({ ...next, pending: take }, take);
}

/** 觉醒条件：已存活 2 回合（本回合为自己的第 3 个回合或之后），在准备阶段触发 */
function checkFenggong(s: GameState): GameState {
  const p = s.players[s.turn];
  if (!p.lp || p.lp.awakened || (p.turns ?? 0) < 3 || !p.alive) return s;
  const next = pushLog(s, `${nameOf(s, p.id)} 已存活 2 回合，觉醒技【逢共】触发：更名为“江青”。`, 'system');
  if (p.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'fenggong', source: p.id, picks: [] } };
  // 电脑：强化危安 + 体力上限
  return finishPrepare(applyFenggong(next, p.id, [1, 3]));
}

function applyFenggong(s: GameState, pid: number, picks: (1 | 2 | 3)[]): GameState {
  let next = updatePlayer(s, pid, (pl) => {
    const lp = { ...pl.lp!, awakened: true };
    let { hp, maxHp } = pl;
    if (picks.includes(1)) lp.weian = 2;
    if (picks.includes(2)) {
      lp.xigu = false;
      lp.luanquan = true;
    }
    if (picks.includes(3)) {
      maxHp += 1;
      hp = Math.min(maxHp, hp + 1);
    }
    return { ...pl, lp, hp, maxHp };
  });
  const names = { 1: '强化【危安】', 2: '失去【戏骨】获得【乱权】', 3: '体力上限 +1 并回复 1 点体力' } as const;
  next = pushLog(next, `江青选择：${picks.map((k) => names[k]).join('；')}。`, 'system');
  return { ...next, phase: 'play', skillPrompt: null };
}

function processOffers(s: GameState): GameState {
  let next = s;
  while (next.skillPrompt?.type === 'lianmou') {
    const prompt = next.skillPrompt;
    const actor = prompt.queue[0];
    if (actor === undefined) return finishDraw(next, DRAW_PER_TURN + prompt.bonus);
    const p = next.players[actor];
    if (p.isHuman && p.alive) return next;
    // 演示局按座位选择；身份场按阵营支持。隐藏身份仍使用工程原有电脑策略。
    const accept = p.alive && (next.mode === 'demo6' ? actor % 2 === 1 : allied(next,actor,prompt.source));
    next = offer(next, accept);
  }
  return next;
}

function offer(s: GameState, accept: boolean): GameState {
  const prompt = s.skillPrompt;
  if (prompt?.type !== 'lianmou' || !prompt.queue.length) return s;
  const actor = prompt.queue[0];
  let next = accept ? updatePlayer(s, actor, p => ({ ...p, meng: true })) : s;
  next = pushLog(next, `${nameOf(next, actor)} ${accept ? `令 ${nameOf(next, prompt.source)} 多摸一张牌，获得“盟”` : '不参与【联谋】'}。`, 'system');
  return { ...next, skillPrompt: { ...prompt, queue: prompt.queue.slice(1), bonus: prompt.bonus + (accept ? 1 : 0) } };
}

export function huidiUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'jiang' || !p.alive) return { ok: false, reason: '只有蒋介石可以发动【毁堤】' };
  if (p.huidiUsed) return { ok: false, reason: '本局已发动限定技【毁堤】' };
  if (s.phase !== 'play' || s.turn !== pid) return { ok: false, reason: '只能在你的出牌阶段发动' };
  return { ok: true };
}

type TargetPrompt = Extract<SkillPrompt, { type: 'target' }>;

/** 无视距离及人数限制，保留牌的作用条件。响应打出不经过此入口。 */
export function skillTargetOptions(s: GameState): number[] {
  const pr = s.skillPrompt;
  if (pr?.type !== 'target') return [];
  if (pr.operation === 'remove') return pr.targets.filter(id => s.players[id].alive);
  return s.players.filter(p => {
    if (!p.alive || pr.targets.includes(p.id)) return false;
    const k = pr.card.kind;
    if (k === 'tao' || pr.original.type === 'rescue') return p.hp < p.maxHp;
    if ((k === 'nanman' || k === 'wanjian') && p.lp?.xigu) return false;
    if (k === 'wuzhong' || k === 'jiu') return true;
    if (p.id === pr.source) return false;
    // 联谋豁免距离与目标数，卡牌自身的其他目标条件（如暗杀的体力条件）仍然生效
    if (k === 'ansha') return ['daili', 'wangyq'].includes(s.players[pr.source].charId) || p.hp >= s.players[pr.source].hp;
    return k === 'shun' || k === 'chai' ? cardCount(p) > 0 : true;
  }).map(p => p.id);
}

function startAllyTargets(s: GameState, source: number, card: Card, targets: number[], original: Pending): GameState {
  const queue = seatSequence(s, source).filter(id => s.players[id].meng);
  if (!queue.length) return s;
  return processTargetEdits({ ...s, phase: 'skill', pending: null, aim: null, skillPrompt: { type: 'target', source, queue, card, targets, original, operation: 'add', candidate: null } });
}

function modifiedTargets(s: GameState, pr: TargetPrompt, target: number | null): GameState {
  const actor = pr.queue[0];
  let next = s;
  let targets = pr.targets;
  if (target !== null) {
    targets = pr.operation === 'add' ? [...targets, target] : targets.filter(id => id !== target);
    next = pushLog(next, `${nameOf(next, actor)} 的“盟”令${cardLabel(pr.card)}${pr.operation === 'add' ? '增加' : '移除'}目标 ${nameOf(next, target)}。`, 'system');
  } else next = pushLog(next, `${nameOf(next, actor)} 保持${cardLabel(pr.card)}的目标不变。`, 'system');
  return { ...next, skillPrompt: { ...pr, queue: pr.queue.slice(1), targets, operation: 'add', candidate: null } };
}

function processTargetEdits(s: GameState): GameState {
  let next = s;
  while (next.skillPrompt?.type === 'target') {
    const pr = next.skillPrompt;
    const actor = pr.queue[0];
    if (actor === undefined) return finishTargetEdits(next, pr);
    if (!next.players[actor].alive) { next = modifiedTargets(next, pr, null); continue; }
    if (next.players[actor].isHuman) {
      if (!skillTargetOptions(next).length && pr.operation === 'add' && pr.targets.length) return { ...next, skillPrompt: { ...pr, operation: 'remove' } };
      return next;
    }
    const helpful = ['tao', 'jiu', 'wuzhong'].includes(pr.card.kind);
    const friendly = (pid: number) => pid === actor || (next.mode !== 'demo6' && allied(next,actor,pid));
    // 一次只做一项：有益牌加己方/减敌方，有害牌减己方/加敌方。
    let changed = false;
    for (const operation of (helpful ? ['add', 'remove'] : ['remove', 'add']) as ('add' | 'remove')[]) {
      const probe: TargetPrompt = { ...pr, operation };
      const options = skillTargetOptions({ ...next, skillPrompt: probe });
      const target = options.find(pid => helpful === (operation === 'add') ? friendly(pid) : !friendly(pid));
      if (target !== undefined) { next = modifiedTargets(next, probe, target); changed = true; break; }
    }
    if (!changed) next = modifiedTargets(next, pr, null);
  }
  return next;
}

function finishTargetEdits(s: GameState, pr: TargetPrompt): GameState {
  const pd = pr.original;
  const targets = pr.targets.filter(id => s.players[id].alive);
  const effects: Pending[] = pd.type === 'aoe' ? (targets.length ? [{ ...pd, queue: targets }] : []) : targets.map(target => {
    if (pd.type === 'duel') return { ...pd, target, cur: target };
    return { ...pd, target };
  });
  let next: GameState = { ...s, skillPrompt: null, phase: effects.length ? 'resolving' : 'play', pending: effects[0] ?? null, effectQueue: [...effects.slice(1), ...s.effectQueue], aim: targets.length ? { source: pr.source, target: targets[0], key: s.seq } : null, seq: s.seq + 1 };
  next = { ...next, table: next.table.map(t => t.card.id === pr.card.id ? { ...t, note: targets.length ? `→ ${targets.map(id => nameOf(next, id)).join('、')}` : '无目标' } : t) };
  return pushLog(next, targets.length ? `${cardLabel(pr.card)}最终目标：${targets.map(id => nameOf(next, id)).join('、')}。` : `${cardLabel(pr.card)}的目标已全部移除，此牌不产生效果。`, 'system');
}

export function reducer(s: GameState, a: Action): GameState {
  const next = dafen(s, purgeVirtual(reduceAll(s, a)));
  // 达奋可能令当前回合角色失去最后的体力
  return next.phase === 'play' && !next.players[next.turn].alive ? endTurn(next) : next;
}

/** 虚拟牌不进入弃牌堆、牌堆或“奸” */
function purgeVirtual(s: GameState): GameState {
  const v = (cs: Card[]) => cs.some((c) => c.virtual);
  if (!v(s.discard) && !v(s.deck) && !s.players.some((p) => v(p.jian ?? []))) return s;
  return { ...s, discard: s.discard.filter((c) => !c.virtual), deck: s.deck.filter((c) => !c.virtual), players: s.players.map((p) => (v(p.jian ?? []) ? { ...p, jian: p.jian!.filter((c) => !c.virtual) } : p)) };
}

function reduceAll(s: GameState, a: Action): GameState {
  let next = reduce(s, a);
  if (next.phase === 'pick' && next.pending?.type === 'take') {
    const p = next.pending;
    if (!next.players[p.target]?.alive || !next.players[p.source]?.alive || cardCount(next.players[p.target]) === 0) next = pushLog({ ...next, phase: 'play', pending: null, takeRequest: null }, '当前目标已无可处理的牌，继续结算。');
  }
  if (next.phase === 'play' && !next.effectQueue.length && next.rescueReturn) {
    next = processDying({ ...next, pending: next.rescueReturn.pending, effectQueue: next.rescueReturn.effectQueue, rescueReturn: null, phase: 'dying' });
  }
  if (next.phase === 'over') return { ...next, effectQueue: [], skillPrompt: null, rescueReturn: null };
  if (next.phase === 'play' && !next.pending && next.effectQueue.length) {
    const [pending, ...rest] = next.effectQueue;
    return { ...next, pending, effectQueue: rest, phase: 'resolving', aim: pending.type === 'aoe' && pending.queue.length ? { source: pending.source, target: pending.queue[0], targets: pending.queue, key: next.seq } : 'target' in pending && pending.target !== undefined ? { source: pending.source, target: pending.target, key: next.seq } : null, seq: next.seq + 1 };
  }
  if (next.phase === 'play' && !next.players[next.turn].alive) return endTurn(next);
  return next;
}

function reduce(s: GameState, a: Action): GameState {
  switch (a.type) {
    case 'USE_WANZUN': {
      if (!wanzunUsability(s, a.playerId).ok) return s;
      const source = a.playerId;
      const next = updatePlayer(s, source, p => ({ ...p, wanzunUsed: true }));
      const queue = seatSequence(next, source).filter(id => next.players[id].hp > next.players[source].hp);
      return processWanzun(pushLog({ ...next, phase: 'skill', skillPrompt: { type: 'wanzun', source, queue, count: 0, selectedId: null }, selectedCardId: null, selectedTargets: [] }, `${nameOf(s, source)} 发动【挽尊】。`, 'system'));
    }
    case 'WANZUN_SELECT': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'wanzun' || pr.queue[0] !== HUMAN || !ownedCard(s.players[HUMAN], a.cardId)) return s;
      return { ...s, skillPrompt: { ...pr, selectedId: pr.selectedId === a.cardId ? null : a.cardId } };
    }
    case 'WANZUN_CONFIRM': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'wanzun' || pr.queue[0] !== HUMAN || !pr.selectedId || !ownedCard(s.players[HUMAN], pr.selectedId)) return s;
      const next = moveToDeck(s, [{ playerId: HUMAN, cardId: pr.selectedId }], 'bottom');
      return processWanzun({ ...next, skillPrompt: { ...pr, queue: pr.queue.slice(1), count: pr.count + 1, selectedId: null } });
    }
    case 'CIYOU_CHOOSE': {
      const pr = s.skillPrompt;
      return s.phase === 'skill' && pr?.type === 'ciyou' && pr.source === HUMAN ? chooseCiyou(s, a.end) : s;
    }
    case 'CIYOU_MOVE': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'ciyou' || pr.source !== HUMAN || pr.stage !== 'order' || !Number.isInteger(a.index) || ![-1, 1].includes(a.direction)) return s;
      const j = a.index + a.direction;
      if (a.index < 0 || a.index >= pr.cards.length || j < 0 || j >= pr.cards.length) return s;
      const cards = [...pr.cards]; [cards[a.index], cards[j]] = [cards[j], cards[a.index]];
      return { ...s, skillPrompt: { ...pr, cards } };
    }
    case 'CIYOU_REORDER': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'ciyou' || pr.source !== HUMAN || pr.stage !== 'order') return s;
      const from = pr.cards.findIndex(c => c.id === a.cardId);
      const to = pr.cards.findIndex(c => c.id === a.targetId);
      if (from < 0 || to < 0 || from === to) return s;
      const cards = [...pr.cards];
      cards.splice(to, 0, cards.splice(from, 1)[0]);
      return { ...s, skillPrompt: { ...pr, cards } };
    }
    case 'CIYOU_CONFIRM': {
      const pr = s.skillPrompt;
      return s.phase === 'skill' && pr?.type === 'ciyou' && pr.source === HUMAN ? finishCiyou(s) : s;
    }
    case 'USE_HUIDI': {
      if (!huidiUsability(s, a.playerId).ok) return s;
      const next = updatePlayer(s, a.playerId, p => ({ ...p, huidiUsed: true }));
      return pushLog({ ...next, huidi: { source: a.playerId, floodRound: s.round + 1, aftermathRound: s.round + 2 } }, `${nameOf(s, a.playerId)} 发动限定技【毁堤】：第 ${s.round + 1} 轮【冲淹】，第 ${s.round + 2} 轮【余祸】。`, 'system');
    }
    case 'LIANMOU_OFFER':
      return s.phase === 'skill' && s.skillPrompt?.type === 'lianmou' && s.skillPrompt.queue[0] === HUMAN ? processOffers(offer(s, a.accept)) : s;
    case 'SKILL_MODE':
      return s.phase === 'skill' && s.skillPrompt?.type === 'target' && s.skillPrompt.queue[0] === HUMAN ? { ...s, skillPrompt: { ...s.skillPrompt, operation: a.operation, candidate: null } } : s;
    case 'SKILL_SELECT': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'target' || pr.queue[0] !== HUMAN || !skillTargetOptions(s).includes(a.playerId)) return s;
      return { ...s, skillPrompt: { ...pr, candidate: pr.candidate === a.playerId ? null : a.playerId } };
    }
    case 'SKILL_CONFIRM': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'target' || pr.queue[0] !== HUMAN || pr.candidate === null || !skillTargetOptions(s).includes(pr.candidate)) return s;
      return processTargetEdits(modifiedTargets(s, pr, pr.candidate));
    }
    case 'SKILL_PASS': {
      const pr = s.skillPrompt;
      return s.phase === 'skill' && pr?.type === 'target' && pr.queue[0] === HUMAN ? processTargetEdits(modifiedTargets(s, pr, null)) : s;
    }
    case 'FLOOD_KEEP': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'chongyan' || pr.playerId !== HUMAN || !s.players[HUMAN].meng) return s;
      const key = a.area === 'hand' ? 'keepHand' : 'keepEquip';
      const cards = a.area === 'hand' ? s.players[HUMAN].hand : equipList(s.players[HUMAN]);
      if (!cards.some(c => c.id === a.cardId)) return s;
      return { ...s, skillPrompt: { ...pr, [key]: pr[key] === a.cardId ? null : a.cardId } };
    }
    case 'FLOOD_CONFIRM': {
      const pr = s.skillPrompt;
      return s.phase === 'skill' && pr?.type === 'chongyan' && pr.playerId === HUMAN ? beginDraw(floodDiscard(s, HUMAN, pr.keepHand, pr.keepEquip)) : s;
    }
    case 'RESTART':
      return createGame(a.config);

    case 'SELECT_CARD': {
      if (s.wyq) {
        if (s.wyq.mode !== 'zhijian' || s.phase !== 'play' || s.turn !== HUMAN || !realHand(s.players[HUMAN]).some((c) => c.id === a.cardId)) return s;
        const on = s.wyq.cards.includes(a.cardId);
        if (!on && s.wyq.cards.length >= 2) return s;
        return { ...s, wyq: { ...s.wyq, cards: on ? s.wyq.cards.filter((id) => id !== a.cardId) : [...s.wyq.cards, a.cardId] } };
      }
      if (s.phase === 'respond') {
        return { ...s, selectedCardId: s.selectedCardId === a.cardId ? null : a.cardId };
      }
      if (s.phase !== 'play' || s.turn !== HUMAN) return s;
      if (s.inkCommit) return s;
      if (s.selectedCardId === a.cardId) return { ...s, selectedCardId: null, selectedTargets: [] };
      return { ...s, selectedCardId: a.cardId, selectedTargets: [] };
    }

    case 'TOGGLE_TARGET': {
      if (s.wyq) {
        const w = s.wyq;
        if (s.phase !== 'play' || s.turn !== HUMAN) return s;
        const pid = a.playerId;
        if (w.target === pid) return { ...s, wyq: { ...w, target: null } };
        if (w.mode === 'zhijian') return zhijianTargets(s, HUMAN).includes(pid) ? { ...s, wyq: { ...w, target: pid } } : s;
        if (w.from === null) return chujianFroms(s).includes(pid) ? { ...s, wyq: { ...w, from: pid } } : s;
        if (chujianTargets(s, HUMAN, w.from).includes(pid)) return { ...s, wyq: { ...w, target: pid } };
        if (pid === w.from) return { ...s, wyq: { ...w, from: null, target: null } };
        return s;
      }
      const c = selectedCard(s);
      if (!c || s.phase !== 'play') return s;
      if (inkHidden(s, HUMAN, c)) return s;
      if (!cardUsability(s, HUMAN, c).ok) return s;
      if (!legalTargets(s, HUMAN, c).includes(a.playerId)) return s;
      if (s.selectedTargets.includes(a.playerId)) return { ...s, selectedTargets: s.selectedTargets.filter((id) => id !== a.playerId) };
      const max = maxTargets(s, HUMAN, c);
      // 未满上限时追加；已满则替换最后选的目标
      const kept = s.selectedTargets.length >= max ? s.selectedTargets.slice(0, max - 1) : s.selectedTargets;
      return { ...s, selectedTargets: [...kept, a.playerId] };
    }

    case 'WEIAN': {
      const pd = s.pending;
      if (s.phase !== 'respond' || pd?.type !== 'sha' || !s.ask?.weian) return s;
      return useWeian(s, HUMAN, pd.source);
    }

    case 'FENGGONG_TOGGLE': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fenggong' || pr.source !== HUMAN) return s;
      const on = pr.picks.includes(a.pick);
      if (!on && pr.picks.length >= 2) return s;
      return { ...s, skillPrompt: { ...pr, picks: on ? pr.picks.filter((x) => x !== a.pick) : [...pr.picks, a.pick] } };
    }

    case 'FENGGONG_CONFIRM': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fenggong' || pr.source !== HUMAN || pr.picks.length !== 2) return s;
      return finishPrepare(applyFenggong(s, HUMAN, [...pr.picks].sort()));
    }

    case 'GUILU': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'guilu' || pr.source !== HUMAN) return s;
      const x = Math.max(0, Math.min(pr.max, Math.floor(a.x)));
      const lost = guiluLose({ ...s, skillPrompt: null, phase: 'play' }, HUMAN, x);
      // 扣到濒死时先结算濒死，救回后由 resume 继续准备阶段
      return lost.phase === 'dying' || lost.phase === 'over' || lost.prepareAfterDying || !lost.players[HUMAN].alive ? lost : finishPrepare(lost);
    }

    case 'GUILU_AS':
      return { ...s, guiluAs: a.as, selectedTargets: [] };

    case 'KAIGE': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'kaige' || pr.source !== HUMAN) return s;
      const back: GameState = { ...s, skillPrompt: null, phase: 'resolving' };
      return a.use ? doKaige(back, pr.source, pr.user, pr.target, pr.kind) : back;
    }

    case 'HUOMO_START': {
      if (!huomoUsability(s, a.playerId).ok) return s;
      const next = updatePlayer(s, a.playerId, (p) => ({ ...p, huomoPlay: true }));
      if (!s.players[a.playerId].isHuman) return aiHuomoPlay(next, a.playerId);
      return { ...next, phase: 'skill', skillPrompt: { type: 'huomo', source: a.playerId, when: 'play', target: null, picks: [] }, selectedCardId: null, selectedTargets: [] };
    }

    case 'HUOMO_TARGET': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'huomo' || pr.source !== HUMAN || !s.players[a.playerId]?.alive) return s;
      const x = Math.max(0, s.players[pr.source].hp);
      return { ...s, skillPrompt: { ...pr, target: pr.target === a.playerId ? null : a.playerId, picks: [], order: pr.when === 'prepare' ? s.deck.slice(0, x).map((c) => c.id) : undefined } };
    }

    case 'HUOMO_MOVE': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'huomo' || pr.source !== HUMAN || !pr.order) return s;
      const i = pr.order.indexOf(a.cardId);
      const j = i + a.dir;
      if (i < 0 || j < 0 || j >= pr.order.length) return s;
      const order = [...pr.order];
      [order[i], order[j]] = [order[j], order[i]];
      return { ...s, skillPrompt: { ...pr, order } };
    }

    case 'HUOMO_REORDER': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'huomo' || pr.source !== HUMAN || !pr.order) return s;
      const from = pr.order.indexOf(a.cardId);
      const to = pr.order.indexOf(a.targetId);
      if (from < 0 || to < 0 || from === to) return s;
      const order = [...pr.order];
      order.splice(to, 0, order.splice(from, 1)[0]);
      return { ...s, skillPrompt: { ...pr, order } };
    }

    case 'HUOMO_PICK': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'huomo' || pr.source !== HUMAN || pr.target === null) return s;
      if (pr.when === 'play') return huomoTakeable(s, pr.source, pr.target).some((c) => c.id === a.cardId) ? { ...s, skillPrompt: { ...pr, picks: pr.picks[0] === a.cardId ? [] : [a.cardId] } } : s;
      if (!huomoPool(s, pr.source, pr.target).some((c) => c.id === a.cardId)) return s;
      const on = pr.picks.includes(a.cardId);
      if (!on && pr.picks.length >= Math.max(0, s.players[pr.source].hp)) return s;
      return { ...s, skillPrompt: { ...pr, picks: on ? pr.picks.filter((x) => x !== a.cardId) : [...pr.picks, a.cardId] } };
    }

    case 'HUOMO_CONFIRM':
    case 'HUOMO_SKIP': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'huomo' || pr.source !== HUMAN) return s;
      let next: GameState = { ...s, skillPrompt: null, phase: 'play' };
      if (pr.when === 'prepare') {
        if (a.type === 'HUOMO_CONFIRM' && pr.target !== null) next = pollute(reorderTop(next, pr.order), pr.source, pr.target, pr.picks);
        return finishPrepare(next);
      }
      if (a.type === 'HUOMO_CONFIRM' && pr.target !== null && pr.picks.length) return huomoUse(next, pr.source, pr.target, pr.picks[0]);
      if (a.type === 'HUOMO_SKIP' && pr.target === null) next = updatePlayer(next, pr.source, (p) => ({ ...p, huomoPlay: false }));
      else if (pr.target !== null) next = pushLog(next, `${nameOf(s, pr.source)} 发动【活墨】，查看了 ${nameOf(s, pr.target)} 的手牌。`, 'system');
      return next;
    }

    case 'INK_REVEAL': {
      if (s.turn !== a.playerId || s.phase !== 'play' || s.inkCommit) return s;
      const c = s.players[a.playerId].hand.find((x) => x.id === a.cardId);
      if (!c || !inkHidden(s, a.playerId, c)) return s;
      return inkUse(s, a.playerId, c);
    }

    case 'INK_DYING': {
      if (dyingAsker(s) !== HUMAN || !s.dying) return s;
      const c = s.players[HUMAN].hand.find((x) => x.id === a.cardId);
      if (!c || !inkHidden(s, HUMAN, c)) return s;
      const shown = { ...c, ink: false };
      let next = updatePlayer(s, HUMAN, (p) => ({ ...p, hand: p.hand.map((x) => (x.id === c.id ? shown : x)) }));
      if (shown.kind === 'tao' || (shown.kind === 'jiu' && s.dying.victim === HUMAN)) return processDying(useTaoOnDying(pushLog(next, `${nameOf(s, HUMAN)} 使用墨水牌，明示为${cardLabel(shown)}。`), HUMAN, c.id));
      next = updatePlayer(next, HUMAN, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== c.id) }));
      return pushLog({ ...next, discard: [...next.discard, shown] }, `${nameOf(s, HUMAN)} 使用墨水牌，明示为${cardLabel(shown)}，无效。`);
    }

    case 'BANGZHU': {
      if (!bangzhuUsability(s, a.playerId).ok) return s;
      return doBangzhu(s, a.playerId);
    }

    case 'FUDI_CARD': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fudi' || pr.source !== HUMAN || !ownedCard(s.players[HUMAN], a.cardId)) return s;
      return { ...s, skillPrompt: { ...pr, cardId: pr.cardId === a.cardId ? null : a.cardId } };
    }

    case 'FUDI_TARGET': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fudi' || pr.source !== HUMAN || !fudiTargets(s, HUMAN).includes(a.playerId)) return s;
      return { ...s, skillPrompt: { ...pr, target: pr.target === a.playerId ? null : a.playerId } };
    }

    case 'FUDI_CONFIRM': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fudi' || pr.source !== HUMAN || pr.cardId === null || pr.target === null) return s;
      const next = doFudi({ ...s, skillPrompt: null, phase: 'play' }, HUMAN, pr.cardId, pr.target);
      return resume(next);
    }

    case 'FUDI_PASS': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'fudi' || pr.source !== HUMAN) return s;
      return resume({ ...s, skillPrompt: null, phase: 'play' });
    }

    case 'WYQ_MODE': {
      if (a.mode === null || s.wyq?.mode === a.mode) return { ...s, wyq: null, selectedCardId: null, selectedTargets: [] };
      const u = a.mode === 'zhijian' ? zhijianUsability(s, HUMAN) : chujianUsability(s, HUMAN);
      if (!u.ok) return s;
      return { ...s, wyq: { mode: a.mode, cards: [], from: null, target: null }, selectedCardId: null, selectedTargets: [] };
    }

    case 'WYQ_CONFIRM': {
      const w = s.wyq;
      if (!w || s.phase !== 'play' || s.turn !== HUMAN || w.target === null) return s;
      if (w.mode === 'zhijian') return w.cards.length ? { ...doZhijian(s, HUMAN, w.cards, w.target), wyq: null } : s;
      return w.from === null ? s : doChujian(s, HUMAN, w.from, w.target);
    }

    case 'AI_ZHIJIAN':
      if (s.turn !== a.playerId || s.phase !== 'play' || !zhijianUsability(s, a.playerId).ok) return s;
      return doZhijian(s, a.playerId, a.cardIds, a.target);

    case 'AI_CHUJIAN':
      if (s.turn !== a.playerId || s.phase !== 'play') return s;
      return doChujian(s, a.playerId, a.from, a.target);

    case 'SHOUXI': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'shouxi' || pr.target !== HUMAN) return s;
      let next: GameState = { ...s, skillPrompt: null, phase: 'play' };
      if (a.judge) next = startShouxi(next, pr.target, pr.source, pr.amount, pr.bySha);
      else next = applyDamage(pushLog(next, `${nameOf(next, HUMAN)} 不发动【受袭】。`), pr.target, pr.amount, pr.source, pr.bySha);
      return next.phase === 'play' ? resume(next) : next;
    }

    case 'JIANSWAP': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'jianswap' || pr.queue[0] !== HUMAN) return s;
      let cur = { ...pr, queue: pr.queue.slice(1) };
      let next: GameState = s;
      if (a.use && s.players[HUMAN].jian?.length) {
        const r = swapJudge(next, cur, HUMAN);
        next = r.state;
        cur = r.pr;
      }
      next = stepSwap({ ...next, skillPrompt: null, phase: 'play' }, cur);
      return next.phase === 'play' ? resume(next) : next;
    }

    case 'JIANBONUS': {
      const pr = s.skillPrompt;
      if (s.phase !== 'skill' || pr?.type !== 'jianbonus' || pr.source !== HUMAN) return s;
      let next: GameState = { ...s, skillPrompt: null, phase: 'play' };
      const n = a.use && next.players[pr.target].jian?.length ? 1 : 0;
      if (n) next = removeJian(next, pr.target, pr.source);
      next = anshaHit(next, pr.source, pr.target, 1 + n);
      return next.phase === 'play' ? resume(next) : next;
    }

    case 'TOGGLE_ANLIU': {
      if (!s.anliuMode && !anliuUsability(s, HUMAN).ok) return s;
      return { ...s, anliuMode: !s.anliuMode, selectedCardId: null, selectedTargets: [] };
    }

    case 'CANCEL_TARGET':
      return { ...s, selectedTargets: [] };

    case 'CANCEL':
      if (s.inkCommit) return { ...s, selectedTargets: [] };
      return { ...s, selectedCardId: null, selectedTargets: [], wyq: null };

    case 'PLAY': {
      if (!playButtonState(s).ok) return s;
      const c = selectedCard(s)!;
      return { ...humanOrAiPlay(s, HUMAN, c.id, s.selectedTargets, s.anliuMode), anliuMode: false, inkCommit: null, huomoFree: null };
    }

    case 'AI_PLAY':
      if (s.turn !== a.playerId || s.phase !== 'play') return s;
      return humanOrAiPlay(s, a.playerId, a.cardId, a.targets ?? (a.target === undefined ? undefined : [a.target]), a.anliu, a.as);

    case 'RESOLVE':
      if (s.phase !== 'resolving') return s;
      return resolve(s);

    case 'RESPOND': {
      const pd = s.pending;
      if (s.phase !== 'respond' || !pd || !s.ask) return s;
      let c = s.players[HUMAN].hand.find((x) => x.id === a.cardId);
      if (!c) return s;
      let s0 = s;
      if (inkHidden(s, HUMAN, c)) {
        // 墨水牌：先明示；不是需要的牌（或被附敌限制）则无效，置入弃牌堆，仍可继续响应
        const shown = c;
        s0 = updatePlayer(s, HUMAN, (p) => ({ ...p, hand: p.hand.map((x) => (x.id === shown.id ? { ...x, ink: false } : x)) }));
        c = { ...c, ink: false };
        const against = respondAgainst(s0);
        if (c.kind !== s.ask.need || (against !== null && fudiBlocked(s0, HUMAN, against, c.kind))) {
          s0 = updatePlayer(s0, HUMAN, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== shown.id) }));
          // 选了墨水牌就不能再改用正确的牌：此次响应失败
          return reduce(pushLog({ ...s0, discard: [...s0.discard, c], selectedCardId: null }, `${nameOf(s, HUMAN)} 打出墨水牌，明示为${cardLabel(c)}，不是需要的牌，响应失败。`), { type: 'GIVE_UP' });
        }
        s0 = pushLog(s0, `${nameOf(s, HUMAN)} 打出墨水牌，明示为${cardLabel(c)}。`);
      }
      if (c.kind !== s.ask.need) return s;
      const base: GameState = { ...s0, ask: null, selectedCardId: null };
      if (pd.type === 'sha') return playCard(base, HUMAN, c.id, { type: 'shan', source: pd.source, target: HUMAN }, '响应');
      if (pd.type === 'aoe') return stepAoe(respondCard(base, HUMAN, c.id, CARD_DEFS[pd.kind].name), pd);
      if (pd.type === 'duel') return stepDuel(respondCard(base, HUMAN, c.id, '决斗'), { ...pd, cur: pd.cur === pd.source ? pd.target : pd.source });
      return s;
    }

    case 'GIVE_UP': {
      const pd = s.pending;
      if (s.phase !== 'respond' || !pd) return s;
      let next: GameState = { ...s, phase: 'play', ask: null, selectedCardId: null };
      next = pushLog(next, `${nameOf(next, HUMAN)} 放弃响应。`);
      if (pd.type === 'sha') return damage({ ...next, pending: null }, HUMAN, pd.dmg, pd.source, true);
      if (pd.type === 'aoe') {
        const entersDying = next.mode !== 'demo6' && next.players[HUMAN].hp - 1 <= 0;
        next = damage({ ...next, pending: pd }, HUMAN, 1, pd.source);
        return entersDying || next.phase !== 'play' ? next : stepAoe(next, pd);
      }
      if (pd.type === 'duel') return damage({ ...next, pending: null }, HUMAN, 1, pd.cur === pd.source ? pd.target : pd.source);
      return s;
    }

    case 'MIRROR_JUDGE': {
      const pd = s.pending;
      if (s.phase !== 'respond' || !pd || !s.ask?.mirror) return s;
      const j = judge(s, HUMAN, '护心镜');
      let next: GameState = j.state;
      if (!(j.card && isRed(j.card.suit))) {
        if (j.card) next = pushLog(next, '【护心镜】判定为黑色，未能生效。');
        return { ...next, ask: { ...s.ask, mirror: false, text: s.ask.text.replace('可发动【护心镜】判定，或', '') } };
      }
      next = pushLog({ ...next, ask: null, selectedCardId: null }, `【护心镜】判定为红色，视为 ${nameOf(next, HUMAN)} 打出了【闪】。`);
      if (pd.type === 'aoe') return stepAoe(next, pd);
      return { ...next, pending: null, phase: 'play' };
    }

    case 'PICK_CARD': {
      const pd = s.pending;
      if (s.phase !== 'pick' || pd?.type !== 'take' || pd.source !== HUMAN || !s.takeRequest || a.requestId !== s.takeRequest.id || a.revision !== s.takeRequest.revision) return s;
      return takeCard(s, pd, a.area, a.slot);
    }

    case 'DYING_SAVE': {
      if (dyingAsker(s) !== HUMAN) return s;
      const tao = s.players[HUMAN].hand.find((c) => c.kind === 'tao');
      if (!tao) return s;
      return processDying(useTaoOnDying(s, HUMAN, tao.id));
    }

    case 'DYING_JIU': {
      if (dyingAsker(s) !== HUMAN || s.dying?.victim !== HUMAN) return s;
      const jiu = s.players[HUMAN].hand.find((c) => c.kind === 'jiu');
      if (!jiu) return s;
      return processDying(useTaoOnDying(s, HUMAN, jiu.id));
    }

    case 'DYING_PASS': {
      if (dyingAsker(s) !== HUMAN || !s.dying) return s;
      return processDying({ ...s, dying: { ...s.dying, queue: s.dying.queue.slice(1) } });
    }

    case 'END_TURN': {
      if (s.phase !== 'play') return s;
      if (s.inkCommit) return s;
      if (s.wyq) s = { ...s, wyq: null };
      const need = discardNeed(s);
      if (s.players[s.turn].isHuman && need > 0) {
        const p = s.players[HUMAN];
        const next: GameState = { ...s, phase: 'discard', discardSel: [], selectedCardId: null, selectedTargets: [] };
        return pushLog(next, `${nameOf(s, HUMAN)} 进入弃牌阶段：手牌 ${realHand(p).length} 张，体力 ${p.hp}，需弃置 ${need} 张。`, 'system');
      }
      return endTurn(s);
    }

    case 'TOGGLE_DISCARD': {
      if (s.phase !== 'discard') return s;
      const dc = realHand(s.players[HUMAN]).find((c) => c.id === a.cardId);
      if (!dc || (dc.ink && s.players[HUMAN].charId === 'shinji')) return s;
      if (s.discardSel.includes(a.cardId)) return { ...s, discardSel: s.discardSel.filter((id) => id !== a.cardId) };
      if (s.discardSel.length >= discardNeed(s, HUMAN)) return s;
      return { ...s, discardSel: [...s.discardSel, a.cardId] };
    }

    case 'CLEAR_DISCARD':
      return s.phase === 'discard' ? { ...s, discardSel: [] } : s;

    case 'CONFIRM_DISCARD': {
      if (s.phase !== 'discard' || s.discardSel.length !== discardNeed(s, HUMAN)) return s;
      return endTurn(discardCards({ ...s, phase: 'play' }, HUMAN, s.discardSel));
    }
  }
}

function humanOrAiPlay(s: GameState, pid: number, cardId: string, chosen?: number[], anliu = false, as?: 'ansha' | 'juedou'): GameState {
  if (guiluActive(s, pid)) return maybeKaige(s, playConverted(s, pid, cardId, as ?? s.guiluAs ?? 'ansha', chosen?.[0]));
  return maybeKaige(s, humanOrAiPlayRaw(s, pid, cardId, chosen, anliu));
}

function humanOrAiPlayRaw(s: GameState, pid: number, cardId: string, chosen?: number[], anliu = false): GameState {
  const real = s.players[pid].hand.find((x) => x.id === cardId);
  if (anliu || real?.kind === 'ansha') {
    const played = playAnsha(s, pid, cardId, chosen ?? [], anliu);
    // 蒋介石使用暗杀时同样触发“盟”的目标调整
    if (played === s || !real || s.players[pid].charId !== 'jiang' || played.pending?.type !== 'ansha') return played;
    return startAllyTargets(played, pid, { ...real, kind: 'ansha' }, [played.pending.target], played.pending);
  }
  const target = chosen?.[0];
  const c = s.players[pid].hand.find(x => x.id === cardId);
  const next = directPlay(s, pid, cardId, target);
  if (next === s || !c || s.players[pid].charId !== 'jiang' || !next.pending || CARD_DEFS[c.kind].equip) return next;
  const pd = next.pending;
  const targets = pd.type === 'aoe' ? pd.queue : 'target' in pd && pd.target !== undefined ? [pd.target] : [pid];
  return startAllyTargets(next, pid, c, targets, pd);
}

function directPlay(s: GameState, pid: number, cardId: string, target?: number): GameState {
  const c = s.players[pid].hand.find((x) => x.id === cardId);
  if (!c || !cardUsability(s, pid, c).ok) return s;
  const who = nameOf(s, pid);
  switch (c.kind) {
    case 'sha': {
      if (target === undefined || !legalTargets(s, pid, c).includes(target)) return s;
      const dmg = 1 + (s.players[pid].drunk || 0);
      let next = pushLog(s, `${who} 对 ${nameOf(s, target)} 使用【杀】${dmg > 1 ? '（酒）' : ''}。`);
      next = updatePlayer(next, pid, (p) => ({ ...p, drunk: 0 }));
      next = { ...next, shaUsed: hengmei(s, pid, c) ? s.shaUsed : true, shaTimes: hengmei(s, pid, c) ? s.shaTimes : (s.shaTimes ?? 0) + 1, aim: { source: pid, target, key: next.seq } };
      return playCard(next, pid, c.id, { type: 'sha', source: pid, target, dmg, black: !isRed(c.suit) }, `→ ${nameOf(s, target)}`);
    }
    case 'jiu': {
      const next = hengmei(s, pid, c) ? s : updatePlayer(s, pid, (p) => ({ ...p, jiuUsed: true }));
      return playCard(next, pid, c.id, { type: 'jiu', source: pid }, '');
    }
    case 'juedou':
    case 'chai':
    case 'shun': {
      if (target === undefined || !legalTargets(s, pid, c).includes(target)) return s;
      let next = pushLog(s, `${who} 对 ${nameOf(s, target)} 使用${cardLabel(c)}。`);
      next = { ...next, aim: { source: pid, target, key: next.seq } };
      const pd: Pending = c.kind === 'juedou' ? { type: 'duel', source: pid, target, cur: target } : { type: 'take', mode: c.kind, source: pid, target };
      return playCard(next, pid, c.id, pd, `→ ${nameOf(s, target)}`);
    }
    case 'nanman':
    case 'wanjian': {
      // 【戏骨】：不成为帮派火并与枪林弹雨的目标
      const queue = aoeTargets(s,pid,c.kind);
      let next = pushLog(s, `${who} 使用${cardLabel(c)}。`);
      // 群体锦囊：同时向所有目标画出指向光束
      if (queue.length) next = { ...next, aim: { source: pid, target: queue[0], targets: queue, key: next.seq } };
      return playCard(next, pid, c.id, { type: 'aoe', kind: c.kind, source: pid, queue }, '→ 所有其他角色');
    }
    case 'tao':
      return playCard(s, pid, c.id, { type: 'tao', source: pid }, '');
    case 'wuzhong':
      return playCard(s, pid, c.id, { type: 'wuzhong', source: pid }, '');
    default:
      return equipCard(s, pid, c);
  }
}

/** 使用【暗杀】（实体牌或戴笠【暗流】转化）：可指定多名目标时依次结算 */
function playAnsha(s: GameState, pid: number, cardId: string, targets: number[], anliu: boolean): GameState {
  const real = s.players[pid].hand.find((x) => x.id === cardId);
  if (!real) return s;
  if (anliu && !anliuUsability(s, pid).ok) return s;
  const virt: Card = { ...real, kind: 'ansha' };
  if (!anliu && !cardUsability(s, pid, virt).ok) return s;
  const legal = legalTargets(s, pid, virt);
  const picked = [...new Set(targets)].filter((t) => legal.includes(t)).slice(0, maxTargets(s, pid, virt));
  if (!picked.length) return s;
  const who = nameOf(s, pid);
  const names = picked.map((t) => nameOf(s, t)).join('、');
  let next = anliu ? updatePlayer(s, pid, (p) => ({ ...p, anliuUsed: true })) : s;
  next = pushLog(next, anliu ? `${who} 发动【暗流】，将${cardLabel(real)}当作【暗杀】对 ${names} 使用。` : `${who} 对 ${names} 使用【暗杀】。`);
  next = { ...next, aim: { source: pid, target: picked[0], targets: picked, key: next.seq } };
  const [first, ...rest] = picked.map((target): Pending => ({ type: 'ansha', source: pid, target }));
  next = playCard(next, pid, real.id, first, `${anliu ? '暗流·暗杀 ' : ''}→ ${names}`);
  return { ...next, effectQueue: [...rest, ...next.effectQueue] };
}

/* ---------- 汪精卫：归路、朝措、慨歌 ---------- */

/** 本回合还在【归路】转化期：出牌阶段的前 x 张牌视为暗杀或决斗 */
export function guiluActive(s: GameState, pid: number): boolean {
  const w = s.players[pid]?.wjw;
  return !!w && s.turn === pid && s.phase === 'play' && w.mission !== 'fail' && w.converted < w.lost;
}

function guiluLose(s: GameState, pid: number, x: number): GameState {
  if (x <= 0) return pushLog(s, `${nameOf(s, pid)} 的【归路】：本回合不失去体力。`, 'system');
  let next = updatePlayer(s, pid, (p) => ({ ...p, hp: p.hp - x, wjw: { ...p.wjw!, lost: x } }));
  next = { ...next, hurt: { playerId: pid, key: next.seq, amount: x }, seq: next.seq + 1 };
  next = pushLog(next, `${nameOf(s, pid)} 发动【归路】，失去 ${x} 点体力（${Math.max(0, next.players[pid].hp)}/${next.players[pid].maxHp}）：出牌阶段的前 ${x} 张牌视为【暗杀】或【决斗】。`, 'system');
  if (next.players[pid].hp > 0) return next;
  // 体力扣到 0 即进入濒死：朝措未定时任务失败，体力回复至 1 点（失去归路，本回合不再转化），照常继续本回合
  if (next.players[pid].wjw?.mission === 'pending') return chaocuoEnd(next, pid, 'fail', '进入濒死状态');
  if (next.mode === 'demo6') return kill(next, pid, pid);
  const n = next.players.length;
  const queue = Array.from({ length: n }, (_, i) => (next.turn + i) % n).filter((i) => next.players[i].alive);
  next = pushLog({ ...next, dying: { victim: pid, source: pid, queue }, phase: 'dying', prepareAfterDying: true }, `${nameOf(next, pid)} 进入濒死状态，需要 ${1 - next.players[pid].hp} 个【桃】。`, 'hurt');
  return processDying(next);
}

/** 电脑归路：任务未定时，体力充裕才失去 1 点 */
function aiGuiluX(s: GameState, pid: number): number {
  const p = s.players[pid];
  return p.wjw?.mission === 'pending' && p.hp >= 3 && realHand(p).length >= 1 ? 1 : 0;
}

/** 归路转化：把一张手牌当作暗杀或决斗使用 */
function playConverted(s: GameState, pid: number, cardId: string, kind: 'ansha' | 'juedou', target?: number): GameState {
  const real = s.players[pid].hand.find((x) => x.id === cardId);
  if (!real || target === undefined) return s;
  const virt: Card = { ...real, kind, converted: true };
  if (!cardUsability(s, pid, virt).ok || !legalTargets(s, pid, virt).includes(target)) return s;
  let next = updatePlayer(s, pid, (p) => ({ ...p, wjw: { ...p.wjw!, converted: p.wjw!.converted + 1 } }));
  next = pushLog(next, `${nameOf(s, pid)} 的【归路】：将${cardLabel(real)}当作${cardLabel(virt)}对 ${nameOf(s, target)} 使用。`);
  next = { ...next, aim: { source: pid, target, key: next.seq }, selectedTargets: [] };
  const pd: Pending = kind === 'ansha' ? { type: 'ansha', source: pid, target } : { type: 'duel', source: pid, target, cur: target };
  return playCard(next, pid, real.id, pd, `归路·${CARD_DEFS[kind].name} → ${nameOf(s, target)}`);
}

/** 朝措：自己回合内伤害一达到 x 就立刻计入；第 2 次达成立刻成功（没造成伤害不算达成，x 为 0 时有伤害即达成） */
function chaocuoHit(s: GameState, pid: number): GameState {
  const w = s.players[pid].wjw!;
  if (w.mission !== 'pending' || s.turn !== pid || w.hitThisTurn || w.dealt <= 0 || w.dealt < w.lost) return s;
  const hitStreak = w.hitStreak + 1;
  const next = updatePlayer(s, pid, (p) => ({ ...p, wjw: { ...p.wjw!, hitThisTurn: true, hitStreak, missStreak: 0 } }));
  if (hitStreak >= 2) return chaocuoEnd(next, pid, 'success', '连续两回合达成');
  return pushLog(next, `${nameOf(s, pid)} 的【朝措】：本回合已造成 ${w.dealt} 点伤害，达成 ${hitStreak}/2。`, 'system');
}

/** 朝措：回合结束时，本回合没达成则连续达成清零；没造成伤害计一次落空，连续两次失败 */
function chaocuoTurn(s: GameState, pid: number): GameState {
  const w = s.players[pid].wjw!;
  const miss = w.dealt === 0;
  const hitStreak = w.hitThisTurn ? w.hitStreak : 0;
  const missStreak = miss ? w.missStreak + 1 : 0;
  const next = updatePlayer(s, pid, (p) => ({ ...p, wjw: { ...p.wjw!, hitStreak, missStreak } }));
  if (missStreak >= 2) return chaocuoEnd(next, pid, 'fail', '连续两回合没有造成伤害');
  return next;
}

function chaocuoEnd(s: GameState, pid: number, result: 'success' | 'fail', why: string): GameState {
  let next = updatePlayer(s, pid, (p) => {
    const maxHp = result === 'success' ? Math.max(1, p.maxHp - 1) : p.maxHp;
    // 失败：体力回复至 1 点（已高于 1 点则不变），失去【归路】
    const hp = result === 'fail' ? Math.max(1, p.hp) : Math.min(p.hp, maxHp);
    return { ...p, maxHp, hp, wjw: { ...p.wjw!, mission: result } };
  });
  if (result === 'success') next = draw(next, pid, 2);
  next = pushLog(next, result === 'success' ? `${nameOf(s, pid)} 的任务【朝措】成功（${why}）：体力上限 −1，摸两张牌，获得【慨歌】。` : `${nameOf(s, pid)} 的任务【朝措】失败（${why}）：体力回复至 1 点，失去【归路】。`, 'system');
  return next;
}

/** 慨歌：其他角色用牌指定目标后，汪精卫可用手里的同名牌也对该目标使用（不限距离，插入结算），然后摸一张 */
const KAIGE_KIND: Partial<Record<Pending['type'], CardKind>> = { sha: 'sha', ansha: 'ansha', duel: 'juedou' };
function maybeKaige(prev: GameState, next: GameState): GameState {
  const pd = next.pending;
  if (next === prev || !pd || next.phase !== 'resolving' || !('target' in pd) || pd.target === undefined) return next;
  const kind = pd.type === 'take' ? pd.mode : KAIGE_KIND[pd.type];
  if (!kind) return next;
  const user = pd.source;
  const target = pd.target;
  const w = next.players.find((p) => p.alive && p.wjw?.mission === 'success' && !p.wjw.kaigeUsed && p.id !== user);
  if (!w || target === w.id || !next.players[target]?.alive) return next;
  if (!kaigeCard(next, w.id, kind)) return next;
  if ((kind === 'chai' || kind === 'shun') && cardCount(next.players[target]) === 0) return next;
  if (w.isHuman) return { ...next, phase: 'skill', skillPrompt: { type: 'kaige', source: w.id, user, target, kind } };
  // 电脑：目标是敌人时才跟进
  if (!aiEnemies(next, w).some((e) => e.id === target)) return next;
  return doKaige(next, w.id, user, target, kind);
}

function kaigeCard(s: GameState, wid: number, kind: CardKind): Card | undefined {
  return realHand(s.players[wid]).find((c) => c.kind === kind && !inkHidden(s, wid, c));
}

function doKaige(s: GameState, wid: number, user: number, target: number, kind: CardKind): GameState {
  const card = kaigeCard(s, wid, kind);
  if (!card) return s;
  let next = updatePlayer(s, wid, (p) => ({ ...p, hand: p.hand.filter((c) => c.id !== card.id), wjw: { ...p.wjw!, kaigeUsed: true } }));
  next = { ...next, table: [...next.table, { card, from: wid, seq: next.seq, note: `慨歌 → ${nameOf(s, target)}` }], seq: next.seq + 1 };
  const pd: Pending =
    kind === 'sha' ? { type: 'sha', source: wid, target, dmg: 1, black: !isRed(card.suit) } :
    kind === 'ansha' ? { type: 'ansha', source: wid, target } :
    kind === 'juedou' ? { type: 'duel', source: wid, target, cur: target } :
    { type: 'take', mode: kind as 'chai' | 'shun', source: wid, target };
  // 插入结算：汪精卫的牌先结算，原来的牌随后继续
  const original = next.pending;
  next = { ...next, pending: pd, phase: 'resolving', effectQueue: original ? [original, ...next.effectQueue] : next.effectQueue, aim: { source: wid, target, key: next.seq }, seq: next.seq + 1 };
  next = pushLog(next, `${nameOf(s, wid)} 发动【慨歌】：跟随 ${nameOf(s, user)}，也对 ${nameOf(s, target)} 使用${cardLabel(card)}（插入结算）。`, 'system');
  return draw(next, wid, 1);
}

/* ---------- 伊格伸治：活墨、达奋、墨水牌、伸治背包 ---------- */

const shinjiAlive = (s: GameState) => s.players.some((p) => p.charId === 'shinji' && p.alive);

/** 此牌对该角色是否“看不清”：伸治能看清墨水牌 */
export function inkHidden(s: GameState, pid: number, c: Card): boolean {
  return !!c.ink && s.players[pid]?.charId !== 'shinji';
}

/** 该角色自己看得清的手牌（电脑据此决策） */
function knownHand(s: GameState, pid: number): Card[] {
  return realHand(s.players[pid]).filter((c) => !inkHidden(s, pid, c));
}

/** 受到伤害时揭示手牌中的墨水牌 */
function revealInk(s: GameState, pid: number): GameState {
  const p = s.players[pid];
  const n = p.hand.filter((c) => c.ink).length;
  if (!n) return s;
  const next = updatePlayer(s, pid, (pl) => ({ ...pl, hand: pl.hand.map((c) => (c.ink ? { ...c, ink: false } : c)) }));
  return pushLog(next, `${nameOf(s, pid)} 受到伤害，揭示了手牌中的 ${n} 张墨水牌。`, 'system');
}

/** 电脑没有可用的响应牌时，拿一张墨水牌去赌：明示后不是需要的牌就作废 */
function aiInkGamble(s: GameState, pid: number, need: CardKind): { state: GameState; card?: Card } {
  const ink = s.players[pid].hand.find((c) => inkHidden(s, pid, c));
  if (!ink) return { state: s };
  const shown = { ...ink, ink: false };
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.map((c) => (c.id === ink.id ? shown : c)) }));
  if (shown.kind === need) return { state: pushLog(next, `${nameOf(s, pid)} 打出墨水牌，明示为${cardLabel(shown)}。`), card: shown };
  next = updatePlayer(next, pid, (p) => ({ ...p, hand: p.hand.filter((c) => c.id !== ink.id) }));
  return { state: pushLog({ ...next, discard: [...next.discard, shown] }, `${nameOf(s, pid)} 打出墨水牌，明示为${cardLabel(shown)}，不是需要的牌，无效。`) };
}

/** 出牌阶段使用墨水牌：明示后能用就必须使用，不能用则作废 */
function inkUse(s: GameState, pid: number, c: Card): GameState {
  const shown = { ...c, ink: false };
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.map((x) => (x.id === c.id ? shown : x)) }));
  const u = cardUsability(next, pid, shown);
  const needT = CARD_DEFS[shown.kind].needsTarget;
  const legal = needT ? legalTargets(next, pid, shown) : [];
  if (!u.ok || shown.kind === 'shan' || (needT && !legal.length)) {
    next = updatePlayer(next, pid, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== c.id) }));
    return pushLog({ ...next, discard: [...next.discard, shown], selectedCardId: null, selectedTargets: [] }, `${nameOf(s, pid)} 使用墨水牌，明示为${cardLabel(shown)}，此时不能使用，无效。`);
  }
  next = pushLog(next, `${nameOf(s, pid)} 使用墨水牌，明示为${cardLabel(shown)}。`);
  if (!needT) return { ...humanOrAiPlay(next, pid, c.id), inkCommit: null };
  if (next.players[pid].isHuman) return { ...next, selectedCardId: c.id, selectedTargets: [], inkCommit: c.id };
  const foes = new Set(aiEnemies(next, next.players[pid]).map((p) => p.id));
  const t = legal.find((id) => foes.has(id)) ?? legal[0];
  return humanOrAiPlay(next, pid, c.id, [t]);
}

export function huomoUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'shinji') return { ok: false, reason: '没有此技能' };
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '只能在出牌阶段发动' };
  if (p.huomoPlay) return { ok: false, reason: '本回合出牌阶段已发动过【活墨】' };
  if (p.hp <= 0) return { ok: false, reason: '体力为 0，无法观看牌' };
  return { ok: true };
}

/** 起笔：按玩家调换后的顺序重排牌堆顶 */
function reorderTop(s: GameState, order?: string[]): GameState {
  if (!order?.length) return s;
  const top = order.map((id) => s.deck.find((c) => c.id === id)).filter((c): c is Card => !!c);
  if (top.length !== order.length) return s;
  const rest = s.deck.filter((c) => !order.includes(c.id));
  return { ...s, deck: [...top, ...rest] };
}

/** 活墨：目标手牌中伸治此刻能使用的墨水牌（不限距离与次数） */
export function huomoTakeable(s: GameState, source: number, target: number): Card[] {
  return realHand(s.players[target]).filter((c) => {
    if (!c.ink) return false;
    const probe: GameState = { ...s, phase: 'play', skillPrompt: null, huomoFree: c.id, players: s.players.map((p) => (p.id === source ? { ...p, hand: [...p.hand, c] } : p)) };
    if (!cardUsability(probe, source, c).ok || c.kind === 'shan') return false;
    return !CARD_DEFS[c.kind].needsTarget || legalTargets(probe, source, c).length > 0;
  });
}

/** 活墨：取来目标的一张墨水牌由伸治使用（不限距离与次数）；需要目标的，本人须当场选目标 */
function huomoUse(s: GameState, pid: number, target: number, cardId: string): GameState {
  const c = huomoTakeable(s, pid, target).find((x) => x.id === cardId);
  if (!c) return s;
  let next = updatePlayer(s, target, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== c.id) }));
  next = updatePlayer(next, pid, (p) => ({ ...p, hand: [...p.hand, c] }));
  next = pushLog({ ...next, huomoFree: c.id }, `${nameOf(s, pid)} 发动【活墨】，查看 ${nameOf(s, target)} 的手牌，使用其中的墨水牌${cardLabel(c)}。`, 'system');
  if (!CARD_DEFS[c.kind].needsTarget) return { ...humanOrAiPlay(next, pid, c.id), huomoFree: null };
  if (next.players[pid].isHuman) return { ...next, selectedCardId: c.id, selectedTargets: [], inkCommit: c.id };
  const legal = legalTargets(next, pid, c);
  const foes = new Set(aiEnemies(next, next.players[pid]).map((p) => p.id));
  const t = legal.find((id) => foes.has(id)) ?? legal[0];
  return { ...humanOrAiPlay(next, pid, c.id, [t]), huomoFree: null };
}

/** 电脑活墨：找敌人手里能拿来对付敌人的墨水牌 */
function aiHuomoPlay(s: GameState, pid: number): GameState {
  const me = s.players[pid];
  const rank: Partial<Record<CardKind, number>> = { ansha: 0, sha: 1, juedou: 2, chai: 3, shun: 4, tao: 5, wuzhong: 6 };
  let best: { t: number; c: Card } | null = null;
  for (const p of s.players) {
    if (!p.alive || p.id === pid) continue;
    for (const c of huomoTakeable(s, pid, p.id)) {
      if (c.kind === 'tao' && me.hp >= me.maxHp) continue;
      if (!best || (rank[c.kind] ?? 9) < (rank[best.c.kind] ?? 9)) best = { t: p.id, c };
    }
  }
  return best ? huomoUse(s, pid, best.t, best.c.id) : s;
}

/** 起笔可选的牌：目标的手牌 + 牌堆顶 x 张（x 为伸治的体力值） */
export function huomoPool(s: GameState, source: number, target: number): Card[] {
  const x = Math.max(0, s.players[source].hp);
  return [...realHand(s.players[target]), ...s.deck.slice(0, x)];
}

function pollute(s: GameState, source: number, target: number, ids: string[]): GameState {
  const x = Math.max(0, s.players[source].hp);
  const pool = new Set(huomoPool(s, source, target).map((c) => c.id));
  const pick = new Set(ids.filter((id) => pool.has(id)).slice(0, x));
  const mark = (c: Card) => (pick.has(c.id) ? { ...c, ink: true } : c);
  let next = updatePlayer(s, target, (p) => ({ ...p, hand: p.hand.map(mark) }));
  next = { ...next, deck: next.deck.map((c, i) => (i < x ? mark(c) : c)) };
  const inHand = s.players[target].hand.filter((c) => pick.has(c.id)).length;
  const onDeck = pick.size - inHand;
  next = { ...next, aim: { source, target, key: next.seq }, seq: next.seq + 1 };
  return pushLog(next, `${nameOf(s, source)} 发动【活墨】，观看 ${nameOf(s, target)} 的手牌与牌堆顶 ${x} 张牌，污染了${inHand ? ` ${nameOf(s, target)} 的 ${inHand} 张手牌` : ''}${inHand && onDeck ? '和' : ''}${onDeck ? ` 牌堆顶的 ${onDeck} 张牌` : ''}${pick.size ? '' : ' 0 张牌'}。`, 'system');
}

/** 电脑活墨：挑手牌最多的敌人，优先污染其桃、闪、杀 */
function aiHuomo(s: GameState, pid: number): GameState {
  const me = s.players[pid];
  const x = Math.max(0, me.hp);
  const foe = aiEnemies(s, me).filter((p) => realHand(p).some((c) => !c.ink)).sort((a, b) => realHand(b).length - realHand(a).length)[0];
  if (!foe || !x) return s;
  const rank: Partial<Record<CardKind, number>> = { tao: 0, shan: 1, sha: 2, jiu: 3, wuzhong: 4 };
  const picks = realHand(foe).filter((c) => !c.ink).sort((a, b) => (rank[a.kind] ?? 5) - (rank[b.kind] ?? 5)).slice(0, x).map((c) => c.id);
  return pollute(s, pid, foe.id, picks);
}

/** 达奋：其他角色非因使用或打出而弃置墨水牌时失去 1 点体力；进入弃牌堆与公共区的牌都洗去墨水 */
function dafen(prev: GameState, next: GameState): GameState {
  const inky = (cs: Card[]) => cs.some((c) => c.ink);
  if (!inky(next.discard) && !next.table.some((t) => t.card.ink)) return next;
  let out = next;
  if (shinjiAlive(next) && next.discard !== prev.discard) {
    const before = new Set(prev.discard.map((c) => c.id));
    for (const p of prev.players) {
      if (p.charId === 'shinji' || !next.players[p.id].alive) continue;
      const ink = new Set(p.hand.filter((c) => c.ink).map((c) => c.id));
      const n = next.discard.filter((c) => c.ink && ink.has(c.id) && !before.has(c.id)).length;
      if (!n) continue;
      out = updatePlayer(out, p.id, (pl) => ({ ...pl, hp: pl.hp - n }));
      out = pushLog(out, `伊格伸治的【达奋】：${nameOf(out, p.id)} 弃置了 ${n} 张墨水牌，失去 ${n} 点体力（${Math.max(0, out.players[p.id].hp)}/${out.players[p.id].maxHp}）。`, 'hurt');
      out = { ...out, hurt: { playerId: p.id, key: out.seq, amount: n }, seq: out.seq + 1 };
      if (out.players[p.id].hp <= 0 && out.phase !== 'over') {
        const shinji = out.players.find((x) => x.charId === 'shinji')!.id;
        if (out.mode === 'demo6') out = kill(out, p.id, shinji);
        else {
          const n2 = out.players.length;
          const queue = Array.from({ length: n2 }, (_, i) => (out.turn + i) % n2).filter((i) => out.players[i].alive);
          out = processDying({ ...out, dying: { victim: p.id, source: shinji, queue }, phase: 'dying' });
        }
      }
    }
  }
  const strip = (c: Card) => (c.ink ? { ...c, ink: false } : c);
  return { ...out, discard: out.discard.map(strip), table: out.table.map((t) => (t.card.ink ? { ...t, card: strip(t.card) } : t)) };
}

/* ---------- 鲁迅：活笔、横眉；张啸林：帮主、惧强、附敌 ---------- */

/** 横眉：鲁迅的虚拟牌无距离与次数限制 */
function hengmei(s: GameState, pid: number, c: Card): boolean {
  return (!!c.virtual && s.players[pid].charId === 'luxun') || (!!s.huomoFree && s.huomoFree === c.id);
}

/** 活笔：鲁迅使用并失去一张实体手牌后，获得一张同名虚拟牌 */
function huobi(s: GameState, pid: number, card: Card): GameState {
  if (s.players[pid].charId !== 'luxun' || card.virtual || !s.players[pid].alive) return s;
  const copy: Card = { ...card, id: `${card.id}v${s.seq}`, virtual: true };
  const next = updatePlayer({ ...s, seq: s.seq + 1 }, pid, (p) => ({ ...p, hand: [...p.hand, copy] }));
  return pushLog(next, `${nameOf(s, pid)} 的【活笔】：获得一张虚拟${cardLabel(card)}。`, 'system');
}

/** 附敌：user 是否被禁止对张啸林 zhang 使用或用来响应此类型的牌 */
function fudiBlocked(s: GameState, user: number, zhang: number, kind: CardKind): boolean {
  const f = s.players[zhang]?.fudi;
  if (!f?.length) return false;
  const type = CARD_DEFS[kind].type;
  return f.some((e) => e.pid === user && e.type === type);
}

/** 本人此刻在响应谁的牌 */
function respondAgainst(s: GameState): number | null {
  const pd = s.pending;
  if (!pd) return null;
  if (pd.type === 'duel') return pd.cur === pd.source ? pd.target : pd.source;
  return 'source' in pd ? pd.source : null;
}

export function bangzhuUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'zhangxl') return { ok: false, reason: '没有此技能' };
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '只能在出牌阶段发动' };
  if (p.bangzhuUsed) return { ok: false, reason: '本回合已发动过【帮主】' };
  return { ok: true };
}

function doBangzhu(s: GameState, pid: number): GameState {
  const n = s.players.length;
  let next = updatePlayer(s, pid, (p) => ({ ...p, hp: p.hp - 1, bangzhuUsed: true }));
  const queue = Array.from({ length: n - 1 }, (_, i) => (pid + 1 + i) % n).filter((i) => next.players[i].alive && !next.players[i].lp?.xigu);
  next = pushLog(next, `${nameOf(s, pid)} 发动【帮主】，失去 1 点体力（${next.players[pid].hp}/${next.players[pid].maxHp}），视为使用【帮派火并】。`);
  if (queue.length) next = { ...next, aim: { source: pid, target: queue[0], targets: queue, key: next.seq } };
  const pending: Pending = { type: 'aoe', kind: 'nanman', source: pid, queue };
  next = { ...next, hurt: { playerId: pid, key: next.seq + 1, amount: 1 }, seq: next.seq + 2, selectedCardId: null, selectedTargets: [], pending };
  if (next.players[pid].hp > 0) return { ...next, phase: 'resolving' };
  // 体力降到 0：先结算濒死（演示局直接阵亡），无论救起与否，帮派火并照常结算
  if (next.mode === 'demo6') {
    const k = kill(next, pid, pid);
    return k.phase === 'over' ? k : resume({ ...k, pending });
  }
  const n2 = next.players.length;
  const dq = Array.from({ length: n2 }, (_, i) => (next.turn + i) % n2).filter((i) => next.players[i].alive);
  next = pushLog({ ...next, dying: { victim: pid, source: pid, queue: dq }, phase: 'dying' }, `${nameOf(next, pid)} 进入濒死状态，需要 ${1 - next.players[pid].hp} 个【桃】。`, 'hurt');
  return processDying(next);
}

export function fudiTargets(s: GameState, pid: number): number[] {
  const me = s.players[pid];
  return s.players.filter((p) => p.alive && p.id !== pid && p.hp > me.hp).map((p) => p.id);
}

/** 张啸林受到伤害后（仍存活）：本人弹出附敌选择；电脑把一张牌交给体力更高的敌人 */
function fudiTrigger(s: GameState, pid: number): GameState {
  const p = s.players[pid];
  if (p.charId !== 'zhangxl' || !p.alive || cardCount(p) === 0) return s;
  const ts = fudiTargets(s, pid);
  if (!ts.length) return s;
  if (p.isHuman) return { ...s, phase: 'skill', skillPrompt: { type: 'fudi', source: pid, cardId: null, target: null }, selectedCardId: null, selectedTargets: [] };
  const foes = new Set(aiEnemies(s, p).map((x) => x.id));
  const target = ts.filter((id) => foes.has(id)).sort((a, b) => s.players[b].hp - s.players[a].hp)[0];
  if (target === undefined || !realHand(p).length) return s;
  // 优先交出基本牌：对方便不能对他出杀，也不能用闪响应他的杀
  const card = [...realHand(p)].sort((a, b) => (CARD_DEFS[a.kind].type === '基本牌' ? 0 : 1) - (CARD_DEFS[b.kind].type === '基本牌' ? 0 : 1) || cheapness(p, b) - cheapness(p, a)).find((c) => c.kind !== 'tao') ?? realHand(p)[0];
  return doFudi(s, pid, card.id, target);
}

function doFudi(s: GameState, pid: number, cardId: string, target: number): GameState {
  const p = s.players[pid];
  const card = ownedCard(p, cardId);
  if (!card || !fudiTargets(s, pid).includes(target)) return s;
  const slot = (Object.keys(p.equips) as (keyof typeof p.equips)[]).find((k) => p.equips[k]?.id === cardId);
  let next = updatePlayer(s, pid, (pl) => ({ ...pl, hand: pl.hand.filter((c) => c.id !== cardId), equips: slot ? { ...pl.equips, [slot]: undefined } : pl.equips }));
  next = updatePlayer(next, target, (pl) => ({ ...pl, hand: [...pl.hand, card] }));
  const type = CARD_DEFS[card.kind].type;
  next = updatePlayer(next, pid, (pl) => ({ ...pl, fudi: [...(pl.fudi ?? []).filter((e) => !(e.pid === target && e.type === type)), { pid: target, type }] }));
  return pushLog(next, `${nameOf(s, pid)} 发动【附敌】，将${slot ? cardLabel(card) : '一张手牌'}交给 ${nameOf(s, target)}：直至其下个结束阶段，${nameOf(s, target)} 不能对其使用${type}，也不能用${type}响应他。`, 'system');
}

/* ---------- 王亚樵：除奸、受袭 ---------- */

function anshaHit(s: GameState, source: number, target: number, dmg: number): GameState {
  const next = pushLog(s, `${nameOf(s, source)} 的【暗杀】命中 ${nameOf(s, target)}${dmg > 1 ? `，伤害 ${dmg}` : ''}。`);
  return damage(next, target, dmg, source);
}

/** 移去一名角色的 1 张“奸”（进入弃牌堆） */
function removeJian(s: GameState, pid: number, by: number): GameState {
  const jian = s.players[pid].jian ?? [];
  if (!jian.length) return s;
  const next = updatePlayer(s, pid, (p) => ({ ...p, jian: jian.slice(1) }));
  return pushLog({ ...next, discard: [...next.discard, jian[0]] }, `${nameOf(s, by)} 移去 ${nameOf(s, pid)} 的 1 张“奸”，此【暗杀】伤害 +1。`, 'system');
}

export function zhijianUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'wangyq') return { ok: false, reason: '没有此技能' };
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '只能在出牌阶段发动' };
  if (!realHand(p).length) return { ok: false, reason: '没有手牌' };
  if (!zhijianTargets(s, pid).length) return { ok: false, reason: '本回合已对每名角色置过“奸”' };
  return { ok: true };
}

export function zhijianTargets(s: GameState, pid: number): number[] {
  const done = s.players[pid].zhijianDone ?? [];
  return s.players.filter((p) => p.alive && p.id !== pid && !done.includes(p.id)).map((p) => p.id);
}

/** 可被移去两张“奸”的角色 */
export function chujianFroms(s: GameState): number[] {
  return s.players.filter((p) => p.alive && (p.jian?.length ?? 0) >= 2).map((p) => p.id);
}

/** 移去 from 的两张“奸”后，仍有“奸”的其他角色（无距离限制） */
export function chujianTargets(s: GameState, pid: number, from: number): number[] {
  return s.players.filter((p) => p.alive && p.id !== pid && (p.jian?.length ?? 0) - (p.id === from ? 2 : 0) >= 1).map((p) => p.id);
}

export function chujianUsability(s: GameState, pid: number): Usability {
  const p = s.players[pid];
  if (p.charId !== 'wangyq') return { ok: false, reason: '没有此技能' };
  if (s.turn !== pid || s.phase !== 'play') return { ok: false, reason: '只能在出牌阶段发动' };
  if (p.chujianUsed) return { ok: false, reason: '本回合已移去过“奸”发动暗杀' };
  const froms = chujianFroms(s);
  if (!froms.length) return { ok: false, reason: '没有角色拥有两张“奸”' };
  if (!froms.some((f) => chujianTargets(s, pid, f).length)) return { ok: false, reason: '移去两张后没有仍有“奸”的角色' };
  return { ok: true };
}

/** 置奸：将任意张手牌背面朝上置于一名其他角色的角色牌上 */
function doZhijian(s: GameState, pid: number, cardIds: string[], target: number): GameState {
  if (!zhijianTargets(s, pid).includes(target)) return s;
  const cards = realHand(s.players[pid]).filter((c) => cardIds.includes(c.id)).slice(0, 2);
  if (!cards.length) return s;
  const ids = new Set(cards.map((c) => c.id));
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.filter((c) => !ids.has(c.id)), zhijianDone: [...(p.zhijianDone ?? []), target] }));
  next = updatePlayer(next, target, (p) => ({ ...p, jian: [...(p.jian ?? []), ...cards] }));
  next = { ...next, aim: { source: pid, target, key: next.seq }, seq: next.seq + 1 };
  return pushLog(next, `${nameOf(s, pid)} 发动【除奸】，将 ${cards.length} 张手牌扣置于 ${nameOf(s, target)} 的角色牌上，作为“奸”。`, 'system');
}

/** 除奸：移去 from 的两张“奸”，视为对 target 使用一张暗杀 */
function doChujian(s: GameState, pid: number, from: number, target: number): GameState {
  if (!chujianUsability(s, pid).ok || !chujianFroms(s).includes(from) || !chujianTargets(s, pid, from).includes(target)) return s;
  const removed = s.players[from].jian!.slice(0, 2);
  let next = updatePlayer(s, from, (p) => ({ ...p, jian: p.jian!.slice(2) }));
  next = updatePlayer(next, pid, (p) => ({ ...p, chujianUsed: true }));
  next = { ...next, discard: [...next.discard, ...removed] };
  next = pushLog(next, `${nameOf(s, pid)} 发动【除奸】，移去 ${nameOf(s, from)} 的两张“奸”，视为对 ${nameOf(s, target)} 使用【暗杀】。`);
  return { ...next, wyq: null, selectedCardId: null, selectedTargets: [], phase: 'resolving', pending: { type: 'ansha', source: pid, target, chujian: true }, aim: { source: pid, target, key: next.seq }, seq: next.seq + 1 };
}


/** 电脑王亚樵：先找伤害最高的除奸；否则把多余的牌扣在体力最低的敌人身上 */
function aiWangyq(s: GameState, me: Player): Action | null {
  const foes = aiEnemies(s, me);
  const foeIds = new Set(foes.map((p) => p.id));
  if (chujianUsability(s, me.id).ok) {
    let best: { from: number; target: number; dmg: number; hp: number } | null = null;
    for (const from of chujianFroms(s)) {
      for (const t of chujianTargets(s, me.id, from)) {
        if (!foeIds.has(t)) continue;
        const dmg = 1 + (s.players[t].jian!.length - (t === from ? 2 : 0) > 0 ? 1 : 0);
        const hp = s.players[t].hp;
        if (!best || dmg > best.dmg || (dmg === best.dmg && hp < best.hp)) best = { from, target: t, dmg, hp };
      }
    }
    if (best) return { type: 'AI_CHUJIAN', playerId: me.id, from: best.from, target: best.target };
  }
  if (!zhijianUsability(s, me.id).ok || !foes.length) return null;
  const okT = new Set(zhijianTargets(s, me.id));
  const t = foes.filter((p) => okT.has(p.id)).sort((a, b) => a.hp - b.hp || (b.jian?.length ?? 0) - (a.jian?.length ?? 0))[0];
  if (!t) return null;
  const spare = [...me.hand].filter((c) => c.kind !== 'tao' && c.kind !== 'ansha' && cheapness(me, c) >= 4).sort((a, b) => cheapness(me, b) - cheapness(me, a));
  // 本回合还能除奸时，补足目标的“奸”到 3 张；否则只把会被弃掉的牌扣出去
  const want = Math.min(2, me.chujianUsed ? Math.max(0, realHand(me).length - handLimit(s, me.id)) : Math.max(0, 3 - (t.jian?.length ?? 0)));
  const cards = spare.slice(0, want);
  return cards.length ? { type: 'AI_ZHIJIAN', playerId: me.id, cardIds: cards.map((c) => c.id), target: t.id } : null;
}

/** 装备一张牌：同栏旧装备进入弃牌堆 */
function equipCard(s: GameState, pid: number, c: Card): GameState {
  const slot = CARD_DEFS[c.kind].equip?.slot;
  if (!slot) return s;
  const old = s.players[pid].equips[slot];
  let next = updatePlayer(s, pid, (p) => ({ ...p, hand: p.hand.filter((x) => x.id !== c.id), equips: { ...p.equips, [slot]: c } }));
  if (old) next = { ...next, discard: [...next.discard, old] };
  next = { ...next, selectedCardId: null, selectedTargets: [] };
  return pushLog(next, `${nameOf(next, pid)} 装备${cardLabel(c)}${old ? `，替换${cardLabel(old)}` : ''}。`);
}

export function equipList(p: Player): Card[] {
  return [p.equips.weapon, p.equips.armor, p.equips.plus, p.equips.minus].filter((c): c is Card => !!c);
}

/** 判定：翻开牌堆顶一张牌，置入弃牌堆并在公共区展示 */
function judge(s: GameState, pid: number, why: string): { state: GameState; card: Card | null } {
  let next = s;
  if (next.deck.length === 0) {
    const r = shuffle(next.discard, next.rng);
    next = { ...next, deck: r.out, discard: [], rng: r.seed };
  }
  const card = next.deck[0];
  // 牌堆与弃牌堆都已用尽：无牌可判，视为判定失败
  if (!card) return { state: pushLog(next, `${why}判定时牌堆已空，判定失败。`), card: null };
  next = { ...next, deck: next.deck.slice(1), table: [...next.table, { card, from: pid, seq: next.seq, note: `${why}判定` }], seq: next.seq + 1 };
  return { state: next, card };
}

/* ---------- 电脑对手（演示用简单策略；身份场中电脑按真实身份行动） ---------- */

/** 电脑眼中的敌人，按优先级排列 */
function aiEnemies(s: GameState, me: Player): Player[] {
  const others = s.players.filter((p) => p.alive && p.id !== me.id);
  if (isTeamMode(s.mode)) return others.filter(p=>!allied(s,me.id,p.id));
  if (s.mode === 'demo6' || !me.role) return others;
  const by = (...roles: Role[]) => roles.flatMap((r) => others.filter((p) => p.role === r));
  switch (me.role) {
    case 'rebel':
      return by('commander', 'staff', 'agent');
    case 'commander':
    case 'staff': {
      const rebels = by('rebel');
      return rebels.length ? rebels : by('agent');
    }
    case 'agent': {
      // 特务：哪边强就削哪边，保持均势；只剩司令时才对司令下手
      const hp = (ps: Player[]) => ps.reduce((a, p) => a + p.hp, 0);
      const rebels = by('rebel');
      const staff = by('staff');
      const loyal = [...by('commander'), ...staff];
      if (rebels.length && (!staff.length || hp(rebels) >= hp(loyal))) return rebels;
      if (staff.length) return staff;
      return by('commander');
    }
  }
}

function aiWantsSave(s: GameState, saver: number, victim: number): boolean {
  if (saver === victim) return true;
  const a = s.players[saver];
  const v = s.players[victim];
  if (s.mode === 'demo6') return false;
  if (allied(s,saver,victim)) return true;
  // 特务在叛徒尚存时保住司令，避免叛徒提前获胜
  return a.role === 'agent' && v.role === 'commander' && s.players.some((p) => p.alive && p.role === 'rebel');
}

/** 对目标有效的一张【杀】：目标穿防弹衣且自己没有勃朗宁时只能用红杀 */
function shaFor(s: GameState, me: Player, target: Player): Card | undefined {
  // 只考虑此刻能用、且能指定该目标的杀（鲁迅的虚拟杀不受次数与距离限制）
  const shas = me.hand.filter((c) => c.kind === 'sha' && cardUsability(s, me.id, c).ok && legalTargets(s, me.id, c).includes(target.id));
  const vest = target.equips.armor?.kind === 'vest' && !hasWeapon(s, me.id, 'browning');
  return vest ? shas.find((c) => isRed(c.suit)) : shas.find((c) => !isRed(c.suit)) ?? shas[0];
}

export function aiDecide(s: GameState): Action | null {
  if (s.phase !== 'play') return null;
  const me = s.players[s.turn];
  if (me.isHuman || !me.alive) return null;
  if (wanzunUsability(s, me.id).ok) return { type: 'USE_WANZUN', playerId: me.id };
  if (huidiUsability(s, me.id).ok) return { type: 'USE_HUIDI', playerId: me.id };
  if (me.charId === 'wangyq') {
    const w = aiWangyq(s, me);
    if (w) return w;
  }
  // 汪精卫【归路】：转化期内用最不值钱的牌当作暗杀（优先，打不中闪）或决斗
  if (guiluActive(s, me.id)) {
    const fodder = [...realHand(me)].sort((a, b) => cheapness(me, b) - cheapness(me, a))[0];
    if (!fodder) return { type: 'END_TURN' };
    const foes = aiEnemies(s, me);
    for (const kind of ['ansha', 'juedou'] as const) {
      const legal = new Set(legalTargets(s, me.id, { ...fodder, kind, converted: true }));
      const t = foes.filter((p) => legal.has(p.id)).sort((a, b) => a.hp - b.hp)[0];
      if (t) return { type: 'AI_PLAY', playerId: me.id, cardId: fodder.id, target: t.id, as: kind };
    }
    return { type: 'END_TURN' };
  }
  // 墨水牌：先逐张揭示（能用就用，不能用作废），之后按普通手牌行动
  const myInk = me.hand.find((c) => inkHidden(s, me.id, c));
  if (myInk) return { type: 'INK_REVEAL', playerId: me.id, cardId: myInk.id };
  if (huomoUsability(s, me.id).ok && aiEnemies(s, me).some((p) => realHand(p).some((c) => !c.ink))) return { type: 'HUOMO_START', playerId: me.id };
  if (bangzhuUsability(s, me.id).ok && me.hp >= 3 && aiEnemies(s, me).length) return { type: 'BANGZHU', playerId: me.id };
  const usable = (k: Card['kind']) => me.hand.find((c) => c.kind === k && cardUsability(s, me.id, c).ok);
  for (const c of me.hand) {
    const eq = CARD_DEFS[c.kind].equip;
    if (!eq) continue;
    const cur = me.equips[eq.slot];
    const better = !cur || (eq.slot === 'weapon' && (eq.range ?? 1) > attackRange(s, me.id));
    if (better) return { type: 'AI_PLAY', playerId: me.id, cardId: c.id };
  }
  const tao = usable('tao');
  if (tao && me.hp < me.maxHp) return { type: 'AI_PLAY', playerId: me.id, cardId: tao.id };
  const wz = usable('wuzhong');
  if (wz) return { type: 'AI_PLAY', playerId: me.id, cardId: wz.id };
  const foes = aiEnemies(s, me);
  const foeIds = new Set(foes.map((p) => p.id));
  for (const k of ['shun', 'chai'] as const) {
    const c = usable(k);
    if (!c) continue;
    const t = legalTargets(s, me.id, c)
      .map((id) => s.players[id])
      .filter((p) => foeIds.has(p.id))
      .sort((a, b) => (b.equips.armor ? 1 : 0) - (a.equips.armor ? 1 : 0))[0];
    if (t) return { type: 'AI_PLAY', playerId: me.id, cardId: c.id, target: t.id };
  }
  // 暗杀：实体牌优先；戴笠没有暗杀牌时用【暗流】转化一张最不值钱的牌
  {
    const real = usable('ansha');
    const max = me.charId === 'daili' ? 2 : 1;
    const pickTargets = (c: Card) => {
      const legal = new Set(legalTargets(s, me.id, c));
      return foes.filter((p) => legal.has(p.id)).sort((a, b) => a.hp - b.hp).slice(0, max).map((p) => p.id);
    };
    if (real) {
      const ts = pickTargets(real);
      if (ts.length) return { type: 'AI_PLAY', playerId: me.id, cardId: real.id, targets: ts };
    }
    if (anliuUsability(s, me.id).ok) {
      const ts = pickTargets(ANSHA_PROBE);
      const fodder = [...me.hand].sort((a, b) => cheapness(me, b) - cheapness(me, a))[0];
      if (ts.length && fodder && fodder.kind !== 'tao') return { type: 'AI_PLAY', playerId: me.id, cardId: fodder.id, targets: ts, anliu: true };
    }
  }
  const duel = usable('juedou');
  if (duel && foes.length) {
    const mySha = me.hand.filter((c) => c.kind === 'sha').length;
    const okT = new Set(legalTargets(s, me.id, duel));
    const t = [...foes].filter((p) => okT.has(p.id)).sort((a, b) => a.hand.length - b.hand.length || a.hp - b.hp)[0];
    if (t && (mySha >= 1 || t.hand.length <= 1)) return { type: 'AI_PLAY', playerId: me.id, cardId: duel.id, target: t.id };
  }
  for (const k of ['nanman', 'wanjian'] as const) {
    const c = usable(k);
    if (!c) continue;
    const others = s.players.filter((p) => p.alive && p.id !== me.id).length;
    if (s.mode === 'demo6' || foes.length * 2 >= others) return { type: 'AI_PLAY', playerId: me.id, cardId: c.id };
  }
  const sha = usable('sha');
  if (sha) {
    const inRange = new Set(legalTargets(s, me.id, sha));
    const enemies = aiEnemies(s, me).filter((p) => inRange.has(p.id));
    if (enemies.length) {
      let pick: Player;
      if (s.mode === 'demo6') {
        // 半数情况下挑体力最低者，其余随机挑选，避免集火同一人
        const minHp = Math.min(...enemies.map((t) => t.hp));
        const bias = nextRng(s.rng + me.id * 131 + s.round * 7).value < 0.5;
        const pool = bias ? enemies.filter((t) => t.hp === minHp) : enemies;
        pick = pool[Math.floor(nextRng(s.rng + me.id * 977 + s.round * 31).value * pool.length)];
      } else {
        // 身份场：只考虑打得穿的目标（防弹衣挡黑杀，除非有勃朗宁），按优先级挑体力最低者
        const viable = enemies.filter((p) => shaFor(s, me, p));
        if (!viable.length) return { type: 'END_TURN' };
        // 先按身份优先级（如叛徒先打司令），同级再挑体力最低者
        const rank = (p: Player) => enemies.findIndex((e) => e.role === p.role);
        pick = [...viable].sort((a, b) => rank(a) - rank(b) || a.hp - b.hp)[0];
      }
      const card = shaFor(s, me, pick) ?? sha;
      const jiu = usable('jiu');
      if (jiu && !me.drunk) return { type: 'AI_PLAY', playerId: me.id, cardId: jiu.id };
      return { type: 'AI_PLAY', playerId: me.id, cardId: card.id, target: pick.id };
    }
  }
  return { type: 'END_TURN' };
}

/** 牌的“可舍弃程度”：越大越适合拿去转化 */
function cheapness(me: Player, c: Card): number {
  const eq = CARD_DEFS[c.kind].equip;
  if (eq) return me.equips[eq.slot] ? 9 : 4;
  const same = me.hand.filter((x) => x.kind === c.kind).length;
  switch (c.kind) {
    case 'tao':
      return 0;
    case 'shan':
      return same > 1 ? 6 : 2;
    case 'sha':
      return same > 1 ? 7 : 3;
    default:
      return 5;
  }
}

/* ---------- 身份场开局：分配身份与选将 ---------- */

export function rollIdentity(seed: number): { roles: Role[]; rng: number } {
  const r = shuffle(['commander', 'staff', 'agent', 'rebel', 'rebel'] as Role[], seed);
  return { roles: r.out, rng: r.seed };
}

/** 从角色池中随机取 k 个候选（排除已选） */
export function candidates(pool: string[], exclude: string[], k: number, seed: number): string[] {
  return shuffle(
    pool.filter((c) => !exclude.includes(c)),
    seed,
  ).out.slice(0, k);
}
