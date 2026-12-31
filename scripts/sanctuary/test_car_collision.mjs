#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  buildCollisionIndex,
  resolveCarCollisions,
  resolveBridgeGuardrails,
  rectToPolygon,
  isWaterAt,
  computeSubSteps,
} from "../../site/src/pages/weeklyland/CarCollision.js";
import { stepSeoulVehicleKinematics, SEOUL_CARS } from "../../site/src/pages/weeklyland/SeoulVehicleEngine.js";
import {
  installOSMLandmask,
  sampleSeoulRiverCarve,
  resolveSeoulBridgeSpans,
  sampleResolvedBridgesHeight,
  computeRampedPolylineElevations,
  isPolygonClearOfRoads,
  SEOUL_BRIDGES,
  SEOUL_HILLS,
  SEOUL_WORLD_SIZE,
  SEOUL_WORLD_RES,
  SEOUL_WATER_LEVEL,
  SEOUL_BRIDGE_DECK_OFFSET,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";

const R = 1.65;
const mkState = (over = {}) => ({ x: 0, y: 0, z: 0, heading: 0, speed: 0, ...over });

// 1. 외부 접근: 사각 건물 벽에서 반경만큼 밀려나고 정면 충돌 시 감속
{
  const idx = buildCollisionIndex([{ pts: rectToPolygon(-5, 5, 10, 20), topY: 30 }]);
  const s = mkState({ z: 9, speed: 40, heading: 0 }); // +z 방향으로 벽을 향함
  const r = resolveCarCollisions(idx, s, R);
  assert.ok(r.hit && r.impact > 30, "head-on impact must register");
  assert.ok(Math.abs(s.z - (10 - R)) < 1e-6, `pushed out to wall - radius, got z=${s.z}`);
  assert.ok(s.speed < 40 * 0.75, "head-on collision must slow car");
}

// 2. 길쭉한 건물 끝에서 원형 근사로는 막히던 지점이 폴리곤 충돌에서는 통과(허공 충돌 제거)
{
  const idx = buildCollisionIndex([{ pts: rectToPolygon(0, 40, 0, 4), topY: 20 }]);
  const s = mkState({ x: 41.8 + 0.1, z: 2, heading: Math.PI * 0.5, speed: 10 }); // 짧은 변 바깥 1.9m
  const r = resolveCarCollisions(idx, s, R);
  assert.equal(r.hit, false, "no phantom collision beyond a long building end");
}

// 3. 내부 포함 → 가장 가까운 변으로 탈출
{
  const idx = buildCollisionIndex([{ pts: rectToPolygon(0, 10, 0, 10), topY: 25 }]);
  const s = mkState({ x: 9, z: 5, heading: 0, speed: 5 });
  resolveCarCollisions(idx, s, R);
  assert.ok(s.x >= 10 + R - 1e-6, `must exit through nearest (east) wall, x=${s.x}`);
}

// 4. 지붕 착지: 충분히 높으면 충돌 없이 roofY 반환
{
  const idx = buildCollisionIndex([{ pts: rectToPolygon(0, 10, 0, 10), topY: 8 }]);
  const s = mkState({ x: 5, y: 7.5, z: 5 });
  const r = resolveCarCollisions(idx, s, R);
  assert.equal(r.roofY, 8);
  assert.equal(r.hit, false);
  assert.equal(s.x, 5);
}

// 5. 터널링 방지: 부스트 속도 82 m/s, dt 0.05 → 4.1m/프레임. 서브스텝 없이는 3m 건물을 통과, 서브스텝이면 정지
{
  const tiny = [{ pts: rectToPolygon(-1.5, 1.5, 20, 23), topY: 20 }];
  const run = (sub) => {
    const idx = buildCollisionIndex(tiny);
    const s = mkState({ z: 14, heading: 0, speed: 82 });
    for (let f = 0; f < 6; f++) {
      const n = sub ? computeSubSteps(s.speed, 0.05) : 1;
      for (let i = 0; i < n; i++) {
        s.z += s.speed * (0.05 / n);
        resolveCarCollisions(idx, s, R);
      }
    }
    return s;
  };
  assert.ok(run(false).z > 23, "baseline (no substeps) tunnels through small building");
  assert.ok(run(true).z < 20, "substeps must stop the car in front of the building");
}

// 6. 서브스텝 계산 경계값
assert.equal(computeSubSteps(0, 0.05), 1);
assert.equal(computeSubSteps(82, 0.05), 5);
assert.equal(computeSubSteps(500, 0.05), 8);

// 7. 수면 판정: 육지/다리 = false, 수면 = true
{
  const mk = (h, walk) => ({ waterLevel: -0.7, getHeightAt: () => h, getWalkableHeightAt: () => walk });
  assert.equal(isWaterAt(mk(2, 2), 0, 0), false, "land");
  assert.equal(isWaterAt(mk(-3, -0.7 + 0.15), 0, 0), true, "river");
  assert.equal(isWaterAt(mk(-3, -0.7 + 2.65), 0, 0), false, "bridge deck");
}

// 8. 월드 경계 충돌 시 속도 감소
{
  const car = SEOUL_CARS[0];
  const s = {
    x: 459.9, y: 0, z: 0, vy: 0, speed: 50, heading: Math.PI * 0.5, grounded: true, coyoteTimer: 0.12,
    jumpBufferTimer: 0, jumpsUsed: 0, airTime: 0, airFlipTimer: 0, rampCooldown: 0, nitro: 100,
    boosting: false, drifting: false, braking: false, driftAngle: 0, steerVisual: 0, bodyRoll: 0,
    bodyPitch: 0, bounceOffset: 0, wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
  };
  stepSeoulVehicleKinematics(s, { forward: true }, car, 0.05, { groundY: 0, worldBound: 460 });
  assert.equal(s.x, 460);
  assert.ok(s.speed < 25, `world bound must bleed speed, got ${s.speed}`);
}

// 9. 키네마틱스: 점프 → 이중 점프 → 착지 이벤트 (회귀 방지)
{
  const car = SEOUL_CARS[0];
  const s = {
    x: 0, y: 0, z: 0, vy: 0, speed: 20, heading: 0, grounded: true, coyoteTimer: 0.12,
    jumpBufferTimer: 0, jumpsUsed: 0, airTime: 0, airFlipTimer: 0, rampCooldown: 0, nitro: 100,
    boosting: false, drifting: false, braking: false, driftAngle: 0, steerVisual: 0, bodyRoll: 0,
    bodyPitch: 0, bounceOffset: 0, wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
  };
  const ev1 = stepSeoulVehicleKinematics(s, { forward: true, jumpPressed: true }, car, 0.016, { groundY: 0 });
  assert.ok(ev1.jumped && !s.grounded && s.vy > 0, "first jump");
  const ev2 = stepSeoulVehicleKinematics(s, { forward: true, jumpPressed: true }, car, 0.016, { groundY: 0 });
  assert.ok(ev2.doubleJumped && s.jumpsUsed === 2, "double jump");
  let landed = false;
  for (let i = 0; i < 200 && !landed; i++) landed = stepSeoulVehicleKinematics(s, {}, car, 0.016, { groundY: 0 }).landed;
  assert.ok(landed && s.grounded && s.y === 0, "must land back on the ground");
}

// 9.5. 부스터 사용량/충전 밸런스 검증 (소모 38/s, 최소 점화 18%, 저속 자연충전 3.2/s)
{
  const car = SEOUL_CARS[0];
  const s = {
    x: 0, y: 0, z: 0, vy: 0, speed: 15, heading: 0, velHeading: 0, grounded: true, coyoteTimer: 0.12,
    jumpBufferTimer: 0, jumpsUsed: 0, airTime: 0, airFlipTimer: 0, rampCooldown: 0, nitro: 100,
    boosting: false, drifting: false, handbrakeDrifting: false, driftTime: 0, driftBoostTimer: 0,
    braking: false, driftAngle: 0, steerVisual: 0, bodyRoll: 0, bodyPitch: 0, bounceOffset: 0,
    wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
  };
  for (let i = 0; i < 20; i++) stepSeoulVehicleKinematics(s, { forward: true, boost: true }, car, 0.05, { groundY: 0 });
  assert.ok(s.nitro >= 60 && s.nitro <= 64, `1s boost must burn ~38 nitro, left=${s.nitro}`);

  s.nitro = 15;
  s.boosting = false;
  stepSeoulVehicleKinematics(s, { forward: true, boost: true }, car, 0.05, { groundY: 0 });
  assert.equal(s.boosting, false, "boost must not ignite below 18% nitro");

  s.speed = 0;
  const startNitro = s.nitro;
  for (let i = 0; i < 20; i++) stepSeoulVehicleKinematics(s, {}, car, 0.05, { groundY: 0 });
  assert.ok(s.nitro - startNitro <= 3.5, `1s idle regen must be restrained (<=3.5), got ${s.nitro - startNitro}`);
}

// 10. 실제 런타임 Blender GLB 자산 무결성 (site/public/models/cars/): 휠 4개(전방 +Z) + 필수 머티리얼 규약
{
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../site/public/models/cars");
  for (const car of SEOUL_CARS) {
    const buf = fs.readFileSync(path.join(dir, `${car.id}.glb`));
    assert.equal(buf.toString("utf8", 0, 4), "glTF", `${car.id}.glb magic`);
    const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
    const wheels = json.nodes.filter((n) => /^Wheel_(FL|FR|RL|RR)$/.test(n.name || ""));
    assert.equal(wheels.length, 4, `${car.id}: 4 wheels`);
    assert.ok(wheels.filter((w) => w.name.startsWith("Wheel_F")).every((w) => w.translation[2] > 0), `${car.id}: front wheels at +Z`);
    const matNames = (json.materials || []).map((m) => m.name || "");
    for (const pat of [/CarPaint/i, /Glass/i, /Light/i, /Taillight/i]) {
      assert.ok(matNames.some((n) => pat.test(n)), `${car.id}: material matching ${pat}`);
    }
    assert.ok(buf.length > 40_000 && buf.length < 3 * 1024 * 1024, `${car.id}: GLB size out of bounds (${buf.length})`);
  }
}

// 11. 전 한강·샛강 교량(17개) 연속 경사로 등판, 무수면단절, 진입로 건물 차단 해제 & 폴리라인 램프 검증
{
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const osmPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../site/public/data/seoul_osm_world.json");
  const osm = JSON.parse(fs.readFileSync(osmPath, "utf8"));
  installOSMLandmask(osm);

  const size = SEOUL_WORLD_SIZE;
  const res = SEOUL_WORLD_RES;
  const stride = res + 1;
  const waterLevel = SEOUL_WATER_LEVEL;
  const heights = new Float32Array(stride * stride);
  for (let iz = 0; iz <= res; iz++) {
    const wz = (iz / res - 0.5) * size;
    for (let ix = 0; ix <= res; ix++) {
      const wx = (ix / res - 0.5) * size;
      let h = 0;
      for (const hill of SEOUL_HILLS) {
        const d = Math.hypot(wx - hill.x, wz - hill.z);
        if (d < hill.radius) {
          const k = Math.cos((d / hill.radius) * Math.PI * 0.5);
          h += hill.height * k * k;
        }
      }
      const rc = sampleSeoulRiverCarve(wx, wz);
      if (rc < 0) h = Math.min(0, h) + rc;
      heights[iz * stride + ix] = Number(h.toFixed(3));
    }
  }
  const getHeightAt = (x, z) => {
    const half = size * 0.5;
    const fx = Math.max(0, Math.min(1, (x + half) / size)) * res;
    const fz = Math.max(0, Math.min(1, (z + half) / size)) * res;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const x1 = Math.min(res, x0 + 1), z1 = Math.min(res, z0 + 1);
    const tx = fx - x0, tz = fz - z0;
    const h00 = heights[z0 * stride + x0], h10 = heights[z0 * stride + x1];
    const h01 = heights[z1 * stride + x0], h11 = heights[z1 * stride + x1];
    return (h00 + (h10 - h00) * tx) + ((h01 + (h11 - h01) * tx) - (h00 + (h10 - h00) * tx)) * tz;
  };

  const resolved = resolveSeoulBridgeSpans(getHeightAt, waterLevel);
  const expectedRoadBridges = SEOUL_BRIDGES.filter((b) => b.style !== "truss").length;
  assert.equal(resolved.length, expectedRoadBridges, "all 17 road bridges must resolve");

  const mockTerrain = {
    waterLevel,
    getHeightAt,
    getBridgeDeckHeightAt: (x, z) => sampleResolvedBridgesHeight(resolved, x, z, 2.4),
    getWalkableHeightAt(x, z) {
      const h = getHeightAt(x, z);
      const deckY = this.getBridgeDeckHeightAt(x, z);
      return deckY !== null ? Math.max(h, deckY) : Math.max(waterLevel + 0.15, h);
    },
  };

  const targetDeckY = waterLevel + SEOUL_BRIDGE_DECK_OFFSET;
  for (const rb of resolved) {
    let prevY = null;
    let maxStep = 0;
    let maxY = -Infinity;
    for (let s = rb.rampStart; s <= rb.rampEnd; s += 2) {
      const x = rb.x1 + rb.ux * s;
      const z = rb.z1 + rb.uz * s;
      const y = mockTerrain.getWalkableHeightAt(x, z);
      assert.equal(isWaterAt(mockTerrain, x, z), false, `${rb.id}: water trap at s=${s}`);
      if (y > maxY) maxY = y;
      if (prevY !== null) {
        const dy = Math.abs(y - prevY);
        if (dy > maxStep) maxStep = dy;
      }
      prevY = y;
    }
    const expectedDeckY = rb.style === "saetgang_girder" ? (waterLevel + 2.4) : targetDeckY;
    assert.ok(maxY >= expectedDeckY - 0.01, `${rb.id}: must reach deck height ${expectedDeckY}, got ${maxY}`);
    assert.ok(maxStep <= 0.35, `${rb.id}: ramp must be smooth (maxStep=${maxStep.toFixed(2)}m per 2m)`);
  }

  // OSM 건물 필터가 17개 교량 상판·진입 램프를 막는 건물을 0건으로 제거하는지 검증
  let blockedCount = 0;
  for (const rawB of osm.buildings) {
    const pts = [];
    for (let i = 3; i + 1 < rawB.length; i += 2) pts.push([rawB[i], rawB[i + 1]]);
    if (pts.length < 3 || !isPolygonClearOfRoads(pts, 1.4)) continue;
    let cx = 0, cz = 0;
    for (const [px, pz] of pts) { cx += px; cz += pz; }
    cx /= pts.length; cz /= pts.length;
    if (sampleResolvedBridgesHeight(resolved, cx, cz, 0.5) !== null) blockedCount++;
  }
  assert.equal(blockedCount, 0, `no OSM building may stand on bridge deck or approach ramp, found ${blockedCount}`);

  // 폴리라인 램프: 육지 구간은 평탄 유지, 수면 횡단 구간은 매끄럽게 등판
  const dryRes = computeRampedPolylineElevations([[0, 0], [20, 0], [40, 0]], () => 0, waterLevel);
  assert.equal(dryRes.hasElevated, false, "dry-land polyline must not float");

  const riverPts = [];
  for (let x = 0; x <= 120; x += 4) riverPts.push([x, 0]);
  const wetRes = computeRampedPolylineElevations(riverPts, (x) => (x >= 44 && x <= 76 ? -2.5 : 0), waterLevel);
  assert.equal(wetRes.hasElevated, true, "water-crossing polyline must elevate");
  for (let i = 1; i < wetRes.elev.length; i++) {
    assert.ok(Math.abs(wetRes.elev[i] - wetRes.elev[i - 1]) <= 0.55, `smooth polyline ramp at i=${i}`);
  }
  assert.ok(wetRes.elev[Math.floor(riverPts.length / 2)] >= targetDeckY - 0.01, "mid-river must be at deckY");
  assert.equal(wetRes.elev[0], 0, "dry approach start stays flush at 0");
  assert.equal(wetRes.elev[wetRes.elev.length - 1], 0, "dry approach end stays flush at 0");

  // 12. 교량 본선 측면 가드레일 충돌 해소(측면 추락 방지, 점프 월담 허용, 진입 램프/중앙선 무간섭)
  {
    const hannam = resolved.find((b) => b.id === "bridge-hannam");
    assert.ok(hannam, "bridge-hannam must exist");
    const midS = (hannam.deckStart + hannam.deckEnd) * 0.5;
    const halfW = hannam.width * 0.5;
    const carR = 1.05;
    const maxLat = halfW - 0.05 - carR;

    // 12a. 수면 본선 측면 난간 쪽으로 비스듬히 밀려나도 상판 안쪽으로 복귀하고 침수되지 않아야 함
    const edgeLat = halfW + 0.15;
    const driftCar = mkState({
      x: hannam.x1 + hannam.ux * midS + -hannam.uz * edgeLat,
      y: hannam.deckY + 0.22,
      z: hannam.z1 + hannam.uz * midS + hannam.ux * edgeLat,
      heading: Math.atan2(-hannam.uz, hannam.ux), // 난간 바깥 직각 방향
      velHeading: Math.atan2(-hannam.uz, hannam.ux),
      speed: 30,
    });
    const railHit = resolveBridgeGuardrails(resolved, driftCar, carR);
    assert.equal(railHit.hit, true, "guardrail must catch car drifting into bridge edge");
    assert.ok(railHit.impact > 20, `guardrail impact must register, got ${railHit.impact}`);
    const clampedLat = (driftCar.x - hannam.x1) * -hannam.uz + (driftCar.z - hannam.z1) * hannam.ux;
    assert.ok(Math.abs(clampedLat) <= maxLat + 1e-6, `car must be clamped inside lane (${clampedLat.toFixed(2)} <= ${maxLat.toFixed(2)})`);
    assert.equal(isWaterAt(mockTerrain, driftCar.x, driftCar.z), false, "clamped car remains safely above water");

    // 12b. 점프로 난간 상단(deckY + 1.25 초과)을 넘기면 월담 허용
    const jumpCar = mkState({
      x: hannam.x1 + hannam.ux * midS + -hannam.uz * edgeLat,
      y: hannam.deckY + 1.8,
      z: hannam.z1 + hannam.uz * midS + hannam.ux * edgeLat,
      heading: Math.atan2(-hannam.uz, hannam.ux),
      speed: 25,
    });
    assert.equal(resolveBridgeGuardrails(resolved, jumpCar, carR).hit, false, "high jump must clear bridge guardrail");

    // 12c. 진입 경사로 구간(s < deckStart - 1)은 측면 교차도로 주행을 막지 않아야 함
    const rampS = hannam.rampStart + 6;
    const rampCar = mkState({
      x: hannam.x1 + hannam.ux * rampS + -hannam.uz * edgeLat,
      y: hannam.deckY,
      z: hannam.z1 + hannam.uz * rampS + hannam.ux * edgeLat,
      heading: 0,
      speed: 20,
    });
    assert.equal(resolveBridgeGuardrails(resolved, rampCar, carR).hit, false, "approach ramp must not block side cross-traffic");

    // 12d. 모든 17개 교량 중앙선 직진 주행 시 가드레일 오탐 0건
    for (const rb of resolved) {
      const sMid = (rb.deckStart + rb.deckEnd) * 0.5;
      const centerCar = mkState({
        x: rb.x1 + rb.ux * sMid,
        y: rb.deckY + 0.22,
        z: rb.z1 + rb.uz * sMid,
        heading: rb.yaw,
        speed: 34,
      });
      assert.equal(resolveBridgeGuardrails(resolved, centerCar, carR).hit, false, `${rb.id}: centerline must not hit guardrail`);
    }
  }
}

console.log("CarCollision + Seoul vehicle kinematics + 17-bridge ramp & guardrail tests passed");
