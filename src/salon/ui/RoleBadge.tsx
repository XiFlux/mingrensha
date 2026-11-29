import { ROLES } from '../game/roles';
import type { Role, Team } from '../game/types';
import { TEAM_NAMES } from '../game/modes';

export type BadgeRole = Role | Team | 'hidden';

/** 整枚圆形身份名牌由 imagegen 生成；辅助名称仍由真实身份状态驱动。 */
export function RoleBadge({ role, guessed = false, large = false, label }: { role: BadgeRole; guessed?: boolean; large?: boolean; label?:string }) {
  if (role in TEAM_NAMES) return <span className={`team-badge team-${role}${large?' large':''}`}><span aria-hidden>{role==='alpha'?'◆':role==='beta'?'●':role==='landlord'?'庄':'合'}</span>{label??TEAM_NAMES[role as Team]}</span>;
  const name = role === 'hidden' ? '身份未知' : ROLES[role as Role].name;
  return (
    <span className={`role-seal role-${role} ${large ? 'big' : ''} ${guessed ? 'is-guessed' : ''}`} role="img" aria-label={guessed ? `猜测：${name}` : name}>
      <span className="role-seal-medal" aria-hidden>
        <img className="role-medallion-art" src={`assets/ui/role-medallion-${role}.png`} alt="" draggable={false} />
      </span>
      {large && role !== 'hidden' && <span className="role-seal-name">{name}</span>}
      {guessed && (
        <span className="role-guess-mark" aria-hidden>
          疑
        </span>
      )}
    </span>
  );
}
