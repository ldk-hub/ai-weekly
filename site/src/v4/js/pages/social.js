/* ==========================================================================
   AI Weekly v4 Prototype — Tab 4: 소셜 피드 (Cumulative Social Feed Page)
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  formatNum,
  formatKstDate,
  timeAgo,
  renderAvatarBadge,
  resolveProfileAvatar,
  formatAuthorHandle,
  resolveAuthorProfileUrl,
  cleanPromoText,
  copyToClipboard,
  showToast,
} from '../core/dom.js';
import {
  PLATFORM_META,
  ACTIVE_SOCIAL_PLATFORMS,
  getUrlParams,
  setUrlParams,
  isBriefingSaved,
  toggleSavedBriefing,
} from '../core/state.js';
import { renderStackedBar } from '../core/charts.js';
import { initShell, registerSearchItems } from '../core/shell.js';

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
const PLATFORM_ORDER = ['x', 'threads', 'instagram', 'bluesky', 'reddit'];

const INITIAL_MIN_DAYS = 2;
const INITIAL_MAX_DAYS = 3;
const INITIAL_TARGET_ITEMS = 20;
const LOAD_BATCH_DAYS = 2;
const SEARCH_BATCH_DAYS = 5;
const AUTO_LOAD_MAX_BATCHES = 4;
const FETCH_CONCURRENCY = 3;

let INDEX_DAYS = [];
let TOTAL_ARCHIVE_ITEMS = 0;
const dayCache = new Map();
const inFlight = new Map();
const collapsedDays = new Set();
let loadedOrder = [];
let autoLoadedBatches = 0;
let isLoadingMore = false;
let searchTimer = null;

const state = {
  date: 'all',
  platform: 'all',
  query: '',
};

function formatDayHeader(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  if (!m) return dateStr || '—';
  const [, y, mo, d] = m;
  const dow = WEEKDAYS_KO[new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).getUTCDay()];
  return `${y}.${mo}.${d} (${dow})`;
}

function platformLabel(p) {
  return PLATFORM_META[p]?.label || p;
}

function platformColor(p) {
  return PLATFORM_META[p]?.color || 'var(--accent)';
}

function syncFromUrl() {
  const p = getUrlParams();
  const date = p.get('date');
  const platform = p.get('platform');
  const q = p.get('q');

  if (date) state.date = date;
  if (platform && (platform === 'all' || PLATFORM_ORDER.includes(platform))) {
    state.platform = platform;
  }
  if (q !== null) {
    state.query = q;
    const searchEl = document.getElementById('social-search');
    if (searchEl) searchEl.value = state.query;
  }
}

function syncToUrl() {
  setUrlParams(
    {
      date: state.date,
      platform: state.platform,
      q: state.query.trim(),
    },
    {
      date: 'all',
      platform: 'all',
      q: '',
    },
  );
}

function hasActiveFilters() {
  return state.platform !== 'all' || state.query.trim().length > 0;
}

function matchesItem(it, qLower) {
  if (state.platform !== 'all' && it.platform !== state.platform) return false;
  if (!qLower) return true;
  const hay = [
    it.title_ko,
    it.summary_ko,
    it.author,
    it.platform,
    ...(it.tags || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(qLower);
}

function getScopedData() {
  const targetDates = state.date !== 'all' ? [state.date] : loadedOrder;
  const qLower = state.query.trim().toLowerCase();
  const seenIds = new Set();
  const scopedAllItems = [];
  const days = [];
  let totalMatchedItems = 0;

  for (const dateStr of targetDates) {
    const dayObj = dayCache.get(dateStr);
    if (!dayObj) continue;
    const uniqueDayItems = [];
    for (const it of dayObj.items || []) {
      if (!it || !it.id || seenIds.has(it.id)) continue;
      seenIds.add(it.id);
      uniqueDayItems.push(it);
      scopedAllItems.push(it);
    }
    const matched = uniqueDayItems.filter((it) => matchesItem(it, qLower));
    totalMatchedItems += matched.length;
    if (matched.length > 0 || !hasActiveFilters()) {
      days.push({
        date: dateStr,
        allCount: uniqueDayItems.length,
        items: matched,
      });
    }
  }
  return { scopedAllItems, totalMatchedItems, days };
}

function getUnloadedDays() {
  const loadedSet = new Set(loadedOrder);
  return INDEX_DAYS.filter((d) => !loadedSet.has(d.date));
}

function formatMetricsHtml(m = {}) {
  const parts = [];
  if (Number(m.likes) > 0) parts.push(`♥ ${formatNum(m.likes)}`);
  if (Number(m.reposts) > 0) parts.push(`↻ ${formatNum(m.reposts)}`);
  if (Number(m.replies) > 0) parts.push(`💬 ${formatNum(m.replies)}`);
  if (Number(m.views) > 0) parts.push(`조회 ${formatNum(m.views)}`);
  return parts.length
    ? `<div class="social-metrics-row mono">${parts.map((p) => `<span>${escapeHTML(p)}</span>`).join('')}</div>`
    : '';
}

function renderCard(it, dateStr) {
  const id = String(it.id);
  const safeId = escapeHTML(id);
  const url = safeUrl(it.url, '#');
  const plat = String(it.platform || 'x').toLowerCase();
  const timeText = timeAgo(it.publishedAt);
  const kstTooltip = it.publishedAt ? formatKstDate(it.publishedAt, true) : '';

  // Clean promo-bait from summary_ko & text
  const summaryRes = cleanPromoText(it.summary_ko || '');
  const textRes = cleanPromoText(it.text || '');
  const allPromoLines = [...summaryRes.promoLines, ...textRes.promoLines];
  const cleanSummaryText = summaryRes.clean || String(it.summary_ko || '').trim();
  const summaryParas = cleanSummaryText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${escapeHTML(l)}</p>`)
    .join('');

  const toggleSourceText = allPromoLines.length > 0
    ? [...allPromoLines, textRes.clean ? `\n[원문]\n${textRes.clean}` : ''].filter(Boolean).join('\n')
    : textRes.clean;

  const promoToggleHtml = toggleSourceText
    ? `<div class="social-promo-wrap">
        <div class="social-promo-header">
          <button type="button" class="aw-btn aw-btn--ghost so-promo-toggle" data-toggle-promo="${safeId}" aria-expanded="false">
            원문/홍보 문구 보기
          </button>
        </div>
        <div class="social-promo-panel" id="promo-panel-${safeId}" hidden>${escapeHTML(toggleSourceText)}</div>
      </div>`
    : '';

  const tagsHtml = Array.isArray(it.tags) && it.tags.length > 0
    ? `<div class="social-tags">${it.tags
        .slice(0, 4)
        .map(
          (t) =>
            `<button type="button" class="social-tag-chip" data-tag="${escapeHTML(t)}" title="#${escapeHTML(t)} 필터링">#${escapeHTML(t)}</button>`,
        )
        .join('')}</div>`
    : '';

  const saved = isBriefingSaved('social', id);
  const saveLabel = saved ? '저장됨' : '저장';
  const rawThumb = String(it.thumbnail || '').trim();
  const thumbUrl = rawThumb ? safeUrl(rawThumb, '') : '';
  const mediaHtml = thumbUrl && thumbUrl !== '#'
    ? `<a class="social-media-wrap" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">
        <img class="social-thumb" src="${escapeHTML(thumbUrl)}" alt="${escapeHTML(it.title_ko || it.author || '소셜 이미지')}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
      </a>`
    : '';

  const displayAuthor = formatAuthorHandle(it.author, plat) || '작성자';
  const profileUrl = resolveAuthorProfileUrl(plat, it.author);
  const av = resolveProfileAvatar({
    platform: plat,
    author: it.author,
    url: it.url,
    explicitUrl: it.author_avatar,
  });
  const authorNode = profileUrl
    ? `<a class="social-author" href="${escapeHTML(safeUrl(profileUrl, '#'))}" target="_blank" rel="noopener noreferrer">${escapeHTML(displayAuthor)}</a>`
    : `<strong class="social-author">${escapeHTML(displayAuthor)}</strong>`;

  return `<article class="aw-card social-card" id="social-card-${safeId}" data-platform="${escapeHTML(plat)}" data-date="${escapeHTML(dateStr)}">
    <div class="social-card-head">
      <div class="social-author-block">
        ${renderAvatarBadge(displayAuthor, plat, av.url, { preferAuthorMonogram: true, isIcon: av.isIcon })}
        <div class="social-author-meta">
          <div class="social-author-line">
            <span class="aw-badge">${escapeHTML(platformLabel(plat))}</span>
            ${authorNode}
          </div>
          ${timeText ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="social-time mono" title="${escapeHTML(kstTooltip)}">${escapeHTML(timeText)}</span></div>` : ''}
        </div>
      </div>
      <span class="aw-badge mono" title="AI 관련도 + 인기도 점수">${Number(it.score || 0)}점</span>
    </div>

    ${formatMetricsHtml(it.metrics)}

    ${mediaHtml}

    <h3 class="social-title">
      <a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(it.title_ko || '제목 없음')}</a>
    </h3>

    ${summaryParas ? `<div class="social-quote-box">${summaryParas}</div>` : ''}
    ${promoToggleHtml}
    ${tagsHtml}

    <div class="aw-card-footer">
      <div class="social-card-actions">
        <button type="button" class="aw-btn" data-copy-social="${safeId}" title="요약과 원문 링크 복사">요약 복사</button>
        <button type="button" class="aw-btn" data-save-social="${safeId}" aria-pressed="${saved}" title="브리핑 저장함에 보관">${saved ? '★ ' : '☆ '}${saveLabel}</button>
        <a class="social-origin-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">원문 ↗</a>
      </div>
    </div>
  </article>`;
}

function formatPlatformMix(items) {
  const counts = items.reduce((m, it) => ({ ...m, [it.platform]: (m[it.platform] || 0) + 1 }), {});
  return Object.entries(counts)
    .map(([p, n]) => `${platformLabel(p)} ${n}`)
    .join(' · ');
}

function renderDaySection(dayObj) {
  const isLatest = INDEX_DAYS[0]?.date === dayObj.date;
  const isCollapsed = collapsedDays.has(dayObj.date);
  const filtered = hasActiveFilters();
  const countLabel =
    filtered && dayObj.items.length !== dayObj.allCount
      ? `${dayObj.items.length} / ${dayObj.allCount}건`
      : `${dayObj.items.length}건`;
  const mix = formatPlatformMix(dayObj.items);

  return `<section class="social-day-group${isCollapsed ? ' is-collapsed' : ''}" data-date="${escapeHTML(dayObj.date)}">
    <header class="social-day-header">
      <div class="social-day-title-wrap">
        <h2 class="social-day-title">${escapeHTML(formatDayHeader(dayObj.date))}</h2>
        ${isLatest ? `<span class="aw-badge aw-badge--mint">최신</span>` : ''}
        <span class="aw-badge mono">${escapeHTML(countLabel)}</span>
        ${mix ? `<span class="social-day-platforms">${escapeHTML(mix)}</span>` : ''}
      </div>
      <button type="button" class="aw-btn" data-toggle-day="${escapeHTML(dayObj.date)}" aria-expanded="${!isCollapsed}">
        ${isCollapsed ? '펼치기' : '접기'}
      </button>
    </header>
    <div class="social-grid">${dayObj.items.map((it) => renderCard(it, dayObj.date)).join('')}</div>
  </section>`;
}

function renderPulseAndTopTags(scopedItems) {
  const pulseMeta = document.getElementById('social-pulse-meta');
  const pulseBar = document.getElementById('social-pulse-bar');
  const topTagsWrap = document.getElementById('social-top-tags');
  const topTagsList = document.getElementById('social-top-tags-list');

  if (pulseMeta) {
    pulseMeta.textContent = `${loadedOrder.length}일 · ${scopedItems.length}건 기준`;
  }

  if (pulseBar) {
    const counts = {};
    for (const it of scopedItems) {
      const p = String(it.platform || '').toLowerCase();
      if (p) counts[p] = (counts[p] || 0) + 1;
    }
    const orderedKeys = [...new Set([...PLATFORM_ORDER, ...Object.keys(counts)])];
    const segments = orderedKeys
      .filter((p) => counts[p] > 0)
      .map((p) => ({
        id: p,
        label: platformLabel(p),
        value: counts[p],
        color: platformColor(p),
      }));

    pulseBar.innerHTML = renderStackedBar(segments, {
      height: 11,
      interactive: true,
      showLegend: true,
      ariaLabel: '플랫폼별 소셜 포스트 분포',
    });
  }

  if (topTagsWrap && topTagsList) {
    const tagCounts = new Map();
    for (const it of scopedItems) {
      for (const t of it.tags || []) {
        const clean = String(t || '').trim();
        if (!clean) continue;
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 7);

    if (topTags.length === 0) {
      topTagsWrap.hidden = true;
    } else {
      topTagsWrap.hidden = false;
      const curQ = state.query.trim().toLowerCase();
      topTagsList.innerHTML = topTags
        .map(([tag, cnt]) => {
          const active = curQ === tag.toLowerCase();
          return `<button type="button" class="social-top-tag-pill" data-top-tag="${escapeHTML(tag)}" aria-pressed="${active}">
            <span>#${escapeHTML(tag)}</span>
            <span style="opacity:0.72">${cnt}</span>
          </button>`;
        })
        .join('');
    }
  }
}

function renderPlatformFilters(scopedItems) {
  const counts = scopedItems.reduce((m, it) => ({ ...m, [it.platform]: (m[it.platform] || 0) + 1 }), {});
  const tabs = [['all', '전체', scopedItems.length]];
  for (const p of PLATFORM_ORDER) {
    if (counts[p] > 0 || state.platform === p) {
      tabs.push([p, platformLabel(p), counts[p] || 0]);
    }
  }
  for (const [p, n] of Object.entries(counts)) {
    if (!PLATFORM_ORDER.includes(p)) tabs.push([p, platformLabel(p), n]);
  }

  const filterEl = document.getElementById('social-filter');
  if (filterEl) {
    filterEl.innerHTML = tabs
      .map(([f, label, count]) => {
        const active = f === state.platform;
        return `<button type="button" class="aw-chip${active ? ' is-active' : ''}" role="tab" aria-selected="${active}" data-f="${escapeHTML(f)}">
          <span>${escapeHTML(label)}</span>
          <span class="mono" style="opacity:0.8">${count}</span>
        </button>`;
      })
      .join('');
  }
}

function renderDateFilter() {
  const dateSel = document.getElementById('date-filter');
  if (!dateSel) return;
  const totalCount = TOTAL_ARCHIVE_ITEMS || INDEX_DAYS.reduce((s, d) => s + (d.count || 0), 0);
  const options = [
    `<option value="all">전체 기간 (누적 · ${INDEX_DAYS.length}일 · ${formatNum(totalCount)}건)</option>`,
  ];
  for (const d of INDEX_DAYS) {
    options.push(`<option value="${escapeHTML(d.date)}">${escapeHTML(formatDayHeader(d.date))} · ${d.count}건</option>`);
  }
  dateSel.innerHTML = options.join('');
  dateSel.value = state.date;
}

function updateSearchAffordance() {
  const searchEl = document.getElementById('social-search');
  if (searchEl && searchEl.value !== state.query) searchEl.value = state.query;
  const clearBtn = document.getElementById('social-search-clear');
  const kbd = document.getElementById('social-search-kbd');
  if (clearBtn && kbd) {
    const hasQ = state.query.length > 0;
    clearBtn.hidden = !hasQ;
    kbd.hidden = hasQ;
  }
}

function renderStatusAndPagination(scopedCount, matchedCount) {
  const summaryEl = document.getElementById('social-summary');
  if (summaryEl) {
    const hasReddit = loadedOrder.some((dt) => (dayCache.get(dt)?.items || []).some((it) => it.platform === 'reddit'));
    const platNames = [...ACTIVE_SOCIAL_PLATFORMS, ...(hasReddit ? ['reddit'] : [])]
      .map((p) => (p === 'x' ? 'X' : (PLATFORM_META[p]?.fullName || p)))
      .join(' · ');
    if (state.date !== 'all') {
      summaryEl.textContent = `${formatDayHeader(state.date)} · ${scopedCount}건 · ${platNames}`;
    } else if (INDEX_DAYS.length > 1) {
      summaryEl.textContent = `누적 ${INDEX_DAYS.length}일 · 총 ${formatNum(TOTAL_ARCHIVE_ITEMS)}건 (표시 ${loadedOrder.length}일 ${scopedCount}건)`;
    } else {
      summaryEl.textContent = `선별 ${scopedCount}건 · ${platNames}`;
    }
  }

  const unloaded = getUnloadedDays();
  const remainingItems = unloaded.reduce((acc, d) => acc + (d.count || 0), 0);

  const statusBar = document.getElementById('social-status-bar');
  if (statusBar) {
    if (state.date === 'all' && hasActiveFilters() && unloaded.length > 0) {
      const nextBatch = Math.min(SEARCH_BATCH_DAYS, unloaded.length);
      statusBar.hidden = false;
      statusBar.innerHTML = `<span>불러온 ${loadedOrder.length}일(${scopedCount}건) 중 <strong class="mono">${matchedCount}건</strong> 일치 · 미로드 과거 ${unloaded.length}일(${formatNum(remainingItems)}건) 남음</span>
        <button type="button" class="aw-btn aw-btn--primary" id="social-search-more"${isLoadingMore ? ' disabled' : ''}>${
        isLoadingMore ? '불러오는 중…' : `과거 ${nextBatch}일 더 불러와 찾기`
      }</button>`;
    } else {
      statusBar.hidden = true;
      statusBar.innerHTML = '';
    }
  }

  const pagEl = document.getElementById('social-pagination');
  const loadMoreBtn = document.getElementById('social-load-more');
  const pagMeta = document.getElementById('social-pagination-meta');
  if (!pagEl || !loadMoreBtn || !pagMeta) return;

  if (state.date !== 'all') {
    pagEl.hidden = false;
    loadMoreBtn.hidden = false;
    loadMoreBtn.disabled = false;
    loadMoreBtn.dataset.mode = 'all';
    loadMoreBtn.textContent = '전체 누적 피드로 돌아가기';
    pagMeta.hidden = true;
    return;
  }

  if (unloaded.length > 0) {
    pagEl.hidden = false;
    loadMoreBtn.hidden = false;
    loadMoreBtn.disabled = isLoadingMore;
    loadMoreBtn.dataset.mode = 'more';
    loadMoreBtn.textContent = isLoadingMore
      ? '과거 피드 불러오는 중…'
      : `이전 날짜 더 불러오기 (남은 ${unloaded.length}일 · ${formatNum(remainingItems)}건)`;
    pagMeta.hidden = false;
    pagMeta.textContent = `현재 ${loadedOrder.length} / ${INDEX_DAYS.length}일 로드됨`;
  } else if (INDEX_DAYS.length > 1) {
    pagEl.hidden = false;
    loadMoreBtn.hidden = true;
    pagMeta.hidden = false;
    pagMeta.textContent = `전체 ${INDEX_DAYS.length}일 · ${formatNum(scopedCount)}건을 모두 불러왔습니다.`;
  } else {
    pagEl.hidden = true;
  }
}

function registerSocialCmdk(scopedItems) {
  registerSearchItems(
    scopedItems.map((it) => ({
      id: `social:${it.id}`,
      group: '소셜 피드 (로드됨)',
      title: it.title_ko || it.author || it.id,
      subtitle: `${platformLabel(it.platform)} · ${it.author || ''}`,
      badge: platformLabel(it.platform),
      keywords: `${it.summary_ko || ''} ${(it.tags || []).join(' ')}`,
      onSelect: () => {
        const cards = document.querySelectorAll('.social-card');
        const el = [...cards].find((c) => c.getAttribute('id') === `social-card-${it.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.style.borderColor = 'var(--accent)';
          setTimeout(() => {
            el.style.borderColor = '';
          }, 1800);
        } else if (it.url) {
          window.open(safeUrl(it.url, '#'), '_blank', 'noopener,noreferrer');
        }
      },
    })),
  );
}

function render() {
  const { scopedAllItems, totalMatchedItems, days } = getScopedData();
  renderPulseAndTopTags(scopedAllItems);
  renderPlatformFilters(scopedAllItems);
  registerSocialCmdk(scopedAllItems);

  const root = document.getElementById('social-list');
  if (root) {
    if (days.length > 0 && totalMatchedItems > 0) {
      root.innerHTML = days.map(renderDaySection).join('');
    } else {
      root.innerHTML = `<div class="aw-empty">
        <p>조건에 맞는 소셜 게시물이 없습니다.</p>
        ${hasActiveFilters() || state.date !== 'all' ? `<button type="button" class="aw-btn aw-btn--primary" id="social-reset-filters">필터 초기화</button>` : ''}
      </div>`;
    }
  }

  updateSearchAffordance();
  renderStatusAndPagination(scopedAllItems.length, totalMatchedItems);
  syncToUrl();
}

function appendDaysToDOM(newlyLoadedDates) {
  const root = document.getElementById('social-list');
  if (!root || !root.querySelector('.social-day-group') || hasActiveFilters() || state.date !== 'all') {
    render();
    return;
  }
  const { scopedAllItems, totalMatchedItems, days } = getScopedData();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const html = newlyLoadedDates
    .map((dateStr) => byDate.get(dateStr))
    .filter((d) => d && d.items.length > 0)
    .map(renderDaySection)
    .join('');
  if (html) {
    root.insertAdjacentHTML('beforeend', html);
  }
  renderPulseAndTopTags(scopedAllItems);
  renderPlatformFilters(scopedAllItems);
  registerSocialCmdk(scopedAllItems);
  updateSearchAffordance();
  renderStatusAndPagination(scopedAllItems.length, totalMatchedItems);
}

async function fetchJsonSafe(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchDay(dateStr) {
  if (dayCache.has(dateStr)) return dayCache.get(dateStr);
  if (inFlight.has(dateStr)) return inFlight.get(dateStr);

  const meta = INDEX_DAYS.find((d) => d.date === dateStr);
  const fileName = meta?.file || `social_${dateStr}.json`;
  const promise = fetchJsonSafe(`data/archive/${encodeURIComponent(fileName)}`)
    .then((data) => {
      const normalized = {
        date: data.date || dateStr,
        generatedAt: data.generatedAt || null,
        items: Array.isArray(data.items) ? data.items : [],
      };
      dayCache.set(dateStr, normalized);
      return normalized;
    })
    .finally(() => {
      inFlight.delete(dateStr);
    });

  inFlight.set(dateStr, promise);
  return promise;
}

async function fetchDaysBatch(dates) {
  const queue = dates.filter((d) => !dayCache.has(d));
  const fetched = [];
  const workers = Array.from({ length: Math.min(FETCH_CONCURRENCY, queue.length) }, async () => {
    while (queue.length > 0) {
      const nextDate = queue.shift();
      try {
        await fetchDay(nextDate);
        fetched.push(nextDate);
      } catch {
        // 개별 과거 일자 로드 실패 시 나머지 일자는 계속 표시
      }
    }
  });
  await Promise.all(workers);

  const orderMap = new Map(INDEX_DAYS.map((d, idx) => [d.date, idx]));
  const nextSet = new Set([...loadedOrder, ...dates.filter((d) => dayCache.has(d))]);
  loadedOrder = [...nextSet].sort((a, b) => (orderMap.get(a) ?? 9999) - (orderMap.get(b) ?? 9999));
  return fetched;
}

async function loadMoreDays(batchSize = LOAD_BATCH_DAYS, { isAuto = false } = {}) {
  if (isLoadingMore || state.date !== 'all') return;
  const unloaded = getUnloadedDays();
  if (!unloaded.length) return;

  isLoadingMore = true;
  if (isAuto) autoLoadedBatches += 1;
  const snap = getScopedData();
  renderStatusAndPagination(snap.scopedAllItems.length, snap.totalMatchedItems);

  const targetDates = unloaded.slice(0, batchSize).map((d) => d.date);
  try {
    await fetchDaysBatch(targetDates);
  } finally {
    isLoadingMore = false;
  }

  const newlyVisible = targetDates.filter((d) => dayCache.has(d));
  appendDaysToDOM(newlyVisible);
}

function getInitialTargetDates() {
  const targets = [];
  let sum = 0;
  for (let i = 0; i < INDEX_DAYS.length && targets.length < INITIAL_MAX_DAYS; i += 1) {
    targets.push(INDEX_DAYS[i].date);
    sum += Number(INDEX_DAYS[i].count || 0);
    if (targets.length >= INITIAL_MIN_DAYS && sum >= INITIAL_TARGET_ITEMS) break;
  }
  return targets;
}

async function switchToAllDates() {
  state.date = 'all';
  const dateSel = document.getElementById('date-filter');
  if (dateSel) dateSel.value = 'all';
  const initialDates = getInitialTargetDates();
  if (initialDates.some((d) => !loadedOrder.includes(d))) {
    isLoadingMore = true;
    renderStatusAndPagination(0, 0);
    try {
      await fetchDaysBatch(initialDates);
    } finally {
      isLoadingMore = false;
    }
  }
  render();
}

function setupIntersectionObserver() {
  const sentinel = document.getElementById('social-sentinel');
  if (!sentinel || typeof IntersectionObserver === 'undefined') return;
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry?.isIntersecting) return;
      if (state.date !== 'all' || hasActiveFilters() || isLoadingMore) return;
      if (autoLoadedBatches >= AUTO_LOAD_MAX_BATCHES) return;
      if (getUnloadedDays().length === 0) return;
      loadMoreDays(LOAD_BATCH_DAYS, { isAuto: true });
    },
    { rootMargin: '350px 0px' },
  );
  observer.observe(sentinel);
}

function findLoadedSocialItem(id) {
  for (const dateStr of loadedOrder) {
    const dayObj = dayCache.get(dateStr);
    const hit = (dayObj?.items || []).find((x) => String(x.id) === String(id));
    if (hit) return hit;
  }
  for (const dayObj of dayCache.values()) {
    const hit = (dayObj?.items || []).find((x) => String(x.id) === String(id));
    if (hit) return hit;
  }
  return null;
}

function bindEvents() {
  const searchEl = document.getElementById('social-search');
  const clearBtn = document.getElementById('social-search-clear');

  // Platform filter tabs
  document.getElementById('social-filter')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-f]');
    if (!btn) return;
    state.platform = btn.dataset.f;
    render();
  });

  // Hero pulse bar segment filter & top tag pills
  document.getElementById('social-pulse-bar')?.addEventListener('click', (e) => {
    const seg = e.target.closest('[data-segment-id]');
    if (!seg) return;
    const plat = seg.dataset.segmentId;
    state.platform = state.platform === plat ? 'all' : plat;
    render();
  });

  document.getElementById('social-pulse-bar')?.addEventListener('keydown', (e) => {
    const seg = e.target.closest('rect[data-segment-id]');
    if (seg && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const plat = seg.dataset.segmentId;
      state.platform = state.platform === plat ? 'all' : plat;
      render();
    }
  });

  document.getElementById('social-top-tags-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-top-tag]');
    if (!btn) return;
    const tag = btn.dataset.topTag || '';
    clearTimeout(searchTimer);
    state.query = state.query.trim().toLowerCase() === tag.toLowerCase() ? '' : tag;
    if (searchEl) searchEl.value = state.query;
    render();
  });

  // Date dropdown
  document.getElementById('date-filter')?.addEventListener('change', async (e) => {
    const nextDate = e.target.value;
    if (nextDate === 'all') {
      await switchToAllDates();
      return;
    }
    state.date = nextDate;
    if (!dayCache.has(state.date)) {
      isLoadingMore = true;
      renderStatusAndPagination(0, 0);
      try {
        await fetchDaysBatch([state.date]);
      } finally {
        isLoadingMore = false;
      }
    }
    render();
  });

  // Search input & clear
  searchEl?.addEventListener('input', (e) => {
    state.query = e.target.value;
    updateSearchAffordance();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 120);
  });

  searchEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.query) {
      e.preventDefault();
      clearTimeout(searchTimer);
      state.query = '';
      searchEl.value = '';
      render();
    }
  });

  clearBtn?.addEventListener('click', () => {
    clearTimeout(searchTimer);
    state.query = '';
    if (searchEl) {
      searchEl.value = '';
      searchEl.focus();
    }
    render();
  });

  // Feed delegated events
  document.getElementById('social-list')?.addEventListener('click', (e) => {
    const resetBtn = e.target.closest('#social-reset-filters');
    if (resetBtn) {
      state.platform = 'all';
      state.query = '';
      if (searchEl) searchEl.value = '';
      if (state.date !== 'all') {
        switchToAllDates();
      } else {
        render();
      }
      return;
    }

    const toggleDayBtn = e.target.closest('button[data-toggle-day]');
    if (toggleDayBtn) {
      const dateStr = toggleDayBtn.dataset.toggleDay;
      const section = toggleDayBtn.closest('.social-day-group');
      if (collapsedDays.has(dateStr)) {
        collapsedDays.delete(dateStr);
        section?.classList.remove('is-collapsed');
        toggleDayBtn.textContent = '접기';
        toggleDayBtn.setAttribute('aria-expanded', 'true');
      } else {
        collapsedDays.add(dateStr);
        section?.classList.add('is-collapsed');
        toggleDayBtn.textContent = '펼치기';
        toggleDayBtn.setAttribute('aria-expanded', 'false');
      }
      return;
    }

    const promoBtn = e.target.closest('button[data-toggle-promo]');
    if (promoBtn) {
      const panel = promoBtn.closest('.social-promo-wrap')?.querySelector('.social-promo-panel');
      if (panel) {
        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        promoBtn.setAttribute('aria-expanded', String(willOpen));
        promoBtn.textContent = willOpen ? '원문/홍보 문구 접기' : '원문/홍보 문구 보기';
      }
      return;
    }

    const tagBtn = e.target.closest('button[data-tag]');
    if (tagBtn) {
      clearTimeout(searchTimer);
      state.query = tagBtn.dataset.tag || '';
      if (searchEl) searchEl.value = state.query;
      render();
      showToast(`#${state.query} 태그로 필터링했습니다`);
      return;
    }

    const copyBtn = e.target.closest('button[data-copy-social]');
    if (copyBtn) {
      const id = copyBtn.dataset.copySocial;
      const item = findLoadedSocialItem(id);
      if (item) {
        const cleaned = cleanPromoText(item.summary_ko || '').clean || item.summary_ko || '';
        const text = `[AI Weekly 소셜] ${item.title_ko || ''}\n(${platformLabel(item.platform)} · ${item.author || ''})\n\n${cleaned}\n\n원문: ${item.url || ''}`;
        copyToClipboard(text, '소셜 요약과 원문 링크가 복사되었습니다');
      }
      return;
    }

    const saveBtn = e.target.closest('button[data-save-social]');
    if (saveBtn) {
      const id = saveBtn.dataset.saveSocial;
      const item = findLoadedSocialItem(id);
      if (item) {
        const saved = toggleSavedBriefing({
          type: 'social',
          id,
          title: item.title_ko || item.author || id,
          url: item.url || '',
          meta: `${platformLabel(item.platform)} · ${item.author || ''}`,
        });
        saveBtn.setAttribute('aria-pressed', String(saved));
        saveBtn.textContent = saved ? '★ 저장됨' : '☆ 저장';
        showToast(saved ? '브리핑 저장함에 추가했습니다 ★' : '저장 목록에서 뺐습니다');
      }
    }
  });

  const listEl = document.getElementById('social-list');
  listEl?.addEventListener('error', (e) => {
    const img = e.target;
    if (img && img.classList?.contains('social-thumb')) {
      img.closest('.social-media-wrap')?.remove();
    }
  }, true);

  document.getElementById('social-load-more')?.addEventListener('click', (e) => {
    const mode = e.currentTarget.dataset.mode;
    if (mode === 'all') {
      switchToAllDates();
    } else {
      loadMoreDays(LOAD_BATCH_DAYS);
    }
  });

  document.getElementById('social-status-bar')?.addEventListener('click', (e) => {
    if (e.target.closest('#social-search-more')) {
      loadMoreDays(SEARCH_BATCH_DAYS).then(() => render());
    }
  });

  window.addEventListener('aiw:bookmarkschange', (e) => {
    if (e.detail?.scope === 'briefing') render();
  });
}

async function init() {
  initShell({
    activeTab: 'social',
    showSubscribe: false,
    searchPlaceholder: '소셜 요약, 작성자, #태그 검색...',
  });
  syncFromUrl();
  bindEvents();

  try {
    const [indexRes, latestRes] = await Promise.allSettled([
      fetchJsonSafe('data/archive/social_index.json'),
      fetchJsonSafe('data/social_latest.json'),
    ]);

    let latestData = null;
    if (latestRes.status === 'fulfilled' && latestRes.value?.date) {
      latestData = latestRes.value;
      dayCache.set(latestData.date, {
        date: latestData.date,
        generatedAt: latestData.generatedAt || null,
        items: Array.isArray(latestData.items) ? latestData.items : [],
      });
    }

    if (indexRes.status === 'fulfilled' && Array.isArray(indexRes.value?.days) && indexRes.value.days.length > 0) {
      INDEX_DAYS = [...indexRes.value.days];
      TOTAL_ARCHIVE_ITEMS = indexRes.value.total_items || INDEX_DAYS.reduce((s, d) => s + (d.count || 0), 0);
      if (latestData && !INDEX_DAYS.some((d) => d.date === latestData.date)) {
        INDEX_DAYS.unshift({
          date: latestData.date,
          file: `social_${latestData.date}.json`,
          count: (latestData.items || []).length,
          generatedAt: latestData.generatedAt || null,
        });
        TOTAL_ARCHIVE_ITEMS += (latestData.items || []).length;
      }
    } else if (latestData) {
      INDEX_DAYS = [
        {
          date: latestData.date,
          file: `social_${latestData.date}.json`,
          count: (latestData.items || []).length,
          generatedAt: latestData.generatedAt || null,
        },
      ];
      TOTAL_ARCHIVE_ITEMS = (latestData.items || []).length;
    } else {
      throw new Error('소셜 피드 인덱스와 최신 데이터를 모두 불러오지 못했습니다.');
    }

    const dateEl = document.getElementById('social-date');
    if (dateEl) dateEl.textContent = formatDayHeader(INDEX_DAYS[0]?.date) || '—';

    if (state.date !== 'all' && !INDEX_DAYS.some((d) => d.date === state.date)) {
      state.date = 'all';
    }
    renderDateFilter();

    const initialTargets = state.date !== 'all' ? [state.date] : getInitialTargetDates();
    await fetchDaysBatch(initialTargets);
    render();
    setupIntersectionObserver();
  } catch (err) {
    const sumEl = document.getElementById('social-summary');
    if (sumEl) sumEl.textContent = '로드 실패';
    const listEl = document.getElementById('social-list');
    if (listEl) {
      listEl.innerHTML = `<div class="aw-error" role="alert">
        <strong>소셜 피드를 불러오지 못했습니다.</strong>
        <p style="font-size:var(--text-sm);color:var(--text-secondary);">${escapeHTML(err?.message || '네트워크 오류')}</p>
      </div>`;
    }
  }
}

init();
