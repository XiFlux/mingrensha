import { GLSL_NOISE_2D } from './noise';

export const paperVertex=/* glsl */`
  attribute vec3 aFlatPos, aPlanePos;
  attribute float aCrease;
  uniform float uFold,uTime;
  varying vec3 vN;
  varying vec2 vPaper;
  varying float vCrease;
  void main(){
    float f=smoothstep(0.,1.,uFold);
    vec3 pos=mix(aFlatPos,aPlanePos,f);
    // The wing sweeps through a higher fold angle before settling along the ridge.
    pos.z+=abs(pos.x)*(.38*sin(f*3.14159)+.027*f*sin(uTime*25.));
    vN=normalize(normalMatrix*mix(vec3(0.,0.,1.),normal,f));
    vPaper=aFlatPos.xy; vCrease=aCrease*f;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
  }`;
export const paperFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  varying vec3 vN; varying vec2 vPaper; varying float vCrease;
  void main(){
    vec3 n=normalize(gl_FrontFacing?vN:-vN);
    float fibers=noise2D(vPaper*vec2(90.,14.))*.075+noise2D(vPaper*vec2(35.,180.))*.045;
    float lambert=clamp(dot(n,normalize(vec3(-.62,.71,.55))),0.,1.);
    float crease=smoothstep(.60,1.,vCrease);
    vec3 paper=mix(vec3(.69,.53,.34),vec3(1.,.965,.85),.38+.62*lambert);
    paper*=.95+fibers-.32*crease;
    paper+=vec3(.28,.16,.045)*pow(1.-abs(n.z),2.);
    gl_FragColor=vec4(paper,1.);
  }`;
export const sheetVertex=/* glsl */`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
export const silkFragment=/* glsl */`
  varying vec2 vUv;
  void main(){
    float crossSection=1.-abs(vUv.y*2.-1.);
    gl_FragColor=vec4(mix(vec3(.76,.54,.25),vec3(1.,.95,.78),crossSection),
      vUv.x*(.21+.72*pow(crossSection,2.)));
  }`;
export const landingFragment=/* glsl */`
  varying vec2 vUv; uniform float uLand;
  void main(){
    vec2 p=vUv*2.-1.; float r=length(p);
    float ripple=exp(-abs(r-(.16+.79*uLand))*51.);
    float inner=exp(-abs(r-(.08+.63*uLand))*42.);
    float glow=exp(-5.*r)*max(0.,1.-uLand);
    gl_FragColor=vec4(1.,.84,.51,(ripple+.45*inner+.63*glow)*(1.-uLand));
  }`;
export const foilVertex=/* glsl */`
  uniform float uLand,uDpr; varying float vAngle;
  void main(){
    float a=6.28318*position.x;
    float d=(20.+position.y*43.)*sqrt(uLand);
    vec3 p=vec3(cos(a)*d,sin(a)*d+uLand*12.,position.z*d*.3);
    vAngle=a+uLand*(1.+position.z)*3.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    gl_PointSize=(3.+3.*position.y)*uDpr;
  }`;
export const foilFragment=/* glsl */`
  uniform float uLand; varying float vAngle;
  void main(){
    vec2 p=gl_PointCoord-.5;
    p=mat2(cos(vAngle),sin(vAngle),-sin(vAngle),cos(vAngle))*p;
    float cut=1.-smoothstep(.30,.49,abs(p.x)*1.85+abs(p.y));
    gl_FragColor=vec4(1.,.77+.21*abs(sin(vAngle)),.50,cut*(1.-uLand));
  }`;
