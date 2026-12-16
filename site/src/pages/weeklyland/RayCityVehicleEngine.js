import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SEOUL_PATHS } from "./SeoulMapData.js";
import { recordLoadedPropAsset } from "./RealisticPBRMaterials.js";

/**
 * RayCity-Inspired Seoul Open-World Commercial-Design (Unbranded) Blender PBR Vehicles
 */
export const RAYCITY_CARS = [
  {
    id: "ray-gt",
    glbPath: "models/cars/ray-gt.glb",
    lodPath: "models/cars/lod_ray-gt.glb",
    name: "RAY-GT 패스트백",
    subtitle: "크림슨 레드 스포츠 GT (실사 3D PBR)",
    bodyColor: 0xc91b28,
    accentColor: 0x111827,
    rimColor: 0xe2e8f0,
    style: "coupe",
    maxSpeed: 56,     // ~224 km/h
    boostSpeed: 76,   // ~304 km/h
    accel: 36,
    boostAccel: 66,
    turnRate: 2.35,
    jumpVel: 16.6,
    doubleJumpVel: 14.0,
  },
  {
    id: "seoul-n",
    glbPath: "models/cars/seoul-n.glb",
    lodPath: "models/cars/lod_seoul-n.glb",
    name: "SEOUL-N 쿠페",
    subtitle: "퍼포먼스 블루 스포츠 쿠페 (실사 3D PBR)",
    bodyColor: 0x4584c7,
    accentColor: 0xef4444,
    rimColor: 0x1e293b,
    style: "hatch",
    maxSpeed: 58,
    boostSpeed: 78,
    accel: 41,
    boostAccel: 68,
    turnRate: 2.55,
    jumpVel: 16.0,
    doubleJumpVel: 13.6,
  },
  {
    id: "han-v12",
    glbPath: "models/cars/han-v12.glb",
    lodPath: "models/cars/lod_han-v12.glb",
    name: "HAN-V12 스파이더",
    subtitle: "한강 미드십 슈퍼카 (실사 3D PBR)",
    bodyColor: 0xeab308,
    accentColor: 0x0f172a,
    rimColor: 0x1e293b,
    style: "supercar",
    maxSpeed: 63,
    boostSpeed: 84,
    accel: 40,
    boostAccel: 72,
    turnRate: 2.45,
    jumpVel: 15.4,
    doubleJumpVel: 13.4,
  },
  {
    id: "seoul-g",
    glbPath: "models/cars/seoul-g.glb",
    lodPath: "models/cars/lod_seoul-g.glb",
    name: "SEOUL-G SUV",
    subtitle: "옵시디언 럭셔리 오프로드 SUV (실사 3D PBR)",
    bodyColor: 0x181c24,
    accentColor: 0x94a3b8,
    rimColor: 0xcbd5e1,
    style: "suv",
    maxSpeed: 52,
    boostSpeed: 70,
    accel: 32,
    boostAccel: 58,
    turnRate: 2.18,
    jumpVel: 19.4,
    doubleJumpVel: 15.8,
  },
  {
    id: "taxi-turbo",
    glbPath: "models/cars/taxi-turbo.glb",
    lodPath: "models/cars/lod_taxi-turbo.glb",
    name: "해치 터보 택시",
    subtitle: "서울 해치 오렌지 스포츠 택시 (실사 3D PBR)",
    bodyColor: 0xea580c,
    accentColor: 0x0f172a,
    rimColor: 0xe2e8f0,
    style: "taxi",
    maxSpeed: 55,
    boostSpeed: 75,
    accel: 38,
    boostAccel: 66,
    turnRate: 2.68,
    jumpVel: 17.2,
    doubleJumpVel: 14.4,
  },
];

/**
 * 8 Strategic Seoul Urban Jump Ramps positioned neatly on wide right-hand express lanes
 * (leaves adjacent passing lanes wide open for cruising & AI traffic!).
 */
export const SEOUL_JUMP_RAMPS = [
  { id: "ramp-yeouidaero", name: "여의대로 하이점프 램프", x: 29.2, z: 244, rotY: Math.PI, length: 15, width: 6.4, height: 3.4, launchBoost: 18 },
  { id: "ramp-hangang-park", name: "여의도 한강 물빛 도약대", x: -16, z: 120.5, rotY: Math.PI * 0.5, length: 14, width: 6.2, height: 3.6, launchBoost: 20 },
  { id: "ramp-mapo-n", name: "마포대교 북단 부스트 램프", x: -51.2, z: 22, rotY: Math.PI, length: 15, width: 6.6, height: 3.6, launchBoost: 19 },
  { id: "ramp-wonhyo-s", name: "원효대교 남단 점프대", x: 120.2, z: 96, rotY: Math.PI, length: 15, width: 6.4, height: 3.8, launchBoost: 20 },
  { id: "ramp-gwanghwamun", name: "세종대로 광화문 도약대", x: -30.5, z: -158, rotY: Math.PI, length: 15, width: 6.6, height: 3.4, launchBoost: 18 },
  { id: "ramp-cheonggye", name: "청계천 수로 점프대", x: 96, z: -172, rotY: -Math.PI * 0.5, length: 14, width: 6.0, height: 3.5, launchBoost: 19 },
  { id: "ramp-jongno2", name: "종로2가 보신각 점프대", x: 112, z: -209.5, rotY: Math.PI * 0.5, length: 15, width: 6.4, height: 3.4, launchBoost: 18 },
  { id: "ramp-ydp", name: "영등포 경인로 부스트 램프", x: -176, z: 365.5, rotY: -Math.PI * 0.5, length: 15, width: 6.4, height: 3.4, launchBoost: 18 },
];

// Realistic Korean urban traffic paint colors applied to cloned Blender cars
const TRAFFIC_PAINT_PALETTE = [
  0xf1f5f9, // Pearl White (가장 흔한 서울 흰색 승용차)
  0x94a3b8, // Metallic Silver
  0x334155, // Urban Charcoal Gray
  0x0f172a, // Obsidian Black Sedan
  0x1e3a5f, // Midnight Navy
  0xea580c, // Seoul Haechi Orange Taxi
  0x475569, // Titanium Gray
  0x7f1d1d, // Deep Burgundy
];

const TRAFFIC_ROAD_IDS = [
  "road-yeouidaero",
  "road-uisadang",
  "road-gukjegeumyung",
  "road-yunjungno",
  "road-seogang-axis",
  "road-wonhyo-axis",
  "road-gangbyeon",
  "road-sejongdaero",
  "road-jongro",
  "road-yulgokro",
  "road-euljiro",
  "road-yeongdeungpo",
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
  state.steerVisual += (steer * 0.42 - state.steerVisual) * Math.min(1, stepDt * 14);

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

  // 4. RayCity Hydraulic Car Jump + Double Jump + Ramp Launch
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

  state.bounceOffset += (0 - state.bounceOffset) * Math.min(1, stepDt * 12);
  if (state.airFlipTimer > 0) state.airFlipTimer = Math.max(0, state.airFlipTimer - stepDt);

  const targetRoll = state.grounded ? -steer * Math.min(1, Math.abs(state.speed) / 28) * 0.095 : 0;
  const targetPitch = state.grounded
    ? (state.boosting ? -0.055 : throttle > 0 ? -0.028 : state.braking ? 0.052 : 0) + (rampSupport ? -rampSupport.slopePitch : 0)
    : Math.max(-0.28, Math.min(0.24, -state.vy * 0.014));
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, stepDt * 10);
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, stepDt * 9);

  state.wheelSpin += state.speed * stepDt * 2.2;
  const kmh = Math.round(Math.abs(state.speed) * 4.0);
  state.kmh = kmh;
  if (state.speed < -0.6) {
    state.gear = "R";
    state.rpm01 = Math.min(1, 0.25 + kmh / 65);
  } else if (kmh < 2) {
    state.gear = "N";
    state.rpm01 = 0.14;
  } else {
    const thresholds = [0, 44, 88, 136, 188, 240, 340];
    let g = 1;
    for (let i = 1; i <= 6; i++) {
      if (kmh >= thresholds[i - 1]) g = i;
    }
    state.gear = String(g);
    const low = thresholds[g - 1];
    const high = thresholds[g];
    state.rpm01 = Math.max(0.24, Math.min(1.0, 0.24 + ((kmh - low) / Math.max(1, high - low)) * 0.74 + (state.boosting ? 0.12 : 0)));
  }

  if (!Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.z)) {
    state.x = 24;
    state.y = Math.max(0, groundY);
    state.z = 276;
    state.speed = 0;
    state.vy = 0;
  }

  return events;
}

/**
 * RayCity Seoul Open-World Blender-PBR Vehicle, Multi-Lane AI Traffic & Jump Ramp Engine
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

    this.trafficGroup = new THREE.Group();
    this.trafficGroup.name = "RayCity_Seoul_AI_Traffic";
    this.group.add(this.trafficGroup);

    this.active = false;
    this.carIndex = 0;
    this.spec = RAYCITY_CARS[0];
    this.state = {
      x: 24,
      y: 0,
      z: 276,
      vy: 0,
      speed: 0,
      heading: Math.PI, // Facing North up wide 20m Yeouidaero!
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
    this._brakeMats = [];
    this._headlightBeam = null;
    this._shadowBlob = null;
    this._ramps = [];
    this._buildingGrid = new Map();
    this._gridCell = 24;
    this._time = 0;

    // Blender GLB Model Cache (Full Hero GLBs for player + Ultra-Lean LOD GLBs for 36 AI traffic cars!)
    this._gltfLoader = new GLTFLoader();
    this._glbCache = new Map();
    this._lodCache = new Map();
    this._glbLoadedCount = 0;
    this._trafficAgents = [];
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();

    // Pooled VFX particles (zero per-frame allocations!)
    this._vfxCount = 64;
    this._vfxPool = [];
    this._vfxCursor = 0;
    this._vfxDummy = new THREE.Object3D();
    this._vfxColor = new THREE.Color();

    this._indexOSMBuildings(osmBuildings);
    this._buildJumpRamps();
    this._buildVfxPool();
    this._rebuildCarMesh();
    this._preloadBlenderModels();
  }

  _groundY(x, z) {
    if (!this.terrain) return 0.25;
    // Road asphalt ribbons sit at terrainY + 0.24m — add +0.25m so ALL tires rest 100% flush ON TOP of asphalt!
    return Math.max(this.terrain.waterLevel + 0.18, this.terrain.getWalkableHeightAt(x, z)) + 0.25;
  }

  _preloadBlenderModels() {
    // 1. Load Full Showroom Hero GLBs for player's selectable fleet (high-poly sculpted bodywork + 4 spinning hubs!)
    for (const car of RAYCITY_CARS) {
      this._gltfLoader.load(
        car.glbPath,
        (gltf) => {
          const root = gltf.scene;
          root.traverse((ch) => {
            if (ch.isMesh) {
              ch.castShadow = true;
              ch.receiveShadow = true;
            }
          });
          this._glbCache.set(car.id, root);
          this._glbLoadedCount++;
          if (car.id === this.spec.id) {
            this._rebuildCarMesh();
          }
        },
        undefined,
        () => {}
      );
    }

    // 2. Load Ultra-Lean AI Traffic LOD GLBs (~3.4k tris, 4 draw calls per car) + OpenGame Bus & Cargo Van!
    const trafficEntries = [
      ...RAYCITY_CARS.map((c) => ({ id: c.id, path: c.lodPath || c.glbPath, isKit: false })),
      { id: "seoul-bus", path: "models/cars/seoul-bus.glb", isKit: false },
      { id: "cargo-van", path: "models/opengame/cargo_van.glb", isKit: true },
    ];
    for (const item of trafficEntries) {
      this._gltfLoader.load(
        item.path,
        (gltf) => {
          const root = gltf.scene;
          if (item.isKit) {
            const box = new THREE.Box3().setFromObject(root);
            const sz = new THREE.Vector3();
            box.getSize(sz);
            const sc = 4.9 / Math.max(0.5, Math.max(sz.x, sz.z));
            const wrapped = new THREE.Group();
            root.scale.setScalar(sc);
            root.rotation.y = -Math.PI * 0.5;
            const vanMats = {
              paint: new THREE.MeshPhysicalMaterial({ name: "CarPaint_Van", color: 0xf1f5f9, roughness: 0.20, metalness: 0.35, clearcoat: 0.85, envMapIntensity: 1.65 }),
              trim: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 }),
              stripe: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.5 }),
              tire: new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.88, metalness: 0.04 }),
              rim: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 }),
              glass: new THREE.MeshPhysicalMaterial({ name: "CarGlass_Van", color: 0x0b1624, roughness: 0.05, metalness: 0.2, clearcoat: 1.0, envMapIntensity: 2.1 }),
              head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 3.2, roughness: 0.1 }),
              tail: new THREE.MeshStandardMaterial({ name: "LEDTaillight_Van", color: 0xdc2626, emissive: 0xff1f2d, emissiveIntensity: 2.4, roughness: 0.12 }),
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
              if (ch.isMesh) {
                ch.castShadow = false;
                ch.receiveShadow = true;
              }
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
    // Keep spawn & Seoul avenues unobstructed by chunky arcade gates (real Seoul skyline shines!)
  }

  /**
   * Mounts 3 sleek OpenGame Built-In `checkpoint_gantry.glb` overhead Seoul RayCity expressway portals
   * spanning cleanly OVER our widened 20m boulevards (clear height > 7.8m so buses & cars pass effortlessly!).
   */
  _mountOpenGameRoadGantries() {
    const portals = [
      { x: 24, z: 256, rotY: 0, span: 24.2 },       // 여의대로 6차선 스타트 게이트 (양 기둥 인도 배치!)
      { x: -56, z: 108, rotY: 0, span: 23.0 },      // 마포대교 여의도 진입 게이트
      { x: -36, z: -168, rotY: 0, span: 24.8 },     // 세종대로 광화문 게이트
    ];
    this._gltfLoader.load(
      "models/opengame/checkpoint_gantry.glb",
      (gltf) => {
        const src = gltf.scene;
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.30, metalness: 0.86, envMapIntensity: 1.5 });
        const headerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.72, envMapIntensity: 1.2 });
        const neonCyan = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.85, roughness: 0.15 });
        const neonGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.55, roughness: 0.18 });
        src.traverse((ch) => {
          if (!ch.isMesh) return;
          const n = (ch.name || "").toLowerCase();
          if (n.includes("direction")) ch.material = neonCyan;
          else if (n.includes("marker")) ch.material = neonGold;
          else if (n.includes("header")) ch.material = headerMat;
          else ch.material = steelMat;
          ch.castShadow = false;
        });
        const box = new THREE.Box3().setFromObject(src);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        for (const p of portals) {
          const clone = src.clone(true);
          const sx = p.span / Math.max(0.5, sz.x);
          const sy = 9.2 / Math.max(0.5, sz.y);
          clone.scale.set(sx, sy, Math.min(sx, 2.2));
          clone.position.set(p.x, this._groundY(p.x, p.z), p.z);
          clone.rotation.y = p.rotY;
          this.group.add(clone);
        }
        recordLoadedPropAsset("opengame");
      },
      undefined,
      () => {}
    );
  }

  _cloneCarGLB(id, paintHexOverride = null, { useLod = false } = {}) {
    const template = useLod ? (this._lodCache.get(id) || this._glbCache.get(id)) : this._glbCache.get(id);
    if (!template) return null;
    const clone = template.clone(true);
    const wheels = [];
    const frontSteerPivots = [];
    const brakeMats = [];

    // Re-wrap front wheels in steering pivots cleanly without disturbing wheel hub origin!
    const wheelNodes = [];
    clone.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => this._tuneClonedMat(m, paintHexOverride, brakeMats));
        } else if (obj.material) {
          obj.material = this._tuneClonedMat(obj.material, paintHexOverride, brakeMats);
        }
      }
      if (/^(Wheel|BusWheel)_/.test(obj.name)) {
        wheelNodes.push(obj);
      }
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

  _tuneClonedMat(mat, paintHexOverride, brakeMats) {
    const isPaint = mat.name && mat.name.startsWith("CarPaint");
    const isTail = mat.name && mat.name.startsWith("LEDTaillight");
    const isGlass = mat.name && mat.name.includes("Glass");
    if (isPaint) {
      const m = mat.clone();
      if (paintHexOverride !== null) m.color.setHex(paintHexOverride);
      m.envMapIntensity = 1.95;
      return m;
    }
    if (isGlass) {
      const m = mat.clone();
      m.transparent = true;
      m.opacity = 0.50;
      m.roughness = 0.04;
      m.envMapIntensity = 2.25;
      m.depthWrite = false;
      return m;
    }
    if (isTail) {
      const m = mat.clone();
      brakeMats.push(m);
      return m;
    }
    if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
      mat.envMapIntensity = 1.45;
    }
    return mat;
  }

  /**
   * Spawns 28 living Blender PBR Seoul Traffic Cars & Blue Buses cruising along BOTH lanes
   * of all 12 widened Seoul boulevards & Han River bridges!
   */
  _buildLivingAITraffic() {
    while (this.trafficGroup.children.length > 0) {
      this.trafficGroup.remove(this.trafficGroup.children[0]);
    }
    this._trafficAgents = [];

    const validRoads = SEOUL_PATHS.filter((r) => TRAFFIC_ROAD_IDS.includes(r.id) && r.points.length >= 2);
    const carModelPool = ["ray-gt", "seoul-n", "taxi-turbo", "seoul-g", "han-v12", "cargo-van", "seoul-bus"];

    let seedIdx = 0;
    for (const road of validRoads) {
      const pts = road.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.3);
      const totalLen = curve.getLength();
      if (totalLen < 50) continue;

      // 2~3 cars per boulevard driving in opposite Korean right-hand lanes!
      const carsOnRoad = totalLen > 240 ? 3 : 2;
      for (let i = 0; i < carsOnRoad; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const laneHalf = Math.max(3.2, (road.width || 14) * 0.25);
        const modelChoice = carModelPool[seedIdx % carModelPool.length];
        const paintOverride =
          modelChoice === "seoul-bus" || modelChoice === "taxi-turbo"
            ? null
            : TRAFFIC_PAINT_PALETTE[seedIdx % TRAFFIC_PAINT_PALETTE.length];

        const wrap = new THREE.Group();
        const glb = this._cloneCarGLB(modelChoice, paintOverride, { useLod: true }) || this._cloneCarGLB([...this._lodCache.keys()][0], paintOverride, { useLod: true });
        let wheels = [];
        if (glb) {
          wrap.add(glb.model);
          wheels = glb.wheels;
        }
        this.trafficGroup.add(wrap);

        const baseSpeed = modelChoice === "seoul-bus" ? 11.5 : 14.5 + (seedIdx % 5) * 2.2;
        this._trafficAgents.push({
          id: `traffic-${seedIdx}`,
          modelId: modelChoice,
          paintOverride,
          loadedModelId: glb ? modelChoice : null,
          mesh: wrap,
          wheels,
          curve,
          totalLen,
          laneOffset: laneHalf,
          dir,
          s: ((i + 0.35) / carsOnRoad) * totalLen,
          speed: baseSpeed,
          baseSpeed,
          radius: modelChoice === "seoul-bus" ? 2.5 : 1.75,
          x: 0,
          y: 0,
          z: 0,
        });
        seedIdx++;
      }
    }
  }

  _upgradeTrafficMeshesForId(loadedId) {
    for (const ag of this._trafficAgents) {
      if (ag.modelId !== loadedId || ag.loadedModelId === loadedId) continue;
      const glb = this._cloneCarGLB(loadedId, ag.paintOverride, { useLod: true });
      if (!glb) continue;
      while (ag.mesh.children.length > 0) ag.mesh.remove(ag.mesh.children[0]);
      ag.mesh.add(glb.model);
      ag.wheels = glb.wheels;
      ag.loadedModelId = loadedId;
    }
  }

  _updateLivingAITraffic(dt) {
    if (!this._trafficAgents.length) return;
    const pState = this.state;
    const playerActive = this.active;

    for (const ag of this._trafficAgents) {
      // Advance smoothly along road spline and wrap at boulevard ends
      ag.s += ag.dir * ag.speed * dt;
      if (ag.s > ag.totalLen) ag.s -= ag.totalLen;
      if (ag.s < 0) ag.s += ag.totalLen;

      const u = THREE.MathUtils.clamp(ag.s / Math.max(1, ag.totalLen), 0.002, 0.998);
      ag.curve.getPointAt(u, this._tmpVecA);
      ag.curve.getTangentAt(u, this._tmpVecB).normalize();
      if (ag.dir < 0) this._tmpVecB.negate();

      // Korean right-hand traffic offset: right vector = (-tz, 0, tx) in XZ plane!
      const rx = -this._tmpVecB.z;
      const rz = this._tmpVecB.x;
      const wx = this._tmpVecA.x + rx * ag.laneOffset;
      const wz = this._tmpVecA.z + rz * ag.laneOffset;
      const wy = this._groundY(wx, wz);

      ag.x = wx;
      ag.y = wy;
      ag.z = wz;
      ag.mesh.position.set(wx, wy, wz);
      ag.mesh.rotation.y = Math.atan2(this._tmpVecB.x, this._tmpVecB.z);

      for (const w of ag.wheels) {
        w.rotation.x += ag.speed * dt * 2.1;
      }

      // Smooth player-car vs AI traffic arcade bump (jump cleanly OVER traffic with Space!)
      if (playerActive && Math.abs(pState.y - wy) < 2.0) {
        const dx = pState.x - wx;
        const dz = pState.z - wz;
        const dist = Math.hypot(dx, dz);
        const minDist = ag.radius + 1.65;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          const pen = minDist - dist;
          pState.x += nx * pen;
          pState.z += nz * pen;
          pState.speed *= 0.78;
          this._spawnVfx(pState.x - nx * 1.1, pState.y + 0.8, pState.z - nz * 1.1, 0xfbbf24, 0.48);
        }
      }
    }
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
            if (s.y >= b.topY - 1.35) {
              if (b.topY > roofFloorY) roofFloorY = b.topY;
              continue;
            }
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

      const slopeLen = Math.hypot(r.length, r.height);
      const pitch = Math.atan2(r.height, r.length);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.32, slopeLen), deckMat);
      deck.position.set(0, r.height * 0.5 - 0.08, 0);
      deck.rotation.x = -pitch;
      deck.receiveShadow = true;
      g.add(deck);

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(r.width - 0.3, r.height, 0.6), steelMat);
      backWall.position.set(0, r.height * 0.5 - 0.05, r.length * 0.48);
      g.add(backWall);

      for (const sx of [-r.width * 0.5, r.width * 0.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.55, slopeLen), neonMat);
        rail.position.set(sx, r.height * 0.5 + 0.3, 0);
        rail.rotation.x = -pitch;
        g.add(rail);
      }

      for (let k = -1; k <= 1; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(r.width * 0.58, 0.08, 0.55), boostChevronMat);
        const zOff = k * (r.length * 0.26);
        const yOff = ((zOff + r.length * 0.5) / r.length) * r.height + 0.16;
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
      const lx = dx * r.cosR + dz * r.sinR;
      const lz = -dx * r.sinR + dz * r.cosR;
      if (Math.abs(lx) <= r.width * 0.55 && lz >= -r.length * 0.52 && lz <= r.length * 0.52) {
        const frac = THREE.MathUtils.clamp((lz + r.length * 0.5) / r.length, 0, 1);
        return {
          ramp: r,
          y: r.gy + frac * r.height + 0.14,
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
   * Builds player vehicle using real Blender 5.3 sculpted GLB when loaded (seamless fallback during 1st frame).
   */
  _rebuildCarMesh() {
    if (this._carRoot) {
      this.group.remove(this._carRoot);
    }
    this._wheels = [];
    this._frontSteerPivots = [];
    this._flameMeshes = [];
    this._brakeMats = [];

    const spec = this.spec;
    const isSuv = spec.style === "suv";
    const root = new THREE.Group();
    root.name = `RayCityCar_${spec.id}`;
    this._carRoot = root;

    // Grounded soft feathered radial-gradient oval contact shadow (no hard rectangular edges on asphalt!)
    if (!this._softShadowTex) {
      const sc = document.createElement("canvas");
      sc.width = 128;
      sc.height = 128;
      const sctx = sc.getContext("2d");
      const grad = sctx.createRadialGradient(64, 64, 10, 64, 64, 62);
      grad.addColorStop(0.0, "rgba(4, 7, 14, 0.85)");
      grad.addColorStop(0.55, "rgba(4, 7, 14, 0.42)");
      grad.addColorStop(0.85, "rgba(4, 7, 14, 0.08)");
      grad.addColorStop(1.0, "rgba(4, 7, 14, 0.0)");
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
      this._softShadowTex = new THREE.CanvasTexture(sc);
    }
    const shadowGeo = new THREE.PlaneGeometry(3.1, 5.6);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this._softShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this._shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    this._shadowBlob.position.y = 0.05;
    root.add(this._shadowBlob);

    const chassis = new THREE.Group();
    this._chassisPivot = chassis;
    root.add(chassis);

    const glb = this._cloneCarGLB(spec.id, null);
    if (glb) {
      glb.model.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
      chassis.add(glb.model);
      this._wheels = glb.wheels;
      this._frontSteerPivots = glb.frontSteerPivots;
      this._brakeMats = glb.brakeMats;
    } else {
      // Lightweight placeholder only for the first ~30ms while Blender GLB streams in
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, isSuv ? 1.2 : 0.85, 4.7),
        new THREE.MeshPhysicalMaterial({ color: spec.bodyColor, metalness: 0.72, roughness: 0.16, clearcoat: 1.0 })
      );
      body.position.y = 0.75;
      chassis.add(body);
    }

    // Translucent volumetric headlight ground beams (visible at dusk/night!)
    const beamGeo = new THREE.ConeGeometry(2.8, 17, 10, 1, true);
    beamGeo.rotateX(-Math.PI * 0.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this._headlightBeam = new THREE.Mesh(beamGeo, beamMat);
    this._headlightBeam.position.set(0, 0.56, 2.4 + 8.5);
    this._headlightBeam.visible = false;
    chassis.add(this._headlightBeam);

    // Animated Dual RayCity Nitro Afterburner Jet Cones mounted cleanly at rear exhausts!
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
    const exhaustY = isSuv ? 0.42 : 0.28;
    for (const sx of [-0.52, 0.52]) {
      const flameGroup = new THREE.Group();
      flameGroup.position.set(sx, exhaustY, -2.42);
      const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 2.25, 8), outerFlameMat);
      outerCone.rotation.x = -Math.PI * 0.5;
      outerCone.position.z = -1.12;
      const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.38, 8), innerFlameMat);
      innerCone.rotation.x = -Math.PI * 0.5;
      innerCone.position.z = -0.68;
      flameGroup.add(outerCone, innerCone);
      flameGroup.visible = false;
      chassis.add(flameGroup);
      this._flameMeshes.push(flameGroup);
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
    return new THREE.Vector3(this.state.x, this._groundY(this.state.x, this.state.z), this.state.z);
  }

  teleportTo(x, z, heading = Math.PI) {
    const gy = this._groundY(x, z);
    this.state.x = x;
    this.state.y = gy + 0.35;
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

  getPositionVector(target = new THREE.Vector3()) {
    return target.set(this.state.x, this.state.y, this.state.z);
  }

  getTelemetry() {
    return {
      active: this.active,
      carId: this.spec.id,
      carName: this.spec.name,
      blenderModelsLoaded: this._glbLoadedCount,
      aiTrafficCount: this._trafficAgents.length,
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
    this._updateLivingAITraffic(dt);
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

    if (s.boosting) {
      this._spawnVfx(
        s.x - fx * 2.7 + (Math.random() - 0.5) * 0.9,
        s.y + 0.42,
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

    const flipPitch = s.airFlipTimer > 0 ? Math.sin((s.airFlipTimer / 0.55) * Math.PI) * -0.35 : 0;
    this._chassisPivot.position.y = s.bounceOffset;
    this._chassisPivot.rotation.x = s.bodyPitch + flipPitch;
    this._chassisPivot.rotation.z = s.bodyRoll;

    for (const w of this._wheels) w.rotation.x = s.wheelSpin;
    for (const p of this._frontSteerPivots) p.rotation.y = s.steerVisual;

    if (this._shadowBlob) {
      const groundAtCar = this._groundY(s.x, s.z);
      const heightAbove = Math.max(0, s.y - groundAtCar);
      this._shadowBlob.position.y = -heightAbove + 0.08;
      const sc = Math.max(0.45, 1.0 - heightAbove * 0.03);
      this._shadowBlob.scale.set(sc, 1, sc);
      this._shadowBlob.material.opacity = Math.max(0.12, 0.44 - heightAbove * 0.02);
    }

    for (const bm of this._brakeMats) {
      bm.emissiveIntensity = s.braking ? 4.2 : isNight ? 2.4 : 1.4;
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
