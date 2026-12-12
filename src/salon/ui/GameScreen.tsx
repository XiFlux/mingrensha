import { forTableRender } from '../native';
import { createPortal } from 'react-dom';
import { ClockContext, DecisionClock, type ClockView } from '../online/DecisionClock';
import type { Member, Surrender } from '../online/types';
import { duBoardChoice } from './DuBoardChoice';
import { WorkbenchHeading } from './SkillStudio';
import { BoardEffects, useBoardEffects } from './BoardEffects';
import { SettingsPanel } from './SettingsPanel';
import { UiIcon } from './UiIcon';
import { observeEight, responseProgress } from '../game/eightMetrics';
import '../styles/identity-eight.css';
import { isIdentityMode } from '../game/roles';
import { turnPhaseLabel } from './turnPhaseLabel';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { CARD_DEFS, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import { ROLES } from '../game/roles';
import { isTeamMode, modeGoal, TEAM_NAMES } from '../game/modes';
import { ModeRules } from './ModeRules';
import { KATSURAGI_OPTIONS } from '../game/skills';
import { SkillDock, SkillAction, SkillChoices,SkillOwnerContext } from './SkillDock';
import {
  aiDecide,
  bingjianReady, bingjianSha,
  aoeTargets,
  attackRange,
  cardUsability,
  createGame,
  discardNeed,
  handLimit,
  wanzunUsability,
  distance,
  dyingAsker,
  humanId,
  legalTargets,
  nameOf,
  playButtonState,
  reducer,
  selectedCard,
  skillTargetOptions,
  huidiUsability,
  juntongUsability,
  maxTargets,
  taoNeeded,
  zhijianUsability,
  chujianUsability,
  zhijianTargets,
  chujianFroms,
  chujianTargets,
  duBangzhuUsability, bangzhuUsability, inkDeclareOptions, jinfuUsability, xiongboUsability, wanzunCandidates, floodDropCount,
  huangBangzhuUsability,
  ordinaryInkOptions, xuewangReady,
  playableCard,playableCards,buildingThreshold,
  katsuragiChoices, katsuragiTargets,
  inkHidden,
  huomoUsability,
  predictDamage,
  guiluActive,
} from '../game/reducer';
import type { GameConfig, GameState, Player, SeatPos, Role } from '../game/types';
import { takeView } from '../game/reducer';
import { TargetCardPickerHost } from './TargetCardPicker';
import { CardTransferLayer, captureTransferAnchors, useCardTransfers } from './CardTransferLayer';
import { TableScene } from '../scene/TableScene';
import { HitImpactLayer } from '../scene/vfx/HitImpactLayer';
import { PaperPlaneFlock } from '../scene/vfx/PaperPlaneFlock';
import { PyroblastVfx, pyroblastSnap } from '../scene/vfx/PyroblastVfx';

import { useHitImpacts } from './useHitImpacts';
import { StageVfxCanvas } from '../scene/vfx/StageVfxCanvas';
import { useStageShake } from '../scene/vfx/cameraShake';
import { MOTION } from '../theme';
import { AIM_STAGGER } from './boardTiming';
import { AIM_MS, AimBeam, type AimGeom } from './AimBeam';
import { useTransientBattleEvent } from './useTransientBattleEvent';
import { Hand } from './Hand';
import { RoundIndicator } from './RoundIndicator';
import { HandCardDetail } from './CardDetail';
import { CardFace } from './CardFace';
import { OpeningHand } from './OpeningHand';
import { CiyouChoice, SongSkillPanel } from './SongSkillPanel';
import { ResultOverlay } from './ResultOverlay';
import { Seat } from './Seat';
import { CodexScreen } from './CodexScreen';
import { CardGallery } from './CardGallery';
import { TutorialCoach } from './TutorialCoach';
import { RoleGuessMenu } from './RoleGuessMenu';
import { useSkillActivations } from './useSkillActivations';
import { useGameSfx } from '../audio/useGameSfx';
import { clearCardVoices } from '../audio/cardVoice';
import { SkillCutinLayer, useSkillCutin } from './SkillCutin';
import { canReadInk } from '../game/ink';
import { HuangBangzhuPanel } from './RevisionSkillPanels';
import {InkTypeControls} from './InkTypeControls';
import {useBoardSkillChoice, useShuluChoice} from './BoardSkillChoice';
import {InkStudyPanel} from './InkStudyPanel';
import {XuSkillPanel} from './XuSkillPanel';
import { InlinePackageDecision,isInlinePackagePrompt,legacyVolleyCharge,PackageDecision,usePackageBoardChoice } from '../packages/PackageDecision';
import { PackageEffects } from '../packages/PackageEffects';
import { usesMechanic } from '../packages/mechanics';
import { packageActions, publicVolleyCharge } from '../game/reducer';
import { installedBaseRules,rememberMatch,saveMatch,clearDecision } from '../packages/catalog';

// These actions update the pending choice without moving a card between zones.
const selectionActions: ReadonlySet<Parameters<typeof reducer>[1]['type']> = new Set([
  'SELECT_CARD', 'TOGGLE_TARGET', 'CANCEL_TARGET', 'CANCEL', 'TOGGLE_DISCARD', 'CLEAR_DISCARD',
]);

type GameSpeed = 'slow' | 'mid' | 'fast';
const SPEED_MS: Record<GameSpeed, number> = { slow: 1400, mid: 1000, fast: 500 };

function roundLabel(round: number): string {
  const digits = '零一二三四五六七八九';
  if (round < 10) return digits[round];
  if (round < 100) return `${round < 20 ? '' : digits[Math.floor(round / 10)]}十${round % 10 ? digits[round % 10] : ''}`;
  return String(round);
}

/** 角色框上的身份标识：司令公开；本人可见自己；其余阵亡后公开 */
function roleBadge(identity: boolean, viewer: number, p: Player, guesses: Partial<Record<number, Role>>) {
  if (p.team) return {text:TEAM_NAMES[p.team],role:p.team};
  if (!identity) return null;
  if (p.role && (p.roleOpen || p.id === viewer)) return { text: ROLES[p.role].name, role: p.role };
  const guess = guesses[p.id];
  return guess ? { text: ROLES[guess].name, role: guess, guessed: true } : { text: '？', role: 'hidden' as const };
}

interface Props {
  config: GameConfig;
  reduced: boolean;
  setReducedPref: (v: boolean) => void;
  onRestart: () => void;
  onMenu: () => void;
  /** 独立验收夹具可提供真实规则快照；产品入口始终从 config 建局。 */
  initialState?: GameState;
  localSession?:string;
  online?: { state: GameState; decisionScope?:string; version?: number; canAct: boolean; canDraftNext?: boolean; pendingPlayCardId?: string; pendingLabel?: string; predictedRange?: number; confirmedRange?:number; connected?: boolean; members?:Member[]; host?:number; clock?:ClockView|null; rematch?:boolean; surrender?:Surrender; onSurrender?:()=>void; onEscape?:()=>void; dispatch: (a: Parameters<typeof reducer>[1]) => void | Promise<void> };
}

function PendingActionHint({label,range}:{label:string;range?:number}) {
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setSlow(true),1000);
    return ()=>window.clearTimeout(timer);
  },[]);
  return <p className="hint" role="status">{slow?'等待服务器确认…':label}
    {range !== undefined && <span className="hint-sub">预计攻击范围 {range}</span>}
  </p>;
}

export function GameScreen({ config, reduced, setReducedPref, onRestart: restartParent, onMenu: menuParent, initialState, online,localSession }: Props) {
  const [localState, rawDispatch] = useReducer(reducer, config, c=>online?.state??initialState??createGame({...c,baseRules:c.baseRules??installedBaseRules()}));
  const lastLocal=useRef(localState);
  lastLocal.current=localState;
  useEffect(()=>{
    if(!localSession)return;
    rememberMatch(localSession,config);
    const flush=()=>saveMatch(localSession,lastLocal.current);
    const hide=()=>{if(document.hidden)flush();};
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',hide);
    return ()=>{window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',hide);};
  },[localSession,config]);
  useEffect(()=>{
    if(!localSession)return;
    const timer=window.setTimeout(()=>saveMatch(localSession,lastLocal.current),500);
    return ()=>clearTimeout(timer);
  },[localSession,localState]);
  const [onlineXuView, setOnlineXuView] = useState(false);
  const [stageReady,setStageReady]=useState(false);
  const stillSkills=reduced || !stageReady;
  const snapshot = online?.state;
  const state = useMemo(() => {
    if (snapshot) return forTableRender({...snapshot,xuView:onlineXuView});
    const view=forTableRender({...localState,publicVolleyCharge:null});
    const charge=publicVolleyCharge(view);
    return charge ? forTableRender({...view,publicVolleyCharge:charge}) : view;
  },[snapshot,onlineXuView,localState]);
  const HUMAN = useMemo(() => humanId(state), [state]);
  const rememberExperiment = useCallback((exitReason?: string) => {
    if (online || !state.eightMetrics) return;
    const ended = state.phase === 'over' ? state : observeEight({ ...state, phase: 'over' }, false);
    try {
      localStorage.setItem('mrs.identity8.last-record', JSON.stringify({
        source: 'local', version: ended.eightMetrics?.version, humanSeats: [HUMAN],
        result: state.phase === 'over' ? state.result : { abandoned: true, reason: exitReason },
        metrics: ended.eightMetrics,
      }));
    } catch { /* Storage restrictions must not interrupt a game. */ }
  }, [online, state, HUMAN]);
  const onMenu = () => { rememberExperiment('返回主页'); menuParent(); };
  const onRestart = () => { rememberExperiment('重新开局'); restartParent(); };
  useEffect(() => {
    if (state.phase === 'over') rememberExperiment();
  }, [state.phase, rememberExperiment]);
  const [skillActionRoot, setSkillActionRoot] = useState<HTMLDivElement | null>(null);
  const skillFlash = useSkillActivations(state.boardCues, state.players, online?.connected ?? true, !online && !initialState);
  useGameSfx(state, online?.connected ?? true,!initialState);
  const cueClock = useRef(0);
  useLayoutEffect(()=>{cueClock.current=performance.now();},[state]);
  const charge = state.publicVolleyCharge === undefined ? legacyVolleyCharge(state.skillPrompt) : state.publicVolleyCharge;
  const boardCues = useBoardEffects(state, reduced, online?.connected ?? true, cueClock, charge);
  const inkStarted = boardCues.filter(c => c.kind === 'ink').slice(-1)[0]?.started;
  const cutin = useSkillCutin(state, reduced);
  const dispatch = useCallback((action: Parameters<typeof reducer>[1]) => {
    if (!selectionActions.has(action.type)) captureTransferAnchors();
    if (action.type === 'AUTO_FINISH') clearCardVoices();
    if (online) {
      // Viewing one's own buildings is local UI state, available while others act.
      if (action.type === 'XU_TOGGLE_VIEW') {
        setOnlineXuView(v => !v);
        if (online.canAct && online.state.phase === 'play') online.dispatch({type:'CANCEL'});
      } else if (online.canAct || online.canDraftNext && selectionActions.has(action.type)) return online.dispatch(action);
    } else rawDispatch(action);
  }, [online]);
  const pickerView = useMemo(() => state.phase === 'pick' ? takeView(state) : null, [state]);
  const { flights, done: transferDone } = useCardTransfers(state, reduced);
  const arriving = new Set(flights.filter(f => (f.event.to.area === 'hand'||f.event.to.area==='building') && f.event.to.pid === HUMAN).map(f => f.event.card.id));
  const flyingDiscards = useMemo(() => flights.filter(f => f.event.to.area === 'discard').map(f => f.event.card.id), [flights]);
  // 对局速度：慢 / 中 / 快，每步间隔 1.4s / 1.0s / 0.5s，默认慢，记在本机
  const [speed, setSpeedState] = useState<GameSpeed>(() => {
    try {
      const v = localStorage.getItem('mrs.speed');
      return v === 'mid' || v === 'fast' ? v : 'slow';
    } catch {
      return 'slow';
    }
  });
  const setSpeed = (v: GameSpeed) => {
    setSpeedState(v);
    try { localStorage.setItem('mrs.speed', v); } catch { /* 隐私模式下不保存 */ }
  };
  // 自动放弃无懈询问：默认关，记在本机
  const [autoWuxie, setAutoWuxieState] = useState<boolean>(() => {
    try { return localStorage.getItem('mrs.autoWuxie') === '1'; } catch { return false; }
  });
  const setAutoWuxie = (v: boolean) => {
    setAutoWuxieState(v);
    try { localStorage.setItem('mrs.autoWuxie', v ? '1' : '0'); } catch { /* 隐私模式下不保存 */ }
  };
  useEffect(() => {
    const sync = () => {
      try { setAutoWuxieState(localStorage.getItem('mrs.autoWuxie') === '1'); } catch { /* 保留当前设置 */ }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'mrs.autoWuxie' || event.key === null) sync();
    };
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // 本人阵亡后的旁观方式：继续 / 加速；未选择时弹出「你已阵亡」小牌并暂停
  const [deathChoice, setDeathChoice] = useState<null | 'watch' | 'fast'>(null);
  const [logOpen, setLogOpen] = useState(false);
  const previewId = useRef<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [huangWindow, setHuangWindow] = useState<string | null>(null);
  const playsHere = state.phase === 'play' && state.turn === HUMAN && state.players[HUMAN].alive;
  const activePlay = playsHere ? JSON.stringify([online?.decisionScope, HUMAN, state.round, state.players[HUMAN].turns, online?.clock?.clock.id]) : null;
  const huangChoosing = activePlay !== null && huangWindow === activePlay;
  // A timeout or a new decision can remove the dialog without a local click.
  useEffect(() => {
    if (huangWindow !== null && !huangChoosing) setHuangWindow(null);
  }, [huangChoosing, huangWindow]);
  const shulu = useShuluChoice(state, HUMAN, !online || online.canAct, dispatch);
  const decisionScope=online?.decisionScope??localSession??'preview';
  const packageChoice=usePackageBoardChoice(state,HUMAN,!online||online.canAct,decisionScope,dispatch,charge);
  const boardChoice = useBoardSkillChoice(state, HUMAN, !online || online.canAct, dispatch)
    ?? packageChoice ?? duBoardChoice(state, HUMAN, !online || online.canAct, dispatch) ?? shulu.choice;
  const xuPrompt=state.phase==='skill'&&state.skillPrompt;
  const xuDecision=!!xuPrompt&&((xuPrompt.type==='choujian'||xuPrompt.type==='buildingreward')?xuPrompt.queue[0]===HUMAN:xuPrompt.type==='buildingpay'&&xuPrompt.source===HUMAN);
  const inkStudy=xuPrompt && xuPrompt.type==='huomo' && xuPrompt.source===HUMAN && xuPrompt.target!==null && (!online || online.canAct) ? xuPrompt : null;
  const opening = state.phase === 'mulligan' ? state.mulligan : null;
  const songPrompt=state.skillPrompt;
  const ciyouChoose = state.phase === 'skill' && songPrompt?.type === 'ciyou' && songPrompt.source === HUMAN && songPrompt.stage === 'choose' ? songPrompt : null;
  const songDecision=songPrompt?.type==='wanzun'&&songPrompt.queue[0]===HUMAN||songPrompt?.type==='ciyou'&&songPrompt.source===HUMAN&&songPrompt.stage!=='choose';
  const overlayOpen = songDecision || !!opening || !!inkStudy || codexOpen || cardsOpen || !!pickerView || huangChoosing || xuDecision;
  const [roleGuesses, setRoleGuesses] = useState<Partial<Record<number, Role>>>({});
  const [guessPicker, setGuessPicker] = useState<{ playerId: number; x: number; y: number } | null>(null);
  const guessAnchor = useRef<HTMLButtonElement | null>(null);
  const closeGuess = useCallback(() => {
    setGuessPicker(null);
    requestAnimationFrame(() => guessAnchor.current?.focus());
  }, []);

  const flyMs = reduced ? 0 : MOTION.fly;
  const human = state.players[HUMAN];
  const isXu=usesMechanic(human,'place-building');
  const myTurn = playsHere;
  const packageSkills = useMemo(()=>myTurn ? (state.online ? state.packageActionsForViewer??[] : packageActions(state,HUMAN)) : [],[state,HUMAN,myTurn]);
  const responding = state.phase === 'respond' && (!online || online.canAct);
  const discarding = state.phase === 'discard' && (!online || online.canAct);
  const askingMe = state.phase === 'dying' && dyingAsker(state) === HUMAN;
  const need = discarding ? discardNeed(state, HUMAN) : 0;
  const picked = state.discardSel.length;
  const sel = useMemo(() => state.selectedCardId ? selectedCard(state) : null, [state]);
  const skill = state.skillPrompt;
  useEffect(()=>{if(skill?.type!=='package')clearDecision(decisionScope);},[skill?.type,decisionScope]);
  const modifying = state.phase === 'skill' && skill?.type === 'target' && skill.queue[0] === HUMAN;
  const offering = state.phase === 'skill' && skill?.type === 'lianmou' && skill.queue[0] === HUMAN;
  const flooding = state.phase === 'skill' && skill?.type === 'chongyan' && skill.playerId === HUMAN;
  const huidiState = myTurn && usesMechanic(human,'delayed-flood') ? huidiUsability(state, HUMAN) : null;
  const wanzunState = myTurn && usesMechanic(human,'deposit-bottom') ? wanzunUsability(state, HUMAN) : null;
  const juntongState = myTurn && usesMechanic(human,'search-and-play') ? juntongUsability(state, HUMAN) : null;
  const huangState = myTurn && usesMechanic(human,'matching-pair-volley') ? huangBangzhuUsability(state, HUMAN) : null;
  const canAddTarget = skill?.type === 'target' && skillTargetOptions({ ...state, skillPrompt: { ...skill, operation: 'add' } }).length > 0;
  const canRemoveTarget = skill?.type === 'target' && skill.targets.length > 0;
  const wyq = myTurn ? state.wyq ?? null : null;
  const zhijianState = myTurn && usesMechanic(human,'mark-prey') ? zhijianUsability(state, HUMAN) : null;
  const chujianState = myTurn && (usesMechanic(human,'mark-prey') || usesMechanic(human,'marked-assassination')) ? chujianUsability(state, HUMAN) : null;
  const shouxiAsk = state.phase === 'skill' && skill?.type === 'shouxi' && skill.target === HUMAN ? skill : null;
  const wuxieAsk = state.phase === 'skill' && skill?.type === 'wuxie' && skill.source === HUMAN && state.wuxie ? state.wuxie : null;
  // 同一服务端版本只自动提交一次。回执丢失走“重试原操作”，拒绝后仍可手动选择。
  const passedWuxie = useRef<string | null>(null);
  const autoWindow = online ? JSON.stringify([decisionScope, online.version, online.clock?.clock.id]) : null;
  const allowPass = !online || online.canAct;
  useEffect(() => {
    if (!wuxieAsk || !autoWuxie) { passedWuxie.current = null; return; }
    if (!allowPass || (autoWindow !== null && passedWuxie.current === autoWindow)) return;
    passedWuxie.current = autoWindow;
    dispatch({ type: 'WUXIE', use: false });
  }, [wuxieAsk, autoWuxie, autoWindow, allowPass, dispatch]);
  const bonusAsk = state.phase === 'skill' && skill?.type === 'jianbonus' && skill.source === HUMAN ? skill : null;
  const swapAsk = state.phase === 'skill' && skill?.type === 'jianswap' && skill.queue[0] === HUMAN ? skill : null;
  const comboAsk = state.phase === 'skill' && skill?.type === 'katsuragi' && skill.source === HUMAN ? skill : null;
  const comboName = comboAsk?.skill === 'baoxi' ? '暴袭' : '连击';
  const comboRestoring = comboAsk?.mode === 'restore';
  const comboExecuteChoices = comboAsk ? katsuragiChoices(state, HUMAN, comboAsk.skill, comboAsk.trigger, 'execute') : [];
  const comboRestoreChoices = comboAsk?.skill === 'baoxi' ? katsuragiChoices(state, HUMAN, 'baoxi', undefined, 'restore') : [];
  const comboChoices = comboRestoring ? comboRestoreChoices : comboExecuteChoices;
  const comboNeedsTarget = !comboRestoring && (comboAsk?.option === 1 || comboAsk?.option === 3);
  const comboReady = !!comboAsk && comboAsk.option !== null && comboChoices.includes(comboAsk.option) &&
    (!comboNeedsTarget || comboAsk.target !== null && katsuragiTargets(state, comboAsk.option).includes(comboAsk.target));
  const wanzunPick = state.phase === 'skill' && skill?.type === 'wanzunpick' && skill.source === HUMAN ? skill : null;
  const jinfuAsk = state.phase === 'skill' && skill?.type === 'jinfu' && skill.source === HUMAN ? skill : null;
  const jinfuState = myTurn && usesMechanic(human,'exchange-ink') ? jinfuUsability(state, HUMAN) : null;
  const xiongboState = myTurn && usesMechanic(human,'end-deck-poison') ? xiongboUsability(state, HUMAN) : null;
  const duBangzhu = myTurn && usesMechanic(human,'global-draw-assault') ? duBangzhuUsability(state, HUMAN) : null;
  const bangzhuState = myTurn && usesMechanic(human,'health-cost-volley') ? bangzhuUsability(state, HUMAN) : null;
  const kaigeAsk = state.phase === 'skill' && skill?.type === 'kaige' && skill.source === HUMAN ? skill : null;
  const converting = myTurn && !!human.wjw && guiluActive(state, HUMAN);
  const bingjian = state.phase === 'skill' && skill?.type === 'bingjian' && skill.queue[0] === HUMAN ? skill : null;
  const bingjianAsk = bingjian && !bingjian.confirm ? bingjian : null;
  const huomoState = myTurn && usesMechanic(human,'use-other-ink') ? huomoUsability(state, HUMAN) : null;
  const buildingViewLocked=!!bingjianAsk||discarding||flooding||!!boardChoice?.chooseHand||!!jinfuAsk||!!wyq||!!state.inkCommit;
  const buildingView=isXu&&!!state.xuView&&!buildingViewLocked;
  const visibleCards=buildingView?(human.buildings??[]):human.hand;

  const hidden = useCallback((c: (typeof human.hand)[number]) => !!c.ink && inkHidden(state, HUMAN, c), [state, HUMAN]);
  const selHidden = !!sel && hidden(sel);
  const rawSel = state.selectedCardId ? playableCard(state,HUMAN,state.selectedCardId)??null : null;
  const declaring = myTurn && !!rawSel && hidden(rawSel) && !state.juntongMode && !converting;
  const declareOpts = useMemo(() => (declaring && rawSel ? inkDeclareOptions(state, HUMAN, rawSel) : []), [declaring, rawSel, state]);
  const ordinaryTypes=rawSel&&hidden(rawSel)?ordinaryInkOptions(state,HUMAN,rawSel):[];
  const windowInk = rawSel && hidden(rawSel) ? rawSel : askingMe && !wuxieAsk ? visibleCards.find(hidden) ?? null : null;
  const selectedPlayable = !!(myTurn && sel && !selHidden && cardUsability(state, HUMAN, sel).ok);
  const normalTargets = useMemo(() => (comboAsk ? (comboNeedsTarget ? katsuragiTargets(state, comboAsk.option) : []) : selHidden ? [] : wanzunPick ? wanzunCandidates(state, HUMAN) : wyq ? (wyq.mode === 'zhijian' ? zhijianTargets(state, HUMAN) : wyq.from === null ? chujianFroms(state) : chujianTargets(state, HUMAN, wyq.from)) : modifying ? skillTargetOptions(state) : selectedPlayable && sel ? legalTargets(state, HUMAN, sel) : []), [state, HUMAN, selectedPlayable, sel, modifying, wyq, selHidden, wanzunPick, comboAsk, comboNeedsTarget]);
  const targets = boardChoice?.targets ?? normalTargets;
  const choosingSha = !boardChoice && myTurn && !selHidden && sel?.kind === 'sha';
  // 死亡触发技仍需本人决定，旁观弹窗不能遮住决策。
  const deathDecision = state.phase === 'skill' && skill?.type === 'package' && skill.source === HUMAN;
  const spectating = !human.alive && state.phase !== 'over' && !deathDecision;
  const deathAsk = spectating && deathChoice === null;
  // 正在为一张牌选目标：此时不可选的角色压暗，点它会说明原因
  const choosingTarget = !boardChoice && selectedPlayable && !!sel && CARD_DEFS[sel.kind].needsTarget;
  const [blocked, setBlocked] = useState<string | null>(null);
  useEffect(() => setBlocked(null), [state.selectedCardId, state.selectedTargets, state.phase]);
  const blockedReason = (pid: number): string => {
    if (!sel) return '';
    const who = nameOf(state, pid);
    const d = distance(state, HUMAN, pid);
    const me = state.players[HUMAN];
    const tp = state.players[pid];
    if (sel.kind === 'sha' && d > range) return `${who} 距离 ${d}，超出攻击范围 ${range}`;
    if (sel.kind === 'shun' && d > 1) return `${who} 距离 ${d}，【顺手牵羊】只能指定距离 1 以内的角色`;
    if ((sel.kind === 'chai' || sel.kind === 'shun') && tp.hand.length + Object.values(tp.equips).filter(Boolean).length === 0) return `${who} 区域内没有牌`;
    if (sel.kind === 'ansha') {
      if (d > 1) return `${who} 距离 ${d}，【暗杀】只能指定距离 1 以内的角色`;
      if (tp.hp < me.hp && !usesMechanic(me,'assassination-stock') && !usesMechanic(me,'mark-prey')) return `${who} 体力 ${tp.hp} 低于你的 ${me.hp}，不能被【暗杀】指定`;
    }
    return `${who} 不是【${CARD_DEFS[sel.kind].name}】的合法目标`;
  };
  // 进入响应：自动预选第一张可用的响应牌（墨水牌除外）
  const respondKey = responding ? `${online?.clock?.clock.id ?? ''}|${state.ask?.text}|${JSON.stringify(state.pending)}` : null;
  const lastRespondKey = useRef<string | null>(null);
  useEffect(() => {
    if (!respondKey || respondKey === lastRespondKey.current) return;
    lastRespondKey.current = respondKey;
    if (state.selectedCardId || !state.ask) return;
    const c = visibleCards.find((x) => !inkHidden(state, HUMAN, x) && x.kind === state.ask!.need && cardUsability(state, HUMAN, x).ok);
    if (c) dispatch({ type: 'SELECT_CARD', cardId: c.id });
  }, [respondKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastHurt = useRef<number | null>(null);
  const resolvingBoardEffect = boardCues.some(c=>(c.kind==='flood' && !reduced) || (c.kind==='yince' && c.contest));
  /* 结算与电脑行动的节奏 */
  useEffect(() => {
    // 技能演出期间暂停结算与电脑行动
    if (online || overlayOpen || guessPicker || cutin || deathAsk || resolvingBoardEffect) return;
    // 刚结算完伤害或击杀时多停 0.5 秒，让玩家看清结果
    const hurtPause = state.hurt && state.hurt.key !== lastHurt.current ? 500 : 0;
    if (state.hurt) lastHurt.current = state.hurt.key;
    if (state.phase === 'resolving') {
      const t = window.setTimeout(() => dispatch({ type: 'RESOLVE' }), deathChoice === 'fast' ? 220 : flyMs + (reduced ? 120 : 260));
      return () => window.clearTimeout(t);
    }
    if (state.phase === 'play' && state.turn !== HUMAN) {
      const t = window.setTimeout(() => {
        const a = aiDecide(state);
        if (a) dispatch(a);
      }, (deathChoice === 'fast' ? 260 : SPEED_MS[speed]) + (deathChoice === 'fast' ? 0 : hurtPause));
      return () => window.clearTimeout(t);
    }
  }, [state, flyMs, reduced, speed, spectating, overlayOpen, guessPicker, cutin, deathAsk, deathChoice, online, resolvingBoardEffect]);

  /* 键盘：Esc 取消；空格只打出已选的响应牌 */
  const spaceAction = useRef<(() => void) | null>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (settingsOpen || document.querySelector('.skill-dossier, dialog[open]')) return;
      if (logOpen) {
        if (e.key === 'Escape') setLogOpen(false);
        if (e.key === 'Escape' || (e.target as Element)?.closest('.popover, .log-panel')) return;
      }
      if (overlayOpen || cutin) return;
      if (e.key === ' ' && spaceAction.current) {
        // Native controls must activate their focused action, including a deliberate pass.
        if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.target instanceof Element && e.target.closest(
          'button, input, select, textarea, a[href], summary, [role="button"], [role="radio"], [contenteditable]'
        )) return;
        e.preventDefault();
        if (!e.repeat) spaceAction.current();
        return;
      }
      if (e.key === 'Escape') {
        if (e.repeat || e.defaultPrevented || e.isComposing) return;
        if (guessPicker) { closeGuess(); return; }
        if (boardChoice) { boardChoice.skip(); return; }
        if (state.phase === 'skill') {
          if (state.skillPrompt?.type === 'package' && state.skillPrompt.optional && state.skillPrompt.source === HUMAN && (!online || online.canAct)) {
            dispatch({ type: 'PACKAGE_CHOOSE', windowId: state.skillPrompt.windowId, choices: [] });
          }
          if (ciyouChoose) dispatch({type:'CIYOU_CHOOSE',end:null});
          if (state.skillPrompt?.type === 'target') dispatch({ type: 'SKILL_MODE', operation: state.skillPrompt.operation });
          if (comboAsk?.option) dispatch({ type: 'KATSURAGI_SELECT', option: comboAsk.option });
          return;
        }
        if (state.phase === 'discard') dispatch({ type: 'CLEAR_DISCARD' });
        else if (state.selectedTargets.length) dispatch({ type: 'CANCEL_TARGET' });
        else dispatch({ type: 'CANCEL' });
      }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [state.selectedTargets.length, state.phase, state.skillPrompt, overlayOpen, settingsOpen, logOpen, guessPicker, closeGuess, cutin, comboAsk, boardChoice, ciyouChoose]);

  const names = useMemo(() => Object.fromEntries(state.players.map((p) => [p.id, nameOf(state, p.id)])) as Record<number, string>, [state.players]);
  const seats = useMemo(() => Object.fromEntries(state.players.map((p) => [p.id, p.seat])) as Record<number, SeatPos>, [state.players]);

  /* 指向光束：杀的来源与目标 */
  const stageRef = useRef<HTMLDivElement>(null);
  useStageShake(stageRef, reduced);
  useEffect(() => {
    if (stageRef.current) stageRef.current.inert = overlayOpen || !!cutin;
  }, [overlayOpen, cutin]);
  // 指向光束：单体牌一道；群体锦囊按座次依次向每名目标各发一道
  const dodge = useTransientBattleEvent(state.dodge ?? null, 1050);
  const hits = useHitImpacts(state,reduced,online?.connected ?? true,cueClock);
  const activeHits = hits.filter(hit => hit.started);
  const inFlight = hits.some(hit => !hit.started);
  const lethalHits = activeHits.filter(hit => hit.tier === 'lethal');
  const lethalHit = lethalHits[lethalHits.length-1];
  const activeAim = useTransientBattleEvent(state.phase === 'over' ? null : state.aim,
    (reduced ? 500 : AIM_MS) + Math.max(0, (state.aim?.targets?.length ?? 1) - 1) * AIM_STAGGER);
  const [aimLines, setAimLines] = useState<AimGeom[]>([]);
  useLayoutEffect(() => {
    if (!activeAim || !stageRef.current) {
      setAimLines([]);
      return;
    }
    const root = stageRef.current.getBoundingClientRect();
    const center = (pid: number) => {
      const r = stageRef.current!.querySelector(`[data-pid="${pid}"] .seat-frame`)?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2 - root.left, y: r.top + r.height / 2 - root.top } : null;
    };
    const a = center(activeAim.source);
    if (!a) {
      setAimLines([]);
      return;
    }
    const targets = activeAim.targets ?? [activeAim.target];
    const lines: AimGeom[] = [];
    targets.forEach((pid, i) => {
      const b = center(pid);
      if (b) lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, key: activeAim.key * 10 + i, delay: i * AIM_STAGGER });
    });
    setAimLines(lines);
  }, [activeAim]);

  const playState = myTurn ? playButtonState(state) : { ok: false, reason: '' };
  const shanSelected = responding && !!state.ask && !!sel && !hidden(sel) && sel.kind === state.ask.need;
  const rescueTao = askingMe ? (rawSel?.kind === 'tao' && !hidden(rawSel) ? rawSel : visibleCards.find(c => c.kind === 'tao' && !hidden(c))) : null;
  const rescueJiu = askingMe && state.dying?.victim === HUMAN ? (rawSel?.kind === 'jiu' && !hidden(rawSel) ? rawSel : visibleCards.find(c => c.kind === 'jiu' && !hidden(c))) : null;
  const knownWuxie=rawSel?.kind==='wuxie'&&!hidden(rawSel)?rawSel:null;
  const hasTao = !!rescueTao;
  const canJiuSelf = askingMe && state.dying?.victim === HUMAN && !!rescueJiu;

  let hint: string;
  let hintSub: string | null = null;
  // 响应：来源、所需的牌、放弃后的预计伤害，以及手里是否真的有可用的牌
  const respondInfo = (() => {
    const pd = state.pending;
    if (!responding || !state.ask || !pd || (pd.type !== 'sha' && pd.type !== 'aoe' && pd.type !== 'duel')) return null;
    const against = pd.type === 'duel' ? (pd.cur === pd.source ? pd.target : pd.source) : pd.source;
    const pred = predictDamage(state, HUMAN, against, pd.type === 'sha' ? pd.dmg : 1, pd.type === 'sha');
    const need = state.ask.need;
    const allUsableCards = playableCards(state, HUMAN);
    const legal = allUsableCards.filter((c) => !hidden(c) && c.kind === need && cardUsability(state, HUMAN, c).ok).length;
    const ink = allUsableCards.filter((c) => hidden(c)).length;
    return { against, pred, need, legal, ink, selfDuel: pd.type === 'duel' && pd.source === HUMAN, cardName: pd.type === 'sha' ? '杀' : pd.type === 'aoe' ? CARD_DEFS[pd.kind].name : '决斗' };
  })();
  if (state.phase === 'over') hint = state.result?.title ?? '对局结束';
  else if (bingjian?.confirm) hint = '你可以发动【兵谏】，令所有其他角色交出【杀】或下个出牌阶段禁用【杀】';
  else if (bingjianAsk) hint = `交给${nameOf(state,bingjianAsk.source)}一张【杀】，或下个出牌阶段禁用【杀】。`;
  else if (offering && skill?.type === 'lianmou') {
    hint = `你可以发动【联谋】，令${nameOf(state, skill.source)}摸一张牌并获得「盟」`;
  }
  else if (modifying && skill?.type === 'target') hint = `你可以发动【联谋】，${skill.operation === 'add' ? '增加' : '移除'}${skill.candidate === null ? '一名目标' : `目标 ${nameOf(state,skill.candidate)}`}`;
  else if (myTurn && selHidden) {
    hint = ordinaryTypes.length ? '' : '这张墨水牌此刻没有普通声明入口';
  } else if (declaring && state.inkDeclare && sel) {
    const xw = declareOpts.find((o) => o.kind === state.inkDeclare)?.xuewang;
    hint = `已声明为【${CARD_DEFS[state.inkDeclare].name}】${xw ? '（雪王转化）' : '（出牌后明示）'}${CARD_DEFS[state.inkDeclare].needsTarget ? (state.selectedTargets.length ? '：点「出牌」' : '：请选择目标') : '：点「出牌」'}`;
  } else if (jinfuAsk) hint = `【紧缚】选择 1 至 2 张手牌（${jinfuAsk.picks.length}/2）`;
  else if (myTurn && state.inkCommit && sel) hint = `墨水牌明示为【${CARD_DEFS[sel.kind].name}】：必须使用，请选择目标`;
  else if (kaigeAsk) {
    hint = `你可以发动【慨歌】，回敬一张【${CARD_DEFS[kaigeAsk.kind].name}】`;
  } else if (converting && !sel) {
    hint = `【归路】选择一张牌当作【决斗】使用（余 ${(human.wjw?.lost ?? 0) - (human.wjw?.converted ?? 0)} 次）`;
  } else if (comboAsk) {
    const trigger = KATSURAGI_OPTIONS.find(option => option.id === comboAsk.trigger);
    const effect = KATSURAGI_OPTIONS.find(option => option.id === comboAsk.option)?.effect;
    if (comboRestoring) hint = effect ? `【暴袭】复原「${effect}」` : '【暴袭】选择要复原的选项';
    else if (comboNeedsTarget) hint = comboAsk.target === null ? `【${comboName}】选择一名角色` : `【${comboName}】${nameOf(state, comboAsk.target)} · ${effect}`;
    else hint = `【${comboName}】${trigger ? `${trigger.label} · 选择另一项` : '选择要执行的选项'}`;
  }
  else if (wuxieAsk) {
    const trick = CARD_DEFS[wuxieAsk.kind].name;
    const who = (pid: number) => (pid === HUMAN ? '你' : nameOf(state, pid));
    const interaction=wuxieAsk.source===wuxieAsk.target?who(wuxieAsk.source):`${who(wuxieAsk.source)} 对 ${who(wuxieAsk.target)}`;
    hint = wuxieAsk.chain%2 ? `${interaction}的【${trick}】已被抵消。用【无懈可击】恢复效果？`
      : `${interaction}的【${trick}】将生效。用【无懈可击】抵消？`;
  } else if (shouxiAsk) hint = `你可以发动【受袭】，进行判定以尝试免受这 ${shouxiAsk.amount} 点伤害`;
  else if (swapAsk) hint = `你可以发动【受袭】，用一张「奸」替换本次判定牌【${CARD_DEFS[swapAsk.card.kind].name}】`;
  else if (bonusAsk) hint = `你可以移去${nameOf(state,bonusAsk.target)}的 1 张「奸」，令本次暗杀伤害 +1`;
  else if (wyq?.mode === 'zhijian') hint = `【置奸】${wyq.cards.length && wyq.target === null ? '请点选目标角色' : '请选择手牌'}（${wyq.cards.length}/2）`;
  else if (wyq?.mode === 'chujian') hint = wyq.from === null ? '【除奸】请选择移去「奸」的角色' : `【除奸】${wyq.target === null ? '请点选暗杀目标' : `目标：${nameOf(state,wyq.target)}`}`;
  else if (flooding && skill?.type === 'chongyan') {
    const keepN = human.hand.length - floodDropCount(human);
    hint = `【冲淹】请选择要保留的手牌（${skill.keep.length}/${keepN}）`;
  }
  else if (wanzunPick) hint = `你可以发动【挽尊】，选择至多 2 名角色各将一张牌置于牌堆底（${wanzunPick.picks.length}/2）`;
  else if (spectating) hint = `你已阵亡，观战中… ${nameOf(state, state.turn)} 行动`;
  else if (askingMe && state.dying) {
    const v = state.dying.victim;
    const who = v === HUMAN ? '你' : nameOf(state, v);
    hint = `${who} 濒死，还需要 ${taoNeeded(state)} 个【桃】：是否${v === HUMAN ? '使用【桃】或【酒】自救' : `对 ${who} 使用【桃】`}？`;
  } else if (state.phase === 'dying' && state.dying) hint = `${nameOf(state, state.dying.victim)} 濒死，等待其他角色救援…`;
  else if (responding && state.ask && respondInfo) {
    const ri = respondInfo;
    const needName = CARD_DEFS[ri.need].name;
    const lead = ri.selfDuel ? `与 ${nameOf(state, ri.against)} 决斗` : `${nameOf(state, ri.against)} 的【${ri.cardName}】`;
    hint = `${lead}：打出【${needName}】${ri.selfDuel ? '' : '抵消'}，否则受到 ${ri.pred.amount} 点伤害${shanSelected && sel && hidden(sel) ? '（已选墨水牌：明示后不对就算响应失败）' : ''}`;
    const extra = [state.ask.weian ? '可发动【危安】令此杀无效' : '', state.ask.mirror ? '可发动【护心镜】判定' : '', ri.ink ? `可用区域有 ${ri.ink} 张墨水牌可以一赌` : '',isXu?'点击“筹建”可切换手牌与楼':'' ].filter(Boolean);
    hintSub = ri.legal ? extra.join('；') || null : `你没有可用的【${needName}】${extra.length ? '；' + extra.join('；') : ''}${ri.pred.uncertain ? '；放弃后还会询问【受袭】' : ''}`;
  } else if (responding && state.ask) hint = shanSelected ? `确认打出【${CARD_DEFS[state.ask.need].name}】` : state.ask.text;
  else if (pickerView?.context === 'ansha') hint = `【暗杀】选择弃置 ${pickerView.name} 的一张座驾或防具`;
  else if (pickerView) hint = `【${pickerView.label}】选择${pickerView.mode === 'chai' ? '弃置' : '获得'} ${pickerView.name} 的一张牌`;
  else if (discarding) hint = picked < need ? `弃牌阶段：手牌上限 ${handLimit(state, HUMAN)}，请选择 ${need} 张弃置（已选 ${picked}/${need}）` : `确认弃置这 ${need} 张牌并结束回合`;
  else if (skill?.type === 'wanzun') hint = `【挽尊】等待 ${nameOf(state, skill.queue[0])} 选择一张牌置底`;
  else if (skill?.type === 'ciyou') hint = skill.stage === 'choose' ? `【慈幼】此次置入 ${skill.count} 张牌，选择展示位置` : '【慈幼】排列展示的牌，再确认发放';
  else if (myTurn) {
    if (!sel) hint = state.juntongMode ? '【军统】选择一张手牌弃置' : buildingView?'黑手 · 选楼牌':'选择一张手牌';
    else if (!playState.ok) hint = converting ? `【归路】当作【决斗】：${playState.reason}` : playState.reason;
    else if (CARD_DEFS[sel.kind].needsTarget) {
      const max = maxTargets(state, HUMAN, sel);
      const names = state.selectedTargets.map((id) => nameOf(state, id)).join('、');
      hint = state.juntongMode ? `【军统】弃置手牌，取得【暗杀】对 ${names} 使用` : `对 ${names} 使用【${CARD_DEFS[sel.kind].name}】${max > state.selectedTargets.length ? `，还可再选 ${max - state.selectedTargets.length} 名目标` : ''}`;
    }
    else if (CARD_DEFS[sel.kind].equip) hint = `装备【${CARD_DEFS[sel.kind].name}】：${CARD_DEFS[sel.kind].text}`;
    else hint = sel.kind === 'tao' ? '使用【桃】以回复1体力' : `使用【${CARD_DEFS[sel.kind].name}】`;
  } else hint = `${nameOf(state, state.turn)} 行动中…`;

  if (blocked && myTurn) hint = blocked;
  if (boardChoice) { hint = boardChoice.hint; hintSub = null; }
  if (online?.clock?.clock.shared && !online.canAct) { hint=state.publicResponse?.label==='无懈响应'?'等待无懈响应':('等待'+(state.publicResponse?.label||'共同响应'));hintSub=null; }
  // 无按钮焦点时，空格不能代替玩家放弃无懈、镜子或危安等选择。
  spaceAction.current = responding && shanSelected && sel ? () => dispatch({ type: 'RESPOND', cardId: sel.id }) : null;
  const cancelLabel = state.selectedTargets.length ? '取消目标' : '取消选牌';
  const onCancel = useCallback(() => dispatch(state.selectedTargets.length ? { type: 'CANCEL_TARGET' } : { type: 'CANCEL' }), [state.selectedTargets.length, dispatch]);
  const canSelectHand = !online || online.canAct || online.canDraftNext;
  const handUsable = useCallback((c: (typeof human.hand)[number]) => (!canSelectHand ? ({ok:false,reason:'等待其他玩家操作'}) : bingjianAsk ? (bingjianSha(state,HUMAN,c) ? {ok:true} as const : {ok:false,reason:'需交出手中的【杀】'} as const) : state.juntongMode ? cardUsability(state,HUMAN,c) : converting ? cardUsability(state, HUMAN, { ...c, kind: 'juedou', converted: true }) : wyq?.mode === 'zhijian' || jinfuAsk || flooding ? ({ ok: true } as const) : hidden(c) ? ordinaryInkOptions(state,HUMAN,c).length?({ok:true} as const):({ok:false,reason:'当前窗口不能声明这张墨水牌'} as const) : cardUsability(state, HUMAN, c)), [state, HUMAN, hidden, wyq, converting, jinfuAsk, flooding, canSelectHand, bingjianAsk]);

  const identity = isIdentityMode(state.mode);
  const eightResponse = state.mode === 'identity8' ? online ? state.publicResponse : responseProgress(state) : null;
  const revisionTrial=config.skillDemo?(config.chars[0]==='xujiayin'?'许家印试演':config.chars[0]==='huang'?'黄金荣试演':config.chars[0]==='tokugawa_gashuin'?'德川试演':config.chars[1]==='huang'&&identity?'赎路试演':null):null;
  const range = choosingSha ? online?.confirmedRange ?? attackRange(state, HUMAN) : 0;
  const clock = online?.clock;
  // The server's decision window keeps running while an HTTP acknowledgment is in flight.
  const visibleClock = clock && (clock.clock.shared || clock.clock.actor === HUMAN) ? clock : null;
  const vote = online?.surrender;
  const turnPid = opening || state.phase === 'over' ? null : state.turn;
  const packageOptions = state.phase === 'skill' && skill?.type === 'package' && (skill.kind === 'option' || skill.kind === 'suit') && skill.source === HUMAN;
  const inlinePackage = packageOptions && isInlinePackagePrompt(skill);
  const packageDialog = packageOptions && !inlinePackage;
  const compactDesk = !packageDialog && !inlinePackage && !ciyouChoose && !inkStudy && !blocked &&
    (boardChoice || wanzunPick || jinfuAsk || offering || modifying || swapAsk || bonusAsk || shouxiAsk ||
      comboAsk || kaigeAsk || wyq || state.juntongMode || (myTurn && (converting || buildingView)));
  const lightingDimmed = overlayOpen || !!cutin || settingsOpen || deathAsk || !!guessPicker || packageDialog;
  const choosingSeat = choosingTarget || boardChoice || modifying || comboNeedsTarget || wanzunPick || wyq || targets.length > 0;
  const recessSeats = turnPid !== null && !lightingDimmed && !choosingSeat;


  return (
    <SkillOwnerContext.Provider value={human}><ClockContext.Provider value={visibleClock}>
      <TableScene inkStarted={inkStarted} table={state.table} seats={seats} deckCount={state.deck.length} discard={state.discard} hiddenDiscardIds={flyingDiscards} reduced={reduced} flyMs={flyMs} names={names} lastDraw={state.lastDraw} discardFx={state.discardFx} turnSeat={turnPid === null ? null : state.players[turnPid].seat} />
      <StageVfxCanvas turnPid={turnPid} isSelfTurn={turnPid === HUMAN} reduced={reduced} dimmed={lightingDimmed} onReady={setStageReady}>
        <PaperPlaneFlock cues={boardCues} players={state.players}/>
        <PyroblastVfx charge={charge} cues={boardCues} hits={hits} players={state.players} targets={!lightingDimmed && skill?.type==='package' && skill.skill==='yanbao' && skill.kind==='target' ? packageChoice?.targets : undefined}/>
        <HitImpactLayer hits={activeHits}/>
      </StageVfxCanvas>
      {!reduced && lethalHit && <div className="lethal-vignette" aria-hidden key={lethalHit.key}/>}

      <div className={`stage mode-${state.mode}${opening ? ' is-mulligan' : ''}`} ref={stageRef} data-recess-seats={recessSeats || undefined}
        onClick={e => {
          if (!lightingDimmed && skill?.type === 'package' && skill.skill === 'yanbao' && skill.kind === 'target' && packageChoice && pyroblastSnap.pid !== null) {
            const el = e.target as Element | null;
            if (!el?.closest('button, a, input, select, [role="dialog"], .topbar, .dock, .seat-slot')) {
              packageChoice.selectTarget(pyroblastSnap.pid);
            }
          }
        }}>
        {/* 顶栏 */}
        <header className="topbar">
          <RoundIndicator state={state} label={`第${roundLabel(state.round)}轮`} />
          <div className="tb-tools" role="group" aria-label="牌桌工具">
            <button type="button" className="tb-btn" onClick={() => setCardsOpen(true)} aria-label="卡牌图鉴" aria-haspopup="dialog"><UiIcon name="cards" /></button>
            <button type="button" className="tb-btn" onClick={() => setCodexOpen(true)} aria-label="名人图鉴" aria-haspopup="dialog"><UiIcon name="people" /></button>
            <button type="button" className={`tb-btn${autoWuxie?' is-auto-wuxie':''}`} onClick={() => setSettingsOpen(v => !v)} aria-label="设置" aria-haspopup="dialog" aria-expanded={settingsOpen} aria-describedby={autoWuxie ? 'table-auto-flag' : undefined}>
              <UiIcon name="settings" />
              {autoWuxie&&<span id="table-auto-flag" className="wuxie-auto-flag">无懈自动放弃</span>}
            </button>
          </div>
        </header>
        {deathAsk && !inFlight && (
          <div className="death-card" role="dialog" aria-label="你已阵亡">
            <h3>你已阵亡</h3>
            <p>{isTeamMode(state.mode) ? '队伍共享最终胜负，可以继续观看本局。' : '本局还在继续，你的阵营仍可能获胜。'}</p>
            <div className="death-actions">
              <button type="button" className="btn btn-primary" onClick={() => setDeathChoice('watch')}>继续旁观</button>
              <button type="button" className="btn btn-secondary" onClick={() => setDeathChoice('fast')}>加速旁观</button>
              <button type="button" className="btn btn-secondary" disabled={!!online} onClick={() => dispatch({ type: 'AUTO_FINISH' })}>直接看结果</button>
            </div>
          </div>
        )}


        {settingsOpen && createPortal(<div className={online?'net-settings-layer':'table-settings-layer'}>
          <SettingsPanel location="table" reduced={reduced} onReduced={setReducedPref} onClose={() => setSettingsOpen(false)}>
            <label className="sheet-toggle">
              <span>自动放弃无懈<small id="wuxie-auto-help">有可用的无懈时也会跳过。</small></span>
              <input type="checkbox" aria-label="自动放弃无懈询问" aria-describedby="wuxie-auto-help" checked={autoWuxie} onChange={e => setAutoWuxie(e.target.checked)} />
            </label>
            <label className="speed-select">
              <span>{online?'动画速度':'对局速度'}</span>
              <select aria-label={online?'动画速度':'对局速度'} value={speed} onChange={(e) => setSpeed(e.target.value as GameSpeed)}>
                <option value="slow">慢</option>
                <option value="mid">中</option>
                <option value="fast">快</option>
              </select>
            </label>
            <details className="table-rules">
              <summary><UiIcon name="rules" size={17} />本局规则</summary>
              <div className="table-rules-body">
                {isTeamMode(state.mode) && <p className="personal-goal">{modeGoal(state)}</p>}
                {!isTeamMode(state.mode) && state.mode !== 'identity8' &&
                  <h3>{config.skillDemo ? '角色试演' : config.tutorial ? '学习玩法' : identity ? '五人身份场' : '六人练习局'}</h3>}
                {(isTeamMode(state.mode)||state.mode==='identity8') ? <ModeRules mode={state.mode}/> : revisionTrial==='许家印试演' ? <ul><li>许家印：中立，基础3/3体力；使用五人身份、距离及濒死规则。</li><li>许家印准备阶段全场存活者筹建减益累计−1。筹建按钮仅切换手牌与楼。</li><li>许家印出牌阶段开始时，所有存活者自愿供入自己的手牌或装备；实际供入至少1张，只恢复本轮筹建扣减，往轮减益保留，并取得本回合参与资格。</li><li>结束阶段楼数不少于当前存活人数X时，必须选择弃置X张楼，仅本回合仍存活参与者各选1项奖励，包含供过楼的许家印。</li><li>许家印阵亡立即清除全场筹建减益，永久奖励保留。</li><li>黑手按通常时机、距离与次数从楼使用或打出，不计作手牌，也不能支付其他技能的手牌成本。</li></ul> : revisionTrial ? <ul><li>{revisionTrial}：{identity?'沿用五人身份场、距离与濒死规则。':'六人角色技能试演。'}</li><li>黄金荣帮主仅接受两张同名实体手牌；含不可读墨水时先声明共同牌名，再明示校验。</li><li>护甲独立于体力与防具；失去体力绕过护甲。浴雪在本次伤害结束后授予护甲。</li><li>德川初始3体力1护甲；失去最后护甲时将手牌变为墨水牌，有甲时可以看清墨水牌。</li><li>点击头像查看技能与装备。</li></ul> : config.skillDemo && config.chars.includes('songml') ? <ul><li>宋美龄技能试演：六人，无身份与距离。</li><li>初始体力2/3，丽质额外摸两张，手牌上限始终+2。</li><li>挽尊全部置底后合并触发慈幼；可选择牌顶或牌底，排列后按座次循环发完。</li><li>弃牌堆洗回牌堆不触发慈幼；电脑采用简单策略。</li></ul> : config.skillDemo ? <ul><li>{identity ? '盟友视角技能试演：五人身份场，你为参谋，蒋介石为司令。' : '角色技能试演：六人，无身份与距离。'}</li></ul> : identity ? (
                  <ul>
                    <li>五人：司令（主公）1、参谋（忠臣）1、特务（内奸）1、叛徒（反贼）2</li>
                    <li>司令身份公开、体力上限 +1，从司令开始行动；其余身份阵亡时公开</li>
                    <li>距离按存活座次计算，±1 座驾修正距离；攻击范围等于武器射程（无武器为 1）</li>
                    <li>装备及用牌：酒、汤普森、勃朗宁、毛瑟枪、狙击枪、防弹衣、护心镜、轿车、摩托</li>
                    <li>锦囊：无中生有、决斗、帮派火并（南蛮入侵）、枪林弹雨（万箭齐发）、过河拆桥、顺手牵羊、暗杀、无懈可击</li>
                    <li>体力归零进入濒死，从当前回合角色起依次询问是否使用【桃】</li>
                    <li>击杀叛徒摸三张；司令误杀参谋弃光手牌</li>

                  </ul>
                ) : (
                  <ul>
                    <li>六人练习局。角色技能、身份与距离均关闭。</li>
                    <li>【杀】每回合限一次，【闪】响应，【桃】回复，【无中生有】摸两张</li>
                    <li>回合结束时手牌多于体力值须弃牌，本人自选，电脑自动</li>
                    <li>体力归零即阵亡</li>
                  </ul>
                )}
              </div>
            </details>
            <div className="pop-actions">
              {online && state.phase!=='over'?<>
                {online.onSurrender && <button className="btn btn-ghost" disabled={!online.connected||!vote?.eligible} onClick={()=>{setSettingsOpen(false);online.onSurrender?.();}}><UiIcon name="flag" size={16}/>{vote?.mine?'撤回投降':'投降'}{vote?.votes?' '+vote.votes+'/'+vote.required:''}</button>}
                <button className="btn btn-ghost net-escape" onClick={()=>{setSettingsOpen(false);online.onEscape?.();}}><UiIcon name="exit" size={16}/>逃跑</button>
              </>:<>{online?.rematch !== false && <button type="button" className="btn btn-ghost" disabled={!!online&&online.host!==HUMAN} onClick={onRestart}>重新开局</button>}
              <button type="button" className="btn btn-ghost" onClick={onMenu}>{online?'联机大厅':'主菜单'}</button></>}
            </div>
          </SettingsPanel></div>,document.body)}

        {/* 座位 */}
        {eightResponse && Number.isInteger(eightResponse.actor) && <div className="eight-response" role="status">{eightResponse.label} · {nameOf(state,eightResponse.actor)} · 尚余 {eightResponse.remaining} 人</div>}
        {state.players.map((p) => {
          const isTurn = turnPid === p.id;
          const seatHits = activeHits.filter(hit => hit.targetPid === p.id);
          const incoming = hits.filter(hit => !hit.started && hit.targetPid === p.id);
          const displayHp = p.hp + incoming.reduce((n,hit) => n+hit.amount,0);
          const displayArmor = (p.armorPoints ?? 0) + incoming.reduce((n,hit) => n+hit.armor,0);
          const dyingSeat = displayHp <= 0 && state.phase === 'dying' && state.dying?.victim === p.id;
          const phaseText = isTurn ? turnPhaseLabel(state) : null;
          let note: string | null = null;
          // 只有【杀】本身可用、且确实因距离被排除时才标“超出范围”；次数用尽等原因由提示行说明
          if (state.mode !== 'demo6' && choosingSha && selectedPlayable && p.id !== HUMAN && p.alive && !targets.includes(p.id)) {
            const seatDistance = distance(state, HUMAN, p.id);
            if (seatDistance > range) note = `距离 ${seatDistance} · 超出范围`;
          }
          return (
            <div key={p.id} className={`seat-slot slot-${p.seat}${pickerView?.target === p.id ? ' is-zone-target' : ''}`} data-pid={p.id}
              data-volley-hit={!reduced && seatHits.length>0 && boardCues.some(c=>c.kind==='volley-projectile' && c.target===p.id) || undefined}>
              <Seat
                player={p} tableState={state} member={online?.members?.find(member => member.id === p.id)} host={online?.host===p.id} connected={online?.connected ?? true}
                incomingArmor={reduced ? 0 : boardCues.reduce((n,c)=>c.kind==='armor'&&c.pid===p.id?n+c.amount:n,0)}
                buildingCount={p.buildings?.length??0}
                buildingThreshold={usesMechanic(p,'place-building') ? buildingThreshold(state) : undefined}
                buildingParticipants={(p.choujianParticipants??[]).filter(id=>state.players[id]?.alive).map(id=>nameOf(state,id))}
                arrivingEquipIds={new Set(flights.filter(f=>f.event.to.pid===p.id&&f.event.to.area!=='hand'&&f.event.to.area!=='discard').map(f=>f.event.card.id))}
                reduced={reduced}
                big={p.id === HUMAN}
                isTurn={isTurn}
                phaseText={phaseText}
                allowInspect={!boardChoice}
                targetable={targets.includes(p.id)}
                dimmed={!!boardChoice && boardChoice.targets.length > 0 && !targets.includes(p.id) || choosingTarget && p.id !== HUMAN && p.alive && !targets.includes(p.id)}
                onBlockedClick={choosingTarget ? () => setBlocked(blockedReason(p.id)) : undefined}
                flash={!stillSkills && (skillFlash[p.id]?.skill==='yanbao' || skillFlash[p.id]?.skill==='wanzun') ? undefined : skillFlash[p.id]}
                judgmentSource={activeAim && (activeAim.targets ?? [activeAim.target]).includes(p.id) && usesMechanic(state.players[activeAim.source],'punishment-targeting')
                  ? activeAim.source : choosingTarget && targets.includes(p.id) && usesMechanic(state.players[HUMAN],'punishment-targeting') ? HUMAN : undefined}
                targeted={boardChoice ? (packageChoice?.selectedTargets.includes(p.id)||boardChoice.target===p.id) : comboAsk ? comboNeedsTarget && comboAsk.target === p.id : wanzunPick ? wanzunPick.picks.includes(p.id) : wyq ? wyq.target === p.id || wyq.from === p.id : modifying && skill?.type === 'target' ? skill.candidate === p.id : state.selectedTargets.includes(p.id)}
                aimedAt={!!activeAim && (activeAim.targets ?? [activeAim.target]).includes(p.id)}
                dying={dyingSeat}
                dodgeKey={dodge?.playerId === p.id ? dodge.key : undefined}
                hits={seatHits} displayHp={displayHp} displayArmor={displayArmor}
                badge={roleBadge(identity, HUMAN, p, roleGuesses)}
                onGuessRole={identity && p.id !== HUMAN && !p.roleOpen && p.alive ? anchor => {
                  guessAnchor.current = anchor;
                  const r = anchor.getBoundingClientRect();
                  setGuessPicker({ playerId: p.id, x: Math.max(12, Math.min(r.left, innerWidth - 312)), y: Math.max(12, Math.min(r.bottom + 8, innerHeight - 350)) });
                } : undefined}
                note={note}
                fudiBy={state.players.filter((z) => z.fudi?.some((e) => e.pid === p.id)).flatMap((z) => z.fudi!.filter((e) => e.pid === p.id).map((e) => `${nameOf(state, z.id)}·${e.type.slice(0, 2)}`))}
                onClick={() => boardChoice ? boardChoice.selectTarget(p.id) : dispatch(comboAsk ? { type: 'KATSURAGI_TARGET', playerId: p.id } : wanzunPick ? { type: 'WANZUN_PICK', playerId: p.id } : { type: modifying ? 'SKILL_SELECT' : 'TOGGLE_TARGET', playerId: p.id })}
              />
              {clock?.clock.shared && p.alive && <DecisionClock {...clock} placement="seat"/>}
            </div>
          );
        })}

        {state.phase !== 'over' && aimLines.map((g) => (
          <AimBeam key={g.key} g={g} />
        ))}

        <SkillDock player={human} actionRef={setSkillActionRoot} available={packageSkills.map(s=>s.id)} />
        {/* 操作区 + 手牌 */}
        <div className={`dock${responding ? ' responding' : ''}`}>
          <div className="actions">
            {packageSkills.map(s=><SkillAction key={s.id} target={skillActionRoot} skill={s.id}><button type="button" className="btn btn-skill" title={s.text} disabled={!!online&&!online.canAct} onClick={()=>dispatch({type:'PACKAGE_USE',skillId:s.id,playerId:HUMAN})}>{s.name}</button></SkillAction>)}
            {isXu&&human.alive&&<SkillAction target={skillActionRoot} skill="choujian"><button type="button" className={`btn btn-skill${buildingView?' is-on':''}`} aria-label="筹建 · 切换手牌与楼" aria-pressed={buildingView} title={buildingViewLocked?'当前决策只能使用指定区域，完成后可继续查看楼':'仅切换查看区域；供楼在出牌阶段开始时自动询问'} disabled={buildingViewLocked} onClick={()=>{previewId.current = null;dispatch({type:'XU_TOGGLE_VIEW'});}}>筹建</button></SkillAction>}

            {config.tutorial && <TutorialCoach state={state} onExit={onMenu} />}
            {visibleClock && !overlayOpen && <DecisionClock {...visibleClock}/>}
            {online?.pendingPlayCardId || online?.pendingLabel ? <PendingActionHint key={online.pendingPlayCardId||online.pendingLabel} label={online.pendingLabel || '正在出牌…'} range={online.predictedRange}/> : null}
            {!online?.pendingPlayCardId && !online?.pendingLabel && hint && !inkStudy && !inlinePackage && !ciyouChoose && !packageDialog && !compactDesk && <p className={`hint ${!myTurn && !responding && !askingMe && !modifying && !offering && !comboAsk && !boardChoice && !bingjian ? 'muted' : ''} ${askingMe ? 'urgent' : ''}`} aria-live="polite">
              {hint}
              {myTurn && !boardChoice && !selHidden && sel && (sel.kind === 'nanman' || sel.kind === 'wanjian') && <span className="battle-affected">受影响角色：{aoeTargets(state,HUMAN,sel.kind).map(id=>`${nameOf(state,id)}${human.team&&state.players[id].team===human.team?'（队友）':''}`).join('、') || '无'}；按原牌目标条件依次结算</span>}
              {state.mode !== 'demo6' && choosingSha && !blocked && <span className="hint-sub">攻击范围 {range}</span>}
              {hintSub && <span className="hint-detail">{hintSub}</span>}
            </p>}
            {comboAsk?.skill === 'baoxi' && <div className="btn-row" role="group" aria-label="暴袭用法">
              <button type="button" className="btn btn-secondary" aria-pressed={!comboRestoring} disabled={!comboExecuteChoices.length} title={comboExecuteChoices.length ? undefined : '没有可执行的选项'} onClick={() => { if (comboRestoring) dispatch({ type: 'KATSURAGI_MODE', mode: 'execute' }); }}>执行选项</button>
              <button type="button" className="btn btn-secondary" aria-pressed={comboRestoring} disabled={!comboRestoreChoices.length} title={comboRestoreChoices.length ? undefined : '没有已失效的选项'} onClick={() => { if (!comboRestoring) dispatch({ type: 'KATSURAGI_MODE', mode: 'restore' }); }}>复原选项</button>
            </div>}
            <div className={compactDesk ? "btn-row skill-action-strip" : "btn-row"}>
              {compactDesk && !online?.pendingLabel && !online?.pendingPlayCardId && <p className="hint" role="status">{hint}</p>}
              {inlinePackage && <InlinePackageDecision prompt={skill} charge={charge} onDecline={packageChoice?.skip} busy={!!online && !online.canAct} dispatch={dispatch}/>}
              {ciyouChoose && <CiyouChoice count={Math.min(ciyouChoose.count,state.deck.length)} busy={!!online && !online.canAct} dispatch={dispatch}/>}
              {boardChoice?.actions}
              {comboAsk && <>
                {KATSURAGI_OPTIONS.filter(option => comboChoices.includes(option.id)).map(option => (
                  <button key={option.id} type="button" className="btn btn-secondary" aria-pressed={comboAsk.option === option.id} onClick={() => dispatch({ type: 'KATSURAGI_SELECT', option: option.id })}>{option.effect}</button>
                ))}
                <button type="button" className="btn btn-primary" disabled={!comboReady} title={comboReady ? undefined : comboNeedsTarget ? '请选择一名角色' : '请选择一项'} onClick={() => dispatch({ type: 'KATSURAGI_CONFIRM' })}>{comboRestoring ? '确认复原' : '确认'}</button>
                <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: 'KATSURAGI_PASS' })}>不发动</button>
              </>}
              {bingjian?.confirm && <><button type="button" className="btn btn-primary" onClick={() => dispatch({type:'BINGJIAN_CONFIRM',use:true})}>发动</button><button type="button" className="btn btn-ghost" onClick={() => dispatch({type:'BINGJIAN_CONFIRM',use:false})}>不发动</button></>}
              {bingjianAsk && <><button type="button" className="btn btn-primary" disabled={!state.selectedCardId} onClick={() => state.selectedCardId && dispatch({type:'BINGJIAN_GIVE',cardId:state.selectedCardId})}>交出【杀】</button><button type="button" className="btn btn-ghost" onClick={() => dispatch({type:'BINGJIAN_GIVE',cardId:null})}>不交</button></>}
              {offering && <><button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'LIANMOU_OFFER', accept: true })}>助摸一张 · 获得盟</button><button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'LIANMOU_OFFER', accept: false })}>不参与</button></>}
              {modifying && skill?.type === 'target' && <><button type="button" aria-pressed={skill.operation === 'add'} className="btn btn-secondary" disabled={!canAddTarget} title={canAddTarget ? undefined : '没有可增加的合法目标'} onClick={() => dispatch({ type: 'SKILL_MODE', operation: 'add' })}>增加目标</button><button type="button" aria-pressed={skill.operation === 'remove'} className="btn btn-secondary" disabled={!canRemoveTarget} title={canRemoveTarget ? undefined : '当前没有可移除的目标'} onClick={() => dispatch({ type: 'SKILL_MODE', operation: 'remove' })}>移除目标</button><button type="button" className="btn btn-primary" disabled={skill.candidate === null} title={skill.candidate === null ? '请先选择一名目标' : undefined} onClick={() => dispatch({ type: 'SKILL_CONFIRM' })}>确认调整</button><button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: 'SKILL_PASS' })}>保持不变</button></>}
              {kaigeAsk && (
                <>
                  {kaigeAsk.targets.length>1&&<select aria-label="慨歌原目标" value={kaigeAsk.target} onChange={e=>dispatch({type:'KAIGE_TARGET',target:Number(e.target.value)})}>{kaigeAsk.targets.map(id=><option key={id} value={id}>{nameOf(state,id)}</option>)}</select>}
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'KAIGE', use: true })}>发动</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'KAIGE', use: false })}>不发动</button>
                </>
              )}
              {jinfuAsk && (
                <>
                  <button type="button" className="btn btn-primary" disabled={!jinfuAsk.picks.length} title={jinfuAsk.picks.length ? undefined : '请先选一至两张手牌'} onClick={() => dispatch({ type: 'JINFU_GO', option: 1 })}>获得两张墨水牌</button>
                  <button type="button" className="btn btn-primary" disabled={!jinfuAsk.picks.length} title={jinfuAsk.picks.length ? undefined : '请先选一至两张手牌'} onClick={() => dispatch({ type: 'JINFU_GO', option: 2 })}>摸两张牌</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'JINFU_CANCEL' })}>取消</button>
                </>
              )}
              {wanzunPick && (
                <>
                  <button type="button" className="btn btn-primary" disabled={!wanzunPick.picks.length} title={wanzunPick.picks.length ? undefined : '请选择至少一名角色'} onClick={() => dispatch({ type: 'WANZUN_GO' })}>发动</button>
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'WANZUN_CANCEL' })}>取消</button>
                </>
              )}
              {wuxieAsk && (
                <>
                  {knownWuxie&&<button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'WUXIE', use: true,cardId:knownWuxie.id,method:'normal' })}>响应</button>}
                  {windowInk&&<button type="button" className="btn btn-primary" disabled={!ordinaryTypes.includes('锦囊牌')} title={ordinaryTypes.includes('锦囊牌')?undefined:'当前不能声明此牌为锦囊牌'} onClick={()=>dispatch({type:'INK_TYPE_REVEAL',playerId:HUMAN,cardId:windowInk.id,declaredType:'锦囊牌'})}>碰碰运气</button>}
                  {windowInk&&xuewangReady(state,HUMAN,'wuxie')&&<SkillAction target={skillActionRoot} skill="xuewang"><button type="button" className="btn btn-skill" title="将所选墨水牌当作无懈可击" onClick={()=>dispatch({type:'WUXIE',use:true,cardId:windowInk.id,method:'xuewang'})}>雪王</button></SkillAction>}
                  <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'WUXIE', use: false })}>{windowInk?'还是算了':'不响应'}</button>
                </>
              )}
              {shouxiAsk && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'SHOUXI', judge: true })}>发动</button>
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
              {myTurn && !wyq && !boardChoice && (
                <>
                  {selHidden ? (
                    <InkTypeControls key={rawSel!.id} types={ordinaryTypes} onReveal={declaredType=>dispatch({type:'INK_TYPE_REVEAL',playerId:HUMAN,cardId:rawSel!.id,declaredType})} skillTarget={skillActionRoot} snowKing={declareOpts.filter(o=>o.xuewang).map(o=>o.kind)} onSnowKing={kind=>dispatch({type:'INK_DECLARE',kind})}/>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled={!playState.ok || !!online && !online.canAct} title={playState.ok ? undefined : playState.reason} onClick={() => dispatch({ type: 'PLAY' })}>
                      {sel&&CARD_DEFS[sel.kind].equip?`装备【${CARD_DEFS[sel.kind].name}】`:'出牌'}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" disabled={!sel || (!!state.inkCommit && !state.selectedTargets.length)} title={state.inkCommit ? '明示的墨水牌必须使用' : sel ? undefined : '尚未选牌'} onClick={onCancel}>
                    {cancelLabel}
                  </button>
                  <button type="button" className="btn btn-ghost end-turn" disabled={!!state.inkCommit || !!online && !online.canAct} title={state.inkCommit ? '明示的墨水牌必须先使用' : undefined} onClick={() => dispatch({ type: 'END_TURN' })}>
                    结束回合
                  </button>
                  {juntongState && (
                    <SkillAction target={skillActionRoot} skill="juntong"><button type="button" className={`btn btn-skill ${state.juntongMode ? 'is-on' : ''}`} aria-pressed={state.juntongMode} disabled={!state.juntongMode && !juntongState.ok} title={state.juntongMode ? '再次点击取消军统' : juntongState.ok ? '弃置一张手牌，取得并使用【暗杀】' : juntongState.reason} onClick={() => dispatch({ type: 'TOGGLE_JUNTONG' })}>
                      军统
                    </button></SkillAction>
                  )}
                  {declaring && state.inkDeclare && <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: 'INK_DECLARE', kind: null })}>改声明</button>}
                  {jinfuState && <SkillAction target={skillActionRoot} skill="jinfu"><button type="button" className="btn btn-skill" disabled={!jinfuState.ok} title={jinfuState.ok ? '出牌阶段限一次：一至两张手牌变为墨水牌洗入牌堆，再获得两张墨水牌或摸两张牌' : jinfuState.reason} onClick={() => dispatch({ type: 'JINFU_START', playerId: HUMAN })}>紧缚</button></SkillAction>}
                  {xiongboState && <SkillAction target={skillActionRoot} skill="xiongbo"><button type="button" className="btn btn-skill" disabled={!xiongboState.ok} title={xiongboState.ok ? '限定技：此后每名角色回合结束时，牌堆中的墨水牌各污染一张牌' : xiongboState.reason} onClick={() => dispatch({ type: 'XIONGBO', playerId: HUMAN })}>雄㚖</button></SkillAction>}
                  {huangState && <SkillAction target={skillActionRoot} skill="huang_bangzhu"><button type="button" className="btn btn-skill" disabled={!huangState.ok} title={huangState.ok?'两张同名手牌当作帮派火并':huangState.reason} onClick={()=>setHuangWindow(activePlay)}>帮主</button></SkillAction>}
                  {shulu.available && <SkillAction target={skillActionRoot} skill="shulu"><button type="button" className="btn btn-skill" onClick={shulu.start}>赎路</button></SkillAction>}

                  {huomoState && <SkillAction target={skillActionRoot} skill="huomo"><button type="button" className="btn btn-skill" disabled={!huomoState.ok} title={huomoState.ok ? '出牌阶段限一次：查看一名角色的手牌，可以使用其中一张墨水牌（不限距离与次数）' : huomoState.reason} onClick={() => dispatch({ type: 'HUOMO_START', playerId: HUMAN })}>活墨</button></SkillAction>}
                  {usesMechanic(human,'slash-levy') && <SkillAction target={skillActionRoot} skill="bingjian"><button type="button" className="btn btn-skill" title={human.bingjianUsed ? '本局已发动兵谏' : '令其他角色交出【杀】或接受禁杀'} disabled={!bingjianReady(state,HUMAN)} onClick={() => dispatch({type:'BINGJIAN',playerId:HUMAN})}>兵谏</button></SkillAction>}
                  {duBangzhu && !human.skillsDisabled && <SkillAction target={skillActionRoot} skill="du_bangzhu"><button type="button" className="btn btn-skill" disabled={!duBangzhu.ok} title={duBangzhu.ok?(usesMechanic(human,'assault-draw-others-only')?'其他角色各摸一张，视为使用【帮派火并】':'全场各摸一张，发动帮派火并'):duBangzhu.reason} onClick={()=>dispatch({type:'DU_BANGZHU',playerId:HUMAN})}>帮主</button></SkillAction>}
                  {bangzhuState && <SkillAction target={skillActionRoot} skill="bangzhu"><button type="button" className="btn btn-skill" disabled={!bangzhuState.ok} title={bangzhuState.ok ? '失去1点体力，视为使用【帮派火并】' : bangzhuState.reason} onClick={() => dispatch({ type: 'BANGZHU', playerId: HUMAN })}>帮主</button></SkillAction>}
                  {chujianState && (
                    <>
                      {zhijianState && <SkillAction target={skillActionRoot} skill="zhijian"><button type="button" className="btn btn-skill" disabled={!zhijianState.ok} title={zhijianState.ok ? '将至多 2 张手牌扣置于一名其他角色，作为“奸”（每名角色本回合限一次）' : zhijianState.reason} onClick={() => dispatch({ type: 'WYQ_MODE', mode: 'zhijian' })}>置奸</button></SkillAction>}
                      <SkillAction target={skillActionRoot} skill="chujian"><button type="button" className="btn btn-skill" disabled={!chujianState.ok} title={chujianState.ok ? '移去一名角色的两张“奸”，视为对一名仍有“奸”的角色使用【暗杀】' : chujianState.reason} onClick={() => dispatch({ type: 'WYQ_MODE', mode: 'chujian' })}>除奸</button></SkillAction>
                    </>
                  )}
                  {huidiState && <SkillAction target={skillActionRoot} skill="huidi"><button type="button" className="btn btn-skill" disabled={!huidiState.ok} title={huidiState.ok ? '限定技：下轮冲淹，再下一轮余祸' : huidiState.reason} onClick={() => dispatch({ type: 'USE_HUIDI', playerId: HUMAN })}>毁堤</button></SkillAction>}
                  {wanzunState && <SkillAction target={skillActionRoot} skill="wanzun"><button type="button" className="btn btn-skill" disabled={!wanzunState.ok} title={wanzunState.ok ? '令至多两名体力值更高的角色各将一张牌置底' : wanzunState.reason} onClick={() => dispatch({ type: 'USE_WANZUN', playerId: HUMAN })}>挽尊</button></SkillAction>}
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
                  {(!selHidden)&&(!respondInfo || respondInfo.legal > 0 || respondInfo.ink > 0) && (
                    <button type="button" className="btn btn-primary" disabled={!shanSelected} title={shanSelected ? '空格键也可打出' : `请先选择一张【${state.ask ? CARD_DEFS[state.ask.need].name : '闪'}】`} onClick={() => sel && dispatch({ type: 'RESPOND', cardId: sel.id })}>
                      打出【{state.ask ? CARD_DEFS[state.ask.need].name : '闪'}】
                    </button>
                  )}
                  {selHidden&&rawSel&&<InkTypeControls key={`respond-${rawSel.id}`} types={ordinaryTypes} label="响应 · 普通墨水猜类型" onReveal={declaredType=>dispatch({type:'INK_TYPE_REVEAL',playerId:HUMAN,cardId:rawSel.id,declaredType})}/>}
                  {selHidden&&rawSel&&state.ask&&xuewangReady(state,HUMAN,state.ask.need)&&<SkillAction target={skillActionRoot} skill="xuewang"><button type="button" className="btn btn-skill" title={`将所选墨水牌当作${CARD_DEFS[state.ask.need].name}打出`} onClick={()=>dispatch({type:'RESPOND',cardId:rawSel.id})}>雪王</button></SkillAction>}
                  {state.ask?.weian && (
                    <SkillAction target={skillActionRoot} skill="weian"><button type="button" className="btn btn-skill" title={state.ask.weian === 1 ? '弃置你所有的手牌，此杀对你无效' : '弃置来源的一张牌，此杀对你无效；直至你的下个回合开始失去危安'} onClick={() => dispatch({ type: 'WEIAN' })}>
                      危安
                    </button></SkillAction>
                  )}
                  {state.ask?.mirror && (
                    <button type="button" className="btn btn-secondary" title="翻开牌堆顶一张牌：红色视为打出【闪】，黑色则仍可出闪或放弃" onClick={() => dispatch({ type: 'MIRROR_JUDGE' })}>
                      护心镜判定
                    </button>
                  )}
                  <button type="button" className={respondInfo && !respondInfo.legal && !respondInfo.ink && !state.ask?.weian && !state.ask?.mirror ? 'btn btn-primary' : 'btn btn-secondary'} title={respondInfo?.pred.uncertain ? '不打出响应牌，继续结算（之后还会询问受袭判定）' : '不打出响应牌，承受这张牌的效果'} onClick={() => dispatch({ type: 'GIVE_UP' })}>
                    {respondInfo ? (respondInfo.pred.uncertain ? '继续结算' : `承受 ${respondInfo.pred.amount} 点伤害`) : '放弃'}
                  </button>
                </>
              )}
              {askingMe && (
                <>
                  <button type="button" className="btn btn-primary" disabled={!hasTao} title={hasTao ? undefined : '本区没有可辨认的【桃】；可切换来源或声明墨水牌'} onClick={() => rescueTao&&dispatch({ type: 'DYING_SAVE',cardId:rescueTao.id })}>
                    使用桃
                  </button>
                  {windowInk&&<InkTypeControls key={`dying-${windowInk.id}`} types={ordinaryInkOptions(state,HUMAN,windowInk)} label="救援 · 普通墨水猜类型" onReveal={declaredType=>dispatch({type:'INK_TYPE_REVEAL',playerId:HUMAN,cardId:windowInk.id,declaredType})}/>}
                  {windowInk&&<SkillChoices target={skillActionRoot} skill="xuewang" name="雪王" options={[
                    ...(xuewangReady(state,HUMAN,'tao')?[{label:'桃',onClick:()=>dispatch({type:'INK_DYING',cardId:windowInk.id,as:'tao'})}]:[]),
                    ...(state.dying?.victim===HUMAN&&xuewangReady(state,HUMAN,'jiu')?[{label:'酒',onClick:()=>dispatch({type:'INK_DYING',cardId:windowInk.id,as:'jiu'})}]:[]),
                  ]}/>}

                  {canJiuSelf && (
                    <button type="button" className="btn btn-secondary" onClick={() => rescueJiu&&dispatch({ type: 'DYING_JIU',cardId:rescueJiu.id })}>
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
          <HandWithDetails
            stage={stageRef} state={state} viewer={HUMAN} converting={converting} showUsability={myTurn || responding}
            previewEnabled={!overlayOpen && !boardChoice && !flights.length} hovered={previewId}
            key={buildingView ? 'building' : 'hand'}
            cards={visibleCards}
            zone={buildingView?'building':'hand'}
            arriving={arriving}
            committingCardId={online?.pendingPlayCardId}
            selectedIds={boardChoice ? boardChoice.cards : discarding ? state.discardSel : jinfuAsk ? jinfuAsk.picks : flooding && skill?.type === 'chongyan' ? skill.keep : wyq?.mode === 'zhijian' ? wyq.cards : state.selectedCardId ? [state.selectedCardId] : []}
            mode={discarding ? 'discard' : 'play'}
            usable={boardChoice?.cardUsable ?? handUsable}
            interactive={boardChoice ? boardChoice.chooseHand : (!!bingjianAsk || myTurn || responding || askingMe || !!wuxieAsk || discarding || !!jinfuAsk || flooding) && human.alive}
            onSelect={(id) => boardChoice ? boardChoice.selectCard(id) : dispatch(discarding ? { type: 'TOGGLE_DISCARD', cardId: id } : jinfuAsk ? { type: 'JINFU_PICK', cardId: id } : flooding ? { type: 'FLOOD_KEEP', area: 'hand', cardId: id } : { type: 'SELECT_CARD', cardId: id })}
            reduced={reduced}
            isInkHidden={hidden}
          />
        </div>

        {state.phase === 'skill' && skill?.type === 'fenggong' && skill.source === HUMAN && (
          <section className="fenggong-panel" role="dialog" aria-label="逢共觉醒">
            <WorkbenchHeading title="逢共" note={`更名江青 · 已选 ${skill.picks.length}/2 项`}/>
            <div className="fenggong-options">
              {(
                [
                  [1, '壹', '危安·二', '失去戏骨，强化危安', '被杀指定时，弃置来源的一张牌令此杀无效；之后失去危安，直至你的下个回合开始。'],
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
        {flooding && skill?.type === 'chongyan' && <section className="flood-panel card-choice-panel skill-workbench" role="dialog" aria-label="冲淹保留牌选择"><WorkbenchHeading title="冲淹" note={`选保留牌 (${skill.keep.length}/${human.hand.length-floodDropCount(human)})`}/><div className="flood-area"><h3>手牌区</h3><div className="flood-cards">{human.hand.map((c,i) => <button type="button" key={c.id} aria-label={hidden(c)?`墨水手牌 ${i+1}，看不清`:`${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}`} aria-pressed={skill.keep.includes(c.id)} onClick={() => dispatch({ type: 'FLOOD_KEEP', area: 'hand', cardId: c.id })}>{hidden(c)?<div className="card-face card-ink-hidden"><span className="ink-blot"/><b>墨</b></div>:<CardFace card={c}/> }</button>)}</div></div><button type="button" className="btn btn-primary" disabled={skill.keep.length !== human.hand.length - floodDropCount(human)} onClick={() => dispatch({ type: 'FLOOD_CONFIRM' })}>确认保留，弃置其余</button></section>}

        {/* 战报 */}
        <aside className={`log ${logOpen ? 'open' : ''}`}>
          <button type="button" className="log-tab" onClick={() => setLogOpen((v) => !v)} aria-label={`战报，${state.log.length}条`} title="战报" aria-expanded={logOpen}>
            <UiIcon name="log" size={21} /><span className="log-count">{state.log.length}</span>
          </button>
          {logOpen && (
            <div className="log-panel">
              <div className="log-head">
                <span>战报</span>
                <button type="button" className="log-close" onClick={() => setLogOpen(false)} aria-label="收起战报" title="收起战报"><UiIcon name="close" size={18} /></button>
              </div>
              <LogList state={state} />
            </div>
          )}
          {!logOpen && !inFlight && state.log.length > 0 && <div className="log-last">{state.log[state.log.length - 1].text}</div>}
        </aside>

        {!inFlight && state.phase === 'over' && state.result && <ResultOverlay state={state} rematch={online?.rematch} onlineHost={online?online.host===HUMAN:undefined} onRestart={onRestart} onMenu={onMenu} />}
        {guessPicker && <RoleGuessMenu name={nameOf(state, guessPicker.playerId)} current={roleGuesses[guessPicker.playerId]} x={guessPicker.x} y={guessPicker.y} onClose={closeGuess} onChoose={role => { setRoleGuesses(old => ({ ...old, [guessPicker.playerId]: role })); closeGuess(); }} />}
      </div>
      {online && overlayOpen && !cardsOpen && !codexOpen && <button className="net-overlay-settings net-icon" aria-label="设置" onClick={()=>setSettingsOpen(v=>!v)}><UiIcon name="settings"/></button>}
      {vote && vote.votes>0 && !vote.mine && vote.eligible && state.phase!=='over' && <button className="net-vote-note" onClick={online?.onSurrender}><UiIcon name="flag" size={15}/>队友提议投降</button>}
      {inkStudy && <InkStudyPanel state={state} huomoAsk={inkStudy} dispatch={dispatch}/>}
      {opening && <OpeningHand clock={clock??undefined} cards={human.hand} isInkHidden={hidden} used={opening.used}
        mine={opening.queue[0] === HUMAN} waitingFor={names[opening.queue[0]]}
        reduced={reduced} online={!!online} canAct={!online || online.canAct}
        onRedraw={() => dispatch({type:'MULLIGAN_REDRAW'})} onKeep={() => dispatch({type:'MULLIGAN_KEEP'})}/>}
      {packageDialog && <PackageDecision key={skill.windowId} scope={decisionScope} prompt={skill} busy={!!online&&!online.canAct} dispatch={dispatch}/>}
      <TargetCardPickerHost players={state.players} view={flights.length ? null : pickerView} dispatch={dispatch} reduced={reduced} />
      <CardTransferLayer flights={state.phase === 'over' ? [] : flights} onDone={transferDone} viewerCanReadInk={canReadInk(human)} />
      <BoardEffects cues={boardCues} viewer={HUMAN} reduced={reduced} stillSkills={stillSkills} players={state.players}/>
      <PackageEffects state={state} reduce={reduced} connected={online?.connected??true}/>
      {huangChoosing&&<HuangBangzhuPanel state={state} dispatch={dispatch} onClose={()=>setHuangWindow(null)}/>}
      <XuSkillPanel state={state} dispatch={dispatch}/>
      <SongSkillPanel state={state} dispatch={dispatch}/>
      <SkillCutinLayer cutin={cutin} />
      {cardsOpen && <div className="codex-overlay" role="dialog" aria-modal="true" aria-label="卡牌图鉴"><CardGallery inMatch initialKind={(()=>{const c=visibleCards.find(c=>c.id===(previewId.current??state.selectedCardId))??visibleCards[0];return c&&!hidden(c)?c.kind:undefined;})()} onBack={() => setCardsOpen(false)} /></div>}
        {codexOpen && <div className="codex-overlay" role="dialog" aria-modal="true" aria-label="名人图鉴"><CodexScreen inMatch initialId={human.charId} onBack={() => setCodexOpen(false)} /></div>}
    </ClockContext.Provider></SkillOwnerContext.Provider>
  );
}

// Hover and focus only refresh the hand detail. The table, seats and rule queries
// stay on the same snapshot while the pointer moves across the fan.
function HandWithDetails({stage, state, viewer, converting, showUsability, previewEnabled, hovered, ...hand}: ComponentProps<typeof Hand> & {
  stage: RefObject<HTMLDivElement>;
  state: GameState;
  viewer: number;
  converting: boolean;
  showUsability: boolean;
  previewEnabled: boolean;
  hovered: { current: string | null };
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const dismiss = useRef<number>();
  useEffect(() => () => clearTimeout(dismiss.current), []);
  const onPreview = useCallback((id: string | null) => {
    clearTimeout(dismiss.current);
    const update = () => { hovered.current = id; setPreview(id); };
    if (id === null) dismiss.current = window.setTimeout(update,240);
    else update();
  }, [hovered]);
  const card = previewEnabled && hand.cards.find(c => c.id === (preview ?? state.selectedCardId));
  return <>
    <Hand {...hand} onPreview={onPreview}/>
    {card && !hand.isInkHidden?.(card) && stage.current && createPortal(
      <HandCardDetail onPreview={onPreview} card={card} state={state} viewer={viewer} fromBuilding={hand.zone === 'building'}
        converting={converting} showUsability={showUsability}/>, stage.current)}
  </>;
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
