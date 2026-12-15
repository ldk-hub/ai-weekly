/**
 * Real-Geography Seoul HD-2D Pixel-3D Single Source of Truth (520m x 520m)
 * North (-Z): 인왕산·북악산 · 경복궁 · 광화문 · 세종대로 · 청계천 · 종각 · 북촌 · 인사동 · 익선동 · 종로3가 · 광장시장
 * Center    : 서울시청 · 숭례문 · 서울역 · 남산 N서울타워 · 용산역 · 한강 본류 & 4대 교량(서강·마포·원효·한강철교)
 * South (+Z): 여의도 섬 (국회의사당 · 여의도공원 · IFC · 파크원 · 여의도/여의나루역 · 윤중로 · 63스퀘어) · 샛강 · 영등포/문래
 */

export const SEOUL_WORLD_SIZE = 520;
export const SEOUL_WORLD_RES = 120;
export const SEOUL_WATER_LEVEL = -0.65;

/**
 * Exact center Z of Han River flowing West (-X) to East (+X) across central Seoul.
 */
export function getHanRiverCenterZ(x) {
  return 34 + Math.sin(x * 0.0105) * 9.5;
}

/**
 * Exact center Z of Yeouido Saetgang (south stream separating Yeouido Island from Yeongdeungpo).
 */
export function getSaetgangCenterZ(x) {
  // Curves north at west (-156) and east (+142) ends to rejoin the Han River, forming true Yeouido Island!
  const nx = (x + 8) / 148;
  const bowl = nx * nx;
  return 184 - Math.min(1, bowl) * 124;
}

/**
 * Computes exact deterministic Seoul terrain height offset for rivers, streams, ponds & mountains.
 */
export function sampleSeoulRiverCarve(wx, wz) {
  let carve = 0;

  // 1. 한강 본류 (Han River main channel, half-width ~22m)
  const hanZ = getHanRiverCenterZ(wx);
  const dHan = Math.abs(wz - hanZ);
  if (dHan < 25) {
    const t = Math.cos((dHan / 25) * Math.PI * 0.5);
    carve = Math.min(carve, -3.1 * t * t);
  }

  // 2. 여의도 샛강 (Saetgang stream wrapping Yeouido Island south/west/east)
  if (wx >= -164 && wx <= 152 && wz >= 50 && wz <= 202) {
    const sgZ = getSaetgangCenterZ(wx);
    const dSg = Math.abs(wz - sgZ);
    if (dSg < 11) {
      const t = Math.cos((dSg / 11) * Math.PI * 0.5);
      carve = Math.min(carve, -2.4 * t * t);
    }
  }

  // 3. 청계천 (Cheonggyecheon urban stream: Cheonggye Plaza x=-26 -> Dongdaemun x=+210 at z=-98)
  if (wx >= -28 && wx <= 212) {
    const dCg = Math.abs(wz - (-98));
    if (dCg < 5.4) {
      const t = Math.cos((dCg / 5.4) * Math.PI * 0.5);
      carve = Math.min(carve, -1.85 * t * t);
    }
  }

  // 4. 경복궁 경회루 연못 (Gyeonghoeru royal lotus pond inside west Gyeongbokgung)
  const dPond = Math.hypot(wx - (-52), wz - (-194));
  if (dPond < 13) {
    const t = Math.cos((dPond / 13) * Math.PI * 0.5);
    carve = Math.min(carve, -2.0 * t * t);
  }

  return carve;
}

export const SEOUL_HILLS = [
  // 북악산 (Bugaksan — directly north of Gyeongbokgung)
  { x: -12, z: -244, radius: 52, height: 22.0 },
  // 인왕산 (Inwangsan — northwest granite peak west of Gyeongbokgung)
  { x: -116, z: -224, radius: 56, height: 24.5 },
  // 낙산 / 북한산 동측 능선 (Naksan — northeast of Jongno/Bukchon)
  { x: 118, z: -234, radius: 50, height: 18.0 },
  { x: 224, z: -178, radius: 44, height: 14.5 },
  // 남산 (Namsan — iconic central peak north of Han River, south of Jongno/Myeongdong!)
  { x: 58, z: -42, radius: 34, height: 14.5 },
  // 여의도 섬 평탄 대지 (gentle raised plateau so Yeouido stays dry above Han River)
  { x: -10, z: 120, radius: 118, height: 0.75 },
  // 영등포·노량진 남측 대지
  { x: -135, z: 220, radius: 58, height: 0.8 },
];

export const SEOUL_BRIDGES = [
  { id: "bridge-seogang", name: "서강대교", x: -108, zStart: 66, zEnd: -2, width: 7.2, color: 0xdc2626, style: "arch" },
  { id: "bridge-mapo", name: "마포대교", x: -34, zStart: 68, zEnd: 2, width: 8.4, color: 0x38bdf8, style: "girder" },
  { id: "bridge-wonhyo", name: "원효대교", x: 60, zStart: 68, zEnd: 4, width: 7.4, color: 0xf97316, style: "girder" },
  { id: "bridge-hangang-rail", name: "한강철교 (1호선)", x: 96, zStart: 66, zEnd: 6, width: 6.4, color: 0x1d4ed8, style: "truss" },
  // Saetgang bridges (Yeouido <-> Yeongdeungpo / Noryangjin)
  { id: "bridge-seoulgyo", name: "서울교", x: -96, zStart: 198, zEnd: 158, width: 6.4, color: 0x64748b, style: "girder" },
  { id: "bridge-yeouigyo", name: "여의교", x: 74, zStart: 198, zEnd: 158, width: 6.2, color: 0x64748b, style: "girder" },
];

export const SEOUL_PATHS = [
  // === 여의도 메인 도로망 ===
  // 여의대로 (Yeoui-daero — Grand Central Financial Avenue: Mapo Bridge -> Yeouido Station -> Seoul Bridge)
  {
    id: "road-yeouidaero",
    width: 6.4,
    style: "sandstone",
    points: [[-34, 2], [-34, 34], [-34, 68], [-12, 92], [16, 128], [16, 158]],
  },
  // 의사당대로 (Uisadang-daero — National Assembly -> Yeouido Park -> Yeouido Station -> 63 Building)
  {
    id: "road-uisadang",
    width: 5.8,
    style: "sandstone",
    points: [[-108, 120], [-74, 120], [-34, 120], [16, 128], [62, 122], [108, 118]],
  },
  // 여의서로 · 윤중로 벚꽃길 (Yeouiseo-ro riverside cherry blossom promenade)
  {
    id: "road-yunjungno",
    width: 4.8,
    style: "pastel_pink",
    points: [[-108, 70], [-72, 68], [-34, 68], [18, 74], [60, 70], [104, 86], [112, 118]],
  },
  // 여의도공원 남북 산책로 (Yeouido Park central green spine)
  {
    id: "road-yeouidopark",
    width: 4.4,
    style: "wood",
    points: [[-32, 74], [-32, 102], [-32, 130], [-32, 158]],
  },
  // 서강대교 · 국회의사당 연결축
  {
    id: "road-seogang-axis",
    width: 5.4,
    style: "sandstone",
    points: [[-108, -28], [-108, 2], [-108, 34], [-108, 68], [-108, 100], [-108, 128], [-96, 166], [-96, 206]],
  },
  // 원효대교 · 63빌딩 · 샛강 연결축
  {
    id: "road-wonhyo-axis",
    width: 5.4,
    style: "sandstone",
    points: [[60, -8], [60, 26], [60, 68], [62, 98], [62, 124], [74, 162], [74, 200]],
  },

  // === 한강 북안 · 강변북로 & 서울역·시청·세종대로 축 ===
  // 강변북로 (Gangbyeonbuk-ro — North Han River Expressway connecting Seogang -> Mapo -> Yongsan -> Wonhyo)
  {
    id: "road-gangbyeon",
    width: 5.8,
    style: "sandstone",
    points: [[-140, -6], [-108, -2], [-66, -4], [-34, 0], [18, -6], [60, -2], [116, -4]],
  },
  // 세종대로 (Sejong-daero — Seoul Station -> Sungnyemun -> City Hall -> Gwanghwamun Plaza -> Gyeongbokgung!)
  {
    id: "road-sejongdaero",
    width: 6.8,
    style: "pastel_pink",
    points: [[-34, 0], [-34, -26], [-18, -50], [-18, -76], [-18, -104], [-18, -132], [-18, -162], [-18, -186]],
  },

  // === 종로 메인 도로망 ===
  // 종로 (Jong-ro — Gwanghwamun -> Jonggak -> Jongno 3-ga -> Jongno 5-ga Gwangjang Market!)
  {
    id: "road-jongro",
    width: 6.2,
    style: "sandstone",
    points: [[-56, -112], [-18, -112], [28, -112], [74, -112], [114, -112], [168, -112], [198, -112]],
  },
  // 율곡로 · 북촌 · 인사동 · 익선동 문화길
  {
    id: "road-bukchon-insadong",
    width: 4.4,
    style: "pastel_pink",
    points: [[-18, -162], [24, -160], [66, -158], [114, -148], [114, -112]],
  },
  // 인사동 쌈지길 보행로
  {
    id: "road-insadong",
    width: 4.0,
    style: "brick",
    points: [[74, -156], [74, -134], [74, -112]],
  },
  // 청계천 남·북 산책로 (Cheonggyecheon riverside walk)
  {
    id: "road-cheonggye-walk",
    width: 3.8,
    style: "wood",
    points: [[-22, -91], [28, -91], [74, -91], [114, -91], [168, -91]],
  },
  // 남산 순환로 (City Hall / Jonggak -> Namsan Tower -> Yongsan)
  {
    id: "road-namsan-loop",
    width: 4.2,
    style: "wood",
    points: [[28, -91], [46, -64], [58, -42], [24, -14], [-18, -50]],
  },

  // === 영등포 · 문래동 (샛강 남측) ===
  {
    id: "road-yeongdeungpo",
    width: 5.6,
    style: "brick",
    points: [[-196, 188], [-164, 210], [-132, 208], [-96, 206], [-32, 206], [74, 200]],
  },
];

/**
 * Real Seoul Subway Lines (Rideable 4-Car Pixel-3D Trains with Station Stops!)
 * Line 1 (#0052A4): 영등포 -> 샛강/노량진 -> 한강철교 -> 용산 -> 서울역 -> 시청 -> 종각 -> 종로3가 -> 종로5가 (순환)
 * Line 5 (#996CAC): 여의도 -> 여의나루 -> 마포/공덕 -> 광화문 -> 종로3가 (순환)
 */
export const SEOUL_SUBWAY_LINES = [
  {
    id: "subway-line-1",
    lineNo: "1호선",
    name: "서울 지하철 1호선 (종로·한강철교·영등포)",
    color: "#0052A4",
    accentHex: "#ef4444",
    trainCount: 2,
    carsPerTrain: 4,
    cruiseSpeed: 24,
    stations: [
      { id: "stn-ydp", name: "영등포역", code: "139", x: -132, z: 208, y: 4.2 },
      { id: "stn-noryangjin", name: "노량진·샛강역", code: "136", x: 78, z: 196, y: 4.2 },
      { id: "stn-yongsan", name: "용산역", code: "135", x: 24, z: -14, y: 5.2 },
      { id: "stn-seoul", name: "서울역", code: "133", x: -38, z: -30, y: 5.2 },
      { id: "stn-cityhall", name: "시청역", code: "132", x: -26, z: -76, y: 5.2 },
      { id: "stn-jonggak", name: "종각역", code: "131", x: 28, z: -112, y: 5.2 },
      { id: "stn-jongno3-l1", name: "종로3가역", code: "130", x: 114, z: -112, y: 5.2 },
      { id: "stn-jongno5", name: "종로5가(광장시장)", code: "129", x: 168, z: -112, y: 5.2 },
    ],
    // Smooth closed spline waypoints (elevated viaduct crossing 한강철교 at x=+96!)
    trackPoints: [
      { x: -132, y: 4.2, z: 208, stationId: "stn-ydp" },
      { x: -40, y: 4.6, z: 214 },
      { x: 78, y: 4.2, z: 196, stationId: "stn-noryangjin" },
      { x: 98, y: 6.4, z: 126 },
      { x: 96, y: 6.8, z: 66 }, // 한강철교 남단 진입
      { x: 96, y: 6.8, z: 6 },  // 한강철교 북단 횡단!
      { x: 24, y: 5.2, z: -14, stationId: "stn-yongsan" },
      { x: -38, y: 5.2, z: -30, stationId: "stn-seoul" },
      { x: -26, y: 5.2, z: -76, stationId: "stn-cityhall" },
      { x: 28, y: 5.2, z: -112, stationId: "stn-jonggak" },
      { x: 114, y: 5.2, z: -112, stationId: "stn-jongno3-l1" },
      { x: 168, y: 5.2, z: -112, stationId: "stn-jongno5" },
      { x: 198, y: 6.6, z: -64 },
      { x: 162, y: 7.0, z: 32 },
      { x: 152, y: 6.4, z: 152 },
      { x: 120, y: 5.4, z: 218 },
      { x: -48, y: 5.4, z: 230 },
      { x: -158, y: 4.8, z: 222 },
    ],
  },
  {
    id: "subway-line-5",
    lineNo: "5호선",
    name: "서울 지하철 5호선 (여의도·광화문·종로3가)",
    color: "#996CAC",
    accentHex: "#c084fc",
    trainCount: 2,
    carsPerTrain: 4,
    cruiseSpeed: 22,
    stations: [
      { id: "stn-yeouido", name: "여의도역 (5·9)", code: "526", x: 16, z: 132, y: 4.2 },
      { id: "stn-yeouinaru", name: "여의나루역", code: "527", x: 18, z: 76, y: 4.2 },
      { id: "stn-mapo", name: "마포·공덕역", code: "528", x: -64, z: -14, y: 5.2 },
      { id: "stn-gwanghwamun", name: "광화문역", code: "533", x: -36, z: -120, y: 5.2 },
      { id: "stn-jongno3-l5", name: "종로3가역 (1·5)", code: "534", x: 114, z: -124, y: 5.2 },
    ],
    trackPoints: [
      { x: 16, y: 4.2, z: 132, stationId: "stn-yeouido" },
      { x: 18, y: 4.2, z: 76, stationId: "stn-yeouinaru" },
      { x: -24, y: 6.2, z: 54 },
      { x: -46, y: 6.2, z: 12 },
      { x: -64, y: 5.2, z: -14, stationId: "stn-mapo" },
      { x: -66, y: 5.8, z: -72 },
      { x: -36, y: 5.2, z: -120, stationId: "stn-gwanghwamun" },
      { x: 42, y: 5.6, z: -124 },
      { x: 114, y: 5.2, z: -124, stationId: "stn-jongno3-l5" },
      { x: 136, y: 6.8, z: -70 },
      { x: 124, y: 7.4, z: 26 },
      { x: 126, y: 6.6, z: 96 },
      { x: 86, y: 5.4, z: 146 },
    ],
  },
];

/**
 * Minimap & Navigation POI Registry (used by SeoulMinimap, Fast-Travel, and HUD).
 */
export const SEOUL_POIS = [
  // 종로 · 광화문 (Main North)
  { id: "poi-gyeongbokgung", name: "경복궁 근정전", shortName: "경복궁", x: -18, z: -196, zoneId: "alpine-winter", kind: "landmark", color: "#f59e0b" },
  { id: "poi-gwanghwamun", name: "광화문 · 세종대로", shortName: "광화문", x: -18, z: -148, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },
  { id: "poi-cheonggye", name: "청계천 · 소라탑", shortName: "청계천", x: -18, z: -96, zoneId: "alpine-winter", kind: "landmark", color: "#38bdf8" },
  { id: "poi-jonggak", name: "보신각 · 종로타워", shortName: "종각", x: 38, z: -114, zoneId: "alpine-winter", kind: "station", color: "#0052A4" },
  { id: "poi-bukchon", name: "북촌 한옥마을", shortName: "북촌", x: 56, z: -168, zoneId: "alpine-winter", kind: "landmark", color: "#d97706" },
  { id: "poi-insadong", name: "인사동 쌈지길", shortName: "인사동", x: 74, z: -134, zoneId: "alpine-winter", kind: "landmark", color: "#ea580c" },
  { id: "poi-jongno3", name: "종로3가 · 익선동 포차", shortName: "종로3가", x: 114, z: -112, zoneId: "alpine-winter", kind: "station", color: "#996CAC" },
  { id: "poi-gwangjang", name: "광장시장 (종로5가)", shortName: "광장시장", x: 168, z: -102, zoneId: "alpine-winter", kind: "landmark", color: "#f97316" },

  // 중부 · 남산 · 한강
  { id: "poi-cityhall", name: "서울시청 · 숭례문", shortName: "시청", x: -18, z: -74, zoneId: "tropical-lagoon", kind: "landmark", color: "#60a5fa" },
  { id: "poi-seoulstn", name: "서울역 (1호선·KTX)", shortName: "서울역", x: -38, z: -28, zoneId: "tropical-lagoon", kind: "station", color: "#0052A4" },
  { id: "poi-namsan", name: "남산 N서울타워", shortName: "남산타워", x: 58, z: -42, zoneId: "tropical-lagoon", kind: "landmark", color: "#ef4444" },
  { id: "poi-hangang", name: "마포대교 · 한강", shortName: "한강", x: -34, z: 34, zoneId: "tropical-lagoon", kind: "landmark", color: "#0ea5e9" },

  // 여의도 (Main South)
  { id: "poi-assembly", name: "국회의사당", shortName: "국회", x: -108, z: 96, zoneId: "sunlit-meadow", kind: "landmark", color: "#14b8a6" },
  { id: "poi-yeouidopark", name: "여의도공원", shortName: "여의도공원", x: -32, z: 116, zoneId: "sunlit-meadow", kind: "landmark", color: "#22c55e" },
  { id: "poi-yeouinaru", name: "여의나루 · 한강공원", shortName: "여의나루", x: 18, z: 76, zoneId: "sunlit-meadow", kind: "station", color: "#996CAC" },
  { id: "poi-yeouido", name: "여의도역 · IFC · 파크원", shortName: "여의도", x: 16, z: 126, zoneId: "sunlit-meadow", kind: "station", color: "#996CAC" },
  { id: "poi-63", name: "63스퀘어 (63빌딩)", shortName: "63빌딩", x: 112, z: 118, zoneId: "sunlit-meadow", kind: "landmark", color: "#eab308" },

  // 영등포 · 문래 (Southwest across Saetgang)
  { id: "poi-ydp", name: "영등포역 · 타임스퀘어", shortName: "영등포", x: -132, z: 208, zoneId: "spooky-halloween", kind: "station", color: "#f472b6" },
  { id: "poi-mullae", name: "문래창작촌", shortName: "문래동", x: -194, z: 186, zoneId: "spooky-halloween", kind: "landmark", color: "#ec4899" },
];
