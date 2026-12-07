import { useState } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft } from '../contracts/content';
import standard from '../content/base/standard.json';
import { api } from './api';

type Card = { kind: string; suit: string; rank: number };
type Result = {
  players: { id: string; name: string; hp: number; maxHp: number; hand: Card[] }[];
  deck: Card[]; responders: number[] | null; log: string[] | null; phase: string;
};
const suits: Record<string, string> = { spade: '♠', heart: '♥', diamond: '♦', club: '♣' };

export function DraftTrial({ draft, mode, onlineSupported, session, onChecked }: {
  draft: CatalogDraft; mode: string; onlineSupported:boolean; session: Session; onChecked: (revision: number) => void;
}) {
  const profiles = draft.document.baseRules?.profiles ?? standard.profiles;
  const count = (profiles as Record<string, {count:number}>)[mode]?.count ?? 0;
  const cards: Record<string, {name:string}> = draft.document.baseRules?.cards ?? standard.cards;
  const [platform, setPlatform] = useState(onlineSupported ? 'online' : 'local');
  const [seed, setSeed] = useState(117);
  const [chars, setChars] = useState<string[]>([]);
  const [custom, setCustom] = useState(false);
  const [hands, setHands] = useState<string[]>([]);
  const [hp, setHP] = useState<string[]>([]);
  const [targets, setTargets] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const scope = platform + '.' + mode;
  const choices = (draft.document.salonCharacters ?? []).filter(c => c.enabled !== false && (c.modeProfiles as Record<string, {enabled:boolean}> | undefined)?.[scope]?.enabled !== false);
  const seats = Array.from({length: count}, (_, i) => chars[i] ?? choices[i]?.id ?? '');
  const change = (values: string[], seat: number, value: string) => Array.from({length: count}, (_, i) => i === seat ? value : values[i] ?? '');
  const renderCard = (card: Card) => (cards[card.kind]?.name ?? card.kind) + ' ' + (suits[card.suit] ?? card.suit) + card.rank;
  function example() {
    setCustom(true); setChars(['caiyp','daili','lanping']); setHands(['nanman','sha','']); setHP(['','','1']); setTargets(''); setResult(null);
  }
  async function run() {
    setBusy(true); setError(''); setResult(null);
    const list = (s: string) => s.trim().split(/[、，,\s]+/).filter(Boolean);
    try {
      const kinds = (s: string) => list(s).map(value => {
        if (cards[value]) return value;
        const matches = Object.keys(cards).filter(id => cards[id].name === value);
        if (matches.length !== 1) throw Error('请核对牌名或填写标识：' + value);
        return matches[0];
      });
      const play = custom ? {hands: seats.map((_,i) => kinds(hands[i] ?? '')), health: seats.map((_,i) => hp[i] ? Number(hp[i]) : null), targets: list(targets).map(n => Number(n) - 1)} : undefined;
      const response = await api<{revision:number; result:Result}>('/admin/workbench/preview', 'POST',
        {revision:draft.revision, trial:{mode, platform, seed, characters:seats, play}}, session.csrfToken);
      setResult(response.result); onChecked(response.revision);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section aria-label="草稿试打" className="workbench-trial"><h3>草稿试打</h3>
    <form onSubmit={e => {e.preventDefault(); void run();}} onChange={() => setResult(null)}><fieldset disabled={busy}><legend>开局设置</legend>
      <div className="workbench-trial-options"><label>入口<select value={platform} onChange={e => {setPlatform(e.target.value);setChars([]);}}><option value="local">单机</option>{onlineSupported && <option value="online">联机</option>}</select></label>
      <label>随机种子<input type="number" required min="1" max={1<<30} value={seed} onChange={e => setSeed(e.target.valueAsNumber || 0)}/></label>
      <label>演练内容<select value={custom ? 'play' : 'opening'} onChange={e=>setCustom(e.target.value==='play')}><option value="opening">核对开局发牌</option><option value="play">指定手牌，结算一次出牌</option></select></label></div>
      {choices.length<count && <p role="status">此入口需要 {count} 名角色，草稿中已启用 {choices.length} 名。请在「角色与角色包」补足席位后试打。</p>}
      {mode==='landlord3' && ['caiyp','daili','lanping'].every(id=>choices.some(c=>c.id===id)) && <button type="button" onClick={example}>载入蓝萍【戏骨】例局</button>}
      <div className="workbench-seats">{seats.map((id,i)=><div key={i}><label>{i+1} 号角色<select required value={id} onChange={e=>setChars(change(seats,i,e.target.value))}><option value="">选择角色</option>{choices.map(c=><option key={c.id} value={c.id} disabled={id!==c.id && seats.includes(c.id)}>{c.name}</option>)}</select></label>
      {custom && <><label>指定手牌<input required={i===0} placeholder={i===0?'第一张为出牌，可用空格分隔':'留空表示空手'} value={hands[i]??''} onChange={e=>setHands(change(hands,i,e.target.value))}/></label><label>当前体力<input type="number" min={1} placeholder="开局值" value={hp[i]??''} onChange={e=>setHP(change(hp,i,e.target.value))}/></label></>}</div>)}</div>
      {custom && <label>出牌目标座号<input placeholder="群攻留空，多个座号用空格分隔" value={targets} onChange={e=>setTargets(e.target.value)}/></label>}
      <button className="admin-primary" disabled={busy || seats.some(s=>!s) || new Set(seats).size!==count}>{busy?'正在试打…':'运行试打'}</button>
    </fieldset></form>
    {error && <p role="alert" className="content-alert">{error}</p>}
    {result && <div role="status"><h4>草稿 #{draft.revision} · 试打结果</h4>
      <div className="admin-table-wrap"><table><thead><tr><th>座位</th><th>体力</th><th>手牌</th></tr></thead><tbody>{result.players.map((p,i)=><tr key={p.id}><td>{i+1} · {p.name}</td><td>{p.hp}/{p.maxHp}</td><td>{p.hand.map(renderCard).join('、') || '空手'}</td></tr>)}</tbody></table></div>
      {custom && <p>进入响应的角色：{result.responders?.map(i=>result.players[i].name).join('、') || '无'}</p>}
      <details><summary>剩余牌序 · {result.deck.length} 张</summary><p>{result.deck.map(renderCard).join('、')}</p></details>
      <details open={custom}><summary>结算记录</summary><ol>{result.log?.map((line,i)=><li key={i}>{line}</li>)}</ol></details></div>}
  </section>;
}
