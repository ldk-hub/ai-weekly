/* ==========================================================================
   AI Weekly v4 Prototype — Tab 5: Starboard (7-Day Star Velocity Leaderboard)
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  safeRepoId,
  formatNum,
  formatStars,
  formatKstDate,
  isSuspiciousVelocity,
  renderAvatarBadge,
  githubAvatarUrl,
  initAvatarFallback,
  openModal,
} from '../core/dom.js';
import {
  VIEW_KEY,
  getUrlParams,
  setUrlParams,
  isSafeActFilter,
} from '../core/state.js';
import { renderSparkline, renderStackedBar } from '../core/charts.js';
import { initShell, registerSearchItems } from '../core/shell.js';

const PAGE_SIZE = 50;

const LEAGUE_META = [
  { id: 'heavy',  label: '메가',  range: '10k+',     desc: '생태계 표준 거대 프로젝트' },
  { id: 'middle', label: '라이징', range: '1k~10k',  desc: '급부상 중인 핵심 유망 도구' },
  { id: 'light',  label: '얼리',  range: '<1k',      desc: '신규 실험 · 초기 오픈소스' },
];

const state = {
  tab: 'heavy',
  sort: 'velocity',
  act: 'all',
  query: '',
  view: 'card',
  limit: PAGE_SIZE,
  raw: null,
  loadError: '',
  leagues: { heavy: [], middle: [], light: [] },
  allProcessed: [],
};

function readInitialState() {
  const params = getUrlParams();
  const qTab = params.get('tab');
  if (qTab === 'heavy' || qTab === 'middle' || qTab === 'light') state.tab = qTab;

  const qSort = params.get('sort');
  if (qSort === 'velocity' || qSort === 'stars') state.sort = qSort;

  const qAct = params.get('act');
  if (isSafeActFilter(qAct)) state.act = qAct;

  const qStr = params.get('q');
  if (qStr) state.query = qStr.trim();

  const qView = params.get('view');
  if (qView === 'card' || qView === 'list') {
    state.view = qView;
  } else {
    try {
      const savedView = localStorage.getItem(VIEW_KEY);
      if (savedView === 'card' || savedView === 'list') state.view = savedView;
    } catch {}
  }
}

function syncUrl() {
  setUrlParams(
    {
      tab: state.tab,
      sort: state.sort,
      act: state.act,
      q: state.query,
      view: state.view,
    },
    {
      tab: 'heavy',
      sort: 'velocity',
      act: 'all',
      q: '',
      view: 'card',
    },
  );
}

function processData(data) {
  const reposMap = data?.meta?.repos || {};
  const ledger = data?.ledger || {};
  const nowMs = Date.now();
  const processed = [];

  for (const id of Object.keys(reposMap)) {
    const repoMeta = reposMap[id];
    if (!repoMeta || repoMeta.gone) continue;
    const rawHist = ledger[id];
    if (!Array.isArray(rawHist) || rawHist.length === 0) continue;

    const history = [...rawHist]
      .filter((h) => h && h.date != null)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (!history.length) continue;

    const latest = history[history.length - 1];
    const latestDate = String(latest.date);
    const currentStars = Number(latest.stars || 0);
    const latestMs = Date.parse(latestDate);

    // Date-normalized 7-day star velocity: Math.round((delta * 7) / bestDays)
    let velocity = 0;
    const before = history.filter((h) => String(h.date) < latestDate);
    if (before.length > 0 && Number.isFinite(latestMs)) {
      let bestSample = null;
      let minDiff = Infinity;
      let bestDays = 0;
      for (const s of before) {
        const sMs = Date.parse(s.date);
        if (!Number.isFinite(sMs)) continue;
        const days = Math.round((latestMs - sMs) / 86400000);
        if (days > 0) {
          const diffFrom7 = Math.abs(days - 7);
          if (diffFrom7 < minDiff) {
            minDiff = diffFrom7;
            bestSample = s;
            bestDays = days;
          }
        }
      }
      if (bestSample && bestDays > 0) {
        const delta = currentStars - Number(bestSample.stars || 0);
        velocity = Math.round((delta * 7) / bestDays);
      }
    }

    const pushedMs = repoMeta.pushed_at ? Date.parse(repoMeta.pushed_at) : 0;
    const daysSincePush = Number.isFinite(pushedMs) && pushedMs > 0
      ? (nowMs - pushedMs) / 86400000
      : 999;

    let activity = 'active';
    if (repoMeta.dormant || daysSincePush > 90) {
      activity = 'dormant';
    } else if (daysSincePush <= 7) {
      activity = 'active';
    } else {
      activity = 'slowing';
    }

    const recentEntries = history.slice(-14);
    const sparklineData = recentEntries.map((e) => Number(e.stars || 0));
    const sparkDates = recentEntries.map((e) => String(e.date || ''));
    const suspicious = isSuspiciousVelocity({
      stars: currentStars,
      velocity_7d: velocity,
      v7d_estimated: repoMeta.v7d_estimated,
    });

    processed.push({
      id,
      meta: repoMeta,
      currentStars,
      velocity,
      activity,
      daysSincePush: Math.round(daysSincePush),
      suspicious,
      recentEntries,
      sparklineData,
      sparkDates,
    });
  }

  processed.sort((a, b) => b.velocity - a.velocity || b.currentStars - a.currentStars);

  state.allProcessed = processed;
  state.leagues = {
    heavy: processed.filter((r) => r.currentStars >= 10000),
    middle: processed.filter((r) => r.currentStars >= 1000 && r.currentStars < 10000),
    light: processed.filter((r) => r.currentStars < 1000),
  };

  // Register top repos into universal ⌘K search
  const topForSearch = [
    ...state.leagues.heavy.slice(0, 10),
    ...state.leagues.middle.slice(0, 10),
    ...state.leagues.light.slice(0, 10),
  ];
  registerSearchItems(
    topForSearch.map((r) => ({
      id: `sb:${r.id}`,
      group: '스타보드 리포',
      title: r.id,
      subtitle: `${r.meta?.desc_ko || r.meta?.description || ''} · ★ ${formatNum(r.currentStars)}`,
      badge: `${r.velocity >= 0 ? '+' : ''}${formatNum(r.velocity)}/주`,
      keywords: `${r.id} ${r.meta?.language || ''} ${(r.meta?.topics || []).join(' ')}`,
      onSelect: () => {
        if (r.currentStars >= 10000) state.tab = 'heavy';
        else if (r.currentStars >= 1000) state.tab = 'middle';
        else state.tab = 'light';
        render();
        openStarboardModal(r.id);
      },
    })),
  );
}

function medianOf(arr) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function renderHeroMeta() {
  const updatedEl = document.getElementById('sb-updated-at');
  const totalEl = document.getElementById('sb-total-count');
  const verEl = document.getElementById('sb-version');
  const leaderEl = document.getElementById('sb-hero-leader');
  const topVelEl = document.getElementById('sb-hero-top-vel');

  const d = state.raw;
  if (updatedEl) {
    updatedEl.textContent = d?.generated_at ? formatKstDate(d.generated_at, true) : (d?.updated_date || '—');
  }
  if (totalEl) totalEl.textContent = `${formatNum(state.allProcessed.length)}개`;
  if (verEl) verEl.textContent = d?.version || 'v2026';

  const curLeague = state.leagues[state.tab] || [];
  const top = curLeague[0] || state.allProcessed[0];
  if (leaderEl && top) {
    leaderEl.textContent = `${top.id} · ★ ${formatNum(top.currentStars)}`;
  }
  if (topVelEl && top) {
    topVelEl.textContent = `${top.velocity >= 0 ? '+' : ''}${formatNum(top.velocity)} / 7d`;
  }
}

function renderOverviewBanner() {
  const kpiWrap = document.getElementById('sb-league-kpis');
  const healthBarEl = document.getElementById('sb-health-bar');
  const healthTitleEl = document.getElementById('sb-health-title');
  const healthMedEl = document.getElementById('sb-health-median');
  if (!kpiWrap || !healthBarEl) return;

  kpiWrap.innerHTML = LEAGUE_META.map((lg) => {
    const items = state.leagues[lg.id] || [];
    const activeCnt = items.filter((x) => x.activity === 'active').length;
    const topVel = items.length ? Math.max(...items.map((x) => x.velocity)) : 0;
    const medVel = medianOf(items.map((x) => x.velocity));
    const isActive = state.tab === lg.id;
    return `
      <button type="button" class="sb-league-kpi${isActive ? ' is-active' : ''}" data-league-pick="${lg.id}">
        <div class="sb-league-kpi-head">
          <span><strong>${lg.label}</strong> (${lg.range})</span>
          <span class="mono tabular-nums">${formatNum(items.length)}개</span>
        </div>
        <div class="sb-league-kpi-val mono tabular-nums">+${formatNum(topVel)}<small style="font-size:11px;font-weight:500;color:var(--text-muted);">/주 최고</small></div>
        <div class="sb-league-kpi-sub">활발 ${formatNum(activeCnt)}개 · 중앙 +${formatNum(medVel)}/주</div>
      </button>
    `;
  }).join('');

  const curItems = state.leagues[state.tab] || [];
  const curLabel = LEAGUE_META.find((l) => l.id === state.tab)?.label || '리그';
  const cActive = curItems.filter((x) => x.activity === 'active').length;
  const cSlowing = curItems.filter((x) => x.activity === 'slowing').length;
  const cDormant = curItems.filter((x) => x.activity === 'dormant').length;
  const med = medianOf(curItems.map((x) => x.velocity));

  if (healthTitleEl) healthTitleEl.textContent = `${curLabel} 리그 활동성 분포 (클릭 시 상태 필터)`;
  if (healthMedEl) healthMedEl.textContent = `7일 중앙값 ${med >= 0 ? '+' : ''}${formatNum(med)}/주`;

  healthBarEl.innerHTML = renderStackedBar(
    [
      { id: 'active', label: '활발 (≤7일)', value: cActive, color: 'var(--mint)' },
      { id: 'slowing', label: '둔화 (8~90일)', value: cSlowing, color: 'var(--amber)' },
      { id: 'dormant', label: '방치 (>90일)', value: cDormant, color: 'var(--p-ink-500)' },
    ],
    {
      height: 12,
      ariaLabel: `${curLabel} 리그 활동성 비율`,
      interactive: true,
      showLegend: true,
    },
  );
}

function matchesQuery(item, q) {
  if (!q) return true;
  const needle = q.replace(/^#/, '').toLowerCase();
  if (!needle) return true;
  const hay = [
    item.id,
    item.meta?.description || '',
    item.meta?.desc_ko || '',
    item.meta?.language || '',
    (item.meta?.topics || []).join(' '),
  ].join(' ').toLowerCase();
  return hay.includes(needle);
}

function velocityBadgeHTML(item) {
  const sign = item.velocity > 0 ? '+' : '';
  const text = `${sign}${formatNum(item.velocity)}/wk`;
  if (item.velocity > 0) {
    if (item.suspicious) {
      return `<span class="sb-vel-badge is-anomaly" title="추정치·검증 필요 (단기간 급등)" aria-label="추정치·검증 필요 ${text}">${text} · 추정</span>`;
    }
    return `<span class="sb-vel-badge" title="7일 정규화 스타 증가량">${text}</span>`;
  }
  if (item.velocity < 0) {
    return `<span class="sb-vel-badge is-negative">${text}</span>`;
  }
  return `<span class="sb-vel-badge is-neutral">0/wk</span>`;
}

function activityPillHTML(activity) {
  if (activity === 'active') return `<span class="aw-badge aw-badge--mint"><span class="sb-dot sb-dot--active"></span>활발</span>`;
  if (activity === 'slowing') return `<span class="aw-badge aw-badge--amber"><span class="sb-dot sb-dot--slowing"></span>둔화</span>`;
  return `<span class="aw-badge"><span class="sb-dot sb-dot--dormant"></span>방치</span>`;
}

function renderCardHTML(item, idx) {
  const rank = idx + 1;
  const [owner, ...rest] = item.id.split('/');
  const repoName = rest.join('/') || item.id;
  const safeId = escapeHTML(item.id);
  const rankPill = rank <= 3
    ? `<span class="aw-badge ${rank === 1 ? 'aw-badge--accent' : 'aw-badge--mint'} mono">#${String(rank).padStart(2, '0')}</span>`
    : `<span class="aw-pill mono">#${rank}</span>`;

  const desc = item.meta?.desc_ko || item.meta?.description || '';
  const lang = item.meta?.language
    ? `<span class="aw-pill">${escapeHTML(item.meta.language)}</span>`
    : '';
  const sparkColor = item.velocity > 0 ? 'var(--mint)' : (item.velocity < 0 ? 'var(--rose)' : 'var(--text-muted)');

  const sparkHTML = item.sparklineData.length >= 2
    ? `<div class="sb-spark-box">
         <div class="sb-spark-meta">
           <span>최근 ${item.sparklineData.length}회 추이</span>
           <span class="mono tabular-nums">${escapeHTML(item.sparkDates[0] || '')} → ${escapeHTML(item.sparkDates[item.sparkDates.length - 1] || '')}</span>
         </div>
         ${renderSparkline(item.sparklineData, {
           width: 280,
           height: 46,
           color: sparkColor,
           fill: true,
           dates: item.sparkDates,
           ariaLabel: `${item.id} 14일 스타 추이`,
         })}
       </div>`
    : `<div class="sb-spark-box" style="font-size:11px;color:var(--text-muted);">관측 ${item.sparklineData.length}회 · 추이 그래프는 2회 이상부터 표시</div>`;

  const rid = safeRepoId(item.id);
  const repoUrl = safeUrl(rid ? `https://github.com/${rid}` : '#');

  return `
    <article class="aw-card sb-card" data-sb-open="${safeId}">
      <div class="sb-card-head">
        ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.meta?.owner_avatar))}
        <div class="sb-card-title-wrap">
          <div class="sb-owner-line">
            ${rankPill}
            <span class="mono">${escapeHTML(owner)}/</span>
            ${lang}
          </div>
          <h3 class="sb-repo-title">
            <button type="button" class="sb-repo-btn" data-sb-open="${safeId}">${escapeHTML(repoName)}</button>
          </h3>
        </div>
      </div>

      <div class="sb-stats-row">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="sb-stars-val mono tabular-nums">★ ${formatNum(item.currentStars)}</span>
          ${velocityBadgeHTML(item)}
        </div>
        ${activityPillHTML(item.activity)}
      </div>

      ${desc ? `<p class="sb-desc" title="${escapeHTML(item.meta?.description || desc)}">${escapeHTML(desc)}</p>` : ''}

      ${sparkHTML}

      <div class="aw-card-footer">
        <button type="button" class="aw-btn aw-btn--ghost" data-sb-open="${safeId}" style="padding-inline:8px;">원장 상세</button>
        <a class="aw-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      </div>
    </article>
  `;
}

function renderListTableHTML(visibleList) {
  if (!document.getElementById('sb-list-open-btn-style')) {
    const st = document.createElement('style');
    st.id = 'sb-list-open-btn-style';
    st.textContent = '.sb-list-open-btn{background:transparent;border:0;padding:0;text-align:left;font-weight:700;color:var(--text-primary);word-break:break-word;cursor:pointer;}.sb-list-open-btn:hover,.sb-list-open-btn:focus-visible{color:var(--accent);}';
    document.head.appendChild(st);
  }
  const rows = visibleList.map((item, idx) => {
    const rank = idx + 1;
    const [owner] = item.id.split('/');
    const safeId = escapeHTML(item.id);
    const rid = safeRepoId(item.id);
    const repoUrl = safeUrl(rid ? `https://github.com/${rid}` : '#');
    const sparkColor = item.velocity > 0 ? 'var(--mint)' : (item.velocity < 0 ? 'var(--rose)' : 'var(--text-muted)');
    const desc = item.meta?.desc_ko || item.meta?.description || '';
    return `
      <tr class="sb-list-row" data-sb-open="${safeId}">
        <td class="mono tabular-nums" style="color:var(--text-muted);font-weight:700;">#${rank}</td>
        <td>
          <div style="display:flex;align-items:center;gap:10px;min-width:200px;">
            ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.meta?.owner_avatar))}
            <div style="min-width:0;">
              <button type="button" class="sb-list-open-btn" data-sb-open="${safeId}">${safeId}</button>
              ${desc ? `<div style="font-size:12px;color:var(--text-muted);max-width:340px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(desc)}</div>` : ''}
            </div>
          </div>
        </td>
        <td>${item.meta?.language ? `<span class="aw-pill">${escapeHTML(item.meta.language)}</span>` : '<span style="color:var(--text-muted);">—</span>'}</td>
        <td>${activityPillHTML(item.activity)}</td>
        <td class="mono tabular-nums" style="text-align:right;font-weight:700;">★ ${formatNum(item.currentStars)}</td>
        <td style="text-align:right;">${velocityBadgeHTML(item)}</td>
        <td style="width:110px;">
          ${renderSparkline(item.sparklineData, { width: 96, height: 28, color: sparkColor, fill: true, strokeWidth: 1.6 })}
        </td>
        <td style="text-align:right;">
          <a class="aw-btn" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer" style="min-height:30px;padding:0 9px;">GitHub ↗</a>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="sb-list-wrap">
      <table class="sb-list-table">
        <thead>
          <tr>
            <th>순위</th>
            <th>리포지토리</th>
            <th>언어</th>
            <th>활동성</th>
            <th style="text-align:right;">누적 스타</th>
            <th style="text-align:right;">7일 증감</th>
            <th>14일 추이</th>
            <th style="text-align:right;">링크</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function syncControlsUI() {
  document.querySelectorAll('#sb-league-nav [data-tab]').forEach((btn) => {
    const isSel = btn.dataset.tab === state.tab;
    btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
    btn.classList.toggle('is-active', isSel);
  });

  ['heavy', 'middle', 'light'].forEach((lg) => {
    const el = document.getElementById(`${lg}-count`);
    if (el) el.textContent = formatNum((state.leagues[lg] || []).length);
  });

  const actSel = document.getElementById('starboard-activity-select');
  if (actSel && actSel.value !== state.act) actSel.value = state.act;

  const sortSel = document.getElementById('starboard-sort-select');
  if (sortSel && sortSel.value !== state.sort) sortSel.value = state.sort;

  const searchInput = document.getElementById('sb-search');
  if (searchInput && searchInput.value !== state.query) searchInput.value = state.query;

  const clearBtn = document.getElementById('sb-search-clear');
  if (clearBtn) clearBtn.hidden = !state.query;

  const viewBtn = document.getElementById('sb-view-toggle');
  if (viewBtn) {
    viewBtn.textContent = state.view === 'list' ? '카드 보기' : '리스트 보기';
    viewBtn.setAttribute('aria-pressed', state.view === 'list' ? 'true' : 'false');
  }
}

function render() {
  syncUrl();
  syncControlsUI();
  renderHeroMeta();
  renderOverviewBanner();

  const container = document.getElementById('starboard-container');
  if (!container) return;

  if (state.loadError) {
    container.innerHTML = `
      <div class="aw-error">
        <strong>스타보드 데이터를 불러오지 못했습니다</strong>
        <p style="font-size:var(--text-sm);color:var(--text-secondary);">${escapeHTML(state.loadError)}</p>
        <button type="button" class="aw-btn aw-btn--primary" id="sb-retry-btn">다시 시도</button>
      </div>
    `;
    return;
  }

  const baseList = state.leagues[state.tab] || [];
  let list = baseList
    .filter((it) => state.act === 'all' || it.activity === state.act)
    .filter((it) => matchesQuery(it, state.query));

  if (state.sort === 'stars') {
    list = [...list].sort((a, b) => b.currentStars - a.currentStars || b.velocity - a.velocity);
  } else {
    list = [...list].sort((a, b) => b.velocity - a.velocity || b.currentStars - a.currentStars);
  }

  const hasFilters = Boolean(state.query) || state.act !== 'all';
  if (!list.length) {
    container.innerHTML = `
      <div class="aw-empty">
        <strong style="color:var(--text-primary);">조건에 일치하는 리포지토리가 없습니다</strong>
        <p style="font-size:var(--text-sm);">다른 리그를 선택하거나 검색어·활동성 필터를 초기화해 보세요.</p>
        ${hasFilters ? `<button type="button" class="aw-btn aw-btn--primary" id="clear-starboard-filters-btn">필터 초기화</button>` : ''}
      </div>
    `;
    return;
  }

  const visibleList = list.slice(0, state.limit);
  const remaining = list.length - visibleList.length;

  let html = '';
  if (hasFilters) {
    html += `
      <div class="sb-results-bar">
        <span>필터 결과 <strong class="mono tabular-nums" style="color:var(--text-primary);">${formatNum(list.length)}</strong>개 리포지토리</span>
        <button type="button" class="aw-btn aw-btn--ghost" id="clear-starboard-filters-btn" style="color:var(--accent);">필터 초기화</button>
      </div>
    `;
  }

  if (state.view === 'list') {
    html += renderListTableHTML(visibleList);
  } else {
    html += `<div class="sb-grid">${visibleList.map((item, idx) => renderCardHTML(item, idx)).join('')}</div>`;
  }

  if (remaining > 0) {
    html += `
      <div style="text-align:center;margin-top:var(--space-6);">
        <button type="button" class="aw-btn" id="sb-more" style="min-width:220px;">더 보기 (남은 ${formatNum(remaining)}개)</button>
      </div>
    `;
  }

  container.innerHTML = html;
}

function openStarboardModal(id) {
  const item = state.allProcessed.find((x) => x.id === id);
  if (!item) return;

  const [owner] = item.id.split('/');
  const entriesDesc = [...item.recentEntries].reverse();
  const minVal = item.sparklineData.length ? Math.min(...item.sparklineData) : item.currentStars;
  const maxVal = item.sparklineData.length ? Math.max(...item.sparklineData) : item.currentStars;
  const sparkColor = item.velocity > 0 ? 'var(--mint)' : (item.velocity < 0 ? 'var(--rose)' : 'var(--text-muted)');

  const chartHTML = item.sparklineData.length >= 2
    ? `<div class="sb-modal-chart-card">
         <div class="sb-modal-readout">
           <span>최근 스타 추이 (${escapeHTML(item.sparkDates[0])} → ${escapeHTML(item.sparkDates[item.sparkDates.length - 1])})</span>
           <span id="sb-modal-hover-readout" class="mono tabular-nums" style="color:var(--text-primary);font-weight:600;">최신: ★ ${formatNum(item.currentStars)}</span>
         </div>
         <div id="sb-modal-spark-host">
           ${renderSparkline(item.sparklineData, {
             width: 580,
             height: 132,
             color: sparkColor,
             fill: true,
             dates: item.sparkDates,
             showPoints: true,
             showMinMax: true,
             strokeWidth: 2.6,
             ariaLabel: `${item.id} 상세 스타 추이 차트`,
           })}
         </div>
         <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:8px;" class="mono tabular-nums">
           <span>최저 Min: ★ ${formatNum(minVal)}</span>
           <span>최고 Max: ★ ${formatNum(maxVal)}</span>
         </div>
       </div>`
    : '';

  const rowsHTML = entriesDesc.slice(0, 10).map((e, idx) => {
    const prev = entriesDesc[idx + 1];
    const diff = prev ? Number(e.stars) - Number(prev.stars) : null;
    const diffStr = diff == null ? '—' : `${diff > 0 ? '+' : ''}${formatNum(diff)}`;
    const diffCol = diff > 0 ? 'var(--mint)' : (diff < 0 ? 'var(--rose)' : 'var(--text-muted)');
    return `
      <tr>
        <td class="mono tabular-nums">${escapeHTML(e.date)}</td>
        <td class="mono tabular-nums" style="text-align:right;font-weight:700;">★ ${formatNum(e.stars)}</td>
        <td class="mono tabular-nums" style="text-align:right;color:${diffCol};font-weight:600;">${diffStr}</td>
      </tr>
    `;
  }).join('');

  const topicsHTML = (item.meta?.topics || []).slice(0, 10).map((t) =>
    `<button type="button" class="aw-chip" data-sb-topic="${escapeHTML(t)}">#${escapeHTML(t)}</button>`,
  ).join('');

  const html = `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:var(--space-3);font-size:var(--text-xs);color:var(--text-muted);">
      <span class="aw-badge aw-badge--accent">STARBOARD</span>
      ${item.meta?.language ? `<span class="aw-pill">${escapeHTML(item.meta.language)}</span>` : ''}
      ${activityPillHTML(item.activity)}
      <span class="mono">최근 커밋 ${item.daysSincePush}일 전</span>
    </div>

    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:var(--space-3);">
      ${renderAvatarBadge(owner, '', githubAvatarUrl(owner, item.meta?.owner_avatar))}
      <div style="flex:1;min-width:180px;">
        <h2 id="aw-modal-title" style="font-size:var(--text-xl);font-weight:700;word-break:break-word;">${escapeHTML(item.id)}</h2>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="mono tabular-nums" style="font-size:var(--text-lg);font-weight:700;">★ ${formatNum(item.currentStars)}</span>
        ${velocityBadgeHTML(item)}
      </div>
    </div>

    <p style="font-size:var(--text-base);color:var(--text-secondary);line-height:1.6;">
      ${escapeHTML(item.meta?.desc_ko || item.meta?.description || '설명이 등록되지 않은 저장소입니다.')}
    </p>
    ${item.meta?.desc_ko && item.meta?.description ? `<p style="font-size:var(--text-xs);color:var(--text-muted);margin-top:6px;">${escapeHTML(item.meta.description)}</p>` : ''}

    ${chartHTML}

    <div style="margin-top:var(--space-4);">
      <div style="font-size:var(--text-xs);font-weight:700;color:var(--text-secondary);margin-bottom:6px;">관측 원장 기록 (최근 10회)</div>
      <table class="sb-history-table">
        <thead>
          <tr>
            <th>관측일</th>
            <th style="text-align:right;">누적 스타</th>
            <th style="text-align:right;">직전 대비</th>
          </tr>
        </thead>
        <tbody>${rowsHTML}</tbody>
      </table>
    </div>

    ${topicsHTML ? `<div class="sb-topics">${topicsHTML}</div>` : ''}

    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:var(--space-5);padding-top:var(--space-4);border-top:1px solid var(--border-subtle);">
      <a class="aw-btn aw-btn--primary" href="${escapeHTML(safeUrl(safeRepoId(item.id) ? `https://github.com/${safeRepoId(item.id)}` : '#'))}" target="_blank" rel="noopener noreferrer">GitHub 저장소 열기 ↗</a>
    </div>
  `;

  openModal(html);

  const modalBody = document.getElementById('aw-modal-body');
  const readout = document.getElementById('sb-modal-hover-readout');
  modalBody?.querySelectorAll('.aw-spark-pt').forEach((pt) => {
    const updateReadout = () => {
      if (!readout) return;
      const dt = pt.dataset.date || '';
      const val = Number(pt.dataset.val || 0);
      readout.textContent = `${dt ? `${dt} · ` : ''}★ ${formatNum(val)}`;
    };
    pt.addEventListener('mouseenter', updateReadout);
    pt.addEventListener('focus', updateReadout);
  });

  modalBody?.querySelectorAll('[data-sb-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.query = btn.dataset.sbTopic || '';
      state.limit = PAGE_SIZE;
      document.querySelector('[data-close]')?.click();
      render();
    });
  });
}

function bindEvents() {
  document.getElementById('sb-league-nav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    state.tab = btn.dataset.tab;
    state.limit = PAGE_SIZE;
    render();
  });

  document.getElementById('sb-league-kpis')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-league-pick]');
    if (!btn) return;
    state.tab = btn.dataset.leaguePick;
    state.limit = PAGE_SIZE;
    render();
  });

  document.getElementById('sb-health-bar')?.addEventListener('click', (e) => {
    const seg = e.target.closest('[data-segment-id]');
    if (!seg) return;
    const nextAct = seg.dataset.segmentId;
    if (!isSafeActFilter(nextAct)) return;
    state.act = state.act === nextAct ? 'all' : nextAct;
    state.limit = PAGE_SIZE;
    render();
  });

  document.getElementById('starboard-activity-select')?.addEventListener('change', (e) => {
    const val = e.target.value;
    state.act = isSafeActFilter(val) ? val : 'all';
    state.limit = PAGE_SIZE;
    render();
  });

  document.getElementById('starboard-sort-select')?.addEventListener('change', (e) => {
    state.sort = e.target.value === 'stars' ? 'stars' : 'velocity';
    state.limit = PAGE_SIZE;
    render();
  });

  const searchEl = document.getElementById('sb-search');
  let searchTimer = null;
  searchEl?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = searchEl.value.trim();
      state.limit = PAGE_SIZE;
      render();
    }, 120);
  });

  document.getElementById('sb-search-clear')?.addEventListener('click', () => {
    state.query = '';
    state.limit = PAGE_SIZE;
    render();
    searchEl?.focus();
  });

  document.getElementById('sb-view-toggle')?.addEventListener('click', () => {
    state.view = state.view === 'card' ? 'list' : 'card';
    try { localStorage.setItem(VIEW_KEY, state.view); } catch {}
    render();
  });

  // Legend popover toggle
  const legendBtn = document.getElementById('sb-legend-btn');
  const legendPop = document.getElementById('sb-legend-popover');
  legendBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!legendPop) return;
    const willOpen = legendPop.hidden;
    legendPop.hidden = !willOpen;
    legendBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });
  document.addEventListener('click', (e) => {
    if (legendPop && !legendPop.hidden && !e.target.closest('.sb-legend-wrap')) {
      legendPop.hidden = true;
      legendBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  // Main container delegated clicks
  document.getElementById('starboard-container')?.addEventListener('click', (e) => {
    if (e.target.closest('#sb-more')) {
      state.limit += PAGE_SIZE;
      render();
      return;
    }
    if (e.target.closest('#clear-starboard-filters-btn')) {
      state.query = '';
      state.act = 'all';
      state.limit = PAGE_SIZE;
      render();
      return;
    }
    if (e.target.closest('#sb-retry-btn')) {
      loadData();
      return;
    }
    if (e.target.closest('a')) return;
    const opener = e.target.closest('[data-sb-open]');
    if (opener) {
      openStarboardModal(opener.dataset.sbOpen);
    }
  });
}

async function loadData() {
  state.loadError = '';
  try {
    const res = await fetch('data/stars_summary.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.raw = data;
    processData(data);
    render();
  } catch (err) {
    state.loadError = err?.message || '네트워크 오류';
    render();
  }
}

initShell({
  activeTab: 'starboard',
  showSubscribe: true,
  searchPlaceholder: '리포지토리, 언어, #토픽 검색...',
  subscribeSourceUrl: 'https://ldk-hub.github.io/ai-weekly/starboard',
});
initAvatarFallback();
readInitialState();
bindEvents();
loadData();
