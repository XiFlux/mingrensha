import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CHARACTERS } from '../game/characters';
import { skillsOf } from '../game/skills';
import type { BoardCue, Player } from '../game/types';
import { packageCharacter } from '../packages/catalog';

let names: Map<string, string> | undefined;
function skillName(id: string, actor?: Player) {
  const skills = actor?.packSheet?.skills ?? (actor && packageCharacter(actor.charId)?.skills);
  const own = skills?.find(skill => skill.id === id);
  if (own) return own.name;
  if (!names) {
    names = new Map([['bahu', '跋扈']]);
    for (const character of CHARACTERS) {
      for (const skill of skillsOf(character.id)) names.set(skill.id, skill.name);
    }
  }
  return names.get(id);
}

interface Flash { name: string; key: number; skill: string; guardBroken?: boolean }
interface TimedFlash extends Flash { pid: number; until: number }
const displayMs = 1200;

export function useSkillActivations(history: BoardCue[] | undefined, players: Player[], connected: boolean, freshGame: boolean) {
  const latest = history?.[history.length - 1]?.id ?? 0;
  const seen = useRef(freshGame ? 0 : latest);
  const wasConnected = useRef(connected);
  const [pending, setPending] = useState<TimedFlash[]>([]);

  useLayoutEffect(() => {
    const previous = seen.current;
    const resumed = !wasConnected.current;
    wasConnected.current = connected;
    if (!connected || resumed || document.hidden) {
      seen.current = latest;
      setPending(old => old.length ? [] : old);
      return;
    }
    if (latest <= previous) return;
    seen.current = latest;
    const added: (Flash & { pid: number })[] = [];
    const lastSkill = new Map<number, string>();
    for (const cue of history ?? []) {
      if (cue.id <= previous || cue.kind !== 'skill-activation') continue;
      const actor = players[cue.pid];
      if (actor && packageCharacter(actor.charId)?.presentation?.effects?.['banner.' + cue.skill]?.preset === 'none') continue;
      // A single area attack can apply the same passive to several targets.
      if (lastSkill.get(cue.pid) === cue.skill) continue;
      lastSkill.set(cue.pid, cue.skill);
      const name = skillName(cue.skill, players[cue.pid]);
      if (name) added.push({pid: cue.pid, key: cue.id, name, skill: cue.skill, guardBroken: cue.guardBroken});
    }
    if (!added.length) return;
    const now = performance.now();
    setPending(old => {
      const queue = old.filter(flash => flash.until > now);
      const endBySeat = new Map(queue.map(flash => [flash.pid, flash.until]));
      for (const flash of added) {
        const until = (endBySeat.get(flash.pid) ?? now) + displayMs;
        queue.push({...flash, until});
        endBySeat.set(flash.pid, until);
      }
      return queue;
    });
  }, [history, players, latest, connected]);

  useEffect(() => {
    if (!pending.length) return;
    const next = Math.min(...pending.map(flash => flash.until));
    const timer = window.setTimeout(() => {
      const now = performance.now();
      setPending(old => old.filter(flash => flash.until > now));
    }, Math.max(1, Math.ceil(next - performance.now())));
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) setPending([]); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const active: Record<number, Flash> = {};
  for (const flash of pending) active[flash.pid] ??= flash;
  return active;
}
