#!/usr/bin/env node
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const path = require("path");
const { loadSeeds } = require("./seeds");

function resolveEgoBin(env = process.env, platform = process.platform) {
  if (env.EGO_BROWSER_BIN && String(env.EGO_BROWSER_BIN).trim()) return String(env.EGO_BROWSER_BIN).trim();
  const home = os.homedir();
  const candidates = platform === "win32"
    ? [
        path.join(home, ".local", "share", "ego", "active_version_dir", "ego-browser.exe"),
        path.join(home, ".local", "bin", "ego-browser.exe"),
      ]
    : [
        path.join(home, ".local", "bin", "ego-browser"),
        path.join(home, ".local", "share", "ego", "active_version_dir", "ego-browser"),
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "ego-browser";
}

const EGO_BIN = resolveEgoBin();

function hasInstagramCookie(env = process.env, cookiePath = path.join(os.homedir(), ".config", "instagram", "cookie.json")) {
  if (env && String(env.INSTAGRAM_SESSIONID || "").trim()) return true;
  if (!cookiePath || !fs.existsSync(cookiePath)) return false;
  try {
    const data = JSON.parse(fs.readFileSync(cookiePath, "utf8"));
    return Boolean(String(data.sessionid || data.session_id || "").trim());
  } catch {
    return false;
  }
}

function parseCountToken(raw = "") {
  const s = String(raw || "").replace(/,/g, "").trim();
  const m = s.match(/([\d.]+)\s*([kKmM만천]?)/);
  if (!m) return 0;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return 0;
  const unit = m[2].toLowerCase();
  if (unit === "k" || unit === "천") return Math.round(num * 1000);
  if (unit === "m") return Math.round(num * 1000000);
  if (unit === "만") return Math.round(num * 10000);
  return Math.round(num);
}

function parseMetaCounts(metaDesc = "", likesText = "") {
  const likesMatch = metaDesc.match(/([\d.,]+\s*[kKmM]?)\s*likes?/i) || likesText.match(/([\d.,]+\s*[kKmM만천]?)\s*(?:개|likes?)/i);
  const repliesMatch = metaDesc.match(/([\d.,]+\s*[kKmM]?)\s*comments?/i);
  return {
    likes: likesMatch ? parseCountToken(likesMatch[1]) : 0,
    reposts: 0,
    replies: repliesMatch ? parseCountToken(repliesMatch[1]) : 0,
    views: 0,
  };
}

function parseMetaCaption(metaDesc = "") {
  const m = String(metaDesc || "").match(/:\s*"([\s\S]*)"\.?\s*$/);
  return m ? m[1].trim() : "";
}

function parseMetaDate(metaDesc = "") {
  const m = String(metaDesc || "").match(/(?:on|-)\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*:/);
  if (!m) return "";
  const ms = Date.parse(`${m[1]} 12:00:00 UTC`);
  return Number.isNaN(ms) ? "" : new Date(ms).toISOString();
}

function enrichItem(raw = {}) {
  const metaCaption = parseMetaCaption(raw.metaDesc);
  const domBody = String(raw.body || "").trim();
  const body = metaCaption && (!domBody || domBody.length < 60 || metaCaption.length > domBody.length)
    ? metaCaption
    : domBody || metaCaption;
  const publish_date = raw.publish_date || parseMetaDate(raw.metaDesc);
  return { ...raw, body, publish_date };
}

function buildEgoScript({ handles, limit = 3, maxAgeHours = 48, spaceName, deadlineMs = 170000 } = {}) {
  const resolvedSpace = spaceName || `instagram-collect-${Date.now()}-${process.pid}`;
  return `
const HANDLES = ${JSON.stringify(handles)};
const LIMIT = ${Number(limit) || 3};
const CUTOFF_MS = Date.now() - ${Number(maxAgeHours) || 48} * 3600 * 1000;
const DEADLINE_MS = Date.now() + ${Number(deadlineMs) || 170000};
const SPACE_NAME = ${JSON.stringify(resolvedSpace)};

const items = [];
let task = null;

try {
  const existing = (await listTaskSpaces()).find((s) => s.name === SPACE_NAME || s.taskId === SPACE_NAME);
  task = !existing
    ? await taskSpace(SPACE_NAME)
    : existing.ownership === "user"
      ? await claimTaskSpace(existing.id)
      : existing.ownership === "agentDelegatedToUser"
        ? await takeOverTaskSpace(existing.id)
        : await taskSpace(existing.id);

  const managed = await task.pages();
  let page = managed[0];
  if (!page) {
    const tabs = await task.tabs();
    page = tabs[0] ? await task.adopt(tabs[0].page) : await task.newPage();
  }

  await page.goto("https://www.instagram.com/", { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const startUrl = await page.url();
  if (startUrl.includes("/accounts/login")) {
    console.log(JSON.stringify({ ok: false, error: "not_authenticated", items: [] }));
    await task.finish({ keep: [] });
    process.exit(0);
  }

  for (const handle of HANDLES) {
    if (Date.now() >= DEADLINE_MS) break;
    await page.goto(\`https://www.instagram.com/\${encodeURIComponent(handle)}/\`, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
    await page.waitForSelector('main header, a[href*="/p/"], a[href*="/reel/"]', { state: "visible", timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(600);
    if ((await page.url()).includes("/accounts/login")) break;

    const collectLinks = () => page.evaluate((max) => {
      const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      const codeToId = (href) => {
        const m = String(href || "").match(/\\/(?:p|reel)\\/([A-Za-z0-9_-]+)/);
        if (!m) return 0n;
        let n = 0n;
        for (const ch of m[1]) {
          const idx = ALPHABET.indexOf(ch);
          if (idx < 0) return 0n;
          n = n * 64n + BigInt(idx);
        }
        return n;
      };
      const seen = new Set();
      const all = [];
      for (const a of document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')) {
        const href = a.getAttribute("href") || "";
        const m = href.match(/(\\/(?:p|reel)\\/[^/?#]+\\/?)/);
        if (!m || seen.has(m[1])) continue;
        const badge = a.querySelector("svg[aria-label]")?.getAttribute("aria-label") || "";
        if (/고정|pinned/i.test(badge)) continue;
        seen.add(m[1]);
        const img = a.querySelector("img");
        all.push({
          href: m[1],
          mediaId: codeToId(m[1]),
          thumbnail: img?.src && img.src.startsWith("https://") ? img.src : "",
          previewAlt: img?.alt || "",
        });
      }
      all.sort((a, b) => (b.mediaId > a.mediaId ? 1 : b.mediaId < a.mediaId ? -1 : 0));
      return all.slice(0, max).map(({ mediaId, ...rest }) => rest);
    }, LIMIT);

    const links = await collectLinks();
    if (links.length === 0 && Date.now() < DEADLINE_MS) {
      await page.goto(\`https://www.instagram.com/\${encodeURIComponent(handle)}/reels/\`, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
      await page.waitForSelector('a[href*="/reel/"], a[href*="/p/"]', { state: "visible", timeout: 7000 }).catch(() => {});
      await page.waitForTimeout(500);
      if (!(await page.url()).includes("/accounts/login")) {
        const reelLinks = await collectLinks();
        const existing = new Set(links.map((l) => l.href));
        for (const rl of reelLinks) {
          if (links.length >= LIMIT) break;
          if (!existing.has(rl.href)) {
            existing.add(rl.href);
            links.push(rl);
          }
        }
      }
    }

    for (const link of links) {
      if (Date.now() >= DEADLINE_MS) break;
      const url = \`https://www.instagram.com\${link.href}\`;
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
      await page.waitForSelector("time[datetime]", { state: "visible", timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(400);

      const post = await page.evaluate(({ author, previewAlt }) => {
        const dt = document.querySelector("time[datetime]")?.getAttribute("datetime") || "";
        const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute("content") || "";
        const spans = [...document.querySelectorAll("main span, article span")]
          .map((s) => s.innerText?.trim())
          .filter((t) => t && t.length > 10 && !t.startsWith(author + "\\n"));
        const head = String(previewAlt || "").replace(/\\s+/g, " ").trim().slice(0, 20);
        const caption = (head && spans.find((t) => t.replace(/\\s+/g, " ").includes(head)))
          || spans.find((t) => !/^\\d+\\s*(시간|분|일|주|likes?|좋아요)/.test(t))
          || previewAlt
          || metaDesc;
        const likesEl = [...document.querySelectorAll("main a, main button, main span")].find((el) =>
          /좋아요\\s*[\\d,.]+|[\\d,.]+\\s*likes?/i.test(el.innerText || "")
        );
        return { dt, metaDesc, caption: caption.slice(0, 2000), likesText: likesEl?.innerText || "" };
      }, { author: handle, previewAlt: link.previewAlt });

      if (post.dt && Date.parse(post.dt) < CUTOFF_MS) break;
      const item = {
        url,
        author: handle,
        body: post.caption,
        publish_date: post.dt,
        thumbnail: link.thumbnail,
        metaDesc: post.metaDesc,
        likesText: post.likesText,
      };
      items.push(item);
      console.log(JSON.stringify({ __item: item }));
    }
  }

  console.log(JSON.stringify({ ok: true, count: items.length, items }));
  if (task) await task.finish({ keep: [] }).catch(() => {});
} catch (err) {
  console.log(JSON.stringify({ ok: false, error: err.message, items }));
  if (task) await task.finish({ keep: [] }).catch(() => {});
}
`;
}

function parseStreamedItems(raw = "") {
  const out = [];
  for (const rawLine of String(raw || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('{"__item":')) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && parsed.__item) out.push(parsed.__item);
    } catch {}
  }
  return out;
}

function collectInstagramEgo(handles, limit = 3, maxAgeHours = 48, timeoutMs = 210000) {
  if (!handles || !handles.length) return Promise.resolve([]);
  const deadlineMs = Math.max(30000, timeoutMs - 30000);
  const script = buildEgoScript({ handles, limit, maxAgeHours, deadlineMs });
  return new Promise((resolve, reject) => {
    const child = spawn(EGO_BIN, ["nodejs"], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let killTimer = null;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      fn(val);
    };
    const timer = setTimeout(() => {
      try { child.kill("SIGTERM"); } catch {}
      killTimer = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch {}
      }, 3000);
      killTimer.unref();
      const partial = parseStreamedItems(stdout);
      if (partial.length > 0) {
        return finish(resolve, partial.map(enrichItem));
      }
      finish(reject, new Error("ego-browser 타임아웃"));
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (e) => finish(reject, e));
    child.on("close", (code) => {
      const line = `${stdout}\n${stderr}`.trim().split(/\r?\n/).map((l) => l.trim()).reverse().find((l) => l.startsWith('{"ok":'));
      if (!line) {
        const partial = parseStreamedItems(stdout);
        if (partial.length > 0) return finish(resolve, partial.map(enrichItem));
        return finish(reject, new Error(stderr.trim() || stdout.trim() || `ego-browser 종료 코드 ${code}`));
      }
      try {
        const parsed = JSON.parse(line);
        if (!parsed.ok && parsed.error === "not_authenticated") {
          return finish(reject, new Error("Instagram 로그인 세션 없음 — ego-lite 로그인 필요"));
        }
        const items = (parsed.items && parsed.items.length) ? parsed.items : parseStreamedItems(stdout);
        if (!parsed.ok && !items.length) {
          return finish(reject, new Error(parsed.error || "ego-browser Instagram 수집 실패"));
        }
        finish(resolve, items.map(enrichItem));
      } catch (e) {
        finish(reject, e);
      }
    });
    child.stdin.end(script);
  });
}

module.exports = { resolveEgoBin, parseCountToken, parseMetaCounts, parseMetaCaption, parseMetaDate, enrichItem, hasInstagramCookie, parseStreamedItems, buildEgoScript, collectInstagramEgo };

if (require.main === module) {
  const args = process.argv.slice(2);
  const idxU = args.indexOf("--users");
  const idxL = args.indexOf("--limit");
  const users = idxU >= 0 && args[idxU + 1]
    ? args[idxU + 1].split(",").map((s) => s.trim().replace(/^@/, "")).filter(Boolean)
    : loadSeeds(path.join(__dirname, "..", "..", "data", "social", "seeds.json")).instagram;
  const limit = idxL >= 0 ? Number(args[idxL + 1]) || 3 : 3;
  collectInstagramEgo(users, limit)
    .then((items) => console.log(JSON.stringify({ ok: true, count: items.length, items }, null, 2)))
    .catch((e) => { console.error(e.message); process.exit(1); });
}
