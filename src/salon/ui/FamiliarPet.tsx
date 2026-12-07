import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { playSfx } from '../audio/sfx';
import { effectArt, packageCharacter } from '../packages/catalog';
import type { SeatPos } from '../game/types';
import './familiar-pet.css';

export interface FamiliarStatus {
  sleeping: boolean;
  level: number;
  ownerCharId: string;
}

export function familiarStageOf(status: { sleeping: boolean; level: number }) {
  return status.sleeping ? 0 : Math.min(3, Math.max(1, status.level));
}

export function familiarSpriteFor(ownerCharId: string, status: { sleeping: boolean; level: number }, fallback?: string) {
  const owner = packageCharacter(ownerCharId);
  const stage = familiarStageOf(status);
  return effectArt(owner, 'familiar.stage' + stage) ?? fallback;
}

export function FamiliarSprite({ src }: { src: string }) {
  const [frames, setFrames] = useState<number>();
  const isSheet = (frames ?? 1) > 1;

  return (
    <span
      className="pet-sprite-window"
      data-frames={frames}
      data-sheet={isSheet || undefined}
      style={{ '--pet-frames': frames } as CSSProperties}
    >
      <img
        className="pet-sprite"
        src={src}
        alt=""
        draggable={false}
        onLoad={({ currentTarget: img }) => {
          const ratio = img.naturalWidth / img.naturalHeight;
          setFrames(Number.isInteger(ratio) && ratio > 1 ? ratio : 1);
        }}
      />
    </span>
  );
}

function clampPos(x: number, y: number, half: number) {
  const pad = Math.max(24, half);
  return {
    x: Math.max(pad, Math.min(window.innerWidth - pad, x)),
    y: Math.max(pad, Math.min(window.innerHeight - pad, y)),
  };
}

export function DraggableFamiliarPet({
  status,
  fallbackAsset,
  label,
  seat,
  big = false,
  reduced,
}: {
  status: FamiliarStatus;
  fallbackAsset?: string;
  label: string;
  seat?: SeatPos;
  big?: boolean;
  reduced: boolean;
}) {
  const stage = familiarStageOf(status);
  const sprite = familiarSpriteFor(status.ownerCharId, status, fallbackAsset);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const petRef = useRef<HTMLButtonElement>(null);
  const [home, setHome] = useState<{ x: number; y: number } | null>(null);
  const [freePos, setFreePos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [landing, setLanding] = useState(false);
  const [tilt, setTilt] = useState(0);
  const [evolving, setEvolving] = useState(false);
  const [petting, setPetting] = useState(false);

  const prevStage = useRef(stage);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    lastX: number;
    moved: boolean;
  } | null>(null);

  // Measure resting home perch on Xixi's seat card and track resize cleanly.
  useLayoutEffect(() => {
    const measure = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      setHome({ x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 });
      setFreePos(cur => (cur ? clampPos(cur.x, cur.y, (petRef.current?.offsetWidth ?? 72) * 0.5) : null));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (anchorRef.current?.parentElement) ro.observe(anchorRef.current.parentElement);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [big, seat, stage]);

  // Trigger evolution glow + chime whenever the familiar awakens or levels up.
  useEffect(() => {
    const before = prevStage.current;
    prevStage.current = stage;
    if (stage <= before || reduced || document.hidden) {
      setEvolving(false);
      return;
    }
    setEvolving(true);
    playSfx('pet-evolve', { seat });
    const t = window.setTimeout(() => setEvolving(false), 900);
    return () => window.clearTimeout(t);
  }, [stage, reduced, seat]);

  const pos = freePos ?? home;

  const triggerPet = () => {
    playSfx('pet-chirp', { seat });
    if (reduced) return;
    setPetting(false);
    requestAnimationFrame(() => setPetting(true));
    window.setTimeout(() => setPetting(false), 560);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !pos) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      lastX: e.clientX,
      moved: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) >= 5) {
      d.moved = true;
      setDragging(true);
      setLanding(false);
    }
    if (d.moved) {
      const half = (petRef.current?.offsetWidth ?? 72) * 0.5;
      const vx = e.clientX - d.lastX;
      d.lastX = e.clientX;
      setTilt(Math.max(-18, Math.min(18, vx * 1.15)));
      setFreePos(clampPos(d.originX + dx, d.originY + dy, half));
    }
  };

  const finishDrag = (e: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setTilt(0);
    if (d.moved) {
      setDragging(false);
      if (!reduced) {
        setLanding(true);
        window.setTimeout(() => setLanding(false), 380);
      }
    } else if (!cancelled) {
      triggerPet();
    }
  };

  const petNode = pos ? createPortal(
    <button
      ref={petRef}
      type="button"
      className={`familiar-pet-floating${big ? ' is-big' : ''}`}
      data-seat-mark="familiar-pet"
      data-sfx="none"
      data-stage={stage}
      data-dormant={status.sleeping || undefined}
      data-dragging={dragging || undefined}
      data-landing={landing || undefined}
      data-evolving={evolving || undefined}
      data-petting={petting || undefined}
      data-reduced={reduced || undefined}
      aria-label={label}
      title="按住全屏拖动 · 点击摸摸 · 双击归位"
      style={{
        left: pos.x + 'px',
        top: pos.y + 'px',
        '--pet-tilt': tilt + 'deg',
      } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={e => finishDrag(e, false)}
      onPointerCancel={e => finishDrag(e, true)}
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => {
        e.stopPropagation();
        setFreePos(null);
        triggerPet();
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerPet();
        }
      }}
    >
      <span className="familiar-pet-body" aria-hidden="true">
        <i className="pet-aura" />
        {sprite && <FamiliarSprite key={sprite} src={sprite} />}
        {stage === 0 && !reduced && (
          <span className="pet-zzz">
            <i>Z</i>
            <i>z</i>
            <i>z</i>
          </span>
        )}
        {stage >= 2 && !reduced && (
          <span className="pet-sparkles">
            <i />
            <i />
          </span>
        )}
        {evolving && <i className="pet-evolve-burst" />}
        {petting && !reduced && <span className="pet-heart">♥</span>}
      </span>
    </button>,
    document.body
  ) : null;

  return (
    <>
      <span ref={anchorRef} className={`familiar-pet-home${big ? ' is-big' : ''}`} aria-hidden="true" />
      {petNode}
    </>
  );
}
