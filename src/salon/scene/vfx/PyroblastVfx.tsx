import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AdditiveBlending, CubicBezierCurve3, DoubleSide, Group, Mesh, Vector3 } from 'three';
import { playSfx, setFireBrewLocked } from '../../audio/sfx';
import type { Player, VolleyCharge } from '../../game/types';
import type { LiveCue } from '../../ui/BoardEffects';
import type { HitImpact } from '../../ui/useHitImpacts';
import { VOLLEY_IMPACT_MS } from '../../ui/boardTiming';
import { getSeatLayoutRect, getSeatRect, pointer } from './domAnchors';
import { anchorSkill, clamp01, makeRibbon, particleSeeds, traceRibbon } from './skillPaths';
import * as shader from './shaders/pyroblast';

/** Shared magnetic lock-on target so near-seat clicks fire straight at the snapped seat. */
export const pyroblastSnap = { pid: null as number | null };

const overlay={transparent:true,depthTest:false,depthWrite:false,toneMapped:false};
function flameUniforms(curve=new CubicBezierCurve3()){
  return {uTime:{value:0},uProgress:{value:0},uChaos:{value:0},uLocked:{value:0},uDpr:{value:1},uRadius:{value:28},uComet:{value:0},
    uP0:{value:curve.v0},uP1:{value:curve.v1},uP2:{value:curve.v2},uP3:{value:curve.v3}};
}
type FlameUniforms=ReturnType<typeof flameUniforms>;

function Embers({count,mode,u}:{count:number;mode:number;u:FlameUniforms}){
  const seeds=useMemo(()=>particleSeeds(count),[count]);
  const uniforms=useMemo(()=>({...u,uMode:{value:mode}}),[u,mode]);
  return <points renderOrder={8} frustumCulled={false}>
    <bufferGeometry><bufferAttribute attach="attributes-position" args={[seeds,3]}/></bufferGeometry>
    <shaderMaterial {...overlay} uniforms={uniforms} vertexShader={shader.emberVertex} fragmentShader={shader.emberFragment}/>
  </points>;
}
function FlameBody({u}:{u:FlameUniforms}){
  return <>
    <mesh renderOrder={5} frustumCulled={false}><planeGeometry args={[4.15,4.15]}/>
      <shaderMaterial {...overlay} blending={AdditiveBlending} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.coronaFragment}/></mesh>
    <mesh renderOrder={6} frustumCulled={false}><icosahedronGeometry args={[1,4]}/>
      <shaderMaterial {...overlay} uniforms={u} vertexShader={shader.orbVertex} fragmentShader={shader.orbFragment}/></mesh>
  </>;
}

function findSnappedTarget(targets:number[]): number | null {
  if (!pointer.inside || !targets.length) return null;
  if (pointer.seatPid !== null && targets.includes(pointer.seatPid)) return pointer.seatPid;
  let bestPid: number | null = null;
  let bestDist = Infinity;
  for (const pid of targets) {
    const r = getSeatRect(pid);
    if (!r) continue;
    const pad = Math.max(38, Math.min(72, r.width * 0.44));
    const dx = Math.max(r.x - pointer.x, 0, pointer.x - (r.x + r.width));
    const dy = Math.max(r.y - pointer.y, 0, pointer.y - r.bottom);
    const edgeDist = Math.hypot(dx, dy);
    if (edgeDist > pad) continue;
    const centerDist = Math.hypot(pointer.x - (r.x + r.width * 0.5), pointer.y - (r.y + r.height * 0.5));
    if (centerDist < bestDist) {
      bestDist = centerDist;
      bestPid = pid;
    }
  }
  return bestPid;
}

function TargetRuneRing({originPid,targetPid,lockedRef}:{originPid:number;targetPid:number;lockedRef:{current:number|null}}) {
  const mesh = useRef<Mesh>(null);
  const u = useMemo(() => ({ uTime: { value: 0 }, uChaos: { value: 0 }, uLocked: { value: 0 } }), []);
  useFrame(() => {
    if (!mesh.current) return;
    const origin = getSeatLayoutRect(originPid);
    const target = getSeatLayoutRect(targetPid);
    mesh.current.visible = !!origin && !!target;
    if (!origin || !target) return;
    const t = (performance.now() % 120000) / 1000;
    const locked = lockedRef.current === targetPid ? 1 : 0;
    u.uTime.value = t;
    u.uLocked.value += (locked - u.uLocked.value) * 0.25;
    const dx = target.x + target.width * 0.5 - (origin.x + origin.width * 0.5);
    const dy = (origin.y + origin.height * 0.5) - (target.y + target.height * 0.5);
    mesh.current.position.set(dx, dy, 0);
    const base = Math.max(76, Math.min(148, target.width * 1.24));
    const pulse = locked ? (1.05 + 0.05 * Math.sin(t * 7.8)) : (0.96 + 0.03 * Math.sin(t * 2.8 + targetPid));
    mesh.current.scale.setScalar(base * pulse);
  });
  return <mesh ref={mesh} renderOrder={7} frustumCulled={false} name={`yanbao-target-ring-${targetPid}`}>
    <planeGeometry />
    <shaderMaterial {...overlay} blending={AdditiveBlending} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.runeFragment} />
  </mesh>;
}

function AimCrosshair({originPid,targets,players,lockedRef}:{originPid:number;targets:number[];players?:Player[];lockedRef:{current:number|null}}) {
  const mesh = useRef<Mesh>(null);
  const u = useMemo(() => ({ uTime: { value: 0 }, uLocked: { value: 0 } }), []);
  const pos = useRef<{ x: number; y: number; init: boolean; lastMs: number }>({ x: 0, y: 0, init: false, lastMs: 0 });
  const prevLock = useRef<number | null>(null);
  useEffect(() => () => {
    pyroblastSnap.pid = null;
    lockedRef.current = null;
    setFireBrewLocked(false);
  }, [lockedRef]);
  useFrame(() => {
    if (!mesh.current) return;
    const originLayout = getSeatLayoutRect(originPid);
    const originViewport = getSeatRect(originPid);
    if (!originLayout || !originViewport || document.hidden) {
      mesh.current.visible = false;
      return;
    }
    const now = performance.now();
    const dt = pos.current.lastMs ? Math.min(0.05, Math.max(0.001, (now - pos.current.lastMs) * 0.001)) : 0.016;
    pos.current.lastMs = now;
    const t = (now % 120000) / 1000;
    u.uTime.value = t;

    const snapped = findSnappedTarget(targets);
    lockedRef.current = snapped;
    pyroblastSnap.pid = snapped;
    if (snapped !== prevLock.current) {
      if (snapped !== null) playSfx('fireball-lock', { seat: players?.[snapped]?.seat });
      setFireBrewLocked(snapped !== null);
      prevLock.current = snapped;
    }

    const lockedRect = snapped !== null ? getSeatLayoutRect(snapped) : null;
    if (!lockedRect && !pointer.inside) {
      mesh.current.visible = false;
      return;
    }
    mesh.current.visible = true;
    const destX = lockedRect
      ? (lockedRect.x + lockedRect.width * 0.5) - (originLayout.x + originLayout.width * 0.5)
      : pointer.x - (originViewport.x + originViewport.width * 0.5);
    const destY = lockedRect
      ? (originLayout.y + originLayout.height * 0.5) - (lockedRect.y + lockedRect.height * 0.5)
      : (originViewport.y + originViewport.height * 0.5) - pointer.y;

    if (!pos.current.init) {
      pos.current.x = destX;
      pos.current.y = destY;
      pos.current.init = true;
    } else {
      const k = 1 - Math.exp(-(lockedRect ? 26 : 32) * dt);
      pos.current.x += (destX - pos.current.x) * k;
      pos.current.y += (destY - pos.current.y) * k;
    }
    const lockGoal = lockedRect ? 1 : 0;
    u.uLocked.value += (lockGoal - u.uLocked.value) * Math.min(1, dt * 18);

    mesh.current.position.set(pos.current.x, pos.current.y, 1);
    const freeBase = Math.max(58, Math.min(92, originLayout.width * 0.62));
    const snapBase = lockedRect ? Math.max(70, Math.min(126, lockedRect.width * 0.88)) : freeBase;
    const base = freeBase + (snapBase - freeBase) * u.uLocked.value;
    // Dynamic pulsing scale (忽大忽小缩放), tightening energetically when snapped onto a seat.
    const pulse = lockedRect
      ? (0.94 + 0.11 * Math.sin(t * 9.2))
      : (1.0 + 0.16 * Math.sin(t * 6.0));
    mesh.current.scale.setScalar(base * pulse);
  });
  return <mesh ref={mesh} visible={false} renderOrder={9} frustumCulled={false} name="yanbao-crosshair">
    <planeGeometry />
    <shaderMaterial {...overlay} blending={AdditiveBlending} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.crosshairFragment} />
  </mesh>;
}

function PyroblastOrb({charge,targets,players,ended}:{charge:VolleyCharge;targets?:number[];players?:Player[];ended:number|null}) {
  const root=useRef<Group>(null), body=useRef<Group>(null), embers=useRef<Group>(null), ash=useRef<Group>(null);
  const lockedRef = useRef<number | null>(null);
  const u=useMemo(()=>flameUniforms(),[]);
  const aiming = !ended && !charge.random && !!targets?.length;
  useEffect(() => {
    if (!aiming) {
      lockedRef.current = null;
      pyroblastSnap.pid = null;
      setFireBrewLocked(false);
    }
  }, [aiming]);
  useFrame(state=>{
    if (!root.current || !body.current || !ash.current || !embers.current) return;
    const seat=anchorSkill(root.current,charge.pid,state), now=performance.now();
    const collapse=ended===null?0:clamp01((now-ended)/260);
    root.current.visible=!!seat && collapse<1;
    if (!root.current.visible || !seat || document.hidden) return;
    const radius=Math.min(38,Math.max(22,seat.width*.295));
    u.uTime.value=(now%120000)/1000; u.uChaos.value=Number(charge.random); u.uDpr.value=state.gl.getPixelRatio();
    u.uRadius.value=radius; u.uProgress.value=collapse;
    body.current.scale.setScalar(radius*(1-collapse)**2);
    embers.current.visible=ended===null; ash.current.visible=ended!==null;
    state.invalidate();
  });
  return <group ref={root} visible={false} name="yanbao-charge">
    {aiming && targets!.map(pid => <TargetRuneRing key={pid} originPid={charge.pid} targetPid={pid} lockedRef={lockedRef} />)}
    {aiming && <AimCrosshair originPid={charge.pid} targets={targets!} players={players} lockedRef={lockedRef} />}
    <group ref={body}><FlameBody u={u}/>
      {charge.random && <mesh renderOrder={7} frustumCulled={false}><planeGeometry args={[4.1,4.1]}/>
        <shaderMaterial {...overlay} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.runeFragment}/></mesh>}
    </group>
    <group ref={embers}><Embers u={u} mode={0} count={charge.count}/><Embers u={u} mode={1} count={26}/></group>
    <group ref={ash}><mesh frustumCulled={false} renderOrder={6}><planeGeometry args={[115,115]}/>
      <shaderMaterial {...overlay} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.ashFragment}/></mesh>
      <Embers u={u} mode={3} count={12}/></group>
  </group>;
}

function setBallisticPath(curve:CubicBezierCurve3,x:number,y:number,self:boolean) {
  curve.v0.set(0,0,0);curve.v3.set(x,y,0);
  if (self) {
    curve.v1.set(-101,125,85); curve.v2.set(9,181,58);
  } else {
    const lift=Math.min(208,Math.max(32,Math.hypot(x,y)*.25));
    curve.v1.set(x*.26,y*.26+lift,75); curve.v2.set(x*.75,y*.75+lift*.89,58);
  }
}

function Fireball({cue,landedAt}:{cue:Extract<LiveCue,{kind:'volley-projectile'}>;landedAt?:number}) {
  const root=useRef<Group>(null), flight=useRef<Group>(null), ball=useRef<Group>(null), impact=useRef<Group>(null),shell=useRef<Mesh>(null);
  const curve=useMemo(()=>new CubicBezierCurve3(),[]), ribbon=useMemo(makeRibbon,[]);
  const u=useMemo(()=>flameUniforms(curve),[curve]), tangent=useMemo(()=>new Vector3(),[]);
  useEffect(()=>()=>ribbon.dispose(),[ribbon]);
  u.uComet.value=1;
  useFrame(state=>{
    if (!root.current || !flight.current || !ball.current || !impact.current || !shell.current) return;
    const ms=performance.now()-cue.started,seat=anchorSkill(root.current,cue.pid,state),target=getSeatLayoutRect(cue.target);
    root.current.visible=!!seat && !!target && ms>=0 && ms<cue.ends-cue.started;
    if (ms<cue.ends-cue.started && !document.hidden) state.invalidate();
    if (!root.current.visible || !seat || !target) return;
    const x=target.x+target.width/2-seat.x-seat.width/2,y=seat.y+seat.height/2-target.y-target.height/2;
    setBallisticPath(curve,x,y,cue.pid===cue.target);
    u.uTime.value=ms/1000; u.uDpr.value=state.gl.getPixelRatio();
    // Wait for the same committed landing that updates the HP rail and recoil,
    // including a delayed main-thread frame. Prevented hits use the cue clock.
    const inFlight=landedAt===undefined ? ms<VOLLEY_IMPACT_MS : landedAt===0;
    flight.current.visible=inFlight; impact.current.visible=!inFlight;
    if (inFlight) {
      const t=clamp01((ms-55)/(VOLLEY_IMPACT_MS-55))**1.2;
      u.uProgress.value=t;
      curve.getTangent(0,tangent);
      // Ease into the pulled-back release position without a jump at 55ms.
      curve.v0.addScaledVector(tangent,-13*Math.min(ms/55,1));
      curve.getPoint(t,ball.current.position);
      ball.current.scale.setScalar(Math.min(32,Math.max(20,seat.width*.26))*(1-.18*t));
      traceRibbon(ribbon,curve,Math.max(0,t-.36),t,15,true);
    } else {
      const elapsed=landedAt===undefined ? ms-VOLLEY_IMPACT_MS : performance.now()-landedAt;
      const t=clamp01(elapsed/(cue.ends-cue.started-VOLLEY_IMPACT_MS));
      u.uProgress.value=t;
      impact.current.position.copy(curve.v3);
      shell.current.scale.setScalar(13+58*Math.sqrt(t));
    }
  });
  return <group ref={root} visible={false} name="yanbao-projectile">
    <group ref={flight}>
      <mesh geometry={ribbon} renderOrder={4} frustumCulled={false}><shaderMaterial {...overlay} side={DoubleSide} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.arcFragment}/></mesh>
      <Embers u={u} mode={2} count={44}/>
      <group ref={ball}><FlameBody u={u}/></group>
    </group>
    <group ref={impact}>
      <mesh ref={shell} renderOrder={4} frustumCulled={false}><icosahedronGeometry args={[1,3]}/>
        <shaderMaterial {...overlay} uniforms={u} vertexShader={shader.orbVertex} fragmentShader={shader.shellFragment}/></mesh>
      <mesh renderOrder={5} frustumCulled={false}><planeGeometry args={[220,220]}/>
        <shaderMaterial {...overlay} uniforms={u} vertexShader={shader.spriteVertex} fragmentShader={shader.burstFragment}/></mesh>
      <Embers u={u} mode={3} count={54}/>
    </group>
  </group>;
}

export function PyroblastVfx({charge,cues,hits,targets,players}:{charge:VolleyCharge|null;cues:LiveCue[];hits:HitImpact[];targets?:number[];players?:Player[]}) {
  const last=useRef(charge);
  const [ash,setAsh]=useState<{charge:VolleyCharge;ended:number}|null>(null);
  const pid=charge?.pid,stage=charge?.stage;
  useLayoutEffect(()=>{
    const previous=last.current;
    last.current=charge;
    if (charge || previous?.stage!=='offer') {setAsh(null);return;}
    setAsh({charge:previous,ended:performance.now()});
    const timer=window.setTimeout(()=>setAsh(null),260);
    return ()=>clearTimeout(timer);
  },[pid,stage]);
  const shots=cues.filter((c):c is Extract<LiveCue,{kind:'volley-projectile'}>=>c.kind==='volley-projectile');
  const cooling=ash && !shots.some(c=>c.pid===ash.charge.pid && c.started>=ash.ended-20) ? ash:null;
  return <>
    {charge ? <PyroblastOrb key={charge.pid} charge={charge} targets={targets} players={players} ended={null}/>
      : cooling && <PyroblastOrb key={cooling.charge.pid} charge={cooling.charge} ended={cooling.ended}/>}
    {shots.map(c=><Fireball key={c.id} cue={c} landedAt={hits.find(hit=>hit.volleyId===c.id)?.started}/>)}
  </>;
}
