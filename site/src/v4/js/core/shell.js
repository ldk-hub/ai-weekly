/* ==========================================================================
   AI Weekly v4 Prototype — Unified Shell, Topbar, ⌘K Search, Subscribe & Footer
   ========================================================================== */

import { escapeHTML, safeUrl, showToast, closeModal, closeDrawer, initAvatarFallback } from './dom.js';
import { initTheme, toggleTheme, fetchJsonCached } from './state.js';
import { initMotion } from './motion.js';
import { initPlayground } from './playground.js';

const PRIMARY_TABS = [
  { id: 'briefing',   href: 'briefing',   label: '브리핑' },
  { id: 'plugins',    href: './',         label: '인기 플러그인' },
  { id: 'news',       href: 'news',       label: 'AI 뉴스' },
  { id: 'social',     href: 'social',     label: '소셜 피드' },
  { id: 'starboard',  href: 'starboard',  label: '스타보드' },
  { id: 'benchmarks', href: 'benchmarks', label: '점유율·성능' },
];

const GITHUB_PROFILE_URL = 'https://github.com/ldk-hub';

function githubIconSvgHTML(size = 14) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>`;
}

const QUICK_JUMP_ITEMS = PRIMARY_TABS.map((t) => ({
  id: `tab:${t.id}`,
  group: '탭 이동',
  title: t.label,
  subtitle: `${t.href} 페이지로 이동`,
  badge: '이동',
  url: t.href,
  external: false,
}));
QUICK_JUMP_ITEMS.push({
  id: 'tab:sanctuary',
  group: '탭 이동',
  title: '위클리 서울 3D (위클리월드)',
  subtitle: '4600m 서울 오픈월드 & 그랑프리 3D 스테이지',
  badge: '3D',
  url: 'sanctuary',
  external: false,
});
QUICK_JUMP_ITEMS.push({
  id: 'ext:github-profile',
  group: '외부 링크',
  title: 'GitHub 프로필 (@ldk-hub)',
  subtitle: 'https://github.com/ldk-hub 로 이동',
  badge: 'GitHub',
  url: GITHUB_PROFILE_URL,
  external: true,
});

const pageSearchItems = [];
let globalSearchItems = [];
let globalSearchLoaded = false;
let globalSearchPromise = null;
let cmdkSelectedIdx = 0;
let cmdkPrevFocus = null;
let currentSearchPlaceholder = '플러그인, 뉴스, 모델, 스타보드 검색…';
let globalKeybindsBound = false;

function mascotSvgHTML() {
  return `<svg class="aw-mascot" width="44" height="30" viewBox="-220 -195 440 285" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="awHeaderGeminiGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4285F4"/>
        <stop offset="35%" stop-color="#9B72CB"/>
        <stop offset="70%" stop-color="#D96570"/>
        <stop offset="100%" stop-color="#1BA1E3"/>
      </linearGradient>
    </defs>
    <g>
      <rect x="-70" y="45" width="16" height="30" fill="#B95B3D"/>
      <rect x="-40" y="45" width="16" height="30" fill="#D97757"/>
      <rect x="24" y="45" width="16" height="30" fill="#D97757"/>
      <rect x="54" y="45" width="16" height="30" fill="#B95B3D"/>
      <rect x="-85" y="-65" width="170" height="110" fill="#D97757"/>
      <rect x="-85" y="-65" width="170" height="15" fill="#E58768"/>
      <rect x="-85" y="30" width="170" height="15" fill="#B95B3D"/>
      <g class="aw-mascot-arm-l">
        <rect x="-100" y="-20" width="15" height="30" fill="#D97757"/>
        <rect x="-115" y="-35" width="15" height="30" fill="#E58768"/>
        <rect x="-115" y="-50" width="15" height="15" fill="#E58768"/>
        <g transform="translate(-125, -105)">
          <path transform="translate(-74.4, -74.4) scale(6.2)" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" fill="url(#awHeaderGeminiGrad)"/>
        </g>
      </g>
      <g class="aw-mascot-arm-r">
        <rect x="85" y="-20" width="15" height="30" fill="#D97757"/>
        <rect x="100" y="-35" width="15" height="30" fill="#E58768"/>
        <rect x="100" y="-50" width="15" height="15" fill="#E58768"/>
        <g transform="translate(125, -105)">
          <path transform="translate(-74.4, -74.4) scale(6.2)" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" fill="#10A37F"/>
        </g>
      </g>
      <rect x="-42" y="-20" width="15" height="30" fill="#2B2523"/>
      <rect x="27" y="-20" width="15" height="30" fill="#2B2523"/>
    </g>
  </svg>`;
}

/* --------------------------------------------------------------------------
   Substack Subscribe Widget Helper
   -------------------------------------------------------------------------- */
export function renderSubscribeWidgetHTML(sourceUrl = 'https://ldk-hub.github.io/ai-weekly/') {
  const safeSrc = escapeHTML(safeUrl(sourceUrl, 'https://ldk-hub.github.io/ai-weekly/'));
  return `<div class="aw-subscribe" id="subscribe-wrapper">
    <span class="aw-subscribe-hint">매주 월요일, AI위클리 핵심 요약을 메일로 받아보세요</span>
    <button class="aw-btn" id="subscribe-open" type="button" aria-expanded="false">
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1.5" y="3.5" width="13" height="9" rx="2"/><path d="m2 4.5 6 4 6-4"/></svg>
      <span>메일 구독</span>
    </button>
    <form class="aw-subscribe-form" id="subscribe-form" hidden action="https://rlaalstn.substack.com/api/v1/free?nojs=true" method="post" target="_blank">
      <input type="hidden" name="first_url" value="${safeSrc}" />
      <input type="hidden" name="source" value="subscribe_widget" />
      <input type="email" name="email" autocomplete="email" required placeholder="이메일 주소 입력" aria-label="이메일 구독 주소" />
      <button type="submit" class="aw-btn aw-btn--primary">구독하기</button>
      <button type="button" class="aw-btn aw-btn--ghost" id="subscribe-close" aria-label="구독 입력 닫기">✕</button>
    </form>
  </div>`;
}

function bindSubscribeWidget() {
  const openBtn = document.getElementById('subscribe-open');
  const form = document.getElementById('subscribe-form');
  const closeBtn = document.getElementById('subscribe-close');
  if (!openBtn || !form) return;

  openBtn.addEventListener('click', () => {
    form.hidden = false;
    openBtn.hidden = true;
    openBtn.setAttribute('aria-expanded', 'true');
    form.querySelector('input[type="email"]')?.focus();
  });

  closeBtn?.addEventListener('click', () => {
    form.hidden = true;
    openBtn.hidden = false;
    openBtn.setAttribute('aria-expanded', 'false');
    openBtn.focus();
  });

  form.addEventListener('submit', () => {
    showToast('Substack 구독 페이지로 이동합니다');
  });
}

/* --------------------------------------------------------------------------
   Universal ⌘K Command Palette & Cross-Tab Lazy Index
   -------------------------------------------------------------------------- */
export function registerSearchItems(items = []) {
  if (!Array.isArray(items)) return;
  const seen = new Set();
  pageSearchItems.length = 0;
  for (const it of items) {
    if (!it || !it.title) continue;
    const key = String(it.id || `${it.group || '항목'}:${it.title}`);
    if (seen.has(key)) continue;
    seen.add(key);
    pageSearchItems.push({
      id: key,
      group: String(it.group || '현재 페이지'),
      title: String(it.title),
      subtitle: String(it.subtitle || ''),
      badge: String(it.badge || ''),
      url: it.url ? safeUrl(it.url, '#') : '',
      external: Boolean(it.external),
      onSelect: typeof it.onSelect === 'function' ? it.onSelect : null,
      keywords: String(it.keywords || '').toLowerCase(),
    });
  }
}

window.__aiwRegisterSearch = registerSearchItems;

async function ensureGlobalSearchDataset() {
  if (globalSearchLoaded) return;
  if (globalSearchPromise) return globalSearchPromise;

  globalSearchPromise = (async () => {
    const [latestRes, newsRes, bmRes, starsRes, socialRes] = await Promise.allSettled([
      fetchJsonCached('data/latest.json').catch(() => null),
      fetchJsonCached('data/news_latest.json').catch(() => null),
      fetchJsonCached('data/benchmarks_latest.json').catch(() => null),
      fetchJsonCached('data/briefing_stars_top.json').catch(() => null),
      fetchJsonCached('data/social_latest.json').catch(() => null),
    ]);

    const items = [];
    const latest = latestRes.status === 'fulfilled' ? latestRes.value : null;
    if (latest) {
      const plugins = [...(latest.rising || []), ...(latest.classic || [])];
      for (const p of plugins) {
        items.push({
          id: `plugin:${p.id}`,
          group: '인기 플러그인',
          title: p.title_ko || p.name || p.id,
          subtitle: p.summary_ko || p.catchphrase || p.id,
          badge: p.category || 'tool',
          url: `./?q=${encodeURIComponent(p.name || p.id)}`,
          external: false,
          keywords: `${p.id} ${p.name || ''} ${(p.tags || []).join(' ')}`.toLowerCase(),
        });
      }
    }

    const news = newsRes.status === 'fulfilled' ? newsRes.value : null;
    if (news && Array.isArray(news.news)) {
      for (const n of news.news) {
        items.push({
          id: `news:${n.id}`,
          group: 'AI 뉴스',
          title: n.title_ko || n.headline || n.id,
          subtitle: `${n.category_name || n.category_id || ''} · ${n.signal_name || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''),
          badge: n.signal_name || '뉴스',
          url: safeUrl(n.url, 'news'),
          external: Boolean(n.url && /^https?:\/\//.test(n.url)),
          keywords: `${(n.tags || []).join(' ')} ${n.headline || ''}`.toLowerCase(),
        });
      }
    }

    const bm = bmRes.status === 'fulfilled' ? bmRes.value : null;
    if (bm && Array.isArray(bm.model_benchmarks)) {
      for (const m of bm.model_benchmarks) {
        items.push({
          id: `model:${m.model}`,
          group: '모델 벤치마크',
          title: m.model,
          subtitle: `${m.provider} · 종합 ${m.composite_score ?? '—'} · Elo ${m.arena_elo ?? '—'}`,
          badge: m.provider || 'LLM',
          url: `benchmarks?q=${encodeURIComponent(m.model)}`,
          external: false,
          keywords: `${m.model} ${m.provider} ${m.badge_type || ''}`.toLowerCase(),
        });
      }
    }

    const stars = starsRes.status === 'fulfilled' ? starsRes.value : null;
    if (stars && Array.isArray(stars.top)) {
      for (const r of stars.top) {
        items.push({
          id: `star:${r.id}`,
          group: '스타보드 Top 10',
          title: r.id,
          subtitle: r.desc || `★ ${Number(r.stars || 0).toLocaleString()} (+${Number(r.delta_7d || 0).toLocaleString()}/주)`,
          badge: `+${Number(r.delta_7d || 0).toLocaleString()}`,
          url: `starboard?q=${encodeURIComponent(r.id)}`,
          external: false,
          keywords: `${r.id} ${r.language || ''} ${r.desc || ''}`.toLowerCase(),
        });
      }
    }

    const social = socialRes.status === 'fulfilled' ? socialRes.value : null;
    if (social && Array.isArray(social.items)) {
      for (const s of social.items) {
        const plat = String(s.platform || 'social');
        items.push({
          id: `social:${s.id}`,
          group: '소셜 피드',
          title: s.title_ko || s.author || s.id,
          subtitle: `${plat.toUpperCase()} · ${s.author || ''} · ${String(s.summary_ko || '').replace(/\s+/g, ' ').slice(0, 72)}`,
          badge: plat,
          url: `social?q=${encodeURIComponent(s.title_ko || s.author || '')}`,
          external: false,
          keywords: `${plat} ${s.author || ''} ${(s.tags || []).join(' ')} ${s.summary_ko || ''}`.toLowerCase(),
        });
      }
    }

    globalSearchItems = items;
    globalSearchLoaded = true;
  })();

  return globalSearchPromise;
}

function getFilteredCmdkItems(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return [...QUICK_JUMP_ITEMS, ...pageSearchItems.slice(0, 6), ...globalSearchItems.slice(0, 8)].slice(0, 18);
  }

  const seen = new Set();
  const results = [];
  for (const group of [pageSearchItems, globalSearchItems, QUICK_JUMP_ITEMS]) {
    for (const it of group) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      const hay = `${it.title} ${it.subtitle} ${it.badge} ${it.group} ${it.keywords || ''}`.toLowerCase();
      if (hay.includes(q)) results.push(it);
      if (results.length === 24) return results;
    }
  }
  return results;
}

function ensureCmdkEl() {
  let el = document.getElementById('aw-cmdk');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'aw-cmdk';
  el.className = 'aw-cmdk';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="aw-modal-backdrop" data-cmdk-close></div>
    <div class="aw-cmdk-panel" role="dialog" aria-modal="true" aria-label="통합 검색">
      <div class="aw-cmdk-input-row">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--text-muted)" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>
        <input id="aw-cmdk-input" type="search" role="combobox" aria-controls="aw-cmdk-list" aria-expanded="true" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${escapeHTML(currentSearchPlaceholder)}" aria-label="통합 검색어 입력" />
        <button type="button" class="aw-btn aw-btn--ghost" data-cmdk-close aria-label="검색 닫기" style="min-height:28px;padding:0 8px;">Esc</button>
      </div>
      <div class="aw-cmdk-list" id="aw-cmdk-list" role="listbox" aria-label="검색 결과"></div>
      <div class="aw-cmdk-footer">
        <span>↑↓ 이동 · Enter 열기 · Esc 닫기</span>
        <span class="mono">AI Weekly ⌘K</span>
      </div>
    </div>
  `;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-cmdk-close]')) {
      closeCommandPalette();
      return;
    }
    const itemBtn = e.target.closest('[data-cmdk-idx]');
    if (itemBtn) {
      const idx = Number(itemBtn.dataset.cmdkIdx);
      activateCmdkItem(idx);
    }
  });
  const input = el.querySelector('#aw-cmdk-input');
  input?.addEventListener('input', () => {
    cmdkSelectedIdx = 0;
    renderCmdkList(input.value);
  });
  input?.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const options = el.querySelectorAll('[data-cmdk-idx]');
      if (!options.length) return;
      options[cmdkSelectedIdx]?.setAttribute('aria-selected', 'false');
      const step = e.key === 'ArrowDown' ? 1 : -1;
      cmdkSelectedIdx = (cmdkSelectedIdx + step + options.length) % options.length;
      const current = options[cmdkSelectedIdx];
      current.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activateCmdkItem(cmdkSelectedIdx);
    }
  });
  document.body.appendChild(el);
  return el;
}

function renderCmdkList(query = '') {
  const listEl = document.getElementById('aw-cmdk-list');
  if (!listEl) return;
  const items = getFilteredCmdkItems(query);
  const input = document.getElementById('aw-cmdk-input');
  if (!items.length) {
    input.removeAttribute('aria-activedescendant');
    listEl.innerHTML = `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:var(--text-sm);">일치하는 결과가 없습니다. 다른 키워드로 검색해 보세요.</div>`;
    return;
  }
  if (cmdkSelectedIdx >= items.length) cmdkSelectedIdx = 0;

  let lastGroup = null;
  let html = '';
  items.forEach((it, idx) => {
    if (it.group !== lastGroup) {
      lastGroup = it.group;
      html += `<div class="aw-cmdk-group-label">${escapeHTML(lastGroup)}</div>`;
    }
    const sel = idx === cmdkSelectedIdx ? 'true' : 'false';
    html += `<button type="button" class="aw-cmdk-item" role="option" id="aw-option-${idx}" tabindex="-1" aria-selected="${sel}" data-cmdk-idx="${idx}">
      <div style="min-width:0;flex:1;">
        <div class="aw-cmdk-item-title">${escapeHTML(it.title)}</div>
        ${it.subtitle ? `<div class="aw-cmdk-item-sub">${escapeHTML(it.subtitle)}</div>` : ''}
      </div>
      ${it.badge ? `<span class="aw-pill">${escapeHTML(it.badge)}</span>` : ''}
    </button>`;
  });
  listEl.innerHTML = html;
  input.setAttribute('aria-activedescendant', `aw-option-${cmdkSelectedIdx}`);
  listEl.scrollTop = 0;
}

function activateCmdkItem(idx) {
  const input = document.getElementById('aw-cmdk-input');
  const items = getFilteredCmdkItems(input?.value || '');
  const chosen = items[idx];
  if (!chosen) return;
  closeCommandPalette();
  if (chosen.onSelect) {
    chosen.onSelect();
    return;
  }
  if (chosen.url) {
    if (chosen.external) {
      window.open(chosen.url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = chosen.url;
    }
  }
}

export function openCommandPalette() {
  const el = ensureCmdkEl();
  const input = el.querySelector('#aw-cmdk-input');
  if (input) input.placeholder = currentSearchPlaceholder;
  if (!el.classList.contains('open')) cmdkPrevFocus = document.activeElement;
  cmdkSelectedIdx = 0;
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  renderCmdkList(input?.value || '');
  input?.focus();
  if (!globalSearchLoaded) {
    ensureGlobalSearchDataset().then(() => {
      if (el.classList.contains('open')) {
        renderCmdkList(input?.value || '');
      }
    });
  }
}

export function closeCommandPalette() {
  const el = document.getElementById('aw-cmdk');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('.aw-modal.open')) document.body.classList.remove('modal-open');
  el.querySelector('#aw-cmdk-list').replaceChildren();
  el.querySelector('#aw-cmdk-input').removeAttribute('aria-activedescendant');
  if (cmdkPrevFocus && typeof cmdkPrevFocus.focus === 'function') {
    cmdkPrevFocus.focus();
  }
  cmdkPrevFocus = null;
}

/* --------------------------------------------------------------------------
   Topbar, Mobile Nav Drawer, Footer & Back-to-Top Mounting
   -------------------------------------------------------------------------- */
function renderTopbarHTML(activeTab) {
  const navLinks = PRIMARY_TABS.map((t) => {
    const isActive = t.id === activeTab;
    return `<a href="${t.href}" class="aw-nav-link${isActive ? ' is-active' : ''}"${isActive ? ' aria-current="page"' : ''}><span>${escapeHTML(t.label)}</span></a>`;
  }).join('');

  const mobileLinks = PRIMARY_TABS.map((t) => {
    const isActive = t.id === activeTab;
    return `<a href="${t.href}" class="aw-mobile-nav-link"${isActive ? ' aria-current="page"' : ''}><span>${escapeHTML(t.label)}</span>${isActive ? '<span class="aw-badge aw-badge--accent">현재</span>' : ''}</a>`;
  }).join('');

  const isWorld = activeTab === 'sanctuary';

  return `
    <div class="container aw-topbar-inner">
      <a href="./" class="aw-brand" aria-label="AI위클리 홈">
        ${mascotSvgHTML()}
        <span class="aw-brand-text">
          <span class="aw-brand-name">AI위클리</span>
        </span>
      </a>

      <nav class="aw-nav" aria-label="주요 메뉴">
        ${navLinks}
      </nav>

      <div class="aw-actions">
        <button type="button" class="aw-action-btn" id="aw-cmdk-trigger" aria-label="통합 검색 열기 (단축키 Command+K)">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>
          <span class="hide-mobile">검색</span>
          <kbd class="aw-kbd hide-mobile">⌘K</kbd>
        </button>
        <a href="sanctuary" class="aw-world-btn hide-mobile${isWorld ? ' is-active' : ''}"${isWorld ? ' aria-current="page"' : ''} aria-label="위클리 서울 3D 오픈월드">
          <span>위클리 서울 3D</span>
        </a>
        <a href="${GITHUB_PROFILE_URL}" class="aw-gh-btn" target="_blank" rel="noopener noreferrer" aria-label="ldk-hub GitHub 프로필로 이동 (새 탭)">
          ${githubIconSvgHTML(14)}
          <span>GitHub</span>
          <span class="hide-mobile" aria-hidden="true">↗</span>
        </a>
        <button type="button" class="aw-action-btn hide-mobile" id="theme-toggle" title="테마 전환">라이트</button>
        <button type="button" class="aw-mobile-nav-btn" id="aw-mobile-nav-btn" aria-expanded="false" aria-controls="aw-mobile-drawer" aria-label="메뉴 열기">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div>

    <div class="aw-mobile-drawer" id="aw-mobile-drawer" hidden>
      <nav class="aw-mobile-nav-grid" aria-label="모바일 주요 메뉴">
        ${mobileLinks}
      </nav>
      <div class="aw-mobile-drawer-actions">
        <a href="sanctuary" class="aw-world-btn${isWorld ? ' is-active' : ''}"${isWorld ? ' aria-current="page"' : ''}>위클리 서울 3D</a>
        <a class="aw-gh-btn" href="${GITHUB_PROFILE_URL}" target="_blank" rel="noopener noreferrer">${githubIconSvgHTML(14)}<span>GitHub @ldk-hub ↗</span></a>
        <button type="button" class="aw-action-btn" id="aw-mobile-theme-toggle">라이트 모드</button>
        <a class="aw-action-btn" href="https://github.com/ldk-hub/ai-weekly" target="_blank" rel="noopener noreferrer">저장소 ↗</a>
      </div>
    </div>
  `;
}

function renderFooterHTML(subscribeSourceUrl = 'https://ldk-hub.github.io/ai-weekly/') {
  const links = PRIMARY_TABS.map((t) => `<a href="${t.href}">${escapeHTML(t.label)}</a>`).join('');
  return `
    <div class="container aw-footer-stack">
      <div class="aw-footer-subscribe">
        ${renderSubscribeWidgetHTML(subscribeSourceUrl)}
      </div>
      <div class="aw-footer-inner">
        <span>AI위클리 · Claude Code · AI 뉴스 · 스타보드 · 프론티어 벤치마크</span>
        <nav class="aw-footer-links" aria-label="푸터 메뉴">
          ${links}
          <a href="sanctuary">위클리 서울 3D</a>
          <a href="${GITHUB_PROFILE_URL}" target="_blank" rel="noopener noreferrer">GitHub @ldk-hub ↗</a>
          <a href="https://github.com/ldk-hub/ai-weekly" target="_blank" rel="noopener noreferrer">저장소 ↗</a>
        </nav>
      </div>
    </div>
  `;
}

function setupBackToTop() {
  let btn = document.getElementById('aw-back-to-top');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'aw-back-to-top';
    btn.type = 'button';
    btn.className = 'aw-back-to-top';
    btn.setAttribute('aria-label', '맨 위로 이동');
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg>`;
    btn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.body.appendChild(btn);
  }
  const onScroll = () => {
    btn.classList.toggle('is-visible', window.scrollY > 360);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function navigateTabList(e) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const group = e.target.closest('[role=tablist]');
  if (!group) return;
  const tabs = [...group.querySelectorAll('[role=tab]:not(:disabled)')];
  const index = tabs.indexOf(e.target);
  if (index < 0) return;
  e.preventDefault();
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
    : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  const tab = tabs[next];
  tab.focus();
  tab.click();
  // The social filter and benchmark panel rebuild their controls on selection.
  if (!tab.isConnected) {
    const replacement = tab.id ? document.getElementById(tab.id) : group.querySelector('[aria-selected=true]');
    replacement?.focus({ preventScroll: true });
  }
}

function keepFocusInDialog(e, dialog) {
  const focusable = [...dialog.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first) return;
  if (!focusable.includes(e.target) || e.target === (e.shiftKey ? first : last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

function bindGlobalKeys() {
  if (globalKeybindsBound) return;
  globalKeybindsBound = true;

  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    // ⌘K / Ctrl+K opens universal command palette
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const cmdk = document.getElementById('aw-cmdk');
      if (cmdk && cmdk.classList.contains('open')) {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
      return;
    }

    const dialog = document.querySelector('.aw-cmdk.open [role=dialog]') ||
      document.querySelector('.aw-modal.open [role=dialog], .aw-drawer.open [role=dialog]');
    if (dialog && e.key !== 'Escape') {
      if (e.key === 'Tab') keepFocusInDialog(e, dialog);
      return;
    }
    navigateTabList(e);
    const active = document.activeElement;
    const isTyping = active && (
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.isContentEditable
    );

    // '/' focuses page search input if available, otherwise opens Command Palette
    if (e.key === '/' && !isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const searchEl = document.querySelector('main input[type="search"]:not([hidden] *)');
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
        searchEl.select?.();
      } else {
        e.preventDefault();
        openCommandPalette();
      }
      return;
    }

    // Escape closes top-most overlay
    if (e.key === 'Escape') {
      const cmdk = document.getElementById('aw-cmdk');
      if (cmdk && cmdk.classList.contains('open')) {
        e.preventDefault();
        closeCommandPalette();
        return;
      }
      // Close custom page modals/drawers too
      const openDrawerEl = document.getElementById('aw-drawer');
      if (openDrawerEl && openDrawerEl.classList.contains('open')) {
        closeDrawer();
        return;
      }
      const openModalEl = document.getElementById('aw-modal') || document.getElementById('modal');
      if (openModalEl && openModalEl.classList.contains('open')) {
        closeModal();
        return;
      }
      const mobileBtn = document.getElementById('aw-mobile-nav-btn');
      if (mobileBtn?.getAttribute('aria-expanded') === 'true') {
        mobileBtn.click();
        mobileBtn.focus();
      }
    }
  });
}

export function initShell({
  activeTab = 'plugins',
  showSubscribe = false,
  searchPlaceholder = '플러그인, 뉴스, 모델, 스타보드 검색…',
  subscribeSourceUrl = 'https://ldk-hub.github.io/ai-weekly/',
} = {}) {
  currentSearchPlaceholder = searchPlaceholder;
  document.querySelectorAll('.ssr-snapshot').forEach((el) => el.remove());

  // Mount Topbar
  let topbarMount = document.getElementById('aw-topbar-mount');
  if (!topbarMount) {
    topbarMount = document.createElement('header');
    topbarMount.id = 'aw-topbar-mount';
    topbarMount.className = 'aw-topbar';
    topbarMount.setAttribute('role', 'banner');
    const skip = document.querySelector('.skip-link');
    if (skip && skip.parentNode) {
      skip.after(topbarMount);
    } else {
      document.body.prepend(topbarMount);
    }
  } else {
    topbarMount.className = 'aw-topbar';
    topbarMount.setAttribute('role', 'banner');
  }
  topbarMount.innerHTML = renderTopbarHTML(activeTab);

  // Sync Theme after mounting buttons
  initTheme();
  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);
  document.getElementById('aw-mobile-theme-toggle')?.addEventListener('click', toggleTheme);

  // Mobile Nav Drawer Toggle
  const mobileBtn = document.getElementById('aw-mobile-nav-btn');
  const mobileDrawer = document.getElementById('aw-mobile-drawer');
  mobileBtn?.addEventListener('click', () => {
    if (!mobileDrawer) return;
    const willOpen = mobileDrawer.hidden;
    mobileDrawer.hidden = !willOpen;
    mobileBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    mobileBtn.setAttribute('aria-label', willOpen ? '메뉴 닫기' : '메뉴 열기');
  });
  document.addEventListener('click', e => {
    if (mobileDrawer && !mobileDrawer.hidden && !topbarMount.contains(e.target)) mobileBtn.click();
  });
  window.matchMedia('(max-width: 900px)').addEventListener('change', () => {
    if (!mobileDrawer.hidden) mobileBtn.click();
  });

  // ⌘K trigger
  document.getElementById('aw-cmdk-trigger')?.addEventListener('click', openCommandPalette);

  // Unified Footer with consolidated Substack Subscribe widget (showSubscribe kept as no-op for API compat)
  void showSubscribe;
  let footerMount = document.getElementById('aw-footer-mount');
  if (!footerMount) {
    footerMount = document.createElement('footer');
    footerMount.id = 'aw-footer-mount';
    footerMount.className = 'aw-footer';
    document.body.appendChild(footerMount);
  } else {
    footerMount.className = 'aw-footer';
  }
  footerMount.innerHTML = renderFooterHTML(subscribeSourceUrl);
  bindSubscribeWidget();

  setupBackToTop();
  bindGlobalKeys();
  initAvatarFallback();
  initMotion();
  initPlayground({ activeTab });

  return {
    registerSearchItems,
    openCommandPalette,
    closeCommandPalette,
  };
}
