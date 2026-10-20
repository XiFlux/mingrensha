import { MODES, type FormalMode } from '../game/modes';
export function ModeRules({mode}:{mode:FormalMode}) {
 const m=MODES[mode];
 return <div className="mode-rules"><h3>{m.name} · 完整规则</h3><p>{m.goal}</p><ol>{m.rules.map(rule=><li key={rule}>{rule}</li>)}</ol><h4>共用规则</h4><p>按存活座次计算距离。体力归零先进入濒死求桃。全场牌不自动排除队友；队友手牌不公开。“盟”仅赋予联谋操作权，不改变阵营。</p><p>每轮按固定逻辑座次排出存活角色的正常回合队列；阵亡者跳过。一轮行动完毕再推进轮次，轮首人物阵亡不影响毁堤进程。</p><p>当前为本地对电脑试玩。沿用现有牌堆与人物技能，尚无延时锦囊、判定区、无懈可击；不含联机与商业积分。</p></div>;
}
