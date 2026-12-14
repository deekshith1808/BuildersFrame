// Validates the intro camera spline without a GPU: min radius, elevation vs disk plane, speed, endpoint hand-off.
global.window = {}; require('../static/gargantua.js'); const G = window.Gargantua;
const endP = [-9.6, .25, 19.2], endL = [2.5, 0, -6];   // website "home" pose relative to hole, in rs
const nd = [0, .969, .247], tr = G.introTrack(endP, endL, 55);
let minR = 1e9, minElev = 1e9, maxV = 0, prev = null, maxRoll = 0, tMinR = 0;
for (let t = 0; t <= G.DURATION + 1e-9; t += 1 / 60) {
  const s = G.sample(tr, t), r = Math.hypot(...s.p), el = Math.asin((s.p[0]*nd[0]+s.p[1]*nd[1]+s.p[2]*nd[2]) / r) * 180 / Math.PI;
  if (r < minR) { minR = r; tMinR = t; }
  if (r < 14) minElev = Math.min(minElev, Math.abs(el));   // only matters when close
  if (prev) maxV = Math.max(maxV, Math.hypot(s.p[0]-prev[0], s.p[1]-prev[1], s.p[2]-prev[2]) * 60);
  prev = s.p; maxRoll = Math.max(maxRoll, Math.abs(s.roll));
}
const end = G.sample(tr, G.DURATION);
console.log({ minRadius_rs: +minR.toFixed(2), at_s: +tMinR.toFixed(1), minElevDeg_whenWithin14rs: +minElev.toFixed(1), maxSpeed_rs_per_s: +maxV.toFixed(1), maxRollDeg: +maxRoll.toFixed(1), endMatchesHome: end.p.every((v, i) => Math.abs(v - endP[i]) < 1e-6) });
