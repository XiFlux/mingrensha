import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, DoubleSide, Group, MathUtils, PerspectiveCamera, Vector2, Vector4 } from 'three';
import { stageFrameTime } from './cameraShake';
import { getSeatLayoutRect, measureSeatRect, pxToWorldScale } from './domAnchors';
import { useAmbientFrames } from './stageFrames';
import { beamFragment, beamVertex, dustFragment, dustVertex } from './shaders/spotlight';

export interface StageSpotlightProps {
  turnPid: number | null;
  isSelfTurn: boolean;
  reduced: boolean;
  dimmed?: boolean;
}

const moteCount = 26;
function dustSeeds() {
  const seeds = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; ++i) {
    seeds[i*3] = ((i*.618034 % 1) - .5)*1.5;
    seeds[i*3+1] = (i+.5)/moteCount;
    seeds[i*3+2] = (i*.754878 + .23) % 1;
  }
  return seeds;
}

export function StageSpotlight({ turnPid, isSelfTurn, reduced, dimmed }: StageSpotlightProps) {
  const group = useRef<Group>(null);
  const seeds = useMemo(dustSeeds, []);
  const u = useMemo(() => ({
    uLamp: { value: new Vector2() }, uFoot: { value: new Vector2() }, uRadii: { value: new Vector2() },
    uPortrait: { value: .7 }, uCardSpan: { value: .4 }, uSoftEntry: { value: 0 },
    uPeak: { value: .29 }, uTime: { value: 0 },
    uDpr: { value: 1 }, uIgnition: { value: 0 },
  }), []);
  const motion = useMemo(() => ({
    placed: false, sweepEnd: 0, last: 0, ignition: 0, neighbors: [] as number[],
    rect: new Vector4(), target: new Vector4(), velocity: new Vector4(),
    error: new Vector4(), impulse: new Vector4(),
  }), []);
  const wake = useThree(state => state.invalidate);
  useAmbientFrames(!reduced && turnPid !== null, 20);
  useLayoutEffect(() => {
    if (turnPid === null || reduced) { motion.placed = false; return; }
    measureSeatRect(turnPid);
    motion.neighbors = Array.from(document.querySelectorAll<HTMLElement>('.stage .seat-slot[data-pid]'),
      slot => Number(slot.dataset.pid)).filter(pid => pid !== turnPid);
    motion.last = stageFrameTime();
    motion.sweepEnd = motion.last + (motion.placed ? 330 : 0);
    motion.ignition = motion.sweepEnd;
    if (!document.hidden) wake();
  }, [turnPid, reduced, motion, wake]);
  useFrame(state => {
    if (!group.current || document.hidden) return;
    const seat = turnPid !== null && !reduced ? getSeatLayoutRect(turnPid) : null;
    group.current.visible = !!seat;
    if (!seat || !(state.camera instanceof PerspectiveCamera)) { motion.placed = false; return; }
    const now = stageFrameTime();
    const { rect, target, velocity, error, impulse } = motion;
    target.set(seat.x, seat.y, seat.width, seat.height);
    if (!motion.placed) {
      rect.copy(target);
      velocity.set(0, 0, 0, 0);
      motion.placed = true;
    }
    if (now < motion.sweepEnd) {
      // Exact critically damped solution; retain velocity when a sweep is interrupted.
      const dt = (now - motion.last) * .001, omega = 24, decay = Math.exp(-omega*dt);
      error.copy(rect).sub(target);
      impulse.copy(velocity).addScaledVector(error, omega);
      rect.copy(error).addScaledVector(impulse, dt).multiplyScalar(decay).add(target);
      velocity.addScaledVector(impulse, -omega*dt).multiplyScalar(decay);
    } else {
      rect.copy(target);
      velocity.set(0, 0, 0, 0);
    }
    motion.last = now;
    const flare = (now - motion.ignition)/180;
    u.uIgnition.value = flare > 0 && flare < 1 ? Math.sin(Math.PI*flare) : 0;
    if (flare < 1) state.invalidate();

    const { width, height } = state.size;
    const scale = pxToWorldScale(0, state.camera, state.size);
    const cx = rect.x + .5*rect.z, cy = rect.y + .46*rect.w;
    const beamLength = Math.min(height * .38, rect.w * 1.75);
    let lampY = Math.max(height * .014, cy - beamLength);
    let footY = rect.y + 1.32 * rect.w;
    // Leave an air gap between stacked seats even on compact layouts. Read only cached bounds.
    const gap = Math.min(12, rect.w * .06);
    for (let i = 0; i < motion.neighbors.length; ++i) {
      const other = getSeatLayoutRect(motion.neighbors[i]);
      if (!other || other.x + other.width < cx - rect.z*.83 || other.x > cx + rect.z*.83) continue;
      if (other.bottom <= rect.y) lampY = Math.max(lampY, Math.min(rect.y, other.bottom + gap));
      if (other.top >= rect.y + rect.w) footY = Math.min(footY, Math.max(rect.y + rect.w, other.top - gap));
    }
    const tilt = Math.min(rect.z * .14, (cy - lampY) * .10);
    const lampX = cx + MathUtils.clamp((width * .5 - cx) * .05, -tilt, tilt);
    const portrait = (cy-lampY)/(footY-lampY);
    const footX = lampX + (cx-lampX)/portrait;
    const softEntry = MathUtils.smoothstep(lampY / height, .022, .04);
    const throat = Math.max(3, rect.z * (.044 + .09 * softEntry));
    u.uLamp.value.set((lampX - width*.5)*scale, (height*.5 - lampY)*scale);
    u.uFoot.value.set((footX - width*.5)*scale, (height*.5 - footY)*scale);
    u.uRadii.value.set(throat*scale, (throat + (rect.z*.83 - throat)/portrait)*scale);
    u.uPortrait.value = portrait;
    u.uCardSpan.value = rect.w / (footY - lampY);
    u.uSoftEntry.value = softEntry;
    u.uPeak.value = (isSelfTurn ? .33 : .29) * (dimmed ? .24 : 1);
    u.uTime.value = now*.001;
    u.uDpr.value = state.viewport.dpr;
  });

  return <group ref={group} visible={turnPid !== null && !reduced} name="turn-spotlight">
    <mesh frustumCulled={false} renderOrder={-2}>
      <cylinderGeometry args={[1, 1, 1, 32, 1, true]} />
      <shaderMaterial uniforms={u} vertexShader={beamVertex} fragmentShader={beamFragment}
        blending={AdditiveBlending} transparent premultipliedAlpha side={DoubleSide} forceSinglePass
        depthWrite={false} toneMapped={false} />
    </mesh>
    <points frustumCulled={false} renderOrder={-1}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[seeds, 3]} /></bufferGeometry>
      <shaderMaterial uniforms={u} vertexShader={dustVertex} fragmentShader={dustFragment}
        blending={AdditiveBlending} transparent premultipliedAlpha depthWrite={false} toneMapped={false} />
    </points>
  </group>;
}
