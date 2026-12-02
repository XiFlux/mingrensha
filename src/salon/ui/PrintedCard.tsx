import type { FormalCard } from '../../../contracts/formalRules';

export const SEAL_TEXT: Record<string, string> = { 基本牌: '基本', 锦囊牌: '锦囊', 装备牌: '装备' };

/** The same printed face serves the table and unpublished artwork previews. */
export function PrintedCard({ def, rank, symbol, red, label }: { def: FormalCard; rank:string; symbol:string; red:boolean; label:string }) {
  const long = def.name.length > 2;
  const eq = def.equip;
  return <div className={`card-face kind-${def.kind}`} aria-label={label}>
    <div className="card-art">{def.artwork?.path && <img src={def.artwork.path} alt="" draggable={false}
      style={{transform:`scale(${def.artwork.zoom ?? 1})`,objectPosition:def.artwork.focus}}/>}</div>
    <div className="card-inner"/>
    <div className={`card-index ${red ? 'red' : ''}`}>
      <span className="card-rank">{rank}</span><span className="card-suit">{symbol}</span>
      <span className={`card-vname ${long ? 'long' : ''}`}>{def.name}</span>
    </div>
    {eq && <div className="card-equip">{eq.slot === 'weapon' ? `射程 ${eq.range}` : eq.slot === 'armor' ? '防具' : eq.slot === 'plus' ? '+1 座驾' : '−1 座驾'}</div>}
    <div className={`card-title ${long ? 'long' : ''}`}>{def.name}</div>
    <div className="card-seal" aria-label={def.type}>{SEAL_TEXT[def.type]}</div>
  </div>;
}
