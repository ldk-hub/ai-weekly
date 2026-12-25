const assert = require("assert");
const { normalizeTweet, normalizeScrapedX, normalizeThread, normalizeRedditItem, normalizeInstagram, normalizeBlueskyPost, dedupe, filterByWindow, collectInstagram, collectX, collectBluesky } = require("./collect_social");
const { parseCountToken, parseMetaCounts, parseMetaDate, parseMetaCaption, enrichItem, hasInstagramCookie, parseStreamedItems, buildEgoScript } = require("./ig_profile");

const nowIso = new Date().toISOString();
const oldIso = new Date(Date.now() - 36 * 3600 * 1000).toISOString();

const t = normalizeTweet({
  id: "1", text: "Prompt tip: ...", createdAtISO: nowIso,
  author: { screenName: "prompt_what" }, metrics: { likes: 900, retweets: 50, replies: 3, views: 10000 },
  media: [{ url: "https://pbs.twimg.com/a.jpg" }],
});
assert.strictEqual(t.id, "x:1");
assert.strictEqual(t.url, "https://x.com/prompt_what/status/1");
assert.strictEqual(t.metrics.reposts, 50);
assert.strictEqual(t.thumbnail, "https://pbs.twimg.com/a.jpg");

const sx = normalizeScrapedX({
  id: "212", author: "rowancheung", body: "AI roundup", publish_date: oldIso,
  url: "https://x.com/rowancheung/status/212", thumbnail: "", metrics: { likes: 500, reposts: 20, replies: 5, views: 9000 },
});
assert.strictEqual(sx.id, "x:212");
assert.strictEqual(sx.author, "@rowancheung");
assert.strictEqual(sx.metrics.views, 9000);

const th = normalizeThread({
  url: "https://www.threads.com/@ekke.now/post/ABC", author: "ekke.now",
  body: "Claude 활용법", publish_date: nowIso, metrics: { likes: 120 },
});
assert.strictEqual(th.id, "threads:ABC");
assert.strictEqual(th.author, "@ekke.now");
assert.strictEqual(th.metrics.likes, 120);

assert.strictEqual(dedupe([t, t, th]).length, 2);
assert.strictEqual(filterByWindow([t, sx], 24).length, 1);
assert.strictEqual(filterByWindow([t, sx], 48).length, 2);
assert.strictEqual(filterByWindow([{ ...t, publishedAt: "" }, { ...t, publishedAt: "invalid-date" }], 48).length, 0, "날짜 누락/파싱 불가 게시물은 시간창 통과 금지");

const rd = normalizeRedditItem({
  id: "t3_1xtgkhj",
  title: "Structured prompt workflow",
  link: "https://www.reddit.com/r/PromptEngineering/comments/1xtgkhj/structured_prompt/",
  author: "/u/Cloudy_Day912",
  content: '<div class="md"><p>Use XML tags for evals.</p></div><img src="https://i.redd.it/demo.png"> submitted by /u/Cloudy_Day912',
  isoDate: nowIso,
}, "promptengineering");
assert.strictEqual(rd.id, "reddit:1xtgkhj");
assert.strictEqual(rd.platform, "reddit");
assert.strictEqual(rd.author, "r/PromptEngineering · u/Cloudy_Day912");
assert.strictEqual(rd.thumbnail, "https://i.redd.it/demo.png");
assert.ok(rd.text.includes("Structured prompt workflow") && rd.text.includes("Use XML tags"));
assert.strictEqual(dedupe([t, th, rd]).length, 3);

assert.strictEqual(parseCountToken("1.2K"), 1200);
assert.strictEqual(parseCountToken("1.5만"), 15000);
assert.deepStrictEqual(parseMetaCounts("13 likes, 7 comments - prompt_what", ""), { likes: 13, reposts: 0, replies: 7, views: 0 });
const ig = normalizeInstagram({
  url: "https://www.instagram.com/aiscene.kr/p/DfoCvaACU99/",
  author: "aiscene.kr",
  body: "Claude Whiteboards & Sheets guide",
  publish_date: nowIso,
  thumbnail: "https://scontent.cdninstagram.com/demo.jpg",
  metaDesc: "3 likes, 2 comments - aiscene.kr",
});
assert.strictEqual(ig.id, "instagram:DfoCvaACU99");
assert.strictEqual(ig.platform, "instagram");
assert.strictEqual(ig.author, "@aiscene.kr");
assert.strictEqual(ig.metrics.likes, 3);
assert.strictEqual(ig.metrics.replies, 2);
const enriched = enrichItem({
  author: "vibe.trender",
  body: "vibe.trender",
  publish_date: "",
  metaDesc: '7 likes, 26 comments - vibe.trender - November 10, 2026: "클로드 코드 오픈소스 4종 정리\n설치 가이드". ',
});
assert.ok(enriched.body.includes("클로드 코드 오픈소스 4종"));
assert.strictEqual(enriched.publish_date, "2026-11-10T12:00:00.000Z");
assert.strictEqual(dedupe([t, th, rd, ig]).length, 4);

assert.strictEqual(hasInstagramCookie({ INSTAGRAM_SESSIONID: "abc" }, "/nonexistent/ig.json"), true);
assert.strictEqual(hasInstagramCookie({}, "/nonexistent/ig.json"), false);
const egoScriptDefault = buildEgoScript({ handles: ["prompt_what"], limit: 2, maxAgeHours: 24 });
assert.ok(egoScriptDefault.includes("instagram-collect-"), "기본 taskSpace 이름이 고정값이 아닌 실행별 고유값이어야 함");
assert.ok(egoScriptDefault.includes("claimTaskSpace"), "종료된 taskSpace 재점유 복구 로직 포함 필수");
assert.ok(egoScriptDefault.includes("task.adopt"), "재점유 후 탭 adopt 처리 필수");
assert.ok(egoScriptDefault.includes("DEADLINE_MS"), "소프트 데드라인 루프 가드 필수");
const streamed = parseStreamedItems('noise\n{"__item":{"url":"https://www.instagram.com/p/ABC/","author":"a"}}\n');
assert.strictEqual(streamed.length, 1);
assert.strictEqual(streamed[0].author, "a");

// parseMetaDate / parseMetaCaption support both `on Month Day, Year:` (Level 1 Fetcher) and `- Month Day, Year:`
assert.strictEqual(
  parseMetaDate('11 likes, 3 comments - prompt_what on December 8, 2026: "AI workflow tip"'),
  "2026-12-08T12:00:00.000Z",
);
assert.strictEqual(
  parseMetaCaption('11 likes, 3 comments - prompt_what on December 8, 2026: "AI workflow tip"'),
  "AI workflow tip",
);

(async () => {
  // 1) Scrapling 최우선: 쿠키가 없어도 Scrapling을 먼저 호출하고, 목표치 충족 시 세션 폴백(ego-browser)은 호출하지 않음
  let egoCalled = 0;
  let scraplingCalled = 0;
  const igPrimaryOnly = await collectInstagram(["prompt_what", "aiscene.kr"], 48, {
    minTarget: 2,
    scrapeSocialAsync: async (platform, opts) => {
      scraplingCalled += 1;
      assert.strictEqual(platform, "instagram");
      assert.strictEqual(opts.maxAgeHours, 48);
      return [
        { url: "https://www.instagram.com/prompt_what/p/AAA/", author: "prompt_what", body: "AI prompt guide", publish_date: nowIso },
        { url: "https://www.instagram.com/aiscene.kr/p/BBB/", author: "aiscene.kr", body: "Claude Code update", publish_date: nowIso },
      ];
    },
    collectInstagramEgo: async () => {
      egoCalled += 1;
      return [];
    },
  });
  assert.strictEqual(scraplingCalled, 1, "Scrapling 1차 최우선 호출 필수");
  assert.strictEqual(egoCalled, 0, "Scrapling 목표치 충족 시 세션 폴백 생략");
  assert.strictEqual(igPrimaryOnly.length, 2);

  // 2) Scrapling 결과 부족 시 미수집 계정에 한해 ego-browser 세션 폴백 실행 후 병합
  let fallbackHandlesSeen = null;
  const igWithFallback = await collectInstagram(["prompt_what", "vibe.trender"], 48, {
    minTarget: 2,
    scrapeSocialAsync: async () => [
      { url: "https://www.instagram.com/prompt_what/p/AAA/", author: "prompt_what", body: "AI prompt guide", publish_date: nowIso },
    ],
    collectInstagramEgo: async (handles) => {
      fallbackHandlesSeen = handles;
      return [
        { url: "https://www.instagram.com/vibe.trender/p/CCC/", author: "vibe.trender", body: "Vibe coding release", publish_date: nowIso },
      ];
    },
  });
  assert.deepStrictEqual(fallbackHandlesSeen, ["vibe.trender"], "이미 수집된 계정은 제외하고 미수집 계정만 세션 폴백");
  assert.strictEqual(igWithFallback.length, 2);

  // 3) 세션 폴백이 실패해도 1차 Scrapling 결과는 보존
  const igPreservePrimary = await collectInstagram(["prompt_what", "vibe.trender"], 48, {
    minTarget: 2,
    scrapeSocialAsync: async () => [
      { url: "https://www.instagram.com/prompt_what/p/AAA/", author: "prompt_what", body: "AI prompt guide", publish_date: nowIso },
    ],
    collectInstagramEgo: async () => {
      throw new Error("ego-browser unavailable");
    },
  });
  assert.strictEqual(igPreservePrimary.length, 1, "세션 폴백 실패 시 1차 Scrapling 수집분 보존 필수");

  // 4) X 역시 Scrapling 1차 우선 → 유효 건수 있을 때 Agent-Reach 세션 폴백 미호출
  let searchXCalled = 0;
  const xPrimaryOnly = await collectX(["rowancheung"], nowIso.slice(0, 10), 48, {
    runPythonScraper: async () => [
      { id: "999", author: "rowancheung", body: "New frontier model launch", publish_date: nowIso, url: "https://x.com/rowancheung/status/999" },
    ],
    searchX: async () => {
      searchXCalled += 1;
      return [];
    },
  });
  assert.strictEqual(searchXCalled, 0, "X Scrapling 유효 수집 시 Agent-Reach 세션 폴백 생략");
  assert.strictEqual(xPrimaryOnly.length, 1);

  // 5) Bluesky normalize & collect: 리포스트 제외, 썸네일/메트릭/URL 정규화 검증
  const bskyRes = await collectBluesky(["simonwillison.net"], 48, {
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        feed: [
          {
            reason: { $type: "app.bsky.feed.defs#reasonRepost" },
            post: { uri: "at://did:plc:abc/app.bsky.feed.post/repost1", author: { handle: "other.bsky.social" }, record: { text: "skip repost", createdAt: nowIso } },
          },
          {
            post: {
              uri: "at://did:plc:abc/app.bsky.feed.post/orig1",
              author: { handle: "simonwillison.net" },
              record: { text: "New Claude tool breakdown", createdAt: nowIso },
              embed: { external: { title: "Tool Note", uri: "https://example.com/tool", thumb: "https://cdn.bsky.app/thumb.jpg" } },
              likeCount: 64,
              repostCount: 12,
              quoteCount: 3,
              replyCount: 5,
            },
          },
        ],
      }),
    }),
  });
  assert.strictEqual(bskyRes.length, 1);
  assert.strictEqual(bskyRes[0].id, "bluesky:orig1");
  assert.strictEqual(bskyRes[0].url, "https://bsky.app/profile/simonwillison.net/post/orig1");
  assert.strictEqual(bskyRes[0].thumbnail, "https://cdn.bsky.app/thumb.jpg");
  assert.strictEqual(bskyRes[0].metrics.reposts, 15);
  assert.strictEqual(normalizeBlueskyPost({ post: { uri: "at://d/p/x1", author: { handle: "a.bsky.social" }, record: { text: "hi" } } }).platform, "bluesky");

  console.log("✅ collect_social.test.js 통과");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
