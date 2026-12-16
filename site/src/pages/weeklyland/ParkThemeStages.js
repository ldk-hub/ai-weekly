import {
  SEOUL_WORLD_SIZE,
  SEOUL_WORLD_RES,
  SEOUL_WATER_LEVEL,
  SEOUL_HILLS,
  SEOUL_PATHS,
} from "./SeoulMapData.js";

/**
 * Weekly Seoul — 960m x 960m Real-Geography 4-District Seamless Biome System
 */
export const UNIFIED_WORLD_SIZE = SEOUL_WORLD_SIZE;
export const UNIFIED_WORLD_RES = SEOUL_WORLD_RES;

export const STAGE_PALETTES = {
  "sunlit-meadow": {
    name: "여의도 · 한강공원",
    shortName: "여의도",
    badge: "YEOUIDO ISLAND · 960M",
    direction: "남부 메인 · 여의도 섬",
    subtitle: "국회의사당 · KBS · 여의도공원 · IFC 3개동 · 파크원/더현대 · LG트윈 · FKI · 63스퀘어 · 시범아파트",
    accentHex: "#38bdf8",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.45,
    center: { x: 24, z: 214 },
    spawn: { x: 28, z: 276, facing: Math.PI },
    primarySubwayId: "subway-line-5",
    waterColorDay: 0x1e88b8,
    waterColorNight: 0x0f2d4c,
    terrainColors: {
      waterBed: [0.16, 0.44, 0.62],
      lowGrass: [0.46, 0.56, 0.45],
      midGrass: [0.28, 0.52, 0.28],
      highPeak: [0.24, 0.44, 0.26],
    },
    atmosphere: {
      skyZenithTint: 0x1d68d8,
      skyMidTint: 0x5cb2ff,
      skyHorizonTint: 0xd8f1ff,
      sunTint: 0xfff5dc,
      ambientTint: 0xeef6ff,
      hemiTint: 0x7cc8ff,
      tintStrength: 0.14,
      fogDensity: 0.00072,
      nightLightBoost: 0.05,
      bloomBoost: 0.04,
    },
  },
  "alpine-winter": {
    name: "종로 · 광화문",
    shortName: "종로 · 광화문",
    badge: "JONGNO HISTORIC CORE",
    direction: "북부 메인 · 경복궁·청계천·동대문",
    subtitle: "경복궁 근정전 · 광화문광장 · 청계천 · 보신각 · 종로타워 · 북촌·인사동·탑골·익선동·광장시장·흥인지문",
    accentHex: "#f59e0b",
    defaultTime: "day",
    defaultSeason: "autumn",
    preferredTimeOfDay: 0.44,
    center: { x: 58, z: -224 },
    spawn: { x: -36, z: -268, facing: Math.PI },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x2a94c4,
    waterColorNight: 0x153554,
    terrainColors: {
      waterBed: [0.22, 0.48, 0.64],
      lowGrass: [0.54, 0.52, 0.47],
      midGrass: [0.25, 0.49, 0.25],
      highPeak: [0.21, 0.41, 0.24],
    },
    atmosphere: {
      skyZenithTint: 0x1d4ed8,
      skyMidTint: 0x60a5fa,
      skyHorizonTint: 0xfef3e2,
      sunTint: 0xfff2d2,
      ambientTint: 0xfef7ec,
      hemiTint: 0x93c5fd,
      tintStrength: 0.28,
      fogDensity: 0.00078,
      nightLightBoost: 0.20,
      bloomBoost: 0.08,
    },
  },
  "tropical-lagoon": {
    name: "남산 · 한강 · 을지로",
    shortName: "한강 · 남산",
    badge: "HAN RIVER & NAMSAN",
    direction: "중부 · 한강교량·시청·남산타워",
    subtitle: "한강 본류 · 서강·마포·원효·한강철교(1호선) · 남산 N서울타워 · 서울시청 · 을지로 · 숭례문 · 서울역",
    accentHex: "#0ea5e9",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.48,
    center: { x: 24, z: -36 },
    spawn: { x: -56, z: -4, facing: Math.PI },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x197fb5,
    waterColorNight: 0x0d2b49,
    terrainColors: {
      waterBed: [0.16, 0.46, 0.66],
      lowGrass: [0.44, 0.53, 0.43],
      midGrass: [0.23, 0.50, 0.25],
      highPeak: [0.19, 0.42, 0.23],
    },
    atmosphere: {
      skyZenithTint: 0x0284c7,
      skyMidTint: 0x38bdf8,
      skyHorizonTint: 0xe0f5ff,
      sunTint: 0xfff4d4,
      ambientTint: 0xe4f7ff,
      hemiTint: 0x38bdf8,
      tintStrength: 0.24,
      fogDensity: 0.00072,
      nightLightBoost: 0.12,
      bloomBoost: 0.08,
    },
  },
  "spooky-halloween": {
    name: "영등포 · 문래창작촌",
    shortName: "영등포 · 문래",
    badge: "YEONGDEUNGPO WEST",
    direction: "서남부 · 샛강 너머 네온·아파트",
    subtitle: "영등포역(1호선·KTX) · 타임스퀘어·신세계 · 문래동 붉은벽돌 창작촌 & 아파트 주거 동네",
    accentHex: "#f472b6",
    defaultTime: "sunset",
    defaultSeason: "autumn",
    preferredTimeOfDay: 0.72,
    center: { x: -256, z: 368 },
    spawn: { x: -206, z: 368, facing: -Math.PI * 0.5 },
    primarySubwayId: "subway-line-1",
    waterColorDay: 0x2e456e,
    waterColorNight: 0x161d3a,
    terrainColors: {
      waterBed: [0.20, 0.28, 0.42],
      lowGrass: [0.48, 0.45, 0.47],
      midGrass: [0.34, 0.44, 0.34],
      highPeak: [0.28, 0.38, 0.30],
    },
    atmosphere: {
      skyZenithTint: 0x23164a,
      skyMidTint: 0x7e22ce,
      skyHorizonTint: 0xec7c56,
      sunTint: 0xff8c5a,
      ambientTint: 0xd0b0ee,
      hemiTint: 0x9362f6,
      tintStrength: 0.48,
      fogDensity: 0.00095,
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
 * 960m Real Seoul spatial district weights:
 * - North (z < -158): 종로 · 광화문 (alpine-winter)
 * - Middle (-158 <= z <= +102): 남산 · 한강 · 을지로 (tropical-lagoon)
 * - South (+102 < z <= +326): 여의도 · 한강공원 (sunlit-meadow)
 * - Southwest (z > +326, x < -20): 영등포 · 문래 (spooky-halloween)
 */
export function getBiomeWeightsAt(x, z) {
  const jongno = 1 - smoothstep(-182, -138, z);
  const ydp = smoothstep(316, 356, z) * (1 - smoothstep(-80, 40, x));
  const yeouido = smoothstep(82, 128, z) * (1 - ydp);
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
  { id: "pav-plugins", archiveKey: "plugins", title: "여의도 AI 플러그인 허브", accent: "#ff7657", x: -10, z: 244, rotY: 0.2 },
  { id: "pav-news", archiveKey: "news", title: "KBS · 여의도 AI 뉴스관", accent: "#38bdf8", x: -124, z: 242, rotY: -0.3 },
  { id: "pav-social", archiveKey: "social", title: "광화문 소셜 피드 라운지", accent: "#f472b6", x: 10, z: -268, rotY: 0.15 },
  { id: "pav-benchmarks", archiveKey: "benchmarks", title: "63 · 종로 벤치마크 관측소", accent: "#34d399", x: 158, z: 222, rotY: -0.35 },
];

/**
 * Pure Real-Geography Seoul Open-World JSON (Schema v5 — 960m Scale-Up, ZERO amusement rides).
 */
export function buildUnifiedParkWorld(baseWorld) {
  if (baseWorld?.schemaVersion >= 5 && baseWorld?.parkMeta?.seoulScale === 960) {
    const cloned = cloneBase(baseWorld);
    const minW = Array.isArray(cloned.paths) && cloned.paths.length
      ? Math.min(...cloned.paths.map((p) => Number(p.width) || 0))
      : 0;
    if (minW < 11) {
      cloned.paths = cloneBase(SEOUL_PATHS);
      cloned.parkMeta.entrance = { x: 28, z: 276 };
    }
    return cloned;
  }
  return {
    schemaVersion: 5,
    parkMeta: {
      name: "위클리 서울 960m · RayCity Real-OSM PBR 3D City",
      updatedAt: new Date().toISOString(),
      author: "ldk-hub",
      themePreset: "seoul-real-960m-raycity-pbr",
      unifiedWorld: true,
      seoulRebuild: true,
      seoulScale: 960,
      stageName: "실제 서울 960m 광폭 도로 · 레이시티 오픈월드 (종로 · 여의도 · 한강 · 영등포)",
      entrance: { x: 28, z: 276 },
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
