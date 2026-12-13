/* Procedural PBR 3D models per problem domain + a self-contained viewer (own WebGL context, disposed on close). */
window.BFModels = (() => {
  const T = () => THREE;
  const std = (c, m = .5, r = .4, o = {}) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...o });
  const mesh = (g, m, p, rot) => { const x = new THREE.Mesh(g, m); if (p) x.position.set(...p); if (rot) x.rotation.set(...rot); return x; };
  const glow = c => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 1.6 });

  const builders = {
    agri() { // survey drone over crop rows
      const g = new THREE.Group(), body = std(0xe8ecf2, .3, .35), dark = std(0x1a1d26, .6, .4);
      g.add(mesh(new THREE.CapsuleGeometry(.5, 1, 8, 16), body, [0, 1.3, 0], [0, 0, Math.PI / 2]));
      g.add(mesh(new THREE.SphereGeometry(.28, 24, 16), dark, [0, 1, .55]));
      g.add(mesh(new THREE.SphereGeometry(.09, 16, 12), glow(0x66ffb0), [0, 1, .8]));
      const rotors = [];
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([x, z]) => {
        g.add(mesh(new THREE.CylinderGeometry(.06, .06, 1.1, 8), dark, [x * .6, 1.3, z * .6], [Math.PI / 2, 0, Math.atan2(x, z) + Math.PI / 2 * 0]).rotateY(0));
        const hub = mesh(new THREE.CylinderGeometry(.14, .14, .16, 16), dark, [x * 1.15, 1.45, z * 1.15]); g.add(hub);
        const r = new THREE.Group(); r.position.set(x * 1.15, 1.56, z * 1.15);
        r.add(mesh(new THREE.BoxGeometry(1.1, .015, .12), std(0x222833, .2, .5)), mesh(new THREE.BoxGeometry(.12, .015, 1.1), std(0x222833, .2, .5))); g.add(r); rotors.push(r);
      });
      for (let i = -2; i <= 2; i++) { const row = mesh(new THREE.BoxGeometry(5, .08, .22), std(0x2f6b3a, 0, .9), [0, 0, i * .5]); g.add(row); for (let k = -4; k <= 4; k++) g.add(mesh(new THREE.ConeGeometry(.11, .3, 6), std(0x58c06a, 0, .8), [k * .3, .17, i * .5])); }
      g.userData.anim = t => rotors.forEach((r, i) => r.rotation.y = t * 40 * (i % 2 ? 1 : -1)); g.userData.hover = t => g.position.y = Math.sin(t * 1.6) * .08; return g; },
    energy() { // wind turbine
      const g = new THREE.Group(), w = std(0xf4f6f8, .1, .3);
      g.add(mesh(new THREE.CylinderGeometry(.12, .24, 3.2, 24), w, [0, 1.6, 0]));
      g.add(mesh(new THREE.BoxGeometry(.5, .4, 1), w, [0, 3.3, .1])); g.add(mesh(new THREE.SphereGeometry(.2, 24, 16), w, [0, 3.3, .72]));
      const rotor = new THREE.Group(); rotor.position.set(0, 3.3, .8);
      for (let i = 0; i < 3; i++) { const b = new THREE.Group(); b.rotation.z = i * 2.094; const bl = mesh(new THREE.BoxGeometry(.16, 1.8, .03), w, [0, 1, 0]); bl.geometry.translate(0, 0, 0); b.add(bl); rotor.add(b); } g.add(rotor);
      g.add(mesh(new THREE.CylinderGeometry(2.6, 2.6, .08, 48), std(0x2f6b3a, 0, .9), [0, 0, 0])); g.add(mesh(new THREE.TorusGeometry(2.6, .03, 8, 64), glow(0x7cf0a6), [0, .05, 0], [Math.PI / 2, 0, 0]));
      g.userData.anim = t => rotor.rotation.z = -t * 1.2; g.scale.setScalar(.72); g.position.y = -1.25; return g; },
    green() { // living globe with recycling arrows
      const g = new THREE.Group(), geo = new THREE.IcosahedronGeometry(1.25, 5), pos = geo.attributes.position, col = [], c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize(), n = Math.sin(v.x * 4) * Math.cos(v.y * 3.3) + Math.sin(v.z * 5 + v.x * 2) * .6; c.set(n > .15 ? 0x3f9b52 : 0x1f5f9c); if (n > .85) c.set(0xe8f2ff); col.push(c.r, c.g, c.b); }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const globe = mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: 0, flatShading: true })); g.add(globe);
      g.add(mesh(new THREE.SphereGeometry(1.34, 32, 24), new THREE.MeshStandardMaterial({ color: 0x9ed0ff, transparent: true, opacity: .12, roughness: .2 })));
      const arrows = new THREE.Group(); for (let i = 0; i < 3; i++) { const a = mesh(new THREE.TorusGeometry(1.9, .05, 8, 40, 1.6), glow(0x7cf0a6), [0, 0, 0], [Math.PI / 2, 0, i * 2.094]); arrows.add(a); const tip = mesh(new THREE.ConeGeometry(.14, .3, 12), glow(0x7cf0a6), [Math.cos(i * 2.094 + 1.6) * 1.9, 0, Math.sin(i * 2.094 + 1.6) * 1.9]); tip.rotation.z = Math.PI / 2; arrows.add(tip); } g.add(arrows);
      g.userData.anim = t => { globe.rotation.y = t * .3; arrows.rotation.y = -t * .5; }; return g; },
    water() { // droplet inside purification rings
      const g = new THREE.Group(), pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, y = -1 + t * 2.6, r = Math.sin(Math.pow(1 - t, .7) * Math.PI) * 1.0 * Math.pow(1 - t, .35) + .001; pts.push(new THREE.Vector2(r, y)); }
      const drop = mesh(new THREE.LatheGeometry(pts, 64), new THREE.MeshPhysicalMaterial({ color: 0x66c2ff, transmission: .85, thickness: 1.2, roughness: .05, metalness: 0, ior: 1.33, clearcoat: 1, transparent: true, opacity: .95 })); g.add(drop);
      const rings = []; for (let i = 0; i < 3; i++) { const r = mesh(new THREE.TorusGeometry(1.3 + i * .35, .035, 12, 80), glow(0x58c4ff), [0, -.8 + i * .9, 0], [Math.PI / 2, 0, 0]); g.add(r); rings.push(r); }
      g.userData.anim = t => { drop.rotation.y = t * .5; rings.forEach((r, i) => { r.position.y = -.8 + ((t * .35 + i / 3) % 1) * 2.6; r.material.emissiveIntensity = 1.6 * Math.sin(((t * .35 + i / 3) % 1) * Math.PI); }); }; return g; },
    health() { // DNA helix
      const g = new THREE.Group(), a = std(0x4cc9f0, .2, .3), b = std(0xff7aa8, .2, .3), rung = std(0xdfe6f0, .3, .4), N = 22;
      for (let i = 0; i < N; i++) { const y = (i - N / 2) * .2, ang = i * .45, x1 = Math.cos(ang) * .8, z1 = Math.sin(ang) * .8;
        g.add(mesh(new THREE.SphereGeometry(.13, 20, 14), a, [x1, y, z1])); g.add(mesh(new THREE.SphereGeometry(.13, 20, 14), b, [-x1, y, -z1]));
        const bar = mesh(new THREE.CylinderGeometry(.035, .035, 1.6, 8), rung, [0, y, 0], [0, -ang, Math.PI / 2]); g.add(bar); }
      g.userData.anim = t => g.rotation.y = t * .6; return g; },
    mobility() { // EV
      const g = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ color: 0x2b7bff, metalness: .7, roughness: .22, clearcoat: 1, clearcoatRoughness: .1 }), glass = std(0x0b1220, .9, .05), tire = std(0x111111, 0, .8);
      g.add(mesh(new THREE.BoxGeometry(2.8, .45, 1.2), paint, [0, .55, 0])); g.add(mesh(new THREE.BoxGeometry(1.5, .42, 1.05), glass, [-.1, .98, 0]));
      g.add(mesh(new THREE.BoxGeometry(.1, .08, .9), glow(0xfff2c0), [1.42, .6, 0])); g.add(mesh(new THREE.BoxGeometry(.06, .08, .9), glow(0xff3b30), [-1.42, .62, 0]));
      const wheels = []; [[.9, .6], [-.9, .6], [.9, -.6], [-.9, -.6]].forEach(([x, z]) => { const w = new THREE.Group(); w.position.set(x, .3, z); w.add(mesh(new THREE.CylinderGeometry(.32, .32, .22, 32), tire, [0, 0, 0], [Math.PI / 2, 0, 0]), mesh(new THREE.CylinderGeometry(.18, .18, .24, 16), std(0xcfd6e0, 1, .2), [0, 0, 0], [Math.PI / 2, 0, 0])); g.add(w); wheels.push(w); });
      g.add(mesh(new THREE.BoxGeometry(6, .05, 2.4), std(0x1b1f2a, .1, .6), [0, .0, 0])); for (let i = -2; i <= 2; i++) g.add(mesh(new THREE.BoxGeometry(.6, .06, .08), glow(0x9ed0ff), [i * 1.2, .03, 0]));
      g.userData.anim = t => { wheels.forEach(w => w.rotation.z = -t * 6); g.rotation.y = Math.sin(t * .3) * .4; }; return g; },
    disaster() { // earth-observation satellite
      const g = new THREE.Group(), gold = std(0xd8b25a, 1, .3), panel = std(0x1b3a8a, .8, .25);
      g.add(mesh(new THREE.BoxGeometry(.9, .9, 1.3), gold)); g.add(mesh(new THREE.CylinderGeometry(.5, .2, .5, 24), std(0xe8ecf2, .5, .3), [0, 0, .9], [Math.PI / 2, 0, 0]));
      for (const s of [-1, 1]) { g.add(mesh(new THREE.BoxGeometry(.08, .08, .08), gold, [s * .6, 0, 0])); const p = mesh(new THREE.BoxGeometry(2.2, .04, 1), panel, [s * 1.8, 0, 0]); g.add(p); for (let i = 1; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(.015, .05, 1), std(0x9aa8c8, 1, .3), [s * (.8 + i * .55), 0, 0])); }
      g.add(mesh(new THREE.SphereGeometry(.07, 12, 8), glow(0xff5555), [0, .5, -.5]));
      const dish = mesh(new THREE.SphereGeometry(.4, 24, 12, 0, 6.28, 0, 1.2), std(0xf4f6f8, .3, .4), [0, .8, 0], [Math.PI, 0, 0]); g.add(dish);
      g.userData.anim = t => { g.rotation.y = t * .35; g.rotation.x = .3; }; return g; },
    education() { // graduation cap + book
      const g = new THREE.Group(), black = std(0x15161c, .2, .6), gold = std(0xf2c35a, .9, .25);
      g.add(mesh(new THREE.BoxGeometry(2.4, .12, 2.4), black, [0, .9, 0], [0, Math.PI / 4, 0])); g.add(mesh(new THREE.CylinderGeometry(.75, .8, .6, 32), black, [0, .55, 0]));
      const t = new THREE.Group(); t.position.set(0, .98, 0); t.add(mesh(new THREE.CylinderGeometry(.04, .04, 1.2, 8), gold, [.6, -.5, .6], [0, 0, 0]), mesh(new THREE.SphereGeometry(.1, 16, 12), gold, [.6, -1.1, .6])); g.add(t);
      g.add(mesh(new THREE.BoxGeometry(1.8, .16, 1.3), std(0x7a2f2f, 0, .7), [0, -.2, 0])); g.add(mesh(new THREE.BoxGeometry(1.7, .1, 1.2), std(0xf7f1e1, 0, .9), [0, -.15, 0]));
      g.userData.anim = t => { g.rotation.y = t * .5; g.position.y = Math.sin(t * 1.3) * .08; }; g.position.y = -.2; return g; },
    cyber() { // shield + lock
      const g = new THREE.Group(), s = new THREE.Shape(); s.moveTo(0, 1.5); s.bezierCurveTo(1, 1.4, 1.3, 1.3, 1.3, 1.3); s.lineTo(1.3, .2); s.bezierCurveTo(1.3, -.8, .6, -1.4, 0, -1.7); s.bezierCurveTo(-.6, -1.4, -1.3, -.8, -1.3, .2); s.lineTo(-1.3, 1.3); s.bezierCurveTo(-1.3, 1.3, -1, 1.4, 0, 1.5);
      const sh = mesh(new THREE.ExtrudeGeometry(s, { depth: .25, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 6, curveSegments: 24 }), new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, metalness: .9, roughness: .22, clearcoat: 1 }), [0, 0, -.12]); g.add(sh);
      g.add(mesh(new THREE.BoxGeometry(.7, .55, .2), std(0xf2c35a, 1, .25), [0, -.1, .3])); g.add(mesh(new THREE.TorusGeometry(.22, .06, 12, 24, Math.PI), std(0xf2c35a, 1, .25), [0, .2, .3]));
      g.add(mesh(new THREE.SphereGeometry(.06, 12, 8), glow(0x000000), [0, -.12, .42]));
      const ring = mesh(new THREE.TorusGeometry(1.9, .02, 8, 96), glow(0x7aa8ff), [0, 0, 0], [Math.PI / 2.2, 0, 0]); g.add(ring);
      g.userData.anim = t => { g.rotation.y = Math.sin(t * .6) * .6; ring.rotation.z = t * .6; }; return g; },
    generic() { const g = new THREE.Group(), c = mesh(new THREE.IcosahedronGeometry(.9, 1), std(0xffb35c, .8, .25, { flatShading: true })); g.add(c); g.add(mesh(new THREE.TorusGeometry(1.5, .03, 8, 80), glow(0x9ed0ff), [0, 0, 0], [1.2, 0, 0])); g.userData.anim = t => { c.rotation.y = t * .5; g.rotation.z = Math.sin(t * .4) * .2; }; return g; }
  };
  const pick = d => { d = String(d || '').toLowerCase(); return d.includes('agri') ? 'agri' : d.includes('energy') ? 'energy' : d.includes('green') || d.includes('clean &') && !d.includes('water') ? 'green' : d.includes('water') ? 'water' : d.includes('health') ? 'health' : d.includes('mobil') ? 'mobility' : d.includes('disaster') ? 'disaster' : d.includes('educ') ? 'education' : d.includes('cyber') ? 'cyber' : 'generic'; };

  function envMap(r) {
    const sc = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v;void main(){float h=normalize(v).y;gl_FragColor=vec4(mix(vec3(.02,.03,.08),vec3(.35,.45,.8),smoothstep(-.2,1.,h)),1.);}' })); sc.add(sky);
    [[8, 6, 6, 0xffd9a0, 9], [-9, 3, 4, 0x9ed0ff, 6], [0, -8, -6, 0xffb35c, 3]].forEach(([x, y, z, c, s]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * .6, .3), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(4) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); });
    const p = new THREE.PMREMGenerator(r), t = p.fromScene(sc, .04).texture; p.dispose(); return t;
  }

  function mount(host, domain) {
    host.innerHTML = ''; let r;
    try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { host.innerHTML = '<p class="muted" style="padding:20px">3D preview needs WebGL.</p>'; return { dispose() {} }; }
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setClearColor(0, 0); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    host.appendChild(r.domElement); const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .1, 50); cam.position.set(0, 1.4, 7.2);
    sc.environment = envMap(r); sc.add(new THREE.AmbientLight(0x8899cc, .35)); const key = new THREE.DirectionalLight(0xfff0dd, 2.2); key.position.set(4, 5, 5); sc.add(key); const rim = new THREE.DirectionalLight(0x6a9bff, 1.6); rim.position.set(-5, 2, -4); sc.add(rim);
    const root = new THREE.Group(); const m = builders[pick(domain)](); root.add(m); sc.add(root);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: .07 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.7; sc.add(floor);
    let drag = false, lx = 0, ry = .4, vy = .004, alive = true, raf, t0 = performance.now();
    const down = e => { drag = true; lx = e.clientX; host.setPointerCapture(e.pointerId); }, up = () => drag = false, mv = e => { if (drag) { vy = (e.clientX - lx) * .008; ry += vy; lx = e.clientX; } };
    host.addEventListener('pointerdown', down); host.addEventListener('pointerup', up); host.addEventListener('pointermove', mv);
    const rz = () => { const w = host.clientWidth || 300, h = host.clientHeight || 260; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }; rz(); const ro = new ResizeObserver(rz); ro.observe(host);
    const loop = now => { if (!alive) return; raf = requestAnimationFrame(loop); const t = (now - t0) / 1000; if (!drag) { ry += vy; vy += (.004 - vy) * .03; } root.rotation.y = ry; if (m.userData.anim) m.userData.anim(t); if (m.userData.hover) m.userData.hover(t); r.render(sc, cam); };
    loop(performance.now()); const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; if (reduce) { alive = false; cancelAnimationFrame(raf); r.render(sc, cam); }
    return { dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(x => x.dispose()); }); r.dispose(); r.forceContextLoss(); host.innerHTML = ''; } };
  }
  return { mount, pick };
})();
