#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = `http://127.0.0.1:${Number(process.env.E2E_PREVIEW_PORT || 4174)}/sanctuary.html`;
const origin = new URL(base).origin;
const outDir = process.env.E2E_10FX_DIR || ".tmp/sanctuary-10fx-e2e";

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
    if (url.origin === origin && req.method() === "GET" && !/\.(mp3|wav|ogg|m4a)$/i.test(url.pathname)) {
      return route.continue();
    }
    return route.fulfill({ status: 200, body: "" });
  });
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(() => window.__omGame && window.__weeklyland, null, { timeout: 45000 });
  return { context, page, errors };
}

async function waitFrames(page, count = 6) {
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

async function runDesktop() {
  const { context, page, errors } = await openScene(browser, { viewport: { width: 1280, height: 720 } });
  try {
    await page.click("#btn-wl-enter-park");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await waitFrames(page, 18);

    // 1. 낮 강남 하이폴리·PBR·God-ray
    const dayStats = await page.evaluate(() => window.__omGame.getStats());
    const dayHud = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    assert.equal(dayHud.overflowX, 0, "desktop day overflowX must be 0");
    assert.equal(dayHud.clipped.length, 0, `desktop day clipped: ${JSON.stringify(dayHud.clipped)}`);
    assert.equal(dayHud.overlaps.length, 0, `desktop day overlaps: ${JSON.stringify(dayHud.overlaps)}`);
    await page.screenshot({ path: path.join(outDir, "01-desktop-day-gangnam.png") });

    // 1b. 맑은 낮 태양 화면 내 God-ray 실제 패스 활성화/intensity 검증
    await page.evaluate(() => {
      const app = window.__weeklyland;
      const sky = app.atmosphere.getSkyState();
      const d = sky.sunDir;
      app.toggleDriveMode?.(false, { silent: true });
      app.cameraRig.setMode("drone");
      app.cameraRig.camera.position.set(0, 80, 0);
      app.cameraRig.focus.set(d.x * 200, 80 + d.y * 200, d.z * 200);
      app.cameraRig.targetFocus.copy(app.cameraRig.focus);
      app.cameraRig.distance = 220;
      app.cameraRig.targetDistance = 220;
      const horiz = Math.max(0.001, Math.hypot(d.x, d.z));
      app.cameraRig.pitch = -Math.atan2(d.y, horiz);
      app.cameraRig.targetPitch = app.cameraRig.pitch;
      app.cameraRig.azimuth = Math.atan2(-d.x, -d.z);
      app.cameraRig.targetAzimuth = app.cameraRig.azimuth;
    });
    await waitFrames(page, 8);
    const sunRayRf = await page.evaluate(() => window.__omGame.getStats().renderFeatures);
    assert.equal(sunRayRf.godRayPassEnabled, true, `day sun-in-view godRayPassEnabled must be true: ${JSON.stringify(sunRayRf)}`);
    assert.ok(sunRayRf.godRayIntensity > 0, `day sun-in-view godRayIntensity > 0: ${JSON.stringify(sunRayRf)}`);
    await page.evaluate(() => {
      window.__weeklyland.toggleDriveMode?.(true, { silent: true });
    });
    await waitFrames(page, 6);

    // 2. 원클릭 야간 프리뷰 버튼(#btn-wl-night-toggle) 클릭 -> Night HDRI 활성화 확인 + 고속 주행(모션블러·파티클·볼류메트릭)
    await page.click("#btn-wl-night-toggle");
    await page.waitForFunction(() => window.__weeklyland.atmosphere.getTimeKey() === "night", null, { timeout: 10000 });
    await page.waitForFunction(() => window.__omGame.getStats().renderFeatures.nightHdriActive === true, null, { timeout: 20000 });
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForFunction(() => window.__weeklyland.vehicle.getTelemetry().kmh >= 85, null, { timeout: 15000 });
    await waitFrames(page, 10);
    const nightDriveStats = await page.evaluate(() => window.__omGame.getStats());
    await page.screenshot({ path: path.join(outDir, "02-desktop-night-drive-fast.png") });
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");

    // 3. 한강·잠실/여의도 수면 실시간 평면 반사 + 야간 스카이 서치라이트 + 선박 물보라 (드라이브 HUD 정상 숨김)
    await page.evaluate(() => {
      const app = window.__weeklyland;
      app.toggleDriveMode?.(false, { silent: true });
      app.cameraRig.setMode("drone");
      app.cameraRig.camera.position.set(-1010, 26, -240);
      app.cameraRig.focus.set(-1054, 18, 120);
      app.cameraRig.targetFocus.set(-1054, 18, 120);
      app.cameraRig.distance = 220;
      app.cameraRig.targetDistance = 220;
      app.cameraRig.pitch = 0.14;
      app.cameraRig.targetPitch = 0.14;
      app.cameraRig.azimuth = 0.12;
      app.cameraRig.targetAzimuth = 0.12;
    });
    await waitFrames(page, 18);
    const riverStats = await page.evaluate(() => window.__omGame.getStats());
    await page.screenshot({ path: path.join(outDir, "03-desktop-night-hanriver-reflection.png") });

    // 4. 야간 우천 젖은 도로 반사 스트릭 + 바퀴 물보라 + 볼류메트릭 콘
    await page.evaluate(() => {
      const app = window.__weeklyland;
      app.toggleDriveMode?.(true, { silent: true });
      app.atmosphere.setTimeMode("night");
      app.atmosphere.setSeasonMode("rain");
    });
    await page.waitForFunction(() => window.__omGame.getStats().rainWetness >= 0.85, null, { timeout: 15000 });
    await page.keyboard.down("KeyW");
    await page.waitForFunction(() => window.__weeklyland.vehicle.getTelemetry().kmh >= 35, null, { timeout: 15000 });
    await waitFrames(page, 10);
    const rainStats = await page.evaluate(() => window.__omGame.getStats());
    await page.screenshot({ path: path.join(outDir, "04-desktop-rain-night.png") });
    await page.keyboard.up("KeyW");

    // 5. Perf 패널 세로 클리핑 확인 + High / Balanced / Low 프리셋 및 Low 개별 체크박스 복원 검증
    await page.click("#btn-wl-menu");
    await page.click("#btn-wl-perf");
    await waitFrames(page, 6);
    const perfCheck = await page.evaluate(() => {
      const p = document.getElementById("wl-perf-panel");
      const r = p.getBoundingClientRect();
      return {
        visible: !p.hidden && r.height > 100,
        bottomClipped: r.bottom > window.innerHeight + 1,
        rightClipped: r.right > window.innerWidth + 1,
        scrollHeight: p.scrollHeight,
        clientHeight: p.clientHeight,
      };
    });
    assert.ok(perfCheck.visible && !perfCheck.bottomClipped && !perfCheck.rightClipped, `perf panel clipped: ${JSON.stringify(perfCheck)}`);

    await page.click('[data-perf-preset="balanced"]');
    await waitFrames(page, 6);
    const balRf = await page.evaluate(() => window.__omGame.getStats().renderFeatures);
    assert.equal(balRf.preset, "balanced");
    assert.equal(balRf.planarReflections, true);

    await page.click('[data-perf-preset="low"]');
    await waitFrames(page, 6);
    const lowRf = await page.evaluate(() => window.__omGame.getStats().renderFeatures);
    assert.equal(lowRf.preset, "low");
    assert.equal(lowRf.planarReflections, false);
    assert.equal(lowRf.volumetricLight, false);
    assert.equal(lowRf.motionBlur, false);

    // P1 #6: Low 프리셋에서도 개별 체크박스 토글 시 즉시 활성화되는지 검증
    await page.click("#opt-perf-reflections");
    await page.click("#opt-perf-volumetric");
    await page.click("#opt-perf-motionblur");
    await waitFrames(page, 6);
    const lowToggledRf = await page.evaluate(() => window.__omGame.getStats().renderFeatures);
    assert.equal(lowToggledRf.planarReflections, true, "Low preset manual reflection toggle failed");
    assert.equal(lowToggledRf.volumetricLight, true, "Low preset manual volumetric toggle failed");
    assert.equal(lowToggledRf.motionBlur, true, "Low preset manual motionBlur toggle failed");

    await page.click('[data-perf-preset="high"]');
    await waitFrames(page, 6);

    // 10FX 전체 활성 검증
    assert.equal(nightDriveStats.renderFeatures.nightHdriActive, true, "night HDRI must be active");
    assert.equal(nightDriveStats.renderFeatures.planarReflections, true, "planar reflections must be active");
    assert.equal(nightDriveStats.renderFeatures.volumetricLight, true, "volumetric light must be active");
    assert.equal(nightDriveStats.renderFeatures.godRays, true, "god rays must be active");
    assert.equal(nightDriveStats.renderFeatures.motionBlur, true, "motion blur must be active");
    assert.equal(nightDriveStats.renderFeatures.motionBlurPassEnabled, true, `nightDrive motionBlurPassEnabled must be true: ${JSON.stringify(nightDriveStats.renderFeatures)}`);
    assert.ok(nightDriveStats.renderFeatures.motionBlurStrength > 0, `nightDrive motionBlurStrength > 0: ${JSON.stringify(nightDriveStats.renderFeatures)}`);
    assert.equal(nightDriveStats.renderFeatures.gpuParticles, true, "GPU particles must be active");
    assert.ok(nightDriveStats.renderFeatures.instancedBridgeBatches >= 4, "bridge instanced batches >= 4");
    assert.ok(nightDriveStats.renderFeatures.instancedLampCones > 0, "streetlamp volumetric cones > 0");
    assert.ok(nightDriveStats.renderFeatures.instancedNeonSigns > 0, "korean neon signs > 0");

    // BFCache pagehide(persisted: true) -> pageshow(persisted: true) 생존 및 루프 복귀 검증
    const bfcache = await page.evaluate(() => {
      const app = window.__weeklyland;
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      const hiddenState = {
        disposed: Boolean(app._disposed),
        paused: Boolean(app._pausedForBFCache),
        rafId: Number(app._rafId || 0),
      };
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      return { hiddenState };
    });
    await waitFrames(page, 6);
    const bfcacheAfter = await page.evaluate(() => {
      const app = window.__weeklyland;
      return {
        disposed: Boolean(app._disposed),
        paused: Boolean(app._pausedForBFCache),
        rafId: Number(app._rafId || 0),
      };
    });
    assert.equal(bfcache.hiddenState.disposed, false, "BFCache pagehide must not dispose scene");
    assert.equal(bfcache.hiddenState.paused, true, "BFCache pagehide must pause loop");
    assert.equal(bfcache.hiddenState.rafId, 0, "BFCache pagehide must cancel rAF");
    assert.equal(bfcacheAfter.disposed, false, "BFCache pageshow must remain alive");
    assert.equal(bfcacheAfter.paused, false, "BFCache pageshow must clear pause flag");
    assert.ok(bfcacheAfter.rafId !== 0, "BFCache pageshow must restart rAF loop");

    assert.deepEqual(errors, [], `desktop errors: ${errors.join("\n")}`);

    return {
      day: { fps: dayStats.fps, drawCalls: dayStats.drawCalls, triangles: dayStats.triangles },
      sunRayRf: { godRayPassEnabled: sunRayRf.godRayPassEnabled, godRayIntensity: sunRayRf.godRayIntensity },
      nightDrive: {
        fps: nightDriveStats.fps,
        drawCalls: nightDriveStats.drawCalls,
        triangles: nightDriveStats.triangles,
        renderFeatures: nightDriveStats.renderFeatures,
      },
      river: { fps: riverStats.fps, drawCalls: riverStats.drawCalls, triangles: riverStats.triangles },
      rain: { fps: rainStats.fps, drawCalls: rainStats.drawCalls, rainWetness: rainStats.rainWetness },
      perfCheck,
      bfcache: { hiddenState: bfcache.hiddenState, restoredState: bfcacheAfter },
    };
  } finally {
    await context.close();
  }
}

async function runMobile() {
  const { context, page, errors } = await openScene(browser, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.click("#btn-wl-enter-park");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await waitFrames(page, 12);

    // P1 #12: 모바일(390×844)에서도 더보기 열지 않고 #btn-wl-night-toggle 상시 노출 & 클릭 가능 확인
    const nightBtnVisible = await page.locator("#btn-wl-night-toggle").isVisible();
    assert.equal(nightBtnVisible, true, "mobile night toggle button must be always visible");
    await page.click("#btn-wl-night-toggle");
    await page.waitForFunction(() => window.__weeklyland.atmosphere.getTimeKey() === "night", null, { timeout: 10000 });
    await waitFrames(page, 14);

    // P1 #2: 모바일(390×844) 권역 배너 + 축제 배너 + 상호작용 프롬프트 동시 노출 무중첩 검증
    await page.evaluate(() => {
      const z = document.getElementById("wl-zone-banner");
      const f = document.getElementById("sanctuary-festival-banner");
      const p = document.getElementById("wl-interact-prompt");
      if (z) { z.hidden = false; z.classList.add("is-showing"); }
      if (f) f.hidden = false;
      if (p) p.hidden = false;
    });
    await waitFrames(page, 4);
    const mobSimultaneousHud = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    assert.equal(mobSimultaneousHud.overflowX, 0, "mobile simultaneous overflowX must be 0");
    assert.equal(mobSimultaneousHud.clipped.length, 0, `mobile simultaneous clipped: ${JSON.stringify(mobSimultaneousHud.clipped)}`);
    assert.equal(mobSimultaneousHud.overlaps.length, 0, `mobile simultaneous overlaps: ${JSON.stringify(mobSimultaneousHud.overlaps)}`);
    await page.evaluate(() => {
      const p = document.getElementById("wl-interact-prompt");
      if (p) p.hidden = true;
    });
    await waitFrames(page, 2);

    const mobHud = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    assert.equal(mobHud.overflowX, 0, "mobile overflowX must be 0");
    assert.equal(mobHud.clipped.length, 0, `mobile clipped: ${JSON.stringify(mobHud.clipped)}`);
    assert.equal(mobHud.overlaps.length, 0, `mobile overlaps: ${JSON.stringify(mobHud.overlaps)}`);
    await page.screenshot({ path: path.join(outDir, "05-mobile-night-hud.png") });
    assert.deepEqual(errors, [], `mobile errors: ${errors.join("\n")}`);
    return { mobHud, mobSimultaneousHud, errors: errors.length };
  } finally {
    await context.close();
  }
}

await fs.mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });
try {
  const desktop = await runDesktop();
  const mobile = await runMobile();
  const report = { desktop, mobile };
  await fs.writeFile(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log("[PASS] Sanctuary 10FX E2E", JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
