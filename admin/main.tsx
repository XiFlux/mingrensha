import '@fontsource/noto-serif-sc/600.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/500.css';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, type FormEvent } from 'react';
import '../src/styles/tokens.css';
import './style.css';
import type { User, Session, UserListing as Listing } from '../contracts/account';

type Catalog = { id: string; cards: { id: string; name: string; type: string; text: string }[]; characters: { id: string; name: string }[] };
const roleNames = { player: '玩家', content_admin: '内容管理员', system_admin: '系统管理员' };

async function api<T>(path: string, method = 'GET', body?: unknown, csrf?: string): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { method, credentials: 'same-origin', headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message ?? `请求失败（${response.status}）`), { status: response.status });
  return data as T;
}

function Admin() {
  const [session, setSession] = useState<Session | null>(null), [loading, setLoading] = useState(true);
  const [register, setRegister] = useState(false), [username, setUsername] = useState(''), [nickname, setNickname] = useState(''), [password, setPassword] = useState('');
  const [notice, setNotice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'players' | 'catalog'>('players'), [listing, setListing] = useState<Listing | null>(null), [catalog, setCatalog] = useState<Catalog | null>(null);
  const [search, setSearch] = useState(''), [appliedSearch, setAppliedSearch] = useState(''), [offset, setOffset] = useState(0), [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<User | null>(null), [editNickname, setEditNickname] = useState(''), [editRole, setEditRole] = useState<User['role']>('player'), [editStatus, setEditStatus] = useState<User['status']>('active'), [reason, setReason] = useState('');

  useEffect(() => { let active = true; api<Session>('/me').then(value => { if (active) setSession(value); }).catch(e => { if (active && e.status !== 401) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  useEffect(() => {
    if (!session) return;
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
      if (register) { await api('/auth/register', 'POST', { username, nickname, password }); setNotice('注册成功，请登录。'); setRegister(false); }
      else { setSession(await api<Session>('/auth/login', 'POST', { username, password })); setPassword(''); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const logout = async () => { if (!session) return; setBusy(true); setError(''); try { await api('/auth/logout', 'POST', {}, session.csrfToken); setSession(null); setListing(null); setEditing(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const edit = (user: User) => { setEditing(user); setEditNickname(user.nickname); setEditRole(user.role); setEditStatus(user.status); setReason(''); setError(''); setNotice(''); };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!editing || !session) return; setBusy(true); setError('');
    const patch = { ...(editNickname !== editing.nickname ? { nickname: editNickname } : {}), ...(editRole !== editing.role ? { role: editRole } : {}), ...(editStatus !== editing.status ? { status: editStatus } : {}), reason };
    try { await api(`/admin/users/${editing.id}`, 'PATCH', patch, session.csrfToken); setNotice('玩家资料已更新。'); setEditing(null); setRefresh(x => x + 1); if (editing.id === session.user.id) setSession(await api<Session>('/me')); }
    catch (e) { setError((e as Error).message); if ((e as { status?: number }).status === 401) setSession(null); } finally { setBusy(false); }
  };

  return <main className="admin-shell">
    <header className="admin-head"><div><span className="admin-eyebrow">名人杀 · 海上暗局</span><h1>海上管理室</h1></div><div className="admin-head-actions"><a href="/">返回牌局</a>{session && <><span>{session.user.nickname} · {roleNames[session.user.role]}</span><button disabled={busy} onClick={logout}>退出登录</button></>}</div></header>
    {error && <p className="admin-message is-error" role="alert">{error}</p>}{notice && <p className="admin-message" role="status">{notice}</p>}
    {loading ? <p role="status">正在打开管理室…</p> : !session ? <section className="admin-paper admin-login"><h2>{register ? '登记入局' : '登录管理室'}</h2><p>以你的账号登录，按账号权限进入相应功能。</p><form onSubmit={login}>
      <label>用户名<input required autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} value={username} onChange={e => setUsername(e.target.value)} /></label>
      {register && <label>昵称<input required maxLength={32} value={nickname} onChange={e => setNickname(e.target.value)} /></label>}
      <label>密码<input required type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : undefined} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <p className="admin-muted">用户名为3至32位字母、数字或下划线；注册密码至少10字节。</p><button className="admin-primary" disabled={busy}>{busy ? '处理中…' : register ? '注册账号' : '登录'}</button>
    </form><button className="admin-link" disabled={busy} onClick={() => { setRegister(!register); setError(''); setNotice(''); }}>{register ? '已有账号，返回登录' : '注册玩家账号'}</button></section> : <>
      <nav className="admin-tabs" aria-label="管理功能">{session.user.role === 'system_admin' && <button aria-current={tab === 'players' ? 'page' : undefined} onClick={() => setTab('players')}>玩家管理</button>}<button aria-current={tab === 'catalog' ? 'page' : undefined} onClick={() => setTab('catalog')}>卡牌目录</button></nav>
      {tab === 'players' && session.user.role === 'system_admin' ? <section className="admin-paper"><div className="admin-section-head"><h2>注册玩家</h2><span>共 {listing?.total ?? '…'} 人</span></div><form className="admin-search" onSubmit={e => { e.preventDefault(); setAppliedSearch(search); setOffset(0); }}><label>搜索玩家<input placeholder="用户名或昵称" maxLength={128} value={search} onChange={e => setSearch(e.target.value)} /></label><button>搜索</button></form>
        <div className="admin-table-wrap"><table><thead><tr><th>玩家</th><th>权限</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>{listing?.items.map(user => <tr key={user.id}><td><strong>{user.nickname}</strong><small>{user.username}</small></td><td>{roleNames[user.role]}</td><td>{user.status === 'active' ? '正常' : '已封禁'}</td><td>{new Date(user.createdAt).toLocaleString('zh-CN')}</td><td><button onClick={() => edit(user)}>编辑</button></td></tr>)}</tbody></table></div>
        {listing && listing.items.length === 0 && <p>没有找到玩家。</p>}<div className="admin-pagination"><button disabled={offset === 0} onClick={() => setOffset(x => Math.max(0, x - 25))}>上一页</button><button disabled={!listing || offset + 25 >= listing.total} onClick={() => setOffset(x => x + 25)}>下一页</button></div>
      </section> : <section className="admin-paper"><div className="admin-section-head"><h2>当前卡牌目录</h2><span>{catalog?.cards.length ?? '…'} 类卡牌 · {catalog?.characters.length ?? '…'} 位名人</span></div><p className="admin-muted">已发布目录 · {catalog?.id ?? '正在加载'}</p><div className="admin-card-list">{catalog?.cards.map(card => <article key={card.id}><span>{card.type}</span><h3>{card.name}</h3><p>{card.text}</p></article>)}</div></section>}
      {editing && <section className="admin-paper admin-editor" aria-label="编辑玩家"><h2>编辑玩家 · {editing.username}</h2><form onSubmit={save}><label>昵称<input required maxLength={32} value={editNickname} onChange={e => setEditNickname(e.target.value)} /></label><label>权限<select aria-label="权限" value={editRole} onChange={e => setEditRole(e.target.value as User['role'])}>{Object.entries(roleNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label><label>账号状态<select aria-label="账号状态" value={editStatus} onChange={e => setEditStatus(e.target.value as User['status'])}><option value="active">正常</option><option value="banned">封禁</option></select></label><label>操作原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="admin-pagination"><button type="button" disabled={busy} onClick={() => setEditing(null)}>取消</button><button className="admin-primary" disabled={busy}>保存变更</button></div></form></section>}
    </>}
  </main>;
}

createRoot(document.getElementById('admin-root')!).render(<Admin />);
