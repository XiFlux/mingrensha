import { GLSL_FBM_3D, GLSL_NOISE_3D } from './noise';

// The shell and the motes use the same cross section. Preserve its projected
// width as the round section moves in front of/behind the z=0 anchor plane.
const frustum = /* glsl */ `
  uniform vec2 uLamp, uFoot, uRadii;
  vec4 beamPosition(float t, vec2 section) {
    float radius = mix(uRadii.x, uRadii.y, t);
    float z = section.y * radius * .32;
    vec2 xy = mix(uLamp, uFoot, t) + vec2(section.x * radius, 0.);
    xy *= 1. - z / cameraPosition.z;
    return projectionMatrix * modelViewMatrix * vec4(xy, z, 1.);
  }
`;

export const beamVertex = /* glsl */ `
  ${frustum}
  varying vec4 vBeam;
  void main() {
    float t = .5 - position.y;
    float radius = mix(uRadii.x, uRadii.y, t);
    gl_Position = beamPosition(t, position.xz);
    // Interpolate actual lateral distance across the taper, then normalize in the fragment.
    vBeam = vec4(position.x * radius, t, radius, 1.) * gl_Position.w;
  }
`;

export const beamFragment = /* glsl */ `
  ${GLSL_NOISE_3D}
  ${GLSL_FBM_3D}
  varying vec4 vBeam;
  uniform float uTime, uPortrait, uCardSpan, uSoftEntry, uPeak, uIgnition;
  void main() {
    // Integrate the column once, even when the two-sided shell overlaps itself.
    if (!gl_FrontFacing) discard;
    float lane = vBeam.x / vBeam.z, t = vBeam.y / vBeam.w;
    float density = exp(-2.6 * lane*lane) * (1. - smoothstep(.72, 1., abs(lane)));
    float throat = (1. - uSoftEntry) * exp(-24.*t);
    float entry = smoothstep(0., mix(.012, .28, uSoftEntry), t);
    float faceY = (t - uPortrait) / uCardSpan;
    float face = exp(-3.8*lane*lane - 6.5*faceY*faceY);
    float spill = 1. - smoothstep(uPortrait, 1., t);
    float shafts = .94 + .10 * fbm3D(vec3(lane*8., t*.9, uTime*.09));
    float column = density * shafts * (.76 + .32*throat);
    float alpha = uPeak * entry * spill * (column + .28*face) * (1. + .09*uIgnition);
    vec3 bronze = vec3(.80,.37,.10), amber = vec3(1.,.68,.28), honey = vec3(1.,.84,.50);
    vec3 tint = mix(mix(bronze, amber, density), honey, .67*face + .30*throat);
    gl_FragColor = vec4(tint * alpha, alpha);
  }
`;

export const dustVertex = /* glsl */ `
  ${frustum}
  uniform float uTime, uPeak, uDpr;
  varying float vAlpha;
  void main() {
    float seed = position.z;
    float t = fract(position.y - uTime*(.012 + .012*seed));
    float lane = position.x + .075*sin(t*6. + seed*31.);
    vec2 section = vec2(lane, .35*sin(seed*46. + t*3.));
    float fade = smoothstep(.045,.18,t) * (1. - smoothstep(.76,.98,t));
    vAlpha = uPeak * (.49 + .91*seed) * fade * (1. - smoothstep(.42,.88,length(section)));
    gl_Position = beamPosition(t, section);
    gl_PointSize = (1.9 + 2.8*seed) * uDpr;
  }
`;

export const dustFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec2 p = 2.*gl_PointCoord - 1.;
    float r2 = dot(p,p);
    float alpha = vAlpha * exp(-2.8*r2) * (1. - smoothstep(.5,1.,r2));
    gl_FragColor = vec4(vec3(1.,.82,.47)*alpha, alpha);
  }
`;
