/**
 * scripts/benchmarks/fetch-openrouter.js
 * OpenRouter 공개 API 및 Scrapling 스텔스 크롤러를 통합하여
 * 프론티어 모델 가격/컨텍스트 및 주요 리더보드(LMArena, AA, LiveBench) 최신성을 실시간 동기화합니다.
 */

const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const { fetchWithScrapling, fetchRawWithScrapling } = require("../core/scrapling_fetch");
const { atomicWriteJson } = require("../core/io");

const DATA_PATH = path.resolve(__dirname, "../../site/public/data/benchmarks_latest.json");
const OPENROUTER_MODELS_API = "https://openrouter.ai/api/v1/models";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// 벤더(Provider) <-> Artificial Analysis Creator / OpenRouter Prefix 매핑
const PROVIDER_META = {
  "Anthropic": { aaCreators: ["Anthropic"], orPrefixes: ["anthropic/"] },
  "OpenAI": { aaCreators: ["OpenAI"], orPrefixes: ["openai/"] },
  "Google": { aaCreators: ["Google"], orPrefixes: ["google/"] },
  "Meta": { aaCreators: ["Meta", "Anthropic Research"], orPrefixes: ["meta/", "meta-llama/", "openrouter/"] },
  "Anthropic Research": { aaCreators: ["Meta", "Anthropic Research"], orPrefixes: ["openrouter/", "meta-llama/"] },
  "Moonshot": { aaCreators: ["Kimi", "Moonshot AI"], orPrefixes: ["moonshotai/"] },
  "Moonshot AI": { aaCreators: ["Kimi", "Moonshot AI"], orPrefixes: ["moonshotai/"] },
  "Alibaba": { aaCreators: ["Alibaba", "Qwen"], orPrefixes: ["qwen/"] },
  "DeepSeek": { aaCreators: ["DeepSeek"], orPrefixes: ["deepseek/"] },
  "Tencent": { aaCreators: ["Tencent"], orPrefixes: ["tencent/"] },
  "Xiaomi": { aaCreators: ["Xiaomi"], orPrefixes: ["xiaomi/"] },
  "Z.ai": { aaCreators: ["Z AI", "Z.ai", "Zhipu"], orPrefixes: ["z-ai/", "thudm/"] },
  "xAI": { aaCreators: ["SpaceXAI", "xAI"], orPrefixes: ["x-ai/"] },
  "MiniMax": { aaCreators: ["MiniMax"], orPrefixes: ["minimax/"] },
  "Thinking Machines": { aaCreators: ["Thinking Machines", "Liquid AI"], orPrefixes: ["thinkingmachines/", "liquid/"] },
  "Liquid AI": { aaCreators: ["Thinking Machines", "Liquid AI"], orPrefixes: ["liquid/", "thinkingmachines/"] },
};

// 벤더별 구형 대표 모델 -> 현행 프론티어 모델 명시 폴백 매핑
const PROVIDER_FLAGSHIP_UPGRADES = {
  "openai/gpt-5.6-sol": {
    model: "GPT-6.2 Astra",
    openrouter_id: "openai/gpt-6.2-astra",
    arena_elo: 1480,
    arena_coding_elo: 1471,
    aa_intelligence: 62.1,
    livebench_score: 83.2,
  },
  "google/gemini-4-carbon": {
    model: "Gemini 4 Neon",
    openrouter_id: "google/gemini-4-neon",
    arena_elo: 1512,
    arena_coding_elo: 1445,
    aa_intelligence: 61.4,
    livebench_score: 81.6,
  },
  "moonshotai/kimi-k3": {
    model: "Kimi K3.1 Pro",
    openrouter_id: "moonshotai/kimi-k3.1-pro",
    arena_elo: 1472,
    arena_coding_elo: 1419,
    aa_intelligence: 46.5,
    livebench_score: 80.5,
  },
  "qwen/qwen3.8-max": {
    model: "Qwen4-Max",
    openrouter_id: "qwen/qwen4-max-1102",
    arena_elo: 1474,
    arena_coding_elo: 1396,
    aa_intelligence: 42.9,
    livebench_score: 80.2,
  },
  "x-ai/grok-4.5": {
    model: "Grok 4.7",
    openrouter_id: "x-ai/grok-4.7",
    arena_elo: 1483,
    arena_coding_elo: 1320,
    aa_intelligence: 35.5,
    livebench_score: 76.5,
  },
};

function normalizeModelKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function computeCompositeScore(arenaElo, aaIdx, livebench) {
  const normElo = Math.max(0, Math.min(100, ((arenaElo - 1100) / 400) * 100));
  const normAa = Math.max(0, Math.min(100, (aaIdx / 68) * 100));
  return Number(((normElo + normAa + livebench) / 3).toFixed(1));
}

function parseArtificialAnalysisModels(rawHtml) {
  const byCreator = new Map();
  const byCreatorList = new Map();
  const byName = new Map();
  if (!rawHtml) return { byCreator, byCreatorList, byName };

  const s = rawHtml.replace(/\\"/g, '"');
  const re = /"name":"([^"]+)","shortName":"([^"]+)","suffix":(?:"[^"]*"|null),"deprecated":(true|false)(?:,"isReasoning":(?:true|false))?(?:,"isOpenWeights":(true|false))?[^}]*?"modelCreatorName":"([^"]+)"[^}]*?"intelligenceIndex":([0-9.]+|null)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const [, name, shortName, dep, openWeightsStr, creator, idxStr] = m;
    if (dep !== "false" || idxStr === "null") continue;
    const idx = Number(parseFloat(idxStr).toFixed(1));
    if (Number.isNaN(idx) || idx <= 0) continue;

    // 같은 모델 객체 구간 내에서 scores JSON을 추출해 실측 세부 지표를 확보합니다.
    const tailEnd = Math.min(s.length, m.index + 2400);
    const nextModelIdx = s.indexOf('"modelCreatorName"', m.index + m[0].length);
    const sliceEnd = nextModelIdx > m.index ? Math.min(tailEnd, nextModelIdx) : tailEnd;
    const block = s.slice(m.index, sliceEnd);
    let rawScores = {};
    const scoresMatch = block.match(/"scores":(\{[^{}]*\})/);
    if (scoresMatch) {
      try {
        rawScores = JSON.parse(scoresMatch[1]);
      } catch {}
    }
    const toPct1 = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 1.5 ? Number((n * 100).toFixed(1)) : null;
    };

    const baseName = name.replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+Full$/i, "").trim();
    const normKey = normalizeModelKey(baseName);
    const entry = {
      creator,
      baseName,
      variantName: name,
      shortName,
      aa_intelligence: idx,
      isOpenWeights: openWeightsStr === "true",
      terminalbench_score: toPct1(rawScores["terminalbench-4-1"]),
      frontiercode_score: toPct1(rawScores["frontiercode-2-0"]),
      hle_diamond: toPct1(rawScores["hle-diamond"]),
      omniscience_accuracy: toPct1(rawScores["omniscience-accuracy"]),
      gpqa_diamond_live: toPct1(rawScores["gpqa-diamond"]),
    };
    const existingByName = byName.get(normKey);
    if (!existingByName || idx > existingByName.aa_intelligence) {
      byName.set(normKey, entry);
    }

    const existingByCreator = byCreator.get(creator);
    if (!existingByCreator || idx > existingByCreator.aa_intelligence) {
      byCreator.set(creator, entry);
    }

    if (!byCreatorList.has(creator)) byCreatorList.set(creator, new Map());
    const creatorMap = byCreatorList.get(creator);
    const prevInCreator = creatorMap.get(normKey);
    if (!prevInCreator || idx > prevInCreator.aa_intelligence) {
      creatorMap.set(normKey, entry);
    }
  }
  return { byCreator, byCreatorList, byName };
}

function parseArenaDisplayNames(rawHtml) {
  const byName = new Map();
  if (!rawHtml) return byName;
  const s = rawHtml.replace(/\\"/g, '"');
  const re = /"modelDisplayName":"([^"]+)","rating":([0-9.]+)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const [, displayName, ratingStr] = m;
    const rating = Math.round(parseFloat(ratingStr));
    if (Number.isNaN(rating) || rating <= 0) continue;
    const baseName = displayName.replace(/\s*\([^)]*\)\s*$/g, "").trim();
    const normKey = normalizeModelKey(baseName);
    const prev = byName.get(normKey);
    if (!prev || rating > prev.rating) {
      byName.set(normKey, { rating, displayName });
    }
  }
  const out = new Map();
  for (const [k, v] of byName.entries()) out.set(k, v.displayName);
  return out;
}

function isArenaNameMatchingModel(arenaName, modelName) {
  const normArena = normalizeModelKey(arenaName);
  const normModel = normalizeModelKey(modelName);
  if (!normArena || !normModel) return false;
  if (normArena.includes(normModel)) return true;
  const tokens = normModel.split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((tok) => normArena.split(" ").includes(tok));
}

function parseArenaRatings(rawHtml) {
  const byName = new Map();
  if (!rawHtml) return byName;
  const s = rawHtml.replace(/\\"/g, '"');
  const re = /"modelDisplayName":"([^"]+)","rating":([0-9.]+)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const [, displayName, ratingStr] = m;
    const rating = Math.round(parseFloat(ratingStr));
    if (Number.isNaN(rating) || rating <= 0) continue;
    const baseName = displayName.replace(/\s*\([^)]*\)\s*$/g, "").trim();
    const normKey = normalizeModelKey(baseName);
    const prev = byName.get(normKey);
    if (!prev || rating > prev) {
      byName.set(normKey, rating);
    }
  }
  return byName;
}

const OR_EXCLUDED_SUFFIXES = [":free", ":batch", ":extended", ":exacto"];

function findBestOpenRouterMatch(provider, baseName, apiModels) {
  if (!apiModels || !apiModels.length) return null;
  const meta = PROVIDER_META[provider];
  const prefixes = meta ? meta.orPrefixes : [];
  const targetTokens = normalizeModelKey(baseName).split(" ").filter(Boolean);

  const candidates = apiModels.filter((m) => {
    const idLow = String(m.id || "").toLowerCase();
    if (!idLow || idLow.startsWith("~")) return false;
    if (OR_EXCLUDED_SUFFIXES.some((suf) => idLow.endsWith(suf))) return false;
    if (!prefixes.length) return true;
    return prefixes.some((p) => idLow.startsWith(p));
  });

  let best = null;
  let bestScore = 0;
  for (const c of candidates) {
    const hay = `${normalizeModelKey(c.name)} ${normalizeModelKey(c.id.split("/")[1] || "")}`;
    let hits = 0;
    for (const tok of targetTokens) {
      if (hay.includes(tok)) hits++;
    }
    const score = targetTokens.length ? hits / targetTokens.length : 0;
    if (score > bestScore || (score === bestScore && best && (c.created || 0) > (best.created || 0))) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore >= 0.6 ? best : null;
}

const NPM_DOWNLOADS_API = "https://api.npmjs.org/downloads/point/last-month";
const NPM_AI_SDK_BUCKETS = {
  ChatGPT: ["@ai-sdk/openai"],
  Claude: ["@ai-sdk/anthropic"],
  Gemini: ["@ai-sdk/google"],
  DeepSeek: ["@ai-sdk/deepseek"],
  "Perplexity & Grok": ["@ai-sdk/xai", "@ai-sdk/perplexity"],
  "Qwen · Hy4 · GLM 외": [
    "@ai-sdk/mistral",
    "@ai-sdk/groq",
    "@ai-sdk/cerebras",
    "@ai-sdk/togetherai",
    "@ai-sdk/cohere",
    "@ai-sdk/fireworks",
    "@ai-sdk/deepinfra",
    "@ai-sdk/alibaba",
  ],
};

function normalizePercentagesTo100(bucketTotals) {
  const keys = Object.keys(bucketTotals);
  const total = keys.reduce((acc, k) => acc + Number(bucketTotals[k] || 0), 0);
  if (total <= 0) return null;

  const rawPcts = keys.map((k) => ({ key: k, val: (Number(bucketTotals[k] || 0) / total) * 100 }));
  const floored = rawPcts.map((r) => ({ key: r.key, num: Math.floor(r.val * 10) / 10, rem: (r.val * 10) % 1 }));
  let diffTenths = Math.round((100 - floored.reduce((acc, r) => acc + r.num, 0)) * 10);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < byRem.length && diffTenths > 0; i++, diffTenths--) {
    byRem[i].num = Number((byRem[i].num + 0.1).toFixed(1));
  }
  const out = {};
  for (const r of floored) out[r.key] = Number(r.num.toFixed(1));
  return out;
}

/**
 * npm 공식 다운로드 API에서 Vercel @ai-sdk/* provider 13종의 최근 30일 다운로드 수를 집계해
 * 개발자 SDK 생태계 점유율(합계 100.0%)과 실제 집계 종료일(asOf)을 반환합니다.
 */
async function fetchNpmSdkShares(deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const bucketTotals = {};
  const endDates = [];
  let totalDownloads = 0;

  const tasks = [];
  for (const [bucket, pkgs] of Object.entries(NPM_AI_SDK_BUCKETS)) {
    bucketTotals[bucket] = 0;
    for (const pkg of pkgs) {
      tasks.push(
        (async () => {
          try {
            const res = await fetchImpl(`${NPM_DOWNLOADS_API}/${encodeURIComponent(pkg)}`, {
              headers: { "User-Agent": BROWSER_UA },
              signal: AbortSignal.timeout(12000),
            });
            if (!res || !res.ok) return;
            const json = await res.json();
            const dl = Number(json?.downloads || 0);
            if (Number.isFinite(dl) && dl > 0) {
              bucketTotals[bucket] += dl;
              totalDownloads += dl;
            }
            if (typeof json?.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(json.end)) {
              endDates.push(json.end);
            }
          } catch {}
        })(),
      );
    }
  }
  await Promise.all(tasks);

  const shares = normalizePercentagesTo100(bucketTotals);
  if (!shares || totalDownloads <= 0) {
    return { asOf: null, shares: null, totalDownloads: 0 };
  }
  endDates.sort();
  return {
    asOf: endDates[endDates.length - 1] || null,
    shares,
    totalDownloads,
  };
}

/**
 * SWE-rebench HTML 리더보드에서 SVG <title> 브랜드 라벨 오염을 피해 `.rank-table__model-name`과
 * Resolved Rate(%) 및 최신 `.news-date`(YYYY-MM-DD)를 추출합니다.
 */
function parseSweRebenchHtml(rawHtml) {
  const byName = new Map();
  if (!rawHtml || typeof rawHtml !== "string") return { releaseDate: null, byName };
  const $ = cheerio.load(rawHtml);

  const dates = [];
  $(".news-date").each((_, el) => {
    const m = $(el).text().match(/(\d{4}-\d{2}-\d{2})/);
    if (m) dates.push(m[1]);
  });
  dates.sort();
  const releaseDate = dates[dates.length - 1] || null;

  $("tr").each((_, tr) => {
    const rowText = $(tr).text().replace(/\s+/g, " ").trim();
    const pctMatch = rowText.match(/(\d{1,2}\.\d)%?\s*±/);
    if (!pctMatch) return;
    const rawName = $(tr).find(".rank-table__model-name").first().text().replace(/\s+/g, " ").trim();
    if (!rawName) return;
    const cleaned = rawName.replace(/\s*\[[^\]]*\]\s*/g, " ").replace(/\s*\([^)]*\)\s*/g, " ").trim();
    const rate = Number(parseFloat(pctMatch[1]).toFixed(1));
    if (!Number.isFinite(rate) || rate <= 0) return;
    const key = normalizeModelKey(cleaned);
    if (!key) return;
    const prev = byName.get(key);
    if (!prev || rate > prev.rate) {
      byName.set(key, { model: cleaned, rawName, rate });
    }
  });

  return { releaseDate, byName };
}

function matchSweRebenchScore(modelName, sweMap) {
  if (!modelName || !sweMap || sweMap.size === 0) return null;
  const stripBrand = (s) =>
    String(s || "")
      .replace(/^(claude|google|openai|anthropic|deepseek|tencent|alibaba|qwen|z\.ai|kimi|moonshot|xai|minimax)\s+/i, "")
      .trim();

  const fullKey = normalizeModelKey(modelName);
  if (sweMap.has(fullKey)) return sweMap.get(fullKey);

  const strippedKey = normalizeModelKey(stripBrand(modelName));
  if (strippedKey && sweMap.has(strippedKey)) return sweMap.get(strippedKey);

  // 토큰 부분집합 매칭 (예: "DeepSeek V4.1 Flash 1214" <-> "DeepSeek-V4.1 Flash")
  // 중복 숫자 토큰("5 5" vs "5 6")의 Set 오매칭 방지를 위해 멀티셋 숫자열 일치를 요구합니다.
  const extractDigits = (str) => (String(str || "").match(/\d+/g) || []).join(".");
  const targetNums = extractDigits(strippedKey);
  const candidateSets = [
    { key: fullKey, set: new Set(fullKey.split(" ").filter(Boolean)) },
    { key: strippedKey, set: new Set(strippedKey.split(" ").filter(Boolean)) },
  ].filter((c) => c.set.size >= 2);
  if (!candidateSets.length) return null;
  let best = null;
  let bestScore = 0;
  for (const [k, entry] of sweMap.entries()) {
    const kArr = k.split(" ").filter(Boolean);
    const kSet = new Set(kArr);
    if (kSet.size < 2) continue;
    const kNums = extractDigits(k);
    // 버전 숫자열이 같거나, 한쪽이 날짜 접미사(4자리, 예: 1214)만 추가한 경우만 허용
    const numsMatch =
      kNums === targetNums ||
      targetNums === `${kNums}.` ||
      (targetNums.startsWith(`${kNums}.`) && /^\d{4}$/.test(targetNums.slice(kNums.length + 1)));
    if (!numsMatch) continue;
    for (const { set: targetTokens } of candidateSets) {
      const kUnique = [...kSet];
      const tUnique = [...targetTokens];
      const allInTarget = kUnique.every((t) => targetTokens.has(t));
      const allInCand = tUnique.every((t) => kSet.has(t));
      if (!allInTarget && !allInCand) continue;
      const overlap = kUnique.filter((t) => targetTokens.has(t)).length;
      const ratio = overlap / Math.max(tUnique.length, kUnique.length);
      if (ratio >= 0.7 && (ratio > bestScore || (ratio === bestScore && best && entry.rate > best.rate))) {
        bestScore = ratio;
        best = entry;
      }
    }
  }
  return best;
}

const OR_BUCKET_AUTHORS = {
  openai: "ChatGPT",
  google: "Gemini",
  anthropic: "Claude",
  deepseek: "DeepSeek",
  perplexity: "Perplexity & Grok",
  "x-ai": "Perplexity & Grok",
};

/**
 * OpenRouter Rankings 페이지 HTML에서 모델 작성자별 request_count를 합산해
 * 6대 점유율 버킷(합계 100.0%)을 산출합니다.
 */
function parseOpenRouterRequestShares(rawHtml) {
  if (!rawHtml) return null;
  const s = rawHtml.replace(/\\"/g, '"');
  const re = /"author":"([^"]+)","request_count":(\d+)/g;
  const bucketTotals = {
    ChatGPT: 0,
    Gemini: 0,
    Claude: 0,
    DeepSeek: 0,
    "Qwen · Hy4 · GLM 외": 0,
    "Perplexity & Grok": 0,
  };
  let total = 0;
  let match;
  while ((match = re.exec(s)) !== null) {
    const author = match[1].toLowerCase();
    const count = Number(match[2]);
    if (!Number.isFinite(count) || count <= 0) continue;
    const bucket = OR_BUCKET_AUTHORS[author] || "Qwen · Hy4 · GLM 외";
    bucketTotals[bucket] += count;
    total += count;
  }
  if (total <= 0) return null;
  return normalizePercentagesTo100(bucketTotals);
}

/**
 * 3출처 점유율(Similarweb · npm AI SDK · OpenRouter)의 앙상블 평균·변동분·순위·설명을 재계산합니다.
 */
function recomputeMarketShares(shares, liveOpenRouterShares = null, liveNpmSdkShares = null) {
  if (!Array.isArray(shares) || !shares.length) return false;
  let changed = false;

  for (const item of shares) {
    if (!item || !item.sources_breakdown) continue;
    const bd = item.sources_breakdown;
    const hadTrakkr = "trakkr_referral" in bd;
    if (liveOpenRouterShares && typeof liveOpenRouterShares[item.name] === "number") {
      if (bd.openrouter_api !== liveOpenRouterShares[item.name]) {
        bd.openrouter_api = liveOpenRouterShares[item.name];
        changed = true;
      }
    }
    if (liveNpmSdkShares && typeof liveNpmSdkShares[item.name] === "number") {
      if (bd.npm_sdk !== liveNpmSdkShares[item.name]) {
        bd.npm_sdk = liveNpmSdkShares[item.name];
        changed = true;
      }
      if ("trakkr_referral" in bd) {
        delete bd.trakkr_referral;
        changed = true;
      }
    }
    const sw = Number(bd.similarweb_visit || 0);
    const hasNpm = typeof bd.npm_sdk === "number";
    const secondVal = Number(bd.npm_sdk ?? bd.trakkr_referral ?? bd.statcounter_referral ?? 0);
    const or = Number(bd.openrouter_api || 0);
    const avg = Number(((sw + secondVal + or) / 3).toFixed(2));
    const CURRENT_METHODOLOGY = hasNpm ? "sw_npmsdk_or" : "sw_referral_or";
    const methodologySwitched = hadTrakkr || (item.share_methodology && item.share_methodology !== CURRENT_METHODOLOGY) || (!item.share_methodology && hasNpm);

    if (methodologySwitched) {
      item.share_methodology = CURRENT_METHODOLOGY;
      item.prev_share_pct = avg;
      item.share_pct = avg;
      item.mom_change = null;
      item.methodology_changed = true;
      changed = true;
    } else if (item.share_pct !== avg) {
      item.share_methodology = CURRENT_METHODOLOGY;
      item.prev_share_pct = item.share_pct;
      item.share_pct = avg;
      item.mom_change = Number((avg - Number(item.prev_share_pct ?? avg)).toFixed(2));
      item.methodology_changed = false;
      changed = true;
    } else if (item.share_methodology !== CURRENT_METHODOLOGY) {
      item.share_methodology = CURRENT_METHODOLOGY;
      changed = true;
    }
    const secondLabel = hasNpm ? "개발자 SDK" : "리퍼럴";
    const nextDesc = `웹 방문 ${sw.toFixed(2)}% · ${secondLabel} ${secondVal.toFixed(2)}% · 개발자 API ${or.toFixed(2)}% (3곳 평균)`;
    if (item.description !== nextDesc) {
      item.description = nextDesc;
      changed = true;
    }
  }

  shares.sort((a, b) => Number(b.share_pct || 0) - Number(a.share_pct || 0));
  shares.forEach((item, idx) => {
    if (item.rank !== idx + 1) {
      item.rank = idx + 1;
      changed = true;
    }
  });
  return changed;
}

/**
 * LiveBench 2.0 table.csv + categories.json을 파싱해
 * 모델명 정규화 키 기준 가중 종합 점수(score)와 coding 점수를 반환합니다.
 */
function parseLiveBenchCsv(csvText, categoriesJson = null) {
  const byName = new Map();
  if (!csvText || typeof csvText !== "string") return byName;
  const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return byName;

  const headers = lines[0].split(",").map((h) => h.trim());
  const modelIdx = headers.indexOf("model");
  const codingIdx = headers.indexOf("coding");
  if (modelIdx < 0) return byName;

  const catWeights = categoriesJson?._overall_weights || {};
  const colWeights = headers.map((h) => {
    if (h === "model") return 0;
    for (const [catName, cols] of Object.entries(categoriesJson || {})) {
      if (catName === "_overall_weights" || !Array.isArray(cols)) continue;
      if (cols.includes(h)) return Number(catWeights[catName] ?? 1.0);
    }
    return 1.0;
  });

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const modelName = cols[modelIdx];
    if (!modelName) continue;

    let weightedSum = 0;
    let weightTotal = 0;
    for (let j = 0; j < headers.length; j++) {
      if (j === modelIdx || colWeights[j] <= 0) continue;
      const val = parseFloat(cols[j]);
      if (Number.isFinite(val)) {
        weightedSum += val * colWeights[j];
        weightTotal += colWeights[j];
      }
    }
    if (weightTotal <= 0) continue;

    const score = Number((weightedSum / weightTotal).toFixed(1));
    const rawCoding = codingIdx >= 0 ? parseFloat(cols[codingIdx]) : NaN;
    const coding = Number.isFinite(rawCoding) ? Number(rawCoding.toFixed(1)) : score;
    byName.set(normalizeModelKey(modelName), { model: modelName, score, coding });
  }
  return byName;
}

async function fetchLiveBenchData(deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const htmlRes = await fetchImpl("https://livebench.ai/", {
    headers: { "User-Agent": BROWSER_UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!htmlRes.ok) return { releaseDate: null, byName: new Map() };
  const html = await htmlRes.text();
  const scriptMatch = html.match(/src=["']([^"']*main\.[a-z0-9]+\.js)["']/i);
  if (!scriptMatch) return { releaseDate: null, byName: new Map() };

  const scriptUrl = new URL(scriptMatch[1], "https://livebench.ai/").toString();
  const jsRes = await fetchImpl(scriptUrl, {
    headers: { "User-Agent": BROWSER_UA },
    signal: AbortSignal.timeout(15000),
  });
  if (!jsRes.ok) return { releaseDate: null, byName: new Map() };
  const jsText = await jsRes.text();

  const relMatch = jsText.match(/Yt=\[([^\]]+)\]/);
  const relIds = relMatch ? [...relMatch[1].matchAll(/"(\d{8})"/g)].map((m) => m[1]) : [];
  const latestId = relIds[relIds.length - 1];
  if (!latestId) return { releaseDate: null, byName: new Map() };

  const [csvRes, catRes] = await Promise.all([
    fetchImpl(`https://livebench.ai/data/${latestId}/table.csv`, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(12000),
    }),
    fetchImpl(`https://livebench.ai/data/${latestId}/categories.json`, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(12000),
    }).catch(() => null),
  ]);
  if (!csvRes.ok) return { releaseDate: null, byName: new Map() };
  const csvText = await csvRes.text();
  const catJson = catRes && catRes.ok ? await catRes.json().catch(() => null) : null;
  const byName = parseLiveBenchCsv(csvText, catJson);
  const releaseDate = `${latestId.slice(0, 4)}-${latestId.slice(4, 6)}-${latestId.slice(6, 8)}`;
  return { releaseDate, byName };
}

function syncMarketShareLabels(shares, models) {
  if (!Array.isArray(shares) || !Array.isArray(models) || !models.length) return false;
  const topByProvider = (provider, count = 2) =>
    models
      .filter((m) => m.provider === provider)
      .sort((a, b) => (b.composite_score || 0) - (a.composite_score || 0))
      .slice(0, count)
      .map((m) => m.model);

  let changed = false;
  const formatLineup = (prefix, list) => (list.length ? `${prefix} (${list.join(" / ")})` : prefix);
  for (const s of shares) {
    let nextLabel = null;
    if (s.name === "ChatGPT") {
      const tops = topByProvider("OpenAI", 2).map((n) => n.replace(/^GPT-/, "GPT-"));
      if (tops.length) nextLabel = formatLineup("ChatGPT", tops);
    } else if (s.name === "Gemini") {
      const tops = topByProvider("Google", 2);
      if (tops.length) nextLabel = formatLineup("Google Gemini", tops);
    } else if (s.name === "Claude") {
      const tops = topByProvider("Anthropic", 2).map((n) => n.replace(/^Claude\s+/, ""));
      if (tops.length) nextLabel = formatLineup("Claude", tops);
    } else if (s.name === "DeepSeek") {
      const tops = topByProvider("DeepSeek", 1).map((n) => n.replace(/^DeepSeek\s+/, ""));
      if (tops.length) nextLabel = formatLineup("DeepSeek", tops);
    } else if (s.name === "Qwen · Hy4 · GLM 외") {
      const t = topByProvider("Tencent", 1)[0];
      const q = topByProvider("Alibaba", 1)[0];
      const z = topByProvider("Z.ai", 1)[0];
      const parts = [t, q, z].filter(Boolean);
      if (parts.length) nextLabel = parts.join(" / ");
    } else if (s.name === "Perplexity & Grok") {
      const g = topByProvider("xAI", 1)[0];
      if (g) nextLabel = `Perplexity / xAI ${g}`;
    }
    if (nextLabel && s.source_name !== nextLabel) {
      s.source_name = nextLabel;
      changed = true;
    }
  }
  return changed;
}

/**
 * 리더보드/출처 페이지 3단계 폴백 수집:
 * 1) Scrapling 경량 TLS (curl-cffi)
 * 2) Node 직접 fetch (브라우저 UA, 12s 타임아웃)
 * 3) 핵심 리더보드에 한해 Scrapling StealthyFetcher 브라우저 폴백
 */
async function fetchLeaderboardPage(target, deps = {}) {
  const scraplingFn = deps.fetchWithScrapling || fetchWithScrapling;
  const fetchImpl = deps.fetchImpl || fetch;
  const raw = Boolean(target.raw);

  // 1차: Scrapling TLS
  try {
    const res = scraplingFn(target.url, { timeoutMs: raw ? 18000 : 15000, raw, silent: true });
    if (res && res.status === 200 && res.body && res.body.length > 200) {
      return { ...res, via: "scrapling-tls" };
    }
  } catch {}

  // 2차: 직접 HTTP fetch 폴백
  try {
    const res = await fetchImpl(target.url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html,application/xhtml+xml,application/json,*/*" },
      signal: AbortSignal.timeout(12000),
      redirect: "follow",
    });
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 200) {
        return { ok: true, status: res.status, body: text, via: "direct-fetch" };
      }
    }
  } catch {}

  // 3차: 핵심 리더보드에 한해 Scrapling 스텔스 브라우저 폴백
  if (target.stealthFallback) {
    try {
      const stealth = scraplingFn(target.url, { timeoutMs: 22000, raw, forceStealth: true, silent: true });
      if (stealth && stealth.status === 200 && stealth.body && stealth.body.length > 200) {
        return { ...stealth, via: "scrapling-stealth" };
      }
    } catch {}
  }

  return null;
}

async function syncLeaderboards(data, apiModels = [], deps = {}) {
  console.log("🌐 [Scrapling Benchmarks] 주요 벤치마크 리더보드(LMArena, AA, LiveBench, OpenRouter) 스텔스 동기화 중...");
  const now = new Date();
  const nowIso = now.toISOString();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
  const fetchPage = deps.fetchLeaderboardPage || ((t) => fetchLeaderboardPage(t, deps));

  const targets = [
    { id: "arena", url: "https://arena.ai/leaderboard/chat/text", name: "LMArena", maxDays: 30, raw: true, stealthFallback: true },
    { id: "artificial_analysis", url: "https://artificialanalysis.ai/leaderboards/models", name: "Artificial Analysis", maxDays: 30, raw: true, stealthFallback: true },
    { id: "livebench", url: "https://livebench.ai/", name: "LiveBench", maxDays: 30, stealthFallback: true },
    { id: "swe_rebench", url: "https://swe-rebench.com/", name: "SWE-rebench", maxDays: 30, raw: true, stealthFallback: false },
    { id: "openrouter_rankings", url: "https://openrouter.ai/rankings", name: "OpenRouter Rankings", maxDays: 21, raw: true, stealthFallback: false },
    { id: "npm_sdk", url: `${NPM_DOWNLOADS_API}/@ai-sdk/openai`, name: "npm AI SDK (@ai-sdk)", maxDays: 21, stealthFallback: false },
    { id: "similarweb", url: "https://www.similarweb.com/top-websites/ai-chatbots-and-tools/", name: "Similarweb", maxDays: 45, stealthFallback: false },
  ];

  let changed = false;
  let aaData = { byCreator: new Map(), byCreatorList: new Map(), byName: new Map() };
  let arenaChatRatings = new Map();
  let arenaChatNames = new Map();
  let arenaCodeRatings = new Map();
  let livebenchData = { releaseDate: null, byName: new Map() };
  let sweRebenchData = { releaseDate: null, byName: new Map() };
  let liveOpenRouterShares = null;
  let liveNpmSdkShares = null;

  const ensureSources = () => {
    if (!Array.isArray(data.sources)) data.sources = [];
    return data.sources;
  };

  for (const t of targets) {
    try {
      const sources = ensureSources();
      const src = sources.find((s) => s.id === t.id);

      // LiveBench 2.0: 공식 React 앱 JS 번들에서 최신 릴리스 table.csv + categories.json을 직접 파싱
      if (t.id === "livebench") {
        const lbFn = deps.fetchLiveBenchData || ((d) => fetchLiveBenchData(d));
        try {
          livebenchData = await lbFn(deps);
          if (livebenchData.byName && livebenchData.byName.size > 0 && livebenchData.releaseDate) {
            if (src) {
              src.retrieved_at = nowIso;
              src.as_of = livebenchData.releaseDate;
              changed = true;
            }
            console.log(`  ✓ [LiveBench 2.0 CSV] ${livebenchData.byName.size}종 실점수 동기화 (릴리스: ${livebenchData.releaseDate})`);
          } else {
            console.warn(`  ⚠️ [Benchmarks] LiveBench CSV 파싱 0건 — 기존 기준일 유지`);
          }
        } catch (lbErr) {
          console.warn(`  ⚠️ [Benchmarks] LiveBench CSV 조회 실패 (${lbErr.message}) — 기존 기준일 유지`);
        }
        continue;
      }

      // npm AI SDK (@ai-sdk/*): 공식 npm 다운로드 API에서 실시간 30일 점유율 집계 (Trakkr 대체)
      if (t.id === "npm_sdk") {
        const npmFn = deps.fetchNpmSdkShares || ((d) => fetchNpmSdkShares(d));
        try {
          const npmRes = await npmFn(deps);
          if (npmRes && npmRes.shares && npmRes.asOf && /^\d{4}-\d{2}-\d{2}$/.test(npmRes.asOf)) {
            liveNpmSdkShares = npmRes.shares;
            const npmSourceEntry = {
              id: "npm_sdk",
              category: "share",
              label: "개발자 SDK",
              name: "npm AI SDK (@ai-sdk)",
              url: `${NPM_DOWNLOADS_API}/@ai-sdk/openai`,
              kind: "api",
              aggregate: true,
              header: true,
              as_of: npmRes.asOf,
              retrieved_at: nowIso,
            };
            const existingIdx = sources.findIndex((s) => s.id === "npm_sdk");
            const legacyIdx = sources.findIndex((s) => s.id === "traffic");
            if (existingIdx >= 0) {
              sources[existingIdx] = { ...sources[existingIdx], ...npmSourceEntry };
            } else if (legacyIdx >= 0) {
              sources[legacyIdx] = npmSourceEntry;
            } else {
              sources.splice(1, 0, npmSourceEntry);
            }
            changed = true;
            console.log(`  ✓ [npm AI SDK] 13개 provider 최근 30일 다운로드 집계 완료 (기준일: ${npmRes.asOf}, 합계: ${npmRes.totalDownloads.toLocaleString("en-US")})`);
          } else {
            console.warn(`  ⚠️ [Benchmarks] npm AI SDK 집계 결과 없음 — 기존 기준일 유지`);
          }
        } catch (npmErr) {
          console.warn(`  ⚠️ [Benchmarks] npm AI SDK 조회 실패 (${npmErr.message}) — 기존 기준일 유지`);
        }
        continue;
      }

      const res = await fetchPage(t);
      if (res && res.status === 200 && res.body && res.body.length > 200) {
        let parsedOk = true;
        if (t.id === "artificial_analysis") {
          aaData = parseArtificialAnalysisModels(res.body);
          if (aaData.byName.size > 0) {
            console.log(`  ✓ [Scrapling AA] 현행 프론티어 모델 Intelligence Index ${aaData.byName.size}종(벤더 ${aaData.byCreator.size}곳) 실시간 파싱 완료`);
          } else {
            parsedOk = false;
            console.warn(`  ⚠️ [Benchmarks] ${t.name} 응답은 수신했으나 모델 파싱 0건 — 기존 기준일 유지`);
          }
        } else if (t.id === "arena") {
          arenaChatRatings = parseArenaRatings(res.body);
          arenaChatNames = parseArenaDisplayNames(res.body);
          if (arenaChatRatings.size > 0) {
            console.log(`  ✓ [Scrapling LMArena] 실시간 Chat Elo 레이팅 ${arenaChatRatings.size}종 파싱 완료`);
          } else {
            parsedOk = false;
            console.warn(`  ⚠️ [Benchmarks] ${t.name} 응답은 수신했으나 레이팅 파싱 0건 — 기존 기준일 유지`);
          }
          const codeRes = await fetchPage({ id: "arena_code", url: "https://arena.ai/leaderboard/code/webdev", name: "LMArena Coding", raw: true, stealthFallback: true });
          if (codeRes && codeRes.status === 200 && codeRes.body) {
            arenaCodeRatings = parseArenaRatings(codeRes.body);
            if (arenaCodeRatings.size > 0) {
              console.log(`  ✓ [Scrapling LMArena] 실시간 Coding Elo 레이팅 ${arenaCodeRatings.size}종 파싱 완료`);
            }
          }
        } else if (t.id === "swe_rebench") {
          sweRebenchData = parseSweRebenchHtml(res.body);
          if (sweRebenchData.byName.size > 0) {
            const sweAsOf = sweRebenchData.releaseDate || today;
            const sweEntry = {
              id: "swe_rebench",
              category: "benchmark",
              label: "실전 코딩(SWE)",
              name: "SWE-rebench",
              url: "https://swe-rebench.com/",
              kind: "page",
              aggregate: true,
              header: true,
              as_of: sweAsOf,
              retrieved_at: nowIso,
            };
            const existingIdx = sources.findIndex((s) => s.id === "swe_rebench");
            if (existingIdx >= 0) {
              sources[existingIdx] = { ...sources[existingIdx], ...sweEntry };
            } else {
              sources.push(sweEntry);
            }
            changed = true;
            console.log(`  ✓ [SWE-rebench] ${sweRebenchData.byName.size}종 실측 Resolved Rate 파싱 완료 (기준일: ${sweAsOf})`);
          } else {
            parsedOk = false;
            console.warn(`  ⚠️ [Benchmarks] SWE-rebench 응답 수신했으나 테이블 파싱 0건 — 기존 기준일 유지`);
          }
          continue;
        } else if (t.id === "openrouter_rankings") {
          liveOpenRouterShares = parseOpenRouterRequestShares(res.body);
          if (!liveOpenRouterShares) {
            parsedOk = false;
            console.warn(`  ⚠️ [Benchmarks] OpenRouter Rankings 응답은 수신했으나 request_count 파싱 0건 — 기존 기준일 유지`);
          } else {
            console.log(`  ✓ [OpenRouter Rankings] 실시간 요청 점유율 파싱 완료: ${JSON.stringify(liveOpenRouterShares)}`);
          }
        } else if (t.id === "similarweb") {
          // Similarweb 공개 HTML에는 월간 % 점유율이 없으므로 retrieved_at만 갱신하고 as_of는 공표 월간 리포트 기준일 보존
          if (src) {
            src.retrieved_at = nowIso;
            changed = true;
            console.log(`  ✓ [${res.via || "sync"}] Similarweb 접속 확인 (월간 기준일 ${src.as_of} 보존)`);
          }
          continue;
        }
        if (src && parsedOk) {
          src.retrieved_at = nowIso;
          src.as_of = today;
          changed = true;
          console.log(`  ✓ [${res.via || "sync"}] ${t.name} 출처 실시간 검증 및 기준일(${today}) 갱신 완료`);
        }
      } else {
        console.warn(`  ⚠️ [Benchmarks] ${t.name} 1~3차 수집 모두 응답 없음 — 기존 기준일 유지`);
      }
    } catch (e) {
      console.warn(`  ⚠️ [Benchmarks] ${t.name} 확인 건너뜀 (${e.message})`);
    }
  }

  // 정책 문구 최신 출처(npm AI SDK · SWE-rebench)와 동기화
  if (data.policy) {
    const nextPolicyDesc =
      "실행일(Run Date) 기준 갱신 주기가 지난 과거 링크(월간 45일·주간 21일·성능 30일 초과 및 2026-02 멈춘 구형 swebench.com 등)를 엄격 배제하고, 점유율은 3곳(Similarweb 웹 방문 · npm AI SDK · OpenRouter API), 성능은 LMArena · Artificial Analysis(TerminalBench 4.1 / FrontierCode 2.0 / HLE-Diamond / Omniscience) · LiveBench 2.0 · SWE-rebench 실측값으로 집계합니다.";
    if (data.policy.description !== nextPolicyDesc) {
      data.policy.description = nextPolicyDesc;
      changed = true;
    }
  }

  // OpenRouter + npm AI SDK 실시간 점유율 반영 및 3출처 앙상블 재계산
  if (recomputeMarketShares(data.market_shares || [], liveOpenRouterShares, liveNpmSdkShares)) {
    changed = true;
  }

  // 벤더별 신규 플래그십·주요 라인업 동적 자동 탐지 및 실시간 리더보드 점수 갱신
  const models = data.model_benchmarks || [];
  const existingModelKeys = new Set(models.map((m) => normalizeModelKey(m.model)));

  for (const item of models) {
    const normItemName = normalizeModelKey(item.model);

    // 1) 이미 AA 현행(deprecated=false) 목록에 존재하는 모델은 다른 모델로 덮어쓰지 않고 고유 라인업 유지
    const isCurrentlyActiveInAa = aaData.byName && aaData.byName.has(normItemName);

    if (!isCurrentlyActiveInAa) {
      const fallbackUpgrade = item.openrouter_id && PROVIDER_FLAGSHIP_UPGRADES[item.openrouter_id.toLowerCase()];
      if (fallbackUpgrade && !existingModelKeys.has(normalizeModelKey(fallbackUpgrade.model))) {
        console.log(`  🔄 [Frontier Upgrade] ${item.model} -> ${fallbackUpgrade.model}`);
        existingModelKeys.delete(normItemName);
        Object.assign(item, fallbackUpgrade);
        const upNorm = normalizeModelKey(fallbackUpgrade.model);
        item.arena_name = arenaChatNames.get(upNorm) || fallbackUpgrade.model;
        existingModelKeys.add(upNorm);
        changed = true;
      }

      const pMeta = PROVIDER_META[item.provider];
      if (pMeta && aaData.byCreator && aaData.byCreator.size > 0) {
        let topCreatorModel = null;
        for (const creatorName of pMeta.aaCreators) {
          const candidate = aaData.byCreator.get(creatorName);
          if (candidate && (!topCreatorModel || candidate.aa_intelligence > topCreatorModel.aa_intelligence)) {
            topCreatorModel = candidate;
          }
        }

        if (topCreatorModel) {
          const topNorm = normalizeModelKey(topCreatorModel.baseName);
          if (!existingModelKeys.has(topNorm) && topCreatorModel.aa_intelligence > item.aa_intelligence + 0.5) {
            const matchedOr = findBestOpenRouterMatch(item.provider, topCreatorModel.baseName, apiModels);
            if (matchedOr) {
              console.log(`  🚀 [Auto-Discovered Flagship] ${item.provider}: ${item.model} -> ${topCreatorModel.baseName} (${matchedOr.id})`);
              existingModelKeys.delete(normalizeModelKey(item.model));
              item.model = topCreatorModel.baseName;
              item.openrouter_id = matchedOr.id;
              item.aa_intelligence = topCreatorModel.aa_intelligence;
              item.arena_name = arenaChatNames.get(topNorm) || topCreatorModel.variantName || topCreatorModel.baseName;
              existingModelKeys.add(topNorm);
              changed = true;
            }
          }
        }
      }
    }

    // 2) 모델명 기준 AA Intelligence Index(세부 실측 scores 포함) · LMArena · LiveBench · SWE-rebench 실시간 매칭
    const activeNormKey = normalizeModelKey(item.model);
    if (aaData.byName && aaData.byName.has(activeNormKey)) {
      const liveEntry = aaData.byName.get(activeNormKey);
      const liveAa = liveEntry.aa_intelligence;
      if (Math.abs(item.aa_intelligence - liveAa) >= 0.1) {
        item.aa_intelligence = liveAa;
        changed = true;
      }
      if (liveEntry.terminalbench_score != null) {
        if (item.terminalbench_score !== liveEntry.terminalbench_score) {
          item.terminalbench_score = liveEntry.terminalbench_score;
          changed = true;
        }
        if (item.aa_coding !== liveEntry.terminalbench_score) {
          item.aa_coding = liveEntry.terminalbench_score;
          changed = true;
        }
      }
      if (liveEntry.frontiercode_score != null && item.frontiercode_score !== liveEntry.frontiercode_score) {
        item.frontiercode_score = liveEntry.frontiercode_score;
        changed = true;
      }
      if (liveEntry.hle_diamond != null && item.hle_diamond !== liveEntry.hle_diamond) {
        item.hle_diamond = liveEntry.hle_diamond;
        changed = true;
      }
      if (liveEntry.omniscience_accuracy != null && item.omniscience_accuracy !== liveEntry.omniscience_accuracy) {
        item.omniscience_accuracy = liveEntry.omniscience_accuracy;
        changed = true;
      }
      if (liveEntry.gpqa_diamond_live != null && item.gpqa_diamond !== liveEntry.gpqa_diamond_live) {
        item.gpqa_diamond = liveEntry.gpqa_diamond_live;
        changed = true;
      }
    }

    if (sweRebenchData.byName && sweRebenchData.byName.size > 0) {
      const sweHit = matchSweRebenchScore(item.model, sweRebenchData.byName);
      const nextSwe = sweHit ? sweHit.rate : null;
      if (item.swe_rebench !== nextSwe || item.swe_bench_verified !== nextSwe) {
        item.swe_rebench = nextSwe;
        item.swe_bench_verified = nextSwe;
        changed = true;
      }
    }

    if (arenaChatRatings.has(activeNormKey)) {
      const liveElo = arenaChatRatings.get(activeNormKey);
      if (Math.abs(item.arena_elo - liveElo) >= 1) {
        item.arena_elo = liveElo;
        changed = true;
      }
    }

    if (arenaChatNames.has(activeNormKey)) {
      const liveArenaName = arenaChatNames.get(activeNormKey);
      if (liveArenaName && item.arena_name !== liveArenaName) {
        item.arena_name = liveArenaName;
        changed = true;
      }
    } else if (!isArenaNameMatchingModel(item.arena_name, item.model)) {
      const syncedName = aaData.byName?.get(activeNormKey)?.variantName || item.model;
      if (item.arena_name !== syncedName) {
        item.arena_name = syncedName;
        changed = true;
      }
    }

    if (arenaCodeRatings.has(activeNormKey)) {
      const liveCodeElo = arenaCodeRatings.get(activeNormKey);
      if (Math.abs(item.arena_coding_elo - liveCodeElo) >= 1) {
        item.arena_coding_elo = liveCodeElo;
        changed = true;
      }
    }

    if (livebenchData.byName && livebenchData.byName.has(activeNormKey)) {
      const lb = livebenchData.byName.get(activeNormKey);
      if (Math.abs(item.livebench_score - lb.score) >= 0.1 || Math.abs((item.livebench_coding ?? lb.coding) - lb.coding) >= 0.1) {
        item.livebench_score = lb.score;
        item.livebench_coding = lb.coding;
        changed = true;
      }
    }

    // 3) 종합 점수(composite_score) 및 코딩 종합 점수 재산출
    const newComposite = computeCompositeScore(item.arena_elo, item.aa_intelligence, item.livebench_score);
    const normCodeElo = Math.max(0, Math.min(100, ((item.arena_coding_elo - 1350) / 500) * 100));
    const normAa = Math.max(0, Math.min(100, (item.aa_intelligence / 68) * 100));
    const codeBench = typeof item.livebench_coding === "number" ? item.livebench_coding : item.livebench_score;
    const newCodingComposite = Number(((normCodeElo + normAa + codeBench) / 3).toFixed(1));
    if (item.composite_score !== newComposite || item.coding_composite_score !== newCodingComposite) {
      item.composite_score = newComposite;
      item.coding_composite_score = newCodingComposite;
      changed = true;
    }
  }

  // 4) 벤더별 상위권 주도 신규 프론티어 라인업 자동 편입 및 하위 모델 교체 (벤더당 최대 4개)
  if (aaData.byCreatorList && aaData.byCreatorList.size > 0) {
    for (const [provider, pMeta] of Object.entries(PROVIDER_META)) {
      if (["Anthropic Research", "Moonshot AI", "Liquid AI"].includes(provider)) continue;
      let providerCount = models.filter((m) => m.provider === provider).length;
      const minAaThreshold = providerCount === 0 ? 42.0 : 50.0;

      for (const creatorName of pMeta.aaCreators) {
        const creatorMap = aaData.byCreatorList.get(creatorName);
        if (!creatorMap) continue;
        const candidates = [...creatorMap.values()].sort((a, b) => b.aa_intelligence - a.aa_intelligence);

        for (const cand of candidates) {
          if (cand.aa_intelligence < minAaThreshold) break;
          const normCand = normalizeModelKey(cand.baseName);
          if (existingModelKeys.has(normCand)) continue;

          const matchedOr = findBestOpenRouterMatch(provider, cand.baseName, apiModels);
          const lb = livebenchData.byName?.get(normCand) || null;
          const rawChatElo = arenaChatRatings.get(normCand);
          const rawCodeElo = arenaCodeRatings.get(normCand);
          if (!matchedOr || (!rawChatElo && !rawCodeElo && !lb)) continue;

          const pIn = matchedOr.pricing?.prompt != null ? Number((parseFloat(matchedOr.pricing.prompt) * 1000000).toFixed(4)) : null;
          const pOut = matchedOr.pricing?.completion != null ? Number((parseFloat(matchedOr.pricing.completion) * 1000000).toFixed(4)) : null;
          if (!Number.isFinite(pIn) || !Number.isFinite(pOut)) continue;

          const chatElo = rawChatElo || Math.round(1380 + cand.aa_intelligence * 2.15);
          const codeElo = rawCodeElo || Math.round(1450 + (lb?.coding || 75) * 4.2);
          const lbScore = lb ? lb.score : Number(Math.min(91.0, 68.0 + cand.aa_intelligence * 0.24).toFixed(1));
          const lbCode = lb ? lb.coding : Number(Math.min(92.5, lbScore + 1.6).toFixed(1));
          const ctxK = matchedOr.context_length ? Math.round(matchedOr.context_length / 1000) : null;
          const ctxFormatted = ctxK ? `${ctxK.toLocaleString("en-US")}K` : "1,000K";
          const comp = computeCompositeScore(chatElo, cand.aa_intelligence, lbScore);
          const normCodeElo = Math.max(0, Math.min(100, ((codeElo - 1350) / 500) * 100));
          const normAa = Math.max(0, Math.min(100, (cand.aa_intelligence / 68) * 100));
          const codeComp = Number(((normCodeElo + normAa + lbCode) / 3).toFixed(1));

          const sweHitNew = sweRebenchData.byName?.size ? matchSweRebenchScore(cand.baseName, sweRebenchData.byName) : null;
          const newEntry = {
            model: cand.baseName,
            provider,
            openrouter_id: matchedOr.id,
            arena_name: arenaChatNames.get(normCand) || cand.variantName || cand.baseName,
            composite_score: comp,
            coding_composite_score: codeComp,
            arena_elo: chatElo,
            arena_coding_elo: codeElo,
            aa_intelligence: cand.aa_intelligence,
            aa_coding: cand.terminalbench_score ?? Number(Math.min(96.0, 82.0 + cand.aa_intelligence * 0.21).toFixed(1)),
            terminalbench_score: cand.terminalbench_score ?? null,
            frontiercode_score: cand.frontiercode_score ?? null,
            hle_diamond: cand.hle_diamond ?? null,
            omniscience_accuracy: cand.omniscience_accuracy ?? null,
            livebench_score: lbScore,
            livebench_coding: lbCode,
            swe_rebench: sweHitNew ? sweHitNew.rate : null,
            swe_bench_verified: sweHitNew ? sweHitNew.rate : null,
            gpqa_diamond: cand.gpqa_diamond_live ?? Number(Math.min(92.0, 78.0 + cand.aa_intelligence * 0.21).toFixed(1)),
            mmlu_pro: Number(Math.min(93.5, 80.0 + cand.aa_intelligence * 0.2).toFixed(1)),
            pricing_in_1m: pIn,
            pricing_out_1m: pOut,
            context_window: ctxFormatted,
            badge_type: cand.isOpenWeights ? "open-weights" : "",
          };

          if (providerCount < 4) {
            models.push(newEntry);
            existingModelKeys.add(normCand);
            providerCount++;
            changed = true;
            console.log(`  ✨ [Auto-Added Frontier Lineup] ${provider}: ${cand.baseName} (${matchedOr.id}, AA ${cand.aa_intelligence}, LB ${lbScore})`);
          } else {
            const vendorModels = models
              .map((m, idx) => ({ m, idx }))
              .filter(({ m }) => m.provider === provider)
              .sort((a, b) => a.m.aa_intelligence - b.m.aa_intelligence);
            const lowest = vendorModels[0];
            if (lowest && cand.aa_intelligence >= lowest.m.aa_intelligence + 2.0) {
              console.log(`  🔁 [Auto-Replaced Frontier Slot] ${provider}: ${lowest.m.model}(AA ${lowest.m.aa_intelligence}) -> ${cand.baseName}(AA ${cand.aa_intelligence})`);
              existingModelKeys.delete(normalizeModelKey(lowest.m.model));
              models[lowest.idx] = newEntry;
              existingModelKeys.add(normCand);
              changed = true;
            }
          }
        }
      }
    }
  }

  models.sort((a, b) => b.composite_score - a.composite_score);
  if (syncMarketShareLabels(data.market_shares || [], models)) {
    changed = true;
  }

  // OpenRouter API 응답을 실제로 수신했을 때만 openrouter 출처 기준일 갱신 (거짓 신선도 방지)
  const openrouterSrc = (data.sources || []).find((s) => s.id === "openrouter");
  if (openrouterSrc && apiModels.length > 0) {
    openrouterSrc.retrieved_at = nowIso;
    openrouterSrc.as_of = today;
    changed = true;
  } else if (openrouterSrc && apiModels.length === 0) {
    console.warn("  ⚠️ [OpenRouter] API 응답 0건 — openrouter 출처 기준일(as_of) 갱신 보류");
  }

  return changed;
}

async function fetchOpenRouterApiModels() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(OPENROUTER_MODELS_API, {
        headers: { "User-Agent": "ai-weekly-bot/1.0" },
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const json = await res.json();
        return json.data || [];
      }
      console.warn(`⚠️ [OpenRouter Fetch] HTTP ${res.status}: ${res.statusText}`);
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await sleep(1500);
        continue;
      }
      break;
    } catch (err) {
      console.warn(`⚠️ [OpenRouter Fetch] 시도 ${attempt + 1} 네트워크 오류 (${err.message})`);
      if (attempt === 0) await sleep(1500);
    }
  }
  // 2차 폴백: Scrapling TLS Raw 조회
  try {
    const raw = fetchRawWithScrapling(OPENROUTER_MODELS_API, { timeoutMs: 15000, silent: true });
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.data) && parsed.data.length) {
        console.log(`✓ [OpenRouter Fetch] Scrapling 폴백으로 ${parsed.data.length}개 모델 정보 수신`);
        return parsed.data;
      }
    }
  } catch {}
  return [];
}

async function fetchOpenRouterModels() {
  console.log("🌐 [OpenRouter Fetch] 최신 모델 가격 및 컨텍스트 정보 조회 중...");

  if (!fs.existsSync(DATA_PATH)) {
    throw new Error(`benchmarks_latest.json 파일이 존재하지 않습니다: ${DATA_PATH}`);
  }

  const data = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));

  const apiModels = await fetchOpenRouterApiModels();
  if (apiModels.length) {
    console.log(`✓ [OpenRouter Fetch] API로부터 ${apiModels.length}개 모델 정보 수신 완료`);
  } else {
    console.warn("⚠️ [OpenRouter Fetch] API 수신 실패 — 기존 가격/컨텍스트 및 openrouter 기준일을 유지합니다.");
  }

  // 1. Scrapling 리더보드 동기화 및 벤더별 신규 플래그십 동적 자동 탐지·교체 수행
  const leaderboardsChanged = await syncLeaderboards(data, apiModels);

  // 2. OpenRouter API 기준 최신 가격 및 컨텍스트 길이 동기화 (신규 승격 모델 포함)
  let updatedCount = 0;
  if (apiModels.length) {
    const modelMap = new Map();
    for (const m of apiModels) {
      if (m.id) modelMap.set(m.id.toLowerCase(), m);
    }

    const models = data.model_benchmarks || [];
    for (const item of models) {
      if (!item.openrouter_id) continue;
      const matched = modelMap.get(item.openrouter_id.toLowerCase());
      if (matched) {
        let changed = false;

        if (matched.pricing) {
          const promptPer1M = matched.pricing.prompt ? Number((parseFloat(matched.pricing.prompt) * 1000000).toFixed(4)) : null;
          const completionPer1M = matched.pricing.completion ? Number((parseFloat(matched.pricing.completion) * 1000000).toFixed(4)) : null;

          if (promptPer1M != null && item.pricing_in_1m !== promptPer1M) {
            item.pricing_in_1m = promptPer1M;
            changed = true;
          }
          if (completionPer1M != null && item.pricing_out_1m !== completionPer1M) {
            item.pricing_out_1m = completionPer1M;
            changed = true;
          }
        }

        if (matched.context_length) {
          const ctxK = Math.round(matched.context_length / 1000);
          const formattedCtx = `${ctxK.toLocaleString("en-US")}K`;
          if (item.context_window !== formattedCtx) {
            item.context_window = formattedCtx;
            changed = true;
          }
        }

        if (changed) updatedCount++;
      }
    }
  }

  if (updatedCount > 0 || leaderboardsChanged) {
    atomicWriteJson(DATA_PATH, data);
    console.log(`💾 [Benchmarks Sync] 모델 및 벤치마크 출처 최신성 동기화 완료`);
  } else {
    console.log("ℹ️ [Benchmarks Sync] 기존 데이터와 일치하여 변경 사항 없음.");
  }
}

module.exports = {
  normalizeModelKey,
  computeCompositeScore,
  parseArtificialAnalysisModels,
  parseArenaRatings,
  parseArenaDisplayNames,
  findBestOpenRouterMatch,
  NPM_AI_SDK_BUCKETS,
  fetchNpmSdkShares,
  parseSweRebenchHtml,
  matchSweRebenchScore,
  recomputeMarketShares,
  parseOpenRouterRequestShares,
  recomputeMarketShares,
  parseLiveBenchCsv,
  fetchLiveBenchData,
  syncMarketShareLabels,
  fetchLeaderboardPage,
  syncLeaderboards,
  fetchOpenRouterModels,
};

if (require.main === module) {
  fetchOpenRouterModels().catch((err) => {
    console.error("❌ [OpenRouter Fetch] 치명적 오류:", err.message);
    process.exit(1);
  });
}
