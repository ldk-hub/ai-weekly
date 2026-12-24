/* ==========================================================================
   AI Weekly v4 Prototype — Seasonal Canvas & Interactive Playground Layer
   Zero external deps: HTML5 2D Canvas + Procedural WebAudio + CSS 3D Tilt
   Inspired by 2026-2027 Threads, Instagram & Awwwards viral micro-delights.
   ========================================================================== */

import { escapeHTML, showToast } from './dom.js';
import { fetchJsonCached } from './state.js';

const SEASON_KEY = 'aiw-season';
const SFX_KEY = 'aiw-sfx';
const QUEST_KEY = 'aiw-play-quest';

const SEASONS = [
  { id: 'winter', icon: '❄️', label: '겨울', name: '겨울 눈 에디션', emojis: ['❄️', '⛄', '✨', '🔥'] },
  { id: 'spring', icon: '🌸', label: '봄',   name: '봄 벚꽃 에디션', emojis: ['🌸', '🌷', '✨', '💖'] },
  { id: 'summer', icon: '✨', label: '여름', name: '여름 반딧불 에디션', emojis: ['✨', '🫧', '🌊', '⚡'] },
  { id: 'autumn', icon: '🍁', label: '가을', name: '가을 단풍 에디션', emojis: ['🍁', '🍂', '☕', '🔥'] },
  { id: 'off',    icon: '⏸️', label: '끄기', name: '계절 효과 꺼짐', emojis: ['🔥', '⚡', '🤯', '✨'] },
];

const SEASON_BANTER = {
  winter: [
    '눈송이 사이로 마우스를 휘저어 보세요 ❄️ 바람이 불어요!',
    '카드를 더블클릭하면 인스타처럼 리액션이 팡 터져요 🔥',
    '12월 겨울 에디션 가동 중! 클릭해서 계절을 바꿀 수도 있어요.',
    '이달의 AI 소식 챙기고 오늘 탐험 배지 4/4 도전해 볼까요? ⛄',
  ],
  spring: [
    '벚꽃잎이 흩날리는 봄 모드예요 🌸 스크롤하면 바람이 불어요!',
    '리드 카드를 살짝 기울여 보세요. 홀로그램 빛이 따라와요 ✨',
    '사운드 버튼(🔊)을 켜면 클릭마다 ASMR 목탁·벨 소리가 나요!',
  ],
  summer: [
    '2027 팬톤 Aqua Splash 반딧불이 둥둥 떠오르는 중 ✨',
    '버블을 터뜨리듯 카드를 더블클릭해 보세요 🫧',
    '⌘K 누르면 7개 탭 전체를 0.1초 만에 점프할 수 있어요!',
  ],
  autumn: [
    '단풍잎 휘날리는 가을 감성 모드 🍁 커피 한 잔과 브리핑 어때요?',
    '아래쪽 탐험 4단계 미션을 채우면 축하 콘페티가 터져요!',
    '플로팅 내비바 위 탭을 훑으면 물결처럼 인디케이터가 따라와요!',
  ],
  off: [
    '조용한 집중 모드예요. 다시 눈을 내리려면 계절 버튼을 눌러주세요!',
    '카드를 더블클릭하면 이모지 리액션은 언제든 터뜨릴 수 있어요 🔥',
  ],
};

const TAB_BANTER = {
  briefing: '오늘의 AI 핵심 신호, 마우스를 올리면 3D로 반응해요!',
  plugins: '이번 주 뜨는 Claude Code 플러그인, 저장 버튼에 스파크가 튀어요!',
  news: '오늘 뉴스 신호 분포 바에 마우스를 대면 항목이 동시에 빛나요!',
  social: '인플루언서 카드 더블클릭해서 리액션 톡 남겨보세요!',
  starboard: '스타보드 추세선, 페이지 열릴 때 실시간으로 그려졌어요!',
  benchmarks: '파레토 차트 점선이 실시간으로 흐르고 있어요 ⚡',
};

const QUEST_STEPS = [
  { id: 'visit',   label: 'AI Weekly 둘러보기' },
  { id: 'season',  label: '계절 전환 / 마스코트 클릭' },
  { id: 'react',   label: '카드 더블클릭 리액션' },
  { id: 'explore', label: '테마 전환 · 검색 · 다른 탭' },
];

const REDUCED_MQ = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER_MQ = () => window.matchMedia?.('(pointer: fine)').matches;
const isMobileOrLowPower = () => (
  window.innerWidth < 768 ||
  window.matchMedia?.('(pointer: coarse)').matches ||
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
  banterIdx: 0,
  bubbleTimer: 0,
  quest: { visit: true, season: false, react: false, explore: false, rewarded: false },
  activeTab: 'briefing',
};

function detectCalendarSeason() {
  const m = new Date().getMonth(); // 0=Jan ... 11=Dec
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
    const rawQ = JSON.parse(sessionStorage.getItem(QUEST_KEY) || '{}');
    state.quest = {
      visit: true,
      season: Boolean(rawQ.season),
      react: Boolean(rawQ.react),
      explore: Boolean(rawQ.explore),
      rewarded: Boolean(rawQ.rewarded),
    };
  } catch {
    state.season = detectCalendarSeason();
  }
}

function saveQuest() {
  try {
    sessionStorage.setItem(QUEST_KEY, JSON.stringify(state.quest));
  } catch {}
}

/* --------------------------------------------------------------------------
   1. Procedural WebAudio Tactile ASMR Synth (Lazy — Zero Autoplay Warnings)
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
  fanfare: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(f, f, 0.28, 'triangle', 0.045, i * 0.08);
    });
  },
};

/* --------------------------------------------------------------------------
   2. Auto-Seasonal Interactive Physics Canvas (Snow / Sakura / Fireflies / Leaves)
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
  // autumn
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

  // Throttle to ~30fps on mobile/low-power to protect battery & scroll smoothness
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

    // Cursor wind repel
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

  resizeCanvas();
  populateParticles();
  startCanvasLoop();

  window.addEventListener('resize', () => {
    resizeCanvas();
    if (!state.particles.length && state.season !== 'off') populateParticles();
  }, { passive: true });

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

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) startCanvasLoop();
  });

  window.addEventListener('aiw:themechange', () => {
    populateParticles();
    startCanvasLoop();
    markQuest('explore');
  });
}

function setSeason(nextId, announce = true) {
  state.season = SEASONS.some((s) => s.id === nextId) ? nextId : 'winter';
  try {
    localStorage.setItem(SEASON_KEY, state.season);
  } catch {}
  if (state.canvas) state.canvas.dataset.season = state.season;
  populateParticles();
  state.surgeTimer = 55;
  startCanvasLoop();
  updateDockUI();
  if (announce) {
    const meta = getSeasonMeta();
    sfx.chime();
    showBuddyMessage(
      state.season === 'off'
        ? SEASON_BANTER.off[0]
        : `${meta.icon} ${meta.name} 켜졌어요! 마우스를 흔들거나 카드를 더블클릭해 보세요.`
    );
    markQuest('season');
  }
}

/* --------------------------------------------------------------------------
   3. Floating Emoji Reaction Pop (Instagram / Threads Double-Tap Delight)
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
    markQuest('react');
  });

  // Add subtle quick-react bar onto briefing lead card if present
  const injectLeadHint = () => {
    const lead = document.querySelector('.bf-lead-card');
    if (!lead || lead.querySelector('.aw-quick-react')) return;
    const bar = document.createElement('div');
    bar.className = 'aw-quick-react';
    bar.innerHTML = `
      <span class="aw-react-hint">더블클릭 리액션</span>
      ${['🔥', '⚡', '🤯'].map((em) => `<button type="button" class="aw-react-btn" data-react-emoji="${em}" aria-label="${em} 리액션 보내기">${em}</button>`).join('')}
    `;
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-react-emoji]');
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      spawnEmojiBurst(r.left + r.width / 2, r.top, [btn.dataset.reactEmoji, ...getSeasonMeta().emojis]);
      sfx.pop();
      markQuest('react');
    });
    lead.appendChild(bar);
  };

  setTimeout(injectLeadHint, 600);
  setTimeout(injectLeadHint, 1400);
}

/* --------------------------------------------------------------------------
   4. Holographic 3D Spring Tilt on Hero & Featured Cards
   -------------------------------------------------------------------------- */
function setup3DTilt() {
  if (!FINE_POINTER_MQ() || REDUCED_MQ()) return;
  const TILT_SEL = '.aw-hero-panel, .bf-lead-card, .bm-kpi-card, .sb-overview-card';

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
   5. Floating Playground Dock, Mascot Buddy & 4-Step Mini-Quest
   -------------------------------------------------------------------------- */
function getQuestCount() {
  return QUEST_STEPS.filter((s) => state.quest[s.id]).length;
}

function triggerConfettiCelebration() {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.42;
  spawnEmojiBurst(cx - 120, cy, ['🎉', '❄️', '✨', '🚀']);
  spawnEmojiBurst(cx, cy - 30, ['🏆', '🔥', '⚡', '💫']);
  spawnEmojiBurst(cx + 120, cy, ['🎊', '🌸', '✨', '🥳']);
  state.surgeTimer = 85;
  sfx.fanfare();
  showToast('🎉 오늘의 탐험 4/4 완료! AI 위클리 얼리 어답터 배지 획득!');
}

function markQuest(stepId) {
  if (state.quest[stepId]) return;
  state.quest[stepId] = true;
  saveQuest();
  updateDockUI();
  if (getQuestCount() === QUEST_STEPS.length && !state.quest.rewarded) {
    state.quest.rewarded = true;
    saveQuest();
    setTimeout(triggerConfettiCelebration, 260);
  }
}

function showBuddyMessage(text) {
  const bubble = document.getElementById('aw-buddy-bubble');
  if (!bubble) return;
  bubble.textContent = text;
  bubble.hidden = false;
  bubble.classList.remove('is-show');
  void bubble.offsetWidth;
  bubble.classList.add('is-show');
  clearTimeout(state.bubbleTimer);
  state.bubbleTimer = setTimeout(() => {
    bubble.classList.remove('is-show');
    bubble.hidden = true;
  }, 3600);
}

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
  const qCount = getQuestCount();
  const qChip = document.getElementById('aw-quest-chip');
  if (qChip) {
    qChip.classList.toggle('is-complete', qCount === QUEST_STEPS.length);
    qChip.innerHTML = `<span aria-hidden="true">${qCount === QUEST_STEPS.length ? '🏆' : '🎯'}</span><span class="mono">${qCount}/4</span>`;
  }
  const qList = document.getElementById('aw-quest-list');
  if (qList) {
    qList.innerHTML = QUEST_STEPS.map((s) => `
      <li class="${state.quest[s.id] ? 'is-done' : ''}">
        <span>${state.quest[s.id] ? '✓' : '○'}</span>
        <span>${escapeHTML(s.label)}</span>
      </li>
    `).join('');
  }
}

function mountPlaygroundDock() {
  if (document.body.classList.contains('wl-page') || document.getElementById('aw-play-dock')) return;

  const dock = document.createElement('div');
  dock.id = 'aw-play-dock';
  dock.className = 'aw-play-dock';
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', '인터랙티브 계절 및 재미 컨트롤');
  dock.innerHTML = `
    <div class="aw-buddy-bubble" id="aw-buddy-bubble" role="status" aria-live="polite" hidden></div>
    <div class="aw-quest-pop" id="aw-quest-pop" hidden>
      <div class="aw-quest-pop-title">오늘의 AI 위클리 탐험</div>
      <ul id="aw-quest-list"></ul>
    </div>
    <button type="button" class="aw-dock-btn aw-buddy-btn" id="aw-mascot-buddy" aria-label="AI위클리 마스코트 말 걸기" title="마스코트 톡!">
      <span class="aw-buddy-dot" aria-hidden="true"></span>
      <span aria-hidden="true">🤖</span>
    </button>
    <button type="button" class="aw-dock-btn" id="aw-season-btn" aria-label="계절 이펙트 전환"></button>
    <button type="button" class="aw-dock-btn" id="aw-sfx-btn" aria-label="인터랙션 사운드 토글" aria-pressed="false"></button>
    <button type="button" class="aw-dock-btn aw-quest-btn" id="aw-quest-chip" aria-label="탐험 미션 진행 상태" aria-expanded="false"></button>
  `;
  document.body.appendChild(dock);
  updateDockUI();

  document.getElementById('aw-buddy-bubble')?.addEventListener('click', (e) => {
    clearTimeout(state.bubbleTimer);
    e.currentTarget.classList.remove('is-show');
    e.currentTarget.hidden = true;
  });

  document.getElementById('aw-mascot-buddy')?.addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    spawnEmojiBurst(r.left + r.width / 2, r.top - 8);
    state.surgeTimer = 65;
    sfx.chime();
    const lines = [TAB_BANTER[state.activeTab], ...(SEASON_BANTER[state.season] || SEASON_BANTER.winter)].filter(Boolean);
    const msg = lines[state.banterIdx % lines.length];
    state.banterIdx += 1;
    showBuddyMessage(msg);
    markQuest('season');
  });

  document.getElementById('aw-season-btn')?.addEventListener('click', () => {
    const idx = SEASONS.findIndex((s) => s.id === state.season);
    const next = SEASONS[(idx + 1) % SEASONS.length].id;
    setSeason(next, true);
  });

  document.getElementById('aw-sfx-btn')?.addEventListener('click', () => {
    state.sfxOn = !state.sfxOn;
    try {
      localStorage.setItem(SFX_KEY, state.sfxOn ? 'on' : 'off');
    } catch {}
    updateDockUI();
    if (state.sfxOn) {
      sfx.chime();
      showBuddyMessage('🔊 사운드 ON! 버튼·탭·카드 리액션에 촉각 사운드가 재생돼요.');
    } else {
      showBuddyMessage('🔇 사운드 OFF — 조용히 감상할 수 있어요.');
    }
  });

  const questBtn = document.getElementById('aw-quest-chip');
  const questPop = document.getElementById('aw-quest-pop');
  questBtn?.addEventListener('click', () => {
    if (!questPop) return;
    const open = questPop.hidden;
    questPop.hidden = !open;
    questBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    sfx.tick();
  });

  // Track nav/cmdk clicks as exploration quest
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.aw-nav-link, #aw-cmdk-trigger, #theme-toggle')) {
      markQuest('explore');
    }
    if (e.target.closest?.('.aw-seg-btn, .aw-chip')) {
      sfx.tick();
    }
  });

  // Subtle welcoming bubble once on landing briefing
  if (state.activeTab === 'briefing' && !sessionStorage.getItem('aiw-buddy-greeted')) {
    try { sessionStorage.setItem('aiw-buddy-greeted', '1'); } catch {}
    setTimeout(() => {
      const m = getSeasonMeta();
      showBuddyMessage(`${m.icon} ${m.name}! 마우스를 흔들면 눈이 흩날려요. 카드를 더블클릭해 보세요 🔥`);
    }, 1100);
  }
}

/* --------------------------------------------------------------------------
   6. Live Kinetic Marquee Ticker Ribbon on /briefing
   -------------------------------------------------------------------------- */
async function mountBriefingTicker() {
  if (state.activeTab !== 'briefing') return;
  const hero = document.querySelector('.aw-hero');
  if (!hero || document.querySelector('.aw-ticker')) return;

  const ticker = document.createElement('div');
  ticker.className = 'aw-ticker';
  ticker.setAttribute('aria-label', '실시간 AI 하이라이트 티커');
  const m = getSeasonMeta();
  const baseItems = [
    { href: '#main', tag: m.icon, text: `${m.name} · 마우스 흔들기 & 카드 더블클릭 리액션` },
  ];
  ticker.innerHTML = `<div class="aw-ticker-track"><span class="aw-ticker-item">${escapeHTML(baseItems[0].text)}</span></div>`;
  hero.after(ticker);

  try {
    const [newsRes, bmRes, starRes] = await Promise.allSettled([
      fetchJsonCached('data/news_latest.json').catch(() => null),
      fetchJsonCached('data/benchmarks_latest.json').catch(() => null),
      fetchJsonCached('data/briefing_stars_top.json').catch(() => null),
    ]);

    const items = [...baseItems];
    const news = newsRes.status === 'fulfilled' ? newsRes.value : null;
    if (news && Array.isArray(news.news)) {
      news.news.slice(0, 3).forEach((n) => {
        items.push({ href: 'news', tag: 'NEWS', text: n.title_ko || n.headline || '' });
      });
    }
    const bm = bmRes.status === 'fulfilled' ? bmRes.value : null;
    if (bm && Array.isArray(bm.model_benchmarks) && bm.model_benchmarks[0]) {
      const top = bm.model_benchmarks[0];
      items.push({ href: 'benchmarks', tag: '#1 LLM', text: `${top.model} · 종합 ${top.composite_score}점` });
    }
    const stars = starRes.status === 'fulfilled' ? starRes.value : null;
    if (stars && Array.isArray(stars.top) && stars.top[0]) {
      const st = stars.top[0];
      items.push({ href: 'starboard', tag: 'STAR', text: `${st.id} +${Number(st.delta_7d || 0).toLocaleString()}/주` });
    }

    const html = items
      .filter((it) => it.text)
      .map((it) => `<a class="aw-ticker-item" href="${it.href}"><span class="aw-ticker-tag">${escapeHTML(it.tag)}</span><span>${escapeHTML(it.text)}</span></a>`)
      .join('');
    // Duplicate track content for seamless infinite loop
    ticker.innerHTML = `<div class="aw-ticker-track">${html}${html}</div>`;
  } catch {}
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
    mountBriefingTicker();
  });
}
