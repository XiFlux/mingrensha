import { useState, type FormEvent } from 'react';
import type { CatalogDraft, DeckCard } from '../contracts/content';
import type { FormalBaseRules } from '../contracts/formalRules';
import { SaveFields, useDraftRevision, type SaveFormal } from './FormalRuleSave';

const deckName = (id:string)=>({basic:'基础牌堆',junzheng:'军争牌堆'}[id]??id);
export function FormalDeckEditor({rules,mode,revision:loadedRevision,save,reload}:{
  rules:FormalBaseRules;mode:string;revision:number;save:SaveFormal;reload:(d:CatalogDraft)=>void;
}) {
  const profile=rules.profiles[mode];
  const state=useDraftRevision(loadedRevision);
  const [deck,setDeck]=useState(profile.deck);
  const [cards,setCards]=useState<DeckCard[]>(()=>structuredClone(rules.decks[profile.deck]));
  const [create,setCreate]=useState(false);
  const [hand,setHand]=useState(profile.hand), [roles,setRoles]=useState(profile.roles);
  const [seatHands,setSeatHands]=useState(profile.seatHands);
  const [kind,setKind]=useState(Object.keys(rules.cards)[0]), [suit,setSuit]=useState(Object.keys(rules.suitNames)[0]);
  const [rank,setRank]=useState(1), [filter,setFilter]=useState(''), [page,setPage]=useState(0);
  const [reason,setReason]=useState(''), [busy,setBusy]=useState(false);
  const activeModes=Object.entries(rules.profiles).filter(([,p])=>p.deck===deck||p.skillDeck===deck).map(([id])=>rules.modes[id]?.name??id);
  const byKind = new Map<string,number>();
  for(const c of cards) byKind.set(c.kind,(byKind.get(c.kind)??0)+1);
  const visible=filter?cards.filter(c=>c.kind===filter):cards;
  const pages=Math.max(1,Math.ceil(visible.length/16)), currentPage=Math.min(page,pages-1);
  const duplicate=()=>{
    let next=mode+'_deck', n=2;
    while(Object.prototype.hasOwnProperty.call(rules.decks,next)) next=mode+'_deck_'+n++;
    setDeck(next);setCreate(true);
  };
  const chooseDeck=(id:string)=>{
    setDeck(id);setCards(structuredClone(rules.decks[id]));setCreate(false);setPage(0);
  };
  const addCard=()=>{
    const used = new Set(cards.map(c=>c.id));
    let n=cards.length+1;
    while(used.has('card_'+n)) n++;
    setCards([...cards,{id:'card_'+n,kind,suit,rank}]);setFilter(kind);setPage(Math.floor((byKind.get(kind)??0)/16));
  };
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setBusy(true);state.setError('');
    try {await save('modes',mode,{deck,hand,roles,seatHands,cards,createDeck:create},state.revision,reason);}
    catch(e){await state.fail(e);} finally{setBusy(false);}
  };
  const dirty = create || !!reason || deck!==profile.deck || hand!==profile.hand || JSON.stringify(roles)!==JSON.stringify(profile.roles) ||
    JSON.stringify(seatHands)!==JSON.stringify(profile.seatHands) || JSON.stringify(cards)!==JSON.stringify(rules.decks[profile.deck]);
  return <form onSubmit={submit} className="formal-deck-form" data-workbench-dirty={dirty?'true':undefined}><div className="formal-section-head">
    <div><small>{rules.modes[mode]?.name??mode} · {profile.count} 人</small><h3>{deckName(deck)}</h3></div>
    <strong>{cards.length} 张</strong></div>
    <div className="formal-grid">
      <label>模式使用的牌堆<select value={deck} onChange={e=>chooseDeck(e.target.value)}>
        {Object.keys(rules.decks).map(d=><option key={d} value={d}>{deckName(d)}</option>)}
        {create && <option value={deck}>{deck} · 新草稿</option>}
      </select></label>
      <label>默认起手牌<input type="number" min={0} max={32} required value={hand} onChange={e=>setHand(Number(e.target.value))}/></label>
    </div>
    {seatHands && <div className="formal-grid">{Object.entries(seatHands).map(([seat,count])=><label key={seat}>{seat} 号位起手牌
      <input type="number" value={count} min={0} max={32} required onChange={e=>setSeatHands({...seatHands,[seat]:Number(e.target.value)})}/></label>)}</div>}
    {roles && <details><summary>身份配比</summary><div className="formal-grid">{roles.map((role,i)=><label key={i}>身份牌 {i+1}
      <select value={role} onChange={e=>setRoles(roles.map((v,k)=>i===k?e.target.value:v))}>{Object.entries(rules.roles).map(([id,r])=><option key={id} value={id}>{r.name}</option>)}</select></label>)}</div></details>}
    <div className="formal-deck-scope"><span>{create?'当前模式专用':`共用模式 · ${activeModes.join('、')||'仅当前草稿'}`}</span>
      <button type="button" onClick={duplicate} disabled={create}>只为当前模式复制</button></div>
    <fieldset><legend>添加实体牌</legend><div className="formal-deck-add">
      <label>牌名<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(rules.cards).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}</select></label>
      <label>花色<select value={suit} onChange={e=>setSuit(e.target.value)}>{Object.entries(rules.suitNames).map(([id,n])=><option key={id} value={id}>{rules.suitSymbols[id]} {n}</option>)}</select></label>
      <label>点数<select value={rank} onChange={e=>setRank(Number(e.target.value))}>{Array.from({length:13},(_,i)=><option key={i+1} value={i+1}>{rules.ranks[i+1]??i+1}</option>)}</select></label>
      <button type="button" disabled={cards.length>=4096} onClick={addCard}>加入牌堆</button></div>
    </fieldset>
    <label>按牌名查看<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>
      <option value="">全部 · {cards.length} 张</option>{[...byKind].map(([key,n])=><option key={key} value={key}>{rules.cards[key].name} · {n} 张</option>)}</select></label>
    <div className="formal-deck-rows">{visible.slice(currentPage*16,currentPage*16+16).map(c=><div key={c.id}>
      <span className={['diamond','heart'].includes(c.suit)?'red':''}>{rules.suitSymbols[c.suit]} {rules.ranks[c.rank]}</span>
      <b>{rules.cards[c.kind].name}</b><button type="button" aria-label={'移除'+rules.suitNames[c.suit]+rules.ranks[c.rank]+rules.cards[c.kind].name}
        onClick={()=>{setCards(cards.filter(x=>x.id!==c.id));if(filter && byKind.get(filter)===1)setFilter('')}}>移除</button>
    </div>)}</div>
    {pages>1 && <div className="formal-pager"><button type="button" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>上一页</button>
      <span>{currentPage+1} / {pages}</span><button type="button" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>下一页</button></div>}
    <SaveFields busy={busy} state={state} local={{deck,hand,roles,seatHands,cards}} stored={d=>({profile:d.document.baseRules?.profiles[mode],cards:d.document.baseRules?.decks[deck]})} reload={reload} reason={reason} onReason={setReason}/>
  </form>;
}
