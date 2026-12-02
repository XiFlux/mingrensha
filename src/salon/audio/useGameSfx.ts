import { pickVoice } from './skillLines';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GameState } from '../game/types';
import { charOf,formOf } from '../game/characters';
import { afterCardVoices, clearCardVoices } from './cardVoice';
import { setMusicScene, type MusicScene } from './music';
import { cardSfx, getSfxPrefs, playCardVoice, playSfx, playVoice, setSfxPrefs, subscribeSfx } from './sfx';

type HitSnapshot = Pick<GameState, 'hurt' | 'healthLossCues'>;
export function hitFeedback(previous: HitSnapshot, current: HitSnapshot) {
  if (!current.healthLossCues) {
    const h = current.hurt;
    return h && h.key !== previous.hurt?.key ? [{pid:h.playerId,sound:'hurt' as const,amount:h.amount}] : [];
  }
  const history = previous.healthLossCues;
  const last = history?.[history.length - 1]?.id ?? -1;
  const hits = new Map<number, {pid:number; sound:'hurt'|'hp-loss'; amount:number}>();
  for (const cue of current.healthLossCues) {
    if (cue.id <= last) continue;
    const hit = hits.get(cue.event);
    if (hit) hit.amount += cue.amount;
    else hits.set(cue.event, {pid:cue.pid, sound:cue.cause === 'damage' ? 'hurt' : 'hp-loss', amount:cue.amount});
  }
  return [...hits.values()];
}

/** 当前需要本人做的决定：返回一个能区分“新请求”的键，没有则为 null */
function decisionKey(g: GameState): string | null {
  const HUMAN = g.viewerId ?? 0;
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
  if(pr.type==='package')return 'package/'+pr.windowId;
  if (pr.type==='qianru') return `qianru:${pr.event}`;
  if (pr.type==='yince') return `yince:${g.round}:${pr.victim}`;
  return `skill:${pr.type}:${'queue' in pr ? pr.queue.length : ''}:${'stage' in pr ? pr.stage : ''}`;
}

/** 对局音效：对比前后两份对局状态，只由状态变化触发，不改动任何规则逻辑 */
export function useGameSfx(s: GameState, connected = true, openingSound = true) {
  const HUMAN = s.viewerId ?? 0;
  const alive = s.players.filter(player => player.alive).length;
  const late = alive <= 2 || (s.players.length >= 5 && alive <= 3);
  const scene: MusicScene = s.result || s.phase === 'over' ? null : late ? 'endgame' : 'table';
  const dying = Boolean(s.dying) || s.phase === 'dying';
  useEffect(() => { setMusicScene(scene, dying); }, [scene, dying]);
  const resultSound = useRef<AbortController | null>(null);
  const hitPlayback = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!connected) return;
    const controller = new AbortController();
    hitPlayback.current = controller;
    return () => { controller.abort(); };
  }, [connected]);
  const opening = useRef(s);
  useEffect(() => {
    const first = opening.current;
    if (!openingSound || first.online || first.round !== 1 || first.turnSerial !== 1) return;
    const voiced=first.boardCues?.filter(c=>c.kind==='skill-voice')??[];
    const initial=voiced.length?voiced:first.boardCues?.filter(c=>c.kind==='skill-activation')??[];
    const timer=window.setTimeout(()=>{
      for(const cue of initial){
        const actor=first.players[cue.pid];if(!actor)continue;
        if(cue.kind==='skill-voice'){playVoice(cue.key,actor.seat);continue;}
        if(cue.kind!=='skill-activation')continue;
        const form=formOf(actor),key=pickVoice(actor.charId,cue.skill,form===true?'awakened':form||'default',0,cue.level??actor.packLevels?.[cue.skill]);
        if(key)playVoice(key,actor.seat);
      }
    },0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => () => {
    resultSound.current?.abort();
    clearCardVoices();
  }, []);
  const rotations=useRef(new Map<string,number>());
  const prev = useRef<GameState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = connected ? s : null;
    if (!connected) { clearCardVoices(); return; }
    if (!p) {
      if (s.skillPrompt?.type==='qianru' && s.skillPrompt.source===HUMAN) playSfx('cai-ruler',{delay:200});
      return;
    }
    const seatOf = (pid: number) => s.players[pid]?.seat;
    // 牌桌重绘和联机重连都不重播历史报牌。同一结算内的响应逐张入队。
    const lastCall = p.cardCalls?.[p.cardCalls.length - 1]?.id ?? 0;
    for (const call of s.cardCalls ?? []) {
      if (call.id <= lastCall) continue;
      const actor = s.players[call.pid];
      if (actor) playCardVoice(call.kind, charOf(actor.charId).female, actor.seat);
    }

    const dodged = s.dodge && s.dodge.key !== p.dodge?.key ? s.dodge : null;
    if (dodged) playSfx('dodge', { seat: seatOf(dodged.playerId), delay: 95 });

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
    hitFeedback(p, s).forEach((hit, i) => {
      const brokeThrough = (p.players[hit.pid]?.armorPoints ?? 0) > (s.players[hit.pid]?.armorPoints ?? 0);
      playSfx(hit.sound, {seat:seatOf(hit.pid), n:hit.amount, delay:(brokeThrough ? 65 : 25) + i * 75, signal:hitPlayback.current?.signal});
    });

    const lastCue = p.boardCues?.[p.boardCues.length - 1]?.id ?? 0;
    const fresh=(s.boardCues??[]).filter(c=>c.id>lastCue);
    const voiced=new Set(fresh.flatMap(c=>c.kind==='skill-voice'?[c.key]:[]));
    const triggerVoice=(pid:number,skill:string,level?:number)=>{
      const actor=s.players[pid];if(!actor)return;
      const form=formOf(actor), label=form===true?'awakened':form||'default';
      const group=actor.charId+'/'+skill+'/'+label+'/'+(level??'');
      const count=rotations.current.get(group)??0;
      const key=pickVoice(actor.charId,skill,label,count,level??actor.packLevels?.[skill]);
      if(!key || [...voiced].some(c=>c.split('/')[0]===actor.charId && (c.split('/')[1]===skill || c.split('/')[1].startsWith(skill+'-'))))return;
      rotations.current.set(group,count+1);playVoice(key,actor.seat);
    };
    for(const cue of fresh){if(cue.kind==='skill-activation')triggerVoice(cue.pid,cue.skill,cue.level);else if(cue.kind==='death')triggerVoice(cue.pid,'death');}
    // 回复体力 / 阵亡
    s.players.forEach((pl, i) => {
      const before = p.players[i];
      if (!before) return;
      if ((pl.armorPoints ?? 0) < (before.armorPoints ?? 0)) playSfx('armor', { seat: pl.seat, delay: 15 });
      if (pl.alive && pl.hp > before.hp) playSfx('heal', { seat: pl.seat, delay: 120 });
      if (before.alive && !pl.alive){playSfx('death', { seat: pl.seat, delay: 250 });if(!fresh.some(cue=>cue.kind==='death'&&cue.pid===pl.id))triggerVoice(pl.id,'death');}
    });

    // 摸牌
    if (s.lastDraw && s.lastDraw.key !== p.lastDraw?.key) {
      const n = Math.min(3, s.lastDraw.count);
      for (let i = 0; i < n; i++) playSfx('draw', { seat: seatOf(s.lastDraw.pid), delay: (s.cardMoves?.some(e=>e.id>(p.cardMoveSeq??0)&&e.reason==='flood'&&e.from.pid===s.lastDraw?.pid) ? 970 : 0) + i * 110 });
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
    if (k && k !== decisionKey(p)) {
      const cue=s.skillPrompt?.type==='qianru'?'cai-ruler':s.skillPrompt?.type==='yince'?'cai-mercy':'alert';
      playSfx(cue,{delay:200});
    }

    // 牌的转移：从来源拿起，飞到落点时落下（摸牌另有牌堆音）
    const trickRequests = new Set<number>();
    for (const cue of s.boardCues ?? []) {
      if (cue.id <= lastCue) continue;
      if (cue.kind === 'skill-voice') playVoice(cue.key, seatOf(cue.pid));
      if (cue.kind === 'skill-activation') {
        if (cue.skill === 'huidi' || cue.skill === 'fenggong') playSfx(cue.skill, {seat: seatOf(cue.pid)});
        if (cue.skill === 'xiongbo' && !p.players[cue.pid]?.xiongboUsed && s.players[cue.pid]?.xiongboUsed) {
          playSfx('ink-boil', {seat: seatOf(cue.pid)});
        }
      }
      if (cue.kind !== 'trick') continue;
      trickRequests.add(cue.requestId);
      playSfx(cue.mode === 'chai' ? 'bridge-break' : 'sleeve-slip', { seat: seatOf(cue.pid) });
    }
    const seenMove = p.cardMoveSeq ?? 0;
    (s.cardMoves ?? []).filter((e) => e.id > seenMove && e.reason !== 'draw' && e.reason !== 'flood' && e.reason !== 'use' &&
      !(e.reason === 'discard' && s.discardFx && s.discardFx.key !== p.discardFx?.key && s.discardFx.cards.some(c => c.id === e.card.id))).slice(0, 4).forEach((e, i) => {
      const fromSeat = e.from.pid === undefined ? undefined : seatOf(e.from.pid);
      const toSeat = e.to.pid === undefined ? undefined : seatOf(e.to.pid);
      if (!trickRequests.has(e.requestId ?? -1)) playSfx('lift', { seat: fromSeat, delay: i * 80 });
      playSfx(e.to.area === 'discard' ? 'discard' : 'land', { seat: toSeat, n: 1, delay: i * 80 + 430 });
    });

    // 对局结束
    if (!s.result && p.result) resultSound.current?.abort();
    if (s.result && !p.result && !s.result.abandoned && s.result.winners.length) {
      const signal = (resultSound.current = new AbortController()).signal;
      const cue = s.result.winners.includes(HUMAN) ? 'win' : 'lose';
      void afterCardVoices().then(() => { if (!signal.aborted) playSfx(cue, { delay: 500, signal }); });
    }

    // 本人选牌 / 选目标 / 选弃牌。牌已打出或弃置导致的“清空选择”不算主动取消，不播放取消声
    const human = s.players[HUMAN];
    const committed = (id: string | null) => !!id && !human?.hand.some((c) => c.id === id);
    if (s.selectedCardId !== p.selectedCardId && !(s.selectedCardId === null && committed(p.selectedCardId))) playSfx(s.selectedCardId ? 'select' : 'deselect');
    if (s.discardSel.length > p.discardSel.length) playSfx('select');
    else if (s.discardSel.length < p.discardSel.length && !p.discardSel.some((id) => committed(id))) playSfx('deselect');
    if (s.selectedTargets.length > p.selectedTargets.length) playSfx('target');
  }, [s, connected]);
}

/** 设置面板用：读写音效开关与音量 */
export function useSfxPrefs() {
  const prefs = useSyncExternalStore(subscribeSfx, getSfxPrefs);
  return [prefs, setSfxPrefs] as const;
}
