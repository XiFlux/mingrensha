import {useEffect, useRef, useState} from 'react';
import type {GameState} from '../game/types';
import {cutinDuration, type Cutin, type CutinPresentation} from '../ui/SkillCutin';
import {playSfx} from '../audio/sfx';
import {localCall} from './adapter';

export function useLocalSkillCutin(state: GameState, reduced: boolean): Cutin | null {
  const seen = useRef(new Map<number, string>());
  const [cutin, setCutin] = useState<Cutin | null>(null);
  useEffect(() => {
    for (const player of state.players) {
      if (!player.wjw) continue;
      const previous = seen.current.get(player.id);
      const mission = player.wjw.mission;
      seen.current.set(player.id, mission);
      if (previous !== 'pending' || mission === 'pending') continue;
      if (reduced) { playSfx('skill'); continue; }
      const kind = mission === 'success' ? 'chaocuo-success' : 'chaocuo-fail';
      const presentation = localCall<CutinPresentation | null>('effectPresentation', state, player.id, kind);
      setCutin({key: Date.now(), kind, charId: player.charId, presentation: presentation ?? undefined});
      playSfx('fenggong');
    }
  }, [state.players, reduced]);
  useEffect(() => {
    if (!cutin) return;
    if (reduced) { setCutin(null); return; }
    const timer = window.setTimeout(() => setCutin(null), cutinDuration(cutin));
    return () => window.clearTimeout(timer);
  }, [cutin, reduced]);
  return reduced ? null : cutin;
}
