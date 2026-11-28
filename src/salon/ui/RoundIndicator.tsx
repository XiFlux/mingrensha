import { useEffect, useRef } from 'react';
import type { GameState } from '../game/types';

type RoundState = Pick<GameState, 'round' | 'phase' | 'huidi' | 'players'>;

export function RoundIndicator({ state, label }: { state: RoundState; label: string }) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const schedule = state.huidi;

  useEffect(() => {
    const panel = disclosure.current;
    if (!panel) return;
    function outside(event: PointerEvent) {
      if (panel && !panel.contains(event.target as Node)) panel.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !panel?.open) return;
      event.stopImmediatePropagation();
      panel.open = false;
      panel.querySelector('summary')?.focus({ preventScroll: true });
    }
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [Boolean(schedule)]);

  const roundAttrs = { 'data-phase': state.phase, 'data-round': state.round };
  if (!schedule) {
    return <div className="tb-phase" {...roundAttrs} aria-live="polite">{label}</div>;
  }
  const flooding = state.round === schedule.floodRound && state.players.some(p => p.alive && p.chongyan);
  const remaining = state.players.filter(p => p.alive && p.yuhuo).length;
  const active = flooding ? '冲淹' : remaining ? '余祸' : state.round < schedule.floodRound ? '毁堤' : '';
  return (
    <details className="table-round" ref={disclosure}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.open = false; }}>
      <summary className="tb-phase" {...roundAttrs} aria-label={`${label}，${active ? active + '，' : ''}查看毁堤进程`}
        onKeyDown={event => { if (event.key === ' ') event.stopPropagation(); }}>
        <span aria-live="polite">{label}{active && <b className="round-skill">{active}</b>}</span>
        <i className="round-caret" aria-hidden="true" />
      </summary>
      <div className="round-schedule" role="group" aria-label="毁堤进程">
        <strong>毁堤进程</strong>
        <div className={flooding ? 'current' : undefined}><span>第 {schedule.floodRound} 轮</span><b>冲淹</b></div>
        <div className={remaining ? 'current' : undefined}><span>第 {schedule.aftermathRound} 轮</span><b>余祸</b></div>
        <small>{state.round < schedule.aftermathRound ? '余祸待生效' : remaining ? `余祸当前持有 ${remaining} 人` : '余祸已清除'}</small>
      </div>
    </details>
  );
}
