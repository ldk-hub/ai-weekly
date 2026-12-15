#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSubwayTrackSamples } from "../../site/src/pages/weeklyland/SeoulSubwayEngine.js";
import { SEOUL_SUBWAY_LINES, sampleSeoulRiverCarve, getHanRiverCenterZ } from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { buildUnifiedParkWorld, getBiomeWeightsAt, getDominantZoneAt } from "../../site/src/pages/weeklyland/ParkThemeStages.js";
import {
  MISSIONS,
  createDefaultQuestState,
  computeComboReward,
  generateParkCollectibles,
  evaluateMissionProgress,
  computeBoostFactor,
} from "../../site/src/pages/weeklyland/OpenGameCraftEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

const world = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/park_world.json"), "utf8"));

// 1. Validate Pure Seoul Open-World v4 (ZERO amusement rides!)
assert.equal(world.schemaVersion, 4, "park_world.json must be Seoul schemaVersion 4");
assert.equal(world.parkMeta?.seoulRebuild, true, "park_world.json must have seoulRebuild flag");
assert.equal(world.rides.length, 0, "All amusement rides must be removed");
assert.equal(world.coasters.length, 0, "All theme-park coasters must be removed");
assert.ok(world.paths.length >= 12, "Real Seoul street network must be populated");
assert.equal(world.pavilions.length, 4, "AI Weekly 4 archive pavilions must be preserved");
assert.equal(buildUnifiedParkWorld(world).paths.length, world.paths.length, "buildUnifiedParkWorld must be idempotent");

// 2. Validate Seoul Subway Line 1 & Line 5 splines, finite frames & real stations
assert.ok(SEOUL_SUBWAY_LINES.length >= 2, "Must define Seoul Subway Line 1 and Line 5");
const subwaySummaries = {};
for (const line of SEOUL_SUBWAY_LINES) {
  const sampled = buildSubwayTrackSamples(line, 260);
  assert.ok(sampled, `Subway line ${line.id} failed to sample`);
  assert.equal(sampled.frames.length, 260);
  assert.ok(sampled.totalLength > 350, `Expected subway loop > 350m for ${line.id}, got ${sampled.totalLength}`);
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

// 3. Validate Real Seoul 4-District Geography & Han River / Saetgang / Cheonggyecheon carving
assert.equal(getDominantZoneAt(16, 128).zoneId, "sunlit-meadow", "Yeouido must map to sunlit-meadow");
assert.equal(getDominantZoneAt(-18, -148).zoneId, "alpine-winter", "Jongno/Gwanghwamun must map to alpine-winter");
assert.equal(getDominantZoneAt(58, -32).zoneId, "tropical-lagoon", "Namsan/Han River must map to tropical-lagoon");
assert.equal(getDominantZoneAt(-132, 208).zoneId, "spooky-halloween", "Yeongdeungpo must map to spooky-halloween");

const hanZ0 = getHanRiverCenterZ(0);
assert.ok(sampleSeoulRiverCarve(0, hanZ0) < -2.0, "Han River must carve deep water channel");
assert.ok(sampleSeoulRiverCarve(40, -98) < -1.2, "Cheonggyecheon must carve water channel");
assert.ok(sampleSeoulRiverCarve(16, 128) === 0, "Yeouido center must remain dry land");

const border = getBiomeWeightsAt(0, -68);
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

console.log("[PASS] Real Seoul City, Subway 1&5, Geography & OpenGame craft tests passed:", {
  subwayLines: subwaySummaries,
  roads: world.paths.length,
  rides: world.rides.length,
  collectibles: collectibles.length,
  missions: MISSIONS.length,
});
