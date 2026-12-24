/* ==========================================================================
   AI Weekly v4 Prototype — Tab 3: AI 뉴스 (News Feed Page)
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  formatKstDate,
  timeAgo,
  renderAvatarBadge,
  renderMarkdownBold,
  copyToClipboard,
  showToast,
} from '../core/dom.js';
import {
  NEWS_CATEGORIES,
  NEWS_SIGNALS,
  VIEW_KEY,
  getUrlParams,
  setUrlParams,
  getSavedNews,
  toggleSavedNews,
} from '../core/state.js';
import { renderStackedBar } from '../core/charts.js';
import { initShell, registerSearchItems } from '../core/shell.js';

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
const TOTAL_MEDIA_SOURCES = NEWS_CATEGORIES.filter((c) => c.id !== 'all').length;

const SIGNAL_COLOR_MAP = {
  model:    'var(--accent)',
  product:  'var(--info)',
  devtool:  'var(--mint)',
  insight:  'var(--amber)',
  oss:      'var(--violet)',
  research: '#58b4d1',
  practice: 'var(--mint)',
  policy:   'var(--rose)',
};

const SIGNAL_BADGE_CLASS = {
  model:    'aw-badge--accent',
  product:  'aw-badge--info',
  devtool:  'aw-badge--mint',
  insight:  'aw-badge--amber',
  oss:      'aw-badge--info',
  research: 'aw-badge--info',
  practice: 'aw-badge--mint',
  policy:   'aw-badge--rose',
};

const state = {
  source: 'latest',
  data: null,
  archives: [],
  loadError: null,
  category: 'all',
  signal: 'all',
  query: '',
  bookmarksOnly: false,
  allExpanded: false,
  viewMode: 'card',
};

try {
  const savedView = localStorage.getItem(VIEW_KEY);
  if (savedView === 'list' || savedView === 'card') {
    state.viewMode = savedView;
  }
} catch {}

function syncFromUrl() {
  const p = getUrlParams();
  const cat = p.get('cat');
  const sig = p.get('sig');
  const q = p.get('q');
  const saved = p.get('saved');
  const view = p.get('view');

  if (cat && NEWS_CATEGORIES.some((c) => c.id === cat)) state.category = cat;
  if (sig && NEWS_SIGNALS.some((s) => s.id === sig)) state.signal = sig;
  if (q !== null) state.query = q;
  if (saved === '1') state.bookmarksOnly = true;
  if (view === 'card' || view === 'list') state.viewMode = view;
}

function syncToUrl() {
  setUrlParams(
    {
      cat: state.category,
      sig: state.signal,
      q: state.query.trim(),
      saved: state.bookmarksOnly ? '1' : '',
      view: state.viewMode,
    },
    {
      cat: 'all',
      sig: 'all',
      q: '',
      saved: '',
      view: 'card',
    },
  );
}

function getRelativeDayLabel(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const toKstYmd = (t) => {
    const kst = new Date(t + 9 * 3600 * 1000);
    return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')}`;
  };
  const nowYmd = toKstYmd(Date.now());
  const targetYmd = toKstYmd(ms);
  const diffDays = Math.round((Date.parse(nowYmd) - Date.parse(targetYmd)) / 86400000);
  if (diffDays <= 0) return '오늘';
  if (diffDays === 1) return '어제';
  return `${diffDays}일 전`;
}

function formatKstFullWithDay(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const kst = new Date(ms + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const dow = WEEKDAYS_KO[kst.getUTCDay()];
  return `${y}.${m}.${d} (${dow})`;
}

function estimateReadingMinutes(item) {
  const len = String(item.body_ko || '').length + String(item.summary_ko || '').length;
  return Math.max(1, Math.round(len / 420));
}

function isFiltered() {
  return (
    state.category !== 'all' ||
    state.signal !== 'all' ||
    state.bookmarksOnly ||
    state.query.trim().length > 0
  );
}

function matchesNews(item, qLower) {
  if (!qLower) return true;
  const hay = [
    item.headline,
    item.title_ko,
    item.title_en,
    item.summary_ko,
    item.body_ko,
    item.author_profile,
    item.author,
    item.category_name,
    ...(item.tags || []),
    ...(item.sources || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(qLower);
}

function getFilteredNews() {
  const raw = Array.isArray(state.data?.news) ? state.data.news : [];
  const savedSet = getSavedNews();
  const qLower = state.query.trim().toLowerCase();

  const filtered = raw.filter((item) => {
    if (!item) return false;
    if (state.category !== 'all' && item.category_id !== state.category) return false;
    if (state.signal !== 'all' && item.signal_id !== state.signal) return false;
    if (state.bookmarksOnly && !savedSet.has(String(item.id))) return false;
    if (!matchesNews(item, qLower)) return false;
    return true;
  });

  // Preserve stability while sorting by importance descending when present
  return filtered
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const impA = Number(a.item.importance ?? -1);
      const impB = Number(b.item.importance ?? -1);
      if (impB !== impA) return impB - impA;
      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

function renderHeroMeta() {
  const d = state.data || {};
  const rawTs = d.generated_at || d.updated_at || (d.curated_date ? `${d.curated_date}T00:00:00Z` : '');
  const updEl = document.getElementById('news-updated-at');
  const verEl = document.getElementById('news-version-pill');
  const sumEl = document.getElementById('news-page-summary');

  if (updEl) {
    const base = formatKstFullWithDay(rawTs);
    if (base) {
      const rel = state.source === 'latest' ? getRelativeDayLabel(rawTs) : '';
      updEl.textContent = rel ? `${base} · ${rel}` : base;
    } else if (state.source !== 'latest') {
      const m = String(state.source).match(/(\d{4})-(\d{2})-(\d{2})/);
      updEl.textContent = m ? `${m[1]}.${m[2]}.${m[3]}` : '—';
    } else {
      updEl.textContent = '—';
    }
  }

  if (verEl) {
    let ver = d.version || (d.curated_date ? `v${d.curated_date.replace(/-/g, '.')}` : '');
    if (ver && /^\d{4}\.\d{2}\.\d{2}$/.test(ver)) ver = `v${ver}`;
    const showVer = Boolean(ver) && state.source !== 'latest';
    verEl.hidden = !showVer;
    verEl.textContent = showVer ? `아카이브 ${ver}` : '';
  }

  if (sumEl) {
    const list = Array.isArray(d.news) ? d.news : [];
    const activeSources = new Set(list.map((n) => n.category_id).filter(Boolean));
    sumEl.textContent = `${list.length}건 수집 · 활성 매체 ${activeSources.size}/${TOTAL_MEDIA_SOURCES}`;
  }
}

function renderArchiveMenu() {
  const menu = document.getElementById('archive-menu');
  const btn = document.getElementById('archive-btn');
  if (!menu) return;

  const items = [
    `<li role="option" aria-selected="${state.source === 'latest'}">
      <button type="button" class="news-archive-item${state.source === 'latest' ? ' is-active' : ''}" data-source="latest">
        <span>최신 뉴스</span>
        <span class="mono" style="color:var(--text-muted)">LIVE</span>
      </button>
    </li>`,
  ];

  const latestVer = state.data?.version || '';
  for (const a of state.archives) {
    const file = String(a?.file || '');
    if (!file) continue;
    const m = file.match(/(\d{4})-(\d{2})-(\d{2})/);
    const dt = m ? `${m[1]}.${m[2]}.${m[3]}` : (a.date ? String(a.date).replace(/-/g, '.') : '—');
    let ver = a.version || (m ? `v${m[1]}.${m[2]}.${m[3]}` : file);
    if (/^\d{4}\.\d{2}\.\d{2}$/.test(ver)) ver = `v${ver}`;
    if (state.source === 'latest' && latestVer && ver === latestVer) continue;
    const active = state.source === file;
    items.push(`<li role="option" aria-selected="${active}">
      <button type="button" class="news-archive-item${active ? ' is-active' : ''}" data-source="${escapeHTML(file)}">
        <span class="mono">${escapeHTML(ver)}</span>
        <span class="mono" style="color:var(--text-muted)">${escapeHTML(dt)}</span>
      </button>
    </li>`);
  }

  menu.innerHTML = items.join('');
  if (btn) {
    btn.closest('.news-archive-wrap').hidden = state.archives.length === 0;
  }
}

function renderFilterControls() {
  const list = Array.isArray(state.data?.news) ? state.data.news : [];
  const catWrap = document.getElementById('cat-filter');
  if (catWrap) {
    const opts = NEWS_CATEGORIES.map((c) => {
      const count = c.id === 'all' ? list.length : list.filter((x) => x.category_id === c.id).length;
      if (c.id !== 'all' && count === 0 && state.category !== c.id) return '';
      return `<option value="${escapeHTML(c.id)}"${state.category === c.id ? ' selected' : ''}>${escapeHTML(c.label_ko)} (${count})</option>`;
    }).join('');
    catWrap.innerHTML = `
      <label class="news-select-wrap" for="news-source-select">
        <span>매체</span>
        <select id="news-source-select" class="aw-select" aria-label="매체별 필터">${opts}</select>
      </label>
    `;
  }

  const sigWrap = document.getElementById('signal-chip-bar');
  if (sigWrap) {
    const catFiltered = state.category === 'all'
      ? list
      : list.filter((x) => x.category_id === state.category);
    const savedSet = getSavedNews();

    const chips = NEWS_SIGNALS.map((s) => {
      const count = s.id === 'all'
        ? catFiltered.length
        : catFiltered.filter((x) => x.signal_id === s.id).length;
      if (s.id !== 'all' && count === 0 && state.signal !== s.id) return '';
      const active = !state.bookmarksOnly && state.signal === s.id;
      return `<button type="button" class="aw-chip${active ? ' is-active' : ''}" data-signal="${escapeHTML(s.id)}" aria-pressed="${active}">
        <span>${escapeHTML(s.label_ko)}</span>
        <span class="mono" style="opacity:0.78">${count}</span>
      </button>`;
    }).join('');

    const bmCount = list.filter((x) => savedSet.has(String(x.id))).length;
    const bmActive = state.bookmarksOnly;
    const bmChip = `<button type="button" class="aw-chip${bmActive ? ' is-active' : ''}" id="bookmark-filter-chip" aria-pressed="${bmActive}" title="저장한 뉴스 모아보기">
      <span>★ 저장</span>
      <span class="mono" style="opacity:0.85">${bmCount}</span>
    </button>`;

    sigWrap.innerHTML = chips + bmChip;
  }

  const searchEl = document.getElementById('news-search');
  if (searchEl && searchEl.value !== state.query) searchEl.value = state.query;
  const clearBtn = document.getElementById('news-search-clear');
  const kbdHint = document.getElementById('news-search-kbd');
  if (clearBtn) clearBtn.hidden = !state.query;
  if (kbdHint) kbdHint.hidden = Boolean(state.query);

  const vtBtn = document.getElementById('view-toggle');
  const vtLabel = document.getElementById('vt-label');
  if (vtBtn && vtLabel) {
    const isList = state.viewMode === 'list';
    vtBtn.setAttribute('aria-pressed', String(isList));
    vtLabel.textContent = isList ? '카드 보기' : '리스트 보기';
  }
}

function formatSummaryText(summaryRaw) {
  const cleaned = String(summaryRaw || '')
    .replace(/\s*\(?ldk-hub에서\s*큐레이션\s*하였습니다\.?\)?/g, '')
    .trim();

  const highlightTextSegment = (seg) =>
    escapeHTML(seg).replace(
      /(?:🔥\s*)?(오늘의\s*핵심\s*(?:이슈|키워드):)/g,
      '<span class="news-key-label">$1</span>',
    );

  const tagRe = /(?<![&#\w])#([\w가-힣-]+(?:\.[\w가-힣-]+)*)/g;
  let out = '';
  let lastIdx = 0;
  for (const m of cleaned.matchAll(tagRe)) {
    const start = m.index ?? 0;
    if (start > lastIdx) {
      out += highlightTextSegment(cleaned.slice(lastIdx, start));
    }
    const safeTag = escapeHTML(m[1]);
    out += `<button type="button" class="news-inline-tag" data-tag-filter="${safeTag}" title="#${safeTag} 태그 필터">#${safeTag}</button>`;
    lastIdx = start + m[0].length;
  }
  if (lastIdx < cleaned.length) {
    out += highlightTextSegment(cleaned.slice(lastIdx));
  }
  return out;
}

function buildSignalSegments(newsList) {
  const d = state.data || {};
  const counts = {};
  if (d.signal_counts && typeof d.signal_counts === 'object' && Object.keys(d.signal_counts).length > 0) {
    for (const [k, v] of Object.entries(d.signal_counts)) {
      if (Number(v) > 0) counts[k] = Number(v);
    }
  } else {
    for (const item of newsList) {
      if (item.signal_id) counts[item.signal_id] = (counts[item.signal_id] || 0) + 1;
    }
  }

  return NEWS_SIGNALS.filter((s) => s.id !== 'all' && counts[s.id] > 0).map((s) => ({
    id: s.id,
    label: s.label_ko,
    value: counts[s.id],
    color: SIGNAL_COLOR_MAP[s.id] || s.color || 'var(--accent)',
  }));
}

function renderDailyBriefingPanel(allNews) {
  const d = state.data || {};
  const rawTs = d.generated_at || d.updated_at || (d.curated_date ? `${d.curated_date}T00:00:00Z` : '');
  const kstStr = formatKstDate(rawTs, true) || '—';

  const activeNames = [...new Set(allNews.map((n) => n.category_name).filter(Boolean))];
  const activeCount = new Set(allNews.map((n) => n.category_id).filter(Boolean)).size;
  const srcMeta = activeNames.length
    ? `활성 매체 ${activeCount}/${TOTAL_MEDIA_SOURCES} (${activeNames.join(' · ')})`
    : '';

  if (isFiltered()) {
    return `<section class="news-briefing-panel is-compact" aria-label="필터링 요약">
      <div class="news-briefing-head">
        <span class="news-briefing-title">필터링된 AI 뉴스</span>
        <span class="news-briefing-meta mono">${escapeHTML(kstStr)}</span>
      </div>
    </section>`;
  }

  const segments = buildSignalSegments(allNews);
  const stackedHtml = segments.length
    ? `<div class="news-signal-dist">
        <div class="news-signal-dist-label">
          <span>오늘의 신호 분포 (세그먼트 클릭 시 필터링)</span>
          <span class="mono">총 ${allNews.length}건</span>
        </div>
        ${renderStackedBar(segments, {
          height: 12,
          interactive: true,
          showLegend: true,
          ariaLabel: 'AI 뉴스 신호 유형별 분포 막대',
        })}
      </div>`
    : '';

  return `<section class="news-briefing-panel" aria-label="AI 트렌드 요약">
    <div class="news-briefing-head">
      <span class="news-briefing-title">AI 트렌드 요약</span>
      <span class="news-briefing-meta">
        <span class="mono">${escapeHTML(kstStr)}</span>
        ${srcMeta ? `<span>· ${escapeHTML(srcMeta)}</span>` : ''}
      </span>
    </div>
    ${d.summary ? `<p class="news-briefing-summary">${formatSummaryText(d.summary)}</p>` : ''}
    ${stackedHtml}
    <div class="news-briefing-foot">
      <span>주식·투자 신호는 제외되며, 게시물 내 모델명·수치는 원문 출처 기준입니다.</span>
    </div>
  </section>`;
}

function renderAuthorByline(item) {
  const rawAuthor = String(item.author_profile || item.author || '').trim();
  const catLower = String(item.category_name || '').trim().toLowerCase();
  const isDup =
    !rawAuthor ||
    rawAuthor.toLowerCase() === 'unknown' ||
    rawAuthor.toLowerCase() === catLower ||
    rawAuthor.toLowerCase() === 'aitimes' ||
    rawAuthor === 'AI타임스';

  const authorHtml = isDup ? '' : `<strong>${escapeHTML(rawAuthor)}</strong>`;
  const pubAgo = item.publish_date ? timeAgo(item.publish_date) : '';
  const pubKst = item.publish_date ? formatKstDate(item.publish_date, false) : '';
  const dateHtml = pubAgo
    ? `<span class="mono" title="${escapeHTML(pubKst)}">${escapeHTML(pubAgo)}</span>`
    : '';

  if (!authorHtml && !dateHtml) return '';
  return `<div class="news-byline">${authorHtml}${authorHtml && dateHtml ? '<span>·</span>' : ''}${dateHtml}</div>`;
}

function renderNewsCard(item, idx, isLead) {
  const id = String(item.id || `news-${idx}`);
  const safeId = escapeHTML(id);
  const title = item.headline || item.title_ko || item.title_en || '제목 없음';
  const link = item.url ? safeUrl(item.url, '#') : '';
  const isSaved = getSavedNews().has(id);

  const sigMeta = NEWS_SIGNALS.find((s) => s.id === item.signal_id);
  const sigLabel = sigMeta ? sigMeta.label_ko : (item.signal_name || '기술 신호');
  const sigClass = SIGNAL_BADGE_CLASS[item.signal_id] || '';

  const extraBadges = [];
  if (isLead) {
    extraBadges.push(`<span class="aw-badge aw-badge--accent">오늘의 리드</span>`);
  }
  if (item.is_update) {
    const g = Number(item.star_growth_pct);
    const label = Number.isFinite(g) && g > 0 ? `업데이트 · ★ +${Math.round(g)}%` : '업데이트';
    extraBadges.push(`<span class="aw-badge aw-badge--mint">${escapeHTML(label)}</span>`);
  }
  const spd = Number(item.metrics?.stars_per_day);
  if (item.category_id === 'github' && Number.isFinite(spd) && spd > 0) {
    extraBadges.push(`<span class="aw-badge aw-badge--mint mono">★ ${spd.toLocaleString()}/day</span>`);
  }
  if (isLead && item.body_ko) {
    extraBadges.push(`<span class="aw-badge mono">읽기 약 ${estimateReadingMinutes(item)}분</span>`);
  }

  // Takeaways bullets
  let summaryHtml = '';
  if (item.summary_ko) {
    const lines = String(item.summary_ko)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const itemsHtml = lines
        .map((line, i) => {
          const clean = line.replace(/^[•\-*]\s*/, '');
          return `<li class="takeaway-item">
            <span class="takeaway-bullet" aria-hidden="true">${i + 1}</span>
            <span class="takeaway-text">${renderMarkdownBold(clean)}</span>
          </li>`;
        })
        .join('');
      summaryHtml = `<div class="takeaways-box"><ul class="takeaways-list">${itemsHtml}</ul></div>`;
    }
  }

  // Safe paragraph rendering for deep-dive body_ko
  let deepDiveHtml = '';
  if (item.body_ko) {
    const paras = String(item.body_ko)
      .split(/\r?\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paras.length > 0) {
      const parasHtml = paras
        .map((p) => `<p class="prose-measure">${escapeHTML(p)}</p>`)
        .join('');
      deepDiveHtml = `<details class="news-details"${state.allExpanded || isLead ? ' open' : ''}>
        <summary>
          <span>심층 해설 및 기술 배경 보기</span>
          <svg class="news-details-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>
        </summary>
        <div class="news-deep-body">${parasHtml}</div>
      </details>`;
    }
  }

  // Tags
  const tagArr = Array.isArray(item.tags) ? item.tags.slice(0, 4) : [];
  const tagsHtml = tagArr.length
    ? `<div class="news-tags-row">${tagArr
        .map(
          (t) =>
            `<button type="button" class="news-tag-chip" data-tag-filter="${escapeHTML(t)}" title="#${escapeHTML(t)} 검색">#${escapeHTML(t)}</button>`,
        )
        .join('')}</div>`
    : '';

  // Optional related articles (cleanly omitted when empty)
  const relatedArr = Array.isArray(item.related_articles) ? item.related_articles.filter((r) => r && r.url && r.title) : [];
  const relatedHtml = relatedArr.length
    ? `<div class="news-related-box">
        <div class="news-related-title">관련 기사</div>
        <ul class="news-related-list">
          ${relatedArr
            .map(
              (r) =>
                `<li><a href="${escapeHTML(safeUrl(r.url, '#'))}" target="_blank" rel="noopener noreferrer">${escapeHTML(r.title)} ↗</a></li>`,
            )
            .join('')}
        </ul>
      </div>`
    : '';

  const discussionUrl =
    item.metrics?.discussion_url && item.metrics.discussion_url !== item.url
      ? safeUrl(item.metrics.discussion_url, '')
      : '';

  const avatarLabel = item.author_profile || item.author || item.category_name || 'AI';

  return `<article class="aw-card news-card${isLead ? ' is-lead' : ''}" id="news-card-${safeId}" data-id="${safeId}">
    <div class="news-card-head">
      <div class="news-card-author-row">
        ${renderAvatarBadge(avatarLabel, item.category_id)}
        <div class="news-card-meta">
          <div class="news-card-badges">
            <span class="news-source-tag">${escapeHTML(item.category_name || item.category_id || 'NEWS')}</span>
            <span class="aw-badge ${sigClass}" title="${escapeHTML(item.signal_name || sigLabel)}">${escapeHTML(sigLabel)}</span>
            ${extraBadges.join('')}
          </div>
          ${renderAuthorByline(item)}
        </div>
      </div>
      <button type="button" class="news-bookmark-btn" data-action="bookmark" data-id="${safeId}" aria-pressed="${isSaved}" aria-label="${isSaved ? '저장 해제' : '뉴스 저장'}" title="${isSaved ? '저장 해제' : '저장하기'}">${isSaved ? '★' : '☆'}</button>
    </div>

    <h3 class="news-card-title">
      ${link ? `<a href="${escapeHTML(link)}" target="_blank" rel="noopener noreferrer">${escapeHTML(title)}</a>` : escapeHTML(title)}
    </h3>

    ${summaryHtml}
    ${deepDiveHtml}
    ${tagsHtml}
    ${relatedHtml}

    <div class="aw-card-footer">
      <div class="news-card-actions">
        <button type="button" class="aw-btn" data-action="copy-summary" data-id="${safeId}" title="기사 요약과 원문 링크 복사">요약 복사</button>
        ${
          discussionUrl
            ? `<a class="aw-btn" href="${escapeHTML(discussionUrl)}" target="_blank" rel="noopener noreferrer">커뮤니티 반응 ↗</a>`
            : ''
        }
        ${
          link
            ? `<a class="news-origin-link" href="${escapeHTML(link)}" target="_blank" rel="noopener noreferrer">원문 보기 →</a>`
            : ''
        }
      </div>
    </div>
  </article>`;
}

function registerNewsCmdk(newsList) {
  registerSearchItems(
    newsList.map((n) => ({
      id: `news-page:${n.id}`,
      group: 'AI 뉴스 (현재 피드)',
      title: n.title_ko || n.headline || n.id,
      subtitle: `${n.category_name || ''} · ${NEWS_SIGNALS.find((s) => s.id === n.signal_id)?.label_ko || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''),
      badge: n.category_name || '뉴스',
      keywords: `${(n.tags || []).join(' ')} ${n.summary_ko || ''}`,
      onSelect: () => {
        const el = document.getElementById(`news-card-${n.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.style.borderColor = 'var(--accent)';
          setTimeout(() => {
            el.style.borderColor = '';
          }, 1800);
        } else if (n.url) {
          window.open(safeUrl(n.url, '#'), '_blank', 'noopener,noreferrer');
        }
      },
    })),
  );
}

function renderFeed() {
  renderHeroMeta();
  renderFilterControls();
  syncToUrl();

  const container = document.getElementById('news-feed-container');
  if (!container) return;

  const allNews = Array.isArray(state.data?.news) ? state.data.news : [];
  const list = getFilteredNews();

  if (state.loadError && allNews.length === 0) {
    container.innerHTML = `<div class="aw-error" role="alert">
      <strong>AI 뉴스를 불러오지 못했습니다.</strong>
      <p style="font-size:var(--text-sm);color:var(--text-secondary);">${escapeHTML(state.loadError)}</p>
      <button type="button" class="aw-btn aw-btn--primary" id="news-retry-btn">다시 불러오기</button>
    </div>`;
    return;
  }

  const briefingHtml = renderDailyBriefingPanel(allNews);

  if (list.length === 0) {
    const emptyMsg = state.bookmarksOnly
      ? '저장한 뉴스가 없습니다. 카드 우측 상단의 ☆ 버튼을 눌러 저장해 보세요.'
      : '조건에 일치하는 뉴스가 없습니다. 매체·신호 필터나 검색어를 조정해 보세요.';
    container.innerHTML = `${briefingHtml}
      <div class="aw-empty">
        <p>${escapeHTML(emptyMsg)}</p>
        <button type="button" class="aw-btn aw-btn--primary" id="clear-filters-btn">전체 필터 초기화</button>
      </div>`;
    return;
  }

  const expandLabel = state.allExpanded ? '심층 해설 모두 접기' : '심층 해설 모두 펼치기';
  const showLead = !isFiltered() && state.viewMode === 'card' && list.length > 0;
  const gridClass = `news-grid${state.viewMode === 'list' ? ' is-list' : ''}`;

  const feedBarHtml = `<div class="news-feed-bar">
    <div class="news-results-count">
      <span>표시 중 <strong>${list.length}</strong>건</span>
      ${isFiltered() ? `<button type="button" class="aw-btn aw-btn--ghost" id="clear-filters-btn" style="color:var(--accent-ink);">필터 초기화</button>` : ''}
    </div>
    <button type="button" class="aw-btn" id="expand-toggle-btn" aria-pressed="${state.allExpanded}">
      <span>${expandLabel}</span>
    </button>
  </div>`;

  const cardsHtml = list.map((it, idx) => renderNewsCard(it, idx, showLead && idx === 0)).join('');
  container.innerHTML = `${briefingHtml}${feedBarHtml}<div class="${gridClass}">${cardsHtml}</div>`;
}

async function loadNews(source = 'latest') {
  state.source = source || 'latest';
  state.loadError = null;

  let url;
  if (state.source === 'latest') {
    url = 'data/news_latest.json';
  } else {
    const file = state.source.startsWith('news_') ? state.source : `news_${state.source}`;
    url = `data/archive/${encodeURIComponent(file)}`;
  }

  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && !data.generated_at) {
      data.generated_at = data.updated_at || (data.curated_date ? `${data.curated_date}T00:00:00Z` : (data.date ? `${data.date}T00:00:00Z` : null));
    }
    if (data && !data.version && (data.curated_date || data.date)) {
      const dt = data.curated_date || data.date;
      data.version = `v${String(dt).replace(/-/g, '.')}`;
    }
    state.data = data;
    registerNewsCmdk(Array.isArray(data?.news) ? data.news : []);
  } catch (err) {
    state.loadError = err?.message || '네트워크 오류';
    state.data = { generated_at: null, news: [] };
  }

  renderArchiveMenu();
  renderFeed();
}

async function loadArchives() {
  try {
    const res = await fetch('data/archive/news_index.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    state.archives = Array.isArray(j) ? j : (Array.isArray(j.archives) ? j.archives : []);
  } catch {
    state.archives = [];
  }
  renderArchiveMenu();
}

function bindEvents() {
  const archiveBtn = document.getElementById('archive-btn');
  const archiveMenu = document.getElementById('archive-menu');

  archiveBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!archiveMenu) return;
    const willOpen = archiveMenu.hidden;
    archiveMenu.hidden = !willOpen;
    archiveBtn.setAttribute('aria-expanded', String(willOpen));
  });

  archiveMenu?.addEventListener('click', (e) => {
    const itemBtn = e.target.closest('button[data-source]');
    if (!itemBtn) return;
    archiveMenu.hidden = true;
    archiveBtn?.setAttribute('aria-expanded', 'false');
    loadNews(itemBtn.dataset.source);
  });

  document.addEventListener('click', (e) => {
    if (archiveMenu && !archiveMenu.hidden && !e.target.closest('.news-archive-wrap')) {
      archiveMenu.hidden = true;
      archiveBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && archiveMenu && !archiveMenu.hidden) {
      archiveMenu.hidden = true;
      archiveBtn?.setAttribute('aria-expanded', 'false');
      archiveBtn?.focus();
    }
  });

  // Media source select
  document.getElementById('cat-filter')?.addEventListener('change', (e) => {
    const sel = e.target.closest('#news-source-select');
    if (!sel) return;
    state.category = sel.value;
    renderFeed();
  });

  // Signal chips & bookmark filter chip
  document.getElementById('signal-chip-bar')?.addEventListener('click', (e) => {
    const bmBtn = e.target.closest('#bookmark-filter-chip');
    if (bmBtn) {
      state.bookmarksOnly = !state.bookmarksOnly;
      renderFeed();
      return;
    }
    const sigBtn = e.target.closest('button[data-signal]');
    if (!sigBtn) return;
    state.bookmarksOnly = false;
    state.signal = sigBtn.dataset.signal;
    renderFeed();
  });

  // Search input
  const searchEl = document.getElementById('news-search');
  const clearSearchBtn = document.getElementById('news-search-clear');

  searchEl?.addEventListener('input', (e) => {
    state.query = e.target.value;
    renderFeed();
  });

  searchEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.query) {
      e.preventDefault();
      state.query = '';
      searchEl.value = '';
      renderFeed();
    }
  });

  clearSearchBtn?.addEventListener('click', () => {
    state.query = '';
    if (searchEl) {
      searchEl.value = '';
      searchEl.focus();
    }
    renderFeed();
  });

  // View toggle
  document.getElementById('view-toggle')?.addEventListener('click', () => {
    state.viewMode = state.viewMode === 'list' ? 'card' : 'list';
    try {
      localStorage.setItem(VIEW_KEY, state.viewMode);
    } catch {}
    renderFeed();
  });

  // Feed delegated clicks (stacked bar segment, tag filter, bookmark, copy summary, expand toggle, clear filters)
  document.getElementById('news-feed-container')?.addEventListener('click', (e) => {
    const retryBtn = e.target.closest('#news-retry-btn');
    if (retryBtn) {
      loadNews(state.source);
      return;
    }

    const segEl = e.target.closest('[data-segment-id]');
    if (segEl) {
      const segId = segEl.dataset.segmentId;
      state.bookmarksOnly = false;
      state.signal = state.signal === segId ? 'all' : segId;
      renderFeed();
      return;
    }

    const tagBtn = e.target.closest('[data-tag-filter]');
    if (tagBtn) {
      const tag = tagBtn.dataset.tagFilter || '';
      state.query = tag;
      if (searchEl) searchEl.value = tag;
      renderFeed();
      showToast(`#${tag} 키워드로 필터링했습니다`);
      return;
    }

    const bmBtn = e.target.closest('[data-action="bookmark"]');
    if (bmBtn) {
      const id = bmBtn.dataset.id;
      const saved = toggleSavedNews(id);
      showToast(saved ? '뉴스를 저장했습니다 ★' : '저장 목록에서 뺐습니다');
      renderFeed();
      return;
    }

    const copyBtn = e.target.closest('[data-action="copy-summary"]');
    if (copyBtn) {
      const id = copyBtn.dataset.id;
      const item = (state.data?.news || []).find((x) => String(x.id) === String(id));
      if (item) {
        const title = item.title_ko || item.headline || '';
        const summary = item.summary_ko ? String(item.summary_ko).replace(/\*\*/g, '') : '';
        const text = `[AI Weekly] ${title}\n\n${summary}\n\n원문: ${item.url || ''}`;
        copyToClipboard(text, '기사 요약과 원문 링크가 복사되었습니다');
      }
      return;
    }

    const expandBtn = e.target.closest('#expand-toggle-btn');
    if (expandBtn) {
      state.allExpanded = !state.allExpanded;
      document.querySelectorAll('#news-feed-container details.news-details').forEach((det) => {
        det.open = state.allExpanded;
      });
      expandBtn.setAttribute('aria-pressed', String(state.allExpanded));
      const span = expandBtn.querySelector('span');
      if (span) span.textContent = state.allExpanded ? '심층 해설 모두 접기' : '심층 해설 모두 펼치기';
      return;
    }

    const clearBtn = e.target.closest('#clear-filters-btn');
    if (clearBtn) {
      state.category = 'all';
      state.signal = 'all';
      state.bookmarksOnly = false;
      state.query = '';
      if (searchEl) searchEl.value = '';
      renderFeed();
    }
  });

  // Keyboard activation for SVG stacked bar rects
  document.getElementById('news-feed-container')?.addEventListener('keydown', (e) => {
    const segEl = e.target.closest('rect[data-segment-id]');
    if (segEl && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const segId = segEl.dataset.segmentId;
      state.bookmarksOnly = false;
      state.signal = state.signal === segId ? 'all' : segId;
      renderFeed();
    }
  });

  // Sync bookmark changes triggered externally (e.g. Briefing drawer)
  window.addEventListener('aiw:bookmarkschange', (e) => {
    if (e.detail?.scope === 'news') renderFeed();
  });
}

function init() {
  initShell({
    activeTab: 'news',
    showSubscribe: true,
    searchPlaceholder: '뉴스 제목, 요약, #태그 검색...',
    subscribeSourceUrl: 'https://ldk-hub.github.io/ai-weekly/news',
  });
  syncFromUrl();
  bindEvents();
  loadArchives();
  loadNews('latest');
}

init();
