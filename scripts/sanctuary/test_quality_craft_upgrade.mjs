#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SEOUL_CARS, stepSeoulVehicleKinematics } from "../../site/src/pages/weeklyland/SeoulVehicleEngine.js";
import { stepHitStopAndTrauma } from "../../site/src/pages/weeklyland/ParkCameraRig.js";
import { AVATAR_KEYS } from "../../site/src/pages/weeklyland/CrowdAndAvatarEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

function parseGlb(relPath) {
  const fullPath = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Missing GLB: ${relPath}`);
  const buf = fs.readFileSync(fullPath);
  assert.equal(buf.toString("utf8", 0, 4), "glTF", `${relPath}: invalid glTF magic`);
  assert.equal(buf.readUInt32LE(4), 2, `${relPath}: expected glTF version 2`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));

  let totalTris = 0;
  let globalMinY = Infinity;
  let globalMaxY = -Infinity;
  for (const node of gltf.nodes || []) {
    if (!Number.isInteger(node.mesh)) continue;
    const mesh = gltf.meshes?.[node.mesh];
    const ty = Array.isArray(node.translation) ? node.translation[1] : 0;
    for (const prim of mesh?.primitives || []) {
      const posAcc = gltf.accessors?.[prim.attributes?.POSITION];
      assert.ok(posAcc?.min && posAcc?.max, `${relPath}: primitive missing POSITION bounds`);
      for (const v of [...posAcc.min, ...posAcc.max]) {
        assert.ok(Number.isFinite(v), `${relPath}: non-finite vertex coordinate`);
      }
      if (posAcc.min[1] + ty < globalMinY) globalMinY = posAcc.min[1] + ty;
      if (posAcc.max[1] + ty > globalMaxY) globalMaxY = posAcc.max[1] + ty;
      if (Number.isInteger(prim.indices)) {
        totalTris += Math.round((gltf.accessors[prim.indices]?.count || 0) / 3);
      } else {
        totalTris += Math.round((posAcc.count || 0) / 3);
      }
    }
  }
  return {
    bytes: buf.length,
    kb: Number((buf.length / 1024).toFixed(1)),
    gltf,
    totalTris,
    globalMinY: Number(globalMinY.toFixed(3)),
    globalMaxY: Number(globalMaxY.toFixed(3)),
    nodeNames: (gltf.nodes || []).map((n) => n.name || ""),
    matNames: (gltf.materials || []).map((m) => m.name || ""),
    animNames: (gltf.animations || []).map((a) => a.name || ""),
  };
}

// 1. Validate Flagship Hero Car: seoul-ev.glb
const evHero = parseGlb("site/public/models/cars/seoul-ev.glb");
assert.ok(evHero.bytes <= 1.4 * 1024 * 1024, `seoul-ev.glb too large: ${evHero.kb} KB`);
assert.ok(evHero.totalTris >= 10000 && evHero.totalTris <= 35000, `seoul-ev.glb tris out of range: ${evHero.totalTris}`);
assert.ok(evHero.globalMinY >= -0.02 && evHero.globalMinY <= 0.08, `seoul-ev.glb must be grounded, minY=${evHero.globalMinY}`);
for (const reqWheel of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
  assert.ok(evHero.nodeNames.includes(reqWheel), `seoul-ev.glb missing wheel node ${reqWheel}`);
}
for (const reqMat of ["CarPaint", "CarGlass", "LEDHeadlight", "LEDTaillight"]) {
  assert.ok(evHero.matNames.includes(reqMat), `seoul-ev.glb missing PBR material ${reqMat}`);
}

// 2. Validate AI Traffic LOD: lod_seoul-ev.glb
const evLod = parseGlb("site/public/models/cars/lod_seoul-ev.glb");
assert.ok(evLod.bytes <= 220 * 1024, `lod_seoul-ev.glb too large: ${evLod.kb} KB`);
assert.ok(evLod.totalTris <= 4500, `lod_seoul-ev.glb tris too high: ${evLod.totalTris}`);
assert.ok(evLod.globalMinY >= -0.02, `lod_seoul-ev.glb must be grounded, minY=${evLod.globalMinY}`);

const featuredCars = {};
for (const id of ["crimson-sedan", "scarlet-coupe"]) {
  const spec = SEOUL_CARS.find((car) => car.id === id);
  assert.ok(spec?.glbPath && spec?.lodPath, `${id} must have separate hero and traffic assets`);
  const hero = parseGlb(`site/public/${spec.glbPath}`);
  const lod = parseGlb(`site/public/${spec.lodPath}`);
  assert.ok(hero.bytes <= 1.4 * 1024 * 1024, `${id}: hero size ${hero.kb} KiB`);
  assert.ok(hero.totalTris >= 10000 && hero.totalTris <= 35000, `${id}: hero tris ${hero.totalTris}`);
  assert.ok(lod.bytes < 220 * 1024 && lod.totalTris <= 4500, `${id}: traffic LOD over budget`);
  for (const wheel of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
    assert.ok(hero.nodeNames.includes(wheel), `${id}: missing wheel pivot ${wheel}`);
  }
  for (const mat of ["CarPaint", "CarGlass", "LEDHeadlight", "LEDTaillight"]) {
    assert.ok(hero.matNames.includes(mat), `${id}: missing PBR material ${mat}`);
  }
  assert.ok(
    (hero.gltf.images || []).every((img) => !img.uri) && (hero.gltf.buffers || []).every((buffer) => !buffer.uri),
    `${id} must load from a self-contained GLB`,
  );
  featuredCars[id] = { heroKiB: hero.kb, heroTris: hero.totalTris, lodKiB: lod.kb, lodTris: lod.totalTris };
}
console.log("[PASS] Featured Seoul garage assets", featuredCars);

// 3. Validate all 7 Blender v3 Characters (strand hair, articulated hands, 8 anims incl. Drive_Steer)
const expectedChars = [
  "Sera_Street",
  "Dohyun_Varsity",
  "Harin_Pastel",
  "Jihun_Creator",
  "Luna_CyberPop",
  "Minjae_Resort",
  "Kai_Driver",
];
assert.equal(AVATAR_KEYS.length, 7, "CrowdAndAvatarEngine must register all 7 avatars");
const charSummary = {};
for (const cid of expectedChars) {
  assert.ok(AVATAR_KEYS.includes(cid), `Missing ${cid} in AVATAR_KEYS`);
  const parsed = parseGlb(`site/public/assets/models/characters/${cid}.glb`);
  assert.ok(parsed.bytes <= 600 * 1024, `${cid}.glb exceeds 600 KB budget: ${parsed.kb} KB`);
  assert.ok((parsed.gltf.skins || []).length >= 1, `${cid}.glb must contain a skinned Armature`);
  for (const clip of ["Idle", "Walk", "Run", "Drive_Steer", "Wave"]) {
    assert.ok(
      parsed.animNames.some((n) => n.toLowerCase().includes(clip.toLowerCase())),
      `${cid}.glb missing animation clip '${clip}', got ${JSON.stringify(parsed.animNames)}`
    );
  }
  charSummary[cid] = { kb: parsed.kb, tris: parsed.totalTris, anims: parsed.animNames.length };
}

// 4. Validate Sculpted Pedestrian Parts GLB
const pedParts = parseGlb("site/public/models/characters/pedestrian_parts.glb");
assert.ok(pedParts.bytes <= 120 * 1024, `pedestrian_parts.glb exceeds 120 KB budget: ${pedParts.kb} KB`);
for (const partName of ["Ped_Head", "Ped_Hair_Short", "Ped_Hair_Long", "Ped_Torso", "Ped_Arm", "Ped_Leg", "Ped_Umbrella"]) {
  assert.ok(
    pedParts.nodeNames.some((n) => n === partName || n.startsWith(`${partName}_`)),
    `pedestrian_parts.glb missing part ${partName}`
  );
}

// 5. Validate seoul-ev Driving Kinematics (accel, boost cap, drift)
const evSpec = SEOUL_CARS.find((c) => c.id === "seoul-ev");
assert.ok(evSpec, "SEOUL_CARS must contain seoul-ev");
const st = {
  x: 487.3, y: 0, z: 622.7, vy: 0, speed: 0, heading: -Math.PI * 0.38, velHeading: -Math.PI * 0.38,
  grounded: true, coyoteTimer: 0.12, jumpBufferTimer: 0, jumpsUsed: 0,
  airTime: 0, airFlipTimer: 0, nitro: 100,
  boosting: false, drifting: false, handbrakeDrifting: false, driftTime: 0, driftBoostTimer: 0, braking: false,
  driftAngle: 0, steerVisual: 0, bodyRoll: 0, bodyPitch: 0, bounceOffset: 0,
  wheelSpin: 0, kmh: 0, gear: "N", rpm01: 0.14,
};
for (let i = 0; i < 80; i++) stepSeoulVehicleKinematics(st, { forward: true, boost: true }, evSpec, 0.03, { groundY: 0 });
assert.ok(st.kmh >= 155 && st.kmh <= 180, `seoul-ev boost kmh expected 155~180, got ${st.kmh}`);

// 6. Validate stepHitStopAndTrauma (real-time decay during freeze, exact 1.0 restore, reduced-motion safety)
{
  const hs = { hitStopTimer: 0.06, hitStopScale: 0.16, trauma: 0.5, traumaDecay: 2.0 };
  const r1 = stepHitStopAndTrauma(hs, 0.02, { reducedMotion: false });
  assert.ok(r1.timeScale < 0.2 && r1.simDt < 0.005, `Hit-stop must slow simDt, got ${JSON.stringify(r1)}`);
  assert.ok(hs.trauma < 0.5, "Trauma must decay in real time even during hit-stop");

  stepHitStopAndTrauma(hs, 0.05, { reducedMotion: false });
  const rEnd = stepHitStopAndTrauma(hs, 0.02, { reducedMotion: false });
  assert.equal(rEnd.timeScale, 1.0, "timeScale must return to 1.0 after hit-stop expires");

  for (let i = 0; i < 20; i++) stepHitStopAndTrauma(hs, 0.03, { reducedMotion: false });
  assert.equal(hs.trauma, 0, "Trauma must converge exactly to 0");

  const rmState = { hitStopTimer: 0.08, hitStopScale: 0.16, trauma: 0.8, traumaDecay: 2.0 };
  const rmRes = stepHitStopAndTrauma(rmState, 0.016, { reducedMotion: true });
  assert.equal(rmRes.timeScale, 1.0, "reducedMotion must disable hit-stop");
  assert.equal(rmRes.shake, 0, "reducedMotion must disable screen shake");
  assert.equal(rmState.trauma, 0, "reducedMotion must clear trauma");
}

console.log("[PASS] Quality Craft Upgrade checks passed:", {
  evHero: { kb: evHero.kb, tris: evHero.totalTris, minY: evHero.globalMinY },
  evLod: { kb: evLod.kb, tris: evLod.totalTris },
  pedParts: { kb: pedParts.kb, tris: pedParts.totalTris },
  characters: charSummary,
  evBoostKmh: st.kmh,
});
