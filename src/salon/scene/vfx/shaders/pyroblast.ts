import { GLSL_NOISE_2D, GLSL_NOISE_3D, GLSL_FBM_3D } from './noise';

const palette=/* glsl */`
  vec3 flame(float heat){
    vec3 rose=vec3(.784,.086,.345), crimson=vec3(1.,.18,.267);
    vec3 gold=vec3(1.,.62,.11), solar=vec3(1.,.992,.91);
    return mix(mix(rose,crimson,smoothstep(.03,.31,heat)),mix(gold,solar,smoothstep(.62,.94,heat)),smoothstep(.28,.61,heat));
  }`;
export const orbVertex=/* glsl */`
  ${GLSL_NOISE_3D}
  ${GLSL_FBM_3D}
  uniform float uTime,uChaos;
  varying vec3 vLocal,vNormal,vEye;
  void main(){
    vLocal=normalize(position);
    vec3 flow=vec3(uTime*.31,-uTime*.73,uTime*.28)*(1.+.95*uChaos);
    float bulge=fbm3D(vLocal*2.6+flow);
    vec3 p=vLocal*(1.+(.13+.055*uChaos)*bulge);
    vec4 mv=modelViewMatrix*vec4(p,1.);
    vNormal=normalize(normalMatrix*normal); vEye=-mv.xyz;
    gl_Position=projectionMatrix*mv;
  }`;
export const orbFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  ${palette}
  uniform float uTime,uChaos;
  varying vec3 vLocal,vNormal,vEye;
  void main(){
    vec3 n=normalize(vLocal);
    float t=uTime*(.56+.72*uChaos);
    // Broad convection bands spiral toward the white-hot pole.
    vec3 view=normalize(vEye), right=normalize(cross(vec3(0.,1.,0.),view));
    vec3 front=normalize(vNormal);
    vec2 disk=vec2(dot(front,right),dot(front,cross(view,right)));
    vec2 p=disk-vec2(-.12,.16);
    float r=length(p), angle=atan(p.y,p.x);
    float warp=noise2D(n.xy*2.4+vec2(n.z+.25*sin(t),.24*t));
    float wave=sin(angle*3.+r*9.-t+warp*3.);
    float fissure=1.-smoothstep(.03,.30,abs(wave));
    float swirl=.5+.5*sin(r*15.+angle*2.-t*1.3+2.*warp);
    float light=max(0.,dot(n,normalize(vec3(-.43,.52,.69))));
    float rim=pow(1.-max(0.,dot(normalize(vNormal),normalize(vEye))),3.);
    float hot=exp(-3.5*r*r);
    float cells=noise2D(n.xy*7.+vec2(2.7*warp,t*.32));
    float heat=.075+.29*light+.42*hot+.14*swirl+.19*fissure+.085*cells+.18*rim;
    vec3 color=flame(heat)*(.80+.20*light);
    color+=vec3(.16,.20,.15)*hot*hot;
    gl_FragColor=vec4(color,1.);
  }`;
export const shellFragment=/* glsl */`
  ${GLSL_NOISE_3D}
  ${palette}
  varying vec3 vLocal,vNormal,vEye;
  uniform float uProgress;
  void main(){
    float rim=pow(1.-max(0.,dot(normalize(vNormal),normalize(vEye))),1.4);
    float turbulence=.55+.45*noise3D(vLocal*8.-uProgress*2.);
    gl_FragColor=vec4(flame(.28+.62*turbulence),(.11+.86*rim)*turbulence*(1.-uProgress));
  }`;
export const spriteVertex=/* glsl */`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
export const coronaFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  ${palette}
  varying vec2 vUv;
  uniform float uTime,uChaos;
  void main(){
    vec2 p=vUv*2.-1.; float r=length(p); vec2 dir=p/max(.001,r);
    float t=uTime*(1.+uChaos);
    float a=atan(dir.y,dir.x);
    float swirl=a+1.18*(r-.48);
    float plume=pow(.5+.5*sin(swirl*8.-t*2.+2.7*noise2D(dir*3.+t*.23)),3.);
    float flicker=noise2D(dir*9.+vec2(t*.61,-t*.72));
    float edge=.53+.23*plume+.105*flicker;
    float heat=1.-smoothstep(.41,edge,r);
    float wisps=exp(-abs(r-edge+.035)*38.)*(.18+.82*plume);
    float halo=exp(-5.4*max(0.,r-.44))*(1.-smoothstep(.65,1.,r));
    gl_FragColor=vec4(flame(.19+.63*heat+.11*plume),min(.98,heat*.83+wisps*.48+halo*.27));
  }`;
export const arcFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  ${palette}
  varying vec2 vUv; uniform float uTime,uComet;
  void main(){
    float s=vUv.x, lateral=vUv.y*2.-1.;
    float noise=noise2D(vec2(s*25.-uTime*7.,lateral*2.6));
    float wave=sin(s*41.-uTime*8.);
    float y=abs(lateral-.18*wave-(noise-.5)*.50);
    float hot=exp(-8.*y);
    float body=1.-smoothstep(.04,.39+.44*noise,y);
    float twist=abs(lateral-.56*sin(s*29.-uTime*5.+noise*.8));
    float filament=exp(-19.*twist);
    float flow=.5+.5*cos(s*54.-uTime*10.);
    vec3 color=flame(.18+.36*body+.42*hot+.28*filament+.17*flow*body);
    gl_FragColor=vec4(color,min(.99,.81*body+.76*filament+.24*hot)*mix(1.,s,uComet));
  }`;
export const runeFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  varying vec2 vUv; uniform float uTime,uChaos,uLocked;
  void main(){
    vec2 p=vUv*2.-1.; float r=length(p), a=atan(p.y,p.x);
    if(uChaos>.5){
      vec2 d=p/max(.001,r);
      float kink=noise2D(d*13.+floor(uTime*13.)*.27)-.5;
      float dist=abs(r-(.71+.17*kink+.045*sin(a*11.+uTime*9.)));
      float wire=exp(-95.*dist), glow=exp(-21.*dist);
      float split=.5+.5*sin(a*3.+uTime*4.);
      gl_FragColor=vec4(mix(vec3(.79,.39,1.),vec3(1.,.92,.46),split),wire+.62*glow);
    }else{
      float lock=clamp(uLocked,0.,1.);
      a+=uTime*(.52+.88*lock);
      float spokes=abs(sin(2.*a)), ticks=abs(sin(12.*a));
      float track=exp(-abs(r-.675)*102.)+exp(-abs(r-.77)*145.)*smoothstep(.25,.62,abs(sin(4.*a)));
      float marks=(1.-smoothstep(.08,.26,ticks))*smoothstep(.58,.62,r)*(1.-smoothstep(.69,.72,r));
      float spear=(1.-smoothstep(.018,.16,spokes+abs(r-.74)*.53))*smoothstep(.38,.60,r)*(1.-smoothstep(.89,.97,r));
      float glow=exp(-abs(r-.68)*15.)*(.20+.24*lock);
      vec3 baseCol=mix(vec3(1.,.36,.12),vec3(1.,.93,.62),min(1.,track+spear+.22*lock));
      float alpha=clamp(track+marks+spear+glow,0.,1.)*(.66+.34*lock);
      gl_FragColor=vec4(baseCol*(.92+.24*lock),alpha);
    }
  }`;
export const crosshairFragment=/* glsl */`
  varying vec2 vUv; uniform float uTime,uLocked;
  void main(){
    vec2 p=vUv*2.-1.; float r=length(p), a=atan(p.y,p.x);
    float lock=clamp(uLocked,0.,1.);
    // Crisp pulsing reticle: segmented outer arc, four fiery inward crosshair spikes, glowing aim dot.
    float ra=a-uTime*(.95+1.1*lock);
    float seg=smoothstep(.15,.42,abs(sin(2.*ra)));
    float outerRing=exp(-abs(r-.74)*72.)*(.52+.48*seg);
    float innerRing=exp(-abs(r-.30)*92.)*(.45+.55*lock);
    // Cardinal crosshair blades pointing cleanly toward the center gap.
    float ax=abs(p.x), ay=abs(p.y);
    float horiz=exp(-ay*48.)*smoothstep(.17,.22,ax)*(1.-smoothstep(.76,.92,ax));
    float vert=exp(-ax*48.)*smoothstep(.17,.22,ay)*(1.-smoothstep(.76,.92,ay));
    float blades=(horiz+vert)*(.88+.28*lock);
    // Diagonal diamond notches that tighten on lock-on.
    float diag=exp(-abs(abs(p.x)-abs(p.y))*55.)*smoothstep(.44,.50,r)*(1.-smoothstep(.64,.72,r));
    float dotCore=exp(-r*r*155.)*(.72+.35*lock);
    float halo=exp(-abs(r-.52)*11.)*(.16+.24*lock);
    vec3 col=mix(vec3(1.,.44,.12),vec3(1.,.97,.74),clamp(blades+dotCore+.35*lock,0.,1.));
    float alpha=clamp(outerRing+innerRing+blades+diag*.75+dotCore+halo,0.,1.);
    gl_FragColor=vec4(col*(.98+.22*lock),alpha);
  }`;
export const burstFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  ${palette}
  varying vec2 vUv; uniform float uProgress;
  void main(){
    vec2 p=vUv*2.-1.; float r=length(p), t=uProgress;
    vec2 d=p/max(r,.001);
    float noise=noise2D(d*7.+t*3.);
    float radius=.13+.79*sqrt(t);
    float shell=exp(-abs(r-radius*(.88+.15*noise))*27.);
    float flash=exp(-r*(5.+t*14.))*(1.-smoothstep(.28,.9,t));
    float rays=pow(noise2D(d*18.+t*2.),3.)*exp(-3.*r);
    float power=(.9*shell+1.6*flash+rays)*(1.-t);
    gl_FragColor=vec4(flame(clamp(.28+.48*shell+1.35*flash,0.,1.)),min(1.,power));
  }`;
export const ashFragment=/* glsl */`
  ${GLSL_NOISE_2D}
  varying vec2 vUv; uniform float uProgress;
  void main(){
    vec2 p=vUv*2.-1.; p.y-=uProgress*.43;
    float n=noise2D(p*5.+vec2(0.,-uProgress*1.7));
    float smoke=(1.-smoothstep(.04,.64,length(p)+.37*(n-.5)))*sin(3.14159*uProgress);
    gl_FragColor=vec4(.59,.66,.66,smoke*.62);
  }`;

// Seed coordinates are deterministic: phase, radial variation and lifetime.
export const emberVertex=/* glsl */`
  uniform float uTime,uProgress,uMode,uDpr,uRadius;
  uniform vec3 uP0,uP1,uP2,uP3;
  varying float vFade,vHeat;
  vec3 path(float t){
    float s=1.-t;return s*s*s*uP0+3.*s*s*t*uP1+3.*s*t*t*uP2+t*t*t*uP3;
  }
  void main(){
    float a=position.x*6.283185, b=position.y, c=position.z, t=uProgress;
    float size=3.+4.*c; vec3 p; vFade=1.;vHeat=.35+.6*b;
    if(uMode<.5){ // orbital counters
      a+=uTime*1.7;
      p=vec3(cos(a)*1.48,sin(a)*.66,sin(a)*.77)*uRadius;
      p.xy=mat2(.94,.34,-.34,.94)*p.xy; size=14.+4.*(.5+.5*sin(a)); vHeat=.61;
    }else if(uMode<1.5){ // inward spiral
      float f=fract(b-uTime*.62);
      a+=uTime*1.4+3.*f;
      p=vec3(cos(a),sin(a),.3*sin(a*2.))*(.86+1.13*f)*uRadius;
      size=2.3+2.8*c;vFade=sin(3.14159*f);
    }else if(uMode<2.5){ // released sparks along the projectile's own curved wake
      float age=position.x*.38;
      p=path(max(0.,t-age))+vec3(cos(a*7.)*b,sin(a*7.)*c,0.)*age*105.;
      vFade=smoothstep(0.,.07,t-age)*(1.-.68*position.x);
    }else{ // expanding impact or drifting cinders
      float dist=(18.+78.*b)*sqrt(t);
      p=vec3(cos(a)*dist,sin(a)*dist-t*t*16.,sin(a*3.)*dist*.32);
      size*=1.-.55*t;vFade=1.-t;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    gl_PointSize=max(1.,size*uDpr);
  }`;
export const emberFragment=/* glsl */`
  ${palette}
  varying float vFade,vHeat;
  void main(){
    float r=length(gl_PointCoord*2.-1.);
    gl_FragColor=vec4(flame(min(1.,vHeat+.42*(1.-r))),vFade*(1.-smoothstep(.12,1.,r)));
  }`;
