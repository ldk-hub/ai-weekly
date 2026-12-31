import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const deployed = process.argv.includes("--deployed");
const url = new URL(deployed
  ? "https://ldk-hub.github.io/ai-weekly/sanctuary"
  : `http://127.0.0.1:${Number(process.env.E2E_PREVIEW_PORT || 4174)}/sanctuary.html`);
const output = process.env.E2E_FESTIVAL_FLIGHT_DIR || ".tmp/sanctuary-festival-flight";
const ready = (page, predicate) => page.waitForFunction(predicate, null, { timeout: 75000 });

async function waitForFinale(page) {
  await ready(page, () => {
    const app = window.__weeklyland;
    return app.jet.festivalFlight && app.atmosphere.festivalMovement === 2 && app.atmosphere.festivalTimer >= 12.45;
  });
  const frame = await page.evaluate(() => {
    const app = window.__weeklyland;
    const camera = app.cameraRig.camera;
    const jet = app.jet.state;
    const bursts = app.atmosphere.fireworkShow.heads.geometry;
    const point = camera.position.clone();
    const plane = point.set(jet.x, jet.y, jet.z).project(camera).toArray();
    const visible = (x, y, z, margin) => Math.abs(x) < margin && Math.abs(y) < margin && z > -1 && z < 1;
    const spec = app.jet.spec;
    const world = app.jet.getTelemetry().rootMatrixWorld;
    const hullVisible = [[0, 0, spec.lengthU / 2], [0, 0, -spec.lengthU / 2],
      [spec.spanU / 2, 0, spec.wingtipZ], [-spec.spanU / 2, 0, spec.wingtipZ]].every(([x, y, z]) => {
      point.set(x, y, z).applyMatrix4(world).project(camera);
      return visible(point.x, point.y, point.z, 0.98);
    });
    let visibleEmbers = 0;
    for (let i = 0; i < bursts.drawRange.count; i += 9) {
      point.fromBufferAttribute(bursts.attributes.position, i).project(camera);
      if (visible(point.x, point.y, point.z, 0.92)) visibleEmbers++;
    }
    const reflections = app.terrain.getReflectionStats();
    return {
      planeVisible: visible(...plane, 0.8) && hullVisible, plane,
      visibleEmbers, courseProgress: app.jet.festivalFlight.progress, x: jet.x, y: jet.y,
      reflectionCaptures: reflections.captures, bloom: app.bloomPass.enabled,
      layout: app.getHudLayoutMetrics(),
    };
  });
  assert.ok(frame.planeVisible && frame.visibleEmbers > 35, JSON.stringify(frame));
  assert.ok(frame.courseProgress > 0.64 && frame.y > 50 && frame.reflectionCaptures > 0 && frame.bloom);
  assert.equal(frame.layout.overflowX, 0);
  assert.deepEqual(frame.layout.overlaps, []);
  assert.deepEqual(frame.layout.clipped, []);
  return frame;
}

async function run(browser, mobile) {
  const name = mobile ? "mobile" : "desktop";
  const context = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" }
    : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" || /Shader Error|GL_INVALID|INVALID_OPERATION/.test(msg.text())) errors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("favicon")) errors.push(`${res.status()} ${res.url()}`);
  });
  try {
    await page.route("**/*", (route) => {
      const req = route.request();
      const requestUrl = new URL(req.url());
      return requestUrl.origin === url.origin && req.method() === "GET" && !/\.(mp3|og[gv]|wav|m4a)$/i.test(requestUrl.pathname)
        ? route.continue() : route.fulfill({ status: 200, body: "" });
    });
    assert.equal((await page.goto(url.href, { waitUntil: "domcontentloaded" })).status(), 200);
    await ready(page, () => Boolean(window.__weeklyland?.jet && window.__omGame));
    await page.locator("#btn-wl-enter-park").click();
    if (mobile) {
      await page.locator("#btn-wl-jet").tap();
      await page.locator("#btn-jet-festival-flight").tap();
    } else {
      await page.locator("#btn-wl-menu").click();
      await page.locator("#btn-wl-firework-flight").click();
    }
    await page.locator("#btn-jet-festival-flight[aria-pressed=true]").waitFor({ state: "visible" });
    const startX = await page.evaluate(() => window.__weeklyland.jet.state.x);
    const finale = await waitForFinale(page);
    assert.ok(finale.x > startX + 200);
    await page.screenshot({ path: path.join(output, `${name}-han-river-finale.png`) });

    if (mobile) {
      await page.locator("#btn-jet-festival-flight").tap();
    } else {
      await ready(page, () => window.__weeklyland.jet.active && !window.__weeklyland.jet.festivalFlight);
      await page.locator("#btn-jet-festival-flight").click();
      await ready(page, () => Boolean(window.__weeklyland.jet.festivalFlight));
      await page.keyboard.down("KeyD");
      try {
        await ready(page, () => !window.__weeklyland.jet.festivalFlight);
      } finally {
        await page.keyboard.up("KeyD");
      }
    }
    await ready(page, () => window.__weeklyland.jet.active && !window.__weeklyland.jet.festivalFlight);
    await page.locator("#btn-jet-land").click();
    await ready(page, () => !window.__weeklyland.jet.active && window.__weeklyland.vehicle.active);
    assert.deepEqual(errors, []);
    return { startX, finale, landed: true, errors };
  } finally {
    await context.close();
  }
}

await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });
try {
  const report = { url: url.href, desktop: await run(browser, false), mobile: await run(browser, true) };
  await fs.writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
  console.log("[PASS] Festival flight", JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
