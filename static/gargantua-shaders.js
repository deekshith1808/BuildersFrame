/**
 * BuildersFrame · Gargantua V4 Analytical Gravitational-Lensing Pass (Three.js r160 / WebGL1)
 * Exports: window.GargantuaShaders = { createGargantuaPass, QUALITY_TIERS }
 *
 * V4 60 FPS REALISM ARCHITECTURE:
 * - Adaptive Schwarzschild null-geodesic integration:
 *   a = -1.5 * Rs * h^2 * r / |r|^5 (with Rs = 1 in black-hole-normalized space,
 *   h = |r x v| specific angular momentum).
 *   * High = 42 steps, Medium = 30 steps, Low = 22 steps.
 *   * Tight steps near photon sphere (r <= 2.4 Rs), larger steps in outer field (r > 3.2 Rs).
 * - Analytical equatorial disk crossing (prevP.y * p.y <= 0.0 linear intersection):
 *   * Evaluates stretched polar multi-filament Interstellar plasma ONLY at exact plane
 *     crossings (1–3 evaluations/pixel vs 40–64 volume steps -> ~8x faster & razor-sharp).
 * - Deep Moonstone & Vanilla Gold Interstellar Palette:
 *   * Hot ISCO ivory-white (#FFF8E7) -> Vanilla Gold (#FFEBAF) -> Solar Amber (#D97E34)
 *     -> Deep Crimson outer rim (#3D1206), with cool Moonstone-cyan (#7CC5D6) relativistic
 *     blueshift tint on the approaching limb.
 *   * 100% pitch-black Event Horizon shadow (r <= 1.0 Rs, zero grey/brown haze inside shadow),
 *     razor-thin primary + grazing Photon Ring (~1.5 Rs), and prominent upper & lower far-side
 *     gravitationally lensed plasma arches.
 *
 * UNIFORM CONTRACT (all 16 uniforms exposed on pass.uniforms):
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
 * @property {object} uExposure   - float, per-shot cinematic exposure multiplier
 * @property {object} uBloom      - float, selective soft photon/disk bloom intensity
 * @property {object} uGrain      - float, fine cinema film grain amplitude
 * @property {object} uChroma     - float, subtle single-pass radial chromatic dispersion
 * @property {object} uQuality    - float, ray-marching step cap (42 high / 30 medium / 22 low)
 * @property {object} uScatter    - float, 0..1 starfield energy pulse from Match view
 */
(function (global) {
  'use strict';

  var QUALITY_TIERS = {
    high: 42,
    medium: 30,
    low: 22
  };

  var VERTEX_SHADER = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.9999, 1.0);',
    '}'
  ].join('\n');

  // Pure GLSL ES 1.00 (WebGL1 & WebGL2 compatible), guarded divisions & pow(), zero NaN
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
    'const float R_ISCO = 1.95;',
    'const float R_OUTER = 9.4;',
    'const int   MAX_STEPS = 42;',
    '',
    'float hash21(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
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
    '// 3-octave fast value fBM (called only at exact disk crossings -> ~8x faster)',
    'float fbmPolar(vec2 p) {',
    '  float v = 0.0;',
    '  float amp = 0.55;',
    '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
    '  for (int i = 0; i < 3; i++) {',
    '    v += amp * noise2(p);',
    '    p = rot * p * 2.12 + vec2(11.3, 5.7);',
    '    amp *= 0.48;',
    '  }',
    '  return v;',
    '}',
    '',
    'vec3 applyDiskTilt(vec3 v, vec2 tilt) {',
    '  float cp = cos(tilt.x), sp = sin(tilt.x);',
    '  float cr = cos(tilt.y), sr = sin(tilt.y);',
    '  vec3 p = vec3(v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp);',
    '  return vec3(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);',
    '}',
    '',
    '// Deep Moonstone + Vanilla Gold Interstellar blackbody ramp',
    'vec3 gargantuaPalette(float t, float dopplerShift) {',
    '  float tc = clamp(t - dopplerShift * 0.24, 0.0, 1.0);',
    '  vec3 cIvory     = vec3(1.000, 0.973, 0.906); // #FFF8E7 blazing ISCO',
    '  vec3 cVanilla   = vec3(1.000, 0.922, 0.686); // #FFEBAF Vanilla Gold',
    '  vec3 cAmber     = vec3(0.851, 0.494, 0.204); // #D97E34 Solar Amber',
    '  vec3 cCrimson   = vec3(0.239, 0.071, 0.024); // #3D1206 Deep Crimson',
    '  vec3 cMoonstone = vec3(0.486, 0.773, 0.839); // #7CC5D6 Relativistic Blueshift',
    '',
    '  vec3 col = mix(cIvory, cVanilla, smoothstep(0.0, 0.24, tc));',
    '  col = mix(col, cAmber, smoothstep(0.20, 0.60, tc));',
    '  col = mix(col, cCrimson, smoothstep(0.56, 1.0, tc));',
    '',
    '  // Subtle Moonstone-cyan blueshift on strongly approaching left limb',
    '  float blueWeight = clamp((dopplerShift - 0.12) * 0.42, 0.0, 0.36) * (1.0 - tc * 0.45);',
    '  col = mix(col, mix(col, cMoonstone * 1.45, 0.55), blueWeight);',
    '  return col;',
    '}',
    '',
    '// Stretched polar multi-filament Interstellar accretion plasma evaluated at exact plane hit',
    'vec4 sampleAnalyticalDisk(vec3 hitP, vec3 rayDir, float grazingGain) {',
    '  float r = length(hitP.xz);',
    '  if (r < R_ISCO * 0.94 || r > R_OUTER) return vec4(0.0);',
    '',
    '  float radialT = clamp((r - R_ISCO) / max(R_OUTER - R_ISCO, 0.001), 0.0, 1.0);',
    '  float innerEdge = smoothstep(R_ISCO * 0.94, R_ISCO + 0.24, r);',
    '  float outerEdge = smoothstep(R_OUTER, R_OUTER - 1.65, r);',
    '  float radialEnv = innerEdge * outerEdge * pow(max(1.0 - radialT, 0.0001), 1.38);',
    '',
    '  // Differential Keplerian orbital shear (omega ~ r^-1.5) + logarithmic spiral winding',
    '  float phi = atan(hitP.z, hitP.x);',
    '  float omega = 3.2 / pow(max(r, 1.1), 1.5);',
    '  float sheared = phi + uTime * omega * 0.78 + 3.4 * log(max(r, 1.01));',
    '',
    '  // Periodic stretched polar coordinates (crisp Interstellar filament bands, zero seam!)',
    '  vec2 arcA = vec2(cos(sheared), sin(sheared)) * (1.35 + r * 0.24);',
    '  vec2 arcB = vec2(cos(sheared * 2.0 - r * 1.25), sin(sheared * 2.0 - r * 1.25)) * (2.25 + r * 0.32);',
    '  float macro = fbmPolar(arcA + vec2(r * 1.15, -uTime * 0.05));',
    '  float micro = noise2(arcB + vec2(r * 3.8, uTime * 0.08));',
    '',
    '  // Razor-sharp concentric & spiral plasma striations + dark orbital shear lanes',
    '  float rings = 0.5 + 0.5 * sin(r * 6.4 - macro * 4.8 + sheared * 1.0);',
    '  float fineRibs = 0.5 + 0.5 * sin(r * 17.5 + micro * 5.2 - sheared * 2.0);',
    '  float darkLane = 1.0 - 0.52 * smoothstep(0.56, 0.86, sin(r * 4.2 + macro * 3.1) * 0.5 + 0.5);',
    '  float filament = (0.28 + 0.68 * pow(max(rings, 0.001), 1.35)) * (0.64 + 0.44 * fineRibs) * darkLane;',
    '  float density = radialEnv * filament * (0.62 + 0.68 * macro);',
    '',
    '  // Relativistic Doppler beaming & gravitational redshift',
    '  // Prograde velocity: left side approaches viewer (+beaming/blueshift), right side recedes',
    '  vec3 velDir = normalize(vec3(-hitP.z, 0.0, hitP.x) + vec3(1e-5, 0.0, 0.0));',
    '  float beta = clamp(sqrt(0.48 / max(r, 1.1)), 0.0, 0.62);',
    '  float cosAlpha = dot(velDir, -normalize(rayDir));',
    '  float gammaInv = sqrt(max(1.0 - beta * beta, 0.05));',
    '  float doppler = gammaInv / max(1.0 - beta * cosAlpha, 0.30);',
    '  float gravRedshift = sqrt(max(1.0 - RS / max(r, 1.06), 0.10));',
    '  float beamFactor = clamp(pow(max(doppler, 0.25), 2.35) * gravRedshift, 0.20, 3.45);',
    '  float dopplerShift = clamp((doppler - 1.0) * 1.25, -0.80, 1.0);',
    '',
    '  // Incandescent inner ISCO shear rim',
    '  float iscoRim = exp(-pow((r - (R_ISCO + 0.22)) / 0.34, 2.0)) * (0.65 + 0.55 * fineRibs);',
    '  vec3 col = gargantuaPalette(radialT * 0.94, dopplerShift);',
    '  vec3 radiance = col * (density * 2.45 + iscoRim * 1.15) * beamFactor * grazingGain;',
    '  float alpha = clamp(density * 1.48 + iscoRim * 0.42, 0.0, 0.96);',
    '  return vec4(radiance, alpha);',
    '}',
    '',
    '// Fast gravitationally lensed Deep Moonstone cosmos + Milky Way band',
    'vec3 sampleLensedSky(vec3 dir, float einsteinMag) {',
    '  vec3 d = normalize(dir);',
    '  // Deep Moonstone obsidian base (#061116)',
    '  vec3 sky = vec3(0.011, 0.024, 0.034);',
    '',
    '  // Subtle galactic nebula ribbon (single fast 2D spherical projection)',
    '  float gal = exp(-pow((d.y * 2.7 + 0.24 * sin(d.x * 2.6 + d.z * 1.8)), 2.0));',
    '  vec2 skyUv = vec2(atan(d.z, d.x) * 1.6, d.y * 3.8);',
    '  float neb = noise2(skyUv + vec2(uTime * 0.004, 0.0)) * 0.65 + noise2(skyUv * 2.3 + vec2(4.1, 1.9)) * 0.35;',
    '  vec3 milky = mix(vec3(0.025, 0.075, 0.115), vec3(0.18, 0.13, 0.085), neb) * gal * (0.35 + 0.75 * neb);',
    '  sky += milky * (0.68 + einsteinMag * 0.45);',
    '',
    '  // Crisp 2-layer gravitationally lensed starfield',
    '  vec3 starCol = vec3(0.0);',
    '  vec3 cell1 = floor(d * 92.0);',
    '  vec3 rnd1 = hash33(cell1);',
    '  if (rnd1.x > 0.952) {',
    '    vec3 sDir = normalize(cell1 + 0.2 + 0.6 * rnd1);',
    '    float ang = length(d - sDir) * 92.0;',
    '    float pt = exp(-ang * ang * 28.0);',
    '    float tw = 0.80 + 0.20 * sin(uTime * (1.2 + rnd1.y * 2.2) + rnd1.z * 62.8);',
    '    vec3 tint = mix(vec3(0.68, 0.88, 0.96), vec3(1.0, 0.92, 0.72), rnd1.y);',
    '    starCol += tint * pt * tw * (0.9 + 0.85 * rnd1.z);',
    '  }',
    '  vec3 cell2 = floor(d * 175.0 + vec3(13.7));',
    '  vec3 rnd2 = hash33(cell2);',
    '  if (rnd2.x > 0.942) {',
    '    vec3 sDir2 = normalize(cell2 - vec3(13.7) + 0.2 + 0.6 * rnd2);',
    '    float ang2 = length(d - sDir2) * 175.0;',
    '    float pt2 = exp(-ang2 * ang2 * 32.0);',
    '    vec3 tint2 = mix(vec3(0.72, 0.88, 0.96), vec3(1.0, 0.93, 0.80), rnd2.z);',
    '    starCol += tint2 * pt2 * 0.48;',
    '  }',
    '',
    '  sky += starCol * (1.0 + einsteinMag * 1.55 + uScatter * 0.35);',
    '  return sky;',
    '}',
    '',
    '// Adaptive Schwarzschild geodesic tracer with analytical disk plane crossings',
    'vec3 traceGargantua(vec2 ndc) {',
    '  float aspect = uResolution.x / max(uResolution.y, 1.0);',
    '  vec3 rayWorld = normalize(uCamFwd + ndc.x * aspect * uFovTan * uCamRight + ndc.y * uFovTan * uCamUp);',
    '',
    '  float scale = max(uHoleScale, 0.05);',
    '  vec3 roWorld = (uCamPos - uHolePos) / scale;',
    '',
    '  vec3 p = applyDiskTilt(roWorld, uDiskTilt);',
    '  vec3 v = normalize(applyDiskTilt(rayWorld, uDiskTilt));',
    '',
    '  // Fast bounding-sphere cull for far-field rays outside gravitational influence',
    '  float bProj = dot(p, v);',
    '  float rStart = length(p);',
    '  float closestLinSq = max(0.0, rStart * rStart - bProj * bProj);',
    '  if (rStart > 28.0 && (bProj > 0.0 || closestLinSq > 240.0)) {',
    '    return sampleLensedSky(rayWorld, 0.0);',
    '  }',
    '',
    '  vec3 hVec = cross(p, v);',
    '  float h2 = dot(hVec, hVec);',
    '',
    '  vec3 accum = vec3(0.0);',
    '  float transmittance = 1.0;',
    '  float minR = rStart;',
    '  float photonGraze = 0.0;',
    '  bool captured = false;',
    '',
    '  // Scale step cleanly across high (42), medium (30), and low (22) tiers',
    '  float tierScale = clamp(42.0 / max(uQuality, 18.0), 1.0, 1.95);',
    '',
    '  for (int i = 0; i < MAX_STEPS; i++) {',
    '    if (float(i) >= uQuality) break;',
    '',
    '    float r2 = max(dot(p, p), 0.0004);',
    '    float r = sqrt(r2);',
    '    minR = min(minR, r);',
    '',
    '    // Strictly black spherical Event Horizon capture (r <= 1.0 Rs)',
    '    if (r <= RS * 1.01) {',
    '      captured = true;',
    '      break;',
    '    }',
    '',
    '    // Escape once ray exits outer gravitational region moving away',
    '    if (r > 36.0 && dot(p, v) > 0.0) {',
    '      break;',
    '    }',
    '',
    '    // Adaptive Schwarzschild step: fine near photon sphere (r <= 2.4 Rs), larger outside (r > 3.2 Rs)',
    '    float dt;',
    '    if (r <= 2.4) {',
    '      dt = clamp(r * 0.095 * tierScale, 0.07, 0.24 * tierScale);',
    '    } else if (r <= 3.2) {',
    '      dt = clamp(r * 0.145 * tierScale, 0.18, 0.48 * tierScale);',
    '    } else {',
    '      float planeTighten = 0.68 + 0.32 * smoothstep(0.0, 2.2, abs(p.y));',
    '      dt = clamp(r * 0.205 * planeTighten * tierScale, 0.34, 2.15 * tierScale);',
    '    }',
    '',
    '    // Schwarzschild geodesic deflection acceleration: a = -1.5 * Rs * h^2 * r / |r|^5',
    '    float r5 = max(r2 * r2 * r, 0.0005);',
    '    vec3 acc = (-1.5 * RS * h2 / r5) * p;',
    '',
    '    vec3 prevP = p;',
    '    v = normalize(v + acc * dt);',
    '    p = p + v * dt;',
    '',
    '    // Accumulate photon-sphere grazing weight near r = 1.5 Rs',
    '    float psBand = exp(-pow((r - 1.50) / 0.11, 2.0));',
    '    photonGraze += psBand * dt * 0.34;',
    '',
    '    // Exact analytical equatorial plane crossing (foreground + far-side upper & lower arches!)',
    '    if (prevP.y * p.y <= 0.0) {',
    '      float denom = max(abs(prevP.y - p.y), 1e-5);',
    '      float frac = clamp(abs(prevP.y) / denom, 0.0, 1.0);',
    '      vec3 hitP = mix(prevP, p, frac);',
    '      // Subtle grazing brightness boost for oblique edge-on plasma sightlines',
    '      float grazingGain = 1.0 + 0.32 * (1.0 - abs(v.y));',
    '      vec4 diskHit = sampleAnalyticalDisk(hitP, v, grazingGain);',
    '      if (diskHit.a > 0.001) {',
    '        accum += transmittance * diskHit.rgb;',
    '        transmittance *= (1.0 - diskHit.a * 0.90);',
    '        if (transmittance < 0.02) break;',
    '      }',
    '    }',
    '  }',
    '',
    '  // Escaping rays: razor-thin Photon Ring + gravitationally lensed sky + selective bloom.',
    '  // Captured rays (r <= Rs): ZERO interior haze -> 100% pitch-black Event Horizon silhouette!',
    '  if (!captured) {',
    '    float primaryRing = exp(-pow((minR - 1.50) / 0.048, 2.0));',
    '    float grazingRing = exp(-pow((minR - 1.38) / 0.022, 2.0)) * 0.62;',
    '    float ringEnv = (primaryRing + grazingRing) * (0.48 + 0.58 * clamp(photonGraze, 0.0, 1.5));',
    '    vec3 ringCol = mix(vec3(1.0, 0.922, 0.686), vec3(1.0, 0.973, 0.906), primaryRing) * ringEnv * 1.45;',
    '    accum += transmittance * ringCol;',
    '',
    '    if (transmittance > 0.01) {',
    '      vec3 worldBentDir = applyDiskTilt(v, -uDiskTilt);',
    '      float einsteinMag = exp(-pow((minR - 1.82) / 0.58, 2.0));',
    '      accum += transmittance * sampleLensedSky(worldBentDir, einsteinMag);',
    '    }',
    '',
    '    if (uBloom > 0.001) {',
    '      float halo = exp(-pow(max(minR - 1.48, 0.0) / 1.85, 1.5));',
    '      float luma = dot(accum, vec3(0.2126, 0.7152, 0.0722));',
    '      vec3 bloomCol = mix(vec3(0.95, 0.68, 0.34), vec3(1.0, 0.94, 0.78), clamp(luma * 0.42, 0.0, 1.0));',
    '      accum += bloomCol * halo * uBloom * 0.15;',
    '    }',
    '  }',
    '',
    '  return clamp(accum, vec3(0.0), vec3(16.0));',
    '}',
    '',
    '// ACES Filmic Tone Mapping (Narkowicz fit)',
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
    '  // Single-pass controlled radial chromatic dispersion (zero extra ray-march cost)',
    '  if (uChroma > 0.001) {',
    '    float rEdge = clamp(dot(ndc, ndc), 0.0, 1.5);',
    '    float lum = dot(hdr, vec3(0.299, 0.587, 0.114));',
    '    float fringe = uChroma * rEdge * smoothstep(0.18, 1.35, lum) * 0.13;',
    '    hdr.r *= (1.0 + fringe * (0.65 + 0.35 * ndc.x));',
    '    hdr.b *= (1.0 + fringe * (0.65 - 0.35 * ndc.x));',
    '    hdr.g *= (1.0 - fringe * 0.16);',
    '  }',
    '',
    '  vec3 mapped = acesFilmic(hdr * max(uExposure, 0.1));',
    '',
    '  // Subtle framing vignette',
    '  float vig = 1.0 - dot(ndc, ndc) * 0.12;',
    '  mapped *= clamp(vig, 0.68, 1.0);',
    '',
    '  // Fine animated cinema grain (suppressed inside pure pitch-black horizon shadow)',
    '  float lumaOut = dot(mapped, vec3(0.299, 0.587, 0.114));',
    '  if (uGrain > 0.0001 && lumaOut > 0.004) {',
    '    float g = hash21(gl_FragCoord.xy + vec2(fract(uTime * 17.3) * 256.0, fract(uTime * 31.7) * 256.0)) - 0.5;',
    '    mapped += vec3(g * uGrain);',
    '  }',
    '',
    '  mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.15));',
    '  gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  /**
   * Create fullscreen Gargantua gravitational-lensing pass for Three.js r160.
   * @param {object} THREE - vendored Three.js namespace
   * @param {object} [opts] - { quality, exposure, bloom, grain, chroma, renderScale }
   * @returns {{ mesh, material, uniforms, setQuality, setRenderScale, updateFromCamera, dispose }}
   */
  function createGargantuaPass(THREE, opts) {
    if (!THREE) {
      throw new Error('GargantuaShaders.createGargantuaPass requires THREE.');
    }
    var cfg = opts || {};
    var initialTier = cfg.quality && QUALITY_TIERS[cfg.quality] ? cfg.quality : 'high';
    var renderScale = typeof cfg.renderScale === 'number'
      ? Math.max(0.5, Math.min(1.5, cfg.renderScale))
      : 1.0;

    var uniforms = {
      uTime:       { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uCamPos:     { value: new THREE.Vector3(0, 1.5, 16) },
      uCamRight:   { value: new THREE.Vector3(1, 0, 0) },
      uCamUp:      { value: new THREE.Vector3(0, 1, 0) },
      uCamFwd:     { value: new THREE.Vector3(0, 0, -1) },
      uFovTan:     { value: Math.tan((52 * Math.PI) / 360) },
      uHolePos:    { value: new THREE.Vector3(11.5, 1.2, -7) },
      uHoleScale:  { value: 1.95 },
      uDiskTilt:   { value: new THREE.Vector2(0.18, -0.10) },
      uExposure:   { value: typeof cfg.exposure === 'number' ? cfg.exposure : 1.06 },
      uBloom:      { value: typeof cfg.bloom === 'number' ? cfg.bloom : 0.68 },
      uGrain:      { value: typeof cfg.grain === 'number' ? cfg.grain : 0.014 },
      uChroma:     { value: typeof cfg.chroma === 'number' ? cfg.chroma : 0.22 },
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

    var _right = new THREE.Vector3();
    var _up = new THREE.Vector3();
    var _fwd = new THREE.Vector3();

    function setQuality(tier) {
      var key = String(tier || 'medium').toLowerCase();
      var steps = QUALITY_TIERS[key] || QUALITY_TIERS.medium;
      uniforms.uQuality.value = steps;
      if (key === 'low') {
        uniforms.uChroma.value = 0.0;
      } else if (key === 'medium') {
        uniforms.uChroma.value = 0.12;
      } else {
        uniforms.uChroma.value = typeof cfg.chroma === 'number' ? cfg.chroma : 0.22;
      }
      return steps;
    }

    function setRenderScale(scale) {
      renderScale = Math.max(0.5, Math.min(1.5, Number(scale) || 1.0));
      return renderScale;
    }

    function updateFromCamera(camera, width, height, holePos, holeScale, extra) {
      if (width > 0 && height > 0) {
        uniforms.uResolution.value.set(width * renderScale, height * renderScale);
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
        var fovRad = ((camera.fov || 52) * Math.PI) / 360;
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
      setRenderScale: setRenderScale,
      updateFromCamera: updateFromCamera,
      dispose: dispose
    };
  }

  global.GargantuaShaders = {
    QUALITY_TIERS: QUALITY_TIERS,
    createGargantuaPass: createGargantuaPass
  };
})(typeof window !== 'undefined' ? window : globalThis);
