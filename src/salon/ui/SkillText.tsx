import type { SkillDef } from '../game/skills';

/** 长技能先给出本次决策，按需展开时机、例外与次数。 */
const overview: Record<string, string> = {
  lianmou: '摸牌时邀人结盟，每位盟友让你多摸一张。你用牌时，盟友可消耗“盟”增减一个目标。',
  ciyou: '有牌置入牌堆后，可从牌顶或牌底取等量牌，排序分给你与体力不高于你的人。',
  weian: '成为【杀】的目标时，可弃牌令此【杀】无效。弃哪方的牌取决于技能等级。',
  fenggong: '存活两回合后，在准备阶段觉醒为江青，从三项强化中选两项。',
  chujian: '将手牌暗置为“奸”。移去两张“奸”可发动【暗杀】，移去目标的一张“奸”可为【暗杀】加伤。',
  choujian: '准备阶段全场手牌上限 −1。供楼可抵消本轮扣减；楼数达到存活人数，参与者可领奖。',
  moshui: '看不清的墨水牌须先声明类型。猜对后按通常条件使用，猜错则弃置。',
  lianji: '造成伤害、摸牌或弃置角色的牌后，可追加另一项。追加的选项随即失效。',
  baoxi: '受到伤害时，可执行一项可用连击，也可恢复一项失效连击。',
  chaocuo: '连续两个自己的回合造成伤害，每回合达到回合开始时的已损体力值，即完成任务。进入濒死或连续两个回合没有造成伤害，任务失败。',
};

export function SkillText({ skill }: { skill: Pick<SkillDef, 'id' | 'text'> }) {
  const short = overview[skill.id];
  if (!short) return <p>{skill.text}</p>;
  return <><p>{short}</p><details className="skill-wording"><summary>完整规则</summary><p>{skill.text}</p></details></>;
}
