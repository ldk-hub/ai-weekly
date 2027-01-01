#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SEOUL_HD_DISTRICTS,
  SEOUL_BRIDGES,
  SEOUL_HILLS,
  SEOUL_WATER_LEVEL,
  installOSMLandmask,
  sampleSeoulRiverCarve,
  resolveSeoulBridgeSpans,
  evalBridgeElevationAtS,
  getBridgePierStations,
  getJamsuDeckHeight,
  SEOUL_NAVIGATION_CLEARANCE,
  SEOUL_RAIL_BRIDGES,
  resolveRailBridgePiers,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import {
  cleanPolyline,
  clipPolylineOutsideBoxes,
  filterMicroRoadStubs,
  stitchRoadPolylines,
  subdividePolylineForTerrain,
  splitStreetOnDryLand,
  buildCleanRoadRibbonGeo,
  buildIntersectionPolygonGeo,
  snapToSidewalkCurb,
  detectRoadIntersections,
  isSegmentCoveredByMajorBridge,
} from "../../site/src/pages/weeklyland/SeoulRoadGeometry.js";
import { buildStreetIndex, collectStreetDeck, resolveBridgeAccess, unpackOSMRoad } from "../../site/src/pages/weeklyland/SeoulStreetLayout.js";
import { getStationRoutes, gradeStationRoute } from "../../site/src/pages/weeklyland/SeoulStationRoutes.js";
import { TerrainAndPathEngine } from "../../site/src/pages/weeklyland/TerrainAndPathEngine.js";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { createYukaCrowdController } from "../../site/src/pages/weeklyland/SeoulPedestrianEngine.js";
import {
  RALLY_START_POSE,
  RALLY_CHECKPOINTS,
  TURBO_PAD_SPOTS,
} from "../../site/src/pages/weeklyland/SeoulRallyEngine.js";
import { buildCollisionIndex, resolveCarCollisions } from "../../site/src/pages/weeklyland/CarCollision.js";
import { SEOUL_FOUNTAINS } from "../../site/src/pages/weeklyland/SeoulFountainSystem.js";
import { ALL_DISTRICT_HERO_DEFS } from "../../site/src/pages/weeklyland/SeoulDistrictHeroRegistry.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
installOSMLandmask(osmWorld);

// 1. Validate SeoulRoadGeometry pure algorithms
{
  const dirty = [[0, 0], [0, 0.05], [10, 0], [10.1, 0], [5, 0], [20, 0], [NaN, 1]];
  const cleaned = cleanPolyline(dirty, 0.2);
  assert.ok(cleaned.length >= 2 && cleaned.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), "cleanPolyline must strip NaN/dups/spikes");

  const splitA = { w: 4, cls: 2, isBridge: false, pts: [[0, 0], [10, 0], [20, 0]] };
  const splitB = { w: 4, cls: 2, isBridge: false, pts: [[20, 0], [30, 0], [40, 0]] };
  const stitched = stitchRoadPolylines([splitA, splitB], { tol: 0.75, minDot: 0.35 });
  assert.equal(stitched.length, 1, "two collinear degree-2 split segments must weld into 1");
  assert.equal(stitched[0].pts[0][0], 0);
  assert.equal(stitched[0].pts[stitched[0].pts.length - 1][0], 40);

  // Verify T-junction (degree 3) is NOT welded through intersection
  const jA = { w: 4, cls: 2, isBridge: false, pts: [[0, 0], [10, 0]] };
  const jB = { w: 4, cls: 2, isBridge: false, pts: [[10, 0], [20, 0]] };
  const jC = { w: 4, cls: 2, isBridge: false, pts: [[10, 0], [10, 10]] };
  const jStitched = stitchRoadPolylines([jA, jB, jC], { tol: 0.75, minDot: 0.35 });
  assert.equal(jStitched.length, 3, "T-junction endpoints (deg>=3) must stay intact");
  const ixs = detectRoadIntersections(jStitched);
  assert.ok(ixs.some((ix) => Math.hypot(ix.x - 10, ix.z) < 1.5), "detectRoadIntersections must detect T-junction");

  // 기하학적 정점 좌표 기반 삼각형 상향(+Y) 와인딩 검증 헬퍼
  const assertAllUpwardTriangles = (g, label, onlyTopNormals = false) => {
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    let checked = 0;
    for (let i = 0; i < pAttr.count; i += 3) {
      if (onlyTopNormals && nAttr.getY(i) <= 0.9) continue;
      const ax = pAttr.getX(i), az = pAttr.getZ(i);
      const bx = pAttr.getX(i + 1), bz = pAttr.getZ(i + 1);
      const cx = pAttr.getX(i + 2), cz = pAttr.getZ(i + 2);
      const ux = bx - ax, uz = bz - az;
      const vx = cx - ax, vz = cz - az;
      const ny = uz * vx - ux * vz;
      assert.ok(ny > 0, `${label}: triangle ${i / 3} has non-upward winding (ny=${ny.toFixed(6)})`);
      checked++;
    }
    assert.ok(checked > 0, `${label}: expected at least 1 upward triangle`);
  };

  // Sharp 170-degree bend must produce clean finite +Y normals with zero bow-tie inversion
  const hairpin = [[0, 0], [15, 0], [1, 2.5]];
  const sub = subdividePolylineForTerrain(hairpin, 8);
  assert.ok(sub.length >= 4, "subdividePolylineForTerrain must add intermediate samples");
  const geo = buildCleanRoadRibbonGeo(hairpin, 2.0, {
    groundHFn: (x, z) => x * 0.05 + z * 0.02,
    yOff: 0.16,
    addSkirt: true,
    skirtDepth: 0.6,
    isBridge: false,
  });
  assert.ok(geo && geo.attributes.position && geo.attributes.normal && geo.attributes.uv, "ribbon must include position, normal, uv");
  const pos = geo.attributes.position.array;
  const nor = geo.attributes.normal.array;
  for (let i = 0; i < pos.length; i++) {
    assert.ok(Number.isFinite(pos[i]), "ribbon position must be finite");
  }
  let upVerts = 0;
  for (let i = 1; i < nor.length; i += 3) {
    if (nor[i] > 0.9) upVerts++;
  }
  assert.ok(upVerts >= 6, `hairpin top surface + bevel fan must keep upward +Y normals, got ${upVerts}`);
  assertAllUpwardTriangles(geo, "hairpinRibbonTop", true);

  // 3D bridge deck geometry must have underside (-Y normal) & side faces
  const brGeo = buildCleanRoadRibbonGeo([[0, 0], [40, 0]], 3.0, {
    elevFn: () => 2.5,
    isBridge: true,
    bridgeThickness: 0.55,
  });
  const brNor = brGeo.attributes.normal.array;
  let hasDown = false, hasSide = false;
  for (let i = 0; i < brNor.length; i += 3) {
    if (brNor[i + 1] < -0.9) hasDown = true;
    if (Math.abs(brNor[i]) > 0.8 || Math.abs(brNor[i + 2]) > 0.8) hasSide = true;
  }
  assert.ok(hasDown && hasSide, "3D bridge deck must generate top, side webs, and underside faces");

  // earcut polygonized intersection pads must produce finite vertices with +Y normals & true CCW (+Y) winding
  const ixGeo = buildIntersectionPolygonGeo(
    [{ x: 10, z: 0, r: 3.5 }],
    [
      { tier: "arterial", w: 6, pts: [[0, 0], [10, 0]] },
      { tier: "arterial", w: 6, pts: [[10, 0], [22, 0]] },
      { tier: "collector", w: 4, pts: [[10, 0], [10, 12]] },
    ],
    () => 0.5
  );
  assert.ok(ixGeo && ixGeo.attributes.position.count >= 6, "earcut intersection polygon must emit triangles");
  const ixPos = ixGeo.attributes.position.array;
  const ixNor = ixGeo.attributes.normal.array;
  for (let i = 0; i < ixPos.length; i++) assert.ok(Number.isFinite(ixPos[i]), "intersection vertex must be finite");
  for (let i = 1; i < ixNor.length; i += 3) assert.ok(ixNor[i] > 0.99, "intersection normal must point +Y");
  assertAllUpwardTriangles(ixGeo, "singleIntersectionPad", false);

  // three-mesh-bvh exact surface height query on sloped terrain plane
  const slopeGeo = new THREE.PlaneGeometry(100, 100, 8, 8);
  slopeGeo.rotateX(-Math.PI / 2);
  const sp = slopeGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getX(i) * 0.2);
  sp.needsUpdate = true;
  const bvh = new MeshBVH(slopeGeo);
  const ray = new THREE.Ray(new THREE.Vector3(25, 100, 0), new THREE.Vector3(0, -1, 0));
  const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
  assert.ok(hit && Math.abs(hit.point.y - 5.0) < 0.05, `MeshBVH must return exact slope height ~5.0, got ${hit?.point?.y}`);

  // Yuka crowd controller separation & steering stability
  const testAgents = [
    { id: "a", x: 0, z: 0, speed: 1.5, heading: 0, loop: false, kind: "sidewalk", pts: [[0, 0], [20, 0]] },
    { id: "b", x: 0.2, z: 0.1, speed: 1.5, heading: 0, loop: false, kind: "sidewalk", pts: [[0, 0], [20, 0]] },
  ];
  const initDist = Math.hypot(testAgents[1].x - testAgents[0].x, testAgents[1].z - testAgents[0].z);
  const crowd = createYukaCrowdController(testAgents, [{ x: 10, z: 0, r: 1.4 }]);
  for (let s = 0; s < 20; s++) crowd.step(0.05);
  const afterDist = Math.hypot(testAgents[1].x - testAgents[0].x, testAgents[1].z - testAgents[0].z);
  assert.ok(Number.isFinite(testAgents[0].x) && Number.isFinite(testAgents[1].z), "Yuka positions must stay finite");
  assert.ok(afterDist > initDist, `Yuka SeparationBehavior must separate stacked walkers (${initDist.toFixed(2)} -> ${afterDist.toFixed(2)})`);

  // clipPolylineOutsideBoxes splits a road crossing an HD district cleanly at its borders
  const clipped = clipPolylineOutsideBoxes([[0, 50], [100, 50]], [{ minX: 30, maxX: 70, minZ: 20, maxZ: 80 }], 2.0);
  assert.equal(clipped.length, 2, "road crossing an HD box must split into 2 outer segments");
  assert.ok(clipped[0][clipped[0].length - 1][0] <= 32.5, "left segment must stop at HD border + pad");
  assert.ok(clipped[1][0][0] >= 67.5, "right segment must resume at HD border - pad");

  // filterMicroRoadStubs removes disconnected short stubs while preserving connected roads
  const stubFiltered = filterMicroRoadStubs([
    { w: 2, cls: 5, isBridge: false, pts: [[0, 0], [1.5, 0]] }, // isolated stub
    { w: 4, cls: 2, isBridge: false, pts: [[10, 0], [40, 0]] }, // main road
  ], 3.5);
  assert.equal(stubFiltered.length, 1, "isolated micro-stub must be removed");

  // Clustered dual-carriageway intersection polygon merges real-scale 4 corners (~4.4u apart) into 1 convex hull covering center (0,0)
  const dualIx = [
    { x: -2.2, z: -2.2, r: 2.66, tier: "brt_arterial" },
    { x: 2.2, z: -2.2, r: 2.66, tier: "brt_arterial" },
    { x: 2.2, z: 2.2, r: 2.66, tier: "arterial" },
    { x: -2.2, z: 2.2, r: 2.66, tier: "arterial" },
  ];
  const dualGeo = buildIntersectionPolygonGeo(dualIx, [
    { tier: "brt_arterial", w: 4, pts: [[-20, -2.2], [20, -2.2]] },
    { tier: "brt_arterial", w: 4, pts: [[-20, 2.2], [20, 2.2]] },
    { tier: "arterial", w: 4, pts: [[-2.2, -20], [-2.2, 20]] },
    { tier: "arterial", w: 4, pts: [[2.2, -20], [2.2, 20]] },
  ], () => 0, { armPad: 0.08, clusterDist: 6.5, maxClusterRadius: 8.5 });
  assert.ok(dualGeo && dualGeo.attributes.position.count >= 6, "clustered dual-carriageway intersection must emit triangles");
  assertAllUpwardTriangles(dualGeo, "clusteredDualIntersectionPad", false);
  // Check center (0,0) is covered by verifying a triangle bounding box spans both sides of 0,0
  const dp = dualGeo.attributes.position.array;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < dp.length; i += 3) {
    if (dp[i] < minX) minX = dp[i];
    if (dp[i] > maxX) maxX = dp[i];
    if (dp[i + 2] < minZ) minZ = dp[i + 2];
    if (dp[i + 2] > maxZ) maxZ = dp[i + 2];
  }
  assert.ok(minX < -2.2 && maxX > 2.2 && minZ < -2.2 && maxZ > 2.2, "clustered hull must span across all 4 dual-carriageway corners");

  // 계층별 클러스터링: 8u 떨어진 local 노드 2개는 clusterDist=6.5 이어도 중앙(0,0)을 덮지 않아야 한다.
  const localPairGeo = buildIntersectionPolygonGeo(
    [
      { x: -4, z: 0, r: 1.8, tier: "local" },
      { x: 4, z: 0, r: 1.8, tier: "local" },
    ],
    [
      { tier: "local", w: 2.5, pts: [[-12, 0], [-4, 0]] },
      { tier: "local", w: 2.5, pts: [[4, 0], [12, 0]] },
    ],
    () => 0,
    { armPad: 0.08, clusterDist: 6.5, maxClusterRadius: 8.5 }
  );
  assert.ok(localPairGeo && localPairGeo.attributes.position.count >= 6, "local pair must emit separate pads");
  assertAllUpwardTriangles(localPairGeo, "localPairPads", false);
  const phantomPad = buildIntersectionPolygonGeo(
    [{ x: 0, z: 0, r: 1.8, tier: "local" }],
    [{ tier: "local", w: 2, pts: [[-3, 2], [3, 2]] }],
    () => 0,
  );
  assert.equal(phantomPad, null, "a nearby unconnected street must not create a pad across a sidewalk");
  const lp = localPairGeo.attributes.position.array;
  for (let i = 0; i < lp.length; i += 9) {
    const tMinX = Math.min(lp[i], lp[i + 3], lp[i + 6]);
    const tMaxX = Math.max(lp[i], lp[i + 3], lp[i + 6]);
    assert.ok(!(tMinX < -0.5 && tMaxX > 0.5), `local nodes 8u apart must not merge across center (tMinX=${tMinX}, tMaxX=${tMaxX})`);
  }
}

// 2. Validate ALL 21 HD Districts (non-overlapping bounds, rich schema, rally clearance!)
assert.equal(SEOUL_HD_DISTRICTS.length, 21, "Must register 21 real Seoul HD districts");
for (let i = 0; i < SEOUL_HD_DISTRICTS.length; i++) {
  for (let j = i + 1; j < SEOUL_HD_DISTRICTS.length; j++) {
    const a = SEOUL_HD_DISTRICTS[i].bounds;
    const b = SEOUL_HD_DISTRICTS[j].bounds;
    const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
    const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
    assert.ok(!(overlapX > 1 && overlapZ > 1), `HD districts overlap: ${SEOUL_HD_DISTRICTS[i].id} vs ${SEOUL_HD_DISTRICTS[j].id}`);
  }
}

// 2b. Validate all 10 Seoul Fountains & all 20 District Hero GLB entries exist on disk
assert.ok(SEOUL_FOUNTAINS.length >= 10, `Expected >= 10 strategic Seoul fountains, got ${SEOUL_FOUNTAINS.length}`);
for (const f of SEOUL_FOUNTAINS) {
  assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z), `Fountain ${f.id} must have finite coordinates`);
}
assert.ok(ALL_DISTRICT_HERO_DEFS.length >= 20, `Expected >= 20 district hero GLBs, got ${ALL_DISTRICT_HERO_DEFS.length}`);
for (const h of ALL_DISTRICT_HERO_DEFS) {
  const glbPath = path.join(rootDir, "site/public", h.url);
  assert.ok(fs.existsSync(glbPath), `Missing Blender hero GLB: ${glbPath}`);
  assert.ok(fs.statSync(glbPath).size > 2048, `Corrupt/empty GLB: ${glbPath}`);
}

const protectedSpots = [
  { label: "RallyStartPose", x: RALLY_START_POSE.x, z: RALLY_START_POSE.z },
  ...RALLY_CHECKPOINTS.map((g) => ({ label: g.id, x: g.x, z: g.z })),
  ...TURBO_PAD_SPOTS.map((p) => ({ label: p.id, x: p.x, z: p.z })),
];

let grandBuildings = 0;
let grandRoads = 0;
let grandIx = 0;
let grandCW = 0;
let grandBus = 0;
let grandSub = 0;
const summary = [];
const expectedStationRoutes = { yeouido_noryangjin: 1, jongno_gwanghwamun: 3, yongsan_namsan: 2 };

for (const d of SEOUL_HD_DISTRICTS) {
  const fullPath = path.join(rootDir, "site/public", d.dataUrl);
  assert.ok(fs.existsSync(fullPath), `Missing HD district file: ${fullPath}`);
  const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  assert.equal(data.district, d.id, `District ID mismatch for ${d.id}`);
  const stationRoutes = getStationRoutes(data);
  assert.equal(stationRoutes.length, expectedStationRoutes[d.id] ?? 0);
  for (const route of stationRoutes) {
    const { points, heights } = gradeStationRoute(route, () => 0);
    assert.deepEqual(points[0], route.points[0]);
    assert.deepEqual(points.at(-1), route.points.at(-1));
    if (route.ramp[0]) assert.equal(heights[0], 0.16);
    if (route.ramp[1]) assert.equal(heights.at(-1), 0.16);
    assert.ok(Math.max(...heights) > route.rise * 0.7);
    assert.ok(heights.every((y, i) => !i || Math.abs(y - heights[i - 1]) < 0.55), `${route.id} has an abrupt step`);
  }
  const isRiverfrontStrip = d.id === "seongsu_ttukseom_gangbyeon";
  assert.ok(Array.isArray(data.buildings) && data.buildings.length >= 350, `${d.id}: buildings < 350 (${data.buildings?.length})`);
  assert.ok(Array.isArray(data.roads) && data.roads.length >= (isRiverfrontStrip ? 250 : 400), `${d.id}: roads too low (${data.roads?.length})`);
  assert.ok(Array.isArray(data.intersections) && data.intersections.length >= (isRiverfrontStrip ? 50 : 150), `${d.id}: intersections too low (${data.intersections?.length})`);
  assert.ok(Array.isArray(data.parks) && data.parks.length >= 10, `${d.id}: parks < 10`);

  const nonHero = data.buildings.filter((b) => b.isHero !== 1);
  const bldIndex = buildCollisionIndex(nonHero.map((b) => ({ pts: b.pts, topY: b.h })));
  for (const sp of protectedSpots) {
    const hit = resolveCarCollisions(bldIndex, { x: sp.x, y: 0, z: sp.z, heading: 0, speed: 0 }, 1.0);
    assert.equal(hit.hit, false, `${d.id} building collides with ${sp.label} at (${sp.x},${sp.z})`);
  }

  // Verify snapToSidewalkCurb clears ALL valid bus stops & subway exits off arterial/collector carriageways
  const driveRoads = data.roads.filter((r) => !r.bridge && (r.tier === "brt_arterial" || r.tier === "arterial" || r.tier === "collector"));
  const checkFurnitureCleared = (items, extraClear, label) => {
    for (const item of items || []) {
      const sn = snapToSidewalkCurb(item.x, item.z, driveRoads, { extraClear, maxPasses: 6 });
      if (!sn.valid) continue; // Trapped items are skipped at runtime in SeoulHDDistrictBuilder
      for (const r of driveRoads) {
        const minReq = (Number(r.w) || 6.0) * 0.5 + 0.95;
        for (let j = 0; j < r.pts.length - 1; j++) {
          const a = r.pts[j], b = r.pts[j + 1];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const lenSq = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((sn.x - a[0]) * dx + (sn.z - a[1]) * dz) / lenSq));
          const dist = Math.hypot(sn.x - (a[0] + dx * t), sn.z - (a[1] + dz * t));
          assert.ok(dist >= minReq - 1e-3, `${d.id} ${label} valid snap intrudes roadway (${dist.toFixed(2)} < ${minReq.toFixed(2)})`);
        }
      }
    }
  };
  checkFurnitureCleared(data.busStops, 1.45, "busStop");
  checkFurnitureCleared(data.subwayExits, 1.55, "subwayExit");

  // Also test dual-carriageway median escape
  if (d.id === "yeongdeungpo") {
    const dualRoads = [
      { tier: "brt_arterial", w: 6, pts: [[0, -4], [40, -4]] },
      { tier: "brt_arterial", w: 6, pts: [[0, 4], [40, 4]] },
    ];
    const medSnap = snapToSidewalkCurb(20, 0, dualRoads, { extraClear: 1.45, maxPasses: 6 });
    assert.equal(medSnap.valid, true, "Dual-carriageway median point must snap cleanly outside both carriageways");
    assert.ok(Math.abs(medSnap.z) >= 8.0, `Expected dual-carriageway escape |z| >= 8.0, got ${medSnap.z}`);
  }

  grandBuildings += nonHero.length;
  grandRoads += data.roads.length;
  grandIx += data.intersections.length;
  grandCW += (data.crosswalks || []).length;
  grandBus += (data.busStops || []).length;
  grandSub += (data.subwayExits || []).length;
  summary.push({ id: d.id, buildings: nonHero.length, roads: data.roads.length, ix: data.intersections.length });
}

// 3. Validate 17 primary Han River/Saetgang bridges & major bridge deduplication
const _res = 256, _size = 4600;
const _heights = new Float32Array((_res + 1) * (_res + 1));
for (let iz = 0; iz <= _res; iz++) {
  const wz = (iz / _res - 0.5) * _size;
  for (let ix = 0; ix <= _res; ix++) {
    const wx = (ix / _res - 0.5) * _size;
    let h = 0;
    for (const hill of SEOUL_HILLS) {
      const dist = Math.hypot(wx - hill.x, wz - hill.z);
      if (dist < hill.radius) {
        const k = Math.cos((dist / hill.radius) * Math.PI * 0.5);
        h += hill.height * k * k;
      }
    }
    const rc = sampleSeoulRiverCarve(wx, wz);
    if (rc < 0) h = Math.min(0, h) + rc;
    _heights[iz * (_res + 1) + ix] = h;
  }
}
const getH = (x, z) => {
  const fx = Math.max(0, Math.min(1, (x + 2300) / 4600)) * _res;
  const fz = Math.max(0, Math.min(1, (z + 2300) / 4600)) * _res;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(_res, x0 + 1), z1 = Math.min(_res, z0 + 1);
  const tx = fx - x0, tz = fz - z0, s = _res + 1;
  return (_heights[z0 * s + x0] * (1 - tx) + _heights[z0 * s + x1] * tx) * (1 - tz) + (_heights[z1 * s + x0] * (1 - tx) + _heights[z1 * s + x1] * tx) * tz;
};
const rbs = resolveSeoulBridgeSpans(getH, SEOUL_WATER_LEVEL);
assert.equal(rbs.length, SEOUL_BRIDGES.filter((b) => b.style !== "truss").length);

{
  const ydp = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/yeongdeungpo_hd.json"), "utf8"));
  const index = buildStreetIndex([...osmWorld.roads.map(unpackOSMRoad), ...ydp.roads]);
  const accesses = resolveBridgeAccess(rbs, index, getH, SEOUL_WATER_LEVEL);
  assert.equal(accesses.length, rbs.length * 2, "each real road bridge needs two land connections");
  for (const access of accesses) {
    assert.ok(index.clearance(...access.end) <= 0.01, `${access.bridgeId}: the merge must reach mapped asphalt`);
    assert.ok(getH(...access.end) > SEOUL_WATER_LEVEL, `${access.bridgeId}: the merge must reach land`);
    const points = access.points;
    for (let i = 1; i < points.length; i++) {
      const dx = points[i][0] - points[i - 1][0];
      const dz = points[i][1] - points[i - 1][1];
      assert.ok(Number.isFinite(access.heights[i]) && Math.abs(access.heights[i] - access.heights[i - 1]) / Math.hypot(dx, dz) < 0.25,
        `${access.bridgeId}: the merge must avoid a sudden step`);
    }
  }

  const bans = rbs.find((bridge) => bridge.id === "bridge-banpo");
  const neededY = SEOUL_WATER_LEVEL + SEOUL_NAVIGATION_CLEARANCE;
  assert.ok(getJamsuDeckHeight(bans, bans.navigation.center, SEOUL_WATER_LEVEL) - 0.42 >= neededY);
  assert.ok(getJamsuDeckHeight(bans, bans.deckStart, SEOUL_WATER_LEVEL) < neededY, "the bank side of Jamsu Bridge keeps a low profile");
  for (const rb of rbs.filter(({ style }) => style !== "saetgang_girder")) {
    const soffit = rb.deckY + 0.14 - (rb.style === "cheongdam_double_rail" ? 2.675 : 1.61);
    assert.ok(soffit >= neededY, `${rb.id}: navigation clearance`);
    const piers = getBridgePierStations(rb.deckStart, rb.deckEnd, 8, rb.navigation);
    assert.ok(piers.every((s) => s <= rb.navigation.start || s >= rb.navigation.end), `${rb.id}: navigation span is obstructed`);
  }
  for (const railBridge of SEOUL_RAIL_BRIDGES) {
    const piers = resolveRailBridgePiers(railBridge, getH, SEOUL_WATER_LEVEL);
    assert.ok(piers.some((pier, i) => i > 0 && pier.s - piers[i - 1].s > 28), `${railBridge.id}: rail piers leave a navigation opening`);
  }

  const travel = Object.assign(Object.create(TerrainAndPathEngine.prototype), {
    waterLevel: SEOUL_WATER_LEVEL,
    getExactSurfaceHeightAt: () => 0,
    _resolvedBridges: [],
    _pathDeckSegments: [],
    _externalDeckSegments: new Map(),
    _deckCell: 40,
  });
  travel.registerExternalDeckSegments(collectStreetDeck([[-6, 0], [6, 0]], [3.6, 3.6], 2), "viaduct");
  travel.registerExternalDeckSegments(collectStreetDeck([[0, -6], [0, 6]], [1.8, 1.8], 0.6, true), "walkway");
  assert.equal(travel.getBridgeDeckHeightAt(0, 0), 3.6);
  assert.equal(travel.getWalkableHeightAt(0, 0, 1.8), 1.8);
  assert.equal(travel.getWalkableHeightAt(0, 0, 0.15), 0, "street-level travelers must pass under both decks");
  assert.equal(travel.getBridgeDeckHeightAt(0, 0, 0.2, 2.4), null, "cars cannot climb onto the footbridge");
  assert.equal(travel.getBridgeDeckHeightAt(0, 3), null, "deck queries must stop at the rendered edge");

  const banks = splitStreetOnDryLand([[0, 0], [33, 0]], (x) => x > 10 && x < 25 ? -2 : 0);
  assert.equal(banks.length, 2, "a surface road crossing a broad channel retains a connection on each bank");
  assert.ok(banks[0].at(-1)[0] <= 10 && banks[1][0][0] >= 25);
}

// Validate outer seoul_osm_world.json buildings stay clear of rally start, checkpoints & turbo pads
{
  const outerBlds = [];
  for (const raw of osmWorld.buildings || []) {
    if (!Array.isArray(raw) || raw.length < 9) continue;
    const pts = [];
    for (let i = 3; i + 1 < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
    outerBlds.push({ pts, topY: Number(raw[0]) || 6 });
  }
  const outerIdx = buildCollisionIndex(outerBlds);
  for (const sp of protectedSpots) {
    const hit = resolveCarCollisions(outerIdx, { x: sp.x, y: 0, z: sp.z, heading: 0, speed: 0 }, 1.0);
    assert.equal(hit.hit, false, `outer OSM building collides with ${sp.label} at (${sp.x},${sp.z})`);
  }
}
for (const rb of rbs) {
  const midS = (rb.deckStart + rb.deckEnd) * 0.5;
  const midX = rb.x1 + rb.ux * midS;
  const midZ = rb.z1 + rb.uz * midS;
  assert.equal(isSegmentCoveredByMajorBridge([[midX - 5, midZ], [midX + 5, midZ]], rbs, 9, 5), true, `${rb.id}: midpoint must register covered`);
  assert.ok(Number.isFinite(evalBridgeElevationAtS(rb, rb.rampStart)), `${rb.id}: rampStart elevation must be finite`);
  assert.ok(Number.isFinite(evalBridgeElevationAtS(rb, rb.rampEnd)), `${rb.id}: rampEnd elevation must be finite`);
}

console.log("[PASS] All 21 Seoul HD Districts + 10 Fountains + 20 Hero GLBs + RoadGeometry + 17 Bridges Verified:", {
  districts: summary.length,
  grandBuildings,
  grandRoads,
  grandIx,
  grandCW,
  grandBus,
  grandSub,
  summary,
});
