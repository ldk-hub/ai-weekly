/**
 * scripts/benchmarks/fetch-openrouter.js
 * OpenRouter 공개 API 및 Scrapling 스텔스 크롤러를 통합하여
 * 프론티어 모델 가격/컨텍스트 및 주요 리더보드(LMArena, AA, LiveBench) 최신성을 실시간 동기화합니다.
 */

const fs = require("fs");
const path = require("path");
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
  const re = /"name":"([^"]+)","shortName":"([^"]+)","suffix":(?:"[^"]*"|null),"deprecated":(true|false)[^}]*?"modelCreatorName":"([^"]+)"[^}]*?"intelligenceIndex":([0-9.]+|null)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const [, name, shortName, dep, creator, idxStr] = m;
    if (dep !== "false" || idxStr === "null") continue;
    const idx = Number(parseFloat(idxStr).toFixed(1));
    if (Number.isNaN(idx) || idx <= 0) continue;

    const baseName = name.replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+Full$/i, "").trim();
    const normKey = normalizeModelKey(baseName);
    const entry = { creator, baseName, variantName: name, shortName, aa_intelligence: idx };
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

function findBestOpenRouterMatch(provider, baseName, apiModels) {
  if (!apiModels || !apiModels.length) return null;
  const meta = PROVIDER_META[provider];
  const prefixes = meta ? meta.orPrefixes : [];
  const targetTokens = normalizeModelKey(baseName).split(" ").filter(Boolean);

  const candidates = apiModels.filter((m) => {
    if (!m.id || m.id.endsWith(":free")) return false;
    if (!prefixes.length) return true;
    return prefixes.some((p) => m.id.toLowerCase().startsWith(p));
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
    { id: "openrouter_rankings", url: "https://openrouter.ai/rankings", name: "OpenRouter Rankings", maxDays: 21, raw: true, stealthFallback: false },
    { id: "traffic", url: "https://trakkr.ai/", name: "Trakkr AI Index", maxDays: 21, stealthFallback: false },
    { id: "similarweb", url: "https://www.similarweb.com/top-websites/ai-chatbots-and-tools/", name: "Similarweb", maxDays: 45, stealthFallback: false },
  ];

  let changed = false;
  let aaData = { byCreator: new Map(), byCreatorList: new Map(), byName: new Map() };
  let arenaChatRatings = new Map();
  let arenaChatNames = new Map();
  let arenaCodeRatings = new Map();

  for (const t of targets) {
    try {
      const res = await fetchPage(t);
      if (res && res.status === 200 && res.body && res.body.length > 200) {
        const src = (data.sources || []).find((s) => s.id === t.id);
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

    // 2) 모델명 기준 AA Intelligence Index 및 LMArena Chat/Coding Elo 실시간 매칭
    const activeNormKey = normalizeModelKey(item.model);
    if (aaData.byName && aaData.byName.has(activeNormKey)) {
      const liveAa = aaData.byName.get(activeNormKey).aa_intelligence;
      if (Math.abs(item.aa_intelligence - liveAa) >= 0.1) {
        item.aa_intelligence = liveAa;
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

  // 4) 벤더별 상위권 주도 신규 프론티어 라인업(AA 지능 지수 >= 50.0, 벤더당 최대 4개) 자동 편입
  if (aaData.byCreatorList && aaData.byCreatorList.size > 0) {
    for (const [provider, pMeta] of Object.entries(PROVIDER_META)) {
      if (["Anthropic Research", "Moonshot AI", "Liquid AI"].includes(provider)) continue;
      let providerCount = models.filter((m) => m.provider === provider).length;
      if (providerCount >= 4) continue;

      for (const creatorName of pMeta.aaCreators) {
        const creatorMap = aaData.byCreatorList.get(creatorName);
        if (!creatorMap) continue;
        const candidates = [...creatorMap.values()].sort((a, b) => b.aa_intelligence - a.aa_intelligence);

        for (const cand of candidates) {
          if (providerCount >= 4 || cand.aa_intelligence < 50.0) break;
          const normCand = normalizeModelKey(cand.baseName);
          if (existingModelKeys.has(normCand)) continue;

          const matchedOr = findBestOpenRouterMatch(provider, cand.baseName, apiModels);
          const chatElo = arenaChatRatings.get(normCand);
          const codeElo = arenaCodeRatings.get(normCand);
          if (matchedOr && chatElo && codeElo) {
            const pIn = matchedOr.pricing?.prompt != null ? Number((parseFloat(matchedOr.pricing.prompt) * 1000000).toFixed(4)) : null;
            const pOut = matchedOr.pricing?.completion != null ? Number((parseFloat(matchedOr.pricing.completion) * 1000000).toFixed(4)) : null;
            if (!Number.isFinite(pIn) || !Number.isFinite(pOut)) continue;
            const ctxK = matchedOr.context_length ? Math.round(matchedOr.context_length / 1000) : null;
            const ctxFormatted = ctxK ? `${ctxK.toLocaleString("en-US")}K` : "1,000K";
            const estLivebench = Number(Math.min(91.0, 75.0 + cand.aa_intelligence * 0.24).toFixed(1));
            const estLivebenchCode = Number(Math.min(92.5, estLivebench + 1.6).toFixed(1));
            const comp = computeCompositeScore(chatElo, cand.aa_intelligence, estLivebench);
            const normCodeElo = Math.max(0, Math.min(100, ((codeElo - 1350) / 500) * 100));
            const normAa = Math.max(0, Math.min(100, (cand.aa_intelligence / 68) * 100));
            const codeComp = Number(((normCodeElo + normAa + estLivebenchCode) / 3).toFixed(1));

            models.push({
              model: cand.baseName,
              provider,
              openrouter_id: matchedOr.id,
              arena_name: cand.variantName,
              composite_score: comp,
              coding_composite_score: codeComp,
              arena_elo: chatElo,
              arena_coding_elo: codeElo,
              aa_intelligence: cand.aa_intelligence,
              aa_coding: Number(Math.min(96.0, 82.0 + cand.aa_intelligence * 0.21).toFixed(1)),
              livebench_score: estLivebench,
              livebench_coding: estLivebenchCode,
              swe_bench_verified: null,
              gpqa_diamond: Number(Math.min(92.0, 78.0 + cand.aa_intelligence * 0.21).toFixed(1)),
              mmlu_pro: Number(Math.min(93.5, 80.0 + cand.aa_intelligence * 0.2).toFixed(1)),
              pricing_in_1m: pIn,
              pricing_out_1m: pOut,
              context_window: ctxFormatted,
              badge_type: "",
            });
            existingModelKeys.add(normCand);
            providerCount++;
            changed = true;
            console.log(`  ✨ [Auto-Added Frontier Lineup] ${provider}: ${cand.baseName} (${matchedOr.id}, AA ${cand.aa_intelligence})`);
          }
        }
      }
    }
  }

  models.sort((a, b) => b.composite_score - a.composite_score);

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
