import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { sampleCameraShake, stageFrameTime, subscribeCameraShake } from './cameraShake';

function subscribeVisibility(sync: () => void) {
  document.addEventListener('visibilitychange', sync);
  return () => document.removeEventListener('visibilitychange', sync);
}
const frameMode = () => document.hidden ? 'never' as const : 'demand' as const;

/** Set the mode at the Canvas boundary so subsequent React commits also respect it. */
export function useVisibleDemandLoop() {
  return useSyncExternalStore(subscribeVisibility, frameMode);
}

/** Slow ambient effects share the renderer with full-rate, event-driven bursts. */
export function useAmbientFrames(active: boolean, fps: number) {
  const wake = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    if (!active) return;
    let timer = 0;
    const sync = () => {
      window.clearInterval(timer);
      if (!document.hidden) {
        wake();
        timer = window.setInterval(wake, 1000 / fps);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active, fps, wake]);
}

/** Translate the perspective image in pixels. This works at every depth on both camera rigs. */
export function useCameraShakeRig(reduced: boolean) {
  const wake = useThree(state => state.invalidate);
  const gl = useThree(state => state.gl);
  // Fiber defers context disposal. Release a detached canvas before rapid
  // motion toggles or match restarts can allocate its replacement.
  useLayoutEffect(() => () => {
    queueMicrotask(() => {
      if (!gl.domElement.isConnected && !gl.getContext().isContextLost()) gl.forceContextLoss();
    });
  }, [gl]);
  const moving = useRef(false);
  useLayoutEffect(() => {
    if (reduced) { wake(); return; }
    return subscribeCameraShake(() => { moving.current = true; wake(); });
  }, [reduced, wake]);
  useFrame(({ camera, size, invalidate }) => {
    if (!moving.current || document.hidden) return;
    const shake = sampleCameraShake(stageFrameTime());
    const active = !reduced && shake.active;
    // Both stage cameras have centered, symmetric frusta when at rest.
    camera.projectionMatrix.elements[8] = active ? -2 * shake.x / size.width : 0;
    camera.projectionMatrix.elements[9] = active ? 2 * shake.y / size.height : 0;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    moving.current = active;
    if (active) invalidate();
  }, -1);
}
