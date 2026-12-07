import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BufferGeometry, CubicBezierCurve3, DoubleSide, Euler, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import type { Player } from '../../game/types';
import { usesMechanic } from '../../packages/mechanics';
import type { LiveCue } from '../../ui/BoardEffects';
import { getSeatLayoutRect } from './domAnchors';
import { anchorSkill, clamp01, makeRibbon, particleSeeds, traceRibbon } from './skillPaths';
import * as shader from './shaders/paperPlane';

function foldedPaper() {
  const flat:number[]=[], folded:number[]=[], creases:number[]=[];
  // Each wing has a broad upper panel, a folded lip and an inset belly.
  for (const side of [-1,1]) {
    const corners=[
      [0,1.08,0, 0,1.24,.16, 1],
      [.76,1.08,0, .065,.96,.12, 0],
      [.76,-.91,0, .94,-.87,.22, 0],
      [.24,-.91,0, .13,-.54,.02, 1],
      [0,-.91,0, 0,-.78,-.38, 1],
    ];
    for (const tri of [[0,1,2],[0,2,3],[0,3,4]]) {
      for (const i of side===1?[...tri].reverse():tri) {
        const [x,y,z,fx,fy,fz,crease]=corners[i];
        flat.push(side*x,y,z); folded.push(side*fx,fy,fz); creases.push(crease);
      }
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(folded,3));
  g.setAttribute('aPlanePos',g.getAttribute('position'));
  g.setAttribute('aFlatPos',new Float32BufferAttribute(flat,3));
  g.setAttribute('aCrease',new Float32BufferAttribute(creases,1));
  g.computeVertexNormals();
  return g;
}

const foil=particleSeeds(14);
const noDepth={depthTest:false,depthWrite:false,toneMapped:false};
function PaperPlane({cue,to}:{cue:Extract<LiveCue,{kind:'seal'}>;to:number}) {
  const root=useRef<Group>(null), plane=useRef<Mesh>(null), trail=useRef<Mesh>(null), land=useRef<Group>(null);
  const paper=useMemo(foldedPaper,[]), ribbon=useMemo(makeRibbon,[]);
  const curve=useMemo(()=>new CubicBezierCurve3(),[]), dir=useMemo(()=>new Vector3(),[]);
  const rotation=useMemo(()=>new Euler(0,0,0,'ZXY'),[]);
  const ahead=useMemo(()=>new Vector3(),[]);
  useEffect(()=>()=>{paper.dispose();ribbon.dispose();},[paper,ribbon]);
  const u=useMemo(()=>({uFold:{value:0},uTime:{value:0},uLand:{value:0},uDpr:{value:1}}),[]);
  useFrame(state=>{
    if (!root.current || !plane.current || !trail.current || !land.current) return;
    const ms=performance.now()-cue.started, seat=anchorSkill(root.current,cue.pid,state), target=getSeatLayoutRect(to);
    root.current.visible=!!seat && !!target && ms>=0 && ms<1020;
    if (ms<1020 && !document.hidden) state.invalidate();
    if (!root.current.visible || !seat || !target) return;
    const x=target.x+target.width/2-seat.x-seat.width/2, y=seat.y+seat.height/2-target.y-target.height/2;
    const lane=cue.formation??0, side=lane%2?-1:1;
    const length=Math.max(1,Math.hypot(x,y)), bend=side*Math.min(115,length*.29)*(1+.14*Math.floor(lane/2));
    curve.v0.set(0,0,0);
    curve.v1.set(x*.21-y/length*bend,y*.21+x/length*bend+48,105+lane*9);
    curve.v2.set(x*.77-y/length*bend*.65,y*.77+x/length*bend*.65+42,68+lane*12);
    curve.v3.set(x,y,0);
    const t=clamp01((ms-190)/630);
    plane.current.visible=ms<820;
    trail.current.visible=t>0 && t<1;
    land.current.visible=ms>=820;
    u.uFold.value=clamp01(ms/190); u.uTime.value=ms/1000;
    if (plane.current.visible) {
      curve.getPoint(t,plane.current.position);
      plane.current.position.z+=Math.sin(u.uFold.value*Math.PI)*15;
      curve.getTangent(t,dir);
      curve.getTangent(Math.min(1,t+.075),ahead);
      const turn=dir.x*ahead.y-dir.y*ahead.x;
      const bank=Math.max(-.85,Math.min(.85,turn*5+side*.19));
      rotation.set(Math.asin(dir.z)*u.uFold.value,bank*u.uFold.value,
        Math.atan2(-dir.x,dir.y)*u.uFold.value,'ZXY');
      plane.current.quaternion.setFromEuler(rotation);
      plane.current.scale.setScalar(Math.max(20,Math.min(42,seat.width*.33))*(1-.53*t**8)*(.78+.22*u.uFold.value));
      traceRibbon(ribbon,curve,Math.max(0,t-.24),t,4.1,true);
    } else {
      land.current.position.copy(curve.v3);
      u.uLand.value=clamp01((ms-820)/200); u.uDpr.value=state.gl.getPixelRatio();
    }
  });
  return <group ref={root} visible={false} name="wanzun-flight">
    <mesh ref={trail} geometry={ribbon} frustumCulled={false} renderOrder={4}><shaderMaterial {...noDepth} transparent side={DoubleSide} vertexShader={shader.sheetVertex} fragmentShader={shader.silkFragment}/></mesh>
    <mesh ref={plane} geometry={paper} frustumCulled={false} renderOrder={5}><shaderMaterial {...noDepth} transparent uniforms={u} side={DoubleSide} vertexShader={shader.paperVertex} fragmentShader={shader.paperFragment}/></mesh>
    <group ref={land}>
      <mesh frustumCulled={false} renderOrder={4}><planeGeometry args={[154,154]}/><shaderMaterial {...noDepth} transparent uniforms={u} vertexShader={shader.sheetVertex} fragmentShader={shader.landingFragment}/></mesh>
      <points frustumCulled={false} renderOrder={5}><bufferGeometry><bufferAttribute attach="attributes-position" args={[foil,3]}/></bufferGeometry>
        <shaderMaterial {...noDepth} transparent uniforms={u} vertexShader={shader.foilVertex} fragmentShader={shader.foilFragment}/></points>
    </group>
  </group>;
}

export function PaperPlaneFlock({cues,players}:{cues:LiveCue[];players:Player[]}) {
  return <>{cues.map(c=>{
    if (c.kind!=='seal') return null;
    const to=c.source??players.find(p=>p.alive&&usesMechanic(p,'deposit-bottom'))?.id;
    return to===undefined?null:<PaperPlane key={c.id} cue={c} to={to}/>;
  })}</>;
}
