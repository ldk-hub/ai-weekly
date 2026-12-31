import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getArchitecturalPBRMaterial, recordLoadedPropAsset } from "./RealisticPBRMaterials.js";
import {
  SEOUL_WORLD_SIZE,
  SEOUL_PATHS,
  getClearanceToSeoulRoads,
  sampleSeoulRiverCarve,
  isInsideAnyHDDistrict,
} from "./SeoulMapData.js";
import { getStreetFlowTopology } from "./SeoulStreetFlow.js";
import { createKoreanNeonSignAtlas } from "./SeoulEmissiveAtlas.js";

let _hubSignalRig = null;
let _latestStreetlampPositions = [];
let _urbanInstancedStats = { instancedNeonSigns: 0, instancedRoofBeacons: 0 };
let _sharedNeonAtlas = null;
let _sharedNeonMat = null;
let _sharedBeaconMat = null;
let _sharedBeaconGeo = null;

export function getStreetlampPositions() {
  return _latestStreetlampPositions;
}

export function getUrbanInstancedStats() {
  return { ..._urbanInstancedStats };
}

export function pointInPolygon2D(px, pz, pts) {
  if (!Array.isArray(pts) || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const intersect = ((zi > pz) !== (zj > pz)) &&
      (px < ((xj - xi) * (pz - zi)) / ((zj - zi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findInteriorRoofPoint(pts, cx, cz) {
  if (!Array.isArray(pts) || pts.length < 3) return null;
  if (Number.isFinite(cx) && Number.isFinite(cz) && pointInPolygon2D(cx, cz, pts)) {
    return { x: cx, z: cz };
  }
  const offsets = [1.2, 0.5, 2.2];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const len = Math.hypot(ex, ez);
    if (len < 0.8) continue;
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nx = ez / len;
    const nz = -ex / len;
    for (const off of offsets) {
      if (pointInPolygon2D(mx + nx * off, mz + nz * off, pts)) {
        return { x: mx + nx * off, z: mz + nz * off };
      }
      if (pointInPolygon2D(mx - nx * off, mz - nz * off, pts)) {
        return { x: mx - nx * off, z: mz - nz * off };
      }
    }
  }
  return null;
}

/**
 * 실제 OSM / HD 지구 건물 배열의 외벽과 옥상에 GPU Instanced 한국어 네온 간판(4×2 아틀라스)과
 * 옥상 적색 항공장애등을 정확히 부착한다 (임의 공중 좌표 0건, HD 지구 비콘 중복 방지, 폴리곤 내부점 검증).
 */
export function mountDistrictNeonSigns(group, terrain, buildings = [], nightGlowMats = [], { maxSigns = 20, maxBeacons = 14, skipHDDistrictBeacons = true } = {}) {
  if (typeof document === "undefined" || !Array.isArray(buildings) || !buildings.length) return 0;
  const groundY = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.12, terrain.getHeightAt(x, z)) : 0);
  const neonSpots = [];
  const beaconSpots = [];
  const stride = Math.max(1, Math.floor(buildings.length / Math.max(1, maxSigns * 3)));

  for (let bi = 0; bi < buildings.length && neonSpots.length < maxSigns; bi += stride) {
    const b = buildings[bi];
    if (!b) continue;
    let pts = null;
    let bH = 0;
    let cx = NaN;
    let cz = NaN;
    if (Array.isArray(b) && b.length >= 9 && typeof b[0] === "number") {
      bH = b[0];
      pts = [];
      for (let k = 3; k + 1 < b.length; k += 2) pts.push([b[k], b[k + 1]]);
    } else if (Array.isArray(b.p) && b.p.length >= 3 && Number.isFinite(b.h)) {
      bH = b.h;
      pts = b.p;
      cx = b.cx;
      cz = b.cz;
    }
    if (!pts || pts.length < 3 || !Number.isFinite(bH) || bH < 6) continue;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
      cx = 0; cz = 0;
      for (let k = 0; k < pts.length; k++) { cx += pts[k][0]; cz += pts[k][1]; }
      cx /= pts.length; cz /= pts.length;
    }
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;

    // 가장 긴 외벽 변 선택(간판이 벽면 안에 깔끔하게 들어가도록)
    let bestLen = 0, p0 = pts[0], p1 = pts[1];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k];
      const c = pts[(k + 1) % pts.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len > bestLen) { bestLen = len; p0 = a; p1 = c; }
    }
    if (bestLen < 5.5) continue;

    const ex = p1[0] - p0[0];
    const ez = p1[1] - p0[1];
    const mx = (p0[0] + p1[0]) * 0.5;
    const mz = (p0[1] + p1[1]) * 0.5;
    let nx = ez / bestLen;
    let nz = -ex / bestLen;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    if (pointInPolygon2D(mx + nx * 0.35, mz + nz * 0.35, pts)) { nx = -nx; nz = -nz; }
    const baseY = groundY(cx, cz);
    neonSpots.push({
      x: mx + nx * 0.28,
      y: baseY + Math.min(bH * 0.62, 11.0),
      z: mz + nz * 0.28,
      ry: Math.atan2(nx, nz),
      tile: bi % 8,
    });
    if (bH >= 18 && beaconSpots.length < maxBeacons && !(skipHDDistrictBeacons && isInsideAnyHDDistrict(cx, cz))) {
      const roofPt = findInteriorRoofPoint(pts, cx, cz);
      if (roofPt && (!skipHDDistrictBeacons || !isInsideAnyHDDistrict(roofPt.x, roofPt.z))) {
        beaconSpots.push({ x: roofPt.x, y: groundY(roofPt.x, roofPt.z) + bH + 0.52, z: roofPt.z });
      }
    }
  }

  const dummy = new THREE.Object3D();
  if (neonSpots.length) {
    if (!_sharedNeonAtlas) _sharedNeonAtlas = createKoreanNeonSignAtlas();
    if (!_sharedNeonMat) {
      _sharedNeonMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: _sharedNeonAtlas.map,
        emissive: 0xffffff,
        emissiveMap: _sharedNeonAtlas.emissiveMap,
        emissiveIntensity: 1.15,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
      });
      _sharedNeonMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nattribute float aSignTile;\nvarying vec2 vSignAtlasUv;")
          .replace("#include <uv_vertex>", "#include <uv_vertex>\nfloat stCol = mod(aSignTile, 4.0);\nfloat stRow = floor(aSignTile / 4.0);\nvSignAtlasUv = vec2((uv.x + stCol) / 4.0, (uv.y + (1.0 - stRow)) / 2.0);");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec2 vSignAtlasUv;")
          .replace("#include <map_fragment>", "#ifdef USE_MAP\nvec4 sampledDiffuseColor = texture2D( map, vSignAtlasUv );\ndiffuseColor *= sampledDiffuseColor;\n#endif")
          .replace("#include <emissivemap_fragment>", "#ifdef USE_EMISSIVEMAP\nvec4 emissiveColor = texture2D( emissiveMap, vSignAtlasUv );\ntotalEmissiveRadiance *= emissiveColor.rgb;\n#endif");
      };
      _sharedNeonMat.customProgramCacheKey = () => "seoul_korean_neon_atlas_4x2";
      nightGlowMats.push(_sharedNeonMat);
    }
    const nGeo = new THREE.PlaneGeometry(5.6, 2.8);
    const tileArr = new Float32Array(neonSpots.length);
    for (let i = 0; i < neonSpots.length; i++) tileArr[i] = neonSpots[i].tile;
    nGeo.setAttribute("aSignTile", new THREE.InstancedBufferAttribute(tileArr, 1));
    const neonInst = new THREE.InstancedMesh(nGeo, _sharedNeonMat, neonSpots.length);
    neonInst.name = "KoreanNeonSignsInstanced";
    neonInst.userData.cullAttributes = ["aSignTile"];
    neonSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      neonInst.setMatrixAt(i, dummy.matrix);
    });
    neonInst.instanceMatrix.needsUpdate = true;
    group.add(neonInst);
    registerInstancedCulling([neonInst], neonSpots, { smallDetail: false });
    _urbanInstancedStats.instancedNeonSigns += neonSpots.length;
  }

  if (beaconSpots.length) {
    if (!_sharedBeaconMat) _sharedBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b3a });
    if (!_sharedBeaconGeo) _sharedBeaconGeo = new THREE.SphereGeometry(0.42, 8, 6);
    const bInst = new THREE.InstancedMesh(_sharedBeaconGeo, _sharedBeaconMat, beaconSpots.length);
    bInst.name = "RooftopBeaconsInstanced";
    beaconSpots.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
    registerInstancedCulling([bInst], beaconSpots, { smallDetail: false });
    _urbanInstancedStats.instancedRoofBeacons += beaconSpots.length;
  }
  return neonSpots.length;
}
const _sigColorTmp = new THREE.Color();
const SIG_COL_RED_ON = 0xff2b2b;
const SIG_COL_YELLOW_ON = 0xffc014;
const SIG_COL_GREEN_ON = 0x22f572;
const SIG_COL_PED_WALK = 0x34f5a5;
const SIG_COL_PED_WAIT = 0xff4040;
const SIG_COL_OFF = 0x1e293b;

/**
 * Syncs the 12 hub overhead cantilever signal LEDs (Gangnam, COEX, Yeouido)
 * directly to the shared SeoulStreetFlow state. Zero allocations; only uploads
 * GPU instanceColor buffers when phaseVersion or blink half-second changes.
 */
export function syncUrbanTrafficSignals(streetFlow) {
  if (!_hubSignalRig || !streetFlow) return false;
  const blinkOn = Math.floor((streetFlow.time || 0) * 3.0) % 2 === 0;
  const version = streetFlow.phaseVersion ?? 0;
  if (_hubSignalRig.lastVersion === version && _hubSignalRig.lastBlink === blinkOn) {
    return false;
  }
  _hubSignalRig.lastVersion = version;
  _hubSignalRig.lastBlink = blinkOn;

  const { items, gLedI, yLedI, rLedI, pedWalkI, pedWaitI } = _hubSignalRig;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const sig = streetFlow.getSignalState(it.intersectionId, it.axis);
    rLedI.setColorAt(i, _sigColorTmp.setHex(sig === "red" ? SIG_COL_RED_ON : SIG_COL_OFF));
    yLedI.setColorAt(i, _sigColorTmp.setHex(sig === "yellow" ? SIG_COL_YELLOW_ON : SIG_COL_OFF));
    gLedI.setColorAt(i, _sigColorTmp.setHex(sig === "green" ? SIG_COL_GREEN_ON : SIG_COL_OFF));

    const pedState = streetFlow.getCrosswalkState(it.crosswalkId);
    const walkLit = pedState === "walk" || (pedState === "blink" && blinkOn);
    pedWalkI.setColorAt(i, _sigColorTmp.setHex(walkLit ? SIG_COL_PED_WALK : SIG_COL_OFF));
    pedWaitI.setColorAt(i, _sigColorTmp.setHex(walkLit ? SIG_COL_OFF : SIG_COL_PED_WAIT));
  }
  if (rLedI.instanceColor) rLedI.instanceColor.needsUpdate = true;
  if (yLedI.instanceColor) yLedI.instanceColor.needsUpdate = true;
  if (gLedI.instanceColor) gLedI.instanceColor.needsUpdate = true;
  if (pedWalkI.instanceColor) pedWalkI.instanceColor.needsUpdate = true;
  if (pedWaitI.instanceColor) pedWaitI.instanceColor.needsUpdate = true;
  return true;
}

const _propLoader = new GLTFLoader();
const _glbLoadCache = new Map();
const _cullEntries = [];
const _lastCull = { valid: false, x: 0, z: 0, horizonM: 1100 };

const SMALL_DETAIL_PROP_RE =
  /(payphone|hydrant|utility_box|trash_can|planter_box|traffic_cone|chalkboard|chainlink_fence|street_seating|table_chair|picnic_table|road_barrier|shrub_04|boulder_01|coffee_cart|manhole_cover|aircon_unit)/i;

function loadCachedGLB(url) {
  if (_glbLoadCache.has(url)) return _glbLoadCache.get(url);
  const p = new Promise((resolve) => {
    try {
      _propLoader.load(
        url,
        (gltf) => {
          gltf.scene.updateMatrixWorld(true);
          resolve(gltf);
        },
        undefined,
        () => {
          _glbLoadCache.delete(url);
          resolve(null);
        }
      );
    } catch {
      _glbLoadCache.delete(url);
      resolve(null);
    }
  });
  _glbLoadCache.set(url, p);
  return p;
}

function registerInstancedCulling(meshes, placements, { smallDetail = false } = {}) {
  if (!meshes || !meshes.length || !placements || !placements.length) return;
  const count = placements.length;
  const posXZ = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    posXZ[i * 2] = placements[i].x;
    posXZ[i * 2 + 1] = placements[i].z;
  }
  const meshRecords = meshes.map((inst) => {
    inst.userData.isDynamic = true;
    const allMatrices = new Float32Array(inst.instanceMatrix.array);
    const allColors = inst.instanceColor ? new Float32Array(inst.instanceColor.array) : null;
    // Codex P0 #6: 행렬 압축 컬링 시 아틀라스 인덱스 등 커스텀 InstancedBufferAttribute도 동일 인덱스로 동기화
    const extraAttrs = (inst.userData.cullAttributes || []).map((name) => {
      const attr = inst.geometry?.getAttribute?.(name);
      if (!attr) return null;
      return {
        attr,
        itemSize: attr.itemSize,
        allData: new attr.array.constructor(attr.array),
      };
    }).filter(Boolean);
    return { inst, allMatrices, allColors, extraAttrs };
  });
  const entry = { count, posXZ, smallDetail, meshRecords };
  if (_cullEntries.length > 96) {
    for (let i = _cullEntries.length - 1; i >= 0; i--) {
      if (!_cullEntries[i].meshRecords[0]?.inst?.parent) _cullEntries.splice(i, 1);
    }
  }
  _cullEntries.push(entry);
  if (_lastCull.valid) {
    applyEntryCulling(entry, _lastCull.x, _lastCull.z, _lastCull.horizonM);
  }
}

function applyEntryCulling(entry, camX, camZ, horizonM) {
  const effectiveR = entry.smallDetail
    ? Math.min(horizonM, horizonM > 1100 ? 520 : 360)
    : horizonM;
  const rSq = effectiveR * effectiveR;
  const { count, posXZ, meshRecords } = entry;

  for (let m = 0; m < meshRecords.length; m++) {
    const { inst, allMatrices, allColors, extraAttrs } = meshRecords[m];
    const dstMat = inst.instanceMatrix.array;
    const dstCol = inst.instanceColor ? inst.instanceColor.array : null;
    let visCount = 0;

    for (let i = 0; i < count; i++) {
      const dx = posXZ[i * 2] - camX;
      const dz = posXZ[i * 2 + 1] - camZ;
      if (dx * dx + dz * dz <= rSq) {
        const src = i * 16;
        const dst = visCount * 16;
        for (let k = 0; k < 16; k++) dstMat[dst + k] = allMatrices[src + k];
        if (allColors && dstCol) {
          const cSrc = i * 3;
          const cDst = visCount * 3;
          dstCol[cDst] = allColors[cSrc];
          dstCol[cDst + 1] = allColors[cSrc + 1];
          dstCol[cDst + 2] = allColors[cSrc + 2];
        }
        for (let a = 0; a < extraAttrs.length; a++) {
          const ea = extraAttrs[a];
          const sA = i * ea.itemSize;
          const dA = visCount * ea.itemSize;
          for (let k = 0; k < ea.itemSize; k++) ea.attr.array[dA + k] = ea.allData[sA + k];
        }
        visCount++;
      }
    }

    inst.count = visCount;
    inst.visible = visCount > 0;
    if (visCount > 0) {
      if (!inst.boundingSphere) inst.boundingSphere = new THREE.Sphere();
      inst.boundingSphere.center.set(camX, 0, camZ);
      inst.boundingSphere.radius = effectiveR + 140;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor && dstCol) inst.instanceColor.needsUpdate = true;
      for (let a = 0; a < extraAttrs.length; a++) {
        extraAttrs[a].attr.needsUpdate = true;
      }
    }
  }
}

export function updateCulling(camX, camZ, horizonM = 1100) {
  if (!Number.isFinite(camX) || !Number.isFinite(camZ)) return;
  const r = Math.max(120, Number.isFinite(horizonM) ? horizonM : 1100);
  if (
    _lastCull.valid &&
    Math.abs(r - _lastCull.horizonM) < 1 &&
    Math.hypot(camX - _lastCull.x, camZ - _lastCull.z) < 65
  ) {
    return;
  }
  _lastCull.valid = true;
  _lastCull.x = camX;
  _lastCull.z = camZ;
  _lastCull.horizonM = r;
  for (let i = 0; i < _cullEntries.length; i++) {
    applyEntryCulling(_cullEntries[i], camX, camZ, r);
  }
}

export function getUrbanCullingStats() {
  let totalInstances = 0;
  let visibleInstances = 0;
  let visibleMeshes = 0;
  for (const entry of _cullEntries) {
    totalInstances += entry.count * entry.meshRecords.length;
    for (const mr of entry.meshRecords) {
      if (mr.inst.visible) {
        visibleMeshes++;
        visibleInstances += mr.inst.count;
      }
    }
  }
  return { entries: _cullEntries.length, totalInstances, visibleInstances, visibleMeshes };
}

/**
 * Loads a Poly Haven / Khronos / OpenGame .glb prop ONCE and renders all placements via GPU InstancedMesh
 * with distance-horizon instance culling!
 */
// Shared pre-baked GPU geometry + material cache per GLB URL (avoids cloning 21× across HD districts!)
const _bakedGLBPropParts = new Map();

function getBakedGLBParts(url, gltf, materialTweak = null) {
  let parts = _bakedGLBPropParts.get(url);
  if (!parts) {
    parts = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((ch) => {
      if (!ch.isMesh || !ch.geometry) return;
      const geo = ch.geometry.clone();
      geo.applyMatrix4(ch.matrixWorld);
      const mat = Array.isArray(ch.material)
        ? ch.material.map((m) => { const cm = m.clone(); materialTweak?.(cm, ch); return cm; })
        : (() => { const cm = ch.material.clone(); materialTweak?.(cm, ch); return cm; })();
      parts.push({ geo, mat });
    });
    _bakedGLBPropParts.set(url, parts);
  }
  return parts;
}

export function instanceGLBProp(
  parentGroup,
  url,
  placements,
  { castShadow = true, receiveShadow = true, fallbackGroup = null, category = "prop", materialTweak = null, smallDetail = null } = {}
) {
  if (!placements || !placements.length) return;
  const isSmall = typeof smallDetail === "boolean" ? smallDetail : SMALL_DETAIL_PROP_RE.test(url);
  loadCachedGLB(url).then((gltf) => {
    if (!gltf?.scene) return;
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const createdMeshes = [];
    const bakedParts = getBakedGLBParts(url, gltf, materialTweak);
    for (let pi = 0; pi < bakedParts.length; pi++) {
      const { geo, mat } = bakedParts[pi];
      const inst = new THREE.InstancedMesh(geo, mat, placements.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      inst.userData.isDynamic = true;
      let hasColor = false;
      placements.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        dummy.scale.set(p.sx ?? p.scale ?? 1, p.sy ?? p.scale ?? 1, p.sz ?? p.scale ?? 1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        if (p.color !== undefined) {
          tmpColor.setHex(p.color);
          inst.setColorAt(idx, tmpColor);
          hasColor = true;
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
      parentGroup.add(inst);
      createdMeshes.push(inst);
    }
    if (createdMeshes.length > 0) {
      registerInstancedCulling(createdMeshes, placements, { smallDetail: isSmall });
      recordLoadedPropAsset(category);
      if (fallbackGroup && fallbackGroup.parent) fallbackGroup.parent.remove(fallbackGroup);
    }
  });
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 4600m Seoul Photorealistic Street Furniture, Korean Sidewalk Props, Trees, Conifers & Park Dioramas.
 * Spreads 19 free CC0 / CC-BY-4.0 / MIT photorealistic 3D models (Poly Haven + Khronos + OpenGame)
 * across Gangnam/Teheran-ro, COEX, Jamsil/Seokchon Lake, Seoul Forest/Seongsu, Yeouido,
 * Noryangjin, Jongno/Gwanghwamun, Namsan, Hongdae/Sinchon, Yeongdeungpo & Sindorim!
 */
export function buildSeoulUrbanInfill(group, terrain, landmarkZones = [], nightGlowMats = [], { hasRealOSM = false, hasYeongdeungpoHD = false, osmBuildings = [] } = {}) {
  const halfBound = (terrain?.size || SEOUL_WORLD_SIZE) * 0.5 - 60;
  const skipInHD = (x, z) => hasYeongdeungpoHD && isInsideAnyHDDistrict(x, z, 6);
  const groundY = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.12, terrain.getHeightAt(x, z)) : 0);
  const rand = mulberry32(20261220);

  const isDryLand = (x, z, maxH = 8.0) =>
    Math.abs(x) <= halfBound &&
    Math.abs(z) <= halfBound &&
    sampleSeoulRiverCarve(x, z) >= -0.12 &&
    (!terrain || terrain.getHeightAt(x, z) <= maxH);

  const isClear = (x, z, radius = 8) => {
    if (!isDryLand(x, z, 8.0)) return false;
    if (getClearanceToSeoulRoads(x, z) < radius + 2.0) return false;
    for (const lz of landmarkZones) {
      if (Math.hypot(x - lz.x, z - lz.z) < (lz.r || 18) + radius * 0.4) return false;
    }
    return true;
  };

  let builtCount = 0;
  const dummy = new THREE.Object3D();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  // Only populate synthetic fallback building blocks when OSM JSON failed to load
  if (!hasRealOSM) {
    const buckets = { glass_blue: [], korean_apt: [], granite_stone: [], brick_urban: [] };
    const fallbackDistricts = [
      { cx: 487, cz: 623, r: 220, step: 28, bias: "glass_blue" },
      { cx: 1096, cz: 387, r: 220, step: 28, bias: "glass_blue" },
      { cx: 1746, cz: 290, r: 200, step: 28, bias: "korean_apt" },
      { cx: -1337, cz: 96, r: 180, step: 26, bias: "glass_blue" },
      { cx: -350, cz: -980, r: 240, step: 28, bias: "granite_stone" },
      { cx: -1644, cz: 235, r: 220, step: 28, bias: "brick_urban" },
    ];
    for (const d of fallbackDistricts) {
      for (let x = d.cx - d.r; x <= d.cx + d.r; x += d.step) {
        for (let z = d.cz - d.r; z <= d.cz + d.r; z += d.step) {
          if (!isClear(x, z, 8)) continue;
          const h = 10 + rand() * 20;
          const gy = groundY(x, z);
          buckets[d.bias].push({ x, y: gy + h * 0.5, z, w: 12, h, d: 10 });
          builtCount++;
        }
      }
    }
    for (const [k, list] of Object.entries(buckets)) {
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(boxGeo, getArchitecturalPBRMaterial(k), list.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      list.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    }
  }

  // =========================================================================
  // 1. Realistic Roadside Streetlamps (Poly Haven CC0 street_lamp_01 & street_lamp_02)
  //    + Low-poly fallback poles only for distant outer highway stretches
  // =========================================================================
  const heroBoulevardIds = new Set([
    "road-teheran",
    "road-gangnamdaero",
    "road-yeongdongdaero",
    "road-songpadaero",
    "road-sejongdaero",
    "road-jongro",
    "road-yeouidaero",
    "road-noryangjin",
    "road-ydp-yeongdeungporo",
    "road-ydp-yeongjungro",
  ]);
  const heroLampV1 = [];
  const heroLampV2 = [];
  const outerLamps = [];

  for (const road of SEOUL_PATHS) {
    const hw = (road.width || 10.6) * 0.5 + 1.25;
    const isHeroRoad = heroBoulevardIds.has(road.id);
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 28) continue;
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      const nx = -tz;
      const nz = tx;
      const step = isHeroRoad ? 44 : Math.max(66, Math.min(115, len / 2.2));
      for (let d = 16; d < len - 14; d += step) {
        const px = ax + tx * d;
        const pz = az + tz * d;
        for (const side of [-1, 1]) {
          const lx = px + nx * hw * side;
          const lz = pz + nz * hw * side;
          if (!isDryLand(lx, lz, 7.5)) continue;
          if (skipInHD(lx, lz)) continue;
          if (getClearanceToSeoulRoads(lx, lz) < 0.75) continue;
          const entry = {
            x: lx,
            y: groundY(lx, lz),
            z: lz,
            ry: Math.atan2(nx * -side, nz * -side),
            scale: 0.74,
          };
          if (isHeroRoad && heroLampV2.length < 76) {
            heroLampV2.push(entry);
          } else if (heroLampV1.length < 44) {
            heroLampV1.push(entry);
          } else if (outerLamps.length < 180) {
            outerLamps.push(entry);
          }
        }
      }
    }
  }

  if (outerLamps.length) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.78 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff7dc, emissive: 0xffc864, emissiveIntensity: 0.9, roughness: 0.25 });
    nightGlowMats.push(bulbMat);
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.16, 5.2, 12), poleMat, outerLamps.length);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 1.3), poleMat, outerLamps.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.14, 0.42), bulbMat, outerLamps.length);
    outerLamps.forEach((p, i) => {
      dummy.position.set(p.x, p.y + 2.6, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      const ax = Math.sin(p.ry) * 0.55;
      const az = Math.cos(p.ry) * 0.55;
      dummy.position.set(p.x + ax, p.y + 5.15, p.z + az);
      dummy.rotation.set(0, p.ry, 0);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x + ax * 1.9, p.y + 5.05, p.z + az * 1.9);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    poleInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    group.add(poleInst, armInst, bulbInst);
    registerInstancedCulling([poleInst, armInst, bulbInst], outerLamps, { smallDetail: false });
  }

  // Hero Photoscanned CC0 Streetlamps along Gangnam, Gwanghwamun, Yeouido, COEX & Jamsil
  instanceGLBProp(group, "models/props/street_lamp_02.glb", heroLampV2, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      if (m.name && m.name.includes("SeoulLampGlow")) nightGlowMats.push(m);
    },
  });
  instanceGLBProp(group, "models/props/street_lamp_01.glb", heroLampV1, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
  });

  // Raycity-Style Warm Sodium-Amber Streetlamp Halo Flares + Volumetric Cone 좌표 노출
  const allLampHalos = [...heroLampV2, ...heroLampV1, ...outerLamps];
  _latestStreetlampPositions = allLampHalos.map((p, i) => {
    const reach = i < heroLampV2.length ? 0.36 : 0.95;
    return {
      x: p.x + Math.sin(p.ry) * reach,
      y: p.y + (i < heroLampV2.length ? 4.95 : 5.05),
      z: p.z + Math.cos(p.ry) * reach,
    };
  });
  if (allLampHalos.length && typeof document !== "undefined") {
    const fc = document.createElement("canvas");
    fc.width = 64; fc.height = 64;
    const fctx = fc.getContext("2d");
    const fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    fg.addColorStop(0.0, "rgba(255, 250, 224, 1.0)");
    fg.addColorStop(0.24, "rgba(255, 206, 112, 0.85)");
    fg.addColorStop(0.58, "rgba(255, 162, 54, 0.28)");
    fg.addColorStop(1.0, "rgba(255, 140, 32, 0.0)");
    fctx.fillStyle = fg; fctx.fillRect(0, 0, 64, 64);
    const flareTex = new THREE.CanvasTexture(fc);
    flareTex.colorSpace = THREE.SRGBColorSpace;
    const hPos = new Float32Array(allLampHalos.length * 3);
    for (let i = 0; i < allLampHalos.length; i++) {
      const p = allLampHalos[i];
      const reach = i < heroLampV2.length ? 0.36 : 0.95;
      hPos[i * 3] = p.x + Math.sin(p.ry) * reach;
      hPos[i * 3 + 1] = p.y + (i < heroLampV2.length ? 4.95 : 5.05);
      hPos[i * 3 + 2] = p.z + Math.cos(p.ry) * reach;
    }
    const hGeo = new THREE.BufferGeometry();
    hGeo.setAttribute("position", new THREE.BufferAttribute(hPos, 3));
    const hMat = new THREE.PointsMaterial({
      map: flareTex,
      color: 0xffd27d,
      size: 2.1,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const haloPts = new THREE.Points(hGeo, hMat);
    haloPts.name = "SeoulStreetlampHalos";
    group.add(haloPts);
  }

  // Raycity-Style Korean White Zebra Crosswalks & Stop Bars at Key Seoul Boulevard Intersections (1 draw call!)
  // Includes the 12 SSOT crosswalks at Gangnam Station, COEX Samseong & Yeouido Station synced with SeoulStreetFlow.
  const flowTopo = getStreetFlowTopology();
  const hubCrosswalkSpots = (flowTopo?.crosswalks || []).map((cw) => ({
    x: cw.x,
    z: cw.z,
    ry: cw.ry,
    w: cw.width,
    depth: cw.depth + 0.8,
  }));
  const isNearHub = (x, z) =>
    (flowTopo?.intersections || []).some((ix) => Math.hypot(x - ix.x, z - ix.z) < 28);
  const outerCrosswalkSpots = [
    { x: 520, z: 609, ry: Math.atan2(165, -64), w: 12.2 },   // 테헤란로 1블록
    { x: 652, z: 559, ry: Math.atan2(165, -64), w: 12.2 },   // 역삼역 사거리
    { x: 863, z: 478, ry: Math.atan2(165, -64), w: 12.2 },   // 선릉역 사거리
    { x: 1082, z: 392, ry: Math.atan2(165, -64), w: 12.6 },  // 삼성역 COEX 사거리
    { x: 1732, z: 292, ry: Math.atan2(253, -29), w: 12.4 },  // 잠실역 롯데타워 앞
    { x: 484, z: 585, ry: Math.atan2(44, 146), w: 11.4 },    // 강남대로 북측
    { x: -408, z: -1010, ry: 0, w: 13.0 },                   // 광화문광장 남단
    { x: -408, z: -862, ry: 0, w: 13.0 },                    // 서울광장 시청 앞
    { x: -1337, z: 112, ry: 0.12, w: 11.6 },                 // 여의도역 사거리
    { x: -1337, z: 28, ry: 0.12, w: 11.6 },                  // 여의도공원 앞
    { x: -1024, z: 256, ry: 0.05, w: 11.0 },                 // 노량진역 앞
    { x: 705, z: -412, ry: 0.25, w: 10.6 },                  // 성수동 카페거리
  ].filter((c) => isDryLand(c.x, c.z, 7.5) && !skipInHD(c.x, c.z) && !isNearHub(c.x, c.z));
  const crosswalkSpots = [...hubCrosswalkSpots, ...outerCrosswalkSpots];
  if (crosswalkSpots.length && typeof document !== "undefined") {
    const cwCanvas = document.createElement("canvas");
    cwCanvas.width = 256; cwCanvas.height = 128;
    const cwCtx = cwCanvas.getContext("2d");
    cwCtx.clearRect(0, 0, 256, 128);
    // Reflective road paint, with asphalt showing through the worn surface.
    cwCtx.fillStyle = "rgba(215, 220, 222, 0.78)";
    for (let x = 14; x < 242; x += 26) {
      cwCtx.fillRect(x, 22, 15, 84);
    }
    cwCtx.fillRect(10, 6, 236, 7);
    cwCtx.fillRect(10, 115, 236, 7);
    const cwTex = new THREE.CanvasTexture(cwCanvas);
    cwTex.colorSpace = THREE.SRGBColorSpace;
    // Drape one batched mesh over the terrain. A flat instanced plane placed at its
    // center height would float above a sloped approach and clip the opposite edge.
    const columns = 8, rows = 4;
    const positions = [], uvs = [], indices = [];
    const roadDatum = hasRealOSM ? 0.238 : 0.334;
    for (const crossing of crosswalkSpots) {
      const base = positions.length / 3;
      const cos = Math.cos(crossing.ry);
      const sin = Math.sin(crossing.ry);
      const depth = crossing.depth || 5.2;
      for (let row = 0; row <= rows; row++) {
        for (let col = 0; col <= columns; col++) {
          const u = col / columns, v = row / rows;
          const lx = (u - 0.5) * crossing.w, lz = (v - 0.5) * depth;
          const x = crossing.x + cos * lx + sin * lz;
          const z = crossing.z - sin * lx + cos * lz;
          const surface = terrain?.getExactSurfaceHeightAt?.(x, z) ?? groundY(x, z);
          positions.push(x, Math.max((terrain?.waterLevel ?? 0) + 0.14, surface) + roadDatum, z);
          uvs.push(u, 1 - v);
          if (row < rows && col < columns) {
            const a = base + row * (columns + 1) + col;
            const b = a + columns + 1;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
    }
    const cwGeo = new THREE.BufferGeometry();
    cwGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    cwGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    cwGeo.setIndex(indices);
    cwGeo.computeVertexNormals();
    const cwMat = new THREE.MeshStandardMaterial({
      map: cwTex,
      transparent: true,
      roughness: 0.9,
      depthWrite: false,
      polygonOffset: true,
      // Intersection asphalt already biases depth by -4 to cover stray lane lines.
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -2,
    });
    const markings = new THREE.Mesh(cwGeo, cwMat);
    markings.name = "SeoulCrosswalkPaint";
    markings.receiveShadow = true;
    markings.renderOrder = 3;
    group.add(markings);
  }

  // =========================================================================
  // 2. Korean Urban Sidewalk Furniture & Street Realism Props (GPU Instanced!)
  //    Walks major boulevards right outside road curbs so players immediately
  //    see authentic Seoul street density while driving!
  // =========================================================================
  const payphoneSpots = [];
  const hydrantSpots = [];
  const utilityBoxSpots = [];
  const trashCanSpots = [];
  const planterSpots = [];
  const coneSpots = [];
  const chalkboardSpots = [];
  const fenceSpots = [];

  let curbSeq = 0;
  for (const road of SEOUL_PATHS) {
    const isHero = heroBoulevardIds.has(road.id);
    const hw = (road.width || 10.6) * 0.5 + 1.85;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 34) continue;
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      const nx = -tz;
      const nz = tx;
      const step = isHero ? 32 : 78;
      for (let d = 12; d < len - 12; d += step) {
        const px = ax + tx * d;
        const pz = az + tz * d;
        const side = curbSeq % 2 === 0 ? 1 : -1;
        const sx = px + nx * (hw + 0.45) * side;
        const sz = pz + nz * (hw + 0.45) * side;
        curbSeq++;
        if (!isDryLand(sx, sz, 6.5)) continue;
        if (skipInHD(sx, sz)) continue;
        if (getClearanceToSeoulRoads(sx, sz) < 1.15) continue;

        const faceRoadYaw = Math.atan2(nx * -side, nz * -side);
        const alongRoadYaw = Math.atan2(tx, tz);
        const gy = groundY(sx, sz);
        const slot = curbSeq % 7;

        if (slot === 0 && payphoneSpots.length < 36) {
          payphoneSpots.push({ x: sx, y: gy, z: sz, ry: faceRoadYaw, scale: 0.92 });
        } else if (slot === 1 && hydrantSpots.length < 48) {
          hydrantSpots.push({ x: sx, y: gy, z: sz, ry: faceRoadYaw, scale: 1.02 });
        } else if (slot === 2 && utilityBoxSpots.length < 44) {
          utilityBoxSpots.push({ x: sx, y: gy, z: sz, ry: faceRoadYaw, scale: 0.96 });
        } else if (slot === 3 && trashCanSpots.length < 52) {
          trashCanSpots.push({ x: sx, y: gy, z: sz, ry: faceRoadYaw, scale: 1.0 });
        } else if (slot === 4 && planterSpots.length < 54) {
          planterSpots.push({ x: sx, y: gy, z: sz, ry: alongRoadYaw, scale: 1.18 });
        } else if (slot === 5 && chalkboardSpots.length < 34 && isHero) {
          chalkboardSpots.push({ x: sx, y: gy, z: sz, ry: faceRoadYaw + 0.35, scale: 0.96 });
        } else if (slot === 6 && coneSpots.length < 42) {
          // Pair two realistic retroreflective traffic cones along curb/shoulder
          coneSpots.push({ x: sx, y: gy, z: sz, ry: 0, scale: 1.0 });
          const c2x = sx + tx * 1.4;
          const c2z = sz + tz * 1.4;
          if (isDryLand(c2x, c2z, 6.5) && getClearanceToSeoulRoads(c2x, c2z) >= 1.0) {
            coneSpots.push({ x: c2x, y: groundY(c2x, c2z), z: c2z, ry: 0.4, scale: 1.0 });
          }
        }
      }
    }
  }

  // Hero Spawn & Plaza Curated Anchors (clean, uncluttered raised-sidewalk placement!)
  const plazaAnchors = [
    // Gangnam Station & Teheran-ro forward spawn corridor (aligned cleanly on raised sidewalks!)
    { kind: "payphone", x: 462, z: 616, ry: 0.38 },
    { kind: "payphone", x: 446, z: 646, ry: -2.75 },
    { kind: "trash", x: 458, z: 618, ry: 0.38 },
    { kind: "trash", x: 454, z: 644, ry: -2.75 },
    { kind: "hydrant", x: 470, z: 638, ry: -2.75 },
    { kind: "utility", x: 450, z: 622, ry: 0.38 },
    // Gwanghwamun Plaza (-408, -1042)
    { kind: "payphone", x: -421, z: -1032, ry: Math.PI * 0.5 },
    { kind: "payphone", x: -395, z: -1054, ry: -Math.PI * 0.5 },
    { kind: "planter", x: -418, z: -1040, ry: 0 },
    { kind: "planter", x: -418, z: -1048, ry: 0 },
    { kind: "planter", x: -398, z: -1040, ry: 0 },
    { kind: "planter", x: -398, z: -1048, ry: 0 },
    { kind: "trash", x: -422, z: -1034, ry: Math.PI * 0.5 },
    { kind: "trash", x: -394, z: -1034, ry: -Math.PI * 0.5 },
    { kind: "hydrant", x: -423, z: -1036, ry: Math.PI * 0.5 },
    { kind: "utility", x: -393, z: -1034, ry: -Math.PI * 0.5 },
    { kind: "chalkboard", x: -393, z: -1049, ry: -1.1 },
    // Yeouido Plaza & AI Pavilion (-1337, 56)
    { kind: "payphone", x: -1344, z: 46, ry: 0.4 },
    { kind: "planter", x: -1350, z: 38, ry: 0 },
    { kind: "planter", x: -1358, z: 38, ry: 0 },
    { kind: "trash", x: -1346, z: 50, ry: 0.2 },
    { kind: "chalkboard", x: -1352, z: 44, ry: 0.5 },
    // COEX Samseong Plaza (1005, 342)
    { kind: "payphone", x: 1018, z: 346, ry: -0.3 },
    { kind: "planter", x: 1012, z: 338, ry: -0.3 },
    { kind: "planter", x: 1020, z: 335, ry: -0.3 },
    { kind: "trash", x: 1014, z: 349, ry: 0 },
    // Jamsil Seokchon Lake & Lotte Plaza (1768, 355)
    { kind: "payphone", x: 1756, z: 348, ry: 0.2 },
    { kind: "planter", x: 1762, z: 350, ry: 0 },
    { kind: "planter", x: 1776, z: 350, ry: 0 },
    { kind: "trash", x: 1760, z: 356, ry: 0.2 },
    { kind: "chalkboard", x: 1774, z: 358, ry: -0.4 },
  ];

  for (const a of plazaAnchors) {
    if (!isDryLand(a.x, a.z, 7.5)) continue;
    if (getClearanceToSeoulRoads(a.x, a.z) < 0.9) continue;
    const item = { x: a.x, y: groundY(a.x, a.z), z: a.z, ry: a.ry || 0 };
    if (a.kind === "payphone") payphoneSpots.push({ ...item, scale: 0.94 });
    else if (a.kind === "hydrant") hydrantSpots.push({ ...item, scale: 1.05 });
    else if (a.kind === "utility") utilityBoxSpots.push({ ...item, scale: 0.98 });
    else if (a.kind === "trash") trashCanSpots.push({ ...item, scale: 1.0 });
    else if (a.kind === "planter") planterSpots.push({ ...item, scale: 1.24 });
    else if (a.kind === "chalkboard") chalkboardSpots.push({ ...item, scale: 0.98 });
    else if (a.kind === "cone") coneSpots.push({ ...item, scale: 1.0 });
  }

  // Chainlink safety fences along Hangang park edges & rail/work zones
  const fenceLines = [
    { x: -1240, z: -90, dx: 2.0, dz: 0.3, count: 6, ry: -0.15 },
    { x: 620, z: -360, dx: 2.0, dz: 0.2, count: 6, ry: -0.10 },
    { x: -1085, z: 222, dx: 2.0, dz: 0.1, count: 5, ry: -0.05 },
    { x: 1712, z: 270, dx: 1.9, dz: 0.4, count: 5, ry: -0.20 },
    { x: 462, z: 604, dx: 1.9, dz: -0.5, count: 4, ry: 0.26 },
  ];
  for (const fl of fenceLines) {
    for (let k = 0; k < fl.count; k++) {
      const fx = fl.x + fl.dx * k;
      const fz = fl.z + fl.dz * k;
      if (!isDryLand(fx, fz, 7.5) || getClearanceToSeoulRoads(fx, fz) < 1.3) continue;
      fenceSpots.push({ x: fx, y: groundY(fx, fz), z: fz, ry: fl.ry, scale: 0.85 });
    }
  }

  instanceGLBProp(group, "models/props/korean_public_payphone_01.glb", payphoneSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
    materialTweak: (m) => { if (m.name && m.name.includes("BoothSignGlow")) nightGlowMats.push(m); },
  });
  instanceGLBProp(group, "models/props/fire_hydrant.glb", hydrantSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  // Split utility boxes between Poly Haven CC0 utility_box_02 and utility_box_01 for visual variety!
  const utilityBoxV2 = utilityBoxSpots.filter((_, i) => i % 2 === 0);
  const utilityBoxV1 = utilityBoxSpots.filter((_, i) => i % 2 === 1);
  instanceGLBProp(group, "models/props/utility_box_02.glb", utilityBoxV2, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/utility_box_01.glb", utilityBoxV1, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/metal_trash_can.glb", trashCanSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/planter_box_01.glb", planterSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/traffic_cone.glb", coneSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/standing_chalkboard_01.glb", chalkboardSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });
  instanceGLBProp(group, "models/props/modular_chainlink_fence.glb", fenceSpots, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      const n = (m.name || "").toLowerCase();
      if (n.includes("wire")) {
        m.transparent = true;
        m.alphaTest = 0.18;
        m.opacity = 0.92;
        m.depthWrite = false;
        m.side = THREE.DoubleSide;
        if (m.isMeshStandardMaterial) {
          m.color.setHex(0xcbd5e1);
          m.metalness = 0.65;
          m.roughness = 0.42;
        }
      }
    },
  });

  // =========================================================================
  // 3. Sidewalk Benches, Outdoor Cafe Terraces, Park Picnic Tables & Barriers
  // =========================================================================
  const benchRaw = [
    // Gangnam & Teheran-ro
    [474, 610, 0.35], [480, 608, 0.35], [502, 636, -2.8], [508, 634, -2.8],
    [638, 566, 0.35], [662, 554, -2.8],
    // COEX Samseong
    [1024, 336, 0.3], [1034, 332, 0.3], [1058, 356, 0.3], [1066, 352, 0.3],
    // Jamsil & Seokchon Lake
    [1756, 352, 0], [1768, 352, 0], [1786, 352, 0], [1802, 352, 0],
    [1834, 362, 0.4], [1852, 376, Math.PI * 0.5], [1852, 396, Math.PI * 0.5],
    // Gwanghwamun Plaza (both sides facing plaza axis!)
    [-422, -1028, Math.PI * 0.5], [-422, -1042, Math.PI * 0.5], [-422, -1056, Math.PI * 0.5], [-422, -1072, Math.PI * 0.5],
    [-394, -1028, -Math.PI * 0.5], [-394, -1042, -Math.PI * 0.5], [-394, -1056, -Math.PI * 0.5], [-394, -1072, -Math.PI * 0.5],
    // Yeouido Park & Hangang
    [-1290, 82, 0], [-1310, 42, 0], [-1342, 54, 0.2], [-1360, 46, -0.2], [-1412, -24, 0.1],
    // Noryangjin & Seoul Forest
    [-1074, 240, 0], [-1092, 238, 0], [648, -402, 0.4], [674, -412, -0.5], [660, -392, 0],
  ];
  const benchPlacements = benchRaw
    .filter(([x, z]) => isDryLand(x, z, 7.5) && getClearanceToSeoulRoads(x, z) >= 1.1)
    .map(([x, z, ry]) => ({ x, y: groundY(x, z), z, ry, scale: 0.84 }));
  instanceGLBProp(group, "models/props/modular_street_seating.glb", benchPlacements, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // Outdoor Cafe Table & Chair Sets (Seongsu, Gangnam, Gwanghwamun, Yeouido, COEX, Seokchon Lake)
  const cafeRaw = [
    [461, 619, 0.3], [450, 623, 0.5], [457, 646, -0.4], [466, 613, 0.3], [509, 639, -0.4],
    [-390, -1036, 0.2], [-390, -1046, -0.2], [-426, -1036, 0.1], [-426, -1050, 0.4],
    [-1350, 48, 0.3], [-1356, 44, -0.2], [-1346, 36, 0.1],
    [1010, 348, 0.3], [1018, 344, -0.2], [1024, 340, 0.4],
    [1762, 360, 0.2], [1772, 360, -0.3], [1782, 360, 0.1],
    [682, -412, 0.4], [692, -406, -0.2], [704, -398, 0.1], [728, -396, 0.3],
  ];
  const cafePlacements = cafeRaw
    .filter(([x, z]) => isDryLand(x, z, 7.5) && getClearanceToSeoulRoads(x, z) >= 1.2)
    .map(([x, z, ry]) => ({ x, y: groundY(x, z), z, ry, scale: 1.05 }));
  instanceGLBProp(group, "models/props/outdoor_table_chair_set_01.glb", cafePlacements, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // Wooden Park Picnic Tables (Hangang Parks, Yeouido Park, Seoul Forest, Seokchon Lake)
  const picnicRaw = [
    [-1280, 66, 0.2], [-1296, 52, -0.3], [-1272, 42, 0.1], [-1318, 22, 0.4],
    [-1415, -72, 0.1], [-1390, -78, -0.2], [-1365, -72, 0.2],
    [640, -418, 0.3], [658, -424, -0.1], [676, -428, 0.2], [652, -384, -0.4], [678, -386, 0.1],
    [1748, 378, 0.2], [1754, 412, -0.2], [1868, 386, 0.3], [1862, 414, -0.1],
    [-210, 290, 0.1], [-180, 295, -0.2], [290, -180, 0.3], [320, -172, -0.1],
  ];
  const picnicPlacements = picnicRaw
    .filter(([x, z]) => isDryLand(x, z, 7.5) && getClearanceToSeoulRoads(x, z) >= 1.4)
    .map(([x, z, ry]) => ({ x, y: groundY(x, z), z, ry, scale: 0.92 }));
  instanceGLBProp(group, "models/props/wooden_picnic_table.glb", picnicPlacements, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // Concrete Safety Barriers paired with Traffic Cones at major outer road junctions & plaza edges (keep Gangnam spawn sidewalks clean!)
  const barrierRaw = [
    [1086, 382, 0.32], [1090, 380, 0.32], [1042, 360, 0.32],
    [1738, 286, 0.25], [1742, 284, 0.25], [1786, 344, 0],
    [-424, -1018, 0], [-392, -1018, 0], [-424, -1086, 0], [-392, -1086, 0],
    [-1346, 98, 0.1], [-1342, 98, 0.1], [-1018, 256, 0], [-1014, 256, 0],
  ];
  const barrierPlacements = barrierRaw
    .filter(([x, z]) => isDryLand(x, z, 7.5) && getClearanceToSeoulRoads(x, z) >= 0.85)
    .map(([x, z, ry]) => ({ x, y: groundY(x, z), z, ry, scale: 0.84 }));
  instanceGLBProp(group, "models/props/concrete_road_barrier_02.glb", barrierPlacements, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // =========================================================================
  // 4. Photoscanned Real Conifers (Namsan Pines), Broadleaf Trees, Shrubs & Boulders!
  // =========================================================================
  const treeSpots = [];
  const pineSpots = [];

  // 석촌호수 벚꽃 둘레길 (38그루)
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * Math.PI * 2;
    treeSpots.push({ x: 1812 + Math.cos(a) * 66, z: 395 + Math.sin(a) * 44, v: "sakura", h: 5.8 + (i % 3) * 0.7 });
  }
  // 여의도 윤중로·한강공원 벚꽃 (28그루)
  for (let i = 0; i < 28; i++) {
    treeSpots.push({ x: -1540 + i * 20, z: -48 + Math.sin(i * 0.44) * 34, v: "sakura", h: 6.0 + (i % 3) * 0.6 });
  }
  // 서울숲 숲 (34그루 활엽 + 12그루 실사 소나무)
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 8;
    const r = 16 + (i / 34) * 98;
    const tx = 660 + Math.cos(a) * r;
    const tz = -408 + Math.sin(a) * r;
    if (i % 3 === 0) pineSpots.push({ x: tx, z: tz, h: 7.4 + (i % 3) * 1.0 });
    else treeSpots.push({ x: tx, z: tz, v: i % 4 === 0 ? "ginkgo" : "zelkova", h: 6.8 + (i % 3) * 0.9 });
  }
  // 남산 진짜 실사 침엽수/소나무 숲 (48그루 — Poly Haven CC0 pine_tree_seoul.glb!)
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 10;
    const r = 22 + (i / 48) * 158;
    pineSpots.push({ x: -208 + Math.cos(a) * r, z: -559 + Math.sin(a) * r, h: 7.2 + (i % 4) * 1.1 });
  }
  // 광화문 북악 기슭 & 사육신공원 소나무 (16그루)
  for (let i = 0; i < 8; i++) {
    pineSpots.push({ x: -460 + i * 16, z: -1240 - (i % 2) * 18, h: 7.6 + (i % 3) * 0.8 });
    pineSpots.push({ x: -920 + (i % 4) * 18, z: 280 + Math.floor(i / 4) * 24, h: 6.8 + (i % 3) * 0.7 });
  }
  // 강남 테헤란로·강남대로·영동대로·송파대로·세종대로·종로·여의대로 균형 잡힌 가로수 (Raycity-grade clean canopy sightlines!)
  for (const road of SEOUL_PATHS) {
    if (!heroBoulevardIds.has(road.id)) continue;
    const hw = (road.width || 11.4) * 0.5 + 2.45;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 28) continue;
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      const nx = -tz;
      const nz = tx;
      for (let d = 22; d < len - 18; d += 38) {
        const px = ax + tx * d;
        const pz = az + tz * d;
        for (const side of [-1, 1]) {
          const sx = px + nx * hw * side;
          const sz = pz + nz * hw * side;
          if (!isDryLand(sx, sz, 7.5)) continue;
          if (getClearanceToSeoulRoads(sx, sz) < 1.35) continue;
          treeSpots.push({ x: sx, z: sz, v: road.id === "road-sejongdaero" ? "ginkgo" : "zelkova", h: 6.2 + ((i + Math.round(d)) % 3) * 0.45, onBoulevard: true });
        }
      }
    }
  }

  const validTrees = treeSpots.filter(
    (t) =>
      Math.abs(t.x) <= halfBound &&
      Math.abs(t.z) <= halfBound &&
      sampleSeoulRiverCarve(t.x, t.z) >= -0.15 &&
      getClearanceToSeoulRoads(t.x, t.z) >= (t.onBoulevard ? 1.3 : 2.0)
  );
  if (validTrees.length) {
    const sakuraList = validTrees
      .filter((t) => t.v === "sakura")
      .map((t, i) => ({ x: t.x, y: groundY(t.x, t.z), z: t.z, ry: (i * 1.7) % 6.28, scale: t.h / 8.8 }));
    const greenList = validTrees
      .filter((t) => t.v !== "sakura")
      .map((t, i) => ({
        x: t.x,
        y: groundY(t.x, t.z),
        z: t.z,
        ry: (i * 1.37) % 6.28,
        scale: t.onBoulevard ? t.h / 11.4 : t.h / 9.8,
        color: t.v === "ginkgo" ? 0xe8cc7a : 0xd8ebd2,
      }));
    instanceGLBProp(group, "models/props/island_tree_01.glb", greenList, {
      castShadow: false,
      receiveShadow: true,
      category: "prop",
      materialTweak: (m) => {
        if (!m.isMeshStandardMaterial) return;
        m.flatShading = false;
        m.roughness = 0.92;
        m.metalness = 0.0;
        const n = (m.name || "").toLowerCase();
        if (n.includes("leaf") || n.includes("foliage") || n.includes("canopy") || !n.includes("bark")) {
          m.emissive.setHex(0x182b15);
          m.emissiveIntensity = 0.34;
        }
      },
    });
    instanceGLBProp(group, "models/props/jacaranda_tree.glb", sakuraList, {
      castShadow: false, receiveShadow: true, category: "prop",
    });
  }

  // Real Photoscanned Conifer Pines (Namsan, Bugaksan, Seoul Forest, Sayuksin Park)
  const validPines = pineSpots
    .filter(
      (t) =>
        Math.abs(t.x) <= halfBound &&
        Math.abs(t.z) <= halfBound &&
        sampleSeoulRiverCarve(t.x, t.z) >= -0.15 &&
        getClearanceToSeoulRoads(t.x, t.z) >= 2.2
    )
    .map((t, i) => {
      const s = t.h / 8.4;
      return {
        x: t.x,
        y: groundY(t.x, t.z) - 0.1,
        z: t.z,
        ry: (i * 1.93) % 6.28,
        sx: s * 1.32,
        sy: s,
        sz: s * 1.32,
      };
    });
  instanceGLBProp(group, "models/props/pine_tree_seoul.glb", validPines, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      m.transparent = false;
      m.alphaTest = 0.32;
      m.side = THREE.DoubleSide;
    },
  });

  // Photoscanned Park & Street-Tree Understory Shrubs + Lush Foliage Planted inside EVERY Planter Box!
  const shrubPlacements = [];
  for (let i = 0; i < planterSpots.length; i++) {
    const pl = planterSpots[i];
    shrubPlacements.push({
      x: pl.x,
      y: pl.y + 0.52,
      z: pl.z,
      ry: pl.ry + (i % 3) * 0.7,
      sx: 0.76,
      sy: 0.72,
      sz: 0.76,
    });
  }
  for (let i = 0; i < validTrees.length && shrubPlacements.length < 115; i += 3) {
    const t = validTrees[i];
    const ox = Math.cos(i * 2.1) * 1.5;
    const oz = Math.sin(i * 2.1) * 1.5;
    const sx = t.x + ox;
    const sz = t.z + oz;
    if (getClearanceToSeoulRoads(sx, sz) < 1.3 || sampleSeoulRiverCarve(sx, sz) < -0.1) continue;
    shrubPlacements.push({
      x: sx,
      y: groundY(sx, sz),
      z: sz,
      ry: (i * 1.1) % 6.28,
      scale: 0.72 + (i % 3) * 0.22,
    });
  }
  // Extra lush plaza shrubs around Gwanghwamun, Yeouido, Gangnam & Seokchon Lake
  for (const [sx, sz, sc] of [
    [-419, -1034, 0.9], [-419, -1060, 1.0], [-397, -1034, 0.9], [-397, -1060, 1.0],
    [474, 608, 0.85], [504, 639, 0.9], [-1346, 36, 0.95], [1768, 364, 1.0],
  ]) {
    if (isDryLand(sx, sz, 7.5) && getClearanceToSeoulRoads(sx, sz) >= 1.1) {
      shrubPlacements.push({ x: sx, y: groundY(sx, sz), z: sz, ry: sx * 0.1, scale: sc });
    }
  }
  instanceGLBProp(group, "models/props/shrub_04.glb", shrubPlacements, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      m.transparent = false;
      m.alphaTest = 0.30;
      m.side = THREE.DoubleSide;
    },
  });

  // Photoscanned Landscape Boulders (Namsan ridge, Han River banks, Seoul Forest, Seokchon Lake)
  const boulderPlacements = [];
  const boulderAnchors = [
    // Namsan mountain outcrops
    [-245, -595, 1.6], [-185, -520, 1.8], [-228, -510, 1.4], [-165, -585, 1.5], [-265, -545, 1.7],
    [-195, -610, 1.5], [-145, -545, 1.3], [-255, -618, 1.6],
    // Seoul Forest & Seokchon Lake garden rocks
    [645, -405, 1.2], [678, -418, 1.1], [666, -386, 1.3], [634, -424, 1.0],
    [1756, 386, 1.1], [1866, 398, 1.2], [1810, 442, 1.3], [1780, 344, 0.9],
    // Yeouido Park & Hangang riverside boulders
    [-1282, 74, 1.1], [-1305, 48, 1.0], [-1432, -62, 1.3], [-1395, -68, 1.2],
    [-1082, 228, 1.1], [-892, 312, 1.4], [-880, 292, 1.2],
    // Gwanghwamun & Gyeongbokgung garden stones
    [-424, -1148, 1.0], [-390, -1148, 1.0], [-432, -1178, 1.2], [-380, -1178, 1.2],
  ];
  for (let i = 0; i < boulderAnchors.length; i++) {
    const [bx, bz, sc] = boulderAnchors[i];
    if (Math.abs(bx) > halfBound || Math.abs(bz) > halfBound) continue;
    if (sampleSeoulRiverCarve(bx, bz) < -0.15 || getClearanceToSeoulRoads(bx, bz) < 2.2) continue;
    boulderPlacements.push({
      x: bx,
      y: groundY(bx, bz) - 0.12,
      z: bz,
      ry: (i * 1.45) % 6.28,
      scale: sc,
    });
  }
  instanceGLBProp(group, "models/props/boulder_01.glb", boulderPlacements, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // =========================================================================
  // 5. New CC0 Urban, Hangang Riverside & Night Plaza Landmarks (6 GPU Instanced Sets!)
  // =========================================================================
  // 5a. coffee_cart_01.glb는 원경/근접 시 하부 카트 메시 누락으로 에스프레소 머신만 떠 보이므로 제외한다.

  // 5b. Hangang Riverside Wooden Viewing Piers / Docks (Poly Haven CC0 modular_wooden_pier)
  const waterY = terrain?.waterLevel ?? -0.8;
  const pierAnchors = [
    [-1390, -108, 0.12], [-1340, -114, 0.12], [-1160, -78, 0.08],
    [-220, 224, -0.05], [140, -210, 0.10], [640, -345, 0.16],
    [1360, -120, -0.10], [1810, 356, 0.0],
  ];
  const pierSpots = pierAnchors
    .filter(([x, z]) => Math.abs(x) <= halfBound && Math.abs(z) <= halfBound)
    .map(([x, z, ry]) => ({ x, y: waterY - 0.18, z, ry, sx: 2.2, sy: 1.05, sz: 2.2 }));
  instanceGLBProp(group, "models/props/wooden_pier.glb", pierSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // 5c. Stadium & Night Plaza Floodlight Towers (Poly Haven CC0 flood_lights + night glow!)
  const floodlightRaw = [
    [1415, 290, 0.4], [1465, 265, -0.8], [1445, 345, 2.2], [1395, 335, 1.4], // 잠실 종합운동장
    [1752, 342, 0.2], [1786, 342, -0.2],                                      // 잠실 롯데 광장
    [-424, -1025, 1.57], [-392, -1065, -1.57],                                // 광화문 광장
    [-1358, 52, 0.3], [-1328, 30, -2.5],                                      // 여의도 광장
    [472, 608, 0.38], [504, 638, -2.75],                                      // 강남역 사거리 야간 조명
  ];
  const floodlightSpots = floodlightRaw
    .filter(([x, z]) => isDryLand(x, z, 8.0) && getClearanceToSeoulRoads(x, z) >= 1.2)
    .map(([x, z, ry]) => ({ x, y: groundY(x, z), z, ry, scale: 1.0 }));
  instanceGLBProp(group, "models/props/stadium_floodlight.glb", floodlightSpots, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      if (m.name && m.name.includes("FloodLampGlow")) nightGlowMats.push(m);
    },
  });

  // 5d. Tall Alpine Conifers / Fir Trees for Namsan, Seoul Forest & Olympic Park (Poly Haven CC0 fir_tree_01)
  const firRaw = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 6;
    const r = 38 + (i / 24) * 145;
    firRaw.push([-208 + Math.cos(a) * r, -559 + Math.sin(a) * r, 0.85 + (i % 3) * 0.16]);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    firRaw.push([660 + Math.cos(a) * 76, -408 + Math.sin(a) * 62, 0.82 + (i % 3) * 0.12]);
    firRaw.push([1985 + Math.cos(a) * 84, 240 + Math.sin(a) * 66, 0.86 + (i % 3) * 0.12]);
  }
  const firSpots = firRaw
    .filter(([x, z]) => Math.abs(x) <= halfBound && Math.abs(z) <= halfBound && sampleSeoulRiverCarve(x, z) >= -0.12 && getClearanceToSeoulRoads(x, z) >= 2.2)
    .map(([x, z, sc], i) => ({ x, y: groundY(x, z) - 0.12, z, ry: (i * 1.61) % 6.28, scale: sc }));
  instanceGLBProp(group, "models/props/fir_tree_seoul.glb", firSpots, {
    castShadow: false,
    receiveShadow: true,
    category: "prop",
    materialTweak: (m) => {
      m.transparent = false;
      m.alphaTest = 0.28;
      m.side = THREE.DoubleSide;
    },
  });

  // 5e. Authentic Seoul Road Cast-Iron Manhole Covers embedded flush along Hero Boulevards (Poly Haven CC0 water_manhole_cover)
  const manholeSpots = [];
  for (const road of SEOUL_PATHS) {
    if (!heroBoulevardIds.has(road.id)) continue;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1 && manholeSpots.length < 44; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 40) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (!isDryLand(mx, mz, 7.0)) continue;
      const roadY = terrain?.getWalkableHeightAt?.(mx, mz) ?? groundY(mx, mz);
      manholeSpots.push({ x: mx + 1.8, y: roadY + 0.19, z: mz, ry: (i * 1.1) % 6.28, scale: 1.05 });
    }
  }
  instanceGLBProp(group, "models/props/manhole_cover.glb", manholeSpots, {
    castShadow: false, receiveShadow: true, category: "prop",
  });

  // =========================================================================
  // 6. Raycity-Grade Crisp 3D Korean Protruding Vertical Neon Signs (돌출간판)
  //    + Storefront Signboxes + Korean Overhead Cantilever Traffic Signals (신호등)!
  // =========================================================================
  if (typeof document !== "undefined") {
    const signConfigs = [
      { text: "카페24시", bg: "#1e3a5f", fg: "#fef08a", accent: "#38bdf8" },
      { text: "편의점", bg: "#065f46", fg: "#ffffff", accent: "#34d399" },
      { text: "약 국", bg: "#1d4ed8", fg: "#ffffff", accent: "#93c5fd" },
      { text: "베이커리", bg: "#9a3412", fg: "#fff7ed", accent: "#fdba74" },
      { text: "치킨호프", bg: "#991b1b", fg: "#fef08a", accent: "#fca5a5" },
      { text: "안경원", bg: "#0f766e", fg: "#f0fdfa", accent: "#5eead4" },
      { text: "서 점", bg: "#312e81", fg: "#e0e7ff", accent: "#a5b4fc" },
      { text: "한의원", bg: "#451a03", fg: "#fde68a", accent: "#fbbf24" },
    ];
    const makeVertSignMat = (cfg) => {
      const c = document.createElement("canvas");
      c.width = 128; c.height = 384;
      const ctx = c.getContext("2d");
      ctx.fillStyle = cfg.bg;
      ctx.fillRect(0, 0, 128, 384);
      ctx.strokeStyle = cfg.accent;
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, 116, 372);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(10, 10, 108, 42);
      ctx.fillStyle = cfg.fg;
      ctx.font = "900 44px -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const chars = cfg.text.replace(/\s+/g, "").split("");
      const stepY = 310 / Math.max(1, chars.length);
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, 64, 52 + stepY * (idx + 0.5));
      });
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.12,
      });
      nightGlowMats.push(mat);
      return mat;
    };
    const vertFrameMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.45, metalness: 0.65 });
    // Protruding vertical sign sticks out PERPENDICULAR to road so front/back (+Z/-Z) faces oncoming drivers head-on!
    const vertGeo = new THREE.BoxGeometry(0.95, 3.1, 0.24);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.10, 6.4, 6);
    const signBuckets = signConfigs.map(() => []);
    const signPoles = [];
    let sIdx = 0;

    // Horizontal Korean Storefront Fascia Signboards (가로형 상가 간판 — iconic Raycity vibrant shopfront band!)
    const horizConfigs = [
      { text: "강변나라 · 베이커리", bg: "#ea580c", fg: "#fef08a", accent: "#fde047" },
      { text: "GS25 편의점 24시", bg: "#0284c7", fg: "#ffffff", accent: "#7dd3fc" },
      { text: "스타벅스 · 강남점", bg: "#065f46", fg: "#ffffff", accent: "#6ee7b7" },
      { text: "올리브영 · 뷰티", bg: "#4d7c0f", fg: "#fefce8", accent: "#bef264" },
      { text: "김밥천국 · 분식24", bg: "#b91c1c", fg: "#fef08a", accent: "#fca5a5" },
      { text: "교보문고 · 북카페", bg: "#1e3a8a", fg: "#ffffff", accent: "#93c5fd" },
      { text: "온누리 24시 약국", bg: "#0f766e", fg: "#ffffff", accent: "#5eead4" },
      { text: "파리바게뜨 · 카페", bg: "#1d4ed8", fg: "#fef3c7", accent: "#fbbf24" },
    ];
    const makeHorizSignMat = (cfg) => {
      const c = document.createElement("canvas");
      c.width = 512; c.height = 128;
      const ctx = c.getContext("2d");
      const grad = ctx.createLinearGradient(0, 0, 512, 128);
      grad.addColorStop(0, cfg.bg);
      grad.addColorStop(1, "#0f172a");
      ctx.fillStyle = cfg.bg;
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.fillRect(0, 96, 512, 32);
      ctx.strokeStyle = cfg.accent;
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, 502, 118);
      ctx.fillStyle = cfg.fg;
      ctx.font = "900 48px -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cfg.text, 256, 62);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 6;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.12,
      });
      nightGlowMats.push(mat);
      return mat;
    };
    const horizGeo = new THREE.BoxGeometry(0.24, 1.05, 5.4);
    const horizBuckets = horizConfigs.map(() => []);
    let hIdx = 0;

    for (const road of SEOUL_PATHS) {
      if (!heroBoulevardIds.has(road.id)) continue;
      const hwVert = (road.width || 11.4) * 0.5 + 4.35;
      const hwHoriz = (road.width || 11.4) * 0.5 + 4.95;
      const pts = road.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 28) continue;
        const tx = (bx - ax) / len;
        const tz = (bz - az) / len;
        const nx = -tz;
        const nz = tx;
        const ry = Math.atan2(tx, tz);
        for (let d = 16; d < len - 14; d += 30) {
          const px = ax + tx * d;
          const pz = az + tz * d;
          for (const side of [-1, 1]) {
            const sx = px + nx * hwVert * side;
            const sz = pz + nz * hwVert * side;
            if (!isDryLand(sx, sz, 7.5) || getClearanceToSeoulRoads(sx, sz) < 2.2) continue;
            const gy = groundY(sx, sz);
            const bucketId = Math.abs(Math.round(sx * 13 + sz * 29 + side * 3)) % signConfigs.length;
            if (signBuckets[bucketId].length < 28) {
              signBuckets[bucketId].push({ x: sx, y: gy + 4.7, z: sz, ry });
              signPoles.push({ x: sx + nx * 0.52 * side, y: gy + 3.2, z: sz + nz * 0.52 * side, ry });
            }
            sIdx++;
          }
        }
        // Place vibrant horizontal Korean shopfront fascia signs along sidewalk edges right above 1F height!
        for (let d = 12; d < len - 10; d += 14) {
          const px = ax + tx * d;
          const pz = az + tz * d;
          for (const side of [-1, 1]) {
            const hx = px + nx * hwHoriz * side;
            const hz = pz + nz * hwHoriz * side;
            if (!isDryLand(hx, hz, 7.5) || getClearanceToSeoulRoads(hx, hz) < 3.0) continue;
            const gy = groundY(hx, hz);
            const hb = Math.abs(Math.round(hx * 17 + hz * 31 + side * 5)) % horizConfigs.length;
            if (horizBuckets[hb].length < 36) {
              horizBuckets[hb].push({ x: hx, y: gy + 3.45, z: hz, ry });
            }
            hIdx++;
          }
        }
      }
    }

    for (let b = 0; b < signBuckets.length; b++) {
      const list = signBuckets[b];
      if (!list.length) continue;
      const faceMat = makeVertSignMat(signConfigs[b]);
      // +Z and -Z faces carry the crisp Korean sign text facing oncoming traffic!
      const inst = new THREE.InstancedMesh(vertGeo, [vertFrameMat, vertFrameMat, vertFrameMat, vertFrameMat, faceMat, faceMat], list.length);
      list.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      registerInstancedCulling([inst], list, { smallDetail: true });
    }
    for (let b = 0; b < horizBuckets.length; b++) {
      const list = horizBuckets[b];
      if (!list.length) continue;
      const hMat = makeHorizSignMat(horizConfigs[b]);
      // +X and -X faces point directly inward toward the street & sidewalk!
      const inst = new THREE.InstancedMesh(horizGeo, [hMat, hMat, vertFrameMat, vertFrameMat, vertFrameMat, vertFrameMat], list.length);
      list.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      registerInstancedCulling([inst], list, { smallDetail: true });
    }
    if (signPoles.length) {
      const pInst = new THREE.InstancedMesh(poleGeo, vertFrameMat, signPoles.length);
      signPoles.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pInst.setMatrixAt(idx, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      group.add(pInst);
      registerInstancedCulling([pInst], signPoles, { smallDetail: true });
    }

    // Authentic Korean Cantilever Overhead Traffic Lights (신호등) synced with SeoulStreetFlow!
    const hubSignalSpots = (flowTopo?.signalAnchors || []).filter((s) => isDryLand(s.x, s.z, 7.5));
    const outerSignalSpots = [
      { x: 644, z: 552, ry: Math.atan2(165, -64) },
      { x: 855, z: 472, ry: Math.atan2(165, -64) },
      { x: 1734, z: 282, ry: Math.atan2(253, -29) },
      { x: -417, z: -1012, ry: 0 },
      { x: -399, z: -1008, ry: Math.PI },
    ].filter((s) => isDryLand(s.x, s.z, 7.5) && !isNearHub(s.x, s.z));

    const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.36, metalness: 0.72 });
    const sigBoxMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.35 });

    // Hub-synchronized signals (3-aspect vehicle head + pedestrian signal box, driven by instanceColor)
    if (hubSignalSpots.length) {
      const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const postI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), sigPoleMat, hubSignalSpots.length);
      const armI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.12, 1.0, 8), sigPoleMat, hubSignalSpots.length);
      const boxI = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.54, 0.34), sigBoxMat, hubSignalSpots.length);
      const pedBoxI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.86, 0.30), sigBoxMat, hubSignalSpots.length);
      const ledGeo = new THREE.SphereGeometry(0.175, 8, 8);
      const pedLedGeo = new THREE.SphereGeometry(0.13, 8, 8);
      const rLedI = new THREE.InstancedMesh(ledGeo, ledMat, hubSignalSpots.length);
      const yLedI = new THREE.InstancedMesh(ledGeo, ledMat, hubSignalSpots.length);
      const gLedI = new THREE.InstancedMesh(ledGeo, ledMat, hubSignalSpots.length);
      const pedWalkI = new THREE.InstancedMesh(pedLedGeo, ledMat, hubSignalSpots.length);
      const pedWaitI = new THREE.InstancedMesh(pedLedGeo, ledMat, hubSignalSpots.length);

      const tmpCol = new THREE.Color();
      hubSignalSpots.forEach((s, idx) => {
        const gy = groundY(s.x, s.z);
        const armLen = s.armLen || 6.0;
        const headOffset = Math.max(2.8, armLen * 0.68);
        const rx = Math.cos(s.ry);
        const rz = -Math.sin(s.ry);
        dummy.position.set(s.x, gy + 3.1, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        postI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * (armLen * 0.5), gy + 5.85, s.z + rz * (armLen * 0.5));
        dummy.rotation.set(0, s.ry, Math.PI * 0.5);
        dummy.scale.set(1, armLen, 1);
        dummy.updateMatrix();
        armI.setMatrixAt(idx, dummy.matrix);

        dummy.scale.setScalar(1);
        dummy.position.set(s.x + rx * headOffset, gy + 5.75, s.z + rz * headOffset);
        dummy.rotation.set(0, s.ry, 0);
        dummy.updateMatrix();
        boxI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * (headOffset - 0.64), gy + 5.75, s.z + rz * (headOffset - 0.64));
        dummy.updateMatrix();
        rLedI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * headOffset, gy + 5.75, s.z + rz * headOffset);
        dummy.updateMatrix();
        yLedI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * (headOffset + 0.64), gy + 5.75, s.z + rz * (headOffset + 0.64));
        dummy.updateMatrix();
        gLedI.setMatrixAt(idx, dummy.matrix);

        // Pedestrian signal box mounted on pole at eye level (~2.7m)
        dummy.position.set(s.x, gy + 2.75, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.updateMatrix();
        pedBoxI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x, gy + 2.95, s.z);
        dummy.updateMatrix();
        pedWaitI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x, gy + 2.55, s.z);
        dummy.updateMatrix();
        pedWalkI.setMatrixAt(idx, dummy.matrix);

        rLedI.setColorAt(idx, tmpCol.setHex(SIG_COL_OFF));
        yLedI.setColorAt(idx, tmpCol.setHex(SIG_COL_OFF));
        gLedI.setColorAt(idx, tmpCol.setHex(SIG_COL_GREEN_ON));
        pedWalkI.setColorAt(idx, tmpCol.setHex(SIG_COL_OFF));
        pedWaitI.setColorAt(idx, tmpCol.setHex(SIG_COL_PED_WAIT));
      });
      [postI, armI, boxI, pedBoxI, rLedI, yLedI, gLedI, pedWalkI, pedWaitI].forEach((im) => {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.userData.isDynamic = true;
        im.frustumCulled = false;
        group.add(im);
      });
      _hubSignalRig = {
        items: hubSignalSpots,
        rLedI,
        yLedI,
        gLedI,
        pedWalkI,
        pedWaitI,
        lastVersion: -1,
        lastBlink: null,
      };
    }

    // Legacy static outer boulevard signals (non-hub intersections)
    if (outerSignalSpots.length) {
      const greenLed = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x10b981, emissiveIntensity: 1.8, roughness: 0.15 });
      const redLed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.5, roughness: 0.15 });
      nightGlowMats.push(greenLed, redLed);
      const postI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), sigPoleMat, outerSignalSpots.length);
      const armI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.12, 6.4, 8), sigPoleMat, outerSignalSpots.length);
      const boxI = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.52, 0.32), sigBoxMat, outerSignalSpots.length);
      const gLedI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 8), greenLed, outerSignalSpots.length);
      const rLedI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 8), redLed, outerSignalSpots.length);
      outerSignalSpots.forEach((s, idx) => {
        const gy = groundY(s.x, s.z);
        const rx = Math.cos(s.ry);
        const rz = -Math.sin(s.ry);
        dummy.position.set(s.x, gy + 3.1, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        postI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * 3.1, gy + 5.85, s.z + rz * 3.1);
        dummy.rotation.set(0, s.ry, Math.PI * 0.5);
        dummy.updateMatrix();
        armI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * 4.2, gy + 5.75, s.z + rz * 4.2);
        dummy.rotation.set(0, s.ry, 0);
        dummy.updateMatrix();
        boxI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * 4.75, gy + 5.75, s.z + rz * 4.75);
        dummy.updateMatrix();
        gLedI.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x + rx * 3.65, gy + 5.75, s.z + rz * 3.65);
        dummy.updateMatrix();
        rLedI.setMatrixAt(idx, dummy.matrix);
      });
      [postI, armI, boxI, gLedI, rLedI].forEach((im) => { im.instanceMatrix.needsUpdate = true; group.add(im); });
      registerInstancedCulling([postI, armI, boxI, gLedI, rLedI], outerSignalSpots, { smallDetail: false });
    }
  }

  // GPU Instanced 한국어 네온 간판 (4×2 아틀라스 + aSignTile 속성 동기화 컬링) + 옥상 적색 항공장애등
  // 실제 OSM 건물 외벽/지붕에 부착 (HD 지구는 mountHDDistrict()에서 개별 추가 부착)
  mountDistrictNeonSigns(group, terrain, osmBuildings, nightGlowMats, { maxSigns: 64, maxBeacons: 48 });

  return builtCount;
}
