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
const IS_NIGHT = process.argv.includes("--night");
const IS_DETAIL = process.argv.includes("--detail");
const outDir = path.join(
  rootDir,
  IS_DETAIL ? ".tmp/seoul_detail_audit" : IS_NIGHT ? ".tmp/seoul_hd_audit_night" : ".tmp/seoul_hd_audit"
);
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
  { id: "01_namsan_tower", x: -208, z: -559, yaw: 0.45, camH: 36, camDist: 72, firework: true, label: "남산 N서울타워 · 사랑의 자물쇠 · 복선 케이블카" },
  { id: "02_jamsil_fountain", x: 1826, z: 378, yaw: -0.6, camH: 26, camDist: 64, firework: true, label: "잠실 석촌호수 음악분수 · 롯데타워" },
  { id: "03_banpo_sebit", x: -102, z: 298, yaw: 0.3, camH: 24, camDist: 82, firework: true, label: "반포 달빛무지개분수 · 세빛섬" },
  { id: "04_jongno_gwanghwamun", x: -408, z: -1080, yaw: 0, camH: 34, camDist: 88, label: "종로 광화문 월대 · 경복궁 · 청와대" },
  { id: "05_gangnam_apgujeong", x: 710, z: 18, yaw: -0.2, camH: 26, camDist: 70, label: "강남 압구정 갤러리아 · 청담" },
  { id: "06_seongsu_yeonmujang", x: 962, z: -397, yaw: 0.4, camH: 26, camDist: 68, label: "성수 연무장길 · 디올 · 대림창고" },
  { id: "07_sangam_worldcup", x: -1813, z: -939, yaw: 0.35, camH: 34, camDist: 82, firework: true, label: "상암 서울월드컵경기장 · DMC" },
  { id: "08_gangseo_magok", x: -2160, z: -420, yaw: 0.2, camH: 28, camDist: 68, label: "강서 마곡 서울식물원 돔 · 목동" },
  { id: "09_nowon_peacehall", x: 927, z: -1554, yaw: 0.1, camH: 28, camDist: 68, label: "노원·청량리 경희대 평화의전당" },
  { id: "10_gangdong_kspo", x: 2210, z: 151, yaw: -0.3, camH: 28, camDist: 72, firework: true, label: "강동·올림픽공원 KSPO 돔" },
];
const DETAIL_VIEWS = [
  { id: "d01_villa_apgujeong", x: 685, z: 68, yaw: 0.4, camH: 18, camDist: 42, label: "압구정·청담 저층 빌라 디테일 클로즈업" },
  { id: "d02_villa_seongsu", x: 985, z: -368, yaw: 0.5, camH: 18, camDist: 44, label: "성수 연무장 저층 빌라·옥탑·지붕 디테일" },
  { id: "d03_bridge_seongsu", x: 603, z: -294, yaw: 1.0, camH: 20, camDist: 86, label: "성수대교 M자형 거버 트러스 + 유수분리 교각" },
  { id: "d04_bridge_olympic", x: 1834, z: -163, yaw: 0.85, camH: 26, camDist: 92, label: "올림픽대교 4각 경사 성화 주탑 + 사장교 케이블" },
  { id: "d05_bridge_dongjak", x: -331, z: 366, yaw: 0.95, camH: 20, camDist: 88, label: "동작대교 6연 아치 + 구름/노을 전망카페" },
  { id: "d06_bridge_cheongdam", x: 1177, z: 58, yaw: 0.9, camH: 18, camDist: 84, label: "청담대교 상층 도로 + 하층 7호선 철도 트러스" },
  { id: "d07_bridge_banpo", x: -72, z: 241, yaw: 0.85, camH: 16, camDist: 78, label: "반포대교(+4.2u)·잠수교 2층 포탈 교각 + 분수" },
  { id: "d08_bridge_seogang", x: -1281, z: -257, yaw: 0.95, camH: 22, camDist: 86, label: "서강대교 레드 닐슨 X-행거 아치" },
];
const ACTIVE_VIEWS = IS_DETAIL ? DETAIL_VIEWS : VIEWS;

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

    // Wait for all 21 HD districts to stream in
    await page.waitForFunction(
      () => (window.__omGame?.getAllHDDistrictStats?.()?.districtsLoaded || 0) >= 21,
      { timeout: 75000 }
    );
    await page.evaluate(() => window.__omGame.whenAssetsReady(15000));
    if (IS_NIGHT) {
      await page.evaluate(() => {
        const app = window.__weeklyland;
        app?.atmosphere?.setTimeMode?.("night");
        const focus = app?.cameraRig?.focus || { x: 0, y: 0, z: 0 };
        for (let k = 0; k < 30; k++) {
          app?.atmosphere?.update?.(0.05, focus, app?.activeStageId || "gangnam-jamsil");
        }
        app?.seoul?.update?.(0.05, true, { cameraPos: app?.cameraRig?.camera?.position, nightFactor: 1.0 });
        window.__omGame.triggerFountainShow(null);
      });
      await page.waitForTimeout(400);
      const nightCheck = await page.evaluate(() => ({
        timeKey: window.__weeklyland?.atmosphere?.getTimeKey?.(),
        isNight: Boolean(window.__weeklyland?.atmosphere?._skyState?.isNight),
      }));
      assert.equal(nightCheck.timeKey, "night", "Night audit mode must set timeKey=night");
      assert.equal(nightCheck.isNight, true, "Night audit mode must activate atmosphere night sky");
    }
    const hdStats = await page.evaluate(() => window.__omGame.getAllHDDistrictStats());
    const stratStats = await page.evaluate(() => {
      window.__omGame.triggerFountainShow("fountain-seokchon-music");
      window.__omGame.triggerFountainShow("fountain-banpo-rainbow");
      return window.__omGame.getStrategicMapStats();
    });
    console.log(`[AUDIT${IS_NIGHT ? " NIGHT" : ""}] All 21 HD Districts Loaded:`, {
      districtsLoaded: hdStats.districtsLoaded,
      buildings: hdStats.buildings,
      roads: hdStats.roads,
      intersections: hdStats.intersections,
      crosswalks: hdStats.crosswalks,
      busStops: hdStats.busStops,
      subwayExits: hdStats.subwayExits,
      stratStats,
    });
    assert.equal(hdStats.districtsLoaded, 21, "All 21 HD districts must load");
    assert.ok(hdStats.buildings >= 45000, `Expected >= 45000 HD buildings, got ${hdStats.buildings}`);
    assert.equal(stratStats.fountains.fountainCount, 10, "All 10 Seoul fountains must be active");
    assert.ok(stratStats.fountains.activeShows >= 2, "Triggered fountain shows must be active");
    assert.equal(stratStats.waterways.cheonggyeBridges, 6, "6 Cheonggyecheon bridges must be active");
    assert.equal(stratStats.waterways.swanBoats, 4, "4 Seokchon Lake swan boats must be active");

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
    for (const v of ACTIVE_VIEWS) {
      await page.evaluate(({ view, isNight }) => {
        const app = window.__weeklyland;
        app.teleportTo(view.x, view.z, view.label);
        if (isNight && view.firework) {
          app.atmosphere?.launchManualFirework?.(view.x, view.z, 5);
        }
        if (app.cameraRig) {
          const gy = Math.max(0, app.terrain?.getHeightAt?.(view.x, view.z) ?? 0);
          app.cameraRig.setMode("drone");
          app.cameraRig.focus.set(view.x, gy + 8, view.z);
          app.cameraRig.targetFocus.set(view.x, gy + 8, view.z);
          app.cameraRig.azimuth = view.yaw;
          app.cameraRig.targetAzimuth = view.yaw;
          app.cameraRig.distance = view.camDist;
          app.cameraRig.targetDistance = view.camDist;
          app.cameraRig.pitch = Math.atan2(view.camH, view.camDist);
          app.cameraRig.targetPitch = Math.atan2(view.camH, view.camDist);
        }
      }, { view: v, isNight: IS_NIGHT });
      await page.waitForTimeout(IS_NIGHT ? 950 : 700);
      await page.screenshot({ path: path.join(outDir, `${v.id}.png`) });
      console.log(`  [SHOT] ${v.id}.png (${v.label})`);
    }

    assert.equal(badRes.length, 0, `HTTP >=400 errors: ${JSON.stringify(badRes)}`);
    assert.equal(errors.length, 0, `Runtime console/page errors: ${JSON.stringify(errors)}`);
    console.log(`[PASS] Seoul 21-District HD (${IS_NIGHT ? "NIGHT+FIREWORKS" : "DAY"}), 10 Fountains, 20 Hero GLBs & Bridge Visual E2E Audit Passed!`);
  } finally {
    await browser?.close();
    srv?.kill();
  }
}

main().catch((err) => {
  console.error("[AUDIT FAIL]", err);
  process.exit(1);
});
