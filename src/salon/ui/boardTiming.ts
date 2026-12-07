import {transferAnchorSnapshots} from '../scene/transferAnchors';

export const VOLLEY_IMPACT_MS = 390;
export const VOLLEY_STAGGER_MS = 140;
export const AIM_IMPACT_MS = 320;
export const AIM_STAGGER = 110;

export const INK_MS = 1000;
export const SHIELD_MS = 1040;
export const WAVE_LIFT_MS = 310;
export const WAVE_TRAVEL_MS = 660;
export const WAVE_MS = 1190;

export type Point = {x:number; y:number};
export function elementCenter(element?: Element | null): Point | null {
  if (!element) return null;
  const r = element.getBoundingClientRect();
  return {x:r.left+r.width/2, y:r.top+r.height/2};
}
export function seatCenter(pid: number) {
  return elementCenter(document.querySelector(`[data-pid="${pid}"] .seat-frame`));
}
export function floodSource(pid: number, viewer: number, cards: string[] = []) {
  if(pid === viewer && cards.length){
    const points=cards.map(id=>transferAnchorSnapshots.get('card:'+id)).filter((p):p is Point=>!!p&&p.x>=0&&p.x<=innerWidth);
    if(points.length)return {x:points.reduce((v,p)=>v+p.x,0)/points.length,y:points.reduce((v,p)=>v+p.y,0)/points.length};
  }
  const hand = pid === viewer && document.querySelector('.dock .hand');
  return (hand && elementCenter(hand)) || seatCenter(pid);
}
export function currentProgress(ms: number) {
  const p = Math.max(0, Math.min(1, ms / WAVE_TRAVEL_MS));
  return p*p*(3-2*p);
}
