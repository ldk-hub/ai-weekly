/* ==========================================================================
   AI Weekly v4 Prototype — Core DOM, Security, Formatting & Overlay Helpers
   ========================================================================== */

const HTML_ESC_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESC_MAP[ch]);
}

export function safeUrl(url, fallback = '#') {
  const raw = String(url ?? '').trim();
  if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw) || raw.startsWith('//')) return fallback;
  if (raw.startsWith('#')) return raw;
  if (raw.startsWith('./') || /^(?:briefing|news|social|starboard|benchmarks|sanctuary|admin)(?:[?#].*)?$/.test(raw)) {
    return raw;
  }
  if (raw.startsWith('/')) {
    return '.' + raw;
  }
  try {
    const parsed = new URL(raw, 'https://ldk-hub.github.io/ai-weekly/');
    if (!parsed.username && !parsed.password && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
      return parsed.href;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function safeRepoId(id) {
  const clean = String(id ?? '').trim();
  if (!clean || clean.includes('..')) return '';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) return '';
  const [owner, repo] = clean.split('/');
  if (owner === '.' || repo === '.' || owner === '..' || repo === '..') return '';
  return clean;
}

export function formatRepoId(id) {
  if (!id) return '';
  const clean = safeRepoId(id);
  const [owner, ...rest] = clean.split('/');
  const name = rest.join('/');
  if (!name) return `<span class="name">${escapeHTML(owner)}</span>`;
  return `<span class="owner">${escapeHTML(owner)}</span><span class="slash">/</span><span class="name">${escapeHTML(name)}</span>`;
}

export function safeCssColor(color, fallback = 'var(--accent)') {
  const raw = String(color ?? '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(raw)) return raw;
  if (/^var\(--[a-zA-Z0-9_-]+\)$/.test(raw)) return raw;
  return fallback;
}

export function formatNum(n, digits = 0) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatStars(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  if (num >= 1000000) return `${(num / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 10000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return num.toLocaleString('en-US');
}

export function formatKstDate(iso, withTime = false) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const kst = new Date(ms + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  if (!withTime) return `${y}.${m}.${d}`;
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}.${m}.${d} ${hh}:${mm} KST`;
}

export function timeAgo(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffMs = Date.now() - ms;
  if (diffMs < 0) return formatKstDate(iso);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return '방금';
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return formatKstDate(iso);
}

export function isSuspiciousVelocity(item) {
  if (!item) return false;
  if (item.v7d_estimated === true) return true;
  const stars = Number(item.stars ?? item.currentStars) || 0;
  const v7d = Number(item.velocity_7d ?? item.weekly_stars ?? item.velocity ?? item.delta_7d) || 0;
  if (v7d <= 0) return false;
  if (v7d >= 10000) return true;
  const baseline = Math.max(stars - v7d, 1);
  return (v7d / baseline) > 0.5;
}

const CLI_PREFIX_RE = /^(?:npx|npm|pnpm|yarn|bun|bunx|git|claude|uv|uvx|pip|pip3|brew|curl|docker|cargo|gh|python|python3)\b/i;

export function isValidCliCommand(hint) {
  const s = String(hint ?? '').trim();
  if (!s || s.length > 160) return false;
  if (/readme|참고|문서|설치\s*방법|homepage/i.test(s) && !CLI_PREFIX_RE.test(s)) return false;
  return CLI_PREFIX_RE.test(s);
}

const PLATFORM_SVG_COLORS = {
  x:          { bg: 'var(--plat-x-bg)',          fg: 'var(--plat-x-fg)',          text: '𝕏' },
  threads:    { bg: 'var(--plat-threads-bg)',    fg: 'var(--plat-threads-fg)',    text: '@' },
  reddit:     { bg: 'var(--plat-reddit-bg)',     fg: 'var(--plat-reddit-fg)',     text: 'r/' },
  instagram:  { bg: 'var(--plat-instagram-bg)',  fg: 'var(--plat-instagram-fg)',  text: 'IG' },
  geeknews:   { bg: 'var(--plat-geeknews-bg)',   fg: 'var(--plat-geeknews-fg)',   text: 'GN' },
  hackernews: { bg: 'var(--plat-hackernews-bg)', fg: 'var(--plat-hackernews-fg)', text: 'HN' },
  aitimes:    { bg: 'var(--plat-aitimes-bg)',    fg: 'var(--plat-aitimes-fg)',    text: 'AI' },
  bluesky:    { bg: 'var(--plat-bluesky-bg)',    fg: 'var(--plat-bluesky-fg)',    text: 'BS' },
  hfpapers:   { bg: 'var(--plat-hfpapers-bg)',   fg: 'var(--plat-hfpapers-fg)',   text: 'HF' },
  github:        { bg: 'var(--plat-github-bg)',        fg: 'var(--plat-github-fg)',        text: 'GH' },
  claude:        { bg: 'var(--plat-claude-bg)',        fg: 'var(--plat-claude-fg)',        text: 'CC' },
  theverge:      { bg: 'var(--plat-theverge-bg)',      fg: 'var(--plat-theverge-fg)',      text: 'TV' },
  techcrunch:    { bg: 'var(--plat-techcrunch-bg)',    fg: 'var(--plat-techcrunch-fg)',    text: 'TC' },
  thedecoder:    { bg: 'var(--plat-thedecoder-bg)',    fg: 'var(--plat-thedecoder-fg)',    text: 'TD' },
  simonwillison: { bg: 'var(--plat-simonwillison-bg)', fg: 'var(--plat-simonwillison-fg)', text: 'SW' },
  official_lab:  { bg: 'var(--plat-official_lab-bg)',  fg: 'var(--plat-official_lab-fg)',  text: 'LB' },
};

const PALETTE_SWATCHES = [
  ['var(--badge-bg-1)', 'var(--badge-ink-1)'],
  ['var(--badge-bg-2)', 'var(--badge-ink-2)'],
  ['var(--badge-bg-3)', 'var(--badge-ink-3)'],
  ['var(--badge-bg-4)', 'var(--badge-ink-4)'],
  ['var(--badge-bg-5)', 'var(--badge-ink-5)'],
  ['var(--badge-bg-6)', 'var(--badge-ink-6)'],
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const MEDIA_FAVICON_DOMAINS = {
  aitimes: 'aitimes.com',
  geeknews: 'news.hada.io',
  hackernews: 'news.ycombinator.com',
  hfpapers: 'huggingface.co',
  theverge: 'theverge.com',
  techcrunch: 'techcrunch.com',
  thedecoder: 'the-decoder.com',
  simonwillison: 'simonwillison.net',
};

function appendGitHubSizeParam(url) {
  const s = String(url || '');
  if (!s) return '';
  if (/^https:\/\/github\.com\/[^/?#]+\.png$/i.test(s)) {
    return `${s}?size=80`;
  }
  if (/^https:\/\/avatars\.githubusercontent\.com\//i.test(s) && !/[?&](?:s|size)=/i.test(s)) {
    return `${s}${s.includes('?') ? '&' : '?'}s=80`;
  }
  return s;
}

export function githubAvatarUrl(owner, explicitUrl = '') {
  const explicit = String(explicitUrl || '').trim();
  if (explicit && /^https?:\/\//i.test(explicit)) {
    const safe = safeUrl(explicit, '');
    if (safe) {
      return appendGitHubSizeParam(safe);
    }
  }
  const cleanOwner = String(owner || '').replace(/^@/, '').trim();
  if (cleanOwner && !cleanOwner.includes('..') && /^[A-Za-z0-9._-]+$/.test(cleanOwner)) {
    return `https://github.com/${encodeURIComponent(cleanOwner)}.png?size=80`;
  }
  return '';
}

export function faviconAvatarUrl(domainOrUrl) {
  const raw = String(domainOrUrl || '').trim();
  if (!raw) return '';
  let host = '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
  if (!host || !host.includes('.') || /\s/.test(host)) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
}

export function formatAuthorHandle(rawAuthor, platform = '') {
  const raw = String(rawAuthor || '').trim();
  if (!raw || raw.toLowerCase() === 'unknown') return '';
  const plat = String(platform || '').toLowerCase().trim();
  if (['x', 'twitter', 'instagram', 'threads', 'bluesky'].includes(plat)) {
    const handle = raw.replace(/^@+/, '').trim();
    return handle ? `@${handle}` : '';
  }
  return raw;
}

export function resolveAuthorProfileUrl(platform = '', rawAuthor = '') {
  const plat = String(platform || '').toLowerCase().trim();
  const raw = String(rawAuthor || '').trim();
  if (!raw || raw.toLowerCase() === 'unknown') return '';
  const handle = raw.replace(/^@+/, '').trim();
  if (!handle) return '';

  if (plat === 'x' || plat === 'twitter') {
    return /^[A-Za-z0-9_]{1,30}$/.test(handle) ? `https://x.com/${encodeURIComponent(handle)}` : '';
  }
  if (plat === 'instagram') {
    return /^[A-Za-z0-9._]{1,40}$/.test(handle) ? `https://www.instagram.com/${encodeURIComponent(handle)}/` : '';
  }
  if (plat === 'threads') {
    return /^[A-Za-z0-9._]{1,40}$/.test(handle) ? `https://www.threads.com/@${encodeURIComponent(handle)}` : '';
  }
  if (plat === 'bluesky') {
    return /^[A-Za-z0-9.:_-]{1,100}$/.test(handle) ? `https://bsky.app/profile/${encodeURIComponent(handle)}` : '';
  }
  if (plat === 'github') {
    return !handle.includes('..') && /^[A-Za-z0-9._-]+$/.test(handle) ? `https://github.com/${encodeURIComponent(handle)}` : '';
  }
  if (plat === 'hackernews') {
    return /^[A-Za-z0-9_-]{1,40}$/.test(handle) ? `https://news.ycombinator.com/user?id=${encodeURIComponent(handle)}` : '';
  }
  if (plat === 'reddit') {
    const subMatch = raw.match(/(?:^|\s)r\/([A-Za-z0-9_]+)/i);
    return subMatch ? `https://www.reddit.com/r/${encodeURIComponent(subMatch[1])}/` : '';
  }
  return '';
}

export function resolveProfileAvatar({ platform = '', author = '', url = '', domain = '', explicitUrl = '' } = {}) {
  const plat = String(platform || '').toLowerCase().trim();
  const explicit = String(explicitUrl || '').trim();
  if (explicit) {
    const safe = safeUrl(explicit, '');
    if (safe && (/^https:\/\//i.test(safe) || safe.startsWith('./'))) {
      return { url: appendGitHubSizeParam(safe), isIcon: false };
    }
  }
  if (plat === 'github') {
    return { url: githubAvatarUrl(author), isIcon: false };
  }
  const cleanHandle = String(author || '').replace(/^@+/, '').trim();
  if ((plat === 'x' || plat === 'twitter') && /^[A-Za-z0-9_]{1,30}$/.test(cleanHandle)) {
    return { url: `https://unavatar.io/x/${encodeURIComponent(cleanHandle)}`, isIcon: false };
  }
  if (plat === 'bluesky' && /^[A-Za-z0-9._-]{1,100}$/.test(cleanHandle)) {
    return { url: `https://unavatar.io/bluesky/${encodeURIComponent(cleanHandle)}`, isIcon: false };
  }
  // Instagram · Threads · Reddit: unavatar 403 차단 회피 — 고유 작성자 모노그램 SVG 사용
  if (plat === 'instagram' || plat === 'threads' || plat === 'reddit') {
    return { url: '', isIcon: false };
  }
  if (domain) {
    return { url: faviconAvatarUrl(domain), isIcon: true };
  }
  if (MEDIA_FAVICON_DOMAINS[plat]) {
    return { url: faviconAvatarUrl(MEDIA_FAVICON_DOMAINS[plat]), isIcon: true };
  }
  if (plat === 'official_lab' && url) {
    return { url: faviconAvatarUrl(url), isIcon: true };
  }
  return { url: '', isIcon: false };
}

/**
 * Deterministic local SVG monogram / platform badge with optional real avatar image overlay
 * (automatically falls back to the SVG monogram if the image fails to load).
 */
export function renderAvatarBadge(label, platform = '', avatarUrl = '', opts = {}) {
  const key = String(platform || '').toLowerCase().trim();
  if (key === 'claude' && !avatarUrl) {
    return `<span class="aw-avatar-badge" aria-hidden="true"><img src="claude-avatar.svg" alt="" width="20" height="20" /></span>`;
  }
  const preset = PLATFORM_SVG_COLORS[key];
  let bg;
  let fg;
  let glyphs;

  if (preset && !opts?.preferAuthorMonogram) {
    bg = preset.bg;
    fg = preset.fg;
    glyphs = preset.text;
  } else {
    const clean = String(label || 'AI').replace(/^@+/, '').trim();
    const parts = clean.split(/[\s/_.-]+/).filter(Boolean);
    glyphs = parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : clean.slice(0, 2).toUpperCase() || 'AI';
    const [sBg, sFg] = PALETTE_SWATCHES[hashString(clean) % PALETTE_SWATCHES.length];
    bg = sBg;
    fg = sFg;
  }

  let imgHtml = '';
  const rawAvatar = String(avatarUrl || '').trim();
  if (rawAvatar) {
    const resolved = appendGitHubSizeParam(safeUrl(rawAvatar, ''));
    if (resolved && (/^https:\/\//i.test(resolved) || resolved.startsWith('./'))) {
      const iconCls = opts?.isIcon ? ' aw-avatar-img--icon' : '';
      imgHtml = `<img class="aw-avatar-img${iconCls}" src="${escapeHTML(resolved)}" alt="" width="28" height="28" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
    }
  }

  return `<span class="aw-avatar-badge${imgHtml ? ' has-photo' : ''}" style="background:${bg};color:${fg}" aria-hidden="true"><svg class="aw-avatar-fallback" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="16" text-anchor="middle" fill="currentColor" font-family="var(--p-font-mono)" font-size="10.5" font-weight="700">${escapeHTML(glyphs)}</text></svg>${imgHtml}</span>`;
}

let avatarFallbackBound = false;
export function initAvatarFallback() {
  if (avatarFallbackBound) return;
  avatarFallbackBound = true;
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.classList.contains('aw-avatar-img')) {
      const badge = img.closest('.aw-avatar-badge');
      img.remove();
      badge?.classList.remove('has-photo');
      return;
    }
    if (!img.dataset.avatarFallback && !img.closest('[data-avatar-guard]')) return;
    delete img.dataset.avatarFallback;
    img.src = 'claude-avatar.svg';
    img.classList.add('is-fallback');
  }, true);
}

/* --------------------------------------------------------------------------
   Promo Cleaning & Safe Markdown Bold
   -------------------------------------------------------------------------- */
const PROMO_LINE_RE = /(?:댓글에|DM\s*으로|디엠으로|보내드릴|팔로우\s*하고|프로필\s*링크|링크를\s*남겨|키워드를\s*남겨)/i;

export function cleanPromoText(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { clean: '', promoLines: [] };
  const lines = raw.split(/\r?\n/);
  const cleanLines = [];
  const promoLines = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (PROMO_LINE_RE.test(trimmed)) {
      promoLines.push(trimmed);
    } else {
      cleanLines.push(trimmed);
    }
  }
  return {
    clean: cleanLines.join('\n'),
    promoLines,
  };
}

export function renderMarkdownBold(text) {
  const escaped = escapeHTML(text);
  return escaped.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
}

/* --------------------------------------------------------------------------
   Clipboard & Toast
   -------------------------------------------------------------------------- */
let toastTimer = null;

export function showToast(message, durationMs = 2400) {
  let toast = document.getElementById('aw-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'aw-toast';
    toast.className = 'aw-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = String(message ?? '');
  toast.classList.add('is-visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('is-visible');
  }, durationMs);
}

export async function copyToClipboard(text, successMsg = '복사되었습니다') {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (successMsg) showToast(successMsg);
    return true;
  } catch {
    showToast('클립보드 복사에 실패했습니다');
    return false;
  }
}

/* --------------------------------------------------------------------------
   Modal & Slide-Over Drawer Helpers
   -------------------------------------------------------------------------- */
let modalPrevFocus = null;
let drawerPrevFocus = null;

function ensureModalEl() {
  let modal = document.getElementById('aw-modal') || document.getElementById('modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'aw-modal';
  modal.className = 'aw-modal';
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = `
    <div class="aw-modal-backdrop" data-close></div>
    <div class="aw-modal-panel" role="dialog" aria-modal="true" aria-labelledby="aw-modal-title">
      <button type="button" class="aw-modal-close" data-close aria-label="모달 닫기">✕</button>
      <div class="aw-modal-body" id="aw-modal-body"></div>
    </div>
  `;
  modal.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeModal();
  });
  document.body.appendChild(modal);
  return modal;
}

export function openModal(html, { labelledBy = 'aw-modal-title' } = {}) {
  const modal = ensureModalEl();
  const body = modal.querySelector('#aw-modal-body, #modal-body, .aw-modal-body, .modal-body');
  if (!body) return;
  if (!modal.classList.contains('open')) modalPrevFocus = document.activeElement;
  body.innerHTML = html;
  const panel = modal.querySelector('.aw-modal-panel, .modal-panel');
  if (panel && labelledBy) panel.setAttribute('aria-labelledby', labelledBy);
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  if (panel) {
    panel.setAttribute('tabindex', '-1');
    panel.scrollTop = 0;
    panel.focus();
  }
}

export function openModalWithContent(html) {
  openModal(html);
}

export function closeModal() {
  const modal = document.getElementById('aw-modal') || document.getElementById('modal');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  modal.querySelector('#aw-modal-body, #modal-body, .aw-modal-body, .modal-body')?.replaceChildren();
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (modalPrevFocus && typeof modalPrevFocus.focus === 'function') {
    modalPrevFocus.focus();
  }
  modalPrevFocus = null;
}

function ensureDrawerEl() {
  let drawer = document.getElementById('aw-drawer');
  if (drawer) return drawer;
  drawer = document.createElement('div');
  drawer.id = 'aw-drawer';
  drawer.className = 'aw-drawer';
  drawer.setAttribute('aria-hidden', 'true');
  drawer.innerHTML = `
    <div class="aw-drawer-backdrop" data-drawer-close></div>
    <aside class="aw-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="aw-drawer-title">
      <div class="aw-drawer-head">
        <h2 id="aw-drawer-title" style="font-size:var(--text-lg);font-weight:700;">세부 정보</h2>
        <button type="button" class="aw-btn aw-btn--ghost" data-drawer-close aria-label="패널 닫기">✕</button>
      </div>
      <div class="aw-drawer-body" id="aw-drawer-body"></div>
    </aside>
  `;
  drawer.addEventListener('click', (e) => {
    if (e.target.closest('[data-drawer-close]')) closeDrawer();
  });
  document.body.appendChild(drawer);
  return drawer;
}

export function openDrawer(html, { title = '세부 정보' } = {}) {
  const drawer = ensureDrawerEl();
  const titleEl = drawer.querySelector('#aw-drawer-title');
  const bodyEl = drawer.querySelector('#aw-drawer-body');
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = html;
  if (!drawer.classList.contains('open')) drawerPrevFocus = document.activeElement;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  const panel = drawer.querySelector('.aw-drawer-panel');
  if (panel) {
    panel.setAttribute('tabindex', '-1');
    panel.scrollTop = 0;
    panel.focus();
  }
}

export function closeDrawer() {
  const drawer = document.getElementById('aw-drawer');
  if (!drawer || !drawer.classList.contains('open')) return;
  drawer.classList.remove('open');
  drawer.querySelector('#aw-drawer-body')?.replaceChildren();
  drawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('drawer-open');
  if (drawerPrevFocus && typeof drawerPrevFocus.focus === 'function') {
    drawerPrevFocus.focus();
  }
  drawerPrevFocus = null;
}
