#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { atomicWriteFileSync, atomicWriteJson } = require("../core/io");

const ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_MEDIA_DIR = path.join(ROOT, "site", "public", "media", "social");
const DEFAULT_LATEST = path.join(ROOT, "site", "public", "data", "social_latest.json");
const DEFAULT_ARCHIVE_DIR = path.join(ROOT, "data", "social");
const DEFAULT_PUBLIC_PREFIX = "./media/social/";
const MAX_WIDTH = 720;
const WEBP_QUALITY = 78;
const PRUNE_MAX_DAYS = 30;
const FETCH_TIMEOUT_MS = 10000;

function safeThumbId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "_");
}

function isRemoteHttpUrl(url) {
  return /^https?:\/\//i.test(String(url || "").trim());
}

function isLocalMirroredUrl(url) {
  return /^\.\/media\/social\/[a-zA-Z0-9_-]+\.webp$/.test(String(url || "").trim());
}

async function downloadAndConvertToWebp(url, outPath, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const sharp = opts.sharpImpl || require("sharp");
  const res = await fetchImpl(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(opts.timeoutMs || FETCH_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rawBuf = Buffer.from(await res.arrayBuffer());
  if (!rawBuf.length) throw new Error("empty image response");

  const webpBuf = await sharp(rawBuf)
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();

  atomicWriteFileSync(outPath, webpBuf);
  return webpBuf.length;
}

/**
 * 소셜 데이터 JSON 파일들의 외부 thumbnail URL을 로컬 WebP로 미러링하고
 * 성공한 항목의 thumbnail 경로를 `./media/social/<safeId>.webp`로 치환합니다.
 * 실패 시 기존 URL을 보존해 크래시나 데이터 손실을 방지합니다.
 */
async function mirrorSocialThumbnails(filePaths = [DEFAULT_LATEST], opts = {}) {
  const mediaDir = opts.mediaDir || DEFAULT_MEDIA_DIR;
  const publicPrefix = opts.publicPrefix || DEFAULT_PUBLIC_PREFIX;
  const convertFn = opts.convertFn || downloadAndConvertToWebp;
  fs.mkdirSync(mediaDir, { recursive: true });

  const idToLocal = new Map();
  const attempted = new Set();
  let mirrored = 0;
  let reused = 0;
  let failed = 0;
  let filesUpdated = 0;

  for (const filePath of filePaths) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const items = Array.isArray(data?.items) ? data.items : [];
    let changed = false;

    for (const item of items) {
      if (!item || !item.id) continue;
      const thumb = String(item.thumbnail || "").trim();
      if (!thumb) continue;

      const safeName = `${safeThumbId(item.id)}.webp`;
      const localPath = path.join(mediaDir, safeName);
      const localRef = `${publicPrefix}${safeName}`;

      if (isLocalMirroredUrl(thumb)) {
        idToLocal.set(item.id, thumb);
        continue;
      }

      if (idToLocal.has(item.id)) {
        if (item.thumbnail !== idToLocal.get(item.id)) {
          item.thumbnail = idToLocal.get(item.id);
          changed = true;
        }
        continue;
      }

      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 0) {
        item.thumbnail = localRef;
        idToLocal.set(item.id, localRef);
        reused++;
        changed = true;
        continue;
      }

      if (!isRemoteHttpUrl(thumb) || attempted.has(item.id)) continue;
      attempted.add(item.id);

      try {
        await convertFn(thumb, localPath, opts);
        item.thumbnail = localRef;
        idToLocal.set(item.id, localRef);
        mirrored++;
        changed = true;
      } catch (err) {
        failed++;
        console.warn(`[social:thumb] 미러링 실패 (${item.id}): ${err.message}`);
      }
    }

    if (changed) {
      atomicWriteJson(filePath, data);
      filesUpdated++;
    }
  }

  return { mirrored, reused, failed, filesUpdated };
}

/**
 * 최근 30일 이내 social JSON 및 social_latest.json에서 참조되지 않는 고아 WebP 파일을 정리합니다.
 */
function pruneOrphanThumbnails(opts = {}) {
  const mediaDir = opts.mediaDir || DEFAULT_MEDIA_DIR;
  const latestPath = opts.latestPath || DEFAULT_LATEST;
  const archiveDir = opts.archiveDir || DEFAULT_ARCHIVE_DIR;
  const maxDays = Number(opts.maxDays || PRUNE_MAX_DAYS);
  if (!fs.existsSync(mediaDir)) return { removed: 0 };

  const activeFiles = new Set();
  const collectRefs = (filePath) => {
    if (!fs.existsSync(filePath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
      for (const it of data?.items || []) {
        const t = String(it?.thumbnail || "").trim();
        if (t.includes("/media/social/") || t.startsWith("media/social/")) {
          activeFiles.add(path.basename(t));
        }
      }
    } catch {}
  };

  collectRefs(latestPath);
  if (fs.existsSync(archiveDir)) {
    const cutoff = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" })
      .format(new Date(Date.now() - maxDays * 864e5));
    for (const f of fs.readdirSync(archiveDir)) {
      if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) >= cutoff) {
        collectRefs(path.join(archiveDir, f));
      }
    }
  }

  let removed = 0;
  for (const name of fs.readdirSync(mediaDir)) {
    if (!name.endsWith(".webp")) continue;
    if (!activeFiles.has(name)) {
      fs.unlinkSync(path.join(mediaDir, name));
      removed++;
    }
  }
  return { removed };
}

module.exports = {
  safeThumbId,
  isRemoteHttpUrl,
  isLocalMirroredUrl,
  mirrorSocialThumbnails,
  pruneOrphanThumbnails,
};

if (require.main === module) {
  (async () => {
    const files = [DEFAULT_LATEST];
    if (fs.existsSync(DEFAULT_LATEST)) {
      try {
        const latest = JSON.parse(fs.readFileSync(DEFAULT_LATEST, "utf8"));
        if (/^\d{4}-\d{2}-\d{2}$/.test(latest?.date || "")) {
          const dayFile = path.join(DEFAULT_ARCHIVE_DIR, `${latest.date}.json`);
          if (fs.existsSync(dayFile)) files.push(dayFile);
        }
      } catch {}
    }
    const res = await mirrorSocialThumbnails(files);
    const pruned = pruneOrphanThumbnails();
    console.log(
      `[social:thumb] mirrored=${res.mirrored} reused=${res.reused} failed=${res.failed} filesUpdated=${res.filesUpdated} pruned=${pruned.removed}`,
    );
  })().catch((err) => {
    console.error("[social:thumb] 오류:", err.message);
    process.exit(1);
  });
}
