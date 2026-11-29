import type{handLimitBreakdown}from'../game/reducer';
export type LimitBreakdown=ReturnType<typeof handLimitBreakdown>;
/** 共用规则层的计算，不在界面重算人物例外。 */
export function HandLimitInfo({info,compact=false}:{info:LimitBreakdown;compact?:boolean}){
 const modifiers = [
  info.choujianDebt && `筹建 −${info.choujianDebt}`,
  info.permanentBonus && `永久奖励 +${info.permanentBonus}`,
  info.otherModifier && `其他修正 ${info.otherModifier > 0 ? '+' : ''}${info.otherModifier}`,
 ].filter(Boolean);
 return <div className={`hand-limit-info${compact ? ' is-compact' : ''}`} aria-label="手牌上限组成">
  <b>手牌上限 {info.limit}</b>
  {(!compact || modifiers.length > 0 || info.fixed) && <span>{[`基础 ${info.base}`, ...modifiers].join(' · ')}</span>}
  {info.fixed && <small>雪海固定优先，其他修正仍保留。</small>}
 </div>;
}
