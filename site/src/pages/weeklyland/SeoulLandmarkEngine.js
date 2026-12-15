import * as THREE from "three";
import { createToonMaterial, addToonOutline, safeDisposeObjectTree } from "./ToonMaterials.js";
import {
  getPixelFacadeTexture,
  createPixelSignTexture,
  createPixelTreeMesh,
} from "./PixelArt3D.js";
import { SEOUL_BRIDGES, getHanRiverCenterZ } from "./SeoulMapData.js";

/**
 * Real-Geography Seoul HD-2D Pixel-3D Landmark, Bridge & Live Street Traffic Engine
 * Zero theme-park rides — 100% authentic Seoul architecture focusing on Jongno & Yeouido!
 */
export class SeoulLandmarkEngine {
  constructor(scene, terrainEngine) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.group = new THREE.Group();
    this.group.name = "SeoulPixel3D_City";
    this.scene.add(this.group);

    this.nightGlowMats = [];
    this.vehicles = [];
    this.boats = [];
    this.cableCar = null;
    this.interactiveSpots = [];
    this.pickables = [];
    this._time = 0;
    this._lastNight = null;
    this.landmarkCount = 0;

    this._buildAll();
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.12, this.terrain.getHeightAt(x, z)) : 0;
  }

  _place(obj, x, z, rotY = 0, { yOffset = 0, interactive = null } = {}) {
    const gy = this._groundY(x, z) + yOffset;
    obj.position.set(x, gy, z);
    obj.rotation.y = rotY;
    this.group.add(obj);
    this.landmarkCount++;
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
        pos: new THREE.Vector3(x, gy, z),
        radius: interactive.radius || 12,
      });
    }
    return obj;
  }

  _addFoundation(parent, w, d, color = 0x64748b) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 3.6, d), createToonMaterial(color));
    base.position.y = -1.75;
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
    this._buildCentralNamsanAndCityHall();
    this._buildYeongdeungpoDistrict();
    this._buildHanRiverBridges();
    this._buildSeoulTreesAndStreetscape();
    this._buildSeoulTraffic();
  }

  // =========================================================================
  // 1. 종로 · 광화문 메인 권역 (NORTH MAIN DISTRICT)
  // =========================================================================
  _buildJongnoMainDistrict() {
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 3, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 3, repeatY: 1 }) });
    const granite = createToonMaterial(0xe7e5e4);

    // 1) 경복궁 근정전 (Geunjeongjeon Main Royal Throne Hall, -18, -200)
    const palace = new THREE.Group();
    this._addFoundation(palace, 32, 24, 0x94a3b8);
    const woldae1 = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 20), granite);
    woldae1.position.y = 0.9;
    const woldae2 = new THREE.Mesh(new THREE.BoxGeometry(23, 1.6, 15.5), granite);
    woldae2.position.y = 2.6;
    const hall1 = new THREE.Mesh(new THREE.BoxGeometry(19, 5.2, 12.5), createToonMaterial(0x991b1b));
    hall1.position.y = 6.0;
    hall1.castShadow = true;
    addToonOutline(hall1, 1.015, 0x450a0a);
    const eave1 = new THREE.Mesh(new THREE.BoxGeometry(23, 1.4, 16.2), roofMat);
    eave1.position.y = 9.2;
    const dan1 = new THREE.Mesh(new THREE.BoxGeometry(19.6, 1.1, 13.0), danMat);
    dan1.position.y = 8.4;
    const hall2 = new THREE.Mesh(new THREE.BoxGeometry(13.5, 3.8, 8.6), createToonMaterial(0x991b1b));
    hall2.position.y = 11.7;
    const eave2 = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.8, 12.0), roofMat);
    eave2.position.y = 14.3;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.2, 2.2), createToonMaterial(0x1f2937));
    ridge.position.y = 15.7;
    palace.add(woldae1, woldae2, hall1, dan1, eave1, hall2, eave2, ridge);
    this._addSign(palace, "勤政殿 · 경복궁", "GYEONGBOKGUNG PALACE", 0, 11.6, 6.6, 8.4, 2.2, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    this._place(palace, -18, -200, 0, {
      interactive: { id: "lm-geunjeongjeon", label: "경복궁 근정전 관람하기", info: "조선의 법궁 경복궁 근정전입니다. 북악산 아래 종로 중심축을 이룹니다.", radius: 18 },
    });

    // 경회루 연못 위 누각 (-52, -194)
    const ghr = this._createHanokPavilion("경회루", "GYEONGHOERU", 9.5, 7.5);
    this._place(ghr, -52, -194, 0, { yOffset: 0.4 });

    // 2) 광화문 (Gwanghwamun Gate — 3홍예문 + 해태상, -18, -164)
    const ghm = new THREE.Group();
    this._addFoundation(ghm, 24, 9, 0x94a3b8);
    // 3 arched masonry piers (left, center-left, center-right, right)
    for (const px of [-9.2, -3.2, 3.2, 9.2]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 6.2, 6.2), granite);
      pier.position.set(px, 3.1, 0);
      pier.castShadow = true;
      addToonOutline(pier, 1.02, 0x334155);
      ghm.add(pier);
    }
    const wallTop = new THREE.Mesh(new THREE.BoxGeometry(21.4, 2.0, 6.4), granite);
    wallTop.position.y = 7.1;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 5.2), danMat);
    upper.position.y = 9.6;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(20.8, 1.5, 7.6), roofMat);
    r1.position.y = 11.8;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(16.4, 1.6, 5.2), roofMat);
    r2.position.y = 13.3;
    ghm.add(wallTop, upper, r1, r2);
    // Twin Haetae statues guarding Gwanghwamun
    for (const hx of [-11.5, 11.5]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 2.2), granite);
      ped.position.set(hx, 0.8, 4.8);
      const haetae = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, 1.6), createToonMaterial(0xd6d3d1));
      haetae.position.set(hx, 2.35, 4.8);
      ghm.add(ped, haetae);
    }
    this._addSign(ghm, "光化門 · 광화문", "GWANGHWAMUN GATE", 0, 9.8, 3.35, 7.4, 2.0, 0, {
      bg: "#fef3c7", border: "#991b1b", fg: "#1c1917", subFg: "#7c2d12",
    });
    this._place(ghm, -18, -164, 0, {
      interactive: { id: "lm-gwanghwamun", label: "광화문 · 해태상 둘러보기", info: "경복궁 정문 광화문입니다. 남쪽으로 세종대로와 광화문광장이 펼쳐집니다." },
    });

    // 3) 광화문광장: 세종대왕 동상 (-18, -142) & 충무공 이순신 동상 (-18, -120)
    const sejong = new THREE.Group();
    const sPed = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.6, 5.6), granite);
    sPed.position.y = 1.3;
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.6, 2.4), createToonMaterial(0xd97706));
    sBody.position.y = 4.4;
    addToonOutline(sBody, 1.04, 0x451a03);
    const sHead = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), createToonMaterial(0xf59e0b));
    sHead.position.y = 6.9;
    sejong.add(sPed, sBody, sHead);
    this._addSign(sejong, "세종대왕 동상", "KING SEJONG · 한글", 0, 1.3, 2.95, 4.6, 1.25, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef08a", subFg: "#ffffff",
    });
    this._place(sejong, -18, -142, 0, {
      interactive: { id: "lm-sejong", label: "세종대왕 동상 · 훈민정음", info: "광화문광장 중앙의 세종대왕 동상입니다. 한글 창제와 과학 기구(해시계·측우기)를 기념합니다." },
    });

    const yisunsin = new THREE.Group();
    const yPed = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.6, 3.8), granite);
    yPed.position.y = 2.3;
    const yBody = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.2, 1.4), createToonMaterial(0x0f766e));
    yBody.position.y = 6.7;
    addToonOutline(yBody, 1.05, 0x042f2e);
    const ySword = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.4, 0.24), createToonMaterial(0xfde047));
    ySword.position.set(1.0, 6.2, 0.3);
    yisunsin.add(yPed, yBody, ySword);
    this._addSign(yisunsin, "충무공 이순신", "ADMIRAL YI SUN-SIN", 0, 2.2, 2.02, 4.2, 1.2, 0, {
      bg: "#042f2e", border: "#2dd4bf", fg: "#f0fdfa", subFg: "#99f6e4",
    });
    this._place(yisunsin, -18, -120, 0);

    // 4) 세종문화회관 (서쪽, -56, -138) & 교보빌딩 (동쪽, +22, -132)
    this._place(this._createClassicHall(18, 12, 13, "세종문화회관", "SEJONG CENTER", "#f59e0b"), -56, -138, 0.08);
    this._place(this._createSkyscraper(14, 24, 12, "mullaeBrick", "교보빌딩 · 광화문", "KYOBO BOOK CENTRE", "#22c55e"), 22, -134, 0);

    // 5) 청계천 소라탑 (-24, -98) & 청계천 보행교 4기
    const sora = new THREE.Group();
    const soraColors = [0xef4444, 0x3b82f6, 0xef4444, 0x3b82f6, 0xf8fafc];
    for (let i = 0; i < 5; i++) {
      const r = 2.4 - i * 0.4;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 2.1, r * 2), createToonMaterial(soraColors[i]));
      seg.position.set(Math.sin(i * 0.6) * 0.5, 1.2 + i * 2.0, Math.cos(i * 0.6) * 0.5);
      seg.rotation.y = i * 0.45;
      addToonOutline(seg, 1.04, 0x1e293b);
      sora.add(seg);
    }
    this._addSign(sora, "청계광장 소라탑", "CHEONGGYECHEON", 0, 4.2, 2.8, 4.8, 1.3, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#7dd3fc",
    });
    this._place(sora, -24, -98, 0, { yOffset: 1.6 });

    for (const [bx, bName] of [[-12, "모전교"], [38, "광통교"], [114, "수표교"], [168, "배오개교"]]) {
      const cb = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.45, 12.2), createToonMaterial(0xd6d3d1));
      deck.position.y = 0.22;
      cb.add(deck);
      for (const sx of [-2.6, 2.6]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 12.2), createToonMaterial(0x64748b));
        rail.position.set(sx, 0.85, 0);
        cb.add(rail);
      }
      cb.position.set(bx, (this.terrain?.waterLevel ?? -0.65) + 2.35, -98);
      this.group.add(cb);
      this.landmarkCount++;
    }

    // 6) 종각 보신각 (+40, -104) & 종로타워 (+46, -128)
    const bosingak = this._createHanokPavilion("보신각 · 종각", "JONGNO BELL", 10.6, 8.6, true);
    this._place(bosingak, 40, -105, 0, {
      interactive: { id: "lm-bosingak", label: "보신각 제야의 종 울리기", info: "댕~ 댕~ 종각 보신각의 웅장한 종소리가 종로 전역에 울려 퍼집니다!", action: "bell" },
    });

    // 종로타워 (signature 3 pillars + floating circular/octagonal upper ring!)
    const jTower = new THREE.Group();
    this._addFoundation(jTower, 16, 16, 0x475569);
    const silverMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassSilver", { repeatX: 2, repeatY: 4 }) });
    const baseB = new THREE.Mesh(new THREE.BoxGeometry(13, 19, 12), silverMat);
    baseB.position.y = 9.5;
    baseB.castShadow = true;
    addToonOutline(baseB, 1.015, 0x1e293b);
    jTower.add(baseB);
    // Iconic 3 tall legs supporting the top flying saucer floor (Top Cloud)
    for (const [lx, lz] of [[-4.8, 3.6], [4.8, 3.6], [0, -4.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.4, 14, 2.4), silverMat);
      leg.position.set(lx, 26, lz);
      jTower.add(leg);
    }
    const ringGlow = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.7 });
    this.nightGlowMats.push(ringGlow);
    const topRing = new THREE.Mesh(new THREE.BoxGeometry(15.5, 4.2, 12.5), silverMat);
    topRing.position.y = 33.5;
    addToonOutline(topRing, 1.015, 0x0f172a);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.65, 13.0), ringGlow);
    halo.position.y = 35.8;
    jTower.add(topRing, halo);
    this._addSign(jTower, "종로타워", "JONGNO TOWER", 0, 12, 6.25, 7.8, 2.2, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#7dd3fc",
    });
    this._place(jTower, 46, -132, 0);

    // 7) 북촌 한옥마을 (6채) · 인사동 쌈지길 · 익선동 · 종로3가 포차거리 · 광장시장 · 세운상가
    const bukchon = [
      [26, -172, "북촌 1경 한옥"], [44, -174, "북촌 한옥마을"], [62, -172, "삼청동 돌담길"],
      [82, -168, "가회동 한옥"], [40, -154, "안국역 한옥카페"], [96, -158, "창덕궁 길"],
    ];
    for (const [hx, hz, label] of bukchon) {
      this._place(this._createPixelHanok(label, "BUKCHON HANOK"), hx, hz, 0);
    }
    this._place(this._createMullaeBrickBuilding(11, "인사동 쌈지길", "INSADONG CRAFT", "#f59e0b"), 74, -134, 0);
    for (const [ix, iz, lbl] of [[102, -144, "익선동 카페"], [124, -144, "익선동 한옥거리"]]) {
      this._place(this._createPixelHanok(lbl, "IKSEON-DONG"), ix, iz, 0);
    }
    for (const [px, pz, lbl] of [[104, -84, "종로3가 포차"], [122, -84, "을지로 노포거리"]]) {
      this._place(this._createPixelPocha(lbl), px, pz, 0);
    }
    this._place(this._createMarketArcade("광장시장", "빈대떡 · 육회 · 마약김밥"), 168, -86, 0, {
      interactive: { id: "lm-gwangjang", label: "광장시장 빈대떡·육회 맛보기", info: "종로5가 광장시장입니다! 따끈한 녹두빈대떡과 육회로 에너지를 채웠습니다." },
    });
    this._place(this._createSkyscraper(14, 15, 22, "graniteClassic", "세운상가", "SEWOON MAKER DECK", "#eab308"), 142, -80, 0);
  }

  // =========================================================================
  // 2. 여의도 섬 메인 권역 (SOUTH MAIN DISTRICT)
  // =========================================================================
  _buildYeouidoMainDistrict() {
    // 1) 국회의사당 (National Assembly — 서여의도 서북, -108, +94)
    const na = new THREE.Group();
    this._addFoundation(na, 28, 20, 0x94a3b8);
    const granMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("graniteClassic", { repeatX: 3, repeatY: 2 }) });
    const tealDome = createToonMaterial(0x14b8a6);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(24, 10, 16), granMat);
    hall.position.y = 5.0;
    hall.castShadow = true;
    addToonOutline(hall, 1.014, 0x334155);
    na.add(hall);
    for (let i = -4; i <= 4; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.0, 10.2, 1.0), createToonMaterial(0xf8fafc));
      col.position.set(i * 2.6, 5.1, 8.4);
      na.add(col);
    }
    for (const [w, h, cy] of [[14, 1.6, 10.8], [11.6, 2.0, 12.6], [8.6, 1.8, 14.5], [5.0, 1.4, 16.1]]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), tealDome);
      d.position.y = cy;
      addToonOutline(d, 1.02, 0x115e59);
      na.add(d);
    }
    this._addSign(na, "국회의사당", "NATIONAL ASSEMBLY · 여의도", 0, 7.6, 9.1, 10.4, 2.8, 0, {
      bg: "#134e4a", border: "#2dd4bf", fg: "#f0fdfa", subFg: "#99f6e4",
    });
    this._place(na, -108, 94, 0, {
      interactive: { id: "lm-assembly", label: "여의도 국회의사당 관람", info: "서여의도 한강변의 국회의사당입니다. 바로 북쪽으로 서강대교가 이어집니다.", radius: 18 },
    });

    // 2) KBS 본관 (-96, +144)
    this._place(this._createSkyscraper(16, 16, 12, "glassSilver", "KBS 여의도 본관", "KOREA BROADCASTING", "#38bdf8"), -96, 144, 0);

    // 3) 여의도공원 문화의마당 (태극기 게양대 + 농구코트, -32, +116)
    const yPark = new THREE.Group();
    const court = new THREE.Mesh(new THREE.BoxGeometry(14, 0.25, 22), createToonMaterial(0x16a34a));
    court.position.y = 0.14;
    const courtLine = new THREE.Mesh(new THREE.BoxGeometry(12, 0.28, 18), createToonMaterial(0x2563eb));
    courtLine.position.y = 0.15;
    const flagPole = new THREE.Mesh(new THREE.BoxGeometry(0.35, 14, 0.35), createToonMaterial(0xe2e8f0));
    flagPole.position.set(6.4, 7, -10);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 0.16), createToonMaterial(0xf8fafc));
    flag.position.set(8.2, 12.6, -10);
    const flagDot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.24), createToonMaterial(0xef4444));
    flagDot.position.set(8.2, 12.6, -10);
    yPark.add(court, courtLine, flagPole, flag, flagDot);
    this._addSign(yPark, "여의도공원", "YEOUIDO CENTRAL PARK", 0, 2.8, 12.2, 6.2, 1.6, 0, {
      bg: "#064e3b", border: "#34d399", fg: "#ecfdf5", subFg: "#a7f3d0",
    });
    this._place(yPark, -32, 114, 0);

    // 4) IFC 서울 트리플 타워 (One·Two·Three IFC, 동여의도 중심)
    this._place(this._createSkyscraper(10, 32, 10, "glassSilver", "ONE IFC", "SEOUL FINANCE", "#38bdf8"), -4, 104, 0);
    this._place(this._createSkyscraper(11, 40, 11, "glassBlue", "TWO IFC", "IFC MALL SEOUL", "#38bdf8"), 12, 96, 0);
    this._place(this._createSkyscraper(11, 48, 11, "glassBlue", "THREE IFC", "YEOUIDO FINANCIAL", "#60a5fa"), 28, 104, 0);

    // 5) 파크원 (Parc1 레드 철골 트윈 타워 + 더현대 서울, IFC 동쪽!)
    this._place(this._createParc1Tower(12, 52, 12, "PARC·1 TOWER 1", "THE HYUNDAI SEOUL"), 50, 96, 0);
    this._place(this._createParc1Tower(10.5, 40, 10.5, "더현대 서울", "PARC·1 TOWER 2"), 62, 108, 0);

    // 6) 한국거래소 (KRX) (+46, +142)
    this._place(this._createSkyscraper(16, 22, 11, "glassSilver", "KRX 한국거래소", "KOSPI · AI MARKET", "#22c55e"), 46, 142, 0);

    // 7) 63스퀘어 (63빌딩 — 여의도 동남쪽 한강변 랜드마크, +112, +118, 높이 56m!)
    const b63 = new THREE.Group();
    this._addFoundation(b63, 20, 14, 0x78716c);
    const goldMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("gold63", { repeatX: 2, repeatY: 7 }) });
    const goldGlow = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.48 });
    this.nightGlowMats.push(goldGlow);
    for (const [w, h, d, cy] of [[16, 18, 10.6, 9], [14, 16, 9.4, 26], [11.6, 13, 8.2, 40.5], [9.2, 8, 7.0, 51]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), goldMat);
      m.position.y = cy;
      m.castShadow = true;
      addToonOutline(m, 1.014, 0x451a03);
      b63.add(m);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.0, 7.4), goldGlow);
    crown.position.y = 55.4;
    b63.add(crown);
    this._addSign(b63, "63 SQUARE · 63빌딩", "YEOUIDO GOLDEN TOWER", 0, 14, 5.55, 10.4, 2.8, 0, {
      bg: "#451a03", border: "#facc15", fg: "#fef08a", subFg: "#ffffff",
    });
    this._place(b63, 112, 118, -0.32, {
      interactive: { id: "lm-63building", label: "63스퀘어 전망대 & 불꽃축제", info: "여의도 동남쪽 끝 63스퀘어입니다! 한강 야경과 불꽃축제의 명소입니다.", action: "firework", radius: 16 },
    });

    // 8) 여의도 한강공원 편의점 (한강 라면존) & 피크닉 텐트 (z ≈ +68)
    this._place(this._createHangangRamenShop(), 4, 68, 0, {
      interactive: { id: "lm-ramen", label: "여의도 한강 라면 끓여먹기", info: "여의나루 한강공원 즉석 라면존! 한강 바람 맞으며 먹는 라면은 진리입니다." },
    });
    for (const [tx, tz, col] of [[-12, 68, 0x38bdf8], [-4, 66, 0xf472b6], [36, 70, 0xfacc15], [44, 68, 0x34d399]]) {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.6, 4), createToonMaterial(col));
      tent.position.set(tx, this._groundY(tx, tz) + 0.8, tz);
      tent.rotation.y = Math.PI * 0.25;
      addToonOutline(tent, 1.05, 0x1e293b);
      this.group.add(tent);
    }
  }

  // =========================================================================
  // 3. 중부 (남산 N서울타워 · 시청 · 숭례문 · 서울역)
  // =========================================================================
  _buildCentralNamsanAndCityHall() {
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });

    // 1) 남산 N서울타워 & 팔각정 (+58, -42 — on top of 14.5m Namsan peak!)
    const nTower = new THREE.Group();
    this._addFoundation(nTower, 14, 14, 0x64748b);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.6, 11), createToonMaterial(0xe7e5e4));
    deck.position.y = 0.8;
    const palgak = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.6, 4.0), createToonMaterial(0x991b1b));
    palgak.position.set(-4.2, 2.9, 2.2);
    const palRoof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 5.2), roofMat);
    palRoof.position.set(-4.2, 4.8, 2.2);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.0, 25, 3.0), createToonMaterial(0xf8fafc));
    shaft.position.y = 14.0;
    shaft.castShadow = true;
    addToonOutline(shaft, 1.022, 0x334155);
    const obs = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 4.2, 7.2),
      createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 2, repeatY: 1 }) })
    );
    obs.position.y = 27.6;
    addToonOutline(obs, 1.02, 0x0f172a);
    const obsLed = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.0 });
    this.nightGlowMats.push(obsLed);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.8, 7.6), obsLed);
    ring.position.y = 30.1;
    const spire = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12, 0.8), createToonMaterial(0xef4444));
    spire.position.y = 36.6;
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.2 });
    this.nightGlowMats.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), beaconMat);
    beacon.position.y = 43.0;
    nTower.add(deck, palgak, palRoof, shaft, obs, ring, spire, beacon);
    this._addSign(nTower, "N SEOUL TOWER", "남산 서울타워 · 236m", 1.2, 3.8, 5.7, 7.2, 2.0, 0, {
      bg: "#0f172a", border: "#ef4444", fg: "#ffffff", subFg: "#fde047",
    });
    this._place(nTower, 58, -42, 0, {
      interactive: { id: "lm-namsan", label: "남산 N서울타워 야경 · 불꽃 발사", info: "서울 한가운데 남산 N서울타워입니다! 북쪽 종로와 남쪽 여의도가 한눈에 펼쳐집니다.", action: "firework", radius: 16 },
    });

    // 남산 픽셀 케이블카 (명동 측 기슭 <-> 남산 정상 왕복!)
    const ccStart = new THREE.Vector3(34, this._groundY(34, -68) + 4.5, -68);
    const ccEnd = new THREE.Vector3(54, this._groundY(58, -42) + 4.2, -46);
    const cableGeo = new THREE.BufferGeometry().setFromPoints([ccStart, ccEnd]);
    this.group.add(new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: 0x334155 })));
    const cabin = new THREE.Group();
    const cBox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 3.0), createToonMaterial(0xf59e0b));
    addToonOutline(cBox, 1.05, 0x451a03);
    cabin.add(cBox);
    this.group.add(cabin);
    this.cableCar = { mesh: cabin, start: ccStart, end: ccEnd };

    // 2) 서울특별시청 (유리 물결 지붕, -2, -76) & 숭례문 (-18, -50) & 서울역 (-38, -28)
    const cityHall = new THREE.Group();
    this._addFoundation(cityHall, 18, 12, 0x64748b);
    const waveGlass = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassSilver", { repeatX: 3, repeatY: 2 }) });
    const ch1 = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 10), waveGlass);
    ch1.position.y = 5;
    const chWave = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 12.2), createToonMaterial(0x7dd3fc));
    chWave.position.set(0, 11.4, 1.2);
    cityHall.add(ch1, chWave);
    this._addSign(cityHall, "서울특별시청", "SEOUL CITY HALL", 0, 6.2, 5.25, 7.6, 2.0, 0, {
      bg: "#0c4a6e", border: "#38bdf8", fg: "#ffffff", subFg: "#bae6fd",
    });
    this._place(cityHall, 2, -76, 0);

    // 숭례문 (남대문, -18, -50)
    const slm = new THREE.Group();
    this._addFoundation(slm, 14, 8, 0x94a3b8);
    for (const sx of [-4.2, 4.2]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.8, 5.4), createToonMaterial(0xd6d3d1));
      p.position.set(sx, 2.4, 0);
      slm.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.6, 5.6), createToonMaterial(0xd6d3d1));
    lintel.position.y = 5.4;
    const slmBody = new THREE.Mesh(new THREE.BoxGeometry(10.2, 2.8, 4.4), createToonMaterial(0x991b1b));
    slmBody.position.y = 7.6;
    const slmRoof = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.8, 6.4), roofMat);
    slmRoof.position.y = 9.8;
    slm.add(lintel, slmBody, slmRoof);
    this._addSign(slm, "崇禮門 · 숭례문", "NAMDAEMUN GATE", 0, 7.6, 2.85, 5.8, 1.55, 0, {
      bg: "#1c1917", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    this._place(slm, -18, -50, 0);

    // 구 서울역 (붉은 벽돌 돔, -56, -28)
    const oldSeoul = new THREE.Group();
    this._addFoundation(oldSeoul, 18, 11, 0x78716c);
    const brick = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 3, repeatY: 2 }) });
    const osBody = new THREE.Mesh(new THREE.BoxGeometry(16, 8.5, 9), brick);
    osBody.position.y = 4.25;
    const osDome = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.8, 6.2), createToonMaterial(0x0d9488));
    osDome.position.y = 10.4;
    oldSeoul.add(osBody, osDome);
    this._addSign(oldSeoul, "서울역 · 문화역서울284", "SEOUL STATION KTX", 0, 5.4, 4.7, 9.2, 2.2, 0, {
      bg: "#1e293b", border: "#3b82f6", fg: "#ffffff", subFg: "#93c5fd",
    });
    this._place(oldSeoul, -56, -28, 0);
  }

  // =========================================================================
  // 4. 영등포 · 문래창작촌 (SOUTHWEST ACROSS SAETGANG)
  // =========================================================================
  _buildYeongdeungpoDistrict() {
    // 영등포 타임스퀘어 (-166, +214)
    const ts = new THREE.Group();
    this._addFoundation(ts, 24, 14, 0x334155);
    const glass = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 3, repeatY: 2 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(22, 12, 12), glass);
    body.position.y = 6;
    addToonOutline(body, 1.015, 0x1e1b4b);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(17, 2.6, 8.8), createToonMaterial(0x38bdf8));
    dome.position.y = 13.2;
    const led = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(led);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.7, 12.4), led);
    bar.position.y = 11.6;
    ts.add(body, dome, bar);
    this._addSign(ts, "영등포 TIMES SQUARE", "YEONGDEUNGPO ATRIUM", 0, 7.2, -6.25, 13.5, 3.2, Math.PI, {
      bg: "#1e1033", border: "#f472b6", fg: "#ffffff", subFg: "#fbcfe8",
    });
    this._place(ts, -166, 216, 0);

    // 문래동 창작촌 붉은 벽돌 아뜰리에 (-196, 184 & -176, 184)
    this._place(this._createMullaeBrickBuilding(12, "문래창작촌", "MULLAE ART VILLAGE", "#f97316"), -196, 184, 0.2);
    this._place(this._createMullaeBrickBuilding(10, "문래 철공소 LP", "CRAFT BEER & NEON", "#c084fc"), -174, 182, -0.15);
  }

  // =========================================================================
  // 5. 한강 4대 교량 & 샛강 교량 (서강·마포·원효·서울교·여의교)
  // =========================================================================
  _buildHanRiverBridges() {
    const waterY = this.terrain?.waterLevel ?? -0.65;
    const deckY = waterY + 2.45;
    const pierMat = createToonMaterial(0x94a3b8);

    for (const br of SEOUL_BRIDGES) {
      if (br.style === "truss") continue; // 한강철교는 SeoulSubwayEngine이 전담!
      const g = new THREE.Group();
      const len = Math.abs(br.zStart - br.zEnd);
      const midZ = (br.zStart + br.zEnd) * 0.5;
      const accent = createToonMaterial(br.color);

      // Guardrails + bridge piers into river
      for (const sx of [-br.width * 0.5, br.width * 0.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, len), accent);
        rail.position.set(br.x + sx, deckY + 0.55, midZ);
        g.add(rail);
      }
      const pierSteps = Math.max(2, Math.floor(len / 18));
      for (let i = 1; i < pierSteps; i++) {
        const pz = br.zEnd + (i / pierSteps) * (br.zStart - br.zEnd);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(br.width * 0.85, 5.2, 1.6), pierMat);
        pier.position.set(br.x, deckY - 2.7, pz);
        g.add(pier);
      }

      // Seogang Bridge signature red pixel arch!
      if (br.style === "arch") {
        for (const sx of [-br.width * 0.48, br.width * 0.48]) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(14, 0.55, 6, 16, Math.PI), accent);
          arch.rotation.y = Math.PI * 0.5;
          arch.position.set(br.x + sx, deckY + 0.5, midZ);
          g.add(arch);
        }
      }

      // Bridge pixel nameplate sign
      this._addSign(g, br.name, "HAN RIVER BRIDGE", br.x, deckY + 4.4, br.zStart - 3, 5.8, 1.6, 0, {
        bg: "#0f172a", border: "#38bdf8", fg: "#ffffff", subFg: "#bae6fd",
      });
      this.group.add(g);
      this.landmarkCount++;
    }
  }

  // =========================================================================
  // 6. 서울 2D 픽셀 가로수 (여의도 윤중로 벚꽃길 · 종로 은행나무 · 남산 소나무)
  // =========================================================================
  _buildSeoulTreesAndStreetscape() {
    const trees = [
      // 여의도 윤중로 벚꽃길 (한강변 2D 픽셀 벚나무!)
      ...[-92, -78, -62, -48, -18, 2, 34, 48, 76, 90].map((x) => ({ x, z: 66, v: "sakura", h: 6.2 })),
      // 여의도공원 녹지 소나무·느티나무
      ...[-40, -24].flatMap((x) => [84, 98, 134, 148].map((z) => ({ x, z, v: z % 28 === 0 ? "pine" : "zelkova", h: 6.4 }))),
      // 종로 광화문·세종대로·율곡로 은행나무
      ...[-30, -6].flatMap((x) => [-154, -132, -108, -86, -62].map((z) => ({ x, z, v: "ginkgo", h: 6.6 }))),
      ...[14, 58, 92, 138, 184].map((x) => ({ x, z: -120, v: "ginkgo", h: 6.4 })),
      // 남산 & 북악산 픽셀 소나무 숲
      ...[40, 48, 68, 76, 58, 44, 72].map((x, idx) => ({ x, z: -56 + (idx % 3) * 14, v: "pine", h: 7.4 })),
      ...[-84, -56, -24, 12, 48, 86].map((x) => ({ x, z: -222, v: "pine", h: 8.2 })),
    ];
    for (const t of trees) {
      const m = createPixelTreeMesh(t.v, t.h);
      m.position.set(t.x, this._groundY(t.x, t.z), t.z);
      this.group.add(m);
    }
  }

  // =========================================================================
  // 7. 움직이는 서울 간선버스 · 해치 택시 · 한강 유람선
  // =========================================================================
  _buildSeoulTraffic() {
    // 160/261 서울 파란 간선버스: 종로 대로(z=-112) & 여의도 의사당대로(z=+122)
    this.vehicles.push(
      { mesh: this._createSeoulBus("160"), axis: "x", laneOffset: -110.5, min: -46, max: 186, pos: 10, dir: 1, speed: 10.5 },
      { mesh: this._createSeoulBus("261"), axis: "x", laneOffset: 120.5, min: -98, max: 98, pos: -20, dir: 1, speed: 9.8 }
    );
    // 서울 주황 해치 택시: 세종대로·마포대교 남북 직결 (여의도 <-> 한강 <-> 광화문!)
    this.vehicles.push(
      { mesh: this._createHaechiTaxi(), axis: "z", laneOffset: -32.4, min: -30, max: 72, pos: 24, dir: -1, speed: 12.5 },
      { mesh: this._createHaechiTaxi(), axis: "z", laneOffset: -16.4, min: -158, max: -54, pos: -102, dir: 1, speed: 11.8 }
    );
    for (const v of this.vehicles) this.group.add(v.mesh);

    // 한강 픽셀 유람선 2척 (한강 본류를 동서로 왕복 운항!)
    for (const [startX, dir] of [[-120, 1], [110, -1]]) {
      const boat = this._createHangangCruise();
      this.group.add(boat);
      this.boats.push({ mesh: boat, x: startX, dir, minX: -190, maxX: 190, speed: 7.2 });
    }
  }

  // ==================== Shared Pixel-3D Building Builders ====================
  _createSkyscraper(w, h, d, variant, title, sub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x475569);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture(variant, { repeatX: 2, repeatY: Math.max(2, Math.round(h / 7)) }) });
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    main.position.y = h * 0.5;
    main.castShadow = true;
    addToonOutline(main, 1.014, 0x0f172a);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 2.0, d * 0.72), createToonMaterial(0x1e293b));
    roof.position.y = h + 1.0;
    const glow = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.75 });
    this.nightGlowMats.push(glow);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.5, d + 0.35), glow);
    strip.position.y = h - 0.5;
    g.add(main, roof, strip);
    this._addSign(g, title, sub, 0, Math.min(11, h * 0.4), d * 0.5 + 0.22, Math.min(w * 0.9, 10), 2.4, 0, {
      bg: "#0f172a", border: borderHex, fg: "#ffffff", subFg: "#bae6fd",
    });
    return g;
  }

  _createParc1Tower(w, h, d, title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x475569);
    const redMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("redFrame", { repeatX: 2, repeatY: Math.round(h / 7) }) });
    const beam = createToonMaterial(0xdc2626);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), redMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.015, 0x450a0a);
    g.add(body);
    for (let y = 10; y <= h; y += 10) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.8, d + 0.8), beam);
      collar.position.y = y;
      g.add(collar);
    }
    this._addSign(g, title, sub, 0, 12, d * 0.5 + 0.3, w * 0.88, 2.5, 0, {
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
    addToonOutline(body, 1.015, 0x334155);
    g.add(body);
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, h, 0.85), createToonMaterial(0xf8fafc));
      col.position.set(i * (w / 7.5), h * 0.5, d * 0.5 + 0.45);
      g.add(col);
    }
    this._addSign(g, title, sub, 0, h - 2.4, d * 0.5 + 0.95, 9.2, 2.3, 0, {
      bg: "#1c1917", border: borderHex, fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createHanokPavilion(title, sub, w, d, withBell = false) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 2, d + 2, 0x78716c);
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 2, repeatY: 1 }) });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), createToonMaterial(0xd6d3d1));
    deck.position.y = 0.7;
    g.add(deck);
    for (const px of [-w * 0.4, 0, w * 0.4]) {
      for (const pz of [-d * 0.38, d * 0.38]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.0, 0.65), createToonMaterial(0x991b1b));
        col.position.set(px, 3.9, pz);
        g.add(col);
      }
    }
    if (withBell) {
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 2.7, 8), createToonMaterial(0xb45309));
      bell.position.y = 4.1;
      addToonOutline(bell, 1.05, 0x451a03);
      g.add(bell);
    }
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 1.0, d + 1.4), danMat);
    r1.position.y = 6.8;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, 1.5, d + 2.2), roofMat);
    r2.position.y = 8.0;
    const r3 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 1.3, d * 0.7), roofMat);
    r3.position.y = 9.3;
    g.add(r1, r2, r3);
    this._addSign(g, title, sub, 0, 7.0, d * 0.5 + 1.2, 6.4, 1.8, 0, {
      bg: "#1e293b", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createPixelHanok(title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, 11, 8.2, 0x94a3b8);
    const wall = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokWall", { repeatX: 2, repeatY: 1 }) });
    const roof = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.8, 6.4), wall);
    body.position.y = 1.9;
    body.castShadow = true;
    addToonOutline(body, 1.022, 0x292524);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.85, 8.4), roof);
    eave.position.y = 4.25;
    const mid = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.0, 6.4), roof);
    mid.position.y = 5.15;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.7, 1.4), createToonMaterial(0x1f2937));
    ridge.position.y = 5.95;
    g.add(body, eave, mid, ridge);
    this._addSign(g, title, sub, 0, 4.3, 4.35, 5.4, 1.5, 0, {
      bg: "#292524", border: "#d97706", fg: "#fef3c7", subFg: "#fde68a",
    });
    return g;
  }

  _createPixelPocha(title) {
    const g = new THREE.Group();
    this._addFoundation(g, 8, 5, 0x475569);
    const tent = new THREE.Mesh(new THREE.BoxGeometry(7.0, 3.0, 4.2), createToonMaterial(0xea580c));
    tent.position.y = 1.5;
    addToonOutline(tent, 1.03, 0x431407);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.55, 4.8), createToonMaterial(0xf97316));
    roof.position.y = 3.25;
    g.add(tent, roof);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.95 });
    this.nightGlowMats.push(bulbMat);
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), bulbMat);
      b.position.set(i * 1.35, 2.9, 2.3);
      g.add(b);
    }
    this._addSign(g, title, "JONGNO POCHA", 0, 4.15, 2.15, 5.4, 1.5, 0, {
      bg: "#431407", border: "#fb923c", fg: "#fff7ed", subFg: "#fde047",
    });
    return g;
  }

  _createMarketArcade(title, sub) {
    const g = new THREE.Group();
    this._addFoundation(g, 18, 12, 0x64748b);
    const wall = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 3, repeatY: 1 }) });
    const left = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.2, 10.5), wall);
    left.position.set(-6.4, 2.6, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.2, 10.5), wall);
    right.position.set(6.4, 2.6, 0);
    const archRoof = new THREE.Mesh(new THREE.BoxGeometry(17.4, 1.4, 11.2), createToonMaterial(0x38bdf8));
    archRoof.position.y = 5.9;
    g.add(left, right, archRoof);
    this._addSign(g, title, sub, 0, 6.2, 5.75, 10.4, 2.5, 0, {
      bg: "#7c2d12", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    return g;
  }

  _createMullaeBrickBuilding(height, title, sub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, 12.6, 9.6, 0x44403c);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 2, repeatY: Math.max(1, Math.round(height / 6)) }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.2, height, 8.4), mat);
    body.position.y = height * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.02, 0x291512);
    const neon = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(neon);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.45, 0.45), neon);
    bar.position.set(0, height - 0.6, 4.35);
    g.add(body, bar);
    this._addSign(g, title, sub, 0, Math.min(height - 2.4, 6.0), 4.42, 7.6, 2.25, 0, {
      bg: "#181024", border: borderHex, fg: "#ffffff", subFg: "#fde047",
    });
    return g;
  }

  _createHangangRamenShop() {
    const g = new THREE.Group();
    this._addFoundation(g, 9.2, 5.8, 0x64748b);
    const body = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.6, 4.8), createToonMaterial(0xf8fafc));
    body.position.y = 1.8;
    addToonOutline(body, 1.03, 0x0f172a);
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.75, 5.0), createToonMaterial(0x0284c7));
    topBand.position.y = 3.8;
    g.add(body, topBand);
    this._addSign(g, "한강 편의점 · 라면존", "HANGANG RAMEN 24H", 0, 3.8, 2.6, 7.2, 1.65, 0, {
      bg: "#0c4a6e", border: "#38bdf8", fg: "#ffffff", subFg: "#fde047",
    });
    return g;
  }

  _createSeoulBus(routeNo) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.9, 5.4), createToonMaterial(0x2563eb));
    body.position.y = 1.35;
    addToonOutline(body, 1.04, 0x1e3a8a);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.42, 5.44), createToonMaterial(0xf8fafc));
    stripe.position.y = 0.85;
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.72, 4.6), createToonMaterial(0x93c5fd));
    win.position.y = 1.65;
    g.add(body, stripe, win);
    this._addSign(g, `${routeNo} 간선`, "", 0, 2.08, 2.75, 1.5, 0.45, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#fde047", width: 96, height: 32,
    });
    return g;
  }

  _createHaechiTaxi() {
    const g = new THREE.Group();
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.62, 3.1), createToonMaterial(0xf97316));
    lower.position.y = 0.62;
    addToonOutline(lower, 1.05, 0x7c2d12);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 1.7), createToonMaterial(0xbae6fd));
    cabin.position.set(0, 1.22, -0.1);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.28), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    roof.position.set(0, 1.68, 0.1);
    g.add(lower, cabin, roof);
    return g;
  }

  _createHangangCruise() {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 8.2), createToonMaterial(0xf8fafc));
    hull.position.y = 0.55;
    addToonOutline(hull, 1.04, 0x0f172a);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.1, 5.6), createToonMaterial(0x38bdf8));
    deck.position.set(0, 1.55, -0.2);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.8), createToonMaterial(0xfef08a));
    cabin.position.set(0, 2.45, 0.4);
    g.add(hull, deck, cabin);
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

    const waterY = this.terrain?.waterLevel ?? -0.65;
    for (const v of this.vehicles) {
      v.pos += v.dir * v.speed * stepDt;
      if (v.pos >= v.max) { v.pos = v.max; v.dir = -1; }
      else if (v.pos <= v.min) { v.pos = v.min; v.dir = 1; }

      const x = v.axis === "x" ? v.pos : v.laneOffset;
      const z = v.axis === "x" ? v.laneOffset : v.pos;
      const gh = this.terrain ? this.terrain.getHeightAt(x, z) : 0;
      const y = (gh < waterY + 0.15 ? waterY + 2.52 : gh) + 0.2;
      v.mesh.position.set(x, y, z);
      v.mesh.rotation.y = v.axis === "x" ? (v.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (v.dir > 0 ? 0 : Math.PI);
    }

    // Han River Cruise boats sailing East-West along the real Han River curve!
    for (const b of this.boats) {
      b.x += b.dir * b.speed * stepDt;
      if (b.x > b.maxX) { b.x = b.maxX; b.dir = -1; }
      else if (b.x < b.minX) { b.x = b.minX; b.dir = 1; }
      const rz = getHanRiverCenterZ(b.x) + (b.dir > 0 ? -5.5 : 5.5);
      b.mesh.position.set(b.x, waterY + 0.1 + Math.sin(this._time * 2.1 + b.x * 0.05) * 0.07, rz);
      b.mesh.rotation.y = b.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }

    // Namsan Cable Car gliding smoothly up & down Namsan!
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
