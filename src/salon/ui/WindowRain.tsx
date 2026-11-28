import { memo, useEffect, useRef, type CSSProperties } from 'react';
import './window-rain.css';

type Scene = 'hall' | 'table' | 'study';
// Coordinates are measured on the 1672 × 941 backdrops, relative to each window.
// Keep the mullions, curtains, figures and plants in front of both rain layers.
const WINDOWS = {
  hall: { x: 1060, width: 605, height: 365, panes: [
    'M100 0h17v26h-17z M124 0h18v26h-18z M150 0h21v46h-21z',
    'M102 33h16v39h-11l-5-5z M125 58h46v61l-14-20-16-17-16-8z',
    'M151 180h67v161h-67z',
    'M236 0h26v52h-26z M269 0h37v52h-37z M313 0h44v52h-44z',
    'M237 63h121v133c-15 12-24 39-23 70l4 53-9 8h-93z',
    'M403 0h16v51h-16z M427 0h16v50h-16z M450 0h40v51h-40z M496 0l13 48h-13z',
    'M403 113l17-20v94h-17z M428 85l20-15v-8h70l16 47 20 50v145h-47l-4-60-6-20c-15-21-46-31-71-34z',
    'M570 196l26 63v54h-26z',
  ], runs: 37, showers: 68 },
  table: { x: 1240, width: 432, height: 265, panes: [
    'M45 0h72v97l-72-8z M45 101l72 8v54l-72-13z',
    'M141 0h83v108l-83-9z M141 113l83 10v59l-83-19z',
    'M244 0h146v131l-146-23z M244 126l146 20v94q-75-35-146-53z',
    'M408 0h24v135l-24-4z M408 148l24 2v113l-24-13z',
  ], runs: 22, showers: 43 },
  study: { x: 1030, width: 506, height: 179, panes: [
    'M32 0h14v43h-14z M55 0h26v125l-26-2z M115 0h50v129l-50-5z',
    'M197 0h86v137l-86-8z M198 146l84 8v18l-84-8z',
    'M407 116l29-37 45-1v61l-74-6z',
  ], runs: 14, showers: 23 },
} as const;

// Each silhouette is rasterized once. Only the HTML sprite's transform and
// opacity animate; animating SVG geometry here would lay out the window every frame.
function svgImage(viewBox: string, drawing: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="none">${drawing}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function dropImage(runner: boolean, warm: boolean) {
  const drawing = runner
    ? `<path d="M.7-22Q-1-13 .2-9T0-.8" stroke="${warm ? '#ffd39b' : '#c0d8e3'}" stroke-opacity=".43" stroke-width=".95" fill="none"/><path d="M0-5C.4-3 2.2-1.2 2.2.5 2.2 3-1.7 3.2-1.8.6-1.8-.9-.5-3 0-5Z" fill="#1f3545" fill-opacity=".52"/><ellipse cx="-.52" cy=".1" rx=".94" ry="1.6" fill="${warm ? '#ffe6b9' : '#e4f3fa'}"/>`
    : `<path d="m0 0 2.2-14" stroke="${warm ? '#efcca5' : '#d6e9ff'}" stroke-width="1.02" stroke-linecap="round"/>`;
  return svgImage('-3 -23 7 27', drawing);
}

function makeRain(scene: Scene) {
  const glass = WINDOWS[scene];
  const style: CSSProperties = {
    left: `${glass.x / 1672 * 100}%`, width: `${glass.width / 1672 * 100}%`,
    height: `${glass.height / 941 * 100}%`,
    maskImage: svgImage(`0 0 ${glass.width} ${glass.height}`, `<path d="${glass.panes.join(' ')}"/>`),
  };
  let seed = glass.x;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const drops = Array.from({length: glass.runs + glass.showers}, (_, i) => {
    const runner = i < glass.runs;
    const travel = runner ? 55 + random() * 95 : 105 + random() * 120;
    const seconds = runner ? 2.3 + random() * 2.7 : .58 + random() * .51;
    const x = 32 + random() * (glass.width - 32);
    const y = random() * (glass.height + travel * .8) - travel * .8;
    const size = runner ? .75 + random() * .5 : .65 + random() * .52;
    const warm = random() < .2;
    const dx = runner ? random() * 3 - 1.5 : -(6 + random() * 10);
    const width = size * 7, height = size * 27;
    return { runner, style: {
      left: `${(x - size * 3) / glass.width * 100}%`, top: `${(y - size * 23) / glass.height * 100}%`,
      width: `${width / glass.width * 100}%`, height: `${height / glass.height * 100}%`,
      backgroundImage: dropImage(runner, warm),
      '--wet-dx': `${dx / width * 100}%`, '--wet-dy': `${travel / height * 100}%`,
      '--wet-x': `${100 / width}%`, '--wet-y': `${100 / height}%`,
      animationDuration: seconds + 's', animationDelay: -(random() * seconds) + 's',
    } as CSSProperties };
  });
  return { style, drops };
}
const RAIN = { hall: makeRain('hall'), table: makeRain('table'), study: makeRain('study') };

export const WindowRain = memo(function WindowRain({scene, reduced = false}: {scene: Scene; reduced?: boolean}) {
  const rain = RAIN[scene];
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reduced) return;
    const pause = () => layer.current?.toggleAttribute('data-paused', document.hidden);
    pause();
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, [reduced]);
  if (reduced) return null;
  return <div className={`window-rain rain-${scene}`} aria-hidden="true" ref={layer}>
    <div className="rain-artboard">
      <div className="rain-panes" style={rain.style}>
        {rain.drops.map((d, i) => <i key={i} className={d.runner ? 'glass-runner' : 'rain-streak'} style={d.style} />)}
      </div>
    </div>
  </div>;
});
