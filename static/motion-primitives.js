/**
 * BUILDERSFRAME — Motion Primitives Vanilla Runtime
 * Faithful zero-dependency port of github.com/ibelick/motion-primitives:
 *   - AnimatedBackground (enableHover spring pill)
 *   - TextLoop (3D rotateX + y + blur spring variants)
 *   - TextEffect — Fade (per-word staggered fade + rise)
 *   - InView & AnimatedGroup (IntersectionObserver once-reveal & stagger)
 *   - Carousel (multi-instance responsive spring slide + dots)
 *   - TransitionPanel (blur + Y-slide crossfade tabs)
 *   - Disclosure (accessible smooth grid-row accordion)
 *   - BorderTrail & InfiniteSlider (pure GPU CSS primitives)
 *   - MagneticButtons (subtle 4px fine-pointer magnetic pull)
 *   - StatCounters (viewport-aware requestAnimationFrame numeric counter)
 */
(function (global) {
  'use strict';

  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  function escapeText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // 1. AnimatedBackground (AnimatedTabsHover — spring bounce 0.2, 300ms)
  function initAnimatedBackgrounds(root = document) {
    root.querySelectorAll('[data-mp-animated-bg]').forEach((container) => {
      if (container.dataset.mpBgInit === '1') {
        if (typeof container._mpSyncBg === 'function') container._mpSyncBg();
        return;
      }
      container.dataset.mpBgInit = '1';

      let pill = container.querySelector(':scope > .mp-animated-bg-pill');
      if (!pill) {
        pill = document.createElement('span');
        pill.className = 'mp-animated-bg-pill';
        pill.setAttribute('aria-hidden', 'true');
        container.prepend(pill);
      }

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
          pill.style.opacity = '0';
        } else if (active) {
          movePillTo(active);
        } else {
          pill.style.opacity = '0';
        }
      };

      container._mpSyncBg = syncToActive;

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
        setTimeout(syncToActive, 24);
      });

      requestAnimationFrame(syncToActive);
      window.addEventListener('resize', syncToActive, { passive: true });
    });
  }

  // 2. TextLoop (Custom 3D rotateX: 90 -> 0 -> -90 + y: 20 -> 0 -> -20 + blur)
  function initTextLoops(root = document) {
    root.querySelectorAll('[data-mp-text-loop]').forEach((loopEl) => {
      if (loopEl.dataset.mpLoopInit === '1') return;
      loopEl.dataset.mpLoopInit = '1';

      const items = Array.from(loopEl.querySelectorAll('.mp-text-loop-item'));
      if (items.length < 2) return;
      let idx = 0;

      if (reducedMotionQuery.matches) {
        items.forEach((el, i) => el.classList.toggle('is-active', i === 0));
        return;
      }

      const intervalMs = Math.max(1600, Number(loopEl.dataset.mpLoopInterval) || 2400);
      setInterval(() => {
        if (document.hidden || loopEl.offsetParent === null) return;
        const prev = items[idx];
        idx = (idx + 1) % items.length;
        const next = items[idx];

        prev.classList.remove('is-active');
        prev.classList.add('is-exiting');
        next.classList.remove('is-exiting');
        void next.offsetWidth;
        next.classList.add('is-active');

        setTimeout(() => {
          prev.classList.remove('is-exiting');
        }, 480);
      }, intervalMs);
    });
  }

  // 3. TextEffect — Fade (per-word staggered fade + upward settle)
  function initTextFadeEffects(root = document) {
    root.querySelectorAll('[data-mp-text-fade]').forEach((el) => {
      if (el.dataset.mpTextSplit === '1') return;
      const raw = (el.textContent || '').trim();
      if (!raw) return;
      el.dataset.mpTextSplit = '1';
      const words = raw.split(/\s+/);
      el.innerHTML = words
        .map((word, idx) => `<span class="mp-text-word" style="--mp-word-delay:${Math.min(idx * 36, 420)}ms">${escapeText(word)}</span>`)
        .join(' ');
    });
  }

  // 4. InView & AnimatedGroup (IntersectionObserver once-reveal + per-child stagger)
  let sharedObserver = null;
  function getObserver() {
    if (sharedObserver) return sharedObserver;
    if (!('IntersectionObserver' in window)) return null;
    sharedObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('mp-visible');
          sharedObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -16px 0px' });
    return sharedObserver;
  }

  function initInViewAndGroups(root = document, { forceImmediate = false } = {}) {
    root.querySelectorAll('[data-mp-animated-group]').forEach((group) => {
      Array.from(group.children).forEach((child, idx) => {
        child.style.setProperty('--mp-group-delay', `${Math.min(idx * 55, 360)}ms`);
      });
    });

    const targets = root.querySelectorAll('[data-mp-in-view], [data-mp-animated-group], [data-mp-text-fade]');
    if (!targets.length) return;

    const obs = getObserver();
    targets.forEach((el) => {
      if (el.classList.contains('mp-visible')) return;
      if (reducedMotionQuery.matches || !obs) {
        el.classList.add('mp-visible');
        return;
      }
      if (forceImmediate) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.top < window.innerHeight * 0.96) {
          requestAnimationFrame(() => el.classList.add('mp-visible'));
          return;
        }
      }
      obs.observe(el);
    });
  }

  // 5. Multi-Instance Carousel Controller
  function getVisibleSlidesFor(carouselEl) {
    const maxDesktop = Number(carouselEl.dataset.mpCarouselCols) || 3;
    if (window.innerWidth <= 640) return 1;
    if (window.innerWidth <= 960) return Math.min(2, maxDesktop);
    return maxDesktop;
  }

  function renderCarousel(carouselEl) {
    if (!carouselEl) return;
    const track = carouselEl.querySelector('.mp-carousel-track');
    const dotsEl = carouselEl.querySelector('.mp-carousel-dots');
    if (!track) return;
    const slides = Array.from(track.querySelectorAll('.mp-carousel-slide'));
    if (!slides.length) return;

    const visible = getVisibleSlidesFor(carouselEl);
    const maxIdx = Math.max(0, slides.length - visible);
    const cur = Math.max(0, Math.min(maxIdx, Number(carouselEl.dataset.mpCarouselIdx || 0)));
    carouselEl.dataset.mpCarouselIdx = String(cur);

    const firstSlide = slides[0];
    const gapPx = parseFloat(getComputedStyle(track).gap || '15.2') || 15.2;
    const stepPx = firstSlide.getBoundingClientRect().width + gapPx;
    if (stepPx > 0) {
      track.style.transform = `translate3d(-${(cur * stepPx).toFixed(1)}px, 0, 0)`;
    }

    if (dotsEl) {
      const totalPos = maxIdx + 1;
      dotsEl.innerHTML = Array.from({ length: totalPos }, (_, i) => (
        `<button type="button" class="mp-carousel-dot ${i === cur ? 'active' : ''}" role="tab" aria-selected="${i === cur ? 'true' : 'false'}" aria-label="Show carousel slide ${i + 1}" data-mp-dot-idx="${i}"></button>`
      )).join('');
      dotsEl.querySelectorAll('.mp-carousel-dot').forEach((dot) => {
        dot.addEventListener('click', () => {
          carouselEl.dataset.mpCarouselIdx = dot.dataset.mpDotIdx || '0';
          renderCarousel(carouselEl);
        });
      });
    }
  }

  function initCarousels(root = document) {
    root.querySelectorAll('.mp-carousel-shell').forEach((carouselEl) => {
      renderCarousel(carouselEl);
      if (carouselEl.dataset.mpCarouselInit === '1') return;
      carouselEl.dataset.mpCarouselInit = '1';
      let timer = null;
      window.addEventListener('resize', () => {
        clearTimeout(timer);
        timer = setTimeout(() => renderCarousel(carouselEl), 120);
      }, { passive: true });
    });
  }

  function stepCarouselById(carouselId, delta) {
    const carouselEl = document.getElementById(carouselId);
    if (!carouselEl) return;
    const slides = carouselEl.querySelectorAll('.mp-carousel-slide');
    const maxIdx = Math.max(0, slides.length - getVisibleSlidesFor(carouselEl));
    let next = Number(carouselEl.dataset.mpCarouselIdx || 0) + Number(delta || 0);
    if (next < 0) next = maxIdx;
    if (next > maxIdx) next = 0;
    carouselEl.dataset.mpCarouselIdx = String(next);
    renderCarousel(carouselEl);
  }

  // 6. Disclosure Toggle (Accessible smooth grid-row accordion)
  function toggleDisclosureItem(triggerBtn) {
    const item = triggerBtn && triggerBtn.closest('.mp-disclosure-item');
    if (!item) return;
    const nextOpen = !item.classList.contains('open');
    item.classList.toggle('open', nextOpen);
    triggerBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
  }

  // 7. Generic TransitionPanel Switcher
  function selectTransitionPanel(panelId, idx) {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    const safeIdx = Math.max(0, Number(idx) || 0);
    panel.querySelectorAll('[data-mp-panel-tab]').forEach((btn) => {
      const active = Number(btn.dataset.mpPanelTab) === safeIdx;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panel.querySelectorAll('[data-mp-panel-pane]').forEach((pane) => {
      const active = Number(pane.dataset.mpPanelPane) === safeIdx;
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

  // 8. MorphingDialog (FLIP Spring Image + Text Expansion)
  const MORPHING_DIALOG_DATA = {
    agri_energy: {
      title: 'Agriculture & Microgrids',
      subtitle: 'AGRITECH + RENEWABLE ENERGY • SIH1601 • SIH1804',
      img: '/images/domain-agri-energy.svg?v=20261209m',
      alt: 'Isometric smart agriculture greenhouse and solar microgrid blueprint',
      desc: 'Build field-ready precision farming and decentralized solar microgrid solutions designed for rural bandwidth and intermittent power constraints.',
      descSecondary: 'Mapped directly to verified Smart India Hackathon problem statements including Crop Pest Advisory Drones (SIH1601) and Hybrid Solar-Wind Forecasting (SIH1804).',
      tags: ['SIH1601 • Agri Drone', 'SIH1804 • Microgrid', 'Edge CV + LoRaWAN', 'Hardware + Software'],
      primaryLabel: 'Explore AgriTech Challenges →',
      primaryAction: () => { if (typeof global.jumpToDomain === 'function') global.jumpToDomain('Smart Agriculture'); },
      secondaryLabel: 'Inspect Agri Drone in 3D Lab',
      secondaryAction: () => { if (typeof global.openLab3DModel === 'function') global.openLab3DModel('agri_drone'); }
    },
    health_mobility: {
      title: 'Biomedical & Mobility',
      subtitle: 'HEALTHCARE + AUTONOMY • SH2501 • SH2502 • SIH1710',
      img: '/images/domain-health-mobility.svg?v=20261209m',
      alt: 'Isometric healthcare diagnostic telemetry, mobility route network, and security shield',
      desc: 'Engineer clinical-grade embedded telemetry, assistive EEG brain-computer interfaces, and GPS-denied autonomous indoor rovers for campus labs and hospitals.',
      descSecondary: 'Includes working 3D CAD subsystems for the EEG BCI Headset (SH2501), LiDAR SLAM Rover (SH2502), and Vaccine Cold-Chain Telemetry Pod (SIH1710).',
      tags: ['SH2501 • EEG BCI', 'SH2502 • SLAM Rover', 'SIH1710 • Cold-Chain', 'Signal Processing'],
      primaryLabel: 'Explore Healthcare Challenges →',
      primaryAction: () => { if (typeof global.jumpToDomain === 'function') global.jumpToDomain('Healthcare & Biomedical'); },
      secondaryLabel: 'Inspect EEG BCI in 3D Lab',
      secondaryAction: () => { if (typeof global.openLab3DModel === 'function') global.openLab3DModel('eeg_bci'); }
    },
    disaster_stem: {
      title: 'Disaster, Water & STEM',
      subtitle: 'RESILIENCE + ACCESSIBLE EDTECH • SIH26192 • SH2503 • BF311',
      img: '/images/domain-edu-disaster.svg?v=20261209m',
      alt: 'Isometric aerial disaster mapping drone, clean water sensor, and offline STEM node',
      desc: 'Prototype rapid-response flood mapping pipelines, acoustic municipal water-leak detectors, and tactile STEM kits that work completely offline in underserved districts.',
      descSecondary: 'Every challenge includes realistic sensor constraints, judge evaluation criteria, and an interactive 3D architecture preview.',
      tags: ['SIH26192 • Flood Map', 'SH2503 • Leak Sensor', 'BF311 • Tactile STEM', 'Offline-First'],
      primaryLabel: 'Explore Disaster Challenges →',
      primaryAction: () => { if (typeof global.jumpToDomain === 'function') global.jumpToDomain('Disaster Management'); },
      secondaryLabel: 'Inspect Flood Map in 3D Lab',
      secondaryAction: () => { if (typeof global.openLab3DModel === 'function') global.openLab3DModel('flood_drone_map'); }
    },
    student_builders: {
      title: 'Student Builders Spotlight',
      subtitle: 'CAMPUS VISIBILITY • TEAM DISCOVERY • PORTFOLIO PROOF',
      img: '/images/student-builders-lab.svg?v=20261209m',
      alt: 'Student hackathon team collaborating around a 3D holographic workbench',
      desc: 'Publish your builder profile with verified skills, college hub, GitHub portfolio, and availability so multidisciplinary teammates can discover you before registration closes.',
      descSecondary: 'Balance hardware, ML, backend, and UI roles using the Campus Squad Role Balance checker, then save shortlisted problem statements straight into your Kanban stack.',
      tags: ['Public Builder Card', 'Role Balance Checker', 'GitHub Links', 'Privacy-Safe (No Email)'],
      primaryLabel: 'View Student Spotlight →',
      primaryAction: () => {
        const el = document.getElementById('studentSpotlightSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      secondaryLabel: 'Open Team Matcher',
      secondaryAction: () => { if (typeof global.switchView === 'function') global.switchView('collaboration'); }
    }
  };

  let activeMorphTrigger = null;
  let activeMorphData = null;

  function openMorphingDialog(triggerEl, key) {
    const data = MORPHING_DIALOG_DATA[key];
    const backdrop = document.getElementById('bfMorphDialogBackdrop');
    const dialog = document.getElementById('bfMorphDialogContent');
    if (!data || !backdrop || !dialog) return;

    activeMorphTrigger = triggerEl || null;
    activeMorphData = data;

    const imgEl = document.getElementById('bfMorphImg');
    const titleEl = document.getElementById('bfMorphTitle');
    const subEl = document.getElementById('bfMorphSubtitle');
    const descEl = document.getElementById('bfMorphDesc');
    const desc2El = document.getElementById('bfMorphDescSecondary');
    const tagsEl = document.getElementById('bfMorphTags');
    const primaryBtn = document.getElementById('bfMorphPrimaryBtn');
    const secondaryBtn = document.getElementById('bfMorphSecondaryBtn');

    if (imgEl) { imgEl.src = data.img; imgEl.alt = data.alt; }
    if (titleEl) titleEl.textContent = data.title;
    if (subEl) subEl.textContent = data.subtitle;
    if (descEl) descEl.textContent = data.desc;
    if (desc2El) desc2El.textContent = data.descSecondary;
    if (tagsEl) {
      tagsEl.innerHTML = data.tags.map((t) => `<span class="lab3d-subsystem-pill">${escapeText(t)}</span>`).join('');
    }
    if (primaryBtn) {
      primaryBtn.textContent = data.primaryLabel;
      primaryBtn.onclick = () => {
        closeMorphingDialog({ immediate: true });
        if (typeof data.primaryAction === 'function') data.primaryAction();
      };
    }
    if (secondaryBtn) {
      secondaryBtn.textContent = data.secondaryLabel;
      secondaryBtn.onclick = () => {
        closeMorphingDialog({ immediate: true });
        if (typeof data.secondaryAction === 'function') data.secondaryAction();
      };
    }

    const fromRect = triggerEl ? triggerEl.getBoundingClientRect() : null;
    backdrop.setAttribute('aria-hidden', 'false');
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';

    if (fromRect && !reducedMotionQuery.matches) {
      const toRect = dialog.getBoundingClientRect();
      const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      const sx = Math.max(0.28, Math.min(1, fromRect.width / Math.max(1, toRect.width)));
      const sy = Math.max(0.28, Math.min(1, fromRect.height / Math.max(1, toRect.height)));

      dialog.style.transition = 'none';
      dialog.style.borderRadius = '12px';
      dialog.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      dialog.style.opacity = '0.68';
      void dialog.offsetWidth;

      dialog.style.transition = 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease';
      dialog.style.borderRadius = '24px';
      dialog.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
      dialog.style.opacity = '1';
    } else {
      dialog.style.transition = '';
      dialog.style.transform = '';
      dialog.style.opacity = '1';
      dialog.style.borderRadius = '24px';
    }

    const closeBtn = document.getElementById('bfMorphCloseBtn');
    if (closeBtn) setTimeout(() => closeBtn.focus({ preventScroll: true }), 40);
  }

  function closeMorphingDialog({ immediate = false } = {}) {
    const backdrop = document.getElementById('bfMorphDialogBackdrop');
    const dialog = document.getElementById('bfMorphDialogContent');
    if (!backdrop || !backdrop.classList.contains('open')) return;

    const finishClose = () => {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
      if (dialog) {
        dialog.style.transition = '';
        dialog.style.transform = '';
        dialog.style.opacity = '';
        dialog.style.borderRadius = '';
      }
      document.body.style.overflow = '';
      if (activeMorphTrigger && typeof activeMorphTrigger.focus === 'function' && !immediate) {
        activeMorphTrigger.focus({ preventScroll: true });
      }
      activeMorphTrigger = null;
      activeMorphData = null;
    };

    if (immediate || reducedMotionQuery.matches || !dialog || !activeMorphTrigger) {
      finishClose();
      return;
    }

    const fromRect = activeMorphTrigger.getBoundingClientRect();
    const toRect = dialog.getBoundingClientRect();
    if (fromRect.width > 0 && toRect.width > 0) {
      const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      const sx = Math.max(0.28, Math.min(1, fromRect.width / toRect.width));
      const sy = Math.max(0.28, Math.min(1, fromRect.height / toRect.height));
      dialog.style.transition = 'transform 220ms cubic-bezier(0.4, 0, 0.2, 1), border-radius 220ms ease, opacity 190ms ease';
      dialog.style.borderRadius = '12px';
      dialog.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      dialog.style.opacity = '0';
      setTimeout(finishClose, 210);
    } else {
      finishClose();
    }
  }

  function initMorphingDialogListeners() {
    const backdrop = document.getElementById('bfMorphDialogBackdrop');
    if (!backdrop || backdrop.dataset.mpMorphInit === '1') return;
    backdrop.dataset.mpMorphInit = '1';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeMorphingDialog();
    });
  }

  // 9. Apple-Style Magnification Dock (Cosine Pointer Proximity Scaling)
  function initAppleStyleDock() {
    const dock = document.getElementById('bfAppleDock');
    if (!dock || dock.dataset.mpDockInit === '1') return;
    dock.dataset.mpDockInit = '1';

    const supportsFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (!supportsFinePointer || reducedMotionQuery.matches) return;

    const items = Array.from(dock.querySelectorAll('.bf-dock-item'));
    const BASE = 40;
    const MAX = 56;
    const RADIUS = 128;

    const resetItems = () => {
      items.forEach((item) => {
        item.style.width = `${BASE}px`;
        item.style.height = `${BASE}px`;
        item.style.transform = 'translate3d(0, 0, 0)';
      });
    };

    dock.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || window.innerWidth <= 720) return;
      const mouseX = e.clientX;
      items.forEach((item) => {
        const rect = item.getBoundingClientRect();
        if (rect.width === 0) return;
        const centerX = rect.left + rect.width / 2;
        const dist = Math.abs(mouseX - centerX);
        if (dist < RADIUS) {
          const factor = Math.cos((dist / RADIUS) * (Math.PI / 2));
          const size = BASE + (MAX - BASE) * (factor * factor);
          const lift = -6 * factor;
          item.style.width = `${size.toFixed(1)}px`;
          item.style.height = `${size.toFixed(1)}px`;
          item.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0)`;
        } else {
          item.style.width = `${BASE}px`;
          item.style.height = `${BASE}px`;
          item.style.transform = 'translate3d(0, 0, 0)';
        }
      });
    });

    dock.addEventListener('pointerleave', resetItems);
  }

  // 10. Dynamic Expandable Toolbar (ToolbarDynamic + useClickOutside)
  function openDynamicToolbar() {
    const tb = document.getElementById('bfDynamicToolbar');
    if (!tb) return;
    tb.classList.add('open');
    const input = document.getElementById('bfDynamicToolbarInput');
    if (input) setTimeout(() => input.focus({ preventScroll: true }), 80);
  }

  function closeDynamicToolbar() {
    const tb = document.getElementById('bfDynamicToolbar');
    if (!tb || !tb.classList.contains('open')) return;
    tb.classList.remove('open');
  }

  function handleDynamicToolbarSearch(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('bfDynamicToolbarInput');
    const query = input ? input.value.trim() : '';
    if (typeof global.switchView === 'function') {
      global.switchView('discovery');
    }
    const mainSearch = document.getElementById('problemSearchInput');
    if (mainSearch) {
      mainSearch.value = query;
      if (typeof global.applyFilters === 'function') {
        global.applyFilters();
      }
    }
    closeDynamicToolbar();
  }

  function toggleFloatingDockCollapsed(forceCollapse) {
    const dockShell = document.getElementById('bfFloatingDockShell');
    const restoreBtn = document.getElementById('bfDockRestoreBtn');
    if (!dockShell) return;
    const nextCollapsed = typeof forceCollapse === 'boolean'
      ? forceCollapse
      : !dockShell.classList.contains('dock-collapsed');
    dockShell.classList.toggle('dock-collapsed', nextCollapsed);
    if (restoreBtn) restoreBtn.classList.toggle('visible', nextCollapsed);
    if (nextCollapsed) closeDynamicToolbar();
    try {
      localStorage.setItem('bf_dock_collapsed', nextCollapsed ? '1' : '0');
    } catch (e) {}
  }

  function initDynamicToolbar() {
    const tb = document.getElementById('bfDynamicToolbar');
    if (!tb || tb.dataset.mpToolbarInit === '1') return;
    tb.dataset.mpToolbarInit = '1';

    try {
      if (localStorage.getItem('bf_dock_collapsed') === '1') {
        toggleFloatingDockCollapsed(true);
      }
    } catch (e) {}

    document.addEventListener('pointerdown', (e) => {
      if (tb.classList.contains('open') && !tb.contains(e.target)) {
        closeDynamicToolbar();
      }
    });
    const input = document.getElementById('bfDynamicToolbarInput');
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closeDynamicToolbar();
        }
      });
    }
  }

  // 11. Magnetic Button Pull (Subtle 4px pointer-follow attraction on fine pointers)
  function initMagneticButtons(root = document) {
    const supportsFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (!supportsFinePointer || reducedMotionQuery.matches) return;

    const scope = root || document;
    const targets = scope.querySelectorAll('.glow-cta-btn, .bf-mode-switch, .mp-morph-plus-btn');
    const MAX_PULL = 4;

    targets.forEach((el) => {
      if (el.dataset.mpMagneticInit === '1') return;
      el.dataset.mpMagneticInit = '1';
      el.classList.add('bf-magnetic-ready');

      const resetPull = () => {
        el.classList.remove('is-magnet-hover');
        el.style.setProperty('--mag-x', '0px');
        el.style.setProperty('--mag-y', '0px');
      };

      const onPointerMove = (e) => {
        if (e.pointerType !== 'mouse' || reducedMotionQuery.matches) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / (rect.width / 2)));
        const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / (rect.height / 2)));
        el.classList.add('is-magnet-hover');
        el.style.setProperty('--mag-x', `${(nx * MAX_PULL).toFixed(2)}px`);
        el.style.setProperty('--mag-y', `${(ny * MAX_PULL).toFixed(2)}px`);
      };

      el.addEventListener('pointermove', onPointerMove, { passive: true });
      el.addEventListener('pointerleave', resetPull, { passive: true });
      el.addEventListener('pointercancel', resetPull, { passive: true });
      el.addEventListener('blur', resetPull, { passive: true });

      if (el.classList.contains('mp-morph-plus-btn')) {
        const parentCard = el.closest('.visual-cue-card');
        if (parentCard) {
          parentCard.addEventListener('pointerleave', resetPull, { passive: true });
        }
      }
    });
  }

  // 12. Smooth Number Counter (Viewport-triggered rAF counter for hero/home metrics)
  let counterObserver = null;

  function parseCounterSpec(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || trimmed === '—' || trimmed === '-') return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
    const match = trimmed.match(/^([^\d+-]*)([+-]?\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!match) return null;
    const rawNum = match[2];
    const target = parseFloat(rawNum.replace(/,/g, ''));
    if (Number.isNaN(target)) return null;
    const decPart = rawNum.split('.')[1];
    return {
      prefix: match[1] || '',
      target,
      decimals: decPart ? decPart.length : 0,
      useGrouping: rawNum.includes(','),
      suffix: match[3] || ''
    };
  }

  function formatCounterValue(val, spec) {
    const fixed = spec.decimals > 0 ? Number(val.toFixed(spec.decimals)) : Math.round(val);
    const numStr = spec.useGrouping
      ? fixed.toLocaleString('en-US', {
          minimumFractionDigits: spec.decimals,
          maximumFractionDigits: spec.decimals
        })
      : (spec.decimals > 0 ? fixed.toFixed(spec.decimals) : String(fixed));
    return `${spec.prefix}${numStr}${spec.suffix}`;
  }

  function runStatCounterAnimation(el, spec) {
    if (!el || !spec) return;
    if (el._mpCounterRaf) {
      cancelAnimationFrame(el._mpCounterRaf);
      el._mpCounterRaf = null;
    }

    el.classList.add('bf-stat-counting');
    const prevRaw = el.dataset.mpCounterVal;
    const fromVal = prevRaw !== undefined && prevRaw !== '' && !Number.isNaN(Number(prevRaw))
      ? Number(prevRaw)
      : 0;
    const toVal = spec.target;

    if (reducedMotionQuery.matches || document.hidden || fromVal === toVal) {
      el._mpCounterAnimating = true;
      el.textContent = formatCounterValue(toVal, spec);
      el._mpCounterAnimating = false;
      el.dataset.mpCounterVal = String(toVal);
      el.dataset.mpCounterTarget = String(toVal);
      return;
    }

    const duration = 660;
    const startTime = performance.now();
    el.dataset.mpCounterTarget = String(toVal);

    const step = (now) => {
      if (document.hidden || reducedMotionQuery.matches) {
        el._mpCounterAnimating = true;
        el.textContent = formatCounterValue(toVal, spec);
        el._mpCounterAnimating = false;
        el.dataset.mpCounterVal = String(toVal);
        el._mpCounterRaf = null;
        return;
      }
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = fromVal + (toVal - fromVal) * eased;

      el._mpCounterAnimating = true;
      el.textContent = formatCounterValue(current, spec);
      el._mpCounterAnimating = false;

      if (progress < 1) {
        el._mpCounterRaf = requestAnimationFrame(step);
      } else {
        el._mpCounterAnimating = true;
        el.textContent = formatCounterValue(toVal, spec);
        el._mpCounterAnimating = false;
        el.dataset.mpCounterVal = String(toVal);
        el._mpCounterRaf = null;
      }
    };

    el._mpCounterRaf = requestAnimationFrame(step);
  }

  function getCounterObserver() {
    if (counterObserver) return counterObserver;
    if (!('IntersectionObserver' in window)) return null;
    counterObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.dataset.mpCounterVisible = '1';
        const spec = el._mpPendingCounterSpec || parseCounterSpec(el.dataset.mpCounter || el.textContent);
        if (spec) {
          el._mpPendingCounterSpec = null;
          runStatCounterAnimation(el, spec);
        }
        counterObserver.unobserve(el);
      });
    }, { threshold: 0.15 });
    return counterObserver;
  }

  function scheduleStatCounter(el) {
    const spec = parseCounterSpec(el.dataset.mpCounter || el.textContent);
    if (!spec) return;
    if (el.dataset.mpCounterTarget === String(spec.target) && el.dataset.mpCounterVal === String(spec.target)) {
      return;
    }

    const obs = getCounterObserver();
    const rect = el.getBoundingClientRect();
    const inViewport = rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0;

    if (reducedMotionQuery.matches || !obs || el.dataset.mpCounterVisible === '1' || inViewport) {
      el.dataset.mpCounterVisible = '1';
      el._mpPendingCounterSpec = null;
      runStatCounterAnimation(el, spec);
    } else {
      el._mpPendingCounterSpec = spec;
      obs.observe(el);
    }
  }

  function animateStatCounters(root = document) {
    const scope = root || document;
    const selector = '#statNumberProblems, #statNumberHackathons, #statNumberStack, [data-domain-count], [data-mp-counter], .bf-stat-counter';
    const counters = scope.querySelectorAll(selector);
    if (!counters.length) return;

    counters.forEach((el) => {
      if (el.dataset.mpCounterInit !== '1') {
        el.dataset.mpCounterInit = '1';
        if (typeof MutationObserver !== 'undefined') {
          const mo = new MutationObserver(() => {
            if (el._mpCounterAnimating) return;
            scheduleStatCounter(el);
          });
          mo.observe(el, { childList: true, characterData: true, subtree: true });
        }
      }
      scheduleStatCounter(el);
    });
  }

  function refresh(root = document) {
    const scope = root || document;
    initTextFadeEffects(scope);
    initAnimatedBackgrounds(scope);
    initTextLoops(scope);
    initInViewAndGroups(scope, { forceImmediate: scope !== document });
    initCarousels(scope);
    initMorphingDialogListeners();
    initAppleStyleDock();
    initDynamicToolbar();
    initMagneticButtons(scope);
    animateStatCounters(scope);
  }

  // Global helpers for inline onclick handlers across every page
  global.toggleDisclosureItem = toggleDisclosureItem;
  global.mpStepCarousel = stepCarouselById;
  global.mpSelectTransitionPanel = selectTransitionPanel;
  global.openMorphingDialog = openMorphingDialog;
  global.closeMorphingDialog = closeMorphingDialog;
  global.openDynamicToolbar = openDynamicToolbar;
  global.closeDynamicToolbar = closeDynamicToolbar;
  global.handleDynamicToolbarSearch = handleDynamicToolbarSearch;
  global.toggleFloatingDockCollapsed = toggleFloatingDockCollapsed;
  global.initMagneticButtons = initMagneticButtons;
  global.animateStatCounters = animateStatCounters;
  global.BuildersMotionPrimitives = {
    init: () => refresh(document),
    refresh,
    renderCarousel,
    stepCarouselById,
    toggleDisclosureItem,
    selectTransitionPanel,
    openMorphingDialog,
    closeMorphingDialog,
    openDynamicToolbar,
    closeDynamicToolbar,
    initMagneticButtons,
    animateStatCounters
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => refresh(document));
  } else {
    refresh(document);
  }
})(window);
