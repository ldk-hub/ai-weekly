import * as THREE from "three";
import { getBrushedMetalPanelPBRSet } from "./SeoulTextureAtlas.js";
import { sampleSeoulRiverCarve } from "./SeoulMapData.js";

/**
 * 위클리 서울 3D — 도심 초음속 전투기 비행 엔진 (KAI KF-21 보라매 · KAI T-50B 블랙이글스)
 *
 * 실측 레퍼런스 비례:
 * - KF-21 보라매: 전장 16.9m × 전폭 11.2m × 전고 4.7m (1.51:1) -> 스케일 11.8u × 7.8u × 3.2u
 *   특징: 차인(Chined) 스텔스 기수 로프트, 양측 캐럿 흡입구, LERX + 후퇴 주익, 약 22° 외경사 쌍수직미익, 쌍발 톱니 노즐
 * - T-50B 블랙이글스: 전장 13.14m × 전폭 9.45m × 전고 4.78m (1.39:1) -> 스케일 9.8u × 7.0u × 3.1u
 *   특징: 유광 블랙/골드/화이트 도장, 계단식 복좌(Tandem) 캐노피, 단일 수직미익, 단발 애프터버너, 윙팁 스모크 캐니스터
 */

const MACH_1_KMH = 1225;
const KMH_TO_UNIT_S = 1 / 12.2; // 1225 km/h ≈ 100.4 u/s (4600m 서울 도심을 ~45초에 쾌속 횡단)
const CITY_SOFT_RADIUS = 1980;
const MAX_ALTITUDE = 380;
const MIN_WATER_CLEARANCE = 8.0;
const MIN_GROUND_CLEARANCE = 12.0;

export const SEOUL_JET_SPECS = [
  {
    id: "kf21-boramae",
    name: "KF-21 보라매",
    subtitle: "ROKAF 4.5세대 스텔스 쌍발 전투기 · 16.9m×11.2m",
    lengthU: 11.8,
    spanU: 7.8,
    heightU: 3.2,
    cruiseKmh: 680,
    minKmh: 260,
    maxKmh: 1480,
    twinEngine: true,
    wingtipX: 3.9,
    wingtipZ: -2.05,
    nozzleOffsets: [
      { x: -0.44, y: 0.04, z: -5.45 },
      { x: 0.44, y: 0.04, z: -5.45 },
    ],
    cockpitEye: { x: 0, y: 1.24, z: 2.75 },
    accentHex: "#38bdf8",
    smokeColors: [0xf8fafc, 0x38bdf8, 0xf8fafc],
  },
  {
    id: "t50b-black-eagles",
    name: "T-50B 블랙이글스",
    subtitle: "특수비행팀 초음속 곡예기 · 13.14m×9.45m",
    lengthU: 9.8,
    spanU: 7.0,
    heightU: 3.1,
    cruiseKmh: 640,
    minKmh: 240,
    maxKmh: 1420,
    twinEngine: false,
    wingtipX: 3.5,
    wingtipZ: -1.65,
    nozzleOffsets: [{ x: 0, y: 0.04, z: -4.6 }],
    cockpitEye: { x: 0, y: 1.20, z: 2.25 },
    accentHex: "#facc15",
    smokeColors: [0xfef08a, 0xffffff, 0x38bdf8],
  },
];

const AFTERBURNER_SHADER = {
  vertexShader: /* glsl */ `
    uniform float uTime;
    uniform float uThrottle;
    varying vec2 vUv;
    varying float vAlong;

    void main() {
      vUv = uv;
      vec3 p = position;
      // ConeGeometry(tip=-Y 또는 회전 후 -Z 배기 방향): uAlong 0=노즐, 1=꼬리 끝
      float along = clamp(1.0 - uv.y, 0.0, 1.0);
      vAlong = along;
      float stretch = 0.65 + uThrottle * 1.15;
      p.y *= stretch;
      float flutter = sin(along * 14.0 - uTime * 38.0) * 0.04 * along * uThrottle;
      p.x += flutter;
      p.z += cos(along * 12.0 - uTime * 31.0) * 0.04 * along * uThrottle;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform float uTime;
    uniform float uThrottle;
    uniform vec3 uInnerColor;
    uniform vec3 uOuterColor;
    varying vec2 vUv;
    varying float vAlong;

    void main() {
      // 마하 쇼크 다이아몬드 파동 (Mach Shock Diamonds)
      float diamonds = 0.5 + 0.5 * sin(vAlong * 26.0 - uTime * 46.0);
      float diamondMask = smoothstep(0.35, 0.95, diamonds) * (1.0 - vAlong * 0.72);
      float fadeTail = pow(max(0.0, 1.0 - vAlong), 1.35);
      float core = pow(max(0.0, 1.0 - vAlong), 0.75) * (0.65 + 0.55 * diamondMask);

      vec3 col = mix(uOuterColor, uInnerColor, clamp(core * 0.9, 0.0, 1.0));
      float intensity = (0.38 + 0.85 * uThrottle) * (0.75 + 0.4 * diamondMask);
      float alpha = clamp(fadeTail * intensity * (0.35 + 0.65 * uThrottle), 0.0, 0.92);
      if (alpha < 0.02) discard;
      gl_FragColor = vec4(col * intensity, alpha);
    }
  `,
};

const CONTRAIL_SHADER = {
  vertexShader: /* glsl */ `
    attribute float aAlpha;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vAlpha;
    void main() {
      float a = clamp(vAlpha * uOpacity, 0.0, 0.85);
      if (a < 0.01) discard;
      gl_FragColor = vec4(uColor, a);
    }
  `,
};

function createJetLiveryTexture(specId) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  if (specId === "kf21-boramae") {
    // 스텔스 로우비지 투톤 그레이 패널 + ROKAF 태극 라운델 + 001 넘버링
    ctx.fillStyle = "#6c7886";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "#525e6c";
    ctx.fillRect(0, 0, 512, 120);
    ctx.fillRect(0, 392, 512, 120);
    ctx.strokeStyle = "rgba(38,46,56,0.45)";
    ctx.lineWidth = 3;
    for (let y = 64; y < 512; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }
    for (let x = 64; x < 512; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    }
    // 톱니 RAM 스텔스 접합 테이프
    ctx.strokeStyle = "rgba(180,192,205,0.4)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, 256 + ((x / 32) % 2 === 0 ? -8 : 8));
    ctx.stroke();
    // 태극 라운델 + 001 표식
    drawTaegeukRoundel(ctx, 180, 190, 42);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 54px sans-serif";
    ctx.fillText("KF-21", 250, 200);
    ctx.font = "bold 46px monospace";
    ctx.fillText("001", 285, 256);
  } else {
    // T-50B 블랙이글스 유광 블랙/골드/화이트 에어쇼 도장
    ctx.fillStyle = "#0e1218";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(0, 280); ctx.lineTo(512, 120); ctx.lineTo(512, 235); ctx.lineTo(0, 395); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, 255); ctx.lineTo(512, 95); ctx.lineTo(512, 122); ctx.lineTo(0, 282); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 395); ctx.lineTo(512, 235); ctx.lineTo(512, 256); ctx.lineTo(0, 416); ctx.closePath();
    ctx.fill();
    drawTaegeukRoundel(ctx, 120, 125, 36);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 48px sans-serif";
    ctx.fillText("BLACK", 240, 385);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("EAGLES", 230, 442);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawTaegeukRoundel(ctx, cx, cy, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = "#f8fafc"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, Math.PI, 0); ctx.fillStyle = "#e11d48"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, 0, Math.PI); ctx.fillStyle = "#1d4ed8"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx - r * 0.43, cy, r * 0.43, 0, Math.PI * 2); ctx.fillStyle = "#e11d48"; ctx.fill();
  ctx.beginPath(); ctx.arc(cx + r * 0.43, cy, r * 0.43, 0, Math.PI * 2); ctx.fillStyle = "#1d4ed8"; ctx.fill();
  ctx.restore();
}

/**
 * 차인(Chined) 스텔스 단면을 로프트해 실기 비례에 가까운 전투기 동체 BufferGeometry를 생성한다.
 * 로컬 전방축: +Z (기수) / 후방 배기: -Z / 상단: +Y
 */
function buildChinedFuselageGeo(lengthU, widthScale = 1.0, heightScale = 1.0) {
  const halfL = lengthU * 0.5;
  // [zNorm (-1 tail..+1 nose), halfWidth, topHeight, bottomHeight, chineSharpness]
  const stations = [
    [-0.94, 0.72, 0.42, 0.34, 0.35],
    [-0.78, 0.86, 0.50, 0.38, 0.50],
    [-0.45, 1.02, 0.58, 0.44, 0.72],
    [-0.08, 1.12, 0.60, 0.46, 0.85],
    [0.24, 0.96, 0.56, 0.44, 0.92],
    [0.52, 0.76, 0.48, 0.38, 0.95],
    [0.74, 0.48, 0.34, 0.28, 0.82],
    [0.90, 0.22, 0.16, 0.15, 0.55],
    [1.00, 0.03, 0.03, 0.03, 0.20],
  ];
  const segs = 12;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < stations.length; s++) {
    const [zN, hwRaw, topRaw, botRaw, chine] = stations[s];
    const z = zN * halfL;
    const hw = hwRaw * widthScale;
    const top = topRaw * heightScale;
    const bot = botRaw * heightScale;
    const v = s / (stations.length - 1);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const ang = u * Math.PI * 2;
      let cx = Math.cos(ang);
      let cy = Math.sin(ang);
      // 좌우 수평부(chine)를 각지게 깎아 스텔스 전투기 특유의 날카로운 허리라인 형성
      const chineBoost = 1.0 + chine * 0.24 * Math.pow(Math.abs(cx), 3);
      const x = cx * hw * chineBoost;
      const y = cy >= 0 ? cy * top * (1.0 - chine * 0.12 * Math.abs(cx)) : cy * bot;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const row = segs + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < segs; i++) {
      const a = s * row + i;
      const b = a + 1;
      const c = (s + 1) * row + i;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildExtrudedWing(points2D, thickness, bevel = 0.03) {
  const shape = new THREE.Shape();
  shape.moveTo(points2D[0][0], points2D[0][1]);
  for (let i = 1; i < points2D.length; i++) shape.lineTo(points2D[i][0], points2D[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    steps: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, -thickness * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildJetVisual(spec) {
  const root = new THREE.Group();
  root.name = `SeoulJet_${spec.id}`;
  const isKF21 = spec.id === "kf21-boramae";
  const brushed = getBrushedMetalPanelPBRSet();
  const livery = createJetLiveryTexture(spec.id);

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: isKF21 ? 0x7b8896 : 0x141820,
    map: livery || brushed.map,
    normalMap: brushed.normalMap,
    normalScale: new THREE.Vector2(isKF21 ? 0.35 : 0.16, isKF21 ? 0.35 : 0.16),
    roughnessMap: brushed.roughnessMap,
    metalness: isKF21 ? 0.55 : 0.42,
    roughness: isKF21 ? 0.36 : 0.18,
    clearcoat: isKF21 ? 0.45 : 0.96,
    clearcoatRoughness: isKF21 ? 0.22 : 0.08,
    envMapIntensity: 1.35,
  });
  const darkRamMat = new THREE.MeshPhysicalMaterial({
    color: isKF21 ? 0x3f4956 : 0x1c212b,
    metalness: 0.52,
    roughness: 0.44,
    clearcoat: 0.35,
  });
  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    metalness: 0.48,
    roughness: 0.22,
    clearcoat: 0.92,
  });
  const wingMat = isKF21 ? hullMat : hullMat;

  // 1. 차인 스텔스 동체
  const fuseGeo = buildChinedFuselageGeo(spec.lengthU, isKF21 ? 1.05 : 0.88, isKF21 ? 1.02 : 0.96);
  const fuse = new THREE.Mesh(fuseGeo, hullMat);
  fuse.castShadow = true;
  fuse.receiveShadow = true;
  root.add(fuse);

  // 기수 피토관 + 레이돔 팁
  const noseCone = new THREE.Mesh(
    new THREE.ConeGeometry(isKF21 ? 0.24 : 0.20, isKF21 ? 1.15 : 0.95, 10),
    darkRamMat
  );
  noseCone.rotation.x = Math.PI * 0.5;
  noseCone.position.set(0, 0.02, spec.lengthU * 0.5 + 0.38);
  root.add(noseCone);

  const pitot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.028, 0.72, 6),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
  );
  pitot.rotation.x = Math.PI * 0.5;
  pitot.position.set(0, 0.02, spec.lengthU * 0.5 + 1.02);
  root.add(pitot);

  // 2. 골드 틴트 버블 캐노피 + 조종석 내부/HUD 글라스
  const canopyLen = isKF21 ? 2.45 : 2.95;
  const canopyGeo = new THREE.SphereGeometry(0.46, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  canopyGeo.scale(isKF21 ? 1.02 : 0.92, isKF21 ? 1.02 : 1.06, canopyLen * 0.95);
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: isKF21 ? 0xd9a84e : 0x1e293b,
    emissive: isKF21 ? 0x1e293b : 0x0b1525,
    emissiveIntensity: 0.2,
    metalness: 0.35,
    roughness: 0.08,
    transmission: 0.35,
    transparent: true,
    opacity: 0.84,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
  });
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.36, isKF21 ? 2.15 : 1.65);
  root.add(canopy);

  // 조종석 내부 에젝션 시트 & 에메랄드 HUD 글라스
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.78 });
  const seat1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.32), seatMat);
  seat1.position.set(0, 0.46, isKF21 ? 1.95 : 1.85);
  root.add(seat1);
  if (!isKF21) {
    // T-50B 복좌 2번 좌석
    const seat2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.48, 0.3), seatMat);
    seat2.position.set(0, 0.52, 1.05);
    root.add(seat2);
  }
  const hudGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x34f5a5, transparent: true, opacity: 0.58, side: THREE.DoubleSide })
  );
  hudGlass.position.set(0, 0.68, isKF21 ? 2.75 : 2.38);
  hudGlass.rotation.x = -0.35;
  root.add(hudGlass);

  // 3. 양측 흡입구 (KF-21 캐럿 쌍흡입구 / T-50B 중앙 하부 흡입구)
  if (isKF21) {
    for (const side of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 3.65), hullMat);
      intake.position.set(side * 1.12, 0.04, 0.85);
      intake.rotation.y = side * -0.05;
      root.add(intake);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.22), new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.9 }));
      lip.position.set(side * 1.12, 0.04, 2.66);
      lip.rotation.y = side * -0.22;
      root.add(lip);
    }
  } else {
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 2.6), hullMat);
      cheek.position.set(side * 0.72, -0.18, 0.78);
      root.add(cheek);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.36, 0.18), new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.9 }));
      lip.position.set(side * 0.72, -0.18, 2.08);
      root.add(lip);
    }
  }

  // 4. LERX + 사다리꼴 후퇴 주익 (ExtrudeGeometry 베벨)
  const wSpan = spec.spanU * 0.5;
  const rootLead = isKF21 ? 1.8 : 1.45;
  const rootTrail = isKF21 ? -2.65 : -2.15;
  const tipLead = isKF21 ? -1.42 : -1.1;
  const tipTrail = isKF21 ? -2.55 : -2.05;
  const leftWingGeo = buildExtrudedWing(
    [
      [-0.75, -rootLead],
      [-1.58, -(rootLead - 0.65)],
      [-wSpan, -tipLead],
      [-wSpan, -tipTrail],
      [-0.8, -rootTrail],
    ],
    0.13,
    0.03
  );
  const rightWingGeo = buildExtrudedWing(
    [
      [0.75, -rootLead],
      [1.58, -(rootLead - 0.65)],
      [wSpan, -tipLead],
      [wSpan, -tipTrail],
      [0.8, -rootTrail],
    ],
    0.13,
    0.03
  );
  const wingL = new THREE.Mesh(leftWingGeo, wingMat);
  const wingR = new THREE.Mesh(rightWingGeo, wingMat);
  wingL.position.y = -0.02;
  wingR.position.y = -0.02;
  wingL.castShadow = true;
  wingR.castShadow = true;
  root.add(wingL, wingR);

  // T-50B 골드 스트라이프 포인트(윙팁 스모크 캐니스터 + 주익 데칼)
  if (!isKF21) {
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.28), goldTrimMat);
      stripe.position.set(side * 2.15, 0.08, -1.1);
      stripe.rotation.y = side * 0.42;
      root.add(stripe);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.55, 8), goldTrimMat);
      pod.rotation.x = Math.PI * 0.5;
      pod.position.set(side * wSpan, -0.01, -1.55);
      root.add(pod);
    }
  } else {
    // KF-21 윙팁 레일
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 1.75), darkRamMat);
      rail.position.set(side * wSpan, -0.01, -1.98);
      root.add(rail);
    }
  }

  // 5. 가동 에일러론 / 전동식 수평미익 (Stabilators)
  const aileronL = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.34), darkRamMat);
  aileronL.position.set(-wSpan * 0.72, -0.02, isKF21 ? -2.42 : -1.96);
  const aileronR = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.34), darkRamMat);
  aileronR.position.set(wSpan * 0.72, -0.02, isKF21 ? -2.42 : -1.96);
  root.add(aileronL, aileronR);

  const stabLGeo = buildExtrudedWing(
    [
      [-0.68, 3.65],
      [-2.12, 4.75],
      [-2.12, 5.25],
      [-0.68, 4.92],
    ],
    0.09,
    0.02
  );
  const stabRGeo = buildExtrudedWing(
    [
      [0.68, 3.65],
      [2.12, 4.75],
      [2.12, 5.25],
      [0.68, 4.92],
    ],
    0.09,
    0.02
  );
  const stabScale = isKF21 ? 1.0 : 0.84;
  const stabL = new THREE.Mesh(stabLGeo, darkRamMat);
  const stabR = new THREE.Mesh(stabRGeo, darkRamMat);
  stabL.scale.setScalar(stabScale);
  stabR.scale.setScalar(stabScale);
  stabL.position.y = -0.04;
  stabR.position.y = -0.04;
  root.add(stabL, stabR);

  // 6. 수직미익 (KF-21 외경사 쌍수직미익 22° / T-50B 단일 후퇴 수직미익)
  const finShape = [
    [0, 0],
    [1.95, 0],
    [1.05, isKF21 ? 1.65 : 1.98],
    [0.12, isKF21 ? 1.65 : 1.98],
  ];
  const finShapeObj = new THREE.Shape();
  finShapeObj.moveTo(finShape[0][0], finShape[0][1]);
  for (let i = 1; i < finShape.length; i++) finShapeObj.lineTo(finShape[i][0], finShape[i][1]);
  finShapeObj.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShapeObj, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
  finGeo.rotateY(Math.PI * 0.5);
  finGeo.translate(-0.055, 0, 0.9);

  if (isKF21) {
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(finGeo, hullMat);
      fin.position.set(side * 0.64, 0.30, -3.55);
      fin.rotation.z = side * -0.38; // 바깥쪽으로 ~22° 기울어진 쌍수직미익
      fin.castShadow = true;
      root.add(fin);
    }
  } else {
    const fin = new THREE.Mesh(finGeo, hullMat);
    fin.position.set(0, 0.32, -2.95);
    fin.castShadow = true;
    root.add(fin);
    const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.95), goldTrimMat);
    finTip.position.set(0, 2.25, -3.45);
    root.add(finTip);
  }

  // 7. 티타늄 톱니 노즐 + GLSL 쇼크 다이아몬드 애프터버너 플룸
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x3a404c, metalness: 0.9, roughness: 0.32 });
  const abMaterials = [];
  for (const nz of spec.nozzleOffsets) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.37, 0.72, 12), nozzleMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(nz.x, nz.y, nz.z + 0.12);
    root.add(collar);

    const innerBurn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12),
      new THREE.MeshBasicMaterial({ color: isKF21 ? 0x67e8f9 : 0xfb923c })
    );
    innerBurn.rotation.x = Math.PI * 0.5;
    innerBurn.position.set(nz.x, nz.y, nz.z - 0.18);
    root.add(innerBurn);

    const abMat = new THREE.ShaderMaterial({
      name: `JetAfterburner_${spec.id}`,
      uniforms: {
        uTime: { value: 0 },
        uThrottle: { value: 0.35 },
        uInnerColor: { value: new THREE.Color(isKF21 ? 0xcffafe : 0xfef08a) },
        uOuterColor: { value: new THREE.Color(isKF21 ? 0x0ea5e9 : 0xf97316) },
      },
      vertexShader: AFTERBURNER_SHADER.vertexShader,
      fragmentShader: AFTERBURNER_SHADER.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const plumeGeo = new THREE.ConeGeometry(0.30, 3.6, 14, 6, true);
    plumeGeo.translate(0, -1.8, 0); // 노즐(0)에서 -Y로 뻗음
    const plume = new THREE.Mesh(plumeGeo, abMat);
    plume.rotation.x = -Math.PI * 0.5; // -Y -> -Z (기체 뒤쪽)
    plume.position.set(nz.x, nz.y, nz.z - 0.22);
    root.add(plume);
    abMaterials.push(abMat);
  }

  // 8. 항공 등화 (좌현 적색 · 우현 녹색 · 꼬리 백색 스트로브 · 하부 적색 비콘)
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
  navRed.position.set(-wSpan, 0.04, spec.wingtipZ);
  const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0x22f572 }));
  navGreen.position.set(wSpan, 0.04, spec.wingtipZ);
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 6), strobeMat);
  strobe.position.set(0, isKF21 ? 1.8 : 2.15, isKF21 ? -3.95 : -3.8);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), beaconMat);
  beacon.position.set(0, -0.45, 0.35);
  root.add(navRed, navGreen, strobe, beacon);

  // 9. Prandtl-Glauert 마하 1.0 음속 돌파 충격파(Vapor Cone)
  const vaporMat = new THREE.MeshBasicMaterial({
    color: 0xe2f2ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vaporGeo = new THREE.ConeGeometry(2.85, 3.8, 22, 1, true);
  vaporGeo.rotateX(Math.PI * 0.5);
  const vaporCone = new THREE.Mesh(vaporGeo, vaporMat);
  vaporCone.position.set(0, 0.05, -0.6);
  vaporCone.visible = false;
  root.add(vaporCone);

  return {
    root,
    abMaterials,
    aileronL,
    aileronR,
    stabL,
    stabR,
    strobeMat,
    beaconMat,
    vaporCone,
    vaporMat,
    livery,
  };
}

class JetContrailRibbon {
  constructor(parent, colorHex = 0xe8f4ff, maxPts = 56, width = 0.24) {
    this.maxPts = maxPts;
    this.width = width;
    this.points = new Array(maxPts);
    for (let i = 0; i < maxPts; i++) this.points[i] = new THREE.Vector3();
    this.head = 0;
    this.count = 0;

    const pos = new Float32Array(maxPts * 2 * 3);
    const alpha = new Float32Array(maxPts * 2);
    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    this.geo.setIndex(indices);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: 0.0 },
      },
      vertexShader: CONTRAIL_SHADER.vertexShader,
      fragmentShader: CONTRAIL_SHADER.fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    parent.add(this.mesh);
    this._sampleAccum = 0;
    this._tmpRight = new THREE.Vector3(1, 0, 0);
  }

  reset() {
    this.count = 0;
    this.head = 0;
    this.mat.uniforms.uOpacity.value = 0.0;
    this.geo.setDrawRange(0, 0);
  }

  push(worldPos, rightVec, dt, opacityTarget, colorHex) {
    this.mat.uniforms.uOpacity.value += (opacityTarget - this.mat.uniforms.uOpacity.value) * Math.min(1, dt * 7);
    if (colorHex !== undefined) this.mat.uniforms.uColor.value.setHex(colorHex);
    if (opacityTarget <= 0.01 && this.mat.uniforms.uOpacity.value <= 0.015) {
      this.geo.setDrawRange(0, 0);
      return;
    }

    this._sampleAccum += dt;
    if (this._sampleAccum >= 0.025 || this.count === 0) {
      this._sampleAccum = 0;
      this.points[this.head].copy(worldPos);
      this.head = (this.head + 1) % this.maxPts;
      if (this.count < this.maxPts) this.count++;
    } else if (this.count > 0) {
      const latestIdx = (this.head - 1 + this.maxPts) % this.maxPts;
      this.points[latestIdx].copy(worldPos);
    }

    if (this.count < 2) return;
    const posArr = this.geo.attributes.position.array;
    const aArr = this.geo.attributes.aAlpha.array;
    const rx = rightVec.x;
    const ry = rightVec.y;
    const rz = rightVec.z;

    for (let i = 0; i < this.count; i++) {
      // 가장 최신 점(i = 0) -> 오래된 점(i = count-1)
      const idx = (this.head - 1 - i + this.maxPts * 2) % this.maxPts;
      const pt = this.points[idx];
      const t = i / Math.max(1, this.count - 1);
      const halfW = this.width * (0.45 + t * 2.1);
      const pIdx = i * 6;
      posArr[pIdx] = pt.x - rx * halfW;
      posArr[pIdx + 1] = pt.y - ry * halfW;
      posArr[pIdx + 2] = pt.z - rz * halfW;
      posArr[pIdx + 3] = pt.x + rx * halfW;
      posArr[pIdx + 4] = pt.y + ry * halfW;
      posArr[pIdx + 5] = pt.z + rz * halfW;
      const a = Math.pow(Math.max(0, 1 - t), 1.3);
      aArr[i * 2] = a;
      aArr[i * 2 + 1] = a;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.setDrawRange(0, (this.count - 1) * 6);
  }

  dispose() {
    this.geo?.dispose();
    this.mat?.dispose();
  }
}

/**
 * 순수 아케이드 초음속 비행 물리 스텝 함수 (Node.js 단위 테스트 호환).
 */
export function stepJetKinematics(state, input, dt, spec, env = {}) {
  const stepDt = Math.max(0.001, Math.min(dt, 0.05));
  const groundY = Number.isFinite(env.groundY) ? env.groundY : 0;
  const waterLevel = Number.isFinite(env.waterLevel) ? env.waterLevel : -1.0;
  const colliders = env.landmarkColliders || [];

  const turnIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const analogX = Number.isFinite(input.analogX) ? input.analogX : 0;
  const steer = Math.abs(analogX) > 0.12 ? -analogX : turnIn;

  // W = 상승(Pitch Up), S = 하강(Pitch Down) — 도심 비행 직관성 우선
  const pitchBtn = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const analogY = Number.isFinite(input.analogY) ? input.analogY : 0;
  const pitchCmd = Math.abs(analogY) > 0.12 ? analogY : pitchBtn;

  const afterburnerReq = Boolean(input.afterburner);
  const airbrake = Boolean(input.airbrake);

  // 애프터버너 게이지 (0..100, 재충전형이라 쾌적하게 반복 사용 가능)
  let abActive = false;
  if (afterburnerReq && !airbrake && state.abFuel > 2) {
    abActive = true;
    state.abFuel = Math.max(0, state.abFuel - stepDt * 18.0);
  } else {
    state.abFuel = Math.min(100, state.abFuel + stepDt * (afterburnerReq ? 6.0 : 22.0));
  }

  // 속도 제어 (km/h)
  const targetKmh = abActive
    ? spec.maxKmh
    : airbrake
      ? spec.minKmh
      : spec.cruiseKmh;
  const accelRate = abActive ? 420 : airbrake ? 360 : 210;
  const diffKmh = targetKmh - state.kmh;
  state.kmh += Math.sign(diffKmh) * Math.min(Math.abs(diffKmh), accelRate * stepDt);

  const prevMach = state.mach;
  state.mach = state.kmh / MACH_1_KMH;
  state.crossedMach1 = prevMach < 1.0 && state.mach >= 1.0;
  if (state.crossedMach1) state.vaporTimer = 0.72;
  else if (state.vaporTimer > 0) state.vaporTimer = Math.max(0, state.vaporTimer - stepDt);

  // 요(Yaw) 회전 & 자동 뱅킹 롤 커플링
  const yawRate = 1.25 * (0.72 + 0.28 * Math.min(1, state.kmh / spec.cruiseKmh));
  state.heading += steer * yawRate * stepDt;
  const targetBank = Math.max(-1.12, Math.min(1.12, steer * 1.02));
  state.bankRoll += (targetBank - state.bankRoll) * Math.min(1, stepDt * 6.5);

  // 360° 배럴롤 곡예 애니메이션 (0.85s smooth eased)
  if (state.barrelRollTimer > 0) {
    state.barrelRollTimer = Math.max(0, state.barrelRollTimer - stepDt);
    const p = 1.0 - state.barrelRollTimer / 0.85;
    state.barrelRollOffset = (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2) * Math.PI * 2;
    if (state.barrelRollTimer <= 0) state.barrelRollOffset = 0;
  } else {
    state.barrelRollOffset = 0;
  }

  // 피치(Pitch) 클램프 (-0.82 .. +0.82 rad)
  const targetPitch = pitchCmd * 0.78;
  state.pitch += (targetPitch - state.pitch) * Math.min(1, stepDt * 4.8);
  state.pitch = Math.max(-0.82, Math.min(0.82, state.pitch));

  // 도심 경계(2050m 반경) 부드러운 자동 선회 복귀
  const distCenter = Math.hypot(state.x, state.z);
  state.perimeterWarning = distCenter > CITY_SOFT_RADIUS;
  if (state.perimeterWarning) {
    const toCenterHeading = Math.atan2(-state.x, -state.z);
    let hDiff = ((toCenterHeading - state.heading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (hDiff < -Math.PI) hDiff += Math.PI * 2;
    state.heading += hDiff * Math.min(1, stepDt * 2.2);
  }

  // 전진 속도 벡터 (로컬 +Z 기준)
  const speedU = state.kmh * KMH_TO_UNIT_S;
  const cosP = Math.cos(state.pitch);
  const sinP = Math.sin(state.pitch);
  state.vx = Math.sin(state.heading) * cosP * speedU;
  state.vy = sinP * speedU;
  state.vz = Math.cos(state.heading) * cosP * speedU;
  state.x += state.vx * stepDt;
  state.y += state.vy * stepDt;
  state.z += state.vz * stepDt;

  // GPWS 저고도 안전 보호 (한강 수면 8m / 지면 12m 최소 안전 고도)
  const minSafeY = Math.max(waterLevel + MIN_WATER_CLEARANCE, groundY + MIN_GROUND_CLEARANCE);
  state.pullUpWarning = state.y < minSafeY + 12.0;
  if (state.y < minSafeY) {
    state.y = minSafeY;
    if (state.pitch < 0.08) state.pitch = Math.min(0.32, state.pitch + stepDt * 3.8);
  }
  if (state.y > MAX_ALTITUDE) {
    state.y = MAX_ALTITUDE;
    if (state.pitch > 0) state.pitch = Math.max(-0.08, state.pitch - stepDt * 2.5);
  }

  // 초고층 랜드마크 부드러운 이탈 반발 (기체 끼임 원천 차단)
  state.bumpThisFrame = false;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (!col) continue;
    const topY = Number.isFinite(col.topY) ? col.topY : Number.isFinite(col.height) ? col.height : 0;
    if (topY < 16 || state.y > topY + 4.5) continue;
    if (Number.isFinite(col.x) && Number.isFinite(col.z) && Number.isFinite(col.radius)) {
      const dx = state.x - col.x;
      const dz = state.z - col.z;
      const minR = col.radius + 7.0;
      const d2 = dx * dx + dz * dz;
      if (d2 < minR * minR && d2 > 1e-4) {
        const d = Math.sqrt(d2);
        const push = minR - d;
        state.x += (dx / d) * push;
        state.z += (dz / d) * push;
        state.bumpThisFrame = true;
      }
    }
  }

  state.speed = speedU;
  state.abActive = abActive;
  state.airbrake = airbrake;
  state.altitude = Math.max(0, state.y - waterLevel);
  return state;
}

export class SeoulJetEngine {
  constructor(scene, terrain, options = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.landmarkColliders = options.landmarkColliders || [];
    this.active = false;
    this.specIndex = 0;
    this.spec = SEOUL_JET_SPECS[0];

    this.group = new THREE.Group();
    this.group.name = "SeoulFighterJetSystem";
    this.scene.add(this.group);

    this.state = {
      x: -600,
      y: 135,
      z: 180,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 55,
      kmh: 680,
      mach: 680 / MACH_1_KMH,
      heading: 0.4,
      pitch: 0,
      bankRoll: 0,
      barrelRollTimer: 0,
      barrelRollOffset: 0,
      abFuel: 100,
      abActive: false,
      airbrake: false,
      smokeActive: false,
      pullUpWarning: false,
      perimeterWarning: false,
      crossedMach1: false,
      vaporTimer: 0,
      bumpThisFrame: false,
      altitude: 135,
      inLowRiverSkim: false,
    };

    // 서울 상공 순찰 루프 (여의도 -> 남산 -> 강남 -> 롯데타워 -> 한강)
    this._patrolCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1280, 132, 120),
      new THREE.Vector3(-420, 145, -420),
      new THREE.Vector3(380, 152, -260),
      new THREE.Vector3(1180, 148, 220),
      new THREE.Vector3(1580, 165, 580),
      new THREE.Vector3(680, 138, 860),
      new THREE.Vector3(-560, 128, 620),
    ], true, "centripetal", 0.35);
    this._patrolT = 0.12;
    this._time = 0;

    this._visuals = SEOUL_JET_SPECS.map((sp) => {
      const v = buildJetVisual(sp);
      v.root.visible = false;
      this.group.add(v.root);
      return v;
    });
    this._activeVisual = this._visuals[0];
    this._activeVisual.root.visible = true;

    // 윙팁 콘트레일 리본 2줄 + 블랙이글스 중앙 에어쇼 연막 리본 1줄
    this._trailL = new JetContrailRibbon(this.group, 0xf1f5f9, 58, 0.22);
    this._trailR = new JetContrailRibbon(this.group, 0xf1f5f9, 58, 0.22);
    this._trailC = new JetContrailRibbon(this.group, 0xfef08a, 64, 0.52);

    this._reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    this._tmpRight = new THREE.Vector3();
    this._tmpPosL = new THREE.Vector3();
    this._tmpPosR = new THREE.Vector3();
    this._tmpPosC = new THREE.Vector3();
    this._tmpPatrolP = new THREE.Vector3();
    this._tmpPatrolTan = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");
    this._nozzleWorldPool = [new THREE.Vector3(), new THREE.Vector3()];
    this._emitState = {
      active: false,
      abActive: false,
      smokeActive: false,
      inLowRiverSkim: false,
      nozzlePositions: [],
      jetPos: { x: 0, y: 0, z: 0 },
      velX: 0,
      velY: 0,
      velZ: 0,
      smokeColors: this.spec.smokeColors,
    };
  }

  _groundY(x, z) {
    if (!this.terrain?.getHeightAt) return 0;
    const h = this.terrain.getHeightAt(x, z);
    return Number.isFinite(h) ? h : 0;
  }

  enterJet(x, z, heading = 0, groundY = null) {
    this.active = true;
    const gy = Number.isFinite(groundY) ? groundY : this._groundY(x, z);
    const startY = Math.max(this.terrain?.waterLevel ?? -1, gy) + 52;
    Object.assign(this.state, {
      x: Number.isFinite(x) ? x : 487.3,
      y: startY,
      z: Number.isFinite(z) ? z : 622.7,
      heading: Number.isFinite(heading) ? heading : 0.0,
      pitch: 0.06,
      bankRoll: 0,
      barrelRollTimer: 0,
      barrelRollOffset: 0,
      kmh: this.spec.cruiseKmh,
      mach: this.spec.cruiseKmh / MACH_1_KMH,
      abFuel: 100,
      abActive: false,
      airbrake: false,
      pullUpWarning: false,
      perimeterWarning: false,
      crossedMach1: false,
      vaporTimer: 0,
      bumpThisFrame: false,
      altitude: startY - (this.terrain?.waterLevel ?? -1),
    });
    this._trailL.reset();
    this._trailR.reset();
    this._trailC.reset();
    this._syncVisualTransform();
    this._syncEmitState();
  }

  exitJet() {
    this.active = false;
    this.state.abActive = false;
    this.state.airbrake = false;
    this.state.crossedMach1 = false;
    this.state.vaporTimer = 0;

    // 한강 한가운데 착륙 방지: 현재 위치가 수면이면 강남/여의도 안전 지면 좌표로 복귀
    let lx = this.state.x;
    let lz = this.state.z;
    if (sampleSeoulRiverCarve(lx, lz) < -0.05) {
      lx = 487.3;
      lz = 622.7;
    }
    return { x: lx, y: Math.max(0.2, this._groundY(lx, lz)), z: lz };
  }

  cycleJet(dir = 1) {
    this.specIndex = (this.specIndex + dir + SEOUL_JET_SPECS.length) % SEOUL_JET_SPECS.length;
    this.spec = SEOUL_JET_SPECS[this.specIndex];
    for (let i = 0; i < this._visuals.length; i++) {
      this._visuals[i].root.visible = i === this.specIndex;
    }
    this._activeVisual = this._visuals[this.specIndex];
    this._emitState.smokeColors = this.spec.smokeColors;
    this._trailL.reset();
    this._trailR.reset();
    this._trailC.reset();
    this._syncVisualTransform();
    this._syncEmitState();
    return this.spec;
  }

  triggerBarrelRollAndSmoke() {
    if (!this.active) return { barrelRoll: false, smokeActive: false };
    this.state.smokeActive = !this.state.smokeActive;
    if (this.state.barrelRollTimer <= 0) {
      this.state.barrelRollTimer = 0.85;
    }
    return { barrelRoll: true, smokeActive: this.state.smokeActive };
  }

  _syncVisualTransform() {
    const v = this._activeVisual;
    if (!v) return;
    const s = this.state;
    v.root.position.set(s.x, s.y, s.z);
    // 로컬 +Z 전방 기준: yaw(heading) -> pitch(-s.pitch: +pitch는 코를 +Y 상향으로 들기) -> roll
    this._euler.set(-s.pitch, s.heading, -(s.bankRoll + s.barrelRollOffset), "YXZ");
    v.root.quaternion.setFromEuler(this._euler);
    v.root.updateMatrixWorld(true);

    // 가동 조종면(에일러론 / 수평미익)
    v.aileronL.rotation.x = THREE.MathUtils.clamp(-s.bankRoll * 0.45, -0.4, 0.4);
    v.aileronR.rotation.x = THREE.MathUtils.clamp(s.bankRoll * 0.45, -0.4, 0.4);
    v.stabL.rotation.x = THREE.MathUtils.clamp(-s.pitch * 0.35, -0.35, 0.35);
    v.stabR.rotation.x = THREE.MathUtils.clamp(-s.pitch * 0.35, -0.35, 0.35);
  }

  update(dt, input = {}, env = {}) {
    const stepDt = Math.max(0.001, Math.min(dt, 0.05));
    this._time += stepDt;

    if (this.active) {
      const gy = this._groundY(this.state.x, this.state.z);
      stepJetKinematics(this.state, input, stepDt, this.spec, {
        groundY: gy,
        waterLevel: this.terrain?.waterLevel ?? -1.0,
        landmarkColliders: this.landmarkColliders,
      });
      this.state.inLowRiverSkim =
        sampleSeoulRiverCarve(this.state.x, this.state.z) < -0.05 &&
        this.state.y - (this.terrain?.waterLevel ?? -1.0) <= 22.0;
    } else {
      // 비탑승 시 서울 상공 저공 순찰 비행
      const curveLen = Math.max(1000, this._patrolCurve.getLength());
      this._patrolT = (this._patrolT + (stepDt * 52.0) / curveLen) % 1.0;
      this._patrolCurve.getPointAt(this._patrolT, this._tmpPatrolP);
      this._patrolCurve.getTangentAt(this._patrolT, this._tmpPatrolTan);
      this.state.x = this._tmpPatrolP.x;
      this.state.y = this._tmpPatrolP.y;
      this.state.z = this._tmpPatrolP.z;
      this.state.heading = Math.atan2(this._tmpPatrolTan.x, this._tmpPatrolTan.z);
      this.state.pitch = Math.asin(THREE.MathUtils.clamp(this._tmpPatrolTan.y, -0.5, 0.5));
      this.state.bankRoll = Math.sin(this._time * 0.35) * 0.24;
      this.state.barrelRollOffset = 0;
      this.state.kmh = 540;
      this.state.mach = 540 / MACH_1_KMH;
      this.state.abActive = false;
      this.state.smokeActive = false;
      this.state.vaporTimer = 0;
      this.state.inLowRiverSkim = false;
    }

    this._syncVisualTransform();

    // 애프터버너 플룸 + 항공 등화 스트로브 + 마하 1.0 베이퍼 콘 업데이트
    const v = this._activeVisual;
    const throttle = this.state.abActive
      ? 1.0
      : THREE.MathUtils.clamp(this.state.kmh / this.spec.maxKmh, 0.2, 0.72);
    for (let i = 0; i < v.abMaterials.length; i++) {
      v.abMaterials[i].uniforms.uTime.value = this._time;
      v.abMaterials[i].uniforms.uThrottle.value = throttle;
    }
    const strobeOn = Math.floor(this._time * 2.5) % 4 === 0;
    v.strobeMat.color.setHex(strobeOn ? 0xffffff : 0x334155);
    const beaconOn = Math.sin(this._time * 4.5) > 0.35;
    v.beaconMat.color.setHex(beaconOn ? 0xff2b2b : 0x3b0d0d);

    const showVapor = !this._reducedMotion && this.state.vaporTimer > 0.01;
    v.vaporCone.visible = showVapor;
    if (showVapor) {
      const vt = this.state.vaporTimer / 0.72;
      v.vaporMat.opacity = Math.sin(vt * Math.PI) * 0.42;
      const sc = 0.85 + (1.0 - vt) * 0.55;
      v.vaporCone.scale.set(sc, sc, 1.0 + (1.0 - vt) * 0.25);
    }

    // 윙팁 콘트레일 및 블랙이글스 연막 리본 업데이트
    this._tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion).normalize();
    this._tmpPosL.set(-this.spec.wingtipX, 0.0, this.spec.wingtipZ).applyMatrix4(v.root.matrixWorld);
    this._tmpPosR.set(this.spec.wingtipX, 0.0, this.spec.wingtipZ).applyMatrix4(v.root.matrixWorld);
    this._tmpPosC.set(0, 0.04, this.spec.nozzleOffsets[0].z - 0.55).applyMatrix4(v.root.matrixWorld);

    const tipOpacity = this.active
      ? (this.state.smokeActive ? 0.72 : Math.abs(this.state.bankRoll) > 0.32 || this.state.abActive ? 0.46 : 0.18)
      : 0.22;
    const isNight = Boolean(env.isNight);
    const tipColorL = this.state.smokeActive ? this.spec.smokeColors[0] : (isNight ? 0x93c5fd : 0xf8fafc);
    const tipColorR = this.state.smokeActive ? this.spec.smokeColors[2] : (isNight ? 0x93c5fd : 0xf8fafc);
    this._trailL.push(this._tmpPosL, this._tmpRight, stepDt, tipOpacity, tipColorL);
    this._trailR.push(this._tmpPosR, this._tmpRight, stepDt, tipOpacity, tipColorR);
    this._trailC.push(
      this._tmpPosC,
      this._tmpRight,
      stepDt,
      this.active && this.state.smokeActive ? 0.65 : 0.0,
      this.spec.smokeColors[1]
    );

    // Zero-GC 파티클 방출 상태 갱신
    this._syncEmitState();
  }

  _syncEmitState() {
    const v = this._activeVisual;
    if (!v) return;
    this._emitState.active = this.active;
    this._emitState.abActive = this.state.abActive;
    this._emitState.smokeActive = this.state.smokeActive;
    this._emitState.inLowRiverSkim = this.state.inLowRiverSkim;
    this._emitState.jetPos.x = this.state.x;
    this._emitState.jetPos.y = this.state.y;
    this._emitState.jetPos.z = this.state.z;
    this._emitState.velX = this.state.vx;
    this._emitState.velY = this.state.vy;
    this._emitState.velZ = this.state.vz;
    this._emitState.nozzlePositions.length = 0;
    for (let i = 0; i < this.spec.nozzleOffsets.length; i++) {
      const nz = this.spec.nozzleOffsets[i];
      const wp = this._nozzleWorldPool[i];
      wp.set(nz.x, nz.y, nz.z - 0.85).applyMatrix4(v.root.matrixWorld);
      this._emitState.nozzlePositions.push(wp);
    }
  }

  getTelemetry() {
    const s = this.state;
    const hdgDeg = (((s.heading * 180) / Math.PI) % 360 + 360) % 360;
    return {
      active: this.active,
      specId: this.spec.id,
      name: this.spec.name,
      subtitle: this.spec.subtitle,
      accentHex: this.spec.accentHex,
      x: s.x,
      y: s.y,
      z: s.z,
      kmh: Math.round(s.kmh),
      mach: Number(s.mach.toFixed(2)),
      altitude: Math.round(s.altitude),
      headingDeg: Math.round(hdgDeg),
      pitchDeg: Math.round((s.pitch * 180) / Math.PI),
      bankDeg: Math.round(((s.bankRoll + s.barrelRollOffset) * 180) / Math.PI),
      abFuel: Math.round(s.abFuel),
      abActive: Boolean(s.abActive),
      airbrake: Boolean(s.airbrake),
      smokeActive: Boolean(s.smokeActive),
      pullUpWarning: Boolean(s.pullUpWarning),
      perimeterWarning: Boolean(s.perimeterWarning),
      crossedMach1: Boolean(s.crossedMach1),
      inLowRiverSkim: Boolean(s.inLowRiverSkim),
      cockpitEye: this.spec.cockpitEye,
      rootQuaternion: this._activeVisual?.root.quaternion,
      rootMatrixWorld: this._activeVisual?.root.matrixWorld,
    };
  }

  getParticleEmissionState() {
    return this._emitState;
  }

  getVolumetricExclusionObjects() {
    return [this._trailL.mesh, this._trailR.mesh, this._trailC.mesh];
  }

  dispose() {
    this._trailL.dispose();
    this._trailR.dispose();
    this._trailC.dispose();
    for (const v of this._visuals) {
      v.livery?.dispose?.();
      v.root.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
          else obj.material?.dispose?.();
        }
      });
    }
    this.scene.remove(this.group);
  }
}
