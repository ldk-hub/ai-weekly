#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const deployed = process.argv.includes("--deployed");
const base = deployed
  ? "https://ldk-hub.github.io/ai-weekly/sanctuary"
  : `http://127.0.0.1:${Number(process.env.E2E_PREVIEW_PORT || 4174)}/sanctuary.html`;
const origin = new URL(base).origin;
const output = process.env.GATE_SHOT_DIR || ".tmp/seoul-realism-e2e";
const featuredIds = ["crimson-sedan", "scarlet-coupe"];
const viewports = [
  { label: "desktop", viewport: { width: 1280, height: 720 } },
  { label: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

async function openScene(browser, profile) {
  const { label, ...options } = profile;
  const context = await browser.newContext(options);
  const page = await context.newPage();
  if (deployed) page.setDefaultTimeout(25000);
  const faults = [], heroRequests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === "GET" && !/\.(mp3|wav|ogg|m4a)$/i.test(url.pathname)) {
      if (featuredIds.some(id => url.pathname.endsWith(`/cars/${id}.glb`))) {
        heroRequests.push(url.pathname.split("/").at(-1).slice(0, -4));
      }
      return route.continue();
    }
    return route.fulfill({ status: 200, body: "" });
  });
  page.on("pageerror", err => faults.push(err.message));
  page.on("response", response => {
    if (response.status() >= 400) faults.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(() => window.__omGame && window.__weeklyland, null, { timeout: 45000 });
  return { label, context, page, faults, heroRequests };
}

async function assertHudFits(page) {
  await page.waitForFunction(() => {
    const m = window.__omGame.getHudLayoutMetrics();
    return m.overflowX === 0 && m.clipped.length === 0 && m.overlaps.length === 0;
  }, null, { timeout: 12000 });
  const kmh = await page.locator("#wl-car-kmh").innerText();
  assert.match(kmh.trim(), /^\d+$/, "HUD should display a numeric speed");
}

async function waitForCar(page, id) {
  await page.waitForFunction(carId => {
    const car = window.__weeklyland.vehicle;
    return car.spec.id === carId && car.isSelectedHeroReady();
  }, id, { timeout: 35000 });
}

async function checkGarage(browser, profile) {
  const { label, context, page, faults, heroRequests } = await openScene(browser, profile);
  const firstCar = featuredIds[0];
  const secondCar = featuredIds[1];
  try {
    const garage = page.locator("#wl-welcome-car-grid");
    assert.equal(await garage.locator("[data-garage-id]").count(), 8, "all six prior cars stay available");
    assert.equal(await garage.locator("[data-garage-id]").first().getAttribute("data-garage-id"), firstCar);
    assert.deepEqual(heroRequests, [], "featured GLBs should not load until selected");
    await garage.locator(`[data-garage-id="${firstCar}"]`).click();
    await waitForCar(page, firstCar);
    await page.click("#btn-wl-enter-park");
    await page.locator("#wl-car-hud").waitFor({ state: "visible" });
    await page.keyboard.down("KeyW");
    try {
      await page.waitForFunction(() => window.__weeklyland.vehicle.getTelemetry().kmh >= 15, null, { timeout: 15000 });
      await assertHudFits(page);
      await page.screenshot({ path: path.join(output, `${label}-drive-day.png`) });
    } finally {
      await page.keyboard.up("KeyW");
    }

    if (profile.isMobile) await page.click("#btn-wl-more");
    await page.click("#btn-wl-menu");
    await page.click(`#wl-menu-garage-grid [data-garage-id="${secondCar}"]`);
    await waitForCar(page, secondCar);
    assert.equal(await page.locator(`#wl-menu-garage-grid [data-garage-id="${secondCar}"]`).getAttribute("aria-pressed"), "true");
    await page.click("#btn-game-menu-close");
    assert.deepEqual(heroRequests, featuredIds, "exactly one GLB request per selected car");

    await page.evaluate(() => window.__weeklyland.atmosphere.setTimeMode("night"));
    await page.waitForFunction(() => window.__weeklyland.atmosphere.getSkyState().isNight);
    await assertHudFits(page);
    await page.screenshot({ path: path.join(output, `${label}-drive-night.png`) });

    await page.evaluate(() => {
      window.__weeklyland.atmosphere.setTimeMode("day");
      window.__weeklyland.atmosphere.setSeasonMode("rain");
    });
    await page.waitForFunction(() => window.__omGame.getStats().rainWetness >= 0.85, null, { timeout: 12000 });
    await assertHudFits(page);
    await page.screenshot({ path: path.join(output, `${label}-drive-rain.png`) });

    if (profile.isMobile) await page.click("#btn-minimap-toggle");
    await page.click("#btn-minimap-expand");
    const map = page.locator("#wl-minimap-dock");
    const rect = await map.boundingBox();
    assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= profile.viewport.width + 1 &&
      rect.y >= 0 && rect.y + rect.height <= profile.viewport.height + 1, "expanded radar fits viewport");
    for (const id of ["cheongwadae", "samcheong", "seosulla"]) {
      assert.ok(await map.locator(`[data-mm-poi="poi-${id}"]`).isVisible());
    }
    await page.locator("#wl-mm-search").fill("청와대");
    assert.equal(await map.locator('[data-mm-search-poi="poi-cheongwadae"]').count(), 1, "the Blue House has one map entry");
    await page.locator("#wl-mm-search").fill("한강버스");
    const ferryResults = map.locator("[data-mm-search-dock]");
    assert.equal(await ferryResults.count(), 7, "all in-map ferry terminals are searchable");
    await page.locator("#wl-mm-search").fill("여의도 선착장");
    assert.equal(await ferryResults.count(), 1);
    await ferryResults.filter({ hasText: "여의도" }).click();
    const arrived = await page.evaluate(() => {
      const { seoul, crowd } = window.__weeklyland;
      const dock = seoul.hangangBus.stops.find(target => target.stop.id === "yeouido");
      const pos = crowd.player.position;
      return Math.hypot(pos.x - dock.land.x, pos.z - dock.land.z);
    });
    assert.ok(arrived < 1, "ferry search jumps to the shore end of the gangway");
    assert.deepEqual(faults, []);
    return { viewport: label, cars: heroRequests, conditions: ["day", "night", "rain"], faults: faults.length };
  } finally {
    await context.close();
  }
}

async function checkWorld(browser) {
  const { context, page, faults } = await openScene(browser, viewports[0]);
  try {
    await page.click('#wl-welcome-modal [data-stage-id="sunlit-meadow"]');
    await page.click("#btn-wl-enter-drone");
    await page.waitForFunction(() => window.__weeklyland.cameraRig.mode === "drone");
    await page.waitForFunction(() => {
      const { seoul, pedestrians } = window.__weeklyland;
      const hasModel = (asset, node) => asset?.nearGroup.getObjectByName(node) && asset.farGroup.getObjectByName(node);
      const cruises = seoul.boats.filter(boat => boat.kind === "cruise");
      const yachts = seoul.boats.filter(boat => boat.kind === "yacht");
      const speedboats = seoul.boats.filter(boat => boat.kind === "speedboat");
      const ferries = seoul.boats.filter(boat => boat.kind === "hangang-bus");
      return cruises.length === 3 && cruises.every(boat => hasModel(boat, "Cruise_Hull")) &&
        yachts.length === 1 && hasModel(yachts[0], "Yacht_Hull") &&
        speedboats.length === 2 && speedboats.every(boat => hasModel(boat, "Speedboat_Hull")) &&
        ferries.length === 2 && ferries.every(boat => hasModel(boat, "Bus_CatamaranHull")) &&
        hasModel(seoul.airliner, "Airliner_Fuselage") &&
        seoul.airliner.nearGroup.getObjectByName("Airliner_FanBlades_Port") &&
        seoul.airliner.nearGroup.getObjectByName("Airliner_CabinWindowPanes") &&
        seoul.loadedHDDistrictIds.has("jongno_bukchon_cheongwadae") &&
        seoul.group.getObjectByName("JongmyoWestWall") && pedestrians.getStats().variantsLoaded;
    }, null, { timeout: 45000 });
    const harbor = await page.evaluate(async () => {
      const app = window.__weeklyland;
      const pedestrians = window.__omGame.getPedestrianStats();
      const first = app.seoul.boats[0]?.mesh.position.clone();
      const planeStart = app.seoul.aircraft[0]?.mesh.position.clone();
      await new Promise(resolve => setTimeout(resolve, 1200));
      const { seoul, terrain } = app;
      const { airliner, hangangBus } = seoul;
      const inYeongdeungpo = p => p.x >= -1899 && p.x <= -1456 && p.z >= -34 && p.z <= 345;
      const planeSamples = airliner.curve.getSpacedPoints(320);
      const airlinerPasses = planeSamples.filter((p, i) => i > 0 && inYeongdeungpo(p) && !inYeongdeungpo(planeSamples[i - 1])).length;
      const ferryLegs = hangangBus.services.flatMap(service => service.legs);
      const ferryClear = ferryLegs.every(({ curve, length }) =>
        curve.getPoints(Math.ceil(length / 2)).every(p => terrain.getHeightAt(p.x, p.z) < terrain.waterLevel - 0.6 &&
          seoul._bridgePiers.every(pier => Math.hypot(p.x - pier.x, p.z - pier.z) >= pier.r + 3.5)));
      const main = seoul.group.getObjectByName("CheongWaDaeMainHall");
      const blueHouseSpots = seoul.interactiveSpots.filter(spot => spot.id === "lm-cheongwadae" || spot.id === "hero-cheongwadae").length;
      const overlappingBlueHouse = Boolean(seoul.group.getObjectByName("HD_Hero_hero-cheongwadae"));
      const palaceWallBlocks = seoul.group.getObjectByName("GyeongbokgungEastWall")?.count ?? 0;
      const jongmyoWallBlocks = seoul.group.getObjectByName("JongmyoWestWall")?.count ?? 0;
      return {
        stage: app.activeStageId,
        boatCount: app.seoul.boats.length,
        firstBoatMoved: first?.distanceTo(app.seoul.boats[0].mesh.position) > 0.5,
        planeCount: app.seoul.aircraft.length,
        aircraftMoved: planeStart?.distanceTo(app.seoul.aircraft[0].mesh.position) > 5,
        aircraftAltitude: app.seoul.aircraft[0]?.mesh.position.y,
        airlinerPasses,
        airlinerLoopSeconds: airliner.curveLen / airliner.speed,
        ferryStops: hangangBus.stops.map(dock => dock.stop.name),
        ferryLegs: ferryLegs.length,
        ferryClear,
        heritage: { main: main?.position.toArray(), blueHouseSpots, overlappingBlueHouse, palaceWallBlocks, jongmyoWallBlocks },
        signals: window.__omGame.getStreetFlowStats(),
        pedestrians: pedestrians.total,
        crosswalkPedestrians: pedestrians.hubCrosswalkCount,
        finiteCoords: pedestrians.finiteCoords,
        trainCount: window.__omGame.getStats().line2Stations,
      };
    });
    assert.equal(harbor.stage, "sunlit-meadow");
    assert.ok(harbor.boatCount === 8 && harbor.firstBoatMoved, "Han River traffic is active");
    assert.ok(harbor.planeCount === 1 && harbor.aircraftMoved && harbor.aircraftAltitude >= 100, "airliner crosses the skyline");
    assert.equal(harbor.airlinerPasses, 1);
    assert.ok(harbor.airlinerLoopSeconds >= 35 && harbor.airlinerLoopSeconds <= 55);
    assert.deepEqual(harbor.ferryStops, ["망원", "여의도", "압구정", "옥수", "서울숲", "뚝섬", "잠실"]);
    assert.equal(harbor.ferryLegs, 14);
    assert.equal(harbor.ferryClear, true);
    assert.deepEqual([harbor.heritage.main[0], harbor.heritage.main[2]], [-444.3, -1345.8]);
    assert.equal(harbor.heritage.blueHouseSpots, 1, "streaming the district preserves a single Blue House");
    assert.equal(harbor.heritage.overlappingBlueHouse, false);
    assert.ok(harbor.heritage.palaceWallBlocks > 400 && harbor.heritage.jongmyoWallBlocks > 650);
    assert.equal(harbor.signals.intersections.length, 3);
    assert.equal(harbor.signals.crosswalkCount, 12);
    assert.equal(harbor.pedestrians, 160);
    assert.equal(harbor.crosswalkPedestrians, 12);
    assert.equal(harbor.finiteCoords, true);
    assert.equal(harbor.trainCount, 43);
    await page.screenshot({ path: path.join(output, "desktop-yeouido-drone.png") });
    assert.deepEqual(faults, []);
    return harbor;
  } finally {
    await context.close();
  }
}

await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-webgl"] });
try {
  const cars = [];
  for (const profile of viewports) cars.push(await checkGarage(browser, profile));
  const world = await checkWorld(browser);
  const report = { deployed, cars, world };
  await fs.writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
  console.log("[PASS] Seoul realism E2E", JSON.stringify(report));
} finally {
  await browser.close();
}
