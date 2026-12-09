#!/usr/bin/env node
/**
 * scripts/core/scrapling_fetch.js
 * Node.js 환경에서 Scrapling 기반 스텔스 웹 크롤링 및 소셜 미디어(Threads, X, Instagram) 수집을 실행하는 통합 브릿지.
 */

const fs = require("fs");
const { execFile, execFileSync } = require("child_process");
const { promisify } = require("util");
const path = require("path");

const execFileAsync = promisify(execFile);

const ROOT = path.join(__dirname, "..", "..");
const CRAWLER_SCRIPT = path.join(__dirname, "scrapling_crawler.py");
const UV_BIN = process.env.UV_BIN || (fs.existsSync("/Users/nhn/.local/bin/uv") ? "/Users/nhn/.local/bin/uv" : "uv");
const PYTHON_CMD = process.platform === "win32" ? "python" : "python3";

/**
 * 일반 웹페이지 본문 수집 (1단계 TLS Fetcher -> 실패 시 3단계 StealthyFetcher 폴백)
 * @param {string} url - 수집 대상 URL
 * @param {object} options - { timeoutMs, forceStealth, cssSelector }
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
    "--timeout", String(timeoutMs)
  ];

  if (options.forceStealth) {
    args.push("--force-stealth");
  }
  if (options.raw) {
    args.push("--raw");
  }
  if (options.cssSelector) {
    args.push("--css-selector", options.cssSelector);
  }

  try {
    const stdout = execFileSync(UV_BIN, args, {
      cwd: ROOT,
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"]
    });

    const lines = stdout.trim().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith("{") && line.endsWith("}")) {
        try {
          const res = JSON.parse(line);
          if (res.ok && res.body) return res;
        } catch {}
      }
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
    "--limit", String(options.limit || 3)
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

function parseSocialStdout(stdout = "") {
  const lines = String(stdout).trim().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("{") && line.endsWith("}")) {
      try {
        const res = JSON.parse(line);
        if (res.ok && Array.isArray(res.items)) {
          return res.items;
        }
      } catch {}
    }
  }
  return [];
}

/**
 * 소셜 미디어(Threads, X, Instagram) AI 기술 신호 수집 (동기 — 하위 호환)
 * @param {'threads'|'x'|'instagram'} platform - 플랫폼 지정
 * @param {object} options - { users, tags, limit }
 * @returns {Array} - 표준 Candidate 객체 배열
 */
function scrapeSocial(platform, options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  const args = buildSocialArgs(platform, options);

  try {
    const stdout = execFileSync(UV_BIN, args, {
      cwd: ROOT,
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 15 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"]
    });
    return parseSocialStdout(stdout);
  } catch (error) {
    console.warn(`[scrapling-bridge] ${platform} 수집 실패:`, error.message);
  }

  return [];
}

/**
 * 소셜 미디어(Threads, X, Instagram) AI 기술 신호 비동기 수집 (이벤트 루프 비블로킹)
 */
async function scrapeSocialAsync(platform, options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  const args = buildSocialArgs(platform, options);

  try {
    const { stdout } = await execFileAsync(UV_BIN, args, {
      cwd: ROOT,
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 15 * 1024 * 1024,
    });
    return parseSocialStdout(stdout);
  } catch (error) {
    console.warn(`[scrapling-bridge] ${platform} 수집 실패:`, error.message);
  }

  return [];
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
    "--timeout", String(timeoutMs)
  ];
  if (options.forceStealth) args.push("--force-stealth");
  if (options.raw) args.push("--raw");
  if (options.cssSelector) args.push("--css-selector", options.cssSelector);

  try {
    const { stdout } = await execFileAsync(UV_BIN, args, {
      cwd: ROOT,
      encoding: "utf-8",
      timeout: timeoutMs + 10000,
      maxBuffer: 10 * 1024 * 1024,
    });
    const lines = stdout.trim().split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith("{") && line.endsWith("}")) {
        try {
          const res = JSON.parse(line);
          if (res.ok && res.body) return res;
        } catch {}
      }
    }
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
  fetchWithScrapling,
  fetchRawWithScrapling,
  fetchWithScraplingAsync,
  fetchRawWithScraplingAsync,
  scrapeSocial,
  scrapeSocialAsync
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
