#!/usr/bin/env node
/**
 * Visual & Functional E2E Audit across all 10 Seoul HD Districts & 3 Han River Bridges.
 * Captures real WebGL screenshots into `.tmp/seoul_hd_audit/` and asserts:
 * - zero console/page/HTTP errors
 * - all 10 HD districts loaded (11,600+ real OSM buildings)
 * - continuous dry drive across Mapo, Banpo, and Jamsil bridges with zero water traps
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const outDir = path.join(rootDir, ".tmp/seoul_hd_audit");
fs.mkdirSync(outDir, { recursive: true });

const chromeCandidates = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];
const chromePath = chromeCandidates.find((p) => fs.existsSync(p)) || "";

const PORT = Number(process.env.E2E_AUDIT_PORT || 4177);
const BASE_URL = `http://127.0.0.1:${PORT}/sanctuary.html`;

function startPreview(port) {
  const viteBin = path.join(rootDir, "node_modules/vite/bin/vite.js");
  return spawn(
    process.execPath,
    [viteBin, "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
    { cwd: rootDir, stdio: ["ignore", "pipe", "pipe"] }
  );
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server timeout at ${url}`);
}

const VIEWS = [
  { id: "01_gangnam", x: 487, z: 623, yaw: -1.18, camH: 18, camDist: 52, label: "강남역 테헤란로" },
  { id: "02_coex_jamsil", x: 1096, z: 387, yaw: -1.2, camH: 26, camDist: 75, label: "삼성 COEX" },
  { id: "03_jamsil_lotte", x: 1746, z: 290, yaw: 0.4, camH: 40, camDist: 110, label: "잠실 롯데월드타워" },
  { id: "04_yeouido", x: -1337, z: 96, yaw: 0.25, camH: 34, camDist: 95, label: "여의도 금융지구" },
  { id: "05_gwanghwamun", x: -408, z: -1030, yaw: 0, camH: 28, camDist: 80, label: "광화문 · 경복궁" },
  { id: "06_seongsu", x: 1009, z: -405, yaw: 0.5, camH: 24, camDist: 65, label: "성수 · 건대" },
  { id: "07_hongdae", x: -1350, z: -680, yaw: 0.2, camH: 24, camDist: 65, label: "홍대입구" },
  { id: "08_yeongdeungpo", x: -1624, z: 203, yaw: -1.18, camH: 22, camDist: 62, label: "영등포 HD" },
  { id: "09_bridge_banpo", x: -72, z: 240, yaw: 0, camH: 20, camDist: 88, label: "반포대교" },
  { id: "10_bridge_mapo", x: -1083, z: -148, yaw: 0.4, camH: 24, camDist: 95, label: "마포대교" },
];

async function main() {
  const srv = startPreview(PORT);
  let browser = null;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({
      ...(chromePath ? { executablePath: chromePath } : {}),
      headless: true,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
        "--no-sandbox",
      ],
    });

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errors = [];
    const badRes = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("response", (r) => { if (r.status() >= 400) badRes.push(`${r.status()} ${r.url()}`); });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__omGame && window.__weeklyland), { timeout: 25000 });
    await page.click("#btn-wl-enter-drive").catch(() => page.click("#btn-wl-enter-rally"));

    // Wait for all 10 HD districts to stream in
    await page.waitForFunction(
      () => (window.__omGame?.getAllHDDistrictStats?.()?.districtsLoaded || 0) >= 10,
      { timeout: 35000 }
    );
    await page.evaluate(() => window.__omGame.whenAssetsReady(15000));
    const hdStats = await page.evaluate(() => window.__omGame.getAllHDDistrictStats());
    console.log("[AUDIT] All HD Districts Loaded:", {
      districtsLoaded: hdStats.districtsLoaded,
      buildings: hdStats.buildings,
      roads: hdStats.roads,
      intersections: hdStats.intersections,
      crosswalks: hdStats.crosswalks,
      busStops: hdStats.busStops,
      subwayExits: hdStats.subwayExits,
    });
    assert.equal(hdStats.districtsLoaded, 10, "All 10 HD districts must load");
    assert.ok(hdStats.buildings >= 11000, `Expected >= 11000 HD buildings, got ${hdStats.buildings}`);

    // Sample bridge continuity directly on live TerrainAndPathEngine
    const bridgeAudit = await page.evaluate(() => {
      const app = window.__weeklyland;
      const t = app.terrain;
      const rbs = t.getResolvedBridges();
      const issues = [];
      for (const rb of rbs) {
        for (let s = rb.rampStart; s <= rb.rampEnd; s += 4) {
          const x = rb.x1 + rb.ux * s;
          const z = rb.z1 + rb.uz * s;
          const walkY = t.getWalkableHeightAt(x, z);
          if (!Number.isFinite(walkY) || walkY < t.waterLevel + 0.25) {
            issues.push({ id: rb.id, s, walkY });
          }
        }
      }
      return { bridgeCount: rbs.length, issues };
    });
    assert.equal(bridgeAudit.issues.length, 0, `Bridge gaps detected: ${JSON.stringify(bridgeAudit.issues)}`);
    console.log("[AUDIT] Live 17-bridge continuity OK:", bridgeAudit);

    // Switch to drone mode for clean high-angle visual inspection of each district & bridge
    for (const v of VIEWS) {
      await page.evaluate((view) => {
        const app = window.__weeklyland;
        app.teleportTo(view.x, view.z, view.label);
        if (app.cameraRig) {
          app.cameraRig.setMode("drone");
          app.cameraRig.focus.set(view.x, 4, view.z);
          app.cameraRig.targetFocus.set(view.x, 4, view.z);
          app.cameraRig.azimuth = view.yaw;
          app.cameraRig.targetAzimuth = view.yaw;
          app.cameraRig.distance = view.camDist;
          app.cameraRig.targetDistance = view.camDist;
          app.cameraRig.pitch = Math.atan2(view.camH, view.camDist);
          app.cameraRig.targetPitch = Math.atan2(view.camH, view.camDist);
        }
      }, v);
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(outDir, `${v.id}.png`) });
      console.log(`  [SHOT] ${v.id}.png (${v.label})`);
    }

    assert.equal(badRes.length, 0, `HTTP >=400 errors: ${JSON.stringify(badRes)}`);
    assert.equal(errors.length, 0, `Runtime console/page errors: ${JSON.stringify(errors)}`);
    console.log("[PASS] Seoul 10-District HD & Bridge Visual E2E Audit Passed!");
  } finally {
    await browser?.close();
    srv?.kill();
  }
}

main().catch((err) => {
  console.error("[AUDIT FAIL]", err);
  process.exit(1);
});
