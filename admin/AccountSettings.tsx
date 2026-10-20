import { useState, type FormEvent } from 'react';
import type { Session } from '../contracts/account';
import { api } from './api';

export function AccountSettings({ session, onChanged, onExpired }: { session: Session; onChanged: () => void; onExpired: () => void }) {
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return; setError('');
    const length = new TextEncoder().encode(next).length;
    if (length<10 || length>128) { setError('新密码需为10至128字节。'); return; }
    if (next !== confirm) { setError('两次输入的新密码不一致。'); return; }
    setBusy(true);
    try { await api('/auth/password', 'POST', { currentPassword: current, newPassword: next }, session.csrfToken); setCurrent(''); setNext(''); setConfirm(''); onChanged(); }
    catch (e) { if ((e as {status?:number}).status===401) onExpired(); else setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section className="admin-paper admin-editor" aria-label="管理员账号设置"><h2>管理员账号</h2><p>这是本站唯一的管理员账号，不能删除、替换、降权或封禁。</p><p className="admin-muted">修改密码后，所有设备的登录会失效，请使用新密码重新登录。</p>
    {error && <p className="content-alert" role="alert">{error}</p>}
    <form onSubmit={submit} aria-busy={busy}>
      <label>管理员用户名<input value={session.user.username} readOnly autoComplete="username" /></label>
      <label>当前密码<input required disabled={busy} type="password" maxLength={128} autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} /></label>
      <label>新密码<input required disabled={busy} type="password" maxLength={128} autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)} /></label>
      <label>确认新密码<input required disabled={busy} type="password" maxLength={128} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} /></label>
      <button type="submit" className="admin-primary" disabled={busy}>{busy?'正在修改…':'修改管理员密码'}</button>
    </form>
  </section>;
}
