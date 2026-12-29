/* ==========================================================================
   AI Weekly v4 Prototype — Tab 6: Market Share & Frontier LLM Benchmarks
   ========================================================================== */

import {
  escapeHTML,
  safeUrl,
  formatNum,
  formatKstDate,
  renderAvatarBadge,
  faviconAvatarUrl,
  openModal,
} from '../core/dom.js';
import { fetchJsonCached, getUrlParams, setUrlParams } from '../core/state.js';
import {
  renderParetoScatter,
  renderRadar,
  renderDonut,
} from '../core/charts.js';
import { initShell, registerSearchItems } from '../core/shell.js';

const PROVIDER_COLORS = {
  Google: '#73a5f8',
  Anthropic: '#e07a5f',
  OpenAI: '#4ade80',
  Meta: '#58b4d1',
  DeepSeek: '#b7a6f6',
  Xiaomi: '#f0b95b',
  Moonshot: '#9b87f5',
  Alibaba: '#85ced1',
  'Z.ai': '#2dd4bf',
  Tencent: '#38bdf8',
  xAI: '#f0758a',
  MiniMax: '#fb7185',
  'Liquid AI': '#34d399',
  'Anthropic Research': '#e07a5f',
  'Thinking Machines': '#8fa5b5',
  default: '#8fa5b5',
};

const COMPARE_PALETTE = ['var(--accent)', 'var(--info)', 'var(--amber)'];

const METRIC_INFO = {
  composite_score: { id: 'composite', label: '3대 종합', fmt: (v) => (v == null ? '—' : Number(v).toFixed(1)) },
  coding_composite_score: { id: 'coding', label: '코딩 종합', fmt: (v) => (v == null ? '—' : Number(v).toFixed(1)) },
  arena_elo: { id: 'arena', label: 'LMArena Elo', fmt: (v) => (v == null ? '—' : formatNum(Math.round(Number(v)))) },
  gpqa_diamond: { id: 'gpqa', label: 'GPQA 추론', fmt: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`) },
  aa_intelligence: { id: 'aa', label: 'AA 지능', fmt: (v) => (v == null ? '—' : Number(v).toFixed(1)) },
  livebench_score: { id: 'livebench', label: 'LiveBench', fmt: (v) => (v == null ? '—' : Number(v).toFixed(1)) },
};

const SORT_TO_KEY = {
  composite: 'composite_score',
  coding: 'coding_composite_score',
  gpqa: 'gpqa_diamond',
  arena: 'arena_elo',
  aa: 'aa_intelligence',
  livebench: 'livebench_score',
  swe: 'swe_rebench',
};

const WORKLOAD_PRESETS = [
  { id: 'light', label: '라이트 5M/1M', cin: 5, cout: 1 },
  { id: 'team',  label: '팀 개발 20M/5M', cin: 20, cout: 5 },
  { id: 'agent', label: '대규모 에이전트 80M/20M', cin: 80, cout: 20 },
];

const state = {
  tab: 'bench',
  domain: 'all',
  vendor: 'all',
  metric: 'composite_score',
  sort: 'composite',
  query: '',
  selectedModel: null,
  pinned: [],
  tableOpen: false,
  shareMode: '3source', // '3source' | '2source'
  shareChannel: 'share_pct',
  selectedShare: null,
  costIn: 20,
  costOut: 5,
  data: null,
  loadError: '',
};

const f1 = (v) => (v == null ? '—' : Number(v).toFixed(1));
const f2 = (v) => (v == null ? '—' : Number(v).toFixed(2));
const fInt = (v) => (v == null ? '—' : formatNum(v));
const fCtx = (s) => {
  const n = parseInt(String(s ?? '').replace(/\D/g, ''), 10);
  if (!n) return '—';
  return n >= 1000 ? `${+(n / 1000).toFixed(1)}M` : `${n}K`;
};
const blendedPrice = (m) => (3 * Number(m.pricing_in_1m ?? 1) + Number(m.pricing_out_1m ?? 1)) / 4;
const numMetric = (m, k) => {
  const raw = k === 'swe_rebench' ? (m?.swe_rebench ?? m?.swe_bench_verified) : m?.[k];
  return raw != null && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
};
const getProviderColor = (p) => PROVIDER_COLORS[p] || PROVIDER_COLORS.default;

function shortName(name) {
  return String(name || '')
    .replace(/\s*\(\d+\)$/, '')
    .replace(/^Claude\s+/i, '')
    .replace(/^Gemini\s+4\s+/i, 'G4 ')
    .replace(/^DeepSeek\s+/i, 'DS ')
    .replace(/^GPT-/i, 'GPT ')
    .slice(0, 18);
}

function readInitialState() {
  const params = getUrlParams();
  const qTab = params.get('tab');
  if (qTab === 'bench' || qTab === 'share' || qTab === 'compare') state.tab = qTab;

  const qDomain = params.get('domain');
  if (qDomain === 'all' || qDomain === 'coding' || qDomain === 'reasoning' || qDomain === 'open') {
    state.domain = qDomain;
  }

  const qSort = params.get('sort');
  if (qSort && (SORT_TO_KEY[qSort] || qSort === 'price')) {
    state.sort = qSort;
  }

  const qStr = params.get('q');
  if (qStr) state.query = qStr.trim();
}

function syncUrl() {
  setUrlParams(
    {
      tab: state.tab,
      domain: state.domain,
      sort: state.sort,
      q: state.query,
    },
    {
      tab: 'bench',
      domain: 'all',
      sort: 'composite',
      q: '',
    },
  );
}

function getFilteredModels(models) {
  let list = [...models];
  if (state.domain === 'open') {
    list = list.filter((m) => m.badge_type === 'open-weights');
  } else if (state.domain === 'coding') {
    list = list.filter((m) => m.coding_composite_score != null);
  } else if (state.domain === 'reasoning') {
    list = list.filter((m) => m.gpqa_diamond != null);
  }

  if (state.vendor !== 'all') {
    list = state.vendor === 'Other'
      ? list.filter((m) => !['Anthropic', 'Google', 'OpenAI', 'DeepSeek'].includes(m.provider))
      : list.filter((m) => m.provider === state.vendor);
  }

  if (state.query) {
    const q = state.query.toLowerCase();
    list = list.filter((m) =>
      `${m.model} ${m.provider} ${m.badge_type || ''}`.toLowerCase().includes(q),
    );
  }
  return list;
}

function getSecondShareVal(bd) {
  return Number(bd?.npm_sdk ?? bd?.trakkr_referral ?? bd?.statcounter_referral ?? 0);
}

function getTwoSourceAvg(s) {
  const bd = s?.sources_breakdown || {};
  return (Number(bd.openrouter_api ?? 0) + getSecondShareVal(bd)) / 2;
}

function getShareChannelValue(s, ch) {
  if (ch === '2source_avg') return getTwoSourceAvg(s);
  if (ch === 'share_pct') {
    return state.shareMode === '2source' ? getTwoSourceAvg(s) : Number(s.share_pct ?? 0);
  }
  const bd = s?.sources_breakdown || {};
  if (ch === 'npm_sdk' || ch === 'trakkr_referral') return getSecondShareVal(bd);
  return Number(bd[ch] ?? 0);
}

function computeShareSkew(sources) {
  const sw = sources.find((s) => s.id === 'similarweb');
  const sdk = sources.find((s) => s.id === 'npm_sdk' || s.id === 'traffic');
  const or = sources.find((s) => s.id === 'openrouter_rankings');
  const swMs = sw?.as_of ? Date.parse(sw.as_of) : NaN;
  const recentMs = Math.max(
    sdk?.as_of ? Date.parse(sdk.as_of) : 0,
    or?.as_of ? Date.parse(or.as_of) : 0,
  );
  if (!Number.isFinite(swMs) || !recentMs) return { skewDays: 0, swDate: '', recentDate: '' };
  const skewDays = Math.round(Math.abs(recentMs - swMs) / 86400000);
  return {
    skewDays,
    swDate: sw?.as_of || '',
    recentDate: or?.as_of || sdk?.as_of || '',
  };
}

function normalizeRadarValues(m) {
  const clamp = (val, min, max) => {
    const n = val != null && val !== '' && Number.isFinite(Number(val)) ? Number(val) : min;
    return Math.max(8, Math.min(100, ((n - min) / (max - min || 1)) * 100));
  };
  return [
    clamp(m.composite_score, 58, 98),
    clamp(m.coding_composite_score, 44, 98),
    clamp(m.arena_elo, 1400, 1560),
    clamp(m.livebench_score, 58, 92),
    clamp(m.gpqa_diamond, 80, 94),
  ];
}

const RADAR_AXES = [
  { key: 'composite', label: '종합' },
  { key: 'coding', label: '코딩' },
  { key: 'arena', label: 'Arena' },
  { key: 'livebench', label: 'LiveBench' },
  { key: 'gpqa', label: '추론' },
];

function ensureDefaults(models, shares) {
  if (!state.selectedModel || !models.some((m) => m.model === state.selectedModel)) {
    state.selectedModel = models[0]?.model || null;
  }
  if (state.query) {
    const q = state.query.toLowerCase();
    const hit = models.find((m) => m.model.toLowerCase().includes(q));
    if (hit) state.selectedModel = hit.model;
  }
  if (state.pinned.length < 2) {
    const defaults = [models[0]?.model, models[1]?.model, models[2]?.model].filter(Boolean);
    state.pinned = [...new Set(defaults)];
  }
  if (!state.selectedShare || !shares.some((s) => s.name === state.selectedShare)) {
    state.selectedShare = shares[0]?.name || null;
  }
}

function buildCompareBarsHTML(picked) {
  const cIn = state.costIn;
  const cOut = state.costOut;
  const maxCost = Math.max(
    ...picked.map((m) => cIn * Number(m.pricing_in_1m || 0) + cOut * Number(m.pricing_out_1m || 0)),
    10,
  );
  const metrics = [
    { lbl: '3대 종합 점수 (/100)', val: (m) => Number(m.composite_score || 0), max: 100, fmt: (v) => v.toFixed(1) },
    { lbl: '코딩 종합 점수 (/100)', val: (m) => Number(m.coding_composite_score || 0), max: 100, fmt: (v) => v.toFixed(1) },
    { lbl: 'LMArena Elo', val: (m) => Number(m.arena_elo || 0), max: 1560, fmt: (v) => formatNum(Math.round(v)) },
    { lbl: '월간 예상 API 비용 ($)', val: (m) => cIn * Number(m.pricing_in_1m || 0) + cOut * Number(m.pricing_out_1m || 0), max: maxCost, fmt: (v) => `$${v.toFixed(1)}` },
  ];

  return metrics.map((r) => `
    <div class="bm-cmp-metric">
      <strong>${r.lbl}</strong>
      ${picked.map((m, i) => {
        const v = r.val(m);
        const w = Math.max(6, Math.min(100, (v / r.max) * 100));
        return `
          <div class="bm-cmp-track">
            <span class="bm-cmp-mname">${escapeHTML(shortName(m.model))}</span>
            <div class="bm-bar-bg"><div class="bm-bar-fg" style="width:${w.toFixed(1)}%;background:${COMPARE_PALETTE[i % 3]}"></div></div>
            <strong class="mono tabular-nums" style="text-align:right;">${r.fmt(v)}</strong>
          </div>
        `;
      }).join('')}
    </div>
  `).join('');
}

function openSourcesModal() {
  const sources = state.data?.sources || [];
  const rows = sources.map((s) => `
    <a class="bm-src-row" href="${escapeHTML(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">
      <span><strong>${escapeHTML(s.label)}</strong> · ${escapeHTML(s.name)}</span>
      <span class="mono tabular-nums" style="color:var(--text-muted);">${escapeHTML(s.as_of)} ↗</span>
    </a>
  `).join('');

  openModal(`
    <div>
      <span class="aw-badge aw-badge--mint">✓ 최신성 게이트 검증 완료</span>
      <h2 id="aw-modal-title" style="font-size:var(--text-xl);font-weight:700;margin:10px 0 8px;">검증된 공식 출처 (${sources.length}곳)</h2>
      <p style="font-size:var(--text-sm);color:var(--text-muted);margin-bottom:12px;">
        점유율은 월간 45일(주간 21일), 벤치마크는 30일 이내 공식 데이터만 통과하며 동결된 구버전 리더보드는 자동 배제합니다.
      </p>
      <div class="bm-src-list">${rows}</div>
      <div style="display:flex;justify-content:flex-end;margin-top:var(--space-4);">
        <button type="button" class="aw-btn" id="bm-open-scope-from-src">측정 범위·한계 자세히 보기</button>
      </div>
    </div>
  `);
}

function openScopeModal() {
  openModal(`
    <div>
      <span class="aw-badge aw-badge--accent">측정 범위 · 수집 한계</span>
      <h2 id="aw-modal-title" style="font-size:var(--text-xl);font-weight:700;margin:10px 0 8px;">AI 점유율 및 성능 지표 수집 기준과 한계</h2>
      <p style="font-size:var(--text-sm);color:var(--text-secondary);line-height:1.6;">
        단일 지표의 편향을 줄이기 위해 B2C 웹 방문, 개발자 SDK(npm @ai-sdk), 개발자 API 토큰 소비량과 4대 블라인드·실전 성능 평가를 다중 출처 앙상블로 제공합니다.
      </p>
      <table class="bm-scope-table">
        <thead>
          <tr><th>구분 · 출처</th><th>핵심 강점 (포착 영역)</th><th>수집 한계 (제외 영역)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Similarweb</strong> (웹 방문)</td><td>글로벌 B2C 데스크톱·모바일 웹 트래픽</td><td>네이티브 앱 및 엔터프라이즈 전용 API 미포함</td></tr>
          <tr><td><strong>npm AI SDK (@ai-sdk)</strong> (개발자 SDK)</td><td>Vercel AI SDK 13개 provider 최근 30일 실다운로드</td><td>Python·클라우드 직계약 SDK 제외 (최신성 게이트 21일)</td></tr>
          <tr><td><strong>OpenRouter</strong> (API)</td><td>개발자·스타트업 실제 API 토큰 소비량</td><td>클라우드 직접 계약(Bedrock/Vertex/Azure) 제외</td></tr>
          <tr><td><strong>LMArena · AA · LiveBench · SWE-rebench</strong></td><td>블라인드 선호도, TerminalBench 4.1/HLE, 무오염 동적·실전 코딩</td><td>프롬프트 스타일 편향; 구형/동결 지표 배제</td></tr>
        </tbody>
      </table>
      <p style="font-size:var(--text-xs);color:var(--text-muted);line-height:1.6;">
        * Similarweb 월간 집계 시점과 주간/실시간 지표(npm AI SDK/OpenRouter) 간 시차가 7일 이상 발생할 경우, 시장 점유율 탭에서 동시점 2출처 평균 전환을 제공합니다.
      </p>
    </div>
  `);
}

function openModelModal(modelName) {
  const models = state.data?.model_benchmarks || [];
  const m = models.find((x) => x.model === modelName);
  if (!m) return;
  const rawOrId = String(m.openrouter_id || '').trim().replace(/^\/+/, '');
  const orUrl = safeUrl(
    rawOrId ? `https://openrouter.ai/${rawOrId}` : 'https://openrouter.ai/rankings',
    'https://openrouter.ai/rankings',
  );

  openModal(`
    <div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <span class="aw-badge aw-badge--accent">3대 리더보드 교차 검증</span>
        <span class="aw-pill">${escapeHTML(m.provider)}</span>
        ${m.badge_type === 'open-weights' ? '<span class="aw-badge aw-badge--mint">오픈웨이트</span>' : ''}
      </div>
      <h2 id="aw-modal-title" style="font-size:var(--text-xl);font-weight:700;">${escapeHTML(m.model)}</h2>
      <p class="mono" style="font-size:var(--text-xs);color:var(--text-muted);margin-top:4px;">${escapeHTML(m.openrouter_id || m.model)} · 컨텍스트 ${fCtx(m.context_window)}</p>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:var(--space-4) 0;">
        <span class="aw-badge aw-badge--accent mono">3대 종합 ${f1(m.composite_score)} / 100</span>
        <span class="aw-badge aw-badge--mint mono">코딩 종합 ${f1(m.coding_composite_score)} / 100</span>
      </div>

      <table class="bm-scope-table">
        <thead><tr><th>측정 출처 · 지표</th><th style="text-align:right;">점수</th><th style="text-align:right;">비고</th></tr></thead>
        <tbody class="mono tabular-nums">
          <tr><td><strong>LMArena</strong> Overall Elo</td><td style="text-align:right;font-weight:700;">${fInt(m.arena_elo)} pts</td><td style="text-align:right;color:var(--text-muted);">블라인드 선호도</td></tr>
          <tr><td><strong>LMArena</strong> Coding Elo</td><td style="text-align:right;font-weight:700;">${fInt(m.arena_coding_elo)} pts</td><td style="text-align:right;color:var(--text-muted);">코딩 블라인드</td></tr>
          <tr><td><strong>Artificial Analysis</strong> 지능</td><td style="text-align:right;font-weight:700;">${f1(m.aa_intelligence)} / 100</td><td style="text-align:right;color:var(--text-muted);">독립 종합 지수</td></tr>
          <tr><td><strong>Artificial Analysis</strong> 코딩 (TerminalBench 4.1)</td><td style="text-align:right;font-weight:700;">${f1(m.terminalbench_score ?? m.aa_coding)} / 100</td><td style="text-align:right;color:var(--text-muted);">에이전트 코딩 실측</td></tr>
          ${m.frontiercode_score != null || m.hle_diamond != null ? `<tr><td><strong>AA FrontierCode 2.0</strong> / <strong>HLE-Diamond</strong></td><td style="text-align:right;font-weight:700;">${m.frontiercode_score != null ? `${f1(m.frontiercode_score)}%` : '—'} / ${m.hle_diamond != null ? `${f1(m.hle_diamond)}%` : '—'}</td><td style="text-align:right;color:var(--text-muted);">고난도 코딩·추론</td></tr>` : ''}
          <tr><td><strong>LiveBench</strong> Global / Coding</td><td style="text-align:right;font-weight:700;">${f1(m.livebench_score)} / ${f1(m.livebench_coding)}</td><td style="text-align:right;color:var(--text-muted);">무오염 동적 평가</td></tr>
          <tr><td><strong>GPQA Diamond</strong> / <strong>MMLU-Pro</strong></td><td style="text-align:right;font-weight:700;">${m.gpqa_diamond != null ? `${f1(m.gpqa_diamond)}%` : '—'} / ${m.mmlu_pro != null ? `${f1(m.mmlu_pro)}%` : '—'}</td><td style="text-align:right;color:var(--text-muted);">과학 추론 · 지식</td></tr>
          <tr><td><strong>SWE-rebench</strong></td><td style="text-align:right;font-weight:700;">${(m.swe_rebench ?? m.swe_bench_verified) != null ? `${f1(m.swe_rebench ?? m.swe_bench_verified)}%` : '—'}</td><td style="text-align:right;color:var(--text-muted);">실전 이슈 해결</td></tr>
          <tr><td><strong>OpenRouter API 단가</strong> (1M)</td><td style="text-align:right;font-weight:700;">$${f2(m.pricing_in_1m)} in / $${f2(m.pricing_out_1m)} out</td><td style="text-align:right;color:var(--text-muted);">${fCtx(m.context_window)}</td></tr>
        </tbody>
      </table>

      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:var(--space-4);">
        <a class="aw-btn" href="https://arena.ai/leaderboard/chat/text" target="_blank" rel="noopener noreferrer">LMArena ↗</a>
        <a class="aw-btn" href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer">Artificial Analysis ↗</a>
        <a class="aw-btn aw-btn--primary" href="${escapeHTML(orUrl)}" target="_blank" rel="noopener noreferrer">OpenRouter에서 모델 보기 ↗</a>
      </div>
    </div>
  `);
}

function render() {
  syncUrl();
  const container = document.getElementById('benchmarks-container');
  if (!container) return;

  if (state.loadError) {
    container.innerHTML = `
      <div class="aw-error">
        <strong>벤치마크 데이터를 불러오지 못했습니다</strong>
        <p style="font-size:var(--text-sm);color:var(--text-secondary);">${escapeHTML(state.loadError)}</p>
        <button type="button" class="aw-btn aw-btn--primary" id="bm-retry-btn">다시 시도</button>
      </div>
    `;
    return;
  }

  const data = state.data;
  if (!data) return;

  const shares = data.market_shares || [];
  const models = data.model_benchmarks || [];
  const sources = data.sources || [];
  ensureDefaults(models, shares);

  const updEl = document.getElementById('bm-updated-at');
  if (updEl) updEl.textContent = data.updated_at ? formatKstDate(data.updated_at, true) : '—';
  const cntEl = document.getElementById('bm-model-count');
  if (cntEl) cntEl.textContent = `${models.length}종`;
  const srcBtn = document.getElementById('bm-sources-btn');
  if (srcBtn) srcBtn.textContent = `출처 ${sources.length}곳 ▾`;
  const srcCnt = document.getElementById('bm-source-count');
  if (srcCnt) srcCnt.textContent = `${sources.length}곳`;

  const pickTop = (arr, fn, asc = false) =>
    [...arr].filter((x) => fn(x) != null).sort((a, b) => (asc ? fn(a) - fn(b) : fn(b) - fn(a)))[0];
  const compTop = pickTop(models, (x) => x.composite_score);
  const codeTop = pickTop(models, (x) => x.coding_composite_score);
  const compVals = models.map((m) => m.composite_score).filter((v) => v != null).sort((a, b) => a - b);
  const medComp = compVals[Math.floor(compVals.length / 2)] ?? 0;
  const cheapTop = pickTop(models.filter((m) => (m.composite_score ?? 0) >= medComp), blendedPrice, true);
  const shareTop = pickTop(shares, (x) => x.share_pct);

  const kpiStripHTML = `
    <section class="bm-kpi-strip" aria-label="핵심 요약 지표">
      <div class="bm-kpi-card">
        <span class="bm-kpi-lbl">3대 종합 1위</span>
        <span class="bm-kpi-name">${escapeHTML(compTop?.model || '—')}</span>
        <span class="bm-kpi-val tabular-nums">${compTop ? `${f1(compTop.composite_score)}점` : '—'}</span>
      </div>
      <div class="bm-kpi-card">
        <span class="bm-kpi-lbl">코딩 종합 1위</span>
        <span class="bm-kpi-name">${escapeHTML(codeTop?.model || '—')}</span>
        <span class="bm-kpi-val is-mint tabular-nums">${codeTop ? `${f1(codeTop.coding_composite_score)}점` : '—'}</span>
      </div>
      <div class="bm-kpi-card">
        <span class="bm-kpi-lbl">가성비 1위 (상위 50%)</span>
        <span class="bm-kpi-name">${escapeHTML(cheapTop?.model || '—')}</span>
        <span class="bm-kpi-val is-mint tabular-nums">${cheapTop ? `$${f2(cheapTop.pricing_in_1m)}/$${f2(cheapTop.pricing_out_1m)}` : '—'}</span>
      </div>
      <div class="bm-kpi-card">
        <span class="bm-kpi-lbl">3곳 평균 점유율 1위</span>
        <span class="bm-kpi-name">${escapeHTML(shareTop?.name || '—')}</span>
        <span class="bm-kpi-val tabular-nums">${shareTop ? `${Number(shareTop.share_pct).toFixed(1)}%` : '—'}</span>
      </div>
    </section>
  `;

  const vendorOpts = [
    { id: 'all', lbl: '전체', col: null },
    { id: 'Anthropic', lbl: 'Anthropic', col: '#e07a5f' },
    { id: 'Google', lbl: 'Google', col: '#73a5f8' },
    { id: 'OpenAI', lbl: 'OpenAI', col: '#4ade80' },
    { id: 'DeepSeek', lbl: 'DeepSeek', col: '#b7a6f6' },
    { id: 'Other', lbl: '기타', col: '#f0b95b' },
  ];

  const pinnedModels = state.pinned.map((nm) => models.find((m) => m.model === nm)).filter(Boolean);
  while (pinnedModels.length < 2 && models[pinnedModels.length]) {
    pinnedModels.push(models[pinnedModels.length]);
  }

  const commandBarHTML = `
    <section class="bm-cmd-bar">
      <div class="bm-ctrl-row">
        <div class="aw-segmented" role="tablist" aria-label="벤치마크 보기 선택">
          <button type="button" class="aw-seg-btn" id="tab-bench" data-tab="bench" role="tab" aria-selected="${state.tab === 'bench'}">모델 성능 콕핏</button>
          <button type="button" class="aw-seg-btn" id="tab-share" data-tab="share" role="tab" aria-selected="${state.tab === 'share'}">시장 점유율</button>
          <button type="button" class="aw-seg-btn" id="tab-compare" data-tab="compare" role="tab" aria-selected="${state.tab === 'compare'}">1:1 모델 비교 (${pinnedModels.length})</button>
        </div>

        <div class="aw-search-box" ${state.tab !== 'bench' ? 'hidden' : ''}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--text-muted)" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>
          <input type="search" id="bench-search" value="${escapeHTML(state.query)}" placeholder="모델명, 제공사 검색… (/)" aria-label="모델 검색" autocomplete="off" />
          ${state.query ? `<button type="button" class="aw-btn aw-btn--ghost" id="bench-search-clear" aria-label="검색어 지우기" style="min-height:26px;padding:0 6px;">✕</button>` : ''}
        </div>
      </div>

      <div class="bm-ctrl-row" ${state.tab !== 'bench' ? 'hidden' : ''}>
        <div class="bm-filter-row" role="group" aria-label="분야 필터">
          <button type="button" class="aw-chip" data-domain-filter="all" aria-pressed="${state.domain === 'all'}">전체 ${models.length}</button>
          <button type="button" class="aw-chip" data-domain-filter="coding" aria-pressed="${state.domain === 'coding'}">코딩</button>
          <button type="button" class="aw-chip" data-domain-filter="reasoning" aria-pressed="${state.domain === 'reasoning'}">추론·과학</button>
          <button type="button" class="aw-chip" data-domain-filter="open" aria-pressed="${state.domain === 'open'}">오픈웨이트</button>
        </div>
        <div class="aw-chips" role="group" aria-label="제공사 필터">
          ${vendorOpts.map((v) => `
            <button type="button" class="aw-chip" data-bm-vendor="${v.id}" aria-pressed="${state.vendor === v.id}">
              ${v.col ? `<span class="bm-vendor-dot" style="background:${v.col}"></span>` : ''}
              <span>${v.lbl}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </section>
  `;

  // Only the selected panel owns DOM nodes and chart event handlers.
  const panel = state.tab === 'share' ? renderSharePanel(shares, sources)
    : state.tab === 'compare' ? renderComparePanel(models, pinnedModels)
    : renderBenchPanel(models);
  const focus = container.contains(document.activeElement) ? document.activeElement : null;
  const attr = focus?.getAttributeNames().find(k => k.startsWith('data-'));
  const selector = focus?.id ? '#' + CSS.escape(focus.id)
    : attr ? '[' + attr + '="' + CSS.escape(focus.getAttribute(attr)) + '"]' : null;
  container.innerHTML = kpiStripHTML + commandBarHTML + panel;
  if (state.tab === 'bench') bindScatterHover();
  if (selector) container.querySelector(selector)?.focus({ preventScroll: true });
}

function renderBenchPanel(models) {
  const filtered = getFilteredModels(models);
  const metricKey = METRIC_INFO[state.metric] ? state.metric : 'composite_score';
  const selectedModelObj = filtered.find((m) => m.model === state.selectedModel) || filtered[0] || models[0];
  if (selectedModelObj) state.selectedModel = selectedModelObj.model;

  const ranked = [...filtered].sort((a, b) => (numMetric(b, metricKey) ?? -Infinity) - (numMetric(a, metricKey) ?? -Infinity));
  const rankVals = ranked.map((m) => numMetric(m, metricKey)).filter((v) => v != null);
  const rMin = rankVals.length ? Math.min(...rankVals) : 0;
  const rMax = rankVals.length ? Math.max(...rankVals) : 100;

  const top3Names = new Set(ranked.slice(0, 3).map((m) => m.model));
  const scatterPoints = filtered
    .filter((m) => numMetric(m, metricKey) != null)
    .map((m) => ({
      id: m.model,
      label: shortName(m.model),
      x: blendedPrice(m),
      y: numMetric(m, metricKey),
      color: getProviderColor(m.provider),
      highlight: top3Names.has(m.model),
      showLabel: top3Names.has(m.model) || m.model === state.selectedModel,
    }));

  const emptyBenchHTML = `
    <div class="aw-empty">
      <strong style="color:var(--text-primary);">조건에 일치하는 모델이 없습니다</strong>
      <p style="font-size:var(--text-xs);">검색어나 분야·제공사 필터를 초기화해 보세요.</p>
      <button type="button" class="aw-btn aw-btn--primary" data-bm-reset-filters>필터 초기화</button>
    </div>
  `;

  const rankRowsHTML = ranked.length
    ? ranked.map((m, idx) => {
        const val = numMetric(m, metricKey);
        const pct = val == null ? 0 : (rMax === rMin ? 100 : 18 + 82 * ((val - rMin) / (rMax - rMin)));
        const isSel = m.model === state.selectedModel;
        const isPin = state.pinned.includes(m.model);
        const col = getProviderColor(m.provider);
        return `
          <div class="bm-rrow${isSel ? ' is-active' : ''}" data-bm-select="${escapeHTML(m.model)}" role="button" tabindex="0">
            <span class="bm-rrow-idx">${idx + 1}</span>
            <span class="bm-rrow-name"><span class="bm-vendor-dot" style="background:${col}"></span><span class="bm-rrow-txt">${escapeHTML(m.model)}</span></span>
            <div class="bm-bar-bg"><div class="bm-bar-fg" style="width:${pct.toFixed(1)}%;background:${col}"></div></div>
            <span class="bm-rrow-val tabular-nums">${METRIC_INFO[metricKey].fmt(m[metricKey])}</span>
            <span class="bm-rrow-price tabular-nums">$${blendedPrice(m).toFixed(2)}</span>
            <button type="button" class="bm-pin-btn${isPin ? ' is-pinned' : ''}" data-bm-pin="${escapeHTML(m.model)}" title="1:1 비교에 추가/제거" aria-label="${escapeHTML(m.model)} 비교 고정">${isPin ? '✓' : '+'}</button>
          </div>
        `;
      }).join('')
    : emptyBenchHTML;

  const normalized = models.map(normalizeRadarValues);
  const avgValues = RADAR_AXES.map((_, i) => {
    const vals = normalized.map((values) => values[i]);
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  });

  const inspectorHTML = selectedModelObj ? `
    <div class="bm-inspector-grid">
      <div>
        ${renderRadar(
          [
            { label: '평균', color: 'var(--text-muted)', values: avgValues },
            { label: selectedModelObj.model, color: getProviderColor(selectedModelObj.provider), values: normalizeRadarValues(selectedModelObj) },
          ],
          RADAR_AXES,
          { size: 180, ariaLabel: `${selectedModelObj.model} 5축 레이더` },
        )}
      </div>
      <div>
        <div class="bm-insp-head">
          <div style="min-width:0;">
            <div class="bm-insp-model">
              <span>${escapeHTML(selectedModelObj.model)}</span>
              ${selectedModelObj.badge_type === 'open-weights' ? '<span class="aw-badge aw-badge--mint">오픈</span>' : ''}
            </div>
            <div class="bm-sub">${escapeHTML(selectedModelObj.provider)} · ${fCtx(selectedModelObj.context_window)} 컨텍스트</div>
          </div>
          <button type="button" class="aw-btn" data-bm-modal="${escapeHTML(selectedModelObj.model)}">8지표 상세 ↗</button>
        </div>
        <div class="bm-insp-metrics">
          <div class="bm-im-box"><small>3대 종합 / 코딩</small><strong>${f1(selectedModelObj.composite_score)} / ${f1(selectedModelObj.coding_composite_score)}</strong></div>
          <div class="bm-im-box"><small>LMArena / 코딩 Elo</small><strong>${fInt(selectedModelObj.arena_elo)} / ${fInt(selectedModelObj.arena_coding_elo)}</strong></div>
          <div class="bm-im-box"><small>AA 지능 / LiveBench</small><strong>${f1(selectedModelObj.aa_intelligence)} / ${f1(selectedModelObj.livebench_score)}</strong></div>
          <div class="bm-im-box"><small>입력 / 출력 ($/1M)</small><strong>$${f2(selectedModelObj.pricing_in_1m)} / $${f2(selectedModelObj.pricing_out_1m)}</strong></div>
        </div>
      </div>
    </div>
  ` : '';

  const sortKey = SORT_TO_KEY[state.sort] || 'composite_score';
  const tableModels = !state.tableOpen ? [] : [...filtered].sort((a, b) =>
    state.sort === 'price'
      ? blendedPrice(a) - blendedPrice(b)
      : (numMetric(b, sortKey) ?? -Infinity) - (numMetric(a, sortKey) ?? -Infinity),
  );
  const maxima = new Map();
  const isBestMetric = (m, k) => {
    const v = numMetric(m, k);
    if (v == null) return false;
    if (!maxima.has(k)) {
      maxima.set(k, filtered.reduce((best, row) => Math.max(best, numMetric(row, k) ?? -Infinity), -Infinity));
    }
    return v === maxima.get(k);
  };
  const minP = filtered.length ? Math.min(...filtered.map(blendedPrice)) : Infinity;

  const tableRowsHTML = tableModels.length
    ? tableModels.map((m, i) => `
        <tr class="${m.model === state.selectedModel ? 'is-active' : ''}" data-bm-select="${escapeHTML(m.model)}">
          <td class="num">${i + 1}</td>
          <td>
            <span class="bm-vendor-dot" style="margin-right:7px;background:${getProviderColor(m.provider)}"></span>
            <strong>${escapeHTML(m.model)}</strong>
            ${m.badge_type === 'open-weights' ? '<span class="aw-badge aw-badge--mint" style="margin-left:5px;">오픈</span>' : ''}
            <span style="color:var(--text-muted);margin-left:6px;">${escapeHTML(m.provider)}</span>
          </td>
          <td class="num ${isBestMetric(m, 'composite_score') ? 'is-best' : ''}">${f1(m.composite_score)}</td>
          <td class="num ${isBestMetric(m, 'coding_composite_score') ? 'is-best' : ''}">${f1(m.coding_composite_score)}</td>
          <td class="num ${isBestMetric(m, 'arena_elo') ? 'is-best' : ''}">${fInt(m.arena_elo)}</td>
          <td class="num ${isBestMetric(m, 'aa_intelligence') ? 'is-best' : ''}">${f1(m.aa_intelligence)}</td>
          <td class="num ${isBestMetric(m, 'livebench_score') ? 'is-best' : ''}">${f1(m.livebench_score)}</td>
          <td class="num ${isBestMetric(m, 'gpqa_diamond') ? 'is-best' : ''}">${m.gpqa_diamond != null ? `${f1(m.gpqa_diamond)}%` : '—'}</td>
          <td class="num ${isBestMetric(m, 'swe_rebench') ? 'is-best' : ''}">${(m.swe_rebench ?? m.swe_bench_verified) != null ? `${f1(m.swe_rebench ?? m.swe_bench_verified)}%` : '—'}</td>
          <td class="num ${blendedPrice(m) === minP ? 'is-best' : ''}">$${f2(m.pricing_in_1m)} / $${f2(m.pricing_out_1m)}</td>
          <td class="num">${fCtx(m.context_window)}</td>
          <td class="num"><button type="button" class="aw-btn bm-detail-btn" data-bm-modal="${escapeHTML(m.model)}">상세</button></td>
        </tr>
      `).join('')
    : `<tr><td colspan="12">${emptyBenchHTML}</td></tr>`;

  return `
    <section id="bm-bench" role="tabpanel" aria-labelledby="tab-bench">
      <div class="bm-cockpit">
        <article class="bm-panel">
          <div class="bm-panel-head">
            <div>
              <h2 class="bm-title">성능 vs 비용 파레토 매트릭스</h2>
            </div>
            <div class="aw-segmented" role="group" aria-label="Y축 지표 선택">
              <button type="button" class="aw-seg-btn" data-bm-metric="composite_score" aria-pressed="${metricKey === 'composite_score'}">3대 종합</button>
              <button type="button" class="aw-seg-btn" data-bm-metric="coding_composite_score" aria-pressed="${metricKey === 'coding_composite_score'}">코딩 종합</button>
              <button type="button" class="aw-seg-btn" data-bm-metric="arena_elo" aria-pressed="${metricKey === 'arena_elo'}">LMArena</button>
              <button type="button" class="aw-seg-btn" data-bm-metric="gpqa_diamond" aria-pressed="${metricKey === 'gpqa_diamond'}">GPQA</button>
            </div>
          </div>

          <div class="bm-scatter-wrap" id="bm-scatter-wrap">
            ${scatterPoints.length
              ? `${renderParetoScatter(scatterPoints, {
                  width: 640,
                  height: 340,
                  xLabel: '혼합 단가 ($/1M 토큰 · 입력3:출력1 로그)',
                  yLabel: METRIC_INFO[metricKey].label,
                  selectedId: state.selectedModel,
                  showPareto: true,
                  ariaLabel: '비용 대비 성능 파레토 산점도',
                })}<div class="bm-scatter-tooltip" id="bm-scatter-tooltip" hidden></div>`
              : emptyBenchHTML}
          </div>

          <div class="bm-scatter-foot">
            <span class="bm-pareto-legend"><i class="bm-pareto-swatch"></i>파레토 효율선 (동일 가격대 최고 성능 연결)</span>
            <span>X축: 혼합 단가 ($/1M · 로그 스케일)</span>
          </div>
        </article>

        <div class="bm-right-stack">
          <article class="bm-panel">
            <div class="bm-panel-head">
              <div>
                <h2 class="bm-title">실시간 순위 · ${METRIC_INFO[metricKey].label}</h2>
              </div>
              <span class="aw-pill mono tabular-nums">${ranked.length}종</span>
            </div>
            <div class="bm-rank-list">${rankRowsHTML}</div>
          </article>

          <article class="bm-panel">
            ${inspectorHTML}
          </article>
        </div>
      </div>

      <article class="bm-panel">
        <div class="bm-panel-head">
          <div>
            <h2 class="bm-title">전체 세부 스펙 비교표 (${filtered.length}종 · 열 헤더 클릭 정렬)</h2>
            <p class="bm-sub">LMArena · Artificial Analysis · LiveBench 2.0 · SWE-rebench · OpenRouter 실시간 단가</p>
          </div>
          <button type="button" class="aw-btn" data-bm-toggle-table aria-expanded="${state.tableOpen}">${state.tableOpen ? '상세 표 접기 ▴' : '상세 표 펼치기 ▾'}</button>
        </div>
        ${state.tableOpen ? `<div class="bm-tbl-wrap">
          <table class="bm-tbl" id="bm-bench-table">
            <thead>
              <tr>
                <th class="num">#</th>
                <th>모델</th>
                <th class="num ${state.sort === 'composite' ? 'is-sorted' : ''}" data-sort="composite">3대 종합</th>
                <th class="num ${state.sort === 'coding' ? 'is-sorted' : ''}" data-sort="coding">코딩 종합</th>
                <th class="num ${state.sort === 'arena' ? 'is-sorted' : ''}" data-sort="arena">LMArena</th>
                <th class="num ${state.sort === 'aa' ? 'is-sorted' : ''}" data-sort="aa">AA 지능</th>
                <th class="num ${state.sort === 'livebench' ? 'is-sorted' : ''}" data-sort="livebench">LiveBench</th>
                <th class="num ${state.sort === 'gpqa' ? 'is-sorted' : ''}" data-sort="gpqa">GPQA</th>
                <th class="num ${state.sort === 'swe' ? 'is-sorted' : ''}" data-sort="swe">SWE-rebench</th>
                <th class="num ${state.sort === 'price' ? 'is-sorted' : ''}" data-sort="price">입력 / 출력 ($/1M)</th>
                <th class="num">컨텍스트</th>
                <th class="num">지표</th>
              </tr>
            </thead>
            <tbody>${tableRowsHTML}</tbody>
          </table>
        </div>` : ''}
      </article>
    </section>
  `;
}

function renderSharePanel(shares, sources) {
  const skew = computeShareSkew(sources);
  const ch = state.shareChannel;
  const effectiveCh = ch === 'share_pct' && state.shareMode === '2source' ? '2source_avg' : ch;
  const sortedShares = [...shares].sort((a, b) => getShareChannelValue(b, effectiveCh) - getShareChannelValue(a, effectiveCh));
  const selectedShareObj = sortedShares.find((s) => s.name === state.selectedShare) || sortedShares[0];
  const donutSlices = sortedShares.map((s) => ({
    id: s.name,
    label: s.name,
    value: getShareChannelValue(s, effectiveCh),
    color: s.color || '#73a5f8',
  }));

  const chNames = {
    share_pct: state.shareMode === '2source' ? '동시점 2출처 평균 (API+SDK)' : '3출처 평균 (share_pct)',
    similarweb_visit: 'Similarweb 웹 방문',
    npm_sdk: 'npm AI SDK 생태계',
    trakkr_referral: 'npm AI SDK 생태계',
    openrouter_api: 'OpenRouter 개발자 API',
  };

  const shareRowsHTML = sortedShares.map((s, idx) => {
    const bd = s.sources_breakdown || {};
    const webVal = Number(bd.similarweb_visit ?? 0);
    const sdkVal = getSecondShareVal(bd);
    const apiVal = Number(bd.openrouter_api ?? 0);
    const val = getShareChannelValue(s, effectiveCh);
    const mom = s.mom_change;
    const momHtml = s.methodology_changed || mom == null
      ? '<span class="aw-badge" title="출처 개편(Trakkr → npm AI SDK) 기준일 — 다음 집계부터 전월 대비 %p 표기">기준 개편</span>'
      : Math.abs(mom) < 0.01
        ? '<span class="mono" style="color:var(--text-muted);">—</span>'
        : `<span class="mono tabular-nums" style="font-size:12px;font-weight:700;color:${mom > 0 ? 'var(--mint)' : 'var(--rose)'};">${mom > 0 ? '▲' : '▼'} ${Math.abs(mom).toFixed(1)}%p</span>`;
    const domainRaw = String(s.domain || '').trim();
    const domainHref = safeUrl(domainRaw ? (domainRaw.startsWith('http') ? domainRaw : `https://${domainRaw}`) : '#');

    return `
      <div class="bm-sitem${s.name === state.selectedShare ? ' is-active' : ''}" data-bm-share-select="${escapeHTML(s.name)}" role="button" tabindex="0">
        <span class="mono tabular-nums" style="color:var(--text-muted);font-weight:700;">${idx + 1}</span>
        <div style="min-width:0;display:flex;align-items:center;gap:10px;">
          ${renderAvatarBadge(s.name, '', faviconAvatarUrl(s.domain), { isIcon: true })}
          <div style="min-width:0;">
            <a href="${escapeHTML(domainHref)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;color:var(--text-primary);">${escapeHTML(s.name)}</a>
            <div style="font-size:11px;color:var(--text-muted);">${escapeHTML(s.provider || '')}</div>
          </div>
        </div>
        <div class="bm-sbars">
          <div class="bm-schan"><span>웹</span><div class="bm-mini-track"><div class="bm-mini-fill" style="width:${Math.min(100, webVal)}%;background:var(--accent)"></div></div><span class="mono tabular-nums">${webVal.toFixed(1)}%</span></div>
          <div class="bm-schan"><span>SDK</span><div class="bm-mini-track"><div class="bm-mini-fill" style="width:${Math.min(100, sdkVal * 2.2)}%;background:var(--amber)"></div></div><span class="mono tabular-nums">${sdkVal.toFixed(1)}%</span></div>
          <div class="bm-schan"><span>API</span><div class="bm-mini-track"><div class="bm-mini-fill" style="width:${Math.min(100, apiVal * 2.2)}%;background:var(--violet)"></div></div><span class="mono tabular-nums">${apiVal.toFixed(1)}%</span></div>
        </div>
        <strong class="mono tabular-nums" style="text-align:right;font-size:var(--text-sm);">${val.toFixed(1)}%</strong>
        <div style="text-align:right;">${momHtml}</div>
      </div>
    `;
  }).join('');

  return `
    <section id="bm-share" role="tabpanel" aria-labelledby="tab-share">
      ${skew.skewDays > 7 ? `
        <div class="bm-fresh-banner" role="note">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="aw-badge aw-badge--amber">시차 안내 ${skew.skewDays}일</span>
            <span>Similarweb 월간 웹 방문(<strong>${escapeHTML(skew.swDate)}</strong>)과 npm AI SDK·OpenRouter 지표(<strong>${escapeHTML(skew.recentDate)}</strong>) 간 ${skew.skewDays}일 시차가 있습니다.</span>
          </div>
          <div class="aw-segmented" role="group" aria-label="점유율 산출 기준 전환">
            <button type="button" class="aw-seg-btn" data-bm-share-mode="3source" aria-pressed="${state.shareMode === '3source'}">3출처 평균 (share_pct)</button>
            <button type="button" class="aw-seg-btn" data-bm-share-mode="2source" aria-pressed="${state.shareMode === '2source'}">동시점 2출처 평균 (API+SDK)</button>
          </div>
        </div>
      ` : ''}

      <div class="bm-share-cockpit">
        <article class="bm-panel">
          <div class="bm-panel-head">
            <div>
              <h2 class="bm-title">채널별 점유율 구성</h2>
              <p class="bm-sub">웹·개발자 SDK·개발자 API 채널을 전환해 서비스별 강점을 비교하세요</p>
            </div>
          </div>
          <div class="aw-segmented" style="align-self:flex-start;">
            <button type="button" class="aw-seg-btn" data-bm-chan="share_pct" aria-pressed="${ch === 'share_pct'}">${state.shareMode === '2source' ? '2출처 평균' : '3곳 평균'}</button>
            <button type="button" class="aw-seg-btn" data-bm-chan="similarweb_visit" aria-pressed="${ch === 'similarweb_visit'}">웹 방문</button>
            <button type="button" class="aw-seg-btn" data-bm-chan="npm_sdk" aria-pressed="${ch === 'npm_sdk' || ch === 'trakkr_referral'}">개발자 SDK</button>
            <button type="button" class="aw-seg-btn" data-bm-chan="openrouter_api" aria-pressed="${ch === 'openrouter_api'}">개발자 API</button>
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:12px;">
            ${renderDonut(donutSlices, {
              size: 220,
              strokeWidth: 26,
              centerTitle: selectedShareObj ? `${getShareChannelValue(selectedShareObj, effectiveCh).toFixed(1)}%` : '—',
              centerSub: selectedShareObj?.name || '전체',
              selectedId: state.selectedShare,
              ariaLabel: '채널별 AI 서비스 점유율 도넛 차트',
            })}
            <div class="bm-sub" style="text-align:center;">
              <strong>${chNames[ch] || chNames.share_pct}</strong> 기준 · 1위 <strong>${escapeHTML(sortedShares[0]?.name || '—')} (${sortedShares[0] ? getShareChannelValue(sortedShares[0], effectiveCh).toFixed(1) : '0'}%)</strong>
            </div>
          </div>
        </article>

        <article class="bm-panel">
          <div class="bm-panel-head">
            <div>
              <h2 class="bm-title">AI 서비스 3대 출처 세부 비교 (웹 · SDK · API)</h2>
              <p class="bm-sub">행을 클릭하면 좌측 도넛 중앙에 해당 서비스 수치가 강조됩니다</p>
            </div>
            <span class="aw-pill mono">▲▼ 전월 대비 %p</span>
          </div>
          <div class="bm-share-list">${shareRowsHTML}</div>
        </article>
      </div>
    </section>
  `;
}

function renderComparePanel(models, pinnedModels) {
  const compareSelectsHTML = [0, 1, 2].map((slot) => {
    const cur = pinnedModels[slot]?.model || '';
    return `
      <select class="aw-select" data-bm-cmp-slot="${slot}" aria-label="비교 모델 ${slot + 1}" style="width:100%;">
        ${slot === 2 ? '<option value="">(3번째 모델 선택 안 함)</option>' : ''}
        ${models.map((m) => `<option value="${escapeHTML(m.model)}" ${m.model === cur ? 'selected' : ''}>${escapeHTML(m.model)} (${escapeHTML(m.provider)})</option>`).join('')}
      </select>
    `;
  }).join('');

  const compareSeries = pinnedModels.map((m, i) => ({
    label: m.model,
    color: COMPARE_PALETTE[i % 3],
    values: normalizeRadarValues(m),
  }));

  return `
    <section id="bm-compare" role="tabpanel" aria-labelledby="tab-compare">
      <article class="bm-panel">
        <div class="bm-panel-head">
          <div>
            <h2 class="bm-title">최대 3개 모델 1:1 성능 레이더 &amp; 월간 API 비용 시뮬레이터</h2>
            <p class="bm-sub">모델을 선택하거나 성능 콕핏에서 + 버튼으로 고정해 나란히 비교하세요</p>
          </div>
        </div>
        <div class="bm-cmp-selects">${compareSelectsHTML}</div>
      </article>

      <div class="bm-cmp-grid">
        <article class="bm-panel" style="align-items:center;justify-content:center;">
          <h2 class="bm-title" style="align-self:flex-start;">5축 오버레이 성능 레이더</h2>
          ${renderRadar(compareSeries, RADAR_AXES, { size: 280, ariaLabel: '1:1 비교 5축 오버레이 레이더' })}
          <div class="bm-cmp-legend">
            ${pinnedModels.map((m, i) => `<span><i style="background:${COMPARE_PALETTE[i % 3]}"></i>${escapeHTML(m.model)}</span>`).join('')}
          </div>
        </article>

        <article class="bm-panel">
          <div class="bm-panel-head">
            <div>
              <h2 class="bm-title">항목별 직접 비교 &amp; 월간 비용 계산</h2>
              <p class="bm-sub">워크로드 프리셋 또는 슬라이더로 월간 예상 API 비용을 즉시 산출합니다</p>
            </div>
            <span class="mono tabular-nums" style="font-size:var(--text-xs);color:var(--text-secondary);">입력 <strong id="bm2-cin-lbl">${state.costIn}M</strong> · 출력 <strong id="bm2-cout-lbl">${state.costOut}M</strong></span>
          </div>

          <div class="aw-chips" role="group" aria-label="워크로드 프리셋">
            ${WORKLOAD_PRESETS.map((p) => `
              <button type="button" class="aw-chip" data-bm-preset="${p.id}" aria-pressed="${state.costIn === p.cin && state.costOut === p.cout}">${p.label}</button>
            `).join('')}
          </div>

          <div class="bm-sliders">
            <label class="bm-slider-lbl">월 입력 토큰 (M) <input type="range" id="bm2-cin" min="1" max="100" value="${state.costIn}" /></label>
            <label class="bm-slider-lbl">월 출력 토큰 (M) <input type="range" id="bm2-cout" min="1" max="50" value="${state.costOut}" /></label>
          </div>

          <div class="bm-cmp-bars" id="bm2-cmp-bars">${buildCompareBarsHTML(pinnedModels)}</div>
        </article>
      </div>
    </section>
  `;
}

function bindScatterHover() {
  const wrap = document.getElementById('bm-scatter-wrap');
  const tip = document.getElementById('bm-scatter-tooltip');
  if (!wrap || !tip) return;
  const models = state.data?.model_benchmarks || [];
  const metricKey = METRIC_INFO[state.metric] ? state.metric : 'composite_score';

  const showTip = (node) => {
    const id = node.dataset.modelId;
    const m = models.find((x) => x.model === id);
    if (!m) return;
    const wrapRect = wrap.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const left = Math.max(85, Math.min(wrapRect.width - 85, nodeRect.left - wrapRect.left + nodeRect.width / 2));
    const top = Math.max(40, nodeRect.top - wrapRect.top);
    tip.innerHTML = `
      <strong>${escapeHTML(m.model)}</strong> · ${METRIC_INFO[metricKey].fmt(m[metricKey])}<br />
      <span class="mono" style="color:var(--text-muted);">$${f2(m.pricing_in_1m)}/$${f2(m.pricing_out_1m)} · ${fCtx(m.context_window)}</span>
    `;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tip.hidden = false;
  };

  wrap.querySelectorAll('.aw-scatter-node').forEach((node) => {
    node.addEventListener('mouseenter', () => showTip(node));
    node.addEventListener('focus', () => showTip(node));
    node.addEventListener('mouseleave', () => { tip.hidden = true; });
    node.addEventListener('blur', () => { tip.hidden = true; });
  });
}

function bindEvents() {
  document.getElementById('bm-sources-btn')?.addEventListener('click', openSourcesModal);
  document.getElementById('bm-scope-btn')?.addEventListener('click', openScopeModal);

  document.addEventListener('click', (e) => {
    if (e.target.closest('#bm-open-scope-from-src')) {
      openScopeModal();
    }
  });

  const container = document.getElementById('benchmarks-container');
  let searchTimer = null;
  container?.addEventListener('click', (e) => {
    if (e.target.closest('#bm-retry-btn')) {
      loadData();
      return;
    }

    if (e.target.closest('#bench-search-clear') || e.target.closest('[data-bm-reset-filters]')) {
      if (e.target.closest('[data-bm-reset-filters]')) {
        state.domain = 'all';
        state.vendor = 'all';
        state.sort = 'composite';
        state.metric = 'composite_score';
      }
      clearTimeout(searchTimer);
      state.query = '';
      render();
      return;
    }

    const modalBtn = e.target.closest('[data-bm-modal]');
    if (modalBtn) {
      e.stopPropagation();
      openModelModal(modalBtn.dataset.bmModal);
      return;
    }

    const pinBtn = e.target.closest('[data-bm-pin]');
    if (pinBtn) {
      e.stopPropagation();
      const nm = pinBtn.dataset.bmPin;
      if (state.pinned.includes(nm)) {
        if (state.pinned.length > 2) state.pinned = state.pinned.filter((x) => x !== nm);
      } else {
        state.pinned = [...state.pinned.slice(-2), nm];
      }
      render();
      return;
    }

    const scatterNode = e.target.closest('.aw-scatter-node[data-model-id]');
    if (scatterNode) {
      state.selectedModel = scatterNode.dataset.modelId;
      render();
      return;
    }

    const selectEl = e.target.closest('[data-bm-select]');
    if (selectEl && !e.target.closest('a, button:not([data-bm-select])')) {
      state.selectedModel = selectEl.dataset.bmSelect;
      if (e.target.closest('tbody tr')) {
        openModelModal(state.selectedModel);
      } else {
        render();
      }
      return;
    }

    const donutSlice = e.target.closest('.aw-donut-slice[data-slice-id]');
    if (donutSlice) {
      state.selectedShare = donutSlice.dataset.sliceId;
      render();
      return;
    }

    const shareEl = e.target.closest('[data-bm-share-select]');
    if (shareEl && !e.target.closest('a')) {
      state.selectedShare = shareEl.dataset.bmShareSelect;
      render();
      return;
    }

    const btn = e.target.closest('[data-tab],[data-domain-filter],[data-bm-vendor],[data-bm-metric],[data-sort],[data-bm-chan],[data-bm-share-mode],[data-bm-toggle-table],[data-bm-preset]');
    if (!btn) return;

    if (btn.dataset.tab) {
      if (state.tab === btn.dataset.tab) return;
      state.tab = btn.dataset.tab;
      render();
      return;
    }
    if (btn.dataset.domainFilter) {
      state.domain = btn.dataset.domainFilter;
      if (state.domain === 'coding') {
        state.sort = 'coding';
        state.metric = 'coding_composite_score';
      } else if (state.domain === 'reasoning') {
        state.sort = 'gpqa';
        state.metric = 'gpqa_diamond';
      } else {
        state.sort = 'composite';
        state.metric = 'composite_score';
      }
      render();
      return;
    }
    if (btn.dataset.bmVendor) {
      state.vendor = btn.dataset.bmVendor;
      render();
      return;
    }
    if (btn.dataset.bmMetric) {
      state.metric = btn.dataset.bmMetric;
      state.sort = METRIC_INFO[btn.dataset.bmMetric]?.id || 'composite';
      render();
      return;
    }
    if (btn.dataset.sort) {
      state.sort = btn.dataset.sort;
      render();
      return;
    }
    if (btn.dataset.bmChan) {
      state.shareChannel = btn.dataset.bmChan;
      render();
      return;
    }
    if (btn.dataset.bmShareMode) {
      state.shareMode = btn.dataset.bmShareMode;
      state.shareChannel = 'share_pct';
      render();
      return;
    }
    if (btn.hasAttribute('data-bm-toggle-table')) {
      state.tableOpen = !state.tableOpen;
      render();
      return;
    }
    if (btn.dataset.bmPreset) {
      const p = WORKLOAD_PRESETS.find((x) => x.id === btn.dataset.bmPreset);
      if (p) {
        state.costIn = p.cin;
        state.costOut = p.cout;
        render();
      }
    }
  });

  container?.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-bm-cmp-slot]');
    if (!sel) return;
    const idx = Number(sel.dataset.bmCmpSlot);
    const next = [...state.pinned];
    if (sel.value) next[idx] = sel.value;
    else next.splice(idx, 1);
    state.pinned = [...new Set(next.filter(Boolean))];
    render();
  });

  container?.addEventListener('input', (e) => {
    if (e.target.id === 'bench-search') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (!e.target.isConnected) return;
        state.query = e.target.value.trim();
        render();
        const el = document.getElementById('bench-search');
        if (el && document.activeElement === el) {
          el.setSelectionRange?.(el.value.length, el.value.length);
        }
      }, 120);
      return;
    }
    if (e.target.id === 'bm2-cin' || e.target.id === 'bm2-cout') {
      if (e.target.id === 'bm2-cin') state.costIn = Number(e.target.value || 20);
      if (e.target.id === 'bm2-cout') state.costOut = Number(e.target.value || 5);
      const inLbl = document.getElementById('bm2-cin-lbl');
      const outLbl = document.getElementById('bm2-cout-lbl');
      if (inLbl) inLbl.textContent = `${state.costIn}M`;
      if (outLbl) outLbl.textContent = `${state.costOut}M`;
      const barsEl = document.getElementById('bm2-cmp-bars');
      const models = state.data?.model_benchmarks || [];
      if (barsEl && models.length) {
        const picked = state.pinned.map((nm) => models.find((m) => m.model === nm)).filter(Boolean);
        barsEl.innerHTML = buildCompareBarsHTML(picked);
      }
      container.querySelectorAll('[data-bm-preset]').forEach((btn) => {
        const p = WORKLOAD_PRESETS.find((x) => x.id === btn.dataset.bmPreset);
        if (p) btn.setAttribute('aria-pressed', state.costIn === p.cin && state.costOut === p.cout ? 'true' : 'false');
      });
    }
  });

  container?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const sel = e.target.closest('[data-bm-select]');
      if (sel && !e.target.closest('a, button:not([data-bm-select])')) {
        e.preventDefault();
        state.selectedModel = sel.dataset.bmSelect;
        render();
        return;
      }
      const scatterNode = e.target.closest('.aw-scatter-node[data-model-id]');
      if (scatterNode) {
        e.preventDefault();
        state.selectedModel = scatterNode.dataset.modelId;
        render();
        return;
      }
      const donutSlice = e.target.closest('.aw-donut-slice[data-slice-id]');
      if (donutSlice) {
        e.preventDefault();
        state.selectedShare = donutSlice.dataset.sliceId;
        render();
        return;
      }
      const shareEl = e.target.closest('.bm-sitem[data-bm-share-select]');
      if (shareEl && !e.target.closest('a')) {
        e.preventDefault();
        state.selectedShare = shareEl.dataset.bmShareSelect;
        render();
      }
    }
  });
}

async function loadData() {
  state.loadError = '';
  try {
    const data = await fetchJsonCached('data/benchmarks_latest.json');
    state.data = data;

    const models = data.model_benchmarks || [];
    registerSearchItems(
      models.map((m) => ({
        id: `bm:${m.model}`,
        group: '점유율·성능 모델',
        title: m.model,
        subtitle: `${m.provider} · 종합 ${f1(m.composite_score)} · 코딩 ${f1(m.coding_composite_score)} · $${f2(m.pricing_in_1m)}/$${f2(m.pricing_out_1m)}`,
        badge: m.provider,
        keywords: `${m.model} ${m.provider} ${m.badge_type || ''}`,
        onSelect: () => {
          state.tab = 'bench';
          state.selectedModel = m.model;
          render();
          openModelModal(m.model);
        },
      })),
    );

    render();
  } catch (err) {
    state.loadError = err?.message || '네트워크 오류';
    render();
  }
}

initShell({
  activeTab: 'benchmarks',
  showSubscribe: true,
  searchPlaceholder: '모델명, 제공사 검색...',
  subscribeSourceUrl: 'https://ldk-hub.github.io/ai-weekly/benchmarks',
});
readInitialState();
bindEvents();
loadData();
