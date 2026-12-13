#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { load, record } = require('./build-stars-ledger');
const { atomicWriteJson } = require('../core/io');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHUNK_DELAY_MS = Number(process.env.STARS_CHUNK_DELAY_MS || 150);

const ROOT = path.resolve(__dirname, "..", "..");
const LEDGER_PATH = path.join(ROOT, 'data', 'stars', 'stars_ledger.json');
const META_PATH = path.join(ROOT, 'data', 'stars', 'stars_meta.json');
const LATEST_PATH = path.join(ROOT, 'site', 'public', 'data', 'latest.json');
const CANDIDATES_PATH = path.join(ROOT, '.tmp', 'candidates.json');

function mergeSamples(ledger, oldId, newId) {
  const oldSamples = ledger[oldId] || [];
  const newSamples = ledger[newId] || [];
  
  const merged = {};
  for (const s of newSamples) merged[s.date] = s.stars;
  for (const s of oldSamples) {
    if (merged[s.date] !== undefined) merged[s.date] = Math.max(merged[s.date], s.stars);
    else merged[s.date] = s.stars;
  }
  
  const res = Object.keys(merged).sort().map(date => ({ date, stars: merged[date] }));
  ledger[newId] = res;
  delete ledger[oldId];
}

function mergeMetaOnRename(meta, oldId, canonicalId) {
  if (!meta || !meta.repos || !oldId || !canonicalId || oldId === canonicalId) return;
  const oldEntry = meta.repos[oldId] || {};
  const target = meta.repos[canonicalId] || {};
  const aliases = new Set([...(target.aliases || []), ...(oldEntry.aliases || []), oldId]);
  aliases.delete(canonicalId);
  meta.repos[canonicalId] = {
    ...oldEntry,
    ...target,
    aliases: [...aliases],
  };
  delete meta.repos[oldId];
}

function checkSuspect(samples, newStars) {
  if (!samples || samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a.date.localeCompare(b.date));
  const prevStars = sorted[sorted.length - 1].stars;
  if (prevStars > 0 && newStars <= prevStars * 0.7) {
    return `stars_dropped:${prevStars}→${newStars}`;
  }
  return null;
}

function checkDormant(samples) {
  if (!samples || samples.length < 2) return null;
  const sorted = [...samples].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const latestDate = new Date(latest.date);
  
  let has84Days = false;
  for (const s of sorted) {
    if (s.date === latest.date) continue;
    const pastDate = new Date(s.date);
    const diffDays = (latestDate - pastDate) / 86400000;
    if (diffDays >= 84) {
      has84Days = true;
      if (latest.stars <= s.stars) return true;
    }
  }
  return has84Days ? false : null;
}

function selfCheck() {
  console.log("Running selfcheck...");
  const testLedger = {
    "old/repo": [{ date: "2026-01-01", stars: 10 }, { date: "2026-01-02", stars: 12 }],
    "new/repo": [{ date: "2026-01-02", stars: 15 }, { date: "2026-01-03", stars: 20 }]
  };
  mergeSamples(testLedger, "old/repo", "new/repo");
  if (testLedger["old/repo"]) {
    console.error("Selfcheck failed: old/repo not deleted");
    process.exit(1);
  }
  if (testLedger["new/repo"].find(s => s.date === "2026-01-02").stars !== 15) {
    console.error("Selfcheck failed: merge Math.max failed");
    process.exit(1);
  }
  if (testLedger["new/repo"].length !== 3) {
    console.error("Selfcheck failed: merge length failed");
    process.exit(1);
  }

  const susp = checkSuspect([{ date: "2026-01-01", stars: 100 }], 70);
  if (susp !== "stars_dropped:100→70") {
    console.error("Selfcheck failed: suspect failed");
    process.exit(1);
  }
  const susp2 = checkSuspect([{ date: "2026-01-01", stars: 100 }], 71);
  if (susp2 !== null) {
    console.error("Selfcheck failed: suspect should be null for > 70%");
    process.exit(1);
  }

  const dormant1 = checkDormant([{ date: "2025-01-01", stars: 100 }, { date: "2026-01-01", stars: 100 }]); 
  if (dormant1 !== true) {
    console.error("Selfcheck failed: dormant check failed (should be true)");
    process.exit(1);
  }
  
  const dormant2 = checkDormant([{ date: "2025-01-01", stars: 100 }, { date: "2026-01-01", stars: 101 }]); 
  if (dormant2 !== false) {
    console.error("Selfcheck failed: dormant check failed (should be false)");
    process.exit(1);
  }
  
  const dormant3 = checkDormant([{ date: "2026-01-01", stars: 100 }]);
  if (dormant3 !== null) {
    console.error("Selfcheck failed: dormant check failed (should be null)");
    process.exit(1);
  }

  const testMeta = {
    repos: {
      "old/repo": { aliases: ["ancient/repo"], language: "TypeScript" },
      "new/repo": { topics: ["ai"] },
    }
  };
  mergeMetaOnRename(testMeta, "old/repo", "new/repo");
  if (testMeta.repos["old/repo"]) {
    console.error("Selfcheck failed: old/repo meta not deleted after rename");
    process.exit(1);
  }
  if (!testMeta.repos["new/repo"].aliases.includes("old/repo") || !testMeta.repos["new/repo"].aliases.includes("ancient/repo")) {
    console.error("Selfcheck failed: rename alias migration failed");
    process.exit(1);
  }

  console.log("Selfcheck passed.");
  process.exit(0);
}

const { resolveGitHubToken } = require('../core/github-token');

function getToken() {
  const token = resolveGitHubToken();
  if (token) return token;
  console.error("Error: No GitHub token found. Provide GH_TOKEN, GITHUB_TOKEN, `gh auth`, or git credentials.");
  process.exit(1);
}

async function fetchRepo(id, token, opts = {}) {
  const maxAttempts = opts.maxAttempts || 3;
  const fetchImpl = opts.fetchImpl || fetch;
  const sleepImpl = opts.sleepImpl || sleep;
  const retryable = new Set([403, 429, 500, 502, 503, 504]);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetchImpl(`https://api.github.com/repos/${id}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/vnd.github.v3+json',
          'User-Agent': 'ai-weekly-stars-collector'
        },
        signal: AbortSignal.timeout(10000)
      });
      if (res.status === 404) return { status: 404 };
      if (!res.ok) {
        const remaining = res.headers?.get?.('x-ratelimit-remaining');
        const retryAfter = Number(res.headers?.get?.('retry-after') || 0);
        const isRateLimit = res.status === 429 || (res.status === 403 && (remaining === '0' || retryAfter > 0));
        if ((isRateLimit || retryable.has(res.status)) && attempt < maxAttempts - 1) {
          let waitMs = Math.min(15000, 1000 * (2 ** attempt));
          if (retryAfter > 0) waitMs = Math.min(15000, retryAfter * 1000);
          else if (remaining === '0') {
            const resetEpoch = Number(res.headers?.get?.('x-ratelimit-reset') || 0);
            if (resetEpoch > 0) {
              const delta = resetEpoch * 1000 - Date.now() + 500;
              if (delta > 0) waitMs = Math.min(15000, delta);
            }
          }
          await sleepImpl(waitMs);
          continue;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      return {
        status: 200,
        full_name: data.full_name,
        stargazers_count: data.stargazers_count,
        pushed_at: data.pushed_at,
        archived: data.archived,
        description: data.description,
        language: data.language || "",
        topics: Array.isArray(data.topics) ? data.topics : [],
        owner_avatar: data.owner && data.owner.avatar_url
      };
    } catch (e) {
      const isTimeoutOrNet = e?.name === 'TimeoutError' || e?.name === 'AbortError' || e instanceof TypeError;
      if (isTimeoutOrNet && attempt < maxAttempts - 1) {
        await sleepImpl(Math.min(10000, 1000 * (2 ** attempt)));
        continue;
      }
      throw e;
    }
  }
  throw new Error(`Exhausted retries for ${id}`);
}

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes('--dry-run');
  const isSelfCheck = args.includes('--selfcheck');
  const isSyncNew = args.includes('--sync-new');
  
  if (isSelfCheck) {
    selfCheck();
  }
  
  const ledger = load();
  const populationSet = new Set(Object.keys(ledger));
  const localEnrichment = new Map();
  
  if (fs.existsSync(LATEST_PATH)) {
    try {
      const latest = JSON.parse(fs.readFileSync(LATEST_PATH, 'utf8'));
      for (const it of [...(latest.rising || []), ...(latest.classic || [])]) {
        if (it && it.id) {
          populationSet.add(it.id);
          localEnrichment.set(it.id, {
            topics: Array.isArray(it.tags) ? it.tags : [],
            description: it.summary_ko || ""
          });
        }
      }
    } catch (e) {
      console.warn("Failed to parse latest.json");
    }
  }

  if (fs.existsSync(CANDIDATES_PATH)) {
    try {
      const candidates = JSON.parse(fs.readFileSync(CANDIDATES_PATH, 'utf8'));
      const list = Array.isArray(candidates) ? candidates : (candidates.items || candidates.candidates || []);
      for (const it of list) {
        const repoId = it && (it.id || it.full_name);
        if (repoId && /^[^/\s]+\/[^/\s]+$/.test(repoId)) {
          populationSet.add(repoId);
          const prev = localEnrichment.get(repoId) || {};
          localEnrichment.set(repoId, {
            language: it.language || prev.language || "",
            topics: (Array.isArray(it.topics) && it.topics.length) ? it.topics : (prev.topics || []),
            description: it.description || prev.description || ""
          });
        }
      }
    } catch (e) {
      console.warn("Failed to parse .tmp/candidates.json");
    }
  }
  
  let meta = { generated_at: new Date().toISOString(), repos: {} };
  if (fs.existsSync(META_PATH)) {
    try {
      const oldMeta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
      if (oldMeta.repos) meta.repos = oldMeta.repos;
    } catch(e) {}
  }

  for (const [repoId, info] of localEnrichment.entries()) {
    if (meta.repos[repoId]) {
      if (info.language && !meta.repos[repoId].language) meta.repos[repoId].language = info.language;
      if (info.topics && info.topics.length && (!meta.repos[repoId].topics || !meta.repos[repoId].topics.length)) {
        meta.repos[repoId].topics = info.topics;
      }
    }
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  meta.generated_at = new Date().toISOString();
  meta.updated_date = today;
  meta.version = `v${today.replace(/-/g, '.')}`;

  const allPopulation = Array.from(populationSet);
  const population = isSyncNew
    ? allPopulation.filter((id) => {
        const hasLedgerToday = Array.isArray(ledger[id]) && ledger[id].some((s) => s.date === today);
        const repoMeta = meta.repos[id];
        if (repoMeta && repoMeta.gone) return false;
        return !hasLedgerToday || !repoMeta || repoMeta.checked_at !== today;
      })
    : allPopulation;
  
  if (isDryRun) {
    console.log(`[DRY-RUN] Target population: ${population.length} repositories (total tracked: ${allPopulation.length})`);
    console.log(`[DRY-RUN] Expected GitHub API calls: ${population.length}`);
    process.exit(0);
  }

  if (isSyncNew && population.length === 0) {
    console.log(`[STARS] --sync-new 대상 0건 (이미 오늘(${today}) 동기화 완료 · 총 ${allPopulation.length}개 추적 중)`);
    const PUBLIC_DATA_DIR = path.join(ROOT, 'site', 'public', 'data');
    const summaryPath = path.join(PUBLIC_DATA_DIR, 'stars_summary.json');
    if (fs.existsSync(PUBLIC_DATA_DIR) && !fs.existsSync(summaryPath)) {
      writeStarsSummary(meta, ledger, summaryPath);
    }
    return;
  }
  
  const token = getToken();
  
  let successCount = 0;
  let notFoundCount = 0;
  let renameCount = 0;
  let suspectCount = 0;
  
  const chunks = [];
  for (let i = 0; i < population.length; i += 8) {
    chunks.push(population.slice(i, i + 8));
  }
  
  let attempts = 0;
  let chunkIdx = 0;
  
  for (const chunk of chunks) {
    chunkIdx++;
    if (chunkIdx % 10 === 0 || chunkIdx === chunks.length) {
      console.log(`[STARS] Progress: chunk ${chunkIdx}/${chunks.length} (${attempts}/${population.length} repos)`);
    }
    await Promise.all(chunk.map(async id => {
      attempts++;
      try {
        const repoData = await fetchRepo(id, token);
        if (repoData.status === 404) {
          notFoundCount++;
          successCount++; // 404 is a successful determination
          meta.repos[id] = meta.repos[id] || {};
          meta.repos[id].gone = true;
          meta.repos[id].checked_at = today;
          return;
        }
        
        let canonicalId = repoData.full_name;
        if (canonicalId !== id) {
          renameCount++;
          mergeSamples(ledger, id, canonicalId);
          mergeMetaOnRename(meta, id, canonicalId);
        }
        
        const newStars = repoData.stargazers_count;
        const suspectMsg = checkSuspect(ledger[canonicalId], newStars);
        if (suspectMsg) {
          suspectCount++;
          console.warn(`[WARN] Suspect drop for ${canonicalId}: ${suspectMsg}`);
        }
        
        record(ledger, canonicalId, today, newStars);
        const isDormant = checkDormant(ledger[canonicalId]);
        
        meta.repos[canonicalId] = meta.repos[canonicalId] || {};
        meta.repos[canonicalId].pushed_at = repoData.pushed_at;
        meta.repos[canonicalId].archived = repoData.archived;
        meta.repos[canonicalId].checked_at = today;
        meta.repos[canonicalId].gone = false;
        meta.repos[canonicalId].suspect = suspectMsg || meta.repos[canonicalId].suspect;
        meta.repos[canonicalId].dormant = isDormant;
        meta.repos[canonicalId].description = repoData.description || "";
        meta.repos[canonicalId].language = repoData.language || meta.repos[canonicalId].language || "";
        meta.repos[canonicalId].topics = (repoData.topics && repoData.topics.length) ? repoData.topics : (meta.repos[canonicalId].topics || []);
        meta.repos[canonicalId].owner_avatar = repoData.owner_avatar || "";
        
        successCount++;
      } catch (e) {
        console.error(`Failed ${id}: ${e.message}`);
      }
    }));
    if (CHUNK_DELAY_MS > 0 && chunkIdx < chunks.length) {
      await sleep(CHUNK_DELAY_MS);
    }
  }
  
  const successRate = attempts === 0 ? 1 : successCount / attempts;
  console.log(`\n--- Summary ---`);
  console.log(`Targets: ${attempts}`);
  console.log(`Success: ${successCount} (${Math.round(successRate * 100)}%)`);
  console.log(`404 Gone: ${notFoundCount}`);
  console.log(`Renames: ${renameCount}`);
  console.log(`Suspects: ${suspectCount}`);
  
  if (successRate < 0.5) {
    console.error("Success rate below 50%. Aborting save to preserve data.");
    process.exit(1);
  }
  
  // Atomic writes to data/
  atomicWriteJson(META_PATH, meta, 2);
  atomicWriteJson(LEDGER_PATH, ledger, 2);
  
  // Atomic mirror to site/public/data/ for frontend
  const PUBLIC_DATA_DIR = path.join(ROOT, 'site', 'public', 'data');
  if (fs.existsSync(PUBLIC_DATA_DIR)) {
    atomicWriteJson(path.join(PUBLIC_DATA_DIR, 'stars_meta.json'), meta, 2);
    atomicWriteJson(path.join(PUBLIC_DATA_DIR, 'stars_ledger.json'), ledger, 2);
    writeStarsSummary(meta, ledger, path.join(PUBLIC_DATA_DIR, 'stars_summary.json'));
  }
  
  console.log("Data saved successfully.");
}

function writeStarsSummary(meta, ledger, outPath, maxPoints = 14) {
  const recentLedger = {};
  for (const [id, hist] of Object.entries(ledger || {})) {
    if (Array.isArray(hist) && hist.length) {
      recentLedger[id] = hist.slice(-maxPoints);
    }
  }
  const summary = {
    generated_at: meta?.generated_at || new Date().toISOString(),
    updated_date: meta?.updated_date || null,
    version: meta?.version || null,
    meta,
    ledger: recentLedger,
  };
  atomicWriteJson(outPath, summary, 0);
}

if (require.main === module) {
  main().catch(e => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { mergeSamples, mergeMetaOnRename, checkSuspect, checkDormant, fetchRepo, writeStarsSummary };
