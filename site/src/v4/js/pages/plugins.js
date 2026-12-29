/* ==========================================================================
   AI Weekly v4 Prototype — Popular Plugins Index (js/pages/plugins.js)
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  safeRepoId,
  formatRepoId,
  formatNum,
  formatStars,
  isSuspiciousVelocity,
  isValidCliCommand,
  renderAvatarBadge,
  githubAvatarUrl,
  showToast,
  copyToClipboard,
  openModal,
  closeModal,
} from '../core/dom.js';
import {
  CATEGORIES,
  VIEW_KEY,
  fetchJsonCached,
  getUrlParams,
  setUrlParams,
  getSavedPlugins,
  isPluginSaved,
  toggleSavedPlugin,
} from '../core/state.js';
import { renderStackedBar } from '../core/charts.js';
import { initShell, registerSearchItems } from '../core/shell.js';

const SOURCE_LABEL = {
  github: 'GitHub',
  hn: 'HN',
  reddit: 'Reddit',
  devto: 'dev.to',
  geeknews: 'GeekNews',
  velog: 'velog',
  twitter: 'X',
  x: 'X',
  anthropic: 'Anthropic',
  threads: 'Threads',
  instagram: 'Instagram',
  bluesky: 'Bluesky',
};

const CAT_COLORS = {
  agent: 'var(--accent)',
  skill: 'var(--mint)',
  harness: 'var(--info)',
  mcp: 'var(--violet)',
};

const STATE = {
  source: 'latest',
  tab: 'rising',
  category: 'all',
  sort: 'score',
  query: '',
  savedOnly: false,
  view: 'card',
  data: null,
  archives: [],
  loadError: null,
};

function readInitialState() {
  const params = getUrlParams();
  const tab = params.get('tab');
  if (tab === 'rising' || tab === 'classic') STATE.tab = tab;

  const cat = params.get('cat');
  if (cat && CATEGORIES.some((c) => c.id === cat)) STATE.category = cat;

  const sort = params.get('sort');
  if (sort === 'score' || sort === 'velocity' || sort === 'stars') STATE.sort = sort;

  const q = params.get('q');
  if (q) STATE.query = q.trim();

  if (params.get('saved') === '1') STATE.savedOnly = true;

  const urlView = params.get('view');
  let storedView = 'card';
  try {
    storedView = localStorage.getItem(VIEW_KEY) || 'card';
  } catch {}
  const chosenView = urlView || storedView;
  STATE.view = chosenView === 'list' ? 'list' : 'card';
}

function syncUrl() {
  setUrlParams(
    {
      tab: STATE.tab,
      cat: STATE.category,
      sort: STATE.sort,
      q: STATE.query,
      saved: STATE.savedOnly ? '1' : '',
      view: STATE.view,
    },
    {
      tab: 'rising',
      cat: 'all',
      sort: 'score',
      q: '',
      saved: '',
      view: 'card',
    },
  );
}

function getRepoId(item) {
  if (!item) return '';
  if (item.id) return String(item.id);
  if (item.owner && item.name) return `${item.owner}/${item.name}`;
  if (item.repo_url) return String(item.repo_url).replace(/^https?:\/\/github\.com\//, '');
  return String(item.name || '');
}

function stripRepoPrefix(title, name) {
  const t = String(title || '').trim();
  if (!t || !name) return t;
  if (t.slice(0, name.length).toLowerCase() !== name.toLowerCase()) return t;
  const rest = t.slice(name.length).replace(/^\s*[—–\-:·]\s*/, '').trim();
  return rest || t;
}

function matchesQuery(item) {
  if (!STATE.query) return true;
  const q = STATE.query.toLowerCase();
  const hay = [
    item.title_ko,
    item.description_en || '',
    item.catchphrase,
    item.summary_ko,
    item.id,
    item.name,
    (item.tags || []).join(' '),
    (item.key_features || []).join(' '),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function checkTiedScores(list) {
  const scores = (list || [])
    .map((it) => Number(it.trend_score ?? it.score ?? NaN))
    .filter(Number.isFinite);
  if (scores.length < 2) return { tied: false, tiedValue: null, tiedCount: 0, total: scores.length };
  const counts = new Map();
  for (const s of scores) counts.set(s, (counts.get(s) || 0) + 1);
  const [topScore, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const isTied = counts.size === 1 || (topCount >= 3 && (topCount / scores.length) >= 0.5);
  return {
    tied: isTied,
    tiedValue: isTied ? topScore : null,
    tiedCount: topCount,
    total: scores.length,
  };
}

function sortItems(items) {
  const arr = [...items];

  if (STATE.sort === 'velocity') {
    arr.sort((a, b) => Number(b.velocity_7d ?? b.weekly_stars ?? 0) - Number(a.velocity_7d ?? a.weekly_stars ?? 0) || Number(b.stars || 0) - Number(a.stars || 0));
  } else if (STATE.sort === 'stars') {
    arr.sort((a, b) => Number(b.stars || 0) - Number(a.stars || 0) || Number(b.velocity_7d ?? 0) - Number(a.velocity_7d ?? 0));
  } else {
    // 'score': tied items naturally sort by 7d velocity then stars
    arr.sort((a, b) => {
      const sa = Number(a.trend_score ?? a.score ?? 0);
      const sb = Number(b.trend_score ?? b.score ?? 0);
      if (sb !== sa) return sb - sa;
      const va = Number(a.velocity_7d ?? a.weekly_stars ?? 0);
      const vb = Number(b.velocity_7d ?? b.weekly_stars ?? 0);
      if (vb !== va) return vb - va;
      return (a.rank ?? 999) - (b.rank ?? 999);
    });
  }
  return arr;
}

function getFilteredList(savedSet) {
  const raw = STATE.data?.[STATE.tab] || [];
  return sortItems(
    raw.filter((it) => {
      if (STATE.savedOnly && !savedSet.has(getRepoId(it))) return false;
      if (STATE.category !== 'all' && it.category !== STATE.category) return false;
      return matchesQuery(it);
    }),
  );
}

/* --------------------------------------------------------------------------
   Date & Update Bar Formatting
   -------------------------------------------------------------------------- */
function nextMondayFrom(from) {
  const d = new Date(from);
  const day = d.getDay();
  const add = day === 1 ? 7 : ((8 - day) % 7 || 7);
  d.setDate(d.getDate() + add);
  return d;
}

function fmtFull(d) {
  const k = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} (${k[d.getDay()]})`;
}

function renderUpdateBar() {
  const d = STATE.data || {};
  const rawTs = d.generated_at || d.generated;
  const ts = rawTs ? new Date(rawTs) : null;
  const updEl = document.getElementById('updated-at');
  const nxtEl = document.getElementById('next-at');
  const nxtCont = document.getElementById('next-at-container');
  const nxtSep = document.getElementById('next-at-sep');
  const verEl = document.getElementById('version-pill');
  const verSep = document.getElementById('version-sep');
  const sumEl = document.getElementById('page-summary');

  if (updEl) {
    updEl.textContent = ts && !Number.isNaN(ts.getTime()) ? fmtFull(ts) : String(rawTs || '—');
  }
  if (STATE.source === 'latest' && ts && !Number.isNaN(ts.getTime())) {
    const nm = nextMondayFrom(ts);
    const k = ['일', '월', '화', '수', '목', '금', '토'];
    if (nxtEl) nxtEl.textContent = `${nm.getMonth() + 1}/${nm.getDate()} (${k[nm.getDay()]})`;
    if (nxtCont) nxtCont.hidden = false;
    if (nxtSep) nxtSep.hidden = false;
  } else {
    if (nxtCont) nxtCont.hidden = true;
    if (nxtSep) nxtSep.hidden = true;
  }

  const ver = d.version || '';
  const showVer = Boolean(ver) && STATE.source !== 'latest';
  if (verEl) {
    verEl.textContent = ver;
    verEl.hidden = !showVer;
  }
  if (verSep) verSep.hidden = !showVer;

  if (sumEl) {
    const rising = d.rising || [];
    const classic = d.classic || [];
    const total = rising.length + classic.length;
    const newCount = [...rising, ...classic].filter((it) => it.is_new || (it.badges || []).some((b) => /신상|NEW/i.test(b))).length;
    sumEl.textContent = newCount > 0 ? `이번 주 ${total}개 수집 · 신규 ${newCount}개` : `이번 주 ${total}개 수집`;
  }
}

/* --------------------------------------------------------------------------
   Archive Dropdown (handles both Array and { archives } shapes)
   -------------------------------------------------------------------------- */
function renderArchiveMenu() {
  const ul = document.getElementById('archive-menu');
  const wrap = ul?.closest('.pl-archive-wrap');
  const btnLabel = document.getElementById('archive-btn-label');
  if (!ul) return;
  if (wrap) wrap.hidden = STATE.archives.length === 0;

  const latestVer = STATE.data?.version || '';
  const items = [
    `<li><button type="button" data-source="latest" class="${STATE.source === 'latest' ? 'is-active' : ''}"><span>최신 주차</span><span class="mono">${escapeHTML(latestVer || 'latest')}</span></button></li>`,
  ];

  for (const a of STATE.archives) {
    const file = typeof a === 'string' ? a : a.file;
    if (!file) continue;
    const m = String(file).match(/(\d{4})-(\d{2})-(\d{2})/);
    const dt = m ? `${m[1]}.${m[2]}.${m[3]}` : String(a.generated_at || '').slice(0, 10) || '—';
    const ver = (typeof a === 'object' && a.version) ? a.version : (m ? `v${dt}` : file);
    if (STATE.source === 'latest' && latestVer && ver === latestVer) continue;
    items.push(
      `<li><button type="button" data-source="${escapeHTML(file)}" class="${STATE.source === file ? 'is-active' : ''}"><span>${escapeHTML(ver)}</span><span class="mono" style="color:var(--text-muted)">${escapeHTML(dt)}</span></button></li>`,
    );
  }
  ul.innerHTML = items.join('');

  if (btnLabel) {
    btnLabel.textContent = STATE.source === 'latest' ? '지난 주차 아카이브' : `아카이브 (${STATE.source.replace('.json', '')})`;
  }
}

/* --------------------------------------------------------------------------
   Hero Spotlight + Category Telemetry Bar
   -------------------------------------------------------------------------- */
function renderHeroPanel() {
  const spotEl = document.getElementById('plugins-spotlight');
  const catHost = document.getElementById('plugins-cat-telemetry');
  const catTotalEl = document.getElementById('plugins-cat-total');
  const activeList = STATE.data?.[STATE.tab] || [];

  if (spotEl) {
    const topItem = sortItems(activeList)[0] || (STATE.data?.rising || [])[0];
    if (!topItem) {
      spotEl.innerHTML = `<div style="font-size:var(--text-xs);color:var(--text-muted)">표시할 스포트라이트 항목이 없습니다.</div>`;
    } else {
      const repoId = getRepoId(topItem);
      const v7d = Number(topItem.velocity_7d ?? topItem.weekly_stars ?? 0);
      spotEl.innerHTML = `
        <div class="pl-spotlight-head">
          <span class="aw-badge aw-badge--accent">${STATE.tab === 'rising' ? '#01 이번 주 주목' : '#01 클래식 대표'}</span>
          <span class="mono" style="font-size:12px;color:var(--mint);font-weight:700">${v7d > 0 ? `+${formatNum(v7d)}/wk · ` : ''}★ ${formatStars(topItem.stars)}</span>
        </div>
        <button type="button" class="pl-spotlight-title" style="text-align:left" data-open="${escapeHTML(repoId)}">${escapeHTML(topItem.name || repoId)}</button>
        <p class="pl-spotlight-desc">${escapeHTML(topItem.catchphrase || stripRepoPrefix(topItem.title_ko, topItem.name))}</p>
      `;
    }
  }

  if (catHost) {
    if (catTotalEl) catTotalEl.textContent = `${activeList.length}개`;
    const segments = CATEGORIES.filter((c) => c.id !== 'all')
      .map((c) => ({
        id: c.id,
        label: c.label_ko,
        value: activeList.filter((it) => it.category === c.id).length,
        color: CAT_COLORS[c.id] || 'var(--accent)',
      }))
      .filter((s) => s.value > 0);

    catHost.innerHTML = renderStackedBar(segments, {
      height: 12,
      interactive: true,
      showLegend: true,
      ariaLabel: '현재 탭 카테고리별 플러그인 분포',
    });

    catHost.querySelectorAll('[data-segment-id]').forEach((el) => {
      const catId = el.dataset.segmentId;
      const applyCat = () => {
        STATE.savedOnly = false;
        STATE.category = STATE.category === catId ? 'all' : catId;
        render();
      };
      el.addEventListener('click', applyCat);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          applyCat();
        }
      });
    });
  }
}

/* --------------------------------------------------------------------------
   Toolbar, Chips & Counts
   -------------------------------------------------------------------------- */
function renderCategoryChips(savedSet) {
  const wrap = document.getElementById('cat-filter');
  if (!wrap) return;
  const list = STATE.data?.[STATE.tab] || [];

  const chipsHtml = CATEGORIES.map((c) => {
    const count = c.id === 'all' ? list.length : list.filter((x) => x.category === c.id).length;
    if (c.id !== 'all' && count === 0) return '';
    const isActive = STATE.category === c.id && !STATE.savedOnly;
    return `<button type="button" class="aw-chip${isActive ? ' is-active' : ''}" data-cat="${escapeHTML(c.id)}" aria-pressed="${isActive}">
      <span>${escapeHTML(c.label_ko)}</span>
      <span class="mono" style="color:var(--text-muted)">${count}</span>
    </button>`;
  }).join('');

  const bmCount = list.filter((it) => savedSet.has(getRepoId(it))).length;
  const bmChip = `<button type="button" class="aw-chip${STATE.savedOnly ? ' is-active' : ''}" id="plugin-bookmark-filter-chip" aria-pressed="${STATE.savedOnly}">
    <span>★ 저장</span>
    <span class="mono" style="color:var(--text-muted)">${bmCount}</span>
  </button>`;

  wrap.innerHTML = chipsHtml + bmChip;
}

function updateTabCounts(savedSet) {
  const d = STATE.data || {};
  const rEl = document.getElementById('rising-count');
  const cEl = document.getElementById('classic-count');
  const risingTotal = (d.rising || []).length;
  const classicTotal = (d.classic || []).length;
  const hasFilter = Boolean(STATE.query) || STATE.category !== 'all' || STATE.savedOnly;

  if (!hasFilter) {
    if (rEl) rEl.textContent = String(risingTotal);
    if (cEl) cEl.textContent = String(classicTotal);
    return;
  }

  const fn = (it) => {
    if (STATE.savedOnly && !savedSet.has(getRepoId(it))) return false;
    if (STATE.category !== 'all' && it.category !== STATE.category) return false;
    return matchesQuery(it);
  };
  if (rEl) rEl.textContent = `${(d.rising || []).filter(fn).length}/${risingTotal}`;
  if (cEl) cEl.textContent = `${(d.classic || []).filter(fn).length}/${classicTotal}`;
}

/* --------------------------------------------------------------------------
   Card & List Item Templates
   -------------------------------------------------------------------------- */
function cardHTML(item, idx, tieInfo, savedSet) {
  const repoId = getRepoId(item);
  const safeId = escapeHTML(repoId);
  const owner = item.owner || repoId.split('/')[0] || 'CC';
  const rank = item.rank ?? idx + 1;
  const isNew = Boolean(item.is_new) || (item.badges || []).some((b) => /신상|7일|NEW/i.test(b));
  const isBookmarked = savedSet.has(repoId);
  const weeklyDelta = item.velocity_7d ?? item.weekly_stars;
  const suspicious = isSuspiciousVelocity(item);
  const hasValidCli = STATE.source === 'latest' && isValidCliCommand(item.install_hint);
  const cliCmd = hasValidCli ? String(item.install_hint).trim() : '';
  const repoUrl = safeUrl(item.repo_url || item.official_url || (safeRepoId(repoId) ? `https://github.com/${safeRepoId(repoId)}` : '#'));
  const displayTitle = stripRepoPrefix(item.title_ko, item.name) || item.catchphrase || item.name || repoId;
  const scoreVal = item.trend_score ?? item.score;

  const feats = (item.key_features || [])
    .slice(0, 3)
    .map((f) => `<li><span style="color:var(--mint)">✓</span><span>${escapeHTML(f.trim())}</span></li>`)
    .join('');

  const tags = (item.tags || [])
    .slice(0, 3)
    .map((t) => `<button type="button" class="pl-tag-btn" data-tag-filter="${escapeHTML(t)}">#${escapeHTML(t)}</button>`)
    .join('');

  return `
    <article class="aw-card pl-card" data-id="${safeId}" data-open="${safeId}">
      <div class="pl-card-top">
        <div class="pl-card-id-row">
          ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.thumbnail_url))}
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span class="aw-badge mono">#${String(rank).padStart(2, '0')}</span>
              <span class="aw-badge">${escapeHTML(String(item.category || '').toUpperCase())}</span>
              ${isNew ? `<span class="aw-badge aw-badge--mint">신상</span>` : ''}
              ${scoreVal != null && !(tieInfo.tied && Number(scoreVal) === tieInfo.tiedValue) ? `<span class="aw-badge aw-badge--accent mono">${escapeHTML(String(scoreVal))}점</span>` : ''}
            </div>
            <div class="pl-repo-id" style="margin-top:4px">${formatRepoId(repoId)}</div>
          </div>
        </div>
        <button type="button" class="aw-btn pl-mini-btn" style="flex-shrink:0" data-plugin-bookmark="${safeId}" aria-pressed="${isBookmarked}" aria-label="${isBookmarked ? '저장 해제' : '저장하기'}">
          ${isBookmarked ? '★ 저장됨' : '☆ 저장'}
        </button>
      </div>

      <h3 style="font-size:var(--text-md);line-height:1.4">
        <button type="button" class="pl-card-title-btn" data-open="${safeId}">${escapeHTML(displayTitle)}</button>
      </h3>

      ${item.use_case ? `<div class="pl-usecase"><strong style="color:var(--accent)">추천 용도:</strong> ${escapeHTML(item.use_case)}</div>` : ''}
      ${feats ? `<ul class="pl-features">${feats}</ul>` : ''}

      ${hasValidCli
        ? `<button type="button" class="pl-cli-btn" data-copy-cli="${escapeHTML(cliCmd)}" title="설치 명령어 복사">
             <span style="color:var(--accent)">❯</span>
             <span class="pl-cli-cmd">${escapeHTML(cliCmd)}</span>
             <span style="color:var(--accent);font-weight:700">복사</span>
           </button>`
        : ''}

      <div class="aw-card-footer">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
          <span class="mono" style="font-size:12px;font-weight:700;color:var(--text-primary)">★ ${formatStars(item.stars)}</span>
          ${weeklyDelta && weeklyDelta > 0
            ? (suspicious
              ? `<span class="aw-badge aw-badge--amber mono" title="추정치·검증 필요">+${formatNum(weeklyDelta)}/w · 추정</span>`
              : `<span class="aw-badge aw-badge--mint mono">+${formatNum(weeklyDelta)}/w</span>`)
            : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          ${!hasValidCli ? `<a class="aw-btn pl-mini-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">README 참고 → GitHub ↗</a>` : `<a class="aw-btn aw-btn--ghost pl-mini-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>`}
        </div>
      </div>

      ${tags ? `<div class="pl-tags">${tags}</div>` : ''}
    </article>
  `;
}

function listRowHTML(item, idx, tieInfo, savedSet) {
  const repoId = getRepoId(item);
  const safeId = escapeHTML(repoId);
  const owner = item.owner || repoId.split('/')[0] || 'CC';
  const rank = item.rank ?? idx + 1;
  const isBookmarked = savedSet.has(repoId);
  const weeklyDelta = item.velocity_7d ?? item.weekly_stars;
  const suspicious = isSuspiciousVelocity(item);
  const hasValidCli = STATE.source === 'latest' && isValidCliCommand(item.install_hint);
  const cliCmd = hasValidCli ? String(item.install_hint).trim() : '';
  const repoUrl = safeUrl(item.repo_url || item.official_url || (safeRepoId(repoId) ? `https://github.com/${safeRepoId(repoId)}` : '#'));
  const displayTitle = stripRepoPrefix(item.title_ko, item.name) || item.catchphrase || item.name || repoId;
  const scoreVal = item.score ?? item.trend_score;

  return `
    <article class="pl-list-row" data-id="${safeId}" data-open="${safeId}">
      <span class="mono" style="font-weight:700;color:var(--text-muted)">#${String(rank).padStart(2, '0')}</span>
      <div style="display:flex;align-items:center;gap:10px;min-width:0">
        ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.thumbnail_url))}
        <div style="min-width:0">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="aw-badge">${escapeHTML(String(item.category || '').toUpperCase())}</span>
            <span class="mono" style="font-size:12px;color:var(--text-muted)">${escapeHTML(repoId)}</span>
            ${scoreVal != null && !(tieInfo.tied && Number(scoreVal) === tieInfo.tiedValue) ? `<span class="aw-badge aw-badge--accent mono">${escapeHTML(String(scoreVal))}점</span>` : ''}
          </div>
          <button type="button" class="pl-card-title-btn" style="font-size:var(--text-sm);margin-top:2px" data-open="${safeId}">${escapeHTML(displayTitle)}</button>
        </div>
      </div>
      <div class="mono" style="font-size:12px;text-align:right">
        <div style="font-weight:700">★ ${formatStars(item.stars)}</div>
        ${weeklyDelta > 0 ? `<div style="color:${suspicious ? 'var(--amber)' : 'var(--mint)'}">+${formatNum(weeklyDelta)}/w${suspicious ? ' 추정' : ''}</div>` : ''}
      </div>
      <div>
        ${hasValidCli
          ? `<button type="button" class="aw-btn pl-mini-btn" data-copy-cli="${escapeHTML(cliCmd)}">명령 복사</button>`
          : `<a class="aw-btn pl-mini-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">README → GitHub ↗</a>`}
      </div>
      <button type="button" class="aw-btn pl-mini-btn" data-plugin-bookmark="${safeId}" aria-pressed="${isBookmarked}" aria-label="${isBookmarked ? '저장 해제' : '저장하기'}">${isBookmarked ? '★' : '☆'}</button>
    </article>
  `;
}

/* --------------------------------------------------------------------------
   Detail Modal (Strictly Real Fields from latest.json) & Criteria Modal
   -------------------------------------------------------------------------- */
function findItem(id) {
  const d = STATE.data || {};
  const match = (x) => getRepoId(x) === id || x.name === id;
  const rIdx = (d.rising || []).findIndex(match);
  if (rIdx >= 0) return { item: d.rising[rIdx], tab: 'rising', rank: d.rising[rIdx].rank ?? rIdx + 1 };
  const cIdx = (d.classic || []).findIndex(match);
  if (cIdx >= 0) return { item: d.classic[cIdx], tab: 'classic', rank: d.classic[cIdx].rank ?? cIdx + 1 };
  return null;
}

function openPluginModal(id) {
  const hit = findItem(id);
  if (!hit) return;
  const { item, tab, rank } = hit;
  const repoId = getRepoId(item);
  const owner = item.owner || repoId.split('/')[0] || 'CC';
  const tabLabel = tab === 'rising' ? '이번 주 뜨는' : '이미 유명한';
  const repoUrl = safeUrl(item.repo_url || item.official_url || (safeRepoId(repoId) ? `https://github.com/${safeRepoId(repoId)}` : '#'));
  const hasValidCli = STATE.source === 'latest' && isValidCliCommand(item.install_hint);
  const cliCmd = hasValidCli ? String(item.install_hint).trim() : '';
  const suspicious = isSuspiciousVelocity(item);
  const bookmarked = isPluginSaved(repoId);

  // Real metrics ONLY from latest.json
  const velScore = Number.isFinite(Number(item.velocity_score)) ? Number(item.velocity_score) : null;
  const growthRatePct = Number.isFinite(Number(item.growth_rate)) ? Number(item.growth_rate) * 100 : null;
  const sourceCount = Number.isFinite(Number(item.source_count)) ? Number(item.source_count) : (item.sources?.length || 0);
  const v7d = Number(item.velocity_7d ?? item.weekly_stars ?? 0);

  const metricsHtml = `
    <div class="pl-metric-grid">
      <div class="pl-metric-card">
        <div style="display:flex;justify-content:space-between;font-size:12px">
          <span style="color:var(--text-muted)">주간 속도 점수 (velocity_score)</span>
          <strong class="mono">${velScore !== null ? `${velScore}/100` : '—'}</strong>
        </div>
        <div class="pl-metric-bar"><div class="pl-metric-fill" style="width:${Math.min(100, Math.max(0, velScore || 0))}%;background:var(--mint)"></div></div>
      </div>
      <div class="pl-metric-card">
        <div style="display:flex;justify-content:space-between;font-size:12px">
          <span style="color:var(--text-muted)">7일 성장률 (growth_rate)</span>
          <strong class="mono">${growthRatePct !== null ? `${growthRatePct.toFixed(1)}%` : '—'}</strong>
        </div>
        <div class="pl-metric-bar"><div class="pl-metric-fill" style="width:${Math.min(100, Math.max(2, growthRatePct || 0))}%;background:var(--accent)"></div></div>
      </div>
      <div class="pl-metric-card">
        <div style="display:flex;justify-content:space-between;font-size:12px">
          <span style="color:var(--text-muted)">총 스타 · 7일 증감</span>
          <strong class="mono">★ ${formatNum(item.stars)}${v7d > 0 ? ` (+${formatNum(v7d)})` : ''}</strong>
        </div>
        <span style="font-size:11px;color:${suspicious ? 'var(--amber)' : 'var(--text-muted)'}">${suspicious ? '추정치·검증 필요 (원장 기준선 없음)' : 'GitHub 실측 스냅샷 기준'}</span>
      </div>
      <div class="pl-metric-card">
        <div style="display:flex;justify-content:space-between;font-size:12px">
          <span style="color:var(--text-muted)">교차 출처 수 (source_count)</span>
          <strong class="mono">${sourceCount}곳</strong>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">${(item.sources || []).map((s) => `<span class="aw-badge">${escapeHTML(SOURCE_LABEL[s] || s)}</span>`).join('') || '<span style="font-size:11px;color:var(--text-muted)">GitHub</span>'}</div>
      </div>
    </div>
  `;

  const feats = (item.key_features || []).map((f) => `<li style="padding:3px 0">• ${escapeHTML(f.trim())}</li>`).join('');
  const eviHtml = (item.evidence || []).length
    ? `<ul style="display:flex;flex-direction:column;gap:6px">${item.evidence.map((ev) => {
        const src = SOURCE_LABEL[ev.source] || ev.source || '출처';
        const lbl = ev.label || src;
        return `<li style="display:flex;align-items:center;gap:8px;font-size:12.5px">
          <span class="aw-badge">${escapeHTML(src)}</span>
          ${ev.url ? `<a href="${escapeHTML(safeUrl(ev.url))}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);font-weight:600">${escapeHTML(lbl)} ↗</a>` : `<span>${escapeHTML(lbl)}</span>`}
        </li>`;
      }).join('')}</ul>`
    : '';
  const tagsHtml = (item.tags || []).map((t) => `<button type="button" class="pl-tag-btn" data-modal-tag="${escapeHTML(t)}">#${escapeHTML(t)}</button>`).join('');

  const html = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
      <span class="aw-badge aw-badge--accent">${escapeHTML(tabLabel)}</span>
      <span class="aw-badge mono">#${String(rank).padStart(2, '0')}</span>
      <span class="aw-badge">${escapeHTML(String(item.category || '').toUpperCase())}</span>
      ${item.trend_score != null ? `<span class="aw-badge mono">트렌드 ${escapeHTML(item.trend_score)}점</span>` : ''}
      ${suspicious ? `<span class="aw-badge aw-badge--amber">추정치·검증 필요</span>` : ''}
    </div>

    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
      ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.thumbnail_url))}
      <div class="mono" style="font-size:13px;color:var(--text-secondary)">${formatRepoId(repoId)}</div>
    </div>

    <h2 id="aw-modal-title" style="font-size:var(--text-xl);line-height:1.35;margin-bottom:10px">${escapeHTML(stripRepoPrefix(item.title_ko, item.name) || item.name || repoId)}</h2>

    ${item.summary_ko ? `<p class="prose-measure" style="font-size:var(--text-sm);line-height:1.7;color:var(--text-secondary)">${escapeHTML(item.summary_ko)}</p>` : ''}

    ${metricsHtml}

    ${feats ? `<div class="pl-modal-section"><strong style="font-size:var(--text-xs);color:var(--text-muted)">핵심 기능</strong><ul style="font-size:var(--text-sm);color:var(--text-secondary);line-height:1.6">${feats}</ul></div>` : ''}

    ${item.use_case ? `<div class="pl-modal-section"><div class="pl-usecase"><strong>추천 활용:</strong> ${escapeHTML(item.use_case)}</div></div>` : ''}

    <div class="pl-modal-section">
      <strong style="font-size:var(--text-xs);color:var(--text-muted)">설치 안내</strong>
      ${hasValidCli
        ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:var(--r-sm);background:var(--bg-code);border:1px solid var(--border-default)">
             <code class="mono" style="font-size:12px;overflow-x:auto">${escapeHTML(cliCmd)}</code>
             <button type="button" class="aw-btn aw-btn--primary" data-copy-cli="${escapeHTML(cliCmd)}">복사</button>
           </div>`
        : `<p style="font-size:var(--text-xs);color:var(--text-muted)">자동 추출된 CLI가 없거나 확인이 필요합니다. 아래 GitHub 저장소 README에서 공식 설치 방법을 확인하세요.</p>`}
    </div>

    ${eviHtml ? `<div class="pl-modal-section"><strong style="font-size:var(--text-xs);color:var(--text-muted)">수집 근거</strong>${eviHtml}</div>` : ''}

    ${tagsHtml ? `<div class="pl-modal-section"><div class="pl-tags">${tagsHtml}</div></div>` : ''}

    <div class="pl-modal-section" style="flex-direction:row;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" class="aw-btn" id="pl-modal-bm-btn" data-modal-bm="${escapeHTML(repoId)}" aria-pressed="${bookmarked}">${bookmarked ? '★ 저장됨' : '☆ 저장하기'}</button>
        <button type="button" class="aw-btn" data-copy-plugin="${escapeHTML(repoId)}">정보 복사</button>
      </div>
      <a class="aw-btn aw-btn--primary" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub에서 열기 ↗</a>
    </div>
  `;

  openModal(html, { labelledBy: 'aw-modal-title' });
}

function openCriteriaModal() {
  const formulaBar = renderStackedBar(
    [
      { id: 'velocity', label: 'Velocity (속도)', value: 40, color: 'var(--mint)' },
      { id: 'buzz', label: 'Community Buzz', value: 30, color: 'var(--accent)' },
      { id: 'quality', label: 'Quality (품질)', value: 20, color: 'var(--info)' },
      { id: 'recency', label: 'Recency (최신성)', value: 10, color: 'var(--amber)' },
    ],
    { height: 14, interactive: false, showLegend: true, ariaLabel: '트렌드 점수 4축 가중치' },
  );

  openModal(`
    <div style="font-family:var(--p-font-mono);font-size:11px;color:var(--accent);font-weight:700;letter-spacing:0.04em;margin-bottom:6px">CC-TRENDS · SCORING</div>
    <h2 id="aw-modal-title" style="font-size:var(--text-xl);margin-bottom:8px">순위는 어떻게 매겨지나요?</h2>
    <p style="font-size:var(--text-sm);color:var(--text-muted);margin-bottom:16px">매주 4가지 축의 가중 합산 점수로 다시 계산합니다.</p>

    <div style="padding:14px;border-radius:var(--r-md);background:var(--bg-surface);border:1px solid var(--border-subtle);margin-bottom:16px">
      <div class="mono" style="font-size:13px;font-weight:700;margin-bottom:10px">score = 0.4·velocity + 0.3·buzz + 0.2·quality + 0.1·recency</div>
      ${formulaBar}
    </div>

    <div class="pl-metric-grid">
      <div class="pl-metric-card">
        <strong>이번 주 뜨는 (Rising)</strong>
        <span style="font-size:12px;color:var(--text-muted)">아래 조건 중 1개 이상 충족</span>
        <ul style="font-size:12px;color:var(--text-secondary);line-height:1.6">
          <li>• 생성 30일 이내 신상</li>
          <li>• velocity ≥ 60 + 14일 내 커뮤니티 2건+</li>
          <li>• velocity ≥ 80 (단일 출처 폭발 성장)</li>
          <li>• HN 프론트페이지 최근 7일 내 도달</li>
        </ul>
      </div>
      <div class="pl-metric-card">
        <strong>이미 유명한 (Classic)</strong>
        <span style="font-size:12px;color:var(--text-muted)">아래 조건 전부 충족</span>
        <ul style="font-size:12px;color:var(--text-secondary);line-height:1.6">
          <li>• 총 스타 ≥ 500</li>
          <li>• 생성 60일 경과</li>
          <li>• 최근 30일 내 커밋 존재</li>
          <li>• Gemini(Google)·Claude(Anthropic)·ChatGPT(OpenAI) 공식 오픈소스 제외</li>
        </ul>
      </div>
    </div>

    <div class="pl-modal-section">
      <strong style="font-size:var(--text-xs);color:var(--text-muted)">편향 보정 및 동점 처리</strong>
      <p style="font-size:12.5px;color:var(--text-secondary);line-height:1.6">• 한국어 README·블로그 발견 시 buzz +10 가산 (언어권 규모 차이 보정)</p>
      <p style="font-size:12.5px;color:var(--text-secondary);line-height:1.6">• Gemini·Claude·ChatGPT 공식 오픈소스는 Classic(이미 유명한) 목록에서 제외하고 커뮤니티 생태계 플러그인을 우선 선정합니다.</p>
      <p style="font-size:12.5px;color:var(--text-secondary);line-height:1.6">• 모든 항목이 동일 점수(동점)일 때는 중복 배지를 숨기고 주간 스타 증가순으로 정렬합니다.</p>
    </div>
  `, { labelledBy: 'aw-modal-title' });
}

function copyPluginBriefing(id) {
  const hit = findItem(id);
  if (!hit?.item) return;
  const it = hit.item;
  const hasCli = isValidCliCommand(it.install_hint);
  const lines = [
    `[Claude Code 도구] ${it.title_ko || it.id} (${it.id})`,
    it.catchphrase ? `- ${it.catchphrase}` : '',
    it.use_case ? `- 추천: ${it.use_case}` : '',
    hasCli ? `- 설치: ${String(it.install_hint).trim()}` : '',
    `- 링크: ${safeUrl(it.official_url || it.repo_url || `https://github.com/${safeRepoId(it.id)}`)}`,
  ].filter(Boolean);
  copyToClipboard(lines.join('\n'), '도구 브리핑이 복사되었습니다');
}

/* --------------------------------------------------------------------------
   Main Render & Data Loaders
   -------------------------------------------------------------------------- */
function render() {
  syncUrl();

  const searchEl = document.getElementById('search');
  if (searchEl && searchEl.value !== STATE.query) searchEl.value = STATE.query;
  const clearBtn = document.getElementById('search-clear-btn');
  const kbdHint = document.getElementById('search-kbd-hint');
  if (clearBtn) clearBtn.hidden = !STATE.query;
  if (kbdHint) kbdHint.hidden = Boolean(STATE.query);

  const sortEl = document.getElementById('plugin-sort-select');
  if (sortEl) sortEl.value = STATE.sort;

  document.getElementById('tab-rising')?.setAttribute('aria-selected', String(STATE.tab === 'rising'));
  document.getElementById('tab-classic')?.setAttribute('aria-selected', String(STATE.tab === 'classic'));

  const viewLabel = document.getElementById('view-toggle-label');
  if (viewLabel) viewLabel.textContent = STATE.view === 'list' ? '카드 보기' : '리스트 보기';

  renderHeroPanel();
  const savedSet = getSavedPlugins();
  renderCategoryChips(savedSet);
  updateTabCounts(savedSet);

  const rawList = STATE.data?.[STATE.tab] || [];
  const tieInfo = checkTiedScores(rawList);
  const tieNotice = document.getElementById('plugins-tie-notice');
  const tieText = document.getElementById('plugins-tie-text');
  if (tieNotice) {
    tieNotice.hidden = !tieInfo.tied;
    if (tieInfo.tied && tieText) {
      tieText.textContent = tieInfo.tiedCount === tieInfo.total
        ? `전 항목 동점 (${tieInfo.tiedValue}점) · 중복 점수 배지를 숨기고 주간 스타순으로 정렬했습니다.`
        : `${tieInfo.total}개 중 ${tieInfo.tiedCount}개 동점 (${tieInfo.tiedValue}점) · 중복 점수 배지를 숨기고 주간 스타순으로 정렬했습니다.`;
    }
  }

  const grid = document.getElementById('grid');
  if (!grid) return;
  grid.classList.toggle('is-list', STATE.view === 'list');

  const items = getFilteredList(savedSet);
  if (!items.length) {
    let msg = '일치하는 플러그인이 없습니다. 필터나 검색어를 변경해 보세요.';
    if (STATE.loadError) msg = `데이터를 불러오지 못했습니다 (${STATE.loadError}).`;
    else if (STATE.savedOnly) msg = '저장한 플러그인이 없습니다. 카드의 ☆ 저장 버튼을 눌러 모아보세요.';
    grid.innerHTML = `<div class="aw-empty" style="grid-column:1/-1">
      <p>${escapeHTML(msg)}</p>
      <button type="button" class="aw-btn" id="clear-plugin-filters-btn">필터 초기화</button>
    </div>`;
    return;
  }

  grid.innerHTML = items
    .map((it, idx) => (STATE.view === 'list' ? listRowHTML(it, idx, tieInfo, savedSet) : cardHTML(it, idx, tieInfo, savedSet)))
    .join('');
}

function registerPluginSearch() {
  const all = [
    ...(STATE.data?.rising || []).map((p) => ({ ...p, _tab: 'rising' })),
    ...(STATE.data?.classic || []).map((p) => ({ ...p, _tab: 'classic' })),
  ];
  registerSearchItems(
    all.map((p) => {
      const repoId = getRepoId(p);
      return {
        id: `plugin-item:${repoId}`,
        group: p._tab === 'rising' ? '이번 주 뜨는 플러그인' : '이미 유명한 플러그인',
        title: p.title_ko || p.name || repoId,
        subtitle: p.catchphrase || p.use_case || repoId,
        badge: p.category || 'tool',
        keywords: `${repoId} ${p.name || ''} ${(p.tags || []).join(' ')}`,
        onSelect: () => openPluginModal(repoId),
      };
    }),
  );
}

async function load(source = 'latest') {
  source ||= 'latest';
  STATE.source = source;
  const url = STATE.source === 'latest' ? 'data/latest.json' : `data/archive/${encodeURIComponent(STATE.source)}`;
  try {
    const data = await fetchJsonCached(url, { cache: 'no-cache' });
    if (STATE.source !== source) return;
    if (Array.isArray(data?.rising)) data.rising.forEach((it, idx) => { it.rank ??= idx + 1; });
    if (Array.isArray(data?.classic)) data.classic.forEach((it, idx) => { it.rank ??= idx + 1; });
    STATE.data = data;
    STATE.loadError = null;
  } catch (err) {
    if (STATE.source !== source) return;
    STATE.loadError = err?.message || 'Fetch error';
    STATE.data = { generated_at: null, rising: [], classic: [] };
  }
  renderUpdateBar();
  renderArchiveMenu();
  render();
  registerPluginSearch();
}

async function loadArchives() {
  try {
    const res = await fetch('data/archive/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    STATE.archives = Array.isArray(json) ? json : (Array.isArray(json?.archives) ? json.archives : []);
  } catch {
    STATE.archives = [];
  }
  renderArchiveMenu();
}

function bindEvents() {
  // Tab switch
  document.getElementById('tab-rising')?.addEventListener('click', () => {
    STATE.tab = 'rising';
    render();
  });
  document.getElementById('tab-classic')?.addEventListener('click', () => {
    STATE.tab = 'classic';
    render();
  });

  // Sort & View toggle
  document.getElementById('plugin-sort-select')?.addEventListener('change', (e) => {
    STATE.sort = e.target.value;
    render();
  });

  document.getElementById('view-toggle')?.addEventListener('click', () => {
    STATE.view = STATE.view === 'card' ? 'list' : 'card';
    try { localStorage.setItem(VIEW_KEY, STATE.view); } catch {}
    render();
  });

  // Search input + Clear + Esc
  const searchEl = document.getElementById('search');
  searchEl?.addEventListener('input', (e) => {
    STATE.query = e.target.value.trim();
    render();
  });
  searchEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && STATE.query) {
      e.preventDefault();
      STATE.query = '';
      searchEl.value = '';
      render();
    }
  });
  document.getElementById('search-clear-btn')?.addEventListener('click', () => {
    STATE.query = '';
    if (searchEl) {
      searchEl.value = '';
      searchEl.focus();
    }
    render();
  });

  // Category & Saved chips
  document.getElementById('cat-filter')?.addEventListener('click', (e) => {
    const bmBtn = e.target.closest('#plugin-bookmark-filter-chip');
    if (bmBtn) {
      STATE.savedOnly = !STATE.savedOnly;
      render();
      return;
    }
    const catBtn = e.target.closest('[data-cat]');
    if (!catBtn) return;
    STATE.savedOnly = false;
    STATE.category = catBtn.dataset.cat;
    render();
  });

  // Archive dropdown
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
    const btn = e.target.closest('button[data-source]');
    if (!btn) return;
    archiveMenu.hidden = true;
    archiveBtn?.setAttribute('aria-expanded', 'false');
    load(btn.dataset.source);
  });
  document.addEventListener('click', (e) => {
    if (archiveMenu && !archiveMenu.hidden && !e.target.closest('.pl-archive-wrap')) {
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

  // Spotlight click
  document.getElementById('plugins-spotlight')?.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const btn = e.target.closest('[data-open]');
    if (btn) openPluginModal(btn.dataset.open);
  });

  // Criteria modal
  document.getElementById('open-criteria-top')?.addEventListener('click', openCriteriaModal);

  // Grid interactions
  document.getElementById('grid')?.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;

    if (e.target.closest('#clear-plugin-filters-btn')) {
      STATE.category = 'all';
      STATE.savedOnly = false;
      STATE.query = '';
      if (searchEl) searchEl.value = '';
      render();
      return;
    }

    const cliBtn = e.target.closest('[data-copy-cli]');
    if (cliBtn) {
      e.stopPropagation();
      copyToClipboard(cliBtn.dataset.copyCli || '', '설치 명령어가 복사되었습니다');
      return;
    }

    const bmBtn = e.target.closest('[data-plugin-bookmark]');
    if (bmBtn) {
      e.stopPropagation();
      const saved = toggleSavedPlugin(bmBtn.dataset.pluginBookmark);
      showToast(saved ? '저장했습니다 ★' : '저장 목록에서 제거했습니다');
      render();
      return;
    }

    const tagBtn = e.target.closest('[data-tag-filter]');
    if (tagBtn) {
      e.stopPropagation();
      STATE.query = tagBtn.dataset.tagFilter;
      if (searchEl) searchEl.value = STATE.query;
      render();
      showToast(`#${STATE.query} 태그로 필터링했습니다`);
      return;
    }

    if (e.target.closest('a')) return;
    if (window.getSelection && window.getSelection().toString().trim().length > 0) return;

    const card = e.target.closest('[data-open]');
    if (card) openPluginModal(card.dataset.open);
  });

  // Modal delegated actions (inside #aw-modal)
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const inModal = e.target.closest('#aw-modal');
    if (!inModal) return;

    const cliBtn = e.target.closest('[data-copy-cli]');
    if (cliBtn) {
      copyToClipboard(cliBtn.dataset.copyCli || '', '설치 명령어가 복사되었습니다');
      return;
    }

    const copyPluginBtn = e.target.closest('[data-copy-plugin]');
    if (copyPluginBtn) {
      copyPluginBriefing(copyPluginBtn.dataset.copyPlugin);
      return;
    }

    const bmBtn = e.target.closest('[data-modal-bm]');
    if (bmBtn) {
      const id = bmBtn.dataset.modalBm;
      const saved = toggleSavedPlugin(id);
      bmBtn.setAttribute('aria-pressed', String(saved));
      bmBtn.textContent = saved ? '★ 저장됨' : '☆ 저장하기';
      showToast(saved ? '저장했습니다 ★' : '저장 목록에서 제거했습니다');
      render();
      return;
    }

    const tagBtn = e.target.closest('[data-modal-tag]');
    if (tagBtn) {
      const tag = tagBtn.dataset.modalTag;
      closeModal();
      STATE.query = tag;
      if (searchEl) searchEl.value = tag;
      render();
      showToast(`#${tag} 태그로 필터링했습니다`);
    }
  });
}

async function init() {
  readInitialState();
  initShell({
    activeTab: 'plugins',
    showSubscribe: true,
    searchPlaceholder: '플러그인, 카테고리, #태그 검색...',
    subscribeSourceUrl: 'https://ldk-hub.github.io/ai-weekly/',
  });
  bindEvents();
  await Promise.all([loadArchives(), load('latest')]);
}

init();
