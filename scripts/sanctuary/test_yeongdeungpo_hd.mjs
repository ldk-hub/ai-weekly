#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SEOUL_PATHS,
  SEOUL_BRIDGES,
  SEOUL_SUBWAY_LINES,
  SEOUL_POIS,
  YEONGDEUNGPO_HD_BOUNDS,
  isInsideYeongdeungpoHD,
  installOSMLandmask,
  sampleSeoulRiverCarve,
  getClearanceToSeoulRoads,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { buildCollisionIndex, resolveCarCollisions, rectToPolygon } from "../../site/src/pages/weeklyland/CarCollision.js";
import { STAGE_PALETTES } from "../../site/src/pages/weeklyland/ParkThemeStages.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

// 1. Validate baked real OSM Yeongdeungpo HD JSON
const hdPath = path.join(rootDir, "site/public/data/yeongdeungpo_hd.json");
assert.ok(fs.existsSync(hdPath), "site/public/data/yeongdeungpo_hd.json must exist");
const hd = JSON.parse(fs.readFileSync(hdPath, "utf8"));

assert.equal(hd.district, "yeongdeungpo");
assert.ok(hd.buildings.length >= 700, `Expected >= 700 real OSM buildings in YDP HD, got ${hd.buildings.length}`);
assert.ok(hd.roads.length >= 400, `Expected >= 400 real OSM roads in YDP HD, got ${hd.roads.length}`);
assert.ok(hd.railways.length >= 20, `Expected >= 20 real railway ways in YDP HD, got ${hd.railways.length}`);
assert.ok(hd.busStops.length >= 15, `Expected >= 15 real bus stops in YDP HD, got ${hd.busStops.length}`);
assert.ok(hd.crosswalks.length >= 20, `Expected >= 20 real crosswalks in YDP HD, got ${hd.crosswalks.length}`);
assert.ok(hd.parks.some((p) => p.name === "영등포공원"), "Yeongdeungpo Park polygon must exist");
assert.ok(hd.parks.some((p) => p.name === "영등포로터리 녹지광장"), "Flattened Yeongdeungpo Rotary green plaza must exist");

const roadNames = new Set(hd.roads.map((r) => r.name).filter(Boolean));
for (const mustRoad of ["경인로", "영중로", "영등포로", "영신로", "신길로", "버드나루로", "당산로", "문래로"]) {
  assert.ok(roadNames.has(mustRoad), `Missing real Yeongdeungpo arterial road: ${mustRoad}`);
}

// Verify hero footprints are masked cleanly (zero z-fighting against Blender hero GLBs)
const heroMasked = hd.buildings.filter((b) => b.isHero === 1);
assert.ok(heroMasked.length >= 8, `Expected >= 8 masked hero parts (Times Square + YDP Station), got ${heroMasked.length}`);
assert.ok(heroMasked.some((b) => b.name === "영등포역"), "영등포역 raw polygon must be hero-masked");

// 2. Validate 4 Blender 5.3.0 Yeongdeungpo hero GLBs
const heroGlbs = [
  { file: "times_square_complex.glb", maxBytes: 550 * 1024, maxTris: 8000 },
  { file: "yeongdeungpo_station_lotte.glb", maxBytes: 450 * 1024, maxTris: 6500 },
  { file: "yeongdeungpo_market_arch.glb", maxBytes: 180 * 1024, maxTris: 2500 },
  { file: "yeongdeungpo_park_fountain.glb", maxBytes: 180 * 1024, maxTris: 2500 },
];
const glbSummary = {};
for (const spec of heroGlbs) {
  const full = path.join(rootDir, "site/public/models/yeongdeungpo", spec.file);
  assert.ok(fs.existsSync(full), `Missing Blender GLB: ${spec.file}`);
  const buf = fs.readFileSync(full);
  assert.ok(buf.length >= 10 * 1024 && buf.length <= spec.maxBytes, `${spec.file} size ${buf.length} exceeds ${spec.maxBytes}`);
  assert.equal(buf.toString("utf8", 0, 4), "glTF");
  assert.equal(buf.readUInt32LE(4), 2);
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  for (const img of gltf.images || []) {
    assert.ok(!img.uri, `${spec.file} must have zero external image URIs`);
  }
  let tris = 0;
  let minY = Infinity;
  for (const m of gltf.meshes || []) {
    for (const p of m.primitives || []) {
      const idxAcc = gltf.accessors?.[p.indices];
      if (idxAcc) tris += Math.floor(idxAcc.count / 3);
      const posAcc = gltf.accessors?.[p.attributes?.POSITION];
      if (posAcc?.min) minY = Math.min(minY, posAcc.min[1]);
    }
  }
  assert.ok(tris > 100 && tris <= spec.maxTris, `${spec.file} tris ${tris} out of budget <= ${spec.maxTris}`);
  assert.ok(minY >= -0.05 && minY <= 0.05, `${spec.file} must be grounded at minY=0, got ${minY}`);
  glbSummary[spec.file] = { tris, kb: Number((buf.length / 1024).toFixed(1)), minY: Number(minY.toFixed(3)) };
}

// 3. Validate aligned roads, real Seoulgyo bridge, Line 1 surface rail, Line 5 new stations, and Yeongdeungpo spawn
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
installOSMLandmask(osmWorld);

const ydpStage = STAGE_PALETTES["spooky-halloween"];
assert.ok(ydpStage, "Yeongdeungpo stage entry must exist");
const { x: sx, z: sz } = ydpStage.spawn;
assert.equal(isInsideYeongdeungpoHD(sx, sz), true, "Yeongdeungpo spawn must sit inside HD bounds");
assert.equal(sampleSeoulRiverCarve(sx, sz), 0, "Yeongdeungpo spawn must be dry land");
assert.ok(getClearanceToSeoulRoads(sx, sz) <= 0.5, `Yeongdeungpo spawn (${sx},${sz}) must sit directly on Gyeongin-ro`);

// Confirm spawn does not collide with any non-hero OSM building or Times Square / Station hero core
const bldIndex = buildCollisionIndex(
  hd.buildings.filter((b) => b.isHero !== 1).map((b) => ({ pts: b.pts, topY: b.h }))
);
const hitSpawn = resolveCarCollisions(bldIndex, { x: sx, y: 0, z: sz, heading: 0, speed: 0 }, 1.2);
assert.equal(hitSpawn.hit, false, "Yeongdeungpo spawn must not overlap any real OSM building");

// Confirm road-noryangjin no longer cuts through Times Square (-1695, 195) or Yeongdeungpo Station (-1630, 232)!
const heroCoreIndex = buildCollisionIndex([
  { pts: rectToPolygon(-1712, -1678, 185, 203), topY: 20 },
  { pts: rectToPolygon(-1642, -1618, 224, 240), topY: 11 },
]);
const gyeongin = SEOUL_PATHS.find((r) => r.id === "road-noryangjin");
assert.ok(gyeongin, "road-noryangjin must exist");
for (let i = 0; i < gyeongin.points.length - 1; i++) {
  const [ax, az] = gyeongin.points[i];
  const [bx, bz] = gyeongin.points[i + 1];
  for (let t = 0; t <= 1; t += 0.1) {
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    const h = resolveCarCollisions(heroCoreIndex, { x: px, y: 0, z: pz, heading: 0, speed: 0 }, 0.5);
    assert.equal(h.hit, false, `road-noryangjin cuts through hero landmark at (${px.toFixed(1)}, ${pz.toFixed(1)})!`);
  }
}

// Confirm real Seoulgyo crosses Saetgang water channel
const seoulgyo = SEOUL_BRIDGES.find((b) => b.id === "bridge-seoulgyo");
assert.ok(seoulgyo, "bridge-seoulgyo must exist");
assert.ok(
  sampleSeoulRiverCarve((seoulgyo.x1 + seoulgyo.x2) * 0.5, (seoulgyo.z1 + seoulgyo.z2) * 0.5) < -1.0,
  "bridge-seoulgyo midpoint must actually cross Saetgang water!"
);

// Confirm Line 1 Yeongdeungpo is surface rail & Line 5 has 영등포시장 / 신길
const line1 = SEOUL_SUBWAY_LINES.find((l) => l.id === "subway-line-1");
const ydpL1 = line1?.stations?.find((s) => s.name === "영등포");
assert.ok(ydpL1 && ydpL1.y < 1.2 && !ydpL1.elevated, "Line 1 Yeongdeungpo must be surface rail passing under piloti");
assert.ok(line1?.stations?.some((s) => s.name === "신길"), "Line 1 must include 신길");

const line5 = SEOUL_SUBWAY_LINES.find((l) => l.id === "subway-line-5");
assert.ok(line5?.stations?.some((s) => s.name === "영등포시장" && s.code === "524"), "Line 5 must include 영등포시장 (524)");
assert.ok(line5?.stations?.some((s) => s.name === "신길" && s.code === "525"), "Line 5 must include 신길 (525)");

// Confirm park_world.json paths match SEOUL_PATHS count
const parkWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/park_world.json"), "utf8"));
assert.equal(parkWorld.paths.length, SEOUL_PATHS.length, "park_world.json paths must match SEOUL_PATHS length");

// Confirm POIs
for (const pid of ["poi-ydp", "poi-times-square", "poi-ydp-rotary", "poi-ydp-market", "poi-ydp-park", "poi-ydp-guoffice", "poi-mullae"]) {
  assert.ok(SEOUL_POIS.some((p) => p.id === pid), `Missing Yeongdeungpo POI: ${pid}`);
}

console.log("[PASS] Yeongdeungpo 1:1 HD Verification Passed:", {
  bounds: YEONGDEUNGPO_HD_BOUNDS,
  stats: hd.stats,
  heroGlbs: glbSummary,
  spawn: ydpStage.spawn,
});
