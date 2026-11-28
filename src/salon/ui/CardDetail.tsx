import { CARD_DEFS, isRed, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import {cardScene} from './CardFace';
import { CARD_RULES } from '../game/cardRules';
import type { Card } from '../game/types';

/**
 * 卡牌详情区：悬停、键盘聚焦或选中手牌时显示牌名、时机、目标、效果与当前修正。
 * 固定在操作区左上方，不遮挡手牌与按钮；只读，不会因查阅而出牌。
 */
export function CardDetail({ card, notes, asKind }: { card: Card | null; notes: string[]; asKind?: Card['kind'] }) {
  if (!card) return null;
  const kind = asKind ?? card.kind;
  const def = CARD_DEFS[kind];
  const rule = CARD_RULES[kind];
  return (
    <aside className="card-detail" aria-live="polite" aria-label={`${def.name}详情`}>
      <header>
        <img src={import.meta.env.BASE_URL+cardScene(kind)} className="cd-art" aria-hidden="true" alt="" draggable={false}/>
        <div className="cd-title"><span className="cd-type">{def.type}</span><strong>{def.name}</strong></div>
        <span className={`cd-index ${isRed(card.suit) ? 'red' : ''}`}>
          {SUIT_SYMBOL[card.suit]}
          {RANK_TEXT[card.rank]}
        </span>
      </header>
      {asKind && asKind !== card.kind && <p className="cd-convert">由【{CARD_DEFS[card.kind].name}】转化使用</p>}
      <p className="cd-effect">{rule.effect}</p>
      <dl>
        <dt>时机</dt>
        <dd>{rule.timing}</dd>
        {rule.target!=='——' && <><dt>目标</dt><dd>{rule.target}</dd></>}
      </dl>
      {notes.length > 0 && (
        <ul className="cd-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </aside>
  );
}
