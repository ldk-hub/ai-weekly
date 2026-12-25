#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const Parser = require("rss-parser");
const { loadSeeds, loadSeedRegistry } = require("./seeds");
const { collectInstagramEgo } = require("./ig_profile");
const { loadRecentCuratedIds } = require("./curate_social");
const { searchX } = require("../core/agent_reach");
const { fetchRawWithScraplingAsync, scrapeSocialAsync, runPythonScriptJson } = require("../core/scrapling_fetch");
const { atomicWriteJson } = require("../core/io");
const {
  normalizeTweet,
  normalizeScrapedX,
  normalizeThread,
  normalizeRedditItem,
  normalizeInstagram,
  normalizeBlueskyPost,
} = require("./normalize");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "data", "social_candidates.json");
const THREADS_SCRIPT = path.join(__dirname, "threads_profile.py");
const X_SCRIPT = path.join(__dirname, "x_profile.py");
const WINDOW_H = Number(process.env.SOCIAL_WINDOW_HOURS || 24);
const FALLBACK_WINDOW_H = Number(process.env.SOCIAL_FALLBACK_HOURS || 48);
const MIN_PER_REQUIRED_PLATFORM = Number(process.env.SOCIAL_MIN_PER_PLATFORM || 3);
const X_DELAY_MS = Number(process.env.SOCIAL_X_DELAY_MS || 4000);
const REDDIT_DELAY_MS = Number(process.env.SOCIAL_REDDIT_DELAY_MS || 3000);
const REDDIT_PER_SUB = Number(process.env.SOCIAL_REDDIT_LIMIT || 5);
const rssParser = new Parser({
  timeout: 15000,
  headers: { "User-Agent": "ai-weekly/1.0 (+https://github.com/ai-weekly)" },
  customFields: { item: [["media:thumbnail", "mediaThumbnail"]] },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isFeedXml(raw) {
  return typeof raw === "string" && /<(?:rss|feed|rdf:rdf)\b/i.test(raw.slice(0, 1200));
}

async function fetchRedditSub(sub) {
  const url = `https://www.reddit.com/r/${encodeURIComponent(sub)}/top/.rss?t=day`;

  // 1차 우선 시도: Scrapling (curl-cffi 브라우저 TLS 핑거프린트 위장, 비동기)
  try {
    const rawXml = await fetchRawWithScraplingAsync(url, { timeoutMs: 8000, silent: true });
    if (isFeedXml(rawXml)) {
      return await rssParser.parseString(rawXml);
    }
  } catch {
    // 2차 폴백으로 진행
  }

  // 2차 폴백: 기존 rssParser.parseURL (429 대기 1회 재시도; old.reddit.com .rss는 404/HTML 반환으로 제외)
  try {
    return await rssParser.parseURL(url);
  } catch (e) {
    if (String(e.message).includes("429")) {
      console.warn(`[social:reddit] r/${sub} 429 → 대기 후 재시도 (${url})`);
      await sleep(Math.max(REDDIT_DELAY_MS * 2, 10000));
      return await rssParser.parseURL(url);
    }
    throw e;
  }
}

async function collectReddit(subs) {
  const out = [];
  let consecutiveBlocked = 0;
  for (const [i, sub] of subs.entries()) {
    if (i > 0) await sleep(REDDIT_DELAY_MS);
    try {
      const feed = await fetchRedditSub(sub);
      out.push(...(feed.items || []).slice(0, REDDIT_PER_SUB).map((it) => normalizeRedditItem(it, sub)));
      consecutiveBlocked = 0;
    } catch (e) {
      console.warn(`[social:reddit] r/${sub} 실패: ${e.message}`);
      if (/429|403|non-XML/i.test(String(e.message || ""))) {
        consecutiveBlocked++;
        if (out.length === 0 && consecutiveBlocked >= 2) {
          console.warn("[social:reddit] 연속 HTTP 429/403 차단 감지 — 나머지 서브레딧 조기 중단");
          break;
        }
      }
    }
  }
  return out;
}

function dedupe(posts) {
  const seen = new Set();
  return posts.filter((p) => {
    const key = p.text.trim() || p.id;
    if (seen.has(p.id) || seen.has(key)) return false;
    seen.add(p.id).add(key);
    return true;
  });
}

async function runPythonScraper(scriptPath, handles, limit = 3) {
  if (!handles.length) return [];
  const res = await runPythonScriptJson(
    scriptPath,
    ["--users", handles.join(","), "--limit", String(limit)],
    { timeoutMs: 180000 },
  );
  return Array.isArray(res.items) ? res.items : [];
}

async function collectX(handles, since, maxWindow = Math.max(WINDOW_H, FALLBACK_WINDOW_H), deps = {}) {
  if (!handles || !handles.length) return [];
  const runScraper = deps.runPythonScraper || runPythonScraper;
  const searchXFn = deps.searchX || searchX;
  const sleepFn = deps.sleep || sleep;
  const minTarget = Math.min(deps.minTarget ?? MIN_PER_REQUIRED_PLATFORM, handles.length);
  const out = [];
  // 1차 최우선 수집: Scrapling X 프로필 스텔스 크롤러 (비로그인 우선)
  console.log("[social:x] 1차 Scrapling X 프로필 크롤러 최우선 실행...");
  try {
    const scraped = await runScraper(X_SCRIPT, handles, 5);
    out.push(...scraped.map(normalizeScrapedX));
  } catch (err) {
    console.warn(`[social:x] 1차 Scrapling 경고 (세션 폴백 진행): ${err.message}`);
  }

  // 2차 폴백: Scrapling 시간창 유효 결과가 목표 미달일 때 미수집 계정에 한해 Agent-Reach(쿠키 세션) 보충
  const validDated = filterByWindow(out, maxWindow);
  if (validDated.length < minTarget) {
    const covered = new Set(validDated.map((p) => String(p.author || "").replace(/^@/, "").toLowerCase()));
    const remaining = handles.filter((h) => !covered.has(String(h).replace(/^@/, "").toLowerCase()));
    const fallbackHandles = remaining.length ? remaining : handles;
    console.log(
      `[social:x] 1차 Scrapling 유효 ${validDated.length}건(목표 ${minTarget}건 미만) → 2차 Agent-Reach(searchX) 세션 폴백 실행 (${fallbackHandles.length}개 계정)...`,
    );
    for (const [i, h] of fallbackHandles.entries()) {
      if (i > 0) await sleepFn(X_DELAY_MS);
      try {
        const tweets = await searchXFn(`from:${h}`, { since, max: 10, type: "Latest", exclude: ["replies", "retweets"] });
        out.push(...(tweets || []).map(normalizeTweet));
      } catch (e) {
        console.warn(`[social:x:fallback] ${h} 실패: ${e.message}`);
        if (
          e.message.includes("쿠키 없음") ||
          e.message.includes("not_authenticated") ||
          e.message.includes("ENOENT") ||
          e.message.includes("실행 실패")
        ) {
          break;
        }
      }
    }
  }
  return dedupe(out);
}

async function collectThreads(handles, maxWindow = Math.max(WINDOW_H, FALLBACK_WINDOW_H), deps = {}) {
  if (!handles || !handles.length) return [];
  const runScraper = deps.runPythonScraper || runPythonScraper;
  const scrapeFn = deps.scrapeSocialAsync || scrapeSocialAsync;
  let out = [];
  try {
    const items = await runScraper(THREADS_SCRIPT, handles, 5);
    out = items.map(normalizeThread);
  } catch (e) {
    console.warn(`[social:threads] 1차 threads_profile 실패 (통합 브릿지/캐시 폴백 시도): ${e.message}`);
  }
  if (filterByWindow(out, maxWindow).length === 0) {
    try {
      const cachedOrScraped = await scrapeFn("threads", { users: handles, limit: 5, maxAgeHours: maxWindow });
      out = dedupe([...out, ...(cachedOrScraped || []).map(normalizeThread)]);
    } catch (e) {
      console.warn(`[social:threads:fallback] 2차 폴백 실패: ${e.message}`);
    }
  }
  return dedupe(out);
}

async function collectInstagram(handles, maxWindow, deps = {}) {
  if (!handles || !handles.length) return [];
  const scrapeFn = deps.scrapeSocialAsync || scrapeSocialAsync;
  const egoFn = deps.collectInstagramEgo || collectInstagramEgo;
  const minTarget = deps.minTarget ?? MIN_PER_REQUIRED_PLATFORM;

  // 1차 최우선 수집: 쿠키 유무와 무관하게 Scrapling 스텔스 크롤러 최우선 실행
  let scraped = [];
  console.log("[social:instagram] 1차 Scrapling Instagram 스텔스 크롤러 최우선 실행...");
  try {
    const raw = await scrapeFn("instagram", { users: handles, limit: 4, maxAgeHours: maxWindow });
    scraped = (raw || []).map(normalizeInstagram);
  } catch (e) {
    console.warn(`[social:instagram] 1차 Scrapling 경고 (세션 폴백 진행): ${e.message}`);
  }

  const validDated = filterByWindow(scraped, maxWindow);
  if (validDated.length >= minTarget) {
    console.log(`[social:instagram] 1차 Scrapling 단독 확보 완료 (${validDated.length}건 ≥ 목표 ${minTarget}건, 세션 폴백 생략)`);
    return dedupe(scraped);
  }

  // 2차 폴백: Scrapling 유효 게시물이 목표치 미만일 때만 ego-browser 로그인 세션으로 미수집 계정 보충
  const coveredHandles = new Set(validDated.map((p) => String(p.author || "").replace(/^@/, "").toLowerCase()));
  const remainingHandles = handles.filter((h) => !coveredHandles.has(String(h).replace(/^@/, "").toLowerCase()));
  const fallbackHandles = remainingHandles.length ? remainingHandles : handles;
  console.log(
    `[social:instagram] 1차 Scrapling 유효 ${validDated.length}건(목표 ${minTarget}건 미만) → 2차 ego-browser 로그인 세션 폴백 실행 (${fallbackHandles.length}개 계정)...`,
  );

  try {
    const egoItems = await egoFn(fallbackHandles, 3, maxWindow);
    return dedupe([...scraped, ...(egoItems || []).map(normalizeInstagram)]);
  } catch (e) {
    console.warn(`[social:instagram:fallback] 세션 폴백 실패 (Scrapling ${scraped.length}건 보존): ${e.message}`);
    return dedupe(scraped);
  }
}

async function collectBluesky(handles, maxWindow = Math.max(WINDOW_H, FALLBACK_WINDOW_H), deps = {}) {
  if (!handles || !handles.length) return [];
  const fetchImpl = deps.fetchImpl || fetch;
  const out = [];
  await Promise.all(
    handles.map(async (h) => {
      const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(h)}&limit=5&filter=posts_no_replies`;
      try {
        const res = await fetchImpl(url, {
          headers: { "User-Agent": "ai-weekly/1.0 (+https://github.com/ai-weekly)" },
          signal: AbortSignal.timeout(12000),
        });
        if (!res || !res.ok) {
          console.warn(`[social:bluesky] @${h} HTTP ${res?.status ?? 0}`);
          return;
        }
        const json = await res.json();
        const originals = (json?.feed || []).filter((f) => f && !f.reason && f.post);
        out.push(...originals.map((f) => normalizeBlueskyPost(f, h)).filter((p) => p.url && p.text));
      } catch (e) {
        console.warn(`[social:bluesky] @${h} 실패: ${e.message}`);
      }
    }),
  );
  return dedupe(out);
}

function filterByWindow(posts, hours) {
  const sinceMs = Date.now() - hours * 3600 * 1000;
  return posts.filter((p) => {
    const ms = Date.parse(p.publishedAt || "");
    return Number.isFinite(ms) && ms >= sinceMs;
  });
}

async function collect(opts = {}) {
  const seeds = loadSeeds();
  const archiveDir = opts.archiveDir || path.join(ROOT, "data", "social");
  const todayKst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const recentIds = loadRecentCuratedIds(archiveDir, todayKst);
  try {
    const reg = loadSeedRegistry();
    const discoveredCounts = Object.fromEntries(
      ["x", "threads", "instagram", "bluesky", "reddit"].map((p) => [p, (reg.discovered?.[p] || []).length]),
    );
    console.log(`[social] 활성 시드 (core+discovered): ${JSON.stringify({ x: seeds.x.length, threads: seeds.threads.length, instagram: seeds.instagram.length, bluesky: (seeds.bluesky || []).length, reddit: seeds.reddit.length })} · 신규발굴 포함 ${JSON.stringify(discoveredCounts)}`);
  } catch {}
  const maxWindow = Math.max(WINDOW_H, FALLBACK_WINDOW_H);
  const since = new Date(Date.now() - maxWindow * 3600 * 1000).toISOString().slice(0, 10);
  const [xPosts, threadPosts, bskyPosts, redditPosts, igPosts] = await Promise.all([
    process.env.SOCIAL_SKIP_X === "1" ? [] : collectX(seeds.x, since, maxWindow),
    process.env.SOCIAL_SKIP_THREADS === "1"
      ? []
      : collectThreads(seeds.threads, maxWindow),
    process.env.SOCIAL_SKIP_BLUESKY === "1"
      ? []
      : collectBluesky(seeds.bluesky || [], maxWindow),
    process.env.SOCIAL_SKIP_REDDIT === "1" ? [] : collectReddit(seeds.reddit || []),
    process.env.SOCIAL_SKIP_INSTAGRAM === "1"
      ? []
      : collectInstagram(seeds.instagram || [], maxWindow),
  ]);

  const deduped = dedupe([...xPosts, ...threadPosts, ...bskyPosts, ...redditPosts, ...igPosts]);
  const unique = deduped.filter((p) => !recentIds.has(p.id));
  const recentSkipped = deduped.length - unique.length;
  if (recentSkipped > 0) {
    console.log(`[social] 최근 7일 기배포 중복 ${recentSkipped}건 제외`);
  }
  let windowUsed = WINDOW_H;
  let posts = filterByWindow(unique, WINDOW_H);
  if (posts.length === 0 && FALLBACK_WINDOW_H > WINDOW_H) {
    windowUsed = FALLBACK_WINDOW_H;
    posts = filterByWindow(unique, FALLBACK_WINDOW_H);
    console.log(`[social] ${WINDOW_H}h 창 0건 → ${FALLBACK_WINDOW_H}h 창으로 1회 확장`);
  } else if (FALLBACK_WINDOW_H > WINDOW_H) {
    const fallbackPool = filterByWindow(unique, FALLBACK_WINDOW_H);
    const seenIds = new Set(posts.map((p) => p.id));
    for (const reqPlatform of ["instagram", "x", "threads"]) {
      const currentCount = posts.filter((p) => p.platform === reqPlatform).length;
      if (currentCount < MIN_PER_REQUIRED_PLATFORM) {
        const extras = fallbackPool
          .filter((p) => p.platform === reqPlatform && !seenIds.has(p.id))
          .slice(0, MIN_PER_REQUIRED_PLATFORM - currentCount);
        for (const ex of extras) {
          posts.push(ex);
          seenIds.add(ex.id);
        }
        if (extras.length) {
          console.log(`[social:${reqPlatform}] ${WINDOW_H}h 창 ${currentCount}건 → ${FALLBACK_WINDOW_H}h 보충 +${extras.length}건`);
        }
      }
    }
  }
  const finalDist = posts.reduce((acc, p) => ({ ...acc, [p.platform]: (acc[p.platform] || 0) + 1 }), {});
  console.log(`[social] 수집 원본 x=${xPosts.length} threads=${threadPosts.length} bluesky=${bskyPosts.length} reddit=${redditPosts.length} instagram=${igPosts.length} → ${windowUsed}h 최종 ${posts.length}건 (${JSON.stringify(finalDist)})`);
  return posts;
}

module.exports = { normalizeTweet, normalizeScrapedX, normalizeThread, normalizeRedditItem, normalizeInstagram, normalizeBlueskyPost, dedupe, filterByWindow, collectX, collectThreads, collectBluesky, collectInstagram, collect };

if (require.main === module) {
  (async () => {
    if (process.argv.includes("--discover")) {
      const { discoverSeeds } = require("./discover_seeds");
      await discoverSeeds();
    }
    const posts = await collect();
    if (posts.length === 0) {
      console.error("[social] 수집 결과 0건 — 기존 data/social_candidates.json 보존을 위해 저장 중단");
      process.exit(1);
    }
    atomicWriteJson(OUT, { collectedAt: new Date().toISOString(), posts });
    console.log(`[social] 저장: ${OUT}`);
    process.exit(0);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
