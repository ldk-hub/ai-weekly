/**
 * scripts/benchmarks/curate-benchmarks.js
 * AI 점유율 및 최신 현행(Active Frontier) 벤치마크 다중 출처(3곳) 평균 & 최신성 게이트(Staleness Gate) 검문 스크립트
 *
 * [집계 및 검증 원칙]
 * 1. Staleness Gate (과거 링크 엄격 배제):
 *    - 실행일(Run Date) 기준 점유율 출처는 45일(주간/일간 21일) 초과, 성능 벤치마크 출처는 30일 초과 미갱신 시 즉시 배제
 *    - 파싱 불가/미래 날짜 as_of 차단, 2026년 2월 이후 갱신이 멈춘 구형 swebench.com 등 과거 링크 원천 차단
 * 2. Multi-Source Ensemble Average (다중 출처 평균 산출):
 *    - 점유율: Similarweb(웹 방문) + npm AI SDK(개발자 SDK) + OpenRouter(개발자 API) 3곳 평균 정합성 및 합계 100% 검증
 *    - 성능: LMArena(Elo) + Artificial Analysis(Index/실측 scores) + LiveBench 2.0 + SWE-rebench 교차 검증
 * 3. Legacy Model Blocklist:
 *    - 과거 구버전 모델을 엄격히 차단하고 현행 프론티어 모델만 허용
 */

const fs = require("fs");
const path = require("path");
const { atomicWriteJson } = require("../core/io");

const DATA_PATH = path.resolve(__dirname, "../../site/public/data/benchmarks_latest.json");

// 명시적 구버전 모델 블랙리스트
const LEGACY_PATTERNS = [
  /3\.5\s*sonnet/i,
  /3\.5\s*haiku/i,
  /claude\s*3\.7/i,
  /gpt-4o/i,
  /gpt-5\./i,
  /claude-2/i,
  /llama-2/i,
  /llama-3/i,
  /gemini\s*1\.5/i,
  /gemini\s*2\.0/i,
  /gemini\s*2\.5/i,
  /gemini\s*3\.1\s*(?:pro|flash-lite)/i,
  /qwen3\.8-max/i,
  /kimi\s*k3(?!\.)/i,
  /grok\s*4\.[0-5]/i,
  /mistral-7b-instruct-v0\.1/i,
];

const MAX_MODELS_PER_PROVIDER = 4;

// 갱신 중단된 과거 벤치마크 사이트 차단 목록 (소문자 정규화 비교)
const BANNED_STALE_DOMAINS = [
  "swebench.com",
  "lmsys-old",
];

function validateBenchmarksData(data, runDate = new Date()) {
  const errors = [];
  const sourceLogs = [];
  const todayKst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(runDate);
  const todayMs = Date.parse(todayKst);

  // 1. 출처 최신성 게이트 (Staleness Gate) 검증
  const sources = data?.sources || [];
  if (sources.length < 6) {
    errors.push(`다중 출처(최소 6개: 점유율 3 + 성능 3) 요건 미달: 현재 ${sources.length}개`);
  }

  for (const src of sources) {
    const urlLower = String(src.url || "").toLowerCase();
    for (const banned of BANNED_STALE_DOMAINS) {
      if (urlLower.includes(banned)) {
        errors.push(`[Staleness Gate 위반] 갱신이 중단된 과거 링크 포함: ${src.url}`);
      }
    }

    if (src.evidence) {
      const evPath = path.resolve(__dirname, "../..", src.evidence);
      if (!fs.existsSync(evPath)) {
        errors.push(`[Staleness Gate 위반] 존재하지 않는 evidence 파일 참조: ${src.evidence}`);
      }
    }

    if (!src.as_of || !/^\d{4}-\d{2}-\d{2}$/.test(String(src.as_of))) {
      errors.push(`[Staleness Gate 위반] 출처 기준일(as_of)이 누락되거나 YYYY-MM-DD 형식이 아닙니다: ${src.id} (${src.as_of})`);
      continue;
    }

    const asOfMs = Date.parse(src.as_of);
    const ageDays = Math.floor((todayMs - asOfMs) / (1000 * 60 * 60 * 24));
    const maxDays =
      src.id === "npm_sdk" || src.id === "trakkr" || src.id === "traffic" || src.id === "openrouter_rankings"
        ? 21
        : src.category === "share"
        ? 45
        : 30;

    if (!Number.isFinite(ageDays)) {
      errors.push(`[Staleness Gate 위반] 출처 '${src.name}'의 기준일(${src.as_of})을 파싱할 수 없습니다.`);
    } else if (ageDays < -1) {
      errors.push(`[Staleness Gate 위반] 출처 '${src.name}'(${src.as_of})가 미래 날짜입니다 (${ageDays}일).`);
    } else if (ageDays > maxDays) {
      errors.push(`[Staleness Gate 위반] 출처 '${src.name}'(${src.as_of})가 실행일 기준 ${ageDays}일 경과하여 허용 한도(${maxDays}일)를 초과했습니다.`);
    } else {
      sourceLogs.push(`  ✓ 출처 최신성 통과: [${src.label}] ${src.name} (기준일: ${src.as_of}, ${ageDays}일 전)`);
    }
  }

  // 2. 점유율 데이터 다중 출처(3곳) 평균 및 합계 100% 검증
  const shares = data?.market_shares || [];
  let totalShare = 0;

  if (!shares.length) {
    errors.push("market_shares 항목이 0개입니다.");
  }

  for (const item of shares) {
    const bd = item.sources_breakdown;
    const referralVal =
      bd && typeof bd.npm_sdk === "number"
        ? bd.npm_sdk
        : bd && typeof bd.trakkr_referral === "number"
        ? bd.trakkr_referral
        : bd && typeof bd.statcounter_referral === "number"
        ? bd.statcounter_referral
        : bd && typeof bd.referral_traffic === "number"
        ? bd.referral_traffic
        : undefined;

    if (
      !bd ||
      typeof bd.similarweb_visit !== "number" ||
      typeof referralVal !== "number" ||
      typeof bd.openrouter_api !== "number"
    ) {
      errors.push(`'${item.name}' 점유율에 3곳 출처 세부 데이터(sources_breakdown)가 누락되었습니다.`);
      continue;
    }

    const expectedAvg = (bd.similarweb_visit + referralVal + bd.openrouter_api) / 3;
    if (Math.abs(item.share_pct - expectedAvg) > 0.05) {
      errors.push(`'${item.name}'의 평균 점유율(${item.share_pct}%)이 3곳 산술 평균(${expectedAvg.toFixed(2)}%)과 일치하지 않습니다.`);
    }
    totalShare += item.share_pct;
  }

  if (shares.length && Math.abs(totalShare - 100.0) > 0.15) {
    errors.push(`점유율 합계가 100%가 아닙니다: ${totalShare.toFixed(2)}%`);
  }

  // 3. 모델 벤치마크 3대 리더보드 및 구버전 배제 검증
  const benchmarks = data?.model_benchmarks || [];
  if (!benchmarks.length) {
    errors.push("model_benchmarks 항목이 0개입니다.");
  }

  const providerCounts = new Map();
  const seenModels = new Set();
  for (const item of benchmarks) {
    if (
      !item.model ||
      typeof item.composite_score !== "number" ||
      typeof item.coding_composite_score !== "number" ||
      typeof item.arena_elo !== "number" ||
      typeof item.arena_coding_elo !== "number" ||
      typeof item.aa_intelligence !== "number" ||
      typeof item.livebench_score !== "number" ||
      item.pricing_in_1m == null ||
      item.pricing_out_1m == null
    ) {
      errors.push(`3대 리더보드 필수 지표가 누락된 모델 발견: ${item.model || JSON.stringify(item).slice(0, 80)}`);
      continue;
    }

    const modelKey = item.model.trim().toLowerCase();
    if (seenModels.has(modelKey)) {
      errors.push(`[정책 위반] 동일 모델 중복 수록: "${item.model}"`);
    }
    seenModels.add(modelKey);

    if (item.provider) {
      const cnt = (providerCounts.get(item.provider) || 0) + 1;
      if (cnt > MAX_MODELS_PER_PROVIDER) {
        errors.push(`[정책 위반] 동일 벤더(${item.provider}) 모델 과다 수록(${cnt}개 > 최대 ${MAX_MODELS_PER_PROVIDER}개): "${item.model}"`);
      }
      providerCounts.set(item.provider, cnt);
    }

    const orId = String(item.openrouter_id || "").trim().toLowerCase();
    if (orId && (orId.startsWith("~") || /:(?:free|batch|extended|exacto)$/.test(orId))) {
      errors.push(`[정책 위반] 비표준 OpenRouter 모델 ID 변형 포함(${item.openrouter_id}): "${item.model}"`);
    }

    for (const pattern of LEGACY_PATTERNS) {
      if (pattern.test(item.model)) {
        errors.push(`[정책 위반] 구버전 모델이 포함되어 있습니다: "${item.model}". 최신 현행(Active Frontier) 모델만 집계해야 합니다.`);
        break;
      }
    }
  }

  return {
    errors,
    sourceLogs,
    todayKst,
    totalShare,
    sharesCount: shares.length,
    modelsCount: benchmarks.length,
  };
}

function validateAndCurate({ validateOnly = false } = {}) {
  console.log("🔍 [Benchmarks] 다중 출처(3곳) 평균 및 실행일 기준 최신성 게이트(Staleness Gate) 검증 시작...");

  if (!fs.existsSync(DATA_PATH)) {
    console.error(`❌ [Benchmarks] 데이터 파일이 존재하지 않습니다: ${DATA_PATH}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(DATA_PATH, "utf-8");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error("❌ [Benchmarks] JSON 파싱 오류:", err);
    process.exit(1);
  }

  const runDate = new Date();
  const res = validateBenchmarksData(data, runDate);
  console.log(`📅 검문 기준 일시 (Run Date): ${runDate.toISOString()} (KST ${res.todayKst})`);
  for (const log of res.sourceLogs) console.log(log);
  console.log(`📊 점유율 항목 수: ${res.sharesCount}개 (3곳 평균 합계: ${res.totalShare.toFixed(2)}%)`);
  console.log(`🏆 프론티어 벤치마크 모델 수: ${res.modelsCount}개`);

  if (res.errors.length) {
    console.error(`\n❌ [Benchmarks] 검증 실패 (${res.errors.length}건):`);
    for (const err of res.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log("✅ [Benchmarks] 최신성 게이트(Staleness Gate), 3곳 평균 산출 무결성, 구버전 배제 검증 모두 통과! (PASS)");
  if (validateOnly) return;

  // 4. 주간 아카이빙 및 파일 미러링 (원자적 쓰기)
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
  const nowIso = now.toISOString();
  data.updated_at = nowIso;

  atomicWriteJson(DATA_PATH, data);
  console.log(`💾 [Benchmarks] benchmarks_latest.json 최신화 완료 (updated_at: ${nowIso})`);

  const archiveDirs = [
    path.resolve(__dirname, "../../data/archive"),
    path.resolve(__dirname, "../../site/public/data/archive"),
  ];

  for (const archiveDir of archiveDirs) {
    const fileName = `benchmarks_${today}.json`;
    const archiveFile = path.join(archiveDir, fileName);
    atomicWriteJson(archiveFile, data);

    const indexFile = path.join(archiveDir, "benchmarks_index.json");
    let index = { archives: [] };
    if (fs.existsSync(indexFile)) {
      try {
        index = JSON.parse(fs.readFileSync(indexFile, "utf-8"));
        if (!Array.isArray(index.archives)) index.archives = [];
      } catch (err) {
        console.warn(`[Benchmarks] ${path.basename(indexFile)} 파싱 경고:`, err.message);
      }
    }

    const entry = {
      file: fileName,
      updated_at: nowIso,
      market_shares_count: res.sharesCount,
      models_count: res.modelsCount,
    };
    const existingIdx = index.archives.findIndex((a) => a.file === fileName);
    if (existingIdx >= 0) index.archives[existingIdx] = entry;
    else index.archives.unshift(entry);
    index.archives.sort((a, b) => String(b.file || "").localeCompare(String(a.file || "")));
    atomicWriteJson(indexFile, index);
    console.log(`📦 [Benchmarks] 아카이브 저장 완료: ${path.relative(path.resolve(__dirname, "../.."), archiveFile)}`);
  }
}

module.exports = {
  validateBenchmarksData,
  validateAndCurate,
  BANNED_STALE_DOMAINS,
  LEGACY_PATTERNS,
};

if (require.main === module) {
  validateAndCurate({ validateOnly: process.argv.includes("--validate") });
}
