#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  buildCollisionIndex,
  resolveCarCollisions,
  rectToPolygon,
  isWaterAt,
  computeSubSteps,
} from "../../site/src/pages/weeklyland/CarCollision.js";
import { stepSeoulVehicleKinematics, SEOUL_CARS } from "../../site/src/pages/weeklyland/SeoulVehicleEngine.js";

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

console.log("CarCollision + Seoul vehicle kinematics tests passed");
