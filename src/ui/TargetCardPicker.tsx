import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { charOf } from '../game/characters';
import { CARD_DEFS } from '../game/cards';
import type { Action, TakeView } from '../game/reducer';
import type { TakeArea } from '../game/types';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';
import { rememberPickerOrigin } from './CardTransferLayer';

const LABELS = { weapon: '武器', armor: '防具', plus: '防御座驾', minus: '进攻座驾' };
type Selection = { area: TakeArea; slot?: number; equipmentId?: string };

export function TargetCardPickerHost({ view, dispatch, reduced }: { view: TakeView | null; dispatch: (a: Action) => void; reduced: boolean }) {
  const previous = useRef(view);
  const [expired, setExpired] = useState(false);
  if (view) previous.current = view;
  useLayoutEffect(() => {
    if (view) { setExpired(false); return; }
    if (!previous.current) return;
    const timer = window.setTimeout(() => {
      setExpired(true);
      document.querySelector<HTMLButtonElement>('.stage .actions button:not(:disabled)')?.focus({ preventScroll: true });
    }, reduced ? 0 : 120);
    return () => clearTimeout(timer);
  }, [view?.id, view?.revision, reduced]);
  const shown = view ?? (!expired && !reduced ? previous.current : null);
  return shown ? <TargetCardPicker key={shown.id} view={shown} dispatch={dispatch} closing={!view} /> : null;
}

export function TargetCardPicker({ view, dispatch, closing = false }: { view: TakeView; dispatch: (a: Action) => void; closing?: boolean }) {
  const ref = useRef<HTMLElement>(null), locked = useRef(false);
  const [selected, setSelected] = useState<Selection | null>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.inert = closing;
    if (closing && ref.current?.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
  }, [closing]);
  useEffect(() => {
    setSelected(null); locked.current = false;
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [view.id, view.revision]);
  useEffect(() => {
    if (!selected) return;
    const valid = selected.area === 'hand' ? view.slots.includes(selected.slot!) : view.equipment.some(e => e.area === selected.area && e.card?.id === selected.equipmentId);
    if (!valid) setSelected(null);
  }, [view, selected]);
  const choose = (next: Selection) => setSelected(old => old?.area === next.area && old?.slot === next.slot ? null : next);
  const equipment = selected?.area !== 'hand' ? view.equipment.find(e => e.area === selected?.area)?.card : null;
  const operation = view.mode === 'chai' ? '弃置' : '获得';
  const context = view.context === 'weian' ? '危安·二' : view.mode === 'chai' ? '过河拆桥' : '顺手牵羊';
  const summary = !selected ? '尚未选择卡牌' : selected.area === 'hand' ? `已选：第${selected.slot! + 1}张未知手牌` : `已选：${equipment ? CARD_DEFS[equipment.kind].name : '装备'}`;
  return <div className={`target-picker-overlay${closing ? ' is-closing' : ''}`} aria-hidden={closing || undefined} onPointerDown={e => e.stopPropagation()}>
    <section ref={ref} className={`target-card-picker mode-${view.mode}`} role="dialog" aria-modal="true" aria-label={`${context}·${operation}${view.name}的牌`} onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSelected(null); }
      if (e.key === 'Tab') {
        const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); buttons[buttons.length - 1]?.focus(); }
        else if (!e.shiftKey && i === buttons.length - 1) { e.preventDefault(); buttons[0]?.focus(); }
      }
    }}>
      <header className="target-picker-head"><img src={charOf(view.charId).portrait} alt="" /><div><span>{context} · {operation} 1 张</span><h2>{view.name}的牌区</h2><p>{view.mode === 'chai' ? '选择一张牌弃置，确认后进入弃牌堆。' : '选择一张牌获得，装备也进入你的手牌。'}</p></div></header>
      <div className="target-picker-body">
        <section className="target-hand-zone" aria-label="目标手牌区"><h3>手牌区 <small>{view.slots.length} 张 · 牌面未知</small></h3>
          <div className="target-hand-grid">{view.slots.map(slot => <button key={slot} type="button" className="target-choice-card" data-picker-slot={`hand-${slot}`} aria-label={`对方第${slot + 1}张手牌，牌面未知`} aria-pressed={selected?.area === 'hand' && selected.slot === slot} onClick={() => choose({ area: 'hand', slot })}><CardBack />{selected?.area === 'hand' && selected.slot === slot && <span className="target-selected-mark">已选</span>}</button>)}</div>
          {!view.slots.length && <p className="target-empty-hand">无可选择的手牌</p>}
        </section>
        <section className="target-equip-zone" aria-label="目标装备区"><h3>装备区 <small>公开信息</small></h3><div className="target-equip-grid">{view.equipment.map(({ area, card }) => <div key={area} className="target-equip-slot"><h4>{LABELS[area]}</h4>{card ? <><button type="button" className="target-choice-card" data-picker-slot={area} aria-label={`选择${LABELS[area]}：${CARD_DEFS[card.kind].name}`} aria-pressed={selected?.area === area} onClick={() => choose({ area, equipmentId: card.id })}><CardFace card={card} />{selected?.area === area && <span className="target-selected-mark">已选</span>}</button><span className="target-equip-caption">{CARD_DEFS[card.kind].name}</span></> : <div className="target-equip-empty" aria-label={`${LABELS[area]}未装备`}>未装备</div>}</div>)}</div></section>
        <p className="target-equipment-description">{equipment ? CARD_DEFS[equipment.kind].text : '点击牌面单选，再次点击清除；对方手牌保持背面。'}</p>
      </div>
      <footer className="target-picker-footer"><div role="status" aria-live="polite"><strong>{summary}</strong><small>已选 {selected ? '1' : '0'}/1</small></div><div className="target-picker-actions"><button type="button" className="btn btn-secondary" disabled={!selected} onClick={() => setSelected(null)}>清除选择</button><button type="button" className={`btn ${view.mode === 'chai' ? 'btn-danger' : 'btn-primary'}`} disabled={!selected} title={selected ? undefined : '请先选择一张牌'} onClick={() => {
        if (!selected || locked.current) return;
        locked.current = true;
        const key = selected.area === 'hand' ? `hand-${selected.slot}` : selected.area;
        const el = ref.current?.querySelector(`[data-picker-slot="${key}"]`);
        if (el) rememberPickerOrigin(view.id, el.getBoundingClientRect());
        dispatch({ type: 'PICK_CARD', requestId: view.id, revision: view.revision, area: selected.area, slot: selected.slot });
      }}>确认{operation}</button></div></footer>
    </section>
  </div>;
}
