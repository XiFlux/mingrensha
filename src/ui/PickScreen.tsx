import {FullscreenButton} from './GameDisplay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { charOf, startingHealth } from '../game/characters';
import { candidates, HUMAN, rollIdentity } from '../game/reducer';
import { ROLES } from '../game/roles';
import type { GameConfig } from '../game/types';
import { PickHealth } from './PickHealth';
import { RoleBadge } from './RoleBadge';
import { skillsOf, type SkillDef } from '../game/skills';
import {modePool} from '../game/modes';

const CAND = 3;

/** 单一已选状态同时驱动卡片、详情、底栏和出战配置。 */
export function PickScreen({ seed, onStart, onBack }: { seed: number; onStart: (c: GameConfig) => void; onBack: () => void }) {
  // 正式对局只用已有技能的角色；白板角色等有了技能再纳入选角
  const pool = modePool('identity5');
  const plan = useMemo(() => {
    if(pool.length<5)return null;
    const { roles } = rollIdentity(seed);
    const commander = roles.indexOf('commander');
    const commanderChar = commander === HUMAN ? null : candidates(pool, [], 1, seed + 7)[0];
    const mine = candidates(pool, commanderChar ? [commanderChar] : [], CAND, seed + 13);
    return { roles, commander, commanderChar, mine };
  }, [seed,pool.join('|')]);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [seed,pool.join('|')]);
  if(!plan)return <main className="pick-screen"><button className="btn" onClick={onBack}>返回大厅</button><p role="alert">当前模式可用角色不足五位，请联系管理员检查角色包与模式配置。</p></main>;
  const myRole = plan.roles[HUMAN];
  const isCommander = myRole === 'commander';

  const start = () => {
    if (!plan || !pick || !plan.mine.includes(pick)) return;
    const chars: string[] = new Array(plan.roles.length).fill('');
    chars[HUMAN] = pick;
    if (plan.commanderChar) chars[plan.commander] = plan.commanderChar;
    const rest = candidates(pool, chars.filter(Boolean), plan.roles.length, seed + 29);
    for (let i = 0; i < chars.length; i++) if (!chars[i]) chars[i] = rest.shift()!;
    onStart({ mode: 'identity5', seed, chars, roles: plan.roles });
  };

  return <main className="screen pick-screen">
    <div className="pick-panel">
      <header className="pick-head"><FullscreenButton/><div><span className="pick-mode">身份场 · 五人</span><h2>选择你的名人</h2></div><span className="pick-step">壹 · 选角　贰 · 入局</span></header>
      <div className={`pick-info${isCommander ? ' is-commander' : ''}`}>
        <div className="pick-role"><RoleBadge role={myRole} large /><div className="pick-role-summary"><span className="pick-label">你的身份 <span className="pick-classic">（{ROLES[myRole].classic}）</span></span><p>{ROLES[myRole].goal}</p></div></div>
        {!isCommander && plan.commanderChar && <div className="pick-commander">
          <div className="pick-commander-portrait"><img className="pick-portrait-image" src={charOf(plan.commanderChar).portrait} alt={`${charOf(plan.commanderChar).name}立绘`} /><img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt="" aria-hidden draggable={false} /></div>
          <div className="pick-commander-info"><span className="pick-label">本局司令 · 身份公开</span><strong>{charOf(plan.commanderChar).name}</strong><PickHealth {...startingHealth(plan.commanderChar, true)} compact /></div>
        </div>}
      </div>
      <div className="pick-workspace">
        <div className="cand-row" role="radiogroup" aria-label="候选名人">
          {plan.mine.map(id => {
            const c = charOf(id), skills = skillsOf(id).filter(s => !s.derived);
            return <button key={id} type="button" role="radio" aria-label={`选择${c.name}`} aria-checked={pick === id} className={`cand${pick === id ? ' selected' : ''}`} onClick={() => setPick(id)}>
              <img className="pick-portrait-image" src={c.portrait} alt={`${c.name}立绘`} style={{ objectPosition: c.focus }} draggable={false} />
              <span className="cand-plate"><span className="cand-name">{c.name}</span><PickHealth {...startingHealth(id, isCommander)} /><span className="cand-brief">{c.brief}</span>
                <span className={`cand-skills${skills.length ? '' : ' blank'}`}>{skills.length ? skills.map(s => <b key={s.id}>{s.name}<em>{s.tag}</em></b>) : '本版本无技能'}</span>
              </span>
              <img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt="" aria-hidden draggable={false} />
              {pick === id && <span className="cand-selected-mark" aria-hidden>已选</span>}
            </button>;
          })}
        </div>
        <CandDetail id={pick} key={pick ?? 'unselected'} />
      </div>
      <footer className="pick-footer">
        <div className="pick-selection" role="status" aria-live="polite"><span>{pick ? '已选出战' : '尚未选择角色'}</span>{pick ? <strong>{charOf(pick).name}</strong> : <small>点击角色牌查看技能</small>}</div>
        <div className="pick-actions"><button type="button" className="btn btn-ghost" onClick={onBack}>返回</button><button type="button" className="btn btn-primary" disabled={!pick} title={pick ? undefined : '请先选择一名名人'} onClick={start}>确认出战</button></div>
      </footer>
    </div>
  </main>;
}

function DetailSkill({ skill }: { skill: SkillDef }) {
  return <li className={skill.derived ? 'derived' : ''}><h4>{skill.name}<em>{skill.tag}</em></h4><p>{skill.text}</p></li>;
}

/** 仅记录原生滚动的位置来显示渐隐，不接管滚轮、拖动或键盘滚动。 */
export function CandDetail({ id, confirmLabel = '确认出战' }: { id: string | null; confirmLabel?:string }) {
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
    <header className="cand-detail-head"><span className="pick-label">人物技能</span><h3>{c ? c.name : '待选名人'}<small>{c ? c.faction : '尚未选择'}</small></h3></header>
    <div className="cand-detail-shell" data-top-fade={edges.top || undefined} data-bottom-fade={edges.bottom || undefined}>
      <div className="cand-detail-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={c ? `${c.name}技能正文` : '选择提示'} onScroll={updateEdges}>
        <div className="cand-detail-content" ref={contentRef}>
          {!c ? <div className="cand-detail-empty"><span aria-hidden>待 启</span><p>点击角色牌，查看技能并选择出战</p><small>选定后，再点击「{confirmLabel}」。</small></div> : skills.length ? <>
            <ul>{skills.filter(s => !s.derived).map(s => <DetailSkill key={s.id} skill={s} />)}</ul>
            {!!derived.length && <details className="cand-derived"><summary>衍生技能<span>{derived.map(s => s.name).join(' / ')}</span></summary><ul>{derived.map(s => <DetailSkill key={s.id} skill={s} />)}</ul></details>}
          </> : <p className="cand-detail-blank">本版本暂无技能，使用基本规则。</p>}
        </div>
      </div>
    </div>
  </section>;
}
