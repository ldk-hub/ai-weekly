/* ==========================================================================
   AI Weekly v4 Prototype — Shared Constants, Theme, Bookmarks & URL State
   ========================================================================== */

export const THEME_KEY = 'aiw-theme';
export const NEWS_BOOKMARKS_KEY = 'aiw-news-bookmarks';
export const PLUGIN_BOOKMARKS_KEY = 'aiw-plugin-bookmarks';
export const BRIEFING_SAVED_KEY = 'aiw-briefing-saved';
export const VIEW_KEY = 'aiw-view';

export const CATEGORIES = [
  { id: 'all',     label_ko: '전체',     label_en: 'All' },
  { id: 'agent',   label_ko: '에이전트', label_en: 'Agents' },
  { id: 'skill',   label_ko: '스킬',     label_en: 'Skills' },
  { id: 'harness', label_ko: '하네스',   label_en: 'Harness' },
  { id: 'mcp',     label_ko: 'MCP',      label_en: 'MCP' },
];

export const NEWS_CATEGORIES = [
  { id: 'all',           label_ko: '전체',            label_en: 'All' },
  { id: 'threads',       label_ko: 'Threads',         label_en: 'Threads' },
  { id: 'x',             label_ko: 'X',               label_en: 'X' },
  { id: 'instagram',     label_ko: 'Instagram',       label_en: 'Instagram' },
  { id: 'bluesky',       label_ko: 'Bluesky',         label_en: 'Bluesky' },
  { id: 'geeknews',      label_ko: 'GeekNews',        label_en: 'GeekNews' },
  { id: 'hackernews',    label_ko: 'Hacker News',     label_en: 'Hacker News' },
  { id: 'aitimes',       label_ko: 'AI타임스',         label_en: 'AI Times' },
  { id: 'theverge',      label_ko: 'The Verge AI',    label_en: 'The Verge AI' },
  { id: 'techcrunch',    label_ko: 'TechCrunch AI',   label_en: 'TechCrunch AI' },
  { id: 'thedecoder',    label_ko: 'The Decoder',     label_en: 'The Decoder' },
  { id: 'simonwillison', label_ko: 'Simon Willison',  label_en: 'Simon Willison' },
  { id: 'official_lab',  label_ko: '공식 Lab',         label_en: 'Official Labs' },
  { id: 'reddit',        label_ko: 'Reddit',          label_en: 'Reddit' },
  { id: 'hfpapers',      label_ko: 'HF Daily Papers', label_en: 'HF Daily Papers' },
  { id: 'github',        label_ko: 'GitHub',          label_en: 'GitHub' },
];

export const NEWS_SIGNALS = [
  { id: 'all',      label_ko: '모든 신호',   label_en: 'All Signals', color: 'var(--text-muted)' },
  { id: 'model',    label_ko: '새 모델',     label_en: 'Models',      color: 'var(--accent)' },
  { id: 'product',  label_ko: '제품 신기능', label_en: 'Products',    color: 'var(--info)' },
  { id: 'devtool',  label_ko: '개발 도구',   label_en: 'Dev Tools',   color: 'var(--mint)' },
  { id: 'insight',  label_ko: '인사이트',    label_en: 'Insights',    color: 'var(--amber)' },
  { id: 'oss',      label_ko: '오픈소스',    label_en: 'Open Source', color: 'var(--violet)' },
  { id: 'research', label_ko: '연구·논문',   label_en: 'Research',    color: 'var(--info)' },
  { id: 'practice', label_ko: '실무 팁',     label_en: 'Practices',   color: 'var(--mint)' },
  { id: 'policy',   label_ko: '정책·규제',   label_en: 'Policy',      color: 'var(--rose)' },
];

export const PLATFORM_META = {
  x:         { id: 'x',         label: '𝕏',         fullName: 'X (Twitter)', color: '#8fa5b5' },
  threads:   { id: 'threads',   label: 'Threads',   fullName: 'Threads',     color: '#b7a6f6' },
  bluesky:   { id: 'bluesky',   label: 'Bluesky',   fullName: 'Bluesky',     color: '#38bdf8' },
  reddit:    { id: 'reddit',    label: 'Reddit',    fullName: 'Reddit',      color: '#e07a5f' },
  instagram: { id: 'instagram', label: 'Instagram', fullName: 'Instagram',   color: '#f0758a' },
};

// SSOT: Active daily news & social platforms (Reddit kept in NEWS_CATEGORIES/PLATFORM_META for archive compatibility only)
export const ACTIVE_NEWS_SOURCES = [
  { id: 'geeknews',      label: 'GeekNews' },
  { id: 'hackernews',    label: 'Hacker News' },
  { id: 'aitimes',       label: 'AI타임스' },
  { id: 'theverge',      label: 'The Verge AI' },
  { id: 'techcrunch',    label: 'TechCrunch AI' },
  { id: 'thedecoder',    label: 'The Decoder' },
  { id: 'simonwillison', label: 'Simon Willison' },
  { id: 'bluesky',       label: 'Bluesky' },
  { id: 'x',             label: 'X' },
  { id: 'threads',       label: 'Threads' },
  { id: 'instagram',     label: 'Instagram' },
  { id: 'hfpapers',      label: 'HF Daily Papers' },
];

export const ACTIVE_SOCIAL_PLATFORMS = ['x', 'threads', 'bluesky', 'instagram'];

/* --------------------------------------------------------------------------
   Theme Manager
   -------------------------------------------------------------------------- */
export function getTheme() {
  const cur = document.documentElement.dataset.theme;
  if (cur === 'light' || cur === 'dark') return cur;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return 'dark';
}

export function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = next === 'dark' ? '#060a11' : '#f3f7fa';
  });
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = next === 'dark' ? '라이트' : '다크';
    btn.setAttribute('aria-label', next === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
  }
  const mobileBtn = document.getElementById('aw-mobile-theme-toggle');
  if (mobileBtn) {
    mobileBtn.textContent = next === 'dark' ? '라이트 모드' : '다크 모드';
  }
  return next;
}

export function initTheme() {
  const theme = getTheme();
  return applyTheme(theme);
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
  applyTheme(next);
  window.dispatchEvent(new CustomEvent('aiw:themechange', { detail: { theme: next } }));
  return next;
}

/* --------------------------------------------------------------------------
   URL Query Helpers & Safe Filters
   -------------------------------------------------------------------------- */
export function getUrlParams() {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
}

export function setUrlParams(entries = {}, defaults = {}) {
  try {
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(entries)) {
      if (val === undefined || val === null || val === '') continue;
      if (defaults[key] !== undefined && val === defaults[key]) continue;
      params.set(key, String(val));
    }
    const qs = params.toString();
    const nextUrl = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
    window.history.replaceState(null, '', nextUrl);
  } catch {}
}

export function isSafeActFilter(value) {
  return value === 'all' || value === 'active' || value === 'slowing' || value === 'dormant';
}

/* --------------------------------------------------------------------------
   Bookmark Storage Helpers (Interoperable with live site localStorage)
   -------------------------------------------------------------------------- */
function readIdSet(key) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeIdSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {}
}

export function getSavedNews() {
  return readIdSet(NEWS_BOOKMARKS_KEY);
}

export function isNewsSaved(id) {
  return getSavedNews().has(String(id));
}

export function toggleSavedNews(id) {
  const key = String(id);
  const set = getSavedNews();
  let saved;
  if (set.has(key)) {
    set.delete(key);
    saved = false;
  } else {
    set.add(key);
    saved = true;
  }
  writeIdSet(NEWS_BOOKMARKS_KEY, set);
  window.dispatchEvent(new CustomEvent('aiw:bookmarkschange', { detail: { scope: 'news', id: key, saved } }));
  return saved;
}

export function getSavedPlugins() {
  return readIdSet(PLUGIN_BOOKMARKS_KEY);
}

export function isPluginSaved(id) {
  return getSavedPlugins().has(String(id));
}

export function toggleSavedPlugin(id) {
  const key = String(id);
  const set = getSavedPlugins();
  let saved;
  if (set.has(key)) {
    set.delete(key);
    saved = false;
  } else {
    set.add(key);
    saved = true;
  }
  writeIdSet(PLUGIN_BOOKMARKS_KEY, set);
  window.dispatchEvent(new CustomEvent('aiw:bookmarkschange', { detail: { scope: 'plugin', id: key, saved } }));
  return saved;
}

export function getSavedBriefing() {
  try {
    const arr = JSON.parse(localStorage.getItem(BRIEFING_SAVED_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function isBriefingSaved(type, id) {
  const sid = String(id);
  return getSavedBriefing().some((x) => x && x.type === type && String(x.id) === sid);
}

export function toggleSavedBriefing(item) {
  if (!item || !item.id) return false;
  const type = String(item.type || 'briefing');
  const id = String(item.id);
  const list = getSavedBriefing();
  const idx = list.findIndex((x) => x && x.type === type && String(x.id) === id);
  let saved;
  if (idx >= 0) {
    list.splice(idx, 1);
    saved = false;
  } else {
    list.unshift({
      type,
      id,
      title: String(item.title || id),
      url: String(item.url || ''),
      meta: String(item.meta || ''),
      savedAt: new Date().toISOString(),
    });
    saved = true;
  }
  try {
    localStorage.setItem(BRIEFING_SAVED_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {}
  window.dispatchEvent(new CustomEvent('aiw:bookmarkschange', { detail: { scope: 'briefing', type, id, saved } }));
  return saved;
}

/* --------------------------------------------------------------------------
   Shared JSON Fetch Deduplication Cache (prevents duplicate briefing/ticker/⌘K requests)
   -------------------------------------------------------------------------- */
export function fetchJsonCached(url, opts = {}) {
  const key = String(url);
  if (!window.__aiwJsonCache) {
    window.__aiwJsonCache = new Map();
  }
  const cache = window.__aiwJsonCache;
  if (!opts.bypassCache && cache.has(key)) {
    return cache.get(key);
  }
  // Reuse the small set of latest datasets, but never retain a full archive in the shell.
  const p = fetch(key, { cache: opts.cache || 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      if (key.startsWith('data/archive/') && cache.get(key) === p) cache.delete(key);
      return data;
    })
    .catch((err) => {
      if (cache.get(key) === p) cache.delete(key);
      throw err;
    });
  cache.set(key, p);
  return p;
}
