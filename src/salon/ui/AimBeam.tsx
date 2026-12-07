import { memo } from 'react';
import { AIM_IMPACT_MS } from './boardTiming';
import { FX_SLOW } from '../theme';

export interface AimGeom {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  key: number;
  /** 群体锦囊依次发出时的延迟（毫秒） */
  delay?: number;
}



/** 指向特效总时长（毫秒）：光束生长 → 光点流过 → 目标受击光晕 → 淡出 */
export const AIM_MS = 1150 * FX_SLOW;

/**
 * 【杀】的指向光束：从出手者到目标的一道弧形红光。
 * 光束由源头逐渐亮起并向目标延伸，源头端淡、目标端浓；
 * 随后一粒亮点沿光束滑向目标，在目标处泛起一圈红晕。
 */
export const AimBeam = memo(function AimBeam({ g }: { g: AimGeom }) {
  const dx = g.x2 - g.x1;
  const dy = g.y2 - g.y1;
  const len = Math.hypot(dx, dy) || 1;
  // 控制点：在连线中点沿法线偏移，弧线朝牌桌中央拱起，始终留在画面内
  const mx = (g.x1 + g.x2) / 2;
  const my = (g.y1 + g.y2) / 2;
  let nx = -dy / len;
  let ny = dx / len;
  const toCenterX = window.innerWidth / 2 - mx;
  const toCenterY = window.innerHeight * 0.45 - my;
  if (nx * toCenterX + ny * toCenterY < 0) {
    nx = -nx;
    ny = -ny;
  }
  const bend = Math.min(110, len * 0.12);
  const cx = mx + nx * bend;
  const cy = my + ny * bend;
  const d = `M ${g.x1} ${g.y1} Q ${cx} ${cy} ${g.x2} ${g.y2}`;
  const id = `aim${g.key}`;

  return (
    <svg className="aim" aria-hidden style={{ ['--aim-travel' as string]: AIM_IMPACT_MS+'ms', ['--d' as string]: `${g.delay ?? 0}ms` }}>
      <defs>
        <linearGradient id={`${id}-grad`} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
          <stop offset="0" stopColor="#b08d57" stopOpacity="0" />
          <stop offset="0.25" stopColor="#c09a5c" stopOpacity="0.22" />
          <stop offset="0.75" stopColor="#e0bb79" stopOpacity="0.62" />
          <stop offset="1" stopColor="#ffe6b8" stopOpacity="0.9" />
        </linearGradient>
        <filter id={`${id}-blur`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id={`${id}-soft`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <radialGradient id={`${id}-flare`}>
          <stop offset="0" stopColor="#ffeccb" stopOpacity="0.85" />
          <stop offset="0.35" stopColor="#c9a15e" stopOpacity="0.42" />
          <stop offset="1" stopColor="#8f6d33" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="aim-beam">
        {/* 外层辉光：宽而模糊 */}
        <path className="aim-glow" d={d} pathLength={1} stroke={`url(#${id}-grad)`} filter={`url(#${id}-blur)`} />
        {/* 中层：柔和光带 */}
        <path className="aim-band" d={d} pathLength={1} stroke={`url(#${id}-grad)`} filter={`url(#${id}-soft)`} />
        {/* 内芯：细而亮 */}
        <path className="aim-core" d={d} pathLength={1} stroke={`url(#${id}-grad)`} />
      </g>
      {/* 沿光束滑行的亮点 */}
      <circle className="aim-spark" r="6" fill="#fff1cf" filter={`url(#${id}-soft)`} opacity="0">
        <animateMotion path={d} begin={`${(g.delay ?? 0) / 1000}s`} dur={`${AIM_IMPACT_MS / 1000}s`} fill="freeze" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.2 1" />
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.8;1" begin={`${(g.delay ?? 0) / 1000}s`} dur={`${(AIM_IMPACT_MS + 45) / 1000}s`} fill="freeze" />
      </circle>
      {/* 目标处受击光晕 */}
      <circle className="aim-flare" cx={g.x2} cy={g.y2} r="70" fill={`url(#${id}-flare)`} />
    </svg>
  );
});
