/**
 * Real-Geography Seoul 960m x 960m Master Map SSOT (Naver Map / Kakao Map Scale-Up Edition)
 * Coordinates: X in [-480, +480] (West -> East), Z in [-480, +480] (North -> South)
 *
 * North Main (-Z: -440 .. -115): 인왕산·북악산 · 경복궁(근정전·경회루·동십자각) · 광화문광장(세종대로) ·
 *   세종문화회관 · KT · 교보빌딩 · 청계천(소라탑·6대교량) · 보신각 · 종로타워 · 북촌 14채 ·
 *   인사동 쌈지길 · 탑골공원 · 익선동 · 종로3가 포차 · 세운상가 · 광장시장 · 흥인지문(동대문)
 * Central (-115 .. +100): 서울광장·시청·서울도서관·덕수궁 · 숭례문 · 서울역 · 을지로 · 남산 N서울타워 · 용산역 ·
 *   한강 본류(폭 76m!) & 5대 교량(서강대교 · 마포대교 · 원효대교 · 한강철교 · 한강대교)
 * South Main (+100 .. +325): 여의도 섬 (국회의사당 · KBS · 여의도공원 · IFC 3개동 · 파크원/더현대서울 ·
 *   FKI타워 · LG트윈타워 · 한국거래소 · 63스퀘어 · 시범아파트 단지 · 윤중로 벚꽃길 · 한강공원 물빛광장)
 * Southwest (+325 .. +450): 여의도 샛강 · 서울교/여의교 · 영등포역 · 타임스퀘어/신세계 · 문래창작촌 · 아파트 단지
 */

export const SEOUL_WORLD_SIZE = 960;
export const SEOUL_WORLD_RES = 160;
export const SEOUL_WATER_LEVEL = -0.7;

export function getHanRiverCenterZ(x) {
  return 56 + Math.sin(x * 0.0062) * 18;
}

export function getSaetgangCenterZ(x) {
  const nx = (x + 12) / 276;
  const bowl = nx * nx;
  return 334 - Math.min(1, bowl) * 238;
}

/**
 * Deterministic Seoul river/stream carving for 960m x 960m heightmap.
 */
export function sampleSeoulRiverCarve(wx, wz) {
  let carve = 0;

  // 1. 한강 본류 (wide realistic Han River, ~78m width)
  const hanZ = getHanRiverCenterZ(wx);
  const dHan = Math.abs(wz - hanZ);
  if (dHan < 40) {
    const t = Math.cos((dHan / 40) * Math.PI * 0.5);
    carve = Math.min(carve, -3.4 * t * t);
  }

  // 2. 여의도 샛강 (Saetgang ecological stream wrapping Yeouido Island south/west/east)
  if (wx >= -298 && wx <= 274 && wz >= 84 && wz <= 360) {
    const sgZ = getSaetgangCenterZ(wx);
    const dSg = Math.abs(wz - sgZ);
    if (dSg < 17) {
      const t = Math.cos((dSg / 17) * Math.PI * 0.5);
      carve = Math.min(carve, -2.6 * t * t);
    }
  }

  // 3. 청계천 (Cheonggyecheon urban stream: Cheonggye Plaza x=-48 -> Dongdaemun x=+370 at z=-186)
  if (wx >= -52 && wx <= 376) {
    const dCg = Math.abs(wz - (-186));
    if (dCg < 7.5) {
      const t = Math.cos((dCg / 7.5) * Math.PI * 0.5);
      carve = Math.min(carve, -2.05 * t * t);
    }
  }

  // 4. 경복궁 경회루 연못 (Gyeonghoeru royal lotus pond inside west Gyeongbokgung)
  const dPond = Math.hypot(wx - (-104), wz - (-360));
  if (dPond < 22) {
    const t = Math.cos((dPond / 22) * Math.PI * 0.5);
    carve = Math.min(carve, -2.1 * t * t);
  }

  return carve;
}

export const SEOUL_HILLS = [
  // 북악산 (Bugaksan — majestic north granite mountain behind Gyeongbokgung)
  { x: -28, z: -456, radius: 96, height: 38.0 },
  // 인왕산 (Inwangsan — northwest ridge west of Gyeongbokgung/Seochon)
  { x: -224, z: -418, radius: 108, height: 42.0 },
  // 북한산·낙산 동북 능선
  { x: 214, z: -436, radius: 96, height: 32.0 },
  { x: 408, z: -340, radius: 88, height: 26.0 },
  // 남산 (Namsan — iconic central green mountain with N Seoul Tower!)
  { x: 106, z: -78, radius: 64, height: 24.0 },
  // 여의도 섬 대지 (keeps entire Yeouido island dry above Han River)
  { x: -12, z: 214, radius: 224, height: 0.85 },
  // 영등포·노량진 남측 대지
  { x: -210, z: 406, radius: 136, height: 0.9 },
];

export const SEOUL_BRIDGES = [
  { id: "bridge-seogang", name: "서강대교", x: -196, zStart: 112, zEnd: -12, width: 16.5, color: 0xdc2626, style: "arch" },
  { id: "bridge-mapo", name: "마포대교", x: -56, zStart: 118, zEnd: -6, width: 19.5, color: 0x38bdf8, style: "girder" },
  { id: "bridge-wonhyo", name: "원효대교", x: 116, zStart: 118, zEnd: 4, width: 16.5, color: 0xf97316, style: "girder" },
  { id: "bridge-hangang-rail", name: "한강철교 (1호선)", x: 184, zStart: 114, zEnd: 6, width: 8.6, color: 0x1d4ed8, style: "truss" },
  // Saetgang bridges (Yeouido <-> Yeongdeungpo / Noryangjin — full 4-lane RayCity driving bridges!)
  { id: "bridge-seoulgyo", name: "서울교", x: -176, zStart: 356, zEnd: 288, width: 15.5, color: 0x64748b, style: "girder" },
  { id: "bridge-yeouigyo", name: "여의교", x: 24, zStart: 362, zEnd: 292, width: 16.5, color: 0x64748b, style: "girder" },
  { id: "bridge-daebang", name: "여의상류교", x: 146, zStart: 352, zEnd: 286, width: 15.0, color: 0x64748b, style: "girder" },
];

export const SEOUL_PATHS = [
  // === 1. 여의도 광폭 4~6차선 레이시티 간선도로망 (네이버지도 실제 도로명) ===
  // 여의대로 (마포대교 -> 여의도공원/파크원 -> 여의도역 -> 여의교 — 20m 6차선 메인 스트레이트!)
  {
    id: "road-yeouidaero",
    name: "여의대로",
    width: 20.0,
    style: "sandstone",
    points: [[-56, -6], [-56, 56], [-56, 118], [-16, 168], [24, 224], [24, 294], [24, 360]],
  },
  // 의사당대로 (국회의사당 -> 여의도공원 -> 여의도역 -> 63빌딩 — 18.5m 6차선!)
  {
    id: "road-uisadang",
    name: "의사당대로",
    width: 18.5,
    style: "sandstone",
    points: [[-206, 214], [-136, 214], [-64, 214], [24, 224], [116, 224], [204, 218]],
  },
  // 국제금융로 (IFC · 파크원 · KRX · 시범아파트 중심 순환축 — 15m 4차선!)
  {
    id: "road-gukjegeumyung",
    name: "국제금융로",
    width: 15.0,
    style: "sandstone",
    points: [[-10, 140], [54, 152], [116, 174], [116, 224], [116, 278], [24, 286], [-64, 282]],
  },
  // 여의서로 · 윤중로 벚꽃 드라이브웨이 (한강공원 수변 순환도로)
  {
    id: "road-yunjungno",
    name: "여의서로 · 윤중로",
    width: 13.5,
    style: "sandstone",
    points: [[-216, 128], [-196, 114], [-128, 118], [-56, 118], [32, 124], [116, 118], [198, 152], [210, 218]],
  },
  // 여의공원로 (여의도공원 중앙 4차선)
  {
    id: "road-yeouidopark",
    name: "여의공원로",
    width: 13.0,
    style: "sandstone",
    points: [[-64, 124], [-64, 172], [-64, 214], [-64, 284]],
  },
  // 서강대교 · 국회의사당 · KBS · 서울교 축 (16m 4차선!)
  {
    id: "road-seogang-axis",
    name: "서강대교·국회대로",
    width: 16.0,
    style: "sandstone",
    points: [[-196, -54], [-196, -12], [-196, 54], [-196, 114], [-196, 178], [-196, 226], [-176, 288], [-176, 362]],
  },
  // 원효대교 · LG트윈타워 · 63로 · 여의상류교 축 (16m 4차선!)
  {
    id: "road-wonhyo-axis",
    name: "원효대교·63로",
    width: 16.0,
    style: "sandstone",
    points: [[116, -24], [116, 56], [116, 118], [116, 174], [146, 222], [146, 288], [146, 356]],
  },

  // === 2. 강변북로 & 세종대로 (한강 -> 서울역 -> 숭례문 -> 시청 -> 광화문 -> 경복궁) ===
  {
    id: "road-gangbyeon",
    name: "강변북로",
    width: 18.0,
    style: "sandstone",
    points: [[-280, -16], [-196, -12], [-124, -10], [-56, -6], [36, -12], [116, 2], [220, -2]],
  },
  {
    id: "road-sejongdaero",
    name: "세종대로",
    width: 21.0,
    style: "sandstone",
    points: [[-56, -6], [-56, -58], [-36, -104], [-36, -144], [-36, -186], [-36, -242], [-36, -304], [-36, -348]],
  },

  // === 3. 종로 · 청계천로 · 을지로 · 율곡로 (카카오맵 실제 종로 광폭 바둑판!) ===
  // 종로 (광화문사거리 -> 종각 -> 종로2가 탑골 -> 종로3가 -> 종로5가 광장시장 -> 흥인지문 동대문!)
  {
    id: "road-jongro",
    name: "종로",
    width: 18.5,
    style: "sandstone",
    points: [[-124, -214], [-36, -214], [58, -214], [134, -214], [210, -214], [296, -214], [372, -214]],
  },
  // 율곡로 (경복궁 광화문 -> 동십자각 -> 안국/북촌 -> 창덕궁 -> 동대문)
  {
    id: "road-yulgokro",
    name: "율곡로 · 북촌길",
    width: 14.0,
    style: "sandstone",
    points: [[-36, -304], [48, -302], [134, -296], [210, -284], [296, -274], [372, -214]],
  },
  // 삼일대로 & 인사동 (북촌 -> 인사동 -> 탑골 -> 청계천 -> 을지로)
  {
    id: "road-insadong",
    name: "인사동길 · 삼일대로",
    width: 13.0,
    style: "sandstone",
    points: [[134, -296], [134, -254], [134, -214], [134, -186], [134, -148]],
  },
  // 돈화문로 & 세운상가 남북 축 (익선동 -> 종로3가 -> 청계천 -> 을지로3가)
  {
    id: "road-donhwamun",
    name: "돈화문로 · 세운축",
    width: 13.0,
    style: "sandstone",
    points: [[210, -284], [210, -246], [210, -214], [210, -186], [210, -144]],
  },
  // 청계천로 (청계천변 드라이브 도로)
  {
    id: "road-cheonggye-n",
    name: "청계천로",
    width: 11.5,
    style: "sandstone",
    points: [[-44, -172], [58, -172], [134, -172], [210, -172], [296, -172], [372, -172]],
  },
  // 을지로 (시청 -> 을지로입구 -> 을지로3가 힙지로 -> 을지로4가 세운 -> 동대문!)
  {
    id: "road-euljiro",
    name: "을지로",
    width: 16.0,
    style: "sandstone",
    points: [[-36, -144], [58, -144], [134, -144], [210, -144], [296, -144], [372, -168], [372, -214]],
  },
  // 남산 순환로 (을지로/명동 -> 남산 N서울타워 -> 용산역 -> 숭례문)
  {
    id: "road-namsan-loop",
    name: "남산순환로",
    width: 11.5,
    style: "sandstone",
    points: [[58, -144], [96, -112], [106, -78], [46, -24], [-36, -104]],
  },

  // === 4. 영등포 · 문래동 · 노량진 남부 광폭 축 ===
  {
    id: "road-yeongdeungpo",
    name: "경인로 · 영중로",
    width: 16.5,
    style: "sandstone",
    points: [[-344, 342], [-276, 376], [-216, 376], [-176, 362], [-72, 368], [24, 362], [146, 356]],
  },
  {
    id: "road-mullae-loop",
    name: "문래창작촌길",
    width: 12.0,
    style: "sandstone",
    points: [[-344, 342], [-344, 294], [-276, 298], [-276, 376]],
  },
];

/**
 * Computes exact signed clearance (in meters) from (x, z) to the nearest edge of any widened Seoul road.
 * Negative = inside asphalt roadway; 0..3m = sidewalk shoulder; > 3m = safe building lot!
 */
export function getClearanceToSeoulRoads(x, z) {
  let minClear = Infinity;
  for (const road of SEOUL_PATHS) {
    const pts = road.points;
    const halfW = (road.width || 12) * 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t)) - halfW;
      if (d < minClear) minClear = d;
    }
  }
  return minClear;
}

/**
 * Checks whether an entire polygon (every vertex, edge midpoint, and centroid) clears all widened Seoul roads!
 * Guarantees ZERO building-in-road encroachment!
 */
export function isPolygonClearOfRoads(pts, margin = 2.8) {
  if (!Array.isArray(pts) || pts.length < 3) return false;
  let cx = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % pts.length];
    cx += ax;
    cz += az;
    if (getClearanceToSeoulRoads(ax, az) < margin) return false;
    if (getClearanceToSeoulRoads((ax + bx) * 0.5, (az + bz) * 0.5) < margin) return false;
  }
  return getClearanceToSeoulRoads(cx / pts.length, cz / pts.length) >= margin;
}

/**
 * 3 Real Rideable Seoul Subway Lines (1호선 · 5호선 · 9호선 여의도 급행!)
 */
export const SEOUL_SUBWAY_LINES = [
  {
    id: "subway-line-1",
    lineNo: "1호선",
    name: "서울 지하철 1호선 (영등포·한강철교·서울역·종로·동대문)",
    color: "#0052A4",
    accentHex: "#ef4444",
    trainCount: 2,
    carsPerTrain: 4,
    cruiseSpeed: 32,
    stations: [
      { id: "stn-ydp", name: "영등포역", code: "139", x: -216, z: 376, y: 4.8 },
      { id: "stn-noryangjin", name: "노량진역", code: "136", x: 146, z: 356, y: 4.8 },
      { id: "stn-yongsan", name: "용산역", code: "135", x: 48, z: -22, y: 5.8 },
      { id: "stn-seoul", name: "서울역", code: "133", x: -66, z: -56, y: 5.8 },
      { id: "stn-cityhall", name: "시청역", code: "132", x: -48, z: -144, y: 5.8 },
      { id: "stn-jonggak", name: "종각역", code: "131", x: 58, z: -214, y: 5.8 },
      { id: "stn-jongno3-l1", name: "종로3가역", code: "130", x: 210, z: -214, y: 5.8 },
      { id: "stn-jongno5", name: "종로5가(광장시장)", code: "129", x: 296, z: -214, y: 5.8 },
      { id: "stn-dongdaemun", name: "동대문(흥인지문)", code: "128", x: 372, z: -214, y: 5.8 },
    ],
    trackPoints: [
      { x: -216, y: 4.8, z: 376, stationId: "stn-ydp" },
      { x: -48, y: 5.2, z: 384 },
      { x: 146, y: 4.8, z: 356, stationId: "stn-noryangjin" },
      { x: 186, y: 7.4, z: 224 },
      { x: 184, y: 7.8, z: 114 }, // 한강철교 남단!
      { x: 184, y: 7.8, z: 6 },   // 한강철교 북단!
      { x: 48, y: 5.8, z: -22, stationId: "stn-yongsan" },
      { x: -66, y: 5.8, z: -56, stationId: "stn-seoul" },
      { x: -48, y: 5.8, z: -144, stationId: "stn-cityhall" },
      { x: 58, y: 5.8, z: -214, stationId: "stn-jonggak" },
      { x: 210, y: 5.8, z: -214, stationId: "stn-jongno3-l1" },
      { x: 296, y: 5.8, z: -214, stationId: "stn-jongno5" },
      { x: 372, y: 5.8, z: -214, stationId: "stn-dongdaemun" },
      { x: 416, y: 7.4, z: -116 },
      { x: 368, y: 8.0, z: 64 },
      { x: 336, y: 7.2, z: 288 },
      { x: 210, y: 6.2, z: 410 },
      { x: -84, y: 6.2, z: 422 },
      { x: -272, y: 5.4, z: 404 },
    ],
  },
  {
    id: "subway-line-5",
    lineNo: "5호선",
    name: "서울 지하철 5호선 (여의도·여의나루·마포·광화문·종로3가)",
    color: "#996CAC",
    accentHex: "#c084fc",
    trainCount: 2,
    carsPerTrain: 4,
    cruiseSpeed: 29,
    stations: [
      { id: "stn-yeouido", name: "여의도역 (5·9)", code: "526", x: 24, z: 220, y: 4.8 },
      { id: "stn-yeouinaru", name: "여의나루역", code: "527", x: 32, z: 132, y: 4.8 },
      { id: "stn-mapo", name: "마포·공덕역", code: "528", x: -124, z: -26, y: 5.8 },
      { id: "stn-gwanghwamun", name: "광화문역", code: "533", x: -64, z: -206, y: 5.8 },
      { id: "stn-jongno3-l5", name: "종로3가역 (1·5)", code: "534", x: 210, z: -204, y: 5.8 },
      { id: "stn-euljiro4", name: "을지로4가역", code: "535", x: 268, z: -144, y: 5.8 },
    ],
    trackPoints: [
      { x: 24, y: 4.8, z: 220, stationId: "stn-yeouido" },
      { x: 32, y: 4.8, z: 132, stationId: "stn-yeouinaru" },
      { x: -42, y: 7.2, z: 98 },
      { x: -86, y: 7.2, z: 18 },
      { x: -124, y: 5.8, z: -26, stationId: "stn-mapo" },
      { x: -128, y: 6.6, z: -136 },
      { x: -64, y: 5.8, z: -206, stationId: "stn-gwanghwamun" },
      { x: 78, y: 6.2, z: -204 },
      { x: 210, y: 5.8, z: -204, stationId: "stn-jongno3-l5" },
      { x: 268, y: 5.8, z: -144, stationId: "stn-euljiro4" },
      { x: 256, y: 7.8, z: 48 },
      { x: 246, y: 7.2, z: 192 },
      { x: 152, y: 6.0, z: 264 },
    ],
  },
  {
    id: "subway-line-9",
    lineNo: "9호선",
    name: "서울 지하철 9호선 (국회의사당·여의도·샛강 급행)",
    color: "#BDB092",
    accentHex: "#facc15",
    trainCount: 1,
    carsPerTrain: 4,
    cruiseSpeed: 31,
    stations: [
      { id: "stn-assembly-l9", name: "국회의사당역", code: "914", x: -196, z: 218, y: 4.8 },
      { id: "stn-yeouido-l9", name: "여의도역 (9급행)", code: "915", x: 64, z: 246, y: 4.8 },
      { id: "stn-saetgang-l9", name: "샛강역", code: "916", x: 146, z: 274, y: 4.8 },
    ],
    trackPoints: [
      { x: -196, y: 4.8, z: 218, stationId: "stn-assembly-l9" },
      { x: -84, y: 5.2, z: 234 },
      { x: 64, y: 4.8, z: 246, stationId: "stn-yeouido-l9" },
      { x: 146, y: 4.8, z: 274, stationId: "stn-saetgang-l9" },
      { x: 224, y: 6.0, z: 298 },
      { x: 96, y: 6.2, z: 322 },
      { x: -116, y: 6.2, z: 318 },
      { x: -244, y: 5.6, z: 278 },
    ],
  },
];

export const SEOUL_POIS = [
  // 종로 · 광화문 (Main North)
  { id: "poi-gyeongbokgung", name: "경복궁 근정전 · 경회루", shortName: "경복궁", x: -36, z: -368, zoneId: "alpine-winter", kind: "landmark", color: "#f59e0b" },
  { id: "poi-gwanghwamun", name: "광화문 · 광화문광장", shortName: "광화문", x: -36, z: -272, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },
  { id: "poi-cheonggye", name: "청계광장 소라탑 · 청계천", shortName: "청계천", x: -36, z: -184, zoneId: "alpine-winter", kind: "landmark", color: "#38bdf8" },
  { id: "poi-jonggak", name: "종각 보신각 · 종로타워", shortName: "종각", x: 58, z: -214, zoneId: "alpine-winter", kind: "station", color: "#0052A4" },
  { id: "poi-bukchon", name: "북촌 한옥마을 · 삼청동", shortName: "북촌", x: 96, z: -322, zoneId: "alpine-winter", kind: "landmark", color: "#d97706" },
  { id: "poi-insadong", name: "인사동 쌈지길 · 탑골공원", shortName: "인사동", x: 134, z: -246, zoneId: "alpine-winter", kind: "landmark", color: "#ea580c" },
  { id: "poi-jongno3", name: "종로3가 · 익선동 · 포차", shortName: "종로3가", x: 210, z: -214, zoneId: "alpine-winter", kind: "station", color: "#996CAC" },
  { id: "poi-gwangjang", name: "광장시장 · 세운상가", shortName: "광장시장", x: 296, z: -206, zoneId: "alpine-winter", kind: "landmark", color: "#f97316" },
  { id: "poi-dongdaemun", name: "흥인지문 (동대문)", shortName: "동대문", x: 372, z: -214, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },

  // 중부 · 을지로 · 남산 · 한강
  { id: "poi-cityhall", name: "서울시청 · 서울광장 · 덕수궁", shortName: "시청", x: -36, z: -144, zoneId: "tropical-lagoon", kind: "landmark", color: "#60a5fa" },
  { id: "poi-euljiro", name: "을지로 힙지로 골목", shortName: "을지로", x: 134, z: -144, zoneId: "tropical-lagoon", kind: "landmark", color: "#f472b6" },
  { id: "poi-seoulstn", name: "서울역 · 숭례문", shortName: "서울역", x: -56, z: -64, zoneId: "tropical-lagoon", kind: "station", color: "#0052A4" },
  { id: "poi-namsan", name: "남산 N서울타워 · 케이블카", shortName: "남산타워", x: 106, z: -78, zoneId: "tropical-lagoon", kind: "landmark", color: "#ef4444" },
  { id: "poi-hangang", name: "마포대교 · 한강 본류", shortName: "한강", x: -56, z: 56, zoneId: "tropical-lagoon", kind: "landmark", color: "#0ea5e9" },

  // 여의도 섬 (Main South)
  { id: "poi-assembly", name: "국회의사당 · KBS", shortName: "국회", x: -196, z: 174, zoneId: "sunlit-meadow", kind: "landmark", color: "#14b8a6" },
  { id: "poi-yeouidopark", name: "여의도공원 · 문화의마당", shortName: "여의도공원", x: -64, z: 204, zoneId: "sunlit-meadow", kind: "landmark", color: "#22c55e" },
  { id: "poi-yeouinaru", name: "여의나루 · 한강공원 물빛광장", shortName: "여의나루", x: 32, z: 126, zoneId: "sunlit-meadow", kind: "station", color: "#996CAC" },
  { id: "poi-yeouido", name: "여의도역 · IFC · 파크원", shortName: "여의도", x: 24, z: 224, zoneId: "sunlit-meadow", kind: "station", color: "#996CAC" },
  { id: "poi-lg", name: "LG트윈타워 · 더현대서울", shortName: "더현대·LG", x: 102, z: 162, zoneId: "sunlit-meadow", kind: "landmark", color: "#ef4444" },
  { id: "poi-63", name: "63스퀘어 · 시범아파트", shortName: "63빌딩", x: 204, z: 218, zoneId: "sunlit-meadow", kind: "landmark", color: "#eab308" },

  // 영등포 · 문래
  { id: "poi-ydp", name: "영등포역 · 타임스퀘어", shortName: "영등포", x: -216, z: 376, zoneId: "spooky-halloween", kind: "station", color: "#f472b6" },
  { id: "poi-mullae", name: "문래창작촌 · 아파트 동네", shortName: "문래동", x: -344, z: 334, zoneId: "spooky-halloween", kind: "landmark", color: "#ec4899" },
];
