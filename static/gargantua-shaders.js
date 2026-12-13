/**
 * BuildersFrame · Gargantua Gravitational-Lensing Shader Pass (Three.js r160 / WebGL1-safe)
 * Exports: window.GargantuaShaders = { createGargantuaPass, QUALITY_TIERS }
 *
 * PHYSICS VS. REAL-TIME VISUAL APPROXIMATION NOTES:
 * - Physically motivated:
 *   1. Schwarzschild null-geodesic bending via symplectic acceleration
 *      a = -1.5 * Rs * h^2 * r / |r|^5 (with Rs = 1 in black-hole-normalized units,
 *      h = |r x v| specific angular momentum).
 *   2. Purely black event-horizon capture at r <= Rs (no Lambert/Phong surface shading).
 *   3. Layered photon-sphere lensing near r ~ 1.5 Rs (primary + n=1 grazing ring).
 *   4. Far-side equatorial plane crossings naturally produce both upper and lower
 *      gravitationally lensed accretion disk arches (Interstellar Gargantua silhouette).
 *   5. Differential Keplerian orbital velocity (omega ~ r^-1.5), relativistic Doppler
 *      beaming factor D = sqrt(1 - beta^2) / (1 - beta * cos(theta)), and gravitational
 *      redshift sqrt(1 - Rs / r).
 * - Real-time visual approximations (for 60fps across desktop & mobile GPUs):
 *   1. Uses flat-space Schwarzschild Binet force integration in a non-rotating (a = 0)
 *      metric rather than full Kerr frame-dragging spin integration.
 *   2. Accretion disk plasma uses procedural 2D fBM filaments + finite-thickness slab
 *      accumulation rather than full 3D GRMHD radiative transfer.
 *   3. Bloom, chromatic dispersion, ACES filmic tone mapping, and cinema grain are
 *      evaluated analytically in-pass to avoid extra multi-pass FBO bandwidth overhead.
 *
 * UNIFORM CONTRACT (all exposed on pass.uniforms):
 * @property {object} uTime       - float, elapsed animation time in seconds
 * @property {object} uResolution - THREE.Vector2, drawing buffer pixel width & height
 * @property {object} uCamPos     - THREE.Vector3, world-space camera position
 * @property {object} uCamRight   - THREE.Vector3, camera orthonormal +X right axis
 * @property {object} uCamUp      - THREE.Vector3, camera orthonormal +Y up axis
 * @property {object} uCamFwd     - THREE.Vector3, camera orthonormal forward (-Z) view axis
 * @property {object} uFovTan     - float, tan(camera.fov * PI / 360)
 * @property {object} uHolePos    - THREE.Vector3, world-space black hole center
 * @property {object} uHoleScale  - float, Schwarzschild radius Rs in world units
 * @property {object} uDiskTilt   - THREE.Vector2, (pitchRad, rollRad) accretion disk inclination
 * @property {object} uExposure   - float, per-shot cinematic exposure multiplier (~0.85..1.45)
 * @property {object} uBloom      - float, selective soft photon/disk bloom intensity (~0.0..1.5)
 * @property {object} uGrain      - float, subtle cinema film grain amplitude (~0.0..0.04)
 * @property {object} uChroma     - float, controlled radial chromatic aberration (~0.0..1.0)
 * @property {object} uQuality    - float, ray-marching step cap (64 high / 44 medium / 28 low)
 * @property {object} uScatter    - float, 0..1 starfield scatter / energy pulse from Match view
 */
(function (global) {
  'use strict';

  var QUALITY_TIERS = {
    high: 64,
    medium: 44,
    low: 28
  };

  var VERTEX_SHADER = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.9999, 1.0);',
    '}'
  ].join('\n');

  // Pure GLSL ES 1.00 (WebGL1 & WebGL2 compatible), zero divisions by zero, guarded pow()
  var FRAGMENT_SHADER = [
    'precision highp float;',
    '',
    'varying vec2 vUv;',
    '',
    'uniform float uTime;',
    'uniform vec2  uResolution;',
    'uniform vec3  uCamPos;',
    'uniform vec3  uCamRight;',
    'uniform vec3  uCamUp;',
    'uniform vec3  uCamFwd;',
    'uniform float uFovTan;',
    'uniform vec3  uHolePos;',
    'uniform float uHoleScale;',
    'uniform vec2  uDiskTilt;',
    'uniform float uExposure;',
    'uniform float uBloom;',
    'uniform float uGrain;',
    'uniform float uChroma;',
    'uniform float uQuality;',
    'uniform float uScatter;',
    '',
    'const float PI = 3.14159265359;',
    'const float RS = 1.0;',
    'const float R_ISCO = 2.05;',
    'const float R_OUTER = 9.4;',
    'const int   MAX_STEPS = 64;',
    '',
    '// 2D & 3D deterministic hashes (WebGL1-safe, sin-free high precision)',
    'float hash21(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    'float hash31(vec3 p) {',
    '  p = fract(p * 0.1031);',
    '  p += dot(p, p.zyx + 31.32);',
    '  return fract((p.x + p.y) * p.z);',
    '}',
    '',
    'vec3 hash33(vec3 p) {',
    '  p = fract(p * vec3(0.1031, 0.1030, 0.0973));',
    '  p += dot(p, p.yxz + 33.33);',
    '  return fract((p.xxy + p.yxx) * p.zyx);',
    '}',
    '',
    'float noise2(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i);',
    '  float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0));',
    '  float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',
    '',
    'float fbm2(vec2 p) {',
    '  float v = 0.0;',
    '  float amp = 0.52;',
    '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
    '  for (int i = 0; i < 4; i++) {',
    '    v += amp * noise2(p);',
    '    p = rot * p * 2.07 + vec2(13.7, 7.3);',
    '    amp *= 0.5;',
    '  }',
    '  return v;',
    '}',
    '',
    'float noise3(vec3 p) {',
    '  vec3 i = floor(p);',
    '  vec3 f = fract(p);',
    '  vec3 u = f * f * (3.0 - 2.0 * f);',
    '  float n000 = hash31(i);',
    '  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));',
    '  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));',
    '  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));',
    '  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));',
    '  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));',
    '  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));',
    '  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));',
    '  float nx00 = mix(n000, n100, u.x);',
    '  float nx10 = mix(n010, n110, u.x);',
    '  float nx01 = mix(n001, n101, u.x);',
    '  float nx11 = mix(n011, n111, u.x);',
    '  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);',
    '}',
    '',
    'float fbm3(vec3 p) {',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  for (int i = 0; i < 3; i++) {',
    '    v += a * noise3(p);',
    '    p = p * 2.04 + vec3(4.1, 2.7, 6.3);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    '',
    '// Rotate vector into accretion disk local frame (disk lies on y = 0)',
    'vec3 applyDiskTilt(vec3 v, vec2 tilt) {',
    '  float cp = cos(tilt.x), sp = sin(tilt.x);',
    '  float cr = cos(tilt.y), sr = sin(tilt.y);',
    '  // Pitch around X',
    '  vec3 p = vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);',
    '  // Roll around Z',
    '  return vec3(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);',
    '}',
    '',
    '// Physically inspired blackbody temperature ramp:',
    '// 0.0 (ISCO hot) -> blue-white/gold -> amber -> 1.0 (outer deep crimson)',
    'vec3 blackbodyRamp(float t, float dopplerShift) {',
    '  float tc = clamp(t - dopplerShift * 0.22, 0.0, 1.0);',
    '  vec3 cHot   = vec3(0.95, 0.97, 1.00);',
    '  vec3 cGold  = vec3(1.00, 0.86, 0.62);',
    '  vec3 cAmber = vec3(0.98, 0.52, 0.16);',
    '  vec3 cRed   = vec3(0.42, 0.06, 0.02);',
    '  vec3 col = mix(cHot, cGold, smoothstep(0.0, 0.22, tc));',
    '  col = mix(col, cAmber, smoothstep(0.18, 0.58, tc));',
    '  col = mix(col, cRed, smoothstep(0.55, 1.0, tc));',
    '  // Subtle blue-white boost on strongly approaching relativistic side',
    '  vec3 blueBoost = vec3(0.76, 0.88, 1.00);',
    '  col = mix(col, col * blueBoost * 1.25, clamp(dopplerShift * 0.45, 0.0, 0.5));',
    '  return col;',
    '}',
    '',
    '// Evaluate multi-layered turbulent Keplerian accretion plasma at disk point hitP',
    'vec4 sampleAccretionDisk(vec3 hitP, vec3 rayDir, float grazingBoost) {',
    '  float r = length(hitP.xz);',
    '  if (r < R_ISCO * 0.92 || r > R_OUTER) return vec4(0.0);',
    '',
    '  float radialT = clamp((r - R_ISCO) / max(R_OUTER - R_ISCO, 0.001), 0.0, 1.0);',
    '  float innerEdge = smoothstep(R_ISCO * 0.92, R_ISCO + 0.32, r);',
    '  float outerEdge = smoothstep(R_OUTER, R_OUTER - 1.85, r);',
    '  float radialEnv = innerEdge * outerEdge * pow(max(1.0 - radialT, 0.0001), 1.48);',
    '',
    '  // Differential Keplerian orbital shear (omega ~ r^-1.5)',
    '  float phi = atan(hitP.z, hitP.x);',
    '  float omega = 3.1 / pow(max(r, 1.15), 1.5);',
    '  float shearedPhi = phi + uTime * omega * 0.72 + 1.85 / max(r, 0.9);',
    '',
    '  // Seamless periodic azimuthal sampling via (cos, sin) coordinates',
    '  vec2 ringCoord1 = vec2(cos(shearedPhi), sin(shearedPhi)) * (1.55 + r * 0.34);',
    '  vec2 ringCoord2 = vec2(cos(shearedPhi * 2.0 - r * 0.9), sin(shearedPhi * 2.0 - r * 0.9)) * (2.4 + r * 0.28);',
    '',
    '  float f1 = fbm2(ringCoord1 + vec2(r * 0.85, -uTime * 0.06));',
    '  float f2 = fbm2(ringCoord2 + vec2(r * 2.1, uTime * 0.09));',
    '  // Concentric bright plasma filaments + dark lanes',
    '  float bands = 0.5 + 0.5 * sin(r * 4.8 - f1 * 4.2 + shearedPhi * 1.0);',
    '  float fineStreaks = 0.5 + 0.5 * sin(r * 13.5 + f2 * 5.0);',
    '  float density = radialEnv * (0.34 + 0.62 * f1 + 0.38 * f2 * bands) * (0.72 + 0.28 * fineStreaks);',
    '',
    '  // Relativistic Doppler beaming & gravitational redshift',
    '  // Prograde tangent velocity in XZ plane (counter-clockwise looking from +Y)',
    '  vec3 velDir = normalize(vec3(-hitP.z, 0.0, hitP.x) + vec3(1e-5, 0.0, 0.0));',
    '  float beta = clamp(sqrt(0.46 / max(r, 1.1)), 0.0, 0.60);',
    '  // Ray travels from camera toward disk -> approaching matter moves toward -rayDir',
    '  float cosAlpha = dot(velDir, -normalize(rayDir));',
    '  float gammaInv = sqrt(max(1.0 - beta * beta, 0.05));',
    '  float doppler = gammaInv / max(1.0 - beta * cosAlpha, 0.32);',
    '  float gravRedshift = sqrt(max(1.0 - RS / max(r, 1.08), 0.12));',
    '  float beamFactor = clamp(pow(max(doppler, 0.25), 2.15) * gravRedshift, 0.22, 3.15);',
    '  float dopplerShift = clamp((doppler - 1.0) * 1.15, -0.75, 1.0);',
    '',
    '  // Hot inner ISCO rim highlight',
    '  float iscoGlow = exp(-pow((r - (R_ISCO + 0.28)) / 0.42, 2.0)) * 0.95;',
    '  vec3 col = blackbodyRamp(radialT * 0.92, dopplerShift);',
    '  vec3 radiance = col * (density * 2.15 + iscoGlow * (0.45 + 0.55 * f2)) * beamFactor * grazingBoost;',
    '  float opacity = clamp(density * 1.32 + iscoGlow * 0.35, 0.0, 0.94);',
    '  return vec4(radiance, opacity);',
    '}',
    '',
    '// Gravitationally lensed deep-space starfield & Milky Way nebula band',
    'vec3 sampleLensedCosmos(vec3 dir, float einsteinMag) {',
    '  vec3 d = normalize(dir);',
    '  // Subtle dark obsidian base matching BuildersFrame #02030a',
    '  vec3 sky = vec3(0.008, 0.012, 0.032);',
    '',
    '  // Galactic plane band with warm/cool dust clouds',
    '  float galPlane = exp(-pow((d.y * 2.6 + 0.24 * sin(d.x * 2.8 + d.z * 1.9)), 2.0));',
    '  vec3 q = d * 2.6 + vec3(0.0, uTime * 0.003, 0.0);',
    '  float nebA = fbm3(q);',
    '  float nebB = fbm3(q * 2.1 + vec3(3.2, -1.4, 5.1));',
    '  float dust = smoothstep(0.46, 0.78, fbm3(q * 3.8 + vec3(8.0)));',
    '  vec3 milky = mix(vec3(0.04, 0.08, 0.18), vec3(0.24, 0.16, 0.12), nebB) * galPlane * (0.35 + 0.85 * nebA);',
    '  milky += vec3(0.03, 0.09, 0.19) * smoothstep(0.45, 0.82, nebB) * 0.35;',
    '  milky *= (1.0 - dust * 0.62);',
    '  sky += milky * (0.72 + einsteinMag * 0.45);',
    '',
    '  // Multi-scale procedural lensed starfield (2 layers)',
    '  vec3 starCol = vec3(0.0);',
    '  // Layer 1: crisp bright stars',
    '  vec3 cell1 = floor(d * 88.0);',
    '  vec3 rnd1 = hash33(cell1);',
    '  if (rnd1.x > 0.955) {',
    '    vec3 starDir = normalize(cell1 + 0.2 + 0.6 * rnd1);',
    '    float angDist = length(d - starDir) * 88.0;',
    '    float pt = exp(-angDist * angDist * 26.0);',
    '    float tw = 0.78 + 0.22 * sin(uTime * (1.2 + rnd1.y * 2.4) + rnd1.z * 62.8);',
    '    vec3 tint = mix(vec3(0.68, 0.84, 1.0), vec3(1.0, 0.86, 0.66), rnd1.y);',
    '    starCol += tint * pt * tw * (0.85 + 0.9 * rnd1.z);',
    '  }',
    '  // Layer 2: denser faint star dust',
    '  vec3 cell2 = floor(d * 170.0 + vec3(17.3));',
    '  vec3 rnd2 = hash33(cell2);',
    '  if (rnd2.x > 0.94) {',
    '    vec3 starDir2 = normalize(cell2 - vec3(17.3) + 0.2 + 0.6 * rnd2);',
    '    float angDist2 = length(d - starDir2) * 170.0;',
    '    float pt2 = exp(-angDist2 * angDist2 * 30.0);',
    '    vec3 tint2 = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.92, 0.80), rnd2.z);',
    '    starCol += tint2 * pt2 * 0.45;',
    '  }',
    '',
    '  // Subtle Einstein-ring magnification brightening near critical impact parameter',
    '  sky += starCol * (1.0 + einsteinMag * 1.45 + uScatter * 0.35);',
    '  return sky;',
    '}',
    '',
    '// Trace single null geodesic ray and return HDR radiance',
    'vec3 traceGargantua(vec2 ndc) {',
    '  float aspect = uResolution.x / max(uResolution.y, 1.0);',
    '  vec3 rayWorld = normalize(uCamFwd + ndc.x * aspect * uFovTan * uCamRight + ndc.y * uFovTan * uCamUp);',
    '',
    '  float scale = max(uHoleScale, 0.05);',
    '  vec3 roWorld = (uCamPos - uHolePos) / scale;',
    '',
    '  // Transform into disk-aligned local frame (disk on y = 0)',
    '  vec3 p = applyDiskTilt(roWorld, uDiskTilt);',
    '  vec3 v = normalize(applyDiskTilt(rayWorld, uDiskTilt));',
    '',
    '  // Fast analytical bounding-sphere skip if ray misses outer gravitational influence cleanly',
    '  float bProj = dot(p, v);',
    '  float rStart = length(p);',
    '  float closestLinSq = max(0.0, rStart * rStart - bProj * bProj);',
    '  if (rStart > 26.0 && (bProj > 0.0 || closestLinSq > 225.0)) {',
    '    return sampleLensedCosmos(rayWorld, 0.0);',
    '  }',
    '',
    '  // Specific angular momentum squared h^2 = |p x v|^2 (conserved in Schwarzschild metric)',
    '  vec3 hVec = cross(p, v);',
    '  float h2 = dot(hVec, hVec);',
    '',
    '  vec3 accum = vec3(0.0);',
    '  float transmittance = 1.0;',
    '  float minR = rStart;',
    '  float photonGraze = 0.0;',
    '  bool captured = false;',
    '',
    '  // Quality scaling boosts step size slightly on medium/low tiers to preserve full reach',
    '  float stepScale = clamp(64.0 / max(uQuality, 20.0), 1.0, 2.15);',
    '',
    '  for (int i = 0; i < MAX_STEPS; i++) {',
    '    if (float(i) >= uQuality) break;',
    '',
    '    float r2 = max(dot(p, p), 0.0004);',
    '    float r = sqrt(r2);',
    '    minR = min(minR, r);',
    '',
    '    // Event horizon capture (Schwarzschild radius Rs = 1.0)',
    '    if (r <= RS * 1.015) {',
    '      captured = true;',
    '      break;',
    '    }',
    '',
    '    // Escape to infinity once moving outward well past outer disk',
    '    if (r > 32.0 && dot(p, v) > 0.0) {',
    '      break;',
    '    }',
    '',
    '    // Adaptive step size: fine near photon sphere & disk plane, larger in far field',
    '    float diskProx = smoothstep(0.0, 1.8, abs(p.y));',
    '    float dt = clamp(r * (0.085 + 0.095 * diskProx) * stepScale, 0.055, 1.35);',
    '    // Keep steps tight near photon sphere (r ~ 1.5 Rs)',
    '    if (r < 2.6) dt = min(dt, 0.095 * stepScale);',
    '',
    '    // Schwarzschild geodesic acceleration: a = -1.5 * Rs * h^2 * r / |r|^5',
    '    float r5 = max(r2 * r2 * r, 0.0005);',
    '    vec3 acc = (-1.5 * RS * h2 / r5) * p;',
    '',
    '    vec3 prevP = p;',
    '    v = normalize(v + acc * dt);',
    '    p = p + v * dt;',
    '',
    '    // Accumulate photon-sphere grazing weight near r = 1.5 Rs',
    '    float psBand = exp(-pow((r - 1.52) / 0.13, 2.0));',
    '    photonGraze += psBand * dt * 0.28;',
    '',
    '    // Exact equatorial plane crossing (captures both foreground AND far-side lensed arches!)',
    '    if ((prevP.y > 0.0 && p.y <= 0.0) || (prevP.y < 0.0 && p.y >= 0.0)) {',
    '      float denom = max(abs(prevP.y - p.y), 1e-5);',
    '      float frac = clamp(abs(prevP.y) / denom, 0.0, 1.0);',
    '      vec3 hitP = mix(prevP, p, frac);',
    '      vec4 diskSample = sampleAccretionDisk(hitP, v, 1.12);',
    '      if (diskSample.a > 0.001) {',
    '        accum += transmittance * diskSample.rgb;',
    '        transmittance *= (1.0 - diskSample.a * 0.88);',
    '        if (transmittance < 0.025) break;',
    '      }',
    '    } else {',
    '      // Soft volumetric thickness contribution within thin plasma corona around y = 0',
    '      float rMid = length(p.xz);',
    '      float halfH = 0.08 + 0.045 * smoothstep(R_ISCO, R_OUTER, rMid);',
    '      if (abs(p.y) < halfH * 2.2 && rMid > R_ISCO * 0.95 && rMid < R_OUTER) {',
    '        float vProfile = exp(-pow(p.y / max(halfH, 0.02), 2.0));',
    '        vec4 vol = sampleAccretionDisk(vec3(p.x, 0.0, p.z), v, 0.24 * vProfile * min(dt * 1.4, 0.55));',
    '        accum += transmittance * vol.rgb;',
    '        transmittance *= (1.0 - vol.a * 0.22 * vProfile);',
    '      }',
    '    }',
    '  }',
    '',
    '  // Razor-thin layered photon ring at the photon sphere (~1.5 Rs)',
    '  float primaryRing = exp(-pow((minR - 1.50) / 0.055, 2.0));',
    '  float secondaryRing = exp(-pow((minR - 1.37) / 0.024, 2.0)) * 0.55;',
    '  float ringEnv = (primaryRing + secondaryRing) * (0.45 + 0.55 * clamp(photonGraze, 0.0, 1.4));',
    '  // Keep event horizon silhouette strictly black inside Rs, ring forms cleanly at ~1.5 Rs',
    '  vec3 ringCol = mix(vec3(1.0, 0.76, 0.44), vec3(1.0, 0.97, 0.90), primaryRing) * ringEnv * (captured ? 0.42 : 1.15);',
    '  accum += transmittance * ringCol;',
    '',
    '  // Escaping rays sample gravitationally lensed cosmos + Einstein ring halo',
    '  if (!captured && transmittance > 0.01) {',
    '    // Transform bent asymptotic direction back toward world sky frame',
    '    vec3 worldBentDir = applyDiskTilt(v, -uDiskTilt);',
    '    float einsteinMag = exp(-pow((minR - 1.85) / 0.65, 2.0));',
    '    vec3 bg = sampleLensedCosmos(worldBentDir, einsteinMag);',
    '    accum += transmittance * bg;',
    '  }',
    '',
    '  // Selective soft bloom halo around photon ring & bright inner accretion glow',
    '  if (uBloom > 0.001) {',
    '    float haloFalloff = exp(-pow(max(minR - 1.45, 0.0) / 1.95, 1.45));',
    '    float luma = dot(accum, vec3(0.2126, 0.7152, 0.0722));',
    '    vec3 softBloom = mix(vec3(1.0, 0.64, 0.28), vec3(1.0, 0.92, 0.78), clamp(luma * 0.4, 0.0, 1.0));',
    '    accum += softBloom * haloFalloff * uBloom * (captured ? 0.04 : 0.16);',
    '  }',
    '',
    '  // Clamp HDR radiance to prevent Inf/NaN overflow',
    '  return clamp(accum, vec3(0.0), vec3(14.0));',
    '}',
    '',
    '// ACES Filmic Tone Mapping (Narkowicz 2015 fit)',
    'vec3 acesFilmic(vec3 x) {',
    '  const float a = 2.51;',
    '  const float b = 0.03;',
    '  const float c = 2.43;',
    '  const float d = 0.59;',
    '  const float e = 0.14;',
    '  return clamp((x * (a * x + b)) / max(x * (c * x + d) + e, vec3(1e-5)), 0.0, 1.0);',
    '}',
    '',
    'void main() {',
    '  vec2 ndc = vUv * 2.0 - 1.0;',
    '  vec3 hdr = traceGargantua(ndc);',
    '',
    '  // Controlled subtle radial chromatic dispersion (zero extra ray-march cost)',
    '  if (uChroma > 0.001) {',
    '    float rEdge = clamp(dot(ndc, ndc), 0.0, 1.5);',
    '    float lum = dot(hdr, vec3(0.299, 0.587, 0.114));',
    '    float fringe = uChroma * rEdge * smoothstep(0.18, 1.35, lum) * 0.14;',
    '    hdr.r *= (1.0 + fringe * (0.65 + 0.35 * ndc.x));',
    '    hdr.b *= (1.0 + fringe * (0.65 - 0.35 * ndc.x));',
    '    hdr.g *= (1.0 - fringe * 0.18);',
    '  }',
    '',
    '  // Per-shot exposure + ACES filmic tone mapping',
    '  vec3 mapped = acesFilmic(hdr * max(uExposure, 0.1));',
    '',
    '  // Subtle cinematic vignette',
    '  float vig = 1.0 - dot(ndc, ndc) * 0.14;',
    '  mapped *= clamp(vig, 0.65, 1.0);',
    '',
    '  // Fine animated cinema film grain',
    '  if (uGrain > 0.0001) {',
    '    float g = hash21(gl_FragCoord.xy + vec2(fract(uTime * 17.3) * 256.0, fract(uTime * 31.7) * 256.0)) - 0.5;',
    '    mapped += vec3(g * uGrain);',
    '  }',
    '',
    '  // Linear -> sRGB gamma lift (clean perceptual contrast)',
    '  mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.15));',
    '  gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  /**
   * Create fullscreen Gargantua gravitational-lensing pass for Three.js r160.
   * @param {object} THREE - vendored Three.js namespace
   * @param {object} [opts] - optional initial settings { quality, exposure, bloom, grain, chroma }
   * @returns {{ mesh, material, uniforms, setQuality, updateFromCamera, dispose }}
   */
  function createGargantuaPass(THREE, opts) {
    if (!THREE) {
      throw new Error('GargantuaShaders.createGargantuaPass requires THREE.');
    }
    var cfg = opts || {};
    var initialTier = cfg.quality && QUALITY_TIERS[cfg.quality] ? cfg.quality : 'high';

    var uniforms = {
      uTime:       { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uCamPos:     { value: new THREE.Vector3(0, 1.5, 16) },
      uCamRight:   { value: new THREE.Vector3(1, 0, 0) },
      uCamUp:      { value: new THREE.Vector3(0, 1, 0) },
      uCamFwd:     { value: new THREE.Vector3(0, 0, -1) },
      uFovTan:     { value: Math.tan((55 * Math.PI) / 360) },
      uHolePos:    { value: new THREE.Vector3(11.5, 1.2, -7) },
      uHoleScale:  { value: 1.95 },
      uDiskTilt:   { value: new THREE.Vector2(0.24, -0.14) },
      uExposure:   { value: typeof cfg.exposure === 'number' ? cfg.exposure : 1.08 },
      uBloom:      { value: typeof cfg.bloom === 'number' ? cfg.bloom : 0.72 },
      uGrain:      { value: typeof cfg.grain === 'number' ? cfg.grain : 0.016 },
      uChroma:     { value: typeof cfg.chroma === 'number' ? cfg.chroma : 0.25 },
      uQuality:    { value: QUALITY_TIERS[initialTier] },
      uScatter:    { value: 0.0 }
    };

    var geometry = new THREE.PlaneGeometry(2, 2);
    var material = new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
      transparent: false
    });

    var mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'GargantuaLensingPass';
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;

    // Pre-allocated scratch vectors for zero-GC per-frame camera basis extraction
    var _right = new THREE.Vector3();
    var _up = new THREE.Vector3();
    var _fwd = new THREE.Vector3();

    function setQuality(tier) {
      var key = String(tier || 'medium').toLowerCase();
      var steps = QUALITY_TIERS[key] || QUALITY_TIERS.medium;
      uniforms.uQuality.value = steps;
      // Scale subtle chromatic pass cleanly on low tier for extra mobile headroom
      if (key === 'low') {
        uniforms.uChroma.value = 0.0;
      } else if (key === 'medium') {
        uniforms.uChroma.value = 0.14;
      } else {
        uniforms.uChroma.value = typeof cfg.chroma === 'number' ? cfg.chroma : 0.25;
      }
      return steps;
    }

    /**
     * Sync camera basis vectors, FOV, resolution, and black hole state with zero allocations.
     */
    function updateFromCamera(camera, width, height, holePos, holeScale, extra) {
      if (width > 0 && height > 0) {
        uniforms.uResolution.value.set(width, height);
      }
      if (camera) {
        camera.updateMatrixWorld();
        var e = camera.matrixWorld.elements;
        _right.set(e[0], e[1], e[2]).normalize();
        _up.set(e[4], e[5], e[6]).normalize();
        _fwd.set(-e[8], -e[9], -e[10]).normalize();

        uniforms.uCamPos.value.copy(camera.position);
        uniforms.uCamRight.value.copy(_right);
        uniforms.uCamUp.value.copy(_up);
        uniforms.uCamFwd.value.copy(_fwd);
        var fovRad = ((camera.fov || 55) * Math.PI) / 360;
        uniforms.uFovTan.value = Math.tan(fovRad);
      }
      if (holePos) {
        uniforms.uHolePos.value.copy(holePos);
      }
      if (typeof holeScale === 'number' && holeScale > 0) {
        uniforms.uHoleScale.value = holeScale;
      }
      if (extra) {
        if (typeof extra.time === 'number') uniforms.uTime.value = extra.time;
        if (typeof extra.exposure === 'number') uniforms.uExposure.value = extra.exposure;
        if (typeof extra.bloom === 'number') uniforms.uBloom.value = extra.bloom;
        if (typeof extra.grain === 'number') uniforms.uGrain.value = extra.grain;
        if (typeof extra.chroma === 'number') uniforms.uChroma.value = extra.chroma;
        if (typeof extra.scatter === 'number') uniforms.uScatter.value = extra.scatter;
        if (extra.diskTilt) {
          uniforms.uDiskTilt.value.set(extra.diskTilt.x, extra.diskTilt.y);
        }
      }
    }

    function dispose() {
      geometry.dispose();
      material.dispose();
    }

    return {
      mesh: mesh,
      material: material,
      uniforms: uniforms,
      setQuality: setQuality,
      updateFromCamera: updateFromCamera,
      dispose: dispose
    };
  }

  global.GargantuaShaders = {
    QUALITY_TIERS: QUALITY_TIERS,
    createGargantuaPass: createGargantuaPass
  };
})(typeof window !== 'undefined' ? window : globalThis);
