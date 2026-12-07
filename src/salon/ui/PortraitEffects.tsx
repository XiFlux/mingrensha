import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { effectArt, packageCharacter } from '../packages/catalog';
import { MarkButton, type SeatMark } from './SeatMarks';
import './portrait-effects.css';

export function SkillSeal({ character, skill, gallery = false }: { character: string; skill: string; gallery?: boolean }) {
  const owner = packageCharacter(character);
  if (gallery && owner?.presentation?.effects?.['gallery.skills']?.preset === 'text') return null;
  const image = effectArt(owner, 'skill.' + skill);
  return image ? <img className="skill-seal" src={image} alt="" draggable={false} /> : null;
}

// Keep the last visible artwork just long enough to dissolve. Counts, targeting and
// accessibility always use the live marks, including after an interrupted exit.
function useExitArt<T>(value: T | undefined, animate: boolean) {
  const present = value !== undefined;
  const last = useRef<T>();
  const [tail, setTail] = useState<T>();
  useLayoutEffect(() => { if (value !== undefined) last.current = value; }, [value]);
  useLayoutEffect(() => {
    if (present || !animate) {
      setTail(undefined);
      if (!present) last.current = undefined;
      return;
    }
    if (last.current === undefined) return;
    setTail(last.current);
    last.current = undefined;
    const timer = window.setTimeout(() => setTail(undefined), 720);
    return () => window.clearTimeout(timer);
  }, [present, animate]);
  return value ?? (animate ? tail : undefined);
}

// A restored or newly connected seat starts in its settled pose. Only a live
// transition from no mark to a mark plays the entrance, even if counts update mid-flight.
function useMarkEntrance(active: boolean, still: boolean, duration: number) {
  const prior = useRef(active);
  const [entering, setEntering] = useState(false);
  useLayoutEffect(() => {
    const start = active && !prior.current && !still && !document.hidden;
    prior.current = active;
    setEntering(start);
    if (!start) return;
    const timer = window.setTimeout(() => setEntering(false),duration);
    return () => window.clearTimeout(timer);
  },[active,still,duration]);
  return entering;
}

// Vertices in portrait percentages. Adjacent facets share edges at the point of impact.
const frostPanes = [
  ['0 0,31% 0,42% 36%,49% 52%,18% 32%', -36,-39,-15],
  ['31% 0,74% 0,59% 29%,49% 52%,42% 36%', 4,-53,11],
  ['74% 0,100% 0,100% 26%,72% 37%,49% 52%,59% 29%', 36,-38,19],
  ['100% 26%,100% 64%,76% 55%,49% 52%,72% 37%', 49,-7,-15],
  ['100% 64%,100% 100%,74% 88%,61% 66%,49% 52%,76% 55%', 43,28,22],
  ['100% 100%,46% 100%,54% 75%,49% 52%,61% 66%,74% 88%', 11,47,-12],
  ['46% 100%,0 100%,23% 71%,49% 52%,54% 75%', -25,43,17],
  ['0 100%,0 55%,21% 54%,49% 52%,23% 71%', -42,18,-18],
  ['0 55%,0 0,18% 32%,49% 52%,21% 54%', -45,-12,13],
] as const;

function MistBank({ layer, art }: { layer: string; art: string }) {
  return <div className={'cloud-bank bank-' + layer} aria-hidden="true">
    <img src={art} draggable={false} alt="" /><img src={art} draggable={false} alt="" />
  </div>;
}

// The travelling splinters sit above the photo edge. Only the cloudy film is clipped to the card.
export function GuardImpact({impactId, bank, still}: {impactId: number; bank?: string; still: boolean}) {
  const previous = useRef({impactId, still});
  const [burst, setBurst] = useState(0);
  useLayoutEffect(() => {
    const fresh = impactId > previous.current.impactId && !previous.current.still;
    previous.current = {impactId, still};
    if (still) setBurst(0);
    else if (fresh && !document.hidden) setBurst(impactId);
  }, [impactId, still]);
  useLayoutEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(0), 760);
    return () => window.clearTimeout(timer);
  }, [burst]);
  if (!burst || !bank || still) return null;
  return <div className="mist-burst" key={burst} aria-hidden="true" style={{'--cloud-art':`url("${bank}")`} as CSSProperties}>
    <div className="mist-panes">
      <i className="mist-impact" />
      {frostPanes.map(([outline,x,y,spin],i) => <i key={outline} className="mist-pane" style={{
        clipPath:`polygon(${outline})`, '--dx':x+'%', '--dy':y+'%', '--spin':spin+'deg',
        '--sheen':(102 + i*16)+'deg',
      } as CSSProperties} />)}
    </div>
    <svg className="mist-splinters" viewBox="0 0 100 100" preserveAspectRatio="none">
      <g className="mist-cracks" strokeLinejoin="round" fill="none">
        <path d="m7 15 21 12 4 8 17 17-27-6-13 4m40 2 5-19 12-8 6-19M49 52l22-10 10-1 14-12M49 52l12 14 12 4 17 19M49 52l-6 17-13 9-8 16" />
      </g>
      {[6,32,57,83,109,134,158,188,211,238,264,289,315,341].map((angle,i) =>
        <g key={angle} transform={`translate(49 52) rotate(${angle})`}>
          <g className="mist-splinter" style={{'--distance':(32+(i*11)%24)+'px','--spread':(i%3-1)*5+'px',
            '--size':(.62+(i%4)*.15),'--twist':(i%2 ? -18 : 24)+'deg'} as CSSProperties}>
            <path d="m0 0 6-2 7 1-8 2z" fill="#daeff7" stroke="#64859e" strokeWidth=".48"/>
            <path d="m0 0 6-2 7 1-6.5.3z" fill="#fffcee"/>
          </g>
        </g>)}
    </svg>
  </div>;
}

export function CloudVeil({ mist, bank, leaf, still }: {
  mist?: string; bank?: string; leaf?: string; still: boolean;
}) {
  const texture = useExitArt(mist, !still);
  const entering = useMarkEntrance(!!mist, still, 1400);
  if (!texture) return null;
  return <div className="cloud-veil" data-state={mist ? 'guarded' : 'leaving'} data-entering={entering || undefined} data-still={still || undefined} aria-hidden="true">
    <div className="cloud-current">
      <div className="cloud-stream stream-east">
        <MistBank layer="far" art={texture} />
      </div>
      <div className="cloud-stream stream-west">
        <MistBank layer="near" art={bank ?? texture} />
      </div>
      {leaf && <img className="drifting-leaf" src={leaf} alt="" draggable={false} />}
    </div>
  </div>;
}

const slots = [1, 2, 3] as const;

function Jewel({ asset, tier }: { asset?: string; tier: number }) {
  return <span className="verdict-jewel" aria-hidden="true">
    <i className="jewel-halo" />
    {asset && <img className="jewel-cut" src={asset} alt="" draggable={false} />}
    {tier > 0 && <i className="jewel-reflection" key={tier} />}
    {tier >= 4 && <i className="jewel-star" />}
  </span>;
}

export function VerdictFrame({ marks, recorder, inspectable, still }: {
  marks: SeatMark[]; recorder?: number; inspectable: boolean; still: boolean;
}) {
  const live = marks.filter(mark => mark.verdict);
  const visible = useExitArt(live.length ? live : undefined, !still);
  const entering = useMarkEntrance(live.length > 0, still, 1050);
  if (!visible?.length) return null;
  const first = visible[0].verdict!;
  const owner = packageCharacter(first.owner);
  const sight = recorder !== undefined && visible.some(mark => mark.verdict?.source === recorder);
  const aimingArt = sight && effectArt(owner, 'sight.punishment');
  const clasp = effectArt(owner,'field.clasp');
  return <div className="verdict-frame" data-state={live.length ? 'marked' : 'leaving'} data-entering={entering || undefined}
    data-sighted={sight || undefined} data-still={still || undefined} aria-hidden={!live.length || undefined}>
    <img className="verdict-metal" src={first.frame} alt="" draggable={false} />
    {entering && <div className="verdict-shackles" aria-hidden="true">
      {['north','west','east','south'].map(side => <img key={side} className={'shackle from-' + side}
        src={first.frame} alt="" draggable={false} />)}
    </div>}
    {aimingArt && <div className="verdict-sight" aria-hidden="true"><img src={aimingArt} alt="" /></div>}
    <div className="verdict-crown">
      {clasp && <img className="verdict-lockplate" src={clasp} alt="" draggable={false} />}
      {slots.map(slot => {
        const records = visible.filter(mark => mark.verdict?.slot === slot);
        // Each recorder owns an independent cap. Two records at two must never light a fourth-tier gem.
        const highest = records.reduce<SeatMark | undefined>((best, mark) => !best || mark.count! > best.count! ? mark : best, undefined);
        const tier = Math.min(4, highest?.count ?? 0);
        const mark = highest && records.length > 1 ? {
          ...highest, label:'罚' + slot, description:records.map(record => record.description).join('\n'),
        } : highest;
        const stone = effectArt(owner,'jewel.penalty' + slot) ?? highest?.asset ?? effectArt(owner,'mark.penalty' + slot);
        const face = <Jewel asset={stone} tier={tier} />;
        return <div className="verdict-slot" key={slot} data-slot={slot} data-tier={tier}>
          {mark && live.length > 0 && inspectable
            ? <MarkButton mark={mark} face={face} />
            : face}
        </div>;
      })}
    </div>
  </div>;
}

export function InvocationArt({ preset }: { preset?: string }) {
  if (preset === 'familiar-awakening' || preset === 'ember-seal') {
    return <div aria-hidden="true" className="academy-invocation" data-preset={preset}><i /><i /></div>;
  }
  if (preset === 'mirror-splinters' || preset === 'dream-tide') {
    return <div aria-hidden="true" className="mirror-invocation" data-preset={preset}>
      <i /><i /><i /><i /><i />
    </div>;
  }
  if (preset === 'astral-writ' || preset === 'astral-sight') {
    return <div aria-hidden="true" className="astral-invocation">
      <i className="astral-orbit" /><i className="astral-orbit inner" />
      {[0, 1, 2, 3].map(i => <i key={i} className="astral-ray" style={{'--angle':i * 90 + 'deg'} as CSSProperties} />)}
    </div>;
  }
  return null;
}

