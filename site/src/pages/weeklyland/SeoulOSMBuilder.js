import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ARCHETYPE_NAMES,
  getArchitecturalPBRMaterial,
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

function createOSMRoadTexture(kind = "major") {
  if (typeof document === "undefined") return null;
  const w = kind === "major" ? 512 : 256;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Korean granite-asphalt base with subtle aggregate variation
  ctx.fillStyle = kind === "major" ? "#303640" : kind === "bridge" ? "#3f4856" : "#3a404a";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    const gx = (i * 73) % w;
    const gy = (i * 137) % h;
    const shade = 40 + ((i * 19) % 28);
    ctx.fillStyle = `rgba(${shade},${shade + 4},${shade + 10},0.35)`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Concrete shoulder/curb edge + outer white lines
  if (kind === "major" || kind === "bridge") {
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(22, 0, 7, h);
    ctx.fillRect(w - 29, 0, 7, h);
    // Double yellow Korean center line
    ctx.fillStyle = "#facc15";
    ctx.fillRect(w * 0.5 - 9, 0, 5, h);
    ctx.fillRect(w * 0.5 + 4, 0, 5, h);
    // Dashed white lane dividers (4-lane feel)
    ctx.fillStyle = "rgba(241,245,249,0.9)";
    for (let y = 12; y < h; y += 64) {
      ctx.fillRect(w * 0.25 - 3, y, 6, 32);
      ctx.fillRect(w * 0.75 - 3, y, 6, 32);
    }
  } else {
    // Neighborhood street curb edge + faint dashed center line
    ctx.fillStyle = "#64748b";
    ctx.fillRect(0, 0, 8, h);
    ctx.fillRect(w - 8, 0, 8, h);
    ctx.fillStyle = "rgba(250,204,21,0.58)";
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

const OSM_GRID_N = 3;
let _activeDistrictChunks = [];

function updateChunkListCulling(chunks, camX, camZ, horizonM = 1350) {
  if (!chunks || !chunks.length) return;
  if (!Number.isFinite(camX) || !Number.isFinite(camZ)) return;
  const r = Math.max(120, Number.isFinite(horizonM) ? horizonM : 1350);
  const rSq = r * r;
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const dx = camX < ch.minX ? ch.minX - camX : camX > ch.maxX ? camX - ch.maxX : 0;
    const dz = camZ < ch.minZ ? ch.minZ - camZ : camZ > ch.maxZ ? camZ - ch.maxZ : 0;
    const vis = dx * dx + dz * dz <= rSq;
    if (ch.group.visible !== vis) {
      ch.group.visible = vis;
    }
  }
}

export function updateCulling(camX, camZ, horizonM = 1350) {
  updateChunkListCulling(_activeDistrictChunks, camX, camZ, horizonM);
}

/**
 * Extrudes 13,500+ REAL OpenStreetMap Seoul buildings across the entire 4600m Line 2 circle
 * into coarse 3x3 district clusters (up to 7 batched PBR archetypes per district, zero UV stretching),
 * with fast camera-horizon culling via updateCulling(camX, camZ, horizonM),
 * plus dense 3-tier textured OSM roads (major, local, bridge decks), rooftop AC units & red beacons!
 */
export function buildRealOSMSeoulDistricts(group, terrain, osmData, heroZones = [], nightGlowMats = [], options = {}) {
  if (!osmData || !Array.isArray(osmData.buildings) || !osmData.buildings.length) {
    _activeDistrictChunks = [];
    return { count: 0, renderedBuildings: [], districtChunks: [], updateCulling: () => {} };
  }
  const exBounds = options?.excludeBounds || null;
  const isExcluded = (x, z) =>
    Boolean(exBounds && x >= exBounds.minX && x <= exBounds.maxX && z >= exBounds.minZ && z <= exBounds.maxZ);

  const worldSize = terrain?.size || SEOUL_WORLD_SIZE;
  const worldHalf = worldSize * 0.5;
  const cellSize = worldSize / OSM_GRID_N;
  const halfBound = worldHalf - 35;
  const groundY = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.14, terrain.getHeightAt(x, z)) : 0);

  const cellCount = OSM_GRID_N * OSM_GRID_N;
  const cellBuckets = Array.from({ length: cellCount }, () => ARCHETYPE_NAMES.map(() => []));
  const cellBounds = Array.from({ length: cellCount }, () => ({
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  }));

  const hvacSpots = [];
  const rooftopModuleSpots = [];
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
    if (terrain && terrain.getHeightAt(cx, cz) > 12.0) continue;
    if (b.h < 3.4) continue;
    if (!isPolygonClearOfRoads(pts, 1.4)) continue;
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
    const cb = cellBounds[cellIdx];
    if (cx < cb.minX) cb.minX = cx;
    if (cx > cb.maxX) cb.maxX = cx;
    if (cz < cb.minZ) cb.minZ = cz;
    if (cz > cb.maxZ) cb.maxZ = cz;

    if (totalH >= 26 && rooftopModuleSpots.length < 85 && renderedBuildings.length % 3 === 0) {
      rooftopModuleSpots.push({ x: cx, y: gy + totalH, z: cz, s: Math.min(2.4, 1.15 + totalH * 0.014) });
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

  for (let cellIdx = 0; cellIdx < cellCount; cellIdx++) {
    const gx = cellIdx % OSM_GRID_N;
    const gz = Math.floor(cellIdx / OSM_GRID_N);
    const chunkGroup = new THREE.Group();
    chunkGroup.name = `SeoulOSM_District_${gx}_${gz}`;
    chunkGroup.userData.isDynamic = true;

    const archBuckets = cellBuckets[cellIdx];
    let meshCount = 0;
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
      chunkGroup.add(mesh);
      meshCount++;
    }

    if (meshCount > 0) {
      const cb = cellBounds[cellIdx];
      osmClustersRoot.add(chunkGroup);
      districtChunks.push({
        gx,
        gz,
        group: chunkGroup,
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

  // Clipped Real OSM Road Network (3-tier hierarchy: local alleys -> major arterials -> bridge decks, zero z-fighting!)
  if (Array.isArray(osmData.roads) && osmData.roads.length) {
    const majorGeos = [];
    const localGeos = [];
    const bridgeGeos = [];
    const osmWaterDeckSegs = [];
    const waterLevel = terrain?.waterLevel ?? SEOUL_WATER_LEVEL;
    const rawGroundH = (x, z) => (terrain ? terrain.getHeightAt(x, z) : 0);
    const waterDeckY = waterLevel + SEOUL_BRIDGE_DECK_OFFSET;

    for (const rawR of osmData.roads) {
      const road = unpackRoad(rawR);
      let pts = road.p;
      if (pts.length < 2) continue;
      if (exBounds && !road.isBridge) {
        const midPt = pts[Math.floor(pts.length * 0.5)];
        if (isExcluded(midPt[0], midPt[1])) continue;
      }
      const isLocal = !road.isBridge && road.cls >= 4;
      const halfW = isLocal
        ? Math.max(1.15, Math.min(2.3, road.w * 0.48))
        : Math.max(1.8, Math.min(4.8, road.w * 0.56));

      // 수상 OSM 교량만 deckY로 올리고 양단에 매끄러운 진입 경사로를 연결(육지 소형 교량은 도로면과 밀착해 공중 단차 제거)
      let elevArr = null;
      let isWaterBridge = false;
      if (road.isBridge) {
        const ramped = computeRampedPolylineElevations(pts, rawGroundH, waterLevel, {
          deckY: waterDeckY,
          rampLen: 20,
          forceBridge: false,
        });
        if (ramped.hasElevated) {
          isWaterBridge = true;
          const extPts = pts.slice();
          const extElev = Array.from(ramped.elev);
          const rampExt = 18;
          if (extElev[0] > ramped.groundH[0] + 0.25) {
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
          if (extElev[last] > rawGroundH(extPts[last][0], extPts[last][1]) + 0.25) {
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
          pts = extPts;
          elevArr = extElev;
          for (let i = 0; i < pts.length - 1; i++) {
            const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
            const mz = (pts[i][1] + pts[i + 1][1]) * 0.5;
            // 이미 17개 주요 교량 또는 간선도로 램프가 매끄럽게 덮고 있는 구간은 중복 OSM 조각 등록을 생략해 램프 조기 단차 방지
            if (terrain?.getBridgeDeckHeightAt?.(mx, mz, 1.5) != null) continue;
            osmWaterDeckSegs.push({
              ax: pts[i][0],
              az: pts[i][1],
              ay: elevArr[i],
              bx: pts[i + 1][0],
              bz: pts[i + 1][1],
              by: elevArr[i + 1],
              halfW: halfW + 1.0,
            });
          }
        }
      }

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
        dx /= len;
        dz /= len;
        const rx = -dz;
        const rz = dx;
        if (i > 0) accDist += Math.hypot(px - prev[0], pz - prev[1]);
        const gh = groundY(px, pz);
        const py = isWaterBridge
          ? Math.max(gh + 0.10, elevArr[i] + 0.16)
          : road.isBridge
            ? gh + 0.12
            : gh + (isLocal ? 0.06 : 0.09);
        positions.push(px - rx * halfW, py, pz - rz * halfW);
        positions.push(px + rx * halfW, py, pz + rz * halfW);
        uvs.push(0, accDist * (isLocal ? 0.10 : 0.08), 1, accDist * (isLocal ? 0.10 : 0.08));
      }

      const vCount = positions.length / 3;
      if (vCount < 4) continue;
      for (let i = 0; i < vCount - 2; i += 2) {
        // CCW upward-facing winding (+Y normal so FrontSide road ribbons are visible!)
        indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      if (isWaterBridge) bridgeGeos.push(normalizeGeo(g));
      else if (isLocal) localGeos.push(normalizeGeo(g));
      else majorGeos.push(normalizeGeo(g));
    }

    if (osmWaterDeckSegs.length && terrain?.registerExternalDeckSegments) {
      terrain.registerExternalDeckSegments(osmWaterDeckSegs);
    }

    if (localGeos.length) {
      const merged = mergeGeometries(localGeos, false);
      for (const g of localGeos) g.dispose();
      if (merged) {
        const localTex = createOSMRoadTexture("local");
        const mesh = new THREE.Mesh(
          merged,
          registerRainWetMaterial(
            new THREE.MeshStandardMaterial({
              map: localTex,
              color: localTex ? 0xffffff : 0x3a404a,
              roughness: 0.90,
              metalness: 0.04,
              polygonOffset: true,
              polygonOffsetFactor: -1,
            }),
            { dryRough: 0.90, wetRough: 0.22, dryEnv: 0.9, wetEnv: 2.1 }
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
          registerRainWetMaterial(
            new THREE.MeshStandardMaterial({
              map: majorTex,
              color: majorTex ? 0xffffff : 0x303640,
              roughness: 0.86,
              metalness: 0.05,
              polygonOffset: true,
              polygonOffsetFactor: -2,
            }),
            { dryRough: 0.86, wetRough: 0.17, dryEnv: 1.0, wetEnv: 2.35 }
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
            { dryRough: 0.80, wetRough: 0.18, dryEnv: 1.0, wetEnv: 2.3 }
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
