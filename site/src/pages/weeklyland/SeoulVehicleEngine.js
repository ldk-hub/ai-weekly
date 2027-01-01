import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { SEOUL_PATHS, SEOUL_WORLD_SIZE } from "./SeoulMapData.js";
import { recordLoadedPropAsset } from "./RealisticPBRMaterials.js";
import { createHeadlightVolumetricMaterial } from "./VolumetricLightEngine.js";
import { buildCollisionIndex, resolveCarCollisions, resolveBridgeGuardrails, isWaterAt, computeSubSteps } from "./CarCollision.js";

const CAR_SCALE = 0.62;
const BUS_SCALE = 0.58;
const PLAYER_RADIUS = 1.05;
const KMH_PER_UNIT = 3.8;
export const SEOUL_SPEED_LIMIT_KMH = 140;
export const SEOUL_BOOST_LIMIT_KMH = 180;
const MAX_NORMAL_SPEED_U = SEOUL_SPEED_LIMIT_KMH / KMH_PER_UNIT;
const MAX_BOOST_SPEED_U = SEOUL_BOOST_LIMIT_KMH / KMH_PER_UNIT;

/**
 * Seoul Open-World Unbranded Blender PBR Vehicles (realistic urban speed caps!).
 * Uses full high-poly hero GLBs for player and verified clean LOD GLBs for AI traffic.
 */
export const SEOUL_CARS = [
  {
    id: "ray-gt",
    glbPath: "models/cars/ray-gt.glb",
    lodPath: "models/cars/lod_ray-gt.glb",
    name: "RAY-GT 패스트백",
    subtitle: "크림슨 레드 스포츠 GT (최고 130 / 부스트 170 km/h)",
    bodyColor: 0xc91b28,
    accentColor: 0x111827,
    rimColor: 0xe2e8f0,
    style: "coupe",
    maxSpeed: 34.2,
    boostSpeed: 44.7,
    accel: 24,
    boostAccel: 42,
    turnRate: 2.35,
    jumpVel: 14.2,
    doubleJumpVel: 11.8,
  },
  {
    id: "seoul-n",
    glbPath: "models/cars/seoul-n.glb",
    lodPath: "models/cars/lod_seoul-n.glb",
    name: "SEOUL-N 쿠페",
    subtitle: "퍼포먼스 블루 스포츠 쿠페 (최고 130 / 부스트 171 km/h)",
    bodyColor: 0x4584c7,
    accentColor: 0xef4444,
    rimColor: 0x1e293b,
    style: "hatch",
    maxSpeed: 34.2,
    boostSpeed: 45.0,
    accel: 26,
    boostAccel: 44,
    turnRate: 2.55,
    jumpVel: 13.8,
    doubleJumpVel: 11.5,
  },
  {
    id: "han-v12",
    glbPath: "models/cars/han-v12.glb",
    lodPath: "models/cars/lod_han-v12.glb",
    name: "HAN-V12 스파이더",
    subtitle: "한강 미드십 슈퍼카 (최고 140 / 부스트 180 km/h)",
    bodyColor: 0xeab308,
    accentColor: 0x0f172a,
    rimColor: 0x1e293b,
    style: "supercar",
    maxSpeed: 36.8,
    boostSpeed: 47.4,
    accel: 27,
    boostAccel: 46,
    turnRate: 2.45,
    jumpVel: 13.6,
    doubleJumpVel: 11.4,
  },
  {
    id: "seoul-g",
    glbPath: "models/cars/seoul-g.glb",
    lodPath: "models/cars/lod_seoul-g.glb",
    name: "SEOUL-G SUV",
    subtitle: "옵시디언 럭셔리 오프로드 SUV (최고 110 / 부스트 148 km/h)",
    bodyColor: 0x181c24,
    accentColor: 0x94a3b8,
    rimColor: 0xcbd5e1,
    style: "suv",
    maxSpeed: 29.0,
    boostSpeed: 39.0,
    accel: 21,
    boostAccel: 36,
    turnRate: 2.18,
    jumpVel: 15.2,
    doubleJumpVel: 12.6,
  },
  {
    id: "taxi-turbo",
    glbPath: "models/cars/taxi-turbo.glb",
    lodPath: "models/cars/lod_taxi-turbo.glb",
    name: "해치 터보 택시",
    subtitle: "서울 해치 오렌지 스포츠 택시 (최고 120 / 부스트 160 km/h)",
    bodyColor: 0xea580c,
    accentColor: 0x0f172a,
    rimColor: 0xe2e8f0,
    style: "taxi",
    maxSpeed: 31.6,
    boostSpeed: 42.1,
    accel: 25,
    boostAccel: 40,
    turnRate: 2.68,
    jumpVel: 14.4,
    doubleJumpVel: 12.0,
  },
  {
    id: "seoul-ev",
    glbPath: "models/cars/seoul-ev.glb",
    lodPath: "models/cars/lod_seoul-ev.glb",
    name: "SEOUL-EV 넥서스 GT",
    subtitle: "일렉트릭 사이버 하이퍼 GT (최고 140 / 부스트 180 km/h)",
    bodyColor: 0x0ea5e9,
    accentColor: 0x22d3ee,
    rimColor: 0xe2e8f0,
    style: "hypercar",
    maxSpeed: 36.8,
    boostSpeed: 47.4,
    accel: 28,
    boostAccel: 48,
    turnRate: 2.52,
    jumpVel: 14.0,
    doubleJumpVel: 11.8,
  },
  {
    id: "crimson-sedan",
    glbPath: "models/cars/crimson-sedan.glb",
    lodPath: "models/cars/lod_crimson-sedan.glb",
    name: "크림슨 S-라인 세단",
    subtitle: "짙은 레드 4도어 스포츠 세단 (최고 132 / 부스트 172 km/h)",
    bodyColor: 0x6b111c,
    accentColor: 0xdc2626,
    rimColor: 0xdbe2ea,
    style: "sedan",
    maxSpeed: 34.7,
    boostSpeed: 45.3,
    accel: 25,
    boostAccel: 43,
    turnRate: 2.38,
    jumpVel: 13.8,
    doubleJumpVel: 11.5,
  },
  {
    id: "scarlet-coupe",
    glbPath: "models/cars/scarlet-coupe.glb",
    lodPath: "models/cars/lod_scarlet-coupe.glb",
    name: "스칼렛 RS 쿠페",
    subtitle: "선명한 레드 2도어 와이드바디 쿠페 (최고 138 / 부스트 178 km/h)",
    bodyColor: 0xd91a24,
    accentColor: 0xfacc15,
    rimColor: 0x334155,
    style: "coupe",
    maxSpeed: 36.3,
    boostSpeed: 46.8,
    accel: 27,
    boostAccel: 46,
    turnRate: 2.58,
    jumpVel: 14.1,
    doubleJumpVel: 11.7,
  },
];

// Style-matched LHD cockpit driver seat offsets (keeps head cleanly under glass canopy with 0% roof clipping)
const DRIVER_SEAT_OFFSETS = {
  hypercar: { x: 0.23, y: 0.20, z: -0.06, scale: 0.34 },
  supercar: { x: 0.22, y: 0.21, z: -0.04, scale: 0.33 },
  coupe: { x: 0.22, y: 0.24, z: -0.05, scale: 0.34 },
  sedan: { x: 0.23, y: 0.28, z: -0.02, scale: 0.34 },
  hatch: { x: 0.22, y: 0.26, z: -0.03, scale: 0.34 },
  taxi: { x: 0.22, y: 0.26, z: -0.03, scale: 0.34 },
  suv: { x: 0.25, y: 0.42, z: -0.02, scale: 0.36 },
};

const TRAFFIC_PAINT_PALETTE = [
  0xf1f5f9, // Pearl White
  0x94a3b8, // Metallic Silver
  0x334155, // Urban Charcoal Gray
  0x0f172a, // Obsidian Black
  0x1e3a5f, // Midnight Navy
  0xea580c, // Seoul Haechi Orange Taxi
  0x475569, // Titanium Gray
  0x7f1d1d, // Deep Burgundy
];

// Shared cached automotive micro-normal textures (Blender metallic flake + @primepoly_ radial brushed alloy rim)
let _autoFlakeNormalTex = null;
let _autoBrushedRimNormalTex = null;

function getAutomotiveFlakeNormalMap() {
  if (_autoFlakeNormalTex || typeof document === "undefined") return _autoFlakeNormalTex;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const h2 = Math.sin(x * 39.346 + y * 11.135) * 24634.6345;
      const f1 = (h1 - Math.floor(h1)) * 2 - 1;
      const f2 = (h2 - Math.floor(h2)) * 2 - 1;
      const nx = f1 * 0.34;
      const ny = f2 * 0.34;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.needsUpdate = true;
  _autoFlakeNormalTex = tex;
  return tex;
}

function getBrushedRimNormalMap() {
  if (_autoBrushedRimNormalTex || typeof document === "undefined") return _autoBrushedRimNormalTex;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - half;
      const dy = y - half;
      const rad = Math.hypot(dx, dy);
      const groove = Math.sin(rad * 2.15) * 0.28 + Math.cos(rad * 4.8) * 0.14;
      const invR = rad > 0.001 ? 1 / rad : 0;
      const nx = dx * invR * groove;
      const ny = dy * invR * groove;
      const nz = Math.sqrt(Math.max(0.2, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  _autoBrushedRimNormalTex = tex;
  return tex;
}

/**
 * Pure deterministic Seoul vehicle kinematics step (unit-tested in Node; zero jump ramps!).
 * Supports explicit handbrake drift (Q), drift-release mini-boost, and hard urban speed caps.
 */
export function stepSeoulVehicleKinematics(state, input, spec, dt, {
  groundY = 0,
  worldBound = SEOUL_WORLD_SIZE * 0.5 - 30,
} = {}) {
  const stepDt = Math.min(Math.max(dt || 0, 0), 0.05);
  const events = {
    jumped: false,
    doubleJumped: false,
    landed: false,
    landingImpact: 0,
    boostStarted: false,
    driftBoosted: false,
  };

  if (state.jumpBufferTimer > 0) state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - stepDt);
  if (state.coyoteTimer > 0) state.coyoteTimer = Math.max(0, state.coyoteTimer - stepDt);
  if (state.driftBoostTimer > 0) state.driftBoostTimer = Math.max(0, state.driftBoostTimer - stepDt);
  if (!Number.isFinite(state.velHeading)) state.velHeading = state.heading;
  if (!Number.isFinite(state.driftTime)) state.driftTime = 0;

  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const wantsBoost = Boolean(input.boost) && state.nitro > (state.boosting ? 2.0 : 18.0);
  const wantsDrift = Boolean(input.drift) && state.grounded && Math.abs(state.speed) > 9.0;

  if (wantsBoost && !state.boosting) events.boostStarted = true;
  state.boosting = wantsBoost;

  const normalCap = Math.min(spec.maxSpeed, MAX_NORMAL_SPEED_U);
  const boostCap = Math.min(spec.boostSpeed, MAX_BOOST_SPEED_U);
  const isOverdrive = state.boosting || (state.driftBoostTimer || 0) > 0;
  const targetTop = isOverdrive ? boostCap : normalCap;

  // 1. Longitudinal Acceleration, Braking, Drift Scrub & Nitro Booster (hard speed limit!)
  if (state.boosting) {
    const thrust = spec.boostAccel * (throttle < 0 ? 0.5 : 1.0);
    state.speed += thrust * stepDt;
    state.nitro = Math.max(0, state.nitro - 38.0 * stepDt);
  } else if (throttle > 0) {
    const accelScale = state.speed < 0 ? 2.4 : 1.0 - Math.max(0, state.speed / targetTop) * 0.42;
    state.speed += spec.accel * accelScale * stepDt;
  } else if (throttle < 0) {
    if (state.speed > 1.5) state.speed = Math.max(0, state.speed - spec.accel * 2.2 * stepDt);
    else state.speed = Math.max(-normalCap * 0.35, state.speed - spec.accel * 0.72 * stepDt);
  } else {
    const drag = state.grounded ? (wantsDrift ? 9.5 : 13.5) : 3.0;
    if (Math.abs(state.speed) <= drag * stepDt) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag * stepDt;
  }

  // Gentle tire scrub when actively sliding sideways in handbrake drift
  if (wantsDrift && Math.abs(steer) > 0.1) {
    state.speed *= Math.max(0.88, 1 - 0.16 * stepDt);
  }

  if (!isOverdrive && state.speed > normalCap) {
    state.speed = Math.max(normalCap, state.speed - 20 * stepDt);
  }
  state.speed = Math.max(-normalCap * 0.35, Math.min(boostCap, state.speed));
  state.braking = throttle < 0 && state.speed > 2.5;

  // 2. Speed-Responsive Steering, Explicit Handbrake Drift & Velocity Slip Vector
  const speedRatio = Math.min(1, Math.abs(state.speed) / 11);
  const reverseSign = state.speed < -0.5 ? -1 : 1;
  const airSteerFactor = state.grounded ? 1.0 : 0.48;
  const highSpeedStability = 1.0 - Math.min(0.32, (Math.abs(state.speed) / boostCap) * 0.32);
  const driftTurnMul = wantsDrift ? 1.62 : 1.0;
  state.heading += steer * spec.turnRate * driftTurnMul * speedRatio * highSpeedStability * airSteerFactor * reverseSign * stepDt;

  const isAutoSlip = state.grounded && Math.abs(steer) > 0.25 && state.speed > 22;
  const isDrifting = wantsDrift || isAutoSlip;
  const wasHandbrakeDrifting = Boolean(state.handbrakeDrifting);
  state.handbrakeDrifting = wantsDrift;
  state.drifting = isDrifting;

  if (wantsDrift) {
    state.driftTime += stepDt;
    const targetSlip = steer * 0.56 * Math.min(1, Math.abs(state.speed) / 18);
    state.driftAngle += (targetSlip - state.driftAngle) * Math.min(1, stepDt * 7.5);
  } else {
    if (wasHandbrakeDrifting && state.driftTime >= 0.45 && state.speed > 8) {
      // Drift-release mini-turbo exit burst (still hard-capped at boostCap!)
      state.driftBoostTimer = 0.42;
      state.speed = Math.min(boostCap, state.speed + 4.8);
      state.nitro = Math.min(100, state.nitro + 6);
      events.driftBoosted = true;
    }
    state.driftTime = 0;
    const targetDriftAngle = isAutoSlip ? steer * 0.22 * Math.min(1, (state.speed - 20) / 18) : 0;
    state.driftAngle += (targetDriftAngle - state.driftAngle) * Math.min(1, stepDt * 9);
  }

  // Momentum heading trails nose heading during drift so the car genuinely slides around corners!
  const desiredVelHeading = state.heading - state.driftAngle * (wantsDrift ? 0.65 : 0.2);
  let vhDiff = ((desiredVelHeading - state.velHeading + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (vhDiff < -Math.PI) vhDiff += Math.PI * 2;
  const gripFollow = wantsDrift ? 3.8 : 11.5;
  state.velHeading += vhDiff * Math.min(1, stepDt * gripFollow);
  state.steerVisual += (steer * 0.42 - state.steerVisual) * Math.min(1, stepDt * 14);

  if (!state.boosting) {
    const passiveRate = 3.2 + (wantsDrift ? 18.0 : isAutoSlip ? 7.5 : 0) + (state.speed > 26 ? 2.0 : 0);
    state.nitro = Math.min(100, state.nitro + passiveRate * stepDt);
  }

  // 3. Horizontal Translation along momentum vector (bleed speed on world boundary impact)
  const moveHeading = wantsDrift ? state.velHeading : state.heading;
  const rawX = state.x + Math.sin(moveHeading) * state.speed * stepDt;
  const rawZ = state.z + Math.cos(moveHeading) * state.speed * stepDt;
  const hitWallX = Math.abs(rawX) > worldBound;
  const hitWallZ = Math.abs(rawZ) > worldBound;
  state.x = Math.max(-worldBound, Math.min(worldBound, rawX));
  state.z = Math.max(-worldBound, Math.min(worldBound, rawZ));
  if (hitWallX || hitWallZ) {
    state.speed *= 0.35;
  }

  // 4. Hydraulic Car Jump + Mid-Air Double Jump (jump ramps permanently removed)
  if (input.jumpPressed) state.jumpBufferTimer = 0.12;
  if (state.jumpBufferTimer > 0) {
    if (state.grounded || state.coyoteTimer > 0) {
      state.vy = spec.jumpVel;
      state.grounded = false;
      state.coyoteTimer = 0;
      state.jumpBufferTimer = 0;
      state.jumpsUsed = 1;
      state.airFlipTimer = 0;
      events.jumped = true;
    } else if (state.jumpsUsed === 1) {
      state.vy = Math.max(state.vy * 0.25, 0) + spec.doubleJumpVel;
      state.jumpBufferTimer = 0;
      state.jumpsUsed = 2;
      state.airFlipTimer = 0.55;
      state.speed = Math.min(boostCap, state.speed + 3.5);
      events.doubleJumped = true;
    }
  }

  const gravity = 34.0;
  state.vy -= gravity * stepDt;
  state.y += state.vy * stepDt;

  if (state.y <= groundY) {
    const impact = Math.max(0, -state.vy);
    state.y = groundY;
    if (!state.grounded && impact > 5.5) {
      events.landed = true;
      events.landingImpact = Math.min(1, impact / 26);
      state.bounceOffset = -Math.min(0.24, impact * 0.012);
      state.nitro = Math.min(100, state.nitro + Math.min(8, state.airTime * 5));
    }
    state.vy = 0;
    state.grounded = true;
    state.coyoteTimer = 0.12;
    state.jumpsUsed = 0;
    state.airTime = 0;
  } else {
    state.grounded = false;
    state.airTime += stepDt;
  }

  state.bounceOffset += (0 - state.bounceOffset) * Math.min(1, stepDt * 12);
  if (state.airFlipTimer > 0) state.airFlipTimer = Math.max(0, state.airFlipTimer - stepDt);

  const targetRoll = state.grounded
    ? -steer * Math.min(1, Math.abs(state.speed) / 22) * (wantsDrift ? 0.14 : 0.09)
    : 0;
  const targetPitch = state.grounded
    ? (isOverdrive ? -0.05 : throttle > 0 ? -0.025 : state.braking ? 0.05 : 0)
    : Math.max(-0.26, Math.min(0.22, -state.vy * 0.014));
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, stepDt * 10);
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, stepDt * 9);

  state.wheelSpin += state.speed * stepDt * 2.8;
  const kmh = Math.min(SEOUL_BOOST_LIMIT_KMH, Math.round(Math.abs(state.speed) * KMH_PER_UNIT));
  state.kmh = kmh;
  if (state.speed < -0.6) {
    state.gear = "R";
    state.rpm01 = Math.min(1, 0.25 + kmh / 55);
  } else if (kmh < 2) {
    state.gear = "N";
    state.rpm01 = 0.14;
  } else {
    const thresholds = [0, 28, 56, 86, 114, 142, 185];
    let g = 1;
    for (let i = 1; i <= 6; i++) if (kmh >= thresholds[i - 1]) g = i;
    state.gear = String(g);
    const low = thresholds[g - 1];
    const high = thresholds[g];
    state.rpm01 = Math.max(0.24, Math.min(1.0, 0.24 + ((kmh - low) / Math.max(1, high - low)) * 0.74 + (isOverdrive ? 0.12 : 0)));
  }

  if (!Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.z)) {
    state.x = 487.3;
    state.y = Math.max(0, groundY);
    state.z = 622.7;
    state.speed = 0;
    state.vy = 0;
    state.velHeading = state.heading;
  }

  return events;
}

/**
 * Pure headway & player-yielding target speed calculator for Seoul AI traffic.
 * Safe for headless Node unit tests (no DOM/WebGL dependencies).
 */
export function computeTrafficTargetSpeed(agent, peers = [], playerState = null) {
  const baseSpeed = Number.isFinite(agent?.baseSpeed) ? Math.max(0, agent.baseSpeed) : 0;
  const totalLen = Number.isFinite(agent?.totalLen) && agent.totalLen > 1 ? agent.totalLen : 1;
  const dir = (agent?.dir ?? 1) < 0 ? -1 : 1;
  const s = Number.isFinite(agent?.s) ? agent.s : 0;
  let target = baseSpeed;

  // 1. Same-lane headway check (circular distance along route)
  if (Array.isArray(peers) && peers.length > 0) {
    let minGap = Infinity;
    let leadSpeed = baseSpeed;
    for (const p of peers) {
      if (!p || p.id === agent.id) continue;
      if (p.roadId !== agent.roadId || p.dir !== agent.dir || p.laneIndex !== agent.laneIndex) continue;
      const ps = Number.isFinite(p.s) ? p.s : 0;
      let gap = (ps - s) * dir;
      if (gap < 0) gap += totalLen;
      if (gap > 0.05 && gap < 16.0 && gap < minGap) {
        minGap = gap;
        leadSpeed = Number.isFinite(p.curSpeed) ? p.curSpeed : (Number.isFinite(p.baseSpeed) ? p.baseSpeed : baseSpeed);
      }
    }
    if (minGap < 6.8) {
      target = 0;
    } else if (minGap < 15.0) {
      const t = (minGap - 6.8) / (15.0 - 6.8);
      const followCap = Math.min(baseSpeed, Math.max(0, leadSpeed) * 0.92);
      target = Math.min(target, followCap + (baseSpeed - followCap) * t);
    }
  }

  // 2. Polite player vehicle yielding when player is directly ahead in lane
  if (playerState?.active && Number.isFinite(playerState.x) && Number.isFinite(playerState.z) &&
      Number.isFinite(agent?.x) && Number.isFinite(agent?.z)) {
    const py = Number.isFinite(playerState.y) ? playerState.y : 0;
    const ay = Number.isFinite(agent.y) ? agent.y : 0;
    if (Math.abs(py - ay) < 1.8) {
      const dx = playerState.x - agent.x;
      const dz = playerState.z - agent.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001 && dist < 14.0) {
        const tx = Number.isFinite(agent.tx) ? agent.tx : 0;
        const tz = Number.isFinite(agent.tz) ? agent.tz : 1;
        const tLen = Math.hypot(tx, tz) || 1;
        const ux = tx / tLen;
        const uz = tz / tLen;
        const fwdDot = (dx * ux + dz * uz) / dist;
        const perp = Math.abs(dx * -uz + dz * ux);
        if (fwdDot > 0.72 && perp < 2.6) {
          const yieldCap = dist < 6.5 ? 0 : baseSpeed * ((dist - 6.5) / 7.5);
          target = Math.min(target, yieldCap);
        }
      }
    }
  }

  if (!Number.isFinite(target)) return 0;
  return Math.max(0, Math.min(baseSpeed, target));
}

/**
 * Seoul 4600m Blender-PBR Vehicle & Multi-Lane AI Traffic Engine
 * - Realistic 1u=5m proportional scale (CAR_SCALE 0.62, BUS_SCALE 0.58)
 * - Clean verified LOD pool (zero broken/shattered cars!)
 * - Exact polygon collision via CarCollision.js + water boundary pushback
 * - Jump ramps permanently removed
 */
export class SeoulVehicleEngine {
  constructor(scene, terrainEngine, {
    osmBuildings = [],
    extraColliders = [],
    onJump = null,
    onLand = null,
    onBoostStart = null,
    onDriftBoost = null,
    onCollide = null,
    onNearMiss = null,
    onWaterSplash = null,
    onWaterRespawn = null,
    onTrafficChange = null,
  } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onJump = onJump;
    this.onLand = onLand;
    this.onBoostStart = onBoostStart;
    this.onDriftBoost = onDriftBoost;
    this.onCollide = onCollide;
    this.onNearMiss = onNearMiss;
    this.onWaterSplash = onWaterSplash;
    this.onWaterRespawn = onWaterRespawn;
    this.onTrafficChange = onTrafficChange;

    this.worldSize = terrainEngine?.size || SEOUL_WORLD_SIZE;
    this.worldBound = this.worldSize * 0.5 - 30;

    this.group = new THREE.Group();
    this.group.name = "Seoul_Vehicles";
    this.scene.add(this.group);

    this.trafficGroup = new THREE.Group();
    this.trafficGroup.name = "Seoul_AI_Traffic";
    this.group.add(this.trafficGroup);

    this.active = false;
    this.carIndex = 0;
    this.spec = SEOUL_CARS[0];
    this.state = {
      x: 487.3,
      y: 0,
      z: 622.7,
      vy: 0,
      speed: 0,
      heading: -Math.PI * 0.38,
      velHeading: -Math.PI * 0.38,
      grounded: true,
      coyoteTimer: 0.12,
      jumpBufferTimer: 0,
      jumpsUsed: 0,
      airTime: 0,
      airFlipTimer: 0,
      nitro: 100,
      boosting: false,
      drifting: false,
      handbrakeDrifting: false,
      driftTime: 0,
      driftBoostTimer: 0,
      braking: false,
      driftAngle: 0,
      steerVisual: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      bounceOffset: 0,
      wheelSpin: 0,
      kmh: 0,
      gear: "N",
      rpm01: 0.14,
      inWater: false,
      respawnTimer: 0,
      totalJumps: 0,
      totalBoosts: 0,
      maxKmhReached: 0,
    };

    this._prevJumpHeld = false;
    this._safeSaveAccum = 0;
    this._lastSafePos = { x: 487.3, y: 0.25, z: 622.7, heading: -Math.PI * 0.38 };
    this._skidMax = 140;
    this._skidCursor = 0;
    this._skidCooldown = 0;
    this._skidDummy = new THREE.Object3D();
    this._carRoot = null;
    this._chassisPivot = null;
    this._wheels = [];
    this._frontSteerPivots = [];
    this._flameMeshes = [];
    this._brakeMats = [];
    this._headlightBeam = null;
    this._shadowBlob = null;
    this._collisionIndex = null;
    this._time = 0;

    this._gltfLoader = new GLTFLoader();
    this._glbCache = new Map();
    this._heroInFlight = new Set();
    this._heroFailed = new Set();
    this._heroMaxCache = 4;
    this._displayedCarId = null;
    this._fallbackBodyGeometries = new Map();
    this._lodCache = new Map();
    this._glbLoadedCount = 0;
    this.streetFlow = null;
    this._driverGltf = null;
    this._driverRoot = null;
    this._driverMixer = null;
    this._driverHeadBone = null;
    this._driverChestBone = null;
    this._driverBaseHeadY = 0;
    this._driverBaseChestZ = 0;
    this._playerPaintMats = [];
    this._playerTireMats = [];
    this._ownedCarMats = [];
    this._sharedShadowGeo = null;
    this._sharedShadowMat = null;
    this._sharedUgGeo = null;
    this._sharedUgMat = null;
    this._sharedBeamGeo = null;
    this._sharedBeamMat = null;
    this._sharedVolConeGeo = null;
    this._sharedVolConeMat = null;
    this._sharedBrakePoolGeo = null;
    this._sharedBrakePoolMat = null;
    this._sharedTailMat = null;
    this._sharedFlameOuterGeo = null;
    this._sharedFlameInnerGeo = null;
    this._sharedFlameOuterMat = null;
    this._sharedFlameInnerMat = null;
    this._headlightPoint = null;
    this._headlightCones = null;
    this._brakeRoadPool = null;
    this._underglowMesh = null;
    this._rainWetness = 0;
    this._trafficAgents = [];
    this._trafficByLane = new Map();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._playerInfo = { active: true, x: 0, y: 0, z: 0, speed: 0 };

    this._vfxCount = 64;
    this._trafficMaxCap = 80;
    this._trafficShadowInst = null;
    this._trafficHeadPoolInst = null;
    this._trafficTailPoolInst = null;
    this._trafficHeadBulbInst = null;
    this._trafficTailBulbInst = null;
    this._aiInstDummy = new THREE.Object3D();
    this._volumetricEnabled = true;
    this._externalParticlesActive = false;
    this._collidedThisFrame = false;
    this._collisionWorldPos = { x: 0, y: 0, z: 0 };
    this._emitCache = {
      drifting: false,
      boosting: false,
      driftBoostActive: false,
      inWater: false,
      kmh: 0,
      velX: 0,
      velZ: 0,
      collidedThisFrame: false,
      collisionPos: null,
      rearWheelPositions: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }],
      exhaustPositions: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }],
    };

    this._vfxPool = [];
    this._vfxCursor = 0;
    this._vfxDummy = new THREE.Object3D();
    this._vfxColor = new THREE.Color();

    this._buildCollisionWorld(osmBuildings, extraColliders);
    this._buildVfxPool();
    this._buildSkidPool();
    this._rebuildCarMesh();
    this._preloadBlenderModels();
  }

  _buildSkidPool() {
    const geo = new THREE.PlaneGeometry(0.28, 1.05);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0b0f14,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this._skidMesh = new THREE.InstancedMesh(geo, mat, this._skidMax);
    this._skidMesh.frustumCulled = false;
    for (let i = 0; i < this._skidMax; i++) {
      this._skidDummy.position.set(0, -999, 0);
      this._skidDummy.scale.setScalar(0.001);
      this._skidDummy.updateMatrix();
      this._skidMesh.setMatrixAt(i, this._skidDummy.matrix);
    }
    this._skidMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this._skidMesh);
  }

  _stampSkidPair(x, y, z, heading) {
    if (!this._skidMesh) return;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = fz;
    const rz = -fx;
    for (const side of [-0.56 * CAR_SCALE, 0.56 * CAR_SCALE]) {
      const idx = this._skidCursor;
      this._skidCursor = (this._skidCursor + 1) % this._skidMax;
      this._skidDummy.position.set(x - fx * 0.85 + rx * side, y + 0.035, z - fz * 0.85 + rz * side);
      this._skidDummy.rotation.set(0, heading, 0);
      this._skidDummy.scale.set(1, 1, 1);
      this._skidDummy.updateMatrix();
      this._skidMesh.setMatrixAt(idx, this._skidDummy.matrix);
    }
    this._skidMesh.instanceMatrix.needsUpdate = true;
  }

  _groundY(x, z, previousY = Infinity) {
    if (!this.terrain) return 0.31;
    const wl = this.terrain.waterLevel + 0.18;
    if (typeof this.terrain.getExactSurfaceHeightAt === "function") {
      const deckY = this.terrain.getBridgeDeckHeightAt?.(x, z, 0.2, previousY + 0.62) ?? -Infinity;
      const baseH = Math.max(this.terrain.getExactSurfaceHeightAt(x, z), deckY);
      return Math.max(wl, baseH) + 0.31;
    }
    return Math.max(wl, this.terrain.getWalkableHeightAt(x, z)) + 0.31;
  }

  constrainWalking(position, heading) {
    const walker = this._walkingCollisionState ??= { speed: 0, x: 0, y: 0, z: 0, heading: 0 };
    walker.x = position.x;
    walker.y = position.y;
    walker.z = position.z;
    walker.heading = heading;
    resolveCarCollisions(this._collisionIndex, walker, 0.32);
    resolveBridgeGuardrails(this.terrain?.getResolvedBridges?.(), walker, 0.22, true);
    position.x = walker.x;
    position.z = walker.z;
  }

  _buildCollisionWorld(osmBuildings = [], extraColliders = []) {
    const polys = [];
    for (const b of osmBuildings || []) {
      const pts = b?.p;
      if (!Array.isArray(pts) || pts.length < 3) continue;
      const cx = b.cx ?? pts[0][0];
      const cz = b.cz ?? pts[0][1];
      const gy = this._groundY(cx, cz);
      polys.push({ pts, topY: gy + (Number(b.h) || 12) });
    }
    for (const ex of extraColliders || []) {
      if (Array.isArray(ex?.pts) && ex.pts.length >= 3 && Number.isFinite(ex.topY)) {
        polys.push(ex);
      }
    }
    this._collisionIndex = buildCollisionIndex(polys, 28);
    this._osmBuildingsRef = osmBuildings;
    this._extraCollidersRef = extraColliders;
  }

  /** Rebuilds the spatial collision index after runtime HD district streaming. */
  refreshColliders(osmBuildings = null, extraColliders = null) {
    this._buildCollisionWorld(
      osmBuildings ?? this._osmBuildingsRef ?? [],
      extraColliders ?? this._extraCollidersRef ?? []
    );
  }

  _preloadBlenderModels() {
    // 0. Load Hero Cockpit Driver (`Kai_Driver.glb` v3 with Drive_Steer clip!)
    this._gltfLoader.load(
      "assets/models/characters/Kai_Driver.glb",
      (gltf) => {
        this._driverGltf = gltf;
        if (this._displayedCarId === this.spec.id || this.isSelectedHeroReady()) this._rebuildCarMesh();
      },
      undefined,
      () => {}
    );

    // 1. Lazy-load ONLY the currently selected Hero GLB (avoids 6.7MiB eager burst; featured cars stay unrequested until selected)
    this._ensureHeroLoaded(this.spec);

    // 2. Clean verified AI Traffic LODs (including repaired lod_seoul-n.glb & Haechi Orange lod_taxi-turbo.glb!)
    const cleanTrafficEntries = [
      { id: "ray-gt", path: "models/cars/lod_ray-gt.glb", isKit: false },
      { id: "seoul-n", path: "models/cars/lod_seoul-n.glb", isKit: false },
      { id: "taxi-turbo", path: "models/cars/lod_taxi-turbo.glb", isKit: false },
      { id: "han-v12", path: "models/cars/lod_han-v12.glb", isKit: false },
      { id: "seoul-g", path: "models/cars/lod_seoul-g.glb", isKit: false },
      { id: "seoul-ev", path: "models/cars/lod_seoul-ev.glb", isKit: false },
      { id: "seoul-bus", path: "models/cars/seoul-bus.glb", isKit: false },
      { id: "cargo-van", path: "models/opengame/cargo_van.glb", isKit: true },
    ];
    for (const item of cleanTrafficEntries) {
      this._gltfLoader.load(
        item.path,
        (gltf) => {
          const root = gltf.scene;
          if (item.isKit) {
            const box = new THREE.Box3().setFromObject(root);
            const sz = new THREE.Vector3(); box.getSize(sz);
            const sc = 4.8 / Math.max(0.5, Math.max(sz.x, sz.z));
            const wrapped = new THREE.Group();
            root.scale.setScalar(sc);
            root.rotation.y = -Math.PI * 0.5;
            const vanMats = {
              paint: new THREE.MeshPhysicalMaterial({ name: "CarPaint_Van", color: 0xf1f5f9, roughness: 0.22, metalness: 0.35, clearcoat: 0.85, envMapIntensity: 1.55 }),
              trim: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 }),
              stripe: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.5 }),
              tire: new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.88, metalness: 0.04 }),
              rim: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 }),
              glass: new THREE.MeshPhysicalMaterial({ name: "CarGlass_Van", color: 0x13263d, roughness: 0.06, metalness: 0.25, clearcoat: 1.0, envMapIntensity: 2.1 }),
              head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 3.0, roughness: 0.1 }),
              tail: new THREE.MeshStandardMaterial({ name: "LEDTaillight_Van", color: 0xdc2626, emissive: 0xff1f2d, emissiveIntensity: 2.2, roughness: 0.12 }),
            };
            root.traverse((ch) => {
              if (!ch.isMesh) return;
              const n = (ch.name || "").toLowerCase();
              if (n.includes("tire")) ch.material = vanMats.tire;
              else if (n.includes("hub")) ch.material = vanMats.rim;
              else if (n.includes("windshield")) ch.material = vanMats.glass;
              else if (n.includes("headlamp")) ch.material = vanMats.head;
              else if (n.includes("tail")) ch.material = vanMats.tail;
              else if (n.includes("bumper")) ch.material = vanMats.trim;
              else if (n.includes("stripe")) ch.material = vanMats.stripe;
              else ch.material = vanMats.paint;
              ch.castShadow = false;
              ch.receiveShadow = true;
            });
            wrapped.add(root);
            this._lodCache.set(item.id, wrapped);
            recordLoadedPropAsset("opengame");
          } else {
            root.traverse((ch) => {
              if (ch.isMesh) { ch.castShadow = false; ch.receiveShadow = true; }
            });
            this._lodCache.set(item.id, root);
            if (item.id === "seoul-bus") this._glbLoadedCount++;
          }
          if (this._lodCache.size >= 3 && this._trafficAgents.length === 0) {
            this._buildLivingAITraffic();
          } else if (this._trafficAgents.length > 0) {
            this._upgradeTrafficMeshesForId(item.id);
          }
        },
        undefined,
        () => {}
      );
    }
  }

  /** Returns true when the currently selected vehicle's Hero GLB is cached and ready to apply. */
  isSelectedHeroReady() {
    return Boolean(this.spec?.id && this._glbCache.has(this.spec.id));
  }

  _touchHeroCache(id, root) {
    if (this._glbCache.has(id)) this._glbCache.delete(id);
    this._glbCache.set(id, root);
    while (this._glbCache.size > this._heroMaxCache) {
      let evictedKey = null;
      for (const k of this._glbCache.keys()) {
        if (k !== this.spec?.id && k !== this._displayedCarId) {
          evictedKey = k;
          break;
        }
      }
      if (!evictedKey) break;
      const oldRoot = this._glbCache.get(evictedKey);
      this._glbCache.delete(evictedKey);
      const geometries = new Set();
      const materials = new Set();
      const textures = new Set();
      oldRoot?.traverse?.((ch) => {
        if (!ch.isMesh) return;
        if (ch.geometry) geometries.add(ch.geometry);
        const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        for (const m of mats) {
          if (!m) continue;
          materials.add(m);
          for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
    }
  }

  _ensureHeroLoaded(car) {
    if (!car?.id || !car.glbPath) return;
    if (this._glbCache.has(car.id)) {
      this._touchHeroCache(car.id, this._glbCache.get(car.id));
      return;
    }
    if (this._heroInFlight.has(car.id) || this._heroFailed.has(car.id)) return;
    this._heroInFlight.add(car.id);
    this._gltfLoader.load(
      car.glbPath,
      (gltf) => {
        this._heroInFlight.delete(car.id);
        const root = gltf.scene;
        root.traverse((ch) => {
          if (ch.isMesh) {
            ch.castShadow = true;
            ch.receiveShadow = true;
          }
        });
        this._touchHeroCache(car.id, root);
        this._glbLoadedCount++;
        if (this.spec?.id === car.id) {
          this._rebuildCarMesh();
        }
      },
      undefined,
      () => {
        this._heroInFlight.delete(car.id);
        this._heroFailed.add(car.id);
        if (this.spec?.id === car.id) this._rebuildCarMesh();
      }
    );
  }

  _cloneCarGLB(id, paintHexOverride = null, { useLod = false, scale = CAR_SCALE, isPlayer = false } = {}) {
    const template = useLod ? (this._lodCache.get(id) || this._glbCache.get(id)) : this._glbCache.get(id);
    if (!template) return null;
    const clone = template.clone(true);
    clone.scale.setScalar(scale);
    const wheels = [];
    const frontSteerPivots = [];
    const brakeMats = [];
    const wheelNodes = [];

    clone.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = !useLod;
        obj.receiveShadow = true;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => this._tuneClonedMat(m, paintHexOverride, brakeMats, isPlayer));
        } else if (obj.material) {
          obj.material = this._tuneClonedMat(obj.material, paintHexOverride, brakeMats, isPlayer);
        }
      }
      if (/^(Wheel|BusWheel)_/.test(obj.name)) wheelNodes.push(obj);
    });

    for (const wObj of wheelNodes) {
      const parent = wObj.parent;
      if (!parent) continue;
      if (wObj.name === "Wheel_FL" || wObj.name === "Wheel_FR") {
        const pivot = new THREE.Group();
        pivot.position.copy(wObj.position);
        wObj.position.set(0, 0, 0);
        parent.add(pivot);
        pivot.add(wObj);
        frontSteerPivots.push(pivot);
      }
      wheels.push(wObj);
    }

    return { model: clone, wheels, frontSteerPivots, brakeMats };
  }

  _tuneClonedMat(mat, paintHexOverride, brakeMats, isPlayer = false) {
    const rawName = mat.name || "";
    const lowerName = rawName.toLowerCase();
    const isPaint = rawName.startsWith("CarPaint");
    const isTail = rawName.startsWith("LEDTaillight");
    const isHead = rawName.startsWith("LEDHeadlight");
    const isGlass = rawName.includes("Glass");
    const isRim = lowerName.includes("rim") || lowerName.includes("alloy") || lowerName.includes("hub") || lowerName.includes("spoke");
    const isTire = lowerName.includes("tire") || lowerName.includes("tyre") || lowerName.includes("rubber");

    if (isPaint) {
      // Multi-layer automotive clearcoat + metallic flake micro-normal + subtle Blender 5.0 Thin-Film iridescence flop
      const flakeNor = isPlayer ? getAutomotiveFlakeNormalMap() : null;
      const m = mat.isMeshPhysicalMaterial
        ? mat.clone()
        : new THREE.MeshPhysicalMaterial({
            name: rawName,
            color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
            map: mat.map || null,
            metalness: typeof mat.metalness === "number" ? mat.metalness : 0.56,
            roughness: typeof mat.roughness === "number" ? mat.roughness : 0.16,
          });
      if (paintHexOverride !== null) m.color.setHex(paintHexOverride);
      if (typeof m.metalness === "number") m.metalness = Math.max(0.42, Math.min(m.metalness, 0.68));
      if (typeof m.roughness === "number") m.roughness = Math.max(0.11, Math.min(m.roughness, 0.22));
      m.clearcoat = 1.0;
      m.clearcoatRoughness = 0.032;
      m.iridescence = isPlayer ? 0.18 : 0.08;
      m.iridescenceIOR = 1.38;
      if (flakeNor && !m.normalMap) {
        m.normalMap = flakeNor;
        m.normalScale = new THREE.Vector2(0.055, 0.055);
      }
      m.envMapIntensity = isPlayer ? 2.35 : 1.95;
      if (isPlayer) {
        this._playerPaintMats.push({ mat: m, baseRough: m.roughness, baseEnv: m.envMapIntensity });
        this._ownedCarMats.push(m);
      }
      return m;
    }
    if (isGlass) {
      const m = mat.isMeshPhysicalMaterial
        ? mat.clone()
        : new THREE.MeshPhysicalMaterial({ name: rawName, color: mat.color ? mat.color.clone() : new THREE.Color(0x0b1626) });
      m.transparent = true;
      m.opacity = 0.54;
      m.roughness = 0.03;
      m.metalness = 0.15;
      m.clearcoat = 1.0;
      m.clearcoatRoughness = 0.02;
      m.ior = 1.52;
      m.reflectivity = 0.96;
      m.envMapIntensity = 2.4;
      m.depthWrite = false;
      if (isPlayer) this._ownedCarMats.push(m);
      return m;
    }
    if (isRim) {
      const m = mat.clone();
      const brushed = isPlayer ? getBrushedRimNormalMap() : null;
      if (typeof m.metalness === "number") m.metalness = Math.max(0.86, m.metalness);
      if (typeof m.roughness === "number") m.roughness = Math.max(0.18, Math.min(0.28, m.roughness));
      if (brushed && !m.normalMap) {
        m.normalMap = brushed;
        m.normalScale = new THREE.Vector2(0.18, 0.18);
      }
      m.envMapIntensity = 1.85;
      if (isPlayer) this._ownedCarMats.push(m);
      return m;
    }
    if (isTire) {
      const m = mat.clone();
      // Physical vulcanized rubber albedo floor (>= sRGB 30 so tires never crush to void black)
      if (m.color && m.color.r < 0.035 && m.color.g < 0.035 && m.color.b < 0.035) {
        m.color.setHex(0x23272e);
      }
      if (typeof m.roughness === "number") m.roughness = 0.86;
      if (typeof m.metalness === "number") m.metalness = 0.04;
      m.envMapIntensity = 0.72;
      if (isPlayer) {
        this._playerTireMats.push({ mat: m, baseRough: 0.86, baseEnv: 0.72 });
        this._ownedCarMats.push(m);
      }
      return m;
    }
    if (isHead) {
      const m = mat.clone();
      // Keep LED headlight lenses crisp without clipping to blown-out flat blobs (@blendcreate_official principle)
      if (typeof m.emissiveIntensity === "number") m.emissiveIntensity = Math.min(m.emissiveIntensity, 2.4);
      if (isPlayer) this._ownedCarMats.push(m);
      return m;
    }
    if (isTail) {
      const m = mat.clone();
      brakeMats.push(m);
      if (isPlayer) this._ownedCarMats.push(m);
      return m;
    }
    if (rawName.includes("TaxiRoofGlow")) {
      const m = mat.clone();
      m.color.setHex(0x22a6f2);
      m.emissive.setHex(0x0369a1);
      m.emissiveIntensity = 0.92;
      if (isPlayer) this._ownedCarMats.push(m);
      return m;
    }
    if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
      mat.envMapIntensity = 1.42;
    }
    return mat;
  }

  /**
   * Spawns up to ~70 clean multi-lane AI cars, taxis, cargo vans & Seoul buses
   * across ALL 20 Seoul boulevards including Yeongdeungpo HD arterials!
   */
  _buildLivingAITraffic() {
    while (this.trafficGroup.children.length > 0) {
      this.trafficGroup.remove(this.trafficGroup.children[0]);
    }
    this._trafficAgents = [];
    this._trafficByLane = new Map();

    const cleanPool = ["taxi-turbo", "seoul-n", "ray-gt", "seoul-ev", "han-v12", "seoul-g", "cargo-van", "seoul-bus"];
    const teheranU = [0.362, 0.344, 0.322, 0.296, 0.415, 0.455];
    const noryangjinU = [0.242, 0.268, 0.324, 0.354, 0.088, 0.475, 0.675, 0.860];
    const noryangjinModels = ["seoul-bus", "taxi-turbo", "seoul-n", "seoul-bus", "ray-gt", "cargo-van", "seoul-g", "seoul-ev"];
    const ydpArterialU = [0.16, 0.36, 0.54, 0.74, 0.90];
    const ydpFourU = [0.14, 0.38, 0.64, 0.86];
    let seedIdx = 0;

    for (const road of SEOUL_PATHS) {
      if (!road.points || road.points.length < 2) continue;
      if (this._trafficAgents.length >= 80) break;
      const pts = road.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.3);
      const totalLen = curve.getLength();
      if (totalLen < 60) continue;

      let carsOnRoad = totalLen > 1400 ? 3 : 2;
      let explicitU = null;
      if (road.id === "road-teheran") { carsOnRoad = 6; explicitU = teheranU; }
      else if (road.id === "road-noryangjin") { carsOnRoad = 8; explicitU = noryangjinU; }
      else if (road.id === "road-ydp-yeongdeungporo") { carsOnRoad = 5; explicitU = ydpArterialU; }
      else if (road.id === "road-ydp-yeongjungro" || road.id === "road-ydp-west") { carsOnRoad = 4; explicitU = ydpFourU; }

      const hw = (road.width || 10.6) * 0.5;
      for (let i = 0; i < carsOnRoad; i++) {
        if (this._trafficAgents.length >= 80) break;
        const laneDir = road.id === "road-teheran"
          ? (i % 2 === 0 ? -1 : 1)
          : (i % 2 === 0 ? 1 : -1);

        let modelChoice = cleanPool[seedIdx % cleanPool.length];
        if (road.id === "road-teheran" && i === 0) modelChoice = "seoul-bus";
        else if (road.id === "road-teheran" && i === 1) modelChoice = "taxi-turbo";
        else if (road.id === "road-noryangjin") modelChoice = noryangjinModels[i % noryangjinModels.length];
        else if (road.id === "road-ydp-yeongdeungporo" && i === 0) modelChoice = "seoul-bus";
        else if (road.id === "road-ydp-yeongdeungporo" && i === 1) modelChoice = "taxi-turbo";
        else if (road.id === "road-ydp-yeongjungro" && i === 1) modelChoice = "taxi-turbo";

        const isHeavy = modelChoice === "seoul-bus" || modelChoice === "cargo-van";
        const laneIndex = isHeavy ? 1 : (hw >= 4.8 && i % 3 === 2 ? 1 : 0);
        const laneOffset = laneIndex === 1
          ? Math.max(2.3, hw * 0.64)
          : Math.max(1.55, hw * 0.38);

        // Keep iconic Seoul Haechi Orange Taxi paint & alternate Seoul Blue Trunk Bus / Green Branch Bus!
        const paintOverride = modelChoice === "taxi-turbo"
          ? 0xea580c
          : modelChoice === "seoul-bus"
            ? (seedIdx % 2 === 0 ? 0x16a34a : null)
            : TRAFFIC_PAINT_PALETTE[seedIdx % TRAFFIC_PAINT_PALETTE.length];
        const scale = modelChoice === "seoul-bus" ? BUS_SCALE : CAR_SCALE;

        const wrap = new THREE.Group();
        const glb = this._cloneCarGLB(modelChoice, paintOverride, { useLod: true, scale })
          || this._cloneCarGLB([...this._lodCache.keys()][0], paintOverride, { useLod: true, scale });
        let wheels = [];
        if (glb) { wrap.add(glb.model); wheels = glb.wheels; }
        const { tailSprites, lightsGroup } = this._attachTrafficLightSprites(wrap, modelChoice === "seoul-bus");
        this.trafficGroup.add(wrap);

        const baseSpeed = modelChoice === "seoul-bus"
          ? 12.2 + (seedIdx % 3) * 0.8
          : modelChoice === "cargo-van"
            ? 14.5 + (seedIdx % 3) * 1.1
            : 16.5 + (seedIdx % 5) * 2.2;
        const startU = explicitU ? explicitU[i % explicitU.length] : (i + 0.35) / carsOnRoad;
        const startS = Math.max(0.5, Math.min(totalLen - 0.5, startU * totalLen));

        const ag = {
          id: `traffic-${seedIdx}`,
          roadId: road.id,
          laneIndex,
          modelId: modelChoice,
          paintOverride,
          scale,
          loadedModelId: glb ? modelChoice : null,
          mesh: wrap,
          wheels,
          tailSprites,
          lightsGroup,
          brakingVisual: false,
          curve,
          totalLen,
          laneOffset,
          dir: laneDir,
          s: startS,
          baseSpeed,
          speed: baseSpeed,
          curSpeed: baseSpeed,
          radius: modelChoice === "seoul-bus" ? 1.5 : 1.05,
          nearMissCooldown: 0,
          x: 0,
          y: 0,
          z: 0,
          tx: 0,
          tz: 1,
          pitch: 0,
        };
        this._trafficAgents.push(ag);
        const laneKey = `${road.id}:${laneDir}:${laneIndex}`;
        if (!this._trafficByLane.has(laneKey)) this._trafficByLane.set(laneKey, []);
        this._trafficByLane.get(laneKey).push(ag);
        seedIdx++;
      }
    }

    // Codex P0 #5: AI 차량 상한 80대에 맞춰 그림자 80 + 양쪽 헤드라이트/테일라이트 2×80=160 공유 InstancedMesh 배치 생성
    this._ensureTrafficInstancedPools();

    this.onTrafficChange?.(this._trafficAgents.length);
  }

  _ensureTrafficInstancedPools() {
    if (this._trafficShadowInst || typeof document === "undefined") return;
    const cap = this._trafficMaxCap;
    if (!this._softShadowTex) {
      const sc = document.createElement("canvas");
      sc.width = 64; sc.height = 64;
      const sctx = sc.getContext("2d");
      const grad = sctx.createRadialGradient(32, 32, 6, 32, 32, 30);
      grad.addColorStop(0.0, "rgba(4,7,14,0.78)");
      grad.addColorStop(1.0, "rgba(4,7,14,0.0)");
      sctx.fillStyle = grad; sctx.fillRect(0, 0, 64, 64);
      this._softShadowTex = new THREE.CanvasTexture(sc);
    }
    if (!this._softGlowTex) {
      const gc = document.createElement("canvas");
      gc.width = 64; gc.height = 64;
      const gctx = gc.getContext("2d");
      const ggrad = gctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      ggrad.addColorStop(0.0, "rgba(255,255,255,0.92)");
      ggrad.addColorStop(1.0, "rgba(255,255,255,0.0)");
      gctx.fillStyle = ggrad; gctx.fillRect(0, 0, 64, 64);
      this._softGlowTex = new THREE.CanvasTexture(gc);
    }
    const shGeo = new THREE.PlaneGeometry(2.1, 3.8); shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new THREE.MeshBasicMaterial({ map: this._softShadowTex, transparent: true, opacity: 0.5, depthWrite: false });
    this._trafficShadowInst = new THREE.InstancedMesh(shGeo, shMat, cap);
    this._trafficShadowInst.frustumCulled = false;

    const hlGeo = new THREE.PlaneGeometry(1.1, 5.2); hlGeo.rotateX(-Math.PI * 0.5);
    const hlMat = new THREE.MeshBasicMaterial({
      map: this._softGlowTex, color: 0xfff2cc, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._trafficHeadPoolInst = new THREE.InstancedMesh(hlGeo, hlMat, cap * 2);
    this._trafficHeadPoolInst.frustumCulled = false;

    const tlGeo = new THREE.PlaneGeometry(0.9, 2.2); tlGeo.rotateX(-Math.PI * 0.5);
    const tlMat = new THREE.MeshBasicMaterial({
      map: this._softGlowTex, color: 0xff2233, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._trafficTailPoolInst = new THREE.InstancedMesh(tlGeo, tlMat, cap * 2);
    this._trafficTailPoolInst.frustumCulled = false;

    // Codex P1 #10: AI 차량당 개별 Sprite 4개 생성을 제거하고 2×80=160 공유 InstancedMesh 렌즈 글로우로 통합!
    const bulbGeo = new THREE.SphereGeometry(0.18, 6, 4);
    this._aiHeadMat = new THREE.MeshBasicMaterial({
      color: 0xfff5d6, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._aiTailMat = new THREE.MeshBasicMaterial({
      color: 0xff2233, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._trafficHeadBulbInst = new THREE.InstancedMesh(bulbGeo, this._aiHeadMat, cap * 2);
    this._trafficHeadBulbInst.frustumCulled = false;
    this._trafficTailBulbInst = new THREE.InstancedMesh(bulbGeo, this._aiTailMat, cap * 2);
    this._trafficTailBulbInst.frustumCulled = false;

    this.trafficGroup.add(
      this._trafficShadowInst,
      this._trafficHeadPoolInst,
      this._trafficTailPoolInst,
      this._trafficHeadBulbInst,
      this._trafficTailBulbInst
    );
  }

  _attachTrafficLightSprites() {
    // AI 차량 전조등·후미등 글로우는 공유 InstancedMesh 배치(_trafficHeadBulbInst/_trafficTailBulbInst)로 일괄 렌더한다.
    return { tailSprites: null, lightsGroup: null };
  }

  _upgradeTrafficMeshesForId(loadedId) {
    for (const ag of this._trafficAgents) {
      if (ag.modelId !== loadedId || ag.loadedModelId === loadedId) continue;
      const glb = this._cloneCarGLB(loadedId, ag.paintOverride, { useLod: true, scale: ag.scale });
      if (!glb) continue;
      for (let i = ag.mesh.children.length - 1; i >= 0; i--) {
        if (!ag.mesh.children[i].userData?.isTrafficLights) {
          ag.mesh.remove(ag.mesh.children[i]);
        }
      }
      ag.mesh.add(glb.model);
      ag.wheels = glb.wheels;
      ag.loadedModelId = loadedId;
    }
  }

  _updateLivingAITraffic(dt, cameraPos = null, isNight = false) {
    if (!this._trafficAgents.length) return;
    const pState = this.state;
    const playerActive = this.active;
    const cullX = cameraPos ? cameraPos.x : pState.x;
    const cullZ = cameraPos ? cameraPos.z : pState.z;
    const cullDistSq = 280 * 280;
    const lightCullSq = isNight ? 220 * 220 : 110 * 110;
    let playerInfo = null;
    if (playerActive) {
      this._playerInfo.x = pState.x;
      this._playerInfo.y = pState.y;
      this._playerInfo.z = pState.z;
      this._playerInfo.speed = pState.speed;
      playerInfo = this._playerInfo;
    }

    const phaseVersion = this.streetFlow?.phaseVersion ?? 0;
    let shCount = 0;
    let hlCount = 0;
    let tlCount = 0;
    const dummy = this._aiInstDummy;
    const cap = this._trafficMaxCap;
    const headMax = cap * 2;
    const tailMax = cap * 2;

    for (const ag of this._trafficAgents) {
      if (ag.nearMissCooldown > 0) ag.nearMissCooldown = Math.max(0, ag.nearMissCooldown - dt);

      ag.decisionRemaining = (ag.decisionRemaining ?? 0) - dt;
      if (ag.decisionRemaining <= 0 || ag.lastTrafficPhase !== phaseVersion) {
        const laneKey = `${ag.roadId}:${ag.dir}:${ag.laneIndex}`;
        const lanePeers = this._trafficByLane.get(laneKey);
        const rawTargetSpeed = computeTrafficTargetSpeed(ag, lanePeers, playerInfo);
        const flowCap = this.streetFlow?.vehicleSpeedCap?.(ag, rawTargetSpeed);
        ag.targetSpeed = Number.isFinite(flowCap) ? Math.max(0, flowCap) : rawTargetSpeed;
        ag.lastTrafficPhase = phaseVersion;
        const nearby = (ag.x - cullX) ** 2 + (ag.z - cullZ) ** 2 <= 125 ** 2;
        ag.decisionRemaining = nearby ? 0.1 : 0.5;
      }
      const targetSpeed = ag.targetSpeed;
      const rate = targetSpeed < ag.curSpeed ? 18.0 : 9.5;
      if (ag.curSpeed < targetSpeed) ag.curSpeed = Math.min(targetSpeed, ag.curSpeed + rate * dt);
      else ag.curSpeed = Math.max(targetSpeed, ag.curSpeed - rate * dt);
      ag.speed = ag.curSpeed;

      ag.s += ag.dir * ag.curSpeed * dt;
      while (ag.s >= ag.totalLen) ag.s -= ag.totalLen;
      while (ag.s < 0) ag.s += ag.totalLen;

      const u = THREE.MathUtils.clamp(ag.s / Math.max(1, ag.totalLen), 0.002, 0.998);
      ag.curve.getPointAt(u, this._tmpVecA);
      ag.curve.getTangentAt(u, this._tmpVecB).normalize();
      if (ag.dir < 0) this._tmpVecB.negate();

      ag.tx = this._tmpVecB.x;
      ag.tz = this._tmpVecB.z;
      const rx = -ag.tz;
      const rz = ag.tx;
      const wx = this._tmpVecA.x + rx * ag.laneOffset;
      const wz = this._tmpVecA.z + rz * ag.laneOffset;
      const wy = this._groundY(wx, wz);

      ag.x = wx; ag.y = wy; ag.z = wz;
      const dSq = (wx - cullX) * (wx - cullX) + (wz - cullZ) * (wz - cullZ);
      ag.mesh.visible = dSq <= cullDistSq;
      if (!ag.mesh.visible) continue;
      if (ag.lightsGroup) ag.lightsGroup.visible = dSq <= lightCullSq;

      const wyAhead = this._groundY(wx + ag.tx * 2.2, wz + ag.tz * 2.2);
      const targetPitch = THREE.MathUtils.clamp(-Math.atan2(wyAhead - wy, 2.2), -0.22, 0.22);
      ag.pitch += (targetPitch - ag.pitch) * Math.min(1, dt * 8.0);

      ag.mesh.position.set(wx, wy, wz);
      ag.mesh.rotation.order = "YXZ";
      ag.mesh.rotation.y = Math.atan2(ag.tx, ag.tz);
      ag.mesh.rotation.x = ag.pitch;
      for (const w of ag.wheels) w.rotation.x += ag.curSpeed * dt * 2.6;

      const isBraking = ag.curSpeed < ag.baseSpeed * 0.72;
      ag.brakingVisual = isBraking;

      // 공유 InstancedMesh에 AI 그림자·전조등/후미등 노면 풀·렌즈 글로우 기록 (Zero-GC)
      const yaw = ag.mesh.rotation.y;
      const isBus = ag.modelId === "seoul-bus";
      if (this._trafficShadowInst && shCount < cap) {
        dummy.position.set(wx, wy + 0.05, wz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(isBus ? 1.3 : 1.0, 1.0, isBus ? 1.65 : 1.0);
        dummy.updateMatrix();
        this._trafficShadowInst.setMatrixAt(shCount++, dummy.matrix);
      }
      if (dSq <= lightCullSq && this._trafficHeadBulbInst && this._trafficTailBulbInst) {
        const zFBulb = isBus ? 2.85 : 1.48;
        const zRBulb = isBus ? -2.85 : -1.48;
        const zFPool = isBus ? 5.2 : 3.9;
        const zRPool = isBus ? -3.8 : -2.5;
        const xW = isBus ? 0.62 : 0.44;
        const yH = isBus ? 0.65 : 0.48;
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
          const sx = sideIdx === 0 ? -xW : xW;
          if (hlCount < headMax) {
            dummy.position.set(wx + ag.tx * zFBulb + rx * sx, wy + yH, wz + ag.tz * zFBulb + rz * sx);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1.2, 0.9, 1.0);
            dummy.updateMatrix();
            this._trafficHeadBulbInst.setMatrixAt(hlCount, dummy.matrix);
            if (isNight && this._trafficHeadPoolInst) {
              dummy.position.set(wx + ag.tx * zFPool + rx * sx, wy + 0.08, wz + ag.tz * zFPool + rz * sx);
              dummy.rotation.set(0, yaw, 0);
              dummy.scale.setScalar(1);
              dummy.updateMatrix();
              this._trafficHeadPoolInst.setMatrixAt(hlCount, dummy.matrix);
            }
            hlCount++;
          }
          if (tlCount < tailMax) {
            dummy.position.set(wx + ag.tx * zRBulb + rx * sx, wy + yH, wz + ag.tz * zRBulb + rz * sx);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(isBraking ? 1.45 : 1.0, isBraking ? 1.15 : 0.85, 1.0);
            dummy.updateMatrix();
            this._trafficTailBulbInst.setMatrixAt(tlCount, dummy.matrix);
            if (isNight && this._trafficTailPoolInst) {
              dummy.position.set(wx + ag.tx * zRPool + rx * sx, wy + 0.08, wz + ag.tz * zRPool + rz * sx);
              dummy.rotation.set(0, yaw, 0);
              dummy.scale.set(isBraking ? 1.35 : 0.9, 1, isBraking ? 1.35 : 0.9);
              dummy.updateMatrix();
              this._trafficTailPoolInst.setMatrixAt(tlCount, dummy.matrix);
            }
            tlCount++;
          }
        }
      }

      if (playerActive && Math.abs(pState.y - wy) < 1.6) {
        const dx = pState.x - wx;
        const dz = pState.z - wz;
        const dist = Math.hypot(dx, dz);
        const minDist = ag.radius + PLAYER_RADIUS;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          pState.x += nx * (minDist - dist);
          pState.z += nz * (minDist - dist);
          pState.speed *= 0.78;
          ag.nearMissCooldown = 1.5;
          this._collidedThisFrame = true;
          this._collisionWorldPos.x = pState.x - nx * 0.7;
          this._collisionWorldPos.y = pState.y + 0.55;
          this._collisionWorldPos.z = pState.z - nz * 0.7;
          if (!this._externalParticlesActive) {
            this._spawnVfx(pState.x - nx * 0.7, pState.y + 0.55, pState.z - nz * 0.7, 0xfbbf24, 0.35);
          }
          this.onCollide?.(Math.abs(pState.speed));
        } else if (dist >= minDist && dist < 3.6 && Math.abs(pState.speed) > 12 && (ag.nearMissCooldown || 0) <= 0) {
          ag.nearMissCooldown = 1.5;
          this._spawnVfx(pState.x, pState.y + 0.65, pState.z, 0x38bdf8, 0.32);
          this.onNearMiss?.({
            agentId: ag.id,
            dist: Number(dist.toFixed(2)),
            kmh: pState.kmh,
            position: this.getPositionVector(),
          });
        }
      }
    }

    if (this._trafficShadowInst) {
      this._trafficShadowInst.count = shCount;
      this._trafficShadowInst.visible = shCount > 0;
      if (shCount > 0) this._trafficShadowInst.instanceMatrix.needsUpdate = true;
    }
    if (this._trafficHeadPoolInst) {
      const poolCount = isNight ? hlCount : 0;
      this._trafficHeadPoolInst.count = poolCount;
      this._trafficHeadPoolInst.visible = poolCount > 0;
      if (poolCount > 0) this._trafficHeadPoolInst.instanceMatrix.needsUpdate = true;
    }
    if (this._trafficTailPoolInst) {
      const poolCount = isNight ? tlCount : 0;
      this._trafficTailPoolInst.count = poolCount;
      this._trafficTailPoolInst.visible = poolCount > 0;
      if (poolCount > 0) this._trafficTailPoolInst.instanceMatrix.needsUpdate = true;
    }
    if (this._trafficHeadBulbInst) {
      this._trafficHeadBulbInst.count = hlCount;
      this._trafficHeadBulbInst.visible = hlCount > 0;
      if (hlCount > 0) this._trafficHeadBulbInst.instanceMatrix.needsUpdate = true;
    }
    if (this._trafficTailBulbInst) {
      this._trafficTailBulbInst.count = tlCount;
      this._trafficTailBulbInst.visible = tlCount > 0;
      if (tlCount > 0) this._trafficTailBulbInst.instanceMatrix.needsUpdate = true;
    }
  }

  _buildVfxPool() {
    // Soft translucent mist/spark spheres (eliminates harsh flat polygon artifact on rear trunk!)
    const geo = new THREE.SphereGeometry(0.14, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.56, depthWrite: false });
    this._vfxMesh = new THREE.InstancedMesh(geo, mat, this._vfxCount);
    this._vfxMesh.frustumCulled = false;
    for (let i = 0; i < this._vfxCount; i++) {
      this._vfxPool.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, scale: 0.1 });
      this._vfxDummy.position.set(0, -999, 0);
      this._vfxDummy.scale.setScalar(0.001);
      this._vfxDummy.updateMatrix();
      this._vfxMesh.setMatrixAt(i, this._vfxDummy.matrix);
      this._vfxMesh.setColorAt(i, this._vfxColor.setHex(0x38bdf8));
    }
    this._vfxMesh.instanceMatrix.needsUpdate = true;
    this._vfxMesh.instanceColor.needsUpdate = true;
    this.group.add(this._vfxMesh);
  }

  _spawnVfx(x, y, z, colorHex = 0x38bdf8, scale = 0.42, vx = 0, vy = 2.0, vz = 0, life = 0.32) {
    const p = this._vfxPool[this._vfxCursor];
    const idx = this._vfxCursor;
    this._vfxCursor = (this._vfxCursor + 1) % this._vfxCount;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx + (Math.random() - 0.5) * 2.2;
    p.vy = vy + Math.random() * 1.4;
    p.vz = vz + (Math.random() - 0.5) * 2.2;
    p.life = life; p.maxLife = life; p.scale = scale;
    this._vfxMesh.setColorAt(idx, this._vfxColor.setHex(colorHex));
    if (this._vfxMesh.instanceColor) this._vfxMesh.instanceColor.needsUpdate = true;
  }

  _updateVfx(dt) {
    let dirty = false;
    for (let i = 0; i < this._vfxCount; i++) {
      const p = this._vfxPool[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._vfxDummy.position.set(0, -999, 0);
        this._vfxDummy.scale.setScalar(0.001);
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 7.5 * dt;
        const t = p.life / p.maxLife;
        this._vfxDummy.position.set(p.x, p.y, p.z);
        this._vfxDummy.scale.setScalar(p.scale * t);
      }
      this._vfxDummy.updateMatrix();
      this._vfxMesh.setMatrixAt(i, this._vfxDummy.matrix);
    }
    if (dirty) this._vfxMesh.instanceMatrix.needsUpdate = true;
  }

  setRainWetness(wet01 = 0) {
    const w = THREE.MathUtils.clamp(Number(wet01) || 0, 0, 1);
    if (Math.abs(w - this._rainWetness) < 0.01) return;
    this._rainWetness = w;
    for (let i = 0; i < this._playerPaintMats.length; i++) {
      const e = this._playerPaintMats[i];
      if (!e?.mat) continue;
      e.mat.roughness = THREE.MathUtils.lerp(e.baseRough, 0.055, w);
      if ("clearcoatRoughness" in e.mat) e.mat.clearcoatRoughness = THREE.MathUtils.lerp(0.032, 0.014, w);
      e.mat.envMapIntensity = THREE.MathUtils.lerp(e.baseEnv, 2.85, w);
    }
    for (let i = 0; i < this._playerTireMats.length; i++) {
      const t = this._playerTireMats[i];
      if (!t?.mat) continue;
      t.mat.roughness = THREE.MathUtils.lerp(t.baseRough, 0.34, w);
      t.mat.envMapIntensity = THREE.MathUtils.lerp(t.baseEnv, 1.55, w);
    }
  }

  _ensureDriverInstance() {
    if (this._driverRoot || !this._driverGltf?.scene) return this._driverRoot;
    const driver = SkeletonUtils.clone(this._driverGltf.scene);
    driver.name = "CockpitDriver_Kai";
    driver.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = false;
        ch.receiveShadow = true;
        ch.frustumCulled = false;
      }
    });
    this._driverHeadBone = driver.getObjectByName("Head") || null;
    this._driverChestBone = driver.getObjectByName("Chest") || null;
    if (this._driverHeadBone) this._driverBaseHeadY = this._driverHeadBone.rotation.y;
    if (this._driverChestBone) this._driverBaseChestZ = this._driverChestBone.rotation.z;
    const anims = this._driverGltf.animations || [];
    const steerClip = anims.find((c) => /drive_steer/i.test(c.name)) || anims.find((c) => /sit_grip/i.test(c.name)) || anims[0];
    if (steerClip) {
      this._driverMixer = new THREE.AnimationMixer(driver);
      const action = this._driverMixer.clipAction(steerClip);
      action.play();
      this._driverMixer.update(0.01);
    }
    this._driverRoot = driver;
    return driver;
  }

  _disposeCarRoot() {
    if (this._driverRoot?.parent) this._driverRoot.parent.remove(this._driverRoot);
    if (this._headlightPoint?.parent) this._headlightPoint.parent.remove(this._headlightPoint);
    for (let i = 0; i < this._ownedCarMats.length; i++) {
      this._ownedCarMats[i]?.dispose?.();
    }
    this._ownedCarMats = [];
    if (this._carRoot) {
      this.group.remove(this._carRoot);
      this._carRoot = null;
    }
  }

  _rebuildCarMesh() {
    this._disposeCarRoot();
    this._wheels = [];
    this._frontSteerPivots = [];
    this._flameMeshes = [];
    this._brakeMats = [];
    this._playerPaintMats = [];
    this._playerTireMats = [];
    this._underglowMesh = null;
    this._headlightCones = null;
    this._brakeRoadPool = null;

    const spec = this.spec;
    const isSuv = spec.style === "suv";
    this._displayedCarId = spec.id;
    const root = new THREE.Group();
    root.name = `SeoulCar_${spec.id}`;
    this._carRoot = root;

    if (!this._softShadowTex) {
      const sc = document.createElement("canvas");
      sc.width = 128; sc.height = 128;
      const sctx = sc.getContext("2d");
      const grad = sctx.createRadialGradient(64, 64, 10, 64, 64, 62);
      grad.addColorStop(0.0, "rgba(4, 7, 14, 0.85)");
      grad.addColorStop(0.55, "rgba(4, 7, 14, 0.42)");
      grad.addColorStop(0.85, "rgba(4, 7, 14, 0.08)");
      grad.addColorStop(1.0, "rgba(4, 7, 14, 0.0)");
      sctx.fillStyle = grad; sctx.fillRect(0, 0, 128, 128);
      this._softShadowTex = new THREE.CanvasTexture(sc);
    }
    if (!this._sharedShadowGeo) {
      this._sharedShadowGeo = new THREE.PlaneGeometry(3.1 * CAR_SCALE, 5.6 * CAR_SCALE);
      this._sharedShadowGeo.rotateX(-Math.PI / 2);
      this._sharedShadowMat = new THREE.MeshBasicMaterial({ map: this._softShadowTex, transparent: true, opacity: 0.62, depthWrite: false });
    }
    this._shadowBlob = new THREE.Mesh(this._sharedShadowGeo, this._sharedShadowMat);
    this._shadowBlob.position.y = 0.04;
    root.add(this._shadowBlob);

    // Night / Boost / Drift reactive additive ground underglow (pure-white radial alpha map so cyan/accent actually illuminates!)
    if (!this._softGlowTex) {
      const gc = document.createElement("canvas");
      gc.width = 128; gc.height = 128;
      const gctx = gc.getContext("2d");
      const ggrad = gctx.createRadialGradient(64, 64, 8, 64, 64, 62);
      ggrad.addColorStop(0.0, "rgba(255, 255, 255, 0.92)");
      ggrad.addColorStop(0.55, "rgba(255, 255, 255, 0.45)");
      ggrad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
      gctx.fillStyle = ggrad; gctx.fillRect(0, 0, 128, 128);
      this._softGlowTex = new THREE.CanvasTexture(gc);
    }
    if (!this._sharedUgGeo) {
      this._sharedUgGeo = new THREE.PlaneGeometry(2.7 * CAR_SCALE, 4.9 * CAR_SCALE);
      this._sharedUgGeo.rotateX(-Math.PI / 2);
      this._sharedUgMat = new THREE.MeshBasicMaterial({
        map: this._softGlowTex,
        color: spec.accentColor || 0x22d3ee,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    }
    this._underglowMesh = new THREE.Mesh(this._sharedUgGeo, this._sharedUgMat);
    this._underglowMesh.position.y = 0.055;
    this._underglowMesh.visible = false;
    root.add(this._underglowMesh);

    const chassis = new THREE.Group();
    this._chassisPivot = chassis;
    root.add(chassis);

    const glb = this._cloneCarGLB(spec.id, null, { scale: CAR_SCALE, isPlayer: true });
    if (glb) {
      chassis.add(glb.model);
      this._wheels = glb.wheels;
      this._frontSteerPivots = glb.frontSteerPivots;
      this._brakeMats = glb.brakeMats;
    } else {
      const bodyMat = new THREE.MeshPhysicalMaterial({ color: spec.bodyColor, metalness: 0.72, roughness: 0.16, clearcoat: 1.0 });
      this._ownedCarMats.push(bodyMat);
      if (!this._fallbackBodyGeometries.has(isSuv)) {
        this._fallbackBodyGeometries.set(
          isSuv, new THREE.BoxGeometry(1.9 * CAR_SCALE, (isSuv ? 1.2 : 0.85) * CAR_SCALE, 4.6 * CAR_SCALE),
        );
      }
      const body = new THREE.Mesh(this._fallbackBodyGeometries.get(isSuv), bodyMat);
      body.position.y = 0.5;
      chassis.add(body);
    }

    // Reuse persistent sculpted Blender v3 driver (`Kai_Driver.glb`) inside LHD cockpit (zero GPU boneTexture leak!)
    const driver = this._ensureDriverInstance();
    if (driver) {
      const seat = DRIVER_SEAT_OFFSETS[spec.style] || DRIVER_SEAT_OFFSETS.coupe;
      driver.position.set(seat.x, seat.y, seat.z);
      driver.scale.setScalar(seat.scale);
      chassis.add(driver);
    }

    // Raycity-style Dual Ground Headlight Projection Beams + Persistent Front Road PointLight (zero shader recompile!)
    if (!this._headlightPoolTex && typeof document !== "undefined") {
      const hc = document.createElement("canvas");
      hc.width = 128; hc.height = 256;
      const hctx = hc.getContext("2d");
      const hg = hctx.createRadialGradient(64, 232, 6, 64, 155, 138);
      hg.addColorStop(0.0, "rgba(255, 250, 230, 0.95)");
      hg.addColorStop(0.28, "rgba(255, 240, 198, 0.52)");
      hg.addColorStop(0.68, "rgba(218, 236, 255, 0.14)");
      hg.addColorStop(1.0, "rgba(200, 225, 255, 0.0)");
      hctx.fillStyle = hg;
      hctx.beginPath();
      hctx.moveTo(42, 248);
      hctx.lineTo(86, 248);
      hctx.lineTo(126, 12);
      hctx.lineTo(2, 12);
      hctx.closePath();
      hctx.fill();
      this._headlightPoolTex = new THREE.CanvasTexture(hc);
      this._headlightPoolTex.colorSpace = THREE.SRGBColorSpace;
    }
    if (!this._sharedBeamGeo) {
      this._sharedBeamGeo = new THREE.PlaneGeometry(3.4, 18.0);
      this._sharedBeamGeo.rotateX(-Math.PI * 0.5);
      this._sharedBeamMat = new THREE.MeshBasicMaterial({
        map: this._headlightPoolTex || null,
        color: 0xfff3d1,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    }
    this._headlightBeam = new THREE.Group();
    for (const sx of [-0.58, 0.58]) {
      const bm = new THREE.Mesh(this._sharedBeamGeo, this._sharedBeamMat);
      bm.position.set(sx, 0.14, 10.6);
      this._headlightBeam.add(bm);
    }
    this._headlightBeam.visible = false;
    chassis.add(this._headlightBeam);

    // Volumetric headlight mist cones — 기존 콘 위에 중복 추가하지 않고 Fresnel 볼류메트릭 셰이더 머티리얼로 직접 교체!
    if (!this._sharedVolConeGeo) {
      this._sharedVolConeGeo = new THREE.ConeGeometry(0.95, 6.8, 18, 1, true);
      this._sharedVolConeGeo.translate(0, -3.4, 0);
      this._sharedVolConeGeo.rotateX(-Math.PI * 0.5);
      this._sharedVolConeMat = createHeadlightVolumetricMaterial();
    }
    this._headlightCones = new THREE.Group();
    const headConeY = (isSuv ? 0.86 : 0.62) * CAR_SCALE;
    for (const sx of [-0.54 * CAR_SCALE, 0.54 * CAR_SCALE]) {
      const cone = new THREE.Mesh(this._sharedVolConeGeo, this._sharedVolConeMat);
      cone.position.set(sx, headConeY, 2.28 * CAR_SCALE);
      cone.rotation.x = 0.07;
      this._headlightCones.add(cone);
    }
    this._headlightCones.visible = false;
    chassis.add(this._headlightCones);

    // Wet/night crimson brake light road reflection pool behind rear diffuser (@blendcreate_official light separation)
    if (!this._sharedBrakePoolGeo) {
      this._sharedBrakePoolGeo = new THREE.PlaneGeometry(2.6 * CAR_SCALE, 4.4 * CAR_SCALE);
      this._sharedBrakePoolGeo.rotateX(-Math.PI * 0.5);
      this._sharedBrakePoolMat = new THREE.MeshBasicMaterial({
        map: this._softGlowTex || null,
        color: 0xff2432,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    }
    this._brakeRoadPool = new THREE.Mesh(this._sharedBrakePoolGeo, this._sharedBrakePoolMat);
    this._brakeRoadPool.position.set(0, 0.06, -3.3 * CAR_SCALE);
    this._brakeRoadPool.visible = false;
    chassis.add(this._brakeRoadPool);

    // Keep ONE PointLight permanently visible on chassis and modulate intensity only so NUM_POINT_LIGHTS never recompiles!
    if (!this._headlightPoint) {
      this._headlightPoint = new THREE.PointLight(0xfff1cc, 0.0, 22, 1.9);
    }
    this._headlightPoint.position.set(0, 1.45, 9.6);
    this._headlightPoint.visible = true;
    chassis.add(this._headlightPoint);

    // Dual Crimson Taillight / Brake Light Glow Flares (tight on lenses, flare intensely on S brake & Q drift!)
    this._tailFlares = [];
    if (!this._tailFlareTex && typeof document !== "undefined") {
      const tc = document.createElement("canvas");
      tc.width = 64; tc.height = 64;
      const tctx = tc.getContext("2d");
      const tg = tctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      tg.addColorStop(0.0, "rgba(255, 220, 220, 0.95)");
      tg.addColorStop(0.30, "rgba(255, 36, 48, 0.72)");
      tg.addColorStop(0.65, "rgba(220, 16, 30, 0.16)");
      tg.addColorStop(1.0, "rgba(180, 0, 16, 0.0)");
      tctx.fillStyle = tg; tctx.fillRect(0, 0, 64, 64);
      this._tailFlareTex = new THREE.CanvasTexture(tc);
      this._tailFlareTex.colorSpace = THREE.SRGBColorSpace;
    }
    if (!this._sharedTailMat) {
      this._sharedTailMat = new THREE.SpriteMaterial({
        map: this._tailFlareTex || null,
        color: 0xff2233,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    }
    const tailY = (isSuv ? 0.92 : 0.74) * CAR_SCALE;
    for (const sx of [-0.56 * CAR_SCALE, 0.56 * CAR_SCALE]) {
      const sp = new THREE.Sprite(this._sharedTailMat);
      sp.position.set(sx, tailY, -2.38 * CAR_SCALE);
      sp.scale.set(0.42, 0.24, 1);
      sp.visible = false;
      chassis.add(sp);
      this._tailFlares.push(sp);
    }

    if (!this._sharedFlameOuterGeo) {
      this._sharedFlameOuterGeo = new THREE.ConeGeometry(0.085, 0.95, 10);
      this._sharedFlameOuterGeo.rotateX(-Math.PI * 0.5);
      this._sharedFlameInnerGeo = new THREE.ConeGeometry(0.048, 0.58, 10);
      this._sharedFlameInnerGeo.rotateX(-Math.PI * 0.5);
      this._sharedFlameOuterMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false });
      this._sharedFlameInnerMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false });
    }
    const exhaustY = (isSuv ? 0.42 : 0.28) * CAR_SCALE;
    for (const sx of [-0.52 * CAR_SCALE, 0.52 * CAR_SCALE]) {
      const fg = new THREE.Group();
      fg.position.set(sx, exhaustY, -2.42 * CAR_SCALE);
      const outer = new THREE.Mesh(this._sharedFlameOuterGeo, this._sharedFlameOuterMat);
      outer.position.z = -0.7;
      const inner = new THREE.Mesh(this._sharedFlameInnerGeo, this._sharedFlameInnerMat);
      inner.position.z = -0.42;
      fg.add(outer, inner);
      fg.visible = false;
      chassis.add(fg);
      this._flameMeshes.push(fg);
    }

    root.visible = this.active;
    this.group.add(root);
    this._syncVisualTransform();
  }

  enterCar(x, z, heading = -Math.PI * 0.38, previousY = Infinity) {
    this.active = true;
    const gy = this._groundY(x, z, previousY);
    this.state.x = x; this.state.y = gy; this.state.z = z;
    this.state.vy = 0; this.state.speed = 0; this.state.heading = heading; this.state.velHeading = heading;
    this.state.grounded = true; this.state.coyoteTimer = 0.12; this.state.jumpsUsed = 0;
    this.state.boosting = false; this.state.drifting = false; this.state.handbrakeDrifting = false;
    this.state.driftTime = 0; this.state.driftBoostTimer = 0;
    this.state.inWater = false; this.state.respawnTimer = 0;
    if (!isWaterAt(this.terrain, x, z)) {
      this._lastSafePos = { x, y: gy, z, heading };
    }
    if (this._carRoot) this._carRoot.visible = true;
    this._syncVisualTransform();
  }

  exitCar() {
    this.active = false;
    this.state.speed = 0; this.state.boosting = false; this.state.drifting = false;
    if (this._carRoot) this._carRoot.visible = false;
    return new THREE.Vector3(this.state.x, this._groundY(this.state.x, this.state.z, this.state.y), this.state.z);
  }

  teleportTo(x, z, heading = Math.PI) {
    const gy = this._groundY(x, z);
    this.state.x = x; this.state.y = gy + 0.28; this.state.z = z;
    this.state.vy = 0; this.state.speed = 0; this.state.heading = heading; this.state.velHeading = heading;
    this.state.grounded = true; this.state.inWater = false; this.state.respawnTimer = 0;
    this.state.driftTime = 0; this.state.driftBoostTimer = 0;
    if (!isWaterAt(this.terrain, x, z)) {
      this._lastSafePos = { x, y: gy, z, heading };
    }
    this._syncVisualTransform();
  }

  cycleCar(delta = 1) {
    return this.selectCar(this.carIndex + delta);
  }

  selectCar(index) {
    const len = SEOUL_CARS.length;
    const requestedIndex = Number(index);
    this.carIndex = Number.isInteger(requestedIndex) ? ((requestedIndex % len) + len) % len : 0;
    this.spec = SEOUL_CARS[this.carIndex];
    this._heroFailed.delete(this.spec.id);
    if (this.isSelectedHeroReady() && this._displayedCarId !== this.spec.id) this._rebuildCarMesh();
    this._ensureHeroLoaded(this.spec);
    return this.spec;
  }

  applyExternalBoostPad(speedBoost = 14, nitroGain = 25) {
    if (!this.active || this.state.inWater) return null;
    const boostCap = Math.min(this.spec.boostSpeed, MAX_BOOST_SPEED_U);
    const safeBoost = Number.isFinite(speedBoost) ? Math.max(0, speedBoost) : 14;
    const safeNitro = Number.isFinite(nitroGain) ? Math.max(0, nitroGain) : 25;
    this.state.speed = Math.min(boostCap, Math.max(this.state.speed, 0) + safeBoost);
    this.state.nitro = Math.min(100, (this.state.nitro || 0) + safeNitro);
    this.state.driftBoostTimer = Math.max(this.state.driftBoostTimer || 0, 0.72);
    this.state.totalBoosts++;
    this.state.kmh = Math.min(SEOUL_BOOST_LIMIT_KMH, Math.round(Math.abs(this.state.speed) * KMH_PER_UNIT));
    if (this.state.kmh > this.state.maxKmhReached) this.state.maxKmhReached = this.state.kmh;
    const fx = Math.sin(this.state.heading);
    const fz = Math.cos(this.state.heading);
    for (let i = 0; i < 8; i++) {
      this._spawnVfx(
        this.state.x - fx * 1.15,
        this.state.y + 0.35,
        this.state.z - fz * 1.15,
        i % 2 === 0 ? 0x22d3ee : 0xfacc15,
        0.45,
        -fx * 6,
        1.5,
        -fz * 6,
        0.34
      );
    }
    return { speed: this.state.speed, nitro: this.state.nitro, kmh: this.state.kmh };
  }

  getPositionVector(target = new THREE.Vector3()) {
    return target.set(this.state.x, this.state.y, this.state.z);
  }

  setExternalParticlesActive(active) {
    this._externalParticlesActive = Boolean(active);
  }

  setVolumetricEnabled(enabled) {
    this._volumetricEnabled = Boolean(enabled);
    if (this._headlightCones && !this._volumetricEnabled) {
      this._headlightCones.visible = false;
    }
  }

  getVolumetricExclusionObjects() {
    return this._headlightCones ? [this._headlightCones] : [];
  }

  getParticleEmissionState() {
    const s = this.state;
    const fx = Math.sin(s.heading + (s.driftAngle || 0));
    const fz = Math.cos(s.heading + (s.driftAngle || 0));
    const rx = fz;
    const rz = -fx;
    const halfTrack = 0.62 * CAR_SCALE;
    const ec = this._emitCache;
    ec.drifting = Boolean(s.drifting && s.grounded);
    ec.boosting = Boolean(s.boosting);
    ec.driftBoostActive = (s.driftBoostTimer || 0) > 0;
    ec.inWater = Boolean(s.inWater);
    ec.kmh = s.kmh || 0;
    ec.velX = fx * (s.speed || 0);
    ec.velZ = fz * (s.speed || 0);
    ec.collidedThisFrame = this._collidedThisFrame;
    ec.collisionPos = this._collidedThisFrame ? this._collisionWorldPos : null;

    ec.rearWheelPositions[0].x = s.x - fx * 1.42 * CAR_SCALE - rx * halfTrack;
    ec.rearWheelPositions[0].y = s.y;
    ec.rearWheelPositions[0].z = s.z - fz * 1.42 * CAR_SCALE - rz * halfTrack;
    ec.rearWheelPositions[1].x = s.x - fx * 1.42 * CAR_SCALE + rx * halfTrack;
    ec.rearWheelPositions[1].y = s.y;
    ec.rearWheelPositions[1].z = s.z - fz * 1.42 * CAR_SCALE + rz * halfTrack;

    ec.exhaustPositions[0].x = s.x - fx * 2.2 * CAR_SCALE - rx * 0.36;
    ec.exhaustPositions[0].y = s.y + 0.32 * CAR_SCALE;
    ec.exhaustPositions[0].z = s.z - fz * 2.2 * CAR_SCALE - rz * 0.36;
    ec.exhaustPositions[1].x = s.x - fx * 2.2 * CAR_SCALE + rx * 0.36;
    ec.exhaustPositions[1].y = s.y + 0.32 * CAR_SCALE;
    ec.exhaustPositions[1].z = s.z - fz * 2.2 * CAR_SCALE + rz * 0.36;
    return ec;
  }

  getTelemetry() {
    return {
      active: this.active,
      carId: this.spec.id,
      carName: this.spec.name,
      displayedCarId: this._displayedCarId,
      blenderModelsLoaded: this._glbLoadedCount,
      selectedHeroReady: this.isSelectedHeroReady(),
      driverLoaded: Boolean(this._driverGltf),
      aiTrafficCount: this._trafficAgents.length,
      kmh: this.state.kmh,
      gear: this.state.gear,
      rpm01: this.state.rpm01,
      nitro: Math.round(this.state.nitro),
      boosting: this.state.boosting || (this.state.driftBoostTimer || 0) > 0,
      driftBoostActive: (this.state.driftBoostTimer || 0) > 0,
      drifting: this.state.drifting,
      handbrakeDrifting: this.state.handbrakeDrifting,
      driftTime: Number((this.state.driftTime || 0).toFixed(2)),
      speedLimitKmh: Math.round(Math.min(this.spec.maxSpeed, MAX_NORMAL_SPEED_U) * KMH_PER_UNIT),
      boostLimitKmh: Math.round(Math.min(this.spec.boostSpeed, MAX_BOOST_SPEED_U) * KMH_PER_UNIT),
      inWater: Boolean(this.state.inWater),
      respawnSec: Number(Math.max(0, this.state.respawnTimer || 0).toFixed(1)),
      grounded: this.state.grounded,
      airTime: Number(this.state.airTime.toFixed(2)),
      jumpsUsed: this.state.jumpsUsed,
      totalJumps: this.state.totalJumps,
      totalBoosts: this.state.totalBoosts,
      maxKmhReached: this.state.maxKmhReached,
      heading: this.state.heading,
      finiteCoords: Number.isFinite(this.state.x) && Number.isFinite(this.state.y) && Number.isFinite(this.state.z),
    };
  }

  update(dt, input = {}, isNight = false, cameraPos = null) {
    this._time += dt;
    this._collidedThisFrame = false;
    if (this._skidCooldown > 0) this._skidCooldown = Math.max(0, this._skidCooldown - dt);
    this._updateVfx(dt);
    this._updateLivingAITraffic(dt, cameraPos, isNight);
    if (!this.active) return null;

    // 0. If submerged in Han River / Seokchon Lake, play brief sink splash then respawn on last safe road!
    if (this.state.inWater) {
      this.state.respawnTimer = Math.max(0, this.state.respawnTimer - dt);
      const waterY = this.terrain?.waterLevel ?? -0.8;
      this.state.y = waterY - 0.16 + Math.sin(this._time * 9) * 0.06;
      this.state.bodyPitch = -0.14;
      this.state.speed *= Math.max(0.8, 1 - dt * 4);
      this.state.kmh = 0;
      if (this.state.respawnTimer <= 0) {
        const safe = this._lastSafePos && !isWaterAt(this.terrain, this._lastSafePos.x, this._lastSafePos.z)
          ? this._lastSafePos
          : { x: 487.3, y: this._groundY(487.3, 622.7), z: 622.7, heading: -Math.PI * 0.38 };
        this.state.x = safe.x;
        this.state.z = safe.z;
        this.state.y = this._groundY(safe.x, safe.z, safe.y) + 0.35;
        this.state.heading = safe.heading;
        this.state.velHeading = safe.heading;
        this.state.vy = 0;
        this.state.speed = 0;
        this.state.grounded = true;
        this.state.inWater = false;
        this.state.driftTime = 0;
        this.state.driftAngle = 0;
        this.state.bodyPitch = 0;
        this.state.bodyRoll = 0;
        for (let i = 0; i < 8; i++) this._spawnVfx(safe.x + (Math.random() - 0.5) * 1.4, this.state.y + 0.4, safe.z + (Math.random() - 0.5) * 1.4, 0x38bdf8, 0.42);
        this.onWaterRespawn?.(this.getPositionVector());
      }
      this._syncVisualTransform(isNight, dt);
      return { jumped: false, doubleJumped: false, landed: false, landingImpact: 0, boostStarted: false, driftBoosted: false };
    }

    const jumpHeld = Boolean(input.jump);
    const jumpPressed = jumpHeld && !this._prevJumpHeld;
    this._prevJumpHeld = jumpHeld;

    const subSteps = computeSubSteps(this.state.speed, dt, 0.9, 8);
    const subDt = dt / subSteps;
    let combinedEvents = { jumped: false, doubleJumped: false, landed: false, landingImpact: 0, boostStarted: false, driftBoosted: false };
    let collidedAny = false;

    for (let step = 0; step < subSteps; step++) {
      const baseGround = this._groundY(this.state.x, this.state.z, this.state.y);
      const col = resolveCarCollisions(this._collisionIndex, this.state, PLAYER_RADIUS);
      if (col.hit) {
        collidedAny = true;
        this._collidedThisFrame = true;
        this._collisionWorldPos.x = this.state.x;
        this._collisionWorldPos.y = this.state.y;
        this._collisionWorldPos.z = this.state.z;
        if (col.impact > 3.5) {
          if (!this._externalParticlesActive) this._spawnVfx(this.state.x, this.state.y + 0.5, this.state.z, 0xfbbf24, 0.36);
          this.onCollide?.(col.impact);
        }
      }
      const effectiveGround = Math.max(baseGround, col.roofY);

      const ev = stepSeoulVehicleKinematics(
        this.state,
        {
          forward: Boolean(input.forward),
          backward: Boolean(input.backward),
          left: Boolean(input.left),
          right: Boolean(input.right),
          boost: Boolean(input.boost),
          drift: Boolean(input.drift),
          jumpPressed: step === 0 ? jumpPressed : false,
        },
        this.spec,
        subDt,
        { groundY: effectiveGround, worldBound: this.worldBound }
      );

      // 서브스텝 이동 직후 위치의 경사로/상판 높이를 즉시 반영해 고속 오르막 진입 시 상판 파고듦 방지
      const postGround = Math.max(this._groundY(this.state.x, this.state.z, this.state.y), col.roofY);
      if (this.state.y < postGround) {
        this.state.y = postGround;
        if (this.state.vy < 0) this.state.vy = 0;
        this.state.grounded = true;
        this.state.coyoteTimer = 0.12;
        this.state.jumpsUsed = 0;
        this.state.airTime = 0;
      }

      // 17개 한강·샛강 교량 본선 측면 가드레일 충돌 해소(측면 추락 방지 + 부드러운 벽면 슬라이드)
      const railCol = resolveBridgeGuardrails(this.terrain?.getResolvedBridges?.(), this.state, PLAYER_RADIUS);
      if (railCol.hit) {
        collidedAny = true;
        this._collidedThisFrame = true;
        this._collisionWorldPos.x = this.state.x;
        this._collisionWorldPos.y = this.state.y + 0.45;
        this._collisionWorldPos.z = this.state.z;
        if (railCol.impact > 2.8) {
          if (!this._externalParticlesActive) this._spawnVfx(this.state.x, this.state.y + 0.45, this.state.z, 0xfbbf24, 0.3);
          this.onCollide?.(railCol.impact);
        }
      }

      // Splash into Han River / Seokchon Lake and initiate auto-respawn timer! (bridges remain drivable!)
      const waterY = this.terrain?.waterLevel ?? -0.8;
      if (this.state.y <= waterY + 1.05 && isWaterAt(this.terrain, this.state.x, this.state.z, this.state.y)) {
        this.state.inWater = true;
        this.state.respawnTimer = 1.05;
        this.state.speed *= 0.16;
        this.state.vy = 0;
        this.state.boosting = false;
        this.state.drifting = false;
        this.state.handbrakeDrifting = false;
        this.state.driftTime = 0;
        this.state.y = waterY - 0.12;
        for (let i = 0; i < 18; i++) {
          this._spawnVfx(
            this.state.x + (Math.random() - 0.5) * 1.8,
            waterY + 0.25,
            this.state.z + (Math.random() - 0.5) * 1.8,
            Math.random() < 0.55 ? 0xe0f2fe : 0x38bdf8,
            0.55,
            (Math.random() - 0.5) * 6,
            3.6 + Math.random() * 3.0,
            (Math.random() - 0.5) * 6,
            0.55
          );
        }
        this.onWaterSplash?.(this.getPositionVector());
        break;
      }

      if (ev.jumped) combinedEvents.jumped = true;
      if (ev.doubleJumped) combinedEvents.doubleJumped = true;
      if (ev.landed) { combinedEvents.landed = true; combinedEvents.landingImpact = Math.max(combinedEvents.landingImpact, ev.landingImpact); }
      if (ev.boostStarted) combinedEvents.boostStarted = true;
      if (ev.driftBoosted) combinedEvents.driftBoosted = true;
    }

    // Periodically checkpoint last safe dry road / bridge position for water respawn!
    this._safeSaveAccum += dt;
    const safeWaterY = this.terrain?.waterLevel ?? -0.8;
    const onDryOrBridge =
      !isWaterAt(this.terrain, this.state.x, this.state.z, this.state.y) &&
      ((this.terrain?.getHeightAt?.(this.state.x, this.state.z) ?? 0) >= safeWaterY + 0.55 ||
        this.terrain?.getBridgeDeckHeightAt?.(this.state.x, this.state.z) != null);
    if (!this.state.inWater && this.state.grounded && !collidedAny && this._safeSaveAccum >= 0.35 && onDryOrBridge) {
      this._safeSaveAccum = 0;
      this._lastSafePos = { x: this.state.x, y: this.state.y, z: this.state.z, heading: this.state.heading };
    }

    if (this.state.kmh > this.state.maxKmhReached) this.state.maxKmhReached = this.state.kmh;

    const s = this.state;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    if (combinedEvents.jumped || combinedEvents.doubleJumped) {
      s.totalJumps++;
      const col = combinedEvents.doubleJumped ? 0x38bdf8 : 0xfacc15;
      for (let i = 0; i < 5; i++) this._spawnVfx(s.x + (Math.random() - 0.5) * 1.2, s.y + 0.25, s.z + (Math.random() - 0.5) * 1.5, col, 0.36);
      this.onJump?.(combinedEvents.doubleJumped, this.getPositionVector());
    }
    if (combinedEvents.landed) {
      for (let i = 0; i < 5; i++) this._spawnVfx(s.x + (Math.random() - 0.5) * 1.2, s.y + 0.12, s.z + (Math.random() - 0.5) * 1.4, 0xcbd5e1, 0.35);
      this.onLand?.(combinedEvents.landingImpact, this.getPositionVector());
    }
    if (combinedEvents.boostStarted) {
      s.totalBoosts++;
      this.onBoostStart?.(this.getPositionVector());
    }
    if (combinedEvents.driftBoosted) {
      s.totalBoosts++;
      for (let i = 0; i < 8; i++) this._spawnVfx(s.x - fx * 1.2, s.y + 0.35, s.z - fz * 1.2, i % 2 === 0 ? 0xfacc15 : 0x38bdf8, 0.44);
      this.onDriftBoost?.(this.getPositionVector());
    }

    if (!s.inWater) {
      if (!this._externalParticlesActive && (s.boosting || (s.driftBoostTimer || 0) > 0)) {
        this._spawnVfx(s.x - fx * 1.95, s.y + 0.26, s.z - fz * 1.95, Math.random() < 0.65 ? 0x38bdf8 : 0xf97316, 0.28, -fx * 8.5, 0.35, -fz * 8.5, 0.18);
      }
      if (s.drifting && s.grounded) {
        if (this._skidCooldown <= 0) {
          this._skidCooldown = 0.045;
          this._stampSkidPair(s.x, s.y, s.z, s.heading + s.driftAngle * 0.65);
        }
        if (!this._externalParticlesActive) {
          this._spawnVfx(s.x - fx * 1.25, s.y + 0.14, s.z - fz * 1.25, s.handbrakeDrifting ? 0xe2e8f0 : 0xfef08a, s.handbrakeDrifting ? 0.34 : 0.24, 0, 1.0, 0, 0.28);
        }
      }
      // Realistic rain rear-wheel water spray mist (외부 통합 GPU 파티클 비활성 시만 폴백)
      if (!this._externalParticlesActive && this._rainWetness > 0.25 && s.grounded && Math.abs(s.speed) > 9.5 && Math.random() < 0.68) {
        const rx = fz;
        const rz = -fx;
        const side = Math.random() < 0.5 ? -0.58 * CAR_SCALE : 0.58 * CAR_SCALE;
        this._spawnVfx(
          s.x - fx * 1.42 + rx * side,
          s.y + 0.18,
          s.z - fz * 1.42 + rz * side,
          0xdbeafe,
          0.32 + this._rainWetness * 0.16,
          -fx * (Math.abs(s.speed) * 0.26),
          1.35,
          -fz * (Math.abs(s.speed) * 0.26),
          0.30
        );
      }
    }

    this._syncVisualTransform(isNight, dt);
    return combinedEvents;
  }

  _syncVisualTransform(isNight = false, dt = 0) {
    if (!this._carRoot || !this._chassisPivot) return;
    const s = this.state;
    this._carRoot.position.set(s.x, s.y, s.z);
    this._carRoot.rotation.y = s.heading + s.driftAngle;

    const flipPitch = s.airFlipTimer > 0 ? Math.sin((s.airFlipTimer / 0.55) * Math.PI) * -0.35 : 0;
    let slopePitch = 0;
    if (s.grounded && !s.inWater && this.terrain) {
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const hFront = this._groundY(s.x + fx * 1.4, s.z + fz * 1.4, s.y);
      const hBack = this._groundY(s.x - fx * 1.4, s.z - fz * 1.4, s.y);
      slopePitch = THREE.MathUtils.clamp(-Math.atan2(hFront - hBack, 2.8), -0.22, 0.22);
    }
    this._chassisPivot.position.y = s.bounceOffset;
    this._chassisPivot.rotation.x = s.bodyPitch + flipPitch + slopePitch;
    this._chassisPivot.rotation.z = s.bodyRoll;

    for (const w of this._wheels) w.rotation.x = s.wheelSpin;
    for (const p of this._frontSteerPivots) p.rotation.y = s.steerVisual;

    // Live steering & drift lean animation on the cockpit 3D driver (zero per-frame allocations)
    if (this._driverMixer && dt > 0) {
      this._driverMixer.update(Math.min(dt, 0.05) * (0.45 + Math.min(1.1, Math.abs(s.speed) / 28)));
      if (this._driverHeadBone) {
        this._driverHeadBone.rotation.y = this._driverBaseHeadY + (s.steerVisual || 0) * 0.45 + (s.driftAngle || 0) * 0.35;
      }
      if (this._driverChestBone) {
        this._driverChestBone.rotation.z = this._driverBaseChestZ - (s.steerVisual || 0) * 0.16;
      }
    }

    if (this._underglowMesh) {
      const driftBoost = (s.driftBoostTimer || 0) > 0;
      const boosting = Boolean(s.boosting || driftBoost);
      const showUg = Boolean(!s.inWater && (isNight || boosting || s.handbrakeDrifting));
      this._underglowMesh.visible = showUg;
      if (showUg) {
        const ugColor = driftBoost ? 0xfacc15 : s.boosting ? 0x22d3ee : s.handbrakeDrifting ? 0xf97316 : (this.spec.accentColor || 0x22d3ee);
        this._underglowMesh.material.color.setHex(ugColor);
        const groundAtCar = this._groundY(s.x, s.z);
        const heightAbove = Math.max(0, s.y - groundAtCar);
        this._underglowMesh.position.y = -heightAbove + 0.045;
        this._underglowMesh.material.opacity = boosting ? 0.56 : s.handbrakeDrifting ? 0.42 : 0.30;
      }
    }

    if (this._shadowBlob) {
      const groundAtCar = this._groundY(s.x, s.z);
      const heightAbove = Math.max(0, s.y - groundAtCar);
      this._shadowBlob.position.y = -heightAbove + 0.05;
      const sc = Math.max(0.45, 1.0 - heightAbove * 0.03);
      this._shadowBlob.scale.set(sc, 1, sc);
      this._shadowBlob.material.opacity = Math.max(0.12, 0.46 - heightAbove * 0.02);
    }

    if (this._aiHeadMat) this._aiHeadMat.opacity = isNight ? 0.86 : 0.22;
    if (this._aiTailMat) this._aiTailMat.opacity = isNight ? 0.90 : 0.30;
    for (const bm of this._brakeMats) bm.emissiveIntensity = s.braking ? 3.8 : isNight ? 2.2 : 1.15;
    const headOn = Boolean(isNight || this._rainWetness > 0.35);
    if (this._headlightBeam) this._headlightBeam.visible = headOn;
    if (this._headlightCones) {
      this._headlightCones.visible = Boolean(headOn && this._volumetricEnabled);
      if (this._sharedVolConeMat?.uniforms?.uOpacity) {
        this._sharedVolConeMat.uniforms.uOpacity.value = isNight
          ? (0.16 + this._rainWetness * 0.10)
          : (0.09 * this._rainWetness);
      } else if (this._sharedVolConeMat) {
        this._sharedVolConeMat.opacity = isNight
          ? (0.12 + this._rainWetness * 0.08)
          : (0.06 * this._rainWetness);
      }
    }
    if (this._headlightPoint) this._headlightPoint.intensity = isNight ? 1.65 : this._rainWetness > 0.35 ? 0.55 : 0.0;
    if (this._brakeRoadPool && this._sharedBrakePoolMat) {
      const showPool = Boolean(!s.inWater && (s.braking || isNight || this._rainWetness > 0.35));
      this._brakeRoadPool.visible = showPool;
      if (showPool) {
        const wetBoost = 1.0 + this._rainWetness * 0.75;
        this._sharedBrakePoolMat.opacity = Math.min(0.65, (s.braking ? 0.34 : isNight ? 0.16 : 0.08) * wetBoost);
      }
    }
    if (this._tailFlares) {
      const showTail = Boolean(isNight || s.braking || s.drifting);
      const flareScale = s.braking ? 1.12 : s.drifting ? 0.95 : 0.76;
      for (const sp of this._tailFlares) {
        sp.visible = showTail;
        if (showTail) {
          sp.scale.set(0.38 * flareScale, 0.22 * flareScale, 1);
          sp.material.opacity = s.braking ? 0.76 : 0.42;
        }
      }
    }
    for (const flame of this._flameMeshes) {
      const lit = (s.boosting || (s.driftBoostTimer || 0) > 0) && !s.inWater;
      flame.visible = lit;
      if (lit) flame.scale.set(1.0, 1.0, 0.88 + Math.sin(this._time * 58) * 0.28);
    }
  }
}
