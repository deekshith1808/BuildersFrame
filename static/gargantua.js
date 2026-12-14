/* BuildersFrame · Gargantua — physically-motivated black-hole lensing, HDR post chain and cinematic camera director.
   Loaded after three.min.js and before cosmos.js. Exposes window.Gargantua.

   ── WHAT IS PHYSICAL AND WHAT IS NOT ─────────────────────────────────────────────────────────────────────────────
   Physically motivated (real equations):
     • Null geodesics in the Schwarzschild metric, integrated per pixel in the orbital plane with the Binet equation
           d²u/dφ² + u = 1.5·u²        (u = rs/r, rs = Schwarzschild radius = 1 in shader units)
       → true shadow of radius 3√3/2·rs ≈ 2.598 rs, Einstein-ring-like star arcs, and multiple images of the disk
         (the far side of the disk is bent over the top of the hole — the "Interstellar" look).
     • Weak-field deflection α = (rs/b)(1 − cosψ) far from the hole (cheap path, blended with the exact one).
     • Thin-disk temperature profile T ∝ r^-¾ (1 − √(rin/r))^¼ with the ISCO (3 rs) as inner edge.
     • Circular-orbit speed β = √(rs / 2(r − rs)), Doppler factor 1/(γ(1 − β·n̂)) and gravitational redshift √(1 − rs/r).
   Visual approximations (NOT a GR simulation):
     • Doppler/redshift exponent is artistic (uDoppler < 1) — the true ratio is far more lopsided than looks good.
     • Photon ring = analytic glow around the critical impact parameter, not the n→∞ higher-order images.
     • Disk turbulence = procedural fBm sheared by differential rotation; disk is infinitely thin + a cheap glow halo.
     • Bloom, grain, chromatic aberration and the filmic shoulder are camera/film effects, not physics.
   The same algorithm is ported to numpy in tools/gargantua_ref.py — that is where the look was tuned and reviewed.

   ── SHADER UNIFORMS (lens pass) ──────────────────────────────────────────────────────────────────────────────────
     tScene,tDepth   HDR scene colour + depth of everything except the hole (stars, nebula, galaxy, rocks, comets…)
     uInvProj,uCamWorld,uView,uProj   camera matrices (rays are reconstructed per pixel)
     uBH (world)     black-hole centre          uRs (world units)   Schwarzschild radius
     uDiskN/X/Y      disk-plane normal and in-plane basis (world, unit)
     uRin,uRout      disk radii in rs (3.0 = ISCO, 8.6)           uSteps   geodesic steps (quality preset, ≤ MAXS)
     uDoppler        artistic exponent on the Doppler·redshift factor (0.62)      uGain  disk emissive gain
     uRing           photon-ring glow amplitude                   uSpeed disk rotation speed multiplier
     uNear,uFar      camera clip planes (depth linearisation)     uTime  seconds
   Composite uniforms: uExposure, uBloom, uGrain, uCA (chromatic aberration), uTime, uRes.

   ── CAMERA PATHS (Director) ──────────────────────────────────────────────────────────────────────────────────────
   Keys are in units of rs, RELATIVE to the hole, so the hole never has to move and the last key is identical to the
   website's own navigation pose (seamless hand-off). Interpolation is a time-keyed cubic Hermite spline with
   non-uniform Catmull-Rom tangents (C¹: velocity is continuous through every key, no mechanical stop/start; zero
   tangent only at the very first/last key = ease-in/ease-out of the whole sequence).
     A  establishing  0.0 → 6.0 s   far (≈125 rs), wide FOV, slow drift toward the hole
     B  forward dolly 6.0 → 10.4 s  FOV narrows, gentle banking, lensing grows
     C  orbital sweep 10.4 → 14.8 s lateral+forward arc, elevation rises then falls
     D  near pass     14.8 → 21.2 s closest ≈ 10 rs, hole dominates frame, never < RMIN
     E  disk flyby    21.2 → 25.0 s skims the disk plane outside its rim, roll ±7°, exposure dips
     F  hero shot     25.0 → 28.0 s pulls back to the page's own camera pose and settles
   The path is validated by tools/check_camera_path.js (min radius, min elevation off the disk plane, max speed). */
window.Gargantua = (() => {
'use strict';

/* ───────────────────────── tunables ───────────────────────── */
const RS_K = 0.615;          // world units of Schwarzschild radius per unit of hole.scale  (hole.scale 1.95 → rs ≈ 1.2)
const RMIN = 9.0;            // camera never closer than this (rs): shadow ≈ 2.6 rs, ISCO 3 rs, disk rim 8.6 rs
const DISK = { rin: 3.0, rout: 8.6 };
const PRESETS = {
  high: { steps: 104, lens: 1.00, bloom: true,  levels: 5, ca: 0.00035, maxPr: 2.0  },
  mid:  { steps: 84,  lens: 1.00, bloom: true,  levels: 5, ca: 0.00025, maxPr: 1.75 },
  low:  { steps: 60,  lens: 0.90, bloom: true,  levels: 4, ca: 0.0,     maxPr: 1.5  }
};
const ORDER = ['high', 'mid', 'low'];

/* ───────────────────────── GLSL ───────────────────────── */
const VS_QUAD = `varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;

const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}
float fbm3b(vec3 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;

const BB = `vec3 bb(float t){t=max(t,0.);
 vec3 c0=vec3(.07,.012,.004),c1=vec3(.85,.25,.05),c2=vec3(1.,.56,.2),c3=vec3(1.,.83,.56),c4=vec3(.86,.9,1.);
 vec3 c=mix(c0,c1,smoothstep(0.,.3,t));c=mix(c,c2,smoothstep(.3,.62,t));c=mix(c,c3,smoothstep(.62,1.,t));return mix(c,c4,smoothstep(1.,1.7,t));}`;

const FS_LENS = `precision highp float;
uniform sampler2D tScene,tDepth;
uniform mat4 uInvProj,uCamWorld,uView,uProj;
uniform vec3 uBH,uDiskN,uDiskX,uDiskY;
uniform float uRs,uTime,uNear,uFar,uRin,uRout,uDoppler,uGain,uRing,uSpeed;
uniform int uSteps;
varying vec2 vUv;
#define BMAX 14.
#define BIN 10.
${NOISE}${BB}
// Emission of one disk crossing. pc: hit point (rs units, hole-centred), dirp: unit photon travel direction there.
vec4 diskEmit(vec3 pc,vec3 dirp){
 float rr=length(pc);
 float ang=atan(dot(pc,uDiskY),dot(pc,uDiskX));
 float a=ang-uSpeed*.55/pow(rr,1.5)*uTime;                 // differential (Keplerian-like) rotation
 vec3 q1=vec3(cos(a)*2.6,sin(a)*2.6,rr*1.05);
 float a2=a+2.35*log(rr);                                   // crisp log shear → spiral filaments
 vec3 q2=vec3(cos(a2)*7.5,sin(a2)*7.5,rr*3.8);
 vec3 q3=vec3(cos(a*2.)*2.2,sin(a*2.)*2.2,rr*13.5);
 float dens=.08+1.7*pow(fbm3(q1),1.65)*(.32+1.18*fbm3b(q2))+.22*(n3(q3)-.5);
 dens=clamp(dens,.04,1.9);
 float x=sqrt(uRin/rr);
 float Tn=pow(uRin/rr,.75)*pow(max(1.-x,0.),.25)/.486;      // thin-disk temperature, ISCO inner edge
 float beta=sqrt(.5/max(rr-1.,1e-3));
 vec3 tdir=normalize(cross(uDiskN,pc));                     // orbital direction
 float cth=dot(tdir,-dirp);
 float dopp=sqrt(1.-beta*beta)/(1.-beta*cth);
 float g=pow(dopp*sqrt(1.-1./rr),uDoppler);                 // Doppler · gravitational redshift (artistic exponent)
 float Tobs=Tn*g;
 float L=dens*pow(max(Tobs,0.),3.45)*1.62*uGain;
 float edge=smoothstep(uRin,uRin+.16,rr)*(1.-smoothstep(uRout-2.2,uRout,rr));
 return vec4(bb(Tobs*1.32)*(L*edge),clamp(.54+.38*dens,0.,.98)*edge);
}
void main(){
 vec4 sc=texture2D(tScene,vUv);
 vec3 camPos=uCamWorld[3].xyz;
 vec4 vp=uInvProj*vec4(vUv*2.-1.,1.,1.);vp/=vp.w;
 vec3 d=normalize((uCamWorld*vec4(vp.xyz,0.)).xyz);
 // objects in front of the hole (asteroids) are not lensed and may cover it
 float dz=texture2D(tDepth,vUv).x;
 float zb=dot(uBH-camPos,-uCamWorld[2].xyz);
 if(dz<.99999){float zn=dz*2.-1.;float zv=2.*uNear*uFar/((uFar+uNear)-zn*(uFar-uNear));if(zv<zb-1.5*uRs){gl_FragColor=sc;return;}}
 vec3 r0=(camPos-uBH)/uRs;float R=length(r0);vec3 e1=r0/R;
 float cps=dot(d,e1);vec3 tang=d-cps*e1;float sps=max(length(tang),1e-5);vec3 e2=tang/sps;
 float b=R*sps;                                              // impact parameter (rs)
 vec3 w=r0-dot(r0,d)*d;vec3 q=-w/max(length(w),1e-5);
 vec3 dWeak=normalize(d+(1./max(b,1e-3))*(1.-cps)*q);         // weak-field deflection toward the hole
 vec3 dout=dWeak;vec3 col=vec3(0.);float Tr=1.;bool blackBg=false;
 if(b<BMAX){
  float u=1./R,up=-u*cps/sps,phi=0.;
  vec3 pPrev=e1*R;float hPrev=dot(pPrev,uDiskN);
  vec3 ccol=vec3(0.);float cT=1.;bool hor=false,done=false;vec3 dfin=d;
  for(int i=0;i<MAXS;i++){
   if(i>=uSteps)break;
   float dphi=mix(.11,.028,smoothstep(.08,.7,u));
   float a1=-u+1.5*u*u;float um=u+.5*dphi*up;float upm=up+.5*dphi*a1;float a2=-um+1.5*um*um;
   u+=dphi*upm;up+=dphi*a2;phi+=dphi;
   if(u>=1.){hor=true;break;}
   float cph=cos(phi),sph=sin(phi);
   vec3 p=(cph*e1+sph*e2)/max(u,1e-4);
   float h=dot(p,uDiskN);
   if(h*hPrev<0.){
    float f=hPrev/(hPrev-h);vec3 pc=mix(pPrev,p,f);float rr=length(pc);
    if(rr>uRin&&rr<uRout){vec4 em=diskEmit(pc,normalize(p-pPrev));ccol+=cT*em.rgb*em.a;cT*=1.-em.a*.92;}
   }
   float rr2=length(p);
   if(rr2>uRin&&rr2<uRout+1.){                                // tight subtle halo around the disk plane
    float Hh=.085+.038*rr2;float hh=h/Hh;
    ccol+=cT*.048*pow(uRin/rr2,1.7)*exp(-hh*hh)*length(p-pPrev)*bb(.55*pow(uRin/rr2,.75));
   }
   pPrev=p;hPrev=h;
   if(up<0.&&u<.02){dfin=normalize((-sph*e1+cph*e2)*u-(cph*e1+sph*e2)*up);done=true;break;}
  }
  if(!done&&!hor){float cph=cos(phi),sph=sin(phi);dfin=normalize((-sph*e1+cph*e2)*u-(cph*e1+sph*e2)*up);}
  float bw=smoothstep(BIN,BMAX,b);float wgt=1.-bw;
  dout=normalize(mix(dfin,dWeak,bw));
  col=ccol*wgt;Tr=1.-(1.-cT)*wgt;
  float bc=2.598076;float t1=(b-bc)/.028;float t2=(b-bc-.09)/.11;
  float ring=(exp(-t1*t1)+.22*exp(-t2*t2))*uRing;           // crisp knife-edge photon ring
  vec3 tv=normalize(cross(uDiskN,w/max(length(w),1e-5)));
  float asym=.72+.28*clamp(dot(tv,-d),-1.,1.);
  col+=cT*cT*ring*asym*wgt*vec3(1.,.86,.68);
  blackBg=hor&&wgt>.5;                                        // event horizon: perfectly dark
 }
 vec3 bg=vec3(0.);
 vec3 vd=(uView*vec4(dout,0.)).xyz;
 if(vd.z<-.02&&!blackBg){vec4 c=uProj*vec4(vd,0.);vec2 s=c.xy/c.w*.5+.5;s=1.-abs(1.-mod(s,2.));bg=texture2D(tScene,s).rgb;}
 gl_FragColor=vec4(col+Tr*bg,1.);
}`;

const FS_EXTRACT = `precision highp float;uniform sampler2D tSrc;uniform vec2 uTexel;uniform float uThr;varying vec2 vUv;
void main(){vec3 c=(texture2D(tSrc,vUv+uTexel*vec2(-.5,-.5)).rgb+texture2D(tSrc,vUv+uTexel*vec2(.5,-.5)).rgb+texture2D(tSrc,vUv+uTexel*vec2(-.5,.5)).rgb+texture2D(tSrc,vUv+uTexel*vec2(.5,.5)).rgb)*.25;
 float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*clamp((l-uThr)/max(l,1e-3),0.,1.),1.);}`;
const FS_DOWN = `precision highp float;uniform sampler2D tSrc;uniform vec2 uTexel;varying vec2 vUv;
void main(){vec3 c=texture2D(tSrc,vUv).rgb*4.;c+=texture2D(tSrc,vUv+uTexel*vec2(-1,-1)).rgb+texture2D(tSrc,vUv+uTexel*vec2(1,-1)).rgb+texture2D(tSrc,vUv+uTexel*vec2(-1,1)).rgb+texture2D(tSrc,vUv+uTexel*vec2(1,1)).rgb;gl_FragColor=vec4(c*.125,1.);}`;
const FS_UP = `precision highp float;uniform sampler2D tLow,tHigh;uniform vec2 uTexel;varying vec2 vUv;
void main(){vec3 s=texture2D(tLow,vUv+uTexel*vec2(-1,0)).rgb+texture2D(tLow,vUv+uTexel*vec2(1,0)).rgb+texture2D(tLow,vUv+uTexel*vec2(0,-1)).rgb+texture2D(tLow,vUv+uTexel*vec2(0,1)).rgb;
 s+=2.*(texture2D(tLow,vUv+uTexel*vec2(-.5,-.5)).rgb+texture2D(tLow,vUv+uTexel*vec2(.5,-.5)).rgb+texture2D(tLow,vUv+uTexel*vec2(-.5,.5)).rgb+texture2D(tLow,vUv+uTexel*vec2(.5,.5)).rgb);
 gl_FragColor=vec4(texture2D(tHigh,vUv).rgb+s/12.,1.);}`;
const FS_COMP = `precision highp float;uniform sampler2D tLens,tBloom;uniform float uExposure,uBloom,uGrain,uCA,uSharp,uTime;uniform vec2 uRes;varying vec2 vUv;
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 cc=vUv-.5;vec2 off=cc*uCA*(.4+dot(cc,cc)*4.);
 vec3 c=vec3(texture2D(tLens,vUv+off).r,texture2D(tLens,vUv).g,texture2D(tLens,vUv-off).b);
 vec2 px=1./max(uRes,vec2(1.));
 vec3 blur=.25*(texture2D(tLens,vUv+vec2(px.x,0.)).rgb+texture2D(tLens,vUv-vec2(px.x,0.)).rgb+texture2D(tLens,vUv+vec2(0.,px.y)).rgb+texture2D(tLens,vUv-vec2(0.,px.y)).rgb);
 c=max(vec3(0.),c+clamp(c-blur,vec3(-.18),vec3(.18))*uSharp);
 c=(c+texture2D(tBloom,vUv).rgb*uBloom)*uExposure;
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=aces(c);
 c+=(vec3(dot(c,vec3(.2126,.7152,.0722)))-c)*smoothstep(1.1,4.5,l)*.42; // hot highlights stay crisp & luminous
 float gn=hs(vUv*uRes+fract(uTime)*91.7)-.5;c+=gn*uGrain*(1.-dot(c,vec3(.2126,.7152,.0722))*.7); // ultra-fine anti-banding dither only
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;

/* ───────────────────────── post pipeline ───────────────────────── */
function createPost(renderer, qualityName) {
  const T = THREE, gl = renderer.getContext();
  if (!(typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext)) throw new Error('WebGL2 required');
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  let qi = Math.max(0, ORDER.indexOf(qualityName)), Q = PRESETS[ORDER[qi]];
  const mkRT = (w, h, depth) => { const r = new T.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: !!depth, stencilBuffer: false, generateMipmaps: false });
    if (depth) { r.depthTexture = new T.DepthTexture(Math.max(2, w | 0), Math.max(2, h | 0)); r.depthTexture.type = T.UnsignedIntType; } return r; };
  let sceneRT = mkRT(4, 4, true), lensRT = mkRT(4, 4, false), down = [], up = [];
  const quadGeo = new T.BufferGeometry(); quadGeo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new T.Mesh(quadGeo, null); quad.frustumCulled = false; const qScene = new T.Scene(); qScene.add(quad); const qCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = (fs, uniforms, defines) => new T.ShaderMaterial({ vertexShader: VS_QUAD, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false });
  const P = {
    uInvProj: { value: new T.Matrix4() }, uCamWorld: { value: new T.Matrix4() }, uView: { value: new T.Matrix4() }, uProj: { value: new T.Matrix4() },
    uBH: { value: new T.Vector3() }, uDiskN: { value: new T.Vector3(0, 1, 0) }, uDiskX: { value: new T.Vector3(1, 0, 0) }, uDiskY: { value: new T.Vector3(0, 0, 1) },
    uRs: { value: 1.2 }, uTime: { value: 0 }, uNear: { value: .1 }, uFar: { value: 900 }, uRin: { value: DISK.rin }, uRout: { value: DISK.rout },
    uDoppler: { value: .62 }, uGain: { value: 1 }, uRing: { value: .2 }, uSpeed: { value: 1 }, uSteps: { value: Q.steps }, tScene: { value: null }, tDepth: { value: null }
  };
  const mLens = mat(FS_LENS, P, { MAXS: 112 });
  const mEx = mat(FS_EXTRACT, { tSrc: { value: null }, uTexel: { value: new T.Vector2() }, uThr: { value: .9 } });
  const mDown = mat(FS_DOWN, { tSrc: { value: null }, uTexel: { value: new T.Vector2() } });
  const mUp = mat(FS_UP, { tLow: { value: null }, tHigh: { value: null }, uTexel: { value: new T.Vector2() } });
  const C = { tLens: { value: null }, tBloom: { value: null }, uExposure: { value: 1 }, uBloom: { value: .34 }, uGrain: { value: .0025 }, uCA: { value: Q.ca }, uSharp: { value: .28 }, uTime: { value: 0 }, uRes: { value: new T.Vector2(1, 1) } };
  const mComp = mat(FS_COMP, C);
  let W = 2, H = 2;
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };
  function disposeBloom() { down.concat(up).forEach(r => r.dispose()); down = []; up = []; }
  function setSize(w, h, pr) {
    W = Math.max(2, Math.floor(w * pr)); H = Math.max(2, Math.floor(h * pr));
    sceneRT.setSize(W, H); sceneRT.depthTexture.image.width = W; sceneRT.depthTexture.image.height = H;
    lensRT.setSize(Math.max(2, Math.floor(W * Q.lens)), Math.max(2, Math.floor(H * Q.lens)));
    disposeBloom(); let bw = Math.max(2, W >> 1), bh = Math.max(2, H >> 1);
    for (let i = 0; i < Q.levels; i++) { down.push(mkRT(bw, bh)); if (i < Q.levels - 1) up.push(mkRT(bw, bh)); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
    C.uRes.value.set(W, H);
  }
  /** o: { time, camera, scene, bh:Vector3, rs, diskN, exposure, bloom, ring } */
  function render(scene, camera, o) {
    P.uTime.value = o.time; C.uTime.value = o.time;
    renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
    camera.updateMatrixWorld();
    P.uInvProj.value.copy(camera.projectionMatrixInverse); P.uProj.value.copy(camera.projectionMatrix); P.uCamWorld.value.copy(camera.matrixWorld); P.uView.value.copy(camera.matrixWorldInverse);
    P.uNear.value = camera.near; P.uFar.value = camera.far; P.uBH.value.copy(o.bh); P.uRs.value = o.rs; P.uRing.value = o.ring == null ? .2 : o.ring;
    const n = P.uDiskN.value.copy(o.diskN).normalize(), ref = Math.abs(n.z) < .9 ? _z : _x;
    P.uDiskX.value.crossVectors(n, ref).normalize(); P.uDiskY.value.crossVectors(n, P.uDiskX.value);
    P.tScene.value = sceneRT.texture; P.tDepth.value = sceneRT.depthTexture; pass(mLens, lensRT);
    C.tLens.value = lensRT.texture;
    if (Q.bloom && o.bloom > .001) {
      mEx.uniforms.tSrc.value = lensRT.texture; mEx.uniforms.uTexel.value.set(1 / lensRT.width, 1 / lensRT.height); mEx.uniforms.uThr.value = 1.15 / Math.max(.3, o.exposure); pass(mEx, down[0]);
      for (let i = 1; i < down.length; i++) { mDown.uniforms.tSrc.value = down[i - 1].texture; mDown.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); pass(mDown, down[i]); }
      let low = down[down.length - 1].texture;
      for (let i = down.length - 2; i >= 0; i--) { mUp.uniforms.tLow.value = low; mUp.uniforms.tHigh.value = down[i].texture; mUp.uniforms.uTexel.value.set(1 / down[i + 1].width, 1 / down[i + 1].height); pass(mUp, up[i]); low = up[i].texture; }
      C.tBloom.value = low; C.uBloom.value = o.bloom * 0.62;
    } else { C.tBloom.value = lensRT.texture; C.uBloom.value = 0; }
    C.uExposure.value = o.exposure; pass(mComp, null);
  }
  const _x = new T.Vector3(1, 0, 0), _z = new T.Vector3(0, 0, 1);
  function setQuality(name, pr, w, h) { qi = Math.max(0, ORDER.indexOf(name)); Q = PRESETS[ORDER[qi]]; P.uSteps.value = Q.steps; C.uCA.value = Q.ca; if (w) setSize(w, h, pr); }
  function degrade(pr, w, h) { if (qi >= ORDER.length - 1) return false; setQuality(ORDER[qi + 1], pr, w, h); return true; }
  function dispose() { sceneRT.dispose(); sceneRT.depthTexture && sceneRT.depthTexture.dispose(); lensRT.dispose(); disposeBloom(); [mLens, mEx, mDown, mUp, mComp].forEach(m => m.dispose()); quadGeo.dispose(); }
  setSize(4, 4, 1);
  return { setSize, render, setQuality, degrade, dispose, hdr, uniforms: P, comp: C, get quality() { return ORDER[qi]; }, get preset() { return Q; } };
}

/* ───────────────────────── camera director (pure math, no THREE needed → testable in node) ───────────────────────── */
// A key: { t, p:[x,y,z] (rs, hole-relative), l:[x,y,z] look-at offset (rs), fov, roll (deg), exp, bloom }
const pack = k => [k.p[0], k.p[1], k.p[2], k.l[0], k.l[1], k.l[2], k.fov, k.roll, k.exp, k.bloom];
function hermite(keys, t) {
  const n = keys.length; if (t <= keys[0].t) return keys[0].v.slice(); if (t >= keys[n - 1].t) return keys[n - 1].v.slice();
  let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t, s = (t - a.t) / h, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2, out = new Array(a.v.length);
  const prev = keys[i - 1], next = keys[i + 2];
  for (let c = 0; c < a.v.length; c++) {
    const ma = prev ? (b.v[c] - prev.v[c]) / (b.t - prev.t) : 0, mb = next ? (next.v[c] - a.v[c]) / (next.t - a.t) : 0;   // zero tangent at the ends = ease in/out
    out[c] = h00 * a.v[c] + h10 * h * ma + h01 * b.v[c] + h11 * h * mb;
  }
  return out;
}
/** Intro track. endP/endL = the website's own camera pose relative to the hole in rs (final key → seamless hand-off). */
function introTrack(endP, endL, endFov) {
  const K = [
    { t: 0.0,  p: [-58, 16, 122], l: [8, 2, -6],     fov: 64, roll: 0,    exp: 1.0,  bloom: .40 },   // A establishing
    { t: 3.0,  p: [-47, 13, 101], l: [5, 1, -4],     fov: 60, roll: .6,   exp: 1.04, bloom: .42 },
    { t: 6.0,  p: [-31, 8.5, 66], l: [2, .4, -1.5],  fov: 54, roll: 1.8,  exp: 1.08, bloom: .46 },   // B forward dolly
    { t: 8.4,  p: [-20, 5.2, 43], l: [.8, .1, 0],    fov: 50, roll: 2.6,  exp: 1.08, bloom: .48 },
    { t: 10.4, p: [-4, 9.2, 33],  l: [0, 0, 0],      fov: 48, roll: .8,   exp: 1.04, bloom: .45 },   // C orbital sweep (rising)
    { t: 12.8, p: [18, 8.5, 28],  l: [0, 0, 0],      fov: 47, roll: -2.4, exp: 1.04, bloom: .45 },
    { t: 14.8, p: [27, 5.5, 14],  l: [0, 0, 0],      fov: 50, roll: -3.6, exp: 1.0,  bloom: .42 },   // D near pass
    { t: 17.0, p: [15, 6.0, -8],  l: [0, 0, 0],      fov: 56, roll: -4.6, exp: .96,  bloom: .40 },
    { t: 19.2, p: [3, 5.6, -11],  l: [0, 0, 0],      fov: 60, roll: -3.2, exp: .92,  bloom: .38 },    // closest (≈12 rs)
    { t: 21.2, p: [-8, 4.2, -9.5], l: [0, 0, 0],     fov: 58, roll: 1.5,  exp: .94,  bloom: .38 },
    { t: 23.0, p: [-13.5, 1.6, 2], l: [0, 0, 0],     fov: 56, roll: 7,    exp: .96,  bloom: .38 },    // E disk flyby (skims the plane outside the rim)
    { t: 25.0, p: [-12.5, -2.6, 8.5], l: [.4, 0, 0], fov: 54, roll: -3.5, exp: 1.0,  bloom: .38 },
    { t: 26.6, p: [endP[0] * .8 + -2, endP[1] * .5 - .4, endP[2] * .62], l: [endL[0] * .6, endL[1] * .6, endL[2] * .6], fov: 54.5, roll: -.8, exp: 1.04, bloom: .36 },  // F pull-back
    { t: 28.0, p: endP, l: endL, fov: endFov || 55, roll: 0, exp: 1.06, bloom: .34 }                                                                             // hero shot = website pose
  ];
  K.forEach(k => k.v = pack(k)); return K;
}
function sample(track, t) {
  const v = hermite(track, t); let px = v[0], py = v[1], pz = v[2];
  const r = Math.hypot(px, py, pz); if (r < RMIN) { const s = RMIN / r; px *= s; py *= s; pz *= s; }       // safety: never inside RMIN
  return { p: [px, py, pz], l: [v[3], v[4], v[5]], fov: v[6], roll: v[7], exp: v[8], bloom: v[9] };
}
const smooth = x => x * x * (3 - 2 * x);

return { createPost, introTrack, sample, hermite, smooth, RS_K, RMIN, DISK, PRESETS, ORDER, DURATION: 28.0 };
})();
