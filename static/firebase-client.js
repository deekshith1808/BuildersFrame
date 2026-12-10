/**
 * BUILDERSFRAME — Unified Firebase Modular Web SDK Client
 * Dynamically boots official Firebase v11 ESM modules from gstatic CDN when
 * /api/firebase/config reports an active project (zero bundler required, zero overhead when offline).
 *
 * Integrated Firebase Products:
 *   1. Firebase Authentication (Google, GitHub, Email/Password, Password Reset, Anonymous Guest)
 *   2. Cloud Firestore (Real-time Stack sync, Community Room live listener, Public Builder card sync)
 *   3. Firebase Storage (Validated student avatar & project pitch deck uploads)
 *   4. Firebase Analytics (Student discovery, 3D Lab, Matchmaker, and Stack funnel events)
 *   5. Firebase Remote Config (Dynamic feature flags & AI model selection with safe defaults)
 *   6. Firebase App Check (reCAPTCHA Enterprise + localhost debug token support)
 *   7. Firebase AI Logic (Live streaming Gemini hackathon architecture planner via GoogleAIBackend)
 */
(function (global) {
  'use strict';

  const SDK_VERSION = '11.6.1';
  const CDN_BASE = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;

  const DEFAULT_REMOTE_FLAGS = {
    ai_logic_model: 'gemini-2.5-flash',
    enable_3d_lab: true,
    enable_flashlight_mode: true,
    enable_google_signin: true,
    enable_github_signin: true,
    featured_announcement: '',
    max_compare_challenges: 3
  };

  const state = {
    initialized: false,
    enabled: false,
    useEmulators: false,
    configPayload: null,
    app: null,
    auth: null,
    db: null,
    storage: null,
    analytics: null,
    remoteConfig: null,
    ai: null,
    appCheck: null,
    mods: {},
    remoteFlags: { ...DEFAULT_REMOTE_FLAGS },
    currentFirebaseUser: null,
    unsubStack: null,
    unsubCommunity: null,
    readyPromise: null
  };

  function emitStatus(detail) {
    try {
      global.dispatchEvent(new CustomEvent('bf:firebase-status', { detail }));
    } catch (e) {}
  }

  function updateFooterPill() {
    const pill = document.getElementById('bfFirebaseStatusPill');
    if (!pill) return;
    let baseTitle = '';
    if (state.enabled && state.initialized) {
      const proj = state.configPayload?.config?.projectId || 'CLOUD';
      pill.innerHTML = `<span class="bf-footer-status-dot bf-fb-dot-live" aria-hidden="true"></span>FIREBASE LIVE • ${escapeBasic(proj.toUpperCase())}`;
      baseTitle = 'Connected to Firebase Auth, Firestore, Storage, Analytics, Remote Config & AI Logic';
    } else {
      pill.innerHTML = `<span class="bf-footer-status-dot" aria-hidden="true"></span>LOCAL WORKSPACE (FIREBASE READY)`;
      baseTitle = 'Add your Firebase Web Config to .env to activate Firebase Auth, Firestore, Storage & Gemini AI Logic';
    }
    pill.dataset.baseTooltip = baseTitle;
    pill.title = pill.dataset.healthTooltip ? `${baseTitle} • ${pill.dataset.healthTooltip}` : baseTitle;
  }

  function escapeBasic(str) {
    return String(str || '').replace(/[<>&"']/g, (ch) => ({
      '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  async function init() {
    if (state.readyPromise) return state.readyPromise;
    state.readyPromise = _boot();
    return state.readyPromise;
  }

  async function _boot() {
    try {
      const res = await fetch('/api/firebase/config', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Unable to load /api/firebase/config');
      const payload = await res.json();
      state.configPayload = payload;
      state.enabled = Boolean(payload && payload.enabled && payload.config);
      state.useEmulators = Boolean(payload && payload.useEmulators);

      if (payload?.aiModel) {
        state.remoteFlags.ai_logic_model = payload.aiModel;
      }

      if (!state.enabled) {
        updateFooterPill();
        emitStatus({ enabled: false, initialized: false, services: payload?.services || {} });
        return state;
      }

      // Dynamically load Firebase Modular SDK modules from official Google CDN
      const [appMod, authMod, fsMod, storageMod] = await Promise.all([
        import(`${CDN_BASE}/firebase-app.js`),
        import(`${CDN_BASE}/firebase-auth.js`),
        import(`${CDN_BASE}/firebase-firestore.js`),
        import(`${CDN_BASE}/firebase-storage.js`)
      ]);

      state.mods = { appMod, authMod, fsMod, storageMod };
      state.app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(payload.config);
      state.auth = authMod.getAuth(state.app);
      state.db = fsMod.getFirestore(state.app);
      state.storage = storageMod.getStorage(state.app);

      // Optional Local Emulator Suite connection
      if (state.useEmulators && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        try {
          authMod.connectAuthEmulator(state.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
          fsMod.connectFirestoreEmulator(state.db, '127.0.0.1', 8080);
          storageMod.connectStorageEmulator(state.storage, '127.0.0.1', 9199);
        } catch (emuErr) {
          console.warn('[BuildersFirebase] Emulator hookup notice:', emuErr);
        }
      }

      // Optional App Check (required for production Firebase AI Logic)
      if (payload.appCheckSiteKey) {
        try {
          if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
            global.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
          }
          const appCheckMod = await import(`${CDN_BASE}/firebase-app-check.js`);
          state.mods.appCheckMod = appCheckMod;
          state.appCheck = appCheckMod.initializeAppCheck(state.app, {
            provider: new appCheckMod.ReCaptchaEnterpriseProvider(payload.appCheckSiteKey),
            isTokenAutoRefreshEnabled: true
          });
        } catch (acErr) {
          console.warn('[BuildersFirebase] App Check skipped:', acErr?.message || acErr);
        }
      }

      // Optional Firebase Analytics (only when measurementId is present and browser supports it)
      if (payload.config.measurementId) {
        try {
          const analyticsMod = await import(`${CDN_BASE}/firebase-analytics.js`);
          state.mods.analyticsMod = analyticsMod;
          if (await analyticsMod.isSupported()) {
            state.analytics = analyticsMod.getAnalytics(state.app);
          }
        } catch (anErr) {
          console.warn('[BuildersFirebase] Analytics unavailable:', anErr?.message || anErr);
        }
      }

      // Optional Firebase Remote Config
      try {
        const rcMod = await import(`${CDN_BASE}/firebase-remote-config.js`);
        state.mods.rcMod = rcMod;
        state.remoteConfig = rcMod.getRemoteConfig(state.app);
        state.remoteConfig.settings = {
          minimumFetchIntervalMillis: (location.hostname === 'localhost' ? 60_000 : 3_600_000)
        };
        state.remoteConfig.defaultConfig = {
          ai_logic_model: DEFAULT_REMOTE_FLAGS.ai_logic_model,
          enable_3d_lab: 'true',
          enable_flashlight_mode: 'true',
          enable_google_signin: 'true',
          enable_github_signin: 'true',
          featured_announcement: '',
          max_compare_challenges: '3'
        };
        await fetchRemoteFlags();
      } catch (rcErr) {
        console.warn('[BuildersFirebase] Remote Config defaults active:', rcErr?.message || rcErr);
      }

      // Optional Firebase AI Logic (Gemini Developer API via GoogleAIBackend)
      try {
        const aiMod = await import(`${CDN_BASE}/firebase-ai.js`);
        state.mods.aiMod = aiMod;
        state.ai = aiMod.getAI(state.app, { backend: new aiMod.GoogleAIBackend() });
      } catch (aiErr) {
        console.warn('[BuildersFirebase] AI Logic module not ready:', aiErr?.message || aiErr);
      }

      // Observe Firebase Auth state
      authMod.onAuthStateChanged(state.auth, (fbUser) => {
        state.currentFirebaseUser = fbUser || null;
        emitStatus({
          enabled: true,
          initialized: true,
          user: fbUser ? { uid: fbUser.uid, email: fbUser.email, displayName: fbUser.displayName, photoURL: fbUser.photoURL } : null,
          services: payload.services
        });
      });

      state.initialized = true;
      updateFooterPill();
      emitStatus({ enabled: true, initialized: true, services: payload.services, remoteFlags: state.remoteFlags });
      return state;
    } catch (err) {
      console.warn('[BuildersFirebase] Boot fallback to local mode:', err?.message || err);
      updateFooterPill();
      return state;
    }
  }

  // ------------------------------------------------------------------
  // 1. Firebase Authentication -> BuildersFrame Session Bridge
  // ------------------------------------------------------------------
  async function exchangeTokenWithBackend(fbUser, extraMeta = {}) {
    if (!fbUser) throw new Error('No authenticated Firebase user');
    const idToken = await fbUser.getIdToken(true);
    const res = await fetch('/api/auth/firebase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        id_token: idToken,
        full_name: extraMeta.full_name || fbUser.displayName || '',
        college: extraMeta.college || '',
        level: extraMeta.level || 'Intermediate',
        location: extraMeta.location || 'Coimbatore, Tamil Nadu'
      })
    });
    const data = await res.json();
    if (!res.ok || data.status !== 'success') {
      throw new Error(data.message || 'Backend Firebase token verification failed');
    }
    trackEvent('login', { method: data.provider || 'firebase' });
    return data;
  }

  async function requireReadyAuth() {
    await init();
    if (!state.enabled || !state.auth) {
      throw new Error('Firebase is not configured yet. Add FIREBASE_API_KEY, FIREBASE_PROJECT_ID, and FIREBASE_APP_ID to .env (see FIREBASE_SETUP.md).');
    }
  }

  async function signInWithGoogle() {
    await requireReadyAuth();
    const { GoogleAuthProvider, signInWithPopup } = state.mods.authMod;
    const provider = new GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');
    const result = await signInWithPopup(state.auth, provider);
    return exchangeTokenWithBackend(result.user);
  }

  async function signInWithGithub() {
    await requireReadyAuth();
    const { GithubAuthProvider, signInWithPopup } = state.mods.authMod;
    const provider = new GithubAuthProvider();
    const result = await signInWithPopup(state.auth, provider);
    return exchangeTokenWithBackend(result.user);
  }

  async function signInAsGuest() {
    await requireReadyAuth();
    const { signInAnonymously } = state.mods.authMod;
    const result = await signInAnonymously(state.auth);
    return exchangeTokenWithBackend(result.user, { full_name: 'Guest Builder' });
  }

  async function signInWithEmailPassword(email, password) {
    await requireReadyAuth();
    const { signInWithEmailAndPassword } = state.mods.authMod;
    const result = await signInWithEmailAndPassword(state.auth, email, password);
    return exchangeTokenWithBackend(result.user);
  }

  async function signUpWithEmailPassword(email, password, extraMeta = {}) {
    await requireReadyAuth();
    const { createUserWithEmailAndPassword, updateProfile } = state.mods.authMod;
    const result = await createUserWithEmailAndPassword(state.auth, email, password);
    if (extraMeta.full_name) {
      try {
        await updateProfile(result.user, { displayName: extraMeta.full_name });
      } catch (e) {}
    }
    return exchangeTokenWithBackend(result.user, extraMeta);
  }

  async function sendPasswordReset(email) {
    await requireReadyAuth();
    const { sendPasswordResetEmail } = state.mods.authMod;
    await sendPasswordResetEmail(state.auth, email);
    return true;
  }

  async function signOutFirebase() {
    if (state.auth && state.mods.authMod) {
      try {
        await state.mods.authMod.signOut(state.auth);
      } catch (e) {}
    }
    if (typeof state.unsubStack === 'function') { state.unsubStack(); state.unsubStack = null; }
    if (typeof state.unsubCommunity === 'function') { state.unsubCommunity(); state.unsubCommunity = null; }
  }

  // ------------------------------------------------------------------
  // 2. Cloud Firestore Real-Time Sync (Stack, Profile, Community)
  // ------------------------------------------------------------------
  function subscribeStackRealtime(onItems) {
    if (!state.initialized || !state.db || !state.currentFirebaseUser) return null;
    if (typeof state.unsubStack === 'function') state.unsubStack();
    const { collection, onSnapshot, orderBy, query } = state.mods.fsMod;
    const colRef = collection(state.db, 'users', state.currentFirebaseUser.uid, 'stack');
    const q = query(colRef, orderBy('updated_at', 'desc'));
    state.unsubStack = onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ problem_id: d.id, ...d.data() }));
      if (typeof onItems === 'function') onItems(items);
    }, () => {});
    return state.unsubStack;
  }

  async function saveStackItemToFirestore(problemId, payload) {
    if (!state.initialized || !state.db || !state.currentFirebaseUser || !problemId) return false;
    try {
      const { doc, setDoc, serverTimestamp } = state.mods.fsMod;
      const docRef = doc(state.db, 'users', state.currentFirebaseUser.uid, 'stack', problemId);
      await setDoc(docRef, {
        problem_id: problemId,
        stage: payload.stage || 'exploring',
        notes: String(payload.notes || '').slice(0, 2000),
        tags: Array.isArray(payload.tags) ? payload.tags.slice(0, 12) : [],
        target_hackathon_id: String(payload.target_hackathon_id || '').slice(0, 80),
        checklist: payload.checklist || {},
        updated_at: serverTimestamp()
      }, { merge: true });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function removeStackItemFromFirestore(problemId) {
    if (!state.initialized || !state.db || !state.currentFirebaseUser || !problemId) return false;
    try {
      const { doc, deleteDoc } = state.mods.fsMod;
      await deleteDoc(doc(state.db, 'users', state.currentFirebaseUser.uid, 'stack', problemId));
      return true;
    } catch (e) {
      return false;
    }
  }

  function subscribeCommunityRealtime(problemId, onMessages) {
    if (!state.initialized || !state.db || !problemId) return null;
    if (typeof state.unsubCommunity === 'function') state.unsubCommunity();
    const { collection, onSnapshot, orderBy, query, limit } = state.mods.fsMod;
    const q = query(
      collection(state.db, 'community', problemId, 'messages'),
      orderBy('created_at', 'desc'),
      limit(40)
    );
    state.unsubCommunity = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (typeof onMessages === 'function') onMessages(msgs);
    }, () => {});
    return state.unsubCommunity;
  }

  // ------------------------------------------------------------------
  // 3. Firebase Storage (Avatar & Prototype Pitch Asset Uploads)
  // ------------------------------------------------------------------
  async function uploadAvatarFile(file) {
    await requireReadyAuth();
    if (!state.currentFirebaseUser) {
      throw new Error('Sign in with Firebase Auth first to upload your avatar to Cloud Storage.');
    }
    if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      throw new Error('Avatar must be a PNG, JPEG, WebP, or GIF image.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Avatar image must be 5 MB or smaller.');
    }
    const { ref, uploadBytes, getDownloadURL } = state.mods.storageMod;
    const ext = (file.name.split('.').pop() || 'png').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'png';
    const path = `avatars/${state.currentFirebaseUser.uid}/profile_${Date.now()}.${ext}`;
    const storageRef = ref(state.storage, path);
    await uploadBytes(storageRef, file, { contentType: file.type });
    const url = await getDownloadURL(storageRef);
    trackEvent('upload_avatar', { size_kb: Math.round(file.size / 1024) });
    return url;
  }

  async function uploadProjectAsset(problemId, file) {
    await requireReadyAuth();
    if (!state.currentFirebaseUser) {
      throw new Error('Sign in with Firebase Auth first to upload project assets.');
    }
    if (!file || !(/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.type))) {
      throw new Error('Upload a PDF pitch deck or PNG/JPEG/WebP prototype screenshot.');
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('Project asset must be 10 MB or smaller.');
    }
    const { ref, uploadBytes, getDownloadURL } = state.mods.storageMod;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
    const path = `projects/${state.currentFirebaseUser.uid}/${problemId}/${Date.now()}_${safeName}`;
    const storageRef = ref(state.storage, path);
    await uploadBytes(storageRef, file, { contentType: file.type });
    const url = await getDownloadURL(storageRef);
    trackEvent('upload_project_asset', { problem_id: problemId });
    return url;
  }

  // ------------------------------------------------------------------
  // 4. Firebase Analytics
  // ------------------------------------------------------------------
  function trackEvent(eventName, params = {}) {
    if (!state.analytics || !state.mods.analyticsMod) return;
    try {
      state.mods.analyticsMod.logEvent(state.analytics, eventName, params);
    } catch (e) {}
  }

  // ------------------------------------------------------------------
  // 5. Firebase Remote Config
  // ------------------------------------------------------------------
  async function fetchRemoteFlags() {
    if (!state.remoteConfig || !state.mods.rcMod) return state.remoteFlags;
    try {
      await state.mods.rcMod.fetchAndActivate(state.remoteConfig);
      const getVal = (k) => state.mods.rcMod.getValue(state.remoteConfig, k);
      state.remoteFlags = {
        ai_logic_model: getVal('ai_logic_model').asString() || DEFAULT_REMOTE_FLAGS.ai_logic_model,
        enable_3d_lab: getVal('enable_3d_lab').asBoolean(),
        enable_flashlight_mode: getVal('enable_flashlight_mode').asBoolean(),
        enable_google_signin: getVal('enable_google_signin').asBoolean(),
        enable_github_signin: getVal('enable_github_signin').asBoolean(),
        featured_announcement: getVal('featured_announcement').asString() || '',
        max_compare_challenges: Number(getVal('max_compare_challenges').asNumber()) || 3
      };
    } catch (e) {}
    return state.remoteFlags;
  }

  // ------------------------------------------------------------------
  // 6. Firebase AI Logic (Live Streaming Gemini Hackathon Planner)
  // ------------------------------------------------------------------
  async function streamLiveGeminiBrief(problem, studentProfile, onChunk) {
    await init();
    if (!state.enabled || !state.ai || !state.mods.aiMod) {
      throw new Error('Firebase AI Logic is not configured yet. Add your Firebase Web Config to .env and enable AI Logic (Gemini Developer API) in Firebase Console.');
    }
    const { getGenerativeModel } = state.mods.aiMod;
    const modelName = state.remoteFlags.ai_logic_model || 'gemini-2.5-flash';
    const model = getGenerativeModel(state.ai, {
      model: modelName,
      generationConfig: {
        maxOutputTokens: 1600,
        temperature: 0.65
      }
    });

    const skills = Array.isArray(studentProfile?.skills) ? studentProfile.skills.join(', ') : 'Python, JavaScript';
    const prompt = [
      'You are an expert collegiate hackathon engineering mentor for BuildersFrame.',
      `Problem Code: ${problem.code || problem.id}`,
      `Title: ${problem.title}`,
      `Organization: ${problem.organization || 'Hackathon Track'}`,
      `Domain: ${problem.domain || 'General'} | Difficulty: ${problem.difficulty || 'Intermediate'}`,
      `Summary: ${problem.summary || ''}`,
      `Required Skills: ${(problem.required_skills || []).join(', ')}`,
      `Student Team Profile: Level=${studentProfile?.level || 'Intermediate'}, Team Size=${studentProfile?.teamSize || 4}, Skills=${skills}`,
      '',
      'Generate a crisp, practical 36-hour hackathon build blueprint in plain Markdown with 4 short sections:',
      '1. Recommended MVP Architecture (tailored to the student skills above)',
      '2. 36-Hour Sprint Timeline (Hours 0-8, 8-20, 20-30, 30-36)',
      '3. Core Demo Metric & Edge Case to Prove to Judges',
      '4. First 3 Concrete Repo Tasks for Hour 1'
    ].join('\n');

    trackEvent('firebase_ai_brief', { problem_code: problem.code || problem.id, model: modelName });
    const result = await model.generateContentStream(prompt);
    let fullText = '';
    for await (const chunk of result.stream) {
      const delta = chunk.text();
      if (delta) {
        fullText += delta;
        if (typeof onChunk === 'function') onChunk(fullText, delta);
      }
    }
    return { text: fullText, model: modelName };
  }

  global.BuildersFirebase = {
    init,
    isEnabled: () => state.enabled && state.initialized,
    getState: () => ({
      enabled: state.enabled,
      initialized: state.initialized,
      remoteFlags: { ...state.remoteFlags },
      services: state.configPayload?.services || {},
      user: state.currentFirebaseUser
        ? { uid: state.currentFirebaseUser.uid, email: state.currentFirebaseUser.email, displayName: state.currentFirebaseUser.displayName }
        : null
    }),
    signInWithGoogle,
    signInWithGithub,
    signInAsGuest,
    signInWithEmailPassword,
    signUpWithEmailPassword,
    sendPasswordReset,
    signOutFirebase,
    subscribeStackRealtime,
    saveStackItemToFirestore,
    removeStackItemFromFirestore,
    subscribeCommunityRealtime,
    uploadAvatarFile,
    uploadProjectAsset,
    trackEvent,
    fetchRemoteFlags,
    streamLiveGeminiBrief
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { init(); });
  } else {
    init();
  }
})(window);
