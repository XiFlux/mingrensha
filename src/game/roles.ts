import type { Role, SeatPos } from './types';

export interface RoleDef {
  id: Role;
  name: string;
  /** 对应的经典身份 */
  classic: string;
  goal: string;
}

export const ROLES: Record<Role, RoleDef> = {
  commander: { id: 'commander', name: '司令', classic: '主公', goal: '身份公开，体力上限 +1。消灭所有叛徒与特务即获胜。' },
  staff: { id: 'staff', name: '参谋', classic: '忠臣', goal: '保护司令，与司令一同消灭叛徒与特务。' },
  rebel: { id: 'rebel', name: '叛徒', classic: '反贼', goal: '击败司令即获胜。' },
  agent: { id: 'agent', name: '特务', classic: '内奸', goal: '先清除其他所有角色，最后单独击败司令。' },
};

/** 五人身份场：司令 1、参谋 1、特务 1、叛徒 2 */
export const IDENTITY5_ROLES: Role[] = ['commander', 'staff', 'agent', 'rebel', 'rebel'];

/** 各人数的座位排布（0 号为本人，按出牌顺序逆时针） */
export const SEATS_BY_COUNT: Record<number, SeatPos[]> = {
  3: ['self', 'topRight', 'topLeft'],
  4: ['self', 'right', 'top', 'left'],
  5: ['self', 'right', 'topRight', 'topLeft', 'left'],
  6: ['self', 'right', 'topRight', 'top', 'topLeft', 'left'],
};

export function isAlly(a: Role | null, b: Role | null): boolean {
  if (!a || !b) return false;
  if (a === b) return a !== 'agent';
  return (a === 'commander' && b === 'staff') || (a === 'staff' && b === 'commander');
}
