import * as THREE from "three";

/**
 * RayCity-Inspired Seoul Open-World Arcade Vehicle Specs (5 PBR Cars!)
 */
export const RAYCITY_CARS = [
  {
    id: "ray-gt",
    name: "RAY-GT 쿠페",
    subtitle: "레이시티 클래식 스포츠 GT",
    bodyColor: 0xd92638,
    accentColor: 0x111827,
    rimColor: 0xe2e8f0,
    style: "coupe",
    maxSpeed: 54,     // ~216 km/h display
    boostSpeed: 74,   // ~296 km/h display
    accel: 34,
    boostAccel: 62,
    turnRate: 2.35,
    jumpVel: 16.4,
    doubleJumpVel: 13.8,
  },
  {
    id: "seoul-n",
    name: "SEOUL-N EV",
    subtitle: "퍼포먼스 블루 일렉트릭",
    bodyColor: 0x3b82f6,
    accentColor: 0xef4444,
    rimColor: 0x1e293b,
    style: "hatch",
    maxSpeed: 56,
    boostSpeed: 76,
    accel: 39,
    boostAccel: 66,
    turnRate: 2.55,
    jumpVel: 15.8,
    doubleJumpVel: 13.5,
  },
  {
    id: "han-v12",
    name: "HAN-V12 스파이더",
    subtitle: "한강 미드십 슈퍼카",
    bodyColor: 0xeab308,
    accentColor: 0x0f172a,
    rimColor: 0xf8fafc,
    style: "supercar",
    maxSpeed: 61,
    boostSpeed: 82,
    accel: 38,
    boostAccel: 70,
    turnRate: 2.45,
    jumpVel: 15.2,
    doubleJumpVel: 13.2,
  },
  {
    id: "seoul-g",
    name: "SEOUL-G SUV",
    subtitle: "하이점프 도심 럭셔리 SUV",
    bodyColor: 0x1e2430,
    accentColor: 0x94a3b8,
    rimColor: 0xcbd5e1,
    style: "suv",
    maxSpeed: 50,
    boostSpeed: 68,
    accel: 31,
    boostAccel: 56,
    turnRate: 2.15,
    jumpVel: 19.2,
    doubleJumpVel: 15.5,
  },
  {
    id: "taxi-turbo",
    name: "해치 터보 택시",
    subtitle: "서울 모범 튜닝 드리프트 택시",
    bodyColor: 0xf97316,
    accentColor: 0x0f172a,
    rimColor: 0xfef08a,
    style: "taxi",
    maxSpeed: 53,
    boostSpeed: 73,
    accel: 36,
    boostAccel: 64,
    turnRate: 2.68,
    jumpVel: 17.0,
    doubleJumpVel: 14.2,
  },
];

/**
 * 8 Strategic Seoul Urban Jump Ramps & Nitro Boost Gates (RayCity Signature!)
 */
export const SEOUL_JUMP_RAMPS = [
  { id: "ramp-yeouidaero", name: "여의대로 하이점프 램프", x: 24, z: 238, rotY: Math.PI, length: 14, width: 7.4, height: 3.4, launchBoost: 18 },
  { id: "ramp-hangang-park", name: "여의도 한강 물빛 도약대", x: -16, z: 124, rotY: Math.PI * 0.5, length: 14, width: 7.0, height: 3.6, launchBoost: 20 },
  { id: "ramp-mapo-n", name: "마포대교 북단 부스트 램프", x: -56, z: 18, rotY: Math.PI, length: 15, width: 7.6, height: 3.6, launchBoost: 19 },
  { id: "ramp-wonhyo-s", name: "원효대교 남단 점프대", x: 64, z: 108, rotY: Math.PI, length: 15, width: 7.4, height: 3.8, launchBoost: 20 },
  { id: "ramp-gwanghwamun", name: "세종대로 광화문 도약대", x: -36, z: -158, rotY: Math.PI, length: 14, width: 7.6, height: 3.4, launchBoost: 18 },
  { id: "ramp-cheonggye", name: "청계천 수로 점프대", x: 96, z: -175, rotY: -Math.PI * 0.5, length: 13, width: 6.8, height: 3.5, launchBoost: 19 },
  { id: "ramp-jongno2", name: "종로2가 보신각 점프대", x: 112, z: -214, rotY: Math.PI * 0.5, length: 14, width: 7.2, height: 3.4, launchBoost: 18 },
  { id: "ramp-ydp", name: "영등포 경인로 부스트 램프", x: -176, z: 368, rotY: -Math.PI * 0.5, length: 14, width: 7.4, height: 3.4, launchBoost: 18 },
];

/**
 * Pure deterministic RayCity arcade car kinematics step (unit-tested in Node!).
 */
export function stepRayCityKinematics(state, input, spec, dt, {
  groundY = 0,
  worldBound = 462,
  rampSupport = null,
} = {}) {
  const stepDt = Math.min(Math.max(dt || 0, 0), 0.05);
  const events = {
    jumped: false,
    doubleJumped: false,
    landed: false,
    landingImpact: 0,
    rampLaunched: false,
    boostStarted: false,
  };

  if (state.jumpBufferTimer > 0) state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - stepDt);
  if (state.coyoteTimer > 0) state.coyoteTimer = Math.max(0, state.coyoteTimer - stepDt);
  if (state.rampCooldown > 0) state.rampCooldown = Math.max(0, state.rampCooldown - stepDt);

  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const wantsBoost = Boolean(input.boost) && state.nitro > (state.boosting ? 1.5 : 8.0);

  if (wantsBoost && !state.boosting) {
    events.boostStarted = true;
  }
  state.boosting = wantsBoost;

  // 1. Longitudinal Acceleration, Braking & RayCity Nitro Booster
  const targetTop = state.boosting ? spec.boostSpeed : spec.maxSpeed;
  if (state.boosting) {
    const thrust = spec.boostAccel * (throttle < 0 ? 0.5 : 1.0);
    state.speed += thrust * stepDt;
    state.nitro = Math.max(0, state.nitro - 24.0 * stepDt);
  } else if (throttle > 0) {
    const accelScale = state.speed < 0 ? 2.4 : 1.0 - Math.max(0, state.speed / targetTop) * 0.42;
    state.speed += spec.accel * accelScale * stepDt;
  } else if (throttle < 0) {
    if (state.speed > 1.5) {
      state.speed = Math.max(0, state.speed - spec.accel * 2.2 * stepDt);
    } else {
      state.speed = Math.max(-spec.maxSpeed * 0.36, state.speed - spec.accel * 0.72 * stepDt);
    }
  } else {
    const drag = state.grounded ? 14.5 : 3.2;
    if (Math.abs(state.speed) <= drag * stepDt) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag * stepDt;
  }

  // Softly bleed overspeed after booster ends
  if (!state.boosting && state.speed > spec.maxSpeed) {
    state.speed = Math.max(spec.maxSpeed, state.speed - 22 * stepDt);
  }
  state.speed = Math.max(-spec.maxSpeed * 0.38, Math.min(spec.boostSpeed, state.speed));
  state.braking = throttle < 0 && state.speed > 2.5;

  // 2. Speed-Responsive Arcade Steering & Drift Slip
  const speedRatio = Math.min(1, Math.abs(state.speed) / 14);
  const reverseSign = state.speed < -0.5 ? -1 : 1;
  const airSteerFactor = state.grounded ? 1.0 : 0.48;
  const highSpeedStability = 1.0 - Math.min(0.42, (Math.abs(state.speed) / spec.boostSpeed) * 0.42);
  const yawDelta = steer * spec.turnRate * speedRatio * highSpeedStability * airSteerFactor * reverseSign * stepDt;
  state.heading += yawDelta;

  const isDrifting = state.grounded && Math.abs(steer) > 0.25 && state.speed > 20;
  state.drifting = isDrifting;
  const targetDriftAngle = isDrifting ? steer * 0.26 * Math.min(1, (state.speed - 16) / 30) : 0;
  state.driftAngle += (targetDriftAngle - state.driftAngle) * Math.min(1, stepDt * 9);
  state.steerVisual += (steer * 0.44 - state.steerVisual) * Math.min(1, stepDt * 14);

  // Nitro Recharge (passive + drift bonus + high-speed cruise bonus!)
  if (!state.boosting) {
    const passiveRate = 7.5 + (isDrifting ? 24.0 : 0) + (state.speed > 34 ? 4.5 : 0);
    state.nitro = Math.min(100, state.nitro + passiveRate * stepDt);
  }

  // 3. Horizontal Translation
  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);
  state.x += fwdX * state.speed * stepDt;
  state.z += fwdZ * state.speed * stepDt;
  state.x = Math.max(-worldBound, Math.min(worldBound, state.x));
  state.z = Math.max(-worldBound, Math.min(worldBound, state.z));

  // 4. RayCity Hydraulic Car Jump + Double Jump + Ramp Launch!
  if (input.jumpPressed) {
    state.jumpBufferTimer = 0.12;
  }

  const supportY = rampSupport ? Math.max(groundY, rampSupport.y) : groundY;
  if (rampSupport && rampSupport.atLip && state.grounded && state.speed > 14 && state.rampCooldown <= 0) {
    state.vy = Math.max(state.vy, spec.jumpVel * 1.18 + Math.min(6, state.speed * 0.14));
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpsUsed = 1;
    state.rampCooldown = 0.65;
    state.nitro = Math.min(100, state.nitro + 24);
    events.rampLaunched = true;
  }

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
      state.speed = Math.min(spec.boostSpeed, state.speed + 5.5);
      events.doubleJumped = true;
    }
  }

  // Vertical Gravity & Suspension Landing
  const gravity = 34.0;
  state.vy -= gravity * stepDt;
  state.y += state.vy * stepDt;

  if (state.y <= supportY) {
    const impact = Math.max(0, -state.vy);
    state.y = supportY;
    if (!state.grounded && impact > 5.5) {
      events.landed = true;
      events.landingImpact = Math.min(1, impact / 26);
      state.bounceOffset = -Math.min(0.32, impact * 0.015);
      state.nitro = Math.min(100, state.nitro + Math.min(16, state.airTime * 9));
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

  // Spring suspension & body pitch/roll dynamics
  state.bounceOffset += (0 - state.bounceOffset) * Math.min(1, stepDt * 12);
  if (state.airFlipTimer > 0) state.airFlipTimer = Math.max(0, state.airFlipTimer - stepDt);

  const targetRoll = state.grounded ? -steer * Math.min(1, Math.abs(state.speed) / 28) * 0.095 : 0;
  const targetPitch = state.grounded
    ? (state.boosting ? -0.06 : throttle > 0 ? -0.032 : state.braking ? 0.055 : 0) + (rampSupport ? -rampSupport.slopePitch : 0)
    : Math.max(-0.28, Math.min(0.24, -state.vy * 0.014));
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, stepDt * 10);
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, stepDt * 9);

  // Wheel rotation & 6-speed gearbox telemetry (scale world speed -> iconic RayCity KM/H!)
  state.wheelSpin += state.speed * stepDt * 2.1;
  const kmh = Math.round(Math.abs(state.speed) * 4.0);
  state.kmh = kmh;
  if (state.speed < -0.6) {
    state.gear = "R";
    state.rpm01 = Math.min(1, 0.25 + kmh / 65);
  } else if (kmh < 2) {
    state.gear = "N";
    state.rpm01 = 0.14;
  } else {
    const thresholds = [0, 42, 84, 132, 182, 232, 330];
    let g = 1;
    for (let i = 1; i <= 6; i++) {
      if (kmh >= thresholds[i - 1]) g = i;
    }
    state.gear = String(g);
    const low = thresholds[g - 1];
    const high = thresholds[g];
    state.rpm01 = Math.max(0.24, Math.min(1.0, 0.24 + ((kmh - low) / Math.max(1, high - low)) * 0.74 + (state.boosting ? 0.12 : 0)));
  }

  // Finite coordinate safety guard
  if (!Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.z)) {
    state.x = 24;
    state.y = Math.max(0, groundY);
    state.z = 266;
    state.speed = 0;
    state.vy = 0;
  }

  return events;
}

/**
 * RayCity Seoul Open-World PBR Vehicle, Ramp & VFX Engine
 */
export class RayCityVehicleEngine {
  constructor(scene, terrainEngine, {
    osmBuildings = [],
    onJump = null,
    onLand = null,
    onRampLaunch = null,
    onBoostStart = null,
  } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onJump = onJump;
    this.onLand = onLand;
    this.onRampLaunch = onRampLaunch;
    this.onBoostStart = onBoostStart;

    this.group = new THREE.Group();
    this.group.name = "RayCity_Seoul_Vehicles";
    this.scene.add(this.group);

    this.active = false;
    this.carIndex = 0;
    this.spec = RAYCITY_CARS[0];
    this.state = {
      x: 24,
      y: 0,
      z: 268,
      vy: 0,
      speed: 0,
      heading: Math.PI, // facing North up Yeouidaero toward IFC/Gwanghwamun!
      grounded: true,
      coyoteTimer: 0.12,
      jumpBufferTimer: 0,
      jumpsUsed: 0,
      airTime: 0,
      airFlipTimer: 0,
      rampCooldown: 0,
      nitro: 100,
      boosting: false,
      drifting: false,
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
      totalJumps: 0,
      totalBoosts: 0,
      maxKmhReached: 0,
    };

    this._prevJumpHeld = false;
    this._carRoot = null;
    this._chassisPivot = null;
    this._wheels = [];
    this._frontSteerPivots = [];
    this._flameMeshes = [];
    this._brakeMat = null;
    this._headlightBeam = null;
    this._shadowBlob = null;
    this._ramps = [];
    this._buildingGrid = new Map();
    this._gridCell = 24;
    this._time = 0;

    // Pooled VFX particles (zero per-frame allocations!)
    this._vfxCount = 56;
    this._vfxPool = [];
    this._vfxCursor = 0;
    this._vfxDummy = new THREE.Object3D();
    this._vfxColor = new THREE.Color();

    this._indexOSMBuildings(osmBuildings);
    this._buildJumpRamps();
    this._buildVfxPool();
    this._rebuildCarMesh();
  }

  _groundY(x, z) {
    if (!this.terrain) return 0;
    return Math.max(this.terrain.waterLevel + 0.18, this.terrain.getWalkableHeightAt(x, z));
  }

  _indexOSMBuildings(buildings = []) {
    this._buildingGrid.clear();
    for (const b of buildings || []) {
      const pts = b.p;
      if (!Array.isArray(pts) || pts.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const r = Math.max(2.0, Math.min(20, Math.hypot(maxX - minX, maxZ - minZ) * 0.44));
      const gy = this._groundY(cx, cz);
      const entry = { x: cx, z: cz, r, topY: gy + (Number(b.h) || 12) };

      const gx0 = Math.floor((cx - r) / this._gridCell);
      const gx1 = Math.floor((cx + r) / this._gridCell);
      const gz0 = Math.floor((cz - r) / this._gridCell);
      const gz1 = Math.floor((cz + r) / this._gridCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          let arr = this._buildingGrid.get(k);
          if (!arr) {
            arr = [];
            this._buildingGrid.set(k, arr);
          }
          arr.push(entry);
        }
      }
    }
  }

  _resolveBuildingCollisions() {
    const s = this.state;
    const carRadius = 1.65;
    const gx = Math.floor(s.x / this._gridCell);
    const gz = Math.floor(s.z / this._gridCell);
    let roofFloorY = -Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this._buildingGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const b of list) {
          const rx = s.x - b.x;
          const rz = s.z - b.z;
          const dist = Math.hypot(rx, rz);
          const minDist = b.r + carRadius;
          if (dist < minDist) {
            // Allow landing on top of low buildings if car jumped high enough!
            if (s.y >= b.topY - 1.35) {
              if (b.topY > roofFloorY) roofFloorY = b.topY;
              continue;
            }
            // Smooth tangential slide push-out (never dead-stop or get stuck!)
            const inv = dist > 0.001 ? 1 / dist : 1;
            const nx = dist > 0.001 ? rx * inv : 1;
            const nz = dist > 0.001 ? rz * inv : 0;
            const pen = minDist - dist;
            s.x += nx * pen;
            s.z += nz * pen;

            const fx = Math.sin(s.heading);
            const fz = Math.cos(s.heading);
            const into = fx * nx + fz * nz;
            if (into < 0) {
              s.speed *= Math.max(0.55, 1 + into * 0.45);
              if (Math.abs(s.speed) > 10) {
                this._spawnVfx(s.x - nx * 1.1, s.y + 0.7, s.z - nz * 1.1, 0xfbbf24, 0.35);
              }
            }
          }
        }
      }
    }
    return roofFloorY;
  }

  _buildJumpRamps() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.8 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    const boostChevronMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });

    for (const r of SEOUL_JUMP_RAMPS) {
      const gy = this._groundY(r.x, r.z);
      const g = new THREE.Group();
      g.position.set(r.x, gy, r.z);
      g.rotation.y = r.rotY;

      // Wedge ramp geometry grounded cleanly into asphalt (inclines along local +Z from y=0 to y=r.height!)
      const slopeLen = Math.hypot(r.length, r.height);
      const pitch = Math.atan2(r.height, r.length);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.32, slopeLen), deckMat);
      deck.position.set(0, r.height * 0.5 - 0.08, 0);
      deck.rotation.x = -pitch;
      deck.receiveShadow = true;
      g.add(deck);

      // Solid structural under-wedge support so ramp sits flush on road
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(r.width - 0.3, r.height, 0.6), steelMat);
      backWall.position.set(0, r.height * 0.5 - 0.05, r.length * 0.48);
      g.add(backWall);

      // Glowing neon side rails
      for (const sx of [-r.width * 0.5, r.width * 0.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.55, slopeLen), neonMat);
        rail.position.set(sx, r.height * 0.5 + 0.3, 0);
        rail.rotation.x = -pitch;
        g.add(rail);

        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, r.height, 0.42), steelMat);
        leg.position.set(sx * 0.9, r.height * 0.5, r.length * 0.48);
        g.add(leg);
      }

      // Animated yellow boost chevrons along ramp deck
      for (let k = -1; k <= 1; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(r.width * 0.58, 0.08, 0.55), boostChevronMat);
        const zOff = k * (r.length * 0.26);
        const yOff = ((zOff + r.length * 0.5) / r.length) * r.height + 0.2;
        bar.position.set(0, yOff, zOff);
        bar.rotation.x = -pitch;
        g.add(bar);
      }

      this.group.add(g);
      this._ramps.push({ ...r, gy, pitch, cosR: Math.cos(-r.rotY), sinR: Math.sin(-r.rotY) });
    }
  }

  _sampleRampSupport(x, z) {
    for (const r of this._ramps) {
      const dx = x - r.x;
      const dz = z - r.z;
      // Transform into ramp local frame (ramp goes -length/2 -> +length/2 along local +Z)
      const lx = dx * r.cosR + dz * r.sinR;
      const lz = -dx * r.sinR + dz * r.cosR;
      if (Math.abs(lx) <= r.width * 0.55 && lz >= -r.length * 0.52 && lz <= r.length * 0.52) {
        const frac = THREE.MathUtils.clamp((lz + r.length * 0.5) / r.length, 0, 1);
        return {
          ramp: r,
          y: r.gy + frac * r.height + 0.16,
          slopePitch: r.pitch,
          atLip: frac > 0.78,
        };
      }
    }
    return null;
  }

  _buildVfxPool() {
    const geo = new THREE.DodecahedronGeometry(0.28, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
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

  _spawnVfx(x, y, z, colorHex = 0x38bdf8, scale = 0.55, vx = 0, vy = 2.4, vz = 0, life = 0.36) {
    const p = this._vfxPool[this._vfxCursor];
    const idx = this._vfxCursor;
    this._vfxCursor = (this._vfxCursor + 1) % this._vfxCount;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx + (Math.random() - 0.5) * 2.8;
    p.vy = vy + Math.random() * 1.8;
    p.vz = vz + (Math.random() - 0.5) * 2.8;
    p.life = life;
    p.maxLife = life;
    p.scale = scale;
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
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 8.0 * dt;
        const t = p.life / p.maxLife;
        this._vfxDummy.position.set(p.x, p.y, p.z);
        this._vfxDummy.scale.setScalar(p.scale * t);
      }
      this._vfxDummy.updateMatrix();
      this._vfxMesh.setMatrixAt(i, this._vfxDummy.matrix);
    }
    if (dirty) this._vfxMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Builds a sculpted, high-gloss PBR clearcoat sports car / SUV / Seoul Turbo Taxi!
   */
  _rebuildCarMesh() {
    if (this._carRoot) {
      this.group.remove(this._carRoot);
    }
    this._wheels = [];
    this._frontSteerPivots = [];
    this._flameMeshes = [];

    const spec = this.spec;
    const isSuv = spec.style === "suv";
    const isSuper = spec.style === "supercar";

    const root = new THREE.Group();
    root.name = `RayCityCar_${spec.id}`;
    this._carRoot = root;

    // Grounded soft contact shadow blob (stays on ground even during huge RayCity jumps!)
    const shadowGeo = new THREE.PlaneGeometry(3.2, 5.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050810, transparent: true, opacity: 0.42, depthWrite: false });
    this._shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    this._shadowBlob.position.y = 0.06;
    root.add(this._shadowBlob);

    const chassis = new THREE.Group();
    this._chassisPivot = chassis;
    root.add(chassis);

    // Clearcoat Automotive Paint PBR Material (reflects HDRI sky & Seoul glass skyline!)
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: spec.bodyColor,
      metalness: 0.68,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.6,
    });
    const carbonMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.34, metalness: 0.62 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1420,
      roughness: 0.05,
      metalness: 0.88,
      clearcoat: 1.0,
      envMapIntensity: 1.9,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.94 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.88, metalness: 0.05 });
    const rimMat = new THREE.MeshStandardMaterial({ color: spec.rimColor, roughness: 0.22, metalness: 0.86 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 1.8 });
    this._brakeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xff1e2e, emissiveIntensity: 0.85 });

    const bodyW = isSuv ? 2.18 : 2.12;
    const bodyH = isSuv ? 0.98 : isSuper ? 0.56 : 0.68;
    const bodyL = isSuv ? 4.65 : 4.78;
    const baseY = isSuv ? 0.86 : 0.64;

    // 1. Sculpted Main Widebody Lower Tub
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), paintMat);
    lowerBody.position.y = baseY;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    chassis.add(lowerBody);

    // Front aerodynamic splitter & rear carbon diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.14, 0.14, 0.85), carbonMat);
    splitter.position.set(0, baseY - bodyH * 0.44, bodyL * 0.5 - 0.24);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.24, 0.52), carbonMat);
    diffuser.position.set(0, baseY - bodyH * 0.36, -bodyL * 0.5 + 0.15);
    chassis.add(splitter, diffuser);

    // Sculpted Hood Slope
    const hood = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.92, 0.22, 1.55), paintMat);
    hood.position.set(0, baseY + bodyH * 0.46, 1.35);
    hood.rotation.x = 0.09;
    chassis.add(hood);

    // 2. Cabin Greenhouse (tinted panoramic glass + metallic roof)
    const cabW = isSuv ? 1.94 : 1.76;
    const cabH = isSuv ? 0.86 : isSuper ? 0.48 : 0.58;
    const cabL = isSuv ? 2.85 : 2.28;
    const cabZ = isSuv ? -0.35 : -0.18;
    const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, cabL), glassMat);
    cabinGlass.position.set(0, baseY + bodyH * 0.5 + cabH * 0.46, cabZ);
    cabinGlass.castShadow = true;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(cabW * 0.92, 0.11, cabL * 0.78), paintMat);
    roofCap.position.set(0, baseY + bodyH * 0.5 + cabH * 0.92, cabZ - 0.08);
    chassis.add(cabinGlass, roofCap);

    // Rear GT Wing Spoiler (except SUV which gets roof rack)
    if (!isSuv) {
      const wingY = baseY + bodyH * 0.5 + (isSuper ? 0.44 : 0.38);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.10, 0.44), carbonMat);
      wing.position.set(0, wingY, -bodyL * 0.5 + 0.28);
      wing.rotation.x = 0.12;
      chassis.add(wing);
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.38, 0.22), carbonMat);
        strut.position.set(sx, wingY - 0.2, -bodyL * 0.5 + 0.28);
        chassis.add(strut);
      }
    }

    // Iconic Seoul Taxi Roof Lamp if Taxi-Turbo!
    if (spec.style === "taxi") {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.24, 0.32),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.5 })
      );
      lamp.position.set(0, baseY + bodyH * 0.5 + cabH + 0.16, cabZ + 0.1);
      chassis.add(lamp);
    }

    // 3. LED Headlights + Full-Width Cyber LED Taillight Bar + Night Headlight Cones
    for (const sx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.12), headMat);
      hl.position.set(sx, baseY + 0.08, bodyL * 0.5 + 0.02);
      chassis.add(hl);
    }
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.16, 0.12), this._brakeMat);
    tailBar.position.set(0, baseY + 0.12, -bodyL * 0.5 - 0.02);
    chassis.add(tailBar);

    // Translucent volumetric headlight ground beams (visible at dusk/night!)
    const beamGeo = new THREE.ConeGeometry(2.6, 15, 10, 1, true);
    beamGeo.rotateX(-Math.PI * 0.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this._headlightBeam = new THREE.Mesh(beamGeo, beamMat);
    this._headlightBeam.position.set(0, baseY - 0.1, bodyL * 0.5 + 7.5);
    this._headlightBeam.visible = false;
    chassis.add(this._headlightBeam);

    // 4. Dual Chrome Exhaust Pipes + Animated RayCity Nitro Afterburner Jet Cones!
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const sx of [-0.56, 0.56]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.36, 10), chromeMat);
      pipe.rotation.x = Math.PI * 0.5;
      pipe.position.set(sx, baseY - bodyH * 0.32, -bodyL * 0.5 - 0.12);
      chassis.add(pipe);

      const flameGroup = new THREE.Group();
      flameGroup.position.set(sx, baseY - bodyH * 0.32, -bodyL * 0.5 - 0.3);
      const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.2, 8), outerFlameMat);
      outerCone.rotation.x = -Math.PI * 0.5;
      outerCone.position.z = -1.1;
      const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.35, 8), innerFlameMat);
      innerCone.rotation.x = -Math.PI * 0.5;
      innerCone.position.z = -0.68;
      flameGroup.add(outerCone, innerCone);
      flameGroup.visible = false;
      chassis.add(flameGroup);
      this._flameMeshes.push(flameGroup);
    }

    // 5. 4 PBR Alloy Wheels with Independent Front Steering Pivots!
    const wheelR = isSuv ? 0.48 : 0.40;
    const wheelW = 0.34;
    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, wheelW + 0.03, 8);
    rimGeo.rotateZ(Math.PI * 0.5);

    const wheelCoords = [
      [-bodyW * 0.52, wheelR, 1.48, true],
      [bodyW * 0.52, wheelR, 1.48, true],
      [-bodyW * 0.52, wheelR, -1.42, false],
      [bodyW * 0.52, wheelR, -1.42, false],
    ];
    for (const [wx, wy, wz, isFront] of wheelCoords) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      const wheelGrp = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wheelGrp.add(tire, rim);
      steerPivot.add(wheelGrp);
      root.add(steerPivot);
      this._wheels.push(wheelGrp);
      if (isFront) this._frontSteerPivots.push(steerPivot);
    }

    root.visible = this.active;
    this.group.add(root);
    this._syncVisualTransform();
  }

  enterCar(x, z, heading = Math.PI) {
    this.active = true;
    const gy = this._groundY(x, z);
    this.state.x = x;
    this.state.y = gy;
    this.state.z = z;
    this.state.vy = 0;
    this.state.speed = 0;
    this.state.heading = heading;
    this.state.grounded = true;
    this.state.coyoteTimer = 0.12;
    this.state.jumpsUsed = 0;
    this.state.boosting = false;
    this.state.drifting = false;
    if (this._carRoot) this._carRoot.visible = true;
    this._syncVisualTransform();
  }

  exitCar() {
    this.active = false;
    this.state.speed = 0;
    this.state.boosting = false;
    this.state.drifting = false;
    if (this._carRoot) this._carRoot.visible = false;
    return new THREE.Vector3(this.state.x + 2.6, this._groundY(this.state.x + 2.6, this.state.z), this.state.z);
  }

  teleportTo(x, z, heading = Math.PI) {
    const gy = this._groundY(x, z);
    this.state.x = x;
    this.state.y = gy + 0.4;
    this.state.z = z;
    this.state.vy = 0;
    this.state.speed = 0;
    this.state.heading = heading;
    this.state.grounded = true;
    this._syncVisualTransform();
  }

  cycleCar(delta = 1) {
    this.carIndex = (this.carIndex + delta + RAYCITY_CARS.length) % RAYCITY_CARS.length;
    this.spec = RAYCITY_CARS[this.carIndex];
    this._rebuildCarMesh();
    return this.spec;
  }

  selectCarById(id) {
    const idx = RAYCITY_CARS.findIndex((c) => c.id === id);
    if (idx >= 0) {
      this.carIndex = idx;
      this.spec = RAYCITY_CARS[idx];
      this._rebuildCarMesh();
    }
    return this.spec;
  }

  getPositionVector(target = new THREE.Vector3()) {
    return target.set(this.state.x, this.state.y, this.state.z);
  }

  getTelemetry() {
    return {
      active: this.active,
      carId: this.spec.id,
      carName: this.spec.name,
      kmh: this.state.kmh,
      gear: this.state.gear,
      rpm01: this.state.rpm01,
      nitro: Math.round(this.state.nitro),
      boosting: this.state.boosting,
      drifting: this.state.drifting,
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

  update(dt, input = {}, isNight = false) {
    this._time += dt;
    this._updateVfx(dt);
    if (!this.active) return null;

    const jumpHeld = Boolean(input.jump);
    const jumpPressed = jumpHeld && !this._prevJumpHeld;
    this._prevJumpHeld = jumpHeld;

    const baseGround = this._groundY(this.state.x, this.state.z);
    const rampSupport = this._sampleRampSupport(this.state.x, this.state.z);
    const roofFloor = this._resolveBuildingCollisions();
    const effectiveGround = Math.max(baseGround, roofFloor);

    const events = stepRayCityKinematics(
      this.state,
      {
        forward: Boolean(input.forward),
        backward: Boolean(input.backward),
        left: Boolean(input.left),
        right: Boolean(input.right),
        boost: Boolean(input.boost),
        jumpPressed,
      },
      this.spec,
      dt,
      { groundY: effectiveGround, worldBound: 460, rampSupport }
    );

    if (this.state.kmh > this.state.maxKmhReached) {
      this.state.maxKmhReached = this.state.kmh;
    }

    // Trigger VFX & callbacks!
    const s = this.state;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    if (events.jumped || events.doubleJumped) {
      s.totalJumps++;
      const col = events.doubleJumped ? 0x38bdf8 : 0xfacc15;
      for (let i = 0; i < 6; i++) {
        this._spawnVfx(s.x + (Math.random() - 0.5) * 1.8, s.y + 0.3, s.z + (Math.random() - 0.5) * 2.4, col, 0.52);
      }
      this.onJump?.(events.doubleJumped, this.getPositionVector());
    }
    if (events.rampLaunched) {
      s.totalJumps++;
      for (let i = 0; i < 10; i++) {
        this._spawnVfx(s.x - fx * 1.8, s.y + 0.35, s.z - fz * 1.8, 0x38bdf8, 0.65);
      }
      this.onRampLaunch?.(rampSupport?.ramp, this.getPositionVector());
    }
    if (events.landed) {
      for (let i = 0; i < 6; i++) {
        this._spawnVfx(s.x + (Math.random() - 0.5) * 2.0, s.y + 0.15, s.z + (Math.random() - 0.5) * 2.2, 0xcbd5e1, 0.5);
      }
      this.onLand?.(events.landingImpact, this.getPositionVector());
    }
    if (events.boostStarted) {
      s.totalBoosts++;
      this.onBoostStart?.(this.getPositionVector());
    }

    // Continuous Nitro exhaust sparks & Drift rear-wheel sparks!
    if (s.boosting) {
      this._spawnVfx(
        s.x - fx * 2.7 + (Math.random() - 0.5) * 0.9,
        s.y + 0.45,
        s.z - fz * 2.7 + (Math.random() - 0.5) * 0.9,
        Math.random() < 0.65 ? 0x38bdf8 : 0xf97316,
        0.48,
        -fx * 10,
        0.6,
        -fz * 10,
        0.24
      );
    } else if (s.drifting) {
      this._spawnVfx(
        s.x - fx * 1.5 + (Math.random() - 0.5) * 1.8,
        s.y + 0.16,
        s.z - fz * 1.5 + (Math.random() - 0.5) * 1.8,
        Math.random() < 0.5 ? 0xfef08a : 0xe2e8f0,
        0.38,
        0,
        1.2,
        0,
        0.28
      );
    }

    this._syncVisualTransform(isNight);
    return events;
  }

  _syncVisualTransform(isNight = false) {
    if (!this._carRoot || !this._chassisPivot) return;
    const s = this.state;
    this._carRoot.position.set(s.x, s.y, s.z);
    this._carRoot.rotation.y = s.heading + s.driftAngle;

    // Chassis bounce, pitch, roll & double-jump air flourish!
    const flipPitch = s.airFlipTimer > 0 ? Math.sin((s.airFlipTimer / 0.55) * Math.PI) * -0.35 : 0;
    this._chassisPivot.position.y = s.bounceOffset;
    this._chassisPivot.rotation.x = s.bodyPitch + flipPitch;
    this._chassisPivot.rotation.z = s.bodyRoll;

    for (const w of this._wheels) w.rotation.x = s.wheelSpin;
    for (const p of this._frontSteerPivots) p.rotation.y = s.steerVisual;

    // Grounded contact shadow dynamically scales down & fades as you jump sky-high!
    if (this._shadowBlob) {
      const groundAtCar = this._groundY(s.x, s.z);
      const heightAbove = Math.max(0, s.y - groundAtCar);
      this._shadowBlob.position.y = -heightAbove + 0.08;
      const sc = Math.max(0.45, 1.0 - heightAbove * 0.03);
      this._shadowBlob.scale.set(sc, 1, sc);
      this._shadowBlob.material.opacity = Math.max(0.12, 0.44 - heightAbove * 0.02);
    }

    // Brake light flare, night headlight beams & roaring dual nitro flames!
    if (this._brakeMat) {
      this._brakeMat.emissiveIntensity = s.braking ? 3.2 : isNight ? 1.4 : 0.75;
    }
    if (this._headlightBeam) {
      this._headlightBeam.visible = Boolean(isNight);
    }
    for (const flame of this._flameMeshes) {
      flame.visible = s.boosting;
      if (s.boosting) {
        const pulse = 0.88 + Math.sin(this._time * 58) * 0.28;
        flame.scale.set(1.0, 1.0, pulse);
      }
    }
  }
}
