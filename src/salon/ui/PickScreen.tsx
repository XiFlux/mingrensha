import { SkinPicker } from '../packages/PackageManager';
import { usePackageRevision } from '../packages/catalog';
import { modePool } from '../game/modes';
import { UiIcon } from './UiIcon';
import '../styles/collection-controls.css';
import { SkillText } from './SkillText';
import { SkillVoiceButton } from './SkillVoiceButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { charOf, startingHealth } from '../game/characters';
import { candidates, HUMAN, rollIdentity } from '../game/reducer';
import { ROLES } from '../game/roles';
import type { GameConfig } from '../game/types';
import { PickHealth } from './PickHealth';
import { RoleBadge } from './RoleBadge';
import { skillsOf, type SkillDef } from '../game/skills';

const CAND = 3;

/** 单一已选状态同时驱动卡片、详情、底栏和出战配置。 */
export function PickScreen({ seed, onStart, onBack }: { seed: number; onStart: (c: GameConfig) => void; onBack: () => void }) {
  // 正式对局只用已有技能的角色；白板角色等有了技能再纳入选角
  usePackageRevision();
  const pool = modePool('identity5');
  const plan = useMemo(() => {
    const { roles } = rollIdentity(seed);
    const commander = roles.indexOf('commander');
    const commanderChar = commander === HUMAN ? null : candidates(pool, [], 1, seed + 7)[0];
    const mine = candidates(pool, commanderChar ? [commanderChar] : [], CAND, seed + 13);
    return { roles, commander, commanderChar, mine };
  }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [seed]);
  const myRole = plan.roles[HUMAN];
  const isCommander = myRole === 'commander';

  const start = () => {
    if (!pick || !plan.mine.includes(pick)) return;
    const chars: string[] = new Array(plan.roles.length).fill('');
    chars[HUMAN] = pick;
    if (plan.commanderChar) chars[plan.commander] = plan.commanderChar;
    const rest = candidates(pool, chars.filter(Boolean), plan.roles.length, seed + 29);
    for (let i = 0; i < chars.length; i++) if (!chars[i]) chars[i] = rest.shift()!;
    onStart({ mode: 'identity5', seed, chars, roles: plan.roles });
  };

  return <main className="screen pick-screen v2">
    <div className="pick-keyart" aria-hidden />
    <div className="pick-panel">
      <header className="pick-topbar">
        <button type="button" className="pick-back pick-nav-icon" aria-label="返回" title="返回" onClick={onBack}><UiIcon name="back" /></button>
        <div className="pick-head"><span className="pick-mode">身份暗局 · 五人</span><h2>选择你的名人</h2></div>
      </header>

      <div className="pick-info">
        <div className={`pick-role${isCommander ? ' is-commander' : ''}`}>
          <RoleBadge role={myRole} large />
          <div className="pick-role-summary">
            <span className="pick-label">你的身份 <span className="pick-classic">· {ROLES[myRole].classic}</span></span>
            <p>{ROLES[myRole].goal}</p>
          </div>
        </div>
        {!isCommander && plan.commanderChar && <div className="pick-commander">
          <div className="pick-commander-portrait"><img className="pick-portrait-image" src={charOf(plan.commanderChar).portrait} alt={`${charOf(plan.commanderChar).name}立绘`} /></div>
          <div className="pick-commander-info"><span className="pick-label">本局司令</span><strong>{charOf(plan.commanderChar).name}</strong><PickHealth {...startingHealth(plan.commanderChar, true)} compact /></div>
        </div>}
      </div>

      <div className="pick-workspace">
        <div className="cand-field">
        <div className="cand-row" role="radiogroup" aria-label="候选名人">
          {plan.mine.map(id => {
            const c = charOf(id), skills = skillsOf(id).filter(s => !s.derived);
            return <button key={id} type="button" role="radio" aria-label={`选择${c.name}`} aria-checked={pick === id} className={`cand${pick === id ? ' selected' : ''}`} onClick={() => setPick(id)}>
              <img className="pick-portrait-image" src={c.portrait} alt={`${c.name}立绘`} style={{ objectPosition: c.focus }} draggable={false} />
              <span className="cand-plate">
                <span className="cand-name">{c.name}</span>
                <PickHealth {...startingHealth(id, isCommander)} />
                <span className={`cand-skills${skills.length ? '' : ' blank'}`}>{skills.length ? skills.map(s => <b key={s.id}>{s.name}</b>) : '本版本无技能'}</span>
              </span>
              {pick === id && <span className="cand-selected-mark" aria-hidden><UiIcon name="check" size={16} /></span>}
            </button>;
          })}
        </div>
        </div>
        <CandDetail id={pick} key={pick ?? 'unselected'} />
      </div>

      <footer className="pick-footer">
        <div className="pick-selection" role="status" aria-live="polite">{pick ? <><UiIcon name="check" size={18} /><strong>{charOf(pick).name}</strong></> : <small>选一位名人，查看技能</small>}</div>
        <div className="pick-actions"><button type="button" className="btn btn-primary" disabled={!pick} title={pick ? undefined : '请先选择一名名人'} onClick={start}>确认出战</button></div>
      </footer>
    </div>
  </main>;
}

function DetailSkill({ skill,characterId }: { skill: SkillDef;characterId:string }) {
  return <li className={skill.derived ? 'derived' : ''}><h4>{skill.name}<SkillVoiceButton characterId={characterId} skill={skill.id} /><em>{skill.tag}</em></h4><SkillText skill={skill} /></li>;
}

/** 仅记录原生滚动的位置来显示渐隐，不接管滚轮、拖动或键盘滚动。 */
export function CandDetail({ id }: { id: string | null }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const updateEdges = () => {
    const el = scrollRef.current;
    if (!el) return;
    const top = el.scrollTop > 3, bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 3;
    setEdges(old => old.top === top && old.bottom === bottom ? old : { top, bottom });
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    if (contentRef.current) observer.observe(contentRef.current);
    updateEdges();
    return () => observer.disconnect();
  }, [id]);
  const c = id ? charOf(id) : null;
  const skills = id ? skillsOf(id) : [];
  const derived = skills.filter(s => s.derived);
  return <section className={`cand-detail${c ? '' : ' is-empty'}`} aria-label={c ? `${c.name}技能详情` : '待选角色技能详情'}>
    {c && <header className="cand-detail-head"><h3>{c.name}<small>{c.faction}</small></h3><SkinPicker id={c.id}/></header>}
    <div className="cand-detail-shell" data-top-fade={edges.top || undefined} data-bottom-fade={edges.bottom || undefined}>
      <div className="cand-detail-scroll" ref={scrollRef} tabIndex={c ? 0 : -1} role="region" aria-label={c ? `${c.name}技能正文` : '选择提示'} onScroll={updateEdges}>
        <div className="cand-detail-content" ref={contentRef}>
          {!c ? <div className="cand-detail-empty"><UiIcon name="cards" size={30} /><p>点击角色牌，查看技能并选择出战</p></div> : skills.length ? <>
            <ul>{skills.filter(s => !s.derived).map(s => <DetailSkill key={s.id} characterId={c.id} skill={s} />)}</ul>
            {!!derived.length && <details className="cand-derived"><summary>衍生技能<span>{derived.map(s => s.name).join(' / ')}</span></summary><ul>{derived.map(s => <DetailSkill key={s.id} characterId={c.id} skill={s} />)}</ul></details>}
          </> : <p className="cand-detail-blank">本版本暂无技能，使用基本规则。</p>}
        </div>
      </div>
    </div>
  </section>;
}
