#!/usr/bin/env node
/**
 * scripts/core/scrapling_fetch.js
 * Node.js 환경에서 Scrapling 기반 스텔스 웹 크롤링 및 소셜 미디어(Threads, X, Instagram) 수집을 실행하는 통합 브릿지.
 */

const fs = require("fs");
const os = require("os");
const { execFile, execFileSync } = require("child_process");
const { promisify } = require("util");
const path = require("path");
const { atomicWriteJson } = require("./io");

const execFileAsync = promisify(execFile);

const ROOT = path.join(__dirname, "..", "..");
const CRAWLER_SCRIPT = path.join(__dirname, "scrapling_crawler.py");
const CACHE_DIR = path.join(ROOT, ".tmp");
const SOCIAL_CACHE_TTL_MS = Number(process.env.SCRAPLING_SOCIAL_CACHE_TTL_MS || 30 * 60 * 1000);
const PYTHON_CMD = process.platform === "win32" ? "python" : "python3";

/**
 * Windows/macOS/Linux 크로스플랫폼 uv 바이너리 해석.
 */
function resolveUvBin(env = process.env, platform = process.platform) {
  if (env.UV_BIN && String(env.UV_BIN).trim()) return String(env.UV_BIN).trim();
  const home = os.homedir();
  const candidates = platform === "win32"
    ? [
        path.join(home, ".local", "bin", "uv.exe"),
        path.join(home, ".cargo", "bin", "uv.exe"),
      ]
    : [
        path.join(home, ".local", "bin", "uv"),
        "/Users/nhn/.local/bin/uv",
        "/opt/homebrew/bin/uv",
        "/usr/local/bin/uv",
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "uv";
}

const UV_BIN = resolveUvBin();

/**
 * Windows cp949 콘솔에서 Python UTF-8 JSON(한글·이모지) 출력 시
 * UnicodeEncodeError가 발생하지 않도록 UTF-8 강제 환경을 반환합니다.
 */
function pythonUtf8Env(extra = {}) {
  return {
    ...process.env,
    PYTHONUTF8: "1",
    PYTHONIOENCODING: "utf-8",
    ...extra,
  };
}

function parseLastJsonLine(stdout = "") {
  const lines = String(stdout || "").trim().split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("{") && line.endsWith("}")) {
      try {
        return JSON.parse(line);
      } catch {}
    }
  }
  return null;
}

/**
 * Scrapling 환경(uv run --with scrapling[ai])에서 임의의 Python 스크립트를 실행하고
 * 마지막 JSON 라인을 파싱해 반환합니다. (collect_social.js / discover_seeds.js 공용)
 */
async function runPythonScriptJson(scriptPath, scriptArgs = [], options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  const maxBuffer = options.maxBuffer || 15 * 1024 * 1024;
  const { stdout } = await execFileAsync(
    UV_BIN,
    ["run", "--with", "scrapling[ai]", PYTHON_CMD, scriptPath, ...scriptArgs],
    {
      cwd: ROOT,
      env: pythonUtf8Env(options.env),
      encoding: "utf-8",
      timeout: timeoutMs,
      maxBuffer,
    },
  );
  return parseLastJsonLine(stdout) || {};
}

/**
 * 일반 웹페이지 본문 수집 (1단계 TLS Fetcher -> forceStealth 시 3단계 StealthyFetcher 폴백)
 * @param {string} url - 수집 대상 URL
 * @param {object} options - { timeoutMs, forceStealth, raw, cssSelector, silent }
 * @returns {object|null} - { ok, status, title, body }
 */
function fetchWithScrapling(url, options = {}) {
  const timeoutMs = options.timeoutMs || 15000;
  const args = [
    "run",
    "--with", "scrapling[ai]",
    PYTHON_CMD,
    CRAWLER_SCRIPT,
    "--mode", "fetch",
    "--url", url,
    "--timeout", String(timeoutMs),
  ];

  if (options.forceStealth) args.push("--force-stealth");
  if (options.raw) args.push("--raw");
  if (options.cssSelector) args.push("--css-selector", options.cssSelector);

  try {
    const stdout = execFileSync(UV_BIN, args, {
      cwd: ROOT,
      env: pythonUtf8Env(),
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const res = parseLastJsonLine(stdout);
    if (res && res.ok && res.body) return res;
    if (res && !res.ok && res.error && !options.silent) {
      console.warn(`[scrapling-bridge] fetch 미수집 (${url}): ${res.error}`);
    }
  } catch (error) {
    if (!options.silent) {
      console.warn(`[scrapling-bridge] fetch 실패 (${url}):`, error.message);
    }
  }

  return null;
}

/**
 * RSS/XML/JSON 등 원본 응답 문자열을 Scrapling(curl-cffi TLS 위장)으로 우선 조회합니다.
 */
function fetchRawWithScrapling(url, options = {}) {
  const res = fetchWithScrapling(url, { ...options, raw: true });
  return res && res.ok && res.body ? res.body : null;
}

function buildSocialArgs(platform, options = {}) {
  const args = [
    "run",
    "--with", "scrapling[ai]",
    PYTHON_CMD,
    CRAWLER_SCRIPT,
    "--mode", platform,
    "--limit", String(options.limit || 3),
  ];

  if (options.users && options.users.length) {
    args.push("--users", options.users.join(","));
  }
  if (options.tags && options.tags.length) {
    args.push("--tags", options.tags.join(","));
  }
  if (options.maxAgeHours && Number(options.maxAgeHours) > 0) {
    args.push("--max-age-hours", String(Math.ceil(Number(options.maxAgeHours))));
  }
  return args;
}

function parseSocialStdout(stdout = "", platform = "") {
  const res = parseLastJsonLine(stdout);
  if (!res) return [];
  if (res.login_wall) {
    console.warn(`[scrapling-bridge] ${platform || res.platform || "social"} login_wall 감지 (items=${(res.items || []).length})`);
  }
  if (!res.ok) {
    console.warn(`[scrapling-bridge] ${platform || res.platform || "social"} 오류 응답: ${res.error || "unknown"}`);
    return [];
  }
  return Array.isArray(res.items) ? res.items : [];
}

function socialCachePath(platform, cacheDir = CACHE_DIR) {
  return path.join(cacheDir, `scrapling_social_cache_${platform}.json`);
}

function readFreshSocialCache(platform, users = [], opts = {}) {
  if (process.env.SCRAPLING_NO_CACHE === "1" || SOCIAL_CACHE_TTL_MS <= 0) return null;
  const cacheDir = opts.cacheDir || CACHE_DIR;
  const requestedMaxAge = Number(opts.maxAgeHours || 0);
  const file = socialCachePath(platform, cacheDir);
  if (!fs.existsSync(file)) return null;
  try {
    const cached = JSON.parse(fs.readFileSync(file, "utf-8"));
    const ageMs = Date.now() - Date.parse(cached.fetchedAt || "");
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > SOCIAL_CACHE_TTL_MS) return null;
    if (!Array.isArray(cached.items) || !cached.items.length) return null;

    // 좁은 시간창(예: 24h)으로 수집한 캐시가 더 넓은 시간창(예: 48h) 요청을 덮어쓰지 못하도록 격리
    const cachedMaxAge = Number(cached.maxAgeHours || 0);
    if (requestedMaxAge > 0 && cachedMaxAge > 0 && requestedMaxAge > cachedMaxAge) {
      return null;
    }

    if (users && users.length) {
      const want = new Set(users.map((u) => String(u).replace(/^@/, "").toLowerCase()));
      const filtered = cached.items.filter((it) => want.has(String(it.author || it.metrics?.account || "").replace(/^@/, "").toLowerCase()));
      return filtered.length ? filtered : null;
    }
    return cached.items;
  } catch {
    return null;
  }
}

function writeSocialCache(platform, items, opts = {}) {
  if (!Array.isArray(items) || !items.length) return;
  const cacheDir = opts.cacheDir || CACHE_DIR;
  const file = socialCachePath(platform, cacheDir);
  const incomingMaxAge = Number(opts.maxAgeHours || 0);

  let mergedItems = items;
  let effectiveMaxAge = incomingMaxAge;
  try {
    if (fs.existsSync(file)) {
      const prev = JSON.parse(fs.readFileSync(file, "utf-8"));
      const ageMs = Date.now() - Date.parse(prev.fetchedAt || "");
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= SOCIAL_CACHE_TTL_MS && Array.isArray(prev.items)) {
        // URL 기준 병합으로 부분 계정 재수집 시 타 계정 캐시 유실 방지
        const byKey = new Map();
        for (const it of prev.items) {
          const k = it.url || `${it.author}:${(it.body || "").slice(0, 60)}`;
          byKey.set(k, it);
        }
        for (const it of items) {
          const k = it.url || `${it.author}:${(it.body || "").slice(0, 60)}`;
          byKey.set(k, it);
        }
        mergedItems = [...byKey.values()];
        const prevAge = Number(prev.maxAgeHours || 0);
        if (prevAge > 0 && incomingMaxAge > 0) {
          effectiveMaxAge = Math.min(prevAge, incomingMaxAge);
        } else {
          effectiveMaxAge = incomingMaxAge || prevAge;
        }
      }
    }
  } catch {}

  try {
    atomicWriteJson(file, {
      fetchedAt: new Date().toISOString(),
      platform,
      maxAgeHours: effectiveMaxAge,
      items: mergedItems,
    });
  } catch {}
}

/**
 * 소셜 미디어(Threads, X, Instagram) AI 기술 신호 수집 (동기 — 하위 호환)
 */
function scrapeSocial(platform, options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  const args = buildSocialArgs(platform, options);

  try {
    const stdout = execFileSync(UV_BIN, args, {
      cwd: ROOT,
      env: pythonUtf8Env(),
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 15 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const items = parseSocialStdout(stdout, platform);
    if (items.length) {
      writeSocialCache(platform, items, { maxAgeHours: options.maxAgeHours });
      return items;
    }
  } catch (error) {
    console.warn(`[scrapling-bridge] ${platform} 수집 실패:`, error.message);
  }

  return readFreshSocialCache(platform, options.users, { maxAgeHours: options.maxAgeHours }) || [];
}

/**
 * 소셜 미디어(Threads, X, Instagram) AI 기술 신호 비동기 수집 (이벤트 루프 비블로킹)
 */
async function scrapeSocialAsync(platform, options = {}) {
  const cached = !options.forceLive
    ? readFreshSocialCache(platform, options.users, { maxAgeHours: options.maxAgeHours })
    : null;
  if (cached && cached.length >= (options.minCacheReuse || 3)) {
    console.log(`[scrapling-bridge] ${platform} 최근 30분 내 Scrapling 수집 캐시 재사용 (${cached.length}건, 중복 IP 호출 방지)`);
    return cached;
  }

  const timeoutMs = options.timeoutMs || 180000;
  const args = buildSocialArgs(platform, options);

  try {
    const { stdout } = await execFileAsync(UV_BIN, args, {
      cwd: ROOT,
      env: pythonUtf8Env(),
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 15 * 1024 * 1024,
    });
    const items = parseSocialStdout(stdout, platform);
    if (items.length) {
      writeSocialCache(platform, items, { maxAgeHours: options.maxAgeHours });
      return items;
    }
  } catch (error) {
    console.warn(`[scrapling-bridge] ${platform} 수집 실패:`, error.message);
  }

  return cached || [];
}

async function fetchWithScraplingAsync(url, options = {}) {
  const timeoutMs = options.timeoutMs || 15000;
  const args = [
    "run",
    "--with", "scrapling[ai]",
    PYTHON_CMD,
    CRAWLER_SCRIPT,
    "--mode", "fetch",
    "--url", url,
    "--timeout", String(timeoutMs),
  ];
  if (options.forceStealth) args.push("--force-stealth");
  if (options.raw) args.push("--raw");
  if (options.cssSelector) args.push("--css-selector", options.cssSelector);

  try {
    const { stdout } = await execFileAsync(UV_BIN, args, {
      cwd: ROOT,
      env: pythonUtf8Env(),
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const res = parseLastJsonLine(stdout);
    if (res && res.ok && res.body) return res;
  } catch (error) {
    if (!options.silent) {
      console.warn(`[scrapling-bridge] fetch 실패 (${url}):`, error.message);
    }
  }
  return null;
}

async function fetchRawWithScraplingAsync(url, options = {}) {
  const res = await fetchWithScraplingAsync(url, { ...options, raw: true });
  return res && res.ok && res.body ? res.body : null;
}

module.exports = {
  UV_BIN,
  PYTHON_CMD,
  resolveUvBin,
  pythonUtf8Env,
  parseLastJsonLine,
  runPythonScriptJson,
  readFreshSocialCache,
  writeSocialCache,
  fetchWithScrapling,
  fetchRawWithScrapling,
  fetchWithScraplingAsync,
  fetchRawWithScraplingAsync,
  scrapeSocial,
  scrapeSocialAsync,
};

if (require.main === module) {
  const [mode, target] = process.argv.slice(2);
  if (mode === "fetch" && target) {
    console.log("Fetching URL:", target);
    const res = fetchWithScrapling(target);
    console.log(res ? `Status ${res.status}, Title: ${res.title}, Body len: ${res.body.length}` : "Failed");
  } else if (["threads", "x", "instagram"].includes(mode)) {
    console.log(`Scraping platform: ${mode}...`);
    const items = scrapeSocial(mode, { limit: 2 });
    console.log(`Found ${items.length} items:`, JSON.stringify(items, null, 2));
  } else {
    console.log("Usage: node scrapling_fetch.js fetch <url> | threads | x | instagram");
  }
}
