/** 纯牌背：不接收 Card，也不渲染真实ID、牌名、花色或特殊标记。 */
export function CardBack() {
  return <div className="neutral-card-back" aria-hidden="true"><i /><b>名</b></div>;
}
