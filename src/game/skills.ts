/** 仅收录已由设计者提供的技能；其他名人的技能保持为空。 */
export interface SkillDef {
  id: string;
  name: string;
  tag: string;
  text: string;
  derived?: boolean;
}

export const JIANG_SKILLS: SkillDef[] = [
  { id: 'lianmou', name: '联谋', tag: '锁定技', text: '摸牌阶段开始时，你移除所有角色的“盟”标记，并令其他角色按座次选择是否让你额外摸一张牌，选择是的角色获得“盟”标记。\n你使用牌时，有“盟”的角色按座次依次可以为此牌增加或移除一名合法目标（无距离和目标数限制）' },
  { id: 'huidi', name: '毁堤', tag: '限定技', text: '出牌阶段，你可以令下轮开始时，除你以外的所有角色获得“冲淹”；再下一轮开始时，所有角色失去“冲淹”并获得“余祸”。' },
  { id: 'chongyan', name: '冲淹', tag: '衍生技能', derived: true, text: '准备阶段，你弃置所有区域的所有牌。若你有“盟”，你可以改为保留每个区域各至多一张牌，弃置其余牌。' },
  { id: 'yuhuo', name: '余祸', tag: '衍生技能', derived: true, text: '摸牌阶段，你获得的牌数减半，向上取整。你的手牌上限 −1。若你有“盟”，失去此技能。' },
];

export const DAILI_SKILLS: SkillDef[] = [
  { id: 'anliu', name: '暗流', tag: '主动技', text: '出牌阶段限一次，你可以将一张牌当作【暗杀】使用。你使用【暗杀】没有距离与对目标的体力限制，且可以额外选择一个目标。' },
];

export const SONG_SKILLS: SkillDef[] = [
  { id: 'lizhi', name: '丽质', tag: '锁定技', text: '游戏开始时，你额外摸两张牌。你的手牌上限始终+2。' },
  { id: 'wanzun', name: '挽尊', tag: '主动技', text: '出牌阶段限一次，你可以令全场体力值大于你的角色按座次各将一张牌背面朝上置于牌堆底。' },
  { id: 'ciyou', name: '慈幼', tag: '触发技', text: '当有牌被置入牌堆时，你可以展示牌堆顶或牌堆底的X张牌（X为此次进入牌堆的牌数），将这些牌以任意顺序排列，并从你开始按座次依次发给你与全场体力值小于等于你的角色，直至发完。' },
];

export const LANPING_SKILLS: SkillDef[] = [
  { id: 'xigu', name: '戏骨', tag: '锁定技', text: '你不成为【帮派火并】与【枪林弹雨】的目标。' },
  { id: 'weian', name: '危安', tag: '主动技', text: '1 级：当你被指定为【杀】的目标时，你可以弃置所有手牌（至少一张），然后此【杀】对你无效。\n2 级：当你被指定为【杀】的目标时，你可以弃置来源的一张牌，然后此【杀】对你无效。若如此做，你失去【危安】直至你的下个回合开始。' },
  { id: 'fenggong', name: '逢共', tag: '觉醒技', text: '准备阶段，若你已存活 2 回合，你更名为“江青”，并从以下三项中选择两项：1. 强化【危安】；2. 失去【戏骨】，获得【乱权】；3. 加 1 点体力上限并回复 1 点体力。' },
  { id: 'luanquan', name: '乱权', tag: '锁定技', derived: true, text: '你始终跳过弃牌阶段。你摸牌阶段额外摸 2 张牌。你使用【杀】的次数 +1。若你没有【危安】，你受到的伤害 +1。' },
];

export const WANGYQ_SKILLS: SkillDef[] = [
  { id: 'chujian', name: '除奸', tag: '主动技', text: '出牌阶段每名角色限一次，你可以将至多 2 张手牌置于其他角色的角色牌上，称为“奸”。出牌阶段限一次，你可以移去一名角色的两张“奸”，视为对一名有“奸”的角色使用一张无距离限制的【暗杀】。有角色使用【暗杀】指定有“奸”的目标时，其可以移去目标的 1 张“奸”，令此【暗杀】伤害 +1。你使用【暗杀】没有对目标的体力限制。' },
  { id: 'shouxi', name: '受袭', tag: '触发技', text: '你即将受到伤害时，可以进行一次判定：红色，此伤害 −1；黑色，此伤害 +1。有“奸”的角色可以按座次用一张“奸”替换此判定牌。' },
];

export const LUXUN_SKILLS: SkillDef[] = [
  { id: 'huobi', name: '活笔', tag: '触发技', text: '你使用且失去一张手牌后，将一张同名虚拟牌置入你的手牌。' },
  { id: 'hengmei', name: '横眉', tag: '锁定技', text: '你的虚拟牌无距离与次数限制。' },
  { id: 'xuni', name: '虚拟牌', tag: '规则说明', derived: true, text: '虚拟牌不占用牌堆，不进入弃牌堆，也不算作手牌（其他角色看不到、拿不到，不计入手牌上限）。每名角色的回合结束时，清除你手牌中的虚拟牌。' },
];

export const ZHANGXL_SKILLS: SkillDef[] = [
  { id: 'bangzhu', name: '帮主', tag: '主动技', text: '出牌阶段限一次，你可以失去 1 点体力，视为使用一张【帮派火并】。' },
  { id: 'juqiang', name: '惧强', tag: '锁定技', text: '你受到伤害时，若伤害来源的体力值与手牌数均大于你，此伤害 +1。' },
  { id: 'fudi', name: '附敌', tag: '触发技', text: '你受到伤害时，你可以交给一名体力值大于你的角色一张牌。直至你的下个结束阶段，该角色不能对你使用此类型的牌，也不能用此类型的牌响应你。' },
];

export const SHINJI_SKILLS: SkillDef[] = [
  { id: 'qibi', name: '起笔', tag: '主动技', text: '准备阶段，你观看一名角色的手牌与牌堆顶的 x 张牌（x 为你的体力值），你可以调换牌堆顶这些牌的顺序，并用墨水污染其中至多 x 张。' },
  { id: 'huomo', name: '活墨', tag: '主动技', text: '出牌阶段限一次，你可以查看一名角色的手牌，若其中有墨水牌，你可以使用其中一张（不限距离且无次数限制）。' },
  { id: 'dafen', name: '达奋', tag: '锁定技', text: '墨水牌不占用你的手牌上限，你可以看清墨水牌。其他角色非因使用或打出而弃置墨水牌时，你令其失去 1 点体力。' },
  { id: 'moshui', name: '墨水牌', tag: '规则说明', derived: true, text: '墨水牌无法被看清，可以在任何时机使用或打出：使用或打出后将其明示，若不是正确的牌则无效并置入弃牌堆（响应时选了墨水牌，就不能再改用正确的牌）。角色受到伤害时，揭示其手牌中的墨水牌。' },
];

export const WANGJW_SKILLS: SkillDef[] = [
  { id: 'guilu', name: '归路', tag: '主动技', text: '准备阶段，你可以失去任意点体力，你于出牌阶段使用的前 x 张牌视为【暗杀】或【决斗】（x 为此回合你因此失去的体力；以此转化的【暗杀】没有距离与体力限制）。' },
  { id: 'chaocuo', name: '朝措', tag: '任务技', text: '成功：连续两个你的回合，每回合造成的伤害大于等于 x（x 为该回合【归路】失去的体力；回合内一达到就立刻计入，第 2 次达成立刻成功）。失败：连续两个你的回合没有造成伤害，或你进入濒死状态。\n成功：你减 1 点体力上限并摸两张牌，获得【慨歌】。失败：你将体力值回复至 1 点，失去【归路】。' },
  { id: 'kaige', name: '慨歌', tag: '触发技', derived: true, text: '每回合限一次，其他角色使用牌指定目标时，若你手里有同名牌，你可以也对该目标使用一张（不受距离限制，插入结算），然后你摸一张牌。' },
];

/** 某名角色当前实际拥有的技能（觉醒、失去技能后会变化） */
export function currentSkills(p: { charId: string; lp?: { awakened: boolean; weian: 1 | 2; weianLost: boolean; xigu: boolean; luanquan: boolean }; wjw?: { mission: 'pending' | 'success' | 'fail'; hitStreak: number } }): SkillDef[] {
  if (p.charId === 'wangjw' && p.wjw) {
    const w = p.wjw;
    const out: SkillDef[] = w.mission === 'fail' ? [] : [WANGJW_SKILLS[0]];
    if (w.mission === 'pending') out.push({ ...WANGJW_SKILLS[1], name: `朝措 ${w.hitStreak}/2` });
    if (w.mission === 'success') out.push(WANGJW_SKILLS[2]);
    return out;
  }
  if (p.charId !== 'lanping' || !p.lp) return skillsOf(p.charId).filter((s) => !s.derived);
  const lp = p.lp;
  const out: SkillDef[] = [];
  if (lp.xigu) out.push(LANPING_SKILLS[0]);
  if (!lp.weianLost) out.push({ ...LANPING_SKILLS[1], name: lp.weian === 2 ? '危安·二' : '危安' });
  if (!lp.awakened) out.push(LANPING_SKILLS[2]);
  if (lp.luanquan) out.push(LANPING_SKILLS[3]);
  return out;
}

export const skillsOf = (id: string): SkillDef[] => (id === 'jiang' ? JIANG_SKILLS : id === 'daili' ? DAILI_SKILLS : id === 'lanping' ? LANPING_SKILLS : id === 'songml' ? SONG_SKILLS : id === 'wangyq' ? WANGYQ_SKILLS : id === 'luxun' ? LUXUN_SKILLS : id === 'zhangxl' ? ZHANGXL_SKILLS : id === 'shinji' ? SHINJI_SKILLS : id === 'wangjw' ? WANGJW_SKILLS : []);
