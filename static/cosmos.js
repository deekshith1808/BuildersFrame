/* BuildersFrame · Cosmos v4 — vanilla JS + Three.js r160 (vendored).
   60 FPS Gargantua analytical-disk shader + 13s lateral Interstellar camera flyby, Deep Moonstone & Vanilla Gold
   dark/light theme, clickable constellations with Sky Mode, validated live web problem & city hackathon discovery,
   GPS geolocation, Kanban drag-and-drop, 42+ per-problem 3D PBR models, and multi-provider AI Mission Copilot. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
let RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '';
const listOf = v => { if (Array.isArray(v)) return v; if (typeof v === 'string' && v.trim()) { try { const j = JSON.parse(v); if (Array.isArray(j)) return j; } catch (e) {} return v.split(/[,;\n]/).map(x => x.trim()).filter(Boolean); } return []; };
const skillsOf = p => listOf(p.required_skills).map(x => String(x).trim()).filter(Boolean);
const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, sstep = t => t * t * t * (t * (t * 6 - 15) + 10);
const tween = (a, b, ms, fn, done) => { const t0 = performance.now(); (function f(n) { const k = Math.min(1, (n - t0) / ms); fn(a + (b - a) * ease(k)); k < 1 ? requestAnimationFrame(f) : done && done(); })(t0); };

/* ───────── state ───────── */
const STAGES = [
  ['exploring', 'Exploring', 'Learning the problem'],
  ['validating', 'Validating', 'Testing with real users'],
  ['building', 'Building', 'Prototype in progress'],
  ['accomplished', 'Accomplished', 'Shipped or submitted']
];
const QUICK_CITIES = ['All', 'Chennai', 'Bengaluru', 'Coimbatore', 'Hyderabad', 'Mumbai', 'Delhi', 'Online'];
const S = {
  problems: [], hacks: [], domain: 'All', fmt: 'All', city: 'All', userCoords: null,
  q: '', skills: new Set(), stack: {}, user: null, focus: null, skyMode: false,
  activeProblemId: null, activeHackathonId: null, aiBooted: false,
  aiHistory: [], aiProvidersLoaded: false,
  chLimit: 24, hkLimit: 24, theme: 'dark', cityDistCity: '', cityDistMap: new Map()
};
let constel, renderer, scene, camera, galaxy, hole, halo, disk, stars, nebula, constelPts, constelLines, belt, rocks, glowSpr, comets = [], hl, meta = [], domains = [], scr = [];
let post = null, gargPass = null, gargCam = null, qualityTier = 'high', contextLost = false;
function getStoredTheme() {
  try { return localStorage.getItem('bf.theme') === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; }
}
function applyTheme(next, persist = true) {
  const theme = next === 'light' ? 'light' : 'dark';
  S.theme = theme;
  document.documentElement.dataset.theme = theme;
  if (persist) { try { localStorage.setItem('bf.theme', theme); } catch (e) {} }
  const metaTheme = $('#themeColorMeta');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'light' ? '#FFFBF0' : '#02030a');
  const btn = $('#themeToggle');
  if (btn) {
    const isLight = theme === 'light';
    btn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
    btn.textContent = isLight ? '☾ Dark' : '☀ Light';
    btn.title = isLight ? 'Switch to Obsidian Cosmos Dark theme' : 'Switch to Warm Ivory Light theme';
  }
  if (renderer) renderer.setClearColor(theme === 'light' ? 0x05060f : 0x02030a);
}
try {
  const raw = JSON.parse(localStorage.getItem('bf.stack2') || localStorage.getItem('bf.stack') || '{}');
  S.stack = Array.isArray(raw) ? Object.fromEntries(raw.map(id => [id, 'exploring'])) : raw;
} catch (e) {}
const saveStack = () => {
  try { localStorage.setItem('bf.stack2', JSON.stringify(S.stack)); } catch (e) {}
  const el = $('#stackCount'); if (el) el.textContent = Object.keys(S.stack).length;
};
async function stackSet(id, stage) {
  if (stage) S.stack[id] = stage; else delete S.stack[id];
  saveStack();
  if (!S.user) return;
  try {
    stage
      ? await fetch('/api/stack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ problem_id: id, stage }) })
      : await fetch('/api/stack?problem_id=' + encodeURIComponent(id), { method: 'DELETE' });
  } catch (e) { toast('Saved locally — will sync when online.'); }
}

/* ───────── scene & Gargantua integration ───────── */
const V = { cam: null, look: null, bh: null, constelT: 0.15, constel: 0.15 };
const U = { uTime: { value: 0 }, uPx: { value: 600 }, uScatter: { value: 0 }, uBH: { value: new THREE.Vector2(9, 9) }, uAspect: { value: 1 } };
const VIEWS = {
  home:       { p: [0, 1.5, 16],  l: [0, -1.1, -14], bh: [0, 1.2, -9], c: 0.8, g: [0, 5, -12, .58] },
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
  const n = size.length, rnd = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, b = Math.random() * 2 - 1, s = Math.sqrt(1 - b * b), r = (.3 + Math.random()) * (rndAmt || 1);
    rnd.set([s * Math.cos(a) * r, b * r, s * Math.sin(a) * r], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aHi', new THREE.BufferAttribute(hi, 1));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uA: { value: alpha }, uLens: { value: lens || 0 } }, vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
const glowTex = () => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,230,190,.9)'); g.addColorStop(.25, 'rgba(255,150,60,.35)'); g.addColorStop(1, 'rgba(255,100,20,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
};

function setGargantuaQuality(tier) {
  qualityTier = tier;
  if (gargPass && typeof gargPass.setQuality === 'function') gargPass.setQuality(tier);
}

function initScene() {
  const cv = $('#space');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.setClearColor(S.theme === 'light' ? 0x05060f : 0x02030a);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  V.cam = new THREE.Vector3(0, 1.5, 16); V.look = new THREE.Vector3(0, -1.1, -14); V.bh = new THREE.Vector3(0, 1.2, -9);

  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); contextLost = true; }, false);
  cv.addEventListener('webglcontextrestored', () => { contextLost = false; resize(); }, false);

  // Primary WebGL2 Schwarzschild geodesic lensing pipeline (static/gargantua.js)
  if (window.Gargantua && typeof window.Gargantua.createPost === 'function') {
    try {
      const coarse = RM || matchMedia('(pointer: coarse)').matches || innerWidth < 820 || document.body.classList.contains('calm');
      const q = coarse ? 'low' : 'high';
      post = window.Gargantua.createPost(renderer, q);
      qualityTier = q;
    } catch (err) {
      post = null;
      console.warn('Gargantua geodesic post pipeline unavailable, falling back:', err);
    }
  }

  // Fallback fullscreen analytical Gargantua pass when WebGL2 post pipeline is unavailable
  if (!post && window.GargantuaShaders && typeof window.GargantuaShaders.createGargantuaPass === 'function') {
    try {
      gargPass = window.GargantuaShaders.createGargantuaPass(THREE);
      if (gargPass && gargPass.mesh) {
        scene.add(gargPass.mesh);
        setGargantuaQuality((RM || innerWidth < 760 || document.body.classList.contains('calm')) ? 'low' : 'high');
      }
    } catch (err) {
      console.warn('Gargantua shader pass fallback:', err);
      gargPass = null;
    }
  }
  if (window.GargantuaCamera) {
    gargCam = typeof window.GargantuaCamera.create === 'function' ? window.GargantuaCamera.create(THREE) : window.GargantuaCamera;
  }

  // Background nebula (visible for gargantua.js geodesic lensing & legacy fallback; hidden only under gargPass)
  nebula = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec3 vD;${noise3}
    void main(){vec3 d=normalize(vD);vec3 q=d*2.2+vec3(0.,uTime*.004,0.);float c=fbm3(q),c2=fbm3(q*1.7+3.);float m=smoothstep(.42,.82,c);
    vec3 col=mix(vec3(.05,.03,.12),vec3(.5,.13,.4),m)*m*1.1;col+=vec3(.04,.24,.46)*smoothstep(.45,.85,c2)*.85;col+=vec3(.75,.36,.1)*pow(smoothstep(.55,.9,c*c2*1.6),2.)*.55;
    float dust=fbm3(q*3.5+9.);col*=1.-smoothstep(.5,.75,dust)*.65;float band=exp(-pow(d.y*3.2+.15*sin(d.x*3.),2.))*.14;col+=vec3(.55,.6,.85)*band*(.4+fbm3(q*6.));gl_FragColor=vec4(col*.48,1.);}`
  }));
  nebula.renderOrder = -10; nebula.visible = !gargPass; scene.add(nebula);

  // Foreground stars (geodesically lensed by post when active; point-lensed in legacy mode)
  const n = gargPass ? 1600 : 2800, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3), ss = new Float32Array(n), sh = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = 200 + Math.random() * 200, u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u);
    sp.set([r * s * Math.cos(a), r * u, r * s * Math.sin(a)], i * 3);
    const t = Math.random(); sc.set([.75 + .25 * t, .86 + .12 * t, 1 - .22 * t], i * 3);
    ss[i] = Math.pow(Math.random(), 3) * 1.9 + .5;
  }
  stars = mkPoints(sp, sc, ss, sh, gargPass ? .55 : .92, post ? 0 : .014, 1); stars.renderOrder = -1; scene.add(stars);

  // Distant spiral galaxy (warm amber core to cool ice arms)
  const N = gargPass ? 4000 : 12000, gp = new Float32Array(N * 3), gc = new Float32Array(N * 3), gs = new Float32Array(N), gh = new Float32Array(N), R = 40;
  const c0 = new THREE.Color('#ffb35c'), c1 = new THREE.Color('#9ed0ff'), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const r = Math.pow(Math.random(), 1.5) * R, arm = (i % 3) / 3 * 6.283, ang = arm + r * .32, k = .5 + r * .06;
    const rx = (Math.random() - .5) ** 3 * 14 * k / 3, rz = (Math.random() - .5) ** 3 * 14 * k / 3, ry = (Math.random() - .5) * (1.8 - r / R * 1.3);
    gp.set([Math.cos(ang) * r + rx, ry, Math.sin(ang) * r + rz], i * 3);
    c.copy(c0).lerp(c1, Math.min(1, r / R * 1.15)).multiplyScalar(.55 + Math.random() * .6);
    gc.set([c.r, c.g, c.b], i * 3); gs[i] = .07 + Math.random() * .17;
  }
  galaxy = new THREE.Group(); galaxy.position.set(-18, -16, -72); galaxy.rotation.set(.95, 0, -.25); galaxy.renderOrder = 0;
  const galPts = mkPoints(gp, gc, gs, gh, gargPass ? .26 : .55, post ? 0 : .006, .6); galPts.renderOrder = 0;
  galaxy.add(galPts); scene.add(galaxy);

  // Black hole anchor + depth-only event horizon occluder + fallback meshes
  hole = new THREE.Group(); scene.add(hole);
  const horizonOccluder = new THREE.Mesh(
    new THREE.SphereGeometry(0.96, 36, 24),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true })
  );
  horizonOccluder.renderOrder = -2;
  hole.add(horizonOccluder);
  const bhCore = new THREE.Mesh(new THREE.SphereGeometry(1.25, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  disk = new THREE.Mesh(new THREE.RingGeometry(1.8, 7.4, 200, 1), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec2 vP;${noise2}${ramp}
    void main(){float r=length(vP),a=atan(vP.y,vP.x),t=clamp((r-1.8)/5.6,0.,1.);float om=2.2/pow(r,1.5),aa=a+uTime*om*1.6;
    float tur=fb(vec2(aa*2.2,r*1.8-uTime*.05)),stre=fb(vec2(aa*9.,r*5.));float dop=.3+1.2*(.5+.5*cos(a-.6));
    float I=pow(1.-t,2.1)*(.3+tur*1.0+stre*.5)*dop*1.25;I*=1.-smoothstep(.45,.6,fb(vec2(aa*3.,r*14.)))*.5;
    vec3 c=ramp(t*.9+.08)*I+vec3(1.,.85,.7)*pow(1.-t,10.)*.5;c=c/(1.+c*.55);gl_FragColor=vec4(c,I*smoothstep(0.,.05,t)*smoothstep(1.,.88,t));}`
  }));
  disk.rotation.x = -1.32;
  halo = new THREE.Mesh(new THREE.RingGeometry(1.3, 5, 160, 1), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime;varying vec2 vP;${ramp}void main(){float r=length(vP),a=atan(vP.y,vP.x),t=clamp((r-1.3)/3.7,0.,1.);
    float ring=exp(-pow((r-1.4)/.05,2.))*(.9+.2*sin(uTime*2.));float arc=pow(1.-t,3.)*(.12+.88*pow(abs(sin(a)),1.3))*(.8+.2*sin(a*5.+uTime));float I=ring+arc*.8;vec3 c=ramp(t*.7+.05)*I;gl_FragColor=vec4(c/(1.+c*.5),I*.8);}`
  }));
  glowSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .35 }));
  glowSpr.scale.setScalar(20);
  if (!gargPass && !post) { hole.add(bhCore, disk, halo, glowSpr); }
  if (post) { horizonOccluder.visible = false; }
  hole.position.copy(V.bh); hole.scale.setScalar(BHS);

  // Asteroid belt orbiting around Gargantua
  const rg = new THREE.IcosahedronGeometry(1, 2), pp = rg.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pp.count; i++) {
    v.fromBufferAttribute(pp, i);
    const k = 1 + (Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 3.7) * .22) + Math.sin(v.x * 9 + v.z * 7) * .05;
    pp.setXYZ(i, v.x * k * 1.15, v.y * k * .8, v.z * k);
  }
  rg.computeVertexNormals();
  rocks = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: post ? 0xb3aca4 : 0x8a9599, roughness: .95, metalness: .06, flatShading: true }), 36);
  rocks.frustumCulled = false;
  rocks.userData.r = Array.from({ length: 36 }, () => ({
    rad: 18 + Math.pow(Math.random(), .8) * 22, a: Math.random() * 6.283, sp: .035 + Math.random() * .05,
    y: (Math.random() - .5) * 2.6, s: .06 + Math.pow(Math.random(), 3.5) * .38,
    ax: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(), rs: .2 + Math.random() * .6
  }));
  belt = new THREE.Group(); belt.rotation.set(.32, 0, .18); belt.add(rocks); scene.add(belt);
  const sun = new THREE.PointLight(0xffd6a8, 260, 90, 2); scene.add(sun); belt.userData.sun = sun;
  scene.add(new THREE.HemisphereLight(0x5577bb, 0x120a06, .35));

  // Comets (3-slot pool)
  for (let k = 0; k < 3; k++) comets.push(mkComet());
  constel = new THREE.Group(); scene.add(constel);
  addEventListener('resize', resize); resize();
}

function disposeScene() {
  run = false;
  closeModels();
  try {
    if (post && typeof post.dispose === 'function') post.dispose();
    if (gargPass && typeof gargPass.dispose === 'function') gargPass.dispose();
    if (scene) {
      scene.traverse(obj => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => m && typeof m.dispose === 'function' && m.dispose());
        }
      });
    }
    if (renderer) renderer.dispose();
  } catch (e) {}
}
addEventListener('pagehide', disposeScene);

function mkComet() {
  const N = 150, aT = new Float32Array(N), aK = new Float32Array(N), rnd = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { aT[i] = i === 0 ? 0 : Math.pow(Math.random(), 1.5); aK[i] = i < 80 ? 0 : 1; rnd.set([Math.random(), Math.random(), Math.random()], i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  g.setAttribute('aK', new THREE.BufferAttribute(aK, 1)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { uPx: U.uPx, uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uLen: { value: 9 }, uA: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 uHead,uDir;uniform float uLen,uPx;attribute float aT,aK;attribute vec3 aRnd;varying float vT,vK;void main(){vec3 side=normalize(cross(uDir,vec3(0.,1.,.3))),up=cross(uDir,side);float sp=aT*(aK<.5?.22:.8);
    vec3 p=uHead-uDir*aT*uLen*(aK<.5?1.:.75)+side*(aRnd.x-.5)*sp+up*(aRnd.y-.5)*sp+side*aK*aT*aT*uLen*.1;vec4 mv=viewMatrix*vec4(p,1.);vT=aT;vK=aK;
    float sz=aT<.001?1.9:mix(.42,.07,aT);gl_PointSize=clamp(sz*uPx/-mv.z*(aK<.5?1.:1.35)*(.7+.6*aRnd.z),1.,48.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uA;varying float vT,vK;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=pow(1.-d,2.)*pow(1.-vT,1.7)*uA;vec3 ion=mix(vec3(.9,.97,1.),vec3(.25,.5,1.),vT),dust=mix(vec3(1.,.95,.8),vec3(.9,.55,.25),vT);gl_FragColor=vec4((vK<.5?ion:dust)*a*1.4,a);}`
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.visible = false; scene.add(p);
  return { p, m, head: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 0, age: 0, life: 0, wait: 4 + Math.random() * 8 };
}
function stepComets(dt) {
  for (const c of comets) {
    if (!c.p.visible) {
      c.wait -= dt;
      if (c.wait <= 0 && route !== 'stack') {
        const s = Math.random() < .5 ? -1 : 1;
        c.head.set(-s * 48, -8 + Math.random() * 24, -70 + Math.random() * 45);
        c.dir.set(s, -.18 + (Math.random() - .5) * .35, .12 + Math.random() * .1).normalize();
        c.speed = 11 + Math.random() * 7; c.life = 96 / c.speed; c.age = 0; c.m.uniforms.uLen.value = 7 + Math.random() * 5; c.p.visible = true;
      }
      continue;
    }
    c.age += dt; c.head.addScaledVector(c.dir, c.speed * dt);
    const k = c.age / c.life;
    c.m.uniforms.uHead.value.copy(c.head); c.m.uniforms.uDir.value.copy(c.dir);
    c.m.uniforms.uA.value = Math.min(1, k * 6, (1 - k) * 6) * (RM ? .5 : 1);
    if (k >= 1) { c.p.visible = false; c.wait = 7 + Math.random() * 12; }
  }
}
const _o = new THREE.Object3D(), _p = new THREE.Vector3();
function stepRocks() {
  const R = rocks.userData.r, t = U.uTime.value;
  belt.position.copy(hole.position); belt.userData.sun.position.copy(hole.position);
  belt.scale.setScalar(hole.scale.x / BHS);
  for (let i = 0; i < R.length; i++) {
    const r = R[i], a = r.a + t * r.sp;
    _o.position.set(Math.cos(a) * r.rad, r.y + Math.sin(a * 2 + i) * .3, Math.sin(a) * r.rad);
    _o.scale.setScalar(r.s); _o.quaternion.setFromAxisAngle(r.ax, t * r.rs + i);
    _o.updateMatrix(); rocks.setMatrixAt(i, _o.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
}

/* constellations: one cluster per domain; every star is a challenge */
function buildConstellations() {
  if (!renderer || !S.problems.length) return;
  if (constelPts) { constel.remove(constelPts, constelLines); constelPts.geometry.dispose(); constelLines.geometry.dispose(); }
  const byD = new Map();
  S.problems.forEach(p => { const d = p.domain || 'Other'; (byD.get(d) || byD.set(d, []).get(d)).push(p); });
  domains = [...byD.keys()];
  const N = S.problems.length, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N);
  hl = new Float32Array(N); meta = []; const lines = []; let k = 0, s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  domains.forEach((d, di) => {
    const ang = di / domains.length * 6.283 + .4, cx = Math.cos(ang) * 27, cy = Math.sin(ang * 1.3) * 11, cz = -30 + Math.sin(ang) * 10;
    const hue = new THREE.Color().setHSL(.55 + di * .065, .65, .78), prev = [], first = k;
    byD.get(d).forEach(p => {
      const x = cx + (rnd() - .5) * 11, y = cy + (rnd() - .5) * 8, z = cz + (rnd() - .5) * 6;
      pos.set([x, y, z], k * 3); col.set([hue.r, hue.g, hue.b], k * 3); siz[k] = .3 + rnd() * .25;
      meta.push({ id: p.id, d, t: p.title, code: p.code });
      (prev.length > 2 && rnd() < .3 ? [prev[prev.length - 1], prev[prev.length - 3]] : prev.slice(-1))
        .forEach(q => lines.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2], x, y, z));
      prev.push(k); k++;
    });
    domains[di] = { name: d, c: new THREE.Vector3(cx, cy, cz), a: first, b: k };
  });
  constelPts = mkPoints(pos, col, siz, hl, 1, 0, 1); constelPts.renderOrder = 1; constel.add(constelPts);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  constelLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9ed0ff, transparent: true, opacity: 0, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  constelLines.renderOrder = 1;
  constel.add(constelLines);
  scr = meta.map(() => ({ x: 0, y: 0, v: false }));
  const L = $('#labels');
  if (L) L.innerHTML = domains.map((d, i) => `<button class="clabel" data-dom="${esc(d.name)}" data-i="${i}" tabindex="-1">${esc(d.name)}</button>`).join('');
}
function setHl(fn) { if (!hl || !constelPts) return; for (let i = 0; i < hl.length; i++) hl[i] = fn(i); constelPts.geometry.attributes.aHi.needsUpdate = true; }
const hlIds = ids => setHl(i => ids.has(meta[i].id) ? 1 : 0);

/* ───────── loop, camera, 6-shot Gargantua intro ───────── */
let pr = 1, maxPr = 1, ema = 1 / 60, frames = 0, lastDrop = 0, last = performance.now();
let mx = 0, my = 0, smx = 0, smy = 0, run = true, route = 'home', scrollP = 0, hover = -1;
let ptr = { x: -9, y: -9 }, modalOpen = false, skipFrame = false;
const INTRO = { on: false, t: 0, D: window.Gargantua ? window.Gargantua.DURATION : 14.5, phase: 'play', bt: 0, bd: 1, track: null, ui: false, rs: 1.2 };
const POSE = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 55, roll: 0, exp: 1, bloom: .5 });
const poseNow = POSE(), poseFrom = POSE(), poseTo = POSE(), EX = { exp: 1, bloom: .5 };
const KF = [
  { t: 0, p: [4.6, .9, 6.6], l: [0, 0, 0], f: 72 },
  { t: 2.6, p: [3.4, .75, 4.9], l: [0, 0, 0], f: 78 },
  { t: 6.3, p: [0, 2.2, 17], l: [3.5, .3, -8], f: 54 },
  { t: 9.2, p: [0, 1.5, 16], l: [3, .5, -14], f: 55 }
];

function resize() {
  if (!renderer || !camera) return;
  const w = innerWidth, h = innerHeight;
  maxPr = Math.min(devicePixelRatio || 1, post ? post.preset.maxPr : (w < 820 ? 1.0 : 1.25));
  if (document.body.classList.contains('calm')) maxPr = Math.min(maxPr, .8);
  if (!pr || pr > maxPr) pr = maxPr;
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  if (post) post.setSize(w, h, pr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  U.uAspect.value = w / h;
  U.uPx.value = h * pr / (2 * Math.tan(camera.fov * Math.PI / 360));
}

function setFov(f) {
  if (Math.abs(camera.fov - f) > .01) {
    camera.fov = f; camera.updateProjectionMatrix();
    U.uPx.value = innerHeight * pr / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
}

function revealUI() {
  if (INTRO.ui) return;
  INTRO.ui = true;
  document.body.classList.remove('intro');
  document.body.classList.add('intro-done');
  splitAll();
}

function navPose(o) {
  const home = route === 'home', sc = scrollP * 12;
  o.pos.set(V.cam.x + smx * 1.4, V.cam.y - smy * .9 + (home ? scrollP * 2.2 : 0), V.cam.z - (home ? sc : 0));
  o.look.copy(V.look); o.fov = 55; o.roll = 0; o.exp = document.body.classList.contains('calm') ? .96 : 1.06; o.bloom = .34;
  return o;
}

function applyRoll(r) { if (Math.abs(r) > 1e-4) camera.rotateZ(r * Math.PI / 180); }

function gargShotMeta(t) {
  if (t < 1.9) return { code: 'A', label: 'Approach', caption: 'Falling toward Gargantua' };
  if (t < 3.9) return { code: 'B', label: 'Event Horizon', caption: 'Everything bends toward the dark' };
  return { code: 'C', label: 'BuildersFrame', caption: 'Real problems. Real builders.' };
}

/* Title letters are pulled into the hole: staggered spiral, radial spaghettification, then hidden behind the shadow (CSS mask --hr) */
let introFall = null;
const clamp01 = x => Math.min(1, Math.max(0, x));
function introTextPrep() {
  const t = $('#introTitle'); if (!t) return;
  const cx = innerWidth / 2, cy = innerHeight / 2, spans = [...t.children];
  introFall = { w: innerWidth, h: innerHeight, spans, items: spans.map(sp => { const b = sp.getBoundingClientRect(); return { dx: b.left + b.width / 2 - cx, dy: b.top + b.height / 2 - cy }; }) };
}
function introText(tt, hr) {
  if (!introFall || introFall.w !== innerWidth || introFall.h !== innerHeight) introTextPrep();
  const F = introFall; if (!F) return;
  $('#introTitle').style.setProperty('--hr', hr.toFixed(1) + 'px');
  $('#introSub').classList.toggle('on', tt > 1.0 && tt < 2.9);
  F.spans.forEach((sp, i) => {
    const o = F.items[i];
    const appear = clamp01((tt - .35 - i * .04) / .6), fall = clamp01((tt - 1.8 - i * .05) / 1.5), e = fall * fall * fall;
    const r0 = Math.hypot(o.dx, o.dy), a0 = Math.atan2(o.dy, o.dx), r = r0 * (1 - e), a = a0 + e * 2.4 * (o.dx >= 0 ? 1 : -1);
    const x = Math.cos(a) * r - o.dx, y = Math.sin(a) * r * .9 - o.dy, deg = a * 57.2958;
    sp.style.opacity = (appear * (1 - clamp01((fall - .88) / .12))).toFixed(3);
    sp.style.filter = `blur(${((1 - appear) * 12 + e * 2.5).toFixed(1)}px)`;
    sp.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${deg.toFixed(1)}deg) scale(${(1 + e * 5).toFixed(2)},${(1 - e * .75).toFixed(2)}) rotate(${(-deg).toFixed(1)}deg)`;
  });
}
function holeShadowPx() {
  const d = camera.position.distanceTo(hole.position);
  return 2.6 * INTRO.rs / d * (innerHeight / 2) / Math.tan(camera.fov * Math.PI / 360) * .94;
}

function kfAt(t) {
  let i = 0; while (i < KF.length - 2 && t > KF[i + 1].t) i++;
  const a = KF[i], b = KF[i + 1], k = sstep(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))), L = (x, y) => x + (y - x) * k;
  return { p: a.p.map((v, j) => L(v, b.p[j])), l: a.l.map((v, j) => L(v, b.l[j])), f: L(a.f, b.f) };
}

function syncShotHud(metaShot) {
  const pill = $('#shotPill'), cap = $('#shotCap');
  if (!metaShot) return;
  if (pill) pill.textContent = `${metaShot.code || 'A'} · ${metaShot.label || 'Deep Space'}`;
  if (cap) cap.textContent = metaShot.caption || '';
}

function startIntro() {
  if (!renderer) return;
  clearTimeout(introHideTimer);
  INTRO.on = true; INTRO.t = 0; INTRO.phase = 'play'; INTRO.ui = false;
  document.body.classList.remove('intro-done');
  document.body.classList.add('intro');
  const I = $('#intro'); I.classList.remove('clear', 'out'); I.hidden = false;
  $('#skip').hidden = false;
  if (post && window.Gargantua) {
    const G = window.Gargantua;
    INTRO.D = G.DURATION;
    hole.position.copy(V.bh); hole.scale.setScalar(BHS * (route === 'home' ? 1 : .8));
    INTRO.rs = hole.scale.x * G.RS_K;
    INTRO.track = G.introTrack(_v.copy(V.cam).sub(V.bh).divideScalar(INTRO.rs).toArray(), _w.copy(V.look).sub(V.bh).divideScalar(INTRO.rs).toArray(), 55);
    syncShotHud(gargShotMeta(0));
  } else {
    INTRO.D = gargCam && typeof gargCam.getIntroDuration === 'function' ? gargCam.getIntroDuration() : 9.2;
    hole.position.set(0, 0, 0); hole.scale.setScalar(BHS * 1.1);
    if (gargCam && typeof gargCam.startIntro === 'function') {
      gargCam.startIntro();
      if (typeof gargCam.getShotMeta === 'function') syncShotHud(gargCam.getShotMeta(0));
    }
  }
  const t = $('#introTitle');
  t.innerHTML = ''; t.classList.remove('on');
  $('#introSub').classList.remove('on');
  t.classList.add('js'); introFall = null;
  [...'BUILDERSFRAME'].forEach((ch, i) => {
    const s = document.createElement('span'); s.textContent = ch; s.style.setProperty('--i', i); t.appendChild(s);
  });
  requestAnimationFrame(introTextPrep);
}

let introHideTimer = null;
function finishIntro() {
  INTRO.on = false;
  try { sessionStorage.setItem('bf.intro', '1'); } catch (e) {}
  setFov(55); resize(); revealUI();
  const I = $('#intro'); I.classList.add('out');
  clearTimeout(introHideTimer);
  introHideTimer = setTimeout(() => { I.hidden = true; I.classList.remove('out', 'clear'); }, 1200);
}

function endIntro(fast) {
  if (!INTRO.on) return;
  if (post && window.Gargantua) {
    revealUI(); $('#intro').classList.add('clear'); $('#skip').hidden = true;
    if (INTRO.phase === 'play') {
      poseFrom.pos.copy(camera.position); poseFrom.look.copy(poseNow.look); poseFrom.fov = camera.fov;
      poseFrom.roll = poseNow.roll; poseFrom.exp = EX.exp; poseFrom.bloom = EX.bloom;
      INTRO.phase = 'blend'; INTRO.bt = 0; INTRO.bd = fast ? 1.5 : .9;
      if (INTRO.t < .3) INTRO.bd = .01;
    }
    return;
  }
  INTRO.on = false;
  if (gargCam && typeof gargCam.skipIntro === 'function') gargCam.skipIntro();
  try { sessionStorage.setItem('bf.intro', '1'); } catch (e) {}
  camera.fov = 55; camera.updateProjectionMatrix(); resize();
  document.body.classList.remove('intro');
  document.body.classList.add('intro-done');
  $('#introTitle')?.classList.remove('on');
  $('#introSub')?.classList.remove('on');
  $('#intro').classList.add('out');
  clearTimeout(introHideTimer);
  introHideTimer = setTimeout(() => { $('#intro').hidden = true; $('#intro').classList.remove('out'); }, 650);
  splitAll();
}

function project(v, o) {
  _p.copy(v).project(camera);
  o.x = (_p.x * .5 + .5) * innerWidth; o.y = (-_p.y * .5 + .5) * innerHeight;
  o.v = _p.z < 1 && _p.z > -1 && Math.abs(_p.x) < 1.15 && Math.abs(_p.y) < 1.15;
  return o;
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), diskN = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);

function tick(now) {
  if (!run) return;
  requestAnimationFrame(tick);
  if (contextLost) return;
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const calm = document.body.classList.contains('calm');
  const sp = RM ? .15 : calm ? .35 : 1;

  ema += (dt - ema) * .08;
  if (++frames > 120 && frames % 45 === 0) {
    if (ema > 1 / 38) {
      if (post) {
        if (pr > 1.0) {
          pr = Math.max(1.0, pr - .15); lastDrop = now; resize();
        } else if (ema > 1 / 30 && pr <= 1.05 && post.degrade(pr, innerWidth, innerHeight)) {
          maxPr = Math.min(maxPr, post.preset.maxPr); pr = Math.min(pr + .2, maxPr); resize();
        }
      } else if (gargPass && qualityTier === 'high') { setGargantuaQuality('medium'); lastDrop = now; }
      else if (gargPass && qualityTier === 'medium' && ema > 1 / 32) { setGargantuaQuality('low'); lastDrop = now; }
      else if (pr > 1.0) { pr = Math.max(1.0, pr - .15); lastDrop = now; resize(); }
    } else if (ema < 1 / 52 && now - lastDrop > 3500 && !calm && !RM) {
      if (pr < maxPr) { pr = Math.min(maxPr, pr + .15); resize(); }
      else if (gargPass && qualityTier === 'low' && innerWidth >= 760) setGargantuaQuality('medium');
      else if (gargPass && qualityTier === 'medium' && innerWidth >= 1080) setGargantuaQuality('high');
    }
  }
  if (modalOpen && (skipFrame = !skipFrame)) return;

  U.uTime.value += dt * sp;
  const k = 1 - Math.exp(-dt * 1.6);
  smx += (mx - smx) * k; smy += (my - smy) * k;

  let shotExposure = 1.08, diskTilt = null;
  if (post && window.Gargantua) {
    if (INTRO.on) {
      const G = window.Gargantua, rsW = hole.scale.x * G.RS_K; INTRO.rs = rsW; hole.position.copy(V.bh);
      if (INTRO.phase === 'play') {
        INTRO.t += dt;
        const f = G.sample(INTRO.track, Math.min(INTRO.t, INTRO.D)), par = 0;
        camera.position.set(V.bh.x + f.p[0] * rsW, V.bh.y + f.p[1] * rsW, V.bh.z + f.p[2] * rsW);
        poseNow.look.set(V.bh.x + (f.l[0] + smx * .5 * par) * rsW, V.bh.y + (f.l[1] - smy * .35 * par) * rsW, V.bh.z + f.l[2] * rsW);
        setFov(f.fov); camera.lookAt(poseNow.look); poseNow.roll = f.roll; applyRoll(f.roll);
        const tt = INTRO.t, pulse = Math.exp(-Math.pow((tt - 3.3) / .45, 2));   // the hole "swallows" the last letters: brief flare
        EX.exp = f.exp * (1 + pulse * .14); EX.bloom = f.bloom + pulse * .35;
        syncShotHud(gargShotMeta(tt));
        introText(tt, holeShadowPx());
        $('#intro').style.setProperty('--fade', tt < .7 ? 1 - tt / .7 : 0);
        if (tt > 3.9) $('#intro').classList.add('clear');
        if (tt > INTRO.D - 1.4) revealUI();
        if (tt >= INTRO.D) endIntro();
      } else {
        INTRO.bt += dt / INTRO.bd; const m = sstep(Math.min(1, INTRO.bt)); navPose(poseTo);
        camera.position.lerpVectors(poseFrom.pos, poseTo.pos, m); _w.lerpVectors(poseFrom.look, poseTo.look, m);
        setFov(poseFrom.fov + (poseTo.fov - poseFrom.fov) * m); camera.lookAt(_w);
        applyRoll(poseFrom.roll * (1 - m));
        EX.exp = poseFrom.exp + (poseTo.exp - poseFrom.exp) * m;
        EX.bloom = poseFrom.bloom + (poseTo.bloom - poseFrom.bloom) * m;
        if (INTRO.bt >= 1) finishIntro();
      }
    } else {
      const ho = navPose(poseTo); _v.copy(ho.pos);
      camera.position.lerp(_v, 1 - Math.exp(-dt * 3.2)); camera.lookAt(V.look);
      EX.exp += (ho.exp - EX.exp) * k; EX.bloom += (ho.bloom - EX.bloom) * k;
      hole.position.lerp(V.bh, k);
      const bs = BHS * (route === 'home' ? 1 + scrollP * .55 : .8);
      hole.scale.setScalar(hole.scale.x + (bs - hole.scale.x) * k);
    }
    diskN.set(0, 0, 1).applyAxisAngle(AX, -1.32 + smy * .25).applyAxisAngle(AZ, smx * .06);
  } else if (gargCam && typeof gargCam.update === 'function') {
    const res = gargCam.update(dt, camera, V.bh, { mx: smx, my: smy, reducedMotion: RM, calm, route, scrollP, holeScale: BHS });
    if (res) {
      if (res.holePos) hole.position.copy(res.holePos);
      if (typeof res.holeScale === 'number') hole.scale.setScalar(res.holeScale);
      if (typeof res.exposure === 'number') shotExposure = res.exposure;
      if (res.diskTilt) diskTilt = res.diskTilt;
      if (INTRO.on) {
        INTRO.t = typeof gargCam.getIntroTime === 'function' ? gargCam.getIntroTime() : INTRO.t + dt;
        if (res.shotMeta) syncShotHud(res.shotMeta);
        const tt = INTRO.t;
        $('#introTitle').classList.toggle('on', tt > INTRO.D * 0.62);
        $('#introSub').classList.toggle('on', tt > INTRO.D * 0.74);
        $('#intro').style.setProperty('--fade', tt < 1.1 ? 1 - tt / 1.1 : 0);
        if (res.introEnded || (typeof gargCam.isIntroActive === 'function' && !gargCam.isIntroActive())) endIntro();
      }
    }
    U.uPx.value = innerHeight * pr / (2 * Math.tan(camera.fov * Math.PI / 360));
  } else if (INTRO.on) {
    INTRO.t += dt * 2;
    const f = kfAt(Math.min(INTRO.t, 9.2));
    camera.position.set(...f.p); camera.lookAt(...f.l);
    if (Math.abs(camera.fov - f.f) > .01) { camera.fov = f.f; camera.updateProjectionMatrix(); U.uPx.value = innerHeight * pr / (2 * Math.tan(camera.fov * Math.PI / 360)); }
    if (INTRO.t > 6.3) {
      const m = sstep(Math.min(1, (INTRO.t - 6.3) / 2.9));
      hole.position.lerpVectors(_v.set(0, 0, 0), V.bh, m);
      hole.scale.setScalar(BHS * (1.1 - .1 * m));
    }
    const tt = INTRO.t;
    $('#introTitle').classList.toggle('on', tt > 4.1);
    $('#introSub').classList.toggle('on', tt > 5.6);
    $('#intro').style.setProperty('--fade', tt < 1.2 ? 1 - tt / 1.2 : 0);
    if (tt > 9.2) endIntro();
  } else {
    const sc = scrollP * 12;
    _v.set(V.cam.x + smx * 1.4, V.cam.y - smy * .9 + (route === 'home' ? scrollP * 2.2 : 0), V.cam.z - (route === 'home' ? sc : 0));
    camera.position.lerp(_v, 1 - Math.exp(-dt * 3.2)); camera.lookAt(V.look);
    hole.position.lerp(V.bh, k);
    const bs = BHS * (route === 'home' ? 1 + scrollP * .55 : .8);
    hole.scale.setScalar(hole.scale.x + (bs - hole.scale.x) * k);
  }

  if (gargPass) {
    const rw = Math.max(1, innerWidth * pr), rh = Math.max(1, innerHeight * pr);
    if (typeof gargPass.updateFromCamera === 'function') {
      gargPass.updateFromCamera(camera, rw, rh, hole.position, hole.scale.x, {
        time: U.uTime.value, exposure: shotExposure, scatter: U.uScatter.value, diskTilt
      });
    }
    if (gargPass.uniforms) {
      if (gargPass.uniforms.uTime) gargPass.uniforms.uTime.value = U.uTime.value;
      if (gargPass.uniforms.uExposure) gargPass.uniforms.uExposure.value = shotExposure;
      if (gargPass.uniforms.uScatter) gargPass.uniforms.uScatter.value = U.uScatter.value;
    }
  } else {
    nebula.position.copy(camera.position); halo.quaternion.copy(camera.quaternion);
    disk.rotation.x = -1.32 + smy * .25; disk.rotation.z = smx * .3;
    glowSpr.material.opacity = (INTRO.on ? .16 : .32) + .05 * Math.sin(U.uTime.value * 1.3);
  }

  _v.copy(hole.position).project(camera); U.uBH.value.set(_v.x, _v.y);
  const bhOn = _v.z < 1;
  if (!post) {
    stars.material.uniforms.uLens.value = bhOn ? .014 * hole.scale.x / BHS : 0;
    galaxy.children[0].material.uniforms.uLens.value = bhOn ? .006 * hole.scale.x / BHS : 0;
  }
  const camHoleDist = camera.position.distanceTo(hole.position);
  const galTargetA = (gargPass ? .26 : .55) * (INTRO.on ? 0 : Math.min(1, Math.max(0, (camHoleDist - 12) / 10)));
  const galU = galaxy.children[0].material.uniforms.uA;
  galU.value += (galTargetA - galU.value) * Math.min(1, dt * 4);
  galaxy.visible = galU.value > 0.005;
  galaxy.rotation.y += dt * .012 * sp; stars.rotation.y += dt * .002 * sp;
  stepRocks(); stepComets(dt * sp);

  const gt = V.g || GDEF;
  constel.position.x += (gt[0] - constel.position.x) * k;
  constel.position.y += (gt[1] - constel.position.y) * k;
  constel.position.z += (gt[2] - constel.position.z) * k;
  constel.scale.setScalar(constel.scale.x + (gt[3] - constel.scale.x) * k);
  constel.updateMatrixWorld(true);

  const constelTarget = (route === 'challenges' && !S.skyMode) ? 0.14 : V.constelT;
  V.constel += (constelTarget - V.constel) * k;
  const cv = INTRO.on ? 0 : V.constel;
  if (constelLines) {
    constelLines.material.opacity = cv * .26 * (1 - Math.min(1, U.uScatter.value * 1.6));
    constelPts.material.uniforms.uA.value = INTRO.on ? 0 : .25 + V.constel * .75;
  }
  if (constelPts && !INTRO.on) updatePicking();
  if (post && window.Gargantua) {
    camera.updateMatrixWorld();
    post.render(scene, camera, {
      time: U.uTime.value, bh: hole.position, rs: hole.scale.x * window.Gargantua.RS_K,
      diskN, exposure: EX.exp, bloom: RM ? EX.bloom * .6 : EX.bloom, ring: .2
    });
  } else {
    renderer.render(scene, camera);
  }
}

/* Challenges Sky Mode fix: never show #labels clutter over default Challenges cards */
function updatePicking() {
  const skyActive = (route === 'home') || (route === 'challenges' && S.skyMode);
  const live = skyActive && !modalOpen && !aiOpen();
  const L = $('#labels');
  const activePicking = live && V.constel > .28;
  const showLabels = route === 'challenges' && S.skyMode && activePicking;
  if (L) L.classList.toggle('on', showLabels);
  if (!activePicking) { if (hover >= 0) setHover(-1); return; }

  let best = -1, bd = 26 * 26;
  const posAttr = constelPts.geometry.attributes.position;
  for (let i = 0; i < meta.length; i++) {
    const s = project(posAttr ? _v.fromBufferAttribute(posAttr, i).applyMatrix4(constel.matrixWorld) : _v, scr[i]);
    if (!s.v) continue;
    const d = (s.x - ptr.x) ** 2 + (s.y - ptr.y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  if (best !== hover) setHover(best);
  if (showLabels && L) {
    const kids = L.children;
    for (let i = 0; i < domains.length; i++) {
      const e = kids[i]; if (!e) continue;
      const s = project(_w.copy(domains[i].c).applyMatrix4(constel.matrixWorld), {});
      e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
      e.style.opacity = s.v ? 1 : 0;
      e.style.pointerEvents = s.v ? 'auto' : 'none';
    }
  }
  if (hover >= 0) {
    const t = $('#tip');
    const tx = Math.min(scr[hover].x + 16, innerWidth - 276), ty = Math.max(70, Math.min(scr[hover].y - 12, innerHeight - 130));
    t.style.transform = `translate(${tx}px,${ty}px)`;
  }
}

function setHover(i) {
  hover = i; const t = $('#tip'); document.body.classList.toggle('aim', i >= 0);
  if (i < 0) { t.classList.remove('on'); setHl(() => 0); return; }
  const m = meta[i];
  t.innerHTML = `<b>${esc(m.d)}</b><span>${esc(m.code)} · ${esc(m.t)}</span><i>Click to open this theme</i>`;
  t.classList.add('on'); setHl(j => j === i ? 1 : meta[j].d === m.d ? .35 : 0);
}

document.addEventListener('visibilitychange', () => {
  run = !document.hidden;
  if (run && renderer) { last = performance.now(); requestAnimationFrame(tick); }
});
addEventListener('wheel', () => { if (post && INTRO.on && INTRO.t > 1.2) endIntro(true); }, { passive: true });
addEventListener('touchmove', () => { if (post && INTRO.on && INTRO.t > 1.2) endIntro(true); }, { passive: true });
addEventListener('pointermove', e => {
  mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5;
  ptr.x = e.clientX; ptr.y = e.clientY;
}, { passive: true });

/* ───────── effects: click bursts, hyperspace, tilt, reveal, text ───────── */
function burst(x, y, big) {
  if (RM) return;
  const r = document.createElement('i'); r.className = 'pulse'; r.style.left = x + 'px'; r.style.top = y + 'px';
  document.body.appendChild(r); setTimeout(() => r.remove(), 800);
  const n = big ? 26 : 9;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'); s.className = 'spark'; s.style.left = x + 'px'; s.style.top = y + 'px';
    document.body.appendChild(s);
    const a = Math.random() * 6.283, d = (big ? 90 : 38) + Math.random() * (big ? 140 : 50);
    s.animate(
      [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }],
      { duration: 600 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.2,1)' }
    ).onfinish = () => s.remove();
  }
}
addEventListener('pointerdown', e => { if (!INTRO.on && !e.target.closest?.('#aiDrawer, #liveLoader')) burst(e.clientX, e.clientY, false); });
function jump() { if (RM) return; const j = $('#jump'); j.classList.remove('go'); void j.offsetWidth; j.classList.add('go'); }
function splitChars(node, ctr) {
  [...node.childNodes].forEach(n => {
    if (n.nodeType === 3) {
      const f = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach(w => {
        if (!w) return;
        if (/^\s+$/.test(w)) return f.appendChild(document.createTextNode(' '));
        const ws = document.createElement('span'); ws.className = 'w';
        [...w].forEach(ch => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; s.style.setProperty('--i', ctr.n++); ws.appendChild(s); });
        f.appendChild(ws);
      });
      n.replaceWith(f);
    } else if (n.nodeType === 1 && n.tagName !== 'BR') splitChars(n, ctr);
  });
}
function splitAll() { $$('.view:not([hidden]) :is(h1,h2):not(.split)').forEach(h => { h.classList.add('split'); h.setAttribute('aria-label', h.textContent); splitChars(h, { n: 0 }); }); }
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .05 }) : null;
function reveal(root = document) {
  const nodes = $$('.card:not(.seen),.beat:not(.seen),.col:not(.seen)', root);
  nodes.forEach((c, i) => {
    c.classList.add('seen');
    c.style.setProperty('--i', Math.min(i, 14));
  });
  const revealNow = () => {
    nodes.forEach(c => {
      if (c.classList.contains('in')) return;
      const r = c.getBoundingClientRect();
      if (!io || RM || (r.width > 0 && r.top < innerHeight * 1.15 && r.bottom > -80)) {
        c.classList.add('in');
        io && io.unobserve(c);
      } else {
        io.observe(c);
      }
    });
  };
  revealNow();
  requestAnimationFrame(revealNow);
}
addEventListener('scroll', () => {
  const h = document.documentElement.scrollHeight - innerHeight;
  scrollP = h > 20 ? Math.min(1, scrollY / h) : 0;
  $('#prog').style.transform = `scaleX(${scrollP})`;
  $('.bar').classList.toggle('scrolled', scrollY > 30);
  if (gargCam && typeof gargCam.setScrollProgress === 'function') gargCam.setScrollProgress(scrollP);
}, { passive: true });
document.addEventListener('pointermove', e => {
  const c = e.target.closest && e.target.closest('.card');
  if (c) {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%');
    c.style.setProperty('--rx', (.5 - y) * 7 + 'deg'); c.style.setProperty('--ry', (x - .5) * 9 + 'deg');
  }
  const m = e.target.closest && e.target.closest('.solid,.chip.cta');
  if (m) { const r = m.getBoundingClientRect(); m.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .12}px,${(e.clientY - r.top - r.height / 2) * .22}px)`; }
}, { passive: true });
document.addEventListener('pointerout', e => {
  const c = e.target.closest && e.target.closest('.card,.solid');
  if (c) { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); if (c.classList.contains('solid')) c.style.transform = ''; }
});

/* ───────── orbital live loader helper ───────── */
let activeAbort = null, loaderStepTimer = null, loaderHideTimer = null, loaderShownAt = 0;
const LOADER_MIN_DWELL_MS = 380;
function showLoader(title, steps) {
  cancelLoader();
  clearTimeout(loaderHideTimer); loaderHideTimer = null;
  activeAbort = new AbortController();
  const el = $('#liveLoader');
  if (!el) return activeAbort.signal;
  $('#loaderTitle').textContent = title || 'Scanning real-time web sources…';
  const stepList = Array.isArray(steps) && steps.length ? steps : ['Querying live public endpoints…'];
  let idx = 0;
  $('#loaderSteps').textContent = stepList[0];
  clearInterval(loaderStepTimer);
  if (stepList.length > 1) {
    loaderStepTimer = setInterval(() => {
      idx = (idx + 1) % stepList.length;
      const st = $('#loaderSteps'); if (st) st.textContent = stepList[idx];
    }, 1100);
  }
  loaderShownAt = performance.now();
  el.hidden = false; modalOpen = true;
  return activeAbort.signal;
}
function hideLoader(immediate = false) {
  const el = $('#liveLoader');
  const elapsed = performance.now() - loaderShownAt;
  if (!immediate && el && !el.hidden && elapsed < LOADER_MIN_DWELL_MS) {
    clearTimeout(loaderHideTimer);
    loaderHideTimer = setTimeout(() => hideLoader(true), LOADER_MIN_DWELL_MS - elapsed);
    return;
  }
  clearTimeout(loaderHideTimer); loaderHideTimer = null;
  clearInterval(loaderStepTimer); loaderStepTimer = null;
  activeAbort = null;
  if (el) el.hidden = true;
  modalOpen = !$('#detail').hidden || !$('#palette').hidden || !$('#help').hidden;
}
function cancelLoader() {
  if (activeAbort) { try { activeAbort.abort(); } catch (e) {} }
  hideLoader(true);
}

/* ───────── router & sky mode ───────── */
function setSkyMode(on) {
  S.skyMode = Boolean(on && route === 'challenges');
  document.body.classList.toggle('sky-mode', S.skyMode);
  const btn = $('#skyToggle');
  if (btn) {
    btn.setAttribute('aria-pressed', S.skyMode ? 'true' : 'false');
    btn.classList.toggle('on', S.skyMode);
    btn.textContent = S.skyMode ? 'Exit Sky Mode' : 'Explore Constellations';
  }
  if (!S.skyMode && route === 'challenges') { hover = -1; $('#tip')?.classList.remove('on'); }
}

function go() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home', [r, qs] = raw.split('?'), prev = route;
  route = VIEWS[r] ? r : 'home';
  const open = new URLSearchParams(qs || '').get('c');
  $$('.view').forEach(v => v.hidden = v.dataset.view !== route);
  $$('[data-route]').forEach(a => { const on = a.dataset.route === route; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  if (route !== 'challenges') setSkyMode(false);
  const v = VIEWS[route];
  if (renderer) { V.cam.set(...v.p); V.look.set(...v.l); V.bh.set(...v.bh); V.constelT = v.c; V.g = v.g || GDEF; }
  if (gargCam && typeof gargCam.setRoute === 'function') { gargCam.setRoute(route); gargCam.setScrollProgress(0); }
  pill(); scrollTo(0, 0); scrollP = 0;
  if (prev !== route) jump();
  render(); splitAll();
  document.title = (route === 'home' ? 'BuildersFrame' : route[0].toUpperCase() + route.slice(1) + ' · BuildersFrame');
  if (open && S.problems.length) setTimeout(() => openDetail('p', open), 400);
}
function pill() {
  const a = $('#menu a.on'), p = $('#menuPill');
  if (!a || !p) { if (p) p.style.width = 0; return; }
  p.style.width = a.offsetWidth + 'px'; p.style.transform = `translateX(${a.offsetLeft}px)`;
}
addEventListener('hashchange', go); addEventListener('resize', pill);
function goDomain(name, pid) {
  S.domain = name; S.q = ''; S.chLimit = 24; S.focus = pid || null; hover = -1; $('#tip')?.classList.remove('on');
  clearSearchWarn('#chSearchWarn');
  const chIn = $('#chSearch'); if (chIn) chIn.value = '';
  if (location.hash === '#/challenges') { setSkyMode(false); jump(); render(); } else location.hash = '#/challenges';
}

/* ───────── views ───────── */
const chip = (label, on, attr) => `<button type="button" class="chip" ${attr} aria-pressed="${on}">${esc(label)}</button>`;
const pCard = (p, x = {}) => {
  const canSave = Boolean(p.is_live_discovered && p.ephemeral && !p.saved_to_catalog);
  const tagName = canSave ? 'article' : 'button';
  const roleAttr = canSave ? ' role="button" tabindex="0"' : ' type="button"';
  const saveHtml = canSave
    ? `<button type="button" data-save-discovery="p:${esc(p.id)}">+ Save to Catalog</button>`
    : (p.saved_to_catalog ? '<span class="hot">Saved</span>' : '');
  return `<${tagName} class="card${S.focus === p.id ? ' flash' : ''}"${roleAttr} data-pid="${esc(p.id)}" ${x.grain ? `style="--gx:${(Math.random() - .5) * 360}px;--gy:${(Math.random() - .5) * 260}px"` : ''}>
  <span class="tag">${esc(p.domain)}${p.is_live_discovered ? ' <span class="live-badge">LIVE WEB</span>' : ''}</span>
  <h3>${esc(p.title)}</h3>
  <p>${esc(p.summary)}</p>
  <div class="meta">${p.difficulty ? `<span>${esc(p.difficulty)}</span>` : ''}<span>${esc(p.code)}</span>${p.matchPct != null ? `<span class="hot">${p.matchPct}% match</span>` : ''}${S.stack[p.id] ? `<span class="hot">${esc(S.stack[p.id])}</span>` : ''}${saveHtml}</div>
</${tagName}>`;
};

const daysLeft = h => { const t = Date.parse(h.registration_deadline); return isNaN(t) ? null : Math.ceil((t - Date.now()) / 864e5); };
function cityMatchesHack(h, city) {
  if (!city || city === 'All') return false;
  const c = city.toLowerCase();
  if (c === 'online') return String(h.format || '').toLowerCase().includes('online') || String(h.location || '').toLowerCase().includes('online');
  return [h.city, h.location, h.region, h.name, h.organizer].join(' ').toLowerCase().includes(c);
}
const hCard = h => {
  const d = daysLeft(h);
  const city = (S.city || 'All').trim();
  const distKm = (city !== 'All' && S.cityDistCity.toLowerCase() === city.toLowerCase() && S.cityDistMap.has(h.id))
    ? S.cityDistMap.get(h.id) : null;
  const nearMatch = city !== 'All' && cityMatchesHack(h, city);
  const onlineMatch = city !== 'All' && !nearMatch && String(h.format || '').toLowerCase().includes('online');
  let distTag = '';
  if (city !== 'All' && city.toLowerCase() !== 'online') {
    if (typeof distKm === 'number') {
      distTag = distKm <= 5
        ? `<span class="dist-tag">In ${esc(city)}</span>`
        : `<span class="dist-tag">~${Math.round(distKm)} km from ${esc(city)}</span>`;
    } else if (nearMatch) {
      distTag = `<span class="dist-tag">Near ${esc(city)}</span>`;
    } else if (onlineMatch) {
      distTag = `<span class="dist-tag">Online · open from ${esc(city)}</span>`;
    }
  } else if (onlineMatch) {
    distTag = `<span class="dist-tag">Online · open from ${esc(city)}</span>`;
  }
  const canSave = Boolean(h.is_live_discovered && h.ephemeral && !h.saved_to_catalog);
  const tagName = canSave ? 'article' : 'button';
  const roleAttr = canSave ? ' role="button" tabindex="0"' : ' type="button"';
  const saveHtml = canSave
    ? `<button type="button" data-save-discovery="h:${esc(h.id)}">+ Save to Catalog</button>`
    : (h.saved_to_catalog ? '<span class="hot">Saved</span>' : '');
  return `<${tagName} class="card"${roleAttr} data-hid="${esc(h.id)}">
    <span class="tag">${esc(h.badge || h.format)}${h.is_live_discovered ? ' <span class="live-badge">LIVE WEB</span>' : ''}</span>
    <h3>${esc(h.name)}</h3>
    <p>${esc(h.description)}</p>
    <div class="meta"><span>${esc(h.format)}</span><span>${esc(h.city || h.region || 'Global')}</span>${distTag}${d == null ? '' : `<span>${d < 0 ? 'closed' : d + 'd left'}</span>`}${saveHtml}</div>
  </${tagName}>`;
};

function matchList() {
  const sel = [...S.skills].map(s => s.toLowerCase());
  return S.problems.map(p => {
    const sk = skillsOf(p).map(x => x.toLowerCase()), o = sk.filter(x => sel.includes(x)).length;
    return { ...p, matchPct: sk.length ? Math.round(o / sk.length * 100) : 0, o };
  }).filter(p => p.o).sort((a, b) => b.o - a.o || b.matchPct - a.matchPct).slice(0, 12);
}

function updateProbLiveBar(localCount) {
  const bar = $('#probLiveBar'), txt = $('#probLiveText'), btn = $('#discoverProbBtn');
  if (!bar || !txt || !btn) return;
  const q = S.q.trim();
  if (q.length >= 2) {
    bar.hidden = false;
    txt.textContent = localCount === 0
      ? `No local challenges matched “${q}”. Discover live real-world problems from public engineering sources.`
      : localCount < 4
        ? `Only ${localCount} local match${localCount === 1 ? '' : 'es'} for “${q}”. Pull more live web problems now.`
        : `Want fresh real-time problems beyond the local catalog for “${q}”?`;
    btn.textContent = `Search real-time web for “${q.slice(0, 28)}”`;
  } else {
    bar.hidden = true;
  }
}

function updateHackDiscoveryControls() {
  const btn = $('#discoverHackBtn'), st = $('#locStatus'), inp = $('#cityInput');
  const city = (S.city || 'All').trim();
  if (btn) btn.textContent = city && city !== 'All' ? `Search live hackathons in ${city}` : 'Search live hackathons';
  if (st) st.textContent = city && city !== 'All' ? `Hub: ${city}` : 'All hubs';
  if (inp && document.activeElement !== inp) inp.value = city === 'All' ? '' : city;
}

function render() {
  if (route === 'challenges') {
    const chIn = $('#chSearch'); if (chIn && document.activeElement !== chIn) chIn.value = S.q;
    const doms = ['All', ...new Set(S.problems.map(p => p.domain).filter(Boolean))];
    $('#domainChips').innerHTML = doms.map(d => chip(d, S.domain === d, `data-d="${esc(d)}"`)).join('');
    const q = S.q.trim().toLowerCase();
    const L = S.problems.filter(p =>
      (S.domain === 'All' || p.domain === S.domain) &&
      (!q || [p.title, p.code, p.domain, p.organization, p.summary, skillsOf(p).join(' ')].join(' ').toLowerCase().includes(q))
    );
    $('#chCount').innerHTML = `${L.length} of ${S.problems.length} challenges${S.domain !== 'All' ? ` in <b>${esc(S.domain)}</b>` : ''}${S.q ? ` · “${esc(S.q)}”` : ''} ${S.q || S.domain !== 'All' ? '<button type="button" class="chip" id="clrQ">Clear</button>' : ''}`;
    updateProbLiveBar(L.length);
    if (S.focus) {
      const fIdx = L.findIndex(p => p.id === S.focus);
      if (fIdx >= S.chLimit) S.chLimit = fIdx + 1;
    }
    const visibleCh = L.slice(0, S.chLimit);
    $('#chGrid').innerHTML = visibleCh.length
      ? visibleCh.map(p => pCard(p)).join('')
      : `<p class="empty">No local challenges match${S.q ? ` “${esc(S.q)}”` : ''}. Click <b>Search real-time web</b> above to discover fresh problems live.</p>`;
    const chMore = $('#chMore');
    if (chMore) {
      const rem = L.length - visibleCh.length;
      if (rem > 0) {
        chMore.hidden = false;
        chMore.innerHTML = `<button type="button" class="load-more-btn" id="chLoadMore">Show more challenges (${rem} remaining)</button>`;
      } else {
        chMore.hidden = true;
        chMore.innerHTML = '';
      }
    }
    if (V.constel && hl && S.skyMode) { const ids = new Set(L.map(p => p.id)); S.domain !== 'All' && hlIds(ids); }
    if (S.focus) setTimeout(() => { const c = $(`[data-pid="${CSS.escape(S.focus)}"]`); c && c.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); S.focus = null; }, 450);
  } else if (route === 'hackathons') {
    updateHackDiscoveryControls();
    const cityChips = $('#cityChips');
    if (cityChips) {
      cityChips.innerHTML = QUICK_CITIES.map(c => chip(c, S.city.toLowerCase() === c.toLowerCase(), `data-city="${esc(c)}"`)).join('');
    }
    const fm = ['All', ...new Set(S.hacks.map(h => h.format).filter(Boolean))];
    $('#fmtChips').innerHTML = fm.map(f => chip(f, S.fmt === f, `data-f="${esc(f)}"`)).join('');
    const key = h => { const d = daysLeft(h); return d == null ? 9e4 : d < 0 ? 5e4 - d : d; };
    const city = (S.city || 'All').trim();
    const hasDist = city !== 'All' && city.toLowerCase() !== 'online' && S.cityDistCity.toLowerCase() === city.toLowerCase();
    const getDist = h => (hasDist && S.cityDistMap.has(h.id)) ? S.cityDistMap.get(h.id) : null;
    const L = S.hacks
      .filter(h => {
        if (S.fmt !== 'All' && h.format !== S.fmt) return false;
        if (city === 'All') return true;
        if (cityMatchesHack(h, city)) return true;
        if (String(h.format || '').toLowerCase().includes('online')) return true;
        const dk = getDist(h);
        return typeof dk === 'number' && dk <= 650;
      })
      .sort((a, b) => {
        if (city !== 'All') {
          const ma = cityMatchesHack(a, city) ? 0 : 1, mb = cityMatchesHack(b, city) ? 0 : 1;
          if (ma !== mb) return ma - mb;
          const da = getDist(a), db = getDist(b);
          if (da != null && db != null && Math.abs(da - db) > 5) return da - db;
          if (da != null && db == null) return -1;
          if (db != null && da == null) return 1;
        }
        return key(a) - key(b);
      });
    const visibleHk = L.slice(0, S.hkLimit);
    $('#hkGrid').innerHTML = visibleHk.length
      ? visibleHk.map(hCard).join('')
      : `<p class="empty">No saved hackathons for <b>${esc(city)}</b> yet. Click <b>Search live hackathons in ${esc(city)}</b> above to pull upcoming events live.</p>`;
    const hkMore = $('#hkMore');
    if (hkMore) {
      const rem = L.length - visibleHk.length;
      if (rem > 0) {
        hkMore.hidden = false;
        hkMore.innerHTML = `<button type="button" class="load-more-btn" id="hkLoadMore">Show more hackathons (${rem} remaining)</button>`;
      } else {
        hkMore.hidden = true;
        hkMore.innerHTML = '';
      }
    }
  } else if (route === 'match') {
    const cnt = new Map(); S.problems.forEach(p => skillsOf(p).forEach(s => cnt.set(s, (cnt.get(s) || 0) + 1)));
    const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 28).map(x => x[0]);
    $('#skillChips').innerHTML = top.map(s => chip(s, S.skills.has(s), `data-s="${esc(s)}"`)).join('');
    renderMatch(false);
  } else if (route === 'stack') {
    renderStack();
  }
  reveal();
}

function renderMatch(grain) {
  const R = S.skills.size ? matchList() : null;
  $('#matchGrid').innerHTML = !R
    ? '<p class="empty">Select a few skills — the stars will scatter and reassemble into your matches.</p>'
    : R.length ? R.map(p => pCard(p, { grain })).join('') : '<p class="empty">No overlap yet — try adding more skills.</p>';
  if (R) hlIds(new Set(R.map(p => p.id))); else if (hl) setHl(() => 0);
  reveal();
}
let scattering = 0;
function onSkill(btn) {
  const s = btn.dataset.s; S.skills.has(s) ? S.skills.delete(s) : S.skills.add(s); btn.setAttribute('aria-pressed', S.skills.has(s));
  if (RM || !renderer) return renderMatch(false);
  const tok = ++scattering; $('#matchGrid').classList.add('busy');
  tween(U.uScatter.value, 1, 480, v => U.uScatter.value = v, () => {
    if (tok !== scattering) return;
    renderMatch(true); $('#matchGrid').classList.remove('busy');
    setTimeout(() => tween(1, 0, 1100, v => U.uScatter.value = v), 260);
  });
}

/* ───────── Stack Kanban + Drag-and-Drop ───────── */
function renderStack() {
  const items = Object.entries(S.stack).map(([id, st]) => [S.problems.find(p => p.id === id), st]).filter(x => x[0]);
  const done = items.filter(x => x[1] === 'accomplished').length;
  $('#stackSummary').innerHTML = items.length
    ? `<div class="bar2"><i style="width:${Math.round(done / items.length * 100)}%"></i></div><span>${done} of ${items.length} accomplished</span>`
    : '';
  $('#stackBoard').innerHTML = items.length ? STAGES.map(([k, t, d]) => {
    const L = items.filter(x => x[1] === k);
    return `<section class="col" data-stage="${k}">
      <header><h3>${t}<em>${L.length}</em></h3><p>${d}</p></header>
      ${L.map(([p]) => `<div class="scard" draggable="true" data-pid="${esc(p.id)}">
        <span class="drag-handle" aria-hidden="true" title="Drag to move column">⋮⋮</span>
        <button type="button" class="open" data-pid="${esc(p.id)}"><span class="tag">${esc(p.domain)}</span><b>${esc(p.title)}</b></button>
        <div class="mv">
          <button type="button" data-mv="${esc(p.id)}" data-dir="-1" aria-label="Move back" ${k === STAGES[0][0] ? 'disabled' : ''}>◀</button>
          <button type="button" data-mv="${esc(p.id)}" data-dir="1" aria-label="Move forward" ${k === STAGES[3][0] ? 'disabled' : ''}>▶</button>
          <button type="button" data-rm="${esc(p.id)}" aria-label="Remove">✕</button>
        </div>
      </div>`).join('') || '<p class="muted ph">Nothing here yet</p>'}
      <div class="col-drop-hint" aria-hidden="true">Drop here</div>
    </section>`;
  }).join('') : '<p class="empty">Your stack is empty. Open a challenge, pick a stage, and drag cards across columns here.</p>';
}

let dragPid = null;
const stackBoard = $('#stackBoard');
if (stackBoard) {
  stackBoard.addEventListener('dragstart', e => {
    const card = e.target.closest?.('.scard[data-pid]');
    if (!card) return;
    dragPid = card.dataset.pid;
    card.classList.add('dragging');
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragPid); }
  });
  stackBoard.addEventListener('dragend', () => {
    dragPid = null;
    $$('.scard.dragging', stackBoard).forEach(el => el.classList.remove('dragging'));
    $$('.col.drag-over', stackBoard).forEach(el => el.classList.remove('drag-over'));
  });
  stackBoard.addEventListener('dragover', e => {
    const col = e.target.closest?.('.col[data-stage]');
    if (!col) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    $$('.col.drag-over', stackBoard).forEach(el => { if (el !== col) el.classList.remove('drag-over'); });
    col.classList.add('drag-over');
  });
  stackBoard.addEventListener('dragleave', e => {
    const col = e.target.closest?.('.col[data-stage]');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drag-over');
  });
  stackBoard.addEventListener('drop', e => {
    const col = e.target.closest?.('.col[data-stage]');
    if (!col) return;
    e.preventDefault();
    col.classList.remove('drag-over');
    const pid = dragPid || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
    dragPid = null;
    const targetStage = col.dataset.stage;
    if (!pid || !targetStage || S.stack[pid] === targetStage) return;
    stackSet(pid, targetStage);
    renderStack(); reveal();
    const label = STAGES.find(x => x[0] === targetStage)?.[1] || targetStage;
    if (targetStage === 'accomplished') { burst(e.clientX, e.clientY, true); toast('Mission accomplished!'); }
    else toast(`Moved to ${label}`);
  });
}

/* ───────── real-time discovery, strict validation & GPS geolocation ───────── */
function clearSearchWarn(selector) {
  const el = $(selector);
  if (!el) return;
  el.hidden = true;
  el.innerHTML = '';
}
function showSearchWarn(selector, heading, message, suggestions, kind) {
  const el = $(selector);
  if (!el) return;
  const list = Array.isArray(suggestions) ? suggestions.filter(Boolean).slice(0, 6) : [];
  const chipsHtml = list.length
    ? `<div class="suggest-chips">${list.map(s => `<button type="button" data-suggest-kind="${esc(kind)}" data-suggest-val="${esc(s)}">${esc(s)}</button>`).join('')}</div>`
    : '';
  el.innerHTML = `<strong>${esc(heading || 'Search guidance')}</strong><div>${esc(message || 'Try a specific real-world engineering theme or city.')}</div>${chipsHtml}`;
  el.hidden = false;
}

async function discoverProblemsLive(opts = {}) {
  const q = S.q.trim() || $('#chSearch')?.value.trim() || '';
  if (q.length < 2) { toast('Type a theme or keyword first'); $('#chSearch')?.focus(); return; }
  clearSearchWarn('#chSearchWarn');
  const shouldSave = Boolean(opts.save);
  const signal = showLoader(`Discovering live “${q}” problems…`, [
    'Validating engineering query & intent…',
    'Querying public GitHub & OpenAlex engineering feeds…',
    'Filtering verified, relevant hackathon briefs…'
  ]);
  try {
    const res = await fetch('/api/discover/problems', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ query: q, domain: S.domain !== 'All' ? S.domain : null, limit: 8, save: shouldSave })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 || data.status === 'invalid_query') {
      showSearchWarn(
        '#chSearchWarn',
        'Invalid or off-topic query',
        data.message || 'Please enter a valid real-world engineering or hackathon topic.',
        data.suggestions,
        'problem'
      );
      toast(data.message || 'Enter a valid engineering theme to search live web sources');
      return;
    }
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    const found = Array.isArray(data.problems) ? data.problems : [];
    if (!found.length) {
      showSearchWarn(
        '#chSearchWarn',
        'No verified live matches found',
        data.message || `No verified real-world engineering problems matched “${q}”. Try refining your keywords or pick a suggested theme below.`,
        data.suggestions,
        'problem'
      );
      toast(`No verified live web problems matched “${q}”.`);
      return;
    }
    const byId = new Map(S.problems.map(p => [p.id, p]));
    let added = 0;
    found.forEach(p => {
      const prev = byId.get(p.id);
      const isSaved = Boolean(shouldSave || p.saved_to_catalog || (prev && prev.saved_to_catalog));
      const item = { ...p, is_live_discovered: true, ephemeral: !isSaved, saved_to_catalog: isSaved };
      if (!prev) { S.problems.unshift(item); byId.set(p.id, item); added++; }
      else Object.assign(prev, item);
    });
    S.chLimit = 24;
    if (renderer) buildConstellations();
    stats(); render();
    toast(`Discovered ${found.length} live problems (${shouldSave ? 'saved to catalog' : 'ephemeral — Save to Catalog on any card'}${added ? `, +${added} new` : ''})`);
  } catch (err) {
    if (err && err.name === 'AbortError') toast('Live search cancelled');
    else toast(err?.message || 'Live discovery temporarily unavailable');
  } finally {
    hideLoader();
  }
}

async function discoverHackathonsLive(opts = {}) {
  const city = (S.city && S.city !== 'All') ? S.city : ($('#cityInput')?.value.trim() || 'India');
  clearSearchWarn('#hkSearchWarn');
  const shouldSave = Boolean(opts.save);
  const signal = showLoader(`Scanning live hackathons in ${city}…`, [
    'Validating city / hackathon search query…',
    `Querying Devpost & public hackathon feeds for ${city}…`,
    'Filtering verified upcoming deadlines & formats…'
  ]);
  try {
    const res = await fetch('/api/discover/hackathons', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ city, query: city, limit: 8, save: shouldSave })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 400 || data.status === 'invalid_query') {
      showSearchWarn(
        '#hkSearchWarn',
        'Invalid city or hackathon query',
        data.message || 'Please enter a valid city, region, or hackathon topic.',
        data.suggestions,
        'hackathon'
      );
      toast(data.message || 'Enter a valid city or topic for live hackathon search');
      return;
    }
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    const found = Array.isArray(data.hackathons) ? data.hackathons : [];
    if (!found.length) {
      showSearchWarn(
        '#hkSearchWarn',
        'No verified live hackathons found',
        data.message || `No verified upcoming hackathons matched “${city}”. Try a major hub or Online.`,
        data.suggestions,
        'hackathon'
      );
      toast(`No verified live hackathons found for ${city}.`);
      return;
    }
    const byId = new Map(S.hacks.map(h => [h.id, h]));
    let added = 0;
    found.forEach(h => {
      const prev = byId.get(h.id);
      const isSaved = Boolean(shouldSave || h.saved_to_catalog || (prev && prev.saved_to_catalog));
      const item = { ...h, is_live_discovered: h.is_live_discovered !== false, ephemeral: !isSaved, saved_to_catalog: isSaved };
      if (!prev) { S.hacks.unshift(item); byId.set(h.id, item); added++; }
      else Object.assign(prev, item);
    });
    S.hkLimit = 24;
    stats(); render();
    toast(`Found ${found.length} live hackathons for ${city} (${shouldSave ? 'saved to catalog' : 'ephemeral — Save to Catalog on any card'}${added ? `, +${added} new` : ''})`);
  } catch (err) {
    if (err && err.name === 'AbortError') toast('Hackathon scan cancelled');
    else toast(err?.message || 'Live hackathon search unavailable');
  } finally {
    hideLoader();
  }
}

async function saveDiscoveryItem(token, btnEl) {
  const [kind, ...rest] = String(token || '').split(':');
  const id = rest.join(':');
  if (!kind || !id) return;
  const item = kind === 'p' ? S.problems.find(x => x.id === id) : S.hacks.find(x => x.id === id);
  if (!item || item.saved_to_catalog) return;
  const prevLabel = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Saving…'; }
  try {
    const endpoint = kind === 'p' ? '/api/discover/problems' : '/api/discover/hackathons';
    const payload = kind === 'p'
      ? { query: (item.title || S.q || item.domain || 'engineering').slice(0, 100), domain: item.domain || null, limit: 8, save: true, problem: item }
      : { city: item.city || (S.city !== 'All' ? S.city : 'India'), query: (item.name || item.city || 'hackathon').slice(0, 80), limit: 8, save: true, hackathon: item };
    const res = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    item.saved_to_catalog = true;
    item.ephemeral = false;
    if (btnEl) btnEl.textContent = '✓ Saved';
    render();
    toast(`Saved “${(item.title || item.name || 'item').slice(0, 42)}” to catalog`);
  } catch (err) {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = prevLabel || '+ Save to Catalog'; }
    toast(err?.message || 'Could not save item to catalog');
  }
}

let citySyncToken = 0;
async function syncCityHackathons(city) {
  const c = (city || 'All').trim();
  const tok = ++citySyncToken;
  if (!c || c === 'All' || c.toLowerCase() === 'online') {
    S.cityDistCity = '';
    S.cityDistMap = new Map();
    return;
  }
  try {
    const res = await fetch(`/api/hackathons?city=${encodeURIComponent(c)}&sort=nearest&limit=150`);
    if (!res.ok || tok !== citySyncToken) return;
    const data = await res.json();
    if (tok !== citySyncToken || !Array.isArray(data.hackathons)) return;
    const distMap = new Map();
    data.hackathons.forEach(h => {
      if (typeof h.distance_km === 'number') distMap.set(h.id, h.distance_km);
    });
    S.cityDistCity = c;
    S.cityDistMap = distMap;
    if (route === 'hackathons') render();
  } catch (e) {}
}

async function detectMyLocation() {
  const btn = $('#gpsBtn'), st = $('#locStatus');
  if (!navigator.geolocation) { toast('Geolocation is not supported in this browser'); return; }
  if (btn) btn.classList.add('active');
  if (st) st.textContent = 'Locating…';
  navigator.geolocation.getCurrentPosition(
    async pos => {
      S.userCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      try {
        const res = await fetch(`/api/location/resolve?lat=${encodeURIComponent(pos.coords.latitude)}&lon=${encodeURIComponent(pos.coords.longitude)}`);
        const data = await res.json();
        if (data && data.city) {
          S.city = data.city;
          S.hkLimit = 24;
          clearSearchWarn('#hkSearchWarn');
          if (btn) btn.setAttribute('aria-pressed', 'true');
          if (st) st.textContent = `Near ${data.city}${data.state ? ', ' + data.state : ''}`;
          toast(`Location locked: ${data.city}`);
          render();
          syncCityHackathons(S.city);
        } else throw new Error('City lookup returned empty');
      } catch (e) {
        if (st) st.textContent = 'GPS unavailable';
        toast('Could not resolve city — pick a city chip or type manually');
      }
    },
    err => {
      if (btn) { btn.classList.remove('active'); btn.setAttribute('aria-pressed', 'false'); }
      if (st) st.textContent = 'All hubs';
      toast(err && err.code === 1 ? 'Location permission denied — pick a city below' : 'Could not detect GPS location');
    },
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
  );
}

function stats() {
  const t = { problems: S.problems.length, hacks: S.hacks.length, domains: new Set(S.problems.map(p => p.domain)).size };
  $$('[data-n]').forEach(el => {
    const to = t[el.dataset.n], t0 = performance.now();
    (function f(n) { const k = Math.min(1, (n - t0) / (RM ? 1 : 1200)); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0);
  });
}

/* ───────── detail modal with per-problem 3D model ───────── */
let lastFocus = null, viewer = null;
const ul = a => a.length ? `<ul>${a.map(x => `<li>${esc(typeof x === 'object' ? (x.title || x.name || x.url || JSON.stringify(x)) : x)}</li>`).join('')}</ul>` : '';
const links = a => a.map(x => { const u = safeUrl(typeof x === 'object' ? (x.url || x.href) : x); return u ? `<a class="lnk" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc((typeof x === 'object' && (x.title || x.label)) || u)}</a>` : ''; }).join('');

function openDetail(kind, id) {
  let h = '', probObj = null;
  if (kind === 'p') {
    const p = S.problems.find(x => x.id === id); if (!p) return;
    probObj = p; S.activeProblemId = p.id; S.activeHackathonId = null;
    const cur = S.stack[p.id];
    h = `<div id="dModel" class="model" aria-label="Interactive 3D model for ${esc(p.title)}"></div>
      <span class="tag">${esc(p.domain)} · ${esc(p.code)}${p.is_live_discovered ? ' <span class="live-badge">LIVE WEB</span>' : ''}</span>
      <h2 id="dTitle">${esc(p.title)}</h2>
      <p>${esc(p.summary)}</p>
      ${p.organization ? `<h4>Organization</h4><p>${esc(p.organization)}</p>` : ''}
      ${p.affected_group ? `<h4>Who it affects</h4><p>${esc(p.affected_group)}</p>` : ''}
      ${p.context ? `<h4>Context</h4><p>${esc(p.context)}</p>` : ''}
      ${skillsOf(p).length ? `<h4>Skills</h4><div class="meta">${skillsOf(p).map(s => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
      ${listOf(p.constraints).length ? `<h4>Constraints</h4>${ul(listOf(p.constraints))}` : ''}
      ${listOf(p.previous_prototypes).length ? `<h4>Prior art</h4>${ul(listOf(p.previous_prototypes))}` : ''}
      ${listOf(p.sources).length ? `<h4>Sources</h4>${links(listOf(p.sources))}` : ''}
      <h4>Track it in your stack</h4>
      <div class="chips" id="stageChips">${STAGES.map(([k, t]) => chip(t, cur === k, `data-stage="${k}" data-sid="${esc(p.id)}"`)).join('')}</div>
      <div class="actions">
        ${cur ? `<button type="button" class="chip" data-rm="${esc(p.id)}">Remove from stack</button>` : ''}
        ${p.is_live_discovered ? `<button type="button" data-save-discovery="p:${esc(p.id)}"${p.saved_to_catalog ? ' disabled' : ''}>${p.saved_to_catalog ? '✓ Saved to Catalog' : '+ Save to Catalog'}</button>` : ''}
        <button type="button" class="live-btn" data-ai-ask="${esc(p.id)}">Ask AI Copilot</button>
        <button type="button" class="chip" data-share="${esc(p.id)}">Copy link</button>
      </div>`;
  } else {
    const x = S.hacks.find(y => y.id === id); if (!x) return;
    S.activeHackathonId = x.id; S.activeProblemId = null;
    const d = daysLeft(x);
    h = `<span class="tag">${esc(x.badge || x.format)} · ${esc(x.format)}${x.is_live_discovered ? ' <span class="live-badge">LIVE WEB</span>' : ''}</span>
      <h2 id="dTitle">${esc(x.name)}</h2>
      <p>${esc(x.description)}</p>
      <h4>Organizer</h4><p>${esc(x.organizer)}</p>
      <h4>Where &amp; when</h4><p>${esc(x.location)} · ${esc(x.dates)}</p>
      ${x.registration_deadline ? `<h4>Registration deadline</h4><p>${esc(new Date(x.registration_deadline).toDateString())}${d == null ? '' : d < 0 ? ' (closed)' : ` — ${d} days left`}</p>` : ''}
      ${x.eligibility ? `<h4>Eligibility</h4><p>${esc(x.eligibility)}</p>` : ''}
      ${x.prize_pool ? `<h4>Prize pool</h4><p>${esc(x.prize_pool)}</p>` : ''}
      <div class="actions">
        ${safeUrl(x.official_url) ? `<a class="solid" href="${esc(safeUrl(x.official_url))}" target="_blank" rel="noopener noreferrer">Official site ↗</a>` : ''}
        ${x.is_live_discovered ? `<button type="button" data-save-discovery="h:${esc(x.id)}"${x.saved_to_catalog ? ' disabled' : ''}>${x.saved_to_catalog ? '✓ Saved to Catalog' : '+ Save to Catalog'}</button>` : ''}
        <button type="button" class="live-btn" data-ai-hack="${esc(x.id)}">Ask AI Copilot</button>
      </div>`;
  }
  closeModels();
  $('#dBody').innerHTML = h;
  lastFocus = document.activeElement;
  $('#detail').hidden = false; modalOpen = true;
  $('#dClose').focus();
  if (probObj && window.BFModels && typeof window.BFModels.mount === 'function') {
    const host = $('#dModel');
    viewer = window.BFModels.mount(host, probObj);
    if (host && viewer && viewer.label && !host.querySelector('.model-caption')) {
      const cap = document.createElement('div');
      cap.className = 'model-caption';
      cap.textContent = viewer.label;
      host.prepend(cap);
    }
  }
}
function closeModels() { if (viewer) { viewer.dispose(); viewer = null; } }
function closeAll() {
  closeModels();
  $('#detail').hidden = true; $('#palette').hidden = true; $('#help').hidden = true;
  closeAiDrawer(false);
  modalOpen = false;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

/* ───────── AI Mission Copilot Drawer ───────── */
const aiOpen = () => { const d = $('#aiDrawer'); return Boolean(d && !d.hidden); };
function renderAiStarters(customList) {
  const box = $('#aiStarters'); if (!box) return;
  const defaults = customList && customList.length ? customList : [
    S.activeProblemId ? 'Give me a 36-hour MVP plan & BOM for this challenge' : 'Suggest top hardware + AI challenges for a 4-person squad',
    `Show upcoming hackathons in ${S.city !== 'All' ? S.city : 'Chennai'}`,
    'Help me pick a high-impact Smart Agriculture or Clean Water problem'
  ];
  box.innerHTML = defaults.slice(0, 4).map(q => `<button type="button" data-ai-prompt="${esc(q)}">${esc(q)}</button>`).join('');
}

function formatInlineAi(escaped) {
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>');
}

function formatAiReply(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const out = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*(?:[•\-\*]|\d+[.)])\s+(.+)$/);
    const heading = !bullet && line.match(/^\s*#{1,3}\s+(.+)$/);
    if (bullet) {
      if (!inList) { out.push('<ul class="ai-list">'); inList = true; }
      out.push(`<li>${formatInlineAi(esc(bullet[1]))}</li>`);
    } else if (heading) {
      closeList();
      out.push(`<div class="ai-h">${formatInlineAi(esc(heading[1]))}</div>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p class="ai-p">${formatInlineAi(esc(line))}</p>`);
    }
  }
  closeList();
  return out.join('') || formatInlineAi(esc(text));
}

function appendAiMsg(role, text, extra = {}) {
  const feed = $('#aiFeed'); if (!feed) return null;
  const div = document.createElement('div');
  div.className = `ai-msg ${role}`;
  const bodyHtml = role === 'bot' ? formatAiReply(text) : esc(text).replace(/\r?\n/g, '<br>');
  let html = `<div>${bodyHtml}</div>`;
  const probs = Array.isArray(extra.suggested_problems) ? extra.suggested_problems : [];
  const hacks = Array.isArray(extra.suggested_hackathons) ? extra.suggested_hackathons : [];
  if (probs.length || hacks.length) {
    html += '<div class="ai-cards">';
    probs.slice(0, 4).forEach(p => {
      html += `<button type="button" class="ai-card-link" data-ai-open-p="${esc(p.id)}"><small>${esc(p.code || p.domain || 'Challenge')}</small><span>${esc(p.title)}</span></button>`;
    });
    hacks.slice(0, 3).forEach(h => {
      html += `<button type="button" class="ai-card-link" data-ai-open-h="${esc(h.id)}"><small>Hackathon · ${esc(h.city || h.format || '')}</small><span>${esc(h.name)}</span></button>`;
    });
    html += '</div>';
  }
  div.innerHTML = html;
  feed.appendChild(div);
  feed.scrollTop = feed.scrollHeight;
  return div;
}

async function loadAiProviders() {
  if (S.aiProvidersLoaded) return;
  const sel = $('#aiModelSelect'), badge = $('#aiEngineBadge'), note = $('#aiSetupNote');
  try {
    const res = await fetch('/api/ai-agent/providers');
    if (!res.ok) return;
    const data = await res.json();
    S.aiProvidersLoaded = true;
    const list = Array.isArray(data.providers) ? data.providers : [];
    if (sel) {
      const opts = ['<option value="auto">Auto (Best available)</option>'];
      let hasLocal = false;
      list.forEach(p => {
        const pid = String(p.id || p.provider || '').trim();
        if (!pid) return;
        if (pid === 'local_rag' || pid === 'local_rag_engine') hasLocal = true;
        const label = String(p.name || p.label || pid);
        const avail = Boolean(p.available ?? p.configured ?? p.ready ?? p.enabled);
        const models = Array.isArray(p.models) && p.models.length
          ? p.models
          : (p.default_model || p.model ? [p.default_model || p.model] : ['default']);
        models.forEach(m => {
          const mid = String(m || 'default');
          const shortM = mid.split('/').pop();
          const suffix = (pid === 'local_rag' || pid === 'local_rag_engine') ? '' : (avail ? ' ✓' : ' (key not set)');
          opts.push(`<option value="${esc(pid)}::${esc(mid)}">${esc(label)} · ${esc(shortM)}${esc(suffix)}</option>`);
        });
      });
      if (!hasLocal) opts.push('<option value="local_rag::local">Local RAG Engine</option>');
      sel.innerHTML = opts.join('');
    }
    const ap = String(data.active_provider || '');
    if (badge) {
      badge.textContent = (ap && ap !== 'local_rag' && ap !== 'local_rag_engine')
        ? `Live · ${ap}`.slice(0, 26)
        : 'Local RAG Engine';
    }
    if (note && data.setup_hint && (!ap || ap === 'local_rag' || ap === 'local_rag_engine')) {
      note.textContent = String(data.setup_hint);
      note.hidden = false;
    }
  } catch (e) {}
}

function openAiDrawer(prefillPrompt) {
  const d = $('#aiDrawer'); if (!d) return;
  if (!$('#detail').hidden) { closeModels(); $('#detail').hidden = true; }
  lastFocus = document.activeElement;
  d.hidden = false;
  loadAiProviders();
  if (!S.aiBooted) {
    S.aiBooted = true;
    appendAiMsg('bot', 'Welcome to AI Mission Copilot. Ask about any challenge architecture, BOM, skill-matched problems, or upcoming hackathons near your city.');
  }
  renderAiStarters();
  $('#aiInput')?.focus();
  if (prefillPrompt) sendAiMessage(prefillPrompt);
}

function closeAiDrawer(restoreFocus = true) {
  const d = $('#aiDrawer'); if (!d || d.hidden) return;
  d.hidden = true;
  if (restoreFocus && lastFocus && lastFocus.focus) lastFocus.focus();
}

async function sendAiMessage(rawText) {
  const msg = String(rawText || '').trim();
  if (!msg) return;
  const inp = $('#aiInput'), sendBtn = $('#aiSend'), sel = $('#aiModelSelect');
  const selVal = sel ? String(sel.value || 'auto') : 'auto';
  let provider = '', model = '';
  if (selVal && selVal !== 'auto') {
    const parts = selVal.split('::');
    provider = parts[0] || '';
    model = parts.slice(1).join('::') || '';
  }
  if (inp) inp.value = '';
  appendAiMsg('user', msg);
  const pending = appendAiMsg('bot', 'Thinking across catalog & hackathon telemetry…');
  if (sendBtn) sendBtn.disabled = true;
  try {
    const payload = {
      message: msg,
      history: S.aiHistory.slice(-6),
      context: {
        problem_id: S.activeProblemId || '',
        hackathon_id: S.activeHackathonId || '',
        city: S.city !== 'All' ? S.city : '',
        stack_ids: Object.keys(S.stack)
      }
    };
    if (provider) payload.provider = provider;
    if (model && model !== 'default' && model !== 'local') payload.model = model;
    const res = await fetch('/api/ai-agent/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    if (pending) pending.remove();
    const replyText = data.reply || 'Here is what I found in the catalog.';
    S.aiHistory.push({ role: 'user', content: msg }, { role: 'assistant', content: replyText });
    if (S.aiHistory.length > 12) S.aiHistory = S.aiHistory.slice(-12);
    const badge = $('#aiEngineBadge'), note = $('#aiSetupNote');
    if (badge) {
      if (data.engine === 'live_llm') {
        const provLabel = data.provider ? String(data.provider) : 'LLM';
        const modShort = data.model ? ` · ${String(data.model).split('/').pop()}` : '';
        badge.textContent = `Live ${provLabel}${modShort}`.slice(0, 28);
      } else {
        badge.textContent = 'Local RAG Engine';
      }
    }
    if (note) {
      if (data.engine === 'local_rag_engine' && data.setup_hint) {
        note.textContent = String(data.setup_hint);
        note.hidden = false;
      } else {
        note.hidden = true;
        note.textContent = '';
      }
    }
    appendAiMsg('bot', replyText, {
      suggested_problems: data.suggested_problems,
      suggested_hackathons: data.suggested_hackathons
    });
    if (Array.isArray(data.follow_ups) && data.follow_ups.length) renderAiStarters(data.follow_ups);
  } catch (err) {
    if (pending) pending.remove();
    appendAiMsg('bot', `Could not reach AI Copilot (${err?.message || 'network error'}). Please try again.`);
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    inp?.focus();
  }
}

/* ───────── palette & dock shortcuts ───────── */
let pal = [], palI = 0;
function openPalette() { lastFocus = document.activeElement; $('#palette').hidden = false; modalOpen = true; $('#palInput').value = ''; palList(); $('#palInput').focus(); }
function palList() {
  const q = $('#palInput').value.trim().toLowerCase();
  const P = S.problems.filter(p => !q || [p.title, p.code, p.domain, p.organization].join(' ').toLowerCase().includes(q)).slice(0, 12).map(p => ({ k: 'p', id: p.id, t: p.title, s: p.code }));
  const H = S.hacks.filter(h => !q || [h.name, h.organizer, h.city, h.location].join(' ').toLowerCase().includes(q)).slice(0, 6).map(h => ({ k: 'h', id: h.id, t: h.name, s: 'Hackathon' }));
  pal = [...P, ...H]; palI = 0; paint();
}
const paint = () => { $('#palList').innerHTML = pal.length ? pal.map((x, i) => `<li><button type="button" data-i="${i}" class="${i === palI ? 'on' : ''}"><small>${esc(x.s)}</small>${esc(x.t)}</button></li>`).join('') : '<li class="empty" style="padding:16px">No results</li>'; };
const pick = i => { const x = pal[i]; if (!x) return; closeAll(); openDetail(x.k, x.id); };

const ACTIONS = {
  search: openPalette,
  ai: () => openAiDrawer(),
  random() {
    if (!S.problems.length) return;
    const p = S.problems[Math.floor(Math.random() * S.problems.length)];
    closeAll(); S.domain = p.domain; goDomain(p.domain, p.id);
    setTimeout(() => openDetail('p', p.id), 700);
    toast('Random mission: ' + p.domain);
  },
  intro() { closeAll(); location.hash = '#/'; startIntro(); },
  full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); },
  calm() {
    const on = document.body.classList.toggle('calm');
    RM = on || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (gargPass) setGargantuaQuality(on ? 'low' : 'high');
    resize(); toast(on ? 'Calm mode on — lighter, slower motion' : 'Full motion restored');
  },
  help() { lastFocus = document.activeElement; $('#help').hidden = false; modalOpen = true; $('#hClose').focus(); }
};

/* ───────── events ───────── */
document.addEventListener('click', e => {
  if (e.target === $('#aiDrawer')) return closeAiDrawer();
  const t = e.target.closest('button,a,[data-pid],[data-hid]');
  if (!t) {
    if (e.target.classList.contains('overlay')) closeAll();
    else if (hover >= 0 && !INTRO.on) { const m = meta[hover]; burst(e.clientX, e.clientY, true); goDomain(m.d, m.id); }
    return;
  }
  if (t.id === 'themeToggle') {
    applyTheme(S.theme === 'light' ? 'dark' : 'light');
    toast(S.theme === 'light' ? 'Warm Ivory light theme' : 'Obsidian Cosmos dark theme');
    return;
  }
  if (t.id === 'chLoadMore') { S.chLimit += 24; render(); return; }
  if (t.id === 'hkLoadMore') { S.hkLimit += 24; render(); return; }
  if (t.dataset.saveDiscovery) {
    e.stopPropagation();
    return saveDiscoveryItem(t.dataset.saveDiscovery, t);
  }
  if (t.dataset.suggestVal) {
    const val = t.dataset.suggestVal, kind = t.dataset.suggestKind;
    if (kind === 'hackathon') {
      S.city = val; S.hkLimit = 24;
      const inp = $('#cityInput'); if (inp) inp.value = val === 'All' ? '' : val;
      clearSearchWarn('#hkSearchWarn'); render(); discoverHackathonsLive();
    } else {
      S.q = val; S.chLimit = 24;
      const inp = $('#chSearch'); if (inp) inp.value = val;
      clearSearchWarn('#chSearchWarn'); render(); discoverProblemsLive();
    }
    return;
  }
  if (t.id === 'skyToggle') return setSkyMode(!S.skyMode);
  if (t.id === 'discoverProbBtn') return discoverProblemsLive();
  if (t.id === 'discoverHackBtn') return discoverHackathonsLive();
  if (t.id === 'gpsBtn') return detectMyLocation();
  if (t.id === 'loaderCancel') return cancelLoader();
  if (t.id === 'aiClose') return closeAiDrawer();
  if (t.dataset.aiPrompt) return sendAiMessage(t.dataset.aiPrompt);
  if (t.dataset.aiOpenP) { closeAiDrawer(false); return openDetail('p', t.dataset.aiOpenP); }
  if (t.dataset.aiOpenH) { closeAiDrawer(false); return openDetail('h', t.dataset.aiOpenH); }
  if (t.dataset.aiAsk) {
    const p = S.problems.find(x => x.id === t.dataset.aiAsk);
    S.activeProblemId = t.dataset.aiAsk;
    return openAiDrawer(p ? `Help me plan a 36-hour prototype, tech stack, and BOM for ${p.code}: ${p.title}` : 'Help me plan this challenge');
  }
  if (t.dataset.aiHack) {
    const h = S.hacks.find(x => x.id === t.dataset.aiHack);
    S.activeHackathonId = t.dataset.aiHack;
    return openAiDrawer(h ? `How should our team prepare for ${h.name} (${h.format}, ${h.location}) and which catalog challenges fit best?` : 'Help me prepare for this hackathon');
  }
  if (t.dataset.city) { S.city = t.dataset.city; S.hkLimit = 24; clearSearchWarn('#hkSearchWarn'); render(); syncCityHackathons(S.city); return; }
  if (t.dataset.pid && !t.classList.contains('scard')) return openDetail('p', t.dataset.pid);
  if (t.dataset.hid) return openDetail('h', t.dataset.hid);
  if (t.dataset.dom) { burst(e.clientX, e.clientY, true); return goDomain(t.dataset.dom); }
  if (t.dataset.d) { S.domain = t.dataset.d; S.chLimit = 24; clearSearchWarn('#chSearchWarn'); hl && S.domain === 'All' && setHl(() => 0); render(); }
  else if (t.dataset.f) { S.fmt = t.dataset.f; S.hkLimit = 24; render(); }
  else if (t.dataset.s) onSkill(t);
  else if (t.dataset.sid) {
    const id = t.dataset.sid, st = t.dataset.stage;
    stackSet(id, st).then(() => {
      toast(`Added to stack · ${STAGES.find(x => x[0] === st)[1]}`);
      if (st === 'accomplished') burst(e.clientX, e.clientY, true);
    });
    $$('#stageChips .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.stage === st));
    if (!$('[data-rm]', $('#dBody'))) {
      const a = $('#dBody .actions');
      if (a) a.insertAdjacentHTML('afterbegin', `<button type="button" class="chip" data-rm="${esc(id)}">Remove from stack</button>`);
    }
  }
  else if (t.dataset.mv) {
    const id = t.dataset.mv, i = STAGES.findIndex(x => x[0] === S.stack[id]) + +t.dataset.dir;
    const ns = STAGES[Math.max(0, Math.min(3, i))][0];
    stackSet(id, ns); renderStack(); reveal();
    if (ns === 'accomplished') { burst(e.clientX, e.clientY, true); toast('Mission accomplished!'); }
  }
  else if (t.dataset.rm) { stackSet(t.dataset.rm, null); closeAll(); render(); toast('Removed from stack'); }
  else if (t.dataset.share) {
    const u = location.origin + '/#/challenges?c=' + encodeURIComponent(t.dataset.share);
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copied'), () => toast(u));
  }
  else if (t.id === 'clrQ') { S.q = ''; S.domain = 'All'; S.chLimit = 24; clearSearchWarn('#chSearchWarn'); const chIn = $('#chSearch'); if (chIn) chIn.value = ''; if (hl) setHl(() => 0); render(); }
  else if (t.id === 'dClose' || t.id === 'hClose') closeAll();
  else if (t.dataset.act && ACTIONS[t.dataset.act]) ACTIONS[t.dataset.act]();
  else if (t.dataset.i) pick(+t.dataset.i);
  else if (t.id === 'skip') endIntro();
});

$('#heroSearch').addEventListener('submit', e => {
  e.preventDefault();
  S.q = $('#heroInput').value.trim(); S.domain = 'All'; S.chLimit = 24;
  clearSearchWarn('#chSearchWarn');
  if (location.hash === '#/challenges') render(); else location.hash = '#/challenges';
});

let chSearchTimer = null;
$('#chSearch')?.addEventListener('input', e => {
  clearTimeout(chSearchTimer);
  const val = e.target.value;
  chSearchTimer = setTimeout(() => { S.q = val; S.chLimit = 24; clearSearchWarn('#chSearchWarn'); render(); }, 140);
});
$('#chSearchForm')?.addEventListener('submit', e => {
  e.preventDefault();
  S.q = $('#chSearch')?.value.trim() || '';
  S.chLimit = 24;
  clearSearchWarn('#chSearchWarn');
  render();
  const q = S.q.toLowerCase();
  const count = S.problems.filter(p => (S.domain === 'All' || p.domain === S.domain) && (!q || [p.title, p.code, p.domain, p.organization, p.summary].join(' ').toLowerCase().includes(q))).length;
  if (S.q.length >= 2 && count === 0) discoverProblemsLive();
});

let cityTimer = null;
$('#cityInput')?.addEventListener('input', e => {
  clearTimeout(cityTimer);
  const val = e.target.value.trim();
  cityTimer = setTimeout(() => { S.city = val || 'All'; S.hkLimit = 24; clearSearchWarn('#hkSearchWarn'); render(); syncCityHackathons(S.city); }, 180);
});

$('#aiForm')?.addEventListener('submit', e => {
  e.preventDefault();
  sendAiMessage($('#aiInput')?.value || '');
});

$('#palInput').addEventListener('input', palList);

document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || ''), mod = e.metaKey || e.ctrlKey || e.altKey;
  if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.matches?.('article.card[role="button"]')) {
    e.preventDefault();
    const el = document.activeElement;
    if (el.dataset.pid) return openDetail('p', el.dataset.pid);
    if (el.dataset.hid) return openDetail('h', el.dataset.hid);
  }
  if (INTRO.on && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); return endIntro(); }
  if (e.key === 'Escape') {
    if (!$('#liveLoader').hidden) return cancelLoader();
    if (aiOpen()) return closeAiDrawer();
    return closeAll();
  }
  if (!$('#palette').hidden) {
    if (e.key === 'ArrowDown') { palI = Math.min(pal.length - 1, palI + 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { palI = Math.max(0, palI - 1); paint(); e.preventDefault(); }
    else if (e.key === 'Enter') pick(palI);
    return;
  }
  if (!$('#detail').hidden && e.key === 'Tab') {
    const f = $$('#detail button,#detail a'); if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); }
  if (typing || mod || INTRO.on) return;
  const k = e.key.toLowerCase(), R = ['home', 'challenges', 'hackathons', 'match', 'stack'];
  if (k === '/') { e.preventDefault(); ACTIONS.search(); }
  else if (k === 'a') { e.preventDefault(); aiOpen() ? closeAiDrawer() : ACTIONS.ai(); }
  else if (k === 'r') ACTIONS.random();
  else if (k === 'i') ACTIONS.intro();
  else if (k === 'f') ACTIONS.full();
  else if (k === 'm') ACTIONS.calm();
  else if (k === '?') ACTIONS.help();
  else if (k === 'l') location.href = '/login';
  else if (/^[1-5]$/.test(k)) location.hash = '#/' + (k === '1' ? '' : R[+k - 1]);
});

/* ───────── boot ───────── */
async function boot() {
  applyTheme(getStoredTheme(), false);
  saveStack(); go(); let gl = true;
  try { initScene(); go(); } catch (e) {
    gl = false; console.warn('WebGL unavailable, static backdrop', e);
    document.body.style.background = 'radial-gradient(ellipse at 70% 30%,#141a33,#02030a 65%)';
    $('#space') && $('#space').remove();
  }
  const seen = (() => { try { return sessionStorage.getItem('bf.intro'); } catch (e) { return 1; } })();
  if (gl && !RM && !seen) startIntro();
  else { $('#intro').hidden = true; document.body.classList.add('intro-done'); splitAll(); }
  if (gl) requestAnimationFrame(t => { last = t; tick(t); });
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('ready')));
  try {
    const [p, h, me] = await Promise.all([
      fetch('/api/problems').then(r => r.json()),
      fetch('/api/hackathons').then(r => r.json()),
      fetch('/api/auth/me').then(r => r.json()).catch(() => ({}))
    ]);
    S.problems = p.problems || []; S.hacks = h.hackathons || [];
    S.user = me.authenticated ? me.user : null;
  } catch (e) { toast('Could not load data — is the server running?'); }
  if (S.user) {
    $('#signLink').textContent = (S.user.full_name || 'Account').split(' ')[0];
    try {
      const r = await (await fetch('/api/stack')).json();
      if (r.stack) { r.stack.forEach(it => { S.stack[it.problem_id] = it.stage || 'exploring'; }); saveStack(); }
    } catch (e) {}
  }
  if (gl) buildConstellations();
  stats(); go(); requestAnimationFrame(pill);
}
boot();
window.__bf = {
  S, U, startIntro, endIntro, INTRO, open: openDetail, openAiDrawer, setSkyMode, applyTheme,
  discoverProblemsLive, discoverHackathonsLive, detectMyLocation, saveDiscoveryItem, loadAiProviders,
  get scr() { return scr; }, get meta() { return meta; }, get hover() { return hover; },
  get pr() { return pr; }, get fps() { return 1 / ema; }, get quality() { return qualityTier; }
};
})();
