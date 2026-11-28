import { MODES, type FormalMode } from '../game/modes';

export function ModeRules({ mode }: { mode: FormalMode }) {
  const m = MODES[mode];
  return (
    <div className="mode-rules">
      <h3>{m.name} · 完整规则</h3>
      <p>{m.goal}</p>
      <ol>{m.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
      <h4>共用规则</h4>
      <p>开局可保留手牌，或整手换牌，最多五次。</p>
      <p>距离按存活座次计算。体力归零时先求桃。群体牌也会波及队友，队友的手牌保密。</p>
      <p>每轮依座次行动，跳过阵亡者。“盟”只影响牌的目标。</p>
    </div>
  );
}
