#!/usr/bin/env node
import assert from "node:assert/strict";
import * as THREE from "three";
import { SeoulJetEngine, SEOUL_JET_SPECS, stepJetKinematics } from "../../site/src/pages/weeklyland/SeoulJetEngine.js";

// 1. 실측 레퍼런스 비례 및 스펙 무결성 검증
assert.equal(SEOUL_JET_SPECS.length, 2, "must include KF-21 and T-50B");
const kf21 = SEOUL_JET_SPECS[0];
const t50b = SEOUL_JET_SPECS[1];
assert.equal(kf21.id, "kf21-boramae");
assert.equal(t50b.id, "t50b-black-eagles");
assert.ok(Math.abs(kf21.lengthU / kf21.spanU - 16.9 / 11.2) < 0.03, "KF-21 ratio must match 16.9:11.2");
assert.ok(Math.abs(t50b.lengthU / t50b.spanU - 13.14 / 9.45) < 0.03, "T-50B ratio must match 13.14:9.45");
assert.equal(kf21.twinEngine, true, "KF-21 must be twin-engine");
assert.equal(t50b.twinEngine, false, "T-50B must be single-engine");

// 2. 씬 생성 및 KF-21 / T-50B 메시·dispose 검증
const scene = new THREE.Scene();
const mockTerrain = { waterLevel: -1, getHeightAt: () => 2.5 };
const jet = new SeoulJetEngine(scene, mockTerrain, {
  landmarkColliders: [{ x: 100, z: 100, radius: 14, topY: 110 }],
});

jet.enterJet(487, 622, 0.3, 2.5);
assert.equal(jet.active, true);
assert.ok(jet.getTelemetry().altitude >= 50, "spawn altitude must clear ground by ~50m");
assert.equal(jet.getTelemetry().kmh, 600);
assert.equal(jet.getTelemetry().maxKmh, 1350);
assert.equal(jet.getParticleEmissionState().nozzlePositions.length, 2, "KF-21 must expose 2 nozzles");
const modelScale = new THREE.Vector3().setFromMatrixScale(jet.getTelemetry().rootMatrixWorld);
assert.ok(Math.abs(modelScale.x - 0.85) < 1e-6 && Math.abs(modelScale.z - modelScale.x) < 1e-6);
const { position: wingPosition, uv: wingUv } = scene.getObjectByName("SeoulJet_kf21-boramae")
  .getObjectByName("Swept wing").geometry.attributes;
const wingHeight = (include) => {
  const values = [];
  for (let i = 0; i < wingUv.count; i++) {
    if (include(wingUv.getX(i))) values.push(wingPosition.getY(i));
  }
  return Math.max(...values) - Math.min(...values);
};
assert.ok(wingHeight((u) => u > 0.93) < wingHeight((u) => u < 0.1) * 0.58, "outer wing must taper to a thin edge");

const swapped = jet.cycleJet(1);
assert.equal(swapped.id, "t50b-black-eagles");
assert.equal(jet.getTelemetry().maxKmh, 1310);
assert.equal(jet.getParticleEmissionState().nozzlePositions.length, 1, "T-50B must expose 1 nozzle");
assert.ok(Math.abs(new THREE.Vector3().setFromMatrixScale(jet.getTelemetry().rootMatrixWorld).x - 0.86) < 1e-6);
jet.cycleJet(1); // back to KF-21

// 3. 피치 클램프 + 애프터버너 마하 1.0 돌파 검증
let boomCount = 0;
let maxApproach = 0;
const pressureFronts = scene.getObjectByName("Sonic pressure fronts");
assert.equal(pressureFronts.geometry.instanceCount, 3);
for (let i = 0; i < 120; i++) {
  jet.update(1 / 30, { forward: true, afterburner: true }, { isNight: false, presentationDt: 1 / 30 });
  const t = jet.getTelemetry();
  assert.ok(t.pitchDeg <= 48 && t.pitchDeg >= -48, `pitch must clamp safely, got ${t.pitchDeg}`);
  assert.ok(Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.z), "coords must stay finite");
  if (t.sonicApproach > maxApproach) maxApproach = t.sonicApproach;
  if (t.crossedMach1) {
    boomCount++;
    assert.equal(t.sonicProgress, 0);
    assert.equal(pressureFronts.visible, true);
  }
}
assert.equal(boomCount, 1, "afterburner must trigger one sonic boom during sustained acceleration");
assert.ok(maxApproach >= 0.48, `sonicApproach must ramp before Mach 1, got ${maxApproach}`);
assert.equal(jet.getTelemetry().kmh, 1350);
assert.equal(jet.getTelemetry().sonicProgress, null);
assert.equal(pressureFronts.visible, false, "pressure fronts must expire after the shockwave");

// 4. 에어브레이크 감속 + 배럴롤 & 연막 토글 검증
const rollRes = jet.triggerBarrelRollAndSmoke();
assert.equal(rollRes.barrelRoll, true);
assert.equal(rollRes.smokeActive, true);
const speedBeforeBrake = jet.getTelemetry().kmh;
for (let i = 0; i < 90; i++) {
  jet.update(1 / 30, { airbrake: true }, { isNight: false });
}
assert.ok(jet.getTelemetry().kmh < speedBeforeBrake - 300, "airbrake must substantially decelerate jet");

// 5. GPWS 저고도 안전 보호 검증
const lowState = {
  x: 0, y: 11, z: 0, vx: 0, vy: 0, vz: 0, speed: 50, kmh: 650, mach: 0.53,
  heading: 0, pitch: -0.7, bankRoll: 0, barrelRollTimer: 0, barrelRollOffset: 0,
  abFuel: 100, abActive: false, airbrake: false, smokeActive: false,
  pullUpWarning: false, perimeterWarning: false, crossedMach1: false, vaporTimer: 0,
  bumpThisFrame: false, altitude: 12,
};
stepJetKinematics(lowState, { backward: true }, 0.05, kf21, { groundY: 5, waterLevel: -1 });
assert.ok(lowState.y >= 17, `GPWS must hold >= 12m over ground (17m), got ${lowState.y}`);
assert.equal(lowState.pullUpWarning, true, "GPWS pullUpWarning must trigger at low altitude");

const nearMachState = { ...lowState, kmh: 1224, mach: 1224 / 1225, sonicArmed: false };
stepJetKinematics(nearMachState, { afterburner: true }, 0.01, kf21);
assert.equal(nearMachState.crossedMach1, false, "speed jitter around Mach 1 must not retrigger a boom");
for (let i = 0; i < 20; i++) stepJetKinematics(nearMachState, { airbrake: true }, 0.02, kf21);
assert.equal(nearMachState.sonicArmed, true, "falling below the rearm threshold permits another boom");

// 6. 도심 경계 자동 복귀 + 고층 빌딩 반발 + 한강 착륙 안전 복귀 검증
const edgeState = { ...lowState, x: 2250, y: 120, z: 0, heading: Math.PI * 0.5, pitch: 0 };
stepJetKinematics(edgeState, {}, 0.05, kf21, { groundY: 0, waterLevel: -1 });
assert.equal(edgeState.perimeterWarning, true, "perimeterWarning must trigger beyond city soft radius");

const towerState = { ...lowState, x: 102, y: 50, z: 100 };
stepJetKinematics(towerState, {}, 0.016, kf21, {
  groundY: 0, waterLevel: -1, landmarkColliders: [{ x: 100, z: 100, radius: 14, topY: 110 }],
});
assert.equal(towerState.bumpThisFrame, true, "landmark tower deflection must trigger");
assert.ok(Math.hypot(towerState.x - 100, towerState.z - 100) >= 20, "must push outside tower clearance");

// 7. dispose 메모리 정리 검증
jet.exitJet();
assert.equal(jet.active, false);
jet.dispose();
assert.equal(scene.children.length, 0, "dispose must remove jet group from scene");

console.log("[PASS] SeoulJetEngine KF-21 & T-50B unit tests passed", {
  kf21Ratio: Number((kf21.lengthU / kf21.spanU).toFixed(3)),
  t50bRatio: Number((t50b.lengthU / t50b.spanU).toFixed(3)),
  boomCount,
  brakedKmh: jet.getTelemetry().kmh,
  gpwsFloorY: Number(lowState.y.toFixed(2)),
});
