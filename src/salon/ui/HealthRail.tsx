/**
 * 五格以内逐格展示；上限超过五格时，只显示一颗太阳及下方的当前/上限。
 * 太阳图标由 Image 2.5 生成（public/assets/ui/hp-sun.png），以 CSS 遮罩取其轮廓：满血填象牙白，失血填暗铜并做内凹渐变。
 */
export function HealthRail({ hp, maxHp, lost = 0 }: { hp:number; maxHp:number; lost?:number }) {
  const health = Math.max(0, Math.min(hp, maxHp));
  const compact = maxHp > 5 || maxHp === 0;
  return (
    <span className={`health-rail ${health <= 1 ? 'hp-crit' : ''}${compact?' is-long':''}`} data-impact={lost > 0 || undefined} role="img" aria-label={`体力 ${health}/${maxHp}`}>
      <span className="hp-suns">
        {Array.from({ length: compact ? 1 : maxHp }, (_, i) => (
          <span key={i} data-emptied={!compact && maxHp-1-i >= health && maxHp-1-i < hp+lost || undefined} className={`hp-sun-slot ${(compact ? health > 0 : maxHp - 1 - i < health) ? 'full' : 'empty'}`} aria-hidden>
            <i className="hp-sun-shape" />
          </span>
        ))}
      </span>
      {compact && <span className="hp-count" aria-hidden><span>{health}</span><span>/</span><span>{maxHp}</span></span>}
    </span>
  );
}
