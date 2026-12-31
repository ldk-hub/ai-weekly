import * as THREE from "three";
import * as YUKA from "yuka";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { SEOUL_PATHS, sampleSeoulRiverCarve } from "./SeoulMapData.js";
import { buildCollisionIndex, resolveCarCollisions } from "./CarCollision.js";
import { getStreetFlowTopology } from "./SeoulStreetFlow.js";

// 19 dry plaza/sidewalk hero spots across ALL 10 Seoul HD districts reusing 7 Blender v3 animated GLBs (culled at 110u)
const HERO_PLAZA_SPOTS = [
  // 1. 영등포 · 문래
  { id: "hero-ydp-ts-1", model: "Dohyun_Varsity", x: -1696.0, z: 206.0, heading: 0.3 },
  { id: "hero-ydp-ts-2", model: "Jihun_Creator", x: -1678.0, z: 204.0, heading: -0.6 },
  { id: "hero-ydp-stn", model: "Minjae_Resort", x: -1630.0, z: 215.0, heading: 0.1 },
  // 2. 강남 · 역삼 (보도 안쪽 안전 배치)
  { id: "hero-gangnam-1", model: "Kai_Driver", x: 474.5, z: 610.5, heading: 0.45 },
  { id: "hero-gangnam-2", model: "Sera_Street", x: 497.0, z: 631.5, heading: -2.45 },
  // 3. 삼성 COEX · 잠실
  { id: "hero-coex", model: "Luna_CyberPop", x: 1030.0, z: 368.0, heading: 0.25 },
  { id: "hero-jamsil", model: "Harin_Pastel", x: 1796.0, z: 306.0, heading: -1.1 },
  // 4. 여의도 · 노량진
  { id: "hero-yeouido", model: "Sera_Street", x: -1322.0, z: 112.0, heading: -0.8 },
  { id: "hero-noryangjin", model: "Minjae_Resort", x: -1082.0, z: 249.0, heading: 0.5 },
  // 5. 종로 · 광화문 · DDP
  { id: "hero-gwanghwamun", model: "Dohyun_Varsity", x: -408.0, z: -1042.0, heading: 0.0 },
  { id: "hero-ddp", model: "Luna_CyberPop", x: 166.0, z: -906.0, heading: -1.4 },
  // 6. 성수 · 건대입구
  { id: "hero-seongsu", model: "Jihun_Creator", x: 972.0, z: -412.0, heading: 0.8 },
  { id: "hero-konkuk", model: "Harin_Pastel", x: 1228.0, z: -320.0, heading: -0.4 },
  // 7. 홍대입구 · 신촌
  { id: "hero-hongdae", model: "Luna_CyberPop", x: -1352.0, z: -658.0, heading: 1.1 },
  { id: "hero-sinchon", model: "Sera_Street", x: -1114.0, z: -642.0, heading: -0.7 },
  // 8. 용산 · 이태원
  { id: "hero-yongsan", model: "Kai_Driver", x: -602.0, z: -108.0, heading: 0.25 },
  // 9. 사당 · 서울대입구
  { id: "hero-sadang", model: "Minjae_Resort", x: -344.0, z: 1076.0, heading: -0.5 },
  { id: "hero-snu", model: "Dohyun_Varsity", x: -828.0, z: 988.0, heading: 0.65 },
  // 10. 신도림 · 구로
  { id: "hero-sindorim", model: "Jihun_Creator", x: -1918.0, z: 378.0, heading: -0.3 },
];

// 세련된 서울 도심 커뮤터 아우터 컬러 팔레트 (원색 파랑·주황 튀는 느낌 제거)
const TORSO_PALETTE = [
  0x1e293b, // Charcoal slate coat
  0x2c3e55, // Muted navy trench
  0x3b443c, // Olive field jacket
  0x6b5847, // Warm camel coat
  0x475569, // Heather steel knit
  0x18181b, // Matte black puffer
  0x5c2d38, // Deep muted burgundy
  0x9a958b, // Soft taupe trench
  0x374151, // Graphite blazer
  0x2f4f4f, // Deep slate teal
  0xc8c0b4, // Oatmeal wool coat
  0x4e5b6e, // Dusty slate jacket
  0x3e322b, // Espresso leather blouson
  0x6d756b, // Muted sage parka
];

const PANTS_PALETTE = [0x1f242c, 0x262930, 0x323842, 0x3c3a36, 0x253042, 0x45413b, 0x524c44, 0x2d3540];
const SKIN_PALETTE = [0xf1c9a5, 0xe8be98, 0xf5d4b6, 0xdfb28a, 0xd4a47e];
const HAIR_PALETTE = [0x18181b, 0x27211d, 0x1f1d1b, 0x3b2f26, 0x4a3a2d, 0x2b2623];
const BAG_PALETTE = [0x242933, 0x4b3b31, 0x3d443c, 0x7c7468];
const UMBRELLA_PALETTE = [0x334155, 0xd8dee6, 0x1e293b, 0x475569, 0x64748b, 0x1f2937];

let _pedShadowTexCache = null;
function getSoftPedestrianShadowTex() {
  if (_pedShadowTexCache) return _pedShadowTexCache;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0.0, "rgba(5, 8, 15, 0.56)");
  g.addColorStop(0.45, "rgba(5, 8, 15, 0.28)");
  g.addColorStop(1.0, "rgba(5, 8, 15, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _pedShadowTexCache = tex;
  return tex;
}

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
      const rH = seeded(seed + 11.7);
      const rW = seeded(seed + 17.3);
      const rStyle = seeded(seed + 23.1);
      const rBag = seeded(seed + 29.4);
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
        targetDodge: 0,
        speedMult: 1.0,
        waveTimer: 0,
        walkPhase: seeded(seed + 5.1) * Math.PI * 2,
        decisionTimer: (nextId % 6) * (0.10 / 6),
        crosswalkId: null,
        intersectionId: null,
        isHubCrosswalk: false,
        crossState: "walk",
        inRoadway: false,
        waitingAtSignal: false,
        hurrying: false,
        x: pos.x,
        z: pos.z,
        tx: pos.tx * dir,
        tz: pos.tz * dir,
        heading: Math.atan2(pos.tx * dir, pos.tz * dir),
        groundY: 0,
        lastGroundX: NaN,
        lastGroundZ: NaN,
        heightScale: 0.91 + rH * 0.20,
        widthScale: 0.92 + rW * 0.17,
        strideBias: 0.90 + seeded(seed + 31.9) * 0.22,
        hairStyle: rStyle < 0.44 ? "long" : "short",
        torsoStyle: seeded(seed + 37.2) < 0.42 ? "coat" : "jacket",
        bagStyle: rBag < 0.30 ? "backpack" : (rBag < 0.50 ? "tote" : "none"),
        torsoColor: TORSO_PALETTE[nextId % TORSO_PALETTE.length],
        pantsColor: PANTS_PALETTE[(nextId * 3) % PANTS_PALETTE.length],
        skinColor: SKIN_PALETTE[nextId % SKIN_PALETTE.length],
        hairColor: HAIR_PALETTE[(nextId * 5) % HAIR_PALETTE.length],
        bagColor: BAG_PALETTE[(nextId * 7) % BAG_PALETTE.length],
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

  // --- 3. Major Seoul District Plaza & Park Walkers + 12 Signalized Hub Crosswalks (Gangnam, COEX, Yeouido) ---
  // Re-anchors the 12 walkers from Gangnam/COEX/Yeouido intersections onto real crosswalks (exact 160 total, zero mid-intersection circles!)
  const flowTopo = getStreetFlowTopology();
  const hubCrosswalks = flowTopo?.crosswalks || [];
  for (let i = 0; i < hubCrosswalks.length; i++) {
    const cw = hubCrosswalks[i];
    const beforeLen = agents.length;
    spawnOnPts(cw.points, 1, {
      district: "seoul",
      kind: "crosswalk",
      speedMin: 2.05,
      speedMax: 2.45,
      pauseMin: 0.4,
      pauseMax: 1.0,
    });
    if (agents.length > beforeLen) {
      const ped = agents[agents.length - 1];
      ped.crosswalkId = cw.id;
      ped.intersectionId = cw.intersectionId;
      ped.isHubCrosswalk = true;
      // Start all hub walkers safely at one curb waiting/starting cleanly
      ped.s = i % 2 === 0 ? 0 : ped.totalLen;
      ped.dir = i % 2 === 0 ? 1 : -1;
      const startPos = samplePolyline(ped.pts, ped.cum, ped.s);
      ped.x = startPos.x;
      ped.z = startPos.z;
      ped.tx = startPos.tx * ped.dir;
      ped.tz = startPos.tz * ped.dir;
      ped.heading = Math.atan2(ped.tx, ped.tz);
      ped.waitingAtSignal = true;
      ped.inRoadway = false;
    }
  }

  const districtPlazas = [
    { pts: makeCircleLoop(1813, 395, 48, 16), count: 6, kind: "park" },     // 잠실 석촌호수 둘레길
    { pts: makeCircleLoop(-1100, 249, 14, 10), count: 4, kind: "market" },  // 노량진 수산시장
    { pts: [[-416, -1085], [-416, -1020], [-400, -1020], [-400, -1085], [-416, -1085]], count: 6, kind: "plaza" }, // 광화문광장
    { pts: makeCircleLoop(168, -899, 18, 12), count: 4, kind: "plaza" },    // DDP 광장
    { pts: makeCircleLoop(700, -404, 20, 12), count: 5, kind: "park" },     // 서울숲 산책로
    { pts: [[-1375, -670], [-1340, -645], [-1320, -660]], count: 5, kind: "sidewalk" }, // 홍대 어울마당로
    { pts: makeCircleLoop(-208, -559, 14, 10), count: 3, kind: "park" },    // 남산 정상 전망대
    { pts: makeCircleLoop(-1920, 378, 12, 10), count: 3, kind: "plaza" },   // 신도림 디큐브
  ];
  for (const dp of districtPlazas) {
    spawnOnPts(dp.pts, dp.count, {
      district: "seoul",
      kind: dp.kind,
      loop: dp.kind === "plaza" || dp.kind === "park",
      speedMin: 0.9,
      speedMax: 1.5,
    });
  }

  return agents;
}

/**
 * Deterministic, zero-allocation pedestrian simulation step (safe for Node unit tests).
 * Supports synchronized crosswalk wait/walk/blink/clear phases when `streetFlow` is passed.
 */
export function stepPedestrianAgent(agent, dt, playerPos = null, streetFlow = null) {
  if (!agent || !Array.isArray(agent.pts) || agent.pts.length < 2) return agent;
  const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));

  if (agent.waveTimer > 0) agent.waveTimer = Math.max(0, agent.waveTimer - safeDt);

  const isHubCw = Boolean(agent.isHubCrosswalk && agent.crosswalkId && streetFlow);
  let speedMult = 1.0;
  let targetDodge = 0;

  if (isHubCw) {
    const sig = streetFlow.getCrosswalkState(agent.crosswalkId);
    agent.crossState = sig;
    const atStartCurb = agent.dir > 0 && agent.s <= 0.15;
    const atEndCurb = agent.dir < 0 && agent.s >= agent.totalLen - 0.15;
    const onCurb = atStartCurb || atEndCurb;

    if (agent.pauseTimer > 0) {
      agent.pauseTimer = Math.max(0, agent.pauseTimer - safeDt);
    }

    if (onCurb) {
      agent.inRoadway = false;
      agent.hurrying = false;
      const canEnter = sig === "walk" && agent.pauseTimer <= 0;
      if (!canEnter) {
        agent.waitingAtSignal = true;
        agent.targetDodge = 0;
        agent.dodge += (0 - agent.dodge) * Math.min(1, safeDt * 6.5);
        streetFlow.updatePedestrianOccupancy(agent.id, agent.crosswalkId, false);
        const curbSample = samplePolyline(agent.pts, agent.cum, agent.s);
        agent.x = curbSample.x;
        agent.z = curbSample.z;
        agent.tx = curbSample.tx * agent.dir;
        agent.tz = curbSample.tz * agent.dir;
        agent.heading = Math.atan2(agent.tx, agent.tz);
        return agent;
      }
      agent.waitingAtSignal = false;
    } else {
      agent.waitingAtSignal = false;
      agent.inRoadway = true;
      agent.hurrying = sig === "blink" || sig === "clear" || sig === "wait";
      speedMult = agent.hurrying ? 1.48 : 1.05;
    }

    agent.s += agent.dir * agent.speed * speedMult * safeDt;
    agent.walkPhase += agent.speed * speedMult * safeDt * 5.2;

    if (agent.s >= agent.totalLen) {
      agent.s = agent.totalLen;
      agent.dir = -1;
      agent.inRoadway = false;
      agent.hurrying = false;
      agent.waitingAtSignal = true;
      agent.pauseTimer = agent.pauseMin + seeded(agent.seed + agent.walkPhase * 0.37) * (agent.pauseMax - agent.pauseMin);
      streetFlow.updatePedestrianOccupancy(agent.id, agent.crosswalkId, false);
    } else if (agent.s <= 0) {
      agent.s = 0;
      agent.dir = 1;
      agent.inRoadway = false;
      agent.hurrying = false;
      agent.waitingAtSignal = true;
      agent.pauseTimer = agent.pauseMin + seeded(agent.seed + agent.walkPhase * 0.43 + 9.0) * (agent.pauseMax - agent.pauseMin);
      streetFlow.updatePedestrianOccupancy(agent.id, agent.crosswalkId, false);
    } else {
      agent.inRoadway = true;
      streetFlow.updatePedestrianOccupancy(agent.id, agent.crosswalkId, true);
    }

    agent.dodge += (0 - agent.dodge) * Math.min(1, safeDt * 6.5);
    const sampled = samplePolyline(agent.pts, agent.cum, agent.s);
    const ftx = sampled.tx * agent.dir;
    const ftz = sampled.tz * agent.dir;
    if (Number.isFinite(sampled.x) && Number.isFinite(sampled.z)) {
      agent.x = sampled.x;
      agent.z = sampled.z;
      agent.tx = ftx;
      agent.tz = ftz;
      agent.heading = Math.atan2(ftx, ftz);
    }
    return agent;
  }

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
 * Creates a lightweight Yuka EntityManager + Steering Vehicle crowd controller
 * with FollowPathBehavior, SeparationBehavior, furniture obstacle avoidance & player-car evade.
 * Signalized hub crosswalk walkers are excluded so they stay anchored to zebra lines and signals.
 */
export function createYukaCrowdController(agents = [], initialObstacles = []) {
  const manager = new YUKA.EntityManager();
  const pairs = [];
  const obstacles = Array.isArray(initialObstacles) ? [...initialObstacles] : [];
  const obsCell = 20;
  const obsGrid = new Map();

  const indexObstacle = (obs) => {
    if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) return;
    const k = `${Math.floor(obs.x / obsCell)},${Math.floor(obs.z / obsCell)}`;
    let arr = obsGrid.get(k);
    if (!arr) { arr = []; obsGrid.set(k, arr); }
    arr.push(obs);
  };
  obstacles.forEach(indexObstacle);

  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Array.isArray(a.pts) || a.pts.length < 2) continue;
    if (a.isHubCrosswalk) continue;

    const veh = new YUKA.Vehicle();
    veh.position.set(a.x, 0, a.z);
    veh.maxSpeed = Math.max(0.6, a.speed);
    veh.maxForce = 4.2;
    veh.boundingRadius = 0.6;
    veh.updateNeighborhood = true;
    veh.neighborhoodRadius = 4.0;

    const path = new YUKA.Path();
    path.loop = Boolean(a.loop);
    for (let k = 0; k < a.pts.length; k++) {
      path.add(new YUKA.Vector3(a.pts[k][0], 0, a.pts[k][1]));
    }
    const follow = new YUKA.FollowPathBehavior(path, 2.2);
    follow.weight = 1.0;
    const sep = new YUKA.SeparationBehavior();
    sep.weight = 1.45;
    veh.steering.add(follow);
    veh.steering.add(sep);

    // Seed initial velocity along heading
    veh.velocity.set(Math.sin(a.heading) * a.speed * 0.5, 0, Math.cos(a.heading) * a.speed * 0.5);
    manager.add(veh);
    pairs.push({ agent: a, vehicle: veh, path, follow, forward: true, evadeX: 0, evadeZ: 0 });
  }

  return {
    manager,
    pairs,
    addObstacles(list = []) {
      for (const o of list) {
        if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
        obstacles.push(o);
        indexObstacle(o);
      }
    },
    step(dt, playerPos = null, { activeCenterX = null, activeCenterZ = null, activeRadius = 260, nearRadius = 90 } = {}) {
      const safeDt = Math.max(0, Math.min(0.08, Number.isFinite(dt) ? dt : 0));
      if (safeDt <= 0 || !pairs.length) return;
      const rSq = activeRadius * activeRadius;
      const nearSq = nearRadius * nearRadius;
      const hasCull = Number.isFinite(activeCenterX) && Number.isFinite(activeCenterZ);

      manager.update(safeDt);

      for (let i = 0; i < pairs.length; i++) {
        const p = pairs[i];
        const a = p.agent;
        const v = p.vehicle;

        if (a.waveTimer > 0) a.waveTimer = Math.max(0, a.waveTimer - safeDt);

        let dSq = 0;
        if (hasCull) {
          const dx = a.x - activeCenterX;
          const dz = a.z - activeCenterZ;
          dSq = dx * dx + dz * dz;
          if (dSq > rSq) continue;
        }

        // Near decisions at 10Hz (0.10s), far decisions at 2Hz (0.50s); motion continues every frame
        const decisionInterval = (!hasCull || dSq <= nearSq) ? 0.10 : 0.50;
        a.decisionTimer = (a.decisionTimer ?? 0) - safeDt;
        const doDecision = a.decisionTimer <= 0;
        if (doDecision) {
          a.decisionTimer = decisionInterval;

          // Handle open-route ping-pong reversal at ends
          if (!a.loop) {
            const lastIdx = p.path._waypoints.length - 1;
            const endPt = p.path._waypoints[lastIdx];
            if (p.path._index >= lastIdx && Math.hypot(v.position.x - endPt.x, v.position.z - endPt.z) < 2.6) {
              p.path._waypoints.reverse();
              p.path._index = 0;
              p.forward = !p.forward;
            }
          }

          // Recompute cached player-car evade direction on decision tick
          p.evadeX = 0;
          p.evadeZ = 0;
          if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z) && a.kind !== "park") {
            const dx = v.position.x - playerPos.x;
            const dz = v.position.z - playerPos.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 5.5 && dist > 0.05) {
              const strength = ((5.5 - dist) / 5.5) * 6.0;
              p.evadeX = (dx / dist) * strength;
              p.evadeZ = (dz / dist) * strength;
              a.pauseTimer = 0;
            }
          }

          // Soft push clear of snapped bus shelters & subway exits on decision tick
          const gx0 = Math.floor(v.position.x / obsCell);
          const gz0 = Math.floor(v.position.z / obsCell);
          for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
            for (let gz = gz0 - 1; gz <= gz0 + 1; gz++) {
              const list = obsGrid.get(`${gx},${gz}`);
              if (!list) continue;
              for (let oi = 0; oi < list.length; oi++) {
                const o = list[oi];
                const ox = v.position.x - o.x;
                const oz = v.position.z - o.z;
                const minR = (o.r || 1.4) + 0.55;
                const d = Math.hypot(ox, oz);
                if (d < minR && d > 0.01) {
                  const push = minR - d;
                  v.position.x += (ox / d) * push;
                  v.position.z += (oz / d) * push;
                }
              }
            }
          }
        }

        // Apply cached smooth evade velocity every frame
        if (p.evadeX !== 0 || p.evadeZ !== 0) {
          v.position.x += p.evadeX * safeDt;
          v.position.z += p.evadeZ * safeDt;
        }

        // Clamp off deep water
        if (sampleSeoulRiverCarve(v.position.x, v.position.z) < -0.08) {
          v.position.x = a.x;
          v.position.z = a.z;
          v.velocity.multiplyScalar(-0.4);
          continue;
        }

        if (Number.isFinite(v.position.x) && Number.isFinite(v.position.z)) {
          a.x = v.position.x;
          a.z = v.position.z;
          const spd = v.velocity.length();
          if (spd > 0.08) {
            a.tx = v.velocity.x / spd;
            a.tz = v.velocity.z / spd;
            a.heading = Math.atan2(a.tx, a.tz);
            a.walkPhase += spd * safeDt * 5.2;
          }
        }
      }
    },
  };
}

/**
 * Lightweight InstancedMesh Seoul Pedestrian Engine (9 draw calls total for ~112+ walkers).
 * Powered by Yuka steering AI (FollowPath + Separation + car evade + shelter avoidance)
 * with soft AO ground contact shadow discs. Height ~1.22u matches CAR_SCALE = 0.62 sedans.
 */
export class SeoulPedestrianEngine {
  constructor(scene, terrainEngine, { ydpHD = null, buildingColliders = [], furnitureObstacles = [], streetFlow = null } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.streetFlow = streetFlow;
    this.group = new THREE.Group();
    this.group.name = "Seoul_Pedestrians";
    this.scene.add(this.group);

    this.agents = buildPedestrianRoutes(ydpHD, buildingColliders);
    this.yeongdeungpoCount = this.agents.filter((a) => a.district === "yeongdeungpo").length;
    this.hubCrosswalkAgents = this.agents.filter((a) => a.isHubCrosswalk);
    this._yuka = createYukaCrowdController(this.agents, furnitureObstacles);
    this._visibleCount = 0;
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._meshes = null;
    this._sculptedPartsLoaded = false;
    this._variantsLoaded = false;
    this._hadUmbrellas = false;
    this._heroActors = [];
    this._heroGltfCache = new Map();

    this._buildInstancedMeshes();
    if (typeof window !== "undefined") {
      this._loadSculptedPartsAndHeroes();
    }
  }

  setStreetFlow(flow) {
    this.streetFlow = flow || null;
  }

  addFurnitureObstacles(list = []) {
    this._yuka?.addObstacles?.(list);
  }

  _loadSculptedPartsAndHeroes() {
    const loader = new GLTFLoader();
    // 1. Hot-swap primitive geometries with sculpted Blender 5.3 pedestrian parts (shared instanced material!)
    loader.load(
      "models/characters/pedestrian_parts.glb",
      (gltf) => {
        if (!this._meshes) return;
        const map = {
          Ped_Head: "head",
          Ped_Hair_Short: "hair",
          Ped_Hair_Long: "hairLong",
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

    // 1b. Load additive Blender 5.3 street outfit & bag variants (trench coat, backpack, tote)
    loader.load(
      "models/characters/pedestrian_variants.glb",
      (gltf) => {
        if (!this._meshes) return;
        const map = {
          Ped_Torso_Coat: "torsoCoat",
          Ped_Backpack: "backpack",
          Ped_Tote: "tote",
        };
        let swapped = 0;
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry) return;
          const baseName = Object.keys(map).find((k) => obj.name === k || obj.name.startsWith(`${k}_`));
          if (!baseName) return;
          const inst = this._meshes[map[baseName]];
          if (inst && inst.geometry !== obj.geometry) {
            inst.geometry?.dispose?.();
            inst.geometry = obj.geometry;
            swapped++;
          }
        });
        if (swapped > 0) this._variantsLoaded = true;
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
    const hairLong = mk(new THREE.SphereGeometry(0.126, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.78));
    const torso = mk(new THREE.CapsuleGeometry(0.118, 0.21, 6, 10));
    const torsoCoat = mk(new THREE.CapsuleGeometry(0.128, 0.30, 6, 10));
    const backpack = mk(new THREE.BoxGeometry(0.19, 0.28, 0.12));
    const tote = mk(new THREE.BoxGeometry(0.06, 0.22, 0.20));
    const leftLeg = mk(new THREE.CapsuleGeometry(0.048, 0.34, 5, 8));
    const rightLeg = mk(new THREE.CapsuleGeometry(0.048, 0.34, 5, 8));
    const leftArm = mk(new THREE.CapsuleGeometry(0.040, 0.28, 5, 8));
    const rightArm = mk(new THREE.CapsuleGeometry(0.040, 0.28, 5, 8));
    const umbrella = mk(new THREE.ConeGeometry(0.46, 0.18, 12), umbMat);

    const shadowGeo = new THREE.PlaneGeometry(0.84, 0.84);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowTex = getSoftPedestrianShadowTex();
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(shadowTex ? { map: shadowTex } : { color: 0x05080f }),
      transparent: true,
      opacity: shadowTex ? 0.88 : 0.30,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    const shadow = new THREE.InstancedMesh(shadowGeo, shadowMat, count);
    shadow.frustumCulled = false;
    shadow.renderOrder = 2;
    this.group.add(shadow);

    this._dummy.position.set(0, -999, 0);
    this._dummy.scale.setScalar(0.0001);
    this._dummy.rotation.set(0, 0, 0);
    this._dummy.updateMatrix();

    const allMeshes = [head, hair, hairLong, torso, torsoCoat, backpack, tote, leftLeg, rightLeg, leftArm, rightArm, umbrella, shadow];

    for (let i = 0; i < count; i++) {
      const a = this.agents[i];
      head.setColorAt(i, this._color.setHex(a.skinColor));
      hair.setColorAt(i, this._color.setHex(a.hairColor));
      hairLong.setColorAt(i, this._color.setHex(a.hairColor));
      torso.setColorAt(i, this._color.setHex(a.torsoColor));
      torsoCoat.setColorAt(i, this._color.setHex(a.torsoColor));
      backpack.setColorAt(i, this._color.setHex(a.bagColor));
      tote.setColorAt(i, this._color.setHex(a.bagColor));
      leftLeg.setColorAt(i, this._color.setHex(a.pantsColor));
      rightLeg.setColorAt(i, this._color.setHex(a.pantsColor));
      leftArm.setColorAt(i, this._color.setHex(a.torsoColor));
      rightArm.setColorAt(i, this._color.setHex(a.torsoColor));
      umbrella.setColorAt(i, this._color.setHex(a.umbrellaColor));

      for (const m of allMeshes) m.setMatrixAt(i, this._dummy.matrix);
    }

    for (const m of allMeshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    this._meshes = { head, hair, hairLong, torso, torsoCoat, backpack, tote, leftLeg, rightLeg, leftArm, rightArm, umbrella, shadow };
  }

  _hidePart(mesh, i) {
    const d = this._dummy;
    d.position.set(0, -999, 0);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(0.0001);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  }

  _hideInstance(i) {
    const d = this._dummy;
    d.position.set(0, -999, 0);
    d.rotation.set(0, 0, 0);
    d.scale.setScalar(0.0001);
    d.updateMatrix();
    const m = this._meshes;
    m.head.setMatrixAt(i, d.matrix);
    m.hair.setMatrixAt(i, d.matrix);
    m.hairLong.setMatrixAt(i, d.matrix);
    m.torso.setMatrixAt(i, d.matrix);
    m.torsoCoat.setMatrixAt(i, d.matrix);
    m.backpack.setMatrixAt(i, d.matrix);
    m.tote.setMatrixAt(i, d.matrix);
    m.leftLeg.setMatrixAt(i, d.matrix);
    m.rightLeg.setMatrixAt(i, d.matrix);
    m.leftArm.setMatrixAt(i, d.matrix);
    m.rightArm.setMatrixAt(i, d.matrix);
    m.umbrella.setMatrixAt(i, d.matrix);
    m.shadow.setMatrixAt(i, d.matrix);
  }

  _writePart(mesh, i, wx, wy, wz, heading, lx, ly, lz, swingX = 0, scaleY = 1, rollZ = 0, scaleXZ = null) {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const sxz = scaleXZ ?? scaleY;
    const d = this._dummy;
    d.position.set(wx + lx * cosH + lz * sinH, wy + ly, wz - lx * sinH + lz * cosH);
    d.rotation.order = "YXZ";
    d.rotation.set(swingX, heading, rollZ);
    d.scale.set(sxz, scaleY, sxz);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  }

  update(dt, cameraPos = null, playerPos = null, { isRaining = false } = {}) {
    if (!this._meshes || !this.agents.length) return;
    const cullX = cameraPos ? cameraPos.x : (playerPos?.x ?? 0);
    const cullZ = cameraPos ? cameraPos.z : (playerPos?.z ?? 0);
    const cullDistSq = 185 * 185;
    const {
      head, hair, hairLong, torso, torsoCoat, backpack, tote,
      leftLeg, rightLeg, leftArm, rightArm, umbrella, shadow,
    } = this._meshes;

    // Step Yuka steering AI (non-hub walkers; near 10Hz / far 2Hz decision throttling)
    if (this._yuka) {
      this._yuka.step(dt, playerPos, { activeCenterX: cullX, activeCenterZ: cullZ, activeRadius: 210, nearRadius: 90 });
    }

    // Step signalized hub crosswalk walkers against shared SeoulStreetFlow SSOT
    for (let k = 0; k < this.hubCrosswalkAgents.length; k++) {
      stepPedestrianAgent(this.hubCrosswalkAgents[k], dt, playerPos, this.streetFlow);
    }

    // Compact ONLY visible walkers into contiguous [0..count-1] slots so GPU renders ~20K tris instead of 430K tris!
    let cBase = 0;
    let cHair = 0;
    let cHairLong = 0;
    let cTorso = 0;
    let cCoat = 0;
    let cPack = 0;
    let cTote = 0;
    let cUmb = 0;
    const col = this._color;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (!this._yuka && !a.isHubCrosswalk) stepPedestrianAgent(a, dt, playerPos, this.streetFlow);

      const dSq = (a.x - cullX) * (a.x - cullX) + (a.z - cullZ) * (a.z - cullZ);
      if (dSq > cullDistSq) {
        a.wasVisible = false;
        continue;
      }

      a.wasVisible = true;
      const bi = cBase++;

      // Cache ground height while waiting or moving < 0.35m
      if (!Number.isFinite(a.lastGroundX) || Math.hypot(a.x - a.lastGroundX, a.z - a.lastGroundZ) > 0.35) {
        a.groundY = this._groundY(a.x, a.z);
        a.lastGroundX = a.x;
        a.lastGroundZ = a.z;
      }
      const wy = a.groundY;
      const hs = a.heightScale || 1.0;
      const ws = a.widthScale || 1.0;
      const moving = a.isHubCrosswalk ? (!a.waitingAtSignal) : (a.pauseTimer <= 0);
      const swingAmp = a.hurrying ? 0.68 : 0.52;
      const phase = a.walkPhase * (a.strideBias || 1.0);
      const swing = moving ? Math.sin(phase) * swingAmp : 0;
      const bob = moving ? Math.abs(Math.sin(phase)) * (a.hurrying ? 0.06 : 0.045) * hs : 0;
      const h = a.heading;
      const waving = a.waveTimer > 0;
      const waveAngle = waving ? Math.sin(a.waveTimer * 14.0) * 0.35 : 0;

      // Ground-to-crown scaled around ~1.22u with compacted instance matrices & colors
      this._writePart(leftLeg, bi, a.x, wy, a.z, h, -0.075 * ws, 0.22 * hs, Math.sin(swing) * 0.06 * hs, swing, hs, 0, ws);
      this._writePart(rightLeg, bi, a.x, wy, a.z, h, 0.075 * ws, 0.22 * hs, Math.sin(-swing) * 0.06 * hs, -swing, hs, 0, ws);
      col.setHex(a.pantsColor);
      leftLeg.setColorAt(bi, col);
      rightLeg.setColorAt(bi, col);

      if (a.torsoStyle === "coat") {
        const ci = cCoat++;
        this._writePart(torsoCoat, ci, a.x, wy, a.z, h, 0, 0.65 * hs + bob, 0, 0, hs, 0, ws);
        torsoCoat.setColorAt(ci, col.setHex(a.torsoColor));
      } else {
        const ti = cTorso++;
        this._writePart(torso, ti, a.x, wy, a.z, h, 0, 0.65 * hs + bob, 0, 0, hs, 0, ws);
        torso.setColorAt(ti, col.setHex(a.torsoColor));
      }

      if (a.bagStyle === "backpack") {
        const pi = cPack++;
        this._writePart(backpack, pi, a.x, wy, a.z, h, 0, 0.67 * hs + bob, -0.115 * ws, 0, hs, 0, ws);
        backpack.setColorAt(pi, col.setHex(a.bagColor));
      } else if (a.bagStyle === "tote") {
        const ti = cTote++;
        this._writePart(tote, ti, a.x, wy, a.z, h, -0.165 * ws, 0.50 * hs + bob, -0.02 * ws, swing * 0.18, hs, 0, ws);
        tote.setColorAt(ti, col.setHex(a.bagColor));
      }

      this._writePart(leftArm, bi, a.x, wy, a.z, h, -0.185 * ws, 0.64 * hs + bob, Math.sin(-swing) * 0.04, -swing * 0.8, hs, 0, ws);
      if (waving) {
        this._writePart(rightArm, bi, a.x, wy, a.z, h, 0.21 * ws, 0.96 * hs + bob, 0.04, -2.55, hs, waveAngle, ws);
      } else {
        this._writePart(rightArm, bi, a.x, wy, a.z, h, 0.185 * ws, 0.64 * hs + bob, Math.sin(swing) * 0.04, swing * 0.8, hs, 0, ws);
      }
      col.setHex(a.torsoColor);
      leftArm.setColorAt(bi, col);
      rightArm.setColorAt(bi, col);

      this._writePart(head, bi, a.x, wy, a.z, h, 0, 0.99 * hs + bob, 0, 0, 1.0, 0, 1.0);
      head.setColorAt(bi, col.setHex(a.skinColor));

      if (a.hairStyle === "long") {
        const hi = cHairLong++;
        this._writePart(hairLong, hi, a.x, wy, a.z, h, 0, 1.02 * hs + bob, 0, 0, 1.0, 0, 1.0);
        hairLong.setColorAt(hi, col.setHex(a.hairColor));
      } else {
        const hi = cHair++;
        this._writePart(hair, hi, a.x, wy, a.z, h, 0, 1.02 * hs + bob, 0, 0, 1.0, 0, 1.0);
        hair.setColorAt(hi, col.setHex(a.hairColor));
      }

      this._writePart(shadow, bi, a.x, wy, a.z, 0, 0, 0.025, 0, 0, 1, 0, ws);
      if (isRaining) {
        const ui = cUmb++;
        this._writePart(umbrella, ui, a.x, wy, a.z, h, 0.02, 1.38 * hs + bob, 0, 0, 1, 0, 1);
        umbrella.setColorAt(ui, col.setHex(a.umbrellaColor));
      }
    }

    const syncCompacted = (m, n, hasColor = true) => {
      m.count = n;
      m.visible = n > 0;
      if (n > 0) {
        m.instanceMatrix.needsUpdate = true;
        if (hasColor && m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    };
    syncCompacted(head, cBase, true);
    syncCompacted(leftLeg, cBase, true);
    syncCompacted(rightLeg, cBase, true);
    syncCompacted(leftArm, cBase, true);
    syncCompacted(rightArm, cBase, true);
    syncCompacted(shadow, cBase, false);
    syncCompacted(hair, cHair, true);
    syncCompacted(hairLong, cHairLong, true);
    syncCompacted(torso, cTorso, true);
    syncCompacted(torsoCoat, cCoat, true);
    syncCompacted(backpack, cPack, true);
    syncCompacted(tote, cTote, true);
    syncCompacted(umbrella, cUmb, true);
    this._hadUmbrellas = isRaining && cUmb > 0;
    this._visibleCount = cBase;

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
    let waitingAtSignalCount = 0;
    let crossingCount = 0;
    for (const a of this.agents) {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(a.heading)) {
        finite = false;
      }
      if (a.isHubCrosswalk) {
        if (a.waitingAtSignal) waitingAtSignalCount++;
        if (a.inRoadway) crossingCount++;
      }
    }
    return {
      total: this.agents.length,
      visible: this._visibleCount,
      yeongdeungpoCount: this.yeongdeungpoCount,
      hubCrosswalkCount: this.hubCrosswalkAgents.length,
      waitingAtSignalCount,
      crossingCount,
      sculptedPartsLoaded: Boolean(this._sculptedPartsLoaded),
      variantsLoaded: Boolean(this._variantsLoaded),
      streetFlowSynced: Boolean(this.streetFlow),
      heroCharactersLoaded: this._heroActors.length,
      nearDecisionHz: 10,
      farDecisionHz: 2,
      finiteCoords: finite,
    };
  }
}
