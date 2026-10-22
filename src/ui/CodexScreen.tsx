import {FullscreenButton} from './GameDisplay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, charOf, type Faction } from '../game/characters';
import { skillsOf } from '../game/skills';
import { Portrait } from './Seat';
import { CodexHealth } from './CodexHealth';

const FILTERS: ('全部' | Faction)[] = ['全部', '国民党', '青帮', '艺苑', '群', '同盟会', '中立', '下北泽'];

export function CodexScreen({ onBack, onTry, initialId = 'jiang' }: { onBack: () => void; onTry?: (ally?: boolean, charId?: string) => void; initialId?: string }) {
  const [faction, setFaction] = useState<(typeof FILTERS)[number]>('全部');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialId);
  const detailRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listed = useMemo(() => CHARACTERS.filter(c => (faction === '全部' || c.faction === faction) && c.name.includes(query.trim())), [faction, query]);
  const ch = charOf(selected);
  const skills = skillsOf(ch.id);
  const index = CHARACTERS.findIndex(c => c.id === ch.id) + 1;

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => { if (detailRef.current) detailRef.current.scrollTop = 0; }, [selected]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onBack]);

  return (
    <main className="codex-screen">
      <header className="codex-header"><FullscreenButton/>
        <div className="codex-brand"><span>名人杀</span><i />海上暗局</div>
        <div className="codex-heading"><p>海 上 人 物 录</p><h1 ref={headingRef} tabIndex={-1}>名人图鉴</h1></div>
        <button type="button" className="btn btn-ghost" onClick={onBack}>返回</button>
      </header>

      <div className="codex-body">
        <section className="codex-collection" aria-label="名人目录">
          <div className="codex-collection-head"><span>在册名人</span><b>{CHARACTERS.length.toString().padStart(2, '0')}</b><small>全员已开放</small></div>
          <label className="codex-search"><span>查找</span><input type="search" aria-label="查找名人" value={query} onChange={e => setQuery(e.target.value)} placeholder="输入名人姓名" />{query && <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>清空</button>}</label>
          <div className="codex-filters" role="group" aria-label="势力筛选">
            {FILTERS.map(f => <button type="button" key={f} aria-pressed={faction === f} onClick={() => setFaction(f)}>{f}</button>)}
          </div>
          <div className="codex-grid" aria-label="名人立绘列表">
            {listed.map(c => <button type="button" key={c.id} className={`codex-card ${selected === c.id ? 'selected' : ''}`} aria-pressed={selected === c.id} aria-label={`查看${c.name}`} onClick={() => setSelected(c.id)}>
              <Portrait charId={c.id} />
              <img className="codex-frame" src="assets/ui/deco-portrait-frame.png" alt="" aria-hidden />
              <span className="codex-card-caption"><strong>{c.name}</strong><small>{c.faction}</small></span>
              {selected === c.id && <span className="codex-selected-mark">已选</span>}
            </button>)}
            {!listed.length && <div className="codex-no-match" role="status"><p>没有找到符合条件的名人</p><button type="button" onClick={() => { setQuery(''); setFaction('全部'); }}>清空筛选</button></div>}
          </div>
          <p className="codex-collection-foot">{CHARACTERS.length} 位名人 · 四方势力</p>
        </section>

        <article className="codex-dossier" aria-label={`${ch.name}人物档案`}>
          <div className="codex-dossier-inner">
            <div className="codex-hero">
              <div className="codex-hero-portrait"><Portrait charId={ch.id} /><img className="codex-frame" src="assets/ui/deco-portrait-frame.png" alt="" aria-hidden /></div>
              <div className="codex-identity">
                <span className="codex-volume">人物档案 · {index.toString().padStart(2, '0')}</span>
                <h2>{ch.name}</h2><p className="codex-affiliation">{ch.faction}<span> / </span>{ch.female ? '女' : '男'}</p>
                <CodexHealth charId={ch.id} />
                <p className="codex-art-note">{ch.brief}</p>
                {onTry && ['jiang', 'songml', 'daili', 'lanping', 'wangyq', 'luxun', 'zhangxl', 'shinji', 'wangjw'].includes(ch.id) && <div className="codex-trials">
                  <button type="button" className="btn codex-try" aria-label={`${ch.name}技能试演`} onClick={() => onTry(false, ch.id)}>技能试演 <span aria-hidden>→</span></button>
                  {['jiang', 'songml'].includes(ch.id) && <button type="button" className="codex-ally" onClick={() => onTry(true, ch.id)}>{ch.id === 'jiang' ? '以盟友身份试演' : '以其他角色试演'}</button>}
                </div>}
              </div>
            </div>
            <div className="codex-reading" ref={detailRef} key={ch.id}>
              <section className="codex-section"><h3><span>壹</span>技能列表</h3>
                {skills.length ? <div className="codex-skills">{skills.filter(s => !s.derived).map(s => <div key={s.id} className="codex-skill"><h4>{s.name}<small>{s.tag}</small></h4><p>{s.text}</p></div>)}{skills.some(s => s.derived) && <details className="codex-derived"><summary>衍生技能 <span>{skills.filter(s => s.derived).map(s => s.name).join(' / ')}</span><small className="codex-derived-toggle" aria-hidden /></summary>{skills.filter(s => s.derived).map(s => <div key={s.id} className="codex-skill"><h4>{s.name}</h4><p>{s.text}</p></div>)}</details>}</div> : <p className="codex-empty-skills" aria-label="技能列表为空">本版本暂无技能</p>}
              </section>
              <section className="codex-section codex-biography"><h3><span>贰</span>人物简介</h3>{ch.biography ? <p>{ch.biography}</p> : <p aria-label="人物简介为空">人物资料待补充</p>}</section>
            </div>
            <footer className="codex-dossier-foot"><span>名人杀 · 人物档案</span><span>{index.toString().padStart(2, '0')} / {CHARACTERS.length.toString().padStart(2, '0')}</span></footer>
          </div>
        </article>
      </div>
    </main>
  );
}
