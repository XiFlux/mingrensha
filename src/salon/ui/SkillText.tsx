import type { SkillDef } from '../game/skills';

export function SkillText({ skill }: { skill: Pick<SkillDef, 'text'> }) {
  const end=skill.text.indexOf('。')+1;
  if(end<16 || skill.text.length-end<28)return <p>{skill.text}</p>;
  return <><p>{skill.text.slice(0,end)}</p><details className="skill-wording"><summary>完整规则</summary><p>{skill.text}</p></details></>;
}
