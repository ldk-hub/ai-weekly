import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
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
  SEOUL_BRIDGES,
  SEOUL_WORLD_SIZE,
  getHanRiverCenterZ,
  getClearanceToSeoulRoads,
  sampleSeoulRiverCarve,
  resolveSeoulBridgeSpans,
  evalBridgeElevationAtS,
} from "./SeoulMapData.js";
import { buildRealOSMSeoulDistricts } from "./SeoulOSMBuilder.js";
import { buildSeoulUrbanInfill, instanceGLBProp } from "./SeoulUrbanBlocks.js";
import { buildYeongdeungpoHDDistrict } from "./YeongdeungpoHDBuilder.js";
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
  return pbrMat(0x232934, 0.56, 0.28, { envMapIntensity: 1.05 });
}

/**
 * Real-Geography 4600m x 4600m (1u = 5m, 23km x 23km) Seoul PBR Landmark & Bridge Engine.
 * Covers Gangnam/COEX, Jamsil Lotte World Tower (555m), Seongsu/Seoul Forest, Jongno/Gwanghwamun,
 * Namsan/Yongsan/Seoul Station, Yeouido, Noryangjin Fish Market, Yeongdeungpo/Sindorim, Hapjeong,
 * plus ALL 14 Han River road bridges + 3 Saetgang bridges + 13,500+ spaced OSM buildings.
 */
export class SeoulLandmarkEngine {
  constructor(scene, terrainEngine, osmData = null, yeongdeungpoHD = null) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.osmData = osmData;
    this.yeongdeungpoHD = yeongdeungpoHD;
    this.hdReadyPromise = Promise.resolve({ loaded: 0, total: 0 });
    this.worldSize = terrainEngine?.size || SEOUL_WORLD_SIZE;
    this.group = new THREE.Group();
    this.group.name = "SeoulRealisticPBR_4600m_City";
    this.scene.add(this.group);

    this.nightGlowMats = [];
    this.vehicles = [];
    this.boats = [];
    this.cableCar = null;
    this.interactiveSpots = [];
    this.pickables = [];
    this._landmarkZones = [];
    this.landmarkColliders = [];
    this.osmBuildings = [];
    this._time = 0;
    this._lastNight = null;
    this.landmarkCount = 0;
    this.urbanBlockCount = 0;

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
    this._buildHanRiverBridges();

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
    );

    const osmRes = buildRealOSMSeoulDistricts(
      this.group,
      this.terrain,
      this.osmData,
      this._landmarkZones,
      this.nightGlowMats,
      this.yeongdeungpoHD?.bounds ? { excludeBounds: this.yeongdeungpoHD.bounds } : {}
    );
    this.osmBuildings = osmRes.renderedBuildings;

    if (this.yeongdeungpoHD) {
      const hdRes = buildYeongdeungpoHDDistrict(this.group, this.terrain, this.yeongdeungpoHD, this.nightGlowMats);
      this.hdReadyPromise = hdRes.readyPromise;
      if (hdRes.colliders?.length) this.landmarkColliders.push(...hdRes.colliders);
      if (hdRes.interactiveSpots?.length) this.interactiveSpots.push(...hdRes.interactiveSpots);
      if (hdRes.buildings?.length) {
        this.osmBuildings.push(
          ...hdRes.buildings
            .filter((b) => b.isHero !== 1)
            .map((b) => ({ p: b.pts, h: b.h, a: b.a, cx: b.cx, cz: b.cz }))
        );
      }
      this.urbanBlockCount += hdRes.stats?.buildings || 0;
    }

    const infillCount = buildSeoulUrbanInfill(this.group, this.terrain, this._landmarkZones, this.nightGlowMats, {
      hasRealOSM: osmRes.count > 500,
      hasYeongdeungpoHD: Boolean(this.yeongdeungpoHD),
    });
    this.urbanBlockCount += osmRes.count + infillCount;

    this._optimizeStaticDrawCalls();
    this._buildHanRiverCruises();
    this._buildSeoulRoadGantriesAndBuoys();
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
    const granite = pbrMat(0xb6afa4, 0.86, 0.05);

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

    // 광화문 3홍예문 (-408, -1108)
    const ghm = new THREE.Group();
    this._addFoundation(ghm, 26, 8, 0x8d877d);
    for (const px of [-7.5, -2.5, 2.5, 7.5]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.4, 4.8), granite);
      pier.position.set(px, 2.2, 0);
      pier.castShadow = true;
      ghm.add(pier);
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

    // 세종대왕 동상 (-408, -1060)
    const sejong = new THREE.Group();
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.9, 5.2), granite); sBase.position.y = 0.95;
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.0, 2.0), pbrMat(0xb47b1e, 0.36, 0.72)); sBody.position.y = 3.4;
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), pbrMat(0xc98b24, 0.34, 0.75)); sHead.position.y = 5.4;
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

    // 광장시장 · 흥인지문(동대문) · DDP
    this._place(this._createClassicHall(14, 5.2, 9.5), 35, -1018, 0, { footprint: 12 });
    this._place(this._createTraditionalGate(13, true), 167.7, -1007.9, 0, {
      footprint: 14, allowOnRoad: true,
      interactive: { id: "lm-dongdaemun", label: "흥인지문 (동대문)", info: "반원형 옹성을 갖춘 한양도성 정동문 흥인지문!" },
    });

    // DDP 동대문디자인플라자 (자하 하디드 곡면 알루미늄 쉘!)
    const ddp = new THREE.Group();
    this._addFoundation(ddp, 26, 15, 0x64748b);
    const ddpMat = pbrMat(0xd5dce6, 0.22, 0.88, { envMapIntensity: 1.5 });
    const d1 = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 9.2, 5.2, 28), ddpMat);
    d1.scale.set(1.6, 1, 0.82); d1.position.y = 2.6; d1.castShadow = true;
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(7.4, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), ddpMat);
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
    const copper = pbrMat(0x2f857b, 0.36, 0.62, { envMapIntensity: 1.2 });
    const oldMain = new THREE.Mesh(new THREE.BoxGeometry(14, 6.2, 7.6), brick); oldMain.position.set(-4.5, 3.1, 1.5); oldMain.castShadow = true;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 2.2, 20), archMat("granite_stone")); drum.position.set(-4.5, 7.2, 1.5);
    const mainDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), copper);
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

    // 남산 N서울타워 (슬림 원통 샤프트 + 전망 포드 + 붉은 첨탑, 46u 남산 정상 위 48u = 총 94u!)
    const nt = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 1.8, 20), pbrMat(0xd6d3d1, 0.78, 0.08)); deck.position.y = 0.9;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 26, 20), pbrMat(0xf1f5f9, 0.34, 0.25)); shaft.position.y = 14.5; shaft.castShadow = true;
    const podLow = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 2.6, 2.2, 24), pbrMat(0xe2e8f0, 0.28, 0.42)); podLow.position.y = 27.6;
    const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.4, 2.8, 24), archMat("glass_blue")); podGlass.position.y = 29.8;
    const podTop = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.4, 1.8, 24), pbrMat(0xf8fafc, 0.28, 0.35)); podTop.position.y = 32.0;
    const ledMat = pbrMat(0x38bdf8, 0.2, 0.4, { emissive: 0x0ea5e9, emissiveIntensity: 1.0 });
    this.nightGlowMats.push(ledMat);
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.28, 8, 28), ledMat); ledRing.rotation.x = Math.PI * 0.5; ledRing.position.y = 31.3;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.72, 15.5, 12), pbrMat(0xdc2626, 0.32, 0.65)); spire.position.y = 40.5;
    const beaconMat = pbrMat(0xfde047, 0.2, 0.2, { emissive: 0xf59e0b, emissiveIntensity: 1.4 });
    this.nightGlowMats.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), beaconMat); beacon.position.y = 48.4;
    nt.add(deck, shaft, podLow, podGlass, podTop, ledRing, spire, beacon);
    this._place(nt, -208.4, -559.4, 0, {
      footprint: 16, allowOnRoad: true,
      interactive: { id: "lm-namsan", label: "남산 N서울타워 · 불꽃 발사", info: "서울 중앙 남산 정상 N서울타워 — 한강과 강남·종로·여의도가 360도 파노라마로 펼쳐집니다.", action: "firework", radius: 30 },
    });

    // 남산 케이블카
    const ccStart = new THREE.Vector3(-258, this._groundY(-258, -640) + 4.5, -640);
    const ccEnd = new THREE.Vector3(-214, this._groundY(-208.4, -559.4) + 3.8, -568);
    this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([ccStart, ccEnd]), new THREE.LineBasicMaterial({ color: 0x334155 })));
    const cabin = new THREE.Group();
    cabin.userData.isDynamic = true;
    cabin.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.5, 2.4), pbrMat(0xea580c, 0.32, 0.45)));
    this.group.add(cabin);
    this.cableCar = { mesh: cabin, start: ccStart, end: ccEnd };

    // 용산역 아이파크몰 + 아모레퍼시픽 + 합정 메세나폴리스
    this._place(this._createSkyscraper(20, 20, 14, "glass_blue", "용산역", "YONGSAN", "#38bdf8"), -621.5, -86.6, 0, { footprint: 18 });
    this._place(this._createSkyscraper(14, 24, 14, "granite_stone", "아모레퍼시픽", "AMORE", "#94a3b8"), -545, -240, 0, { footprint: 12 });
    this._place(this._createSkyscraper(15, 28, 12, "glass_silver_gold", "메세나폴리스", "HAPJEONG", "#38bdf8"), -1525.5, -550.6, 0.25, { footprint: 16 });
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
    const goldMat = archMat("glass_silver_gold");
    const steps63 = [
      [13.5, 14, 9.2, 0, 7],
      [12.0, 13, 8.2, -0.5, 20.5],
      [10.2, 11.5, 7.2, -1.0, 32.7],
      [8.2, 8.5, 6.2, -1.5, 42.7],
      [6.4, 3.5, 5.2, -1.9, 48.7],
    ];
    for (const [w, h, d, ox, cy] of steps63) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), goldMat);
      m.position.set(ox, cy, 0); m.castShadow = true;
      b63.add(m);
    }
    const glow63 = pbrMat(0xfde047, 0.25, 0.4, { emissive: 0xf59e0b, emissiveIntensity: 0.7 });
    this.nightGlowMats.push(glow63);
    const crown63 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.8, 5.5), glow63); crown63.position.set(-1.9, 50.8, 0);
    b63.add(crown63);
    this._place(b63, -1054.1, 139.9, -0.25, {
      footprint: 16,
      interactive: { id: "lm-63building", label: "63스퀘어 · 불꽃축제", info: "황금빛 유리 파사드의 여의도 63스퀘어! 클릭 시 한강 불꽃축제가 시작됩니다.", action: "firework", radius: 26 },
    });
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
    this._place(this._createBeveledTower(12, 45.6, 12, "glass_silver_gold"), 1040, 313, -0.32, {
      footprint: 12,
      interactive: { id: "lm-coex", label: "삼성 COEX · 무역센터", info: "강남 테헤란로의 심장 COEX 트레이드 타워와 스타필드 코엑스몰!" },
    });
    this._place(this._createSkyscraper(11.5, 36.6, 11, "glass_blue"), 1068, 336, -0.32, { footprint: 10 });
    this._place(this._createSkyscraper(11.5, 35.4, 11, "glass_blue"), 1018, 286, -0.32, { footprint: 10 });
    this._place(this._createClassicHall(28, 7.2, 18), 1046, 354, -0.32, { footprint: 20 });
    this._place(this._createHanokPavilion(7.5, 6.0, false), 1062.9, 259.7, 0, { footprint: 10 });
  }

  // =========================================================================
  // 6. 잠실 · 롯데월드타워 (555m = 111u!!) · 롯데월드 · 석촌호수 · 잠실종합운동장
  // =========================================================================
  _buildJamsilDistrict() {
    // 롯데월드타워 (555m = 111u — 테이퍼드 유선형 대나무 실루엣 + 분리형 랜턴 크라운!)
    const lt = new THREE.Group();
    this._addFoundation(lt, 18, 18, 0x334155);
    const towerGlass = archMat("glass_blue");
    const diagrid = pbrMat(0xdce6f0, 0.24, 0.78, { envMapIntensity: 1.4 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.4, 102, 8), towerGlass);
    core.position.y = 51; core.rotation.y = Math.PI * 0.125; core.castShadow = true;
    lt.add(core);
    // Silver exterior vertical ribs framing Lotte Tower silhouette
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI * 0.125;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 103, 6), diagrid);
      rib.position.set(Math.cos(a) * 4.6, 51.5, Math.sin(a) * 4.6);
      rib.rotation.z = Math.cos(a) * 0.031;
      rib.rotation.x = -Math.sin(a) * 0.031;
      lt.add(rib);
    }
    // Iconic split twin-wing lantern crown at summit (102u ~ 111u = 555m!)
    for (const sx of [-1.4, 1.4]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.4, 3.8), diagrid);
      wing.position.set(sx, 106.2, 0);
      wing.rotation.z = sx > 0 ? 0.08 : -0.08;
      lt.add(wing);
    }
    const crownGlow = pbrMat(0xe0f2fe, 0.18, 0.3, { emissive: 0x38bdf8, emissiveIntensity: 1.15 });
    this.nightGlowMats.push(crownGlow);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.8, 7.6, 12), crownGlow);
    lantern.position.y = 105.8;
    const summit = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), pbrMat(0xef4444, 0.2, 0.2, { emissive: 0xff2222, emissiveIntensity: 1.6 }));
    summit.position.y = 111.0;
    this.nightGlowMats.push(summit.material);
    lt.add(lantern, summit);

    // 저층부 롯데월드몰 에비뉴엘 포디움
    const mall = new THREE.Mesh(new THREE.BoxGeometry(26, 8.2, 16), archMat("luxury_mall"));
    mall.position.set(-14, 4.1, 2); mall.castShadow = true;
    lt.add(mall);

    this._place(lt, 1813.4, 297.5, -0.18, {
      footprint: 20,
      interactive: { id: "lm-lotte-tower", label: "롯데월드타워 123F (555m)", info: "대한민국 최고층 555m 롯데월드타워! 석촌호수와 한강, 서울 전역이 발아래 펼쳐집니다.", action: "firework", radius: 34 },
    });

    // 롯데월드 어드벤처 돔 & 매직아일랜드 성 (석촌호수 서호 위!)
    const lw = new THREE.Group();
    const lwBody = new THREE.Mesh(new THREE.BoxGeometry(22, 9.5, 16), archMat("luxury_mall")); lwBody.position.y = 4.75;
    const lwDome = new THREE.Mesh(new THREE.SphereGeometry(8.8, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), pbrMat(0xcde2f2, 0.14, 0.48, { transparent: true, opacity: 0.72 }));
    lwDome.position.y = 9.5; lwDome.scale.set(1.2, 0.55, 0.85);
    lw.add(lwBody, lwDome);
    this._place(lw, 1732.1, 328.6, 0, { footprint: 18 });

    // 잠실종합운동장 올림픽주경기장 (시그니처 곡선 콘크리트 리브 타원 스타디움!)
    const st = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.TorusGeometry(18.5, 4.2, 10, 32), pbrMat(0xd6d9de, 0.72, 0.14));
    bowl.rotation.x = Math.PI * 0.5;
    bowl.scale.set(1.22, 0.94, 1.35);
    bowl.position.y = 4.4; bowl.castShadow = true;
    const roofRim = new THREE.Mesh(new THREE.TorusGeometry(18.5, 1.4, 8, 32), pbrMat(0xf1f5f9, 0.38, 0.35));
    roofRim.rotation.x = Math.PI * 0.5;
    roofRim.scale.set(1.22, 0.94, 0.9);
    roofRim.position.y = 9.0;
    const pitch = new THREE.Mesh(new THREE.CircleGeometry(15.2, 24), pbrMat(0x2d6a3e, 0.92, 0.02));
    pitch.rotation.x = -Math.PI * 0.5;
    pitch.scale.set(1.2, 0.92, 1);
    pitch.position.y = 0.4;
    st.add(bowl, roofRim, pitch);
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
    this._place(this._createSkyscraper(13, 37.8, 10, "glass_silver_gold"), 1691.5, -219.8, 0.05, { footprint: 12 });
  }

  /**
   * 물리 경사로 함수(evalBridgeElevationAtS)와 100% 동일한 양단 슬로프 램프·교대·난간 생성.
   */
  _addBridgeRampSection(parent, rb, sA, sB, roadMat, pierMat, accentMat, stripeMat, deckOffset = 0.14) {
    const segs = 10;
    const hw = rb.width * 0.5;
    const sMin = Math.min(sA, sB);
    const sMax = Math.max(sA, sB);
    const totalLen = sMax - sMin;
    if (totalLen < 1) return;

    const yBot = Math.min(rb.hStart, rb.hEnd, 0) - 1.6;
    const topPos = [];
    const sidePos = [];
    const stripePos = [];
    const stripeHW = 0.24;

    const pushTri = (arr, a, b, c) => {
      arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };

    for (let i = 0; i < segs; i++) {
      const s0 = sMin + (i / segs) * totalLen;
      const s1 = sMin + ((i + 1) / segs) * totalLen;
      const y0 = evalBridgeElevationAtS(rb, s0) + deckOffset;
      const y1 = evalBridgeElevationAtS(rb, s1) + deckOffset;
      const ds = s1 - s0;
      const dy = y1 - y0;
      const segLen = Math.hypot(ds, dy);
      const pitchX = -Math.atan2(dy, ds);
      const midS = (s0 + s1) * 0.5;
      const midY = (y0 + y1) * 0.5;

      // 상판 경사로 아스팔트 면 (+Y 법선)
      const tl0 = [-hw, y0, s0];
      const tr0 = [hw, y0, s0];
      const tl1 = [-hw, y1, s1];
      const tr1 = [hw, y1, s1];
      pushTri(topPos, tl0, tl1, tr1);
      pushTri(topPos, tl0, tr1, tr0);

      // 중앙 황색 안내선
      const sl0 = [-stripeHW, y0 + 0.025, s0];
      const sr0 = [stripeHW, y0 + 0.025, s0];
      const sl1 = [-stripeHW, y1 + 0.025, s1];
      const sr1 = [stripeHW, y1 + 0.025, s1];
      pushTri(stripePos, sl0, sl1, sr1);
      pushTri(stripePos, sl0, sr1, sr0);

      // 좌·우 콘크리트 옹벽 교대(지표 아래까지 밀착해 공중 부유 방지)
      const bl0 = [-hw, yBot, s0];
      const bl1 = [-hw, yBot, s1];
      const br0 = [hw, yBot, s0];
      const br1 = [hw, yBot, s1];
      pushTri(sidePos, br0, tr0, tr1);
      pushTri(sidePos, br0, tr1, br1);
      pushTri(sidePos, bl0, tl1, tl0);
      pushTri(sidePos, bl0, bl1, tl1);

      // 경사를 따라 자연스럽게 높아지는 양측 난간 연석
      const kHeight = Math.max(0.25, Math.min(1, (midY - Math.min(rb.hStart, rb.hEnd)) / Math.max(0.5, rb.deckY - Math.min(rb.hStart, rb.hEnd))));
      const railH = 0.28 + 0.57 * kHeight;
      for (const sx of [-(hw + 0.18), hw + 0.18]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, railH, segLen + 0.18), accentMat);
        rail.position.set(sx, midY + railH * 0.42, midS);
        rail.rotation.x = pitchX;
        parent.add(rail);
      }
    }

    const mkMesh = (arr, mat, recv = true) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = recv;
      return mesh;
    };
    parent.add(mkMesh(topPos, roadMat, true));
    parent.add(mkMesh(sidePos, pierMat, true));
    parent.add(mkMesh(stripePos, stripeMat, false));
  }

  // =========================================================================
  // 8. 한강 교량 14개 (도로교) + 샛강 교량 3개 — 실측 강폭 연동 + 양단 진입 경사로
  // =========================================================================
  _buildHanRiverBridges() {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const pierMat = getRealisticBridgeConcreteMat(0xc8d0da, { repeatX: 3, repeatY: 2 });
    const bridgeRoadSet = getRealisticRoadPBRSet("sandstone");
    const roadMat = registerRainWetMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd8dee6,
        map: bridgeRoadSet.map,
        normalMap: bridgeRoadSet.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        ...(bridgeRoadSet.roughnessMap ? { roughnessMap: bridgeRoadSet.roughnessMap } : {}),
        roughness: 0.84,
        metalness: 0.06,
      }),
      { dryRough: 0.84, wetRough: 0.16, dryEnv: 1.0, wetEnv: 2.4 }
    );
    const stripeMat = pbrMat(0xfacc15, 0.72, 0.05);
    const resolvedBridges = this.terrain?.getResolvedBridges?.()
      || resolveSeoulBridgeSpans((x, z) => (this.terrain ? this.terrain.getHeightAt(x, z) : 0), waterY);

    for (const rb of resolvedBridges) {
      const spanLen = Math.max(8, rb.deckEnd - rb.deckStart);
      const spanMid = (rb.deckStart + rb.deckEnd) * 0.5;
      const deckTopY = rb.deckY + 0.14;

      // 로컬 원점을 (x1, 0, z1), +Z를 교량 축 s 방향으로 정렬해 물리 좌표계와 1:1 일치
      const g = new THREE.Group();
      g.position.set(rb.x1, 0, rb.z1);
      g.rotation.y = rb.yaw;

      const accent = getRealisticSteelTrussMat(rb.color, { repeatX: 3, repeatY: 2 });

      // 1. 수면 횡단 메인 평탄 상판 + 하부 박스거더 + 중앙선
      const deck = new THREE.Mesh(new THREE.BoxGeometry(rb.width, 0.52, spanLen + 0.4), roadMat);
      deck.position.set(0, deckTopY - 0.26, spanMid);
      deck.receiveShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, spanLen), stripeMat);
      stripe.position.set(0, deckTopY + 0.015, spanMid);
      const girder = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.88, 1.15, spanLen), pierMat);
      girder.position.set(0, deckTopY - 0.52 - 0.575, spanMid);
      g.add(deck, stripe, girder);

      // 2. 메인 스팬 양측 난간(도로 폭 바깥에 배치해 차선 간섭 차단)
      for (const sx of [-(rb.width * 0.5 + 0.18), rb.width * 0.5 + 0.18]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, spanLen + 0.4), accent);
        rail.position.set(sx, deckTopY + 0.38, spanMid);
        g.add(rail);
      }

      // 3. 양단 진입/진출 매끄러운 경사로 + 콘크리트 교대
      this._addBridgeRampSection(g, rb, rb.rampStart, rb.deckStart, roadMat, pierMat, accent, stripeMat, 0.14);
      this._addBridgeRampSection(g, rb, rb.deckEnd, rb.rampEnd, roadMat, pierMat, accent, stripeMat, 0.14);

      // 4. 강바닥까지 지지하는 교각(Piers)
      const pierCount = Math.max(3, Math.floor(spanLen / 34));
      const pierH = Math.max(3.0, deckTopY - 1.2 - (waterY - 4.6));
      for (let i = 1; i < pierCount; i++) {
        const pz = rb.deckStart + (i / pierCount) * spanLen;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(rb.width * 0.82, pierH, 2.2), pierMat);
        pier.position.set(0, deckTopY - 1.2 - pierH * 0.5, pz);
        g.add(pier);
      }

      // 5. 교량별 시그니처 상부 구조물(메인 스팬 중앙 기준)
      if (rb.style === "arch") {
        // 서강대교 · 양화대교 · 한강대교 아치
        const archR = Math.min(34, spanLen * 0.16);
        for (const sx of [-rb.width * 0.48, rb.width * 0.48]) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.65, 8, 22, Math.PI), accent);
          arch.rotation.y = Math.PI * 0.5;
          arch.position.set(sx, deckTopY + 0.25, spanMid);
          g.add(arch);
        }
      } else if (rb.style === "cable") {
        // 올림픽대교 시그니처 4방향 성화 주탑 사장교
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.4, 24, 4), pbrMat(0xe5e7eb, 0.45, 0.35));
        pylon.position.set(0, deckTopY + 11.5, spanMid);
        const torch = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.2, 8), pbrMat(0xd97706, 0.3, 0.72, { emissive: 0xf59e0b, emissiveIntensity: 0.45 }));
        torch.position.set(0, deckTopY + 24.5, spanMid);
        this.nightGlowMats.push(torch.material);
        g.add(pylon, torch);
        for (let k = 1; k <= 5; k++) {
          const cz = k * (spanLen * 0.085);
          for (const dir of [-1, 1]) {
            const pA = new THREE.Vector3(0, deckTopY + 20.5, spanMid);
            const pB = new THREE.Vector3(0, deckTopY + 0.6, spanMid + dir * cz);
            g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([pA, pB]), new THREE.LineBasicMaterial({ color: 0xe2e8f0 })));
          }
        }
      } else if (rb.style === "truss_road") {
        // 성수·동호·동작 강철 트러스교 상부 골조
        for (const sx of [-rb.width * 0.48, rb.width * 0.48]) {
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, spanLen * 0.88), accent);
          topBar.position.set(sx, deckTopY + 4.8, spanMid);
          g.add(topBar);
        }
        const steps = Math.max(6, Math.floor(spanLen / 22));
        for (let i = 0; i <= steps; i++) {
          const z = spanMid - spanLen * 0.44 + (i / steps) * (spanLen * 0.88);
          for (const sx of [-rb.width * 0.48, rb.width * 0.48]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.8, 0.32), accent);
            post.position.set(sx, deckTopY + 2.4, z);
            g.add(post);
          }
        }
      } else if (rb.style === "double_rainbow") {
        // 반포대교 달빛 무지개 분수 하단 발광 띠
        const rainbowMat = pbrMat(0x38bdf8, 0.2, 0.2, { emissive: 0x0ea5e9, emissiveIntensity: 1.05 });
        this.nightGlowMats.push(rainbowMat);
        for (const sx of [-rb.width * 0.54, rb.width * 0.54]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, spanLen * 0.88), rainbowMat);
          strip.position.set(sx, deckTopY - 0.55, spanMid);
          g.add(strip);
        }
      }

      this.group.add(g);
      this.landmarkCount++;
    }
  }

  _buildHanRiverCruises() {
    for (const [startX, dir] of [[-1420, 1], [-820, -1], [-120, 1], [620, -1], [1380, 1]]) {
      const boat = this._createHangangCruise();
      this.group.add(boat);
      this.boats.push({ mesh: boat, x: startX, dir, minX: -1900, maxX: 1900, speed: 12.0 });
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

    for (const op of overpassSpecs) {
      if (sampleSeoulRiverCarve(op.x, op.z) < -0.1) continue;
      const gy = this._groundY(op.x, op.z);
      const og = new THREE.Group();
      og.position.set(op.x, gy, op.z);
      og.rotation.y = op.ry;
      const hw = op.spanW * 0.5;
      const deckH = 5.6;

      // Clean horizontal steel box girder + concrete deck + stainless top safety handrails
      const girder = new THREE.Mesh(new THREE.BoxGeometry(op.spanW + 2.4, 0.85, 2.8), overpassSteel);
      girder.position.y = deckH;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(op.spanW + 2.2, 0.18, 2.6), overpassPierMat);
      floor.position.y = deckH + 0.50;
      const underLed = new THREE.Mesh(new THREE.BoxGeometry(op.spanW * 0.78, 0.08, 0.42), overpassUnderLed);
      underLed.position.y = deckH - 0.46;
      og.add(girder, floor, underLed);

      for (const sz of [-1.26, 1.26]) {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(op.spanW + 2.2, 0.10, 0.10), overpassTrim);
        topRail.position.set(0, deckH + 1.52, sz);
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(op.spanW + 2.2, 0.07, 0.08), overpassTrim);
        midRail.position.set(0, deckH + 1.05, sz);
        og.add(topRail, midRail);
        const postCount = 12;
        for (let k = 0; k <= postCount; k++) {
          const px = -hw - 1.0 + (k / postCount) * (op.spanW + 2.0);
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.02, 0.08), overpassTrim);
          post.position.set(px, deckH + 1.02, sz);
          og.add(post);
        }
      }

      // Grounded vertical concrete-steel piers outside sidewalk curbs + parallel sidewalk landings!
      for (const sx of [-hw - 0.85, hw + 0.85]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, deckH + 0.5, 2.2), overpassPierMat);
        col.position.set(sx, (deckH + 0.5) * 0.5, 0);
        const collar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 2.45), overpassSteel);
        collar.position.set(sx, deckH - 0.1, 0);
        const landing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 4.2), overpassSteel);
        landing.position.set(sx + Math.sign(sx) * 0.9, deckH, 1.4);
        const stairCol = new THREE.Mesh(new THREE.BoxGeometry(0.55, deckH * 0.55, 0.55), overpassPierMat);
        stairCol.position.set(sx + Math.sign(sx) * 0.9, deckH * 0.28, 3.6);
        og.add(col, collar, landing, stairCol);
      }

      // Crisp HD smooth backlit civic Hangul banner (ZERO 8-bit pixelation!)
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

  _createHangangCruise() {
    const g = new THREE.Group();
    g.userData.isDynamic = true;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 7.6), pbrMat(0xf1f5f9, 0.22, 0.2)); hull.position.y = 0.45;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 5.2), pbrMat(0x0284c7, 0.28, 0.4)); deck.position.set(0, 1.3, -0.1);
    g.add(hull, deck);

    new GLTFLoader().load(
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
        boat.scale.setScalar(8.5 / Math.max(0.5, Math.max(sz.x, sz.z)));
        boat.rotation.y = -Math.PI * 0.5;
        while (g.children.length > 0) g.remove(g.children[0]);
        g.add(boat);
        recordLoadedPropAsset("opengame");
      },
      undefined,
      () => {}
    );
    return g;
  }

  update(dt, isNight) {
    const stepDt = Math.min(dt, 0.05);
    this._time += stepDt;

    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.4 : 0.35;
      for (const m of this.nightGlowMats) m.emissiveIntensity = inten;
    }

    const waterY = this.terrain?.waterLevel ?? -0.8;
    for (const b of this.boats) {
      b.x += b.dir * b.speed * stepDt;
      if (b.x > b.maxX) { b.x = b.maxX; b.dir = -1; }
      else if (b.x < b.minX) { b.x = b.minX; b.dir = 1; }
      const rz = getHanRiverCenterZ(b.x) + (b.dir > 0 ? -12 : 12);
      b.mesh.position.set(b.x, waterY + 0.14 + Math.sin(this._time * 2.0 + b.x * 0.03) * 0.08, rz);
      b.mesh.rotation.y = b.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }

    if (this.cableCar) {
      const t = 0.5 + 0.5 * Math.sin(this._time * 0.28);
      this.cableCar.mesh.position.lerpVectors(this.cableCar.start, this.cableCar.end, t);
    }
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
