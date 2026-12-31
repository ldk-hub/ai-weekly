import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { createPixelSignTexture } from "./PixelArt3D.js";
import {
  getArchitecturalPBRMaterial,
  getRealisticBridgeConcreteMat,
  getRealisticSteelTrussMat,
  getRealisticRoadPBRSet,
  registerRainWetMaterial,
  recordLoadedPropAsset,
} from "./RealisticPBRMaterials.js";
import {
  getKoreanGranitePBRSet,
  getGiwaRoofPBRSet,
  getBrushedMetalPanelPBRSet,
  getBronzePatinaPBRSet,
  getDiagridGlassPBRSet,
} from "./SeoulTextureAtlas.js";
import {
  createLotteSpireEmissiveMap,
  create63CrownEmissiveMap,
  createNamsanRingEmissiveMap,
  createBridgeArchEmissiveMap,
  createKpopAnamorphicMaterial,
  createGalleriaDiscMaterial,
  updateEmissiveAtlas,
} from "./SeoulEmissiveAtlas.js";
import { SeoulFountainSystem } from "./SeoulFountainSystem.js";
import { SeoulWaterwayRibbon } from "./SeoulWaterwayRibbon.js";
import { getHeroDefsForDistrict } from "./SeoulDistrictHeroRegistry.js";
import {
  SEOUL_BRIDGES,
  SEOUL_WORLD_SIZE,
  SEOUL_HD_DISTRICTS,
  getHanRiverCenterZ,
  getClearanceToSeoulRoads,
  sampleSeoulRiverCarve,
  resolveSeoulBridgeSpans,
  evalBridgeElevationAtS,
} from "./SeoulMapData.js";
import { buildRealOSMSeoulDistricts } from "./SeoulOSMBuilder.js";
import { buildSeoulUrbanInfill, instanceGLBProp, mountDistrictNeonSigns } from "./SeoulUrbanBlocks.js";
import { buildYeongdeungpoHDDistrict } from "./YeongdeungpoHDBuilder.js";
import { buildSeoulHDDistrict } from "./SeoulHDDistrictBuilder.js";
import { rectToPolygon } from "./CarCollision.js";

const _matPool = new Map();

function pbrMat(hex, roughness = 0.65, metalness = 0.18, extra = {}) {
  const key = `${hex}|${roughness}|${metalness}|${extra.transparent ? 1 : 0}|${extra.opacity ?? 1}|${extra.side ?? 0}|${extra.emissive ?? ""}`;
  if (_matPool.has(key)) return _matPool.get(key);
  const m = new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness,
    ...extra,
  });
  m.userData.isSharedPool = true;
  _matPool.set(key, m);
  return m;
}

function archMat(variant) {
  const mapToArch = {
    glassBlue: "glass_blue",
    glassSilver: "glass_silver_gold",
    gold63: "glass_silver_gold",
    redFrame: "glass_silver_gold",
    fkiLouver: "glass_blue",
    graniteClassic: "granite_stone",
    mullaeBrick: "brick_urban",
    koreanApt: "korean_apt",
    hanokWall: "hanok_palace",
    dancheong: "hanok_palace",
    luxuryMall: "luxury_mall",
  };
  return getArchitecturalPBRMaterial(mapToArch[variant] || variant || "glass_blue");
}

function giwaRoofMat() {
  const key = "giwaRoofPBR";
  if (_matPool.has(key)) return _matPool.get(key);
  const set = getGiwaRoofPBRSet();
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.72,
    roughness: 0.56,
    metalness: 0.14,
    clearcoat: 0.18,
    clearcoatRoughness: 0.35,
    envMapIntensity: 1.08,
  });
  m.userData.isSharedPool = true;
  registerRainWetMaterial(m, { dryRough: 0.56, wetRough: 0.18, dryEnv: 1.08, wetEnv: 1.85 });
  _matPool.set(key, m);
  return m;
}

function granitePbrMat() {
  const key = "koreanGranitePBR";
  if (_matPool.has(key)) return _matPool.get(key);
  const set = getKoreanGranitePBRSet();
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.65,
    roughness: 0.84,
    metalness: 0.05,
  });
  m.userData.isSharedPool = true;
  registerRainWetMaterial(m, { dryRough: 0.84, wetRough: 0.32, dryEnv: 0.9, wetEnv: 1.6 });
  _matPool.set(key, m);
  return m;
}

function brushedMetalMat(tintHex = 0xdce6f0, extra = {}) {
  const key = `brushedMetal:${tintHex}:${extra.emissive ?? ""}`;
  if (_matPool.has(key)) return _matPool.get(key);
  const set = getBrushedMetalPanelPBRSet();
  const m = new THREE.MeshPhysicalMaterial({
    color: tintHex,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.24,
    metalness: 0.86,
    clearcoat: 0.35,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.48,
    ...extra,
  });
  m.userData.isSharedPool = true;
  _matPool.set(key, m);
  return m;
}

function bronzePatinaMat(tintHex = 0xffffff) {
  const key = `bronzePatina:${tintHex}`;
  if (_matPool.has(key)) return _matPool.get(key);
  const set = getBronzePatinaPBRSet();
  const m = new THREE.MeshPhysicalMaterial({
    color: tintHex,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.6,
    roughness: 0.38,
    metalness: 0.72,
    clearcoat: 0.15,
    envMapIntensity: 1.28,
  });
  m.userData.isSharedPool = true;
  _matPool.set(key, m);
  return m;
}

/**
 * Real-Geography 4600m x 4600m (1u = 5m, 23km x 23km) Seoul PBR Landmark & Bridge Engine.
 * Covers Gangnam/COEX, Jamsil Lotte World Tower (555m), Seongsu/Seoul Forest, Jongno/Gwanghwamun,
 * Namsan/Yongsan/Seoul Station, Yeouido, Noryangjin Fish Market, Yeongdeungpo/Sindorim, Hapjeong,
 * plus ALL 14 Han River road bridges + 3 Saetgang bridges + 13,500+ spaced OSM buildings.
 */
export class SeoulLandmarkEngine {
  constructor(scene, terrainEngine, osmData = null, yeongdeungpoHD = null, extraHDDistricts = []) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.osmData = osmData;
    this.yeongdeungpoHD = yeongdeungpoHD;
    this.extraHDDistricts = Array.isArray(extraHDDistricts) ? extraHDDistricts : [];
    this.loadedHDDistrictIds = new Set();
    this.hdReadyPromise = Promise.resolve({ loaded: 0, total: 0 });
    this.worldSize = terrainEngine?.size || SEOUL_WORLD_SIZE;
    this.group = new THREE.Group();
    this.group.name = "SeoulRealisticPBR_4600m_City";
    this.scene.add(this.group);

    this.nightGlowMats = [];
    this.vehicles = [];
    this.boats = [];
    this.aircraft = [];
    this.airliner = null;
    this.cableCar = null;
    this.cableCars = [];
    this.fountains = null;
    this.waterways = null;
    this._namsanLedMat = null;
    this._seoulDal = null;
    this.interactiveSpots = [];
    this.pickables = [];
    this._landmarkZones = [];
    this.landmarkColliders = [];
    this.osmBuildings = [];
    this._bridgePiers = [];
    this._bridgeInstancedBatches = [];
    this._bridgeLampMats = [];
    this._bridgeCableMats = [];
    this.searchlightAnchors = [];
    this._vesselNavMats = { red: [], green: [], white: [], cabin: [] };
    this._airNavMats = { red: [], green: [], beacon: [], strobe: [], cabin: [] };
    this._lastValidCam = null;
    this._time = 0;
    this._lastNight = null;
    this.landmarkCount = 0;
    this.urbanBlockCount = 0;

    this._gltfLoader = new GLTFLoader();
    if (typeof window !== "undefined") {
      try {
        const draco = new DRACOLoader();
        draco.setDecoderPath("assets/draco/");
        this._gltfLoader.setDRACOLoader(draco);
      } catch {
        // Fallback procedural silhouettes remain visible if Draco decoder is unavailable
      }
    }

    this._buildAll();
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.12, this.terrain.getHeightAt(x, z)) : 0;
  }

  _place(obj, x, z, rotY = 0, {
    yOffset = 0,
    footprint = 14,
    interactive = null,
    allowOnRoad = false,
    collide = true,
    colliderW = 0,
    colliderD = 0,
    colliderH = 0,
  } = {}) {
    const halfBound = this.worldSize * 0.5 - 55;
    let px = THREE.MathUtils.clamp(x, -halfBound, halfBound);
    let pz = THREE.MathUtils.clamp(z, -halfBound, halfBound);

    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const sz = new THREE.Vector3();
    box.getSize(sz);
    const objW = Number.isFinite(sz.x) && sz.x > 0.5 ? sz.x : footprint;
    const objD = Number.isFinite(sz.z) && sz.z > 0.5 ? sz.z : footprint;
    const objH = Number.isFinite(sz.y) && sz.y > 0.5 ? sz.y : 12;

    if (!allowOnRoad && !["lm-gwanghwamun", "lm-dongdaemun", "lm-sejong", "lm-sungnyemun"].includes(interactive?.id)) {
      const halfW = Math.min(26, objW * 0.45);
      const halfD = Math.min(26, objD * 0.45);
      const evalClear = (cx, cz) => {
        if (Math.abs(cx) > halfBound || Math.abs(cz) > halfBound) return -999;
        if (sampleSeoulRiverCarve(cx, cz) < -0.15) return -50;
        let minC = getClearanceToSeoulRoads(cx, cz);
        for (const [ox, oz] of [[-halfW, -halfD], [halfW, -halfD], [-halfW, halfD], [halfW, halfD]]) {
          if (sampleSeoulRiverCarve(cx + ox, cz + oz) < -0.15) return -50;
          const c = getClearanceToSeoulRoads(cx + ox, cz + oz);
          if (c < minC) minC = c;
        }
        return minC;
      };
      let bestC = evalClear(px, pz);
      if (bestC < 2.2) {
        let bx = px, bz = pz;
        for (let dist = 5; dist <= 56; dist += 5) {
          for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const nx = px + Math.cos(ang) * dist;
            const nz = pz + Math.sin(ang) * dist;
            const c = evalClear(nx, nz);
            if (c > bestC) { bestC = c; bx = nx; bz = nz; }
          }
          if (bestC >= 2.2) break;
        }
        px = bx;
        pz = bz;
      }
    }

    const gy = this._groundY(px, pz) + yOffset;
    obj.position.set(px, gy, pz);
    obj.rotation.y = rotY;
    this.group.add(obj);
    this.landmarkCount++;
    this._landmarkZones.push({ x: px, z: pz, r: footprint });

    if (collide && !["lm-gwanghwamun", "lm-sejong"].includes(interactive?.id)) {
      const cw = (colliderW || Math.min(objW, footprint * 1.45)) * 0.48;
      const cd = (colliderD || Math.min(objD, footprint * 1.45)) * 0.48;
      const ch = colliderH || objH;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const corners = [[-cw, -cd], [cw, -cd], [cw, cd], [-cw, cd]].map(([lx, lz]) => [
        px + lx * cosR + lz * sinR,
        pz - lx * sinR + lz * cosR,
      ]);
      this.landmarkColliders.push({ pts: corners, topY: gy + ch });
    }

    if (interactive) {
      obj.traverse((ch) => {
        if (ch.isMesh) {
          ch.userData = {
            pickKind: "seoul_landmark",
            id: interactive.id,
            label: interactive.label,
            info: interactive.info,
            action: interactive.action || "info",
          };
          this.pickables.push(ch);
        }
      });
      this.interactiveSpots.push({
        kind: "seoul_landmark",
        id: interactive.id,
        label: interactive.label,
        info: interactive.info,
        action: interactive.action || "info",
        pos: new THREE.Vector3(px, gy, pz),
        radius: interactive.radius || 22,
      });
    }
    return obj;
  }

  _addFoundation(parent, w, d, color = 0x565f6b) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 4.0, d), pbrMat(color, 0.86, 0.06));
    base.position.y = -2.0;
    base.receiveShadow = true;
    parent.add(base);
  }

  _createSmoothKoreanSignTexture(title, subtitle = "", {
    bg = "#0c4a6e",
    border = "#e2e8f0",
    fg = "#f8fafc",
    accent = "#38bdf8",
    badge = "",
  } = {}) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 256;
    const ctx = c.getContext("2d");
    // Smooth metallic highway/civic sign gradient
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, bg);
    g.addColorStop(1, "#09121e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = bg;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(10, 10, 1004, 236);
    ctx.globalAlpha = 1.0;

    // Crisp outer reflective white bezel
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 996, 228);

    // Subtle glass top sheen
    const sheen = ctx.createLinearGradient(0, 14, 0, 110);
    sheen.addColorStop(0, "rgba(255,255,255,0.16)");
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(20, 20, 984, 90);

    // Optional route badge pill
    if (badge) {
      ctx.fillStyle = accent;
      ctx.fillRect(46, 52, 84, 84);
      ctx.fillStyle = "#08101c";
      ctx.font = "900 48px -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, 88, 96);
    }

    ctx.fillStyle = fg;
    ctx.font = "800 66px -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, badge ? 548 : 512, subtitle ? 98 : 128);

    if (subtitle) {
      ctx.fillStyle = accent;
      ctx.font = "700 36px -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
      ctx.fillText(subtitle, badge ? 548 : 512, 184);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  _addSmoothSign(parent, title, subtitle, x, y, z, w, h, rotY = 0, opts = {}) {
    if (typeof document === "undefined") return null;
    const tex = this._createSmoothKoreanSignTexture(title, subtitle, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.58,
      roughness: 0.28,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    this.nightGlowMats.push(mat);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    panel.position.set(x, y, z);
    panel.rotation.y = rotY;
    parent.add(panel);
    return panel;
  }

  _addSign(parent, title, subtitle, x, y, z, w, h, rotY = 0, opts = {}) {
    const tex = createPixelSignTexture(title, subtitle, opts);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    panel.position.set(x, y, z);
    panel.rotation.y = rotY;
    parent.add(panel);
    return panel;
  }

  findNearestInteractable(worldPos) {
    let best = null;
    let bestDist = Infinity;
    for (const s of this.interactiveSpots) {
      const d = worldPos.distanceTo(s.pos);
      if (d <= s.radius && d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  _buildAll() {
    this._buildJongnoDistrict();
    this._buildCentralNamsanYongsan();
    this._buildYeouidoDistrict();
    this._buildNoryangjinYeongdeungpoSindorim();
    this._buildGangnamCOEXDistrict();
    this._buildJamsilDistrict();
    this._buildSeongsuKonkukGangbyeon();
    this._buildStrategicLandmarksExpansion();
    this._buildHanRiverBridges();

    // 10대 핵심 수경·분수 통합 GPU 엔진 & 도심 복원 수로(청계천·석촌호수 둘레길·거울연못) 초기화
    this.fountains = new SeoulFountainSystem(this.scene, this.terrain, this.nightGlowMats);
    this.waterways = new SeoulWaterwayRibbon(this.scene, this.terrain, this.nightGlowMats);
    this.interactiveSpots.push(...this.fountains.getInteractiveSpots());

    // Reserve AI Weekly 4 Pavilions & major open plazas before pouring 13,500+ spaced OSM buildings
    this._landmarkZones.push(
      { x: -1355, z: 32, r: 18 },   // 여의도 AI 파빌리온
      { x: 1005, z: 342, r: 18 },   // 강남 COEX AI 파빌리온
      { x: -348, z: -1052, r: 16 }, // 광화문 AI 파빌리온
      { x: 1705, z: 365, r: 18 },   // 잠실 롯데 AI 파빌리온
      { x: -408, z: -985, r: 34 },  // 세종대로 광화문광장 남측 개방
      { x: -408, z: -1045, r: 36 }, // 광화문광장 중앙 개방
      { x: -408, z: -1120, r: 34 }, // 광화문 앞 월대 개방
      { x: -406, z: -1190, r: 38 }, // 경복궁 앞마당 개방
      { x: -418, z: -845, r: 22 },  // 서울광장 개방
      { x: 1819, z: 395, r: 46 },   // 석촌호수 개방
      { x: 660, z: -408, r: 44 },   // 서울숲 녹지 보존
      { x: -1290, z: 58, r: 20 },   // 여의도공원 중심
      { x: -1525, z: -550, r: 24 }, // 합정 메세나폴리스
      { x: -445, z: -1345, r: 28 }, // 청와대 본관
      { x: -159, z: -1186, r: 24 }, // 창덕궁
      { x: -104, z: -1068, r: 26 }, // 종묘
      { x: -348, z: 46, r: 32 },    // 국립중앙박물관 & 거울못
      { x: 863, z: 380, r: 30 },    // 선정릉 왕릉 숲
      { x: 208, z: 1055, r: 28 },   // 예술의전당
      { x: 1270, z: 306, r: 30 },   // 잠실야구장
      { x: -88, z: 318, r: 26 },    // 반포 세빛섬
      { x: -738, z: 187, r: 22 },   // 노들섬
    );

    // Exclude ALL 10 real HD district footprints from sparse SeoulOSMBuilder
    const excludeBoundsList = SEOUL_HD_DISTRICTS.map((d) => d.bounds);
    const osmRes = buildRealOSMSeoulDistricts(
      this.group,
      this.terrain,
      this.osmData,
      this._landmarkZones,
      this.nightGlowMats,
      { excludeBoundsList }
    );
    this.osmBuildings = osmRes.renderedBuildings;

    if (this.yeongdeungpoHD) {
      this.loadedHDDistrictIds.add("yeongdeungpo");
      const hdRes = buildYeongdeungpoHDDistrict(this.group, this.terrain, this.yeongdeungpoHD, this.nightGlowMats);
      this.hdReadyPromise = hdRes.readyPromise;
      if (hdRes.colliders?.length) this.landmarkColliders.push(...hdRes.colliders);
      if (hdRes.interactiveSpots?.length) this.interactiveSpots.push(...hdRes.interactiveSpots);
      if (hdRes.buildings?.length) {
        const ydpNeonBldgs = hdRes.buildings
          .filter((b) => b.isHero !== 1)
          .map((b) => ({ p: b.pts, h: b.h, a: b.a, cx: b.cx, cz: b.cz }));
        this.osmBuildings.push(...ydpNeonBldgs);
        mountDistrictNeonSigns(this.group, this.terrain, ydpNeonBldgs, this.nightGlowMats, { maxSigns: 16, maxBeacons: 0 });
      }
      this.urbanBlockCount += hdRes.stats?.buildings || 0;
    }

    for (const hd of this.extraHDDistricts) {
      this.mountHDDistrict(hd);
    }

    const allSignBuildings = Array.isArray(this.osmData?.buildings) && this.osmData.buildings.length
      ? this.osmData.buildings
      : this.osmBuildings;
    const infillCount = buildSeoulUrbanInfill(this.group, this.terrain, this._landmarkZones, this.nightGlowMats, {
      hasRealOSM: osmRes.count > 500,
      hasYeongdeungpoHD: Boolean(this.yeongdeungpoHD),
      osmBuildings: allSignBuildings,
    });
    this.urbanBlockCount += osmRes.count + infillCount;

    this._optimizeStaticDrawCalls();
    this._buildHanRiverCruises();
    this._buildCivilianAirliner();
    this._buildSeoulRoadGantriesAndBuoys();
  }

  /**
   * Streams and mounts an additional real 1:1 Seoul HD district JSON at runtime.
   * Returns newly created colliders so vehicle/pedestrian engines can refresh their spatial index.
   */
  mountHDDistrict(hdData) {
    if (!hdData?.district) return { mounted: false, colliders: [], buildings: [] };
    if (this.loadedHDDistrictIds.has(hdData.district)) return { mounted: false, colliders: [], buildings: [] };
    this.loadedHDDistrictIds.add(hdData.district);
    const hdRes = buildSeoulHDDistrict(this.group, this.terrain, hdData, this.nightGlowMats, {
      districtId: hdData.district,
      heroDefs: getHeroDefsForDistrict(hdData.district),
    });
    const newBuildings = [];
    if (hdRes.colliders?.length) this.landmarkColliders.push(...hdRes.colliders);
    if (hdRes.interactiveSpots?.length) this.interactiveSpots.push(...hdRes.interactiveSpots);
    if (hdRes.buildings?.length) {
      for (const b of hdRes.buildings) {
        if (b.isHero === 1) continue;
        const entry = { p: b.pts, h: b.h, a: b.a, cx: b.cx, cz: b.cz };
        this.osmBuildings.push(entry);
        newBuildings.push(entry);
      }
    }
    if (newBuildings.length) {
      mountDistrictNeonSigns(hdRes.detailGroup || this.group, this.terrain, newBuildings, this.nightGlowMats, { maxSigns: 14, maxBeacons: 0 });
    }
    this.urbanBlockCount += hdRes.stats?.buildings || 0;
    return {
      mounted: true,
      colliders: hdRes.colliders || [],
      furnitureObstacles: hdRes.furnitureObstacles || [],
      buildings: newBuildings,
      stats: hdRes.stats,
    };
  }

  _optimizeStaticDrawCalls() {
    this.group.updateMatrixWorld(true);
    const buckets = new Map();
    const isUnderDynamic = (obj) => {
      let cur = obj;
      while (cur && cur !== this.group) {
        if (cur.userData?.isDynamic) return true;
        cur = cur.parent;
      }
      return false;
    };

    this.group.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || Array.isArray(obj.material)) return;
      if (!obj.geometry || !obj.material) return;
      if (obj.userData?.pickKind) return;
      if (isUnderDynamic(obj)) return;
      const key = obj.material.uuid;
      let list = buckets.get(key);
      if (!list) {
        list = { mat: obj.material, meshes: [] };
        buckets.set(key, list);
      }
      list.meshes.push(obj);
    });

    const mergedList = [];
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      let castShadow = false;
      let receiveShadow = false;
      for (const m of bucket.meshes) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== "position" && attrName !== "normal" && attrName !== "uv") {
            g.deleteAttribute(attrName);
          }
        }
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        }
        geos.push(g);
        if (m.castShadow) castShadow = true;
        if (m.receiveShadow) receiveShadow = true;
      }
      const mergedGeo = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!mergedGeo) continue;
      const merged = new THREE.Mesh(mergedGeo, bucket.mat);
      merged.castShadow = castShadow;
      merged.receiveShadow = receiveShadow;
      mergedList.push({ merged, sources: bucket.meshes });
    }

    for (const { merged, sources } of mergedList) {
      for (const m of sources) {
        if (m.parent) m.parent.remove(m);
        if (m.geometry && !m.geometry.userData?.isSharedPool) m.geometry.dispose();
      }
      this.group.add(merged);
    }
  }

  // =========================================================================
  // 1. 종로 · 광화문 · 경복궁 · 북촌 · DDP · 흥인지문
  // =========================================================================
  _buildJongnoDistrict() {
    const roof = giwaRoofMat();
    const dan = archMat("hanok_palace");
    const granite = granitePbrMat();

    // 경복궁 근정전 (-406, -1190)
    const palace = new THREE.Group();
    this._addFoundation(palace, 26, 20, 0x78716c);
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(22, 1.4, 16), granite); w1.position.y = 0.7;
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(17, 1.2, 12.5), granite); w2.position.y = 2.0;
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 9.5), dan); h1.position.y = 4.4; h1.castShadow = true;
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(18, 1.1, 12.5), roof); e1.position.y = 6.7;
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.5, 6.8), dan); h2.position.y = 8.4;
    const e2 = new THREE.Mesh(new THREE.BoxGeometry(14, 1.3, 9.2), roof); e2.position.y = 10.2;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 1.4), pbrMat(0x1f2937, 0.5, 0.3)); ridge.position.y = 11.2;
    palace.add(w1, w2, h1, e1, h2, e2, ridge);
    this._place(palace, -406.1, -1189.9, 0, {
      footprint: 22,
      interactive: { id: "lm-geunjeongjeon", label: "경복궁 근정전", info: "조선 법궁 경복궁 근정전 — 이중 월대와 중층 팔작지붕, 북악산 능선이 어우러진 서울의 상징입니다.", radius: 26 },
    });

    // 광화문 3홍예문 (-408, -1108) — 3연 반원형 홍예석 아치 링 + 통로 실형상
    const ghm = new THREE.Group();
    this._addFoundation(ghm, 26, 8, 0x8d877d);
    const archDarkMat = pbrMat(0x1f242d, 0.85, 0.08);
    for (const px of [-7.5, -2.5, 2.5, 7.5]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.4, 4.8), granite);
      pier.position.set(px, 2.2, 0);
      pier.castShadow = true;
      ghm.add(pier);
    }
    for (const ax of [-5.0, 0.0, 5.0]) {
      const archRing = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.28, 10, 20, Math.PI), granite);
      archRing.position.set(ax, 2.95, 2.32);
      const archRingBack = archRing.clone();
      archRingBack.position.z = -2.32;
      const archVault = new THREE.Mesh(
        new THREE.CylinderGeometry(1.42, 1.42, 4.6, 18, 1, true, 0, Math.PI),
        archDarkMat
      );
      archVault.rotation.z = Math.PI * 0.5;
      archVault.rotation.y = Math.PI * 0.5;
      archVault.position.set(ax, 2.95, 0);
      ghm.add(archRing, archRingBack, archVault);
    }
    for (const wx of [-21, 21]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(22, 2.8, 1.2), granite); wall.position.set(wx, 1.4, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.55, 1.7), roof); cap.position.set(wx, 3.05, 0);
      ghm.add(wall, cap);
    }
    const gTop = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.4, 5.0), granite); gTop.position.y = 5.1;
    const gUpper = new THREE.Mesh(new THREE.BoxGeometry(14, 2.4, 4.0), dan); gUpper.position.y = 7.0;
    const gr1 = new THREE.Mesh(new THREE.BoxGeometry(17, 1.1, 5.8), roof); gr1.position.y = 8.6;
    const gr2 = new THREE.Mesh(new THREE.BoxGeometry(13.5, 1.2, 4.2), roof); gr2.position.y = 9.8;
    ghm.add(gTop, gUpper, gr1, gr2);
    this._place(ghm, -407.9, -1108, 0, {
      footprint: 16, allowOnRoad: true, collide: false,
      interactive: { id: "lm-gwanghwamun", label: "광화문 3홍예문", info: "경복궁 정문 광화문! 세종대로 축과 맞닿은 조선의 정문입니다." },
    });

    // 세종대왕 동상 (-408, -1060) — 청동 PBR 매핑 + 고세그먼트 조형
    const sejong = new THREE.Group();
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.9, 5.2), granite); sBase.position.y = 0.95;
    const sejongBronze = bronzePatinaMat(0xd4a45a);
    const sBody = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.38, 3.0, 20), sejongBronze); sBody.position.y = 3.4;
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 18), sejongBronze); sHead.position.y = 5.4;
    sejong.add(sBase, sBody, sHead);
    this._place(sejong, -407.9, -1060, 0, {
      footprint: 8, allowOnRoad: true, collide: false,
      interactive: { id: "lm-sejong", label: "세종대왕 동상 · 광화문광장", info: "한글을 창제한 세종대왕 동상과 광화문광장!" },
    });

    // 교보빌딩 · KT 광화문 · 종로타워 · 보신각 · 북촌 한옥
    this._place(this._createSkyscraper(14, 21, 10, "brick_urban", "교보빌딩", "KYOBO", "#22c55e"), -370, -1010, 0, { footprint: 12 });
    this._place(this._createSkyscraper(14, 24, 10, "glass_blue", "KT 광화문", "KT TOWER", "#0ea5e9"), -444, -1010, 0, { footprint: 12 });
    this._place(this._createHanokPavilion(7.8, 6.2, true), -282, -962, 0, {
      footprint: 10,
      interactive: { id: "lm-bosingak", label: "종각 보신각", info: "제야의 종소리가 울려 퍼지는 종로 보신각!", action: "bell" },
    });

    // 종로타워 (3기둥 오픈 아트리움 + 상부 탑클라우드)
    const jt = new THREE.Group();
    this._addFoundation(jt, 14, 12, 0x475569);
    const sil = archMat("glass_silver_gold");
    const jtBase = new THREE.Mesh(new THREE.BoxGeometry(11, 16, 9), sil); jtBase.position.y = 8; jtBase.castShadow = true;
    jt.add(jtBase);
    for (const [lx, lz] of [[-4, 3], [4, 3], [0, -3.5]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.8, 9.5, 1.8), sil); leg.position.set(lx, 20.5, lz);
      jt.add(leg);
    }
    const jtTop = new THREE.Mesh(new THREE.BoxGeometry(13.5, 3.4, 11), sil); jtTop.position.y = 26.5;
    const jtRing = pbrMat(0x7dd3fc, 0.25, 0.5, { emissive: 0x38bdf8, emissiveIntensity: 0.7 });
    this.nightGlowMats.push(jtRing);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.5, 11.3), jtRing); halo.position.y = 28.4;
    jt.add(jtTop, halo);
    this._place(jt, -278, -1012, 0, { footprint: 13 });

    // 북촌 한옥 클러스터
    for (const [hx, hz] of [[-300, -1256], [-278, -1260], [-256, -1248], [-318, -1236], [-290, -1228], [-258, -1218]]) {
      this._place(this._createHanok(6.8, 4.8), hx, hz, 0, { footprint: 8 });
    }

    // 경회루 (연못 + 2층 누각)
    const ghr = new THREE.Group();
    const pond = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 18), pbrMat(0x165a7a, 0.14, 0.45));
    pond.position.y = 0.08;
    const ghrBase = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.4, 7.5), granite); ghrBase.position.y = 0.85;
    ghr.add(pond, ghrBase);
    for (const px of [-4.2, -1.4, 1.4, 4.2]) {
      for (const pz of [-2.8, 2.8]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 16), granite);
        col.position.set(px, 3.2, pz);
        ghr.add(col);
      }
    }
    const ghrUpper = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.4, 6.4), dan); ghrUpper.position.y = 5.4;
    const ghrRoof1 = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.9, 8.8), roof); ghrRoof1.position.y = 7.0;
    const ghrRoof2 = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.1, 6.8), roof); ghrRoof2.position.y = 8.0;
    ghr.add(ghrUpper, ghrRoof1, ghrRoof2);
    this._place(ghr, -448, -1188, 0, {
      footprint: 18,
      interactive: { id: "lm-gyeonghoeru", label: "경복궁 경회루", info: "연못 위 화강암 기둥으로 세워진 조선 대표 누각 경회루!" },
    });

    // 이순신 장군 동상 & 분수대 (-408, -1018)
    const yss = new THREE.Group();
    const yBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 4.2), granite); yBase.position.y = 1.2;
    const yCurb = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.0, 0.32, 24), pbrMat(0x4b535e, 0.78, 0.08)); yCurb.position.y = 0.16;
    const yPool = new THREE.Mesh(new THREE.CylinderGeometry(5.35, 5.35, 0.34, 24), pbrMat(0x16445e, 0.10, 0.25)); yPool.position.y = 0.17;
    yss.add(yCurb);
    const yBody = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 3.1, 10), pbrMat(0x4b5563, 0.34, 0.78)); yBody.position.y = 3.9;
    const yHead = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), pbrMat(0x4b5563, 0.34, 0.78)); yHead.position.y = 5.85;
    yss.add(yPool, yBase, yBody, yHead);
    this._place(yss, -407.9, -1018, 0, {
      footprint: 9, allowOnRoad: true, collide: false,
      interactive: { id: "lm-yisunsin", label: "충무공 이순신 장군 동상", info: "광화문광장을 지키는 충무공 이순신 장군 동상과 바닥분수!" },
    });

    // 청계광장 소라탑 (-355, -965)
    const sora = new THREE.Group();
    const sMat = pbrMat(0xbe123c, 0.32, 0.55);
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.TorusGeometry(1.1 + i * 0.22, 0.35, 8, 16), i % 2 === 0 ? sMat : pbrMat(0x0284c7, 0.3, 0.55));
      seg.position.set(0, 0.9 + i * 0.75, 0);
      seg.rotation.set(0.35, i * 0.7, 0.25);
      sora.add(seg);
    }
    this._place(sora, -355, -965, 0, {
      footprint: 7,
      interactive: { id: "lm-cheonggye", label: "청계광장 소라탑 (스프링)", info: "청계천이 시작되는 청계광장 스프링 조형물과 수변 산책로!" },
    });

    // 광장시장 · 흥인지문(동대문) · DDP
    this._place(this._createClassicHall(14, 5.2, 9.5), 35, -1018, 0, { footprint: 12 });
    this._place(this._createTraditionalGate(13, true), 167.7, -1007.9, 0, {
      footprint: 14, allowOnRoad: true,
      interactive: { id: "lm-dongdaemun", label: "흥인지문 (동대문)", info: "반원형 옹성을 갖춘 한양도성 정동문 흥인지문!" },
    });

    // DDP 동대문디자인플라자 (자하 하디드 48×24 유기 곡면 브러시드 알루미늄 쉘!)
    const ddp = new THREE.Group();
    this._addFoundation(ddp, 26, 15, 0x64748b);
    const ddpMat = brushedMetalMat(0xdce4ee);
    const d1 = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 9.2, 5.2, 48, 2), ddpMat);
    d1.scale.set(1.6, 1, 0.82); d1.position.y = 2.6; d1.castShadow = true;
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(7.4, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.45), ddpMat);
    d2.scale.set(1.55, 0.48, 0.78); d2.position.y = 4.4;
    ddp.add(d1, d2);
    this._place(ddp, 167.7, -899.1, -0.18, {
      footprint: 20,
      interactive: { id: "lm-ddp", label: "DDP 동대문디자인플라자", info: "자하 하디드가 설계한 세계 최대 비정형 곡면 알루미늄 건축물 DDP!" },
    });
  }

  // =========================================================================
  // 2. 중부 (시청·덕수궁·숭례문·서울역 실사 돔·남산 N서울타워·용산)
  // =========================================================================
  _buildCentralNamsanYongsan() {
    // 서울시청 신관 & 서울도서관
    const ch = new THREE.Group();
    this._addFoundation(ch, 18, 12, 0x64748b);
    const chNew = new THREE.Mesh(new THREE.BoxGeometry(14, 11, 7.5), archMat("glass_silver_gold")); chNew.position.set(2, 5.5, -1.5);
    const chWave = new THREE.Mesh(new THREE.BoxGeometry(15.5, 2.8, 9), pbrMat(0x5ea8d6, 0.14, 0.78)); chWave.position.set(2, 12.2, 0.5);
    const oldLib = new THREE.Mesh(new THREE.BoxGeometry(10, 5.8, 5), archMat("granite_stone")); oldLib.position.set(-2.5, 2.9, 4.2);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), pbrMat(0x2a7a72, 0.38, 0.58)); dome.position.set(-2.5, 5.8, 4.2);
    ch.add(chNew, chWave, oldLib, dome);
    this._place(ch, -385, -836, 0, { footprint: 14 });

    // 숭례문 (-436, -753)
    this._place(this._createTraditionalGate(11.5, false), -436.1, -752.6, 0, {
      footprint: 11, allowOnRoad: true,
      interactive: { id: "lm-sungnyemun", label: "숭례문 (남대문)", info: "대한민국 국보 제1호 숭례문!" },
    });

    // 서울역 (문화역284 실제 구리 반구 돔! 큐브 제거!)
    const stn = new THREE.Group();
    this._addFoundation(stn, 24, 14, 0x6b655e);
    const brick = archMat("brick_urban");
    const copper = bronzePatinaMat(0xffffff);
    const oldMain = new THREE.Mesh(new THREE.BoxGeometry(14, 6.2, 7.6), brick); oldMain.position.set(-4.5, 3.1, 1.5); oldMain.castShadow = true;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 2.2, 32), archMat("granite_stone")); drum.position.set(-4.5, 7.2, 1.5);
    const mainDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), copper);
    mainDome.position.set(-4.5, 8.2, 1.5);
    const domeLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.4, 10), copper); domeLantern.position.set(-4.5, 11.1, 1.5);
    for (const sx of [-10, 1]) {
      const mini = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), copper);
      mini.position.set(sx, 6.4, 1.5);
      stn.add(mini);
    }
    const newHall = new THREE.Mesh(new THREE.BoxGeometry(13, 8.5, 10), archMat("glass_blue")); newHall.position.set(7.5, 4.25, -1.5);
    stn.add(oldMain, drum, mainDome, domeLantern, newHall);
    this._place(stn, -517.3, -637.1, 0, {
      footprint: 18,
      interactive: { id: "lm-seoul-station", label: "서울역 · 문화역284", info: "르네상스 양식 구리 돔이 돋보이는 문화역서울284와 KTX 서울역!" },
    });

    // 남산 N서울타워 (48-seg 알루미늄 패널 샤프트 + 베벨 다층 전망대 + 전용 Emissive 링 + 24-seg 안테나)
    const nt = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.4, 1.8, 36), granitePbrMat()); deck.position.y = 0.9;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.05, 26, 48, 2), brushedMetalMat(0xf1f5f9)); shaft.position.y = 14.5; shaft.castShadow = true;
    const podLow = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 2.6, 2.2, 40), brushedMetalMat(0xe2e8f0)); podLow.position.y = 27.6;
    const namsanEmit = createNamsanRingEmissiveMap();
    const podGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfe8ff,
      emissive: 0xffffff,
      emissiveMap: namsanEmit,
      emissiveIntensity: 0.95,
      roughness: 0.14,
      metalness: 0.65,
      clearcoat: 0.8,
    });
    this.nightGlowMats.push(podGlassMat);
    const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.4, 2.8, 40), podGlassMat); podGlass.position.y = 29.8;
    const podTop = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.4, 1.8, 40), brushedMetalMat(0xf8fafc)); podTop.position.y = 32.0;
    const ledMat = pbrMat(0x38bdf8, 0.2, 0.4, { emissive: 0x0ea5e9, emissiveIntensity: 1.0 });
    this._namsanLedMat = ledMat;
    this.nightGlowMats.push(ledMat);
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.28, 12, 48), ledMat); ledRing.rotation.x = Math.PI * 0.5; ledRing.position.y = 31.3;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.72, 15.5, 24), brushedMetalMat(0xdc2626)); spire.position.y = 40.5;
    const beaconMat = pbrMat(0xfde047, 0.2, 0.2, { emissive: 0xf59e0b, emissiveIntensity: 1.4 });
    this.nightGlowMats.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), beaconMat); beacon.position.y = 48.4;
    nt.add(deck, shaft, podLow, podGlass, podTop, ledRing, spire, beacon);
    const placedNamsan = this._place(nt, -208.4, -559.4, 0, {
      footprint: 16, allowOnRoad: true,
      interactive: { id: "lm-namsan", label: "남산 N서울타워 · 불꽃 발사", info: "서울 중앙 남산 정상 N서울타워 — 사랑의 자물쇠·봉수대·복선 케이블카와 360도 서울 파노라마!", action: "firework", radius: 32 },
    });
    placedNamsan.updateMatrixWorld(true);
    const namsanApex = placedNamsan.localToWorld(new THREE.Vector3(0, 32.5, 0));
    this.searchlightAnchors.push({ x: namsanApex.x, y: namsanApex.y, z: namsanApex.z, name: "namsan" });

    // 남산 복선 케이블카 (하부승강장 + 철탑 2기 + 복선 와이어 2가닥 + 유리창·조명 교행 캐빈 2대!)
    const lowerStn = new THREE.Group();
    const lStnBody = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.4, 6.2), granitePbrMat()); lStnBody.position.y = 2.2;
    const lStnRoof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.55, 6.8), brushedMetalMat(0x334155)); lStnRoof.position.y = 4.6;
    lowerStn.add(lStnBody, lStnRoof);
    this._place(lowerStn, -282.5, -681.5, 0.52, {
      footprint: 10, allowOnRoad: true,
      interactive: { id: "lm-namsan-cablecar-stn", label: "남산 케이블카 하부승강장", info: "명동 남산 자락에서 N서울타워 정상까지 복선으로 오가는 남산 케이블카 승강장!" },
    });
    const ccStartBase = new THREE.Vector3(-282.5, this._groundY(-282.5, -681.5) + 5.2, -681.5);
    const ccEndBase = new THREE.Vector3(-220.0, this._groundY(-208.4, -559.4) + 5.0, -570.0);
    const ccDir = new THREE.Vector3().subVectors(ccEndBase, ccStartBase).normalize();
    const ccRight = new THREE.Vector3(-ccDir.z, 0, ccDir.x).normalize();
    const pylonMat = brushedMetalMat(0x475569);
    for (const frac of [0.35, 0.72]) {
      const pPos = new THREE.Vector3().lerpVectors(ccStartBase, ccEndBase, frac);
      const gyP = this._groundY(pPos.x, pPos.z);
      const ph = Math.max(4.5, pPos.y - gyP + 1.2);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, ph, 1.1), pylonMat);
      pylon.position.set(pPos.x, gyP + ph * 0.5, pPos.z);
      const crossArm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.38, 0.65), pylonMat);
      crossArm.position.set(pPos.x, pPos.y + 0.5, pPos.z);
      crossArm.rotation.y = Math.atan2(ccDir.x, ccDir.z);
      this.group.add(pylon, crossArm);
    }
    const cabinGlow = pbrMat(0xfef08a, 0.2, 0.2, { emissive: 0xfde047, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(cabinGlow);
    for (let ci = 0; ci < 2; ci++) {
      const side = ci === 0 ? -1.4 : 1.4;
      const sPt = ccStartBase.clone().addScaledVector(ccRight, side);
      const ePt = ccEndBase.clone().addScaledVector(ccRight, side);
      this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([sPt, ePt]), new THREE.LineBasicMaterial({ color: 0x334155 })));
      const cabin = new THREE.Group();
      cabin.userData.isDynamic = true;
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6), pylonMat); hanger.position.y = 1.15;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.65, 2.8), pbrMat(ci === 0 ? 0xea580c : 0x0284c7, 0.28, 0.45));
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.72, 2.4), cabinGlow); winBand.position.y = 0.22;
      cabin.add(hanger, body, winBand);
      cabin.rotation.y = Math.atan2(ccDir.x, ccDir.z);
      this.group.add(cabin);
      const entry = { mesh: cabin, start: sPt, end: ePt, phase: ci === 0 ? 0 : Math.PI };
      this.cableCars.push(entry);
      if (ci === 0) this.cableCar = entry;
    }

    // 용산역 아이파크몰 + 아모레퍼시픽(중정 큐브) + 남산 팔각정 + 합정 메세나폴리스 + 홍대 버스킹 아치
    this._place(this._createSkyscraper(20, 20, 14, "glass_blue", "용산역", "YONGSAN", "#38bdf8"), -621.5, -86.6, 0, { footprint: 18 });
    const amore = new THREE.Group();
    this._addFoundation(amore, 16, 16, 0x94a3b8);
    const aMat = pbrMat(0xe5e7eb, 0.32, 0.55);
    const aLower = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 14), aMat); aLower.position.y = 3.75;
    const aUpper = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 14), aMat); aUpper.position.y = 18.0;
    const aCoreL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.5, 14), aMat); aCoreL.position.set(-4.9, 10.8, 0);
    const aCoreR = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.5, 14), aMat); aCoreR.position.set(4.9, 10.8, 0);
    const aGlass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 6.2, 11.2), archMat("glass_blue")); aGlass.position.y = 10.8;
    amore.add(aLower, aUpper, aCoreL, aCoreR, aGlass);
    this._place(amore, -545, -240, 0, {
      footprint: 14,
      interactive: { id: "lm-amore", label: "아모레퍼시픽 본사 (달항아리 중정)", info: "데이비드 치퍼필드 설계, 중앙이 탁 트인 3개의 공중정원 중정 건축물!" },
    });
    this._place(this._createHanokPavilion(6.4, 6.4, false), -226, -544, 0, {
      footprint: 9, allowOnRoad: true,
      interactive: { id: "lm-namsan-palgakjeong", label: "남산 팔각정 전망대", info: "N서울타워 옆 서울 전경을 조망하는 전통 팔각정!" },
    });
    this._place(this._createSkyscraper(15, 28, 12, "glass_silver_gold", "메세나폴리스", "HAPJEONG", "#38bdf8"), -1525.5, -550.6, 0.25, { footprint: 16 });
    const hdArch = new THREE.Group();
    const neonMat = pbrMat(0xec4899, 0.2, 0.3, { emissive: 0xdb2777, emissiveIntensity: 1.05 });
    this.nightGlowMats.push(neonMat);
    for (const sx of [-4.2, 4.2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.2, 0.65), pbrMat(0x312e81, 0.3, 0.6));
      p.position.set(sx, 2.6, 0);
      hdArch.add(p);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.9, 0.8), neonMat);
    bar.position.y = 5.4;
    hdArch.add(bar);
    this._place(hdArch, -1356, -654, 0.25, {
      footprint: 8, allowOnRoad: true, collide: false,
      interactive: { id: "lm-hongdae-stage", label: "홍대 어울마당로 · 버스킹 거리", info: "청춘과 인디 음악, 스트리트 아트의 성지 홍대 걷고싶은거리!" },
    });
  }

  // =========================================================================
  // 3. 여의도 섬 (국회의사당 · IFC 3동 · 파크원 · 더현대 · LG트윈 · 63스퀘어)
  // =========================================================================
  _buildYeouidoDistrict() {
    // 국회의사당 (-1448, -44) — 24개 화강암 열주 + 청록 산화동 돔!
    const na = new THREE.Group();
    this._addFoundation(na, 26, 18, 0x94a3b8);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(22, 8.6, 14), archMat("granite_stone")); hall.position.y = 4.3; hall.castShadow = true;
    na.add(hall);
    const colMat = pbrMat(0xe5e3dc, 0.72, 0.08);
    for (let i = -5; i <= 5; i++) {
      for (const cz of [7.3, -7.3]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 8.8, 10), colMat);
        col.position.set(i * 1.95, 4.4, cz);
        na.add(col);
      }
    }
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 1.8, 24), colMat); drum.position.y = 9.5;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6.6, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), pbrMat(0x2a9d8f, 0.36, 0.58));
    dome.position.y = 10.2; dome.scale.set(1, 0.82, 1);
    na.add(drum, dome);
    this._place(na, -1447.9, -44.4, 0, {
      footprint: 22,
      interactive: { id: "lm-assembly", label: "여의도 국회의사당", info: "24개 화강암 열주와 청록 산화동 돔이 상징인 국회의사당!", radius: 28 },
    });

    // KBS
    this._place(this._createSkyscraper(16, 15, 11, "glass_silver_gold", "KBS", "BROADCAST", "#38bdf8"), -1469, 33.3, 0, { footprint: 14 });

    // IFC 3동 + 콘래드
    this._place(this._createBeveledTower(10, 37.2, 10, "glass_silver_gold"), -1345, 5, 0, { footprint: 9 });
    this._place(this._createBeveledTower(11, 40.0, 11, "glass_blue"), -1322, 14, 0, { footprint: 10 });
    this._place(this._createBeveledTower(12, 56.8, 12, "glass_blue"), -1298, 22, 0, { footprint: 11 });
    this._place(this._createSkyscraper(10, 28, 9, "glass_silver_gold"), -1317, -14, 0, { footprint: 9 });

    // 파크원 (69F = 66.6u, 53F = 51.2u) + 더현대 서울 아트리움
    this._place(this._createParc1Tower(13, 66.6, 13), -1257.2, 8.9, 0.12, { footprint: 12 });
    this._place(this._createParc1Tower(11.5, 51.2, 11.5), -1242, 34, 0.12, { footprint: 11 });
    const hyundai = new THREE.Group();
    this._addFoundation(hyundai, 20, 14, 0x475569);
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(18, 9.2, 12.5), archMat("luxury_mall")); hBody.position.y = 4.6; hBody.castShadow = true;
    const hRoof = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.8, 9.5), new THREE.MeshPhysicalMaterial({ color: 0x3b607e, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.72, envMapIntensity: 1.8 }));
    hRoof.position.y = 10.1;
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.45, 12.9), pbrMat(0x8a1c22, 0.34, 0.72)); hBeam.position.y = 9.2;
    hyundai.add(hBody, hRoof, hBeam);
    this._place(hyundai, -1264, 52, 0.12, {
      footprint: 15,
      interactive: { id: "lm-thehyundai", label: "더현대 서울", info: "사운즈포레스트 유리 천창 아트리움이 돋보이는 더현대 서울!" },
    });

    // FKI · LG트윈타워 · 63스퀘어 (50u 황금 비대칭 사다리꼴!)
    this._place(this._createSkyscraper(11.5, 46.8, 11.5, "glass_blue"), -1412.5, 88.8, 0, { footprint: 11 });
    this._place(this._createBeveledTower(10, 32, 10, "glass_silver_gold"), -1244, -51.1, 0, { footprint: 9 });
    this._place(this._createBeveledTower(10, 32, 10, "glass_silver_gold"), -1222, -51.1, 0, { footprint: 9 });

    const b63 = new THREE.Group();
    this._addFoundation(b63, 18, 14, 0x78716c);
    const emit63 = create63CrownEmissiveMap();
    const diagridGold = getDiagridGlassPBRSet();
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6b65a,
      map: diagridGold.map,
      normalMap: diagridGold.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: diagridGold.roughnessMap,
      aoMap: diagridGold.aoMap,
      aoMapIntensity: 0.45,
      emissive: 0xd99b26,
      emissiveMap: emit63,
      emissiveIntensity: 0.36,
      metalness: 0.85,
      roughness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.45,
    });
    // 유리 본체는 nightGlowMats(1.4 일괄 증폭)에서 분리해 고급 황금 반사 밸런스를 유지한다.
    // 63스퀘어 — 계단식 박스 대신 8점 챔퍼 팔각 단면의 연속 테이퍼드 프리즘 실형상 + 챔퍼 수직 멀리온 8개 + 발광 크라운
    const ySegs63 = 8;
    const rings63 = [];
    for (let j = 0; j <= ySegs63; j++) {
      const t = j / ySegs63;
      const y = t * 50.0;
      const hw = THREE.MathUtils.lerp(6.3, 3.1, t);
      const hd = THREE.MathUtils.lerp(4.2, 2.1, t);
      const cx = -t * 2.1;
      const cw = hw * 0.18;
      const cd = hd * 0.18;
      rings63.push([
        [cx + hw - cw, y, hd],
        [cx + hw, y, hd - cd],
        [cx + hw, y, -hd + cd],
        [cx + hw - cw, y, -hd],
        [cx - hw + cw, y, -hd],
        [cx - hw, y, -hd + cd],
        [cx - hw, y, hd - cd],
        [cx - hw + cw, y, hd],
      ]);
    }
    const posArr63 = [];
    const uvArr63 = [];
    for (let j = 0; j < ySegs63; j++) {
      const r0 = rings63[j];
      const r1 = rings63[j + 1];
      const v0 = j / ySegs63;
      const v1 = (j + 1) / ySegs63;
      for (let i = 0; i < 8; i++) {
        const ni = (i + 1) % 8;
        const a = r0[i], b = r0[ni], c = r1[ni], d = r1[i];
        const u0 = i / 8;
        const u1 = (i + 1) / 8;
        // CCW outward winding (+X/+Z -> counter-clockwise when viewed from outside)
        posArr63.push(
          a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
          a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
        );
        uvArr63.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      }
    }
    // 상단 팔각 캡(+Y 법선)
    const topRing63 = rings63[ySegs63];
    for (let i = 1; i < 7; i++) {
      const a = topRing63[0], b = topRing63[i], c = topRing63[i + 1];
      posArr63.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uvArr63.push(0.5, 0.5, 0.5 + b[0] * 0.08, 0.5 + b[2] * 0.08, 0.5 + c[0] * 0.08, 0.5 + c[2] * 0.08);
    }
    const b63Geo = new THREE.BufferGeometry();
    b63Geo.setAttribute("position", new THREE.Float32BufferAttribute(posArr63, 3));
    b63Geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvArr63, 2));
    b63Geo.computeVertexNormals();
    b63Geo.computeBoundingSphere();
    const b63Body = new THREE.Mesh(b63Geo, goldMat);
    b63Body.castShadow = true;
    b63.add(b63Body);
    const mullionMat = brushedMetalMat(0xf5d694);
    for (let i = 0; i < 8; i++) {
      const bp = rings63[0][i];
      const tp = rings63[ySegs63][i];
      const p0 = new THREE.Vector3(bp[0], bp[1], bp[2]);
      const p1 = new THREE.Vector3(tp[0], tp[1], tp[2]);
      const d = new THREE.Vector3().subVectors(p1, p0);
      const mullion = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, d.length(), 8), mullionMat);
      mullion.position.copy(p0).addScaledVector(d, 0.5);
      mullion.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      b63.add(mullion);
    }
    const glow63 = new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveMap: emit63,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.45,
    });
    this.nightGlowMats.push(glow63);
    const crown63 = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.9, 4.6), glow63); crown63.position.set(-2.1, 50.45, 0);
    b63.add(crown63);
    const placed63 = this._place(b63, -1054.1, 139.9, -0.25, {
      footprint: 16,
      interactive: { id: "lm-63building", label: "63스퀘어 · 불꽃축제", info: "황금빛 유리 파사드의 여의도 63스퀘어! 클릭 시 한강 불꽃축제가 시작됩니다.", action: "firework", radius: 26 },
    });
    placed63.updateMatrixWorld(true);
    const b63Apex = placed63.localToWorld(new THREE.Vector3(-2.1, 51.0, 0));
    this.searchlightAnchors.push({ x: b63Apex.x, y: b63Apex.y, z: b63Apex.z, name: "b63" });
  }

  // =========================================================================
  // 4. 노량진 (실사 은빛 물결 수산시장 · 사육신공원) · 영등포 · 신도림 디큐브
  // =========================================================================
  _buildNoryangjinYeongdeungpoSindorim() {
    // 노량진 수산시장 — 실제 물결치는 은빛 알루미늄 곡면 지붕!
    const mkt = new THREE.Group();
    this._addFoundation(mkt, 38, 18, 0x64748b);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(36, 4.2, 14), archMat("granite_stone")); wall.position.y = 2.1; wall.castShadow = true;
    const waveMat = pbrMat(0xdbe3ec, 0.26, 0.82, { envMapIntensity: 1.45 });
    for (let i = -2; i <= 2; i++) {
      const bay = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.2, 16.5, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
        waveMat
      );
      bay.rotation.x = Math.PI * 0.5;
      bay.scale.set(1.0, 1.0, 0.36);
      bay.position.set(i * 6.8, 4.6, 0);
      bay.castShadow = true;
      mkt.add(bay);
    }
    mkt.add(wall);
    this._addSign(mkt, "노량진 수산시장", "NORYANGJIN FISH MARKET", 0, 7.6, 7.6, 12, 2.2, 0, {
      bg: "#0c4a6e", border: "#38bdf8", fg: "#ffffff", subFg: "#bae6fd",
    });
    this._place(mkt, -1100, 248.6, 0.14, {
      footprint: 22,
      interactive: { id: "lm-noryangjin-market", label: "노량진 수산시장", info: "서울 대표 수산물 시장 노량진 수산시장! 물결치는 은빛 지붕과 한강철교 전망이 일품입니다." },
    });

    // 사육신공원 정자 (-895, 300)
    this._place(this._createHanokPavilion(7.0, 7.0, false), -895.2, 299.7, 0, { footprint: 12 });

    // 영등포 타임스퀘어 (-1704, 195) — skip legacy 2-box placeholder when 1:1 HD Yeongdeungpo pack is loaded!
    if (!this.yeongdeungpoHD) {
      const ts = new THREE.Group();
      this._addFoundation(ts, 26, 16, 0x334155);
      const tsBody = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 13), archMat("luxury_mall")); tsBody.position.y = 6; tsBody.castShadow = true;
      const tsRoof = new THREE.Mesh(new THREE.BoxGeometry(18, 2.0, 9.5), pbrMat(0x38bdf8, 0.16, 0.68)); tsRoof.position.y = 13;
      ts.add(tsBody, tsRoof);
      this._place(ts, -1703.9, 195.4, 0.18, {
        footprint: 18,
        interactive: { id: "lm-times-square", label: "영등포 타임스퀘어", info: "영등포 대표 복합쇼핑몰 타임스퀘어와 신세계백화점!" },
      });
    }

    // 신도림 디큐브시티 (-1963, 389)
    this._place(this._createSkyscraper(15, 34, 12, "glass_blue"), -1963.4, 388.5, 0.25, { footprint: 14 });
    this._place(this._createSkyscraper(13, 30, 11, "glass_silver_gold"), -1940, 396, 0.25, { footprint: 12 });
  }

  // =========================================================================
  // 5. 강남 · 서초 · 역삼 GFC · 삼성 COEX 무역센터
  // =========================================================================
  _buildGangnamCOEXDistrict() {
    // 강남 GT타워 (특유의 물결 트위스트 유리 타워!)
    const gt = new THREE.Group();
    this._addFoundation(gt, 12, 12, 0x334155);
    const gtMat = archMat("glass_blue");
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.4, 8.5), gtMat);
      seg.position.set(Math.sin(i * 0.55) * 0.85, 2.2 + i * 4.3, 0);
      seg.rotation.y = i * 0.08;
      seg.castShadow = true;
      gt.add(seg);
    }
    this._place(gt, 436.1, 623.8, 0, {
      footprint: 10,
      interactive: { id: "lm-gt-tower", label: "강남 GT타워", info: "강남대로 스카이라인을 상징하는 곡선형 글래스 타워!" },
    });

    // 삼성타운 서초 3동 (468, 653)
    this._place(this._createSkyscraper(10.5, 40.6, 10.5, "glass_blue"), 454, 658, -0.35, { footprint: 9 });
    this._place(this._createSkyscraper(9.5, 34.0, 9.5, "glass_silver_gold"), 472, 668, -0.35, { footprint: 9 });
    this._place(this._createSkyscraper(9.5, 32.0, 9.5, "glass_blue"), 490, 662, -0.35, { footprint: 9 });

    // 강남파이낸스센터 GFC (204m = 40.8u)
    this._place(this._createBeveledTower(13.5, 40.8, 12, "glass_blue"), 644.5, 577.2, -0.35, {
      footprint: 12,
      interactive: { id: "lm-gfc", label: "강남파이낸스센터 (GFC)", info: "테헤란로 역삼역 중심 45층 랜드마크 GFC!" },
    });

    // 삼성 COEX 무역센터 (228m = 45.6u) + 파르나스 + 아셈 + 코엑스 컨벤션 몰 + 봉은사
    const placedCoex = this._place(this._createBeveledTower(12, 45.6, 12, "glass_silver_gold"), 1040, 313, -0.32, {
      footprint: 12,
      interactive: { id: "lm-coex", label: "삼성 COEX · 무역센터", info: "강남 테헤란로의 심장 COEX 트레이드 타워와 스타필드 코엑스몰!" },
    });
    placedCoex.updateMatrixWorld(true);
    const coexApex = placedCoex.localToWorld(new THREE.Vector3(0, 46.5, 0));
    this.searchlightAnchors.push({ x: coexApex.x, y: coexApex.y, z: coexApex.z, name: "coex" });
    this._place(this._createSkyscraper(11.5, 36.6, 11, "glass_blue"), 1068, 336, -0.32, { footprint: 10 });
    this._place(this._createSkyscraper(11.5, 35.4, 11, "glass_blue"), 1018, 286, -0.32, { footprint: 10 });
    this._place(this._createClassicHall(28, 7.2, 18), 1046, 354, -0.32, { footprint: 20 });
    // COEX K-POP 스퀘어 곡면 실시간 아나모픽 LED 미디어 파사드 (GLSL 파동 셰이더!)
    const kpopMat = createKpopAnamorphicMaterial();
    const kpopBox = new THREE.Group();
    const kBase = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.6, 7.2), archMat("granite_stone")); kBase.position.y = 2.3;
    const kScreen = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 3.6, 12, 4), kpopMat); kScreen.position.set(0, 5.2, 3.75);
    const kFrame = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.9, 0.35), brushedMetalMat(0x1f2937)); kFrame.position.set(0, 5.2, 3.56);
    kpopBox.add(kBase, kFrame, kScreen);
    this._place(kpopBox, 1068, 362, -0.32, {
      footprint: 10,
      interactive: { id: "lm-kpop-square", label: "COEX K-POP 스퀘어", info: "국내 최대 아나모픽 LED 미디어 파사드가 빛나는 삼성역 K-POP 스퀘어!" },
    });
    this._place(this._createHanokPavilion(7.5, 6.0, false), 1062.9, 259.7, 0, { footprint: 10 });
  }

  // =========================================================================
  // 6. 잠실 · 롯데월드타워 (555m = 111u!!) · 롯데월드 · 석촌호수 · 잠실종합운동장
  // =========================================================================
  _buildJamsilDistrict() {
    // 롯데월드타워 (555m = 111u — 32-seg 플루티드 유리 + 16개 다이어그리드 리브 + 전용 Emissive LED 핀 + 트윈윙 크라운!)
    const lt = new THREE.Group();
    this._addFoundation(lt, 18, 18, 0x334155);
    const diagridSet = getDiagridGlassPBRSet();
    const lotteEmit = createLotteSpireEmissiveMap();
    const towerGlass = new THREE.MeshPhysicalMaterial({
      color: 0xd0e8ff,
      map: diagridSet.map,
      normalMap: diagridSet.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: diagridSet.roughnessMap,
      aoMap: diagridSet.aoMap,
      aoMapIntensity: 0.5,
      emissive: 0x7ec8f2,
      emissiveMap: lotteEmit,
      emissiveIntensity: 0.38,
      metalness: 0.78,
      roughness: 0.12,
      clearcoat: 0.92,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.5,
    });
    // 롯데월드타워 본체 유리는 절제된 핀 발광을 유지하고 상단 랜턴 크라운만 nightGlowMats로 강조한다.
    const diagrid = brushedMetalMat(0xdce6f0);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.4, 102, 32, 6), towerGlass);
    core.position.y = 51; core.rotation.y = Math.PI * 0.125; core.castShadow = true;
    lt.add(core);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI * 0.125;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 103, 8), diagrid);
      rib.position.set(Math.cos(a) * 4.7, 51.5, Math.sin(a) * 4.7);
      rib.rotation.z = Math.cos(a) * 0.031;
      rib.rotation.x = -Math.sin(a) * 0.031;
      lt.add(rib);
    }
    for (const [ry, rr] of [[95.0, 3.62], [99.5, 3.40]]) {
      const obsRing = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.26, 12, 36), diagrid);
      obsRing.rotation.x = Math.PI * 0.5;
      obsRing.position.y = ry;
      lt.add(obsRing);
    }
    for (const sx of [-1.4, 1.4]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.4, 3.8, 2, 2, 2), diagrid);
      wing.position.set(sx, 106.2, 0);
      wing.rotation.z = sx > 0 ? 0.08 : -0.08;
      lt.add(wing);
    }
    const crownGlow = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveMap: lotteEmit,
      emissiveIntensity: 1.15,
      roughness: 0.16,
      metalness: 0.35,
    });
    this.nightGlowMats.push(crownGlow);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.8, 7.6, 24), crownGlow);
    lantern.position.y = 105.8;
    const summit = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), pbrMat(0xef4444, 0.2, 0.2, { emissive: 0xff2222, emissiveIntensity: 1.6 }));
    summit.position.y = 111.0;
    this.nightGlowMats.push(summit.material);
    lt.add(lantern, summit);

    const mall = new THREE.Mesh(new THREE.BoxGeometry(26, 8.2, 16), archMat("luxury_mall"));
    mall.position.set(-14, 4.1, 2); mall.castShadow = true;
    lt.add(mall);

    const placedLotte = this._place(lt, 1813.4, 297.5, -0.18, {
      footprint: 20,
      interactive: { id: "lm-lotte-tower", label: "롯데월드타워 123F (555m)", info: "대한민국 최고층 555m 롯데월드타워! 석촌호수와 한강, 서울 전역이 발아래 펼쳐집니다.", action: "firework", radius: 34 },
    });
    placedLotte.updateMatrixWorld(true);
    const lotteApex = placedLotte.localToWorld(new THREE.Vector3(0, 111.0, 0));
    this.searchlightAnchors.push({ x: lotteApex.x, y: lotteApex.y, z: lotteApex.z, name: "lotte" });

    // 롯데월드 어드벤처 돔 & 매직아일랜드 성 (석촌호수 서호 위 5첨탑 동화성!)
    const lw = new THREE.Group();
    const lwBody = new THREE.Mesh(new THREE.BoxGeometry(22, 9.5, 16), archMat("luxury_mall")); lwBody.position.y = 4.75;
    const lwDome = new THREE.Mesh(new THREE.SphereGeometry(8.8, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), pbrMat(0xcde2f2, 0.14, 0.48, { transparent: true, opacity: 0.72 }));
    lwDome.position.y = 9.5; lwDome.scale.set(1.2, 0.55, 0.85);
    const castleWall = pbrMat(0xe5e7eb, 0.52, 0.18);
    const castleRoof = pbrMat(0x1d4ed8, 0.34, 0.45);
    const spireCoords = [[0, 0, 1.4, 9.2], [-2.2, 1.6, 0.9, 5.8], [2.2, 1.6, 0.9, 5.8], [-2.0, -1.6, 0.85, 5.2], [2.0, -1.6, 0.85, 5.2]];
    const castleGroup = new THREE.Group();
    castleGroup.position.set(12, 0, 14);
    for (const [cx, cz, r, h] of spireCoords) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 10), castleWall);
      t.position.set(cx, h * 0.5, cz);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(r * 1.15, h * 0.55, 10), castleRoof);
      rf.position.set(cx, h + h * 0.275, cz);
      castleGroup.add(t, rf);
    }
    lw.add(lwBody, lwDome, castleGroup);
    this._place(lw, 1732.1, 328.6, 0, { footprint: 18 });

    // 올림픽공원 세계평화의 문 (1985, 225)
    const pg = new THREE.Group();
    const pgStone = pbrMat(0xd6d3d1, 0.78, 0.08);
    const pgWing = pbrMat(0xb91c1c, 0.45, 0.22);
    for (const sx of [-7.5, 7.5]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 9.5, 3.6), pgStone);
      pier.position.set(sx, 4.75, 0);
      pg.add(pier);
    }
    const pgRoof = new THREE.Mesh(new THREE.BoxGeometry(22, 1.8, 5.4), pgWing);
    pgRoof.position.y = 10.2;
    const pgTop = new THREE.Mesh(new THREE.BoxGeometry(26, 0.9, 6.2), pbrMat(0x1e3a8a, 0.42, 0.35));
    pgTop.position.y = 11.4;
    pg.add(pgRoof, pgTop);
    this._place(pg, 1985, 222, 0, {
      footprint: 14,
      interactive: { id: "lm-peace-gate", label: "올림픽공원 세계평화의 문", info: "1988 서울올림픽의 영광을 기념하는 김중업 건축가의 상징물 세계평화의 문!" },
    });

    // 잠실종합운동장 올림픽주경기장 (48-seg 곡선 리브 타원 스타디움!)
    const st = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.TorusGeometry(18.5, 4.2, 16, 48), granitePbrMat());
    bowl.rotation.x = Math.PI * 0.5;
    bowl.scale.set(1.22, 0.94, 1.35);
    bowl.position.y = 4.4; bowl.castShadow = true;
    const roofRim = new THREE.Mesh(new THREE.TorusGeometry(18.5, 1.4, 14, 48), brushedMetalMat(0xf1f5f9));
    roofRim.rotation.x = Math.PI * 0.5;
    roofRim.scale.set(1.22, 0.94, 0.9);
    roofRim.position.y = 9.0;
    const pitch = new THREE.Mesh(new THREE.CircleGeometry(15.2, 36), pbrMat(0x2d6a3e, 0.92, 0.02));
    pitch.rotation.x = -Math.PI * 0.5;
    pitch.scale.set(1.2, 0.92, 1);
    pitch.position.y = 0.4;
    // 시그니처 36개 곡선 콘크리트 외부 리브 (1 draw call InstancedMesh)
    const ribGeo = new THREE.BoxGeometry(0.62, 9.2, 3.6);
    const ribMat = granitePbrMat();
    const ribInst = new THREE.InstancedMesh(ribGeo, ribMat, 36);
    const rDummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      rDummy.position.set(Math.cos(a) * 24.4, 4.6, Math.sin(a) * 18.8);
      rDummy.rotation.set(0, -a + Math.PI * 0.5, 0);
      rDummy.scale.set(1, 1, 1);
      rDummy.updateMatrix();
      ribInst.setMatrixAt(i, rDummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    st.add(bowl, roofRim, pitch, ribInst);
    this._place(st, 1290.7, 239.8, 0.1, {
      footprint: 30,
      interactive: { id: "lm-olympic-stadium", label: "잠실종합운동장 올림픽주경기장", info: "1988 서울올림픽의 주 무대 잠실종합운동장!" },
    });
  }

  // =========================================================================
  // 7. 성수 (아크로·트리마제·서울숲) · 건대 스타시티 · 강변 테크노마트
  // =========================================================================
  _buildSeongsuKonkukGangbyeon() {
    this._place(this._createSkyscraper(11, 39.8, 10, "glass_blue"), 775.1, -397.4, 0.2, { footprint: 10 });
    this._place(this._createSkyscraper(11, 30.0, 10, "glass_silver_gold"), 791.0, -295.3, 0.1, { footprint: 10 });
    this._place(this._createSkyscraper(12, 39.2, 10, "glass_blue"), 1280.1, -281.9, -0.15, { footprint: 11 });
    // 건대 커먼그라운드 블루 컨테이너 팝업 몰
    const cg = new THREE.Group();
    const cBlue = pbrMat(0x0369a1, 0.42, 0.52);
    const cDark = pbrMat(0x0c4a6e, 0.42, 0.55);
    for (let i = -2; i <= 2; i++) {
      const box1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 6.2), i % 2 === 0 ? cBlue : cDark);
      box1.position.set(i * 3.0, 1.1, 0);
      const box2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 5.4), i % 2 === 0 ? cDark : cBlue);
      box2.position.set(i * 3.0, 3.3, 0.4);
      cg.add(box1, box2);
    }
    this._place(cg, 1218, -338, -0.25, {
      footprint: 12,
      interactive: { id: "lm-common-ground", label: "건대 커먼그라운드", info: "국내 최대 팝업 컨테이너 복합 쇼핑몰 커먼그라운드!" },
    });
    this._place(this._createSkyscraper(13, 37.8, 10, "glass_silver_gold"), 1691.5, -219.8, 0.05, { footprint: 12 });
  }

  // =========================================================================
  // 7b. 핵심 요충지 24선 확장 (종로·남산·노들섬·서울달·강남·잠실·성수)
  // =========================================================================
  _buildStrategicLandmarksExpansion() {
    const granite = granitePbrMat();
    const roof = giwaRoofMat();
    const dan = archMat("hanok_palace");
    const bronze = bronzePatinaMat(0xd4a45a);
    const dummy = new THREE.Object3D();

    // 1) 남산 한양도성 성곽길 (등고선 접지 InstancedMesh)
    const wallSegs = 28;
    const wallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 2.1, 1.15), granite, wallSegs);
    for (let i = 0; i < wallSegs; i++) {
      const ang = -Math.PI * 0.85 + (i / wallSegs) * Math.PI * 1.4;
      const wx = -208.4 + Math.cos(ang) * 32.0;
      const wz = -559.4 + Math.sin(ang) * 26.0;
      const wy = this._groundY(wx, wz);
      dummy.position.set(wx, wy + 0.85, wz);
      dummy.rotation.set(0, -ang + Math.PI * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);
    }
    wallInst.instanceMatrix.needsUpdate = true;
    this.group.add(wallInst);

    // 2) 광화문 복원 월대 & 해치 석상 2기 (-407.9, -1094)
    const woldae = new THREE.Group();
    const wSlab = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 18.0), granite); wSlab.position.y = 0.275;
    woldae.add(wSlab);
    for (const sx of [-5.8, 5.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.85, 18.0), granite); rail.position.set(sx, 0.65, 0);
      const haechiBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 2.0), granite); haechiBase.position.set(sx, 0.55, 9.6);
      const haechiBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.1, 1.65), pbrMat(0xd6d3d1, 0.68, 0.1)); haechiBody.position.set(sx, 1.55, 9.6);
      woldae.add(rail, haechiBase, haechiBody);
    }
    this._place(woldae, -407.9, -1094.0, 0, {
      footprint: 12, allowOnRoad: true, collide: false,
      interactive: { id: "lm-gwanghwamun-woldae", label: "광화문 월대 · 해치 석상", info: "2023년 100년 만에 복원된 경복궁 정문 어도 월대와 수호신 해치 석상!" },
    });

    // 3) 창덕궁 인정전 (-158.9, -1185.5)
    const cdg = new THREE.Group();
    this._addFoundation(cdg, 22, 16, 0x78716c);
    const cdBase = new THREE.Mesh(new THREE.BoxGeometry(18, 1.4, 13), granite); cdBase.position.y = 0.7;
    const cdH1 = new THREE.Mesh(new THREE.BoxGeometry(13, 3.2, 8.8), dan); cdH1.position.y = 3.0; cdH1.castShadow = true;
    const cdR1 = new THREE.Mesh(new THREE.BoxGeometry(16.5, 1.1, 11.4), roof); cdR1.position.y = 5.1;
    const cdH2 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.2, 6.2), dan); cdH2.position.y = 6.6;
    const cdR2 = new THREE.Mesh(new THREE.BoxGeometry(12.8, 1.2, 8.4), roof); cdR2.position.y = 8.2;
    cdg.add(cdBase, cdH1, cdR1, cdH2, cdR2);
    this._place(cdg, -158.9, -1185.5, 0, {
      footprint: 18,
      interactive: { id: "lm-changdeokgung", label: "창덕궁 인정전 (유네스코)", info: "자연 지형을 그대로 살린 조선 궁궐 건축의 백미, 유네스코 세계문화유산 창덕궁!" },
    });

    // 4) 종묘 정전 (-104.2, -1067.8) — 특유의 19칸 초장축 수평 열주!
    const jm = new THREE.Group();
    this._addFoundation(jm, 34, 12, 0x78716c);
    const jmCourt = new THREE.Mesh(new THREE.BoxGeometry(32, 0.9, 10), granite); jmCourt.position.y = 0.45;
    const jmHall = new THREE.Mesh(new THREE.BoxGeometry(29.5, 3.0, 5.4), dan); jmHall.position.set(0, 2.4, -1.6);
    const jmRoof = new THREE.Mesh(new THREE.BoxGeometry(32.5, 1.4, 7.8), roof); jmRoof.position.set(0, 4.5, -1.6);
    jm.add(jmCourt, jmHall, jmRoof);
    const colMat = pbrMat(0x7c2d12, 0.65, 0.08);
    for (let i = -9; i <= 9; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 3.1, 8), colMat);
      c.position.set(i * 1.52, 2.45, 1.35);
      jm.add(c);
    }
    this._place(jm, -104.2, -1067.8, 0, {
      footprint: 22,
      interactive: { id: "lm-jongmyo", label: "종묘 정전 (유네스코)", info: "세계에서 가장 긴 단일 목조건축물 중 하나인 19칸 초장축 수평 열주, 조선 왕실 사당 종묘!" },
    });

    // 5) 인사동 쌈지길 (-268.4, -1072.3) & 익선동 한옥카페거리 (-183.6, -1072.3)
    const ssg = new THREE.Group();
    this._addFoundation(ssg, 13, 13, 0x64748b);
    const ssgWall = archMat("brick_urban");
    for (let f = 0; f < 4; f++) {
      const y = 1.4 + f * 2.1;
      for (const [sx, sz, w, d] of [[0, -4.6, 11, 2.2], [0, 4.6, 11, 2.2], [-4.6, 0, 2.2, 7.0], [4.6, 0, 2.2, 7.0]]) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 1.85, d), ssgWall);
        seg.position.set(sx, y, sz);
        ssg.add(seg);
      }
    }
    this._place(ssg, -268.4, -1072.3, 0, {
      footprint: 12,
      interactive: { id: "lm-ssamziegil", label: "인사동 쌈지길", info: "중앙 중정을 따라 4층까지 나선형으로 이어지는 인사동 전통 공예 문화거리 쌈지길!" },
    });
    for (const [ix, iz] of [[-192, -1080], [-178, -1078], [-192, -1064], [-176, -1062], [-184, -1052]]) {
      this._place(this._createHanok(5.8, 4.2), ix, iz, 0, { footprint: 6 });
    }

    // 6) 을지로 세운상가 공중보행데크 (-98.9, -939.1)
    const sw = new THREE.Group();
    const swMat = pbrMat(0x94a3b8, 0.72, 0.16);
    const swDeck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.85, 36.0), swMat); swDeck.position.y = 4.2;
    const swCore = new THREE.Mesh(new THREE.BoxGeometry(5.6, 7.4, 24.0), archMat("granite_stone")); swCore.position.y = 3.7;
    const swLed = pbrMat(0xfbbf24, 0.25, 0.3, { emissive: 0xf59e0b, emissiveIntensity: 0.85 });
    this.nightGlowMats.push(swLed);
    const swStrip = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.25, 35.6), swLed); swStrip.position.y = 4.65;
    sw.add(swCore, swDeck, swStrip);
    this._place(sw, -98.9, -939.1, 0, {
      footprint: 16,
      interactive: { id: "lm-sewoon", label: "을지로 세운상가 · 다시세운 보행교", info: "종묘에서 퇴계로까지 이어지는 힙지로의 중심 세운상가 공중보행데크!" },
    });

    // 7) 노들섬 복합문화공간 (-738.1, 186.5 — 한강대교 중앙 인공섬!)
    const nodeul = new THREE.Group();
    const ndIsland = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 20.5, 2.8, 24), pbrMat(0x4b6e42, 0.9, 0.02));
    ndIsland.scale.set(1.35, 1, 0.78); ndIsland.position.y = 0.8;
    const ndHall = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.6, 7.6), pbrMat(0x9c6b43, 0.74, 0.08)); ndHall.position.set(-4.5, 4.2, -1.5);
    const ndGlass = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.8, 6.4), archMat("glass_blue")); ndGlass.position.set(8.2, 3.8, 1.2);
    const ndGlow = pbrMat(0xfef08a, 0.2, 0.2, { emissive: 0xfbbf24, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(ndGlow);
    const ndStage = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.25, 0.25), ndGlow); ndStage.position.set(-4.5, 6.6, 2.5);
    nodeul.add(ndIsland, ndHall, ndGlass, ndStage);
    const waterY = this.terrain?.waterLevel ?? -0.8;
    nodeul.position.set(-738.1, waterY + 0.1, 186.5);
    this.group.add(nodeul);
    this.landmarkCount++;
    this.interactiveSpots.push({
      id: "lm-nodeul-island",
      kind: "seoul_landmark",
      label: "노들섬 복합문화공간",
      info: "한강대교 중앙에 떠 있는 음악과 노을의 섬 노들섬! 라이브하우스와 잔디마당이 펼쳐집니다.",
      x: -738.1, y: waterY + 2.2, z: 186.5, radius: 28,
    });

    // 8) 여의도 서울달 (SEOULDAL) 계류식 가스기구 (-1363.1, -4.4)
    const dalGroup = new THREE.Group();
    dalGroup.userData.isDynamic = true;
    const dalY0 = this._groundY(-1363.1, -4.4);
    const dalBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.8, 20), granite);
    dalBase.position.set(-1363.1, dalY0 + 0.4, -4.4);
    this.group.add(dalBase);
    const dalOrbMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 0.95,
      roughness: 0.35,
      metalness: 0.05,
    });
    this.nightGlowMats.push(dalOrbMat);
    const dalOrb = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 18), dalOrbMat);
    const dalBasket = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.32, 8, 18), brushedMetalMat(0x334155));
    dalBasket.rotation.x = Math.PI * 0.5;
    dalBasket.position.y = -5.6;
    const dalTether = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 26, 6), brushedMetalMat(0x64748b));
    dalTether.position.y = -18.0;
    dalGroup.add(dalOrb, dalBasket, dalTether);
    dalGroup.position.set(-1363.1, dalY0 + 22.0, -4.4);
    this.group.add(dalGroup);
    this._seoulDal = { mesh: dalGroup, x: -1363.1, z: -4.4, baseY: dalY0 };
    this.interactiveSpots.push({
      id: "lm-seouldal",
      kind: "seoul_landmark",
      action: "firework",
      label: "여의도 서울달 (SEOULDAL)",
      info: "여의도공원 상공 130m까지 떠오르는 보름달 모양 계류식 가스기구 서울달!",
      x: -1363.1, y: dalY0 + 4, z: -4.4, radius: 26,
    });

    // 9) COEX 강남스타일 황금 손 조형물 + 봉은사 23m 미륵대불 + 압구정 갤러리아 동적 GLSL 미디어 패널
    const gsHand = new THREE.Group();
    const gsPed = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.2, 3.4), granite); gsPed.position.y = 0.6;
    const gsPalmL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.7), bronze); gsPalmL.position.set(-0.65, 2.2, 0.25); gsPalmL.rotation.z = -0.35;
    const gsPalmR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.7), bronze); gsPalmR.position.set(0.65, 2.2, -0.25); gsPalmR.rotation.z = 0.35;
    gsHand.add(gsPed, gsPalmL, gsPalmR);
    this._place(gsHand, 1080.0, 350.0, -0.32, {
      footprint: 6, allowOnRoad: true,
      interactive: { id: "lm-gangnam-style", label: "COEX 강남스타일 황금 손", info: "강남 삼성동 코엑스 동측 광장의 시그니처 포토존 강남스타일 조형물!" },
    });
    const mireuk = new THREE.Group();
    const mPed = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 2.0, 14), granite); mPed.position.y = 1.0;
    const mBody = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.55, 6.4, 14), pbrMat(0xd6d3d1, 0.74, 0.08)); mBody.position.y = 5.2;
    const mHead = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), pbrMat(0xd6d3d1, 0.74, 0.08)); mHead.position.y = 9.0;
    const mCrown = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 0.9, 0.75, 12), granite); mCrown.position.y = 10.0;
    mireuk.add(mPed, mBody, mHead, mCrown);
    this._place(mireuk, 1068.0, 244.0, 0, {
      footprint: 8,
      interactive: { id: "lm-bongeunsa-buddha", label: "봉은사 미륵대불 (23m)", info: "초고층 강남 빌딩숲을 굽어보는 천년고찰 봉은사 23m 미륵대불!" },
    });

    // 압구정 갤러리아 동적 GLSL 디스크 미디어 파사드 패널 (709.8, 25.4)
    const galMat = createGalleriaDiscMaterial();
    const galScreen = new THREE.Mesh(new THREE.PlaneGeometry(21.4, 8.6), galMat);
    const galY = this._groundY(709.8, 18.0);
    galScreen.position.set(709.8, galY + 5.0, 25.4);
    galScreen.rotation.y = -0.18;
    galScreen.userData.isDynamic = true;
    this.group.add(galScreen);

    // 10) 강남대로 미디어폴 12기 + 신사 가로수길 황금 은행나무 터널 + 선정릉 + 타워팰리스 3동 + 고속터미널
    const poleMat = brushedMetalMat(0x1e293b);
    const mediaGlow = pbrMat(0x38bdf8, 0.2, 0.3, { emissive: 0x0ea5e9, emissiveIntensity: 1.05 });
    this.nightGlowMats.push(mediaGlow);
    const mpPoleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), poleMat, 12);
    const mpLedInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 2.2, 0.5), mediaGlow, 12);
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -7.2 : 7.2;
      const frac = Math.floor(i / 2) / 5;
      const mx = 445 + frac * 42 + side;
      const mz = 490 + frac * 130;
      const my = this._groundY(mx, mz);
      dummy.position.set(mx, my + 2.7, mz);
      dummy.rotation.set(0, -0.22, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mpPoleInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(mx, my + 4.0, mz);
      dummy.updateMatrix();
      mpLedInst.setMatrixAt(i, dummy.matrix);
    }
    mpPoleInst.instanceMatrix.needsUpdate = true;
    mpLedInst.instanceMatrix.needsUpdate = true;
    this.group.add(mpPoleInst, mpLedInst);

    // 신사 가로수길 황금 은행나무 24그루 (400.8, 119.9 축선)
    const gTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 2.6, 7), pbrMat(0x4b3629, 0.9, 0.02), 24);
    const gLeaf = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.85, 1), pbrMat(0xfacc15, 0.72, 0.02), 24);
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -4.8 : 4.8;
      const step = (Math.floor(i / 2) - 5.5) * 7.2;
      const gx = 400.8 + step * 0.28 + side;
      const gz = 119.9 + step * 0.95;
      const gy = this._groundY(gx, gz);
      dummy.position.set(gx, gy + 1.3, gz);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gTrunk.setMatrixAt(i, dummy.matrix);
      dummy.position.set(gx, gy + 3.2, gz);
      dummy.scale.set(1.15, 0.95, 1.15);
      dummy.updateMatrix();
      gLeaf.setMatrixAt(i, dummy.matrix);
    }
    gTrunk.instanceMatrix.needsUpdate = true;
    gLeaf.instanceMatrix.needsUpdate = true;
    this.group.add(gTrunk, gLeaf);

    // 선정릉 (863.4, 379.6) — 테헤란로 중앙 유네스코 왕릉 봉분 3기 + 홍살문 + 소나무 숲
    const sjn = new THREE.Group();
    const grassMat = pbrMat(0x2f6b3a, 0.92, 0.02);
    for (const [mx, mz, mr, mh] of [[0, 0, 8.5, 4.2], [-14, -8, 6.8, 3.4], [14, -6, 6.5, 3.2]]) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(mr, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), grassMat);
      mound.scale.set(1, mh / mr, 1);
      mound.position.set(mx, 0, mz);
      sjn.add(mound);
    }
    // 홍살문 (Red spiked sacred gate)
    const redWood = pbrMat(0xb91c1c, 0.62, 0.08);
    for (const hx of [-2.2, 2.2]) {
      const hp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.8, 8), redWood);
      hp.position.set(hx, 2.4, 15.0);
      sjn.add(hp);
    }
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 0.35), redWood); hBeam.position.set(0, 4.5, 15.0);
    sjn.add(hBeam);
    this._place(sjn, 863.4, 379.6, 0, {
      footprint: 24,
      interactive: { id: "lm-seonjeongneung", label: "선정릉 (유네스코 왕릉 숲)", info: "테헤란로 초고층 빌딩숲 한가운데 보존된 조선 성종·중종 왕릉 선정릉!" },
    });

    // 도곡 타워팰리스 3동 (948.2, 832.5) + 고속터미널 센트럴시티 (86.5, 470.6)
    this._place(this._createBeveledTower(11.5, 52.8, 11.5, "glass_blue"), 948.2, 832.5, -0.15, {
      footprint: 11,
      interactive: { id: "lm-tower-palace", label: "도곡 타워팰리스 (69F)", info: "강남 도곡동 스카이라인을 대표하는 초고층 주상복합 3동 클러스터!" },
    });
    this._place(this._createBeveledTower(10.5, 46.0, 10.5, "glass_silver_gold"), 972.0, 842.0, -0.15, { footprint: 10 });
    this._place(this._createBeveledTower(10.5, 44.0, 10.5, "glass_blue"), 926.0, 846.0, -0.15, { footprint: 10 });
    this._place(this._createSkyscraper(24, 14, 18, "luxury_mall", "고속터미널", "CENTRAL CITY", "#f59e0b"), 86.5, 470.6, 0.08, {
      footprint: 20,
      interactive: { id: "lm-express-terminal", label: "고속터미널 · 센트럴시티", info: "3·7·9호선 환승과 신세계백화점 강남점이 결합된 서울 남부 최대 교통 허브!" },
    });

    // 11) 잠실종합운동장 올림픽 성화대 (1264, 212)
    const cauldron = new THREE.Group();
    const cStem = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 7.6, 16), brushedMetalMat(0xdce4ee)); cStem.position.y = 3.8;
    const cBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 1.2, 2.2, 20), brushedMetalMat(0xf5d694)); cBowl.position.y = 8.4;
    const cFlameMat = pbrMat(0xf97316, 0.2, 0.1, { emissive: 0xff5500, emissiveIntensity: 2.0 });
    this.nightGlowMats.push(cFlameMat);
    const cFlame = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.8, 12), cFlameMat); cFlame.position.y = 11.2;
    cauldron.add(cStem, cBowl, cFlame);
    this._place(cauldron, 1264.0, 212.0, 0, {
      footprint: 6, allowOnRoad: true,
      interactive: { id: "lm-olympic-cauldron", label: "88 서울올림픽 성화대", info: "1988 서울올림픽의 불꽃이 타올랐던 잠실종합운동장 올림픽 성화대!", action: "firework" },
    });

    // 12) 성수 서울숲 언더스탠드에비뉴 컬러 컨테이너 (780.4, -397.4) + 서울숲 한강 보행육교 + 응봉산 팔각정 (526.2, -492.8)
    const usa = new THREE.Group();
    const cColors = [0xea580c, 0x0284c7, 0x16a34a, 0xd97706, 0xdb2777];
    for (let i = 0; i < 5; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 5.8), pbrMat(cColors[i], 0.42, 0.45));
      box.position.set((i - 2) * 3.5, 1.2, 0);
      usa.add(box);
    }
    this._place(usa, 780.4, -397.4, 0.22, {
      footprint: 12,
      interactive: { id: "lm-understand-avenue", label: "서울숲 언더스탠드에비뉴", info: "116개 컬러 컨테이너로 조성된 서울숲 입구 소셜·크리에이티브 스트리트!" },
    });
    // 서울숲→한강 보행육교 (강변북로 상공 횡단)
    const sfBridge = new THREE.Group();
    const sfDeck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 28.0), brushedMetalMat(0xcbd5e1)); sfDeck.position.y = 5.2;
    const sfArch = new THREE.Mesh(new THREE.TorusGeometry(11.0, 0.35, 8, 24, Math.PI), brushedMetalMat(0x22c55e));
    sfArch.rotation.y = Math.PI * 0.5; sfArch.position.y = 5.2;
    sfBridge.add(sfDeck, sfArch);
    this._place(sfBridge, 695.0, -342.0, 0.15, { footprint: 10, allowOnRoad: true, collide: false });
    // 응봉산 팔각정 (526.2, -492.8)
    this._place(this._createHanokPavilion(6.8, 6.8, false), 526.2, -492.8, 0, {
      footprint: 10, allowOnRoad: true,
      interactive: { id: "lm-eungbong-pavilion", label: "응봉산 팔각정 (야경 명소)", info: "성수대교·한강·서울숲 야경과 봄 개나리 군락으로 유명한 응봉산 정상 팔각정!" },
    });
  }

  _createBridgeDeckTexture() {
    if (this._bridgeDeckTex) return this._bridgeDeckTex;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext("2d");
    // Realistic multi-lane Korean Han River bridge tarmac
    ctx.fillStyle = "#363e4a";
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 2200; i++) {
      const gx = (i * 79) % 512;
      const gy = (i * 157) % 256;
      const v = 38 + (i % 24);
      ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.35)`;
      ctx.fillRect(gx, gy, 2, 2);
    }
    // Outer concrete shoulder / barrier curb edge
    ctx.fillStyle = "#a3adb8";
    ctx.fillRect(0, 0, 20, 256);
    ctx.fillRect(492, 0, 20, 256);
    // White edge lines
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(28, 0, 7, 256);
    ctx.fillRect(477, 0, 7, 256);
    // Double yellow Korean median line
    ctx.fillStyle = "#facc15";
    ctx.fillRect(247, 0, 6, 256);
    ctx.fillRect(259, 0, 6, 256);
    // Dashed white lane dividers (4-lane per direction visual density)
    ctx.fillStyle = "rgba(241,245,249,0.9)";
    for (let y = 14; y < 256; y += 64) {
      ctx.fillRect(102, y, 5, 30);
      ctx.fillRect(175, y, 5, 30);
      ctx.fillRect(332, y, 5, 30);
      ctx.fillRect(405, y, 5, 30);
    }
    // Subtle metallic steel expansion joint stripe across deck
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.fillRect(20, 0, 472, 4);
    ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
    ctx.fillRect(20, 4, 472, 2);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    this._bridgeDeckTex = tex;
    return tex;
  }

  /**
   * Generates a single continuous multi-part bridge deck + side girders + underside + barriers
   * from rampStart..rampEnd with uninterrupted metric UVs and +Y/outward normals (zero UV stretch!).
   */
  _buildContinuousBridgeStructure(parent, rb, roadMat, pierMat, accentMat, lampPoleMat, lampGlowMat, waterY) {
    const hw = rb.width * 0.5;
    const deckOffset = 0.14;
    const deckThick = 0.56;
    const girderH = 1.05;
    const girderHW = hw * 0.86;
    const barrierW = 0.44;
    const barrierH = 0.78;
    const sStart = rb.rampStart;
    const sEnd = rb.rampEnd;
    const totalLen = Math.max(4, sEnd - sStart);
    const step = 3.0;
    const segCount = Math.max(8, Math.ceil(totalLen / step));

    const deckPos = [], deckNor = [], deckUv = [];
    const bodyPos = [], bodyNor = [], bodyUv = [];
    const railPos = [], railNor = [], railUv = [];

    const pushTri = (pArr, nArr, uArr, a, b, c, nrm, ua, ub, uc) => {
      pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      nArr.push(nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2]);
      uArr.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };

    const evalY = (s) => {
      const clamped = Math.max(sStart, Math.min(sEnd, s));
      return evalBridgeElevationAtS(rb, clamped) + deckOffset;
    };

    const ss = [];
    const ys = [];
    for (let i = 0; i <= segCount; i++) {
      const s = sStart + (i / segCount) * totalLen;
      ss.push(s);
      ys.push(evalY(s));
    }

    const vScale = 1 / 16.0;
    for (let i = 0; i < segCount; i++) {
      const s0 = ss[i], s1 = ss[i + 1];
      const y0 = ys[i], y1 = ys[i + 1];
      const v0 = (s0 - sStart) * vScale;
      const v1 = (s1 - sStart) * vScale;
      const ds = s1 - s0;
      const dy = y1 - y0;
      const nLen = Math.hypot(ds, dy) || 1;
      const upY = ds / nLen;
      const upZ = -dy / nLen;

      // Top multi-lane asphalt deck (+Y/slope normal)
      const tl0 = [-hw, y0, s0], tr0 = [hw, y0, s0];
      const tl1 = [-hw, y1, s1], tr1 = [hw, y1, s1];
      pushTri(deckPos, deckNor, deckUv, tl0, tl1, tr1, [0, upY, upZ], [0, v0], [0, v1], [1, v1]);
      pushTri(deckPos, deckNor, deckUv, tl0, tr1, tr0, [0, upY, upZ], [0, v0], [1, v1], [1, v0]);

      // Continuous deck curb fascia + box girder underneath
      const dl0 = [-hw, y0 - deckThick, s0], dr0 = [hw, y0 - deckThick, s0];
      const dl1 = [-hw, y1 - deckThick, s1], dr1 = [hw, y1 - deckThick, s1];
      const gl0 = [-girderHW, y0 - deckThick - girderH, s0], gr0 = [girderHW, y0 - deckThick - girderH, s0];
      const gl1 = [-girderHW, y1 - deckThick - girderH, s1], gr1 = [girderHW, y1 - deckThick - girderH, s1];
      // Left & right deck edge
      pushTri(bodyPos, bodyNor, bodyUv, tl0, dl1, tl1, [-1, 0, 0], [0, v0], [1, v1], [0, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, tl0, dl0, dl1, [-1, 0, 0], [0, v0], [1, v0], [1, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, tr0, tr1, dr1, [1, 0, 0], [0, v0], [0, v1], [1, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, tr0, dr1, dr0, [1, 0, 0], [0, v0], [1, v1], [1, v0]);
      // Left & right girder web
      pushTri(bodyPos, bodyNor, bodyUv, dl0, gl1, dl1, [-1, 0, 0], [0, v0], [1, v1], [0, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, dl0, gl0, gl1, [-1, 0, 0], [0, v0], [1, v0], [1, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, dr0, dr1, gr1, [1, 0, 0], [0, v0], [0, v1], [1, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, dr0, gr1, gr0, [1, 0, 0], [0, v0], [1, v1], [1, v0]);
      // Underside soffit
      pushTri(bodyPos, bodyNor, bodyUv, gl0, gr1, gl1, [0, -1, 0], [0, v0], [1, v1], [0, v1]);
      pushTri(bodyPos, bodyNor, bodyUv, gl0, gr0, gr1, [0, -1, 0], [0, v0], [1, v0], [1, v1]);

      // Continuous tapered concrete safety barriers along both sides (flush with ramp slope!)
      const rampFactor0 = Math.max(0.28, Math.min(1, (y0 - Math.min(rb.hStart, rb.hEnd)) / Math.max(0.5, rb.deckY - Math.min(rb.hStart, rb.hEnd))));
      const rampFactor1 = Math.max(0.28, Math.min(1, (y1 - Math.min(rb.hStart, rb.hEnd)) / Math.max(0.5, rb.deckY - Math.min(rb.hStart, rb.hEnd))));
      const rh0 = barrierH * rampFactor0;
      const rh1 = barrierH * rampFactor1;
      for (const side of [-1, 1]) {
        const ix = side * (hw - 0.05);
        const ox = side * (hw + barrierW);
        const bI0 = [ix, y0 - 0.08, s0], bI1 = [ix, y1 - 0.08, s1];
        const bO0 = [ox, y0 - 0.08, s0], bO1 = [ox, y1 - 0.08, s1];
        const tI0 = [ix, y0 + rh0, s0], tI1 = [ix, y1 + rh1, s1];
        const tO0 = [ox, y0 + rh0, s0], tO1 = [ox, y1 + rh1, s1];
        // Top cap
        pushTri(railPos, railNor, railUv, tI0, tI1, tO1, [0, 1, 0], [0, v0], [0, v1], [1, v1]);
        pushTri(railPos, railNor, railUv, tI0, tO1, tO0, [0, 1, 0], [0, v0], [1, v1], [1, v0]);
        // Outer wall
        const outNx = side;
        if (side > 0) {
          pushTri(railPos, railNor, railUv, tO0, tO1, bO1, [outNx, 0, 0], [0, v0], [0, v1], [1, v1]);
          pushTri(railPos, railNor, railUv, tO0, bO1, bO0, [outNx, 0, 0], [0, v0], [1, v1], [1, v0]);
          pushTri(railPos, railNor, railUv, tI0, bI1, tI1, [-outNx, 0, 0], [0, v0], [1, v1], [0, v1]);
          pushTri(railPos, railNor, railUv, tI0, bI0, bI1, [-outNx, 0, 0], [0, v0], [1, v0], [1, v1]);
        } else {
          pushTri(railPos, railNor, railUv, tO0, bO1, tO1, [outNx, 0, 0], [0, v0], [1, v1], [0, v1]);
          pushTri(railPos, railNor, railUv, tO0, bO0, bO1, [outNx, 0, 0], [0, v0], [1, v0], [1, v1]);
          pushTri(railPos, railNor, railUv, tI0, tI1, bI1, [-outNx, 0, 0], [0, v0], [0, v1], [1, v1]);
          pushTri(railPos, railNor, railUv, tI0, bI1, bI0, [-outNx, 0, 0], [0, v0], [1, v1], [1, v0]);
        }
      }
    }

    const mkMesh = (pArr, nArr, uArr, mat, recv = true) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pArr, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(nArr, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uArr, 2));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = recv;
      return mesh;
    };
    parent.add(mkMesh(deckPos, deckNor, deckUv, roadMat, true));
    parent.add(mkMesh(bodyPos, bodyNor, bodyUv, pierMat, true));
    parent.add(mkMesh(railPos, railNor, railUv, accentMat, true));

    // Grounded concrete wing-wall abutments anchored cleanly into both riverbanks (zero floating ends!)
    for (const sEndPt of [rb.rampStart + 3.0, rb.rampEnd - 3.0]) {
      const ey = evalY(sEndPt);
      const ab = new THREE.Mesh(new THREE.BoxGeometry(rb.width + 1.8, 3.4, 6.4), pierMat);
      ab.position.set(0, ey - 1.85, sEndPt);
      parent.add(ab);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.2, 8.2), pierMat);
        wing.position.set(side * (rb.width * 0.5 + 0.6), ey - 1.0, sEndPt);
        parent.add(wing);
      }
    }

    // Real Han River Flared Cutwater Piers (확대기초 푸팅 + 8각 유수분리형 이중 교각 + 해머헤드 코핑 캡!)
    const spanLen = Math.max(8, rb.deckEnd - rb.deckStart);
    const pierCount = rb.style === "saetgang_girder" ? 3 : Math.max(5, Math.min(9, Math.round(spanLen / 34)));
    const pierStep = spanLen / pierCount;
    const isWonhyo = rb.style === "wonhyo_cantilever";
    const pierPositionsS = [];
    // Uniform water-span piers (deckStart..deckEnd) + tall elevated approach viaduct piers (leaving bank roads open!)
    for (let i = 0; i <= pierCount; i++) {
      pierPositionsS.push(rb.deckStart + i * pierStep);
    }
    if (rb.rampLen >= 34) {
      pierPositionsS.push(rb.rampStart + rb.rampLen * 0.55, rb.rampEnd - rb.rampLen * 0.55);
    }

    const footingMat = pbrMat(0x7c8591, 0.88, 0.06);
    for (const s of pierPositionsS) {
      const wx = rb.x1 + rb.ux * s;
      const wz = rb.z1 + rb.uz * s;
      const gh = this.terrain ? this.terrain.getHeightAt(wx, wz) : 0;
      const ey = evalY(s);
      const clear = ey - deckThick - girderH - gh;
      if (s < rb.deckStart - 2 || s > rb.deckEnd + 2) {
        if (clear < 1.35) continue; // Keep bank expressways unobstructed under touchdown slopes
      }
      const inWater = gh < waterY + 0.35;
      const pierBot = Math.min(gh - 1.2, waterY - 5.2);
      const pierTop = ey - deckThick - girderH + 0.12;
      const pH = Math.max(2.0, pierTop - pierBot);

      // Chamfered Hammerhead Pier Coping Cap
      const capH = isWonhyo ? 1.45 : 0.95;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.96, capH, isWonhyo ? 3.2 : 2.35), pierMat);
      cap.position.set(0, pierTop - capH * 0.5, s);
      parent.add(cap);

      // Wonhyo-style haunched cantilever arch brackets flanking each pier cap
      if (isWonhyo && inWater) {
        const haunch = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.82, 1.35, 9.6), accentMat);
        haunch.position.set(0, pierTop - 0.55, s);
        parent.add(haunch);
      }

      // Twin tapered octagonal cutwater columns + wide submerged footing caisson
      const colSpan = rb.width * 0.30;
      for (const sx of [-colSpan, colSpan]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.22, pH, 8), pierMat);
        col.rotation.y = Math.PI * 0.125;
        col.position.set(sx, pierBot + pH * 0.5, s);
        parent.add(col);
        const cosY = Math.cos(rb.yaw);
        const sinY = Math.sin(rb.yaw);
        this._bridgePiers.push({
          x: rb.x1 + sx * cosY + s * sinY,
          z: rb.z1 - sx * sinY + s * cosY,
          r: 2.3,
        });
      }
      // Cross strut tie beam between twin columns (adds real civil-engineering silhouette above water!)
      if (pH > 4.2) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(colSpan * 2.0, 0.72, 1.35), pierMat);
        strut.position.set(0, waterY + 1.15, s);
        parent.add(strut);
      }
      if (inWater) {
        // Wide cutwater footing pedestal at waterline
        const footing = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.94, 2.4, 3.8), footingMat);
        footing.position.set(0, waterY - 0.45, s);
        parent.add(footing);
      }
    }

    // 17개 도로 교량의 반복 가로등 기둥/암/전구를 전역 GPU InstancedMesh 배치로 통합
    const lampStep = Math.max(28, spanLen / 7);
    const cosY = Math.cos(rb.yaw);
    const sinY = Math.sin(rb.yaw);
    for (let s = rb.deckStart + 12; s < rb.deckEnd - 10; s += lampStep) {
      const ly = evalY(s);
      for (const side of [-1, 1]) {
        const px = side * (hw + barrierW * 0.5);
        const wx = rb.x1 + px * cosY + s * sinY;
        const wz = rb.z1 - px * sinY + s * cosY;
        this._bridgeLampMats.push({ px: wx, py: ly, pz: wz, yaw: rb.yaw, side });
      }
    }
  }

  /** Helper: 월드 좌표 기준 3D 실린더 케이블 트랜스폼 수집 (전역 1-draw-call InstancedMesh 배치화!) */
  _addCylinderCable(_parent, pA, pB, radius, _mat, bridgeYaw = 0, ox = 0, oz = 0) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 0.1) return;
    const midLocal = pA.clone().addScaledVector(dir, 0.5);
    const cosY = Math.cos(bridgeYaw);
    const sinY = Math.sin(bridgeYaw);
    const wx = ox + midLocal.x * cosY + midLocal.z * sinY;
    const wz = oz - midLocal.x * sinY + midLocal.z * cosY;
    const worldDir = new THREE.Vector3(
      dir.x * cosY + dir.z * sinY,
      dir.y,
      -dir.x * sinY + dir.z * cosY
    ).normalize();
    this._bridgeCableMats.push({ x: wx, y: midLocal.y, z: wz, len, radius, dir: worldDir });
  }

  // =========================================================================
  // 8. 한강 교량 14개 (도로교) + 샛강 교량 3개 — 일체형 입체 상판 + GPU Instanced 가로등·케이블
  // =========================================================================
  _buildHanRiverBridges() {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const pierMat = getRealisticBridgeConcreteMat(0xc4ccd6, { repeatX: 3, repeatY: 2 });
    const bridgeTex = this._createBridgeDeckTexture();
    const bridgeArchEmit = createBridgeArchEmissiveMap();
    const roadMat = registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        ...(bridgeTex ? { map: bridgeTex } : {}),
        roughness: 0.80,
        metalness: 0.08,
      }),
      { dryRough: 0.80, wetRough: 0.16, dryEnv: 1.0, wetEnv: 2.35 }
    );
    const lampPoleMat = brushedMetalMat(0x475569);
    const lampGlowMat = pbrMat(0xfff4d6, 0.2, 0.1, { emissive: 0xffd27d, emissiveIntensity: 0.95 });
    const cableMat = brushedMetalMat(0xe2e8f0);
    this.nightGlowMats.push(lampGlowMat);
    this._bridgeLampMats = [];
    this._bridgeCableMats = [];

    const resolvedBridges = this.terrain?.getResolvedBridges?.()
      || resolveSeoulBridgeSpans((x, z) => (this.terrain ? this.terrain.getHeightAt(x, z) : 0), waterY);

    for (const rb of resolvedBridges) {
      const spanLen = Math.max(8, rb.deckEnd - rb.deckStart);
      const spanMid = (rb.deckStart + rb.deckEnd) * 0.5;
      const deckTopY = rb.deckY + 0.14;

      const g = new THREE.Group();
      g.position.set(rb.x1, 0, rb.z1);
      g.rotation.y = rb.yaw;

      const baseAccent = getRealisticSteelTrussMat(rb.color, { repeatX: 3, repeatY: 2 });
      const glowStyle = new Set([
        "yanghwa_twin_arch", "seogang_nielsen", "hangang_twin_arch", "dongjak_6arch", "olympic_4leg_cable", "seongsu_gerber",
      ]).has(rb.style);
      // Painted Seoul steel bridges (Seogang red, Seongsu mint, Olympic light-gray, Dongjak slate-blue):
      // keep normalMap/roughnessMap micro-detail without multiplying by dark-blue plate albedo so true bridge paint pops!
      const accent = glowStyle
        ? new THREE.MeshStandardMaterial({
            color: rb.color,
            normalMap: baseAccent.normalMap,
            roughnessMap: baseAccent.roughnessMap,
            roughness: 0.42,
            metalness: 0.36,
            emissive: 0xffe4a8,
            emissiveMap: bridgeArchEmit,
            emissiveIntensity: 0.48,
          })
        : baseAccent;
      if (accent !== baseAccent) this.nightGlowMats.push(accent);

      this._buildContinuousBridgeStructure(g, rb, roadMat, pierMat, accent, lampPoleMat, lampGlowMat, waterY);

      // Helper: single bowstring tied arch with hangers & overhead wind bracing
      const addTiedArch = (centerS, archR, nielsenX = false) => {
        for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.62, 12, 32, Math.PI), accent);
          arch.rotation.y = Math.PI * 0.5;
          arch.position.set(sx, deckTopY + 0.2, centerS);
          g.add(arch);
        }
        for (let k = -4; k <= 4; k++) {
          const theta = Math.PI * 0.5 + (k / 5) * (Math.PI * 0.42);
          const zOff = Math.cos(theta) * archR;
          const archY = Math.sin(theta) * archR;
          const zShift = nielsenX ? (k % 2 === 0 ? 2.4 : -2.4) : 0;
          for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
            this._addCylinderCable(
              g,
              new THREE.Vector3(sx, deckTopY + 0.45, centerS + zOff + zShift),
              new THREE.Vector3(sx, deckTopY + 0.2 + archY, centerS + zOff),
              0.12,
              cableMat,
              rb.yaw, rb.x1, rb.z1
            );
            if (nielsenX) {
              this._addCylinderCable(
                g,
                new THREE.Vector3(sx, deckTopY + 0.45, centerS + zOff - zShift),
                new THREE.Vector3(sx, deckTopY + 0.2 + archY, centerS + zOff),
                0.10,
                cableMat,
                rb.yaw, rb.x1, rb.z1
              );
            }
          }
          if (Math.abs(k) <= 2) {
            const brace = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.98, 0.40, 0.42), accent);
            brace.position.set(0, deckTopY + 0.2 + archY, centerS + zOff);
            g.add(brace);
          }
        }
      };

      if (rb.style === "yanghwa_twin_arch" || rb.style === "hangang_twin_arch") {
        // 양화대교(선유도 남북 2연 청록 아치) / 한강대교(노들섬 남북 2연 스틸 아치!)
        const archR = Math.min(26, spanLen * 0.16);
        const offset = Math.min(spanLen * 0.24, archR * 1.45);
        addTiedArch(spanMid - offset, archR, false);
        addTiedArch(spanMid + offset, archR, false);
      } else if (rb.style === "seogang_nielsen") {
        // 서강대교 시그니처 붉은색 닐슨 아치 (X-교차 케이블 행거!)
        const archR = Math.min(34, spanLen * 0.20);
        addTiedArch(spanMid, archR, true);
      } else if (rb.style === "dongjak_6arch") {
        // 동작대교 6연속 반원 스틸 아치 + 남단 구름/노을 전망카페 2동!
        const nArches = 6;
        const stepA = (spanLen * 0.88) / nArches;
        const archR = Math.min(14.5, stepA * 0.46);
        const zStart = spanMid - spanLen * 0.44 + stepA * 0.5;
        for (let ai = 0; ai < nArches; ai++) {
          addTiedArch(zStart + ai * stepA, archR, false);
        }
        // 남단 양측 구름·노을 전망카페 (둥근 유리 파빌리온 2동)
        const cafeGlass = pbrMat(0x7dd3fc, 0.14, 0.55, { emissive: 0xfde047, emissiveIntensity: 0.45 });
        this.nightGlowMats.push(cafeGlass);
        for (const sx of [-rb.width * 0.72, rb.width * 0.72]) {
          const cafe = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 4.2, 16), cafeGlass);
          cafe.position.set(sx, deckTopY + 1.8, rb.deckEnd - 8);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 16), pierMat);
          cap.position.set(sx, deckTopY + 4.1, rb.deckEnd - 8);
          g.add(cafe, cap);
        }
      } else if (rb.style === "olympic_4leg_cable") {
        // 올림픽대교 88m 4각 대각선 경사 성화 주탑 + 황금 성화 + 24가닥 방사형 사장교 케이블!
        const pylonH = 26.0;
        const baseSpread = rb.width * 0.46;
        const topSpread = 1.65;
        const pylonMat = brushedMetalMat(0xe5e7eb);
        for (const [bx, bz] of [[-baseSpread, -4.8], [baseSpread, -4.8], [-baseSpread, 4.8], [baseSpread, 4.8]]) {
          const p0 = new THREE.Vector3(bx, deckTopY - 1.2, spanMid + bz);
          const p1 = new THREE.Vector3(Math.sign(bx) * topSpread, deckTopY + pylonH, spanMid + Math.sign(bz) * 1.4);
          const d = new THREE.Vector3().subVectors(p1, p0);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.15, d.length(), 1.15), pylonMat);
          leg.position.copy(p0).addScaledVector(d, 0.5);
          leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
          g.add(leg);
        }
        const crownCollar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 3.8), pylonMat);
        crownCollar.position.set(0, deckTopY + pylonH, spanMid);
        const torch = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.2, 16), pbrMat(0xd97706, 0.28, 0.78, { emissive: 0xf59e0b, emissiveIntensity: 0.75 }));
        torch.position.set(0, deckTopY + pylonH + 3.2, spanMid);
        this.nightGlowMats.push(torch.material);
        g.add(crownCollar, torch);
        for (let k = 1; k <= 6; k++) {
          const cz = k * (spanLen * 0.072);
          for (const dir of [-1, 1]) {
            for (const sx of [-rb.width * 0.46, rb.width * 0.46]) {
              this._addCylinderCable(
                g,
                new THREE.Vector3(Math.sign(sx) * topSpread, deckTopY + pylonH - 2.0 - (k - 1) * 0.55, spanMid + dir * 1.1),
                new THREE.Vector3(sx, deckTopY + 0.85, spanMid + dir * cz),
                0.12,
                cableMat,
                rb.yaw, rb.x1, rb.z1
              );
            }
          }
        }
      } else if (rb.style === "seongsu_gerber") {
        // 성수대교 시그니처 민트틸 M자형 변단면 거버 캔틸레버 트러스!
        const trussLen = spanLen * 0.88;
        const bays = 16;
        const bayLen = trussLen / bays;
        const z0 = spanMid - trussLen * 0.5;
        const gerberH = (u) => {
          // 2 main tower peaks at u=0.28 and u=0.72 (authentic M-profile!)
          const p1 = Math.exp(-Math.pow((u - 0.28) / 0.14, 2));
          const p2 = Math.exp(-Math.pow((u - 0.72) / 0.14, 2));
          return 2.6 + 6.4 * Math.max(p1, p2);
        };
        for (let i = 0; i < bays; i++) {
          const u0 = i / bays;
          const u1 = (i + 1) / bays;
          const zb0 = z0 + i * bayLen;
          const zb1 = z0 + (i + 1) * bayLen;
          const h0 = gerberH(u0);
          const h1 = gerberH(u1);
          for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
            // Sloped upper chord segment + vertical post + diagonal Warren web
            this._addCylinderCable(g, new THREE.Vector3(sx, deckTopY + h0, zb0), new THREE.Vector3(sx, deckTopY + h1, zb1), 0.26, accent, rb.yaw, rb.x1, rb.z1);
            this._addCylinderCable(g, new THREE.Vector3(sx, deckTopY + 0.4, zb0), new THREE.Vector3(sx, deckTopY + h0, zb0), 0.20, accent, rb.yaw, rb.x1, rb.z1);
            this._addCylinderCable(
              g,
              new THREE.Vector3(sx, deckTopY + (i % 2 === 0 ? 0.4 : h0), zb0),
              new THREE.Vector3(sx, deckTopY + (i % 2 === 0 ? h1 : 0.4), zb1),
              0.16,
              accent,
              rb.yaw, rb.x1, rb.z1
            );
          }
          if (h0 > 5.0) {
            const xBeam = new THREE.Mesh(new THREE.BoxGeometry(rb.width, 0.38, 0.38), accent);
            xBeam.position.set(0, deckTopY + h0, zb0);
            g.add(xBeam);
          }
        }
      } else if (rb.style === "dongho_warren") {
        // 동호대교 오렌지/골드 워렌 트러스 (중앙 3호선 + 양측 도로!)
        const trussH = 5.8;
        const trussLen = spanLen * 0.86;
        const z0 = spanMid - trussLen * 0.5;
        for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.50, trussLen), accent);
          topBar.position.set(sx, deckTopY + trussH, spanMid);
          g.add(topBar);
        }
        const bays = Math.max(8, Math.floor(trussLen / 16));
        const bayLen = trussLen / bays;
        for (let i = 0; i <= bays; i++) {
          const z = z0 + i * bayLen;
          for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.38, trussH, 0.38), accent);
            post.position.set(sx, deckTopY + trussH * 0.5, z);
            g.add(post);
          }
          const xBeam = new THREE.Mesh(new THREE.BoxGeometry(rb.width, 0.38, 0.38), accent);
          xBeam.position.set(0, deckTopY + trussH, z);
          g.add(xBeam);
          if (i < bays) {
            const zNext = z + bayLen;
            for (const sx of [-rb.width * 0.49, rb.width * 0.49]) {
              const pLow = new THREE.Vector3(sx, deckTopY + 0.5, i % 2 === 0 ? z : zNext);
              const pHigh = new THREE.Vector3(sx, deckTopY + trussH, i % 2 === 0 ? zNext : z);
              this._addCylinderCable(g, pLow, pHigh, 0.17, accent, rb.yaw, rb.x1, rb.z1);
            }
          }
        }
      } else if (rb.style === "banpo_double_rainbow") {
        // 반포대교 상층(+4.6u) + 잠수교 하층(+1.55u) + 이중 포탈 기둥 + 7색 달빛무지개 LED 스트립!
        const jamsuY = waterY + 1.55;
        const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.92, 0.56, spanLen * 0.96), pierMat);
        lowerDeck.position.set(0, jamsuY, spanMid);
        g.add(lowerDeck);
        // Upper-to-lower portal tie columns
        const nCols = 8;
        const cStep = (spanLen * 0.88) / nCols;
        const cH = Math.max(1.2, deckTopY - 1.5 - jamsuY);
        for (let ci = 0; ci <= nCols; ci++) {
          const cz = spanMid - spanLen * 0.44 + ci * cStep;
          for (const sx of [-rb.width * 0.38, rb.width * 0.38]) {
            const col = new THREE.Mesh(new THREE.BoxGeometry(0.72, cH, 0.95), pierMat);
            col.position.set(sx, jamsuY + cH * 0.5, cz);
            g.add(col);
          }
        }
        const rainbowColors = [0x38bdf8, 0x818cf8, 0xa855f7, 0xf472b6, 0xfacc15, 0x34d399];
        for (const sx of [-rb.width * 0.55, rb.width * 0.55]) {
          for (let seg = 0; seg < rainbowColors.length; seg++) {
            const rMat = pbrMat(rainbowColors[seg], 0.2, 0.2, { emissive: rainbowColors[seg], emissiveIntensity: 1.15 });
            this.nightGlowMats.push(rMat);
            const stripLen = (spanLen * 0.88) / rainbowColors.length;
            const stripZ = spanMid - spanLen * 0.44 + (seg + 0.5) * stripLen;
            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, stripLen), rMat);
            strip.position.set(sx, deckTopY - 0.52, stripZ);
            g.add(strip);
          }
        }
      } else if (rb.style === "cheongdam_double_rail") {
        // 청담대교: 상층 6차선 도로 + 하층 7호선 복선 철도 트러스 (잘못된 무지개 LED 제거!)
        const railDeckY = deckTopY - 2.35;
        const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.72, 0.65, spanLen * 0.94), accent);
        lowerRail.position.set(0, railDeckY, spanMid);
        const line7Mat = pbrMat(0x747f00, 0.32, 0.35, { emissive: 0x84cc16, emissiveIntensity: 0.55 });
        this.nightGlowMats.push(line7Mat);
        for (const sx of [-rb.width * 0.37, rb.width * 0.37]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, spanLen * 0.90), line7Mat);
          strip.position.set(sx, railDeckY + 0.25, spanMid);
          g.add(strip);
        }
        const bays = 12;
        const bStep = (spanLen * 0.90) / bays;
        for (let i = 0; i < bays; i++) {
          const z0 = spanMid - spanLen * 0.45 + i * bStep;
          const z1 = z0 + bStep;
          for (const sx of [-rb.width * 0.36, rb.width * 0.36]) {
            this._addCylinderCable(g, new THREE.Vector3(sx, railDeckY + 0.3, z0), new THREE.Vector3(sx, deckTopY - 1.1, z1), 0.16, accent, rb.yaw, rb.x1, rb.z1);
          }
        }
        g.add(lowerRail);
      } else if (rb.style === "jamsil_weir") {
        // 잠실대교 + 바로 옆 잠실수중보(물보라 석축 라인)
        const weir = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, spanLen * 0.92), pbrMat(0xcbd5e1, 0.5, 0.1));
        weir.position.set(rb.width * 0.95, waterY + 0.12, spanMid);
        g.add(weir);
      }

      this.group.add(g);
      this.landmarkCount++;
    }

    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    if (this._bridgeLampMats.length) {
      const n = this._bridgeLampMats.length;
      const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 10), lampPoleMat, n);
      const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), lampPoleMat, n);
      const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.12, 0.22), lampGlowMat, n);
      poleInst.name = "BridgeLampPolesInstanced";
      armInst.name = "BridgeLampArmsInstanced";
      bulbInst.name = "BridgeLampBulbsInstanced";
      for (let i = 0; i < n; i++) {
        const l = this._bridgeLampMats[i];
        const cosY = Math.cos(l.yaw);
        const sinY = Math.sin(l.yaw);
        dummy.position.set(l.px, l.py + 2.2, l.pz);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);

        const armOx = -l.side * 0.5;
        dummy.position.set(l.px + armOx * cosY, l.py + 4.35, l.pz - armOx * sinY);
        dummy.updateMatrix();
        armInst.setMatrixAt(i, dummy.matrix);

        const bulbOx = -l.side * 0.95;
        dummy.position.set(l.px + bulbOx * cosY, l.py + 4.25, l.pz - bulbOx * sinY);
        dummy.updateMatrix();
        bulbInst.setMatrixAt(i, dummy.matrix);
      }
      [poleInst, armInst, bulbInst].forEach((im) => {
        im.instanceMatrix.needsUpdate = true;
        this.group.add(im);
        this._bridgeInstancedBatches.push(im);
      });
    }
    if (this._bridgeCableMats.length) {
      const nc = this._bridgeCableMats.length;
      const cableInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8), cableMat, nc);
      cableInst.name = "BridgeCablesInstanced";
      for (let i = 0; i < nc; i++) {
        const c = this._bridgeCableMats[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.quaternion.setFromUnitVectors(up, c.dir);
        dummy.scale.set(c.radius, c.len, c.radius);
        dummy.updateMatrix();
        cableInst.setMatrixAt(i, dummy.matrix);
      }
      cableInst.instanceMatrix.needsUpdate = true;
      this.group.add(cableInst);
      this._bridgeInstancedBatches.push(cableInst);
    }
  }

  _getHanRiverWakeTexture() {
    if (this._wakeTex) return this._wakeTex;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 128, 256);
    // V-shaped foam arms spreading aft (+Z is bow, so texture bottom fades behind stern)
    for (const side of [-1, 1]) {
      const grad = ctx.createLinearGradient(64, 10, 64 + side * 52, 240);
      grad.addColorStop(0.0, "rgba(240, 249, 255, 0.82)");
      grad.addColorStop(0.45, "rgba(224, 242, 254, 0.44)");
      grad.addColorStop(1.0, "rgba(224, 242, 254, 0.0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(64 + side * 8, 10);
      ctx.quadraticCurveTo(64 + side * 28, 120, 64 + side * 56, 246);
      ctx.stroke();
    }
    // Center prop wash
    const wash = ctx.createLinearGradient(64, 16, 64, 236);
    wash.addColorStop(0.0, "rgba(255, 255, 255, 0.55)");
    wash.addColorStop(0.5, "rgba(224, 242, 254, 0.20)");
    wash.addColorStop(1.0, "rgba(224, 242, 254, 0.0)");
    ctx.fillStyle = wash;
    ctx.fillRect(54, 16, 20, 220);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._wakeTex = tex;
    return tex;
  }

  _buildHanRiverChannelPoints() {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const isDeep = (x, z) => {
      const h = this.terrain ? this.terrain.getHeightAt(x, z) : sampleSeoulRiverCarve(x, z);
      return h < waterY - 0.85;
    };
    const isPierClear = (x, z, pad = 6.2) => {
      for (let i = 0; i < this._bridgePiers.length; i++) {
        const p = this._bridgePiers[i];
        if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return false;
      }
      return true;
    };

    const samples = [];
    for (let x = -1880; x <= 1880; x += 80) {
      const approxZ = getHanRiverCenterZ(x);
      let bestStart = null;
      let bestLen = 0;
      let curStart = null;
      for (let z = approxZ - 260; z <= approxZ + 260; z += 4) {
        if (isDeep(x, z)) {
          if (curStart === null) curStart = z;
        } else if (curStart !== null) {
          const len = z - curStart;
          if (len > bestLen) { bestLen = len; bestStart = curStart; }
          curStart = null;
        }
      }
      if (curStart !== null) {
        const len = approxZ + 260 - curStart;
        if (len > bestLen) { bestLen = len; bestStart = curStart; }
      }
      if (bestStart !== null && bestLen >= 40) {
        const midZ = bestStart + bestLen * 0.5;
        const safeHalfW = Math.max(10, bestLen * 0.5 - 24);
        samples.push({ x, midZ, safeHalfW });
      }
    }

    if (samples.length < 4) {
      for (let x = -1800; x <= 1800; x += 200) {
        samples.push({ x, midZ: getHanRiverCenterZ(x), safeHalfW: 24 });
      }
    }

    const resolveLanePoint = (s, desiredOffset) => {
      const clampedOff = Math.max(-s.safeHalfW, Math.min(s.safeHalfW, desiredOffset));
      let pz = s.midZ + clampedOff;
      if (isDeep(s.x, pz) && isPierClear(s.x, pz, 8.0)) return new THREE.Vector3(s.x, waterY + 0.14, pz);
      for (const delta of [0, 8, -8, 16, -16, 24, -24, 32, -32, 40, -40]) {
        const candZ = s.midZ + Math.max(-s.safeHalfW, Math.min(s.safeHalfW, clampedOff + delta));
        if (isDeep(s.x, candZ) && isPierClear(s.x, candZ, 8.0)) {
          return new THREE.Vector3(s.x, waterY + 0.14, candZ);
        }
      }
      return new THREE.Vector3(s.x, waterY + 0.14, s.midZ);
    };

    const buildPierSafeCurve = (rawPts, preferSign = 1) => {
      const base = new THREE.CatmullRomCurve3(rawPts, false, "centripetal", 0.4);
      const dense = [];
      const steps = 480;
      const offs = preferSign >= 0
        ? [4, 8, 12, 16, 20, 26, 32, -4, -8, -12, -16, -20, -26, -32]
        : [-4, -8, -12, -16, -20, -26, -32, 4, 8, 12, 16, 20, 26, 32];
      const pushOut = (px, pz) => {
        if (isPierClear(px, pz, 7.5)) return pz;
        for (const off of offs) {
          const cz = pz + off;
          if (isDeep(px, cz) && isPierClear(px, cz, 7.5)) return cz;
        }
        return pz;
      };
      for (let i = 0; i <= steps; i++) {
        const p = base.getPointAt(i / steps);
        dense.push(new THREE.Vector3(p.x, waterY + 0.14, pushOut(p.x, p.z)));
      }
      // Gentle smoothing that only accepts moves strictly clear of piers AND their segment midpoint
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < dense.length - 1; i++) {
          const avgZ = (dense[i - 1].z + dense[i].z * 2 + dense[i + 1].z) * 0.25;
          const midPrevOk = isPierClear((dense[i - 1].x + dense[i].x) * 0.5, (dense[i - 1].z + avgZ) * 0.5, 6.2);
          const midNextOk = isPierClear((dense[i + 1].x + dense[i].x) * 0.5, (dense[i + 1].z + avgZ) * 0.5, 6.2);
          if (isDeep(dense[i].x, avgZ) && isPierClear(dense[i].x, avgZ, 6.5) && midPrevOk && midNextOk) {
            dense[i].z = avgZ;
          }
        }
      }
      return new THREE.CatmullRomCurve3(dense, false, "centripetal", 0.2);
    };

    return { samples, resolveLanePoint, buildPierSafeCurve };
  }

  _buildHanRiverCruises() {
    const { samples, resolveLanePoint, buildPierSafeCurve } = this._buildHanRiverChannelPoints();
    const eastPts = samples.map((s) => resolveLanePoint(s, -15));
    const westPts = samples.map((s) => resolveLanePoint(s, 15));
    const speedEastPts = samples.map((s, i) => resolveLanePoint(s, -26 + Math.sin(i * 0.55) * 10));
    const speedWestPts = samples.map((s, i) => resolveLanePoint(s, 26 + Math.cos(i * 0.55) * 10));

    this._riverCurves = {
      cruiseEast: buildPierSafeCurve(eastPts, -1),
      cruiseWest: buildPierSafeCurve(westPts, 1),
      speedEast: buildPierSafeCurve(speedEastPts, -1),
      speedWest: buildPierSafeCurve(speedWestPts, 1),
    };

    // Keep exactly 5 vessels: 3 large Hangang cruise ships + 2 nimble speedboats
    const specs = [
      { kind: "cruise", curve: this._riverCurves.cruiseEast, t0: 0.14, dir: 1, speed: 10.5, dockTs: [0.22, 0.52, 0.80] },
      { kind: "cruise", curve: this._riverCurves.cruiseWest, t0: 0.54, dir: -1, speed: 10.0, dockTs: [0.80, 0.52, 0.22] },
      { kind: "cruise", curve: this._riverCurves.cruiseEast, t0: 0.78, dir: 1, speed: 11.0, dockTs: [0.22, 0.52, 0.80] },
      { kind: "speedboat", curve: this._riverCurves.speedWest, t0: 0.30, dir: -1, speed: 20.5, dockTs: [] },
      { kind: "speedboat", curve: this._riverCurves.speedEast, t0: 0.66, dir: 1, speed: 22.0, dockTs: [] },
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const vObj = sp.kind === "cruise" ? this._createHangangCruiseShip() : this._createHanRiverSpeedboat();
      this.group.add(vObj.root);
      const pos = sp.curve.getPointAt(sp.t0);
      vObj.root.position.copy(pos);
      this.boats.push({
        mesh: vObj.root,
        nearGroup: vObj.nearGroup,
        farGroup: vObj.farGroup,
        wakeMesh: vObj.wakeMesh,
        wakeMat: vObj.wakeMat,
        kind: sp.kind,
        curve: sp.curve,
        curveLen: Math.max(100, sp.curve.getLength()),
        t: sp.t0,
        dir: sp.dir,
        speed: sp.speed,
        currentSpeed: sp.speed,
        dockTs: sp.dockTs,
        dockState: "cruising",
        dockTimer: 0,
        lastDockIdx: -1,
        bobPhase: i * 1.37,
        prevHeading: 0,
        lodTier: "near",
        x: pos.x,
        z: pos.z,
        minX: -1900,
        maxX: 1900,
      });
    }
  }

  /**
   * Places Poly Haven CC0 marine channel buoys along the Han River navigation lane
   * and OpenGame MIT/CC0 highway overhead traffic gantries spanning Seoul's main boulevards!
   */
  _buildSeoulRoadGantriesAndBuoys() {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const buoyPlacements = [];
    for (let x = -1700; x <= 1700; x += 220) {
      const rz = getHanRiverCenterZ(x);
      for (const side of [-26, 26]) {
        const bz = rz + side;
        if (sampleSeoulRiverCarve(x, bz) < -0.25) {
          buoyPlacements.push({
            x,
            y: waterY - 0.35,
            z: bz,
            ry: ((x + side) * 0.03) % 6.28,
            scale: 1.05,
          });
        }
      }
    }
    if (buoyPlacements.length) {
      instanceGLBProp(this.group, "models/props/ocean_buoy.glb", buoyPlacements, {
        castShadow: false,
        receiveShadow: true,
        category: "prop",
      });
    }

    // Poly Haven CC0 Marine Channel Lateral Markers near Han River bridge approaches
    const markerPlacements = [];
    for (let x = -1550; x <= 1650; x += 320) {
      const rz = getHanRiverCenterZ(x);
      for (const side of [-42, 42]) {
        const mz = rz + side;
        if (sampleSeoulRiverCarve(x, mz) < -0.25) {
          markerPlacements.push({
            x,
            y: waterY - 0.15,
            z: mz,
            ry: side > 0 ? 0 : Math.PI,
            scale: 1.0,
          });
        }
      }
    }
    if (markerPlacements.length) {
      instanceGLBProp(this.group, "models/props/river_marker.glb", markerPlacements, {
        castShadow: false,
        receiveShadow: true,
        category: "prop",
      });
    }

    // Overhead Seoul boulevard traffic sign gantries + Raycity Korean Highway Blue/Green Direction Boards!
    const gantrySpecs = [
      // 테헤란로 (강남 -> 역삼 -> 삼성 COEX)
      { x: 560, z: 595, ry: Math.atan2(165, -64), title: "테헤란로 · 역삼역", sub: "↑ 삼성 COEX · 잠실  |  ← 강남대로", bg: "#0c4a6e" },
      { x: 965, z: 438, ry: Math.atan2(233, -91), title: "삼성역 · COEX", sub: "↑ 잠실 롯데타워  |  → 영동대로", bg: "#065f46" },
      // 올림픽로 (종합운동장 -> 잠실 롯데타워)
      { x: 1615, z: 305, ry: Math.atan2(253, -29), title: "잠실 · 롯데월드타워", sub: "↑ 올림픽공원  |  ← 잠실대교", bg: "#065f46" },
      // 강남대로
      { x: 465, z: 552, ry: Math.atan2(44, 146), title: "강남역 사거리", sub: "↑ 한남대교 · 남산  |  → 테헤란로", bg: "#0c4a6e" },
      // 광화문 세종대로
      { x: -408, z: -965, ry: 0, title: "광화문 · 경복궁", sub: "↑ 세종대로  |  → 종로 · DDP", bg: "#0c4a6e" },
      // 여의대로
      { x: -1337, z: 145, ry: 0.12, title: "여의도 · 한강공원", sub: "↑ 마포대교  |  → 63스퀘어 · 노량진", bg: "#065f46" },
    ];
    const gantryPlacements = gantrySpecs
      .filter((g) => sampleSeoulRiverCarve(g.x, g.z) >= -0.1)
      .map((g) => ({
        x: g.x,
        y: this._groundY(g.x, g.z),
        z: g.z,
        ry: g.ry,
        sx: 3.15,
        sy: 2.35,
        sz: 1.85,
      }));
    if (gantryPlacements.length) {
      instanceGLBProp(this.group, "models/opengame/checkpoint_gantry.glb", gantryPlacements, {
        castShadow: false,
        receiveShadow: true,
        category: "opengame",
        materialTweak: (m) => {
          const n = (m.name || "").toLowerCase();
          if (n.includes("emissive")) {
            m.color.setHex(0x38bdf8);
            m.emissive.setHex(0x0ea5e9);
            m.emissiveIntensity = 1.1;
            this.nightGlowMats.push(m);
          } else if (n.includes("accent")) {
            m.color.setHex(0x0f5132);
            m.roughness = 0.42;
            m.metalness = 0.25;
          } else {
            m.color.setHex(0x475569);
            m.roughness = 0.45;
            m.metalness = 0.72;
          }
        },
      });
    }

    // Crisp HD Smooth Korean Highway Direction Sign Panels mounted right on each gantry!
    for (const gs of gantrySpecs) {
      if (sampleSeoulRiverCarve(gs.x, gs.z) < -0.1) continue;
      const gy = this._groundY(gs.x, gs.z);
      const signG = new THREE.Group();
      signG.position.set(gs.x, gy + 5.95, gs.z);
      signG.rotation.y = gs.ry;
      this._addSmoothSign(signG, gs.title, gs.sub, 0, 0, 0.36, 9.4, 2.2, 0, {
        bg: gs.bg,
        border: "#f1f5f9",
        fg: "#ffffff",
        accent: "#bae6fd",
        badge: "2",
      });
      this._addSmoothSign(signG, gs.title, gs.sub, 0, 0, -0.36, 9.4, 2.2, Math.PI, {
        bg: gs.bg,
        border: "#f1f5f9",
        fg: "#ffffff",
        accent: "#bae6fd",
        badge: "2",
      });
      this.group.add(signG);
    }

    // 1F Arrival Canopies & Civic Wayfinding Totems at COEX/Teheran-ro, Jamsil, and Yeouido Hangang Park
    // (collide:false / zero footprint or physics collider mutation)
    const hubCanopies = [
      {
        x: 1054, z: 368, ry: -0.32, w: 12.0, d: 3.4, h: 3.6,
        frameHex: 0x1e293b, glassHex: 0x67b8e8, title: "테헤란로 · COEX", sub: "TEHERAN-RO · STARFIELD COEX", bg: "#0c4a6e",
      },
      {
        x: 1796, z: 312, ry: -0.18, w: 12.8, d: 3.6, h: 3.8,
        frameHex: 0x3b2f24, glassHex: 0xd9c2a3, title: "잠실 · 롯데월드타워", sub: "JAMSIL · LOTTE WORLD 555M", bg: "#451a03",
      },
      {
        x: -1188, z: -12, ry: 0.45, w: 11.4, d: 4.2, h: 3.3,
        frameHex: 0x2c4238, glassHex: 0x99d5c9, title: "여의도 한강공원", sub: "YEOUIDO HANGANG PARK · WATERFRONT", bg: "#064e3b",
      },
    ];
    const canopyStripMat = pbrMat(0xfff3d1, 0.2, 0.1, { emissive: 0xffd27d, emissiveIntensity: 0.92 });
    this.nightGlowMats.push(canopyStripMat);
    for (const hc of hubCanopies) {
      if (sampleSeoulRiverCarve(hc.x, hc.z) < -0.12) continue;
      const gy = this._groundY(hc.x, hc.z);
      const cg = new THREE.Group();
      cg.name = `SeoulHubCanopy_${hc.title}`;
      cg.position.set(hc.x, gy, hc.z);
      cg.rotation.y = hc.ry;

      const fMat = pbrMat(hc.frameHex, 0.34, 0.72, { envMapIntensity: 1.25 });
      const gMat = new THREE.MeshPhysicalMaterial({
        color: hc.glassHex, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.42, envMapIntensity: 1.6,
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(hc.w, 0.22, hc.d), fMat);
      deck.position.y = hc.h;
      const roofGlass = new THREE.Mesh(new THREE.BoxGeometry(hc.w - 0.8, 0.08, hc.d - 0.6), gMat);
      roofGlass.position.y = hc.h + 0.14;
      const glowBar = new THREE.Mesh(new THREE.BoxGeometry(hc.w - 1.2, 0.08, 0.18), canopyStripMat);
      glowBar.position.set(0, hc.h - 0.14, hc.d * 0.42);
      cg.add(deck, roofGlass, glowBar);
      for (const sx of [-hc.w * 0.42, hc.w * 0.42]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, hc.h, 8), fMat);
        col.position.set(sx, hc.h * 0.5, -hc.d * 0.28);
        cg.add(col);
      }
      this._addSmoothSign(cg, hc.title, hc.sub, 0, hc.h + 0.68, hc.d * 0.48, 6.2, 1.15, 0, {
        bg: hc.bg, border: "#e2e8f0", fg: "#f8fafc", accent: "#fde68a",
      });
      this.group.add(cg);
    }

    // Raycity Signature Sage-Emerald Steel Korean Pedestrian Overpasses (보행육교 — clean vertical piers & parallel sidewalk stairs!)
    const overpassSpecs = [
      { x: 432, z: 644, ry: Math.atan2(165, -64), spanW: 17.6, banner: "강남 · 테헤란로 보행육교", sub: "SEOUL NIGHT FREE-RUN · 서초 · 역삼 방면", bg: "#14532d" },
      { x: 752, z: 520, ry: Math.atan2(165, -64), spanW: 17.6, banner: "선릉 · 삼성 COEX 테크밸리", sub: "테헤란로 · 2호선 순환선", bg: "#0c4a6e" },
      { x: -408, z: -898, ry: 0, spanW: 19.0, banner: "광화문 · 세종대로 보행육교", sub: "서울 도심 역사지구 · 경복궁 방면", bg: "#14532d" },
      { x: 1475, z: 320, ry: Math.atan2(253, -29), spanW: 17.6, banner: "잠실 종합운동장 · 석촌호수", sub: "올림픽로 · 롯데월드타워 방면", bg: "#0c4a6e" },
    ];
    const overpassSteel = new THREE.MeshStandardMaterial({
      color: 0x3b8c68,
      emissive: 0x0c2419,
      emissiveIntensity: 0.45,
      roughness: 0.48,
      metalness: 0.28,
    });
    const overpassTrim = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.35,
      metalness: 0.65,
    });
    const overpassPierMat = getRealisticBridgeConcreteMat(0xc4ccd6, { repeatX: 2, repeatY: 3 });
    const overpassUnderLed = pbrMat(0xfff6dd, 0.2, 0.1, { emissive: 0xffd78c, emissiveIntensity: 0.85 });
    this.nightGlowMats.push(overpassUnderLed);

    const opSteelGeos = [];
    const opTrimGeos = [];
    const opPierGeos = [];
    const opLedGeos = [];
    const opMat4 = new THREE.Matrix4();
    const pushOpPart = (arr, geo, ox, oy, oz, opX, opY, opZ, opRy) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      opMat4.makeRotationY(opRy);
      opMat4.setPosition(opX, opY, opZ);
      g.translate(ox, oy, oz);
      g.applyMatrix4(opMat4);
      arr.push(g);
    };

    for (const op of overpassSpecs) {
      if (sampleSeoulRiverCarve(op.x, op.z) < -0.1) continue;
      const gy = this._groundY(op.x, op.z);
      const hw = op.spanW * 0.5;
      const deckH = 5.6;

      // Batch all structural steel/trim/pier/LED parts across all 4 overpasses (172 -> 4 draw calls!)
      pushOpPart(opSteelGeos, new THREE.BoxGeometry(op.spanW + 2.4, 0.85, 2.8), 0, deckH, 0, op.x, gy, op.z, op.ry);
      pushOpPart(opPierGeos, new THREE.BoxGeometry(op.spanW + 2.2, 0.18, 2.6), 0, deckH + 0.50, 0, op.x, gy, op.z, op.ry);
      pushOpPart(opLedGeos, new THREE.BoxGeometry(op.spanW * 0.78, 0.08, 0.42), 0, deckH - 0.46, 0, op.x, gy, op.z, op.ry);

      for (const sz of [-1.26, 1.26]) {
        pushOpPart(opTrimGeos, new THREE.BoxGeometry(op.spanW + 2.2, 0.10, 0.10), 0, deckH + 1.52, sz, op.x, gy, op.z, op.ry);
        pushOpPart(opTrimGeos, new THREE.BoxGeometry(op.spanW + 2.2, 0.07, 0.08), 0, deckH + 1.05, sz, op.x, gy, op.z, op.ry);
        const postCount = 12;
        for (let k = 0; k <= postCount; k++) {
          const px = -hw - 1.0 + (k / postCount) * (op.spanW + 2.0);
          pushOpPart(opTrimGeos, new THREE.BoxGeometry(0.08, 1.02, 0.08), px, deckH + 1.02, sz, op.x, gy, op.z, op.ry);
        }
      }

      for (const sx of [-hw - 0.85, hw + 0.85]) {
        pushOpPart(opPierGeos, new THREE.BoxGeometry(0.95, deckH + 0.5, 2.2), sx, (deckH + 0.5) * 0.5, 0, op.x, gy, op.z, op.ry);
        pushOpPart(opSteelGeos, new THREE.BoxGeometry(1.15, 0.65, 2.45), sx, deckH - 0.1, 0, op.x, gy, op.z, op.ry);
        pushOpPart(opSteelGeos, new THREE.BoxGeometry(1.4, 0.55, 4.2), sx + Math.sign(sx) * 0.9, deckH, 1.4, op.x, gy, op.z, op.ry);
        pushOpPart(opPierGeos, new THREE.BoxGeometry(0.55, deckH * 0.55, 0.55), sx + Math.sign(sx) * 0.9, deckH * 0.28, 3.6, op.x, gy, op.z, op.ry);
      }

      // Crisp HD smooth backlit civic Hangul banners (2 meshes per overpass)
      const og = new THREE.Group();
      og.name = "SeoulOverpassBanners";
      og.position.set(op.x, gy, op.z);
      og.rotation.y = op.ry;
      this._addSmoothSign(og, op.banner, op.sub, 0, deckH + 0.22, 1.46, op.spanW * 0.72, 1.32, 0, {
        bg: op.bg,
        border: "#e2e8f0",
        fg: "#ffffff",
        accent: "#fde68a",
      });
      this._addSmoothSign(og, op.banner, op.sub, 0, deckH + 0.22, -1.46, op.spanW * 0.72, 1.32, Math.PI, {
        bg: op.bg,
        border: "#e2e8f0",
        fg: "#ffffff",
        accent: "#fde68a",
      });
      this.group.add(og);
    }

    const addMergedOp = (geos, mat, name) => {
      if (!geos.length) return;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) return;
      const m = new THREE.Mesh(merged, mat);
      m.name = name;
      m.receiveShadow = true;
      this.group.add(m);
    };
    addMergedOp(opSteelGeos, overpassSteel, "SeoulOverpasses_Steel");
    addMergedOp(opTrimGeos, overpassTrim, "SeoulOverpasses_Trim");
    addMergedOp(opPierGeos, overpassPierMat, "SeoulOverpasses_Piers");
    addMergedOp(opLedGeos, overpassUnderLed, "SeoulOverpasses_LED");
  }

  _createSkyscraper(w, h, d, variant) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 2, d + 2, 0x475569);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), archMat(variant));
    body.position.y = h * 0.5; body.castShadow = true; body.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, 1.8, d * 0.68), pbrMat(0x28323e, 0.72, 0.25));
    roof.position.y = h + 0.9;
    g.add(body, roof);
    return g;
  }

  _createBeveledTower(w, h, d, variant) {
    const g = this._createSkyscraper(w, h, d, variant);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 3.6, d * 0.86), pbrMat(0x7ca9cc, 0.14, 0.72));
    crown.position.y = h + 1.8; crown.rotation.z = 0.12;
    g.add(crown);
    return g;
  }

  _createParc1Tower(w, h, d) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x475569);
    const redSteel = pbrMat(0x991b22, 0.34, 0.74, { envMapIntensity: 1.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), archMat("glass_silver_gold"));
    body.position.y = h * 0.5; body.castShadow = true;
    g.add(body);
    for (const sx of [-w * 0.52, w * 0.52]) {
      for (const sz of [-d * 0.52, d * 0.52]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, h + 2.2, 0.95), redSteel);
        col.position.set(sx, (h + 2.2) * 0.5, sz);
        g.add(col);
      }
    }
    for (let y = 10; y <= h; y += 10) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.65, d + 1.2), redSteel);
      collar.position.y = y;
      g.add(collar);
    }
    return g;
  }

  _createClassicHall(w, h, d) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 2, d + 2, 0x8a8f96);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), archMat("granite_stone"));
    body.position.y = h * 0.5; body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 1.2, d + 1.2), pbrMat(0x475569, 0.72, 0.2));
    roof.position.y = h + 0.6;
    g.add(body, roof);
    return g;
  }

  _createTraditionalGate(width, withOngseong = false) {
    const g = new THREE.Group();
    const granite = pbrMat(0xb0a89d, 0.86, 0.05);
    const roof = giwaRoofMat();
    const dan = archMat("hanok_palace");
    this._addFoundation(g, width + 3, 7, 0x78716c);
    for (const sx of [-width * 0.34, width * 0.34]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(width * 0.28, 3.8, 4.4), granite); p.position.set(sx, 1.9, 0);
      g.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 1.3, 4.6), granite); lintel.position.y = 4.3;
    const body = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 2.2, 3.4), dan); body.position.y = 6.0;
    const rf = new THREE.Mesh(new THREE.BoxGeometry(width * 1.1, 1.3, 5.2), roof); rf.position.y = 7.7;
    g.add(lintel, body, rf);
    if (withOngseong) {
      const ong = new THREE.Mesh(
        new THREE.CylinderGeometry(width * 0.6, width * 0.62, 2.8, 16, 1, true, -Math.PI * 0.4, Math.PI * 0.8),
        pbrMat(0xd6d3d1, 0.85, 0.05, { side: THREE.DoubleSide })
      );
      ong.position.set(width * 0.3, 1.4, 0);
      g.add(ong);
    }
    return g;
  }

  _createHanokPavilion(w, d, withBell = false) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 1.5, d + 1.5, 0x78716c);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), pbrMat(0xd0cbc2, 0.82, 0.05)); deck.position.y = 0.45;
    g.add(deck);
    for (const px of [-w * 0.38, 0, w * 0.38]) {
      for (const pz of [-d * 0.36, d * 0.36]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.2, 8), pbrMat(0x881b20, 0.55, 0.1));
        col.position.set(px, 2.5, pz);
        g.add(col);
      }
    }
    if (withBell) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.9, 12), pbrMat(0x9a641c, 0.35, 0.72));
      bell.position.y = 2.6;
      g.add(bell);
    }
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.6, d + 1.0), archMat("hanok_palace")); r1.position.y = 4.3;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w + 1.8, 1.0, d + 1.6), giwaRoofMat()); r2.position.y = 5.1;
    const r3 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.9, d * 0.7), giwaRoofMat()); r3.position.y = 6.0;
    g.add(r1, r2, r3);
    return g;
  }

  _createHanok(w, d) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 1.2, d + 1.2, 0x94a3b8);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 2.6, d), archMat("hanok_palace")); body.position.y = 1.3; body.castShadow = true;
    const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.6, d + 1.4), giwaRoofMat()); eave.position.y = 2.9;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.7, d * 0.8), giwaRoofMat()); top.position.y = 3.55;
    g.add(body, eave, top);
    return g;
  }

  _registerNavMaterialByName(mat, targetMap, label = "") {
    if (!mat) return;
    const n = `${mat.name || ""} ${label}`.toLowerCase();
    if (n.includes("port") || (n.includes("red") && !n.includes("beacon"))) {
      targetMap.red.push(mat);
    } else if (n.includes("starboard") || n.includes("green")) {
      targetMap.green.push(mat);
    } else if (n.includes("beacon") && targetMap.beacon) {
      targetMap.beacon.push(mat);
    } else if (n.includes("strobe") && targetMap.strobe) {
      targetMap.strobe.push(mat);
    } else if (n.includes("windowglow") || n.includes("cabinwindow")) {
      targetMap.cabin.push(mat);
    } else if (n.includes("mast") || n.includes("stern")) {
      if (targetMap.white) targetMap.white.push(mat);
    }
  }

  _createWakeMesh(width, length, zOffset) {
    const tex = this._getHanRiverWakeTexture();
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI * 0.5);
    // Align wake behind stern (bow is +Z, so wake trails along -Z)
    geo.translate(0, 0.08, zOffset);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      ...(tex ? { map: tex } : {}),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    return { mesh, mat };
  }

  _createVesselFallbackSilhouette(isCruise) {
    const g = new THREE.Group();
    if (isCruise) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.35, 13.6), pbrMat(0xf1f5f9, 0.25, 0.16));
      hull.position.y = 0.6;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.45, 12.6), pbrMat(0x0b2a56, 0.3, 0.24));
      stripe.position.y = 0.15;
      const cabin1 = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.15, 8.2), pbrMat(0xf8fafc, 0.24, 0.18));
      cabin1.position.set(0, 1.75, -0.6);
      const cabin2 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.95, 5.2), pbrMat(0x0284c7, 0.28, 0.35));
      cabin2.position.set(0, 2.75, -1.2);
      g.add(hull, stripe, cabin1, cabin2);
    } else {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 7.6), pbrMat(0xf8fafc, 0.2, 0.22));
      hull.position.y = 0.42;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 3.8), pbrMat(0x0284c7, 0.26, 0.45));
      deck.position.set(0, 1.05, -0.4);
      g.add(hull, deck);
    }

    // Separated navigation lights (port = +X red, starboard = -X green, mast = white)
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff2a22, emissive: 0xff1e1e, emissiveIntensity: 1.4, roughness: 0.2 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x16e65c, emissiveIntensity: 1.4, roughness: 0.2 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.2 });
    this._vesselNavMats.red.push(redMat);
    this._vesselNavMats.green.push(greenMat);
    this._vesselNavMats.white.push(whiteMat);

    const lx = isCruise ? 1.85 : 1.15;
    const ly = isCruise ? 3.1 : 1.3;
    const lz = isCruise ? 1.9 : 0.6;
    const rDot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), redMat);
    rDot.position.set(lx, ly, lz);
    const gDot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), greenMat);
    gDot.position.set(-lx, ly, lz);
    const wDot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), whiteMat);
    wDot.position.set(0, isCruise ? 4.85 : 2.1, isCruise ? 1.6 : -0.6);
    g.add(rDot, gDot, wDot);
    return g;
  }

  _createHangangCruiseShip() {
    const root = new THREE.Group();
    root.userData.isDynamic = true;
    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();
    nearGroup.add(this._createVesselFallbackSilhouette(true));
    farGroup.add(this._createVesselFallbackSilhouette(true));
    farGroup.visible = false;
    const { mesh: wakeMesh, mat: wakeMat } = this._createWakeMesh(11.5, 28.0, -21.0);
    root.add(nearGroup, farGroup, wakeMesh);

    const prepareCruiseScene = (scene) => {
      scene.traverse((ch) => {
        if (!ch.isMesh) return;
        ch.castShadow = false;
        ch.receiveShadow = true;
        this._registerNavMaterialByName(ch.material, this._vesselNavMats, ch.name);
      });
    };

    this._gltfLoader.load(
      "models/seoul/hangang_cruise.glb",
      (gltf) => {
        prepareCruiseScene(gltf.scene);
        while (nearGroup.children.length > 0) nearGroup.remove(nearGroup.children[0]);
        nearGroup.add(gltf.scene);
        recordLoadedPropAsset("seoul");
      },
      undefined,
      () => {}
    );
    this._gltfLoader.load(
      "models/seoul/hangang_cruise_lod.glb",
      (gltf) => {
        prepareCruiseScene(gltf.scene);
        while (farGroup.children.length > 0) farGroup.remove(farGroup.children[0]);
        farGroup.add(gltf.scene);
      },
      undefined,
      () => {}
    );

    return { root, nearGroup, farGroup, wakeMesh, wakeMat };
  }

  _createHanRiverSpeedboat() {
    const root = new THREE.Group();
    root.userData.isDynamic = true;
    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();
    nearGroup.add(this._createVesselFallbackSilhouette(false));
    farGroup.add(this._createVesselFallbackSilhouette(false));
    farGroup.visible = false;
    const { mesh: wakeMesh, mat: wakeMat } = this._createWakeMesh(6.2, 18.0, -12.6);
    root.add(nearGroup, farGroup, wakeMesh);

    this._gltfLoader.load(
      "models/opengame/rescue_speedboat.glb",
      (gltf) => {
        const boat = gltf.scene;
        const hullMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.22, clearcoat: 0.95, envMapIntensity: 1.65 });
        const accentMat = pbrMat(0x0284c7, 0.26, 0.55);
        const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c1e35, roughness: 0.05, metalness: 0.3, clearcoat: 1.0, envMapIntensity: 2.0 });
        boat.traverse((ch) => {
          if (!ch.isMesh) return;
          const n = (ch.name || "").toLowerCase();
          if (n.includes("windscreen")) ch.material = glassMat;
          else if (n.includes("chine") || n.includes("motor") || n.includes("seat")) ch.material = accentMat;
          else ch.material = hullMat;
        });
        const box = new THREE.Box3().setFromObject(boat);
        const sz = new THREE.Vector3(); box.getSize(sz);
        boat.scale.setScalar(8.4 / Math.max(0.5, Math.max(sz.x, sz.z)));
        boat.rotation.y = Math.PI;
        // Attach separated navigation lights to speedboat (port = +X red, starboard = -X green, stern = white)
        const redMat = new THREE.MeshStandardMaterial({ color: 0xff2a22, emissive: 0xff1e1e, emissiveIntensity: 1.4, roughness: 0.2 });
        const greenMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x16e65c, emissiveIntensity: 1.4, roughness: 0.2 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.2 });
        this._vesselNavMats.red.push(redMat);
        this._vesselNavMats.green.push(greenMat);
        this._vesselNavMats.white.push(whiteMat);
        const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), redMat);
        portLight.position.set(1.22, 1.35, 0.65);
        const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), greenMat);
        stbdLight.position.set(-1.22, 1.35, 0.65);
        const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), whiteMat);
        mastLight.position.set(0, 1.95, -0.75);
        while (nearGroup.children.length > 0) nearGroup.remove(nearGroup.children[0]);
        nearGroup.add(boat, portLight, stbdLight, mastLight);
        recordLoadedPropAsset("opengame");
      },
      undefined,
      () => {}
    );

    return { root, nearGroup, farGroup, wakeMesh, wakeMat };
  }

  _buildCivilianAirliner() {
    // High-altitude off-map turnaround loop above the entire 4.6km skyline (max landmark height Lotte Tower = 111u)
    const flightPts = [
      new THREE.Vector3(-2900, 212, 460),
      new THREE.Vector3(-1550, 200, 180),
      new THREE.Vector3(-520, 194, -40),
      new THREE.Vector3(620, 202, -160),
      new THREE.Vector3(1720, 214, -290),
      new THREE.Vector3(2900, 228, -440),
      new THREE.Vector3(2950, 240, -1850),
      new THREE.Vector3(0, 248, -2950),
      new THREE.Vector3(-2950, 232, -1720),
    ];
    const curve = new THREE.CatmullRomCurve3(flightPts, true, "centripetal", 0.35);

    const root = new THREE.Group();
    root.userData.isDynamic = true;
    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();

    const makeFallbackPlane = () => {
      const g = new THREE.Group();
      const bodyMat = pbrMat(0xf1f5f9, 0.28, 0.2);
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 22, 10), bodyMat);
      fuse.rotation.x = Math.PI * 0.5;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(23, 0.35, 3.6), bodyMat);
      wing.position.set(0, -0.3, -1.2);
      const tailH = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.28, 1.9), bodyMat);
      tailH.position.set(0, 0.45, -10.2);
      const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, 3.2), bodyMat);
      tailV.position.set(0, 2.4, -9.8);
      const rMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1e1e, emissiveIntensity: 3.5, roughness: 0.2 });
      const gMat = new THREE.MeshStandardMaterial({ color: 0x22ff55, emissive: 0x16e65c, emissiveIntensity: 3.5, roughness: 0.2 });
      const bMat = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2211, emissiveIntensity: 4.0, roughness: 0.2 });
      const sMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 4.0, roughness: 0.2 });
      this._airNavMats.red.push(rMat);
      this._airNavMats.green.push(gMat);
      this._airNavMats.beacon.push(bMat);
      this._airNavMats.strobe.push(sMat);
      const pL = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), rMat); pL.position.set(11.6, 0.2, -2.6);
      const sL = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), gMat); sL.position.set(-11.6, 0.2, -2.6);
      const bL = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), bMat); bL.position.set(0, 1.5, 2.0);
      const stL = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 6), sMat); stL.position.set(0, 0.6, -12.6);
      g.add(fuse, wing, tailH, tailV, pL, sL, bL, stL);
      return g;
    };

    nearGroup.add(makeFallbackPlane());
    farGroup.add(makeFallbackPlane());
    farGroup.visible = false;

    // Subtle twin engine contrails visible from drone & sky view
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.20,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trailGeo = new THREE.PlaneGeometry(1.15, 78);
    trailGeo.rotateX(-Math.PI * 0.5);
    const trailL = new THREE.Mesh(trailGeo, trailMat);
    trailL.position.set(4.15, -1.5, -43);
    const trailR = new THREE.Mesh(trailGeo, trailMat);
    trailR.position.set(-4.15, -1.5, -43);
    root.add(nearGroup, farGroup, trailL, trailR);

    const prepareAirlinerScene = (scene) => {
      scene.traverse((ch) => {
        if (!ch.isMesh) return;
        ch.castShadow = false;
        ch.receiveShadow = false;
        this._registerNavMaterialByName(ch.material, this._airNavMats, ch.name);
      });
    };

    this._gltfLoader.load(
      "models/seoul/civilian_airliner.glb",
      (gltf) => {
        prepareAirlinerScene(gltf.scene);
        while (nearGroup.children.length > 0) nearGroup.remove(nearGroup.children[0]);
        nearGroup.add(gltf.scene);
        recordLoadedPropAsset("seoul");
      },
      undefined,
      () => {}
    );
    this._gltfLoader.load(
      "models/seoul/civilian_airliner_lod.glb",
      (gltf) => {
        prepareAirlinerScene(gltf.scene);
        while (farGroup.children.length > 0) farGroup.remove(farGroup.children[0]);
        farGroup.add(gltf.scene);
      },
      undefined,
      () => {}
    );

    const startT = 0.21;
    const p0 = curve.getPointAt(startT);
    root.position.copy(p0);
    this.group.add(root);

    const entry = {
      mesh: root,
      nearGroup,
      farGroup,
      trailMat,
      curve,
      curveLen: Math.max(1000, curve.getLength()),
      t: startT,
      speed: 58.0,
      lodTier: "near",
      phase: "overflight",
      x: p0.x,
      y: p0.y,
      z: p0.z,
      altitude: p0.y,
      heading: 0,
    };
    this.aircraft = [entry];
    this.airliner = entry;
  }

  _resolveCameraPos(opts) {
    const c = opts?.cameraPos || opts?.camera?.position || (opts && Number.isFinite(opts.camX) ? { x: opts.camX, y: opts.camY ?? 0, z: opts.camZ } : null);
    if (c && Number.isFinite(c.x) && Number.isFinite(c.z)) {
      const y = Number.isFinite(c.y) ? c.y : 0;
      if (!this._lastValidCam) this._lastValidCam = { x: c.x, y, z: c.z };
      else { this._lastValidCam.x = c.x; this._lastValidCam.y = y; this._lastValidCam.z = c.z; }
    }
    return this._lastValidCam;
  }

  update(dt, isNight, opts = null) {
    const stepDt = Math.min(Math.max(0, Number(dt) || 0), 0.05);
    this._time += stepDt;
    const cam = this._resolveCameraPos(opts);
    updateEmissiveAtlas(this._time, isNight ? 1.0 : (opts?.nightFactor ?? 0.0), opts?.rainWetness ?? 0.0);

    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.4 : 0.35;
      for (const m of this.nightGlowMats) m.emissiveIntensity = inten;
      const navInt = isNight ? 4.2 : 1.1;
      const whiteInt = isNight ? 3.6 : 0.85;
      const cabinInt = isNight ? 1.6 : 0.12;
      for (const m of this._vesselNavMats.red) m.emissiveIntensity = navInt;
      for (const m of this._vesselNavMats.green) m.emissiveIntensity = navInt;
      for (const m of this._vesselNavMats.white) m.emissiveIntensity = whiteInt;
      for (const m of this._vesselNavMats.cabin) m.emissiveIntensity = cabinInt;
      for (const m of this._airNavMats.red) m.emissiveIntensity = isNight ? 5.0 : 1.4;
      for (const m of this._airNavMats.green) m.emissiveIntensity = isNight ? 5.0 : 1.4;
      for (const m of this._airNavMats.cabin) m.emissiveIntensity = isNight ? 1.9 : 0.1;
    }

    const waterY = this.terrain?.waterLevel ?? -0.8;
    const _pt = this._tmpBoatPos || (this._tmpBoatPos = new THREE.Vector3());
    const _tan = this._tmpBoatTan || (this._tmpBoatTan = new THREE.Vector3());

    for (const b of this.boats) {
      if (!b.curve) continue;
      // Cruise docking slowdown at designated piers (Yeouido / Banpo / Jamsil)
      if (b.kind === "cruise" && b.dockTs?.length) {
        if (b.dockState === "docked") {
          b.dockTimer -= stepDt;
          b.currentSpeed = 0;
          if (b.dockTimer <= 0) b.dockState = "departing";
        } else {
          let nearDockDist = Infinity;
          let nearIdx = -1;
          for (let di = 0; di < b.dockTs.length; di++) {
            const dist = Math.abs(b.t - b.dockTs[di]) * b.curveLen;
            if (dist < nearDockDist) { nearDockDist = dist; nearIdx = di; }
          }
          if (b.dockState === "departing" && nearDockDist > 90) {
            b.dockState = "cruising";
          }
          if (b.dockState !== "departing" && nearDockDist < 48 && nearIdx !== b.lastDockIdx) {
            b.dockState = "docking";
            const k = Math.max(0.08, nearDockDist / 48);
            b.currentSpeed = b.speed * k;
            if (nearDockDist < 8) {
              b.dockState = "docked";
              b.dockTimer = 5.5;
              b.lastDockIdx = nearIdx;
              b.currentSpeed = 0;
            }
          } else {
            b.dockState = b.dockState === "departing" ? "departing" : "cruising";
            b.currentSpeed += (b.speed - b.currentSpeed) * Math.min(1, stepDt * 1.4);
          }
        }
      } else {
        // Nimble speedboat gentle surge speed variation
        b.currentSpeed = b.speed * (0.9 + 0.14 * Math.sin(this._time * 0.6 + b.bobPhase));
      }

      const dtT = (b.currentSpeed * stepDt) / b.curveLen;
      b.t += b.dir * dtT;
      if (b.t >= 0.995) { b.t = 0.995; b.dir = -1; b.lastDockIdx = -1; }
      else if (b.t <= 0.005) { b.t = 0.005; b.dir = 1; b.lastDockIdx = -1; }

      b.curve.getPointAt(b.t, _pt);
      b.curve.getTangentAt(b.t, _tan);
      // Runtime safety clamp: guarantee hull clears every bridge pier even between spline knots
      const minHullClear = b.kind === "cruise" ? 3.2 : 2.2;
      for (let pi = 0; pi < this._bridgePiers.length; pi++) {
        const pr = this._bridgePiers[pi];
        const dx = _pt.x - pr.x;
        const dz = _pt.z - pr.z;
        const dist = Math.hypot(dx, dz);
        const req = pr.r + minHullClear;
        if (dist < req) {
          const push = req - dist;
          if (dist > 0.05) {
            _pt.x += (dx / dist) * push;
            _pt.z += (dz / dist) * push;
          } else {
            _pt.z += req;
          }
        }
      }
      const heading = Math.atan2(_tan.x * b.dir, _tan.z * b.dir);
      let dYaw = heading - b.prevHeading;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      b.prevHeading = heading;

      const bobAmp = b.kind === "cruise" ? 0.08 : 0.13;
      const bobFreq = b.kind === "cruise" ? 1.55 : 2.8;
      const bobY = Math.sin(this._time * bobFreq + b.bobPhase) * bobAmp;
      const pitch = Math.cos(this._time * bobFreq * 0.85 + b.bobPhase) * (b.kind === "cruise" ? 0.012 : 0.032);
      const rollWave = Math.sin(this._time * bobFreq * 0.7 + b.bobPhase) * (b.kind === "cruise" ? 0.018 : 0.045);
      const bank = THREE.MathUtils.clamp(-dYaw * (b.kind === "cruise" ? 1.8 : 4.2), -0.14, 0.14);

      b.mesh.position.set(_pt.x, waterY + 0.16 + bobY, _pt.z);
      b.mesh.rotation.set(pitch, heading, rollWave + bank);
      b.x = _pt.x;
      b.z = _pt.z;

      if (b.wakeMesh && b.wakeMat) {
        const spRatio = THREE.MathUtils.clamp(b.currentSpeed / Math.max(1, b.speed), 0, 1.15);
        b.wakeMat.opacity = (isNight ? 0.34 : 0.56) * spRatio;
        b.wakeMesh.scale.set(0.75 + spRatio * 0.35, 1, 0.35 + spRatio * 0.75);
      }

      if (cam && b.nearGroup && b.farGroup) {
        const dist = Math.hypot(cam.x - _pt.x, cam.z - _pt.z);
        const farThresh = b.kind === "cruise" ? (b.lodTier === "near" ? 390 : 340) : (b.lodTier === "near" ? 330 : 280);
        const nextTier = dist > farThresh ? "far" : "near";
        if (nextTier !== b.lodTier) {
          b.lodTier = nextTier;
          b.nearGroup.visible = nextTier === "near";
          b.farGroup.visible = nextTier === "far";
        }
      }
    }

    // Update civilian twin-engine airliner along high-altitude off-map turnaround loop
    if (this.airliner?.curve) {
      const a = this.airliner;
      a.t = (a.t + (a.speed * stepDt) / a.curveLen) % 1;
      a.curve.getPointAt(a.t, _pt);
      a.curve.getTangentAt(a.t, _tan);
      const heading = Math.atan2(_tan.x, _tan.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(_tan.y, -0.4, 0.4));
      a.mesh.position.copy(_pt);
      a.mesh.rotation.set(pitch, heading, 0.025 * Math.sin(this._time * 0.35));
      a.x = _pt.x;
      a.y = _pt.y;
      a.z = _pt.z;
      a.altitude = _pt.y;
      a.heading = heading;
      a.phase = Math.abs(_pt.x) <= 2300 && Math.abs(_pt.z) <= 2300 ? "overflight" : "turnaround";

      // Anti-collision beacon (~1.2s pulse) & double-flash white wingtip/tail strobe
      const bPulse = Math.sin(this._time * 5.2) > 0.72 ? (isNight ? 7.5 : 3.2) : 0.12;
      const stPhase = this._time % 1.45;
      const sPulse = (stPhase < 0.07 || (stPhase > 0.16 && stPhase < 0.23)) ? (isNight ? 8.5 : 3.5) : 0.08;
      for (const m of this._airNavMats.beacon) m.emissiveIntensity = bPulse;
      for (const m of this._airNavMats.strobe) m.emissiveIntensity = sPulse;
      if (a.trailMat) a.trailMat.opacity = isNight ? 0.06 : 0.18;

      if (cam && a.nearGroup && a.farGroup) {
        const dist = Math.hypot(cam.x - _pt.x, (cam.y || 0) - _pt.y, cam.z - _pt.z);
        const nextTier = dist > (a.lodTier === "near" ? 620 : 520) ? "far" : "near";
        if (nextTier !== a.lodTier) {
          a.lodTier = nextTier;
          a.nearGroup.visible = nextTier === "near";
          a.farGroup.visible = nextTier === "far";
        }
      }
    }

    if (this.cableCars?.length) {
      for (const cc of this.cableCars) {
        const t = 0.5 + 0.5 * Math.sin(this._time * 0.24 + cc.phase);
        cc.mesh.position.lerpVectors(cc.start, cc.end, t);
      }
    } else if (this.cableCar) {
      const t = 0.5 + 0.5 * Math.sin(this._time * 0.28);
      this.cableCar.mesh.position.lerpVectors(this.cableCar.start, this.cableCar.end, t);
    }

    // 남산 N서울타워 대기질/야간 무지개 LED 링 순환
    if (this._namsanLedMat) {
      if (isNight) {
        this._namsanLedMat.emissive.setHSL((this._time * 0.06) % 1, 0.88, 0.55);
      } else {
        this._namsanLedMat.emissive.setHex(0x0ea5e9);
      }
    }

    // 여의도 서울달(SEOULDAL) 계류식 가스기구 부드러운 상하 비행
    if (this._seoulDal) {
      const lift = 15.0 + 13.5 * (0.5 + 0.5 * Math.sin(this._time * 0.18));
      this._seoulDal.mesh.position.y = this._seoulDal.baseY + lift;
      this._seoulDal.mesh.rotation.y = this._time * 0.08;
    }

    this.fountains?.update(stepDt, isNight, cam);
    this.waterways?.update(stepDt, isNight);
  }

  triggerFountainShow(fountainId = null) {
    return this.fountains?.triggerShow(fountainId) ?? false;
  }

  getFountainStats() {
    return this.fountains?.getStats?.() || { fountainCount: 0, totalDroplets: 0, activeShows: 0 };
  }

  dispose() {
    this.fountains?.dispose?.();
    this.waterways?.dispose?.();
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
