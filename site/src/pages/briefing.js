import "../styles/briefing.css";
import { escapeHTML, sizedAvatarUrl, initAvatarFallback, closeModal } from "../shared/dom.js";
import { initAnalytics } from "../shared/analytics.js";

initAvatarFallback();
initAnalytics("briefing");

const PROVIDER_COLORS = {
  Anthropic: "#e58262",
  OpenAI: "#34d399",
  Google: "#60a5fa",
  DeepSeek: "#818cf8",
  xAI: "#f59e0b",
  Alibaba: "#38bdf8",
  Meta: "#a78bfa",
};

const NEWS_BOOKMARKS_KEY = "aiw-news-bookmarks";
const PLUGIN_BOOKMARKS_KEY = "aiw-plugin-bookmarks";
const EXTRA_SAVED_KEY = "aiw-briefing-saved";
const LAST_SEEN_KEY = "aiw-briefing-last-seen";
const MAX_SOURCE_SKEW_DAYS = 7;

const EXPECTED_NEWS_SOURCES = [
  { id: "geeknews", label: "GeekNews" },
  { id: "hackernews", label: "Hacker News" },
  { id: "aitimes", label: "AI타임스" },
  { id: "reddit", label: "Reddit" },
  { id: "bluesky", label: "Bluesky" },
  { id: "x", label: "X" },
  { id: "threads", label: "Threads" },
  { id: "instagram", label: "Instagram" },
  { id: "hfpapers", label: "HF Daily Papers" },
  { id: "github", label: "GitHub" },
];

const ENTITY_RULES = [
  { key: "GPT-6.3 Astra", test: /gpt-?6\.3|아스트라|astra/i },
  { key: "Claude Fable", test: /claude\s*fable|fable\s*5/i },
  { key: "Claude Opus", test: /claude\s*opus|opus\s*5/i },
  { key: "Claude Code", test: /claude\s*code|클로드\s*코드|claude-code|클로드\s*모드/i },
  { key: "Gemini", test: /gemini|제미나이/i },
  { key: "DeepSeek", test: /deepseek|딥시크/i },
  { key: "Bun 1.5", test: /bun\s*1\.5|aot/i },
  { key: "오픈웨이트", test: /오픈웨이트|open-weight|nemotron|hydra\s*1/i },
  { key: "Evals", test: /\bevals?\b|평가\s*\(|벤치마크/i },
  { key: "영상 생성", test: /muse\s*video|explainer-video|opentv|영상\s*생성|비디오/i },
];

const state = {
  newsAll: [],
  newsMeta: null,
  pluginsRising: [],
  pluginsClassic: [],
  pluginsMeta: null,
  starsTop: [],
  starsMeta: { activeCount: 0, goneCount: 0, usedFallback: false, updatedDate: "" },
  modelsAll: [],
  modelsQuad: [],
  shares: [],
  shareSources: [],
  socialAll: [],
  socialMeta: null,
  activeModel: null,
  inTokensM: 20,
  outTokensM: 5,
  density: "l0",
  quadView: typeof window !== "undefined" && window.innerWidth <= 640 ? "list" : "chart",
  onlyNew: false,
  newsExpanded: false,
  sortCol: "coding_composite_score",
  sortDir: "desc",
  lastSeenIds: new Set(),
  newIds: new Set(),
  cmdResults: [],
  cmdIdx: 0,
  lastFocus: null,
};

function safeUrl(url) {
  const raw = String(url || "").trim();
  return /^https?:\/\//i.test(raw) ? raw : "#";
}

function safeAvatar(url, size = 64) {
  const raw = String(url || "").trim();
  if (!/^https?:\/\//i.test(raw)) return "claude-avatar.svg";
  return sizedAvatarUrl(raw, size);
}

function safeCssColor(color, fallback = "#60a5fa") {
  const raw = String(color || "").trim();
  if (/^#[0-9a-f]{3,8}$/i.test(raw)) return raw;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/i.test(raw)) return raw;
  if (/^var\(--[a-z0-9-]+\)$/i.test(raw)) return raw;
  return fallback;
}

function safeRepoId(id) {
  const raw = String(id || "").trim();
  return /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(raw) ? raw : "";
}

function formatNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "—";
}

function formatInline(text) {
  return escapeHTML(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, '<code class="bf3-inline-code">$1</code>');
}

function parseBulletPoints(newsItem) {
  const raw = String(newsItem?.summary_ko || "").trim();
  const lines = raw
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  if (lines.length >= 2) return lines.slice(0, 3);
  const sentences = raw
    .split(/(?<=[.!?다])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length) return sentences.slice(0, 3);
  return [newsItem?.headline || newsItem?.title_ko || "상세 내용은 원문에서 확인할 수 있습니다."];
}

function shortSignalLabel(item) {
  const raw = String(item?.signal_name || item?.category_name || "핵심 신호").trim();
  return raw.split("·")[0].trim() || "핵심 신호";
}

function resolveVerifiedCli(item) {
  const hint = String(item?.install_hint || "").trim();
  if (!hint || /readme\s*참고/i.test(hint)) return "";
  return /^(npx|npm|pnpm|yarn|bun|git|claude|uv|uvx|pip|brew|curl|docker|cargo)\b/i.test(hint) ? hint : "";
}

function cleanSocialSummary(text) {
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/댓글에|DM으로|보내드릴|Editor\s*[・·]/i.test(line))
    .slice(0, 2)
    .join(" ");
}

function extractEntities(text) {
  const hay = String(text || "");
  return ENTITY_RULES.filter((r) => r.test.test(hay)).map((r) => r.key).slice(0, 3);
}

function daysBetween(dateA, dateB) {
  const a = Date.parse(dateA);
  const b = Date.parse(dateB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round(Math.abs(a - b) / 86400000);
}

function showToast(msg) {
  const el = document.getElementById("bf-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("is-on");
  clearTimeout(window.__bfToastTimer);
  window.__bfToastTimer = setTimeout(() => el.classList.remove("is-on"), 1800);
}

function syncThemeUi() {
  const cur = document.documentElement.dataset.theme || "dark";
  const btn = document.getElementById("theme-toggle");
  if (btn) btn.textContent = cur === "dark" ? "라이트" : "다크";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.content = cur === "dark" ? "#08090c" : "#f4f5f9";
  });
}

function bindThemeToggle() {
  syncThemeUi();
  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    const cur = document.documentElement.dataset.theme || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("aiw-theme", next); } catch {}
    syncThemeUi();
    renderQuadrant();
  });
}

/* Unified bookmarks synced with existing news & plugin keys */
function readSet(key) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function writeSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {}
}

function readExtraSaved() {
  try {
    const arr = JSON.parse(localStorage.getItem(EXTRA_SAVED_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeExtraSaved(arr) {
  try {
    localStorage.setItem(EXTRA_SAVED_KEY, JSON.stringify(arr.slice(0, 200)));
  } catch {}
}

function isItemSaved(type, id) {
  if (type === "news") return readSet(NEWS_BOOKMARKS_KEY).has(id);
  if (type === "plugin") return readSet(PLUGIN_BOOKMARKS_KEY).has(id);
  return readExtraSaved().some((x) => x.type === type && x.id === id);
}

function getAllSavedItems() {
  const out = [];
  for (const id of readSet(NEWS_BOOKMARKS_KEY)) {
    const n = state.newsAll.find((x) => x.id === id);
    out.push({ type: "news", id, title: n?.title_ko || n?.headline || id, url: safeUrl(n?.url) });
  }
  for (const id of readSet(PLUGIN_BOOKMARKS_KEY)) {
    const p = [...state.pluginsRising, ...state.pluginsClassic].find((x) => x.id === id);
    out.push({ type: "plugin", id, title: p?.title_ko || p?.name || id, url: safeUrl(p?.repo_url || p?.official_url) });
  }
  for (const x of readExtraSaved()) {
    out.push({ type: x.type, id: x.id, title: x.title || x.id, url: safeUrl(x.url) });
  }
  return out;
}

function updateSavedCount() {
  const el = document.getElementById("bf3-saved-count");
  if (el) el.textContent = String(getAllSavedItems().length);
}

function toggleSaveItem(type, id, fallbackMeta = {}) {
  if (type === "news") {
    const set = readSet(NEWS_BOOKMARKS_KEY);
    if (set.has(id)) {
      set.delete(id);
      showToast("저장함에서 제거했습니다.");
    } else {
      set.add(id);
      showToast("저장함에 추가했습니다.");
    }
    writeSet(NEWS_BOOKMARKS_KEY, set);
  } else if (type === "plugin") {
    const set = readSet(PLUGIN_BOOKMARKS_KEY);
    if (set.has(id)) {
      set.delete(id);
      showToast("저장함에서 제거했습니다.");
    } else {
      set.add(id);
      showToast("저장함에 추가했습니다.");
    }
    writeSet(PLUGIN_BOOKMARKS_KEY, set);
  } else {
    const list = readExtraSaved();
    const idx = list.findIndex((x) => x.type === type && x.id === id);
    if (idx >= 0) {
      list.splice(idx, 1);
      showToast("저장함에서 제거했습니다.");
    } else {
      list.unshift({ type, id, title: fallbackMeta.title || id, url: safeUrl(fallbackMeta.url), savedAt: new Date().toISOString().slice(0, 10) });
      showToast("저장함에 추가했습니다.");
    }
    writeExtraSaved(list);
  }
  updateSavedCount();
  renderAll();
}

function computeLastSeenDelta() {
  const currentIds = [
    ...state.newsAll.slice(0, 6).map((n) => `news:${n.id}`),
    ...state.starsTop.slice(0, 5).map((r) => `star:${r.id}`),
    ...state.pluginsRising.slice(0, 5).map((p) => `plugin:${p.id}`),
  ];
  try {
    const stored = JSON.parse(localStorage.getItem(LAST_SEEN_KEY) || "null");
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
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""))
    .sort();
  const latestShareDate = shareDates[shareDates.length - 1] || "";
  const staleShares = state.shareSources.filter((s) => daysBetween(latestShareDate, s.as_of) > MAX_SOURCE_SKEW_DAYS);

  const risingScores = state.pluginsRising.map((p) => p.score);
  const scoreTied = risingScores.length >= 2 && new Set(risingScores).size === 1;
  const expiringIgCount = state.socialAll.filter((s) => /cdninstagram\.com/i.test(s.thumbnail || "")).length;
  const readmeHintCount = state.pluginsRising.filter((p) => /readme\s*참고/i.test(p.install_hint || "")).length;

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

function renderToolbar() {
  const dot = document.getElementById("bf3-health-dot");
  const deltaEl = document.getElementById("bf3-delta-text");
  const healthBtn = document.getElementById("bf3-open-health");
  const health = computeHealthSummary();

  const newNews = state.newsAll.slice(0, 6).filter((n) => state.newIds.has(`news:${n.id}`)).length;
  const newStars = state.starsTop.slice(0, 5).filter((r) => state.newIds.has(`star:${r.id}`)).length;

  if (deltaEl) {
    deltaEl.innerHTML = state.lastSeenIds.size
      ? `지난 방문 대비 <strong>뉴스 +${newNews} · 스타보드 +${newStars}</strong>`
      : `오늘의 핵심 <strong>뉴스 ${state.newsAll.length}건 · 모델 ${state.modelsAll.length}개</strong>`;
  }

  const hasWarn = health.staleShares.length > 0 || health.missingNewsSrcs.length > 0 || health.scoreTied;
  if (dot) dot.classList.toggle("is-warn", hasWarn);
  if (healthBtn) {
    const staleText = health.staleShares.length ? ` · 지연 ${health.staleShares.length}` : "";
    healthBtn.textContent = `출처 ${health.activeNewsCount}/${health.totalNewsSources}${staleText}`;
  }
}

function renderNewsStack() {
  const el = document.getElementById("bf3-news-stack");
  if (!el) return;
  if (!state.newsAll.length) {
    el.innerHTML = `<p class="bf3-row-desc">표시할 뉴스 브리핑이 없습니다.</p>`;
    return;
  }

  const limit = state.newsExpanded ? 8 : 3;
  const pool = state.onlyNew
    ? state.newsAll.filter((n) => state.newIds.has(`news:${n.id}`))
    : state.newsAll;
  const items = pool.slice(0, limit);

  if (!items.length) {
    el.innerHTML = `<p class="bf3-row-desc">지난 방문 이후 추가된 신규 뉴스가 없습니다. <strong>신규만</strong> 토글을 해제해 전체 브리핑을 확인하세요.</p>`;
    return;
  }

  const lead = items[0];
  const leadPts = parseBulletPoints(lead);
  const leadSrc = lead.category_name || lead.sources?.[0] || "AI 뉴스";
  const leadEnts = extractEntities(`${lead.title_ko || lead.headline} ${(lead.tags || []).join(" ")}`);
  const leadSaved = isItemSaved("news", lead.id);
  const leadIsNew = state.newIds.has(`news:${lead.id}`);

  let html = `
    <div class="bf3-lead-card">
      <div class="bf3-meta-row">
        ${leadIsNew ? `<span class="bf3-badge is-new">NEW</span>` : ""}
        <span class="bf3-badge">${escapeHTML(shortSignalLabel(lead))}</span>
        <span>${escapeHTML(leadSrc)} · <span class="bf3-mono">${escapeHTML(String(lead.publish_date || "").slice(0, 10))}</span></span>
      </div>
      <h3 class="bf3-lead-title">${escapeHTML(lead.title_ko || lead.headline || "")}</h3>
      <ul class="bf3-bullets">
        ${leadPts.map((pt, i) => `<li><span class="bf3-bnum">0${i + 1}</span><span>${formatInline(pt)}</span></li>`).join("")}
      </ul>
      <div class="bf3-actions">
        <div class="bf3-chip-row">
          ${leadEnts.map((k) => `<button type="button" class="bf3-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join("")}
        </div>
        <div class="bf3-btn-row">
          <button type="button" class="bf3-btn-primary" data-open-item="news:${escapeHTML(lead.id)}" data-track="briefing_open_lead">교차 맥락</button>
          <button type="button" class="bf3-btn-ghost" data-save-type="news" data-save-id="${escapeHTML(lead.id)}" aria-pressed="${leadSaved}">${leadSaved ? "저장됨" : "저장"}</button>
          <a class="bf3-btn-ghost" href="${escapeHTML(safeUrl(lead.url))}" target="_blank" rel="noopener noreferrer">원문 ↗</a>
        </div>
      </div>
    </div>
  `;

  items.slice(1).forEach((n, idx) => {
    const src = n.category_name || n.sources?.[0] || "AI 뉴스";
    const ents = extractEntities(`${n.title_ko || n.headline} ${(n.tags || []).join(" ")}`);
    const saved = isItemSaved("news", n.id);
    const isNew = state.newIds.has(`news:${n.id}`);
    html += `
      <div class="bf3-news-row">
        <span class="bf3-rank">0${idx + 2}</span>
        <div style="min-width:0">
          <div class="bf3-meta-row" style="margin-bottom:4px">
            ${isNew ? `<span class="bf3-badge is-new">NEW</span>` : ""}
            <span>${escapeHTML(shortSignalLabel(n))} · ${escapeHTML(src)}</span>
          </div>
          <button type="button" class="bf3-row-title" data-open-item="news:${escapeHTML(n.id)}">${escapeHTML(n.title_ko || n.headline || "")}</button>
          <p class="bf3-row-desc">${formatInline(parseBulletPoints(n)[0] || "")}</p>
          ${ents.length ? `<div class="bf3-chip-row" style="margin-top:6px">${ents.map((k) => `<button type="button" class="bf3-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join("")}</div>` : ""}
        </div>
        <button type="button" class="bf3-btn-ghost" style="padding:4px 9px;font-size:11.5px" data-save-type="news" data-save-id="${escapeHTML(n.id)}" aria-pressed="${saved}">${saved ? "저장됨" : "저장"}</button>
      </div>
    `;
  });

  if (pool.length > 3) {
    html += `
      <div class="bf3-more-wrap">
        <button type="button" class="bf3-btn-ghost" id="bf3-toggle-more-news">${state.newsExpanded ? "상위 3건만 보기" : `추가 브리핑 ${Math.min(5, pool.length - 3)}건 더 보기`}</button>
        <a href="news" class="bf3-link-btn">AI 뉴스 전체(${state.newsAll.length}건) →</a>
      </div>
    `;
  }

  el.innerHTML = html;
}

function shortenModelName(name) {
  return String(name || "")
    .replace(/^Claude\s+/i, "")
    .replace(/^Gemini\s+4\s+/i, "G4 ")
    .replace(/^Gemini\s+/i, "G ")
    .replace(/^GPT-/i, "GPT ")
    .slice(0, 15);
}

function renderQuadrant() {
  const inEl = document.getElementById("bf3-in-val");
  const outEl = document.getElementById("bf3-out-val");
  const quadWrap = document.getElementById("bf3-quad-wrap");
  const listWrap = document.getElementById("bf3-quad-list-wrap");
  const toggleBtn = document.getElementById("bf3-toggle-quad");
  const infoEl = document.getElementById("bf3-quad-info");
  const svg = document.getElementById("bf3-quad-svg");
  const listEl = document.getElementById("bf3-model-list");
  if (inEl) inEl.textContent = `${state.inTokensM}M`;
  if (outEl) outEl.textContent = `${state.outTokensM}M`;
  if (!infoEl) return;

  const isList = state.quadView === "list";
  if (quadWrap) quadWrap.style.display = isList ? "none" : "block";
  if (listWrap) listWrap.style.display = isList ? "block" : "none";
  if (toggleBtn) toggleBtn.textContent = isList ? "사분면" : "리스트";

  const list = state.modelsQuad;
  if (!list.length) {
    if (svg) svg.innerHTML = "";
    infoEl.textContent = "벤치마크 데이터를 불러올 수 없습니다.";
    return;
  }

  const calcCost = (m) => state.inTokensM * Number(m.pricing_in_1m || 0) + state.outTokensM * Number(m.pricing_out_1m || 0);

  if (isList && listEl) {
    const sorted = [...list].sort((a, b) => (b.arena_coding_elo / Math.max(10, calcCost(b))) - (a.arena_coding_elo / Math.max(10, calcCost(a))));
    listEl.innerHTML = sorted.slice(0, 6).map((m) => {
      const active = m.model === state.activeModel;
      return `
        <button type="button" class="bf3-model-item ${active ? "is-active" : ""}" data-model-name="${escapeHTML(m.model)}">
          <span><strong>${escapeHTML(m.model)}</strong> <small style="color:var(--muted)">${escapeHTML(m.provider)}</small></span>
          <span class="bf3-mono" style="color:var(--mint)">${formatNum(m.arena_coding_elo)}</span>
          <span class="bf3-mono">$${calcCost(m).toFixed(0)}</span>
        </button>`;
    }).join("");
  } else if (svg) {
    const costs = list.map(calcCost);
    const elos = list.map((m) => Number(m.arena_coding_elo));
    const minC = Math.max(1, Math.min(...costs) * 0.76);
    const maxC = Math.max(...costs) * 1.18;
    const minE = Math.min(...elos) - 24;
    const maxE = Math.max(...elos) + 24;

    const xPos = (c) => {
      const denom = Math.log10(maxC) - Math.log10(minC) || 1;
      return 40 + ((Math.log10(Math.max(1, c)) - Math.log10(minC)) / denom) * 340;
    };
    const yPos = (e) => 176 - ((e - minE) / (maxE - minE || 1)) * 144;

    const placed = [];
    const nodes = list.map((m, i) => {
      const cx = xPos(costs[i]);
      const cy = yPos(Number(m.arena_coding_elo));
      const active = m.model === state.activeModel;
      const col = safeCssColor(PROVIDER_COLORS[m.provider], "#94a3b8");
      const short = shortenModelName(m.model);
      const candidates = [
        { x: cx, y: cy - 11, anchor: "middle" },
        { x: cx, y: cy + 15, anchor: "middle" },
        { x: cx, y: cy - 24, anchor: "middle" },
        { x: cx + 10, y: cy + 4, anchor: "start" },
        { x: cx - 10, y: cy + 4, anchor: "end" },
      ];
      const fits = (c) => {
        if (c.y < 36 || c.y > 168) return false;
        const left = c.anchor === "end" ? c.x - 56 : c.anchor === "start" ? c.x : c.x - 28;
        const right = c.anchor === "start" ? c.x + 56 : c.anchor === "end" ? c.x : c.x + 28;
        if (left < 42 || right > 392) return false;
        return !placed.some((p) => !(right < p.left - 4 || left > p.right + 4 || Math.abs(p.y - c.y) >= 13));
      };
      const pick = candidates.find(fits) || { x: Math.min(360, Math.max(72, cx)), y: Math.min(168, Math.max(36, cy - 11)), anchor: "middle" };
      const pLeft = pick.anchor === "end" ? pick.x - 56 : pick.anchor === "start" ? pick.x : pick.x - 28;
      const pRight = pick.anchor === "start" ? pick.x + 56 : pick.anchor === "end" ? pick.x : pick.x + 28;
      placed.push({ left: pLeft, right: pRight, y: pick.y });
      return `
        <g style="cursor:pointer" data-model-name="${escapeHTML(m.model)}" tabindex="0" role="button" aria-label="${escapeHTML(m.model)}">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="16" fill="transparent"/>
          ${active ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="12" fill="${col}" opacity="0.22"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${active ? 6.5 : 4.8}" fill="${col}" stroke="var(--card)" stroke-width="1.5"/>
          <text x="${pick.x.toFixed(1)}" y="${pick.y.toFixed(1)}" text-anchor="${pick.anchor}" fill="${active ? "var(--ink)" : "var(--muted)"}" font-size="${active ? 10.5 : 9.4}" font-weight="${active ? 700 : 500}">${escapeHTML(short)}</text>
        </g>`;
    }).join("");

    svg.innerHTML = `
      <rect x="40" y="32" width="160" height="72" fill="var(--bf3-mint-soft)" rx="6"/>
      <text x="48" y="47" fill="var(--mint)" font-size="9.5" font-weight="600">가성비 구간</text>
      <line x1="40" y1="104" x2="386" y2="104" stroke="var(--border)" stroke-dasharray="3 3"/>
      <line x1="200" y1="26" x2="200" y2="176" stroke="var(--border)" stroke-dasharray="3 3"/>
      <line x1="40" y1="26" x2="40" y2="176" stroke="var(--soft)"/>
      <line x1="40" y1="176" x2="386" y2="176" stroke="var(--soft)"/>
      <text x="42" y="18" fill="var(--muted)" font-size="9.5">LMArena 코딩 Elo ↑</text>
      <text x="386" y="196" text-anchor="end" fill="var(--muted)" font-size="9.5">월 예상 비용 ($, 로그 스케일) →</text>
      ${nodes}
    `;
  }

  const cur = list.find((m) => m.model === state.activeModel) || list[0];
  const monthly = calcCost(cur);
  const aaVal = Number.isFinite(Number(cur.aa_intelligence)) ? escapeHTML(Number(cur.aa_intelligence).toFixed(1)) : "—";
  infoEl.innerHTML = `
    <div>
      <strong>${escapeHTML(cur.model)}</strong>
      <span style="margin-left:6px;font-size:11.5px;color:var(--muted)">${escapeHTML(cur.provider)}</span>
    </div>
    <div class="bf3-mono" style="font-size:12px;display:flex;gap:8px;align-items:center">
      <span style="color:var(--mint);font-weight:700">${escapeHTML(formatNum(cur.arena_coding_elo))} Elo</span>
      <span style="color:var(--muted)">AA ${aaVal}</span>
      <strong style="color:var(--accent-text)">$${monthly.toFixed(0)}/월</strong>
      <button type="button" class="bf3-link-btn" data-entity="${escapeHTML(cur.model)}">상세 →</button>
    </div>
  `;
}

function sparkPolyline(vals) {
  if (!Array.isArray(vals) || vals.length < 2) return "";
  const nums = vals.map((v) => Number(v || 0));
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  return nums
    .map((v, i) => {
      const x = (2 + (i / (nums.length - 1)) * 86).toFixed(1);
      const y = (23 - ((v - min) / span) * 19).toFixed(1);
      return `${x},${y}`;
    })
    .join(" ");
}

function renderStarboardTop() {
  const el = document.getElementById("bf3-star-list");
  const sub = document.getElementById("bf3-star-sub");
  if (!el) return;
  if (sub && state.starsMeta.activeCount > 0) {
    const modeNote = state.starsMeta.usedFallback ? "원본 폴백" : "경량 스냅샷";
    sub.textContent = `활성 ${state.starsMeta.activeCount}개 · 날짜 정규화 7일 증감 (${modeNote})`;
  }

  const top3 = state.starsTop.slice(0, 3);
  if (!top3.length) {
    el.innerHTML = `<p class="bf3-row-desc">스타보드 데이터를 불러오지 못했습니다.</p>`;
    return;
  }

  el.innerHTML = top3.map((r) => {
    const repoId = safeRepoId(r.id);
    if (!repoId) return "";
    const owner = repoId.split("/")[0];
    const avatar = safeAvatar(r.owner_avatar || `https://github.com/${owner}.png`, 64);
    const saved = isItemSaved("star", repoId);
    const isNew = state.newIds.has(`star:${repoId}`);
    const pts = sparkPolyline(r.spark);
    return `
      <div class="bf3-repo-item">
        <div style="min-width:0">
          <div class="bf3-repo-head">
            <img class="bf3-avatar" src="${escapeHTML(avatar)}" alt="" loading="lazy" data-avatar-fallback="default" />
            <a class="bf3-repo-slug" href="https://github.com/${escapeHTML(repoId)}" target="_blank" rel="noopener noreferrer">${escapeHTML(repoId)}</a>
            ${isNew ? `<span class="bf3-badge is-new">NEW</span>` : ""}
          </div>
          <p class="bf3-row-desc" style="margin-top:4px">${escapeHTML(r.desc || repoId)}</p>
          <div class="bf3-btn-row" style="margin-top:6px">
            <button type="button" class="bf3-entity-chip" data-open-item="star:${escapeHTML(repoId)}">추이 보기</button>
            <button type="button" class="bf3-btn-ghost" style="padding:2px 8px;font-size:11px" data-save-type="star" data-save-id="${escapeHTML(repoId)}" aria-pressed="${saved}">${saved ? "저장됨" : "저장"}</button>
          </div>
        </div>
        <div class="bf3-repo-right">
          <span class="bf3-delta">+${formatNum(r.delta_7d)}/wk</span>
          <span class="bf3-mono" style="font-size:11px;color:var(--muted)">★ ${formatNum(r.stars)}</span>
          ${pts ? `<svg class="bf3-spark" viewBox="0 0 90 26" aria-hidden="true"><polyline fill="none" stroke="var(--mint)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" /></svg>` : ""}
        </div>
      </div>`;
  }).join("");
}

function renderToolsTop() {
  const el = document.getElementById("bf3-tool-list");
  const sub = document.getElementById("bf3-tool-sub");
  if (!el) return;
  const top3 = state.pluginsRising.slice(0, 3);
  if (!top3.length) {
    el.innerHTML = `<p class="bf3-row-desc">주간 도구 데이터를 불러오지 못했습니다.</p>`;
    return;
  }

  const scores = state.pluginsRising.map((p) => p.score);
  const allTied = scores.length >= 2 && new Set(scores).size === 1;
  if (sub) {
    sub.textContent = allTied
      ? "동점 점수 숨김 · 검증된 명령어만 복사, 미검증 시 GitHub 연결"
      : "검증된 명령어만 복사 · 미검증 시 GitHub 직접 연결";
  }

  el.innerHTML = top3.map((item) => {
    const repoUrl = safeUrl(item.repo_url || item.official_url || (safeRepoId(item.id) ? `https://github.com/${safeRepoId(item.id)}` : ""));
    const avatar = safeAvatar(item.thumbnail_url || (item.owner ? `https://github.com/${item.owner}.png` : ""), 64);
    const cli = resolveVerifiedCli(item);
    const v7d = Number(item.velocity_7d || 0);
    const velText = v7d > 0 ? `+${formatNum(v7d)}/wk` : `★ ${formatNum(item.stars)}`;
    const saved = isItemSaved("plugin", item.id);
    const srcLabel = Number(item.source_count || 1) > 1 ? `다중 ${item.source_count}출처` : "GitHub 단일";

    return `
      <div class="bf3-repo-item">
        <div style="min-width:0">
          <div class="bf3-repo-head">
            <img class="bf3-avatar" src="${escapeHTML(avatar)}" alt="" loading="lazy" data-avatar-fallback="default" />
            <button type="button" class="bf3-row-title" style="font-size:13.5px;margin:0" data-open-item="plugin:${escapeHTML(item.id)}">${escapeHTML(item.name || item.id)}</button>
            <span class="bf3-badge">${escapeHTML(String(item.category || "TOOL").toUpperCase())}</span>
            ${item.v7d_estimated ? `<span class="bf3-badge is-amber" title="GitHub 스냅샷 기반 추정 속도">추정</span>` : ""}
          </div>
          <p class="bf3-row-desc" style="margin-top:4px">${escapeHTML(item.catchphrase || item.use_case || item.summary_ko || "")}</p>
          <div class="bf3-btn-row" style="margin-top:6px">
            ${cli
              ? `<button type="button" class="bf3-btn-ghost" style="padding:3px 8px;font-size:11.5px" data-copy-cli="${escapeHTML(cli)}" data-track="copy_install_cli">명령 복사</button>`
              : `<a class="bf3-btn-ghost" style="padding:3px 8px;font-size:11.5px" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub에서 설치 확인 ↗</a>`}
            <button type="button" class="bf3-btn-ghost" style="padding:2px 8px;font-size:11px" data-save-type="plugin" data-save-id="${escapeHTML(item.id)}" aria-pressed="${saved}">${saved ? "저장됨" : "저장"}</button>
          </div>
        </div>
        <div class="bf3-repo-right">
          <span class="bf3-delta">${escapeHTML(velText)}</span>
          <span class="bf3-mono" style="font-size:10.5px;color:var(--muted)">${escapeHTML(srcLabel)}</span>
        </div>
      </div>`;
  }).join("");
}

function renderShares() {
  const el = document.getElementById("bf3-share-body");
  if (!el) return;
  if (!state.shares.length) {
    el.innerHTML = `<p class="bf3-row-desc">점유율 데이터를 불러오지 못했습니다.</p>`;
    return;
  }

  const shareSrcs = state.shareSources.filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.as_of || ""));
  const latestDate = shareSrcs.map((s) => s.as_of).sort().pop() || "";
  const swSrc = shareSrcs.find((s) => s.id === "similarweb");
  const swLag = swSrc && latestDate ? daysBetween(latestDate, swSrc.as_of) : 0;
  const isSwStale = swLag > MAX_SOURCE_SKEW_DAYS;

  const top5 = state.shares.slice(0, 5);
  const maxOr = Math.max(...top5.map((s) => Number(s.sources_breakdown?.openrouter_api || 0)), 1);
  const maxTk = Math.max(...top5.map((s) => Number(s.sources_breakdown?.trakkr_referral || 0)), 1);
  const maxSw = Math.max(...top5.map((s) => Number(s.sources_breakdown?.similarweb_visit || 0)), 1);

  if (isSwStale) {
    el.innerHTML = `
      <div class="bf3-share-lbl">
        <span>실시간 비교 · <strong style="color:var(--ink)">OpenRouter API</strong> / Trakkr 리퍼럴</span>
        <span class="bf3-badge is-mint bf3-mono">${escapeHTML(latestDate)}</span>
      </div>
      ${top5.map((s) => {
        const col = safeCssColor(s.color, "#60a5fa");
        const orVal = Number(s.sources_breakdown?.openrouter_api || 0);
        const tkVal = Number(s.sources_breakdown?.trakkr_referral || 0);
        return `
          <div class="bf3-share-row">
            <span class="bf3-share-name">${escapeHTML(s.name)}</span>
            <div class="bf3-share-dual">
              <div class="bf3-track" title="OpenRouter API ${orVal.toFixed(1)}%"><div class="bf3-fill" style="width:${Math.max(3, (orVal / maxOr) * 100).toFixed(1)}%;background:${col}"></div></div>
              <div class="bf3-track" title="Trakkr 리퍼럴 ${tkVal.toFixed(1)}%"><div class="bf3-fill" style="width:${Math.max(3, (tkVal / maxTk) * 100).toFixed(1)}%;background:${col};opacity:0.45"></div></div>
            </div>
            <span class="bf3-mono" style="text-align:right;font-size:11.5px;font-weight:700">${orVal.toFixed(1)}%</span>
          </div>`;
      }).join("")}
      <p style="margin:4px 0 0;font-size:11px;color:var(--muted)">상단: 개발자 API(OpenRouter) · 하단: 리퍼럴(Trakkr)</p>
      <div class="bf3-stale-box">
        <div class="bf3-share-lbl">
          <span>월간 지연 참고 · Similarweb 웹 방문 (평균 제외)</span>
          <span class="bf3-badge is-amber bf3-mono">D-${swLag} · ${escapeHTML(swSrc.as_of)}</span>
        </div>
        ${top5.slice(0, 3).map((s) => {
          const swVal = Number(s.sources_breakdown?.similarweb_visit || 0);
          return `
            <div class="bf3-share-row" style="opacity:0.78">
              <span class="bf3-share-name">${escapeHTML(s.name)}</span>
              <div class="bf3-track"><div class="bf3-fill" style="width:${Math.max(3, (swVal / maxSw) * 100).toFixed(1)}%;background:var(--muted)"></div></div>
              <span class="bf3-mono" style="text-align:right;font-size:11.5px">${swVal.toFixed(1)}%</span>
            </div>`;
        }).join("")}
      </div>
    `;
    return;
  }

  const maxPct = Math.max(...top5.map((s) => Number(s.share_pct || 0)), 1);
  el.innerHTML = `
    <div class="bf3-share-lbl">
      <span>3출처 동시점 평균</span>
      <span class="bf3-badge is-mint bf3-mono">${escapeHTML(latestDate)}</span>
    </div>
    ${top5.map((s) => {
      const pct = Number(s.share_pct || 0);
      const col = safeCssColor(s.color, "#60a5fa");
      return `
        <div class="bf3-share-row">
          <span class="bf3-share-name">${escapeHTML(s.name)}</span>
          <div class="bf3-track"><div class="bf3-fill" style="width:${Math.max(3, (pct / maxPct) * 100).toFixed(1)}%;background:${col}"></div></div>
          <span class="bf3-mono" style="text-align:right;font-size:11.5px;font-weight:700">${pct.toFixed(1)}%</span>
        </div>`;
    }).join("")}
  `;
}

function renderPulse() {
  const el = document.getElementById("bf3-pulse-list");
  if (!el) return;
  const items = state.socialAll.slice(0, 3);
  if (!items.length) {
    el.innerHTML = `<p class="bf3-row-desc">소셜 피드 데이터를 불러오지 못했습니다.</p>`;
    return;
  }
  const LABELS = { x: "X", threads: "Threads", reddit: "Reddit", instagram: "Instagram" };
  el.innerHTML = items.map((it) => {
    const plat = LABELS[it.platform] || it.platform || "Social";
    const isIgCdn = /cdninstagram\.com/i.test(it.thumbnail || "");
    const hasPromo = /댓글에|DM으로|보내드릴/i.test(it.text || "");
    const summary = cleanSocialSummary(it.summary_ko);
    const title = it.title_ko || String(it.text || "").slice(0, 80);
    const ents = extractEntities(`${title} ${(it.tags || []).join(" ")}`);
    const saved = isItemSaved("social", it.id);
    return `
      <div class="bf3-social-row">
        <div class="bf3-meta-row" style="margin-bottom:3px">
          <span class="bf3-badge">${escapeHTML(plat)}</span>
          <span>${escapeHTML(it.author || "")}</span>
          ${isIgCdn ? `<span class="bf3-badge">텍스트 폴백</span>` : ""}
          ${hasPromo ? `<span class="bf3-badge">홍보 문구 제외</span>` : ""}
        </div>
        <div class="bf3-social-title">${escapeHTML(title)}</div>
        ${summary ? `<p class="bf3-row-desc" style="margin-bottom:7px">${escapeHTML(summary)}</p>` : ""}
        <div class="bf3-actions" style="margin-top:4px">
          <div class="bf3-chip-row">
            ${ents.map((k) => `<button type="button" class="bf3-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join("")}
          </div>
          <div class="bf3-btn-row">
            <button type="button" class="bf3-btn-ghost" style="padding:2px 8px;font-size:11px" data-save-type="social" data-save-id="${escapeHTML(it.id)}" aria-pressed="${saved}">${saved ? "저장됨" : "저장"}</button>
            <a class="bf3-link-btn" href="${escapeHTML(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">원문 ↗</a>
          </div>
        </div>
      </div>`;
  }).join("");
}

function renderModelTable() {
  const el = document.getElementById("bf3-model-table");
  if (!el || state.density !== "l2") return;
  const col = state.sortCol;
  const dir = state.sortDir === "desc" ? -1 : 1;
  const calcCost = (m) => state.inTokensM * Number(m.pricing_in_1m || 0) + state.outTokensM * Number(m.pricing_out_1m || 0);
  const valOf = (m, k) => (k === "cost" ? calcCost(m) : Number(m[k] ?? -1));
  const sorted = [...state.modelsAll].sort((a, b) => (valOf(a, col) - valOf(b, col)) * dir);
  const arrow = (k) => (col === k ? (state.sortDir === "desc" ? " ↓" : " ↑") : "");

  el.innerHTML = `
    <table class="bf3-tbl">
      <thead>
        <tr>
          <th>모델</th>
          <th class="num" data-bf-sort="composite_score">종합${arrow("composite_score")}</th>
          <th class="num" data-bf-sort="coding_composite_score">코딩${arrow("coding_composite_score")}</th>
          <th class="num" data-bf-sort="arena_coding_elo">Elo${arrow("arena_coding_elo")}</th>
          <th class="num" data-bf-sort="aa_intelligence">AA${arrow("aa_intelligence")}</th>
          <th class="num" data-bf-sort="livebench_score">LiveBench${arrow("livebench_score")}</th>
          <th class="num" data-bf-sort="cost">월 비용${arrow("cost")}</th>
          <th>저장</th>
        </tr>
      </thead>
      <tbody>
        ${sorted.map((m) => {
          const active = m.model === state.activeModel;
          const saved = isItemSaved("model", m.model);
          return `
            <tr class="${active ? "is-active" : ""}">
              <td>
                <button type="button" class="bf3-row-title" style="font-size:13px;margin:0" data-entity="${escapeHTML(m.model)}">${escapeHTML(m.model)}</button>
                <div style="font-size:11px;color:var(--muted)">${escapeHTML(m.provider)} · ${escapeHTML(m.context_window || "")}</div>
              </td>
              <td class="num">${Number.isFinite(Number(m.composite_score)) ? Number(m.composite_score).toFixed(1) : "—"}</td>
              <td class="num" style="color:var(--mint);font-weight:700">${Number.isFinite(Number(m.coding_composite_score)) ? Number(m.coding_composite_score).toFixed(1) : "—"}</td>
              <td class="num">${formatNum(m.arena_coding_elo)}</td>
              <td class="num">${Number.isFinite(Number(m.aa_intelligence)) ? Number(m.aa_intelligence).toFixed(1) : "—"}</td>
              <td class="num">${Number.isFinite(Number(m.livebench_score)) ? Number(m.livebench_score).toFixed(1) : "—"}</td>
              <td class="num">$${calcCost(m).toFixed(0)}</td>
              <td><button type="button" class="bf3-btn-ghost" style="padding:2px 8px;font-size:11px" data-save-type="model" data-save-id="${escapeHTML(m.model)}" aria-pressed="${saved}">${saved ? "저장됨" : "저장"}</button></td>
            </tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

/* L1 Slide-Over Drawer */
function openDrawer(title, html) {
  const dr = document.getElementById("bf3-drawer");
  const bd = document.getElementById("bf3-drawer-backdrop");
  const t = document.getElementById("bf3-drawer-title");
  const body = document.getElementById("bf3-drawer-body");
  if (!dr || !bd || !t || !body) return;
  state.lastFocus = document.activeElement;
  t.textContent = title;
  body.innerHTML = html;
  bd.classList.add("is-open");
  dr.classList.add("is-open");
  dr.setAttribute("aria-hidden", "false");
  document.getElementById("bf3-drawer-close")?.focus();
}

function closeDrawer() {
  const dr = document.getElementById("bf3-drawer");
  const bd = document.getElementById("bf3-drawer-backdrop");
  if (!dr || !dr.classList.contains("is-open")) return;
  bd?.classList.remove("is-open");
  dr.classList.remove("is-open");
  dr.setAttribute("aria-hidden", "true");
  if (state.lastFocus && typeof state.lastFocus.focus === "function") state.lastFocus.focus();
  state.lastFocus = null;
}

function openEntityDrawer(entityKey) {
  const q = String(entityKey || "").toLowerCase();
  const matchModels = state.modelsAll.filter((m) => `${m.model} ${m.provider}`.toLowerCase().includes(q)).slice(0, 4);
  const matchNews = state.newsAll.filter((n) => `${n.title_ko || n.headline} ${n.summary_ko || ""} ${(n.tags || []).join(" ")}`.toLowerCase().includes(q)).slice(0, 4);
  const matchSocial = state.socialAll.filter((s) => `${s.title_ko || ""} ${s.summary_ko || ""} ${(s.tags || []).join(" ")}`.toLowerCase().includes(q)).slice(0, 4);
  const matchTools = [
    ...state.pluginsRising,
    ...state.pluginsClassic,
    ...state.starsTop.map((r) => ({ id: r.id, title_ko: r.desc, repo_url: `https://github.com/${r.id}`, stars: r.stars })),
  ].filter((t) => `${t.id} ${t.name || ""} ${t.title_ko || ""}`.toLowerCase().includes(q)).slice(0, 4);

  let html = `<p class="bf3-panel-sub" style="margin:0">뉴스·소셜·도구·스타보드·모델 간 교차 매칭 결과입니다.</p>`;
  if (matchModels.length) {
    html += `<div><h3 class="bf3-dsec-h">벤치마크 · 월 예상 비용 (${matchModels.length})</h3>${matchModels.map((m) => {
      const monthly = state.inTokensM * Number(m.pricing_in_1m || 0) + state.outTokensM * Number(m.pricing_out_1m || 0);
      return `<div class="bf3-ditem"><strong>${escapeHTML(m.model)} (${escapeHTML(m.provider)})</strong><span class="bf3-mono" style="font-size:12px">코딩 ${escapeHTML(m.coding_composite_score ?? "—")} · Elo ${formatNum(m.arena_coding_elo)} · $${monthly.toFixed(0)}/월</span><a href="benchmarks">벤치마크 탭에서 비교 →</a></div>`;
    }).join("")}</div>`;
  }
  if (matchNews.length) {
    html += `<div><h3 class="bf3-dsec-h">관련 뉴스 (${matchNews.length})</h3>${matchNews.map((n) => `<div class="bf3-ditem"><strong>${escapeHTML(n.title_ko || n.headline)}</strong><span style="font-size:12px;color:var(--muted)">${escapeHTML(n.category_name || "")} · ${escapeHTML(String(n.publish_date || "").slice(0, 10))}</span><a href="${escapeHTML(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a></div>`).join("")}</div>`;
  }
  if (matchSocial.length) {
    html += `<div><h3 class="bf3-dsec-h">소셜 맥락 (${matchSocial.length})</h3>${matchSocial.map((s) => `<div class="bf3-ditem"><strong>${escapeHTML(s.title_ko || s.author)}</strong><span style="font-size:12px;color:var(--muted)">${escapeHTML(String(s.platform || "").toUpperCase())} · ${escapeHTML(s.author || "")}</span><a href="${escapeHTML(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">원문 열기 ↗</a></div>`).join("")}</div>`;
  }
  if (matchTools.length) {
    html += `<div><h3 class="bf3-dsec-h">관련 도구 · 리포 (${matchTools.length})</h3>${matchTools.map((t) => `<div class="bf3-ditem"><strong>${escapeHTML(t.id)}</strong><span class="bf3-mono" style="font-size:12px;color:var(--muted)">★ ${formatNum(t.stars)}</span><a href="${escapeHTML(safeUrl(t.repo_url || t.official_url || `https://github.com/${safeRepoId(t.id)}`))}" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div>`).join("")}</div>`;
  }
  if (!matchModels.length && !matchNews.length && !matchSocial.length && !matchTools.length) {
    html += `<div class="bf3-ditem">직접 연결된 항목이 없습니다. ⌘K 검색으로 전체 데이터를 조회하세요.</div>`;
  }
  openDrawer(entityKey, html);
}

function openItemDrawer(type, id) {
  if (type === "news") {
    const n = state.newsAll.find((x) => x.id === id);
    if (!n) return;
    const pts = parseBulletPoints(n);
    const body = String(n.body_ko || "").trim();
    const ents = extractEntities(`${n.title_ko || n.headline} ${(n.tags || []).join(" ")}`);
    const discUrl = safeUrl(n.metrics?.discussion_url);
    openDrawer("핵심 신호 상세", `
      <div class="bf3-meta-row">
        <span class="bf3-badge">${escapeHTML(shortSignalLabel(n))}</span>
        <span>${escapeHTML(n.category_name || "")} · <span class="bf3-mono">${escapeHTML(String(n.publish_date || "").slice(0, 10))}</span></span>
      </div>
      <h3 style="margin:0;font-size:18px;line-height:1.35">${escapeHTML(n.title_ko || n.headline)}</h3>
      <ul class="bf3-bullets">${pts.map((p, i) => `<li><span class="bf3-bnum">0${i + 1}</span><span>${formatInline(p)}</span></li>`).join("")}</ul>
      ${body ? `<div style="font-size:13.5px;line-height:1.68;color:var(--ink-2);white-space:pre-line">${formatInline(body)}</div>` : ""}
      <div class="bf3-btn-row">
        <a class="bf3-btn-primary" href="${escapeHTML(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">원문 기사 ↗</a>
        ${discUrl !== "#" ? `<a class="bf3-btn-ghost" href="${escapeHTML(discUrl)}" target="_blank" rel="noopener noreferrer">토론 ↗</a>` : ""}
        <a class="bf3-btn-ghost" href="news">뉴스 탭 이동</a>
      </div>
      ${ents.length ? `<div style="border-top:1px solid var(--border);padding-top:12px"><h3 class="bf3-dsec-h">연결 엔티티</h3><div class="bf3-chip-row">${ents.map((k) => `<button type="button" class="bf3-entity-chip" data-entity="${escapeHTML(k)}">${escapeHTML(k)} →</button>`).join("")}</div></div>` : ""}
    `);
  } else if (type === "star") {
    const r = state.starsTop.find((x) => x.id === id);
    if (!r) return;
    const pts = sparkPolyline(r.spark);
    openDrawer(r.id, `
      <div class="bf3-meta-row"><span class="bf3-badge is-mint">+${formatNum(r.delta_7d)}/wk</span>${r.language ? `<span class="bf3-badge">${escapeHTML(r.language)}</span>` : ""}<span class="bf3-mono" style="font-size:12px;color:var(--muted)">★ ${formatNum(r.stars)}</span></div>
      <p style="margin:0;font-size:13.5px;color:var(--ink-2);line-height:1.55">${escapeHTML(r.desc || r.id)}</p>
      ${pts ? `<div class="bf3-ditem"><span class="bf3-panel-sub">최근 14일 실측 스타 추이</span><svg viewBox="0 0 90 26" style="width:100%;height:72px;margin-top:6px" aria-hidden="true"><polyline fill="none" stroke="var(--mint)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${pts}" /></svg></div>` : ""}
      <div class="bf3-btn-row">
        <a class="bf3-btn-primary" href="https://github.com/${escapeHTML(safeRepoId(r.id))}" target="_blank" rel="noopener noreferrer">GitHub 열기 ↗</a>
        <a class="bf3-btn-ghost" href="starboard">스타보드 탭</a>
      </div>
    `);
  } else if (type === "plugin") {
    const p = [...state.pluginsRising, ...state.pluginsClassic].find((x) => x.id === id);
    if (!p) return;
    const cli = resolveVerifiedCli(p);
    const repoUrl = safeUrl(p.repo_url || p.official_url);
    openDrawer(p.name || p.id, `
      <div class="bf3-meta-row"><span class="bf3-badge">${escapeHTML(String(p.category || "TOOL").toUpperCase())}</span>${p.v7d_estimated ? `<span class="bf3-badge is-amber">추정 속도</span>` : ""}<span class="bf3-mono" style="font-size:12px;color:var(--muted)">★ ${formatNum(p.stars)}</span></div>
      <h3 style="margin:0;font-size:16px;line-height:1.38">${escapeHTML(p.title_ko || p.name || p.id)}</h3>
      <p style="margin:0;font-size:13px;color:var(--ink-2);line-height:1.6">${escapeHTML(p.summary_ko || p.use_case || p.catchphrase || "")}</p>
      <div class="bf3-ditem"><strong>설치 안내</strong><span style="font-size:12px;color:var(--muted)">${cli ? `검증된 명령: <code>${escapeHTML(cli)}</code>` : "자동 생성된 명령어 대신 공식 GitHub README에서 설치 방법을 확인하세요."}</span></div>
      <div class="bf3-btn-row">
        ${cli ? `<button type="button" class="bf3-btn-primary" data-copy-cli="${escapeHTML(cli)}">명령 복사</button>` : ""}
        <a class="${cli ? "bf3-btn-ghost" : "bf3-btn-primary"}" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub에서 설치 확인 ↗</a>
      </div>
    `);
  }
}

function openSavedDrawer() {
  const items = getAllSavedItems();
  if (!items.length) {
    openDrawer("저장함 (0)", `<div class="bf3-ditem">저장된 항목이 없습니다. 뉴스·플러그인 저장은 기존 <code>/news</code>·<code>/</code> 탭과 자동 동기화됩니다.</div>`);
    return;
  }
  openDrawer(`저장함 (${items.length})`, `
    <div class="bf3-btn-row" style="justify-content:space-between">
      <span class="bf3-panel-sub">뉴스·플러그인 북마크 자동 연동</span>
      <button type="button" class="bf3-btn-ghost" id="bf3-export-md">Markdown 복사</button>
    </div>
    ${items.map((x) => `
      <div class="bf3-ditem">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span class="bf3-badge">${escapeHTML(String(x.type).toUpperCase())}</span>
          <button type="button" class="bf3-link-btn" style="color:var(--bf3-rose)" data-rm-type="${escapeHTML(x.type)}" data-rm-id="${escapeHTML(x.id)}">삭제</button>
        </div>
        <strong>${escapeHTML(x.title)}</strong>
        <a href="${escapeHTML(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">링크 열기 ↗</a>
      </div>
    `).join("")}
  `);
}

function openHealthDrawer() {
  const h = computeHealthSummary();
  const missingTxt = h.missingNewsSrcs.length ? h.missingNewsSrcs.map((s) => s.label).join(", ") : "없음";
  openDrawer("데이터 출처 · 신선도 상태", `
    <p class="bf3-panel-sub" style="margin:0">현재 로드된 JSON 원장을 기준으로 실시간 계산한 상태입니다.</p>
    <div class="bf3-ditem">
      <strong>AI 뉴스 매체 (${h.activeNewsCount}/${h.totalNewsSources} 활성)</strong>
      <span style="font-size:12px;color:${h.missingNewsSrcs.length ? "var(--bf3-amber)" : "var(--mint)"}">오늘 미수집 매체: ${escapeHTML(missingTxt)}</span>
    </div>
    <div class="bf3-ditem">
      <strong>점유율 출처 시점</strong>
      <span style="font-size:12px;color:${h.staleShares.length ? "var(--bf3-amber)" : "var(--mint)"}">${h.staleShares.length ? `${h.staleShares.map((s) => `${escapeHTML(s.name)}(${escapeHTML(s.as_of)})`).join(", ")} — 7일 편차 초과로 평균에서 분리 표시 중` : "전 출처 7일 이내 동시점"}</span>
    </div>
    <div class="bf3-ditem">
      <strong>플러그인 점수 · 설치 명령</strong>
      <span style="font-size:12px;color:${h.scoreTied || h.readmeHintCount ? "var(--bf3-rose)" : "var(--mint)"}">${h.scoreTied ? "상승 항목 점수 동점 감지(숫자 배지 숨김 처리)" : "점수 정상 분포"} · 미검증 install_hint ${h.readmeHintCount}건 (GitHub 직접 링크 대체)</span>
    </div>
    <div class="bf3-ditem">
      <strong>소셜 미디어 이미지 · 스타보드 페이로드</strong>
      <span style="font-size:12px;color:var(--muted)">만료 예정 IG CDN URL ${h.expiringIgCount}건 텍스트 폴백 · 스타보드 ${state.starsMeta.usedFallback ? "원본 stars_summary.json 폴백" : "경량 briefing_stars_top.json 사용"}</span>
    </div>
  `);
}

/* Cmd+K Quick Search */
function buildCmdEntries() {
  return [
    ...state.newsAll.map((n) => ({ type: "뉴스", text: `${n.title_ko || n.headline} ${n.category_name || ""} ${(n.tags || []).join(" ")}`, title: n.title_ko || n.headline, sub: n.category_name || "뉴스", run: () => openItemDrawer("news", n.id) })),
    ...state.modelsAll.map((m) => ({ type: "모델", text: `${m.model} ${m.provider}`, title: m.model, sub: `${formatNum(m.arena_coding_elo)} Elo`, run: () => openEntityDrawer(m.model) })),
    ...state.starsTop.map((r) => ({ type: "리포", text: `${r.id} ${r.desc || ""} ${r.language || ""}`, title: r.id, sub: `+${formatNum(r.delta_7d)}/wk`, run: () => openItemDrawer("star", r.id) })),
    ...[...state.pluginsRising, ...state.pluginsClassic].map((p) => ({ type: "도구", text: `${p.id} ${p.name || ""} ${p.title_ko || ""} ${p.category || ""}`, title: p.title_ko || p.name || p.id, sub: p.category || "tool", run: () => openItemDrawer("plugin", p.id) })),
    ...state.socialAll.map((s) => ({ type: "소셜", text: `${s.title_ko || ""} ${s.summary_ko || ""} ${s.author || ""} ${s.platform || ""}`, title: s.title_ko || s.author, sub: s.platform || "social", run: () => openEntityDrawer(extractEntities(s.title_ko || "")[0] || s.author || "") })),
  ];
}

function renderCmdList() {
  const input = document.getElementById("bf3-cmd-input");
  const listEl = document.getElementById("bf3-cmd-list");
  const cntEl = document.getElementById("bf3-cmd-count");
  if (!input || !listEl || !cntEl) return;
  const q = input.value.trim().toLowerCase();
  state.cmdResults = buildCmdEntries().filter((it) => !q || it.text.toLowerCase().includes(q)).slice(0, 14);
  state.cmdIdx = Math.min(state.cmdIdx, Math.max(0, state.cmdResults.length - 1));
  cntEl.textContent = `${state.cmdResults.length}건`;
  if (!state.cmdResults.length) {
    listEl.innerHTML = `<div style="padding:24px;text-align:center;font-size:13px;color:var(--muted)">일치하는 결과가 없습니다.</div>`;
    return;
  }
  listEl.innerHTML = state.cmdResults.map((it, i) => `
    <button type="button" class="bf3-cmd-item ${i === state.cmdIdx ? "is-sel" : ""}" data-cmd-i="${i}" role="option" aria-selected="${i === state.cmdIdx}">
      <span class="bf3-cmd-type">${escapeHTML(it.type)}</span>
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHTML(it.title)}</span>
      <span class="bf3-mono" style="font-size:11px;color:var(--muted)">${escapeHTML(it.sub)}</span>
    </button>
  `).join("");
}

function openCmd() {
  const dlg = document.getElementById("bf3-cmd-dialog");
  const input = document.getElementById("bf3-cmd-input");
  if (!dlg || !input) return;
  if (!dlg.open) dlg.showModal();
  input.value = "";
  state.cmdIdx = 0;
  renderCmdList();
  input.focus();
}

function renderAll() {
  document.body.classList.toggle("is-l2", state.density === "l2");
  updateSavedCount();
  renderToolbar();
  renderNewsStack();
  renderQuadrant();
  renderStarboardTop();
  renderToolsTop();
  renderShares();
  renderPulse();
  renderModelTable();
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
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
      return {
        id,
        stars: Number(last.stars || 0),
        delta_7d: Math.max(0, Number(last.stars || 0) - Number(prev.stars || 0)),
        desc: String(reposMap[id].desc_ko || reposMap[id].description || ""),
        language: reposMap[id].language || "",
        owner_avatar: reposMap[id].owner_avatar || "",
        spark: hist.slice(-14).map((p) => Number(p.stars || 0)),
      };
    })
    .sort((a, b) => b.delta_7d - a.delta_7d || b.stars - a.stars)
    .slice(0, 10);
  return {
    active_count: activeIds.length,
    gone_count: Object.keys(reposMap).length - activeIds.length,
    updated_date: summaryData?.updated_date || "",
    top,
  };
}

function lookupMetaForSave(type, id) {
  if (type === "star") {
    const r = state.starsTop.find((x) => x.id === id);
    return r ? { title: r.id, url: `https://github.com/${safeRepoId(r.id)}` } : {};
  }
  if (type === "social") {
    const s = state.socialAll.find((x) => x.id === id);
    return s ? { title: s.title_ko || s.author || s.id, url: s.url } : {};
  }
  if (type === "model") {
    const m = state.modelsAll.find((x) => x.model === id);
    return m ? { title: `${m.model} (${formatNum(m.arena_coding_elo)} Elo)`, url: m.openrouter_id ? `https://openrouter.ai/${m.openrouter_id}` : "https://openrouter.ai/rankings" } : {};
  }
  return {};
}

function bindEvents() {
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const ent = e.target.closest("[data-entity]");
    if (ent) {
      openEntityDrawer(ent.dataset.entity);
      return;
    }
    const openIt = e.target.closest("[data-open-item]");
    if (openIt) {
      const [type, ...rest] = openIt.dataset.openItem.split(":");
      openItemDrawer(type, rest.join(":"));
      return;
    }
    const saveBtn = e.target.closest("[data-save-id]");
    if (saveBtn) {
      const t = saveBtn.dataset.saveType;
      const id = saveBtn.dataset.saveId;
      toggleSaveItem(t, id, lookupMetaForSave(t, id));
      return;
    }
    const rmBtn = e.target.closest("[data-rm-id]");
    if (rmBtn) {
      toggleSaveItem(rmBtn.dataset.rmType, rmBtn.dataset.rmId);
      openSavedDrawer();
      return;
    }
    if (e.target.closest("#bf3-export-md")) {
      const md = `# AI위클리 저장함\n\n${getAllSavedItems().map((x) => `- [${x.type}] [${x.title}](${safeUrl(x.url)})`).join("\n")}`;
      navigator.clipboard?.writeText(md).catch(() => {});
      showToast("Markdown 목록을 복사했습니다.");
      return;
    }
    if (e.target.closest("#bf3-toggle-more-news")) {
      state.newsExpanded = !state.newsExpanded;
      renderNewsStack();
      return;
    }
    const modelNode = e.target.closest("[data-model-name]");
    if (modelNode) {
      state.activeModel = modelNode.dataset.modelName;
      renderQuadrant();
      return;
    }
    const sortTh = e.target.closest("[data-bf-sort]");
    if (sortTh) {
      const k = sortTh.dataset.bfSort;
      if (state.sortCol === k) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      else { state.sortCol = k; state.sortDir = "desc"; }
      renderModelTable();
      return;
    }
    const copyBtn = e.target.closest("[data-copy-cli]");
    if (copyBtn) {
      const cmd = copyBtn.dataset.copyCli || "";
      navigator.clipboard?.writeText(cmd).catch(() => {});
      showToast("검증된 설치 명령어를 복사했습니다.");
      return;
    }
    const cmdItem = e.target.closest("[data-cmd-i]");
    if (cmdItem) {
      const picked = state.cmdResults[Number(cmdItem.dataset.cmdI)];
      document.getElementById("bf3-cmd-dialog")?.close();
      if (picked) picked.run();
      return;
    }
    if (e.target.closest("[data-close]")) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openCmd();
      return;
    }
    if (e.key === "Escape") {
      closeDrawer();
      closeModal();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      const target = e.target instanceof Element ? e.target.closest("[data-model-name]") : null;
      if (target) {
        e.preventDefault();
        state.activeModel = target.dataset.modelName;
        renderQuadrant();
      }
    }
  });

  document.getElementById("bf3-in-range")?.addEventListener("input", (e) => {
    state.inTokensM = Number(e.target.value || 20);
    renderQuadrant();
    renderModelTable();
  });
  document.getElementById("bf3-out-range")?.addEventListener("input", (e) => {
    state.outTokensM = Number(e.target.value || 5);
    renderQuadrant();
    renderModelTable();
  });
  document.getElementById("bf3-toggle-quad")?.addEventListener("click", () => {
    state.quadView = state.quadView === "chart" ? "list" : "chart";
    renderQuadrant();
  });
  document.getElementById("bf3-density-l0")?.addEventListener("click", () => {
    state.density = "l0";
    document.getElementById("bf3-density-l0")?.setAttribute("aria-pressed", "true");
    document.getElementById("bf3-density-l2")?.setAttribute("aria-pressed", "false");
    renderAll();
  });
  document.getElementById("bf3-density-l2")?.addEventListener("click", () => {
    state.density = "l2";
    document.getElementById("bf3-density-l0")?.setAttribute("aria-pressed", "false");
    document.getElementById("bf3-density-l2")?.setAttribute("aria-pressed", "true");
    renderAll();
  });
  document.getElementById("bf3-only-new")?.addEventListener("click", (e) => {
    state.onlyNew = !state.onlyNew;
    e.currentTarget.setAttribute("aria-pressed", String(state.onlyNew));
    renderNewsStack();
  });

  document.getElementById("bf3-open-cmd")?.addEventListener("click", openCmd);
  document.getElementById("bf3-cmd-close")?.addEventListener("click", () => document.getElementById("bf3-cmd-dialog")?.close());
  document.getElementById("bf3-cmd-input")?.addEventListener("input", () => { state.cmdIdx = 0; renderCmdList(); });
  document.getElementById("bf3-cmd-input")?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); state.cmdIdx = Math.min(state.cmdResults.length - 1, state.cmdIdx + 1); renderCmdList(); }
    if (e.key === "ArrowUp") { e.preventDefault(); state.cmdIdx = Math.max(0, state.cmdIdx - 1); renderCmdList(); }
    if (e.key === "Enter") {
      e.preventDefault();
      const picked = state.cmdResults[state.cmdIdx];
      document.getElementById("bf3-cmd-dialog")?.close();
      if (picked) picked.run();
    }
  });
  document.getElementById("bf3-cmd-dialog")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });

  document.getElementById("bf3-open-saved")?.addEventListener("click", openSavedDrawer);
  document.getElementById("bf3-open-health")?.addEventListener("click", openHealthDrawer);
  document.getElementById("bf3-drawer-close")?.addEventListener("click", closeDrawer);
  document.getElementById("bf3-drawer-backdrop")?.addEventListener("click", closeDrawer);
}

async function loadStarsTop() {
  try {
    const topData = await fetchJson("data/briefing_stars_top.json");
    if (Array.isArray(topData?.top) && topData.top.length) {
      return { ...topData, usedFallback: false };
    }
  } catch {}
  try {
    const summary = await fetchJson("data/stars_summary.json");
    return { ...normalizeFallbackStars(summary), usedFallback: true };
  } catch {
    return { active_count: 0, gone_count: 0, updated_date: "", top: [], usedFallback: true };
  }
}

async function init() {
  document.querySelectorAll(".ssr-snapshot").forEach((el) => el.remove());
  bindThemeToggle();
  bindEvents();

  const [newsRes, bmRes, latestRes, starsData, socialRes] = await Promise.all([
    fetchJson("data/news_latest.json").catch(() => null),
    fetchJson("data/benchmarks_latest.json").catch(() => null),
    fetchJson("data/latest.json").catch(() => null),
    loadStarsTop(),
    fetchJson("data/social_latest.json").catch(() => null),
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
    usedFallback: !!starsData?.usedFallback,
    updatedDate: starsData?.updated_date || "",
  };

  state.modelsAll = Array.isArray(bmRes?.model_benchmarks) ? bmRes.model_benchmarks : [];
  state.modelsQuad = state.modelsAll
    .filter((m) => Number.isFinite(Number(m.arena_coding_elo)) && Number(m.pricing_in_1m) > 0 && Number(m.pricing_out_1m) > 0)
    .sort((a, b) => Number(b.arena_coding_elo) - Number(a.arena_coding_elo))
    .slice(0, 8);
  state.activeModel = state.modelsQuad[0]?.model || null;
  state.shares = Array.isArray(bmRes?.market_shares) ? bmRes.market_shares : [];
  state.shareSources = Array.isArray(bmRes?.sources) ? bmRes.sources.filter((s) => s.category === "share") : [];

  state.socialMeta = socialRes;
  state.socialAll = Array.isArray(socialRes?.items) ? socialRes.items : [];

  const updatedDate =
    newsRes?.version?.replace(/^v/, "") ||
    (newsRes?.generated_at || latestRes?.generated_at || "").slice(0, 10) ||
    "—";
  const updatedEl = document.getElementById("bf-updated-at");
  if (updatedEl) updatedEl.textContent = updatedDate;

  const summaryMetaEl = document.getElementById("bf-summary-meta");
  if (summaryMetaEl) {
    const pCount = state.pluginsRising.length + state.pluginsClassic.length;
    summaryMetaEl.textContent = `뉴스 ${state.newsAll.length}건 · 도구 ${pCount}개 · 모델 ${state.modelsAll.length}개 · 스타보드 ${state.starsMeta.activeCount}개`;
  }

  const quadAsOf = document.getElementById("bf3-quad-asof");
  if (quadAsOf && bmRes?.updated_at) {
    quadAsOf.textContent = `LMArena · AA · LiveBench · OpenRouter (${String(bmRes.updated_at).slice(0, 10)})`;
  }

  computeLastSeenDelta();
  renderAll();
}

init();
