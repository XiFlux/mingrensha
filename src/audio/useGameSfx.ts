import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GameState } from '../game/types';
import { cardSfx, getSfxPrefs, playSfx, setSfxPrefs, subscribeSfx } from './sfx';

const HUMAN = 0;

/** 当前需要本人做的决定：返回一个能区分“新请求”的键，没有则为 null */
function decisionKey(g: GameState): string | null {
  if (g.phase === 'over') return null;
  if (g.phase === 'respond') return `respond:${g.ask?.need}:${g.ask?.text}:${JSON.stringify(g.pending)}`;
  if (g.phase === 'dying' && g.dying?.queue[0] === HUMAN) return `dying:${g.dying.victim}:${g.players[g.dying.victim]?.hp}`;
  if (g.phase === 'pick') return `pick:${JSON.stringify(g.pending)}`;
  const pr = g.skillPrompt;
  if (g.phase !== 'skill' || !pr) return null;
  const mine =
    pr.type === 'lianmou' || pr.type === 'target' || pr.type === 'wanzun' || pr.type === 'jianswap' ? pr.queue[0] === HUMAN :
    pr.type === 'chongyan' ? pr.playerId === HUMAN :
    pr.type === 'shouxi' ? pr.target === HUMAN :
    'source' in pr ? pr.source === HUMAN : false;
  if (!mine) return null;
  return `skill:${pr.type}:${'queue' in pr ? pr.queue.length : ''}:${'stage' in pr ? pr.stage : ''}`;
}

/** 对局音效：对比前后两份对局状态，只由状态变化触发，不改动任何规则逻辑 */
export function useGameSfx(s: GameState) {
  const prev = useRef<GameState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = s;
    if (!p) return;
    const seatOf = (pid: number) => s.players[pid]?.seat;

    // 打出到公共区的牌
    const seen = new Set(p.table.map((t) => t.seq));
    s.table.filter((t) => !seen.has(t.seq)).slice(0, 3).forEach((t, i) => {
      const judge = t.note.includes('判定');
      playSfx(judge ? 'flip' : 'slap', { seat: seatOf(t.from), delay: i * 90 });
      if (!judge) {
        const name = cardSfx(t.card.kind);
        if (name !== 'slap') playSfx(name, { seat: seatOf(t.from), delay: i * 90 + 70 });
      }
    });

    // 受伤
    if (s.hurt && s.hurt.key !== p.hurt?.key) playSfx('hurt', { seat: seatOf(s.hurt.playerId), n: s.hurt.amount, delay: 60 });

    // 回复体力 / 阵亡
    s.players.forEach((pl, i) => {
      const before = p.players[i];
      if (!before) return;
      if (pl.huidiUsed && !before.huidiUsed) playSfx('huidi', {seat: pl.seat});
      if (pl.lp?.awakened && !before.lp?.awakened) playSfx('fenggong', {seat: pl.seat});
      if (pl.alive && pl.hp > before.hp) playSfx('heal', { seat: pl.seat, delay: 120 });
      if (before.alive && !pl.alive) playSfx('death', { seat: pl.seat, delay: 250 });
    });

    // 摸牌
    if (s.lastDraw && s.lastDraw.key !== p.lastDraw?.key) {
      const n = Math.min(3, s.lastDraw.count);
      for (let i = 0; i < n; i++) playSfx('draw', { seat: seatOf(s.lastDraw.pid), delay: i * 110 });
    }

    // 弃牌
    if (s.discardFx && s.discardFx.key !== p.discardFx?.key) playSfx('discard', { seat: seatOf(s.discardFx.pid), n: s.discardFx.cards.length });

    // 回合交替
    if (s.turn !== p.turn && s.phase !== 'over') {
      if (s.turn === HUMAN) playSfx('bell', { delay: 150 });
      else playSfx('chip', { seat: seatOf(s.turn) });
    }

    // 需要本人表态：每出现一个新的决策请求提醒一次（响应、求桃、各类技能询问），玩家思考时不重复催促
    const k = decisionKey(s);
    if (k && k !== decisionKey(p)) playSfx('alert', { delay: 200 });

    // 牌的转移：从来源拿起，飞到落点时落下（摸牌另有牌堆音）
    const seenMove = p.cardMoveSeq ?? 0;
    (s.cardMoves ?? []).filter((e) => e.id > seenMove && e.reason !== 'draw').slice(0, 4).forEach((e, i) => {
      const fromSeat = e.from.pid === undefined ? undefined : seatOf(e.from.pid);
      const toSeat = e.to.pid === undefined ? undefined : seatOf(e.to.pid);
      playSfx('lift', { seat: fromSeat, delay: i * 80 });
      playSfx(e.to.area === 'discard' ? 'discard' : 'land', { seat: toSeat, n: 1, delay: i * 80 + 430 });
    });

    // 对局结束
    if (s.result && !p.result) playSfx(s.result.winners.includes(HUMAN) ? 'win' : 'lose', { delay: 500 });

    // 本人选牌 / 选目标 / 选弃牌。牌已打出或弃置导致的“清空选择”不算主动取消，不播放取消声
    const human = s.players[HUMAN];
    const committed = (id: string | null) => !!id && !human?.hand.some((c) => c.id === id);
    if (s.selectedCardId !== p.selectedCardId && !(s.selectedCardId === null && committed(p.selectedCardId))) playSfx(s.selectedCardId ? 'select' : 'deselect');
    if (s.discardSel.length > p.discardSel.length) playSfx('select');
    else if (s.discardSel.length < p.discardSel.length && !p.discardSel.some((id) => committed(id))) playSfx('deselect');
    if (s.selectedTargets.length > p.selectedTargets.length) playSfx('target');
  }, [s]);
}

/** 设置面板用：读写音效开关与音量 */
export function useSfxPrefs() {
  const prefs = useSyncExternalStore(subscribeSfx, getSfxPrefs);
  return [prefs, setSfxPrefs] as const;
}
