import {
  SEOUL_WORLD_SIZE,
  SEOUL_WORLD_RES,
  SEOUL_WATER_LEVEL,
  SEOUL_HILLS,
  SEOUL_PATHS,
} from "./SeoulMapData.js";

/**
 * Weekly Seoul — Real-Geography 4-District Seamless Biome System (520m x 520m)
 * Preserves canonical STAGE_IDS for save/quest compatibility while remapping all spatial
 * weights, palettes, skies, spawns, and transit links to real Seoul geography:
 * - sunlit-meadow    -> 여의도 · 한강공원 (South-Center Island Hub)
 * - alpine-winter    -> 종로 · 광화문 (North Main Historic & Cultural Core)
 * - tropical-lagoon  -> 남산 · 한강 · 용산 (Central River, Bridges, Namsan & Seoul Station)
 * - spooky-halloween -> 영등포 · 문래창작촌 (Southwest across Saetgang)
 */

export const UNIFIED_WORLD_SIZE = SEOUL_WORLD_SIZE;
export const UNIFIED_WORLD_RES = SEOUL_WORLD_RES;

export const STAGE_PALETTES = {
  "sunlit-meadow": {
    name: "여의도 · 한강공원",
    shortName: "여의도",
    badge: "YEOUIDO ISLAND",
    direction: "남부 메인 · 여의도 섬",
    subtitle: "국회의사당 · 여의도공원 · IFC · 파크원 · 63스퀘어 · 윤중로 벚꽃길 · 5호선 여의도/여의나루역",
    accentHex: "#38bdf8",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.45,
    center: { x: 12, z: 118 },
    spawn: { x: 16, z: 142, facing: Math.PI },
    primarySubwayId: "subway-line-5",
    waterColorDay: 0x1e88b8,
    waterColorNight: 0x0f2d4c,
    terrainColors: {
      waterBed: [0.20, 0.52, 0.68],
      lowGrass: [0.54, 0.78, 0.56],
      midGrass: [0.64, 0.78, 0.62],
      highPeak: [0.74, 0.76, 0.80],
    },
    atmosphere: {
      skyZenithTint: 0x1d68d8,
      skyMidTint: 0x5cb2ff,
      skyHorizonTint: 0xd8f1ff,
      sunTint: 0xfff5dc,
      ambientTint: 0xeef6ff,
      hemiTint: 0x7cc8ff,
      tintStrength: 0.14,
      fogDensity: 0.00125,
      nightLightBoost: 0.05,
      bloomBoost: 0.04,
    },
  },
  "alpine-winter": {
    name: "종로 · 광화문",
    shortName: "종로 · 광화문",
    badge: "JONGNO HISTORIC CORE",
    direction: "북부 메인 · 경복궁·청계천",
    subtitle: "경복궁 근정전 · 광화문광장 · 청계천 · 보신각 · 종로타워 · 북촌·인사동·익선동·광장시장 · 1·5호선",
    accentHex: "#f59e0b",
    defaultTime: "day",
    defaultSeason: "autumn",
    preferredTimeOfDay: 0.44,
    center: { x: 26, z: -132 },
    spawn: { x: -18, z: -146, facing: Math.PI },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x2a94c4,
    waterColorNight: 0x153554,
    terrainColors: {
      waterBed: [0.34, 0.58, 0.72],
      lowGrass: [0.76, 0.74, 0.68],
      midGrass: [0.54, 0.68, 0.48],
      highPeak: [0.66, 0.68, 0.72],
    },
    atmosphere: {
      skyZenithTint: 0x1d4ed8,
      skyMidTint: 0x60a5fa,
      skyHorizonTint: 0xfef3e2,
      sunTint: 0xfff2d2,
      ambientTint: 0xfef7ec,
      hemiTint: 0x93c5fd,
      tintStrength: 0.30,
      fogDensity: 0.00135,
      nightLightBoost: 0.20,
      bloomBoost: 0.08,
    },
  },
  "tropical-lagoon": {
    name: "남산 · 한강 · 용산",
    shortName: "한강 · 남산",
    badge: "HAN RIVER & NAMSAN",
    direction: "중부 · 한강교량·남산타워",
    subtitle: "한강 본류 · 서강·마포·원효·한강철교(1호선) · 남산 N서울타워 · 서울시청 · 숭례문 · 서울역",
    accentHex: "#0ea5e9",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.48,
    center: { x: 18, z: -16 },
    spawn: { x: -34, z: 2, facing: Math.PI },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x197fb5,
    waterColorNight: 0x0d2b49,
    terrainColors: {
      waterBed: [0.22, 0.56, 0.74],
      lowGrass: [0.56, 0.74, 0.56],
      midGrass: [0.40, 0.68, 0.46],
      highPeak: [0.46, 0.62, 0.48],
    },
    atmosphere: {
      skyZenithTint: 0x0284c7,
      skyMidTint: 0x38bdf8,
      skyHorizonTint: 0xe0f5ff,
      sunTint: 0xfff4d4,
      ambientTint: 0xe4f7ff,
      hemiTint: 0x38bdf8,
      tintStrength: 0.28,
      fogDensity: 0.00122,
      nightLightBoost: 0.12,
      bloomBoost: 0.08,
    },
  },
  "spooky-halloween": {
    name: "영등포 · 문래창작촌",
    shortName: "영등포 · 문래",
    badge: "YEONGDEUNGPO WEST",
    direction: "서남부 · 샛강 너머 네온거리",
    subtitle: "영등포역(1호선·KTX) · 타임스퀘어 아트리움 · 문래동 붉은벽돌 창작촌 & 네온 골목",
    accentHex: "#f472b6",
    defaultTime: "sunset",
    defaultSeason: "autumn",
    preferredTimeOfDay: 0.72,
    center: { x: -148, z: 204 },
    spawn: { x: -116, z: 204, facing: -Math.PI * 0.5 },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x2e456e,
    waterColorNight: 0x161d3a,
    terrainColors: {
      waterBed: [0.24, 0.30, 0.44],
      lowGrass: [0.56, 0.52, 0.54],
      midGrass: [0.58, 0.46, 0.44],
      highPeak: [0.44, 0.38, 0.48],
    },
    atmosphere: {
      skyZenithTint: 0x23164a,
      skyMidTint: 0x7e22ce,
      skyHorizonTint: 0xec7c56,
      sunTint: 0xff8c5a,
      ambientTint: 0xd0b0ee,
      hemiTint: 0x9362f6,
      tintStrength: 0.54,
      fogDensity: 0.00165,
      nightLightBoost: 0.75,
      bloomBoost: 0.22,
    },
  },
};

export const STAGE_IDS = Object.keys(STAGE_PALETTES);
export const STAGE_LIST = STAGE_IDS.map((id) => ({ id, ...STAGE_PALETTES[id] }));

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Continuous spatial district blend weights matching Real Seoul geography:
 * - North (z < -68): 종로 · 광화문 (alpine-winter)
 * - Middle (-68 <= z <= +60): 남산 · 한강 · 용산 (tropical-lagoon)
 * - South-Center (+60 < z <= +178): 여의도 · 한강공원 (sunlit-meadow)
 * - Southwest (z > +178, x < -20): 영등포 · 문래창작촌 (spooky-halloween)
 */
export function getBiomeWeightsAt(x, z) {
  const jongno = 1 - smoothstep(-86, -54, z);
  const ydp = smoothstep(172, 198, z) * (1 - smoothstep(-50, 20, x));
  const yeouido = smoothstep(46, 76, z) * (1 - ydp);
  const riverNamsan = Math.max(0, 1 - jongno - yeouido - ydp);

  const total = jongno + ydp + yeouido + riverNamsan || 1;
  const weights = {
    "sunlit-meadow": yeouido / total,
    "alpine-winter": jongno / total,
    "tropical-lagoon": riverNamsan / total,
    "spooky-halloween": ydp / total,
  };

  let dominant = "sunlit-meadow";
  let best = -1;
  for (const id of STAGE_IDS) {
    if (weights[id] > best) {
      best = weights[id];
      dominant = id;
    }
  }
  return { weights, dominant, confidence: best };
}

export function getDominantZoneAt(x, z, previousZoneId = "sunlit-meadow") {
  const blend = getBiomeWeightsAt(x, z);
  const prevWeight = blend.weights[previousZoneId] ?? 0;
  if (previousZoneId && blend.dominant !== previousZoneId) {
    if (blend.confidence < prevWeight + 0.14) {
      return { ...blend, zoneId: previousZoneId };
    }
  }
  return { ...blend, zoneId: blend.dominant };
}

function cloneBase(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export const SEOUL_PAVILIONS = [
  { id: "pav-plugins", archiveKey: "plugins", title: "여의도 AI 플러그인 허브", accent: "#ff7657", x: -6, z: 136, rotY: 0.25 },
  { id: "pav-news", archiveKey: "news", title: "여의도 미디어 AI 뉴스관", accent: "#38bdf8", x: -64, z: 126, rotY: -0.35 },
  { id: "pav-social", archiveKey: "social", title: "광화문 소셜 피드 라운지", accent: "#f472b6", x: 6, z: -136, rotY: 0.2 },
  { id: "pav-benchmarks", archiveKey: "benchmarks", title: "종로 · 63 벤치마크 관측소", accent: "#34d399", x: 82, z: 118, rotY: -0.4 },
];

/**
 * Builds the pure Real-Geography Seoul Open-World JSON (Schema v4 — ZERO amusement rides).
 */
export function buildUnifiedParkWorld(baseWorld) {
  if (baseWorld?.schemaVersion >= 4 && baseWorld?.parkMeta?.seoulRebuild === true) {
    return cloneBase(baseWorld);
  }
  return {
    schemaVersion: 4,
    parkMeta: {
      name: "위클리 서울 · Weekly Seoul 2D-Pixel-3D City",
      updatedAt: new Date().toISOString(),
      author: "ldk-hub",
      themePreset: "seoul-real-pixel-3d",
      unifiedWorld: true,
      seoulRebuild: true,
      stageName: "실제 서울 (종로 · 여의도 · 한강 · 영등포) 2D 픽셀 3D",
      entrance: { x: 16, z: 142 },
    },
    terrain: {
      size: SEOUL_WORLD_SIZE,
      resolution: SEOUL_WORLD_RES,
      waterLevel: SEOUL_WATER_LEVEL,
      hills: cloneBase(SEOUL_HILLS),
    },
    paths: cloneBase(SEOUL_PATHS),
    coasters: [],
    rides: [],
    pavilions: cloneBase(SEOUL_PAVILIONS),
    scenery: [],
  };
}

export function buildThemeStageWorld(stageId, baseWorld) {
  const unified = buildUnifiedParkWorld(baseWorld);
  const pal = STAGE_PALETTES[stageId] || STAGE_PALETTES["sunlit-meadow"];
  unified.parkMeta = {
    ...unified.parkMeta,
    startingRealm: pal ? stageId : "sunlit-meadow",
  };
  return unified;
}
