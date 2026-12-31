import * as THREE from "three";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { SEOUL_BRIDGE_DECK_OFFSET } from "./SeoulMapData.js";

/**
 * 위클리 서울 3D — 10대 핵심 수경·분수 통합 GPU 엔진 (Zero-GC)
 * - 석촌호수 동호 대형 음악분수, 롯데 아레나광장 바닥분수, 잠실한강공원 사각분수,
 *   반포대교 달빛무지개분수(240u 양측 교량 포물선 워터커튼 GLSL), 광화문 이순신 명량분수,
 *   서울광장 바닥분수, 서울숲 거울연못 분수, 뚝섬 음악분수, 여의도 물빛광장 분수,
 *   예술의전당 세계음악분수 통합 구동.
 */

export const SEOUL_FOUNTAINS = [
  {
    id: "fountain-seokchon-music",
    name: "석촌호수 동호 음악분수",
    info: "잠실 석촌호수 동호 수면 위 3단 포물선 워터젯과 야간 RGB 수중 조명이 펼쳐지는 대형 음악분수! E키로 음악분수 쇼를 시작할 수 있습니다.",
    x: 1826.0,
    z: 378.0,
    kind: "music_lake",
    radius: 10.5,
    maxHeight: 16.5,
    rings: [0, 4.8, 9.2],
    nozzles: 32,
    interactRadius: 28,
    baseColor: [0.82, 0.96, 1.0],
    waterSurface: true,
  },
  {
    id: "fountain-lotte-arena",
    name: "롯데월드타워 아레나광장 분수대",
    info: "롯데월드타워 남측 아레나광장의 16노즐 리드미컬 화강암 바닥분수와 야간 경관 조명!",
    x: 1809.8,
    z: 322.0,
    kind: "plaza_floor",
    radius: 6.4,
    maxHeight: 6.2,
    rings: [2.2, 5.2],
    nozzles: 16,
    interactRadius: 22,
    baseColor: [0.76, 0.95, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-jamsil-hangang",
    name: "잠실한강공원 사각분수",
    info: "잠실한강공원 선착장 인근 사각 워터플라자 분수대!",
    x: 1483.2,
    z: 192.0,
    kind: "plaza_square",
    radius: 5.8,
    maxHeight: 5.5,
    rings: [2.0, 4.8],
    nozzles: 14,
    interactRadius: 20,
    baseColor: [0.72, 0.93, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-banpo-rainbow",
    name: "반포대교 달빛무지개분수",
    info: "세계 최장 교량 분수! 반포대교 양측에서 한강 수면으로 쏟아지는 포물선 워터커튼과 7색 무지개 조명 쇼!",
    x: -70.6,
    z: 244.2,
    kind: "bridge_rainbow",
    x1: -62.7,
    z1: 110.1,
    x2: -81.5,
    z2: 372.0,
    width: 11.2,
    radius: 26,
    maxHeight: 5.0,
    nozzles: 0,
    interactRadius: 42,
    baseColor: [0.74, 0.94, 1.0],
    waterSurface: true,
  },
  {
    id: "fountain-gwanghwamun-myeongryang",
    name: "광화문광장 이순신 명량분수",
    info: "충무공 이순신 장군 동상 앞 12·23 전승을 기념하는 역동적인 바닥분수!",
    x: -407.9,
    z: -1018.0,
    kind: "plaza_floor",
    radius: 5.2,
    maxHeight: 5.0,
    rings: [2.8, 4.6],
    nozzles: 14,
    interactRadius: 18,
    baseColor: [0.76, 0.94, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-seoul-plaza",
    name: "서울광장 바닥분수",
    info: "서울시청 앞 타원형 잔디광장의 여름철 대표 시민 바닥분수!",
    x: -390.2,
    z: -879.1,
    kind: "plaza_floor",
    radius: 5.0,
    maxHeight: 4.8,
    rings: [1.8, 4.2],
    nozzles: 12,
    interactRadius: 18,
    baseColor: [0.74, 0.94, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-seoulforest-mirror",
    name: "서울숲 거울연못 바닥분수",
    info: "성수 서울숲 중앙 거울연못과 리드미컬 워터젯 바닥분수!",
    x: 660.4,
    z: -408.5,
    kind: "plaza_floor",
    radius: 6.2,
    maxHeight: 6.0,
    rings: [2.4, 5.2],
    nozzles: 16,
    interactRadius: 22,
    baseColor: [0.72, 0.96, 0.98],
    waterSurface: false,
  },
  {
    id: "fountain-ttukseom-music",
    name: "뚝섬한강공원 음악분수",
    info: "자벌레 전망대 옆 한강 수변을 수놓는 뚝섬 음악분수!",
    x: 1227.1,
    z: -73.3,
    kind: "music_plaza",
    radius: 7.4,
    maxHeight: 9.2,
    rings: [0, 3.6, 6.4],
    nozzles: 22,
    interactRadius: 24,
    baseColor: [0.7, 0.94, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-yeouido-waterlight",
    name: "여의도 한강공원 물빛광장 분수",
    info: "마포대교 남단 여의도 한강공원 피아노물길과 물빛광장 분수!",
    x: -1183.0,
    z: -53.3,
    kind: "plaza_floor",
    radius: 6.0,
    maxHeight: 5.8,
    rings: [2.2, 5.0],
    nozzles: 14,
    interactRadius: 22,
    baseColor: [0.74, 0.94, 1.0],
    waterSurface: false,
  },
  {
    id: "fountain-sac-music",
    name: "예술의전당 세계음악분수",
    info: "오페라하우스 앞 갓 지붕을 배경으로 클래식 선율에 맞춰 춤추는 세계음악분수!",
    x: 208.4,
    z: 1068.0,
    kind: "music_plaza",
    radius: 7.2,
    maxHeight: 10.0,
    rings: [0, 3.4, 6.2],
    nozzles: 20,
    interactRadius: 24,
    baseColor: [0.76, 0.94, 1.0],
    waterSurface: false,
  },
];

const WATER_JET_SHADER = {
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    attribute vec3 aColor;
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      vAlpha = aAlpha;
      vColor = aColor;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      float dist = max(1.0, -mvPosition.z);
      gl_PointSize = clamp(aSize * (360.0 / dist), 1.5, 42.0);
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      vec2 c = gl_PointCoord - vec2(0.5);
      float d = length(c) * 2.0;
      if (d > 1.0) discard;
      float soft = 1.0 - smoothstep(0.15, 1.0, d);
      float core = 1.0 - smoothstep(0.0, 0.45, d);
      float alpha = clamp(vAlpha * (soft * 0.72 + core * 0.28), 0.0, 1.0);
      vec3 col = mix(vColor, vec3(1.0), core * 0.35);
      gl_FragColor = vec4(col, alpha);
    }
  `,
};

const BANPO_CURTAIN_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform float uTime;
    uniform float uNight;
    uniform float uShowBoost;
    varying vec2 vUv;

    vec3 rainbow(float t) {
      vec3 a = vec3(0.55, 0.55, 0.62);
      vec3 b = vec3(0.45, 0.45, 0.38);
      vec3 c = vec3(1.0, 1.0, 1.0);
      vec3 d = vec3(0.00, 0.33, 0.67);
      return a + b * cos(6.28318 * (c * t + d));
    }

    void main() {
      // vUv.x: along bridge span (0..1), vUv.y: 0=nozzle at deck -> 1=river splash
      float stream = sin(vUv.x * 260.0) * 0.5 + 0.5;
      float jetMask = smoothstep(0.22, 0.82, stream);
      float fall = fract(vUv.y * 5.0 - uTime * (1.8 + uShowBoost * 0.9) + sin(vUv.x * 48.0) * 0.35);
      float droplet = 0.55 + 0.45 * sin(fall * 6.28318);
      float endFade = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
      float splash = smoothstep(0.82, 1.0, vUv.y);
      float topFade = smoothstep(0.0, 0.08, vUv.y);

      vec3 dayWater = mix(vec3(0.76, 0.92, 1.0), vec3(0.95, 0.99, 1.0), splash);
      vec3 nightCol = rainbow(vUv.x * 2.2 - uTime * (0.22 + uShowBoost * 0.25));
      vec3 col = mix(dayWater, mix(dayWater * 0.45, nightCol * (1.45 + uShowBoost * 0.45), 0.82), uNight);
      col += vec3(0.88, 0.96, 1.0) * splash * 0.45;

      float alpha = endFade * topFade * (jetMask * droplet * 0.68 + splash * 0.48);
      alpha *= mix(0.68, 0.92, uNight) * (1.0 + uShowBoost * 0.22);
      if (alpha < 0.02) discard;
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
    }
  `,
};

export class SeoulFountainSystem {
  constructor(scene, terrainEngine, nightGlowMats = []) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.nightGlowMats = nightGlowMats;
    this.group = new THREE.Group();
    this.group.name = "Seoul_Fountains_System";
    this.group.userData.isDynamic = true;
    this.scene.add(this.group);

    this._time = 0;
    this._fountains = [];
    this._showTimers = new Map();
    this._banpoUniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uShowBoost: { value: 0 },
    };
    this._nozzleGlowMats = [];
    this._interactiveSpots = [];

    // 1. Build physical basins, nozzle rings & Banpo bridge arc curtains
    this._buildBasinsAndNozzles();
    this._buildBanpoRainbowCurtains();

    // 2. Allocate single Zero-GC GPU particle pool for all water-jet fountains
    this._buildJetParticlePool();
  }

  _groundY(x, z, waterSurface = false) {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    if (waterSurface) return waterY + 0.08;
    if (!this.terrain) return 0.14;
    return Math.max(waterY + 0.18, this.terrain.getHeightAt(x, z) + 0.12);
  }

  _buildBasinsAndNozzles() {
    const graniteMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.78,
      metalness: 0.12,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.36,
      metalness: 0.75,
    });
    const poolWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e6b91,
      roughness: 0.08,
      metalness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.86,
    });

    for (const def of SEOUL_FOUNTAINS) {
      const y = this._groundY(def.x, def.z, def.waterSurface);
      const entry = {
        ...def,
        y,
        nozzlePoints: [],
        ringGlowMat: null,
      };

      this._interactiveSpots.push({
        id: def.id,
        kind: "seoul_landmark",
        action: "fountain_show",
        fountainId: def.id,
        label: `${def.name} · 분수 쇼`,
        info: def.info,
        pos: new THREE.Vector3(def.x, y, def.z),
        x: def.x,
        y,
        z: def.z,
        radius: def.interactRadius || 24,
      });

      if (def.kind === "bridge_rainbow") {
        this._fountains.push(entry);
        continue;
      }

      const root = new THREE.Group();
      root.position.set(def.x, y, def.z);
      root.name = `FountainBasin_${def.id}`;

      const glowMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.3,
      });
      this._nozzleGlowMats.push(glowMat);
      this.nightGlowMats.push(glowMat);
      entry.ringGlowMat = glowMat;

      if (def.kind === "plaza_square") {
        const outer = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 2.1, 0.36, def.radius * 2.1), graniteMat);
        outer.position.y = 0.18;
        const inner = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 1.85, 0.38, def.radius * 1.85), poolWaterMat);
        inner.position.y = 0.19;
        const ledFrame = new THREE.Mesh(new THREE.BoxGeometry(def.radius * 1.9, 0.14, def.radius * 1.9), glowMat);
        ledFrame.position.y = 0.38;
        root.add(outer, inner, ledFrame);
      } else if (def.kind === "music_lake") {
        // Floating pontoon ring on Seokchon Lake surface
        const pontoonOuter = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 0.9, 0.42, 10, 36), darkMetalMat);
        pontoonOuter.rotation.x = Math.PI * 0.5;
        pontoonOuter.position.y = 0.15;
        const pontoonInner = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 0.46, 0.34, 10, 28), darkMetalMat);
        pontoonInner.rotation.x = Math.PI * 0.5;
        pontoonInner.position.y = 0.18;
        const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.5, 18), darkMetalMat);
        centerHub.position.y = 0.22;
        const ledRing = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 0.9, 0.16, 8, 36), glowMat);
        ledRing.rotation.x = Math.PI * 0.5;
        ledRing.position.y = 0.44;
        root.add(pontoonOuter, pontoonInner, centerHub, ledRing);
      } else {
        // Circular granite curb + reflective water basin + LED underwater trim
        const curb = new THREE.Mesh(new THREE.CylinderGeometry(def.radius * 1.06, def.radius * 1.1, 0.36, 28), graniteMat);
        curb.position.y = 0.18;
        const pool = new THREE.Mesh(new THREE.CylinderGeometry(def.radius * 0.94, def.radius * 0.94, 0.38, 28), poolWaterMat);
        pool.position.y = 0.19;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(def.radius * 0.72, 0.14, 8, 28), glowMat);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.y = 0.4;
        root.add(curb, pool, ring);
      }

      // Compute deterministic nozzle positions
      const rings = def.rings || [0, def.radius * 0.65];
      let remaining = def.nozzles;
      rings.forEach((r, rIdx) => {
        if (r <= 0.1) {
          entry.nozzlePoints.push({ ox: 0, oz: 0, ring: rIdx, angle: 0, radialOut: 0 });
          remaining = Math.max(0, remaining - 1);
        } else {
          const share = rIdx === rings.length - 1 ? remaining : Math.max(4, Math.floor(remaining * 0.45));
          remaining = Math.max(0, remaining - share);
          for (let i = 0; i < share; i++) {
            const ang = (i / share) * Math.PI * 2;
            entry.nozzlePoints.push({
              ox: Math.cos(ang) * r,
              oz: Math.sin(ang) * r,
              ring: rIdx,
              angle: ang,
              radialOut: r / Math.max(1, def.radius),
            });
          }
        }
      });

      this.group.add(root);
      this._fountains.push(entry);
    }
  }

  _buildBanpoRainbowCurtains() {
    const def = SEOUL_FOUNTAINS.find((f) => f.kind === "bridge_rainbow");
    if (!def) return;
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const deckY = waterY + SEOUL_BRIDGE_DECK_OFFSET + 0.05;
    const dx = def.x2 - def.x1;
    const dz = def.z2 - def.z1;
    const totalLen = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const spanLen = totalLen * 0.78;
    const hw = def.width * 0.5 + 0.45;
    const outReach = 7.4; // wider parabolic water reach from realistic elevated Banpo deck!
    const segsX = 48;
    const segsY = 10;

    const curtainGroup = new THREE.Group();
    curtainGroup.position.set((def.x1 + def.x2) * 0.5, 0, (def.z1 + def.z2) * 0.5);
    curtainGroup.rotation.y = yaw;
    curtainGroup.name = "Banpo_Moonlight_Rainbow_Curtains";

    const mat = new THREE.ShaderMaterial({
      name: "BanpoRainbowWaterCurtainMat",
      uniforms: this._banpoUniforms,
      vertexShader: BANPO_CURTAIN_SHADER.vertexShader,
      fragmentShader: BANPO_CURTAIN_SHADER.fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });

    for (const side of [-1, 1]) {
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let iy = 0; iy <= segsY; iy++) {
        const v = iy / segsY; // 0 = deck nozzle, 1 = water surface
        const xLocal = side * (hw + v * outReach);
        // Parabolic arc peaking slightly above deck then dropping into river
        const yArc = deckY + Math.sin(v * Math.PI) * 0.85 - v * v * (deckY - (waterY + 0.06));
        for (let ix = 0; ix <= segsX; ix++) {
          const u = ix / segsX;
          const zLocal = (u - 0.5) * spanLen;
          positions.push(xLocal, yArc, zLocal);
          uvs.push(u, v);
        }
      }
      const stride = segsX + 1;
      for (let iy = 0; iy < segsY; iy++) {
        for (let ix = 0; ix < segsX; ix++) {
          const a = iy * stride + ix;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = true;
      curtainGroup.add(mesh);
    }

    this.group.add(curtainGroup);
  }

  _buildJetParticlePool() {
    // Each nozzle renders 8 vertical droplets along its parabolic trajectory = zero spawn/GC!
    this._dropletsPerNozzle = 8;
    let totalDroplets = 0;
    for (const f of this._fountains) {
      f._poolStart = totalDroplets;
      f._poolCount = f.nozzlePoints.length * this._dropletsPerNozzle;
      totalDroplets += f._poolCount;
    }

    this._totalDroplets = Math.max(1, totalDroplets);
    this._pos = new Float32Array(this._totalDroplets * 3);
    this._col = new Float32Array(this._totalDroplets * 3);
    this._size = new Float32Array(this._totalDroplets);
    this._alpha = new Float32Array(this._totalDroplets);

    for (let i = 0; i < this._totalDroplets; i++) {
      this._pos[i * 3 + 1] = -9999;
      this._size[i] = 0.01;
      this._alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this._col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this._size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this._alpha, 1));

    const mat = new THREE.ShaderMaterial({
      name: "SeoulFountainWaterJets",
      vertexShader: WATER_JET_SHADER.vertexShader,
      fragmentShader: WATER_JET_SHADER.fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this._points = new THREE.Points(geo, mat);
    this._points.name = "SeoulFountainJetPoints";
    this._points.frustumCulled = false;
    this.group.add(this._points);
  }

  triggerShow(fountainId = null, durationSec = 18.0) {
    if (!fountainId) {
      for (const f of this._fountains) this._showTimers.set(f.id, durationSec);
      return true;
    }
    const found = this._fountains.find((f) => f.id === fountainId);
    if (!found) return false;
    this._showTimers.set(found.id, durationSec);
    return true;
  }

  getInteractiveSpots() {
    return this._interactiveSpots;
  }

  getStats() {
    return {
      fountainCount: this._fountains.length,
      totalDroplets: this._totalDroplets,
      activeShows: Array.from(this._showTimers.entries()).filter(([, t]) => t > 0).length,
    };
  }

  update(dt, isNight = false, camPos = null) {
    const step = Math.min(Math.max(0, Number(dt) || 0), 0.05);
    this._time += step;

    for (const [id, rem] of this._showTimers.entries()) {
      if (rem > 0) this._showTimers.set(id, Math.max(0, rem - step));
    }

    const banpoBoost = (this._showTimers.get("fountain-banpo-rainbow") || 0) > 0 ? 1.0 : 0.0;
    this._banpoUniforms.uTime.value = this._time;
    this._banpoUniforms.uNight.value = isNight ? 1.0 : 0.0;
    this._banpoUniforms.uShowBoost.value += (banpoBoost - this._banpoUniforms.uShowBoost.value) * Math.min(1, step * 3.0);

    const pos = this._pos;
    const col = this._col;
    const size = this._size;
    const alpha = this._alpha;
    const dpn = this._dropletsPerNozzle;
    const t = this._time;
    let dirty = false;

    for (const f of this._fountains) {
      if (f._poolCount <= 0) continue;
      const dist = camPos ? Math.hypot(camPos.x - f.x, camPos.z - f.z) : 0;
      const active = dist <= 560;
      const showRem = this._showTimers.get(f.id) || 0;
      const isShow = showRem > 0;
      const showMult = isShow ? 1.38 : 1.0;

      // Update underwater RGB ring glow at night or during show
      if (f.ringGlowMat) {
        if (isNight || isShow) {
          const hue = (t * (isShow ? 0.28 : 0.08) + f.x * 0.001) % 1;
          f.ringGlowMat.emissive.setHSL(hue, 0.85, 0.55);
          f.ringGlowMat.emissiveIntensity = isShow ? 1.85 : 1.15;
        } else {
          f.ringGlowMat.emissive.setHex(0x0ea5e9);
          f.ringGlowMat.emissiveIntensity = 0.25;
        }
      }

      if (!active) {
        if (!f._culled) {
          for (let k = 0; k < f._poolCount; k++) {
            const idx = f._poolStart + k;
            alpha[idx] = 0;
            pos[idx * 3 + 1] = -9999;
          }
          f._culled = true;
          dirty = true;
        }
        continue;
      }
      f._culled = false;
      dirty = true;

      const lodSkip = dist > 300 ? 2 : 1;
      const isMusic = f.kind === "music_lake" || f.kind === "music_plaza";

      for (let ni = 0; ni < f.nozzlePoints.length; ni++) {
        const nz = f.nozzlePoints[ni];
        const wave = isMusic
          ? 0.55 + 0.45 * Math.sin(t * (isShow ? 4.2 : 2.1) - nz.ring * 1.1 + nz.angle * 2.0)
          : 0.62 + 0.38 * Math.sin(t * 2.4 + ni * 0.7);
        const tierFactor = nz.ring === 0 ? 1.0 : nz.ring === 1 ? 0.74 : 0.54;
        const peakH = f.maxHeight * tierFactor * wave * showMult;
        const tiltDist = nz.ring === 0 ? 0.0 : (isMusic ? 2.6 : 1.1) * nz.radialOut;
        const dirX = Math.cos(nz.angle);
        const dirZ = Math.sin(nz.angle);

        // Color palette: bright sky-white by day, dynamic RGB spectrum at night / show
        let r = f.baseColor[0], g = f.baseColor[1], b = f.baseColor[2];
        if (isNight || isShow) {
          const ph = t * (isShow ? 2.8 : 0.9) + nz.angle + nz.ring * 0.8;
          r = 0.58 + 0.42 * Math.sin(ph);
          g = 0.62 + 0.38 * Math.sin(ph + 2.094);
          b = 0.74 + 0.26 * Math.sin(ph + 4.188);
        }

        for (let di = 0; di < dpn; di++) {
          const idx = f._poolStart + ni * dpn + di;
          if (lodSkip > 1 && (di & 1) === 1) {
            alpha[idx] = 0;
            continue;
          }
          // Continuous normalized flight phase u in [0, 1]
          const u = ((t * (1.35 + nz.ring * 0.15) + di / dpn + ni * 0.07) % 1 + 1) % 1;
          const arcY = 4.0 * u * (1.0 - u) * peakH;
          const outward = u * tiltDist;
          pos[idx * 3] = f.x + nz.ox + dirX * outward;
          pos[idx * 3 + 1] = f.y + 0.35 + arcY;
          pos[idx * 3 + 2] = f.z + nz.oz + dirZ * outward;

          col[idx * 3] = r;
          col[idx * 3 + 1] = g;
          col[idx * 3 + 2] = b;

          // Mist expands near apex & splashdown
          size[idx] = (isMusic ? 2.15 : 1.45) * (0.7 + 0.85 * Math.sin(u * Math.PI)) * (isShow ? 1.25 : 1.0);
          alpha[idx] = (isNight ? 0.90 : 0.82) * Math.sin(u * Math.PI);
        }
      }
    }

    if (dirty) {
      const g = this._points.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.aColor.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
    }
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
