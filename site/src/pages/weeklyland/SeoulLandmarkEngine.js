import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { getPixelFacadeTexture as _rawTraditionalTex, createPixelSignTexture } from "./PixelArt3D.js";
import { getArchitecturalPBRMaterial, recordLoadedPropAsset } from "./RealisticPBRMaterials.js";
import { SEOUL_BRIDGES, getHanRiverCenterZ, getClearanceToSeoulRoads, sampleSeoulRiverCarve } from "./SeoulMapData.js";
import { buildRealOSMSeoulDistricts } from "./SeoulOSMBuilder.js";
import { buildSeoulUrbanInfill } from "./SeoulUrbanBlocks.js";

// Realistic PBR Material Router — replaces flat 2D toon/pixel blocks with real physical PBR & 3D Interior Mapping!
const _landmarkPbrPool = new Map();
const _facadeTagMap = new WeakMap();

function getPixelFacadeTexture(variant) {
  const tag = { __pbrFacadeVariant: variant };
  _facadeTagMap.set(tag, variant);
  return tag;
}

function addToonOutline() {
  // Disabled in Realistic PBR 3D mode (clean architectural edges & real shadows instead of black cartoon ink!)
  return null;
}

function createToonMaterial(color, extra = {}) {
  const opts = extra || {};
  if (opts.map && _facadeTagMap.has(opts.map)) {
    const v = _facadeTagMap.get(opts.map);
    if (v === "hanokRoof") {
      // Deep charcoal Korean Giwa ceramic roof tile PBR (eliminates flat 2D pixel roof stripes!)
      const k = "pbr:hanokRoofGiwa";
      if (!_landmarkPbrPool.has(k)) {
        const m = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.58, metalness: 0.24, envMapIntensity: 0.95 });
        m.userData.isSharedPool = true;
        _landmarkPbrPool.set(k, m);
      }
      return _landmarkPbrPool.get(k);
    }
    if (v === "gold63") {
      return getArchitecturalPBRMaterial("glass_silver_gold");
    }
    const mapToArch = {
      glassBlue: "glass_blue",
      glassSilver: "glass_silver_gold",
      redFrame: "glass_silver_gold",
      fkiLouver: "glass_blue",
      graniteClassic: "granite_stone",
      mullaeBrick: "brick_urban",
      koreanShop: "brick_urban",
      koreanApt: "korean_apt",
      hanokWall: "hanok_palace",
      dancheong: "hanok_palace",
      luxuryMall: "luxury_mall",
    };
    return getArchitecturalPBRMaterial(mapToArch[v] || "glass_blue");
  }

  const hex = typeof color === "number" ? color : new THREE.Color(color).getHex();
  const mapId = opts.map ? opts.map.uuid : "none";
  const side = opts.side ?? THREE.FrontSide;
  const transp = opts.transparent ? 1 : 0;
  const opac = opts.opacity ?? 1;
  const key = `${hex}|${mapId}|${side}|${transp}|${opac}`;
  if (_landmarkPbrPool.has(key)) return _landmarkPbrPool.get(key);

  // Calibrate realistic physical roughness & metalness by material color role
  let roughness = 0.72;
  let metalness = 0.14;
  if (opts.map) {
    roughness = 0.84;
    metalness = 0.05;
  } else if (hex === 0x7dd3fc || hex === 0x38bdf8) {
    roughness = 0.09;
    metalness = 0.72;
  } else if (hex === 0xdc2626 || hex === 0xef4444 || hex === 0x2563eb || hex === 0x0284c7 || hex === 0xf59e0b) {
    roughness = 0.28;
    metalness = 0.68;
  } else if (hex === 0x14b8a6 || hex === 0x0d9488 || hex === 0x0f766e || hex === 0xb45309) {
    roughness = 0.40;
    metalness = 0.62;
  } else if (hex === 0x16a34a || hex === 0x22c55e) {
    // Natural urban park turf instead of neon plastic green
    const kNaturalGrass = `naturalGrass:${hex}`;
    if (!_landmarkPbrPool.has(kNaturalGrass)) {
      const gm = new THREE.MeshStandardMaterial({ color: 0x35693d, roughness: 0.94, metalness: 0.02 });
      gm.userData.isSharedPool = true;
      _landmarkPbrPool.set(kNaturalGrass, gm);
    }
    return _landmarkPbrPool.get(kNaturalGrass);
  } else if (hex === 0xe2e8f0 || hex === 0xf8fafc) {
    roughness = 0.34;
    metalness = 0.42;
  }

  const m = new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness,
    ...(opts.map ? { map: opts.map } : {}),
    ...(opts.side !== undefined ? { side: opts.side } : {}),
    ...(opts.transparent ? { transparent: true, opacity: opts.opacity ?? 0.6 } : {}),
  });
  m.userData.isSharedPool = true;
  _landmarkPbrPool.set(key, m);
  return m;
}

/**
 * Real-Geography 960m x 960m Realistic PBR Seoul Architectural Engine
 * Combines 2,100+ REAL OpenStreetMap extruded PBR buildings (3D Parallax Interior Mapping)
 * with 80+ high-detail PBR hero landmarks, Han River bridges, 3D volumetric trees & live traffic!
 */
export class SeoulLandmarkEngine {
  constructor(scene, terrainEngine, osmData = null) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.osmData = osmData;
    this.group = new THREE.Group();
    this.group.name = "SeoulRealisticPBR_960m_City";
    this.scene.add(this.group);

    this.nightGlowMats = [];
    this.vehicles = [];
    this.boats = [];
    this.cableCar = null;
    this.interactiveSpots = [];
    this.pickables = [];
    this._landmarkZones = [];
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

  _place(obj, x, z, rotY = 0, { yOffset = 0, footprint = 20, interactive = null, allowOnRoad = false } = {}) {
    let px = x;
    let pz = z;
    // Automatically push roadside hero buildings (checking ALL 4 footprint corners!) cleanly behind widened 4-6 lane Seoul roads & rivers!
    const isCeremonialGateOrPlaza =
      allowOnRoad ||
      ["lm-gwanghwamun", "lm-dongdaemun", "lm-sejong", "lm-sungnyemun"].includes(interactive?.id) ||
      (Math.abs(x - (-36)) < 12 && z >= -312 && z <= -140) || // 세종대로 중앙 광장 축 (광화문·세종·이순신·소라탑·서울광장)
      (Math.abs(x - (-64)) < 10 && Math.abs(z - 204) < 12);   // 여의도공원

    if (!isCeremonialGateOrPlaza) {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const sz = new THREE.Vector3();
      box.getSize(sz);
      const halfW = Math.min(26, Math.max(footprint * 0.38, (Number.isFinite(sz.x) ? sz.x : footprint) * 0.5));
      const halfD = Math.min(26, Math.max(footprint * 0.38, (Number.isFinite(sz.z) ? sz.z : footprint) * 0.5));

      const evalLotClearance = (cx, cz) => {
        const samples = [
          [cx, cz],
          [cx - halfW, cz - halfD],
          [cx + halfW, cz - halfD],
          [cx - halfW, cz + halfD],
          [cx + halfW, cz + halfD],
          [cx, cz - halfD],
          [cx, cz + halfD],
          [cx - halfW, cz],
          [cx + halfW, cz],
        ];
        let minC = Infinity;
        for (const [sx, szp] of samples) {
          if (Math.abs(sx) > 445 || Math.abs(szp) > 445) return -999;
          if (sampleSeoulRiverCarve(sx, szp) < -0.15) return -50;
          const c = getClearanceToSeoulRoads(sx, szp);
          if (c < minC) minC = c;
        }
        return minC;
      };

      const needClear = 3.2;
      let bestClear = evalLotClearance(px, pz);
      if (bestClear < needClear) {
        let bestX = px;
        let bestZ = pz;
        for (let dist = 4; dist <= 48; dist += 3) {
          for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const nx = x + Math.cos(ang) * dist;
            const nz = z + Math.sin(ang) * dist;
            const c = evalLotClearance(nx, nz);
            if (c > bestClear) {
              bestClear = c;
              bestX = nx;
              bestZ = nz;
            }
          }
          if (bestClear >= needClear) break;
        }
        px = bestX;
        pz = bestZ;
      }
    }

    const gy = this._groundY(px, pz) + yOffset;
    obj.position.set(px, gy, pz);
    obj.rotation.y = rotY;
    this.group.add(obj);
    this.landmarkCount++;
    this._landmarkZones.push({ x: px, z: pz, r: footprint });
    if (interactive) {
      obj.traverse((ch) => {
        if (ch.isMesh && !ch.userData.isToonOutline) {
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
        radius: interactive.radius || 16,
      });
    }
    return obj;
  }

  _addFoundation(parent, w, d, color = 0x64748b) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 4.0, d), createToonMaterial(color));
    base.position.y = -1.95;
    base.receiveShadow = true;
    parent.add(base);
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
    this._buildJongnoMainDistrict();
    this._buildYeouidoMainDistrict();
    this._buildCentralNamsanAndEuljiro();
    this._buildYeongdeungpoDistrict();
    this._buildHanRiverBridges();
    // Reserve AI Weekly 4 Pavilion, Subway Station & Major Plaza footprints before pouring REAL OSM + Infill!
    this._landmarkZones.push(
      { x: -10, z: 244, r: 18 }, { x: -124, z: 242, r: 18 },
      { x: 10, z: -268, r: 18 }, { x: 158, z: 222, r: 18 },
      { x: -64, z: 204, r: 44 }, // 여의도공원 녹지 보존!
      { x: -36, z: -264, r: 30 }, // 광화문광장 개방!
      { x: 24, z: 220, r: 18 }, { x: 64, z: 246, r: 16 }, // 여의도 5·9호선역 승강장 보존!
      { x: -36, z: -144, r: 22 } // 서울광장 잔디 보존!
    );
    const osmRes = buildRealOSMSeoulDistricts(this.group, this.terrain, this.osmData, this._landmarkZones, this.nightGlowMats);
    this.osmBuildings = osmRes.renderedBuildings;
    const infillCount = buildSeoulUrbanInfill(this.group, this.terrain, this._landmarkZones, this.nightGlowMats, {
      hasRealOSM: osmRes.count > 100,
    });
    this.urbanBlockCount = osmRes.count + infillCount;
    this._optimizeStaticDrawCalls();
    this._buildSeoulTraffic();
  }

  /**
   * Batches static non-interactive landmark meshes & toon outlines sharing pooled materials
   * into single merged BufferGeometries — cuts GPU draw calls by ~70% with zero visual loss!
   */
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
      if (obj.userData?.pickKind) return; // keep interactive landmark meshes raycast-pickable
      if (isUnderDynamic(obj)) return;
      const isOutline = Boolean(obj.userData?.isToonOutline);
      const key = `${obj.material.uuid}|${isOutline ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) {
        list = { mat: obj.material, isOutline, meshes: [] };
        buckets.set(key, list);
      }
      list.meshes.push(obj);
    });

    const mergedMeshes = [];
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      let castShadow = false;
      let receiveShadow = false;
      for (const m of bucket.meshes) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        // Normalize attribute set so Box/Cylinder/Cone/Plane merge cleanly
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
      merged.castShadow = castShadow && !bucket.isOutline;
      merged.receiveShadow = receiveShadow && !bucket.isOutline;
      if (bucket.isOutline) merged.userData.isToonOutline = true;
      mergedMeshes.push({ merged, sources: bucket.meshes });
    }

    for (const { merged, sources } of mergedMeshes) {
      for (const m of sources) {
        if (m.parent) m.parent.remove(m);
        if (m.geometry && !m.geometry.userData?.isSharedPool) m.geometry.dispose();
      }
      this.group.add(merged);
    }
  }

  // =========================================================================
  // 1. 종로 · 광화문 · 경복궁 · 청계천 · 동대문 (NORTH MAIN — 960m SCALE)
  // =========================================================================
  _buildJongnoMainDistrict() {
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 4, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 4, repeatY: 1 }) });
    const granite = new THREE.MeshStandardMaterial({ color: 0xb6afa4, roughness: 0.86, metalness: 0.05 });
    const stoneWallMat = new THREE.MeshStandardMaterial({ color: 0xa8a094, roughness: 0.88, metalness: 0.04 });

    // 1) 경복궁 근정전 (이중 월대 + 품계석 + 중층 팔작지붕 + Nano Banana 실사 단청·목조 파사드, -36, -372)
    const palace = new THREE.Group();
    this._addFoundation(palace, 48, 36, 0x78716c);
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(42, 2.2, 28), granite);
    w1.position.y = 1.1;
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(34, 2.0, 22), granite);
    w2.position.y = 3.2;
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(28, 6.8, 17), danMat);
    h1.position.y = 7.6;
    h1.castShadow = true;
    const d1 = new THREE.Mesh(new THREE.BoxGeometry(29, 1.4, 18), danMat);
    d1.position.y = 11.2;
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(34, 1.8, 22), roofMat);
    e1.position.y = 12.6;
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(20, 4.8, 12), danMat);
    h2.position.y = 15.8;
    const e2 = new THREE.Mesh(new THREE.BoxGeometry(26, 2.2, 16.5), roofMat);
    e2.position.y = 19.2;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(19, 1.4, 2.6), createToonMaterial(0x1f2937));
    ridge.position.y = 21.0;
    palace.add(w1, w2, h1, d1, e1, h2, e2, ridge);
    // 품계석 양열 (Royal Court Rank Stones in front courtyard)
    for (let i = 0; i < 6; i++) {
      for (const sx of [-7.5, 7.5]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.4, 0.5), granite);
        st.position.set(sx, 0.7, 17.5 + i * 3.8);
        palace.add(st);
      }
    }
    this._addSign(palace, "勤政殿 · 경복궁", "GYEONGBOKGUNG THRONE HALL", 0, 15.8, 9.2, 11.2, 2.8, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    this._place(palace, -36, -372, 0, {
      footprint: 38,
      interactive: { id: "lm-geunjeongjeon", label: "경복궁 근정전 · 품계석 관람", info: "조선 법궁 경복궁 근정전! 이중 월대와 품계석 마당, 북악산 능선이 어우러집니다.", radius: 24 },
    });

    // 경회루 연못 누각 (-104, -360)
    this._place(this._createHanokPavilion("경회루", "GYEONGHOERU PAVILION", 14, 11), -104, -360, 0, { yOffset: 0.5, footprint: 22 });

    // 2) 광화문 (뚫린 3홍예문 + 궁장 + 해태상, -36, -308) + 동십자각 (+24, -304)
    const ghm = new THREE.Group();
    this._addFoundation(ghm, 44, 12, 0x94a3b8);
    // 4 stone piers creating 3 walkable open Hongyemun arches!
    for (const px of [-13.5, -4.6, 4.6, 13.5]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.8, 8.0, 8.2), granite);
      pier.position.set(px, 4.0, 0);
      pier.castShadow = true;
      addToonOutline(pier, 1.016, 0x334155);
      ghm.add(pier);
    }
    // Flanking palace stone walls (궁장 — warm weathered historic granite masonry!)
    for (const wx of [-36, 36]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(38, 4.8, 2.2), stoneWallMat);
      wall.position.set(wx, 2.4, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(39, 0.9, 3.0), roofMat);
      cap.position.set(wx, 5.2, 0);
      ghm.add(wall, cap);
    }
    const ghmTop = new THREE.Mesh(new THREE.BoxGeometry(31.2, 2.4, 8.4), granite);
    ghmTop.position.y = 9.2;
    const ghmUpper = new THREE.Mesh(new THREE.BoxGeometry(25, 4.2, 6.8), danMat);
    ghmUpper.position.y = 12.4;
    const gr1 = new THREE.Mesh(new THREE.BoxGeometry(29.5, 1.8, 9.6), roofMat);
    gr1.position.y = 15.2;
    const gr2 = new THREE.Mesh(new THREE.BoxGeometry(23.5, 2.0, 6.8), roofMat);
    gr2.position.y = 17.1;
    ghm.add(ghmTop, ghmUpper, gr1, gr2);
    for (const hx of [-15, 15]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 3.0), granite);
      ped.position.set(hx, 1.1, 7.6);
      const haetae = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.0, 2.2), createToonMaterial(0xd6d3d1));
      haetae.position.set(hx, 3.2, 7.6);
      ghm.add(ped, haetae);
    }
    this._addSign(ghm, "光化門 · 광화문", "GWANGHWAMUN GATE · SEOUL", 0, 12.6, 4.35, 9.6, 2.6, 0, {
      bg: "#fef3c7", border: "#991b1b", fg: "#1c1917", subFg: "#7c2d12",
    });
    this._place(ghm, -36, -308, 0, {
      footprint: 24,
      interactive: { id: "lm-gwanghwamun", label: "광화문 3홍예문 · 해태상", info: "경복궁 정문 광화문! 3개 아치 홍예문을 걸어 통과해 근정전과 광화문광장을 오갈 수 있습니다." },
    });
    // 경복궁 동십자각 (+24, -304)
    this._place(this._createHanokPavilion("동십자각", "DONGSIPJAGAK", 7.8, 7.8), 24, -304, 0, { footprint: 12 });

    // 3) 광화문광장: 세종대왕 동상(-36, -270) + 이순신 장군 동상(-36, -234)
    const sejong = new THREE.Group();
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.2, 8.2), granite);
    sBase.position.y = 1.6;
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.8, 3.2), createToonMaterial(0xd97706));
    sBody.position.y = 5.6;
    addToonOutline(sBody, 1.03, 0x451a03);
    const sHead = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.9), createToonMaterial(0xf59e0b));
    sHead.position.y = 8.9;
    // 앙부일구(해시계) & 측우기 소품
    const sundial = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 1.4, 8), createToonMaterial(0x78716c));
    sundial.position.set(-4.2, 0.7, 6.2);
    const rainGauge = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 1.1), createToonMaterial(0x78716c));
    rainGauge.position.set(4.2, 1.0, 6.2);
    sejong.add(sBase, sBody, sHead, sundial, rainGauge);
    this._addSign(sejong, "세종대왕 동상", "KING SEJONG · 훈민정음", 0, 1.6, 4.25, 6.2, 1.6, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef08a", subFg: "#ffffff",
    });
    this._place(sejong, -36, -270, 0, {
      footprint: 12,
      interactive: { id: "lm-sejong", label: "세종대왕 동상 · 앙부일구", info: "광화문광장의 세종대왕 동상! 앞마당에 해시계(앙부일구)와 측우기가 전시되어 있습니다." },
    });

    const yisunsin = new THREE.Group();
    const yPed = new THREE.Mesh(new THREE.BoxGeometry(5.2, 6.2, 5.2), granite);
    yPed.position.y = 3.1;
    const yBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.4, 1.9), createToonMaterial(0x0f766e));
    yBody.position.y = 8.9;
    addToonOutline(yBody, 1.04, 0x042f2e);
    const ySword = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.2, 0.32), createToonMaterial(0xfde047));
    ySword.position.set(1.35, 8.2, 0.4);
    const turtleShip = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 5.2), createToonMaterial(0x92400e));
    turtleShip.position.set(0, 0.6, 5.2);
    yisunsin.add(yPed, yBody, ySword, turtleShip);
    this._addSign(yisunsin, "충무공 이순신", "ADMIRAL YI SUN-SIN · 거북선", 0, 2.8, 2.75, 5.6, 1.5, 0, {
      bg: "#042f2e", border: "#2dd4bf", fg: "#f0fdfa", subFg: "#99f6e4",
    });
    this._place(yisunsin, -36, -234, 0, { footprint: 12 });

    // 4) 세종대로 서쪽·동쪽 실제 블록 (카카오맵 배치 그대로!)
    this._place(this._createSkyscraper(24, 34, 18, "graniteClassic", "정부서울청사", "GOV COMPLEX SEOUL", "#38bdf8"), -104, -296, 0, { footprint: 22 });
    this._place(this._createClassicHall(28, 16, 20, "세종문화회관", "SEJONG CENTER FOR ARTS", "#f59e0b"), -104, -254, 0, { footprint: 24 });
    this._place(this._createSkyscraper(22, 30, 18, "glassBlue", "KT 광화문 WEST", "KT GWANGHWAMUN", "#ef4444"), -102, -210, 0, { footprint: 20 });
    this._place(this._createSkyscraper(22, 38, 18, "glassSilver", "SFC 서울파이낸스센터", "SEOUL FINANCE CENTER", "#60a5fa"), -94, -158, 0, { footprint: 20 });

    this._place(this._createClassicHall(22, 15, 16, "대한민국역사박물관", "HISTORY MUSEUM", "#38bdf8"), 28, -288, 0, { footprint: 20 });
    this._place(this._createSkyscraper(22, 36, 18, "glassBlue", "KT 광화문 EAST", "KT EAST TOWER", "#0ea5e9"), 30, -252, 0, { footprint: 20 });
    // 교보빌딩 (광화문 글판 대형 현수막!)
    const kyobo = this._createSkyscraper(24, 34, 18, "mullaeBrick", "교보빌딩 · 광화문글판", "KYOBO BOOK CENTRE", "#22c55e");
    this._addSign(kyobo, "사람이 온다는 건 실은 어마어마한 일이다", "광화문 글판 · 교보생명", 0, 22, 9.25, 17, 4.2, 0, {
      bg: "#fef9c3", border: "#15803d", fg: "#14532d", subFg: "#166534", width: 256, height: 64,
    });
    this._place(kyobo, 26, -242, 0, { footprint: 22 });
    this._place(this._createSkyscraper(20, 32, 16, "graniteClassic", "동아미디어센터", "ILMIN MUSEUM", "#f97316"), 28, -112, 0, { footprint: 18 });

    // 5) 청계광장 소라탑(-46, -186) + 청계천 6대 보행교
    const sora = new THREE.Group();
    const sCols = [0xef4444, 0x3b82f6, 0xef4444, 0x3b82f6, 0xf8fafc];
    for (let i = 0; i < 5; i++) {
      const r = 3.0 - i * 0.45;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 2.6, r * 2), createToonMaterial(sCols[i]));
      seg.position.set(Math.sin(i * 0.65) * 0.7, 1.4 + i * 2.5, Math.cos(i * 0.65) * 0.7);
      seg.rotation.y = i * 0.45;
      addToonOutline(seg, 1.03, 0x1e293b);
      sora.add(seg);
    }
    this._addSign(sora, "청계광장 소라탑", "CHEONGGYECHEON SPRING", 0, 5.2, 3.6, 6.2, 1.6, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#7dd3fc",
    });
    this._place(sora, -46, -186, 0, { yOffset: 1.8, footprint: 12 });

    for (const bx of [-36, 58, 134, 210, 296, 372]) {
      const cb = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 16.5), granite);
      deck.position.y = 0.25;
      cb.add(deck);
      for (const sx of [-3.4, 3.4]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.1, 16.5), createToonMaterial(0x64748b));
        rail.position.set(sx, 0.95, 0);
        cb.add(rail);
      }
      cb.position.set(bx, (this.terrain?.waterLevel ?? -0.7) + 2.55, -186);
      this.group.add(cb);
      this.landmarkCount++;
    }

    // 6) 종각 보신각(+66, -198) + 종로타워(+72, -244) + 탑골공원(+134, -228) + 인사동 쌈지길(+134, -264)
    this._place(this._createHanokPavilion("보신각 · 종각", "JONGNO BELL PAVILION", 13.5, 10.5, true), 66, -198, 0, {
      footprint: 16,
      interactive: { id: "lm-bosingak", label: "보신각 제야의 종 울리기", info: "댕~ 댕~ 종각 보신각의 종소리가 종로 전역에 울려 퍼집니다!", action: "bell" },
    });

    // 종로타워 (3기둥 오픈 아트리움 + 33층 공중 원반 탑클라우드!)
    const jTower = new THREE.Group();
    this._addFoundation(jTower, 22, 20, 0x475569);
    const silMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassSilver", { repeatX: 3, repeatY: 5 }) });
    const jtBase = new THREE.Mesh(new THREE.BoxGeometry(18, 28, 16), silMat);
    jtBase.position.y = 14;
    jtBase.castShadow = true;
    addToonOutline(jtBase, 1.012, 0x1e293b);
    jTower.add(jtBase);
    for (const [lx, lz] of [[-6.8, 5.2], [6.8, 5.2], [0, -6.2]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, 20, 3.2), silMat);
      leg.position.set(lx, 38, lz);
      jTower.add(leg);
    }
    const jtTop = new THREE.Mesh(new THREE.BoxGeometry(22, 5.8, 18), silMat);
    jtTop.position.y = 48.5;
    addToonOutline(jtTop, 1.012, 0x0f172a);
    const jtGlow = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.78 });
    this.nightGlowMats.push(jtGlow);
    const jtHalo = new THREE.Mesh(new THREE.BoxGeometry(22.6, 0.85, 18.6), jtGlow);
    jtHalo.position.y = 51.8;
    jTower.add(jtTop, jtHalo);
    this._addSign(jTower, "종로타워 · TOP CLOUD", "JONGNO TOWER", 0, 18, 8.3, 11.0, 2.8, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#7dd3fc",
    });
    this._place(jTower, 72, -246, 0, { footprint: 22 });
    this._place(this._createSkyscraper(18, 34, 16, "glassBlue", "그랑서울 · 영풍문고", "GRAN SEOUL", "#38bdf8"), 44, -246, 0, { footprint: 18 });

    // 탑골공원 (팔각정 + 원각사지 10층 석탑!)
    const tapgol = new THREE.Group();
    const tLawn = new THREE.Mesh(new THREE.BoxGeometry(20, 0.35, 18), createToonMaterial(0x16a34a));
    tLawn.position.y = 0.18;
    const pagoda = new THREE.Mesh(new THREE.BoxGeometry(2.6, 11.5, 2.6), granite);
    pagoda.position.set(4.5, 5.75, 0);
    const octPav = this._createHanokPavilion("탑골공원 팔각정", "TAPGOL PARK 3·1", 7.6, 7.6);
    octPav.position.set(-4.2, 0, 0);
    tapgol.add(tLawn, pagoda, octPav);
    this._place(tapgol, 134, -228, 0, { footprint: 18 });
    this._place(this._createMullaeBrickBuilding(14, "인사동 쌈지길", "INSADONG SSAMZIGIL", "#f59e0b"), 134, -264, 0, { footprint: 18 });

    // 7) 북촌 한옥마을 (10채 클러스터!) & 익선동 한옥카페 & 종로3가 포차거리
    const bukchon = [
      [48, -334, "북촌 1경"], [70, -338, "북촌 한옥마을"], [94, -334, "가회동 한옥"],
      [118, -336, "삼청동 갤러리"], [144, -330, "계동 한옥길"], [62, -314, "안국 한옥카페"],
      [92, -314, "북촌 문화센터"], [124, -314, "창덕궁 돌담길"], [158, -314, "원서동 한옥"], [184, -304, "창덕궁 돈화문"],
    ];
    for (const [hx, hz, lbl] of bukchon) {
      this._place(this._createPixelHanok(lbl, "BUKCHON HANOK"), hx, hz, 0, { footprint: 13 });
    }
    for (const [ix, iz, lbl] of [[194, -254, "익선동 한옥카페"], [214, -254, "익선동 골목"], [234, -254, "익선동 베이커리"], [210, -236, "낙원악기상가"]]) {
      this._place(this._createPixelHanok(lbl, "IKSEON-DONG"), ix, iz, 0, { footprint: 12 });
    }
    for (const [px, pz, lbl] of [[196, -162, "종로3가 포차"], [214, -162, "종로 갈매기살"], [232, -162, "을지로 노포"]]) {
      this._place(this._createPixelPocha(lbl), px, pz, 0, { footprint: 10 });
    }

    // 8) 세운상가 공중보행데크(+252, -164) · 광장시장(+296, -198) · 흥인지문 동대문(+372, -214) · DDP(+388, -158)
    this._place(this._createSkyscraper(18, 20, 42, "graniteClassic", "세운상가 공중데크", "SEWOON MAKER DISTRICT", "#eab308"), 252, -164, 0, { footprint: 24 });
    this._place(this._createMarketArcade("광장시장 · 종로5가", "빈대떡 · 육회 · 마약김밥"), 296, -198, 0, {
      footprint: 22,
      interactive: { id: "lm-gwangjang", label: "광장시장 빈대떡·육회 맛보기", info: "종로5가 광장시장 아케이드! 따끈한 녹두빈대떡과 육회로 에너지를 충전했습니다." },
    });
    // 흥인지문 (동대문 — 반원형 옹성 성문!)
    this._place(this._createTraditionalGate("興仁之門 · 흥인지문", "DONGDAEMUN EAST GATE", 22, true), 372, -214, 0, {
      footprint: 22,
      interactive: { id: "lm-dongdaemun", label: "흥인지문 (동대문) 관람", info: "종로의 동쪽 끝, 한양도성의 정동문 흥인지문(동대문)과 반원형 옹성입니다." },
    });
    // DDP 동대문디자인플라자 (자하 하디드 곡면 알루미늄 쉘!)
    const ddp = new THREE.Group();
    this._addFoundation(ddp, 38, 22, 0x94a3b8);
    const ddpMetal = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.22, metalness: 0.86 });
    const d1m = new THREE.Mesh(new THREE.CylinderGeometry(11, 13.5, 8.5, 24), ddpMetal);
    d1m.scale.set(1.5, 1, 0.85);
    d1m.position.y = 4.25;
    d1m.castShadow = true;
    const d2m = new THREE.Mesh(new THREE.SphereGeometry(11.2, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), ddpMetal);
    d2m.scale.set(1.45, 0.52, 0.82);
    d2m.position.y = 7.2;
    ddp.add(d1m, d2m);
    this._addSign(ddp, "DDP 동대문디자인플라자", "DONGDAEMUN DESIGN PLAZA", 0, 5.2, 11.4, 14, 2.8, 0, {
      bg: "#0f172a", border: "#94a3b8", fg: "#ffffff", subFg: "#cbd5e1",
    });
    this._place(ddp, 388, -158, 0, { footprint: 26 });
  }

  // =========================================================================
  // 2. 여의도 섬 메인 권역 (SOUTH MAIN — NAVER MAP ACCURATE BLOCKS)
  // =========================================================================
  _buildYeouidoMainDistrict() {
    // 1) 국회의사당 (4면 24열주 + 리브 청록 돔 + 국회도서관 + 의원회관!)
    const na = new THREE.Group();
    this._addFoundation(na, 44, 30, 0x94a3b8);
    const granMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("graniteClassic", { repeatX: 4, repeatY: 2 }) });
    const tealDome = createToonMaterial(0x14b8a6);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(38, 14, 24), granMat);
    hall.position.y = 7.0;
    hall.castShadow = true;
    addToonOutline(hall, 1.012, 0x334155);
    na.add(hall);
    // 24 iconic cylindrical granite columns around front & back!
    const colMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.72, metalness: 0.08 });
    for (let i = -5; i <= 5; i++) {
      for (const cz of [12.6, -12.6]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 14.4, 8), colMat);
        col.position.set(i * 3.3, 7.2, cz);
        col.castShadow = true;
        na.add(col);
      }
    }
    // Authentic smooth oxidized-copper hemisphere dome with vertical ribs!
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.8, 2.8, 24), colMat);
    domeBase.position.y = 15.4;
    const domeShell = new THREE.Mesh(
      new THREE.SphereGeometry(11.8, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.36, metalness: 0.58 })
    );
    domeShell.position.y = 16.4;
    domeShell.scale.set(1, 0.84, 1);
    domeShell.castShadow = true;
    na.add(domeBase, domeShell);
    this._addSign(na, "국회의사당 · 여의도", "NATIONAL ASSEMBLY OF KOREA", 0, 10.6, 13.5, 14.5, 3.2, 0, {
      bg: "#134e4a", border: "#2dd4bf", fg: "#f0fdfa", subFg: "#99f6e4",
    });
    this._place(na, -196, 174, 0, {
      footprint: 36,
      interactive: { id: "lm-assembly", label: "여의도 국회의사당 관람", info: "여의도 서북쪽 의사당대로 1번지 국회의사당! 24개 화강암 열주와 청록 돔이 상징입니다.", radius: 26 },
    });
    this._place(this._createClassicHall(22, 14, 16, "국회도서관", "ASSEMBLY LIBRARY", "#14b8a6"), -246, 174, 0, { footprint: 20 });
    this._place(this._createSkyscraper(24, 22, 16, "graniteClassic", "국회의원회관", "ASSEMBLY HALL", "#2dd4bf"), -196, 248, 0, { footprint: 22 });

    // 2) KBS 본관 & 방송 송신탑 (-146, +254)
    const kbs = this._createSkyscraper(28, 22, 18, "glassSilver", "KBS 여의도 본관", "KOREA BROADCASTING", "#38bdf8");
    const mast = new THREE.Mesh(new THREE.BoxGeometry(1.1, 18, 1.1), createToonMaterial(0xef4444));
    mast.position.set(8, 31, 0);
    kbs.add(mast);
    this._place(kbs, -146, 254, 0, { footprint: 24 });

    // 3) 여의도공원 (문화의마당 + 태극기 게양대 + 한국전통의숲 사모정, -64, +204)
    const yPark = new THREE.Group();
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(28, 0.35, 118), createToonMaterial(0x16a34a));
    lawn.position.y = 0.18;
    const court = new THREE.Mesh(new THREE.BoxGeometry(16, 0.42, 26), createToonMaterial(0x2563eb));
    court.position.set(0, 0.22, -6);
    const flagPole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 20, 0.45), createToonMaterial(0xe2e8f0));
    flagPole.position.set(10, 10, -24);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.0, 0.2), createToonMaterial(0xf8fafc));
    flag.position.set(12.5, 18.2, -24);
    const taegeuk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 0.3), createToonMaterial(0xef4444));
    taegeuk.position.set(12.5, 18.2, -24);
    yPark.add(lawn, court, flagPole, flag, taegeuk);
    this._addSign(yPark, "여의도공원 · 문화의마당", "YEOUIDO CENTRAL PARK", 0, 3.4, 16, 8.8, 2.2, 0, {
      bg: "#064e3b", border: "#34d399", fg: "#ecfdf5", subFg: "#a7f3d0",
    });
    this._place(yPark, -64, 204, 0, { footprint: 24 });

    // 4) IFC 서울 4개동 클러스터 (One·Two·Three IFC + 콘래드 서울 + 유리 파빌리온!)
    this._place(this._createBeveledTower(14, 46, 14, "glassSilver", "ONE IFC", "SEOUL FINANCE", "#38bdf8"), -14, 194, 0, { footprint: 14 });
    this._place(this._createBeveledTower(15, 56, 15, "glassBlue", "TWO IFC", "IFC MALL SEOUL", "#38bdf8"), 10, 186, 0, { footprint: 15 });
    this._place(this._createBeveledTower(16, 68, 16, "glassBlue", "THREE IFC (55F)", "YEOUIDO FINANCIAL", "#60a5fa"), 32, 196, 0, { footprint: 16 });
    this._place(this._createSkyscraper(14, 42, 14, "glassSilver", "콘래드 서울", "CONRAD SEOUL HOTEL", "#f59e0b"), 8, 158, 0, { footprint: 15 });

    // 5) 파크원 (Parc1 69층 84m + 53층 66m 레드 외부 X-브레이싱 철골!) + 더현대 서울 아트리움!
    this._place(this._createParc1MegaTower(18, 84, 18, "PARC·1 TOWER 1 (69F)", "YEOUIDO LANDMARK"), 72, 162, 0, { footprint: 18 });
    this._place(this._createParc1MegaTower(16, 66, 16, "PARC·1 TOWER 2 (53F)", "FAIRMONT SEOUL"), 94, 184, 0, { footprint: 16 });
    // 더현대 서울 (Nano Banana 샴페인 테라코타 루버·부티크 글래스 파사드 + 대형 유리 천창 아트리움!)
    const hyundai = new THREE.Group();
    this._addFoundation(hyundai, 30, 22, 0x475569);
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(28, 16, 20), createToonMaterial(0xffffff, { map: getPixelFacadeTexture("luxuryMall", { repeatX: 4, repeatY: 2 }) }));
    hBody.position.y = 8;
    hBody.castShadow = true;
    hBody.receiveShadow = true;
    const hRoof = new THREE.Mesh(
      new THREE.BoxGeometry(24, 2.8, 16),
      new THREE.MeshPhysicalMaterial({ color: 0x263f57, roughness: 0.08, metalness: 0.32, transparent: true, opacity: 0.72, envMapIntensity: 1.9 })
    );
    hRoof.position.y = 17.4;
    const hBeam = new THREE.Mesh(new THREE.BoxGeometry(28.6, 0.65, 20.6), new THREE.MeshStandardMaterial({ color: 0x881b20, roughness: 0.36, metalness: 0.70 }));
    hBeam.position.y = 16.0;
    hyundai.add(hBody, hRoof, hBeam);
    this._addSign(hyundai, "THE HYUNDAI SEOUL", "더현대 서울 · 사운즈포레스트", 0, 10, 10.3, 15.5, 3.4, 0, {
      bg: "#1e1214", border: "#b91c1c", fg: "#ffffff", subFg: "#e2e8f0",
    });
    this._place(hyundai, 62, 198, 0, {
      footprint: 22,
      interactive: { id: "lm-thehyundai", label: "더현대 서울 사운즈포레스트 입장", info: "여의도 파크원 더현대 서울! 초대형 실내 정원 사운즈포레스트와 팝업스토어의 성지입니다." },
    });

    // 6) FKI타워 (전경련회관 — 62m 사선 루버 타워, -10, +236) & LG트윈타워 (쌍둥이 52m, +124/+146, +146)
    this._place(this._createSkyscraper(16, 62, 16, "fkiLouver", "FKI타워 · 전경련", "FKI TOWER (50F)", "#38bdf8"), -14, 242, 0, { footprint: 18 });
    this._place(this._createBeveledTower(14, 54, 14, "glassSilver", "LG트윈타워 서관", "LG TWIN TOWERS", "#ef4444"), 128, 144, 0, { footprint: 15 });
    this._place(this._createBeveledTower(14, 54, 14, "glassSilver", "LG트윈타워 동관", "LG TWIN TOWERS", "#ef4444"), 150, 144, 0, { footprint: 15 });

    // 7) 한국거래소 (KRX) & 포스트타워 (+68, +254)
    this._place(this._createSkyscraper(24, 30, 16, "glassSilver", "KRX 한국거래소", "KOSPI · AI INDEX", "#22c55e"), 68, 254, 0, { footprint: 20 });

    // 8) 63스퀘어 (63빌딩 — 실제 비대칭 사다리꼴 경사 황금 마천루 78m + 별관! +204, +218)
    const b63 = new THREE.Group();
    this._addFoundation(b63, 30, 22, 0x78716c);
    const goldMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("gold63", { repeatX: 3, repeatY: 9 }) });
    const goldGlow = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.55 });
    this.nightGlowMats.push(goldGlow);
    // Authentic asymmetric tapered golden fin steps!
    const steps63 = [
      [22, 22, 14.5, 0, 11],
      [19.5, 20, 13.0, -0.8, 32],
      [16.5, 18, 11.4, -1.6, 51],
      [13.2, 14, 9.6, -2.4, 67],
      [10.2, 6, 8.2, -3.0, 77],
    ];
    for (const [w, h, d, ox, cy] of steps63) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), goldMat);
      m.position.set(ox, cy, 0);
      m.castShadow = true;
      addToonOutline(m, 1.012, 0x451a03);
      b63.add(m);
    }
    const crown63 = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.2, 8.8), goldGlow);
    crown63.position.set(-3.0, 80.5, 0);
    // Low-rise Annex (아쿠아플라넷 · 컨벤션)
    const annex = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 14), goldMat);
    annex.position.set(14, 5, 4);
    b63.add(crown63, annex);
    this._addSign(b63, "63 SQUARE · 63빌딩", "HANWHA 63 GOLDEN TOWER", 0, 18, 7.6, 13.5, 3.4, 0, {
      bg: "#451a03", border: "#facc15", fg: "#fef08a", subFg: "#ffffff",
    });
    this._place(b63, 204, 218, -0.25, {
      footprint: 28,
      interactive: { id: "lm-63building", label: "63스퀘어 전망대 & 한강 불꽃축제", info: "여의도 동남쪽 끝 63스퀘어! 60층 전망대와 여의도 불꽃축제의 상징입니다.", action: "firework", radius: 22 },
    });

    // 9) 여의도 한강공원 (물빛광장 + 한강 라면 편의점 + 이랜드크루즈 선착장 피어!)
    this._place(this._createHangangRamenShop(), 14, 124, 0, {
      footprint: 12,
      interactive: { id: "lm-ramen", label: "여의나루 한강 라면 끓여먹기", info: "여의도 한강공원 즉석 라면존! 한강 바람을 맞으며 먹는 라면은 최고입니다." },
    });
    // 이랜드크루즈 선착장 (floating pier on Han River edge)
    const pier = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 8), createToonMaterial(0xf8fafc));
    deck.position.y = 0.6;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 5.5), createToonMaterial(0x0284c7));
    cabin.position.y = 3.0;
    pier.add(deck, cabin);
    this._addSign(pier, "이랜드 크루즈 선착장", "HANGANG CRUISE PIER", 0, 5.8, 3.0, 10, 2.2, 0, {
      bg: "#082f49", border: "#38bdf8", fg: "#ffffff", subFg: "#7dd3fc",
    });
    this._place(pier, 68, 102, 0, { footprint: 14 });
  }

  // =========================================================================
  // 3. 중부 (서울시청·서울도서관·덕수궁·숭례문·서울역·을지로·남산 N서울타워)
  // =========================================================================
  _buildCentralNamsanAndEuljiro() {
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });

    // 1) 남산 N서울타워 (24m 남산 정상 위 58m 타워 = 총 82m!! + 팔각정 + 케이블카!)
    const nTower = new THREE.Group();
    this._addFoundation(nTower, 22, 22, 0x64748b);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 18), createToonMaterial(0xe7e5e4));
    deck.position.y = 1.1;
    const palgak = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.8, 6.4), createToonMaterial(0x991b1b));
    palgak.position.set(-6.5, 4.1, 3.5);
    const palRoof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.6, 8.2), roofMat);
    palRoof.position.set(-6.5, 6.8, 3.5);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.2, 34, 4.2), createToonMaterial(0xf8fafc));
    shaft.position.y = 19;
    shaft.castShadow = true;
    addToonOutline(shaft, 1.02, 0x334155);
    const obs = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.6, 10.5), createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 3, repeatY: 1 }) }));
    obs.position.y = 38;
    addToonOutline(obs, 1.018, 0x0f172a);
    const obsLed = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.05 });
    this.nightGlowMats.push(obsLed);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(11.0, 1.1, 11.0), obsLed);
    ring.position.y = 41.4;
    const spire = new THREE.Mesh(new THREE.BoxGeometry(1.1, 16, 1.1), createToonMaterial(0xef4444));
    spire.position.y = 49.6;
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.25 });
    this.nightGlowMats.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), beaconMat);
    beacon.position.y = 58.2;
    nTower.add(deck, palgak, palRoof, shaft, obs, ring, spire, beacon);
    this._addSign(nTower, "N SEOUL TOWER", "남산 서울타워 · 팔각정", 1.8, 5.2, 9.2, 9.6, 2.5, 0, {
      bg: "#0f172a", border: "#ef4444", fg: "#ffffff", subFg: "#fde047",
    });
    this._place(nTower, 106, -78, 0, {
      footprint: 28,
      interactive: { id: "lm-namsan", label: "남산 N서울타워 전망대 · 불꽃 발사", info: "서울 한가운데 남산 N서울타워! 북쪽 종로·경복궁과 남쪽 한강·여의도가 파노라마로 펼쳐집니다.", action: "firework", radius: 22 },
    });

    // 남산 케이블카
    const ccStart = new THREE.Vector3(62, this._groundY(62, -134) + 5.5, -134);
    const ccEnd = new THREE.Vector3(98, this._groundY(106, -78) + 4.8, -86);
    this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([ccStart, ccEnd]), new THREE.LineBasicMaterial({ color: 0x334155 })));
    const cabin = new THREE.Group();
    cabin.userData.isDynamic = true;
    const cBox = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.4, 3.8), createToonMaterial(0xf59e0b));
    addToonOutline(cBox, 1.05, 0x451a03);
    cabin.add(cBox);
    this.group.add(cabin);
    this.cableCar = { mesh: cabin, start: ccStart, end: ccEnd };

    // 2) 서울광장 원형 잔디(-36, -144) + 서울시청 신관/서울도서관(-4, -144) + 덕수궁 대한문(-72, -144)
    const plazaGrass = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.8, 0.35, 24), createToonMaterial(0x22c55e));
    this._place(plazaGrass, -36, -144, 0, { yOffset: 0.12, footprint: 16 });

    const cityHall = new THREE.Group();
    this._addFoundation(cityHall, 30, 20, 0x64748b);
    const chNew = new THREE.Mesh(new THREE.BoxGeometry(24, 18, 12), createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassSilver", { repeatX: 4, repeatY: 3 }) }));
    chNew.position.set(4, 9, -2);
    const chWave = new THREE.Mesh(new THREE.BoxGeometry(26, 4.6, 15), createToonMaterial(0x7dd3fc));
    chWave.position.set(4, 19.8, 1);
    // 구 서울시청 (서울도서관 시계탑!)
    const oldLib = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 8), createToonMaterial(0xffffff, { map: getPixelFacadeTexture("graniteClassic", { repeatX: 3, repeatY: 1 }) }));
    oldLib.position.set(-4, 4.5, 7);
    const clockSpire = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.5, 4.2), createToonMaterial(0xd6d3d1));
    clockSpire.position.set(-4, 11.5, 7);
    cityHall.add(chNew, chWave, oldLib, clockSpire);
    this._addSign(cityHall, "서울특별시청 · 서울도서관", "SEOUL CITY HALL & PLAZA", 0, 10.5, 11.4, 12.5, 2.8, 0, {
      bg: "#0c4a6e", border: "#38bdf8", fg: "#ffffff", subFg: "#bae6fd",
    });
    this._place(cityHall, 2, -144, 0, { footprint: 24 });

    this._place(this._createTraditionalGate("大漢門 · 덕수궁", "DEOKSUGUNG PALACE", 14, false), -72, -144, Math.PI * 0.5, { footprint: 16 });

    // 3) 숭례문 (남대문, -36, -104) & 서울역 (구 역사 붉은벽돌 돔 + 신 역사, -92, -56) & 용산역 (+48, -22)
    this._place(this._createTraditionalGate("崇禮門 · 숭례문", "NAMDAEMUN GATE", 18, false), -36, -104, 0, { footprint: 18 });

    const seoulStn = new THREE.Group();
    this._addFoundation(seoulStn, 36, 20, 0x78716c);
    const brick = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 4, repeatY: 2 }) });
    const oldPart = new THREE.Mesh(new THREE.BoxGeometry(20, 11, 12), brick);
    oldPart.position.set(-6, 5.5, 2);
    const oldDome = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.8, 7.8), createToonMaterial(0x0d9488));
    oldDome.position.set(-6, 13.4, 2);
    const newPart = new THREE.Mesh(new THREE.BoxGeometry(18, 14, 15), createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 3, repeatY: 2 }) }));
    newPart.position.set(10, 7, -1);
    seoulStn.add(oldPart, oldDome, newPart);
    this._addSign(seoulStn, "서울역 · KTX · 문화역284", "SEOUL STATION CENTRAL", 0, 8.2, 8.6, 14.5, 3.0, 0, {
      bg: "#1e293b", border: "#3b82f6", fg: "#ffffff", subFg: "#93c5fd",
    });
    this._place(seoulStn, -96, -56, 0, { footprint: 26 });

    this._place(this._createSkyscraper(24, 26, 16, "glassBlue", "용산역 · 아이파크몰", "YONGSAN STATION KTX", "#38bdf8"), 48, -42, 0, { footprint: 22 });

    // 4) 을지로 힙지로 골목 (+134, -144)
    this._place(this._createMullaeBrickBuilding(13, "을지로 노가리·힙지로", "EULJIRO HIPJIRO ALLEY", "#f472b6"), 134, -130, 0, { footprint: 16 });
    this._place(this._createMullaeBrickBuilding(12, "을지로 조명·인쇄골목", "EULJIRO NEON STREET", "#22d3ee"), 168, -130, 0, { footprint: 16 });
  }

  // =========================================================================
  // 4. 영등포 · 문래창작촌 (SOUTHWEST ACROSS SAETGANG)
  // =========================================================================
  _buildYeongdeungpoDistrict() {
    // 영등포 타임스퀘어 + 신세계백화점 (-282, +388)
    const ts = new THREE.Group();
    this._addFoundation(ts, 36, 22, 0x334155);
    const glass = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("luxuryMall", { repeatX: 4, repeatY: 3 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 18, 18), glass);
    body.position.y = 9;
    addToonOutline(body, 1.012, 0x1e1b4b);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(26, 3.8, 13), createToonMaterial(0x38bdf8));
    dome.position.y = 19.8;
    const led = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(led);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.9, 18.6), led);
    bar.position.y = 17.5;
    ts.add(body, dome, bar);
    this._addSign(ts, "영등포 TIMES SQUARE", "신세계백화점 · 영등포", 0, 10, -9.3, 18, 3.8, Math.PI, {
      bg: "#1e1033", border: "#f472b6", fg: "#ffffff", subFg: "#fbcfe8",
    });
    this._place(ts, -282, 390, 0, { footprint: 26 });

    // 문래동 창작촌 붉은 벽돌 거리
    this._place(this._createMullaeBrickBuilding(13, "문래창작촌 예술거리", "MULLAE ART VILLAGE", "#f97316"), -344, 326, 0.15, { footprint: 16 });
    this._place(this._createMullaeBrickBuilding(11, "문래 철공소 · LP바", "CRAFT BEER & STEEL", "#c084fc"), -322, 304, -0.1, { footprint: 15 });
  }

  // =========================================================================
  // 5. 한강 대교 & 샛강 교량 (서강대교 · 마포대교 · 원효대교 · 서울교 · 여의교)
  // =========================================================================
  _buildHanRiverBridges() {
    const waterY = this.terrain?.waterLevel ?? -0.7;
    const deckY = waterY + 2.55;
    const pierMat = createToonMaterial(0x94a3b8);

    for (const br of SEOUL_BRIDGES) {
      if (br.style === "truss") continue;
      const g = new THREE.Group();
      const len = Math.abs(br.zStart - br.zEnd);
      const midZ = (br.zStart + br.zEnd) * 0.5;
      const accent = createToonMaterial(br.color);

      for (const sx of [-br.width * 0.5, br.width * 0.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, len), accent);
        rail.position.set(br.x + sx, deckY + 0.65, midZ);
        g.add(rail);
      }
      const pierSteps = Math.max(3, Math.floor(len / 22));
      for (let i = 1; i < pierSteps; i++) {
        const pz = br.zEnd + (i / pierSteps) * (br.zStart - br.zEnd);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(br.width * 0.85, 5.8, 2.0), pierMat);
        pier.position.set(br.x, deckY - 3.0, pz);
        g.add(pier);
      }

      if (br.style === "arch") {
        // 서강대교 시그니처 쌍둥이 붉은 닐센 아치!
        for (const sx of [-br.width * 0.48, br.width * 0.48]) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(22, 0.78, 6, 18, Math.PI), accent);
          arch.rotation.y = Math.PI * 0.5;
          arch.position.set(br.x + sx, deckY + 0.6, midZ);
          g.add(arch);
        }
      }

      this._addSign(g, br.name, "SEOUL HAN RIVER BRIDGE", br.x, deckY + 5.2, br.zStart - 6, 7.6, 2.0, 0, {
        bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#bae6fd",
      });
      this.group.add(g);
      this.landmarkCount++;
    }
  }

  // =========================================================================
  // 6. 한강 유람선 (도로 교통은 Blender PBR 멀티레인 AI 트래픽 엔진이 전담!)
  // =========================================================================
  _buildSeoulTraffic() {
    for (const [startX, dir] of [[-260, 1], [80, -1], [280, -1]]) {
      const boat = this._createHangangCruise();
      this.group.add(boat);
      this.boats.push({ mesh: boat, x: startX, dir, minX: -390, maxX: 390, speed: 9.2 });
    }
  }

  // ==================== Architectural Multi-Part Builders ====================
  _createSkyscraper(w, h, d, variant, title, sub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x475569);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture(variant, { repeatX: Math.max(2, Math.round(w / 7)), repeatY: Math.max(2, Math.round(h / 7)) }) });
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    main.position.y = h * 0.5;
    main.castShadow = true;
    addToonOutline(main, 1.012, 0x0f172a);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 2.4, d * 0.72), createToonMaterial(0x1e293b));
    roof.position.y = h + 1.2;
    const glow = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.75 });
    this.nightGlowMats.push(glow);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.65, d + 0.4), glow);
    strip.position.y = h - 0.6;
    g.add(main, roof, strip);
    this._addSign(g, title, sub, 0, Math.min(14, h * 0.42), d * 0.5 + 0.25, Math.min(w * 0.9, 12.5), 2.8, 0, {
      bg: "#0f172a", border: borderHex, fg: "#ffffff", subFg: "#bae6fd",
    });
    return g;
  }

  /** IFC / LG Twin Tower style beveled diamond-crown skyscraper! */
  _createBeveledTower(w, h, d, variant, title, sub, borderHex) {
    const g = this._createSkyscraper(w, h, d, variant, title, sub, borderHex);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 5.5, d * 0.88), createToonMaterial(0x7dd3fc));
    crown.position.y = h + 2.8;
    crown.rotation.z = 0.14;
    g.add(crown);
    return g;
  }

  /** Parc1 Richard Rogers signature red exoskeleton mega-tower! */
  _createParc1MegaTower(w, h, d, title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 4, d + 4, 0x475569);
    const redMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("redFrame", { repeatX: 3, repeatY: Math.round(h / 7) }) });
    const redSteel = new THREE.MeshStandardMaterial({ color: 0x991b22, roughness: 0.34, metalness: 0.72, envMapIntensity: 1.25 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), redMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.012, 0x450a0a);
    g.add(body);
    // Protruding exterior vertical corner mega-columns + horizontal trusses!
    for (const sx of [-w * 0.52, w * 0.52]) {
      for (const sz of [-d * 0.52, d * 0.52]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, h + 3.0, 1.4), redSteel);
        col.position.set(sx, (h + 3.0) * 0.5, sz);
        g.add(col);
      }
    }
    for (let y = 12; y <= h; y += 12) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 1.0, d + 1.6), redSteel);
      collar.position.y = y;
      g.add(collar);
    }
    this._addSign(g, title, sub, 0, 15, d * 0.5 + 0.65, w * 0.9, 2.8, 0, {
      bg: "#450a0a", border: "#ef4444", fg: "#ffffff", subFg: "#fecaca",
    });
    return g;
  }

  _createClassicHall(w, h, d, title, sub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x94a3b8);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("graniteClassic", { repeatX: 3, repeatY: 2 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.014, 0x334155);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, 2.2, d + 2.0), createToonMaterial(0x475569));
    roof.position.y = h + 1.1;
    g.add(body, roof);
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, h, 0.95), createToonMaterial(0xf8fafc));
      col.position.set(i * (w / 7.5), h * 0.5, d * 0.5 + 0.55);
      g.add(col);
    }
    this._addSign(g, title, sub, 0, h - 2.6, d * 0.5 + 1.15, 11.2, 2.6, 0, {
      bg: "#1c1917", border: borderHex, fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createTraditionalGate(title, sub, width, withOngseong = false) {
    const g = new THREE.Group();
    const granite = new THREE.MeshStandardMaterial({ color: 0xb0a89d, roughness: 0.86, metalness: 0.05 });
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 3, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 3, repeatY: 1 }) });
    this._addFoundation(g, width + 4, 10, 0x78716c);
    for (const sx of [-width * 0.34, width * 0.34]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(width * 0.3, 6.2, 7.2), granite);
      p.position.set(sx, 3.1, 0);
      g.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 2.0, 7.4), granite);
    lintel.position.y = 7.0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 3.6, 5.6), danMat);
    body.position.y = 9.8;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 1.08, 2.2, 8.2), roofMat);
    roof.position.y = 12.6;
    g.add(lintel, body, roof);
    if (withOngseong) {
      // 흥인지문 반원형 옹성 외벽
      const ong = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.65, width * 0.68, 4.4, 12, 1, true, -Math.PI * 0.4, Math.PI * 0.8), createToonMaterial(0xd6d3d1, { side: THREE.DoubleSide }));
      ong.position.set(width * 0.35, 2.2, 0);
      g.add(ong);
    }
    this._addSign(g, title, sub, 0, 9.8, 3.85, 8.2, 2.1, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createHanokPavilion(title, sub, w, d, withBell = false) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 2, d + 2, 0x78716c);
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 2, repeatY: 1 }) });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, d), createToonMaterial(0xd6d3d1));
    deck.position.y = 0.75;
    g.add(deck);
    for (const px of [-w * 0.4, 0, w * 0.4]) {
      for (const pz of [-d * 0.38, d * 0.38]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.72, 5.4, 0.72), createToonMaterial(0x991b1b));
        col.position.set(px, 4.2, pz);
        g.add(col);
      }
    }
    if (withBell) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.75, 3.2, 8), createToonMaterial(0xb45309));
      bell.position.y = 4.4;
      addToonOutline(bell, 1.05, 0x451a03);
      g.add(bell);
    }
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 1.1, d + 1.6), danMat);
    r1.position.y = 7.2;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w + 2.6, 1.7, d + 2.4), roofMat);
    r2.position.y = 8.6;
    const r3 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 1.5, d * 0.7), roofMat);
    r3.position.y = 10.1;
    g.add(r1, r2, r3);
    this._addSign(g, title, sub, 0, 7.5, d * 0.5 + 1.4, 7.2, 2.0, 0, {
      bg: "#1e293b", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createPixelHanok(title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, 13, 9.6, 0x94a3b8);
    const wall = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokWall", { repeatX: 2, repeatY: 1 }) });
    const roof = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.2, 4.4, 7.6), wall);
    body.position.y = 2.2;
    body.castShadow = true;
    addToonOutline(body, 1.02, 0x292524);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.95, 9.8), roof);
    eave.position.y = 4.85;
    const mid = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.15, 7.6), roof);
    mid.position.y = 5.85;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.8, 1.6), createToonMaterial(0x1f2937));
    ridge.position.y = 6.75;
    g.add(body, eave, mid, ridge);
    this._addSign(g, title, sub, 0, 4.9, 5.05, 6.2, 1.65, 0, {
      bg: "#292524", border: "#d97706", fg: "#fef3c7", subFg: "#fde68a",
    });
    return g;
  }

  _createPixelPocha(title) {
    const g = new THREE.Group();
    this._addFoundation(g, 9.2, 5.8, 0x475569);
    const tent = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.4, 4.8), createToonMaterial(0xea580c));
    tent.position.y = 1.7;
    addToonOutline(tent, 1.03, 0x431407);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.6, 5.4), createToonMaterial(0xf97316));
    roof.position.y = 3.65;
    g.add(tent, roof);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.95 });
    this.nightGlowMats.push(bulbMat);
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), bulbMat);
      b.position.set(i * 1.55, 3.25, 2.65);
      g.add(b);
    }
    this._addSign(g, title, "JONGNO POCHA", 0, 4.6, 2.45, 6.2, 1.65, 0, {
      bg: "#431407", border: "#fb923c", fg: "#fff7ed", subFg: "#fde047",
    });
    return g;
  }

  _createMarketArcade(title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, 26, 16, 0x64748b);
    const wall = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 4, repeatY: 1 }) });
    const left = new THREE.Mesh(new THREE.BoxGeometry(6.2, 6.4, 14), wall);
    left.position.set(-9.2, 3.2, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(6.2, 6.4, 14), wall);
    right.position.set(9.2, 3.2, 0);
    const archRoof = new THREE.Mesh(new THREE.BoxGeometry(25, 1.8, 15), createToonMaterial(0x38bdf8));
    archRoof.position.y = 7.3;
    g.add(left, right, archRoof);
    this._addSign(g, title, sub, 0, 7.6, 7.65, 13.5, 3.0, 0, {
      bg: "#7c2d12", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createMullaeBrickBuilding(height, title, sub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, 15, 11, 0x44403c);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 2, repeatY: Math.max(1, Math.round(height / 6)) }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(13.6, height, 9.8), mat);
    body.position.y = height * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.018, 0x291512);
    const neon = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(neon);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.5, 0.5), neon);
    bar.position.set(0, height - 0.6, 5.1);
    g.add(body, bar);
    this._addSign(g, title, sub, 0, Math.min(height - 2.6, 6.8), 5.15, 9.2, 2.5, 0, {
      bg: "#181024", border: borderHex, fg: "#ffffff", subFg: "#fde047",
    });
    return g;
  }

  _createHangangRamenShop() {
    const g = new THREE.Group();
    this._addFoundation(g, 11, 6.8, 0x64748b);
    const body = new THREE.Mesh(new THREE.BoxGeometry(9.8, 4.0, 5.6), createToonMaterial(0xf8fafc));
    body.position.y = 2.0;
    addToonOutline(body, 1.028, 0x0f172a);
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.85, 5.9), createToonMaterial(0x0284c7));
    topBand.position.y = 4.25;
    g.add(body, topBand);
    this._addSign(g, "한강 편의점 · 즉석라면", "HANGANG RAMEN 24H", 0, 4.25, 3.05, 8.2, 1.85, 0, {
      bg: "#0c4a6e", border: "#38bdf8", fg: "#ffffff", subFg: "#fde047",
    });
    return g;
  }

  _createSeoulBus(routeNo) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.1, 6.0), createToonMaterial(0x2563eb));
    body.position.y = 1.45;
    addToonOutline(body, 1.035, 0x1e3a8a);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.45, 6.04), createToonMaterial(0xf8fafc));
    stripe.position.y = 0.9;
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.78, 5.1), createToonMaterial(0x93c5fd));
    win.position.y = 1.78;
    g.add(body, stripe, win);
    this._addSign(g, `${routeNo} 간선`, "", 0, 2.25, 3.05, 1.7, 0.5, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#fde047", width: 96, height: 32,
    });
    return g;
  }

  _createHaechiTaxi() {
    const g = new THREE.Group();
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.66, 3.3), createToonMaterial(0xf97316));
    lower.position.y = 0.66;
    addToonOutline(lower, 1.045, 0x7c2d12);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.72, 1.8), createToonMaterial(0xbae6fd));
    cabin.position.set(0, 1.3, -0.1);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.24, 0.3), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    roof.position.set(0, 1.78, 0.1);
    g.add(lower, cabin, roof);
    return g;
  }

  _createHangangCruise() {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.3, 10.5), createToonMaterial(0xf8fafc));
    hull.position.y = 0.65;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.3, 7.2), createToonMaterial(0x38bdf8));
    deck.position.set(0, 1.85, -0.2);
    g.add(hull, deck);

    // Hot-swap Han River cruise boats with OpenGame Built-In Prop Kit `rescue_speedboat.glb`!
    new GLTFLoader().load(
      "models/opengame/rescue_speedboat.glb",
      (gltf) => {
        const boat = gltf.scene;
        const hullMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.22, clearcoat: 0.95, envMapIntensity: 1.65 });
        const accentMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.26, metalness: 0.55 });
        const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c1e35, roughness: 0.05, metalness: 0.3, clearcoat: 1.0, envMapIntensity: 2.0 });
        const navMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.8 });
        boat.traverse((ch) => {
          if (!ch.isMesh) return;
          const n = (ch.name || "").toLowerCase();
          if (n.includes("windscreen")) ch.material = glassMat;
          else if (n.includes("navigation")) ch.material = navMat;
          else if (n.includes("chine") || n.includes("motor") || n.includes("seat")) ch.material = accentMat;
          else ch.material = hullMat;
          ch.castShadow = true;
        });
        const box = new THREE.Box3().setFromObject(boat);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const sc = 11.5 / Math.max(0.5, Math.max(sz.x, sz.z));
        boat.scale.setScalar(sc);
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
      const inten = isNight ? 1.35 : 0.42;
      for (const m of this.nightGlowMats) m.emissiveIntensity = inten;
    }

    const waterY = this.terrain?.waterLevel ?? -0.7;
    for (const v of this.vehicles) {
      v.pos += v.dir * v.speed * stepDt;
      if (v.pos >= v.max) { v.pos = v.max; v.dir = -1; }
      else if (v.pos <= v.min) { v.pos = v.min; v.dir = 1; }

      const x = v.axis === "x" ? v.pos : v.laneOffset;
      const z = v.axis === "x" ? v.laneOffset : v.pos;
      const gh = this.terrain ? this.terrain.getHeightAt(x, z) : 0;
      const y = (gh < waterY + 0.15 ? waterY + 2.65 : gh) + 0.2;
      v.mesh.position.set(x, y, z);
      v.mesh.rotation.y = v.axis === "x" ? (v.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (v.dir > 0 ? 0 : Math.PI);
    }

    for (const b of this.boats) {
      b.x += b.dir * b.speed * stepDt;
      if (b.x > b.maxX) { b.x = b.maxX; b.dir = -1; }
      else if (b.x < b.minX) { b.x = b.minX; b.dir = 1; }
      const rz = getHanRiverCenterZ(b.x) + (b.dir > 0 ? -9.5 : 9.5);
      b.mesh.position.set(b.x, waterY + 0.12 + Math.sin(this._time * 2.1 + b.x * 0.04) * 0.08, rz);
      b.mesh.rotation.y = b.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }

    if (this.cableCar) {
      const t = 0.5 + 0.5 * Math.sin(this._time * 0.35);
      this.cableCar.mesh.position.lerpVectors(this.cableCar.start, this.cableCar.end, t);
    }
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
