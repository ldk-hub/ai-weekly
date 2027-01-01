import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { STAGE_PALETTES, STAGE_IDS, getBiomeWeightsAt } from "./ParkThemeStages.js";
import {
  getRealisticRoadPBRSet,
  getRealisticGroundPBRSet,
  getRealisticWaterNormalMap,
  enhanceRoadPBRMaterial,
  registerRainWetMaterial,
} from "./RealisticPBRMaterials.js";
import { PlanarWaterReflector } from "./PlanarWaterReflector.js";
import { SeoulFlightTerrain } from "./SeoulFlightTerrain.js";
import {
  sampleSeoulRiverCarve,
  sampleSeoulLandmask,
  resolveSeoulBridgeSpans,
  sampleResolvedBridgesHeight,
  computeRampedPolylineElevations,
  isInsideAnyHDDistrict,
  isOnSeoulBridge,
  SEOUL_BRIDGES,
  SEOUL_WORLD_SIZE,
  SEOUL_WORLD_RES,
  SEOUL_WATER_LEVEL,
  SEOUL_BRIDGE_DECK_OFFSET,
  SEOUL_BRIDGE_RAMP_LEN,
} from "./SeoulMapData.js";

const PATH_STYLES = {
  sandstone: { main: 0xffffff, curb: 0x9aa3ae },
  wood: { main: 0xffffff, curb: 0x6e4323 },
  pastel_pink: { main: 0xffffff, curb: 0xd6cbc1 },
  brick: { main: 0xffffff, curb: 0x5c221b },
};

/**
 * Real-Geography Seoul 4600m x 4600m Terrain, Water & Arterial Road Engine
 * - Uses baked OpenFreeMap z=14 water/park landmask (exact Han River, Seokchon Lake, Saetgang, Seoul Forest, Olympic Park, Namsan!)
 * - Deep physical-sky-reflecting Han River water with layered animated wave normals
 * - Real bridge elevation across all 17 Han River & Saetgang bridges
 */
export class TerrainAndPathEngine {
  constructor(scene, terrainConfig, pathsConfig = [], options = {}) {
    this.scene = scene;
    this.size = terrainConfig?.size || SEOUL_WORLD_SIZE;
    this.res = terrainConfig?.resolution || SEOUL_WORLD_RES;
    this.waterLevel = terrainConfig?.waterLevel ?? SEOUL_WATER_LEVEL;
    this.hasRealOSMRoads = Boolean(options?.hasRealOSMRoads);
    this.heights = new Float32Array((this.res + 1) * (this.res + 1));
    this.terrainBVH = null;
    this._bvhRay = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));

    this.group = new THREE.Group();
    this.group.name = "WeeklySeoul_Terrain";
    this.scene.add(this.group);

    this.pathGroup = new THREE.Group();
    this.pathGroup.name = "WeeklySeoul_Paths";
    this.group.add(this.pathGroup);

    this.previewGroup = new THREE.Group();
    this.previewGroup.name = "WeeklySeoul_PathPreview";
    this.group.add(this.previewGroup);

    this.walkWaypoints = [];
    this.walkEdges = new Map();
    this._resolvedBridges = [];
    this._pathDeckSegments = [];
    this._externalDeckSegments = new Map();
    this._deckGrid = new Map();
    this._deckCell = 40;
    this._deckStamp = 0;
    this._waterTime = 0;
    this.themePalette = STAGE_PALETTES["sunlit-meadow"];
    this.unifiedBiomeMode = true;
    this._waterTintDay = new THREE.Color(0x1b4e6b);
    this._waterTintSunset = new THREE.Color(0x2b3e52);
    this._waterTintNight = new THREE.Color(0x163052);
    this._waterTintRain = new THREE.Color(0x22384a);

    this._initHeights(terrainConfig);
    this._flattenTerrainAlongRoads(pathsConfig);
    this._buildTerrainMesh();
    this._refreshResolvedBridges();
    this._buildWaterMesh();
    this.rebuildPaths(pathsConfig, { hasRealOSMRoads: this.hasRealOSMRoads });
  }

  setThemePalette(stageId) {
    this.themePalette = STAGE_PALETTES[stageId] || STAGE_PALETTES["sunlit-meadow"];
    if (!this.unifiedBiomeMode) {
      this._syncGeometryFromHeights();
    }
  }

  _initHeights(cfg) {
    const stride = this.res + 1;
    const saved = cfg?.heights;
    if (Array.isArray(saved) && saved.length === this.heights.length) {
      for (let i = 0; i < saved.length; i++) {
        this.heights[i] = Number(saved[i]) || 0;
      }
      return;
    }

    this.heights.fill(0);
    const hills = Array.isArray(cfg?.hills) ? cfg.hills : [];
    for (let iz = 0; iz <= this.res; iz++) {
      const wz = (iz / this.res - 0.5) * this.size;
      for (let ix = 0; ix <= this.res; ix++) {
        const wx = (ix / this.res - 0.5) * this.size;
        let h = 0;
        for (const hill of hills) {
          const dx = wx - hill.x;
          const dz = wz - hill.z;
          const d = Math.hypot(dx, dz);
          if (d < hill.radius) {
            const k = Math.cos((d / hill.radius) * Math.PI * 0.5);
            h += hill.height * k * k;
          }
        }
        // Carve exact real Han River, Seokchon Lake, Saetgang, Jungnangcheon, Anyangcheon & Dorimcheon!
        const riverCarve = sampleSeoulRiverCarve(wx, wz);
        if (riverCarve < 0) {
          h = Math.min(0, h) + riverCarve;
        }
        // Soft far northern Bukhansan backdrop skirt (keeps skyline enclosed naturally!)
        if (wz < -this.size * 0.42) {
          const t = (-wz - this.size * 0.42) / (this.size * 0.08);
          h += t * t * 18.0;
        }
        this.heights[iz * stride + ix] = Number(h.toFixed(3));
      }
    }
  }

  _buildTerrainMesh() {
    this.terrainGeo = new THREE.PlaneGeometry(this.size, this.size, this.res, this.res);
    this.terrainGeo.rotateX(-Math.PI / 2);

    const count = this.terrainGeo.attributes.position.count;
    this.colorAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.terrainGeo.setAttribute("color", this.colorAttr);

    const groundSet = getRealisticGroundPBRSet();
    const rep = Math.max(96, Math.round(this.size / 18));
    groundSet.map.repeat.set(rep, rep);
    groundSet.normalMap.repeat.set(rep, rep);
    if (groundSet.roughnessMap) groundSet.roughnessMap.repeat.set(rep, rep);

    this.terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: groundSet.map,
      normalMap: groundSet.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      ...(groundSet.roughnessMap ? { roughnessMap: groundSet.roughnessMap } : {}),
      roughness: 0.92,
      metalness: 0.02,
    });

    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.name = "ParkTerrainMesh";
    this.group.add(this.terrainMesh);

    this._syncGeometryFromHeights();
  }

  _buildWaterMesh() {
    const waterGeo = new THREE.PlaneGeometry(this.size, this.size, 64, 64);
    waterGeo.rotateX(-Math.PI / 2);

    this.waterTex = getRealisticWaterNormalMap();
    this.waterTex.repeat.set(160, 160);
    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b4e6b,
      normalMap: this.waterTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 0.42,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.95,
      transparent: true,
      opacity: 0.95,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = this.waterLevel;
    this.waterMesh.receiveShadow = true;
    this.waterMesh.name = "HanRiverWaterMesh";
    this.group.add(this.waterMesh);

    // 한강·석촌호수 실시간 0.5x RT 평면 반사 수면 (저사양/비활성 시 기존 HanRiverWaterMesh 폴백)
    this.planarWater = new PlanarWaterReflector(this.size, this.waterLevel, this.waterTex, {
      preset: "high",
      clipBias: 0.003,
    });
    this.group.add(this.planarWater);
    this.waterMesh.visible = false;
  }

  setPlanarReflectionEnabled(enabled, preset = "high") {
    if (!this.planarWater) return;
    this.planarWater.setQuality(preset);
    this.planarWater.setEnabled(enabled);
    const active = this.planarWater.isActive();
    if (this.waterMesh) this.waterMesh.visible = !active;
  }

  setReflectionExclusions(objects = []) {
    this.planarWater?.setReflectionExclusions(objects);
  }

  resizeReflection(w, h) {
    this.planarWater?.setSize(w, h);
  }

  getReflectionStats() {
    return this.planarWater?.getStats() || { active: false, preset: "low", rtWidth: 0, rtHeight: 0 };
  }

  /**
   * 도로 중심선을 따라 완만한 코사인 숄더(halfW + 10u)로 지형을 절·성토 평탄화한다.
   * 한강·지천 수역 및 17개 교량 반경 100u 이내 정점은 제외하여 교량 진입 경사로 연속성을 보호한다.
   */
  _flattenTerrainAlongRoads(pathsConfig = []) {
    if (!Array.isArray(pathsConfig) || !pathsConfig.length) return;
    const stride = this.res + 1;
    const half = this.size * 0.5;
    const cell = 32;
    const segGrid = new Map();

    for (const p of pathsConfig) {
      if (!p || !Array.isArray(p.points) || p.points.length < 2) continue;
      if (p.id === "road-gangbyeon" || p.id === "road-olympicdaero") continue;
      const hw = Math.max(3.2, (Number(p.width) || 8.0) * 0.5);
      const shoulder = hw + 10.0;
      for (let i = 0; i < p.points.length - 1; i++) {
        const a = p.points[i];
        const b = p.points[i + 1];
        const ax = Number(a[0]);
        const az = Number(a[1]);
        const bx = Number(b[0]);
        const bz = Number(b[1]);
        if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) continue;
        // 수역과 겹치는 구간은 제외
        if (sampleSeoulRiverCarve((ax + bx) * 0.5, (az + bz) * 0.5) < 0.05) continue;
        const hA = this.getHeightAt(ax, az);
        const hB = this.getHeightAt(bx, bz);
        if (hA < this.waterLevel + 0.5 || hB < this.waterLevel + 0.5) continue;
        // 평지는 건드리지 않고 경사·언덕(>= 0.8u) 구간만 보정
        if (Math.max(hA, hB) < 0.8 && Math.abs(hA - hB) < 0.35) continue;
        const minGx = Math.floor((Math.min(ax, bx) - shoulder) / cell);
        const maxGx = Math.floor((Math.max(ax, bx) + shoulder) / cell);
        const minGz = Math.floor((Math.min(az, bz) - shoulder) / cell);
        const maxGz = Math.floor((Math.max(az, bz) + shoulder) / cell);
        for (let gx = minGx; gx <= maxGx; gx++) {
          for (let gz = minGz; gz <= maxGz; gz++) {
            const k = `${gx},${gz}`;
            let arr = segGrid.get(k);
            if (!arr) { arr = []; segGrid.set(k, arr); }
            arr.push({ ax, az, bx, bz, hA, hB, hw, shoulder });
          }
        }
      }
    }
    if (!segGrid.size) return;

    const nearAnyBridge = (x, z) => {
      for (let i = 0; i < SEOUL_BRIDGES.length; i++) {
        const br = SEOUL_BRIDGES[i];
        const minX = Math.min(br.x1, br.x2) - 100;
        const maxX = Math.max(br.x1, br.x2) + 100;
        const minZ = Math.min(br.z1, br.z2) - 100;
        const maxZ = Math.max(br.z1, br.z2) + 100;
        if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
        const dx = br.x2 - br.x1;
        const dz = br.z2 - br.z1;
        const lenSq = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - br.x1) * dx + (z - br.z1) * dz) / lenSq));
        if (Math.hypot(x - (br.x1 + dx * t), z - (br.z1 + dz * t)) < 100) return true;
      }
      return false;
    };

    const nextHeights = new Float32Array(this.heights);
    for (let iz = 0; iz <= this.res; iz++) {
      const wz = (iz / this.res) * this.size - half;
      for (let ix = 0; ix <= this.res; ix++) {
        const wx = (ix / this.res) * this.size - half;
        const list = segGrid.get(`${Math.floor(wx / cell)},${Math.floor(wz / cell)}`);
        if (!list) continue;
        if (sampleSeoulRiverCarve(wx, wz) < 0.2) continue;
        if (nearAnyBridge(wx, wz)) continue;

        const idx = iz * stride + ix;
        const curH = this.heights[idx];
        if (curH < this.waterLevel + 0.5) continue;

        let bestW = 0;
        let targetH = curH;
        for (let s = 0; s < list.length; s++) {
          const seg = list[s];
          const dx = seg.bx - seg.ax;
          const dz = seg.bz - seg.az;
          const lenSq = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((wx - seg.ax) * dx + (wz - seg.az) * dz) / lenSq));
          const dist = Math.hypot(wx - (seg.ax + dx * t), wz - (seg.az + dz * t));
          if (dist > seg.shoulder) continue;
          let w = 1;
          if (dist > seg.hw) {
            const u = (dist - seg.hw) / Math.max(1e-4, seg.shoulder - seg.hw);
            w = 0.5 * (1 + Math.cos(u * Math.PI));
          }
          if (w > bestW) {
            bestW = w;
            targetH = seg.hA + (seg.hB - seg.hA) * t;
          }
        }
        if (bestW > 0.01) {
          // 급격한 절벽을 막기 위해 보정 폭을 최대 ±2.2u로 부드럽게 제한
          const delta = THREE.MathUtils.clamp((targetH - curH) * bestW * 0.65, -2.2, 2.2);
          nextHeights[idx] = Number((curH + delta).toFixed(3));
        }
      }
    }
    this.heights.set(nextHeights);
  }

  _rebuildTerrainBVH() {
    if (!this.terrainGeo) return;
    try {
      this.terrainBVH = new MeshBVH(this.terrainGeo, { maxLeafTris: 16 });
    } catch {
      this.terrainBVH = null;
    }
  }

  /**
   * three-mesh-bvh 가속 트리를 사용해 경사면(남산·북악산 등)의 정확한 삼각형 표면 높이를 O(log N)으로 반환한다.
   */
  getExactSurfaceHeightAt(x, z) {
    if (!this.terrainBVH) return this.getHeightAt(x, z);
    this._bvhRay.origin.set(x, 220, z);
    this._bvhRay.direction.set(0, -1, 0);
    const hit = this.terrainBVH.raycastFirst(this._bvhRay, THREE.DoubleSide);
    if (hit && hit.point && Number.isFinite(hit.point.y)) {
      return hit.point.y;
    }
    return this.getHeightAt(x, z);
  }

  _syncGeometryFromHeights() {
    const pos = this.terrainGeo.attributes.position;
    const col = this.colorAttr;
    const cRock = new THREE.Color(0x3a583e);
    const cPark = new THREE.Color(0x326436);
    const cBank = new THREE.Color(0x6e747c); // Han River concrete embankment edge
    const cBed = new THREE.Color(0x14334a);
    const cPlaza = new THREE.Color(0x8e8a82);
    const cUrban = new THREE.Color(0x898882);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const h = this.heights[i] || 0;
      pos.setY(i, h);
      const wx = pos.getX(i);
      const wz = pos.getZ(i);

      if (h < this.waterLevel - 0.15) {
        tmp.copy(cBed);
      } else if (h < this.waterLevel + 0.55) {
        // Han River concrete riprap / embankment stone transition (no harsh dirt-to-cyan seam!)
        const t = THREE.MathUtils.clamp((h - (this.waterLevel - 0.15)) / 0.7, 0, 1);
        tmp.copy(cBed).lerp(cBank, t);
      } else if (h > 4.0) {
        const rockMix = THREE.MathUtils.clamp((h - 4.0) / 18.0, 0, 1);
        tmp.copy(cPark).lerp(cRock, rockMix);
        // Subtle sunlit mountain ridge variance
        const ridge = 0.92 + Math.sin(wx * 0.03 + wz * 0.025) * 0.08;
        tmp.multiplyScalar(ridge);
      } else {
        const landCls = sampleSeoulLandmask(wx, wz);
        const inGwanghwamun = wx >= -445 && wx <= -370 && wz >= -1140 && wz <= -960;
        const inYeouidoPark = wx >= -1395 && wx <= -1355 && wz >= -60 && wz <= 140;
        const inOlympicPark = wx >= 1860 && wx <= 2120 && wz >= 140 && wz <= 360;
        if (landCls === 2 || inYeouidoPark || inOlympicPark) {
          // THREE.Color sRGB 변환으로 평지 공원이 네온 민트색으로 날아가지 않도록 보호
          const gVar = 0.90 + Math.sin(wx * 0.045) * 0.06 + Math.cos(wz * 0.05) * 0.05;
          tmp.copy(cPark).multiplyScalar(gVar);
        } else if (inGwanghwamun) {
          tmp.copy(cPlaza);
        } else {
          // THREE.Color sRGB 변환으로 도심 바닥이 눈밭처럼 하얗게 날아가지 않도록 보호
          const uVar = 0.94 + Math.sin(wx * 0.018) * 0.04 + Math.cos(wz * 0.021) * 0.04;
          tmp.copy(cUrban).multiplyScalar(uVar);
        }
      }
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
    this._rebuildTerrainBVH();
  }

  getHeightAt(x, z) {
    const half = this.size * 0.5;
    const fx = THREE.MathUtils.clamp((x + half) / this.size, 0, 1) * this.res;
    const fz = THREE.MathUtils.clamp((z + half) / this.size, 0, 1) * this.res;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(this.res, x0 + 1);
    const z1 = Math.min(this.res, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const stride = this.res + 1;

    const h00 = this.heights[z0 * stride + x0];
    const h10 = this.heights[z0 * stride + x1];
    const h01 = this.heights[z1 * stride + x0];
    const h11 = this.heights[z1 * stride + x1];

    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * tz;
  }

  updateFlightArea(x, z, active, nightFactor) {
    if (active) this.flightTerrain ??= new SeoulFlightTerrain(this);
    this.flightTerrain?.update(x, z, active, nightFactor);
  }

  getFlightHeightAt(x, z) {
    return this.flightTerrain?.heightAt(x, z) ?? this.getHeightAt(x, z);
  }

  _refreshResolvedBridges() {
    this._resolvedBridges = resolveSeoulBridgeSpans(
      (x, z) => this.getExactSurfaceHeightAt(x, z),
      this.waterLevel
    );
  }

  getResolvedBridges() {
    return this._resolvedBridges;
  }

  /**
   * OSM 수상 교량 등 외부 고가 주행 세그먼트를 지형 공용 덱 인덱스에 등록한다.
   * @param {Array<{ax:number, az:number, ay:number, bx:number, bz:number, by:number, halfW:number}>} segments
   */
  registerExternalDeckSegments(segments = [], source = "osm") {
    if (segments.length) this._externalDeckSegments.set(source, segments);
    else this._externalDeckSegments.delete(source);
    this._rebuildDeckGrid();
  }

  _rebuildDeckGrid() {
    const grid = new Map();
    const cell = this._deckCell;
    const insert = (list) => {
      for (const s of list || []) {
        const pad = (s.halfW || 4) + 2.5;
        const minX = Math.min(s.ax, s.bx) - pad;
        const maxX = Math.max(s.ax, s.bx) + pad;
        const minZ = Math.min(s.az, s.bz) - pad;
        const maxZ = Math.max(s.az, s.bz) + pad;
        const entry = {
          ax: s.ax,
          az: s.az,
          ay: s.ay,
          bx: s.bx,
          bz: s.bz,
          by: s.by,
          halfW: s.halfW || 4,
          pedestrian: Boolean(s.pedestrian),
          minX,
          maxX,
          minZ,
          maxZ,
          stamp: -1,
        };
        const gx0 = Math.floor(minX / cell);
        const gx1 = Math.floor(maxX / cell);
        const gz0 = Math.floor(minZ / cell);
        const gz1 = Math.floor(maxZ / cell);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const key = `${gx},${gz}`;
            let arr = grid.get(key);
            if (!arr) { arr = []; grid.set(key, arr); }
            arr.push(entry);
          }
        }
      }
    };
    insert(this._pathDeckSegments);
    for (const segments of this._externalDeckSegments.values()) insert(segments);
    this._deckGrid = grid;
    this._deckStamp = 0;
  }

  /**
   * 17개 한강·샛강 교량(양단 경사로 포함) + 수상 간선도로(강변북로·올림픽대로·테헤란로 등) +
   * OSM 수상 교량 상판 위의 연속 주행 높이를 O(1) 공간 격자로 조회한다.
   */
  getBridgeDeckHeightAt(x, z, pad = 0.2, ceiling = Infinity, walking = false) {
    let best = sampleResolvedBridgesHeight(this._resolvedBridges, x, z, pad, ceiling, walking);
    if (this._deckGrid.size > 0) {
      const gx = Math.floor(x / this._deckCell);
      const gz = Math.floor(z / this._deckCell);
      const list = this._deckGrid.get(`${gx},${gz}`);
      if (list) {
        this._deckStamp++;
        const stamp = this._deckStamp;
        for (const seg of list) {
          if (seg.stamp === stamp) continue;
          seg.stamp = stamp;
          if (seg.pedestrian && !walking) continue;
          if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
          const dx = seg.bx - seg.ax;
          const dz = seg.bz - seg.az;
          const len = Math.hypot(dx, dz);
          if (len < 1e-4) continue;
          const ux = dx / len;
          const uz = dz / len;
          const rx = x - seg.ax;
          const rz = z - seg.az;
          const proj = rx * ux + rz * uz;
          // 원형 엔드캡 돌출(halfW)이 앞뒤 인접 세그먼트 경사로 높이를 조기 스냅하지 않도록 축 방향 경계를 0.35m로 제한
          if (proj < -0.35 || proj > len + 0.35) continue;
          const perp = Math.abs(rx * -uz + rz * ux);
          if (perp <= seg.halfW + pad) {
            const t = Math.max(0, Math.min(1, proj / len));
            const y = seg.ay + (seg.by - seg.ay) * t;
            if (y <= ceiling && (best === null || y > best)) best = y;
          }
        }
      }
    }
    return best;
  }

  /**
   * 지형 + 모든 교량/경사로/수상 간선도로를 통합한 연속 주행 가능 높이를 반환한다.
   */
  getWalkableHeightAt(x, z, previousY = Infinity) {
    const h = this.getExactSurfaceHeightAt(x, z);
    const deckY = this.getBridgeDeckHeightAt(x, z, 0.18, previousY + 0.62, true);
    return Math.max(this.waterLevel + 0.15, h, deckY ?? -Infinity);
  }

  applyBrush(wx, wz, radius = 18, strength = 0.5, brushMode = "raise") {
    const stride = this.res + 1;
    let changed = false;
    for (let iz = 0; iz <= this.res; iz++) {
      const vz = (iz / this.res - 0.5) * this.size;
      for (let ix = 0; ix <= this.res; ix++) {
        const vx = (ix / this.res - 0.5) * this.size;
        const d = Math.hypot(vx - wx, vz - wz);
        if (d > radius) continue;
        const falloff = Math.cos((d / radius) * Math.PI * 0.5);
        const w = falloff * falloff;
        const idx = iz * stride + ix;
        let next = this.heights[idx];
        if (brushMode === "raise") next = Math.min(24, next + strength * w);
        else if (brushMode === "lower") next = Math.max(-4.5, next - strength * w);
        else if (brushMode === "pond") next = THREE.MathUtils.lerp(next, -2.6, Math.min(1, w * 0.45));
        else if (brushMode === "flatten") next = THREE.MathUtils.lerp(next, 0, Math.min(1, w * 0.55));
        if (Math.abs(next - this.heights[idx]) > 1e-4) {
          this.heights[idx] = Number(next.toFixed(3));
          changed = true;
        }
      }
    }
    if (changed) this._syncGeometryFromHeights();
    return changed;
  }

  exportHeightsArray() {
    return Array.from(this.heights);
  }

  syncFromConfig(terrainConfig, pathsConfig) {
    this.waterLevel = terrainConfig?.waterLevel ?? SEOUL_WATER_LEVEL;
    if (this.waterMesh) this.waterMesh.position.y = this.waterLevel;
    this._initHeights(terrainConfig);
    this._syncGeometryFromHeights();
    this._refreshResolvedBridges();
    this.flightTerrain?.refresh();
    this.rebuildPaths(pathsConfig || []);
  }

  rebuildPaths(pathsConfig, options = {}) {
    const hasRealOSMRoads = options?.hasRealOSMRoads ?? this.hasRealOSMRoads;
    this.hasRealOSMRoads = Boolean(hasRealOSMRoads);

    while (this.pathGroup.children.length > 0) {
      const ch = this.pathGroup.children.pop();
      safeDisposeObjectTree(ch);
    }
    this.walkWaypoints = [];
    this.walkNodePathId = [];
    this.walkEdges.clear();
    this._pathDeckSegments = [];

    // When real OSM roads & 17 unified Han River bridges are loaded, DO NOT paint
    // giant synthetic 60m+85m spline road slabs on top of real Seoul streets!
    // Still extract walkWaypoints & deck segments for navigation and AI routing.
    if (this.hasRealOSMRoads) {
      for (const pathDef of pathsConfig || []) {
        const pts = (pathDef.points || []).map(([x, z]) => new THREE.Vector3(x, this.getHeightAt(x, z) + 0.16, z));
        if (pts.length < 2) continue;
        const curve = new THREE.CatmullRomCurve3(pts, Boolean(pathDef.closed), "centripetal", 0.25);
        this._extractWalkNodes(curve, Math.max(12, Math.min(80, Math.round(curve.getLength() / 42))), Boolean(pathDef.closed), pathDef.id || `p-${this.walkWaypoints.length}`);
      }
      this._rebuildDeckGrid();
      if (this.walkWaypoints.length < 4) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this.walkWaypoints.push(new THREE.Vector3(Math.cos(a) * 40, 0, Math.sin(a) * 40));
          this.walkNodePathId.push("fallback");
        }
        for (let i = 0; i < 8; i++) this._linkNodes(i, (i + 1) % 8);
      }
      this._stitchIntersections(26.0);
      return;
    }

    // Offline fallback only: clipped synthetic arterial roads with normal Korean sidewalk width
    const hubPlazas = [
      { x: -407, z: -1060, w: 38, d: 130, style: "pastel_pink" }, // 광화문광장
      { x: -419, z: -841, w: 40, d: 36, style: "pastel_pink" },   // 서울광장
      { x: -1337, z: 96, w: 34, d: 32, style: "pastel_pink" },    // 여의도역 광장
      { x: 487, z: 623, w: 36, d: 36, style: "pastel_pink" },     // 강남역 사거리 광장
      { x: 1096, z: 387, w: 46, d: 38, style: "pastel_pink" },    // 삼성 COEX 광장
      { x: 1746, z: 290, w: 54, d: 42, style: "pastel_pink" },    // 잠실 롯데타워 광장
      { x: -1024, z: 262, w: 36, d: 28, style: "brick" },         // 노량진역 광장
    ];
    for (const hub of hubPlazas) {
      if (Math.abs(hub.x) > this.size * 0.48 || Math.abs(hub.z) > this.size * 0.48) continue;
      if (isInsideAnyHDDistrict(hub.x, hub.z, 10)) continue;
      const plazaSet = getRealisticRoadPBRSet(hub.style);
      const plazaMat = registerRainWetMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: plazaSet.map,
          normalMap: plazaSet.normalMap,
          normalScale: new THREE.Vector2(0.45, 0.45),
          ...(plazaSet.roughnessMap ? { roughnessMap: plazaSet.roughnessMap } : {}),
          roughness: 0.86,
          metalness: 0.05,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
        { dryRough: 0.86, wetRough: 0.22, dryEnv: 1.0, wetEnv: 2.15 }
      );
      const plazaMesh = new THREE.Mesh(new THREE.BoxGeometry(hub.w, 0.24, hub.d), plazaMat);
      plazaMesh.position.set(hub.x, Math.max(this.waterLevel + 0.35, this.getHeightAt(hub.x, hub.z) + 0.06), hub.z);
      plazaMesh.receiveShadow = true;
      this.pathGroup.add(plazaMesh);
    }

    for (const pathDef of pathsConfig || []) {
      const pts = (pathDef.points || []).map(([x, z]) => new THREE.Vector3(x, this.getHeightAt(x, z) + 0.16, z));
      if (pts.length < 2) continue;

      const palette = PATH_STYLES[pathDef.style] || PATH_STYLES.sandstone;
      const roadSet = getRealisticRoadPBRSet(pathDef.style || "sandstone");
      const curbSet = getRealisticRoadPBRSet("pastel_pink");
      const sidewalkMap = curbSet.map.clone();
      sidewalkMap.repeat.set(5, 1);
      sidewalkMap.needsUpdate = true;
      const pathMat = enhanceRoadPBRMaterial(
        registerRainWetMaterial(
          new THREE.MeshStandardMaterial({
            color: palette.main,
            map: roadSet.map,
            normalMap: roadSet.normalMap,
            normalScale: new THREE.Vector2(0.58, 0.58),
            ...(roadSet.roughnessMap ? { roughnessMap: roadSet.roughnessMap } : {}),
            roughness: 0.84,
            metalness: 0.06,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -3,
          }),
          { dryRough: 0.84, wetRough: 0.15, dryEnv: 1.0, wetEnv: 2.5 }
        ),
        { puddleThreshold: 0.54, wearStrength: 0.15 }
      );
      const curbMat = enhanceRoadPBRMaterial(
        registerRainWetMaterial(
          new THREE.MeshStandardMaterial({
            color: 0xdce2ea,
            map: sidewalkMap,
            normalMap: curbSet.normalMap,
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughness: 0.86,
            metalness: 0.04,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          }),
          { dryRough: 0.86, wetRough: 0.28, dryEnv: 0.9, wetEnv: 1.85 }
        ),
        { puddleThreshold: 0.62, wearStrength: 0.08, snowEdgeStrength: 0.55, isSidewalk: true }
      );

      const curve = new THREE.CatmullRomCurve3(pts, Boolean(pathDef.closed), "centripetal", 0.25);
      const samples = Math.max(48, Math.min(520, Math.round(curve.getLength() / 10)));
      const halfW = (pathDef.width || 10.0) * 0.5;
      const profile = this._sampleRampedRibbonProfile(curve, samples, halfW);
      // Clip visual road ribbons inside any HD district and over Han River bridges
      const outsideChunks = [];
      let curChunk = [];
      for (let i = 0; i < profile.samples.length; i++) {
        const s = profile.samples[i];
        const skipVisual = isInsideAnyHDDistrict(s.x, s.z, 14) || isOnSeoulBridge(s.x, s.z, 8);
        if (!skipVisual) {
          curChunk.push(s);
        } else {
          if (curChunk.length >= 2) outsideChunks.push(curChunk);
          curChunk = [];
        }
      }
      if (curChunk.length >= 2) outsideChunks.push(curChunk);

      for (const chunk of outsideChunks) {
        let chunkLen = 0;
        for (let i = 1; i < chunk.length; i++) {
          chunkLen += Math.hypot(chunk[i].x - chunk[i - 1].x, chunk[i].z - chunk[i - 1].z);
        }
        const subProfile = { samples: chunk, totalLen: Math.max(1, chunkLen) };
        const ribbonGeo = this._buildRibbonGeometryFromProfile(subProfile, halfW, 0.14);
        const mesh = new THREE.Mesh(ribbonGeo, pathMat);
        mesh.receiveShadow = true;
        mesh.renderOrder = 2;
        this.pathGroup.add(mesh);

        // Normal sidewalk curb width (1.8u = 9m) instead of oversized 8.5u (42.5m per side) slab
        const borderGeo = this._buildRibbonGeometryFromProfile(subProfile, halfW + 1.8, 0.02);
        const borderMesh = new THREE.Mesh(borderGeo, curbMat);
        borderMesh.receiveShadow = true;
        borderMesh.renderOrder = 1;
        this.pathGroup.add(borderMesh);
      }

      for (let i = 0; i < profile.samples.length - 1; i++) {
        const a = profile.samples[i];
        const b = profile.samples[i + 1];
        if (a.elev > a.groundH + 0.04 || b.elev > b.groundH + 0.04 || a.groundH < this.waterLevel + 0.35 || b.groundH < this.waterLevel + 0.35) {
          this._pathDeckSegments.push({
            ax: a.x,
            az: a.z,
            ay: a.elev,
            bx: b.x,
            bz: b.z,
            by: b.elev,
            halfW: halfW + 1.2,
          });
        }
      }

      this._extractWalkNodes(curve, Math.max(12, Math.min(80, Math.round(curve.getLength() / 42))), Boolean(pathDef.closed), pathDef.id || `p-${this.walkWaypoints.length}`);
    }

    // Clean Textured Korean Asphalt Intersection Boxes with 4-Way Crosswalks & Stop Bars (ZERO black slab or Z-seams!)
    const majorIntersections = [
      { x: 487.3, z: 622.7, w: 17.5, d: 17.5, ry: Math.atan2(165, -64) }, // 강남역 사거리
      { x: 1096, z: 387, w: 18.0, d: 18.0, ry: Math.atan2(165, -64) },   // 삼성역 COEX 사거리
      { x: 1746, z: 290, w: 18.5, d: 18.5, ry: Math.atan2(253, -29) },   // 잠실역 사거리
      { x: -408, z: -1010, w: 18.5, d: 18.5, ry: 0 },                    // 광화문 사거리
      { x: -419, z: -841, w: 17.5, d: 17.5, ry: 0 },                     // 시청 사거리
      { x: -1337, z: 96, w: 17.5, d: 17.5, ry: 0.12 },                   // 여의도역 사거리
      { x: -1024, z: 262, w: 16.5, d: 16.5, ry: 0.05 },                  // 노량진역 사거리
    ];
    const roadBaseSet = getRealisticRoadPBRSet("sandstone");
    let interTex = null;
    if (typeof document !== "undefined") {
      const ic = document.createElement("canvas");
      ic.width = 512; ic.height = 512;
      const ictx = ic.getContext("2d");
      // Match exact medium-dark Korean road tarmac value & subtle stone aggregate grain!
      ictx.fillStyle = "#586272";
      ictx.fillRect(0, 0, 512, 512);
      for (let k = 0; k < 2600; k++) {
        const gx = (k * 97) % 512;
        const gy = (k * 173 + Math.floor(k / 5) * 31) % 512;
        const v = k % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(10,14,20,0.08)";
        ictx.fillStyle = v;
        ictx.fillRect(gx, gy, 3, 3);
      }
      // Subtle intersection diamond guide + crisp 4-way white Korean zebra crosswalks & stop bars!
      ictx.strokeStyle = "rgba(226, 232, 240, 0.24)";
      ictx.lineWidth = 4;
      ictx.setLineDash([16, 16]);
      ictx.strokeRect(122, 122, 268, 268);
      ictx.setLineDash([]);
      ictx.fillStyle = "rgba(241, 245, 249, 0.86)";
      // Top & Bottom crosswalks
      for (let s = 110; s <= 386; s += 26) {
        ictx.fillRect(s, 22, 14, 64);
        ictx.fillRect(s, 426, 14, 64);
      }
      ictx.fillRect(98, 96, 316, 6);
      ictx.fillRect(98, 410, 316, 6);
      // Left & Right crosswalks
      for (let s = 110; s <= 386; s += 26) {
        ictx.fillRect(22, s, 64, 14);
        ictx.fillRect(426, s, 64, 14);
      }
      ictx.fillRect(96, 98, 6, 316);
      ictx.fillRect(410, 98, 6, 316);
      interTex = new THREE.CanvasTexture(ic);
      interTex.colorSpace = THREE.SRGBColorSpace;
      interTex.anisotropy = 8;
    }
    const interMat = enhanceRoadPBRMaterial(
      registerRainWetMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xdce3ec,
          ...(interTex ? { map: interTex } : {}),
          normalMap: roadBaseSet.normalMap,
          normalScale: new THREE.Vector2(0.48, 0.48),
          roughness: 0.84,
          metalness: 0.06,
          polygonOffset: true,
          polygonOffsetFactor: -5,
        }),
        { dryRough: 0.84, wetRough: 0.15, dryEnv: 1.0, wetEnv: 2.5 }
      ),
      { puddleThreshold: 0.52, wearStrength: 0.16 }
    );
    const interGeo = new THREE.PlaneGeometry(1, 1);
    interGeo.rotateX(-Math.PI / 2);
    for (const ix of majorIntersections) {
      if (Math.abs(ix.x) > this.size * 0.48 || Math.abs(ix.z) > this.size * 0.48) continue;
      const iy = Math.max(this.waterLevel + 0.35, this.getHeightAt(ix.x, ix.z)) + 0.328;
      const im = new THREE.Mesh(interGeo, interMat);
      im.position.set(ix.x, iy, ix.z);
      im.rotation.y = ix.ry;
      im.scale.set(ix.w, 1, ix.d);
      im.receiveShadow = true;
      im.renderOrder = 3;
      this.pathGroup.add(im);
    }

    this._rebuildDeckGrid();

    if (this.walkWaypoints.length < 4) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.walkWaypoints.push(new THREE.Vector3(Math.cos(a) * 40, 0, Math.sin(a) * 40));
        this.walkNodePathId.push("fallback");
      }
      for (let i = 0; i < 8; i++) this._linkNodes(i, (i + 1) % 8);
    }
    this._stitchIntersections(26.0);
  }

  setPathPreview(points = []) {
    while (this.previewGroup.children.length > 0) {
      const ch = this.previewGroup.children.pop();
      ch.geometry?.dispose?.();
      ch.material?.dispose?.();
    }
    if (!points.length) return;
    const pinGeo = new THREE.SphereGeometry(0.6, 10, 10);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const linePts = [];
    for (const [x, z] of points) {
      const y = Math.max(this.waterLevel + 0.25, this.getHeightAt(x, z)) + 0.4;
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.set(x, y, z);
      this.previewGroup.add(pin);
      linePts.push(new THREE.Vector3(x, y, z));
    }
    if (linePts.length >= 2) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      this.previewGroup.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xfacc15 })));
    }
  }

  _sampleRampedRibbonProfile(curve, samples, halfW) {
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const right = new THREE.Vector3();
    const totalLen = Math.max(10, curve.getLength());
    const rawPts = [];
    const frames = [];

    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const p = curve.getPointAt(u);
      curve.getTangentAt(u, tangent);
      tangent.y = 0;
      if (tangent.lengthSq() < 1e-5) tangent.set(0, 0, 1);
      tangent.normalize();
      right.crossVectors(tangent, up).normalize();
      rawPts.push([p.x, p.z]);
      frames.push({ u, x: p.x, z: p.z, rx: right.x, rz: right.z });
    }

    // 좌·우 차선 끝단 중 어느 한쪽이라도 수면에 걸리면 수면 교량 구간으로 판정
    const sampleMinH = (x, z, idx) => {
      const f = frames[idx];
      const hC = this.getHeightAt(x, z);
      const hL = this.getHeightAt(x - f.rx * halfW, z - f.rz * halfW);
      const hR = this.getHeightAt(x + f.rx * halfW, z + f.rz * halfW);
      return Math.min(hC, hL, hR);
    };
    let cursor = 0;
    const ramped = computeRampedPolylineElevations(
      rawPts,
      (x, z) => sampleMinH(x, z, cursor++),
      this.waterLevel,
      { deckY: this.waterLevel + SEOUL_BRIDGE_DECK_OFFSET, rampLen: SEOUL_BRIDGE_RAMP_LEN }
    );

    const out = [];
    for (let i = 0; i <= samples; i++) {
      const f = frames[i];
      const hC = this.getHeightAt(f.x, f.z);
      const hL = this.getHeightAt(f.x - f.rx * halfW, f.z - f.rz * halfW);
      const hR = this.getHeightAt(f.x + f.rx * halfW, f.z + f.rz * halfW);
      const brY = sampleResolvedBridgesHeight(this._resolvedBridges, f.x, f.z, 2.0);
      const elev = Math.max(ramped.elev[i], brY ?? -Infinity, hC);
      out.push({
        u: f.u,
        x: f.x,
        z: f.z,
        rx: f.rx,
        rz: f.rz,
        groundH: Math.min(hC, hL, hR),
        elev,
        hL,
        hR,
      });
    }
    return { totalLen, samples: out };
  }

  _buildRibbonGeometryFromProfile(profile, halfW, yOffset = 0.0) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const vTiles = profile.totalLen / 14.0;
    const list = profile.samples;

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const lx = s.x - s.rx * halfW;
      const lz = s.z - s.rz * halfW;
      const rx = s.x + s.rx * halfW;
      const rz = s.z + s.rz * halfW;
      const baseElev = s.elev;
      const ly = Math.max(baseElev, s.hL) + 0.18 + yOffset;
      const ry = Math.max(baseElev, s.hR) + 0.18 + yOffset;

      positions.push(lx, ly, lz, rx, ry, rz);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, s.u * vTiles, 1, s.u * vTiles);

      if (i < list.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  _extractWalkNodes(curve, count, closed, pathId = "path") {
    const startIdx = this.walkWaypoints.length;
    for (let i = 0; i < count; i++) {
      const u = closed ? i / count : i / Math.max(1, count - 1);
      const p = curve.getPointAt(u);
      p.y = this.getWalkableHeightAt(p.x, p.z);
      this.walkWaypoints.push(p);
      this.walkNodePathId.push(pathId);
    }
    for (let i = 0; i < count; i++) {
      const cur = startIdx + i;
      const next = i + 1 < count ? startIdx + i + 1 : closed ? startIdx : -1;
      if (next >= 0) this._linkNodes(cur, next);
    }
  }

  _stitchIntersections(maxDist = 26.0) {
    const n = this.walkWaypoints.length;
    const maxSq = maxDist * maxDist;
    for (let i = 0; i < n; i++) {
      const pi = this.walkWaypoints[i];
      const pidI = this.walkNodePathId[i];
      for (let j = i + 1; j < n; j++) {
        if (this.walkNodePathId[j] === pidI) continue;
        const pj = this.walkWaypoints[j];
        const dx = pi.x - pj.x;
        const dz = pi.z - pj.z;
        if (dx * dx + dz * dz <= maxSq) this._linkNodes(i, j);
      }
    }
  }

  _linkNodes(a, b) {
    if (!this.walkEdges.has(a)) this.walkEdges.set(a, []);
    if (!this.walkEdges.has(b)) this.walkEdges.set(b, []);
    const listA = this.walkEdges.get(a);
    const listB = this.walkEdges.get(b);
    if (!listA.includes(b)) listA.push(b);
    if (!listB.includes(a)) listB.push(a);
  }

  findNearestWaypointIndex(x, z) {
    let bestIdx = 0;
    let bestSq = Infinity;
    for (let i = 0; i < this.walkWaypoints.length; i++) {
      const p = this.walkWaypoints[i];
      const dSq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (dSq < bestSq) { bestSq = dSq; bestIdx = i; }
    }
    return { index: bestIdx, dist: Math.sqrt(bestSq), position: this.walkWaypoints[bestIdx] };
  }

  findPathRoute(startIdx, goalIdx) {
    const n = this.walkWaypoints.length;
    if (startIdx < 0 || goalIdx < 0 || startIdx >= n || goalIdx >= n) return [];
    if (startIdx === goalIdx) return [goalIdx];
    const visited = new Uint8Array(n);
    const parent = new Int32Array(n).fill(-1);
    const queue = [startIdx];
    visited[startIdx] = 1;
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goalIdx) break;
      const neighbors = this.walkEdges.get(cur);
      if (!neighbors) continue;
      for (const nxt of neighbors) {
        if (!visited[nxt]) { visited[nxt] = 1; parent[nxt] = cur; queue.push(nxt); }
      }
    }
    if (!visited[goalIdx]) return [];
    const route = [];
    for (let cur = goalIdx; cur !== -1 && cur !== startIdx; cur = parent[cur]) route.push(cur);
    route.reverse();
    return route;
  }

  getWaypointPosition(index) {
    return this.walkWaypoints[index] || this.walkWaypoints[0] || new THREE.Vector3(0, 0, 0);
  }

  getRandomWaypoint() {
    if (!this.walkWaypoints.length) return { index: 0, position: new THREE.Vector3(0, 0, 0) };
    const idx = Math.floor(Math.random() * this.walkWaypoints.length);
    return { index: idx, position: this.walkWaypoints[idx] };
  }

  getNextWaypoint(currentIndex) {
    const neighbors = this.walkEdges.get(currentIndex);
    if (!neighbors || !neighbors.length) return this.getRandomWaypoint();
    const nextIdx = neighbors[Math.floor(Math.random() * neighbors.length)];
    return { index: nextIdx, position: this.walkWaypoints[nextIdx] };
  }

  update(dt, isNight, opts = null) {
    this._waterTime += dt;
    if (this.waterTex) {
      this.waterTex.offset.x = (this._waterTime * 0.04) % 1;
      this.waterTex.offset.y = (this._waterTime * 0.015) % 1;
    }
    if (this.waterMesh && this.waterMat) {
      const k = Math.min(1, dt * 3.0);
      const timeKey = opts?.timeKey || (isNight ? "night" : "day");
      const isRaining = Boolean(opts?.isRaining);
      this.waterMesh.position.y = this.waterLevel + Math.sin(this._waterTime * 1.2) * 0.03;
      const targetColor = timeKey === "night"
        ? this._waterTintNight
        : isRaining
          ? this._waterTintRain
          : timeKey === "sunset"
            ? this._waterTintSunset
            : this._waterTintDay;
      this.waterMat.color.lerp(targetColor, k);
      // 안전 PMREM(_nightSafeRT) 적용 상태에서 실키한 야간 한강 반사를 복원한다.
      const targetRough = timeKey === "night" ? 0.22 : isRaining ? 0.22 : timeKey === "sunset" ? 0.16 : 0.14;
      const targetCoat = timeKey === "night" ? 0.32 : isRaining ? 0.30 : 0.42;
      const targetEnv = timeKey === "night" ? 0.72 : isRaining ? 0.65 : timeKey === "sunset" ? 0.80 : 0.95;
      this.waterMat.roughness += (targetRough - this.waterMat.roughness) * k;
      this.waterMat.clearcoat += (targetCoat - this.waterMat.clearcoat) * k;
      this.waterMat.envMapIntensity += (targetEnv - this.waterMat.envMapIntensity) * k;
    }
    if (this.planarWater && this.planarWater.isActive()) {
      const timeKey = opts?.timeKey || (isNight ? "night" : "day");
      const isRaining = Boolean(opts?.isRaining);
      this.planarWater.update(dt, {
        timeKey,
        isNight,
        isRaining,
        sunDir: opts?.sunDir || null,
        fogColor: this.scene?.fog?.color || null,
        fogDensity: this.scene?.fog?.density ?? 0.00034,
        nightFactor: opts?.nightFactor ?? (isNight ? 1 : 0),
        rainWetness: opts?.rainWetness ?? (isRaining ? 1 : 0),
      });
    }
  }

  dispose() {
    this.flightTerrain?.dispose();
    this.terrainGeo?.dispose();
    this.terrainMat?.dispose();
    this.waterMesh?.geometry?.dispose();
    this.waterMat?.dispose();
    this.planarWater?.dispose();
    while (this.pathGroup.children.length > 0) {
      const ch = this.pathGroup.children.pop();
      safeDisposeObjectTree(ch);
    }
    this.scene.remove(this.group);
  }
}
