import { STATE, syncURLFromState } from "../state.js";
import { escapeHTML, openModalWithContent } from "../shared/dom.js";

/* ==========================================================================
   AI 점유율 및 모델별 성능 지표 (Benchmarks 2.0 — One-Screen Cockpit)
   - 모델 성능 콕핏: 좌측 파레토 2D 매트릭스 + 우측 실시간 순위 바 + 5축 레이더 동시 연동
   - 시장 점유율: 좌측 채널 전환 도넛 차트 + 우측 3채널 세부 비교 바
   - 1:1 모델 비교: 최대 3개 모델 5축 오버레이 레이더 + 항목별 비교 바 + 월간 비용 계산기
   ========================================================================== */

const PROVIDER_COLORS = {
  Google: "#60a5fa",
  Anthropic: "#e58262",
  OpenAI: "#34d399",
  Meta: "#38bdf8",
  DeepSeek: "#818cf8",
  Xiaomi: "#f59e0b",
  Moonshot: "#a78bfa",
  Alibaba: "#fb923c",
  "Z.ai": "#2dd4bf",
  Tencent: "#22d3ee",
  xAI: "#f472b6",
  "Thinking Machines": "#94a3b8",
  default: "#94a3b8",
};

const COMPARE_PALETTE = ["#e58262", "#60a5fa", "#34d399"];

const METRIC_INFO = {
  composite_score: { id: "composite", label: "3대 종합", fmt: (v) => (v == null ? "—" : Number(v).toFixed(1)) },
  coding_composite_score: { id: "coding", label: "코딩 종합", fmt: (v) => (v == null ? "—" : Number(v).toFixed(1)) },
  arena_elo: { id: "arena", label: "LMArena Elo", fmt: (v) => (v == null ? "—" : Math.round(Number(v)).toLocaleString("en-US")) },
  gpqa_diamond: { id: "gpqa", label: "GPQA 추론", fmt: (v) => (v == null ? "—" : `${Number(v).toFixed(1)}%`) },
  aa_intelligence: { id: "aa", label: "AA 지능", fmt: (v) => (v == null ? "—" : Number(v).toFixed(1)) },
  livebench_score: { id: "livebench", label: "LiveBench", fmt: (v) => (v == null ? "—" : Number(v).toFixed(1)) },
};

const SORT_TO_KEY = {
  composite: "composite_score",
  coding: "coding_composite_score",
  gpqa: "gpqa_diamond",
  arena: "arena_elo",
  aa: "aa_intelligence",
  livebench: "livebench_score",
};

const f1 = (v) => (v == null ? "—" : Number(v).toFixed(1));
const f2 = (v) => (v == null ? "—" : Number(v).toFixed(2));
const fInt = (v) => (v == null ? "—" : Number(v).toLocaleString("en-US"));
const fCtx = (s) => {
  const n = parseInt(String(s ?? "").replace(/\D/g, ""), 10);
  if (!n) return "—";
  return n >= 1000 ? `${+(n / 1000).toFixed(1)}M` : `${n}K`;
};
const blendedPrice = (m) => (3 * Number(m.pricing_in_1m ?? 1) + Number(m.pricing_out_1m ?? 1)) / 4;
const getProviderColor = (p) => PROVIDER_COLORS[p] || PROVIDER_COLORS.default;

function refocus(key) {
  if (key) document.querySelector(`[data-focus-key="${key}"]`)?.focus({ preventScroll: true });
}

function getFilteredModels(models) {
  let list = [...models];
  if (STATE.benchmarkDomainFilter === "open") {
    list = list.filter((m) => m.badge_type === "open-weights");
  } else if (STATE.benchmarkDomainFilter === "coding") {
    list = list.filter((m) => m.coding_composite_score != null);
  } else if (STATE.benchmarkDomainFilter === "reasoning") {
    list = list.filter((m) => m.gpqa_diamond != null);
  }

  if (STATE.benchmarkVendor && STATE.benchmarkVendor !== "all") {
    list = STATE.benchmarkVendor === "Other"
      ? list.filter((m) => !["Anthropic", "Google", "OpenAI", "DeepSeek"].includes(m.provider))
      : list.filter((m) => m.provider === STATE.benchmarkVendor);
  }
  return list.length ? list : [...models];
}

function getParetoFrontier(models, metricKey) {
  const valid = models.filter((m) => Number.isFinite(Number(m[metricKey])));
  const byPrice = [...valid].sort((a, b) => blendedPrice(a) - blendedPrice(b) || Number(b[metricKey]) - Number(a[metricKey]));
  const frontier = [];
  let maxSoFar = -Infinity;
  for (const m of byPrice) {
    const val = Number(m[metricKey]);
    if (val > maxSoFar) {
      frontier.push(m);
      maxSoFar = val;
    }
  }
  return frontier;
}

function shortModelLabel(name) {
  return String(name || "")
    .replace(/\s*\(\d+\)$/, "")
    .replace(/^Claude\s+/i, "")
    .replace(/^Gemini\s+4\s+/i, "G4 ")
    .replace(/^DeepSeek\s+/i, "DS ")
    .replace(/^GPT-/i, "GPT ")
    .slice(0, 16);
}

function buildParetoScatterSVG(models, metricKey, selectedModel) {
  const valid = models.filter((m) => Number.isFinite(Number(m[metricKey])));
  if (!valid.length) return `<svg viewBox="0 0 640 350" class="bm2-scatter-svg"></svg>`;

  const W = 640, H = 350, pL = 52, pR = 24, pT = 26, pB = 36;
  const cW = W - pL - pR;
  const cH = H - pT - pB;

  const prices = valid.map(blendedPrice);
  const minP = Math.max(0.04, Math.min(...prices) * 0.72);
  const maxP = Math.max(18, Math.max(...prices) * 1.34);
  const logMin = Math.log10(minP);
  const logSpan = Math.log10(maxP) - logMin || 1;
  const xOf = (p) => pL + ((Math.log10(Math.max(minP, p)) - logMin) / logSpan) * cW;

  const vals = valid.map((m) => Number(m[metricKey]));
  const vMinRaw = Math.min(...vals);
  const vMaxRaw = Math.max(...vals);
  const span = Math.max(2, vMaxRaw - vMinRaw);
  const minV = vMinRaw - span * 0.12;
  const maxV = vMaxRaw + span * 0.12;
  const yOf = (v) => pT + (1 - (v - minV) / (maxV - minV || 1)) * cH;

  const medP = [...prices].sort((a, b) => a - b)[Math.floor(prices.length / 2)] || 2;
  const medV = [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)] || 85;
  const mx = xOf(medP);
  const my = yOf(medV);

  const pareto = getParetoFrontier(valid, metricKey);
  const paretoSet = new Set(pareto.map((m) => m.model));
  const paretoPath = pareto
    .map((m, i) => `${i === 0 ? "M" : "L"}${xOf(blendedPrice(m)).toFixed(1)},${yOf(Number(m[metricKey])).toFixed(1)}`)
    .join(" ");

  const xTicks = [0.1, 0.5, 1, 2, 5, 10, 20].filter((t) => t >= minP && t <= maxP);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => minV + r * (maxV - minV));

  const top3 = new Set([...valid].sort((a, b) => Number(b[metricKey]) - Number(a[metricKey])).slice(0, 3).map((m) => m.model));
  const labelSet = new Set([...paretoSet, ...top3, selectedModel]);
  const placed = [];

  const nodes = valid
    .map((m) => {
      const cx = xOf(blendedPrice(m));
      const cy = yOf(Number(m[metricKey]));
      const isSel = m.model === selectedModel;
      const isPareto = paretoSet.has(m.model);
      const col = getProviderColor(m.provider);
      let labelSvg = "";
      if (labelSet.has(m.model)) {
        const short = shortModelLabel(m.model);
        let lx = cx;
        let ly = cy - 11;
        let anchor = "middle";
        if (cx > W - pR - 62) { anchor = "end"; lx = cx - 9; ly = cy + 3; }
        else if (cx < pL + 62) { anchor = "start"; lx = cx + 9; ly = cy + 3; }
        if (placed.some((p) => Math.abs(p.x - lx) < 60 && Math.abs(p.y - ly) < 14)) {
          ly = cy + 17;
        }
        placed.push({ x: lx, y: ly });
        labelSvg = `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="${isSel ? "var(--ink)" : "var(--ink-2)"}" font-size="${isSel ? 11 : 9.6}" font-weight="${isSel || isPareto ? 700 : 500}" pointer-events="none">${escapeHTML(short)}</text>`;
      }
      return `
        <g style="cursor:pointer" data-bm-select="${escapeHTML(m.model)}" tabindex="0" role="button" aria-label="${escapeHTML(m.model)}">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="15" fill="transparent"/>
          ${isSel ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="14" fill="${col}" opacity="0.25"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isSel ? 7.4 : isPareto ? 5.9 : 4.7}" fill="${col}" stroke="${isSel ? "var(--ink)" : "var(--bg)"}" stroke-width="${isSel ? 2.2 : 1.4}" opacity="${isSel || isPareto ? 1 : 0.84}">
            <title>${escapeHTML(m.model)} (${escapeHTML(m.provider)}) · ${METRIC_INFO[metricKey]?.fmt(m[metricKey]) ?? ""} · $${blendedPrice(m).toFixed(2)}/1M</title>
          </circle>
          ${labelSvg}
        </g>`;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${W} ${H}" class="bm2-scatter-svg" role="img" aria-label="성능 대비 비용 파레토 사분면 매트릭스">
      <rect x="${pL}" y="${pT}" width="${Math.max(0, mx - pL).toFixed(1)}" height="${Math.max(0, my - pT).toFixed(1)}" fill="rgba(16,185,129,0.06)" rx="4"/>
      ${xTicks.map((t) => `<line x1="${xOf(t).toFixed(1)}" y1="${pT}" x2="${xOf(t).toFixed(1)}" y2="${H - pB}" stroke="var(--border)"/><text x="${xOf(t).toFixed(1)}" y="${H - pB + 16}" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="var(--font-mono)">$${t < 1 ? t.toFixed(1) : t}</text>`).join("")}
      ${yTicks.map((t) => `<line x1="${pL}" y1="${yOf(t).toFixed(1)}" x2="${W - pR}" y2="${yOf(t).toFixed(1)}" stroke="var(--border)"/><text x="${pL - 8}" y="${(yOf(t) + 3.5).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="10" font-family="var(--font-mono)">${metricKey === "arena_elo" ? Math.round(t) : t.toFixed(0)}</text>`).join("")}
      <line x1="${mx.toFixed(1)}" y1="${pT}" x2="${mx.toFixed(1)}" y2="${H - pB}" stroke="var(--soft)" stroke-dasharray="4 4"/>
      <line x1="${pL}" y1="${my.toFixed(1)}" x2="${W - pR}" y2="${my.toFixed(1)}" stroke="var(--soft)" stroke-dasharray="4 4"/>
      <text x="${pL + 10}" y="${pT + 15}" fill="var(--mint)" font-size="10.5" font-weight="700">★ 가성비 스위트 스팟 (고성능 · 저비용)</text>
      <text x="${W - pR - 8}" y="${pT + 15}" text-anchor="end" fill="var(--accent-text)" font-size="10.5" font-weight="700">프론티어 플래그십</text>
      <text x="${pL + 10}" y="${H - pB - 8}" fill="var(--muted)" font-size="9.5">초저비용 · 양산형</text>
      <path d="${paretoPath}" fill="none" stroke="var(--mint)" stroke-width="2" stroke-dasharray="5 3" opacity="0.72"/>
      ${nodes}
    </svg>`;
}

function buildRadarSVG(allModels, selectedModels, large = false) {
  const W = large ? 320 : 180;
  const H = large ? 266 : 165;
  const cx = large ? 160 : 90;
  const cy = large ? 136 : 84;
  const R = large ? 94 : 53;

  const axes = [
    { key: "composite_score", lbl: "종합", min: 65, max: 98 },
    { key: "coding_composite_score", lbl: "코딩", min: 58, max: 98 },
    { key: "arena_elo", lbl: "Arena", min: 1400, max: 1540 },
    { key: "livebench_score", lbl: "LiveBench", min: 81, max: 92 },
    { key: "gpqa_diamond", lbl: "추론", min: 82, max: 93 },
  ];

  const pt = (i, r) => {
    const a = ((-90 + i * 72) * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };

  const rings = [0.33, 0.66, 1]
    .map((f) => `<polygon points="${axes.map((_, i) => pt(i, R * f).map((n) => n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="var(--border)" stroke-width="1"/>`)
    .join("");

  const spokes = axes
    .map((a, i) => {
      const [x, y] = pt(i, R);
      const [lx, ly] = pt(i, R + (large ? 19 : 15));
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="middle" fill="var(--muted)" font-size="${large ? 11 : 9.5}" font-weight="600">${a.lbl}</text>`;
    })
    .join("");

  const avgPts = axes
    .map((a, i) => {
      const vals = allModels.map((m) => Number(m[a.key])).filter(Number.isFinite);
      const avg = vals.length ? vals.reduce((s, n) => s + n, 0) / vals.length : a.min;
      const norm = Math.max(0.12, Math.min(1, (avg - a.min) / (a.max - a.min)));
      return pt(i, R * norm).map((n) => n.toFixed(1)).join(",");
    })
    .join(" ");

  const polys = selectedModels
    .map((m, idx) => {
      const col = large ? COMPARE_PALETTE[idx % COMPARE_PALETTE.length] : getProviderColor(m.provider);
      const pts = axes
        .map((a, i) => {
          const val = Number(m[a.key] ?? a.min);
          const norm = Math.max(0.12, Math.min(1, (val - a.min) / (a.max - a.min)));
          return pt(i, R * norm).map((n) => n.toFixed(1)).join(",");
        })
        .join(" ");
      return `<polygon points="${pts}" fill="${col}" fill-opacity="0.22" stroke="${col}" stroke-width="2"/>`;
    })
    .join("");

  return `<svg viewBox="0 0 ${W} ${H}" class="${large ? "bm2-cmp-radar" : "bm2-radar-svg"}" role="img" aria-label="5축 성능 레이더 차트">${rings}${spokes}<polygon points="${avgPts}" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>${polys}</svg>`;
}

function getShareChannelValue(s, ch) {
  if (ch === "share_pct") return Number(s.share_pct ?? 0);
  const bd = s.sources_breakdown || {};
  if (ch === "trakkr_referral") return Number(bd.trakkr_referral ?? bd.statcounter_referral ?? 0);
  return Number(bd[ch] ?? 0);
}

function buildDonutSVG(shares, channel, selectedShareName) {
  const sorted = [...shares].sort((a, b) => getShareChannelValue(b, channel) - getShareChannelValue(a, channel));
  const total = sorted.reduce((acc, s) => acc + getShareChannelValue(s, channel), 0) || 100;
  const R = 82;
  const C = 2 * Math.PI * R;
  let offset = 0;

  const arcs = sorted
    .map((s) => {
      const val = getShareChannelValue(s, channel);
      const len = (val / total) * C;
      const isSel = s.name === selectedShareName;
      const seg = `<circle cx="110" cy="110" r="${R}" fill="none" stroke="${escapeHTML(s.color || "#60a5fa")}" stroke-width="${isSel ? 26 : 20}" stroke-dasharray="${len.toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" transform="rotate(-90 110 110)" style="cursor:pointer;transition:stroke-width 180ms ease" data-bm-share-select="${escapeHTML(s.name)}"/>`;
      offset += len;
      return seg;
    })
    .join("");

  const cur = sorted.find((s) => s.name === selectedShareName) || sorted[0];
  const curVal = cur ? getShareChannelValue(cur, channel) : 0;

  return `
    <svg viewBox="0 0 220 220" class="bm2-donut-svg" role="img" aria-label="채널별 AI 서비스 점유율 도넛 차트">
      <circle cx="110" cy="110" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="20"/>
      ${arcs}
      <text x="110" y="102" text-anchor="middle" fill="var(--muted)" font-size="11.5" font-weight="600">${escapeHTML(cur?.name || "—")}</text>
      <text x="110" y="128" text-anchor="middle" fill="var(--ink)" font-size="24" font-weight="800" font-family="var(--font-mono)">${curVal.toFixed(1)}%</text>
    </svg>`;
}

function openBenchmarkSourcesModal() {
  const sources = (STATE.data?.sources || []).filter((s) => s.header);
  const rows = sources
    .map(
      (s) => `
      <a class="bm2-src-row" href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">
        <span><strong>${escapeHTML(s.label)}</strong> · ${escapeHTML(s.name)}</span>
        <span class="bm2-mono">${escapeHTML(s.as_of)} ↗</span>
      </a>`
    )
    .join("");

  openModalWithContent(`
    <div class="bm-scope-modal-body">
      <div class="m-rank"><span class="accent">✓ 최신성 게이트 검증 완료</span></div>
      <h2 id="modal-title" class="modal-title" style="margin:8px 0 10px;">공식 검증 출처 (${sources.length}곳)</h2>
      <p style="font-size:13px;color:var(--muted);margin-bottom:14px;">
        점유율은 45일(주간 21일), 벤치마크는 30일 이내 공식 데이터만 통과하며 동결된 구버전 리더보드는 자동 배제합니다.
      </p>
      <div class="bm2-src-list">${rows}</div>
      <div class="m-cta-row" style="margin-top:16px">
        <button type="button" class="m-cta-ghost" id="bm-open-scope-from-src">수집 기준 및 한계 자세히 보기</button>
      </div>
    </div>
  `);
}

function openBenchmarkScopeModal() {
  const content = `
    <div class="bm-scope-modal-body">
      <div class="m-rank">
        <span class="accent">데이터 수집 기준 및 한계 안내</span>
        <span class="dot-sep">·</span>
        <span>다중 출처 앙상블</span>
      </div>
      <h2 id="modal-title" class="modal-title" style="margin: 8px 0 12px;">AI 점유율 및 성능 지표 데이터 수집 기준과 한계</h2>
      <p>
        AI위클리는 단일 출처의 편향을 줄이기 위해 B2C 웹 방문, AI 검색 리퍼럴, 개발자 API 소비량, 그리고 3대 블라인드 평가를 산술 평균(Ensemble)하여 제공합니다.
      </p>
      <table class="bm-scope-table">
        <thead>
          <tr><th>구분 · 출처</th><th>핵심 강점 (포착 영역)</th><th>수집 한계 (제외 영역)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Similarweb</strong> (Web)</td><td>글로벌 B2C 데스크톱·모바일 웹 방문 트래픽</td><td>네이티브 앱 및 엔터프라이즈 전용 API 미포함</td></tr>
          <tr><td><strong>Trakkr AI Index</strong> (Referral)</td><td>AI 검색·챗봇 외부 유입 리퍼럴 추적</td><td>실시간 주간 롤링 반영 (최신성 게이트: 21일)</td></tr>
          <tr><td><strong>OpenRouter</strong> (API)</td><td>개발자·스타트업 실제 API 토큰 소비량</td><td>클라우드 직접 계약(Azure/Bedrock/Vertex) 미반영</td></tr>
          <tr><td><strong>LMArena · AA · LiveBench</strong></td><td>블라인드 선호도(Elo), 종합 지능, 무오염 동적 평가</td><td>프롬프트 스타일 편향 존재; 동결된 구형 출처 차단</td></tr>
        </tbody>
      </table>
      <div class="bm-scope-note">
        <strong>수행 주기 및 최신성 검증 정책:</strong><br />
        - 점유율: Similarweb(월간 45일) + Trakkr/OpenRouter(주간 21일) 앙상블<br />
        - 성능 벤치마크: 매주 월요일 OpenRouter 실시간 단가·3대 리더보드 동기화 (30일 게이트)
      </div>
    </div>
  `;
  openModalWithContent(content);
}

function openBenchmarkModelModal(modelName) {
  const models = STATE.data?.model_benchmarks || [];
  const m = models.find((x) => x.model === modelName);
  if (!m) return;
  const orUrl = m.openrouter_id ? `https://openrouter.ai/${escapeHTML(m.openrouter_id)}` : "https://openrouter.ai/rankings";

  const content = `
    <div class="m-rank">
      <span class="accent">3대 리더보드 교차 검증</span>
      <span class="dot-sep">·</span>
      <span>${escapeHTML(m.provider)}</span>
    </div>
    <div class="m-head">
      <div class="m-meta">
        <div class="m-category">${escapeHTML(m.release_date || "2026")} · ${escapeHTML(m.context_window || "")} Context</div>
        <div class="m-repo">${escapeHTML(m.openrouter_id || m.model)}</div>
      </div>
      <span class="m-score-pill">3대 종합 <strong>${f1(m.composite_score)}</strong><span class="m-score-max">/100</span></span>
      <span class="m-score-pill" style="color:var(--mint);">코딩 종합 <strong>${f1(m.coding_composite_score)}</strong><span class="m-score-max">/100</span></span>
    </div>
    <h2 id="modal-title" class="modal-title">${escapeHTML(m.model)}</h2>
    <div class="m-section">
      <div class="m-label">3대 리더보드 원점수 및 세부 벤치마크</div>
      <table class="sb-history-table">
        <thead><tr><th>측정 출처 · 지표</th><th style="text-align:right;">점수</th><th style="text-align:right;">비고</th></tr></thead>
        <tbody>
          <tr><td><strong>LMArena</strong> Overall Elo</td><td style="text-align:right;font-weight:700;">${fInt(m.arena_elo)} pts</td><td style="text-align:right;color:var(--muted);">블라인드 인간 선호도</td></tr>
          <tr><td><strong>LMArena</strong> Coding Elo</td><td style="text-align:right;font-weight:700;">${fInt(m.arena_coding_elo)} pts</td><td style="text-align:right;color:var(--muted);">실전 코딩 블라인드 대전</td></tr>
          <tr><td><strong>Artificial Analysis</strong> Intelligence</td><td style="text-align:right;font-weight:700;">${f1(m.aa_intelligence)} / 100</td><td style="text-align:right;color:var(--muted);">독립 평가 종합 지수</td></tr>
          <tr><td><strong>Artificial Analysis</strong> Coding</td><td style="text-align:right;font-weight:700;">${f1(m.aa_coding)} / 100</td><td style="text-align:right;color:var(--muted);">코딩/에이전트 지수</td></tr>
          <tr><td><strong>LiveBench</strong> Global Average</td><td style="text-align:right;font-weight:700;">${f1(m.livebench_score)} / 100</td><td style="text-align:right;color:var(--muted);">무오염 동적 평가</td></tr>
          <tr><td><strong>LiveBench</strong> Coding</td><td style="text-align:right;font-weight:700;">${f1(m.livebench_coding)} / 100</td><td style="text-align:right;color:var(--muted);">동적 코딩 과제</td></tr>
          <tr><td><strong>GPQA Diamond</strong> / <strong>MMLU-Pro</strong></td><td style="text-align:right;font-weight:700;">${f1(m.gpqa_diamond)}% / ${f1(m.mmlu_pro)}%</td><td style="text-align:right;color:var(--muted);">과학 추론 · 종합 지식</td></tr>
          <tr><td><strong>OpenRouter API Price</strong> (1M)</td><td style="text-align:right;font-weight:700;">$${f2(m.pricing_in_1m)} in / $${f2(m.pricing_out_1m)} out</td><td style="text-align:right;color:var(--muted);">${escapeHTML(m.context_window)} context</td></tr>
        </tbody>
      </table>
    </div>
    <div class="m-cta-row">
      <a class="m-cta-ghost" href="https://lmarena.ai/leaderboard" target="_blank" rel="noopener noreferrer">LMArena ↗</a>
      <a class="m-cta-ghost" href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer">Artificial Analysis ↗</a>
      <a class="m-cta" href="${orUrl}" target="_blank" rel="noopener noreferrer">OpenRouter에서 모델 보기 ↗</a>
    </div>
  `;
  openModalWithContent(content);
}

function ensureBenchmarkDefaults(models, shares) {
  if (!STATE.benchmarkSelected || !models.some((m) => m.model === STATE.benchmarkSelected)) {
    STATE.benchmarkSelected = models[1]?.model || models[0]?.model || null;
  }
  if (!Array.isArray(STATE.benchmarkPinned) || STATE.benchmarkPinned.length < 2) {
    const defaults = [models[0]?.model, models[1]?.model, models[6]?.model || models[2]?.model].filter(Boolean);
    STATE.benchmarkPinned = [...new Set(defaults)];
  }
  if (!STATE.benchmarkSelectedShare || !shares.some((s) => s.name === STATE.benchmarkSelectedShare)) {
    STATE.benchmarkSelectedShare = shares[0]?.name || null;
  }
}

function buildCompareBarsHTML(picked) {
  const cIn = STATE.benchmarkCostIn;
  const cOut = STATE.benchmarkCostOut;
  const maxCost = Math.max(...picked.map((m) => cIn * Number(m.pricing_in_1m || 0) + cOut * Number(m.pricing_out_1m || 0)), 10);
  const metrics = [
    { lbl: "3대 종합 점수 (/100)", val: (m) => Number(m.composite_score || 0), max: 100, fmt: (v) => v.toFixed(1) },
    { lbl: "코딩 종합 점수 (/100)", val: (m) => Number(m.coding_composite_score || 0), max: 100, fmt: (v) => v.toFixed(1) },
    { lbl: "LMArena Elo", val: (m) => Number(m.arena_elo || 0), max: 1550, fmt: (v) => Math.round(v).toLocaleString("en-US") },
    { lbl: "월간 예상 API 비용 ($)", val: (m) => cIn * Number(m.pricing_in_1m || 0) + cOut * Number(m.pricing_out_1m || 0), max: maxCost, fmt: (v) => `$${v.toFixed(0)}` },
  ];

  return metrics
    .map(
      (r) => `
      <div class="bm2-cmp-metric">
        <strong>${r.lbl}</strong>
        ${picked
          .map((m, i) => {
            const v = r.val(m);
            const w = Math.max(6, Math.min(100, (v / r.max) * 100));
            return `
              <div class="bm2-cmp-track">
                <span class="bm2-cmp-mname">${escapeHTML(shortModelLabel(m.model))}</span>
                <div class="bm2-bar-bg"><div class="bm2-bar-fg" style="width:${w.toFixed(1)}%;background:${COMPARE_PALETTE[i % 3]}"></div></div>
                <strong class="bm2-mono" style="text-align:right">${r.fmt(v)}</strong>
              </div>`;
          })
          .join("")}
      </div>`
    )
    .join("");
}

function renderBenchmarks() {
  syncURLFromState();
  const container = document.getElementById("benchmarks-container");
  if (!container) return;

  // Hide legacy 2-row source wall (replaced by sleek inline '✓ N개 출처 검증됨' trigger)
  const legacySourceEl = document.getElementById("bm-source");
  if (legacySourceEl) legacySourceEl.innerHTML = "";

  if (!STATE.data) {
    const err = STATE.loadError ? ` (${escapeHTML(STATE.loadError)})` : "";
    container.innerHTML = `<div style="text-align:center;padding:60px 0;color:var(--muted);font-size:15px;">데이터를 불러오지 못했습니다${err}. 잠시 후 새로고침해 주세요.</div>`;
    return;
  }

  const shares = STATE.data.market_shares || [];
  const models = STATE.data.model_benchmarks || [];
  const sources = (STATE.data.sources || []).filter((s) => s.header);
  ensureBenchmarkDefaults(models, shares);

  const filtered = getFilteredModels(models);
  const metricKey = METRIC_INFO[STATE.benchmarkMetric] ? STATE.benchmarkMetric : "composite_score";
  const selectedModelObj = models.find((m) => m.model === STATE.benchmarkSelected) || filtered[0] || models[0];
  if (selectedModelObj) STATE.benchmarkSelected = selectedModelObj.model;

  // Top KPI computation
  const pickTop = (arr, fn, asc = false) =>
    [...arr].filter((x) => fn(x) != null).sort((a, b) => (asc ? fn(a) - fn(b) : fn(b) - fn(a)))[0];
  const sTop = pickTop(shares, (x) => x.share_pct);
  const compTop = pickTop(models, (x) => x.composite_score);
  const codeTop = pickTop(models, (x) => x.coding_composite_score);
  const compVals = models.map((m) => m.composite_score).filter((v) => v != null).sort((a, b) => a - b);
  const medComp = compVals[Math.floor(compVals.length / 2)] ?? 0;
  const cheapTop = pickTop(models.filter((m) => (m.composite_score ?? 0) >= medComp), blendedPrice, true);

  const activeTab = STATE.benchmarkTab || "bench";
  const pinnedModels = STATE.benchmarkPinned.map((nm) => models.find((m) => m.model === nm)).filter(Boolean);
  while (pinnedModels.length < 2 && models[pinnedModels.length]) {
    pinnedModels.push(models[pinnedModels.length]);
  }

  // Command Bar + Inline 4-KPI Strip
  const vendorOpts = [
    { id: "all", lbl: "전체 벤더", col: null },
    { id: "Anthropic", lbl: "Anthropic", col: "#e58262" },
    { id: "Google", lbl: "Google", col: "#60a5fa" },
    { id: "OpenAI", lbl: "OpenAI", col: "#34d399" },
    { id: "DeepSeek", lbl: "DeepSeek", col: "#818cf8" },
    { id: "Other", lbl: "기타 오픈·신흥", col: "#f59e0b" },
  ];

  const commandBarHTML = `
    <section class="bm2-glass bm2-cmd-bar">
      <div class="bm2-kpi-strip">
        <div class="bm2-kpi-item">
          <div class="bm2-kpi-left"><span class="bm2-kpi-lbl">3대 종합 1위</span><span class="bm2-kpi-name">${escapeHTML(compTop?.model || "—")}</span></div>
          <span class="bm2-kpi-val">${compTop ? `${f1(compTop.composite_score)}점` : "—"}</span>
        </div>
        <div class="bm2-kpi-item">
          <div class="bm2-kpi-left"><span class="bm2-kpi-lbl">코딩 종합 1위</span><span class="bm2-kpi-name">${escapeHTML(codeTop?.model || "—")}</span></div>
          <span class="bm2-kpi-val is-mint">${codeTop ? `${f1(codeTop.coding_composite_score)}점` : "—"}</span>
        </div>
        <div class="bm2-kpi-item">
          <div class="bm2-kpi-left"><span class="bm2-kpi-lbl">가성비 1위 (상위 50%)</span><span class="bm2-kpi-name">${escapeHTML(cheapTop?.model || "—")}</span></div>
          <span class="bm2-kpi-val is-mint">${cheapTop ? `$${f2(cheapTop.pricing_in_1m)}/$${f2(cheapTop.pricing_out_1m)}` : "—"}</span>
        </div>
        <div class="bm2-kpi-item">
          <div class="bm2-kpi-left"><span class="bm2-kpi-lbl">3곳 평균 점유율 1위</span><span class="bm2-kpi-name">${escapeHTML(sTop?.name || "—")}</span></div>
          <span class="bm2-kpi-val">${sTop ? `${Number(sTop.share_pct).toFixed(1)}%` : "—"}</span>
        </div>
      </div>

      <div class="bm2-ctrl-row">
        <div class="bm2-ctrl-left">
          <div class="bm2-seg is-nav" id="bm-tabs" role="tablist" aria-label="벤치마크 보기 선택">
            <button type="button" role="tab" id="tab-bench" data-tab="bench" data-focus-key="tab-bench" aria-selected="${activeTab === "bench"}">모델 성능 콕핏</button>
            <button type="button" role="tab" id="tab-share" data-tab="share" data-focus-key="tab-share" aria-selected="${activeTab === "share"}">시장 점유율</button>
            <button type="button" role="tab" id="tab-compare" data-tab="compare" data-focus-key="tab-compare" aria-selected="${activeTab === "compare"}">1:1 모델 비교 (${pinnedModels.length})</button>
          </div>
          <button type="button" class="bm2-fresh-btn" data-bm-open-sources title="검증된 공식 출처 및 최신성 게이트 확인">✓ ${sources.length}개 출처 검증됨 ▾</button>
        </div>

        <div class="bm2-ctrl-right" ${activeTab !== "bench" ? "hidden" : ""}>
          <div class="bm2-seg" role="group" aria-label="분야 필터">
            <button type="button" data-domain-filter="all" data-focus-key="domain-all" aria-pressed="${STATE.benchmarkDomainFilter === "all"}">전체 ${models.length}</button>
            <button type="button" data-domain-filter="coding" data-focus-key="domain-coding" aria-pressed="${STATE.benchmarkDomainFilter === "coding"}">코딩</button>
            <button type="button" data-domain-filter="reasoning" data-focus-key="domain-reasoning" aria-pressed="${STATE.benchmarkDomainFilter === "reasoning"}">추론·과학</button>
            <button type="button" data-domain-filter="open" data-focus-key="domain-open" aria-pressed="${STATE.benchmarkDomainFilter === "open"}">오픈웨이트</button>
          </div>
          <div class="bm2-vendor-pills">
            ${vendorOpts
              .map(
                (v) => `<button type="button" class="bm2-vpill" data-bm-vendor="${v.id}" aria-pressed="${STATE.benchmarkVendor === v.id}">${v.col ? `<i style="background:${v.col}"></i>` : ""}${v.lbl}</button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    </section>`;

  // VIEW 1: MODEL PERFORMANCE COCKPIT
  const ranked = [...filtered].sort((a, b) => Number(b[metricKey] ?? -Infinity) - Number(a[metricKey] ?? -Infinity));
  const rankVals = ranked.map((m) => Number(m[metricKey])).filter(Number.isFinite);
  const rMin = rankVals.length ? Math.min(...rankVals) : 0;
  const rMax = rankVals.length ? Math.max(...rankVals) : 100;

  const rankRowsHTML = ranked
    .map((m, idx) => {
      const val = Number(m[metricKey]);
      const pct = !Number.isFinite(val) || rMax === rMin ? 100 : 18 + 82 * ((val - rMin) / (rMax - rMin));
      const isSel = m.model === STATE.benchmarkSelected;
      const isPin = STATE.benchmarkPinned.includes(m.model);
      const col = getProviderColor(m.provider);
      return `
        <div class="bm2-rrow ${isSel ? "is-active" : ""}" data-bm-select="${escapeHTML(m.model)}" role="button" tabindex="0">
          <span class="bm2-rrow-idx">${idx + 1}</span>
          <span class="bm2-rrow-name"><i class="bm2-dot" style="background:${col}"></i><span class="bm2-rrow-txt">${escapeHTML(m.model)}</span></span>
          <div class="bm2-bar-bg"><div class="bm2-bar-fg" style="width:${pct.toFixed(1)}%;background:${col}"></div></div>
          <span class="bm2-rrow-val">${METRIC_INFO[metricKey].fmt(m[metricKey])}</span>
          <span class="bm2-rrow-price">$${blendedPrice(m).toFixed(2)}</span>
          <button type="button" class="bm2-pin-btn ${isPin ? "is-pinned" : ""}" data-bm-pin="${escapeHTML(m.model)}" title="1:1 비교에 추가/제거">${isPin ? "✓" : "+"}</button>
        </div>`;
    })
    .join("");

  const inspectorHTML = selectedModelObj
    ? `
      <div class="bm2-inspector-grid">
        ${buildRadarSVG(models, [selectedModelObj], false)}
        <div class="bm2-insp-meta">
          <div class="bm2-insp-head">
            <div style="min-width:0">
              <div class="bm2-insp-model">${escapeHTML(selectedModelObj.model)}${selectedModelObj.badge_type === "open-weights" ? `<span class="bm2-open-tag">오픈</span>` : ""}</div>
              <div class="bm2-sub">${escapeHTML(selectedModelObj.provider)} · ${fCtx(selectedModelObj.context_window)} · 점선=${models.length}종 평균</div>
            </div>
            <button type="button" class="bm2-detail-btn" data-bm-modal="${escapeHTML(selectedModelObj.model)}">8지표 상세 ↗</button>
          </div>
          <div class="bm2-insp-metrics">
            <div class="bm2-im-box"><small>3대 종합 / 코딩</small><strong>${f1(selectedModelObj.composite_score)} / ${f1(selectedModelObj.coding_composite_score)}</strong></div>
            <div class="bm2-im-box"><small>LMArena / 코딩 Elo</small><strong>${fInt(selectedModelObj.arena_elo)} / ${fInt(selectedModelObj.arena_coding_elo)}</strong></div>
            <div class="bm2-im-box"><small>AA 지능 / LiveBench</small><strong>${f1(selectedModelObj.aa_intelligence)} / ${f1(selectedModelObj.livebench_score)}</strong></div>
            <div class="bm2-im-box"><small>입력 / 출력 ($/1M)</small><strong>$${f2(selectedModelObj.pricing_in_1m)} / $${f2(selectedModelObj.pricing_out_1m)}</strong></div>
          </div>
        </div>
      </div>`
    : "";

  // Full Sortable Spec Table
  const sortKey = SORT_TO_KEY[STATE.benchmarkSort] || "composite_score";
  const tableModels = [...filtered].sort((a, b) =>
    STATE.benchmarkSort === "price" ? blendedPrice(a) - blendedPrice(b) : Number(b[sortKey] ?? -Infinity) - Number(a[sortKey] ?? -Infinity)
  );
  const bestOf = (k) => Math.max(...filtered.map((m) => Number(m[k] ?? -Infinity)));
  const minP = Math.min(...filtered.map(blendedPrice));

  const tableRowsHTML = tableModels
    .map(
      (m, i) => `
      <tr class="${m.model === STATE.benchmarkSelected ? "is-active" : ""}" data-bm-select="${escapeHTML(m.model)}">
        <td class="num">${i + 1}</td>
        <td>
          <span class="bm2-dot" style="display:inline-block;margin-right:7px;background:${getProviderColor(m.provider)}"></span>
          <strong>${escapeHTML(m.model)}</strong>${m.badge_type === "open-weights" ? `<span class="bm2-open-tag">오픈</span>` : ""}
          <span class="bm2-tbl-prov">${escapeHTML(m.provider)}</span>
        </td>
        <td class="num ${m.composite_score === bestOf("composite_score") ? "is-best" : ""}">${f1(m.composite_score)}</td>
        <td class="num ${m.coding_composite_score === bestOf("coding_composite_score") ? "is-best" : ""}">${f1(m.coding_composite_score)}</td>
        <td class="num ${m.arena_elo === bestOf("arena_elo") ? "is-best" : ""}">${fInt(m.arena_elo)}</td>
        <td class="num ${m.aa_intelligence === bestOf("aa_intelligence") ? "is-best" : ""}">${f1(m.aa_intelligence)}</td>
        <td class="num ${m.livebench_score === bestOf("livebench_score") ? "is-best" : ""}">${f1(m.livebench_score)}</td>
        <td class="num ${m.gpqa_diamond === bestOf("gpqa_diamond") ? "is-best" : ""}">${m.gpqa_diamond != null ? `${f1(m.gpqa_diamond)}%` : "—"}</td>
        <td class="num ${blendedPrice(m) === minP ? "is-best" : ""}">$${f2(m.pricing_in_1m)} / $${f2(m.pricing_out_1m)}</td>
        <td class="num">${fCtx(m.context_window)}</td>
        <td class="num"><button type="button" class="bm2-tbl-detail" data-bm-modal="${escapeHTML(m.model)}">상세</button></td>
      </tr>`
    )
    .join("");

  const benchPanelHTML = `
    <section id="bm-bench" class="bm2-view" role="tabpanel" aria-labelledby="tab-bench" ${activeTab !== "bench" ? "hidden" : ""}>
      <div class="bm2-cockpit">
        <article class="bm2-glass bm2-panel">
          <div class="bm2-panel-head">
            <div>
              <h2 class="bm2-title">성능 vs 비용 가성비 매트릭스 (파레토 프론티어)</h2>
              <p class="bm2-sub">버블이나 우측 순위 행을 클릭하면 매트릭스·순위·5축 레이더가 실시간 동기화됩니다</p>
            </div>
            <div class="bm2-seg" role="group" aria-label="Y축 지표 선택">
              <button type="button" data-bm-metric="composite_score" aria-pressed="${metricKey === "composite_score"}">3대 종합</button>
              <button type="button" data-bm-metric="coding_composite_score" aria-pressed="${metricKey === "coding_composite_score"}">코딩 종합</button>
              <button type="button" data-bm-metric="arena_elo" aria-pressed="${metricKey === "arena_elo"}">LMArena</button>
              <button type="button" data-bm-metric="gpqa_diamond" aria-pressed="${metricKey === "gpqa_diamond"}">GPQA</button>
            </div>
          </div>
          <div class="bm2-scatter-wrap">
            ${buildParetoScatterSVG(filtered, metricKey, STATE.benchmarkSelected)}
          </div>
          <div class="bm2-scatter-foot">
            <span class="bm2-pareto-legend"><i class="bm2-pareto-swatch"></i>파레토 효율선 (가격대별 최고 성능 모델 연결)</span>
            <span>X축: 혼합 단가 ($/1M · 입력3:출력1 로그)</span>
          </div>
        </article>

        <div class="bm2-right-stack">
          <article class="bm2-glass bm2-panel" style="flex:1">
            <div class="bm2-panel-head">
              <div>
                <h2 class="bm2-title">실시간 순위 차트 · ${METRIC_INFO[metricKey].label}</h2>
                <p class="bm2-sub">행 클릭 → 좌측·하단 동기화 · + 버튼으로 1:1 비교 고정</p>
              </div>
              <span class="bm2-mono bm2-sub">${ranked.length}종</span>
            </div>
            <div class="bm2-rank-list">${rankRowsHTML}</div>
          </article>

          <article class="bm2-glass bm2-panel">
            ${inspectorHTML}
          </article>
        </div>
      </div>

      <article class="bm2-glass bm2-panel">
        <div class="bm2-panel-head">
          <div>
            <h2 class="bm2-title">전체 세부 스펙 비교표 (${tableModels.length}종 · 열 헤더 클릭 정렬)</h2>
            <p class="bm2-sub">LMArena · Artificial Analysis · LiveBench · GPQA Diamond · OpenRouter 실시간 단가</p>
          </div>
          <button type="button" class="bm2-pill-btn" data-bm-toggle-table>${STATE.benchmarkTableOpen ? "상세 표 접기 ▴" : "상세 표 펼치기 ▾"}</button>
        </div>
        <div class="bm2-tbl-wrap" ${STATE.benchmarkTableOpen ? "" : "hidden"}>
          <table class="bm2-tbl" id="bm-bench-table">
            <thead>
              <tr>
                <th class="num">#</th>
                <th>모델</th>
                <th class="num ${STATE.benchmarkSort === "composite" ? "is-sorted" : ""}" data-sort="composite">3대 종합</th>
                <th class="num ${STATE.benchmarkSort === "coding" ? "is-sorted" : ""}" data-sort="coding">코딩 종합</th>
                <th class="num ${STATE.benchmarkSort === "arena" ? "is-sorted" : ""}" data-sort="arena">LMArena</th>
                <th class="num ${STATE.benchmarkSort === "aa" ? "is-sorted" : ""}" data-sort="aa">AA 지능</th>
                <th class="num ${STATE.benchmarkSort === "livebench" ? "is-sorted" : ""}" data-sort="livebench">LiveBench</th>
                <th class="num ${STATE.benchmarkSort === "gpqa" ? "is-sorted" : ""}" data-sort="gpqa">GPQA</th>
                <th class="num ${STATE.benchmarkSort === "price" ? "is-sorted" : ""}" data-sort="price">입력 / 출력 ($/1M)</th>
                <th class="num">컨텍스트</th>
                <th class="num">지표</th>
              </tr>
            </thead>
            <tbody>${tableRowsHTML}</tbody>
          </table>
        </div>
      </article>
    </section>`;

  // VIEW 2: MARKET SHARE DUAL VIEW
  const ch = STATE.benchmarkShareChannel || "share_pct";
  const sortedShares = [...shares].sort((a, b) => getShareChannelValue(b, ch) - getShareChannelValue(a, ch));
  const chNames = {
    share_pct: "3곳 종합 평균",
    similarweb_visit: "Similarweb 웹 방문",
    trakkr_referral: "Trakkr AI 리퍼럴",
    openrouter_api: "OpenRouter 개발자 API",
  };

  const shareRowsHTML = sortedShares
    .map((s, idx) => {
      const bd = s.sources_breakdown || {};
      const refVal = Number(bd.trakkr_referral ?? bd.statcounter_referral ?? 0);
      const webVal = Number(bd.similarweb_visit ?? 0);
      const apiVal = Number(bd.openrouter_api ?? 0);
      const val = getShareChannelValue(s, ch);
      const mom = s.mom_change;
      const momHtml =
        mom == null || Math.abs(mom) < 0.01
          ? `<span class="bm2-mono bm2-sub">—</span>`
          : `<span class="bm2-mono" style="font-size:12px;font-weight:700;color:${mom > 0 ? "var(--mint)" : "var(--muted)"}">${mom > 0 ? "▲" : "▼"} ${Math.abs(mom).toFixed(1)}%p</span>`;
      return `
        <div class="bm2-sitem ${s.name === STATE.benchmarkSelectedShare ? "is-active" : ""}" data-bm-share-select="${escapeHTML(s.name)}" role="button" tabindex="0">
          <span class="bm2-mono bm2-sub" style="font-weight:700">${idx + 1}</span>
          <div style="min-width:0">
            <a href="https://${escapeHTML(s.domain || "")}" target="_blank" rel="noopener noreferrer" class="bm2-sname">${escapeHTML(s.name)}</a>
            <div class="bm2-sub">${escapeHTML(s.provider || "")}</div>
          </div>
          <div class="bm2-sbars">
            <div class="bm2-schan"><span>웹</span><div class="bm2-mini-track"><div class="bm2-mini-fill" style="width:${Math.min(100, webVal)}%;background:#10a37f"></div></div><span class="bm2-mono">${webVal.toFixed(1)}%</span></div>
            <div class="bm2-schan"><span>리퍼럴</span><div class="bm2-mini-track"><div class="bm2-mini-fill" style="width:${Math.min(100, refVal)}%;background:#f59e0b"></div></div><span class="bm2-mono">${refVal.toFixed(1)}%</span></div>
            <div class="bm2-schan"><span>API</span><div class="bm2-mini-track"><div class="bm2-mini-fill" style="width:${Math.min(100, apiVal * 3.2)}%;background:#8b5cf6"></div></div><span class="bm2-mono">${apiVal.toFixed(1)}%</span></div>
          </div>
          <strong class="bm2-mono" style="text-align:right;font-size:14px">${val.toFixed(1)}%</strong>
          <div style="text-align:right">${momHtml}</div>
        </div>`;
    })
    .join("");

  const sharePanelHTML = `
    <section id="bm-share" class="bm2-view" role="tabpanel" aria-labelledby="tab-share" ${activeTab !== "share" ? "hidden" : ""}>
      <div class="bm2-share-cockpit">
        <article class="bm2-glass bm2-panel">
          <div class="bm2-panel-head">
            <div>
              <h2 class="bm2-title">채널별 점유율 구성 (도넛 차트)</h2>
              <p class="bm2-sub">웹·리퍼럴·개발자 API 채널을 전환해 서비스별 강점을 비교하세요</p>
            </div>
          </div>
          <div class="bm2-seg" style="align-self:flex-start">
            <button type="button" data-bm-chan="share_pct" aria-pressed="${ch === "share_pct"}">3곳 평균</button>
            <button type="button" data-bm-chan="similarweb_visit" aria-pressed="${ch === "similarweb_visit"}">웹 방문</button>
            <button type="button" data-bm-chan="trakkr_referral" aria-pressed="${ch === "trakkr_referral"}">AI 리퍼럴</button>
            <button type="button" data-bm-chan="openrouter_api" aria-pressed="${ch === "openrouter_api"}">개발자 API</button>
          </div>
          <div class="bm2-donut-wrap">
            ${buildDonutSVG(shares, ch, STATE.benchmarkSelectedShare)}
            <div class="bm2-sub" style="text-align:center">
              <strong>${chNames[ch]}</strong> 기준 · 1위 <strong>${escapeHTML(sortedShares[0]?.name || "—")} (${sortedShares[0] ? getShareChannelValue(sortedShares[0], ch).toFixed(1) : "0"}%)</strong>
            </div>
          </div>
        </article>

        <article class="bm2-glass bm2-panel">
          <div class="bm2-panel-head">
            <div>
              <h2 class="bm2-title">AI 서비스 3대 출처 세부 비교 (웹 · 리퍼럴 · API)</h2>
              <p class="bm2-sub">행을 클릭하면 좌측 도넛 중앙에 해당 서비스 수치가 강조됩니다</p>
            </div>
            <span class="bm2-mono bm2-sub">▲▼ 전월 대비 %p</span>
          </div>
          <div class="bm2-share-list">${shareRowsHTML}</div>
        </article>
      </div>
    </section>`;

  // VIEW 3: 1:1 MODEL COMPARE + COST SIMULATOR
  const compareSelectsHTML = [0, 1, 2]
    .map((slot) => {
      const cur = pinnedModels[slot]?.model || "";
      return `
        <select class="bm2-select" data-bm-cmp-slot="${slot}" aria-label="비교 모델 ${slot + 1}">
          ${slot === 2 ? `<option value="">(3번째 모델 선택 안 함)</option>` : ""}
          ${models.map((m) => `<option value="${escapeHTML(m.model)}" ${m.model === cur ? "selected" : ""}>${escapeHTML(m.model)} (${escapeHTML(m.provider)})</option>`).join("")}
        </select>`;
    })
    .join("");

  const comparePanelHTML = `
    <section id="bm-compare" class="bm2-view" role="tabpanel" aria-labelledby="tab-compare" ${activeTab !== "compare" ? "hidden" : ""}>
      <article class="bm2-glass bm2-panel">
        <div class="bm2-panel-head">
          <div>
            <h2 class="bm2-title">최대 3개 모델 1:1 성능 레이더 & 월간 비용 시뮬레이터</h2>
            <p class="bm2-sub">모델을 선택하거나 성능 콕핏에서 + 버튼으로 고정해 나란히 비교하세요</p>
          </div>
        </div>
        <div class="bm2-cmp-selects">${compareSelectsHTML}</div>
      </article>

      <div class="bm2-cmp-grid">
        <article class="bm2-glass bm2-panel" style="align-items:center;justify-content:center">
          <h2 class="bm2-title" style="align-self:flex-start">5축 오버레이 성능 레이더</h2>
          ${buildRadarSVG(models, pinnedModels, true)}
          <div class="bm2-cmp-legend">
            ${pinnedModels.map((m, i) => `<span><i style="background:${COMPARE_PALETTE[i % 3]}"></i>${escapeHTML(m.model)}</span>`).join("")}
          </div>
        </article>

        <article class="bm2-glass bm2-panel">
          <div class="bm2-panel-head">
            <h2 class="bm2-title">항목별 직접 비교 & 월간 API 비용 계산</h2>
            <span class="bm2-mono bm2-sub">입력 <strong id="bm2-cin-lbl">${STATE.benchmarkCostIn}M</strong> · 출력 <strong id="bm2-cout-lbl">${STATE.benchmarkCostOut}M</strong></span>
          </div>
          <div class="bm2-sliders">
            <label class="bm2-slider-lbl">월 입력 토큰 (M) <input type="range" id="bm2-cin" min="1" max="100" value="${STATE.benchmarkCostIn}" /></label>
            <label class="bm2-slider-lbl">월 출력 토큰 (M) <input type="range" id="bm2-cout" min="1" max="50" value="${STATE.benchmarkCostOut}" /></label>
          </div>
          <div class="bm2-cmp-bars" id="bm2-cmp-bars">${buildCompareBarsHTML(pinnedModels)}</div>
        </article>
      </div>
    </section>`;

  container.innerHTML = commandBarHTML + benchPanelHTML + sharePanelHTML + comparePanelHTML;
}

// Delegated Event Handlers
const bmContainer = document.getElementById("benchmarks-container");

bmContainer?.addEventListener("click", (e) => {
  if (e.target.closest("[data-bm-open-sources]")) {
    openBenchmarkSourcesModal();
    return;
  }

  const modalBtn = e.target.closest("[data-bm-modal]");
  if (modalBtn) {
    e.stopPropagation();
    openBenchmarkModelModal(modalBtn.dataset.bmModal);
    return;
  }

  const pinBtn = e.target.closest("[data-bm-pin]");
  if (pinBtn) {
    e.stopPropagation();
    const nm = pinBtn.dataset.bmPin;
    if (STATE.benchmarkPinned.includes(nm)) {
      if (STATE.benchmarkPinned.length > 2) {
        STATE.benchmarkPinned = STATE.benchmarkPinned.filter((x) => x !== nm);
      }
    } else {
      STATE.benchmarkPinned = [...STATE.benchmarkPinned.slice(-2), nm];
    }
    renderBenchmarks();
    return;
  }

  const selectEl = e.target.closest("[data-bm-select]");
  if (selectEl && !e.target.closest("a, button:not([data-bm-select])")) {
    STATE.benchmarkSelected = selectEl.dataset.bmSelect;
    renderBenchmarks();
    return;
  }

  const shareEl = e.target.closest("[data-bm-share-select]");
  if (shareEl && !e.target.closest("a")) {
    STATE.benchmarkSelectedShare = shareEl.dataset.bmShareSelect;
    renderBenchmarks();
    return;
  }

  const t = e.target.closest("[data-tab],[data-domain-filter],[data-bm-vendor],[data-bm-metric],[data-sort],[data-bm-chan],[data-bm-toggle-table]");
  if (!t) return;

  if (t.dataset.tab) {
    STATE.benchmarkTab = t.dataset.tab;
    renderBenchmarks();
    refocus(t.dataset.focusKey);
    return;
  }
  if (t.dataset.domainFilter) {
    STATE.benchmarkDomainFilter = t.dataset.domainFilter;
    if (t.dataset.domainFilter === "coding") {
      STATE.benchmarkSort = "coding";
      STATE.benchmarkMetric = "coding_composite_score";
    } else if (t.dataset.domainFilter === "reasoning") {
      STATE.benchmarkSort = "gpqa";
      STATE.benchmarkMetric = "gpqa_diamond";
    } else {
      STATE.benchmarkSort = "composite";
      STATE.benchmarkMetric = "composite_score";
    }
    renderBenchmarks();
    refocus(t.dataset.focusKey);
    return;
  }
  if (t.dataset.bmVendor) {
    STATE.benchmarkVendor = t.dataset.bmVendor;
    renderBenchmarks();
    return;
  }
  if (t.dataset.bmMetric) {
    STATE.benchmarkMetric = t.dataset.bmMetric;
    STATE.benchmarkSort = METRIC_INFO[t.dataset.bmMetric]?.id || "composite";
    renderBenchmarks();
    return;
  }
  if (t.dataset.sort) {
    STATE.benchmarkSort = t.dataset.sort;
    renderBenchmarks();
    return;
  }
  if (t.dataset.bmChan) {
    STATE.benchmarkShareChannel = t.dataset.bmChan;
    renderBenchmarks();
    return;
  }
  if (t.hasAttribute("data-bm-toggle-table")) {
    STATE.benchmarkTableOpen = !STATE.benchmarkTableOpen;
    renderBenchmarks();
  }
});

bmContainer?.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-bm-cmp-slot]");
  if (!sel) return;
  const idx = Number(sel.dataset.bmCmpSlot);
  const next = [...STATE.benchmarkPinned];
  if (sel.value) next[idx] = sel.value;
  else next.splice(idx, 1);
  STATE.benchmarkPinned = [...new Set(next.filter(Boolean))];
  renderBenchmarks();
});

bmContainer?.addEventListener("input", (e) => {
  if (e.target.id !== "bm2-cin" && e.target.id !== "bm2-cout") return;
  if (e.target.id === "bm2-cin") STATE.benchmarkCostIn = Number(e.target.value || 20);
  if (e.target.id === "bm2-cout") STATE.benchmarkCostOut = Number(e.target.value || 5);
  const inLbl = document.getElementById("bm2-cin-lbl");
  const outLbl = document.getElementById("bm2-cout-lbl");
  if (inLbl) inLbl.textContent = `${STATE.benchmarkCostIn}M`;
  if (outLbl) outLbl.textContent = `${STATE.benchmarkCostOut}M`;
  const barsEl = document.getElementById("bm2-cmp-bars");
  const models = STATE.data?.model_benchmarks || [];
  if (barsEl && models.length) {
    const picked = STATE.benchmarkPinned.map((nm) => models.find((m) => m.model === nm)).filter(Boolean);
    barsEl.innerHTML = buildCompareBarsHTML(picked);
  }
});

bmContainer?.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    const sel = e.target.closest("[data-bm-select]");
    if (sel) {
      e.preventDefault();
      STATE.benchmarkSelected = sel.dataset.bmSelect;
      renderBenchmarks();
    }
  }
});

document.getElementById("bm-scope-btn")?.addEventListener("click", () => {
  openBenchmarkScopeModal();
});

document.getElementById("modal-body")?.addEventListener("click", (e) => {
  if (e.target.closest("#bm-open-scope-from-src")) {
    openBenchmarkScopeModal();
  }
});

export { renderBenchmarks, openBenchmarkScopeModal, openBenchmarkModelModal };
