#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const shotDir = path.join(rootDir, ".tmp/subway_e2e_shots");
fs.mkdirSync(shotDir, { recursive: true });

const PORT = Number(process.env.SUBWAY_E2E_PORT || 4176);
const BASE_URL = `http://127.0.0.1:${PORT}/sanctuary.html`;

function startVitePreview(port) {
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
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

const previewProc = startVitePreview(PORT);
let browser;

try {
  await waitForServer(BASE_URL, 15000);
  browser = await chromium.launch({ headless: true, args: ["--enable-webgl"] });

  // =========================================================================
  // 1. DESKTOP (1280x720) — Full Line 2 Cab, Bridge Run, Cabin Q, Chosung Search
  // =========================================================================
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await dCtx.newPage();
  const dErrors = [];
  const d404s = [];
  page.on("console", (m) => { if (m.type() === "error") dErrors.push(m.text()); });
  page.on("pageerror", (e) => dErrors.push(String(e?.message || e)));
  page.on("response", (r) => { if (r.status() >= 400) d404s.push(`${r.status()} ${r.url()}`); });

  await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.__omGame && window.__weeklyland), { timeout: 20000 });

  // Click direct Line 2 Subway Simulator CTA in Welcome Modal
  await page.click("#btn-wl-enter-subway");
  await page.waitForSelector("#wl-subway-hud:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(800);

  // Verify initial Cab state + 0 HUD overlap on Desktop
  const initState = await page.evaluate(() => ({
    camMode: window.__weeklyland.cameraRig.mode,
    seat: window.__omGame.getSubwayTelemetry(),
    hud: window.__omGame.getHudLayoutMetrics(),
    isSubwayClass: document.querySelector(".wl-stage-shell")?.classList.contains("is-subway-mode"),
  }));
  assert.equal(initState.camMode, "ride_pov", "Must start in 3D Driver Cab POV");
  assert.equal(initState.isSubwayClass, true, ".is-subway-mode must be active");
  assert.equal(initState.hud.overlaps.length, 0, `Desktop subway HUD overlaps: ${JSON.stringify(initState.hud.overlaps)}`);
  assert.equal(initState.hud.clipped.length, 0, `Desktop subway HUD clipped: ${JSON.stringify(initState.hud.clipped)}`);
  assert.equal(initState.hud.overflowX, 0, `Desktop subway overflowX: ${initState.hud.overflowX}`);
  await page.screenshot({ path: path.join(shotDir, "subway_cab_desktop.png") });

  // Dismiss coach, accelerate at 4x across Jamsil Railway Bridge, and wait deterministically for >= 25 km/h!
  await page.click("#btn-sub-coach-auto");
  await page.click("#btn-sub-mult"); // 2x
  await page.click("#btn-sub-mult"); // 4x
  await page.waitForFunction(
    () => (window.__omGame?.getSubwayTelemetry?.()?.speedKmh || 0) >= 25,
    { timeout: 15000 }
  );
  const bridgeState = await page.evaluate(() => window.__omGame.getSubwayTelemetry());
  assert.ok(bridgeState.speedKmh >= 25, `Expected train to accelerate across Jamsil Bridge, got ${bridgeState.speedKmh} km/h`);
  await page.screenshot({ path: path.join(shotDir, "subway_bridge_desktop.png") });

  // Switch to 3D Passenger Cabin (Q) and simulate station stop with doors open
  await page.click("#btn-sub-cabin");
  await page.evaluate(() => {
    const app = window.__weeklyland;
    app.subway.toggleAutoPilot(false);
    const ctrl = app.subway.getPlayerControlState();
    ctrl.speedKmh = 0;
    ctrl.notch = 0;
    ctrl.dockedPhase = "docked_open";
    ctrl.doorTargetOpen = true;
    ctrl.doorProgress = 1.0;
    ctrl.doorsOpen = true;
  });
  await page.waitForTimeout(350);
  const cabinCam = await page.evaluate(() => window.__weeklyland.cameraRig.mode);
  assert.equal(cabinCam, "ride_cabin", "Q button must activate 3D passenger cabin view");
  await page.screenshot({ path: path.join(shotDir, "subway_cabin_desktop.png") });

  // Open Subway Route / Chosung Search Modal (L) and test "ㄱㄴ" -> 222 강남
  await page.click("#btn-sub-route");
  await page.waitForSelector("#wl-subway-modal:not([hidden])", { timeout: 5000 });
  await page.fill("#wl-sub-station-search", "ㄱㄴ");
  await page.waitForTimeout(200);
  const searchResultText = await page.textContent("#wl-sub-station-list");
  assert.ok(searchResultText.includes("222") && searchResultText.includes("강남"), `Expected ㄱㄴ search to show 222 강남, got: ${searchResultText}`);
  await page.screenshot({ path: path.join(shotDir, "subway_modal_desktop.png") });
  await page.click("#btn-sub-modal-close");

  // Test Minimap Chosung Search ("ㅈㅅ" -> 잠실/잠실나루/잠실새내)
  await page.fill("#wl-mm-search", "ㅈㅅ");
  await page.waitForTimeout(200);
  const mmSearchText = await page.textContent("#wl-mm-search-results");
  assert.ok(mmSearchText.includes("잠실"), `Expected minimap ㅈㅅ search to show 잠실, got: ${mmSearchText}`);
  await page.fill("#wl-mm-search", "");

  assert.equal(dErrors.length, 0, `Desktop errors: ${JSON.stringify(dErrors)}`);
  assert.equal(d404s.length, 0, `Desktop 404s: ${JSON.stringify(d404s)}`);
  await dCtx.close();

  // =========================================================================
  // 2. MOBILE (390x844) — Zero Overlap, Zero Clipping, Responsive Touch HUD
  // =========================================================================
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mPage = await mCtx.newPage();
  const mErrors = [];
  const m404s = [];
  mPage.on("console", (m) => { if (m.type() === "error") mErrors.push(m.text()); });
  mPage.on("pageerror", (e) => mErrors.push(String(e?.message || e)));
  mPage.on("response", (r) => { if (r.status() >= 400) m404s.push(`${r.status()} ${r.url()}`); });

  await mPage.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await mPage.waitForFunction(() => Boolean(window.__omGame && window.__weeklyland), { timeout: 20000 });
  await mPage.click("#btn-wl-enter-subway");
  await mPage.waitForSelector("#wl-subway-hud:not([hidden])", { timeout: 10000 });
  await mPage.click("#btn-sub-coach-skip");
  await mPage.waitForTimeout(600);

  const mHud = await mPage.evaluate(() => window.__omGame.getHudLayoutMetrics());
  assert.equal(mHud.overlaps.length, 0, `Mobile subway HUD overlaps: ${JSON.stringify(mHud.overlaps)}`);
  assert.equal(mHud.clipped.length, 0, `Mobile subway HUD clipped: ${JSON.stringify(mHud.clipped)}`);
  assert.equal(mHud.overflowX, 0, `Mobile subway overflowX: ${mHud.overflowX}`);
  await mPage.screenshot({ path: path.join(shotDir, "subway_mobile.png") });

  assert.equal(mErrors.length, 0, `Mobile errors: ${JSON.stringify(mErrors)}`);
  assert.equal(m404s.length, 0, `Mobile 404s: ${JSON.stringify(m404s)}`);
  await mCtx.close();

  console.log("[PASS] E2E Seoul Line 2 Subway Simulator (Desktop 1280x720 + Mobile 390x844) passed:", {
    bridgeSpeedKmh: bridgeState.speedKmh,
    bridgeZone: bridgeState.zoneName,
    desktopOverlaps: initState.hud.overlaps.length,
    mobileOverlaps: mHud.overlaps.length,
    shots: fs.readdirSync(shotDir),
  });
} finally {
  if (browser) await browser.close().catch(() => {});
  previewProc.kill("SIGTERM");
}
