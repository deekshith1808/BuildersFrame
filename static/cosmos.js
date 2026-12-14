/* BuildersFrame · Cosmos v2 — vanilla JS + Three.js r160 (vendored). Cinematic intro, lensed black hole, nebula, comets, asteroids,
   clickable constellations, grain-scatter matching, 3D problem models, stack stages. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
let RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '';
const listOf = v => { if (Array.isArray(v)) return v; if (typeof v === 'string' && v.trim()) { try { const j = JSON.parse(v); if (Array.isArray(j)) return j; } catch (e) {} return v.split(/[,;\n]/).map(x => x.trim()).filter(Boolean); } return []; };
const skillsOf = p => listOf(p.required_skills).map(x => String(x).trim()).filter(Boolean);
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); };
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, sstep = t => t * t * t * (t * (t * 6 - 15) + 10);
const tween = (a, b, ms, fn, done) => { const t0 = performance.now(); (function f(n) { const k = Math.min(1, (n - t0) / ms); fn(a + (b - a) * ease(k)); k < 1 ? requestAnimationFrame(f) : done && done(); })(t0); };

/* ───────── state ───────── */
const STAGES = [['exploring', 'Exploring', 'Learning the problem'], ['validating', 'Validating', 'Testing with real users'], ['building', 'Building', 'Prototype in progress'], ['accomplished', 'Accomplished', 'Shipped or submitted']];
const S = { problems: [], hacks: [], domain: 'All', fmt: 'All', q: '', skills: new Set(), stack: {}, user: null, focus: null };
try { const raw = JSON.parse(localStorage.getItem('bf.stack2') || localStorage.getItem('bf.stack') || '{}'); S.stack = Array.isArray(raw) ? Object.fromEntries(raw.map(id => [id, 'exploring'])) : raw; } catch (e) {}
const saveStack = () => { try { localStorage.setItem('bf.stack2', JSON.stringify(S.stack)); } catch (e) {} $('#stackCount').textContent = Object.keys(S.stack).length; };
async function stackSet(id, stage) {
  const had = id in S.stack; if (stage) S.stack[id] = stage; else delete S.stack[id]; saveStack();
  if (!S.user) return;
  try { stage ? await fetch('/api/stack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problem_id: id, stage }) })
               : await fetch('/api/stack?problem_id=' + encodeURIComponent(id), { method: 'DELETE' }); } catch (e) { toast('Saved locally — will sync when online.'); }
}

/* ───────── scene ───────── */
const V = { cam: null, look: null, bh: null, constelT: 0.15, constel: 0.15 };
const U = { uTime: { value: 0 }, uPx: { value: 600 }, uScatter: { value: 0 }, uBH: { value: new THREE.Vector2(9, 9) }, uAspect: { value: 1 } };
let post = null, holeSphere, plasmaPts, constel, renderer, scene, camera, galaxy, hole, halo, disk, stars, nebula, constelPts, constelLines, belt, rocks, glowSpr, comets = [], hl, meta = [], domains = [], scr = [], pf = false;
const VIEWS = {
  home:       { p: [0, 1.5, 16],  l: [3, 0.5, -14], bh: [11.5, 1.2, -7], c: 0.8, g: [16, 5, -12, .58] },
  challenges: { p: [0, 0, 11],    l: [0, 0, -30],   bh: [28, 9, -48],   c: 1 },
  hackathons: { p: [-7, 3, 12],   l: [2, -2, -30],  bh: [-26, 6, -42],  c: 0.25 },
  match:      { p: [6, -2, 12],   l: [-4, 0, -30],  bh: [22, -9, -42],  c: 0.9 },
  stack:      { p: [0, 6, 14],    l: [0, -4, -30],  bh: [0, 13, -54],   c: 0.4 }
};
const BHS = 1.95, GDEF = [0, 0, 0, 1];
const noise3 = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const noise2 = `float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.1+3.7;a*=.5;}return s;}`;
const ramp = `vec3 ramp(float t){return mix(mix(vec3(1.,.96,.88),vec3(1.,.6,.2),smoothstep(0.,.45,t)),vec3(.5,.07,.03),smoothstep(.4,1.,t));}`;
const pointVS = `uniform float uPx,uTime,uScatter,uLens,uAspect;uniform vec2 uBH;attribute float aSize,aHi;attribute vec3 aColor,aRnd;varying vec3 vC;varying float vH;
void main(){vC=aColor;vH=aHi;vec3 p=position+aRnd*uScatter*30.;vec4 mv=modelViewMatrix*vec4(p,1.);vec4 cp=projectionMatrix*mv;
if(uLens>0.&&cp.w>0.){vec2 n=cp.xy/cp.w,d=n-uBH;d.x*=uAspect;float r=length(d);float k=uLens/(r*r+.012);d=normalize(d+1e-5)*min(k,.9);d.x/=uAspect;cp.xy=(n+d)*cp.w;}
float tw=1.+.35*sin(uTime*1.5+aRnd.x*40.);gl_PointSize=clamp(aSize*tw*(1.+aHi*2.6)*(1.-uScatter*.55)*uPx/-mv.z,1.,72.);gl_Position=cp;}`;
const pointFS = `uniform float uA;varying vec3 vC;varying float vH;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=pow(1.-d,2.2);gl_FragColor=vec4(mix(vC,vec3(1.),vH*.55)*(1.+vH*1.2),a*uA);}`;
function mkPoints(pos, col, size, hi, alpha, lens, rndAmt) {
  const n = size.length, rnd = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.random() * 2 - 1, s = Math.sqrt(1 - b * b), r = (.3 + Math.random()) * (rndAmt || 1); rnd.set([s * Math.cos(a) * r, b * r, s * Math.sin(a) * r], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aHi', new THREE.BufferAttribute(hi, 1)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uA: { value: alpha }, uLens: { value: lens || 0 } }, vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
const glowTex = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(255,230,190,.9)'); g.addColorStop(.25, 'rgba(255,150,60,.35)'); g.addColorStop(1, 'rgba(255,100,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };

function initScene() {
  const cv = $('#space');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setClearColor(0x02030a); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  V.cam = new THREE.Vector3(0, 1.5, 16); V.look = new THREE.Vector3(4, .5, -14); V.bh = new THREE.Vector3(9, 1.5, -14);

  // nebula backdrop (follows the camera so it never parallaxes)
  nebula = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec3 vD;${noise3}
    void main(){vec3 d=normalize(vD);vec3 q=d*2.2+vec3(0.,uTime*.004,0.);float c=fbm3(q),c2=fbm3(q*1.7+3.);float m=smoothstep(.42,.82,c);
    vec3 col=mix(vec3(.05,.03,.12),vec3(.5,.13,.4),m)*m*1.1;col+=vec3(.04,.24,.46)*smoothstep(.45,.85,c2)*.85;col+=vec3(.75,.36,.1)*pow(smoothstep(.55,.9,c*c2*1.6),2.)*.55;
    float dust=fbm3(q*3.5+9.);col*=1.-smoothstep(.5,.75,dust)*.65;float band=exp(-pow(d.y*3.2+.15*sin(d.x*3.),2.))*.14;col+=vec3(.55,.6,.85)*band*(.4+fbm3(q*6.));gl_FragColor=vec4(col*.6,1.);}` }));
  nebula.renderOrder = -10; scene.add(nebula);

  // stars (gravitationally lensed around the black hole)
  const n = 6000, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3), ss = new Float32Array(n), sh = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = 200 + Math.random() * 200, u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u); sp.set([r * s * Math.cos(a), r * u, r * s * Math.sin(a)], i * 3); const t = Math.random(); sc.set([.75 + .25 * t, .8 + .18 * t, 1 - .3 * t], i * 3); ss[i] = Math.pow(Math.random(), 3) * 1.9 + .5; }
  stars = mkPoints(sp, sc, ss, sh, .95, .014, 1); scene.add(stars);

  // galaxy
  const N = 46000, gp = new Float32Array(N * 3), gc = new Float32Array(N * 3), gs = new Float32Array(N), gh = new Float32Array(N), R = 40, c0 = new THREE.Color('#ffc27a'), c1 = new THREE.Color('#5d8fff'), c = new THREE.Color();
  for (let i = 0; i < N; i++) { const r = Math.pow(Math.random(), 1.5) * R, arm = (i % 3) / 3 * 6.283, ang = arm + r * .32, k = .5 + r * .06, rx = (Math.random() - .5) ** 3 * 14 * k / 3, rz = (Math.random() - .5) ** 3 * 14 * k / 3, ry = (Math.random() - .5) * (1.8 - r / R * 1.3);
    gp.set([Math.cos(ang) * r + rx, ry, Math.sin(ang) * r + rz], i * 3); c.copy(c0).lerp(c1, Math.min(1, r / R * 1.15)).multiplyScalar(.55 + Math.random() * .6); gc.set([c.r, c.g, c.b], i * 3); gs[i] = .07 + Math.random() * .17; }
  galaxy = new THREE.Group(); galaxy.position.set(-6, -16, -64); galaxy.rotation.set(.95, 0, -.25); galaxy.add(mkPoints(gp, gc, gs, gh, .55, .006, .6)); scene.add(galaxy);

  // black hole
  hole = new THREE.Group(); scene.add(hole);
  holeSphere = new THREE.Mesh(new THREE.SphereGeometry(1.25, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000 })); hole.add(holeSphere);
  disk = new THREE.Mesh(new THREE.RingGeometry(1.8, 7.4, 200, 1), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec2 vP;${noise2}${ramp}
    void main(){float r=length(vP),a=atan(vP.y,vP.x),t=clamp((r-1.8)/5.6,0.,1.);float om=2.2/pow(r,1.5),aa=a+uTime*om*1.6;
    float tur=fb(vec2(aa*2.2,r*1.8-uTime*.05)),stre=fb(vec2(aa*9.,r*5.));float dop=.3+1.2*(.5+.5*cos(a-.6));
    float I=pow(1.-t,2.1)*(.3+tur*1.0+stre*.5)*dop*1.25;I*=1.-smoothstep(.45,.6,fb(vec2(aa*3.,r*14.)))*.5;
    vec3 c=ramp(t*.9+.08)*I+vec3(1.,.85,.7)*pow(1.-t,10.)*.5;c=c/(1.+c*.55);gl_FragColor=vec4(c,I*smoothstep(0.,.05,t)*smoothstep(1.,.88,t));}` }));
  disk.rotation.x = -1.32; hole.add(disk);
  // orbiting plasma (differential rotation)
  const PN = 5200, pa = new Float32Array(PN), pr = new Float32Array(PN), pz = new Float32Array(PN), pz2 = new Float32Array(PN), g = new THREE.BufferGeometry();
  for (let i = 0; i < PN; i++) { pr[i] = 1.9 + Math.pow(Math.random(), 1.4) * 6.2; pa[i] = Math.random() * 6.283; pz[i] = (Math.random() - .5) * .22 * (1 + pr[i] * .15); pz2[i] = .05 + Math.random() * .11; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PN * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(pr, 1)); g.setAttribute('aA', new THREE.BufferAttribute(pa, 1)); g.setAttribute('aZ', new THREE.BufferAttribute(pz, 1)); g.setAttribute('aSz', new THREE.BufferAttribute(pz2, 1));
  const plasma = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime,uPx;attribute float aR,aA,aZ,aSz;varying float vR;void main(){float ang=aA+uTime*1.7/pow(aR,1.5);vec3 p=vec3(cos(ang)*aR,sin(ang)*aR,aZ);vec4 mv=modelViewMatrix*vec4(p,1.);vR=(aR-1.9)/6.2;gl_PointSize=clamp(aSz*uPx/-mv.z,1.,20.);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float vR;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=pow(1.-d,2.);gl_FragColor=vec4(mix(vec3(1.,.92,.78),vec3(1.,.4,.15),vR)*a*1.4,a*(1.-vR*.5));}' }));
  plasma.frustumCulled = false; disk.add(plasma); plasmaPts = plasma;
  halo = new THREE.Mesh(new THREE.RingGeometry(1.3, 5, 160, 1), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec2 vP;${ramp}void main(){float r=length(vP),a=atan(vP.y,vP.x),t=clamp((r-1.3)/3.7,0.,1.);
    float ring=exp(-pow((r-1.4)/.05,2.))*(.9+.2*sin(uTime*2.));float arc=pow(1.-t,3.)*(.12+.88*pow(abs(sin(a)),1.3))*(.8+.2*sin(a*5.+uTime));float I=ring+arc*.8;vec3 c=ramp(t*.7+.05)*I;gl_FragColor=vec4(c/(1.+c*.5),I*.8);}` }));
  hole.add(halo);
  glowSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .35 })); glowSpr.scale.setScalar(20); hole.add(glowSpr);
  hole.position.copy(V.bh); hole.scale.setScalar(BHS);
  // Gargantua pipeline: geodesic lensing + HDR bloom/tone-map replace the legacy disk/halo/sphere/point-lens when available.
  try {
    const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 820, q = coarse ? 'low' : (navigator.hardwareConcurrency || 4) >= 8 ? 'high' : 'mid';
    post = window.Gargantua.createPost(renderer, q);
    [holeSphere, disk, halo, glowSpr].forEach(o => o.visible = false); stars.material.uniforms.uLens.value = 0; galaxy.children[0].material.uniforms.uLens.value = 0;
    renderer.setClearColor(0x02030a); camera.near = .1; rocks.material.color.setHex(0xb3aca4);   // rocks render linear into the HDR target → lift slightly
  } catch (e) { post = null; console.warn('Gargantua pipeline unavailable, using legacy renderer', e); }

  // asteroid belt
  const rg = new THREE.IcosahedronGeometry(1, 2), pp = rg.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pp.count; i++) { v.fromBufferAttribute(pp, i); const k = 1 + (Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 3.7) * .22) + Math.sin(v.x * 9 + v.z * 7) * .05; pp.setXYZ(i, v.x * k * 1.15, v.y * k * .8, v.z * k); } rg.computeVertexNormals();
  rocks = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: 0x8a8480, roughness: .97, metalness: .04, flatShading: true }), 90); rocks.frustumCulled = false;
  rocks.userData.r = Array.from({ length: 90 }, () => ({ rad: 16 + Math.pow(Math.random(), .8) * 22, a: Math.random() * 6.283, sp: .035 + Math.random() * .05, y: (Math.random() - .5) * 2.6, s: .07 + Math.pow(Math.random(), 3.5) * .42, ax: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(), rs: .2 + Math.random() * .6 }));
  belt = new THREE.Group(); belt.rotation.set(.32, 0, .18); belt.add(rocks); scene.add(belt);
  const sun = new THREE.PointLight(0xffd6a8, 260, 90, 2); scene.add(sun); belt.userData.sun = sun; scene.add(new THREE.HemisphereLight(0x5577bb, 0x120a06, .35));

  // comets (3-slot pool)
  for (let k = 0; k < 3; k++) comets.push(mkComet());
  constel = new THREE.Group(); scene.add(constel);
  addEventListener('resize', resize); resize();
}
function mkComet() {
  const N = 150, aT = new Float32Array(N), aK = new Float32Array(N), rnd = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { aT[i] = i === 0 ? 0 : Math.pow(Math.random(), 1.5); aK[i] = i < 80 ? 0 : 1; rnd.set([Math.random(), Math.random(), Math.random()], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.BufferAttribute(aT, 1)); g.setAttribute('aK', new THREE.BufferAttribute(aK, 1)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uPx: U.uPx, uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uLen: { value: 9 }, uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 uHead,uDir;uniform float uLen,uPx;attribute float aT,aK;attribute vec3 aRnd;varying float vT,vK;void main(){vec3 side=normalize(cross(uDir,vec3(0.,1.,.3))),up=cross(uDir,side);float sp=aT*(aK<.5?.22:.8);
    vec3 p=uHead-uDir*aT*uLen*(aK<.5?1.:.75)+side*(aRnd.x-.5)*sp+up*(aRnd.y-.5)*sp+side*aK*aT*aT*uLen*.1;vec4 mv=viewMatrix*vec4(p,1.);vT=aT;vK=aK;
    float sz=aT<.001?1.9:mix(.42,.07,aT);gl_PointSize=clamp(sz*uPx/-mv.z*(aK<.5?1.:1.35)*(.7+.6*aRnd.z),1.,48.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uA;varying float vT,vK;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=pow(1.-d,2.)*pow(1.-vT,1.7)*uA;vec3 ion=mix(vec3(.9,.97,1.),vec3(.25,.5,1.),vT),dust=mix(vec3(1.,.95,.8),vec3(.9,.55,.25),vT);gl_FragColor=vec4((vK<.5?ion:dust)*a*1.4,a);}` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.visible = false; scene.add(p);
  return { p, m, head: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 0, age: 0, life: 0, wait: 4 + Math.random() * 8 };
}
function stepComets(dt) {
  for (const c of comets) {
    if (!c.p.visible) { c.wait -= dt; if (c.wait <= 0 && route !== 'stack') { const s = Math.random() < .5 ? -1 : 1; c.head.set(-s * 48, -8 + Math.random() * 24, -70 + Math.random() * 45); c.dir.set(s, -.18 + (Math.random() - .5) * .35, .12 + Math.random() * .1).normalize(); c.speed = 11 + Math.random() * 7; c.life = 96 / c.speed; c.age = 0; c.m.uniforms.uLen.value = 7 + Math.random() * 5; c.p.visible = true; } continue; }
    c.age += dt; c.head.addScaledVector(c.dir, c.speed * dt); const k = c.age / c.life; c.m.uniforms.uHead.value.copy(c.head); c.m.uniforms.uDir.value.copy(c.dir); c.m.uniforms.uA.value = Math.min(1, k * 6, (1 - k) * 6) * (RM ? .5 : 1);
    if (k >= 1) { c.p.visible = false; c.wait = 7 + Math.random() * 12; }
  }
}
const _o = new THREE.Object3D(), _p = new THREE.Vector3();
function stepRocks(dt) {
  const R = rocks.userData.r, t = U.uTime.value; belt.position.copy(hole.position); belt.userData.sun.position.copy(hole.position); belt.scale.setScalar(hole.scale.x / BHS);
  for (let i = 0; i < R.length; i++) { const r = R[i], a = r.a + t * r.sp; _o.position.set(Math.cos(a) * r.rad, r.y + Math.sin(a * 2 + i) * .3, Math.sin(a) * r.rad); _o.scale.setScalar(r.s); _o.quaternion.setFromAxisAngle(r.ax, t * r.rs + i); _o.updateMatrix(); rocks.setMatrixAt(i, _o.matrix); }
  rocks.instanceMatrix.needsUpdate = true;
}

/* constellations: one cluster per domain; every star is a challenge */
function buildConstellations() {
  if (!renderer || !S.problems.length) return;
  if (constelPts) { constel.remove(constelPts, constelLines); constelPts.geometry.dispose(); constelLines.geometry.dispose(); }
  const byD = new Map(); S.problems.forEach(p => { const d = p.domain || 'Other'; (byD.get(d) || byD.set(d, []).get(d)).push(p); });
  domains = [...byD.keys()]; const N = S.problems.length, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N); hl = new Float32Array(N); meta = []; const lines = []; let k = 0;
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  domains.forEach((d, di) => {
    const ang = di / domains.length * 6.283 + .4, cx = Math.cos(ang) * 27, cy = Math.sin(ang * 1.3) * 11, cz = -30 + Math.sin(ang) * 10, hue = new THREE.Color().setHSL(.55 + di * .065, .65, .78), prev = [], first = k;
    byD.get(d).forEach(p => { const x = cx + (rnd() - .5) * 11, y = cy + (rnd() - .5) * 8, z = cz + (rnd() - .5) * 6; pos.set([x, y, z], k * 3); col.set([hue.r, hue.g, hue.b], k * 3); siz[k] = .3 + rnd() * .25; meta.push({ id: p.id, d, t: p.title, code: p.code });
      (prev.length > 2 && rnd() < .3 ? [prev[prev.length - 1], prev[prev.length - 3]] : prev.slice(-1)).forEach(q => lines.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2], x, y, z)); prev.push(k); k++; });
    domains[di] = { name: d, c: new THREE.Vector3(cx, cy, cz), a: first, b: k };
  });
  constelPts = mkPoints(pos, col, siz, hl, 1, 0, 1); constel.add(constelPts);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  constelLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9ed0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); constel.add(constelLines);
  scr = meta.map(() => ({ x: 0, y: 0, v: false }));
  const L = $('#labels'); L.innerHTML = domains.map((d, i) => `<button class="clabel" data-dom="${esc(d.name)}" data-i="${i}" tabindex="-1">${esc(d.name)}</button>`).join('');
}
function setHl(fn) { if (!hl) return; for (let i = 0; i < hl.length; i++) hl[i] = fn(i); constelPts.geometry.attributes.aHi.needsUpdate = true; }
const hlIds = ids => setHl(i => ids.has(meta[i].id) ? 1 : 0);

/* ───────── loop, camera, intro ───────── */
let pr = 1, maxPr = 1, ema = 1 / 60, frames = 0, lastDrop = 0, last = performance.now(), mx = 0, my = 0, smx = 0, smy = 0, run = true, route = 'home', scrollP = 0, hover = -1, ptr = { x: -9, y: -9 }, modalOpen = false, skipFrame = false;
const INTRO = { on: false, t: 0, D: window.Gargantua ? window.Gargantua.DURATION : 9.2, phase: 'play', bt: 0, bd: 1, track: null, ui: false, rs: 1.2 };
const POSE = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 55, roll: 0, exp: 1, bloom: .5 });
const poseNow = POSE(), poseFrom = POSE(), poseTo = POSE(), EX = { exp: 1, bloom: .5 };
function resize() {
  const w = innerWidth, h = innerHeight; maxPr = Math.min(devicePixelRatio || 1, post ? post.preset.maxPr : 1.75); if (document.body.classList.contains('calm')) maxPr = Math.min(maxPr, .8); if (!pr || pr > maxPr) pr = maxPr;
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (post) post.setSize(w, h, pr); camera.aspect = w / h; camera.updateProjectionMatrix(); U.uAspect.value = w / h;
  U.uPx.value = h * pr / (2 * Math.tan(camera.fov * Math.PI / 360));
}
function setFov(f) { if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); U.uPx.value = innerHeight * pr / (2 * Math.tan(camera.fov * Math.PI / 360)); } }
function startIntro() {
  if (!renderer) return; const G = window.Gargantua;
  INTRO.on = true; INTRO.t = 0; INTRO.phase = 'play'; INTRO.ui = false; document.body.classList.remove('intro-done'); document.body.classList.add('intro'); const I = $('#intro'); I.classList.remove('clear', 'out'); I.hidden = false; $('#skip').hidden = false;
  hole.position.copy(V.bh); hole.scale.setScalar(BHS * (route === 'home' ? 1 : .8)); INTRO.rs = hole.scale.x * G.RS_K;
  // final key = this route's own navigation pose (hole-relative, in rs) → seamless hand-off to the site
  INTRO.track = G.introTrack(_v.copy(V.cam).sub(V.bh).divideScalar(INTRO.rs).toArray(), _w.copy(V.look).sub(V.bh).divideScalar(INTRO.rs).toArray(), 55);
  const t = $('#introTitle'); t.innerHTML = ''; [...'BUILDERSFRAME'].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; s.style.setProperty('--i', i); t.appendChild(s); }); t.classList.remove('on'); $('#introSub').classList.remove('on');
}
function revealUI() { if (INTRO.ui) return; INTRO.ui = true; document.body.classList.remove('intro'); document.body.classList.add('intro-done'); splitAll(); }
/** Interruptible: the first call starts a smooth blend from wherever the camera is into the live navigation pose. */
function endIntro(fast) {
  if (!INTRO.on) return; revealUI(); $('#intro').classList.add('clear'); $('#skip').hidden = true;
  if (INTRO.phase === 'play') { poseFrom.pos.copy(camera.position); poseFrom.look.copy(poseNow.look); poseFrom.fov = camera.fov; poseFrom.roll = poseNow.roll; poseFrom.exp = EX.exp; poseFrom.bloom = EX.bloom; INTRO.phase = 'blend'; INTRO.bt = 0; INTRO.bd = fast ? 1.5 : .9; if (INTRO.t < .3) INTRO.bd = .01; }
}
function finishIntro() {
  INTRO.on = false; try { sessionStorage.setItem('bf.intro', '1'); } catch (e) {} setFov(55); resize(); revealUI(); const I = $('#intro'); I.classList.add('out'); setTimeout(() => { I.hidden = true; I.classList.remove('out', 'clear'); }, 1200);
}
/** Live website pose (parallax + scroll). Used both for normal navigation and as the blend target when leaving the intro. */
function navPose(o) { const home = route === 'home', sc = scrollP * 12; o.pos.set(V.cam.x + smx * 1.4, V.cam.y - smy * .9 + (home ? scrollP * 2.2 : 0), V.cam.z - (home ? sc : 0)); o.look.copy(V.look); o.fov = 55; o.roll = 0; o.exp = document.body.classList.contains('calm') ? .92 : 1; o.bloom = .5; return o; }
function applyRoll(r) { if (Math.abs(r) > 1e-4) camera.rotateZ(r * Math.PI / 180); }

function project(v, o) { _p.copy(v).project(camera); o.x = (_p.x * .5 + .5) * innerWidth; o.y = (-_p.y * .5 + .5) * innerHeight; o.v = _p.z < 1 && _p.z > -1 && Math.abs(_p.x) < 1.15 && Math.abs(_p.y) < 1.15; return o; }
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), diskN = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
function tick(now) {
  if (!run) return; requestAnimationFrame(tick);
  const dt = Math.min(.05, (now - last) / 1000); last = now; const sp = RM ? .15 : document.body.classList.contains('calm') ? .35 : 1;
  ema += (dt - ema) * .08; if (++frames % 30 === 0) { // adaptive resolution holds ≥60fps
    if (ema > 1 / 54 && pr > .5) { pr = Math.max(.5, pr - .15); lastDrop = now; resize(); if (post && pr <= .65 && post.degrade(pr, innerWidth, innerHeight)) { maxPr = Math.min(maxPr, post.preset.maxPr); pr = Math.min(pr + .3, maxPr); resize(); } } else if (ema < 1 / 62 && pr < maxPr && now - lastDrop > 4000) { pr = Math.min(maxPr, pr + .1); resize(); } }
  if (modalOpen && (skipFrame = !skipFrame)) return; // main scene idles at 30fps behind the 3D model viewer
  U.uTime.value += dt * sp; const k = 1 - Math.exp(-dt * 1.6); smx += (mx - smx) * k; smy += (my - smy) * k;
  let roll = 0;
  if (INTRO.on) {
    const G = window.Gargantua, rsW = hole.scale.x * G.RS_K; INTRO.rs = rsW; hole.position.copy(V.bh);
    if (INTRO.phase === 'play') {
      INTRO.t += dt; const f = G.sample(INTRO.track, Math.min(INTRO.t, INTRO.D)), par = INTRO.t > 20 ? 0 : 1;   // light parallax only, never shaky
      camera.position.set(V.bh.x + f.p[0] * rsW, V.bh.y + f.p[1] * rsW, V.bh.z + f.p[2] * rsW); poseNow.look.set(V.bh.x + (f.l[0] + smx * .5 * par) * rsW, V.bh.y + (f.l[1] - smy * .35 * par) * rsW, V.bh.z + f.l[2] * rsW);
      setFov(f.fov); camera.lookAt(poseNow.look); roll = poseNow.roll = f.roll; applyRoll(roll); EX.exp = f.exp; EX.bloom = f.bloom;
      const tt = INTRO.t, T = $('#introTitle'); T.classList.toggle('on', tt > 3.4); $('#introSub').classList.toggle('on', tt > 4.8); $('#intro').style.setProperty('--fade', tt < 1.6 ? 1 - tt / 1.6 : 0);
      if (tt > 10.5) $('#intro').classList.add('clear');   // title leaves, pointer events return to the page
      if (tt > INTRO.D - 3.2) revealUI();                  // site fades in during the final hero shot
      if (tt >= INTRO.D) endIntro();
    } else {
      INTRO.bt += dt / INTRO.bd; const m = sstep(Math.min(1, INTRO.bt)); navPose(poseTo);
      camera.position.lerpVectors(poseFrom.pos, poseTo.pos, m); _w.lerpVectors(poseFrom.look, poseTo.look, m); setFov(poseFrom.fov + (poseTo.fov - poseFrom.fov) * m);
      camera.lookAt(_w); roll = poseFrom.roll * (1 - m); applyRoll(roll); EX.exp = poseFrom.exp + (poseTo.exp - poseFrom.exp) * m; EX.bloom = poseFrom.bloom + (poseTo.bloom - poseFrom.bloom) * m;
      if (INTRO.bt >= 1) finishIntro();
    }
  } else {
    const ho = navPose(poseTo); _v.copy(ho.pos); camera.position.lerp(_v, 1 - Math.exp(-dt * 3.2)); camera.lookAt(V.look); EX.exp += (ho.exp - EX.exp) * k; EX.bloom += (ho.bloom - EX.bloom) * k;
    hole.position.lerp(V.bh, k); const bs = BHS * (route === 'home' ? 1 + scrollP * .55 : .8); hole.scale.setScalar(hole.scale.x + (bs - hole.scale.x) * k);
  }
  nebula.position.copy(camera.position); halo.quaternion.copy(camera.quaternion);
  disk.rotation.x = -1.32 + smy * .25; disk.rotation.z = smx * .3; diskN.set(0, 0, 1).applyAxisAngle(AX, -1.32 + smy * .25).applyAxisAngle(AZ, smx * .06);
  _v.copy(hole.position).project(camera); U.uBH.value.set(_v.x, _v.y); const bhOn = _v.z < 1; if (!post) { stars.material.uniforms.uLens.value = bhOn ? .014 * hole.scale.x / BHS : 0; galaxy.children[0].material.uniforms.uLens.value = bhOn ? .006 * hole.scale.x / BHS : 0; }
  glowSpr.material.opacity = (INTRO.on ? .16 : .32) + .05 * Math.sin(U.uTime.value * 1.3);
  galaxy.rotation.y += dt * .012 * sp; stars.rotation.y += dt * .002 * sp; stepRocks(dt); stepComets(dt * sp);
  const gt = V.g || GDEF; constel.position.x += (gt[0] - constel.position.x) * k; constel.position.y += (gt[1] - constel.position.y) * k; constel.position.z += (gt[2] - constel.position.z) * k; constel.scale.setScalar(constel.scale.x + (gt[3] - constel.scale.x) * k); constel.updateMatrixWorld(true);
  V.constel += (V.constelT - V.constel) * k; const cv = INTRO.on ? 0 : V.constel; if (constelLines) { constelLines.material.opacity = cv * .26 * (1 - Math.min(1, U.uScatter.value * 1.6)); constelPts.material.uniforms.uA.value = INTRO.on ? 0 : .3 + V.constel * .7; }
  if (constelPts && !INTRO.on) updatePicking();
  if (post) { camera.updateMatrixWorld(); post.render(scene, camera, { time: U.uTime.value, bh: hole.position, rs: hole.scale.x * window.Gargantua.RS_K, diskN, exposure: EX.exp, bloom: RM ? EX.bloom * .6 : EX.bloom, ring: .2 }); } else renderer.render(scene, camera);
}
function updatePicking() {
  const live = (route === 'home' || route === 'challenges') && !modalOpen, L = $('#labels'); L.classList.remove('on');   // pills removed (clumsy); stars stay clickable via the minimal hover tooltip
  if (!live || V.constel < .3) { if (hover >= 0) setHover(-1); return; }
  let best = -1, bd = 26 * 26; for (let i = 0; i < meta.length; i++) { const s = project(constelPts.geometry.attributes.position ? _v.fromBufferAttribute(constelPts.geometry.attributes.position, i).applyMatrix4(constel.matrixWorld) : _v, scr[i]); if (!s.v) continue; const d = (s.x - ptr.x) ** 2 + (s.y - ptr.y) ** 2; if (d < bd) { bd = d; best = i; } }
  if (best !== hover) setHover(best);
  const kids = L.children; for (let i = 0; i < domains.length; i++) { const e = kids[i]; if (!e) continue; const s = project(_w.copy(domains[i].c).applyMatrix4(constel.matrixWorld), {}); e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`; e.style.opacity = s.v ? 1 : 0; e.style.pointerEvents = s.v ? 'auto' : 'none'; }
  if (hover >= 0) { const t = $('#tip'); const tx = Math.min(scr[hover].x + 16, innerWidth - 276), ty = Math.max(70, Math.min(scr[hover].y - 12, innerHeight - 130)); t.style.transform = `translate(${tx}px,${ty}px)`; }
}
function setHover(i) {
  hover = i; const t = $('#tip'); document.body.classList.toggle('aim', i >= 0);
  if (i < 0) { t.classList.remove('on'); setHl(() => 0); return; }
  const m = meta[i]; t.innerHTML = `<b>${esc(m.d)}</b><span>${esc(m.code)} · ${esc(m.t)}</span><i>Click to open this theme</i>`; t.classList.add('on'); setHl(j => j === i ? 1 : meta[j].d === m.d ? .35 : 0);
}
document.addEventListener('visibilitychange', () => { run = !document.hidden; if (run) { last = performance.now(); requestAnimationFrame(tick); } });
addEventListener('wheel', () => { if (INTRO.on && INTRO.t > 1.2) endIntro(true); }, { passive: true }); addEventListener('touchmove', () => { if (INTRO.on && INTRO.t > 1.2) endIntro(true); }, { passive: true });
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; ptr.x = e.clientX; ptr.y = e.clientY; }, { passive: true });

/* ───────── effects: click bursts, hyperspace, tilt, reveal, text ───────── */
function burst(x, y, big) {
  if (RM) return; const r = document.createElement('i'); r.className = 'pulse'; r.style.left = x + 'px'; r.style.top = y + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 800);
  const n = big ? 26 : 9; for (let i = 0; i < n; i++) { const s = document.createElement('i'); s.className = 'spark'; s.style.left = x + 'px'; s.style.top = y + 'px'; document.body.appendChild(s); const a = Math.random() * 6.283, d = (big ? 90 : 38) + Math.random() * (big ? 140 : 50);
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }], { duration: 600 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.2,1)' }).onfinish = () => s.remove(); }
}
addEventListener('pointerdown', e => { if (!INTRO.on) burst(e.clientX, e.clientY, false); });
function jump() { if (RM) return; const j = $('#jump'); j.classList.remove('go'); void j.offsetWidth; j.classList.add('go'); }
function splitChars(node, ctr) { [...node.childNodes].forEach(n => { if (n.nodeType === 3) { const f = document.createDocumentFragment(); n.textContent.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) return f.appendChild(document.createTextNode(' ')); const ws = document.createElement('span'); ws.className = 'w'; [...w].forEach(ch => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; s.style.setProperty('--i', ctr.n++); ws.appendChild(s); }); f.appendChild(ws); }); n.replaceWith(f); } else if (n.nodeType === 1 && n.tagName !== 'BR') splitChars(n, ctr); }); }
function splitAll() { $$('.view:not([hidden]) :is(h1,h2):not(.split)').forEach(h => { h.classList.add('split'); h.setAttribute('aria-label', h.textContent); splitChars(h, { n: 0 }); }); }
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 }) : null;
function reveal(root = document) { $$('.card:not(.seen),.beat:not(.seen),.col:not(.seen)', root).forEach((c, i) => { c.classList.add('seen'); c.style.setProperty('--i', Math.min(i, 14)); io ? io.observe(c) : c.classList.add('in'); }); }
addEventListener('scroll', () => { const h = document.documentElement.scrollHeight - innerHeight; scrollP = h > 20 ? Math.min(1, scrollY / h) : 0; $('#prog').style.transform = `scaleX(${scrollP})`; $('.bar').classList.toggle('scrolled', scrollY > 30); }, { passive: true });
document.addEventListener('pointermove', e => { const c = e.target.closest && e.target.closest('.card'); if (c) { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%'); c.style.setProperty('--rx', (.5 - y) * 7 + 'deg'); c.style.setProperty('--ry', (x - .5) * 9 + 'deg'); }
  const m = e.target.closest && e.target.closest('.solid,.chip.cta'); if (m) { const r = m.getBoundingClientRect(); m.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .12}px,${(e.clientY - r.top - r.height / 2) * .22}px)`; } }, { passive: true });
document.addEventListener('pointerout', e => { const c = e.target.closest && e.target.closest('.card,.solid'); if (c) { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); if (c.classList.contains('solid')) c.style.transform = ''; } });

/* ───────── router ───────── */
function go() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home', [r, qs] = raw.split('?'), prev = route; route = VIEWS[r] ? r : 'home'; const open = new URLSearchParams(qs || '').get('c');
  $$('.view').forEach(v => v.hidden = v.dataset.view !== route);
  $$('[data-route]').forEach(a => { const on = a.dataset.route === route; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const v = VIEWS[route]; if (renderer) { V.cam.set(...v.p); V.look.set(...v.l); V.bh.set(...v.bh); V.constelT = v.c; V.g = v.g || GDEF; }
  pill(); scrollTo(0, 0); scrollP = 0; if (prev !== route) jump(); render(); splitAll(); document.title = (route === 'home' ? 'BuildersFrame' : route[0].toUpperCase() + route.slice(1) + ' · BuildersFrame');
  if (open && S.problems.length) setTimeout(() => openDetail('p', open), 400);
}
function pill() { const a = $('#menu a.on'), p = $('#menuPill'); if (!a) { p.style.width = 0; return; } p.style.width = a.offsetWidth + 'px'; p.style.transform = `translateX(${a.offsetLeft}px)`; }
addEventListener('hashchange', go); addEventListener('resize', pill);
function goDomain(name, pid) { S.domain = name; S.q = ''; S.focus = pid || null; hover = -1; $('#tip').classList.remove('on'); if (location.hash === '#/challenges') { jump(); render(); } else location.hash = '#/challenges'; }

/* ───────── views ───────── */
const chip = (label, on, attr) => `<button class="chip" ${attr} aria-pressed="${on}">${esc(label)}</button>`;
const pCard = (p, x = {}) => `<button class="card${S.focus === p.id ? ' flash' : ''}" data-pid="${esc(p.id)}" ${x.grain ? `style="--gx:${(Math.random() - .5) * 360}px;--gy:${(Math.random() - .5) * 260}px"` : ''}><span class="tag">${esc(p.domain)}</span><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><div class="meta">${p.difficulty ? `<span>${esc(p.difficulty)}</span>` : ''}<span>${esc(p.code)}</span>${p.matchPct != null ? `<span class="hot">${p.matchPct}% match</span>` : ''}${S.stack[p.id] ? `<span class="hot">${esc(S.stack[p.id])}</span>` : ''}</div></button>`;
const daysLeft = h => { const t = Date.parse(h.registration_deadline); return isNaN(t) ? null : Math.ceil((t - Date.now()) / 864e5); };
const hCard = h => { const d = daysLeft(h); return `<button class="card" data-hid="${esc(h.id)}"><span class="tag">${esc(h.badge || h.format)}</span><h3>${esc(h.name)}</h3><p>${esc(h.description)}</p><div class="meta"><span>${esc(h.format)}</span><span>${esc(h.city || h.region)}</span>${d == null ? '' : `<span>${d < 0 ? 'closed' : d + 'd left'}</span>`}</div></button>`; };
function matchList() { const sel = [...S.skills].map(s => s.toLowerCase()); return S.problems.map(p => { const sk = skillsOf(p).map(x => x.toLowerCase()), o = sk.filter(x => sel.includes(x)).length; return { ...p, matchPct: sk.length ? Math.round(o / sk.length * 100) : 0, o }; }).filter(p => p.o).sort((a, b) => b.o - a.o || b.matchPct - a.matchPct).slice(0, 12); }
function render() {
  if (route === 'challenges') {
    const doms = ['All', ...new Set(S.problems.map(p => p.domain))]; $('#domainChips').innerHTML = doms.map(d => chip(d, S.domain === d, `data-d="${esc(d)}"`)).join('');
    const q = S.q.toLowerCase(), L = S.problems.filter(p => (S.domain === 'All' || p.domain === S.domain) && (!q || [p.title, p.code, p.domain, p.organization, p.summary].join(' ').toLowerCase().includes(q)));
    $('#chCount').innerHTML = `${L.length} of ${S.problems.length} challenges${S.domain !== 'All' ? ` in <b>${esc(S.domain)}</b>` : ''}${S.q ? ` · “${esc(S.q)}”` : ''} ${S.q || S.domain !== 'All' ? '<button class="chip" id="clrQ">Clear</button>' : ''}`;
    $('#chGrid').innerHTML = L.length ? L.map(p => pCard(p)).join('') : '<p class="empty">No challenges match. Try another domain or term.</p>';
    if (V.constel && hl) { const ids = new Set(L.map(p => p.id)); S.domain !== 'All' && hlIds(ids); }
    if (S.focus) setTimeout(() => { const c = $(`[data-pid="${CSS.escape(S.focus)}"]`); c && c.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); S.focus = null; }, 450);
  } else if (route === 'hackathons') {
    const fm = ['All', ...new Set(S.hacks.map(h => h.format).filter(Boolean))]; $('#fmtChips').innerHTML = fm.map(f => chip(f, S.fmt === f, `data-f="${esc(f)}"`)).join('');
    const key = h => { const d = daysLeft(h); return d == null ? 9e4 : d < 0 ? 5e4 - d : d; }, L = S.hacks.filter(h => S.fmt === 'All' || h.format === S.fmt).sort((a, b) => key(a) - key(b));
    $('#hkGrid').innerHTML = L.length ? L.map(hCard).join('') : '<p class="empty">No hackathons found.</p>';
  } else if (route === 'match') {
    const cnt = new Map(); S.problems.forEach(p => skillsOf(p).forEach(s => cnt.set(s, (cnt.get(s) || 0) + 1))); const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 28).map(x => x[0]);
    $('#skillChips').innerHTML = top.map(s => chip(s, S.skills.has(s), `data-s="${esc(s)}"`)).join(''); renderMatch(false);
  } else if (route === 'stack') renderStack();
  reveal();
}
function renderMatch(grain) { const R = S.skills.size ? matchList() : null; $('#matchGrid').innerHTML = !R ? '<p class="empty">Select a few skills — the stars will scatter and reassemble into your matches.</p>' : R.length ? R.map(p => pCard(p, { grain })).join('') : '<p class="empty">No overlap yet — try adding more skills.</p>'; if (R) hlIds(new Set(R.map(p => p.id))); else if (hl) setHl(() => 0); reveal(); }
let scattering = false;
function onSkill(btn) {
  const s = btn.dataset.s; S.skills.has(s) ? S.skills.delete(s) : S.skills.add(s); btn.setAttribute('aria-pressed', S.skills.has(s));
  if (RM || !renderer) return renderMatch(false); const tok = ++scattering; $('#matchGrid').classList.add('busy');
  tween(U.uScatter.value, 1, 480, v => U.uScatter.value = v, () => { if (tok !== scattering) return; renderMatch(true); $('#matchGrid').classList.remove('busy'); setTimeout(() => tween(1, 0, 1100, v => U.uScatter.value = v), 260); });
}
function renderStack() {
  const items = Object.entries(S.stack).map(([id, st]) => [S.problems.find(p => p.id === id), st]).filter(x => x[0]), done = items.filter(x => x[1] === 'accomplished').length;
  $('#stackSummary').innerHTML = items.length ? `<div class="bar2"><i style="width:${Math.round(done / items.length * 100)}%"></i></div><span>${done} of ${items.length} accomplished</span>` : '';
  $('#stackBoard').innerHTML = items.length ? STAGES.map(([k, t, d]) => { const L = items.filter(x => x[1] === k); return `<section class="col" data-stage="${k}"><header><h3>${t}<em>${L.length}</em></h3><p>${d}</p></header>${L.map(([p]) => `<div class="scard" draggable="true" data-drag="${esc(p.id)}"><button class="open" data-pid="${esc(p.id)}"><span class="tag">${esc(p.domain)}</span><b>${esc(p.title)}</b></button><div class="mv"><button data-mv="${esc(p.id)}" data-dir="-1" aria-label="Move back" ${k === STAGES[0][0] ? 'disabled' : ''}>◀</button><button data-mv="${esc(p.id)}" data-dir="1" aria-label="Move forward" ${k === STAGES[3][0] ? 'disabled' : ''}>▶</button><button data-rm="${esc(p.id)}" aria-label="Remove">✕</button></div></div>`).join('') || '<p class="muted ph">Nothing here yet</p>'}</section>`; }).join('') : '<p class="empty">Your stack is empty. Open a challenge, pick a stage, and it appears here.</p>';
}
function stats() { const t = { problems: S.problems.length, hacks: S.hacks.length, domains: new Set(S.problems.map(p => p.domain)).size }; $$('[data-n]').forEach(el => { const to = t[el.dataset.n], t0 = performance.now(); (function f(n) { const k = Math.min(1, (n - t0) / (RM ? 1 : 1400)); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0); }); }

/* ───────── detail modal with 3D model ───────── */
let lastFocus = null, viewer = null;
const ul = a => a.length ? `<ul>${a.map(x => `<li>${esc(typeof x === 'object' ? (x.title || x.name || x.url || JSON.stringify(x)) : x)}</li>`).join('')}</ul>` : '';
const links = a => a.map(x => { const u = safeUrl(typeof x === 'object' ? (x.url || x.href) : x); return u ? `<a class="lnk" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc((typeof x === 'object' && (x.title || x.label)) || u)}</a>` : ''; }).join('');
function openDetail(kind, id) {
  let h = '', model = null;
  if (kind === 'p') {
    const p = S.problems.find(x => x.id === id); if (!p) return; model = p.domain; const cur = S.stack[p.id];
    h = `<div id="dModel" class="model" aria-label="Interactive 3D model for ${esc(p.domain)}"></div><span class="tag">${esc(p.domain)} · ${esc(p.code)}</span><h2 id="dTitle">${esc(p.title)}</h2><p>${esc(p.summary)}</p>
    ${p.organization ? `<h4>Organization</h4><p>${esc(p.organization)}</p>` : ''}${p.affected_group ? `<h4>Who it affects</h4><p>${esc(p.affected_group)}</p>` : ''}${p.context ? `<h4>Context</h4><p>${esc(p.context)}</p>` : ''}
    ${skillsOf(p).length ? `<h4>Skills</h4><div class="meta">${skillsOf(p).map(s => `<span>${esc(s)}</span>`).join('')}</div>` : ''}${listOf(p.constraints).length ? `<h4>Constraints</h4>${ul(listOf(p.constraints))}` : ''}
    ${listOf(p.previous_prototypes).length ? `<h4>Prior art</h4>${ul(listOf(p.previous_prototypes))}` : ''}${listOf(p.sources).length ? `<h4>Sources</h4>${links(listOf(p.sources))}` : ''}
    <h4>Track it in your stack</h4><div class="chips" id="stageChips">${STAGES.map(([k, t]) => chip(t, cur === k, `data-stage="${k}" data-sid="${esc(p.id)}"`)).join('')}</div>
    <div class="actions">${cur ? `<button class="chip" data-rm="${esc(p.id)}">Remove from stack</button>` : ''}<button class="chip" data-share="${esc(p.id)}">Copy link</button></div>`;
  } else {
    const x = S.hacks.find(y => y.id === id); if (!x) return; const d = daysLeft(x);
    h = `<span class="tag">${esc(x.badge || x.format)} · ${esc(x.format)}</span><h2 id="dTitle">${esc(x.name)}</h2><p>${esc(x.description)}</p><h4>Organizer</h4><p>${esc(x.organizer)}</p><h4>Where & when</h4><p>${esc(x.location)} · ${esc(x.dates)}</p>
    ${x.registration_deadline ? `<h4>Registration deadline</h4><p>${esc(new Date(x.registration_deadline).toDateString())}${d == null ? '' : d < 0 ? ' (closed)' : ` — ${d} days left`}</p>` : ''}${x.eligibility ? `<h4>Eligibility</h4><p>${esc(x.eligibility)}</p>` : ''}${x.prize_pool ? `<h4>Prize pool</h4><p>${esc(x.prize_pool)}</p>` : ''}
    <div class="actions">${safeUrl(x.official_url) ? `<a class="solid" href="${esc(safeUrl(x.official_url))}" target="_blank" rel="noopener noreferrer">Official site ↗</a>` : ''}</div>`;
  }
  closeModels(); $('#dBody').innerHTML = h; lastFocus = document.activeElement; $('#detail').hidden = false; modalOpen = true; $('#dClose').focus(); if (model) viewer = window.BFModels.mount($('#dModel'), model);
}
function closeModels() { if (viewer) { viewer.dispose(); viewer = null; } }
function closeAll() { closeModels(); $('#detail').hidden = true; $('#palette').hidden = true; $('#help').hidden = true; modalOpen = false; if (lastFocus && lastFocus.focus) lastFocus.focus(); }

/* ───────── stack: drag a card to another stage ───────── */
document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('[data-drag]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.drag); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); document.body.classList.add('dragging'); });
document.addEventListener('dragend', () => { document.body.classList.remove('dragging'); $$('.dragging,.drop').forEach(x => x.classList.remove('dragging', 'drop')); });
document.addEventListener('dragover', e => { const col = e.target.closest && e.target.closest('.col'); if (!col || !document.body.classList.contains('dragging')) return; e.preventDefault(); $$('.col.drop').forEach(x => x !== col && x.classList.remove('drop')); col.classList.add('drop'); });
document.addEventListener('drop', e => { const col = e.target.closest && e.target.closest('.col'); if (!col) return; e.preventDefault(); const id = e.dataTransfer.getData('text/plain'), st = col.dataset.stage; if (!id || !st || S.stack[id] === st) return; stackSet(id, st); renderStack(); reveal(); burst(e.clientX, e.clientY, st === 'accomplished'); if (st === 'accomplished') toast('Mission accomplished 🚀'); });

/* ───────── palette & dock shortcuts ───────── */
let pal = [], palI = 0;
function openPalette() { lastFocus = document.activeElement; $('#palette').hidden = false; modalOpen = true; $('#palInput').value = ''; palList(); $('#palInput').focus(); }
function palList() { const q = $('#palInput').value.trim().toLowerCase(); const P = S.problems.filter(p => !q || [p.title, p.code, p.domain, p.organization].join(' ').toLowerCase().includes(q)).slice(0, 12).map(p => ({ k: 'p', id: p.id, t: p.title, s: p.code })), H = S.hacks.filter(h => !q || [h.name, h.organizer].join(' ').toLowerCase().includes(q)).slice(0, 6).map(h => ({ k: 'h', id: h.id, t: h.name, s: 'Hackathon' })); pal = [...P, ...H]; palI = 0; paint(); }
const paint = () => { $('#palList').innerHTML = pal.length ? pal.map((x, i) => `<li><button data-i="${i}" class="${i === palI ? 'on' : ''}"><small>${esc(x.s)}</small>${esc(x.t)}</button></li>`).join('') : '<li class="empty" style="padding:16px">No results</li>'; };
const pick = i => { const x = pal[i]; if (!x) return; closeAll(); openDetail(x.k, x.id); };
const ACTIONS = {
  search: openPalette,
  random() { if (!S.problems.length) return; const p = S.problems[Math.floor(Math.random() * S.problems.length)]; closeAll(); S.domain = p.domain; goDomain(p.domain, p.id); setTimeout(() => openDetail('p', p.id), 700); toast('Random mission: ' + p.domain); },
  intro() { closeAll(); location.hash = '#/'; startIntro(); },
  full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); },
  calm() { const on = document.body.classList.toggle('calm'); RM = on || matchMedia('(prefers-reduced-motion: reduce)').matches; resize(); toast(on ? 'Calm mode on — lighter, slower motion' : 'Full motion restored'); },
  help() { lastFocus = document.activeElement; $('#help').hidden = false; modalOpen = true; $('#hClose').focus(); }
};

/* ───────── events ───────── */
document.addEventListener('click', e => {
  const t = e.target.closest('button,a,[data-pid],[data-hid]');
  if (!t) { if (e.target.classList.contains('overlay')) closeAll(); else if (hover >= 0 && !INTRO.on) { const m = meta[hover]; burst(e.clientX, e.clientY, true); goDomain(m.d, m.id); } return; }
  if (t.dataset.pid) return openDetail('p', t.dataset.pid); if (t.dataset.hid) return openDetail('h', t.dataset.hid);
  if (t.dataset.dom) { burst(e.clientX, e.clientY, true); return goDomain(t.dataset.dom); }
  if (t.dataset.d) { S.domain = t.dataset.d; hl && S.domain === 'All' && setHl(() => 0); render(); } else if (t.dataset.f) { S.fmt = t.dataset.f; render(); } else if (t.dataset.s) onSkill(t);
  else if (t.dataset.sid) { const id = t.dataset.sid, st = t.dataset.stage; stackSet(id, st).then(() => { toast(`Added to stack · ${STAGES.find(x => x[0] === st)[1]}`); if (st === 'accomplished') burst(e.clientX, e.clientY, true); }); $$('#stageChips .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.stage === st)); if (!$('[data-rm]', $('#dBody'))) { const a = $('#dBody .actions'); a.insertAdjacentHTML('afterbegin', `<button class="chip" data-rm="${esc(id)}">Remove from stack</button>`); } }
  else if (t.dataset.mv) { const id = t.dataset.mv, i = STAGES.findIndex(x => x[0] === S.stack[id]) + +t.dataset.dir, ns = STAGES[Math.max(0, Math.min(3, i))][0]; stackSet(id, ns); renderStack(); reveal(); if (ns === 'accomplished') { burst(e.clientX, e.clientY, true); toast('Mission accomplished 🚀'); } }
  else if (t.dataset.rm) { stackSet(t.dataset.rm, null); closeAll(); render(); toast('Removed from stack'); }
  else if (t.dataset.share) { const u = location.origin + '/#/challenges?c=' + encodeURIComponent(t.dataset.share); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copied'), () => toast(u)); }
  else if (t.id === 'clrQ') { S.q = ''; S.domain = 'All'; if (hl) setHl(() => 0); render(); } else if (t.id === 'dClose' || t.id === 'hClose') closeAll();
  else if (t.dataset.act) ACTIONS[t.dataset.act](); else if (t.dataset.i) pick(+t.dataset.i); else if (t.id === 'skip') endIntro(true);
});
$('#heroSearch').addEventListener('submit', e => { e.preventDefault(); S.q = $('#heroInput').value.trim(); S.domain = 'All'; location.hash = '#/challenges'; });
$('#palInput').addEventListener('input', palList);
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName), mod = e.metaKey || e.ctrlKey || e.altKey;
  if (INTRO.on && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); return endIntro(true); }
  if (e.key === 'Escape') return closeAll();
  if (!$('#palette').hidden) { if (e.key === 'ArrowDown') { palI = Math.min(pal.length - 1, palI + 1); paint(); e.preventDefault(); } else if (e.key === 'ArrowUp') { palI = Math.max(0, palI - 1); paint(); e.preventDefault(); } else if (e.key === 'Enter') pick(palI); return; }
  if (!$('#detail').hidden && e.key === 'Tab') { const f = $$('#detail button,#detail a'); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); } return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); } if (typing || mod || INTRO.on) return;
  const k = e.key.toLowerCase(), R = ['home', 'challenges', 'hackathons', 'match', 'stack'];
  if (k === '/') { e.preventDefault(); ACTIONS.search(); } else if (k === 'r') ACTIONS.random(); else if (k === 'i') ACTIONS.intro(); else if (k === 'f') ACTIONS.full(); else if (k === 'm') ACTIONS.calm(); else if (k === '?') ACTIONS.help(); else if (k === 'l') location.href = '/login'; else if (/^[1-5]$/.test(k)) location.hash = '#/' + (k === '1' ? '' : R[+k - 1]);
});

/* ───────── boot ───────── */
async function boot() {
  saveStack(); go(); let gl = true;
  try { initScene(); go(); } catch (e) { gl = false; console.warn('WebGL unavailable, static backdrop', e); document.body.style.background = 'radial-gradient(ellipse at 70% 30%,#2a1608,#02030a 60%)'; $('#space') && $('#space').remove(); }
  const seen = (() => { try { return sessionStorage.getItem('bf.intro'); } catch (e) { return 1; } })();
  if (gl && !RM && !seen) startIntro(); else { $('#intro').hidden = true; document.body.classList.add('intro-done'); splitAll(); }
  if (gl) requestAnimationFrame(t => { last = t; tick(t); });
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('ready')));
  try { const [p, h, me] = await Promise.all([fetch('/api/problems').then(r => r.json()), fetch('/api/hackathons').then(r => r.json()), fetch('/api/auth/me').then(r => r.json()).catch(() => ({}))]); S.problems = p.problems || []; S.hacks = h.hackathons || []; S.user = me.authenticated ? me.user : null; }
  catch (e) { toast('Could not load data — is the server running?'); }
  if (S.user) { $('#signLink').textContent = (S.user.full_name || 'Account').split(' ')[0]; try { const r = await (await fetch('/api/stack')).json(); if (r.stack) { r.stack.forEach(it => { S.stack[it.problem_id] = it.stage || 'exploring'; }); saveStack(); } } catch (e) {} }
  if (gl) buildConstellations(); stats(); go(); requestAnimationFrame(pill);
}
boot();
window.__bf = { post: () => post, S, U, startIntro, endIntro, INTRO, open: openDetail, get scr() { return scr; }, get meta() { return meta; }, get hover() { return hover; }, get pr() { return pr; }, get fps() { return 1 / ema; } };
})();
