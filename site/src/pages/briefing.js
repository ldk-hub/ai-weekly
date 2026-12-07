import { escapeHTML, sizedAvatarUrl, initAvatarFallback, openModalWithContent, closeModal } from "../shared/dom.js";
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

const state = {
  stories: [],
  storyIdx: 0,
  models: [],
  activeModel: null,
  inTokensM: 20,
  outTokensM: 5,
};

function safeUrl(url) {
  const u = String(url || "").trim();
  return /^https?:\/\//i.test(u) ? u : "#";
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

function parseBulletPoints(newsItem) {
  const raw = String(newsItem.summary_ko || "").trim();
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
  return [newsItem.headline || newsItem.title_ko || "상세 요약은 심층 읽기에서 확인할 수 있습니다."];
}

function formatInlineBold(text) {
  return escapeHTML(text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function shortSignalLabel(s) {
  const raw = String(s.signal_name || s.category_name || "핵심 신호").trim();
  const short = raw.split("·")[0].trim();
  return short || "핵심 신호";
}

function resolveCliCommand(item, repoUrl) {
  const hint = String(item.install_hint || "").trim();
  if (hint && /^(npx|npm|pnpm|yarn|bun|git|claude|uv|pip|brew|curl|docker|cargo)\b/i.test(hint)) {
    return hint;
  }
  return `git clone ${repoUrl}`;
}

function renderStory() {
  const barsEl = document.getElementById("bf-story-bars");
  const badgeEl = document.getElementById("bf-story-badge");
  const stepEl = document.getElementById("bf-story-step");
  const titleEl = document.getElementById("bf-story-title");
  const ptsEl = document.getElementById("bf-story-pts");
  if (!barsEl || !titleEl || !ptsEl) return;

  if (!state.stories.length) {
    titleEl.textContent = "표시할 브리핑 스토리가 없습니다.";
    ptsEl.innerHTML = "";
    return;
  }

  const total = state.stories.length;
  const idx = ((state.storyIdx % total) + total) % total;
  state.storyIdx = idx;
  const s = state.stories[idx];
  const pts = parseBulletPoints(s);
  const srcName = s.author_profile?.platform || s.sources?.[0]?.name || "AI 뉴스";

  barsEl.style.gridTemplateColumns = `repeat(${total}, 1fr)`;
  barsEl.innerHTML = state.stories
    .map((_, i) => `<button type="button" class="bf-sbar ${i < idx ? "is-done" : ""} ${i === idx ? "is-now" : ""}" data-story-idx="${i}" aria-label="${i + 1}번 브리핑 보기"><span></span></button>`)
    .join("");

  if (badgeEl) badgeEl.textContent = `${shortSignalLabel(s)} · ${srcName}`;
  if (stepEl) stepEl.textContent = `0${idx + 1} / 0${total}`;
  titleEl.textContent = s.title_ko || s.headline || "";
  ptsEl.innerHTML = pts
    .map((pt, i) => `<li><span class="bf-pt-idx">0${i + 1}</span><span>${formatInlineBold(pt)}</span></li>`)
    .join("");
}

function openStoryModal() {
  const s = state.stories[state.storyIdx];
  if (!s) return;
  const pts = parseBulletPoints(s);
  const srcName = s.author_profile?.platform || s.sources?.[0]?.name || "AI 뉴스";
  const url = safeUrl(s.url);
  const bodyText = String(s.body_ko || "").trim();
  const html = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <span class="bf-badge">${escapeHTML(shortSignalLabel(s))}</span>
      <span style="font-size:12.5px;color:var(--muted)">${escapeHTML(srcName)} · ${escapeHTML(s.publish_date || "")}</span>
    </div>
    <h2 id="modal-title" style="margin:0 0 14px;font-size:20px;line-height:1.35">${escapeHTML(s.title_ko || s.headline || "")}</h2>
    <ul class="bf-story-pts" style="margin-bottom:16px">
      ${pts.map((p, i) => `<li><span class="bf-pt-idx">0${i + 1}</span><span>${formatInlineBold(p)}</span></li>`).join("")}
    </ul>
    ${bodyText ? `<div style="font-size:14px;line-height:1.68;color:var(--ink-2);white-space:pre-line;margin-bottom:18px">${formatInlineBold(bodyText)}</div>` : ""}
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="bf-cta" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">원문 기사 열기 ↗</a>
      <a class="bf-ghost-btn" href="news">AI 뉴스 탭으로 이동</a>
    </div>
  `;
  openModalWithContent(html);
}

function shortenModelName(name) {
  return String(name || "")
    .replace(/^Claude\s+/i, "")
    .replace(/^Gemini\s+4\s+/i, "G4 ")
    .replace(/^Gemini\s+/i, "G ")
    .replace(/^GPT-/i, "GPT ")
    .slice(0, 14);
}

function renderQuadrant() {
  const svg = document.getElementById("bf-quadrant-svg");
  const info = document.getElementById("bf-quadrant-info");
  const inVal = document.getElementById("bf-in-val");
  const outVal = document.getElementById("bf-out-val");
  if (inVal) inVal.textContent = `${state.inTokensM}M`;
  if (outVal) outVal.textContent = `${state.outTokensM}M`;
  if (!svg || !info) return;

  const list = state.models;
  if (!list.length) {
    svg.innerHTML = "";
    info.textContent = "벤치마크 데이터를 불러올 수 없습니다.";
    return;
  }

  const costs = list.map((m) => state.inTokensM * m.pricing_in_1m + state.outTokensM * m.pricing_out_1m);
  const elos = list.map((m) => m.arena_coding_elo);
  const minC = Math.max(1, Math.min(...costs) * 0.78);
  const maxC = Math.max(...costs) * 1.15;
  const minE = Math.min(...elos) - 18;
  const maxE = Math.max(...elos) + 18;

  const xPos = (c) => {
    const denom = Math.log10(maxC) - Math.log10(minC) || 1;
    return 40 + ((Math.log10(Math.max(1, c)) - Math.log10(minC)) / denom) * 348;
  };
  const yPos = (e) => 160 - ((e - minE) / (maxE - minE || 1)) * 132;

  const gridLines = [0.25, 0.5, 0.75]
    .map((r) => {
      const y = (28 + r * 132).toFixed(1);
      return `<line x1="40" y1="${y}" x2="400" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3"/>`;
    })
    .join("");

  const placed = [];
  const nodes = list
    .map((m, i) => {
      const cx = xPos(costs[i]);
      const cy = yPos(m.arena_coding_elo);
      const active = m.model === state.activeModel;
      const col = PROVIDER_COLORS[m.provider] || "#94a3b8";
      let ly = cy - 10;
      if (placed.some((p) => Math.abs(p.x - cx) < 54 && Math.abs(p.y - ly) < 13)) {
        ly = cy + 16;
      }
      placed.push({ x: cx, y: ly });
      const short = shortenModelName(m.model);
      return `
        <g style="cursor:pointer" data-model-name="${escapeHTML(m.model)}" tabindex="0" role="button" aria-label="${escapeHTML(m.model)}">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="16" fill="transparent"/>
          ${active ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" fill="${col}" opacity="0.24"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${active ? 6.8 : 5}" fill="${col}" stroke="var(--bg)" stroke-width="1.4"/>
          <text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="${active ? "var(--ink)" : "var(--muted)"}" font-size="${active ? 10.5 : 9.2}" font-weight="${active ? 700 : 500}">${escapeHTML(short)}</text>
        </g>`;
    })
    .join("");

  svg.innerHTML = `
    ${gridLines}
    <line x1="40" y1="22" x2="40" y2="160" stroke="var(--soft)"/>
    <line x1="40" y1="160" x2="402" y2="160" stroke="var(--soft)"/>
    <text x="42" y="16" fill="var(--muted)" font-size="9.5">코딩 Elo ↑</text>
    <text x="398" y="177" text-anchor="end" fill="var(--muted)" font-size="9.5">월 예상 비용 ($) →</text>
    ${nodes}
  `;

  const cur = list.find((m) => m.model === state.activeModel) || list[0];
  const monthly = state.inTokensM * cur.pricing_in_1m + state.outTokensM * cur.pricing_out_1m;
  info.innerHTML = `
    <div>
      <strong>${escapeHTML(cur.model)}</strong>
      <span style="margin-left:6px;font-size:11.5px;color:var(--muted)">${escapeHTML(cur.provider)}</span>
    </div>
    <div style="font-family:var(--font-mono);font-size:12px;display:flex;gap:8px;align-items:center">
      <span style="color:var(--mint);font-weight:700">${cur.arena_coding_elo} Elo</span>
      <span style="color:var(--muted)">AA ${cur.aa_intelligence ?? "—"}</span>
      <strong style="color:var(--accent-text)">$${monthly.toFixed(0)}/월</strong>
    </div>
  `;
}

function renderRadar(latestData) {
  const el = document.getElementById("bf-radar-grid");
  if (!el) return;
  const rising = Array.isArray(latestData?.rising) ? latestData.rising.slice(0, 3) : [];
  if (!rising.length) {
    el.innerHTML = `<article class="card bf-mini-card"><p class="bf-mini-desc">주간 도구 데이터를 불러오지 못했습니다.</p></article>`;
    return;
  }

  el.innerHTML = rising
    .map((item, idx) => {
      const repoUrl = safeUrl(item.repo_url || item.official_url || `https://github.com/${item.id}`);
      const avatar = sizedAvatarUrl(item.thumbnail_url || (item.owner ? `https://github.com/${item.owner}.png` : ""), 64);
      const cli = resolveCliCommand(item, repoUrl);
      const v7d = Number(item.velocity_7d || 0);
      const velText = v7d > 0 ? `+${v7d.toLocaleString("en-US")}/w` : `★ ${Number(item.stars || 0).toLocaleString("en-US")}`;
      return `
        <article class="card bf-mini-card">
          <div class="bf-repo-head">
            <div class="bf-repo-id">
              <img class="bf-avatar" src="${escapeHTML(avatar)}" alt="" loading="lazy" data-avatar-fallback="default" />
              <div style="min-width:0">
                <div style="font-size:11px;font-weight:700;color:var(--accent-text)">${escapeHTML(String(item.category || "TOOL").toUpperCase())}</div>
                <div class="bf-repo-slug">${escapeHTML(item.id || item.name || "")}</div>
              </div>
            </div>
            <span class="rank-pill ${idx === 0 ? "is-top" : "is-hot"}">${escapeHTML(velText)}</span>
          </div>
          <a class="bf-mini-title" href="${escapeHTML(repoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(item.title_ko || item.name || item.id)}</a>
          <p class="bf-mini-desc">${escapeHTML(item.use_case || item.summary_ko || item.catchphrase || "")}</p>
          <button type="button" class="bf-cli-btn" data-copy-cli="${escapeHTML(cli)}" title="설치 명령어 복사">
            <span class="bf-cli-cmd">$ ${escapeHTML(cli)}</span>
            <span class="bf-cli-copy">복사</span>
          </button>
        </article>`;
    })
    .join("");
}

function buildSparklinePoints(hist) {
  const slice = hist.slice(-14);
  if (slice.length < 2) return "4,36 236,12";
  const vals = slice.map((h) => Number(h.stars || 0));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  return vals
    .map((v, i) => {
      const x = (4 + (i / (vals.length - 1)) * 232).toFixed(1);
      const y = (38 - ((v - min) / span) * 32).toFixed(1);
      return `${x},${y}`;
    })
    .join(" ");
}

function renderStarboardTop(summaryData) {
  const el = document.getElementById("bf-star-grid");
  if (!el) return;
  const reposMap = summaryData?.meta?.repos || {};
  const ledger = summaryData?.ledger || {};
  const top3 = Object.keys(reposMap)
    .filter((id) => !reposMap[id]?.gone && Array.isArray(ledger[id]) && ledger[id].length >= 2)
    .map((id) => {
      const hist = ledger[id];
      const last = hist[hist.length - 1];
      const prev = hist[Math.max(0, hist.length - 8)];
      const delta = Math.max(0, Number(last.stars || 0) - Number(prev.stars || 0));
      return { id, stars: Number(last.stars || 0), delta, hist, meta: reposMap[id] };
    })
    .sort((a, b) => b.delta - a.delta || b.stars - a.stars)
    .slice(0, 3);

  if (!top3.length) {
    el.innerHTML = `<article class="card bf-mini-card"><p class="bf-mini-desc">스타보드 데이터를 불러오지 못했습니다.</p></article>`;
    return;
  }

  el.innerHTML = top3
    .map((r, idx) => {
      const owner = r.id.split("/")[0] || "";
      const avatar = sizedAvatarUrl(r.meta.owner_avatar || (owner ? `https://github.com/${owner}.png` : ""), 64);
      const pts = buildSparklinePoints(r.hist);
      return `
        <article class="card bf-mini-card">
          <div class="bf-repo-head">
            <div class="bf-repo-id">
              <img class="bf-avatar" src="${escapeHTML(avatar)}" alt="" loading="lazy" data-avatar-fallback="default" />
              <div style="min-width:0">
                <div class="bf-repo-slug">${escapeHTML(r.id)}</div>
                <div style="font-family:var(--font-mono);font-size:12.5px;font-weight:700;color:var(--ink)">★ ${r.stars.toLocaleString("en-US")}</div>
              </div>
            </div>
            <span class="rank-pill ${idx === 0 ? "is-top" : "is-hot"}">+${r.delta.toLocaleString("en-US")}/wk</span>
          </div>
          <a class="bf-mini-title" href="https://github.com/${escapeHTML(r.id)}" target="_blank" rel="noopener noreferrer">${escapeHTML(r.meta.desc_ko || r.meta.description || r.id)}</a>
          <svg viewBox="0 0 240 42" style="width:100%;height:38px;margin-top:auto" aria-hidden="true">
            <polyline fill="none" stroke="var(--mint)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
          </svg>
        </article>`;
    })
    .join("");
}

function renderShares(bmData) {
  const el = document.getElementById("bf-share-list");
  if (!el) return;
  const shares = Array.isArray(bmData?.market_shares) ? bmData.market_shares.slice(0, 5) : [];
  if (!shares.length) {
    el.innerHTML = `<p class="bf-mini-desc">점유율 데이터를 불러오지 못했습니다.</p>`;
    return;
  }
  const maxPct = Math.max(...shares.map((s) => Number(s.share_pct || 0)), 1);
  el.innerHTML = shares
    .map((s) => {
      const pct = Number(s.share_pct || 0);
      const width = Math.max(4, Math.min(100, (pct / maxPct) * 100));
      const color = s.color || PROVIDER_COLORS[s.provider] || "#60a5fa";
      return `
        <div class="bf-share-row">
          <strong style="color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHTML(s.name)}</strong>
          <div class="bf-share-track"><div class="bf-share-fill" style="width:${width.toFixed(1)}%;background:${escapeHTML(color)}"></div></div>
          <span class="bf-share-val">${pct.toFixed(1)}%</span>
        </div>`;
    })
    .join("");
}

function renderPulse(socialData) {
  const el = document.getElementById("bf-pulse-list");
  if (!el) return;
  const items = Array.isArray(socialData?.items) ? socialData.items.slice(0, 3) : [];
  if (!items.length) {
    el.innerHTML = `<p class="bf-mini-desc">소셜 피드 데이터를 불러오지 못했습니다.</p>`;
    return;
  }
  const LABELS = { x: "X", threads: "Threads", reddit: "Reddit", instagram: "Instagram" };
  el.innerHTML = items
    .map((it) => {
      const plat = LABELS[it.platform] || it.platform || "Social";
      return `
        <a class="bf-pulse-item" href="${escapeHTML(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">
          <div class="bf-pulse-meta">
            <span><strong>${escapeHTML(plat)}</strong> · ${escapeHTML(it.author || "")}</span>
            <span>↗</span>
          </div>
          <div class="bf-pulse-title">${escapeHTML(it.title_ko || (it.text || "").slice(0, 80))}</div>
          ${it.summary_ko ? `<div class="bf-mini-desc">${escapeHTML(it.summary_ko)}</div>` : ""}
        </a>`;
    })
    .join("");
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function bindEvents() {
  document.addEventListener("click", (e) => {
    const stepBtn = e.target.closest("[data-story-idx]");
    if (stepBtn) {
      state.storyIdx = Number(stepBtn.dataset.storyIdx || 0);
      renderStory();
      return;
    }
    const modelNode = e.target.closest("[data-model-name]");
    if (modelNode) {
      state.activeModel = modelNode.dataset.modelName;
      renderQuadrant();
      return;
    }
    const copyBtn = e.target.closest("[data-copy-cli]");
    if (copyBtn) {
      const cmd = copyBtn.dataset.copyCli || "";
      navigator.clipboard?.writeText(cmd).catch(() => {});
      showToast("설치 명령어를 복사했습니다.");
      return;
    }
    if (e.target.closest("[data-close]")) {
      closeModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
    if (e.key === "Enter" || e.key === " ") {
      const modelNode = e.target.closest?.("[data-model-name]");
      if (modelNode) {
        e.preventDefault();
        state.activeModel = modelNode.dataset.modelName;
        renderQuadrant();
      }
    }
  });

  document.getElementById("bf-story-prev")?.addEventListener("click", () => {
    state.storyIdx -= 1;
    renderStory();
  });
  document.getElementById("bf-story-next")?.addEventListener("click", () => {
    state.storyIdx += 1;
    renderStory();
  });
  document.getElementById("bf-story-open")?.addEventListener("click", openStoryModal);

  document.getElementById("bf-in-range")?.addEventListener("input", (e) => {
    state.inTokensM = Number(e.target.value || 20);
    renderQuadrant();
  });
  document.getElementById("bf-out-range")?.addEventListener("input", (e) => {
    state.outTokensM = Number(e.target.value || 5);
    renderQuadrant();
  });
}

async function init() {
  document.querySelectorAll(".ssr-snapshot").forEach((el) => el.remove());
  bindThemeToggle();
  bindEvents();

  const [newsRes, bmRes, latestRes, starsRes, socialRes] = await Promise.allSettled([
    fetchJson("data/news_latest.json"),
    fetchJson("data/benchmarks_latest.json"),
    fetchJson("data/latest.json"),
    fetchJson("data/stars_summary.json"),
    fetchJson("data/social_latest.json"),
  ]);

  const newsData = newsRes.status === "fulfilled" ? newsRes.value : null;
  const bmData = bmRes.status === "fulfilled" ? bmRes.value : null;
  const latestData = latestRes.status === "fulfilled" ? latestRes.value : null;
  const starsData = starsRes.status === "fulfilled" ? starsRes.value : null;
  const socialData = socialRes.status === "fulfilled" ? socialRes.value : null;

  const updatedDate =
    newsData?.version?.replace(/^v/, "") ||
    (newsData?.generated_at || latestData?.generated_at || "").slice(0, 10) ||
    "—";
  const updatedEl = document.getElementById("bf-updated-at");
  if (updatedEl) updatedEl.textContent = updatedDate;

  const summaryMetaEl = document.getElementById("bf-summary-meta");
  if (summaryMetaEl) {
    const nCount = newsData?.news?.length || 0;
    const pCount = (latestData?.rising?.length || 0) + (latestData?.classic?.length || 0);
    const mCount = bmData?.model_benchmarks?.length || 0;
    summaryMetaEl.textContent = `뉴스 ${nCount}건 · 플러그인 ${pCount}개 · 프론티어 모델 ${mCount}개 통합 요약`;
  }

  if (Array.isArray(newsData?.news)) {
    state.stories = [...newsData.news]
      .sort((a, b) => Number(b.importance || 0) - Number(a.importance || 0))
      .slice(0, 4);
  }
  renderStory();

  if (Array.isArray(bmData?.model_benchmarks)) {
    state.models = bmData.model_benchmarks
      .filter((m) => Number.isFinite(m.arena_coding_elo) && Number(m.pricing_in_1m) > 0 && Number(m.pricing_out_1m) > 0)
      .sort((a, b) => b.arena_coding_elo - a.arena_coding_elo)
      .slice(0, 8);
    state.activeModel = state.models[0]?.model || null;
  }
  renderQuadrant();

  renderRadar(latestData);
  renderStarboardTop(starsData);
  renderShares(bmData);
  renderPulse(socialData);
}

init();
