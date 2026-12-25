#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const moment = require("moment-timezone");
const { buildSocialArchive } = require("./build_social_archive");
const { mirrorSocialThumbnails, pruneOrphanThumbnails } = require("./mirror_thumbnails");
const { atomicWriteJson } = require("../core/io");

const ROOT = path.join(__dirname, "..", "..");
const IN = path.join(ROOT, "data", "social_candidates.json");
const LATEST = path.join(ROOT, "site", "public", "data", "social_latest.json");
const ARCHIVE_DIR = path.join(ROOT, "data", "social");
const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const API_KEY = process.env.GEMINI_API_KEY;
const LIMIT = Number(process.env.SOCIAL_LIMIT || 20);
const MIN_RELEVANCE = Number(process.env.SOCIAL_MIN_RELEVANCE || 40);
const MIN_PER_PLATFORM = Number(process.env.SOCIAL_MIN_PER_PLATFORM || 3);
const REQUIRED_PLATFORMS = ["instagram", "x", "threads"];

const PROMPT = `너는 AI 활용 팁 큐레이터다. 각 게시물에 대해 판단하라.
- drop: AI(생성형 AI, 프롬프트, AI 도구 활용, 에이전트, 모델 소식)와 무관하거나 광고·잡담·단순홍보면 true
- relevance: 0~100 (실용적 프롬프트/워크플로우/도구 팁일수록 높게)
- title_ko: 30자 이내 한국어 제목 (원문이 영어면 반드시 한국어로 번역)
- summary_ko: 한국어 2~3줄 요약(원문 복제 금지, 핵심만 재서술, 본문에 없는 내용 금지)
- tags: 한국어 태그 2~4개
출력: {"items":[{"id":"...","drop":false,"relevance":80,"title_ko":"...","summary_ko":"...","tags":["..."]}]}
id 는 입력값 그대로, 입력 전부에 대해 반환.`;

const PLACEHOLDER_RE = /\[임시\s*번역\]|\bTODO\b|\bTBD\b/i;
const KO_RE = /[가-힣]/;

function popularity(m = {}) {
  const raw = (m.likes || 0) + 3 * (m.reposts || 0) + 2 * (m.replies || 0);
  return raw <= 0 ? 0 : Math.min(100, Math.round(Math.log10(raw + 1) * 20));
}

function rank(items, limit = LIMIT) {
  const scored = items
    .map((it) => ({ ...it, score: Math.round(0.6 * (it.relevance || 0) + 0.4 * popularity(it.metrics)) }))
    .sort((a, b) => b.score - a.score);

  const byPlatform = new Map();
  for (const it of scored) {
    if (!byPlatform.has(it.platform)) byPlatform.set(it.platform, []);
    byPlatform.get(it.platform).push(it);
  }

  const picked = [];
  const pickedIds = new Set();

  // 1차: 필수 플랫폼(instagram, x, threads)에서 최소 MIN_PER_PLATFORM건씩 우선 보장
  for (const p of REQUIRED_PLATFORMS) {
    const list = byPlatform.get(p) || [];
    for (const it of list.slice(0, MIN_PER_PLATFORM)) {
      if (picked.length >= limit) break;
      if (!pickedIds.has(it.id)) {
        picked.push(it);
        pickedIds.add(it.id);
      }
    }
  }

  // 2차: 나머지 슬롯은 전체 플랫폼 간 라운드로빈 + 점수순으로 채움
  const queues = [...byPlatform.values()].map((list) => list.filter((it) => !pickedIds.has(it.id)));
  let progressed = true;
  while (picked.length < limit && progressed) {
    progressed = false;
    for (const q of queues) {
      if (picked.length >= limit) break;
      if (!q.length) continue;
      const it = q.shift();
      if (!pickedIds.has(it.id)) {
        picked.push(it);
        pickedIds.add(it.id);
        progressed = true;
      }
    }
  }

  return picked.sort((a, b) => b.score - a.score);
}

function qualityIssues(item, fact) {
  const issues = [];
  const title = String(item.title_ko || "").trim();
  const summary = String(item.summary_ko || "").trim();
  if (!title) issues.push("title_ko 누락");
  else if (!KO_RE.test(title)) issues.push("title_ko 미번역");
  if (!summary) issues.push("summary_ko 누락");
  else if (!KO_RE.test(summary)) issues.push("summary_ko 미번역");
  if (PLACEHOLDER_RE.test(title) || PLACEHOLDER_RE.test(summary)) issues.push("플레이스홀더 잔존");
  if (Number(item.relevance || 0) < MIN_RELEVANCE) issues.push(`relevance ${item.relevance} < ${MIN_RELEVANCE}`);
  if (!Array.isArray(item.tags) || item.tags.length === 0) issues.push("tags 누락");
  if (fact && fact.text && summary && summary.length >= 40 && fact.text.includes(summary)) {
    issues.push("summary_ko 원문 그대로 복사");
  }
  return issues;
}

const { callGeminiJson } = require("../core/gemini-client");

async function callGemini(posts) {
  const payload = posts.map((p) => ({ id: p.id, author: p.author, text: p.text.slice(0, 1500) }));
  const parsed = await callGeminiJson({
    apiKey: API_KEY,
    model: MODEL,
    prompt: `${PROMPT}\n\n게시물:\n${JSON.stringify(payload)}`,
  });
  return parsed.items || [];
}

function validate(file = LATEST, opts = {}) {
  const candidatesFile = opts.candidatesFile || IN;
  const archiveDir = opts.archiveDir || ARCHIVE_DIR;
  if (!fs.existsSync(candidatesFile)) {
    console.error(`검증 불가: ${candidatesFile} 없음 — collect_social.js 를 먼저 실행할 것`);
    process.exit(1);
  }
  const { posts = [] } = JSON.parse(fs.readFileSync(candidatesFile, "utf-8"));
  const factMap = new Map(posts.map((p) => [p.id, p]));
  const data = JSON.parse(fs.readFileSync(file, "utf-8"));
  const items = data.items || [];
  const recentIds = loadRecentCuratedIds(archiveDir, data.date || "");
  const violations = [];

  if (!items.length) violations.push("(전체) items 0건");
  if (items.length > LIMIT) violations.push(`(전체) items ${items.length} > 상한 ${LIMIT}`);

  const seen = new Set();
  for (const it of items) {
    if (seen.has(it.id)) violations.push(`${it.id}: 중복 id`);
    if (recentIds.has(it.id)) violations.push(`${it.id}: 최근 7일 아카이브와 중복된 id`);
    seen.add(it.id);
    const fact = factMap.get(it.id);
    if (!fact) {
      violations.push(`${it.id}: 후보에 없는 id`);
      continue;
    }
    if (it.url !== fact.url) violations.push(`${it.id}: url 불일치 (${it.url} ≠ ${fact.url})`);
    if (it.author !== fact.author) violations.push(`${it.id}: author 불일치 (${it.author} ≠ ${fact.author})`);
    for (const issue of qualityIssues(it, fact)) violations.push(`${it.id}: ${issue}`);
  }

  const dist = items.reduce((acc, it) => ({ ...acc, [it.platform]: (acc[it.platform] || 0) + 1 }), {});
  console.log(`검증 대상 ${items.length}건 (${file}) · 플랫폼 분포: ${JSON.stringify(dist)}`);
  for (const reqPlatform of REQUIRED_PLATFORMS) {
    const candidateCount = posts.filter((p) => p.platform === reqPlatform).length;
    const pickedCount = dist[reqPlatform] || 0;
    if (candidateCount >= 2 && pickedCount < 2) {
      violations.push(`(전체) ${reqPlatform} 후보가 ${candidateCount}건 있는데 최종 ${pickedCount}건만 선별됨 (최소 2건 필수)`);
    } else if (candidateCount === 0) {
      console.warn(`[social:warn] ${reqPlatform} 후보 0건 — 수집 상태 점검 필요`);
    }
  }
  if (violations.length) {
    console.error(`❌ 규격 위반 ${violations.length}건:`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log("✅ 규격 통과 — 배포 가능");
}

function loadRecentCuratedIds(archiveDir = ARCHIVE_DIR, excludeDate = "", lookbackDays = 7) {
  const seen = new Set();
  if (!fs.existsSync(archiveDir)) return seen;
  const files = fs
    .readdirSync(archiveDir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f !== `${excludeDate}.json`)
    .sort()
    .slice(-lookbackDays);
  for (const f of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(archiveDir, f), "utf-8"));
      for (const it of data.items || []) {
        if (it && it.id) seen.add(it.id);
      }
    } catch {
      // 손상된 과거 아카이브 파일은 건너뜀
    }
  }
  return seen;
}

/**
 * LLM 응답에서 허용된 큐레이션 필드만 추출하고, fact 의 진실 필드(id·platform·author·url·text·publishedAt·metrics)를
 * 강제 보존해 환각 덮어쓰기를 원천 차단합니다.
 */
function mergeCuratedItem(fact, judged) {
  return {
    id: fact.id,
    platform: fact.platform,
    author: fact.author,
    ...(fact.author_avatar ? { author_avatar: fact.author_avatar } : {}),
    url: fact.url,
    text: fact.text,
    thumbnail: fact.thumbnail || "",
    publishedAt: fact.publishedAt || "",
    metrics: fact.metrics || { likes: 0, reposts: 0, replies: 0, views: 0 },
    relevance: Math.max(0, Math.min(100, Number(judged.relevance) || 0)),
    title_ko: String(judged.title_ko || "").trim().slice(0, 80),
    summary_ko: String(judged.summary_ko || "").trim().slice(0, 400),
    tags: Array.isArray(judged.tags) ? judged.tags.slice(0, 4).map((t) => String(t).trim()).filter(Boolean) : [],
  };
}

async function main() {
  if (!API_KEY) {
    throw new Error("GEMINI_API_KEY 미설정 — `GEMINI_API_KEY=... node scripts/social/curate_social.js` 로 실행하거나 수동 큐레이션 후 `--validate` 를 실행하세요.");
  }
  if (!fs.existsSync(IN)) {
    throw new Error(`소셜 후보 파일 없음: ${IN} — collect_social.js 를 먼저 실행하세요.`);
  }
  const date = moment().tz("Asia/Seoul").format("YYYY-MM-DD");
  const recentIds = loadRecentCuratedIds(ARCHIVE_DIR, date);
  const { posts: rawPosts = [] } = JSON.parse(fs.readFileSync(IN, "utf-8"));
  const posts = rawPosts.filter((p) => !recentIds.has(p.id));
  const skippedDupes = rawPosts.length - posts.length;
  if (skippedDupes > 0) {
    console.log(`[social:curate] 최근 아카이브 중복 ${skippedDupes}건 제외 (${rawPosts.length} → ${posts.length})`);
  }
  if (posts.length === 0) {
    throw new Error("신규 소셜 후보 0건 — 기존 social_latest.json 보존을 위해 중단");
  }
  const byId = new Map(posts.map((p) => [p.id, p]));
  const judged = [];
  let failedBatches = 0;
  for (let i = 0; i < posts.length; i += 15) {
    const batch = posts.slice(i, i + 15);
    const batchNum = i / 15 + 1;
    try {
      judged.push(...(await callGemini(batch)));
    } catch (e) {
      console.warn(`[social:curate] 배치 ${batchNum} 실패 재시도: ${e.message}`);
      try {
        judged.push(...(await callGemini(batch)));
      } catch (e2) {
        failedBatches++;
        console.error(`[social:curate] 배치 ${batchNum} 최종 실패 (${e2.message}) — 나머지 배치로 계속 진행`);
      }
    }
  }
  if (failedBatches > 0) {
    console.warn(`[social:curate] 배치 ${failedBatches}건 실패 (부분 결과로 계속 진행)`);
  }
  const kept = [];
  const seen = new Set();
  for (const j of judged) {
    if (j.drop || !byId.has(j.id) || seen.has(j.id)) continue;
    const fact = byId.get(j.id);
    const merged = mergeCuratedItem(fact, j);
    if (qualityIssues(merged, fact).length) continue;
    seen.add(j.id);
    kept.push(merged);
  }
  const items = rank(kept);
  if (items.length === 0) {
    throw new Error("큐레이션 통과 항목 0건 — 기존 social_latest.json 보존을 위해 저장 중단");
  }
  const out = { date, generatedAt: new Date().toISOString(), count: items.length, items };
  const archiveFile = path.join(ARCHIVE_DIR, `${date}.json`);
  atomicWriteJson(LATEST, out);
  atomicWriteJson(archiveFile, out);
  try {
    const thumbRes = await mirrorSocialThumbnails([LATEST, archiveFile]);
    const pruned = pruneOrphanThumbnails();
    console.log(`[social:thumb] mirrored=${thumbRes.mirrored} reused=${thumbRes.reused} failed=${thumbRes.failed} pruned=${pruned.removed}`);
  } catch (e) {
    console.warn(`[social:thumb] 미러링 경고 (기존 URL 유지): ${e.message}`);
  }
  const archiveStats = buildSocialArchive();
  console.log(`[social:curate] ${posts.length} → 유지 ${kept.length} → 게시 ${items.length} (누적 ${archiveStats.total_days}일 · ${archiveStats.total_items}건)`);
}

module.exports = { popularity, rank, qualityIssues, mergeCuratedItem, validate, loadRecentCuratedIds };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes("--validate")) {
    const target = args.find((a) => !a.startsWith("-")) || LATEST;
    validate(target);
  } else {
    main().catch((e) => { console.error(e.message); process.exit(1); });
  }
}
