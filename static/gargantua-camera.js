/**
 * BuildersFrame · Gargantua V4 Sideways Interstellar Flyby Camera Rig (Three.js r160)
 * Exports: window.GargantuaCamera
 *
 * Implements a TRUE sweeping lateral / sideways Interstellar flyby across 6 shots (13.0s):
 * - A · Deep Flank        (0.0–2.2s): Far left-side [-28, 1.4, 14] gazing across the edge-on disk (FOV 46°)
 * - B · Sideways Glide    (2.2–4.8s): Horizontal tracking sweep [-22, 1.8, 11] -> [-11.5, 1.3, 9.2] (+5° bank, FOV 50°)
 * - C · Photon Rim Skim   (4.8–7.4s): Lateral lower-front arc [-11.5, 1.3, 9.2] -> [-1.5, -1.6, 11.2] -> [8.2, -0.6, 9.2] (-7° roll, FOV 56°, minDist >= 5.4 Rs)
 * - D · Disk Transverse   (7.4–9.8s): Skim past receding amber flank [8.2, -0.6, 9.2] -> [14.5, 2.4, 9.5] (+4° counter-bank, FOV 52°)
 * - E · Orbital Pull-Out  (9.8–11.6s): Curved pullback revealing symmetrical Gargantua silhouette (FOV 50°)
 * - F · Hero Observatory  (11.6–13.0s): Settle smoothly into Home Hero [0, 1.5, 16] looking at [3, 0.5, -14], hole [11.5, 1.2, -7] (FOV 52°)
 *
 * Camera banking cleanly tilts `camera.up` around the forward axis and resets `camera.up`
 * back to [0, 1, 0] in Shot F, Home, and all interactive routes.
 */
(function (global) {
  'use strict';

  var INTRO_DURATION = 13.0;
  var DEFAULT_HOLE_SCALE = 1.95;
  var DEG2RAD = Math.PI / 180;

  var SHOTS = [
    {
      code: 'A',
      label: 'Deep Flank',
      caption: 'Lateral approach across edge-on disk',
      start: 0.0,
      end: 2.2,
      exposure: 0.96,
      fov: 46,
      roll: 0.0
    },
    {
      code: 'B',
      label: 'Sideways Glide',
      caption: 'Tracking approaching relativistic plasma wing',
      start: 2.2,
      end: 4.8,
      exposure: 1.06,
      fov: 50,
      roll: 5.0 * DEG2RAD
    },
    {
      code: 'C',
      label: 'Photon Rim Skim',
      caption: 'Sweeping past horizon & dual lensed arches',
      start: 4.8,
      end: 7.4,
      exposure: 1.20,
      fov: 56,
      roll: -7.0 * DEG2RAD
    },
    {
      code: 'D',
      label: 'Disk Transverse',
      caption: 'Crossing receding solar-amber plasma plane',
      start: 7.4,
      end: 9.8,
      exposure: 1.16,
      fov: 52,
      roll: 4.0 * DEG2RAD
    },
    {
      code: 'E',
      label: 'Orbital Pull-Out',
      caption: 'Revealing full Gargantua gravitational symmetry',
      start: 9.8,
      end: 11.6,
      exposure: 1.10,
      fov: 50,
      roll: 0.0
    },
    {
      code: 'F',
      label: 'Hero Observatory Lock',
      caption: 'Observatory aligned — ready to explore',
      start: 11.6,
      end: 13.0,
      exposure: 1.06,
      fov: 52,
      roll: 0.0
    }
  ];

  var ROUTE_PRESETS = {
    home:       { p: [0, 1.5, 16],  l: [3, 0.5, -14],  bh: [11.5, 1.2, -7],  scale: 1.95, fov: 52, exposure: 1.06, tilt: [0.18, -0.10] },
    challenges: { p: [0, 0, 11],    l: [0, 0, -30],    bh: [28, 9, -48],     scale: 1.56, fov: 52, exposure: 0.96, tilt: [0.16, -0.08] },
    hackathons: { p: [-7, 3, 12],   l: [2, -2, -30],   bh: [-26, 6, -42],    scale: 1.56, fov: 52, exposure: 0.98, tilt: [0.18,  0.12] },
    match:      { p: [6, -2, 12],   l: [-4, 0, -30],   bh: [22, -9, -42],    scale: 1.56, fov: 52, exposure: 1.02, tilt: [0.22, -0.14] },
    stack:      { p: [0, 6, 14],    l: [0, -4, -30],   bh: [0, 13, -54],     scale: 1.48, fov: 52, exposure: 0.92, tilt: [0.15,  0.00] }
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

  function create(THREE, opts) {
    var T = THREE || global.THREE;
    if (!T) {
      throw new Error('GargantuaCamera.create requires THREE.');
    }
    var cfg = opts || {};
    var baseHoleScale = typeof cfg.holeScale === 'number' ? cfg.holeScale : DEFAULT_HOLE_SCALE;

    // -----------------------------------------------------------------------
    // TRUE SIDEWAYS / LATERAL INTERSTELLAR FLYBY SPLINES (13.0s, X: -28 -> +14.5 -> 0)
    // Black hole rests at origin during Shots A–E (scale ~2.05 -> 5.4*Rs = 11.07)
    // and smoothly translates to Home right-of-center [11.5, 1.2, -7] in Shot F.
    // -----------------------------------------------------------------------
    var introPosCurve = new T.CatmullRomCurve3([
      new T.Vector3(-28.0,  1.4, 14.0), // Shot A start (0.0s): far left deep flank
      new T.Vector3(-22.0,  1.8, 11.0), // Shot A -> B  (2.2s): beginning lateral tracking glide
      new T.Vector3(-11.5,  1.3,  9.2), // Shot B -> C  (4.8s): approaching plasma wing (+5 deg bank)
      new T.Vector3( -1.5, -1.6, 11.4), // Shot C mid   (6.1s): lower-front rim skim (-7 deg roll, >=5.4 Rs)
      new T.Vector3(  8.2, -0.6,  9.4), // Shot C -> D  (7.4s): sweeping past right rim
      new T.Vector3( 14.5,  2.4,  9.5), // Shot D -> E  (9.8s): receding amber flank (+4 deg counter-bank)
      new T.Vector3(  7.8,  2.5, 15.8), // Shot E peak (11.6s): orbital pullback showing full symmetry
      new T.Vector3(  0.0,  1.5, 16.0)  // Shot F lock (13.0s): Home Hero framing
    ], false, 'centripetal', 0.5);

    var introLookCurve = new T.CatmullRomCurve3([
      new T.Vector3( 2.8,  0.1,  0.0), // Shot A: looking slightly right across edge-on disk
      new T.Vector3( 1.2,  0.1,  0.0), // Shot B: tracking approaching wing toward horizon
      new T.Vector3( 0.0,  0.0,  0.0), // Shot C: centered on horizon & lensed arches
      new T.Vector3(-0.6,  0.0,  0.0), // Shot D: trailing across receding flank
      new T.Vector3( 0.4,  0.2, -2.5), // Shot E: framing full silhouette
      new T.Vector3( 3.0,  0.5, -14.0) // Shot F: Hero Observatory Lock
    ], false, 'centripetal', 0.5);

    // Home 4-beat scrollytelling spline (scrollP 0.0 -> 1.0)
    var homeScrollPosCurve = new T.CatmullRomCurve3([
      new T.Vector3( 0.0, 1.5, 16.0),
      new T.Vector3(-2.4, 2.0, 12.6),
      new T.Vector3( 0.8, 2.5,  9.2),
      new T.Vector3(-1.0, 1.8,  6.4),
      new T.Vector3( 0.4, 1.4,  5.2)
    ], false, 'centripetal', 0.5);

    var homeScrollLookCurve = new T.CatmullRomCurve3([
      new T.Vector3( 3.0, 0.5, -14.0),
      new T.Vector3( 3.9, 0.7, -12.4),
      new T.Vector3( 5.4, 0.8, -10.4),
      new T.Vector3( 6.8, 0.9,  -8.6),
      new T.Vector3( 8.2, 1.0,  -7.6)
    ], false, 'centripetal', 0.5);

    var introActive = false;
    var introTime = 0;
    var route = 'home';
    var scrollP = 0;

    var handoffActive = false;
    var handoffElapsed = 0;
    var HANDOFF_DURATION = 0.88;
    var handoffStartPos = new T.Vector3();
    var handoffStartLook = new T.Vector3();
    var handoffStartHole = new T.Vector3();
    var handoffStartFov = 52;
    var handoffStartRoll = 0;
    var handoffStartScale = baseHoleScale;

    var curPos = new T.Vector3(0, 1.5, 16);
    var curLook = new T.Vector3(3, 0.5, -14);
    var curHole = new T.Vector3(11.5, 1.2, -7);
    var curScale = baseHoleScale;
    var curFov = 52;
    var curRoll = 0;
    var curExposure = 1.06;
    var curTilt = new T.Vector2(0.18, -0.10);

    var smx = 0;
    var smy = 0;

    var _targetPos = new T.Vector3();
    var _targetLook = new T.Vector3();
    var _targetHole = new T.Vector3();
    var _relVec = new T.Vector3();
    var _fwdVec = new T.Vector3();
    var _rolledUp = new T.Vector3(0, 1, 0);
    var _origin = new T.Vector3(0, 0, 0);
    var _homeBh = new T.Vector3(11.5, 1.2, -7);

    function startIntro() {
      introActive = true;
      introTime = 0;
      handoffActive = false;
      curHole.set(0, 0, 0);
      curScale = baseHoleScale * 1.05;
      introPosCurve.getPoint(0, curPos);
      introLookCurve.getPoint(0, curLook);
      curFov = SHOTS[0].fov;
      curRoll = SHOTS[0].roll;
      curExposure = SHOTS[0].exposure;
      curTilt.set(0.14, -0.06);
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
      var mult = typeof minMultiplier === 'number' ? minMultiplier : 5.4;
      var minDist = Math.max(mult * holeScale, 3.5);
      _relVec.subVectors(posVec, holeVec);
      var dist = _relVec.length();
      if (dist < minDist) {
        if (dist < 1e-4) _relVec.set(0, 0.2, 1).normalize();
        else _relVec.divideScalar(dist);
        posVec.copy(holeVec).addScaledVector(_relVec, minDist);
      }
    }

    function applyCameraPose(camera, pos, look, fov, rollRad) {
      if (!camera) return;
      camera.position.copy(pos);
      if (Math.abs(rollRad) > 0.0002) {
        _fwdVec.subVectors(look, pos).normalize();
        _rolledUp.set(0, 1, 0).applyAxisAngle(_fwdVec, rollRad).normalize();
        camera.up.copy(_rolledUp);
      } else {
        camera.up.set(0, 1, 0);
      }
      camera.lookAt(look);
      if (Math.abs(camera.fov - fov) > 0.015) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }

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

        // Glide Gargantua smoothly from origin to Home right-of-center during Shot F (11.2..13.0s)
        var settle = smoothstep(11.0, INTRO_DURATION, introTime);
        _targetHole.lerpVectors(_origin, _homeBh, settle);
        var targetScale = lerp(baseHoleScale * 1.05, baseHoleScale, settle);

        // Edge-on inclined disk during sideways flyby so upper/lower lensed arches dominate
        var tiltPitch = 0.14 + 0.05 * Math.sin(u * Math.PI * 1.5) + 0.04 * settle;
        var tiltRoll = -0.06 - 0.06 * Math.sin(u * Math.PI) + 0.02 * settle;

        // Strictly enforce minDist >= 5.4 * Rs throughout the lateral flyby
        enforceSafeDistance(_targetPos, _targetHole, targetScale, 5.4);

        var sDamp = 1 - Math.exp(-safeDt * 11.0);
        curPos.lerp(_targetPos, sDamp);
        curLook.lerp(_targetLook, sDamp);
        curHole.lerp(_targetHole, sDamp);
        curScale = lerp(curScale, targetScale, sDamp);
        curFov = lerp(curFov, shotMeta.fov, sDamp);
        var desiredRoll = (reduced || settle > 0.72) ? 0 : shotMeta.roll * (1 - settle);
        curRoll = lerp(curRoll, desiredRoll, sDamp);
        if (settle >= 0.95) curRoll = 0;
        curExposure = lerp(curExposure, shotMeta.exposure, sDamp);
        curTilt.set(lerp(curTilt.x, tiltPitch, sDamp), lerp(curTilt.y, tiltRoll, sDamp));

        // Double-check live smoothed position stays strictly >= 5.4 * curScale
        enforceSafeDistance(curPos, curHole, curScale, 5.4);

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
        _targetPos.x += smx * 1.25 * parallaxGain;
        _targetPos.y -= smy * 0.80 * parallaxGain;
        targetScale2 = baseHoleScale * (1.0 + scrollP * 0.30);
        targetExposure = lerp(1.06, 1.15, scrollP);
        targetTiltX = preset.tilt[0] + smy * 0.14 * parallaxGain + scrollP * 0.06;
        targetTiltY = preset.tilt[1] + smx * 0.16 * parallaxGain;
      } else {
        _targetPos.set(
          preset.p[0] + smx * 1.1 * parallaxGain,
          preset.p[1] - smy * 0.7 * parallaxGain,
          preset.p[2]
        );
        _targetLook.set(preset.l[0], preset.l[1], preset.l[2]);
        _targetHole.set(preset.bh[0], preset.bh[1], preset.bh[2]);
        targetTiltX = preset.tilt[0] + smy * 0.10 * parallaxGain;
        targetTiltY = preset.tilt[1] + smx * 0.12 * parallaxGain;
      }

      enforceSafeDistance(_targetPos, _targetHole, targetScale2, 4.4);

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
          curRoll = 0;
        }
      } else {
        var rDamp = 1 - Math.exp(-safeDt * (reduced ? 9.0 : 3.4));
        var hDamp = 1 - Math.exp(-safeDt * (reduced ? 9.0 : 2.1));
        curPos.lerp(_targetPos, rDamp);
        curLook.lerp(_targetLook, rDamp);
        curHole.lerp(_targetHole, hDamp);
        curScale = lerp(curScale, targetScale2, hDamp);
        curFov = lerp(curFov, preset.fov, rDamp);
        curRoll = 0;
        curExposure = lerp(curExposure, targetExposure, rDamp);
        curTilt.set(lerp(curTilt.x, targetTiltX, rDamp), lerp(curTilt.y, targetTiltY, rDamp));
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
