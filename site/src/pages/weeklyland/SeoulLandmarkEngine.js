import * as THREE from "three";
import { createToonMaterial, addToonOutline, safeDisposeObjectTree } from "./ToonMaterials.js";
import {
  getPixelFacadeTexture,
  createPixelSignTexture,
  createPixelTreeMesh,
} from "./PixelArt3D.js";

/**
 * Seoul HD-2D Pixel-3D Landmark, Skyline, Subway Exit & Live Traffic Engine
 * Transforms the 520m unified continent into 4 iconic Seoul districts:
 * - Center (sunlit-meadow): 여의도 · 한강공원 (63스퀘어, 파크원, 국회의사당, IFC, 윤중로 벚꽃길)
 * - North  (alpine-winter): 종로 · 광화문 (북촌 한옥마을, 보신각, 종로 포차거리, 종각역)
 * - West   (spooky-halloween): 영등포 · 문래창작촌 (타임스퀘어, 영등포역, 문래 붉은벽돌 네온거리)
 * - East   (tropical-lagoon): 잠실 · 강남 · 성수 (123 스카이타워, 테헤란로, 성수 카페, 석촌호수 러버덕)
 */
export class SeoulLandmarkEngine {
  constructor(scene, terrainEngine) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.group = new THREE.Group();
    this.group.name = "SeoulPixel3D_Landmarks";
    this.scene.add(this.group);

    this.nightGlowMats = [];
    this.vehicles = [];
    this.boats = [];
    this.floatingDucks = [];
    this._time = 0;
    this._lastNight = null;
    this.landmarkCount = 0;

    this._buildAll();
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.1, this.terrain.getHeightAt(x, z)) : 0;
  }

  _place(obj, x, z, rotY = 0, yOffset = 0) {
    obj.position.set(x, this._groundY(x, z) + yOffset, z);
    obj.rotation.y = rotY;
    this.group.add(obj);
    this.landmarkCount++;
    return obj;
  }

  _addFoundation(parent, w, d, color = 0x64748b) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 3.4, d), createToonMaterial(color));
    base.position.y = -1.6;
    base.receiveShadow = true;
    parent.add(base);
  }

  _addNeonSign(parent, title, subtitle, x, y, z, w, h, rotY, opts = {}) {
    const tex = createPixelSignTexture(title, subtitle, opts);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    panel.position.set(x, y, z);
    panel.rotation.y = rotY;
    parent.add(panel);
    return panel;
  }

  _buildAll() {
    this._buildYeouidoDistrict();
    this._buildJongnoDistrict();
    this._buildYeongdeungpoDistrict();
    this._buildJamsilGangnamDistrict();
    this._buildSubwayExits();
    this._buildPixelStreetTrees();
    this._buildSeoulTraffic();
  }

  // ==================== 1. 여의도 · 한강공원 (CENTRAL HUB) ====================
  _buildYeouidoDistrict() {
    // 1) 여의도 63스퀘어 (황금 계단식 픽셀 타워)
    const b63 = new THREE.Group();
    this._addFoundation(b63, 18, 12, 0x78716c);
    const goldMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("gold63", { repeatX: 2, repeatY: 6 }) });
    const goldGlow = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.4,
    });
    this.nightGlowMats.push(goldGlow);

    const tiers = [
      [14, 14, 9.2, 7],
      [12.2, 13, 8.2, 20.5],
      [10.2, 11, 7.2, 32.5],
      [8.2, 6, 6.2, 41],
    ];
    for (const [w, h, d, cy] of tiers) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), goldMat);
      m.position.y = cy;
      m.castShadow = true;
      addToonOutline(m, 1.015, 0x451a03);
      b63.add(m);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.9, 6.6), goldGlow);
    crown.position.y = 44.4;
    b63.add(crown);
    this._addNeonSign(b63, "63 SQUARE", "여의도 랜드마크", 0, 12, 4.75, 8.8, 2.8, 0, {
      bg: "#451a03", border: "#facc15", fg: "#fef08a", subFg: "#ffffff",
    });
    this._place(b63, 94, 42, -0.52);

    // 2) 여의도 파크원 (Parc1 레드 철골 프레임 픽셀 타워)
    const parc1 = new THREE.Group();
    this._addFoundation(parc1, 15, 15, 0x475569);
    const redMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("redFrame", { repeatX: 2, repeatY: 5 }) });
    const redBeam = createToonMaterial(0xdc2626);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(11.5, 36, 11.5), redMat);
    shaft.position.y = 18;
    shaft.castShadow = true;
    addToonOutline(shaft, 1.016, 0x450a0a);
    parc1.add(shaft);
    for (const sy of [9, 18, 27, 36]) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.85, 12.3), redBeam);
      collar.position.y = sy;
      parc1.add(collar);
    }
    this._addNeonSign(parc1, "PARC·1 여의도", "THE HYUNDAI SEOUL", 0, 11, 5.9, 9.2, 2.8, 0, {
      bg: "#450a0a", border: "#ef4444", fg: "#ffffff", subFg: "#fecaca",
    });
    this._place(parc1, -94, -26, 0.45);

    // 3) 여의도 국회의사당 (청록 픽셀 돔 + 열주)
    const assembly = new THREE.Group();
    this._addFoundation(assembly, 22, 16, 0x94a3b8);
    const stone = createToonMaterial(0xe7e5e4);
    const tealDome = createToonMaterial(0x14b8a6);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(19, 8.5, 13), stone);
    hall.position.y = 4.25;
    hall.castShadow = true;
    addToonOutline(hall, 1.015, 0x334155);
    assembly.add(hall);
    // Front pixel colonnade
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 8.5, 0.95), createToonMaterial(0xf8fafc));
      col.position.set(i * 2.5, 4.25, 6.85);
      assembly.add(col);
    }
    // Stepped voxel-pixel turquoise dome
    const domeSteps = [
      [11.5, 1.4, 9.2],
      [9.4, 1.8, 10.8],
      [6.8, 1.6, 12.4],
      [3.8, 1.2, 13.8],
    ];
    for (const [w, h, cy] of domeSteps) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), tealDome);
      d.position.y = cy;
      addToonOutline(d, 1.025, 0x115e59);
      assembly.add(d);
    }
    this._addNeonSign(assembly, "국회의사당", "YEOUIDO SEOUL", 0, 6.2, 7.55, 8.2, 2.4, 0, {
      bg: "#134e4a", border: "#2dd4bf", fg: "#f0fdfa", subFg: "#99f6e4",
    });
    this._place(assembly, -94, 34, 0.42);

    // 4) 여의도 IFC 블루 글래스 트윈 타워
    this._place(this._createPixelSkyscraper(10.5, 34, 9.5, "glassBlue", "IFC SEOUL", "여의도 금융허브", "#38bdf8"), 94, -32, -0.45);
  }

  // ==================== 2. 종로 · 광화문 (NORTH SEOUL) ====================
  _buildJongnoDistrict() {
    // 북촌 픽셀 한옥마을 클러스터 (6채)
    const hanokSpots = [
      { x: -46, z: -124, rot: 0.35, label: "북촌 한옥마을", sub: "BUKCHON HANOK" },
      { x: 46, z: -124, rot: -0.35, label: "경복궁 서촌", sub: "GYEONGBOKGUNG" },
      { x: -72, z: -162, rot: 0.65, label: "인사동 쌈지길", sub: "INSADONG ART" },
      { x: 72, z: -162, rot: -0.65, label: "삼청동 카페", sub: "SAMCHEONG" },
      { x: -58, z: -220, rot: 0.2, label: "익선동 한옥", sub: "IKSEON-DONG" },
      { x: 58, z: -220, rot: -0.2, label: "청계천 문화관", sub: "CHEONGGYECHEON" },
    ];
    for (const hs of hanokSpots) {
      this._place(this._createPixelHanok(hs.label, hs.sub), hs.x, hs.z, hs.rot);
    }

    // 종각 보신각 픽셀 누각
    const bosingak = new THREE.Group();
    this._addFoundation(bosingak, 12, 10, 0x78716c);
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });
    const danMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("dancheong", { repeatX: 2, repeatY: 1 }) });
    const pillarMat = createToonMaterial(0x991b1b);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.4, 8.8), createToonMaterial(0xd6d3d1));
    deck.position.y = 0.7;
    bosingak.add(deck);
    for (const px of [-4.2, 0, 4.2]) {
      for (const pz of [-3.4, 3.4]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.2, 0.7), pillarMat);
        col.position.set(px, 4.0, pz);
        bosingak.add(col);
      }
    }
    // Giant bronze bell inside Bosingak!
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 2.8, 8), createToonMaterial(0xb45309));
    bell.position.y = 4.2;
    addToonOutline(bell, 1.05, 0x451a03);
    bosingak.add(bell);
    // Double-tier pixel giwa roof
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.1, 10.4), danMat);
    r1.position.y = 7.0;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.6, 11.0), roofMat);
    r2.position.y = 8.3;
    const r3 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 7.6), roofMat);
    r3.position.y = 9.7;
    bosingak.add(r1, r2, r3);
    this._addNeonSign(bosingak, "보신각 · 종각", "JONGNO BELL PAVILION", 0, 7.2, 5.65, 6.8, 2.0, 0, {
      bg: "#1e293b", border: "#f59e0b", fg: "#fef3c7", subFg: "#fde047",
    });
    this._place(bosingak, -28, -118, 0.25);

    // 종로3가 포장마차 거리 (빨간 픽셀 천막 + 주황 등불)
    for (const [px, pz, title] of [
      [28, -118, "종로3가 포차"],
      [38, -126, "광장시장 빈대떡"],
    ]) {
      this._place(this._createPixelPocha(title), px, pz, -0.35);
    }
  }

  // ==================== 3. 영등포 · 문래동 (WEST SEOUL) ====================
  _buildYeongdeungpoDistrict() {
    // 1) 영등포 타임스퀘어 픽셀 아트리움 + 대형 네온 파사드
    const ts = new THREE.Group();
    this._addFoundation(ts, 26, 14, 0x334155);
    const glassMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 3, repeatY: 2 }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(24, 11.5, 12), glassMat);
    body.position.y = 5.75;
    body.castShadow = true;
    addToonOutline(body, 1.015, 0x1e1b4b);
    ts.add(body);
    // Stepped pixel barrel glass roof
    const arch1 = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 9.6), createToonMaterial(0x38bdf8));
    arch1.position.y = 12.6;
    const arch2 = new THREE.Mesh(new THREE.BoxGeometry(15, 1.8, 7.4), createToonMaterial(0x7dd3fc));
    arch2.position.y = 14.5;
    ts.add(arch1, arch2);
    const ledBar = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(ledBar);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.7, 12.4), ledBar);
    strip.position.y = 11.3;
    ts.add(strip);
    this._addNeonSign(ts, "영등포 TIMES SQUARE", "SEOUL WEST MEGA MALL", 0, 6.8, -6.25, 14.5, 3.8, Math.PI, {
      bg: "#1e1033", border: "#f472b6", fg: "#ffffff", subFg: "#fbcfe8",
    });
    this._place(ts, -176, 94, 0);

    // 2) 영등포역 (1호선 · KTX) 픽셀 역사
    const stn = new THREE.Group();
    this._addFoundation(stn, 20, 12, 0x475569);
    const stnBody = new THREE.Mesh(
      new THREE.BoxGeometry(18, 9.5, 10),
      createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 2, repeatY: 2 }) })
    );
    stnBody.position.y = 4.75;
    stnBody.castShadow = true;
    addToonOutline(stnBody, 1.018, 0x0f172a);
    stn.add(stnBody);
    const line1Bar = new THREE.Mesh(new THREE.BoxGeometry(18.6, 1.1, 10.4), createToonMaterial(0x1d4ed8));
    line1Bar.position.y = 9.8;
    stn.add(line1Bar);
    this._addNeonSign(stn, "1 영등포역 KTX", "YEONGDEUNGPO STATION", 0, 6.2, 5.25, 11.5, 3.2, 0, {
      bg: "#0f172a", border: "#3b82f6", fg: "#ffffff", subFg: "#93c5fd",
    });
    this._place(stn, -124, -46, -0.35);

    // 3) 문래동 창작촌 붉은 벽돌 빌딩 & 한글 네온 간판 거리
    const mullaeSpots = [
      { x: -134, z: 68, rot: 0.45, h: 11, sign: "문래창작촌", sub: "MULLAE ART VILLAGE", border: "#f97316" },
      { x: -218, z: 68, rot: -0.45, h: 13, sign: "문래 철공소 LP", sub: "CRAFT BEER & MUSIC", border: "#c084fc" },
      { x: -234, z: -28, rot: 0.6, h: 15, sign: "영등포 네온거리", sub: "NIGHT MARKET 24H", border: "#22d3ee" },
      { x: -136, z: -28, rot: -0.5, h: 12, sign: "문래 로스터리", sub: "BRICK STUDIO CAFE", border: "#fbbf24" },
    ];
    for (const ms of mullaeSpots) {
      this._place(this._createMullaeBrickBuilding(ms.h, ms.sign, ms.sub, ms.border), ms.x, ms.z, ms.rot);
    }
  }

  // ==================== 4. 잠실 · 강남 · 성수 (EAST SEOUL) ====================
  _buildJamsilGangnamDistrict() {
    // 1) 잠실 123 초고층 픽셀 스카이타워 (롯데월드타워 오마주, 64m!)
    const tower = new THREE.Group();
    this._addFoundation(tower, 18, 18, 0x64748b);
    const glass = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("glassBlue", { repeatX: 2, repeatY: 6 }) });
    const skyGlow = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.85 });
    this.nightGlowMats.push(skyGlow);

    const segs = [
      [13.5, 16, 8],
      [11.2, 16, 24],
      [8.8, 15, 39.5],
      [6.4, 12, 53],
      [4.2, 7, 62.5],
    ];
    for (const [w, h, cy] of segs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), glass);
      m.position.y = cy;
      m.castShadow = true;
      addToonOutline(m, 1.012, 0x0c4a6e);
      tower.add(m);
    }
    // Signature twin V-cut crown fins + glowing spire beacon
    for (const sx of [-1.4, 1.4]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.5, 3.8), createToonMaterial(0xe0f2fe));
      fin.position.set(sx, 68.5, 0);
      tower.add(fin);
    }
    const ring = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.85, 6.9), skyGlow);
    ring.position.y = 58.6;
    tower.add(ring);
    this._addNeonSign(tower, "JAMSIL 123 TOWER", "잠실 스카이 전망대", 0, 14, 6.9, 10.2, 3.0, 0, {
      bg: "#082f49", border: "#22d3ee", fg: "#ecfeff", subFg: "#67e8f9",
    });
    this._place(tower, 238, -28, -0.55);

    // 2) 강남 테헤란로 픽셀 스카이스크래퍼
    this._place(this._createPixelSkyscraper(11, 30, 10, "glassBlue", "강남 테헤란로", "GANGNAM TECH HUB", "#06b6d4"), 126, -46, 0.35);
    this._place(this._createPixelSkyscraper(10, 26, 9, "redFrame", "COEX · 삼성", "SEOUL AI EXPO", "#f472b6"), 234, 34, -0.65);

    // 3) 성수동 붉은 벽돌 카페거리
    this._place(this._createMullaeBrickBuilding(10, "성수 카페거리", "SEONGSU BRICK LAB", "#34d399"), 126, 66, -0.4);

    // 4) 석촌호수 픽셀 러버덕 (Floating Giant Pixel Duck on East Pond!)
    const duck = this._createPixelRubberDuck();
    const waterY = (this.terrain?.waterLevel ?? -0.6) + 0.15;
    duck.position.set(222, waterY, 48);
    this.group.add(duck);
    this.floatingDucks.push({ mesh: duck, baseY: waterY, phase: 0 });
  }

  // ==================== 5. 서울 지하철 출구 픽셀 사인 ====================
  _buildSubwayExits() {
    const exits = [
      { x: -12, z: 102, rot: 0, line: "5·9 여의도역", sub: "EXIT 3 · 한강공원", color: "#9333ea" },
      { x: 12, z: 102, rot: 0, line: "5 여의나루역", sub: "EXIT 2 · 벚꽃길", color: "#9333ea" },
      { x: -12, z: -138, rot: 0, line: "1·5 광화문·종각", sub: "EXIT 4 · 북촌한옥", color: "#2563eb" },
      { x: -124, z: 18, rot: Math.PI * 0.5, line: "1 영등포역", sub: "EXIT 5 · 문래창작촌", color: "#1d4ed8" },
      { x: 124, z: 18, rot: -Math.PI * 0.5, line: "2·8 잠실역", sub: "EXIT 1 · 석촌호수", color: "#16a34a" },
    ];
    for (const ex of exits) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.4, 0.36), createToonMaterial(0x334155));
      pole.position.y = 2.2;
      g.add(pole);
      const board = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.55, 0.28), createToonMaterial(0x0f172a));
      board.position.y = 4.3;
      addToonOutline(board, 1.04, 0x020617);
      g.add(board);
      const tex = createPixelSignTexture(ex.line, ex.sub, {
        bg: "#0f172a", border: ex.color, fg: "#ffffff", subFg: "#e2e8f0",
      });
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.38), mat);
      front.position.set(0, 4.3, 0.16);
      const back = front.clone();
      back.rotation.y = Math.PI;
      back.position.z = -0.16;
      g.add(front, back);
      this._place(g, ex.x, ex.z, ex.rot);
    }
  }

  // ==================== 6. HD-2D 2D 픽셀 가로수 ====================
  _buildPixelStreetTrees() {
    const spots = [
      // 여의도 윤중로 벚꽃길 (2D 픽셀 벚나무)
      ...[-10, 10].flatMap((x) => [70, 82, 94, 106].map((z) => ({ x, z, v: "sakura", h: 6.4 }))),
      ...[-82, -68, 68, 82].flatMap((x) => [-9, 9].map((z) => ({ x, z, v: "sakura", h: 6.0 }))),
      // 종로·광화문 은행나무·소나무
      ...[-12, 12].flatMap((x) => [-118, -132, -160, -196].map((z) => ({ x, z, v: "ginkgo", h: 6.8 }))),
      { x: -36, z: -136, v: "pine", h: 7.4 },
      { x: 36, z: -136, v: "pine", h: 7.4 },
      { x: -24, z: -86, v: "pine", h: 7.2 },
      { x: 24, z: -86, v: "pine", h: 7.2 },
      // 잠실 석촌호수 벚나무·느티나무
      { x: 148, z: 42, v: "sakura", h: 6.4 },
      { x: 204, z: 42, v: "sakura", h: 6.4 },
      { x: 158, z: -28, v: "zelkova", h: 6.6 },
      { x: 194, z: -28, v: "zelkova", h: 6.6 },
      // 영등포 문래 은행나무
      { x: -146, z: 44, v: "ginkgo", h: 6.2 },
      { x: -206, z: 44, v: "ginkgo", h: 6.2 },
    ];
    for (const t of spots) {
      const mesh = createPixelTreeMesh(t.v, t.h);
      mesh.position.set(t.x, this._groundY(t.x, t.z), t.z);
      this.group.add(mesh);
    }
  }

  // ==================== 7. 움직이는 서울 2.5D 픽셀 버스·택시·유람선 ====================
  _buildSeoulTraffic() {
    // 1) 서울 파란 간선버스 160번 (동서 대륙 간선도로 왕복: 영등포 <-> 여의도 <-> 잠실)
    for (let i = 0; i < 2; i++) {
      const bus = this._createPixelSeoulBus(i === 0 ? "160" : "261");
      this.group.add(bus);
      this.vehicles.push({
        mesh: bus,
        axis: "x",
        laneOffset: i === 0 ? -1.45 : 1.45,
        min: -124,
        max: 124,
        pos: i === 0 ? -65 : 65,
        dir: i === 0 ? 1 : -1,
        speed: 9.5,
      });
    }

    // 2) 서울 주황 해치 택시 (남북 종로대로 & 여의도 순환)
    for (let i = 0; i < 2; i++) {
      const taxi = this._createPixelHaechiTaxi();
      this.group.add(taxi);
      this.vehicles.push({
        mesh: taxi,
        axis: "z",
        laneOffset: i === 0 ? 1.55 : -1.55,
        min: -46,
        max: 118,
        pos: i === 0 ? 18 : 74,
        dir: i === 0 ? 1 : -1,
        speed: 12.2,
      });
    }

    // 3) 한강 픽셀 유람선 (여의도 동·서 한강 수변 연못 선회)
    for (const [cx, cz, r, phase] of [[84, 72, 10.5, 0], [-84, 72, 10.5, 2.4]]) {
      const boat = this._createPixelHangangCruise();
      this.group.add(boat);
      this.boats.push({ mesh: boat, cx, cz, r, phase, speed: 0.42 });
    }
  }

  // ==================== Building Builders ====================
  _createPixelSkyscraper(w, h, d, facadeVariant, signTitle, signSub, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, w + 3, d + 3, 0x475569);
    const mat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture(facadeVariant, { repeatX: 2, repeatY: 4 }) });
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    main.position.y = h * 0.5;
    main.castShadow = true;
    addToonOutline(main, 1.015, 0x0f172a);
    g.add(main);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 2.2, d * 0.72), createToonMaterial(0x1e293b));
    roof.position.y = h + 1.1;
    g.add(roof);

    const glowMat = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.8 });
    this.nightGlowMats.push(glowMat);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.55, d + 0.4), glowMat);
    beacon.position.y = h - 0.5;
    g.add(beacon);

    this._addNeonSign(g, signTitle, signSub, 0, Math.min(11, h * 0.36), d * 0.5 + 0.25, w * 0.84, 2.6, 0, {
      bg: "#0f172a", border: borderHex, fg: "#ffffff", subFg: "#bae6fd",
    });
    return g;
  }

  _createPixelHanok(title, subtitle) {
    const g = new THREE.Group();
    this._addFoundation(g, 11.4, 8.6, 0x94a3b8);
    const wallMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokWall", { repeatX: 2, repeatY: 1 }) });
    const roofMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("hanokRoof", { repeatX: 2, repeatY: 1 }) });

    const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.0, 6.8), wallMat);
    body.position.y = 2.0;
    body.castShadow = true;
    addToonOutline(body, 1.022, 0x292524);
    g.add(body);

    // Traditional stepped pixel Giwa roof with upturned corners (처마)
    const eave = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.9, 8.8), roofMat);
    eave.position.y = 4.45;
    const mid = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.1, 6.8), roofMat);
    mid.position.y = 5.4;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.75, 1.6), createToonMaterial(0x1f2937));
    ridge.position.y = 6.3;
    g.add(eave, mid, ridge);

    // Warm paper-lantern glow under eaves
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.75 });
    this.nightGlowMats.push(lanternMat);
    for (const lx of [-3.4, 3.4]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.55), lanternMat);
      l.position.set(lx, 3.55, 3.85);
      g.add(l);
    }

    this._addNeonSign(g, title, subtitle, 0, 4.5, 4.52, 5.6, 1.65, 0, {
      bg: "#292524", border: "#d97706", fg: "#fef3c7", subFg: "#fde68a",
    });
    return g;
  }

  _createPixelPocha(title) {
    const g = new THREE.Group();
    this._addFoundation(g, 8.2, 5.2, 0x475569);
    // Iconic Seoul orange/red translucent pojangmacha tent
    const tent = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.1, 4.2), createToonMaterial(0xea580c));
    tent.position.y = 1.55;
    tent.castShadow = true;
    addToonOutline(tent, 1.03, 0x431407);
    g.add(tent);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.6, 4.8), createToonMaterial(0xf97316));
    roof.position.y = 3.35;
    g.add(roof);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.95 });
    this.nightGlowMats.push(bulbMat);
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), bulbMat);
      b.position.set(i * 1.4, 3.0, 2.32);
      g.add(b);
    }
    this._addNeonSign(g, title, "SEOUL STREET POCHA", 0, 4.25, 2.2, 5.4, 1.6, 0, {
      bg: "#431407", border: "#fb923c", fg: "#fff7ed", subFg: "#fde047",
    });
    return g;
  }

  _createMullaeBrickBuilding(height, title, subtitle, borderHex) {
    const g = new THREE.Group();
    this._addFoundation(g, 12.6, 9.6, 0x44403c);
    const brickMat = createToonMaterial(0xffffff, { map: getPixelFacadeTexture("mullaeBrick", { repeatX: 2, repeatY: Math.max(1, Math.round(height / 6)) }) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(11.2, height, 8.4), brickMat);
    body.position.y = height * 0.5;
    body.castShadow = true;
    addToonOutline(body, 1.02, 0x291512);
    g.add(body);
    // Industrial rooftop water tank & neon frame
    const tank = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 2.2), createToonMaterial(0x94a3b8));
    tank.position.set(3.2, height + 1.2, -1.6);
    g.add(tank);
    const neonMat = new THREE.MeshStandardMaterial({ color: borderHex, emissive: borderHex, emissiveIntensity: 0.9 });
    this.nightGlowMats.push(neonMat);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.45, 0.45), neonMat);
    bar.position.set(0, height - 0.6, 4.35);
    g.add(bar);
    this._addNeonSign(g, title, subtitle, 0, Math.min(height - 2.6, 6.2), 4.42, 7.6, 2.35, 0, {
      bg: "#181024", border: borderHex, fg: "#ffffff", subFg: "#fde047",
    });
    return g;
  }

  _createPixelRubberDuck() {
    const g = new THREE.Group();
    const yellow = createToonMaterial(0xfacc15);
    const orange = createToonMaterial(0xf97316);
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 5.4), yellow);
    body.position.y = 1.2;
    addToonOutline(body, 1.03, 0x713f12);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 2.8), yellow);
    head.position.set(0, 3.4, 1.6);
    addToonOutline(head, 1.04, 0x713f12);
    const beak = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 1.2), orange);
    beak.position.set(0, 3.0, 3.3);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    for (const sx of [-1.42, 1.42]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.42), eyeMat);
      eye.position.set(sx, 3.7, 2.2);
      g.add(eye);
    }
    g.add(body, head, beak);
    return g;
  }

  _createPixelSeoulBus(routeNo = "160") {
    const g = new THREE.Group();
    const blue = createToonMaterial(0x2563eb);
    const white = createToonMaterial(0xf8fafc);
    const win = createToonMaterial(0x93c5fd);
    const wheelMat = createToonMaterial(0x1e293b);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.9, 5.4), blue);
    body.position.y = 1.35;
    body.castShadow = true;
    addToonOutline(body, 1.04, 0x1e3a8a);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.42, 5.44), white);
    stripe.position.y = 0.85;
    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.72, 4.6), win);
    windows.position.y = 1.65;
    g.add(body, stripe, windows);

    for (const wx of [-0.95, 0.95]) {
      for (const wz of [-1.7, 1.7]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.68), wheelMat);
        w.position.set(wx, 0.36, wz);
        g.add(w);
      }
    }
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const hx of [-0.6, 0.6]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.25, 0.1), headMat);
      hl.position.set(hx, 0.85, 2.74);
      g.add(hl);
    }
    this._addNeonSign(g, `${routeNo} 서울간선`, "", 0, 2.08, 2.75, 1.5, 0.45, 0, {
      bg: "#0f172a", border: "#38bdf8", fg: "#fde047", width: 96, height: 32,
    });
    return g;
  }

  _createPixelHaechiTaxi() {
    const g = new THREE.Group();
    const orange = createToonMaterial(0xf97316);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 1.7), createToonMaterial(0xbae6fd));
    cabin.position.set(0, 1.22, -0.1);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.62, 3.1), orange);
    lower.position.y = 0.62;
    lower.castShadow = true;
    addToonOutline(lower, 1.05, 0x7c2d12);
    const roofSign = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.28), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    roofSign.position.set(0, 1.68, 0.1);
    g.add(lower, cabin, roofSign);
    const wheelMat = createToonMaterial(0x1e293b);
    for (const wx of [-0.78, 0.78]) {
      for (const wz of [-0.95, 0.95]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 0.48), wheelMat);
        w.position.set(wx, 0.24, wz);
        g.add(w);
      }
    }
    return g;
  }

  _createPixelHangangCruise() {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 6.2), createToonMaterial(0xf8fafc));
    hull.position.y = 0.45;
    addToonOutline(hull, 1.04, 0x0f172a);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 4.2), createToonMaterial(0x38bdf8));
    deck.position.set(0, 1.35, -0.2);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 2.2), createToonMaterial(0xfef08a));
    cabin.position.set(0, 2.1, 0.3);
    g.add(hull, deck, cabin);
    return g;
  }

  update(dt, isNight) {
    const stepDt = Math.min(dt, 0.05);
    this._time += stepDt;

    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.35 : 0.42;
      for (const m of this.nightGlowMats) {
        m.emissiveIntensity = inten;
      }
    }

    // Move Seoul buses & Haechi taxis smoothly along avenues (zero allocation)
    for (const v of this.vehicles) {
      v.pos += v.dir * v.speed * stepDt;
      if (v.pos >= v.max) {
        v.pos = v.max;
        v.dir = -1;
      } else if (v.pos <= v.min) {
        v.pos = v.min;
        v.dir = 1;
      }
      if (v.axis === "x") {
        const x = v.pos;
        const z = v.laneOffset;
        const gy = this._groundY(x, z);
        v.mesh.position.set(x, gy + 0.22, z);
        v.mesh.rotation.y = v.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      } else {
        const x = v.laneOffset;
        const z = v.pos;
        const gy = this._groundY(x, z);
        v.mesh.position.set(x, gy + 0.22, z);
        v.mesh.rotation.y = v.dir > 0 ? 0 : Math.PI;
      }
    }

    // Cruise boats circling Han River basins
    const waterY = (this.terrain?.waterLevel ?? -0.6) + 0.08;
    for (const b of this.boats) {
      b.phase += stepDt * b.speed;
      const x = b.cx + Math.cos(b.phase) * b.r;
      const z = b.cz + Math.sin(b.phase) * b.r;
      b.mesh.position.set(x, waterY + Math.sin(this._time * 2.2 + b.phase) * 0.08, z);
      b.mesh.rotation.y = -b.phase;
    }

    // Gentle bobbing for Seokchon Lake pixel Rubber Duck
    for (const d of this.floatingDucks) {
      d.mesh.position.y = d.baseY + Math.sin(this._time * 1.6 + d.phase) * 0.14;
      d.mesh.rotation.y = Math.sin(this._time * 0.45) * 0.22 - 0.5;
    }
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
