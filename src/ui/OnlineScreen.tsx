import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '../../contracts/account';
import type { RoomCommand, RoomMember, RoomView } from '../../contracts/room';
import { AccountDialog } from './AccountEntry';
import { AccountError, readSession } from '../net/account';
import { createRoom, currentRoom, roomCommand, roomPreview, roomView, watchRoom } from '../net/room';
import { copyText } from '../net/social';
import { Hand } from './Hand';
import { HealthRail } from './HealthRail';
import { CARD_DEFS } from '../game/cards';
import { TableScene } from '../scene/TableScene';
import type { SeatPos } from '../game/types';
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
    const [view, setView] = useState<RoomView | null>(null), [code, setCode] = useState(initialCode ?? ''), [connected, setConnected] = useState(false);
    const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [selected, setSelected] = useState(''), [target, setTarget] = useState<number | null>(null);
    const [now, setNow] = useState(Date.now()), [resume, setResume] = useState('');
    const pending = useRef<RoomCommand | null>(null), createID = useRef(freshID()), latest = useRef<RoomView | null>(null), generation = useRef(0), clockOffset = useRef(0);
    const accept = (next: RoomView) => { if (latest.current?.code === next.code && next.version < latest.current.version)
        return; latest.current = next; clockOffset.current = next.serverTime - Date.now(); setView(next); setSelected(id => next.hand.some(c => c.id === id) ? id : ''); };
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
            setConnected(v);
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
    const open = async (value: string) => { const v = await roomView(value); setCode(value); accept(v); history.replaceState(null, '', `?room=${value}`); };
    const run = async (task: () => Promise<void>) => { if (busy)
        return; setBusy(true); setMessage(''); try {
        await task();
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
    } };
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
        latest.current = null;
        setResume('');
        history.replaceState(null, '', '?view=online');
        setConnected(false);
        setMessage('已离开；对局中的座位保留60秒，超时视为退出。');
    } };
    const join = (event: FormEvent) => { event.preventDefault(); void run(async () => { if (!session) {
        setAuth(true);
        return;
    } if (!/^[1-9][0-9]{5}$/.test(code)) {
        throw new Error('请输入6位房间号');
    } try {
        await open(code);
        return;
    }
    catch (e) {
        if (!(e instanceof AccountError) || e.status !== 404)
            throw e;
    } const p = await roomPreview(code); const ack = await roomCommand(code, { commandId: freshID(), expectedVersion: p.version, matchId: '', kind: 'join' }, session.csrfToken); accept(ack.view); history.replaceState(null, '', `?room=${code}`); }); };
    const me = view?.members.find(p => p.seat === view.self), prompt = view?.prompt;
    const myResponse = !!prompt && prompt.responder === view?.self, myTurn = !!view && view.turn === view.self && !prompt && view.status === 'playing';
    const seconds = (deadline: number) => Math.max(0, Math.ceil((deadline - now - clockOffset.current) / 1000));
    const canAct = connected && !busy && !!me?.alive && view?.status === 'playing';
    const chosen = view?.hand.find(c => c.id === selected), needsTarget = chosen && (chosen.kind === 'sha' || chosen.kind === 'juedou');
    const header = <header className="hall-header"><div className="hall-brand"><strong>名人杀</strong><span>联网牌局</span></div><div className="hall-tools"><span role="status">{view ? (connected ? '已连接' : '连接中 · 自动重连') : session?.user.nickname}</span>{!session && <button onClick={() => setAuth(true)}>登录 / 注册</button>}<button onClick={onBack}>返回大厅</button></div></header>;
    const notice = <>{message && <p className="online-message" role="alert">{message}{pending.current && <button disabled={busy} onClick={() => void run(() => send(pending.current!))}>重试原操作</button>}</p>}</>;
    function seat(p: RoomMember) { if (!view)
        return null; const ch = view.characters.find(c => c.id === p.charId); return <div className={`seat-slot slot-${POS[(p.seat - view.self + 5) % 5]}`} key={p.seat}><button className={`seat online-seat ${view.turn === p.seat ? 'is-turn' : ''} ${target === p.seat ? 'is-target' : ''} ${!p.alive ? 'is-dead' : ''}`} aria-label={`选择目标 ${p.nickname}`} disabled={!canAct || !needsTarget || p.seat === view.self || !p.alive} onClick={() => setTarget(p.seat)}><span className="portrait"><img src={ch?.portrait} alt={ch?.name ?? p.charId} style={{ objectPosition: ch?.focus }} draggable={false}/></span><span className="seat-name">{ch?.name}</span><HealthRail hp={p.hp} maxHp={p.maxHp}/><span className="hand-chip"><b>{p.handCount}</b></span></button><div className="online-player-label"><strong>{p.nickname}{p.seat === view.self ? '（你）' : ''}</strong><span>{p.role ? ROLES[p.role] : '身份隐藏'} · {p.alive ? '在场' : '阵亡'}</span>{!p.online && <span>离线 · 等待 {seconds(p.reconnectUntil)} 秒</span>}</div></div>; }
    return <main className={`screen online-screen ${view?.status === 'playing' || view?.status === 'finished' ? 'online-playing' : ''}`}>
 {header}
 {(!view || view.status === 'closed' || view.self < 0) ? <section className="online-hall hall-modal"><h1>五人身份局</h1><p>邀请四位好友，凭房间号一起入席。</p><p className="online-rules">基础联网规则：杀、闪、桃、无中生有、决斗；身份胜负、距离、濒死救援。此版尚未启用人物技能和装备，其余模式可在大厅练习。</p>{notice}{view?.status === 'closed' && <p>房间已保存并卸载。请创建新房间。</p>}{session ? <><button className="btn btn-primary" disabled={busy} onClick={() => void run(async () => { const v = await createRoom(session.csrfToken, createID.current); createID.current = freshID(); accept(v); setCode(v.code); history.replaceState(null, '', `?room=${v.code}`); })}>创建房间</button>{resume && <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => open(resume))}>返回房间 {resume}</button>}<form onSubmit={join}><label>房间号<input aria-label="房间号" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))}/></label><button className="btn btn-secondary" disabled={busy}>加入房间</button></form></> : <button className="btn btn-primary" disabled={!loaded} onClick={() => setAuth(true)}>登录后入席</button>}</section> : view.status === 'waiting' ? <section className="online-lobby"><div className="online-room-heading"><h1>房间 {view.code}</h1><button className="btn btn-secondary" onClick={() => void run(async () => { await copyText(`${location.origin}/?room=${view.code}`); setMessage('邀请链接已复制'); })}>复制邀请链接</button><button className="btn btn-ghost" disabled={busy} onClick={() => void run(() => command('leave'))}>离开房间</button></div><p>五人全部准备后，由房主开局。断线座位保留60秒。</p><p className="online-rules">基础规则 · 无人物技能 / 装备 · 响应20秒 · 回合90秒 · 杀的距离1 · 弃至体力上限再结束</p>{notice}<div className="online-lobby-seats">{Array.from({ length: 5 }, (_, i) => { const p = view.members.find(m => m.seat === i), ch = view.characters.find(c => c.id === p?.charId); return <article key={i} className="online-lobby-seat">{p ? <><img src={ch?.portrait} alt={ch?.name}/><h2>{p.nickname}{i === view.host ? ' · 房主' : ''}</h2><p>UID {p.uid}</p><p>{p.online ? (p.ready ? '已准备' : '选择角色中') : `等待重连 ${seconds(p.reconnectUntil)}秒`}</p></> : <><h2>虚席以待</h2><p>等待玩家入座</p></>}</article>; })}</div><label>选择角色<select aria-label="选择角色" value={me?.charId ?? ''} disabled={!connected || busy} onChange={e => void run(() => command('choose', { charId: e.target.value }))}>{view.characters.map(ch => <option key={ch.id} value={ch.id} disabled={view.members.some(p => p.seat !== view.self && p.charId === ch.id)}>{ch.name}</option>)}</select></label><div className="online-buttons"><button className="btn btn-primary" disabled={!connected || busy} onClick={() => void run(() => command('ready'))}>{me?.ready ? '取消准备' : '准备'}</button>{view.host === view.self && <button className="btn btn-secondary" disabled={!connected || busy || view.members.length < 5 || view.members.some(p => !p.ready || !p.online)} onClick={() => void run(() => command('start'))}>开始牌局</button>}</div></section> : <>
 <TableScene frameloop="demand" table={[]} seats={Object.fromEntries(view.members.map(p => [p.seat, POS[(p.seat - view.self + 5) % 5]]))} deckCount={view.deckCount} discardCount={view.discardCount} discard={[]} reduced={reduced} flyMs={0} names={view.members.map(p => p.nickname)} discardFx={null} lastDraw={null} turnSeat={POS[(view.turn - view.self + 5) % 5]}/>
 <div className="stage">{view.members.map(seat)}<section className="online-table-info"><p>房间 {view.code} · 第 {view.round} 轮 · 基础规则</p><p>{prompt ? `${view.members.find(p => p.seat === prompt.responder)?.nickname} ${prompt.kind === 'rescue' ? '救援濒死角色' : prompt.kind === 'attack' ? '响应【闪】' : '响应【杀】'} · ${seconds(prompt.deadline)}秒` : `${view.members.find(p => p.seat === view.turn)?.nickname} 出牌 · ${seconds(view.deadline)}秒`}</p><small>弃牌 {view.discardCount} · 人物技能 / 装备尚未开放</small>{notice}{!connected && <p role="status">连接中断，正在重连；恢复后才可操作。</p>}{view.status === 'finished' && <h2>对局结束 · {ROLES[view.result]}{view.result === 'commander' ? '阵营' : view.result === 'draw' ? '' : '获胜'}</h2>}<button className="btn btn-ghost" disabled={busy} onClick={() => void run(() => command('leave'))}>离开房间</button></section>
 <aside className="online-log" aria-label="牌局记录">{view.log.slice(-5).map((line, i) => <p key={i}>{line.replace(/sha|shan|tao|wuzhong|juedou/g, k => CARD_DEFS[k as keyof typeof CARD_DEFS].name)}</p>)}</aside>
 <div className="dock"><div className="actions"><p className="hint">{myResponse ? '选择响应牌，或放弃' : myTurn ? (selected ? `已选 ${chosen ? CARD_DEFS[chosen.kind].name : ''}${needsTarget ? '，点击一名角色选择目标' : ''}` : '选择一张手牌') : view.status === 'finished' ? '本局已结束' : '等待其他玩家'}</p><div className="online-buttons">{myResponse ? <><button className="btn btn-primary" disabled={!canAct || !selected} onClick={() => void run(() => command('respond', { cardId: selected, promptId: prompt!.id }))}>响应</button><button className="btn btn-secondary" disabled={!canAct} onClick={() => void run(() => command('pass', { promptId: prompt!.id }))}>放弃响应</button></> : <><button className="btn btn-primary" disabled={!canAct || !myTurn || view.discarding || !selected || !!needsTarget && target === null} onClick={() => void run(() => command('play', { cardId: selected, ...(target === null ? {} : { target }) }))}>出牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn || !selected || view.hand.length <= (me?.hp ?? 0)} onClick={() => void run(() => command('discard', { cardId: selected }))}>弃置选中牌</button><button className="btn btn-secondary" disabled={!canAct || !myTurn} onClick={() => void run(() => command('end'))}>结束回合</button></>}</div></div><Hand cards={view.hand} appearances={view.cardFaces} selectedIds={selected?[selected]:[]} mode={view.discarding?'discard':'play'} usable={()=>({ok:true})} interactive={!!canAct&&(myResponse||myTurn)} reduced={reduced} onSelect={id=>{setSelected(selected===id?'':id);setTarget(null);}}/></div></div>
 </>}
 {auth && <AccountDialog session={session} onSession={s => { setSession(s); if (s)
        void currentRoom().then(r => setResume(r.code)); }} onDismiss={() => setAuth(false)}/>} </main>;
}
