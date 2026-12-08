import { GLSL_NOISE_2D } from './noise';

export const ringVertex = /* glsl */ `
  varying vec2 vPoint;
  void main() {
    vPoint = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ringFragment = /* glsl */ `
  ${GLSL_NOISE_2D}
  uniform float uTime, uHeavy, uArmor, uSeed;
  uniform vec3 uHot, uEdge;
  varying vec2 vPoint;
  void main() {
    float t = clamp(uTime / mix(.30,.43,uHeavy), 0., 1.);
    float r = length(vPoint);
    vec2 dir = vPoint / max(.001,r);
    float grain = noise2D(dir * 11.0 + uSeed + t * 2.0);
    float facet = cos(6.0 * atan(dir.y,dir.x + .00001));
    float radius = .14 + .72 * (1.0 - pow(1.0-t,2.5));
    float d = r - radius + (grain-.5)*(.013+t*.12) + uArmor*facet*.02;
    float core = exp(-abs(d) * 108.);
    float rim = exp(-abs(d+.025)*30.);
    float echo = exp(-abs(d + .13 + .045*grain)*87.) * uHeavy;
    float etch = exp(-abs(d+.062)*117.) * uArmor * smoothstep(-.6,.5,facet);
    float torn = smoothstep(t*.69-.22,t*.69+.16,grain);
    float alpha = (core + .38*rim + .8*echo + etch) * torn * (1.0-t);
    float flash = exp(-r*r*26.) * max(0.,1.-uTime*13.);
    gl_FragColor = vec4(mix(uEdge,uHot,clamp(core+etch+flash,0.,1.)),clamp(alpha+flash*.58,0.,1.));
  }
`;

// Each instance is one tapered strip. All ballistics and stretching run on the GPU.
export const sparkVertex = /* glsl */ `
  attribute vec4 sparkSeed;
  uniform vec2 uDir;
  uniform float uTime, uHeavy;
  varying vec2 vUv;
  varying float vLife, vHeat;
  void main() {
    float t = max(0.,uTime);
    float angle = (sparkSeed.x-.5)*mix(2.35,5.8,step(.73,sparkSeed.w));
    vec2 axis = vec2(uDir.x*cos(angle)-uDir.y*sin(angle),uDir.x*sin(angle)+uDir.y*cos(angle));
    float speed = mix(170.,365.,sparkSeed.y)*mix(1.,1.45,uHeavy);
    float drag = exp(-3.9*t);
    vec2 travel = axis*(speed*(1.-drag)/3.9 + 3.);
    travel.y -= 96.*t*t;
    vec2 velocity = axis*(speed*drag) - vec2(0.,192.*t);
    vec2 tangent = normalize(velocity+vec2(.001));
    vec2 across = vec2(-tangent.y,tangent.x);
    vLife = clamp(1.-t/mix(.22,.57,sparkSeed.z),0.,1.);
    float lengthPx = (4.+.042*length(velocity))*vLife;
    float widthPx = mix(1.4,3.6,sparkSeed.z)*(.45+.55*vLife);
    vec2 p = travel + tangent*position.x*lengthPx + across*position.y*widthPx;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,.02,1.);
    vUv = uv;
    vHeat = sparkSeed.y;
  }
`;

export const sparkFragment = /* glsl */ `
  uniform vec3 uHot, uEdge;
  varying vec2 vUv;
  varying float vLife, vHeat;
  void main() {
    float taper = max(.02,1.-abs(vUv.x*2.-1.));
    float coverage = 1.-smoothstep(.18,1.,abs(vUv.y*2.-1.)/sqrt(taper));
    gl_FragColor = vec4(mix(uEdge,uHot,clamp(vUv.x*.8+vHeat*.4,0.,1.)),coverage*vLife);
  }
`;
