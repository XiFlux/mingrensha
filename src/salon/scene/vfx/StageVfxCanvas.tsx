import { Canvas, useThree } from '@react-three/fiber';
import { useLayoutEffect, type ReactNode } from 'react';
import { SceneBoundary } from '../SceneBoundary';
import { mountDomAnchors } from './domAnchors';
import { StageSpotlight, type StageSpotlightProps } from './StageSpotlight';
import { useCameraShakeRig, useVisibleDemandLoop } from './stageFrames';
import './vfx.css';

function StageRig({onReady}:{onReady?:(ready:boolean)=>void}) {
  useCameraShakeRig(false);
  useLayoutEffect(mountDomAnchors, []);
  const canvas=useThree(s=>s.gl.domElement);
  useLayoutEffect(()=>{
    const lost=()=>onReady?.(false), ready=()=>onReady?.(true);
    ready();
    canvas.addEventListener('webglcontextlost',lost);
    canvas.addEventListener('webglcontextrestored',ready);
    return ()=>{
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',ready);
      lost();
    };
  },[canvas,onReady]);
  return null;
}

export function StageVfxCanvas({ children, onReady, ...props }: StageSpotlightProps & { children?: ReactNode; onReady?:(ready:boolean)=>void }) {
  const frameloop = useVisibleDemandLoop();
  if (props.reduced) return null;
  return <SceneBoundary fallback={null}>
    <Canvas className="stage-vfx-canvas" aria-hidden="true" frameloop={frameloop} dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      camera={{ fov: 35, position: [0, 0, 16], near: .1, far: 100 }}>
      <StageRig onReady={onReady}/>
      <StageSpotlight {...props} />
      {children}
    </Canvas>
  </SceneBoundary>;
}
