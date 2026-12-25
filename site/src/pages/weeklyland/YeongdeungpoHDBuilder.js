import {
  buildSeoulHDDistrict,
  getHDDistrictStats,
  updateAllHDDistrictsCulling,
} from "./SeoulHDDistrictBuilder.js";

const YEONGDEUNGPO_HERO_DEFS = [
  {
    id: "ydp-times-square",
    url: "models/yeongdeungpo/times_square_complex.glb",
    x: -1694.7,
    z: 194.9,
    rotY: 0,
    label: "영등포 타임스퀘어 · 신세계백화점",
    info: "실측 290×165m 경방 부지 복합단지! 곡면 유리 아트리움, 신세계 A·B관 스카이브릿지, 경방 오피스 A/B, 코트야드 메리어트, 구 경방 사무동(등록문화재 제135호)을 실사 재현했습니다.",
    radius: 34,
    colliderBox: { w: 46, d: 22, h: 20, rotY: -0.36 },
  },
  {
    id: "ydp-station-lotte",
    url: "models/yeongdeungpo/yeongdeungpo_station_lotte.glb",
    x: -1630.4,
    z: 229.0,
    rotY: 2.0451 - Math.PI * 0.5,
    label: "영등포 민자역사 · 롯데백화점 영등포점",
    info: "1991년 대한민국 최초 민자역사! 1층 필로티 구조로 경부선·1호선 지상 열차가 건물 하부를 실제로 관통합니다.",
    radius: 30,
    colliderBox: { w: 40, d: 17, h: 11, rotY: 2.0451 - Math.PI * 0.5 },
  },
  {
    id: "ydp-traditional-market",
    url: "models/yeongdeungpo/yeongdeungpo_market_arch.glb",
    x: -1655.0,
    z: 122.0,
    rotY: 0.25,
    label: "영등포전통시장 아케이드",
    info: "오랜 역사를 자랑하는 영등포 대표 전통시장과 아치형 아케이드 거리!",
    radius: 22,
    colliderBox: null,
  },
  {
    id: "ydp-park-fountain",
    url: "models/yeongdeungpo/yeongdeungpo_park_fountain.glb",
    x: -1572.1,
    z: 241.9,
    rotY: -0.35,
    label: "영등포공원 · OB맥주 순동 담금솥",
    info: "옛 OB맥주 공장 부지에 조성된 영등포공원 중앙 분수광장과 보존 기념물 순동 담금솥!",
    radius: 20,
    colliderBox: null,
  },
];

export function getYeongdeungpoHDStats() {
  return getHDDistrictStats("yeongdeungpo");
}

export function updateYeongdeungpoHDCulling(camX, camZ, horizonM = 1450) {
  updateAllHDDistrictsCulling(camX, camZ, horizonM);
}

/**
 * Yeongdeungpo 1:1 HD District wrapper delegating to the shared
 * SeoulHDDistrictBuilder (miter/bevel twist-free roads + shared textures).
 */
export function buildYeongdeungpoHDDistrict(parentGroup, terrain, hdData, nightGlowMats = []) {
  return buildSeoulHDDistrict(parentGroup, terrain, hdData, nightGlowMats, {
    districtId: "yeongdeungpo",
    heroDefs: YEONGDEUNGPO_HERO_DEFS,
  });
}
