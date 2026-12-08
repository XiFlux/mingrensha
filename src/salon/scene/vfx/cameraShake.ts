import { useLayoutEffect, type RefObject } from 'react';

interface ShakeImpulse {
  intensity: number;
  durationMs: number;
  dirX: number;
  dirY: number;
}

const listeners = new Set<() => void>();
const sample = { x: 0, y: 0, active: false };
let enabled = false;
let start = 0, duration = 0, amplitude = 0, axisX = 0, axisY = 0;

/** The translation currently applied to .stage, in viewport CSS pixels. */
export const stageTranslation = { x: 0, y: 0 };

export function subscribeCameraShake(wake: () => void) {
  listeners.add(wake);
  return () => { listeners.delete(wake); };
}

/** Intensity is normalized to 0..1. A subsequent hit renews the remaining trauma. */
export function triggerCameraShake({ intensity, durationMs, dirX, dirY }: ShakeImpulse) {
  if (!enabled || document.hidden || !(intensity > 0 && durationMs > 0)
    || !Number.isFinite(intensity + durationMs + dirX + dirY)) return;
  const now = performance.now();
  const remaining = duration ? Math.max(0, 1 - (now - start) / duration) : 0;
  amplitude = Math.min(1, intensity + amplitude * remaining * remaining);
  start = now;
  duration = durationMs;
  const length = Math.hypot(dirX, dirY);
  axisX = length ? dirX / length : 0;
  axisY = length ? dirY / length : -1;
  listeners.forEach(wake => wake());
}

/** Read-only, reused sample. Positive x is right and positive y is down. */
export function sampleCameraShake(nowMs: number): Readonly<typeof sample> {
  const t = Math.max(0, nowMs - start);
  sample.active = enabled && t < duration;
  if (!sample.active) {
    sample.x = sample.y = 0;
    return sample;
  }
  const u = t / duration;
  const envelope = (1 - u) * (1 - u) * amplitude;
  const kick = 6 * (1 + 7 * u) * Math.exp(-7 * u);
  sample.x = envelope * (axisX * kick + .76 * Math.sin(t * .19));
  sample.y = envelope * (axisY * kick + .59 * Math.sin(t * .23));
  return sample;
}

/** Same animation-frame timestamp for CSS and both independent R3F roots. */
export function stageFrameTime() {
  return Number(document.timeline.currentTime ?? performance.now());
}

export function useStageShake(stageRef: RefObject<HTMLElement>, reduced: boolean) {
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || reduced) return;
    enabled = true;
    let frame = 0;
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = duration = amplitude = 0;
      stageTranslation.x = stageTranslation.y = 0;
      stage.style.removeProperty('--shake-x');
      stage.style.removeProperty('--shake-y');
    };
    const tick = (now: number) => {
      const { x, y, active } = sampleCameraShake(now);
      if (!active || document.hidden) { clear(); return; }
      stageTranslation.x = x;
      stageTranslation.y = y;
      stage.style.setProperty('--shake-x', x + 'px');
      stage.style.setProperty('--shake-y', y + 'px');
      frame = requestAnimationFrame(tick);
    };
    const off = subscribeCameraShake(() => {
      if (!frame) frame = requestAnimationFrame(tick);
    });
    const visibility = () => { if (document.hidden) clear(); };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      enabled = false;
      off();
      document.removeEventListener('visibilitychange', visibility);
      clear();
    };
  }, [stageRef, reduced]);
}
