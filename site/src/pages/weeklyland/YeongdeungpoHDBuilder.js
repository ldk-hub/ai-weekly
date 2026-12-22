import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ARCHETYPE_NAMES,
  getArchitecturalPBRMaterial,
  getRealisticBallastMat,
  getRealisticRoadPBRSet,
  registerRainWetMaterial,
  recordLoadedPropAsset,
} from "./RealisticPBRMaterials.js";
import { instanceGLBProp } from "./SeoulUrbanBlocks.js";
import { YEONGDEUNGPO_HD_BOUNDS, sampleSeoulRiverCarve } from "./SeoulMapData.js";

const _gltfLoader = new GLTFLoader();
let _activeHDGroup = null;
let _activeHDBounds = YEONGDEUNGPO_HD_BOUNDS;
const _hdStats = {
  active: false,
  buildings: 0,
  roads: 0,
  railways: 0,
  parks: 0,
  crosswalks: 0,
  busStops: 0,
  subwayExits: 0,
  heroModelsLoaded: 0,
  heroModelsTotal: 4,
};

export function getYeongdeungpoHDStats() {
  return { ..._hdStats };
}

export function updateYeongdeungpoHDCulling(camX, camZ, horizonM = 1450) {
  if (!_activeHDGroup || !Number.isFinite(camX) || !Number.isFinite(camZ)) return;
  const b = _activeHDBounds;
  const dx = camX < b.minX ? b.minX - camX : camX > b.maxX ? camX - b.maxX : 0;
  const dz = camZ < b.minZ ? b.minZ - camZ : camZ > b.maxZ ? camZ - b.maxZ : 0;
  const vis = dx * dx + dz * dz <= horizonM * horizonM;
  if (_activeHDGroup.visible !== vis) _activeHDGroup.visible = vis;
}

function normalizeGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== "position" && attr !== "normal" && attr !== "uv") g.deleteAttribute(attr);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

function createHDRoadTexture(kind = "brt_twoway") {
  if (typeof document === "undefined") return null;
  const w = kind.startsWith("brt") || kind.startsWith("arterial") ? 512 : 256;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  const base = kind === "pedestrian" ? "#8c867e" : kind === "local" ? "#464e59" : "#3a424e";
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Subtle asphalt aggregate noise
  for (let i = 0; i < (kind === "pedestrian" ? 900 : 1800); i++) {
    const gx = (i * 83) % w;
    const gy = (i * 151) % h;
    const v = kind === "pedestrian" ? 115 + (i % 38) : 34 + (i % 26);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.34)`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  if (kind === "pedestrian") {
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  } else if (kind === "brt_oneway") {
    // Separated carriageway (e.g. Gyeongin-ro E/W): curb edges + white dashed lane dividers + blue bus lane!
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(22, 0, 7, h);
    ctx.fillRect(w - 29, 0, 7, h);
    ctx.fillStyle = "#2582f6"; // Seoul Bus-Only Blue Lane
    ctx.fillRect(w * 0.16, 0, 9, h);
    ctx.fillStyle = "rgba(241,245,249,0.92)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.42 - 3, y, 6, 30);
      ctx.fillRect(w * 0.70 - 3, y, 6, 30);
    }
  } else if (kind === "brt_twoway") {
    // Wide two-way boulevard (e.g. Yeongdeungpo-ro 8-lane, Yeongjung-ro 6-lane, Gukhoe-daero)
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(0, 0, 12, h);
    ctx.fillRect(w - 12, 0, 12, h);
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(19, 0, 6, h);
    ctx.fillRect(w - 25, 0, 6, h);
    ctx.fillStyle = "#2582f6";
    ctx.fillRect(w * 0.85, 0, 7, h);
    // Double yellow Korean median line
    ctx.fillStyle = "#facc15";
    ctx.fillRect(w * 0.5 - 8, 0, 5, h);
    ctx.fillRect(w * 0.5 + 3, 0, 5, h);
    ctx.fillStyle = "rgba(241,245,249,0.9)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.25 - 3, y, 5, 30);
      ctx.fillRect(w * 0.72 - 3, y, 5, 30);
    }
  } else if (kind === "arterial_oneway") {
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, 0, 12, h);
    ctx.fillRect(w - 12, 0, 12, h);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(20, 0, 6, h);
    ctx.fillRect(w - 26, 0, 6, h);
    ctx.fillStyle = "rgba(241,245,249,0.88)";
    for (let y = 14; y < h; y += 64) ctx.fillRect(w * 0.5 - 3, y, 6, 30);
  } else if (kind === "arterial_twoway") {
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, 0, 12, h);
    ctx.fillRect(w - 12, 0, 12, h);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(w * 0.5 - 7, 0, 4, h);
    ctx.fillRect(w * 0.5 + 3, 0, 4, h);
    ctx.fillStyle = "rgba(241,245,249,0.8)";
    for (let y = 16; y < h; y += 64) {
      ctx.fillRect(w * 0.26 - 2, y, 4, 28);
      ctx.fillRect(w * 0.74 - 2, y, 4, 28);
    }
  } else if (kind === "collector") {
    ctx.fillStyle = "#64748b";
    ctx.fillRect(0, 0, 10, h);
    ctx.fillRect(w - 10, 0, 10, h);
    ctx.fillStyle = "rgba(250,204,21,0.72)";
    for (let y = 18; y < h; y += 64) ctx.fillRect(w * 0.5 - 3, y, 6, 30);
  } else {
    ctx.fillStyle = "#525b68";
    ctx.fillRect(0, 0, 7, h);
    ctx.fillRect(w - 7, 0, 7, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createSignCanvasTex(title, subtitle = "", {
  bg = "#0c4a6e",
  border = "#e2e8f0",
  fg = "#f8fafc",
  accent = "#38bdf8",
  vertical = false,
} = {}) {
  const c = document.createElement("canvas");
  c.width = vertical ? 160 : 512;
  c.height = vertical ? 512 : 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = vertical ? 8 : 6;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (vertical) {
    ctx.font = "800 44px -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    const chars = [...title];
    const step = Math.min(72, (c.height - 80) / Math.max(1, chars.length));
    const startY = c.height * 0.5 - (chars.length - 1) * step * 0.5;
    chars.forEach((ch, idx) => ctx.fillText(ch, c.width * 0.5, startY + idx * step));
  } else {
    ctx.font = "800 44px -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    ctx.fillText(title, c.width * 0.5, subtitle ? 46 : 64);
    if (subtitle) {
      ctx.fillStyle = accent;
      ctx.font = "700 24px -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.fillText(subtitle, c.width * 0.5, 92);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildRibbonGeo(pts, halfW, yFn, uvScale = 0.14) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const positions = [];
  const uvs = [];
  const indices = [];
  let accDist = 0;

  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const rx = -dz, rz = dx;
    if (i > 0) accDist += Math.hypot(px - prev[0], pz - prev[1]);
    const py = yFn(px, pz, i);
    positions.push(px - rx * halfW, py, pz - rz * halfW);
    positions.push(px + rx * halfW, py, pz + rz * halfW);
    uvs.push(0, accDist * uvScale, 1, accDist * uvScale);
  }

  const vCount = positions.length / 3;
  if (vCount < 4) return null;
  for (let i = 0; i < vCount - 2; i += 2) {
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return normalizeGeo(g);
}

function buildFlatPolygonGeo(pts, y) {
  if (!Array.isArray(pts) || pts.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
  shape.closePath();
  let geo;
  try {
    geo = new THREE.ShapeGeometry(shape);
  } catch {
    return null;
  }
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  return normalizeGeo(geo);
}

/**
 * Modular 1:1 Real-Geography HD District Pack Builder (Yeongdeungpo Reference Implementation).
 * Designed so future districts (Yeouido, Gangnam, Jongno) can plug into the exact same schema.
 */
export function buildYeongdeungpoHDDistrict(parentGroup, terrain, hdData, nightGlowMats = []) {
  if (!hdData || !Array.isArray(hdData.buildings) || !Array.isArray(hdData.roads)) {
    return {
      colliders: [],
      buildings: [],
      interactiveSpots: [],
      readyPromise: Promise.resolve({ loaded: 0, total: 0 }),
      stats: getYeongdeungpoHDStats(),
    };
  }

  const group = new THREE.Group();
  group.name = "YeongdeungpoHD_District";
  group.userData.isDynamic = true;
  parentGroup.add(group);
  _activeHDGroup = group;
  _activeHDBounds = hdData.bounds || YEONGDEUNGPO_HD_BOUNDS;

  const gy = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.14, terrain.getHeightAt(x, z)) : 0);
  const colliders = [];
  const interactiveSpots = [];
  const dummy = new THREE.Object3D();

  // 0. Subtle Urban Concrete District Base (eliminates bare mud patches between real alleys & Times Square!)
  // Subdivided & depressed inside Saetgang/Han River carve so water under Seoulgyo stays completely open.
  const ucx = (_activeHDBounds.minX + _activeHDBounds.maxX) * 0.5;
  const ucz = (_activeHDBounds.minZ + _activeHDBounds.maxZ) * 0.5;
  const urbanBaseGeo = new THREE.PlaneGeometry(
    (_activeHDBounds.maxX - _activeHDBounds.minX) + 12,
    (_activeHDBounds.maxZ - _activeHDBounds.minZ) + 12,
    36,
    36
  );
  urbanBaseGeo.rotateX(-Math.PI / 2);
  const basePos = urbanBaseGeo.attributes.position;
  for (let i = 0; i < basePos.count; i++) {
    const wx = ucx + basePos.getX(i);
    const wz = ucz + basePos.getZ(i);
    const wy = sampleSeoulRiverCarve(wx, wz) < -0.05
      ? (terrain ? terrain.waterLevel - 1.5 : -2.5)
      : gy(wx, wz) + 0.03;
    basePos.setY(i, wy);
  }
  basePos.needsUpdate = true;
  urbanBaseGeo.computeVertexNormals();
  const urbanBaseMat = registerRainWetMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x626a75,
      roughness: 0.90,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 0,
    }),
    { dryRough: 0.90, wetRough: 0.36, dryEnv: 0.7, wetEnv: 1.5 }
  );
  const urbanBase = new THREE.Mesh(urbanBaseGeo, urbanBaseMat);
  urbanBase.position.set(ucx, 0, ucz);
  urbanBase.receiveShadow = true;
  urbanBase.name = "YDP_UrbanGroundBase";
  group.add(urbanBase);

  // =========================================================================
  // 1. Real OSM Parks, Green Traffic Plaza & Urban Sidewalk Plazas
  // =========================================================================
  const parkGeos = [];
  for (const p of hdData.parks || []) {
    const g = buildFlatPolygonGeo(p.pts, gy(p.cx, p.cz) + 0.08);
    if (g) parkGeos.push(g);
  }
  if (parkGeos.length) {
    const merged = mergeGeometries(parkGeos, false);
    for (const g of parkGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(
        merged,
        new THREE.MeshStandardMaterial({
          color: 0x3b6f3f,
          roughness: 0.92,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      m.receiveShadow = true;
      m.name = "YDP_RealParks";
      group.add(m);
    }
  }

  // Granite Pedestrian Plazas (Times Square Front Plaza, Yeongdeungpo Station North Plaza)
  const plazaTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#b8bec8";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(75,85,99,0.28)";
    ctx.lineWidth = 2;
    for (let p = 0; p <= 256; p += 32) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  })();
  const plazaMat = registerRainWetMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      map: plazaTex,
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    { dryRough: 0.84, wetRough: 0.24, dryEnv: 0.9, wetEnv: 1.9 }
  );
  const plazaPolys = [
    [[-1726, 178], [-1654, 180], [-1649, 210], [-1722, 224]], // Times Square block apron
    [[-1656, 211], [-1608, 198], [-1599, 222], [-1648, 232]], // Yeongdeungpo Station front plaza
  ];
  const plazaGeos = plazaPolys.map((pts) => {
    const g = buildFlatPolygonGeo(pts, gy(-1655, 210) + 0.11);
    if (g?.attributes?.uv) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.16, uv.getY(i) * 0.16);
      uv.needsUpdate = true;
    }
    return g;
  }).filter(Boolean);
  if (plazaGeos.length) {
    const pm = mergeGeometries(plazaGeos, false);
    for (const g of plazaGeos) g.dispose();
    if (pm) {
      const m = new THREE.Mesh(pm, plazaMat);
      m.receiveShadow = true;
      m.name = "YDP_Plazas";
      group.add(m);
    }
  }

  // =========================================================================
  // 2. Real OSM 5-Tier Road Network + Intersection Caps + Sidewalk Curbs
  // =========================================================================
  const roadBuckets = {
    local: [],
    collector: [],
    arterial_twoway: [],
    arterial_oneway: [],
    brt_twoway: [],
    brt_oneway: [],
    pedestrian: [],
    overpass: [],
  };
  const curbGeos = [];

  for (const r of hdData.roads) {
    // Skip underground/piloti service road artifacts drawn directly through Yeongdeungpo Station hall
    if (
      (r.cls === "service" || r.tier === "local") &&
      r.pts.some(([px, pz]) => px >= -1648 && px <= -1612 && pz >= 220 && pz <= 244)
    ) {
      continue;
    }
    let key = "local";
    let yOff = 0.16;
    if (r.tier === "overpass") { key = "overpass"; yOff = 1.85; }
    else if (r.tier === "pedestrian") { key = "pedestrian"; yOff = 0.15; }
    else if (r.tier === "brt_arterial") { key = r.oneway ? "brt_oneway" : "brt_twoway"; yOff = r.bridge ? 1.55 : 0.21; }
    else if (r.tier === "arterial") { key = r.oneway ? "arterial_oneway" : "arterial_twoway"; yOff = r.bridge ? 1.50 : 0.19; }
    else if (r.tier === "collector") { key = "collector"; yOff = r.bridge ? 1.45 : 0.175; }

    const halfW = Math.max(0.6, (r.w || 1.8) * 0.5);
    const rg = buildRibbonGeo(r.pts, halfW, (px, pz) => gy(px, pz) + yOff, r.tier === "local" ? 0.18 : 0.12);
    if (rg) roadBuckets[key].push(rg);

    if (r.tier === "brt_arterial" || r.tier === "arterial") {
      const cg = buildRibbonGeo(r.pts, halfW + 0.72, (px, pz) => gy(px, pz) + 0.12, 0.15);
      if (cg) curbGeos.push(cg);
    }
  }

  if (curbGeos.length) {
    const cm = mergeGeometries(curbGeos, false);
    for (const g of curbGeos) g.dispose();
    if (cm) {
      const m = new THREE.Mesh(
        cm,
        new THREE.MeshStandardMaterial({ color: 0x9aa3ae, roughness: 0.88, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -1 })
      );
      m.receiveShadow = true;
      group.add(m);
    }
  }

  const orderMap = [
    ["local", 0.90, 0.04, -2, 0],
    ["pedestrian", 0.86, 0.04, -2, 0],
    ["collector", 0.86, 0.05, -2, 1],
    ["arterial_twoway", 0.84, 0.06, -3, 1],
    ["arterial_oneway", 0.84, 0.06, -3, 1],
    ["brt_twoway", 0.82, 0.07, -3, 2],
    ["brt_oneway", 0.82, 0.07, -3, 2],
    ["overpass", 0.72, 0.25, -4, 4],
  ];
  for (const [k, rough, metal, pof, rOrd] of orderMap) {
    const geos = roadBuckets[k];
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const tex = createHDRoadTexture(k === "overpass" ? "pedestrian" : k);
    const mat = registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : 0x303640,
        roughness: rough,
        metalness: metal,
        side: k === "overpass" ? THREE.DoubleSide : THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: pof,
      }),
      { dryRough: rough, wetRough: Math.max(0.16, rough - 0.62), dryEnv: 1.0, wetEnv: 2.3 }
    );
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = rOrd;
    mesh.name = `YDP_Roads_${k}`;
    group.add(mesh);
  }

  // Real Intersection Asphalt Pads (eliminates jagged gaps where 3+ real roads meet!)
  if (hdData.intersections?.length) {
    const discGeo = new THREE.CircleGeometry(1, 10);
    discGeo.rotateX(-Math.PI / 2);
    const interMat = registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x3a424e,
        roughness: 0.85,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      { dryRough: 0.85, wetRough: 0.19, dryEnv: 1.0, wetEnv: 2.2 }
    );
    const inst = new THREE.InstancedMesh(discGeo, interMat, hdData.intersections.length);
    hdData.intersections.forEach((ix, idx) => {
      dummy.position.set(ix.x, gy(ix.x, ix.z) + 0.17, ix.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(ix.r, 1, ix.r);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.renderOrder = 0;
    group.add(inst);
  }

  // Real OSM Zebra Crosswalks (InstancedMesh)
  if (hdData.crosswalks?.length && typeof document !== "undefined") {
    const cwC = document.createElement("canvas");
    cwC.width = 128; cwC.height = 64;
    const cctx = cwC.getContext("2d");
    cctx.fillStyle = "rgba(248,250,252,0.92)";
    for (let x = 6; x < 122; x += 14) cctx.fillRect(x, 8, 8, 48);
    const cwTex = new THREE.CanvasTexture(cwC);
    cwTex.colorSpace = THREE.SRGBColorSpace;
    const cwGeo = new THREE.PlaneGeometry(1, 1);
    cwGeo.rotateX(-Math.PI / 2);
    const cwInst = new THREE.InstancedMesh(
      cwGeo,
      new THREE.MeshStandardMaterial({
        map: cwTex,
        transparent: true,
        roughness: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
      }),
      hdData.crosswalks.length
    );
    hdData.crosswalks.forEach((cw, idx) => {
      dummy.position.set(cw.x, gy(cw.x, cw.z) + 0.255, cw.z);
      dummy.rotation.set(0, cw.ry, 0);
      dummy.scale.set(cw.w, 1, 1.35);
      dummy.updateMatrix();
      cwInst.setMatrixAt(idx, dummy.matrix);
    });
    cwInst.instanceMatrix.needsUpdate = true;
    cwInst.renderOrder = 3;
    group.add(cwInst);
  }

  // =========================================================================
  // 3. Real Gyeongbu Line / Line 1 Surface Railway Corridor + Catenary Portals
  // =========================================================================
  if (hdData.railways?.length) {
    const ballastGeos = [];
    const railGeos = [];
    const catenarySpots = [];
    for (const rw of hdData.railways) {
      const bg = buildRibbonGeo(rw.pts, 0.95, (px, pz) => gy(px, pz) + 0.14, 0.3);
      if (bg) ballastGeos.push(bg);
      for (const offset of [-0.30, 0.30]) {
        const offPts = rw.pts.map(([x, z], i) => {
          const prev = rw.pts[Math.max(0, i - 1)];
          const next = rw.pts[Math.min(rw.pts.length - 1, i + 1)];
          const dx = next[0] - prev[0], dz = next[1] - prev[1];
          const l = Math.hypot(dx, dz) || 1;
          return [x - (dz / l) * offset, z + (dx / l) * offset];
        });
        const rg = buildRibbonGeo(offPts, 0.08, (px, pz) => gy(px, pz) + 0.30, 0.5);
        if (rg) railGeos.push(rg);
      }
      if (rw.pts.length >= 2) {
        const mid = rw.pts[Math.floor(rw.pts.length * 0.5)];
        if (Math.hypot(mid[0] + 1630.4, mid[1] - 229.0) > 26 && catenarySpots.length < 36) {
          const a = rw.pts[0], b = rw.pts[rw.pts.length - 1];
          catenarySpots.push({ x: mid[0], y: gy(mid[0], mid[1]), z: mid[1], ry: Math.atan2(b[0] - a[0], b[1] - a[1]) });
        }
      }
    }
    if (ballastGeos.length) {
      const bm = mergeGeometries(ballastGeos, false);
      for (const g of ballastGeos) g.dispose();
      if (bm) {
        const m = new THREE.Mesh(bm, getRealisticBallastMat(0x7c828a, { repeatX: 4, repeatY: 2 }));
        m.receiveShadow = true;
        m.name = "YDP_GyeongbuBallast";
        group.add(m);
      }
    }
    if (railGeos.length) {
      const rm = mergeGeometries(railGeos, false);
      for (const g of railGeos) g.dispose();
      if (rm) {
        const m = new THREE.Mesh(rm, new THREE.MeshStandardMaterial({ color: 0x3a4350, roughness: 0.32, metalness: 0.85 }));
        m.name = "YDP_GyeongbuRails";
        group.add(m);
      }
    }
    if (catenarySpots.length) {
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.38, metalness: 0.78 });
      const poleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 3.6, 0.14), steelMat, catenarySpots.length);
      const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), steelMat, catenarySpots.length);
      catenarySpots.forEach((s, i) => {
        dummy.position.set(s.x, s.y + 1.8, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x, s.y + 3.5, s.z);
        dummy.updateMatrix();
        armInst.setMatrixAt(i, dummy.matrix);
      });
      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      group.add(poleInst, armInst);
    }
  }

  // =========================================================================
  // 4. Zero-Decimation Real OSM Buildings (7 Batched PBR Draw Calls + Colliders)
  // =========================================================================
  const archBuckets = ARCHETYPE_NAMES.map(() => []);
  const beaconSpots = [];

  for (const b of hdData.buildings) {
    if (b.isHero === 1) continue;
    const pts = b.pts;
    if (!Array.isArray(pts) || pts.length < 3) continue;

    const baseY = gy(b.cx, b.cz);
    const minH = Math.max(0, Math.min(b.h - 0.8, b.minH || 0));
    const extDepth = Math.max(1.2, b.h - minH + (minH === 0 ? 1.0 : 0));

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, { depth: extDepth, bevelEnabled: false, steps: 1, curveSegments: 1 });
    } catch {
      continue;
    }
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, baseY + minH - (minH === 0 ? 1.0 : 0), 0);

    const aIdx = Math.max(0, Math.min(ARCHETYPE_NAMES.length - 1, b.a || 0));
    archBuckets[aIdx].push(normalizeGeo(geo));

    if (b.h >= 12.0) beaconSpots.push({ x: b.cx, y: baseY + b.h + 0.55, z: b.cz });
    colliders.push({ pts, topY: baseY + b.h });
  }

  for (let i = 0; i < archBuckets.length; i++) {
    const geos = archBuckets[i];
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, getArchitecturalPBRMaterial(ARCHETYPE_NAMES[i]));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `YDP_OSM_${ARCHETYPE_NAMES[i]}`;
    group.add(mesh);
  }

  if (beaconSpots.length) {
    const bMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff2222, emissiveIntensity: 1.6, roughness: 0.2 });
    nightGlowMats.push(bMat);
    const bInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 6, 6), bMat, beaconSpots.length);
    beaconSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  }

  // =========================================================================
  // 5. Real-Reference Blender 5.3.0 Hero Landmarks (4 GLBs)
  // =========================================================================
  const heroDefs = [
    {
      id: "ydp-times-square",
      url: "models/yeongdeungpo/times_square_complex.glb",
      x: -1694.7,
      z: 194.9,
      rotY: 0,
      label: "영등포 타임스퀘어 · 신세계백화점",
      info: "실측 290×165m 경방 부지 복합단지! 곡면 유리 아트리움, 신세계 A·B관 스카이브릿지, 경방 오피스 A/B, 코트야드 메리어트, 구 경방 사무동(등록문화재 제135호)을 실사 재현했습니다.",
      radius: 34,
      colliderBox: { w: 46, d: 22, h: 20, rotY: -0.36 },
    },
    {
      id: "ydp-station-lotte",
      url: "models/yeongdeungpo/yeongdeungpo_station_lotte.glb",
      x: -1630.4,
      z: 229.0,
      rotY: 2.0451 - Math.PI * 0.5, // Align open 1F piloti portal with real Gyeongbu Line tracks!
      label: "영등포 민자역사 · 롯데백화점 영등포점",
      info: "1991년 대한민국 최초 민자역사! 1층 필로티 구조로 경부선·1호선 지상 열차가 건물 하부를 실제로 관통합니다.",
      radius: 30,
      colliderBox: { w: 40, d: 17, h: 11, rotY: 2.0451 - Math.PI * 0.5 },
    },
    {
      id: "ydp-traditional-market",
      url: "models/yeongdeungpo/yeongdeungpo_market_arch.glb",
      x: -1655.0,
      z: 122.0,
      rotY: 0.25,
      label: "영등포전통시장 아케이드",
      info: "오랜 역사를 자랑하는 영등포 대표 전통시장과 아치형 아케이드 거리!",
      radius: 22,
      colliderBox: null, // Open walkable arcade street
    },
    {
      id: "ydp-park-fountain",
      url: "models/yeongdeungpo/yeongdeungpo_park_fountain.glb",
      x: -1572.1,
      z: 241.9,
      rotY: -0.35,
      label: "영등포공원 · OB맥주 순동 담금솥",
      info: "옛 OB맥주 공장 부지에 조성된 영등포공원 중앙 분수광장과 보존 기념물 순동 담금솥!",
      radius: 20,
      colliderBox: null,
    },
  ];

  // Register hero colliders & interactive spots synchronously so collision never waits on GLB download
  for (const h of heroDefs) {
    const hy = gy(h.x, h.z);
    if (h.colliderBox) {
      const { w, d, h: ch, rotY } = h.colliderBox;
      const hw = w * 0.45, hd = d * 0.45;
      const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
      const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [
        h.x + lx * cosR + lz * sinR,
        h.z - lx * sinR + lz * cosR,
      ]);
      // Keep north-side road clear of Times Square box edge
      colliders.push({ pts, topY: hy + ch });
    }
    interactiveSpots.push({
      kind: "seoul_landmark",
      id: h.id,
      label: h.label,
      info: h.info,
      action: "info",
      pos: new THREE.Vector3(h.x, hy, h.z),
      radius: h.radius,
    });
  }

  _hdStats.heroModelsLoaded = 0;
  _hdStats.heroModelsTotal = heroDefs.length;

  const readyPromise = Promise.all(
    heroDefs.map(
      (h) =>
        new Promise((resolve) => {
          _gltfLoader.load(
            h.url,
            (gltf) => {
              const obj = gltf.scene;
              obj.position.set(h.x, gy(h.x, h.z), h.z);
              obj.rotation.y = h.rotY;
              obj.name = `YDP_Hero_${h.id}`;
              obj.traverse((ch) => {
                if (ch.isMesh) {
                  ch.castShadow = true;
                  ch.receiveShadow = true;
                  if (ch.material && (ch.material.emissiveIntensity || 0) > 0.35) {
                    nightGlowMats.push(ch.material);
                  }
                }
              });
              group.add(obj);
              _hdStats.heroModelsLoaded++;
              recordLoadedPropAsset("prop");
              resolve(true);
            },
            undefined,
            () => resolve(false)
          );
        })
    )
  ).then((res) => ({ loaded: res.filter(Boolean).length, total: heroDefs.length }));

  // =========================================================================
  // 6. Real Hangul Road Signs, Named Landmark Signs & Vertical Neon Alley Signs
  // =========================================================================
  const addSignPanel = (title, sub, x, y, z, w, h, ry = 0, opts = {}) => {
    if (typeof document === "undefined") return;
    const tex = createSignCanvasTex(title, sub, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.62,
      roughness: 0.28,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    nightGlowMats.push(mat);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    panel.position.set(x, y, z);
    panel.rotation.y = ry;
    group.add(panel);
  };

  // Real street-level landmark & crown signs
  const signSpecs = [
    ["TIMES SQUARE", "타임스퀘어 · 신세계", -1685, 5.4, 206, 9.6, 2.2, -0.36, { bg: "#0f172a", border: "#38bdf8", accent: "#7dd3fc" }],
    ["SHINSEGAE 신세계", "리빙관 · 패션관", -1666, 9.0, 199, 8.2, 1.9, -0.36, { bg: "#4a1118", border: "#eab308", accent: "#fde047" }],
    ["LOTTE 롯데백화점", "영등포점 · 민자역사", -1640, 10.6, 222, 9.6, 2.1, 0.47, { bg: "#7f1d1d", border: "#f8fafc", accent: "#fecaca" }],
    ["영등포역", "경부선 · 수도권 1호선", -1626, 9.8, 217, 7.6, 1.8, 0.47, { bg: "#0052A4", border: "#f8fafc", accent: "#93c5fd" }],
    ["영등포전통시장", "TRADITIONAL MARKET", -1655, 6.2, 136, 6.4, 1.6, 0.25, { bg: "#7c2d12", border: "#facc15", accent: "#fde68a" }],
    ["경인로", "↑ 신도림  |  → 영등포로터리·서울교", -1634, 5.2, 206, 7.2, 1.65, 1.18, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ["영등포로터리", "↑ 여의도(서울교) | ← 영등포역", -1556, 5.4, 165, 7.8, 1.75, 0.45, { bg: "#0c4a6e", border: "#f8fafc", accent: "#bae6fd" }],
    ["영중로", "영등포시장역 · 당산 방면", -1662, 5.0, 178, 6.0, 1.45, 0.38, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
  ];
  for (const [t, s, x, yo, z, w, h, ry, opts] of signSpecs) {
    addSignPanel(t, s, x, gy(x, z) + yo, z, w, h, ry, opts);
  }

  // Named OSM landmark roof signs (Fairfield, Toyoko Inn, GMS, Fire Dept, CM Hospital, Gu-Office, Police)
  for (const lm of hdData.namedLandmarks || []) {
    if (!/페어필드|토요코인|호텔 GMS|소방서|CM병원|영등포구청|영등포경찰서|세미콜론|위더스|현대프라자|영등포유통상가/.test(lm.name)) continue;
    const short = lm.name.replace("페어필드 바이 메리어트 서울", "FAIRFIELD").replace("토요코인 서울 영등포", "TOYOKO INN");
    addSignPanel(short, `${lm.levels}F`, lm.x, gy(lm.x, lm.z) + lm.h + 1.0, lm.z, 6.4, 1.5, -0.35, {
      bg: /소방서/.test(lm.name) ? "#991b1b" : /구청|경찰서/.test(lm.name) ? "#1e3a8a" : "#111827",
      border: "#e2e8f0",
      accent: "#38bdf8",
    });
  }

  // Korean vertical neon alleyway signs along Yeongjung-ro & Gyeongin-ro commercial fronts
  const alleyNeonDefs = [
    ["먹자골목", "#be123c", -1659, 174], ["커피·카페", "#0f766e", -1665, 160],
    ["치킨·호프", "#b45309", -1671, 145], ["영등포시장", "#9a3412", -1675, 128],
    ["약국·병원", "#1d4ed8", -1648, 193], ["편의점24", "#047857", -1618, 192],
    ["문래창작", "#6d28d9", -1832, 164], ["베이커리", "#9f1239", -1636, 152],
  ];
  for (const [label, bg, nx, nz] of alleyNeonDefs) {
    addSignPanel(label, "", nx, gy(nx, nz) + 3.6, nz, 1.15, 3.6, 0.35, { bg, border: "#f8fafc", vertical: true });
  }

  // =========================================================================
  // 7. Sleek Real OSM Bus Shelters (Thin Steel Poles + Glass Roof) & Subway Canopies
  // =========================================================================
  if (hdData.busStops?.length) {
    const roofGeo = new THREE.BoxGeometry(2.2, 0.08, 0.92);
    const backGeo = new THREE.BoxGeometry(2.1, 0.85, 0.05);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.28, depthWrite: false });
    const brtMat = new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.38, metalness: 0.62 });
    const roofInst = new THREE.InstancedMesh(roofGeo, brtMat, hdData.busStops.length);
    const backInst = new THREE.InstancedMesh(backGeo, glassMat, hdData.busStops.length);
    hdData.busStops.forEach((bs, i) => {
      const by = gy(bs.x, bs.z);
      const sc = bs.isMedian ? 1.15 : 0.85;
      dummy.position.set(bs.x, by + 1.05, bs.z);
      dummy.rotation.set(0, bs.ry || 0, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bs.x, by + 0.58, bs.z);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);
    });
    roofInst.instanceMatrix.needsUpdate = true;
    backInst.instanceMatrix.needsUpdate = true;
    group.add(roofInst, backInst);
  }

  if (hdData.subwayExits?.length) {
    const canopyGeo = new THREE.BoxGeometry(1.6, 0.52, 2.5);
    const canopyMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.14, metalness: 0.35, transparent: true, opacity: 0.28, depthWrite: false });
    const rimGeo = new THREE.BoxGeometry(1.75, 0.10, 2.65);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x0052A4, roughness: 0.36, metalness: 0.52 });
    const cInst = new THREE.InstancedMesh(canopyGeo, canopyMat, hdData.subwayExits.length);
    const rInst = new THREE.InstancedMesh(rimGeo, rimMat, hdData.subwayExits.length);
    hdData.subwayExits.forEach((ex, i) => {
      const ey = gy(ex.x, ex.z);
      dummy.position.set(ex.x, ey + 0.38, ex.z);
      dummy.rotation.set(0, 0.35, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(ex.x, ey + 0.68, ex.z);
      dummy.updateMatrix();
      rInst.setMatrixAt(i, dummy.matrix);
    });
    cInst.instanceMatrix.needsUpdate = true;
    rInst.instanceMatrix.needsUpdate = true;
    group.add(cInst, rInst);
  }

  // =========================================================================
  // 8. Real Park Trees & Boulevard Streetlamps (GPU Instanced CC0 Props)
  // =========================================================================
  const treeSpots = [];
  for (const p of hdData.parks || []) {
    const count = Math.min(18, Math.max(4, Math.floor(Math.sqrt(p.area || 100) * 0.4)));
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + p.cx * 0.13;
      const dist = 6 + ((i * 7) % Math.max(8, Math.min(28, Math.sqrt(p.area) * 0.36)));
      const tx = p.cx + Math.cos(ang) * dist;
      const tz = p.cz + Math.sin(ang) * dist;
      // Keep Yeongdeungpo Park central fountain monument clear
      if (Math.hypot(tx + 1572.1, tz - 241.9) < 12) continue;
      treeSpots.push({ x: tx, y: gy(tx, tz), z: tz, ry: ang, scale: 0.72 + (i % 4) * 0.14 });
    }
  }
  if (treeSpots.length) {
    const pines = treeSpots.filter((_, i) => i % 2 === 0);
    const broads = treeSpots.filter((_, i) => i % 2 === 1);
    instanceGLBProp(group, "models/props/pine_tree_seoul.glb", pines, { castShadow: false, receiveShadow: true, category: "prop" });
    instanceGLBProp(group, "models/props/island_tree_01.glb", broads, { castShadow: false, receiveShadow: true, category: "prop" });
  }

  const lampSpots = [];
  for (const r of hdData.roads) {
    if (r.tier !== "brt_arterial" || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length - 1; i += 2) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 8) continue;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
      const off = r.w * 0.5 + 0.65;
      const lx = (ax + bx) * 0.5 - (dz / l) * off;
      const lz = (az + bz) * 0.5 + (dx / l) * off;
      lampSpots.push({ x: lx, y: gy(lx, lz), z: lz, ry: Math.atan2(dz, -dx), scale: 0.62 });
      if (lampSpots.length >= 44) break;
    }
    if (lampSpots.length >= 44) break;
  }
  if (lampSpots.length) {
    instanceGLBProp(group, "models/props/street_lamp_02.glb", lampSpots, {
      castShadow: false,
      receiveShadow: true,
      category: "prop",
      materialTweak: (m) => { if (m.name && m.name.includes("SeoulLampGlow")) nightGlowMats.push(m); },
    });
  }

  // Record stats
  _hdStats.active = true;
  _hdStats.buildings = hdData.buildings.filter((b) => b.isHero !== 1).length;
  _hdStats.roads = hdData.roads.length;
  _hdStats.railways = (hdData.railways || []).length;
  _hdStats.parks = (hdData.parks || []).length;
  _hdStats.crosswalks = (hdData.crosswalks || []).length;
  _hdStats.busStops = (hdData.busStops || []).length;
  _hdStats.subwayExits = (hdData.subwayExits || []).length;

  return {
    group,
    colliders,
    buildings: hdData.buildings,
    interactiveSpots,
    readyPromise,
    stats: getYeongdeungpoHDStats(),
  };
}
