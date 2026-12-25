import {
  SEOUL_WORLD_SIZE,
  SEOUL_WORLD_RES,
  SEOUL_WATER_LEVEL,
  SEOUL_HILLS,
  SEOUL_PATHS,
} from "./SeoulMapData.js";

/**
 * Weekly Seoul — 4600m (23km real scale) Full Line 2 Inner Circle Seamless District System
 * Keeps legacy 4 mission/theme zone IDs for full save/audio compatibility while adding Gangnam/Jamsil!
 */
export const UNIFIED_WORLD_SIZE = SEOUL_WORLD_SIZE;
export const UNIFIED_WORLD_RES = SEOUL_WORLD_RES;

export const STAGE_PALETTES = {
  "sunlit-meadow": {
    name: "여의도 · 노량진 · 한강공원",
    shortName: "여의도·노량진",
    badge: "YEOUIDO & NORYANGJIN",
    direction: "서부 한강 · 여의도·노량진",
    subtitle: "국회의사당 · IFC · 파크원 · 더현대 · 63스퀘어 · 노량진 수산시장 · 한강철교 (1:1 실측 HD)",
    accentHex: "#38bdf8",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.45,
    center: { x: -1257, z: 9 },
    spawn: { x: -1337, z: 96, facing: Math.PI },
    primarySubwayId: "subway-line-2",
    waterColorDay: 0x165a7a,
    waterColorNight: 0x0c2238,
    terrainColors: {
      waterBed: [0.10, 0.28, 0.42],
      lowGrass: [0.46, 0.48, 0.46],
      midGrass: [0.24, 0.42, 0.24],
      highPeak: [0.20, 0.36, 0.22],
    },
    atmosphere: {
      skyZenithTint: 0x1d68d8,
      skyMidTint: 0x5cb2ff,
      skyHorizonTint: 0xd8f1ff,
      sunTint: 0xfff5dc,
      ambientTint: 0xeef6ff,
      hemiTint: 0x7cc8ff,
      tintStrength: 0.14,
      fogDensity: 0.00022,
      nightLightBoost: 0.05,
      bloomBoost: 0.04,
    },
  },
  "alpine-winter": {
    name: "종로 · 광화문 · 을지로 · DDP",
    shortName: "종로·광화문",
    badge: "JONGNO HISTORIC CORE",
    direction: "북부 도심 · 경복궁·시청·동대문",
    subtitle: "경복궁 · 경회루 · 광화문광장 · 청계광장 · 시청 · 보신각 · 종로타워 · 북촌 · DDP · 흥인지문 (1:1 실측 HD)",
    accentHex: "#f59e0b",
    defaultTime: "day",
    defaultSeason: "autumn",
    preferredTimeOfDay: 0.44,
    center: { x: -307, z: -886 },
    spawn: { x: -408, z: -1030, facing: Math.PI },
    primarySubwayId: "subway-line-2",
    waterColorDay: 0x1b6284,
    waterColorNight: 0x10273e,
    terrainColors: {
      waterBed: [0.12, 0.30, 0.44],
      lowGrass: [0.50, 0.49, 0.46],
      midGrass: [0.24, 0.42, 0.23],
      highPeak: [0.20, 0.36, 0.22],
    },
    atmosphere: {
      skyZenithTint: 0x1d4ed8,
      skyMidTint: 0x60a5fa,
      skyHorizonTint: 0xfef3e2,
      sunTint: 0xfff2d2,
      ambientTint: 0xfef7ec,
      hemiTint: 0x93c5fd,
      tintStrength: 0.22,
      fogDensity: 0.00024,
      nightLightBoost: 0.18,
      bloomBoost: 0.06,
    },
  },
  "tropical-lagoon": {
    name: "성수 · 홍대 · 남산 · 용산",
    shortName: "성수·홍대·남산",
    badge: "SEONGSU · HONGDAE · NAMSAN",
    direction: "중부·강북 2호선 축",
    subtitle: "남산 N서울타워 · 팔각정 · 용산 · 아모레퍼시픽 · 홍대입구 · 성수동 · 서울숲 · 건대입구 (1:1 실측 HD)",
    accentHex: "#00A84D",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.48,
    center: { x: 1009, z: -405 },
    spawn: { x: 1009, z: -405, facing: Math.PI * 0.5 },
    primarySubwayId: "subway-line-2",
    waterColorDay: 0x165a7a,
    waterColorNight: 0x0b2136,
    terrainColors: {
      waterBed: [0.10, 0.28, 0.42],
      lowGrass: [0.46, 0.47, 0.45],
      midGrass: [0.23, 0.42, 0.24],
      highPeak: [0.18, 0.36, 0.21],
    },
    atmosphere: {
      skyZenithTint: 0x0284c7,
      skyMidTint: 0x38bdf8,
      skyHorizonTint: 0xe0f5ff,
      sunTint: 0xfff4d4,
      ambientTint: 0xe4f7ff,
      hemiTint: 0x38bdf8,
      tintStrength: 0.18,
      fogDensity: 0.00022,
      nightLightBoost: 0.10,
      bloomBoost: 0.06,
    },
  },
  "gangnam-jamsil": {
    name: "강남 · 삼성 COEX · 잠실 롯데타워",
    shortName: "강남·잠실",
    badge: "GANGNAM & JAMSIL · 555M",
    direction: "동남 메인 · 테헤란로·잠실",
    subtitle: "강남역 · 테헤란로 · GFC · 삼성 COEX · K-POP스퀘어 · 종합운동장 · 석촌호수 · 롯데월드타워 123F (1:1 실측 HD)",
    accentHex: "#facc15",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.46,
    center: { x: 1096, z: 387 },
    spawn: { x: 487, z: 623, facing: -Math.PI * 0.38 },
    primarySubwayId: "subway-line-2",
    waterColorDay: 0x175d7d,
    waterColorNight: 0x0c243a,
    terrainColors: {
      waterBed: [0.10, 0.28, 0.44],
      lowGrass: [0.47, 0.48, 0.47],
      midGrass: [0.24, 0.44, 0.25],
      highPeak: [0.20, 0.37, 0.22],
    },
    atmosphere: {
      skyZenithTint: 0x1e40af,
      skyMidTint: 0x38bdf8,
      skyHorizonTint: 0xe0f2fe,
      sunTint: 0xfff4dc,
      ambientTint: 0xf1f5f9,
      hemiTint: 0x7dd3fc,
      tintStrength: 0.16,
      fogDensity: 0.00021,
      nightLightBoost: 0.12,
      bloomBoost: 0.08,
    },
  },
  "spooky-halloween": {
    name: "영등포 (1:1 실사 HD) · 신도림 · 사당",
    shortName: "영등포 HD",
    badge: "YEONGDEUNGPO 1:1 HD",
    direction: "서남부 · 실측 OSM 영등포",
    subtitle: "실측 영등포 도로·건물 · 타임스퀘어·신세계 · 영등포역·롯데백화점 · 영등포로터리 · 영등포공원 · 전통시장",
    accentHex: "#38bdf8",
    defaultTime: "day",
    defaultSeason: "spring",
    preferredTimeOfDay: 0.46,
    center: { x: -1658, z: 215 },
    spawn: { x: -1624.0, z: 203.0, facing: -1.18 },
    primarySubwayId: "subway-line-2",
    waterColorDay: 0x165a7a,
    waterColorNight: 0x0c2238,
    terrainColors: {
      waterBed: [0.10, 0.28, 0.42],
      lowGrass: [0.46, 0.48, 0.46],
      midGrass: [0.24, 0.42, 0.24],
      highPeak: [0.20, 0.36, 0.22],
    },
    atmosphere: {
      skyZenithTint: 0x1d4ed8,
      skyMidTint: 0x60a5fa,
      skyHorizonTint: 0xe2e8f0,
      sunTint: 0xfff5dc,
      ambientTint: 0xf1f5f9,
      hemiTint: 0x7dd3fc,
      tintStrength: 0.14,
      fogDensity: 0.00021,
      nightLightBoost: 0.14,
      bloomBoost: 0.06,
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
 * Spatial district weights across the full 4600m real Seoul map!
 */
export function getBiomeWeightsAt(x, z) {
  const jongno = 1 - smoothstep(-760, -540, z);
  const gangnamJamsil = smoothstep(80, 320, x) * smoothstep(-40, 220, z);
  const ydpCore = (1 - smoothstep(-1470, -1380, x)) * smoothstep(-60, 10, z) * (1 - smoothstep(320, 410, z));
  const westSouth = Math.max(
    ydpCore * 1.4,
    (1 - smoothstep(-1480, -1200, x)) * smoothstep(140, 320, z) + smoothstep(680, 920, z) * (1 - smoothstep(-100, 180, x))
  );
  const yeouidoNoryang = smoothstep(-1520, -1380, x) * (1 - smoothstep(-900, -680, x)) * smoothstep(-160, -20, z) * (1 - smoothstep(260, 440, z));
  const clampedWest = Math.min(1.4, westSouth);
  const mid = Math.max(0, 1 - Math.min(1, jongno * 0.8 + gangnamJamsil + clampedWest + yeouidoNoryang));

  const raw = {
    "sunlit-meadow": Math.max(0, yeouidoNoryang * 1.4),
    "alpine-winter": Math.max(0, jongno * 0.95),
    "gangnam-jamsil": Math.max(0, gangnamJamsil * 1.3),
    "spooky-halloween": Math.max(0, clampedWest * 1.4),
    "tropical-lagoon": Math.max(0.05, mid),
  };

  const total = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
  const weights = {};
  let dominant = "sunlit-meadow";
  let best = -1;
  for (const id of STAGE_IDS) {
    weights[id] = raw[id] / total;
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
  { id: "pav-plugins", archiveKey: "plugins", title: "여의도 AI 플러그인 허브", accent: "#ff7657", x: -1355, z: 32, rotY: 0.15 },
  { id: "pav-news", archiveKey: "news", title: "강남 · COEX AI 뉴스관", accent: "#38bdf8", x: 1005, z: 342, rotY: -0.25 },
  { id: "pav-social", archiveKey: "social", title: "광화문 소셜 피드 라운지", accent: "#f472b6", x: -348, z: -1052, rotY: 0.1 },
  { id: "pav-benchmarks", archiveKey: "benchmarks", title: "잠실 롯데 벤치마크 관측소", accent: "#34d399", x: 1705, z: 365, rotY: -0.3 },
];

export function buildUnifiedParkWorld(baseWorld) {
  if (baseWorld?.schemaVersion >= 6 && baseWorld?.parkMeta?.seoulScale === SEOUL_WORLD_SIZE) {
    return cloneBase(baseWorld);
  }
  return {
    schemaVersion: 6,
    parkMeta: {
      name: "위클리 서울 4600m · Real Seoul Line 2 Full-Circle 3D City",
      updatedAt: new Date().toISOString(),
      author: "ldk-hub",
      themePreset: "seoul-real-4600m-line2-pbr",
      unifiedWorld: true,
      seoulRebuild: true,
      seoulScale: SEOUL_WORLD_SIZE,
      stageName: "실측 서울 2호선 순환선 전역 (강남 · 잠실 · 노량진 · 종로 · 여의도 · 영등포 · 성수 · 홍대)",
      entrance: { x: 487.3, z: 622.7 },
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
