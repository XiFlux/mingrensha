import { useState } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft } from '../contracts/content';
import type { FormalBaseRules } from '../contracts/formalRules';
import standard from '../content/base/standard.json';
import { api } from './api';
import { canLeaveEditor } from './leaveEditor';
import { FormalCardEditor } from './FormalRulesCard';
import { FormalDeckEditor } from './FormalRulesDeck';
import type { SaveFormal } from './FormalRuleSave';
import './FormalRules.css';

export function FormalRules({ session, draft, onDraft, page, mode, initialCard = 'sha' }: {
  session:Session; draft:CatalogDraft; onDraft:(d:CatalogDraft)=>void; page:'cards'|'decks'; mode:string; initialCard?:string;
}) {
  const rules:FormalBaseRules = draft.document.baseRules ?? standard;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialCard);
  const [saved, setSaved] = useState(0);
  const [copying,setCopying] = useState(false);
  const [message, setMessage] = useState('');
  const cards = Object.entries(rules.cards).filter(([id, card]) => (card.name+id).includes(query.trim()));
  const save: SaveFormal = async (section,id,item,revision,reason) => {
    const next = await api<CatalogDraft>(`/admin/formal/${section}/${encodeURIComponent(id)}`, 'PUT', {revision,reason,item},session.csrfToken);
    onDraft(next); setSaved(n=>n+1); setMessage('已保存至草稿');
    if(section==='cards'){ setSelected(id); setCopying(false); if(copying)setQuery(''); }
  };
  const reload=(d:CatalogDraft)=>{onDraft(d);setSaved(n=>n+1);setMessage('已载入服务器条目')};
  const current = rules.cards[selected] ? selected : Object.keys(rules.cards)[0];
  const selectedMode = rules.profiles[mode] ? mode : Object.keys(rules.profiles)[0];
  return <div className="formal-rules">
    {message && <p role="status" className="content-notice">{message}</p>}
    {page === 'cards' ? <div className="formal-library">
      <aside aria-label="游戏牌列表"><input type="search" aria-label="查找游戏牌" placeholder="按牌名或标识查找" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="formal-library-items">{cards.map(([id,card])=><button type="button" key={id} aria-pressed={id===current}
          onClick={()=>{if((id!==current || copying) && canLeaveEditor()){setSelected(id);setCopying(false);setMessage('')}}}><b>{card.name}</b><small>{card.type}</small></button>)}
        {!cards.length && <p>未找到游戏牌</p>}</div></aside>
      {current && <FormalCardEditor key={current+':'+saved+':'+copying} {...{id:current,rules,draft,mode,session,save,reload,copying,setCopying}}/>}
    </div> : selectedMode && <FormalDeckEditor key={selectedMode+':'+saved} mode={selectedMode} rules={rules} revision={draft.revision} save={save} reload={reload}/>}
  </div>;
}
