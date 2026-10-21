import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../contracts/account';
import type { RoomCommand, RoomMember, RoomView } from '../../contracts/room';
import { AccountDialog } from './AccountEntry';
import { AccountError, readSession } from '../net/account';
import { createRoom, currentRoom, roomCommand, roomPreview, roomView, watchRoom } from '../net/room';
import { OnlineHall } from './OnlineHall';
import { OnlineLobby, OnlineCharacterSelection } from './OnlineLobby';
import { copyText } from '../net/social';
import { Hand } from './Hand';
import { HealthRail } from './HealthRail';
import { CARD_DEFS } from '../game/cards';
import { TableScene } from '../scene/TableScene';
import type { SeatPos } from '../game/types';
import {OnlineControls} from './OnlineControls';
import {OnlineEffects} from './OnlineEffects';
import '../styles/online.css';
const ROLES: Record<string, string> = { commander: '司令', staff: '参谋', agent: '特工', rebel: '叛徒', draw: '平局' };
const POS: SeatPos[] = ['self', 'right', 'topRight', 'topLeft', 'left'];
const freshID = () => crypto.randomUUID();
export function OnlineScreen({ initialCode, reduced, onBack }: {
    initialCode?: string;
    reduced: boolean;
    onBack: () => void;
}) {
    const [session, setSession] = useState<Session | null>(null), [auth, setAuth] = useState(false), [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<RoomView | null>(null), [connected, setConnected] = useState(false);
    const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [selected, setSelected] = useState(''), [target, setTarget] = useState<number | null>(null);
    const [targets,setTargets]=useState<number[]>([]);
    const animationStart=useRef({code:'',seq:0}), hadConnection=useRef(false), skipEvents=useRef(false);
    const [now, setNow] = useState(Date.now()), [resume, setResume] = useState('');
    const pending = useRef<RoomCommand | null>(null), createID = useRef(freshID()), latest = useRef<RoomView | null>(null), generation = useRef(0), clockOffset = useRef(0);
    const accept = (next: RoomView) => { if (latest.current?.code === next.code && next.version < latest.current.version)
        return; if(animationStart.current.code!==next.code){animationStart.current={code:next.code,seq:next.status==='playing'||next.status==='finished'?next.eventSeq:0};} if(skipEvents.current){animationStart.current={code:next.code,seq:next.eventSeq};skipEvents.current=false;} latest.current = next; clockOffset.current = next.serverTime - Date.now(); setView(next); setSelected(id => next.hand.some(c => c.id === id) ? id : ''); };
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
        setLoaded(true); }); return () => { live = false; generation.current++; }; }, []);
    const activeCode = view?.code;
    useEffect(() => {
        if (!activeCode || !session || view?.status === 'closed' || view?.self === -1)
            return;
        const gen = ++generation.current;
        setConnected(false);
        return watchRoom(activeCode, v => { if (gen === generation.current)
            accept(v); }, (v, reason) => { if (gen === generation.current) {
            if(!v&&hadConnection.current)skipEvents.current=true; if(v)hadConnection.current=true; setConnected(v);
            if (reason) {
                setMessage(reason === 'replaced' ? '已在其他页面连接；请返回该页面或刷新当前页面。' : '登录已失效，请重新登录。');
                if (reason === 'unauthenticated') {
                    setSession(null);
                    setAuth(true);
                }
            }
        } });
    }, [activeCode, session?.user.id, view?.status === 'closed', view?.self === -1]);
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
    useEffect(() => { const focus = () => { readSession().then(s => { setSession(s); if (!s) {
        setConnected(false);
        setMessage('登录已失效，请重新登录。');
    } }).catch(() => { }); }; window.addEventListener('focus', focus); return () => window.removeEventListener('focus', focus); }, []);
    const open = async (value: string) => { const v = await roomView(value); accept(v); history.replaceState(null, '', `?room=${value}`); };
    const run = async (task: () => Promise<void>) => { if (busy)
        return false; setBusy(true); setMessage(''); try {
        await task();
        return true;
    }
    catch (e) {
        setMessage(e instanceof Error ? e.message : '操作失败');
        if (e instanceof AccountError && e.status >= 400 && e.status < 500 && e.status !== 429)
            pending.current = null;
        if (e instanceof AccountError && e.status === 401) {
            setSession(null);
            setAuth(true);
        }
        if (e instanceof AccountError && e.code === 'ROOM_STALE' && latest.current) {
            try {
                accept(await roomView(latest.current.code));
            }
            catch { /* show original error */ }
        }
    }
    finally {
        setBusy(false);
    } return false; };
    const command = async (kind: RoomCommand['kind'], extra: Partial<RoomCommand> = {}) => {
        const v = latest.current;
        if (!v || !session)
            return;
        const cmd: RoomCommand = { commandId: freshID(), expectedVersion: v.version, matchId: v.matchId, kind, ...extra };
        pending.current = cmd;
        await send(cmd);
    };
    const send = async (cmd: RoomCommand) => { if (!latest.current || !session)
        return; const ack = await roomCommand(latest.current.code, cmd, session.csrfToken); pending.current = null; accept(ack.view); if (cmd.kind === 'leave') {
        generation.current++;
        setView(null);
        hadConnection.current=false;skipEvents.current=false;animationStart.current={code:'',seq:0};latest.current = null;
        setResume('');
        history.replaceState(null, '', '?view=online');
        setConnected(false);
        setMessage('已离开；对局中的座位保留60秒，超时视为退出。');
    } };
    const join = (code:string,password:string) => run(async () => {
        if(!session){setAuth(true);throw new Error('请先登录');}
        if(!/^[1-9][0-9]{5}$/.test(code))throw new Error('请输入6位房间号');
        try { await open(code); return; } catch(e){ if(!(e instanceof AccountError)||e.status!==404)throw e; }
        const p=await roomPreview(code);
        const ack=await roomCommand(code,{commandId:freshID(),expectedVersion:p.version,matchId:p.matchId,kind:'join'},session.csrfToken,password);
        accept(ack.view);setResume(code);history.replaceState(null,'',`?room=${code}`);
    });
    const me = view?.members.find(p => p.seat === view.self), prompt = view?.prompt;
    const myResponse = !!prompt && prompt.responder === view?.self, myTurn = !!view && view.turn === view.self && !prompt && view.status === 'playing';
    const seconds = (deadline: number) => Math.max(0, Math.ceil((deadline - Math.max(now,Date.now()) - clockOffset.current) / 1000));
    const canAct = connected && !busy && !!me?.alive && view?.status === 'playing';
    const chosen = view?.hand.find(c => c.id === selected), needsTarget = chosen && (chosen.kind === 'sha' || chosen.kind === 'juedou');
    const hasSeat=!!view&&view.self>=0&&view.status!=='closed';
    const header = <header className="hall-header"><div className="hall-brand"><strong>名人杀</strong><span>联网牌局</span></div><div className="hall-tools online-header-tools">
      {session?<button className="online-account-name" aria-label={`账号：${session.user.nickname}`} title={session.user.nickname} onClick={()=>setAuth(true)}><span>{session.user.nickname}</span></button>:<button onClick={()=>setAuth(true)}>登录 / 注册</button>}
      {hasSeat&&<span className={`online-connection ${connected?'is-connected':'is-reconnecting'}`} role="status"><i aria-hidden/>{!session?'登录后重连':connected?'已连接':'正在重连'}</span>}
      <button className="online-back" onClick={onBack}>返回大厅</button>
    </div></header>;
    const notice = <>{message && <p className="online-message" role="alert">{message}{pending.current && <button disabled={busy} onClick={() => void run(() => send(pending.current!))}>重试原操作</button>}</p>}</>;
    function seat(p: RoomMember) { if (!view)
        return null; const ch = view.characters.find(c => c.id === p.charId),awakened=p.skills?.flags?.awakened,form=p.skills?.mission==='success'?ch?.forms?.success:p.skills?.mission==='fail'?ch?.forms?.fail:undefined,portrait=awakened?ch?.awakenedPortrait||ch?.portrait:form?.portrait||ch?.portrait,name=awakened?ch?.awakenedName||'江青':form?.name||ch?.name; return <div className={`seat-slot slot-${POS[(p.seat - view.self + 5) % 5]}`} data-online-seat={p.seat} key={p.seat}><button className={`seat online-seat ${view.turn === p.seat ? 'is-turn' : ''} ${(view.engine==='identity5-skills-v2'?targets.includes(p.seat):target===p.seat) ? 'is-target' : ''} ${!p.alive ? 'is-dead' : ''}`} aria-label={`选择目标 ${p.nickname}`} disabled={!canAct || (view.engine!=='identity5-skills-v2'&&!needsTarget) || p.seat === view.self || !p.alive} onClick={() => {setTarget(p.seat);setTargets([p.seat]);}}><span className="portrait"><img src={portrait} alt={name ?? p.charId} style={{ objectPosition: ch?.focus }} draggable={false}/></span><span className="seat-name">{name}</span><HealthRail hp={p.hp} maxHp={p.maxHp}/><span className="hand-chip"><b>{p.handCount}</b></span></button><div className="online-player-label"><div className="online-equip-list">{Object.values(p.equips??{}).map(c=><span key={c.id} title={CARD_DEFS[c.kind].text}>{CARD_DEFS[c.kind].name}{c.virtual?"·虚":""}</span>)}{!!p.skills?.jianCount&&<span>奸 {p.skills.jianCount}</span>}</div><strong>{p.nickname}{p.seat === view.self ? '（你）' : ''}</strong><span>{p.role ? ROLES[p.role] : '身份隐藏'} · {p.alive ? '在场' : '阵亡'}</span>{!p.online && <span>离线 · 等待 {seconds(p.reconnectUntil)} 秒</span>}</div></div>; }
    return <main data-room-version={view?.version} data-event-seq={view?.eventSeq} className={`screen online-screen ${view?.status === 'playing' || view?.status === 'finished' ? 'online-playing' : ''}`}>
 {header}
 {(!view || view.status === 'closed' || view.self < 0) ? <OnlineHall signedIn={!!session} loaded={loaded} busy={busy} initialCode={initialCode} resume={resume} notice={notice} onLogin={()=>setAuth(true)} onJoin={join} onResume={()=>void run(()=>open(resume))} onCreate={options=>run(async()=>{
   if(!session){setAuth(true);throw new Error('请先登录');}
   const v=await createRoom(session.csrfToken,createID.current,options);createID.current=freshID();accept(v);setResume(v.code);history.replaceState(null,'',`?room=${v.code}`);
 })}/> : view.status === 'waiting' ? (view.preparation==='choosing'?<OnlineCharacterSelection view={view} connected={connected} busy={busy} notice={notice} seconds={seconds} onCommand={(kind,extra)=>void run(()=>command(kind,extra))} onInvite={()=>void run(async()=>{await copyText(`${location.origin}/?room=${view.code}`);setMessage('邀请链接已复制；密码请另行告知好友。');})}/>:<OnlineLobby view={view} connected={connected} busy={busy} notice={notice} seconds={seconds} onCommand={(kind,extra)=>void run(()=>command(kind,extra))} onInvite={()=>void run(async()=>{await copyText(`${location.origin}/?room=${view.code}`);setMessage('邀请链接已复制；密码请另行告知好友。');})}/>) : <> <TableScene frameloop="demand" table={view.table??[]} animateAfter={animationStart.current.seq} seats={Object.fromEntries(view.members.map(p => [p.seat, POS[(p.seat - view.self + 5) % 5]]))} deckCount={view.deckCount} discardCount={view.discardCount} discard={[]} reduced={reduced} flyMs={520} names={view.members.map(p => p.nickname)} discardFx={null} lastDraw={null} turnSeat={POS[(view.turn - view.self + 5) % 5]}/>
 <div className="stage">{view.members.map(seat)}<section className="online-table-info" aria-label="回合倒计时"><p>房间 {view.code} · 第 {view.round} 轮</p><p>{view.decision ? view.members.find(p=>p.seat===view.decision!.responder)?.nickname+' · 技能 / 响应' : prompt ? view.members.find(p=>p.seat===prompt.responder)?.nickname+' · 响应' : view.members.find(p=>p.seat===view.turn)?.nickname+' · 出牌'}</p><strong className="online-countdown">{view.status==='finished'?'已结束':seconds(view.decision?.deadline??prompt?.deadline??view.deadline)+' 秒'}</strong><small>{view.engine==='identity5-skills-v2'?'人物技能牌局':'基础规则牌局'} · 弃牌 {view.discardCount}</small>{notice}{!connected&&<p role="status">正在重连，恢复后可操作</p>}{view.status==='finished'&&<h2>对局结束 · {ROLES[view.result]}</h2>}<button className="btn btn-ghost" disabled={busy} onClick={()=>void run(()=>command('leave'))}>离开房间</button></section>
 <aside className="online-log" aria-label="牌局记录">{view.log.slice(-5).map((line, i) => <p key={i}>{line.replace(/sha|shan|tao|wuzhong|juedou/g, k => CARD_DEFS[k as keyof typeof CARD_DEFS].name)}</p>)}</aside>
 <>{view.engine==='identity5-skills-v2'?<OnlineControls key={view.matchId} view={view} connected={connected} busy={busy} reduced={reduced} targets={targets} onTargets={setTargets} onCommand={(kind,extra)=>void run(()=>command(kind,extra))}/>:<div className="dock"><div className="actions"><p className="hint">{myResponse ? '选择响应牌，或放弃' : myTurn ? (selected ? `已选 ${chosen ? CARD_DEFS[chosen.kind].name : ''}${needsTarget ? '，点击一名角色选择目标' : ''}` : '选择一张手牌') : view.status === 'finished' ? '本局已结束' : '等待其他玩家'}</p><div className="online-buttons">{myResponse ? <><button className="btn btn-primary" disabled={!canAct || !selected} onClick={() => void run(() => command('respond', { cardId: selected, promptId: prompt!.id }))}>响应</button><button className="btn btn-secondary" disabled={!canAct} onClick={() => void run(() => command('pass', { promptId: prompt!.id }))}>放弃响应</button></> : <><button className="btn btn-primary" disabled={!canAct || !myTurn || view.discarding || !selected || !!needsTarget && target === null} onClick={() => void run(() => command('play', { cardId: selected, ...(target === null ? {} : { target }) }))}>出牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn || !selected || view.hand.length <= (me?.hp ?? 0)} onClick={() => void run(() => command('discard', { cardId: selected }))}>弃置选中牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn} onClick={() => void run(() => command('end'))}>结束回合</button></>}</div></div><Hand cards={view.hand} appearances={view.cardFaces} selectedIds={selected?[selected]:[]} mode={view.discarding?'discard':'play'} usable={()=>({ok:true})} interactive={!!canAct&&(myResponse||myTurn)} reduced={reduced} onSelect={id=>{setSelected(selected===id?'':id);setTarget(null);}}/></div>}</><OnlineEffects key={view.matchId} view={view} reduced={reduced} initialSeq={animationStart.current.seq}/></div>
 </>}
 {auth && <AccountDialog session={session} onSession={s => { if(!s||s.user.id!==session?.user.id){generation.current++;latest.current=null;setView(null);setConnected(false);setTargets([]);pending.current=null;animationStart.current={code:'',seq:0};history.replaceState(null,'','?view=online');} setSession(s); if (s)
        void currentRoom().then(r => setResume(r.code)); }} onDismiss={() => setAuth(false)}/>} </main>;
}
