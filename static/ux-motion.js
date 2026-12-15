/* BuildersFrame UX motion layer — ten small, GPU-only behaviours (transform / opacity / filter / clip-path).
   1 Pulse-to-confirm · 2 Expand the same element · 3 Blur cross-fade icons · 4 Rubber-band edges · 5 Mask reveals
   6 Stage the focus · 7 Frequency of use · 8 Fitts (CSS) · 9 Hick (5 + More) · 10 Doherty (<400 ms feedback) */
(function () {
  'use strict';
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return null; }

  /* 1 ── pulse to confirm success */
  function pulse(el) {
    if (!el || RM) return;
    el.classList.remove('bf-pulse'); void el.offsetWidth; el.classList.add('bf-pulse');
    setTimeout(function () { el.classList.remove('bf-pulse'); }, 700);
  }
  var lastTarget = null;
  document.addEventListener('pointerdown', function (e) { lastTarget = e.target.closest && e.target.closest('button,a,.card,[role=button]'); }, true);
  var toast = $('#toast');
  if (toast) new MutationObserver(function () {
    var txt = (toast.textContent || '').toLowerCase();
    if (/(saved|accomplished|moved|added|sent|verified|synced|copied|done)/.test(txt)) { pulse(toast); pulse(lastTarget); }
  }).observe(toast, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  var sc = $('#stackCount');
  if (sc) new MutationObserver(function () { pulse(sc); }).observe(sc, { childList: true, characterData: true, subtree: true });

  /* 3 ── cross-fade swapped icons/labels with blur (ghost of the old content fades out while new fades in) */
  function watchSwap(el) {
    if (!el || RM) return;
    var prev = el.innerHTML, ignore = false, mo;
    mo = new MutationObserver(function () {
      if (ignore) return;
      var oldGhost = el.querySelector('.bf-ghost');
      if (oldGhost) { ignore = true; oldGhost.remove(); mo.takeRecords(); ignore = false; }
      var now = el.innerHTML; if (now === prev) return;
      var g = document.createElement('span'); g.className = 'bf-ghost'; g.innerHTML = prev; g.setAttribute('aria-hidden', 'true');
      ignore = true;
      el.style.position = el.style.position || 'relative'; el.appendChild(g);
      el.classList.add('bf-swap-in');
      mo.takeRecords();
      ignore = false;
      prev = now;
      setTimeout(function () {
        ignore = true;
        if (g.parentNode) g.remove();
        el.classList.remove('bf-swap-in');
        mo.takeRecords();
        prev = el.innerHTML;
        ignore = false;
      }, 320);
    });
    mo.observe(el, { childList: true, characterData: true });
  }
  watchSwap($('#skyToggle'));

  /* 4 ── rubber band past the edge */
  function rubber(el, axis) {
    if (!el || RM) return;
    var off = 0, t = null, hor = axis === 'x', start = 0;
    function atEdge(dir) {
      var pos = hor ? el.scrollLeft : el.scrollTop, max = hor ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
      return (dir < 0 && pos <= 0) || (dir > 0 && pos >= max - 1);
    }
    function set(v, spring) {
      off = v; el.style.transition = spring ? 'translate .55s cubic-bezier(.2,1.5,.35,1)' : 'none';
      el.style.translate = v ? (hor ? v + 'px 0' : '0 ' + v + 'px') : 'none';
    }
    function release() { set(0, true); }
    el.addEventListener('wheel', function (e) {
      var d = hor ? (e.deltaX || (e.shiftKey ? e.deltaY : 0)) : e.deltaY;
      if (!d || !atEdge(d)) return;
      set(Math.max(-70, Math.min(70, off - d * .22 * (1 - Math.abs(off) / 90)))); clearTimeout(t); t = setTimeout(release, 90);
    }, { passive: true });
    el.addEventListener('touchstart', function (e) { start = hor ? e.touches[0].clientX : e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      var cur = hor ? e.touches[0].clientX : e.touches[0].clientY, d = start - cur;
      if (atEdge(d)) set(Math.max(-80, Math.min(80, -d * .35 * (1 - Math.abs(off) / 110))));
    }, { passive: true });
    el.addEventListener('touchend', release, { passive: true });
  }
  rubber($('#dock'), 'x'); rubber($('#palList'), 'y'); rubber($('#dBody'), 'y');

  /* 5 ── reveal with masks (clip-path wipes, one-shot, viewport-aware + route-change + failsafe sweep) */
  var mrIo = (!RM && 'IntersectionObserver' in window) ? new IntersectionObserver(function (es) {
    es.forEach(function (en) {
      if (en.isIntersecting) {
        en.target.classList.add('in');
        mrIo.unobserve(en.target);
      }
    });
  }, { threshold: 0.01 }) : null;
  var mrSweepTimer = null;

  function sweepVisibleMasks() {
    $$('.view:not([hidden]) .mask-reveal:not(.in)').forEach(function (el) {
      var r = el.getBoundingClientRect();
      var inView = r.width > 0 && r.height > 0 && r.top < (window.innerHeight || 800) * 1.25 && r.bottom > -120;
      if (inView || el.closest('.hero') || el.classList.contains('vhead')) {
        el.classList.add('in');
        if (mrIo) mrIo.unobserve(el);
      }
    });
  }

  function maskReveal(isRouteChange) {
    var els = $$('.hero .eyebrow, .hero .lede, .hero .search, .hero .stats, .vhead, .beat');
    var vh = window.innerHeight || 800;
    els.forEach(function (el, i) {
      el.classList.add('mask-reveal');
      if (el.classList.contains('vhead')) {
        el.style.setProperty('--md', '0ms');
      } else if (!el.style.getPropertyValue('--md')) {
        el.style.setProperty('--md', (i % 4) * 90 + 'ms');
      }
      if (el.classList.contains('in')) return;
      var view = el.closest('.view');
      var viewVisible = !view || !view.hidden;
      if (el.classList.contains('vhead') && viewVisible) {
        el.classList.add('in');
        if (mrIo) mrIo.unobserve(el);
        return;
      }
      var r = el.getBoundingClientRect();
      var nearViewport = viewVisible && r.width > 0 && r.height > 0 && r.top < vh * 1.15 && r.bottom > -80;
      if (RM || !mrIo || nearViewport) {
        el.classList.add('in');
        if (mrIo) mrIo.unobserve(el);
      } else if (viewVisible) {
        mrIo.observe(el);
      }
    });
    clearTimeout(mrSweepTimer);
    mrSweepTimer = setTimeout(sweepVisibleMasks, isRouteChange ? 150 : 750);
  }

  /* 6 ── stage the focus: while a sheet/drawer is open the page recedes */
  var STAGE = ['#palette', '#detail', '#help', '#liveLoader'];
  function syncStage() {
    var open = STAGE.some(function (s) { var n = $(s); return n && !n.hidden; });
    document.body.classList.toggle('bf-staged', open);
  }
  STAGE.forEach(function (s) { var n = $(s); if (n) new MutationObserver(syncStage).observe(n, { attributes: true, attributeFilter: ['hidden', 'class'] }); });

  /* 7+9+2 ── frequency of use drives the dock; Hick: show 5, the rest expand the SAME element */
  var dock = $('#dock');
  if (dock) {
    var freq = store('bf.freq') || {};
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
      var k = b.getAttribute('data-act'); freq[k] = (freq[k] || 0) + 1; store('bf.freq', freq);
    }, true);
    var items = $$('button[data-act]', dock);
    var base = {}; items.forEach(function (b, i) { base[b.dataset.act] = i; });
    var ranked = items.slice().sort(function (a, b) { return (freq[b.dataset.act] || 0) - (freq[a.dataset.act] || 0) || base[a.dataset.act] - base[b.dataset.act]; });
    ranked.forEach(function (b, i) { b.style.order = i; if (i >= 5) b.classList.add('dock-extra'); });
    if (items.length > 5) {
      var more = document.createElement('button');
      more.type = 'button'; more.className = 'dock-more'; more.style.order = 99;
      more.setAttribute('aria-expanded', 'false'); more.setAttribute('aria-label', 'More shortcuts');
      more.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg><span>More</span>';
      dock.appendChild(more);
      more.addEventListener('click', function () {
        var open = dock.classList.toggle('open'), first = dock.getBoundingClientRect().width;
        more.setAttribute('aria-expanded', String(open));
        if (RM || !dock.animate) return;
        var last = dock.getBoundingClientRect().width;
        dock.animate([{ width: first + 'px' }, { width: last + 'px' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
    }
  }

  /* 10 ── Doherty threshold: acknowledge within 100 ms, show "working" state if a call passes 400 ms */
  var net = document.createElement('div'); net.id = 'bfNet'; net.setAttribute('aria-hidden', 'true'); document.body.appendChild(net);
  var inflight = 0, slowTimer = null, origFetch = window.fetch;
  function netStart(btn) {
    inflight++; net.classList.add('on');
    if (btn) btn.setAttribute('aria-busy', 'true');
    clearTimeout(slowTimer); slowTimer = setTimeout(function () { net.classList.add('slow'); }, 400);
  }
  function netEnd(btn) {
    inflight = Math.max(0, inflight - 1); if (btn) btn.removeAttribute('aria-busy');
    if (!inflight) { clearTimeout(slowTimer); net.classList.remove('slow'); net.classList.add('done'); setTimeout(function () { net.classList.remove('on', 'done'); }, 260); }
  }
  if (origFetch) window.fetch = function (input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/') === -1) return origFetch.apply(this, arguments);
    var btn = lastTarget && lastTarget.tagName === 'BUTTON' ? lastTarget : null; netStart(btn);
    return origFetch.apply(this, arguments).then(function (r) { netEnd(btn); return r; }, function (e) { netEnd(btn); throw e; });
  };

  function boot() {
    maskReveal(false);
    requestAnimationFrame(function () { maskReveal(false); });
  }
  window.addEventListener('hashchange', function () {
    maskReveal(true);
    requestAnimationFrame(function () { maskReveal(true); });
  });
  if (document.body.classList.contains('intro-done')) boot();
  else {
    var w = new MutationObserver(function () { if (document.body.classList.contains('intro-done')) { w.disconnect(); boot(); } });
    w.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setTimeout(function () { w.disconnect(); boot(); }, 6000);
  }

  window.BFUX = { pulse: pulse, rubber: rubber };
})();
