import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ARCHETYPE_NAMES,
  getArchitecturalPBRMaterial,
  enhanceRoadPBRMaterial,
  registerRainWetMaterial,
} from "./RealisticPBRMaterials.js";
import { instanceGLBProp } from "./SeoulUrbanBlocks.js";
import {
  sampleSeoulRiverCarve,
  isPolygonClearOfRoads,
  computeRampedPolylineElevations,
  SEOUL_SUBWAY_LINES,
  SEOUL_WORLD_SIZE,
  SEOUL_WATER_LEVEL,
  SEOUL_BRIDGE_DECK_OFFSET,
} from "./SeoulMapData.js";
import {
  clipPolylineOutsideBoxes,
  filterMicroRoadStubs,
  stitchRoadPolylines,
  subdividePolylineForTerrain,
  buildCleanRoadRibbonGeo,
  buildIntersectionPolygonGeo,
  detectRoadIntersections,
  isSegmentCoveredByMajorBridge,
  isWaterBridgeRedundantWithMajor,
  isStrayDeepRiverBridge,
} from "./SeoulRoadGeometry.js";

function normalizeGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== "position" && attr !== "normal" && attr !== "uv") {
      g.deleteAttribute(attr);
    }
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

/**
 * Decodes Schema v3 compact flat building array `[h, a, minH, x0, z0, x1, z1, ...]`
 * (and remains backward-compatible with v2 object `{ p, h, a }` format).
 */
function unpackBuilding(raw) {
  if (Array.isArray(raw)) {
    const h = Number(raw[0]) || 10;
    const a = Number(raw[1]) || 0;
    const minH = Number(raw[2]) || 0;
    const pts = [];
    for (let i = 3; i + 1 < raw.length; i += 2) {
      pts.push([raw[i], raw[i + 1]]);
    }
    return { p: pts, h, a, minH };
  }
  return { p: raw?.p || [], h: Number(raw?.h) || 10, a: Number(raw?.a) || 0, minH: Number(raw?.minH) || 0 };
}

/**
 * Unpacks Schema v3 compact road array `[w, c, b, x0, z0, x1, z1, ...]` or v2 `{ w, p }`.
 */
function unpackRoad(raw) {
  if (Array.isArray(raw)) {
    const w = Number(raw[0]) || 4;
    const cls = Number(raw[1]) || 2;
    const isBridge = raw[2] === 1;
    const pts = [];
    for (let i = 3; i + 1 < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
    return { w, cls, isBridge, p: pts };
  }
  return { w: Number(raw?.w) || 4, cls: 2, isBridge: false, p: raw?.p || [] };
}

let _osmInterTexCache = null;
function createOSMRoadTexture(kind = "major") {
  if (typeof document === "undefined") return null;
  if (kind === "intersection" && _osmInterTexCache) return _osmInterTexCache;
  const w = kind === "major" ? 512 : 256;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Korean granite-asphalt base with multi-scale mineral grain & worn tire tracks
  ctx.fillStyle = kind === "major" ? "#2e343e" : kind === "intersection" ? "#343b46" : kind === "bridge" ? "#3b4351" : "#363c46";
  ctx.fillRect(0, 0, w, h);
  const grainCount = kind === "intersection" ? 3200 : 2800;
  for (let i = 0; i < grainCount; i++) {
    const gx = (i * 73 + ((i * 19) & 31)) % w;
    const gy = (i * 137 + ((i * 13) & 15)) % h;
    const shade = 40 + ((i * 19) % 38);
    ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 8},0.34)`;
    ctx.fillRect(gx, gy, i % 6 === 0 ? 3 : 2, 2);
  }
  if (kind === "intersection") {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    _osmInterTexCache = tex;
    return tex;
  }
  for (const tx of kind === "major" || kind === "bridge" ? [0.16, 0.36, 0.64, 0.84] : [0.30, 0.70]) {
    const tg = ctx.createLinearGradient(w * (tx - 0.06), 0, w * (tx + 0.06), 0);
    tg.addColorStop(0.0, "rgba(15, 19, 25, 0.0)");
    tg.addColorStop(0.5, "rgba(15, 19, 25, 0.22)");
    tg.addColorStop(1.0, "rgba(15, 19, 25, 0.0)");
    ctx.fillStyle = tg;
    ctx.fillRect(w * (tx - 0.06), 0, w * 0.12, h);
  }

  // Subtle dark asphalt shoulder/curb edge + crisp lane lines
  if (kind === "major" || kind === "bridge") {
    ctx.fillStyle = "#4c5563";
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(12, 0, 5, h);
    ctx.fillRect(w - 17, 0, 5, h);
    // Double yellow Korean center line
    ctx.fillStyle = "#eab308";
    ctx.fillRect(w * 0.5 - 9, 0, 5, h);
    ctx.fillRect(w * 0.5 + 4, 0, 5, h);
    // Dashed white lane dividers (4-lane feel)
    ctx.fillStyle = "rgba(241,245,249,0.88)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.25 - 3, y, 6, 32);
      ctx.fillRect(w * 0.75 - 3, y, 6, 32);
    }
  } else {
    // Neighborhood street muted shoulder edge + faint dashed center line
    ctx.fillStyle = "#444c58";
    ctx.fillRect(0, 0, 4, h);
    ctx.fillRect(w - 4, 0, 4, h);
    ctx.fillStyle = "rgba(220,198,118,0.34)";
    for (let y = 16; y < h; y += 64) {
      ctx.fillRect(w * 0.5 - 3, y, 6, 28);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const OSM_GRID_N = 6;
const OSM_VIS_HYSTERESIS_M = 140;
const OSM_SHADOW_HYSTERESIS_M = 90;
const DETAIL_SHOW_M = 460;
const DETAIL_HIDE_M = 560;
let _activeDistrictChunks = [];
const _lastValidOSMCam = { x: NaN, z: NaN };

// Use the longest footprint edge as the heading of a cheap distant silhouette.
function buildFarBuilding(points, bottomY, height) {
  let ux = 1;
  let uz = 0;
  let longest = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = dx * dx + dz * dz;
    if (length > longest) {
      longest = length;
      const scale = 1 / Math.sqrt(length);
      ux = dx * scale;
      uz = dz * scale;
    }
  }
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of points) {
    const u = x * ux + z * uz;
    const v = z * ux - x * uz;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  const u = (minU + maxU) * 0.5;
  const v = (minV + maxV) * 0.5;
  return {
    x: u * ux - v * uz, y: bottomY + height * 0.5, z: u * uz + v * ux,
    width: maxU - minU, height, depth: maxV - minV, heading: -Math.atan2(uz, ux),
  };
}

function updateChunkListCulling(chunks, camX, camZ, horizonM = 1350) {
  if (!chunks || !chunks.length) return;
  let cx = camX;
  let cz = camZ;
  if (Number.isFinite(cx) && Number.isFinite(cz)) {
    _lastValidOSMCam.x = cx;
    _lastValidOSMCam.z = cz;
  } else if (Number.isFinite(_lastValidOSMCam.x)) {
    cx = _lastValidOSMCam.x;
    cz = _lastValidOSMCam.z;
  } else {
    return;
  }
  const rShow = Math.max(120, Number.isFinite(horizonM) ? horizonM : 1350);
  const rHide = rShow + OSM_VIS_HYSTERESIS_M;
  const rShowSq = rShow * rShow;
  const rHideSq = rHide * rHide;
  const shadowOnR = Math.min(rShow * 0.22, 165);
  const shadowOffR = shadowOnR + OSM_SHADOW_HYSTERESIS_M;
  const shadowOnSq = shadowOnR * shadowOnR;
  const shadowOffSq = shadowOffR * shadowOffR;

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const dx = cx < ch.minX ? ch.minX - cx : cx > ch.maxX ? cx - ch.maxX : 0;
    const dz = cz < ch.minZ ? ch.minZ - cz : cz > ch.maxZ ? cz - ch.maxZ : 0;
    const dSq = dx * dx + dz * dz;
    const wasVis = Boolean(ch.group.visible);
    const vis = wasVis ? dSq <= rHideSq : dSq <= rShowSq;
    if (ch.group.visible !== vis) {
      ch.group.visible = vis;
    }
    if (vis && ch.far) {
      const threshold = ch.detail.visible ? DETAIL_HIDE_M : DETAIL_SHOW_M;
      const detail = dSq <= threshold * threshold;
      ch.detail.visible = detail;
      ch.far.visible = !detail;
    }
    if (vis && ch.detail.visible && ch.meshes?.length) {
      const wantShadow = ch.shadowActive ? dSq <= shadowOffSq : dSq <= shadowOnSq;
      if (ch.shadowActive !== wantShadow) {
        ch.shadowActive = wantShadow;
        for (let mi = 0; mi < ch.meshes.length; mi++) {
          ch.meshes[mi].castShadow = wantShadow;
        }
      }
    }
  }
}

export function updateCulling(camX, camZ, horizonM = 1350) {
  updateChunkListCulling(_activeDistrictChunks, camX, camZ, horizonM);
}

/**
 * Extrudes 13,500+ REAL OpenStreetMap Seoul buildings across the entire 4600m Line 2 circle
 * into small spatial clusters with batched close façades and instanced distant silhouettes,
 * with fast camera-horizon culling via updateCulling(camX, camZ, horizonM),
 * plus dense 3-tier textured OSM roads (major, local, bridge decks), rooftop AC units & red beacons!
 */
export function buildRealOSMSeoulDistricts(group, terrain, osmData, heroZones = [], nightGlowMats = [], options = {}) {
  if (!osmData || !Array.isArray(osmData.buildings) || !osmData.buildings.length) {
    _activeDistrictChunks = [];
    return { count: 0, renderedBuildings: [], districtChunks: [], updateCulling: () => {} };
  }
  const exBoundsList = Array.isArray(options?.excludeBoundsList)
    ? options.excludeBoundsList.filter(Boolean)
    : options?.excludeBounds
      ? [options.excludeBounds]
      : [];
  const isExcluded = (x, z) => {
    for (let i = 0; i < exBoundsList.length; i++) {
      const eb = exBoundsList[i];
      if (x >= eb.minX && x <= eb.maxX && z >= eb.minZ && z <= eb.maxZ) return true;
    }
    return false;
  };

  const worldSize = terrain?.size || SEOUL_WORLD_SIZE;
  const worldHalf = worldSize * 0.5;
  const cellSize = worldSize / OSM_GRID_N;
  const halfBound = worldHalf - 35;
  const groundY = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.14, terrain.getHeightAt(x, z)) : 0);

  const cellCount = OSM_GRID_N * OSM_GRID_N;
  const cellBuckets = Array.from({ length: cellCount }, () => ARCHETYPE_NAMES.map(() => []));
  const farBuckets = Array.from({ length: cellCount }, () => []);
  const cellBounds = Array.from({ length: cellCount }, () => ({
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  }));

  const hvacSpots = [];
  const rooftopModuleSpots = [];
  const solarSpots = [];
  const beaconSpots = [];
  const renderedBuildings = [];

  // Pre-collect ONLY elevated/river-bridge subway segments for clearance (tunnel tracks stay underground!)
  const elevatedSubwaySegs = [];
  for (const line of SEOUL_SUBWAY_LINES) {
    const tpts = line.trackPoints || [];
    const count = line.closed ? tpts.length : tpts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = tpts[i];
      const b = tpts[(i + 1) % tpts.length];
      if ((a.y ?? -5) > 0.5 || (b.y ?? -5) > 0.5) {
        elevatedSubwaySegs.push([a.x, a.z, b.x, b.z]);
      }
    }
  }
  const nearElevatedRail = (x, z, pad = 5.0) => {
    for (const [ax, az, bx, bz] of elevatedSubwaySegs) {
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < pad) return true;
    }
    return false;
  };

  for (const rawB of osmData.buildings) {
    const b = unpackBuilding(rawB);
    const pts = b.p;
    if (!Array.isArray(pts) || pts.length < 3) continue;

    let cx = 0, cz = 0;
    for (const [px, pz] of pts) { cx += px; cz += pz; }
    cx /= pts.length;
    cz /= pts.length;

    if (Math.abs(cx) > halfBound || Math.abs(cz) > halfBound) continue;
    if (isExcluded(cx, cz)) continue;
    if (sampleSeoulRiverCarve(cx, cz) < -0.05) continue;
    if (pts.some(([px, pz]) => sampleSeoulRiverCarve(px, pz) < -0.05)) continue;
    if (terrain && terrain.getHeightAt(cx, cz) > 16.0) continue;
    if (b.h < 1.8) continue;
    if (!isPolygonClearOfRoads(pts, 0.35)) continue;
    if (nearElevatedRail(cx, cz, 4.8)) continue;

    // Skip polygons overlapping handcrafted Hero Landmark plots (Lotte Tower, COEX, 63, Parc1, Gyeongbokgung, etc.)
    let insideHero = false;
    for (const hz of heroZones) {
      if (Math.hypot(cx - hz.x, cz - hz.z) < (hz.r || 18)) {
        insideHero = true;
        break;
      }
    }
    if (insideHero) continue;

    const gy = groundY(cx, cz);
    const baseLift = Math.max(0, Math.min(b.h - 2.0, b.minH || 0));
    const totalH = Math.max(3.8, Math.min(115, b.h));
    const extDepth = Math.max(2.0, totalH - baseLift + (baseLift === 0 ? 1.8 : 0));

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: extDepth,
        bevelEnabled: false,
        steps: 1,
        curveSegments: 1,
      });
    } catch {
      continue;
    }

    geo.rotateX(-Math.PI / 2);
    geo.translate(0, gy + baseLift - (baseLift === 0 ? 1.8 : 0), 0);

    const archIdx = Math.max(0, Math.min(ARCHETYPE_NAMES.length - 1, b.a));
    const gx = Math.max(0, Math.min(OSM_GRID_N - 1, Math.floor((cx + worldHalf) / cellSize)));
    const gz = Math.max(0, Math.min(OSM_GRID_N - 1, Math.floor((cz + worldHalf) / cellSize)));
    const cellIdx = gz * OSM_GRID_N + gx;
    cellBuckets[cellIdx][archIdx].push(normalizeGeo(geo));
    farBuckets[cellIdx].push({
      ...buildFarBuilding(pts, gy + baseLift - (baseLift === 0 ? 1.8 : 0), extDepth),
      archIdx,
    });
    const cb = cellBounds[cellIdx];
    if (cx < cb.minX) cb.minX = cx;
    if (cx > cb.maxX) cb.maxX = cx;
    if (cz < cb.minZ) cb.minZ = cz;
    if (cz > cb.maxZ) cb.maxZ = cz;

    if (totalH >= 26 && rooftopModuleSpots.length < 85 && renderedBuildings.length % 3 === 0) {
      rooftopModuleSpots.push({ x: cx, y: gy + totalH, z: cz, s: Math.min(2.4, 1.15 + totalH * 0.014) });
    } else if (totalH >= 16 && totalH < 34 && solarSpots.length < 140 && renderedBuildings.length % 5 === 0) {
      solarSpots.push({ x: cx, y: gy + totalH, z: cz, s: Math.min(2.2, 0.9 + totalH * 0.03) });
    } else if (totalH >= 14 && hvacSpots.length < 260) {
      hvacSpots.push({ x: cx, y: gy + totalH, z: cz, s: Math.min(2.2, 0.9 + totalH * 0.02) });
    }
    if (totalH >= 32) {
      beaconSpots.push({ x: cx, y: gy + totalH + 1.2, z: cz });
    }

    renderedBuildings.push({ p: pts, h: totalH, a: archIdx, cx, cz });
  }

  const osmClustersRoot = new THREE.Group();
  osmClustersRoot.name = "SeoulOSM_DistrictClusters";
  osmClustersRoot.userData.isDynamic = true;
  const districtChunks = [];
  const farGeo = new THREE.BoxGeometry(1, 1, 1);
  const farMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const farDummy = new THREE.Object3D();
  const farColors = ARCHETYPE_NAMES.map(name => getArchitecturalPBRMaterial(name).color.clone().multiplyScalar(0.74));

  for (let cellIdx = 0; cellIdx < cellCount; cellIdx++) {
    const gx = cellIdx % OSM_GRID_N;
    const gz = Math.floor(cellIdx / OSM_GRID_N);
    const chunkGroup = new THREE.Group();
    chunkGroup.name = `SeoulOSM_District_${gx}_${gz}`;
    chunkGroup.userData.isDynamic = true;
    const detail = new THREE.Group();
    chunkGroup.add(detail);

    const archBuckets = cellBuckets[cellIdx];
    const chunkMeshes = [];
    for (let i = 0; i < archBuckets.length; i++) {
      const geos = archBuckets[i];
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, getArchitecturalPBRMaterial(ARCHETYPE_NAMES[i]));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `SeoulOSM_${ARCHETYPE_NAMES[i]}_${gx}_${gz}`;
      detail.add(mesh);
      chunkMeshes.push(mesh);
    }

    if (chunkMeshes.length > 0) {
      const cb = cellBounds[cellIdx];
      const silhouettes = farBuckets[cellIdx];
      const far = new THREE.InstancedMesh(farGeo, farMat, silhouettes.length);
      far.name = `SeoulOSM_Silhouette_${gx}_${gz}`;
      far.visible = false;
      silhouettes.forEach(({ x, y, z, width, height, depth, heading, archIdx }, idx) => {
        farDummy.position.set(x, y, z);
        farDummy.rotation.y = heading;
        farDummy.scale.set(width, height, depth);
        farDummy.updateMatrix();
        far.setMatrixAt(idx, farDummy.matrix);
        far.setColorAt(idx, farColors[archIdx]);
      });
      far.instanceMatrix.needsUpdate = true;
      far.instanceColor.needsUpdate = true;
      far.computeBoundingSphere();
      chunkGroup.add(far);
      osmClustersRoot.add(chunkGroup);
      districtChunks.push({
        gx,
        gz,
        group: chunkGroup,
        detail,
        far,
        meshes: chunkMeshes,
        shadowActive: true,
        minX: Number.isFinite(cb.minX) ? cb.minX : -worldHalf + gx * cellSize,
        maxX: Number.isFinite(cb.maxX) ? cb.maxX : -worldHalf + (gx + 1) * cellSize,
        minZ: Number.isFinite(cb.minZ) ? cb.minZ : -worldHalf + gz * cellSize,
        maxZ: Number.isFinite(cb.maxZ) ? cb.maxZ : -worldHalf + (gz + 1) * cellSize,
      });
    }
  }
  group.add(osmClustersRoot);
  _activeDistrictChunks = districtChunks;

  // Rooftop HVAC units (GPU-instanced Poly Haven GLB — 1 batch)
  if (hvacSpots.length) {
    instanceGLBProp(
      group,
      "models/props/exterior_aircon_unit.glb",
      hvacSpots.map((u, i) => ({ x: u.x, y: u.y, z: u.z, ry: (i % 4) * Math.PI * 0.5, scale: u.s })),
      { castShadow: false, receiveShadow: true, category: "prop" }
    );
  }

  // High-rise Rooftop Mechanical / HVAC Penthouse Modules (GPU-instanced OpenGame MIT/CC0 GLB — 1 batch)
  if (rooftopModuleSpots.length) {
    instanceGLBProp(
      group,
      "models/opengame/rooftop_module.glb",
      rooftopModuleSpots.map((u, i) => ({ x: u.x, y: u.y, z: u.z, ry: (i % 4) * Math.PI * 0.5, scale: u.s })),
      {
        castShadow: false,
        receiveShadow: true,
        category: "opengame",
        materialTweak: (m) => {
          if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
            m.color.setHex(0x64748b);
            m.roughness = 0.62;
            m.metalness = 0.42;
          }
        },
      }
    );
  }

  // Mid-rise rooftop solar array banks (1 InstancedMesh draw call for visual skyline variety)
  if (solarSpots.length) {
    const pvMat = new THREE.MeshStandardMaterial({
      color: 0x162b4a,
      roughness: 0.24,
      metalness: 0.62,
      envMapIntensity: 1.35,
    });
    const pvInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 1.55), pvMat, solarSpots.length);
    const pvDummy = new THREE.Object3D();
    solarSpots.forEach((u, idx) => {
      pvDummy.position.set(u.x, u.y + 0.42, u.z);
      pvDummy.rotation.set(0.28, (idx % 2) * Math.PI * 0.5, 0);
      pvDummy.scale.set(u.s, 1, u.s);
      pvDummy.updateMatrix();
      pvInst.setMatrixAt(idx, pvDummy.matrix);
    });
    pvInst.instanceMatrix.needsUpdate = true;
    pvInst.name = "SeoulOSM_RooftopSolar";
    group.add(pvInst);
  }

  // Skyscraper red aviation warning beacons (1 draw call!)
  if (beaconSpots.length) {
    const bInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.55, 6, 6),
      (() => {
        const m = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff2222, emissiveIntensity: 1.5, roughness: 0.2 });
        nightGlowMats.push(m);
        return m;
      })(),
      beaconSpots.length
    );
    const dummy = new THREE.Object3D();
    beaconSpots.forEach((u, idx) => {
      dummy.position.set(u.x, u.y, u.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bInst.setMatrixAt(idx, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  }

  // Clipped & Stitched Real OSM Road Network (twist-free miter/bevel ribbons, intersection pads,
  // automatic stream-crossing bridges, zero double-deck z-fighting with 17 primary Han River bridges!)
  if (Array.isArray(osmData.roads) && osmData.roads.length) {
    const majorGeos = [];
    const localGeos = [];
    const bridgeGeos = [];
    const osmWaterDeckSegs = [];
    const minorBridgePiers = [];
    const waterLevel = terrain?.waterLevel ?? SEOUL_WATER_LEVEL;
    const rawGroundH = (x, z) => (terrain ? terrain.getHeightAt(x, z) : 0);
    const waterDeckY = waterLevel + SEOUL_BRIDGE_DECK_OFFSET;
    const resolvedBridges = terrain?.getResolvedBridges?.() || [];

    const exactGroundY = (x, z) => {
      if (!terrain) return 0;
      const base = typeof terrain.getExactSurfaceHeightAt === "function" ? terrain.getExactSurfaceHeightAt(x, z) : terrain.getHeightAt(x, z);
      return Math.max(waterLevel + 0.14, base);
    };

    // 1. Unpack, drop dead-end micro-stubs, clip outside HD district boxes, and weld split MVT tile segments
    const unpackedRoads = [];
    for (const rawR of osmData.roads) {
      const r = unpackRoad(rawR);
      if (r.p.length < 2) continue;
      if (exBoundsList.length && !r.isBridge) {
        const clippedPieces = clipPolylineOutsideBoxes(r.p, exBoundsList, 0.5);
        for (const cp of clippedPieces) {
          unpackedRoads.push({ w: r.w, cls: r.cls, isBridge: false, oneway: 0, pts: cp });
        }
      } else {
        unpackedRoads.push({ w: r.w, cls: r.cls, isBridge: r.isBridge, oneway: 0, pts: r.p });
      }
    }
    const cleanUnpacked = filterMicroRoadStubs(unpackedRoads, 3.5);
    const stitchedRoads = stitchRoadPolylines(cleanUnpacked, { tol: 0.75, minDot: 0.35 });

    // 2. Detect intersections across non-HD outer Seoul
    const outerIntersections = [];
    const rawIntersections = detectRoadIntersections(stitchedRoads);
    for (const ix of rawIntersections) {
      if (isExcluded(ix.x, ix.z)) continue;
      if (rawGroundH(ix.x, ix.z) < waterLevel + 0.1) continue;
      if (isSegmentCoveredByMajorBridge([[ix.x - 1, ix.z], [ix.x + 1, ix.z]], resolvedBridges, 6, 4)) continue;
      outerIntersections.push(ix);
    }

    // 3. Build clean miter/bevel ribbons with exact BVH slope hugs, realistic widths & anti-Z-fight micro-jitter
    for (let rIdx = 0; rIdx < stitchedRoads.length; rIdx++) {
      const road = stitchedRoads[rIdx];
      let pts = road.pts;
      if (pts.length < 2) continue;

      // Suppress duplicate OSM bridge/road slivers directly overlapping, running parallel to the 17 primary bridges,
      // floating as stray viaduct segments inside deep Han River water, or truncated short stubs!
      let segTotalLen = 0;
      let deepRiverPts = 0;
      for (let pi = 0; pi < pts.length; pi++) {
        if (pi < pts.length - 1) {
          segTotalLen += Math.hypot(pts[pi + 1][0] - pts[pi][0], pts[pi + 1][1] - pts[pi][1]);
        }
        if (sampleSeoulRiverCarve(pts[pi][0], pts[pi][1]) < -0.55) deepRiverPts++;
      }
      const nearSeokchon = pts.some(([px, pz]) => Math.hypot((px - 1806) * 0.72, pz - 378) < 58);
      const crossesDeepHanRiver = deepRiverPts >= Math.max(2, Math.ceil(pts.length * 0.22));
      if (
        (road.isBridge && (segTotalLen < 14.0 || nearSeokchon || crossesDeepHanRiver)) ||
        (resolvedBridges.length &&
          (isSegmentCoveredByMajorBridge(pts, resolvedBridges, 14.0, 12.0) ||
            (road.isBridge && isWaterBridgeRedundantWithMajor(pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 90, endPad: 42 })) ||
            (road.isBridge && isStrayDeepRiverBridge(pts, sampleSeoulRiverCarve))))
      ) {
        continue;
      }

      // Skip non-bridge OSM roads whose bulk lies inside deep Han River water (eliminates Mapo-Seogang leftover horizontal grey line!)
      if (!road.isBridge) {
        let deepWaterCount = 0;
        for (let i = 0; i < pts.length; i++) {
          if (sampleSeoulRiverCarve(pts[i][0], pts[i][1]) < -0.55) deepWaterCount++;
        }
        if (deepWaterCount > 0) {
          if (deepWaterCount >= Math.max(1, Math.floor(pts.length * 0.4)) || isWaterBridgeRedundantWithMajor(pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 90, endPad: 36 })) {
            continue;
          }
          const dryPts = pts.filter(([px, pz]) => sampleSeoulRiverCarve(px, pz) >= -0.45);
          if (dryPts.length < 2) continue;
          pts = dryPts;
        }
      }

      // Subdivide tightly on sloped hills (Namsan/Bugaksan) so ribbons hug exact BVH triangles without tall retaining walls
      pts = subdividePolylineForTerrain(pts, 3.5, (ax, az, bx, bz) => {
        const ha = rawGroundH(ax, az);
        const hb = rawGroundH(bx, bz);
        const dist = Math.hypot(bx - ax, bz - az) || 1;
        return Math.abs(ha - hb) / dist > 0.035 || ha > 1.2 || hb > 1.2 || ha < waterLevel + 0.8 || hb < waterLevel + 0.8;
      });

      const isLocal = !road.isBridge && road.cls >= 4;
      const clsHalfW = [2.6, 2.3, 2.0, 1.65, 1.3, 1.05];
      const halfW = clsHalfW[Math.max(0, Math.min(5, Number(road.cls) || 3))] ?? 1.65;

      // Check whether this road crosses water (explicit bridge OR minor inland tributary — never promote Han River non-bridges!)
      let touchesWater = false;
      let touchesDeepHanRiver = false;
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        const rc = sampleSeoulRiverCarve(px, pz);
        if (rc < -0.55) touchesDeepHanRiver = true;
        if (rawGroundH(px, pz) < waterLevel + 0.3) {
          touchesWater = true;
        }
      }

      let elevArr = null;
      let isWaterBridge = false;
      if (road.isBridge || (touchesWater && !touchesDeepHanRiver)) {
        const ramped = computeRampedPolylineElevations(pts, rawGroundH, waterLevel, {
          deckY: road.isBridge ? waterDeckY : waterLevel + 1.15,
          rampLen: road.isBridge ? 20 : 12,
          forceBridge: false,
        });
        if (ramped.hasElevated) {
          isWaterBridge = true;
          const extPts = pts.slice();
          const extElev = Array.from(ramped.elev);
          const rampExt = road.isBridge ? 14 : 8;
          if (extElev[0] > ramped.groundH[0] + 0.25 && extPts.length >= 2) {
            const dx0 = extPts[1][0] - extPts[0][0];
            const dz0 = extPts[1][1] - extPts[0][1];
            const l0 = Math.hypot(dx0, dz0) || 1;
            const ax = extPts[0][0] - (dx0 / l0) * rampExt;
            const az = extPts[0][1] - (dz0 / l0) * rampExt;
            const ah = rawGroundH(ax, az);
            if (ah >= waterLevel + 0.15) {
              extPts.unshift([ax, az]);
              extElev.unshift(ah);
            }
          }
          const last = extPts.length - 1;
          if (extElev[last] > rawGroundH(extPts[last][0], extPts[last][1]) + 0.25 && extPts.length >= 2) {
            const dx1 = extPts[last][0] - extPts[last - 1][0];
            const dz1 = extPts[last][1] - extPts[last - 1][1];
            const l1 = Math.hypot(dx1, dz1) || 1;
            const bx = extPts[last][0] + (dx1 / l1) * rampExt;
            const bz = extPts[last][1] + (dz1 / l1) * rampExt;
            const bh = rawGroundH(bx, bz);
            if (bh >= waterLevel + 0.15) {
              extPts.push([bx, bz]);
              extElev.push(bh);
            }
          }
          if (
            resolvedBridges.length &&
            isWaterBridgeRedundantWithMajor(pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 36, endPad: 20 })
          ) {
            continue;
          }
          pts = extPts;
          elevArr = extElev;
          for (let i = 0; i < pts.length - 1; i++) {
            const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
            const mz = (pts[i][1] + pts[i + 1][1]) * 0.5;
            if (terrain?.getBridgeDeckHeightAt?.(mx, mz, 1.5) != null) continue;
            osmWaterDeckSegs.push({
              ax: pts[i][0],
              az: pts[i][1],
              ay: elevArr[i],
              bx: pts[i + 1][0],
              bz: pts[i + 1][1],
              by: elevArr[i + 1],
              halfW: halfW + 0.9,
            });
            // Collect lightweight piers under elevated tributary spans
            const my = (elevArr[i] + elevArr[i + 1]) * 0.5;
            if (rawGroundH(mx, mz) < waterLevel + 0.1 && my > waterLevel + 0.9 && minorBridgePiers.length < 240) {
              minorBridgePiers.push({ x: mx, topY: my - 0.3, z: mz, w: Math.min(halfW * 1.4, 3.2) });
            }
          }
        }
      }

      const isSloped = !isWaterBridge && pts.some(([px, pz]) => rawGroundH(px, pz) > 1.2);
      const yOff = isWaterBridge ? 0.16 : isSloped ? 0.14 : isLocal ? 0.122 : 0.168;
      const yJitter = ((rIdx % 7) - 3) * 0.0028;
      const g = buildCleanRoadRibbonGeo(pts, halfW, {
        elevFn: isWaterBridge ? (_px, _pz, i) => Math.max(groundY(_px, _pz) + 0.08, elevArr[i] ?? groundY(_px, _pz)) : null,
        groundHFn: isSloped ? exactGroundY : groundY,
        yOff,
        yJitter,
        uvScale: isLocal ? 0.12 : 0.09,
        maxMiter: 1.65,
        addSkirt: isSloped || touchesWater,
        skirtDepth: isSloped ? 0.45 : 0.55,
        isBridge: isWaterBridge,
        bridgeThickness: 0.52,
      });
      if (!g) continue;
      if (isWaterBridge) {
        if (
          resolvedBridges.length &&
          isWaterBridgeRedundantWithMajor(pts, resolvedBridges, sampleSeoulRiverCarve, { lateralPad: 36, endPad: 20 })
        ) {
          continue;
        }
        bridgeGeos.push(g);
      } else if (isLocal) {
        localGeos.push(g);
      } else {
        majorGeos.push(g);
      }
    }

    if (osmWaterDeckSegs.length && terrain?.registerExternalDeckSegments) {
      terrain.registerExternalDeckSegments(osmWaterDeckSegs);
    }

    // Instanced concrete piers beneath promoted stream bridges
    if (minorBridgePiers.length) {
      const pierMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ae, roughness: 0.84, metalness: 0.08 });
      const pierH = 4.6;
      const pInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, pierH, 1.2), pierMat, minorBridgePiers.length);
      const dummy = new THREE.Object3D();
      minorBridgePiers.forEach((p, idx) => {
        dummy.position.set(p.x, p.topY - pierH * 0.5, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.w, 1, 1);
        dummy.updateMatrix();
        pInst.setMatrixAt(idx, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      pInst.name = "SeoulOSM_MinorBridgePiers";
      group.add(pInst);
    }

    // Outer Seoul polygonized intersection asphalt pads via clustered convex-hull + earcut (masks crossing lanes cleanly!)
    if (outerIntersections.length) {
      const ixGeo = buildIntersectionPolygonGeo(outerIntersections, stitchedRoads, exactGroundY, {
        yOff: 0.206,
        uvScale: 0.12,
        maxCount: 3000,
        armPad: 0.08,
        clusterDist: 6.0,
        maxClusterRadius: 8.0,
      });
      if (ixGeo) {
        const interTex = createOSMRoadTexture("intersection");
        const interMat = enhanceRoadPBRMaterial(
          registerRainWetMaterial(
            new THREE.MeshStandardMaterial({
              ...(interTex ? { map: interTex } : {}),
              color: interTex ? 0xffffff : 0x343b46,
              roughness: 0.86,
              metalness: 0.05,
              polygonOffset: true,
              polygonOffsetFactor: -4,
            }),
            { dryRough: 0.86, wetRough: 0.17, dryEnv: 0.95, wetEnv: 2.35 }
          ),
          { puddleThreshold: 0.54, wearStrength: 0.14 }
        );
        const ixMesh = new THREE.Mesh(ixGeo, interMat);
        ixMesh.receiveShadow = true;
        ixMesh.renderOrder = 2;
        ixMesh.name = "SeoulOSM_Intersections";
        group.add(ixMesh);
      }
    }

    if (localGeos.length) {
      const merged = mergeGeometries(localGeos, false);
      for (const g of localGeos) g.dispose();
      if (merged) {
        const localTex = createOSMRoadTexture("local");
        const mesh = new THREE.Mesh(
          merged,
          enhanceRoadPBRMaterial(
            registerRainWetMaterial(
              new THREE.MeshStandardMaterial({
                map: localTex,
                color: localTex ? 0xffffff : 0x3a404a,
                roughness: 0.90,
                metalness: 0.04,
                polygonOffset: true,
                polygonOffsetFactor: -1,
              }),
              { dryRough: 0.90, wetRough: 0.20, dryEnv: 0.95, wetEnv: 2.2 }
            ),
            { puddleThreshold: 0.58 }
          )
        );
        mesh.receiveShadow = true;
        mesh.renderOrder = 0;
        mesh.name = "SeoulOSM_LocalRoads";
        group.add(mesh);
      }
    }
    if (majorGeos.length) {
      const merged = mergeGeometries(majorGeos, false);
      for (const g of majorGeos) g.dispose();
      if (merged) {
        const majorTex = createOSMRoadTexture("major");
        const mesh = new THREE.Mesh(
          merged,
          enhanceRoadPBRMaterial(
            registerRainWetMaterial(
              new THREE.MeshStandardMaterial({
                map: majorTex,
                color: majorTex ? 0xffffff : 0x303640,
                roughness: 0.86,
                metalness: 0.05,
                polygonOffset: true,
                polygonOffsetFactor: -2,
              }),
              { dryRough: 0.86, wetRough: 0.16, dryEnv: 1.0, wetEnv: 2.45 }
            ),
            { puddleThreshold: 0.54 }
          )
        );
        mesh.receiveShadow = true;
        mesh.renderOrder = 1;
        mesh.name = "SeoulOSM_SecondaryRoads";
        group.add(mesh);
      }
    }
    if (bridgeGeos.length) {
      const merged = mergeGeometries(bridgeGeos, false);
      for (const g of bridgeGeos) g.dispose();
      if (merged) {
        const bridgeTex = createOSMRoadTexture("bridge");
        const mesh = new THREE.Mesh(
          merged,
          enhanceRoadPBRMaterial(
            registerRainWetMaterial(
              new THREE.MeshStandardMaterial({
                map: bridgeTex,
                color: bridgeTex ? 0xffffff : 0x454e5c,
                roughness: 0.80,
                metalness: 0.14,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -2,
              }),
              { dryRough: 0.80, wetRough: 0.16, dryEnv: 1.0, wetEnv: 2.4 }
            ),
            { puddleThreshold: 0.58 }
          )
        );
        mesh.receiveShadow = true;
        mesh.renderOrder = 1;
        mesh.name = "SeoulOSM_BridgeDecks";
        group.add(mesh);
      }
    }
  }

  const updateBuildCulling = (camX, camZ, horizonM = 1350) => {
    updateChunkListCulling(districtChunks, camX, camZ, horizonM);
  };

  return {
    count: renderedBuildings.length,
    renderedBuildings,
    districtChunks,
    updateCulling: updateBuildCulling,
  };
}
