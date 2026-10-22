import { CARD_DEFS, isRed, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import { CARD_RULES } from '../game/cardRules';
import type { Card } from '../game/types';
import type {CardAppearance} from './CardFace';
import {useEffect,useState} from 'react';

/**
 * 卡牌详情区：悬停、键盘聚焦或选中手牌时显示牌名、时机、目标、效果与当前修正。
 * 固定在操作区左上方，不遮挡手牌与按钮；只读，不会因查阅而出牌。
 */
export function CardDetail({ card, notes, asKind, appearances }: { card: Card | null; notes: string[]; asKind?: Card['kind']; appearances?:Record<string,CardAppearance> }) {
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{setExpanded(false);},[card?.id]);
  if (!card) return null;
  const kind = asKind ?? card.kind;
  const def = {...CARD_DEFS[kind],...appearances?.[kind]};
  const rule = CARD_RULES[kind];
  return (
    <aside className={`card-detail ${expanded?'is-expanded':''}`} aria-live="polite" aria-label={`${def.name}详情`}>
      <button type="button" className="card-detail-toggle" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'收起详情':'卡牌详情'}</button>
      <div className="card-detail-body">
      <header>
        <strong>{def.name}</strong>
        <span className="cd-type">{def.type}</span>
        <span className={`cd-index ${isRed(card.suit) ? 'red' : ''}`}>
          {SUIT_SYMBOL[card.suit]}
          {RANK_TEXT[card.rank]}
        </span>
      </header>
      {asKind && asKind !== card.kind && <p className="cd-convert">由【{appearances?.[card.kind]?.name??CARD_DEFS[card.kind].name}】转化使用</p>}
      <dl>
        <dt>时机</dt>
        <dd>{rule.timing}</dd>
        <dt>目标</dt>
        <dd>{rule.target}</dd>
        <dt>效果</dt>
        <dd>{rule.effect}</dd>
      </dl>
      {notes.length > 0 && (
        <ul className="cd-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      </div>
    </aside>
  );
}
