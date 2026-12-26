#!/usr/bin/env node
// node scripts/plugins/curate.test.js
const assert = require("assert");
const { curate, toItem, readmeSimilarity, qualityScore, buzzScore, recencyScore, normalizeName, MAX_PER_OWNER, SECTION_MAX, EXCLUDE_REPOS, applyRankDelta, isExcludedOfficialClassic, computeFallbackScore, groundTruthMerge, findValidationErrors } = require("./curate");

const base = (over) => ({
  id: "o/r",
  name: "r",
  owner: "o",
  url: "https://github.com/o/r",
  description: "a claude code skill that does something useful for developers",
  topics: ["claude-code", "skill", "ai", "agent", "tool"],
  stars: 800,
  license: "MIT",
  created_days_ago: 10,
  pushed_days_ago: 2,
  velocity_score: 100,
  readme_len: 2000,
  readme_sections: 5,
  readme_install: true,
  readme_examples: 3,
  readme_media: true,
  root_names: ["README.md", "tests", ".github", "src"],
  hn: [],
  ...over,
});

// quality 즉시컷 — 스펙의 세 조건이 실제로 발행을 막는다
assert.strictEqual(qualityScore(base({ readme_len: 150 })).score, 0);
assert.strictEqual(qualityScore(base({ root_names: ["README.md"] })).score, 0);
assert.strictEqual(qualityScore(base({ license: null, stars: 99 })).score, 0);
assert.ok(qualityScore(base({ license: null, stars: 100 })).score > 0, "stars 100 이상은 라이선스 없어도 통과");

// quality 는 stars 를 재사용하지 않는다 — 별 많은 빈 리포가 만점받던 회귀 방지
assert.ok(qualityScore(base({ stars: 200000, readme_len: 300, readme_sections: 0, readme_install: false, readme_examples: 0, readme_media: false, root_names: ["README.md", "a.js"] })).score < 50);

// recency 는 마지막 커밋 기준 — 방치된 신상이 만점받던 회귀 방지
assert.strictEqual(recencyScore(base({ pushed_days_ago: 60 })), 0);
assert.strictEqual(recencyScore(base({ pushed_days_ago: 0 })), 100);

// buzz 는 engagement 로그 가중 — 언급 유무 이진값이 아니다
assert.strictEqual(buzzScore(base({ hn: [] })), 0);
assert.ok(buzzScore(base({ hn: [{ points: 3, comments: 0 }] })) < buzzScore(base({ hn: [{ points: 300, comments: 120 }] })));

// 이름 정규화: 파생 접미사와 생태계 공통 꼬리를 떼고 원본과 충돌시킨다
assert.strictEqual(normalizeName("ponytail-improved"), normalizeName("ponytail"));
assert.strictEqual(normalizeName("foo_v2"), normalizeName("foo"));

// 재업로드 컷: 같은 이름의 원본이 풀에 있으면 stars 높은 쪽만 남는다
{
  const { rising, pending } = curate([
    base({ id: "orig/ponytail", name: "ponytail", owner: "orig", stars: 95000 }),
    base({ id: "copy/ponytail-improved", name: "ponytail-improved", owner: "copy", stars: 586 }),
  ]);
  assert.deepStrictEqual(rising.map((r) => r.id), ["orig/ponytail"]);
  assert.match(pending.find((p) => p.id === "copy/ponytail-improved").reason, /원본 채택/);
}

// 원본이 풀에 없어도 파생 이름은 자동 발행하지 않는다 (수동 검토로 넘김)
{
  const { rising, pending } = curate([base({ id: "copy/openclaude-improved", name: "openclaude-improved", owner: "copy" })]);
  assert.strictEqual(rising.length, 0);
  assert.match(pending[0].reason, /파생 이름/);
}

// owner 상한: 한 owner 가 카테고리를 갈아타도 섹션을 잠식하지 못한다
{
  const cats = [
    { description: "mcp server for claude", topics: ["mcp"] },
    { description: "agent orchestration", topics: ["agent"] },
    { description: "a claude skill pack", topics: ["skill"] },
    { description: "harness for eval", topics: ["harness"] },
  ];
  const { rising, pending } = curate(
    cats.map((c, i) => base({ id: `dup/r${i}`, name: `r${i}`, owner: "dup", stars: 900 - i, ...c }))
  );
  assert.strictEqual(rising.filter((r) => r.owner === "dup").length, MAX_PER_OWNER);
  assert.strictEqual(pending.filter((p) => /owner 상한/.test(p.reason)).length, cats.length - MAX_PER_OWNER);
}

// classic 은 stars≥500 · 60일+ · 30일 내 커밋 세 조건 모두, rising 과 겹치면 rising 우선
{
  const old = base({ id: "old/lib", name: "lib", created_days_ago: 400, velocity_score: 40, stars: 90000 });
  assert.strictEqual(curate([old]).classic.length, 1);
  assert.strictEqual(curate([base({ ...old, pushed_days_ago: 45 })]).classic.length, 0, "1년 방치는 classic 아님");
  assert.strictEqual(curate([base({ ...old, stars: 499 })]).classic.length, 0);
  assert.strictEqual(curate([base({ ...old, created_days_ago: 20, velocity_score: 95 })]).rising.length, 1, "신상이면 rising 우선");
  assert.strictEqual(curate([base({ ...old, created_days_ago: 20 })]).pending[0].reason, "임계치 미달", "신상이라도 성장 근거 없으면 보류");
}

// 단일출처 rising 은 폭발 성장(velocity≥90)일 때만 통과하고 low_confidence 로 표기된다
{
  const weak = base({ velocity_score: 85, created_days_ago: 5 });
  assert.strictEqual(curate([weak]).rising.length, 0);
  assert.strictEqual(curate([weak]).pending[0].reason, "단일출처 + score<70");
  const strong = curate([base({ velocity_score: 95, created_days_ago: 5 })]).rising[0];
  assert.strictEqual(strong.low_confidence, true);
}

// buzz 는 플랫폼 수에 따라 가산되고, 단일 플랫폼은 가산이 없다
{
  const one = base({ mentions: [{ platform: "hn", points: 10, comments: 5 }] });
  const two = base({ mentions: [{ platform: "hn", points: 10, comments: 5 }, { platform: "reddit", points: 0, comments: 0 }] });
  assert.ok(buzzScore(two) - buzzScore(one) >= 10, "2개 플랫폼이면 +10");
  const three = base({ mentions: [...two.mentions, { platform: "devto", points: 0, comments: 0 }] });
  assert.ok(buzzScore(three) - buzzScore(one) >= 15, "3개 플랫폼이면 +15");
}

// 다중출처는 단일출처 강등을 면한다 — 강등 규칙이 sources 를 실제로 본다는 확인
{
  const weak = { velocity_score: 85, created_days_ago: 5 };
  assert.strictEqual(curate([base(weak)]).rising.length, 0);
  const withBuzz = curate([base({ ...weak, mentions: [{ platform: "reddit", points: 40, comments: 12 }] })]).rising;
  assert.strictEqual(withBuzz.length, 1);
  assert.deepStrictEqual(withBuzz[0].sources, ["github", "reddit"]);
  assert.strictEqual(withBuzz[0].low_confidence, false);
}

// README 최소해시 추정기 — 동일 문서는 1, 무관 문서는 0 근처
{
  const a = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.strictEqual(readmeSimilarity(a, a), 1);
  assert.ok(readmeSimilarity(a, [91, 92, 93, 94, 95, 96, 97, 98]) < 0.2);
  assert.strictEqual(readmeSimilarity(a, []), 0);
}

// description 완전 동일 → 재업로드로 보고 stars 높은 쪽만 (README 를 새로 쓴 사본을 잡는 실제 신호)
{
  const desc = "Makes your AI agent think like the laziest senior dev in the room, never over-engineer";
  const { rising, pending } = curate([
    base({ id: "orig/tool", name: "tool", owner: "orig", stars: 95000, description: desc }),
    base({ id: "copy/other-name", name: "othername", owner: "copy", stars: 500, description: desc }),
  ]);
  assert.deepStrictEqual(rising.map((r) => r.id), ["orig/tool"]);
  assert.match(pending.find((p) => p.id === "copy/other-name").reason, /description 완전 동일/);
}

// 사이트가 읽는 필드 계약 — 하나라도 빠지면 카드가 조용히 빈다
{
  const item = toItem(curate([base()]).rising[0]);
  for (const k of ["id", "name", "owner", "title_ko", "official_url", "repo_url", "category", "score", "trend_score",
    "stars", "velocity_7d", "velocity_score", "growth_rate", "v7d_estimated", "source_count", "sources", "evidence",
    "status", "catchphrase", "summary_ko", "key_features", "use_case", "install_hint", "badge", "badges", "tags", "thumbnail_url"]) {
    assert.ok(k in item, `latest.json 필드 누락: ${k}`);
  }
  assert.ok(item.badges.includes("🆕 신상"), "생성 30일 이내는 신상 배지");
}

// threads 및 instagram 소셜 버즈 가산점 및 4개 플랫폼 +20 보너스
{
  const four = base({
    mentions: [
      { platform: "hn", points: 10, comments: 5 },
      { platform: "x", points: 20, comments: 0 },
      { platform: "threads", points: 30, comments: 10 },
      { platform: "instagram", points: 50, comments: 20 },
    ],
  });
  assert.ok(buzzScore(four) >= 60, "4개 플랫폼 통합 인게이지먼트와 +20 보너스로 고점 획득");
}

// 초신성 패스 (Supernova Fast-Track): 200~499★ 신생 리포가 다중 소셜 버즈를 가질 때 Rising 승격 및 🌟 초신성 배지 부여
{
  const supernova = base({
    stars: 280,
    created_days_ago: 8,
    velocity_score: 90,
    threads: [{ points: 150, comments: 20, url: "https://threads.net/test" }],
    x: [{ points: 200, comments: 50, url: "https://x.com/test" }],
  });
  const res = curate([supernova]);
  assert.strictEqual(res.rising.length, 1, "280★ 초신성 리포가 Rising으로 승격");
  assert.strictEqual(res.rising[0].is_supernova, true);
  const item = toItem(res.rising[0]);
  assert.ok(item.badges.includes("🌟 초신성"), "🌟 초신성 배지 포함");
}

// 직전 스냅샷 기반 is_new 및 rank_delta 자동 계산 검증
{
  const prevSnap = {
    rising: [{ id: "a/one" }, { id: "b/two" }, { id: "c/three" }],
    classic: [{ id: "d/four" }],
  };
  const currentSnap = {
    rising: [{ id: "c/three" }, { id: "e/new-repo" }, { id: "a/one" }],
    classic: [{ id: "d/four" }, { id: "b/two" }],
  };
  const annotated = applyRankDelta(currentSnap, prevSnap);
  // c/three: 직전 3위 -> 현재 1위 (rank_delta = +2, is_new = false)
  assert.strictEqual(annotated.rising[0].is_new, false);
  assert.strictEqual(annotated.rising[0].prev_rank, 3);
  assert.strictEqual(annotated.rising[0].rank_delta, 2);
  // e/new-repo: 직전 스냅샷 미존재 (is_new = true, rank_delta = null)
  assert.strictEqual(annotated.rising[1].is_new, true);
  assert.strictEqual(annotated.rising[1].prev_rank, null);
  assert.strictEqual(annotated.rising[1].rank_delta, null);
  // a/one: 직전 1위 -> 현재 3위 (rank_delta = -2, is_new = false)
  assert.strictEqual(annotated.rising[2].is_new, false);
  assert.strictEqual(annotated.rising[2].rank_delta, -2);
  // b/two: 직전 rising 에 있었고 이번 주 classic 으로 이동 (is_new = false, classic 내 prev_rank = null)
  assert.strictEqual(annotated.classic[1].is_new, false);
  assert.strictEqual(annotated.classic[1].rank_delta, null);
}

// Gemini(Google) · Claude(Anthropic) · ChatGPT(OpenAI) 공식 오픈소스 Classic 제외 검증
{
  for (const id of ["anthropics/claude-code", "anthropics/skills", "google-gemini/gemini-cli", "google/adk-python", "openai/codex"]) {
    assert.strictEqual(isExcludedOfficialClassic(id), true, `공식 3사 제외 누락: ${id}`);
  }
  for (const id of ["DietrichGebert/ponytail", "Graphify-Labs/graphify", "mattpocock/skills"]) {
    assert.strictEqual(isExcludedOfficialClassic(id), false, `커뮤니티 리포 오차단: ${id}`);
  }

  const officialOld = base({ id: "anthropics/claude-code", name: "claude-code", owner: "anthropics", created_days_ago: 400, velocity_score: 20, stars: 160000 });
  const curateRes = curate([officialOld]);
  assert.strictEqual(curateRes.classic.length, 0, "공식 3사 리포는 classic 제외");
  assert.match(curateRes.pending[0].reason, /공식 빅테크/);

  const candMap = new Map([
    ["anthropics/claude-code", { id: "anthropics/claude-code", name: "claude-code", owner: "anthropics", url: "https://github.com/anthropics/claude-code", stars: 160000, velocity_7d: 800, velocity_score: 12 }],
    ["dup/r1", { id: "dup/r1", name: "r1", owner: "dup", url: "https://github.com/dup/r1", stars: 3000, velocity_7d: 500, velocity_score: 80 }],
    ["dup/r2", { id: "dup/r2", name: "r2", owner: "dup", url: "https://github.com/dup/r2", stars: 2500, velocity_7d: 400, velocity_score: 75 }],
    ["dup/r3", { id: "dup/r3", name: "r3", owner: "dup", url: "https://github.com/dup/r3", stars: 2000, velocity_7d: 300, velocity_score: 70 }],
  ]);
  const mergedClassic = groundTruthMerge(
    [{ id: "anthropics/claude-code", category: "agent", trend_score: 90, title_ko: "t", catchphrase: "c", summary_ko: "s" }],
    candMap,
    "classic",
  );
  assert.strictEqual(mergedClassic.length, 0, "groundTruthMerge에서도 공식 3사 classic 차단");

  const mergedRising = groundTruthMerge(
    [
      { id: "dup/r1", category: "skill", trend_score: 90, title_ko: "t1", catchphrase: "c", summary_ko: "s" },
      { id: "dup/r2", category: "mcp", trend_score: 85, title_ko: "t2", catchphrase: "c", summary_ko: "s" },
      { id: "dup/r3", category: "agent", trend_score: 80, title_ko: "t3", catchphrase: "c", summary_ko: "s" },
    ],
    candMap,
    "rising",
  );
  assert.strictEqual(mergedRising.length, MAX_PER_OWNER, "groundTruthMerge 섹션 내 owner 상한(2건) 강제");

  const errs = findValidationErrors({
    rising: [],
    classic: [{ id: "google-gemini/gemini-cli", owner: "google-gemini", category: "agent", title_ko: "한글", summary_ko: "한글", catchphrase: "한글", key_features: ["a"] }],
  });
  assert.ok(errs.some((e) => e.includes("Classic 제외 대상")), "findValidationErrors가 공식 3사 classic 오류 탐지");
}

// computeFallbackScore 변별력 및 bluesky buzz 가산 검증
{
  const fast = computeFallbackScore({
    stars: 6166, v7d: 4316, velocity_score: 100, v7d_estimated: false,
    description: "Fast Rust computer use agent for desktop automation", topics: ["rust", "agent", "mcp", "claude-code"],
    language: "Rust", pushed_days_ago: 0,
  }, "rising");
  const slow = computeFallbackScore({
    stars: 989, v7d: 82, velocity_score: 100, v7d_estimated: true,
    description: "Small tool", topics: [], language: null, pushed_days_ago: 18,
  }, "rising");
  assert.ok(fast - slow >= 20, `동점 70점 도배 대신 유의미한 변별력 확보 필요 (${fast} vs ${slow})`);
  assert.ok(buzzScore(base({ hn: [], bluesky: [{ points: 50, comments: 10 }] })) > 0, "bluesky 버즈 가산 반영");
}

// EXCLUDE_REPOS 차단 및 SECTION_MAX 총 상한 검증
{
  assert.ok(EXCLUDE_REPOS.has("ruvnet/RuView"), "RuView 제외 목록 포함");
  const excMap = new Map([
    ["ruvnet/RuView", { id: "ruvnet/RuView", name: "RuView", owner: "ruvnet", url: "https://github.com/ruvnet/RuView", stars: 110000, velocity_7d: 2500, velocity_score: 50 }],
  ]);
  assert.strictEqual(
    groundTruthMerge([{ id: "ruvnet/RuView", category: "mcp", trend_score: 80, title_ko: "t", catchphrase: "c", summary_ko: "s" }], excMap, "classic").length,
    0,
    "groundTruthMerge에서 EXCLUDE_REPOS 차단",
  );
  const excErrs = findValidationErrors({
    rising: [],
    classic: [{ id: "ruvnet/RuView", owner: "ruvnet", category: "mcp", title_ko: "한글", summary_ko: "한글", catchphrase: "한글", key_features: ["a"] }],
  });
  assert.ok(excErrs.some((e) => e.includes("EXCLUDE_REPOS")), "findValidationErrors가 EXCLUDE_REPOS 탐지");

  const tooMany = Array.from({ length: SECTION_MAX.rising + 2 }, (_, i) => ({
    id: `o${i}/r${i}`, owner: `o${i}`, category: ["skill", "mcp", "agent", "harness"][i % 4],
    title_ko: "한글", summary_ko: "한글", catchphrase: "한글", key_features: ["a"],
  }));
  const maxErrs = findValidationErrors({ rising: tooMany, classic: [] });
  assert.ok(maxErrs.some((e) => e.includes("총 개수 상한")), "SECTION_MAX 총 상한 검증");
}

console.log("curate.test.js — all assertions passed");
