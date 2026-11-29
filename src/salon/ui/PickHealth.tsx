/** 选角属性，包含调用方已计算的身份加成；不复用战斗血条的布局和警报。 */
export function PickHealth({ hp, maxHp, armor = 0, compact = false }: { hp: number; maxHp: number; armor?:number; compact?: boolean }) {
  return <span className={`pick-health${compact ? ' compact' : ''}`} role="img" aria-label={`起始体力${hp}，体力上限${maxHp}，初始护甲${armor}`}>
    <span className="pick-health-label" aria-hidden>起始体力</span>
    <span className="pick-health-stamps" aria-hidden>{Array.from({ length: maxHp }, (_, i) => <i key={i} className={`pick-health-stamp ${i < hp ? 'full' : 'empty'}`} />)}</span>
    <b aria-hidden>{hp}/{maxHp}</b>{armor>0&&<span className="initial-armor">护甲 {armor}</span>}
  </span>;
}
