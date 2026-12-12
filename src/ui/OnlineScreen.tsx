import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../../contracts/account';
import type { RoomCommand, RoomMember, RoomMode, RoomView } from '../../contracts/room';
import { roomPath } from '../net/roomLink';
import { TableDialog, TeamPreparation } from '../salon/online/OnlineTable';
import { pinRoomCatalog,restoreLocalCatalog } from '../salon/packages/catalog';
import {loadLockedRoster,sameRoomCatalog} from '../salon/packages/roomCatalog';
import { setMusicScene } from '../salon/audio/music';
import { tableMember } from '../salon/online/types';
import '../salon/styles/online.css';
import { AccountDialog } from './AccountEntry';
import { AccountError, readSession } from '../net/account';
import { createRoom, currentRoom, roomCommand, roomPreview, roomView, watchRoom } from '../net/room';
import { UiIcon } from '../salon/ui/UiIcon';
import { WindowRain } from '../salon/ui/WindowRain';
import { OnlineHall } from './OnlineHall';
import { OnlineLobby, OnlineCharacterSelection } from './OnlineLobby';
import { copyText } from '../net/social';
import { Hand } from './Hand';
import {OnlineSeat} from './OnlineSeat';
import { CARD_DEFS } from '../game/cards';
import { TableScene } from '../scene/TableScene';
import type { SeatPos } from '../game/types';
import {OnlineControls} from './OnlineControls';
import {OnlineEffects} from './OnlineEffects';
import {GameNotices,useGameHint,useGameNotices} from './GameNotices';
import {OnlineBattleLog} from './OnlineBattleLog';
import {FullscreenButton} from './GameDisplay';
import {onlineLogText,onlineResultName,onlinePhaseText} from './onlineText';
import type { Action } from '../salon/game/reducer.contract';
import { allowsSalonDraft, compatiblePrediction, confirmsSalonCommand, editSalonDraft, equipmentForPlay, isDraftAction, projectSalonDraft, rebaseSalonDraft, reconcileSeatRange, sameRoomSeat, sameRoomVersion, selectionForCommand, type EquipmentPreview, type SalonDraft } from './salonSelection';
import '../styles/online.css';
const SalonTable=lazy(()=>import('../salon/ui/GameScreen').then(m=>({default:m.GameScreen})));
const POS: SeatPos[] = ['self', 'right', 'topRight', 'topLeft', 'left'];
// A LAN over plain HTTP provides random bytes but may lack randomUUID.
function freshID() {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
type Props={initialCode?:string;initialMode?:RoomMode;reduced:boolean;setReducedPref?:(v:boolean)=>void;onBack:()=>void};
export function OnlineScreen(props:Props){return <GameNotices><OnlineScreenBody {...props}/></GameNotices>;}
function OnlineScreenBody({ initialCode, initialMode='identity5', reduced, setReducedPref, onBack }: Props) {
    const [confirm,setConfirm]=useState<'escape'|'surrender'|null>(null);
    const [hallMode,setHallMode]=useState(initialMode);
    const [session, setSession] = useState<Session | null>(null), [auth, setAuth] = useState(false), [loaded, setLoaded] = useState(false);
    const [replaced, setReplaced] = useState(false);
    const [view, setView] = useState<RoomView | null>(null), [connected, setConnected] = useState(false);
    const awaitingRoster=useRef<{latest:RoomView;loading:boolean}|null>(null);
    const [rosterStatus,setRosterStatus]=useState<{error:string}|null>(null);
    const [busy, setBusy] = useState(false), [selected, setSelected] = useState(''), [target, setTarget] = useState<number | null>(null);
    const {notify}=useGameNotices();
    const setMessage=(text:string,error=false)=>notify(text,{key:'feedback',error});
    const [targets,setTargets]=useState<number[]>([]),[targeting,setTargeting]=useState(false),[legalTargets,setLegalTargets]=useState<number[]>([]);
    const [targetLimit,setTargetLimit]=useState(1);
    const stageRoot=useRef<HTMLDivElement>(null);
    const animationStart=useRef({code:'',seq:0}), hadConnection=useRef(false), skipEvents=useRef(false);
    const [now, setNow] = useState(Date.now()), [resume, setResume] = useState('');
    const pending = useRef<RoomCommand | null>(null), createID = useRef(freshID()), latest = useRef<RoomView | null>(null), generation = useRef(0), clockOffset = useRef(0);
    const taskSerial = useRef(0), running = useRef(false), streamReady = useRef(false);
    const commandBase = useRef<RoomView | null>(null);
    const [draft, setDraft] = useState<SalonDraft | null>(null), draftRef = useRef<SalonDraft | null>(null);
    const [pendingPlayCardId, setPendingPlayCardId] = useState<string>();
    const [pendingLabel, setPendingLabel] = useState('');
    const [equipment, setEquipment] = useState<EquipmentPreview | null>(null);
    const predictedEquipment = useRef<EquipmentPreview | null>(null);
    const submittedDraft = useRef<SalonDraft | null>(null);
    function changeDraft(next: SalonDraft | null) {
        draftRef.current = next;
        setDraft(next);
    }
    function clearPrelude() {
        setPendingPlayCardId(undefined);
        setPendingLabel('');
        predictedEquipment.current = null;
        setEquipment(null);
    }
    function clearPresentation() {
        changeDraft(null);
        clearPrelude();
    }
    function invalidateRequests() {
        taskSerial.current++;
        running.current = false;
        pending.current = null;
        commandBase.current = null;
        submittedDraft.current = null;
        setBusy(false);
        clearPresentation();
    }
    useEffect(()=>()=>{awaitingRoster.current=null;restoreLocalCatalog();},[]);
    function releaseSeat() {
        setReplaced(false);
        awaitingRoster.current=null;
        setRosterStatus(null);
        restoreLocalCatalog();
        generation.current++;
        invalidateRequests();
        streamReady.current = false;
        hadConnection.current = false;
        skipEvents.current = false;
        animationStart.current = {code:'',seq:0};
        latest.current = null;
        setView(null);
        setConnected(false);
        setResume('');
    }
    function finishDeparture(kind: 'leave' | 'escape') {
        const mode = latest.current?.mode ?? hallMode;
        releaseSeat();
        setConfirm(null);
        history.replaceState(null, '', roomPath(mode));
        setMessage(kind === 'escape' ? '已离席，电脑将接手。' : '已离开房间。');
    }
    function rebaseSelection(next: RoomView, explain = true) {
        const old = draftRef.current;
        if (!old) return;
        const fresh = rebaseSalonDraft(old, next);
        if (old === submittedDraft.current) submittedDraft.current = fresh;
        changeDraft(fresh);
        if (!explain || !compatiblePrediction(old.base)) return;
        if (fresh && old.targets.length > fresh.targets.length) setMessage('目标已超出可选范围，请重新选择目标。');
        else if (fresh?.discardIds && old.discardIds && fresh.discardIds.length < old.discardIds.length)
            setMessage('可弃的手牌已变化，已保留仍有效的选择。');
        else if (!fresh && old.base.salonClock?.id !== next.salonClock?.id)
            setMessage('上一步的操作时间已结束，请按当前牌桌继续。');
        else if (!fresh && old.cardId) setMessage('这张牌已不可选择，请重新选牌。');
    }
    function finishSalonCommand(confirmed: RoomView, appliedVersion?: number) {
        const preview = predictedEquipment.current;
        if (preview && appliedVersion === confirmed.version && confirmed.version >= (latest.current?.version ?? 0) &&
            confirmed.salon && confirmed.predictionFacts &&
            confirmed.prediction?.equipment && compatiblePrediction(confirmed)) {
            const cardId = confirmed.salon.players[confirmed.self]?.equips[preview.slot]?.id;
            if (cardId !== preview.cardId) notify('装备槽已更新，以当前牌桌上的装备为准。',{key:'equipment-correction'});
            else if (preview.attackRange !== confirmed.predictionFacts.attackRange)
                notify('攻击范围已更新为 ' + confirmed.predictionFacts.attackRange + '。',{key:'equipment-correction'});
        }
        const nextDraft = draftRef.current !== submittedDraft.current ? draftRef.current : null;
        invalidateRequests();
        if (nextDraft) changeDraft(nextDraft);
    }
    const accept = (received: RoomView) => {
        // Older servers can send a null log in their final view.
        let next = received.log == null ? {...received, log: []} : received;
        const previous = latest.current;
        const cmd = pending.current;
        const base = commandBase.current;
        if (next.salon?.skillCues?.length) {
            const { skillCues, ...salon } = next.salon;
            const boardCues = [...(salon.boardCues ?? []), ...skillCues].sort((a,b) => a.id-b.id);
            next = { ...next, salon: { ...salon, boardCues } };
        }
        // A late response may confirm an old command even after a newer snapshot.
        const receipt = next.receipt;
        const matches = !!cmd && !!base && sameRoomSeat(base, next) && receipt?.matchId === cmd.matchId &&
            receipt.commandId === cmd.commandId && receipt.appliedVersion > cmd.expectedVersion && receipt.appliedVersion <= next.version;
        if (cmd?.kind === 'action' && matches) finishSalonCommand(next, receipt!.appliedVersion);
        if (previous?.code === next.code && next.version < previous.version) return;
        if(next.engine==='salon-v4' && next.salonRulesDigest && !next.salonCharacters) {
            if(previous?.salonCharacters && sameRoomCatalog(previous,next)) {
                next={...next,salonCharacters:previous.salonCharacters,salonBaseRules:previous.salonBaseRules};
            } else {
                const old=awaitingRoster.current;
                const wait=old && sameRoomCatalog(old.latest,next)?old:{latest:next,loading:false};
                if(next.version>=wait.latest.version)wait.latest=next;
                awaitingRoster.current=wait;
                if(wait.loading)return;
                wait.loading=true;setRosterStatus({error:''});
                void loadLockedRoster(next).then(catalog=>{
                    if(awaitingRoster.current!==wait)return;
                    accept({...wait.latest,...catalog});
                }).catch(error=>{
                    if(awaitingRoster.current!==wait)return;
                    wait.loading=false;setRosterStatus({error:error instanceof Error?error.message:'角色目录未能加载。'});
                });
                return;
            }
        }
        if(awaitingRoster.current){
            // A full frame can overtake the directory request after newer slim frames are buffered.
            const held=awaitingRoster.current.latest;
            awaitingRoster.current=null;setRosterStatus(null);
            if(next.salonCharacters&&sameRoomCatalog(held,next)&&held.version>next.version)next={...held,salonCharacters:next.salonCharacters,salonBaseRules:next.salonBaseRules};
        }
        if(next.engine==='salon-v4' && next.salonCharacters){
            try{pinRoomCatalog(JSON.stringify([next.code,next.catalogId,next.mode,next.salonRulesDigest]),next.salonCharacters,next.members,next.catalogId,next.salonRulesDigest,next.salonBaseRules);}
            catch(error){
                awaitingRoster.current={latest:next,loading:false};
                setRosterStatus({error:'本桌需要更新角色规则接口。'+(error instanceof Error?error.message:'')});
                return;
            }
        }
        if (!previous || !sameRoomVersion(previous,next)) next = reconcileSeatRange(next);
        if (previous?.code === next.code && cmd?.matchId === next.matchId && next.version > cmd.expectedVersion &&
            (cmd.kind === 'leave' || cmd.kind === 'escape') && (next.self < 0 || next.status === 'closed')) {
            finishDeparture(cmd.kind);
            return;
        }
        if (previous && !sameRoomSeat(previous, next)) invalidateRequests();
        else if (!matches && cmd && base && !compatiblePrediction(base) && confirmsSalonCommand(base, next, cmd)) invalidateRequests();
        else if (previous && previous.version !== next.version) {
            // A superseded decision cannot apply at its old expectedVersion. Release the new
            // decision's controls without treating the superseded command as successful.
            if (!matches && cmd?.kind === 'action' && base && compatiblePrediction(base) &&
                next.version > cmd.expectedVersion && base.salonClock?.id !== next.salonClock?.id) {
                invalidateRequests();
            } else {
                if (!matches && !pending.current) clearPrelude();
                rebaseSelection(next, !pending.current);
            }
        }
        else if (previous?.salon && next.salon) {
            // SSE and POST can deliver the same version. Keep one table/effect snapshot.
            next = { ...next, salon: previous.salon };
            if (!allowsSalonDraft(next)) changeDraft(null);
        }
        if (animationStart.current.code !== next.code) {
            const inMatch = next.status === 'playing' || next.status === 'finished';
            animationStart.current = {code: next.code, seq: inMatch ? next.eventSeq : 0};
        }
        if (skipEvents.current) {
            animationStart.current = {code: next.code, seq: next.eventSeq};
            skipEvents.current = false;
        }
        latest.current = next;
        setHallMode(next.mode ?? 'identity5');
        clockOffset.current = next.serverTime - Date.now();
        setView(next);
        setSelected(id => next.hand.some(c => c.id === id) ? id : '');
    };
    useEffect(() => { let live = true; readSession().then(async (s) => { if (!live)
        return; setSession(s); if (s) {
        const current = await currentRoom();
        if (live)
            setResume(current.code);
        if (initialCode && current.code === initialCode) {
            const v = await roomView(initialCode);
            if (live)
                accept(v);
        }
    } }).catch(e => { if (live)
        setMessage(e.message); }).finally(() => { if (live)
        setLoaded(true); }); return () => { live = false; generation.current++; taskSerial.current++; pending.current=null; }; }, []);
    const activeCode = view?.code;
    useEffect(() => {
        if (!activeCode || !session || view?.status === 'closed' || view?.self === -1)
            return;
        const gen = ++generation.current;
        setReplaced(false);
        streamReady.current = false;
        setConnected(false);
        return watchRoom(activeCode, v => { if (gen === generation.current) {
            accept(v);
            if (gen !== generation.current) return;
            streamReady.current = true;
            hadConnection.current = true;
            setConnected(true);
        } }, (v, reason) => { if (gen === generation.current) {
            // An opened stream sends a fresh personal snapshot before input resumes.
            if (!v) {
                if (hadConnection.current) skipEvents.current=true;
                streamReady.current = false;
                setConnected(false);
                if (latest.current && compatiblePrediction(latest.current)) clearPrelude();
                else clearPresentation();
            }
            if (reason) {
                if (reason === 'gone') {
                    const kind = pending.current?.kind;
                    if (kind === 'leave' || kind === 'escape') { finishDeparture(kind); return; }
                    releaseSeat();
                    history.replaceState(null,'',roomPath(hallMode));
                    setMessage('房间已关闭或席位已释放。');
                    return;
                }
                setMessage(reason === 'replaced' ? '已在其他页面连接；请返回该页面或刷新当前页面。' : '登录已失效，请重新登录。');
                if (reason === 'unauthenticated') {
                    releaseSeat();
                    setSession(null);
                    setAuth(true);
                } else { setReplaced(true); invalidateRequests(); }
            }
        } });
    }, [activeCode, session?.user.id, view?.status === 'closed', view?.self]);
    const inSalonGame=!!view?.salon && view.self>=0;
    useEffect(()=>{if (!inSalonGame) setMusicScene('salon');},[inSalonGame]);
    const legacyClock = view?.self !== undefined && view.self >= 0 && !view.salon && view.status !== 'finished';
    useEffect(() => {
        if (!legacyClock) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [legacyClock]);
    useEffect(() => {
        let live = true;
        const focus = () => { readSession().then(s => {
            if (!live) return;
            if (s?.user.id !== session?.user.id) releaseSeat();
            setSession(s);
            if (!s) setMessage('登录已失效，请重新登录。');
        }).catch(() => {}); };
        window.addEventListener('focus', focus);
        return () => { live = false; window.removeEventListener('focus', focus); };
    }, [session?.user.id]);
    const open = async (value: string) => { const v = await roomView(value); accept(v); history.replaceState(null, '', roomPath(v.mode??'identity5',value)); };
    const run = async (task: () => Promise<void>) => { if (running.current)
        return false; const serial = ++taskSerial.current; running.current = true; setBusy(true); try {
        await task();
        return true;
    }
    catch (e) {
        if (taskSerial.current !== serial) return false;
        const recalibrate = e instanceof AccountError && (e.code === 'ROOM_STALE' || e.code === 'INVALID_MOVE') &&
            latest.current && compatiblePrediction(latest.current);
        setMessage(recalibrate && e.code === 'ROOM_STALE' ? '牌桌状态已更新，正在核对你的选择。' :
            e instanceof Error ? e.message : '操作失败', !recalibrate);
        if (e instanceof AccountError && e.status === 401) {
            releaseSeat();
            setSession(null);
            setAuth(true);
        }
        if ((recalibrate || e instanceof AccountError && e.code === 'ROOM_STALE') && latest.current) {
            try {
                const current = await roomView(latest.current.code);
                if (taskSerial.current === serial) {
                    if (recalibrate && latest.current && sameRoomVersion(current,latest.current)) rebaseSelection(latest.current);
                    accept(current);
                }
            }
            catch { /* show original error */ }
        }
    }
    finally {
        if (taskSerial.current === serial) { running.current = false; setBusy(false); }
    } return false; };
    const command = async (kind: RoomCommand['kind'], extra: Partial<RoomCommand> = {}) => {
        const v = latest.current;
        if (!v || !session)
            return;
        if (pending.current) throw new Error('上一项操作的结果待确认，请重试原操作。');
        const cmd: RoomCommand = { commandId: freshID(), expectedVersion: v.version, matchId: v.matchId, kind, ...extra };
        pending.current = cmd;
        commandBase.current = v;
        await send(cmd);
    };
    const send = async (cmd: RoomCommand) => {
        const source = latest.current;
        if (!source || !session || pending.current !== cmd) return;
        const timeout = new AbortController();
        const timer = window.setTimeout(() => timeout.abort(), 15000);
        try {
            const ack = await roomCommand(source.code, cmd, session.csrfToken, undefined, timeout.signal, source);
            if (pending.current !== cmd || !latest.current || !sameRoomSeat(source, latest.current)) return;
            if (cmd.kind === 'leave' || cmd.kind === 'escape') {
                finishDeparture(cmd.kind);
                return;
            }
            pending.current = null;
            commandBase.current = null;
            if (cmd.kind === 'action') {
                finishSalonCommand(ack.view, ack.appliedVersion);
                if (latest.current && ack.view.version < latest.current.version) rebaseSelection(latest.current);
            } else clearPresentation();
            accept(ack.view);
        } catch (error) {
            if (pending.current !== cmd) return;
            if (error instanceof AccountError && error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 408) {
                pending.current = null;
                commandBase.current = null;
                submittedDraft.current = null;
                if (cmd.kind === 'action' && compatiblePrediction(source)) clearPrelude();
                else clearPresentation();
            }
            throw error;
        } finally { window.clearTimeout(timer); }
    };
    const join = (code:string,password:string) => run(async () => {
        if(!session){setAuth(true);throw new Error('请先登录');}
        if(!/^[1-9][0-9]{5}$/.test(code))throw new Error('请输入6位房间号');
        try { await open(code); return; } catch(e){ if(!(e instanceof AccountError)||e.status!==404)throw e; }
        const p=await roomPreview(code);
        const ack=await roomCommand(code,{commandId:freshID(),expectedVersion:p.version,matchId:p.matchId,kind:'join'},session.csrfToken,password);
        accept(ack.view);setResume(code);history.replaceState(null,'',roomPath(ack.view.mode??'identity5',code));
    });
    const [displayReduced,setDisplayReduced]=useState(reduced);
    const propsReduced=(v:boolean)=>{setDisplayReduced(v);setReducedPref?.(v);};
    const me = view?.members.find(p => p.seat === view.self), prompt = view?.prompt;
    const myResponse = !!prompt && prompt.responder === view?.self, myTurn = !!view && view.turn === view.self && !prompt && view.status === 'playing';
    const seconds = (deadline: number) => Math.max(0, Math.ceil((deadline - Math.max(now,Date.now()) - clockOffset.current) / 1000));
    const canAct = connected && !busy && !!me?.alive && view?.status === 'playing';
    const chosen = view?.hand.find(c => c.id === selected), needsTarget = chosen && (chosen.kind === 'sha' || chosen.kind === 'juedou');
    useGameHint(view?.engine==='identity5-basic-v1'&&view.status!=='waiting'?(myResponse?'选择响应牌，或放弃':myTurn?(selected?`已选 ${chosen?CARD_DEFS[chosen.kind].name:''}${needsTarget?'，点击一名角色选择目标':''}`:'选择一张手牌'):view.status==='finished'?'本局已结束':'等待其他玩家'):'','basic');
    const hasSeat=!!view&&view.self>=0&&view.status!=='closed';
    useLayoutEffect(()=>{
        const stage=stageRoot.current,right=stage?.querySelector<HTMLElement>('.slot-right');
        if(!stage||!right)return;
        const measure=()=>stage.style.setProperty('--online-right-bottom',`${Math.ceil(right.getBoundingClientRect().bottom)}px`);
        measure();const observer=new ResizeObserver(measure);observer.observe(right);window.addEventListener('resize',measure);
        return()=>{observer.disconnect();window.removeEventListener('resize',measure);};
    },[hasSeat,view?.status,view?.matchId]);
    const browsingHall = !view || view.status === 'closed' || view.self < 0;
    const header = <header className="hall-header">
      {browsingHall ? <button type="button" className="lounge-back" aria-label="返回大厅" title="返回大厅" onClick={onBack}><UiIcon name="back" size={19}/></button>
        : <div className="hall-brand"><strong>名人杀</strong><span>联网牌局</span></div>}
      <div className="hall-tools online-header-tools">
        <FullscreenButton>{browsingHall ? <UiIcon name="expand" size={17}/> : undefined}</FullscreenButton>
        {session?<button className="online-account-name" aria-label={`账号：${session.user.nickname}`} title={session.user.nickname} onClick={()=>setAuth(true)}>{browsingHall&&<UiIcon name="people" size={17}/>}<span>{session.user.nickname}</span></button>:<button onClick={()=>setAuth(true)}>登录 / 注册</button>}
        {hasSeat&&<span className={`online-connection ${connected?'is-connected':'is-reconnecting'}`} role="status"><i aria-hidden/>{!session?'登录后重连':connected?'已连接':'正在重连'}</span>}
        {!browsingHall&&<button className="online-back" onClick={onBack}>返回大厅</button>}
      </div>
    </header>;

    function seat(p:RoomMember){if(!view)return null;return <OnlineSeat key={p.seat} member={p} character={view.characters.find(c=>c.id===p.charId)} appearances={view.cardFaces} pos={POS[(p.seat-view.self+5)%5]} self={p.seat===view.self} isTurn={view.status==='playing'&&p.alive&&view.turn===p.seat} phaseText={onlinePhaseText(view,p.seat)} basic={view.engine==='identity5-basic-v1'} targeted={view.engine!=='identity5-basic-v1'?targeting&&targets.includes(p.seat):!!needsTarget&&target===p.seat} targetable={!!canAct&&(view.engine!=='identity5-basic-v1'?targeting&&legalTargets.includes(p.seat):!!needsTarget)&&p.seat!==view.self&&p.alive} onTarget={()=>{setTarget(t=>t===p.seat?null:p.seat);setTargets(ts=>ts.includes(p.seat)?ts.filter(t=>t!==p.seat):[...ts,p.seat].slice(-targetLimit));}} seconds={seconds}/>;}
    // The same decision may arrive by SSE and HTTP in either order. A slow duplicate
    // cannot grant extra response time. A new server deadline starts a new interval.
    const lastClock = useRef<{key:string; deadline:number} | null>(null);
    const salonClock = useMemo(() => {
        if (!view?.salonClock) return null;
        const key = JSON.stringify([view.code, view.matchId, view.self, view.salonClock.id, view.deadline]);
        const sample = performance.now() + view.deadline - view.serverTime;
        const previous = lastClock.current;
        return { key, clock: view.salonClock,
            deadline: previous?.key === key ? Math.min(previous.deadline, sample) : sample };
    }, [view]);
    useLayoutEffect(() => { lastClock.current = salonClock; }, [salonClock]);
    const displayDraft = draft && view && sameRoomVersion(draft.base, view) && allowsSalonDraft(view) ? draft : null;
    const salonState = useMemo(() => view?.salon && projectSalonDraft(view.salon, displayDraft), [view?.salon, displayDraft]);
    const dispatchSalon = async (action: Action) => {
        const current = latest.current;
        if (!session || !view || !current?.salon || !sameRoomVersion(view, current) || !streamReady.current ||
            current.salonActor !== current.self) return;
        const local = allowsSalonDraft(current);
        const selection = local && draftRef.current && sameRoomVersion(draftRef.current.base, current) ? draftRef.current : null;
        if (running.current || pending.current) {
            if (!canDraftNext || pending.current?.action?.type !== 'PLAY' || !isDraftAction(current, action, selection)) return;
            // A new draft starts with a different card. Never edit the intent already on the wire.
            if (action.type === 'SELECT_CARD' ? action.cardId === pendingPlayCardId : selection === submittedDraft.current) return;
            changeDraft(editSalonDraft(current, selection === submittedDraft.current ? null : selection, action));
            return;
        }
        if (local && isDraftAction(current, action, selection)) {
            changeDraft(editSalonDraft(current, selection, action));
            return;
        }
        const capable = compatiblePrediction(current);
        const id = action.type === 'PLAY' ? selection?.cardId || current.salon.selectedCardId :
            capable && (action.type === 'RESPOND' || action.type === 'WUXIE' && action.use) ? action.cardId : null;
        if (id) setPendingPlayCardId(id);
        if (capable && action.type === 'CONFIRM_DISCARD') setPendingLabel('正在确认弃牌…');
        if (capable && action.type === 'END_TURN') setPendingLabel('正在结束回合…');
        submittedDraft.current = selection;
        const sending = run(() => command('action', { action, ...selectionForCommand(current, selection, action) }));
        const sent = pending.current;
        if (id && action.type === 'PLAY' && current.prediction?.equipment && capable) {
            // Start transmission and allow the card's first frame before doing the optional Wasm preview.
            requestAnimationFrame(() => window.setTimeout(() => {
                if (!sent || pending.current !== sent || !latest.current || !sameRoomVersion(latest.current, current)) return;
                const predicted = equipmentForPlay(current, id);
                predictedEquipment.current = predicted;
                setEquipment(predicted);
            }, 0));
        }
        await sending;
    };
    const issue = (kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void run(()=>command(kind,extra));
    const invite = ()=>void run(async()=>{
        if (!view) return;
        await copyText(new URL(roomPath(view.mode??'identity5',view.code), location.origin).href);
        setMessage('邀请链接已复制');
    });
    const retryCommand = pending.current;
    const canDraftNext = !!view && connected && view.localSelection === true && view.salon?.phase === 'play' &&
        !!pendingPlayCardId && pending.current?.action?.type === 'PLAY' && compatiblePrediction(view);
    const retry=retryCommand&&!busy&&<button className="btn btn-secondary online-retry" onClick={()=>void run(()=>send(retryCommand))}>重试原操作</button>;
    if (rosterStatus) return <div className="screen-loading" role={rosterStatus.error?'alert':'status'}>{rosterStatus.error||'正在读取本桌的名人目录…'}{rosterStatus.error&&<button type="button" className="btn" onClick={()=>{if(awaitingRoster.current)accept(awaitingRoster.current.latest);}}>重试</button>}<button type="button" className="btn" onClick={onBack}>返回</button></div>;
    const authDialog=auth && <AccountDialog session={session} onSession={s => {
        if(!s||s.user.id!==session?.user.id) {
            releaseSeat(); setTargets([]);
            history.replaceState(null,'',roomPath(hallMode,initialCode));
        }
        setSession(s);
        if (s) void currentRoom().then(r=>setResume(r.code)).catch(e=>setMessage(e.message,true));
    }} onDismiss={()=>setAuth(false)}/>;
    if (replaced && hasSeat) return <main className="screen online-screen">
        <section className="net-offline" role="alert">
          座位已在其他页面连接。可以切回该页面继续，或在此页重新连接。
          <button className="net-primary" onClick={()=>window.location.reload()}>刷新并接管</button>
          <button className="net-secondary" onClick={onBack}>返回大厅</button>
        </section>
    </main>;
    const teamMode=view?.mode==='team4'||view?.mode==='landlord3'?view.mode:null;
    if (view?.status==='waiting' && view.self>=0 && teamMode) {
        return <><TeamPreparation key={view.code+'-'+view.matchId} view={view} mode={teamMode} reduced={reduced}
            connected={connected} busy={busy} command={issue} invite={invite} onBack={onBack}
            deadline={salonClock?.deadline??0}/>{retry}{authDialog}</>;
    }
    if (view?.salon && salonState && view.self >= 0) {
        const leaveSalon = () => issue('leave');
        const activeVote=view.surrender;
        const confirmAction=() => {
            if (confirm==='escape') issue(teamMode?'escape':'leave');
            if (confirm==='surrender') issue('surrender',{vote:!activeVote?.mine});
            setConfirm(null);
        };
        return <Suspense fallback={<div className="screen-loading">布置牌桌…</div>}>
            <SalonTable key={view.code+'-'+view.matchId+'-'+view.self} config={{mode:view.salon.mode,seed:0,chars:view.members.map(p=>p.charId)}}
                reduced={displayReduced} setReducedPref={propsReduced} onMenu={leaveSalon} onRestart={()=>issue('rematch')}
                online={{ version:view.version, decisionScope:view.code+'/'+view.matchId+'/'+view.self,
                    state:salonState, connected, canAct:connected && !busy && !pending.current && view.salonActor===view.self,
                    pendingPlayCardId, pendingLabel, predictedRange:equipment?.attackRange, confirmedRange:view.predictionFacts?.attackRange, canDraftNext,
                    clock:salonClock, host:view.host, rematch:!!teamMode, onEscape:()=>setConfirm('escape'),
                    surrender:activeVote, onSurrender:teamMode&&activeVote?()=>setConfirm('surrender'):undefined,
                    members:view.members.map(tableMember),
                    dispatch:dispatchSalon,
                }}/>
            {!connected&&<div className="net-offline" role="status">正在重连</div>}
            {confirm&&view.salon.phase!=='over'&&<TableDialog title={confirm==='escape'?'离开牌桌':activeVote?.mine?'撤回投降':'投降'} onClose={()=>setConfirm(null)}>
                <p>{confirm==='escape'?(teamMode?'确认离席并交由电脑接手？':'确认离开这桌？'):activeVote?.mine?'撤回你的投降提议？':'本队在场玩家全部同意后，对方获胜。'}</p>
                <div className="net-dialog-actions"><button className="net-secondary" onClick={()=>setConfirm(null)}>取消</button>
                <button className="net-primary" disabled={busy||!connected} onClick={confirmAction}>确认</button></div>
            </TableDialog>}{retry}{authDialog}
        </Suspense>;
    }
    return <main data-room-version={view?.version} data-event-seq={view?.eventSeq} className={`screen online-screen ${browsingHall ? 'room-browser' : ''} ${view?.status === 'playing' || view?.status === 'finished' ? 'online-playing' : ''}`}>
 {browsingHall&&<div className="hall-keyart lounge-backdrop" aria-hidden="true"><WindowRain scene="hall" reduced={reduced}/></div>}
 {header}
 {retry}
 {view&&hasSeat&&<OnlineMessages view={view} connected={connected} after={animationStart.current.seq}/>}
 {browsingHall ? <OnlineHall signedIn={!!session} loaded={loaded} busy={busy} initialMode={hallMode} initialCode={initialCode} resume={resume} onLogin={()=>setAuth(true)} onJoin={join} onResume={()=>void run(()=>open(resume))} onCreate={options=>run(async()=>{
   if(!session){setAuth(true);throw new Error('请先登录');}
   const v=await createRoom(session.csrfToken,createID.current,options);createID.current=freshID();accept(v);setResume(v.code);history.replaceState(null,'',roomPath(v.mode??'identity5',v.code));
 })}/> : view.status === 'waiting' ? (view.preparation==='choosing'?<OnlineCharacterSelection view={view} connected={connected} busy={busy} seconds={seconds} onCommand={(kind,extra)=>void run(()=>command(kind,extra))} onInvite={invite}/>:<OnlineLobby view={view} connected={connected} busy={busy} seconds={seconds} onCommand={(kind,extra)=>void run(()=>command(kind,extra))} onInvite={invite}/>) : <> <TableScene frameloop="demand" table={view.table??[]} animateAfter={animationStart.current.seq} seats={Object.fromEntries(view.members.map(p => [p.seat, POS[(p.seat - view.self + 5) % 5]]))} deckCount={view.deckCount} discardCount={view.discardCount} discard={[]} reduced={reduced} flyMs={520} names={view.members.map(p => p.nickname)} discardFx={null} lastDraw={null} turnSeat={POS[(view.turn - view.self + 5) % 5]}/>
 <div className="stage" ref={stageRoot}>{view.members.map(seat)}<section className="online-table-info" aria-label="回合倒计时"><p>房间 {view.code} · 第 {view.round} 轮</p><p>{view.decision ? view.members.find(p=>p.seat===view.decision!.responder)?.nickname+' · 技能 / 响应' : prompt ? view.members.find(p=>p.seat===prompt.responder)?.nickname+' · 响应' : view.members.find(p=>p.seat===view.turn)?.nickname+' · 出牌'}</p><strong className="online-countdown">{view.status==='finished'?'已结束':seconds(view.decision?.deadline??prompt?.deadline??view.deadline)+' 秒'}</strong><small>{view.engine!=='identity5-basic-v1'?'人物技能牌局':'基础规则牌局'} · 弃牌 {view.discardCount}</small>{view.status==='finished'&&<h2>{onlineResultName(view.result)}</h2>}<button className="btn btn-ghost" disabled={busy} onClick={()=>void run(()=>command('leave'))}>离开房间</button></section>
 <OnlineBattleLog key={view.matchId} lines={view.log}/>
 <>{view.engine!=='identity5-basic-v1'?<OnlineControls key={view.matchId} view={view} connected={connected} busy={busy} reduced={reduced} targets={targets} onTargets={setTargets} onTargetingChange={setTargeting} onLegalTargetsChange={setLegalTargets} onTargetLimitChange={setTargetLimit} onCommand={(kind,extra)=>void run(()=>command(kind,extra))}/>:<div className="dock"><div className="actions"><div className="online-buttons">{myResponse ? <><button className="btn btn-primary" disabled={!canAct || !selected} onClick={() => void run(() => command('respond', { cardId: selected, promptId: prompt!.id }))}>响应</button><button className="btn btn-secondary" disabled={!canAct} onClick={() => void run(() => command('pass', { promptId: prompt!.id }))}>放弃响应</button></> : <><button className="btn btn-primary" disabled={!canAct || !myTurn || view.discarding || !selected || !!needsTarget && target === null} onClick={() => void run(() => command('play', { cardId: selected, ...(target === null ? {} : { target }) }))}>出牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn || !selected || view.hand.length <= (me?.hp ?? 0)} onClick={() => void run(() => command('discard', { cardId: selected }))}>弃置选中牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn} onClick={() => void run(() => command('end'))}>结束回合</button></>}</div></div><Hand cards={view.hand} appearances={view.cardFaces} selectedIds={selected?[selected]:[]} mode={view.discarding?'discard':'play'} usable={()=>({ok:true})} interactive={!!canAct&&(myResponse||myTurn)} reduced={reduced} onSelect={id=>{setSelected(selected===id?'':id);setTarget(null);}}/></div>}</><OnlineEffects key={view.matchId} view={view} reduced={reduced} initialSeq={animationStart.current.seq}/></div>
 </>}
 {authDialog} </main>;
}

function OnlineMessages({view,connected,after}:{view:RoomView;connected:boolean;after:number}){
 const {notify}=useGameNotices(),seen=useRef({match:view.matchId,seq:view.eventSeq,log:view.log});
 useGameHint(connected?'连接已恢复，可以继续操作':'连接中断，正在重连；座位保留60秒','connection');
 useEffect(()=>{
  if(seen.current.match!==view.matchId){seen.current={match:view.matchId,seq:after,log:view.log};}
  const previous=seen.current;
  const texts=(view.events??[]).filter(e=>e.seq>Math.max(previous.seq,after)).flatMap(e=>{
   const actor=view.members.find(p=>p.seat===e.actor)?.nickname??'角色',targets=e.targets?.map(t=>view.members.find(p=>p.seat===t)?.nickname).join('、');
   if(e.kind==='play'&&e.card)return [actor+' '+(e.skill||'使用')+'【'+CARD_DEFS[e.card.kind].name+'】'];
   if(e.kind==='equip'&&e.card)return [actor+' 装备【'+CARD_DEFS[e.card.kind].name+'】'];
   if(e.kind==='hurt')return [targets+' 受到 '+e.count+' 点伤害'];
   if(e.kind==='heal')return [targets+' 回复 '+e.count+' 点体力'];
   if(e.kind==='skill'){const name=view.characters.flatMap(c=>c.skills??[]).find(s=>s.id===e.skill)?.name??CARD_DEFS[e.skill as keyof typeof CARD_DEFS]?.name;return name?[actor+' 发动【'+name+'】']:[];}
   return [];
  });
  let overlap=Math.min(previous.log.length,view.log.length);
  while(overlap>0&&!previous.log.slice(-overlap).every((line,i)=>line===view.log[i]))overlap--;
  const notes=view.log.slice(overlap).map(onlineLogText);
  if(notes.length)texts.splice(0,texts.length,...notes);
  if(texts.length)notify([...new Set(texts)].slice(-3).join('；'),{key:'activity'});
  seen.current={match:view.matchId,seq:view.eventSeq,log:view.log};
 },[view.matchId,view.eventSeq,view.log,after,notify]);
 return null;
}
