import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { currentSkills, JIANG_SKILLS } from '../game/skills';
import type { Player } from '../game/types';

const BUTTON_SKILLS = new Set(['choujian','juntong','jinfu','xiongbo','huang_bangzhu','huomo','bangzhu','zhijian','chujian','huidi','wanzun','weian','xuewang','qibi']);
export function SkillAction({ target, skill, children }: { target: HTMLElement | null; skill: string; children: ReactNode }) {
  return target ? createPortal(<div className="skill-action" data-skill={skill}>{children}</div>, target) : null;
}
export function SkillChoices({ target, skill, name, options }: { target: HTMLElement | null; skill: string; name: string; options: { label: string; selected?: boolean; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  if (!options.length) return null;
  return <SkillAction target={target} skill={skill}>
    <div className="skill-choice" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className={`btn btn-skill${open ? ' is-on' : ''}`} aria-expanded={options.length > 1 ? open : undefined} title={options.length === 1 ? options[0].label : `${name}：选择用法`} onClick={() => options.length === 1 ? options[0].onClick() : setOpen(v => !v)}>{name}</button>
      {open && <div className="skill-choice-options" role="group" aria-label={`${name}选项`}>{options.map(o => <button key={o.label} type="button" className={`btn btn-secondary${o.selected ? ' is-on' : ''}`} aria-pressed={o.selected} onClick={() => { setOpen(false); o.onClick(); }}>{o.label}</button>)}</div>}
    </div>
  </SkillAction>;
}
export function SkillDock({ player, actionRef }: { player: Player; actionRef: (el: HTMLDivElement | null) => void }) {
  const skills = [...currentSkills(player), ...JIANG_SKILLS.filter(s => s.id === 'chongyan' && player.chongyan || s.id === 'yuhuo' && player.yuhuo), ...(player.team === 'landlord' ? [{id:'bahu',name:'跋扈',tag:'模式技能',text:'准备阶段先摸一张；本回合普通杀的次数上限 +1。'}] : [])];
  return <aside className={`skill-dock${!player.alive ? ' is-dead' : ''}`} aria-label="当前技能">
    <div className="skill-dock-actions" ref={actionRef}/>
    <div className="skill-dock-fallbacks">{skills.filter(s => BUTTON_SKILLS.has(s.id) || s.tag === '主动技' || s.tag === '限定技').map(s => <button type="button" key={s.id} data-skill={s.id} className="btn btn-skill skill-fallback" disabled title={`${s.text}\n当前阶段不可主动发动`}>{s.name.replace(/(?:·二| \d+\/\d+)$/,'')}</button>)}</div>
    <div className="skill-dock-passive">{skills.filter(s => !BUTTON_SKILLS.has(s.id) && s.tag !== '主动技' && s.tag !== '限定技').map(s => <span key={s.id} title={`${s.name} · ${s.tag}\n${s.text}`}>{s.name.replace(/(?:·二| \d+\/\d+)$/,'')}</span>)}</div>
  </aside>;
}
