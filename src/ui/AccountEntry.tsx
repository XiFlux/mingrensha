import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Session } from '../../contracts/account';
import { AccountError, login, logout, readSession, register } from '../net/account';
import '../styles/account.css';

export function AccountEntry({ onOpen, onProfile }: { onOpen: () => void; onProfile?: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const revision = useRef(0);
  const update = useCallback((value: Session | null) => { revision.current++; setSession(value); }, []);
  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try { const value = await readSession(); if (request === revision.current) setSession(value); }
    catch { /* The local game remains available when the account service is offline. */ }
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { revision.current++; window.removeEventListener('focus', refresh); };
  }, [refresh]);

  return <>
    <button className="hall-account-entry" aria-haspopup="dialog" aria-label={session ? `账号：${session.user.nickname}` : '登录 / 注册'} onClick={() => { onOpen(); setOpen(true); void refresh(); }}>
      <span>{session ? session.user.nickname : '登录 / 注册'}</span>
    </button>
    {open && createPortal(<AccountDialog session={session} onSession={update} onDismiss={() => setOpen(false)} onProfile={onProfile} />, document.body)}
  </>;
}

export function AccountDialog({ session, onSession, onDismiss, onProfile }: { session: Session | null; onSession: (value: Session | null) => void; onDismiss: () => void; onProfile?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useId();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState(''), [nickname, setNickname] = useState('');
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const registering = mode === 'register';
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  useEffect(() => { dialog.current?.querySelector<HTMLInputElement>('input')?.focus(); }, [mode, session]);

  const switchMode = () => { setMode(registering ? 'login' : 'register'); setPassword(''); setConfirm(''); setError(''); setNotice(''); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(''); setNotice('');
    const length = new TextEncoder().encode(password).length;
    if (length > 128 || (registering && length < 10)) { setError('密码需要10至128字节，中文字符通常占3字节。'); return; }
    if (registering && password !== confirm) { setError('两次输入的密码不一致。'); return; }
    setBusy(true);
    try {
      if (registering) {
        await register(username.trim(), nickname.trim(), password);
        setMode('login'); setPassword(''); setConfirm(''); setNotice('注册成功，请登录。');
      } else {
        onSession(await login(username.trim(), password)); setPassword(''); onDismiss();
      }
    } catch (e) { setError(e instanceof Error ? e.message : '操作失败，请稍后重试。'); }
    finally { setBusy(false); }
  };
  const leave = async () => {
    if (!session || busy) return;
    setBusy(true); setError('');
    try { await logout(session.csrfToken); onSession(null); onDismiss(); }
    catch (e) {
      if (e instanceof AccountError && e.status === 401) { onSession(null); setNotice('登录已过期，请重新登录。'); }
      else setError(e instanceof Error ? e.message : '退出失败，请稍后重试。');
    } finally { setBusy(false); }
  };

  return <dialog ref={dialog} className="hall-modal hall-account-dialog" aria-modal="true" aria-labelledby={`${id}-title`} onClose={onDismiss} onKeyDown={event => {
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]')).filter(el => el.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onDismiss();
  }}>
    <header className="hall-account-head"><div><span className="hall-account-eyebrow">名人杀 · 海上暗局</span><h2 id={`${id}-title`}>{session ? '我的账号' : registering ? '注册玩家账号' : '登录牌局'}</h2></div><button type="button" className="hall-account-close" aria-label="关闭账号窗口" onClick={onDismiss}>×</button></header>
    {error && <p className="hall-account-message is-error" role="alert">{error}</p>}
    {notice && <p className="hall-account-message" role="status">{notice}</p>}
    {session ? <>
      <dl className="hall-account-details"><div><dt>昵称</dt><dd>{session.user.nickname}</dd></div><div><dt>UID</dt><dd>{session.user.uid}</dd></div><div><dt>用户名</dt><dd>{session.user.username}</dd></div></dl>
      <div className="hall-account-actions">{onProfile && <button className="btn btn-secondary" type="button" onClick={() => { onDismiss(); onProfile(); }}>玩家主页</button>}{session.user.role === 'system_admin' && <a className="btn btn-secondary" href="/admin/">管理后台</a>}<button className="btn btn-ghost" type="button" disabled={busy} onClick={leave}>{busy ? '正在退出…' : '退出登录'}</button></div>
    </> : <>
      <p className="hall-account-note">{registering ? '登记一个账号，下次凭用户名入席。' : '以你的玩家账号入席。'}</p>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          <label htmlFor={`${id}-username`}>用户名<input id={`${id}-username`} required autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} spellCheck={false} autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} /></label>
          {registering && <label htmlFor={`${id}-nickname`}>昵称<input id={`${id}-nickname`} required maxLength={32} autoComplete="nickname" value={nickname} onChange={e => setNickname(e.target.value)} /></label>}
          <label htmlFor={`${id}-password`}>密码<input id={`${id}-password`} required type="password" autoComplete={registering ? 'new-password' : 'current-password'} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
          {registering && <label htmlFor={`${id}-confirm`}>确认密码<input id={`${id}-confirm`} required type="password" autoComplete="new-password" maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>}
          {registering && <p className="hall-account-hint">用户名为3至32位字母、数字或下划线；密码为10至128字节。</p>}
          <button className="btn btn-primary hall-account-submit" type="submit">{busy ? '处理中…' : registering ? '注册账号' : '登录'}</button>
        </fieldset>
      </form>
      <button type="button" className="hall-account-switch" disabled={busy} onClick={switchMode}>{registering ? '已有账号，返回登录' : '还没有账号？注册'}</button>
    </>}
  </dialog>;
}
