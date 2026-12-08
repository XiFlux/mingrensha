import { PerspectiveCamera, Vector3 } from 'three';
import { stageTranslation } from './cameraShake';

export interface SeatRect {
  x: number; y: number; width: number; height: number; top: number; bottom: number;
}
interface Viewport { width: number; height: number; left?: number; top?: number }
interface Anchor { frame: HTMLElement; layout: SeatRect; viewport: SeatRect }

const frames = new Map<number, Anchor>();
export const pointer = { x: 0, y: 0, inside: false, seatPid:null as number|null };
let observer: ResizeObserver | null = null;
const emptyRect = (): SeatRect => ({ x: 0, y: 0, width: 0, height: 0, top: 0, bottom: 0 });

function copyRect(out: SeatRect, from: SeatRect, dx: number, dy: number) {
  out.x = from.x + dx;
  out.top = out.y = from.y + dy;
  out.width = from.width;
  out.height = from.height;
  out.bottom = out.top + out.height;
  return out;
}

function refresh(anchor: Anchor) {
  copyRect(anchor.layout, anchor.frame.getBoundingClientRect(), -stageTranslation.x, -stageTranslation.y);
}

/** React ref registration also covers seat replacement and layout changes without polling the DOM. */
export function setSeatFrame(pid: number, frame: HTMLElement | null) {
  const previous = frames.get(pid);
  if (previous) observer?.unobserve(previous.frame);
  if (!frame) { frames.delete(pid); return; }
  const anchor = { frame, layout: emptyRect(), viewport: emptyRect() };
  frames.set(pid, anchor);
  if (observer) { observer.observe(frame); refresh(anchor); }
}

export function refreshSeatLayout(pid: number) {
  const anchor = frames.get(pid);
  if (observer && anchor) refresh(anchor);
}

/** Unshaken layout coordinates for meshes whose camera already applies stage trauma. */
export function getSeatLayoutRect(pid: number): Readonly<SeatRect> | null {
  const rect = frames.get(pid)?.layout;
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

/** Current viewport bounds without a layout read. Treat the cached result as read-only. */
export function getSeatRect(pid: number): Readonly<SeatRect> | null {
  const anchor = frames.get(pid);
  return anchor && getSeatLayoutRect(pid)
    ? copyRect(anchor.viewport, anchor.layout, stageTranslation.x, stageTranslation.y) : null;
}

/** Synchronous fallback for effects fired in the same commit as a layout change. */
export function measureSeatRect(pid: number): Readonly<SeatRect> | null {
  const anchor = frames.get(pid);
  if (anchor) { refresh(anchor); return getSeatRect(pid); }
  const rect = document.querySelector(`[data-pid="${pid}"] .seat-frame`)?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

export function mountDomAnchors() {
  const refreshAll = () => frames.forEach(refresh);
  const resize = new ResizeObserver(refreshAll);
  observer = resize;
  frames.forEach(({ frame }) => resize.observe(frame));
  refreshAll();
  const move = (event: PointerEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    const seat=event.target instanceof Element && event.target.closest<HTMLElement>('.seat-slot[data-pid]');
    pointer.seatPid=seat ? Number(seat.dataset.pid) : null;
  };
  const leave = () => { pointer.inside = false; pointer.seatPid=null; };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerleave', leave, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave, { passive: true });
  window.addEventListener('blur', leave);
  window.addEventListener('resize', refreshAll);
  window.addEventListener('scroll', refreshAll, { passive: true, capture: true });
  return () => {
    resize.disconnect();
    if (observer === resize) observer = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerleave', leave);
    document.documentElement.removeEventListener('pointerleave', leave);
    window.removeEventListener('blur', leave);
    window.removeEventListener('resize', refreshAll);
    window.removeEventListener('scroll', refreshAll, true);
    leave();
  };
}

const eye = new Vector3();

/** Intersect the viewport ray with the world XY plane at worldZ. */
export function screenToWorld(px: number, py: number, worldZ: number, camera: PerspectiveCamera, size: Viewport, out = new Vector3()) {
  camera.getWorldPosition(eye);
  out.set(2 * (px - (size.left ?? 0)) / size.width - 1, 1 - 2 * (py - (size.top ?? 0)) / size.height, .5)
    .unproject(camera).sub(eye);
  return out.multiplyScalar((worldZ - eye.z) / out.z).add(eye);
}

/** World units per CSS pixel for the stage camera looking down the negative Z axis. */
export function pxToWorldScale(worldZ: number, camera: PerspectiveCamera, size: Viewport) {
  camera.getWorldPosition(eye);
  return 2 * (eye.z - worldZ) / (camera.projectionMatrix.elements[5] * size.height);
}
