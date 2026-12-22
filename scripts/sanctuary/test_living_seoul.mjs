#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  installOSMLandmask,
  sampleSeoulRiverCarve,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { buildCollisionIndex, resolveCarCollisions, rectToPolygon } from "../../site/src/pages/weeklyland/CarCollision.js";
import { computeTrafficTargetSpeed } from "../../site/src/pages/weeklyland/SeoulVehicleEngine.js";
import {
  buildPedestrianRoutes,
  stepPedestrianAgent,
} from "../../site/src/pages/weeklyland/SeoulPedestrianEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

// -------------------------------------------------------------------------
// 1. Test computeTrafficTargetSpeed (headway + player yield + lane isolation)
// -------------------------------------------------------------------------
{
  const baseAgent = {
    id: "a1",
    roadId: "road-noryangjin",
    dir: 1,
    laneIndex: 0,
    s: 100,
    totalLen: 1000,
    baseSpeed: 20,
    curSpeed: 20,
    x: -1620,
    y: 0.2,
    z: 200,
    tx: 1,
    tz: 0,
  };

  // Free road -> baseSpeed
  assert.equal(computeTrafficTargetSpeed(baseAgent, [], null), 20, "free road must keep baseSpeed");

  // Slow peer ahead in same lane at gap=10 -> smoothly reduced below baseSpeed
  const slowLead = { ...baseAgent, id: "a2", s: 110, curSpeed: 8 };
  const spGap10 = computeTrafficTargetSpeed(baseAgent, [slowLead], null);
  assert.ok(spGap10 > 0 && spGap10 < 20, `gap=10 slow peer must reduce speed smoothly, got ${spGap10}`);

  // Peer at gap=5 -> full stop (0)
  const closeLead = { ...baseAgent, id: "a3", s: 105, curSpeed: 4 };
  assert.equal(computeTrafficTargetSpeed(baseAgent, [closeLead], null), 0, "gap=5 peer must trigger stop");

  // Peer in opposite lane or other road -> ignored
  const oppLane = { ...baseAgent, id: "a4", dir: -1, s: 105, curSpeed: 0 };
  const otherLane = { ...baseAgent, id: "a5", laneIndex: 1, s: 105, curSpeed: 0 };
  const otherRoad = { ...baseAgent, id: "a6", roadId: "road-teheran", s: 105, curSpeed: 0 };
  assert.equal(
    computeTrafficTargetSpeed(baseAgent, [oppLane, otherLane, otherRoad], null),
    20,
    "opposite/other-lane/other-road peers must not slow agent"
  );

  // Circular wrap-around headway check
  const wrapAgent = { ...baseAgent, s: 996 };
  const wrapLead = { ...baseAgent, id: "a7", s: 1, curSpeed: 0 }; // gap = 5m across wrap
  assert.equal(computeTrafficTargetSpeed(wrapAgent, [wrapLead], null), 0, "circular wrap gap=5 must stop");

  // Player car directly ahead at dist=8 -> polite yield
  const playerAhead = { active: true, x: -1612, y: 0.2, z: 200, speed: 0 };
  const spYield = computeTrafficTargetSpeed(baseAgent, [], playerAhead);
  assert.ok(spYield >= 0 && spYield < 10, `player ahead at 8u must yield smoothly, got ${spYield}`);

  // Player car far or in adjacent lane -> ignored
  const playerSide = { active: true, x: -1612, y: 0.2, z: 205, speed: 0 };
  assert.equal(computeTrafficTargetSpeed(baseAgent, [], playerSide), 20, "player in side lane must not trigger yield");
}

// -------------------------------------------------------------------------
// 2. Test buildPedestrianRoutes & stepPedestrianAgent
// -------------------------------------------------------------------------
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
const ydpHD = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/yeongdeungpo_hd.json"), "utf8"));
installOSMLandmask(osmWorld);

// Hero cores matching YeongdeungpoHDBuilder.js (Times Square & Yeongdeungpo Station)
const heroColliders = [
  { pts: rectToPolygon(-1712, -1678, 185, 203), topY: 20 },
  { pts: rectToPolygon(-1642, -1618, 224, 240), topY: 11 },
];
const buildingColliders = [
  ...ydpHD.buildings.filter((b) => b.isHero !== 1).map((b) => ({ pts: b.pts, topY: b.h })),
  ...heroColliders,
];

const agents = buildPedestrianRoutes(ydpHD, buildingColliders);
const ydpCount = agents.filter((a) => a.district === "yeongdeungpo").length;
const seoulCount = agents.filter((a) => a.district === "seoul").length;

assert.ok(ydpCount >= 50, `Expected >= 50 Yeongdeungpo pedestrians, got ${ydpCount}`);
assert.ok(agents.length >= 95, `Expected >= 95 total pedestrians, got ${agents.length}`);

// Zero waypoints in water or inside hero landmark cores
const heroIndex = buildCollisionIndex(heroColliders);
let heroOverlaps = 0;
let waterPoints = 0;
for (const a of agents) {
  for (const [wx, wz] of a.pts) {
    if (sampleSeoulRiverCarve(wx, wz) < -0.05) waterPoints++;
    const hit = resolveCarCollisions(heroIndex, { x: wx, y: 0.2, z: wz, heading: 0, speed: 0 }, 0.3);
    if (hit.hit) heroOverlaps++;
  }
}
assert.equal(waterPoints, 0, `Found ${waterPoints} pedestrian waypoints in water`);
assert.equal(heroOverlaps, 0, `Found ${heroOverlaps} pedestrian waypoints inside Times Square / YDP Station core`);

// Step 60 frames & verify finite movement + car sidestep dodge + pause behavior
const sidewalkAgent = agents.find((a) => a.district === "yeongdeungpo" && a.kind === "sidewalk");
assert.ok(sidewalkAgent, "Must have at least one Yeongdeungpo sidewalk walker");
const startX = sidewalkAgent.x;
const startZ = sidewalkAgent.z;
for (let i = 0; i < 60; i++) {
  stepPedestrianAgent(sidewalkAgent, 0.05, null);
  assert.ok(Number.isFinite(sidewalkAgent.x) && Number.isFinite(sidewalkAgent.z), "Pedestrian coords must remain finite");
}
const movedDist = Math.hypot(sidewalkAgent.x - startX, sidewalkAgent.z - startZ);
assert.ok(movedDist > 1.0, `Sidewalk walker should move naturally over 3s, moved ${movedDist.toFixed(2)}`);

// Force near-car sidestep dodge
const dodgeBefore = sidewalkAgent.dodge;
for (let i = 0; i < 20; i++) {
  stepPedestrianAgent(sidewalkAgent, 0.05, { x: sidewalkAgent.x + 1.5, z: sidewalkAgent.z + 1.5 });
}
assert.ok(Math.abs(sidewalkAgent.dodge - dodgeBefore) > 0.25, `Walker should dodge nearby car, dodge=${sidewalkAgent.dodge}`);

// Pause countdown behavior
const cwAgent = agents.find((a) => a.kind === "crosswalk");
assert.ok(cwAgent, "Must have at least one crosswalk walker");
cwAgent.pauseTimer = 1.0;
const pauseX = cwAgent.x;
const pauseZ = cwAgent.z;
stepPedestrianAgent(cwAgent, 0.1, null);
assert.ok(cwAgent.pauseTimer < 1.0 && cwAgent.pauseTimer > 0.8, "Pause timer should count down");
assert.equal(cwAgent.x, pauseX, "Paused walker should wait at curb");
assert.equal(cwAgent.z, pauseZ, "Paused walker should wait at curb");

console.log("[PASS] Living Seoul AI Traffic & Pedestrian tests passed:", {
  totalPedestrians: agents.length,
  yeongdeungpoPedestrians: ydpCount,
  seoulPedestrians: seoulCount,
  crosswalkWalkers: agents.filter((a) => a.kind === "crosswalk").length,
  waterPoints,
  heroOverlaps,
  sampleMovedDist: Number(movedDist.toFixed(2)),
  sampleDodge: Number(sidewalkAgent.dodge.toFixed(2)),
});
