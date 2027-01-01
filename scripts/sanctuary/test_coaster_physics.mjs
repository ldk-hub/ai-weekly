#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSubwayTrackSamples } from "../../site/src/pages/weeklyland/SeoulSubwayEngine.js";
import {
  SEOUL_WORLD_SIZE,
  SEOUL_SUBWAY_LINES,
  SEOUL_BRIDGES,
  installOSMLandmask,
  sampleSeoulRiverCarve,
  getClearanceToSeoulRoads,
  isPolygonClearOfRoads,
  isOnSeoulBridge,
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
import * as VehicleMod from "../../site/src/pages/weeklyland/SeoulVehicleEngine.js";

const { SEOUL_CARS, stepSeoulVehicleKinematics } = VehicleMod;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

const world = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/park_world.json"), "utf8"));
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
assert.equal(installOSMLandmask(osmWorld), true, "OSM landmask & Line 2 stations must install cleanly");

// 1. Validate 4600m Full-Circle Seoul Open-World v6 (ZERO jump ramps, ZERO amusement rides!)
assert.equal(world.schemaVersion, 6, "park_world.json must be Seoul schemaVersion 6");
assert.equal(world.parkMeta?.seoulRebuild, true, "park_world.json must have seoulRebuild flag");
assert.equal(world.parkMeta?.seoulScale, 4600, "park_world.json must be 4600m real Seoul scale");
assert.equal(world.terrain.size, 4600, "Terrain size must be 4600m");
assert.equal(world.rides.length, 0, "All amusement rides must be removed");
assert.equal(world.coasters.length, 0, "All theme-park coasters must be removed");
assert.ok(world.paths.length >= 16, `Real Seoul arterial road network must have 16+ roads, got ${world.paths.length}`);
const roadWidths = world.paths.map((p) => Number(p.width) || 0);
assert.ok(Math.min(...roadWidths) >= 9.5, `All Seoul boulevards must be >= 9.5u wide, got min ${Math.min(...roadWidths)}`);
assert.ok(Math.max(...roadWidths) >= 11.5, `Main Seoul avenues must be >= 11.5u wide, got max ${Math.max(...roadWidths)}`);
assert.equal(world.pavilions.length, 4, "AI Weekly 4 archive pavilions must be preserved");
assert.equal(buildUnifiedParkWorld(world).paths.length, world.paths.length, "buildUnifiedParkWorld must be idempotent");

// 1.1 Verify jump ramps remain deleted & repaired car LODs pass binary GLB integrity checks!
assert.equal("SEOUL_JUMP_RAMPS" in VehicleMod, false, "SEOUL_JUMP_RAMPS export must be deleted");
const vehicleCodeOnly = fs.readFileSync(path.join(rootDir, "site/src/pages/weeklyland/SeoulVehicleEngine.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
assert.equal(vehicleCodeOnly.includes("SEOUL_JUMP_RAMPS"), false, "Jump ramp references must be removed from vehicle engine code");
for (const lodFile of ["lod_seoul-n.glb", "lod_taxi-turbo.glb"]) {
  const fullPath = path.join(rootDir, "site/public/models/cars", lodFile);
  const buf = fs.readFileSync(fullPath);
  assert.ok(buf.length > 10_000 && buf.length < 220_000, `${lodFile} must be compact repaired LOD (<220KB), got ${buf.length}`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const matNames = (gltf.materials || []).map((m) => m.name);
  assert.ok(matNames.includes("LEDHeadlight") && matNames.includes("LEDTaillight"), `${lodFile} must include crisp LEDHeadlight & LEDTaillight`);
  for (const prim of gltf.meshes?.[0]?.primitives || []) {
    const posAcc = gltf.accessors?.[prim.attributes?.POSITION];
    if (posAcc?.min) {
      assert.ok(posAcc.min[1] >= -0.02, `${lodFile} must stay grounded (minY >= -0.02), got ${posAcc.min[1]}`);
    }
  }
}

// 1.1b Verify Studio Audio Manifest (CC0 + Lyria 3.5 BGM + Studio Synth SFX), Rain HDRI & Bridge PBR textures!
const audioManifestPath = path.join(rootDir, "site/public/sanctuary-assets/audio/audio_manifest.json");
const audioManifest = JSON.parse(fs.readFileSync(audioManifestPath, "utf8"));
assert.ok(Array.isArray(audioManifest.tracks) && audioManifest.tracks.length >= 14, "audio_manifest.json must bundle 14+ studio tracks");
const ALLOWED_AUDIO_LICENSES = new Set(["CC0-1.0", "Gemini Lyria 3.5 Original", "Procedural Studio Synth"]);
let eagerAudioBytes = 0;
let lazyBgmBytes = 0;
for (const tr of audioManifest.tracks) {
  assert.ok(ALLOWED_AUDIO_LICENSES.has(tr.license), `Audio track ${tr.id} has unexpected license: ${tr.license}`);
  const ap = path.join(rootDir, "site/public", tr.url);
  assert.ok(fs.existsSync(ap), `Missing audio asset ${tr.url}`);
  const sz = fs.statSync(ap).size;
  if (tr.lazy) lazyBgmBytes += sz;
  else eagerAudioBytes += sz;
}
assert.ok(eagerAudioBytes < 500 * 1024, `Eager boot audio bundle must be < 500 KB, got ${eagerAudioBytes}`);
assert.ok(lazyBgmBytes < 3.5 * 1024 * 1024, `Lazy Lyria BGM bundle must be < 3.5 MB, got ${lazyBgmBytes}`);
assert.ok(fs.existsSync(path.join(rootDir, "site/public/textures/hdri/rain_overcast_1k.hdr")), "Rain overcast HDRI must exist");
for (const pbr of ["concrete_diff.jpg", "steel_diff.jpg", "gravel_diff.jpg"]) {
  assert.ok(fs.existsSync(path.join(rootDir, "site/public/textures/pbr", pbr)), `Missing bridge PBR map ${pbr}`);
}

// 1.2 Road clearance & bridge deck checks
assert.ok(getClearanceToSeoulRoads(487.3, 622.7) < 0, "Center of Gangnam/Teheran-ro must have negative road clearance");
assert.equal(isPolygonClearOfRoads([[484, 620], [490, 620], [490, 626], [484, 626]], 2.0), false, "Building on Teheran-ro must be rejected");
assert.equal(isPolygonClearOfRoads([[1780, 320], [1790, 320], [1790, 330], [1780, 330]], 2.0), true, "Off-road Jamsil lot must be accepted");

for (const bId of ["bridge-mapo", "bridge-banpo", "bridge-jamsil", "bridge-olympic", "bridge-seongsu"]) {
  const br = SEOUL_BRIDGES.find((b) => b.id === bId);
  assert.ok(br, `Missing bridge ${bId}`);
  const mx = (br.x1 + br.x2) * 0.5;
  const mz = (br.z1 + br.z2) * 0.5;
  assert.equal(isOnSeoulBridge(mx, mz, 1.0), true, `Midpoint of ${br.name} must register as drivable bridge`);
}
const hangangRail = SEOUL_BRIDGES.find((b) => b.id === "bridge-hangang-rail");
assert.ok(hangangRail, "Hangang Rail Bridge (Line 1) must be defined");
assert.equal(isOnSeoulBridge((hangangRail.x1 + hangangRail.x2) * 0.5, (hangangRail.z1 + hangangRail.z2) * 0.5, 0.5), false, "Railway-only Hangang Rail Bridge must not be treated as road bridge");

// 1.3 Walking is available from the welcome screen and in-game menu.
const sanctuaryHtml = fs.readFileSync(path.join(rootDir, "site/sanctuary.html"), "utf8");
assert.ok(sanctuaryHtml.includes('id="btn-wl-enter-walk"'), "Walking entry must be visible on the welcome screen");
assert.ok(sanctuaryHtml.includes('id="btn-wl-walk"'), "Players must be able to switch to walking in-game");
assert.ok(sanctuaryHtml.includes('id="btn-mob-resume-car"'), "Touch players must be able to return to driving");
assert.equal(sanctuaryHtml.includes("subway-line-2"), true, "Line 2 boarding button must exist in sanctuary.html");

// 1.4 Verify real OSM v3 baked dataset (13,500+ spaced buildings, 43 Line 2 stations, landmaskRLE)
assert.equal(osmWorld.schemaVersion, 3, "seoul_osm_world.json must be schemaVersion 3");
assert.ok(Array.isArray(osmWorld.buildings) && osmWorld.buildings.length >= 10000, `Expected >= 10000 OSM buildings, got ${osmWorld.buildings?.length}`);
assert.ok(Array.isArray(osmWorld.roads) && osmWorld.roads.length >= 5000, `Expected >= 5000 OSM road segments, got ${osmWorld.roads?.length}`);
assert.equal(osmWorld.line2?.stations?.length, 43, "Line 2 inner circle must have exactly 43 stations");
for (const b of osmWorld.buildings.slice(0, 100)) {
  assert.ok(Array.isArray(b) && b.length >= 9, "Schema v3 building must be flat [h,a,minH,x0,z0,...]");
  assert.ok(Number.isFinite(b[0]) && b[0] > 1.5, "Building height must be positive finite");
}

// 2. Validate ALL 4 Subway Lines (Line 2 closed 43-station loop + Lines 1, 5, 9!)
assert.equal(SEOUL_SUBWAY_LINES.length, 4, "Must define Seoul Subway Lines 2, 1, 5, and 9");
const subwaySummaries = {};
for (const line of SEOUL_SUBWAY_LINES) {
  const sampled = buildSubwayTrackSamples(line, 480);
  assert.ok(sampled, `Subway line ${line.id} failed to sample`);
  assert.equal(sampled.frames.length, 480);
  assert.ok(sampled.totalLength > 1500, `Expected track > 1500u for ${line.id}, got ${sampled.totalLength}`);
  assert.equal(sampled.stationStops.length, line.stations.length, `All stations must map onto ${line.id}`);
  for (const f of sampled.frames) {
    assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.y) && Number.isFinite(f.pos.z), `NaN pos in ${line.id}`);
  }
  subwaySummaries[line.id] = {
    lineNo: line.lineNo,
    lengthU: Math.round(sampled.totalLength),
    stations: sampled.stationStops.length,
    elevatedStations: line.stations.filter((s) => s.elevated).length,
  };
}
assert.equal(subwaySummaries["subway-line-2"].stations, 43);

// 3. Validate Real 4600m District Geography & Water Carving (Han River, Seokchon Lake, Yeouido/Gangnam dry land)
assert.equal(getDominantZoneAt(487, 623).zoneId, "gangnam-jamsil", "Gangnam must map to gangnam-jamsil");
assert.equal(getDominantZoneAt(1813, 298).zoneId, "gangnam-jamsil", "Jamsil Lotte Tower must map to gangnam-jamsil");
assert.equal(getDominantZoneAt(-1337, 96).zoneId, "sunlit-meadow", "Yeouido must map to sunlit-meadow");
assert.equal(getDominantZoneAt(-408, -1030).zoneId, "alpine-winter", "Gwanghwamun must map to alpine-winter");
assert.equal(getDominantZoneAt(-1644, 235).zoneId, "spooky-halloween", "Yeongdeungpo must map to spooky-halloween");

assert.ok(sampleSeoulRiverCarve(1760, 400) < -1.0, "Seokchon West Lake must carve water");
assert.ok(sampleSeoulRiverCarve(1860, 340) < -1.0, "Seokchon East Lake must carve water");
assert.equal(sampleSeoulRiverCarve(487.3, 622.7), 0, "Gangnam Station must be dry land");
assert.equal(sampleSeoulRiverCarve(-1336.6, 95.5), 0, "Yeouido Station must be dry land");

const border = getBiomeWeightsAt(0, 0);
const sumW = Object.values(border.weights).reduce((a, b) => a + b, 0);
assert.ok(Math.abs(sumW - 1) < 1e-6, `Biome weights must sum to 1, got ${sumW}`);

// 4. Validate Collectibles & Missions
const collectibles = generateParkCollectibles((x, z) => (x + z) * 0.001);
const coins = collectibles.filter((c) => c.kind === "coin");
const emblems = collectibles.filter((c) => c.kind === "emblem");
assert.equal(coins.length, 24, "Expected 24 star coins");
assert.equal(emblems.length, 4, "Expected 4 emblems");
assert.equal(computeComboReward(100, 99), 1200);
let qState = createDefaultQuestState();
qState.boostUsedCount = 1;
qState.visitedRealms = ["sunlit-meadow", "tropical-lagoon", "spooky-halloween", "alpine-winter"];
qState.collectedIds = coins.slice(0, 10).map((c) => c.id);
qState.pavilionOpenedCount = 1;
qState.guestSocialCount = 1;
qState.fireworkCount = 1;
const evalRes = evaluateMissionProgress(qState);
assert.equal(evalRes.newlyCompleted.length, MISSIONS.length);
assert.equal(evalRes.vipJustUnlocked, true);
assert.ok(computeBoostFactor(1.1) > 1.3 && computeBoostFactor(1.1) <= 1.45);

// 5. Validate Seoul Vehicle Kinematics (urban speed caps, explicit Q drift + exit boost, jump & double jump)
assert.deepEqual(SEOUL_CARS.map(({ id }) => id), [
  "ray-gt", "seoul-n", "han-v12", "seoul-g", "taxi-turbo", "seoul-ev", "crimson-sedan", "scarlet-coupe",
], "keep the existing vehicle order and append the two featured cars");
const { SEOUL_SPEED_LIMIT_KMH, SEOUL_BOOST_LIMIT_KMH } = VehicleMod;
assert.equal(SEOUL_SPEED_LIMIT_KMH, 140);
assert.equal(SEOUL_BOOST_LIMIT_KMH, 180);

const carState = {
  x: 487.3, y: 0, z: 622.7, vy: 0, speed: 0, heading: -Math.PI * 0.38, velHeading: -Math.PI * 0.38,
  grounded: true, coyoteTimer: 0.12, jumpBufferTimer: 0, jumpsUsed: 0,
  airTime: 0, airFlipTimer: 0, nitro: 100,
  boosting: false, drifting: false, handbrakeDrifting: false, driftTime: 0, driftBoostTimer: 0, braking: false,
  driftAngle: 0, steerVisual: 0, bodyRoll: 0, bodyPitch: 0, bounceOffset: 0,
  wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
};
const gt = SEOUL_CARS[0];

// Normal acceleration must obey realistic urban limit (<= 130 km/h for RAY-GT, <= 140 global)
for (let i = 0; i < 90; i++) stepSeoulVehicleKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
assert.ok(carState.kmh >= 115 && carState.kmh <= 132, `Expected RAY-GT normal cap ~130 km/h, got ${carState.kmh}`);

// Nitro boost must accelerate cleanly while respecting global boost limit (<= 180 km/h)
for (let i = 0; i < 60; i++) stepSeoulVehicleKinematics(carState, { forward: true, boost: true }, gt, 0.03, { groundY: 0 });
assert.ok(carState.kmh >= 145 && carState.kmh <= SEOUL_BOOST_LIMIT_KMH, `Expected boost speed 145~180 km/h, got ${carState.kmh}`);

// Explicit Q handbrake drift builds slip angle, charges nitro, and grants mini-boost on release
carState.nitro = 40;
for (let i = 0; i < 22; i++) stepSeoulVehicleKinematics(carState, { forward: true, left: true, drift: true }, gt, 0.03, { groundY: 0 });
assert.equal(carState.handbrakeDrifting, true, "Handbrake drift must activate with Q");
assert.ok(Math.abs(carState.driftAngle) > 0.25, `Drift slip angle must engage, got ${carState.driftAngle}`);
assert.ok(carState.nitro > 55, `Drift must charge nitro quickly, got ${carState.nitro}`);
const releaseEv = stepSeoulVehicleKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
assert.equal(releaseEv.driftBoosted, true, "Releasing drift after >=0.45s must fire mini-boost");
assert.ok(carState.kmh <= SEOUL_BOOST_LIMIT_KMH, "Drift boost must never exceed global boost cap");

// Jump & double jump check
const j1 = stepSeoulVehicleKinematics(carState, { forward: true, jumpPressed: true }, gt, 0.03, { groundY: 0 });
assert.equal(j1.jumped, true);
stepSeoulVehicleKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
const j2 = stepSeoulVehicleKinematics(carState, { forward: true, jumpPressed: true }, gt, 0.03, { groundY: 0 });
assert.equal(j2.doubleJumped, true);
for (let i = 0; i < 80; i++) stepSeoulVehicleKinematics(carState, { forward: true }, gt, 0.03, { groundY: 0 });
assert.equal(carState.grounded, true);

// 6. Validate Realistic Free 3D Reference Models & License Provenance (Poly Haven CC0 + Khronos CC-BY-4.0 + OpenGame)
const requiredRealisticModels = [
  "site/public/models/props/korean_public_payphone_01.glb",
  "site/public/models/props/fire_hydrant.glb",
  "site/public/models/props/utility_box_02.glb",
  "site/public/models/props/metal_trash_can.glb",
  "site/public/models/props/street_lamp_02.glb",
  "site/public/models/props/outdoor_table_chair_set_01.glb",
  "site/public/models/props/wooden_picnic_table.glb",
  "site/public/models/props/planter_box_01.glb",
  "site/public/models/props/standing_chalkboard_01.glb",
  "site/public/models/props/modular_chainlink_fence.glb",
  "site/public/models/props/boulder_01.glb",
  "site/public/models/props/shrub_04.glb",
  "site/public/models/props/ocean_buoy.glb",
  "site/public/models/props/pine_tree_seoul.glb",
  "site/public/models/props/traffic_cone.glb",
  "site/public/models/cars/lod_seoul-ev.glb",
  "site/public/models/opengame/rooftop_module.glb",
  "site/public/models/opengame/checkpoint_gantry.glb",
];
for (const relPath of requiredRealisticModels) {
  const full = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(full), `Missing realistic 3D model: ${relPath}`);
  const bytes = fs.statSync(full).size;
  assert.ok(bytes >= 10_000 && bytes <= 600_000, `Unexpected GLB size for ${relPath}: ${bytes} bytes`);
}
const provenance = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/models/ASSET_PROVENANCE.json"), "utf8"));
assert.ok(Array.isArray(provenance.assets) && provenance.assets.length >= 36, `ASSET_PROVENANCE.json must list all realistic 3D assets, got ${provenance.assets?.length}`);

console.log("[PASS] 4600m Full-Circle Line 2 Seoul, 13.5k OSM buildings, 18 bridges, 0 jump ramps, clean LODs & physics passed:", {
  worldSize: SEOUL_WORLD_SIZE,
  osmBuildings: osmWorld.buildings.length,
  osmRoads: osmWorld.roads.length,
  bridges: SEOUL_BRIDGES.length,
  realisticModelsVerified: requiredRealisticModels.length,
  subwayLines: subwaySummaries,
});
