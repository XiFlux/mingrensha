import { usesMechanic } from '../packages/mechanics';
import { CARD_DEFS, isRed, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import {cardScene} from './CardFace';
import { cardRule } from '../game/cardRules';
import type { Card, GameState } from '../game/types';
import { attackRange, cardUsability } from '../game/reducer';

/**
 * 卡牌详情区：悬停、键盘聚焦或选中手牌时显示牌名、时机、目标、效果与当前修正。
 * 固定在操作区左上方，不遮挡手牌与按钮；只读，不会因查阅而出牌。
 */
export function CardDetail({ card, notes, asKind, onPreview }: { card: Card | null; notes: string[]; asKind?: Card['kind']; onPreview?:(id:string|null)=>void }) {
  if (!card) return null;
  const kind = asKind ?? card.kind;
  const def = CARD_DEFS[kind];
  const rule = cardRule(kind);
  const first = rule.effect.match(/^.*?[。；]/s)?.[0] ?? rule.effect;
  const rest = rule.effect.slice(first.length).trim();
  return (
    <aside onMouseEnter={() => onPreview?.(card.id)} onMouseLeave={() => onPreview?.(null)}
      onFocus={() => onPreview?.(card.id)} onBlur={e => {if (!e.currentTarget.contains(e.relatedTarget)) onPreview?.(null);}}
      className="card-detail" aria-live="polite" aria-label={`${def.name}详情`}>
      <header>
        {cardScene(kind) && <img src={cardScene(kind)} className="cd-art" aria-hidden="true" alt="" draggable={false}/>}
        <div className="cd-title"><span className="cd-type">{def.type}</span><strong>{def.name}</strong></div>
        <span className={`cd-index ${isRed(card.suit) ? 'red' : ''}`}>
          {SUIT_SYMBOL[card.suit]}
          {RANK_TEXT[card.rank]}
        </span>
      </header>
      {asKind && asKind !== card.kind && <p className="cd-convert">由【{CARD_DEFS[card.kind].name}】转化使用</p>}
      <p className="cd-effect">{first.replace(/；$/, '。')}</p>
      <details className="cd-rules" key={card.id}><summary>使用条件与修正</summary>
        {rest && <p className="cd-effect">{rest}</p>}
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
      </details>
    </aside>
  );
}

export function HandCardDetail({card, state, viewer, fromBuilding, converting, showUsability,onPreview}: {
  card: Card; state: GameState; viewer: number; fromBuilding: boolean; converting: boolean; showUsability: boolean; onPreview:(id:string|null)=>void;
}) {
  const human = state.players[viewer];
  const asKind = converting ? 'juedou' : undefined;
  const kind = asKind ?? card.kind;
  const notes: string[] = [];
  if (fromBuilding) notes.push('黑手 · 来源为楼区：按通常距离、次数、目标与时机使用；楼不算手牌，也不能支付其他技能的手牌成本。');
  if (kind === 'sha') {
    notes.push(`当前攻击范围 ${attackRange(state, viewer)}${human.equips.weapon ? `（${CARD_DEFS[human.equips.weapon.kind].name}）` : '（无武器）'}`);
    if (human.drunk) notes.push(`已饮【酒】：这张【杀】伤害为 ${1 + human.drunk}`);
  }
  if (kind === 'ansha' && usesMechanic(human,'assassination-stock')) notes.push('可指定距离 1 的一至两人，忽略体力限制。');
  if (usesMechanic(human,'virtual-use-limit') && card.virtual) notes.push(`横眉：此虚拟牌免距离；${(human.hengmeiUnlimitedTypes ?? []).includes(CARD_DEFS[kind].type) ? '该类型已解锁免次数' : '该类型尚未解锁，仍须满足次数限制，成功使用后解锁'}`);
  if (showUsability) {
    const u = cardUsability(state, viewer, asKind ? { ...card, kind: asKind } : card);
    if (!u.ok) notes.push(`现在不能使用：${u.reason}`);
  }
  return <CardDetail card={card} asKind={asKind} notes={notes} onPreview={onPreview} />;
}
