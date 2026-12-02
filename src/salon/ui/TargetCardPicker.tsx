import {SheetClock} from '../online/DecisionClock';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {cardRule} from '../game/cardRules';
import { CARD_DEFS } from '../game/cards';
import type { Action, TakeView } from '../game/reducer';
import { plateArt } from './SkillStudio';
import { displayOf,formOf } from '../game/characters';
import type { Player,TakeArea } from '../game/types';
import { CardBack } from './CardBack';
import { CardFace, cardScene } from './CardFace';
import { rememberPickerOrigin } from './CardTransferLayer';

const LABELS = { weapon: '武器', armor: '防具', plus: '防御座驾', minus: '进攻座驾' };
type Selection = { area: TakeArea; slot?: number; equipmentId?: string };

export function TargetCardPickerHost({ view, dispatch, reduced,players }: {players?:Player[]; view: TakeView | null; dispatch: (a: Action) => void; reduced: boolean }) {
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
  return shown ? <TargetCardPicker key={shown.id} players={players} view={shown} dispatch={dispatch} closing={!view} /> : null;
}

export function TargetCardPicker({ view, dispatch,closing = false,players }: {players?:Player[]; view: TakeView; dispatch: (a: Action) => void; closing?: boolean }) {
  const ref = useRef<HTMLElement>(null), locked = useRef(false);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [previewArea,setPreviewArea]=useState<TakeArea|null>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.inert = closing;
    if (closing && ref.current?.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
  }, [closing]);
  useEffect(() => {
    setSelected(null); setPreviewArea(null); locked.current = false;
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
  }, [view.id, view.revision]);
  useEffect(() => {
    if (!selected) return;
    const valid = selected.area === 'hand' ? view.slots.includes(selected.slot!) : view.equipment.some(e => e.area === selected.area && e.card?.id === selected.equipmentId);
    if (!valid) setSelected(null);
  }, [view, selected]);
  const choose = (next: Selection) => setSelected(old => old?.area === next.area && old?.slot === next.slot ? null : next);
  const equipment = selected?.area !== 'hand' ? view.equipment.find(e => e.area === selected?.area)?.card : null;
  const operation = view.mode === 'chai' ? '弃置' : '获得';
  const equips = view.equipment.flatMap(({area,card})=>card ? [{area,card}] : []);
  const handCount = view.slots.length;
  const source=players?.[view.source],target=players?.[view.target];
  const scene=view.context && view.context!=='ansha' && source ? plateArt(source.charId) : cardScene(view.context==='ansha'?'ansha':view.mode);
  const portrait=target?displayOf(target.charId,formOf(target)).portrait:view.portrait;
  const handFace = selected?.area==='hand' ? view.ownHand?.[selected.slot!] : null;
  const choice = equipment ? CARD_DEFS[equipment.kind].name : handFace ? CARD_DEFS[handFace.kind].name : selected ? (view.ownHand?'墨水手牌':'暗手牌') : '选择一张牌';
  const destination = view.mode==='chai' ? '弃牌堆' : '你的手牌';
  const split = handCount>0 && equips.length>0;
  const preview = equips.find(e=>e.area===previewArea)?.card ?? equipment;
  const guide = view.context==='ansha' ? '弃置一件防具或座驾，免除本次伤害。'
    : split && !view.ownHand ? '手牌暗选，装备明选。' : `选择一张要${operation}的牌。`;
  const handColumns=Math.min(handCount,split?5:6);
  const widths={'--hand-width':`${handColumns}fr`,'--equip-width':`${equips.length}fr`,
    '--panel-width':`${Math.max(split?530:390,Math.min(880,110+(handColumns+equips.length)*96))}px`} as CSSProperties;
  // 确认：按钮与双击共用
  const confirmPick = (sel: Selection | null) => {
    if (!sel || locked.current) return;
    locked.current = true;
    const key = sel.area === 'hand' ? `hand-${sel.slot}` : sel.area;
    const el = ref.current?.querySelector(`[data-picker-slot="${key}"]`);
    if (el) rememberPickerOrigin(view.id, el.getBoundingClientRect());
    dispatch({ type: 'PICK_CARD', requestId: view.id, revision: view.revision, area: sel.area, slot: sel.slot });
  };
  return <div className={`target-picker-overlay${closing ? ' is-closing' : ''}`} aria-hidden={closing || undefined} onPointerDown={e => e.stopPropagation()}>
    <section ref={ref} className={`target-card-picker mode-${view.mode}${split?' split-zones':''}`} style={widths} role="dialog" aria-modal="true" aria-label={`${view.label}·${operation}${view.name}的牌`} onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSelected(null); }
      if (e.key === 'Tab') {
        const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); buttons[buttons.length - 1]?.focus(); }
        else if (!e.shiftKey && i === buttons.length - 1) { e.preventDefault(); buttons[0]?.focus(); }
      }
    }}>
      <header className="target-picker-head">
        <img className="target-scene" src={scene} alt="" draggable={false}/>
        <div className="target-title">
          <span>{view.context && view.context!=='ansha'?'角色技能':'锦囊'}</span>
          <h2>{view.label}</h2>
        </div>
        <div className="target-person"><img src={portrait} alt="" draggable={false}/><div><small>目标</small><strong>{view.name}</strong></div></div>
      </header>
      <SheetClock/>
      <div className="target-picker-body">
        {!!view.slots.length && <section className="target-hand-zone" aria-label="目标手牌区"><h3>手牌<small>{handCount}</small></h3>
          <div className="target-hand-grid">{view.slots.map(slot => {
            const face = view.ownHand?.[slot];
            const active = selected?.area === 'hand' && selected.slot === slot;
            const label = face ? CARD_DEFS[face.kind].name : `${view.ownHand ? '自己的' : '对方'}第${slot + 1}张${view.ownHand?'墨水手牌':'手牌'}，牌面未知`;
            return <button key={slot} type="button" className="target-choice-card" data-picker-slot={`hand-${slot}`} aria-label={label} aria-pressed={active} onClick={() => choose({ area: 'hand', slot })} onDoubleClick={() => confirmPick({ area: 'hand', slot })}>
              {face ? <CardFace card={face} /> : view.ownHand ? <span className="card-face card-ink-hidden"><b>墨</b></span> : <CardBack />}
              {active && <span className="target-selected-mark">已选</span>}
            </button>;
          })}</div>
        </section>}
        {equips.length>0 && <section className="target-equip-zone" aria-label="目标装备区">
          <h3>装备<small>{equips.length}</small></h3>
          <div className="target-equip-grid">{equips.map(({area,card}) => {
            const item={area,equipmentId:card.id};
            const active=selected?.area===area;
            return <div key={area} className="target-equip-slot">
              <button type="button" className="target-choice-card" data-picker-slot={area} aria-label={`选择${LABELS[area]}：${CARD_DEFS[card.kind].name}`}
                aria-pressed={active} onPointerEnter={()=>setPreviewArea(area)} onPointerLeave={()=>setPreviewArea(null)} onFocus={()=>setPreviewArea(area)} onBlur={()=>setPreviewArea(null)} onClick={()=>choose(item)} onDoubleClick={()=>confirmPick(item)}>
                <CardFace card={card}/>{active && <span className="target-selected-mark">已选</span>}
              </button>
              <span className="target-equip-caption">{LABELS[area]}</span>
            </div>;
          })}</div>
        </section>}
        {equips.length>0 && <p className="target-equipment-description">{preview
          ? <><strong>{CARD_DEFS[preview.kind].name}</strong>{cardRule(preview.kind).effect}</> : guide}</p>}
      </div>
      <footer className="target-picker-footer">
        <div className="target-destination" aria-live="polite"><span>{choice}</span><i aria-hidden="true">→</i><strong>{destination}</strong></div>
        <div className="target-picker-actions">
          <button type="button" className="btn btn-secondary" disabled={!selected} onClick={()=>setSelected(null)}>清除选择</button>
          <button type="button" className="btn target-confirm" disabled={!selected} onClick={()=>confirmPick(selected)}>确认{operation}</button>
        </div>
      </footer>
    </section>
  </div>;
}
