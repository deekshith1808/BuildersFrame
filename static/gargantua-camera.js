/**
 * BuildersFrame · Gargantua 6-Shot Interstellar Cinematic Camera Rig (Three.js r160)
 * Exports: window.GargantuaCamera
 *
 * Implements:
 * - 6 Interstellar-inspired cinematic intro shots (A–F, 14.5s total) on smooth
 *   THREE.CatmullRomCurve3 splines with per-shot FOV, roll banking, exposure, and
 *   strict safe-distance enforcement (minDist >= 4.2 * holeScale outside horizon).
 * - Smooth cubic handoff when interrupted via skipIntro() at any point.
 * - Home 4-beat scrollytelling spline (setScrollProgress(0..1)).
 * - Smooth route camera transitions (home, challenges, hackathons, match, stack).
 * - Restrained zero-jitter mouse parallax & reduced-motion support.
 */
(function (global) {
  'use strict';

  var INTRO_DURATION = 14.5;
  var DEFAULT_HOLE_SCALE = 1.95;

  var SHOTS = [
    {
      code: 'A',
      label: 'Deep Space',
      caption: 'Establishing gravitational anomaly',
      start: 0.0,
      end: 2.4,
      exposure: 0.96,
      fov: 58,
      roll: 0.0
    },
    {
      code: 'B',
      label: 'Photon Ring',
      caption: 'Approaching Schwarzschild boundary',
      start: 2.4,
      end: 5.0,
      exposure: 1.06,
      fov: 60,
      roll: 0.05
    },
    {
      code: 'C',
      label: 'Orbital Arc',
      caption: 'Tracking relativistic disk inclination',
      start: 5.0,
      end: 7.8,
      exposure: 1.14,
      fov: 62,
      roll: -0.04
    },
    {
      code: 'D',
      label: 'Close Pass',
      caption: 'Dual-arch gravitational lensing peak',
      start: 7.8,
      end: 10.4,
      exposure: 1.22,
      fov: 64,
      roll: 0.03
    },
    {
      code: 'E',
      label: 'Disk Flyby',
      caption: 'Doppler-beamed plasma shear plane',
      start: 10.4,
      end: 12.6,
      exposure: 1.26,
      fov: 60,
      roll: 0.14
    },
    {
      code: 'F',
      label: 'Horizon Lock',
      caption: 'Observatory aligned — ready to explore',
      start: 12.6,
      end: 14.5,
      exposure: 1.08,
      fov: 55,
      roll: 0.0
    }
  ];

  // Framing presets aligned with BuildersFrame Cosmos routes
  var ROUTE_PRESETS = {
    home:       { p: [0, 1.5, 16],  l: [3, 0.5, -14],  bh: [11.5, 1.2, -7],  scale: 1.95, fov: 55, exposure: 1.08, tilt: [0.24, -0.14] },
    challenges: { p: [0, 0, 11],    l: [0, 0, -30],    bh: [28, 9, -48],     scale: 1.56, fov: 55, exposure: 0.96, tilt: [0.20, -0.10] },
    hackathons: { p: [-7, 3, 12],   l: [2, -2, -30],   bh: [-26, 6, -42],    scale: 1.56, fov: 55, exposure: 0.98, tilt: [0.22,  0.14] },
    match:      { p: [6, -2, 12],   l: [-4, 0, -30],   bh: [22, -9, -42],    scale: 1.56, fov: 55, exposure: 1.02, tilt: [0.28, -0.18] },
    stack:      { p: [0, 6, 14],    l: [0, -4, -30],   bh: [0, 13, -54],     scale: 1.48, fov: 55, exposure: 0.92, tilt: [0.18,  0.00] }
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function cubicOut(t) {
    var k = clamp(t, 0, 1);
    return 1 - Math.pow(1 - k, 3);
  }

  /**
   * Return shot metadata and interpolated exposure for a given intro timestamp (0..14.5s).
   * @param {number} t - elapsed intro seconds
   * @returns {{ code: string, label: string, caption: string, exposure: number, fov: number, roll: number, progress: number, t: number }}
   */
  function getShotMetaAt(t) {
    var tc = clamp(Number(t) || 0, 0, INTRO_DURATION);
    var idx = SHOTS.length - 1;
    for (var i = 0; i < SHOTS.length; i++) {
      if (tc <= SHOTS[i].end || i === SHOTS.length - 1) {
        idx = i;
        break;
      }
    }
    var cur = SHOTS[idx];
    var next = SHOTS[Math.min(idx + 1, SHOTS.length - 1)];
    var localP = clamp((tc - cur.start) / Math.max(cur.end - cur.start, 0.001), 0, 1);
    var blend = smoothstep(0.55, 1.0, localP);

    return {
      code: cur.code,
      label: cur.label,
      caption: cur.caption,
      exposure: lerp(cur.exposure, next.exposure, blend),
      fov: lerp(cur.fov, next.fov, blend),
      roll: lerp(cur.roll, next.roll, blend),
      progress: tc / INTRO_DURATION,
      t: tc
    };
  }

  /**
   * Create an independent GargantuaCamera controller instance.
   * @param {object} THREE - vendored Three.js namespace
   * @param {object} [opts] - { holeScale, onIntroEnd }
   */
  function create(THREE, opts) {
    var T = THREE || global.THREE;
    if (!T) {
      throw new Error('GargantuaCamera.create requires THREE.');
    }
    var cfg = opts || {};
    var baseHoleScale = typeof cfg.holeScale === 'number' ? cfg.holeScale : DEFAULT_HOLE_SCALE;

    // -----------------------------------------------------------------------
    // 6-SHOT INTERSTELLAR CATMULL-ROM SPLINES (Shots A–F, 0.0s .. 14.5s)
    // During Shots A–E the black hole sits at origin (0,0,0) at scale ~2.12;
    // during Shot F (12.6–14.5s) it smoothly glides to Home right-of-center [11.5, 1.2, -7]
    // while camera settles cleanly into [0, 1.5, 16] looking toward [3, 0.5, -14].
    // Balanced ~14–22 deg elevation & strict minDist >= 5.2 * holeScale keep the
    // full Event Horizon, Photon Ring, and both upper & lower lensed arches framed!
    // -----------------------------------------------------------------------
    var introPosCurve = new T.CatmullRomCurve3([
      new T.Vector3( 8.6, 7.6, 29.8), // Shot A start (0.0s): deep-space establishing (~14° elev, ~15 Rs)
      new T.Vector3( 7.0, 6.2, 23.2), // Shot A -> B  (2.4s): wide IMAX approach (~14.5° elev, ~11.8 Rs)
      new T.Vector3( 6.6, 5.6, 18.4), // Shot B -> C  (5.0s): photon ring & full arches (~16° elev, ~9.6 Rs)
      new T.Vector3(12.2, 6.2, 11.8), // Shot C mid   (6.5s): rising orbital arc (~20° elev, ~8.5 Rs)
      new T.Vector3(13.6, 5.5,  5.2), // Shot C -> D  (7.8s): oblique orbital vista (~20.5° elev, ~7.3 Rs)
      new T.Vector3( 9.4, 4.1,  9.8), // Shot D peak  (9.4s): near-horizon close pass (~16.5° elev, ~6.7 Rs >= 5.2 Rs)
      new T.Vector3( 3.6, 3.4, 12.6), // Shot D -> E (10.4s): sweeping into accretion plane (~14.5° elev, ~6.3 Rs)
      new T.Vector3(-4.2, 3.2, 13.6), // Shot E peak (11.8s): disk flyby with controlled roll (~13° elev, ~6.9 Rs)
      new T.Vector3(-1.4, 2.2, 15.2), // Shot E -> F (12.9s): pulling back smoothly
      new T.Vector3( 0.0, 1.5, 16.0)  // Shot F lock (14.5s): Home hero framing
    ], false, 'centripetal', 0.5);

    var introLookCurve = new T.CatmullRomCurve3([
      new T.Vector3(-1.2, -0.2,  0.0), // Shot A: dynamic off-center establishing
      new T.Vector3(-0.4,  0.0,  0.0), // Shot B: photon ring & arches centered
      new T.Vector3( 0.0,  0.0,  0.0), // Shot C: centered on Gargantua core
      new T.Vector3( 0.0,  0.1,  0.0), // Shot D: upper & lower arches framed
      new T.Vector3( 0.3,  0.1, -1.0), // Shot E: sweeping across plasma shear plane
      new T.Vector3( 2.1,  0.4, -8.5), // Shot F transition
      new T.Vector3( 3.0,  0.5, -14.0) // Shot F lock: hole right-of-center, left hero text clear
    ], false, 'centripetal', 0.5);

    // Home 4-beat scrollytelling spline (scrollP 0.0 -> 1.0)
    var homeScrollPosCurve = new T.CatmullRomCurve3([
      new T.Vector3( 0.0, 1.5, 16.0), // Beat 0 (Hero): crisp framing, hole right-of-center
      new T.Vector3(-1.6, 2.1, 12.2), // Beat 1 (Navigate constellations): gentle orbital drift left
      new T.Vector3( 1.2, 2.8,  8.4), // Beat 2 (Match your skills): rising close glide
      new T.Vector3(-0.6, 1.9,  5.6), // Beat 3 (Track missions): dramatic deep-space view
      new T.Vector3( 0.4, 1.4,  4.4)  // Beat 4 (Explore CTA): luminous horizon vista
    ], false, 'centripetal', 0.5);

    var homeScrollLookCurve = new T.CatmullRomCurve3([
      new T.Vector3( 3.0, 0.5, -14.0),
      new T.Vector3( 3.8, 0.7, -12.5),
      new T.Vector3( 5.2, 0.8, -10.5),
      new T.Vector3( 6.6, 0.9,  -8.8),
      new T.Vector3( 8.2, 1.0,  -7.8)
    ], false, 'centripetal', 0.5);

    // Runtime state
    var introActive = false;
    var introTime = 0;
    var route = 'home';
    var scrollP = 0;

    // Smooth skip handoff state
    var handoffActive = false;
    var handoffElapsed = 0;
    var HANDOFF_DURATION = 0.95;
    var handoffStartPos = new T.Vector3();
    var handoffStartLook = new T.Vector3();
    var handoffStartHole = new T.Vector3();
    var handoffStartFov = 55;
    var handoffStartRoll = 0;
    var handoffStartScale = baseHoleScale;

    // Smoothed live pose (zero per-frame allocations)
    var curPos = new T.Vector3(0, 1.5, 16);
    var curLook = new T.Vector3(3, 0.5, -14);
    var curHole = new T.Vector3(11.5, 1.2, -7);
    var curScale = baseHoleScale;
    var curFov = 55;
    var curRoll = 0;
    var curExposure = 1.08;
    var curTilt = new T.Vector2(0.24, -0.14);

    // Smoothed mouse parallax
    var smx = 0;
    var smy = 0;

    // Pre-allocated scratch vectors
    var _targetPos = new T.Vector3();
    var _targetLook = new T.Vector3();
    var _targetHole = new T.Vector3();
    var _relVec = new T.Vector3();
    var _upVec = new T.Vector3(0, 1, 0);
    var _fwdVec = new T.Vector3();
    var _rollQuat = new T.Quaternion();
    var _origin = new T.Vector3(0, 0, 0);
    var _homeBh = new T.Vector3(11.5, 1.2, -7);

    function startIntro() {
      introActive = true;
      introTime = 0;
      handoffActive = false;
      curHole.set(0, 0, 0);
      curScale = baseHoleScale * 1.1;
      introPosCurve.getPoint(0, curPos);
      introLookCurve.getPoint(0, curLook);
      curFov = SHOTS[0].fov;
      curRoll = SHOTS[0].roll;
      curExposure = SHOTS[0].exposure;
      curTilt.set(0.22, -0.12);
    }

    function skipIntro() {
      if (!introActive) return false;
      introActive = false;
      handoffActive = true;
      handoffElapsed = 0;
      handoffStartPos.copy(curPos);
      handoffStartLook.copy(curLook);
      handoffStartHole.copy(curHole);
      handoffStartFov = curFov;
      handoffStartRoll = curRoll;
      handoffStartScale = curScale;
      if (typeof cfg.onIntroEnd === 'function') {
        try { cfg.onIntroEnd({ skipped: true }); } catch (e) {}
      }
      return true;
    }

    function isIntroActive() {
      return introActive;
    }

    function getIntroTime() {
      return introTime;
    }

    function getIntroDuration() {
      return INTRO_DURATION;
    }

    function getShotMeta(t) {
      return getShotMetaAt(typeof t === 'number' ? t : introTime);
    }

    function setRoute(routeName) {
      route = ROUTE_PRESETS[routeName] ? routeName : 'home';
      return route;
    }

    function setScrollProgress(p) {
      scrollP = clamp(Number(p) || 0, 0, 1);
      return scrollP;
    }

    function enforceSafeDistance(posVec, holeVec, holeScale, minMultiplier) {
      var mult = typeof minMultiplier === 'number' ? minMultiplier : 4.2;
      var minDist = Math.max(mult * holeScale, 3.0);
      _relVec.subVectors(posVec, holeVec);
      var dist = _relVec.length();
      if (dist < minDist) {
        if (dist < 1e-4) _relVec.set(0, 0.3, 1).normalize();
        else _relVec.divideScalar(dist);
        posVec.copy(holeVec).addScaledVector(_relVec, minDist);
      }
    }

    function applyCameraPose(camera, pos, look, fov, rollRad) {
      if (!camera) return;
      camera.position.copy(pos);
      camera.up.copy(_upVec);
      camera.lookAt(look);
      if (Math.abs(rollRad) > 0.0002) {
        _fwdVec.subVectors(look, pos).normalize();
        _rollQuat.setFromAxisAngle(_fwdVec, rollRad);
        camera.quaternion.premultiply(_rollQuat);
      }
      if (Math.abs(camera.fov - fov) > 0.015) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }

    /**
     * Advance camera state by dt seconds and apply cleanly to Three.js camera & holePos.
     * @param {number} dt - frame delta seconds (clamped internally)
     * @param {THREE.PerspectiveCamera} camera
     * @param {THREE.Vector3} [holePos] - optional Vector3 mutated in-place with updated hole position
     * @param {object} [state] - optional { mx, my, reducedMotion, calm, route, scrollP, holeScale }
     */
    function update(dt, camera, holePos, state) {
      var st = state || {};
      var safeDt = clamp(Number(dt) || 0.016, 0.001, 0.05);
      if (st.route && ROUTE_PRESETS[st.route]) route = st.route;
      if (typeof st.scrollP === 'number') scrollP = clamp(st.scrollP, 0, 1);

      var reduced = Boolean(st.reducedMotion);
      var calm = Boolean(st.calm);
      var mx = clamp(Number(st.mx) || 0, -0.5, 0.5);
      var my = clamp(Number(st.my) || 0, -0.5, 0.5);
      var mDamp = 1 - Math.exp(-safeDt * 2.4);
      smx += (mx - smx) * mDamp;
      smy += (my - smy) * mDamp;

      var introEnded = false;
      var shotMeta = getShotMetaAt(introTime);

      if (introActive) {
        introTime += safeDt * (reduced ? 1.8 : 1.0);
        if (introTime >= INTRO_DURATION) {
          introTime = INTRO_DURATION;
          introActive = false;
          introEnded = true;
          if (typeof cfg.onIntroEnd === 'function') {
            try { cfg.onIntroEnd({ skipped: false }); } catch (e) {}
          }
        }

        shotMeta = getShotMetaAt(introTime);
        var u = clamp(introTime / INTRO_DURATION, 0, 1);

        introPosCurve.getPoint(u, _targetPos);
        introLookCurve.getPoint(u, _targetLook);

        // During Shot F (12.2..14.5s), smoothly glide Gargantua from origin to Home right-of-center
        var settle = smoothstep(12.2, INTRO_DURATION, introTime);
        _targetHole.lerpVectors(_origin, _homeBh, settle);
        var targetScale = lerp(baseHoleScale * 1.08, baseHoleScale, settle);

        // Subtle disk inclination so both upper & lower gravitationally lensed arches stay heroically visible
        var tiltPitch = 0.16 + 0.06 * Math.sin(u * Math.PI * 1.4) + 0.04 * settle;
        var tiltRoll = -0.10 - 0.08 * smoothstep(0.5, 0.85, u) + 0.04 * settle;

        // Enforce strict minimum distance >= 5.2 * holeScale across Shots A–F
        enforceSafeDistance(_targetPos, _targetHole, targetScale, 5.2);

        var sDamp = 1 - Math.exp(-safeDt * 8.5);
        curPos.lerp(_targetPos, sDamp);
        curLook.lerp(_targetLook, sDamp);
        curHole.lerp(_targetHole, sDamp);
        curScale = lerp(curScale, targetScale, sDamp);
        curFov = lerp(curFov, shotMeta.fov, sDamp);
        curRoll = lerp(curRoll, reduced ? 0 : shotMeta.roll, sDamp);
        curExposure = lerp(curExposure, shotMeta.exposure, sDamp);
        curTilt.set(lerp(curTilt.x, tiltPitch, sDamp), lerp(curTilt.y, tiltRoll, sDamp));

        applyCameraPose(camera, curPos, curLook, curFov, curRoll);
        if (holePos && holePos.copy) holePos.copy(curHole);

        return {
          active: introActive,
          introEnded: introEnded,
          shotMeta: shotMeta,
          exposure: curExposure,
          holePos: curHole,
          holeScale: curScale,
          diskTilt: curTilt
        };
      }

      // Compute interactive route target + Home scrollytelling spline
      var preset = ROUTE_PRESETS[route] || ROUTE_PRESETS.home;
      var parallaxGain = reduced ? 0 : (calm ? 0.45 : 1.0);
      var targetScale2 = preset.scale;
      var targetExposure = preset.exposure;
      var targetTiltX = preset.tilt[0];
      var targetTiltY = preset.tilt[1];

      if (route === 'home') {
        homeScrollPosCurve.getPoint(scrollP, _targetPos);
        homeScrollLookCurve.getPoint(scrollP, _targetLook);
        _targetHole.set(preset.bh[0], preset.bh[1], preset.bh[2]);
        // Subtle parallax shift (restrained so typography stays rock-steady)
        _targetPos.x += smx * 1.35 * parallaxGain;
        _targetPos.y -= smy * 0.85 * parallaxGain;
        targetScale2 = baseHoleScale * (1.0 + scrollP * 0.34);
        targetExposure = lerp(1.08, 1.18, scrollP);
        targetTiltX = preset.tilt[0] + smy * 0.16 * parallaxGain + scrollP * 0.08;
        targetTiltY = preset.tilt[1] + smx * 0.18 * parallaxGain;
      } else {
        _targetPos.set(
          preset.p[0] + smx * 1.15 * parallaxGain,
          preset.p[1] - smy * 0.75 * parallaxGain,
          preset.p[2]
        );
        _targetLook.set(preset.l[0], preset.l[1], preset.l[2]);
        _targetHole.set(preset.bh[0], preset.bh[1], preset.bh[2]);
        targetTiltX = preset.tilt[0] + smy * 0.12 * parallaxGain;
        targetTiltY = preset.tilt[1] + smx * 0.14 * parallaxGain;
      }

      enforceSafeDistance(_targetPos, _targetHole, targetScale2);

      if (handoffActive) {
        handoffElapsed += safeDt;
        var hK = cubicOut(handoffElapsed / HANDOFF_DURATION);
        curPos.lerpVectors(handoffStartPos, _targetPos, hK);
        curLook.lerpVectors(handoffStartLook, _targetLook, hK);
        curHole.lerpVectors(handoffStartHole, _targetHole, hK);
        curScale = lerp(handoffStartScale, targetScale2, hK);
        curFov = lerp(handoffStartFov, preset.fov, hK);
        curRoll = lerp(handoffStartRoll, 0, hK);
        curExposure = lerp(curExposure, targetExposure, hK);
        curTilt.set(lerp(curTilt.x, targetTiltX, hK), lerp(curTilt.y, targetTiltY, hK));
        if (handoffElapsed >= HANDOFF_DURATION) {
          handoffActive = false;
        }
      } else {
        var rDamp = 1 - Math.exp(-safeDt * (reduced ? 9.0 : 3.4));
        var hDamp = 1 - Math.exp(-safeDt * (reduced ? 9.0 : 2.1));
        curPos.lerp(_targetPos, rDamp);
        curLook.lerp(_targetLook, rDamp);
        curHole.lerp(_targetHole, hDamp);
        curScale = lerp(curScale, targetScale2, hDamp);
        curFov = lerp(curFov, preset.fov, rDamp);
        curRoll = lerp(curRoll, 0, rDamp);
        curExposure = lerp(curExposure, targetExposure, hDamp);
        curTilt.set(lerp(curTilt.x, targetTiltX, hDamp), lerp(curTilt.y, targetTiltY, hDamp));
      }

      applyCameraPose(camera, curPos, curLook, curFov, curRoll);
      if (holePos && holePos.copy) holePos.copy(curHole);

      return {
        active: false,
        introEnded: false,
        shotMeta: getShotMetaAt(INTRO_DURATION),
        exposure: curExposure,
        holePos: curHole,
        holeScale: curScale,
        diskTilt: curTilt
      };
    }

    return {
      startIntro: startIntro,
      skipIntro: skipIntro,
      isIntroActive: isIntroActive,
      getIntroTime: getIntroTime,
      getIntroDuration: getIntroDuration,
      getShotMeta: getShotMeta,
      setRoute: setRoute,
      setScrollProgress: setScrollProgress,
      update: update
    };
  }

  // Lazy singleton proxy so callers can use GargantuaCamera.create(THREE) OR GargantuaCamera.startIntro() directly
  var defaultController = null;
  function getDefault() {
    if (!defaultController && global.THREE) {
      defaultController = create(global.THREE);
    }
    return defaultController;
  }

  global.GargantuaCamera = {
    SHOTS: SHOTS,
    INTRO_DURATION: INTRO_DURATION,
    ROUTE_PRESETS: ROUTE_PRESETS,
    create: create,
    startIntro: function () { var c = getDefault(); return c ? c.startIntro() : undefined; },
    skipIntro: function () { var c = getDefault(); return c ? c.skipIntro() : false; },
    isIntroActive: function () { var c = getDefault(); return c ? c.isIntroActive() : false; },
    getIntroTime: function () { var c = getDefault(); return c ? c.getIntroTime() : 0; },
    getIntroDuration: function () { return INTRO_DURATION; },
    getShotMeta: function (t) { return getShotMetaAt(typeof t === 'number' ? t : (defaultController ? defaultController.getIntroTime() : 0)); },
    setRoute: function (r) { var c = getDefault(); return c ? c.setRoute(r) : r; },
    setScrollProgress: function (p) { var c = getDefault(); return c ? c.setScrollProgress(p) : 0; },
    update: function (dt, camera, holePos, state) { var c = getDefault(); return c ? c.update(dt, camera, holePos, state) : null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
