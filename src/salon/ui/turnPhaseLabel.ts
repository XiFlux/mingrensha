import type { GameState, SkillPrompt } from '../game/types';
import { interruptedTurnStage } from '../game/reducer';

const STAGES = { prepare: '准备阶段', draw: '摸牌阶段', discard: '弃牌阶段', end: '结束阶段' };

/** 角色框只显示所属回合阶段，技能询问不替换成技能名。 */
export function turnPhaseLabel(state: GameState): string {
  if (state.phase === 'over') return '';
  const interrupted = state.publicTurnStage ?? interruptedTurnStage(state);
  if (interrupted) return STAGES[interrupted];
  if (state.phase === 'discard') return '弃牌阶段';
  if (state.turnEnd || state.xuEndReturn) return '结束阶段';
  if (state.prepareAfterDying) return '准备阶段';
  let prompt: SkillPrompt | null = state.skillPrompt;
  while (prompt?.type === 'ciyou') prompt = prompt.resume.skillPrompt;
  if (prompt?.type === 'lianmou') return '摸牌阶段';
  if (prompt?.type === 'duZetu' || prompt?.type === 'chongyan' || prompt?.type === 'guilu' || prompt?.type === 'fenggong' || (prompt?.type === 'huomo' && prompt.when === 'prepare')) return '准备阶段';
  if (prompt?.type === 'buildingpay' || prompt?.type === 'buildingreward') return '结束阶段';
  return '出牌阶段';
}
