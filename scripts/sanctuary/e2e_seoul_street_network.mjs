#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const url = process.env.E2E_SANCTUARY_URL || "http://127.0.0.1:4174/sanctuary.html";
const origin = new URL(url).origin;
const outDir = process.env.E2E_STREETS_DIR || ".tmp/seoul-streets-e2e";
const runtimeErrors = [];
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });
await fs.mkdir(outDir, { recursive: true });

async function openGame(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (line) => {
    if (/WebGLProgram: Shader Error|GL_INVALID|INVALID_OPERATION|Compile Error/i.test(line.text())) {
      runtimeErrors.push(line.text());
    }
  });
  await page.route("**/*", (route) => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin === origin && request.method() === "GET"
      && !/\.(aac|flac|m4a|mp3|mp4|oga|ogg|ogv|opus|wav|webm)$/i.test(target.pathname)) {
      return route.continue();
    }
    return route.fulfill({ status: 200, body: "" });
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__weeklyland?.vehicle, null, { timeout: 75000 });
  await page.evaluate(() => window.__weeklyland.applyPerfPreset("low"));
  return { page, context };
}

async function walkAcrossBridgeSidewalk(page) {
  // Place the player on the pavement once, then use the real movement controls.
  const initial = await page.evaluate(() => {
    const app = window.__weeklyland;
    const bridge = app.terrain.getResolvedBridges().find(({ id }) => id === "bridge-mapo");
    const s = bridge.deckStart + 18;
    const offset = bridge.width * 0.5 + 0.25;
    const x = bridge.x1 + bridge.ux * s + bridge.uz * offset;
    const z = bridge.z1 + bridge.uz * s - bridge.ux * offset;
    app.teleportTo(x, z);
    app.cameraRig.targetAzimuth = bridge.yaw + Math.PI;
    app.cameraRig.azimuth = app.cameraRig.targetAzimuth;
    return { x, z, y: app.crowd.player.position.y };
  });
  await page.keyboard.down("w");
  let walked;
  try {
    const moved = await page.waitForFunction(({ x, z }) => {
      const app = window.__weeklyland;
      const p = app.crowd.player;
      const distance = Math.hypot(p.position.x - x, p.position.z - z);
      if (distance < 4) return false;
      const bridge = app.terrain.getResolvedBridges().find(({ id }) => id === "bridge-mapo");
      const lat = Math.abs((p.position.x - bridge.x1) * bridge.uz - (p.position.z - bridge.z1) * bridge.ux);
      return { distance, y: p.position.y, lat, edge: bridge.width * 0.5, visible: p.root.visible, activeCar: app.vehicle.active };
    }, initial, { timeout: 70000 });
    walked = await moved.jsonValue();
  } finally {
    await page.keyboard.up("w");
  }
  assert.equal(walked.visible, true);
  assert.equal(walked.activeCar, false);
  assert.ok(walked.lat > walked.edge && walked.lat < walked.edge + 0.60, JSON.stringify(walked));
  assert.ok(Math.abs(walked.y - initial.y) < 0.16, `sidewalk elevation changed abruptly: ${JSON.stringify(walked)}`);
  await page.screenshot({ path: path.join(outDir, "01-mapo-sidewalk.png"), timeout: 30000 });
  return walked;
}

async function walkThroughWestJongno(page) {
  const start = await page.evaluate(async () => {
    const app = window.__weeklyland;
    await app._hdStreamPromise;
    const files = await fetch("data/hd/jongno_bukchon_cheongwadae.json").then((result) => result.json());
    const street = files.roads.find(({ id }) => id === 180204326);
    const segments = street.pts.slice(1).map(([bx, bz], i) => {
      const [ax, az] = street.pts[i];
      return { ax, az, dx: bx - ax, dz: bz - az, length: Math.hypot(bx - ax, bz - az) };
    }).sort((a, b) => b.length - a.length);
    const { ax, az, dx, dz, length } = segments[0];
    const offset = street.w * 0.5 + 0.24;
    const ux = dx / length;
    const uz = dz / length;
    const x = ax + dx * 0.28 + uz * offset;
    const z = az + dz * 0.28 - ux * offset;
    app.teleportTo(x, z);
    app.cameraRig.targetAzimuth = Math.atan2(ux, uz) + Math.PI;
    app.cameraRig.azimuth = app.cameraRig.targetAzimuth;
    return { x, z, ux, uz, street: street.name };
  });
  await page.keyboard.down("w");
  try {
    const traveled = await page.waitForFunction(({ x, z, ux, uz }) => {
      const app = window.__weeklyland;
      const p = app.crowd.player.position;
      const distance = (p.x - x) * ux + (p.z - z) * uz;
      return distance >= 3 ? { distance, y: p.y, camera: app.cameraRig.mode } : false;
    }, start, { timeout: 45000 });
    const walk = await traveled.jsonValue();
    assert.equal(walk.camera, "guest_third");
    await page.keyboard.up("w");
    await page.locator("#wl-zone-banner").waitFor({ state: "hidden", timeout: 15000 });
    await page.screenshot({ path: path.join(outDir, "00-pilundaero-sidewalk.png"), timeout: 20000 });
    return { street: start.street, ...walk };
  } finally {
    await page.keyboard.up("w");
  }
}

async function driveAcrossBridge(page) {
  await page.keyboard.press("b");
  await page.waitForFunction(() => window.__weeklyland?.vehicle.active);
  const setup = await page.evaluate(() => {
    const app = window.__weeklyland;
    const bridge = app.terrain.getResolvedBridges().find(({ id }) => id === "bridge-mapo");
    const s = bridge.rampStart - 0.7;
    app.teleportTo(bridge.x1 + bridge.ux * s, bridge.z1 + bridge.uz * s);
    app.vehicle.teleportTo(bridge.x1 + bridge.ux * s, bridge.z1 + bridge.uz * s, bridge.yaw);
    return { start: s, end: bridge.rampEnd, accessCount: app.seoul.bridgeAccess.length };
  });
  assert.equal(setup.accessCount, 34, "each of the 17 road bridges must have a merge on both banks");
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(() => {
      const app = window.__weeklyland;
      const v = app.vehicle.state;
      const b = app.terrain.getResolvedBridges().find(({ id }) => id === "bridge-mapo");
      return !v.inWater && v.y > b.deckY && (v.x - b.x1) * b.ux + (v.z - b.z1) * b.uz > b.deckStart;
    }, null, { timeout: 100000 });
    await page.screenshot({ path: path.join(outDir, "02-mapo-drive.png"), timeout: 30000 });
    const crossed = await page.waitForFunction(() => {
      const app = window.__weeklyland;
      const v = app.vehicle.state;
      const b = app.terrain.getResolvedBridges().find(({ id }) => id === "bridge-mapo");
      const s = (v.x - b.x1) * b.ux + (v.z - b.z1) * b.uz;
      if (s < b.rampEnd + 2 || v.inWater) return false;
      return { s, y: v.y, kmh: v.kmh, inWater: v.inWater };
    }, null, { timeout: 125000 });
    return { ...setup, ...await crossed.jsonValue() };
  } catch (error) {
    const current = await page.evaluate(() => {
      const app = window.__weeklyland;
      const { x, y, z, heading, kmh, speed, inWater } = app.vehicle.state;
      return { x, y, z, heading, kmh, speed, inWater, driving: app.keys.forward, renderFps: app._fps, collided: app.vehicle._collidedThisFrame };
    });
    await page.screenshot({ path: path.join(outDir, "drive-failure.png"), timeout: 15000 });
    throw new Error(`Mapo traverse stopped at ${JSON.stringify(current)}`, { cause: error });
  } finally {
    await page.keyboard.up("w");
  }
}

async function inspectRiverAndRailClearances(page) {
  return page.evaluate(() => {
    const { terrain, seoul, subway } = window.__weeklyland;
    const banpo = terrain.getResolvedBridges().find(({ id }) => id === "bridge-banpo");
    const sampleLowerDeck = (s) => terrain.getBridgeDeckHeightAt(
      banpo.x1 + s * banpo.ux, banpo.z1 + s * banpo.uz, 0.15, banpo.deckY - 0.1
    ) - terrain.waterLevel;
    const bridgeOpening = sampleLowerDeck(banpo.navigation.center) - 0.42;
    const bankDeck = sampleLowerDeck(banpo.deckStart + 5);
    const coordinates = (point) => {
      const x = point.x - banpo.x1;
      const z = point.z - banpo.z1;
      return { longitudinal: x * banpo.ux + z * banpo.uz, lateral: x * banpo.uz - z * banpo.ux };
    };
    const boatCrossings = [];
    for (const boat of seoul.boats) {
      if (boat.kind === "speedboat") continue;
      for (const curve of boat.service ? boat.service.legs.map((leg) => leg.curve) : [boat.curve]) {
        let previous = coordinates(curve.getPointAt(0));
        const samples = Math.max(45, Math.ceil(curve.getLength() / 5));
        for (let i = 1; i <= samples; i++) {
          const next = coordinates(curve.getPointAt(i / samples));
          if (Math.sign(previous.lateral) !== Math.sign(next.lateral)) {
            const t = previous.lateral / (previous.lateral - next.lateral);
            const s = previous.longitudinal + (next.longitudinal - previous.longitudinal) * t;
            if (s >= banpo.deckStart && s <= banpo.deckEnd) {
              boatCrossings.push({ vessel: boat.kind, clearance: sampleLowerDeck(s) - 0.42 });
            }
          }
          previous = next;
        }
      }
    }
    let portalColumns = 0;
    let minimumPortalSideClearance = Infinity;
    subway.group.traverse((mesh) => {
      if (mesh.name !== "SubwayPortalColumns") return;
      const matrix = mesh.matrix.clone();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const p = matrix.elements;
        minimumPortalSideClearance = Math.min(minimumPortalSideClearance, terrain.streetIndex.clearance(p[12], p[14]));
        portalColumns++;
      }
    });
    return { bridgeOpening, bankDeck, boatCrossings, portalColumns, minimumPortalSideClearance };
  });
}

try {
  const desktop = await openGame({ viewport: { width: 1180, height: 700 } });
  await desktop.page.locator("#btn-wl-enter-walk").click();
  await desktop.page.waitForFunction(() => window.__weeklyland.cameraRig.mode === "guest_third");
  const cityWalk = await walkThroughWestJongno(desktop.page);
  const walk = await walkAcrossBridgeSidewalk(desktop.page);
  const car = await driveAcrossBridge(desktop.page);
  const clearance = await inspectRiverAndRailClearances(desktop.page);
  assert.ok(clearance.bridgeOpening >= 5.1 && clearance.bankDeck < 2, JSON.stringify(clearance));
  assert.ok(clearance.boatCrossings.some(({ vessel }) => vessel === "cruise"));
  assert.ok(clearance.boatCrossings.every(({ clearance: air }) => air >= 4.85), JSON.stringify(clearance));
  assert.ok(clearance.portalColumns > 0 && clearance.minimumPortalSideClearance > 1.34, JSON.stringify(clearance));
  await desktop.context.close();

  const mobile = await openGame({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.page.locator("#btn-wl-enter-walk").tap();
  await mobile.page.waitForFunction(() => window.__weeklyland.cameraRig.mode === "guest_third");
  const hud = await mobile.page.evaluate(() => window.__weeklyland.getHudLayoutMetrics());
  assert.equal(hud.overflowX, 0);
  assert.deepEqual(hud.overlaps, []);
  assert.deepEqual(hud.clipped, []);
  await mobile.page.locator("#btn-mob-resume-car").tap();
  await mobile.page.waitForFunction(() => window.__weeklyland.vehicle.active);
  await mobile.context.close();

  assert.deepEqual(runtimeErrors, []);
  const report = { cityWalk, walk, car, clearance, mobile: hud, runtimeErrors };
  await fs.writeFile(path.join(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("[PASS] Seoul street network", report);
} finally {
  await browser.close();
}
