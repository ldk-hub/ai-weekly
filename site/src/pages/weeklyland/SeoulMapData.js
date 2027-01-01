/**
 * Real-Geography Seoul 4600m (23km x 23km real scale, 1 unit = 5m) Master Map SSOT
 * Covers the ENTIRE Seoul Subway Line 2 Inner Circle (43 stations: 시청 ~ 충정로)
 * + Jongno/Gwanghwamun/Bukchon/DDP + Yeouido/Yeongdeungpo/Mullae
 * + Noryangjin (Fish Market/Station/Hangang Rail Bridge) + Gangnam/Teheran-ro/COEX
 * + Jamsil (Lotte World Tower 555m, Seokchon Lake, Olympic Stadium) + Seongsu/Seoul Forest/Konkuk
 * + Hongdae/Sinchon/Dangsan/Sindorim/Sadang/Seoul Nat'l Univ/Sillim.
 */

export const SEOUL_WORLD_SIZE = 4600;
export const SEOUL_WORLD_RES = 256;
export const SEOUL_WATER_LEVEL = -0.8;

export function getDistanceBeyondSeoulMap(x, z, size = SEOUL_WORLD_SIZE) {
  const half = size * 0.5;
  return Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half));
}

/** 1:1 실측 OSM 영등포 HD 디스트릭트 경계 (2.21km x 1.89km, 향후 타 권역 확장 SSOT 패턴) */
export const YEONGDEUNGPO_HD_BOUNDS = {
  minX: -1899,
  maxX: -1456,
  minZ: -34,
  maxZ: 345,
};

/**
 * 서울 전역 21개 비중첩 1:1 실측 OSM HD 디스트릭트 레지스트리 (SSOT).
 * - 도심·핵심 17권역(종로·강남·성수·잠실·여의도·영등포·용산·홍대·사당·구로)
 * + 외곽 4대 거점(강서·목동, 상암 DMC·월드컵, 노원·중랑·청량리, 강동·천호·올림픽공원)
 * - eager: true 권역은 초기 부팅 시 병렬 로드, 나머지는 카메라 최근접 우선순위(Nearest-First)로 백그라운드 스트리밍.
 */
export const SEOUL_HD_DISTRICTS = [
  { id: "yeongdeungpo", name: "영등포 · 문래 · 신길", dataUrl: "data/yeongdeungpo_hd.json", bounds: YEONGDEUNGPO_HD_BOUNDS, eager: true },
  { id: "gangnam_yeoksam", name: "강남 · 역삼 · 서초 · 선릉", dataUrl: "data/hd/gangnam_yeoksam.json", bounds: { minX: 230, maxX: 900, minZ: 388, maxZ: 788 }, eager: true },
  { id: "coex_jamsil", name: "삼성 COEX · 잠실 · 석촌호수 · 올림픽공원", dataUrl: "data/hd/coex_jamsil.json", bounds: { minX: 901, maxX: 2280, minZ: 111, maxZ: 477 }, eager: true },
  { id: "yeouido_noryangjin", name: "여의도 · 노량진", dataUrl: "data/hd/yeouido_noryangjin.json", bounds: { minX: -1455, maxX: -848, minZ: -189, maxZ: 366 }, eager: false },
  { id: "jongno_gwanghwamun", name: "종로 · 광화문 · 경복궁 · 서촌 · 명동 · DDP", dataUrl: "data/hd/jongno_gwanghwamun.json", bounds: { minX: -680, maxX: 282, minZ: -1243, maxZ: -566 }, eager: false },
  { id: "jongno_bukchon_cheongwadae", name: "청와대 · 북촌 · 삼청동 · 창덕궁 후원 · 혜화", dataUrl: "data/hd/jongno_bukchon_cheongwadae.json", bounds: { minX: -680, maxX: 282, minZ: -1520, maxZ: -1244 }, eager: false },
  { id: "jongno_dongdaemun_wangsimni", name: "대학로 · 동대문 · 신당 · 왕십리 · 한양대", dataUrl: "data/hd/jongno_dongdaemun_wangsimni.json", bounds: { minX: 283, maxX: 850, minZ: -1243, maxZ: -567 }, eager: false },
  { id: "gangnam_apgujeong_cheongdam", name: "신사 가로수길 · 압구정 · 도산 · 청담 · 선정릉", dataUrl: "data/hd/gangnam_apgujeong_cheongdam.json", bounds: { minX: 230, maxX: 900, minZ: -120, maxZ: 387 }, eager: false },
  { id: "banpo_seocho_express", name: "반포 · 세빛섬 · 고속터미널 · 서초", dataUrl: "data/hd/banpo_seocho_express.json", bounds: { minX: -210, maxX: 229, minZ: 110, maxZ: 732 }, eager: false },
  { id: "yangjae_dogok_arts", name: "양재 · 도곡 타워팰리스 · 대치 · 예술의전당", dataUrl: "data/hd/yangjae_dogok_arts.json", bounds: { minX: 150, maxX: 1120, minZ: 789, maxZ: 1154 }, eager: false },
  { id: "seongsu_konkuk", name: "성수 · 서울숲 · 응봉산 · 건대입구", dataUrl: "data/hd/seongsu_konkuk.json", bounds: { minX: 480, maxX: 1377, minZ: -566, maxZ: -121 }, eager: false },
  { id: "seongsu_ttukseom_gangbyeon", name: "뚝섬한강공원 · 자벌레 · 청담·잠실대교 북단", dataUrl: "data/hd/seongsu_ttukseom_gangbyeon.json", bounds: { minX: 901, maxX: 1820, minZ: -120, maxZ: 110 }, eager: false },
  { id: "guui_gangbyeon_childrenpark", name: "구의 · 강변 테크노마트 · 어린이대공원", dataUrl: "data/hd/guui_gangbyeon_childrenpark.json", bounds: { minX: 1378, maxX: 1820, minZ: -566, maxZ: -121 }, eager: false },
  { id: "hongdae_sinchon", name: "홍대입구 · 합정 · 신촌", dataUrl: "data/hd/hongdae_sinchon.json", bounds: { minX: -1589, maxX: -918, minZ: -810, maxZ: -466 }, eager: false },
  { id: "yongsan_namsan", name: "용산 · 이태원 · 남산 · 국립중앙박물관", dataUrl: "data/hd/yongsan_namsan.json", bounds: { minX: -742, maxX: -35, minZ: -564, maxZ: 0 }, eager: false },
  { id: "sindorim_sadang", name: "사당 · 서울대입구 · 신림", dataUrl: "data/hd/sindorim_sadang.json", bounds: { minX: -1324, maxX: -212, minZ: 733, maxZ: 1154 }, eager: false },
  { id: "sindorim_guro", name: "신도림 · 대림 · 구로디지털", dataUrl: "data/hd/sindorim_guro.json", bounds: { minX: -2066, maxX: -1660, minZ: 346, maxZ: 733 }, eager: false },
  { id: "gangseo_mokdong_west", name: "강서 · 목동 하이페리온 · 염창 · 마곡 관문", dataUrl: "data/hd/gangseo_mokdong_west.json", bounds: { minX: -2280, maxX: -1900, minZ: -520, maxZ: 345 }, eager: false },
  { id: "sangam_dmc_worldcup", name: "상암 DMC · 서울월드컵경기장 · 망원", dataUrl: "data/hd/sangam_dmc_worldcup.json", bounds: { minX: -2260, maxX: -1590, minZ: -1280, maxZ: -521 }, eager: false },
  { id: "nowon_jungnang_cheongnyangni", name: "노원 공릉·태릉 · 중랑 상봉 · 청량리·경희대", dataUrl: "data/hd/nowon_jungnang_cheongnyangni.json", bounds: { minX: 851, maxX: 1680, minZ: -2140, maxZ: -1244 }, eager: false },
  { id: "gangdong_cheonho_olympic", name: "강동 천호 · 암사 · 풍납 · 광나루", dataUrl: "data/hd/gangdong_cheonho_olympic.json", bounds: { minX: 1821, maxX: 2280, minZ: -640, maxZ: 110 }, eager: false },
];

export function findHDDistrictAt(x, z, pad = 0) {
  for (const d of SEOUL_HD_DISTRICTS) {
    const b = d.bounds;
    if (x >= b.minX + pad && x <= b.maxX - pad && z >= b.minZ + pad && z <= b.maxZ - pad) {
      return d;
    }
  }
  return null;
}

export function isInsideAnyHDDistrict(x, z, pad = 0) {
  return findHDDistrictAt(x, z, pad) !== null;
}

export function isInsideYeongdeungpoHD(x, z, pad = 0) {
  return (
    x >= YEONGDEUNGPO_HD_BOUNDS.minX + pad &&
    x <= YEONGDEUNGPO_HD_BOUNDS.maxX - pad &&
    z >= YEONGDEUNGPO_HD_BOUNDS.minZ + pad &&
    z <= YEONGDEUNGPO_HD_BOUNDS.maxZ - pad
  );
}
/** 교량 주행 상판 높이 오프셋 및 진입 경사로 길이(SSOT: 물리·랜드마크·도로 리본·분수 공용) */
// The tallest cruise-vessel antenna is about 4.5 world units above the hull
// origin. Allow for bobbing and the full depth of the concrete box girder.
export const SEOUL_NAVIGATION_CLEARANCE = 5.1;
export const SEOUL_BRIDGE_DECK_OFFSET = 7.1;
export const SEOUL_BRIDGE_DECK_Y = SEOUL_WATER_LEVEL + SEOUL_BRIDGE_DECK_OFFSET;
export const SEOUL_BRIDGE_RAMP_LEN = 68;
export const SEOUL_BRIDGE_SIDEWALK = 0.78;

// Single uniform distortion-free affine projection shared with scripts/sanctuary/fetch_seoul_osm.mjs
export const SEOUL_PROJECTION = {
  originLat: 37.5260,
  originLon: 127.0000,
  mPerLat: 111000,
  mPerLon: 88284,
  scale: 0.20,
  worldSize: SEOUL_WORLD_SIZE,
};

export function projectLatLon(lat, lon) {
  return [
    Math.round((lon - SEOUL_PROJECTION.originLon) * SEOUL_PROJECTION.mPerLon * SEOUL_PROJECTION.scale * 10) / 10,
    Math.round(-(lat - SEOUL_PROJECTION.originLat) * SEOUL_PROJECTION.mPerLat * SEOUL_PROJECTION.scale * 10) / 10,
  ];
}

// =========================================================================
// Baked Real OpenStreetMap Water/Park Landmask (O(1) lookup, zero seams!)
// =========================================================================
let _maskData = null; // Uint8Array (0=urban, 1=water, 2=park/forest)
let _maskRes = 0;

export function installOSMLandmask(osmData) {
  if (!osmData || !Array.isArray(osmData.landmaskRLE) || !osmData.maskRes) return false;
  const res = Number(osmData.maskRes);
  const arr = new Uint8Array(res * res);
  const rle = osmData.landmaskRLE;
  let pos = 0;
  for (let i = 0; i + 1 < rle.length; i += 2) {
    const val = rle[i];
    const len = rle[i + 1];
    arr.fill(val, pos, Math.min(arr.length, pos + len));
    pos += len;
  }
  _maskData = arr;
  _maskRes = res;
  if (osmData.line2?.stations?.length && osmData.line2?.track?.length) {
    const l2 = SEOUL_SUBWAY_LINES.find((l) => l.id === "subway-line-2");
    if (l2) {
      l2.stations = osmData.line2.stations.map((s) => ({
        id: `stn-l2-${s.code}`,
        code: s.code,
        name: s.name,
        x: s.x,
        z: s.z,
        y: s.e === 2 ? 8.6 : s.e === 1 ? 5.6 : -6.2,
        elevated: s.e > 0,
      }));
      l2.trackPoints = osmData.line2.track
        .slice(0, -1)
        .map(([x, z, e]) => ({
          x,
          z,
          y: e === 2 ? 8.6 : e === 1 ? 5.6 : -6.2,
          elev: e,
        }));
    }
  }
  return true;
}

export function sampleSeoulLandmask(wx, wz) {
  if (_maskData && _maskRes > 0) {
    const half = SEOUL_WORLD_SIZE * 0.5;
    const gx = Math.floor(((wx + half) / SEOUL_WORLD_SIZE) * _maskRes);
    const gz = Math.floor(((wz + half) / SEOUL_WORLD_SIZE) * _maskRes);
    if (gx < 0 || gz < 0 || gx >= _maskRes || gz >= _maskRes) return 0;
    return _maskData[gz * _maskRes + gx];
  }
  return sampleSeoulRiverCarve(wx, wz) < -0.5 ? 1 : 0;
}

/**
 * Analytical Han River centerline curve (used pre-mask / fallback & boat cruise routes).
 * Matches real Seoul Han River S-curve: Dangsan(-240) -> Yeouido/Mapo(-170) -> Banpo(+230) -> Seongsu(-220) -> Jamsil(+50).
 */
export function getHanRiverCenterZ(x) {
  // Smooth spline approximation of real Han River across X in [-2300, +2300]
  if (x < -1450) return -310 + ((x + 1700) / 250) * 100;
  if (x < -750) return -210 + ((x + 1450) / 700) * 340;
  if (x < -50) return 130 + Math.sin(((x + 750) / 700) * Math.PI * 0.5) * 125;
  if (x < 600) return 255 - ((x + 50) / 650) * 475;
  if (x < 1200) return -220 + ((x - 600) / 600) * 235;
  return 15 + Math.sin(((x - 1200) / 1100) * Math.PI * 0.5) * 45;
}

export function getSaetgangCenterZ(x) {
  const nx = (x + 1290) / 310;
  const bowl = Math.min(1, nx * nx);
  return 225 - bowl * 290;
}

/**
 * Deterministic Seoul river/stream carving for 4600m x 4600m terrain heightmap.
 * When OSM landmask is installed, carves exact real Han River, Seokchon Lake, Saetgang & tributaries!
 */
export function sampleSeoulRiverCarve(wx, wz) {
  if (_maskData && _maskRes > 0) {
    const half = SEOUL_WORLD_SIZE * 0.5;
    const cell = SEOUL_WORLD_SIZE / _maskRes;
    const fx = ((wx + half) / SEOUL_WORLD_SIZE) * _maskRes - 0.5;
    const fz = ((wz + half) / SEOUL_WORLD_SIZE) * _maskRes - 0.5;
    const x0 = Math.max(0, Math.min(_maskRes - 1, Math.floor(fx)));
    const z0 = Math.max(0, Math.min(_maskRes - 1, Math.floor(fz)));
    const x1 = Math.min(_maskRes - 1, x0 + 1);
    const z1 = Math.min(_maskRes - 1, z0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0));
    const tz = Math.max(0, Math.min(1, fz - z0));
    const w00 = _maskData[z0 * _maskRes + x0] === 1 ? 1 : 0;
    const w10 = _maskData[z0 * _maskRes + x1] === 1 ? 1 : 0;
    const w01 = _maskData[z1 * _maskRes + x0] === 1 ? 1 : 0;
    const w11 = _maskData[z1 * _maskRes + x1] === 1 ? 1 : 0;
    const w = (w00 + (w10 - w00) * tx) * (1 - tz) + (w01 + (w11 - w01) * tx) * tz;
    if (w > 0.08 && cell > 0) {
      return -3.2 * Math.min(1, w * 1.4);
    }
    return 0;
  }

  let carve = 0;
  const hanZ = getHanRiverCenterZ(wx);
  const dHan = Math.abs(wz - hanZ);
  if (dHan < 96) {
    const t = Math.cos((dHan / 96) * Math.PI * 0.5);
    carve = Math.min(carve, -3.4 * t * t);
  }
  // 석촌호수 (Seokchon Lake beside Lotte World Tower)
  const dLake = Math.hypot((wx - 1785) * 0.65, wz - 388);
  if (dLake < 52) {
    const t = Math.cos((dLake / 52) * Math.PI * 0.5);
    carve = Math.min(carve, -2.5 * t * t);
  }
  // 여의도 샛강
  if (wx >= -1600 && wx <= -970 && wz >= -80 && wz <= 250) {
    const sgZ = getSaetgangCenterZ(wx);
    const dSg = Math.abs(wz - sgZ);
    if (dSg < 26) {
      const t = Math.cos((dSg / 26) * Math.PI * 0.5);
      carve = Math.min(carve, -2.4 * t * t);
    }
  }
  return carve;
}

// =========================================================================
// Real Seoul Mountains & Background Ridges (4600m unified coords)
// =========================================================================
export const SEOUL_HILLS = [
  // 북악산 (Bugaksan behind Gyeongbokgung)
  { x: -410, z: -1580, radius: 340, height: 68.0 },
  // 인왕산 (Inwangsan NW of Gyeongbokgung)
  { x: -820, z: -1380, radius: 290, height: 64.0 },
  // 북한산·낙산 동북 능선
  { x: 240, z: -1540, radius: 320, height: 52.0 },
  // 아차산·용마산 동부
  { x: 1960, z: -960, radius: 340, height: 58.0 },
  // 남산 (Namsan — iconic central green mountain with N Seoul Tower!)
  { x: -208, z: -559, radius: 205, height: 46.0 },
  // 관악산·우면산 남측 배경
  { x: -640, z: 1620, radius: 420, height: 74.0 },
  { x: 320, z: 1660, radius: 390, height: 60.0 },
  // 여의도 섬 대지 (keeps entire Yeouido Island dry above Han River)
  { x: -1290, z: 58, radius: 265, height: 0.65 },
  // 노량진 사육신공원 언덕
  { x: -895, z: 315, radius: 85, height: 7.5 },
];

// =========================================================================
// 15 Real Han River + 3 Saetgang Bridges (exact WGS84 projected endpoints & real Seoul bridge styles!)
// =========================================================================
export const SEOUL_BRIDGES = [
  { id: "bridge-yanghwa", name: "양화대교", x1: -1626.9, z1: -465.7, x2: -1755.1, z2: -230.9, width: 10.6, color: 0x0ea5e9, style: "yanghwa_twin_arch" },
  { id: "bridge-seogang", name: "서강대교", x1: -1229.5, z1: -396.9, x2: -1333.1, z2: -117.7, width: 10.4, color: 0xdc2626, style: "seogang_nielsen" },
  { id: "bridge-mapo", name: "마포대교", x1: -1014.8, z1: -279.7, x2: -1151.9, z2: -17.4, width: 11.4, lanes: 10, color: 0x475569, style: "haunched_girder" },
  { id: "bridge-wonhyo", name: "원효대교", x1: -870.9, z1: -138.0, x2: -1014.6, z2: 135.7, width: 10.4, color: 0xd97706, style: "wonhyo_cantilever" },
  { id: "bridge-hangang-rail", name: "한강철교 (1호선)", x1: -759.2, z1: 44.4, x2: -865.2, z2: 233.1, width: 8.6, color: 0x1d4ed8, style: "truss" },
  { id: "bridge-hangang", name: "한강대교", x1: -696.1, z1: 85.5, x2: -755.7, z2: 299.7, width: 11.2, color: 0x64748b, style: "hangang_twin_arch" },
  { id: "bridge-dongjak", name: "동작대교", x1: -314.3, z1: 226.4, x2: -347.8, z2: 506.2, width: 10.8, color: 0x3b82f6, style: "dongjak_6arch" },
  { id: "bridge-banpo", name: "반포대교 · 잠수교", x1: -62.7, z1: 110.1, x2: -81.5, z2: 372.0, width: 11.4, color: 0x38bdf8, style: "banpo_double_rainbow" },
  { id: "bridge-hannam", name: "한남대교", x1: 194.2, z1: -128.8, x2: 282.5, z2: 93.2, width: 11.8, lanes: 12, color: 0x64748b, style: "haunched_girder" },
  { id: "bridge-dongho", name: "동호대교", x1: 345.3, z1: -357.5, x2: 432.6, z2: -66.6, width: 10.8, color: 0xd97706, style: "dongho_warren" },
  { id: "bridge-seongsu", name: "성수대교", x1: 550.2, z1: -467.4, x2: 656.8, z2: -122.1, width: 10.8, lanes: 8, color: 0x0d9488, style: "seongsu_gerber" },
  { id: "bridge-yeongdong", name: "영동대교", x1: 952.9, z1: -212.9, x2: 1064.6, z2: 75.7, width: 10.8, color: 0x64748b, style: "haunched_girder" },
  { id: "bridge-cheongdam", name: "청담대교", x1: 1133.7, z1: -121.3, x2: 1220.5, z2: 237.0, width: 10.8, color: 0x475569, style: "cheongdam_double_rail" },
  { id: "bridge-jamsil", name: "잠실대교", x1: 1591.8, z1: -97.5, x2: 1656.2, z2: 177.6, width: 11.4, color: 0x64748b, style: "jamsil_weir" },
  { id: "bridge-olympic", name: "올림픽대교", x1: 1782.8, z1: -304.3, x2: 1885.7, z2: -22.2, width: 11.0, color: 0xd97706, style: "olympic_4leg_cable" },
  // 샛강 교량 (Yeouido <-> Yeongdeungpo / Noryangjin)
  { id: "bridge-seoulgyo", name: "서울교", x1: -1510.0, z1: 136.0, x2: -1450.0, z2: 94.0, width: 10.6, color: 0x64748b, style: "saetgang_girder" },
  { id: "bridge-yeouigyo", name: "여의교", x1: -1355.0, z1: 155.0, x2: -1330.0, z2: 265.0, width: 9.4, color: 0x64748b, style: "saetgang_girder" },
  { id: "bridge-daebanggyo", name: "대방교", x1: -1180.0, z1: 170.0, x2: -1135.0, z2: 255.0, width: 9.2, color: 0x64748b, style: "saetgang_girder" },
];

export const SEOUL_RAIL_BRIDGES = [
  { id: "hangang-rail", line: 1, x1: -865.2, z1: 233.1, x2: -759.2, z2: 44.4, y: 7.8, color: 0x26548c, name: "한강철교 · 1호선" },
  { id: "dangsan-rail", line: 2, x1: -1704.5, z1: -217.8, x2: -1550.6, z2: -464.1, y: 8.6, color: 0x15803d, name: "당산철교 · 2호선" },
  { id: "jamsil-rail", line: 2, x1: 1672.4, z1: -202.4, x2: 1815.9, z2: 80.3, y: 8.6, color: 0x7b8ea3, name: "잠실철교 · 2호선" },
];

let _activeResolvedBridges = null;

function _smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * 실제 지형 높이맵과 OSM 한강·샛강 수면 경계를 기준으로 모든 도로 교량의
 * 평탄 구간([deckStart, deckEnd])과 양단 경사로([rampStart, rampEnd])를 해석한다.
 */
export function resolveSeoulBridgeSpans(getHeightAt, waterLevel = SEOUL_WATER_LEVEL) {
  const waterThresh = waterLevel + 0.45;
  const resolved = [];

  for (const br of SEOUL_BRIDGES) {
    if (br.style === "truss") continue; // 철도 전용 교량 제외
    const dx = br.x2 - br.x1;
    const dz = br.z2 - br.z1;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;
    const ux = dx / len;
    const uz = dz / len;
    const yaw = Math.atan2(dx, dz);

    // 양단 좌표가 수면·제방 경사 안에 있으면 육지(h >= waterThresh)까지 연속 확장
    let d1 = 0;
    while (d1 > -100 && getHeightAt(br.x1 + ux * d1, br.z1 + uz * d1) < waterThresh) d1 -= 2;
    let d2 = len;
    while (d2 < len + 100 && getHeightAt(br.x1 + ux * d2, br.z1 + uz * d2) < waterThresh) d2 += 2;

    let innerStart = null;
    let innerEnd = null;
    for (let d = d1; d <= d2; d += 2) {
      if (getHeightAt(br.x1 + ux * d, br.z1 + uz * d) < waterThresh) {
        if (innerStart === null) innerStart = d;
        innerEnd = d;
      }
    }

    let deckStart;
    let deckEnd;
    const isSaetgang = br.style === "saetgang_girder";
    const doubleDeckAllowance = br.style === "cheongdam_double_rail" || br.style === "banpo_double_rainbow" ? 1.15 : 0;
    const thisDeckY = waterLevel + (isSaetgang ? 4.1 : SEOUL_BRIDGE_DECK_OFFSET + doubleDeckAllowance);
    if (innerStart !== null) {
      deckStart = innerStart - 4;
      deckEnd = innerEnd + 4;
    } else {
      deckStart = len * 0.30;
      deckEnd = len * 0.70;
    }

    const rampLen = isSaetgang ? 38 : SEOUL_BRIDGE_RAMP_LEN + doubleDeckAllowance * 10;
    const rampStart = deckStart - rampLen;
    const rampEnd = deckEnd + rampLen;
    const sx = br.x1 + ux * rampStart;
    const sz = br.z1 + uz * rampStart;
    const ex = br.x1 + ux * rampEnd;
    const ez = br.z1 + uz * rampEnd;
    const hStart = Math.max(waterLevel + 0.14, getHeightAt(sx, sz));
    const hEnd = Math.max(waterLevel + 0.14, getHeightAt(ex, ez));
    const navigation = resolveNavigationSpan(br.x1, br.z1, ux, uz, deckStart, deckEnd, getHeightAt, waterLevel);

    const hw = br.width * 0.5 + 4;
    const minX = Math.min(sx, ex) - hw;
    const maxX = Math.max(sx, ex) + hw;
    const minZ = Math.min(sz, ez) - hw;
    const maxZ = Math.max(sz, ez) + hw;

    resolved.push({
      ...br,
      len,
      ux,
      uz,
      yaw,
      deckY: thisDeckY,
      deckStart,
      deckEnd,
      rampStart,
      rampEnd,
      rampLen,
      hStart,
      hEnd,
      navigation,
      minX,
      maxX,
      minZ,
      maxZ,
    });
  }

  _activeResolvedBridges = resolved;
  return resolved;
}

/** Locate the main channel, including where bridges cross islands such as Nodeulseom. */
export function resolveNavigationSpan(x, z, ux, uz, start, end, ground, waterLevel) {
  let deepestRunStart = start;
  let deepestRunEnd = end;
  let longest = 0;
  let wetStart = null;
  for (let s = start; s <= end + 2; s += 2) {
    if (s <= end && ground(x + ux * s, z + uz * s) < waterLevel - 0.85) {
      wetStart ??= s;
    } else if (wetStart !== null) {
      if (s - wetStart > longest) {
        deepestRunStart = wetStart;
        deepestRunEnd = Math.min(end, s);
        longest = s - wetStart;
      }
      wetStart = null;
    }
  }
  const center = (deepestRunStart + deepestRunEnd) * 0.5;
  const halfWidth = Math.min(42, (deepestRunEnd - deepestRunStart) * 0.34);
  return { center, start: center - halfWidth, end: center + halfWidth };
}

export function getBridgePierStations(start, end, spanCount, navigation) {
  const stations = [start, end];
  const spacing = (end - start) / spanCount;
  for (let i = 1; i < spanCount; i++) {
    const s = start + spacing * i;
    if (s < navigation.start - 8 || s > navigation.end + 8) stations.push(s);
  }
  if (navigation.start > start + 7) stations.push(navigation.start);
  if (navigation.end < end - 7) stations.push(navigation.end);
  return stations.sort((a, b) => a - b);
}

export function resolveRailBridgePiers(bridge, ground, waterLevel) {
  const length = Math.hypot(bridge.x2 - bridge.x1, bridge.z2 - bridge.z1);
  const ux = (bridge.x2 - bridge.x1) / length;
  const uz = (bridge.z2 - bridge.z1) / length;
  const navigation = resolveNavigationSpan(bridge.x1, bridge.z1, ux, uz, 0, length, ground, waterLevel);
  return getBridgePierStations(0, length, Math.max(4, Math.round(length / 34)), navigation)
    .map((s) => ({ s, x: bridge.x1 + ux * s, z: bridge.z1 + uz * s, r: 5 }));
}

export function getJamsuDeckHeight(bridge, s, waterLevel) {
  const distance = Math.max(bridge.navigation.start - s, s - bridge.navigation.end, 0);
  const rise = _smoothstep01(1 - distance / 33);
  return waterLevel + 1.1 + rise * (SEOUL_NAVIGATION_CLEARANCE + 0.65 - 1.1);
}

export function getActiveResolvedBridges() {
  return _activeResolvedBridges;
}

/** 해석된 교량 축 좌표 s에서의 매끄러운 상판/경사로 주행 높이 반환 */
export function evalBridgeElevationAtS(rb, s) {
  if (s < rb.rampStart || s > rb.rampEnd) return null;
  if (s >= rb.deckStart && s <= rb.deckEnd) return rb.deckY;
  if (s < rb.deckStart) {
    const u = (s - rb.rampStart) / Math.max(1e-4, rb.deckStart - rb.rampStart);
    return rb.hStart + (rb.deckY - rb.hStart) * _smoothstep01(u);
  }
  const u = (rb.rampEnd - s) / Math.max(1e-4, rb.rampEnd - rb.deckEnd);
  return rb.hEnd + (rb.deckY - rb.hEnd) * _smoothstep01(u);
}

/** 월드 (x, z)가 해석된 교량 본선 또는 진입 경사로 위에 있으면 해당 주행 높이를 반환 */
export function sampleResolvedBridgesHeight(resolvedBridges, x, z, pad = 0.2, ceiling = Infinity, walking = false) {
  if (!resolvedBridges || !resolvedBridges.length) return null;
  let best = null;
  for (const rb of resolvedBridges) {
    if (x < rb.minX - pad || x > rb.maxX + pad || z < rb.minZ - pad || z > rb.maxZ + pad) continue;
    const rx = x - rb.x1;
    const rz = z - rb.z1;
    const s = rx * rb.ux + rz * rb.uz;
    if (s < rb.rampStart - 0.18 || s > rb.rampEnd + 0.18) continue;
    const perp = Math.abs(rx * -rb.uz + rz * rb.ux);
    const hw = rb.width * 0.5;
    if (perp > hw + (walking ? SEOUL_BRIDGE_SIDEWALK : 0) + pad) continue;
    const y = evalBridgeElevationAtS(rb, Math.max(rb.rampStart, Math.min(rb.rampEnd, s)))
      + 0.14 + (walking && perp > hw ? 0.11 : 0);
    if (y <= ceiling && (best === null || y > best)) best = y;
  }
  return best;
}

/**
 * 폴리라인([x, z] 배열)을 따라 수면 통과 구간은 deckY로 유지하고,
 * 수면 경계 전후 rampLen 거리 동안 지형 높이로 매끄럽게 연결하는 경사로 높이를 산출한다.
 */
export function computeRampedPolylineElevations(
  pts,
  getHeightAt,
  waterLevel = SEOUL_WATER_LEVEL,
  { deckY = waterLevel + SEOUL_BRIDGE_DECK_OFFSET, rampLen = SEOUL_BRIDGE_RAMP_LEN, forceBridge = false } = {}
) {
  const n = pts.length;
  const dists = new Float64Array(n);
  const groundH = new Float64Array(n);
  const isWater = new Uint8Array(n);
  const waterThresh = waterLevel + 0.35;
  let anyWater = false;

  for (let i = 0; i < n; i++) {
    if (i > 0) {
      dists[i] = dists[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    const h = getHeightAt(pts[i][0], pts[i][1]);
    groundH[i] = h;
    if (h < waterThresh) {
      isWater[i] = 1;
      anyWater = true;
    }
  }

  const elev = new Float64Array(n);
  if (!anyWater && !forceBridge) {
    for (let i = 0; i < n; i++) elev[i] = groundH[i];
    return { elev, groundH, dists, hasElevated: false };
  }

  // 각 정점에서 가장 가까운 수면 정점까지의 경로 거리(앞/뒤 2-pass)
  const distToWater = new Float64Array(n);
  distToWater.fill(Infinity);
  let lastW = -Infinity;
  for (let i = 0; i < n; i++) {
    if (isWater[i]) lastW = dists[i];
    if (lastW > -Infinity) distToWater[i] = Math.min(distToWater[i], dists[i] - lastW);
  }
  let nextW = Infinity;
  for (let i = n - 1; i >= 0; i--) {
    if (isWater[i]) nextW = dists[i];
    if (nextW < Infinity) distToWater[i] = Math.min(distToWater[i], nextW - dists[i]);
  }

  const totalLen = dists[n - 1] || 1;
  let hasElevated = false;
  for (let i = 0; i < n; i++) {
    const gh = groundH[i];
    const d = distToWater[i];
    let target = gh;
    if (d <= 4.0) {
      target = Math.max(gh, deckY);
    } else if (d < 4.0 + rampLen) {
      const u = 1 - (d - 4.0) / rampLen;
      const baseH = Math.max(waterLevel + 0.35, gh);
      target = Math.max(gh, baseH + (deckY - baseH) * _smoothstep01(u));
    }
    // 수상 OSM 교량의 육지 끝단이 수면과 아주 가까우면 양끝에서 도로면으로 자연스럽게 접지
    if (forceBridge && !isWater[i] && totalLen > 12) {
      const endDist = Math.min(dists[i], totalLen - dists[i]);
      const endRamp = Math.min(rampLen, totalLen * 0.35);
      if (endDist < endRamp && d > 2.0) {
        const k = _smoothstep01(endDist / Math.max(1e-4, endRamp));
        target = Math.max(gh, gh + (target - gh) * k);
      }
    }
    elev[i] = target;
    if (target > gh + 0.05) hasElevated = true;
  }

  return { elev, groundH, dists, hasElevated };
}

export function isOnSeoulBridge(x, z, pad = 2.0) {
  if (_activeResolvedBridges && _activeResolvedBridges.length) {
    return sampleResolvedBridgesHeight(_activeResolvedBridges, x, z, pad) !== null;
  }
  for (const br of SEOUL_BRIDGES) {
    if (br.style === "truss") continue; // Railway-only bridge
    const dx = br.x2 - br.x1;
    const dz = br.z2 - br.z1;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(-0.08, Math.min(1.08, ((x - br.x1) * dx + (z - br.z1) * dz) / lenSq));
    const px = br.x1 + dx * t;
    const pz = br.z1 + dz * t;
    if (Math.hypot(x - px, z - pz) <= br.width * 0.5 + pad) return true;
  }
  return false;
}

// =========================================================================
// Major Named Seoul Boulevards (4600m real-geography arterial network!)
// =========================================================================
export const SEOUL_PATHS = [
  // 1. 강변북로 (Gangbyeonbuk-ro — North bank Han River Expressway, real dry bank!)
  {
    id: "road-gangbyeon",
    name: "강변북로",
    width: 11.4,
    style: "sandstone",
    points: [
      [-1950, -480], [-1651, -502], [-1506, -534], [-1248, -430], [-1024, -294],
      [-879, -178], [-706, 74], [-314, 226], [-64, 98], [194, -129],
      [362, -386], [586, -478], [962, -225], [1139, -132], [1603, -109], [1787, -317], [2100, -330],
    ],
  },
  // 2. 올림픽대로 (Olympic-daero — South bank Han River Expressway, real dry bank!)
  {
    id: "road-olympicdaero",
    name: "올림픽대로",
    width: 11.4,
    style: "sandstone",
    points: [
      [-2050, -140], [-1755, -231], [-1333, -118], [-1139, 14], [-992, 157],
      [-756, 300], [-348, 506], [-80, 388], [283, 93], [433, -67],
      [657, -122], [1056, 85], [1201, 240], [1656, 178], [1886, -22], [2120, -40],
    ],
  },
  // 3. 테헤란로 (Teheran-ro — Gangnam -> Yeoksam -> Seolleung -> Samseong/COEX -> Sports Complex -> Jamsil!)
  {
    id: "road-teheran",
    name: "테헤란로 · 올림픽로",
    width: 11.6,
    style: "sandstone",
    points: [
      [-350, 1095], [-41, 988], [135, 758], [258, 711], [487, 623],
      [652, 559], [863, 478], [1096, 387], [1280, 336], [1493, 319], [1746, 290], [2020, 260],
    ],
  },
  // 4. 강남대로 (Gangnam-daero — Hannam Bridge -> Sinnonhyeon -> Gangnam -> Yangjae!)
  {
    id: "road-gangnamdaero",
    name: "강남대로",
    width: 11.2,
    style: "sandstone",
    points: [[283, 93], [360, 280], [443, 477], [487, 623], [520, 860], [560, 1180]],
  },
  // 5. 영동대로 (Yeongdong-daero — Yeongdong Bridge -> Bongeunsa/COEX -> Samseong!)
  {
    id: "road-yeongdongdaero",
    name: "영동대로",
    width: 11.0,
    style: "sandstone",
    points: [[962, -189], [1056, 53], [1063, 260], [1096, 387], [1110, 680], [1120, 960]],
  },
  // 6. 송파대로 (Songpa-daero — Jamsil Bridge -> Lotte World Tower -> Seokchon Lake!)
  {
    id: "road-songpadaero",
    name: "송파대로",
    width: 11.0,
    style: "sandstone",
    points: [[1603, -49], [1656, 178], [1746, 290], [1813, 440], [1860, 740]],
  },
  // 7. 세종대로 · 한강대로 (Gyeongbokgung -> Gwanghwamun -> City Hall -> Seoul Stn -> Yongsan -> Hangang Bridge -> Noryangjin!)
  {
    id: "road-sejongdaero",
    name: "세종대로 · 한강대로",
    width: 12.0,
    style: "pastel_pink",
    points: [
      [-406, -1190], [-408, -1030], [-419, -841], [-436, -753], [-517, -637],
      [-585, -360], [-622, -87], [-706, 122], [-756, 300], [-860, 320], [-1024, 262],
    ],
  },
  // 8. 종로 (Jongno — Gwanghwamun -> Jonggak -> Jongno3 -> Jongno5 -> Dongdaemun -> Sinseoldong!)
  {
    id: "road-jongro",
    name: "종로",
    width: 10.6,
    style: "sandstone",
    points: [[-560, -1020], [-408, -1030], [-297, -981], [-141, -999], [35, -999], [168, -1008], [441, -1108]],
  },
  // 9. 을지로 · 왕십리로 (City Hall -> Euljiro -> DDP -> Sindang -> Wangsimni -> Seongsu -> Konkuk -> Gangbyeon!)
  {
    id: "road-euljiro",
    name: "을지로 · 아차산로",
    width: 10.4,
    style: "sandstone",
    points: [
      [-419, -841], [-307, -886], [-155, -894], [-35, -901], [144, -885],
      [350, -879], [656, -781], [771, -660], [855, -464], [1009, -405], [1241, -312], [1663, -221],
    ],
  },
  // 10. 신촌로 · 마포대로 (Hongdae -> Sinchon -> Ewha -> Ahyeon -> Chungjeongno -> City Hall!)
  {
    id: "road-sinchon",
    name: "양화로 · 신촌로",
    width: 10.2,
    style: "sandstone",
    points: [
      [-1755, -231], [-1651, -422], [-1506, -534], [-1351, -680],
      [-1114, -647], [-956, -682], [-775, -697], [-641, -740], [-419, -841],
    ],
  },
  // 11. 여의대로 · 의사당대로 (National Assembly -> Yeouido Stn -> Mapo Bridge -> Gongdeok -> Seoul Stn!)
  {
    id: "road-yeouidaero",
    name: "여의대로 · 마포대로",
    width: 11.2,
    style: "sandstone",
    points: [[-1330, 265], [-1337, 96], [-1257, 9], [-1139, -42], [-1024, -262], [-865, -397], [-641, -560], [-517, -637]],
  },
  {
    id: "road-uisadang",
    name: "의사당대로",
    width: 10.0,
    style: "sandstone",
    points: [[-1448, -44], [-1337, 96], [-1200, 120], [-1054, 140]],
  },
  // 12. 노량진로 · 경인로 (실측 OSM 중심선 — 타임스퀘어 남측 · 영등포역 북측 · 영등포로터리 평면 교차!)
  {
    id: "road-noryangjin",
    name: "노량진로 · 경인로",
    width: 10.6,
    style: "sandstone",
    points: [
      [-1963, 389], [-1887, 320], [-1826, 289], [-1767, 265], [-1707, 240],
      [-1649, 213], [-1611, 197], [-1568, 179], [-1546, 169], [-1522, 156],
      [-1471, 193], [-1298, 282], [-1100, 249], [-1024, 262], [-756, 300],
    ],
  },
  // 13. 남부순환로 (Sindorim -> Guro Digital -> Sillim -> Seoul Nat'l Univ -> Sadang -> Gangnam!)
  {
    id: "road-nambu",
    name: "남부순환로",
    width: 10.8,
    style: "sandstone",
    points: [
      [-1921, 378], [-1854, 726], [-1753, 897], [-1529, 852], [-1241, 927],
      [-1024, 968], [-834, 994], [-643, 1086], [-350, 1095], [135, 980], [487, 860],
    ],
  },
  // 14. 동작대로 (Dongjak Bridge -> Sadang!)
  {
    id: "road-dongjak",
    name: "동작대로",
    width: 10.0,
    style: "sandstone",
    points: [[-314, 226], [-348, 506], [-350, 820], [-350, 1095]],
  },
  // 15. 반포대로 (Banpo Bridge -> Express Bus -> Seocho!)
  {
    id: "road-banpo",
    name: "반포대로",
    width: 10.2,
    style: "sandstone",
    points: [[-64, 122], [-80, 344], [87, 468], [135, 758]],
  },
  // 16. 성수대교 · 영동 · 뚝섬로
  {
    id: "road-seongsu-axis",
    name: "서울숲 · 성수대교길",
    width: 9.8,
    style: "sandstone",
    points: [[657, -122], [586, -351], [660, -409], [775, -397], [855, -464], [1009, -405]],
  },
  // 17. 당산 · 영등포구청 · 문래 · 신도림 축 (실측 당산로 중심선!)
  {
    id: "road-ydp-west",
    name: "영등포로 · 당산로",
    width: 10.0,
    style: "sandstone",
    points: [[-1707, -214], [-1820, -16], [-1826, 4], [-1835, 63], [-1848, 129], [-1855, 158], [-1921, 378]],
  },
  // 18. 영등포로 · 서울교 축 (문래 -> 타임스퀘어 북측 소방서 -> 영등포로터리 -> 실측 서울교 -> 여의도!)
  {
    id: "road-ydp-yeongdeungporo",
    name: "영등포로 · 서울교",
    width: 10.0,
    style: "sandstone",
    points: [[-1855, 155], [-1786, 164], [-1744, 121], [-1681, 134], [-1612, 152], [-1545, 156], [-1510, 136], [-1450, 94]],
  },
  // 19. 영중로 (영등포역 경인로 -> 신세계 동측 -> 영등포시장역 -> 당산 방면!)
  {
    id: "road-ydp-yeongjungro",
    name: "영중로",
    width: 9.6,
    style: "sandstone",
    points: [[-1649, 211], [-1656, 195], [-1666, 169], [-1679, 134], [-1678, 82], [-1671, 50], [-1667, -24]],
  },
  // 20. 율곡로 (경복궁 동십자각 -> 창덕궁 -> 종묘 -> 대학로 · 종로 북측 간선)
  {
    id: "road-yulgokro",
    name: "율곡로",
    width: 10.0,
    style: "sandstone",
    points: [[-360, -1108], [-250, -1135], [-159, -1140], [-70, -1130], [49, -1148], [168, -1080]],
  },
  // 21. 퇴계로 (서울역 -> 숭례문 -> 명동 -> 충무로 -> DDP)
  {
    id: "road-toegyero",
    name: "퇴계로",
    width: 9.8,
    style: "sandstone",
    points: [[-517, -637], [-436, -753], [-310, -792], [-224, -812], [-100, -824], [40, -856], [144, -885]],
  },
  // 22. 창경궁로 (을지로4가 -> 종로4가 -> 창경궁 -> 대학로 혜화)
  {
    id: "road-changgyeonggung",
    name: "창경궁로",
    width: 9.6,
    style: "sandstone",
    points: [[-35, -901], [-35, -999], [-35, -1130], [49, -1208]],
  },
  // 23. 도산대로 (신사역 -> 가로수길 -> 도산공원 -> 청담 -> 영동대교 남단)
  {
    id: "road-dosandaero",
    name: "도산대로",
    width: 10.8,
    style: "sandstone",
    points: [[320, 128], [401, 120], [618, 36], [835, 33], [1056, 53]],
  },
  // 24. 압구정로 (신사 -> 압구정 갤러리아 -> 청담 명품거리)
  {
    id: "road-apgujeongro",
    name: "압구정로",
    width: 10.2,
    style: "sandstone",
    points: [[420, -25], [560, -48], [710, -40], [880, 12], [1056, 53]],
  },
  // 25. 학동로 · 봉은사로 (논현 -> 선정릉 -> 봉은사 COEX)
  {
    id: "road-hakdongro",
    name: "봉은사로",
    width: 10.2,
    style: "sandstone",
    points: [[380, 310], [610, 345], [863, 355], [1063, 260]],
  },
  // 26. 언주로 (압구정 -> 역삼 -> 도곡 타워팰리스)
  {
    id: "road-eonjuro",
    name: "언주로",
    width: 10.0,
    style: "sandstone",
    points: [[585, -35], [608, 195], [652, 559], [760, 790], [948, 833]],
  },
  // 27. 뚝섬로 (성수대교 북단 -> 서울숲 -> 성수 -> 자양 -> 건대)
  {
    id: "road-ttukseomro",
    name: "뚝섬로",
    width: 9.8,
    style: "sandstone",
    points: [[586, -420], [660, -409], [855, -385], [994, -353], [1160, -260], [1280, -245]],
  },
  // 28. 연무장길 · 성수이로 (성수역 -> 디올 성수 -> 대림창고 -> 에스팩토리 -> 영동대교 북단)
  {
    id: "road-yeonmujang",
    name: "연무장길 · 성수이로",
    width: 9.6,
    style: "sandstone",
    points: [[1009, -405], [962, -397], [994, -353], [1047, -366], [962, -225]],
  },
  // 29. 능동로 (영동대교 북단 -> 건대입구 -> 어린이대공원)
  {
    id: "road-neungdongro",
    name: "능동로",
    width: 9.8,
    style: "sandstone",
    points: [[962, -225], [1241, -312], [1395, -455], [1480, -560]],
  },
  // 30. 공항대로 · 오목로 (영등포 -> 목동 하이페리온 -> 염창 · 강서 마곡 관문)
  {
    id: "road-gonghangdaero",
    name: "공항대로 · 목동로",
    width: 10.2,
    style: "sandstone",
    points: [[-1826, 15], [-2010, -10], [-2190, -22], [-2220, -220], [-2250, -450]],
  },
  // 31. 월드컵로 · 증산로 (합정 -> 망원 -> 상암 서울월드컵경기장 -> 상암 DMC)
  {
    id: "road-worldcupro",
    name: "월드컵로 · 상암 DMC",
    width: 10.0,
    style: "sandstone",
    points: [[-1506, -534], [-1680, -680], [-1813, -939], [-1939, -1188]],
  },
  // 32. 망우로 · 화랑로 (청량리·경희대 -> 상봉 -> 노원 공릉·태릉·화랑대)
  {
    id: "road-hwarangro",
    name: "화랑로 · 망우로",
    width: 10.0,
    style: "sandstone",
    points: [[656, -1240], [927, -1554], [1220, -1720], [1511, -1561], [1324, -2065]],
  },
  // 33. 천호대로 · 올림픽로 동단 (강변 -> 광나루 -> 천호역 -> 암사 / 올림픽공원 KSPO돔)
  {
    id: "road-cheonhodaero",
    name: "천호대로 · 강동",
    width: 10.4,
    style: "sandstone",
    points: [[1663, -221], [1920, -260], [2186, -278], [2253, -559]],
  },
];

// Fast road & bridge corridor clearance helpers for building placement & collision verification
export function getClearanceToSeoulRoads(x, z) {
  let minD = Infinity;
  for (const road of SEOUL_PATHS) {
    const pts = road.points;
    const hw = (road.width || 10) * 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t)) - hw;
      if (d < minD) minD = d;
    }
  }
  const bridges = _activeResolvedBridges;
  if (bridges && bridges.length) {
    for (const rb of bridges) {
      const hw = (rb.width || 10.6) * 0.5 + 1.5;
      if (x < rb.minX - 18 || x > rb.maxX + 18 || z < rb.minZ - 18 || z > rb.maxZ + 18) continue;
      const s = (x - rb.x1) * rb.ux + (z - rb.z1) * rb.uz;
      const sClamped = Math.max(rb.rampStart - 6, Math.min(rb.rampEnd + 6, s));
      const px = rb.x1 + rb.ux * sClamped;
      const pz = rb.z1 + rb.uz * sClamped;
      const d = Math.hypot(x - px, z - pz) - hw;
      if (d < minD) minD = d;
    }
  } else {
    for (const br of SEOUL_BRIDGES) {
      if (br.style === "truss") continue;
      const dx = br.x2 - br.x1;
      const dz = br.z2 - br.z1;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const s = (x - br.x1) * ux + (z - br.z1) * uz;
      const sClamped = Math.max(-SEOUL_BRIDGE_RAMP_LEN, Math.min(len + SEOUL_BRIDGE_RAMP_LEN, s));
      const d = Math.hypot(x - (br.x1 + ux * sClamped), z - (br.z1 + uz * sClamped)) - ((br.width || 10.6) * 0.5 + 1.5);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

export function isPolygonClearOfRoads(pts, pad = 2.0) {
  if (!Array.isArray(pts) || pts.length < 3) return false;
  let cx = 0, cz = 0;
  for (const [px, pz] of pts) {
    if (getClearanceToSeoulRoads(px, pz) < pad) return false;
    cx += px; cz += pz;
  }
  cx /= pts.length; cz /= pts.length;
  return getClearanceToSeoulRoads(cx, cz) >= pad;
}

// =========================================================================
// 4 Real Seoul Subway Lines:
//   - Line 2 Inner Circle (ALL 43 real OSM stations! elev: 0=tunnel, 1=viaduct, 2=river bridge)
//   - Line 1 (Sindorim -> Yeongdeungpo -> Noryangjin -> Hangang Rail Truss -> Yongsan -> Seoul Stn -> Jongno -> Dongdaemun)
//   - Line 5 (Yeongdeungpo-gu Office -> Yeouido -> Yeouinaru -> Mapo -> Gongdeok -> Gwanghwamun -> Jongno3 -> DDP -> Wangsimni)
//   - Line 9 Express (Dangsan -> Assembly -> Yeouido -> Saetgang -> Noryangjin -> Dongjak -> Express Bus -> COEX -> Sports Complex)
// =========================================================================
const LINE2_STATIONS_FALLBACK = [
  { id: "stn-l2-201", name: "시청", code: "201", x: -418.8, z: -841, y: -6.2, elevated: false },
  { id: "stn-l2-202", name: "을지로입구", code: "202", x: -307.2, z: -886.3, y: -6.2, elevated: false },
  { id: "stn-l2-203", name: "을지로3가", code: "203", x: -155.4, z: -893.7, y: -6.2, elevated: false },
  { id: "stn-l2-204", name: "을지로4가", code: "204", x: -35.3, z: -901.2, y: -6.2, elevated: false },
  { id: "stn-l2-205", name: "동대문역사문화공원", code: "205", x: 143.7, z: -884.6, y: -6.2, elevated: false },
  { id: "stn-l2-206", name: "신당", code: "206", x: 349.8, z: -879.4, y: -6.2, elevated: false },
  { id: "stn-l2-207", name: "상왕십리", code: "207", x: 515.6, z: -852.3, y: -6.2, elevated: false },
  { id: "stn-l2-208", name: "왕십리", code: "208", x: 655.7, z: -781.4, y: -6.2, elevated: false },
  { id: "stn-l2-209", name: "한양대", code: "209", x: 770.6, z: -659.9, y: 5.6, elevated: true },
  { id: "stn-l2-210", name: "뚝섬", code: "210", x: 854.6, z: -463.6, y: 5.6, elevated: true },
  { id: "stn-l2-211", name: "성수", code: "211", x: 1009, z: -404.9, y: 5.6, elevated: true },
  { id: "stn-l2-212", name: "건대입구", code: "212", x: 1240.6, z: -312.1, y: 5.6, elevated: true },
  { id: "stn-l2-213", name: "구의", code: "213", x: 1540.6, z: -253.2, y: 5.6, elevated: true },
  { id: "stn-l2-214", name: "강변", code: "214", x: 1662.9, z: -221.1, y: 5.6, elevated: true },
  { id: "stn-l2-215", name: "잠실나루", code: "215", x: 1825.3, z: 100.8, y: 5.6, elevated: true },
  { id: "stn-l2-216", name: "잠실", code: "216", x: 1746.4, z: 290.4, y: -6.2, elevated: false },
  { id: "stn-l2-217", name: "잠실새내", code: "217", x: 1493, z: 318.7, y: -6.2, elevated: false },
  { id: "stn-l2-218", name: "종합운동장", code: "218", x: 1279.8, z: 335.5, y: -6.2, elevated: false },
  { id: "stn-l2-219", name: "삼성", code: "219", x: 1095.8, z: 386.5, y: -6.2, elevated: false },
  { id: "stn-l2-220", name: "선릉", code: "220", x: 863.4, z: 477.6, y: -6.2, elevated: false },
  { id: "stn-l2-221", name: "역삼", code: "221", x: 651.5, z: 558.9, y: -6.2, elevated: false },
  { id: "stn-l2-222", name: "강남", code: "222", x: 487.3, z: 622.7, y: -6.2, elevated: false },
  { id: "stn-l2-223", name: "교대", code: "223", x: 257.9, z: 711, y: -6.2, elevated: false },
  { id: "stn-l2-224", name: "서초", code: "224", x: 134.6, z: 758.3, y: -6.2, elevated: false },
  { id: "stn-l2-225", name: "방배", code: "225", x: -41.3, z: 988.3, y: -6.2, elevated: false },
  { id: "stn-l2-226", name: "사당", code: "226", x: -350.2, z: 1095.2, y: -6.2, elevated: false },
  { id: "stn-l2-227", name: "낙성대", code: "227", x: -643.4, z: 1086.3, y: -6.2, elevated: false },
  { id: "stn-l2-228", name: "서울대입구", code: "228", x: -834.2, z: 994, y: -6.2, elevated: false },
  { id: "stn-l2-229", name: "봉천", code: "229", x: -1024.2, z: 968.2, y: -6.2, elevated: false },
  { id: "stn-l2-230", name: "신림", code: "230", x: -1241.4, z: 926.9, y: -6.2, elevated: false },
  { id: "stn-l2-231", name: "신대방", code: "231", x: -1529.2, z: 851.8, y: 5.6, elevated: true },
  { id: "stn-l2-232", name: "구로디지털단지", code: "232", x: -1752.6, z: 896.6, y: 5.6, elevated: true },
  { id: "stn-l2-233", name: "대림", code: "233", x: -1853.7, z: 726.1, y: 5.6, elevated: true },
  { id: "stn-l2-234", name: "신도림", code: "234", x: -1920.5, z: 378.1, y: -6.2, elevated: false },
  { id: "stn-l2-235", name: "문래", code: "235", x: -1855.7, z: 168.8, y: -6.2, elevated: false },
  { id: "stn-l2-236", name: "영등포구청", code: "236", x: -1825.8, z: 15.4, y: -6.2, elevated: false },
  { id: "stn-l2-237", name: "당산", code: "237", x: -1707.4, z: -213.5, y: 5.6, elevated: true },
  { id: "stn-l2-238", name: "합정", code: "238", x: -1506.4, z: -533.8, y: -6.2, elevated: false },
  { id: "stn-l2-239", name: "홍대입구", code: "239", x: -1350.5, z: -679.9, y: -6.2, elevated: false },
  { id: "stn-l2-240", name: "신촌", code: "240", x: -1114, z: -646.7, y: -6.2, elevated: false },
  { id: "stn-l2-241", name: "이대", code: "241", x: -956.3, z: -682.4, y: -6.2, elevated: false },
  { id: "stn-l2-242", name: "아현", code: "242", x: -774.6, z: -697.1, y: -6.2, elevated: false },
  { id: "stn-l2-243", name: "충정로", code: "243", x: -641, z: -739.8, y: -6.2, elevated: false },
];

const LINE2_TRACK_FALLBACK = [
  [-418.8,-841,0],[-388.4,-882.4,0],[-307.2,-886.3,0],[-155.4,-893.7,0],[-35.3,-901.2,0],[35.5,-905.4,0],[135.9,-887.5,0],[186.7,-867.3,0],[258.8,-869.8,0],[329.4,-878.5,0],[388,-875.2,0],[473,-864.7,0],[586.5,-813.6,0],[637.1,-780.9,0],[704,-782.6,0],[755.7,-761.2,0],[766.8,-693.2,0],[770.6,-659.9,1],[780.8,-582.1,1],[783.5,-531,1],[803.5,-487.3,1],[854.6,-463.6,1],[963.7,-421.9,1],[1009,-404.9,1],[1083.9,-376.5,1],[1174.7,-339.9,1],[1230.5,-316.3,1],[1289.7,-291.4,1],[1361,-268.7,1],[1461,-237.5,1],[1522,-247.3,1],[1576.6,-264.4,1],[1633,-256.5,1],[1672.4,-202.4,1],[1799,46,2],[1815.9,80.3,1],[1841,136.1,1],[1854.6,194.5,1],[1831,246.1,1],[1824.6,253.9,0],[1767.2,283.5,0],[1720.3,298.3,0],[1640.8,311.9,0],[1567.5,321.1,0],[1510,319.3,0],[1385.4,315,0],[1330,325.5,0],[1279.8,335.5,0],[1183.4,355.5,0],[1133.4,371.9,0],[1073,395.7,0],[1027.3,414.9,0],[863.4,477.6,0],[781,509.1,0],[677,549.6,0],[489.2,622,0],[420.3,648.6,0],[364.9,669.8,0],[314.8,689.1,0],[257.9,711,0],[195.4,734.5,0],[134.6,758.3,0],[87.2,786.2,0],[67,924.3,0],[38.3,970,0],[-23.9,985.2,0],[-76.9,1002.6,0],[-125.3,1022.2,0],[-176.9,1044.1,0],[-220,1071.3,0],[-273.6,1098.1,0],[-350.2,1095.2,0],[-408.7,1096.7,0],[-461.4,1106.2,0],[-514.6,1122.2,0],[-567.2,1122.1,0],[-643.4,1086.3,0],[-708.4,1055,0],[-758.2,1030,0],[-807.3,1005.9,0],[-901.4,984.1,0],[-948.4,978.1,0],[-1005.8,971.3,0],[-1073.7,944.6,0],[-1120.3,918.6,0],[-1215.8,922.6,0],[-1275.5,930.3,0],[-1322.8,905.8,0],[-1346.8,873.5,1],[-1375.1,837,1],[-1423.2,806.1,1],[-1475.2,811.4,1],[-1529.2,851.8,1],[-1567.4,875.6,1],[-1641.6,904.7,1],[-1709.5,909.4,1],[-1757.6,893.6,1],[-1807,853.5,1],[-1845.2,754.8,1],[-1864.7,689.2,1],[-1878.9,625.8,1],[-1895.7,567,1],[-1896.4,519.7,1],[-1890.1,461.4,0],[-1906.3,404.2,0],[-1937.5,346.8,0],[-1931.3,292.3,0],[-1897.1,259,0],[-1866.8,220.6,0],[-1855.7,168.8,0],[-1836.2,70.3,0],[-1825.8,15.4,0],[-1815.4,-39.4,0],[-1731.5,-175,1],[-1707.4,-213.5,1],[-1704.5,-217.8,2],[-1677.2,-257.1,2],[-1584.4,-391.5,2],[-1550.6,-464.1,2],[-1547.1,-477.1,0],[-1506.4,-533.8,0],[-1350.5,-679.9,0],[-1310.6,-717.6,0],[-1122.2,-648.7,0],[-1041.7,-674.9,0],[-956.3,-682.4,0],[-774.6,-697.1,0],[-710.2,-695.6,0],[-641,-739.8,0],[-585.1,-782.6,0],[-480.9,-815.4,0],
].map(([x, z, elev]) => ({ x, z, y: elev === 2 ? 8.6 : elev === 1 ? 5.6 : -6.2, elev }));

export const SEOUL_SUBWAY_LINES = [
  {
    id: "subway-line-2",
    lineNo: "2호선",
    name: "서울 지하철 2호선 순환선 (43개 전체 역 · 강남·잠실·성수·종로·홍대·당산·신도림)",
    color: "#00A84D",
    accentHex: "#4ade80",
    trainCount: 4,
    doubleTrack: true,
    carsPerTrain: 6,
    cruiseSpeed: 42,
    closed: true,
    stations: LINE2_STATIONS_FALLBACK,
    trackPoints: LINE2_TRACK_FALLBACK,
  },
  {
    id: "subway-line-1",
    lineNo: "1호선",
    name: "서울 지하철 1호선 (신도림·영등포·노량진·한강철교·용산·서울역·종로·동대문)",
    color: "#0052A4",
    accentHex: "#ef4444",
    trainCount: 2,
    doubleTrack: false,
    carsPerTrain: 5,
    cruiseSpeed: 40,
    closed: false,
    stations: [
      { id: "stn-l1-sindorim", name: "신도림", code: "140", x: -1920.5, z: 378.1, y: 0.48, elevated: false },
      { id: "stn-l1-ydp", name: "영등포", code: "139", x: -1631.5, z: 230.9, y: 0.48, elevated: false },
      { id: "stn-l1-singil", name: "신길", code: "138", x: -1462.0, z: 197.6, y: 0.48, elevated: false },
      { id: "stn-l1-daebang", name: "대방", code: "137", x: -1297.8, z: 281.9, y: 0.48, elevated: false },
      { id: "stn-l1-noryangjin", name: "노량진", code: "136", x: -1024.1, z: 262.0, y: 0.48, elevated: false, surface: true, exitX: -1023.7, exitZ: 269.6 },
      { id: "stn-l1-yongsan", name: "용산", code: "135", x: -621.5, z: -86.6, y: 0.64, elevated: false, surface: true, exitX: -605.4, exitZ: -71 },
      { id: "stn-l1-seoul", name: "서울역", code: "133", x: -517.3, z: -637.1, y: -6.8, elevated: false, exitX: -494, exitZ: -638 },
      { id: "stn-l1-cityhall", name: "시청", code: "132", x: -418.8, z: -841.0, y: -6.8, elevated: false },
      { id: "stn-l1-jonggak", name: "종각", code: "131", x: -296.6, z: -981.2, y: -6.8, elevated: false },
      { id: "stn-l1-jongno3", name: "종로3가", code: "130", x: -141.3, z: -999.0, y: -6.8, elevated: false },
      { id: "stn-l1-jongno5", name: "종로5가", code: "129", x: 35.3, z: -999.0, y: -6.8, elevated: false },
      { id: "stn-l1-dongdaemun", name: "동대문", code: "128", x: 167.7, z: -1007.9, y: -6.8, elevated: false },
      { id: "stn-l1-sinseol", name: "신설동", code: "126", x: 441.4, z: -1107.8, y: -6.8, elevated: false },
    ],
    trackPoints: [
      { x: -1920.5, z: 378.1, y: 0.48, elev: 0.5 },
      { x: -1780.0, z: 306.0, y: 0.48, elev: 0.5 },
      { x: -1631.5, z: 230.9, y: 0.48, elev: 0.5 }, // 영등포역 민자역사 1F 필로티 관통!
      { x: -1546.0, z: 189.0, y: 0.48, elev: 0.5 },
      { x: -1462.0, z: 197.6, y: 0.48, elev: 0.5 }, // 신길역 지상
      { x: -1297.8, z: 281.9, y: 0.48, elev: 0.5 },
      { x: -1024.1, z: 262.0, y: 0.48, elev: 0.5 },
      { x: -962.4, z: 265.1, y: 0.48, elev: 0.5 },
      { x: -865.2, z: 233.1, y: 7.8, elev: 2 }, // 한강철교 남단!
      { x: -759.2, z: 44.4, y: 7.8, elev: 2 },  // 한강철교 북단!
      { x: -698.6, z: -6.7, y: 3.6, elev: 1 },
      { x: -659.7, z: -42.2, y: 0.64, elev: 0.5 },
      { x: -636.2, z: -67.6, y: 0.64, elev: 0.5 },
      { x: -621.5, z: -86.6, y: 0.64, elev: 0.5 },
      { x: -604.2, z: -128.3, y: 0.64, elev: 0.5 },
      { x: -575.0, z: -360.0, y: 0.55, elev: 0.5 },
      { x: -549.9, z: -479.1, y: 0.48, elev: 0.5 },
      { x: -528.8, z: -559.3, y: -6.8, elev: 0 },
      { x: -517.3, z: -637.1, y: -6.8, elev: 0 },
      { x: -468.0, z: -740.0, y: -6.8, elev: 0 },
      { x: -418.8, z: -841.0, y: -6.8, elev: 0 },
      { x: -296.6, z: -981.2, y: -6.8, elev: 0 },
      { x: -141.3, z: -999.0, y: -6.8, elev: 0 },
      { x: 35.3, z: -999.0, y: -6.8, elev: 0 },
      { x: 167.7, z: -1007.9, y: -6.8, elev: 0 },
      { x: 441.4, z: -1107.8, y: -6.8, elev: 0 },
    ],
  },
  {
    id: "subway-line-5",
    lineNo: "5호선",
    name: "서울 지하철 5호선 (여의도·여의나루·마포·공덕·광화문·종로3가·DDP·왕십리)",
    color: "#996CAC",
    accentHex: "#c084fc",
    trainCount: 2,
    doubleTrack: false,
    carsPerTrain: 4,
    cruiseSpeed: 38,
    closed: false,
    stations: [
      { id: "stn-l5-ydpgu", name: "영등포구청", code: "523", x: -1825.8, z: 15.4, y: -7.6, elevated: false },
      { id: "stn-l5-ydpmarket", name: "영등포시장", code: "524", x: -1675.6, z: 73.3, y: -7.6, elevated: false },
      { id: "stn-l5-singil", name: "신길", code: "525", x: -1462.0, z: 197.6, y: -7.6, elevated: false },
      { id: "stn-l5-yeouido", name: "여의도", code: "526", x: -1336.6, z: 95.5, y: -7.6, elevated: false },
      { id: "stn-l5-yeouinaru", name: "여의나루", code: "527", x: -1186.5, z: -24.4, y: -7.6, elevated: false },
      { id: "stn-l5-mapo", name: "마포", code: "528", x: -953.5, z: -301.9, y: -7.6, elevated: false },
      { id: "stn-l5-gongdeok", name: "공덕", code: "529", x: -865.2, z: -397.4, y: -7.6, elevated: false },
      { id: "stn-l5-gwanghwamun", name: "광화문", code: "533", x: -407.9, z: -1030.1, y: -7.6, elevated: false },
      { id: "stn-l5-jongno3", name: "종로3가", code: "534", x: -141.3, z: -999.0, y: -7.6, elevated: false },
      { id: "stn-l5-euljiro4", name: "을지로4가", code: "535", x: -35.3, z: -901.2, y: -7.6, elevated: false },
      { id: "stn-l5-ddp", name: "동대문역사문화공원", code: "536", x: 143.7, z: -884.6, y: -7.6, elevated: false },
      { id: "stn-l5-wangsimni", name: "왕십리", code: "540", x: 655.7, z: -781.4, y: -7.6, elevated: false },
    ],
    trackPoints: [
      { x: -1825.8, z: 15.4, y: -7.6, elev: 0 },
      { x: -1675.6, z: 73.3, y: -7.6, elev: 0 },
      { x: -1462.0, z: 197.6, y: -7.6, elev: 0 },
      { x: -1336.6, z: 95.5, y: -7.6, elev: 0 },
      { x: -1186.5, z: -24.4, y: -7.6, elev: 0 },
      { x: -953.5, z: -301.9, y: -7.6, elev: 0 },
      { x: -865.2, z: -397.4, y: -7.6, elev: 0 },
      { x: -407.9, z: -1030.1, y: -7.6, elev: 0 },
      { x: -141.3, z: -999.0, y: -7.6, elev: 0 },
      { x: -35.3, z: -901.2, y: -7.6, elev: 0 },
      { x: 143.7, z: -884.6, y: -7.6, elev: 0 },
      { x: 655.7, z: -781.4, y: -7.6, elev: 0 },
      { x: 1403.7, z: -690.4, y: -7.6, elev: 0 },
    ],
  },
  {
    id: "subway-line-9",
    lineNo: "9호선",
    name: "서울 지하철 9호선 급행 (당산·국회의사당·여의도·노량진·동작·신논현·COEX·종합운동장)",
    color: "#BDB092",
    accentHex: "#facc15",
    trainCount: 2,
    doubleTrack: false,
    carsPerTrain: 4,
    cruiseSpeed: 44,
    closed: false,
    stations: [
      { id: "stn-l9-dangsan", name: "당산", code: "913", x: -1707.4, z: -213.5, y: -8.8, elevated: false },
      { id: "stn-l9-assembly", name: "국회의사당", code: "914", x: -1447.9, z: -44.4, y: -8.8, elevated: false },
      { id: "stn-l9-yeouido", name: "여의도", code: "915", x: -1336.6, z: 95.5, y: -8.8, elevated: false },
      { id: "stn-l9-saetgang", name: "샛강", code: "916", x: -1266.0, z: 190.9, y: -8.8, elevated: false },
      { id: "stn-l9-noryangjin", name: "노량진", code: "917", x: -1024.1, z: 262.0, y: -8.8, elevated: false },
      { id: "stn-l9-dongjak", name: "동작", code: "920", x: -353.1, z: 512.8, y: -8.8, elevated: false },
      { id: "stn-l9-express", name: "고속터미널", code: "923", x: 86.5, z: 468.4, y: -8.8, elevated: false },
      { id: "stn-l9-sinnonhyeon", name: "신논현", code: "925", x: 443.2, z: 477.3, y: -8.8, elevated: false },
      { id: "stn-l9-bongeunsa", name: "봉은사(COEX)", code: "929", x: 1062.9, z: 259.7, y: -8.8, elevated: false },
      { id: "stn-l9-sports", name: "종합운동장", code: "930", x: 1279.8, z: 335.5, y: -8.8, elevated: false },
      { id: "stn-l9-seokchon", name: "석촌(잠실)", code: "933", x: 1790.0, z: 480.0, y: -8.8, elevated: false },
    ],
    trackPoints: [
      { x: -1707.4, z: -213.5, y: -8.8, elev: 0 },
      { x: -1447.9, z: -44.4, y: -8.8, elev: 0 },
      { x: -1336.6, z: 95.5, y: -8.8, elev: 0 },
      { x: -1266.0, z: 190.9, y: -8.8, elev: 0 },
      { x: -1024.1, z: 262.0, y: -8.8, elev: 0 },
      { x: -353.1, z: 512.8, y: -8.8, elev: 0 },
      { x: 86.5, z: 468.4, y: -8.8, elev: 0 },
      { x: 443.2, z: 477.3, y: -8.8, elev: 0 },
      { x: 1062.9, z: 259.7, y: -8.8, elev: 0 },
      { x: 1279.8, z: 335.5, y: -8.8, elev: 0 },
      { x: 1790.0, z: 480.0, y: -8.8, elev: 0 },
    ],
  },
];

// =========================================================================
// Major Seoul POIs across ALL Districts (Minimap Click-Warp + Quick Chips)
// =========================================================================
// 서울시 미래한강본부 시설지도 (WATER / HG_BUS)의 공개 선착장 핀.
// nx/nz는 선착장에서 수심이 깊어지는 쪽이며 지도 좌표는 별도로 보존한다.
export const SEOUL_HANGANG_BUS_STOPS = [
  ["magok", "마곡", 37.5750775381, 126.844000573, -0.52, 0.85, true],
  ["mangwon", "망원", 37.5546067356, 126.8947273394, -0.48, 0.88, false],
  ["yeouido", "여의도", 37.5289028719, 126.9343600966, 0.59, -0.81, false],
  ["apgujeong", "압구정", 37.5267215261, 127.0164264684, 0.02, -1, false],
  ["oksu", "옥수", 37.5388487971, 127.0178321669, 0.05, 1, true],
  ["seoulforest", "서울숲", 37.537905945, 127.0411175617, -0.34, 0.94, true],
  ["ttukseom", "뚝섬", 37.5289204364, 127.0664544782, -0.30, 0.95, false],
  ["jamsil", "잠실", 37.5187994811, 127.0847479877, 0.14, -0.99, false],
].map(([id, name, lat, lon, nx, nz, low]) => {
  const [x, z] = projectLatLon(lat, lon);
  const outsideMap = Math.abs(x) >= SEOUL_WORLD_SIZE / 2 || Math.abs(z) >= SEOUL_WORLD_SIZE / 2;
  return { id, name, lat, lon, x, z, nx, nz, low, outsideMap };
});

export const SEOUL_POIS = [
  // 강남 · 서초 · 삼성
  { id: "poi-gangnam", name: "강남역 · 강남대로", shortName: "강남", x: 487.3, z: 622.7, zoneId: "gangnam-jamsil", kind: "station", color: "#00A84D" },
  { id: "poi-coex", name: "삼성 · COEX · 무역센터", shortName: "COEX·삼성", x: 1095.8, z: 386.5, zoneId: "gangnam-jamsil", kind: "landmark", color: "#38bdf8" },
  { id: "poi-gfc", name: "역삼 · 강남파이낸스센터", shortName: "역삼·GFC", x: 644.5, z: 577.2, zoneId: "gangnam-jamsil", kind: "landmark", color: "#60a5fa" },
  { id: "poi-gyodae", name: "교대 · 서초 법조타운", shortName: "교대·서초", x: 257.9, z: 711.0, zoneId: "gangnam-jamsil", kind: "station", color: "#00A84D" },
  { id: "poi-sadang", name: "사당역 환승센터", shortName: "사당", x: -350.2, z: 1095.2, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },
  { id: "poi-snu", name: "서울대입구 · 관악", shortName: "서울대입구", x: -834.2, z: 994.0, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },
  { id: "poi-sillim", name: "신림 · 도림천", shortName: "신림", x: -1241.4, z: 926.9, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },

  // 잠실 · 송파
  { id: "poi-jamsil", name: "잠실 · 롯데월드타워 (555m)", shortName: "잠실·롯데타워", x: 1746.4, z: 290.4, zoneId: "gangnam-jamsil", kind: "landmark", color: "#facc15" },
  { id: "poi-stadium", name: "잠실종합운동장 · 올림픽주경기장", shortName: "종합운동장", x: 1290.7, z: 239.8, zoneId: "gangnam-jamsil", kind: "landmark", color: "#22d3ee" },
  { id: "poi-gangbyeon", name: "강변 · 동서울 · 잠실철교", shortName: "강변", x: 1662.9, z: -221.1, zoneId: "gangnam-jamsil", kind: "station", color: "#00A84D" },

  // 성수 · 건대 · 왕십리
  { id: "poi-seongsu", name: "성수동 · 서울숲 · 트리마제", shortName: "성수·서울숲", x: 1009.0, z: -404.9, zoneId: "tropical-lagoon", kind: "landmark", color: "#f97316" },
  { id: "poi-konkuk", name: "건대입구 · 스타시티", shortName: "건대입구", x: 1240.6, z: -312.1, zoneId: "tropical-lagoon", kind: "station", color: "#00A84D" },
  { id: "poi-wangsimni", name: "왕십리 · 한양대", shortName: "왕십리", x: 655.7, z: -781.4, zoneId: "alpine-winter", kind: "station", color: "#00A84D" },

  // 종로 · 광화문 · 시청 · 남산 · 용산
  { id: "poi-gyeongbokgung", name: "경복궁 근정전 · 경회루", shortName: "경복궁", x: -406.1, z: -1189.9, zoneId: "alpine-winter", kind: "landmark", color: "#f59e0b" },
  { id: "poi-cheongwadae", name: "청와대 본관 · 대정원", shortName: "청와대", x: -444.3, z: -1345.8, arrivalX: -441.5, arrivalZ: -1321, zoneId: "alpine-winter", kind: "landmark", color: "#659df7" },
  { id: "poi-samcheong", name: "삼청동 · 삼청로 돌담길", shortName: "삼청동", x: -359.2, z: -1187.2, arrivalZ: -1187.2, zoneId: "alpine-winter", kind: "landmark", color: "#f6c995" },
  { id: "poi-seosulla", name: "서순라길 · 종묘 서쪽 돌담", shortName: "서순라길", x: -138.6, z: -1073.3, arrivalZ: -1073.3, zoneId: "alpine-winter", kind: "landmark", color: "#f6c995" },
  { id: "poi-gwanghwamun", name: "광화문 · 세종대로", shortName: "광화문", x: -407.9, z: -1030.1, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },
  { id: "poi-jonggak", name: "종각 · 보신각 · 종로타워", shortName: "종각", x: -296.6, z: -981.2, zoneId: "alpine-winter", kind: "station", color: "#0052A4" },
  { id: "poi-ddp", name: "DDP · 흥인지문 (동대문)", shortName: "DDP·동대문", x: 167.7, z: -899.1, zoneId: "alpine-winter", kind: "landmark", color: "#94a3b8" },
  { id: "poi-cityhall", name: "서울시청 · 덕수궁 · 을지로", shortName: "시청·을지로", x: -418.8, z: -841.0, zoneId: "alpine-winter", kind: "station", color: "#00A84D" },
  { id: "poi-seoulstn", name: "서울역 · 역 앞 광장", shortName: "서울역", x: -504, z: -637.1, arrivalX: -494, arrivalZ: -638, zoneId: "tropical-lagoon", kind: "station", color: "#0052A4" },
  { id: "poi-seoullo-7017", name: "서울로 7017 · 회현동 진입로", shortName: "서울로 7017", x: -431.2, z: -691, arrivalX: -430.1, arrivalZ: -690.8, zoneId: "tropical-lagoon", kind: "landmark", color: "#53cdb0" },
  { id: "poi-namsan", name: "남산 N서울타워", shortName: "남산타워", x: -208.4, z: -559.4, zoneId: "tropical-lagoon", kind: "landmark", color: "#ef4444" },
  { id: "poi-yongsan", name: "용산역 · 아이파크몰", shortName: "용산역", x: -609, z: -75, arrivalX: -605.4, arrivalZ: -71, zoneId: "tropical-lagoon", kind: "station", color: "#0052A4" },
  { id: "poi-yongsan-electronics", name: "용산전자상가 · 용산역 보행교", shortName: "용산역 보행교", x: -642.9, z: -128, arrivalX: -644, arrivalZ: -128, zoneId: "tropical-lagoon", kind: "landmark", color: "#53cdb0" },

  // 여의도 · 노량진 · 영등포 · 신도림 · 홍대 · 당산
  { id: "poi-yeouido", name: "여의도 · IFC · 파크원 · 더현대", shortName: "여의도", x: -1336.6, z: 95.5, zoneId: "sunlit-meadow", kind: "station", color: "#996CAC" },
  { id: "poi-assembly", name: "국회의사당 · KBS", shortName: "국회", x: -1447.9, z: -44.4, zoneId: "sunlit-meadow", kind: "landmark", color: "#14b8a6" },
  { id: "poi-63", name: "63스퀘어 · 한강공원", shortName: "63빌딩", x: -1054.1, z: 139.9, zoneId: "sunlit-meadow", kind: "landmark", color: "#eab308" },
  { id: "poi-noryangjin", name: "노량진역 · 노량진로", shortName: "노량진역", x: -1024.1, z: 265, arrivalX: -1031.1, arrivalZ: 271.2, zoneId: "sunlit-meadow", kind: "station", color: "#0052A4" },
  { id: "poi-noryangjin-market", name: "노량진수산시장 · 시장 앞 광장", shortName: "노량진수산시장", x: -1090, z: 253, arrivalX: -1065.8, arrivalZ: 254.65, zoneId: "sunlit-meadow", kind: "landmark", color: "#53cdb0" },
  { id: "poi-ydp", name: "영등포역 · 경인로 정면", shortName: "영등포", x: -1624.0, z: 203.0, zoneId: "spooky-halloween", kind: "station", color: "#f472b6" },
  { id: "poi-times-square", name: "타임스퀘어 · 신세계백화점", shortName: "타임스퀘어", x: -1674.0, z: 198.0, zoneId: "spooky-halloween", kind: "landmark", color: "#38bdf8" },
  { id: "poi-ydp-rotary", name: "영등포로터리 · 서울교", shortName: "로터리", x: -1546.0, z: 169.0, zoneId: "spooky-halloween", kind: "landmark", color: "#34d399" },
  { id: "poi-ydp-market", name: "영등포전통시장 · 시장역", shortName: "전통시장", x: -1675.6, z: 118.0, zoneId: "spooky-halloween", kind: "landmark", color: "#fb923c" },
  { id: "poi-ydp-park", name: "영등포공원 · OB기념관", shortName: "영등포공원", x: -1573.2, z: 239.8, zoneId: "spooky-halloween", kind: "landmark", color: "#22c55e" },
  { id: "poi-ydp-guoffice", name: "영등포구청 · 경찰서", shortName: "영등포구청", x: -1826.0, z: 15.4, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },
  { id: "poi-mullae", name: "문래역 · 창작촌", shortName: "문래", x: -1855.7, z: 168.8, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },
  { id: "poi-sindorim", name: "신도림 · 디큐브시티", shortName: "신도림", x: -1920.5, z: 378.1, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },
  { id: "poi-dangsan", name: "당산철교 · 당산역", shortName: "당산철교", x: -1707.4, z: -213.5, zoneId: "sunlit-meadow", kind: "station", color: "#00A84D" },
  { id: "poi-hongdae", name: "홍대입구 · 합정 · 신촌", shortName: "홍대입구", x: -1350.5, z: -679.9, zoneId: "tropical-lagoon", kind: "station", color: "#00A84D" },
  { id: "poi-itaewon", name: "이태원 · 한남동 · 용산", shortName: "이태원", x: -115.0, z: -380.0, zoneId: "tropical-lagoon", kind: "landmark", color: "#f97316" },
  { id: "poi-cheonggye", name: "청계광장 · 무교동", shortName: "청계천", x: -355.0, z: -965.0, zoneId: "alpine-winter", kind: "landmark", color: "#38bdf8" },
  { id: "poi-bukchon", name: "북촌 한옥마을 · 삼청동", shortName: "북촌한옥", x: -290.0, z: -1228.0, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },
  { id: "poi-seoulforest", name: "서울숲 · 아크로서울포레스트", shortName: "서울숲", x: 775.0, z: -397.0, zoneId: "tropical-lagoon", kind: "landmark", color: "#22c55e" },
  { id: "poi-sinchon", name: "신촌 · 연세로 · 이대", shortName: "신촌", x: -1114.0, z: -646.7, zoneId: "tropical-lagoon", kind: "station", color: "#00A84D" },
  { id: "poi-olympicpark", name: "올림픽공원 · 평화의 문", shortName: "올림픽공원", x: 1985.0, z: 264.0, zoneId: "gangnam-jamsil", kind: "landmark", color: "#34d399" },
  { id: "poi-guro", name: "구로디지털단지 · 대림", shortName: "구디", x: -1752.6, z: 896.6, zoneId: "spooky-halloween", kind: "station", color: "#00A84D" },

  // 신규 24선 핵심 요충지 · 분수 · 종로/강남/성수 확장 POI
  { id: "poi-seokchon-fountain", name: "잠실 석촌호수 음악분수", shortName: "석촌분수", x: 1862.8, z: 355.2, zoneId: "gangnam-jamsil", kind: "fountain", color: "#38bdf8" },
  { id: "poi-lotte-arena-fountain", name: "롯데 아레나광장 분수대", shortName: "아레나분수", x: 1809.8, z: 322.0, zoneId: "gangnam-jamsil", kind: "fountain", color: "#38bdf8" },
  { id: "poi-jamsil-baseball", name: "잠실야구장", shortName: "잠실야구장", x: 1269.5, z: 306.4, zoneId: "gangnam-jamsil", kind: "landmark", color: "#22d3ee" },
  { id: "poi-banpo-rainbow", name: "반포 달빛무지개분수 · 세빛섬", shortName: "반포·세빛섬", x: -88.3, z: 317.5, zoneId: "tropical-lagoon", kind: "fountain", color: "#38bdf8" },
  { id: "poi-express-bus", name: "고속터미널 · 센트럴시티", shortName: "고속터미널", x: 86.5, z: 470.6, zoneId: "gangnam-jamsil", kind: "station", color: "#BDB092" },
  { id: "poi-nodeul", name: "노들섬 복합문화공간", shortName: "노들섬", x: -738.1, z: 186.5, zoneId: "sunlit-meadow", kind: "landmark", color: "#34d399" },
  { id: "poi-national-museum", name: "국립중앙박물관 · 거울못", shortName: "국립박물관", x: -347.8, z: 46.6, zoneId: "tropical-lagoon", kind: "landmark", color: "#fbbf24" },
  { id: "poi-changdeokgung", name: "창덕궁 · 종묘", shortName: "창덕궁·종묘", x: -158.9, z: -1185.5, zoneId: "alpine-winter", kind: "landmark", color: "#f59e0b" },
  { id: "poi-deoksugung", name: "덕수궁 대한문 · 석조전", shortName: "덕수궁", x: -439.7, z: -883.6, zoneId: "alpine-winter", kind: "landmark", color: "#fbbf24" },
  { id: "poi-myeongdong", name: "명동성당 · 명동거리", shortName: "명동성당", x: -224.2, z: -828.1, zoneId: "alpine-winter", kind: "landmark", color: "#f43f5e" },
  { id: "poi-insadong-ikseon", name: "인사동 쌈지길 · 익선동", shortName: "인사·익선", x: -220.0, z: -1072.3, zoneId: "alpine-winter", kind: "landmark", color: "#fb923c" },
  { id: "poi-sewoon", name: "을지로 세운상가 · 힙지로", shortName: "세운상가", x: -98.9, z: -939.1, zoneId: "alpine-winter", kind: "landmark", color: "#f59e0b" },
  { id: "poi-daehakro", name: "대학로 · 낙산공원", shortName: "대학로", x: 49.4, z: -1207.7, zoneId: "alpine-winter", kind: "landmark", color: "#a78bfa" },
  { id: "poi-kyobo-gangnam", name: "신논현 교보타워", shortName: "교보타워", x: 432.6, z: 479.5, zoneId: "gangnam-jamsil", kind: "landmark", color: "#ef4444" },
  { id: "poi-garosugil", name: "신사 가로수길", shortName: "가로수길", x: 400.8, z: 119.9, zoneId: "gangnam-jamsil", kind: "landmark", color: "#facc15" },
  { id: "poi-apgujeong-galleria", name: "압구정 갤러리아 · 로데오", shortName: "압구정·청담", x: 709.8, z: -40.0, zoneId: "gangnam-jamsil", kind: "landmark", color: "#ec4899" },
  { id: "poi-seonjeongneung", name: "선정릉 (도심 왕릉 숲)", shortName: "선정릉", x: 863.4, z: 379.6, zoneId: "gangnam-jamsil", kind: "landmark", color: "#22c55e" },
  { id: "poi-towerpalace", name: "도곡 타워팰리스", shortName: "타워팰리스", x: 948.2, z: 832.5, zoneId: "gangnam-jamsil", kind: "landmark", color: "#60a5fa" },
  { id: "poi-sac", name: "예술의전당 · 세계음악분수", shortName: "예술의전당", x: 208.4, z: 1054.5, zoneId: "gangnam-jamsil", kind: "fountain", color: "#38bdf8" },
  { id: "poi-yeonmujang", name: "성수 연무장길 · 디올 · 대림창고", shortName: "성수연무장", x: 962.3, z: -397.4, zoneId: "tropical-lagoon", kind: "landmark", color: "#f97316" },
  { id: "poi-seoulforest-mirror", name: "서울숲 거울연못 분수", shortName: "거울연못", x: 660.4, z: -408.5, zoneId: "tropical-lagoon", kind: "fountain", color: "#38bdf8" },
  { id: "poi-ttukseom-jbug", name: "뚝섬한강공원 자벌레 · 음악분수", shortName: "뚝섬·자벌레", x: 1177.7, z: -106.6, zoneId: "tropical-lagoon", kind: "fountain", color: "#38bdf8" },
  { id: "poi-eungbong", name: "응봉산 팔각정", shortName: "응봉산", x: 526.2, z: -492.8, zoneId: "tropical-lagoon", kind: "landmark", color: "#facc15" },
  { id: "poi-seouldal", name: "여의도 서울달 · 물빛광장", shortName: "서울달", x: -1363.1, z: -4.4, zoneId: "sunlit-meadow", kind: "fountain", color: "#fde047" },

  // 외곽 4대 거점 2차 확장 POI (강서·목동·마곡 관문 / 상암 DMC·월드컵 / 노원·중랑·청량리 / 강동·천호·KSPO돔)
  { id: "poi-mokdong-gangseo", name: "강서·목동 하이페리온 · SBS · 마곡 관문", shortName: "강서·목동", x: -2190.0, z: -22.0, zoneId: "spooky-halloween", kind: "landmark", color: "#38bdf8" },
  { id: "poi-magok-gateway", name: "강서 염창 · 마곡 서울식물원 관문", shortName: "강서·마곡", x: -2160.0, z: -420.0, zoneId: "sunlit-meadow", kind: "landmark", color: "#22c55e" },
  { id: "poi-sangam-worldcup", name: "상암 서울월드컵경기장 · DMC", shortName: "상암월드컵", x: -1813.4, z: -939.1, zoneId: "tropical-lagoon", kind: "landmark", color: "#f97316" },
  { id: "poi-nowon-taereung", name: "노원 공릉·태릉 · 화랑대 철도공원", shortName: "노원·태릉", x: 1324.3, z: -2064.6, zoneId: "alpine-winter", kind: "landmark", color: "#34d399" },
  { id: "poi-cheongnyangni", name: "청량리 · 경희대 평화의전당 · 중랑", shortName: "청량리·중랑", x: 927.0, z: -1554.0, zoneId: "alpine-winter", kind: "landmark", color: "#a78bfa" },
  { id: "poi-gangdong-cheonho", name: "강동 천호역 · 광진교 · 암사", shortName: "강동·천호", x: 2185.9, z: -277.5, zoneId: "gangnam-jamsil", kind: "landmark", color: "#f472b6" },
  { id: "poi-olympic-kspo", name: "올림픽공원 KSPO돔 · 몽촌토성", shortName: "KSPO돔", x: 2210.0, z: 151.0, zoneId: "gangnam-jamsil", kind: "landmark", color: "#22d3ee" },
];
