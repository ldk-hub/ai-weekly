import * as THREE from "three";
import { buildJetVisual } from "./SeoulJetVisuals.js";
import { HanRiverFestivalFlight } from "./HanRiverFestivalFlight.js";
import { bearingDegFromDelta, normalizeDeg360 } from "./SeoulCompassAndWaypoint.js";
import { getDistanceBeyondSeoulMap, sampleSeoulRiverCarve, SEOUL_WORLD_SIZE } from "./SeoulMapData.js";

/**
 * 위클리 서울 3D — 도심 초음속 전투기 비행 엔진 (KAI KF-21 보라매 · KAI T-50B 블랙이글스)
 *
 * 실측 레퍼런스 비례:
 * - KF-21 보라매: 전장 16.9m × 전폭 11.2m × 전고 4.7m (1.51:1)
 *   특징: 차인(Chined) 스텔스 기수 로프트, 양측 캐럿 흡입구, LERX + 후퇴 주익, 약 22° 외경사 쌍수직미익, 쌍발 톱니 노즐
 * - T-50B 블랙이글스: 전장 13.14m × 전폭 9.45m × 전고 4.78m (1.39:1)
 *   특징: 유광 블랙/골드/화이트 도장, 계단식 복좌(Tandem) 캐노피, 단일 수직미익, 단발 애프터버너, 윙팁 스모크 캐니스터
 */

const MACH_1_KMH = 1225;
const SONIC_WAKE_SECONDS = 1.28;
const KMH_TO_UNIT_S = 1 / 12.2; // 1225 km/h ≈ 100.4 u/s (4600m 서울 도심을 ~45초에 쾌속 횡단)
const MAX_ALTITUDE = 380;
const MIN_WATER_CLEARANCE = 8.0;
const MIN_GROUND_CLEARANCE = 12.0;

function getSonicApproach(state) {
  return state.abActive && state.sonicArmed
    ? THREE.MathUtils.smoothstep(state.mach, 0.80, 0.99) : 0;
}

export const SEOUL_JET_SPECS = [
  {
    id: "kf21-boramae",
    name: "KF-21 보라매",
    subtitle: "ROKAF 4.5세대 스텔스 쌍발 전투기 · 16.9m×11.2m",
    lengthU: 11.8,
    spanU: 7.8,
    heightU: 3.2,
    modelScale: 0.85,
    cruiseKmh: 600,
    minKmh: 240,
    maxKmh: 1350,
    twinEngine: true,
    wingtipX: 3.9,
    wingtipZ: -2.05,
    nozzleOffsets: [
      { x: -0.44, y: 0.04, z: -5.45 },
      { x: 0.44, y: 0.04, z: -5.45 },
    ],
    cockpitEye: { x: 0, y: 0.93, z: 2.38 },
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
    modelScale: 0.86,
    cruiseKmh: 565,
    minKmh: 220,
    maxKmh: 1310,
    twinEngine: false,
    wingtipX: 3.5,
    wingtipZ: -1.65,
    nozzleOffsets: [{ x: 0, y: 0.04, z: -4.6 }],
    cockpitEye: { x: 0, y: 0.90, z: 2.05 },
    accentHex: "#facc15",
    smokeColors: [0xfef08a, 0xffffff, 0x38bdf8],
  },
];

const NOISE_GLSL = /* glsl */ `
  float noiseJet(vec2 p) {
    vec2 cell = floor(p);
    vec2 blend = fract(p);
    blend = blend * blend * (3.0 - 2.0 * blend);
    vec4 keys = vec4(dot(cell, vec2(71.0, 127.0))) + vec4(0.0, 71.0, 127.0, 198.0);
    vec4 values = fract(sin(keys) * 4375.984);
    return mix(mix(values.x, values.y, blend.x), mix(values.z, values.w, blend.x), blend.y);
  }
`;

const AFTERBURNER_SHADER = {
  vertexShader: /* glsl */ `
    uniform float uTime;
    uniform float uThrottle;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      float tail = 1.0 - uv.y;
      vec3 p = position;
      p.z *= mix(0.30, 1.45, uThrottle);
      p.x += sin(tail * 12.0 - uTime * 25.0) * 0.10 * tail * uThrottle;
      p.y += cos(tail * 10.0 - uTime * 29.0) * 0.08 * tail * uThrottle;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uThrottle;
    uniform vec3 uInnerColor;
    uniform vec3 uOuterColor;
    varying vec2 vUv;
    ${NOISE_GLSL}

    void main() {
      float tail = 1.0 - vUv.y;
      float ripple = noiseJet(vec2(tail * 8.0 - uTime * 13.0, sin(vUv.x * 6.283) * 3.0));
      float diamonds = 0.5 + 0.5 * cos(tail * 45.0 + ripple * 0.78 - uTime * 4.5);
      float core = smoothstep(0.42, 0.98, diamonds) * (1.0 - tail);
      float fade = pow(1.0 - tail, 1.4) * (0.45 + ripple * 0.55);
      float alpha = fade * (0.18 + uThrottle * 0.62) * (0.58 + core * 0.43);
      vec3 col = mix(uOuterColor, uInnerColor, core * 0.84);
      gl_FragColor = vec4(col * (1.4 + 2.3 * core * uThrottle), alpha);
    }
  `,
};

const VAPOR_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vUv = uv;
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      vView = -view.xyz;
      vNormal = normalMatrix * normal;
      gl_Position = projectionMatrix * view;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    uniform float uTime;
    uniform float uProgress;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    ${NOISE_GLSL}
    void main() {
      float a = vUv.x * 6.283185;
      vec2 direction = vec2(cos(a), sin(a));
      float n = noiseJet(direction * 5.0 + vec2(vUv.y * 8.0 - uTime * 2.2));
      float wisps = noiseJet(direction * 12.0 + vec2(vUv.y * 19.0 + uTime * 3.6));
      float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.65);
      float layers = 0.5 + 0.5 * sin(vUv.y * 23.0 - uProgress * 8.0 + n * 2.3);
      float edgeFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.60, 1.0, vUv.y));
      vec3 tint = mix(vec3(0.28, 0.53, 0.75), vec3(1.0, 1.13, 1.22), 0.55 + rim * 0.38);
      float alpha = edgeFade * uOpacity * (0.18 + rim * 0.70) * (0.4 + 0.6 * layers) * (0.68 + 0.32 * wisps);
      gl_FragColor = vec4(tint, alpha);
    }
  `,
};

function buildSonicFronts() {
  const ring = new THREE.RingGeometry(0.74, 1, 64, 3);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(ring.index);
  geometry.setAttribute("position", ring.getAttribute("position"));
  geometry.setAttribute("aLayer", new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
  geometry.instanceCount = 3;
  const material = new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uStrength: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aLayer;
      uniform float uProgress;
      varying vec2 vDirection;
      varying float vRadius;
      varying float vPhase;
      varying float vLayer;
      void main() {
        vLayer = aLayer;
        float delay = aLayer * 0.113;
        vPhase = clamp((uProgress - delay) / (1.0 - delay), 0.0, 1.0);
        vRadius = length(position.xy);
        vDirection = position.xy / max(vRadius, 0.001);
        float spread = 2.4 + 13.4 * (1.0 - pow(max(1.0 - vPhase, 0.0001), 1.65));
        float curvedLip = (1.0 - vRadius) * spread * 0.94;
        vec3 p = vec3(position.xy * spread * vec2(1.0, 0.84), 1.65 - 2.15 * aLayer - 6.3 * vPhase + curvedLip);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying vec2 vDirection;
      varying float vRadius;
      varying float vPhase;
      varying float vLayer;
      ${NOISE_GLSL}
      void main() {
        float n = noiseJet(vDirection * 13.0 + vec2(vLayer, vPhase * 3.1));
        float radius = vRadius + (n - 0.5) * (0.028 + vPhase * 0.045);
        float crest = smoothstep(0.91, 0.949, radius) * (1.0 - smoothstep(0.958, 0.988, radius));
        float haze = smoothstep(0.74, 0.87, radius) * (1.0 - smoothstep(0.95, 1.0, radius));
        float envelope = smoothstep(0.0, 0.07, vPhase) * (1.0 - smoothstep(0.29, 0.86, vPhase));
        vec3 cool = mix(vec3(0.09, 0.40, 0.62), vec3(0.39, 0.47, 0.67), vLayer * 0.5);
        vec3 tint = mix(cool, vec3(0.98, 1.19, 1.34), crest * 0.82);
        float alpha = (0.30 * haze + 0.70 * crest) * envelope * uStrength * (0.56 + 0.44 * n);
        gl_FragColor = vec4(tint, alpha);
      }
    `,
    transparent: true, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
  const fronts = new THREE.Mesh(geometry, material);
  fronts.name = "Sonic pressure fronts";
  fronts.visible = false;
  fronts.frustumCulled = false;
  fronts.renderOrder = 18;
  return fronts;
}

const CONTRAIL_SHADER = {
  vertexShader: /* glsl */ `
    attribute float aAlpha;
    varying float vAlpha;
    varying vec2 vUv;
    void main() {
      vAlpha = aAlpha;
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying float vAlpha;
    varying vec2 vUv;
    ${NOISE_GLSL}
    void main() {
      float cloud = noiseJet(vec2(vUv.x * 5.0, vUv.y * 38.0 - uTime * 3.2));
      float fluff = noiseJet(vec2(vUv.x * 13.0, vUv.y * 99.0 - uTime * 4.6));
      float width = 0.71 + cloud * 0.27;
      float edge = 1.0 - smoothstep(0.20, width, abs(vUv.x * 2.0 - 1.0));
      float density = edge * (0.47 + cloud * 0.38 + fluff * 0.15);
      gl_FragColor = vec4(uColor * (0.77 + cloud * 0.28), vAlpha * uOpacity * density);
    }
  `,
};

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
    const uv = new Float32Array(maxPts * 4);
    for (let i = 0; i < maxPts; i++) {
      uv.set([0, i / (maxPts - 1), 1, i / (maxPts - 1)], i * 4);
    }
    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(indices);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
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
    this._edge = new THREE.Vector3();
    this._tangent = new THREE.Vector3();
  }

  reset() {
    this.count = 0;
    this.head = 0;
    this._sampleAccum = 0;
    this.mat.uniforms.uOpacity.value = 0.0;
    this.geo.setDrawRange(0, 0);
  }

  push(worldPos, rightVec, dt, opacityTarget, colorHex, cameraPos) {
    this.mat.uniforms.uTime.value = (this.mat.uniforms.uTime.value + dt) % 120;
    this.mat.uniforms.uOpacity.value += (opacityTarget - this.mat.uniforms.uOpacity.value) * Math.min(1, dt * 7);
    if (colorHex !== undefined) this.mat.uniforms.uColor.value.setHex(colorHex);
    if (opacityTarget <= 0.01 && this.mat.uniforms.uOpacity.value <= 0.015) {
      this.reset();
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
    const edge = this._edge;

    for (let i = 0; i < this.count; i++) {
      // 가장 최신 점(i = 0) -> 오래된 점(i = count-1)
      const idx = (this.head - 1 - i + this.maxPts * 2) % this.maxPts;
      const pt = this.points[idx];
      const t = i / Math.max(1, this.count - 1);
      const halfW = this.width * (0.38 + t * 2.5);
      edge.copy(rightVec);
      if (cameraPos) {
        const newer = this.points[(idx + (i > 0 ? 1 : 0)) % this.maxPts];
        const older = this.points[(idx - (i < this.count - 1 ? 1 : 0) + this.maxPts) % this.maxPts];
        this._tangent.subVectors(newer, older);
        edge.subVectors(cameraPos, pt).cross(this._tangent);
        if (edge.lengthSq() < 0.001) edge.copy(rightVec);
        else edge.normalize();
      }
      const rx = edge.x, ry = edge.y, rz = edge.z;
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
  const accelRate = abActive ? 390 : airbrake ? 360 : 210;
  const diffKmh = targetKmh - state.kmh;
  state.kmh += Math.sign(diffKmh) * Math.min(Math.abs(diffKmh), accelRate * stepDt);

  const prevMach = state.mach;
  state.mach = state.kmh / MACH_1_KMH;
  if (state.mach <= 0.93 || state.sonicArmed === undefined) state.sonicArmed = true;
  state.crossedMach1 = state.sonicArmed && prevMach < 1.0 && state.mach >= 1.0;
  if (state.crossedMach1) {
    state.sonicArmed = false;
    state.vaporTimer = SONIC_WAKE_SECONDS;
  } else if (state.vaporTimer > 0) {
    const fxDt = Number.isFinite(env.presentationDt) ? Math.max(stepDt, Math.min(env.presentationDt, 0.12)) : stepDt;
    state.vaporTimer = Math.max(0, state.vaporTimer - fxDt);
  }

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
  const sampledGround = env.groundAt?.(state.x, state.z) ?? env.groundY;
  const groundY = Number.isFinite(sampledGround) ? sampledGround : 0;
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
      if (d2 < minR * minR) {
        const d = Math.sqrt(d2);
        const dirX = d > 0.0001 ? dx / d : -Math.sin(state.heading);
        const dirZ = d > 0.0001 ? dz / d : -Math.cos(state.heading);
        state.x = col.x + dirX * minR;
        state.z = col.z + dirZ * minR;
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
    this._sampleGround = (x, z) => this._groundY(x, z);
    this._landingPoint = { x: 487.3, z: 622.7, heading: 0 };
    this.landmarkColliders = options.landmarkColliders || [];
    this.active = false;
    this.festivalFlight = null;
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
      speed: this.spec.cruiseKmh * KMH_TO_UNIT_S,
      kmh: this.spec.cruiseKmh,
      mach: this.spec.cruiseKmh / MACH_1_KMH,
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
      crossedMach1: false,
      sonicArmed: true,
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
      const v = buildJetVisual(sp, AFTERBURNER_SHADER, VAPOR_SHADER);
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
    this._sonicFronts = buildSonicFronts();
    this.group.add(this._sonicFronts);
    this._sonicOrigin = new THREE.Vector3();
    this._sonicVelocity = new THREE.Vector3();

    this._reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    this._tmpRight = new THREE.Vector3();
    this._tmpPosL = new THREE.Vector3();
    this._tmpPosR = new THREE.Vector3();
    this._tmpPosC = new THREE.Vector3();
    this._tmpPatrolP = new THREE.Vector3();
    this._tmpPatrolTan = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");
    this._nozzleWorldPool = [new THREE.Vector3(), new THREE.Vector3()];
    this._reflExcluded = [this._trailL.mesh, this._trailR.mesh, this._trailC.mesh, this._sonicFronts,
      ...this._visuals.flatMap((v) => [v.lightGroup, v.vaporCone])];
    this._emitState = {
      active: false,
      abActive: false,
      smokeActive: false,
      inLowRiverSkim: false,
      nozzlePositions: [],
      jetPos: { x: 0, y: 0, z: 0 },
      wingPositions: [this._tmpPosL, this._tmpPosR],
      condensation: 0,
      waterLevel: this.terrain?.waterLevel ?? -1,
      velX: 0,
      velY: 0,
      velZ: 0,
      smokeColors: this.spec.smokeColors,
    };
  }

  _groundY(x, z) {
    const h = this.terrain?.getFlightHeightAt?.(x, z) ?? this.terrain?.getHeightAt?.(x, z);
    return Number.isFinite(h) ? h : 0;
  }

  enterJet(x, z, heading = 0, groundY = null) {
    this.active = true;
    this.festivalFlight = null;
    const gy = Number.isFinite(groundY) ? groundY : this._groundY(x, z);
    const startY = Math.max(this.terrain?.waterLevel ?? -1, gy) + 52;
    const landSize = (this.terrain?.size ?? SEOUL_WORLD_SIZE) - 60;
    if (Number.isFinite(x) && Number.isFinite(z) && !getDistanceBeyondSeoulMap(x, z, landSize)
      && sampleSeoulRiverCarve(x, z) >= -0.05) {
      this._landingPoint = { x, z, heading };
    }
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
      crossedMach1: false,
      sonicArmed: true,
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
    this.festivalFlight = null;
    this.state.abActive = false;
    this.state.airbrake = false;
    this.state.crossedMach1 = false;
    this.state.vaporTimer = 0;
    this._sonicFronts.visible = false;
    this._activeVisual.vaporCone.visible = false;

    const { x, z, heading } = this.state;
    const landSize = (this.terrain?.size ?? SEOUL_WORLD_SIZE) - 60;
    const returning = getDistanceBeyondSeoulMap(x, z, landSize) > 0 || sampleSeoulRiverCarve(x, z) < -0.05;
    const land = returning ? this._landingPoint : { x, z, heading };
    this.terrain?.updateFlightArea?.(x, z, false);
    return { ...land, y: Math.max(0.2, this._groundY(land.x, land.z)), returning };
  }

  startFestivalFlight() {
    if (!this.active || this.festivalFlight) return;
    this.festivalFlight = new HanRiverFestivalFlight();
    this._followFestivalFlight(0);
    this._trailL.reset();
    this._trailR.reset();
    this._trailC.reset();
    this._syncVisualTransform();
    this._syncEmitState();
  }

  endFestivalFlight() {
    this.festivalFlight = null;
  }

  _followFestivalFlight(dt) {
    const flight = this.festivalFlight;
    flight.update(dt);
    const { position, forward, speed } = flight;
    const waterLevel = this.terrain?.waterLevel ?? -1;
    const s = this.state;
    s.x = position.x;
    s.z = position.z;
    s.y = Math.max(position.y, this._groundY(s.x, s.z) + 29, waterLevel + 29);
    s.vx = forward.x * speed;
    s.vy = forward.y * speed;
    s.vz = forward.z * speed;
    s.speed = speed;
    s.kmh = speed / KMH_TO_UNIT_S;
    s.mach = s.kmh / MACH_1_KMH;
    s.heading = Math.atan2(forward.x, forward.z);
    s.pitch = Math.asin(forward.y);
    s.bankRoll = flight.bank;
    s.altitude = s.y - waterLevel;
    s.abFuel = Math.min(100, s.abFuel + dt * 22);
    s.abActive = s.airbrake = s.crossedMach1 = s.bumpThisFrame = false;
    s.pullUpWarning = s.inLowRiverSkim = false;
    s.smokeActive = false;
    s.barrelRollTimer = s.barrelRollOffset = s.vaporTimer = 0;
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
    const roll = THREE.MathUtils.clamp(s.bankRoll * 0.43, -0.34, 0.34);
    const pitch = THREE.MathUtils.clamp(-s.pitch * 0.36, -0.33, 0.33);
    v.ailerons[0].rotation.x = s.airbrake ? 0.27 - roll : -roll;
    v.ailerons[1].rotation.x = s.airbrake ? 0.27 + roll : roll;
    v.stabilizers[0].rotation.x = pitch - roll * 0.15;
    v.stabilizers[1].rotation.x = pitch + roll * 0.15;
  }

  _updateSonicWake(visual, wetness, reduceFlashing, cockpit) {
    const state = this.state;
    const fronts = this._sonicFronts;
    const seconds = SONIC_WAKE_SECONDS - state.vaporTimer;
    const progress = seconds / SONIC_WAKE_SECONDS;
    if (state.crossedMach1) {
      this._sonicOrigin.copy(visual.root.position);
      this._sonicVelocity.set(state.vx, state.vy, state.vz);
      fronts.quaternion.copy(visual.root.quaternion);
    }
    const breaking = state.vaporTimer > 0;
    const approach = this._reducedMotion ? 0 : getSonicApproach(state);
    const strength = reduceFlashing || this._reducedMotion ? 0.46 : 1;
    fronts.visible = !this._reducedMotion && breaking;
    if (fronts.visible) {
      fronts.position.copy(this._sonicOrigin).addScaledVector(this._sonicVelocity, seconds * 0.78);
      fronts.material.uniforms.uProgress.value = progress;
      fronts.material.uniforms.uStrength.value = strength;
    }

    visual.vaporCone.visible = !cockpit && (breaking || approach > 0.20);
    if (!visual.vaporCone.visible) return;
    const vapor = visual.vaporMat.uniforms;
    vapor.uProgress.value = breaking ? progress : 0;
    vapor.uTime.value = this._time % 120;
    const visibility = breaking ? (1 - THREE.MathUtils.smoothstep(progress, 0.17, 0.76)) * 0.94 : approach * 0.32;
    vapor.uOpacity.value = strength * (0.79 + wetness * 0.21) * visibility;
    const spread = breaking && !this._reducedMotion ? progress : 0;
    const radius = breaking ? 0.87 + spread * 0.76 : 0.61 + approach * 0.26;
    visual.vaporCone.scale.set(radius, radius, 0.93 + spread * 0.58);
  }

  update(dt, input = {}, env = {}) {
    const stepDt = Math.max(0.001, Math.min(dt, 0.05));
    this._time += stepDt;
    const s = this.state;
    const size = this.terrain?.size ?? SEOUL_WORLD_SIZE;
    const waterLevel = this.terrain?.waterLevel ?? -1;
    this.terrain?.updateFlightArea?.(s.x, s.z, this.active, env.nightFactor ?? Number(Boolean(env.isNight)));

    if (this.festivalFlight) {
      this._followFestivalFlight(env.festivalDt ?? stepDt);
    } else if (this.active) {
      stepJetKinematics(s, input, stepDt, this.spec, {
        groundAt: this._sampleGround,
        waterLevel,
        landmarkColliders: this.landmarkColliders,
        presentationDt: env.presentationDt,
      });
      const outside = getDistanceBeyondSeoulMap(s.x, s.z, size) > 0;
      s.inLowRiverSkim = s.y - waterLevel <= 22
        && (outside ? this._groundY(s.x, s.z) < waterLevel : sampleSeoulRiverCarve(s.x, s.z) < -0.05);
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
    const isNight = Boolean(env.isNight);
    const wetness = env.rainWetness || 0;
    const throttle = this.state.abActive ? 1 : 0.08;
    for (const mat of v.abMaterials) {
      mat.uniforms.uTime.value = this._time % 120;
      mat.uniforms.uThrottle.value += (throttle - mat.uniforms.uThrottle.value) * Math.min(1, stepDt * 9);
    }
    v.glow.color.setHex(this.state.abActive ? 0xffaf66 : 0x6b493a).multiplyScalar(this.state.abActive ? 3.2 : 0.44);
    const strobeOn = !this._reducedMotion && !env.reduceFlashing && this._time % 1.7 < 0.13;
    v.strobeMat.color.setHex(0xdaebff).multiplyScalar(strobeOn ? 2.5 : 0.46);
    const beaconOn = !this._reducedMotion && !env.reduceFlashing && this._time % 1.4 < 0.18;
    v.beaconMat.color.setHex(0xd74133).multiplyScalar(beaconOn ? 2.3 : 0.43);
    v.lightGroup.visible = Boolean(this.active && !this.festivalFlight && env.volumetric && !env.cockpit && (isNight || wetness > 0.4) && this.state.altitude < 115);
    v.landingBeamMat.uniforms.uOpacity.value = (0.06 + wetness * 0.17) * (1 - THREE.MathUtils.smoothstep(this.state.altitude, 65, 115));

    this._updateSonicWake(v, wetness, env.reduceFlashing, env.cockpit);

    // 윙팁 콘트레일 및 블랙이글스 연막 리본 업데이트
    this._tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion).normalize();
    this._tmpPosL.set(-this.spec.wingtipX, 0.0, this.spec.wingtipZ).applyMatrix4(v.root.matrixWorld);
    this._tmpPosR.set(this.spec.wingtipX, 0.0, this.spec.wingtipZ).applyMatrix4(v.root.matrixWorld);
    this._tmpPosC.set(0, 0.04, this.spec.nozzleOffsets[0].z - 0.55).applyMatrix4(v.root.matrixWorld);

    const condensation = Math.max(wetness * 0.75, THREE.MathUtils.smoothstep(Math.abs(this.state.bankRoll), 0.19, 0.68) * 0.61) *
      THREE.MathUtils.smoothstep(this.state.mach, 0.39, 0.78);
    this._emitState.condensation = condensation;
    const tipOpacity = this.active ? (this.state.smokeActive ? 0.87 : condensation * 0.67) : 0.065;
    const tipColorL = this.state.smokeActive ? this.spec.smokeColors[0] : isNight ? 0xa0b3cb : 0xf4f8fc;
    const tipColorR = this.state.smokeActive ? this.spec.smokeColors[2] : tipColorL;
    this._trailL.push(this._tmpPosL, this._tmpRight, stepDt, tipOpacity, tipColorL, env.cameraPos);
    this._trailR.push(this._tmpPosR, this._tmpRight, stepDt, tipOpacity, tipColorR, env.cameraPos);
    this._trailC.push(this._tmpPosC, this._tmpRight, stepDt,
      this.active && this.state.smokeActive ? 0.74 : 0.0, this.spec.smokeColors[1], env.cameraPos);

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
    const hdgDeg = normalizeDeg360(180 - (s.heading * 180) / Math.PI);
    const mapDistance = getDistanceBeyondSeoulMap(s.x, s.z, this.terrain?.size ?? SEOUL_WORLD_SIZE);
    const homeHeading = bearingDegFromDelta(this._landingPoint.x - s.x, this._landingPoint.z - s.z);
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
      maxKmh: this.spec.maxKmh,
      mach: Number(s.mach.toFixed(2)),
      altitude: Math.round(s.altitude),
      headingDeg: Math.round(hdgDeg) % 360,
      pitchDeg: Math.round((s.pitch * 180) / Math.PI),
      bankDeg: Math.round(((s.bankRoll + s.barrelRollOffset) * 180) / Math.PI),
      abFuel: Math.round(s.abFuel),
      abActive: Boolean(s.abActive),
      airbrake: Boolean(s.airbrake),
      smokeActive: Boolean(s.smokeActive),
      pullUpWarning: Boolean(s.pullUpWarning),
      outsideMap: mapDistance > 0,
      outsideMapKm: mapDistance / 200,
      homeHeadingDeg: Math.round(homeHeading) % 360,
      crossedMach1: Boolean(s.crossedMach1),
      sonicApproach: getSonicApproach(s),
      sonicProgress: s.vaporTimer > 0 ? 1 - s.vaporTimer / SONIC_WAKE_SECONDS : null,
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
    return this._reflExcluded;
  }

  dispose() {
    this._trailL.dispose();
    this._trailR.dispose();
    this._trailC.dispose();
    this._sonicFronts.geometry.dispose();
    this._sonicFronts.material.dispose();
    for (const v of this._visuals) {
      v.textures.forEach((texture) => texture.dispose());
      const geometries = new Set();
      const materials = new Set();
      v.root.traverse((obj) => {
        if (obj.isMesh || obj.isLine) {
          geometries.add(obj.geometry);
          materials.add(obj.material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    }
    this.scene.remove(this.group);
  }
}
