import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import { INK_MS } from '../ui/boardTiming';

// Reflections of the two table lamps travel across the oil as each bubble stretches.
const vertex = `
  varying vec3 vNormalView;
  void main() {
    vec4 pos = vec4(position, 1.);
    vec3 n = normal;
    #ifdef PUDDLE
      float a = atan(position.z,position.x);
      pos.xz *= 1. + .082*sin(3.*a+.7) + .054*cos(5.*a-.2);
    #endif
    #ifdef USE_INSTANCING
      mat3 m = mat3(instanceMatrix);
      n /= vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
      n = m * n;
      pos = instanceMatrix * pos;
    #endif
    vNormalView = normalize(normalMatrix * n);
    gl_Position = projectionMatrix * modelViewMatrix * pos;
  }`;
const fragment = `
  varying vec3 vNormalView;
  void main() {
    vec3 n = normalize(vNormalView);
    float rim = pow(1. - max(0.,n.z), 2.7);
    float lamp = dot(n,normalize(vec3(-.47,.65,.62)));
    float fill = max(0., dot(n,normalize(vec3(.7,.38,-.2))));
    vec3 c = vec3(.018,.023,.026) + vec3(.12,.20,.21)*rim
      + vec3(.065,.105,.11)*pow(fill,5.)
      + vec3(.30,.34,.32)*smoothstep(.86,.98,lamp)
      + vec3(.67,.62,.46)*smoothstep(.975,.995,lamp);
    gl_FragColor = vec4(c,1.);
  }`;

export function InkBoil({ started }: { started: number }) {
  const bubbles = useRef<THREE.InstancedMesh>(null);
  const pool = useRef<THREE.Mesh>(null);
  const ripples = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const drops = useMemo(() => Array.from({length:22}, (_, i) => {
    const angle = i * 2.39996, radius = .44 * Math.sqrt((i + 1) / 22);
    return {x:Math.cos(angle)*radius, z:Math.sin(angle)*radius*1.35, size:.074+(i*7%13)*.012,
      offset:(i*37%149)/240, life:.28+(i*31%107)/360, height:.26+(i*17%13)*.033};
  }), []);
  useFrame((state) => {
    if (!bubbles.current || !pool.current || !ripples.current || !root.current) return;
    const t = Math.min(1, Math.max(0, (performance.now()-started)/INK_MS));
    root.current.visible = t < 1;
    if (t >= 1) return;
    state.invalidate();
    const envelope = Math.min(1,t/.13,(1-t)/.19);
    pool.current.scale.set(.55*envelope,.048*envelope,.77*envelope);
    drops.forEach((d,i) => {
      const u = (t-d.offset)/d.life;
      const size = u < 0 || u > 1 ? .00001 : d.size * Math.pow(Math.sin(Math.PI*u),.53) * envelope;
      dummy.position.set(d.x+Math.sin(5*u+i)*size*.18, .026+Math.max(0,u)*d.height, d.z);
      dummy.scale.set(size,size*(.76+.45*Math.max(0,u)),size);
      dummy.updateMatrix(); bubbles.current!.setMatrixAt(i,dummy.matrix);
    });
    bubbles.current.instanceMatrix.needsUpdate = true;
    ripples.current.children.forEach((ring,i) => {
      const life = (t*2+i*.24)%1;
      const size = (.07+life*.29)*envelope;
      ring.scale.set(size,size,1);
      ((ring as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1-life)*.46*envelope;
    });
  });
  return <group ref={root}>
    <mesh ref={pool} scale={0}><sphereGeometry args={[1,40,12]}/><shaderMaterial defines={{PUDDLE:1}} vertexShader={vertex} fragmentShader={fragment}/></mesh>
    <group ref={ripples}>{drops.slice(8,12).map((d,i)=><mesh key={i} position={[d.x,.047,d.z]} rotation-x={-Math.PI/2} scale={0}>
      <ringGeometry args={[.965,1,32]}/><meshBasicMaterial color="#85948b" transparent opacity={0} depthWrite={false}/>
    </mesh>)}</group>
    <instancedMesh ref={bubbles} args={[undefined,undefined,drops.length]} frustumCulled={false}>
      <sphereGeometry args={[1,18,12]}/><shaderMaterial vertexShader={vertex} fragmentShader={fragment}/>
    </instancedMesh>
  </group>;
}
