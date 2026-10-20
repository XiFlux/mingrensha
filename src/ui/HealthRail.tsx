/**
 * 体力：竖条顶部写“当前/上限”，下方一列太阳。满血为象牙白太阳，失血为暗铜凹槽，仅剩 1 点时最后一颗泛朱红微光。
 * 太阳图标由 Image 2.5 生成（public/assets/ui/hp-sun.png），以 CSS 遮罩取其轮廓：满血填象牙白，失血填暗铜并做内凹渐变。
 */
export function HealthRail({ hp, maxHp }: { hp: number; maxHp: number }) {
  const health = Math.max(0, Math.min(hp, maxHp));
  return (
    <span className={`health-rail ${health <= 1 ? 'hp-crit' : ''}`} role="img" aria-label={`体力 ${health}/${maxHp}`}>
      <span className="hp-count" aria-hidden>
        {health}/{maxHp}
      </span>
      <span className="hp-suns">
        {Array.from({ length: maxHp }, (_, i) => (
          <span key={i} className={`hp-sun-slot ${maxHp - 1 - i < health ? 'full' : 'empty'}`} aria-hidden>
            <i className="hp-sun-shape" />
          </span>
        ))}
      </span>
    </span>
  );
}
