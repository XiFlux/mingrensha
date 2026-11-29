import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * 规则快照保留最后一次事件；只有新编号代表新反馈。
 * 首份快照作为基线（重连不重播），空事件立即清理，计时不受重复收包或设置变化影响。
 * 每局由 GameScreen 的 key 重置；事件编号使用规则层递增的 seq。
 */
export function useTransientBattleEvent<T extends { key: number }>(event: T | null, durationMs: number): T | null {
  const seen = useRef(event?.key ?? -1);
  const [playback, setPlayback] = useState<{ event: T; until: number } | null>(null);

  useLayoutEffect(() => {
    if (!event) {
      setPlayback(null);
      return;
    }
    if (event.key <= seen.current) return;
    seen.current = event.key;
    setPlayback({ event, until: performance.now() + durationMs });
  }, [event, durationMs]);

  // 计时属于这一次播放，而不是服务器传来的对象，避免收包时取消或延长旧计时器。
  useEffect(() => {
    if (!playback) return;
    const timer = window.setTimeout(() => setPlayback(null), Math.max(0, playback.until - performance.now()));
    return () => window.clearTimeout(timer);
  }, [playback]);

  return playback?.event ?? null;
}
