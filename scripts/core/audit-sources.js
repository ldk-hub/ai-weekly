#!/usr/bin/env node
/**
 * scripts/core/audit-sources.js
 * AI Weekly 전 파이프라인(점유율·벤치마크·뉴스·소셜) 참조 매체의 응답 상태,
 * 파싱 가능 여부, 24h 신선도를 병렬 점검하고 .tmp/source_health.json 및 요약표를 출력합니다.
 */

const path = require("path");
const { atomicWriteJson } = require("./io");
const {
  parseArtificialAnalysisModels,
  parseArenaRatings,
  parseOpenRouterRequestShares,
  parseSweRebenchHtml,
  NPM_AI_SDK_BUCKETS,
} = require("../benchmarks/fetch-openrouter");
const { CURATED_FEEDS, OPTIONAL_FEEDS } = require("../news/collect_news");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_PATH = path.join(ROOT, ".tmp", "source_health.json");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function classifySourceResult({ ok, status = 0, parsedCount = 0, within24h = null, required = true, manualOnly = false }) {
  if (!ok || status === 403 || status === 429 || status === 0 || status >= 400) {
    return "BLOCKED";
  }
  if (manualOnly) {
    return "FROZEN";
  }
  if (parsedCount <= 0) {
    return required ? "FROZEN" : "QUIET";
  }
  if (within24h === 0) {
    return required ? "DEGRADED" : "QUIET";
  }
  return "HEALTHY";
}

function countFeedDates(xmlText) {
  const now = Date.now();
  const matches = xmlText.match(/<(?:pubDate|published|updated|dc:date)>([^<]+)<\/(?:pubDate|published|updated|dc:date)>/gi) || [];
  const timestamps = matches
    .map((m) => Date.parse(m.replace(/<[^>]+>/g, "").trim()))
    .filter((ms) => Number.isFinite(ms));
  const within24h = timestamps.filter((ms) => now - ms <= 24 * 3600 * 1000).length;
  const newest = timestamps.length ? new Date(Math.max(...timestamps)).toISOString().slice(0, 10) : null;
  return { totalDates: timestamps.length, within24h, newest };
}

async function fetchWithProbeTimeout(url, timeoutMs = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xml,application/json,*/*" },
      signal: ac.signal,
      redirect: "follow",
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    return { ok: false, status: 0, text: "", error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

function buildProbeSpecs() {
  const specs = [
    // 점유율 (3종)
    {
      pipeline: "benchmarks-share",
      id: "similarweb",
      name: "Similarweb",
      url: "https://www.similarweb.com/top-websites/ai-chatbots-and-tools/",
      required: true,
      manualOnly: true,
      inspect: (r) => ({ parsedCount: r.text.length > 200 ? 1 : 0, detail: "월간 공표 수동 확인(HTML에 % 미포함)" }),
    },
    {
      pipeline: "benchmarks-share",
      id: "npm_sdk",
      name: "npm AI SDK (@ai-sdk)",
      url: "https://api.npmjs.org/downloads/point/last-month/@ai-sdk/openai",
      required: true,
      inspect: (r) => {
        try {
          const j = JSON.parse(r.text);
          const dl = Number(j?.downloads || 0);
          const count = Object.values(NPM_AI_SDK_BUCKETS).flat().length;
          return { parsedCount: dl > 0 ? count : 0, newest: j?.end || null, detail: `openai=${dl.toLocaleString("en-US")} (${j?.end || "-"})` };
        } catch {
          return { parsedCount: 0, detail: "JSON 파싱 실패" };
        }
      },
    },
    {
      pipeline: "benchmarks-share",
      id: "openrouter_rankings",
      name: "OpenRouter Rankings",
      url: "https://openrouter.ai/rankings",
      required: true,
      inspect: (r) => {
        const parsed = parseOpenRouterRequestShares(r.text);
        const count = parsed ? Object.keys(parsed).length : 0;
        return { parsedCount: count, detail: parsed ? `ChatGPT ${parsed.ChatGPT}% / DeepSeek ${parsed.DeepSeek}%` : "request_count 0건" };
      },
    },
    // 벤치마크 (5종)
    {
      pipeline: "benchmarks-model",
      id: "arena",
      name: "LMArena Chat",
      url: "https://arena.ai/leaderboard/chat/text",
      required: true,
      inspect: (r) => {
        const ratings = parseArenaRatings(r.text);
        return { parsedCount: ratings.size, detail: `${ratings.size}종 레이팅` };
      },
    },
    {
      pipeline: "benchmarks-model",
      id: "artificial_analysis",
      name: "Artificial Analysis",
      url: "https://artificialanalysis.ai/leaderboards/models",
      required: true,
      inspect: (r) => {
        const aa = parseArtificialAnalysisModels(r.text);
        return { parsedCount: aa.byName.size, detail: `${aa.byName.size}종 모델` };
      },
    },
    {
      pipeline: "benchmarks-model",
      id: "livebench",
      name: "LiveBench 2.0",
      url: "https://livebench.ai/",
      required: true,
      inspect: (r) => ({ parsedCount: /main\.[a-z0-9]+\.js/i.test(r.text) ? 1 : 0, detail: "번들 JS 감지" }),
    },
    {
      pipeline: "benchmarks-model",
      id: "swe_rebench",
      name: "SWE-rebench",
      url: "https://swe-rebench.com/",
      required: true,
      inspect: (r) => {
        const swe = parseSweRebenchHtml(r.text);
        return { parsedCount: swe.byName.size, newest: swe.releaseDate, detail: `${swe.byName.size}종 (${swe.releaseDate || "-"})` };
      },
    },
    {
      pipeline: "benchmarks-model",
      id: "openrouter_api",
      name: "OpenRouter Models API",
      url: "https://openrouter.ai/api/v1/models",
      required: true,
      inspect: (r) => {
        try {
          const j = JSON.parse(r.text);
          const n = Array.isArray(j?.data) ? j.data.length : 0;
          return { parsedCount: n, detail: `${n}개 모델` };
        } catch {
          return { parsedCount: 0, detail: "JSON 파싱 실패" };
        }
      },
    },
    // 뉴스 일간 필수 피드 (6종)
    ...CURATED_FEEDS.map((f) => ({
      pipeline: "news-daily",
      id: f.source,
      name: f.name,
      url: f.url,
      required: true,
      inspect: (r) => {
        const isXml = /<(?:rss|feed|rdf:rdf)\b/i.test(r.text.slice(0, 1200));
        if (!isXml) return { parsedCount: 0, within24h: 0, detail: "비XML 응답" };
        const d = countFeedDates(r.text);
        return { parsedCount: d.totalDates, within24h: d.within24h, newest: d.newest, detail: `24h=${d.within24h}건` };
      },
    })),
    // 공식 랩 선택 피드 (3종)
    ...OPTIONAL_FEEDS.map((f) => ({
      pipeline: "news-optional",
      id: f.label.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      name: f.label,
      url: f.url,
      required: false,
      inspect: (r) => {
        const isXml = /<(?:rss|feed|rdf:rdf)\b/i.test(r.text.slice(0, 1200));
        if (!isXml) return { parsedCount: 0, within24h: 0, detail: "비XML 응답" };
        const d = countFeedDates(r.text);
        return { parsedCount: d.totalDates, within24h: d.within24h, newest: d.newest, detail: `24h=${d.within24h}건` };
      },
    })),
    // 뉴스/소셜 API & 차단 모니터링
    {
      pipeline: "news-daily",
      id: "hackernews",
      name: "Hacker News Algolia",
      url: "https://hn.algolia.com/api/v1/search_by_date?query=LLM&tags=story&hitsPerPage=5",
      required: true,
      inspect: (r) => {
        try {
          const n = JSON.parse(r.text)?.hits?.length || 0;
          return { parsedCount: n, detail: `hits=${n}` };
        } catch {
          return { parsedCount: 0, detail: "JSON 파싱 실패" };
        }
      },
    },
    {
      pipeline: "social-api",
      id: "bluesky",
      name: "Bluesky Public API",
      url: "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=simonwillison.net&limit=5",
      required: true,
      inspect: (r) => {
        try {
          const n = JSON.parse(r.text)?.feed?.length || 0;
          return { parsedCount: n, detail: `feed=${n}` };
        } catch {
          return { parsedCount: 0, detail: "JSON 파싱 실패" };
        }
      },
    },
    {
      pipeline: "social-monitor",
      id: "reddit_rss",
      name: "Reddit RSS (비필수)",
      url: "https://www.reddit.com/r/LocalLLaMA/top/.rss?t=day",
      required: false,
      inspect: (r) => {
        const isXml = /<(?:rss|feed|rdf:rdf)\b/i.test(r.text.slice(0, 1200));
        return { parsedCount: isXml ? 1 : 0, detail: isXml ? "XML 정상" : "비XML/차단" };
      },
    },
  ];
  return specs;
}

async function auditSources({ strict = false, fetchFn = fetchWithProbeTimeout } = {}) {
  const specs = buildProbeSpecs();
  const startedAt = new Date().toISOString();
  const results = await Promise.all(
    specs.map(async (spec) => {
      const res = await fetchFn(spec.url);
      const info = res.ok ? spec.inspect(res) : { parsedCount: 0, detail: res.error || `HTTP ${res.status}` };
      const state = classifySourceResult({
        ok: res.ok,
        status: res.status,
        parsedCount: info.parsedCount ?? 0,
        within24h: info.within24h ?? null,
        required: spec.required,
        manualOnly: Boolean(spec.manualOnly),
      });
      return {
        pipeline: spec.pipeline,
        id: spec.id,
        name: spec.name,
        required: spec.required,
        status: res.status,
        state,
        parsedCount: info.parsedCount ?? 0,
        newest: info.newest || null,
        detail: info.detail || "",
        url: spec.url,
      };
    }),
  );

  const summary = results.reduce((acc, r) => {
    acc[r.state] = (acc[r.state] || 0) + 1;
    return acc;
  }, {});

  const report = { audited_at: startedAt, total: results.length, summary, results };
  atomicWriteJson(OUT_PATH, report);

  console.log(`\n| 파이프라인 | 매체 | 상태 | HTTP | 파싱/신선도 | 최신일 |`);
  console.log(`| --- | --- | --- | --- | --- | --- |`);
  for (const r of results) {
    console.log(`| ${r.pipeline} | ${r.name} | ${r.state} | ${r.status} | ${r.detail} | ${r.newest || "-"} |`);
  }
  console.log(`\n[audit:sources] 합계 ${results.length}종 · ${JSON.stringify(summary)} → ${OUT_PATH}`);

  if (strict && results.some((r) => r.required && r.state === "BLOCKED")) {
    const blocked = results.filter((r) => r.required && r.state === "BLOCKED").map((r) => r.id);
    console.error(`[audit:sources] 필수 매체 BLOCKED 감지: ${blocked.join(", ")}`);
    process.exit(1);
  }
  return report;
}

module.exports = { classifySourceResult, countFeedDates, buildProbeSpecs, auditSources };

if (require.main === module) {
  auditSources({ strict: process.argv.includes("--strict") }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
