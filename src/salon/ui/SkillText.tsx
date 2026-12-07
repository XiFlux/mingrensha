import type { SkillDef } from '../game/skills';

export function SkillText({ skill }: { skill: Pick<SkillDef, 'text'> }) {
  const text = skill.text.trim();
  const numbered = text.match(/^.*?[：:]\s*(?=[①❶１1])/s)?.[0];
  const limit = text.match(/^每[^。]{0,8}限[一两二三\d]次。/)?.[0] ?? '';
  const effect = text.slice(limit.length).match(/^.*?[。；\n]/s)?.[0];
  const first = numbered ?? (effect && limit+effect);
  if (!first || !text.slice(first.length).trim()) return <p>{text}</p>;
  return <><p>{first.trim().replace(/；$/, '。')}</p><details className="skill-wording">
    <summary>{numbered ? '可选效果' : '规则细节'}</summary><p>{text.slice(first.length).trim()}</p>
  </details></>;
}
