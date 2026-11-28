import { useMemo } from 'react';
import { backdropCanvas } from '../scene/backdrop';

/** 远景层：护墙板、磨砂玻璃窗与城市灯影，置于三维牌桌之后，整体压暗 */
export function Backdrop() {
  const url = useMemo(() => backdropCanvas().toDataURL('image/jpeg', 0.86), []);
  return (
    <div className="backdrop" aria-hidden>
      <div className="backdrop-wall" style={{ backgroundImage: `url(${url})` }} />
      <div className="backdrop-floor" />
    </div>
  );
}
