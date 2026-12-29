/* ==========================================================================
   AI Weekly v4 Prototype — Synchronized Motion & Interactive Choreography
   GPU-safe transforms/opacity only, respects prefers-reduced-motion.
   ========================================================================== */

const REDUCED_MQ = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER_MQ = () => window.matchMedia?.('(pointer: fine)').matches;

const REVEAL_SELECTOR = [
  '.aw-card',
  '.bf-panel',
  '.bm-kpi-card',
  '.bm-panel',
  '.sb-overview-card',
  '.sb-card',
  '.sb-row',
  '.pl-card',
  '.news-card',
  '.social-card',
  '.social-day-group',
].join(',');

const SPOTLIGHT_SELECTOR = [
  '.aw-card',
  '.bf-panel',
  '.aw-hero-panel',
  '.bm-kpi-card',
  '.sb-overview-card',
  '.sb-card',
  '.pl-card',
  '.news-card',
  '.social-card',
].join(',');

const SAVE_BURST_SELECTOR = [
  '#bf-copy-briefing-md',
  '#news-copy-summary',
  '.bf-row-save',
  '.bf-save-btn',
  '.pl-save-btn',
  '.news-save-btn',
  '.social-save-btn',
  '[data-save]',
  '[data-bf-save]',
].join(',');

let initialized = false;
let revealObserver = null;
const countedSet = new WeakSet();

/* 1. Top Viewport Scroll Progress Rail & Topbar Scrolled State */
function setupScrollChoreography() {
  if (!document.querySelector('.aw-scroll-progress')) {
    const bar = document.createElement('div');
    bar.className = 'aw-scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.prepend(bar);
  }

  let ticking = false;
  const update = () => {
    ticking = false;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.min(1, Math.max(0, window.scrollY / max));
    document.documentElement.style.setProperty('--scroll-p', p.toFixed(4));
    const topbar = document.getElementById('aw-topbar-mount');
    if (topbar) {
      topbar.classList.toggle('is-scrolled', window.scrollY > 24);
    }
  };

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  window.addEventListener('resize', () => requestAnimationFrame(update), { passive: true });
  update();
}

/* 2. Synchronized Sliding Nav Indicator (.aw-nav-indicator) */
function setupNavIndicator() {
  const nav = document.querySelector('.aw-nav');
  if (!nav) return;

  let indicator = nav.querySelector('.aw-nav-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'aw-nav-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    nav.prepend(indicator);
  }

  nav.classList.add('has-indicator');

  const moveTo = (link, instant = false) => {
    if (!link || !link.offsetWidth) {
      indicator.style.opacity = '0';
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    const x = linkRect.left - navRect.left + nav.scrollLeft;
    if (instant) {
      indicator.style.transition = 'none';
    } else {
      indicator.style.transition = '';
    }
    indicator.style.opacity = '1';
    indicator.style.width = `${linkRect.width}px`;
    indicator.style.transform = `translate3d(${x}px, 0, 0)`;
    if (instant) {
      void indicator.offsetWidth;
      indicator.style.transition = '';
    }
  };

  const getActiveLink = () => nav.querySelector('.aw-nav-link.is-active, .aw-nav-link[aria-current="page"]');

  requestAnimationFrame(() => moveTo(getActiveLink(), true));

  nav.querySelectorAll('.aw-nav-link').forEach((link) => {
    link.addEventListener('pointerenter', () => moveTo(link));
    link.addEventListener('focus', () => moveTo(link));
  });
  nav.addEventListener('pointerleave', () => moveTo(getActiveLink()));
  nav.addEventListener('focusout', (e) => {
    if (!nav.contains(e.relatedTarget)) moveTo(getActiveLink());
  });
  window.addEventListener('resize', () => moveTo(getActiveLink(), true), { passive: true });
}

/* 3. Synchronized Segmented Control Sliding Thumb (.aw-seg-thumb) */
function syncSegmentedControl(group, instant = false) {
  if (!group) return;
  let thumb = group.querySelector(':scope > .aw-seg-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'aw-seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    group.prepend(thumb);
    group.classList.add('has-thumb');
    instant = true;
  }

  const active = group.querySelector('.aw-seg-btn[aria-selected="true"], .aw-seg-btn[aria-pressed="true"], .aw-seg-btn.is-active');
  if (!active || active.offsetWidth === 0) {
    thumb.style.opacity = '0';
    return;
  }

  if (instant) thumb.style.transition = 'none';
  thumb.style.opacity = '1';
  thumb.style.width = `${active.offsetWidth}px`;
  thumb.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
  if (instant) {
    void thumb.offsetWidth;
    thumb.style.transition = '';
  }
}

function scanSegmentedControls(root = document, instant = false) {
  root.querySelectorAll('.aw-segmented').forEach((g) => syncSegmentedControl(g, instant));
}

function setupSegmentedSync() {
  scanSegmentedControls(document, true);
  window.addEventListener('resize', () => scanSegmentedControls(document, true), { passive: true });
}

/* 4. Hero Pointer-Parallax Aurora, Card Spotlight & Subtle Magnetic CTAs */
function setupPointerPhysics() {
  if (!FINE_POINTER_MQ() || REDUCED_MQ()) return;

  const hero = document.querySelector('.aw-hero');
  if (hero) {
    let heroRaf = 0;
    hero.addEventListener('pointermove', (e) => {
      if (heroRaf) return;
      heroRaf = requestAnimationFrame(() => {
        heroRaf = 0;
        const r = hero.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
        hero.style.setProperty('--hx', nx.toFixed(3));
        hero.style.setProperty('--hy', ny.toFixed(3));
      });
    }, { passive: true });
    hero.addEventListener('pointerleave', () => {
      hero.style.setProperty('--hx', '0');
      hero.style.setProperty('--hy', '0');
    }, { passive: true });
  }

  let spotRaf = 0;
  let lastTarget = null;
  let lastX = 0;
  let lastY = 0;
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.(SPOTLIGHT_SELECTOR);
    if (!card) return;
    lastTarget = card;
    lastX = e.clientX;
    lastY = e.clientY;
    if (spotRaf) return;
    spotRaf = requestAnimationFrame(() => {
      spotRaf = 0;
      const target = lastTarget;
      lastTarget = null;
      if (!target?.isConnected) return;
      const r = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${Math.round(lastX - r.left)}px`);
      target.style.setProperty('--my', `${Math.round(lastY - r.top)}px`);
    });
  }, { passive: true });

  // Gentle magnetic nudge on primary pill CTA buttons
  document.addEventListener('pointermove', (e) => {
    const btn = e.target.closest?.('.aw-btn--primary, .aw-world-btn');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const dx = Math.max(-3.5, Math.min(3.5, (e.clientX - (r.left + r.width / 2)) * 0.14));
    const dy = Math.max(-2.5, Math.min(2.5, (e.clientY - (r.top + r.height / 2)) * 0.14));
    btn.style.setProperty('--mag-x', `${dx.toFixed(2)}px`);
    btn.style.setProperty('--mag-y', `${dy.toFixed(2)}px`);
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    const btn = e.target.closest?.('.aw-btn--primary, .aw-world-btn');
    if (!btn || btn.contains(e.relatedTarget)) return;
    btn.style.setProperty('--mag-x', '0px');
    btn.style.setProperty('--mag-y', '0px');
  }, { passive: true });
}

/* 5. Choreographed Scroll Reveal & Numeric Count-Up */
function animateCountUp(el) {
  if (!el || countedSet.has(el) || REDUCED_MQ()) return;
  const raw = el.textContent?.trim() || '';
  const m = raw.match(/^([^0-9-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return;
  const [, prefix, numStr, suffix] = m;
  const target = parseFloat(numStr.replace(/,/g, ''));
  if (!Number.isFinite(target) || target === 0) return;

  countedSet.add(el);
  const decimals = (numStr.split('.')[1] || '').length;
  const hasComma = numStr.includes(',');
  const dur = 680;
  const start = performance.now();

  const fmt = (val) => {
    if (decimals > 0) return val.toFixed(decimals);
    const rounded = Math.round(val);
    return hasComma ? rounded.toLocaleString('en-US') : String(rounded);
  };

  const step = (now) => {
    if (!el.isConnected) return;
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = `${prefix}${fmt(target * eased)}${suffix}`;
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = raw;
    }
  };
  requestAnimationFrame(step);
}

function registerRevealElements(root = document) {
  if (document.body.classList.contains('wl-page')) return;
  const main = document.querySelector('main');
  if (!main) return;

  const nodes = Array.from(root.querySelectorAll?.(REVEAL_SELECTOR) || [])
    .filter((el) => main.contains(el) && !el.classList.contains('aw-reveal'));

  if (!nodes.length) return;

  if (REDUCED_MQ() || !('IntersectionObserver' in window)) {
    nodes.forEach((el) => el.classList.add('aw-reveal', 'is-in'));
    return;
  }

  nodes.forEach((el, idx) => {
    el.classList.add('aw-reveal');
    el.style.setProperty('--stagger-d', `${Math.min(idx % 6, 5) * 45}ms`);
    revealObserver.observe(el);
  });

  // Fail-safe so dynamically injected cards can NEVER stay hidden
  setTimeout(() => {
    nodes.forEach((el) => {
      revealObserver.unobserve(el);
      if (el.isConnected && !el.classList.contains('is-in')) {
        el.classList.add('is-in');
      }
    });
  }, 420);
}

function scanCountUps(root = document) {
  root.querySelectorAll?.('.bm-kpi-val, .sb-kpi-val, [data-countup]').forEach((el) => {
    if (!countedSet.has(el) && /\d/.test(el.textContent || '')) {
      animateCountUp(el);
    }
  });
}

function setupRevealObserver() {
  if (document.body.classList.contains('wl-page')) return;
  const main = document.querySelector('main');
  if (!main) return;

  if ('IntersectionObserver' in window) revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0, rootMargin: '0px 0px 48px 0px' });

  registerRevealElements(document);
  scanCountUps(document);

  let mutRaf = 0;
  // Ignore count-up text, hover and reveal class changes. Only structural updates
  // can add new cards. Selection changes only need a thumb position update.
  let structureChanged = false;
  const mo = new MutationObserver((records) => {
    if (!structureChanged) {
      structureChanged = records.some(r => r.type === 'childList' &&
        Array.from(r.addedNodes).some(n => n.nodeType === 1 && !n.classList.contains('aw-seg-thumb')));
    }
    if (mutRaf) return;
    if (!structureChanged && !records.some(r => r.type === 'attributes' && r.target.matches('.aw-seg-btn'))) return;
    mutRaf = requestAnimationFrame(() => {
      mutRaf = 0;
      if (structureChanged) {
        structureChanged = false;
        registerRevealElements(main);
        scanCountUps(main);
      }
      scanSegmentedControls(main);
    });
  });

  mo.observe(main, { childList: true, subtree: true, attributeFilter: ['aria-selected', 'aria-pressed'] });
}

/* 6. Synchronized Interactive Chart Hover Linking & Micro-Spark Bursts */
function setupChartSyncAndBursts() {
  const applyStackedHighlight = (wrap, segId) => {
    wrap.querySelectorAll('[data-segment-id]').forEach((el) => {
      const match = el.getAttribute('data-segment-id') === segId;
      el.classList.toggle('is-highlighted', Boolean(segId) && match);
      el.classList.toggle('is-dimmed', Boolean(segId) && !match);
    });
  };

  document.addEventListener('pointerover', (e) => {
    const seg = e.target.closest?.('.aw-stacked-wrap [data-segment-id]');
    if (!seg) return;
    applyStackedHighlight(seg.closest('.aw-stacked-wrap'), seg.getAttribute('data-segment-id'));
  });
  document.addEventListener('pointerout', (e) => {
    const wrap = e.target.closest?.('.aw-stacked-wrap');
    if (!wrap) return;
    if (!e.relatedTarget?.closest?.('.aw-stacked-wrap [data-segment-id]') || e.relatedTarget.closest('.aw-stacked-wrap') !== wrap) {
      applyStackedHighlight(wrap, null);
    }
  });
  document.addEventListener('focusin', (e) => {
    const seg = e.target.closest?.('.aw-stacked-wrap [data-segment-id]');
    if (!seg) return;
    applyStackedHighlight(seg.closest('.aw-stacked-wrap'), seg.getAttribute('data-segment-id'));
  });
  document.addEventListener('focusout', (e) => {
    const wrap = e.target.closest?.('.aw-stacked-wrap');
    if (!wrap) return;
    if (!e.relatedTarget?.closest?.('.aw-stacked-wrap [data-segment-id]')) {
      applyStackedHighlight(wrap, null);
    }
  });

  // Celebratory micro-spark burst on Save / Copy actions
  document.addEventListener('click', (e) => {
    if (REDUCED_MQ()) return;
    const btn = e.target.closest?.(SAVE_BURST_SELECTOR);
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const burst = document.createElement('div');
    burst.className = 'aw-spark-burst';
    burst.style.left = `${cx}px`;
    burst.style.top = `${cy}px`;
    burst.setAttribute('aria-hidden', 'true');

    const colors = ['var(--accent)', 'var(--info)', 'var(--mint)', 'var(--violet)', 'var(--amber)', 'var(--accent)'];
    for (let i = 0; i < 6; i += 1) {
      const dot = document.createElement('span');
      const ang = (Math.PI * 2 * i) / 6 + (Math.random() * 0.35 - 0.175);
      const dist = 20 + Math.random() * 14;
      dot.style.setProperty('--bx', `${(Math.cos(ang) * dist).toFixed(1)}px`);
      dot.style.setProperty('--by', `${(Math.sin(ang) * dist).toFixed(1)}px`);
      dot.style.background = colors[i];
      burst.appendChild(dot);
    }
    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 580);
  });
}

export function initMotion() {
  if (initialized) return;
  initialized = true;
  setupScrollChoreography();
  setupNavIndicator();
  setupSegmentedSync();
  setupPointerPhysics();
  setupRevealObserver();
  setupChartSyncAndBursts();
}
