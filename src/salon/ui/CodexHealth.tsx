import { startingHealth } from '../game/characters';

/** 图鉴基础属性：独立于战斗血条，不附加身份加成。 */
export function CodexHealth({ charId }: { charId: string }) {
  const { hp, maxHp, armor } = startingHealth(charId);
  return <div className="codex-health-row" role="img" aria-label={`起始体力${hp}，体力上限${maxHp}，初始护甲${armor}`}>
    <span className="codex-health-label" aria-hidden>起始体力</span>
    <span className="codex-health-stamps" aria-hidden>{Array.from({ length: maxHp }, (_, i) => <i key={i} className={`codex-health-stamp ${i < hp ? 'full' : 'empty'}`} />)}</span>
    <b aria-hidden>{hp}/{maxHp}</b>{armor>0&&<span className="initial-armor">护甲 {armor}</span>}
  </div>;
}
