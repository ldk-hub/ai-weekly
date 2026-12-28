#!/usr/bin/env node
// Deterministic collector: GitHub search + HN Algolia → data/candidates.json
// LLM 없이 사실 데이터만 수집. 큐레이션(한글화·분류)은 curate.js 가 담당.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, ".tmp", "candidates.json");
const { load: loadLedger, velocity, scoreVelocity } = require("../stars/build-stars-ledger");
const { resolveGitHubToken } = require("../core/github-token");
const { atomicWriteJson } = require("../core/io");
const GH_TOKEN = resolveGitHubToken();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GH_QUERY_DELAY_MS = Number(process.env.TRENDS_GH_DELAY_MS || 350);
const MIN_PUBLISH_STARS = 500;
const SUPERNOVA_MIN_STARS = 200;

// 단일 단어 범용 리포명(예: owner/mcp, owner/skills, owner/claude)은 본문 오탐 방지를 위해 owner/repo 풀네임만 매칭
const GENERIC_REPO_NAMES = new Set([
  "ai", "cli", "mcp", "code", "core", "hub", "app", "kit", "sdk", "api", "bot", "dev",
  "claude", "agent", "agents", "skill", "skills", "server", "servers", "client", "tools",
  "tool", "plugin", "plugins", "harness", "prompt", "prompts", "memory", "router",
  "search", "studio", "bridge", "runner", "helper", "config", "template", "awesome",
  "workflow", "workflows", "context", "models", "model", "chat", "docs", "guide",
]);

function escapeRegExp(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 소셜/HN 텍스트가 특정 GitHub 리포지토리를 실제로 언급하는지 정밀 판별합니다.
 * - owner/repo 풀네임: 대소문자 무시 포함 일치
 * - bare repo.name: 5자 이상 & 범용 단어 제외 & 단어 경계 일치 시에만 인정
 */
function matchesRepoMention(text, repo) {
  const hay = String(text || "").toLowerCase();
  if (!hay || !repo) return false;
  const idLower = String(repo.id || "").toLowerCase();
  if (idLower && hay.includes(idLower)) return true;

  const nameLower = String(repo.name || "").toLowerCase();
  if (!nameLower || nameLower.length < 5 || GENERIC_REPO_NAMES.has(nameLower)) return false;
  const boundaryRe = new RegExp(`(?<![a-z0-9_-])${escapeRegExp(nameLower)}(?![a-z0-9_-])`, "i");
  return boundaryRe.test(hay);
}

function isEligibleCandidate(c) {
  if (c.stars >= MIN_PUBLISH_STARS) return true;
  const socialSourcesCount = (c.threads?.length ? 1 : 0) +
    (c.instagram?.length ? 1 : 0) +
    (c.x?.length ? 1 : 0) +
    (c.bluesky?.length ? 1 : 0) +
    (c.reddit?.length ? 1 : 0) +
    (c.hn?.length ? 1 : 0);
  const isNew = c.created_days_ago != null && c.created_days_ago <= 30;
  return isNew && socialSourcesCount >= 2 && c.stars >= SUPERNOVA_MIN_STARS;
}

const WEEK_AGO = new Date(Date.now() - 7 * 24 * 3600 * 1000);
const WEEK_AGO_ISO = WEEK_AGO.toISOString().slice(0, 10);
const MONTH_AGO_ISO = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

// sort=stars 로만 돌리면 후보 풀이 거대 리포로만 채워진다 — 신생 진입 경로를 함께 둔다
const GH_QUERIES = [
  { q: `claude-code in:name,description,topics pushed:>${WEEK_AGO_ISO}`, sort: "stars" },
  { q: `topic:claude-code`, sort: "stars" },
  { q: `topic:mcp-server pushed:>${WEEK_AGO_ISO}`, sort: "stars" },
  { q: `"claude code" skill in:name,description created:>${WEEK_AGO_ISO}`, sort: "stars" },
  { q: `"claude" agent harness in:name,description pushed:>${WEEK_AGO_ISO}`, sort: "stars" },
  { q: `topic:claude-skills`, sort: "stars" },
  { q: `claude-code in:name,description,topics pushed:>${WEEK_AGO_ISO}`, sort: "updated" },
  { q: `topic:claude-code pushed:>${WEEK_AGO_ISO}`, sort: "updated" },
  { q: `claude-code in:name,description,topics created:>${MONTH_AGO_ISO} stars:>=3`, sort: "stars" },
  { q: `"claude code" skill in:name,description created:>${MONTH_AGO_ISO} stars:>=3`, sort: "updated" },
];

const HN_QUERIES = ["claude code", "mcp server", "claude skill", "claude agent", "ai agent", "coding agent"];

async function fetchWithRetry(url, init = {}, { maxAttempts = 3, label = "" } = {}) {
  const retryable = new Set([403, 429, 500, 502, 503, 504]);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
      if (res.ok) return res;
      const remaining = res.headers?.get?.("x-ratelimit-remaining");
      const retryAfter = Number(res.headers?.get?.("retry-after") || 0);
      const isRateLimit = res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter > 0));
      if ((isRateLimit || retryable.has(res.status)) && attempt < maxAttempts - 1) {
        let waitMs = Math.min(15000, 1500 * (2 ** attempt));
        if (retryAfter > 0) waitMs = Math.min(15000, retryAfter * 1000);
        console.warn(`[retry ${attempt + 1}/${maxAttempts - 1}] ${label} HTTP ${res.status} — ${Math.round(waitMs / 1000)}s 대기`);
        await sleep(waitMs);
        continue;
      }
      return res;
    } catch (e) {
      if (attempt < maxAttempts - 1) {
        await sleep(1200 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
  throw new Error(`${label} failed after retries`);
}

async function ghSearch(q, sort = "stars", queryErrors = []) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=${sort}&order=desc&per_page=30`;
  try {
    const res = await fetchWithRetry(
      url,
      {
        headers: {
          ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}),
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      },
      { label: `gh:${q.slice(0, 40)}` },
    );
    if (!res.ok) {
      const msg = `gh search failed (${res.status}): ${q}`;
      console.warn(msg);
      queryErrors.push(msg);
      return [];
    }
    const body = await res.json();
    return body.items || [];
  } catch (e) {
    const msg = `gh search error (${e.message}): ${q}`;
    console.warn(msg);
    queryErrors.push(msg);
    return [];
  }
}

async function hnSearch(q, queryErrors = []) {
  const since = Math.floor(WEEK_AGO.getTime() / 1000);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=created_at_i>${since}&hitsPerPage=30`;
  try {
    const res = await fetchWithRetry(url, {}, { maxAttempts: 2, label: `hn:${q}` });
    if (!res.ok) {
      const msg = `hn search failed (${res.status}): ${q}`;
      console.warn(msg);
      queryErrors.push(msg);
      return [];
    }
    const body = await res.json();
    return body.hits || [];
  } catch (e) {
    const msg = `hn search error (${e.message}): ${q}`;
    console.warn(msg);
    queryErrors.push(msg);
    return [];
  }
}

function loadPrevStars() {
  const map = {};
  const latestPath = path.join(ROOT, "site", "public", "data", "latest.json");
  try {
    const d = JSON.parse(fs.readFileSync(latestPath, "utf8"));
    for (const item of [...(d.rising || []), ...(d.classic || [])]) {
      if (item.id && typeof item.stars === "number") map[item.id] = item.stars;
    }
  } catch (e) {
    console.warn("no previous latest.json:", e.message);
  }
  return map;
}

function loadStarsMeta() {
  const metaPath = path.join(ROOT, "data", "stars", "stars_meta.json");
  try {
    return JSON.parse(fs.readFileSync(metaPath, "utf8"));
  } catch (e) {
    return { repos: {} };
  }
}

function daysAgo(iso) {
  if (!iso) return null;
  return Math.round((Date.now() - Date.parse(iso)) / 86400000);
}

async function main() {
  if (!GH_TOKEN) {
    console.warn("GH_TOKEN not found, unauthenticated GitHub Search may be rate limited");
  }
  const prevStars = loadPrevStars();
  const ledger = loadLedger();
  const starsMeta = loadStarsMeta();
  const repos = new Map();
  const queryErrors = [];

  const toCandidate = (r) => ({
    id: r.full_name,
    name: r.name,
    owner: r.owner.login,
    url: r.html_url,
    description: r.description || "",
    topics: r.topics || [],
    stars: r.stargazers_count,
    prev_stars: prevStars[r.full_name] ?? null,
    v7d: velocity(ledger, r.full_name, r.stargazers_count, TODAY).v7d,
    created_at: r.created_at,
    created_days_ago: daysAgo(r.created_at),
    pushed_at: r.pushed_at,
    pushed_days_ago: daysAgo(r.pushed_at),
    language: r.language,
    hn: [],
    x: [],
    bluesky: [],
    reddit: [],
    threads: [],
    instagram: [],
  });

  for (const [idx, { q, sort }] of GH_QUERIES.entries()) {
    if (idx > 0 && GH_QUERY_DELAY_MS > 0) await sleep(GH_QUERY_DELAY_MS);
    for (const r of await ghSearch(q, sort, queryErrors)) {
      if (r.fork || r.archived) continue;
      if (starsMeta.repos?.[r.full_name]?.suspect) {
        console.warn(`[collect] skipping suspect repo: ${r.full_name} (${starsMeta.repos[r.full_name].suspect})`);
        continue;
      }
      if (repos.has(r.full_name)) continue;
      repos.set(r.full_name, toCandidate(r));
    }
  }

  // 이전 주 등재 리포 + stars_ledger.json 주간 급등 리포(v7d >= 300) 시딩 (동시성 4 제한)
  const SEED_EXCLUDE_IDS = new Set([
    "ruvnet/RuView",
    "binkljinokef/hyperframes",
    "zhaoyang51/vpn-tizi-fanqiang",
    "xuliang2024/lowb",
    "TestingSpecialist999/Global-AI-API-Gateway-Rankings",
    "Gathin23/cleanyourtv",
    "simbasjungles/free-my-tv",
    "Ansub/tv-detox",
    "Seagey/couch-tv",
  ]);
  const isRelevantPluginRepo = (id, meta = {}) => {
    if (!id || SEED_EXCLUDE_IDS.has(id)) return false;
    const text = `${id} ${meta.desc_ko || ""} ${meta.description || ""} ${(meta.topics || []).join(" ")}`.toLowerCase();
    return /\b(ai|llm|agent|agents|skill|skills|mcp|harness|claude|codex|cursor|gemini|openai|gpt|prompt|coding|cli|eval|workflow|automation)\b/.test(text);
  };

  const ledgerSurgers = [];
  for (const [id, samples] of Object.entries(ledger || {})) {
    if (!Array.isArray(samples) || samples.length < 2) continue;
    const meta = starsMeta.repos?.[id] || {};
    if (meta.gone || meta.suspect) continue;
    if (!isRelevantPluginRepo(id, meta)) continue;
    if (repos.has(id) || prevStars[id] != null) continue;
    const latestSample = samples[samples.length - 1];
    const v = velocity(ledger, id, latestSample.stars, latestSample.date);
    if (v.v7d && v.v7d >= 300) {
      ledgerSurgers.push({ id, v7d: v.v7d });
    }
  }
  ledgerSurgers.sort((a, b) => b.v7d - a.v7d);
  const ledgerSeedIds = ledgerSurgers.slice(0, 25).map((x) => x.id);

  const prevIdsToFetch = [...new Set([...Object.keys(prevStars), ...ledgerSeedIds])].filter((id) => {
    if (starsMeta.repos?.[id]?.suspect) {
      console.warn(`[collect] skipping suspect prev repo: ${id}`);
      return false;
    }
    return !repos.has(id);
  });
  if (ledgerSeedIds.length) {
    console.log(`[collect] stars_ledger 주간 급등 시딩 ${ledgerSeedIds.length}건 병합 조회`);
  }
  for (let i = 0; i < prevIdsToFetch.length; i += 4) {
    const slice = prevIdsToFetch.slice(i, i + 4);
    await Promise.all(slice.map(async (id) => {
      try {
        const res = await fetchWithRetry(
          `https://api.github.com/repos/${id}`,
          {
            headers: { ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}), Accept: "application/vnd.github+json" },
          },
          { maxAttempts: 2, label: `prev:${id}` },
        );
        if (!res.ok) return; // 404 = 죽은 리포, 자연 탈락
        const r = await res.json();
        if (r.fork || r.archived) return;
        repos.set(r.full_name, toCandidate(r));
      } catch (e) {
        console.warn(`[collect] prev repo fetch failed (${id}): ${e.message}`);
      }
    }));
  }

  // HN buzz 매칭: 스토리 URL/제목에 리포가 언급되면 evidence 로 붙임
  for (const q of HN_QUERIES) {
    for (const hit of await hnSearch(q, queryErrors)) {
      const text = `${hit.title || ""} ${hit.url || ""}`;
      for (const repo of repos.values()) {
        if (matchesRepoMention(text, repo)) {
          const url = `https://news.ycombinator.com/item?id=${hit.objectID}`;
          if (!repo.hn.some((h) => h.url === url)) {
            repo.hn.push({
              title: hit.title,
              url,
              points: hit.points || 0,
              comments: hit.num_comments || 0,
            });
          }
        }
      }
    }
  }

  // 1차 우선: Scrapling & 데일리 아카이브/소셜 후보(Threads, X, Instagram, Reddit) 주간 크로스 매칭
  const archiveDir = path.join(ROOT, "data", "archive");
  const recentNewsItems = [];
  try {
    const files = fs.readdirSync(archiveDir)
      .filter((f) => /^news_\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .slice(-7);
    for (const f of files) {
      try {
        const d = JSON.parse(fs.readFileSync(path.join(archiveDir, f), "utf8"));
        for (const item of d.news || []) recentNewsItems.push(item);
      } catch {}
    }
  } catch {}

  const newsCandidatesPath = path.join(ROOT, ".tmp", "news_candidates.json");
  if (fs.existsSync(newsCandidatesPath)) {
    try {
      const nc = JSON.parse(fs.readFileSync(newsCandidatesPath, "utf8"));
      for (const item of (nc.candidates || nc || [])) recentNewsItems.push(item);
    } catch {}
  }

  const socialArchiveDir = path.join(ROOT, "data", "social");
  try {
    const sFiles = fs.readdirSync(socialArchiveDir)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .slice(-7);
    for (const f of sFiles) {
      try {
        const d = JSON.parse(fs.readFileSync(path.join(socialArchiveDir, f), "utf8"));
        for (const p of d.items || []) {
          recentNewsItems.push({
            source: p.platform,
            title: (p.title_ko || p.text || "").split("\n")[0].slice(0, 100),
            body: `${p.summary_ko || ""} ${p.text || ""}`,
            url: p.url,
            author: p.author,
            metrics: p.metrics,
          });
        }
      } catch {}
    }
  } catch {}

  const socialCandidatesPath = path.join(ROOT, "data", "social_candidates.json");
  if (fs.existsSync(socialCandidatesPath)) {
    try {
      const sc = JSON.parse(fs.readFileSync(socialCandidatesPath, "utf8"));
      for (const p of (sc.posts || [])) {
        recentNewsItems.push({
          source: p.platform,
          title: (p.text || "").split("\n")[0].slice(0, 100),
          body: p.text || "",
          url: p.url,
          author: p.author,
          metrics: p.metrics,
        });
      }
    } catch {}
  }

  for (const n of recentNewsItems) {
    const text = `${n.headline || n.title || ""} ${n.title_ko || ""} ${n.summary_ko || ""} ${n.body || n.body_ko || ""} ${n.url || ""}`.toLowerCase();
    const sourceLabel = (n.source || (n.sources && n.sources[0]) || "").toLowerCase();

    for (const repo of repos.values()) {
      if (matchesRepoMention(text, repo)) {
        const evidenceItem = {
          title: (n.headline || n.title_ko || n.title || "").slice(0, 100),
          url: n.url || `https://github.com/${repo.id}`,
          author: n.author || n.author_profile || "",
          points: (n.metrics?.likes || n.metrics?.points || 0),
          comments: (n.metrics?.comments || 0),
        };

        if (sourceLabel.includes("thread")) {
          if (!repo.threads.some((t) => t.url === evidenceItem.url)) repo.threads.push(evidenceItem);
        } else if (sourceLabel.includes("insta")) {
          if (!repo.instagram.some((i) => i.url === evidenceItem.url)) repo.instagram.push(evidenceItem);
        } else if (sourceLabel.includes("bluesky") || sourceLabel.includes("bsky")) {
          if (!repo.bluesky.some((b) => b.url === evidenceItem.url)) repo.bluesky.push(evidenceItem);
        } else if (sourceLabel.includes("x") || sourceLabel.includes("twitter")) {
          if (!repo.x.some((x) => x.url === evidenceItem.url)) repo.x.push(evidenceItem);
        } else if (sourceLabel.includes("reddit")) {
          if (!repo.reddit.some((r) => r.url === evidenceItem.url)) repo.reddit.push(evidenceItem);
        }
      }
    }
  }

  // 2차 폴백 보충: Agent-Reach (twitter-cli / rdt-cli) 가용 시 추가 검색 매칭
  let agentReach = null;
  try {
    agentReach = require("../core/agent_reach");
  } catch (e) {}

  if (agentReach) {
    const SOCIAL_QUERIES = ["claude code", "mcp server", "claude skill"];
    const isPermanentErr = (msg) => /쿠키 없음|not_authenticated|ENOENT|실행 실패/i.test(String(msg || ""));
    for (const q of SOCIAL_QUERIES) {
      try {
        const tweets = await agentReach.searchX(q, { max: 15 });
        for (const t of tweets || []) {
          const text = `${t.text || ""} ${(t.urls || []).join(" ")}`;
          for (const repo of repos.values()) {
            if (matchesRepoMention(text, repo)) {
              const url = t.url || `https://x.com/i/web/status/${t.id}`;
              if (!repo.x.some((x) => x.url === url)) {
                repo.x.push({
                  title: (t.text || "").slice(0, 100),
                  url,
                  author: t.author || "",
                  likes: t.likes || 0,
                  retweets: t.retweets || 0,
                });
              }
            }
          }
        }
      } catch (e) {
        console.warn("[collect:fallback] X buzz skipped:", e.message);
        if (isPermanentErr(e.message)) break;
      }
    }

    for (const q of SOCIAL_QUERIES) {
      try {
        const posts = await agentReach.searchReddit(q, { limit: 15 });
        for (const p of posts || []) {
          const text = `${p.title || ""} ${p.url || ""} ${p.selftext || ""}`;
          for (const repo of repos.values()) {
            if (matchesRepoMention(text, repo)) {
              const url = p.url || `https://reddit.com${p.permalink}`;
              if (!repo.reddit.some((r) => r.url === url)) {
                repo.reddit.push({
                  title: p.title || "",
                  url,
                  points: p.score || 0,
                  comments: p.num_comments || 0,
                });
              }
            }
          }
        }
      } catch (e) {
        console.warn("[collect:fallback] Reddit buzz skipped:", e.message);
        if (isPermanentErr(e.message)) break;
      }
    }
  }

  const all = [...repos.values()].filter((c) => c.stars >= 3); // 노이즈 컷
  const velMeta = scoreVelocity(all);
  for (const c of all) c.velocity_7d = c.v7d; // 하위 호환 필드명

  // 성장률만으로 자르면 신상이 100점에 몰려 풀 전체를 차지하고 classic 후보가 0 이 된다
  // (2026-08-04 실측: 60/60 이 30일 내 신상, 최대 1,658★, classic 발행 0건)
  // 발행 하한선 — scoreVelocity **뒤**에 적용한다. 위 `all` 풀에서 빼면 코호트 중앙값이
  // 움직여 무관한 항목의 velocity_score 까지 흔들린다 (velocity_score = 33.3*gr/med).
  //
  // 500★ 기본 하한선 + 초신성 패스 (Supernova Fast-Track):
  // 신생 리포(created_days_ago <= 30)이면서 다중 소셜 검증(threads, x, instagram, reddit, hn 중 2곳 이상)을
  // 획득한 경우 200★ 이상부터 발행 후보에 편입. (악성코드는 Phase 2 scan-install-entry.js에서 전수 차단)
  const listed = all.filter(isEligibleCandidate);

  const pick = new Map();
  const take = (list, n) => list.slice(0, n).forEach((c) => pick.set(c.id, c));
  const byVelocity = [...listed].sort((a, b) => b.velocity_score - a.velocity_score || (b.v7d || 0) - (a.v7d || 0) || b.stars - a.stars);
  const byWeeklyGain = [...listed].sort((a, b) => (b.v7d || 0) - (a.v7d || 0) || b.stars - a.stars);
  const byStars = [...listed].sort((a, b) => b.stars - a.stars);
  take(listed.filter((c) => prevStars[c.id] != null), 40); // 직전 주 등재분 = classic 연속성
  take(byVelocity, 40); // 성장률 기준 rising 후보
  take(byWeeklyGain, 25); // 주간 절대 스타 급등 후보 (동점 100점 밀림 방지)
  take(byStars, 20); // classic 후보 (성장률 낮아도 풀에 남긴다)
  const candidates = [...pick.values()].sort((a, b) => b.velocity_score - a.velocity_score || (b.v7d || 0) - (a.v7d || 0));

  if (candidates.length === 0) {
    console.error("no candidates collected — aborting so last week's data stays intact");
    process.exit(1);
  }

  atomicWriteJson(OUT, {
    collected_at: new Date().toISOString(),
    velocity: velMeta,
    query_errors: queryErrors,
    candidates,
  });
  console.log(
    `collected ${candidates.length}/${listed.length} candidates ` +
      `(${all.length - listed.length} cut by ${MIN_PUBLISH_STARS}★ floor) ` +
      `(median growth ${(velMeta.median_growth_rate * 100).toFixed(2)}%/week, ` +
      `${velMeta.measured} measured) → ${OUT}`
  );
  if (queryErrors.length) {
    console.warn(`[QUERY-FAIL] 수집 쿼리 ${queryErrors.length}건 실패:\n  - ${queryErrors.join("\n  - ")}`);
  }
}

module.exports = {
  matchesRepoMention,
  isEligibleCandidate,
  GENERIC_REPO_NAMES,
  MIN_PUBLISH_STARS,
  SUPERNOVA_MIN_STARS,
};

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
