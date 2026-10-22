import {FullscreenButton} from './GameDisplay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildDeck, CARD_DEFS, isRed, SUIT_SYMBOL } from '../game/cards';
import { CARD_RULES } from '../game/cardRules';
import { CHARACTERS } from '../game/characters';
import { skillsOf } from '../game/skills';
import type { Card, CardKind, Suit } from '../game/types';
import { CardFace } from './CardFace';

type Filter = '全部' | '基本牌' | '锦囊牌' | '装备牌' | '术语';
const FILTERS: Filter[] = ['全部', '基本牌', '锦囊牌', '装备牌', '术语'];

/** 图鉴中的排列顺序：基本、锦囊、装备（武器按射程，再防具、座驾） */
const ORDER: CardKind[] = ['sha', 'shan', 'tao', 'jiu', 'wuzhong', 'juedou', 'nanman', 'wanjian', 'chai', 'shun', 'ansha', 'tommy', 'browning', 'mauser', 'sniper', 'vest', 'shinjibag', 'mirror', 'car', 'moto'];

const SUBTYPE: Partial<Record<CardKind, string>> = {
  wuzhong: '对自己',
  juedou: '单体 · 无距离',
  nanman: '群体 · 需出杀',
  wanjian: '群体 · 需出闪',
  chai: '单体 · 无距离',
  shun: '单体 · 距离 1',
  ansha: '单体 · 距离 1 · 不可闪避',
};

const GLOSSARY: { term: string; text: string }[] = [
  { term: '距离', text: '从你沿座次向左、向右分别数到对方经过的存活角色数，取较小者。−1 座驾令你计算的距离 −1，对方的 +1 座驾令距离 +1，最少为 1。六人演示局不计距离，技能另有说明的除外。' },
  { term: '攻击范围', text: '等于你武器的射程，没有武器时为 1。【杀】只能指定距离不大于攻击范围的角色。' },
  { term: '响应', text: '成为【杀】、群体锦囊或【决斗】的目标时，可以打出对应的牌抵消；选择放弃就承受这张牌的效果。' },
  { term: '判定', text: '翻开牌堆顶的一张牌，按它的颜色（红桃、方块为红；黑桃、梅花为黑）决定结果，然后进入弃牌堆。【护心镜】和部分技能会用到判定。' },
  { term: '濒死', text: '身份场中体力降到 0 或以下时进入濒死，从当前回合角色开始按座次询问是否使用【桃】；体力回到 1 以上即脱离，否则阵亡。六人演示局体力归零直接阵亡。' },
  { term: '弃牌阶段', text: '回合结束时，手牌数超过手牌上限（通常等于当前体力值）的部分须由你自选弃置。' },
  { term: '装备区', text: '武器、防具、+1 座驾、−1 座驾各一格。使用新的装备会替换同一格的旧装备，旧装备进入弃牌堆。' },
  { term: '区域内的牌', text: '手牌与装备区里的牌。【过河拆桥】【顺手牵羊】针对手牌时随机抽取，针对装备时由使用者指定。' },
];

const SUITS: Suit[] = ['spade', 'heart', 'club', 'diamond'];

function deckStats() {
  const jz = buildDeck('junzheng');
  const basic = buildDeck('basic');
  const count = (deck: Card[], k: CardKind) => deck.filter((c) => c.kind === k).length;
  return Object.fromEntries(
    ORDER.map((k) => {
      const cards = jz.filter((c) => c.kind === k);
      const suits = Object.fromEntries(SUITS.map((s) => [s, cards.filter((c) => c.suit === s).length])) as Record<Suit, number>;
      return [k, { junzheng: cards.length, basic: count(basic, k), suits, sample: cards[0] }];
    }),
  ) as Record<CardKind, { junzheng: number; basic: number; suits: Record<Suit, number>; sample: Card }>;
}

/** 提到这张牌的角色技能：按“【牌名】”检索技能原文 */
function relatedSkills(kind: CardKind) {
  const name = CARD_DEFS[kind].name;
  return CHARACTERS.flatMap((ch) => skillsOf(ch.id).filter((s) => s.text.includes(`【${name}】`)).map((s) => ({ who: ch.name, ...s })));
}

export function CardGallery({ onBack, initialKind = 'sha' }: { onBack: () => void; initialKind?: CardKind }) {
  const stats = useMemo(deckStats, []);
  const [filter, setFilter] = useState<Filter>('全部');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CardKind>(initialKind);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const readingRef = useRef<HTMLDivElement>(null);
  const q = query.trim();
  const listed = ORDER.filter((k) => (filter === '全部' || CARD_DEFS[k].type === filter) && (!q || CARD_DEFS[k].name.includes(q) || CARD_RULES[k].effect.includes(q)));
  const glossary = GLOSSARY.filter((g) => !q || g.term.includes(q) || g.text.includes(q));

  useEffect(() => headingRef.current?.focus(), []);
  useEffect(() => {
    if (readingRef.current) readingRef.current.scrollTop = 0;
  }, [selected]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onBack();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onBack]);

  const def = CARD_DEFS[selected];
  const rule = CARD_RULES[selected];
  const st = stats[selected];
  const related = relatedSkills(selected);
  const red = SUITS.filter((s) => isRed(s)).reduce((a, s) => a + st.suits[s], 0);
  const sub = def.equip ? (def.equip.slot === 'weapon' ? `武器 · 射程 ${def.equip.range}` : def.equip.slot === 'armor' ? '防具' : def.equip.slot === 'plus' ? '+1 座驾 · 防御' : '−1 座驾 · 进攻') : SUBTYPE[selected] ?? '';
  const total = ORDER.reduce((a, k) => a + stats[k].junzheng, 0);

  return (
    <main className="codex-screen card-gallery">
      <header className="codex-header"><FullscreenButton/>
        <div className="codex-brand">
          <span>名人杀</span>
          <i />
          海上暗局
        </div>
        <div className="codex-heading">
          <p>牌 谱 · 用 法 与 数 量</p>
          <h1 ref={headingRef} tabIndex={-1}>
            卡牌图鉴
          </h1>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          返回
        </button>
      </header>

      <div className="codex-body">
        <section className="codex-collection" aria-label="卡牌目录">
          <div className="codex-collection-head">
            <span>在册牌种</span>
            <b>{ORDER.length}</b>
            <small>军争牌堆共 {total} 张</small>
          </div>
          <label className="codex-search">
            <span>查找</span>
            <input type="search" aria-label="查找卡牌或术语" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="输入牌名、效果或术语" />
            {query && (
              <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>
                清空
              </button>
            )}
          </label>
          <div className="codex-filters" role="group" aria-label="牌类筛选">
            {FILTERS.map((f) => (
              <button type="button" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === '全部' || f === '术语' ? f : f.slice(0, 2)}
              </button>
            ))}
          </div>
          {filter === '术语' ? (
            <dl className="cg-glossary">
              {glossary.map((g) => (
                <div key={g.term}>
                  <dt>{g.term}</dt>
                  <dd>{g.text}</dd>
                </div>
              ))}
              {!glossary.length && <p className="codex-no-match">没有找到相关术语</p>}
            </dl>
          ) : (
            <div className="cg-grid" aria-label="卡牌列表">
              {listed.map((k) => (
                <button type="button" key={k} className={`cg-card ${selected === k ? 'selected' : ''}`} aria-pressed={selected === k} aria-label={`查看${CARD_DEFS[k].name}`} onClick={() => setSelected(k)}>
                  <span className="cg-face">
                    <CardFace card={stats[k].sample} />
                  </span>
                  <span className="cg-count">×{stats[k].junzheng}</span>
                </button>
              ))}
              {!listed.length && (
                <div className="codex-no-match" role="status">
                  <p>没有找到符合条件的卡牌</p>
                  <button type="button" onClick={() => { setQuery(''); setFilter('全部'); }}>
                    清空筛选
                  </button>
                </div>
              )}
            </div>
          )}
          <p className="codex-collection-foot">基本 · 锦囊 · 装备 · 共 {ORDER.length} 种</p>
        </section>

        <article className="codex-dossier" aria-label={`${def.name}说明`}>
          <div className="codex-dossier-inner">
            <div className="cg-hero">
              <div className="cg-hero-card">
                <CardFace card={st.sample} />
              </div>
              <div className="cg-identity">
                <span className="codex-volume">
                  {def.type} · {(ORDER.indexOf(selected) + 1).toString().padStart(2, '0')}
                </span>
                <h2>{def.name}</h2>
                {sub && <p className="cg-sub">{sub}</p>}
                <p className="cg-brief">{def.text}</p>
                <div className="cg-stats">
                  <span>
                    <b>{st.junzheng}</b>军争牌堆
                  </span>
                  <span>
                    <b>{st.basic || '—'}</b>演示牌堆
                  </span>
                  <span className="cg-suits" title="军争牌堆中的花色分布">
                    {SUITS.filter((s) => st.suits[s]).map((s) => (
                      <i key={s} className={isRed(s) ? 'red' : ''}>
                        {SUIT_SYMBOL[s]}
                        {st.suits[s]}
                      </i>
                    ))}
                    <small>
                      红 {red} · 黑 {st.junzheng - red}
                    </small>
                  </span>
                </div>
              </div>
            </div>
            <div className="codex-reading" ref={readingRef} key={selected}>
              <section className="codex-section">
                <h3>
                  <span>壹</span>使用规则
                </h3>
                <dl className="cg-rule">
                  <div>
                    <dt>时机</dt>
                    <dd>{rule.timing}</dd>
                  </div>
                  <div>
                    <dt>目标</dt>
                    <dd>{rule.target}</dd>
                  </div>
                  <div>
                    <dt>效果</dt>
                    <dd>{rule.effect}</dd>
                  </div>
                </dl>
              </section>
              <section className="codex-section">
                <h3>
                  <span>贰</span>相关技能
                </h3>
                {related.length ? (
                  <div className="codex-skills">
                    {related.map((s) => (
                      <div key={`${s.who}-${s.id}`} className="codex-skill">
                        <h4>
                          {s.name}
                          <small>
                            {s.who} · {s.tag}
                          </small>
                        </h4>
                        <p>{s.text}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="codex-empty-skills">目前没有角色技能涉及这张牌</p>
                )}
              </section>
            </div>
            <footer className="codex-dossier-foot">
              <span>名人杀 · 卡牌图鉴</span>
              <span>
                {(ORDER.indexOf(selected) + 1).toString().padStart(2, '0')} / {ORDER.length.toString().padStart(2, '0')}
              </span>
            </footer>
          </div>
        </article>
      </div>
    </main>
  );
}
