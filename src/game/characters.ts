import type { SeatPos } from './types';

export type Faction = '国民党' | '青帮' | '艺苑' | '群' | '中立' | '同盟会' | '下北泽';

export interface CharacterDef {
  id: string;
  name: string;
  faction: Faction;
  female: boolean;
  /** 立绘文件，放在 public/assets/portraits/ 下 */
  portrait: string;
  /** 立绘裁切焦点（object-position） */
  focus: string;
  /** 角色主色，仅用于姓名牌细节与缺图底色 */
  tone: [string, string];
  brief: string;
  /** 图鉴中的简要人物生平，区别于事迹或评价短句。 */
  biography?: string;
  /** 未指定时为 4/4；当前体力和上限分开保存，支持受伤开局。 */
  initialHp?: number;
  maxHp?: number;
  /** 任务成功 / 失败后的立绘（如汪精卫朝措） */
  forms?: { success: { name?: string; portrait: string }; fail: { name?: string; portrait: string } };
  /** 觉醒后的名字与立绘（如蓝萍 → 江青） */
  awakenedName?: string;
  awakenedPortrait?: string;
}

export const CHARACTERS: CharacterDef[] = [
  { id: 'du', name: '杜月笙', faction: '青帮', female: false, portrait: 'assets/portraits/du.jpg', focus: '50% 18%', tone: ['#1f3a2f', '#3b2a1f'], brief: '从水果行学徒，走入沪上金融圈。',
    biography: '旧上海青帮重要人物，与黄金荣、张啸林并称“上海三大亨”。早年从商行学徒起步，后依托帮会网络涉足鸦片交易、金融与地方事务，参与四一二事件。抗战期间也曾组织募捐和救护，其经历与近代上海的帮会、商业及政治紧密交织。' },
  { id: 'huang', name: '黄金荣', faction: '青帮', female: false, portrait: 'assets/portraits/huang.jpg', focus: '50% 18%', tone: ['#4a1e22', '#6b5532'], brief: '从裱画学徒，到法租界华人督察长。',
    biography: '旧上海青帮头目，曾任上海法租界巡捕房华人督察长。凭借警务职位和帮会关系扩大势力，与杜月笙、张啸林并称“上海三大亨”，涉足鸦片、赌博和戏院经营。其活动反映了租界时期警务、地下生意与地方权力之间的复杂联系。' },
  { id: 'zhang', name: '张学良', faction: '群', female: false, portrait: 'assets/portraits/zhang.jpg', focus: '50% 18%', tone: ['#2d3a46', '#3c4430'], brief: '东北易帜，西安兵谏。',
    biography: '东北军将领，张作霖之子，时人称其为“少帅”。1928年宣布东北易帜，归属南京国民政府。1936年与杨虎城发动西安事变，要求停止内战、共同抗日，事后长期受到拘禁。他的人生与东北局势及国共关系的重大转折密切相连。' },
  { id: 'hudie', name: '胡蝶', faction: '艺苑', female: true, portrait: 'assets/portraits/hudie.jpg', focus: '50% 18%', tone: ['#3e3446', '#6b5a36'], brief: '1933年，当选“电影皇后”。',
    biography: '中国早期电影演员，原名胡瑞华，活跃于上海影坛。主演《歌女红牡丹》《姊妹花》等影片，见证了中国电影由无声走向有声的转变。1933年在报纸举办的评选中获“电影皇后”称号，是当时广为观众熟悉的银幕明星。' },
  { id: 'ruan', name: '阮玲玉', faction: '艺苑', female: true, portrait: 'assets/portraits/ruan.jpg', focus: '50% 18%', tone: ['#24403c', '#5b574a'], brief: '《神女》无声，眼神却诉尽悲欢。',
    biography: '中国默片时期的代表性演员，主要活跃于上海影坛。主演《小玩意》《神女》《新女性》等作品，以细腻的神态和肢体表演塑造不同处境中的女性形象。她的作品保留了对底层生活与女性命运的观察，也是中国早期电影的重要遗产。' },
  { id: 'zhou', name: '周璇', faction: '艺苑', female: true, portrait: 'assets/portraits/zhou.jpg', focus: '50% 18%', tone: ['#4a3a2c', '#5a2424'], brief: '一曲《天涯歌女》，唱成时代回声。',
    biography: '中国早期影歌双栖演员，以清亮的歌声获得“金嗓子”的美誉。1937年出演《马路天使》，片中的《天涯歌女》《四季歌》广为流传。她自然的银幕表演与富有辨识度的声音，共同留下了旧上海电影和流行音乐的鲜明印记。' },
  { id: 'jiang', name: '蒋介石', faction: '国民党', female: false, portrait: 'assets/portraits/jiang.jpg', focus: '50% 18%', tone: ['#2c3326', '#1f2a3a'], brief: '介于两石之间，十分中正',
    biography: '名中正，字介石，浙江奉化人，国民党政治、军事领袖。曾任黄埔军校校长、国民革命军总司令和国民政府军事委员会委员长等职。其政治生涯经历北伐、国共内战与抗日战争，是近现代中国政治与军事史上的关键人物。' },
  { id: 'songml', name: '宋美龄', faction: '国民党', female: true, initialHp: 2, maxHp: 3, portrait: 'assets/portraits/songml.jpg', focus: '50% 18%', tone: ['#1f2c48', '#4a4a52'], brief: '1943年，登上美国国会讲坛。',
    biography: '近代政治与社会活动人物，蒋介石之妻。早年在美国求学，熟悉英语及西方社会。抗战期间参与对外宣传和争取国际援助，1943年在美国国会发表演说。她在国民政府的对外交往及社会动员中扮演了重要角色。' },
  { id: 'daili', name: '戴笠', faction: '国民党', female: false, portrait: 'assets/portraits/daili.jpg', focus: '50% 18%', tone: ['#2a2f33', '#1f3a3a'], brief: '主持军统，织就秘密情报网络。',
    biography: '国民政府情报系统的重要负责人，长期主持军统工作，建立了广泛的情报与行动网络。抗战期间从事对日情报、反间谍和敌后行动，也参与国民党政权的政治侦察与镇压。1946年因飞机失事身亡，其经历与民国时期的秘密情报活动密切相关。' },
  { id: 'zhangxl', name: '张啸林', faction: '青帮', female: false, maxHp: 5, portrait: 'assets/portraits/zhangxl.jpg', focus: '50% 18%', tone: ['#3a2a1a', '#5a1f1f'], brief: '上海沦陷后附敌，1940年遇刺。',
    biography: '旧上海青帮头目，与黄金荣、杜月笙并称“上海三大亨”。依托帮会势力参与三鑫公司的鸦片生意，并与当时的军政人物往来。日军占领上海后转而与日伪势力合作，1940年遇刺身亡，是上海帮会卷入战时政治的典型人物之一。' },
  { id: 'luxun', name: '鲁迅', faction: '中立', female: false, maxHp: 3, portrait: 'assets/portraits/luxun.jpg', focus: '50% 18%', tone: ['#1f1f1f', '#4a3f2a'], brief: '横眉冷对千夫指，俯首甘为孺子牛。',
    biography: '本名周树人，浙江绍兴人，中国现代文学的重要作家。以《狂人日记》《阿Q正传》等作品关注社会与人的处境，著有小说集《呐喊》《彷徨》，亦从事杂文、翻译和文学编辑。晚年定居上海，与青年作者及新兴文化活动保持密切联系。' },
  { id: 'mengxd', name: '孟小冬', faction: '群', female: true, portrait: 'assets/portraits/mengxd.jpg', focus: '50% 18%', tone: ['#3a3a40', '#4a2a40'], brief: '女身唱老生，赢得“冬皇”之名。',
    biography: '京剧老生演员，出身梨园，幼年习艺，后拜余叔岩为师，成为余派艺术的重要传人。她以女演员身份专攻老生，唱腔与表演讲究法度，获戏迷“冬皇”的称誉。其舞台成就与艺术传承，在近代京剧史上留下了独特的位置。' },
  { id: 'lanping', name: '蓝萍', faction: '中立', female: true, maxHp: 3, portrait: 'assets/portraits/lanping.jpg', focus: '50% 18%', tone: ['#2f4038', '#5a5444'], brief: '上海滩话剧与电影演员，艺名蓝萍。', awakenedName: '江青', awakenedPortrait: 'assets/portraits/jiangqing.jpg',
    biography: '本名李云鹤，1930 年代以艺名“蓝苹”活跃于上海话剧与电影界，参演《娜拉》等剧目。后赴延安，改名江青，此后长期活跃于政治舞台。游戏中以“蓝萍”与觉醒后的“江青”两种面貌出现。' },
  { id: 'wangyq', name: '王亚樵', faction: '同盟会', female: false, portrait: 'assets/portraits/wangyq.jpg', focus: '50% 22%', tone: ['#1c2228', '#3a1e1e'], brief: '斧头帮首领，民国“暗杀大王”。',
    biography: '安徽合肥人，早年加入同盟会，后在上海组织以斧头为标志的“斧头帮”，主要由码头工人等底层劳工组成。1930 年代策划多起针对政要与日方人员的刺杀，被时人称为“暗杀大王”。1936 年在广西梧州遇刺身亡。' },
  { id: 'shinji', name: '伊格伸治', faction: '下北泽', female: false, maxHp: 3, portrait: 'assets/portraits/shinji.jpg', focus: '50% 20%', tone: ['#1d2420', '#4a3c26'], brief: '著名的水墨画大师，擅长泼墨山水画。',
    biography: '著名的水墨画大师，擅长泼墨山水画。（原创角色）' },
  { id: 'wangjw', name: '汪精卫', faction: '国民党', female: false, portrait: 'assets/portraits/wangjw.jpg', focus: '50% 18%', tone: ['#1d2a24', '#3a2a22'], brief: '“引刀成一快，不负少年头。”',
    forms: { success: { portrait: 'assets/portraits/wangjw-mid.jpg' }, fail: { portrait: 'assets/portraits/wangjw-old.jpg' } },
    biography: '早年追随孙中山加入同盟会，1910 年谋刺清摄政王载沣，事败入狱，狱中诗句传诵一时。后为国民党元老。抗战期间投敌，组建汪伪政权，为后世唾弃。游戏中以少年、if 线中年与晚年三种面貌出现，对应其“朝措”任务的不同结局。' },
];

/** 六人演示局使用的最初六位名人 */
export const DEMO_CHARS = ['du', 'huang', 'zhang', 'hudie', 'ruan', 'zhou'];

export const SEAT_ORDER: SeatPos[] = ['self', 'right', 'topRight', 'top', 'topLeft', 'left'];

export const SEAT_LABEL = ['一号位', '二号位', '三号位', '四号位', '五号位', '六号位'];

export function charOf(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id)!;
}

/** 立绘形态：false 初始；true 觉醒（蓝萍 → 江青）；success / fail 任务结局（汪精卫） */
export type Form = boolean | 'success' | 'fail';

/** 角色当前显示的名字与立绘 */
export function displayOf(charId: string, form: Form = false): { name: string; portrait: string } {
  const c = charOf(charId);
  if (form === true && c.awakenedName) return { name: c.awakenedName, portrait: c.awakenedPortrait ?? c.portrait };
  if ((form === 'success' || form === 'fail') && c.forms) return { name: c.forms[form].name ?? c.name, portrait: c.forms[form].portrait };
  return { name: c.name, portrait: c.portrait };
}

/** 某名角色当前的立绘形态 */
export function formOf(p: { lp?: { awakened: boolean }; wjw?: { mission: 'pending' | 'success' | 'fail' } }): Form {
  if (p.lp?.awakened) return true;
  if (p.wjw && p.wjw.mission !== 'pending') return p.wjw.mission;
  return false;
}

export function startingHealth(id: string, commander = false): { hp: number; maxHp: number } {
  const ch = charOf(id);
  const bonus = commander ? 1 : 0;
  return { hp: (ch.initialHp ?? ch.maxHp ?? 4) + bonus, maxHp: (ch.maxHp ?? 4) + bonus };
}
