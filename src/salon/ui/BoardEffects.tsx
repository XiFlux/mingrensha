import { boundEffect } from '../packages/PackageEffects';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { BoardCue, GameState, Player, VolleyCharge } from '../game/types';
import { YinceDuel, yinceDuration } from './YinceDuel';
import { screenAnchors } from '../scene/transferAnchors';
import { playSfx, setFireBrewing } from '../audio/sfx';
import { PlacedCards } from './PlacedCards';
import { currentProgress, elementCenter, floodSource, VOLLEY_IMPACT_MS, VOLLEY_STAGGER_MS, INK_MS, SHIELD_MS, WAVE_LIFT_MS, WAVE_MS, type Point } from './boardTiming';
import '../styles/board-effects.css';

type VisualCue = Exclude<BoardCue, {kind:'trick'|'skill-voice'|'skill-activation'|'death'}>;
export type LiveCue = VisualCue & {started:number; ends:number; origin?:Point|null; formation?:number};
let riverSprite:HTMLImageElement|undefined;
function riverArt() {
  if(!riverSprite){
    riverSprite=new Image();
    riverSprite.decoding='async';
    riverSprite.src=import.meta.env.BASE_URL+'assets/skill-fx/river-surge.webp';
  }
  return riverSprite;
}
const duration = {bingjian:1250, armor:SHIELD_MS, ink:INK_MS, flood:WAVE_MS, aftermath:1100, seal:1020, 'place-jian':800, 'volley-projectile':VOLLEY_IMPACT_MS+430};

export function useBoardEffects(s: GameState, reduced: boolean, connected:boolean, clock:{current:number}, charge:VolleyCharge|null) {
  const chargePid=charge?.pid, chargeStage=charge?.stage, chargeRandom=charge?.random;
  const previousCharge=useRef<VolleyCharge|null>(null);
  useEffect(()=>{
    const previous=previousCharge.current;
    const seat = charge ? s.players[charge.pid]?.seat : undefined;
    if (connected && charge && (!previous || previous.pid!==charge.pid || previous.stage==='aim' && charge.stage==='offer')) {
      playSfx('fireball-charge',{seat});
    }
    setFireBrewing(Boolean(connected && charge), {seat, chaos: Boolean(charge?.random)});
    previousCharge.current=charge;
  },[chargePid,chargeStage,chargeRandom,connected]);
  useEffect(() => () => setFireBrewing(false), []);
  const history = s.boardCues;
  const hasFlood=s.players.some(p=>p.chongyan||boundEffect(p,'flood')?.preset==='flood');
  useEffect(()=>{if(hasFlood&&!reduced)riverArt();},[hasFlood,reduced]);
  const latest = history?.[history.length-1]?.id ?? 0;
  const seen = useRef(latest);
  const previouslyConnected = useRef(connected);
  const [live, setLive] = useState<LiveCue[]>([]);
  useLayoutEffect(() => {
    const previous = seen.current;
    seen.current = latest;
    const resumed = !previouslyConnected.current;
    previouslyConnected.current = connected;
    if (!connected || resumed) {
      setLive(current => current.length ? [] : current);
      return;
    }
    const fresh = (history ?? []).filter((c): c is VisualCue =>
      c.id > previous && (boundEffect(s.players[c.pid],c.kind)?.preset??c.kind)===c.kind && c.kind !== 'death' && c.kind !== 'skill-activation' && c.kind !== 'skill-voice' && c.kind !== 'trick' && (c.kind !== 'place-jian' || (!reduced && !document.hidden))
    );
    if (!fresh.length) return;
    const now = clock.current;
    let letters = 0, projectiles = 0;
    const added = fresh.map(c => {
      const formation = c.kind === 'seal' ? letters++ : undefined;
      const delay = formation !== undefined ? formation * 90 : c.kind === 'volley-projectile' && !reduced ? projectiles++ * VOLLEY_STAGGER_MS : 0;
      const started = now + delay;
      if (c.kind === 'ink') playSfx('ink-boil');
      if (c.kind === 'flood') playSfx('flood-wash', {seat:s.players[c.pid]?.seat});
      if (c.kind === 'armor') playSfx('shield-forge', {seat:s.players[c.pid]?.seat});
      if (c.kind === 'bingjian') playSfx('shield-forge', {seat:s.players[c.pid]?.seat});
      if (c.kind === 'seal') playSfx('paper-plane', {delay,seat:s.players[c.pid]?.seat});
      if (c.kind === 'volley-projectile') playSfx('fireball-launch',{seat:s.players[c.pid]?.seat,delay});
      const origin = c.kind==='flood' ? floodSource(c.pid,s.viewerId??0,(s.cardMoves??[]).filter(m=>m.reason==='flood'&&m.from.pid===c.pid&&s.discard.some(card=>card.id===m.card.id)).slice(-c.amount).map(m=>m.card.id)) : undefined;
      const lifetime = c.kind==='yince' ? yinceDuration(c.own>c.opposing,reduced) : reduced ? 640 : duration[c.kind];
      return {...c, origin, formation, started, ends:started+lifetime};
    });
    setLive(old => [...old.filter(c => c.ends > now), ...added]);
  }, [history, latest, reduced, s.players, connected]);
  useEffect(() => {
    if (!live.length) return;
    const timer = window.setTimeout(() => setLive(old => old.filter(c => c.ends > performance.now())), Math.max(1, Math.min(...live.map(c=>c.ends))-performance.now()+8));
    return () => clearTimeout(timer);
  }, [live]);
  return live;
}

// The advancing edge reaches the hand at WAVE_LIFT_MS. The loose cards follow its return current.
function FloodCurrent({cue,viewer}: {cue:LiveCue;viewer:number}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas=ref.current, g=canvas?.getContext('2d');
    const from=cue.origin??floodSource(cue.pid,viewer);
    const sprite=riverArt();
    if (!canvas || !g || !from) return;
    const w=innerWidth,h=innerHeight,dpr=Math.min(1.5,devicePixelRatio||1);
    canvas.width=w*dpr; canvas.height=h*dpr;
    let raf=0;
    const frame=(now:number) => {
      const ms=now-cue.started, t=Math.max(0,ms/WAVE_MS), end=screenAnchors.discard;
      if (t>=1) {g.clearRect(0,0,canvas.width,canvas.height);return;}
      canvas.style.zIndex=ms<WAVE_LIFT_MS+65?'91':'89';
      const travel=currentProgress(ms-WAVE_LIFT_MS);
      const entry=Math.min(1,ms/WAVE_LIFT_MS);
      const dx=end.x-from.x,dy=end.y-from.y,angle=Math.atan2(dy,dx);
      const len=Math.hypot(dx,dy),front=travel*len-(1-entry)*95;
      const half=Math.min(178,Math.max(67,w*.082))*(1-.66*travel);
      const tail=Math.min(155,90+len*.16)*Math.max(.2,entry)*(1-.7*travel);
      const alpha=Math.max(0,Math.min(1,ms/115,(1-t)/.19));
      g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.save();
      g.translate(from.x,from.y);g.rotate(angle);g.translate(front,0);g.globalAlpha=alpha;
      if(sprite.complete&&sprite.naturalWidth) {
        // Paint the crest in moving strips: uneven capillary waves ripple along the broad front.
        g.rotate(Math.PI/2);
        const width=half*2.72, depth=width*.58, strips=32;
        for(let i=0;i<strips;i++){
          const u=i/strips, bend=Math.sin(u*15+ms*.015)*2.7+Math.sin(u*31-ms*.009)*1.5;
          const height=depth*(1+.055*Math.sin(ms*.011+i*.28));
          g.drawImage(sprite,u*sprite.naturalWidth,0,sprite.naturalWidth/strips,sprite.naturalHeight,
            (u-.5)*width,-depth*.34+bend,width/strips+.35,height);
        }
        g.restore();raf=requestAnimationFrame(frame);return;
      }
      const crest=(v:number)=>17*(1-v*v)+6*Math.sin(8*v+ms*.011)+3*Math.sin(21*v-ms*.013);
      const wash=g.createLinearGradient(-tail,0,18,0);
      wash.addColorStop(0,'rgba(25,76,79,0)');wash.addColorStop(.26,'rgba(16,63,66,.24)');
      wash.addColorStop(.62,'rgba(17,78,79,.77)');wash.addColorStop(.89,'rgba(72,145,142,.91)');wash.addColorStop(1,'rgba(195,216,189,.94)');
      g.fillStyle=wash;g.beginPath();
      for(let i=0;i<=64;i++){const v=i/32-1;const x=crest(v)-17*v*v;i?g.lineTo(x,v*half):g.moveTo(x,v*half);}
      for(let i=64;i>=0;i--){const v=i/32-1;g.lineTo(-tail*(1-.72*v*v)+8*Math.sin(13*v+ms*.009),v*half);}
      g.closePath();g.fill();g.lineCap='round';
      for(let i=0;i<48;i++){
        const v=i/24-1, drift=Math.sin(i*4.62+ms*.013);
        const x=crest(v)-17*v*v,y=v*half;
        g.strokeStyle=i%4?'#d0d6bfa3':'#fff3d5e6';g.lineWidth=1.4+(i%3);
        g.beginPath();g.moveTo(x-8,y+5);g.quadraticCurveTo(x+4+drift*4,y+3,x+drift*2,y-2);g.stroke();
        if(i%2===0){g.strokeStyle='#9dc2ada1';g.lineWidth=1;
          g.beginPath();g.moveTo(x-12,y);g.bezierCurveTo(x-24,y+drift*7,x-tail*.6,y+8,x-tail*(.6+(i%5)*.06),y+drift*9);g.stroke();}
      }
      for(let i=0;i<58;i++){
        const v=(i*29%89)/44.5-1, u=(ms*.0017+i*.073)%1;
        g.fillStyle=i%3?'#c6d7c1':'#f5ebce';g.globalAlpha=alpha*Math.sin(Math.PI*u)*.9;
        g.beginPath();g.ellipse(crest(v)+u*(9+i%23),v*half+u*Math.sin(i)*13,1.1+(i%4)*.6,.8+(i%3)*.5,Math.sin(i)*.6,0,Math.PI*2);g.fill();
      }
      g.restore();raf=requestAnimationFrame(frame);
    };
    raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);
  },[cue,viewer]);
  return <canvas ref={ref} className="flood-current" data-cue="flood" aria-hidden/>;
}

const shards = [
  ['0 0,50% 0,49% 37%,27% 48%,0 30%',-1,-1],
  ['50% 0,100% 0,100% 31%,72% 49%,49% 37%',1,-1],
  ['0 30%,27% 48%,42% 68%,23% 77%,0 66%',-1,0],
  ['100% 31%,100% 67%,77% 79%,58% 68%,72% 49%',1,0],
  ['0 66%,23% 77%,42% 68%,50% 83%,50% 100%,0 100%',-.7,1],
  ['100% 67%,100% 100%,50% 100%,50% 83%,58% 68%,77% 79%',.7,1],
  ['49% 37%,72% 49%,58% 68%,50% 83%,42% 68%,27% 48%',0,-.8],
] as const;

function Marker({cue,reduced}: {cue:Exclude<LiveCue,{kind:'place-jian'|'yince'|'volley-projectile'}>;reduced:boolean}) {
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!node)return;
    const locate=()=>{
      const frame=document.querySelector(`[data-pid="${cue.pid}"] .seat-frame`);
      const slot=document.querySelector(`[data-pid="${cue.pid}"] .armor-points`);
      const a=cue.kind==='ink'?screenAnchors.deck:elementCenter(frame);
      if(!a)return;
      const b=elementCenter(slot)??a;
      const r=frame?.getBoundingClientRect();
      node.style.left=a.x+'px';node.style.top=a.y+'px';
      node.style.setProperty('--dx',(b.x-a.x)+'px');node.style.setProperty('--dy',(b.y-a.y)+'px');
      node.style.setProperty('--shield-size',Math.min(98,Math.max(53,(r?.width??90)*.64))+'px');
    };
    locate();window.addEventListener('resize',locate);return()=>window.removeEventListener('resize',locate);
  },[cue.pid,cue.kind]);
  if(cue.kind==='ink'&&!reduced)return null;
  if(cue.kind==='flood'&&!reduced)return null;
  const text=cue.kind==='bingjian'?'兵谏':cue.kind==='armor'?`护甲 +${cue.amount}`:cue.kind==='ink'?'墨水扩散':cue.kind==='flood'?`冲淹 · 弃 ${cue.amount}`:cue.kind==='seal'?'挽尊 · 置底':`余祸 · 摸牌 ${cue.normal} → ${cue.actual}`;
  const css={'--start-delay':Math.max(0,cue.started-performance.now())+'ms'} as CSSProperties;
  return <div ref={ref} role="status" aria-label={text} className={'board-marker '+(reduced?'still-marker':'motion-'+cue.kind)} style={css} data-cue={cue.kind}>
    {cue.kind==='bingjian'&&!reduced?<span className="bingjian-order"><i aria-hidden/><b>兵谏</b></span>:cue.kind==='armor'&&!reduced?<div className="shield-journey">
      <div className="shield-forge">{shards.map(([poly,x,y],i)=><i key={i} style={{clipPath:`polygon(${poly})`,'--sx':x,'--sy':y,'--twist':((i%3)-1)*21+'deg'} as CSSProperties}/>)}
        <span className="shield-joined"/><b>+{cue.amount}</b>
      </div><i className="shield-sparks"/>
    </div>:<span>{text}</span>}
  </div>;
}

function VolleyMarker({cue,asset,label}: {
  cue:Extract<LiveCue,{kind:'volley-projectile'}>; asset?:string; label:string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const locate = () => {
      const target=elementCenter(document.querySelector(`[data-pid="${cue.target}"] .seat-frame`));
      if (ref.current && target) {
        ref.current.style.left=target.x+'px';
        ref.current.style.top=target.y+'px';
      }
    };
    locate(); window.addEventListener('resize',locate);
    return ()=>window.removeEventListener('resize',locate);
  },[cue.target]);
  return <div ref={ref} className="volley-projectile" data-cue={cue.kind} data-still role="status" aria-label={label}>
    <i aria-hidden>{asset && <img src={asset} alt="" onError={e=>{e.currentTarget.hidden=true;}}/>}</i><span>{label}</span>
  </div>;
}

export function BoardEffects({cues,reduced,stillSkills,viewer,players}:{cues:LiveCue[];reduced:boolean;stillSkills:boolean;viewer:number;players:Player[]}) {
  return <>{cues.map(cue => {
    if (cue.kind === 'yince') return <YinceDuel key={cue.id} cue={cue} started={cue.started} reduced={reduced} players={players}/>;
    if (cue.kind === 'place-jian') return reduced ? null : <PlacedCards key={cue.id} cue={cue} />;
    if (cue.kind === 'flood' && !reduced) return <FloodCurrent key={cue.id} cue={cue} viewer={viewer} />;
    if (cue.kind === 'seal') return stillSkills ? <Marker key={cue.id} cue={cue} reduced/> : null;
    if (cue.kind === 'volley-projectile') {
      if (!stillSkills) return null;
      const effect = boundEffect(players[cue.pid],cue.kind);
      return <VolleyMarker key={cue.id} cue={cue} asset={effect?.asset} label={effect?.fallback ?? '火球'} />;
    }
    return <Marker key={cue.id} cue={cue} reduced={reduced} />;
  })}</>;
}
