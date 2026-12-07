/**
 * site/src/pages/admin.js
 * AI Weekly Private Admin Analytics Dashboard
 * - Google Identity Services OAuth (analytics.readonly) -> GA4 Data API v1 실시간 조회
 * - 로컬 dev 서버 /__admin/metrics (.tmp/admin_analytics.json) 원클릭 로드
 * - JSON 파일 로컬 열기 + 내 브라우저 실시간 이벤트 로그 검증
 * - 모든 Access Token은 메모리에만 유지 (localStorage 저장 금지)
 */

import "../styles/admin.css";
import { escapeHTML } from "../shared/dom.js";
import { LOCAL_EVENTS_KEY, isSelfExcluded, setSelfExcluded } from "../shared/analytics.js";
import {
  GA4_API_BASE,
  sanitizePropertyId,
  buildGa4BatchRequest,
  normalizeGa4BatchResponse,
  createDemoSnapshot,
} from "../shared/ga4-adapter.js";

const CFG_KEY = "aiw-admin-ga4-cfg";
const THEME_KEY = "aiw-theme";
const GIS_SRC = "https://accounts.google.com/gsi/client";

const EVENT_LABELS = {
  page_view: "페이지 조회 (page_view)",
  page_view_enriched: "세션 진입 상세 (page_view_enriched)",
  outbound_click: "외부 원문·GitHub 클릭 (outbound_click)",
  card_open: "카드·상세 모달 열기 (card_open)",
  copy_command: "명령어·프롬프트 복사 (copy_command)",
  filter_use: "카테고리·필터 사용 (filter_use)",
  search_use: "검색어 입력 (search_use)",
  nav_click: "상단 탭 이동 (nav_click)",
  feature_use: "기능·테마·북마크 사용 (feature_use)",
  scroll_depth: "스크롤 완독 50%/90% (scroll_depth)",
  session_start: "세션 시작 (session_start)",
  first_visit: "최초 방문 (first_visit)",
  user_engagement: "활성 참여 (user_engagement)",
};

const state = {
  days: 14,
  accessToken: "",
  snapshot: null,
  hideExcludedLogs: false,
};

function readConfig() {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      propertyId: sanitizePropertyId(parsed.propertyId || ""),
      clientId: String(parsed.clientId || "").trim(),
    };
  } catch {
    return { propertyId: "", clientId: "" };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(
      CFG_KEY,
      JSON.stringify({
        propertyId: sanitizePropertyId(cfg.propertyId),
        clientId: String(cfg.clientId || "").trim(),
      })
    );
  } catch {
    // ignore
  }
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("ko-KR");
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}분 ${rem}초` : `${rem}초`;
}

function setStatus(kind, pillText, msgText) {
  const pill = document.getElementById("adm-source-pill");
  const msg = document.getElementById("adm-status-msg");
  if (pill) {
    pill.textContent = pillText;
    pill.className = "adm-source-pill";
    if (kind === "live") pill.classList.add("is-live");
    if (kind === "demo") pill.classList.add("is-demo");
  }
  if (msg) msg.textContent = msgText;
}

function renderKpis(summary, days) {
  const host = document.getElementById("adm-kpi-grid");
  if (!host) return;
  const s = summary || {};
  const cards = [
    { label: `활성 방문자 (${days}일)`, val: fmtNum(s.activeUsers), sub: `일평균 ${fmtNum(Math.round((s.activeUsers || 0) / Math.max(1, days)))}명` },
    { label: "총 세션", val: fmtNum(s.sessions), sub: `세션당 ${s.pagesPerSession || 0}페이지` },
    { label: "페이지뷰 (PV)", val: fmtNum(s.pageviews), sub: "전체 7개 공개 탭 합산" },
    { label: "클릭 · 기능 사용", val: fmtNum(s.totalClicks), sub: `전체 이벤트 ${fmtNum(s.totalEvents)}건` },
    { label: "평균 참여 시간", val: fmtDuration(s.avgEngagementSec), sub: "세션당 활성 체류" },
    { label: "클릭 참여율", val: s.pageviews > 0 ? `${((s.totalClicks / s.pageviews) * 100).toFixed(1)}%` : "0%", sub: "PV 대비 클릭·기능 이벤트" },
  ];

  host.innerHTML = cards
    .map(
      (c) => `
      <article class="adm-kpi-card">
        <span class="adm-kpi-label">${escapeHTML(c.label)}</span>
        <strong class="adm-kpi-val">${escapeHTML(c.val)}</strong>
        <span class="adm-kpi-sub">${escapeHTML(c.sub)}</span>
      </article>`
    )
    .join("");
}

function renderDailyChart(daily) {
  const host = document.getElementById("adm-chart-wrap");
  if (!host) return;
  if (!Array.isArray(daily) || daily.length === 0) {
    host.innerHTML = `<div class="adm-empty">표시할 일별 추이 데이터가 없습니다.</div>`;
    return;
  }

  const W = 900;
  const H = 220;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxPv = Math.max(1, ...daily.map((d) => d.pageviews));
  const maxUsers = Math.max(1, ...daily.map((d) => d.users));
  const maxEvents = Math.max(1, ...daily.map((d) => d.events));
  const stepX = plotW / daily.length;
  const barW = Math.max(6, Math.min(28, stepX * 0.56));

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = padT + plotH * (1 - ratio);
      const val = Math.round(maxPv * ratio);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3" />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="10" font-family="var(--font-mono)">${val}</text>
      `;
    })
    .join("");

  const bars = daily
    .map((d, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const bh = (d.pageviews / maxPv) * plotH;
      const y = padT + plotH - bh;
      const showLabel = daily.length <= 14 || i % Math.ceil(daily.length / 10) === 0 || i === daily.length - 1;
      const tip = `${d.date} | 방문자 ${fmtNum(d.users)} · PV ${fmtNum(d.pageviews)} · 이벤트 ${fmtNum(d.events)}`;
      return `
        <g>
          <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="3" fill="rgba(96, 165, 250, 0.65)">
            <title>${escapeHTML(tip)}</title>
          </rect>
          ${showLabel ? `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="var(--font-mono)">${escapeHTML(d.date.slice(5))}</text>` : ""}
        </g>
      `;
    })
    .join("");

  const userPts = daily
    .map((d, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const cy = padT + plotH - (d.users / maxUsers) * plotH * 0.92;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");

  const userDots = daily
    .map((d, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const cy = padT + plotH - (d.users / maxUsers) * plotH * 0.92;
      const tip = `${d.date} 방문자 ${fmtNum(d.users)}명 (세션 ${fmtNum(d.sessions)})`;
      return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.5" fill="#10b981" stroke="var(--card)" stroke-width="1.5"><title>${escapeHTML(tip)}</title></circle>`;
    })
    .join("");

  const eventPts = daily
    .map((d, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const cy = padT + plotH - (d.events / maxEvents) * plotH * 0.86;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");

  host.innerHTML = `
    <svg class="adm-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="일별 방문자, 페이지뷰 및 이벤트 추이 차트">
      ${gridLines}
      ${bars}
      <polyline fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3" stroke-linejoin="round" points="${eventPts}" />
      <polyline fill="none" stroke="#10b981" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${userPts}" />
      ${userDots}
    </svg>
  `;
}

function renderPagesTable(pages) {
  const tbody = document.querySelector("#adm-pages-table tbody");
  if (!tbody) return;
  if (!Array.isArray(pages) || pages.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="adm-empty">페이지 데이터가 없습니다.</td></tr>`;
    return;
  }
  tbody.innerHTML = pages
    .map(
      (p) => `
      <tr>
        <td class="adm-nowrap-cell">${escapeHTML(p.path)}</td>
        <td class="num">${fmtNum(p.users)}</td>
        <td class="num"><strong>${fmtNum(p.pageviews)}</strong></td>
        <td class="num">${fmtNum(p.events)}</td>
        <td class="num">${escapeHTML(fmtDuration(p.avgEngagementSec))}</td>
      </tr>`
    )
    .join("");
}

function renderEventsTable(events) {
  const tbody = document.querySelector("#adm-events-table tbody");
  if (!tbody) return;
  if (!Array.isArray(events) || events.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="adm-empty">이벤트 데이터가 없습니다.</td></tr>`;
    return;
  }
  const maxCount = Math.max(1, ...events.map((e) => e.count));
  tbody.innerHTML = events
    .map((e) => {
      const pct = Math.round((e.count / maxCount) * 100);
      const label = EVENT_LABELS[e.name] || e.name;
      return `
        <tr>
          <td>${escapeHTML(label)}</td>
          <td class="num"><strong>${fmtNum(e.count)}</strong></td>
          <td class="num">${fmtNum(e.users)}</td>
          <td><span class="adm-bar-track"><span class="adm-bar-fill" style="width:${pct}%"></span></span></td>
        </tr>`;
    })
    .join("");
}

function renderBarList(elId, items, nameKey, valKey, subSuffix = "") {
  const host = document.getElementById(elId);
  if (!host) return;
  if (!Array.isArray(items) || items.length === 0) {
    host.innerHTML = `<div class="adm-empty">데이터 없음</div>`;
    return;
  }
  const total = Math.max(1, items.reduce((s, it) => s + Number(it[valKey] || 0), 0));
  host.innerHTML = items
    .slice(0, 8)
    .map((it) => {
      const v = Number(it[valKey] || 0);
      const pct = Math.round((v / total) * 100);
      return `
        <div class="adm-bar-row">
          <div class="adm-bar-meta">
            <span class="adm-bar-name" title="${escapeHTML(it[nameKey])}">${escapeHTML(it[nameKey])}</span>
            <span class="adm-bar-count">${fmtNum(v)}${escapeHTML(subSuffix)} (${pct}%)</span>
          </div>
          <div class="adm-bar-wide"><span style="width:${Math.max(2, pct)}%"></span></div>
        </div>`;
    })
    .join("");
}

function showUnlinkedState(customMsg) {
  state.snapshot = null;
  const gate = document.getElementById("adm-connect-gate");
  const body = document.getElementById("adm-metrics-body");
  const banner = document.getElementById("adm-demo-banner");
  const exportBtn = document.getElementById("adm-export-btn");
  if (gate) gate.hidden = false;
  if (body) body.hidden = true;
  if (banner) banner.hidden = true;
  if (exportBtn) exportBtn.hidden = true;
  setStatus(
    "idle",
    "실제 데이터 미연결",
    customMsg || "아직 GA4 실제 데이터가 연결되지 않았습니다. Google 로그인 또는 로컬 스냅샷으로 본인만 실제 지표를 조회하세요."
  );
}

function renderSnapshot(snap) {
  state.snapshot = snap;
  const gate = document.getElementById("adm-connect-gate");
  const body = document.getElementById("adm-metrics-body");
  const banner = document.getElementById("adm-demo-banner");
  const exportBtn = document.getElementById("adm-export-btn");
  if (gate) gate.hidden = true;
  if (body) body.hidden = false;
  if (exportBtn) exportBtn.hidden = false;
  if (banner) banner.hidden = snap.source !== "demo";

  renderKpis(snap.summary, snap.days);
  renderDailyChart(snap.daily);
  renderPagesTable(snap.pages);
  renderEventsTable(snap.events);
  renderBarList("adm-referrers", snap.referrers, "source", "sessions", " 세션");
  renderBarList("adm-devices", snap.devices, "name", "users", "명");
  renderBarList("adm-countries", snap.countries, "name", "users", "명");

  const updated = snap.generatedAt ? new Date(snap.generatedAt).toLocaleString("ko-KR") : "-";
  if (snap.source === "demo") {
    setStatus("demo", "가상 샘플 (실제 아님)", `임의 생성된 샘플 UI 미리보기 중 (${snap.days}일) — 실제 트래픽이 아닙니다.`);
  } else {
    const label = snap.source === "local-cli" ? "LOCAL CLI 실측" : "LIVE GA4 실측";
    setStatus("live", label, `속성 ${snap.propertyId || "연결됨"} · 최근 ${snap.days}일 실측 데이터 · 기준 시각 ${updated}`);
  }
}

function renderLocalEvents() {
  const tbody = document.querySelector("#adm-local-events-table tbody");
  const summaryHost = document.getElementById("adm-local-summary");
  if (!tbody) return;
  let list = [];
  try {
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    list = raw ? JSON.parse(raw) : [];
  } catch {
    list = [];
  }
  const all = Array.isArray(list) ? list : [];
  const sentCount = all.filter((ev) => !ev.excluded).length;
  const excludedCount = all.length - sentCount;
  const visible = state.hideExcludedLogs ? all.filter((ev) => !ev.excluded) : all;

  if (summaryHost) {
    const modeBadge = isSelfExcluded()
      ? `<span class="adm-badge adm-badge-muted">현재 브라우저: GA4 수집 차단 중</span>`
      : `<span class="adm-badge adm-badge-sent">현재 브라우저: GA4 수집 활성</span>`;
    summaryHost.innerHTML = `
      ${modeBadge}
      <span class="adm-badge">전체 기록 ${fmtNum(all.length)}건</span>
      <span class="adm-badge adm-badge-sent">GA4 전송됨 ${fmtNum(sentCount)}건</span>
      <span class="adm-badge adm-badge-muted">제외됨 ${fmtNum(excludedCount)}건</span>
      ${state.hideExcludedLogs ? `<span class="adm-badge">표시 중 ${fmtNum(visible.length)}건 (제외 숨김)</span>` : ""}
    `;
  }

  if (visible.length === 0) {
    const emptyMsg = all.length > 0 && state.hideExcludedLogs
      ? "기록된 이벤트가 모두 '제외됨' 상태여서 숨겨졌습니다. ('제외 항목 숨기기'를 끄면 확인할 수 있습니다)"
      : "아직 기록된 브라우저 이벤트가 없습니다. 다른 탭(뉴스·트렌드·벤치마크 등)을 클릭한 뒤 새로고침해 보세요.";
    tbody.innerHTML = `<tr><td colspan="5" class="adm-empty">${escapeHTML(emptyMsg)}</td></tr>`;
    return;
  }
  tbody.innerHTML = visible
    .slice(0, 40)
    .map((ev) => {
      const time = ev.ts ? new Date(ev.ts).toLocaleTimeString("ko-KR") : "-";
      const paramsCopy = { ...(ev.params || {}) };
      delete paramsCopy.page_group;
      const summary = Object.entries(paramsCopy)
        .map(([k, v]) => `${k}=${String(v).slice(0, 40)}`)
        .join(" · ");
      const badge = ev.excluded
        ? `<span class="adm-badge adm-badge-muted">제외됨</span>`
        : `<span class="adm-badge adm-badge-sent">전송됨</span>`;
      return `
        <tr>
          <td class="num">${escapeHTML(time)}</td>
          <td><span class="adm-badge">${escapeHTML(ev.page_group || "-")}</span></td>
          <td class="adm-nowrap-cell">${escapeHTML(ev.event)}</td>
          <td class="adm-code-cell">${escapeHTML(summary || "-")}</td>
          <td>${badge}</td>
        </tr>`;
    })
    .join("");
}

function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Google Identity Services 스크립트 로드 실패")), { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Google Identity Services 스크립트 로드 실패"));
    document.head.appendChild(s);
  });
}

async function fetchLiveGa4(propertyId, accessToken, days) {
  setStatus("idle", "조회 중...", `GA4 Data API v1에서 최근 ${days}일 지표를 가져오는 중...`);
  const res = await fetch(`${GA4_API_BASE}/properties/${propertyId}:batchRunReports`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(buildGa4BatchRequest(days)),
  });
  const json = await res.json();
  if (!res.ok) {
    const detail = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401) state.accessToken = "";
    throw new Error(detail);
  }
  const snap = normalizeGa4BatchResponse(json, {
    source: "ga4-live",
    propertyId,
    days,
  });
  renderSnapshot(snap);
}

async function handleGoogleLogin() {
  const cfg = readConfig();
  if (!cfg.propertyId || !cfg.clientId) {
    openSettingsDialog();
    setStatus("idle", "설정 필요", "먼저 연동 설정에서 GA4 Property ID와 Google OAuth Web Client ID를 입력하세요.");
    return;
  }

  try {
    setStatus("idle", "인증 대기", "Google 계정 인증 창을 여는 중...");
    await loadGisScript();
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: cfg.clientId,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      callback: async (resp) => {
        if (resp.error || !resp.access_token) {
          setStatus("idle", "인증 실패", `Google 로그인 오류: ${resp.error_description || resp.error || "취소됨"}`);
          return;
        }
        state.accessToken = resp.access_token;
        try {
          await fetchLiveGa4(cfg.propertyId, state.accessToken, state.days);
        } catch (err) {
          setStatus("idle", "권한/조회 오류", `GA4 조회 실패: ${err.message}`);
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: state.accessToken ? "" : "consent" });
  } catch (err) {
    setStatus("idle", "로드 실패", err.message);
  }
}

function isLocalDevHost() {
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

async function tryLoadLocalDevSnapshot(silent = false) {
  if (!isLocalDevHost()) {
    if (!silent) {
      setStatus("idle", "로컬 전용", "로컬 스냅샷은 `npm run dev` 환경에서만 자동 로드됩니다. 프로덕션에서는 'JSON 열기' 또는 'Google 로그인'을 사용하세요.");
    }
    return false;
  }
  try {
    const res = await fetch("/__admin/metrics", { cache: "no-store" });
    if (!res.ok) {
      if (!silent) {
        setStatus("idle", "스냅샷 없음", "로컬 dev 서버에 .tmp/admin_analytics.json이 없습니다. 먼저 `npm run admin:fetch`를 실행하세요.");
      }
      return false;
    }
    const json = await res.json();
    if (!json || json.exists === false || !json.summary) {
      if (!silent) {
        setStatus("idle", "스냅샷 없음", "로컬 dev 서버에 .tmp/admin_analytics.json이 없습니다. 먼저 `npm run admin:fetch`를 실행하세요.");
      }
      return false;
    }
    renderSnapshot(json);
    return true;
  } catch {
    if (!silent) {
      setStatus("idle", "로컬 전용", "로컬 스냅샷은 `npm run dev` 환경에서만 자동 로드됩니다. 프로덕션에서는 'JSON 열기' 또는 'Google 로그인'을 사용하세요.");
    }
    return false;
  }
}

function openSettingsDialog() {
  const dlg = document.getElementById("adm-settings-dialog");
  const cfg = readConfig();
  const propInput = document.getElementById("cfg-property-id");
  const clientInput = document.getElementById("cfg-client-id");
  if (propInput) propInput.value = cfg.propertyId;
  if (clientInput) clientInput.value = cfg.clientId;
  if (dlg && typeof dlg.showModal === "function") dlg.showModal();
}

function initThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  });
}

function bindEvents() {
  document.querySelectorAll(".adm-range-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const days = Number(btn.dataset.days || 14);
      state.days = days;
      document.querySelectorAll(".adm-range-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      const cfg = readConfig();
      if (state.accessToken && cfg.propertyId) {
        try {
          await fetchLiveGa4(cfg.propertyId, state.accessToken, days);
        } catch (err) {
          setStatus("idle", "조회 오류", err.message);
        }
      } else if (state.snapshot?.source === "demo") {
        renderSnapshot(createDemoSnapshot(days));
      }
    });
  });

  document.getElementById("adm-google-login")?.addEventListener("click", handleGoogleLogin);
  document.getElementById("adm-gate-login")?.addEventListener("click", handleGoogleLogin);
  document.getElementById("adm-load-local")?.addEventListener("click", () => tryLoadLocalDevSnapshot(false));
  document.getElementById("adm-gate-local")?.addEventListener("click", () => tryLoadLocalDevSnapshot(false));
  document.getElementById("adm-open-settings")?.addEventListener("click", openSettingsDialog);
  document.getElementById("adm-gate-settings")?.addEventListener("click", openSettingsDialog);
  document.getElementById("adm-exit-demo-btn")?.addEventListener("click", () => showUnlinkedState());
  document.getElementById("adm-settings-close")?.addEventListener("click", () => {
    document.getElementById("adm-settings-dialog")?.close();
  });

  document.getElementById("adm-settings-form")?.addEventListener("submit", () => {
    const propertyId = document.getElementById("cfg-property-id")?.value || "";
    const clientId = document.getElementById("cfg-client-id")?.value || "";
    saveConfig({ propertyId, clientId });
    setStatus("idle", "설정 저장됨", "설정이 브라우저에 저장되었습니다. 'Google 로그인 (Live GA4)' 버튼을 눌러 실시간 데이터를 조회하세요.");
  });

  document.getElementById("adm-settings-clear")?.addEventListener("click", () => {
    try {
      localStorage.removeItem(CFG_KEY);
    } catch {
      // ignore
    }
    state.accessToken = "";
    const propInput = document.getElementById("cfg-property-id");
    const clientInput = document.getElementById("cfg-client-id");
    if (propInput) propInput.value = "";
    if (clientInput) clientInput.value = "";
    setStatus("idle", "초기화됨", "브라우저에 저장된 GA4 연동 설정을 삭제했습니다.");
  });

  const excludeCheckbox = document.getElementById("adm-exclude-me");
  const hideExcludedCheckbox = document.getElementById("adm-hide-excluded-logs");
  if (excludeCheckbox) {
    excludeCheckbox.checked = isSelfExcluded();
    excludeCheckbox.addEventListener("change", () => {
      const on = excludeCheckbox.checked;
      setSelfExcluded(on);
      if (hideExcludedCheckbox) {
        hideExcludedCheckbox.checked = on;
        state.hideExcludedLogs = on;
      }
      renderLocalEvents();
      const note = on
        ? "내 방문 GA4 제외 ON — 지금부터 이 브라우저의 방문·클릭은 GA4로 전송되지 않습니다 (과거 GA4 누적 수치는 소급 차감되지 않음)."
        : "내 방문 GA4 제외 OFF — 이 브라우저의 방문·클릭도 GA4에 정상 전송됩니다.";
      setStatus(state.snapshot?.source === "demo" ? "demo" : state.snapshot ? "live" : "idle", on ? "내 방문 차단 중" : "수집 활성", note);
    });
  }

  if (hideExcludedCheckbox) {
    state.hideExcludedLogs = isSelfExcluded();
    hideExcludedCheckbox.checked = state.hideExcludedLogs;
    hideExcludedCheckbox.addEventListener("change", () => {
      state.hideExcludedLogs = hideExcludedCheckbox.checked;
      renderLocalEvents();
    });
  }

  document.getElementById("adm-demo-btn")?.addEventListener("click", () => {
    renderSnapshot(createDemoSnapshot(state.days));
  });

  document.getElementById("adm-export-btn")?.addEventListener("click", () => {
    if (!state.snapshot) return;
    const blob = new Blob([JSON.stringify(state.snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-weekly-admin-${state.snapshot.days || 14}d.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("adm-file-input")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.summary || !Array.isArray(parsed.daily)) {
        throw new Error("올바른 AI Weekly 애널리틱스 스냅샷 JSON 형식이 아닙니다.");
      }
      renderSnapshot(parsed);
    } catch (err) {
      setStatus("idle", "파일 오류", err.message);
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("adm-refresh-local-events")?.addEventListener("click", renderLocalEvents);
  document.getElementById("adm-clear-local-events")?.addEventListener("click", () => {
    try {
      localStorage.removeItem(LOCAL_EVENTS_KEY);
    } catch {
      // ignore
    }
    renderLocalEvents();
  });

  window.addEventListener("storage", (e) => {
    if (e.key === LOCAL_EVENTS_KEY) renderLocalEvents();
  });
}

async function boot() {
  initThemeToggle();
  bindEvents();
  renderLocalEvents();

  const loadedLocal = await tryLoadLocalDevSnapshot(true);
  if (!loadedLocal) {
    showUnlinkedState();
  }
}

boot();
