import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AccountError, initializeAdministrator, readSetup } from '../net/account';
import '../styles/initial-setup.css';

export function InitialSetup() {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    let active = true;
    const check = () => { readSetup().then(value => { if (active) setRequired(value.required); }).catch(() => { /* An offline API does not disable the local game. */ }); };
    check(); window.addEventListener('focus', check);
    return () => { active = false; window.removeEventListener('focus', check); };
  }, []);
  return required ? createPortal(<SetupDialog onComplete={() => setRequired(false)} />, document.body) : null;
}

function SetupDialog({ onComplete }: { onComplete: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useId();
  const [token, setToken] = useState(''), [username, setUsername] = useState(''), [nickname, setNickname] = useState('管理员');
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { const element = dialog.current; element?.showModal(); element?.querySelector('input')?.focus(); return () => { element?.close(); }; }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return; setError('');
    const length = new TextEncoder().encode(password).length;
    if (length < 10 || length > 128) { setError('管理员密码需为10至128字节。'); return; }
    if (password !== confirm) { setError('两次输入的管理员密码不一致。'); return; }
    setBusy(true);
    try { await initializeAdministrator({ setupToken: token.trim(), username: username.trim(), nickname: nickname.trim(), password }); setPassword(''); setConfirm(''); setToken(''); onComplete(); }
    catch (e) { if (e instanceof AccountError && e.code === 'SETUP_COMPLETE') onComplete(); else setError(e instanceof Error ? e.message : '初始化失败，请稍后重试。'); }
    finally { setBusy(false); }
  };
  return <dialog ref={dialog} className="site-setup-dialog" aria-modal="true" aria-labelledby={`${id}-title`} onCancel={event => event.preventDefault()} onKeyDown={event => {
    if (event.key !== 'Tab') return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)'));
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }}>
    <header><span>名人杀 · 首次部署</span><h2 id={`${id}-title`}>创建管理员账号</h2></header>
    <p>首次使用请创建唯一的管理员账号。完成后，所有人再访问都会直接进入游戏页面。</p>
    {error && <p className="site-setup-error" role="alert">{error}</p>}
    <form onSubmit={submit} aria-busy={busy}><fieldset disabled={busy}>
      <label htmlFor={`${id}-token`}>初始化密钥<input id={`${id}-token`} required type="password" autoComplete="off" maxLength={128} value={token} onChange={e => setToken(e.target.value)} /></label>
      <small>请向服务器运维取得首次部署密钥；密钥仅用于本次初始化。</small>
      <label htmlFor={`${id}-username`}>管理员用户名<input id={`${id}-username`} required autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" minLength={3} maxLength={32} autoCapitalize="none" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label htmlFor={`${id}-nickname`}>管理员昵称<input id={`${id}-nickname`} required maxLength={32} autoComplete="nickname" value={nickname} onChange={e => setNickname(e.target.value)} /></label>
      <label htmlFor={`${id}-password`}>管理员密码<input id={`${id}-password`} required type="password" autoComplete="new-password" maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <label htmlFor={`${id}-confirm`}>确认管理员密码<input id={`${id}-confirm`} required type="password" autoComplete="new-password" maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
      <small>用户名为3至32位字母、数字或下划线；账号创建后不能删除或替换，密码可在后台修改。</small>
      <button type="submit">{busy ? '正在初始化…' : '创建管理员并进入游戏'}</button>
    </fieldset></form>
    <button className="site-setup-check" disabled={busy} type="button" onClick={async () => {
      setBusy(true); setError(''); try { if (!(await readSetup()).required) onComplete(); else setError('尚未完成管理员初始化。'); } catch { setError('暂时无法检查初始化状态，请稍后重试。'); } finally { setBusy(false); }
    }}>已在其他窗口完成？检查状态</button>
  </dialog>;
}
