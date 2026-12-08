import { BufferAttribute, BufferGeometry, CubicBezierCurve3, DynamicDrawUsage, Group, PerspectiveCamera, Vector3 } from 'three';
import { getSeatLayoutRect, pxToWorldScale, screenToWorld } from './domAnchors';
import type { RootState } from '@react-three/fiber';

export const clamp01 = (v:number) => Math.max(0,Math.min(1,v));

// Child positions are CSS pixels, Y up, with real perspective for lifted paths.
// Remove the rig's lens offset when unprojecting the unshaken layout origin.
export function anchorSkill(root:Group,pid:number,{camera,size}:RootState) {
  const rect = getSeatLayoutRect(pid);
  if (!rect) return null;
  const eye = camera as PerspectiveCamera;
  const x = rect.x+rect.width/2 - eye.projectionMatrix.elements[8]*size.width/2;
  const y = rect.y+rect.height/2 + eye.projectionMatrix.elements[9]*size.height/2;
  screenToWorld(x,y,0,eye,size,root.position);
  root.scale.setScalar(pxToWorldScale(0,eye,size));
  return rect;
}

export function makeRibbon(segments=40) {
  const geometry = new BufferGeometry();
  const positions = new Float32Array((segments+1)*6);
  const uv = [], indices = [];
  for (let i=0;i<=segments;i++) {
    uv.push(i/segments,0,i/segments,1);
    const j=i*2;
    if (i<segments) indices.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('uv',new BufferAttribute(new Float32Array(uv),2));
  geometry.setAttribute('position',new BufferAttribute(positions,3).setUsage(DynamicDrawUsage));
  return geometry;
}

const point=new Vector3();
export function traceRibbon(geometry:BufferGeometry,curve:CubicBezierCurve3,start:number,end:number,width:number,taper:boolean) {
  const pos=geometry.getAttribute('position') as BufferAttribute;
  const steps=pos.count/2-1;
  for (let i=0;i<=steps;i++) {
    const u=i/steps, t=start+(end-start)*u;
    curve.getPoint(t,point);
    const s=1-t;
    const dx=s*s*(curve.v1.x-curve.v0.x)+2*s*t*(curve.v2.x-curve.v1.x)+t*t*(curve.v3.x-curve.v2.x);
    const dy=s*s*(curve.v1.y-curve.v0.y)+2*s*t*(curve.v2.y-curve.v1.y)+t*t*(curve.v3.y-curve.v2.y);
    const w=width*(taper ? .045+.955*u : 1)/Math.max(.001,Math.hypot(dx,dy));
    const x=-dy*w,y=dx*w;
    pos.setXYZ(i*2,point.x-x,point.y-y,point.z);
    pos.setXYZ(i*2+1,point.x+x,point.y+y,point.z);
  }
  pos.needsUpdate=true;
}

export function particleSeeds(count:number) {
  const data=new Float32Array(count*3);
  for (let i=0;i<count;i++) {
    data[i*3]=(i+.5)/count;
    data[i*3+1]=((i+1)*.61803398875)%1;
    data[i*3+2]=((i+1)*.754877666)%1;
  }
  return data;
}
