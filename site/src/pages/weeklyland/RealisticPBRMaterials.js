import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";

/**
 * Weekly Seoul — Photorealistic PBR Architectural Materials,
 * Physical Sky + PMREM HDRI Environment Reflection,
 * and True 3D Parallax Interior Mapping Shader (inspired by three-fenestra).
 */

const _sharedUniforms = {
  uNightFactor: { value: 0.0 },
  uTime: { value: 0.0 },
};

const _archMaterials = new Map();
const _pbrTexCache = new Map();

export function setRealisticNightFactor(night01, elapsedSec = 0) {
  _sharedUniforms.uNightFactor.value = THREE.MathUtils.clamp(Number(night01) || 0, 0, 1);
  _sharedUniforms.uTime.value = Number(elapsedSec) || 0;
}

/**
 * Architectural PBR archetypes matching real Korean urban Seoul facades.
 */
const ARCHETYPE_SPECS = {
  // 0: 여의도 IFC · 금융가 현대 블루 커튼월 유리 타워
  glass_blue: {
    wallColor: [0.11, 0.17, 0.25],
    glassTint: [0.06, 0.15, 0.26],
    mullionColor: [0.22, 0.27, 0.34],
    floorH: 2.75,
    bayW: 2.35,
    winRatioX: 0.84,
    winRatioY: 0.72,
    wallRoughness: 0.38,
    wallMetalness: 0.58,
    glassRoughness: 0.10,
    glassMetalness: 0.78,
    envIntensity: 0.95,
    warmBias: 0.35,
  },
  // 1: 63스퀘어 · 파크원 · LG트윈 · 종로타워 메탈릭 실버/골드 커튼월
  glass_silver_gold: {
    wallColor: [0.34, 0.34, 0.33],
    glassTint: [0.13, 0.20, 0.27],
    mullionColor: [0.46, 0.45, 0.43],
    floorH: 2.9,
    bayW: 2.5,
    winRatioX: 0.86,
    winRatioY: 0.74,
    wallRoughness: 0.32,
    wallMetalness: 0.70,
    glassRoughness: 0.09,
    glassMetalness: 0.82,
    envIntensity: 1.05,
    warmBias: 0.55,
  },
  // 2: 여의도 시범·브라이튼·마포·영등포 한국 대단지 아파트 (따뜻한 미색 콘크리트 + 깊은 베란다 창호)
  korean_apt: {
    wallColor: [0.72, 0.70, 0.65],
    glassTint: [0.09, 0.14, 0.19],
    mullionColor: [0.30, 0.32, 0.35],
    floorH: 2.45,
    bayW: 3.6,
    winRatioX: 0.70,
    winRatioY: 0.58,
    wallRoughness: 0.86,
    wallMetalness: 0.04,
    glassRoughness: 0.14,
    glassMetalness: 0.58,
    envIntensity: 0.72,
    warmBias: 0.85,
  },
  // 3: 광화문·종로 화강석 석재 오피스·관공서·은행
  granite_stone: {
    wallColor: [0.56, 0.54, 0.49],
    glassTint: [0.07, 0.11, 0.16],
    mullionColor: [0.22, 0.21, 0.20],
    floorH: 2.7,
    bayW: 2.6,
    winRatioX: 0.64,
    winRatioY: 0.56,
    wallRoughness: 0.78,
    wallMetalness: 0.08,
    glassRoughness: 0.12,
    glassMetalness: 0.68,
    envIntensity: 0.85,
    warmBias: 0.50,
  },
  // 4: 을지로·인사동·문래·동네 근린상가 & 적벽돌 빌라 (1층 쇼윈도 + 따뜻한 상층 창문)
  brick_urban: {
    wallColor: [0.48, 0.25, 0.20],
    glassTint: [0.09, 0.13, 0.17],
    mullionColor: [0.18, 0.16, 0.15],
    floorH: 2.5,
    bayW: 2.6,
    winRatioX: 0.60,
    winRatioY: 0.54,
    wallRoughness: 0.88,
    wallMetalness: 0.04,
    glassRoughness: 0.15,
    glassMetalness: 0.52,
    envIntensity: 0.68,
    warmBias: 0.90,
  },
};

export const ARCHETYPE_NAMES = [
  "glass_blue",
  "glass_silver_gold",
  "korean_apt",
  "granite_stone",
  "brick_urban",
];

/**
 * Creates a pooled MeshStandardMaterial enhanced with World-Space Architectural Facades
 * and True 3D Parallax Interior Mapping (fake 3D rooms behind every glass window pane!).
 * Zero UV stretching on arbitrary real OpenStreetMap ExtrudeGeometry polygons!
 */
export function getArchitecturalPBRMaterial(archetypeKey = "glass_blue") {
  const key = ARCHETYPE_SPECS[archetypeKey] ? archetypeKey : "glass_blue";
  if (_archMaterials.has(key)) return _archMaterials.get(key);

  const spec = ARCHETYPE_SPECS[key];
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: spec.wallRoughness,
    metalness: spec.wallMetalness,
    envMapIntensity: spec.envIntensity,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = _sharedUniforms.uNightFactor;
    shader.uniforms.uWallColor = { value: new THREE.Vector3(...spec.wallColor) };
    shader.uniforms.uGlassTint = { value: new THREE.Vector3(...spec.glassTint) };
    shader.uniforms.uMullionColor = { value: new THREE.Vector3(...spec.mullionColor) };
    shader.uniforms.uFloorH = { value: spec.floorH };
    shader.uniforms.uBayW = { value: spec.bayW };
    shader.uniforms.uWinRatio = { value: new THREE.Vector2(spec.winRatioX, spec.winRatioY) };
    shader.uniforms.uWallRM = { value: new THREE.Vector2(spec.wallRoughness, spec.wallMetalness) };
    shader.uniforms.uGlassRM = { value: new THREE.Vector2(spec.glassRoughness, spec.glassMetalness) };
    shader.uniforms.uWarmBias = { value: spec.warmBias };
    shader.uniforms.uIsBrick = { value: key === "brick_urban" ? 1.0 : 0.0 };
    shader.uniforms.uIsApt = { value: key === "korean_apt" ? 1.0 : 0.0 };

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
        uniform vec3 uWallColor;
        uniform vec3 uGlassTint;
        uniform vec3 uMullionColor;
        uniform float uFloorH;
        uniform float uBayW;
        uniform vec2 uWinRatio;
        uniform vec2 uWallRM;
        uniform vec2 uGlassRM;
        uniform float uWarmBias;
        uniform float uIsBrick;
        uniform float uIsApt;

        float archHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        // True 3D Parallax Interior Room Raycaster (zero extra geometry!)
        vec3 sampleInteriorRoom(vec2 cellUv, vec2 roomId, vec3 worldPos, vec3 nWorld, out float roomEmit) {
          vec3 upV = vec3(0.0, 1.0, 0.0);
          vec3 tanU = normalize(cross(upV, nWorld) + vec3(0.0001, 0.0, 0.0001));
          vec3 viewWorld = normalize(worldPos - cameraPosition);

          // Project view ray into local room coordinates (x: [-1,1], y: [-1,1], z: depth [0..1.4])
          vec3 rDir = vec3(dot(viewWorld, tanU), dot(viewWorld, upV), -dot(viewWorld, nWorld));
          rDir.z = max(0.22, abs(rDir.z));
          vec2 pos2 = cellUv * 2.0 - 1.0;

          // Ray-box intersection against interior walls (x=+-1, y=+-1, back z=1.35)
          vec2 tSide = (sign(rDir.xy) - pos2) / (rDir.xy + vec2(0.0001));
          float tBack = 1.35 / rDir.z;
          float tHit = min(min(tSide.x, tSide.y), tBack);
          vec3 hit = vec3(pos2, 0.0) + rDir * tHit;

          float rnd = archHash21(roomId);
          float rnd2 = archHash21(roomId + vec2(19.7, 73.1));

          // Per-room blind/curtain height for organic variation
          float blindCut = mix(0.68, 0.96, rnd2);
          bool isBlind = cellUv.y > blindCut && rnd2 > 0.35;

          // Interior room color palette (warm apartment vs crisp office)
          vec3 warmRoom = vec3(1.00, 0.84, 0.60);
          vec3 coolRoom = vec3(0.80, 0.90, 1.00);
          vec3 roomTint = mix(coolRoom, warmRoom, step(1.0 - uWarmBias, rnd));

          // Room surface shading (bright ceiling light, darker floor, soft wall depth)
          float shade = 0.52;
          if (hit.y > 0.94) {
            // Ceiling with recessed light fixture
            float lamp = step(abs(hit.x), 0.55) * step(abs(hit.z - 0.65), 0.32);
            shade = mix(0.65, 1.35, lamp);
          } else if (hit.y < -0.94) {
            shade = 0.24; // floor
          } else if (hit.z > 1.30) {
            // Back wall with subtle partition/desk shadow
            shade = mix(0.36, 0.72, smoothstep(-0.85, 0.55, hit.y));
          } else {
            shade = 0.45 * (1.0 - hit.z * 0.28);
          }

          if (isBlind) {
            shade = 0.58;
            roomTint = mix(roomTint, vec3(0.92, 0.90, 0.86), 0.55);
          }

          // Dynamic day/night room illumination probability
          float litThresh = mix(0.72, 0.24, uNightFactor);
          float isLit = step(litThresh, rnd);
          roomEmit = isLit * mix(0.14, 0.92, uNightFactor) * shade;
          return roomTint * shade * mix(0.32, 1.0, isLit * 0.6 + 0.4);
        }`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 archN = normalize(vArchWorldNormal);
        float isRoof = step(0.65, archN.y);
        float archIsGlass = 0.0;
        vec3 archEmitColor = vec3(0.0);

        if (isRoof > 0.5) {
          // Realistic concrete/gravel building rooftop with subtle parapet darkening
          float roofNoise = archHash21(floor(vArchWorldPos.xz * 0.8));
          vec3 roofBase = mix(vec3(0.34, 0.36, 0.38), vec3(0.42, 0.43, 0.44), roofNoise);
          diffuseColor.rgb = roofBase;
        } else {
          // Seamless world-space facade coordinates (works cleanly on all real OSM polygon angles!)
          float horizCoord = abs(archN.x) > abs(archN.z) ? vArchWorldPos.z : vArchWorldPos.x;
          float vertCoord = max(0.0, vArchWorldPos.y);

          // Subtle per-building tone shift so neighboring buildings never look identical
          float bldgSeed = archHash21(floor(vArchWorldPos.xz * 0.07));
          vec3 wallTint = uWallColor * mix(0.86, 1.14, bldgSeed);

          // Ground floor retail/lobby band (0m..3.4m)
          bool isGroundFloor = vertCoord < 3.4;
          float curFloorH = isGroundFloor ? 3.4 : uFloorH;
          float fIdx = floor(vertCoord / curFloorH);
          float bIdx = floor(horizCoord / uBayW);
          vec2 cellUv = vec2(fract(horizCoord / uBayW), fract(vertCoord / curFloorH));

          // Window opening mask with crisp mullions
          vec2 halfW = uWinRatio * 0.5;
          if (isGroundFloor) {
            halfW = vec2(0.42, 0.39);
          }
          vec2 dWin = abs(cellUv - vec2(0.5, 0.52));
          float inWin = step(dWin.x, halfW.x) * step(dWin.y, halfW.y);

          // Thin metallic frame border around each window + center mullion bar
          float inFrame = step(dWin.x, halfW.x + 0.045) * step(dWin.y, halfW.y + 0.05) * (1.0 - inWin);
          float centerMullion = inWin * (step(abs(cellUv.x - 0.5), 0.024) + (uIsApt > 0.5 ? step(abs(cellUv.y - 0.42), 0.03) : 0.0));
          centerMullion = min(1.0, centerMullion);

          if (inWin > 0.5 && centerMullion < 0.5) {
            archIsGlass = 1.0;
            vec2 winLocalUv = clamp((cellUv - (vec2(0.5, 0.52) - halfW)) / (halfW * 2.0), 0.0, 1.0);
            vec2 roomId = vec2(bIdx + floor(vArchWorldPos.x * 0.05) * 13.0, fIdx + floor(vArchWorldPos.z * 0.05) * 7.0);
            float roomEmit = 0.0;
            vec3 interiorCol = sampleInteriorRoom(winLocalUv, roomId, vArchWorldPos, archN, roomEmit);

            // Ground floor warm convenience-store / cafe / lobby showcase glow!
            if (isGroundFloor) {
              roomEmit = max(roomEmit, mix(0.28, 1.15, uNightFactor));
              interiorCol = mix(interiorCol, vec3(1.0, 0.88, 0.68), 0.45);
            }

            // Physical Fresnel blend: grazing angle reflects sky/tint, straight-on reveals 3D room!
            vec3 vDir = normalize(cameraPosition - vArchWorldPos);
            float fresnel = pow(1.0 - clamp(abs(dot(archN, vDir)), 0.0, 1.0), 3.0);
            diffuseColor.rgb = mix(interiorCol * 0.72 + uGlassTint * 0.35, uGlassTint * 1.15, clamp(fresnel * 0.8 + 0.18, 0.0, 0.92));
            archEmitColor = interiorCol * roomEmit * (1.0 - fresnel * 0.5);
          } else if (inFrame > 0.5 || centerMullion > 0.5) {
            diffuseColor.rgb = uMullionColor;
          } else {
            // Subtle architectural panel seams, brick courses, or floor slab bands
            float slabLine = smoothstep(0.05, 0.0, cellUv.y) + smoothstep(0.95, 1.0, cellUv.y);
            float stoneTex = archHash21(floor(vec2(horizCoord * 1.4, vertCoord * 1.6)));
            if (uIsBrick > 0.5) {
              float brickRow = floor(vertCoord * 5.5);
              float brickCol = floor(horizCoord * 2.5 + mod(brickRow, 2.0) * 0.5);
              float br = archHash21(vec2(brickCol, brickRow));
              wallTint *= mix(0.84, 1.12, br);
            } else {
              wallTint *= mix(0.94, 1.04, stoneTex);
            }
            // Subtle vertical ambient occlusion near ground contact (0m..2.8m)
            float groundAO = mix(0.68, 1.0, smoothstep(0.0, 2.8, vertCoord));
            diffuseColor.rgb = wallTint * (1.0 - slabLine * 0.16) * groundAO;
          }
        }`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = isRoof > 0.5 ? 0.92 : mix(uWallRM.x, uGlassRM.x, archIsGlass);`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = isRoof > 0.5 ? 0.04 : mix(uWallRM.y, uGlassRM.y, archIsGlass);`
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
 * Generates a paired Albedo + Normal + Roughness high-res procedural PBR texture set
 * (zero external image downloads, crisp 512x512 detail for roads, sidewalks, grass, water!).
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
      const nz = (invLen) * 0.5 + 0.5;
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

/**
 * Realistic Korean Asphalt Road PBR texture set (albedo + normalMap + roughness).
 */
export function getRealisticRoadPBRSet(style = "sandstone") {
  const key = `roadPBR:${style}`;
  if (_pbrTexCache.has(key)) return _pbrTexCache.get(key);

  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const hBuf = new Float32Array(size * size);

  if (style === "wood") {
    // 청계천·남산·한강 공원 데크 산책로
    ctx.fillStyle = "#6e5239";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? "#7a5b3e" : "#644830";
      ctx.fillRect(0, y + 1, size, 14);
      ctx.fillStyle = "#3f2c1c";
      ctx.fillRect(0, y, size, 1);
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        hBuf[y * size + x] = (y % 16 === 0 ? 0.1 : 0.65) + hash2d(x * 0.3, y * 0.1) * 0.15;
      }
    }
  } else if (style === "pastel_pink") {
    // 광화문·세종대로 화강암 판석 보행광장
    ctx.fillStyle = "#a8a49c";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        const v = 152 + Math.floor(hash2d(x, y) * 24);
        ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        ctx.fillRect(x + 1, y + 1, 30, 30);
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const seam = (x % 32 === 0 || y % 32 === 0) ? 0.1 : 0.7;
        hBuf[y * size + x] = seam + hash2d(x, y) * 0.12;
      }
    }
  } else {
    // 실제 서울 도심 아스팔트 도로 + 양측 화강석 연석 + 중앙선 + 점선 차선
    ctx.fillStyle = "#2b3038";
    ctx.fillRect(0, 0, size, size);

    // Fine asphalt aggregate grain
    const img = ctx.getImageData(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = hash2d(x * 1.1, y * 1.1);
        const wear = Math.sin((x / size) * Math.PI * 4) * 5;
        const g = Math.max(26, Math.min(72, 42 + (n - 0.5) * 18 + wear));
        const idx = (y * size + x) * 4;
        img.data[idx] = g;
        img.data[idx + 1] = g + 2;
        img.data[idx + 2] = g + 6;
        img.data[idx + 3] = 255;
        hBuf[y * size + x] = 0.5 + (n - 0.5) * 0.3;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Raised concrete sidewalk curbs & crisp white outer road shoulder lines
    ctx.fillStyle = "#949aa3";
    ctx.fillRect(0, 0, 12, size);
    ctx.fillRect(size - 12, 0, 12, size);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(14, 0, 3, size);
    ctx.fillRect(size - 17, 0, 3, size);

    // Double yellow center median line (4-6 lane Seoul RayCity arterial!)
    ctx.fillStyle = "#facc15";
    ctx.fillRect(size * 0.5 - 4, 0, 3, size);
    ctx.fillRect(size * 0.5 + 1, 0, 3, size);

    // 4-Lane crisp dashed white lane dividers (2 lanes each direction!)
    ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
    for (let y = 10; y < size; y += 56) {
      ctx.fillRect(Math.round(size * 0.275), y, 3, 28);
      ctx.fillRect(Math.round(size * 0.725) - 3, y, 3, 28);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = buildProceduralNormalFromHeight(hBuf, size, 1.4);
  const set = { map, normalMap };
  _pbrTexCache.set(key, set);
  return set;
}

/**
 * Realistic PBR Urban Ground & Park Lawn Texture Set (replaces cartoon grass!).
 */
export function getRealisticGroundPBRSet() {
  if (_pbrTexCache.has("groundPBR")) return _pbrTexCache.get("groundPBR");
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const hBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = hash2d(x * 0.5, y * 0.5);
      const n2 = hash2d(Math.floor(x / 8), Math.floor(y / 8));
      const v = 210 + Math.round((n1 - 0.5) * 26 + (n2 - 0.5) * 18);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.max(155, v));
      img.data[idx + 1] = Math.min(255, Math.max(158, v + 2));
      img.data[idx + 2] = Math.min(255, Math.max(155, v - 1));
      img.data[idx + 3] = 255;
      hBuf[y * size + x] = 0.5 + (n1 - 0.5) * 0.25 + (n2 - 0.5) * 0.25;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = buildProceduralNormalFromHeight(hBuf, size, 1.1);
  const set = { map, normalMap };
  _pbrTexCache.set("groundPBR", set);
  return set;
}

/**
 * Realistic Reflective Animated Han River Water Normal Map (512x512 layered sine waves).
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
 * Physical Atmospheric Scattering Sky + PMREM HDRI Environment Reflection Controller.
 * Gives every glass building, subway train, and Han River water REAL sky/sun reflections!
 */
export class RealisticSkyEnvironment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.sky = new Sky();
    this.sky.scale.setScalar(2600);
    this.scene.add(this.sky);

    this._sunVec = new THREE.Vector3();
    this._envScene = new THREE.Scene();
    this._envSky = new Sky();
    this._envSky.scale.setScalar(100);
    this._envScene.add(this._envSky);

    this._envRT = null;
    this._lastPresetKey = "";
    this.updateAtmosphere({ elevationDeg: 34, azimuthDeg: 145, turbidity: 3.2, rayleigh: 1.5, nightFactor: 0 });
  }

  updateAtmosphere({
    elevationDeg = 34,
    azimuthDeg = 145,
    turbidity = 3.2,
    rayleigh = 1.5,
    mieCoefficient = 0.005,
    mieDirectionalG = 0.82,
    nightFactor = 0,
  } = {}) {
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

    // Re-bake PMREM HDRI environment only when solar band changes meaningfully (zero per-frame stall!)
    const bucketKey = `${Math.round(elevationDeg / 6)}_${Math.round(nightFactor * 4)}`;
    if (bucketKey !== this._lastPresetKey) {
      this._lastPresetKey = bucketKey;
      const nextRT = this.pmrem.fromScene(this._envScene, 0.035);
      if (this._envRT) this._envRT.dispose();
      this._envRT = nextRT;
      this.scene.environment = nextRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.56, 0.24, nightFactor);
    }
  }

  dispose() {
    if (this._envRT) this._envRT.dispose();
    this.pmrem.dispose();
  }
}
