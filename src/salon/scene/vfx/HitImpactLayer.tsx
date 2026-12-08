import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Color, Group, PerspectiveCamera, Vector2 } from 'three';
import type { HitImpact } from '../../ui/useHitImpacts';
import { getSeatLayoutRect, pxToWorldScale, screenToWorld } from './domAnchors';
import { ringVertex, ringFragment, sparkVertex, sparkFragment } from './shaders/hitImpact';

function Burst({hit}: {hit:HitImpact}) {
  const group = useRef<Group>(null);
  const heavy = hit.tier === 'heavy' || hit.tier === 'lethal';
  const armor = hit.tier === 'armor';
  const count = heavy ? 40 : armor ? 26 : 16;
  const seeds = useMemo(() => {
    let seed = Math.imul(hit.key+1,16807);
    return Float32Array.from({length:count*4}, () => {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      return seed / 4294967296;
    });
  }, [count,hit.key]);
  const uniforms = useMemo(() => ({
    uTime:{value:0}, uDir:{value:new Vector2(hit.dx,-hit.dy)}, uSeed:{value:hit.key % 233},
    uHeavy:{value:Number(heavy)}, uArmor:{value:Number(armor)},
    uHot:{value:new Color(armor ? '#efffff' : '#fff1ad')},
    uEdge:{value:new Color(armor ? '#c89152' : heavy ? '#ff601e' : '#fa4a49')},
  }), [hit,armor,heavy]);

  useFrame(({camera,size,invalidate}) => {
    if (!group.current) return;
    const time = Math.max(0,(performance.now()-hit.started)/1000);
    const seat = getSeatLayoutRect(hit.targetPid);
    group.current.visible = !!seat && time < .59 && !document.hidden;
    if (!group.current.visible || !seat) return;
    const eye = camera as PerspectiveCamera;
    // Unproject the cached rest position through the current off-axis shake rig.
    const x = seat.x + seat.width/2 - eye.projectionMatrix.elements[8]*size.width/2;
    const y = seat.y + seat.height/2 + eye.projectionMatrix.elements[9]*size.height/2;
    screenToWorld(x,y,0,eye,size,group.current.position);
    group.current.scale.setScalar(pxToWorldScale(0,eye,size)*Math.min(1.3,Math.max(.64,seat.width/105)));
    uniforms.uTime.value = time;
    invalidate();
  });
  const diameter = heavy ? 166 : armor ? 141 : 116;
  return <group ref={group} name={`hit-${hit.tier}`} visible={false}>
    <mesh renderOrder={2} frustumCulled={false}>
      <planeGeometry args={[diameter,diameter]}/>
      <shaderMaterial uniforms={uniforms} vertexShader={ringVertex} fragmentShader={ringFragment}
        transparent blending={AdditiveBlending} depthTest={false} depthWrite={false} toneMapped={false}/>
    </mesh>
    <instancedMesh args={[undefined,undefined,count]} renderOrder={3} frustumCulled={false}>
      <planeGeometry><instancedBufferAttribute attach="attributes-sparkSeed" args={[seeds,4]}/></planeGeometry>
      <shaderMaterial uniforms={uniforms} vertexShader={sparkVertex} fragmentShader={sparkFragment}
        transparent blending={AdditiveBlending} depthTest={false} depthWrite={false} toneMapped={false}/>
    </instancedMesh>
  </group>;
}

export function HitImpactLayer({hits}: {hits:HitImpact[]}) {
  return <>{hits.map(hit => <Burst key={hit.key} hit={hit}/>)}</>;
}
