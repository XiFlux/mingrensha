import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { charOf, displayOf, type Form } from '../game/characters';
import type { GameState } from '../game/types';
import { CUTIN_MS, clamp01, sweepFront, wipeMask } from './skillTimeline';
import '../styles/skill-cutin.css';
import { playSfx } from '../audio/sfx';

/** 技能演出：觉醒技【逢共】与限定技【毁堤】的 3 秒全屏过场 */
export { CUTIN_MS } from './skillTimeline';

export type CutinKind = 'fenggong' | 'huidi' | 'xiongbo' | 'chaocuo-success' | 'chaocuo-fail';
/** 换立绘的演出：觉醒与任务结局 */
const SWAP = (k: CutinKind) => k === 'fenggong' || k.startsWith('chaocuo');
export interface Cutin {
  key: number;
  kind: CutinKind;
  charId: string;
}

type Milestones = {awakened:boolean; huidi:boolean; ink:boolean; mission:string};
const freshMarks:Milestones = {awakened:false,huidi:false,ink:false,mission:'pending'};

export function useSkillCutin(state: GameState, reduced: boolean): Cutin | null {
  const seen = useRef(new Map<number,Milestones>());
  const serial = useRef(0);
  const [queue,setQueue] = useState<Cutin[]>([]);
  useEffect(() => {
    const changes:Cutin[] = [];
    const ask = state.phase==='skill' && state.skillPrompt?.type==='fenggong' ? state.skillPrompt.source : null;
    for(const p of state.players) {
      const old=seen.current.get(p.id);
      const now={awakened:!!p.lp?.awakened||ask===p.id||!!old?.awakened,
        huidi:!!p.huidiUsed,ink:!!p.xiongboUsed,mission:p.wjw?.mission??'pending'};
      seen.current.set(p.id,now);
      // Reconnecting to a resolved mission or a spent limited skill is not a new performance.
      // A fresh local game can open directly on Lan Ping's awakening decision.
      if(!old && (state.online || ask!==p.id))continue;
      const prev=old??freshMarks;
      const add=(kind:CutinKind)=>changes.push({key:++serial.current,kind,charId:p.charId});
      if(prev.mission==='pending'&&now.mission!=='pending')add(now.mission==='success'?'chaocuo-success':'chaocuo-fail');
      if(!prev.awakened&&now.awakened)add('fenggong');
      if(!prev.huidi&&now.huidi)add('huidi');
      if(!prev.ink&&now.ink)add('xiongbo');
    }
    if(changes.length&&!reduced)setQueue(q=>[...q,...changes]);
    if(changes.length&&reduced)playSfx('skill');
  }, [state.players,state.phase,state.skillPrompt,state.online,reduced]);
  const current=queue[0];
  useEffect(()=>{
    if(!current)return;
    if(reduced){setQueue([]);return;}
    playSfx(current.kind==='huidi'?'huidi':current.kind==='fenggong'?'fenggong':current.kind==='xiongbo'?'ink-boil':current.kind==='chaocuo-fail'?'tear':'land');
    const timer=window.setTimeout(()=>setQueue(q=>q.filter(x=>x.key!==current.key)),CUTIN_MS);
    return()=>clearTimeout(timer);
  },[current,reduced]);
  return reduced?null:current??null;
}

const TEXT: Record<CutinKind, { name: string; tag: string; sub: (from: string, to: string) => string }> = {
  fenggong: { name: '逢共', tag: '觉醒技', sub: (from, to) => `${from} · 更名“${to}”` },
  xiongbo: { name:'雄㚖', tag:'限定技', sub:()=> '此后每回合结束 · 墨染牌堆' },
  huidi: { name: '毁堤', tag: '限定技', sub: () => '下轮冲淹 · 再下轮余祸' },
  'chaocuo-success': { name: '朝措', tag: '任务成功', sub: () => '体力上限 −1 · 摸两张 · 获得慨歌' },
  'chaocuo-fail': { name: '朝措', tag: '任务失败', sub: () => '回复 1 体力 · 失去归路' },
};

/** 使用 LibTV 原始素材制作的透明视频；未解码时接同源透明关键帧。 */
function EffectMedia({ kind }: { kind: CutinKind }) {
  const [decoded, setDecoded] = useState(false);
  const name = kind === 'fenggong' ? 'petals' : 'wave';
  return <div className={`cutin-fx-actor fx-${name}`} aria-hidden="true" data-media-source="libtv">
    {!decoded && <img src={`${import.meta.env.BASE_URL}assets/skill-fx/${name}-poster.png`} alt="" />}
    <video src={`${import.meta.env.BASE_URL}assets/skill-fx/${name}.webm`} muted autoPlay playsInline preload="auto" onLoadedData={() => setDecoded(true)} onError={() => setDecoded(false)} style={{ opacity: decoded ? 1 : 0 }} />
  </div>;
}

export function SkillCutinLayer({ cutin }: { cutin: Cutin | null }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cutin || !root.current) return;
    let raf = 0, impact = -1;
    const started = performance.now();
    const frame = (now: number) => {
      const el = root.current;
      if (!el) return;
      const ms = now - started;
      const front = sweepFront(ms, innerWidth);
      el.style.setProperty('--sweep-front', `${front}px`);
      el.style.setProperty('--exit-push', `${clamp01((ms - 2000) / 350) * innerWidth * .9}px`);
      el.dataset.elapsed = String(Math.round(ms));
      if (SWAP(cutin.kind)) {
        el.querySelectorAll<HTMLElement>('[data-wipe]').forEach(node => {
          const r = node.getBoundingClientRect();
          const mask = wipeMask(front, r.left, r.width, node.dataset.wipe === 'before');
          node.style.maskImage = mask;
          node.style.webkitMaskImage = mask;
        });
      } else if (cutin.kind === 'huidi') {
        const card = el.querySelector<HTMLElement>('.cutin-card')!;
        const r = card.getBoundingClientRect();
        if (impact < 0 && front >= r.left + r.width * .5) impact = ms;
        const hit = impact < 0 ? 0 : ms - impact;
        const strength = impact >= 0 && hit < 300 ? Math.exp(-hit / 90) : 0;
        card.style.translate = `${Math.sin(hit * .08) * strength * 14}px ${Math.cos(hit * .1) * strength * -6}px`;
        el.style.setProperty('--water-cover', `${Math.max(0, front / innerWidth * 100)}%`);
      }
      if (ms < CUTIN_MS) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [cutin?.key]);
  if (!cutin) return null;
  const ch = charOf(cutin.charId);
  const before = displayOf(cutin.charId, false);
  const afterForm: Form = cutin.kind === 'chaocuo-success' ? 'success' : cutin.kind === 'chaocuo-fail' ? 'fail' : true;
  const after = displayOf(cutin.charId, afterForm);
  const text = TEXT[cutin.kind];
  return (
    <div ref={root} className={`skill-cutin cutin-${cutin.kind}${SWAP(cutin.kind) ? ' cutin-fenggong' : ''}`} key={cutin.key} role="status" aria-label={`${before.name}发动${text.tag}【${text.name}】`}>
      <div className="cutin-dim" />
      <div className="cutin-shade top" />
      <div className="cutin-shade bottom" />
      <div className="cutin-band">
        <div className="cutin-scene-art" aria-hidden style={{backgroundImage:`url(${import.meta.env.BASE_URL}assets/skill-fx/plates/${cutin.kind==='xiongbo'?'ink':cutin.charId}.webp)`}}/>
        <span className="cutin-band-line top" />
        <span className="cutin-band-line bottom" />
        <span className="cutin-band-deco" />
      </div>

      {cutin.kind==='xiongbo'&&<div className="cutin-ink-bloom" aria-hidden>{Array.from({length:14},(_,i)=><i key={i} style={{'--i':i,'--top':(i*31%83)+'%','--left':(i*17%97)+'%','--size':(9+i*7%18)+'vh'} as CSSProperties}/>)}</div>}
      {cutin.kind.startsWith('chaocuo')&&<div aria-hidden className="cutin-verdict"><span>{cutin.kind==='chaocuo-success'?'慨歌':'归路'}</span></div>}
      {cutin.kind === 'huidi' && <div className="cutin-water-wake" aria-hidden="true" />}

      <div className="cutin-card">
        <div className="cutin-card-art">
          <img className="art-before" src={before.portrait} alt="" style={{ objectPosition: ch.focus }} draggable={false} />
          {SWAP(cutin.kind) && <img data-wipe="after" className="art-after" src={after.portrait} alt="" style={{ objectPosition: ch.focus }} draggable={false} />}
        </div>
        <span className="cutin-card-corner tl" />
        <span className="cutin-card-corner br" />
        <div className="cutin-card-name">
          <span data-wipe={SWAP(cutin.kind) ? 'before' : undefined} className="name-before">{before.name}</span>
          {SWAP(cutin.kind) && after.name !== before.name && <span data-wipe="after" className="name-after">{after.name}</span>}
        </div>
      </div>

      <div className="cutin-title">
        <span className="cutin-tag">{text.tag}</span>
        <strong className="cutin-name">
          {[...text.name].map((c, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties}>{c}</span>
          ))}
        </strong>
        <span className="cutin-sub">{text.sub(before.name, after.name)}</span>
      </div>

      {(cutin.kind === 'huidi'||cutin.kind === 'fenggong') && <EffectMedia key={`${cutin.key}-${cutin.kind}`} kind={cutin.kind} />}
    </div>
  );
}
