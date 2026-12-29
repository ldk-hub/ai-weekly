/* ==========================================================================
   AI Weekly — Calm Seasonal Canvas & Minimal Dock
   Zero external deps: HTML5 2D Canvas + Opt-in WebAudio + Subtle 3D Tilt
   ========================================================================== */

import { escapeHTML } from './dom.js';

const SEASON_KEY = 'aiw-season';
const SFX_KEY = 'aiw-sfx';

const SEASONS = [
  { id: 'winter', icon: '❄️', label: '겨울', name: '겨울 눈 에디션', emojis: ['❄️', '⛄', '✨', '🔥'] },
  { id: 'spring', icon: '🌸', label: '봄',   name: '봄 벚꽃 에디션', emojis: ['🌸', '🌷', '✨', '💖'] },
  { id: 'summer', icon: '✨', label: '여름', name: '여름 반딧불 에디션', emojis: ['✨', '🫧', '🌊', '⚡'] },
  { id: 'autumn', icon: '🍁', label: '가을', name: '가을 단풍 에디션', emojis: ['🍁', '🍂', '☕', '🔥'] },
  { id: 'off',    icon: '⏸️', label: '끄기', name: '계절 효과 꺼짐', emojis: ['🔥', '⚡', '🤯', '✨'] },
];

const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const coarsePointer = window.matchMedia?.('(pointer: coarse)');
const REDUCED_MQ = () => reduceMotion?.matches;
const FINE_POINTER_MQ = () => window.matchMedia?.('(pointer: fine)').matches;
const isMobileOrLowPower = () => (
  window.innerWidth < 768 ||
  coarsePointer?.matches ||
  (Number(navigator.hardwareConcurrency) > 0 && Number(navigator.hardwareConcurrency) <= 4)
);

const state = {
  season: 'winter',
  sfxOn: false,
  audioCtx: null,
  canvas: null,
  ctx: null,
  particles: [],
  rafId: 0,
  lastFrameAt: 0,
  width: 0,
  height: 0,
  pointerX: -999,
  pointerY: -999,
  pointerVx: 0,
  pointerVy: 0,
  lastPointerX: -999,
  lastPointerY: -999,
  scrollGustY: 0,
  scrollGustX: 0,
  surgeTimer: 0,
  activeTab: 'briefing',
};

function detectCalendarSeason() {
  const m = new Date().getMonth();
  if (m === 11 || m === 0 || m === 1) return 'winter';
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  return 'autumn';
}

function getSeasonMeta(id = state.season) {
  return SEASONS.find((s) => s.id === id) || SEASONS[0];
}

function loadPreferences() {
  try {
    const saved = localStorage.getItem(SEASON_KEY);
    if (saved && SEASONS.some((s) => s.id === saved)) {
      state.season = saved;
    } else if (navigator.connection?.saveData) {
      state.season = 'off';
    } else {
      state.season = detectCalendarSeason();
    }
    state.sfxOn = localStorage.getItem(SFX_KEY) === 'on';
  } catch {
    state.season = detectCalendarSeason();
  }
}

/* --------------------------------------------------------------------------
   1. Procedural WebAudio Tactile Synth (Opt-in Only)
   -------------------------------------------------------------------------- */
function ensureAudioCtx() {
  if (!state.sfxOn) return null;
  if (!state.audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      state.audioCtx = new AC();
    } catch {
      return null;
    }
  }
  if (state.audioCtx.state === 'suspended') {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

function playTone(freqStart, freqEnd, duration = 0.08, type = 'sine', peak = 0.06, delay = 0) {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

const sfx = {
  tick: () => playTone(680, 480, 0.055, 'triangle', 0.035),
  pop: () => playTone(420, 860, 0.095, 'sine', 0.05),
  chime: () => {
    playTone(587.33, 587.33, 0.16, 'sine', 0.045, 0);
    playTone(880, 880, 0.24, 'sine', 0.035, 0.07);
  },
};

/* --------------------------------------------------------------------------
   2. Calm Auto-Seasonal Physics Canvas (Snow / Sakura / Fireflies / Leaves)
   -------------------------------------------------------------------------- */
function createParticle(season, randomY = false) {
  const w = Math.max(320, state.width);
  const h = Math.max(400, state.height);
  const isLight = document.documentElement.dataset.theme === 'light';
  const depth = 0.4 + Math.random() * 0.8;

  const base = {
    x: Math.random() * w,
    y: randomY ? Math.random() * h : (season === 'summer' ? h + 20 : -20 - Math.random() * 40),
    depth,
    phase: Math.random() * Math.PI * 2,
    swaySpeed: 0.012 + Math.random() * 0.02,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.04,
    vx: 0,
    vy: 0,
    life: 1,
    temporary: false,
  };

  if (season === 'winter') {
    const isCrystal = Math.random() < 0.24;
    return {
      ...base,
      r: isCrystal ? 3.5 + depth * 2.8 : 1.5 + depth * 2.6,
      baseVy: 0.55 + depth * 1.1,
      baseVx: -0.15 + Math.random() * 0.3,
      alpha: isLight ? (0.36 + depth * 0.22) : (0.28 + depth * 0.30),
      kind: isCrystal ? 'crystal' : 'flake',
      color: isLight ? '#5faab8' : '#e6f6fa',
    };
  }
  if (season === 'spring') {
    const pinks = isLight ? ['#f472b6', '#fb7185', '#f9a8d4', '#fda4af'] : ['#fbcfe8', '#f9a8d4', '#fde2ef', '#fda4af'];
    return {
      ...base,
      r: 4.5 + depth * 3.8,
      baseVy: 0.65 + depth * 0.85,
      baseVx: 0.25 + Math.random() * 0.45,
      alpha: isLight ? (0.46 + depth * 0.18) : (0.40 + depth * 0.22),
      kind: 'petal',
      color: pinks[Math.floor(Math.random() * pinks.length)],
    };
  }
  if (season === 'summer') {
    const glow = isLight ? ['#0b6e78', '#1b3f8d', '#22a6b3', '#7c3aed'] : ['#5ce1e6', '#85ced1', '#73a5f8', '#b7a6f6'];
    return {
      ...base,
      r: 2.2 + depth * 3.4,
      baseVy: -(0.35 + depth * 0.65),
      baseVx: (Math.random() - 0.5) * 0.35,
      alpha: isLight ? 0.38 : 0.68,
      kind: 'firefly',
      color: glow[Math.floor(Math.random() * glow.length)],
    };
  }
  const leaves = isLight ? ['#d97706', '#c2410c', '#ea580c', '#b45309'] : ['#f59e0b', '#fb923c', '#e07a5f', '#fbbf24'];
  return {
    ...base,
    r: 5 + depth * 4.2,
    baseVy: 0.72 + depth * 0.9,
    baseVx: 0.2 + Math.random() * 0.5,
    alpha: isLight ? 0.45 : 0.42,
    kind: 'leaf',
    color: leaves[Math.floor(Math.random() * leaves.length)],
  };
}

function drawCrystal(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawPetal(ctx, r, phase) {
  const squish = 0.45 + 0.55 * Math.abs(Math.cos(phase));
  ctx.scale(1, squish);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.bezierCurveTo(r * 0.95, -r * 0.4, r * 0.85, r * 0.8, 0, r);
  ctx.bezierCurveTo(-r * 0.85, r * 0.8, -r * 0.95, -r * 0.4, 0, -r);
  ctx.fill();
}

function drawLeaf(ctx, r, phase) {
  const squish = 0.5 + 0.5 * Math.abs(Math.cos(phase));
  ctx.scale(1, squish);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.1);
  ctx.quadraticCurveTo(r * 1.0, -r * 0.35, r * 0.45, r * 0.25);
  ctx.lineTo(r * 0.75, r * 0.55);
  ctx.quadraticCurveTo(0, r * 0.95, 0, r * 1.15);
  ctx.quadraticCurveTo(0, r * 0.95, -r * 0.75, r * 0.55);
  ctx.lineTo(-r * 0.45, r * 0.25);
  ctx.quadraticCurveTo(-r * 1.0, -r * 0.35, 0, -r * 1.1);
  ctx.fill();
}

function populateParticles() {
  const isMobile = window.innerWidth < 768;
  // Keep summer vibrant; lighten winter/spring/autumn so article copy stays effortless to read
  const count = state.season === 'off'
    ? 0
    : state.season === 'summer'
      ? (isMobile ? 18 : 54)
      : (isMobile ? 9 : 22);
  state.particles = Array.from({ length: count }, () => createParticle(state.season, true));
}

function resizeCanvas() {
  if (!state.canvas) return;
  const isMobile = window.innerWidth < 768;
  const dpr = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  state.canvas.width = Math.floor(state.width * dpr);
  state.canvas.height = Math.floor(state.height * dpr);
  state.canvas.style.width = `${state.width}px`;
  state.canvas.style.height = `${state.height}px`;
  state.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawnClickParticles(x, y, count = 6) {
  if (state.season === 'off' || REDUCED_MQ() || !state.ctx) return;
  for (let i = 0; i < count; i += 1) {
    const p = createParticle(state.season, false);
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const spd = 1.6 + Math.random() * 2.4;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(ang) * spd;
    p.vy = Math.sin(ang) * spd - 0.8;
    p.temporary = true;
    p.life = 1;
    state.particles.push(p);
  }
  if (state.particles.length > 96) {
    state.particles.splice(0, state.particles.length - 96);
  }
}

function tickCanvas(now = 0) {
  state.rafId = 0;
  if (!state.ctx || state.season === 'off' || document.hidden || REDUCED_MQ()) {
    if (state.ctx) state.ctx.clearRect(0, 0, state.width, state.height);
    return;
  }

  if (isMobileOrLowPower() && state.lastFrameAt && (now - state.lastFrameAt) < 32) {
    state.rafId = requestAnimationFrame(tickCanvas);
    return;
  }
  state.lastFrameAt = now;

  const ctx = state.ctx;
  const w = state.width;
  const h = state.height;
  ctx.clearRect(0, 0, w, h);

  const surgeMult = state.surgeTimer > 0 ? 1 + (state.surgeTimer / 70) * 2.4 : 1;
  if (state.surgeTimer > 0) state.surgeTimer -= 1;

  state.scrollGustY *= 0.9;
  state.scrollGustX *= 0.9;

  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    p.phase += p.swaySpeed * surgeMult;
    p.rot += p.rotSpeed * surgeMult;

    const dx = p.x - state.pointerX;
    const dy = p.y - state.pointerY;
    const distSq = dx * dx + dy * dy;
    if (distSq < 12100 && distSq > 4) {
      const dist = Math.sqrt(distSq);
      const force = ((110 - dist) / 110) * 0.42 * p.depth;
      p.vx += (dx / dist) * force + state.pointerVx * 0.015;
      p.vy += (dy / dist) * force + state.pointerVy * 0.012;
    }

    p.vx *= 0.94;
    p.vy *= 0.94;

    p.x += (p.baseVx * surgeMult + Math.sin(p.phase) * 0.48 * p.depth + p.vx + state.scrollGustX * p.depth);
    p.y += (p.baseVy * surgeMult + p.vy + state.scrollGustY * p.depth * 0.25);

    if (p.temporary) {
      p.life -= 0.018;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
    } else {
      if (p.x < -30) p.x = w + 24;
      if (p.x > w + 30) p.x = -24;
      if (state.season === 'summer' && p.y < -30) {
        p.y = h + 20;
        p.x = Math.random() * w;
      } else if (state.season !== 'summer' && p.y > h + 30) {
        p.y = -20;
        p.x = Math.random() * w;
      }
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    const pulse = p.kind === 'firefly' ? (0.45 + 0.55 * Math.sin(p.phase * 1.8)) : 1;
    ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * pulse * p.life));
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;

    if (p.kind === 'crystal') {
      drawCrystal(ctx, p.r);
    } else if (p.kind === 'petal') {
      drawPetal(ctx, p.r, p.phase);
    } else if (p.kind === 'leaf') {
      drawLeaf(ctx, p.r, p.phase);
    } else if (p.kind === 'firefly') {
      ctx.beginPath();
      ctx.arc(0, 0, p.r * 1.9, 0, Math.PI * 2);
      ctx.globalAlpha *= 0.22;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, p.r * 0.65, 0, Math.PI * 2);
      ctx.globalAlpha = Math.min(1, p.alpha * pulse * p.life);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  state.pointerVx *= 0.8;
  state.pointerVy *= 0.8;
  state.rafId = requestAnimationFrame(tickCanvas);
}

function startCanvasLoop() {
  if (state.season === 'off' || REDUCED_MQ() || !state.ctx) {
    if (state.ctx) state.ctx.clearRect(0, 0, state.width, state.height);
    return;
  }
  if (!state.rafId) {
    state.rafId = requestAnimationFrame(tickCanvas);
  }
}

function setupSeasonalCanvas() {
  if (document.body.classList.contains('wl-page')) return;

  let canvas = document.getElementById('aw-season-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'aw-season-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
  }
  canvas.dataset.season = state.season;
  state.canvas = canvas;
  state.ctx = canvas.getContext('2d');

  syncCanvas();
  reduceMotion?.addEventListener('change', syncCanvas);
  window.addEventListener('resize', syncCanvas, { passive: true });

  document.addEventListener('pointermove', (e) => {
    if (state.lastPointerX > -500) {
      state.pointerVx = e.clientX - state.lastPointerX;
      state.pointerVy = e.clientY - state.lastPointerY;
    }
    state.lastPointerX = e.clientX;
    state.lastPointerY = e.clientY;
    state.pointerX = e.clientX;
    state.pointerY = e.clientY;
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    state.pointerX = -999;
    state.pointerY = -999;
  }, { passive: true });

  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.aw-play-dock, .aw-modal, .aw-cmdk')) return;
    spawnClickParticles(e.clientX, e.clientY, state.season === 'summer' ? 5 : 3);
  }, { passive: true });

  let lastScrollY = window.scrollY;
  window.addEventListener('scroll', () => {
    const dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    state.scrollGustY = Math.max(-10, Math.min(10, -dy * 0.14));
    state.scrollGustX = Math.max(-5, Math.min(5, Math.sign(dy || 1) * 1.1));
  }, { passive: true });

  document.addEventListener('visibilitychange', syncCanvas);
  window.addEventListener('aiw:themechange', syncCanvas);
}

function syncCanvas() {
  const canvas = state.canvas;
  if (!canvas) return;
  if (state.season === 'off' || document.hidden || REDUCED_MQ()) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    state.particles.length = 0;
    // Release the full-screen backing store while the effect is inactive.
    canvas.width = canvas.height = 0;
    return;
  }
  resizeCanvas();
  populateParticles();
  startCanvasLoop();
}

function setSeason(nextId) {
  state.season = SEASONS.some((s) => s.id === nextId) ? nextId : 'winter';
  try {
    localStorage.setItem(SEASON_KEY, state.season);
  } catch {}
  if (state.canvas) state.canvas.dataset.season = state.season;
  state.surgeTimer = 45;
  syncCanvas();
  updateDockUI();
  sfx.chime();
}

/* --------------------------------------------------------------------------
   3. Passive Double-Click Emoji Reaction Easter Egg (Zero Visual Clutter)
   -------------------------------------------------------------------------- */
function spawnEmojiBurst(x, y, emojis = null) {
  if (REDUCED_MQ()) return;
  const pool = emojis || getSeasonMeta().emojis;
  const count = 4;
  for (let i = 0; i < count; i += 1) {
    const el = document.createElement('span');
    el.className = 'aw-float-emoji';
    el.textContent = pool[i % pool.length];
    const ox = (Math.random() - 0.5) * 64;
    const rot = (Math.random() - 0.5) * 38;
    const rise = 78 + Math.random() * 48;
    el.style.left = `${Math.round(x + (Math.random() - 0.5) * 18)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.style.setProperty('--ex', `${ox.toFixed(1)}px`);
    el.style.setProperty('--ey', `${-rise.toFixed(1)}px`);
    el.style.setProperty('--er', `${rot.toFixed(1)}deg`);
    el.style.animationDelay = `${i * 45}ms`;
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }
  spawnClickParticles(x, y, 8);
}

function setupCardReactions() {
  const CARD_SEL = '.aw-card, .bf-lead-card, .bf-news-row, .pl-card, .news-card, .social-card, .sb-card';
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest?.('button, a, input, select, textarea')) return;
    const card = e.target.closest?.(CARD_SEL);
    if (!card) return;
    spawnEmojiBurst(e.clientX, e.clientY);
    sfx.pop();
    card.classList.remove('is-popped');
    void card.offsetWidth;
    card.classList.add('is-popped');
    setTimeout(() => card.classList.remove('is-popped'), 380);
  });
}

/* --------------------------------------------------------------------------
   4. Subtle 3D Spring Tilt on Featured Cards
   -------------------------------------------------------------------------- */
function setup3DTilt() {
  if (!FINE_POINTER_MQ() || REDUCED_MQ()) return;
  const TILT_SEL = '.bf-lead-card, .bm-kpi-card';

  let activeCard = null;
  let raf = 0;
  let mx = 0;
  let my = 0;

  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.(TILT_SEL);
    if (!card) {
      if (activeCard) {
        activeCard.classList.remove('aw-tilt-active');
        activeCard.style.removeProperty('--rx');
        activeCard.style.removeProperty('--ry');
        activeCard = null;
      }
      return;
    }
    if (activeCard && activeCard !== card) {
      activeCard.classList.remove('aw-tilt-active');
      activeCard.style.removeProperty('--rx');
      activeCard.style.removeProperty('--ry');
    }
    activeCard = card;
    mx = e.clientX;
    my = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!activeCard) return;
      const r = activeCard.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (mx - r.left) / Math.max(1, r.width)));
      const py = Math.max(0, Math.min(1, (my - r.top) / Math.max(1, r.height)));
      const ry = (px - 0.5) * 6.4;
      const rx = (0.5 - py) * 5.2;
      activeCard.classList.add('aw-tilt-active');
      activeCard.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      activeCard.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      activeCard.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      activeCard.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
    });
  }, { passive: true });
}

/* --------------------------------------------------------------------------
   5. Slim 2-Button Ambient Dock (Season + Sound Only)
   -------------------------------------------------------------------------- */
function updateDockUI() {
  const meta = getSeasonMeta();
  const sBtn = document.getElementById('aw-season-btn');
  if (sBtn) {
    sBtn.innerHTML = `<span aria-hidden="true">${meta.icon}</span><span class="aw-dock-lbl">${escapeHTML(meta.label)}</span>`;
    sBtn.title = `계절 효과 전환 (현재: ${meta.name})`;
  }
  const sfxBtn = document.getElementById('aw-sfx-btn');
  if (sfxBtn) {
    sfxBtn.classList.toggle('is-on', state.sfxOn);
    sfxBtn.setAttribute('aria-pressed', state.sfxOn ? 'true' : 'false');
    sfxBtn.innerHTML = state.sfxOn
      ? `<span class="aw-sfx-bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="aw-dock-lbl">사운드</span>`
      : `<span aria-hidden="true">🔇</span><span class="aw-dock-lbl">사운드</span>`;
  }
}

function mountPlaygroundDock() {
  if (document.body.classList.contains('wl-page') || document.getElementById('aw-play-dock')) return;

  const dock = document.createElement('div');
  dock.id = 'aw-play-dock';
  dock.className = 'aw-play-dock';
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', '계절 효과 및 사운드 컨트롤');
  dock.innerHTML = `
    <button type="button" class="aw-dock-btn" id="aw-season-btn" aria-label="계절 이펙트 전환"></button>
    <button type="button" class="aw-dock-btn" id="aw-sfx-btn" aria-label="인터랙션 사운드 토글" aria-pressed="false"></button>
  `;
  const compact = window.matchMedia('(max-width: 900px)');
  const placeDock = () => {
    const menu = compact.matches && document.getElementById('aw-mobile-drawer');
    (menu || document.body).appendChild(dock);
  };
  compact.addEventListener('change', placeDock);
  placeDock();
  updateDockUI();

  document.getElementById('aw-season-btn')?.addEventListener('click', () => {
    const idx = SEASONS.findIndex((s) => s.id === state.season);
    const next = SEASONS[(idx + 1) % SEASONS.length].id;
    setSeason(next);
  });

  document.getElementById('aw-sfx-btn')?.addEventListener('click', () => {
    state.sfxOn = !state.sfxOn;
    try {
      localStorage.setItem(SFX_KEY, state.sfxOn ? 'on' : 'off');
    } catch {}
    updateDockUI();
    if (state.sfxOn) sfx.chime();
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.aw-seg-btn, .aw-chip')) {
      sfx.tick();
    }
  });
}

export function initPlayground({ activeTab = 'briefing' } = {}) {
  state.activeTab = activeTab;
  loadPreferences();
  mountPlaygroundDock();
  setupCardReactions();
  setup3DTilt();
  const defer = (fn) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(fn, { timeout: 350 });
    } else {
      setTimeout(fn, 180);
    }
  };
  defer(() => {
    setupSeasonalCanvas();
  });
}
