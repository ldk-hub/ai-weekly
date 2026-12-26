#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test } = require("node:test");

const { callGeminiJson, parseJsonLoose } = require("./gemini-client");
const { buildSafeEnv, resolveBinPath } = require("./agent_reach");
const { readFreshSocialCache, writeSocialCache, parseLastJsonLine } = require("./scrapling_fetch");
const { atomicWriteJson } = require("./io");
const { fetchRepo, mergeMetaOnRename } = require("../stars/collect-stars");
const { matchesRepoMention } = require("../plugins/collect");
const { derivedPaths } = require("../plugins/scan-install-entry");
const { groundTruthMerge, findValidationErrors } = require("../plugins/curate");
const { validateBenchmarksData } = require("../benchmarks/curate-benchmarks");
const {
  syncLeaderboards,
  findBestOpenRouterMatch,
  parseOpenRouterRequestShares,
  recomputeMarketShares,
  parseLiveBenchCsv,
  fetchNpmSdkShares,
  parseSweRebenchHtml,
  matchSweRebenchScore,
  parseArtificialAnalysisModels,
} = require("../benchmarks/fetch-openrouter");
const { safeThumbId, mirrorSocialThumbnails } = require("../social/mirror_thumbnails");
const { collectX, collectThreads } = require("../social/collect_social");
const { mergeCuratedItem } = require("../social/curate_social");
const { validate: validateNews } = require("../news/curate_news");

test("gemini-client: parses markdown-fenced JSON and retries on 429/503 with maxOutputTokens", async () => {
  assert.deepStrictEqual(parseJsonLoose('```json\n{"ok":true,"items":[1,2]}\n```'), { ok: true, items: [1, 2] });
  assert.deepStrictEqual(parseJsonLoose('Here is JSON: {"x": 42} done.'), { x: 42 });

  let calls = 0;
  let capturedBody = null;
  const mockFetch = async (_url, init) => {
    calls++;
    capturedBody = JSON.parse(init.body);
    if (calls === 1) {
      return { ok: false, status: 429, headers: { get: () => "0" }, text: async () => "rate limit" };
    }
    if (calls === 2) {
      return { ok: false, status: 503, headers: { get: () => null }, text: async () => "unavailable" };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '```json\n{"items":[{"id":"a"}]}\n```' }] } }],
      }),
    };
  };

  const out = await callGeminiJson({
    apiKey: "test-key",
    prompt: "hello",
    maxRetries: 2,
    fetchImpl: mockFetch,
    sleepImpl: async () => {},
  });
  assert.strictEqual(calls, 3);
  assert.deepStrictEqual(out, { items: [{ id: "a" }] });
  assert.ok(capturedBody.generationConfig.maxOutputTokens >= 32768);
});

test("agent_reach: Windows safe env keeps SystemRoot/USERPROFILE and strips uv paths", () => {
  const winEnv = buildSafeEnv(
    { TWITTER_AUTH_TOKEN: "tok" },
    "win32",
    {
      SystemRoot: "C:\\Windows",
      USERPROFILE: "C:\\Users\\demo",
      PATH: "C:\\Windows\\System32;C:\\Users\\demo\\.local\\bin;C:\\Program Files\\astral-sh.uv\\bin;C:\\Python313",
    },
  );
  assert.strictEqual(winEnv.SystemRoot, "C:\\Windows");
  assert.strictEqual(winEnv.USERPROFILE, "C:\\Users\\demo");
  assert.strictEqual(winEnv.PYTHONUTF8, "1");
  assert.ok(!winEnv.PATH.includes("astral-sh.uv"), "uv 경로는 Windows 안전 PATH에서 제거되어야 함");
  assert.ok(!winEnv.PATH.includes(".local\\bin"), ".local\\bin 경로는 Windows 안전 PATH에서 제거되어야 함");
  assert.ok(resolveBinPath("twitter", "win32", "C:\\nonexistent").endsWith("twitter.exe"));

  const unixEnv = buildSafeEnv({}, "linux", {});
  assert.strictEqual(unixEnv.PATH, "/usr/bin:/bin:/usr/sbin:/sbin");
});

test("scrapling_fetch: social cache isolates maxAgeHours and merges partial-user updates", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiw-scrapling-cache-"));
  try {
    writeSocialCache("instagram", [
      { author: "alice", url: "https://instagram.com/p/1", body: "post 1" },
    ], { cacheDir: tmpDir, maxAgeHours: 24 });

    // 48h request must NOT reuse 24h-only cache
    assert.strictEqual(readFreshSocialCache("instagram", ["alice"], { cacheDir: tmpDir, maxAgeHours: 48 }), null);
    // 24h request CAN reuse 24h cache
    assert.strictEqual(readFreshSocialCache("instagram", ["alice"], { cacheDir: tmpDir, maxAgeHours: 24 }).length, 1);

    // Partial user write merges instead of wiping alice
    writeSocialCache("instagram", [
      { author: "bob", url: "https://instagram.com/p/2", body: "post 2" },
    ], { cacheDir: tmpDir, maxAgeHours: 24 });
    const both = readFreshSocialCache("instagram", ["alice", "bob"], { cacheDir: tmpDir, maxAgeHours: 24 });
    assert.strictEqual(both.length, 2);
    assert.deepStrictEqual(parseLastJsonLine('noise\r\n{"ok":true,"n":1}\r\n'), { ok: true, n: 1 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("collect-stars: fetchRepo retries on 429/502 and mergeMetaOnRename removes stale old key", async () => {
  let attempts = 0;
  const repo = await fetchRepo("org/repo", "tok", {
    maxAttempts: 3,
    sleepImpl: async () => {},
    fetchImpl: async () => {
      attempts++;
      if (attempts === 1) return { ok: false, status: 429, headers: { get: () => "0" } };
      if (attempts === 2) return { ok: false, status: 502, headers: { get: () => null } };
      return {
        ok: true,
        status: 200,
        json: async () => ({ full_name: "org/repo", stargazers_count: 123, pushed_at: "2026-12-01T00:00:00Z", archived: false }),
      };
    },
  });
  assert.strictEqual(attempts, 3);
  assert.strictEqual(repo.stargazers_count, 123);

  const meta = { repos: { "old/x": { aliases: ["v0/x"], language: "Go" }, "new/x": { topics: ["mcp"] } } };
  mergeMetaOnRename(meta, "old/x", "new/x");
  assert.strictEqual(meta.repos["old/x"], undefined);
  assert.ok(meta.repos["new/x"].aliases.includes("old/x"));
  assert.ok(meta.repos["new/x"].aliases.includes("v0/x"));
});

test("plugins/collect: matchesRepoMention blocks generic repo-name false positives", () => {
  const genericRepo = { id: "someone/skills", name: "skills" };
  assert.strictEqual(matchesRepoMention("Best Claude skills for coding agents", genericRepo), false);
  assert.strictEqual(matchesRepoMention("Check out https://github.com/someone/skills today", genericRepo), true);

  const shortRepo = { id: "org/mcp", name: "mcp" };
  assert.strictEqual(matchesRepoMention("MCP server ecosystem news", shortRepo), false);
  assert.strictEqual(matchesRepoMention("Released org/mcp v2", shortRepo), true);

  const distinctRepo = { id: "diegosouzapw/OmniRoute", name: "OmniRoute" };
  assert.strictEqual(matchesRepoMention("Testing OmniRoute gateway with Claude Code", distinctRepo), true);
  assert.strictEqual(matchesRepoMention("MyOmniRouterApp is unrelated", distinctRepo), false);
});

test("plugins/scan-install-entry: derivedPaths handles string bin and module fields", () => {
  const paths = derivedPaths({
    "package.json": JSON.stringify({ main: "./dist/index.js", module: "./dist/esm.mjs", bin: "./bin/run.js" }),
  });
  assert.deepStrictEqual(paths, ["dist/index.js", "dist/esm.mjs", "bin/run.js"]);
});

test("plugins/curate: groundTruthMerge deduplicates across rising/classic and findValidationErrors blocks generic fallback", () => {
  const cand = { id: "a/tool", name: "tool", owner: "a", url: "https://github.com/a/tool", stars: 1000, velocity_7d: 50, velocity_score: 80, growth_rate: 0.05 };
  const candMap = new Map([["a/tool", cand]]);
  const seen = new Set();
  const rising = groundTruthMerge([{ id: "a/tool", category: "skill", trend_score: 90, title_ko: "도구", catchphrase: "설명", summary_ko: "요약", key_features: ["기능"], use_case: "사용" }], candMap, "rising", seen);
  const classic = groundTruthMerge([{ id: "a/tool", category: "skill", trend_score: 80, title_ko: "도구", catchphrase: "설명", summary_ko: "요약", key_features: ["기능"], use_case: "사용" }], candMap, "classic", seen);
  assert.strictEqual(rising.length, 1);
  assert.strictEqual(classic.length, 0, "rising에 이미 포함된 ID는 classic에 중복 편입되면 안 됨");

  const errs = findValidationErrors({
    rising: [{ id: "x/y", category: "skill", title_ko: "English only", catchphrase: "English", summary_ko: "English", use_case: "x의 기능을 프로젝트 개발 환경에 도입하고 싶을 때", key_features: [] }],
    classic: [],
  });
  assert.ok(errs.some((e) => e.includes("title_ko 미번역")));
  assert.ok(errs.some((e) => e.includes("제네릭 폴백 문구")));
});

test("benchmarks: curate-benchmarks rejects NaN/future dates and LMSYS-old; fetch-openrouter does not fake freshness on empty API", async () => {
  const today = new Date("2026-12-13T05:00:00Z");
  const badData = {
    sources: [
      { id: "similarweb", category: "share", name: "Similarweb", url: "https://similarweb.com", as_of: "not-a-date" },
      { id: "traffic", category: "share", name: "Trakkr", url: "https://trakkr.ai", as_of: "2027-01-15" },
      { id: "openrouter_rankings", category: "share", name: "OR", url: "https://openrouter.ai/rankings", as_of: "2026-12-10" },
      { id: "arena", category: "benchmark", name: "LMArena", url: "https://LMSYS-old.example.com", as_of: "2026-12-10" },
      { id: "artificial_analysis", category: "benchmark", name: "AA", url: "https://artificialanalysis.ai", as_of: "2026-12-10" },
      { id: "livebench", category: "benchmark", name: "LB", url: "https://livebench.ai", as_of: "2026-12-10" },
    ],
    market_shares: [
      { name: "ChatGPT", share_pct: 100, sources_breakdown: { similarweb_visit: 100, trakkr_referral: 100, openrouter_api: 100 } },
    ],
    model_benchmarks: [
      { model: "Claude Fable 5.2", provider: "Anthropic", composite_score: 95, coding_composite_score: 93, arena_elo: 1500, arena_coding_elo: 1800, aa_intelligence: 64, livebench_score: 90, pricing_in_1m: 8, pricing_out_1m: 40 },
    ],
  };
  const res = validateBenchmarksData(badData, today);
  assert.ok(res.errors.some((e) => e.includes("YYYY-MM-DD")));
  assert.ok(res.errors.some((e) => e.includes("미래 날짜")));
  assert.ok(res.errors.some((e) => e.includes("LMSYS-old")));

  // fetch-openrouter: empty apiModels must NOT bump openrouter source as_of
  const bmData = {
    sources: [{ id: "openrouter", as_of: "2026-11-01", retrieved_at: "2026-11-01T00:00:00.000Z" }],
    model_benchmarks: [],
  };
  await syncLeaderboards(bmData, [], {
    fetchLeaderboardPage: async () => null,
    fetchLiveBenchData: async () => ({ releaseDate: null, byName: new Map() }),
    fetchImpl: async () => ({ ok: false }),
  });
  assert.strictEqual(bmData.sources[0].as_of, "2026-11-01", "OpenRouter API 0건 시 기준일 거짓 갱신 금지");

  // fetch-openrouter: HTTP 200 empty shell HTML must NOT bump arena/AA as_of, and auto-upgrade updates arena_name
  const shellData = {
    sources: [
      { id: "arena", as_of: "2026-11-01", retrieved_at: "2026-11-01T00:00:00.000Z" },
      { id: "artificial_analysis", as_of: "2026-11-01", retrieved_at: "2026-11-01T00:00:00.000Z" },
    ],
    model_benchmarks: [
      {
        model: "Claude Opus 5.5",
        provider: "Anthropic",
        openrouter_id: "anthropic/claude-opus-5.5",
        arena_name: "Claude Opus 5.5 (Old)",
        composite_score: 90,
        coding_composite_score: 90,
        arena_elo: 1490,
        arena_coding_elo: 1700,
        aa_intelligence: 60.0,
        livebench_score: 88.0,
      },
    ],
  };
  await syncLeaderboards(shellData, [], {
    fetchLeaderboardPage: async (t) => (t.id === "arena" || t.id === "artificial_analysis" ? { ok: true, status: 200, body: "<html><body>" + "x".repeat(300) + "</body></html>", via: "mock" } : null),
    fetchLiveBenchData: async () => ({ releaseDate: null, byName: new Map() }),
    fetchImpl: async () => ({ ok: false }),
  });
  assert.strictEqual(shellData.sources[0].as_of, "2026-11-01", "LMArena 파싱 0건 시 기준일 거짓 갱신 금지");
  assert.strictEqual(shellData.sources[1].as_of, "2026-11-01", "AA 파싱 0건 시 기준일 거짓 갱신 금지");

  // Auto-discovered flagship must sync arena_name alongside model name
  const upgradeData = {
    sources: [
      { id: "arena", as_of: "2026-11-01", retrieved_at: "2026-11-01T00:00:00.000Z" },
      { id: "artificial_analysis", as_of: "2026-11-01", retrieved_at: "2026-11-01T00:00:00.000Z" },
    ],
    model_benchmarks: [
      {
        model: "Claude Opus 5.5",
        provider: "Anthropic",
        openrouter_id: "anthropic/claude-opus-5.5",
        arena_name: "Claude Opus 5.5 (Old)",
        composite_score: 90,
        coding_composite_score: 90,
        arena_elo: 1490,
        arena_coding_elo: 1700,
        aa_intelligence: 60.0,
        livebench_score: 88.0,
      },
    ],
  };
  const mockAaHtml = JSON.stringify({
    name: "Claude Opus 5.6 (Max)",
    shortName: "Opus 5.6",
    suffix: null,
    deprecated: false,
    modelCreatorName: "Anthropic",
    intelligenceIndex: 64.8,
  }) + " ".repeat(250);
  const mockArenaHtml = JSON.stringify({
    modelDisplayName: "Claude Opus 5.6 (High / Max)",
    rating: 1504.2,
  }) + " ".repeat(250);
  await syncLeaderboards(
    upgradeData,
    [{ id: "anthropic/claude-opus-5.6", name: "Anthropic: Claude Opus 5.6", created: 1760000000 }],
    {
      fetchLeaderboardPage: async (t) => {
        if (t.id === "artificial_analysis") return { ok: true, status: 200, body: mockAaHtml, via: "mock" };
        if (t.id === "arena") return { ok: true, status: 200, body: mockArenaHtml, via: "mock" };
        return null;
      },
      fetchLiveBenchData: async () => ({ releaseDate: null, byName: new Map() }),
      fetchImpl: async () => ({ ok: false }),
    },
  );
  assert.strictEqual(upgradeData.model_benchmarks[0].model, "Claude Opus 5.6");
  assert.strictEqual(upgradeData.model_benchmarks[0].arena_name, "Claude Opus 5.6 (High / Max)");
});

test("news: isFeedXml rejects HTML block pages and accepts RSS/Atom XML", () => {
  const { isFeedXml } = require("../news/collect_news");
  assert.strictEqual(isFeedXml("<!DOCTYPE html><html><body>Welcome to Reddit</body></html>"), false);
  assert.strictEqual(isFeedXml('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>'), true);
  assert.strictEqual(isFeedXml('<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>'), true);
  assert.strictEqual(isFeedXml(""), false);
});

test("benchmarks: Trakkr -> npm_sdk switch resets mom_change to null and flags methodology_changed", () => {
  const { recomputeMarketShares } = require("../benchmarks/fetch-openrouter");
  const shares = [
    {
      rank: 1,
      name: "ChatGPT",
      share_pct: 49.7,
      prev_share_pct: 49.7,
      mom_change: -16.4,
      sources_breakdown: { similarweb_visit: 55.6, trakkr_referral: 40.0, openrouter_api: 15.1 },
    },
  ];
  recomputeMarketShares(shares, { ChatGPT: 15.1 }, { ChatGPT: 29.2 });
  assert.strictEqual(shares[0].share_methodology, "sw_npmsdk_or");
  assert.strictEqual(shares[0].mom_change, null);
  assert.strictEqual(shares[0].methodology_changed, true);
  assert.strictEqual(shares[0].share_pct, 33.3);
  // Subsequent run with same methodology calculates normal mom_change
  recomputeMarketShares(shares, { ChatGPT: 18.1 }, { ChatGPT: 29.2 });
  assert.strictEqual(shares[0].methodology_changed, false);
  assert.strictEqual(shares[0].mom_change, 1);
});

test("benchmarks: OpenRouter request share parsing, LiveBench CSV parsing, :batch guard, and missing evidence gate", () => {
  const mockOrHtml = [
    '"author":"openai","request_count":200',
    '"author":"google","request_count":150',
    '"author":"anthropic","request_count":100',
    '"author":"deepseek","request_count":400',
    '"author":"x-ai","request_count":50',
    '"author":"qwen","request_count":100',
  ].join(",");
  const orShares = parseOpenRouterRequestShares(mockOrHtml);
  const sum = Object.values(orShares).reduce((a, b) => a + b, 0);
  assert.strictEqual(Number(sum.toFixed(1)), 100.0);
  assert.strictEqual(orShares.DeepSeek, 40.0);

  const shares = [
    { rank: 1, name: "ChatGPT", share_pct: 50, prev_share_pct: 50, mom_change: 0, sources_breakdown: { similarweb_visit: 55.6, trakkr_referral: 78.4, openrouter_api: 16.8 }, description: "" },
    { rank: 2, name: "DeepSeek", share_pct: 10, prev_share_pct: 10, mom_change: 0, sources_breakdown: { similarweb_visit: 3.3, trakkr_referral: 0.2, openrouter_api: 25.4 }, description: "" },
  ];
  assert.strictEqual(recomputeMarketShares(shares, orShares), true);
  assert.strictEqual(shares[0].sources_breakdown.openrouter_api, 20.0);
  assert.strictEqual(shares[0].share_pct, 51.33);
  assert.ok(shares[0].description.includes("20.00%"));

  const lbCsv = [
    "model,long_agentic,reasoning,coding,browser,data_analysis,research,design",
    "claude-sonnet-5.6,80.0,90.0,88.0,80.0,70.0,90.0,80.0",
  ].join("\n");
  const lbCat = {
    "Long Agentic": ["long_agentic"],
    Reasoning: ["reasoning"],
    Coding: ["coding"],
    Browser: ["browser"],
    "Data Analysis": ["data_analysis"],
    Research: ["research"],
    Design: ["design"],
    _overall_weights: { "Long Agentic": 2.0, Coding: 1.5, Design: 1.5 },
  };
  const lbMap = parseLiveBenchCsv(lbCsv, lbCat);
  assert.strictEqual(lbMap.get("claude sonnet 5 6").coding, 88.0);
  assert.ok(lbMap.get("claude sonnet 5 6").score > 80 && lbMap.get("claude sonnet 5 6").score < 85);

  const matched = findBestOpenRouterMatch("Anthropic", "Claude Sonnet 5.6", [
    { id: "anthropic/claude-sonnet-5.6:batch", name: "Claude Sonnet 5.6 (batch)", created: 999 },
    { id: "~anthropic/claude-sonnet-5.6-latest", name: "Claude Sonnet 5.6", created: 998 },
    { id: "anthropic/claude-sonnet-5.6", name: "Claude Sonnet 5.6", created: 100 },
  ]);
  assert.strictEqual(matched.id, "anthropic/claude-sonnet-5.6");

  const today = new Date("2026-12-25T05:00:00Z");
  const gateRes = validateBenchmarksData({
    sources: [
      { id: "similarweb", category: "share", name: "SW", url: "https://similarweb.com", as_of: "2026-11-30" },
      { id: "traffic", category: "share", name: "TK", url: "https://trakkr.ai", as_of: "2026-12-24", evidence: "evidence/does-not-exist-2026-11.json" },
      { id: "openrouter_rankings", category: "share", name: "OR", url: "https://openrouter.ai/rankings", as_of: "2026-12-25" },
      { id: "arena", category: "benchmark", name: "Arena", url: "https://arena.ai", as_of: "2026-12-25" },
      { id: "artificial_analysis", category: "benchmark", name: "AA", url: "https://artificialanalysis.ai", as_of: "2026-12-25" },
      { id: "livebench", category: "benchmark", name: "LB", url: "https://livebench.ai", as_of: "2026-12-16" },
    ],
    market_shares: [
      { name: "ChatGPT", share_pct: 100, sources_breakdown: { similarweb_visit: 100, trakkr_referral: 100, openrouter_api: 100 } },
    ],
    model_benchmarks: [
      { model: "Claude Sonnet 5.6", provider: "Anthropic", openrouter_id: "anthropic/claude-sonnet-5.6:batch", composite_score: 90, coding_composite_score: 90, arena_elo: 1490, arena_coding_elo: 1800, aa_intelligence: 59, livebench_score: 82, pricing_in_1m: 2, pricing_out_1m: 10 },
    ],
  }, today);
  assert.ok(gateRes.errors.some((e) => e.includes("존재하지 않는 evidence")));
  assert.ok(gateRes.errors.some((e) => e.includes("비표준 OpenRouter 모델 ID")));
});

test("benchmarks: npm AI SDK shares, SWE-rebench SVG-safe parsing, AA extended scores, and audit classifier", async () => {
  const { classifySourceResult } = require("./audit-sources");
  const mockDownloads = {
    "@ai-sdk/openai": 100,
    "@ai-sdk/anthropic": 100,
    "@ai-sdk/google": 60,
    "@ai-sdk/deepseek": 20,
    "@ai-sdk/xai": 10,
    "@ai-sdk/perplexity": 10,
    "@ai-sdk/mistral": 20,
  };
  const npmRes = await fetchNpmSdkShares({
    fetchImpl: async (url) => {
      const pkg = decodeURIComponent(url.split("/").pop());
      if (!(pkg in mockDownloads)) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => ({ downloads: mockDownloads[pkg], end: "2026-12-23" }) };
    },
  });
  assert.strictEqual(npmRes.asOf, "2026-12-23");
  const npmSum = Object.values(npmRes.shares).reduce((a, b) => a + b, 0);
  assert.strictEqual(Number(npmSum.toFixed(1)), 100.0);

  const testShares = [
    { rank: 1, name: "ChatGPT", share_pct: 50, prev_share_pct: 50, mom_change: 0, sources_breakdown: { similarweb_visit: 55.6, trakkr_referral: 78.4, openrouter_api: 15.1 }, description: "" },
  ];
  assert.strictEqual(recomputeMarketShares(testShares, null, npmRes.shares), true);
  assert.strictEqual("trakkr_referral" in testShares[0].sources_breakdown, false);
  assert.strictEqual(testShares[0].sources_breakdown.npm_sdk, npmRes.shares.ChatGPT);
  assert.ok(testShares[0].description.includes("개발자 SDK"));

  const sweHtml = `
    <strong class="news-date">[2026-12-15]:</strong>
    <table>
      <tr><td>1</td><td><svg><title>Gemini</title></svg><span class="rank-table__model-name">Gemini 4 Neon [high]</span></td><td>82.7% ± 0.33%</td></tr>
      <tr><td>2</td><td><svg><title>Anthropic</title></svg><span class="rank-table__model-name">Fable 5.2 [high]</span></td><td>78.0% ± 0.58%</td></tr>
      <tr><td>3</td><td><svg><title>Anthropic</title></svg><span class="rank-table__model-name">Opus 5.5 [high]</span></td><td>68.3% ± 0.80%</td></tr>
      <tr><td>4</td><td><svg><title>DeepSeek</title></svg><span class="rank-table__model-name">DeepSeek-V4.1 Flash [max]</span></td><td>55.0% ± 1.00%</td></tr>
    </table>
  `;
  const swe = parseSweRebenchHtml(sweHtml);
  assert.strictEqual(swe.releaseDate, "2026-12-15");
  assert.strictEqual(swe.byName.size, 4);
  assert.strictEqual(matchSweRebenchScore("Gemini 4 Neon", swe.byName).rate, 82.7);
  assert.strictEqual(matchSweRebenchScore("Claude Fable 5.2", swe.byName).rate, 78.0);
  assert.strictEqual(matchSweRebenchScore("DeepSeek V4.1 Flash 1214", swe.byName).rate, 55.0);
  assert.strictEqual(matchSweRebenchScore("Claude Opus 5.6", swe.byName), null, "Opus 5.6이 Opus 5.5에 오매칭되어서는 안 됨");
  assert.strictEqual(matchSweRebenchScore("Unknown Model X", swe.byName), null);

  const aaHtml = JSON.stringify({
    name: "Claude Opus 5.6 (Medium)",
    shortName: "Opus 5.6",
    suffix: null,
    deprecated: false,
    isReasoning: true,
    isOpenWeights: false,
    modelCreatorName: "Anthropic",
    intelligenceIndex: 65.2,
    scores: {
      "terminalbench-4-1": 0.737,
      "frontiercode-2-0": 0.509,
      "hle-diamond": 0.759,
      "omniscience-accuracy": 0.762,
    },
  });
  const aaParsed = parseArtificialAnalysisModels(aaHtml);
  const opus = aaParsed.byName.get("claude opus 5 6");
  assert.strictEqual(opus.terminalbench_score, 73.7);
  assert.strictEqual(opus.frontiercode_score, 50.9);
  assert.strictEqual(opus.hle_diamond, 75.9);
  assert.strictEqual(opus.omniscience_accuracy, 76.2);

  // npm_sdk 21일 게이트 검증
  const staleNpmGate = validateBenchmarksData({
    sources: [
      { id: "similarweb", category: "share", name: "SW", url: "https://similarweb.com", as_of: "2026-12-01" },
      { id: "npm_sdk", category: "share", name: "npm", url: "https://api.npmjs.org", as_of: "2026-11-30" },
      { id: "openrouter_rankings", category: "share", name: "OR", url: "https://openrouter.ai/rankings", as_of: "2026-12-25" },
      { id: "arena", category: "benchmark", name: "Arena", url: "https://arena.ai", as_of: "2026-12-25" },
      { id: "artificial_analysis", category: "benchmark", name: "AA", url: "https://artificialanalysis.ai", as_of: "2026-12-25" },
      { id: "livebench", category: "benchmark", name: "LB", url: "https://livebench.ai", as_of: "2026-12-16" },
    ],
    market_shares: [
      { name: "ChatGPT", share_pct: 100, sources_breakdown: { similarweb_visit: 100, npm_sdk: 100, openrouter_api: 100 } },
    ],
    model_benchmarks: [
      { model: "Claude Opus 5.6", provider: "Anthropic", openrouter_id: "anthropic/claude-opus-5.6", composite_score: 90, coding_composite_score: 90, arena_elo: 1490, arena_coding_elo: 1800, aa_intelligence: 65, livebench_score: 87, pricing_in_1m: 4, pricing_out_1m: 20 },
    ],
  }, new Date("2026-12-25T05:00:00Z"));
  assert.ok(staleNpmGate.errors.some((e) => e.includes("npm") && e.includes("21일")));

  // audit-sources 상태 판정기 검증
  assert.strictEqual(classifySourceResult({ ok: false, status: 429 }), "BLOCKED");
  assert.strictEqual(classifySourceResult({ ok: true, status: 200, manualOnly: true, parsedCount: 1 }), "FROZEN");
  assert.strictEqual(classifySourceResult({ ok: true, status: 200, parsedCount: 5, within24h: 0, required: false }), "QUIET");
  assert.strictEqual(classifySourceResult({ ok: true, status: 200, parsedCount: 5, within24h: 0, required: true }), "DEGRADED");
  assert.strictEqual(classifySourceResult({ ok: true, status: 200, parsedCount: 10, within24h: 3, required: true }), "HEALTHY");
});

test("social: mirrorSocialThumbnails rewrites to ./media/social/*.webp and keeps original URL on failure", async () => {
  assert.strictEqual(safeThumbId("instagram:DhWmhTiEz_m"), "instagram_DhWmhTiEz_m");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiw-thumb-"));
  try {
    const mediaDir = path.join(tmpDir, "media");
    const jsonPath = path.join(tmpDir, "social_latest.json");
    atomicWriteJson(jsonPath, {
      items: [
        { id: "x:1", thumbnail: "https://pbs.twimg.com/media/ok.jpg" },
        { id: "x:2", thumbnail: "https://pbs.twimg.com/media/fail.jpg" },
      ],
    });
    const res = await mirrorSocialThumbnails([jsonPath], {
      mediaDir,
      convertFn: async (url, outPath) => {
        if (url.includes("fail")) throw new Error("403");
        fs.writeFileSync(outPath, "WEBP");
        return 4;
      },
    });
    assert.strictEqual(res.mirrored, 1);
    assert.strictEqual(res.failed, 1);
    const updated = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    assert.strictEqual(updated.items[0].thumbnail, "./media/social/x_1.webp");
    assert.strictEqual(updated.items[1].thumbnail, "https://pbs.twimg.com/media/fail.jpg");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("social: collectX falls back for uncovered handles when below target; collectThreads falls back to cache; curate_social preserves fact fields", async () => {
  const nowIso = new Date().toISOString();
  const fallbackQueries = [];
  const xRes = await collectX(["alice", "bob", "carol"], nowIso.slice(0, 10), 48, {
    minTarget: 3,
    sleep: async () => {},
    runPythonScraper: async () => [
      { id: "100", author: "alice", body: "AI post from alice", publish_date: nowIso, url: "https://x.com/alice/status/100" },
    ],
    searchX: async (q) => {
      fallbackQueries.push(q);
      const handle = q.replace("from:", "");
      return [{ id: `${handle}1`, author: { screenName: handle }, text: `Fallback AI tip from ${handle}`, createdAtISO: nowIso, metrics: { likes: 10 } }];
    },
  });
  assert.deepStrictEqual(fallbackQueries, ["from:bob", "from:carol"], "이미 수집된 alice를 제외한 미수집 핸들만 폴백");
  assert.strictEqual(xRes.length, 3);

  const thRes = await collectThreads(["u1"], 48, {
    runPythonScraper: async () => { throw new Error("timeout"); },
    scrapeSocialAsync: async () => [
      { url: "https://www.threads.com/@u1/post/XYZ", author: "u1", body: "Cached thread tip", publish_date: nowIso },
    ],
  });
  assert.strictEqual(thRes.length, 1);
  assert.strictEqual(thRes[0].id, "threads:XYZ");

  // curate_social: LLM cannot overwrite ground-truth url/author/platform
  const fact = {
    id: "x:1", platform: "x", author: "@real_author", url: "https://x.com/real_author/status/1",
    text: "Original text", thumbnail: "", publishedAt: nowIso, metrics: { likes: 50, reposts: 2, replies: 1, views: 500 },
  };
  const merged = mergeCuratedItem(fact, {
    id: "x:1", platform: "fake", author: "@hallucinated", url: "https://evil.example",
    title_ko: "진짜 제목", summary_ko: "요약입니다.", relevance: 90, tags: ["AI"],
  });
  assert.strictEqual(merged.url, fact.url);
  assert.strictEqual(merged.author, fact.author);
  assert.strictEqual(merged.platform, fact.platform);
});

test("news: curate_news validate catches duplicate IDs and signal_counts mismatch", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aiw-news-val-"));
  try {
    const nowIso = new Date().toISOString();
    const candFile = path.join(tmpDir, "cands.json");
    const latestFile = path.join(tmpDir, "latest.json");
    atomicWriteJson(candFile, {
      candidates: [
        { id: "hn_1", source: "hackernews", source_name: "Hacker News", url: "https://example.com/1", title: "Model X", author: "@a", publish_date: nowIso, body: "Model X launches with new benchmarks." },
      ],
    });
    const item = {
      id: "hn_1", category_id: "hackernews", category_name: "Hacker News",
      signal_id: "model", signal_name: "새 모델·버전 출시·프리뷰·벤치마크", importance: 85,
      headline: "모델 X 출시 소식", title_ko: "모델 X 출시 소식",
      summary_ko: "• **신규 모델**: 차세대 추론 아키텍처를 적용한 모델 X가 정식으로 공개됐다.\n• **성능 지표**: 주요 에이전트형 코딩 및 추론 벤치마크 점수가 이전 세대보다 크게 올랐다.\n• **실무 영향**: 대형 저장소 탐색과 복합 자동화 워크플로우 구성 효율이 개선된다.",
      body_ko: "차세대 추론 모델 X가 정식으로 공개됐다. 기존 트랜스포머 아키텍처의 병목을 개선해 장문 맥락 처리 효율을 높였다. 에이전트형 코딩 벤치마크에서 이전 세대 대비 뚜렷한 점수 상승을 기록했다. 오픈 가중치와 경량 변형도 함께 배포돼 로컬 실험이 쉬워졌다. 대형 코드베이스 분석과 테스트 자동화에 바로 활용할 수 있다. 다만 추론 지연과 비용 구조는 실제 워크로드별 점검이 필요하다.",
      author_profile: "@a", publish_date: nowIso, url: "https://example.com/1",
      sources: ["Hacker News"], metrics: {}, curated_by: "ldk-hub",
    };
    atomicWriteJson(latestFile, {
      curated_by: "ldk-hub",
      summary: "🔥 오늘의 핵심 이슈: #모델 — 모델 X 공개",
      signal_counts: { model: 1 },
      news: [item, item],
    });

    const origExit = process.exit;
    let exitCode = 0;
    process.exit = (code) => { exitCode = code; throw new Error("EXIT"); };
    try {
      validateNews(latestFile, { candidatesFile: candFile });
      assert.fail("중복 ID 뉴스는 validate를 통과하면 안 됨");
    } catch (e) {
      if (e.message !== "EXIT") throw e;
      assert.strictEqual(exitCode, 1);
    } finally {
      process.exit = origExit;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
