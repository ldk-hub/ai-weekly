#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSubwayTrackSamples } from "../../site/src/pages/weeklyland/SeoulSubwayEngine.js";
import {
  SEOUL_SUBWAY_LINES,
  sampleSeoulRiverCarve,
  getHanRiverCenterZ,
  getClearanceToSeoulRoads,
  isPolygonClearOfRoads,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { buildUnifiedParkWorld, getBiomeWeightsAt, getDominantZoneAt } from "../../site/src/pages/weeklyland/ParkThemeStages.js";
import {
  MISSIONS,
  createDefaultQuestState,
  computeComboReward,
  generateParkCollectibles,
  evaluateMissionProgress,
  computeBoostFactor,
} from "../../site/src/pages/weeklyland/OpenGameCraftEngine.js";
import {
  RAYCITY_CARS,
  SEOUL_JUMP_RAMPS,
  stepRayCityKinematics,
} from "../../site/src/pages/weeklyland/RayCityVehicleEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

const world = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/park_world.json"), "utf8"));

// 1. Validate Pure Seoul Open-World v5 (960m Real Naver/Kakao Scale, ZERO amusement rides!)
assert.equal(world.schemaVersion, 5, "park_world.json must be Seoul schemaVersion 5");
assert.equal(world.parkMeta?.seoulRebuild, true, "park_world.json must have seoulRebuild flag");
assert.equal(world.parkMeta?.seoulScale, 960, "park_world.json must be 960m real Seoul scale");
assert.equal(world.terrain.size, 960, "Terrain size must be 960m");
assert.equal(world.rides.length, 0, "All amusement rides must be removed");
assert.equal(world.coasters.length, 0, "All theme-park coasters must be removed");
assert.ok(world.paths.length >= 16, "Real Seoul street network must be populated (16+ roads)");
const roadWidths = world.paths.map((p) => Number(p.width) || 0);
assert.ok(Math.min(...roadWidths) >= 11, `All Seoul driving roads must be >= 11m wide, got min ${Math.min(...roadWidths)}`);
assert.ok(Math.max(...roadWidths) >= 20, `Main Seoul avenues must be >= 20m wide, got max ${Math.max(...roadWidths)}`);
assert.equal(world.pavilions.length, 4, "AI Weekly 4 archive pavilions must be preserved");
assert.equal(buildUnifiedParkWorld(world).paths.length, world.paths.length, "buildUnifiedParkWorld must be idempotent");

// 1.2 Validate Road-Building Clearance Helpers & Blender Unbranded GLB Assets
assert.ok(getClearanceToSeoulRoads(24, 250) < 0, "Center of Yeouidaero must have negative road clearance");
assert.equal(
  isPolygonClearOfRoads([[20, 246], [28, 246], [28, 254], [20, 254]], 3.0),
  false,
  "Building polygon encroaching on Yeouidaero must be rejected"
);
assert.equal(
  isPolygonClearOfRoads([[72, 186], [82, 186], [82, 196], [72, 196]], 3.0),
  true,
  "Off-road Yeouido building lot must be accepted"
);

const expectedGlbs = [
  "ray-gt.glb",
  "seoul-n.glb",
  "han-v12.glb",
  "seoul-g.glb",
  "taxi-turbo.glb",
  "lod_ray-gt.glb",
  "lod_seoul-n.glb",
  "lod_han-v12.glb",
  "lod_seoul-g.glb",
  "lod_taxi-turbo.glb",
  "seoul-bus.glb",
];
for (const fname of expectedGlbs) {
  const fpath = path.join(rootDir, "site/public/models/cars", fname);
  assert.ok(fs.existsSync(fpath), `Missing Blender GLB car model: ${fname}`);
  const size = fs.statSync(fpath).size;
  assert.ok(size > 40_000, `Blender GLB ${fname} looks too small (${size} bytes)`);
}

// 1.25 Validate OpenGame Photorealistic Asset Pipeline (Poly Haven HDRIs, PBR Ground, Facades, 3D Props & OpenGame Kits)
for (const rel of [
  "site/public/textures/hdri/day_puresky_1k.hdr",
  "site/public/textures/hdri/sunset_puresky_1k.hdr",
  "site/public/textures/hdri/night_urban_1k.hdr",
  "site/public/textures/pbr/asphalt_diff.jpg",
  "site/public/textures/pbr/asphalt_nor.jpg",
  "site/public/textures/pbr/grass_diff.jpg",
  "site/public/textures/pbr/paver_diff.jpg",
  "site/public/textures/facades/facade_glass_blue_diff.jpg",
  "site/public/textures/facades/facade_glass_gold_diff.jpg",
  "site/public/textures/facades/facade_korean_apt_diff.jpg",
  "site/public/textures/facades/facade_granite_office_diff.jpg",
  "site/public/textures/facades/facade_brick_urban_diff.jpg",
  "site/public/textures/facades/facade_hanok_palace_diff.jpg",
  "site/public/textures/facades/facade_luxury_mall_diff.jpg",
  "site/public/models/props/street_lamp_01.glb",
  "site/public/models/props/island_tree_01.glb",
  "site/public/models/props/jacaranda_tree.glb",
  "site/public/models/props/modular_street_seating.glb",
  "site/public/models/props/concrete_road_barrier_02.glb",
  "site/public/models/props/exterior_aircon_unit.glb",
  "site/public/models/opengame/cargo_van.glb",
  "site/public/models/opengame/rescue_speedboat.glb",
  "site/public/models/opengame/checkpoint_gantry.glb",
  "site/public/models/opengame/credit_coin.glb",
  "site/public/models/ASSET_PROVENANCE.json",
]) {
  const full = path.join(rootDir, rel);
  assert.ok(fs.existsSync(full), `Missing OpenGame realistic asset: ${rel}`);
  assert.ok(fs.statSync(full).size > 2_000, `OpenGame asset too small: ${rel}`);
}

// 1.3 Validate Pedestrian Walking Mode Removed from sanctuary.html
const sanctuaryHtml = fs.readFileSync(path.join(rootDir, "site/sanctuary.html"), "utf8");
assert.equal(sanctuaryHtml.includes("btn-wl-enter-walk"), false, "Walking entry button must be removed");
assert.equal(sanctuaryHtml.includes("btn-car-exit"), false, "Exit-to-walk button must be removed");
assert.equal(sanctuaryHtml.includes("btn-wl-drive-toggle"), false, "Walk/drive toggle button must be removed");

// 1.5 Validate Real OpenStreetMap Seoul Static Dataset (seoul_osm_world.json)
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
assert.ok(Array.isArray(osmWorld.buildings) && osmWorld.buildings.length >= 1500, `Expected >= 1500 real OSM Seoul buildings, got ${osmWorld.buildings?.length}`);
for (const b of osmWorld.buildings.slice(0, 100)) {
  assert.ok(Array.isArray(b.p) && b.p.length >= 3, "Each OSM building must have >= 3 polygon vertices");
  assert.ok(Number.isFinite(b.h) && b.h > 2, "Each OSM building must have positive finite height");
}

// 2. Validate Seoul Subway Line 1, Line 5 & Line 9 Express splines, finite frames & real stations
assert.ok(SEOUL_SUBWAY_LINES.length >= 3, "Must define Seoul Subway Lines 1, 5, and 9");
const subwaySummaries = {};
for (const line of SEOUL_SUBWAY_LINES) {
  const sampled = buildSubwayTrackSamples(line, 320);
  assert.ok(sampled, `Subway line ${line.id} failed to sample`);
  assert.equal(sampled.frames.length, 320);
  assert.ok(sampled.totalLength > 600, `Expected subway loop > 600m for ${line.id}, got ${sampled.totalLength}`);
  assert.equal(sampled.stationStops.length, line.stations.length, `All stations must map onto ${line.id}`);
  for (const f of sampled.frames) {
    assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.y) && Number.isFinite(f.pos.z), `NaN pos in ${line.id}`);
    assert.ok(Number.isFinite(f.up.x) && Number.isFinite(f.up.y) && Number.isFinite(f.up.z), `NaN up in ${line.id}`);
  }
  subwaySummaries[line.id] = {
    lineNo: line.lineNo,
    lengthM: Math.round(sampled.totalLength),
    stations: sampled.stationStops.length,
  };
}

// 3. Validate Real Seoul 960m 4-District Geography & Han River / Saetgang / Cheonggyecheon carving
assert.equal(getDominantZoneAt(24, 224).zoneId, "sunlit-meadow", "Yeouido must map to sunlit-meadow");
assert.equal(getDominantZoneAt(-36, -264).zoneId, "alpine-winter", "Jongno/Gwanghwamun must map to alpine-winter");
assert.equal(getDominantZoneAt(106, -78).zoneId, "tropical-lagoon", "Namsan/Han River must map to tropical-lagoon");
assert.equal(getDominantZoneAt(-216, 376).zoneId, "spooky-halloween", "Yeongdeungpo must map to spooky-halloween");

const hanZ0 = getHanRiverCenterZ(0);
assert.ok(sampleSeoulRiverCarve(0, hanZ0) < -2.0, "Han River must carve deep water channel");
assert.ok(sampleSeoulRiverCarve(80, -186) < -1.2, "Cheonggyecheon must carve water channel");
assert.ok(sampleSeoulRiverCarve(24, 224) === 0, "Yeouido center must remain dry land");

const border = getBiomeWeightsAt(0, -160);
const sumW = Object.values(border.weights).reduce((a, b) => a + b, 0);
assert.ok(Math.abs(sumW - 1) < 1e-6, `Biome weights must sum to 1, got ${sumW}`);

// 4. Validate OpenGameCraftEngine pure gameplay logic (24 coins, 4 Seoul emblems, 6 missions)
const collectibles = generateParkCollectibles((x, z) => (x + z) * 0.005);
const coins = collectibles.filter((c) => c.kind === "coin");
const emblems = collectibles.filter((c) => c.kind === "emblem");
assert.equal(coins.length, 24, "Expected 24 star coins across 4 Seoul districts");
assert.equal(emblems.length, 4, "Expected 4 Seoul district emblems");
for (const col of collectibles) {
  assert.ok(Number.isFinite(col.x) && Number.isFinite(col.y) && Number.isFinite(col.z), `NaN collectible ${col.id}`);
}
assert.equal(computeComboReward(100, 1), 100);
assert.equal(computeComboReward(100, 99), 1200, "Combo multiplier must cap at 12x");

let qState = createDefaultQuestState();
qState.boostUsedCount = 1;
qState.visitedRealms = ["sunlit-meadow", "tropical-lagoon", "spooky-halloween", "alpine-winter"];
qState.collectedIds = coins.slice(0, 10).map((c) => c.id);
qState.pavilionOpenedCount = 1;
qState.guestSocialCount = 1;
qState.fireworkCount = 1;
const evalRes = evaluateMissionProgress(qState);
assert.equal(evalRes.newlyCompleted.length, MISSIONS.length, "All 6 Seoul missions should complete");
assert.equal(evalRes.vipJustUnlocked, true, "VIP crown must unlock when all 6 missions finish");
assert.equal(computeBoostFactor(0), 1.0);
assert.ok(computeBoostFactor(1.1) > 1.3 && computeBoostFactor(1.1) <= 1.45, "Active express boost factor bounded");

// 5. Validate RayCity Vehicle Kinematics (Acceleration, Nitro Booster, Car Jump & Mid-Air Double Jump!)
assert.ok(RAYCITY_CARS.length >= 5, "Must define 5 RayCity PBR cars");
assert.ok(SEOUL_JUMP_RAMPS.length >= 8, "Must define 8 Seoul urban jump ramps");
const carState = {
  x: 24, y: 0, z: 268, vy: 0, speed: 0, heading: Math.PI,
  grounded: true, coyoteTimer: 0.12, jumpBufferTimer: 0, jumpsUsed: 0,
  airTime: 0, airFlipTimer: 0, rampCooldown: 0, nitro: 100,
  boosting: false, drifting: false, braking: false,
  driftAngle: 0, steerVisual: 0, bodyRoll: 0, bodyPitch: 0, bounceOffset: 0,
  wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
};
const gt = RAYCITY_CARS[0];
// Accelerate with Nitro Booster for 1.2s
for (let i = 0; i < 40; i++) {
  stepRayCityKinematics(carState, { forward: true, boost: true }, gt, 0.03, { groundY: 0 });
}
assert.ok(carState.kmh >= 200, `Expected nitro top speed >= 200 km/h, got ${carState.kmh}`);
assert.ok(carState.nitro < 100 && carState.nitro > 0, "Nitro must consume cleanly during boost");
assert.ok(["4", "5", "6"].includes(carState.gear), `Expected high gear, got ${carState.gear}`);

// Trigger RayCity Hydraulic Jump + Mid-Air Double Jump!
const j1 = stepRayCityKinematics(carState, { forward: true, jumpPressed: true }, gt, 0.03, { groundY: 0 });
assert.equal(j1.jumped, true, "Car must jump on Space");
assert.equal(carState.grounded, false, "Car must leave ground after jump");
stepRayCityKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
const j2 = stepRayCityKinematics(carState, { forward: true, jumpPressed: true }, gt, 0.03, { groundY: 0 });
assert.equal(j2.doubleJumped, true, "Car must support mid-air double jump");
assert.ok(carState.y > 0.8 && Number.isFinite(carState.y), "Car altitude must be positive & finite");

// Simulate landing back to ground
for (let i = 0; i < 80; i++) {
  stepRayCityKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
}
assert.equal(carState.grounded, true, "Car must land cleanly back on ground");
assert.equal(carState.jumpsUsed, 0, "Jumps must reset on landing");

console.log("[PASS] RayCity Real-OSM PBR Seoul, Subway 1&5&9, Driving/Jump/Nitro & OpenGame craft tests passed:", {
  subwayLines: subwaySummaries,
  osmBuildings: osmWorld.buildings.length,
  rayCityCars: RAYCITY_CARS.length,
  jumpRamps: SEOUL_JUMP_RAMPS.length,
  roads: world.paths.length,
  rides: world.rides.length,
  collectibles: collectibles.length,
  missions: MISSIONS.length,
});
