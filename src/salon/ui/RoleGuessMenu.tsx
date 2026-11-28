import { ROLES } from '../game/roles';
import { useEffect, useRef } from 'react';
import type { Role } from '../game/types';
import { RoleBadge } from './RoleBadge';

export function RoleGuessMenu({ name, current, x, y, onChoose, onClose }: { name: string; current?: Role; x: number; y: number; onChoose: (role?: Role) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('.guess-option')?.focus(); }, []);
  return <div className="guess-layer">
    <button className="guess-dismiss" type="button" tabIndex={-1} aria-label="关闭身份猜测" onClick={onClose} />
    <div className="role-guess-menu" role="dialog" aria-modal="true" aria-label={`标注${name}身份`} style={{ left: x, top: y }} ref={ref} onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab') {
        const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>('button')];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.shiftKey && index <= 0) { e.preventDefault(); buttons[buttons.length - 1]?.focus(); }
        else if (!e.shiftKey && index === buttons.length - 1) { e.preventDefault(); buttons[0]?.focus(); }
      }
    }}>
      <h2>{name} · 身份猜测</h2>
      <p>标记仅自己可见。</p>
      <div className="guess-options">{(['staff', 'agent', 'rebel'] as const).map(role => <button className="guess-option" key={role} type="button" aria-label={`猜测为${role === 'staff' ? '参谋' : role === 'agent' ? '特务' : '叛徒'}`} aria-pressed={current === role} onClick={() => onChoose(role)}><RoleBadge role={role} /><span>{ROLES[role].name}{current === role && ' ✓'}</span></button>)}</div>
      <div className="guess-actions"><button type="button" className="btn btn-secondary" onClick={() => onChoose()}>清除猜测</button><button type="button" className="btn btn-ghost" onClick={onClose}>关闭</button></div>
    </div>
  </div>;
}
