import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * Weekly Seoul — OpenGame Photorealistic PBR Architectural, Ground, Road & HDRI Pipeline
 * Combines:
 *  1. Poly Haven CC0 1K Real Sky HDRIs (day / sunset / urban night) via RGBELoader + PMREMGenerator
 *  2. Poly Haven CC0 Scanned PBR Ground/Road/Plaza/Brick texture sets (Albedo + NormalGL + Roughness)
 *  3. Nano Banana + OpenGame game-textures.md Seamless Seoul Architectural Facade PBR Sets
 *     (512x512 Albedo + Toroidal Sobel Normal + Calibrated Glass/Wall Roughness + Selective Night Emissive)
 *     projected cleanly in World Space across all irregular real OSM ExtrudeGeometry polygons!
 */

const _sharedUniforms = {
  uNightFactor: { value: 0.0 },
  uRainWetness: { value: 0.0 },
  uTime: { value: 0.0 },
};

const _archMaterials = new Map();
const _pbrTexCache = new Map();
const _structMatCache = new Map();
const _rainWetMats = [];
const _texLoader = new THREE.TextureLoader();

const _assetStats = {
  hdriLoaded: 0,
  facadeMapsLoaded: 0,
  pbrGroundLoaded: 0,
  propsLoaded: 0,
  opengameKitsLoaded: 0,
};

export function recordLoadedPropAsset(category = "prop") {
  if (category === "opengame") _assetStats.opengameKitsLoaded++;
  else _assetStats.propsLoaded++;
}

export function getRealisticAssetStats() {
  return { ..._assetStats };
}

export function setRealisticNightFactor(night01, elapsedSec = 0) {
  _sharedUniforms.uNightFactor.value = THREE.MathUtils.clamp(Number(night01) || 0, 0, 1);
  _sharedUniforms.uTime.value = Number(elapsedSec) || 0;
}

export function registerRainWetMaterial(mat, { dryRough = 0.84, wetRough = 0.16, dryEnv = 1.0, wetEnv = 2.35 } = {}) {
  if (!mat) return mat;
  _rainWetMats.push({ mat, dryRough, wetRough, dryEnv, wetEnv });
  return mat;
}

export function setRealisticRainWetness(wet01) {
  const w = THREE.MathUtils.clamp(Number(wet01) || 0, 0, 1);
  if (Math.abs(w - _sharedUniforms.uRainWetness.value) < 0.004) return;
  _sharedUniforms.uRainWetness.value = w;
  for (let i = 0; i < _rainWetMats.length; i++) {
    const entry = _rainWetMats[i];
    if (!entry.mat) continue;
    entry.mat.roughness = THREE.MathUtils.lerp(entry.dryRough, entry.wetRough, w);
    if ("envMapIntensity" in entry.mat) {
      entry.mat.envMapIntensity = THREE.MathUtils.lerp(entry.dryEnv, entry.wetEnv, w);
    }
  }
}

/**
 * Architectural PBR archetypes mapped to OpenGame seamless photorealistic Seoul facade PBR maps!
 */
const ARCHETYPE_SPECS = {
  // 0: 여의도 IFC · 강남 테헤란로 블루-실버 커튼월 초고층 타워
  glass_blue: {
    prefix: "textures/facades/facade_glass_blue",
    tileW: 12.5,
    tileH: 12.0,
    fallbackColor: [0.16, 0.24, 0.34],
    wallMetalness: 0.32,
    glassMetalness: 0.72,
    envIntensity: 1.25,
    norStrength: 0.55,
  },
  // 1: 63스퀘어 · 파크원 · 콘래드 샴페인 골드/브론즈 커튼월 타워
  glass_silver_gold: {
    prefix: "textures/facades/facade_glass_gold",
    tileW: 11.0,
    tileH: 10.5,
    fallbackColor: [0.56, 0.48, 0.38],
    wallMetalness: 0.45,
    glassMetalness: 0.78,
    envIntensity: 1.35,
    norStrength: 0.58,
  },
  // 2: 여의도 시범·브라이튼·마포·영등포 한국 대단지 아파트
  korean_apt: {
    prefix: "textures/facades/facade_korean_apt",
    tileW: 15.5,
    tileH: 15.5,
    fallbackColor: [0.74, 0.72, 0.68],
    wallMetalness: 0.04,
    glassMetalness: 0.52,
    envIntensity: 0.85,
    norStrength: 0.65,
  },
  // 3: 광화문·종로 화강석 석재 오피스·관공서
  granite_stone: {
    prefix: "textures/facades/facade_granite_office",
    tileW: 10.0,
    tileH: 9.2,
    fallbackColor: [0.62, 0.59, 0.54],
    wallMetalness: 0.06,
    glassMetalness: 0.62,
    envIntensity: 0.92,
    norStrength: 0.72,
  },
  // 4: 을지로·인사동·문래 적벽돌 근린상가·스튜디오
  brick_urban: {
    prefix: "textures/facades/facade_brick_urban",
    tileW: 9.2,
    tileH: 8.8,
    fallbackColor: [0.56, 0.31, 0.25],
    wallMetalness: 0.04,
    glassMetalness: 0.48,
    envIntensity: 0.78,
    norStrength: 0.78,
  },
  // 5: 경복궁·광화문·보신각·북촌 전통 한옥 목조·단청·화강석 기단
  hanok_palace: {
    prefix: "textures/facades/facade_hanok_palace",
    tileW: 10.5,
    tileH: 8.5,
    fallbackColor: [0.52, 0.22, 0.18],
    wallMetalness: 0.05,
    glassMetalness: 0.22,
    envIntensity: 0.68,
    norStrength: 0.82,
  },
  // 6: 더현대 서울·타임스퀘어·여의도 럭셔리 백화점 샴페인 테라코타·아트리움 글래스
  luxury_mall: {
    prefix: "textures/facades/facade_luxury_mall",
    tileW: 12.0,
    tileH: 10.8,
    fallbackColor: [0.76, 0.70, 0.62],
    wallMetalness: 0.28,
    glassMetalness: 0.78,
    envIntensity: 1.32,
    norStrength: 0.62,
  },
};

export const ARCHETYPE_NAMES = [
  "glass_blue",
  "glass_silver_gold",
  "korean_apt",
  "granite_stone",
  "brick_urban",
  "hanok_palace",
  "luxury_mall",
];

function createSolidFallbackTexture(r, g, b, isSRGB = false) {
  const data = new Uint8Array([
    Math.round(r * 255),
    Math.round(g * 255),
    Math.round(b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function loadSeamlessTexture(url, fallbackRgb, isSRGB = false, onLoadCb = null) {
  const fallback = createSolidFallbackTexture(fallbackRgb[0], fallbackRgb[1], fallbackRgb[2], isSRGB);
  const loaded = _texLoader.load(
    url,
    (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      onLoadCb?.(tex);
    },
    undefined,
    () => {
      // Keep clean fallback if offline
    }
  );
  loaded.wrapS = THREE.RepeatWrapping;
  loaded.wrapT = THREE.RepeatWrapping;
  loaded.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  loaded.anisotropy = 8;
  return { tex: loaded, fallback };
}

/**
 * Pooled Photorealistic World-Space Architectural PBR Material.
 * Projects real 512x512 seamless Seoul architectural Albedo + Normal + Roughness + Night Emissive
 * maps cleanly across ALL real OSM ExtrudeGeometry polygons (zero UV stretching!) and hero towers.
 */
export function getArchitecturalPBRMaterial(archetypeKey = "glass_blue") {
  const key = ARCHETYPE_SPECS[archetypeKey] ? archetypeKey : "glass_blue";
  if (_archMaterials.has(key)) return _archMaterials.get(key);

  const spec = ARCHETYPE_SPECS[key];
  const diffTex = loadSeamlessTexture(`${spec.prefix}_diff.jpg`, spec.fallbackColor, true, () => {
    _assetStats.facadeMapsLoaded++;
  }).tex;
  const norTex = loadSeamlessTexture(`${spec.prefix}_nor.jpg`, [0.5, 0.5, 1.0], false).tex;
  const roughTex = loadSeamlessTexture(`${spec.prefix}_rough.jpg`, [0.55, 0.55, 0.55], false).tex;
  const emitTex = loadSeamlessTexture(`${spec.prefix}_emit.jpg`, [0.0, 0.0, 0.0], true).tex;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.65,
    metalness: spec.wallMetalness,
    envMapIntensity: spec.envIntensity,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = _sharedUniforms.uNightFactor;
    shader.uniforms.uFacadeDiff = { value: diffTex };
    shader.uniforms.uFacadeNor = { value: norTex };
    shader.uniforms.uFacadeRough = { value: roughTex };
    shader.uniforms.uFacadeEmit = { value: emitTex };
    shader.uniforms.uTileMeters = { value: new THREE.Vector2(spec.tileW, spec.tileH) };
    shader.uniforms.uMetalRange = { value: new THREE.Vector2(spec.wallMetalness, spec.glassMetalness) };
    shader.uniforms.uNorStrength = { value: spec.norStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vArchWorldPos;
        varying vec3 vArchWorldNormal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 archWp = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          archWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vArchWorldPos = archWp.xyz;
        mat3 archNMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          archNMat = mat3(modelMatrix) * mat3(instanceMatrix);
        #endif
        vArchWorldNormal = normalize(archNMat * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vArchWorldPos;
        varying vec3 vArchWorldNormal;
        uniform float uNightFactor;
        uniform sampler2D uFacadeDiff;
        uniform sampler2D uFacadeNor;
        uniform sampler2D uFacadeRough;
        uniform sampler2D uFacadeEmit;
        uniform vec2 uTileMeters;
        uniform vec2 uMetalRange;
        uniform float uNorStrength;

        float archHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 archN = normalize(vArchWorldNormal);
        float isRoof = step(0.65, archN.y);
        float archRoughOut = 0.88;
        float archMetalOut = 0.04;
        vec3 archEmitColor = vec3(0.0);

        if (isRoof > 0.5) {
          // 서울 실사 콘크리트/자갈 옥상(선형 알베도 과노출 방지) + 저중층 일부 한국형 우레탄 방수(세이지 슬레이트)
          float n1 = archHash21(floor(vArchWorldPos.xz * 0.65));
          float n2 = archHash21(floor(vArchWorldPos.xz * 2.2));
          float roofSeed = archHash21(floor(vArchWorldPos.xz * 0.08));
          vec3 concreteRoof = mix(vec3(0.085, 0.092, 0.102), vec3(0.145, 0.152, 0.160), n1 * 0.65 + n2 * 0.35);
          vec3 urethaneRoof = mix(vec3(0.075, 0.122, 0.098), vec3(0.105, 0.150, 0.122), n2);
          float useUrethane = step(0.74, roofSeed) * (1.0 - step(22.0, vArchWorldPos.y));
          // 옥상 가장자리 미세 패러핏 음영 + 야간 옥상 감광(밤에 하얗게 빛나지 않도록)
          vec2 cellF = abs(fract(vArchWorldPos.xz * 0.25) - 0.5);
          float jointAO = mix(0.88, 1.0, smoothstep(0.42, 0.49, max(cellF.x, cellF.y)));
          vec3 roofBase = mix(concreteRoof, urethaneRoof, useUrethane) * jointAO;
          diffuseColor.rgb = roofBase * mix(1.0, 0.28, uNightFactor);
          archRoughOut = 0.90;
          archMetalOut = 0.02;
        } else {
          // Seamless world-space metric facade coordinates (0 stretching on arbitrary OSM polygons!)
          float horizCoord = abs(archN.x) > abs(archN.z) ? vArchWorldPos.z : vArchWorldPos.x;
          float vertCoord = max(0.0, vArchWorldPos.y);
          float bldgSeed = archHash21(floor(vArchWorldPos.xz * 0.045));
          vec2 facUv = vec2((horizCoord + bldgSeed * 6.0) / uTileMeters.x, vertCoord / uTileMeters.y);

          vec3 texDiff = texture2D(uFacadeDiff, facUv).rgb;
          vec3 texNor = texture2D(uFacadeNor, facUv).rgb * 2.0 - 1.0;
          float texRough = clamp(texture2D(uFacadeRough, facUv).r, 0.08, 0.96);
          vec3 texEmit = texture2D(uFacadeEmit, facUv).rgb;

          // Subtle per-building architectural hue/value variation so neighboring towers feel distinct
          vec3 toneVar = mix(vec3(0.90, 0.91, 0.93), vec3(1.08, 1.06, 1.03), bldgSeed);

          // Crisp micro-relief shading derived from OpenGame toroidal Sobel Normal Map
          vec3 lightDirRef = normalize(vec3(0.55, 0.72, 0.42));
          vec3 tanU = normalize(cross(vec3(0.0, 1.0, 0.0), archN) + vec3(0.0001, 0.0, 0.0001));
          vec3 tanV = vec3(0.0, 1.0, 0.0);
          vec3 worldMicroN = normalize(archN + (tanU * texNor.x + tanV * texNor.y) * uNorStrength);
          float microLit = mix(0.84, 1.14, clamp(dot(worldMicroN, lightDirRef) * 0.5 + 0.5, 0.0, 1.0));

          // Ground-floor contact ambient occlusion (realistic street grounding)
          float groundAO = mix(0.68, 1.0, smoothstep(0.0, 3.0, vertCoord));

          // Glass mask derived from calibrated roughness map (glass < 0.24 roughness)
          float glassMask = smoothstep(0.32, 0.14, texRough);
          vec3 vDir = normalize(cameraPosition - vArchWorldPos);
          float ndotv = clamp(abs(dot(archN, vDir)), 0.0, 1.0);
          // GLSL NaN firewall per OpenGame game-3d-animation.md: pow(max(0.001, ...))
          float fresnel = pow(max(0.001, 1.0 - ndotv), 3.0);

          vec3 baseRgb = texDiff * toneVar * microLit * groundAO;
          // Subtle sky/horizon Fresnel sheen on glass panes
          vec3 skySheen = mix(vec3(0.52, 0.68, 0.86), vec3(0.10, 0.16, 0.28), uNightFactor);
          diffuseColor.rgb = mix(baseRgb, mix(baseRgb, skySheen, clamp(fresnel * 0.48, 0.0, 0.52)), glassMask);

          archRoughOut = texRough;
          archMetalOut = mix(uMetalRange.x, uMetalRange.y, glassMask);

          // Ground-floor dark slate storefront frame + warm amber recessed show-windows (NEVER clipped pure white!)
          float plinthBand = 1.0 - smoothstep(2.9, 3.5, vertCoord);
          float shopBay = floor((horizCoord + bldgSeed * 9.0) / 4.4);
          float shopCellU = fract((horizCoord + bldgSeed * 9.0) / 4.4);
          float shopSeed = archHash21(vec2(shopBay, floor(bldgSeed * 83.0)));
          float mullion = step(0.12, shopCellU) * step(shopCellU, 0.88) * step(0.08, fract(shopCellU * 3.0));
          float winVert = smoothstep(0.45, 0.65, vertCoord) * (1.0 - smoothstep(2.55, 2.75, vertCoord));
          float interiorDepth = mix(0.65, 1.0, smoothstep(0.5, 2.4, vertCoord));
          float retailGlass = mullion * winVert * step(0.24, shopSeed);
          // Deep dark granite/aluminum storefront pillars ground every building onto the granite sidewalk
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.10, 0.12), plinthBand * (1.0 - retailGlass * 0.72));
          // Deepen upper facade albedo at night so warm interior windows pop cleanly like Raycity Seoul
          diffuseColor.rgb *= mix(1.0, 0.56, uNightFactor);

          vec3 retailTint = shopSeed < 0.60 ? vec3(0.95, 0.72, 0.40) : shopSeed < 0.85 ? vec3(0.76, 0.86, 0.96) : vec3(0.92, 0.82, 0.54);
          float retailEmit = retailGlass * interiorDepth * mix(0.03, 0.36, uNightFactor);
          // Mask out upper-floor facade emit on 1F so bloom never blows 1F out into solid white rectangles!
          archEmitColor = texEmit * (1.0 - plinthBand) * mix(0.04, 0.76, uNightFactor) + retailTint * retailEmit;
        }`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = archRoughOut;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = archMetalOut;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += archEmitColor;`
      );
  };

  mat.userData.isSharedPool = true;
  _archMaterials.set(key, mat);
  return mat;
}

/**
 * Procedural normal helper used only as instant frame-0 fallback while Poly Haven PBR loads.
 */
function buildProceduralNormalFromHeight(heightBuf, size, strength = 2.2) {
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => heightBuf[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = (-dx * invLen) * 0.5 + 0.5;
      const ny = (-dy * invLen) * 0.5 + 0.5;
      const nz = invLen * 0.5 + 0.5;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(nx * 255);
      data[idx + 1] = Math.round(ny * 255);
      data[idx + 2] = Math.round(nz * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function hash2d(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function drawKoreanHighwayMarkings(ctx, size) {
  // Authentic deep Korean dark asphalt tarmac glaze over Poly Haven scanned aggregate grain
  ctx.fillStyle = "rgba(14, 18, 24, 0.54)";
  ctx.fillRect(0, 0, size, size);

  // Subtle worn tire-track lanes (adds Raycity realism under headlights & streetlights!)
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  for (const tx of [0.16, 0.37, 0.63, 0.84]) {
    ctx.fillRect(Math.round(size * (tx - 0.045)), 0, Math.round(size * 0.09), size);
  }

  // Outer road shoulder white solid lines + subtle yellow curb edge strip
  ctx.fillStyle = "rgba(236, 242, 248, 0.90)";
  ctx.fillRect(Math.round(size * 0.032), 0, Math.max(3, Math.round(size * 0.012)), size);
  ctx.fillRect(Math.round(size * 0.956), 0, Math.max(3, Math.round(size * 0.012)), size);

  // Iconic Seoul Bus-Only Lane Blue Solid Line (버스전용차로 청색 실선 — Raycity signature!)
  ctx.fillStyle = "rgba(37, 130, 246, 0.88)";
  ctx.fillRect(Math.round(size * 0.865), 0, Math.max(3, Math.round(size * 0.012)), size);

  // Iconic Korean Double Yellow Center Median Line!
  const mid = Math.round(size * 0.5);
  const yw = Math.max(4, Math.round(size * 0.013));
  ctx.fillStyle = "#facc15";
  ctx.fillRect(mid - yw - 2, 0, yw, size);
  ctx.fillRect(mid + 2, 0, yw, size);

  // Crisp 4-6 Lane Dashed White Lane Dividers (2 lanes each direction!)
  ctx.fillStyle = "rgba(241, 245, 249, 0.90)";
  const step = Math.round(size * 0.22);
  const dash = Math.round(size * 0.115);
  const lw = Math.max(3, Math.round(size * 0.011));
  for (let y = Math.round(step * 0.2); y < size; y += step) {
    ctx.fillRect(Math.round(size * 0.268), y, lw, dash);
    ctx.fillRect(Math.round(size * 0.722) - lw, y, lw, dash);
  }
}

/**
 * Procedural 512x512 seamless Seoul light-grey ashlar granite pavement PBR set
 * (replaces spotted paver_diff.jpg on plazas, sidewalks, and HD urban bases).
 */
export function getSeoulGranitePavementSet() {
  const key = "seoulGranitePavement";
  if (_pbrTexCache.has(key)) return _pbrTexCache.get(key);

  const size = 512;
  const hBuf = new Float32Array(size * size);
  const hasDOM = typeof document !== "undefined";
  const c = hasDOM ? document.createElement("canvas") : null;
  if (c) {
    c.width = size;
    c.height = size;
  }
  const ctx = c ? c.getContext("2d") : null;

  const tileRows = 8;
  const tileCols = 4;
  const rowH = size / tileRows;
  const colW = size / tileCols;

  if (ctx) {
    ctx.fillStyle = "#b8bcc2";
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < tileRows; r++) {
      const xOff = (r % 2) * (colW * 0.5);
      for (let col = -1; col <= tileCols; col++) {
        const bx = col * colW + xOff;
        const by = r * rowH;
        const seed = ((r * 31 + (col + 4) * 17) & 255) / 255;
        const lum = Math.round(176 + (seed - 0.5) * 18);
        ctx.fillStyle = `rgb(${lum},${lum + 2},${lum + 5})`;
        ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
      }
    }
    // Fine granite speckle grain (subtle neutral mineral tones, zero brown stains)
    for (let i = 0; i < 6500; i++) {
      const gx = (i * 197 + 13) % size;
      const gy = (i * 311 + 29) % size;
      const v = i % 3 === 0 ? 154 : i % 3 === 1 ? 196 : 212;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.28)`;
      ctx.fillRect(gx, gy, 2, 2);
    }
    // Crisp recessed ashlar mortar joints
    ctx.strokeStyle = "rgba(88, 94, 104, 0.42)";
    ctx.lineWidth = 3;
    for (let r = 0; r <= tileRows; r++) {
      const y = r * rowH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let r = 0; r < tileRows; r++) {
      const xOff = (r % 2) * (colW * 0.5);
      for (let col = 0; col <= tileCols; col++) {
        const x = (col * colW + xOff) % size;
        ctx.beginPath();
        ctx.moveTo(x, r * rowH);
        ctx.lineTo(x, (r + 1) * rowH);
        ctx.stroke();
      }
    }
  }

  // Matching heightfield for crisp granite slab Sobel normal map
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / rowH);
    const localY = y % rowH;
    const xOff = (r % 2) * (colW * 0.5);
    const isRowJoint = localY < 2 || localY >= rowH - 2;
    for (let x = 0; x < size; x++) {
      const sx = (x - xOff + size * 2) % colW;
      const isColJoint = sx < 2 || sx >= colW - 2;
      const grain = Math.sin(x * 0.65 + y * 0.41) * 0.03 + Math.cos(x * 1.13 - y * 0.87) * 0.025;
      hBuf[y * size + x] = isRowJoint || isColJoint ? 0.25 : 0.72 + grain;
    }
  }

  const map = c ? new THREE.CanvasTexture(c) : createSolidFallbackTexture(0.73, 0.74, 0.76, true);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = buildProceduralNormalFromHeight(hBuf, size, 1.35);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;

  const set = { map, normalMap, roughnessMap: null };
  _pbrTexCache.set(key, set);
  return set;
}

/**
 * Photorealistic Seoul Road & Plaza PBR Texture Sets powered by Poly Haven CC0 1K scans!
 *  - sandstone -> Poly Haven asphalt_04 (Albedo + NormalGL + Roughness) + Korean 4-6 lane markings
 *  - pastel_pink -> Clean procedural Seoul light-grey granite ashlar pavement (no spotted paver_diff)
 *  - brick -> Poly Haven brick_wall_003 (Yeongdeungpo / Mullae Brick Plaza!)
 */
export function getRealisticRoadPBRSet(style = "sandstone") {
  const key = `roadPBR:${style}`;
  if (_pbrTexCache.has(key)) return _pbrTexCache.get(key);

  if (style === "pastel_pink") {
    const granite = getSeoulGranitePavementSet();
    _pbrTexCache.set(key, granite);
    return granite;
  }

  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");

  // Instant frame-0 base before Poly Haven scanned JPG swaps in cleanly
  if (style === "brick") {
    ctx.fillStyle = "#7a4438";
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.fillStyle = "#2b3038";
    ctx.fillRect(0, 0, size, size);
    drawKoreanHighwayMarkings(ctx, size);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const prefix = style === "brick" ? "brick" : "asphalt";
  const normalMap = _texLoader.load(`textures/pbr/${prefix}_nor.jpg`, (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;

  const roughnessMap = _texLoader.load(`textures/pbr/${prefix}_rough.jpg`, (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
  });
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  // Load Poly Haven scanned Diffuse image & composite Korean lane markings on top for asphalt!
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    ctx.drawImage(img, 0, 0, size, size);
    if (style !== "pastel_pink" && style !== "brick" && style !== "wood") {
      drawKoreanHighwayMarkings(ctx, size);
    }
    map.needsUpdate = true;
    _assetStats.pbrGroundLoaded++;
  };
  img.src = `textures/pbr/${prefix}_diff.jpg`;

  const set = { map, normalMap, roughnessMap };
  _pbrTexCache.set(key, set);
  return set;
}

/**
 * Photorealistic Urban Park Grass & Natural Ground PBR Texture Set (Poly Haven CC0 `leafy_grass`)!
 * Brightened slightly into neutral luminance so terrain vertexColors tint Yeouido Park, Hangang Park,
 * Namsan forests, and Gwanghwamun plazas naturally without crushing shadow detail!
 */
export function getRealisticGroundPBRSet() {
  if (_pbrTexCache.has("groundPBR")) return _pbrTexCache.get("groundPBR");
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#969aa0";
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = _texLoader.load("textures/pbr/grass_nor.jpg", (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;

  const roughnessMap = _texLoader.load("textures/pbr/grass_rough.jpg", (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
  });
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    ctx.drawImage(img, 0, 0, size, size);
    // 도심 지면이 올리브·갈색 흙바닥으로 탁해지지 않도록 중립 그레이스케일 미세 질감으로 변환한다.
    // 공원·산림 녹색은 TerrainAndPathEngine 정점 컬러로 선명하게 복원한다.
    const imgData = ctx.getImageData(0, 0, size, size);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = Math.min(188, Math.round(118 + (lum / 255) * 68));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    map.needsUpdate = true;
    _assetStats.pbrGroundLoaded++;
  };
  img.src = "textures/pbr/grass_diff.jpg";

  const set = { map, normalMap, roughnessMap };
  _pbrTexCache.set("groundPBR", set);
  return set;
}

/**
 * Shared Poly Haven CC0 Structural PBR Texture Triplet Loader (`concrete`, `steel`, `gravel`).
 */
function loadStructuralPBRTriplet(prefix, repeatX = 4, repeatY = 4) {
  const key = `structPBR:${prefix}:${repeatX}:${repeatY}`;
  if (_pbrTexCache.has(key)) return _pbrTexCache.get(key);

  const prep = (tex, isSRGB) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const map = prep(_texLoader.load(`textures/pbr/${prefix}_diff.jpg`, () => {
    _assetStats.pbrGroundLoaded++;
  }), true);
  const normalMap = prep(_texLoader.load(`textures/pbr/${prefix}_nor.jpg`), false);
  const roughnessMap = prep(_texLoader.load(`textures/pbr/${prefix}_rough.jpg`), false);

  const set = { map, normalMap, roughnessMap };
  _pbrTexCache.set(key, set);
  return set;
}

/** Poly Haven CC0 `concrete_wall_008` PBR material for Han River bridges, piers & Line 2 viaducts! */
export function getRealisticBridgeConcreteMat(tintHex = 0xd2d8e0, { repeatX = 4, repeatY = 2 } = {}) {
  const key = `bridgeConcrete:${tintHex}:${repeatX}:${repeatY}`;
  if (_structMatCache.has(key)) return _structMatCache.get(key);
  const set = loadStructuralPBRTriplet("concrete", repeatX, repeatY);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: set.roughnessMap,
    roughness: 0.86,
    metalness: 0.06,
  });
  mat.userData.isSharedPool = true;
  registerRainWetMaterial(mat, { dryRough: 0.86, wetRough: 0.34, dryEnv: 0.9, wetEnv: 1.7 });
  _structMatCache.set(key, mat);
  return mat;
}

/** Poly Haven CC0 `blue_metal_plate` PBR material for steel bridge trusses, gantries & overpasses! */
export function getRealisticSteelTrussMat(tintHex = 0x5282b4, { repeatX = 3, repeatY = 2 } = {}) {
  const key = `steelTruss:${tintHex}:${repeatX}:${repeatY}`;
  if (_structMatCache.has(key)) return _structMatCache.get(key);
  const set = loadStructuralPBRTriplet("steel", repeatX, repeatY);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: set.roughnessMap,
    roughness: 0.42,
    metalness: 0.76,
    envMapIntensity: 1.25,
  });
  mat.userData.isSharedPool = true;
  registerRainWetMaterial(mat, { dryRough: 0.42, wetRough: 0.18, dryEnv: 1.25, wetEnv: 2.1 });
  _structMatCache.set(key, mat);
  return mat;
}

/** Poly Haven CC0 `gravel_concrete` PBR material for Line 2 subway track ballast & concrete beds! */
export function getRealisticBallastMat(tintHex = 0x9aa0a8, { repeatX = 6, repeatY = 2 } = {}) {
  const key = `ballast:${tintHex}:${repeatX}:${repeatY}`;
  if (_structMatCache.has(key)) return _structMatCache.get(key);
  const set = loadStructuralPBRTriplet("gravel", repeatX, repeatY);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: set.roughnessMap,
    roughness: 0.94,
    metalness: 0.03,
  });
  mat.userData.isSharedPool = true;
  _structMatCache.set(key, mat);
  return mat;
}

/**
 * Realistic Reflective Animated Han River Water Normal Map (256x256 layered waves).
 */
export function getRealisticWaterNormalMap() {
  if (_pbrTexCache.has("waterNormal")) return _pbrTexCache.get("waterNormal");
  const size = 256;
  const hBuf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * Math.PI * 2;
      const w =
        Math.sin(tx * 3 + ty * 2) * 0.32 +
        Math.cos(tx * 5 - ty * 4) * 0.24 +
        Math.sin(tx * 9 + ty * 7) * 0.16 +
        Math.cos(tx * 14 - ty * 11) * 0.10;
      hBuf[y * size + x] = 0.5 + w * 0.35;
    }
  }
  const normalMap = buildProceduralNormalFromHeight(hBuf, size, 2.2);
  normalMap.repeat.set(64, 64);
  _pbrTexCache.set("waterNormal", normalMap);
  return normalMap;
}

/**
 * Photorealistic Poly Haven CC0 1K HDRI Sky & PMREM Reflection Environment!
 * Boots instantaneously with physical scattering Sky, then hot-swaps into REAL 360-deg HDRI skies
 * (day_puresky_1k.hdr / sunset_puresky_1k.hdr / night_urban_1k.hdr) for true cloud reflections
 * on every glass skyscraper and every clearcoat Blender commercial vehicle!
 */
export class RealisticSkyEnvironment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.sky = new Sky();
    this.sky.scale.setScalar(9800);
    this.scene.add(this.sky);

    this._sunVec = new THREE.Vector3();
    this._envScene = new THREE.Scene();
    this._envSky = new Sky();
    this._envSky.scale.setScalar(100);
    this._envScene.add(this._envSky);

    this._envRT = null;
    this._lastPresetKey = "";
    this._activeSlot = "day";
    this._hdriRTs = new Map();
    this._hdriRaw = new Map();

    this.updateAtmosphere({ elevationDeg: 34, azimuthDeg: 145, turbidity: 3.2, rayleigh: 1.5, nightFactor: 0 });
    this._preloadRealHDRIs();
  }

  _preloadRealHDRIs() {
    const loader = new RGBELoader();
    const sources = [
      ["day", "textures/hdri/day_puresky_1k.hdr"],
      ["sunset", "textures/hdri/sunset_puresky_1k.hdr"],
      ["night", "textures/hdri/night_urban_1k.hdr"],
      ["rain", "textures/hdri/rain_overcast_1k.hdr"],
    ];
    for (const [slot, url] of sources) {
      loader.load(
        url,
        (hdrTex) => {
          // HDRI 내 비정상 무한대/초고휘도 청록 핫스팟(night_urban_1k.hdr 등)을 PMREM 베이킹 전에 클램핑해
          // 야간 한강 수면 및 금속/유리 반사에서 발생하는 청록색 블룸 폭발을 원천 차단한다.
          const imgData = hdrTex?.image?.data;
          if (imgData && typeof imgData.length === "number") {
            const maxVal = slot === "night" ? 2.2 : slot === "sunset" ? 8.0 : 10.0;
            const stride = 4;
            const isHalf = hdrTex.type === THREE.HalfFloatType && typeof THREE.DataUtils?.fromHalfFloat === "function";
            if (!isHalf && (imgData instanceof Float32Array)) {
              for (let i = 0; i < imgData.length; i += stride) {
                for (let c = 0; c < 3; c++) {
                  const v = imgData[i + c];
                  imgData[i + c] = Number.isFinite(v) ? Math.max(0, Math.min(maxVal, v)) : 0;
                }
              }
            }
          }
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const rt = this.pmrem.fromEquirectangular(hdrTex);
          this._hdriRTs.set(slot, rt);
          this._hdriRaw.set(slot, hdrTex);
          _assetStats.hdriLoaded = this._hdriRTs.size;
          if (slot === this._activeSlot) {
            this._applyRealHdri(slot);
          }
        },
        undefined,
        () => {
          // Graceful fallback to physical Sky shader if offline
        }
      );
    }
  }

  _applyRealHdri(slot) {
    const rt = this._hdriRTs.get(slot);
    const raw = this._hdriRaw.get(slot);
    if (!rt || !raw) return false;
    this.scene.environment = rt.texture;
    if (slot === "night") {
      // night_urban_1k.hdr 내 청록색 초고휘도 핫스팟이 한강 수면을 폭발시키므로,
      // 야간 환경반사는 깨끗하고 안전한 딥블루·웜앰버 절차적 하늘 PMREM으로 생성한다.
      if (!this._nightSafeRT) {
        const safeEnvScene = new THREE.Scene();
        safeEnvScene.background = new THREE.Color(0x162440);
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(50, 24, 16),
          new THREE.MeshBasicMaterial({ color: 0x344e7d, side: THREE.BackSide })
        );
        const warmBand = new THREE.Mesh(
          new THREE.TorusGeometry(42, 4.5, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0x8a6a4b })
        );
        warmBand.rotation.x = Math.PI * 0.5;
        warmBand.position.y = -4;
        safeEnvScene.add(dome, warmBand);
        this._nightSafeRT = this.pmrem.fromScene(safeEnvScene, 0.04);
      }
      this.scene.environment = this._nightSafeRT.texture;
      this.scene.background = new THREE.Color(0x0b1528);
      this.scene.environmentIntensity = 1.08;
      this.sky.visible = false;
    } else if (slot === "rain") {
      // Authentic Poly Haven CC0 overcast pure-sky HDRI for monsoon/rain reflections!
      this.scene.background = raw;
      this.scene.backgroundIntensity = 0.72;
      this.scene.environmentIntensity = 0.88;
      this.sky.visible = false;
    } else {
      this.scene.background = raw;
      this.scene.backgroundIntensity = slot === "sunset" ? 0.92 : 1.0;
      this.scene.environmentIntensity = slot === "sunset" ? 0.82 : 0.92;
      this.sky.visible = false;
    }
    return true;
  }

  updateAtmosphere({
    elevationDeg = 34,
    azimuthDeg = 145,
    turbidity = 3.2,
    rayleigh = 1.5,
    mieCoefficient = 0.005,
    mieDirectionalG = 0.82,
    nightFactor = 0,
    isRaining = false,
  } = {}) {
    const slot = nightFactor >= 0.78 ? "night" : isRaining ? "rain" : nightFactor >= 0.25 ? "sunset" : "day";
    const slotChanged = slot !== this._activeSlot;
    this._activeSlot = slot;

    if (this._hdriRTs.has(slot)) {
      if (slotChanged || this.sky.visible) {
        this._applyRealHdri(slot);
      }
      return;
    }

    // Fallback physical Sky until real HDRI finishes streaming
    this.sky.visible = true;
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    this._sunVec.setFromSphericalCoords(1, phi, theta);

    for (const s of [this.sky, this._envSky]) {
      const u = s.material.uniforms;
      u.turbidity.value = turbidity;
      u.rayleigh.value = rayleigh;
      u.mieCoefficient.value = mieCoefficient;
      u.mieDirectionalG.value = mieDirectionalG;
      u.sunPosition.value.copy(this._sunVec);
    }

    const bucketKey = `${Math.round(elevationDeg / 6)}_${Math.round(nightFactor * 4)}`;
    if (bucketKey !== this._lastPresetKey) {
      this._lastPresetKey = bucketKey;
      const nextRT = this.pmrem.fromScene(this._envScene, 0.035);
      if (this._envRT) this._envRT.dispose();
      this._envRT = nextRT;
      this.scene.environment = nextRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.68, 0.28, nightFactor);
    }
  }

  dispose() {
    if (this._envRT) this._envRT.dispose();
    if (this._nightSafeRT) this._nightSafeRT.dispose();
    for (const rt of this._hdriRTs.values()) rt.dispose();
    for (const tex of this._hdriRaw.values()) tex.dispose();
    this.pmrem.dispose();
  }
}

/**
 * Clean-room Seoul Cinema Grading & Speed-Boost Post-FX Shader for Three.js ShaderPass.
 * Provides subtle filmic contrast/saturation polish, crisp edge vignette, and dynamic
 * nitro speed-boost radial chroma/rim pulse without blowing out highlights.
 */
export function createSeoulGradeShader() {
  return {
    name: "SeoulCinemaGradeShader",
    uniforms: {
      tDiffuse: { value: null },
      uSpeedBoost: { value: 0 },
      uNightFactor: { value: 0 },
      uVignette: { value: 0.18 },
      uContrast: { value: 1.05 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uSpeedBoost;
      uniform float uNightFactor;
      uniform float uVignette;
      uniform float uContrast;
      varying vec2 vUv;

      void main() {
        vec2 centered = vUv - vec2(0.5);
        float radial = length(centered) * 1.41421356;
        float edgeMask = smoothstep(0.28, 1.05, radial);
        float boost = clamp(uSpeedBoost, 0.0, 1.0);
        float night = clamp(uNightFactor, 0.0, 1.0);

        vec4 baseTex = texture2D(tDiffuse, vUv);
        vec3 col = baseTex.rgb;

        // Subtle radial chroma split only along outer frame during speed boost
        if (boost > 0.005) {
          vec2 dir = radial > 0.0001 ? centered / radial : vec2(0.0);
          float shift = boost * edgeMask * 0.0038;
          float rSample = texture2D(tDiffuse, clamp(vUv + dir * shift, 0.0, 1.0)).r;
          float bSample = texture2D(tDiffuse, clamp(vUv - dir * shift, 0.0, 1.0)).b;
          col.r = mix(col.r, rSample, 0.65 * boost);
          col.b = mix(col.b, bSample, 0.65 * boost);
        }

        // Filmic contrast around mid-tones with soft highlight shoulder (prevents blowout)
        float contrastAmt = clamp(uContrast + boost * 0.03, 0.9, 1.25);
        vec3 contrasted = (col - 0.5) * contrastAmt + 0.5;
        contrasted = clamp(contrasted, 0.0, 1.0);
        float knee = smoothstep(0.76, 1.0, max(contrasted.r, max(contrasted.g, contrasted.b)));
        col = mix(contrasted, min(col, contrasted), knee * 0.65);

        // Subtle saturation lift (clean natural daytime whites, richer cool night tone)
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float sat = 1.04 + boost * 0.06 + night * 0.02;
        col = mix(vec3(luma), col, sat);

        // Dynamic speed-boost radial intensity pulse (warm amber-cyan rim lift without clipping)
        if (boost > 0.005) {
          vec3 boostTint = mix(vec3(0.18, 0.52, 0.95), vec3(0.95, 0.55, 0.16), smoothstep(0.55, 1.0, radial));
          col += boostTint * (edgeMask * boost * 0.075) * (1.0 - luma * 0.65);
        }

        // Crisp edge vignette
        float vigStrength = clamp(uVignette + night * 0.07 + boost * 0.06, 0.0, 0.55);
        float vig = 1.0 - smoothstep(0.42, 1.18, radial) * vigStrength;
        col *= vig;

        gl_FragColor = vec4(clamp(col, 0.0, 1.0), baseTex.a);
      }
    `,
  };
}
