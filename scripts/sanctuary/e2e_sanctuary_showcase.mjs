#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const chromeCandidates = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];
const chromePath = chromeCandidates.find((p) => fs.existsSync(p)) || "";

const outDirArg = process.env.GATE_SHOT_DIR || path.join(rootDir, ".tmp/sanctuary_e2e_shots");
fs.mkdirSync(outDirArg, { recursive: true });

const PORT = Number(process.env.E2E_PREVIEW_PORT || 4174);
const deployed = process.argv.includes("--deployed");
const BASE_URL = deployed ? "https://ldk-hub.github.io/ai-weekly/sanctuary"
  : `http://127.0.0.1:${PORT}/sanctuary.html`;
const SHOWCASE_DOC_URL = `file://${path.join(rootDir, "docs/sanctuary-showcase.html")}`;

function startVitePreview(port) {
  const viteBin = path.join(rootDir, "node_modules/vite/bin/vite.js");
  const child = spawn(
    process.execPath,
    [viteBin, "preview", "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
    { cwd: rootDir, stdio: ["ignore", "pipe", "pipe"] }
  );
  return child;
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

async function measureRendering(page, durationMs = 1000) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0;
        let mapSamples = 0;
        const { subway, minimap, renderer } = window.__weeklyland;
        const sample = subway.getLiveTrainPositions;
        subway.getLiveTrainPositions = function (...args) {
          mapSamples++;
          return sample.apply(this, args);
        };
        const start = performance.now();
        function tick() {
          frames++;
          const elapsed = performance.now() - start;
          if (elapsed >= ms) {
            subway.getLiveTrainPositions = sample;
            resolve({
              fps: Number(((frames * 1000) / Math.max(1, elapsed)).toFixed(1)),
              mapSamples, collapsed: minimap.collapsed, elapsed,
              resources: { ...renderer.info.memory },
            });
          } else {
            requestAnimationFrame(tick);
          }
        }
        requestAnimationFrame(tick);
      }),
    durationMs
  );
}

async function checkVisibleHudEdges(page) {
  return page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const hudMetrics = window.__omGame?.getHudLayoutMetrics?.() || { overlaps: [], clipped: [], overflowX: 0 };
    const edgeViolations = [];
    const selectors = [
      ".wl-topbar *",
      "#wl-car-hud",
      "#wl-rally-hud",
      "#wl-minimap-dock",
      "#wl-mobile-pad",
      "#wl-mobile-actions",
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.hidden) continue;
        const st = window.getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.right > innerWidth + 1 || r.left < -1) {
          edgeViolations.push({
            id: el.id || el.className || sel,
            left: Math.round(r.left),
            right: Math.round(r.right),
            innerWidth,
          });
        }
      }
    }
    return { innerWidth, scrollWidth, hudMetrics, edgeViolations };
  });
}

async function runViewportScenario(browser, { name, viewport, isMobile, hasTouch, screenshotName, finishScreenshotName }) {
  const context = await browser.newContext({ viewport, isMobile, hasTouch });
  const page = await context.newPage();
  // Exclude analytics beacons from synthetic sessions.
  await page.route("https://www.googletagmanager.com/**", route =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" }));

  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  const failedRequests = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err?.message || err)));
  page.on("response", (res) => {
    if (res.status() >= 400) badResponses.push({ status: res.status(), url: res.url() });
  });
  page.on("requestfailed", (req) => {
    failedRequests.push({ url: req.url(), reason: req.failure()?.errorText || "failed" });
  });

  try {
    const t0 = Date.now();
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.__omGame && window.__weeklyland), null, { timeout: deployed ? 45000 : 20000 });
    const bootMs = Date.now() - t0;

    // 1. Welcome modal layout & mobile isolation check
    const modalVisible = await page.isVisible("#wl-welcome-modal");
    assert.equal(modalVisible, true, `${name}: #wl-welcome-modal must be visible on load`);
    const welcomeLayout = await checkVisibleHudEdges(page);
    assert.ok(
      welcomeLayout.scrollWidth <= welcomeLayout.innerWidth,
      `${name} welcome overflow: ${welcomeLayout.scrollWidth} > ${welcomeLayout.innerWidth}`
    );
    assert.equal(
      welcomeLayout.hudMetrics.clipped.length,
      0,
      `${name} welcome clipped elements: ${JSON.stringify(welcomeLayout.hudMetrics.clipped)}`
    );
    assert.equal(
      welcomeLayout.edgeViolations.length,
      0,
      `${name} welcome edge violations: ${JSON.stringify(welcomeLayout.edgeViolations)}`
    );

    if (isMobile) {
      const mobilePadsHidden = await page.evaluate(() => {
        const isHiddenEl = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return true;
          if (el.hidden) return true;
          const st = window.getComputedStyle(el);
          return st.display === "none" || st.visibility === "hidden";
        };
        return isHiddenEl("#wl-mobile-pad") && isHiddenEl("#wl-mobile-actions");
      });
      assert.equal(mobilePadsHidden, true, "Mobile touch pad/actions must be hidden while welcome modal is open");
    }

    // 2. Start Rally via primary CTA & await deterministic asset barrier
    await page.click("#btn-wl-enter-rally");
    const assetsReady = await page.evaluate(timeout => window.__omGame.whenAssetsReady(timeout), deployed ? 45000 : 15000);
    assert.equal(assetsReady.ready, true, `${name}: assets failed to settle: ${JSON.stringify(assetsReady)}`);

    // Wait for 3-2-1 countdown to transition into racing
    await page.waitForFunction(
      () => window.__omGame?.getStats?.()?.rally?.phase === "racing",
      null, { timeout: 10000 }
    );

    // 3. Run built-in self-tests
    const selfTest = await page.evaluate(() => window.__omGame.runSelfTests());
    assert.equal(
      selfTest.ok,
      true,
      `${name} runSelfTests failed: ${JSON.stringify(selfTest.checks.filter((c) => !c.pass))}`
    );

    // Verify live landmarkColliders & osmBuildings zero overlap against rally spots in browser
    const liveCollisionCheck = await page.evaluate(async () => {
      const app = window.__weeklyland;
      const rally = app.rally;
      const spots = [
        ...rally.gates.map((g) => ({ label: g.id, x: g.x, z: g.z })),
        ...rally.pads.map((p) => ({ label: p.id, x: p.x, z: p.z })),
      ];
      const pointInPoly = (px, pz, pts) => {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, zi] = pts[i];
          const [xj, zj] = pts[j];
          if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
        }
        return inside;
      };
      const overlaps = [];
      for (const sp of spots) {
        for (const lm of app.seoul?.landmarkColliders || []) {
          if (pointInPoly(sp.x, sp.z, lm.pts)) {
            overlaps.push({ spot: sp.label, type: "landmark" });
          }
        }
      }
      return {
        landmarkColliderCount: app.seoul?.landmarkColliders?.length || 0,
        overlaps,
      };
    });
    assert.equal(
      liveCollisionCheck.overlaps.length,
      0,
      `${name} live landmark collider overlaps: ${JSON.stringify(liveCollisionCheck.overlaps)}`
    );

    // 4. Physical keyboard driving (KeyW + ShiftLeft + KeyQ + Space) through Gate 0 + KeyH greet
    await page.click("#sanctuary-canvas");
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForFunction(
      () => (window.__omGame?.getStats?.()?.rally?.gateIndex || 0) >= 1,
      null, { timeout: 10000 }
    );
    await page.keyboard.down("KeyQ");
    await page.waitForTimeout(260);
    await page.keyboard.up("KeyQ");
    await page.keyboard.press("Space");
    await page.waitForTimeout(180);
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");

    await page.keyboard.press("KeyH");
    await page.waitForTimeout(250);
    const greetCount = await page.evaluate(() => window.__weeklyland?.craft?.state?.guestSocialCount || 0);
    assert.ok(greetCount >= 1, `${name}: KeyH greet must increment guestSocialCount >= 1, got ${greetCount}`);

    // 5. Capture active racing HUD screenshot & validate zero HUD overlap / zero clipping
    const { fps: settledFps, mapSamples, collapsed, elapsed, resources } = await measureRendering(page);
    if (collapsed) {
      assert.equal(mapSamples, 0, "A collapsed minimap should skip train positions");
    } else {
      assert.ok(mapSamples > 0 && mapSamples <= Math.ceil(30 * elapsed / 1000) + 1,
        `Unexpected minimap sampling frequency: ${mapSamples} in ${elapsed} ms`);
    }
    const racingStats = await page.evaluate(() => window.__omGame.getStats());
    const racingLayout = await checkVisibleHudEdges(page);

    assert.equal(
      racingLayout.hudMetrics.overlaps.length,
      0,
      `${name} racing HUD overlaps: ${JSON.stringify(racingLayout.hudMetrics.overlaps)}`
    );
    assert.equal(
      racingLayout.hudMetrics.clipped.length,
      0,
      `${name} racing HUD clipped: ${JSON.stringify(racingLayout.hudMetrics.clipped)}`
    );
    assert.equal(
      racingLayout.edgeViolations.length,
      0,
      `${name} racing edge violations: ${JSON.stringify(racingLayout.edgeViolations)}`
    );
    assert.ok(
      racingLayout.scrollWidth <= racingLayout.innerWidth,
      `${name} racing horizontal overflow: ${racingLayout.scrollWidth} > ${racingLayout.innerWidth}`
    );

    if (screenshotName) {
      await page.screenshot({ path: path.join(outDirArg, screenshotName) });
    }

    // 6. Complete rally -> verify Finish Modal -> Restart Run
    await page.evaluate(() => window.__omGame.advanceToFinish());
    await page.waitForSelector("#wl-rally-finish-modal:not([hidden])", { timeout: 5000 });
    const finishInfo = await page.evaluate(() => ({
      rank: document.getElementById("wl-finish-rank")?.textContent?.trim(),
      time: document.getElementById("wl-finish-time")?.textContent?.trim(),
      score: document.getElementById("wl-finish-score")?.textContent?.trim(),
      phase: window.__omGame.getStats().rally.phase,
    }));
    assert.ok(["S", "A", "B", "C"].includes(finishInfo.rank), `${name} invalid finish rank: ${finishInfo.rank}`);
    assert.match(finishInfo.time || "", /^\d{2}:\d{2}\.\d$/, `${name} invalid finish time: ${finishInfo.time}`);
    assert.equal(finishInfo.phase, "finished");

    if (finishScreenshotName) {
      await page.screenshot({ path: path.join(outDirArg, finishScreenshotName) });
    }

    await page.click("#btn-rally-restart");
    await page.waitForFunction(() => {
      const m = document.getElementById("wl-rally-finish-modal");
      const r = window.__omGame?.getStats?.()?.rally;
      return Boolean(m?.hidden) && r?.gateIndex === 0 && (r?.phase === "countdown" || r?.phase === "racing");
    }, null, { timeout: 5000 });

    // 7. Strict 0-error, 0-404 gates
    assert.equal(consoleErrors.length, 0, `${name} console.error: ${JSON.stringify(consoleErrors)}`);
    assert.equal(pageErrors.length, 0, `${name} pageerror: ${JSON.stringify(pageErrors)}`);
    assert.equal(badResponses.length, 0, `${name} HTTP >= 400: ${JSON.stringify(badResponses)}`);
    assert.equal(failedRequests.length, 0, `${name} failed requests: ${JSON.stringify(failedRequests)}`);

    return {
      viewport: `${viewport.width}x${viewport.height}`,
      bootMs,
      assetsReady,
      settledFps,
      mapSamples,
      resources,
      drawCalls: racingStats.drawCalls,
      triangles: racingStats.triangles,
      showcaseModelsLoaded: racingStats.showcaseModelsLoaded,
      osmBuildings: racingStats.osmBuildings,
      urbanBlocks: racingStats.urbanBlocks,
      selfTestChecks: `${selfTest.checks.filter((c) => c.pass).length}/${selfTest.checks.length}`,
      hudOverlaps: racingLayout.hudMetrics.overlaps.length,
      clipped: racingLayout.hudMetrics.clipped.length,
      overflowX: racingLayout.scrollWidth - racingLayout.innerWidth,
      physicalGateIndexReached: racingStats.rally.gateIndex,
      greetCount,
      finishInfo,
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      badResponses: badResponses.length,
    };
  } finally {
    await context.close();
  }
}

async function verifyShowcaseDoc(browser) {
  const results = [];
  for (const vp of [
    { name: "doc_desktop", viewport: { width: 1280, height: 720 } },
    { name: "doc_mobile", viewport: { width: 390, height: 844 } },
  ]) {
    const context = await browser.newContext({ viewport: vp.viewport });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err?.message || err)));
    page.on("requestfailed", (req) => failedRequests.push(req.url()));

    try {
      await page.goto(SHOWCASE_DOC_URL, { waitUntil: "load", timeout: 15000 });
      for (const tab of ["rally", "assets", "visibility", "overview"]) {
        await page.click(`[data-tab="${tab}"]`);
        const isVisible = await page.evaluate((id) => !document.getElementById(`tab-${id}`)?.hidden, tab);
        assert.equal(isVisible, true, `${vp.name}: tab-${tab} failed to activate`);
      }

      const initialLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      await page.click("#btn-theme-toggle");
      const toggledLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      assert.equal(toggledLight, !initialLight, `${vp.name}: theme switcher failed to toggle`);
      await page.click("#btn-theme-toggle");

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        overflow.scrollWidth <= overflow.innerWidth,
        `${vp.name} overflow: ${overflow.scrollWidth} > ${overflow.innerWidth}`
      );
      assert.equal(consoleErrors.length, 0, `${vp.name} consoleErrors: ${JSON.stringify(consoleErrors)}`);
      assert.equal(pageErrors.length, 0, `${vp.name} pageErrors: ${JSON.stringify(pageErrors)}`);
      assert.equal(failedRequests.length, 0, `${vp.name} failedRequests: ${JSON.stringify(failedRequests)}`);

      results.push({ name: vp.name, ...overflow, consoleErrors: 0, pageErrors: 0, failedRequests: 0 });
    } finally {
      await context.close();
    }
  }
  return results;
}

const previewProc = deployed ? null : startVitePreview(PORT);
let previewStderr = "";
previewProc?.stderr.on("data", (d) => {
  previewStderr += String(d);
});

let browser;
try {
  await waitForServer(BASE_URL, 15000);
  const launchOpts = {
    headless: true,
    args: ["--enable-webgl"],
  };
  if (fs.existsSync(chromePath)) {
    launchOpts.executablePath = chromePath;
  }
  browser = await chromium.launch(launchOpts);

  const desktop = await runViewportScenario(browser, {
    name: "Desktop",
    viewport: { width: 1280, height: 720 },
    isMobile: false,
    hasTouch: false,
    screenshotName: "after_desktop.png",
    finishScreenshotName: "after_finish_desktop.png",
  });

  const mobile = await runViewportScenario(browser, {
    name: "Mobile",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    screenshotName: "after_mobile.png",
    finishScreenshotName: null,
  });

  const showcaseDoc = deployed ? undefined : await verifyShowcaseDoc(browser);

  console.log("[PASS] E2E Sanctuary Showcase verification passed:", JSON.stringify({ desktop, mobile, showcaseDoc }, null, 2));
} catch (err) {
  if (previewStderr) console.error("[vite preview stderr]", previewStderr);
  throw err;
} finally {
  if (browser) await browser.close().catch(() => {});
  previewProc?.kill("SIGTERM");
}
