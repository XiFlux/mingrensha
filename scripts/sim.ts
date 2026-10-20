// 无界面对局模拟：五名电脑打身份场，统计平均轮数与胜负分布，用于调节牌堆与节奏
// 用法：npx esbuild scripts/sim.ts --bundle --platform=node --outfile=scripts/.sim.cjs && node scripts/.sim.cjs 200 [角色 id]
// 给出角色 id 时，该角色必定上场（座位轮换），并统计其所在阵营的胜率
import { aiDecide, createGame, reducer, rollIdentity } from '../src/game/reducer';
import { CHARACTERS } from '../src/game/characters';
import { skillsOf } from '../src/game/skills';
import { shuffle } from '../src/game/cards';
import type { GameState } from '../src/game/types';

const N = Number(process.argv[2] ?? 100);
const FORCE = process.argv[3];
let forcedWins = 0;
const rounds: number[] = [];
const wins: Record<string, number> = {};
let stuck = 0;
for (let g = 0; g < N; g++) {
  const seed = 1000 + g * 7919;
  const { roles } = rollIdentity(seed);
  const chars = shuffle(
    // 与正式选角一致：只用有技能的角色（ALL=1 时包含白板）
    CHARACTERS.filter((c) => process.env.ALL || skillsOf(c.id).length).map((c) => c.id),
    seed,
  ).out.filter((c) => c !== FORCE).slice(0, 5);
  if (FORCE) chars[g % 5] = FORCE;
  let s: GameState = createGame({ mode: 'identity5', seed, chars, roles });
  s = { ...s, players: s.players.map((p) => ({ ...p, isHuman: false })) };
  let steps = 0;
  while (s.phase !== 'over' && steps < 20000) {
    steps++;
    if (s.phase === 'resolving') s = reducer(s, { type: 'RESOLVE' });
    else if (s.phase === 'play') {
      const a = aiDecide(s);
      if (!a) break;
      s = reducer(s, a);
    } else if (s.phase === 'skill') {
      const prompt = s.skillPrompt;
      if (prompt?.type === 'lianmou') s = reducer(s, { type: 'LIANMOU_OFFER', accept: false });
      else if (prompt?.type === 'target') s = reducer(s, { type: 'SKILL_PASS' });
      else if (prompt?.type === 'chongyan') s = reducer(s, { type: 'FLOOD_CONFIRM' });
      // 开局时 0 号座位按本人创建，伸治的准备阶段询问由此跳过
      else if (prompt?.type === 'huomo') s = reducer(s, { type: 'HUOMO_SKIP' });
      else if (prompt?.type === 'guilu') s = reducer(s, { type: 'GUILU', x: 0 });
      else break;
    } else break;
  }
  if (s.phase !== 'over') {
    if (stuck < 3) console.log('stuck', s.phase, 'round', s.round, 'alive', s.players.filter((p) => p.alive).map((p) => p.role + ':' + p.hp + ':w' + (p.equips.weapon?.kind ?? '-')).join(' '), 'deck', s.deck.length, 'discard', s.discard.length);
    stuck++;
    continue;
  }
  rounds.push(s.round);
  if (FORCE && s.result!.winners.includes(g % 5)) forcedWins++;
  wins[s.result!.title] = (wins[s.result!.title] ?? 0) + 1;
}
rounds.sort((a, b) => a - b);
const avg = rounds.reduce((a, b) => a + b, 0) / rounds.length;
console.log(JSON.stringify({ games: N, finished: rounds.length, stuck, avgRounds: +avg.toFixed(1), median: rounds[rounds.length >> 1], p90: rounds[Math.floor(rounds.length * 0.9)], wins, ...(FORCE ? { forced: FORCE, forcedWinRate: +(forcedWins / rounds.length).toFixed(2) } : {}) }));
