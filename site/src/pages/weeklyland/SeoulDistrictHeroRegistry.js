/**
 * 위클리 서울 3D — 전 권역(17개 HD 디스트릭트) Blender 5.3 히어로 .glb 레지스트리 SSOT
 * - 영등포(YeongdeungpoHDBuilder) 패턴을 종로·강남·잠실·성수·남산·반포 전역으로 확장
 * - 각 히어로 에셋은 minY = 0 접지, 임베디드 텍스처, < 90KB 사양을 준수
 */

export const HERO_DEFS_BY_DISTRICT = {
  jongno_bukchon_cheongwadae: [
    {
      id: "hero-cheongwadae",
      url: "models/landmarks/cheongwadae_main.glb",
      x: -445.0,
      z: -1345.3,
      rotY: 0,
      label: "청와대 본관 · 녹지원",
      info: "북악산을 등지고 15만 장의 청기와 팔작지붕을 얹은 대한민국 대표 근현대 건축 유산 청와대 본관!",
      radius: 30,
      colliderBox: { w: 26, d: 14, h: 12, rotY: 0 },
    },
  ],
  jongno_gwanghwamun: [
    {
      id: "hero-ddp-complex",
      url: "models/landmarks/ddp_complex.glb",
      x: 167.7,
      z: -899.1,
      rotY: -0.18,
      label: "DDP 동대문디자인플라자 · LED 장미정원",
      info: "자하 하디드 설계 비정형 알루미늄 곡면 쉘과 어울림광장, 야간 LED 장미정원이 빛나는 DDP!",
      radius: 28,
      colliderBox: { w: 28, d: 16, h: 9, rotY: -0.18 },
    },
    {
      id: "hero-myeongdong-cathedral",
      url: "models/landmarks/myeongdong_cathedral.glb",
      x: -224.2,
      z: -828.1,
      rotY: 0.12,
      label: "명동성당 (고딕 적벽돌 첨탑)",
      info: "1898년 완공된 대한민국 최초의 고딕 양식 본당! 적벽돌 라틴십자형 본당과 45m 종탑 첨탑이 명동을 수놓습니다.",
      radius: 22,
      colliderBox: { w: 14, d: 22, h: 18, rotY: 0.12 },
    },
    {
      id: "hero-deoksugung-seokjojeon",
      url: "models/landmarks/deoksugung_seokjojeon.glb",
      x: -442.0,
      z: -883.6,
      rotY: 0,
      label: "덕수궁 대한문 · 석조전",
      info: "대한제국 근대화의 상징 신고전주의 석조전(이오니아 열주)과 정원 분수대!",
      radius: 22,
      colliderBox: { w: 18, d: 11, h: 9, rotY: 0 },
    },
  ],
  yongsan_namsan: [
    {
      id: "hero-namsan-plaza",
      url: "models/landmarks/namsan_plaza_complex.glb",
      x: -208.4,
      z: -559.4,
      rotY: 0,
      label: "남산 정상 광장 · 사랑의 자물쇠 · 봉수대",
      info: "N서울타워 8각 데크 광장, 알록달록 사랑의 자물쇠 전망 펜스, 남산 케이블카 상부승강장이 어우러진 서울 360도 파노라마!",
      radius: 26,
      colliderBox: null,
    },
    {
      id: "hero-national-museum",
      url: "models/landmarks/national_museum_kr.glb",
      x: -347.8,
      z: 32.0,
      rotY: 0,
      label: "국립중앙박물관 · 열린마당 · 거울못",
      info: "중앙 열린마당 사이로 남산 N서울타워가 액자처럼 담기는 대한민국 대표 국립중앙박물관!",
      radius: 32,
      colliderBox: { w: 42, d: 14, h: 11, rotY: 0 },
    },
  ],
  banpo_seocho_express: [
    {
      id: "hero-sebit-island",
      url: "models/landmarks/sebit_island.glb",
      x: -112.0,
      z: 316.0,
      rotY: 0.14,
      label: "반포 세빛섬 (가빛·채빛·솔빛·예빛섬)",
      info: "한강 위에 피어난 3송이 연꽃 형상 수상 복합문화공간 세빛섬과 미디어아트 야외 스크린!",
      radius: 28,
      colliderBox: null,
    },
  ],
  gangnam_yeoksam: [
    {
      id: "hero-gangnam-kyobo",
      url: "models/landmarks/gangnam_kyobo_tower.glb",
      x: 424.0,
      z: 486.0,
      rotY: -0.22,
      label: "신논현 교보타워 (마리오 보타)",
      info: "세계적 건축가 마리오 보타가 설계한 적벽돌 트윈타워와 공중 브릿지! 강남대로 북단의 상징입니다.",
      radius: 22,
      colliderBox: { w: 16, d: 14, h: 24, rotY: -0.22 },
    },
  ],
  gangnam_apgujeong_cheongdam: [
    {
      id: "hero-apgujeong-galleria",
      url: "models/landmarks/apgujeong_galleria.glb",
      x: 709.8,
      z: 18.0,
      rotY: -0.18,
      label: "압구정 갤러리아 명품관 (미디어 파사드)",
      info: "4,330개 유리 디스크가 밤마다 다채로운 색채로 일렁이는 압구정 로데오 랜드마크!",
      radius: 24,
      colliderBox: { w: 22, d: 15, h: 11, rotY: -0.18 },
    },
  ],
  yangjae_dogok_arts: [
    {
      id: "hero-sac-opera",
      url: "models/landmarks/sac_opera_house.glb",
      x: 208.4,
      z: 1054.5,
      rotY: 0,
      label: "예술의전당 오페라하우스 · 세계음악분수",
      info: "한국 전통 갓을 형상화한 우면산 자락의 오페라극장과 클래식 세계음악분수!",
      radius: 28,
      colliderBox: { w: 22, d: 22, h: 14, rotY: 0 },
    },
  ],
  coex_jamsil: [
    {
      id: "hero-jamsil-baseball",
      url: "models/landmarks/jamsil_baseball_stadium.glb",
      x: 1269.5,
      z: 306.4,
      rotY: 0.45,
      label: "잠실야구장 (서울종합운동장)",
      info: "대한민국 프로야구의 성지 잠실야구장! 외야 녹색 펜스, 전광판, 6기 조명탑을 실측 비율로 재현했습니다.",
      radius: 30,
      colliderBox: { w: 30, d: 30, h: 9, rotY: 0.45 },
    },
    {
      id: "hero-magic-island-castle",
      url: "models/landmarks/magic_island_castle.glb",
      x: 1760.4,
      z: 388.5,
      rotY: 0,
      label: "롯데월드 매직아일랜드 · 매직캐슬",
      info: "석촌호수 서호 한가운데 우뚝 선 동화 속 푸른 첨탑 성 매직캐슬과 야간 프로젝션 조명!",
      radius: 24,
      colliderBox: null,
    },
  ],
  seongsu_konkuk: [
    {
      id: "hero-seongsu-dior-daelim",
      url: "models/landmarks/seongsu_dior_daelim.glb",
      x: 962.3,
      z: -397.4,
      rotY: -0.32,
      label: "성수 연무장길 · 디올 성수 · 대림창고",
      info: "몽테뉴 30번가 유리궁전 콘셉트 컨셉스토어와 성수동 붉은벽돌 창고 갤러리가 공존하는 핫플레이스!",
      radius: 24,
      colliderBox: { w: 18, d: 14, h: 9, rotY: -0.32 },
    },
  ],
  seongsu_ttukseom_gangbyeon: [
    {
      id: "hero-ttukseom-jbug",
      url: "models/landmarks/ttukseom_jbug.glb",
      x: 1177.7,
      z: -106.6,
      rotY: 0.25,
      label: "뚝섬한강공원 자벌레 (서울생각마루)",
      info: "청담대교 북단 한강변을 따라 유려하게 뻗은 은빛 원통형 복합문화전망대 자벌레!",
      radius: 26,
      colliderBox: null,
    },
  ],
};

export function getHeroDefsForDistrict(districtId) {
  return HERO_DEFS_BY_DISTRICT[districtId] || [];
}

export const ALL_DISTRICT_HERO_DEFS = Object.values(HERO_DEFS_BY_DISTRICT).flat();
