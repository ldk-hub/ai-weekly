#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.E2E_SANCTUARY_URL || `http://127.0.0.1:${Number(process.env.E2E_PREVIEW_PORT || 4174)}/sanctuary.html`;
const origin = new URL(base).origin;
const outDir = process.env.E2E_JET_DIR || ".tmp/sanctuary-jet-e2e";

function attachErrorListeners(page, errors) {
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    const txt = msg.text();
    if (msg.type() === "error" || /WebGLProgram: Shader Error|GL_INVALID|INVALID_OPERATION|Compile Error/i.test(txt)) {
      errors.push(`console(${msg.type()}): ${txt}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("favicon")) {
      errors.push(`http ${res.status()}: ${res.url()}`);
    }
  });
}

async function openScene(browser, contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin && req.method() === "GET" && req.resourceType() !== "media" &&
        !/\.(aac|flac|m4a|mp3|mp4|oga|ogg|ogv|opus|wav|webm)$/i.test(url.pathname)) {
      return route.continue();
    }
    return route.fulfill({ status: 200, body: "" });
  });
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(() => window.__omGame && window.__weeklyland, null, { timeout: 45000 });
  return { context, page, errors };
}

async function waitFrames(page, count = 8) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => {
          if (++i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count
  );
}

async function runSonicBoom(page) {
  await page.keyboard.down("ShiftLeft");
  try {
    const close = await page.waitForFunction(() => {
      const { jet, cameraRig } = window.__weeklyland;
      const { mach, x, y, z } = jet.state;
      if (mach < 0.95 || mach >= 1) return false;
      const camera = cameraRig.camera.position;
      return { distance: Math.hypot(camera.x - x, camera.y - y, camera.z - z), fov: cameraRig.camera.fov };
    }, null, { timeout: 65000, polling: "raf" });
    const approach = await close.jsonValue();
    const release = await page.waitForFunction(() => {
      const { jet, cameraRig, audio, gradePass } = window.__weeklyland;
      const { x, y, z } = jet.state;
      const { mach, sonicProgress } = jet.getTelemetry();
      const fronts = jet.group.getObjectByName("Sonic pressure fronts");
      if (sonicProgress === null || sonicProgress < 0.20 || sonicProgress > 0.54 || !fronts?.visible) return false;
      const camera = cameraRig.camera.position;
      return {
        mach, sonicProgress, distance: Math.hypot(camera.x - x, camera.y - y, camera.z - z),
        fov: cameraRig.camera.fov,
        refraction: gradePass.uniforms.uSonicStrength.value * gradePass.uniforms.uSonicMotion.value,
        fronts: fronts.geometry.instanceCount, audioTriggered: Number.isFinite(audio._lastBoomAt),
      };
    }, null, { timeout: 65000, polling: "raf" });
    const burst = await release.jsonValue();
    assert.ok(burst.distance > approach.distance + 10, JSON.stringify({ approach, burst }));
    assert.ok(burst.fov > approach.fov + 11, "the field of view must widen on the pressure hit");
    assert.ok(burst.refraction > 0.8, "the scene must render the pressure-wave refraction");
    assert.equal(burst.fronts, 3, "all three pressure layers must render on the sonic event");
    await page.screenshot({ path: path.join(outDir, "sonic-boom-kf21.png") });
    await page.waitForFunction(() => window.__weeklyland.jet.state.kmh === 1350, null, { timeout: 20000 });
    await page.waitForFunction(() => window.__weeklyland.gradePass.uniforms.uSonicStrength.value === 0);
    return { approach, ...burst, topKmh: 1350 };
  } finally {
    await page.keyboard.up("ShiftLeft");
  }
}

async function runDesktop(browser) {
  const { context, page, errors } = await openScene(browser, { viewport: { width: 1280, height: 720 } });
  try {
    // 1. 웰컴 화면의 "KF-21 도심 비행" 카드로 출격
    await page.click("#btn-wl-enter-jet");
    await page.locator("#wl-jet-hud").waitFor({ state: "visible" });
    await page.waitForFunction(() => window.__omGame.getStats().jet?.active === true, null, { timeout: 10000 });
    await waitFrames(page, 10);

    const kf21Hud = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    assert.equal(kf21Hud.overflowX, 0, "desktop jet overflowX must be 0");
    assert.equal(kf21Hud.clipped.length, 0, `desktop jet clipped: ${JSON.stringify(kf21Hud.clipped)}`);
    assert.equal(kf21Hud.overlaps.length, 0, `desktop jet overlaps: ${JSON.stringify(kf21Hud.overlaps)}`);
    await page.screenshot({ path: path.join(outDir, "kf21-cruise-detail.png") });

    // 상승 + 우측 뱅킹 + 애프터버너 가동 -> 마하 가속 캡처
    await page.keyboard.down("KeyW");
    await page.keyboard.down("KeyD");
    await page.keyboard.down("ShiftLeft");
    await waitFrames(page, 14);
    await page.waitForFunction(() => window.__weeklyland.jet.state.kmh >= 700, null, { timeout: 12000 });
    const kf21Stats = await page.evaluate(() => window.__omGame.getStats().jet);
    assert.equal(kf21Stats.specId, "kf21-boramae");
    assert.ok(kf21Stats.kmh >= 700, `KF-21 afterburner must reach 700 km/h, got ${kf21Stats.kmh}`);
    await page.screenshot({ path: path.join(outDir, "01-desktop-kf21-day.png") });
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyD");
    await page.keyboard.up("KeyW");
    const sonic = await runSonicBoom(page);

    // 2. 야간 전환 + T-50B 블랙이글스 교체 + 배럴롤/에어쇼 연막 ON
    await page.click("#btn-wl-night-toggle");
    await page.waitForFunction(() => window.__weeklyland.atmosphere.getTimeKey() === "night", null, { timeout: 10000 });
    await page.click("#btn-jet-swap");
    await page.waitForFunction(() => window.__omGame.getStats().jet?.specId === "t50b-black-eagles", null, { timeout: 10000 });
    await page.click("#btn-jet-roll");
    await waitFrames(page, 12);
    const t50bStats = await page.evaluate(() => window.__omGame.getStats().jet);
    assert.equal(t50bStats.specId, "t50b-black-eagles");
    assert.equal(t50bStats.smokeActive, true, "smoke trail must turn ON after barrel roll click");
    await page.screenshot({ path: path.join(outDir, "02-desktop-t50b-night-smoke.png") });

    // 3. 조종석 1인칭 시점 (V)
    await page.click("#btn-jet-cam");
    await waitFrames(page, 8);
    const camMode = await page.evaluate(() => window.__weeklyland.cameraRig.mode);
    assert.equal(camMode, "jet_cockpit", "cam toggle must enter jet_cockpit");
    await page.screenshot({ path: path.join(outDir, "03-desktop-jet-cockpit.png") });

    // 4. 착륙 버튼 / F 키로 차량 드라이브 복귀 검증
    await page.click("#btn-jet-land");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await waitFrames(page, 6);
    const landed = await page.evaluate(() => ({
      jetActive: Boolean(window.__omGame.getStats().jet?.active),
      carActive: Boolean(window.__weeklyland.vehicle?.active),
      camMode: window.__weeklyland.cameraRig.mode,
    }));
    assert.equal(landed.jetActive, false, "jet must be inactive after landing");
    assert.equal(landed.carActive, true, "car drive mode must resume after landing");
    assert.equal(landed.camMode, "car_chase", "camera must return to car_chase");
    assert.deepEqual(errors, [], `desktop jet errors: ${errors.join("\n")}`);

    return { kf21Stats, sonic, t50bStats, camMode, landed };
  } finally {
    await context.close();
  }
}

async function runTouchSonicBoom(page, context) {
  const button = page.locator("#btn-mob-jet-ab");
  await button.waitFor({ state: "visible" });
  const bounds = await button.boundingBox();
  const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  try {
    await page.waitForFunction(() => window.__weeklyland.jet.state.abActive);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...point, y: point.y - bounds.height * 0.8 }],
    });
    await page.waitForFunction(() => {
      const app = window.__weeklyland;
      return app.jet.state.mach >= 1 && app.gradePass.uniforms.uSonicStrength.value > 0;
    }, null, { timeout: 65000 });
    await page.screenshot({ path: path.join(outDir, "portrait-sonic-boom.png") });
  } finally {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  }
  await page.waitForFunction(() => !window.__weeklyland.jet.state.abActive);
}

async function runMobile(browser, orientation, viewport) {
  const { context, page, errors } = await openScene(browser, {
    viewport,
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.tap("#btn-wl-enter-park");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await waitFrames(page, 8);
    await page.locator("#wl-touch-stick").waitFor({ state: "visible" });
    await page.tap("#btn-minimap-toggle");
    await page.tap("#btn-minimap-expand");
    await page.locator("#wl-mm-search").waitFor({ state: "visible" });
    await page.tap("#btn-minimap-expand");
    await page.tap("#btn-minimap-toggle");

    // 모바일 상단 제트기 아이콘 상시 노출 & 원클릭 출격
    const jetBtnVis = await page.locator("#btn-wl-jet").isVisible();
    assert.equal(jetBtnVis, true, "mobile #btn-wl-jet must be visible");
    await page.tap("#btn-wl-jet");
    await page.locator("#wl-jet-hud").waitFor({ state: "visible" });
    await waitFrames(page, 10);

    const mobHud = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    await page.screenshot({ path: path.join(outDir, `${orientation}-jet-hud.png`) });
    assert.equal(mobHud.overflowX, 0, `mobile jet overflowX must be 0, got ${mobHud.overflowX}`);
    assert.equal(mobHud.clipped.length, 0, `mobile jet clipped: ${JSON.stringify(mobHud.clipped)}`);
    assert.equal(mobHud.overlaps.length, 0, `mobile jet overlaps: ${JSON.stringify(mobHud.overlaps)}`);
    if (orientation === "portrait") await runTouchSonicBoom(page, context);
    await page.tap("#btn-minimap-toggle");
    await page.tap("#btn-minimap-expand");
    await page.locator("#wl-mm-search").waitFor({ state: "visible" });
    await page.tap("#btn-minimap-expand");
    await page.tap("#btn-minimap-toggle");

    await page.tap("#btn-jet-land");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await page.tap("#btn-minimap-toggle");
    await page.tap("#btn-minimap-expand");
    await page.locator("#wl-mm-search").fill("여의도 선착장");
    const dock = page.locator('[data-mm-search-dock="yeouido"]');
    await dock.waitFor({ state: "visible" });
    if (orientation === "landscape") {
      const canvas = page.locator("#wl-minimap-canvas");
      await canvas.scrollIntoViewIfNeeded();
      const bounds = await canvas.boundingBox();
      assert.ok(bounds?.height >= 100 && bounds.width >= 100, "landscape search must leave a usable map canvas");
    }
    await page.screenshot({ path: path.join(outDir, `${orientation}-map-after-landing.png`) });
    await dock.tap();
    const dockDistance = await page.evaluate(() => {
      const { crowd, seoul } = window.__weeklyland;
      const terminal = seoul.hangangBus.stops.find(({ stop }) => stop.id === "yeouido");
      return Math.hypot(crowd.player.position.x - terminal.land.x, crowd.player.position.z - terminal.land.z);
    });
    assert.ok(dockDistance < 1, `map selection must reach the dock, distance: ${dockDistance}`);
    assert.deepEqual(errors, [], `mobile jet errors: ${errors.join("\n")}`);

    return { mobHud, dockDistance, touchBoom: orientation === "portrait", errors: errors.length };
  } finally {
    await context.close();
  }
}

await fs.mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });
try {
  const desktop = await runDesktop(browser);
  const mobile = await runMobile(browser, "portrait", { width: 390, height: 844 });
  const landscape = await runMobile(browser, "landscape", { width: 844, height: 390 });
  const report = { desktop, mobile, landscape };
  await fs.writeFile(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log("[PASS] Sanctuary Jet E2E", JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
