import {GameNotices,useGameHint,useGameNotices} from './GameNotices';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CARD_DEFS, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import { ROLES } from '../game/roles';
import { isTeamMode, modeGoal, MODES, TEAM_NAMES } from '../game/modes';
import { ModeRules } from './ModeRules';
import { CHARACTERS } from '../game/characters';
import { skillsOf } from '../game/skills';
import {hasLocalSkill,localSeatPresentation,markLocalSnapshot} from '../local-engine/adapter';
import {
  aiDecide,
  aoeTargets,
  attackRange,
  cardUsability,
  createGame,
  discardNeed,
  handLimit,
  wanzunUsability,
  distance,
  dyingAsker,
  HUMAN,
  legalTargets,
  nameOf,
  playButtonState,
  reducer,
  selectedCard,
  skillTargetOptions,
  huidiUsability,
  anliuUsability,
  maxTargets,
  equipList,
  taoNeeded,
  zhijianUsability,
  chujianUsability,
  zhijianTargets,
  chujianFroms,
  chujianTargets,
  bangzhuUsability,
  fudiTargets,
  inkHidden,
  huomoUsability,
  huomoTakeable,
  predictDamage,
  guiluActive,
} from '../game/reducer';
import type { GameConfig, GameState, Player, SeatPos, Role } from '../game/types';
import { takeView } from '../game/reducer';
import { TargetCardPickerHost } from './TargetCardPicker';
import { CardTransferLayer, captureTransferAnchors, useCardTransfers } from './CardTransferLayer';
import { TableScene } from '../scene/TableScene';
import { MOTION } from '../theme';
import { AIM_MS, AIM_STAGGER, AimBeam, type AimGeom } from './AimBeam';
import { Hand } from './Hand';
import { CardDetail } from './CardDetail';
import { CardFace } from './CardFace';
import { SongSkillPanel } from './SongSkillPanel';
import { ResultOverlay } from './ResultOverlay';
import { Seat } from './Seat';
import { CodexScreen } from './CodexScreen';
import { CardGallery } from './CardGallery';
import { TutorialCoach } from './TutorialCoach';
import { RoleGuessMenu } from './RoleGuessMenu';
import {FullscreenButton} from './GameDisplay';
import { useGameSfx, useSfxPrefs } from '../audio/useGameSfx';
import { SkillCutinLayer } from './SkillCutin';
import {useLocalSkillCutin} from '../local-engine/useLocalSkillCutin';

function phaseLabel(s: GameState) {
  if (s.phase === 'skill' && s.skillPrompt?.type === 'fenggong') return s.skillPrompt.when === 'play' ? '逢共 · 出牌阶段' : '逢共 · 准备阶段';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'shouxi') return '受袭 · 是否判定';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'guilu') return '归路 · 准备阶段';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'kaige') return '慨歌 · 是否发动';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'fudi') return '附敌 · 交出一张牌';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'huomo') return s.skillPrompt.when === 'prepare' ? '起笔 · 准备阶段' : '活墨 · 出牌阶段';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'jianbonus') return '暗杀 · 移去奸';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'jianswap') return '受袭 · 替换判定';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'wanzun') return '挽尊 · 依次置底';
  if (s.phase === 'skill' && s.skillPrompt?.type === 'ciyou') return s.skillPrompt.stage === 'choose' ? '慈幼 · 选择位置' : '慈幼 · 排列发放';
  if (s.phase === 'skill') return s.skillPrompt?.type === 'lianmou' ? '联谋 · 摸牌阶段' : s.skillPrompt?.type === 'chongyan' ? '冲淹 · 准备阶段' : '联谋 · 调整目标';
  if (s.phase === 'over') return '对局结束';
  if (s.phase === 'respond') return '响应阶段';
  if (s.phase === 'resolving') return '结算中';
  if (s.phase === 'discard') return '弃牌阶段';
  if (s.phase === 'dying') return '濒死求桃';
  if (s.phase === 'pick') return '选择目标的牌';
  return '出牌阶段';
}

/** 角色框上的身份标识：司令公开；本人可见自己；其余阵亡后公开 */
function roleBadge(s: GameState, p: Player, guesses: Partial<Record<number, Role>>) {
  if (p.team) return {text:TEAM_NAMES[p.team],role:p.team};
  if (s.mode !== 'identity5' || !p.role) return null;
  if (p.roleOpen || p.id === HUMAN) return { text: ROLES[p.role].name, role: p.role };
  const guess = guesses[p.id];
  return guess ? { text: ROLES[guess].name, role: guess, guessed: true } : { text: '？', role: 'hidden' as const };
}

interface Props {
  config: GameConfig;
  reduced: boolean;
  setReducedPref: (v: boolean) => void;
  onRestart: () => void;
  onMenu: () => void;
}

export function GameScreen(props:Props){return <GameNotices><GameScreenBody {...props}/></GameNotices>;}
function GameScreenBody({ config, reduced, setReducedPref, onRestart, onMenu }: Props) {
  const [state, rawDispatch] = useReducer(reducer, config, createGame);
  markLocalSnapshot(state);
  useGameSfx(state);
  const cutin = useLocalSkillCutin(state, reduced);
  const [sfx, setSfx] = useSfxPrefs();
  const dispatch = useCallback((action: Parameters<typeof reducer>[1]) => { captureTransferAnchors(); rawDispatch(action); }, []);
  const pickerView = takeView(state);
  const { flights, done: transferDone } = useCardTransfers(state, reduced);
  const arriving = new Set(flights.filter(f => f.event.to.area === 'hand' && f.event.to.pid === HUMAN).map(f => f.event.card.id));
  const flyingDiscards = flights.filter(f => f.event.to.area === 'discard').map(f => f.event.card.id);
  const [fastAi, setFastAi] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  // 起笔：拖动调换牌堆顶顺序（与慈幼同款）
  const [hmDrag, setHmDrag] = useState<string | null>(null);
  const [hmDrop, setHmDrop] = useState<string | null>(null);
  const overlayOpen = codexOpen || cardsOpen || !!pickerView;
  const [roleGuesses, setRoleGuesses] = useState<Partial<Record<number, Role>>>({});
  const [guessPicker, setGuessPicker] = useState<{ playerId: number; x: number; y: number } | null>(null);
  const guessAnchor = useRef<HTMLButtonElement | null>(null);
  const closeGuess = useCallback(() => {
    setGuessPicker(null);
    requestAnimationFrame(() => guessAnchor.current?.focus());
  }, []);

  const flyMs = reduced ? 0 : MOTION.fly;
  const human = state.players[HUMAN];
  const myTurn = state.turn === HUMAN && state.phase === 'play' && human.alive;
  const responding = state.phase === 'respond';
  const discarding = state.phase === 'discard';
  const askingMe = dyingAsker(state) === HUMAN;
  const need = discarding ? discardNeed(state, HUMAN) : 0;
  const picked = state.discardSel.length;
  const sel = selectedCard(state);
  const skill = state.skillPrompt;
  const modifying = state.phase === 'skill' && skill?.type === 'target' && skill.queue[0] === HUMAN;
  const offering = state.phase === 'skill' && skill?.type === 'lianmou' && skill.queue[0] === HUMAN;
  const flooding = state.phase === 'skill' && skill?.type === 'chongyan' && skill.playerId === HUMAN;
  const huidiState = huidiUsability(state, HUMAN);
  const wanzunState = wanzunUsability(state, HUMAN);
  const anliuState = anliuUsability(state, HUMAN);
  const canAddTarget = skill?.type === 'target' && skillTargetOptions({ ...state, skillPrompt: { ...skill, operation: 'add' } }).length > 0;
  const canRemoveTarget = skill?.type === 'target' && skill.targets.length > 0;
  const wyq = myTurn ? state.wyq ?? null : null;
  const zhijianState = zhijianUsability(state, HUMAN);
  const chujianState = chujianUsability(state, HUMAN);
  const shouxiAsk = state.phase === 'skill' && skill?.type === 'shouxi' && skill.target === HUMAN ? skill : null;
  const bonusAsk = state.phase === 'skill' && skill?.type === 'jianbonus' && skill.source === HUMAN ? skill : null;
  const swapAsk = state.phase === 'skill' && skill?.type === 'jianswap' && skill.queue[0] === HUMAN ? skill : null;
  const fudiAsk = state.phase === 'skill' && skill?.type === 'fudi' && skill.source === HUMAN ? skill : null;
  const bangzhuState = bangzhuUsability(state, HUMAN);
  const guiluAsk = state.phase === 'skill' && skill?.type === 'guilu' && skill.source === HUMAN ? skill : null;
  const kaigeAsk = state.phase === 'skill' && skill?.type === 'kaige' && skill.source === HUMAN ? skill : null;
  const converting = myTurn && guiluActive(state, HUMAN);
  const huomoAsk = state.phase === 'skill' && skill?.type === 'huomo' && skill.source === HUMAN ? skill : null;
  const huomoState = huomoUsability(state, HUMAN);
  const hidden = useCallback((c: (typeof human.hand)[number]) => inkHidden(state, HUMAN, c), [state]);
  const selHidden = !!sel && hidden(sel);
  const inkInHand = human.hand.filter((c) => hidden(c));
  const targets = useMemo(() => (huomoAsk ? state.players.filter((p) => p.alive).map((p) => p.id) : selHidden ? [] : fudiAsk ? fudiTargets(state, HUMAN) : wyq ? (wyq.mode === 'zhijian' ? zhijianTargets(state, HUMAN) : wyq.from === null ? chujianFroms(state) : chujianTargets(state, HUMAN, wyq.from)) : modifying ? skillTargetOptions(state) : myTurn && sel && cardUsability(state, HUMAN, sel).ok ? legalTargets(state, HUMAN, sel) : []), [state, myTurn, sel, modifying, wyq, fudiAsk, huomoAsk, selHidden]);
  const choosingSha = myTurn && sel?.kind === 'sha';
  const spectating = !human.alive && state.phase !== 'over';

  /* 结算与电脑行动的节奏 */
  useEffect(() => {
    // 技能演出期间暂停结算与电脑行动
    if (overlayOpen || guessPicker || cutin) return;
    const quick = fastAi || spectating;
    if (state.phase === 'resolving') {
      const t = window.setTimeout(() => dispatch({ type: 'RESOLVE' }), flyMs + (reduced ? 120 : 260));
      return () => window.clearTimeout(t);
    }
    if (state.phase === 'play' && state.turn !== HUMAN) {
      const t = window.setTimeout(() => {
        const a = aiDecide(state);
        if (a) dispatch(a);
      }, quick ? 260 : MOTION.aiStep);
      return () => window.clearTimeout(t);
    }
  }, [state, flyMs, reduced, fastAi, spectating, overlayOpen, guessPicker, cutin]);

  /* 键盘：Esc 取消 */
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (overlayOpen || cutin) return;
      if (e.key === 'Escape') {
        if (guessPicker) { closeGuess(); return; }
        if (state.phase === 'skill') {
          if (state.skillPrompt?.type === 'target') dispatch({ type: 'SKILL_MODE', operation: state.skillPrompt.operation });
          return;
        }
        if (state.phase === 'discard') dispatch({ type: 'CLEAR_DISCARD' });
        else if (state.selectedTargets.length) dispatch({ type: 'CANCEL_TARGET' });
        else dispatch({ type: 'CANCEL' });
      }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [state.selectedTargets.length, state.phase, state.skillPrompt, overlayOpen, guessPicker, closeGuess, cutin]);

  const names = useMemo(() => Object.fromEntries(state.players.map((p) => [p.id, nameOf(state, p.id)])) as Record<number, string>, [state.players]);
  const seats = useMemo(() => Object.fromEntries(state.players.map((p) => [p.id, p.seat])) as Record<number, SeatPos>, [state.players]);

  /* 指向光束：杀的来源与目标 */
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stageRef.current) stageRef.current.inert = overlayOpen || !!cutin;
  }, [overlayOpen, cutin]);
  // 指向光束：单体牌一道；群体锦囊按座次依次向每名目标各发一道
  const [aimLines, setAimLines] = useState<AimGeom[]>([]);
  useLayoutEffect(() => {
    if (!state.aim || !stageRef.current) return;
    const root = stageRef.current.getBoundingClientRect();
    const center = (pid: number) => {
      const r = stageRef.current!.querySelector(`[data-pid="${pid}"] .seat-frame`)?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2 - root.left, y: r.top + r.height / 2 - root.top } : null;
    };
    const a = center(state.aim.source);
    if (!a) return;
    const targets = state.aim.targets ?? [state.aim.target];
    const lines: AimGeom[] = [];
    targets.forEach((pid, i) => {
      const b = center(pid);
      if (b) lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, key: state.aim!.key * 10 + i, delay: i * AIM_STAGGER });
    });
    setAimLines(lines);
    const t = window.setTimeout(() => setAimLines([]), (reduced ? 500 : AIM_MS) + (targets.length - 1) * AIM_STAGGER);
    return () => window.clearTimeout(t);
  }, [state.aim, reduced]);

  const playState = playButtonState(state);
  const shanSelected = responding && !!state.ask && !!sel && (inkHidden(state, HUMAN, sel) || sel.kind === state.ask.need);
  const picking = state.phase === 'pick' && state.pending?.type === 'take' && state.pending.source === HUMAN;
  const hasTao = human.hand.some((c) => c.kind === 'tao');
  const canJiuSelf = askingMe && state.dying?.victim === HUMAN && human.hand.some((c) => c.kind === 'jiu');

  let hint: string;
  let hintSub: string | null = null;
  // 响应：来源、所需的牌、放弃后的预计伤害，以及手里是否真的有可用的牌
  const respondInfo = (() => {
    const pd = state.pending;
    if (!responding || !state.ask || !pd || (pd.type !== 'sha' && pd.type !== 'aoe' && pd.type !== 'duel')) return null;
    const against = pd.type === 'duel' ? (pd.cur === pd.source ? pd.target : pd.source) : pd.source;
    const pred = predictDamage(state, HUMAN, against, pd.type === 'sha' ? pd.dmg : 1, pd.type === 'sha');
    const need = state.ask.need;
    const legal = human.hand.filter((c) => !inkHidden(state, HUMAN, c) && c.kind === need && cardUsability(state, HUMAN, c).ok).length;
    const ink = human.hand.filter((c) => inkHidden(state, HUMAN, c)).length;
    return { against, pred, need, legal, ink, cardName: pd.type === 'sha' ? '杀' : pd.type === 'aoe' ? CARD_DEFS[pd.kind].name : '决斗' };
  })();
  if (state.phase === 'over') hint = state.result?.title ?? '对局结束';
  else if (offering && skill?.type === 'lianmou') {
    hint = `【联谋】轮到你决定：是否让 ${nameOf(state, skill.source)} 多摸一张牌，并获得“盟”？`;
    hintSub = `${nameOf(state, skill.source)} 额外摸 1 张；你获得“盟”，可在其用牌时增减一名合法目标。持续至其下次摸牌阶段开始。${skill.queue.length > 1 ? `询问顺序：${skill.queue.map((id) => (id === HUMAN ? '你' : nameOf(state, id))).join(' → ')}` : '你是最后一位表态的角色。'}`;
  }
  else if (modifying && skill?.type === 'target') hint = `【联谋】${CARD_DEFS[skill.card.kind].name} · 当前目标：${skill.targets.map(id => nameOf(state, id)).join('、') || '无'}。${skill.candidate === null ? `请选择要${skill.operation === 'add' ? '增加' : '移除'}的目标` : `确认${skill.operation === 'add' ? '增加' : '移除'} ${nameOf(state, skill.candidate)}`}`;
  else if (huomoAsk) hint = huomoAsk.when === 'prepare' ? (huomoAsk.target === null ? `【起笔】选择一名角色，观看其手牌与牌堆顶 ${Math.max(0, human.hp)} 张牌` : `【起笔】调换牌堆顶顺序，选择至多 ${Math.max(0, human.hp)} 张污染（已选 ${huomoAsk.picks.length}）`) : huomoAsk.target === null ? '【活墨】选择一名角色，查看其手牌' : '【活墨】可以使用其中一张墨水牌，不限距离与次数';
  else if (myTurn && selHidden) hint = '墨水牌看不清：揭示后若此时能用就必须使用，不能用则作废';
  else if (myTurn && state.inkCommit && sel) hint = `墨水牌明示为【${CARD_DEFS[sel.kind].name}】：必须使用，请选择目标`;
  else if (guiluAsk) {
    hint = '【归路】准备阶段：失去几点体力？';
    hintSub = `失去 x 点，本回合出牌阶段的前 x 张牌都视为【暗杀】或【决斗】；扣到 0 即进入濒死：朝措失败，体力回复至 1 点并失去归路。朝措要求本回合造成不少于 x 点伤害。${human.wjw ? `朝措进度 ${human.wjw.hitStreak}/2` : ''}`;
  } else if (kaigeAsk) {
    hint = `【慨歌】${nameOf(state, kaigeAsk.user)} 的【${CARD_DEFS[kaigeAsk.kind].name}】指定了 ${nameOf(state, kaigeAsk.target)}：是否也用你的【${CARD_DEFS[kaigeAsk.kind].name}】对其使用？`;
    hintSub = '不受距离限制，插入结算（你的牌先结算），之后你摸一张牌。每回合限一次。';
  } else if (converting && !sel) {
    hint = `【归路】本回合还有 ${(human.wjw?.lost ?? 0) - (human.wjw?.converted ?? 0)} 张牌必须当作【${state.guiluAs === 'juedou' ? '决斗' : '暗杀'}】使用：选一张手牌`;
    hintSub = '可在下方切换当作暗杀或决斗。';
  } else if (fudiAsk) hint = fudiAsk.cardId === null ? '【附敌】你受到了伤害：可以选择一张牌（手牌或装备），交给一名体力值大于你的角色' : fudiAsk.target === null ? '选择一名体力值大于你的角色' : `把这张牌交给 ${nameOf(state, fudiAsk.target)}：直至你的下个结束阶段，其不能对你使用、也不能用此类型的牌响应你`;
  else if (shouxiAsk) hint = `你即将受到 ${shouxiAsk.amount} 点伤害：是否发动【受袭】判定？红色伤害 −1，黑色伤害 +1`;
  else if (swapAsk) hint = `${nameOf(state, swapAsk.target)} 的【受袭】判定牌为【${CARD_DEFS[swapAsk.card.kind].name}】（${['heart', 'diamond'].includes(swapAsk.card.suit) ? '红色，伤害 −1' : '黑色，伤害 +1'}）：是否用你的一张“奸”替换？（“奸”背面朝上，换上来是什么看运气）`;
  else if (bonusAsk) hint = `【暗杀】指定 ${nameOf(state, bonusAsk.target)}：是否移去其 1 张“奸”，令伤害 +1？`;
  else if (wyq?.mode === 'zhijian') hint = wyq.cards.length === 0 ? '【除奸】置奸：点选至多 2 张手牌，再选择一名其他角色（每名角色本回合限一次）' : wyq.target === null ? `已选 ${wyq.cards.length} 张手牌，选择要扣置“奸”的角色` : `将 ${wyq.cards.length} 张手牌扣置于 ${nameOf(state, wyq.target)}，作为“奸”`;
  else if (wyq?.mode === 'chujian') hint = wyq.from === null ? '【除奸】选择一名有两张以上“奸”的角色，移去其两张' : wyq.target === null ? `移去 ${nameOf(state, wyq.from)} 的两张“奸”，再选择一名有“奸”的角色作为【暗杀】目标` : `移去 ${nameOf(state, wyq.from)} 的两张“奸”，视为对 ${nameOf(state, wyq.target)} 使用【暗杀】`;
  else if (flooding) hint = '【冲淹】你有“盟”：手牌区、装备区各可保留至多一张，确认后弃置其余牌';
  else if (spectating) hint = `你已阵亡，观战中… ${nameOf(state, state.turn)} 行动`;
  else if (askingMe && state.dying) {
    const v = state.dying.victim;
    const who = v === HUMAN ? '你' : nameOf(state, v);
    hint = `${who} 濒死，还需要 ${taoNeeded(state)} 个【桃】：是否${v === HUMAN ? '使用【桃】或【酒】自救' : `对 ${who} 使用【桃】`}？`;
  } else if (state.phase === 'dying' && state.dying) hint = `${nameOf(state, state.dying.victim)} 濒死，等待其他角色救援…`;
  else if (responding && state.ask && respondInfo) {
    const ri = respondInfo;
    const needName = CARD_DEFS[ri.need].name;
    hint = shanSelected ? `确认打出【${needName}】${sel && hidden(sel) ? '（墨水牌：明示后不对就算响应失败）' : ''}` : `${nameOf(state, ri.against)} 的【${ri.cardName}】：打出【${needName}】抵消，否则受到 ${ri.pred.amount} 点伤害`;
    const extra = [state.ask.weian ? '可发动【危安】令此杀无效' : '', state.ask.mirror ? '可发动【护心镜】判定' : '', ri.ink ? `手里有 ${ri.ink} 张墨水牌可以一赌` : ''].filter(Boolean);
    hintSub = ri.legal ? extra.join('；') || null : `你没有可用的【${needName}】${extra.length ? '；' + extra.join('；') : ''}${ri.pred.uncertain ? '；放弃后还会询问【受袭】' : ''}`;
  } else if (responding && state.ask) hint = shanSelected ? `确认打出【${CARD_DEFS[state.ask.need].name}】` : state.ask.text;
  else if (picking && state.pending?.type === 'take') hint = `${state.pending.context === 'weian' ? '危安·二：选择弃置' : state.pending.mode === 'chai' ? '过河拆桥：选择弃置' : '顺手牵羊：选择获得'} ${nameOf(state, state.pending.target)} 的一张牌`;
  else if (discarding) hint = picked < need ? `弃牌阶段：手牌上限 ${handLimit(state, HUMAN)}，请选择 ${need} 张弃置（已选 ${picked}/${need}）` : `确认弃置这 ${need} 张牌并结束回合`;
  else if (skill?.type === 'wanzun') hint = `【挽尊】等待 ${nameOf(state, skill.queue[0])} 选择一张牌置底`;
  else if (skill?.type === 'ciyou') hint = skill.stage === 'choose' ? `【慈幼】此次置入 ${skill.count} 张牌，选择展示位置` : '【慈幼】排列展示的牌，再确认发放';
  else if (myTurn) {
    if (!sel) hint = state.anliuMode ? '【暗流】：选择一张手牌当作【暗杀】使用' : hasLocalSkill(state,HUMAN,'lizhi') ? `选择一张手牌 · 丽质：手牌上限 ${handLimit(state, HUMAN)}` : '选择一张手牌';
    else if (!playState.ok) hint = converting ? `【归路】当作【${state.guiluAs === 'juedou' ? '决斗' : '暗杀'}】：${playState.reason}` : playState.reason;
    else if (CARD_DEFS[sel.kind].needsTarget) {
      const max = maxTargets(state, HUMAN, sel);
      const names = state.selectedTargets.map((id) => nameOf(state, id)).join('、');
      hint = `对 ${names} 使用【${CARD_DEFS[sel.kind].name}】${state.anliuMode ? '（暗流）' : ''}${max > state.selectedTargets.length ? `，还可再选 ${max - state.selectedTargets.length} 名目标` : ''}`;
    }
    else if (CARD_DEFS[sel.kind].equip) hint = `装备【${CARD_DEFS[sel.kind].name}】：${CARD_DEFS[sel.kind].text}`;
    else hint = `使用【${CARD_DEFS[sel.kind].name}】`;
  } else hint = `${nameOf(state, state.turn)} 行动中…`;

  const cancelLabel = state.selectedTargets.length ? '取消目标' : '取消选牌';
  const onCancel = useCallback(() => dispatch(state.selectedTargets.length ? { type: 'CANCEL_TARGET' } : { type: 'CANCEL' }), [state.selectedTargets.length]);
  const handUsable = useCallback((c: (typeof human.hand)[number]) => (converting ? cardUsability(state, HUMAN, { ...c, kind: state.guiluAs ?? 'ansha', converted: true }) : wyq?.mode === 'zhijian' || fudiAsk ? ({ ok: true } as const) : cardUsability(state, HUMAN, c)), [state, wyq, fudiAsk, converting]);

  /* 卡牌详情：优先显示悬停或聚焦的牌，否则显示已选中的牌 */
  const detailCard0 = human.hand.find((c) => c.id === (previewId ?? state.selectedCardId)) ?? null;
  // 看不清的墨水牌不显示详情，以免泄露牌面
  const detailCard = overlayOpen || flights.length || (detailCard0 && inkHidden(state, HUMAN, detailCard0)) ? null : detailCard0;
  const detailAs = detailCard && converting ? (state.guiluAs ?? 'ansha') : detailCard && state.anliuMode && state.phase === 'play' ? ('ansha' as const) : undefined;
  const detailNotes: string[] = [];
  if (detailCard) {
    const kind = detailAs ?? detailCard.kind;
    const u = cardUsability(state, HUMAN, detailAs ? { ...detailCard, kind: detailAs } : detailCard);
    if (kind === 'sha') {
      detailNotes.push(`当前攻击范围 ${attackRange(state, HUMAN)}${human.equips.weapon ? `（${CARD_DEFS[human.equips.weapon.kind].name}）` : '（无武器）'}`);
      if (human.drunk) detailNotes.push(`已饮【酒】：这张【杀】伤害为 ${1 + human.drunk}`);
    }
    if (kind === 'ansha' && hasLocalSkill(state,HUMAN,'anliu')) detailNotes.push(`${nameOf(state,HUMAN)}：无距离与体力限制，可额外选择一个目标`);
    if ((myTurn || responding) && !u.ok) detailNotes.push(`现在不能使用：${u.reason}`);
  }
  const turnName = nameOf(state, state.turn);
  const identity = state.mode === 'identity5';
  const range = attackRange(state, HUMAN);
  useGameHint([hint,hintSub,myTurn&&!selHidden&&sel&&(sel.kind==='nanman'||sel.kind==='wanjian')?'受影响角色：'+(aoeTargets(state,HUMAN,sel.kind).map(id=>nameOf(state,id)+(human.team&&state.players[id].team===human.team?'（队友）':'')).join('、')||'无')+'；按原牌目标条件依次结算':'',state.mode!=='demo6'&&choosingSha?'攻击范围 '+range:''].filter(Boolean).join('；'));
  const {notify}=useGameNotices();
  const lastLog=state.log[state.log.length-1];
  useEffect(()=>{if(lastLog)notify(lastLog.text,{key:'activity'});},[lastLog,notify]);
  const shaUsable = !!sel && sel.kind === 'sha' && cardUsability(state, HUMAN, sel).ok;

  return (
    <>
      <TableScene table={state.table} seats={seats} deckCount={state.deck.length} discard={state.discard} hiddenDiscardIds={flyingDiscards} reduced={reduced} flyMs={flyMs} names={names} lastDraw={state.lastDraw} discardFx={state.discardFx} turnSeat={state.phase === 'over' ? null : state.players[state.turn].seat} />

      <div className={`stage mode-${state.mode}`} ref={stageRef}>
        {/* 顶栏 */}
        <header className="topbar">
          <div className="tb-title">
            <span className="tb-name">名人杀</span>
            <button className="tb-demo" type="button" onClick={() => setScopeOpen((v) => !v)} aria-expanded={scopeOpen}>
              {isTeamMode(state.mode) ? `${MODES[state.mode].name} · ${state.players.length}人` : config.tutorial ? '学习玩法 · 五人身份场' : config.skillDemo ? identity ? '盟友试演 · 五人' : '技能试演 · 六人' : identity ? '身份场 · 五人' : '演示局'}
            </button>
          </div>
          <div className="tb-phase" aria-live="polite">
            <span>第 {state.round} 轮</span>
            <span className="dot" />
            <span className="tb-turn">{turnName}</span>
            <span className="dot" />
            <span>{phaseLabel(state)}</span>
          </div>
          <div className="tb-tools">
            <FullscreenButton/>
            <button type="button" className="tb-btn" onClick={() => setCardsOpen(true)}>卡牌图鉴</button>
            <button type="button" className="tb-btn" onClick={() => setCodexOpen(true)}>名人图鉴</button>
            <button type="button" className="tb-btn" onClick={() => setSettingsOpen((v) => !v)} aria-expanded={settingsOpen}>
              设置
            </button>
          </div>
        </header>
        {isTeamMode(state.mode) && <div className="battle-team-goal">{modeGoal(state)}<small>{state.players[HUMAN].alive ? `${state.players[HUMAN].logicalSeat}号 · 逻辑座次` : '你已阵亡 · 继续观战，队伍共享最终胜负'}</small></div>}

        {scopeOpen && (
          <div className="popover scope" role="dialog" aria-label="规则范围">
            {!isTeamMode(state.mode)&&<h3>{identity ? '身份场规则' : '演示范围'}</h3>}
            {isTeamMode(state.mode) ? <ModeRules mode={state.mode}/> : config.skillDemo && config.chars.includes('songml') ? <ul><li>宋美龄技能试演：六人，无身份与距离。</li><li>初始体力2/3，丽质额外摸两张，手牌上限始终+2。</li><li>挽尊全部置底后合并触发慈幼；可选择牌顶或牌底，排列后按座次循环发完。</li><li>弃牌堆洗回牌堆不触发慈幼；电脑采用简单策略。</li></ul> : config.skillDemo ? <ul><li>{identity ? '盟友视角技能试演：五人身份场，你为参谋，蒋介石为司令。' : '角色技能试演：六人，无身份与距离。'}</li><li>使用正式对局的角色属性与技能结算。</li><li>电脑采用简单策略。</li><li>尚无延时锦囊，仅处理现有手牌区、装备区。</li></ul> : identity ? (
              <ul>
                <li>五人：司令（主公）1、参谋（忠臣）1、特务（内奸）1、叛徒（反贼）2</li>
                <li>司令身份公开、体力上限 +1，从司令开始行动；其余身份阵亡时公开</li>
                <li>距离按存活座次计算，±1 座驾修正距离；攻击范围等于武器射程（无武器为 1）</li>
                <li>军争第一批：酒、汤普森、勃朗宁、毛瑟枪、狙击枪、防弹衣、护心镜、轿车、摩托</li>
                <li>锦囊：无中生有、决斗、帮派火并（南蛮入侵）、枪林弹雨（万箭齐发）、过河拆桥、顺手牵羊、暗杀；暂无无懈可击</li>
                <li>体力归零进入濒死，从当前回合角色起依次询问是否使用【桃】</li>
                <li>击杀叛徒摸三张；司令误杀参谋弃光手牌</li>
                <li>已接入技能：{CHARACTERS.filter((c) => skillsOf(c.id).length).map((c) => c.name).join('、')}；其余角色为白板</li>
              </ul>
            ) : (
              <ul>
                <li>六人 4/4 白板，无角色技能、无身份与距离</li>
                <li>【杀】每回合限一次，【闪】响应，【桃】回复，【无中生有】摸两张</li>
                <li>回合结束时手牌多于体力值须弃牌，本人自选，电脑自动</li>
                <li>体力归零直接阵亡</li>
              </ul>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setScopeOpen(false)}>
              知道了
            </button>
          </div>
        )}

        {state.huidi && <div className="skill-schedule" aria-label="毁堤进程"><strong>毁堤 · 已发动</strong><span className={state.round === state.huidi.floodRound ? 'current' : ''}>第 {state.huidi.floodRound} 轮 · 冲淹</span><span className={state.round >= state.huidi.aftermathRound ? 'current' : ''}>第 {state.huidi.aftermathRound} 轮 · 余祸</span></div>}

        {settingsOpen && (
          <div className="popover settings" role="dialog" aria-label="设置">
            <h3>设置</h3>
            <label className="toggle">
              <input type="checkbox" checked={reduced} onChange={(e) => setReducedPref(e.target.checked)} />
              <span>减少动态效果</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={sfx.on} onChange={(e) => setSfx({ on: e.target.checked })} />
              <span>音效</span>
            </label>
            <label className="sfx-volume">
              <span>音量</span>
              <input type="range" min={0} max={100} step={5} value={Math.round(sfx.vol * 100)} disabled={!sfx.on} aria-label="音效音量" onChange={(e) => setSfx({ vol: Number(e.target.value) / 100 })} />
              <span className="sfx-volume-num">{Math.round(sfx.vol * 100)}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={fastAi} onChange={(e) => setFastAi(e.target.checked)} />
              <span>对手快速行动</span>
            </label>
            <div className="pop-actions">
              <button type="button" className="btn btn-ghost" onClick={onRestart}>
                重新开局
              </button>
              <button type="button" className="btn btn-ghost" onClick={onMenu}>
                主菜单
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setSettingsOpen(false)}>
                关闭
              </button>
            </div>
          </div>
        )}

        {/* 座位 */}
        {state.players.map((p) => {
          const isTurn = state.turn === p.id && state.phase !== 'over';
          const respondingSeat = responding && p.id === HUMAN;
          const dyingSeat = state.phase === 'dying' && state.dying?.victim === p.id;
          const phaseText = dyingSeat ? '濒死' : respondingSeat ? '响应中' : skill?.type === 'wanzun' && skill.queue[0] === p.id ? '置底中' : state.phase === 'skill' && skill?.type === 'fudi' && skill.source === p.id ? '附敌' : state.phase === 'skill' && skill?.type === 'shouxi' && skill.target === p.id ? '受袭' : isTurn && state.phase === 'skill' && (skill?.type === 'fudi' || skill?.type === 'shouxi') ? '结算中' : isTurn ? (state.phase === 'skill' ? skill?.type === 'chongyan' ? '准备中' : skill?.type === 'wanzun' ? '挽尊' : skill?.type === 'ciyou' ? '慈幼' : skill?.type === 'fenggong' ? '觉醒中' : skill?.type === 'jianbonus' ? '除奸' : skill?.type === 'shouxi' || skill?.type === 'jianswap' ? '受袭' : skill?.type === 'fudi' ? '附敌' : skill?.type === 'guilu' ? '归路' : skill?.type === 'kaige' ? '慨歌' : skill?.type === 'huomo' ? (skill.when === 'prepare' ? '起笔' : '活墨') : '联谋' : state.phase === 'resolving' ? '结算中' : state.phase === 'discard' ? '弃牌中' : '出牌中') : null;
          let note: string | null = null;
          // 只有【杀】本身可用、且确实因距离被排除时才标“超出范围”；次数用尽等原因由提示行说明
          if (state.mode !== 'demo6' && choosingSha && shaUsable && p.id !== HUMAN && p.alive && !targets.includes(p.id) && distance(state, HUMAN, p.id) > range) note = `距离 ${distance(state, HUMAN, p.id)} · 超出范围`;
          return (
            <div key={p.id} className={`seat-slot slot-${p.seat}${pickerView?.target === p.id ? ' is-zone-target' : ''}`} data-pid={p.id}>
              <Seat
                skillView={localSeatPresentation(state,p.id)}
                player={p}
                reduced={reduced}
                big={p.id === HUMAN}
                isTurn={isTurn}
                phaseText={phaseText}
                targetable={targets.includes(p.id)}
                targeted={huomoAsk ? huomoAsk.target === p.id : fudiAsk ? fudiAsk.target === p.id : wyq ? wyq.target === p.id || wyq.from === p.id : modifying && skill?.type === 'target' ? skill.candidate === p.id : state.selectedTargets.includes(p.id)}
                aimedAt={!!state.aim && (state.aim.targets ?? [state.aim.target]).includes(p.id) && (state.phase === 'resolving' || state.phase === 'respond')}
                dying={dyingSeat}
                hurt={state.hurt}
                badge={roleBadge(state, p, roleGuesses)}
                onGuessRole={identity && p.id !== HUMAN && !p.roleOpen && p.alive ? anchor => {
                  guessAnchor.current = anchor;
                  const r = anchor.getBoundingClientRect();
                  setGuessPicker({ playerId: p.id, x: Math.max(12, Math.min(r.left, innerWidth - 312)), y: Math.max(12, Math.min(r.bottom + 8, innerHeight - 350)) });
                } : undefined}
                note={note}
                fudiBy={state.players.filter((z) => z.fudi?.some((e) => e.pid === p.id)).flatMap((z) => z.fudi!.filter((e) => e.pid === p.id).map((e) => `${nameOf(state, z.id)}·${e.type.slice(0, 2)}`))}
                onClick={() => dispatch(huomoAsk ? { type: 'HUOMO_TARGET', playerId: p.id } : fudiAsk ? { type: 'FUDI_TARGET', playerId: p.id } : { type: modifying ? 'SKILL_SELECT' : 'TOGGLE_TARGET', playerId: p.id })}
              />
            </div>
          );
        })}

        {aimLines.map((g) => (
          <AimBeam key={g.key} g={g} />
        ))}

        {/* 操作区 + 手牌 */}
        <div className="dock">
          <div className="actions">
            <div className="btn-row">
              {offering && <><button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'LIANMOU_OFFER', accept: true })}>助摸一张 · 获得盟</button><button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'LIANMOU_OFFER', accept: false })}>不参与</button></>}
              {modifying && skill?.type === 'target' && <><button type="button" aria-pressed={skill.operation === 'add'} className="btn btn-secondary" disabled={!canAddTarget} title={canAddTarget ? undefined : '没有可增加的合法目标'} onClick={() => dispatch({ type: 'SKILL_MODE', operation: 'add' })}>增加目标</button><button type="button" aria-pressed={skill.operation === 'remove'} className="btn btn-secondary" disabled={!canRemoveTarget} title={canRemoveTarget ? undefined : '当前没有可移除的目标'} onClick={() => dispatch({ type: 'SKILL_MODE', operation: 'remove' })}>移除目标</button><button type="button" className="btn btn-primary" disabled={skill.candidate === null} title={skill.candidate === null ? '请先选择一名目标' : undefined} onClick={() => dispatch({ type: 'SKILL_CONFIRM' })}>确认调整</button><button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: 'SKILL_PASS' })}>保持不变</button></>}
              {guiluAsk && (
                <>
                  {Array.from({ length: guiluAsk.max + 1 }, (_, x) => (
                    <button key={x} type="button" className={x ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => dispatch({ type: 'GUILU', x })}>
                      {x ? `失去 ${x} 点${x >= human.hp ? ' · 濒死' : ''}` : '不失去'}
                    </button>
                  ))}
                </>
              )}
              {kaigeAsk && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'KAIGE', use: true })}>慨歌 · 跟进</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'KAIGE', use: false })}>不发动</button>
                </>
              )}
              {converting && (
                <>
                  <button type="button" className={`btn btn-skill ${(state.guiluAs ?? 'ansha') === 'ansha' ? 'is-on' : ''}`} aria-pressed={(state.guiluAs ?? 'ansha') === 'ansha'} onClick={() => dispatch({ type: 'GUILU_AS', as: 'ansha' })}>当作暗杀</button>
                  <button type="button" className={`btn btn-skill ${state.guiluAs === 'juedou' ? 'is-on' : ''}`} aria-pressed={state.guiluAs === 'juedou'} onClick={() => dispatch({ type: 'GUILU_AS', as: 'juedou' })}>当作决斗</button>
                </>
              )}
              {fudiAsk && (
                <>
                  {equipList(human).map((c) => (
                    <button key={c.id} type="button" className="btn btn-secondary" aria-pressed={fudiAsk.cardId === c.id} onClick={() => dispatch({ type: 'FUDI_CARD', cardId: c.id })}>
                      交出{CARD_DEFS[c.kind].name}
                    </button>
                  ))}
                  <button type="button" className="btn btn-primary" disabled={fudiAsk.cardId === null || fudiAsk.target === null} title={fudiAsk.cardId === null ? '请先选择一张牌' : fudiAsk.target === null ? '请选择一名角色' : undefined} onClick={() => dispatch({ type: 'FUDI_CONFIRM' })}>附敌 · 交出</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'FUDI_PASS' })}>不发动</button>
                </>
              )}
              {shouxiAsk && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'SHOUXI', judge: true })}>受袭 · 判定</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'SHOUXI', judge: false })}>不判定</button>
                </>
              )}
              {swapAsk && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'JIANSWAP', use: true })}>用奸替换</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'JIANSWAP', use: false })}>不替换</button>
                </>
              )}
              {bonusAsk && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'JIANBONUS', use: true })}>移去 1 张奸 · 伤害 +1</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'JIANBONUS', use: false })}>保留</button>
                </>
              )}
              {wyq && (
                <>
                  <button type="button" className="btn btn-primary" disabled={wyq.target === null || (wyq.mode === 'zhijian' && !wyq.cards.length)} title={wyq.target === null ? '请先选择角色' : undefined} onClick={() => dispatch({ type: 'WYQ_CONFIRM' })}>
                    {wyq.mode === 'zhijian' ? `扣为奸${wyq.cards.length ? `（${wyq.cards.length} 张）` : ''}` : '除奸 · 暗杀'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'WYQ_MODE', mode: null })}>取消</button>
                </>
              )}
              {myTurn && !wyq && (
                <>
                  {selHidden ? (
                    <button type="button" className="btn btn-primary" onClick={() => sel && dispatch({ type: 'INK_REVEAL', playerId: HUMAN, cardId: sel.id })}>
                      揭示使用
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled={!playState.ok} title={playState.ok ? undefined : playState.reason} onClick={() => dispatch({ type: 'PLAY' })}>
                      出牌
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" disabled={!sel || (!!state.inkCommit && !state.selectedTargets.length)} title={state.inkCommit ? '明示的墨水牌必须使用' : sel ? undefined : '尚未选牌'} onClick={onCancel}>
                    {cancelLabel}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={!!state.inkCommit} title={state.inkCommit ? '明示的墨水牌必须先使用' : undefined} onClick={() => dispatch({ type: 'END_TURN' })}>
                    结束回合
                  </button>
                  {hasLocalSkill(state,HUMAN,'anliu') && (
                    <button type="button" className={`btn btn-skill ${state.anliuMode ? 'is-on' : ''}`} aria-pressed={state.anliuMode} disabled={!state.anliuMode && !anliuState.ok} title={state.anliuMode ? '再次点击取消暗流' : anliuState.ok ? '出牌阶段限一次：将一张牌当作【暗杀】使用' : anliuState.reason} onClick={() => dispatch({ type: 'TOGGLE_ANLIU' })}>
                      {state.anliuMode ? '取消暗流' : human.anliuUsed ? '暗流 · 已用' : '暗流'}
                    </button>
                  )}
                  {hasLocalSkill(state,HUMAN,'huomo') && <button type="button" className="btn btn-skill" disabled={!huomoState.ok} title={huomoState.ok ? '出牌阶段限一次：查看一名角色的手牌，可以使用其中一张墨水牌（不限距离与次数）' : huomoState.reason} onClick={() => dispatch({ type: 'HUOMO_START', playerId: HUMAN })}>{human.huomoPlay ? '活墨 · 已用' : '活墨'}</button>}
                  {hasLocalSkill(state,HUMAN,'bangzhu') && <button type="button" className="btn btn-skill" disabled={!bangzhuState.ok} title={bangzhuState.ok ? '出牌阶段限一次：失去 1 点体力，视为使用【帮派火并】' : bangzhuState.reason} onClick={() => dispatch({ type: 'BANGZHU', playerId: HUMAN })}>{human.bangzhuUsed ? '帮主 · 已用' : '帮主'}</button>}
                  {hasLocalSkill(state,HUMAN,'chujian') && (
                    <>
                      <button type="button" className="btn btn-skill" disabled={!zhijianState.ok} title={zhijianState.ok ? '将至多 2 张手牌扣置于一名其他角色，作为“奸”（每名角色本回合限一次）' : zhijianState.reason} onClick={() => dispatch({ type: 'WYQ_MODE', mode: 'zhijian' })}>置奸</button>
                      <button type="button" className="btn btn-skill" disabled={!chujianState.ok} title={chujianState.ok ? '出牌阶段限一次：移去一名角色的两张“奸”，视为对一名有“奸”的角色使用无距离限制的【暗杀】' : chujianState.reason} onClick={() => dispatch({ type: 'WYQ_MODE', mode: 'chujian' })}>{human.chujianUsed ? '除奸 · 已用' : '除奸'}</button>
                    </>
                  )}
                  {hasLocalSkill(state,HUMAN,'huidi') && <button type="button" className="btn btn-skill" disabled={!huidiState.ok} title={huidiState.ok ? '限定技：下轮冲淹，再下一轮余祸' : huidiState.reason} onClick={() => dispatch({ type: 'USE_HUIDI', playerId: HUMAN })}>毁堤{human.huidiUsed ? ' · 已用' : ' · 限定'}</button>}
                  {hasLocalSkill(state,HUMAN,'wanzun') && <button type="button" className="btn btn-skill" disabled={!wanzunState.ok} title={wanzunState.ok ? '令体力值更高的角色按座次各将一张牌置底' : wanzunState.reason} onClick={() => dispatch({ type: 'USE_WANZUN', playerId: HUMAN })}>挽尊{human.wanzunUsed ? ' · 已用' : ''}</button>}
                </>
              )}
              {discarding && (
                <>
                  <button type="button" className="btn btn-danger" disabled={picked !== need} title={picked === need ? undefined : `还需选择 ${need - picked} 张`} onClick={() => dispatch({ type: 'CONFIRM_DISCARD' })}>
                    确认弃牌
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={picked === 0} title={picked ? undefined : '尚未选择弃牌'} onClick={() => dispatch({ type: 'CLEAR_DISCARD' })}>
                    重选
                  </button>
                </>
              )}
              {responding && (
                <>
                  <button type="button" className="btn btn-primary" disabled={!shanSelected} title={shanSelected ? undefined : `请先选择一张【${state.ask ? CARD_DEFS[state.ask.need].name : '闪'}】`} onClick={() => sel && dispatch({ type: 'RESPOND', cardId: sel.id })}>
                    响应
                  </button>
                  {state.ask?.weian && (
                    <button type="button" className="btn btn-skill" title={state.ask.weian === 1 ? '弃置你所有的手牌，此杀对你无效' : '弃置来源的一张牌，此杀对你无效；直至你的下个回合开始失去危安'} onClick={() => dispatch({ type: 'WEIAN' })}>
                      危安{state.ask.weian === 2 ? '·二' : ''}
                    </button>
                  )}
                  {state.ask?.mirror && (
                    <button type="button" className="btn btn-secondary" title="翻开牌堆顶一张牌：红色视为打出【闪】，黑色则仍可出闪或放弃" onClick={() => dispatch({ type: 'MIRROR_JUDGE' })}>
                      护心镜判定
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" title={respondInfo?.pred.uncertain ? '不打出响应牌，继续结算（之后还会询问受袭判定）' : '不打出响应牌，承受这张牌的效果'} onClick={() => dispatch({ type: 'GIVE_UP' })}>
                    {respondInfo ? (respondInfo.pred.uncertain ? '继续结算' : `承受 ${respondInfo.pred.amount} 点伤害`) : '放弃'}
                  </button>
                </>
              )}
              {askingMe && (
                <>
                  <button type="button" className="btn btn-primary" disabled={!hasTao} title={hasTao ? undefined : '你没有【桃】，自救可用【酒】'} onClick={() => dispatch({ type: 'DYING_SAVE' })}>
                    使用桃
                  </button>
                  {inkInHand.length > 0 && (
                    <button type="button" className="btn btn-secondary" title="明示一张墨水牌：是【桃】（自救时也可为【酒】）则生效，否则作废" onClick={() => dispatch({ type: 'INK_DYING', cardId: inkInHand[0].id })}>
                      试用墨水牌
                    </button>
                  )}
                  {canJiuSelf && (
                    <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'DYING_JIU' })}>
                      使用酒
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'DYING_PASS' })}>
                    不救
                  </button>
                </>
              )}
            </div>
          </div>
          <Hand
            cards={human.hand}
            arriving={arriving}
            selectedIds={discarding ? state.discardSel : fudiAsk ? (fudiAsk.cardId ? [fudiAsk.cardId] : []) : wyq?.mode === 'zhijian' ? wyq.cards : state.selectedCardId ? [state.selectedCardId] : []}
            mode={discarding ? 'discard' : 'play'}
            usable={handUsable}
            interactive={(myTurn || responding || discarding || !!fudiAsk) && human.alive}
            onSelect={(id) => dispatch(discarding ? { type: 'TOGGLE_DISCARD', cardId: id } : fudiAsk ? { type: 'FUDI_CARD', cardId: id } : { type: 'SELECT_CARD', cardId: id })}
            reduced={reduced}
            onPreview={setPreviewId}
            isInkHidden={hidden}
          />
        </div>
        <CardDetail card={detailCard} notes={detailNotes} asKind={detailAs} />
        <SongSkillPanel state={state} dispatch={dispatch} />
        {config.tutorial && <TutorialCoach state={state} onExit={onMenu} />}

        {huomoAsk && (() => {
          const x = Math.max(0, human.hp);
          const prep = huomoAsk.when === 'prepare';
          const tgt = huomoAsk.target;
          const hand = tgt === null ? [] : state.players[tgt].hand.filter((c) => !c.virtual);
          const top = prep && huomoAsk.order ? huomoAsk.order.map((id) => state.deck.find((c) => c.id === id)!).filter(Boolean) : [];
          const takeable = new Set(tgt === null || prep ? [] : huomoTakeable(state, HUMAN, tgt).map((c) => c.id));
          const pick = (id: string) => dispatch({ type: 'HUOMO_PICK', cardId: id });
          const cardBtn = (c: (typeof hand)[number], enabled: boolean, why?: string) => (
            <button key={c.id} type="button" className={`huomo-card ${c.ink ? 'is-ink' : ''} ${prep ? '' : 'take-mode'}`} aria-pressed={huomoAsk.picks.includes(c.id)} disabled={!enabled} title={enabled ? undefined : why} onClick={() => pick(c.id)}>
              <span className="huomo-face"><CardFace card={c} /></span>
              {c.ink && <i className="huomo-inkmark">墨</i>}
            </button>
          );
          return (
            <section className="huomo-panel" role="dialog" aria-label={prep ? '起笔' : '活墨'}>
              <header className="huomo-head">
                <h2>{prep ? '起笔' : '活墨'}</h2>
                <p>{tgt === null ? '点选一名角色' + (prep ? '（可以是自己）' : '') : prep ? `${nameOf(state, tgt)} 的手牌与牌堆顶 ${x} 张 · 可调换牌堆顶顺序，并选择至多 ${x} 张用墨水污染` : `${nameOf(state, tgt)} 的手牌 · 可以使用其中一张墨水牌（不限距离与次数）`}</p>
              </header>
              {tgt !== null && (
                <div className="huomo-rows">
                  <div className="huomo-row">
                    <h3>手牌</h3>
                    <div className="huomo-cards">
                      {hand.map((c) => (prep ? cardBtn(c, !c.ink, '已经是墨水牌') : cardBtn(c, takeable.has(c.id), c.ink ? '此刻不能使用这张牌' : '不是墨水牌')))}
                      {!hand.length && <span className="huomo-empty">没有手牌</span>}
                    </div>
                  </div>
                  {prep && (
                    <div className="huomo-row">
                      <h3>牌堆顶（左边先摸 · 按住拖动调换顺序，点击选择污染，也可聚焦后用 ← → 调序）</h3>
                      <div className="huomo-cards">
                        {top.map((c, i) => (
                          <div
                            key={c.id}
                            className={`huomo-slot${hmDrag === c.id ? ' is-drag-source' : ''}${hmDrop === c.id && hmDrag !== c.id ? ' is-drop-target' : ''}`}
                            draggable={top.length > 1}
                            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setHmDrag(c.id); setHmDrop(null); }}
                            onDragOver={(e) => { if (!hmDrag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setHmDrop(c.id); }}
                            onDrop={(e) => { e.preventDefault(); if (hmDrag && e.dataTransfer.getData('text/plain') === hmDrag) dispatch({ type: 'HUOMO_REORDER', cardId: hmDrag, targetId: c.id }); setHmDrag(null); setHmDrop(null); }}
                            onDragEnd={() => { setHmDrag(null); setHmDrop(null); }}
                            onKeyDown={(e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); e.stopPropagation(); dispatch({ type: 'HUOMO_MOVE', cardId: c.id, dir: e.key === 'ArrowLeft' ? -1 : 1 }); }}
                          >
                            <span className="huomo-pos">第 {i + 1} 张</span>
                            {cardBtn(c, !c.ink, '已经是墨水牌')}
                            <span className="huomo-drag-hint" aria-hidden>{hmDrop === c.id && hmDrag !== c.id ? '松开放在这里' : hmDrag === c.id ? '正在拖动' : '拖动排序'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="huomo-actions">
                {prep ? (
                  <button type="button" className="btn btn-primary" disabled={tgt === null} onClick={() => dispatch({ type: 'HUOMO_CONFIRM' })}>
                    确定（污染 {huomoAsk.picks.length}/{x}）
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary" disabled={tgt === null || !huomoAsk.picks.length} title={!huomoAsk.picks.length ? '选择一张可用的墨水牌' : undefined} onClick={() => dispatch({ type: 'HUOMO_CONFIRM' })}>
                    使用这张墨水牌
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'HUOMO_SKIP' })}>{prep ? (tgt === null ? '不发动' : '不污染') : tgt === null ? '取消' : '看完了'}</button>
              </div>
            </section>
          );
        })()}
        {state.phase === 'skill' && skill?.type === 'fenggong' && skill.source === HUMAN && (
          <section className="fenggong-panel" role="dialog" aria-label="逢共觉醒">
            <header className="fenggong-head">
              <span className="fenggong-tag">觉醒技 · {skill.when === 'play' ? '出牌阶段' : '准备阶段'}</span>
              <h2>逢共</h2>
              <p>蓝萍更名为“江青”，从以下三项中选择两项</p>
            </header>
            <div className="fenggong-options">
              {(
                [
                  [1, '壹', '危安·二', skill.when === 'play' ? '失去戏骨，强化危安' : '强化危安', '被杀指定时，弃置来源的一张牌令此杀无效；之后失去危安，直至你的下个回合开始。'],
                  [2, '贰', '乱权', '失去戏骨，获得乱权', '跳过弃牌阶段；摸牌阶段额外摸 2 张；杀的次数 +1；没有危安时，受到的伤害 +1。'],
                  [3, '叁', '体力', '体力上限 +1', '增加 1 点体力上限，并回复 1 点体力。'],
                ] as const
              ).map(([k, num, title, sub, text]) => {
                const on = skill.picks.includes(k);
                return (
                  <button key={k} type="button" className="fenggong-option" aria-pressed={on} disabled={!on && skill.picks.length >= 2} title={!on && skill.picks.length >= 2 ? '已选满两项，先取消一项' : undefined} onClick={() => dispatch({ type: 'FENGGONG_TOGGLE', pick: k })}>
                    <i className="fg-num">{num}</i>
                    <b>{title}</b>
                    <em>{sub}</em>
                    <span>{text}</span>
                    {on && <i className="fg-seal">已选</i>}
                  </button>
                );
              })}
            </div>
            <button type="button" className="btn btn-primary" disabled={skill.picks.length !== 2} title={skill.picks.length === 2 ? undefined : '请选择两项'} onClick={() => dispatch({ type: 'FENGGONG_CONFIRM' })}>
              确认觉醒（已选 {skill.picks.length}/2）
            </button>
          </section>
        )}
        {flooding && skill?.type === 'chongyan' && <section className="flood-panel" role="dialog" aria-label="冲淹保留牌选择"><h2>冲淹 <small>盟 · 每区可保留一张</small></h2><p>点选要保留的牌，再次点击取消。不选则弃置该区域全部牌。</p>{(['hand', 'equip'] as const).map(area => <div key={area} className="flood-area"><h3>{area === 'hand' ? '手牌区' : '装备区'}</h3><div className="flood-cards">{(area === 'hand' ? human.hand : equipList(human)).map(c => <button type="button" key={c.id} aria-pressed={(area === 'hand' ? skill.keepHand : skill.keepEquip) === c.id} onClick={() => dispatch({ type: 'FLOOD_KEEP', area, cardId: c.id })}>{SUIT_SYMBOL[c.suit]} {RANK_TEXT[c.rank]}<strong>{CARD_DEFS[c.kind].name}</strong></button>)}{!(area === 'hand' ? human.hand : equipList(human)).length && <span>无牌</span>}</div></div>)}<button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'FLOOD_CONFIRM' })}>确认保留，弃置其余</button></section>}

        {/* 战报 */}
        <aside className={`log ${logOpen ? 'open' : ''}`}>
          <button type="button" className="log-tab" onClick={() => setLogOpen((v) => !v)} aria-expanded={logOpen}>
            战报 <span className="log-count">{state.log.length}</span>
          </button>
          {logOpen && (
            <div className="log-panel">
              <div className="log-head">
                <span>战报</span>
                <button type="button" className="log-close" onClick={() => setLogOpen(false)} aria-label="收起战报">
                  收起
                </button>
              </div>
              <LogList state={state} />
            </div>
          )}

        </aside>

        {state.phase === 'over' && state.result && <ResultOverlay state={state} onRestart={onRestart} onMenu={onMenu} />}
        {guessPicker && <RoleGuessMenu name={nameOf(state, guessPicker.playerId)} current={roleGuesses[guessPicker.playerId]} x={guessPicker.x} y={guessPicker.y} onClose={closeGuess} onChoose={role => { setRoleGuesses(old => ({ ...old, [guessPicker.playerId]: role })); closeGuess(); }} />}
      </div>
      <TargetCardPickerHost view={pickerView} dispatch={dispatch} reduced={reduced} />
      <CardTransferLayer flights={flights} onDone={transferDone} viewerIsShinji={hasLocalSkill(state,HUMAN,'moshui')} />
      <SkillCutinLayer cutin={cutin} />
      {cardsOpen && <div className="codex-overlay" role="dialog" aria-modal="true" aria-label="卡牌图鉴"><CardGallery initialKind={(human.hand.find((c) => c.id === (previewId ?? state.selectedCardId)) ?? human.hand[0])?.kind} onBack={() => setCardsOpen(false)} /></div>}
        {codexOpen && <div className="codex-overlay" role="dialog" aria-modal="true" aria-label="名人图鉴"><CodexScreen initialId={human.charId} onBack={() => setCodexOpen(false)} /></div>}
    </>
  );
}

function LogList({ state }: { state: GameState }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [state.log.length]);
  return (
    <ol className="log-list" ref={ref}>
      {state.log.map((l) => (
        <li key={l.id} className={`tone-${l.tone}`}>
          {l.text}
        </li>
      ))}
    </ol>
  );
}
