import type { SkillVoiceKey } from '../game/types';
import { lanpingLines } from './lanpingLines';

const jiangLines = {
  lianmou: [
    ['jiang/lianmou-1', '中正与公共同患难，已非一日。千里咫尺，声气相通。'],
    ['jiang/lianmou-2', '伐此四方，可定中原。'],
  ],
  huidi: [
    ['jiang/huidi-1', '以水代兵，可阻日寇万军。'],
    ['jiang/huidi-2', '娘希匹，文白无能，还得我亲自出马。'],
  ],
  chongyan: [['jiang/chongyan', '到底是哪个王八蛋出的这个阴招？']],
  yuhuo: [['jiang/yuhuo', '唉，我精于微操，洞察明时，怎么还是丢了武汉？']],
} as const;

const skillNames = {
  lianmou: '联谋', huidi: '毁堤', chongyan: '冲淹', yuhuo: '余祸',
  xigu: '戏骨', weian: '危安', fenggong: '逢共', luanquan: '乱权', death: '阵亡',
};
interface Recording {
  character: 'jiang' | 'lanping';
  name: string;
  lines: { key: SkillVoiceKey; text: string }[];
}
export const skillRecordings = new Map<string, Recording>();
for (const [skill, lines] of Object.entries({ ...jiangLines, ...lanpingLines })) {
  skillRecordings.set(skill, {
    character: skill in jiangLines ? 'jiang' : 'lanping',
    name: skillNames[skill as keyof typeof skillNames],
    lines: lines.map(([key, text]) => ({key, text})),
  });
}
