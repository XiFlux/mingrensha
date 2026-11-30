import { GalleryHeader, GallerySearch } from './GalleryControls';
import { SkillVoiceButton } from './SkillVoiceButton';
import { WindowRain } from './WindowRain';
import { UiIcon } from './UiIcon';
import { PortraitViewer } from './PortraitViewer';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, charOf, type Faction } from '../game/characters';
import { skillsOf } from '../game/skills';
import { Portrait } from './Seat';
import { CodexHealth } from './CodexHealth';

const FILTERS: ('全部' | Faction)[] = ['全部', '国民党', '青帮', '群', '同盟会', '中立', '下北泽'];

export function CodexScreen({ onBack, onTry, initialId = 'jiang', inMatch = false }: { onBack: () => void; onTry?: (ally?: boolean, charId?: string) => void; initialId?: string; inMatch?: boolean }) {
  const [faction, setFaction] = useState<(typeof FILTERS)[number]>('全部');
  const [query, setQuery] = useState('');
  const [preferred, setSelected] = useState(initialId);
  const [showPortrait, setShowPortrait] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const listed = useMemo(() => CHARACTERS.filter(c => (faction === '全部' || c.faction === faction) && c.name.includes(query.trim())), [faction, query]);
  const ch = listed.find(c => c.id === preferred) ?? listed[0] ?? charOf(preferred);
  const selected = ch.id;
  const skills = skillsOf(ch.id);
  const index = CHARACTERS.findIndex(c => c.id === ch.id) + 1;

  useEffect(() => { if (detailRef.current) detailRef.current.scrollTop = 0; }, [selected]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !showPortrait) onBack(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onBack, showPortrait]);

  return (
    <main className="codex-screen">
      <WindowRain scene="study" />
      <GalleryHeader title="名人图鉴" onBack={onBack} />

      <div className="codex-body">
        <section className="codex-collection" aria-label="名人目录">
          <GallerySearch label="查找名人" placeholder="名人姓名" count={`${listed.length} 位`} query={query} onChange={setQuery} />
          <div className="codex-filters" role="group" aria-label="势力筛选">
            {FILTERS.map(f => <button type="button" key={f} aria-pressed={faction === f} onClick={() => setFaction(f)}>{f}</button>)}
          </div>
          <div className="codex-grid" aria-label="名人立绘列表">
            {listed.map(c => <button type="button" key={c.id} className={`codex-card ${selected === c.id ? 'selected' : ''}`} aria-pressed={selected === c.id} aria-label={`查看${c.name}`} onClick={() => setSelected(c.id)}>
              <Portrait charId={c.id} />
              <img className="codex-frame" src="assets/ui/deco-portrait-frame.png" alt="" aria-hidden />
              <span className="codex-card-caption"><strong>{c.name}</strong><small>{c.faction}</small></span>
              {selected === c.id && <span className="codex-selected-mark" aria-hidden><UiIcon name="check" size={16} /></span>}
            </button>)}
            {!listed.length && <div className="codex-no-match" role="status"><p>没有找到符合条件的名人</p><button type="button" onClick={() => { setQuery(''); setFaction('全部'); }}>清空筛选</button></div>}
          </div>

        </section>

        {listed.length > 0 && <article className="codex-dossier" aria-label={`${ch.name}人物档案`}>
          <div className="codex-dossier-inner">
            <div className="codex-hero">
              <button type="button" className="codex-hero-portrait print-trigger" aria-label={`查看${ch.name}完整立绘`} title="查看完整立绘" onClick={() => setShowPortrait(true)}>
                <Portrait charId={ch.id} /><span className="gallery-expand"><UiIcon name="expand" size={15} /></span>
              </button>
              <div className="codex-identity">
                <h2>{ch.name}</h2><p className="codex-affiliation">{ch.faction}<span> / </span>{ch.female ? '女' : '男'}</p>
                <CodexHealth charId={ch.id} />
                <p className="codex-art-note">{ch.brief}</p>
                {onTry && ['du', 'zhang', 'jiang', 'songml', 'daili', 'lanping', 'wangyq', 'luxun', 'zhangxl', 'shinji', 'wangjw', 'junpei', 'huang', 'tokugawa_gashuin', 'xujiayin', 'katsuragi_ren', 'caiyp'].includes(ch.id) && <div className="codex-trials">
                  <button type="button" className="btn codex-try" aria-label={`${ch.name}技能试演`} onClick={() => onTry(false, ch.id)}>技能试演 <UiIcon name="arrow-right" size={16} /></button>
                  {['jiang', 'songml', 'huang'].includes(ch.id) && <button type="button" className="codex-ally" onClick={() => onTry(true, ch.id)}>{ch.id === 'jiang' ? '以盟友身份试演' : ch.id === 'huang' ? '以其他角色发动赎路' : '以其他角色试演'}</button>}
                </div>}
              </div>
            </div>
            <div className="codex-reading" ref={detailRef} key={ch.id}>
              <section className="codex-section"><h3>技能</h3>
                {skills.length ? <div className="codex-skills">
                  {skills.filter(s => !s.derived).map(s => <div key={s.id} className="codex-skill">
                    <h4>{s.name}{!inMatch && <SkillVoiceButton skill={s.id}/>}<small>{s.tag}</small></h4><p>{s.text}</p>
                  </div>)}
                  {skills.some(s => s.derived) && <details className="codex-derived">
                    <summary>衍生技能 <span>{skills.filter(s => s.derived).map(s => s.name).join(' / ')}</span><small className="codex-derived-toggle" aria-hidden /></summary>
                    {skills.filter(s => s.derived).map(s => <div key={s.id} className="codex-skill">
                      <h4>{s.name}{!inMatch && <SkillVoiceButton skill={s.id}/>}</h4><p>{s.text}</p>
                    </div>)}
                  </details>}
                </div> : <p className="codex-empty-skills" aria-label="技能列表为空">本版本暂无技能</p>}
              </section>
              {!inMatch && ch.id === 'lanping' && <section className="codex-skill"><h4>阵亡<SkillVoiceButton skill="death"/></h4></section>}
              <section className="codex-section codex-biography"><h3>人物简介</h3>{ch.biography ? <p>{ch.biography}</p> : <p aria-label="人物简介为空">人物资料待补充</p>}</section>
            </div>
            <footer className="codex-dossier-foot"><span>{index.toString().padStart(2, '0')} / {CHARACTERS.length.toString().padStart(2, '0')}</span></footer>
          </div>
        </article>}
      </div>
      {showPortrait && <PortraitViewer character={ch} onClose={() => setShowPortrait(false)} />}
    </main>
  );
}
