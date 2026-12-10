/**
 * BUILDERSFRAME - Client Application Logic
 * Student Hackathon Challenge Discovery & Planning Workspace
 */

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const supportsHoverPointer = window.matchMedia('(pointer: fine)');

// Global App State
const state = {
  problems: [],
  filteredProblems: [],
  pendingProblems: [],
  pendingCount: 0,
  hackathons: [],
  stack: [],
  collaborationPosts: [],
  studentBuilders: [],
  buildersMeta: { community_notes_count: 0, open_teams_count: 0 },
  collabDirectoryMode: 'teams',
  activeCubeTrack: 'agri_drone',
  lab3dFilter: 'all',
  communityMessages: {},
  matchScoresById: {},
  lastRankedProblems: [],
  compareIds: [],
  profileDraftSkills: [],
  lastBriefProblemId: null,
  lastBriefFormat: 'brief',
  currentUser: null,
  activeView: 'home',
  activeProblemId: null,
  activeCommunityProblemId: 'sih-1601',
  selectedLocation: 'Coimbatore, Tamil Nadu',
  selectedDomain: '',
  showClosedHackathons: false,
  activeStackFilter: 'all',
  layoutMode: 'stream',
  heroFrameStep: 'problem',
  studentProfile: {
    level: 'Intermediate',
    skills: ['Python', 'OpenCV', 'React', 'FastAPI', 'Flutter'],
    domains: ['Smart Agriculture', 'Smart Mobility & Transport', 'Healthcare & Biomedical'],
    location: 'Coimbatore, Tamil Nadu',
    teamSize: 4
  },
  availableSkillsList: [
    'Python', 'TensorFlow/PyTorch', 'OpenCV', 'React', 'React Native',
    'Flutter', 'Node.js', 'FastAPI', 'Embedded C/ESP32', 'IoT / Sensors',
    'PostGIS / GIS', 'Web3 / Cryptography', 'MediaPipe', 'Signal Processing',
    'YOLOv8/v11', 'Time Series Forecasting', 'UI/UX (Figma)', 'Docker'
  ]
};

// Runtime cleanup handles
let heroMeshController = null;
let homeTurntableController = null;
let spatialCubeController = null;
let magnetLinesController = null;
let lenisInstance = null;
let countdownTimerId = null;

// Lifecycle Entrypoint
document.addEventListener('DOMContentLoaded', () => {
  initApp();
  setupKeyboardShortcuts();
});

const VALID_VIEWS = ['home', 'discovery', 'lab3d', 'matchmaker', 'stack', 'hackathons', 'community', 'collaboration'];

async function initApp() {
  initTheme();
  syncFastIntroBtn();
  const introController = startOpening3DIntro();

  renderSkillsPicker();
  updateNavIndicator();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(updateNavIndicator);
  }
  initHomeScrollObservers();
  initScrollProgressBar();
  heroMeshController = initHeroMeshCanvas();
  homeTurntableController = initHome3DTurntable();
  initLanding3DTiltCards();
  initLandingFlashlightMode();
  initMotionPrimitives();
  spatialCubeController = initInteractiveSpatialCube();
  renderLab3DModelCatalog();
  initGsapScrollAnimations();
  initConfettiCanvas();
  setupKanbanDragAndDrop();

  await fetchCurrentUser();
  if (state.currentUser && state.currentUser.full_name) {
    const tag = document.getElementById('bfIntroTagline');
    if (tag) tag.textContent = `WELCOME BACK, ${state.currentUser.full_name.toUpperCase()}`;
  }

  await Promise.all([
    fetchProblems(),
    fetchHackathons(),
    fetchUserStack(),
    fetchCollaborationPosts(),
    fetchStudentSpotlight(),
    fetchSystemHealthTelemetry()
  ]);

  loadCommunityRoom(state.activeCommunityProblemId);
  startCountdownTimer();
  updateNavIndicator();
  updateFinderMatchCount();
  updateHomeStatsFromBackend();
  updateHeroFrameFromData();
  updateLab3DLinkedProblemUI();
  renderMyVisibilityBanner();
  renderCampusSquadBalance();
  renderCompareDock();
  renderStackSprintProgress();
  applyHashRoute();
  introController.markDataReady();

  window.addEventListener('hashchange', applyHashRoute);
  window.addEventListener('resize', handleViewportResize, { passive: true });
  window.addEventListener('bf:firebase-status', applyHealthTelemetryToFooterPill);
}

// ----------------------------------------------------
// Theme Preference (Vanilla Light / Deep Moonstone Dark)
// ----------------------------------------------------
const ICON_MOON_SVG = '<svg class="ui-icon ui-icon-sm theme-icon" viewBox="0 0 24 24"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
const ICON_SUN_SVG = '<svg class="ui-icon ui-icon-sm theme-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>';

function initTheme() {
  let saved = 'light';
  try {
    if (localStorage.getItem('bf_theme') === 'dark') saved = 'dark';
  } catch (e) {}
  applyTheme(saved, false);
}

function applyTheme(theme, persist = true) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  if (persist) {
    try {
      localStorage.setItem('bf_theme', isDark ? 'dark' : 'light');
    } catch (e) {}
  }
  syncThemeControls(isDark);
  if (heroMeshController && typeof heroMeshController.setTheme === 'function') {
    heroMeshController.setTheme(isDark);
  }
  if (homeTurntableController && typeof homeTurntableController.setTheme === 'function') {
    homeTurntableController.setTheme(isDark);
  }
  if (spatialCubeController && typeof spatialCubeController.setTheme === 'function') {
    spatialCubeController.setTheme(isDark);
  }
  if (magnetLinesController && typeof magnetLinesController.setTheme === 'function') {
    magnetLinesController.setTheme(isDark);
  }
}

function syncThemeControls(isDark) {
  const desktopBtn = document.getElementById('themeToggleBtn');
  const desktopLabel = document.getElementById('themeToggleLabel');
  const mobileBtn = document.getElementById('mobileThemeToggleBtn');
  const dockThemeBtn = document.querySelector('.bf-dock-item[data-dock-action="theme"]');
  if (desktopBtn) {
    desktopBtn.setAttribute('aria-checked', isDark ? 'true' : 'false');
    desktopBtn.classList.toggle('is-dark', isDark);
    desktopBtn.title = isDark ? 'Mode: Moonstone Night — Click for Vanilla Day' : 'Mode: Vanilla Day — Click for Moonstone Night';
  }
  if (desktopLabel) desktopLabel.textContent = isDark ? 'Dark mode active' : 'Light mode active';
  if (dockThemeBtn) {
    dockThemeBtn.classList.toggle('active', isDark);
    dockThemeBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }
  if (mobileBtn) {
    mobileBtn.textContent = isDark ? 'Switch to Vanilla Day Mode' : 'Switch to Moonstone Night Mode';
  }
}

function toggleTheme() {
  const isCurrentlyDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = isCurrentlyDark ? 'light' : 'dark';
  const switchBtn = document.getElementById('themeToggleBtn');
  if (switchBtn) {
    switchBtn.classList.remove('is-pulsing');
    void switchBtn.offsetWidth;
    switchBtn.classList.add('is-pulsing');
    setTimeout(() => switchBtn.classList.remove('is-pulsing'), 560);
  }
  applyTheme(next, true);
  showToast(next === 'dark' ? 'Moonstone Night mode enabled' : 'Vanilla Day mode enabled');
}

// ----------------------------------------------------
// 3D Opening Intro (Fast-on-Reload & Replay Controls)
// ----------------------------------------------------
function isFastIntroEnabled() {
  try {
    return localStorage.getItem('bf_fast_intro') === '1';
  } catch (e) {
    return false;
  }
}

function syncFastIntroBtn() {
  const btn = document.getElementById('bfIntroFastToggle');
  if (!btn) return;
  const enabled = isFastIntroEnabled();
  btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  btn.textContent = enabled ? 'Fast on reload: On' : 'Fast on reload: Off';
}

function toggleFastIntroPreference() {
  const next = !isFastIntroEnabled();
  try {
    localStorage.setItem('bf_fast_intro', next ? '1' : '0');
  } catch (e) {}
  syncFastIntroBtn();
  showToast(next ? 'Fast 0.65s intro enabled for reloads' : 'Full 3D intro restored for reloads');
}

function replayOpening3DIntro() {
  if (prefersReducedMotion.matches) {
    showToast('Reduced motion is enabled in your OS settings');
    return;
  }
  const overlay = document.getElementById('bfIntroOverlay');
  const progressBar = document.getElementById('bfIntroProgressBar');
  if (!overlay) return;
  if (typeof activeIntroCleanup === 'function') {
    activeIntroCleanup(true);
  }
  if (progressBar) progressBar.style.transform = 'scaleX(0.06)';
  overlay.classList.remove('exiting');
  overlay.classList.add('active');
  document.body.classList.remove('intro-revealing');
  document.body.classList.add('intro-active');
  syncFastIntroBtn();
  const controller = startOpening3DIntro({ forceFull: true });
  controller.markDataReady();
}

let activeIntroCleanup = null;

function skipOpening3DIntro() {
  if (typeof activeIntroCleanup === 'function') {
    activeIntroCleanup(true);
  }
}

function startOpening3DIntro({ forceFull = false } = {}) {
  const overlay = document.getElementById('bfIntroOverlay');
  const canvas = document.getElementById('bfIntroCanvas');
  const progressBar = document.getElementById('bfIntroProgressBar');

  const clearFlags = () => {
    try {
      sessionStorage.removeItem('bf_just_logged_in');
      sessionStorage.removeItem('bf_welcome_name');
    } catch (e) {}
  };

  if (!overlay || prefersReducedMotion.matches || !overlay.classList.contains('active')) {
    if (overlay) overlay.classList.remove('active', 'exiting');
    document.body.classList.remove('intro-active', 'intro-revealing');
    clearFlags();
    syncSmoothScrollAfterIntro();
    return { markDataReady: () => {} };
  }

  const MIN_DURATION_MS = (!forceFull && isFastIntroEnabled()) ? 750 : 2150;
  const startTime = performance.now();
  let dataReady = false;
  let finished = false;
  let warpExiting = false;
  let rafId = null;

  // Phase 1 Light-Fall Streaks & Luminous Bokeh Particles (No cube!)
  const lightStreaks = Array.from({ length: 32 }, (_, idx) => ({
    xFrac: (idx + 0.5) / 32 + (((idx * 37) % 11) - 5) * 0.004,
    y: -0.25 - ((idx * 19) % 17) * 0.06,
    len: 95 + (idx % 5) * 42,
    speed: 14 + (idx % 4) * 5.5,
    width: idx % 4 === 0 ? 2.2 : 1.15,
    warm: idx % 3 === 0
  }));

  const dustMotes = Array.from({ length: 48 }, (_, idx) => ({
    x: ((Math.sin(idx * 12.9898) * 43758.5453) % 1 + 1) % 1,
    y: ((Math.sin(idx * 78.233) * 19341.123) % 1 + 1) % 1,
    vy: 0.45 + (idx % 4) * 0.25,
    r: 1.0 + (idx % 3) * 0.65
  }));

  const ctx = canvas ? canvas.getContext('2d') : null;
  let cw = 0;
  let ch = 0;

  const resizeCanvas = () => {
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth;
    ch = window.innerHeight;
    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });

  const onEscapeKey = (e) => {
    if (e.key === 'Escape') {
      finishIntro(true);
    }
  };
  document.addEventListener('keydown', onEscapeKey);

  function finishIntro(immediate = false) {
    if (finished) return;
    finished = true;
    warpExiting = true;
    activeIntroCleanup = null;
    document.removeEventListener('keydown', onEscapeKey);
    clearFlags();

    if (progressBar) progressBar.style.transform = 'scaleX(1)';
    document.body.classList.remove('intro-active');
    document.body.classList.add('intro-revealing');
    overlay.classList.add('exiting');
    syncSmoothScrollAfterIntro();

    const cleanupDelay = immediate ? 240 : 620;
    setTimeout(() => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('resize', resizeCanvas);
      overlay.classList.remove('active', 'exiting');
      document.body.classList.remove('intro-revealing');
      updateNavIndicator();
      syncSmoothScrollAfterIntro();
    }, cleanupDelay);
  }

  activeIntroCleanup = finishIntro;

  function renderFrame(now) {
    if (!ctx) return;
    if (document.hidden) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }

    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / MIN_DURATION_MS);
    if (progressBar && !finished) {
      const easedBar = 1 - Math.pow(1 - progress, 2.2);
      progressBar.style.transform = `scaleX(${(0.06 + easedBar * 0.94).toFixed(3)})`;
    }

    ctx.clearRect(0, 0, cw, ch);
    const cx = cw * 0.5;
    const horizonY = ch * 0.64;

    // 1. Subtle Blueprint Horizon Floor illuminated after light fall lands
    const floorReveal = Math.min(1, Math.max(0, (elapsed - 220) / 620));
    if (floorReveal > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(76, 157, 176, ${(0.18 * floorReveal).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 36, horizonY);
        ctx.lineTo(cx + i * 220, ch + 40);
        ctx.stroke();
      }
      const gridScroll = (elapsed * 0.04) % 48;
      for (let row = 0; row < 7; row++) {
        const t = (row * 48 + gridScroll) / (7 * 48);
        const y = horizonY + Math.pow(t, 1.8) * (ch - horizonY + 40);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Phase 1: Cascading Vertical Light-Fall Beams dropping swiftly from top
    const fallBoost = warpExiting ? 2.4 : 1;
    lightStreaks.forEach((s) => {
      s.y += (s.speed * fallBoost) / Math.max(ch, 500);
      if (s.y > 1.25 && elapsed < MIN_DURATION_MS * 0.65) {
        s.y = -0.3;
      }
      const px = s.xFrac * cw;
      const py = s.y * ch;
      const grad = ctx.createLinearGradient(px, py - s.len, px, py);
      if (s.warm) {
        grad.addColorStop(0, 'rgba(255, 235, 175, 0)');
        grad.addColorStop(0.7, 'rgba(255, 235, 175, 0.38)');
        grad.addColorStop(1, 'rgba(255, 248, 224, 0.92)');
      } else {
        grad.addColorStop(0, 'rgba(76, 157, 176, 0)');
        grad.addColorStop(0.7, 'rgba(76, 157, 176, 0.42)');
        grad.addColorStop(1, 'rgba(154, 214, 226, 0.86)');
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(px, py - s.len);
      ctx.lineTo(px, py);
      ctx.stroke();
    });

    // 3. Soft Descending Atmospheric Sparks
    dustMotes.forEach((m) => {
      m.y += (m.vy * (warpExiting ? 4.5 : 1)) / Math.max(ch, 500);
      if (m.y > 1.02) m.y = -0.02;
      const alpha = 0.22 + 0.36 * Math.sin(elapsed * 0.004 + m.x * 18);
      ctx.fillStyle = `rgba(247, 247, 238, ${Math.max(0.08, alpha).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(m.x * cw, m.y * ch, m.r, 0, Math.PI * 2);
      ctx.fill();
    });

    if (!finished && progress >= 1 && dataReady) {
      finishIntro(false);
    }

    if (!finished || warpExiting) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  rafId = requestAnimationFrame(renderFrame);

  // Failsafe so slow network never traps user on the intro screen
  setTimeout(() => {
    dataReady = true;
    if (!finished) finishIntro(false);
  }, 3400);

  return {
    markDataReady: () => {
      dataReady = true;
      if (!finished && (performance.now() - startTime) >= MIN_DURATION_MS) {
        finishIntro(false);
      }
    }
  };
}

async function fetchCurrentUser() {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) return;
    const data = await res.json();
    if (data.authenticated && data.user) {
      state.currentUser = data.user;
      applyAuthenticatedProfile(data.user);
    } else {
      state.currentUser = null;
    }
  } catch (err) {
    console.warn('Auth session check skipped:', err);
  }
  renderAuthControls();
}

function applyAuthenticatedProfile(user) {
  if (!user) return;
  if (user.level) state.studentProfile.level = user.level;
  if (Array.isArray(user.skills) && user.skills.length > 0) {
    state.studentProfile.skills = [...user.skills];
    user.skills.forEach(s => {
      if (!state.availableSkillsList.includes(s)) state.availableSkillsList.push(s);
    });
  }
  if (Array.isArray(user.domains) && user.domains.length > 0) {
    state.studentProfile.domains = [...user.domains];
  }
  if (user.location) {
    state.selectedLocation = user.location;
    state.studentProfile.location = user.location;
  }
  if (user.team_size) {
    state.studentProfile.teamSize = Number(user.team_size) || 4;
  }

  // Sync profile controls into Matchmaker and Header selectors
  renderSkillsPicker();
  selectStudentLevel(state.studentProfile.level);

  const teamSelect = document.getElementById('teamSizeSelect');
  if (teamSelect) teamSelect.value = String(state.studentProfile.teamSize);

  document.querySelectorAll('#domainCheckboxGroup input[type="checkbox"]').forEach(cb => {
    cb.checked = state.studentProfile.domains.includes(cb.value);
  });

  const locSelect = document.getElementById('userLocationSelect');
  if (locSelect && Array.from(locSelect.options).some(o => o.value === state.selectedLocation)) {
    locSelect.value = state.selectedLocation;
  }
  const mobLocSelect = document.getElementById('mobileLocationSelect');
  if (mobLocSelect && Array.from(mobLocSelect.options).some(o => o.value === state.selectedLocation)) {
    mobLocSelect.value = state.selectedLocation;
  }
}

function renderAuthControls() {
  const desktopHost = document.getElementById('headerAuthContainer');
  const mobileHost = document.getElementById('mobileAuthContainer');
  const syncBanner = document.getElementById('matchProfileSyncBanner');
  const welcomeEl = document.getElementById('homeHeroWelcome');
  const user = state.currentUser;

  if (welcomeEl) {
    if (user && user.full_name) {
      welcomeEl.textContent = `Welcome, ${user.full_name}`;
      welcomeEl.style.display = 'inline-flex';
    } else {
      welcomeEl.textContent = '';
      welcomeEl.style.display = 'none';
    }
  }

  if (desktopHost) {
    if (user) {
      const reviewAction = user.is_developer
        ? `<a href="/review" class="btn btn-outline btn-sm" title="Open Protected Admin Review Queue">Review</a>`
        : '';
      desktopHost.innerHTML = `
        ${reviewAction}
        <button type="button" class="btn btn-outline btn-sm" id="headerProfileBtn" onclick="openProfileModal()" title="Edit your student profile &amp; skills">Profile</button>
        <button type="button" class="btn btn-outline btn-sm" id="headerSignOutBtn" onclick="logoutUser()" title="Signed in as ${escapeHtml(user.full_name)} (${escapeHtml(user.email)})">Sign out</button>
      `;
    } else {
      desktopHost.innerHTML = `<a href="/login" class="btn btn-primary btn-sm" id="headerLoginLink">Sign In</a>`;
    }
  }

  if (mobileHost) {
    if (user) {
      const reviewMobAction = user.is_developer
        ? `<a href="/review" class="btn btn-soft btn-sm" style="width:100%; justify-content:center; margin-bottom:0.45rem;" onclick="closeMobileMenu();">Open Protected Admin Review</a>`
        : '';
      mobileHost.innerHTML = `
        ${reviewMobAction}
        <div class="mobile-user-card">
          <div>
            <strong>Welcome, ${escapeHtml(user.full_name)}</strong>
            <div style="font-size:0.72rem; color:var(--text-subtle);">${escapeHtml(user.level)} • ${escapeHtml(user.location)}</div>
          </div>
          <div style="display:flex; gap:0.4rem;">
            <button type="button" class="btn btn-outline btn-sm" onclick="closeMobileMenu(); openProfileModal();">Profile</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="logoutUser()">Sign out</button>
          </div>
        </div>
      `;
    } else {
      mobileHost.innerHTML = `<a href="/login" class="btn btn-primary btn-sm" style="width:100%; justify-content:center;" id="mobileLoginLink">Sign In / Create Builder Account</a>`;
    }
  }

  if (syncBanner) {
    if (user) {
      syncBanner.classList.add('signed-in');
      syncBanner.innerHTML = `
        <span>Signed in as <strong>${escapeHtml(user.full_name)}</strong> — scores &amp; saved stack sync to your account.</span>
        <span style="font-family:var(--font-mono); font-size:0.7rem;">${escapeHtml(user.level)}</span>
      `;
    } else {
      syncBanner.classList.remove('signed-in');
      syncBanner.innerHTML = `
        <span>Sign in to save your builder profile &amp; stack automatically across sessions.</span>
        <a href="/login" class="inline-auth-link">Sign in →</a>
      `;
    }
  }
}

async function logoutUser() {
  try {
    if (window.BuildersFirebase && typeof window.BuildersFirebase.signOutFirebase === 'function') {
      await window.BuildersFirebase.signOutFirebase();
    }
    await fetch('/api/auth/logout', { method: 'POST' });
    state.currentUser = null;
    renderAuthControls();
    await fetchUserStack();
    updateHomeStatsFromBackend();
    renderMyVisibilityBanner();
    showToast('Signed out of builder session');
  } catch (err) {
    showToast('Unable to sign out cleanly', 'error');
  }
}

function handleViewportResize() {
  updateNavIndicator();
  if (window.innerWidth > 1240) {
    closeMobileMenu();
  }
}

// ----------------------------------------------------
// Student Profile Settings Modal
// ----------------------------------------------------
function openProfileModalOrLogin() {
  if (state.currentUser) {
    openProfileModal();
  } else {
    showToast('Sign in to customize your Builder Profile');
    setTimeout(() => { window.location.href = '/login'; }, 240);
  }
}

function openProfileModal() {
  const user = state.currentUser;
  const nameEl = document.getElementById('profFullName');
  const collegeEl = document.getElementById('profCollege');
  const levelEl = document.getElementById('profLevel');
  const locEl = document.getElementById('profLocation');
  const teamEl = document.getElementById('profTeamSize');
  const availEl = document.getElementById('profAvailability');
  const githubEl = document.getElementById('profGithubUrl');
  const bioEl = document.getElementById('profBio');
  const showDirEl = document.getElementById('profShowDirectory');

  if (nameEl) nameEl.value = user?.full_name || 'Student Builder';
  if (collegeEl) collegeEl.value = user?.college || '';
  if (levelEl) levelEl.value = user?.level || state.studentProfile.level || 'Intermediate';
  if (locEl) {
    const loc = user?.location || state.selectedLocation || 'Coimbatore, Tamil Nadu';
    if (Array.from(locEl.options).some(o => o.value === loc)) locEl.value = loc;
  }
  if (teamEl) teamEl.value = String(user?.team_size || state.studentProfile.teamSize || 4);
  if (availEl) availEl.value = user?.availability_status || 'Looking for Team';
  if (githubEl) githubEl.value = user?.github_url || '';
  if (bioEl) bioEl.value = user?.bio || '';
  if (showDirEl) showDirEl.checked = user ? (user.show_in_directory !== false) : true;

  const initialSkills = (user && Array.isArray(user.skills) && user.skills.length)
    ? user.skills
    : state.studentProfile.skills;
  state.profileDraftSkills = [...initialSkills];
  renderProfileSkillsPicker();
  openModal('profileModal');
}

function renderProfileSkillsPicker() {
  const container = document.getElementById('profileSkillsPicker');
  if (!container) return;
  container.innerHTML = state.availableSkillsList.map(skill => {
    const isSelected = state.profileDraftSkills.includes(skill);
    return `
      <button type="button" class="skill-selectable ${isSelected ? 'selected' : ''}" aria-pressed="${isSelected}" onclick="toggleProfileSkill('${escapeHtml(skill)}')">
        ${escapeHtml(skill)}
      </button>
    `;
  }).join('');
}

function toggleProfileSkill(skill) {
  const idx = state.profileDraftSkills.indexOf(skill);
  if (idx >= 0) {
    state.profileDraftSkills.splice(idx, 1);
  } else {
    state.profileDraftSkills.push(skill);
  }
  renderProfileSkillsPicker();
}

async function saveProfileModal() {
  const saveBtn = document.getElementById('saveProfileBtn');
  const fullName = (document.getElementById('profFullName')?.value || '').trim();
  const college = (document.getElementById('profCollege')?.value || '').trim();
  const level = document.getElementById('profLevel')?.value || 'Intermediate';
  const location = document.getElementById('profLocation')?.value || 'Coimbatore, Tamil Nadu';
  const teamSize = Math.max(1, Math.min(6, parseInt(document.getElementById('profTeamSize')?.value || '4', 10) || 4));
  const availabilityStatus = document.getElementById('profAvailability')?.value || 'Looking for Team';
  const githubUrl = (document.getElementById('profGithubUrl')?.value || '').trim();
  const bio = (document.getElementById('profBio')?.value || '').trim();
  const photoUrl = (document.getElementById('profPhotoUrl')?.value || state.currentUser?.photo_url || '').trim();
  const showInDirectory = document.getElementById('profShowDirectory')?.checked !== false;
  const skills = state.profileDraftSkills.length ? [...state.profileDraftSkills] : ['Python'];

  if (!fullName) {
    showToast('Please enter your full name', 'error');
    return;
  }
  if (githubUrl && !githubUrl.startsWith('http://') && !githubUrl.startsWith('https://')) {
    showToast('Portfolio / GitHub URL must start with https:// or http://', 'error');
    return;
  }

  if (!state.currentUser) {
    state.studentProfile.level = level;
    state.studentProfile.location = location;
    state.selectedLocation = location;
    state.studentProfile.teamSize = teamSize;
    state.studentProfile.skills = skills;
    renderSkillsPicker();
    selectStudentLevel(level);
    closeModal('profileModal');
    showToast('Updated local preferences — sign in to publish your public Builder Card');
    return;
  }

  if (saveBtn) saveBtn.disabled = true;
  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: fullName,
        college,
        level,
        location,
        team_size: teamSize,
        skills,
        domains: state.studentProfile.domains,
        availability_status: availabilityStatus,
        github_url: githubUrl,
        bio,
        photo_url: photoUrl,
        show_in_directory: showInDirectory
      })
    });
    const data = await res.json();
    if (!res.ok || data.status !== 'success') {
      throw new Error(data.message || `HTTP ${res.status}`);
    }
    state.currentUser = data.user;
    applyAuthenticatedProfile(data.user);
    renderAuthControls();
    renderMyVisibilityBanner();
    updateHomeStatsFromBackend();
    await fetchStudentSpotlight();
    if (state.activeView === 'hackathons') renderHackathons();
    if (state.activeView === 'matchmaker') runPersonalizationMatching();
    closeModal('profileModal');
    showToast('Student profile & visibility card saved');
  } catch (err) {
    showToast(err.message || 'Could not update profile', 'error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

// ----------------------------------------------------
// Navigation, Hash Routing, Mobile Menu & Section Scrolling
// ----------------------------------------------------
function pushHashRoute(route) {
  const target = `#${route}`;
  if (window.location.hash !== target) {
    try {
      window.history.pushState(null, '', target);
    } catch (e) {
      window.location.hash = target;
    }
  }
}

function replaceHashRoute(route) {
  const target = `#${route}`;
  if (window.location.hash !== target) {
    try {
      window.history.replaceState(null, '', target);
    } catch (e) {
      window.location.hash = target;
    }
  }
}

function applyHashRoute() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  if (!raw) return;

  if (raw.startsWith('problem/')) {
    const probId = decodeURIComponent(raw.slice('problem/'.length)).trim();
    const exists = state.problems.find(p => p.id === probId || (p.code || '').toLowerCase() === probId.toLowerCase());
    if (exists) {
      if (state.activeView === 'home') {
        switchView('discovery', { updateHash: false });
      }
      openProblemDossier(exists.id, { updateHash: false });
    }
    return;
  }

  if (raw.startsWith('lab3d/')) {
    const modelKey = decodeURIComponent(raw.slice('lab3d/'.length)).trim();
    if (state.activeView !== 'lab3d') {
      switchView('lab3d', { updateHash: false });
    }
    if (modelKey) {
      selectSpatialCubeTrack(modelKey);
    }
    return;
  }

  const normalized = raw.toLowerCase();
  if (VALID_VIEWS.includes(normalized)) {
    const dossier = document.getElementById('dossierModal');
    if (dossier && dossier.classList.contains('active')) {
      closeModal('dossierModal', { skipHashRestore: true });
    }
    if (state.activeView !== normalized) {
      switchView(normalized, { updateHash: false });
    }
  }
}

async function copyTextToClipboard(text, successMsg = 'Copied to clipboard') {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(successMsg);
  } catch (err) {
    showToast('Copy failed — please copy manually', 'error');
  }
}

function copyCurrentProblemLink() {
  const probId = state.activeProblemId;
  if (!probId) return;
  const shareUrl = `${window.location.origin}/#problem/${encodeURIComponent(probId)}`;
  copyTextToClipboard(shareUrl, 'Shareable challenge link copied');
}

function switchView(viewName, { updateHash = true } = {}) {
  state.activeView = viewName;
  if (updateHash) {
    pushHashRoute(viewName);
  }
  closeMobileMenu();

  document.querySelectorAll('.nav-item').forEach(btn => {
    const isActive = btn.dataset.view === viewName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-current', isActive ? 'page' : 'false');
  });

  document.querySelectorAll('.mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  document.querySelectorAll('.bf-dock-item[data-dock-view]').forEach(btn => {
    const isActive = btn.dataset.dockView === viewName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-current', isActive ? 'page' : 'false');
  });

  if (window.BuildersFirebase && typeof window.BuildersFirebase.trackEvent === 'function') {
    window.BuildersFirebase.trackEvent('view_workspace_tab', { view_name: viewName });
  }
  updateNavIndicator();

  document.querySelectorAll('.view-section').forEach(sec => {
    sec.classList.remove('active');
  });

  const targetSec = document.getElementById(`${viewName}View`);
  if (targetSec) {
    targetSec.classList.add('active');
    requestAnimationFrame(() => {
      if (window.BuildersMotionPrimitives && typeof window.BuildersMotionPrimitives.refresh === 'function') {
        window.BuildersMotionPrimitives.refresh(targetSec);
      }
    });
  }

  // Run WebGL canvases strictly in their active viewport (Hero & Turntable on Home, 3D Lab on Lab3D)
  const isHome = viewName === 'home';
  const isLab3d = viewName === 'lab3d';
  if (!isHome && document.body.classList.contains('flashlight-mode')) {
    toggleFlashlightMode(false, { silent: true });
  }
  if (heroMeshController) {
    heroMeshController.setActiveView(isHome);
    if (isHome) {
      requestAnimationFrame(() => heroMeshController?.resize?.());
    }
  }
  if (homeTurntableController) {
    homeTurntableController.setActiveView(isHome);
    if (isHome) {
      requestAnimationFrame(() => homeTurntableController?.resize?.());
    }
  }
  if (spatialCubeController) {
    spatialCubeController.setActiveView(isLab3d);
  }
  if (magnetLinesController) {
    magnetLinesController.setActiveView(isHome);
  }

  if (isLab3d) {
    renderLab3DModelCatalog();
    selectSpatialCubeTrack(state.activeCubeTrack || 'agri_drone');
    requestAnimationFrame(() => {
      spatialCubeController?.resize?.();
    });
  } else if (viewName === 'stack') {
    renderKanbanBoard();
  } else if (viewName === 'hackathons') {
    renderHackathons();
  } else if (viewName === 'community') {
    renderCommunitySidebar();
    loadCommunityRoom(state.activeCommunityProblemId);
  } else if (viewName === 'collaboration') {
    renderCollaborationView();
  } else if (viewName === 'matchmaker' && !document.getElementById('rankedProblemsList')?.children.length) {
    runPersonalizationMatching();
  }

  if (lenisInstance && typeof lenisInstance.scrollTo === 'function') {
    if (typeof lenisInstance.resize === 'function') lenisInstance.resize();
    lenisInstance.scrollTo(0, { immediate: true });
  } else {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion.matches ? 'auto' : 'smooth'
    });
  }
  if (window.ScrollTrigger && typeof window.ScrollTrigger.refresh === 'function') {
    setTimeout(() => window.ScrollTrigger.refresh(), 140);
  }
}

function toggleMobileMenu() {
  const drawer = document.getElementById('mobileNavDrawer');
  const btn = document.getElementById('mobileMenuBtn');
  const label = document.getElementById('mobileMenuBtnLabel');
  if (!drawer || !btn) return;

  const isOpening = drawer.hasAttribute('hidden');
  if (isOpening) {
    drawer.removeAttribute('hidden');
    btn.setAttribute('aria-expanded', 'true');
    if (label) label.textContent = 'Close';
  } else {
    closeMobileMenu();
  }
}

function closeMobileMenu() {
  const drawer = document.getElementById('mobileNavDrawer');
  const btn = document.getElementById('mobileMenuBtn');
  const label = document.getElementById('mobileMenuBtnLabel');
  if (drawer) drawer.setAttribute('hidden', '');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (label) label.textContent = 'Menu';
}

function switchViewFromMobile(viewName) {
  switchView(viewName);
}

function syncLocationFromMobile(newLoc) {
  const desktopSel = document.getElementById('userLocationSelect');
  if (desktopSel) desktopSel.value = newLoc;
  handleLocationChange(newLoc);
}

function scrollToPageTop() {
  window.scrollTo({
    top: 0,
    behavior: prefersReducedMotion.matches ? 'auto' : 'smooth'
  });
}

function scrollToHomeSection(event, sectionId) {
  if (event) event.preventDefault();
  if (state.activeView !== 'home') {
    switchView('home');
  }
  const el = document.getElementById(sectionId);
  if (el) {
    if (lenisInstance && typeof lenisInstance.scrollTo === 'function' && !prefersReducedMotion.matches) {
      lenisInstance.scrollTo(el, { offset: -76, duration: 1.05 });
    } else {
      el.scrollIntoView({
        behavior: prefersReducedMotion.matches ? 'auto' : 'smooth',
        block: 'start'
      });
    }
  }
}

function updateNavIndicator() {
  const nav = document.getElementById('mainNav');
  const indicator = document.getElementById('navIndicatorPill');
  if (!nav || !indicator || nav.offsetParent === null) return;

  const activeBtn = nav.querySelector('.nav-item.active');
  if (!activeBtn) {
    indicator.style.opacity = '0';
    return;
  }

  indicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  indicator.style.width = `${activeBtn.offsetWidth}px`;
  indicator.style.opacity = '1';
}

// ----------------------------------------------------
// Hero Modular Frame & Calm Ambient Canvas (Lifecycle-Managed)
// ----------------------------------------------------
function selectHeroFrameStep(stepName) {
  state.heroFrameStep = stepName;

  document.querySelectorAll('.frame-tab').forEach(tab => {
    const active = tab.dataset.frameStep === stepName;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  document.querySelectorAll('.schematic-node').forEach(node => {
    node.classList.toggle('active', node.dataset.step === stepName);
  });

  const panelMap = {
    problem: 'framePanelProblem',
    fit: 'framePanelFit',
    plan: 'framePanelPlan'
  };

  Object.entries(panelMap).forEach(([key, panelId]) => {
    const el = document.getElementById(panelId);
    if (!el) return;
    if (key === stepName) {
      el.removeAttribute('hidden');
      el.classList.add('active');
    } else {
      el.setAttribute('hidden', '');
      el.classList.remove('active');
    }
  });

  const frameCard = document.getElementById('heroFrameCard');
  if (frameCard && !prefersReducedMotion.matches) {
    frameCard.classList.remove('is-turning');
    void frameCard.offsetWidth;
    frameCard.classList.add('is-turning');
  }
}

function initScrollProgressBar() {
  const bar = document.getElementById('scrollProgressBar');
  if (!bar) return;
  let rafId = null;
  const paintProgress = () => {
    rafId = null;
    const doc = document.documentElement;
    const maxScroll = Math.max(doc.scrollHeight - window.innerHeight, 0);
    const pct = maxScroll > 0 ? Math.min(100, (window.scrollY / maxScroll) * 100) : 0;
    bar.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
  };
  const scheduleProgress = () => {
    if (!rafId) rafId = requestAnimationFrame(paintProgress);
  };
  window.addEventListener('scroll', scheduleProgress, { passive: true });
  paintProgress();
}

function attachCard3DTilt(containerSelector, cardSelector) {
  const container = document.querySelector(containerSelector);
  if (!container || !supportsHoverPointer.matches || prefersReducedMotion.matches) return;

  let rafPending = false;
  let lastCard = null;
  let lastX = 0;
  let lastY = 0;

  container.addEventListener('pointermove', (e) => {
    if (prefersReducedMotion.matches || draggingStackItem) return;
    const card = e.target.closest(cardSelector);
    if (!card || card.classList.contains('dragging')) return;
    lastCard = card;
    lastX = e.clientX;
    lastY = e.clientY;
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      if (!lastCard || lastCard.classList.contains('dragging')) return;
      const rect = lastCard.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = ((lastX - rect.left) / rect.width) * 100;
      const py = ((lastY - rect.top) / rect.height) * 100;
      const rotY = ((px / 100 - 0.5) * 4.4).toFixed(2);
      const rotX = ((py / 100 - 0.5) * -3.6).toFixed(2);
      lastCard.style.setProperty('--mx', `${px.toFixed(1)}%`);
      lastCard.style.setProperty('--my', `${py.toFixed(1)}%`);
      lastCard.style.transform = `perspective(950px) translateY(-5px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    });
  }, { passive: true });

  container.addEventListener('pointerout', (e) => {
    const card = e.target.closest(cardSelector);
    if (!card) return;
    if (!card.contains(e.relatedTarget)) {
      if (lastCard === card) lastCard = null;
      card.style.transform = '';
    }
  }, { passive: true });
}

function initHeroFrameParallax() {
  const widget = document.getElementById('buildersFrameVisual');
  if (!widget || !supportsHoverPointer.matches || prefersReducedMotion.matches) return;

  let rafPending = false;
  let lx = 0;
  let ly = 0;

  widget.addEventListener('pointermove', (e) => {
    if (prefersReducedMotion.matches) return;
    lx = e.clientX;
    ly = e.clientY;
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      const rect = widget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = ((lx - rect.left) / rect.width) * 100;
      const py = ((ly - rect.top) / rect.height) * 100;
      const rotY = ((px / 100 - 0.5) * 5.2).toFixed(2);
      const rotX = ((py / 100 - 0.5) * -4.2).toFixed(2);
      widget.style.setProperty('--px', `${px.toFixed(1)}%`);
      widget.style.setProperty('--py', `${py.toFixed(1)}%`);
      widget.style.transform = `perspective(1200px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    });
  }, { passive: true });

  widget.addEventListener('pointerleave', () => {
    widget.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
    widget.style.setProperty('--px', '50%');
    widget.style.setProperty('--py', '35%');
  }, { passive: true });
}

function updateHeroFrameFromData() {
  if (!state.problems || state.problems.length === 0) return;
  const sample = state.problems.find(p => p.id === 'sih-1601') || state.problems[0];
  if (!sample) return;

  const codeEl = document.getElementById('heroFrameCode');
  const orgEl = document.getElementById('heroFrameOrg');
  const titleEl = document.getElementById('heroFrameTitle');
  const summaryEl = document.getElementById('heroFrameSummary');
  const affectedEl = document.getElementById('heroFrameAffected');

  if (codeEl) codeEl.textContent = sample.code || sample.id;
  if (orgEl) orgEl.textContent = `${sample.organization} • Checked ${sample.checked_date || 'N/A'}`;
  if (titleEl) titleEl.textContent = sample.title;
  if (summaryEl) summaryEl.textContent = sample.constraints || sample.summary;
  if (affectedEl) affectedEl.textContent = sample.affected_group;
}

function openHeroSamplePlan() {
  const sampleId = (state.problems.find(p => p.id === 'sih-1601') || state.problems[0])?.id || 'sih-1601';
  openAgentResearch(sampleId);
}

function openHeroSampleDossier() {
  const sampleId = (state.problems.find(p => p.id === 'sih-1601') || state.problems[0])?.id || 'sih-1601';
  openProblemDossier(sampleId);
}

function initHeroMeshCanvas() {
  const canvas = document.getElementById('heroMeshCanvas');
  const stage = document.getElementById('homeHeroStage');
  if (!canvas || !stage) return null;

  // Upgrade to real Three.js WebGL 3D Scene when available (falls back smoothly to Canvas2D)
  if (typeof window.THREE !== 'undefined') {
    const threeCtrl = initHeroThreeScene(canvas, stage);
    if (threeCtrl) return threeCtrl;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let width = 0;
  let height = 0;
  let rafId = null;
  let isOffscreen = false;
  let isHomeActive = state.activeView === 'home';

  // 3D wireframe architectural frame vertices + orbital nodes
  const outerCube = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
  ];
  const cubeEdges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];
  const innerOct = [
    [0, -1.05, 0], [1.05, 0, 0], [0, 0, 1.05], [-1.05, 0, 0], [0, 0, -1.05], [0, 1.05, 0]
  ];
  const octEdges = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [5, 1], [5, 2], [5, 3], [5, 4],
    [1, 2], [2, 3], [3, 4], [4, 1]
  ];

  const MAX_PARTICLES = 22;
  const palette = ['#8FA187', '#A3B19C', '#CBBBA6', '#445749'];
  const particles = [];
  let phase = 0;
  let pointerTiltX = 0;
  let pointerTiltY = 0;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    const theta = (i / MAX_PARTICLES) * Math.PI * 2;
    particles.push({
      x: (Math.random() - 0.5) * 2.2,
      y: (Math.random() - 0.5) * 1.4,
      z: Math.sin(theta) * 0.9,
      vx: (Math.random() - 0.5) * 0.0014,
      vy: (Math.random() - 0.5) * 0.0011,
      r: 2.0 + (i % 3) * 0.85,
      color: palette[i % palette.length]
    });
  }

  if (supportsHoverPointer.matches) {
    stage.addEventListener('pointermove', (e) => {
      if (prefersReducedMotion.matches) return;
      const rect = stage.getBoundingClientRect();
      pointerTiltY = ((e.clientX - rect.left) / rect.width - 0.5) * 0.35;
      pointerTiltX = ((e.clientY - rect.top) / rect.height - 0.5) * -0.25;
    }, { passive: true });
  }

  function project3D(pt, rx, ry, cx, cy, scale, fov = 4.2) {
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);

    const x1 = pt[0] * cosY - pt[2] * sinY;
    const z1 = pt[0] * sinY + pt[2] * cosY;
    const y2 = pt[1] * cosX - z1 * sinX;
    const z2 = pt[1] * sinX + z1 * cosX;

    const depth = fov / (fov + z2 + 1.4);
    return {
      x: cx + x1 * scale * depth,
      y: cy + y2 * scale * depth,
      z: z2,
      scale: depth
    };
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (prefersReducedMotion.matches) {
      drawFrame(false);
    }
  }

  function drawFrame(advance) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    if (advance) phase += 0.0085;

    // Draw 3D architectural wireframe anchor centered behind the right/center stage
    const frameCenterX = width > 900 ? width * 0.72 : width * 0.5;
    const frameCenterY = height * 0.48;
    const frameScale = Math.min(width, height) * 0.25;

    const rotY = phase * 0.75 + pointerTiltY;
    const rotX = 0.32 + Math.sin(phase * 0.4) * 0.14 + pointerTiltX;

    const projOuter = outerCube.map(v => project3D(v, rotX, rotY, frameCenterX, frameCenterY, frameScale));
    cubeEdges.forEach(([a, b]) => {
      const pA = projOuter[a];
      const pB = projOuter[b];
      const avgDepth = (pA.scale + pB.scale) * 0.5;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = '#8FA187';
      ctx.globalAlpha = Math.max(0.08, Math.min(0.32, (avgDepth - 0.55) * 0.85));
      ctx.lineWidth = avgDepth > 0.76 ? 1.5 : 0.9;
      ctx.stroke();
    });

    const projInner = innerOct.map(v => project3D(v, -rotX * 0.8, -rotY * 1.25, frameCenterX, frameCenterY, frameScale * 0.58));
    octEdges.forEach(([a, b]) => {
      const pA = projInner[a];
      const pB = projInner[b];
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = '#CBBBA6';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });

    // Project and depth-sort ambient 3D particles across full stage
    const projectedParticles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (advance) {
        p.x += p.vx;
        p.y += p.vy + Math.sin(phase * 1.5 + i) * 0.0004;
        if (p.x < -1.1 || p.x > 1.1) p.vx *= -1;
        if (p.y < -0.8 || p.y > 0.8) p.vy *= -1;
      }
      const proj = project3D(
        [p.x, p.y, p.z],
        pointerTiltX * 0.4,
        phase * 0.22 + pointerTiltY * 0.4,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.42
      );
      projectedParticles.push({ ...proj, r: p.r, color: p.color, i });
    }

    projectedParticles.sort((a, b) => a.z - b.z);

    for (let i = 0; i < projectedParticles.length; i++) {
      const a = projectedParticles[i];
      const radius = Math.max(1.2, a.r * a.scale);
      ctx.beginPath();
      ctx.arc(a.x, a.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = a.color;
      ctx.globalAlpha = Math.max(0.18, Math.min(0.62, a.scale * 0.72));
      ctx.fill();

      for (let j = i + 1; j < projectedParticles.length; j++) {
        const b = projectedParticles[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 25600) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = '#8FA187';
          ctx.globalAlpha = (1 - Math.sqrt(distSq) / 160) * 0.24;
          ctx.lineWidth = 0.95;
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function tick() {
    rafId = null;
    if (!shouldAnimate()) return;
    drawFrame(true);
    rafId = requestAnimationFrame(tick);
  }

  function shouldAnimate() {
    return !prefersReducedMotion.matches && !document.hidden && !isOffscreen && isHomeActive;
  }

  function syncLoop() {
    if (shouldAnimate()) {
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      drawFrame(false);
    }
  }

  resize();
  drawFrame(false);

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  }, { passive: true });

  document.addEventListener('visibilitychange', syncLoop);
  prefersReducedMotion.addEventListener('change', syncLoop);

  if ('IntersectionObserver' in window) {
    const heroVisObserver = new IntersectionObserver((entries) => {
      isOffscreen = !entries[0]?.isIntersecting;
      syncLoop();
    }, { threshold: 0.05 });
    heroVisObserver.observe(stage);
  }

  syncLoop();

  return {
    setActiveView(active) {
      isHomeActive = active;
      syncLoop();
    }
  };
}

// ----------------------------------------------------
// Home Scroll Reveal & Active Section Indicator
// ----------------------------------------------------
function initHomeScrollObservers() {
  if (!('IntersectionObserver' in window) || prefersReducedMotion.matches) {
    document.querySelectorAll('.reveal-on-scroll').forEach(el => el.classList.add('is-visible'));
    return;
  }

  document.documentElement.classList.add('js-reveal-ready');

  const revealObserver = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -30px 0px' });

  document.querySelectorAll('.reveal-on-scroll').forEach(sec => revealObserver.observe(sec));

  // Track active section in bottom hero progress nav
  const sectionNavLinks = document.querySelectorAll('#homeSectionNav .section-nav-link');
  const sectionObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const targetId = entry.target.dataset.homeSection;
      sectionNavLinks.forEach(link => {
        const isCurrent = link.dataset.sectionTarget === targetId;
        link.classList.toggle('active', isCurrent);
        if (isCurrent) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    });
  }, { threshold: 0.35 });

  document.querySelectorAll('[data-home-section]').forEach(sec => sectionObserver.observe(sec));
}

// ----------------------------------------------------
// Home Search & Quick Match Finder
// ----------------------------------------------------
function setHeroSuggestionsOpen(isOpen) {
  const container = document.getElementById('homeSearchSuggestions');
  const heroStage = document.getElementById('homeHeroStage');
  if (container) container.classList.toggle('active', Boolean(isOpen));
  if (heroStage) heroStage.classList.toggle('suggestions-open', Boolean(isOpen));
}

function clearHomeSearch() {
  clearTimeout(homeSearchDebounceTimer);
  const input = document.getElementById('homeSearchInput');
  if (input) {
    input.value = '';
    input.focus();
  }
  const clearBtn = document.getElementById('homeSearchClearBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  const sug = document.getElementById('homeSearchSuggestions');
  if (sug) sug.innerHTML = '';
  setHeroSuggestionsOpen(false);
}

const finderState = {
  domain: '',
  diff: '',
  cat: ''
};

function matchesDomainGroup(problemDomain, filterDomain) {
  if (!filterDomain) return true;
  if (problemDomain === filterDomain) return true;
  if (filterDomain.startsWith('Smart Mobility') && (problemDomain || '').startsWith('Smart Mobility')) return true;
  if (filterDomain.startsWith('Clean') && (problemDomain || '').startsWith('Clean')) return true;
  return false;
}

function toggleFinderPill(el) {
  const type = el.dataset.finderType;
  const val = el.dataset.val;

  const parentTrack = el.closest('.finder-track');
  if (parentTrack) {
    parentTrack.querySelectorAll(`.finder-pill[data-finder-type="${type}"]`).forEach(p => p.classList.remove('active'));
  }
  el.classList.add('active');

  finderState[type] = val;
  updateFinderMatchCount();
}

function updateFinderMatchCount() {
  const countEl = document.getElementById('finderMatchCount');
  if (!countEl) return;

  if (!state.problems.length) {
    countEl.textContent = '—';
    return;
  }

  const matches = state.problems.filter(p => {
    const matchDomain = matchesDomainGroup(p.domain, finderState.domain);
    const matchDiff = !finderState.diff || (p.difficulty || '').toLowerCase() === finderState.diff.toLowerCase();
    const matchCat = !finderState.cat || (p.category || '').toLowerCase().includes(finderState.cat.toLowerCase()) || (finderState.cat === 'Hardware' && p.category === 'Both') || (finderState.cat === 'Software' && p.category === 'Both');
    return matchDomain && matchDiff && matchCat;
  });

  countEl.textContent = String(matches.length);
}

function applyQuickFinder() {
  state.selectedDomain = finderState.domain === 'Smart Mobility' ? 'Smart Mobility & Transport' : finderState.domain;
  document.querySelectorAll('.domain-pill').forEach(pill => {
    pill.classList.toggle('active', pill.dataset.domain === state.selectedDomain);
  });

  const diffSelect = document.getElementById('difficultyFilter');
  if (diffSelect) diffSelect.value = finderState.diff || '';

  const catSelect = document.getElementById('categoryFilter');
  if (catSelect) catSelect.value = finderState.cat || '';

  switchView('discovery');
  applyFilters();
  showToast(`Showing ${state.filteredProblems.length} matching challenges`);
}

function updateHomeStatsFromBackend() {
  const problemsEl = document.getElementById('statNumberProblems');
  const hackathonsEl = document.getElementById('statNumberHackathons');
  const stackEl = document.getElementById('statNumberStack');
  const checkedEl = document.getElementById('statCatalogChecked');

  if (problemsEl) problemsEl.textContent = state.problems.length ? String(state.problems.length) : '0';
  if (hackathonsEl) hackathonsEl.textContent = state.hackathons.length ? String(state.hackathons.length) : '0';
  if (stackEl) stackEl.textContent = String(state.stack.length);

  if (checkedEl) {
    const dates = state.problems.map(p => p.checked_date).filter(Boolean).sort();
    checkedEl.textContent = dates.length ? dates[dates.length - 1] : 'Not checked';
  }

  // Update per-domain counts dynamically
  document.querySelectorAll('[data-domain-count]').forEach(badge => {
    const target = badge.dataset.domainCount;
    const count = state.problems.filter(p => matchesDomainGroup(p.domain, target)).length;
    badge.textContent = `${count}`;
  });

  // Update Hackathons summary on Home
  const eventsBadge = document.getElementById('homeEventsBadge');
  const eventsSummary = document.getElementById('homeEventsSummary');
  if (eventsBadge) {
    const openCount = state.hackathons.filter(h => !isHackathonRegistrationClosed(h)).length;
    eventsBadge.textContent = `${openCount} open events (${state.hackathons.length} tracked)`;
  }
  if (eventsSummary && state.hackathons.length > 0) {
    eventsSummary.textContent = `Compare ${state.hackathons.length} collegiate and national events near ${state.selectedLocation} or online, with IST deadlines and check dates.`;
  }
}

function handleHomeCenterSearch() {
  const homeInput = document.getElementById('homeSearchInput');
  const query = (homeInput?.value || '').trim();
  setHeroSuggestionsOpen(false);
  if (!query) return;

  const discoveryInput = document.getElementById('problemSearchInput');
  if (discoveryInput) discoveryInput.value = query;

  switchView('discovery');
  applyFilters();
}

function handleHomeSearchFocus() {
  const homeInput = document.getElementById('homeSearchInput');
  const q = (homeInput?.value || '').trim();
  if (q.length >= 2) {
    handleHomeSearchInput(q);
    return;
  }
  const container = document.getElementById('homeSearchSuggestions');
  if (!container || state.problems.length === 0) return;

  const starterItems = state.problems.slice(0, 4);
  container.innerHTML = `
    <div class="suggestions-header-row">
      <span>Featured catalog challenges</span>
      <span>Click to inspect</span>
    </div>
    ${starterItems.map(p => `
      <div class="search-suggestion-item" role="option" tabindex="0" onclick="selectHomeSearchSuggestion('${p.id}')" onkeydown="if(event.key==='Enter'){selectHomeSearchSuggestion('${p.id}')}">
        <div>
          <div class="suggestion-title">${escapeHtml(p.title)}</div>
          <div style="font-size:0.74rem; color:var(--text-subtle); margin-top:2px;">
            ${escapeHtml(p.domain)} • ${escapeHtml(p.organization)}
          </div>
        </div>
        <span class="suggestion-badge">${escapeHtml(p.code)}</span>
      </div>
    `).join('')}
  `;
  setHeroSuggestionsOpen(true);
}

let homeSearchDebounceTimer = null;

function handleHomeSearchInput(val) {
  const clearBtn = document.getElementById('homeSearchClearBtn');
  if (clearBtn) clearBtn.style.display = val ? 'inline-block' : 'none';

  clearTimeout(homeSearchDebounceTimer);
  homeSearchDebounceTimer = setTimeout(() => {
    renderHomeSearchSuggestions(val);
  }, 140);
}

function renderHomeSearchSuggestions(val) {
  const container = document.getElementById('homeSearchSuggestions');
  if (!container) return;
  const q = (val || '').trim().toLowerCase();
  if (q.length === 0) {
    handleHomeSearchFocus();
    return;
  }
  if (q.length === 1) {
    setHeroSuggestionsOpen(false);
    container.innerHTML = '';
    return;
  }

  const matches = state.problems.filter(p => {
    return (p.title && p.title.toLowerCase().includes(q)) ||
           (p.code && p.code.toLowerCase().includes(q)) ||
           (p.organization && p.organization.toLowerCase().includes(q)) ||
           (p.domain && p.domain.toLowerCase().includes(q)) ||
           (p.required_skills && p.required_skills.some(s => s.toLowerCase().includes(q)));
  }).slice(0, 5);

  if (matches.length === 0) {
    container.innerHTML = `
      <div style="padding:0.75rem 1rem; color:var(--text-subtle); font-size:0.84rem;">
        No challenges matching "<strong>${escapeHtml(q)}</strong>". Press Enter to view all filters.
      </div>
    `;
    setHeroSuggestionsOpen(true);
    return;
  }

  container.innerHTML = matches.map(p => `
    <div class="search-suggestion-item" role="option" tabindex="0" onclick="selectHomeSearchSuggestion('${escapeHtml(p.id)}')" onkeydown="if(event.key==='Enter'){selectHomeSearchSuggestion('${escapeHtml(p.id)}')}">
      <div>
        <div class="suggestion-title">${escapeHtml(p.title)}</div>
        <div style="font-size:0.74rem; color:var(--text-subtle); margin-top:2px;">
          ${escapeHtml(p.domain)} • ${escapeHtml(p.organization)}
        </div>
      </div>
      <span class="suggestion-badge">${escapeHtml(p.code)}</span>
    </div>
  `).join('');
  setHeroSuggestionsOpen(true);
}

function selectHomeSearchSuggestion(problemId) {
  clearTimeout(homeSearchDebounceTimer);
  setHeroSuggestionsOpen(false);
  openProblemDossier(problemId);
}

function quickSearchHome(queryText) {
  const homeInput = document.getElementById('homeSearchInput');
  if (homeInput) homeInput.value = queryText;

  const discoveryInput = document.getElementById('problemSearchInput');
  if (discoveryInput) discoveryInput.value = queryText;

  switchView('discovery');
  applyFilters();
}

function jumpToDomain(domainName) {
  state.selectedDomain = domainName;
  document.querySelectorAll('.domain-pill').forEach(pill => {
    pill.classList.toggle('active', pill.dataset.domain === domainName);
  });

  const discoveryInput = document.getElementById('problemSearchInput');
  if (discoveryInput) discoveryInput.value = '';

  switchView('discovery');
  applyFilters();
}

function handleLocationChange(newLoc) {
  state.selectedLocation = newLoc;
  state.studentProfile.location = newLoc;
  const mobileSel = document.getElementById('mobileLocationSelect');
  if (mobileSel) mobileSel.value = newLoc;
  const hubDisplay = document.getElementById('currentHubDisplay');
  if (hubDisplay) hubDisplay.textContent = newLoc;
  updateHomeStatsFromBackend();
  showToast(`Location hub set to ${newLoc}`);

  if (state.activeView === 'hackathons') {
    renderHackathons();
  } else if (state.activeView === 'matchmaker') {
    runPersonalizationMatching();
  }
}

// ----------------------------------------------------
// Optional Milestone Confetti (Accomplished stage only, reduced-motion safe)
// ----------------------------------------------------
let confettiCtx = null;
let confettiParticles = [];
let confettiAnimationId = null;

function initConfettiCanvas() {
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas) return;
  confettiCtx = canvas.getContext('2d');
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });
}

function triggerConfetti(originX, originY) {
  if (prefersReducedMotion.matches) return;
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas || !confettiCtx) return;

  const x = originX !== undefined ? originX : window.innerWidth / 2;
  const y = originY !== undefined ? originY : window.innerHeight * 0.45;
  const palette = ['#A3B19C', '#DDD0C1', '#263C2D', '#1A5C38', '#FAF9EF'];

  for (let i = 0; i < 42; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 7 + 3;
    confettiParticles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3.5,
      size: Math.random() * 6 + 4,
      color: palette[i % palette.length],
      rotation: Math.random() * 360,
      vRot: (Math.random() - 0.5) * 12,
      opacity: 1,
      gravity: 0.22,
      friction: 0.96
    });
  }

  if (!confettiAnimationId) {
    confettiAnimationId = requestAnimationFrame(renderConfettiLoop);
  }
}

function renderConfettiLoop() {
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas || !confettiCtx) return;

  confettiCtx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = confettiParticles.length - 1; i >= 0; i--) {
    const p = confettiParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.vx *= p.friction;
    p.rotation += p.vRot;
    p.opacity -= 0.016;

    if (p.opacity <= 0 || p.y > canvas.height) {
      confettiParticles.splice(i, 1);
      continue;
    }

    confettiCtx.save();
    confettiCtx.translate(p.x, p.y);
    confettiCtx.rotate((p.rotation * Math.PI) / 180);
    confettiCtx.fillStyle = p.color;
    confettiCtx.globalAlpha = p.opacity;
    confettiCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
    confettiCtx.restore();
  }

  if (confettiParticles.length > 0 && !prefersReducedMotion.matches) {
    confettiAnimationId = requestAnimationFrame(renderConfettiLoop);
  } else {
    confettiAnimationId = null;
    confettiCtx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

// ----------------------------------------------------
// API Calls: Problems & Discovery
// ----------------------------------------------------
async function fetchProblems() {
  const stream = document.getElementById('problemsStream');
  if (stream && state.problems.length === 0) {
    stream.innerHTML = Array.from({ length: 4 }, () => `
      <div class="bf-skeleton-card" aria-hidden="true">
        <div class="bf-skeleton bf-skeleton-pill"></div>
        <div class="bf-skeleton bf-skeleton-line bf-skeleton-line--title"></div>
        <div class="bf-skeleton bf-skeleton-line"></div>
        <div class="bf-skeleton bf-skeleton-line bf-skeleton-line--short"></div>
      </div>
    `).join('');
  }
  try {
    const res = await fetch('/api/problems');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      state.problems = data.problems || [];
      applyFilters();
      populateDropdowns();
      updateFinderMatchCount();
      updateHomeStatsFromBackend();
      updateHeroFrameFromData();
    }
  } catch (err) {
    console.error('Failed to fetch problems:', err);
    const stream = document.getElementById('problemsStream');
    if (stream) {
      stream.innerHTML = `
        <div style="text-align:center; padding:3rem 1.5rem; background:var(--bg-surface); border:1px solid var(--border-subtle); border-radius:var(--radius-md);">
          <p style="font-weight:700; color:var(--color-danger); margin-bottom:0.4rem;">Unable to load challenges from the local API.</p>
          <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:1rem;">Confirm the Python server is running on port 8000 and retry.</p>
          <button type="button" class="btn btn-outline btn-sm" onclick="fetchProblems()">Retry Loading</button>
        </div>
      `;
    }
    const countEl = document.getElementById('resultsCount');
    if (countEl) countEl.textContent = 'API unavailable';
    showToast('Could not reach /api/problems', 'error');
  }
}

function selectDomainPill(domain) {
  state.selectedDomain = domain;
  document.querySelectorAll('.domain-pill').forEach(pill => {
    pill.classList.toggle('active', pill.dataset.domain === domain);
  });
  applyFilters();
}

function setLayoutMode(mode) {
  state.layoutMode = mode;
  const stream = document.getElementById('problemsStream');
  const streamBtn = document.getElementById('streamLayoutBtn');
  const gridBtn = document.getElementById('gridLayoutBtn');

  if (stream) stream.classList.toggle('grid-mode', mode === 'grid');
  if (streamBtn) streamBtn.classList.toggle('active', mode === 'stream');
  if (gridBtn) gridBtn.classList.toggle('active', mode === 'grid');
}

function applyFilters() {
  const query = (document.getElementById('problemSearchInput')?.value || '').toLowerCase().trim();
  const domain = state.selectedDomain;
  const category = document.getElementById('categoryFilter')?.value || '';
  const difficulty = document.getElementById('difficultyFilter')?.value || '';
  const evidence = document.getElementById('evidenceFilter')?.value || '';

  state.filteredProblems = state.problems.filter(p => {
    const textCorpus = `${p.title} ${p.code} ${p.summary} ${p.organization} ${(p.required_skills || []).join(' ')} ${p.affected_group}`.toLowerCase();
    const matchesQuery = !query || textCorpus.includes(query);

    const matchesDomain = matchesDomainGroup(p.domain, domain);
    const matchesCategory = !category || p.category === category || p.category === 'Both';
    const matchesDiff = !difficulty || p.difficulty === difficulty;
    const matchesEvidence = !evidence || p.evidence_strength === evidence;

    return matchesQuery && matchesDomain && matchesCategory && matchesDiff && matchesEvidence;
  });

  renderProblemsGrid();
  updateResultsCount();
}

let debounceTimer = null;
function debounceFilterProblems() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    applyFilters();
  }, 140);
}

function resetFilters() {
  if (document.getElementById('problemSearchInput')) document.getElementById('problemSearchInput').value = '';
  if (document.getElementById('categoryFilter')) document.getElementById('categoryFilter').value = '';
  if (document.getElementById('difficultyFilter')) document.getElementById('difficultyFilter').value = '';
  if (document.getElementById('evidenceFilter')) document.getElementById('evidenceFilter').value = '';
  selectDomainPill('');
}

function updateResultsCount() {
  const el = document.getElementById('resultsCount');
  if (el) {
    el.textContent = `${state.filteredProblems.length} of ${state.problems.length} challenges`;
  }
}

function isExamplePlaceholderUrl(url) {
  if (!url) return true;
  return url.includes('example.com') || url.includes('example.org') || url.includes('github.com/example/');
}

// ----------------------------------------------------
// Problem Stream Rendering (Clear Hierarchy, Honest Evidence Labels)
// ----------------------------------------------------
function getHackathonHeaderLabel(prob) {
  const code = (prob.code || '').toUpperCase();
  const org = (prob.organization || '').trim();
  if (code.startsWith('SIH')) return `SIH • ${code}`;
  if (code.startsWith('SH')) return `Shaastra IIT-M • ${code}`;
  if (code.startsWith('BF')) return `BuildersFrame Curated • ${code}`;
  return org ? `${org} • ${code}` : code;
}

const STACK_STAGES = [
  { key: 'exploring', label: '1. Exploring', shortLabel: 'Exploring' },
  { key: 'validating', label: '2. Validating', shortLabel: 'Validating' },
  { key: 'building', label: '3. Building', shortLabel: 'Building' },
  { key: 'accomplished', label: '4. Accomplished', shortLabel: 'Accomplished' }
];

const STACK_CHECKLIST_ITEMS = [
  { key: 'evidence_checked', label: 'Evidence & source links checked' },
  { key: 'affected_group_defined', label: 'Affected user group validated' },
  { key: 'scope_36h_verified', label: '36-hour MVP scope bounded' },
  { key: 'tech_stack_chosen', label: 'Core tech stack chosen' },
  { key: 'repo_created', label: 'Starter repo / prototype initialized' }
];

let draggingStackItem = null;
let lastDroppedProblemId = null;
let lastDroppedStage = null;

function getProblemStackStage(problemId) {
  const item = state.stack.find(s => s.problem_id === problemId);
  return item ? (item.stage || 'exploring').toLowerCase() : '';
}

function getChecklistProgress(checklistObj) {
  const obj = (checklistObj && typeof checklistObj === 'object') ? checklistObj : {};
  const done = STACK_CHECKLIST_ITEMS.reduce((acc, it) => acc + (obj[it.key] ? 1 : 0), 0);
  const total = STACK_CHECKLIST_ITEMS.length;
  return { done, total, pct: Math.round((done / total) * 100) };
}

function renderStackStageQuickBar(problemId, { compact = false } = {}) {
  const currentStage = getProblemStackStage(problemId);
  const prefix = compact ? 'Save to:' : 'Save to Stack:';
  const buttonsHtml = STACK_STAGES.map(st => {
    const isActive = currentStage === st.key;
    const text = compact ? st.shortLabel : st.label;
    return `<button type="button" class="${compact ? 'card-stack-pill' : 'modal-stack-btn'} ${isActive ? 'active' : ''}" aria-pressed="${isActive ? 'true' : 'false'}" onclick="event.stopPropagation(); handleQuickStackChange('${problemId}', '${st.key}')">${escapeHtml(text)}</button>`;
  }).join('');
  return `
    <div class="${compact ? 'card-stack-bar' : 'modal-stack-picker'}" onclick="event.stopPropagation()">
      <span class="${compact ? 'card-stack-label' : 'modal-stack-label'}">${prefix}</span>
      <div class="${compact ? 'card-stack-pills' : 'modal-stack-buttons'}">${buttonsHtml}</div>
    </div>
  `;
}

function renderCardCompactActions(problemId) {
  const currentStage = getProblemStackStage(problemId);
  const isCompared = state.compareIds.includes(problemId);
  const optionsHtml = [
    `<option value="" ${!currentStage ? 'selected' : ''}>+ Save to Stack...</option>`,
    ...STACK_STAGES.map(st => `<option value="${st.key}" ${currentStage === st.key ? 'selected' : ''}>${currentStage === st.key ? '✓ ' : ''}${escapeHtml(st.label)}</option>`)
  ].join('');
  return `
    <div class="card-actions-compact" onclick="event.stopPropagation()">
      <select class="card-stack-select ${currentStage ? 'saved' : ''}" aria-label="Save challenge to stack stage" onclick="event.stopPropagation()" onchange="event.stopPropagation(); if(this.value){handleQuickStackChange('${problemId}', this.value);}">
        ${optionsHtml}
      </select>
      <button type="button" class="card-compare-btn ${isCompared ? 'active' : ''}" aria-pressed="${isCompared ? 'true' : 'false'}" onclick="event.stopPropagation(); toggleCompareProblem('${problemId}')">
        ${isCompared ? '✓ Comparing' : 'Compare'}
      </button>
    </div>
  `;
}

function toggleCompareProblem(problemId) {
  const idx = state.compareIds.indexOf(problemId);
  if (idx >= 0) {
    state.compareIds.splice(idx, 1);
  } else {
    if (state.compareIds.length >= 3) {
      showToast('You can compare up to 3 challenges side-by-side', 'error');
      return;
    }
    state.compareIds.push(problemId);
  }
  renderCompareDock();
  renderProblemsGrid();
  if (state.lastRankedProblems.length) {
    renderRankedRecommendations(state.lastRankedProblems);
  }
}

function clearCompareSelection() {
  state.compareIds = [];
  renderCompareDock();
  renderProblemsGrid();
  if (state.lastRankedProblems.length) {
    renderRankedRecommendations(state.lastRankedProblems);
  }
}

function renderCompareDock() {
  const dock = document.getElementById('compareDock');
  const countEl = document.getElementById('compareDockCount');
  const chipsEl = document.getElementById('compareDockChips');
  const openBtn = document.getElementById('openCompareModalBtn');
  if (!dock) return;

  if (state.compareIds.length === 0) {
    dock.setAttribute('hidden', '');
    return;
  }
  dock.removeAttribute('hidden');
  if (countEl) countEl.textContent = `${state.compareIds.length}/3 selected`;
  if (openBtn) {
    openBtn.disabled = state.compareIds.length < 2;
    openBtn.title = state.compareIds.length < 2 ? 'Select at least 2 challenges to compare' : 'Compare selected challenges side-by-side';
  }
  if (chipsEl) {
    chipsEl.innerHTML = state.compareIds.map(id => {
      const p = state.problems.find(item => item.id === id);
      const label = p ? (p.code || p.title.slice(0, 14)) : id;
      return `
        <span class="compare-dock-chip">
          <span>${escapeHtml(label)}</span>
          <button type="button" onclick="toggleCompareProblem('${id}')" aria-label="Remove ${escapeHtml(label)} from comparison">×</button>
        </span>
      `;
    }).join('');
  }
}

function openCompareModal() {
  if (state.compareIds.length < 2) {
    showToast('Select 2 or 3 challenges to compare side-by-side');
    return;
  }
  const container = document.getElementById('compareGridBody');
  if (!container) return;

  const selected = state.compareIds
    .map(id => state.problems.find(p => p.id === id))
    .filter(Boolean);

  container.innerHTML = selected.map(p => {
    const m = state.matchScoresById[p.id] || null;
    const currentStage = getProblemStackStage(p.id);
    const stageOptions = [
      `<option value="" ${!currentStage ? 'selected' : ''}>Not stacked yet</option>`,
      ...STACK_STAGES.map(st => `<option value="${st.key}" ${currentStage === st.key ? 'selected' : ''}>${escapeHtml(st.label)}</option>`)
    ].join('');
    const skillsHtml = (p.required_skills || []).map(s => `<span class="f-skill-chip">${escapeHtml(s)}</span>`).join('');
    const fitBlock = m ? `
      <div class="compare-row">
        <div class="compare-label">Your Skill Fit</div>
        <div class="compare-val"><strong>${escapeHtml(String(m.match_score))}/100</strong> • Missing: ${(m.missing_skills && m.missing_skills.length) ? escapeHtml(m.missing_skills.join(', ')) : 'None'}</div>
      </div>
    ` : '';

    return `
      <div class="compare-col-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; flex-wrap:wrap;">
          <span class="card-hackathon-header">${escapeHtml(getHackathonHeaderLabel(p))}</span>
          <span class="f-skill-chip difficulty">${escapeHtml(p.difficulty)}</span>
        </div>
        <h4 style="font-size:0.98rem; line-height:1.35; margin:0;">${escapeHtml(p.title)}</h4>
        <div class="compare-row">
          <div class="compare-label">Domain &amp; Track</div>
          <div class="compare-val">${escapeHtml(p.domain)} • ${escapeHtml(p.category)}</div>
        </div>
        <div class="compare-row">
          <div class="compare-label">Feasibility &amp; Evidence</div>
          <div class="compare-val">${escapeHtml(String(p.builders_rating || 'N/A'))}/10 • ${escapeHtml(p.evidence_strength || 'Standard')} Evidence</div>
        </div>
        ${fitBlock}
        <div class="compare-row">
          <div class="compare-label">Required Skills</div>
          <div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin-top:0.2rem;">${skillsHtml}</div>
        </div>
        <div class="compare-row">
          <div class="compare-label">Affected Group</div>
          <div class="compare-val">${escapeHtml(p.affected_group || 'General users')}</div>
        </div>
        <div class="compare-row" style="flex:1;">
          <div class="compare-label">Key Constraints</div>
          <div class="compare-val">${escapeHtml(p.constraints || 'Standard collegiate hackathon rules apply.')}</div>
        </div>
        <div style="display:flex; gap:0.45rem; align-items:center; margin-top:0.35rem; flex-wrap:wrap;">
          <select class="card-stack-select ${currentStage ? 'saved' : ''}" style="flex:1;" aria-label="Set stack stage for ${escapeHtml(p.code)}" onchange="if(this.value){handleQuickStackChange('${p.id}', this.value);}">
            ${stageOptions}
          </select>
          <button type="button" class="btn btn-outline btn-sm" onclick="closeModal('compareModal'); openProblemDossier('${p.id}');">Dossier →</button>
        </div>
      </div>
    `;
  }).join('');

  openModal('compareModal');
}

function renderProblemsGrid() {
  const stream = document.getElementById('problemsStream');
  if (!stream) return;

  if (state.filteredProblems.length === 0) {
    stream.innerHTML = `
      <div style="text-align: center; padding: 3.5rem 1.5rem; color: var(--text-subtle); background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md);">
        <p style="font-size: 1.02rem; font-weight: 700; color: var(--text-main); margin-bottom: 0.35rem;">No challenges match these filters.</p>
        <p style="font-size: 0.85rem; margin-bottom: 1rem;">Clear your search keywords or switch back to All Challenges.</p>
        <button type="button" class="btn btn-outline btn-sm" onclick="resetFilters()">Reset All Filters</button>
      </div>
    `;
    return;
  }

  stream.innerHTML = state.filteredProblems.map((p, idx) => {
    const floatDelay = ((idx % 5) * 0.45).toFixed(2);
    const headerLabel = getHackathonHeaderLabel(p);

    return `
      <article class="f-problem-card card-3d-float motion-fade-up" data-id="${p.id}" role="button" tabindex="0" aria-label="Preview ${escapeHtml(p.code)}: ${escapeHtml(p.title)}" onclick="openProblemDossier('${p.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProblemDossier('${p.id}')}" style="animation-delay: ${Math.min(idx, 6) * 35}ms; --float-delay: ${floatDelay}s;">
        <div class="card-minimal-meta">
          <span class="card-hackathon-header">${escapeHtml(headerLabel)}</span>
          <span class="f-skill-chip difficulty" title="Capability level">${escapeHtml(p.difficulty)}</span>
        </div>

        <h3 class="f-card-title" style="margin:0;">${escapeHtml(p.title)}</h3>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
          <span class="card-minimal-source">${escapeHtml(p.organization)}</span>
          <span class="card-click-cue" aria-hidden="true">Click to preview →</span>
        </div>

        ${renderCardCompactActions(p.id)}
      </article>
    `;
  }).join('');
}

// ----------------------------------------------------
// Explainable Skill Matchmaker
// ----------------------------------------------------
function renderSkillsPicker() {
  const container = document.getElementById('skillsPicker');
  if (!container) return;

  container.innerHTML = state.availableSkillsList.map(skill => {
    const isSelected = state.studentProfile.skills.includes(skill);
    return `
      <button type="button" class="skill-selectable ${isSelected ? 'selected' : ''}" aria-pressed="${isSelected}" data-skill="${escapeHtml(skill)}" onclick="toggleSkillSelection(this.dataset.skill)">
        ${escapeHtml(skill)}
      </button>
    `;
  }).join('');
}

function toggleSkillSelection(skill) {
  const idx = state.studentProfile.skills.indexOf(skill);
  if (idx >= 0) {
    state.studentProfile.skills.splice(idx, 1);
  } else {
    state.studentProfile.skills.push(skill);
  }
  renderSkillsPicker();
}

function selectStudentLevel(level) {
  state.studentProfile.level = level;
  document.querySelectorAll('.level-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.level === level);
  });
}

async function runPersonalizationMatching() {
  const runBtns = [
    document.getElementById('matchRunBtn'),
    document.getElementById('matchRunBtnTop'),
    document.getElementById('matchRunBtnResultsTop')
  ].filter(Boolean);
  runBtns.forEach(b => { b.disabled = true; });

  const selectedDomains = [];
  document.querySelectorAll('#domainCheckboxGroup input[type="checkbox"]:checked').forEach(cb => {
    selectedDomains.push(cb.value);
  });
  state.studentProfile.domains = selectedDomains;
  state.studentProfile.teamSize = parseInt(document.getElementById('teamSizeSelect')?.value || '4', 10);
  state.studentProfile.location = state.selectedLocation;

  try {
    const res = await fetch('/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...state.studentProfile,
        team_size: state.studentProfile.teamSize,
        save_profile: Boolean(state.currentUser)
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data.status === 'success') {
      renderRankedRecommendations(data.ranked_problems);
      window.BuildersFirebase?.trackEvent('matchmaker_run', {
        level: state.studentProfile.level,
        skills_count: (state.studentProfile.skills || []).length,
        team_size: state.studentProfile.teamSize,
        results_count: Array.isArray(data.ranked_problems) ? data.ranked_problems.length : 0
      });
      if (state.currentUser) {
        showToast('Calculated fit and synced profile preferences');
      }
    }
  } catch (err) {
    console.error('Matching failed:', err);
    showToast('Failed to calculate skill matches', 'error');
  } finally {
    runBtns.forEach(b => { b.disabled = false; });
  }
}

function renderRankedRecommendations(rankedProblems) {
  const container = document.getElementById('rankedProblemsList');
  if (!container) return;

  if (!rankedProblems || rankedProblems.length === 0) {
    state.lastRankedProblems = [];
    container.innerHTML = `<p style="color:var(--text-subtle);">No matching problems found.</p>`;
    return;
  }

  state.lastRankedProblems = rankedProblems;
  state.matchScoresById = {};
  rankedProblems.forEach(p => {
    if (p && p.id && p.personalization) {
      state.matchScoresById[p.id] = p.personalization;
    }
  });

  container.innerHTML = rankedProblems.slice(0, 6).map((p, idx) => {
    const m = p.personalization || {};
    const score = m.match_score || 50;
    const floatDelay = ((idx % 4) * 0.5).toFixed(2);
    const headerLabel = getHackathonHeaderLabel(p);

    return `
      <article class="match-card card-3d-float motion-fade-up" data-id="${p.id}" role="button" tabindex="0" aria-label="Preview ${escapeHtml(p.code)} (${score}/100 Fit): ${escapeHtml(p.title)}" onclick="openProblemDossier('${p.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProblemDossier('${p.id}')}" style="animation-delay: ${Math.min(idx, 5) * 45}ms; --float-delay: ${floatDelay}s;">
        <div class="match-header-row" style="margin-bottom:0;">
          <div style="min-width:0; flex:1;">
            <div style="display:flex; align-items:center; gap:0.5rem; margin-bottom:0.45rem; flex-wrap:wrap;">
              <span class="card-hackathon-header">${escapeHtml(headerLabel)}</span>
              <span class="tag-pill difficulty" title="Capability level">${escapeHtml(p.difficulty)}</span>
            </div>
            <h3 style="font-size:1.05rem; margin:0 0 0.4rem 0;">${escapeHtml(p.title)}</h3>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
              <span class="card-minimal-source">${escapeHtml(p.organization)}</span>
              <span class="card-click-cue" aria-hidden="true">Click to preview →</span>
            </div>
          </div>

          <div class="match-score-badge" title="${escapeHtml(m.scoring_method || 'Weighted heuristic score')}">
            <span>${score}/100</span>
            <span style="font-size:0.66rem; font-weight:600;">Fit Index</span>
            <div class="fit-meter-track" aria-hidden="true">
              <div class="fit-meter-fill" style="--fit-pct: ${Math.min(100, Math.max(0, score))}%;"></div>
            </div>
          </div>
        </div>
        ${renderCardCompactActions(p.id)}
      </article>
    `;
  }).join('');
}

// ----------------------------------------------------
// My Problem Stack (Kanban Tracker)
// ----------------------------------------------------
async function fetchUserStack() {
  try {
    const res = await fetch('/api/stack?user_id=student-local-session');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      state.stack = data.stack || [];
      updateStackBadge();
      updateHomeStatsFromBackend();
      renderMyVisibilityBanner();
      renderStackSprintProgress();
      if (state.activeView === 'stack') {
        renderKanbanBoard();
      }
    }
  } catch (err) {
    console.error('Failed to fetch stack:', err);
  }
}

function updateStackBadge() {
  const count = String(state.stack.length);
  const badge = document.getElementById('stackCountBadge');
  const mobileBadge = document.getElementById('mobileStackBadge');
  const dockBadge = document.getElementById('dockStackCount');
  if (badge) badge.textContent = count;
  if (mobileBadge) mobileBadge.textContent = count;
  if (dockBadge) dockBadge.textContent = count;
}

async function handleQuickStackChange(problemId, stage) {
  if (!stage) return;
  const normalizedStage = String(stage).toLowerCase();
  try {
    const res = await fetch('/api/stack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: 'student-local-session',
        problem_id: problemId,
        stage: normalizedStage
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      if (normalizedStage === 'accomplished') {
        triggerConfetti();
      }
      const stageMeta = STACK_STAGES.find(s => s.key === normalizedStage);
      showToast(`Saved to '${stageMeta ? stageMeta.shortLabel : normalizedStage}' stack`);
      if (window.BuildersFirebase) {
        window.BuildersFirebase.saveStackItemToFirestore(problemId, { stage: normalizedStage });
        window.BuildersFirebase.trackEvent('stack_stage_change', { problem_id: problemId, stage: normalizedStage });
      }
      await fetchUserStack();
      renderProblemsGrid();
      if (state.lastRankedProblems.length) {
        renderRankedRecommendations(state.lastRankedProblems);
      }
      renderKanbanBoard();
      updateLab3DLinkedProblemUI();
      const dossier = document.getElementById('dossierModal');
      if (dossier && dossier.classList.contains('active') && state.activeProblemId === problemId) {
        openProblemDossier(problemId, { updateHash: false });
      }
    } else {
      showToast(data.message || 'Failed to update stack', 'error');
    }
  } catch (err) {
    showToast('Failed to update stack', 'error');
  }
}

async function toggleStackChecklistItem(problemId, itemKey, isChecked) {
  const stackItem = state.stack.find(s => s.problem_id === problemId);
  const nextChecklist = { ...((stackItem && stackItem.checklist) || {}), [itemKey]: Boolean(isChecked) };
  const stage = (stackItem && stackItem.stage) || 'exploring';

  if (stackItem) {
    stackItem.checklist = nextChecklist;
  }

  // Update badge and progress bar immediately inside open dossier
  const prog = getChecklistProgress(nextChecklist);
  const badgeEl = document.getElementById('dossierReadinessBadge');
  const fillEl = document.getElementById('dossierReadinessFill');
  if (badgeEl) badgeEl.textContent = `${prog.done}/${prog.total} Ready`;
  if (fillEl) fillEl.style.width = `${prog.pct}%`;

  try {
    const res = await fetch('/api/stack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: 'student-local-session',
        problem_id: problemId,
        stage,
        checklist: nextChecklist
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      await fetchUserStack();
      renderKanbanBoard();
      if (prog.done === prog.total) {
        showToast('All 5 sprint readiness steps checked!');
      }
    }
  } catch (err) {
    showToast('Could not save checklist step', 'error');
  }
}

async function saveStackWorkspaceDetails(problemId) {
  const stackItem = state.stack.find(s => s.problem_id === problemId);
  const stage = (stackItem && stackItem.stage) || 'exploring';
  const notes = document.getElementById('dossierStackNotes')?.value ?? '';
  const targetHackId = document.getElementById('dossierTargetHackathon')?.value ?? '';

  try {
    const res = await fetch('/api/stack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: 'student-local-session',
        problem_id: problemId,
        stage,
        notes,
        target_hackathon_id: targetHackId
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      await fetchUserStack();
      renderKanbanBoard();
      showToast('Sprint notes & target hackathon saved');
    } else {
      showToast(data.message || 'Failed to save workspace notes', 'error');
    }
  } catch (err) {
    showToast('Failed to save workspace notes', 'error');
  }
}

function setupKanbanDragAndDrop() {
  const dropTargets = [
    ...document.querySelectorAll('#stackKanbanBoard .kanban-col[data-stage]'),
    ...document.querySelectorAll('#stackStageFilterBar [data-stack-filter]')
  ];
  dropTargets.forEach(target => {
    const stageKey = target.dataset.stage || target.dataset.stackFilter;
    if (!stageKey || stageKey === 'all' || target.dataset.dndBound === '1') return;
    target.dataset.dndBound = '1';

    target.addEventListener('dragenter', (e) => {
      if (!draggingStackItem) return;
      e.preventDefault();
      target.classList.add('drag-over');
    });

    target.addEventListener('dragover', (e) => {
      if (!draggingStackItem && !(e.dataTransfer && e.dataTransfer.types.includes('text/plain'))) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      target.classList.add('drag-over');
    });

    target.addEventListener('dragleave', (e) => {
      if (!target.contains(e.relatedTarget)) {
        target.classList.remove('drag-over');
      }
    });

    target.addEventListener('drop', (e) => {
      e.preventDefault();
      target.classList.remove('drag-over');
      let payload = draggingStackItem;
      if (!payload && e.dataTransfer) {
        try {
          payload = JSON.parse(e.dataTransfer.getData('text/plain') || '{}');
        } catch (err) {
          payload = null;
        }
      }
      draggingStackItem = null;
      document.querySelectorAll('.kanban-card.dragging').forEach(el => el.classList.remove('dragging'));
      if (!payload || !payload.problem_id || payload.from_stage === stageKey) return;
      moveStackProblemOptimistic(payload.problem_id, stageKey);
    });
  });
}

async function moveStackProblemOptimistic(problemId, targetStage) {
  lastDroppedProblemId = problemId;
  lastDroppedStage = targetStage;
  const existing = state.stack.find(s => s.problem_id === problemId);
  if (existing) {
    existing.stage = targetStage;
    renderKanbanBoard();
  }
  await handleQuickStackChange(problemId, targetStage);
  setTimeout(() => {
    if (lastDroppedProblemId === problemId) {
      lastDroppedProblemId = null;
      lastDroppedStage = null;
      document.querySelectorAll('.kanban-card.just-dropped').forEach(el => el.classList.remove('just-dropped'));
      document.querySelectorAll('.col-count.count-bump').forEach(el => el.classList.remove('count-bump'));
    }
  }, 650);
}

function setStackStageFilter(stage) {
  state.activeStackFilter = stage || 'all';
  document.querySelectorAll('#stackStageFilterBar [data-stack-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.stackFilter === state.activeStackFilter);
  });
  renderKanbanBoard();
}

function renderKanbanBoard() {
  renderStackSprintProgress();
  const stages = ['exploring', 'validating', 'building', 'accomplished'];
  const counts = { exploring: 0, validating: 0, building: 0, accomplished: 0 };
  const board = document.getElementById('stackKanbanBoard');

  stages.forEach(s => {
    const colBody = document.getElementById(`cards${capitalize(s)}`);
    if (colBody) colBody.innerHTML = '';
  });

  state.stack.forEach((item, idx) => {
    const stage = (item.stage || 'exploring').toLowerCase();
    if (counts[stage] !== undefined) counts[stage]++;

    const colBody = document.getElementById(`cards${capitalize(stage)}`);
    if (!colBody) return;

    const prob = state.problems.find(p => p.id === item.problem_id) || item;
    const headerLabel = getHackathonHeaderLabel(prob);
    const difficulty = prob.difficulty || item.difficulty || 'Intermediate';
    const floatDelay = ((idx % 4) * 0.45).toFixed(2);

    const isDroppedCard = item.problem_id === lastDroppedProblemId;
    const card = document.createElement('article');
    card.className = `kanban-card card-3d-float motion-fade-up${isDroppedCard ? ' just-dropped' : ''}`;
    card.draggable = true;
    card.dataset.problemId = item.problem_id;
    card.dataset.stage = stage;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `Preview or drag ${item.code}: ${item.title}`);
    card.style.cssText = isDroppedCard
      ? `--float-delay: ${floatDelay}s;`
      : `animation-delay: ${Math.min(idx, 5) * 35}ms; --float-delay: ${floatDelay}s;`;
    card.addEventListener('dragstart', (e) => {
      draggingStackItem = { problem_id: item.problem_id, from_stage: stage };
      card.style.transform = '';
      requestAnimationFrame(() => {
        if (draggingStackItem && draggingStackItem.problem_id === item.problem_id) {
          card.classList.add('dragging');
        }
      });
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify(draggingStackItem));
      }
    });
    card.addEventListener('dragend', () => {
      draggingStackItem = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    });
    card.onclick = () => openProblemDossier(item.problem_id);
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProblemDossier(item.problem_id);
      }
    };

    const prog = getChecklistProgress(item.checklist);
    const linkedHack = item.target_hackathon_id
      ? state.hackathons.find(h => h.id === item.target_hackathon_id)
      : null;
    const hackTagHtml = linkedHack
      ? `<div class="kanban-hack-tag" title="Linked Target Hackathon">Event: ${escapeHtml(linkedHack.name)}</div>`
      : '';
    const hasNotes = Boolean((item.notes || '').trim());

    card.innerHTML = `
      <div class="card-minimal-meta">
        <span class="card-hackathon-header">${escapeHtml(headerLabel)}</span>
        <span class="f-skill-chip difficulty" title="Capability level">${escapeHtml(difficulty)}</span>
      </div>

      <h4 class="kanban-card-title">${escapeHtml(item.title)}</h4>

      ${hackTagHtml}

      <div class="kanban-card-progress" title="${prog.done} of ${prog.total} sprint readiness steps complete">
        <div class="kanban-progress-track"><div class="kanban-progress-fill" style="width:${prog.pct}%;"></div></div>
        <span>${prog.done}/${prog.total} ready${hasNotes ? ' • Notes' : ''}</span>
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
        <span class="card-minimal-source">${escapeHtml(item.organization)}</span>
        <span class="kanban-drag-cue" aria-hidden="true">⋮⋮ Drag</span>
      </div>
    `;

    colBody.appendChild(card);
  });

  const useSingleStageGrid = state.activeStackFilter !== 'all';

  if (board) {
    board.classList.toggle('single-stage-mode', useSingleStageGrid);
  }

  stages.forEach(s => {
    const countEl = document.getElementById(`count${capitalize(s)}`);
    if (countEl) {
      countEl.textContent = counts[s];
      countEl.classList.toggle('count-bump', s === lastDroppedStage);
    }

    const pillCountEl = document.getElementById(`pillCount${capitalize(s)}`);
    if (pillCountEl) pillCountEl.textContent = counts[s];

    const colEl = document.getElementById(`col${capitalize(s)}`);
    const colBody = document.getElementById(`cards${capitalize(s)}`);
    if (!colEl || !colBody) return;

    if (useSingleStageGrid) {
      colEl.hidden = s !== state.activeStackFilter;
    } else {
      colEl.hidden = false;
    }

    if (counts[s] === 0 && !colEl.hidden) {
      colBody.innerHTML = `
        <div class="kanban-empty-state">
          Drop a card here to move it to <strong>${capitalize(s)}</strong>.
        </div>
      `;
    }
  });
}

async function removeProblemFromStack(problemId) {
  try {
    const res = await fetch(`/api/stack?user_id=student-local-session&problem_id=${problemId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (data.status === 'success') {
      showToast('Removed from stack');
      await fetchUserStack();
      renderProblemsGrid();
      if (state.lastRankedProblems.length) {
        renderRankedRecommendations(state.lastRankedProblems);
      }
      renderKanbanBoard();
    }
  } catch (err) {
    showToast('Failed to remove item', 'error');
  }
}

// ----------------------------------------------------
// Hackathons Radar
// ----------------------------------------------------
async function fetchHackathons() {
  try {
    const res = await fetch('/api/hackathons?location=all');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      state.hackathons = data.hackathons || [];
      populateDropdowns();
      updateHomeStatsFromBackend();
      if (state.activeView === 'hackathons') {
        renderHackathons();
      }
    }
  } catch (err) {
    console.error('Failed to fetch hackathons:', err);
  }
}

function isHackathonRegistrationClosed(h) {
  if ((h.status || '').toLowerCase() === 'closed') return true;
  if (!h.registration_deadline) return false;
  const deadlineMs = new Date(h.registration_deadline).getTime();
  return !Number.isNaN(deadlineMs) && deadlineMs < Date.now();
}

function toggleClosedHackathonsFilter() {
  state.showClosedHackathons = !state.showClosedHackathons;
  renderHackathons();
}

function isHackathonLocalToHub(h, userLoc) {
  const hubCity = (userLoc || '').split(',')[0].trim().toLowerCase();
  if (hubCity.length <= 2) return false;
  const hLocLower = `${h.location || ''} ${h.city || ''} ${h.region || ''}`.toLowerCase();
  return hLocLower.includes(hubCity);
}

function getDeadlineTimestamp(h) {
  if (!h || !h.registration_deadline) return Number.MAX_SAFE_INTEGER;
  const ts = new Date(h.registration_deadline).getTime();
  return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
}

function formatIcsUtc(dateObj) {
  const pad = n => String(n).padStart(2, '0');
  return `${dateObj.getUTCFullYear()}${pad(dateObj.getUTCMonth() + 1)}${pad(dateObj.getUTCDate())}T${pad(dateObj.getUTCHours())}${pad(dateObj.getUTCMinutes())}${pad(dateObj.getUTCSeconds())}Z`;
}

function escapeIcsText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function downloadHackathonIcs(hackId) {
  const h = state.hackathons.find(item => item.id === hackId);
  if (!h) return;

  const parsedStart = h.registration_deadline ? new Date(h.registration_deadline) : new Date(Date.now() + 86400000 * 7);
  const startDate = Number.isNaN(parsedStart.getTime()) ? new Date(Date.now() + 86400000 * 7) : parsedStart;
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
  const nowStamp = formatIcsUtc(new Date());
  const uid = `${(h.id || 'event').replace(/[^a-zA-Z0-9_-]/g, '')}@buildersframe.local`;

  const descriptionParts = [
    `Organizer: ${h.organizer || 'See portal'}`,
    `Format: ${h.format || 'Hybrid'} (${h.city || h.region || 'India'})`,
    h.dates ? `Event Dates: ${h.dates}` : '',
    h.prize_pool ? `Awards / Grants: ${h.prize_pool}` : '',
    h.official_url ? `Official Portal: ${h.official_url}` : ''
  ].filter(Boolean).join('\n');

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BuildersFrame//Hackathon Radar//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${formatIcsUtc(startDate)}`,
    `DTEND:${formatIcsUtc(endDate)}`,
    `SUMMARY:${escapeIcsText(`Deadline: ${h.name}`)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts)}`,
    `LOCATION:${escapeIcsText(h.location || h.city || h.region || 'Online')}`,
    h.official_url ? `URL:${h.official_url}` : '',
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean).join('\r\n');

  const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSlug = (h.name || 'hackathon').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'hackathon';
  a.href = url;
  a.download = `${safeSlug}-deadline.ics`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Calendar reminder (.ics) downloaded');
}

function renderHackathons() {
  const grid = document.getElementById('hackathonsGrid');
  if (!grid) return;

  const regionFilter = document.getElementById('hackathonRegionFilter')?.value || 'All';
  const formatFilter = document.getElementById('hackathonFormatFilter')?.value || '';
  const sortMode = document.getElementById('hackathonSortFilter')?.value || 'deadline';
  const userLoc = state.selectedLocation.toLowerCase();
  const closedBtn = document.getElementById('hackathonClosedToggleBtn');
  const closedCount = state.hackathons.filter(isHackathonRegistrationClosed).length;
  if (closedBtn) {
    closedBtn.classList.toggle('active', state.showClosedHackathons);
    closedBtn.setAttribute('aria-pressed', state.showClosedHackathons ? 'true' : 'false');
    closedBtn.textContent = closedCount > 0
      ? `Registration Closed Events (${closedCount})`
      : 'Registration Closed Events';
  }

  const filtered = state.hackathons.filter(h => {
    let matchesRegion = true;
    if (regionFilter === 'Tamil Nadu') {
      matchesRegion = h.region === 'Tamil Nadu' || (h.location || '').toLowerCase().includes('tamil nadu');
    } else if (regionFilter !== 'All') {
      matchesRegion = h.region === regionFilter;
    }
    const matchesFormat = !formatFilter || h.format === formatFilter;
    const isClosed = isHackathonRegistrationClosed(h);
    const matchesClosedToggle = state.showClosedHackathons ? isClosed : !isClosed;
    return matchesRegion && matchesFormat && matchesClosedToggle;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'name') {
      return (a.name || '').localeCompare(b.name || '');
    }
    if (sortMode === 'local') {
      const aLocal = isHackathonLocalToHub(a, userLoc) ? 0 : 1;
      const bLocal = isHackathonLocalToHub(b, userLoc) ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
    }
    const ta = getDeadlineTimestamp(a);
    const tb = getDeadlineTimestamp(b);
    return state.showClosedHackathons ? (tb - ta) : (ta - tb);
  });

  if (filtered.length === 0) {
    const emptyMsg = state.showClosedHackathons
      ? 'No registration-closed events match this filter.'
      : 'No active hackathons match this filter. Toggle "Registration Closed Events" to view past deadlines.';
    grid.innerHTML = `<p style="color:var(--text-subtle); grid-column:1/-1; text-align:center;">${emptyMsg}</p>`;
    return;
  }

  grid.innerHTML = filtered.map((h, idx) => {
    const isClosed = isHackathonRegistrationClosed(h);
    const isOngoing = !isClosed && (h.status || '').toLowerCase() === 'ongoing';
    const displayStatus = isClosed ? 'Closed' : (h.status || 'Upcoming');
    const isLocal = isHackathonLocalToHub(h, userLoc);

    const isUnverified = (h.verification_status || '').toLowerCase().includes('unverified') ||
                         (h.badge || '').toLowerCase().includes('community submitted') ||
                         (h.official_url || '').includes('localhost');

    const statusBadgeText = isUnverified ? 'Community Listing (Unverified)' : (h.verification_status || 'Portal Link Listed');
    const statusBadgeColor = isUnverified ? 'var(--color-warning)' : 'var(--color-success)';

    const mirrorBtn = h.fallback_url ? `
      <a href="${escapeHtml(safeExternalUrl(h.fallback_url))}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">
        Mirror ↗
      </a>
    ` : '';

    const calendarBtn = !isClosed ? `
      <button type="button" class="btn btn-outline btn-sm" onclick="downloadHackathonIcs('${h.id}')" title="Download .ics deadline reminder for Google / Apple Calendar">
        Calendar (.ics)
      </button>
    ` : '';

    return `
      <article class="hackathon-card motion-fade-up ${isLocal ? 'local-priority' : ''}" style="${isClosed ? 'opacity:0.75;' : ''} animation-delay: ${Math.min(idx, 6) * 35}ms;">
        <div class="hackathon-badge-row">
          <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
            <span class="status-badge ${isOngoing ? 'ongoing' : (isClosed ? 'closed' : 'upcoming')}">${escapeHtml(displayStatus)}</span>
            <span style="font-size:0.72rem; color:${statusBadgeColor}; font-weight:700;">
              ${escapeHtml(statusBadgeText)}
            </span>
          </div>
          <span class="principle-tag">${escapeHtml(h.badge || 'Collegiate')}</span>
        </div>

        <h3 class="hackathon-name">${escapeHtml(h.name)}</h3>
        <p class="hackathon-organizer">Organizer: ${escapeHtml(h.organizer)} • Checked ${escapeHtml(h.checked_date || 'N/A')}</p>

        <div class="countdown-box">
          <span>Deadline (IST):</span>
          <strong class="countdown-timer" data-deadline="${escapeHtml(h.registration_deadline)}">Calculating...</strong>
        </div>

        <div class="hackathon-info-grid">
          <div class="info-item">
            <label>Dates</label>
            <span>${escapeHtml(h.dates || 'See portal')}</span>
          </div>
          <div class="info-item">
            <label>Format &amp; Location</label>
            <span>${escapeHtml(h.format)} • ${escapeHtml(h.city || h.region)}</span>
          </div>
          <div class="info-item">
            <label>Team Size</label>
            <span>${escapeHtml(h.team_size || '2 to 5 members')}</span>
          </div>
          <div class="info-item">
            <label>Awards / Grants</label>
            <span style="color:var(--color-success);">${escapeHtml(h.prize_pool || 'See portal')}</span>
          </div>
        </div>

        <div style="font-size:0.82rem; color:var(--text-muted); margin-bottom:1rem; flex:1;">
          ${escapeHtml(h.description || 'Check the organizer portal for full rules and eligibility.')}
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; border-top:1px solid var(--border-subtle); padding-top:0.85rem; flex-wrap:wrap;">
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="filterProblemsForHackathon('${h.id}')">
              Related Problems
            </button>
            ${calendarBtn}
            <button type="button" class="btn btn-outline btn-sm" onclick="openReportHackathonModal('${h.id}')">
              Report Link
            </button>
          </div>

          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            ${mirrorBtn}
            <a href="${escapeHtml(safeExternalUrl(h.official_url))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
              Official Portal ↗
            </a>
          </div>
        </div>
      </article>
    `;
  }).join('');

  updateCountdownValues();
}

function filterProblemsForHackathon(hackathonId) {
  const hack = state.hackathons.find(h => h.id === hackathonId);
  if (!hack) return;

  switchView('discovery');

  const matchedIds = hack.matched_problem_ids || [];
  if (matchedIds.length > 0) {
    state.selectedDomain = '';
    document.querySelectorAll('.domain-pill').forEach(pill => {
      pill.classList.toggle('active', pill.dataset.domain === '');
    });
    const searchInput = document.getElementById('problemSearchInput');
    if (searchInput) searchInput.value = '';
    state.filteredProblems = state.problems.filter(p => matchedIds.includes(p.id));
    renderProblemsGrid();
    updateResultsCount();
    showToast(`Showing ${state.filteredProblems.length} challenges linked to ${hack.name}`);
  } else {
    selectDomainPill('');
    showToast(`Showing challenges for ${hack.name}`);
  }
}

function updateCountdownValues() {
  document.querySelectorAll('.countdown-timer').forEach(el => {
    const deadlineStr = el.dataset.deadline;
    if (!deadlineStr) return;
    const deadline = new Date(deadlineStr).getTime();
    if (Number.isNaN(deadline)) {
      el.textContent = deadlineStr;
      return;
    }
    const distance = deadline - Date.now();
    if (distance < 0) {
      el.textContent = 'Registration Closed';
      return;
    }

    const days = Math.floor(distance / (1000 * 60 * 60 * 24));
    const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    el.textContent = `${days}d ${hours}h ${minutes}m left`;
  });
}

function startCountdownTimer() {
  updateCountdownValues();
  if (countdownTimerId) clearInterval(countdownTimerId);
  countdownTimerId = setInterval(updateCountdownValues, 15000);
}

// ----------------------------------------------------
// Community Discussion Rooms
// ----------------------------------------------------
function renderCommunitySidebar() {
  const container = document.getElementById('communityRoomsList');
  if (!container) return;

  const query = (document.getElementById('communityRoomSearch')?.value || '').trim().toLowerCase();
  const filteredRooms = state.problems.filter(p => {
    if (!query) return true;
    const corpus = `${p.code || ''} ${p.title || ''} ${p.domain || ''} ${p.organization || ''}`.toLowerCase();
    return corpus.includes(query);
  });

  if (filteredRooms.length === 0) {
    container.innerHTML = `<div style="padding:1rem; font-size:0.8rem; color:var(--text-subtle); text-align:center;">No problem rooms match "${escapeHtml(query)}".</div>`;
    return;
  }

  container.innerHTML = filteredRooms.map(p => {
    const isActive = p.id === state.activeCommunityProblemId;
    return `
      <div class="community-room-item ${isActive ? 'active' : ''}" role="button" tabindex="0" onclick="loadCommunityRoom('${p.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();loadCommunityRoom('${p.id}')}">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.2rem;">
          <span class="problem-code-badge" style="font-size:0.68rem;">${escapeHtml(p.code)}</span>
          <span style="font-size:0.7rem; color:var(--text-subtle);">${escapeHtml(p.category)}</span>
        </div>
        <div style="font-size:0.84rem; font-weight:600; line-height:1.3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          ${escapeHtml(p.title)}
        </div>
      </div>
    `;
  }).join('');
}

async function loadCommunityRoom(problemId) {
  state.activeCommunityProblemId = problemId;
  renderCommunitySidebar();

  const prob = state.problems.find(p => p.id === problemId);
  if (prob) {
    const titleEl = document.getElementById('activeRoomTitle');
    const codeEl = document.getElementById('activeRoomCode');
    if (titleEl) titleEl.textContent = `${prob.code} — ${prob.title}`;
    if (codeEl) codeEl.textContent = `${prob.domain} • Peer Notes & Questions`;
  }

  try {
    const res = await fetch(`/api/community/${problemId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      state.communityMessages[problemId] = data.messages || [];
      renderRoomMessages(state.communityMessages[problemId]);
    }
  } catch (err) {
    console.error('Failed to load room messages:', err);
  }
}

function renderRoomMessages(messages) {
  const stream = document.getElementById('chatMessagesStream');
  if (!stream) return;

  if (!messages || messages.length === 0) {
    stream.innerHTML = `
      <div style="text-align:center; padding:3rem 1rem; color:var(--text-subtle);">
        <p style="font-weight:600; color:var(--text-main);">No notes yet in this problem room.</p>
        <p style="font-size:0.82rem; margin-top:0.35rem;">Share a dataset link, scope question, or hardware setup tip.</p>
      </div>
    `;
    return;
  }

  stream.innerHTML = messages.map(msg => {
    const isVerified = msg.is_verified_hint === 1;

    let typeTag = '';
    if (msg.message_type === 'solution_hint') typeTag = '<span style="color:var(--color-success); font-weight:700;">Solution Hint</span>';
    else if (msg.message_type === 'question') typeTag = '<span style="color:#1D4ED8; font-weight:700;">Question</span>';
    else if (msg.message_type === 'resource') typeTag = '<span style="color:var(--color-warning); font-weight:700;">Dataset / Link</span>';
    else typeTag = '<span style="color:var(--text-muted); font-weight:700;">Discussion</span>';

    return `
      <div class="chat-msg-card ${isVerified ? 'verified-hint' : ''}">
        <div class="msg-author-row">
          <div>
            <span class="msg-author-name">${escapeHtml(msg.author_name)}</span>
            <span class="msg-author-badge"> • ${escapeHtml(msg.author_college || 'Student')} (${escapeHtml(msg.author_level)})</span>
          </div>
          <div>${typeTag}</div>
        </div>

        <div class="msg-text">${escapeHtml(msg.content)}</div>

        <div class="msg-footer">
          <span>${escapeHtml(msg.created_at || 'Recently')}</span>
          <button type="button" class="btn btn-outline btn-sm" style="padding:0.2rem 0.55rem; font-size:0.74rem;" onclick="upvoteMessage(${msg.id})">
            ▲ Helpful (${msg.upvotes})
          </button>
        </div>
      </div>
    `;
  }).join('');

  stream.scrollTop = stream.scrollHeight;
}

function filterRoomMessages(filterType) {
  const msgs = state.communityMessages[state.activeCommunityProblemId] || [];
  if (filterType === 'verified') {
    renderRoomMessages(msgs.filter(m => m.is_verified_hint === 1));
  } else {
    renderRoomMessages(msgs);
  }
}

async function postCommunityMessage() {
  const input = document.getElementById('newMsgContent');
  const typeSelect = document.getElementById('newMsgType');
  const content = (input?.value || '').trim();
  const msgType = typeSelect?.value || 'discussion';

  if (!content) return;

  try {
    const res = await fetch(`/api/community/${state.activeCommunityProblemId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        author_name: state.currentUser?.full_name || 'Student Builder (Local Session)',
        author_college: state.currentUser?.college || state.selectedLocation,
        author_level: state.studentProfile.level,
        message_type: msgType,
        content: content
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      input.value = '';
      showToast('Note posted to room');
      await loadCommunityRoom(state.activeCommunityProblemId);
    }
  } catch (err) {
    showToast('Failed to post message', 'error');
  }
}

async function upvoteMessage(msgId) {
  try {
    const res = await fetch('/api/community-upvote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_id: msgId })
    });
    const data = await res.json();
    if (data.status === 'success') {
      await loadCommunityRoom(state.activeCommunityProblemId);
    }
  } catch (err) {
    console.error('Upvote failed:', err);
  }
}

function openProblemCommunity(problemId) {
  switchView('community');
  loadCommunityRoom(problemId);
}

// ----------------------------------------------------
// Teammate Collaboration Board
// ----------------------------------------------------
async function fetchCollaborationPosts() {
  try {
    const res = await fetch('/api/collaboration');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      state.collaborationPosts = data.collaboration_posts || [];
      if (state.activeView === 'collaboration') {
        renderCollaborationGrid();
      }
    }
  } catch (err) {
    console.error('Failed to fetch collaboration posts:', err);
  }
}

function copyTeamContact(postId) {
  const post = state.collaborationPosts.find(p => String(p.id) === String(postId));
  if (!post || !post.contact_handle) return;
  copyTextToClipboard(post.contact_handle, `Copied contact: ${post.contact_handle}`);
}

async function toggleTeamPostStatus(postId, nextStatus) {
  try {
    const res = await fetch('/api/collaboration', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ post_id: postId, status: nextStatus })
    });
    const data = await res.json();
    if (res.ok && data.status === 'success') {
      await fetchCollaborationPosts();
      renderCollaborationGrid();
      showToast(nextStatus === 'closed' ? 'Team marked as Full' : 'Team posting reopened');
    } else {
      showToast(data.message || 'Could not update team status', 'error');
    }
  } catch (err) {
    showToast('Failed to update team status', 'error');
  }
}

function renderCollaborationGrid() {
  const grid = document.getElementById('collabGrid');
  if (!grid) return;

  const query = (document.getElementById('collabSkillFilter')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('collabStatusFilter')?.value || 'open';

  const filtered = state.collaborationPosts.filter(post => {
    const postStatus = (post.status || 'open').toLowerCase();
    if (statusFilter === 'open' && postStatus === 'closed') return false;
    if (!query) return true;
    const corpus = `${post.team_name || ''} ${post.lead_name || ''} ${post.lead_college || ''} ${post.problem_title || ''} ${post.hackathon_name || ''} ${post.description || ''} ${(post.looking_for_skills || []).join(' ')}`.toLowerCase();
    return corpus.includes(query);
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column:1/-1; text-align:center; padding:3rem 1rem; color:var(--text-subtle);">
        <p>${state.collaborationPosts.length === 0 ? 'No active teammate postings right now.' : 'No team postings match your current skill or status filter.'}</p>
        <button type="button" class="btn btn-primary btn-sm" style="margin-top:0.5rem;" onclick="openCreateTeamModal()">+ Post Team Opening</button>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map((post, idx) => {
    const isClosed = (post.status || 'open').toLowerCase() === 'closed';
    const skillsHtml = (post.looking_for_skills || []).map(s => `
      <span class="tag-pill">${escapeHtml(s)}</span>
    `).join('');
    const contactStr = String(post.contact_handle || '');
    const isEmail = contactStr.includes('@') && !contactStr.includes(' ');
    const connectBtn = isEmail
      ? `<a href="mailto:${encodeURIComponent(contactStr)}?subject=Connecting%20for%20Hackathon%20Team%20${encodeURIComponent(post.team_name || '')}" class="btn btn-primary btn-sm">Email ↗</a>`
      : '';

    return `
      <article class="collab-card motion-fade-up ${isClosed ? 'team-closed' : ''}" style="animation-delay: ${Math.min(idx, 6) * 35}ms;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.5rem;">
          <div>
            <h3 style="font-size:1.08rem;">${escapeHtml(post.team_name)}</h3>
            <span style="font-size:0.78rem; color:var(--text-subtle);">Lead: ${escapeHtml(post.lead_name)} • ${escapeHtml(post.lead_college)}</span>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:0.3rem;">
            <span class="team-status-badge ${isClosed ? 'closed' : 'open'}">${isClosed ? 'Team Full' : 'Open'}</span>
            <span class="principle-tag">${post.current_members}/${post.max_members} members</span>
          </div>
        </div>

        <div style="background:var(--bg-surface-subtle); padding:0.55rem 0.75rem; border-radius:var(--radius-sm); border:1px solid var(--border-subtle); margin:0.5rem 0; font-size:0.82rem;">
          <div><strong>Challenge:</strong> ${escapeHtml(post.problem_title || 'Open Challenge')}</div>
          <div><strong>Target Event:</strong> ${escapeHtml(post.hackathon_name || 'Collegiate Hackathon')}</div>
        </div>

        <p style="font-size:0.86rem; color:var(--text-muted); line-height:1.55; margin-bottom:0.85rem; flex:1;">
          ${escapeHtml(post.description)}
        </p>

        <div style="margin-bottom:1rem;">
          <label style="display:block; font-size:0.74rem; color:var(--text-subtle); font-weight:700; margin-bottom:0.35rem;">Looking for skills:</label>
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
            ${skillsHtml}
          </div>
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; padding-top:0.75rem; border-top:1px solid var(--border-subtle); flex-wrap:wrap;">
          <span style="font-size:0.76rem; color:var(--text-subtle); word-break:break-all;">Contact: ${escapeHtml(contactStr)}</span>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="copyTeamContact(${post.id})">Copy Contact</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="toggleTeamPostStatus(${post.id}, '${isClosed ? 'open' : 'closed'}')">${isClosed ? 'Reopen' : 'Mark Full'}</button>
            ${connectBtn}
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function openCreateTeamModal() {
  populateDropdowns();
  openModal('teamModal');
}

async function submitTeamPosting() {
  const teamName = document.getElementById('postTeamName')?.value;
  const leadName = document.getElementById('postLeadName')?.value;
  const leadCollege = document.getElementById('postLeadCollege')?.value;
  const probSelect = document.getElementById('postProblemSelect');
  const hackSelect = document.getElementById('postHackathonSelect');
  const skillsRaw = document.getElementById('postSkillsNeeded')?.value || '';
  const currentMembers = document.getElementById('postCurrentMembers')?.value || 1;
  const maxMembers = document.getElementById('postMaxMembers')?.value || 6;
  const desc = document.getElementById('postDescription')?.value;
  const contact = document.getElementById('postContactHandle')?.value;

  const skills = skillsRaw.split(',').map(s => s.trim()).filter(Boolean);

  try {
    const res = await fetch('/api/collaboration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        team_name: teamName,
        lead_name: leadName,
        lead_college: leadCollege,
        lead_level: state.studentProfile.level,
        problem_id: probSelect?.value,
        problem_title: probSelect?.options[probSelect.selectedIndex]?.text,
        hackathon_id: hackSelect?.value,
        hackathon_name: hackSelect?.options[hackSelect.selectedIndex]?.text,
        looking_for_skills: skills,
        current_members: currentMembers,
        max_members: maxMembers,
        description: desc,
        contact_handle: contact
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      showToast('Team opening published');
      closeModal('teamModal');
      await fetchCollaborationPosts();
      switchView('collaboration');
    }
  } catch (err) {
    showToast('Failed to publish team opening', 'error');
  }
}

async function uploadProfileAvatarToFirebase(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  const statusEl = document.getElementById('profAvatarStatus');
  if (!file) return;
  if (!window.BuildersFirebase) {
    showToast('Firebase Storage client is not loaded', 'error');
    return;
  }
  if (statusEl) statusEl.textContent = 'Uploading to Firebase Storage...';
  try {
    const downloadUrl = await window.BuildersFirebase.uploadAvatarFile(file);
    const hiddenEl = document.getElementById('profPhotoUrl');
    if (hiddenEl) hiddenEl.value = downloadUrl;
    if (statusEl) statusEl.textContent = 'Uploaded to Firebase Storage ✓ (click Save Profile)';
    showToast('Avatar uploaded to Firebase Cloud Storage');
  } catch (err) {
    if (statusEl) statusEl.textContent = err?.message || 'Upload failed';
    showToast(err?.message || 'Firebase Storage upload requires active Firebase config & sign-in', 'error');
  }
}

async function streamFirebaseAIBrief() {
  const btn = document.getElementById('firebaseAiBriefBtn');
  const content = document.getElementById('agentDrawerContent');
  const prob = state.problems.find(p => p.id === state.activeProblemId);
  if (!prob || !content) {
    showToast('Open a problem statement first to generate a Gemini brief', 'error');
    return;
  }
  if (!window.BuildersFirebase) {
    showToast('Firebase AI Logic client not ready', 'error');
    return;
  }

  let liveBox = document.getElementById('firebaseAiLiveCard');
  if (!liveBox) {
    liveBox = document.createElement('div');
    liveBox.id = 'firebaseAiLiveCard';
    liveBox.className = 'fb-ai-live-card';
    content.prepend(liveBox);
  }

  liveBox.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; margin-bottom:0.45rem;">
      <strong style="font-size:0.84rem; color:var(--color-primary);">Live Firebase AI Logic (Gemini)</strong>
      <span class="pill-tag-muted">Streaming...</span>
    </div>
    <pre class="fb-ai-stream-pre" id="firebaseAiStreamText">Connecting to Firebase AI Logic...</pre>
  `;

  if (btn) btn.disabled = true;
  try {
    const result = await window.BuildersFirebase.streamLiveGeminiBrief(prob, state.studentProfile, (fullText) => {
      const pre = document.getElementById('firebaseAiStreamText');
      if (pre) pre.textContent = fullText;
    });
    liveBox.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; margin-bottom:0.45rem;">
        <strong style="font-size:0.84rem; color:var(--color-primary);">Live Firebase AI Logic (${escapeHtml(result.model)})</strong>
        <span class="pill-tag-muted">Live Gemini Output</span>
      </div>
      <pre class="fb-ai-stream-pre">${escapeHtml(result.text)}</pre>
    `;
    showToast(`Live Gemini brief generated (${result.model})`);
  } catch (err) {
    liveBox.innerHTML = `
      <strong style="font-size:0.84rem; color:var(--color-primary);">Firebase AI Logic (Setup Needed)</strong>
      <p style="font-size:0.78rem; color:var(--text-muted); margin-top:0.35rem; line-height:1.5;">
        ${escapeHtml(err?.message || 'Configure Firebase Web SDK in .env and enable AI Logic in Firebase Console to stream live Gemini briefs. The template-guided starter blueprint below remains available offline.')}
      </p>
    `;
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ----------------------------------------------------
// Template-Guided Research & Build Planner Drawer
// ----------------------------------------------------
async function openAgentResearch(problemId) {
  state.activeProblemId = problemId;
  const prob = state.problems.find(p => p.id === problemId);
  const codeEl = document.getElementById('agentDrawerProblemCode');
  if (codeEl && prob) codeEl.textContent = `${prob.code} — ${prob.title}`;

  const overlay = document.getElementById('agentDrawerOverlay');
  const panel = document.getElementById('agentDrawerPanel');
  if (overlay) overlay.classList.add('active');
  if (panel) panel.classList.add('open');

  const content = document.getElementById('agentDrawerContent');
  if (content) {
    content.innerHTML = `
      <div style="text-align:center; padding:3rem 1rem; color:var(--text-subtle);">
        <p style="font-size:1rem; font-weight:700; color:var(--text-main);">Loading starter plan...</p>
        <p style="font-size:0.84rem; margin-top:0.35rem;">Preparing domain template, validation questions, and milestone checklist.</p>
      </div>
    `;
  }

  try {
    const res = await fetch('/api/ai-agent/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        problem_id: problemId,
        student_profile: {
          ...state.studentProfile,
          team_size: state.studentProfile.teamSize
        }
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'success') {
      renderAgentReport(data.research_report);
    }
  } catch (err) {
    if (content) {
      content.innerHTML = `<p style="color:var(--color-danger);">Unable to load starter planner from /api/ai-agent/analyze.</p>`;
    }
  }
}

function closeAgentDrawer() {
  const overlay = document.getElementById('agentDrawerOverlay');
  const panel = document.getElementById('agentDrawerPanel');
  if (overlay) overlay.classList.remove('active');
  if (panel) panel.classList.remove('open');
}

function renderAgentReport(r) {
  const content = document.getElementById('agentDrawerContent');
  if (!content) return;

  const arch = r.architecture_blueprint || {};

  const roadmapHtml = (r.hackathon_roadmap || []).map(phase => `
    <div style="margin-bottom:0.85rem; background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); padding:0.85rem; border-radius:var(--radius-sm);">
      <strong style="color:var(--text-main); font-size:0.86rem; display:block; margin-bottom:0.35rem;">${escapeHtml(phase.phase)}</strong>
      <ul style="margin-left:1.25rem; font-size:0.82rem; color:var(--text-muted); margin-bottom:0;">
        ${phase.tasks.map(t => `<li style="margin-bottom:0.2rem;">${escapeHtml(t)}</li>`).join('')}
      </ul>
    </div>
  `).join('');

  const interviewHtml = (r.interview_prompts || []).map((p, i) => `
    <li style="margin-bottom:0.45rem; font-size:0.83rem; color:var(--text-muted);">
      <strong>Q${i + 1}:</strong> ${escapeHtml(p)}
    </li>
  `).join('');

  const judgeHtml = (r.judge_prep || []).map(j => `
    <div style="margin-bottom:0.7rem; background:var(--color-warning-soft); border:1px solid rgba(124, 74, 3, 0.25); padding:0.75rem; border-radius:var(--radius-sm); font-size:0.82rem;">
      <strong style="color:var(--color-warning);">Likely Question: "${escapeHtml(j.question)}"</strong>
      <div style="margin-top:0.25rem; color:var(--text-main);"><strong>Suggested Angle:</strong> ${escapeHtml(j.defense)}</div>
    </div>
  `).join('');

  const pt = r.profile_tailoring || null;
  const profileTailoringHtml = pt ? `
    <div class="profile-tailoring-box">
      <div style="font-weight:700; margin-bottom:0.25rem;">Tailored to Your Builder Profile (${escapeHtml(pt.user_level || 'Student')} • Squad of ${escapeHtml(String(pt.team_size || 4))})</div>
      <div style="color:var(--text-muted); margin-bottom:0.25rem;">${escapeHtml(pt.coverage_note || '')}</div>
      ${pt.team_split ? `<div style="font-size:0.78rem; color:var(--text-main);"><strong>Suggested split:</strong> ${escapeHtml(pt.team_split)}</div>` : ''}
    </div>
  ` : '';

  content.innerHTML = `
    <div class="prose">
      ${profileTailoringHtml}
      <div style="background:var(--color-primary-soft); border:1px solid var(--border-sage); border-radius:var(--radius-sm); padding:0.85rem 1rem; margin-bottom:1.15rem;">
        <h4 style="color:var(--text-main); font-size:0.88rem; margin-bottom:0.25rem;">Suggested Starting Direction (Template-Guided)</h4>
        <p style="color:var(--text-muted); font-size:0.84rem; margin:0;">${escapeHtml(r.breakthrough_advantage)}</p>
      </div>

      <h3>1. Suggested Starter Architecture</h3>
      <table style="width:100%; border-collapse:collapse; font-size:0.82rem; margin-bottom:1.15rem;">
        <tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:0.45rem 0.4rem; font-weight:700; width:130px; color:var(--text-main);">Client Tier</td><td style="padding:0.45rem 0.4rem; color:var(--text-muted);">${escapeHtml(arch.client_tier || 'N/A')}</td></tr>
        <tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:0.45rem 0.4rem; font-weight:700; color:var(--text-main);">Edge / ML Tier</td><td style="padding:0.45rem 0.4rem; color:var(--text-muted);">${escapeHtml(arch.edge_ml || 'N/A')}</td></tr>
        <tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:0.45rem 0.4rem; font-weight:700; color:var(--text-main);">Backend &amp; DB</td><td style="padding:0.45rem 0.4rem; color:var(--text-muted);">${escapeHtml(arch.backend_db || 'N/A')}</td></tr>
        <tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:0.45rem 0.4rem; font-weight:700; color:var(--text-main);">Hardware Notes</td><td style="padding:0.45rem 0.4rem; color:var(--text-muted);">${escapeHtml(arch.hardware_bom || 'Software only')}</td></tr>
        <tr><td style="padding:0.45rem 0.4rem; font-weight:700; color:var(--text-main);">Data / APIs</td><td style="padding:0.45rem 0.4rem; color:var(--text-muted);">${escapeHtml(arch.key_apis || 'Public datasets')}</td></tr>
      </table>

      <h3>2. Phased Sprint Checklist</h3>
      <p style="font-size:0.8rem; color:var(--text-subtle);">Suggested milestones to keep scope bounded to one working loop:</p>
      ${roadmapHtml}

      <h3>3. Field Validation Prompts</h3>
      <p style="font-size:0.8rem; color:var(--text-subtle);">Questions to check with affected users or mentors before building:</p>
      <ol style="margin-left:1.25rem;">
        ${interviewHtml}
      </ol>

      <h3 style="margin-top:1.15rem;">4. Review &amp; Q&amp;A Prep</h3>
      ${judgeHtml}

      <div id="agentChatThread" style="margin-top:1.35rem; border-top:1px dashed var(--border-medium); padding-top:1rem;"></div>
    </div>
  `;
}

async function sendAgentChatMessage() {
  const input = document.getElementById('agentChatInput');
  const userMsg = (input?.value || '').trim();
  if (!userMsg || !state.activeProblemId) return;

  const chatThread = document.getElementById('agentChatThread');
  if (chatThread) {
    const userBubble = document.createElement('div');
    userBubble.style.cssText = 'background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); padding:0.65rem 0.85rem; border-radius:var(--radius-sm); margin-bottom:0.7rem; font-size:0.85rem;';
    userBubble.innerHTML = `<strong>You:</strong> ${escapeHtml(userMsg)}`;
    chatThread.appendChild(userBubble);
    input.value = '';
  }

  try {
    const res = await fetch('/api/ai-agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        problem_id: state.activeProblemId,
        message: userMsg,
        student_profile: {
          ...state.studentProfile,
          team_size: state.studentProfile.teamSize
        }
      })
    });
    const data = await res.json();
    if (data.status === 'success' && chatThread) {
      const agentBubble = document.createElement('div');
      agentBubble.style.cssText = 'background:var(--bg-surface); border:1px solid var(--border-subtle); padding:0.85rem 1rem; border-radius:var(--radius-sm); margin-bottom:0.85rem; font-size:0.85rem; border-left:3px solid var(--color-primary);';
      agentBubble.innerHTML = `
        <div style="font-size:0.74rem; color:var(--color-primary); font-weight:700; margin-bottom:0.25rem;">Template Guide</div>
        <div class="prose">${escapeHtml(data.agent_response).replace(/\n/g, '<br>')}</div>
      `;
      chatThread.appendChild(agentBubble);
      agentBubble.scrollIntoView({ behavior: prefersReducedMotion.matches ? 'auto' : 'smooth' });
    }
  } catch (err) {
    showToast('Planner request failed', 'error');
  }
}

// ----------------------------------------------------
// Problem Dossier Modal (Honest Source & Prototype Separation)
// ----------------------------------------------------
function safeExternalUrl(url) {
  if (!url || typeof url !== 'string') return '#';
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return '#';
}

function openProblemDossier(problemId, { updateHash = true } = {}) {
  const prob = state.problems.find(p => p.id === problemId);
  if (!prob) return;
  state.activeProblemId = prob.id;
  if (updateHash) {
    pushHashRoute(`problem/${encodeURIComponent(prob.id)}`);
  }

  document.getElementById('modalDossierCode').textContent = prob.code;
  document.getElementById('modalDossierTitle').textContent = prob.title;

  const body = document.getElementById('modalDossierBody');
  if (body) {
    let protosHtml = '<p style="color:var(--text-subtle);">No earlier attempt notes recorded for this problem.</p>';
    if (prob.previous_prototypes && prob.previous_prototypes.length > 0) {
      protosHtml = prob.previous_prototypes.map(pt => {
        const hasRealRepo = pt.repo_url && !isExamplePlaceholderUrl(pt.repo_url) && safeExternalUrl(pt.repo_url) !== '#';
        const repoBadge = hasRealRepo
          ? `<a href="${escapeHtml(safeExternalUrl(pt.repo_url))}" target="_blank" rel="noopener noreferrer" style="font-weight:700;">Reference Repo ↗</a>`
          : `<span style="font-size:0.74rem; color:var(--text-subtle); font-weight:500;">Curated summary note (no public repo linked)</span>`;

        return `
          <div style="background:var(--bg-surface-subtle); border:1px solid var(--border-subtle); border-radius:var(--radius-sm); padding:0.75rem 1rem; margin-bottom:0.6rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap; font-size:0.84rem; font-weight:700; color:var(--text-main);">
              <span>${escapeHtml(pt.team_name)} (${escapeHtml(pt.year)})</span>
              ${repoBadge}
            </div>
            <p style="font-size:0.82rem; color:var(--text-muted); margin:0.35rem 0;">${escapeHtml(pt.prototype_summary)}</p>
            <div style="font-size:0.79rem; color:var(--color-danger); background:var(--color-danger-soft); padding:0.35rem 0.55rem; border-radius:4px;">
              <strong>Reported limitation:</strong> ${escapeHtml(pt.shortcoming)}
            </div>
          </div>
        `;
      }).join('');
    }

    const sourcesHtml = (prob.sources || []).map(s => {
      const safeHref = safeExternalUrl(s.url);
      const linkHtml = safeHref !== '#'
        ? `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.name)}</a>`
        : `<span>${escapeHtml(s.name)}</span>`;
      return `
        <li>
          ${linkHtml}
          <span style="font-size:0.76rem; color:var(--text-subtle);"> (Listed check date: ${escapeHtml(s.checked_date || prob.checked_date)})</span>
        </li>
      `;
    }).join('');

    const skillsHtml = (prob.required_skills || []).map(s => `<span class="f-skill-chip">${escapeHtml(s)}</span>`).join('');

    const m = state.matchScoresById[prob.id] || null;
    const stackItem = state.stack.find(s => s.problem_id === prob.id) || null;
    const stackStagePicker = renderStackStageQuickBar(prob.id);
    let stackWorkspaceHtml = '';
    if (stackItem) {
      const checklistObj = (stackItem.checklist && typeof stackItem.checklist === 'object') ? stackItem.checklist : {};
      const prog = getChecklistProgress(checklistObj);
      const checklistItemsHtml = STACK_CHECKLIST_ITEMS.map(it => {
        const checked = Boolean(checklistObj[it.key]);
        return `
          <label class="stack-check-item ${checked ? 'done' : ''}">
            <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleStackChecklistItem('${prob.id}', '${it.key}', this.checked)">
            <span>${escapeHtml(it.label)}</span>
          </label>
        `;
      }).join('');

      const hackOptions = [
        `<option value="">No target hackathon linked yet</option>`,
        ...state.hackathons.map(h => {
          const isSel = stackItem.target_hackathon_id === h.id;
          const statusSuffix = isHackathonRegistrationClosed(h) ? ' (Closed)' : '';
          return `<option value="${escapeHtml(h.id)}" ${isSel ? 'selected' : ''}>${escapeHtml(h.name)}${statusSuffix}</option>`;
        })
      ].join('');

      stackWorkspaceHtml = `
        <div class="stack-workspace-panel">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; margin-bottom:0.45rem; flex-wrap:wrap;">
            <strong style="font-size:0.84rem; color:var(--text-main);">Sprint Readiness Checklist</strong>
            <span class="principle-tag" id="dossierReadinessBadge">${prog.done}/${prog.total} Ready</span>
          </div>
          <div class="kanban-progress-track" style="margin-bottom:0.65rem;">
            <div class="kanban-progress-fill" id="dossierReadinessFill" style="width:${prog.pct}%;"></div>
          </div>
          <div class="stack-checklist-grid">
            ${checklistItemsHtml}
          </div>

          <div style="margin-top:0.8rem;">
            <label for="dossierTargetHackathon" style="display:block; font-size:0.76rem; font-weight:700; color:var(--text-subtle); margin-bottom:0.3rem;">Target Hackathon</label>
            <select id="dossierTargetHackathon" class="filter-select" style="width:100%;">
              ${hackOptions}
            </select>
          </div>

          <div style="margin-top:0.75rem;">
            <label for="dossierStackNotes" style="display:block; font-size:0.76rem; font-weight:700; color:var(--text-subtle); margin-bottom:0.3rem;">Team Sprint Notes &amp; Decisions</label>
            <textarea id="dossierStackNotes" class="stack-notes-textarea" rows="3" placeholder="Record dataset links, mentor advice, API constraints, or demo flow decisions...">${escapeHtml(stackItem.notes || '')}</textarea>
          </div>

          <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-top:0.65rem;">
            <button type="button" class="btn btn-primary btn-sm" onclick="saveStackWorkspaceDetails('${prob.id}')">Save Notes &amp; Event</button>
            <button type="button" class="btn btn-soft btn-sm" onclick="closeModal('dossierModal'); generateProjectBrief('${prob.id}', 'brief');">Export Brief / Pitch Deck</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="removeProblemFromStack('${prob.id}'); closeModal('dossierModal');">Remove from Stack</button>
          </div>
        </div>
      `;
    }
    const stackPreviewHtml = `
      <div class="fit-breakdown-box" style="margin-top:0; margin-bottom:1rem;">
        ${stackStagePicker}
        ${stackWorkspaceHtml}
      </div>
    `;

    let matchPreviewHtml = '';
    if (m) {
      const bd = m.score_breakdown || {};
      const matched = m.matched_skills || [];
      const aliasMatched = m.alias_matched_skills || [];
      const missing = m.missing_skills || [];
      const reasonsHtml = (m.fit_reasons || []).map(r => `<div class="fit-reason-item"><span>✓</span><span>${escapeHtml(r)}</span></div>`).join('');
      const cautionsHtml = (m.cautions || []).map(c => `<div class="caution-item"><span>!</span><span>${escapeHtml(c)}</span></div>`).join('');
      const hackLink = (m.recommended_hackathons && m.recommended_hackathons[0])
        ? `<div style="margin-top:0.45rem; font-size:0.78rem; color:var(--text-main);"><strong>Related Event:</strong> ${escapeHtml(m.recommended_hackathons[0].name)} (${escapeHtml(m.recommended_hackathons[0].format)})</div>`
        : '';

      matchPreviewHtml = `
        <div class="fit-breakdown-box" style="margin-top:0; margin-bottom:1rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.45rem;">
            <span class="fit-breakdown-title" style="margin:0;">Why this ranked here (Fit Index ${escapeHtml(String(m.match_score || 0))}/100)</span>
          </div>
          <div class="score-breakdown-row" aria-label="Score components">
            <span class="score-chip">Base ${bd.baseline ?? 30}</span>
            <span class="score-chip positive">Skills +${bd.skill_overlap ?? 0}</span>
            <span class="score-chip ${bd.level_fit >= 12 ? 'positive' : ''}">Level +${bd.level_fit ?? 0}</span>
            <span class="score-chip ${bd.domain_fit > 0 ? 'positive' : ''}">Domain +${bd.domain_fit ?? 0}</span>
            ${bd.team_readiness !== undefined ? `<span class="score-chip ${bd.team_readiness >= 0 ? 'positive' : 'caution'}">Team ${bd.team_readiness >= 0 ? '+' : ''}${bd.team_readiness}</span>` : ''}
            ${bd.stack_synergy ? `<span class="score-chip ${bd.stack_synergy >= 0 ? 'positive' : 'caution'}">Stack ${bd.stack_synergy >= 0 ? '+' : ''}${bd.stack_synergy}</span>` : ''}
            ${bd.event_proximity ? `<span class="score-chip positive">Nearby +${bd.event_proximity}</span>` : ''}
          </div>
          <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.45rem;">
            <strong>Overlapping skills:</strong> ${matched.length ? escapeHtml(matched.join(', ')) : 'None directly'}
            ${aliasMatched.length ? ` • <strong>Related:</strong> ${escapeHtml(aliasMatched.join(', '))}` : ''}
            • <strong>Gaps / teammates needed:</strong> ${missing.length ? escapeHtml(missing.join(', ')) : 'None'}
          </div>
          ${reasonsHtml}
          ${cautionsHtml}
          ${hackLink}
        </div>
      `;
    }

    body.innerHTML = `
      ${stackPreviewHtml}
      ${matchPreviewHtml}
      <h3>Originating Organization &amp; Capability Level</h3>
      <p><strong>${escapeHtml(prob.organization)}</strong> • Domain: ${escapeHtml(prob.domain)} • Category: ${escapeHtml(prob.category)} • Capability Level: <strong>${escapeHtml(prob.difficulty)}</strong> • Checked: ${escapeHtml(prob.checked_date || 'N/A')}</p>

      <h3>Problem Summary &amp; Required Skills</h3>
      <p>${escapeHtml(prob.summary)}</p>
      <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.9rem;">${skillsHtml}</div>

      <h3>Affected Group &amp; Problem Context</h3>
      <div class="problem-affected" style="margin-bottom:0.65rem;">
        <strong>Target Group:</strong> ${escapeHtml(prob.affected_group)}
      </div>
      <p>${escapeHtml(prob.context)}</p>

      <h3>Stated Constraints</h3>
      <p style="background:var(--color-warning-soft); border:1px solid rgba(124, 74, 3, 0.2); padding:0.65rem 0.85rem; border-radius:var(--radius-sm); font-size:0.85rem; color:var(--color-warning);">
        ${escapeHtml(prob.constraints || 'Standard collegiate hackathon rules apply.')}
      </p>

      <h3>Historical Prototype Context</h3>
      <p style="font-size:0.82rem; color:var(--text-subtle);">Curated notes summarizing common pitfalls from earlier student concepts:</p>
      ${protosHtml}

      <h3>Curated Scoping Note</h3>
      <p style="background:var(--color-success-soft); border-left:3px solid var(--color-success); padding:0.65rem 0.85rem; font-size:0.85rem; color:var(--text-main);">
        ${escapeHtml(prob.hints || 'Scope around one complete working demonstration.')}
      </p>

      <h3>Source References &amp; Attribution</h3>
      <ul style="font-size:0.85rem;">
        ${sourcesHtml || '<li>No external source URL recorded.</li>'}
      </ul>
      <p style="font-size:0.76rem; color:var(--text-subtle); margin-top:0.75rem;">
        BuildersFrame separates attributed source references, curated feasibility estimates (${prob.builders_rating}/10), and template-guided solution ideas.
      </p>
    `;
  }

  const stackSelect = document.getElementById('modalStackStageSelect');
  const currentStage = getProblemStackStage(prob.id);
  if (stackSelect) {
    stackSelect.value = currentStage || 'exploring';
  }

  const stackBtn = document.getElementById('modalAddToStackBtn');
  if (stackBtn) {
    stackBtn.textContent = currentStage ? '✓ Update Stack' : '+ Save to Stack';
    stackBtn.onclick = () => {
      const selectedStage = stackSelect ? stackSelect.value : 'exploring';
      handleQuickStackChange(prob.id, selectedStage);
      closeModal('dossierModal');
    };
  }

  const commBtn = document.getElementById('modalOpenCommunityBtn');
  if (commBtn) {
    commBtn.onclick = () => {
      closeModal('dossierModal');
      openProblemCommunity(prob.id);
    };
  }

  const starterBtn = document.getElementById('modalStarterPlanBtn');
  if (starterBtn) {
    starterBtn.onclick = () => {
      closeModal('dossierModal');
      openAgentResearch(prob.id);
    };
  }

  openModal('dossierModal');
}

// ----------------------------------------------------
// Project Brief & 6-Slide Pitch Deck Generator & Export
// ----------------------------------------------------
let lastGeneratedBriefMd = '';
let lastGeneratedBriefFilename = 'BuildersFrame_Brief.md';

async function generateProjectBrief(problemId, format = 'brief') {
  const targetFormat = format === 'pitch_deck' ? 'pitch_deck' : 'brief';
  state.lastBriefProblemId = problemId;
  state.lastBriefFormat = targetFormat;

  const briefBtn = document.getElementById('briefFormatBriefBtn');
  const pitchBtn = document.getElementById('briefFormatPitchBtn');
  const dlBtn = document.getElementById('downloadBriefBtn');
  if (briefBtn) briefBtn.classList.toggle('active', targetFormat === 'brief');
  if (pitchBtn) pitchBtn.classList.toggle('active', targetFormat === 'pitch_deck');
  if (dlBtn) dlBtn.textContent = targetFormat === 'pitch_deck' ? 'Download Pitch Deck (.md)' : 'Download Brief (.md)';

  const stackItem = state.stack.find(s => s.problem_id === problemId) || null;
  const linkedHack = stackItem?.target_hackathon_id
    ? state.hackathons.find(h => h.id === stackItem.target_hackathon_id)
    : null;
  const teamLabel = state.currentUser?.full_name
    ? `${state.currentUser.full_name}'s Team`
    : 'Student Builders Team';

  try {
    const res = await fetch('/api/project-brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        problem_id: problemId,
        format: targetFormat,
        team_name: teamLabel,
        notes: stackItem?.notes || '',
        target_hackathon_name: linkedHack?.name || '',
        members: ['Team Lead', 'ML / Systems', 'Frontend / UI', 'Domain Research'],
        assumptions: [
          'Target users can complete the primary flow with minimal onboarding.',
          'Core prototype inference or logic works reliably under low-connectivity conditions.',
          'Any hardware components stay within team budget constraints.'
        ]
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      lastGeneratedBriefMd = data.markdown;
      lastGeneratedBriefFilename = data.filename;

      const area = document.getElementById('briefContentArea');
      if (area) {
        area.innerHTML = `<pre style="white-space: pre-wrap; font-size:0.82rem;">${escapeHtml(data.markdown)}</pre>`;
      }
      openModal('briefModal');
    }
  } catch (err) {
    showToast('Failed to generate project brief', 'error');
  }
}

function switchBriefExportFormat(format) {
  const probId = state.lastBriefProblemId || state.activeProblemId;
  if (!probId) return;
  generateProjectBrief(probId, format);
}

function copyProjectBrief() {
  if (!lastGeneratedBriefMd) return;
  const label = state.lastBriefFormat === 'pitch_deck' ? 'Pitch Deck Markdown copied' : 'Project Brief Markdown copied';
  copyTextToClipboard(lastGeneratedBriefMd, label);
}

function downloadProjectBrief() {
  const blob = new Blob([lastGeneratedBriefMd], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = lastGeneratedBriefFilename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(state.lastBriefFormat === 'pitch_deck' ? 'Downloaded 6-Slide Pitch Deck Markdown' : 'Downloaded Project Brief Markdown');
}

// ----------------------------------------------------
// Catalog Sync & Feed Importer
// ----------------------------------------------------
function openFetchModal() {
  loadFetchAuditLogs();
  openModal('fetchModal');
}

async function loadFetchAuditLogs() {
  const container = document.getElementById('fetchAuditLogs');
  if (!container) return;
  try {
    const res = await fetch('/api/fetch-logs');
    const data = await res.json();
    if (data.status === 'success' && data.logs.length > 0) {
      container.innerHTML = data.logs.map(l => `
        <div style="margin-bottom:0.4rem; padding-bottom:0.4rem; border-bottom:1px solid var(--border-subtle);">
          <strong>${escapeHtml(l.timestamp)}</strong> — ${escapeHtml(l.source_name)}: ${escapeHtml(l.message)}
        </div>
      `).join('');
    } else {
      container.innerHTML = 'No recent sync logs recorded.';
    }
  } catch (err) {
    container.innerHTML = 'Error loading sync logs.';
  }
}

async function triggerLiveFetch() {
  const btn = document.getElementById('triggerFetchBtn');
  const statusBox = document.getElementById('fetchStatusBox');
  const sourceSelect = document.getElementById('fetchSourceSelect');
  const customUrlInput = document.getElementById('customFetchUrl');

  if (btn) btn.disabled = true;
  if (statusBox) {
    statusBox.style.display = 'block';
    statusBox.style.background = 'var(--bg-surface-subtle)';
    statusBox.style.color = 'var(--text-main)';
    statusBox.textContent = 'Checking catalog and filtering duplicates...';
  }

  try {
    const res = await fetch('/api/problems/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_name: sourceSelect?.value || 'Curated Sample Catalog',
        custom_url: customUrlInput?.value || null
      })
    });
    const data = await res.json();

    if (data.status === 'success') {
      if (statusBox) {
        statusBox.style.background = data.notice ? 'var(--color-warning-soft)' : 'var(--color-success-soft)';
        statusBox.style.color = data.notice ? 'var(--color-warning)' : 'var(--color-success)';
        const noticePrefix = data.notice ? `${data.notice} ` : '';
        statusBox.textContent = `${noticePrefix}Checked ${data.fetched_count} entries; added ${data.new_count} new challenges.`;
      }
      showToast(`Catalog sync finished (${data.new_count} added)`);
      await fetchProblems();
      loadFetchAuditLogs();
    }
  } catch (err) {
    if (statusBox) {
      statusBox.style.background = 'var(--color-danger-soft)';
      statusBox.style.color = 'var(--color-danger)';
      statusBox.textContent = 'Catalog sync request failed.';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openReportHackathonModal(hackId) {
  const idInput = document.getElementById('reportHackId');
  if (idInput) idInput.value = hackId;
  openModal('reportHackathonModal');
}

async function submitHackathonReport() {
  const hackId = document.getElementById('reportHackId')?.value;
  const issueType = document.getElementById('reportIssueType')?.value;
  const notes = document.getElementById('reportNotes')?.value;

  try {
    const res = await fetch('/api/hackathons/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hackathon_id: hackId,
        issue_type: issueType,
        notes: notes
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      showToast('Report submitted for review');
      closeModal('reportHackathonModal');
      await fetchHackathons();
    }
  } catch (err) {
    showToast('Failed to submit report', 'error');
  }
}

async function submitHackathonSuggestion() {
  const name = document.getElementById('newHackName')?.value;
  const organizer = document.getElementById('newHackOrganizer')?.value;
  const location = document.getElementById('newHackLocation')?.value;
  const region = document.getElementById('newHackRegion')?.value;
  const format = document.getElementById('newHackFormat')?.value;
  const deadline = document.getElementById('newHackDeadline')?.value;
  const officialUrl = document.getElementById('newHackOfficialUrl')?.value;
  const fallbackUrl = document.getElementById('newHackFallbackUrl')?.value;
  const prize = document.getElementById('newHackPrize')?.value;
  const eligibility = document.getElementById('newHackEligibility')?.value;
  const desc = document.getElementById('newHackDesc')?.value;

  try {
    const res = await fetch('/api/hackathons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name, organizer, location, region, format,
        dates: 'See organizer portal',
        registration_deadline: deadline,
        official_url: officialUrl,
        fallback_url: fallbackUrl,
        prize_pool: prize,
        eligibility: eligibility,
        description: desc
      })
    });
    const data = await res.json();
    if (data.status === 'success') {
      showToast('Listing submitted as Community Submitted (Unverified)');
      closeModal('addHackathonModal');
      document.getElementById('addHackathonForm')?.reset();
      await fetchHackathons();
      renderHackathons();
    } else {
      showToast(data.message || 'Validation error', 'error');
    }
  } catch (err) {
    showToast('Failed to submit hackathon', 'error');
  }
}

// ----------------------------------------------------
// UI Helpers, Modals & Keyboard Shortcuts
// ----------------------------------------------------
let lastFocusedBeforeModal = null;

function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (!el) return;
  lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.classList.add('active');
  if (lenisInstance && typeof lenisInstance.stop === 'function') {
    lenisInstance.stop();
  }
  const firstFocusable = el.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]');
  if (firstFocusable) {
    requestAnimationFrame(() => firstFocusable.focus());
  }
}

function closeModal(modalId, { skipHashRestore = false } = {}) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove('active');
  if (modalId === 'dossierModal' && !skipHashRestore && window.location.hash.startsWith('#problem/')) {
    replaceHashRoute(state.activeView || 'home');
  }
  if (!document.querySelector('.modal-overlay.active') && lenisInstance && typeof lenisInstance.start === 'function') {
    lenisInstance.start();
  }
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
    lastFocusedBeforeModal = null;
  }
}

function populateDropdowns() {
  const probSelect = document.getElementById('postProblemSelect');
  if (probSelect) {
    probSelect.innerHTML = state.problems.map(p => `
      <option value="${p.id}">${escapeHtml(p.code)} - ${escapeHtml(p.title.slice(0, 50))}...</option>
    `).join('');
  }

  const hackSelect = document.getElementById('postHackathonSelect');
  if (hackSelect) {
    hackSelect.innerHTML = state.hackathons.map(h => `
      <option value="${h.id}">${escapeHtml(h.name)} (${escapeHtml(h.region)})</option>
    `).join('');
  }
}

function showToast(msg, type = 'normal') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${type === 'error' ? '!' : '✓'}</span> <span>${escapeHtml(msg)}</span>`;
  container.appendChild(t);

  setTimeout(() => {
    t.style.opacity = '0';
    setTimeout(() => t.remove(), 250);
  }, 3200);
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      const cmdModal = document.getElementById('bfCommandPaletteModal');
      if (cmdModal && cmdModal.classList.contains('active')) {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
      return;
    }
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      if (state.activeView === 'home') {
        document.getElementById('homeSearchInput')?.focus();
      } else {
        const input = document.getElementById('problemSearchInput');
        if (input) {
          switchView('discovery');
          input.focus();
        }
      }
    }
    if (
      (e.key === 'f' || e.key === 'F') &&
      !e.metaKey && !e.ctrlKey && !e.altKey &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) &&
      state.activeView === 'home' &&
      !document.querySelector('.modal-overlay.active')
    ) {
      e.preventDefault();
      toggleFlashlightMode();
    }
    if (e.key === 'Escape') {
      const introOverlay = document.getElementById('bfIntroOverlay');
      if (introOverlay && introOverlay.classList.contains('active')) {
        skipOpening3DIntro();
      }
      const cmdModal = document.getElementById('bfCommandPaletteModal');
      if (cmdModal && cmdModal.classList.contains('active')) {
        closeCommandPalette();
        return;
      }
      if (typeof closeMorphingDialog === 'function') closeMorphingDialog();
      if (typeof closeDynamicToolbar === 'function') closeDynamicToolbar();
      if (document.body.classList.contains('flashlight-mode')) {
        toggleFlashlightMode(false);
      }
      document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
      setHeroSuggestionsOpen(false);
      closeAgentDrawer();
      closeMobileMenu();
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.home-center-search-box')) {
      setHeroSuggestionsOpen(false);
    }
  });
}

function openAddProblemModal() {
  openModal('addProblemModal');
}

function openDevReviewModal() {
  window.location.href = '/review';
}

async function submitProblemSuggestion() {
  const btn = document.getElementById('submitProblemBtn');
  if (btn) btn.disabled = true;

  const code = document.getElementById('newProbCode')?.value.trim();
  const title = document.getElementById('newProbTitle')?.value.trim();
  const org = document.getElementById('newProbOrg')?.value.trim();
  const domain = document.getElementById('newProbDomain')?.value;
  const category = document.getElementById('newProbCategory')?.value;
  const difficulty = document.getElementById('newProbDifficulty')?.value;
  const summary = document.getElementById('newProbSummary')?.value.trim();
  const skillsRaw = document.getElementById('newProbSkills')?.value || '';
  const sourceUrl = document.getElementById('newProbSourceUrl')?.value.trim();

  const requiredSkills = skillsRaw.split(',').map(s => s.trim()).filter(Boolean);

  try {
    const res = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: code || undefined,
        title,
        organization: org || 'Student / Community Submission',
        domain,
        track_type: category,
        difficulty,
        description: summary,
        required_skills: requiredSkills.length ? requiredSkills : ['Python', 'Web App'],
        source_url: sourceUrl || undefined
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);

    if (data.status === 'success') {
      showToast(`Problem ${data.code} submitted as pending review`);
      closeModal('addProblemModal');
      document.getElementById('addProblemForm')?.reset();
      await fetchProblems();
      updateHomeStatsFromBackend();
    }
  } catch (err) {
    showToast(err.message || 'Failed to save problem statement', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ====================================================
// THREE.JS 3D HERO SCENE, INTERACTIVE TRACK CUBE,
// GSAP SCROLLTRIGGER, LENIS SMOOTH SCROLL, MAGNET LINES,
// BORDER GLOW / SHAPE BLUR & STUDENT VISIBILITY SPOTLIGHT
// ====================================================

function isDarkThemeActive() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

// 1. Native Compositor Scrolling (zero wheel-hijacking lag; refreshes GSAP ScrollTrigger cleanly)
function initLenisSmoothScroll() {
  // Intentionally relies on native 120fps browser compositor scrolling for zero trackpad/wheel stutter.
}

function syncSmoothScrollAfterIntro() {
  if (!document.body.classList.contains('intro-active')) {
    if (window.ScrollTrigger && typeof window.ScrollTrigger.refresh === 'function') {
      window.ScrollTrigger.refresh();
    }
  }
}

// 2. Lightweight One-Shot GSAP ScrollTrigger Reveals (Motion Primitives handle InView/AnimatedGroup cleanly)
function initGsapScrollAnimations() {
  if (typeof window.gsap === 'undefined' || prefersReducedMotion.matches) return;
  const gsap = window.gsap;
  if (!window.ScrollTrigger) return;
  gsap.registerPlugin(window.ScrollTrigger);

  try {
    const flowItems = document.querySelectorAll('#flowingDomainMenu .flowing-menu-item');
    if (flowItems.length) {
      gsap.from(flowItems, {
        y: 10,
        opacity: 0,
        duration: 0.36,
        stagger: 0.035,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#flowingDomainMenu',
          start: 'top 90%',
          once: true
        }
      });
    }
  } catch (err) {
    console.warn('GSAP animation setup skipped:', err);
  }
}

// 3. Pointer-Tracked Border Glow & Shape Blur Aura (rAF-coalesced to avoid 120Hz reflows)
function initGlowAndShapeBlur() {
  if (!supportsHoverPointer.matches || prefersReducedMotion.matches) return;

  const heroStage = document.getElementById('homeHeroStage');
  const shapeAura = document.getElementById('shapeBlurAura');
  let rafPending = false;
  let lastTarget = null;
  let lastX = 0;
  let lastY = 0;

  document.addEventListener('pointermove', (e) => {
    if (prefersReducedMotion.matches) return;
    lastTarget = e.target;
    lastX = e.clientX;
    lastY = e.clientY;
    if (rafPending) return;
    rafPending = true;

    requestAnimationFrame(() => {
      rafPending = false;
      const glowCard = lastTarget && typeof lastTarget.closest === 'function'
        ? lastTarget.closest('.glow-border-card')
        : null;
      if (glowCard) {
        const rect = glowCard.getBoundingClientRect();
        if (rect.width && rect.height) {
          glowCard.style.setProperty('--gx', `${(lastX - rect.left).toFixed(1)}px`);
          glowCard.style.setProperty('--gy', `${(lastY - rect.top).toFixed(1)}px`);
        }
      }

      if (heroStage && shapeAura && state.activeView === 'home') {
        const hRect = heroStage.getBoundingClientRect();
        if (lastY >= hRect.top && lastY <= hRect.bottom && hRect.width && hRect.height) {
          const sx = Math.max(12, Math.min(88, ((lastX - hRect.left) / hRect.width) * 100));
          const sy = Math.max(14, Math.min(86, ((lastY - hRect.top) / hRect.height) * 100));
          shapeAura.style.setProperty('--sx', `${sx.toFixed(1)}%`);
          shapeAura.style.setProperty('--sy', `${sy.toFixed(1)}%`);
        }
      }
    });
  }, { passive: true });
}

// 4. Choreographed Three.js Hero 3D Orbital Stage (3-Axis Gimbal, Articulated Solar Satellite, Orbital Data Arcs & Scroll Camera Dolly)
function initHeroThreeScene(canvas, stage) {
  const THREE = window.THREE;
  if (!THREE) return null;

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    return null;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.35, 7.6);

  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const primaryLineMat = new THREE.LineBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.56 });
  const accentLineMat = new THREE.LineBasicMaterial({ color: 0xf4d3a1, transparent: true, opacity: 0.44 });
  const glassFillMat = new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.08, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xf0a1ac, wireframe: true, transparent: true, opacity: 0.72 });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.11, side: THREE.DoubleSide });

  // Articulated Satellite Assembly (Secondary motion: sun-tracking wings, breathing core, scan cone)
  const satBodyGroup = new THREE.Group();
  rootGroup.add(satBodyGroup);

  const busGeo = new THREE.CylinderGeometry(0.66, 0.66, 1.04, 6);
  satBodyGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(busGeo), primaryLineMat));
  satBodyGroup.add(new THREE.Mesh(busGeo, glassFillMat));

  // Inner counter-rotating polyhedral telemetry core
  const coreCrystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), coreMat);
  satBodyGroup.add(coreCrystal);

  // Parabolic Telemetry Dish + Volumetric Scan Cone
  const dishGeo = new THREE.ConeGeometry(0.54, 0.34, 16, 1, true);
  const dishWire = new THREE.LineSegments(new THREE.EdgesGeometry(dishGeo), accentLineMat);
  dishWire.position.y = -0.76;
  satBodyGroup.add(dishWire);

  const scanCone = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.5, 20, 1, true), beamMat);
  scanCone.position.y = -1.62;
  satBodyGroup.add(scanCone);

  // Articulated Left & Right Solar Wing Rigs
  const wingGeo = new THREE.BoxGeometry(1.72, 0.04, 0.72);
  const panelCellGeo = new THREE.PlaneGeometry(1.64, 0.64, 6, 2);
  const panelWireMat = new THREE.MeshBasicMaterial({ color: 0xf0a1ac, wireframe: true, transparent: true, opacity: 0.3 });

  const leftWingRig = new THREE.Group();
  leftWingRig.position.set(-0.74, 0, 0);
  const leftWing = new THREE.LineSegments(new THREE.EdgesGeometry(wingGeo), primaryLineMat);
  leftWing.position.set(-0.9, 0, 0);
  const leftCells = new THREE.Mesh(panelCellGeo, panelWireMat);
  leftCells.rotation.x = Math.PI * 0.5;
  leftCells.position.set(-0.9, 0.03, 0);
  leftWingRig.add(leftWing, leftCells);

  const rightWingRig = new THREE.Group();
  rightWingRig.position.set(0.74, 0, 0);
  const rightWing = new THREE.LineSegments(new THREE.EdgesGeometry(wingGeo), primaryLineMat);
  rightWing.position.set(0.9, 0, 0);
  const rightCells = new THREE.Mesh(panelCellGeo, panelWireMat);
  rightCells.rotation.x = Math.PI * 0.5;
  rightCells.position.set(0.9, 0.03, 0);
  rightWingRig.add(rightWing, rightCells);

  satBodyGroup.add(leftWingRig, rightWingRig);
  satBodyGroup.rotation.z = 0.24;
  satBodyGroup.rotation.x = 0.28;

  // 3-Axis Counter-Rotating Gyroscopic Gimbal Rings
  const ringMatA = new THREE.MeshBasicMaterial({ color: 0xf0a1ac, transparent: true, opacity: 0.36 });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.011, 10, 80), ringMatA);
  ringA.rotation.x = Math.PI * 0.42;
  rootGroup.add(ringA);

  const ringMatB = new THREE.MeshBasicMaterial({ color: 0xf4d3a1, transparent: true, opacity: 0.26 });
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.008, 10, 88), ringMatB);
  ringB.rotation.x = Math.PI * 0.62;
  ringB.rotation.y = Math.PI * 0.18;
  rootGroup.add(ringB);

  const ringMatC = new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.24 });
  const ringC = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.009, 8, 64), ringMatC);
  ringC.rotation.y = Math.PI * 0.38;
  rootGroup.add(ringC);

  // Orbiting Polyhedral Sensor Relay Nodes + Travelling 3D Data-Packet Capsules
  const relayGroup = new THREE.Group();
  const nodeGeo = new THREE.OctahedronGeometry(0.14, 0);
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xe46b7c, wireframe: true, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const node = new THREE.Mesh(nodeGeo, nodeMat);
    node.position.set(Math.cos(a) * 2.55, Math.sin(a * 2) * 0.65, Math.sin(a) * 2.15);
    relayGroup.add(node);
  }
  rootGroup.add(relayGroup);

  const packetMat = new THREE.MeshBasicMaterial({ color: 0xfaf3f4, transparent: true, opacity: 0.85 });
  const packetNodes = [];
  for (let i = 0; i < 4; i++) {
    const pkt = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), packetMat);
    rootGroup.add(pkt);
    packetNodes.push({ mesh: pkt, radius: 1.95 + (i % 2) * 0.68, speed: 0.72 + i * 0.18, phase: i * 1.57, tilt: 0.48 + i * 0.22 });
  }

  // Cascading Light-Fall Dust Particles
  const particleCount = 64;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 14;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 6;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xf0a1ac, size: 0.055, transparent: true, opacity: 0.55 });
  scene.add(new THREE.Points(pGeo, pMat));

  // Expanding Telemetry Pulse Ring
  const pulseRingMat = new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.25 });
  const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.012, 8, 64), pulseRingMat);
  pulseRing.rotation.x = Math.PI * 0.5;
  rootGroup.add(pulseRing);

  function applySceneTheme(isDark) {
    if (isDark) {
      primaryLineMat.color.setHex(0x4c9db0); primaryLineMat.opacity = 0.66;
      accentLineMat.color.setHex(0xffebaf); accentLineMat.opacity = 0.5;
      glassFillMat.color.setHex(0x4c9db0); glassFillMat.opacity = 0.1;
      coreMat.color.setHex(0xffebaf); coreMat.opacity = 0.78;
      beamMat.color.setHex(0x4c9db0);
      panelWireMat.color.setHex(0x8cc5d2); panelWireMat.opacity = 0.38;
      ringMatA.color.setHex(0x4c9db0); ringMatA.opacity = 0.42;
      ringMatB.color.setHex(0xffebaf); ringMatB.opacity = 0.32;
      ringMatC.color.setHex(0x266979); ringMatC.opacity = 0.34;
      nodeMat.color.setHex(0xffebaf);
      packetMat.color.setHex(0xffebaf);
      pMat.color.setHex(0x8cc5d2); pMat.opacity = 0.54;
      pulseRingMat.color.setHex(0x4c9db0);
    } else {
      primaryLineMat.color.setHex(0x266979); primaryLineMat.opacity = 0.34;
      accentLineMat.color.setHex(0x4c9db0); accentLineMat.opacity = 0.38;
      glassFillMat.color.setHex(0x4c9db0); glassFillMat.opacity = 0.08;
      coreMat.color.setHex(0x266979); coreMat.opacity = 0.46;
      beamMat.color.setHex(0x4c9db0);
      panelWireMat.color.setHex(0x266979); panelWireMat.opacity = 0.26;
      ringMatA.color.setHex(0x4c9db0); ringMatA.opacity = 0.3;
      ringMatB.color.setHex(0xd4b96a); ringMatB.opacity = 0.38;
      ringMatC.color.setHex(0x266979); ringMatC.opacity = 0.22;
      nodeMat.color.setHex(0x266979);
      packetMat.color.setHex(0x266979);
      pMat.color.setHex(0x4c9db0); pMat.opacity = 0.38;
      pulseRingMat.color.setHex(0x4c9db0);
    }
  }
  applySceneTheme(isDarkThemeActive());

  let rafId = null;
  let isOffscreen = false;
  let isHomeActive = state.activeView === 'home';
  let contextLost = false;
  let targetRotX = 0.16;
  let targetRotY = 0;
  let lastHeroFrame = 0;
  const heroStart = performance.now();

  function safeRender() {
    if (contextLost || document.hidden) return;
    try {
      renderer.render(scene, camera);
    } catch (e) {}
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    resize();
    syncLoop();
  }, false);

  function resize() {
    if (contextLost) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    rootGroup.position.x = rect.width > 960 ? 2.15 : 0;
    rootGroup.position.y = rect.width > 960 ? 0.18 : 0.25;
    safeRender();
  }

  if (supportsHoverPointer.matches) {
    stage.addEventListener('pointermove', (e) => {
      if (prefersReducedMotion.matches) return;
      const rect = stage.getBoundingClientRect();
      targetRotY = ((e.clientX - rect.left) / rect.width - 0.5) * 0.68;
      targetRotX = 0.16 + ((e.clientY - rect.top) / rect.height - 0.5) * -0.42;
    }, { passive: true });
  }

  function shouldRun() {
    return !contextLost && !prefersReducedMotion.matches && !document.hidden && !isOffscreen && isHomeActive;
  }

  function animate(now) {
    rafId = null;
    if (!shouldRun()) return;
    if (now - lastHeroFrame < 32) {
      rafId = requestAnimationFrame(animate);
      return;
    }
    lastHeroFrame = now;
    const elapsed = (now - heroStart) * 0.001;

    // Choreographed multi-axis satellite + gimbal animation
    satBodyGroup.rotation.y += 0.009;
    satBodyGroup.position.y = Math.sin(elapsed * 1.45) * 0.11;
    const wingPitch = Math.sin(elapsed * 0.95) * 0.18;
    leftWingRig.rotation.x = wingPitch;
    rightWingRig.rotation.x = -wingPitch;

    coreCrystal.rotation.y -= 0.028;
    coreCrystal.rotation.x += 0.014;
    const coreBreath = 0.92 + Math.sin(elapsed * 2.4) * 0.12;
    coreCrystal.scale.set(coreBreath, coreBreath, coreBreath);
    beamMat.opacity = (isDarkThemeActive() ? 0.09 : 0.06) + Math.sin(elapsed * 2.1) * 0.035;

    ringA.rotation.z += 0.008;
    ringB.rotation.z -= 0.006;
    ringC.rotation.x = Math.sin(elapsed * 0.55) * 0.75;
    ringC.rotation.z += 0.011;

    relayGroup.rotation.y -= 0.01;
    relayGroup.children.forEach((n, i) => {
      n.rotation.y += 0.025;
      n.rotation.x += 0.012;
      n.position.y = Math.sin(elapsed * 1.4 + i) * 0.62;
    });

    // Travelling 3D orbital telemetry packets
    packetNodes.forEach((pk) => {
      const ang = elapsed * pk.speed + pk.phase;
      pk.mesh.position.set(
        Math.cos(ang) * pk.radius,
        Math.sin(ang) * pk.radius * Math.sin(pk.tilt),
        Math.sin(ang) * pk.radius * Math.cos(pk.tilt)
      );
    });

    const pulseFrac = (elapsed * 0.42) % 1;
    const pScale = 0.72 + pulseFrac * 1.18;
    pulseRing.scale.set(pScale, pScale, 1);
    pulseRingMat.opacity = Math.max(0.02, (1 - pulseFrac) * (isDarkThemeActive() ? 0.34 : 0.22));

    // Smooth scroll-coupled camera dolly & horizon bank (no reflows)
    const scrollFrac = Math.min(1, Math.max(0, (window.scrollY || 0) / Math.max(window.innerHeight || 720, 560)));
    const desiredCamZ = 7.6 - scrollFrac * 0.85;
    const desiredCamY = 0.35 + scrollFrac * 0.45;
    camera.position.z += (desiredCamZ - camera.position.z) * 0.08;
    camera.position.y += (desiredCamY - camera.position.y) * 0.08;
    camera.lookAt(rootGroup.position.x * 0.18, 0, 0);

    rootGroup.rotation.y += (targetRotY - rootGroup.rotation.y) * 0.08;
    rootGroup.rotation.x += (targetRotX - rootGroup.rotation.x) * 0.08;

    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3 + 1] -= 0.016;
      if (arr[i * 3 + 1] < -4.2) arr[i * 3 + 1] = 4.2;
    }
    pGeo.attributes.position.needsUpdate = true;

    safeRender();
    rafId = requestAnimationFrame(animate);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!rafId) rafId = requestAnimationFrame(animate);
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (!isOffscreen && isHomeActive) safeRender();
    }
  }

  resize();
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  }, { passive: true });

  document.addEventListener('visibilitychange', syncLoop);
  prefersReducedMotion.addEventListener('change', syncLoop);

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      isOffscreen = !entries[0]?.isIntersecting;
      syncLoop();
    }, { threshold: 0.04 });
    obs.observe(stage);
  }

  syncLoop();
  return {
    setActiveView(active) {
      isHomeActive = active;
      syncLoop();
    },
    resize,
    setTheme(isDark) {
      applySceneTheme(isDark);
      safeRender();
    }
  };
}

// 4b. Landing Page Live 3D Prototype Turntable (4 Animated Sculptures with Spring Morph + Drag)
const HOME_TURNTABLE_ITEMS = [
  { key: 'agri_drone', tag: '01 • SIH1601 Crop Drone' },
  { key: 'solar_microgrid', tag: '02 • SIH1804 Solar & Wind Grid' },
  { key: 'eeg_bci', tag: '03 • SH2501 EEG Neural Headset' },
  { key: 'earth_satellite', tag: '04 • BAH2611 ISRO Satellite' }
];
let activeHomeTurntableIdx = 0;

function selectHome3DTurntable(idx, fromAuto = false) {
  const safeIdx = ((Number(idx) || 0) % HOME_TURNTABLE_ITEMS.length + HOME_TURNTABLE_ITEMS.length) % HOME_TURNTABLE_ITEMS.length;
  activeHomeTurntableIdx = safeIdx;
  const item = HOME_TURNTABLE_ITEMS[safeIdx];
  const tagEl = document.getElementById('home3dTurntableTag');
  if (tagEl && item) tagEl.textContent = item.tag;
  document.querySelectorAll('#home3dTurntableStage .home-3d-dot-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.turntableIdx) === safeIdx);
  });
  if (homeTurntableController && typeof homeTurntableController.setIndex === 'function') {
    homeTurntableController.setIndex(safeIdx, !fromAuto);
  }
}

function openActiveTurntableInLab() {
  const item = HOME_TURNTABLE_ITEMS[activeHomeTurntableIdx] || HOME_TURNTABLE_ITEMS[0];
  openLab3DModel(item.key);
}

function initHome3DTurntable() {
  const canvas = document.getElementById('home3dTurntableCanvas');
  const stage = document.getElementById('home3dTurntableStage');
  if (!canvas || !stage || typeof window.THREE === 'undefined') return null;

  const THREE = window.THREE;
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (err) {
    return null;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 45);
  camera.position.set(0, 1.15, 4.9);
  camera.lookAt(0, -0.08, 0);

  const root = new THREE.Group();
  scene.add(root);

  // Subtle circular turntable pedestal ring (Moonstone + Vanilla)
  const pedestalRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.015, 8, 56),
    new THREE.MeshBasicMaterial({ color: 0x4c9db0, transparent: true, opacity: 0.52 })
  );
  pedestalRing.rotation.x = Math.PI * 0.5;
  pedestalRing.position.y = -1.08;
  root.add(pedestalRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.01, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffebaf, transparent: true, opacity: 0.4 })
  );
  innerRing.rotation.x = Math.PI * 0.5;
  innerRing.position.y = -1.08;
  root.add(innerRing);

  let activeGroup = null;
  let activeUpdate = null;
  let morphScale = 1;
  let velY = 0.012;
  let isDragging = false;
  let prevX = 0;
  let userPausedAuto = false;

  function disposeObj(grp) {
    if (!grp) return;
    grp.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }

  function buildMiniDrone() {
    const g = new THREE.Group();
    const wireCrimson = new THREE.MeshBasicMaterial({ color: 0xe46b7c, wireframe: true, transparent: true, opacity: 0.9 });
    const wireGold = new THREE.MeshBasicMaterial({ color: 0xf4d3a1, wireframe: true, transparent: true, opacity: 0.85 });
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.2, 6), new THREE.MeshBasicMaterial({ color: 0x2b1119, transparent: true, opacity: 0.88 }));
    g.add(hull, new THREE.LineSegments(new THREE.EdgesGeometry(hull.geometry), new THREE.LineBasicMaterial({ color: 0xfaf3f4 })));
    const rotors = [];
    [0.785, 2.356, 3.927, 5.498].forEach((a) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.07), wireCrimson);
      arm.position.set(Math.cos(a) * 0.66, 0.04, Math.sin(a) * 0.66);
      arm.rotation.y = -a;
      g.add(arm);
      const rg = new THREE.Group();
      rg.position.set(Math.cos(a) * 1.12, 0.14, Math.sin(a) * 1.12);
      rg.add(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.015, 0.06), new THREE.MeshBasicMaterial({ color: 0xfaf3f4 })));
      rg.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.64), new THREE.MeshBasicMaterial({ color: 0xe46b7c })));
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.014, 8, 24), wireGold);
      guard.rotation.x = Math.PI * 0.5;
      rg.add(guard);
      g.add(rg);
      rotors.push(rg);
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.15, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.16, side: THREE.DoubleSide }));
    cone.position.y = -0.72;
    g.add(cone);
    g.position.y = 0.25;
    return {
      group: g,
      update: (t) => {
        g.position.y = 0.25 + Math.sin(t * 2.4) * 0.08;
        rotors.forEach((r, i) => { r.rotation.y += i % 2 === 0 ? 0.36 : -0.36; });
        cone.rotation.y += 0.02;
      }
    };
  }

  function buildMiniMicrogrid() {
    const g = new THREE.Group();
    const gold = new THREE.MeshBasicMaterial({ color: 0xf4d3a1, wireframe: true, transparent: true, opacity: 0.88 });
    const crimson = new THREE.MeshBasicMaterial({ color: 0xe46b7c, wireframe: true, transparent: true, opacity: 0.88 });
    const mast = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.05, 0.11, 1.8, 8)), new THREE.LineBasicMaterial({ color: 0xfaf3f4 }));
    mast.position.set(-0.75, -0.15, 0);
    g.add(mast);
    const hub = new THREE.Group();
    hub.position.set(-0.75, 0.78, 0.16);
    for (let i = 0; i < 3; i++) {
      const h = new THREE.Group();
      h.rotation.z = (i * Math.PI * 2) / 3;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.82, 0.02), new THREE.MeshBasicMaterial({ color: 0xfaf3f4 }));
      b.position.y = 0.42;
      h.add(b);
      hub.add(h);
    }
    g.add(hub);
    [0.35, 1.05].forEach((sx) => {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.82, 4, 4), crimson);
      panel.position.set(sx, -0.5, 0.1);
      panel.rotation.x = -Math.PI * 0.32;
      g.add(panel);
    });
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf4d3a1 }));
    g.add(pulse);
    return {
      group: g,
      update: (t) => {
        hub.rotation.z -= 0.07;
        const f = (t * 0.55) % 1;
        pulse.position.set(-0.75 + f * 1.8, -0.88 + Math.sin(f * Math.PI) * 0.22, 0.1);
      }
    };
  }

  function buildMiniEeg() {
    const g = new THREE.Group();
    const headGeo = new THREE.IcosahedronGeometry(0.76, 2);
    g.add(new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0x261017, transparent: true, opacity: 0.78 })));
    g.add(new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xf0a1ac, wireframe: true, transparent: true, opacity: 0.4 })));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.03, 10, 40, Math.PI * 1.15), new THREE.MeshBasicMaterial({ color: 0xfaf3f4 }));
    band.rotation.z = -Math.PI * 0.075;
    g.add(band);
    const wave = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.015, 8, 44), new THREE.MeshBasicMaterial({ color: 0xe46b7c, transparent: true, opacity: 0.72 }));
    wave.rotation.x = Math.PI * 0.5;
    g.add(wave);
    return {
      group: g,
      update: (t) => {
        const f = (t * 0.6) % 1;
        const s = 0.82 + f * 0.62;
        wave.scale.set(s, s, 1);
        wave.position.y = 0.1 + f * 0.9;
        wave.material.opacity = Math.max(0.05, (1 - f) * 0.75);
      }
    };
  }

  function buildMiniSat() {
    const g = new THREE.Group();
    const earth = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe46b7c, wireframe: true, transparent: true, opacity: 0.62 }));
    g.add(earth);
    const track = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.012, 8, 52), new THREE.MeshBasicMaterial({ color: 0xf4d3a1, transparent: true, opacity: 0.55 }));
    track.rotation.x = Math.PI * 0.42;
    g.add(track);
    const pivot = new THREE.Group();
    pivot.rotation.x = Math.PI * 0.42;
    const sat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0xfaf3f4, wireframe: true }));
    sat.position.set(1.32, 0, 0);
    pivot.add(sat);
    g.add(pivot);
    return {
      group: g,
      update: (t) => {
        earth.rotation.y += 0.01;
        pivot.rotation.z = t * 0.9;
      }
    };
  }

  const miniBuilders = [buildMiniDrone, buildMiniMicrogrid, buildMiniEeg, buildMiniSat];

  function setIndex(idx, manual = false) {
    if (manual) userPausedAuto = true;
    if (activeGroup) {
      root.remove(activeGroup);
      disposeObj(activeGroup);
    }
    const built = (miniBuilders[idx] || buildMiniDrone)();
    activeGroup = built.group;
    activeUpdate = built.update;
    morphScale = 0.22;
    velY = 0.14;
    activeGroup.scale.set(morphScale, morphScale, morphScale);
    root.add(activeGroup);
    renderer.render(scene, camera);
  }

  let rafId = null;
  let isOffscreen = true;
  let isHomeActive = state.activeView === 'home';
  let lastFrame = 0;
  let lastAutoSwitch = performance.now();
  const startMs = performance.now();

  stage.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.home-3d-turntable-dots')) return;
    isDragging = true;
    userPausedAuto = true;
    prevX = e.clientX;
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevX;
    prevX = e.clientX;
    velY = dx * 0.011;
    root.rotation.y += velY;
    renderer.render(scene, camera);
  });
  const stopDrag = () => { isDragging = false; };
  stage.addEventListener('pointerup', stopDrag);
  stage.addEventListener('pointercancel', stopDrag);
  stage.addEventListener('pointerleave', stopDrag);

  let contextLost = false;
  function safeRender() {
    if (contextLost || document.hidden) return;
    try {
      renderer.render(scene, camera);
    } catch (e) {}
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    resize();
    syncLoop();
  }, false);

  function resize() {
    if (contextLost) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    safeRender();
  }

  function shouldRun() {
    return !contextLost && !prefersReducedMotion.matches && !document.hidden && !isOffscreen && isHomeActive;
  }

  function tick(now) {
    rafId = null;
    if (!shouldRun()) return;
    if (!isDragging && now - lastFrame < 32) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    lastFrame = now;
    const t = (now - startMs) * 0.001;

    if (!userPausedAuto && now - lastAutoSwitch > 6500) {
      lastAutoSwitch = now;
      selectHome3DTurntable(activeHomeTurntableIdx + 1, true);
    }

    if (activeGroup && morphScale < 0.999) {
      morphScale += (1 - morphScale) * 0.16;
      activeGroup.scale.set(morphScale, morphScale, morphScale);
    }
    if (!isDragging) {
      velY += (0.011 - velY) * 0.07;
      root.rotation.y += velY;
    }
    pedestalRing.rotation.z += 0.006;
    innerRing.rotation.z -= 0.009;
    if (typeof activeUpdate === 'function') activeUpdate(t);

    safeRender();
    rafId = requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (!isOffscreen && isHomeActive) safeRender();
    }
  }

  setIndex(0, false);
  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', syncLoop);
  prefersReducedMotion.addEventListener('change', syncLoop);

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      isOffscreen = !entries[0]?.isIntersecting;
      syncLoop();
    }, { threshold: 0.08 });
    obs.observe(stage);
  }

  return {
    setIndex,
    resize,
    setActiveView(active) {
      isHomeActive = active;
      if (active) resize();
      syncLoop();
    },
    setTheme() {
      safeRender();
    }
  };
}

// 4c. Pointer-Driven 3D Perspective Card Tilt (Smooth rAF-coalesced depth parallax on Home)
function initLanding3DTiltCards() {
  if (!supportsHoverPointer.matches || prefersReducedMotion.matches) return;
  document.querySelectorAll('.tilt-3d-card').forEach((card) => {
    let rafId = null;
    let nextRx = 0;
    let nextRy = 0;
    card.addEventListener('pointermove', (e) => {
      if (prefersReducedMotion.matches) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      nextRy = nx * 7.5;
      nextRx = -ny * 6.5;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        card.style.transform = `perspective(950px) rotateX(${nextRx.toFixed(2)}deg) rotateY(${nextRy.toFixed(2)}deg) translateY(-3px)`;
      });
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      card.style.transform = '';
    });
  });
}

// 4d. Landing Page Interactive Flashlight Mode (Spring-Damped Studio Torch + Curiosity Clues)
const flashlightState = {
  active: false,
  baseRadius: 300,
  targetRadius: 300,
  currentRadius: 300,
  targetX: window.innerWidth * 0.5,
  targetY: window.innerHeight * 0.42,
  currentX: window.innerWidth * 0.5,
  currentY: window.innerHeight * 0.42,
  rafId: null,
  initialized: false
};

function updateFlashlightOverlayVars() {
  const overlay = document.getElementById('bfFlashlightOverlay');
  if (!overlay) return;
  overlay.style.setProperty('--fx', `${flashlightState.currentX.toFixed(1)}px`);
  overlay.style.setProperty('--fy', `${flashlightState.currentY.toFixed(1)}px`);
  overlay.style.setProperty('--fr', `${flashlightState.currentRadius.toFixed(1)}px`);
  const coordsEl = document.getElementById('bfFlashlightCoords');
  if (coordsEl) {
    const px = String(Math.max(0, Math.round(flashlightState.currentX))).padStart(4, '0');
    const py = String(Math.max(0, Math.round(flashlightState.currentY))).padStart(4, '0');
    coordsEl.textContent = `X: ${px} • Y: ${py}`;
  }
}

function stepFlashlightBeam() {
  flashlightState.rafId = null;
  if (!flashlightState.active) return;

  const ease = prefersReducedMotion.matches ? 1 : 0.2;
  flashlightState.currentX += (flashlightState.targetX - flashlightState.currentX) * ease;
  flashlightState.currentY += (flashlightState.targetY - flashlightState.currentY) * ease;
  flashlightState.currentRadius += (flashlightState.targetRadius - flashlightState.currentRadius) * 0.16;

  updateFlashlightOverlayVars();

  const dx = Math.abs(flashlightState.targetX - flashlightState.currentX);
  const dy = Math.abs(flashlightState.targetY - flashlightState.currentY);
  const dr = Math.abs(flashlightState.targetRadius - flashlightState.currentRadius);
  if (dx > 0.4 || dy > 0.4 || dr > 0.4) {
    flashlightState.rafId = requestAnimationFrame(stepFlashlightBeam);
  }
}

function kickFlashlightLoop() {
  if (!flashlightState.active) return;
  if (!flashlightState.rafId) {
    flashlightState.rafId = requestAnimationFrame(stepFlashlightBeam);
  }
}

function setFlashlightBeamSize(radiusPx) {
  const r = Math.max(180, Math.min(480, Number(radiusPx) || 300));
  flashlightState.baseRadius = r;
  flashlightState.targetRadius = r;
  document.querySelectorAll('#bfFlashlightHud .flashlight-size-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.beamSize) === r);
  });
  kickFlashlightLoop();
}

function toggleFlashlightMode(forceState, { silent = false } = {}) {
  const next = typeof forceState === 'boolean' ? forceState : !flashlightState.active;
  if (next && state.activeView !== 'home') {
    switchView('home');
  }
  flashlightState.active = next;
  document.body.classList.toggle('flashlight-mode', next);

  const toggleBtn = document.getElementById('flashlightToggleBtn');
  const toggleLabel = document.getElementById('flashlightToggleLabel');
  const hud = document.getElementById('bfFlashlightHud');
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', next);
    toggleBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
  }
  if (toggleLabel) {
    toggleLabel.textContent = next ? 'Flashlight On' : 'Flashlight';
  }
  if (hud) {
    if (next) hud.removeAttribute('hidden');
    else hud.setAttribute('hidden', '');
  }

  if (next) {
    flashlightState.targetRadius = flashlightState.baseRadius;
    updateFlashlightOverlayVars();
    kickFlashlightLoop();
    if (!silent) showToast('Flashlight Mode ON — sweep cursor to inspect hidden details (Esc to exit)');
  } else {
    if (flashlightState.rafId) {
      cancelAnimationFrame(flashlightState.rafId);
      flashlightState.rafId = null;
    }
    if (!silent) showToast('Flashlight Mode OFF');
  }
}

function initLandingFlashlightMode() {
  if (flashlightState.initialized) return;
  flashlightState.initialized = true;

  const updatePointer = (x, y, targetEl) => {
    flashlightState.targetX = x;
    flashlightState.targetY = y;
    if (!flashlightState.active) return;
    const isInteractive = Boolean(
      targetEl && typeof targetEl.closest === 'function' &&
      targetEl.closest('button, a, input, select, .visual-cue-card, .builders-frame-widget, #home3dTurntableStage')
    );
    flashlightState.targetRadius = flashlightState.baseRadius + (isInteractive ? 42 : 0);
    kickFlashlightLoop();
  };

  document.addEventListener('pointermove', (e) => {
    updatePointer(e.clientX, e.clientY, e.target);
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!flashlightState.active || !e.touches || !e.touches[0]) return;
    updatePointer(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, { passive: true });

  document.addEventListener('pointerdown', (e) => {
    if (!flashlightState.active) return;
    if (e.target && e.target.closest && e.target.closest('#bfFlashlightHud, #flashlightToggleBtn')) return;
    flashlightState.currentRadius = Math.min(520, flashlightState.baseRadius + 46);
    kickFlashlightLoop();
  }, { passive: true });
}

// ====================================================
// 4e. MOTION PRIMITIVES VANILLA ENGINE (ibelick/motion-primitives)
// AnimatedBackground (hover spring pill), TextLoop (3D rotateX),
// TextEffect (per-word fade), InView, AnimatedGroup,
// Carousel, TransitionPanel & Disclosure
// ====================================================
let mpFeaturedCarouselIndex = 0;

function quickDiscoveryKeyword(keyword) {
  const input = document.getElementById('problemSearchInput');
  if (input) {
    input.value = keyword || '';
    applyFilters();
    input.focus();
  }
}

function initMotionPrimitives() {
  if (window.BuildersMotionPrimitives && typeof window.BuildersMotionPrimitives.refresh === 'function') {
    window.BuildersMotionPrimitives.refresh(document);
  }
  initMpFeaturedCarousel();
}

// 1. AnimatedBackground (enableHover spring pill tracking)
function initMpAnimatedBackgrounds() {
  document.querySelectorAll('[data-mp-animated-bg]').forEach((container) => {
    if (container.querySelector('.mp-animated-bg-pill')) return;
    const pill = document.createElement('span');
    pill.className = 'mp-animated-bg-pill';
    pill.setAttribute('aria-hidden', 'true');
    container.prepend(pill);

    const getItems = () => Array.from(container.children).filter(
      (el) => !el.classList.contains('mp-animated-bg-pill') && !el.classList.contains('nav-indicator-pill')
    );

    const movePillTo = (target) => {
      if (!target || target.offsetParent === null) {
        pill.style.opacity = '0';
        return;
      }
      pill.style.width = `${target.offsetWidth}px`;
      pill.style.height = `${target.offsetHeight}px`;
      pill.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`;
      pill.style.opacity = '1';
    };

    const syncToActive = () => {
      const items = getItems();
      const active = items.find((el) => el.classList.contains('active'));
      if (container.id === 'mainNav') {
        // On mainNav, #navIndicatorPill handles active state; hover pill fades out on leave
        pill.style.opacity = '0';
      } else if (active) {
        movePillTo(active);
      } else {
        pill.style.opacity = '0';
      }
    };

    container.addEventListener('pointerover', (e) => {
      const target = e.target.closest('button, a');
      if (target && target.parentElement === container) {
        movePillTo(target);
      }
    });
    container.addEventListener('focusin', (e) => {
      const target = e.target.closest('button, a');
      if (target && target.parentElement === container) {
        movePillTo(target);
      }
    });
    container.addEventListener('pointerleave', syncToActive);
    container.addEventListener('focusout', () => {
      setTimeout(() => {
        if (!container.contains(document.activeElement)) syncToActive();
      }, 20);
    });
    container.addEventListener('click', () => {
      setTimeout(syncToActive, 20);
    });

    requestAnimationFrame(syncToActive);
    window.addEventListener('resize', syncToActive, { passive: true });
  });
}

// 2. TextLoop (Custom 3D rotateX: 90 -> 0 -> -90 + y: 20 -> 0 -> -20 + blur spring loop)
function initMpTextLoops() {
  document.querySelectorAll('[data-mp-text-loop]').forEach((loopEl) => {
    const items = Array.from(loopEl.querySelectorAll('.mp-text-loop-item'));
    if (items.length < 2) return;
    let idx = 0;

    if (prefersReducedMotion.matches) {
      items.forEach((el, i) => el.classList.toggle('is-active', i === 0));
      return;
    }

    setInterval(() => {
      if (document.hidden || state.activeView !== 'home') return;
      const prev = items[idx];
      idx = (idx + 1) % items.length;
      const next = items[idx];

      prev.classList.remove('is-active');
      prev.classList.add('is-exiting');
      next.classList.remove('is-exiting');
      // Force fresh entry state before activating
      void next.offsetWidth;
      next.classList.add('is-active');

      setTimeout(() => {
        prev.classList.remove('is-exiting');
      }, 480);
    }, 2400);
  });
}

// 3. TextEffect — Fade (per-word staggered fade + upward settle)
function initMpTextFadeEffects() {
  document.querySelectorAll('[data-mp-text-fade]').forEach((el) => {
    if (el.dataset.mpTextSplit === '1') return;
    const raw = (el.textContent || '').trim();
    if (!raw) return;
    el.dataset.mpTextSplit = '1';
    const words = raw.split(/\s+/);
    el.innerHTML = words
      .map((word, idx) => `<span class="mp-text-word" style="--mp-word-delay:${Math.min(idx * 38, 420)}ms">${escapeHtml(word)}</span>`)
      .join(' ');
  });
}

// 4. InView & AnimatedGroup (IntersectionObserver once-reveal + per-child stagger)
function initMpInViewAndGroups() {
  document.querySelectorAll('[data-mp-animated-group]').forEach((group) => {
    Array.from(group.children).forEach((child, idx) => {
      child.style.setProperty('--mp-group-delay', `${Math.min(idx * 60, 360)}ms`);
    });
  });

  const targets = document.querySelectorAll('[data-mp-in-view], [data-mp-animated-group], [data-mp-text-fade]');
  if (!targets.length) return;

  if (prefersReducedMotion.matches || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('mp-visible'));
    return;
  }

  const obs = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('mp-visible');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  targets.forEach((el) => obs.observe(el));
}

// 5. Carousel (Responsive 3/2/1 visible cards + spring slide + dots)
function getCarouselVisibleCount() {
  if (window.innerWidth <= 640) return 1;
  if (window.innerWidth <= 960) return 2;
  return 3;
}

function renderFeaturedCarouselState() {
  const track = document.getElementById('mpFeaturedCarouselTrack');
  const dotsEl = document.getElementById('mpFeaturedCarouselDots');
  if (!track) return;
  const slides = Array.from(track.querySelectorAll('.mp-carousel-slide'));
  if (!slides.length) return;

  const visible = getCarouselVisibleCount();
  const maxIdx = Math.max(0, slides.length - visible);
  mpFeaturedCarouselIndex = Math.max(0, Math.min(maxIdx, mpFeaturedCarouselIndex));

  const firstSlide = slides[0];
  const gapPx = 15.2; // 0.95rem
  const stepPx = firstSlide.getBoundingClientRect().width + gapPx;
  track.style.transform = `translate3d(-${(mpFeaturedCarouselIndex * stepPx).toFixed(1)}px, 0, 0)`;

  if (dotsEl) {
    const totalPositions = maxIdx + 1;
    dotsEl.innerHTML = Array.from({ length: totalPositions }, (_, i) => (
      `<button type="button" class="mp-carousel-dot ${i === mpFeaturedCarouselIndex ? 'active' : ''}" role="tab" aria-selected="${i === mpFeaturedCarouselIndex ? 'true' : 'false'}" aria-label="Show carousel slide ${i + 1}" onclick="goToFeaturedCarousel(${i})"></button>`
    )).join('');
  }
}

function stepFeaturedCarousel(delta) {
  const track = document.getElementById('mpFeaturedCarouselTrack');
  if (!track) return;
  const total = track.querySelectorAll('.mp-carousel-slide').length;
  const maxIdx = Math.max(0, total - getCarouselVisibleCount());
  let next = mpFeaturedCarouselIndex + Number(delta || 0);
  if (next < 0) next = maxIdx;
  if (next > maxIdx) next = 0;
  mpFeaturedCarouselIndex = next;
  renderFeaturedCarouselState();
}

function goToFeaturedCarousel(idx) {
  mpFeaturedCarouselIndex = Number(idx) || 0;
  renderFeaturedCarouselState();
}

function initMpFeaturedCarousel() {
  renderFeaturedCarouselState();
  let t = null;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(renderFeaturedCarouselState, 120);
  }, { passive: true });
}

// 6. TransitionPanel (Sprint Playbook smooth blur + Y-slide crossfade)
function selectPlaybookPanel(idx) {
  const safeIdx = Math.max(0, Math.min(2, Number(idx) || 0));
  document.querySelectorAll('#mpPlaybookTabs .mp-playbook-tab').forEach((btn) => {
    const active = Number(btn.dataset.playbookIdx) === safeIdx;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('#mpPlaybookPanel .mp-transition-pane').forEach((pane) => {
    const active = Number(pane.dataset.playbookPane) === safeIdx;
    if (active) {
      pane.removeAttribute('hidden');
      pane.classList.remove('active');
      void pane.offsetWidth;
      pane.classList.add('active');
    } else {
      pane.classList.remove('active');
      pane.setAttribute('hidden', '');
    }
  });
}

// 7. Disclosure (Smooth accessible accordion toggle)
function toggleDisclosureItem(triggerBtn) {
  const item = triggerBtn?.closest('.mp-disclosure-item');
  if (!item) return;
  const nextOpen = !item.classList.contains('open');
  item.classList.toggle('open', nextOpen);
  triggerBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
}

// 5. Dedicated 3D Prototype Lab — 10 Interactive Problem-Statement Three.js Models
const LAB3D_MODELS = [
  {
    key: 'agri_drone',
    indexLabel: '01/10',
    category: 'agri',
    problemId: 'sih-1601',
    code: 'SIH1601',
    domain: 'Smart Agriculture',
    badge: '01/10 • SIH1601 • Smart Agriculture',
    title: 'Autonomous Crop-Pest Multispectral Drone',
    shortDesc: 'Quadcopter optical scanner with offline edge inference for smallholder crop fields.',
    desc: 'Quadcopter edge-vision drone scanning smallholder plots with downward optical telemetry, localized pest-hotspot beacons, and low-cost offline advisory (SIH1601).',
    subsystems: ['4× Brushless Rotors', 'Optical Gimbal', 'Volumetric Scan Cone', 'Field IoT Beacons']
  },
  {
    key: 'solar_microgrid',
    indexLabel: '02/10',
    category: 'energy',
    problemId: 'sih-1804',
    code: 'SIH1804',
    domain: 'Renewable Energy',
    badge: '02/10 • SIH1804 • Renewable Energy',
    title: 'Campus Wind Turbine & Solar Microgrid',
    shortDesc: 'Hybrid wind + PV dispatch hub balancing campus battery storage and peak lab loads.',
    desc: 'Hybrid wind-solar renewable dispatch hub balancing campus rooftop generation, battery storage bank, and real-time peak load forecasting (SIH1804).',
    subsystems: ['3-Blade Wind Rotor', 'Dual Tilted PV Panels', 'LiFePO4 Battery Bank', 'Live Power Busbar']
  },
  {
    key: 'slam_rover',
    indexLabel: '03/10',
    category: 'mobility',
    problemId: 'shaastra-2502',
    code: 'SH2502',
    domain: 'Smart Mobility',
    badge: '03/10 • SH2502 • Smart Mobility',
    title: 'Autonomous LiDAR SLAM Campus Rover',
    shortDesc: '4-wheel sensing rover with spinning roof LiDAR dome and obstacle-avoidance ring.',
    desc: 'Autonomous 4-wheel campus logistics and inspection rover running onboard SLAM with a spinning 360° LiDAR turret and dynamic obstacle mapping (SH2502).',
    subsystems: ['4× Drive Wheels', 'Dual-Deck Chassis', '360° Spinning LiDAR', 'Laser Range Ring']
  },
  {
    key: 'eeg_bci',
    indexLabel: '04/10',
    category: 'health',
    problemId: 'shaastra-2501',
    code: 'SH2501',
    domain: 'Healthcare & Biomedical',
    badge: '04/10 • SH2501 • Healthcare & Bio',
    title: 'Non-Invasive EEG Brain-Computer Headset',
    shortDesc: 'Multi-channel scalp electrode array decoding motor imagery for assistive control.',
    desc: 'Low-cost non-invasive EEG headset mapping motor-cortex signals across 8 dry electrodes to drive assistive wheelchairs and prosthetics in real time (SH2501).',
    subsystems: ['Geodesic Cranium Map', 'Arched BCI Band', '8× Dry Electrodes', 'Neural Wave Telemetry']
  },
  {
    key: 'pipeline_leak',
    indexLabel: '05/10',
    category: 'agri',
    problemId: 'shaastra-2503',
    code: 'SH2503',
    domain: 'Clean Water & Green Tech',
    badge: '05/10 • SH2503 • Clean Water',
    title: 'Acoustic Water Pipeline Leak Sensor Node',
    shortDesc: 'Flanged municipal water conduit with clamp-on ultrasonic collar & pressure valve.',
    desc: 'Smart non-intrusive acoustic sensor collar clamped onto municipal distribution pipelines to pinpoint micro-leaks, pressure drops, and flow anomalies (SH2503).',
    subsystems: ['Flanged Pipe Conduit', 'Ultrasonic Clamp Collar', 'Actuated Pressure Valve', 'Acoustic Leak Rings']
  },
  {
    key: 'flood_drone_map',
    indexLabel: '06/10',
    category: 'energy',
    problemId: 'sih-26192',
    code: 'SIH26192',
    domain: 'Disaster Management',
    badge: '06/10 • SIH26192 • Disaster Management',
    title: 'Hilly Flash-Flood Terrain & Recon Mapper',
    shortDesc: '3D valley elevation mesh, rising floodwater plane & autonomous recon drone.',
    desc: 'Rapid flash-flood prediction and 3D terrain mapper combining hilly valley elevation modeling, rising water-level telemetry, safe-corridor beacons, and an orbiting recon drone (SIH26192).',
    subsystems: ['3D Valley Mesh', 'Rising Water Plane', 'Evacuation Beacons', 'Orbiting Recon Drone']
  },
  {
    key: 'earth_satellite',
    indexLabel: '07/10',
    category: 'tech',
    problemId: 'isro-bah26-11',
    code: 'BAH2611',
    domain: 'Space & Remote Sensing',
    badge: '07/10 • BAH2611 • ISRO Space Tech',
    title: 'ISRO LEO Earth-Observation Satellite',
    shortDesc: 'Wireframe Earth globe with orbiting solar satellite sweeping a radar swath cone.',
    desc: 'Low-Earth-Orbit remote sensing constellation performing automated change detection, radar swath scanning, and resilient ground-station downlinks (BAH2611).',
    subsystems: ['Wireframe Earth Globe', 'Inclined LEO Orbit', 'Solar-Winged Sat', 'Radar Swath Cone']
  },
  {
    key: 'rail_track_node',
    indexLabel: '08/10',
    category: 'mobility',
    problemId: 'sih-1645',
    code: 'SIH1645',
    domain: 'Smart Mobility & Transport',
    badge: '08/10 • SIH1645 • Road & Corridor Safety',
    title: 'Corridor Surface Hazard & Telemetry Node',
    shortDesc: 'Parallel transit corridor rig with clamped vibration sensor & travelling scan pulses.',
    desc: 'Corridor and roadway hazard-monitoring rig combining volumetric surface anomaly scanning, roadside LoRa telemetry, and travelling stress-wave pulses (SIH1645).',
    subsystems: ['Corridor Track Rig', 'Surface Bed Grid', 'Edge Telemetry Pod', 'Volumetric Scan Pulses']
  },
  {
    key: 'bio_coldchain',
    indexLabel: '09/10',
    category: 'health',
    problemId: 'sih-1710',
    code: 'SIH1710',
    domain: 'Healthcare & Biomedical',
    badge: '09/10 • SIH1710 • Bio Cold-Chain',
    title: 'Biomedical Cryo Cold-Chain & Helix Sensor',
    shortDesc: 'Double-helix biomarker payload stabilized inside dual cryo telemetry rings.',
    desc: 'Vaccine and biologic cold-chain telemetry enclosure maintaining 2–8°C compliance with tamper alerts and continuous rural PHC excursion logging (SIH1710).',
    subsystems: ['3D Double-Helix Core', 'Twin Cryo Rings', 'Thermal Beacon Nodes', 'Excursion Telemetry']
  },
  {
    key: 'tactile_stem_pad',
    indexLabel: '10/10',
    category: 'tech',
    problemId: 'bf-311',
    code: 'BF311',
    domain: 'Smart Education',
    badge: '10/10 • BF311 • Accessible STEM',
    title: 'Refreshable Braille & Tactile STEM Pad',
    shortDesc: 'Angled assistive tablet with animated 6×6 tactile pin matrix & audio guide ring.',
    desc: 'Affordable refreshable tactile graphics and Braille pad rendering live math graphs, circuits, and geometry waves for visually impaired STEM students (BF311).',
    subsystems: ['6×6 Tactile Pin Matrix', 'Live Harmonic Relief', 'Audio Prompt Ring', 'Assistive Nav Keys']
  }
];

const SPATIAL_CUBE_TRACKS = LAB3D_MODELS.reduce((acc, item) => {
  acc[item.key] = item;
  return acc;
}, {});

function getActiveLab3DModel(modelKey) {
  const key = modelKey || state.activeCubeTrack || 'agri_drone';
  return SPATIAL_CUBE_TRACKS[key] || LAB3D_MODELS[0];
}

function updateLab3DLinkedProblemUI() {
  const cfg = getActiveLab3DModel();
  const prob = state.problems.find(p => p.id === cfg.problemId)
    || state.problems.find(p => (p.code || '').toUpperCase() === cfg.code.toUpperCase())
    || state.problems[0];

  const titleEl = document.getElementById('lab3dLinkedProblemTitle');
  const saveBtn = document.getElementById('lab3dSaveStackBtn');
  if (titleEl) {
    titleEl.textContent = prob
      ? `${prob.code || cfg.code} — ${prob.title}`
      : `${cfg.code} — ${cfg.title}`;
  }
  if (saveBtn) {
    const stackItem = prob ? state.stack.find(s => s.problem_id === prob.id) : null;
    if (stackItem) {
      const stageLabel = capitalize(stackItem.stage || 'exploring');
      saveBtn.textContent = `✓ In Stack (${stageLabel})`;
      saveBtn.classList.add('btn-soft');
      saveBtn.classList.remove('btn-outline');
    } else {
      saveBtn.textContent = '+ Save to Stack';
      saveBtn.classList.add('btn-outline');
      saveBtn.classList.remove('btn-soft');
    }
  }
}

function renderLab3DModelCatalog() {
  const listEl = document.getElementById('lab3dModelList');
  const countBadge = document.getElementById('lab3dModelCountBadge');
  if (!listEl) return;

  const filterCat = state.lab3dFilter || 'all';
  const visible = filterCat === 'all'
    ? LAB3D_MODELS
    : LAB3D_MODELS.filter(m => m.category === filterCat);

  if (countBadge) {
    countBadge.textContent = `${visible.length} ${visible.length === 1 ? 'Model' : 'Models'}`;
  }

  listEl.innerHTML = visible.map((m) => {
    const isActive = m.key === (state.activeCubeTrack || 'agri_drone');
    return `
      <button type="button" class="lab3d-model-item ${isActive ? 'active' : ''}" data-cube-track="${escapeHtml(m.key)}" onclick="selectSpatialCubeTrack('${escapeHtml(m.key)}')" aria-pressed="${isActive ? 'true' : 'false'}">
        <div class="lab3d-model-item-top">
          <span class="lab3d-model-num">${escapeHtml(m.indexLabel)} • ${escapeHtml(m.code)}</span>
          <span class="lab3d-model-domain">${escapeHtml(m.domain)}</span>
        </div>
        <h4>${escapeHtml(m.title)}</h4>
        <p>${escapeHtml(m.shortDesc)}</p>
      </button>
    `;
  }).join('');
}

function filterLab3DModels(cat) {
  state.lab3dFilter = cat || 'all';
  document.querySelectorAll('#lab3dFilterBar [data-lab-cat]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.labCat === state.lab3dFilter);
  });

  const visible = state.lab3dFilter === 'all'
    ? LAB3D_MODELS
    : LAB3D_MODELS.filter(m => m.category === state.lab3dFilter);

  if (visible.length && !visible.some(m => m.key === state.activeCubeTrack)) {
    selectSpatialCubeTrack(visible[0].key);
  } else {
    renderLab3DModelCatalog();
  }
}

function openLab3DModel(modelKey) {
  state.lab3dFilter = 'all';
  document.querySelectorAll('#lab3dFilterBar [data-lab-cat]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.labCat === 'all');
  });
  state.activeCubeTrack = SPATIAL_CUBE_TRACKS[modelKey] ? modelKey : 'agri_drone';
  switchView('lab3d');
}

function selectSpatialCubeTrack(trackKey) {
  const cfg = getActiveLab3DModel(trackKey);
  state.activeCubeTrack = cfg.key;

  const badgeEl = document.getElementById('cubeTrackBadge');
  const titleEl = document.getElementById('cubeTrackTitle');
  const descEl = document.getElementById('cubeTrackDesc');
  const subsEl = document.getElementById('lab3dSubsystems');

  if (badgeEl) badgeEl.textContent = cfg.badge;
  if (titleEl) titleEl.textContent = cfg.title;
  if (descEl) descEl.textContent = cfg.desc;
  if (subsEl) {
    subsEl.innerHTML = (cfg.subsystems || [])
      .map(s => `<span class="lab3d-subsystem-pill">${escapeHtml(s)}</span>`)
      .join('');
  }

  document.querySelectorAll('.lab3d-model-item, .spatial-track-pill').forEach((btn) => {
    const active = btn.dataset.cubeTrack === cfg.key;
    btn.classList.toggle('active', active);
    if (btn.hasAttribute('aria-pressed')) {
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  });

  updateLab3DLinkedProblemUI();

  if (spatialCubeController && typeof spatialCubeController.setTrack === 'function') {
    spatialCubeController.setTrack(cfg.key);
  }
}

function toggleLab3DAutoRotate() {
  if (!spatialCubeController || typeof spatialCubeController.toggleAutoRotate !== 'function') return;
  const enabled = spatialCubeController.toggleAutoRotate();
  const btn = document.getElementById('lab3dAutoRotateBtn');
  if (btn) {
    btn.classList.toggle('active', enabled);
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }
}

function toggleLab3DWireframe() {
  if (!spatialCubeController || typeof spatialCubeController.toggleWireframe !== 'function') return;
  const enabled = spatialCubeController.toggleWireframe();
  const btn = document.getElementById('lab3dWireframeBtn');
  if (btn) {
    btn.classList.toggle('active', enabled);
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }
}

function zoomLab3DCamera(delta) {
  if (spatialCubeController && typeof spatialCubeController.zoom === 'function') {
    spatialCubeController.zoom(delta);
  }
}

function resetLab3DCamera() {
  if (spatialCubeController && typeof spatialCubeController.resetView === 'function') {
    spatialCubeController.resetView();
  }
  const autoBtn = document.getElementById('lab3dAutoRotateBtn');
  if (autoBtn) {
    autoBtn.classList.add('active');
    autoBtn.setAttribute('aria-pressed', 'true');
  }
}

async function saveActive3DModelToStack() {
  const cfg = getActiveLab3DModel();
  const prob = state.problems.find(p => p.id === cfg.problemId)
    || state.problems.find(p => (p.code || '').toUpperCase() === cfg.code.toUpperCase())
    || state.problems[0];
  if (!prob) {
    showToast('Challenges are still loading — try again in a moment', 'error');
    return;
  }
  const existing = state.stack.find(s => s.problem_id === prob.id);
  if (existing) {
    switchView('stack');
    showToast(`${prob.code || cfg.code} is already in your ${capitalize(existing.stage || 'exploring')} stack`);
    return;
  }
  await handleQuickStackChange(prob.id, 'exploring');
  updateLab3DLinkedProblemUI();
}

function openActive3DModelProblem() {
  const cfg = getActiveLab3DModel();
  const prob = state.problems.find(p => p.id === cfg.problemId)
    || state.problems.find(p => (p.code || '').toUpperCase() === cfg.code.toUpperCase())
    || state.problems[0];
  if (prob) {
    openProblemDossier(prob.id);
  } else {
    switchView('discovery');
  }
}

function initInteractiveSpatialCube() {
  const canvas = document.getElementById('interactiveCubeCanvas');
  const stage = document.getElementById('interactiveCubeStage');
  if (!canvas || !stage || typeof window.THREE === 'undefined') return null;

  const THREE = window.THREE;
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (err) {
    return null;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
  let camDistance = 5.6;
  function updateCameraPosition() {
    camera.position.set(0, camDistance * 0.24, camDistance);
    camera.lookAt(0, 0, 0);
  }
  updateCameraPosition();

  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  // Subtle architectural Moonstone & Deep Teal CAD base grid beneath every prototype model
  const baseGrid = new THREE.GridHelper(4.8, 12, 0x4c9db0, 0x1b3b45);
  baseGrid.position.y = -1.3;
  baseGrid.material.transparent = true;
  baseGrid.material.opacity = 0.46;
  rootGroup.add(baseGrid);

  let activeModelGroup = null;
  let animHook = null;
  let autoRotate = true;
  let forceWireframe = false;

  function disposeGroup(grp) {
    if (!grp) return;
    grp.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  function applyWireframeState(grp) {
    if (!grp) return;
    grp.traverse((obj) => {
      if (obj.isMesh && obj.material && !Array.isArray(obj.material) && 'wireframe' in obj.material) {
        if (obj.material.userData._origWireframe === undefined) {
          obj.material.userData._origWireframe = Boolean(obj.material.wireframe);
        }
        obj.material.wireframe = forceWireframe ? true : obj.material.userData._origWireframe;
      }
    });
  }

  // Model 01: Autonomous Crop-Pest Multispectral Drone (SIH1601)
  function buildAgriDroneModel() {
    const g = new THREE.Group();
    const matMain = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.85 });
    const matSolid = new THREE.MeshBasicMaterial({ color: 0x1e3c2b, transparent: true, opacity: 0.84 });
    const matAccent = new THREE.MeshBasicMaterial({ color: 0xddd0c1, wireframe: true, transparent: true, opacity: 0.82 });
    const matBeam = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.14, side: THREE.DoubleSide });

    const bodyGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.24, 6);
    g.add(new THREE.Mesh(bodyGeo, matSolid));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), new THREE.LineBasicMaterial({ color: 0xf7f7ee })));

    const rotors = [];
    [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].forEach((ang) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.08), matMain);
      arm.position.set(Math.cos(ang) * 0.78, 0.04, Math.sin(ang) * 0.78);
      arm.rotation.y = -ang;
      g.add(arm);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10), matAccent);
      hub.position.set(Math.cos(ang) * 1.32, 0.1, Math.sin(ang) * 1.32);
      g.add(hub);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(Math.cos(ang) * 1.32, 0.19, Math.sin(ang) * 1.32);
      const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.015, 0.07), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, transparent: true, opacity: 0.88 }));
      const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.76), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.8 }));
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 8, 28), matAccent);
      guard.rotation.x = Math.PI * 0.5;
      rotorGroup.add(bladeA, bladeB, guard);
      g.add(rotorGroup);
      rotors.push(rotorGroup);
    });

    const cam = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), matAccent);
    cam.position.y = -0.22;
    g.add(cam);

    const scanCone = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.45, 24, 1, true), matBeam);
    scanCone.position.y = -0.95;
    g.add(scanCone);

    const beacons = [];
    [[-0.75, -0.5], [0.65, -0.4], [0.1, 0.72]].forEach(([bx, bz]) => {
      const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), new THREE.MeshBasicMaterial({ color: 0x7ee0a5 }));
      b.position.set(bx, -1.18, bz);
      g.add(b);
      beacons.push(b);
    });

    g.position.y = 0.42;
    return {
      group: g,
      update: (t) => {
        g.position.y = 0.42 + Math.sin(t * 2.2) * 0.09;
        rotors.forEach((r, idx) => { r.rotation.y += idx % 2 === 0 ? 0.34 : -0.34; });
        scanCone.rotation.y += 0.015;
        beacons.forEach((b, idx) => {
          const s = 0.85 + Math.sin(t * 3.5 + idx) * 0.25;
          b.scale.set(s, s, s);
        });
      }
    };
  }

  // Model 02: Campus Wind Turbine & Solar Microgrid (SIH1804)
  function buildSolarWindMicrogridModel() {
    const g = new THREE.Group();
    const towerMat = new THREE.LineBasicMaterial({ color: 0xf7f7ee, transparent: true, opacity: 0.9 });
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xf5c776, wireframe: true, transparent: true, opacity: 0.85 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.84 });

    const mastGeo = new THREE.CylinderGeometry(0.06, 0.13, 2.05, 10);
    const mast = new THREE.LineSegments(new THREE.EdgesGeometry(mastGeo), towerMat);
    mast.position.set(-0.95, -0.18, 0);
    g.add(mast);

    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.38), goldMat);
    nacelle.position.set(-0.95, 0.88, 0);
    g.add(nacelle);

    const rotorHub = new THREE.Group();
    rotorHub.position.set(-0.95, 0.88, 0.22);
    for (let i = 0; i < 3; i++) {
      const holder = new THREE.Group();
      holder.rotation.z = (i * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.95, 0.025), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, transparent: true, opacity: 0.9 }));
      blade.position.y = 0.48;
      holder.add(blade);
      rotorHub.add(holder);
    }
    g.add(rotorHub);

    [0.45, 1.32].forEach((sx) => {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.55, 6), greenMat);
      stand.position.set(sx, -0.92, 0.15);
      g.add(stand);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.98, 4, 5), greenMat);
      panel.position.set(sx, -0.58, 0.15);
      panel.rotation.x = -Math.PI * 0.32;
      g.add(panel);
    });

    const batGeo = new THREE.BoxGeometry(0.68, 0.42, 0.45);
    const bat = new THREE.LineSegments(new THREE.EdgesGeometry(batGeo), new THREE.LineBasicMaterial({ color: 0xf5c776 }));
    bat.position.set(0.12, -0.98, -0.78);
    g.add(bat);

    const pulses = [];
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf5c776 }));
      g.add(p);
      pulses.push(p);
    }

    return {
      group: g,
      update: (t) => {
        rotorHub.rotation.z -= 0.06;
        pulses.forEach((p, idx) => {
          const frac = ((t * 0.45 + idx * 0.25) % 1);
          p.position.set(-0.95 + frac * 2.2, -1.08 + Math.sin(frac * Math.PI) * 0.25, -0.35 + frac * 0.5);
        });
      }
    };
  }

  // Model 03: Autonomous LiDAR SLAM Campus Rover (SH2502)
  function buildMobilityRoverModel() {
    const g = new THREE.Group();
    const chassisLine = new THREE.LineBasicMaterial({ color: 0xddd0c1 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.86 });
    const solidDark = new THREE.MeshBasicMaterial({ color: 0x162b1f, transparent: true, opacity: 0.85 });

    const hullGeo = new THREE.BoxGeometry(1.72, 0.44, 1.05);
    g.add(new THREE.Mesh(hullGeo, solidDark));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(hullGeo), chassisLine));

    const deckGeo = new THREE.BoxGeometry(1.1, 0.24, 0.78);
    const deck = new THREE.LineSegments(new THREE.EdgesGeometry(deckGeo), new THREE.LineBasicMaterial({ color: 0x7ee0a5 }));
    deck.position.set(-0.1, 0.34, 0);
    g.add(deck);

    const wheels = [];
    [[-0.62, -0.58], [0.62, -0.58], [-0.62, 0.58], [0.62, 0.58]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 14), greenMat);
      w.rotation.x = Math.PI * 0.5;
      w.position.set(wx, -0.3, wz);
      g.add(w);
      wheels.push(w);
    });

    const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.22, 12), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, wireframe: true }));
    lidar.position.set(0.05, 0.58, 0);
    g.add(lidar);

    const scanRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.016, 8, 56), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.65 }));
    scanRing.rotation.x = Math.PI * 0.5;
    scanRing.position.y = -0.55;
    g.add(scanRing);

    g.position.y = -0.55;
    return {
      group: g,
      update: (t) => {
        wheels.forEach((w) => { w.rotation.y -= 0.08; });
        lidar.rotation.y += 0.1;
        const pulse = 0.72 + ((t * 0.65) % 0.65);
        scanRing.scale.set(pulse, pulse, 1);
        scanRing.material.opacity = Math.max(0.08, 0.85 - (pulse - 0.72));
      }
    };
  }

  // Model 04: Non-Invasive EEG Brain-Computer Headset (SH2501)
  function buildEegBciModel() {
    const g = new THREE.Group();
    const headWire = new THREE.MeshBasicMaterial({ color: 0x8fa187, wireframe: true, transparent: true, opacity: 0.36 });
    const headCore = new THREE.MeshBasicMaterial({ color: 0x16291e, transparent: true, opacity: 0.68 });
    const bandMat = new THREE.MeshBasicMaterial({ color: 0xddd0c1, transparent: true, opacity: 0.88 });
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5 });

    // Geodesic Cranium Dome
    const craniumGeo = new THREE.IcosahedronGeometry(0.92, 2);
    g.add(new THREE.Mesh(craniumGeo, headCore));
    g.add(new THREE.Mesh(craniumGeo, headWire));

    // Arched BCI Electrode Headbands (coronal + sagittal arches)
    const archA = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.036, 10, 48, Math.PI * 1.15), bandMat);
    archA.rotation.z = -Math.PI * 0.075;
    g.add(archA);

    const archB = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.028, 10, 48, Math.PI * 0.95), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.82 }));
    archB.rotation.y = Math.PI * 0.5;
    archB.rotation.z = Math.PI * 0.025;
    g.add(archB);

    // 8 Dry Cortical Electrode Nodes
    const electrodes = [];
    const positions = [
      [0, 1.02, 0], [0.68, 0.76, 0], [-0.68, 0.76, 0], [0.96, 0.32, 0.16],
      [-0.96, 0.32, 0.16], [0, 0.78, 0.65], [0, 0.78, -0.65], [0, 0.34, 0.95]
    ];
    positions.forEach(([ex, ey, ez]) => {
      const eNode = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), nodeMat.clone());
      eNode.position.set(ex, ey, ez);
      g.add(eNode);
      electrodes.push(eNode);
    });

    // Expanding Neural Telemetry Wave Rings
    const waveRings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.015, 8, 56),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x7ee0a5 : 0x93c5fd, transparent: true, opacity: 0.55 })
      );
      r.rotation.x = Math.PI * 0.5;
      r.position.y = 0.25 + i * 0.32;
      g.add(r);
      waveRings.push(r);
    }

    g.position.y = -0.05;
    return {
      group: g,
      update: (t) => {
        electrodes.forEach((n, idx) => {
          const s = 0.82 + Math.sin(t * 4.2 + idx * 0.9) * 0.32;
          n.scale.set(s, s, s);
        });
        waveRings.forEach((r, idx) => {
          const frac = (t * 0.55 + idx * 0.33) % 1;
          const sc = 0.85 + frac * 0.65;
          r.scale.set(sc, sc, 1);
          r.position.y = 0.15 + frac * 1.15;
          r.material.opacity = Math.max(0.04, (1 - frac) * 0.68);
        });
      }
    };
  }

  // Model 05: Smart Acoustic Water Pipeline Leak Node (SH2503)
  function buildPipelineLeakModel() {
    const g = new THREE.Group();
    const pipeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.65 });
    const pipeCoreMat = new THREE.MeshBasicMaterial({ color: 0x102833, transparent: true, opacity: 0.72 });
    const flangeMat = new THREE.MeshBasicMaterial({ color: 0xddd0c1, transparent: true, opacity: 0.85 });
    const collarMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.92 });

    // Main Horizontal Water Conduit
    const pipeGeo = new THREE.CylinderGeometry(0.42, 0.42, 3.1, 18, 6, true);
    const pipeCore = new THREE.Mesh(pipeGeo, pipeCoreMat);
    pipeCore.rotation.z = Math.PI * 0.5;
    const pipeWire = new THREE.Mesh(pipeGeo, pipeMat);
    pipeWire.rotation.z = Math.PI * 0.5;
    g.add(pipeCore, pipeWire);

    // End Flanges
    [-1.45, 1.45].forEach((fx) => {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.14, 16), flangeMat);
      fl.rotation.z = Math.PI * 0.5;
      fl.position.x = fx;
      g.add(fl);
    });

    // Clamped Ultrasonic Acoustic Collar + Telemetry Pod
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.62, 16), collarMat);
    collar.rotation.z = Math.PI * 0.5;
    g.add(collar);

    const podGeo = new THREE.BoxGeometry(0.48, 0.34, 0.42);
    const pod = new THREE.LineSegments(new THREE.EdgesGeometry(podGeo), new THREE.LineBasicMaterial({ color: 0xf7f7ee }));
    pod.position.set(0, 0.66, 0);
    g.add(pod);

    // Rotating Pressure Valve Wheel
    const valveGroup = new THREE.Group();
    valveGroup.position.set(0.86, 0.78, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), flangeMat);
    stem.position.y = -0.2;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 24), new THREE.MeshBasicMaterial({ color: 0xf5c776 }));
    wheel.rotation.x = Math.PI * 0.5;
    const spokeA = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.03), flangeMat);
    const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.54), flangeMat);
    valveGroup.add(stem, wheel, spokeA, spokeB);
    g.add(valveGroup);

    // Flowing Water Particles inside Pipe
    const droplets = [];
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      g.add(d);
      droplets.push(d);
    }

    // Pulsing Acoustic Leak Wave Rings emanating from collar
    const leakRings = [];
    for (let i = 0; i < 2; i++) {
      const lr = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.018, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.75 })
      );
      lr.rotation.y = Math.PI * 0.5;
      g.add(lr);
      leakRings.push(lr);
    }

    g.position.y = -0.15;
    return {
      group: g,
      update: (t) => {
        valveGroup.rotation.y = Math.sin(t * 1.4) * 0.65;
        droplets.forEach((d, idx) => {
          const frac = (t * 0.55 + idx * 0.125) % 1;
          d.position.set(-1.35 + frac * 2.7, Math.sin(frac * Math.PI * 4 + idx) * 0.14, Math.cos(frac * Math.PI * 3 + idx) * 0.14);
        });
        leakRings.forEach((lr, idx) => {
          const frac = (t * 0.75 + idx * 0.5) % 1;
          const sc = 0.95 + frac * 1.15;
          lr.scale.set(sc, sc, 1);
          lr.material.opacity = Math.max(0.05, (1 - frac) * 0.78);
        });
      }
    };
  }

  // Model 06: Aerial Flood Terrain & Rescue Route Mapper (SIH2080)
  function buildFloodTerrainModel() {
    const g = new THREE.Group();

    // Sculpted 3D Topographic Valley Wireframe Mesh
    const terrainGeo = new THREE.PlaneGeometry(3.2, 3.2, 16, 16);
    terrainGeo.rotateX(-Math.PI * 0.5);
    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Valley down the center, hills along sides
      const h = (Math.abs(x) * 0.42) + Math.sin(x * 1.8) * 0.18 + Math.cos(z * 1.7) * 0.22 - 0.55;
      pos.setY(i, h);
    }
    terrainGeo.computeVertexNormals();
    const terrainWire = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.72 })
    );
    g.add(terrainWire);

    // Translucent Dynamic Floodwater Plane
    const waterMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.34, side: THREE.DoubleSide });
    const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 3.05, 6, 6), waterMat);
    waterPlane.rotation.x = -Math.PI * 0.5;
    waterPlane.position.y = -0.32;
    g.add(waterPlane);

    // Glowing High-Ground Safe Rescue Route Line & Waypoints
    const routePts = [
      new THREE.Vector3(-1.25, 0.28, -1.1),
      new THREE.Vector3(-0.98, 0.18, -0.3),
      new THREE.Vector3(-1.08, 0.22, 0.55),
      new THREE.Vector3(-0.75, 0.16, 1.15)
    ];
    const routeGeo = new THREE.BufferGeometry().setFromPoints(routePts);
    g.add(new THREE.Line(routeGeo, new THREE.LineBasicMaterial({ color: 0xf5c776 })));
    const waypoints = routePts.map((pt) => {
      const wp = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), new THREE.MeshBasicMaterial({ color: 0xf5c776 }));
      wp.position.copy(pt);
      g.add(wp);
      return wp;
    });

    // Orbiting Aerial Recon Drone
    const reconDrone = new THREE.Group();
    const dBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, wireframe: true }));
    const dBeam = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
    dBeam.position.y = -0.45;
    reconDrone.add(dBody, dBeam);
    reconDrone.position.set(0.6, 0.92, 0);
    g.add(reconDrone);

    g.position.y = -0.25;
    return {
      group: g,
      update: (t) => {
        waterPlane.position.y = -0.34 + Math.sin(t * 1.4) * 0.11;
        reconDrone.position.x = Math.cos(t * 0.95) * 0.92;
        reconDrone.position.z = Math.sin(t * 0.95) * 0.92;
        reconDrone.position.y = 0.88 + Math.sin(t * 2.4) * 0.08;
        reconDrone.rotation.y = -t * 0.95;
        waypoints.forEach((wp, idx) => {
          const s = 0.85 + Math.sin(t * 3.2 + idx) * 0.28;
          wp.scale.set(s, s, s);
        });
      }
    };
  }

  // Model 07: ISRO LEO Earth-Observation Satellite (BAH2611)
  function buildEarthSatelliteModel() {
    const g = new THREE.Group();

    // Wireframe Earth Sphere + Core
    const earthGeo = new THREE.SphereGeometry(0.88, 18, 14);
    const earthCore = new THREE.Mesh(earthGeo, new THREE.MeshBasicMaterial({ color: 0x102822, transparent: true, opacity: 0.78 }));
    const earthWire = new THREE.Mesh(earthGeo, new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.56 }));
    const earthGroup = new THREE.Group();
    earthGroup.add(earthCore, earthWire);
    g.add(earthGroup);

    // Inclined LEO Orbit Track
    const orbitTrack = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.014, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xddd0c1, transparent: true, opacity: 0.55 })
    );
    orbitTrack.rotation.x = Math.PI * 0.42;
    orbitTrack.rotation.y = Math.PI * 0.14;
    g.add(orbitTrack);

    // Orbiting Solar-Winged Observation Satellite + SAR Swath Cone
    const satPivot = new THREE.Group();
    satPivot.rotation.x = Math.PI * 0.42;
    satPivot.rotation.y = Math.PI * 0.14;

    const sat = new THREE.Group();
    sat.position.set(1.62, 0, 0);
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, wireframe: true }));
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, 0.18), new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.88 }));
    wingL.position.y = 0.42;
    const wingR = wingL.clone();
    wingR.position.y = -0.42;
    const swath = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.72, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
    swath.rotation.z = -Math.PI * 0.5;
    swath.position.x = -0.42;
    sat.add(bus, wingL, wingR, swath);
    satPivot.add(sat);
    g.add(satPivot);

    // Ground Station Beacons on Globe
    [[0.88, 0.1, 0], [-0.5, 0.52, 0.52], [0.22, -0.45, 0.72]].forEach(([gx, gy, gz]) => {
      const gs = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf5c776 }));
      gs.position.set(gx, gy, gz);
      earthGroup.add(gs);
    });

    return {
      group: g,
      update: (t) => {
        earthGroup.rotation.y += 0.008;
        satPivot.rotation.z = t * 0.75;
      }
    };
  }

  // Model 08: Ultrasonic Rail Fracture & Piezo Harvester (SIH2041)
  function buildRailTrackNodeModel() {
    const g = new THREE.Group();
    const steelMat = new THREE.MeshBasicMaterial({ color: 0xddd0c1, wireframe: true, transparent: true, opacity: 0.85 });
    const sleeperMat = new THREE.MeshBasicMaterial({ color: 0x3b4d3f, transparent: true, opacity: 0.82 });
    const podMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5, wireframe: true, transparent: true, opacity: 0.92 });

    // Concrete Sleeper Ties
    for (let i = -3; i <= 3; i++) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.95), sleeperMat);
      tie.position.set(i * 0.48, -0.82, 0);
      g.add(tie);
    }

    // Parallel Steel I-Beam Rails
    [-0.64, 0.64].forEach((rz) => {
      const railBase = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.07, 0.16), steelMat);
      railBase.position.set(0, -0.71, rz);
      const railWeb = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.18, 0.06), steelMat);
      railWeb.position.set(0, -0.58, rz);
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.09, 0.14), new THREE.MeshBasicMaterial({ color: 0xf7f7ee, transparent: true, opacity: 0.82 }));
      railTop.position.set(0, -0.46, rz);
      g.add(railBase, railWeb, railTop);
    });

    // Clamped Piezo Harvester + Ultrasonic Sensor Pod on Front Rail
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.34), podMat);
    pod.position.set(-0.22, -0.55, 0.88);
    g.add(pod);

    // LoRa Telemetry Antenna + Blinking Beacon
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.72, 8), new THREE.MeshBasicMaterial({ color: 0xf7f7ee }));
    mast.position.set(-0.22, -0.05, 0.96);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf5c776 }));
    tip.position.set(-0.22, 0.34, 0.96);
    g.add(mast, tip);

    // Animated Ultrasonic Stress-Wave Rings travelling down the rail
    const wavePulses = [];
    for (let i = 0; i < 3; i++) {
      const wp = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.016, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.85 })
      );
      wp.rotation.y = Math.PI * 0.5;
      wp.position.set(0, -0.56, 0.64);
      g.add(wp);
      wavePulses.push(wp);
    }

    return {
      group: g,
      update: (t) => {
        const s = 0.8 + Math.sin(t * 5) * 0.35;
        tip.scale.set(s, s, s);
        wavePulses.forEach((wp, idx) => {
          const frac = (t * 0.62 + idx * 0.33) % 1;
          wp.position.x = -1.45 + frac * 2.9;
          wp.material.opacity = Math.sin(frac * Math.PI) * 0.85;
        });
      }
    };
  }

  // Model 09: Biomedical Cryo Cold-Chain & Helix Sensor (SIH1710)
  function buildBioSensorModel() {
    const g = new THREE.Group();
    const matA = new THREE.MeshBasicMaterial({ color: 0x7ee0a5 });
    const matB = new THREE.MeshBasicMaterial({ color: 0x93c5fd });
    const rungMat = new THREE.LineBasicMaterial({ color: 0xddd0c1, transparent: true, opacity: 0.7 });

    const helix = new THREE.Group();
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const y = -1.05 + (i / (steps - 1)) * 2.1;
      const theta = i * 0.52;
      const r = 0.62;
      const p1 = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
      const p2 = new THREE.Vector3(-Math.cos(theta) * r, y, -Math.sin(theta) * r);

      const n1 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), matA);
      n1.position.copy(p1);
      const n2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), matB);
      n2.position.copy(p2);
      helix.add(n1, n2);

      const rungGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      helix.add(new THREE.Line(rungGeo, rungMat));
    }
    g.add(helix);

    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.018, 10, 64), new THREE.MeshBasicMaterial({ color: 0x7ee0a5, transparent: true, opacity: 0.64 }));
    ring1.rotation.x = Math.PI * 0.5;
    ring1.position.y = 0.68;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.018, 10, 64), new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.58 }));
    ring2.rotation.x = Math.PI * 0.5;
    ring2.position.y = -0.68;
    g.add(ring1, ring2);

    return {
      group: g,
      update: (t) => {
        helix.rotation.y += 0.02;
        ring1.rotation.z += 0.012;
        ring2.rotation.z -= 0.012;
        g.position.y = Math.sin(t * 1.8) * 0.08;
      }
    };
  }

  // Model 10: Refreshable Braille & Tactile STEM Pad (BF311)
  function buildTactileStemPadModel() {
    const g = new THREE.Group();
    const padGroup = new THREE.Group();
    padGroup.rotation.x = 0.34;
    g.add(padGroup);

    const frameGeo = new THREE.BoxGeometry(2.35, 0.16, 1.75);
    padGroup.add(new THREE.Mesh(frameGeo, new THREE.MeshBasicMaterial({ color: 0x162b1f, transparent: true, opacity: 0.88 })));
    padGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(frameGeo), new THREE.LineBasicMaterial({ color: 0xddd0c1 })));

    // 6x6 Matrix of Animated Refreshable Tactile Pins
    const pins = [];
    const pinGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 8);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x7ee0a5 });
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const px = -0.78 + c * 0.28;
        const pz = -0.58 + r * 0.23;
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.position.set(px, 0.12, pz);
        padGroup.add(pin);
        pins.push({ mesh: pin, r, c });
      }
    }

    // Tactile Navigation Keys along Right Edge + Audio Prompt Ring
    for (let k = 0; k < 3; k++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.22), new THREE.MeshBasicMaterial({ color: 0xddd0c1, wireframe: true }));
      key.position.set(0.95, 0.11, -0.35 + k * 0.35);
      padGroup.add(key);
    }

    const audioRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.015, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xf5c776, transparent: true, opacity: 0.7 })
    );
    audioRing.rotation.x = Math.PI * 0.5;
    audioRing.position.set(0.95, 0.22, -0.68);
    padGroup.add(audioRing);

    g.position.y = -0.18;
    return {
      group: g,
      update: (t) => {
        pins.forEach(({ mesh, r, c }) => {
          const wave = Math.sin(t * 2.8 + c * 0.65 + r * 0.45);
          mesh.position.y = 0.12 + (wave * 0.5 + 0.5) * 0.22;
        });
        const pulse = 0.8 + ((t * 0.8) % 0.7);
        audioRing.scale.set(pulse, pulse, 1);
        audioRing.material.opacity = Math.max(0.08, 0.85 - (pulse - 0.8));
      }
    };
  }

  const MODEL_BUILDERS = {
    agri_drone: buildAgriDroneModel,
    solar_microgrid: buildSolarWindMicrogridModel,
    slam_rover: buildMobilityRoverModel,
    eeg_bci: buildEegBciModel,
    pipeline_leak: buildPipelineLeakModel,
    flood_drone_map: buildFloodTerrainModel,
    earth_satellite: buildEarthSatelliteModel,
    rail_track_node: buildRailTrackNodeModel,
    bio_coldchain: buildBioSensorModel,
    tactile_stem_pad: buildTactileStemPadModel
  };

  function setTrack(trackKey) {
    if (activeModelGroup) {
      rootGroup.remove(activeModelGroup);
      disposeGroup(activeModelGroup);
      activeModelGroup = null;
    }
    const builder = MODEL_BUILDERS[trackKey] || buildAgriDroneModel;
    const built = builder();

    activeModelGroup = built.group;
    animHook = built.update;
    applyWireframeState(activeModelGroup);
    rootGroup.add(activeModelGroup);
    velY = 0.04;
    renderer.render(scene, camera);
  }

  let isDragging = false;
  let prevX = 0;
  let prevY = 0;
  let velX = 0;
  let velY = 0.008;
  let rafId = null;
  let isOffscreen = false;
  let isLabActive = state.activeView === 'lab3d';
  const tStart = performance.now();

  stage.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.lab3d-controls-bar')) return;
    isDragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;
    velY = dx * 0.009;
    velX = dy * 0.006;
    rootGroup.rotation.y += velY;
    rootGroup.rotation.x = Math.max(-0.72, Math.min(0.72, rootGroup.rotation.x + velX));
    renderer.render(scene, camera);
  });
  const endDrag = () => { isDragging = false; };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', endDrag);

  stage.addEventListener('wheel', (e) => {
    if (!isLabActive) return;
    e.preventDefault();
    const step = e.deltaY > 0 ? 0.35 : -0.35;
    camDistance = Math.max(3.4, Math.min(8.8, camDistance + step));
    updateCameraPosition();
    renderer.render(scene, camera);
  }, { passive: false });

  let contextLost = false;
  function safeRender() {
    if (contextLost || document.hidden) return;
    try {
      renderer.render(scene, camera);
    } catch (e) {}
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    resize();
    syncLoop();
  }, false);

  function resize() {
    if (contextLost) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    safeRender();
  }

  function shouldRun() {
    return !contextLost && !prefersReducedMotion.matches && !document.hidden && !isOffscreen && isLabActive;
  }

  let lastFrameTime = 0;
  function loop(now) {
    rafId = null;
    if (!shouldRun()) return;
    // 60fps while dragging, crisp low-GPU 30fps while gently auto-orbiting
    if (!isDragging && now - lastFrameTime < 32) {
      rafId = requestAnimationFrame(loop);
      return;
    }
    lastFrameTime = now;
    const elapsedSec = (now - tStart) * 0.001;

    if (!isDragging) {
      if (autoRotate) {
        velY += (0.008 - velY) * 0.06;
        rootGroup.rotation.y += velY;
      } else {
        velY *= 0.88;
        rootGroup.rotation.y += velY;
      }
      rootGroup.rotation.x += (0.14 - rootGroup.rotation.x) * 0.04;
    }
    if (typeof animHook === 'function') {
      animHook(elapsedSec);
    }

    safeRender();
    rafId = requestAnimationFrame(loop);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!rafId) rafId = requestAnimationFrame(loop);
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (!isOffscreen && isLabActive) safeRender();
    }
  }

  setTrack(state.activeCubeTrack || 'agri_drone');
  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', syncLoop);
  prefersReducedMotion.addEventListener('change', syncLoop);

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      isOffscreen = !entries[0]?.isIntersecting;
      syncLoop();
    }, { threshold: 0.05 });
    obs.observe(stage);
  }

  syncLoop();
  return {
    setTrack,
    resize,
    setActiveView(active) {
      isLabActive = active;
      if (active) resize();
      syncLoop();
    },
    toggleAutoRotate() {
      autoRotate = !autoRotate;
      return autoRotate;
    },
    toggleWireframe() {
      forceWireframe = !forceWireframe;
      applyWireframeState(activeModelGroup);
      safeRender();
      return forceWireframe;
    },
    zoom(delta) {
      camDistance = Math.max(3.4, Math.min(8.8, camDistance + Number(delta || 0)));
      updateCameraPosition();
      safeRender();
    },
    resetView() {
      camDistance = 5.6;
      autoRotate = true;
      velY = 0.008;
      rootGroup.rotation.set(0.14, 0, 0);
      updateCameraPosition();
      safeRender();
    },
    setTheme() {
      safeRender();
    }
  };
}

// 5b. Education, College Academic Scenarios & Campus Squad Role Balance
const CAMPUS_SQUAD_ROLES = new Set(['frontend', 'backend', 'aiml']);

function applyAcademicScenario(scenarioKey) {
  const searchEl = document.getElementById('problemSearchInput');
  const catEl = document.getElementById('categoryFilter');
  const diffEl = document.getElementById('difficultyFilter');
  const evEl = document.getElementById('evidenceFilter');

  if (searchEl) searchEl.value = '';
  if (catEl) catEl.value = '';
  if (diffEl) diffEl.value = '';
  if (evEl) evEl.value = '';
  state.selectedDomain = '';
  document.querySelectorAll('.domain-pill').forEach(pill => {
    pill.classList.toggle('active', pill.dataset.domain === '');
  });

  let label = 'Matching challenges';
  if (scenarioKey === 'first_year') {
    if (diffEl) diffEl.value = 'Beginner';
    if (catEl) catEl.value = 'Software';
    label = '1st/2nd Year Beginner Software starter challenges';
  } else if (scenarioKey === 'capstone') {
    if (diffEl) diffEl.value = 'Intermediate';
    if (evEl) evEl.value = 'High';
    label = 'High-Evidence Final-Year Capstone & Mini-Project briefs';
  } else if (scenarioKey === 'hardware_lab') {
    if (catEl) catEl.value = 'Hardware';
    label = 'ECE / EEE / Robotics Embedded & IoT challenges';
  } else if (scenarioKey === 'sih_squad') {
    if (searchEl) searchEl.value = 'SIH';
    label = 'Smart India Hackathon (SIH) ministry problem statements';
  }

  switchView('discovery');
  applyFilters();
  showToast(`Filtered: ${label}`);
}

function toggleSquadRole(roleKey) {
  if (CAMPUS_SQUAD_ROLES.has(roleKey)) {
    if (CAMPUS_SQUAD_ROLES.size > 1) CAMPUS_SQUAD_ROLES.delete(roleKey);
  } else {
    CAMPUS_SQUAD_ROLES.add(roleKey);
  }
  document.querySelectorAll('.squad-role-pill').forEach((btn) => {
    btn.classList.toggle('active', CAMPUS_SQUAD_ROLES.has(btn.dataset.squadRole));
  });
  renderCampusSquadBalance();
}

function renderCampusSquadBalance() {
  const count = CAMPUS_SQUAD_ROLES.size;
  const pct = Math.round((count / 5) * 100);
  const titleEl = document.getElementById('squadVerdictTitle');
  const pctEl = document.getElementById('squadCoveragePct');
  const fillEl = document.getElementById('squadMeterFill');
  const noteEl = document.getElementById('squadVerdictNote');

  if (pctEl) pctEl.textContent = `${count}/5 Roles`;
  if (fillEl) fillEl.style.width = `${pct}%`;

  const hasIot = CAMPUS_SQUAD_ROLES.has('iot');
  const hasAi = CAMPUS_SQUAD_ROLES.has('aiml');
  const hasWeb = CAMPUS_SQUAD_ROLES.has('frontend') && CAMPUS_SQUAD_ROLES.has('backend');

  if (count >= 5) {
    if (titleEl) titleEl.textContent = 'Full 6-Member SIH & Hardware+AI Squad Ready';
    if (noteEl) noteEl.textContent = 'Your college team covers software, AI/ML, embedded hardware, and pitch strategy — ready for any national track.';
  } else if (hasIot && hasWeb) {
    if (titleEl) titleEl.textContent = 'Hybrid Hardware + Software Track Ready';
    if (noteEl) noteEl.textContent = 'Great balance for AgriTech, Clean Energy, and Smart Mobility IoT challenges. Pair with a 6-slide pitch outline.';
  } else if (hasAi && hasWeb) {
    if (titleEl) titleEl.textContent = 'Software & Edge-AI Track Ready';
    if (noteEl) noteEl.textContent = 'Strong for Software & AI challenges. Add an Embedded / IoT teammate for Hardware tracks or recruit via the Teams board.';
  } else if (hasIot) {
    if (titleEl) titleEl.textContent = 'Hardware Core — Needs Dashboard / Web Teammate';
    if (noteEl) noteEl.textContent = 'You have Embedded/IoT covered. Recruit a Frontend or Backend student from CSE/IT to complete your demo flow.';
  } else {
    if (titleEl) titleEl.textContent = 'Focused Starter Squad — Pick Scoped Software Track';
    if (noteEl) noteEl.textContent = 'Target Beginner or Intermediate Software statements or recruit complementary roles from the Student Builders Directory.';
  }
}

function matchProblemsForCampusSquad() {
  const roleSkills = {
    frontend: ['React', 'Flutter', 'UI/UX (Figma)'],
    backend: ['Python', 'FastAPI', 'Node.js'],
    aiml: ['OpenCV', 'TensorFlow/PyTorch', 'YOLOv8/v11'],
    iot: ['Embedded C/ESP32', 'IoT / Sensors', 'Signal Processing'],
    pitch: ['PostGIS / GIS']
  };
  const nextSkills = [];
  CAMPUS_SQUAD_ROLES.forEach((r) => {
    (roleSkills[r] || []).forEach((s) => {
      if (!nextSkills.includes(s)) nextSkills.push(s);
    });
  });
  state.studentProfile.skills = nextSkills.length ? nextSkills : ['Python', 'React'];
  state.studentProfile.teamSize = Math.min(6, Math.max(2, CAMPUS_SQUAD_ROLES.size + 1));
  const teamSel = document.getElementById('teamSizeSelect');
  if (teamSel) teamSel.value = String(state.studentProfile.teamSize >= 5 ? 6 : (state.studentProfile.teamSize >= 3 ? 4 : 2));
  renderSkillsPicker();
  switchView('matchmaker');
  runPersonalizationMatching();
  showToast('Applied your college squad roles to Skill Matchmaker');
}

// 6. Interactive Magnet Lines Vector Field Canvas
function initMagnetLinesCanvas() {
  const canvas = document.getElementById('magnetLinesCanvas');
  const host = document.getElementById('magnetLinesHost');
  if (!canvas || !host) return null;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let width = 0;
  let height = 0;
  let rafId = null;
  let isOffscreen = false;
  let isHomeActive = state.activeView === 'home';
  let pointerX = -9999;
  let pointerY = -9999;
  let pointerActive = false;
  let phase = 0;
  let needles = [];

  function buildGrid() {
    needles = [];
    const spacing = width < 640 ? 44 : 38;
    const cols = Math.ceil(width / spacing);
    const rows = Math.ceil(height / spacing);
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        needles.push({
          x: c * spacing + spacing * 0.5,
          y: r * spacing + spacing * 0.5,
          angle: 0
        });
      }
    }
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildGrid();
    draw(false);
  }

  if (supportsHoverPointer.matches) {
    host.addEventListener('pointermove', (e) => {
      const rect = host.getBoundingClientRect();
      pointerX = e.clientX - rect.left;
      pointerY = e.clientY - rect.top;
      pointerActive = true;
    }, { passive: true });
    host.addEventListener('pointerleave', () => {
      pointerActive = false;
    });
  }

  function draw(advance) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    if (advance) phase += 0.024;

    const dark = isDarkThemeActive();
    const baseRgb = dark ? '126, 224, 165' : '45, 74, 53';
    const halfLen = 7.5;

    for (let i = 0; i < needles.length; i++) {
      const n = needles[i];
      let targetAngle = Math.sin(phase + n.x * 0.012 + n.y * 0.012) * 0.65;
      let prox = 0;
      if (pointerActive) {
        const dx = pointerX - n.x;
        const dy = pointerY - n.y;
        const dist = Math.hypot(dx, dy);
        targetAngle = Math.atan2(dy, dx);
        prox = Math.max(0, 1 - dist / 240);
      }
      // Shortest-arc angle lerp
      let diff = targetAngle - n.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      n.angle += diff * (advance ? 0.14 : 1);

      const cos = Math.cos(n.angle) * (halfLen + prox * 3.5);
      const sin = Math.sin(n.angle) * (halfLen + prox * 3.5);
      const alpha = (dark ? 0.14 : 0.1) + prox * (dark ? 0.42 : 0.28);

      ctx.strokeStyle = `rgba(${baseRgb}, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.15 + prox * 0.65;
      ctx.beginPath();
      ctx.moveTo(n.x - cos, n.y - sin);
      ctx.lineTo(n.x + cos, n.y + sin);
      ctx.stroke();
    }
  }

  function shouldRun() {
    return !prefersReducedMotion.matches && !document.hidden && !isOffscreen && isHomeActive;
  }

  function tick() {
    rafId = null;
    if (!shouldRun()) return;
    draw(true);
    rafId = requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (shouldRun()) {
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      draw(false);
    }
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', syncLoop);
  prefersReducedMotion.addEventListener('change', syncLoop);

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver((entries) => {
      isOffscreen = !entries[0]?.isIntersecting;
      syncLoop();
    }, { threshold: 0.05 });
    obs.observe(host);
  }

  syncLoop();
  return {
    setActiveView(active) {
      isHomeActive = active;
      syncLoop();
    },
    setTheme() {
      draw(false);
    }
  };
}

// 7. Student Visibility Spotlight & Builders Directory
async function fetchStudentSpotlight() {
  try {
    const res = await fetch('/api/builders/spotlight');
    if (!res.ok) return;
    const data = await res.json();
    if (data.status === 'success') {
      state.studentBuilders = data.builders || [];
      state.buildersMeta = {
        community_notes_count: data.community_notes_count || 0,
        open_teams_count: data.open_teams_count || 0
      };
      const countEl = document.getElementById('buildersDirectoryCount');
      if (countEl) countEl.textContent = String(state.studentBuilders.length);
      updateHeroStudentStrip();
      renderStudentSpotlight();
      if (state.activeView === 'collaboration' && state.collabDirectoryMode === 'builders') {
        renderStudentBuildersDirectory();
      }
    }
  } catch (err) {
    console.warn('Could not load student spotlight:', err);
  }
}

function updateHeroStudentStrip() {
  const el = document.getElementById('heroStudentStripText');
  if (!el) return;
  const probCount = state.problems.length || 78;
  const builderCount = state.studentBuilders.length;
  const openTeams = state.buildersMeta.open_teams_count || state.collaborationPosts.filter(p => (p.status || 'open') !== 'closed').length;
  el.textContent = `${probCount} curated challenges • ${builderCount} visible student builders • ${openTeams} open team squads`;
}

function renderMyVisibilityBanner() {
  const pill = document.getElementById('myVisibilityStatusPill');
  const head = document.getElementById('myVisibilityHeadline');
  const sub = document.getElementById('myVisibilitySubtext');
  const btn = document.getElementById('visibilityActionBtn');
  const user = state.currentUser;

  if (!pill || !head || !sub) return;
  if (user) {
    const isVisible = user.show_in_directory !== false;
    pill.textContent = `${user.availability_status || 'Looking for Team'} • ${isVisible ? 'Visible in Directory' : 'Hidden'}`;
    head.textContent = `${user.full_name} — ${user.college || user.location || 'Student Builder'}`;
    sub.textContent = user.bio
      ? `${user.bio} (${state.stack.length} challenge${state.stack.length === 1 ? '' : 's'} stacked)`
      : `${(user.skills || []).slice(0, 5).join(', ')} • ${state.stack.length} challenge${state.stack.length === 1 ? '' : 's'} in your stack.`;
    if (btn) btn.textContent = 'Edit My Public Card';
  } else {
    pill.textContent = 'Student Visibility Spotlight';
    head.textContent = 'Showcase your builder profile to hackathon squads';
    sub.textContent = 'Sign in and set your skills, availability status, and GitHub portfolio so nearby teams can recruit you directly.';
    if (btn) btn.textContent = 'Configure Profile';
  }
}

function getBuilderInitials(name) {
  const parts = String(name || 'BF').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'BF').slice(0, 2).toUpperCase();
}

function renderBuilderCardHtml(b) {
  const avail = b.availability_status || 'Looking for Team';
  const availCls = avail.toLowerCase().includes('leading') ? 'leading' : (avail.toLowerCase().includes('solo') || avail.toLowerCase().includes('full') ? 'solo' : '');
  const skillsHtml = (b.skills || []).slice(0, 5).map(s => `<span class="f-skill-chip">${escapeHtml(s)}</span>`).join('');
  const safeGit = safeExternalUrl(b.github_url);
  const portfolioBtn = safeGit !== '#'
    ? `<a href="${escapeHtml(safeGit)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Portfolio ↗</a>`
    : `<button type="button" class="btn btn-outline btn-sm" onclick="switchView('collaboration')">View Squads →</button>`;
  const stageMeta = b.source_type === 'team_lead'
    ? `Leading ${escapeHtml(b.team_name || 'Hackathon Squad')}`
    : `${b.stacked_count || 0} stacked • Stage: ${escapeHtml(capitalize(b.active_stage || 'exploring'))}`;

  return `
    <article class="builder-spotlight-card glow-border-card">
      <div class="builder-card-head">
        <span class="builder-avatar-monogram" aria-hidden="true">${escapeHtml(getBuilderInitials(b.full_name))}</span>
        <div style="min-width:0; flex:1;">
          <h3 style="font-size:0.98rem; line-height:1.25; margin:0;">${escapeHtml(b.full_name)}</h3>
          <div style="font-size:0.75rem; color:var(--text-subtle); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            ${escapeHtml(b.college)} • ${escapeHtml(b.level)}
          </div>
        </div>
      </div>

      <span class="availability-pill ${availCls}">${escapeHtml(avail)}</span>

      <p style="font-size:0.81rem; color:var(--text-muted); line-height:1.5; flex:1; margin:0;">
        ${escapeHtml(b.bio || 'Actively exploring hackathon problem statements.')}
      </p>

      <div style="display:flex; flex-wrap:wrap; gap:0.32rem;">
        ${skillsHtml}
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; padding-top:0.6rem; border-top:1px solid var(--border-subtle); flex-wrap:wrap;">
        <span style="font-size:0.72rem; color:var(--text-subtle); font-family:var(--font-mono);">${stageMeta}</span>
        ${portfolioBtn}
      </div>
    </article>
  `;
}

function renderStudentSpotlight() {
  const grid = document.getElementById('homeStudentSpotlightGrid');
  if (!grid) return;
  if (!state.studentBuilders.length) {
    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:1.5rem; color:var(--text-subtle);">Be the first student builder to showcase your skills in the Spotlight.</div>`;
    return;
  }
  grid.innerHTML = state.studentBuilders.slice(0, 3).map(renderBuilderCardHtml).join('');
}

function renderStudentBuildersDirectory() {
  const grid = document.getElementById('studentBuildersGrid');
  if (!grid) return;
  const query = (document.getElementById('collabSkillFilter')?.value || '').trim().toLowerCase();
  const filtered = state.studentBuilders.filter((b) => {
    if (!query) return true;
    const corpus = `${b.full_name || ''} ${b.college || ''} ${b.level || ''} ${b.location || ''} ${b.availability_status || ''} ${b.bio || ''} ${(b.skills || []).join(' ')}`.toLowerCase();
    return corpus.includes(query);
  });
  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:2.5rem 1rem; color:var(--text-subtle);">No visible student builders match "${escapeHtml(query)}".</div>`;
    return;
  }
  grid.innerHTML = filtered.map(renderBuilderCardHtml).join('');
}

function setCollabDirectoryMode(mode) {
  state.collabDirectoryMode = mode === 'builders' ? 'builders' : 'teams';
  const teamsTab = document.getElementById('collabTabTeams');
  const buildersTab = document.getElementById('collabTabBuilders');
  const teamsGrid = document.getElementById('collabGrid');
  const buildersGrid = document.getElementById('studentBuildersGrid');
  const statusSelect = document.getElementById('collabStatusFilter');

  const isBuilders = state.collabDirectoryMode === 'builders';
  if (teamsTab) {
    teamsTab.classList.toggle('active', !isBuilders);
    teamsTab.setAttribute('aria-selected', isBuilders ? 'false' : 'true');
  }
  if (buildersTab) {
    buildersTab.classList.toggle('active', isBuilders);
    buildersTab.setAttribute('aria-selected', isBuilders ? 'true' : 'false');
  }
  if (teamsGrid) teamsGrid.hidden = isBuilders;
  if (buildersGrid) buildersGrid.hidden = !isBuilders;
  if (statusSelect) statusSelect.style.display = isBuilders ? 'none' : '';

  renderCollaborationView();
}

function renderCollaborationView() {
  if (state.collabDirectoryMode === 'builders') {
    renderStudentBuildersDirectory();
  } else {
    renderCollaborationGrid();
  }
}

function openStudentDirectoryInTeams() {
  switchView('collaboration');
  setCollabDirectoryMode('builders');
}

// ====================================================
// 8. GLOBAL QUICK COMMAND PALETTE (Cmd+K / Ctrl+K)
// ====================================================
let cmdPaletteItems = [];
let cmdPaletteActiveIndex = 0;

function openCommandPalette() {
  const introOverlay = document.getElementById('bfIntroOverlay');
  if (introOverlay && introOverlay.classList.contains('active')) {
    skipOpening3DIntro();
  }
  closeMobileMenu();
  if (typeof closeDynamicToolbar === 'function') closeDynamicToolbar();
  setHeroSuggestionsOpen(false);

  openModal('bfCommandPaletteModal');
  const input = document.getElementById('bfCmdInput');
  if (input) {
    input.value = '';
    requestAnimationFrame(() => input.focus());
  }
  cmdPaletteActiveIndex = 0;
  renderCommandPaletteList('');

  window.BuildersFirebase?.trackEvent('command_palette_open', {
    active_view: state.activeView || 'home'
  });
}

function closeCommandPalette() {
  closeModal('bfCommandPaletteModal');
}

function getCommandPaletteItems(rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const items = [];

  const navViews = [
    { id: 'view-home', group: 'Workspace Views', title: 'Home Overview', meta: 'Landing stage, 3D turntable & builder spotlight', kbd: 'View', keywords: 'home overview landing start', run: () => switchView('home') },
    { id: 'view-discovery', group: 'Workspace Views', title: 'Challenges Library', meta: `Explore ${state.problems.length || 78}+ curated hackathon briefs`, kbd: 'View', keywords: 'challenges discovery library browse problems', run: () => switchView('discovery') },
    { id: 'view-lab3d', group: 'Workspace Views', title: '3D Prototype Lab (10 Models)', meta: 'Interactive Three.js engineering models & wireframe mode', kbd: '3D', keywords: '3d lab prototype threejs cad wireframe models', run: () => switchView('lab3d') },
    { id: 'view-matchmaker', group: 'Workspace Views', title: 'Skill Matchmaker', meta: 'Weighted heuristic skill-fit scoring for your squad', kbd: 'Fit', keywords: 'matchmaker skills fit score recommend', run: () => switchView('matchmaker') },
    { id: 'view-stack', group: 'Workspace Views', title: 'My Problem Stack', meta: `${state.stack.length} stacked challenge${state.stack.length === 1 ? '' : 's'} • Kanban & roadmap export`, kbd: 'Stack', keywords: 'stack kanban shortlist sprint progress export', run: () => switchView('stack') },
    { id: 'view-hackathons', group: 'Workspace Views', title: 'Hackathons Radar', meta: `${state.hackathons.length} tracked events & IST deadlines`, kbd: 'Events', keywords: 'hackathons events deadlines radar calendar ics', run: () => switchView('hackathons') },
    { id: 'view-community', group: 'Workspace Views', title: 'Community Rooms', meta: 'Per-problem notes, dataset leads & student hints', kbd: 'Chat', keywords: 'community rooms chat hints datasets', run: () => switchView('community') },
    { id: 'view-collaboration', group: 'Workspace Views', title: 'Teams & Student Builders', meta: 'Recruit teammates or browse public builder cards', kbd: 'Teams', keywords: 'teams collaboration teammates builders directory', run: () => switchView('collaboration') }
  ];

  const isDark = isDarkThemeActive();
  const isFlashOn = document.body.classList.contains('flashlight-mode');
  const quickActions = [
    {
      id: 'act-theme',
      group: 'Quick Actions',
      title: isDark ? 'Switch to Vanilla Day Theme' : 'Switch to Moonstone Night Theme',
      meta: 'Toggle light and dark visual theme across BuildersFrame',
      kbd: 'Theme',
      keywords: 'theme dark light mode night day moonstone vanilla toggle',
      run: () => toggleTheme()
    },
    {
      id: 'act-flashlight',
      group: 'Quick Actions',
      title: isFlashOn ? 'Disable Landing Flashlight Mode' : 'Enable Landing Flashlight Mode',
      meta: 'Interactive optical torch beam on the landing stage',
      kbd: 'F',
      keywords: 'flashlight torch spotlight beam landing mode toggle',
      run: () => {
        if (state.activeView !== 'home') switchView('home');
        toggleFlashlightMode();
      }
    },
    {
      id: 'act-profile',
      group: 'Quick Actions',
      title: state.currentUser ? 'Edit Student Profile & Skills' : 'Sign In / Configure Student Profile',
      meta: state.currentUser ? `Signed in as ${state.currentUser.full_name}` : 'Save your skills, GitHub link, and public builder card',
      kbd: 'Profile',
      keywords: 'profile account skills github bio student settings',
      run: () => openProfileModalOrLogin()
    },
    {
      id: 'act-export-roadmap',
      group: 'Quick Actions',
      title: 'Export Stack Roadmap (.md)',
      meta: `Download Markdown sprint plan for ${state.stack.length} stacked challenge${state.stack.length === 1 ? '' : 's'}`,
      kbd: '.MD',
      keywords: 'export markdown roadmap stack sprint plan download',
      run: () => exportStackRoadmapMarkdown()
    },
    {
      id: 'act-submit',
      group: 'Quick Actions',
      title: 'Submit a Real-World Problem',
      meta: 'Open submission form for editorial moderation queue',
      kbd: 'Form',
      keywords: 'submit add new problem statement real world',
      run: () => { window.location.href = '/submit'; }
    },
    {
      id: 'act-sync',
      group: 'Quick Actions',
      title: 'Sync Challenge Catalog',
      meta: 'Import curated catalog or custom JSON challenge feed',
      kbd: 'Sync',
      keywords: 'sync catalog fetch import json feed',
      run: () => openFetchModal()
    }
  ];

  const labItems = (Array.isArray(LAB3D_MODELS) ? LAB3D_MODELS : []).map((m) => ({
    id: `lab3d-${m.key}`,
    group: '3D Prototype Lab (10 Models)',
    title: `${m.indexLabel} • ${m.title}`,
    meta: `${m.code} • ${m.domain}`,
    kbd: '3D',
    keywords: `3d lab model prototype ${m.key} ${m.code} ${m.title} ${m.domain} ${m.shortDesc} ${(m.subsystems || []).join(' ')}`,
    run: () => openLab3DModel(m.key)
  }));

  const matchesQuery = (entry) => {
    if (!q) return true;
    const hay = `${entry.title} ${entry.meta} ${entry.keywords || ''}`.toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  };

  items.push(...navViews.filter(matchesQuery));
  items.push(...quickActions.filter(matchesQuery));
  items.push(...labItems.filter(matchesQuery).slice(0, q ? 10 : 5));

  const problemSource = Array.isArray(state.problems) ? state.problems : [];
  let matchedProblems = [];
  if (!q) {
    matchedProblems = problemSource.slice(0, 4);
  } else {
    matchedProblems = problemSource.filter((p) => {
      const hay = `${p.code || ''} ${p.title || ''} ${p.domain || ''} ${p.organization || ''} ${p.affected_group || ''} ${(p.required_skills || []).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    }).slice(0, 8);
  }

  matchedProblems.forEach((p) => {
    items.push({
      id: `prob-${p.id}`,
      group: 'Live Catalog Challenges',
      title: p.title,
      meta: `${p.code || ''} • ${p.domain || ''} • ${p.difficulty || 'Intermediate'}`,
      kbd: p.code || 'Brief',
      run: () => openProblemDossier(p.id)
    });
  });

  return items;
}

function renderCommandPaletteList(rawQuery) {
  const listEl = document.getElementById('bfCmdList');
  const countEl = document.getElementById('bfCmdResultCount');
  const inputEl = document.getElementById('bfCmdInput');
  if (!listEl) return;

  cmdPaletteItems = getCommandPaletteItems(rawQuery);
  if (cmdPaletteActiveIndex >= cmdPaletteItems.length) {
    cmdPaletteActiveIndex = 0;
  }

  if (countEl) {
    countEl.textContent = `${cmdPaletteItems.length} result${cmdPaletteItems.length === 1 ? '' : 's'}`;
  }

  if (!cmdPaletteItems.length) {
    listEl.innerHTML = `
      <div class="bf-cmd-empty">
        No commands, 3D models, or challenges matching "<strong>${escapeHtml(rawQuery)}</strong>".
      </div>
    `;
    if (inputEl) inputEl.removeAttribute('aria-activedescendant');
    return;
  }

  let html = '';
  let lastGroup = '';
  cmdPaletteItems.forEach((item, idx) => {
    if (item.group !== lastGroup) {
      lastGroup = item.group;
      html += `<div class="bf-cmd-group-label" role="presentation">${escapeHtml(item.group)}</div>`;
    }
    const isActive = idx === cmdPaletteActiveIndex;
    html += `
      <button type="button"
              id="bfCmdOpt-${idx}"
              class="bf-cmd-item${isActive ? ' active' : ''}"
              role="option"
              aria-selected="${isActive ? 'true' : 'false'}"
              data-cmd-idx="${idx}"
              onmouseenter="setCommandPaletteActiveIndex(${idx})"
              onclick="executeCommandPaletteItem(${idx})">
        <span style="min-width:0; flex:1; text-align:left;">
          <span class="bf-cmd-item-title">${escapeHtml(item.title)}</span>
          <span class="bf-cmd-item-meta">${escapeHtml(item.meta)}</span>
        </span>
        ${item.kbd ? `<kbd class="bf-cmd-kbd">${escapeHtml(item.kbd)}</kbd>` : ''}
      </button>
    `;
  });

  listEl.innerHTML = html;
  if (inputEl) {
    inputEl.setAttribute('aria-activedescendant', `bfCmdOpt-${cmdPaletteActiveIndex}`);
  }
}

function setCommandPaletteActiveIndex(nextIdx, scrollIntoView = false) {
  if (!cmdPaletteItems.length) return;
  const total = cmdPaletteItems.length;
  cmdPaletteActiveIndex = ((nextIdx % total) + total) % total;
  const listEl = document.getElementById('bfCmdList');
  const inputEl = document.getElementById('bfCmdInput');
  if (!listEl) return;

  listEl.querySelectorAll('.bf-cmd-item').forEach((el) => {
    const isMatch = Number(el.dataset.cmdIdx) === cmdPaletteActiveIndex;
    el.classList.toggle('active', isMatch);
    el.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    if (isMatch && scrollIntoView) {
      el.scrollIntoView({ block: 'nearest' });
    }
  });
  if (inputEl) {
    inputEl.setAttribute('aria-activedescendant', `bfCmdOpt-${cmdPaletteActiveIndex}`);
  }
}

function handleCommandPaletteInput(val) {
  cmdPaletteActiveIndex = 0;
  renderCommandPaletteList(val);
}

function handleCommandPaletteKeydown(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    setCommandPaletteActiveIndex(cmdPaletteActiveIndex + 1, true);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    setCommandPaletteActiveIndex(cmdPaletteActiveIndex - 1, true);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    executeCommandPaletteItem(cmdPaletteActiveIndex);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeCommandPalette();
  }
}

function executeCommandPaletteItem(index) {
  const item = cmdPaletteItems[index];
  if (!item) return;
  const queryLen = (document.getElementById('bfCmdInput')?.value || '').trim().length;
  window.BuildersFirebase?.trackEvent('command_palette_select', {
    category: item.group,
    item_id: item.id,
    query_len: queryLen
  });
  closeCommandPalette();
  if (typeof item.run === 'function') {
    item.run();
  }
}

// ====================================================
// 9. MY STACK SPRINT READINESS & MARKDOWN EXPORT
// ====================================================
function renderStackSprintProgress() {
  const host = document.getElementById('stackSprintProgressCard');
  if (!host) return;

  const stackItems = Array.isArray(state.stack) ? state.stack : [];
  const total = stackItems.length;
  const counts = { exploring: 0, validating: 0, building: 0, accomplished: 0 };
  let doneSteps = 0;
  const stepsPerItem = STACK_CHECKLIST_ITEMS.length;

  stackItems.forEach((item) => {
    const st = (item.stage || 'exploring').toLowerCase();
    if (counts[st] !== undefined) counts[st]++;
    doneSteps += getChecklistProgress(item.checklist).done;
  });

  const totalSteps = total * stepsPerItem;
  const overallPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  if (total === 0) {
    host.innerHTML = `
      <div class="bf-stack-progress-head">
        <div>
          <h3 class="bf-stack-progress-title">Sprint Readiness Overview</h3>
          <p class="bf-stack-progress-subtitle">
            Shortlist 1–3 challenges to track your 5-step readiness checklist and export a clean Markdown team sprint roadmap.
          </p>
        </div>
        <div class="bf-stack-empty-cta">
          <button type="button" class="btn btn-primary btn-sm" onclick="switchView('matchmaker')">Run Matchmaker →</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="switchView('discovery')">Browse Challenges</button>
        </div>
      </div>
      <div class="bf-stack-progress-metrics">
        <span class="bf-stack-metric-pill"><strong>0</strong> Stacked Challenges</span>
        <span class="bf-stack-metric-pill"><strong>0%</strong> Checklist Readiness</span>
      </div>
      <div class="bf-stack-progress-track" role="progressbar" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100" aria-label="Overall stack readiness percentage">
        <div class="bf-stack-progress-fill" style="width:0%;"></div>
      </div>
    `;
    return;
  }

  host.innerHTML = `
    <div class="bf-stack-progress-head">
      <div>
        <h3 class="bf-stack-progress-title">Sprint Readiness Overview</h3>
        <p class="bf-stack-progress-subtitle">
          ${doneSteps} of ${totalSteps} readiness steps completed across ${total} stacked challenge${total === 1 ? '' : 's'}.
        </p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="exportStackRoadmapBtn" onclick="exportStackRoadmapMarkdown()">
        Export Stack Roadmap (.md)
      </button>
    </div>

    <div class="bf-stack-progress-metrics">
      <span class="bf-stack-metric-pill"><strong>${total}</strong> Stacked</span>
      <span class="bf-stack-metric-pill"><strong>${overallPct}%</strong> Checklist Ready (${doneSteps}/${totalSteps})</span>
      <span class="bf-stack-metric-pill"><strong>${counts.building + counts.accomplished}</strong> Active / Shipped</span>
    </div>

    <div class="bf-stack-progress-track" role="progressbar" aria-valuenow="${overallPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Overall stack readiness percentage">
      <div class="bf-stack-progress-fill" style="width:${overallPct}%;"></div>
    </div>

    <div class="bf-stack-stage-pills" aria-label="Stage distribution">
      <span class="bf-stack-stage-pill exploring">1. Exploring: ${counts.exploring}</span>
      <span class="bf-stack-stage-pill validating">2. Validating: ${counts.validating}</span>
      <span class="bf-stack-stage-pill building">3. Building: ${counts.building}</span>
      <span class="bf-stack-stage-pill accomplished">4. Accomplished: ${counts.accomplished}</span>
    </div>
  `;
}

function exportStackRoadmapMarkdown() {
  const stackItems = Array.isArray(state.stack) ? state.stack : [];
  if (!stackItems.length) {
    showToast('Add at least one challenge to My Stack before exporting a roadmap.', 'error');
    return;
  }

  const nowIso = new Date().toISOString();
  const dateStamp = nowIso.slice(0, 10);
  const counts = { exploring: 0, validating: 0, building: 0, accomplished: 0 };
  let doneSteps = 0;
  const totalSteps = stackItems.length * STACK_CHECKLIST_ITEMS.length;

  stackItems.forEach((item) => {
    const st = (item.stage || 'exploring').toLowerCase();
    if (counts[st] !== undefined) counts[st]++;
    doneSteps += getChecklistProgress(item.checklist).done;
  });
  const overallPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  const builderName = state.currentUser?.full_name || 'Student Builder Squad';
  const builderCollege = state.currentUser?.college || state.selectedLocation || 'College Workspace';
  const skillsStr = (state.studentProfile.skills || []).join(', ') || 'Unspecified';
  const aiProvenance = (window.BuildersFirebase && window.BuildersFirebase.isEnabled())
    ? 'Live Firebase AI Logic (Gemini) enabled alongside deterministic BuildersFrame weighted heuristic scoring'
    : 'Template-Guided BuildersFrame sprint scaffold & deterministic weighted heuristic scoring (offline/local mode)';

  const lines = [
    '# BuildersFrame Hackathon Sprint Roadmap',
    '',
    `- **Generated (UTC):** ${nowIso}`,
    `- **Builder / Team:** ${builderName} (${builderCollege})`,
    `- **Hub Location:** ${state.selectedLocation}`,
    `- **Squad Profile:** ${state.studentProfile.level} • Team of ${state.studentProfile.teamSize} • Core Skills: ${skillsStr}`,
    `- **Sprint Readiness:** **${overallPct}%** (${doneSteps}/${totalSteps} checklist steps complete across **${stackItems.length}** stacked challenges)`,
    '',
    '## Stage Distribution',
    '',
    '| Stage | Count |',
    '| :--- | :---: |',
    `| 1. Exploring | ${counts.exploring} |`,
    `| 2. Validating | ${counts.validating} |`,
    `| 3. Building | ${counts.building} |`,
    `| 4. Accomplished | ${counts.accomplished} |`,
    ''
  ];

  STACK_STAGES.forEach((stageDef) => {
    const itemsInStage = stackItems.filter((it) => (it.stage || 'exploring').toLowerCase() === stageDef.key);
    if (!itemsInStage.length) return;

    lines.push(`## ${stageDef.label} (${itemsInStage.length})`, '');
    itemsInStage.forEach((item) => {
      const prob = state.problems.find((p) => p.id === item.problem_id) || item;
      const prog = getChecklistProgress(item.checklist);
      const linkedHack = item.target_hackathon_id
        ? state.hackathons.find((h) => h.id === item.target_hackathon_id)
        : null;

      lines.push(`### [${prob.code || item.code || item.problem_id}] ${prob.title || item.title}`);
      lines.push(`- **Organization:** ${prob.organization || item.organization || 'Curated Catalog'}`);
      lines.push(`- **Domain:** ${prob.domain || 'General'} | **Category:** ${prob.category || 'Software'} | **Difficulty:** ${prob.difficulty || 'Intermediate'}`);
      if (Array.isArray(prob.required_skills) && prob.required_skills.length) {
        lines.push(`- **Required Skills:** ${prob.required_skills.join(', ')}`);
      }
      if (linkedHack) {
        const deadlineStr = linkedHack.registration_deadline || 'Check official portal';
        const safeUrl = safeExternalUrl(linkedHack.official_url);
        const urlPart = safeUrl !== '#' ? ` ([Official Link](${safeUrl}))` : '';
        lines.push(`- **Linked Target Hackathon:** ${linkedHack.name} — **Deadline:** ${deadlineStr} (${linkedHack.format || 'Hybrid'}, ${linkedHack.location || linkedHack.region || 'India'})${urlPart}`);
      }
      lines.push(`- **Readiness Progress:** ${prog.done}/${prog.total} (${prog.pct}%)`);
      lines.push('');
      lines.push('#### 5-Step Sprint Readiness Checklist');
      const chkObj = (item.checklist && typeof item.checklist === 'object') ? item.checklist : {};
      STACK_CHECKLIST_ITEMS.forEach((step) => {
        lines.push(`- [${chkObj[step.key] ? 'x' : ' '}] ${step.label}`);
      });
      if ((item.notes || '').trim()) {
        lines.push('', '#### Team Sprint Notes', '', item.notes.trim());
      }
      lines.push('');
    });
  });

  lines.push(
    '---',
    '',
    `**Planning Provenance:** ${aiProvenance}. Verify official hackathon rules and submission templates on the organizer portal before demo day.`
  );

  const mdContent = lines.join('\n');
  const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `buildersframe-stack-roadmap-${dateStamp}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  window.BuildersFirebase?.trackEvent('export_stack_roadmap', {
    stacked_count: stackItems.length,
    readiness_pct: overallPct
  });
  showToast(`Exported sprint roadmap (${stackItems.length} challenge${stackItems.length === 1 ? '' : 's'})`);
}

// ====================================================
// 10. LIVE SYSTEM HEALTH TELEMETRY TOOLTIP (/api/health)
// ====================================================
let cachedHealthTelemetry = null;

function formatUptimeBrief(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

function applyHealthTelemetryToFooterPill() {
  const pill = document.getElementById('bfFirebaseStatusPill');
  if (!pill || !cachedHealthTelemetry) return;

  const h = cachedHealthTelemetry;
  const dbState = h.db_ok ? `DB OK (${String(h.journal_mode || 'wal').toUpperCase()})` : 'DB Check Failed';
  const catalogPart = `${h.problems_count ?? state.problems.length} challenges, ${h.hackathons_count ?? state.hackathons.length} hackathons`;
  const uptimePart = `Uptime ${formatUptimeBrief(h.uptime_seconds)}`;
  const healthSummary = `${dbState} • Catalog: ${catalogPart} • ${uptimePart}`;

  pill.dataset.healthTooltip = healthSummary;
  const baseTitle = pill.dataset.baseTooltip || (
    window.BuildersFirebase?.isEnabled()
      ? 'Connected to Firebase Auth, Firestore, Storage, Analytics, Remote Config & AI Logic'
      : 'Local BuildersFrame Workspace (Firebase Ready)'
  );
  pill.title = `${baseTitle} • ${healthSummary}`;
}

async function fetchSystemHealthTelemetry() {
  try {
    const res = await fetch('/api/health', { credentials: 'same-origin' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && (data.status === 'ok' || data.db_ok !== undefined)) {
      cachedHealthTelemetry = data;
      applyHealthTelemetryToFooterPill();
    }
  } catch (err) {
    // Gracefully ignore when /api/health is unreachable
  }
}
