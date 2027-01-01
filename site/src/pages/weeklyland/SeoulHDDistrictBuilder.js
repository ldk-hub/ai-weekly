import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ARCHETYPE_NAMES,
  getArchitecturalPBRMaterial,
  getRealisticBallastMat,
  getRealisticRoadPBRSet,
  getSeoulGranitePavementSet,
  enhanceRoadPBRMaterial,
  registerRainWetMaterial,
  recordLoadedPropAsset,
} from "./RealisticPBRMaterials.js";
import { instanceGLBProp, findInteriorRoofPoint } from "./SeoulUrbanBlocks.js";
import {
  YEONGDEUNGPO_HD_BOUNDS,
  SEOUL_HD_DISTRICTS,
  sampleSeoulRiverCarve,
} from "./SeoulMapData.js";
import {
  stitchRoadPolylines,
  subdividePolylineForTerrain,
  splitStreetOnDryLand,
  buildCleanRoadRibbonGeo,
  buildRoadsideWalkways,
  buildIntersectionPolygonGeo,
  snapToSidewalkCurb,
  isSegmentCoveredByMajorBridge,
  isWaterBridgeRedundantWithMajor,
  isStrayDeepRiverBridge,
} from "./SeoulRoadGeometry.js";
import { buildStreetIndex, collectStreetDeck, isStreetLink, resolveStreetGrade, roadHalfWidth } from "./SeoulStreetLayout.js";
import { getStationRoutes, mountStationRoutes, refineStationStreet } from "./SeoulStationRoutes.js";

const _gltfLoader = new GLTFLoader();
const _activeDistricts = new Map(); // districtId -> { group, bounds, stats }

export function getHDDistrictStats(districtId) {
  const entry = _activeDistricts.get(districtId);
  return entry ? { ...entry.stats } : { active: false, buildings: 0, roads: 0, railways: 0, parks: 0, crosswalks: 0, busStops: 0, subwayExits: 0, heroModelsLoaded: 0, heroModelsTotal: 0 };
}

export function getAllHDDistrictStats() {
  const total = {
    districtsLoaded: 0,
    buildings: 0,
    roads: 0,
    intersections: 0,
    crosswalks: 0,
    busStops: 0,
    subwayExits: 0,
    parks: 0,
    railways: 0,
    byDistrict: {},
  };
  for (const [id, entry] of _activeDistricts.entries()) {
    total.districtsLoaded++;
    total.buildings += entry.stats.buildings || 0;
    total.roads += entry.stats.roads || 0;
    total.intersections += entry.stats.intersections || 0;
    total.crosswalks += entry.stats.crosswalks || 0;
    total.busStops += entry.stats.busStops || 0;
    total.subwayExits += entry.stats.subwayExits || 0;
    total.parks += entry.stats.parks || 0;
    total.railways += entry.stats.railways || 0;
    total.byDistrict[id] = { ...entry.stats };
  }
  return total;
}

const HD_VIS_HYSTERESIS_M = 130;
const HD_DETAIL_SHOW_M = 210;
const HD_DETAIL_HIDE_M = 260;
const HD_SHADOW_SHOW_M = 135;
const HD_SHADOW_HIDE_M = 175;
const _lastValidHDCam = { x: NaN, z: NaN };

export function updateAllHDDistrictsCulling(camX, camZ, horizonM = 1450) {
  let cx = camX;
  let cz = camZ;
  if (Number.isFinite(cx) && Number.isFinite(cz)) {
    _lastValidHDCam.x = cx;
    _lastValidHDCam.z = cz;
  } else if (Number.isFinite(_lastValidHDCam.x)) {
    cx = _lastValidHDCam.x;
    cz = _lastValidHDCam.z;
  } else {
    return;
  }
  const rShow = Math.max(180, Number.isFinite(horizonM) ? horizonM : 1450);
  const rHide = rShow + HD_VIS_HYSTERESIS_M;
  const rShowSq = rShow * rShow;
  const rHideSq = rHide * rHide;
  const detShowSq = HD_DETAIL_SHOW_M * HD_DETAIL_SHOW_M;
  const detHideSq = HD_DETAIL_HIDE_M * HD_DETAIL_HIDE_M;
  const shShowSq = HD_SHADOW_SHOW_M * HD_SHADOW_SHOW_M;
  const shHideSq = HD_SHADOW_HIDE_M * HD_SHADOW_HIDE_M;

  for (const entry of _activeDistricts.values()) {
    const b = entry.bounds;
    const dx = cx < b.minX ? b.minX - cx : cx > b.maxX ? cx - b.maxX : 0;
    const dz = cz < b.minZ ? b.minZ - cz : cz > b.maxZ ? cz - b.maxZ : 0;
    const dSq = dx * dx + dz * dz;
    const wasVis = Boolean(entry.group.visible);
    const vis = wasVis ? dSq <= rHideSq : dSq <= rShowSq;
    if (entry.group.visible !== vis) entry.group.visible = vis;

    // 2-tier sub-district LOD: close street props/furniture/signs/trees only render within 340m!
    if (entry.detailGroup) {
      const wasDet = Boolean(entry.detailGroup.visible);
      const detVis = vis && (wasDet ? dSq <= detHideSq : dSq <= detShowSq);
      if (entry.detailGroup.visible !== detVis) entry.detailGroup.visible = detVis;
    }

    // Dynamic shadow-frustum culling: only districts within 135m of camera cast shadows (dirLight box is ±95m)!
    if (entry.shadowMeshes?.length) {
      const wantSh = vis && (entry.shadowActive ? dSq <= shHideSq : dSq <= shShowSq);
      if (entry.shadowActive !== wantSh) {
        entry.shadowActive = wantSh;
        for (let si = 0; si < entry.shadowMeshes.length; si++) {
          entry.shadowMeshes[si].castShadow = wantSh;
        }
      }
    }
  }
}

/** Collects all currently visible HD detail groups so PlanarWaterReflector can skip tiny props in reflections. */
export function getVisibleHDDetailGroups(out = []) {
  for (const entry of _activeDistricts.values()) {
    if (entry.group.visible && entry.detailGroup?.visible) {
      out.push(entry.detailGroup);
    }
  }
  return out;
}

export function isHDDistrictLoaded(districtId) {
  return _activeDistricts.has(districtId);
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

// Shared cached road/plaza/crosswalk textures AND pooled PBR materials/geometries across ALL 21 HD districts
// (cuts uniqueMaterials by ~750+, WebGL programs from 320+ to <60, and GPU textures by 50+!)
const _roadTexCache = new Map();
let _plazaTexCache = null;
let _cwTexCache = null;
let _sharedHDRes = null;

let _bisTexCache = null;
function getSharedBusInfoTex() {
  if (_bisTexCache) return _bisTexCache;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = "#0c4a6e";
  ctx.fillRect(0, 0, 128, 34);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 16px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("버스도착정보", 64, 17);
  const rows = [
    ["143", "곧도착", "#38bdf8"],
    ["402", "3분", "#38bdf8"],
    ["3412", "5분", "#4ade80"],
    ["N61", "9분", "#f59e0b"],
  ];
  rows.forEach(([num, min, col], idx) => {
    const ry = 54 + idx * 32;
    ctx.fillStyle = "rgba(30,41,59,0.85)";
    ctx.fillRect(8, ry - 12, 112, 24);
    ctx.fillStyle = col;
    ctx.font = "bold 15px monospace";
    ctx.textAlign = "left";
    ctx.fillText(num, 14, ry);
    ctx.fillStyle = "#fef08a";
    ctx.textAlign = "right";
    ctx.fillText(min, 112, ry);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _bisTexCache = tex;
  return tex;
}

function getSharedHDResources(nightGlowMats = []) {
  if (_sharedHDRes) return _sharedHDRes;
  const graniteSet = getSeoulGranitePavementSet();
  const asphaltSet = getRealisticRoadPBRSet();
  const curbMat = enhanceRoadPBRMaterial(
    registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xb5b2a9,
        map: graniteSet.map,
        normalMap: graniteSet.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.90,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      { dryRough: 0.90, wetRough: 0.34, dryEnv: 0.75, wetEnv: 1.65 }
    ),
    { puddleScale: 0.045, puddleThreshold: 0.62, wearStrength: 0.08, snowEdgeStrength: 0.52, isSidewalk: true }
  );

  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x3b6f3f,
    roughness: 0.92,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const plazaMat = registerRainWetMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      map: getSharedPlazaTex(),
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    { dryRough: 0.84, wetRough: 0.24, dryEnv: 0.9, wetEnv: 1.9 }
  );


  const ixTex = createHDRoadTexture("local");
  const ixMat = enhanceRoadPBRMaterial(
    registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        ...(ixTex ? { map: ixTex } : {}),
        color: ixTex ? 0xe8ecf2 : 0x3b4350,
        roughness: 0.85,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
      { dryRough: 0.85, wetRough: 0.16, dryEnv: 1.0, wetEnv: 2.4 }
    ),
    { puddleThreshold: 0.54, wearStrength: 0.14 }
  );

  const cwTex = getSharedCrosswalkTex();
  const cwMat = cwTex
    ? new THREE.MeshStandardMaterial({
        map: cwTex,
        transparent: true,
        roughness: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
      })
    : null;

  const roadMats = {};
  const roadSpecs = [
    ["local", 0.90, 0.04, -2],
    ["pedestrian", 0.86, 0.04, -2],
    ["collector", 0.86, 0.05, -2],
    ["arterial_twoway", 0.84, 0.06, -3],
    ["arterial_oneway", 0.84, 0.06, -3],
    ["brt_twoway", 0.82, 0.07, -3],
    ["brt_oneway", 0.82, 0.07, -3],
    ["overpass", 0.72, 0.25, -4],
  ];
  for (const [k, rough, metal, pof] of roadSpecs) {
    const tex = createHDRoadTexture(k === "overpass" ? "pedestrian" : k);
    const isSidewalk = k === "pedestrian" || k === "overpass";
    const materialSet = isSidewalk ? graniteSet : asphaltSet;
    roadMats[k] = enhanceRoadPBRMaterial(
      registerRainWetMaterial(
        new THREE.MeshStandardMaterial({
          map: tex,
          normalMap: materialSet.normalMap,
          roughnessMap: materialSet.roughnessMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          color: tex ? 0xffffff : 0x303640,
          roughness: rough,
          metalness: metal,
          side: k === "overpass" ? THREE.DoubleSide : THREE.FrontSide,
          polygonOffset: true,
          polygonOffsetFactor: pof,
        }),
        { dryRough: rough, wetRough: Math.max(0.14, rough - 0.64), dryEnv: 1.0, wetEnv: 2.4 }
      ),
      {
        isSidewalk,
        puddleThreshold: k.startsWith("brt") || k.startsWith("arterial") ? 0.54 : 0.58,
      }
    );
  }

  const canopyStripMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xffd27d, emissiveIntensity: 0.72, roughness: 0.2 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff2222, emissiveIntensity: 1.6, roughness: 0.2 });
  const busLedMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfef3c7, emissiveIntensity: 0.95, roughness: 0.2 });
  const bisTex = getSharedBusInfoTex();
  const busBisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(bisTex ? { map: bisTex, emissiveMap: bisTex } : {}),
    emissive: 0x93c5fd,
    emissiveIntensity: 0.78,
    roughness: 0.24,
  });
  const sigGlowG = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4, roughness: 0.2 });
  const sigGlowR = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4, roughness: 0.2 });
  nightGlowMats.push(canopyStripMat, beaconMat, busLedMat, busBisMat, sigGlowG, sigGlowR);

  const hipGeo = new THREE.CylinderGeometry(0.42, 0.72, 1, 4);
  hipGeo.rotateY(Math.PI * 0.25);
  const cwGeo = new THREE.PlaneGeometry(1, 1);
  cwGeo.rotateX(-Math.PI / 2);

  _sharedHDRes = {
    mats: {
      park: parkMat,
      plaza: plazaMat,
      curb: curbMat,
      ix: ixMat,
      cw: cwMat,
      road: roadMats,
      overpassPillar: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.72 }),
      overpassRail: new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.16, metalness: 0.28, transparent: true, opacity: 0.42, depthWrite: false }),
      railTrack: new THREE.MeshStandardMaterial({ color: 0x3a4350, roughness: 0.32, metalness: 0.85 }),
      railSteel: new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.38, metalness: 0.78 }),
      villaZinc: new THREE.MeshStandardMaterial({ color: 0x303845, roughness: 0.62, metalness: 0.22 }),
      villaClay: new THREE.MeshStandardMaterial({ color: 0x6f3e31, roughness: 0.62, metalness: 0.22 }),
      oktap: new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.80, metalness: 0.05 }),
      oktapCap: new THREE.MeshStandardMaterial({ color: 0x38414e, roughness: 0.55, metalness: 0.35 }),
      roofUnit: new THREE.MeshStandardMaterial({ color: 0x5b6472, roughness: 0.76, metalness: 0.24 }),
      roofCap: new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.42, metalness: 0.68, envMapIntensity: 1.25 }),
      solar: new THREE.MeshStandardMaterial({ color: 0x162b4a, roughness: 0.24, metalness: 0.65, envMapIntensity: 1.35 }),
      canopy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.62, envMapIntensity: 1.15 }),
      canopyStrip: canopyStripMat,
      beacon: beaconMat,
      signFrame: new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.45, metalness: 0.72 }),
      busCanopy: new THREE.MeshStandardMaterial({ color: 0x1f2733, roughness: 0.34, metalness: 0.72 }),
      busSteel: new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.38, metalness: 0.80 }),
      busWood: new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.78, metalness: 0.04 }),
      busGlass: new THREE.MeshStandardMaterial({ color: 0x8aa4ba, roughness: 0.14, metalness: 0.22, transparent: true, opacity: 0.26, depthWrite: false }),
      busLed: busLedMat,
      busBis: busBisMat,
      exGranite: new THREE.MeshStandardMaterial({ color: 0x3e4550, roughness: 0.82, metalness: 0.08 }),
      exWell: new THREE.MeshStandardMaterial({ color: 0x0d121a, roughness: 0.94, metalness: 0.02 }),
      exFrame: new THREE.MeshStandardMaterial({ color: 0x242c37, roughness: 0.36, metalness: 0.80 }),
      exCanopy: new THREE.MeshStandardMaterial({ color: 0x94b4cc, roughness: 0.16, metalness: 0.28, transparent: true, opacity: 0.28, depthWrite: false }),
      exFascia: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0f172a, emissiveIntensity: 0.14, roughness: 0.45, metalness: 0.25 }),
      exSign: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.42 }),
      sigSteel: new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.40, metalness: 0.78 }),
      sigBox: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.35 }),
      sigGlowG,
      sigGlowR,
    },
    geos: {
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      unitPlane: new THREE.PlaneGeometry(1, 1),
      hipRoof: hipGeo,
      cwPlane: cwGeo,
      overpassPillar: new THREE.CylinderGeometry(0.18, 0.22, 1, 8),
      overpassRail: new THREE.BoxGeometry(0.08, 0.92, 1),
      catPole: new THREE.BoxGeometry(0.14, 3.6, 0.14),
      catArm: new THREE.BoxGeometry(1.4, 0.12, 0.12),
      okCap: new THREE.BoxGeometry(1.08, 0.14, 1.08),
      roofCap: new THREE.BoxGeometry(1.06, 0.22, 1.06),
      roofVent: new THREE.CylinderGeometry(0.24, 0.26, 0.36, 8),
      solar: new THREE.BoxGeometry(1, 0.12, 0.62),
      canopy: new THREE.BoxGeometry(0.95, 0.16, 1),
      canopyStrip: new THREE.BoxGeometry(0.10, 0.08, 0.92),
      beacon: new THREE.SphereGeometry(0.34, 6, 6),
      busPole: new THREE.BoxGeometry(0.09, 2.24, 0.09),
      busBack: new THREE.BoxGeometry(2.6, 1.72, 0.05),
      busRoof: new THREE.BoxGeometry(2.90, 0.08, 1.28),
      busLed: new THREE.BoxGeometry(2.35, 0.03, 0.18),
      busBitFrame: new THREE.BoxGeometry(0.50, 0.76, 0.08),
      busBit: new THREE.BoxGeometry(0.42, 0.66, 0.10),
      busBench: new THREE.BoxGeometry(1.75, 0.09, 0.44),
      busBenchLeg: new THREE.BoxGeometry(0.08, 0.38, 0.36),
      exSideWall: new THREE.BoxGeometry(0.22, 0.92, 3.25),
      exBackWall: new THREE.BoxGeometry(2.14, 0.92, 0.22),
      exWell: new THREE.BoxGeometry(1.72, 0.32, 2.86),
      exPole: new THREE.BoxGeometry(0.10, 2.34, 0.10),
      exRoof: new THREE.BoxGeometry(2.28, 0.08, 3.48),
      exHeader: new THREE.BoxGeometry(2.30, 0.24, 0.12),
      exSignPost: new THREE.BoxGeometry(0.08, 0.38, 0.08),
      exBadge: new THREE.CylinderGeometry(0.24, 0.24, 0.10, 12),
      sigPole: new THREE.CylinderGeometry(0.08, 0.11, 4.4, 8),
      sigArm: new THREE.BoxGeometry(0.09, 0.09, 3.1),
      sigHead: new THREE.BoxGeometry(1.15, 0.36, 0.28),
      sigLens: new THREE.SphereGeometry(0.11, 6, 6),
    },
  };
  return _sharedHDRes;
}

function createHDRoadTexture(kind = "brt_twoway") {
  if (_roadTexCache.has(kind)) return _roadTexCache.get(kind);
  if (typeof document === "undefined") return null;
  const w = kind.startsWith("brt") || kind.startsWith("arterial") ? 512 : 256;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  const base = kind === "pedestrian" ? "#8c867e" : kind === "local" ? "#434a54" : "#373e48";
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Multi-scale mineral aggregate grain (breaks plastic matte appearance)
  for (let i = 0; i < (kind === "pedestrian" ? 1200 : 3200); i++) {
    const gx = (i * 83 + ((i * 17) & 31)) % w;
    const gy = (i * 151 + ((i * 29) & 15)) % h;
    const v = kind === "pedestrian" ? 112 + (i % 44) : 32 + (i % 42);
    const sz = i % 7 === 0 ? 3 : 2;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},${i % 5 === 0 ? 0.42 : 0.24})`;
    ctx.fillRect(gx, gy, sz, sz);
  }

  // Worn rubber tire tracks + subtle shoulder gutter dust/AO + fine tar repair seams on asphalt roads
  if (kind !== "pedestrian") {
    const tracks = kind.startsWith("brt") || kind.startsWith("arterial")
      ? [0.16, 0.36, 0.64, 0.84]
      : [0.30, 0.70];
    for (const tx of tracks) {
      const grad = ctx.createLinearGradient(w * (tx - 0.06), 0, w * (tx + 0.06), 0);
      grad.addColorStop(0.0, "rgba(18, 22, 28, 0.0)");
      grad.addColorStop(0.5, "rgba(18, 22, 28, 0.22)");
      grad.addColorStop(1.0, "rgba(18, 22, 28, 0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(w * (tx - 0.06), 0, w * 0.12, h);
    }
    // Subtle curb gutter darkening along road edges
    const gL = ctx.createLinearGradient(0, 0, w * 0.08, 0);
    gL.addColorStop(0, "rgba(12, 16, 22, 0.38)");
    gL.addColorStop(1, "rgba(12, 16, 22, 0.0)");
    ctx.fillStyle = gL;
    ctx.fillRect(0, 0, w * 0.08, h);
    const gR = ctx.createLinearGradient(w, 0, w * 0.92, 0);
    gR.addColorStop(0, "rgba(12, 16, 22, 0.38)");
    gR.addColorStop(1, "rgba(12, 16, 22, 0.0)");
    ctx.fillStyle = gR;
    ctx.fillRect(w * 0.92, 0, w * 0.08, h);
    // Faint longitudinal tar crack seam
    ctx.strokeStyle = "rgba(16, 20, 26, 0.42)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.32, 0);
    ctx.lineTo(w * 0.315, h * 0.35);
    ctx.lineTo(w * 0.33, h * 0.72);
    ctx.lineTo(w * 0.32, h);
    ctx.stroke();
  }

  if (kind === "pedestrian") {
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  } else if (kind === "brt_oneway") {
    ctx.fillStyle = "#eab308";
    ctx.fillRect(4, 0, 5, h);
    ctx.fillStyle = "#5a6574";
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "rgba(218,224,232,0.84)";
    ctx.fillRect(13, 0, 4, h);
    ctx.fillRect(w - 14, 0, 4, h);
    ctx.fillStyle = "rgba(37,130,246,0.88)";
    ctx.fillRect(w * 0.14, 0, 6, h);
    ctx.fillStyle = "rgba(232,238,244,0.86)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.42 - 2, y, 5, 30);
      ctx.fillRect(w * 0.70 - 2, y, 5, 30);
    }
  } else if (kind === "brt_twoway") {
    ctx.fillStyle = "#5a6574";
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "rgba(218,224,232,0.84)";
    ctx.fillRect(12, 0, 4, h);
    ctx.fillRect(w - 16, 0, 4, h);
    ctx.fillStyle = "rgba(37,130,246,0.88)";
    ctx.fillRect(w * 0.85, 0, 6, h);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(w * 0.5 - 7, 0, 4, h);
    ctx.fillRect(w * 0.5 + 3, 0, 4, h);
    ctx.fillStyle = "rgba(232,238,244,0.85)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.25 - 2, y, 5, 30);
      ctx.fillRect(w * 0.72 - 2, y, 5, 30);
    }
  } else if (kind === "arterial_oneway") {
    ctx.fillStyle = "rgba(218,224,232,0.82)";
    ctx.fillRect(4, 0, 4, h);
    ctx.fillStyle = "#5a6574";
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "rgba(218,224,232,0.82)";
    ctx.fillRect(w - 14, 0, 4, h);
    ctx.fillStyle = "rgba(232,238,244,0.84)";
    for (let y = 14; y < h; y += 64) ctx.fillRect(w * 0.5 - 2, y, 5, 30);
  } else if (kind === "arterial_twoway") {
    ctx.fillStyle = "#5a6574";
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(w * 0.5 - 7, 0, 4, h);
    ctx.fillRect(w * 0.5 + 3, 0, 4, h);
    ctx.fillStyle = "rgba(232,238,244,0.78)";
    for (let y = 16; y < h; y += 64) {
      ctx.fillRect(w * 0.26 - 2, y, 4, 28);
      ctx.fillRect(w * 0.74 - 2, y, 4, 28);
    }
  } else if (kind === "collector") {
    ctx.fillStyle = "#4b5563";
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "rgba(234,179,8,0.68)";
    for (let y = 18; y < h; y += 64) ctx.fillRect(w * 0.5 - 2, y, 5, 30);
  } else {
    ctx.fillStyle = "#3f4754";
    ctx.fillRect(0, 0, 5, h);
    ctx.fillRect(w - 5, 0, 5, h);
  }

  // Subtle asphalt wear speckles over thermoplastic markings so paint sits physically IN the tarmac
  if (kind !== "pedestrian") {
    for (let i = 0; i < 420; i++) {
      const sx = (i * 131 + 19) % w;
      const sy = (i * 97 + 7) % h;
      ctx.fillStyle = "rgba(42, 48, 56, 0.36)";
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  _roadTexCache.set(kind, tex);
  return tex;
}

function getSharedPlazaTex() {
  if (_plazaTexCache) return _plazaTexCache;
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
  _plazaTexCache = t;
  return t;
}

function getSharedCrosswalkTex() {
  if (_cwTexCache) return _cwTexCache;
  if (typeof document === "undefined") return null;
  const cwC = document.createElement("canvas");
  cwC.width = 128;
  cwC.height = 64;
  const cctx = cwC.getContext("2d");
  cctx.fillStyle = "rgba(238,242,247,0.88)";
  for (let x = 6; x < 122; x += 14) cctx.fillRect(x, 8, 8, 48);
  // Tire-wear scuff streaks across zebra stripes so crosswalks integrate physically with asphalt
  cctx.globalCompositeOperation = "destination-out";
  for (const wy of [22, 42]) {
    const wg = cctx.createLinearGradient(0, wy - 7, 0, wy + 7);
    wg.addColorStop(0.0, "rgba(0,0,0,0)");
    wg.addColorStop(0.5, "rgba(0,0,0,0.28)");
    wg.addColorStop(1.0, "rgba(0,0,0,0)");
    cctx.fillStyle = wg;
    cctx.fillRect(0, wy - 7, 128, 14);
  }
  for (let i = 0; i < 140; i++) {
    cctx.fillStyle = "rgba(0,0,0,0.22)";
    cctx.fillRect((i * 29 + 5) % 128, 8 + ((i * 19) % 48), 2, 2);
  }
  cctx.globalCompositeOperation = "source-over";
  const t = new THREE.CanvasTexture(cwC);
  t.colorSpace = THREE.SRGBColorSpace;
  _cwTexCache = t;
  return t;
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

// Per-district Korean civic signs, avenue markers & neon alleyway signboards
const DISTRICT_SIGN_PRESETS = {
  yeongdeungpo: {
    signs: [
      ["TIMES SQUARE", "타임스퀘어 · 신세계", -1685, 5.4, 206, 9.6, 2.2, -0.36, { bg: "#0f172a", border: "#38bdf8", accent: "#7dd3fc" }],
      ["SHINSEGAE 신세계", "리빙관 · 패션관", -1666, 9.0, 199, 8.2, 1.9, -0.36, { bg: "#4a1118", border: "#eab308", accent: "#fde047" }],
      ["LOTTE 롯데백화점", "영등포점 · 민자역사", -1640, 10.6, 222, 9.6, 2.1, 0.47, { bg: "#7f1d1d", border: "#f8fafc", accent: "#fecaca" }],
      ["영등포역", "경부선 · 수도권 1호선", -1626, 9.8, 217, 7.6, 1.8, 0.47, { bg: "#0052A4", border: "#f8fafc", accent: "#93c5fd" }],
      ["영등포전통시장", "TRADITIONAL MARKET", -1655, 6.2, 136, 6.4, 1.6, 0.25, { bg: "#7c2d12", border: "#facc15", accent: "#fde68a" }],
      ["경인로", "↑ 신도림  |  → 영등포로터리·서울교", -1634, 5.2, 206, 7.2, 1.65, 1.18, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
      ["영등포로터리", "↑ 여의도(서울교) | ← 영등포역", -1556, 5.4, 165, 7.8, 1.75, 0.45, { bg: "#0c4a6e", border: "#f8fafc", accent: "#bae6fd" }],
      ["영중로", "영등포시장역 · 당산 방면", -1662, 5.0, 178, 6.0, 1.45, 0.38, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["먹자골목", "#be123c", -1659, 174], ["커피·카페", "#0f766e", -1665, 160],
      ["치킨·호프", "#b45309", -1671, 145], ["영등포시장", "#9a3412", -1675, 128],
      ["약국·병원", "#1d4ed8", -1648, 193], ["편의점24", "#047857", -1618, 192],
      ["문래창작", "#6d28d9", -1832, 164], ["베이커리", "#9f1239", -1636, 152],
    ],
    plazas: [
      [[-1726, 178], [-1654, 180], [-1649, 210], [-1722, 224]],
      [[-1656, 211], [-1608, 198], [-1599, 222], [-1648, 232]],
    ],
    landmarkRegex: /페어필드|토요코인|호텔 GMS|소방서|CM병원|영등포구청|영등포경찰서|세미콜론|위더스|현대프라자|영등포유통상가/,
  },
  gangnam_yeoksam: {
    signs: [
      ["강남역 사거리", "테헤란로 · 강남대로", 487, 6.4, 608, 8.6, 2.0, -0.36, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
      ["역삼 · GFC", "강남파이낸스센터", 644, 6.2, 548, 7.6, 1.8, -0.36, { bg: "#0c4a6e", border: "#38bdf8", accent: "#bae6fd" }],
      ["신논현 · 교보타워", "9호선 · 신분당선", 443, 5.8, 492, 7.2, 1.7, 0.28, { bg: "#b91c1c", border: "#f8fafc", accent: "#fecaca" }],
      ["선릉 테크밸리", "2호선 · 수인분당선", 863, 6.0, 466, 7.4, 1.75, -0.36, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
    ],
    neons: [
      ["강남먹자", "#be123c", 464, 646], ["성형·피부", "#0369a1", 514, 640],
      ["카페거리", "#0f766e", 538, 604], ["테헤란빌딩", "#1e3a8a", 602, 588],
      ["이자카야", "#9a3412", 472, 594], ["스타트업", "#6d28d9", 688, 560],
    ],
    plazas: [
      [[474, 608], [506, 608], [506, 634], [474, 634]], // 강남스퀘어 광장
    ],
  },
  gangnam_apgujeong_cheongdam: {
    signs: [
      ["신사 가로수길", "도산대로 · 카페·패션", 401, 5.8, 134, 7.8, 1.8, 0.12, { bg: "#78350f", border: "#facc15", accent: "#fde68a" }],
      ["압구정 · 갤러리아", "로데오거리 · 명품관", 710, 6.4, -22, 8.4, 1.9, -0.18, { bg: "#4a044e", border: "#f472b6", accent: "#fbcfe8" }],
      ["청담 명품거리", "영동대교 남단 · 도산", 835, 6.0, 48, 8.0, 1.85, -0.2, { bg: "#0f172a", border: "#facc15", accent: "#fde047" }],
      ["선정릉", "유네스코 세계유산 왕릉", 863, 5.8, 355, 7.6, 1.8, 0, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["가로수길", "#b45309", 408, 108], ["압구정로데오", "#be123c", 726, -18],
      ["청담부티크", "#78350f", 846, 26], ["도산카페", "#0f766e", 622, 46],
      ["논현라운지", "#6d28d9", 442, 268],
    ],
  },
  banpo_seocho_express: {
    signs: [
      ["반포 세빛섬", "달빛무지개분수 · 한강공원", -86, 6.2, 344, 8.8, 1.95, 0.12, { bg: "#0c4a6e", border: "#38bdf8", accent: "#bae6fd" }],
      ["고속터미널", "센트럴시티 · 3·7·9호선", 86, 6.4, 452, 8.4, 1.9, 0.08, { bg: "#7c2d12", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["세빛섬", "#0369a1", -72, 336], ["고투몰", "#be123c", 96, 482],
      ["서래마을", "#9a3412", -66, 568], ["법조타운", "#1e3a8a", 184, 682],
    ],
    plazas: [
      [[66, 452], [108, 452], [108, 488], [66, 488]],
    ],
  },
  yangjae_dogok_arts: {
    signs: [
      ["예술의전당", "오페라하우스 · 세계음악분수", 208, 6.4, 1034, 8.8, 1.95, 0, { bg: "#581c87", border: "#facc15", accent: "#fde68a" }],
      ["도곡 타워팰리스", "양재천 · 대치동", 948, 6.4, 812, 8.2, 1.9, -0.15, { bg: "#0f172a", border: "#38bdf8", accent: "#bae6fd" }],
      ["양재역 · 시민의숲", "강남대로 남단 · 신분당선", 611, 6.0, 912, 8.0, 1.85, 0.1, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["오페라극장", "#6d28d9", 224, 1072], ["양재카페", "#0f766e", 596, 940],
      ["도곡타워", "#1e3a8a", 928, 846], ["대치학원가", "#0369a1", 982, 796],
    ],
  },
  coex_jamsil: {
    signs: [
      ["COEX · 무역센터", "삼성역 · K-POP 스퀘어", 1072, 6.8, 376, 9.2, 2.1, -0.32, { bg: "#0f172a", border: "#38bdf8", accent: "#7dd3fc" }],
      ["잠실 · 롯데월드타워", "123F · 555m · 석촌호수", 1748, 7.2, 276, 9.4, 2.1, -0.18, { bg: "#7f1d1d", border: "#facc15", accent: "#fde047" }],
      ["올림픽주경기장", "잠실종합운동장 · 2호선", 1286, 6.5, 316, 8.2, 1.9, 0.1, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["코엑스몰", "#0369a1", 1054, 366], ["송리단길", "#be123c", 1848, 344],
      ["석촌카페", "#0f766e", 1764, 344], ["잠실새내", "#b45309", 1495, 336],
      ["스포츠타운", "#047857", 1316, 318], ["면세·명품", "#78350f", 1782, 310],
    ],
  },
  yeouido_noryangjin: {
    signs: [
      ["여의도 금융지구", "IFC · 파크원 · 더현대", -1322, 6.5, 86, 8.4, 1.95, 0.12, { bg: "#0c4a6e", border: "#38bdf8", accent: "#bae6fd" }],
      ["국회의사당", "NATIONAL ASSEMBLY", -1440, 6.2, -18, 7.6, 1.8, 0, { bg: "#115e59", border: "#f8fafc", accent: "#99f6e4" }],
      ["노량진 수산시장", "NORYANGJIN FISH MARKET", -1042, 6.2, 250, 8.2, 1.85, 0.1, { bg: "#0052A4", border: "#38bdf8", accent: "#bae6fd" }],
    ],
    neons: [
      ["증권가", "#1e3a8a", -1356, 78], ["여의도카페", "#0f766e", -1288, 68],
      ["컵밥거리", "#b45309", -1012, 276], ["수산직판", "#0369a1", -1072, 256],
      ["63전망대", "#854d0e", -1076, 146], ["한강라면", "#be123c", -1188, -10],
    ],
  },
  jongno_gwanghwamun: {
    signs: [
      ["광화문광장", "경복궁 · 월대 · 세종대로", -406, 6.2, -1042, 8.2, 1.9, 0, { bg: "#78350f", border: "#facc15", accent: "#fde68a" }],
      ["종로 · 보신각", "종각역 · 청계천", -294, 5.8, -982, 7.4, 1.75, 0, { bg: "#0052A4", border: "#f8fafc", accent: "#93c5fd" }],
      ["동대문 · DDP", "흥인지문 · 디자인플라자", 164, 6.0, -922, 8.0, 1.85, -0.15, { bg: "#334155", border: "#38bdf8", accent: "#bae6fd" }],
      ["인사동 · 익선동", "쌈지길 · 한옥카페거리", -228, 5.8, -1056, 7.6, 1.8, 0, { bg: "#7c2d12", border: "#facc15", accent: "#fde68a" }],
      ["명동성당 · 명동", "고딕 첨탑 · 쇼핑거리", -224, 6.0, -808, 7.6, 1.8, 0.1, { bg: "#881337", border: "#f8fafc", accent: "#fecdd3" }],
    ],
    neons: [
      ["북촌한옥", "#7c2d12", -286, -1212], ["익선동", "#9f1239", -196, -1034],
      ["을지로노가리", "#b45309", -158, -882], ["광장시장", "#9a3412", 26, -1014],
      ["동대문패션", "#6d28d9", 136, -942], ["명동쇼핑", "#be123c", -306, -792],
      ["세운상가", "#b45309", -92, -928], ["서촌통인", "#0f766e", -530, -1202],
    ],
    plazas: [
      [[-424, -1088], [-392, -1088], [-392, -1006], [-424, -1006]], // 광화문광장 화강암 축
      [[-408, -894], [-372, -894], [-372, -864], [-408, -864]],     // 서울광장
    ],
  },
  jongno_bukchon_cheongwadae: {
    signs: [
      ["청와대 · 녹지원", "북악산 · 경복궁 북문", -445, 6.4, -1320, 8.4, 1.9, 0, { bg: "#1e3a8a", border: "#f8fafc", accent: "#bae6fd" }],
      ["북촌 · 삼청동", "한옥마을 · 갤러리거리", -290, 5.8, -1272, 7.8, 1.8, 0, { bg: "#78350f", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["삼청카페", "#0f766e", -342, -1296], ["북촌전망", "#7c2d12", -278, -1262],
      ["혜화연극", "#6d28d9", 62, -1268],
    ],
  },
  jongno_dongdaemun_wangsimni: {
    signs: [
      ["왕십리 · 한양대", "2·5호선 · 경의중앙 · 수인분당", 656, 6.2, -764, 8.6, 1.9, -0.25, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
      ["신당 · 동대문", "신당동 떡볶이타운", 350, 5.8, -864, 7.6, 1.8, 0, { bg: "#9a3412", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["신당떡볶이", "#be123c", 362, -892], ["왕십리광장", "#0369a1", 672, -792],
      ["한양대거리", "#1e3a8a", 764, -672],
    ],
  },
  seongsu_konkuk: {
    signs: [
      ["성수 카페거리", "서울숲 · 연무장길 · 디올 성수", 986, 5.8, -420, 8.4, 1.9, -0.35, { bg: "#7c2d12", border: "#f8fafc", accent: "#fed7aa" }],
      ["서울숲 · 거울연못", "생태숲 · 언더스탠드에비뉴", 698, 6.0, -420, 8.2, 1.85, 0.15, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
      ["건대입구", "맛의거리 · 커먼그라운드", 1236, 5.8, -328, 7.8, 1.8, -0.35, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
    ],
    neons: [
      ["성수팝업", "#be123c", 956, -408], ["베이커리", "#9a3412", 996, -384],
      ["수제화거리", "#78350f", 928, -432], ["대림창고", "#9a3412", 1002, -356],
      ["건대양꼬치", "#b91c1c", 1218, -296], ["로스터리", "#0f766e", 844, -448],
      ["편집숍", "#4338ca", 1028, -396], ["응봉야경", "#b45309", 536, -482],
    ],
    plazas: [
      [[948, -412], [1012, -412], [1012, -346], [948, -346]], // 성수 연무장광장
    ],
  },
  seongsu_ttukseom_gangbyeon: {
    signs: [
      ["뚝섬한강공원", "자벌레(서울생각마루) · 음악분수", 1188, 6.2, -92, 8.8, 1.95, 0.2, { bg: "#0c4a6e", border: "#38bdf8", accent: "#bae6fd" }],
    ],
    neons: [
      ["자벌레전망", "#0369a1", 1168, -112], ["뚝섬분수", "#0f766e", 1232, -82],
      ["한강수영장", "#0284c7", 1258, -64],
    ],
  },
  guui_gangbyeon_childrenpark: {
    signs: [
      ["강변 테크노마트", "동서울터미널 · 2호선 고가", 1662, 6.2, -206, 8.4, 1.9, 0.08, { bg: "#1e3a8a", border: "#38bdf8", accent: "#bae6fd" }],
      ["어린이대공원", "능동 · 광진구 녹지", 1488, 6.0, -496, 8.0, 1.85, 0, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["테크노마트", "#1d4ed8", 1684, -226], ["구의먹자", "#b45309", 1546, -264],
      ["어린이공원", "#047857", 1468, -512],
    ],
  },
  hongdae_sinchon: {
    signs: [
      ["홍대입구", "걷고싶은거리 · 연남동", -1346, 5.8, -668, 7.6, 1.8, 0.25, { bg: "#6d28d9", border: "#f472b6", accent: "#fbcfe8" }],
      ["신촌 · 연세로", "이화여대 · 신촌역", -1112, 5.8, -636, 7.4, 1.75, 0.15, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
    ],
    neons: [
      ["버스킹존", "#db2777", -1366, -654], ["연트럴파크", "#0f766e", -1382, -718],
      ["홍대클럽", "#4c1d95", -1322, -636], ["신촌포차", "#b45309", -1126, -668],
      ["합정카페", "#0369a1", -1488, -544], ["이대패션", "#be123c", -962, -664],
    ],
  },
  yongsan_namsan: {
    signs: [
      ["용산역 · 아이파크", "KTX · 1호선 · 경의중앙", -608, 6.0, -98, 7.8, 1.85, 0.12, { bg: "#0052A4", border: "#f8fafc", accent: "#93c5fd" }],
      ["이태원 · 한남", "경리단길 · 해방촌", -142, 5.6, -372, 7.2, 1.75, -0.2, { bg: "#7c2d12", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["용리단길", "#be123c", -566, -158], ["경리단", "#0f766e", -232, -396],
      ["이태원펍", "#b45309", -104, -366], ["해방촌", "#4338ca", -274, -448],
    ],
  },
  sindorim_sadang: {
    signs: [
      ["사당역 환승", "2·4호선 · 동작대로", -346, 5.8, 1082, 7.4, 1.75, 0, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
      ["서울대입구", "샤로수길 · 관악구", -832, 5.8, 982, 7.4, 1.75, 0.15, { bg: "#1e3a8a", border: "#38bdf8", accent: "#bae6fd" }],
      ["신림역", "순대타운 · 도림천", -1236, 5.8, 916, 7.0, 1.7, 0.15, { bg: "#00A84D", border: "#f8fafc", accent: "#bbf7d0" }],
    ],
    neons: [
      ["샤로수길", "#be123c", -812, 1006], ["사당먹자", "#b45309", -328, 1074],
      ["신림순대", "#9a3412", -1218, 938], ["봉천시장", "#0f766e", -1028, 956],
    ],
  },
  sindorim_guro: {
    signs: [
      ["신도림 · 디큐브", "1·2호선 환승", -1918, 6.0, 366, 7.6, 1.8, 0.25, { bg: "#0052A4", border: "#38bdf8", accent: "#bae6fd" }],
      ["구로디지털단지", "G밸리 IT 밸리", -1748, 5.8, 882, 7.6, 1.8, 0.2, { bg: "#0c4a6e", border: "#f8fafc", accent: "#bae6fd" }],
    ],
    neons: [
      ["테크노마트", "#1d4ed8", -1904, 412], ["대림차이나", "#b91c1c", -1852, 718],
      ["IT타워", "#0f766e", -1772, 654], ["거리공원", "#047857", -1822, 548],
    ],
  },
  gangseo_mokdong_west: {
    signs: [
      ["강서 · 목동 하이페리온", "SBS · 오목교 · 마곡 관문", -2165, 6.4, -18, 8.6, 1.9, 0.15, { bg: "#0c4a6e", border: "#38bdf8", accent: "#bae6fd" }],
      ["강서 마곡 서울식물원", "공항대로 · 김포공항 방면", -2135, 6.2, -395, 8.4, 1.9, 0.1, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
    ],
    neons: [
      ["목동SBS", "#ea580c", -2175, -52], ["오목교카페", "#0f766e", -2062, -12],
      ["마곡식물원", "#047857", -2148, -445], ["염창한강", "#0369a1", -2120, -320],
    ],
  },
  sangam_dmc_worldcup: {
    signs: [
      ["상암 월드컵경기장", "DMC 미디어시티 · 하늘공원", -1800, 6.6, -905, 8.8, 1.95, 0.22, { bg: "#9a3412", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["상암DMC", "#1e3a8a", -1920, -1140], ["망원시장", "#be123c", -1690, -640],
      ["하늘공원", "#047857", -1980, -880],
    ],
  },
  nowon_jungnang_cheongnyangni: {
    signs: [
      ["노원 · 태릉 · 화랑대", "경춘선 숲길 · 공릉", 1320, 6.2, -2025, 8.4, 1.9, 0, { bg: "#065f46", border: "#f8fafc", accent: "#a7f3d0" }],
      ["청량리 · 경희대 · 중랑", "평화의전당 · 상봉", 940, 6.2, -1520, 8.4, 1.9, 0, { bg: "#581c87", border: "#facc15", accent: "#fde68a" }],
    ],
    neons: [
      ["경춘선숲길", "#047857", 1310, -2040], ["경희대거리", "#6d28d9", 955, -1580],
      ["상봉터미널", "#0369a1", 1500, -1540],
    ],
  },
  gangdong_cheonho_olympic: {
    signs: [
      ["강동 천호 · 광진교", "천호대로 · 암사 · 풍납", 2160, 6.4, -255, 8.4, 1.9, 0.12, { bg: "#881337", border: "#facc15", accent: "#fecdd3" }],
    ],
    neons: [
      ["천호로데오", "#be123c", 2170, -295], ["암사유적", "#065f46", 2220, -520],
      ["광나루한강", "#0369a1", 1960, -340],
    ],
  },
};

function lineColorFromTag(tag = "") {
  const s = String(tag);
  if (/신분당/.test(s)) return 0xd4003b;
  if (/1/.test(s)) return 0x0052a4;
  if (/2/.test(s)) return 0x00a84d;
  if (/3/.test(s)) return 0xef7c1c;
  if (/4/.test(s)) return 0x00a5de;
  if (/5/.test(s)) return 0x996cac;
  if (/6/.test(s)) return 0xcd7c2f;
  if (/7/.test(s)) return 0x747f00;
  if (/8/.test(s)) return 0xe6186c;
  if (/9/.test(s)) return 0xbdb092;
  return 0x0052a4;
}

/**
 * Generic 1:1 Real-Geography HD District Builder used for Yeongdeungpo AND all 9
 * additional Seoul districts. Built on the shared SeoulRoadGeometry engine so every
 * road is miter/bevel twist-free, slope-conforming, and deduplicated against the
 * 17 unified Han River / Saetgang bridges.
 */
export function buildSeoulHDDistrict(parentGroup, terrain, hdData, nightGlowMats = [], options = {}) {
  if (!hdData || !Array.isArray(hdData.buildings) || !Array.isArray(hdData.roads)) {
    return {
      colliders: [],
      buildings: [],
      interactiveSpots: [],
      readyPromise: Promise.resolve({ loaded: 0, total: 0 }),
      stats: { active: false, buildings: 0, roads: 0 },
    };
  }

  const districtId = hdData.district || options.districtId || "yeongdeungpo";
  const isYDP = districtId === "yeongdeungpo";
  const bounds = hdData.bounds || SEOUL_HD_DISTRICTS.find((d) => d.id === districtId)?.bounds || YEONGDEUNGPO_HD_BOUNDS;
  const preset = DISTRICT_SIGN_PRESETS[districtId] || null;

  // Replace previous group if re-mounted
  const prev = _activeDistricts.get(districtId);
  if (prev?.group?.parent) {
    prev.group.parent.remove(prev.group);
  }

  const group = new THREE.Group();
  group.name = `SeoulHD_${districtId}`;
  group.userData.isDynamic = true;
  parentGroup.add(group);

  // Close-range street details group (culled beyond 340m & hidden in planar water reflections!)
  const detailGroup = new THREE.Group();
  detailGroup.name = `HD_${districtId}_Details`;
  detailGroup.userData.isDynamic = true;
  group.add(detailGroup);

  const shadowMeshes = [];
  const shared = getSharedHDResources(nightGlowMats);
  const SM = shared.mats;
  const SG = shared.geos;

  const waterLevel = terrain?.waterLevel ?? -0.8;
  const rawGroundH = (x, z) => (terrain ? terrain.getHeightAt(x, z) : 0);
  const gy = (x, z) => (terrain ? Math.max(waterLevel + 0.14, terrain.getHeightAt(x, z)) : 0);
  const resolvedBridges = terrain?.getResolvedBridges?.() || [];
  const colliders = [];
  const interactiveSpots = [];
  const dummy = new THREE.Object3D();

  // The shared terrain spans district boundaries. Paving is limited to mapped streets and plazas.
  // 1. Real OSM Parks & Green Plazas
  const parkGeos = [];
  for (const p of hdData.parks || []) {
    if (sampleSeoulRiverCarve(p.cx, p.cz) < -0.1) continue;
    const g = buildFlatPolygonGeo(p.pts, gy(p.cx, p.cz) + 0.09);
    if (g) parkGeos.push(g);
  }
  if (parkGeos.length) {
    const merged = mergeGeometries(parkGeos, false);
    for (const g of parkGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(merged, SM.park);
      m.receiveShadow = true;
      m.name = `HD_${districtId}_Parks`;
      group.add(m);
    }
  }

  // Granite Pedestrian Plazas (preset per district)
  if (preset?.plazas?.length) {
    const plazaGeos = preset.plazas.map((pts) => {
      const g = buildFlatPolygonGeo(pts, gy(pts[0][0], pts[0][1]) + 0.11);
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
        const m = new THREE.Mesh(pm, SM.plaza);
        m.receiveShadow = true;
        m.name = `HD_${districtId}_Plazas`;
        group.add(m);
      }
    }
  }

  // 2. Real OSM 5-Tier Road Network (stitched + miter/bevel twist-free + slope-conforming + bridge deduplication!)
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
  const roadDecks = [];
  const overpassPillars = [];
  const overpassRails = [];
  const stationRoutes = getStationRoutes(hdData);
  const stationWayIds = new Set(stationRoutes.flatMap((route) => route.ways));
  const plazaId = { jongno_gwanghwamun: 782906487, yongsan_namsan: 926264165 }[districtId];
  const stationSquare = plazaId ? hdData.roads.find((road) => Number(road.id) === plazaId) : null;

  const filteredRawRoads = [];
  for (const original of hdData.roads) {
    if (original === stationSquare || stationWayIds.has(Number(original.id))) continue;
    const r = refineStationStreet(original, districtId);
    if (
      isYDP &&
      (r.cls === "service" || r.tier === "local") &&
      r.pts.some(([px, pz]) => px >= -1648 && px <= -1612 && pz >= 220 && pz <= 244)
    ) {
      continue;
    }
    if (!r.bridge && r.tier !== "overpass") {
      for (const pts of splitStreetOnDryLand(r.pts, sampleSeoulRiverCarve)) {
        filteredRawRoads.push({ ...r, pts, isBridge: false });
      }
      continue;
    }
    // Skip OSM elevated pedestrian/bike overpasses (`tier === "overpass"`) that are actually
    // Han River bridge sidewalks, bridge approach walkways, or Seokchon Lake spans — our 18 primary
    // bridges already include sidewalks & guardrails, so leaving OSM `footway+bridge` overpasses
    // creates floating white glass-railed ribbons hovering over the river!
    if (r.tier === "overpass") {
      const touchesRiverWater = r.pts.some(([px, pz]) => sampleSeoulRiverCarve(px, pz) < -0.45);
      const nearSeokchon = r.pts.some(([px, pz]) => Math.hypot((px - 1806) * 0.72, pz - 378) < 58);
      if (
        touchesRiverWater ||
        nearSeokchon ||
        isSegmentCoveredByMajorBridge(r.pts, resolvedBridges, 24.0, 14.0) ||
        isWaterBridgeRedundantWithMajor(r.pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 90, endPad: 42 }) ||
        isStrayDeepRiverBridge(r.pts, sampleSeoulRiverCarve)
      ) {
        continue;
      }
    }
    // Skip OSM bridge segments overlapping, parallel to any of the 17 primary bridges,
    // floating as stray viaducts across deep carved Han River water, or truncated short stubs!
    if (r.bridge && r.tier !== "overpass") {
      let bridgeLen = 0;
      let deepRiverPts = 0;
      for (let pi = 0; pi < r.pts.length; pi++) {
        if (pi < r.pts.length - 1) {
          bridgeLen += Math.hypot(r.pts[pi + 1][0] - r.pts[pi][0], r.pts[pi + 1][1] - r.pts[pi][1]);
        }
        if (sampleSeoulRiverCarve(r.pts[pi][0], r.pts[pi][1]) < -0.55) deepRiverPts++;
      }
      const nearSeokchon = r.pts.some(([px, pz]) => Math.hypot((px - 1806) * 0.72, pz - 378) < 58);
      const crossesDeepHanRiver = deepRiverPts >= Math.max(2, Math.ceil(r.pts.length * 0.22));
      if (
        bridgeLen < 1.8 ||
        nearSeokchon ||
        crossesDeepHanRiver ||
        isWaterBridgeRedundantWithMajor(r.pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 20, endPad: 6 }) ||
        isStrayDeepRiverBridge(r.pts, sampleSeoulRiverCarve)
      ) {
        continue;
      }
    }
    filteredRawRoads.push({ ...r, isBridge: Boolean(r.bridge) });
  }
  const stitchedRoads = stitchRoadPolylines(filteredRawRoads, { tol: 0.65, minDot: 0.35 });
  const streetIndex = buildStreetIndex(stitchedRoads);

  const exactGy = (x, z) => {
    if (!terrain) return 0;
    const base = typeof terrain.getExactSurfaceHeightAt === "function" ? terrain.getExactSurfaceHeightAt(x, z) : terrain.getHeightAt(x, z);
    return Math.max(waterLevel + 0.14, base);
  };
  if (stationSquare) {
    const square = buildFlatPolygonGeo(stationSquare.pts, 0);
    if (square) {
      const position = square.attributes.position;
      const uv = square.attributes.uv;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), z = position.getZ(i);
        position.setY(i, exactGy(x, z) + 0.105);
        uv.setXY(i, x * 0.32, z * 0.32);
      }
      square.computeVertexNormals();
      const mesh = new THREE.Mesh(square, SM.plaza);
      mesh.name = plazaId === 782906487 ? "SeoulStationSquare" : "YongsanStationSquare";
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  for (let rIdx = 0; rIdx < stitchedRoads.length; rIdx++) {
    const r = stitchedRoads[rIdx];
    let key = "local";
    let yOff = 0.145;
    if (r.tier === "overpass") { key = "overpass"; }
    else if (r.tier === "pedestrian" || (districtId === "jongno_gwanghwamun" && r.name === "서순라길")) {
      key = "pedestrian"; yOff = 0.145;
    }
    else if (isStreetLink(r)) { key = "arterial_oneway"; yOff = 0.198; }
    else if (r.tier === "brt_arterial") { key = r.oneway ? "brt_oneway" : "brt_twoway"; yOff = 0.218; }
    else if (r.tier === "arterial") { key = r.oneway ? "arterial_oneway" : "arterial_twoway"; yOff = 0.198; }
    else if (r.tier === "collector") { key = "collector"; yOff = 0.175; }

    const gradeCandidate = r.isBridge || r.tier === "overpass" || isStreetLink(r);
    const pts = subdividePolylineForTerrain(r.pts, 3.5, (ax, az, bx, bz) => {
      const ha = rawGroundH(ax, az);
      const hb = rawGroundH(bx, bz);
      const dist = Math.hypot(bx - ax, bz - az) || 1;
      return gradeCandidate || Math.abs(ha - hb) / dist > 0.035 || ha > 1.2 || hb > 1.2;
    });
    const halfW = roadHalfWidth(r);
    const isSloped = pts.some(([px, pz]) => rawGroundH(px, pz) > 1.2);
    const heights = gradeCandidate ? resolveStreetGrade(r, pts, exactGy, resolvedBridges) : null;

    const rg = buildCleanRoadRibbonGeo(pts, halfW, {
      elevFn: heights ? (_x, _z, i) => heights[i] : null,
      groundHFn: isSloped ? exactGy : gy,
      yOff: heights ? 0 : isSloped ? 0.15 : yOff,
      uvScale: r.tier === "local" ? 0.18 : 0.12,
      maxMiter: 1.6,
      addSkirt: isSloped || r.tier === "overpass",
      skirtDepth: r.tier === "overpass" ? 0.35 : 0.45,
      isBridge: Boolean(heights),
      bridgeThickness: 0.48,
    });
    if (rg) roadBuckets[key].push(rg);
    if (rg && heights) roadDecks.push(...collectStreetDeck(pts, heights, halfW, key === "overpass"));

    // Collect steel support pillars & translucent glass railings for elevated pedestrian overpasses
    if (key === "overpass" && heights && pts.length >= 2) {
      let acc = 0;
      const pushPillar = (i) => {
        const [x, z] = pts[i];
        const base = gy(x, z);
        if (heights[i] - base > 0.95 && streetIndex.clearance(x, z) > 0.72) {
          overpassPillars.push({ x, base, top: heights[i] - 0.32, z });
        }
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.3) continue;
        acc += segLen;
        if (acc >= 18) {
          pushPillar(i + 1);
          acc = 0;
        }
        const rx = (-dz / segLen) * (halfW - 0.06);
        const rz = (dx / segLen) * (halfW - 0.06);
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        const my = (heights[i] + heights[i + 1]) * 0.5 + 0.43;
        const ry = Math.atan2(dx, dz);
        overpassRails.push({ x: mx - rx, y: my, z: mz - rz, len: segLen + 0.15, ry });
        overpassRails.push({ x: mx + rx, y: my, z: mz + rz, len: segLen + 0.15, ry });
      }
    }

    if (!heights && !isStreetLink(r) && !["motorway", "trunk"].includes(r.cls)
      && (r.tier === "brt_arterial" || r.tier === "arterial" || r.tier === "collector" || r.cls === "residential")) {
      const walkPts = subdividePolylineForTerrain(pts, 3.8, () => true);
      curbGeos.push(...buildRoadsideWalkways(r, walkPts, halfW, r.tier === "collector" || r.cls === "residential" ? 0.44 : 0.62, exactGy, streetIndex));
    }
  }
  if (stationRoutes.length) {
    const railIndex = buildStreetIndex((hdData.railways || []).map(({ pts }) => ({ pts, w: 1.6 })));
    roadDecks.push(...mountStationRoutes(group, stationRoutes, exactGy, streetIndex, railIndex, SM));
  }
  terrain?.registerExternalDeckSegments?.(roadDecks, districtId);

  // Slender steel support pillars & translucent glass railings for HD overpasses (close-range detailGroup)
  if (overpassPillars.length) {
    const pInst = new THREE.InstancedMesh(SG.overpassPillar, SM.overpassPillar, overpassPillars.length);
    overpassPillars.forEach((p, idx) => {
      const h = Math.max(0.8, p.top - p.base + 0.35);
      dummy.position.set(p.x, p.base + h * 0.5 - 0.35, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      pInst.setMatrixAt(idx, dummy.matrix);
    });
    pInst.instanceMatrix.needsUpdate = true;
    pInst.name = `HD_${districtId}_OverpassPillars`;
    detailGroup.add(pInst);
  }
  if (overpassRails.length) {
    const rInst = new THREE.InstancedMesh(SG.overpassRail, SM.overpassRail, overpassRails.length);
    overpassRails.forEach((rl, idx) => {
      dummy.position.set(rl.x, rl.y, rl.z);
      dummy.rotation.set(0, rl.ry, 0);
      dummy.scale.set(1, 1, rl.len);
      dummy.updateMatrix();
      rInst.setMatrixAt(idx, dummy.matrix);
    });
    rInst.instanceMatrix.needsUpdate = true;
    rInst.name = `HD_${districtId}_OverpassRails`;
    detailGroup.add(rInst);
  }

  if (curbGeos.length) {
    const cm = mergeGeometries(curbGeos, false);
    for (const g of curbGeos) g.dispose();
    if (cm) {
      const m = new THREE.Mesh(cm, SM.curb);
      m.name = `HD_${districtId}_Sidewalks`;
      m.receiveShadow = true;
      group.add(m);
    }
  }

  const orderMap = [
    ["local", 0],
    ["pedestrian", 0],
    ["collector", 1],
    ["arterial_twoway", 1],
    ["arterial_oneway", 1],
    ["brt_twoway", 2],
    ["brt_oneway", 2],
    ["overpass", 4],
  ];
  for (const [k, rOrd] of orderMap) {
    const geos = roadBuckets[k];
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, SM.road[k]);
    mesh.receiveShadow = true;
    mesh.renderOrder = rOrd;
    mesh.name = `HD_${districtId}_Roads_${k}`;
    group.add(mesh);
  }

  // Real Polygonized Intersection Asphalt Pads via clustered convex-hull + earcut (masks crossing centerlines cleanly!)
  if (hdData.intersections?.length) {
    const ixGeo = buildIntersectionPolygonGeo(hdData.intersections, stitchedRoads, exactGy, {
      yOff: 0.232,
      uvScale: 0.12,
      maxCount: 3000,
      armPad: 0.08,
      clusterDist: 6.5,
      maxClusterRadius: 8.5,
    });
    if (ixGeo) {
      const ixMesh = new THREE.Mesh(ixGeo, SM.ix);
      ixMesh.receiveShadow = true;
      ixMesh.renderOrder = 3;
      ixMesh.name = `HD_${districtId}_Intersections`;
      group.add(ixMesh);
    }
  }

  // Real OSM Zebra Crosswalks (close-range detailGroup — zero draw calls beyond 340m!)
  if (hdData.crosswalks?.length && SM.cw) {
    const cwInst = new THREE.InstancedMesh(SG.cwPlane, SM.cw, hdData.crosswalks.length);
    hdData.crosswalks.forEach((cw, idx) => {
      const near = snapToSidewalkCurb(cw.x, cw.z, stitchedRoads, { extraClear: 0, maxPasses: 0 });
      const alignedRy = near.roadW > 0 ? near.ry + Math.PI * 0.5 : (cw.ry || 0);
      const clampedW = near.roadW > 0 ? Math.min(cw.w || 3.2, near.roadW * 0.92) : (cw.w || 3.2);
      dummy.position.set(cw.x, gy(cw.x, cw.z) + 0.268, cw.z);
      dummy.rotation.set(0, alignedRy, 0);
      dummy.scale.set(clampedW, 1, 1.35);
      dummy.updateMatrix();
      cwInst.setMatrixAt(idx, dummy.matrix);
    });
    cwInst.instanceMatrix.needsUpdate = true;
    cwInst.renderOrder = 4;
    detailGroup.add(cwInst);
  }

  // 3. Surface Railway Corridors + Catenary Portals
  if (hdData.railways?.length) {
    const ballastGeos = [];
    const railGeos = [];
    const catenarySpots = [];
    for (const rw of hdData.railways) {
      const bg = buildCleanRoadRibbonGeo(rw.pts, 0.95, { groundHFn: gy, yOff: 0.14, uvScale: 0.3 });
      if (bg) ballastGeos.push(bg);
      for (const offset of [-0.30, 0.30]) {
        const offPts = rw.pts.map(([x, z], i) => {
          const prev = rw.pts[Math.max(0, i - 1)];
          const next = rw.pts[Math.min(rw.pts.length - 1, i + 1)];
          const dx = next[0] - prev[0], dz = next[1] - prev[1];
          const l = Math.hypot(dx, dz) || 1;
          return [x - (dz / l) * offset, z + (dx / l) * offset];
        });
        const rg = buildCleanRoadRibbonGeo(offPts, 0.08, { groundHFn: gy, yOff: 0.30, uvScale: 0.5 });
        if (rg) railGeos.push(rg);
      }
      if (rw.pts.length >= 2) {
        const mid = rw.pts[Math.floor(rw.pts.length * 0.5)];
        if (catenarySpots.length < 32 && (!isYDP || Math.hypot(mid[0] + 1630.4, mid[1] - 229.0) > 26)) {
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
        group.add(m);
      }
    }
    if (railGeos.length) {
      const rm = mergeGeometries(railGeos, false);
      for (const g of railGeos) g.dispose();
      if (rm) {
        group.add(new THREE.Mesh(rm, SM.railTrack));
      }
    }
    if (catenarySpots.length) {
      const poleInst = new THREE.InstancedMesh(SG.catPole, SM.railSteel, catenarySpots.length);
      const armInst = new THREE.InstancedMesh(SG.catArm, SM.railSteel, catenarySpots.length);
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
      detailGroup.add(poleInst, armInst);
    }
  }

  // 4. Real OSM Buildings (8 Batched PBR Draw Calls + Korean Villa Pitched Roofs/Oktap + Rooftop Mechanicals + Colliders)
  const archBuckets = ARCHETYPE_NAMES.map(() => []);
  const renderedBuildings = [];
  const villaIdx = ARCHETYPE_NAMES.indexOf("korean_villa");
  const beaconSpots = [];
  const roofUnitSpots = [];
  const villaRoofZinc = [];
  const villaRoofClay = [];
  const villaOktapSpots = [];
  const solarSpots = [];
  const canopySpots = [];
  const wantCanopies = new Set(["gangnam_yeoksam", "coex_jamsil", "yeouido_noryangjin", "yeongdeungpo", "jongno_gwanghwamun", "seongsu_konkuk"]).has(districtId);

  const intrudesMajorBridge = (pts, cx, cz) => {
    if (!resolvedBridges?.length) return false;
    for (const rb of resolvedBridges) {
      const padW = (rb.width || 10.8) * 0.5 + 4.8;
      if (cx < rb.minX - 18 || cx > rb.maxX + 18 || cz < rb.minZ - 18 || cz > rb.maxZ + 18) continue;
      const testPts = [[cx, cz], ...pts];
      for (const [px, pz] of testPts) {
        const rx = px - rb.x1;
        const rz = pz - rb.z1;
        const s = rx * rb.ux + rz * rb.uz;
        if (s < rb.rampStart - 8 || s > rb.rampEnd + 8) continue;
        const perp = Math.abs(rx * -rb.uz + rz * rb.ux);
        if (perp < padW) return true;
      }
    }
    return false;
  };

  for (const b of hdData.buildings) {
    if (b.isHero === 1 || options.replacedBuildingIds?.has(b.id)) continue;
    const pts = b.pts;
    if (!Array.isArray(pts) || pts.length < 3) continue;
    if (intrudesMajorBridge(pts, b.cx, b.cz)) continue;
    if (terrain?.bridgeAccessIndex && pts.some(([x, z]) => terrain.bridgeAccessIndex.clearance(x, z) < 0.65)) continue;

    const baseY = gy(b.cx, b.cz);
    if (options.detailBuildingIds?.has(b.id)) {
      colliders.push({ pts, topY: baseY + b.h });
      renderedBuildings.push(b);
      continue;
    }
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
    renderedBuildings.push(b);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, baseY + minH - (minH === 0 ? 1.0 : 0), 0);

    let aIdx = Math.max(0, Math.min(ARCHETYPE_NAMES.length - 1, b.a || 0));
    const bHash = Math.abs(Math.sin(b.cx * 12.9898 + b.cz * 78.233) * 43758.5453) % 1;
    const isLowVilla = minH === 0 && b.h >= 1.5 && b.h < 5.6 && aIdx !== 5;
    if (isLowVilla && villaIdx >= 0 && bHash < 0.72) {
      aIdx = villaIdx;
    }
    archBuckets[aIdx].push(normalizeGeo(geo));

    // Low-rise Korean Villa 3D architectural roofline (pitched zinc/clay mansard cap OR oktap stair-core!)
    if (isLowVilla && pts.length <= 10) {
      let minPx = Infinity, maxPx = -Infinity, minPz = Infinity, maxPz = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
        if (pz < minPz) minPz = pz;
        if (pz > maxPz) maxPz = pz;
      }
      const bw = maxPx - minPx;
      const bd = maxPz - minPz;
      if (bw >= 1.6 && bd >= 1.6 && bw <= 9.5 && bd <= 9.5 && Math.max(bw, bd) / Math.min(bw, bd) < 2.2) {
        if (bHash < 0.44 && (villaRoofZinc.length + villaRoofClay.length) < 340) {
          const cap = { x: (minPx + maxPx) * 0.5, y: baseY + b.h, z: (minPz + maxPz) * 0.5, w: bw * 0.92, d: bd * 0.92, h: Math.min(1.15, Math.min(bw, bd) * 0.24) };
          if (bHash < 0.28) villaRoofZinc.push(cap);
          else villaRoofClay.push(cap);
        } else if (b.h >= 2.2 && villaOktapSpots.length < 240) {
          villaOktapSpots.push({
            x: b.cx,
            y: baseY + b.h,
            z: b.cz,
            w: Math.min(2.2, bw * 0.44),
            d: Math.min(2.0, bd * 0.42),
            h: 0.72 + (bHash * 0.28),
          });
        }
      }
    }

    if (b.h >= 7.5 && roofUnitSpots.length < 180) {
      roofUnitSpots.push({
        x: b.cx,
        y: baseY + b.h,
        z: b.cz,
        w: Math.min(3.4, 1.3 + b.h * 0.04),
        h: Math.min(2.2, 0.9 + b.h * 0.03),
      });
    } else if (b.h >= 5.2 && b.h < 14.0 && solarSpots.length < 95 && ((roofUnitSpots.length + solarSpots.length) % 2 === 0)) {
      solarSpots.push({
        x: b.cx,
        y: baseY + b.h,
        z: b.cz,
        w: Math.min(2.8, 1.4 + (b.h % 3) * 0.35),
      });
    }

    // Add 1F retail entrance canopy along longest street-facing facade edge (zero footprint/collider change!)
    if (wantCanopies && minH === 0 && b.h >= 6.0 && canopySpots.length < 120 && aIdx !== 5) {
      let bestLen = 0, mx = 0, mz = 0, ux = 1, uz = 0;
      for (let ei = 0; ei < pts.length; ei++) {
        const p0 = pts[ei];
        const p1 = pts[(ei + 1) % pts.length];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const el = Math.hypot(dx, dz);
        if (el > bestLen) {
          bestLen = el;
          mx = (p0[0] + p1[0]) * 0.5;
          mz = (p0[1] + p1[1]) * 0.5;
          ux = dx / el;
          uz = dz / el;
        }
      }
      if (bestLen >= 5.0 && bestLen <= 26.0) {
        // Outward normal away from building centroid
        let nx = -uz, nz = ux;
        if ((mx - b.cx) * nx + (mz - b.cz) * nz < 0) { nx = -nx; nz = -nz; }
        const cxOut = mx + nx * 0.38;
        const czOut = mz + nz * 0.38;
        if (sampleSeoulRiverCarve(cxOut, czOut) >= -0.05) {
          canopySpots.push({
            x: cxOut,
            y: baseY,
            z: czOut,
            ry: Math.atan2(ux, uz),
            len: Math.min(5.8, bestLen * 0.48),
            tone: canopySpots.length % 3,
          });
        }
      }
    }

    if (b.h >= 16.0) {
      const bp = findInteriorRoofPoint(pts, b.cx, b.cz);
      if (bp) beaconSpots.push({ x: bp.x, y: baseY + b.h + 0.55, z: bp.z });
    }
    // Note: regular buildings are already indexed via `this.osmBuildings` in mountHDDistrict;
    // duplicating all 50,541 into `colliders` doubled VehicleEngine's spatial hash & RAM!
  }

  for (let i = 0; i < archBuckets.length; i++) {
    const geos = archBuckets[i];
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, getArchitecturalPBRMaterial(ARCHETYPE_NAMES[i]));
    // Dynamic shadow culling toggles castShadow ON only within 135m of camera!
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = `HD_${districtId}_${ARCHETYPE_NAMES[i]}`;
    group.add(mesh);
    shadowMeshes.push(mesh);
  }

  // Korean Low-Rise Villa 3D Pitched Zinc/Terracotta Mansard Roof Caps & Oktap Stair-Core Penthouses
  const addVillaHipCaps = (spots, mat, label) => {
    if (!spots.length) return;
    const inst = new THREE.InstancedMesh(SG.hipRoof, mat, spots.length);
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.y + s.h * 0.5, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.name = `HD_${districtId}_${label}`;
    group.add(inst);
  };
  addVillaHipCaps(villaRoofZinc, SM.villaZinc, "VillaRoofZinc");
  addVillaHipCaps(villaRoofClay, SM.villaClay, "VillaRoofClay");
  if (villaOktapSpots.length) {
    const okInst = new THREE.InstancedMesh(SG.unitBox, SM.oktap, villaOktapSpots.length);
    const okRoofInst = new THREE.InstancedMesh(SG.okCap, SM.oktapCap, villaOktapSpots.length);
    villaOktapSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y + s.h * 0.5, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      okInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(s.x, s.y + s.h + 0.06, s.z);
      dummy.scale.set(s.w, 1, s.d);
      dummy.updateMatrix();
      okRoofInst.setMatrixAt(i, dummy.matrix);
    });
    okInst.instanceMatrix.needsUpdate = true;
    okRoofInst.instanceMatrix.needsUpdate = true;
    detailGroup.add(okInst, okRoofInst);
  }

  if (roofUnitSpots.length) {
    const rInst = new THREE.InstancedMesh(SG.unitBox, SM.roofUnit, roofUnitSpots.length);
    const capInst = new THREE.InstancedMesh(SG.roofCap, SM.roofCap, roofUnitSpots.length);
    const ventInst = new THREE.InstancedMesh(SG.roofVent, SM.roofCap, roofUnitSpots.length);
    roofUnitSpots.forEach((u, i) => {
      const ry = (i % 4) * Math.PI * 0.5;
      dummy.position.set(u.x, u.y + u.h * 0.5, u.z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(u.w, u.h, u.w * 0.78);
      dummy.updateMatrix();
      rInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(u.x, u.y + u.h + 0.08, u.z);
      dummy.scale.set(u.w, 1, u.w * 0.78);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(u.x + Math.cos(ry) * (u.w * 0.24), u.y + u.h + 0.34, u.z + Math.sin(ry) * (u.w * 0.24));
      dummy.scale.set(Math.min(1.4, u.w * 0.45), 1, Math.min(1.4, u.w * 0.45));
      dummy.updateMatrix();
      ventInst.setMatrixAt(i, dummy.matrix);
    });
    for (const im of [rInst, capInst, ventInst]) {
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      detailGroup.add(im);
    }
  }

  // Rooftop photovoltaic solar arrays (close-range detailGroup)
  if (solarSpots.length) {
    const pvInst = new THREE.InstancedMesh(SG.solar, SM.solar, solarSpots.length);
    solarSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y + 0.34, s.z);
      dummy.rotation.set(0.28, (i % 2) * Math.PI * 0.5, 0);
      dummy.scale.set(s.w, 1, s.w);
      dummy.updateMatrix();
      pvInst.setMatrixAt(i, dummy.matrix);
    });
    pvInst.instanceMatrix.needsUpdate = true;
    pvInst.name = `HD_${districtId}_RooftopSolar`;
    detailGroup.add(pvInst);
  }

  // 1F street-level retail entrance canopies + warm fascia glow (close-range detailGroup)
  if (canopySpots.length) {
    const cInst = new THREE.InstancedMesh(SG.canopy, SM.canopy, canopySpots.length);
    const sInst = new THREE.InstancedMesh(SG.canopyStrip, SM.canopyStrip, canopySpots.length);
    const toneColors = [new THREE.Color(0x1e293b), new THREE.Color(0x2d3748), new THREE.Color(0x3f372e)];
    canopySpots.forEach((c, i) => {
      const sy = c.y + 1.55;
      dummy.position.set(c.x, sy, c.z);
      dummy.rotation.set(0, c.ry, 0);
      dummy.scale.set(1, 1, c.len);
      dummy.updateMatrix();
      cInst.setMatrixAt(i, dummy.matrix);
      cInst.setColorAt(i, toneColors[c.tone] || toneColors[0]);

      const outX = Math.cos(c.ry) * 0.42;
      const outZ = -Math.sin(c.ry) * 0.42;
      dummy.position.set(c.x + outX, sy - 0.10, c.z + outZ);
      dummy.scale.set(1, 1, c.len);
      dummy.updateMatrix();
      sInst.setMatrixAt(i, dummy.matrix);
    });
    cInst.instanceMatrix.needsUpdate = true;
    if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
    sInst.instanceMatrix.needsUpdate = true;
    cInst.name = `HD_${districtId}_RetailCanopies`;
    sInst.name = `HD_${districtId}_RetailCanopyGlow`;
    detailGroup.add(cInst, sInst);
  }

  if (beaconSpots.length) {
    const bInst = new THREE.InstancedMesh(SG.beacon, SM.beacon, beaconSpots.length);
    beaconSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  }

  // 5. Optional Hero Blender GLBs (Yeongdeungpo reference pack)
  let heroModelsLoaded = 0;
  let readyPromise = Promise.resolve({ loaded: 0, total: 0 });
  if (Array.isArray(options.heroDefs) && options.heroDefs.length) {
    for (const h of options.heroDefs) {
      const hy = gy(h.x, h.z);
      if (h.colliderBox) {
        const { w, d, h: ch, rotY } = h.colliderBox;
        const hw = w * 0.45, hd = d * 0.45;
        const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
        const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [
          h.x + lx * cosR + lz * sinR,
          h.z - lx * sinR + lz * cosR,
        ]);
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
    readyPromise = Promise.all(
      options.heroDefs.map(
        (h) =>
          new Promise((resolve) => {
            _gltfLoader.load(
              h.url,
              (gltf) => {
                const obj = gltf.scene;
                obj.position.set(h.x, gy(h.x, h.z), h.z);
                obj.rotation.y = h.rotY;
                obj.name = `HD_Hero_${h.id}`;
                obj.traverse((ch) => {
                  if (ch.isMesh) {
                    ch.castShadow = false;
                    ch.receiveShadow = true;
                    shadowMeshes.push(ch);
                    if (ch.material && (ch.material.emissiveIntensity || 0) > 0.35) {
                      nightGlowMats.push(ch.material);
                    }
                  }
                });
                group.add(obj);
                heroModelsLoaded++;
                const entry = _activeDistricts.get(districtId);
                if (entry) entry.stats.heroModelsLoaded = heroModelsLoaded;
                recordLoadedPropAsset("prop");
                resolve(true);
              },
              undefined,
              () => resolve(false)
            );
          })
      )
    ).then((res) => ({ loaded: res.filter(Boolean).length, total: options.heroDefs.length }));
  }

  // 6. Real Hangul Road Signs (close-range detailGroup + shared unit geometries & frame material!)
  const addSignPanel = (title, sub, x, y, z, w, h, ry = 0, opts = {}) => {
    if (typeof document === "undefined") return;
    const tex = createSignCanvasTex(title, sub, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.52,
      roughness: 0.30,
      metalness: 0.14,
      side: THREE.FrontSide,
    });
    nightGlowMats.push(mat);
    const signGrp = new THREE.Group();
    signGrp.position.set(x, y, z);
    signGrp.rotation.y = ry;
    const thickness = 0.08;
    const frame = new THREE.Mesh(SG.unitBox, SM.signFrame);
    frame.scale.set(w + 0.08, h + 0.08, thickness);
    const front = new THREE.Mesh(SG.unitPlane, mat);
    front.scale.set(w, h, 1);
    front.position.z = thickness * 0.5 + 0.008;
    const back = new THREE.Mesh(SG.unitPlane, mat);
    back.scale.set(w, h, 1);
    back.position.z = -(thickness * 0.5 + 0.008);
    back.rotation.y = Math.PI;
    signGrp.add(frame, front, back);
    detailGroup.add(signGrp);
  };

  if (preset?.signs) {
    for (const [t, s, x, yo, z, w, h, ry, opts] of preset.signs) {
      addSignPanel(t, s, x, gy(x, z) + yo, z, w, h, ry, opts);
    }
  }
  if (preset?.neons) {
    for (const [label, bg, nx, nz] of preset.neons) {
      addSignPanel(label, "", nx, gy(nx, nz) + 3.6, nz, 1.15, 3.6, 0.35, { bg, border: "#f8fafc", vertical: true });
    }
  }
  // Named OSM landmark roof signs (up to 10 key civic/landmark buildings per district)
  let roofSignCount = 0;
  for (const lm of hdData.namedLandmarks || []) {
    if (roofSignCount >= (isYDP ? 12 : 8)) break;
    const match = preset?.landmarkRegex
      ? preset.landmarkRegex.test(lm.name)
      : /타워|빌딩|센터|호텔|백화점|구청|시청|경찰서|소방서|병원|대학교|도서관|미술관|박물관|시장|극장/.test(lm.name);
    if (!match || lm.h < 4.5) continue;
    const short = lm.name
      .replace("페어필드 바이 메리어트 서울", "FAIRFIELD")
      .replace("토요코인 서울 영등포", "TOYOKO INN")
      .slice(0, 14);
    addSignPanel(short, `${lm.levels}F`, lm.x, gy(lm.x, lm.z) + lm.h + 1.0, lm.z, 6.4, 1.5, -0.35, {
      bg: /소방서/.test(lm.name) ? "#991b1b" : /구청|시청|경찰서/.test(lm.name) ? "#1e3a8a" : "#111827",
      border: "#e2e8f0",
      accent: "#38bdf8",
    });
    roofSignCount++;
  }

  // 7. Curb-Snapped Modern Seoul Bus Shelters (smoked glass + titanium canopy + LED ceiling + wood bench + BIS kiosk)
  // & Architectural Subway Entrance Canopies (dark granite walls + recessed dark stairwell + line header fascia + grounded roundel post)
  const snappedFurnitureObstacles = [];
  const validBusStops = [];
  for (const bs of hdData.busStops || []) {
    const snapped = snapToSidewalkCurb(bs.x, bs.z, stitchedRoads, { extraClear: 1.45, maxPasses: 6 });
    if (!snapped.valid || sampleSeoulRiverCarve(snapped.x, snapped.z) < -0.1) continue;
    validBusStops.push({ bs, snapped });
  }
  if (validBusStops.length) {
    const n = validBusStops.length;
    const poleInst = new THREE.InstancedMesh(SG.busPole, SM.busSteel, n * 2);
    const backInst = new THREE.InstancedMesh(SG.busBack, SM.busGlass, n);
    const roofInst = new THREE.InstancedMesh(SG.busRoof, SM.busCanopy, n);
    const ledInst = new THREE.InstancedMesh(SG.busLed, SM.busLed, n);
    const bitFrameInst = new THREE.InstancedMesh(SG.busBitFrame, SM.busSteel, n);
    const bitInst = new THREE.InstancedMesh(SG.busBit, SM.busBis, n);
    const benchInst = new THREE.InstancedMesh(SG.busBench, SM.busWood, n);
    const benchLegInst = new THREE.InstancedMesh(SG.busBenchLeg, SM.busSteel, n * 2);

    validBusStops.forEach(({ bs, snapped }, i) => {
      const bx = snapped.x;
      const bz = snapped.z;
      const by = gy(bx, bz);
      const ry = (snapped.roadW > 0 ? snapped.ry : (bs.ry || 0)) + Math.PI * 0.5;
      const sinR = Math.sin(ry);
      const cosR = Math.cos(ry);
      const sc = bs.isMedian ? 1.05 : 1.0;

      for (let pi = 0; pi < 2; pi++) {
        const lx = (pi === 0 ? -1.16 : 1.16) * sc;
        const lz = -0.38 * sc;
        dummy.position.set(bx + lx * cosR + lz * sinR, by + 1.12, bz - lx * sinR + lz * cosR);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i * 2 + pi, dummy.matrix);
      }
      // Smoked tempered glass rear wall
      dummy.position.set(bx - 0.38 * sinR * sc, by + 1.20, bz - 0.38 * cosR * sc);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc, 1, 1);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);

      // Sleek charcoal-titanium roof canopy
      dummy.position.set(bx, by + 2.26, bz);
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      // Subtle warm-white LED ceiling strip
      dummy.position.set(bx, by + 2.21, bz);
      dummy.scale.set(sc, 1, 1);
      dummy.updateMatrix();
      ledInst.setMatrixAt(i, dummy.matrix);

      // Dark bezel + backlit Seoul BIS kiosk
      const bisX = bx + 1.16 * cosR * sc;
      const bisZ = bz - 1.16 * sinR * sc;
      dummy.position.set(bisX, by + 1.48, bisZ);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bitFrameInst.setMatrixAt(i, dummy.matrix);
      bitInst.setMatrixAt(i, dummy.matrix);

      // Warm wood-slat bench + steel legs
      const bX = bx - 0.14 * sinR;
      const bZ = bz - 0.14 * cosR;
      dummy.position.set(bX, by + 0.44, bZ);
      dummy.scale.set(sc, 1, 1);
      dummy.updateMatrix();
      benchInst.setMatrixAt(i, dummy.matrix);
      for (let li = 0; li < 2; li++) {
        const lx = (li === 0 ? -0.68 : 0.68) * sc;
        dummy.position.set(bX + lx * cosR, by + 0.20, bZ - lx * sinR);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        benchLegInst.setMatrixAt(i * 2 + li, dummy.matrix);
      }

      snappedFurnitureObstacles.push({ x: bx, z: bz, r: 1.4 });
    });
    for (const im of [poleInst, backInst, roofInst, ledInst, bitFrameInst, bitInst, benchInst, benchLegInst]) {
      im.instanceMatrix.needsUpdate = true;
    }
    detailGroup.add(poleInst, backInst, roofInst, ledInst, bitFrameInst, bitInst, benchInst, benchLegInst);
  }

  const validSubwayExits = [];
  for (const ex of hdData.subwayExits || []) {
    const snapped = snapToSidewalkCurb(ex.x, ex.z, stitchedRoads, { extraClear: 1.55, maxPasses: 6 });
    if (!snapped.valid || sampleSeoulRiverCarve(snapped.x, snapped.z) < -0.1) continue;
    validSubwayExits.push({ ex, snapped });
  }
  if (validSubwayExits.length) {
    const n = validSubwayExits.length;
    const sideWallInst = new THREE.InstancedMesh(SG.exSideWall, SM.exGranite, n * 2);
    const backWallInst = new THREE.InstancedMesh(SG.exBackWall, SM.exGranite, n);
    const wellInst = new THREE.InstancedMesh(SG.exWell, SM.exWell, n);
    const poleInst = new THREE.InstancedMesh(SG.exPole, SM.exFrame, n * 4);
    const roofInst = new THREE.InstancedMesh(SG.exRoof, SM.exCanopy, n);
    const headerInst = new THREE.InstancedMesh(SG.exHeader, SM.exFascia, n);
    const signPostInst = new THREE.InstancedMesh(SG.exSignPost, SM.exFrame, n);
    const badgeInst = new THREE.InstancedMesh(SG.exBadge, SM.exSign, n);
    const col = new THREE.Color();

    validSubwayExits.forEach(({ ex, snapped }, i) => {
      const exX = snapped.x;
      const exZ = snapped.z;
      const ey = gy(exX, exZ);
      const ry = snapped.roadW > 0 ? snapped.ry : 0.35;
      const sinR = Math.sin(ry);
      const cosR = Math.cos(ry);
      col.setHex(lineColorFromTag(ex.line || ex.name || ""));

      // Left & Right granite parapet walls
      for (let wi = 0; wi < 2; wi++) {
        const lx = wi === 0 ? -0.96 : 0.96;
        dummy.position.set(exX + lx * cosR, ey + 0.46, exZ - lx * sinR);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sideWallInst.setMatrixAt(i * 2 + wi, dummy.matrix);
      }
      // Rear parapet wall
      dummy.position.set(exX - 1.52 * sinR, ey + 0.46, exZ - 1.52 * cosR);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      backWallInst.setMatrixAt(i, dummy.matrix);

      // Dark recessed stairwell floor core
      dummy.position.set(exX, ey + 0.16, exZ + 0.06 * cosR);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wellInst.setMatrixAt(i, dummy.matrix);

      // 4 slim steel frame poles
      const corners = [[-0.98, -1.52], [0.98, -1.52], [-0.98, 1.52], [0.98, 1.52]];
      for (let pi = 0; pi < 4; pi++) {
        const [lx, lz] = corners[pi];
        dummy.position.set(exX + lx * cosR + lz * sinR, ey + 1.17, exZ - lx * sinR + lz * cosR);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i * 4 + pi, dummy.matrix);
      }

      // Smoked architectural glass roof canopy
      dummy.position.set(exX, ey + 2.34, exZ);
      dummy.rotation.set(0.06, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      // Line-colored backlit header fascia above front entrance opening
      dummy.position.set(exX + 1.66 * sinR, ey + 2.26, exZ + 1.66 * cosR);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      headerInst.setMatrixAt(i, dummy.matrix);
      headerInst.setColorAt(i, col);

      // Connecting steel post joining front canopy beam to roundel sign (zero floating gap!)
      dummy.position.set(exX + 1.54 * sinR, ey + 2.48, exZ + 1.54 * cosR);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      signPostInst.setMatrixAt(i, dummy.matrix);

      // Line-colored roundel mounted directly on top of connecting post
      dummy.position.set(exX + 1.54 * sinR, ey + 2.66, exZ + 1.54 * cosR);
      dummy.rotation.set(Math.PI * 0.5, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      badgeInst.setMatrixAt(i, dummy.matrix);
      badgeInst.setColorAt(i, col);

      snappedFurnitureObstacles.push({ x: exX, z: exZ, r: 1.7 });
    });
    for (const im of [sideWallInst, backWallInst, wellInst, poleInst, roofInst, headerInst, signPostInst, badgeInst]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    detailGroup.add(sideWallInst, backWallInst, wellInst, poleInst, roofInst, headerInst, signPostInst, badgeInst);
  }

  // 7b. Korean L-Shaped Cantilever Traffic Signals at Major HD Intersections (close-range detailGroup!)
  const signalSpots = [];
  for (const ix of hdData.intersections || []) {
    if (ix.tier !== "brt_arterial" && ix.tier !== "arterial") continue;
    if (sampleSeoulRiverCarve(ix.x, ix.z) < -0.1) continue;
    if (signalSpots.some((s) => Math.hypot(s.x - ix.x, s.z - ix.z) < 26)) continue;
    const sn = snapToSidewalkCurb(ix.x, ix.z, stitchedRoads, { extraClear: 1.25, maxPasses: 6 });
    if (!sn.valid || sn.roadW <= 0) continue;
    if (sampleSeoulRiverCarve(sn.x, sn.z) < -0.1) continue;
    if (snappedFurnitureObstacles.some((o) => Math.hypot(o.x - sn.x, o.z - sn.z) < 3.6)) continue;
    // Arm reaches back toward the intersection road center
    const armYaw = Math.atan2(ix.x - sn.x, ix.z - sn.z);
    signalSpots.push({ x: sn.x, z: sn.z, ry: armYaw, phase: signalSpots.length % 2 });
    if (signalSpots.length >= (isYDP ? 24 : 20)) break;
  }
  if (signalSpots.length) {
    const sCount = signalSpots.length;
    const poleInst = new THREE.InstancedMesh(SG.sigPole, SM.sigSteel, sCount);
    const armInst = new THREE.InstancedMesh(SG.sigArm, SM.sigSteel, sCount);
    const headInst = new THREE.InstancedMesh(SG.sigHead, SM.sigBox, sCount);
    const greenSpots = signalSpots.filter((s) => s.phase === 0);
    const redSpots = signalSpots.filter((s) => s.phase === 1);
    const gLensInst = greenSpots.length ? new THREE.InstancedMesh(SG.sigLens, SM.sigGlowG, greenSpots.length) : null;
    const rLensInst = redSpots.length ? new THREE.InstancedMesh(SG.sigLens, SM.sigGlowR, redSpots.length) : null;

    let gi = 0, ri = 0;
    signalSpots.forEach((s, i) => {
      const sy = gy(s.x, s.z);
      const sinR = Math.sin(s.ry);
      const cosR = Math.cos(s.ry);
      dummy.position.set(s.x, sy + 2.2, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x + sinR * 1.45, sy + 4.18, s.z + cosR * 1.45);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      const hx = s.x + sinR * 2.55;
      const hz = s.z + cosR * 2.55;
      dummy.position.set(hx, sy + 4.02, hz);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      if (s.phase === 0 && gLensInst) {
        dummy.position.set(hx + cosR * 0.32, sy + 4.02, hz - sinR * 0.32);
        dummy.updateMatrix();
        gLensInst.setMatrixAt(gi++, dummy.matrix);
      } else if (s.phase === 1 && rLensInst) {
        dummy.position.set(hx - cosR * 0.32, sy + 4.02, hz + sinR * 0.32);
        dummy.updateMatrix();
        rLensInst.setMatrixAt(ri++, dummy.matrix);
      }
      snappedFurnitureObstacles.push({ x: s.x, z: s.z, r: 0.6 });
    });
    for (const im of [poleInst, armInst, headInst, gLensInst, rLensInst]) {
      if (!im) continue;
      im.instanceMatrix.needsUpdate = true;
      detailGroup.add(im);
    }
  }

  // 8. Real Park Trees & Boulevard Streetlamps (GPU Instanced CC0 Props)
  const treeSpots = [];
  for (const p of hdData.parks || []) {
    if (sampleSeoulRiverCarve(p.cx, p.cz) < -0.1) continue;
    const count = Math.min(isYDP ? 18 : 10, Math.max(3, Math.floor(Math.sqrt(p.area || 100) * 0.32)));
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + p.cx * 0.13;
      const dist = 5 + ((i * 7) % Math.max(8, Math.min(26, Math.sqrt(p.area || 100) * 0.35)));
      const tx = p.cx + Math.cos(ang) * dist;
      const tz = p.cz + Math.sin(ang) * dist;
      if (isYDP && Math.hypot(tx + 1572.1, tz - 241.9) < 12) continue;
      if (sampleSeoulRiverCarve(tx, tz) < -0.1) continue;
      treeSpots.push({ x: tx, y: gy(tx, tz), z: tz, ry: ang, scale: 0.72 + (i % 4) * 0.14 });
    }
    if (treeSpots.length >= (isYDP ? 140 : 85)) break;
  }
  // Boulevard Street Trees (curb-snapped along HD arterials, skipping intersections/furniture/water!)
  let blvdTreeCount = 0;
  for (const r of hdData.roads) {
    if ((r.tier !== "brt_arterial" && r.tier !== "arterial") || r.bridge || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length - 1 && blvdTreeCount < (isYDP ? 48 : 38); i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 14) continue;
      const steps = Math.max(1, Math.floor(segLen / 26));
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      for (let s = 0; s < steps && blvdTreeCount < (isYDP ? 48 : 38); s++) {
        const t = (s + 0.5) / steps;
        const side = (i + s) % 2 === 0 ? 1 : -1;
        const off = (r.w || 6.0) * 0.5 + 1.85;
        const rx = ax + (bx - ax) * t - dz * off * side;
        const rz = az + (bz - az) * t + dx * off * side;
        if (sampleSeoulRiverCarve(rx, rz) < -0.1) continue;
        if (isYDP && Math.hypot(rx + 1572.1, rz - 241.9) < 12) continue;
        if ((hdData.intersections || []).some((ix) => Math.hypot(ix.x - rx, ix.z - rz) < 10.5)) continue;
        if (snappedFurnitureObstacles.some((o) => Math.hypot(o.x - rx, o.z - rz) < 6.0)) continue;
        const sn = snapToSidewalkCurb(rx, rz, stitchedRoads, { extraClear: 1.55, maxPasses: 4 });
        if (!sn.valid) continue;
        if (treeSpots.some((ts) => Math.hypot(ts.x - sn.x, ts.z - sn.z) < 7.5)) continue;
        treeSpots.push({ x: sn.x, y: gy(sn.x, sn.z), z: sn.z, ry: (blvdTreeCount * 1.7) % 6.28, scale: 0.58 + (blvdTreeCount % 3) * 0.08 });
        blvdTreeCount++;
      }
    }
  }
  if (treeSpots.length) {
    const pines = treeSpots.filter((_, i) => i % 2 === 0);
    const broads = treeSpots.filter((_, i) => i % 2 === 1);
    if (pines.length) instanceGLBProp(detailGroup, "models/props/pine_tree_seoul.glb", pines, { castShadow: false, receiveShadow: true, category: "prop", smallDetail: true });
    if (broads.length) instanceGLBProp(detailGroup, "models/props/island_tree_01.glb", broads, { castShadow: false, receiveShadow: true, category: "prop", smallDetail: true });
  }

  const lampSpots = [];
  for (const r of hdData.roads) {
    if (r.tier !== "brt_arterial" || r.bridge || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length - 1; i += 2) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 8) continue;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
      const off = r.w * 0.5 + 0.65;
      const lx = (ax + bx) * 0.5 - (dz / l) * off;
      const lz = (az + bz) * 0.5 + (dx / l) * off;
      if (sampleSeoulRiverCarve(lx, lz) < -0.1) continue;
      lampSpots.push({ x: lx, y: gy(lx, lz), z: lz, ry: Math.atan2(dz, -dx), scale: 0.62 });
      if (lampSpots.length >= (isYDP ? 44 : 28)) break;
    }
    if (lampSpots.length >= (isYDP ? 44 : 28)) break;
  }
  if (lampSpots.length) {
    instanceGLBProp(detailGroup, "models/props/street_lamp_02.glb", lampSpots, {
      castShadow: false,
      receiveShadow: true,
      category: "prop",
      smallDetail: true,
      materialTweak: (m) => { if (m.name && m.name.includes("SeoulLampGlow")) nightGlowMats.push(m); },
    });
  }

  const stats = {
    active: true,
    district: districtId,
    buildings: renderedBuildings.length,
    roads: hdData.roads.length,
    intersections: (hdData.intersections || []).length,
    railways: (hdData.railways || []).length,
    parks: (hdData.parks || []).length,
    crosswalks: (hdData.crosswalks || []).length,
    busStops: (hdData.busStops || []).length,
    subwayExits: (hdData.subwayExits || []).length,
    heroModelsLoaded,
    heroModelsTotal: options.heroDefs?.length || 0,
  };
  _activeDistricts.set(districtId, { group, detailGroup, shadowMeshes, shadowActive: false, bounds, stats });

  return {
    group,
    detailGroup,
    colliders,
    furnitureObstacles: snappedFurnitureObstacles,
    buildings: renderedBuildings,
    interactiveSpots,
    readyPromise,
    stats,
  };
}
