/**
 * Seoul Subway Line 2 (and Lines 1/5/9) Pure Deterministic Simulator Core
 * - Rich Seoul Metro metadata (43 Line 2 stations + Lines 1/5/9: English names, transfers, door sides, levels, exits)
 * - Korean Chosung (초성) station search (e.g. "ㄱㄴ" -> "222 강남", "ㅈㅅ" -> "215 잠실나루 · 216 잠실 · 217 잠실새내")
 * - 12-notch traction/braking physics (EB, B6..B1, N, P1..P4), Auto-Pilot, Stop-Assist, Comfort %, and Precision cm Docking Score
 * - Zero Three.js / DOM dependencies so Node unit tests verify every kinematic invariant directly.
 */

export const SUBWAY_M_PER_UNIT = 5.0;
/** Base visual pacing multiplier so 80 km/h real speed feels lively across 4600m (23km) Seoul. */
export const SUBWAY_SIM_PACE = 1.65;

export const SPEED_MULTIPLIERS = [1, 2, 4];

export const NOTCH_ORDER = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4];
export const NOTCH_LABELS = {
  "-7": "EB",
  "-6": "B6",
  "-5": "B5",
  "-4": "B4",
  "-3": "B3",
  "-2": "B2",
  "-1": "B1",
  "0": "N",
  "1": "P1",
  "2": "P2",
  "3": "P3",
  "4": "P4",
};

export const TRANSFER_LINE_COLORS = {
  "1": { label: "1호선", color: "#0052A4" },
  "2": { label: "2호선", color: "#00A84D" },
  "3": { label: "3호선", color: "#EF7C1C" },
  "4": { label: "4호선", color: "#00A4E3" },
  "5": { label: "5호선", color: "#996CAC" },
  "6": { label: "6호선", color: "#CD7C2F" },
  "7": { label: "7호선", color: "#747F00" },
  "8": { label: "8호선", color: "#E6186C" },
  "9": { label: "9호선", color: "#BDB092" },
  "신분당": { label: "신분당", color: "#D4003B" },
  "수인분당": { label: "수인분당", color: "#F5A200" },
  "경의중앙": { label: "경의중앙", color: "#77C4A3" },
  "공항": { label: "공항철도", color: "#0090D2" },
  "신림": { label: "신림선", color: "#6789CA" },
  "우이신설": { label: "우이신설", color: "#B0CE18" },
  "GTX-A": { label: "GTX-A", color: "#9A6292" },
  "KTX": { label: "KTX", color: "#003B95" },
};

function _tf(...keys) {
  return keys
    .map((k) => {
      const info = TRANSFER_LINE_COLORS[k];
      return info ? { id: k, label: info.label, color: info.color } : null;
    })
    .filter(Boolean);
}

/**
 * Authentic Seoul Metro station metadata keyed by official station code.
 * Covers ALL 43 Line 2 Inner Circle stations + key Lines 1, 5, 9 stations.
 */
export const SEOUL_STATION_META = {
  // ---- Line 2 (201 ~ 243) ----
  "201": { en: "City Hall", transfers: _tf("1"), doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 12 },
  "202": { en: "Euljiro 1(il)-ga", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "203": { en: "Euljiro 3(sam)-ga", transfers: _tf("3"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 12 },
  "204": { en: "Euljiro 4(sa)-ga", transfers: _tf("5"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 10 },
  "205": { en: "Dongdaemun History & Culture Park", transfers: _tf("4", "5"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 14 },
  "206": { en: "Sindang", transfers: _tf("6"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 12 },
  "207": { en: "Sangwangsimni", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 6 },
  "208": { en: "Wangsimni", transfers: _tf("5", "수인분당", "경의중앙"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 13 },
  "209": { en: "Hanyang Univ.", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 2F", exits: 4 },
  "210": { en: "Ttukseom", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 2F", exits: 8 },
  "211": { en: "Seongsu", transfers: [], doorSide: "left", platformType: "쌍섬식", level: "고가 3F", exits: 4 },
  "212": { en: "Konkuk Univ.", transfers: _tf("7"), doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 6 },
  "213": { en: "Guui", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 4 },
  "214": { en: "Gangbyeon", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 2F", exits: 4 },
  "215": { en: "Jamsillaru", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 2F", exits: 4 },
  "216": { en: "Jamsil", transfers: _tf("8"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 11 },
  "217": { en: "Jamsilsaenae", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "218": { en: "Sports Complex", transfers: _tf("9"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 9 },
  "219": { en: "Samseong", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 8 },
  "220": { en: "Seolleung", transfers: _tf("수인분당"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 10 },
  "221": { en: "Yeoksam", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "222": { en: "Gangnam", transfers: _tf("신분당"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 12 },
  "223": { en: "Seoul Nat'l Univ. of Education", transfers: _tf("3"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 14 },
  "224": { en: "Seocho", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "225": { en: "Bangbae", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 4 },
  "226": { en: "Sadang", transfers: _tf("4"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 14 },
  "227": { en: "Nakseongdae", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "228": { en: "Seoul Nat'l Univ.", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 8 },
  "229": { en: "Bongcheon", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 6 },
  "230": { en: "Sillim", transfers: _tf("신림"), doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 8 },
  "231": { en: "Sindaebang", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 4 },
  "232": { en: "Guro Digital Complex", transfers: [], doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 6 },
  "233": { en: "Daerim", transfers: _tf("7"), doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 12 },
  "234": { en: "Sindorim", transfers: _tf("1"), doorSide: "left", platformType: "쌍섬식", level: "지하 B2", exits: 6 },
  "235": { en: "Mullae", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 7 },
  "236": { en: "Yeongdeungpo-gu Office", transfers: _tf("5"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 7 },
  "237": { en: "Dangsan", transfers: _tf("9"), doorSide: "right", platformType: "상대식", level: "고가 3F", exits: 13 },
  "238": { en: "Hapjeong", transfers: _tf("6"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 10 },
  "239": { en: "Hongik Univ.", transfers: _tf("공항", "경의중앙"), doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 9 },
  "240": { en: "Sinchon", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "241": { en: "Ewha Womans Univ.", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 6 },
  "242": { en: "Ahyeon", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 4 },
  "243": { en: "Chungjeongno", transfers: _tf("5"), doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 10 },

  // ---- Line 1 ----
  "140": { en: "Sindorim", transfers: _tf("2"), doorSide: "left", platformType: "섬식", level: "지상 1F", exits: 6 },
  "139": { en: "Yeongdeungpo", transfers: _tf("KTX"), doorSide: "left", platformType: "섬식", level: "지상 1F", exits: 6 },
  "138": { en: "Singil", transfers: _tf("5"), doorSide: "right", platformType: "상대식", level: "지상 1F", exits: 3 },
  "137": { en: "Daebang", transfers: _tf("신림"), doorSide: "right", platformType: "상대식", level: "지상 1F", exits: 7 },
  "136": { en: "Noryangjin", transfers: _tf("9"), doorSide: "left", platformType: "섬식", level: "지상 1F", exits: 9 },
  "135": { en: "Yongsan", transfers: _tf("경의중앙", "KTX"), doorSide: "left", platformType: "섬식", level: "고가 2F", exits: 3 },
  "133": { en: "Seoul Station", transfers: _tf("4", "공항", "GTX-A", "KTX"), doorSide: "left", platformType: "섬식", level: "지하 B2", exits: 15 },
  "132": { en: "City Hall", transfers: _tf("2"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 12 },
  "131": { en: "Jonggak", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 6 },
  "130": { en: "Jongno 3(sam)-ga", transfers: _tf("3", "5"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 15 },
  "129": { en: "Jongno 5(o)-ga", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 8 },
  "128": { en: "Dongdaemun", transfers: _tf("4"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 10 },
  "126": { en: "Sinseol-dong", transfers: _tf("2", "우이신설"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 12 },

  // ---- Line 5 ----
  "523": { en: "Yeongdeungpo-gu Office", transfers: _tf("2"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 7 },
  "524": { en: "Yeongdeungpo Market", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 4 },
  "525": { en: "Singil", transfers: _tf("1"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 3 },
  "526": { en: "Yeouido", transfers: _tf("9"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 6 },
  "527": { en: "Yeouinaru", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B4", exits: 4 },
  "528": { en: "Mapo", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 4 },
  "529": { en: "Gongdeok", transfers: _tf("6", "공항", "경의중앙"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 10 },
  "533": { en: "Gwanghwamun", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 9 },
  "534": { en: "Jongno 3(sam)-ga", transfers: _tf("1", "3"), doorSide: "left", platformType: "섬식", level: "지하 B4", exits: 15 },
  "535": { en: "Euljiro 4(sa)-ga", transfers: _tf("2"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 10 },
  "536": { en: "DDP", transfers: _tf("2", "4"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 14 },
  "540": { en: "Wangsimni", transfers: _tf("2", "수인분당", "경의중앙"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 13 },

  // ---- Line 9 ----
  "913": { en: "Dangsan", transfers: _tf("2"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 13 },
  "914": { en: "National Assembly", transfers: [], doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 6 },
  "915": { en: "Yeouido", transfers: _tf("5"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 6 },
  "916": { en: "Saetgang", transfers: _tf("신림"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 4 },
  "917": { en: "Noryangjin", transfers: _tf("1"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 9 },
  "920": { en: "Dongjak", transfers: _tf("4"), doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 9 },
  "923": { en: "Express Bus Terminal", transfers: _tf("3", "7"), doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 9 },
  "925": { en: "Sinnonhyeon", transfers: _tf("신분당"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 9 },
  "929": { en: "Bongeunsa (COEX)", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B3", exits: 7 },
  "930": { en: "Sports Complex", transfers: _tf("2"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 9 },
  "933": { en: "Seokchon", transfers: _tf("8"), doorSide: "left", platformType: "섬식", level: "지하 B3", exits: 8 },
};

export function getStationMeta(stn) {
  if (!stn) {
    return { en: "Seoul", transfers: [], doorSide: "right", platformType: "상대식", level: "지하 B2", exits: 4 };
  }
  const code = String(stn.code || "");
  const base = SEOUL_STATION_META[code];
  if (base) return base;
  return {
    en: stn.en || stn.name || "Station",
    transfers: [],
    doorSide: "right",
    platformType: "상대식",
    level: stn.elevated ? "고가 2F" : "지하 B2",
    exits: 4,
  };
}

/** Curated scenic quick-jump routes inspired by Seoul Line 2 iconic corridors. */
export const SCENIC_JUMP_PRESETS = [
  {
    id: "jamsil-bridge",
    title: "잠실철교 · 한강 횡단",
    subtitle: "강변(214) → 잠실철교 → 잠실나루(215) · 롯데월드타워 정면",
    lineId: "subway-line-2",
    stationCode: "214",
    dir: 1,
    badge: "대표 구간",
  },
  {
    id: "jamsil-portal",
    title: "잠실 지하 진입부",
    subtitle: "잠실나루(215) → 터널 진입 → 잠실(216) 8호선 환승",
    lineId: "subway-line-2",
    stationCode: "215",
    dir: 1,
    badge: "지하 전환",
  },
  {
    id: "dangsan-bridge",
    title: "당산철교 · 서부 한강",
    subtitle: "당산(237) → 에메랄드 트러스교 → 합정(238) · 홍대",
    lineId: "subway-line-2",
    stationCode: "237",
    dir: 1,
    badge: "철교 뷰",
  },
  {
    id: "seongsu-viaduct",
    title: "성수 · 건대 고가 구간",
    subtitle: "성수(211) → 건대입구(212) → 구의(213) 도심 고가",
    lineId: "subway-line-2",
    stationCode: "211",
    dir: 1,
    badge: "도심 고가",
  },
  {
    id: "gangnam-teheran",
    title: "강남 · 테헤란로 순환",
    subtitle: "삼성(219) → 선릉(220) → 역삼(221) → 강남(222)",
    lineId: "subway-line-2",
    stationCode: "219",
    dir: 1,
    badge: "강남 지하",
  },
  {
    id: "hangang-rail-l1",
    title: "1호선 한강철교 트러스",
    subtitle: "노량진(136) → 한강철교 → 용산(135) · 서울역",
    lineId: "subway-line-1",
    stationCode: "136",
    dir: 1,
    badge: "1호선",
  },
];

// =========================================================================
// Korean Chosung (초성) Search Matcher ("ㄱㄴ" -> "222 강남")
// =========================================================================
const HANGUL_CHOSUNG = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ",
  "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];
const CHOSUNG_SET = new Set(HANGUL_CHOSUNG);

export function extractChosung(text = "") {
  const s = String(text || "");
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += HANGUL_CHOSUNG[Math.floor((code - 0xac00) / 588)];
    } else if (CHOSUNG_SET.has(s[i])) {
      out += s[i];
    }
  }
  return out;
}

export function isChosungQuery(query = "") {
  const q = String(query || "").replace(/\s+/g, "");
  if (!q) return false;
  for (let i = 0; i < q.length; i++) {
    if (!CHOSUNG_SET.has(q[i])) return false;
  }
  return true;
}

/**
 * Search Seoul stations by Hangul name, Korean chosung ("ㄱㄴ", "ㅈㅅ", "ㅎㄷ"),
 * station code ("222"), or English name ("gangnam").
 */
export function searchSeoulStations(query, stations = []) {
  const raw = String(query || "").trim();
  const list = Array.isArray(stations) ? stations : [];
  if (!raw) return list;

  const qLower = raw.toLowerCase();
  const qCompact = raw.replace(/\s+/g, "");
  const pureChosung = isChosungQuery(qCompact);
  const scored = [];

  for (const stn of list) {
    const name = String(stn.name || "");
    const code = String(stn.code || "");
    const meta = getStationMeta(stn);
    const en = String(meta.en || "").toLowerCase();
    const cho = extractChosung(name);

    let rank = 999;
    if (code === qCompact) rank = 0;
    else if (name === qCompact) rank = 1;
    else if (name.startsWith(qCompact)) rank = 2;
    else if (pureChosung && cho.startsWith(qCompact)) rank = 3;
    else if (code.startsWith(qCompact)) rank = 4;
    else if (name.includes(qCompact)) rank = 5;
    else if (pureChosung && cho.includes(qCompact)) rank = 6;
    else if (en.startsWith(qLower)) rank = 7;
    else if (en.includes(qLower)) rank = 8;

    if (rank < 999) {
      scored.push({ stn, rank });
    }
  }

  scored.sort((a, b) => a.rank - b.rank || String(a.stn.code || "").localeCompare(String(b.stn.code || "")));
  return scored.map((item) => item.stn);
}

// =========================================================================
// Precision Formatting & 5-Station Route Window
// =========================================================================
export function formatDistancePrecision(signedDistM) {
  const safe = Number.isFinite(signedDistM) ? signedDistM : 0;
  const absM = Math.abs(safe);
  if (absM < 10.0) {
    const cm = Math.round(safe * 100);
    if (cm === 0) return { text: "0 cm", unit: "cm", cm: 0, isPrecision: true };
    // Negative = short of mark (전), Positive = past mark (초과) — matching reference display
    const sign = cm > 0 ? "+" : "−";
    return { text: `${sign}${Math.abs(cm)} cm`, unit: "cm", cm, isPrecision: true };
  }
  const m = Math.round(absM);
  return { text: `${m.toLocaleString("ko-KR")} m`, unit: "m", cm: Math.round(safe * 100), isPrecision: false };
}

export function formatClockHMS(totalSec) {
  const sec = ((Math.floor(Number(totalSec) || 0) % 86400) + 86400) % 86400;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatScheduleDelta(deltaSec) {
  const d = Math.round(Number(deltaSec) || 0);
  if (Math.abs(d) <= 12) return { text: "정시", state: "ontime" };
  if (d > 12) {
    const m = Math.floor(d / 60);
    const s = d % 60;
    return { text: `${m}:${String(s).padStart(2, "0")} 남음`, state: "early" };
  }
  const late = Math.abs(d);
  const m = Math.floor(late / 60);
  const s = late % 60;
  return { text: `+${m}:${String(s).padStart(2, "0")} 지연`, state: "late" };
}

/**
 * Builds a 5-station rolling route strip window:
 * [prevStation, nextStation, next+1, next+2, next+3] along travel direction `dir`.
 */
export function buildRouteStripWindow(stationStops, nextStation, dir = 1, closed = true, count = 5) {
  const stops = Array.isArray(stationStops) ? stationStops : [];
  if (!stops.length) return { nodes: [], activeIndex: 0 };
  let nextIdx = nextStation ? stops.findIndex((s) => s.id === nextStation.id) : 0;
  if (nextIdx < 0) nextIdx = 0;

  const step = dir >= 0 ? 1 : -1;
  const n = stops.length;
  const nodes = [];
  const startOffset = -1;

  for (let i = 0; i < count; i++) {
    const rawIdx = nextIdx + (startOffset + i) * step;
    let idx = rawIdx;
    if (closed) {
      idx = ((rawIdx % n) + n) % n;
    } else {
      idx = Math.max(0, Math.min(n - 1, rawIdx));
      if (i > 0 && idx === nodes[nodes.length - 1]?.idx) continue;
    }
    const stn = stops[idx];
    nodes.push({
      idx,
      id: stn.id,
      code: stn.code,
      name: stn.name,
      elevated: Boolean(stn.elevated),
      isDone: i === 0,
      isNext: i === 1,
    });
  }
  return { nodes, activeIndex: Math.min(1, nodes.length - 1) };
}

// =========================================================================
// Track Zone, Speed Limit & Docking Score Calculation
// =========================================================================
export function resolveTrackZone(frame, nextStation, distM = 999, lineId = "subway-line-2") {
  const pos = frame?.pos || { x: 0, y: 0, z: 0 };
  const y = Number(pos.y) || 0;
  let zoneName = "도심 구간";
  let speedLimitKmh = 80;

  if (y > 7.0) {
    if (lineId === "subway-line-1") zoneName = "한강철교";
    else if (pos.x > 1200) zoneName = "잠실철교";
    else if (pos.x < -1200) zoneName = "당산철교";
    else zoneName = "한강 철교";
    speedLimitKmh = 70;
  } else if (y > 1.2) {
    zoneName = `${nextStation?.name || "성수"} 고가 구간`;
    speedLimitKmh = 75;
  } else if (y >= -1.2) {
    zoneName = `${nextStation?.name || "서울"} 지하 진입부`;
    speedLimitKmh = 65;
  } else {
    zoneName = `${nextStation?.name || "도심"} 지하 구간`;
    speedLimitKmh = 80;
  }

  if (Number.isFinite(distM) && distM < 160 && distM > -15) {
    speedLimitKmh = Math.min(speedLimitKmh, 55);
  }
  return { zoneName, speedLimitKmh };
}

export function computeDockingScore({ errorCm = 0, comfort = 100, deltaSec = 0 }) {
  const absCm = Math.abs(Number(errorCm) || 0);
  const stopScore = absCm <= 15
    ? 100
    : Math.max(0, Math.round(100 - ((absCm - 15) / 785) * 100));
  const comfortScore = Math.max(0, Math.min(100, Math.round(Number(comfort) || 0)));
  const absDelta = Math.abs(Number(deltaSec) || 0);
  const punctualityScore = absDelta <= 12
    ? 100
    : Math.max(20, Math.round(100 - ((absDelta - 12) / 90) * 80));
  const totalScore = Math.round(stopScore * 0.45 + comfortScore * 0.30 + punctualityScore * 0.25);
  const grade = totalScore >= 92 ? "S" : totalScore >= 82 ? "A" : totalScore >= 70 ? "B" : "C";
  return { stopScore, comfortScore, punctualityScore, totalScore, grade };
}

// =========================================================================
// 12-Notch Train Driving State Machine & Physics (Pure Deterministic)
// =========================================================================
export function createPlayerTrainControl({
  autoPilot = true,
  stopAssist = true,
  simClockSec = 19 * 3600, // 19:00:00 atmospheric evening rush start
} = {}) {
  return {
    autoPilot: Boolean(autoPilot),
    stopAssist: Boolean(stopAssist),
    speedMult: 1,
    notch: 0, // -7 (EB), -6..-1 (B6..B1), 0 (N), 1..4 (P1..P4)
    speedKmh: 0,
    prevAccelKmhS: 0,
    comfort: 100,
    comfortReason: "",
    comfortReasonTimer: 0,
    doorsOpen: false,
    doorTargetOpen: false,
    doorProgress: 0, // 0 = closed, 1 = open
    dockedStationId: null,
    dockedPhase: "running", // running | approaching | docked_closed | docked_open | departing
    dwellTimer: 0,
    lastScoredStationId: null,
    lastDockingSummary: null,
    simClockSec,
    scheduledArrivalSec: simClockSec + 75,
    segmentTotalM: 1200,
    records: [],
    totalPoints: 0,
    streak: 0,
    bestStreak: 0,
    wiperOn: false,
    wiperPhase: 0,
    ttsEnabled: false,
    approachingAnnouncedId: null,
  };
}

/**
 * Pure deterministic physics step for the player-operated subway train.
 * @param {object} ctrl - state from createPlayerTrainControl()
 * @param {object} ctx - { distToNextU, prevStationDistU, speedLimitKmh, nextStation, closed, isRaining }
 * @param {number} rawDt - frame delta in seconds
 * @returns {{ deltaSUnits: number, events: Array<object> }}
 */
export function stepPlayerTrainKinematics(ctrl, ctx, rawDt) {
  const baseDt = Math.max(0.001, Math.min(0.05, Number(rawDt) || 0.016));
  const dt = baseDt * (ctrl.speedMult || 1);
  const events = [];

  ctrl.simClockSec += dt;
  if (ctrl.comfortReasonTimer > 0) {
    ctrl.comfortReasonTimer = Math.max(0, ctrl.comfortReasonTimer - baseDt);
    if (ctrl.comfortReasonTimer <= 0) ctrl.comfortReason = "";
  }
  if (ctrl.wiperOn || ctx.isRaining) {
    ctrl.wiperPhase = (ctrl.wiperPhase + baseDt * 2.8) % (Math.PI * 2);
  }

  const distM = (Number(ctx.distToNextU) || 0) * SUBWAY_M_PER_UNIT;
  const speedLimit = Math.max(35, Number(ctx.speedLimitKmh) || 75);
  const nextStn = ctx.nextStation || null;

  // Trigger approaching announcement once at <= 260m
  if (nextStn && distM > 20 && distM <= 260 && ctrl.approachingAnnouncedId !== nextStn.id && ctrl.speedKmh > 6) {
    ctrl.approachingAnnouncedId = nextStn.id;
    events.push({ type: "approaching", station: nextStn, distM });
  }

  // Smooth door open/close actuator
  const prevDoorProg = ctrl.doorProgress;
  const targetDoor = ctrl.doorTargetOpen ? 1 : 0;
  const doorRate = 1.15;
  if (ctrl.doorProgress < targetDoor) {
    ctrl.doorProgress = Math.min(1, ctrl.doorProgress + baseDt * doorRate);
  } else if (ctrl.doorProgress > targetDoor) {
    ctrl.doorProgress = Math.max(0, ctrl.doorProgress - baseDt * doorRate);
  }
  ctrl.doorsOpen = ctrl.doorProgress > 0.06;
  if (prevDoorProg <= 0.02 && ctrl.doorProgress > 0.02) {
    events.push({ type: "doors_opening", station: nextStn });
  } else if (prevDoorProg >= 0.98 && ctrl.doorProgress < 0.98) {
    events.push({ type: "doors_closing", station: nextStn });
  }

  // Auto-Pilot decision engine (smooth cruise + exact cm braking + door cycle!)
  if (ctrl.autoPilot) {
    if (ctrl.dockedPhase === "docked_open" || ctrl.dockedPhase === "docked_closed") {
      ctrl.notch = -2;
      ctrl.speedKmh = 0;
      ctrl.dwellTimer = Math.max(0, ctrl.dwellTimer - dt);
      if (ctrl.dockedPhase === "docked_closed" && ctrl.dwellTimer > 1.2) {
        ctrl.doorTargetOpen = true;
        ctrl.dockedPhase = "docked_open";
      } else if (ctrl.dockedPhase === "docked_open" && ctrl.dwellTimer <= 1.2) {
        ctrl.doorTargetOpen = false;
        ctrl.dockedPhase = "departing";
      }
    } else if (ctrl.dockedPhase === "departing") {
      ctrl.notch = 0;
      if (ctrl.doorProgress <= 0.02) {
        ctrl.dockedPhase = "running";
        ctrl.dockedStationId = null;
        events.push({ type: "departed", station: nextStn });
      }
    } else {
      // Running / approaching target station
      const safeDistM = Math.max(0, distM);
      // Braking envelope: v^2 = 2 * a * d (in m/s -> km/h), tuned for smooth gentle stop at 0.00m
      const brakeDecelMs2 = 0.78;
      const vStopKmh = Math.sqrt(2 * brakeDecelMs2 * Math.max(0, safeDistM)) * 3.6;
      const desiredKmh = Math.min(speedLimit - 3, vStopKmh);

      if (safeDistM < 0.35 && ctrl.speedKmh < 5.5) {
        ctrl.speedKmh = 0;
        ctrl.notch = -2;
      } else if (ctrl.speedKmh > desiredKmh + 5.5) {
        const excess = ctrl.speedKmh - desiredKmh;
        ctrl.notch = excess > 22 ? -5 : excess > 13 ? -4 : excess > 7 ? -3 : -2;
      } else if (ctrl.speedKmh > desiredKmh + 1.2) {
        ctrl.notch = -1;
      } else if (ctrl.speedKmh < desiredKmh - 8 && safeDistM > 32) {
        const deficit = desiredKmh - ctrl.speedKmh;
        ctrl.notch = deficit > 34 ? 4 : deficit > 20 ? 3 : deficit > 10 ? 2 : 1;
      } else if (ctrl.speedKmh < desiredKmh - 1.5 && safeDistM > 1.0) {
        ctrl.notch = 1;
      } else {
        ctrl.notch = 0;
      }
    }
  } else {
    // Manual driving: clear dockedPhase once doors close and traction applied
    if (ctrl.dockedPhase !== "running" && !ctrl.doorsOpen && ctrl.notch > 0) {
      ctrl.dockedPhase = "running";
      ctrl.dockedStationId = null;
      events.push({ type: "departed", station: nextStn });
    }
    // Gentle stop-assist near platform (prevents sudden overshoot while keeping manual control)
    if (ctrl.stopAssist && ctrl.notch <= 0 && distM > 0 && distM < 32 && ctrl.speedKmh > 1) {
      const targetKmh = Math.sqrt(2 * 0.85 * distM) * 3.6;
      if (ctrl.speedKmh > targetKmh + 4 && ctrl.notch === 0) {
        ctrl.notch = -2;
      }
    }
  }

  // Door safety interlock: cannot accelerate while doors are open
  let effectiveNotch = ctrl.notch;
  if (ctrl.doorsOpen && effectiveNotch > 0) {
    effectiveNotch = 0;
  }

  // Compute longitudinal acceleration (km/h per second)
  let accelKmhS = 0;
  if (effectiveNotch > 0) {
    // Realistic Seoul Metro 2000-series VVVF traction (~3.0 km/h/s at P4, tapering slightly above 65 km/h)
    const highSpdTaper = ctrl.speedKmh > 65 ? Math.max(0.45, 1 - (ctrl.speedKmh - 65) / 65) : 1.0;
    accelKmhS = effectiveNotch * 0.86 * highSpdTaper;
  } else if (effectiveNotch < 0) {
    // Service brake B1..B6 (~0.62 to 3.72 km/h/s), EB = 5.4 km/h/s
    accelKmhS = effectiveNotch === -7 ? -5.4 : effectiveNotch * 0.64;
  } else {
    // Gentle rolling & aerodynamic coasting drag
    accelKmhS = ctrl.speedKmh > 0.2 ? -(0.09 + ctrl.speedKmh * 0.0024) : 0;
  }

  // Comfort & jerk evaluation
  const jerk = Math.abs(accelKmhS - ctrl.prevAccelKmhS) / Math.max(0.016, baseDt);
  ctrl.prevAccelKmhS = accelKmhS;
  if (effectiveNotch === -7 && ctrl.speedKmh > 4) {
    ctrl.comfort = Math.max(0, ctrl.comfort - baseDt * 18);
    ctrl.comfortReason = "비상제동";
    ctrl.comfortReasonTimer = 1.6;
  } else if (ctrl.speedKmh > speedLimit + 4) {
    ctrl.comfort = Math.max(0, ctrl.comfort - baseDt * 5.5);
    ctrl.comfortReason = "과속";
    ctrl.comfortReasonTimer = 1.2;
  } else if (!ctrl.autoPilot && jerk > 26 && ctrl.speedKmh > 5) {
    const drop = Math.min(4.5, (jerk - 26) * 0.12);
    ctrl.comfort = Math.max(0, ctrl.comfort - drop);
    ctrl.comfortReason = accelKmhS > 0 ? "급가속" : "급제동";
    ctrl.comfortReasonTimer = 1.3;
  } else if (ctrl.speedKmh > 4) {
    ctrl.comfort = Math.min(100, ctrl.comfort + baseDt * 1.4);
  }

  // Integrate velocity
  const prevSpeed = ctrl.speedKmh;
  ctrl.speedKmh = Math.max(0, Math.min(105, ctrl.speedKmh + accelKmhS * dt));
  if (effectiveNotch < 0 && ctrl.speedKmh < 0.25) {
    ctrl.speedKmh = 0;
  }
  if (prevSpeed > 1.5 && ctrl.speedKmh === 0) {
    events.push({ type: "stopped", station: nextStn });
  }

  // Convert km/h to world track displacement units
  const distTraveledM = (ctrl.speedKmh / 3.6) * dt * SUBWAY_SIM_PACE;
  let deltaSUnits = distTraveledM / SUBWAY_M_PER_UNIT;

  // Prevent Auto-Pilot creeping past 0cm during final decel frame
  if (ctrl.autoPilot && ctrl.dockedPhase === "running" && distM > 0 && distM <= 1.2 && distTraveledM >= distM) {
    // Natural tiny human-like precision variance (-4cm .. +6cm)
    const tinyJitterM = ((Math.sin(ctrl.simClockSec * 1.7) * 0.05));
    deltaSUnits = Math.max(0, (distM + tinyJitterM) / SUBWAY_M_PER_UNIT);
    ctrl.speedKmh = 0;
  }

  // Station Docking Detection (stopped within +-35m of station stop target)
  const postDistM = distM - deltaSUnits * SUBWAY_M_PER_UNIT;
  const signedErrorM = -postDistM; // negative = short (전), positive = past (초과)
  if (
    nextStn &&
    ctrl.speedKmh < 0.2 &&
    Math.abs(signedErrorM) <= 35 &&
    ctrl.lastScoredStationId !== nextStn.id &&
    ctrl.dockedPhase === "running"
  ) {
    const errorCm = Math.round(signedErrorM * 100);
    const deltaSec = Math.round(ctrl.scheduledArrivalSec - ctrl.simClockSec);
    const scoreObj = computeDockingScore({ errorCm, comfort: ctrl.comfort, deltaSec });
    const rec = {
      code: nextStn.code,
      name: nextStn.name,
      errorCm,
      comfort: scoreObj.comfortScore,
      deltaSec,
      scheduledText: formatClockHMS(ctrl.scheduledArrivalSec),
      score: scoreObj.totalScore,
      stopScore: scoreObj.stopScore,
      punctualityScore: scoreObj.punctualityScore,
      grade: scoreObj.grade,
      mode: ctrl.autoPilot ? "자동 운전" : "직접 운전",
    };
    ctrl.records.unshift(rec);
    if (ctrl.records.length > 30) ctrl.records.pop();
    ctrl.totalPoints += rec.score;
    if (rec.score >= 85) {
      ctrl.streak++;
      if (ctrl.streak > ctrl.bestStreak) ctrl.bestStreak = ctrl.streak;
    } else {
      ctrl.streak = 0;
    }
    ctrl.lastScoredStationId = nextStn.id;
    ctrl.lastDockingSummary = rec;
    ctrl.dockedStationId = nextStn.id;
    ctrl.dockedPhase = "docked_closed";
    ctrl.dwellTimer = 5.2;
    ctrl.comfort = Math.min(100, ctrl.comfort + 6);
    if (ctrl.autoPilot) {
      ctrl.doorTargetOpen = true;
      ctrl.dockedPhase = "docked_open";
    }
    events.push({ type: "docked", station: nextStn, record: rec });
  } else if (nextStn && distM > 65 && ctrl.lastScoredStationId === nextStn.id) {
    ctrl.lastScoredStationId = null;
  }

  return { deltaSUnits, events, signedErrorM: -postDistM };
}
