import '@fontsource/noto-serif-sc/600.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/500.css';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type FormEvent } from 'react';
import '../src/styles/tokens.css';
import './style.css';
import type { User, Session, UserListing as Listing } from '../contracts/account';
import { api } from './api';
import { canLeaveEditor } from './leaveEditor';
import { CatalogManager } from './CatalogManager';
import { AccountSettings } from './AccountSettings';
import { InitialSetup } from '../src/ui/InitialSetup';

import type { CatalogDocument } from '../contracts/content';
import standard from '../content/base/standard.json';
type Catalog = Pick<CatalogDocument,'id'|'baseRules'|'salonCharacters'>;
const roleNames = { player: '玩家', system_admin: '唯一管理员' };

function Admin() {
  const [session, setSession] = useState<Session | null>(null), [loading, setLoading] = useState(true);
  const [username, setUsername] = useState(''), [password, setPassword] = useState('');
  const [notice, setNotice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'players' | 'catalog' | 'content' | 'account'>('players'), [listing, setListing] = useState<Listing | null>(null), [catalog, setCatalog] = useState<Catalog | null>(null);
  const [search, setSearch] = useState(''), [appliedSearch, setAppliedSearch] = useState(''), [offset, setOffset] = useState(0), [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<User | null>(null), [editNickname, setEditNickname] = useState(''), [editStatus, setEditStatus] = useState<User['status']>('active'), [reason, setReason] = useState('');

  useEffect(() => { let active = true; api<Session>('/me').then(value => { if (active) { if(value.user.role==='system_admin') setSession(value); else setError('请使用管理员账号登录后台，普通玩家请返回游戏页面。'); } }).catch(e => { if (active && e.status !== 401) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  useEffect(() => {
    if (!session || tab === 'content' || tab === 'account') return;
    let active = true; setError('');
    const request = tab === 'players' && session.user.role === 'system_admin'
      ? api<Listing>(`/admin/users?limit=25&offset=${offset}&q=${encodeURIComponent(appliedSearch)}`).then(value => { if (active) setListing(value); })
      : api<Catalog>('/catalog/current').then(value => { if (active) setCatalog(value); });
    request.catch(e => { if (active) { setError(e.message); if (e.status === 401) setSession(null); } });
    return () => { active = false; };
  }, [session, tab, offset, appliedSearch, refresh]);

  const login = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const value=await api<Session>('/auth/login', 'POST', { username, password });
      setPassword('');
      if(value.user.role!=='system_admin') throw new Error('请使用管理员账号登录后台，普通玩家请返回游戏页面。');
      setSession(value);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const logout = async () => { if (!session) return; setBusy(true); setError(''); try { await api('/auth/logout', 'POST', {}, session.csrfToken); setSession(null); setListing(null); setEditing(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const edit = (user: User) => { setEditing(user); setEditNickname(user.nickname); setEditStatus(user.status); setReason(''); setError(''); setNotice(''); };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!editing || !session) return; setBusy(true); setError('');
    const patch = { ...(editNickname !== editing.nickname ? { nickname: editNickname } : {}), ...(editStatus !== editing.status ? { status: editStatus } : {}), reason };
    try { await api(`/admin/users/${editing.id}`, 'PATCH', patch, session.csrfToken); setNotice('玩家资料已更新。'); setEditing(null); setRefresh(x => x + 1); if (editing.id === session.user.id) setSession(await api<Session>('/me')); }
    catch (e) { setError((e as Error).message); if ((e as { status?: number }).status === 401) setSession(null); } finally { setBusy(false); }
  };

  const publishedCards = catalog ? Object.entries(catalog.baseRules?.cards ?? standard.cards) : [];
  return <main className="admin-shell">
    <InitialSetup />
    <header className="admin-head"><div><span className="admin-eyebrow">名人杀 · 海上暗局</span><h1>海上管理室</h1></div><div className="admin-head-actions"><a href="/">返回牌局</a>{session && <><span>{session.user.nickname} · {roleNames[session.user.role]}</span><button disabled={busy} onClick={logout}>退出登录</button></>}</div></header>
    {error && <p className="admin-message is-error" role="alert">{error}</p>}{notice && <p className="admin-message" role="status">{notice}</p>}
    {loading ? <p role="status">正在打开管理室…</p> : !session ? <section className="admin-paper admin-login"><h2>登录管理室</h2><p>仅使用首次部署时创建的管理员账号登录。</p><form onSubmit={login}>
      <label>用户名<input required autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label>密码<input required type="password" autoComplete="current-password" maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="admin-primary" disabled={busy}>{busy ? '处理中…' : '登录'}</button>
    </form><a className="admin-link" href="/">返回游戏，注册玩家账号</a></section> : <>
      <nav className="admin-tabs" aria-label="管理功能"><button aria-current={tab === 'players' ? 'page' : undefined} onClick={() => {if(canLeaveEditor())setTab('players')}}>玩家管理</button><button aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => {if(canLeaveEditor())setTab('catalog')}}>卡牌目录</button><button aria-current={tab === 'content' ? 'page' : undefined} onClick={() => { setEditing(null); setTab('content'); }}>卡牌配置</button><button aria-current={tab === 'account' ? 'page' : undefined} onClick={() => {if(!canLeaveEditor())return;setEditing(null);setError('');setNotice('');setTab('account');}}>账号设置</button></nav>
      {tab === 'account' ? <AccountSettings session={session} onExpired={()=>{setSession(null);setError('登录已失效，请重新登录。');}} onChanged={()=>{setUsername(session.user.username);setSession(null);setNotice('管理员密码已修改，请使用新密码重新登录。');}} /> : tab === 'content' ? <CatalogManager key={session.user.id} session={session} /> : tab === 'players' ? <section className="admin-paper"><div className="admin-section-head"><h2>注册玩家</h2><span>共 {listing?.total ?? '…'} 人</span></div><form className="admin-search" onSubmit={e => { e.preventDefault(); setAppliedSearch(search); setOffset(0); }}><label>搜索玩家<input placeholder="用户名或昵称" maxLength={128} value={search} onChange={e => setSearch(e.target.value)} /></label><button>搜索</button></form>
        <div className="admin-table-wrap"><table><thead><tr><th>玩家</th><th>权限</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>{listing?.items.map(user => <tr key={user.id}><td><strong>{user.nickname}</strong><small>{user.username}</small></td><td>{roleNames[user.role]}</td><td>{user.status === 'active' ? '正常' : '已封禁'}</td><td>{new Date(user.createdAt).toLocaleString('zh-CN')}</td><td><button onClick={() => edit(user)}>编辑</button></td></tr>)}</tbody></table></div>
        {listing && listing.items.length === 0 && <p>没有找到玩家。</p>}<div className="admin-pagination"><button disabled={offset === 0} onClick={() => setOffset(x => Math.max(0, x - 25))}>上一页</button><button disabled={!listing || offset + 25 >= listing.total} onClick={() => setOffset(x => x + 25)}>下一页</button></div>
      </section> : <section className="admin-paper"><div className="admin-section-head"><h2>当前卡牌目录</h2><span>{catalog ? publishedCards.length : '…'} 类游戏牌 · {catalog?.salonCharacters ? catalog.salonCharacters.filter(c=>c.enabled!==false).length + ' 位启用角色' : '内置角色目录'}</span></div><p className="admin-muted">已发布目录 · {catalog?.id ?? '正在加载'}</p><div className="admin-card-list">{publishedCards.map(([id,card]) => <article key={id}><span>{card.type}</span><h3>{card.name}</h3><p>{card.text}</p></article>)}</div></section>}
      {editing && <section className="admin-paper admin-editor" aria-label="编辑玩家"><h2>编辑玩家 · {editing.username}</h2>{editing.role==='system_admin'&&<p className="admin-muted">唯一管理员不能删除、降权或封禁；密码请在「账号设置」修改。</p>}<form onSubmit={save}><label>昵称<input required maxLength={32} value={editNickname} onChange={e => setEditNickname(e.target.value)} /></label><p className="admin-muted">权限：{roleNames[editing.role]}</p><label>账号状态<select aria-label="账号状态" disabled={editing.role==='system_admin'} value={editStatus} onChange={e => setEditStatus(e.target.value as User['status'])}><option value="active">正常</option><option value="banned">封禁</option></select></label><label>操作原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="admin-pagination"><button type="button" disabled={busy} onClick={() => setEditing(null)}>取消</button><button className="admin-primary" disabled={busy}>保存变更</button></div></form></section>}
    </>}
  </main>;
}

createRoot(document.getElementById('admin-root')!).render(<Admin />);
