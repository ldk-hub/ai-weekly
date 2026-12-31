import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const origin = `http://127.0.0.1:${Number(process.env.E2E_PREVIEW_PORT || 4174)}`;
const output = process.env.E2E_VISUALS_DIR || ".tmp/sanctuary-visuals-e2e";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });

async function open(contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" || /Shader Error|GL_INVALID|INVALID_OPERATION/.test(msg.text())) errors.push(msg.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !response.url().includes("favicon")) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && route.request().method() === "GET" && !/\.(mp3|ogg|wav)$/i.test(url.pathname)
      ? route.continue() : route.fulfill({ status: 200, body: "" });
  });
  await page.goto(origin + "/sanctuary.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__weeklyland && window.__omGame, null, { timeout: 45000 });
  await page.click("#btn-wl-enter-park");
  return { context, page, errors };
}

async function showFestival(page) {
  await page.press("#sanctuary-canvas", "Escape");
  await page.locator("#btn-wl-firework").click();
  await page.waitForFunction(() => window.__weeklyland.cameraRig.mode === "drone"
    && window.__weeklyland.atmosphere.festivalPhase === "announcing");
  await page.locator("#sanctuary-festival-banner").waitFor({ state: "visible" });
}

const capture = (page, name) => page.screenshot({ path: path.join(output, name + ".png"), timeout: 45000 });

async function desktop() {
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 720 } });
  try {
    await page.waitForFunction(() => window.__omGame.getStats().renderFeatures.sky?.visibleSky === "Day HDRI");
    const light = await page.evaluate(() => {
      const app = window.__weeklyland;
      const sky = app.atmosphere.getSkyState();
      const keyDir = app.lights.dirLight.position.clone().sub(app.lights.dirLight.target.position).normalize();
      return {
        aligned: keyDir.dot(sky.sunDir),
        rotationError: Math.abs(app.scene.backgroundRotation.y - app.scene.environmentRotation.y),
        shadowRadius: app.lights.dirLight.shadow.radius,
      };
    });
    assert.ok(light.aligned > 0.999 && light.rotationError < 1e-7 && light.shadowRadius > 1);

    await showFestival(page);
    await page.waitForFunction(() => {
      const atmo = window.__weeklyland.atmosphere;
      return atmo.festivalMovement === 0 && atmo.festivalTimer > 2.25 && atmo.fireworkShow.heads.geometry.drawRange.count > 160;
    }, null, { timeout: 80000 });
    await capture(page, "01-opening-han-river");

    await page.waitForFunction(() => {
      const atmo = window.__weeklyland.atmosphere;
      return atmo.festivalMovement === 2 && atmo.festivalTimer > 12.35 && atmo.fireworkShow.heads.geometry.drawRange.count > 860;
    }, null, { timeout: 100000 });
    const peak = await page.evaluate(() => {
      const app = window.__weeklyland;
      const { fireworkShow } = app.atmosphere;
      const rf = window.__omGame.getStats().renderFeatures;
      const threads = fireworkShow.trails.geometry;
      const colors = fireworkShow.heads.geometry.getAttribute("aColor").array;
      const used = fireworkShow.heads.geometry.drawRange.count;
      const emissive = colors.subarray(0, used * 3).some((c) => c > 1);
      return {
        heads: used, trailVertices: threads.drawRange.count, emissive,
        bloom: rf.bloom, nightSky: rf.sky?.visibleSky, captures: rf.planarReflectionStats?.captures,
        contrast: app.gradePass.uniforms.uFestival.value,
      };
    });
    assert.ok(peak.emissive && peak.bloom && peak.trailVertices > 1000 && peak.contrast > 0.5);
    assert.equal(peak.nightSky, "Night HDRI sky");
    assert.ok(peak.captures > 5);
    await capture(page, "02-gold-finale");

    await page.click("#btn-wl-night-toggle");
    await page.waitForFunction(() => {
      const app = window.__weeklyland;
      return app.atmosphere.festivalPhase === "idle"
        && app.atmosphere.fireworkShow.heads.geometry.drawRange.count === 0
        && app.skyEnv.getState().visibleSky === "Day HDRI";
    });
    await page.locator("#sanctuary-festival-banner").waitFor({ state: "hidden" });
    await page.press("#sanctuary-canvas", "Backspace");

    const towerViews = [
      ["Lotte World Tower", -0.98, 154, 57, 0.09, "03-lotte-world-tower"],
      ["63 Square", Math.PI - 0.23, 107, 23, 0.14, "04-63-square"],
      ["N Seoul Tower", -0.72, 97, 23, 0.18, "05-namsan-tower"],
      ["Jamsil Olympic Stadium", -0.51, 107, 8, 0.64, "06-jamsil-stadium"],
    ];
    for (const [name, azimuth, distance, height, pitch, screenshot] of towerViews) {
      await page.evaluate(({ name, azimuth, distance, height, pitch }) => {
        const app = window.__weeklyland;
        const landmark = app.seoul.group.getObjectByName(name);
        const rig = app.cameraRig;
        rig.focus.copy(landmark.position);
        rig.focus.y += height;
        rig.targetFocus.copy(rig.focus);
        rig.azimuth = rig.targetAzimuth = azimuth;
        rig.distance = rig.targetDistance = distance;
        rig.pitch = rig.targetPitch = pitch;
      }, { name, azimuth, distance, height, pitch });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await capture(page, screenshot);
    }
    const buildings = await page.evaluate(() => {
      const app = window.__weeklyland;
      const lotte = app.seoul.group.getObjectByName("Lotte World Tower");
      const tower63 = app.seoul.group.getObjectByName("63 Square");
      const glass = tower63.getObjectByName("Continuous tapered gold tower").material;
      const annex = app.seoul.group.getObjectByName("Centre Pompidou Hanwha");
      return {
        lotteBridge: Boolean(lotte.getObjectByName("Seoul Sky bridge")),
        material: Boolean(glass.normalMap?.image && glass.roughnessMap?.image && glass.emissiveMap?.image),
        annex: Boolean(annex.getObjectByName("Opal glass double skin")),
      };
    });
    assert.deepEqual(buildings, { lotteBridge: true, material: true, annex: true });
    assert.deepEqual(errors, []);
    return { light, peak, buildings, errors };
  } finally {
    await context.close();
  }
}

async function mobile() {
  const { context, page, errors } = await open({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  try {
    const menu = page.locator("#btn-wl-menu");
    if (!(await menu.isVisible())) await page.locator("#btn-wl-more").click();
    await menu.tap();
    await page.locator("#btn-wl-firework").tap();
    await page.locator("#sanctuary-festival-banner").waitFor({ state: "visible", timeout: 45000 });
    const layout = await page.evaluate(() => window.__omGame.getHudLayoutMetrics());
    assert.equal(layout.overflowX, 0);
    assert.deepEqual(layout.overlaps, []);
    assert.deepEqual(layout.clipped, []);
    await page.waitForFunction(() => {
      const atmo = window.__weeklyland.atmosphere;
      return atmo.festivalTimer > 2.45 && atmo.fireworkShow.heads.geometry.drawRange.count > 150;
    }, null, { timeout: 85000 });
    const flash = await page.evaluate(() => window.__weeklyland.atmosphere.fireworkShow.flash.intensity);
    assert.equal(flash, 0);
    await capture(page, "07-mobile-festival");
    assert.deepEqual(errors, []);
    return { layout, flash, errors };
  } finally {
    await context.close();
  }
}

try {
  const report = { desktop: await desktop(), mobile: await mobile() };
  await fs.writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
  console.log("[PASS] Sanctuary visuals", JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
