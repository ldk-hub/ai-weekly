import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { surfaceNoise } from "./SeoulSurfaceMaps.js";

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
  uSnowAmount: { value: 0.0 },
  uSunsetFactor: { value: 0.0 },
  uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
  uTime: { value: 0.0 },
};

const _archMaterials = new Map();
const _pbrTexCache = new Map();
const _structMatCache = new Map();
const _rainWetMats = [];
const _texLoader = new THREE.TextureLoader();

const _assetStats = {
  hdriLoaded: 0,
  nightHdriActive: false,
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

export function setRealisticWeatherState({
  nightFactor = null,
  rainWetness = null,
  snowAmount = null,
  sunsetFactor = null,
  sunDir = null,
  elapsedSec = null,
} = {}) {
  if (nightFactor !== null && Number.isFinite(nightFactor)) {
    _sharedUniforms.uNightFactor.value = THREE.MathUtils.clamp(nightFactor, 0, 1);
  }
  if (rainWetness !== null && Number.isFinite(rainWetness)) {
    setRealisticRainWetness(rainWetness);
  }
  if (snowAmount !== null && Number.isFinite(snowAmount)) {
    _sharedUniforms.uSnowAmount.value = THREE.MathUtils.clamp(snowAmount, 0, 1);
  }
  if (sunsetFactor !== null && Number.isFinite(sunsetFactor)) {
    _sharedUniforms.uSunsetFactor.value = THREE.MathUtils.clamp(sunsetFactor, 0, 1);
  }
  if (sunDir && Number.isFinite(sunDir.x) && Number.isFinite(sunDir.y) && Number.isFinite(sunDir.z)) {
    _sharedUniforms.uSunDir.value.set(sunDir.x, sunDir.y, sunDir.z).normalize();
  }
  if (elapsedSec !== null && Number.isFinite(elapsedSec)) {
    _sharedUniforms.uTime.value = elapsedSec;
  }
}

/**
 * Shared Poly Haven CC0 asphalt normal & roughness maps for HD/OSM roads & intersections
 * (zero duplicate HTTP fetches or GPU uploads).
 */
export function getSharedAsphaltDetailMaps() {
  const key = "sharedAsphaltDetail";
  if (_pbrTexCache.has(key)) return _pbrTexCache.get(key);
  if (typeof window === "undefined") {
    const empty = { normalMap: null, roughnessMap: null };
    _pbrTexCache.set(key, empty);
    return empty;
  }
  const normalMap = _texLoader.load("textures/pbr/asphalt_nor.jpg", (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 8;

  const roughnessMap = _texLoader.load("textures/pbr/asphalt_rough.jpg", (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
  });
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const set = { normalMap, roughnessMap };
  _pbrTexCache.set(key, set);
  return set;
}

/**
 * World-space photorealistic asphalt PBR shader injection (zero extra draw calls):
 * - Multi-scale mineral aggregate grain, subtle tar patch & tire-polished roughness contrast
 * - Physical rain puddles (mirror specular 0.045 roughness + expanding raindrop ripple rings + wet albedo darkening)
 * - Winter curb/shoulder frost dusting while keeping active tarmac darker
 * - Night wet-road subtle warm streetlight & cool sky Fresnel sheen (prevents crushed-black road void)
 */
export function enhanceRoadPBRMaterial(mat, {
  puddleScale = 0.058,
  puddleThreshold = 0.56,
  wearStrength = 0.16,
  snowEdgeStrength = 0.24,
  isSidewalk = false,
} = {}) {
  if (!mat || mat.userData?.roadPbrEnhanced) return mat;
  mat.userData.roadPbrEnhanced = true;

  if (!isSidewalk && !mat.normalMap) {
    const det = getSharedAsphaltDetailMaps();
    if (det.normalMap) {
      mat.normalMap = det.normalMap;
      mat.normalScale = new THREE.Vector2(0.48, 0.48);
    }
    if (det.roughnessMap && !mat.roughnessMap) {
      mat.roughnessMap = det.roughnessMap;
    }
  }

  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === "function") prevCompile(shader, renderer);
    shader.uniforms.uNightFactor = _sharedUniforms.uNightFactor;
    shader.uniforms.uRainWetness = _sharedUniforms.uRainWetness;
    shader.uniforms.uSnowAmount = _sharedUniforms.uSnowAmount;
    shader.uniforms.uSunsetFactor = _sharedUniforms.uSunsetFactor;
    shader.uniforms.uTime = _sharedUniforms.uTime;
    shader.uniforms.uRoadParams = { value: new THREE.Vector4(puddleScale, puddleThreshold, wearStrength, snowEdgeStrength) };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vRoadWorldPos;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 roadWp = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          roadWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vRoadWorldPos = roadWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vRoadWorldPos;
        uniform float uNightFactor;
        uniform float uRainWetness;
        uniform float uSnowAmount;
        uniform float uSunsetFactor;
        uniform float uTime;
        uniform vec4 uRoadParams;

        float roadHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.53);
          return fract(p.x * p.y);
        }
        float roadNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), u.x),
            mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 rXZ = vRoadWorldPos.xz;
        float nMacro = roadNoise(rXZ * uRoadParams.x);
        float nMid = roadNoise(rXZ * 0.24 + vec2(11.3, 7.1));
        float nFine = roadNoise(rXZ * 1.85);
        float nMicro = roadNoise(rXZ * 6.4);

        // Multi-scale aggregate & subtle asphalt patch variation (albedo floor >= 0.024 linear)
        float aggMod = mix(1.0 - uRoadParams.z, 1.0 + uRoadParams.z * 0.85, nMid * 0.55 + nFine * 0.30 + nMicro * 0.15);
        float tarPatch = smoothstep(0.76, 0.84, nMacro * 0.65 + nMid * 0.35);
        diffuseColor.rgb *= aggMod * mix(1.0, 0.84, tarPatch * 0.45);
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.024, 0.026, 0.030));

        // Physical rain puddle mask + wet porous asphalt darkening
        float puddleField = nMacro * 0.68 + nMid * 0.32;
        float puddleMask = smoothstep(uRoadParams.y - 0.08, uRoadParams.y + 0.10, puddleField) * uRainWetness;
        float wetDark = mix(1.0, 0.62, uRainWetness * (0.55 + 0.45 * puddleMask));
        diffuseColor.rgb *= wetDark;

        // Fine, jittered, sparse organic raindrop micro-glints inside puddles (zero uniform grid pattern!)
        float rippleBoost = 0.0;
        if (puddleMask > 0.08) {
          vec2 rpUv = rXZ * 3.1;
          vec2 cell = floor(rpUv);
          vec2 rnd = vec2(roadHash(cell), roadHash(cell + vec2(19.7, 7.3)));
          float activeCell = step(0.58, roadHash(cell + vec2(3.1, 41.9)));
          vec2 jitterCenter = (rnd - 0.5) * 0.56;
          vec2 fCell = fract(rpUv) - 0.5 - jitterCenter;
          float phase = fract(uTime * 1.65 + rnd.x * 3.7);
          float ringDist = abs(length(fCell) - phase * 0.34);
          rippleBoost = (1.0 - smoothstep(0.006, 0.032, ringDist)) * (1.0 - phase) * (1.0 - phase) * puddleMask * activeCell;
          diffuseColor.rgb += vec3(0.045, 0.058, 0.072) * rippleBoost;
        }

        // 3-octave fBM wispy winter frost/slush (clean snow blanket on sidewalks, light salted frost on tarmac — zero polka dots!)
        float snowFbm = nMacro * 0.42 + nMid * 0.34 + nFine * 0.16 + nMicro * 0.08;
        float snowMask = smoothstep(0.42, 0.72, snowFbm) * uSnowAmount * (1.0 - uRainWetness) * uRoadParams.w;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.88), snowMask);

        // Grazing wet-road sky/streetlight reflection sheen + anisotropic night neon/amber streaks
        vec3 rView = normalize(cameraPosition - vRoadWorldPos);
        float rFres = pow(max(0.001, 1.0 - clamp(rView.y, 0.0, 1.0)), 3.2);
        vec3 wetSheenCol = mix(
          mix(vec3(0.28, 0.34, 0.42), vec3(0.55, 0.36, 0.24), uSunsetFactor),
          mix(vec3(0.10, 0.16, 0.26), vec3(0.42, 0.28, 0.14), smoothstep(0.35, 0.85, nMid)),
          uNightFactor
        );
        // 야간 젖은 노면 시선 방향 주황 가로등·시안 네온 반사 스트릭
        vec2 streakDir = normalize(rView.xz + vec2(0.0001, 0.0001));
        vec2 streakUv = vec2(dot(rXZ, vec2(-streakDir.y, streakDir.x)) * 0.22, dot(rXZ, streakDir) * 0.032);
        float streakAmber = smoothstep(0.62, 0.92, roadNoise(streakUv + vec2(3.7, uTime * 0.02))) * puddleMask * uNightFactor;
        float streakCyan = smoothstep(0.68, 0.95, roadNoise(streakUv * 1.4 + vec2(17.1, -uTime * 0.015))) * puddleMask * uNightFactor;
        diffuseColor.rgb += wetSheenCol * rFres * (puddleMask * 0.48 + uRainWetness * 0.12);
        diffuseColor.rgb += (vec3(1.0, 0.62, 0.24) * streakAmber * 0.28 + vec3(0.18, 0.72, 1.0) * streakCyan * 0.18) * (0.25 + 0.75 * rFres);`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        // Multi-scale roughness variation: polished tire aggregate vs gritty tarmac vs mirror rain puddles
        float roadRoughMod = mix(-0.10, 0.08, nFine * 0.6 + nMicro * 0.4);
        roughnessFactor = clamp(roughnessFactor + roadRoughMod, 0.05, 0.96);
        roughnessFactor = mix(roughnessFactor, 0.048, puddleMask * 0.92);
        roughnessFactor = mix(roughnessFactor, 0.78, snowMask * 0.85);`
      );
  };
  mat.customProgramCacheKey = () => `road_pbr_v2_${isSidewalk ? 1 : 0}`;
  return mat;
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
    tileW: 6.8,
    tileH: 6.2,
    fallbackColor: [0.62, 0.59, 0.54],
    wallMetalness: 0.06,
    glassMetalness: 0.62,
    envIntensity: 0.92,
    norStrength: 0.72,
  },
  // 4: 을지로·인사동·문래·성수 적벽돌 근린상가·스튜디오
  brick_urban: {
    prefix: "textures/facades/facade_brick_urban",
    tileW: 5.6,
    tileH: 5.2,
    fallbackColor: [0.56, 0.31, 0.25],
    wallMetalness: 0.04,
    glassMetalness: 0.48,
    envIntensity: 0.78,
    norStrength: 0.78,
  },
  // 5: 경복궁·광화문·보신각·북촌 전통 한옥 목조·단청·화강석 기단
  hanok_palace: {
    prefix: "textures/facades/facade_hanok_palace",
    tileW: 7.5,
    tileH: 6.0,
    fallbackColor: [0.52, 0.22, 0.18],
    wallMetalness: 0.05,
    glassMetalness: 0.22,
    envIntensity: 0.68,
    norStrength: 0.82,
  },
  // 6: 더현대 서울·타임스퀘어·여의도 럭셔리 백화점 샴페인 테라코타·아트리움 글래스
  luxury_mall: {
    prefix: "textures/facades/facade_luxury_mall",
    tileW: 9.5,
    tileH: 8.4,
    fallbackColor: [0.76, 0.70, 0.62],
    wallMetalness: 0.28,
    glassMetalness: 0.78,
    envIntensity: 1.32,
    norStrength: 0.62,
  },
  // 7: 서울 저층 다세대·연립·빌라 (라임스톤·청고벽돌·적벽돌·1층 필로티 석재 기단 + 정밀 샷시 창호)
  korean_villa: {
    prefix: "textures/facades/facade_granite_office",
    tileW: 4.2,
    tileH: 3.4,
    fallbackColor: [0.76, 0.72, 0.66],
    wallMetalness: 0.04,
    glassMetalness: 0.56,
    envIntensity: 0.88,
    norStrength: 0.55,
    isVilla: true,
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
  "korean_villa",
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
    shader.uniforms.uRainWetness = _sharedUniforms.uRainWetness;
    shader.uniforms.uSnowAmount = _sharedUniforms.uSnowAmount;
    shader.uniforms.uSunsetFactor = _sharedUniforms.uSunsetFactor;
    shader.uniforms.uSunDir = _sharedUniforms.uSunDir;
    shader.uniforms.uFacadeDiff = { value: diffTex };
    shader.uniforms.uFacadeNor = { value: norTex };
    shader.uniforms.uFacadeRough = { value: roughTex };
    shader.uniforms.uFacadeEmit = { value: emitTex };
    shader.uniforms.uTileMeters = { value: new THREE.Vector2(spec.tileW, spec.tileH) };
    shader.uniforms.uMetalRange = { value: new THREE.Vector2(spec.wallMetalness, spec.glassMetalness) };
    shader.uniforms.uNorStrength = { value: spec.norStrength };
    shader.uniforms.uIsVilla = { value: spec.isVilla ? 1.0 : 0.0 };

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
        uniform float uRainWetness;
        uniform float uSnowAmount;
        uniform float uSunsetFactor;
        uniform vec3 uSunDir;
        uniform sampler2D uFacadeDiff;
        uniform sampler2D uFacadeNor;
        uniform sampler2D uFacadeRough;
        uniform sampler2D uFacadeEmit;
        uniform vec2 uTileMeters;
        uniform vec2 uMetalRange;
        uniform float uNorStrength;
        uniform float uIsVilla;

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
          // 서울 실사 콘크리트/자갈 옥상 + 절제된 방수 슬레이트(과도한 초록 플라스틱 느낌 제거!)
          float n1 = archHash21(floor(vArchWorldPos.xz * 0.65));
          float n2 = archHash21(floor(vArchWorldPos.xz * 2.2));
          float roofSeed = archHash21(floor(vArchWorldPos.xz * 0.075));
          vec3 concreteRoof = mix(vec3(0.115, 0.120, 0.128), vec3(0.175, 0.178, 0.184), n1 * 0.65 + n2 * 0.35);
          vec3 urethaneRoof = mix(vec3(0.088, 0.114, 0.104), vec3(0.112, 0.136, 0.124), n2);
          float useUrethane = step(0.84, roofSeed) * (1.0 - step(16.0, vArchWorldPos.y));
          // 옥상 방수 패널 줄눈 음영 + 빗물 고임(우천) + 적설(겨울)
          vec2 cellF = abs(fract(vArchWorldPos.xz * 0.32) - 0.5);
          float jointAO = mix(0.88, 1.0, smoothstep(0.42, 0.49, max(cellF.x, cellF.y)));
          vec3 roofBase = mix(concreteRoof, urethaneRoof, useUrethane) * jointAO;
          float roofPuddle = smoothstep(0.45, 0.75, n1) * uRainWetness;
          roofBase *= mix(1.0, 0.64, uRainWetness * (0.45 + 0.55 * roofPuddle));
          float roofSnow = smoothstep(0.18, 0.68, n1 * 0.55 + n2 * 0.45 + 0.25) * uSnowAmount * (1.0 - uRainWetness);
          roofBase = mix(roofBase, vec3(0.74, 0.79, 0.86), roofSnow * 0.85);
          diffuseColor.rgb = roofBase * mix(1.0, 0.36, uNightFactor);
          archRoughOut = mix(mix(0.90, 0.10, roofPuddle * 0.85), 0.78, roofSnow);
          archMetalOut = 0.03;
        } else if (uIsVilla > 0.5) {
          // 서울 실측 다세대·연립·빌라 전용 정밀 파사드 (1u = 5m 실측 층고 0.68u=3.4m, 베이 0.96u=4.8m!)
          float horizCoord = abs(archN.x) > abs(archN.z) ? vArchWorldPos.z : vArchWorldPos.x;
          float vertCoord = max(0.0, vArchWorldPos.y);
          float bldgSeed = archHash21(floor(vArchWorldPos.xz * 0.055));

          // 한국 빌라 5대 외장재 팔레트 (크림 라임스톤 / 베이지 스타코 / 적벽돌 / 청고벽돌 / 웜 그레이 석재)
          vec3 vWall = bldgSeed < 0.24
            ? vec3(0.56, 0.52, 0.46)
            : bldgSeed < 0.48
              ? vec3(0.48, 0.45, 0.41)
              : bldgSeed < 0.70
                ? vec3(0.38, 0.21, 0.16)
                : bldgSeed < 0.86
                  ? vec3(0.24, 0.26, 0.30)
                  : vec3(0.42, 0.43, 0.45);
          // 미세 석재/벽돌 줄눈 텍스처
          float courseY = fract(vertCoord * 8.5);
          float courseX = fract(horizCoord * 4.2 + floor(vertCoord * 8.5) * 0.5);
          float mortar = smoothstep(0.04, 0.12, courseY) * smoothstep(0.04, 0.12, courseX);
          vWall *= mix(0.86, 1.03, mortar);

          // 1층 필로티 / 화강석 석재 기단 (vertCoord < 0.74u = 3.7m)
          float isPiloti = 1.0 - smoothstep(0.68, 0.78, vertCoord);
          float floorIdx = floor(vertCoord / 0.68);
          float fU = fract((horizCoord + bldgSeed * 5.0) / 0.96);
          float fV = fract(vertCoord / 0.68);
          float bayIdx = floor((horizCoord + bldgSeed * 5.0) / 0.96);

          // 층간 슬래브 몰딩(띠장) & 창문 개구부 (실측 비율 샷시 창호 + 알루미늄 프레임 + 난간)
          float slabBand = smoothstep(0.0, 0.10, fV) * (1.0 - smoothstep(0.90, 1.0, fV));
          float winOuter = step(0.18, fU) * step(fU, 0.82) * step(0.22, fV) * step(fV, 0.78) * (1.0 - isPiloti);
          float winInner = step(0.22, fU) * step(fU, 0.78) * step(0.26, fV) * step(fV, 0.74) * (1.0 - isPiloti);
          float mullionMid = 1.0 - step(0.47, fU) * step(fU, 0.53);
          float railBar = step(0.28, fV) * step(fV, 0.34) * winOuter;
          float glassPane = winInner * mullionMid;

          // 1층 필로티 주차장·현관 개구부
          float pilotiOpen = isPiloti * step(0.16, fU) * step(fU, 0.84) * step(0.06, vertCoord) * (1.0 - step(0.60, vertCoord));
          vec3 pilotiStone = vec3(0.24, 0.25, 0.27) * mix(0.9, 1.04, mortar);
          vec3 wallFinal = mix(vWall * mix(0.88, 1.02, slabBand), pilotiStone, isPiloti);
          wallFinal = mix(wallFinal, vec3(0.07, 0.08, 0.10), pilotiOpen * 0.78);

          // 프레임 + 반사 유리 + 야간 따뜻한 가정집 2700K/4000K 조명
          vec3 vDir = normalize(cameraPosition - vArchWorldPos);
          float ndotv = clamp(abs(dot(archN, vDir)), 0.0, 1.0);
          float fresnel = pow(max(0.001, 1.0 - ndotv), 3.0);
          vec3 dayGlass = mix(vec3(0.10, 0.15, 0.22), vec3(0.44, 0.62, 0.80), clamp(0.22 + fresnel * 0.55, 0.0, 0.72));
          float roomSeed = archHash21(vec2(bayIdx + bldgSeed * 23.0, floorIdx + 7.1));
          float roomLit = step(0.42, roomSeed);
          vec3 warmHome = roomSeed < 0.72 ? vec3(1.05, 0.78, 0.44) : vec3(0.92, 0.96, 1.04);

          vec3 colOut = mix(wallFinal, vec3(0.12, 0.14, 0.17), winOuter * (1.0 - glassPane));
          colOut = mix(colOut, dayGlass, glassPane);
          colOut = mix(colOut, vec3(0.20, 0.23, 0.28), railBar * 0.7);

          float groundAO = mix(0.74, 1.0, smoothstep(0.0, 0.85, vertCoord));
          colOut *= groundAO * mix(1.0, 0.74, uRainWetness * (1.0 - glassPane * 0.6));
          diffuseColor.rgb = colOut * mix(1.0, 0.46, uNightFactor);

          archRoughOut = mix(0.84, 0.10, glassPane);
          archMetalOut = mix(0.04, 0.58, glassPane);
          float duskEmit = max(uNightFactor, uSunsetFactor * 0.45);
          archEmitColor = warmHome * glassPane * roomLit * duskEmit * 1.15;
          // 1층 현관 따뜻한 센서등 힌트
          archEmitColor += vec3(0.96, 0.72, 0.36) * pilotiOpen * step(0.55, archHash21(vec2(bayIdx, bldgSeed * 41.0))) * duskEmit * 0.42;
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

          // Subtle per-building architectural hue/value variation + floor slab subtle banding (1 floor = 0.72u = 3.6m!)
          vec3 toneVar = mix(vec3(0.89, 0.91, 0.94), vec3(1.09, 1.06, 1.02), bldgSeed);
          float floorPhase = fract(vertCoord / 0.72);
          float slabShade = mix(0.91, 1.03, smoothstep(0.0, 0.16, floorPhase) * (1.0 - smoothstep(0.86, 1.0, floorPhase)));

          // Sun-synced micro-relief shading from toroidal Sobel Normal Map (dynamic with time of day!)
          vec3 lightDirRef = normalize(mix(uSunDir, vec3(0.42, 0.76, 0.48), 0.28));
          vec3 tanU = normalize(cross(vec3(0.0, 1.0, 0.0), archN) + vec3(0.0001, 0.0, 0.0001));
          vec3 tanV = vec3(0.0, 1.0, 0.0);
          vec3 worldMicroN = normalize(archN + (tanU * texNor.x + tanV * texNor.y) * uNorStrength);
          float microLit = mix(0.80, 1.18, clamp(dot(worldMicroN, lightDirRef) * 0.5 + 0.5, 0.0, 1.0));

          // Ground-floor street contact AO (real 1F scale 0.95u = 4.75m, NOT 18m!) + rainwater drip streaks
          float groundAO = mix(0.70, 1.0, smoothstep(0.0, 0.95, vertCoord));
          float dripStreak = mix(0.92, 1.0, archHash21(vec2(floor(horizCoord * 0.9), floor(bldgSeed * 31.0))));

          // Glass mask derived from calibrated roughness map (smoothstep a < b 보장!)
          float glassMask = 1.0 - smoothstep(0.14, 0.32, texRough);
          vec3 vDir = normalize(cameraPosition - vArchWorldPos);
          float ndotv = clamp(abs(dot(archN, vDir)), 0.0, 1.0);
          // Physical Schlick Fresnel (GLSL NaN firewall: pow(max(0.001, ...)))
          float fresnel = pow(max(0.001, 1.0 - ndotv), 3.4);

          // Procedural fake interior room parallax & per-room blinds/occupancy variation (real floor scale 0.72u!)
          float roomParallaxH = (horizCoord + bldgSeed * 6.0) + (abs(archN.x) > abs(archN.z) ? vDir.z : vDir.x) * 0.35;
          vec2 roomCell = vec2(floor(roomParallaxH / 1.15), floor(vertCoord / 0.72));
          float roomSeed = archHash21(roomCell + vec2(bldgSeed * 19.0, 3.7));
          float roomVertLocal = fract(vertCoord / 0.72);
          // 시선 고도에 반응하는 가짜 실내 바닥/천장 깊이 그라디언트 + 슬래브 접촉 AO
          float blindDepth = smoothstep(0.18, 0.86, roomVertLocal + vDir.y * 0.24);
          float roomFloorAO = mix(0.68, 1.0, smoothstep(0.02, 0.32, roomVertLocal));
          vec3 interiorDayTint = mix(vec3(0.09, 0.13, 0.19), vec3(0.24, 0.29, 0.36), roomSeed * blindDepth) * roomFloorAO;

          // Rain wet-stone absorption & vertical wet gloss streaks on non-glass walls
          float wetWallStreak = smoothstep(0.32, 0.78, archHash21(vec2(floor(horizCoord * 1.6), 7.0)) * 0.65 + 0.35) * uRainWetness;
          vec3 baseRgb = texDiff * toneVar * slabShade * microLit * groundAO * dripStreak;
          baseRgb *= mix(1.0, 0.72, uRainWetness * (1.0 - glassMask * 0.65));

          // Sky/sunset/night grazing reflection on curtain-wall glass panes
          vec3 daySkySheen = mix(vec3(0.46, 0.66, 0.88), vec3(0.92, 0.56, 0.34), uSunsetFactor * 0.85);
          vec3 rainSkySheen = vec3(0.38, 0.46, 0.56);
          vec3 skySheen = mix(mix(daySkySheen, rainSkySheen, uRainWetness * 0.75), vec3(0.11, 0.18, 0.32), uNightFactor);
          vec3 glassCol = mix(mix(baseRgb, interiorDayTint, 0.34), skySheen, clamp(0.16 + fresnel * 0.58, 0.0, 0.72));
          diffuseColor.rgb = mix(baseRgb, glassCol, glassMask);

          // Subtle architectural edge specular bevel catch at grazing angles
          float edgeCatch = smoothstep(0.72, 0.96, 1.0 - ndotv) * (1.0 - glassMask) * 0.14;
          diffuseColor.rgb += mix(vec3(0.22, 0.24, 0.28), vec3(0.45, 0.30, 0.18), uSunsetFactor) * edgeCatch * (1.0 - uNightFactor * 0.6);

          archRoughOut = mix(texRough, max(0.06, texRough * 0.42), wetWallStreak * 0.85);
          archRoughOut = mix(archRoughOut, 0.08, glassMask * 0.82);
          archMetalOut = mix(uMetalRange.x, uMetalRange.y, glassMask);

          // Ground-floor dark slate storefront frame (TRUE 1F scale: 0.78u..0.96u = ~4.2m, NOT 17.5m!)
          float plinthBand = 1.0 - smoothstep(0.76, 0.96, vertCoord);
          float shopBay = floor((horizCoord + bldgSeed * 9.0) / 1.55);
          float shopCellU = fract((horizCoord + bldgSeed * 9.0) / 1.55);
          float shopSeed = archHash21(vec2(shopBay, floor(bldgSeed * 83.0)));
          float mullion = step(0.12, shopCellU) * step(shopCellU, 0.88) * step(0.08, fract(shopCellU * 3.0));
          float winVert = smoothstep(0.12, 0.20, vertCoord) * (1.0 - smoothstep(0.68, 0.76, vertCoord));
          float interiorDepth = mix(0.62, 1.0, smoothstep(0.14, 0.68, vertCoord));
          float retailGlass = mullion * winVert * step(0.24, shopSeed);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.105, 0.125), plinthBand * (1.0 - retailGlass * 0.72));
          diffuseColor.rgb *= mix(1.0, 0.58, uNightFactor);

          // Realistic Kelvin color-temperature variety per office/apartment window at night
          // (2700K warm home tungsten, 4200K office neutral, 6000K cool monitor glow + dark unlit rooms!)
          float roomLitMask = step(0.36, roomSeed);
          vec3 roomKelvinTint = roomSeed < 0.62
            ? vec3(1.08, 0.82, 0.50)
            : roomSeed < 0.84
              ? vec3(0.95, 0.97, 1.04)
              : vec3(0.76, 0.88, 1.08);
          float roomLumaMod = mix(0.55, 1.18, fract(roomSeed * 13.7)) * blindDepth;

          vec3 retailTint = shopSeed < 0.60 ? vec3(0.96, 0.72, 0.40) : shopSeed < 0.85 ? vec3(0.78, 0.88, 0.98) : vec3(0.94, 0.82, 0.52);
          float retailEmit = retailGlass * interiorDepth * mix(0.03, 0.42, uNightFactor);
          vec3 upperWinEmit = texEmit * roomKelvinTint * roomLumaMod * mix(0.22, 1.0, roomLitMask) * (1.0 - plinthBand);
          archEmitColor = upperWinEmit * mix(0.03, 0.84, uNightFactor) + retailTint * retailEmit;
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
      const u = x / size;
      const v = y / size;
      const swell = surfaceNoise(u, v, 6, 13, 17);
      const crossWave = surfaceNoise(u, v, 13, 18, 3);
      const ripples = Math.sin(tx * 2 + ty * 5 + swell * 4.7);
      hBuf[y * size + x] = swell * 0.22 + crossWave * 0.16 + ripples * 0.11;
    }
  }
  const normalMap = buildProceduralNormalFromHeight(hBuf, size, 2.25);
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.anisotropy = 4;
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
    this._nightBackdrops = new Map();
    this._disposed = false;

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
          if (this._disposed) { hdrTex.dispose(); return; }
          // RGBELoader 기본 출력 HalfFloatType(Uint16Array) 및 Float32Array 모두 디코딩해
          // RGB 공통 비율 소프트-니 압축 후 재인코딩한다 (야간 HDR 최대 64992 핫스팟과 청록 폭발 원천 제어).
          const imgData = hdrTex?.image?.data;
          if (imgData && typeof imgData.length === "number") {
            const isFloat = imgData instanceof Float32Array;
            const isHalf = imgData instanceof Uint16Array &&
              typeof THREE.DataUtils?.fromHalfFloat === "function" &&
              typeof THREE.DataUtils?.toHalfFloat === "function";
            const knee = slot === "night" ? 1.2 : slot === "sunset" ? 4.0 : 5.0;
            const ceiling = slot === "night" ? 2.8 : slot === "sunset" ? 8.0 : 10.0;
            const span = Math.max(0.001, ceiling - knee);

            if (isFloat || isHalf) {
              for (let i = 0; i < imgData.length; i += 4) {
                let r = isHalf ? THREE.DataUtils.fromHalfFloat(imgData[i]) : imgData[i];
                let g = isHalf ? THREE.DataUtils.fromHalfFloat(imgData[i + 1]) : imgData[i + 1];
                let b = isHalf ? THREE.DataUtils.fromHalfFloat(imgData[i + 2]) : imgData[i + 2];
                r = Number.isFinite(r) && r > 0 ? r : 0;
                g = Number.isFinite(g) && g > 0 ? g : 0;
                b = Number.isFinite(b) && b > 0 ? b : 0;

                const peak = Math.max(r, g, b);
                if (peak > knee) {
                  // 색조 왜곡 없이 RGB 공통 비율로 소프트-니 압축
                  const compressed = knee + span * (1.0 - Math.exp(-(peak - knee) / span));
                  const scale = compressed / peak;
                  r *= scale;
                  g *= scale;
                  b *= scale;
                }
                if (isHalf) {
                  imgData[i] = THREE.DataUtils.toHalfFloat(r);
                  imgData[i + 1] = THREE.DataUtils.toHalfFloat(g);
                  imgData[i + 2] = THREE.DataUtils.toHalfFloat(b);
                } else {
                  imgData[i] = r;
                  imgData[i + 1] = g;
                  imgData[i + 2] = b;
                }
              }
              hdrTex.needsUpdate = true;
            }
          }
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const rt = this.pmrem.fromEquirectangular(hdrTex);
          this._hdriRTs.set(slot, rt);
          this._hdriRaw.set(slot, hdrTex);
          _assetStats.hdriLoaded = this._hdriRTs.size;
          if (slot === this._activeSlot || (slot === "rain" && this._activeSlot === "night" && this._nightOvercast)) {
            this._applyRealHdri(this._activeSlot);
          }
        },
        undefined,
        () => {
          // Graceful fallback to physical Sky shader if offline
        }
      );
    }
  }

  _getNightFallbackRT() {
    if (!this._nightSafeRT) {
      const safeEnvScene = new THREE.Scene();
      safeEnvScene.background = new THREE.Color(0x162440);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(50, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0x385586, side: THREE.BackSide })
      );
      const moonCard = new THREE.Mesh(
        new THREE.SphereGeometry(8.5, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0x9ec0f2 })
      );
      moonCard.position.set(-22, 34, 18);
      const warmBand = new THREE.Mesh(
        new THREE.TorusGeometry(42, 5.2, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x9c724c })
      );
      warmBand.rotation.x = Math.PI * 0.5;
      warmBand.position.y = -3.5;
      safeEnvScene.add(dome, moonCard, warmBand);
      this._nightSafeRT = this.pmrem.fromScene(safeEnvScene, 0.04);
    }
    return this._nightSafeRT;
  }

  _getNightSkyBackdropTex() {
    if (this._nightSkyTex) return this._nightSkyTex;
    if (typeof document === "undefined") {
      this._nightSkyTex = new THREE.Color(0x0b1528);
      return this._nightSkyTex;
    }
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 512;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, "#050b18");
    g.addColorStop(0.32, "#0a162c");
    g.addColorStop(0.49, "#162642");
    g.addColorStop(0.55, "#23314c"); // 서울 도심 야간 수평선 은은한 스카이글로우
    g.addColorStop(0.75, "#0d1729");
    g.addColorStop(1.0, "#060b14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    this._nightSkyTex = tex;
    return tex;
  }

  _getNightHdrBackdrop() {
    const rainy = this._nightOvercast && this._hdriRaw.has("rain");
    const key = rainy ? "clouds" : "clear";
    if (this._nightBackdrops.has(key)) return this._nightBackdrops.get(key);
    const night = this._hdriRaw.get("night")?.image;
    if (!night) return this._getNightSkyBackdropTex();
    const clouds = rainy ? this._hdriRaw.get("rain").image : night;
    const width = 512;
    const height = 256;
    const data = new Uint16Array(width * height * 4);
    const horizon = new THREE.Color(rainy ? 0x233147 : 0x1c2d49);
    const zenith = new THREE.Color(rainy ? 0x101822 : 0x070f21);
    const radiance = new THREE.Color();
    const low = new THREE.Color(0x080e19);
    const get = (raw, u, v, channel) => {
      const x = Math.min(raw.width - 1, Math.floor(u * raw.width));
      const y = Math.min(raw.height - 1, Math.floor((1 - v) * raw.height));
      const value = raw.data[(y * raw.width + x) * 4 + channel];
      return raw.data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(value) : value;
    };
    for (let j = 0; j < height; j++) {
      const v = (j + 0.5) / height;
      const groundFade = THREE.MathUtils.smoothstep(v, 0.33, 0.51);
      const skyFade = THREE.MathUtils.smoothstep(v, 0.50, 0.96);
      const skyImageWeight = THREE.MathUtils.smoothstep(v, 0.61, 0.79);
      for (let i = 0; i < width; i++) {
        const u = (i + 0.5) / width;
        // Suppress the photographed horizon and street fixtures, preserve sky texture and angular variation.
        const luminance = 0.2126 * get(clouds, u, v, 0) + 0.7152 * get(clouds, u, v, 1) + 0.0722 * get(clouds, u, v, 2);
        const cloudLift = Math.min(rainy ? 0.032 : 0.015, luminance * (rainy ? 0.012 : 0.42)) * skyImageWeight;
        radiance.copy(horizon).lerp(zenith, skyFade).lerp(low, 1 - groundFade);
        const index = (j * width + i) * 4;
        data[index] = THREE.DataUtils.toHalfFloat(radiance.r + cloudLift * 0.67);
        data[index + 1] = THREE.DataUtils.toHalfFloat(radiance.g + cloudLift * 0.90);
        data[index + 2] = THREE.DataUtils.toHalfFloat(radiance.b + cloudLift);
        data[index + 3] = THREE.DataUtils.toHalfFloat(1);
      }
    }
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.name = rainy ? "Night HDRI with overcast detail" : "Night HDRI sky";
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this._nightBackdrops.set(key, tex);
    return tex;
  }

  getState() {
    return { slot: this._activeSlot, hdri: this._hdriRTs.has(this._activeSlot), visibleSky: this.scene.background?.name || "" };
  }

  _applyRealHdri(slot) {
    const rt = this._hdriRTs.get(slot);
    const raw = this._hdriRaw.get(slot);
    if (!rt || !raw) {
      _assetStats.nightHdriActive = false;
      return false;
    }
    this.scene.environment = rt.texture;
    if (slot === "night") {
      this.scene.background = this._getNightHdrBackdrop();
      this.scene.backgroundIntensity = 1.0;
      this.scene.backgroundBlurriness = 0.0;
      this.scene.environmentIntensity = this._nightOvercast ? 0.75 : 0.96;
      this.sky.visible = false;
      _assetStats.nightHdriActive = true;
    } else if (slot === "rain") {
      raw.name = "Overcast HDRI";
      this.scene.background = raw;
      this.scene.backgroundIntensity = 0.72;
      this.scene.backgroundBlurriness = 0.0;
      this.scene.environmentIntensity = 0.88;
      this.sky.visible = false;
      _assetStats.nightHdriActive = false;
    } else {
      raw.name = slot === "sunset" ? "Twilight HDRI" : "Day HDRI";
      this.scene.background = raw;
      this.scene.backgroundIntensity = slot === "sunset" ? 0.88 : 0.96;
      this.scene.backgroundBlurriness = 0.0;
      this.scene.environmentIntensity = slot === "sunset" ? 0.82 : 0.92;
      this.sky.visible = false;
      _assetStats.nightHdriActive = false;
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
    sunDirection = null,
  } = {}) {
    const slot = nightFactor >= 0.78 ? "night" : isRaining ? "rain" : nightFactor >= 0.25 ? "sunset" : "day";
    const slotChanged = slot !== this._activeSlot;
    this._activeSlot = slot;
    const nightWeatherChanged = this._nightOvercast !== isRaining;
    this._nightOvercast = isRaining;
    const hasHdr = this._hdriRTs.has(slot);
    const hasSun = slot === "day" || slot === "sunset";
    let skyYaw = 0;
    if (hasHdr && hasSun && sunDirection) {
      // The solar disc in the shipped maps is at u=.625 (day) and u=.6045 (twilight).
      // Rotate both the panorama and the PMREM to match the same key light and water glint.
      const azimuth = Math.atan2(sunDirection.z, sunDirection.x);
      const sourceAzimuth = (slot === "day" ? 0.125 : 0.1045) * Math.PI * 2;
      const altitude = THREE.MathUtils.degToRad(slot === "day" ? 47.4 : 2.1);
      skyYaw = sourceAzimuth - azimuth;
      sunDirection.set(Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude), Math.sin(azimuth) * Math.cos(altitude));
    }
    this.scene.backgroundRotation.y = skyYaw;
    this.scene.environmentRotation.y = skyYaw;

    if (hasHdr) {
      if (slotChanged || this.sky.visible || (slot === "night" && (!_assetStats.nightHdriActive || nightWeatherChanged))) {
        this._applyRealHdri(slot);
      }
      return;
    }

    // 야간 HDRI 로딩 전/오프라인 시에는 안전한 딥블루 야간 폴백 PMREM 사용
    if (slot === "night") {
      this.scene.environment = this._getNightFallbackRT().texture;
      this.scene.background = this._getNightSkyBackdropTex();
      this.scene.backgroundIntensity = 1.0;
      this.scene.environmentIntensity = 1.1;
      this.sky.visible = false;
      _assetStats.nightHdriActive = false;
      return;
    }

    // Fallback physical Sky until real HDRI finishes streaming
    this.sky.visible = true;
    _assetStats.nightHdriActive = false;
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    if (sunDirection) this._sunVec.copy(sunDirection);
    else this._sunVec.setFromSphericalCoords(1, phi, theta);

    for (const s of [this.sky, this._envSky]) {
      const u = s.material.uniforms;
      u.turbidity.value = turbidity;
      u.rayleigh.value = rayleigh;
      u.mieCoefficient.value = mieCoefficient;
      u.mieDirectionalG.value = mieDirectionalG;
      u.sunPosition.value.copy(this._sunVec);
    }

    const bucketKey = slot;
    if (bucketKey !== this._lastPresetKey || !this._envRT) {
      this._lastPresetKey = bucketKey;
      const nextRT = this.pmrem.fromScene(this._envScene, 0.035);
      if (this._envRT) this._envRT.dispose();
      this._envRT = nextRT;
    }
    // 캐시 재사용 시에도 야간 폴백 PMREM(_nightSafeRT) 잔류를 방지하도록 환경/배경/강도를 항상 복원한다.
    this.scene.environment = this._envRT.texture;
    this.scene.background = null;
    this.scene.backgroundBlurriness = 0.0;
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.68, 0.28, nightFactor);
  }

  dispose() {
    this._disposed = true;
    this.scene.remove(this.sky);
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this._envSky.geometry.dispose();
    this._envSky.material.dispose();
    for (const tex of this._nightBackdrops.values()) tex.dispose();
    if (this._envRT) this._envRT.dispose();
    if (this._nightSafeRT) this._nightSafeRT.dispose();
    if (this._nightSkyTex?.dispose) this._nightSkyTex.dispose();
    for (const rt of this._hdriRTs.values()) rt.dispose();
    for (const tex of this._hdriRaw.values()) tex.dispose();
    this.pmrem.dispose();
  }
}

/**
 * Blender 5.0 AgX / Cinema Lookdev Post-FX Shader for Three.js ShaderPass:
 *  1. Subtle corner lens chromatic aberration (ramps cleanly on nitro speed boost)
 *  2. Optical film Halation (warm crimson-amber emulsion bleed around bright highlights)
 *  3. AgX-inspired highlight desaturation shoulder (prevents harsh digital neon clipping)
 *  4. Time & weather split-tone color balance (Day / Sunset / Night / Rain / Winter)
 *  5. Crisp edge vignette + strictly-final organic 35mm micro film grain
 */
export function createSeoulGradeShader() {
  return {
    name: "SeoulCinemaGradeShader",
    uniforms: {
      tDiffuse: { value: null },
      uSpeedBoost: { value: 0 },
      uNightFactor: { value: 0 },
      uFlight: { value: 0 },
      uFestival: { value: 0 },
      uRainWetness: { value: 0 },
      uSunsetFactor: { value: 0 },
      uSnowAmount: { value: 0 },
      uVignette: { value: 0.16 },
      uContrast: { value: 1.027 },
      uSonicCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uSonicPhase: { value: 0 },
      uSonicStrength: { value: 0 },
      uSonicMotion: { value: 0 },
      uSonicAspect: { value: 1 },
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
      uniform float uFlight;
      uniform float uFestival;
      uniform float uRainWetness;
      uniform float uSunsetFactor;
      uniform float uSnowAmount;
      uniform float uVignette;
      uniform float uContrast;
      uniform vec2 uSonicCenter;
      uniform float uSonicPhase;
      uniform float uSonicStrength;
      uniform float uSonicMotion;
      uniform float uSonicAspect;
      varying vec2 vUv;

      float gradeHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 centered = vUv - vec2(0.5);
        float radial = length(centered) * 1.41421356;
        float edgeMask = smoothstep(0.28, 1.05, radial);
        float boost = clamp(uSpeedBoost, 0.0, 1.0);
        float night = clamp(uNightFactor, 0.0, 1.0);
        float rain = clamp(uRainWetness, 0.0, 1.0);
        float sunset = clamp(uSunsetFactor, 0.0, 1.0);
        float snow = clamp(uSnowAmount, 0.0, 1.0);

        vec2 sceneUv = vUv;
        vec2 sonicFringe = vec2(0.0);
        float compression = 0.0;
        float pressureRim = 0.0;
        if (uSonicStrength > 0.001) {
          float impulse = uSonicStrength * (1.0 - smoothstep(0.23, 0.92, uSonicPhase));
          vec2 pressure = vUv - uSonicCenter;
          vec2 aspect = max(vec2(uSonicAspect, 1.0 / uSonicAspect), vec2(1.0));
          float radius = length(pressure * aspect);
          float wave = mix(0.10, 1.38, 1.0 - pow(max(1.0 - clamp(uSonicPhase, 0.0, 1.0), 0.0001), 2.1));
          float band = (radius - wave) / (0.065 + 0.044 * uSonicPhase);
          float front = exp(-band * band);
          float wake = exp(-(band + 1.45) * (band + 1.45));
          float motion = impulse * uSonicMotion;
          vec2 push = pressure / max(radius, 0.001);
          sceneUv = clamp(vUv + push * ((front - 0.62 * wake) * 0.052 * motion), 0.0, 1.0);
          sonicFringe = push * front * 0.0065 * motion;
          compression = wake * motion;
          pressureRim = front * motion + edgeMask * impulse * (1.0 - uSonicMotion) * 0.23;
        }
        vec4 baseTex = texture2D(tDiffuse, sceneUv);
        vec3 col = baseTex.rgb;

        // 1. Subtle physical corner lens dispersion (0.0007 resting, ramping cleanly with speed boost)
        vec2 dir = radial > 0.0001 ? centered / radial : vec2(0.0);
        float shift = (0.00045 + boost * 0.0022) * edgeMask;
        float caMix = max((0.17 + boost * 0.38) * (1.0 - uFlight * 0.70), pressureRim * 0.58);
        vec2 separation = dir * shift + sonicFringe;
        float rSample = texture2D(tDiffuse, clamp(sceneUv + separation, 0.0, 1.0)).r;
        float bSample = texture2D(tDiffuse, clamp(sceneUv - separation, 0.0, 1.0)).b;
        col.r = mix(col.r, rSample, caMix);
        col.b = mix(col.b, bSample, caMix);
        col *= 1.0 - compression * 0.31;
        col += vec3(0.055, 0.19, 0.29) * pressureRim * 0.43;

        // 2. Optical film Halation (warm crimson-amber emulsion halo around bright highlights, strongest at night/sunset)
        float halWeight = 0.025 + night * 0.045 + sunset * 0.037 + uFestival * 0.07;
        vec2 hOff = vec2(0.0032, 0.0056);
        vec3 h1 = texture2D(tDiffuse, clamp(sceneUv + vec2( hOff.x,  0.0), 0.0, 1.0)).rgb;
        vec3 h2 = texture2D(tDiffuse, clamp(sceneUv + vec2(-hOff.x,  0.0), 0.0, 1.0)).rgb;
        vec3 h3 = texture2D(tDiffuse, clamp(sceneUv + vec2( 0.0,  hOff.y), 0.0, 1.0)).rgb;
        vec3 h4 = texture2D(tDiffuse, clamp(sceneUv + vec2( 0.0, -hOff.y), 0.0, 1.0)).rgb;
        vec3 avgBlur = (h1 + h2 + h3 + h4) * 0.25;
        float blurPeak = max(avgBlur.r, max(avgBlur.g, avgBlur.b));
        float halMask = smoothstep(1.03, 2.3, blurPeak);
        col += vec3(1.0, 0.34, 0.12) * (halMask * halWeight * clamp(vec3(1.0) - col * 0.55, 0.0, 1.0));

        // 3. AgX-inspired highlight desaturation shoulder (creamy filmic highlight rolloff, zero neon clipping)
        float peak = max(col.r, max(col.g, col.b));
        float agxKnee = smoothstep(0.92, 3.8, peak);
        float lumaPre = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, vec3(lumaPre) * vec3(1.01, 1.00, 0.985), agxKnee * 0.34);

        // Soft shadow lift at night so car bodies & asphalt never crush to dead black void
        col += vec3(0.0045, 0.0065, 0.0095) * (1.0 - smoothstep(0.0, 0.25, lumaPre)) * night;

        // 4. Filmic S-curve contrast around mid-tones + split-tone weather/time Color Balance (선형 HDR 보존 — 선행 0..1 클립 제거!)
        float contrastAmt = clamp(uContrast + boost * 0.03 + rain * 0.025, 0.92, 1.24);
        vec3 baseClamped = max(col, vec3(0.0));
        vec3 lowBand = min(baseClamped, vec3(1.0));
        vec3 highTail = max(baseClamped - vec3(1.0), vec3(0.0));
        vec3 contrasted = max((lowBand - 0.5) * contrastAmt + 0.5, vec3(0.0));
        float knee = smoothstep(0.76, 1.0, max(contrasted.r, max(contrasted.g, contrasted.b)));
        col = mix(contrasted, min(lowBand, contrasted), knee * 0.68) + highTail;

        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float shadowW = 1.0 - smoothstep(0.05, 0.52, luma);
        float highW = smoothstep(0.48, 0.94, luma);
        // Subtle warm sunlit highlights + cool slate shadows in day; deeper cinematic grading in sunset/night/rain
        vec3 shadowTint = mix(vec3(0.97, 0.99, 1.03), vec3(0.92, 0.96, 1.06), clamp(night + rain * 0.65 + snow * 0.4, 0.0, 1.0));
        vec3 highTint = mix(vec3(1.02, 1.005, 0.985), vec3(1.08, 0.97, 0.88), sunset * 0.9);
        highTint = mix(highTint, vec3(0.95, 0.99, 1.04), rain * 0.6 + snow * 0.45);
        col *= mix(vec3(1.0), shadowTint, shadowW * 0.55);
        col *= mix(vec3(1.0), highTint, highW * 0.55);

        // Saturation tuning (slight moody desaturation in rain, crisp pop in day/sunset)
        float sat = 1.026 + sunset * 0.046 + uFestival * 0.065 - rain * 0.11 - snow * 0.07 - uFlight * 0.04;
        col = max(mix(vec3(luma), col, sat), vec3(0.0));

        // Dynamic speed-boost radial intensity pulse
        if (boost > 0.005) {
          vec3 boostTint = mix(vec3(0.18, 0.52, 0.95), vec3(0.95, 0.55, 0.16), smoothstep(0.55, 1.0, radial));
          col += boostTint * (edgeMask * boost * mix(0.034, 0.009, uFlight)) * max(0.0, 1.0 - luma * 0.65);
        }

        // Crisp edge vignette
        float vigStrength = clamp(uVignette + night * 0.06 + rain * 0.05 + boost * 0.06, 0.0, 0.48);
        float vig = 1.0 - smoothstep(0.45, 1.20, radial) * vigStrength;
        col *= vig;

        // Display-space dither keeps fine dark surfaces clean and does not amplify HDR bloom.
        gl_FragColor = vec4(col, baseTex.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float gSeed = gradeHash(gl_FragCoord.xy) - 0.5;
        float grainAmt = mix(0.005, 0.0028, uFlight) * (0.36 + 0.64 * smoothstep(0.06, 0.42, luma));
        gl_FragColor.rgb = clamp(gl_FragColor.rgb + gSeed * grainAmt, 0.0, 1.0);
      }
    `,
  };
}
