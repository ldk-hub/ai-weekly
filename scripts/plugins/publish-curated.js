#!/usr/bin/env node
// .tmp/04_curated.json → latest.json + 아카이브 양쪽 트리 + 인덱스 + RSS + OG.
// 주간 발행의 정식 경로. site-builder 는 이 스크립트 1콜 + 검증만 담당한다.
//
// 사용: node scripts/plugins/publish-curated.js [YYYY-MM-DD]   (기본값: 오늘)
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { resolveGitHubToken } = require("../core/github-token");
const { atomicWriteJson } = require("../core/io");
const { findValidationErrors } = require("./curate");

const ROOT = path.join(__dirname, "..", "..");
const CURATED = path.join(ROOT, ".tmp", "04_curated.json");
const LATEST = path.join(ROOT, "site", "public", "data", "latest.json");
const TODAY = process.argv[2] || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

async function fetchRepoStars(id, token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "ai-weekly-publisher",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`https://api.github.com/repos/${id}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = await res.json();
      return Number(data.stargazers_count);
    }
    if ((res.status === 429 || res.status >= 500) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    throw new Error(`HTTP ${res.status}`);
  }
  return NaN;
}

async function main() {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(TODAY)) {
    console.error(`bad date: ${TODAY} (expected YYYY-MM-DD)`);
    process.exit(1);
  }
  if (!fs.existsSync(CURATED)) {
    console.error(`curated file not found: ${CURATED}`);
    process.exit(1);
  }

  const d = JSON.parse(fs.readFileSync(CURATED, "utf8"));
  const all = [...(d.rising || []), ...(d.classic || [])];
  const token = resolveGitHubToken();

  for (const item of all) {
    if (item.needs_review || item.dropped_reason) {
      throw new Error(`publish gate violation: ${item.id}`);
    }
    try {
      const newStars = await fetchRepoStars(item.id, token);
      if (Number.isFinite(newStars)) {
        item.velocity_7d =
          typeof item.velocity_7d === "number" && typeof item.stars === "number"
            ? item.velocity_7d + (newStars - item.stars)
            : item.velocity_7d;
        item.stars = newStars;
      }
    } catch (e) {
      console.warn(`star resync skip (${item.id}): ${e.message.split("\n")[0]}`);
    }
  }

  const latest = {
    generated: TODAY,
    generated_at: TODAY,
    version: `v${TODAY.replaceAll("-", ".")}`,
    rising: d.rising || [],
    classic: d.classic || [],
  };

  // 발행 전 품질 게이트 통과 필수 — 위반 시 기존 latest.json 보존
  const errors = findValidationErrors(latest);
  if (errors.length) {
    console.error(`✗ publish quality gate 실패 (${errors.length}건):\n${errors.join("\n")}`);
    process.exit(1);
  }

  atomicWriteJson(LATEST, latest);
  const archiveDataPath = path.join(ROOT, "data", "archive", `${TODAY}.json`);
  const archiveSitePath = path.join(ROOT, "site", "public", "data", "archive", `${TODAY}.json`);
  atomicWriteJson(archiveDataPath, latest);
  atomicWriteJson(archiveSitePath, latest);

  // 아카이브 파일명 = 그 파일이 담은 발행분의 날짜 (자기 내용을 가리킨다).
  // 매주 사람이 기억해야 하는 후속 단계 3개를 여기서 함께 처리한다.
  for (const s of ["build-archive-index.js", "generate-rss.js", "generate-og.js"]) {
    try {
      execFileSync(process.execPath, [path.join(__dirname, "..", "core", s)], { stdio: "inherit" });
    } catch (e) {
      console.warn(`post-step failed (${s}): ${e.message.split("\n")[0]}`);
    }
  }

  console.log(`published ${TODAY}: rising=${latest.rising.length} classic=${latest.classic.length}`);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
