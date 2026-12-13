/* Lightweight 2D cosmic backdrop for auth pages: parallax stars, nebula drift, shooting stars, mini accretion glow. */
(() => {
  const cv = document.getElementById('bgStars'), x = cv.getContext('2d'), RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W, H, D, S = [], sh = [], mx = 0, my = 0, t = 0, run = true;
  const rs = () => { D = Math.min(devicePixelRatio || 1, 1.5); W = cv.width = innerWidth * D; H = cv.height = innerHeight * D;
    S = Array.from({ length: Math.round(innerWidth * innerHeight / 5500) }, () => ({ x: Math.random() * W, y: Math.random() * H, z: .2 + Math.random() * .8, p: Math.random() * 6.3 })); };
  addEventListener('resize', rs); rs();
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
  document.addEventListener('visibilitychange', () => { run = !document.hidden; if (run) requestAnimationFrame(f); });
  const spawn = () => { if (!RM && sh.length < 2 && Math.random() < .012) sh.push({ x: Math.random() * W, y: Math.random() * H * .5, vx: (6 + Math.random() * 6) * D, vy: (2 + Math.random() * 3) * D, l: 1 }); };
  function f() {
    if (!run) return; requestAnimationFrame(f); t += .016; x.fillStyle = '#02030a'; x.fillRect(0, 0, W, H);
    const bx = W * .78 + mx * -30 * D, by = H * .24 + my * -20 * D, R = Math.min(W, H) * .16;
    let g = x.createRadialGradient(bx, by, R * .2, bx, by, R * 3.2); g.addColorStop(0, 'rgba(255,170,80,.22)'); g.addColorStop(.4, 'rgba(120,60,200,.08)'); g.addColorStop(1, 'rgba(2,3,10,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createRadialGradient(W * .15, H * .85, 10, W * .15, H * .85, W * .45); g.addColorStop(0, 'rgba(60,90,200,.14)'); g.addColorStop(1, 'rgba(2,3,10,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (const s of S) { const a = .35 + .65 * Math.abs(Math.sin(t * (.4 + s.z) + s.p)); x.globalAlpha = a * s.z; x.fillStyle = '#dfe8ff';
      x.fillRect(((s.x + mx * -40 * s.z * D) % W + W) % W, ((s.y + my * -40 * s.z * D) % H + H) % H, s.z * 2 * D, s.z * 2 * D); }
    x.globalAlpha = 1; x.save(); x.translate(bx, by); x.scale(1, .28); x.rotate(-.2);
    for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(0, 0, R * (1.15 + i * .22), 0, 6.283); x.strokeStyle = `rgba(255,${190 - i * 28},${110 - i * 20},${.5 - i * .08})`; x.lineWidth = (3 - i * .4) * D; x.setLineDash([R * .6, R * .15]); x.lineDashOffset = -t * 60 * (1 - i * .12) * D; x.stroke(); }
    x.restore(); x.beginPath(); x.arc(bx, by, R * .9, 0, 6.283); x.fillStyle = '#000'; x.fill(); x.lineWidth = 2 * D; x.strokeStyle = 'rgba(255,220,170,.8)'; x.setLineDash([]); x.stroke();
    spawn(); sh = sh.filter(s => s.l > 0); for (const s of sh) { x.strokeStyle = `rgba(255,255,255,${s.l})`; x.lineWidth = 1.5 * D; x.beginPath(); x.moveTo(s.x, s.y); x.lineTo(s.x - s.vx * 7, s.y - s.vy * 7); x.stroke(); s.x += s.vx; s.y += s.vy; s.l -= .018; }
  }
  RM ? (f(), run = false) : f();
})();
