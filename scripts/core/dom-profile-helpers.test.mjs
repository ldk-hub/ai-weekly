import assert from "node:assert";
import { test } from "node:test";
import {
  githubAvatarUrl,
  faviconAvatarUrl,
  formatAuthorHandle,
  resolveAuthorProfileUrl,
  resolveProfileAvatar,
  renderAvatarBadge,
} from "../../site/src/v4/js/core/dom.js";

test("dom profile helpers: githubAvatarUrl appends size=80/s=80 and handles valid owners", () => {
  assert.strictEqual(
    githubAvatarUrl("lymvista", "https://github.com/lymvista.png"),
    "https://github.com/lymvista.png?size=80",
  );
  assert.strictEqual(
    githubAvatarUrl("octocat", "https://avatars.githubusercontent.com/u/12345?v=4"),
    "https://avatars.githubusercontent.com/u/12345?v=4&s=80",
  );
  assert.strictEqual(
    githubAvatarUrl("octocat", "https://avatars.githubusercontent.com/u/12345?v=4&s=120"),
    "https://avatars.githubusercontent.com/u/12345?v=4&s=120",
  );
  assert.strictEqual(githubAvatarUrl("foo.bar"), "https://github.com/foo.bar.png?size=80");
  assert.strictEqual(githubAvatarUrl("../bad"), "");
});

test("dom profile helpers: faviconAvatarUrl, formatAuthorHandle, and resolveAuthorProfileUrl", () => {
  assert.strictEqual(
    faviconAvatarUrl("chatgpt.com"),
    "https://www.google.com/s2/favicons?domain=chatgpt.com&sz=64",
  );
  assert.strictEqual(
    faviconAvatarUrl("https://www.theverge.com/2026/12/ai"),
    "https://www.google.com/s2/favicons?domain=theverge.com&sz=64",
  );
  assert.strictEqual(faviconAvatarUrl("not-a-domain"), "");

  assert.strictEqual(formatAuthorHandle("joshproductletter", "instagram"), "@joshproductletter");
  assert.strictEqual(formatAuthorHandle("@@minchoi", "x"), "@minchoi");
  assert.strictEqual(formatAuthorHandle("unknown", "aitimes"), "");
  assert.strictEqual(formatAuthorHandle("박찬 기자", "aitimes"), "박찬 기자");

  assert.strictEqual(resolveAuthorProfileUrl("x", "@minchoi"), "https://x.com/minchoi");
  assert.strictEqual(resolveAuthorProfileUrl("instagram", "joshproductletter"), "https://www.instagram.com/joshproductletter/");
  assert.strictEqual(resolveAuthorProfileUrl("threads", "@higgsfield.ai"), "https://www.threads.com/@higgsfield.ai");
  assert.strictEqual(resolveAuthorProfileUrl("bluesky", "@simonwillison.net"), "https://bsky.app/profile/simonwillison.net");
  assert.strictEqual(resolveAuthorProfileUrl("github", "lymvista"), "https://github.com/lymvista");
  assert.strictEqual(resolveAuthorProfileUrl("hackernews", "@zacalot"), "https://news.ycombinator.com/user?id=zacalot");
  assert.strictEqual(resolveAuthorProfileUrl("reddit", "r/LocalLLaMA · u/bob"), "https://www.reddit.com/r/LocalLLaMA/");
});

test("dom profile helpers: resolveProfileAvatar avoids 403 unavatar hosts and renders icon/monogram badges", () => {
  assert.deepStrictEqual(
    resolveProfileAvatar({ platform: "x", author: "@minchoi" }),
    { url: "https://unavatar.io/x/minchoi", isIcon: false },
  );
  assert.deepStrictEqual(
    resolveProfileAvatar({ platform: "bluesky", author: "@gigazine.net" }),
    { url: "https://unavatar.io/bluesky/gigazine.net", isIcon: false },
  );
  assert.deepStrictEqual(
    resolveProfileAvatar({ platform: "instagram", author: "@prompt_what" }),
    { url: "", isIcon: false },
  );
  assert.deepStrictEqual(
    resolveProfileAvatar({ platform: "threads", author: "@higgsfield.ai" }),
    { url: "", isIcon: false },
  );
  assert.deepStrictEqual(
    resolveProfileAvatar({ platform: "official_lab", url: "https://openai.com/news/post" }),
    { url: "https://www.google.com/s2/favicons?domain=openai.com&sz=64", isIcon: true },
  );

  const igBadge = renderAvatarBadge("@prompt_what", "instagram", "", { preferAuthorMonogram: true });
  assert.ok(igBadge.includes(">PW</text>"), `고유 작성자 이니셜(PW) 기대: ${igBadge}`);

  const iconBadge = renderAvatarBadge("ChatGPT", "", faviconAvatarUrl("chatgpt.com"), { isIcon: true });
  assert.ok(iconBadge.includes("aw-avatar-img--icon"));
});
