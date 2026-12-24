import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { SEOUL_PATHS, sampleSeoulRiverCarve } from "./SeoulMapData.js";
import { buildCollisionIndex, resolveCarCollisions } from "./CarCollision.js";

// 8 dry plaza/sidewalk hero spots showcasing Blender v3 strand-hair characters with Idle/Wave animations
const HERO_PLAZA_SPOTS = [
  { id: "hero-gangnam-1", model: "Kai_Driver", x: 479.0, z: 616.0, heading: 0.45 },
  { id: "hero-gangnam-2", model: "Sera_Street", x: 495.5, z: 629.5, heading: -2.45 },
  { id: "hero-coex", model: "Luna_CyberPop", x: 1030.0, z: 368.0, heading: 0.25 },
  { id: "hero-jamsil", model: "Harin_Pastel", x: 1796.0, z: 306.0, heading: -1.1 },
  { id: "hero-ydp-ts-1", model: "Dohyun_Varsity", x: -1696.0, z: 206.0, heading: 0.3 },
  { id: "hero-ydp-ts-2", model: "Jihun_Creator", x: -1678.0, z: 204.0, heading: -0.6 },
  { id: "hero-ydp-stn", model: "Minjae_Resort", x: -1630.0, z: 215.0, heading: 0.1 },
  { id: "hero-yeouido", model: "Sera_Street", x: -1322.0, z: 104.0, heading: -0.8 },
];

const TORSO_PALETTE = [
  0x2c3e50, // Navy coat
  0x475569, // Slate jacket
  0xb8a38b, // Beige trench
  0xe2ddd4, // Cream knit
  0x4b5c4a, // Olive field jacket
  0x3b4d63, // Denim
  0x6b2f37, // Burgundy
  0x1f2937, // Charcoal
  0x7c6e65, // Taupe
  0x334155, // Steel blue
];

const PANTS_PALETTE = [0x1e293b, 0x262626, 0x334155, 0x3f3f46, 0x1e3a5f, 0x44403c];
const SKIN_PALETTE = [0xf1c9a5, 0xe8be98, 0xf5d4b6, 0xdfb28a];
const HAIR_PALETTE = [0x18181b, 0x27211d, 0x1f1d1b, 0x3b2f26];
const UMBRELLA_PALETTE = [0x38bdf8, 0xe2e8f0, 0x334155, 0xfbbf24, 0x10b981, 0xf43f5e];

function seeded(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function offsetPolyline(pts, offset) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    out.push([pts[i][0] + rx * offset, pts[i][1] + rz * offset]);
  }
  return out;
}

function computePolylineCumDist(pts) {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  return { cum, total };
}

function samplePolyline(pts, cum, s) {
  if (!pts.length) return { x: 0, z: 0, tx: 0, tz: 1 };
  if (pts.length === 1) return { x: pts[0][0], z: pts[0][1], tx: 0, tz: 1 };
  const lastIdx = pts.length - 1;
  const clamped = Math.max(0, Math.min(cum[lastIdx], s));
  for (let i = 0; i < lastIdx; i++) {
    const a = cum[i];
    const b = cum[i + 1];
    if (clamped <= b || i === lastIdx - 1) {
      const seg = Math.max(1e-5, b - a);
      const t = (clamped - a) / seg;
      const dx = pts[i + 1][0] - pts[i][0];
      const dz = pts[i + 1][1] - pts[i][1];
      const dLen = Math.hypot(dx, dz) || 1;
      return {
        x: pts[i][0] + dx * t,
        z: pts[i][1] + dz * t,
        tx: dx / dLen,
        tz: dz / dLen,
      };
    }
  }
  return { x: pts[0][0], z: pts[0][1], tx: 0, tz: 1 };
}

function makeCircleLoop(cx, cz, radius, segs = 12) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
  }
  return pts;
}

function getRoadById(id) {
  return SEOUL_PATHS.find((r) => r.id === id) || null;
}

function isDry(x, z) {
  return Number.isFinite(x) && Number.isFinite(z) && sampleSeoulRiverCarve(x, z) >= -0.05;
}

/**
 * Pure route builder for Seoul & Yeongdeungpo sidewalk, plaza, market, park & crosswalk pedestrians.
 * Filters out water-crossing segments and pushes waypoints clear of building colliders.
 */
export function buildPedestrianRoutes(ydpHD = null, buildingColliders = []) {
  const colIndex = Array.isArray(buildingColliders) && buildingColliders.length > 0
    ? buildCollisionIndex(buildingColliders)
    : null;

  const sanitizePoint = (pt) => {
    const [rawX, rawZ] = pt;
    if (!isDry(rawX, rawZ)) return null;
    let x = rawX;
    let z = rawZ;
    if (colIndex) {
      const probe = { x, y: 0.2, z, heading: 0, speed: 0 };
      for (let pass = 0; pass < 3; pass++) {
        const res = resolveCarCollisions(colIndex, probe, 0.85);
        if (!res.hit) break;
      }
      if (Number.isFinite(probe.x) && Number.isFinite(probe.z)) {
        x = probe.x;
        z = probe.z;
      }
      if (!isDry(x, z)) return null;
    }
    return [x, z];
  };

  const splitDrySegments = (rawPts) => {
    const chunks = [];
    let cur = [];
    for (let i = 0; i < rawPts.length; i++) {
      const sp = sanitizePoint(rawPts[i]);
      if (!sp) {
        if (cur.length >= 2) chunks.push(cur);
        cur = [];
        continue;
      }
      if (cur.length > 0) {
        const prev = cur[cur.length - 1];
        const mx = (prev[0] + sp[0]) * 0.5;
        const mz = (prev[1] + sp[1]) * 0.5;
        if (!isDry(mx, mz)) {
          if (cur.length >= 2) chunks.push(cur);
          cur = [sp];
          continue;
        }
      }
      cur.push(sp);
    }
    if (cur.length >= 2) chunks.push(cur);
    return chunks;
  };

  const agents = [];
  let nextId = 0;

  const spawnOnPts = (rawPts, count, {
    district = "seoul",
    kind = "sidewalk",
    loop = false,
    speedMin = 1.05,
    speedMax = 1.85,
    pauseMin = 1.5,
    pauseMax = 4.5,
  } = {}) => {
    const chunks = splitDrySegments(rawPts);
    if (!chunks.length) return;
    // Choose the longest dry chunk so walkers get continuous natural sidewalks
    let best = chunks[0];
    let bestLen = computePolylineCumDist(best).total;
    for (let c = 1; c < chunks.length; c++) {
      const len = computePolylineCumDist(chunks[c]).total;
      if (len > bestLen) {
        best = chunks[c];
        bestLen = len;
      }
    }
    if (bestLen < 3.0) return;
    const { cum, total } = computePolylineCumDist(best);
    for (let i = 0; i < count; i++) {
      const seed = nextId * 13.37 + 1.1;
      const frac = count === 1 ? 0.5 : (i + 0.2 + seeded(seed) * 0.6) / count;
      const s = Math.max(0, Math.min(total, frac * total));
      const dir = i % 2 === 0 ? 1 : -1;
      const speed = speedMin + seeded(seed + 2.3) * (speedMax - speedMin);
      const pos = samplePolyline(best, cum, s);
      agents.push({
        id: `ped-${nextId}`,
        seed: nextId,
        district,
        kind,
        pts: best,
        cum,
        totalLen: total,
        loop,
        s,
        dir,
        speed,
        pauseMin,
        pauseMax,
        pauseTimer: 0,
        dodge: 0,
        waveTimer: 0,
        walkPhase: seeded(seed + 5.1) * Math.PI * 2,
        x: pos.x,
        z: pos.z,
        tx: pos.tx * dir,
        tz: pos.tz * dir,
        heading: Math.atan2(pos.tx * dir, pos.tz * dir),
        torsoColor: TORSO_PALETTE[nextId % TORSO_PALETTE.length],
        pantsColor: PANTS_PALETTE[(nextId * 3) % PANTS_PALETTE.length],
        skinColor: SKIN_PALETTE[nextId % SKIN_PALETTE.length],
        hairColor: HAIR_PALETTE[(nextId * 5) % HAIR_PALETTE.length],
        umbrellaColor: UMBRELLA_PALETTE[nextId % UMBRELLA_PALETTE.length],
        wasVisible: false,
      });
      nextId++;
    }
  };

  // --- 1. Yeongdeungpo 1:1 HD District (~64 natural spaced walkers) ---
  const gyeonginSeg = [[-1718, 245], [-1649, 213], [-1611, 197], [-1568, 179], [-1546, 169]];
  // North sidewalk (Times Square / Shinsegae frontage)
  spawnOnPts(offsetPolyline(gyeonginSeg, -6.8), 6, { district: "yeongdeungpo", kind: "sidewalk" });
  // South sidewalk (Yeongdeungpo Station north plaza & bus stops)
  spawnOnPts(offsetPolyline(gyeonginSeg, 6.8), 7, { district: "yeongdeungpo", kind: "sidewalk" });

  // Times Square granite plaza promenade loop
  spawnOnPts(
    [[-1716, 211], [-1688, 207], [-1662, 202], [-1674, 194], [-1708, 201], [-1716, 211]],
    6,
    { district: "yeongdeungpo", kind: "plaza", loop: true }
  );

  // Yeongdeungpo Station front plaza promenade (north apron between Gyeongin-ro & station entrance)
  spawnOnPts(
    [[-1646, 220], [-1614, 211], [-1610, 216], [-1644, 222], [-1646, 220]],
    6,
    { district: "yeongdeungpo", kind: "plaza", loop: true }
  );

  // 영중로 both sidewalks
  const yjRoad = getRoadById("road-ydp-yeongjungro");
  if (yjRoad) {
    spawnOnPts(offsetPolyline(yjRoad.points, -6.2), 4, { district: "yeongdeungpo", kind: "sidewalk" });
    spawnOnPts(offsetPolyline(yjRoad.points, 6.2), 4, { district: "yeongdeungpo", kind: "sidewalk" });
  }

  // 영등포전통시장 covered arcade street
  spawnOnPts([[-1658, 136], [-1655, 122], [-1652, 108]], 6, {
    district: "yeongdeungpo",
    kind: "market",
    speedMin: 0.95,
    speedMax: 1.55,
  });

  // 영등포공원 fountain & OB kettle perimeter paths
  spawnOnPts(makeCircleLoop(-1572, 242, 10.5, 12), 4, {
    district: "yeongdeungpo",
    kind: "park",
    loop: true,
    speedMin: 0.85,
    speedMax: 1.35,
  });
  spawnOnPts(makeCircleLoop(-1572, 242, 15.5, 14), 3, {
    district: "yeongdeungpo",
    kind: "park",
    loop: true,
    speedMin: 0.85,
    speedMax: 1.35,
  });

  // 영등포로 both sidewalks (Times Square north -> Rotary, stay west of Saetgang water)
  const ydpRoSeg = [[-1786, 164], [-1744, 121], [-1681, 134], [-1612, 152], [-1545, 156]];
  spawnOnPts(offsetPolyline(ydpRoSeg, -6.6), 3, { district: "yeongdeungpo", kind: "sidewalk" });
  spawnOnPts(offsetPolyline(ydpRoSeg, 6.6), 3, { district: "yeongdeungpo", kind: "sidewalk" });

  // 당산로 sidewalks (Yeongdeungpo-gu Office <-> Mullae)
  const dangsanSeg = [[-1826, 4], [-1835, 63], [-1848, 129], [-1855, 158]];
  spawnOnPts(offsetPolyline(dangsanSeg, -6.6), 3, { district: "yeongdeungpo", kind: "sidewalk" });
  spawnOnPts(offsetPolyline(dangsanSeg, 6.6), 3, { district: "yeongdeungpo", kind: "sidewalk" });

  // Real OSM Crosswalk walkers in core Yeongdeungpo
  const rawCrosswalks = Array.isArray(ydpHD?.crosswalks) ? ydpHD.crosswalks : [];
  const pickedCrosswalks = [];
  for (const cw of rawCrosswalks) {
    if (pickedCrosswalks.length >= 6) break;
    if (cw.x < -1780 || cw.x > -1530 || cw.z < 80 || cw.z > 270) continue;
    if (pickedCrosswalks.some((p) => Math.hypot(p.x - cw.x, p.z - cw.z) < 28)) continue;
    if (!isDry(cw.x, cw.z)) continue;
    pickedCrosswalks.push(cw);
  }
  for (const cw of pickedCrosswalks) {
    const halfSpan = Math.max(2.2, (cw.w || 3.2) * 0.5 + 1.6);
    const ax = Math.cos(cw.ry || 0);
    const az = -Math.sin(cw.ry || 0);
    const p1 = [cw.x - ax * halfSpan, cw.z - az * halfSpan];
    const p2 = [cw.x + ax * halfSpan, cw.z + az * halfSpan];
    spawnOnPts([p1, p2], 1, {
      district: "yeongdeungpo",
      kind: "crosswalk",
      speedMin: 2.0,
      speedMax: 2.2,
      pauseMin: 4.0,
      pauseMax: 6.5,
    });
  }

  // --- 2. Major Seoul District sidewalks (~48 walkers) ---
  const seoulSidewalkSpecs = [
    ["road-teheran", 7, 7],
    ["road-yeouidaero", 5, 5],
    ["road-sejongdaero", 3, 2],
    ["road-jongro", 3, 2],
    ["road-sinchon", 3, 3],
    ["road-seongsu-axis", 2, 2],
    ["road-songpadaero", 2, 2],
  ];
  for (const [roadId, leftCount, rightCount] of seoulSidewalkSpecs) {
    const road = getRoadById(roadId);
    if (!road) continue;
    const off = (road.width || 10.4) * 0.5 + 1.8;
    spawnOnPts(offsetPolyline(road.points, -off), leftCount, { district: "seoul", kind: "sidewalk" });
    spawnOnPts(offsetPolyline(road.points, off), rightCount, { district: "seoul", kind: "sidewalk" });
  }

  return agents;
}

/**
 * Deterministic, zero-allocation pedestrian simulation step (safe for Node unit tests).
 */
export function stepPedestrianAgent(agent, dt, playerPos = null) {
  if (!agent || !Array.isArray(agent.pts) || agent.pts.length < 2) return agent;
  const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));

  if (agent.waveTimer > 0) agent.waveTimer = Math.max(0, agent.waveTimer - safeDt);

  let speedMult = 1.0;
  let targetDodge = 0;

  if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z) && agent.kind !== "park") {
    const dx = agent.x - playerPos.x;
    const dz = agent.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 5.0) {
      const rx = -agent.tz;
      const rz = agent.tx;
      const side = dx * rx + dz * rz;
      const sign = side >= 0 ? 1 : -1;
      const urgency = (5.0 - dist) / 5.0;
      targetDodge = sign * Math.min(1.35, 0.55 + urgency * 0.8);
      speedMult = 1.25;
      if (agent.pauseTimer > 0 && dist < 3.6) agent.pauseTimer = 0;
    }
  }

  agent.dodge += (targetDodge - agent.dodge) * Math.min(1, safeDt * 6.5);

  if (agent.pauseTimer > 0) {
    agent.pauseTimer = Math.max(0, agent.pauseTimer - safeDt);
  } else {
    agent.s += agent.dir * agent.speed * speedMult * safeDt;
    agent.walkPhase += agent.speed * speedMult * safeDt * 5.2;

    if (agent.loop) {
      if (agent.s > agent.totalLen) agent.s -= agent.totalLen;
      if (agent.s < 0) agent.s += agent.totalLen;
    } else if (agent.s >= agent.totalLen) {
      agent.s = agent.totalLen;
      agent.dir = -1;
      const r = seeded(agent.seed + agent.walkPhase * 0.37);
      agent.pauseTimer = agent.pauseMin + r * (agent.pauseMax - agent.pauseMin);
    } else if (agent.s <= 0) {
      agent.s = 0;
      agent.dir = 1;
      const r = seeded(agent.seed + agent.walkPhase * 0.43 + 9.0);
      agent.pauseTimer = agent.pauseMin + r * (agent.pauseMax - agent.pauseMin);
    } else if (agent.kind !== "crosswalk" && safeDt > 0) {
      // Rare natural momentary window-shop/phone pause
      const roll = seeded(agent.seed * 7.1 + agent.s * 3.3 + Math.floor(agent.walkPhase));
      if (roll > 0.9992) {
        agent.pauseTimer = agent.pauseMin + (roll - 0.999) * 1800;
      }
    }
  }

  const sampled = samplePolyline(agent.pts, agent.cum, agent.s);
  const ftx = sampled.tx * agent.dir;
  const ftz = sampled.tz * agent.dir;
  const rx = -ftz;
  const rz = ftx;

  const nx = sampled.x + rx * agent.dodge;
  const nz = sampled.z + rz * agent.dodge;
  if (Number.isFinite(nx) && Number.isFinite(nz)) {
    agent.x = nx;
    agent.z = nz;
    agent.tx = ftx;
    agent.tz = ftz;
    agent.heading = Math.atan2(ftx, ftz);
  }
  return agent;
}

/**
 * Lightweight InstancedMesh Seoul Pedestrian Engine (8 draw calls total for ~112 walkers).
 * Height ~1.22u matches CAR_SCALE = 0.62 sedans and BUS_SCALE = 0.58 Seoul buses.
 */
export class SeoulPedestrianEngine {
  constructor(scene, terrainEngine, { ydpHD = null, buildingColliders = [] } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.group = new THREE.Group();
    this.group.name = "Seoul_Pedestrians";
    this.scene.add(this.group);

    this.agents = buildPedestrianRoutes(ydpHD, buildingColliders);
    this.yeongdeungpoCount = this.agents.filter((a) => a.district === "yeongdeungpo").length;
    this._visibleCount = 0;
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._meshes = null;
    this._sculptedPartsLoaded = false;
    this._hadUmbrellas = false;
    this._heroActors = [];
    this._heroGltfCache = new Map();

    this._buildInstancedMeshes();
    if (typeof window !== "undefined") {
      this._loadSculptedPartsAndHeroes();
    }
  }

  _loadSculptedPartsAndHeroes() {
    const loader = new GLTFLoader();
    // 1. Hot-swap primitive geometries with sculpted Blender 5.3 pedestrian parts (zero extra draw calls!)
    loader.load(
      "models/characters/pedestrian_parts.glb",
      (gltf) => {
        if (!this._meshes) return;
        const map = {
          Ped_Head: "head",
          Ped_Hair_Short: "hair",
          Ped_Torso: "torso",
          Ped_Arm: ["leftArm", "rightArm"],
          Ped_Leg: ["leftLeg", "rightLeg"],
          Ped_Umbrella: "umbrella",
        };
        let swapped = 0;
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry) return;
          const baseName = Object.keys(map).find((k) => obj.name === k || obj.name.startsWith(`${k}_`));
          if (!baseName) return;
          const targets = Array.isArray(map[baseName]) ? map[baseName] : [map[baseName]];
          for (const key of targets) {
            const inst = this._meshes[key];
            if (inst && inst.geometry !== obj.geometry) {
              inst.geometry?.dispose?.();
              inst.geometry = obj.geometry;
              swapped++;
            }
          }
        });
        if (swapped > 0) this._sculptedPartsLoaded = true;
      },
      undefined,
      () => {}
    );

    // 2. Load 7 Blender v3 animated hero characters onto key Seoul plazas (Idle -> Wave on proximity/H!)
    const uniqModels = [...new Set(HERO_PLAZA_SPOTS.map((s) => s.model))];
    for (const modelKey of uniqModels) {
      loader.load(
        `assets/models/characters/${modelKey}.glb`,
        (gltf) => {
          this._heroGltfCache.set(modelKey, gltf);
          this._spawnHeroActorsForModel(modelKey, gltf);
        },
        undefined,
        () => {}
      );
    }
  }

  _spawnHeroActorsForModel(modelKey, gltf) {
    for (const spot of HERO_PLAZA_SPOTS) {
      if (spot.model !== modelKey) continue;
      if (this._heroActors.some((a) => a.id === spot.id)) continue;
      if (!isDry(spot.x, spot.z)) continue;
      const cloned = SkeletonUtils.clone(gltf.scene);
      cloned.scale.setScalar(0.82); // Proportional to CAR_SCALE=0.62 sedans & 1.22u crowd!
      cloned.traverse((ch) => {
        if (ch.isMesh) {
          ch.castShadow = false;
          ch.receiveShadow = true;
          ch.frustumCulled = false;
          if (ch.material && "envMapIntensity" in ch.material) {
            ch.material.envMapIntensity = 1.15;
          }
        }
      });
      const wy = this._groundY(spot.x, spot.z);
      cloned.position.set(spot.x, wy, spot.z);
      cloned.rotation.y = spot.heading;
      this.group.add(cloned);

      const anims = gltf.animations || [];
      const mixer = anims.length ? new THREE.AnimationMixer(cloned) : null;
      const idleClip = anims.find((c) => /^idle/i.test(c.name)) || anims[0];
      const waveClip = anims.find((c) => /^wave/i.test(c.name)) || idleClip;
      const actions = {};
      if (mixer && idleClip) actions.idle = mixer.clipAction(idleClip);
      if (mixer && waveClip) actions.wave = mixer.clipAction(waveClip);
      actions.idle?.play?.();
      this._heroActors.push({
        id: spot.id,
        model: modelKey,
        root: cloned,
        mixer,
        actions,
        activeAction: "idle",
        waveTimer: 0,
        baseHeading: spot.heading,
        x: spot.x,
        z: spot.z,
      });
    }
  }

  _groundY(x, z) {
    if (!this.terrain) return 0.16;
    const h = this.terrain.getWalkableHeightAt ? this.terrain.getWalkableHeightAt(x, z) : this.terrain.getHeightAt(x, z);
    const wl = this.terrain.waterLevel ?? -0.7;
    return Math.max(wl + 0.18, h) + 0.14;
  }

  _buildInstancedMeshes() {
    const count = this.agents.length;
    if (!count) return;

    const stdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.04 });
    const umbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.12 });

    const mk = (geo, mat = stdMat) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    const head = mk(new THREE.SphereGeometry(0.115, 10, 8));
    const hair = mk(new THREE.SphereGeometry(0.122, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62));
    const torso = mk(new THREE.CapsuleGeometry(0.118, 0.21, 6, 10));
    const leftLeg = mk(new THREE.CapsuleGeometry(0.048, 0.34, 5, 8));
    const rightLeg = mk(new THREE.CapsuleGeometry(0.048, 0.34, 5, 8));
    const leftArm = mk(new THREE.CapsuleGeometry(0.040, 0.28, 5, 8));
    const rightArm = mk(new THREE.CapsuleGeometry(0.040, 0.28, 5, 8));
    const umbrella = mk(new THREE.ConeGeometry(0.46, 0.18, 12), umbMat);

    this._dummy.position.set(0, -999, 0);
    this._dummy.scale.setScalar(0.0001);
    this._dummy.rotation.set(0, 0, 0);
    this._dummy.updateMatrix();

    for (let i = 0; i < count; i++) {
      const a = this.agents[i];
      head.setColorAt(i, this._color.setHex(a.skinColor));
      hair.setColorAt(i, this._color.setHex(a.hairColor));
      torso.setColorAt(i, this._color.setHex(a.torsoColor));
      leftLeg.setColorAt(i, this._color.setHex(a.pantsColor));
      rightLeg.setColorAt(i, this._color.setHex(a.pantsColor));
      leftArm.setColorAt(i, this._color.setHex(a.torsoColor));
      rightArm.setColorAt(i, this._color.setHex(a.torsoColor));
      umbrella.setColorAt(i, this._color.setHex(a.umbrellaColor));

      head.setMatrixAt(i, this._dummy.matrix);
      hair.setMatrixAt(i, this._dummy.matrix);
      torso.setMatrixAt(i, this._dummy.matrix);
      leftLeg.setMatrixAt(i, this._dummy.matrix);
      rightLeg.setMatrixAt(i, this._dummy.matrix);
      leftArm.setMatrixAt(i, this._dummy.matrix);
      rightArm.setMatrixAt(i, this._dummy.matrix);
      umbrella.setMatrixAt(i, this._dummy.matrix);
    }

    for (const m of [head, hair, torso, leftLeg, rightLeg, leftArm, rightArm, umbrella]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    this._meshes = { head, hair, torso, leftLeg, rightLeg, leftArm, rightArm, umbrella };
  }

  _hideInstance(i) {
    const d = this._dummy;
    d.position.set(0, -999, 0);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(0.0001);
    d.updateMatrix();
    const { head, hair, torso, leftLeg, rightLeg, leftArm, rightArm, umbrella } = this._meshes;
    head.setMatrixAt(i, d.matrix);
    hair.setMatrixAt(i, d.matrix);
    torso.setMatrixAt(i, d.matrix);
    leftLeg.setMatrixAt(i, d.matrix);
    rightLeg.setMatrixAt(i, d.matrix);
    leftArm.setMatrixAt(i, d.matrix);
    rightArm.setMatrixAt(i, d.matrix);
    umbrella.setMatrixAt(i, d.matrix);
  }

  _writePart(mesh, i, wx, wy, wz, heading, lx, ly, lz, swingX = 0, scale = 1, rollZ = 0) {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const d = this._dummy;
    d.position.set(wx + lx * cosH + lz * sinH, wy + ly, wz - lx * sinH + lz * cosH);
    d.rotation.order = "YXZ";
    d.rotation.set(swingX, heading, rollZ);
    d.scale.setScalar(scale);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  }

  update(dt, cameraPos = null, playerPos = null, { isRaining = false } = {}) {
    if (!this._meshes || !this.agents.length) return;
    const cullX = cameraPos ? cameraPos.x : (playerPos?.x ?? 0);
    const cullZ = cameraPos ? cameraPos.z : (playerPos?.z ?? 0);
    const cullDistSq = 240 * 240;
    const { head, hair, torso, leftLeg, rightLeg, leftArm, rightArm, umbrella } = this._meshes;
    let dirty = false;
    let visible = 0;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      stepPedestrianAgent(a, dt, playerPos);

      const dSq = (a.x - cullX) * (a.x - cullX) + (a.z - cullZ) * (a.z - cullZ);
      const isVis = dSq <= cullDistSq;
      if (!isVis) {
        if (a.wasVisible) {
          this._hideInstance(i);
          a.wasVisible = false;
          dirty = true;
        }
        continue;
      }

      a.wasVisible = true;
      dirty = true;
      visible++;

      const wy = this._groundY(a.x, a.z);
      const moving = a.pauseTimer <= 0;
      const swing = moving ? Math.sin(a.walkPhase) * 0.52 : 0;
      const bob = moving ? Math.abs(Math.sin(a.walkPhase)) * 0.045 : 0;
      const h = a.heading;
      const waving = a.waveTimer > 0;
      const waveAngle = waving ? Math.sin(a.waveTimer * 14.0) * 0.35 : 0;

      // Ground-to-crown ~1.22u (legs 0..0.44, torso 0.44..0.86, head center 1.00, crown 1.12..1.22)
      this._writePart(leftLeg, i, a.x, wy, a.z, h, -0.075, 0.22, Math.sin(swing) * 0.06, swing);
      this._writePart(rightLeg, i, a.x, wy, a.z, h, 0.075, 0.22, Math.sin(-swing) * 0.06, -swing);
      this._writePart(torso, i, a.x, wy, a.z, h, 0, 0.65 + bob, 0);
      this._writePart(leftArm, i, a.x, wy, a.z, h, -0.185, 0.64 + bob, Math.sin(-swing) * 0.04, -swing * 0.8);
      if (waving) {
        this._writePart(rightArm, i, a.x, wy, a.z, h, 0.21, 0.96 + bob, 0.04, -2.55, 1, waveAngle);
      } else {
        this._writePart(rightArm, i, a.x, wy, a.z, h, 0.185, 0.64 + bob, Math.sin(swing) * 0.04, swing * 0.8);
      }
      this._writePart(head, i, a.x, wy, a.z, h, 0, 0.99 + bob, 0);
      this._writePart(hair, i, a.x, wy, a.z, h, 0, 1.02 + bob, 0);
      if (isRaining) {
        this._writePart(umbrella, i, a.x, wy, a.z, h, 0.02, 1.38 + bob, 0, 0, 1);
      } else if (this._hadUmbrellas) {
        this._writePart(umbrella, i, 0, -999, 0, 0, 0, 0, 0, 0, 0.0001);
      }
    }

    if (!isRaining && this._hadUmbrellas) {
      for (let i = 0; i < this.agents.length; i++) {
        this._writePart(umbrella, i, 0, -999, 0, 0, 0, 0, 0, 0, 0.0001);
      }
      umbrella.instanceMatrix.needsUpdate = true;
      this._hadUmbrellas = false;
    } else if (isRaining) {
      this._hadUmbrellas = true;
    }

    this._visibleCount = visible;
    if (dirty) {
      head.instanceMatrix.needsUpdate = true;
      hair.instanceMatrix.needsUpdate = true;
      torso.instanceMatrix.needsUpdate = true;
      leftLeg.instanceMatrix.needsUpdate = true;
      rightLeg.instanceMatrix.needsUpdate = true;
      leftArm.instanceMatrix.needsUpdate = true;
      rightArm.instanceMatrix.needsUpdate = true;
      if (isRaining) umbrella.instanceMatrix.needsUpdate = true;
    }

    // Update nearby animated Blender v3 plaza hero characters (distance-culled for 60 FPS)
    const heroCullSq = 110 * 110;
    for (const h of this._heroActors) {
      const dSq = (h.x - cullX) * (h.x - cullX) + (h.z - cullZ) * (h.z - cullZ);
      h.root.visible = dSq <= heroCullSq;
      if (!h.root.visible) continue;
      if (h.waveTimer > 0) {
        h.waveTimer = Math.max(0, h.waveTimer - dt);
        if (h.waveTimer === 0 && h.activeAction !== "idle" && h.actions.idle) {
          h.actions.wave?.fadeOut?.(0.2);
          h.actions.idle.reset().fadeIn(0.2).play();
          h.activeAction = "idle";
        }
      } else if (playerPos && Math.hypot(h.x - playerPos.x, h.z - playerPos.z) < 11.5) {
        h.waveTimer = 2.4;
        h.root.rotation.y = Math.atan2(playerPos.x - h.x, playerPos.z - h.z);
        if (h.activeAction !== "wave" && h.actions.wave) {
          h.actions.idle?.fadeOut?.(0.18);
          h.actions.wave.reset().fadeIn(0.18).play();
          h.activeAction = "wave";
        }
      }
      h.mixer?.update(Math.min(dt, 0.05));
    }
  }

  greetNearest(px, pz, maxDist = 18) {
    for (const h of this._heroActors) {
      const d = Math.hypot(h.x - px, h.z - pz);
      if (d < maxDist) {
        h.waveTimer = 2.8;
        h.root.rotation.y = Math.atan2(px - h.x, pz - h.z);
        if (h.activeAction !== "wave" && h.actions.wave) {
          h.actions.idle?.fadeOut?.(0.16);
          h.actions.wave.reset().fadeIn(0.16).play();
          h.activeAction = "wave";
        }
        return { id: h.id, district: "hero_plaza", kind: "hero", dist: Number(d.toFixed(1)) };
      }
    }
    let best = null;
    let bestDist = maxDist;
    for (const a of this.agents) {
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    if (!best) return null;
    best.waveTimer = 2.0;
    best.pauseTimer = Math.max(best.pauseTimer, 1.6);
    best.heading = Math.atan2(px - best.x, pz - best.z);
    return { id: best.id, district: best.district, kind: best.kind, dist: Number(bestDist.toFixed(1)) };
  }

  getStats() {
    let finite = true;
    for (const a of this.agents) {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(a.heading)) {
        finite = false;
        break;
      }
    }
    return {
      total: this.agents.length,
      visible: this._visibleCount,
      yeongdeungpoCount: this.yeongdeungpoCount,
      sculptedPartsLoaded: Boolean(this._sculptedPartsLoaded),
      heroCharactersLoaded: this._heroActors.length,
      finiteCoords: finite,
    };
  }
}
