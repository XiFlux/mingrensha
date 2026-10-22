import {FullscreenButton} from './GameDisplay';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '../../contracts/account';
import type { FriendAction, FriendKind, Listing, PlayerCard, PlayerMatch, Relationship } from '../../contracts/social';
import { AccountError, readSession } from '../net/account';
import { changeFriend, copyText, playerInviteURL, readFriends, readPlayer, searchPlayers } from '../net/social';
import { AccountDialog } from './AccountEntry';
import '../styles/player.css';

type Props = { view: 'profile' | 'friends'; uid?: string; onBack: () => void; onProfile: (uid?: string) => void; onFriends: () => void };
const message = (error: unknown) => error instanceof Error ? error.message : '操作失败，请稍后重试。';

export function PlayerScreen({ view, uid, onBack, onProfile, onFriends }: Props) {
  const [session, setSession] = useState<Session | null>(null), [loading, setLoading] = useState(true);
  const [account, setAccount] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [player, setPlayer] = useState<PlayerCard | null>(null), [relationship, setRelationship] = useState<Relationship>('none');
  const [revision, setRevision] = useState(0), [busy, setBusy] = useState(false);
  const sessionRevision = useRef(0);
  const updateSession = useCallback((value: Session | null) => { sessionRevision.current++; setSession(value); }, []);
  useEffect(() => {
    let live = true;
    const refresh = async () => { const request = ++sessionRevision.current; try { const value = await readSession(); if (live && request === sessionRevision.current) { setSession(value); setError(''); } } catch (e) { if (live && request === sessionRevision.current) setError(message(e)); } finally { if (live) setLoading(false); } };
    void refresh(); window.addEventListener('focus', refresh);
    return () => { live = false; window.removeEventListener('focus', refresh); };
  }, []);
  const targetUID = uid || session?.user.uid;
  useEffect(() => { setNotice(''); setError(''); }, [view, targetUID]);
  useEffect(() => {
    let live = true; setPlayer(null); setRelationship('none');
    if (view !== 'profile' || !targetUID) return;
    const load = async () => {
      try {
        const result = await readPlayer(targetUID); if (live) setPlayer(result.player);
        if (session) {
          const matches = await searchPlayers('uid', targetUID);
          if (live) setRelationship(matches.items[0]?.relationship || 'none');
        }
      } catch (e) { if (live) { setError(message(e)); if (e instanceof AccountError && e.status === 401) updateSession(null); } }
    }; void load(); return () => { live = false; };
  }, [view, targetUID, session?.user.uid, revision, updateSession]);

  const perform = async (target: string, action: FriendAction) => {
    if (!session) { setAccount(true); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await changeFriend(target, action, session.csrfToken);
      setRevision(v => v + 1);
      setNotice({ request: '好友申请已发送，等待对方同意。', accept: '已成为好友。', reject: '已拒绝好友申请。', cancel: '已撤回好友申请。', remove: '已解除好友关系。' }[action]);
    } catch (e) {
      setError(message(e)); setRevision(v => v + 1);
      if (e instanceof AccountError && e.status === 401) { updateSession(null); setAccount(true); }
    } finally { setBusy(false); }
  };
  const copy = async (value: string, success: string) => { try { await copyText(value); setNotice(success); } catch (e) { setError(message(e)); } };
  const share = async () => {
    if (!player) return;
    const url = playerInviteURL(player.uid), text = `来名人杀和「${player.nickname}」交个朋友，UID：${player.uid}。`;
    try {
      if (navigator.share) { await navigator.share({ title: `${player.nickname}的名人杀名片`, text, url }); setNotice('名片已分享。'); }
      else await copy(url, '名片链接已复制，发送给朋友即可邀请。');
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) await copy(url, '名片链接已复制，发送给朋友即可邀请。'); }
  };
  return <main className="screen player-screen">
    <header className="hall-header"><div className="hall-brand"><strong>名人杀</strong><span>海上暗局</span></div><div className="hall-tools"><FullscreenButton/><button onClick={onBack}>返回大厅</button><button className="hall-account-entry" aria-haspopup="dialog" onClick={() => setAccount(true)}><span>{session ? session.user.nickname : '登录 / 注册'}</span></button></div></header>
    <div className="player-content">
      <div className="player-title"><div><span className="hall-label">海上来客 · 以牌会友</span><h1>{view === 'friends' ? '我的好友' : '玩家主页'}</h1></div><nav aria-label="玩家导航"><button className={view === 'profile' && !uid ? 'is-active' : ''} onClick={() => onProfile()}>我的主页</button><button className={view === 'friends' ? 'is-active' : ''} onClick={onFriends}>好友</button></nav></div>
      {error && <p className="hall-account-message is-error" role="alert">{error}</p>}
      {notice && <p className="hall-account-message" role="status">{notice}</p>}
      {loading ? <p className="player-note" role="status">正在读取玩家资料…</p> : view === 'friends' ? session ? <FriendsPanel session={session} revision={revision} busy={busy} onAction={perform} onProfile={onProfile} onRefresh={() => setRevision(v => v + 1)} /> : <GuestPrompt onLogin={() => setAccount(true)} /> : player ? <>
        <article className="player-card" aria-label="玩家名片"><div className="player-card-top"><span>名 人 杀</span><span>玩家名片</span></div><div className="player-card-body"><span className="player-seal" aria-hidden>{Array.from(player.nickname)[0]}</span><div><p className="player-card-kicker">幸会，牌桌见</p><h2>{player.nickname}</h2><div className="player-uid"><span>UID <strong>{player.uid}</strong></span><button onClick={() => void copy(player.uid, 'UID 已复制。')}>复制 UID</button></div></div></div><p className="player-card-footer">海上暗局 · 一席相逢</p></article>
        <div className="player-card-actions"><button className="btn btn-primary" onClick={() => void share()}>分享名片</button><button className="btn btn-secondary" onClick={() => void copy(playerInviteURL(player.uid), '名片链接已复制，发送给朋友即可邀请。')}>复制邀请链接</button>{relationship !== 'self' && <FriendButtons relationship={relationship} busy={busy} onAction={action => void perform(player.uid, action)} />}</div>
        <p className="player-note">分享名片链接，朋友打开后可以查看主页并申请添加好友。{!session && '登录后即可发送好友申请。'}</p>
      </> : !targetUID ? <GuestPrompt onLogin={() => setAccount(true)} /> : !error && <p className="player-note" role="status">正在读取名片…</p>}
    </div>
    {account && <AccountDialog session={session} onSession={updateSession} onDismiss={() => setAccount(false)} onProfile={() => onProfile()} />}
  </main>;
}

function GuestPrompt({ onLogin }: { onLogin: () => void }) {
  return <section className="player-empty"><h2>入席，认识新朋友</h2><p>登录后查看自己的 UID、分享名片，或按昵称和 UID 添加好友。</p><button className="btn btn-primary" onClick={onLogin}>登录 / 注册</button></section>;
}
function FriendButtons({ relationship, busy, onAction }: { relationship: Relationship; busy: boolean; onAction: (action: FriendAction) => void }) {
  if (relationship === 'self') return <span className="player-note">这是你自己</span>;
  if (relationship === 'incoming') return <><button className="btn btn-primary" disabled={busy} onClick={() => onAction('accept')}>同意申请</button><button className="btn btn-ghost" disabled={busy} onClick={() => onAction('reject')}>拒绝</button></>;
  if (relationship === 'outgoing') return <><span className="player-note">等待对方同意</span><button className="btn btn-ghost" disabled={busy} onClick={() => onAction('cancel')}>撤回申请</button></>;
  if (relationship === 'friends') return <><span className="player-note">已是好友</span><button className="btn btn-ghost" disabled={busy} onClick={() => onAction('remove')}>解除好友</button></>;
  return <button className="btn btn-secondary" disabled={busy} onClick={() => onAction('request')}>添加好友</button>;
}

function FriendsPanel({ session, revision, busy, onAction, onProfile, onRefresh }: { session: Session; revision: number; busy: boolean; onAction: (uid: string, action: FriendAction) => Promise<void>; onProfile: (uid: string) => void; onRefresh: () => void }) {
  const [kind, setKind] = useState<FriendKind | 'search'>('accepted');
  const [method, setMethod] = useState<'uid' | 'nickname'>('nickname'), [input, setInput] = useState('');
  const [query, setQuery] = useState<{ kind: 'uid' | 'nickname'; text: string } | null>(null);
  const [offset, setOffset] = useState(0), [data, setData] = useState<Listing<PlayerMatch> | null>(null);
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), ticket = useRef(0);
  useEffect(() => {
    const current = ++ticket.current; setData(null); setError(''); setLoading(false);
    if (kind === 'search' && !query) return;
    setLoading(true);
    const load = kind === 'search' && query ? searchPlayers(query.kind, query.text, offset) : readFriends(kind as FriendKind, offset);
    void load.then(value => { if (ticket.current === current) setData(value); }).catch(e => { if (ticket.current === current) setError(message(e)); }).finally(() => { if (ticket.current === current) setLoading(false); });
    return () => { ticket.current++; };
  }, [kind, query, offset, revision, session.user.uid]);
  const search = (event: FormEvent) => { event.preventDefault(); setOffset(0); setQuery({ kind: method, text: input.trim() }); };
  return <section className="friends-panel" aria-label="好友管理">
    <div className="friends-tools"><nav aria-label="好友分类">{(['accepted', 'incoming', 'outgoing', 'search'] as const).map((v, i) => <button key={v} aria-current={kind === v ? 'page' : undefined} onClick={() => { setKind(v); setOffset(0); }}>{['好友列表', '收到的申请', '发出的申请', '添加好友'][i]}</button>)}</nav><button className="player-text-button" onClick={onRefresh}>刷新</button></div>
    {kind === 'search' && <form className="friend-search" onSubmit={search}>
      <label>查找方式<select aria-label="查找方式" value={method} onChange={e => setMethod(e.target.value as 'uid' | 'nickname')}><option value="nickname">昵称</option><option value="uid">UID</option></select></label>
      <label>{method === 'uid' ? '玩家 UID' : '玩家昵称'}<input required maxLength={method === 'uid' ? 8 : 32} pattern={method === 'uid' ? '[1-9][0-9]{7}' : undefined} inputMode={method === 'uid' ? 'numeric' : 'text'} value={input} onChange={e => setInput(e.target.value)} placeholder={method === 'uid' ? '输入8位 UID' : '输入完整昵称'}/></label>
      <button className="btn btn-secondary" type="submit" disabled={loading}>查找玩家</button><p className="player-note">昵称可能重复，请核对 UID；对方同意申请后才会成为好友。</p>
    </form>}
    {error && <p className="hall-account-message is-error" role="alert">{error}</p>}
    {loading && <p className="player-note" role="status">正在读取…</p>}
    {!loading && data && <><p className="player-note">共 {data.total} 位玩家</p><ul className="friend-list">{data.items.map(p => <li key={p.uid}><button className="friend-identity" onClick={() => onProfile(p.uid)}><span className="friend-seal" aria-hidden>{Array.from(p.nickname)[0]}</span><span><strong>{p.nickname}</strong><small>UID {p.uid}</small></span></button><div className="friend-actions"><FriendButtons relationship={p.relationship} busy={busy} onAction={action => void onAction(p.uid, action)}/></div></li>)}</ul>{!data.items.length && <p className="player-empty">{kind === 'search' ? '没有找到玩家，请核对完整昵称或 UID。' : kind === 'incoming' ? '暂时没有收到好友申请。' : kind === 'outgoing' ? '暂时没有发出的好友申请。' : '还没有好友，去添加一位牌友吧。'}</p>}<div className="friend-pagination"><button disabled={offset === 0 || loading} onClick={() => setOffset(v => Math.max(0, v - 20))}>上一页</button><span>第 {Math.floor(offset / 20) + 1} 页</span><button disabled={offset + 20 >= data.total || loading} onClick={() => setOffset(v => v + 20)}>下一页</button></div></>}
  </section>;
}
