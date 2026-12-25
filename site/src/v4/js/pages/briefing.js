/* ==========================================================================
   AI Weekly v4 Prototype — Briefing Tab Controller (js/pages/briefing.js)
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  safeRepoId,
  safeCssColor,
  formatNum,
  isSuspiciousVelocity,
  isValidCliCommand,
  renderAvatarBadge,
  githubAvatarUrl,
  resolveProfileAvatar,
  formatAuthorHandle,
  resolveAuthorProfileUrl,
  cleanPromoText,
  renderMarkdownBold,
  showToast,
  copyToClipboard,
  openDrawer,
  closeDrawer,
} from '../core/dom.js';
import {
  NEWS_SIGNALS,
  fetchJsonCached,
  getSavedNews,
  isNewsSaved,
  toggleSavedNews,
  getSavedPlugins,
  isPluginSaved,
  toggleSavedPlugin,
  getSavedBriefing,
  isBriefingSaved,
  toggleSavedBriefing,
} from '../core/state.js';
import {
  renderSparkline,
  renderStackedBar,
  renderParetoScatter,
  renderPipelineTopology,
} from '../core/charts.js';
import { initShell, registerSearchItems, openCommandPalette } from '../core/shell.js';

const LAST_SEEN_KEY = 'aiw-briefing-last-seen';
const MAX_SOURCE_SKEW_DAYS = 7;

const PROVIDER_COLORS = {
  Anthropic: '#e07a5f',
  OpenAI: 'var(--mint)',
  Google: 'var(--info)',
  DeepSeek: 'var(--violet)',
  xAI: 'var(--amber)',
  Alibaba: 'var(--accent)',
  Meta: '#58b4d1',
  MiniMax: '#fb7185',
  Moonshot: '#9b87f5',
  Tencent: '#38bdf8',
  'Z.ai': '#2dd4bf',
  Xiaomi: '#f0b95b',
  'Thinking Machines': '#8fa5b5',
};

const EXPECTED_NEWS_SOURCES = [
  { id: 'geeknews', label: 'GeekNews' },
  { id: 'hackernews', label: 'Hacker News' },
  { id: 'aitimes', label: 'AI타임스' },
  { id: 'theverge', label: 'The Verge AI' },
  { id: 'techcrunch', label: 'TechCrunch AI' },
  { id: 'thedecoder', label: 'The Decoder' },
  { id: 'simonwillison', label: 'Simon Willison' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'x', label: 'X' },
  { id: 'threads', label: 'Threads' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'hfpapers', label: 'HF Daily Papers' },
];

const CORE_ENTITY_KEYWORDS = [
  { key: 'Claude Opus', pattern: /claude\s*opus|opus\s*\d/i },
  { key: 'Claude Sonnet', pattern: /claude\s*sonnet|sonnet\s*\d/i },
  { key: 'Claude Code', pattern: /claude\s*code|클로드\s*코드|claude-code/i },
  { key: 'GPT', pattern: /\bgpt[-\s]?(?:6|5|ada|astra|cyber)/i },
  { key: 'Gemini', pattern: /gemini|제미나이/i },
  { key: 'DeepSeek', pattern: /deepseek|딥시크/i },
  { key: 'Antigravity', pattern: /antigravity|안티그래비티/i },
  { key: '오픈웨이트', pattern: /오픈웨이트|open-weight|open\s*weights|nemotron|qwen/i },
  { key: 'Evals', pattern: /\bevals?\b|벤치마크|cyberwarbench|terminal-bench/i },
  { key: '영상 생성', pattern: /영상\s*생성|비디오|explainer-video|video/i },
];

const state = {
  newsAll: [],
  newsMeta: null,
  pluginsRising: [],
  pluginsClassic: [],
  pluginsMeta: null,
  starsTop: [],
  starsMeta: { activeCount: 0, goneCount: 0, usedFallback: false, updatedDate: '' },
  modelsAll: [],
  modelsQuad: [],
  shares: [],
  shareSources: [],
  socialAll: [],
  socialMeta: null,
  dynamicEntities: [],
  activeModel: null,
  inTokensM: 20,
  outTokensM: 5,
  density: 'l0',
  quadView: typeof window !== 'undefined' && window.innerWidth <= 640 ? 'list' : 'chart',
  onlyNew: false,
  newsExpanded: false,
  sortCol: 'coding_composite_score',
  sortDir: 'desc',
  lastSeenIds: new Set(),
  newIds: new Set(),
};

function formatInline(text) {
  return renderMarkdownBold(text).replace(/`([^`\n]+)`/g, '<code class="bf-inline-code">$1</code>');
}

function parseBulletPoints(newsItem) {
  const raw = String(newsItem?.summary_ko || '').trim();
  const lines = raw
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  if (lines.length >= 2) return lines.slice(0, 3);
  const sentences = raw
    .split(/(?<=[.!?다])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length) return sentences.slice(0, 3);
  return [newsItem?.headline || newsItem?.title_ko || '상세 내용은 원문에서 확인할 수 있습니다.'];
}

function shortSignalLabel(item) {
  const raw = String(item?.signal_name || item?.category_name || '핵심 신호').trim();
  return raw.split('·')[0].trim() || '핵심 신호';
}

function toFiniteNum(val) {
  if (val == null || (typeof val === 'string' && val.trim() === '')) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function checkTiedScores(list, minTieCount = 3) {
  const scores = (list || [])
    .map((it) => toFiniteNum(it?.trend_score ?? it?.score))
    .filter((s) => s !== null);
  if (scores.length < 2) return { tied: false, tiedValue: null, tiedCount: 0, total: scores.length };
  const counts = new Map();
  for (const s of scores) counts.set(s, (counts.get(s) || 0) + 1);
  const [topScore, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const isTied = counts.size === 1 || (topCount >= minTieCount && (topCount / scores.length) >= 0.5);
  return {
    tied: isTied,
    tiedValue: isTied ? topScore : null,
    tiedCount: topCount,
    total: scores.length,
  };
}

function daysBetween(dateA, dateB) {
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round(Math.abs(a - b) / 86400000);
}

function buildDynamicEntities() {
  const rules = [];
  const seenKeys = new Set();

  const addRule = (key, pattern) => {
    const clean = String(key || '').trim();
    if (!clean || clean.length < 2) return;
    const norm = clean.toLowerCase();
    if (seenKeys.has(norm)) return;
    seenKeys.add(norm);
    rules.push({ key: clean, pattern, len: clean.length });
  };

  // 1. Active frontier model names from benchmarks_latest.json
  for (const m of state.modelsAll) {
    if (!m?.model) continue;
    const escaped = m.model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
    addRule(m.model, new RegExp(escaped, 'i'));
  }

  // 2. Hashtags from news summary & recurring tags in news_latest.json
  const summaryText = String(state.newsMeta?.summary || '');
  const hashMatches = summaryText.match(/#([A-Za-z0-9가-힣._-]+)/g) || [];
  for (const rawTag of hashMatches) {
    const tag = rawTag.slice(1);
    const spaced = tag.replace(/([a-z])([A-Z])/g, '$1\\s*$2').replace(/(\d+)/g, '\\s*$1');
    addRule(tag, new RegExp(`#?${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${spaced}`, 'i'));
  }

  const tagCounts = new Map();
  for (const n of state.newsAll) {
    for (const t of n.tags || []) {
      const clean = String(t || '').trim();
      if (clean.length < 2) continue;
      tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    }
  }
  for (const [tag, cnt] of [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
    addRule(tag, new RegExp(escaped, 'i'));
  }

  // 3. Core ecosystem keywords
  for (const rule of CORE_ENTITY_KEYWORDS) {
    addRule(rule.key, rule.pattern);
  }

  // Longer / more specific entity names first
  state.dynamicEntities = rules.sort((a, b) => b.len - a.len);
}

function extractEntities(text) {
  const hay = String(text || '');
  if (!hay) return [];
  const picked = [];
  const lowerPicked = new Set();
  for (const r of state.dynamicEntities) {
    if (r.pattern.test(hay)) {
      const low = r.key.toLowerCase();
      if (lowerPicked.has(low)) continue;
      // Avoid redundant substring if a more specific entity is already included
      if (picked.some((p) => p.toLowerCase().includes(low))) continue;
      lowerPicked.add(low);
      picked.push(r.key);
      if (picked.length >= 3) break;
    }
  }
  return picked;
}

/* --------------------------------------------------------------------------
   Unified Save Queue Sync (aiw-news-bookmarks + aiw-plugin-bookmarks + aiw-briefing-saved)
   -------------------------------------------------------------------------- */
function isItemSaved(type, id) {
  if (type === 'news') return isNewsSaved(id);
  if (type === 'plugin') return isPluginSaved(id);
  return isBriefingSaved(type, id);
}

function getAllSavedItems() {
  const out = [];
  for (const id of getSavedNews()) {
    const n = state.newsAll.find((x) => String(x.id) === String(id));
    out.push({
      type: 'news',
      id,
      title: n?.title_ko || n?.headline || id,
      url: safeUrl(n?.url, 'news'),
    });
  }
  for (const id of getSavedPlugins()) {
    const p = [...state.pluginsRising, ...state.pluginsClassic].find((x) => String(x.id) === String(id));
    out.push({
      type: 'plugin',
      id,
      title: p?.title_ko || p?.name || id,
      url: safeUrl(p?.repo_url || p?.official_url, '/'),
    });
  }
  for (const x of getSavedBriefing()) {
    out.push({
      type: x.type || 'briefing',
      id: x.id,
      title: x.title || x.id,
      url: safeUrl(x.url, '#'),
    });
  }
  return out;
}

function updateSavedCount() {
  const el = document.getElementById('bf-saved-count');
  if (el) el.textContent = String(getAllSavedItems().length);
}

function lookupMetaForSave(type, id) {
  if (type === 'star') {
    const r = state.starsTop.find((x) => x.id === id);
    return r ? { title: r.id, url: `https://github.com/${safeRepoId(r.id)}` } : { title: id };
  }
  if (type === 'social') {
    const s = state.socialAll.find((x) => x.id === id);
    return s ? { title: s.title_ko || s.author || s.id, url: s.url } : { title: id };
  }
  if (type === 'model') {
    const m = state.modelsAll.find((x) => x.model === id);
    return m
      ? {
          title: `${m.model} (${toFiniteNum(m.arena_coding_elo) !== null ? formatNum(m.arena_coding_elo) : '—'} Elo)`,
          url: m.openrouter_id ? `https://openrouter.ai/${m.openrouter_id}` : 'benchmarks',
        }
      : { title: id };
  }
  return { title: id };
}

function handleToggleSave(type, id) {
  let saved = false;
  if (type === 'news') {
    saved = toggleSavedNews(id);
  } else if (type === 'plugin') {
    saved = toggleSavedPlugin(id);
  } else {
    const meta = lookupMetaForSave(type, id);
    saved = toggleSavedBriefing({ type, id, title: meta.title, url: meta.url });
  }
  showToast(saved ? '저장함에 추가했습니다' : '저장함에서 제거했습니다');
  updateSavedCount();
  renderAll();
}

/* --------------------------------------------------------------------------
   Delta & Health Diagnostics
   -------------------------------------------------------------------------- */
function computeLastSeenDelta() {
  const currentIds = [
    ...state.newsAll.slice(0, 6).map((n) => `news:${n.id}`),
    ...state.starsTop.slice(0, 5).map((r) => `star:${r.id}`),
    ...state.pluginsRising.slice(0, 5).map((p) => `plugin:${p.id}`),
  ];
  try {
    const stored = JSON.parse(localStorage.getItem(LAST_SEEN_KEY) || 'null');
    if (Array.isArray(stored?.ids) && stored.ids.length > 0) {
      state.lastSeenIds = new Set(stored.ids);
      state.newIds = new Set(currentIds.filter((id) => !state.lastSeenIds.has(id)));
    } else {
      state.newIds = new Set(currentIds.slice(0, 6));
    }
    localStorage.setItem(LAST_SEEN_KEY, JSON.stringify({ updatedAt: new Date().toISOString(), ids: currentIds }));
  } catch {
    state.newIds = new Set();
  }
}

function computeHealthSummary() {
  const activeNewsSrcs = new Set(state.newsAll.map((n) => n.category_id).filter(Boolean));
  const missingNewsSrcs = EXPECTED_NEWS_SOURCES.filter((s) => !activeNewsSrcs.has(s.id));

  const shareDates = state.shareSources
    .map((s) => s.as_of)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''))
    .sort();
  const latestShareDate = shareDates[shareDates.length - 1] || '';
  const staleShares = state.shareSources.filter((s) => daysBetween(latestShareDate, s.as_of) > MAX_SOURCE_SKEW_DAYS);

  const scoreTied = checkTiedScores(state.pluginsRising, 3).tied;
  const expiringIgCount = state.socialAll.filter((s) => /cdninstagram\.com/i.test(s.thumbnail || '')).length;
  const readmeHintCount = state.pluginsRising.filter((p) => !isValidCliCommand(p.install_hint)).length;

  return {
    activeNewsCount: activeNewsSrcs.size,
    totalNewsSources: EXPECTED_NEWS_SOURCES.length,
    missingNewsSrcs,
    latestShareDate,
    staleShares,
    scoreTied,
    expiringIgCount,
    readmeHintCount,
  };
}

/* --------------------------------------------------------------------------
   Renderers
   -------------------------------------------------------------------------- */
function renderHeroSignalBar() {
  const barEl = document.getElementById('bf-signal-dist-bar');
  const totalEl = document.getElementById('bf-signal-total');
  if (!barEl) return;

  const counts = state.newsMeta?.signal_counts || {};
  const fallbackCounts = {};
  if (!Object.keys(counts).length) {
    for (const n of state.newsAll) {
      if (!n.signal_id) continue;
      fallbackCounts[n.signal_id] = (fallbackCounts[n.signal_id] || 0) + 1;
    }
  }
  const sourceCounts = Object.keys(counts).length ? counts : fallbackCounts;

  const segments = NEWS_SIGNALS.filter((s) => s.id !== 'all')
    .map((s) => ({
      id: s.id,
      label: s.label_ko,
      value: Number(sourceCounts[s.id] || 0),
      color: s.color,
    }))
    .filter((s) => s.value > 0);

  const total = segments.reduce((acc, s) => acc + s.value, 0);
  if (totalEl) totalEl.textContent = `${total}건`;

  barEl.innerHTML = renderStackedBar(segments, {
    height: 12,
    interactive: true,
    showLegend: true,
    ariaLabel: '오늘의 AI 뉴스 신호 분포',
  });

  barEl.querySelectorAll('[data-segment-id]').forEach((el) => {
    const sigId = el.dataset.segmentId;
    const go = () => {
      window.location.href = `/news?sig=${encodeURIComponent(sigId)}`;
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });
}

function renderToolbar() {
  const dot = document.getElementById('bf-health-dot');
  const deltaEl = document.getElementById('bf-delta-text');
  const healthLabel = document.getElementById('bf-health-label');
  const health = computeHealthSummary();

  const newNews = state.newsAll.slice(0, 6).filter((n) => state.newIds.has(`news:${n.id}`)).length;
  const newStars = state.starsTop.slice(0, 5).filter((r) => state.newIds.has(`star:${r.id}`)).length;

  if (deltaEl) {
    deltaEl.innerHTML = state.lastSeenIds.size
      ? `지난 방문 대비 <strong>뉴스 +${newNews} · 스타보드 +${newStars}</strong>`
      : `오늘의 핵심 <strong>뉴스 ${state.newsAll.length}건 · 모델 ${state.modelsAll.length}개</strong>`;
  }

  const hasWarn = health.staleShares.length > 0 || health.missingNewsSrcs.length > 0 || health.scoreTied;
  if (dot) dot.classList.toggle('is-warn', hasWarn);
  if (healthLabel) {
    const staleText = health.staleShares.length ? ` · 지연 ${health.staleShares.length}` : '';
    healthLabel.textContent = `출처 ${health.activeNewsCount}/${health.totalNewsSources}${staleText}`;
  }
}

function renderNewsStack() {
  const el = document.getElementById('bf-news-stack');
  if (!el) return;
  if (!state.newsAll.length) {
    el.innerHTML = `<div class="aw-empty">표시할 뉴스 브리핑이 없습니다.</div>`;
    return;
  }

  const limit = state.newsExpanded ? 8 : 3;
  const pool = state.onlyNew
    ? state.newsAll.filter((n) => state.newIds.has(`news:${n.id}`))
    : state.newsAll;
  const items = pool.slice(0, limit);

  if (!items.length) {
    el.innerHTML = `<div class="aw-empty"><p>지난 방문 이후 새로 추가된 뉴스가 없습니다.</p><button type="button" class="aw-btn" id="bf-reset-only-new">전체 브리핑 보기</button></div>`;
    return;
  }

  const lead = items[0];
  const leadPts = parseBulletPoints(lead);
  const leadSrc = lead.category_name || lead.sources?.[0] || 'AI 뉴스';
  const leadEnts = extractEntities(`${lead.title_ko || lead.headline} ${lead.summary_ko || ''} ${(lead.tags || []).join(' ')}`);
  const leadSaved = isItemSaved('news', lead.id);
  const leadIsNew = state.newIds.has(`news:${lead.id}`);

  const leadAv = resolveProfileAvatar({
    platform: lead.category_id,
    author: lead.author_profile || lead.author || leadSrc,
    url: lead.url,
    explicitUrl: lead.author_avatar,
  });
  const leadPreferAuthor = ['x', 'instagram', 'threads', 'bluesky', 'reddit', 'github'].includes(String(lead.category_id || '').toLowerCase());

  let html = `
    <div class="bf-lead-card">
      <div class="bf-meta-row">
        ${renderAvatarBadge(lead.author_profile || leadSrc, lead.category_id, leadAv.url, { preferAuthorMonogram: leadPreferAuthor, isIcon: leadAv.isIcon })}
        ${leadIsNew ? `<span class="aw-badge aw-badge--mint">NEW</span>` : ''}
        <span class="aw-badge aw-badge--accent">${escapeHTML(shortSignalLabel(lead))}</span>
        <span>${escapeHTML(leadSrc)} · <span class="mono">${escapeHTML(String(lead.publish_date || '').slice(0, 10))}</span></span>
      </div>
      <h3 class="bf-lead-title">${escapeHTML(lead.title_ko || lead.headline || '')}</h3>
      <ul class="bf-bullets">
        ${leadPts.map((pt, i) => `<li><span class="bf-bnum">0${i + 1}</span><span>${formatInline(pt)}</span></li>`).join('')}
      </ul>
      <div class="bf-card-actions">
        <div class="bf-chip-row">
          ${leadEnts.map((k) => `<button type="button" class="bf-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join('')}
        </div>
        <div class="bf-chip-row">
          <button type="button" class="aw-btn aw-btn--primary" data-open-item="news:${escapeHTML(lead.id)}">교차 맥락</button>
          <button type="button" class="aw-btn" data-save-type="news" data-save-id="${escapeHTML(lead.id)}" aria-pressed="${leadSaved}">${leadSaved ? '저장됨 ★' : '저장'}</button>
          <a class="aw-btn aw-btn--ghost" href="${escapeHTML(safeUrl(lead.url))}" target="_blank" rel="noopener noreferrer">원문 ↗</a>
        </div>
      </div>
    </div>
  `;

  items.slice(1).forEach((n, idx) => {
    const src = n.category_name || n.sources?.[0] || 'AI 뉴스';
    const ents = extractEntities(`${n.title_ko || n.headline} ${n.summary_ko || ''} ${(n.tags || []).join(' ')}`);
    const saved = isItemSaved('news', n.id);
    const isNew = state.newIds.has(`news:${n.id}`);
    const nAv = resolveProfileAvatar({
      platform: n.category_id,
      author: n.author_profile || n.author || src,
      url: n.url,
      explicitUrl: n.author_avatar,
    });
    const nPreferAuthor = ['x', 'instagram', 'threads', 'bluesky', 'reddit', 'github'].includes(String(n.category_id || '').toLowerCase());
    html += `
      <div class="bf-news-row">
        <span class="bf-rank-num">0${idx + 2}</span>
        <div style="min-width:0">
          <div class="bf-meta-row" style="margin-bottom:4px">
            ${renderAvatarBadge(n.author_profile || src, n.category_id, nAv.url, { preferAuthorMonogram: nPreferAuthor, isIcon: nAv.isIcon })}
            ${isNew ? `<span class="aw-badge aw-badge--mint">NEW</span>` : ''}
            <span>${escapeHTML(shortSignalLabel(n))} · ${escapeHTML(src)}</span>
          </div>
          <button type="button" class="bf-row-title-btn" data-open-item="news:${escapeHTML(n.id)}">${escapeHTML(n.title_ko || n.headline || '')}</button>
          <p class="bf-row-desc">${formatInline(parseBulletPoints(n)[0] || '')}</p>
          ${ents.length ? `<div class="bf-chip-row" style="margin-top:8px">${ents.map((k) => `<button type="button" class="bf-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join('')}</div>` : ''}
        </div>
        <button type="button" class="aw-btn bf-mini-btn bf-row-save" data-save-type="news" data-save-id="${escapeHTML(n.id)}" aria-pressed="${saved}">${saved ? '저장됨' : '저장'}</button>
      </div>
    `;
  });

  if (pool.length > 3) {
    html += `
      <div class="bf-more-row">
        <button type="button" class="aw-btn" id="bf-toggle-more-news">${state.newsExpanded ? '상위 3건만 보기' : `추가 브리핑 ${Math.min(5, pool.length - 3)}건 더 보기`}</button>
        <a href="news" class="aw-btn aw-btn--ghost">AI 뉴스 전체 (${state.newsAll.length}건) →</a>
      </div>
    `;
  }

  el.innerHTML = html;
}

function calcMonthlyCost(m) {
  return state.inTokensM * Number(m?.pricing_in_1m || 0) + state.outTokensM * Number(m?.pricing_out_1m || 0);
}

function renderQuadrant() {
  const inEl = document.getElementById('bf-in-val');
  const outEl = document.getElementById('bf-out-val');
  const quadWrap = document.getElementById('bf-quad-wrap');
  const listWrap = document.getElementById('bf-quad-list-wrap');
  const btnChart = document.getElementById('bf-quad-btn-chart');
  const btnList = document.getElementById('bf-quad-btn-list');
  const infoEl = document.getElementById('bf-quad-info');
  const svgHost = document.getElementById('bf-quad-svg-host');
  const listEl = document.getElementById('bf-model-list');
  const tooltip = document.getElementById('bf-quad-tooltip');

  if (inEl) inEl.textContent = `${state.inTokensM}M`;
  if (outEl) outEl.textContent = `${state.outTokensM}M`;
  if (!infoEl) return;

  const isList = state.quadView === 'list';
  if (quadWrap) quadWrap.hidden = isList;
  if (listWrap) listWrap.hidden = !isList;
  btnChart?.setAttribute('aria-selected', String(!isList));
  btnList?.setAttribute('aria-selected', String(isList));
  if (tooltip) tooltip.hidden = true;

  const list = state.modelsQuad;
  if (!list.length) {
    if (svgHost) svgHost.innerHTML = '';
    infoEl.textContent = '벤치마크 데이터를 불러올 수 없습니다.';
    return;
  }

  const rankedByEff = [...list].sort(
    (a, b) => (b.arena_coding_elo / Math.max(10, calcMonthlyCost(b))) - (a.arena_coding_elo / Math.max(10, calcMonthlyCost(a))),
  );

  if (isList && listEl) {
    listEl.innerHTML = rankedByEff.map((m, idx) => {
      const active = m.model === state.activeModel;
      const cost = calcMonthlyCost(m);
      return `
        <button type="button" class="bf-model-row-btn${active ? ' is-active' : ''}" data-model-name="${escapeHTML(m.model)}">
          <span>
            <span class="mono" style="color:var(--text-muted);margin-right:6px">#${idx + 1}</span>
            <strong>${escapeHTML(m.model)}</strong>
            <small style="color:var(--text-muted);margin-left:4px">${escapeHTML(m.provider)}</small>
          </span>
          <span class="mono" style="color:var(--mint);font-weight:700">${formatNum(m.arena_coding_elo)} Elo</span>
          <span class="mono">$${cost.toFixed(0)}/월</span>
        </button>`;
    }).join('');
  } else if (svgHost) {
    const topIds = new Set(rankedByEff.slice(0, 3).map((m) => m.model));
    const scatterPoints = list.map((m) => ({
      id: m.model,
      label: m.model,
      x: Number(calcMonthlyCost(m).toFixed(2)),
      y: Number(m.arena_coding_elo),
      color: PROVIDER_COLORS[m.provider] || 'var(--info)',
      highlight: topIds.has(m.model),
      showLabel: m.model === state.activeModel || topIds.has(m.model),
      provider: m.provider,
    }));

    svgHost.innerHTML = renderParetoScatter(scatterPoints, {
      width: 520,
      height: 280,
      xLabel: `예상 월 비용 ($, 입력 ${state.inTokensM}M + 출력 ${state.outTokensM}M)`,
      yLabel: 'LMArena 코딩 Elo',
      selectedId: state.activeModel,
      showPareto: true,
      ariaLabel: '프론티어 모델 코딩 Elo 대비 예상 월간 API 비용 파레토 산점도',
    });

    // Bind hover/focus tooltip & keyboard arrow navigation on SVG nodes
    const nodes = [...svgHost.querySelectorAll('.aw-scatter-node')];
    nodes.forEach((node, idx) => {
      const modelName = node.dataset.modelId;
      const modelObj = list.find((m) => m.model === modelName);
      const showTip = () => {
        if (!tooltip || !modelObj || !quadWrap) return;
        const circle = node.querySelector('circle:nth-of-type(1)') || node.querySelector('circle');
        if (!circle) return;
        const rect = circle.getBoundingClientRect();
        const wrapRect = quadWrap.getBoundingClientRect();
        const cost = calcMonthlyCost(modelObj);
        tooltip.innerHTML = `<strong>${escapeHTML(modelObj.model)}</strong> · ${formatNum(modelObj.arena_coding_elo)} Elo · <span class="mono">$${cost.toFixed(0)}/월</span>`;
        tooltip.style.left = `${Math.min(wrapRect.width - 70, Math.max(70, rect.left - wrapRect.left + rect.width / 2))}px`;
        tooltip.style.top = `${Math.max(36, rect.top - wrapRect.top)}px`;
        tooltip.hidden = false;
      };
      const hideTip = () => {
        if (tooltip) tooltip.hidden = true;
      };
      node.addEventListener('mouseenter', showTip);
      node.addEventListener('focus', showTip);
      node.addEventListener('mouseleave', hideTip);
      node.addEventListener('blur', hideTip);
      node.addEventListener('click', () => {
        state.activeModel = modelName;
        renderQuadrant();
      });
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          state.activeModel = modelName;
          renderQuadrant();
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = nodes[(idx + 1) % nodes.length];
          next?.focus();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = nodes[(idx - 1 + nodes.length) % nodes.length];
          prev?.focus();
        }
      });
    });
  }

  const cur = list.find((m) => m.model === state.activeModel) || list[0];
  const monthly = calcMonthlyCost(cur);
  const aaNum = toFiniteNum(cur.aa_intelligence);
  const aaVal = aaNum !== null ? aaNum.toFixed(1) : '—';
  infoEl.innerHTML = `
    <div>
      <strong>${escapeHTML(cur.model)}</strong>
      <span style="margin-left:6px;color:var(--text-muted)">${escapeHTML(cur.provider)}</span>
    </div>
    <div class="mono" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
      <span style="color:var(--mint);font-weight:700">${formatNum(cur.arena_coding_elo)} Elo</span>
      <span style="color:var(--text-muted)">AA ${escapeHTML(aaVal)}</span>
      <strong style="color:var(--accent)">$${monthly.toFixed(0)}/월</strong>
      <button type="button" class="aw-btn bf-mini-btn" data-entity="${escapeHTML(cur.model)}">교차 맥락 →</button>
    </div>
  `;
}

function renderStarboardTop() {
  const el = document.getElementById('bf-star-list');
  const sub = document.getElementById('bf-star-sub');
  if (!el) return;

  if (sub && state.starsMeta.activeCount > 0) {
    const modeNote = state.starsMeta.usedFallback ? '원본 폴백' : '실시간 경량 스냅샷';
    sub.textContent = `활성 ${formatNum(state.starsMeta.activeCount)}개 · 7일 정규화 증감 (${modeNote})`;
  }

  const top3 = state.starsTop.slice(0, 3);
  if (!top3.length) {
    el.innerHTML = `<div class="aw-empty">스타보드 데이터를 불러오지 못했습니다.</div>`;
    return;
  }

  el.innerHTML = top3.map((r) => {
    const repoId = safeRepoId(r.id);
    if (!repoId) return '';
    const owner = repoId.split('/')[0];
    const saved = isItemSaved('star', repoId);
    const isNew = state.newIds.has(`star:${repoId}`);
    const sparkSvg = renderSparkline(r.spark || [], {
      width: 112,
      height: 34,
      color: 'var(--mint)',
      dates: r.dates || [],
      ariaLabel: `${repoId} 최근 14일 스타 추이`,
    });

    return `
      <div class="bf-item-row">
        <div style="min-width:0">
          <div class="bf-item-head">
            ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, r.owner_avatar))}
            <a class="bf-row-title-btn mono" style="font-size:13.5px" href="https://github.com/${escapeHTML(repoId)}" target="_blank" rel="noopener noreferrer">${escapeHTML(repoId)}</a>
            ${isNew ? `<span class="aw-badge aw-badge--mint">NEW</span>` : ''}
            ${r.language ? `<span class="aw-badge">${escapeHTML(r.language)}</span>` : ''}
          </div>
          <p class="bf-row-desc">${escapeHTML(r.desc || repoId)}</p>
          <div class="bf-chip-row" style="margin-top:8px">
            <button type="button" class="bf-entity-chip" data-open-item="star:${escapeHTML(repoId)}">14일 추이</button>
            <button type="button" class="aw-btn bf-mini-btn" data-save-type="star" data-save-id="${escapeHTML(repoId)}" aria-pressed="${saved}">${saved ? '저장됨' : '저장'}</button>
          </div>
        </div>
        <div class="bf-item-right">
          <span class="bf-delta">+${formatNum(r.delta_7d)}/wk</span>
          <span class="mono" style="font-size:11px;color:var(--text-muted)">★ ${formatNum(r.stars)}</span>
          ${sparkSvg}
        </div>
      </div>
    `;
  }).join('');
}

function renderToolsTop() {
  const el = document.getElementById('bf-tool-list');
  const sub = document.getElementById('bf-tool-sub');
  if (!el) return;

  const top3 = state.pluginsRising.slice(0, 3);
  if (!top3.length) {
    el.innerHTML = `<div class="aw-empty">급상승 도구 데이터를 불러오지 못했습니다.</div>`;
    return;
  }

  const tieInfo = checkTiedScores(top3, 2);
  if (sub) {
    sub.textContent = tieInfo.tied
      ? '동점 점수 숨김 (주간 스타순) · 검증된 CLI만 복사 제공'
      : '검증된 CLI 명령어만 복사 · 미검증 시 GitHub 직접 연결';
  }

  el.innerHTML = top3.map((item) => {
    const repoUrl = safeUrl(item.repo_url || item.official_url || (safeRepoId(item.id) ? `https://github.com/${safeRepoId(item.id)}` : ''));
    const owner = item.owner || String(item.id || '').split('/')[0];
    const hasCli = isValidCliCommand(item.install_hint);
    const cli = hasCli ? String(item.install_hint).trim() : '';
    const v7d = Number(item.velocity_7d || 0);
    const velText = v7d > 0 ? `+${formatNum(v7d)}/wk` : `★ ${formatNum(item.stars)}`;
    const saved = isItemSaved('plugin', item.id);
    const srcLabel = Number(item.source_count || 1) > 1 ? `다중 ${item.source_count}출처` : 'GitHub 단일';
    const suspicious = isSuspiciousVelocity(item);
    const scoreVal = toFiniteNum(item.trend_score ?? item.score);

    return `
      <div class="bf-item-row">
        <div style="min-width:0">
          <div class="bf-item-head">
            ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.thumbnail_url))}
            <button type="button" class="bf-row-title-btn" style="font-size:14px" data-open-item="plugin:${escapeHTML(item.id)}">${escapeHTML(item.name || item.id)}</button>
            <span class="aw-badge">${escapeHTML(String(item.category || 'TOOL').toUpperCase())}</span>
            ${suspicious ? `<span class="aw-badge aw-badge--amber" title="추정치·검증 필요">추정</span>` : ''}
            ${scoreVal !== null && !(tieInfo.tied && scoreVal === tieInfo.tiedValue) ? `<span class="aw-badge aw-badge--accent mono">${escapeHTML(String(scoreVal))}점</span>` : ''}
          </div>
          <p class="bf-row-desc">${escapeHTML(item.catchphrase || item.use_case || item.summary_ko || '')}</p>
          <div class="bf-chip-row" style="margin-top:8px">
            ${cli
              ? `<button type="button" class="bf-cli-chip" data-copy-cli="${escapeHTML(cli)}"><span>❯</span><span class="bf-cli-cmd">${escapeHTML(cli)}</span><span>복사</span></button>`
              : `<a class="aw-btn bf-mini-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">README 참고 → GitHub ↗</a>`}
            <button type="button" class="aw-btn bf-mini-btn" data-save-type="plugin" data-save-id="${escapeHTML(item.id)}" aria-pressed="${saved}">${saved ? '저장됨' : '저장'}</button>
          </div>
        </div>
        <div class="bf-item-right">
          <span class="bf-delta">${escapeHTML(velText)}</span>
          <span class="mono" style="font-size:11px;color:var(--text-muted)">★ ${formatNum(item.stars)} · ${escapeHTML(srcLabel)}</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderShares() {
  const el = document.getElementById('bf-share-body');
  if (!el) return;
  if (!state.shares.length) {
    el.innerHTML = `<div class="aw-empty">점유율 데이터를 불러오지 못했습니다.</div>`;
    return;
  }

  const shareSrcs = state.shareSources.filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.as_of || ''));
  const latestDate = shareSrcs.map((s) => s.as_of).sort().pop() || '';
  const swSrc = shareSrcs.find((s) => s.id === 'similarweb');
  const swLag = swSrc && latestDate ? daysBetween(latestDate, swSrc.as_of) : 0;
  const isSwStale = swLag > MAX_SOURCE_SKEW_DAYS;

  const top5 = state.shares.slice(0, 5);
  const maxOr = Math.max(...top5.map((s) => Number(s.sources_breakdown?.openrouter_api || 0)), 1);
  const maxSdk = Math.max(...top5.map((s) => Number(s.sources_breakdown?.npm_sdk ?? s.sources_breakdown?.trakkr_referral ?? 0)), 1);
  const maxSw = Math.max(...top5.map((s) => Number(s.sources_breakdown?.similarweb_visit || 0)), 1);

  if (isSwStale) {
    el.innerHTML = `
      <div class="bf-share-header">
        <span>실시간 동시점 · <strong style="color:var(--text-primary)">OpenRouter API</strong> / npm AI SDK</span>
        <span class="aw-badge aw-badge--mint mono">${escapeHTML(latestDate)}</span>
      </div>
      ${top5.map((s) => {
        const col = safeCssColor(s.color, 'var(--info)');
        const orVal = Number(s.sources_breakdown?.openrouter_api || 0);
        const sdkVal = Number(s.sources_breakdown?.npm_sdk ?? s.sources_breakdown?.trakkr_referral ?? 0);
        return `
          <div class="bf-share-row">
            <span class="bf-share-name">${escapeHTML(s.name)}</span>
            <div class="bf-share-dual">
              <div class="bf-track" title="OpenRouter API ${orVal.toFixed(1)}%"><div class="bf-fill" style="width:${Math.max(3, (orVal / maxOr) * 100).toFixed(1)}%;background:${col}"></div></div>
              <div class="bf-track" title="npm AI SDK ${sdkVal.toFixed(1)}%"><div class="bf-fill" style="width:${Math.max(3, (sdkVal / maxSdk) * 100).toFixed(1)}%;background:${col};opacity:0.45"></div></div>
            </div>
            <span class="mono" style="text-align:right;font-weight:700">${orVal.toFixed(1)}%</span>
          </div>`;
      }).join('')}
      <p style="margin-top:6px;font-size:11px;color:var(--text-muted)">상단: 개발자 API (OpenRouter) · 하단: 개발자 SDK (npm @ai-sdk)</p>
      <div class="bf-stale-box">
        <div class="bf-share-header">
          <span>월간 지연 참고 · Similarweb 웹 방문 (합산 분리)</span>
          <span class="aw-badge aw-badge--amber mono">D-${swLag} · ${escapeHTML(swSrc.as_of)}</span>
        </div>
        ${top5.slice(0, 3).map((s) => {
          const swVal = Number(s.sources_breakdown?.similarweb_visit || 0);
          return `
            <div class="bf-share-row">
              <span class="bf-share-name">${escapeHTML(s.name)}</span>
              <div class="bf-track"><div class="bf-fill" style="width:${Math.max(3, (swVal / maxSw) * 100).toFixed(1)}%;background:var(--amber)"></div></div>
              <span class="mono" style="text-align:right">${swVal.toFixed(1)}%</span>
            </div>`;
        }).join('')}
      </div>
    `;
    return;
  }

  const maxPct = Math.max(...top5.map((s) => Number(s.share_pct || 0)), 1);
  el.innerHTML = `
    <div class="bf-share-header">
      <span>3출처 동시점 평균</span>
      <span class="aw-badge aw-badge--mint mono">${escapeHTML(latestDate)}</span>
    </div>
    ${top5.map((s) => {
      const pct = Number(s.share_pct || 0);
      const col = safeCssColor(s.color, 'var(--info)');
      return `
        <div class="bf-share-row">
          <span class="bf-share-name">${escapeHTML(s.name)}</span>
          <div class="bf-track"><div class="bf-fill" style="width:${Math.max(3, (pct / maxPct) * 100).toFixed(1)}%;background:${col}"></div></div>
          <span class="mono" style="text-align:right;font-weight:700">${pct.toFixed(1)}%</span>
        </div>`;
    }).join('')}
  `;
}

function renderPulse() {
  const el = document.getElementById('bf-pulse-list');
  if (!el) return;
  const items = state.socialAll.slice(0, 3);
  if (!items.length) {
    el.innerHTML = `<div class="aw-empty">소셜 피드 데이터를 불러오지 못했습니다.</div>`;
    return;
  }

  const LABELS = { x: '𝕏', threads: 'Threads', bluesky: 'Bluesky', reddit: 'Reddit', instagram: 'Instagram' };
  el.innerHTML = items.map((it) => {
    const plat = LABELS[it.platform] || it.platform || 'Social';
    const cleanedSummary = cleanPromoText(it.summary_ko || '');
    const cleanedRaw = cleanPromoText(it.text || '');
    const summary = cleanedSummary.clean.split('\n').slice(0, 2).join(' ');
    const title = it.title_ko || cleanedRaw.clean.slice(0, 80) || it.author || '소셜 팁';
    const ents = extractEntities(`${title} ${summary} ${(it.tags || []).join(' ')}`);
    const saved = isItemSaved('social', it.id);

    const displayAuthor = formatAuthorHandle(it.author, it.platform) || '';
    const profileUrl = resolveAuthorProfileUrl(it.platform, it.author);
    const pAv = resolveProfileAvatar({
      platform: it.platform,
      author: it.author,
      url: it.url,
      explicitUrl: it.author_avatar,
    });
    const authorNode = displayAuthor
      ? (profileUrl
        ? `<a href="${escapeHTML(safeUrl(profileUrl, '#'))}" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:var(--text-secondary)">${escapeHTML(displayAuthor)}</a>`
        : `<span style="font-weight:600;color:var(--text-secondary)">${escapeHTML(displayAuthor)}</span>`)
      : '';

    return `
      <div class="bf-pulse-row">
        <div class="bf-meta-row">
          ${renderAvatarBadge(displayAuthor || plat, it.platform, pAv.url, { preferAuthorMonogram: true, isIcon: pAv.isIcon })}
          <span class="aw-badge">${escapeHTML(plat)}</span>
          ${authorNode}
        </div>
        <div class="bf-pulse-title">${escapeHTML(title)}</div>
        ${summary ? `<p class="bf-row-desc">${escapeHTML(summary)}</p>` : ''}
        <div class="bf-card-actions" style="margin-top:4px">
          <div class="bf-chip-row">
            ${ents.map((k) => `<button type="button" class="bf-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join('')}
          </div>
          <div class="bf-chip-row">
            <button type="button" class="aw-btn bf-mini-btn" data-save-type="social" data-save-id="${escapeHTML(it.id)}" aria-pressed="${saved}">${saved ? '저장됨' : '저장'}</button>
            <a class="aw-btn aw-btn--ghost bf-mini-btn" href="${escapeHTML(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">원문 ↗</a>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderModelTable() {
  const el = document.getElementById('bf-model-table');
  if (!el || state.density !== 'l2') return;
  const col = state.sortCol;
  const dir = state.sortDir === 'desc' ? -1 : 1;
  const valOf = (m, k) => (k === 'cost' ? calcMonthlyCost(m) : (toFiniteNum(m[k]) ?? -1));
  const sorted = [...state.modelsAll].sort((a, b) => (valOf(a, col) - valOf(b, col)) * dir);
  const arrow = (k) => (col === k ? (state.sortDir === 'desc' ? ' ↓' : ' ↑') : '');

  el.innerHTML = `
    <table class="bf-tbl">
      <thead>
        <tr>
          <th>모델</th>
          <th class="num" data-bf-sort="composite_score">종합${arrow('composite_score')}</th>
          <th class="num" data-bf-sort="coding_composite_score">코딩${arrow('coding_composite_score')}</th>
          <th class="num" data-bf-sort="arena_coding_elo">코딩 Elo${arrow('arena_coding_elo')}</th>
          <th class="num" data-bf-sort="aa_intelligence">AA 지능${arrow('aa_intelligence')}</th>
          <th class="num" data-bf-sort="livebench_score">LiveBench${arrow('livebench_score')}</th>
          <th class="num" data-bf-sort="cost">예상 월 비용${arrow('cost')}</th>
          <th>저장</th>
        </tr>
      </thead>
      <tbody>
        ${sorted.map((m) => {
          const active = m.model === state.activeModel;
          const saved = isItemSaved('model', m.model);
          const comp = toFiniteNum(m.composite_score);
          const codComp = toFiniteNum(m.coding_composite_score);
          const elo = toFiniteNum(m.arena_coding_elo);
          const aa = toFiniteNum(m.aa_intelligence);
          const lb = toFiniteNum(m.livebench_score);
          return `
            <tr class="${active ? 'is-active' : ''}">
              <td>
                <button type="button" class="bf-row-title-btn" style="font-size:13px" data-entity="${escapeHTML(m.model)}">${escapeHTML(m.model)}</button>
                <div style="font-size:11px;color:var(--text-muted)">${escapeHTML(m.provider)} · ${escapeHTML(m.context_window || '—')}</div>
              </td>
              <td class="num">${comp !== null ? comp.toFixed(1) : '—'}</td>
              <td class="num" style="color:var(--mint);font-weight:700">${codComp !== null ? codComp.toFixed(1) : '—'}</td>
              <td class="num">${elo !== null ? formatNum(elo) : '—'}</td>
              <td class="num">${aa !== null ? aa.toFixed(1) : '—'}</td>
              <td class="num">${lb !== null ? lb.toFixed(1) : '—'}</td>
              <td class="num">$${calcMonthlyCost(m).toFixed(0)}</td>
              <td><button type="button" class="aw-btn bf-mini-btn" data-save-type="model" data-save-id="${escapeHTML(m.model)}" aria-pressed="${saved}">${saved ? '저장됨' : '저장'}</button></td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>
  `;
}

/* --------------------------------------------------------------------------
   Slide-Over Drawers (Cross-Context Entity, Item Detail, Saved Queue, Health)
   -------------------------------------------------------------------------- */
function openEntityDrawer(entityKey) {
  const raw = String(entityKey || '').trim();
  const q = raw.toLowerCase();
  const tokens = q.split(/[\s_-]+/).filter((t) => t.length >= 2);
  const matchesText = (hay) => {
    const low = String(hay || '').toLowerCase();
    if (low.includes(q)) return true;
    return tokens.length >= 2 && tokens.every((t) => low.includes(t));
  };

  const matchModels = state.modelsAll.filter((m) => matchesText(`${m.model} ${m.provider}`)).slice(0, 4);
  const matchNews = state.newsAll.filter((n) => matchesText(`${n.title_ko || n.headline} ${n.summary_ko || ''} ${(n.tags || []).join(' ')}`)).slice(0, 4);
  const matchSocial = state.socialAll.filter((s) => matchesText(`${s.title_ko || ''} ${s.summary_ko || ''} ${(s.tags || []).join(' ')}`)).slice(0, 4);
  const matchTools = [
    ...state.pluginsRising,
    ...state.pluginsClassic,
    ...state.starsTop.map((r) => ({ id: r.id, title_ko: r.desc, repo_url: `https://github.com/${r.id}`, stars: r.stars })),
  ].filter((t) => matchesText(`${t.id} ${t.name || ''} ${t.title_ko || ''} ${(t.tags || []).join(' ')}`)).slice(0, 4);

  let html = `<p class="bf-panel-sub" style="margin:0">뉴스·소셜·플러그인·스타보드·모델 간 실시간 교차 매칭 결과입니다.</p>`;
  if (matchModels.length) {
    html += `<div class="bf-dsec"><h3 class="bf-dsec-h">벤치마크 · 월 예상 비용 (${matchModels.length})</h3>${matchModels.map((m) => `
      <div class="bf-ditem">
        <strong>${escapeHTML(m.model)} (${escapeHTML(m.provider)})</strong>
        <span class="mono">코딩 ${toFiniteNum(m.coding_composite_score) !== null ? escapeHTML(m.coding_composite_score) : '—'} · Elo ${toFiniteNum(m.arena_coding_elo) !== null ? formatNum(m.arena_coding_elo) : '—'} · $${calcMonthlyCost(m).toFixed(0)}/월</span>
        <a href="benchmarks?q=${encodeURIComponent(m.model)}">점유율·성능 탭에서 비교 →</a>
      </div>`).join('')}</div>`;
  }
  if (matchNews.length) {
    html += `<div class="bf-dsec"><h3 class="bf-dsec-h">관련 AI 뉴스 (${matchNews.length})</h3>${matchNews.map((n) => `
      <div class="bf-ditem">
        <strong>${escapeHTML(n.title_ko || n.headline)}</strong>
        <span style="color:var(--text-muted)">${escapeHTML(n.category_name || '')} · ${escapeHTML(String(n.publish_date || '').slice(0, 10))}</span>
        <a href="${escapeHTML(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a>
      </div>`).join('')}</div>`;
  }
  if (matchSocial.length) {
    html += `<div class="bf-dsec"><h3 class="bf-dsec-h">소셜 맥락 (${matchSocial.length})</h3>${matchSocial.map((s) => `
      <div class="bf-ditem">
        <strong>${escapeHTML(s.title_ko || s.author)}</strong>
        <span style="color:var(--text-muted)">${escapeHTML(String(s.platform || '').toUpperCase())} · ${escapeHTML(s.author || '')}</span>
        <a href="${escapeHTML(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a>
      </div>`).join('')}</div>`;
  }
  if (matchTools.length) {
    html += `<div class="bf-dsec"><h3 class="bf-dsec-h">관련 도구 · 리포 (${matchTools.length})</h3>${matchTools.map((t) => `
      <div class="bf-ditem">
        <strong>${escapeHTML(t.id)}</strong>
        <span class="mono" style="color:var(--text-muted)">★ ${formatNum(t.stars)}</span>
        <a href="${escapeHTML(safeUrl(t.repo_url || t.official_url || `https://github.com/${safeRepoId(t.id)}`))}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div>`).join('')}</div>`;
  }
  if (!matchModels.length && !matchNews.length && !matchSocial.length && !matchTools.length) {
    html += `<div class="bf-ditem">직접 일치하는 교차 항목이 없습니다. 상단 ⌘K 통합 검색으로 전체 데이터를 조회해 보세요.</div>`;
  }
  openDrawer(html, { title: raw || '교차 맥락' });
}

function openItemDrawer(type, id) {
  if (type === 'news') {
    const n = state.newsAll.find((x) => x.id === id);
    if (!n) return;
    const pts = parseBulletPoints(n);
    const body = String(n.body_ko || '').trim();
    const ents = extractEntities(`${n.title_ko || n.headline} ${n.summary_ko || ''} ${(n.tags || []).join(' ')}`);
    const discUrl = safeUrl(n.metrics?.discussion_url);
    openDrawer(`
      <div class="bf-meta-row">
        <span class="aw-badge aw-badge--accent">${escapeHTML(shortSignalLabel(n))}</span>
        <span>${escapeHTML(n.category_name || '')} · <span class="mono">${escapeHTML(String(n.publish_date || '').slice(0, 10))}</span></span>
      </div>
      <h3 style="font-size:18px;line-height:1.38">${escapeHTML(n.title_ko || n.headline)}</h3>
      <ul class="bf-bullets">${pts.map((p, i) => `<li><span class="bf-bnum">0${i + 1}</span><span>${formatInline(p)}</span></li>`).join('')}</ul>
      ${body ? `<div class="prose-measure" style="font-size:13.5px;line-height:1.7;color:var(--text-secondary);white-space:pre-line">${formatInline(body)}</div>` : ''}
      <div class="bf-chip-row">
        <a class="aw-btn aw-btn--primary" href="${escapeHTML(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">원문 기사 ↗</a>
        ${discUrl !== '#' ? `<a class="aw-btn" href="${escapeHTML(discUrl)}" target="_blank" rel="noopener noreferrer">토론 ↗</a>` : ''}
        <a class="aw-btn aw-btn--ghost" href="news">AI 뉴스 탭 이동</a>
      </div>
      ${ents.length ? `<div class="bf-dsec" style="border-top:1px solid var(--border-subtle);padding-top:12px"><h3 class="bf-dsec-h">연결 엔티티</h3><div class="bf-chip-row">${ents.map((k) => `<button type="button" class="bf-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join('')}</div></div>` : ''}
    `, { title: '핵심 신호 상세' });
  } else if (type === 'star') {
    const r = state.starsTop.find((x) => x.id === id);
    if (!r) return;
    const sparkSvg = renderSparkline(r.spark || [], {
      width: 380,
      height: 84,
      color: 'var(--mint)',
      dates: r.dates || [],
      showPoints: true,
      showMinMax: true,
      ariaLabel: `${r.id} 14일 스타 추이`,
    });
    const starOwner = String(r.id || '').split('/')[0];
    openDrawer(`
      <div class="bf-meta-row">
        ${renderAvatarBadge(starOwner, '', githubAvatarUrl(starOwner, r.owner_avatar))}
        <span class="aw-badge aw-badge--mint mono">+${formatNum(r.delta_7d)}/wk</span>
        ${r.language ? `<span class="aw-badge">${escapeHTML(r.language)}</span>` : ''}
        <span class="mono" style="color:var(--text-muted)">★ ${formatNum(r.stars)}</span>
      </div>
      <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.6">${escapeHTML(r.desc || r.id)}</p>
      <div class="bf-ditem">
        <span class="bf-panel-sub">최근 14일 실측 스타 추이</span>
        <div style="margin-top:6px">${sparkSvg}</div>
      </div>
      <div class="bf-chip-row">
        <a class="aw-btn aw-btn--primary" href="https://github.com/${escapeHTML(safeRepoId(r.id))}" target="_blank" rel="noopener noreferrer">GitHub 열기 ↗</a>
        <a class="aw-btn" href="starboard?q=${encodeURIComponent(r.id)}">스타보드 탭에서 보기</a>
      </div>
    `, { title: r.id });
  } else if (type === 'plugin') {
    const p = [...state.pluginsRising, ...state.pluginsClassic].find((x) => x.id === id);
    if (!p) return;
    const cli = isValidCliCommand(p.install_hint) ? String(p.install_hint).trim() : '';
    const repoUrl = safeUrl(p.repo_url || p.official_url);
    const pluginOwner = p.owner || String(p.id || '').split('/')[0];
    openDrawer(`
      <div class="bf-meta-row">
        ${renderAvatarBadge(pluginOwner, '', githubAvatarUrl(pluginOwner, p.thumbnail_url))}
        <span class="aw-badge">${escapeHTML(String(p.category || 'TOOL').toUpperCase())}</span>
        ${isSuspiciousVelocity(p) ? `<span class="aw-badge aw-badge--amber">추정 속도</span>` : ''}
        <span class="mono" style="color:var(--text-muted)">★ ${formatNum(p.stars)}</span>
      </div>
      <h3 style="font-size:16px;line-height:1.4">${escapeHTML(p.title_ko || p.name || p.id)}</h3>
      <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.65">${escapeHTML(p.summary_ko || p.use_case || p.catchphrase || '')}</p>
      <div class="bf-ditem">
        <strong>설치 안내</strong>
        <span style="color:var(--text-muted)">${cli ? `검증된 명령어: <code class="bf-inline-code">${escapeHTML(cli)}</code>` : 'README 참고 — 공식 GitHub 저장소에서 최신 설치 방법을 확인하세요.'}</span>
      </div>
      <div class="bf-chip-row">
        ${cli ? `<button type="button" class="aw-btn aw-btn--primary" data-copy-cli="${escapeHTML(cli)}">명령 복사</button>` : ''}
        <a class="aw-btn ${cli ? '' : 'aw-btn--primary'}" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">README 참고 → GitHub ↗</a>
      </div>
    `, { title: p.name || p.id });
  }
}

function openSavedDrawer() {
  const items = getAllSavedItems();
  if (!items.length) {
    openDrawer(`
      <div class="bf-ditem">
        <strong>저장된 항목이 없습니다</strong>
        <span>뉴스·인기 플러그인 탭의 저장 버튼(★)과 자동 동기화됩니다.</span>
      </div>
    `, { title: '통합 저장함 (0)' });
    return;
  }

  openDrawer(`
    <div class="bf-card-actions">
      <span class="bf-panel-sub">aiw-news-bookmarks · aiw-plugin-bookmarks · 브리핑 통합</span>
      <button type="button" class="aw-btn aw-btn--primary" id="bf-export-saved-md">Markdown 복사</button>
    </div>
    <div class="bf-dsec">
      ${items.map((x) => `
        <div class="bf-ditem">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span class="aw-badge">${escapeHTML(String(x.type).toUpperCase())}</span>
            <button type="button" class="aw-btn aw-btn--ghost bf-mini-btn" style="color:var(--rose)" data-rm-type="${escapeHTML(x.type)}" data-rm-id="${escapeHTML(x.id)}">삭제</button>
          </div>
          <strong>${escapeHTML(x.title)}</strong>
          <a href="${escapeHTML(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">링크 열기 ↗</a>
        </div>
      `).join('')}
    </div>
  `, { title: `통합 저장함 (${items.length})` });
}

function openHealthDrawer() {
  const h = computeHealthSummary();
  const missingTxt = h.missingNewsSrcs.length ? h.missingNewsSrcs.map((s) => s.label).join(', ') : '없음';
  const pluginTotal = state.pluginsRising.length + state.pluginsClassic.length;
  const benchAsOf = String(state.shareSources.find((s) => s.id !== 'similarweb')?.as_of || '').slice(0, 10) || '최신';

  const topoNodes = [
    {
      id: 'news',
      label: '뉴스',
      count: `${h.activeNewsCount}/${h.totalNewsSources} 매체`,
      sub: `${state.newsAll.length}건 수집`,
      status: h.missingNewsSrcs.length > 0 ? 'warn' : 'ok',
    },
    {
      id: 'starboard',
      label: '스타보드',
      count: `${formatNum(state.starsMeta.activeCount)} 리포`,
      sub: state.starsMeta.usedFallback ? '원본 폴백' : '실측 스냅샷',
      status: state.starsTop.length ? 'ok' : 'warn',
    },
    {
      id: 'plugins',
      label: '플러그인',
      count: `${pluginTotal}종`,
      sub: h.scoreTied ? '점수 동점 감지' : '점수 정상',
      status: h.scoreTied ? 'warn' : 'ok',
    },
    {
      id: 'social',
      label: '소셜',
      count: `${state.socialAll.length}건`,
      sub: h.expiringIgCount ? `IG 폴백 ${h.expiringIgCount}건` : '정상',
      status: state.socialAll.length ? 'ok' : 'warn',
    },
    {
      id: 'benchmarks',
      label: '벤치마크',
      count: `${state.modelsAll.length} 모델`,
      sub: h.staleShares.length ? `지연 출처 ${h.staleShares.length}곳` : benchAsOf,
      status: h.staleShares.length ? 'warn' : 'ok',
    },
  ];
  const topoEdges = [
    { from: 'news', to: 'benchmarks' },
    { from: 'starboard', to: 'plugins' },
    { from: 'social', to: 'news' },
  ];
  const topoSvg = renderPipelineTopology(topoNodes, topoEdges, {
    width: 520,
    height: 226,
    ariaLabel: 'AI 위클리 5대 데이터 파이프라인 상태 토폴로지',
  });

  openDrawer(`
    <p class="bf-panel-sub" style="margin:0">로드된 실시간 JSON 원장을 기준으로 계산한 5대 파이프라인 신선도·정합성 진단입니다.</p>
    <div style="padding:10px;border-radius:var(--r-sm);background:var(--bg-canvas);border:1px solid var(--border-subtle)">
      ${topoSvg}
    </div>
    <div class="bf-dsec">
      <div class="bf-ditem">
        <strong>AI 뉴스 매체 (${h.activeNewsCount}/${h.totalNewsSources} 활성)</strong>
        <span style="color:${h.missingNewsSrcs.length ? 'var(--amber)' : 'var(--mint)'}">오늘 미수집 매체: ${escapeHTML(missingTxt)}</span>
      </div>
      <div class="bf-ditem">
        <strong>점유율 출처 시점 편차</strong>
        <span style="color:${h.staleShares.length ? 'var(--amber)' : 'var(--mint)'}">${h.staleShares.length ? `${h.staleShares.map((s) => `${escapeHTML(s.name)}(${escapeHTML(s.as_of)})`).join(', ')} — 7일 초과 편차로 실시간 평균에서 분리 표시 중` : '전 출처 7일 이내 동시점'}</span>
      </div>
      <div class="bf-ditem">
        <strong>플러그인 점수 · 설치 명령 검증</strong>
        <span style="color:${h.scoreTied || h.readmeHintCount ? 'var(--amber)' : 'var(--mint)'}">${h.scoreTied ? '상승 항목 점수 동점 감지(중복 배지 숨김 처리)' : '점수 정상 분포'} · 미검증 install_hint ${h.readmeHintCount}건 (GitHub README 링크 대체)</span>
      </div>
      <div class="bf-ditem">
        <strong>소셜 이미지 · 스타보드 스냅샷</strong>
        <span style="color:var(--text-muted)">만료 예정 IG CDN URL ${h.expiringIgCount}건 텍스트 폴백 · 스타보드 ${state.starsMeta.usedFallback ? '원본 stars_summary.json 폴백' : 'briefing_stars_top.json 사용'}</span>
      </div>
    </div>
  `, { title: '출처 · 파이프라인 상태' });
}

/* --------------------------------------------------------------------------
   1-Click Full Briefing Markdown Copy
   -------------------------------------------------------------------------- */
function buildBriefingMarkdown() {
  const dateLabel = document.getElementById('bf-updated-at')?.textContent || new Date().toISOString().slice(0, 10);
  const topNews = state.newsAll.slice(0, 3);
  const topStars = state.starsTop.slice(0, 3);
  const topTools = state.pluginsRising.slice(0, 3);
  const topModels = [...state.modelsQuad].slice(0, 3);

  const lines = [
    `# AI위클리 30초 브리핑 (${dateLabel})`,
    '',
    '## 핵심 신호 Top 3',
    ...topNews.map((n, i) => `${i + 1}. [${n.title_ko || n.headline}](${safeUrl(n.url)}) — ${shortSignalLabel(n)}`),
    '',
    '## 스타보드 주간 급상승 Top 3',
    ...topStars.map((r, i) => `${i + 1}. [${r.id}](https://github.com/${safeRepoId(r.id)}) (+${formatNum(r.delta_7d)}/wk · ★ ${formatNum(r.stars)})`),
    '',
    '## 급상승 Claude Code 도구 Top 3',
    ...topTools.map((t, i) => `${i + 1}. [${t.name || t.id}](${safeUrl(t.repo_url || t.official_url)}) (+${formatNum(t.velocity_7d || 0)}/wk · ★ ${formatNum(t.stars)})`),
    '',
    `## 코딩 Elo 상위 모델 (입력 ${state.inTokensM}M / 출력 ${state.outTokensM}M 기준)`,
    ...topModels.map((m, i) => `${i + 1}. ${m.model} (${m.provider}) — ${formatNum(m.arena_coding_elo)} Elo · $${calcMonthlyCost(m).toFixed(0)}/월`),
  ];
  return lines.join('\n');
}

function registerBriefingSearch() {
  const items = [
    ...state.newsAll.map((n) => ({
      id: `bf-news:${n.id}`,
      group: '오늘의 브리핑 · 뉴스',
      title: n.title_ko || n.headline,
      subtitle: `${shortSignalLabel(n)} · ${n.category_name || ''}`,
      badge: '뉴스',
      keywords: `${(n.tags || []).join(' ')} ${n.summary_ko || ''}`,
      onSelect: () => openItemDrawer('news', n.id),
    })),
    ...state.modelsAll.map((m) => ({
      id: `bf-model:${m.model}`,
      group: '오늘의 브리핑 · 모델',
      title: m.model,
      subtitle: `${m.provider} · 코딩 ${toFiniteNum(m.arena_coding_elo) !== null ? formatNum(m.arena_coding_elo) : '—'} Elo · $${calcMonthlyCost(m).toFixed(0)}/월`,
      badge: m.provider,
      onSelect: () => openEntityDrawer(m.model),
    })),
    ...state.starsTop.map((r) => ({
      id: `bf-star:${r.id}`,
      group: '오늘의 브리핑 · 스타보드',
      title: r.id,
      subtitle: r.desc || `★ ${formatNum(r.stars)}`,
      badge: `+${formatNum(r.delta_7d)}`,
      onSelect: () => openItemDrawer('star', r.id),
    })),
    ...[...state.pluginsRising, ...state.pluginsClassic].map((p) => ({
      id: `bf-plugin:${p.id}`,
      group: '오늘의 브리핑 · 도구',
      title: p.title_ko || p.name || p.id,
      subtitle: p.catchphrase || p.category || '',
      badge: p.category || 'tool',
      onSelect: () => openItemDrawer('plugin', p.id),
    })),
  ];
  registerSearchItems(items);
}

function renderAll() {
  document.body.classList.toggle('is-l2', state.density === 'l2');
  updateSavedCount();
  renderToolbar();
  renderHeroSignalBar();
  renderNewsStack();
  renderQuadrant();
  renderStarboardTop();
  renderToolsTop();
  renderShares();
  renderPulse();
  renderModelTable();
}

async function fetchJson(url) {
  return fetchJsonCached(url);
}

function normalizeFallbackStars(summaryData) {
  const reposMap = summaryData?.meta?.repos || {};
  const ledger = summaryData?.ledger || {};
  const activeIds = Object.keys(reposMap).filter((id) => !reposMap[id]?.gone);
  const top = activeIds
    .filter((id) => Array.isArray(ledger[id]) && ledger[id].length >= 2)
    .map((id) => {
      const hist = ledger[id];
      const last = hist[hist.length - 1];
      const prev = hist[Math.max(0, hist.length - 8)];
      const recent = hist.slice(-14);
      return {
        id,
        stars: Number(last.stars || 0),
        delta_7d: Math.max(0, Number(last.stars || 0) - Number(prev.stars || 0)),
        desc: String(reposMap[id].desc_ko || reposMap[id].description || ''),
        language: reposMap[id].language || '',
        owner_avatar: reposMap[id].owner_avatar || '',
        spark: recent.map((p) => Number(p.stars || 0)),
        dates: recent.map((p) => String(p.date || '')),
      };
    })
    .sort((a, b) => b.delta_7d - a.delta_7d || b.stars - a.stars)
    .slice(0, 10);
  return {
    active_count: activeIds.length,
    gone_count: Object.keys(reposMap).length - activeIds.length,
    updated_date: summaryData?.updated_date || '',
    top,
  };
}

async function loadStarsTop() {
  try {
    const topData = await fetchJson('data/briefing_stars_top.json');
    if (Array.isArray(topData?.top) && topData.top.length) {
      return { ...topData, usedFallback: false };
    }
  } catch {}
  try {
    const summary = await fetchJson('data/stars_summary.json');
    return { ...normalizeFallbackStars(summary), usedFallback: true };
  } catch {
    return { active_count: 0, gone_count: 0, updated_date: '', top: [], usedFallback: true };
  }
}

function bindEvents() {
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;

    const ent = e.target.closest('[data-entity]');
    if (ent) {
      openEntityDrawer(ent.dataset.entity);
      return;
    }

    const openIt = e.target.closest('[data-open-item]');
    if (openIt) {
      const [type, ...rest] = openIt.dataset.openItem.split(':');
      openItemDrawer(type, rest.join(':'));
      return;
    }

    const saveBtn = e.target.closest('[data-save-id]');
    if (saveBtn) {
      handleToggleSave(saveBtn.dataset.saveType, saveBtn.dataset.saveId);
      return;
    }

    const rmBtn = e.target.closest('[data-rm-id]');
    if (rmBtn) {
      handleToggleSave(rmBtn.dataset.rmType, rmBtn.dataset.rmId);
      openSavedDrawer();
      return;
    }

    if (e.target.closest('#bf-export-saved-md')) {
      const md = `# AI위클리 통합 저장함\n\n${getAllSavedItems().map((x) => `- [${x.type}] [${x.title}](${safeUrl(x.url)})`).join('\n')}`;
      copyToClipboard(md, '저장함 Markdown 목록을 복사했습니다');
      return;
    }

    if (e.target.closest('#bf-toggle-more-news')) {
      state.newsExpanded = !state.newsExpanded;
      renderNewsStack();
      return;
    }

    if (e.target.closest('#bf-reset-only-new')) {
      state.onlyNew = false;
      document.getElementById('bf-only-new')?.setAttribute('aria-pressed', 'false');
      renderNewsStack();
      return;
    }

    const modelRow = e.target.closest('[data-model-name]');
    if (modelRow) {
      state.activeModel = modelRow.dataset.modelName;
      renderQuadrant();
      return;
    }

    const sortTh = e.target.closest('[data-bf-sort]');
    if (sortTh) {
      const k = sortTh.dataset.bfSort;
      if (state.sortCol === k) state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      else {
        state.sortCol = k;
        state.sortDir = 'desc';
      }
      renderModelTable();
      return;
    }

    const copyBtn = e.target.closest('[data-copy-cli]');
    if (copyBtn) {
      copyToClipboard(copyBtn.dataset.copyCli || '', '검증된 설치 명령어를 복사했습니다');
    }
  });

  document.getElementById('bf-in-range')?.addEventListener('input', (e) => {
    state.inTokensM = Number(e.target.value || 20);
    renderQuadrant();
    renderModelTable();
  });

  document.getElementById('bf-out-range')?.addEventListener('input', (e) => {
    state.outTokensM = Number(e.target.value || 5);
    renderQuadrant();
    renderModelTable();
  });

  document.getElementById('bf-quad-btn-chart')?.addEventListener('click', () => {
    state.quadView = 'chart';
    renderQuadrant();
  });

  document.getElementById('bf-quad-btn-list')?.addEventListener('click', () => {
    state.quadView = 'list';
    renderQuadrant();
  });

  document.getElementById('bf-density-l0')?.addEventListener('click', () => {
    state.density = 'l0';
    document.getElementById('bf-density-l0')?.setAttribute('aria-selected', 'true');
    document.getElementById('bf-density-l2')?.setAttribute('aria-selected', 'false');
    renderAll();
  });

  document.getElementById('bf-density-l2')?.addEventListener('click', () => {
    state.density = 'l2';
    document.getElementById('bf-density-l0')?.setAttribute('aria-selected', 'false');
    document.getElementById('bf-density-l2')?.setAttribute('aria-selected', 'true');
    renderAll();
  });

  document.getElementById('bf-only-new')?.addEventListener('click', (e) => {
    state.onlyNew = !state.onlyNew;
    e.currentTarget.setAttribute('aria-pressed', String(state.onlyNew));
    renderNewsStack();
  });

  document.getElementById('bf-open-cmdk')?.addEventListener('click', openCommandPalette);
  document.getElementById('bf-open-saved')?.addEventListener('click', openSavedDrawer);
  document.getElementById('bf-open-health')?.addEventListener('click', openHealthDrawer);
  document.getElementById('bf-copy-briefing-md')?.addEventListener('click', () => {
    copyToClipboard(buildBriefingMarkdown(), '오늘 브리핑 마크다운이 복사되었습니다');
  });

  window.addEventListener('aiw:themechange', () => renderQuadrant());
}

async function init() {
  initShell({
    activeTab: 'briefing',
    showSubscribe: false,
    searchPlaceholder: '브리핑 뉴스, 모델, 스타보드, 도구 검색…',
  });
  bindEvents();

  const [newsRes, bmRes, latestRes, starsData, socialRes] = await Promise.all([
    fetchJson('data/news_latest.json').catch(() => null),
    fetchJson('data/benchmarks_latest.json').catch(() => null),
    fetchJson('data/latest.json').catch(() => null),
    loadStarsTop(),
    fetchJson('data/social_latest.json').catch(() => null),
  ]);

  state.newsMeta = newsRes;
  state.newsAll = Array.isArray(newsRes?.news)
    ? [...newsRes.news].sort((a, b) => Number(b.importance || 0) - Number(a.importance || 0))
    : [];

  state.pluginsMeta = latestRes;
  state.pluginsRising = Array.isArray(latestRes?.rising) ? latestRes.rising : [];
  state.pluginsClassic = Array.isArray(latestRes?.classic) ? latestRes.classic : [];

  state.starsTop = Array.isArray(starsData?.top) ? starsData.top : [];
  state.starsMeta = {
    activeCount: Number(starsData?.active_count || 0),
    goneCount: Number(starsData?.gone_count || 0),
    usedFallback: Boolean(starsData?.usedFallback),
    updatedDate: starsData?.updated_date || '',
  };

  state.modelsAll = Array.isArray(bmRes?.model_benchmarks) ? bmRes.model_benchmarks : [];
  state.modelsQuad = state.modelsAll
    .filter((m) => toFiniteNum(m.arena_coding_elo) !== null && (toFiniteNum(m.pricing_in_1m) ?? 0) > 0 && (toFiniteNum(m.pricing_out_1m) ?? 0) > 0)
    .sort((a, b) => Number(b.arena_coding_elo) - Number(a.arena_coding_elo))
    .slice(0, 8);
  state.activeModel = state.modelsQuad[0]?.model || null;
  state.shares = Array.isArray(bmRes?.market_shares) ? bmRes.market_shares : [];
  state.shareSources = Array.isArray(bmRes?.sources) ? bmRes.sources.filter((s) => s.category === 'share') : [];

  state.socialMeta = socialRes;
  state.socialAll = Array.isArray(socialRes?.items) ? socialRes.items : [];

  buildDynamicEntities();

  const updatedDate =
    newsRes?.version?.replace(/^v/, '') ||
    (newsRes?.generated_at || latestRes?.generated_at || '').slice(0, 10) ||
    '—';
  const updatedEl = document.getElementById('bf-updated-at');
  if (updatedEl) updatedEl.textContent = updatedDate;

  const summaryMetaEl = document.getElementById('bf-summary-meta');
  if (summaryMetaEl) {
    const pCount = state.pluginsRising.length + state.pluginsClassic.length;
    summaryMetaEl.textContent = `뉴스 ${state.newsAll.length}건 · 도구 ${pCount}개 · 모델 ${state.modelsAll.length}개 · 스타보드 ${formatNum(state.starsMeta.activeCount)}개`;
  }

  const quadAsOf = document.getElementById('bf-quad-asof');
  if (quadAsOf && bmRes?.updated_at) {
    quadAsOf.textContent = `LMArena · AA · LiveBench · OpenRouter (${String(bmRes.updated_at).slice(0, 10)})`;
  }

  computeLastSeenDelta();
  renderAll();
  registerBriefingSearch();

  // Close drawer cleanly on internal navigation links if any
  window.addEventListener('beforeunload', () => closeDrawer());
}

init();
