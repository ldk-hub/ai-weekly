#!/usr/bin/env node
/**
 * Real-Geography 1:1 HD District Baker — All 9 Remaining Seoul Districts
 *
 * Uses OpenStreetMap API 0.6 map.json (ODbL, verified HTTP 200) with automatic
 * quadtree split on >50k node HTTP 400 responses, disk tile cache under
 * `.tmp/seoul_hd_osm_tiles/`, and polite pacing.
 *
 * Outputs: site/public/data/hd/<districtId>.json
 * (Yeongdeungpo keeps its existing authoritative site/public/data/yeongdeungpo_hd.json!)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SEOUL_HD_DISTRICTS,
  SEOUL_PROJECTION,
  SEOUL_BRIDGES,
  SEOUL_WATER_LEVEL,
  SEOUL_HILLS,
  installOSMLandmask,
  sampleSeoulRiverCarve,
  resolveSeoulBridgeSpans,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { isSegmentCoveredByMajorBridge } from "../../site/src/pages/weeklyland/SeoulRoadGeometry.js";
import { RALLY_CHECKPOINTS, TURBO_PAD_SPOTS, RALLY_START_POSE } from "../../site/src/pages/weeklyland/SeoulRallyEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const cacheDir = path.join(rootDir, ".tmp/seoul_hd_osm_tiles");
const outDir = path.join(rootDir, "site/public/data/hd");
const osmWorldPath = path.join(rootDir, "site/public/data/seoul_osm_world.json");

const osmWorld = JSON.parse(fs.readFileSync(osmWorldPath, "utf8"));
installOSMLandmask(osmWorld);

// Build exact terrain height sampler for water-bridge deduplication
const _res = 200;
const _size = 4600;
const _heights = new Float32Array((_res + 1) * (_res + 1));
for (let iz = 0; iz <= _res; iz++) {
  const wz = (iz / _res - 0.5) * _size;
  for (let ix = 0; ix <= _res; ix++) {
    const wx = (ix / _res - 0.5) * _size;
    let h = 0;
    for (const hill of SEOUL_HILLS) {
      const d = Math.hypot(wx - hill.x, wz - hill.z);
      if (d < hill.radius) {
        const k = Math.cos((d / hill.radius) * Math.PI * 0.5);
        h += hill.height * k * k;
      }
    }
    const rc = sampleSeoulRiverCarve(wx, wz);
    if (rc < 0) h = Math.min(0, h) + rc;
    _heights[iz * (_res + 1) + ix] = h;
  }
}
const getHeightAt = (x, z) => {
  const fx = Math.max(0, Math.min(1, (x + _size * 0.5) / _size)) * _res;
  const fz = Math.max(0, Math.min(1, (z + _size * 0.5) / _size)) * _res;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(_res, x0 + 1), z1 = Math.min(_res, z0 + 1);
  const tx = fx - x0, tz = fz - z0, s = _res + 1;
  const h0 = _heights[z0 * s + x0] * (1 - tx) + _heights[z0 * s + x1] * tx;
  const h1 = _heights[z1 * s + x0] * (1 - tx) + _heights[z1 * s + x1] * tx;
  return h0 * (1 - tz) + h1 * tz;
};
const resolvedBridges = resolveSeoulBridgeSpans(getHeightAt, SEOUL_WATER_LEVEL);

function project(lat, lon) {
  return [
    Math.round((lon - SEOUL_PROJECTION.originLon) * SEOUL_PROJECTION.mPerLon * SEOUL_PROJECTION.scale * 10) / 10,
    Math.round(-(lat - SEOUL_PROJECTION.originLat) * SEOUL_PROJECTION.mPerLat * SEOUL_PROJECTION.scale * 10) / 10,
  ];
}

function unproject(x, z) {
  const lon = x / (SEOUL_PROJECTION.mPerLon * SEOUL_PROJECTION.scale) + SEOUL_PROJECTION.originLon;
  const lat = -z / (SEOUL_PROJECTION.mPerLat * SEOUL_PROJECTION.scale) + SEOUL_PROJECTION.originLat;
  return [lat, lon];
}

// Handcrafted SeoulLandmarkEngine hero footprints + Rally & AI Pavilion clearances (prevent z-fighting & collisions!)
const HERO_ZONES = [
  // Jongno / Gwanghwamun / DDP
  { x: -406.1, z: -1189.9, r: 22 }, // 경복궁 근정전
  { x: -407.9, z: -1108.0, r: 18 }, // 광화문
  { x: -407.9, z: -1060.0, r: 24 }, // 세종대왕 동상 · 광화문광장
  { x: -408.0, z: -1018.0, r: 22 }, // 이순신 동상 · 광화문광장 남단
  { x: -370.0, z: -1010.0, r: 13 }, // 교보빌딩
  { x: -444.0, z: -1010.0, r: 13 }, // KT 광화문
  { x: -282.0, z: -962.0, r: 11 },  // 보신각
  { x: -278.0, z: -1012.0, r: 14 }, // 종로타워
  { x: 167.7, z: -1007.9, r: 16 },  // 흥인지문
  { x: 167.7, z: -899.1, r: 24 },   // DDP
  { x: -385.0, z: -836.0, r: 16 },  // 서울시청
  { x: -436.1, z: -752.6, r: 13 },  // 숭례문
  { x: -517.3, z: -637.1, r: 20 },  // 서울역
  { x: -348.0, z: -1052.0, r: 16 }, // 광화문 AI 파빌리온
  { x: -418.0, z: -845.0, r: 22 },  // 서울광장
  // Namsan / Yongsan / Hapjeong
  { x: -208.4, z: -559.4, r: 18 },  // N서울타워
  { x: -621.5, z: -86.6, r: 20 },   // 용산역 아이파크몰
  { x: -545.0, z: -240.0, r: 14 },  // 아모레퍼시픽
  { x: -1525.5, z: -550.6, r: 18 }, // 메세나폴리스
  // Yeouido / Noryangjin
  { x: -1447.9, z: -44.4, r: 24 },  // 국회의사당
  { x: -1469.0, z: 33.3, r: 15 },   // KBS
  { x: -1345.0, z: 5.0, r: 11 },    // IFC1
  { x: -1322.0, z: 14.0, r: 12 },   // IFC2
  { x: -1298.0, z: 22.0, r: 13 },   // IFC3
  { x: -1317.0, z: -14.0, r: 11 },  // 콘래드
  { x: -1257.2, z: 8.9, r: 15 },    // 파크원1
  { x: -1242.0, z: 34.0, r: 13 },   // 파크원2
  { x: -1264.0, z: 52.0, r: 17 },   // 더현대 서울
  { x: -1412.5, z: 88.8, r: 12 },   // FKI
  { x: -1244.0, z: -51.1, r: 11 },  // LG트윈타워1
  { x: -1222.0, z: -51.1, r: 11 },  // LG트윈타워2
  { x: -1054.1, z: 139.9, r: 18 },  // 63스퀘어
  { x: -1355.0, z: 32.0, r: 18 },   // 여의도 AI 파빌리온
  { x: -1100.0, z: 248.6, r: 24 },  // 노량진 수산시장
  { x: -895.2, z: 299.7, r: 12 },   // 사육신공원 정자
  // Gangnam / COEX / Jamsil
  { x: 436.1, z: 623.8, r: 12 },    // 강남 GT타워
  { x: 454.0, z: 658.0, r: 11 },    // 삼성타운1
  { x: 472.0, z: 668.0, r: 11 },    // 삼성타운2
  { x: 490.0, z: 662.0, r: 11 },    // 삼성타운3
  { x: 644.5, z: 577.2, r: 14 },    // GFC
  { x: 1040.0, z: 313.0, r: 15 },   // COEX 무역센터
  { x: 1068.0, z: 336.0, r: 13 },   // 파르나스
  { x: 1018.0, z: 286.0, r: 13 },   // 아셈타워
  { x: 1046.0, z: 354.0, r: 20 },   // 코엑스몰
  { x: 1005.0, z: 342.0, r: 18 },   // 강남 COEX AI 파빌리온
  { x: 1813.4, z: 297.5, r: 24 },   // 롯데월드타워
  { x: 1732.1, z: 328.6, r: 26 },   // 롯데월드 · 매직아일랜드
  { x: 1705.0, z: 365.0, r: 18 },   // 잠실 AI 파빌리온
  { x: 1290.7, z: 239.8, r: 30 },   // 잠실종합운동장
  { x: 1819.0, z: 395.0, r: 44 },   // 석촌호수
  // Seongsu / Konkuk / Sindorim
  { x: 775.1, z: -397.4, r: 13 },   // 아크로서울포레스트
  { x: 791.0, z: -295.3, r: 13 },   // 트리마제
  { x: 1280.1, z: -281.9, r: 13 },  // 건대 스타시티
  { x: 1691.5, z: -219.8, r: 13 },  // 강변 테크노마트
  { x: -1963.4, z: 388.5, r: 16 },  // 신도림 디큐브시티
  { x: -1940.0, z: 396.0, r: 13 },
  // New 24-Landmark Strategic Hero Clearances (Fountains / Jongno / Gangnam / Seongsu / Banpo)
  { x: -445.0, z: -1345.3, r: 26 }, // 청와대 본관
  { x: -158.9, z: -1185.5, r: 22 }, // 창덕궁 인정전
  { x: -104.2, z: -1067.8, r: 24 }, // 종묘 정전
  { x: -442.0, z: -883.6, r: 18 },  // 덕수궁 석조전
  { x: -390.2, z: -879.1, r: 16 },  // 서울광장 분수
  { x: -224.2, z: -828.1, r: 18 },  // 명동성당
  { x: -268.4, z: -1072.3, r: 14 }, // 인사동 쌈지길
  { x: -183.6, z: -1072.3, r: 16 }, // 익선동 한옥거리
  { x: -98.9, z: -939.1, r: 16 },   // 을지로 세운상가
  { x: -347.8, z: 32.0, r: 28 },    // 국립중앙박물관
  { x: -347.8, z: 66.0, r: 18 },    // 국립중앙박물관 거울못
  { x: -88.3, z: 317.5, r: 24 },    // 반포 세빛섬
  { x: -738.1, z: 186.5, r: 20 },   // 노들섬
  { x: 424.0, z: 486.0, r: 15 },    // 신논현 교보타워
  { x: 709.8, z: -40.0, r: 18 },    // 압구정 갤러리아
  { x: 863.4, z: 379.6, r: 28 },    // 선정릉 왕릉 숲
  { x: 948.2, z: 832.5, r: 18 },    // 도곡 타워팰리스
  { x: 208.4, z: 1054.5, r: 26 },   // 예술의전당
  { x: 1269.5, z: 306.4, r: 28 },   // 잠실야구장
  { x: 1809.8, z: 322.0, r: 14 },   // 롯데 아레나광장 분수
  { x: 1483.2, z: 192.0, r: 14 },   // 잠실한강공원 사각분수
  { x: 962.3, z: -397.4, r: 16 },   // 성수 디올·대림창고
  { x: 660.4, z: -408.5, r: 24 },   // 서울숲 거울연못 분수
  { x: 780.4, z: -397.4, r: 14 },   // 서울숲 언더스탠드에비뉴
  { x: 1177.7, z: -106.6, r: 22 },  // 뚝섬 자벌레
  { x: 1227.1, z: -73.3, r: 14 },   // 뚝섬 음악분수
  { x: 526.2, z: -492.8, r: 14 },   // 응봉산 팔각정
  { x: -1363.1, z: -4.4, r: 16 },   // 여의도 서울달
  { x: -1183.0, z: -53.3, r: 14 },  // 여의도 물빛광장 분수
  // Outer 4 Cardinal District Hero Clearances
  { x: -2190.0, z: -22.0, r: 22 },  // 목동 하이페리온 · SBS
  { x: -2160.0, z: -420.0, r: 22 }, // 강서·마곡 식물원 관문 돔
  { x: -1813.4, z: -939.1, r: 34 }, // 상암 서울월드컵경기장
  { x: 927.0, z: -1554.0, r: 22 },  // 경희대 평화의전당
  { x: 1324.3, z: -2064.6, r: 22 }, // 노원 화랑대 · 태릉
  { x: 2185.9, z: -277.5, r: 20 },  // 강동 천호 타워
  { x: 2210.0, z: 151.0, r: 26 },   // 올림픽공원 KSPO 돔
];

// Protected Rally & Spawn points (ZERO buildings allowed inside!)
const CLEAR_POINTS = [
  { x: RALLY_START_POSE.x, z: RALLY_START_POSE.z, r: 14 },
  ...RALLY_CHECKPOINTS.map((c) => ({ x: c.x, z: c.z, r: 12 })),
  ...TURBO_PAD_SPOTS.map((p) => ({ x: p.x, z: p.z, r: 9 })),
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function tileCachePath(w, s, e, n) {
  return path.join(cacheDir, `t_${w.toFixed(5)}_${s.toFixed(5)}_${e.toFixed(5)}_${n.toFixed(5)}.json`);
}

/**
 * Fetches an OSM API 0.6 tile with disk caching and automatic quadtree split on HTTP 400 (50k nodes exceeded).
 */
async function fetchTileRecursive(w, s, e, n, depth = 0, stats = { fetched: 0, cached: 0, failed: 0 }) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const cFile = tileCachePath(w, s, e, n);
  if (fs.existsSync(cFile) && fs.statSync(cFile).size > 200) {
    stats.cached++;
    try {
      return [JSON.parse(fs.readFileSync(cFile, "utf8"))];
    } catch {
      fs.unlinkSync(cFile);
    }
  }

  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(6)},${s.toFixed(6)},${e.toFixed(6)},${n.toFixed(6)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "ai-weekly-seoul-3d-hd-baker/2.0" },
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 400 && depth < 2) {
        // Too many nodes -> quadtree split into 4 sub-tiles
        const mw = (w + e) * 0.5;
        const ms = (s + n) * 0.5;
        const r1 = await fetchTileRecursive(w, s, mw, ms, depth + 1, stats);
        const r2 = await fetchTileRecursive(mw, s, e, ms, depth + 1, stats);
        const r3 = await fetchTileRecursive(w, ms, mw, n, depth + 1, stats);
        const r4 = await fetchTileRecursive(mw, ms, e, n, depth + 1, stats);
        return [...r1, ...r2, ...r3, ...r4];
      }
      if (res.status === 429 || res.status === 509 || res.status >= 500) {
        await sleep(1200 * attempt);
        continue;
      }
      if (!res.ok) throw new Error(`OSM HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json.elements)) throw new Error("Missing elements");
      fs.writeFileSync(cFile, JSON.stringify(json));
      stats.fetched++;
      await sleep(180);
      return [json];
    } catch (err) {
      if (attempt === 3) {
        console.warn(`  [WARN] tile (${w.toFixed(4)},${s.toFixed(4)}) failed: ${err.message}`);
        stats.failed++;
        return [];
      }
      await sleep(800 * attempt);
    }
  }
  return [];
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    a += x1 * z2 - x2 * z1;
  }
  return a * 0.5;
}

function polyBoundsAndCenter(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let cx = 0, cz = 0;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    cx += x; cz += z;
  }
  return { minX, maxX, minZ, maxZ, cx: cx / pts.length, cz: cz / pts.length };
}

function simplifyLine(pts, tol = 0.45) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= tol) out.push(pts[i]);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - out[out.length - 1][0], last[1] - out[out.length - 1][1]) >= 0.08) out.push(last);
  return out;
}

function simplifyRing(pts, minEdge = 0.35, maxVerts = 16) {
  const open = pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.08
    ? pts.slice(0, -1)
    : pts.slice();
  const out = [];
  for (const pt of open) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minEdge) {
      out.push([Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10]);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minEdge) out.pop();
  if (out.length > maxVerts) {
    const step = out.length / maxVerts;
    const capped = [];
    for (let i = 0; i < maxVerts; i++) capped.push(out[Math.floor(i * step)]);
    return capped;
  }
  return out;
}

function parseNumericHeight(tags) {
  if (!tags.height) return 0;
  const m = String(tags.height).replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) && v > 2.5 ? v : 0;
}

function parseLevels(tags) {
  if (!tags["building:levels"]) return 0;
  const m = String(tags["building:levels"]).match(/(\d+(?:\.\d+)?)/);
  return m ? Math.max(0, Math.round(parseFloat(m[1]))) : 0;
}

function inferHeightMeters(tags, areaU2, districtId, cx, cz) {
  const explicit = parseNumericHeight(tags);
  if (explicit > 0) return explicit;
  const lv = parseLevels(tags);
  const bType = (tags.building || "").toLowerCase();
  const commercial = ["commercial", "office", "retail", "department_store", "hotel", "hospital", "public", "train_station"].includes(bType);
  if (lv > 0) return lv * (commercial ? 3.9 : 3.1) + 1.5;

  const hash = Math.abs(Math.sin(cx * 0.173 + cz * 0.251) * 43758.5453) % 1;
  if (districtId === "gangnam_yeoksam") {
    return areaU2 > 80 ? 52 + hash * 48 : areaU2 > 35 ? 28 + hash * 30 : 14 + hash * 18;
  }
  if (districtId === "coex_jamsil") {
    if (bType === "apartments") return 54 + hash * 34;
    return areaU2 > 90 ? 56 + hash * 52 : areaU2 > 35 ? 26 + hash * 28 : 13 + hash * 16;
  }
  if (districtId === "yeouido_noryangjin") {
    const inYeouido = cz < 185 && cx < -1020;
    if (inYeouido) return areaU2 > 80 ? 66 + hash * 58 : 30 + hash * 34;
    return bType === "apartments" ? 42 + hash * 26 : 14 + hash * 16;
  }
  if (districtId === "jongno_gwanghwamun") {
    const inBukchon = cx >= -340 && cx <= 20 && cz <= -1060;
    if (inBukchon) return 5.5 + hash * 4.5;
    return areaU2 > 75 ? 48 + hash * 42 : 12 + hash * 22;
  }
  if (districtId === "seongsu_konkuk") {
    return areaU2 > 85 ? 44 + hash * 46 : bType === "apartments" ? 48 + hash * 28 : 13 + hash * 19;
  }
  if (districtId === "hongdae_sinchon") {
    return areaU2 > 70 ? 28 + hash * 26 : 11 + hash * 16;
  }
  if (districtId === "yongsan_namsan") {
    if (cz < -420 && cx > -380 && cx < -60) return 6 + hash * 6; // 남산 능선
    return areaU2 > 85 ? 48 + hash * 44 : 12 + hash * 22;
  }
  if (bType === "apartments" || bType === "residential") return 42 + hash * 32;
  return areaU2 > 60 ? 30 + hash * 28 : 11 + hash * 16;
}

function inferArchetype(tags, hMeters, districtId, cx, cz) {
  // 0=glass_blue, 1=glass_silver_gold, 2=korean_apt, 3=granite_stone, 4=brick_urban, 5=hanok_palace, 6=luxury_mall
  const bType = (tags.building || "").toLowerCase();
  const name = tags.name || "";
  if (/백화점|신세계|롯데|스타필드|몰|mall|쇼핑|아울렛|코엑스|coex|더현대|커먼그라운드/i.test(name) || bType === "department_store" || bType === "retail") return 6;
  if (/호텔|타워|빌딩|파이낸스|센터|오피스|tower|center|plaza/i.test(name) && hMeters >= 28) {
    return (Math.abs(Math.round(cx + cz)) % 2 === 0) ? 0 : 1;
  }
  if (bType === "apartments" || /아파트|자이|래미안|푸르지오|아크로|엘스|리센츠|트리지움|헬리오|\d+동$/i.test(name)) return 2;
  if (districtId === "jongno_gwanghwamun" && (cx >= -340 && cx <= 20 && cz <= -1060 || /궁|전|문|당|한옥/i.test(name))) return 5;
  if (/구청|시청|경찰|소방|병원|대학|도서관|박물관|미술관|학교/i.test(name) || bType === "public" || bType === "hospital" || bType === "university") return 3;

  const hash = Math.abs(Math.sin(cx * 0.31 + cz * 0.19) * 43758.5453) % 1;
  if (districtId === "gangnam_yeoksam" || districtId === "yeouido_noryangjin") {
    if (hMeters >= 34) return hash < 0.56 ? 0 : 1;
    return hash < 0.40 ? 0 : hash < 0.72 ? 3 : 6;
  }
  if (districtId === "seongsu_konkuk" || districtId === "hongdae_sinchon") {
    if (hMeters < 18) return hash < 0.62 ? 4 : 3;
    return hash < 0.45 ? 0 : hash < 0.75 ? 2 : 3;
  }
  if (districtId === "coex_jamsil") {
    if (hMeters >= 45) return hash < 0.48 ? 2 : hash < 0.78 ? 0 : 1;
    return hash < 0.48 ? 2 : 3;
  }
  if (hMeters >= 48) return hash < 0.52 ? 0 : 1;
  if (hMeters >= 28) return hash < 0.46 ? 2 : 3;
  if (hMeters >= 14) return hash < 0.52 ? 3 : 4;
  return hash < 0.58 ? 4 : 3;
}

function classifyRoad(tags) {
  const hw = tags.highway || "";
  const name = tags.name || "";
  const oneway = tags.oneway === "yes" || tags.oneway === "1" || tags.oneway === "true";
  const lanesRaw = parseInt(String(tags.lanes || ""), 10);
  const explicitLanes = Number.isFinite(lanesRaw) && lanesRaw > 0 ? lanesRaw : 0;
  const isBridge = tags.bridge === "yes" || tags.bridge === "viaduct";

  const keepHw = new Set([
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "residential", "unclassified", "living_street", "pedestrian", "service",
    "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
  ]);
  const isOverpassFootway = hw === "footway" && isBridge;
  if (!keepHw.has(hw) && !isOverpassFootway) return null;
  if (tags.tunnel === "yes") return null;

  let lanes = explicitLanes;
  let w = 1.6;
  let tier = "local";

  if (isOverpassFootway) {
    tier = "overpass"; w = 1.1; lanes = 1;
  } else if (hw === "pedestrian") {
    tier = "pedestrian"; w = 1.5; lanes = 1;
  } else if (hw === "service") {
    if (tags.service === "parking_aisle" || tags.service === "driveway") return null;
    tier = "local"; w = 1.2; lanes = 1;
  } else if (oneway && ["motorway", "trunk", "primary", "secondary"].includes(hw)) {
    lanes = explicitLanes || (/테헤란로|강남대로|올림픽대로|강변북로|세종대로|영동대로|송파대로/.test(name) ? 4 : 2);
    w = Math.max(1.85, Math.min(4.2, lanes * 0.68));
    tier = /테헤란로|강남대로|올림픽대로|강변북로|세종대로|영동대로|송파대로|여의대로/.test(name) ? "brt_arterial" : "arterial";
  } else if (["motorway", "trunk", "primary"].includes(hw)) {
    lanes = explicitLanes || (/테헤란로|강남대로|올림픽대로|강변북로|세종대로|영동대로|송파대로/.test(name) ? 8 : 6);
    w = Math.max(3.4, Math.min(5.6, lanes * 0.68));
    tier = /테헤란로|강남대로|올림픽대로|강변북로|세종대로|영동대로|송파대로|여의대로|종로/.test(name) ? "brt_arterial" : "arterial";
  } else if (hw === "secondary") {
    lanes = explicitLanes || 4;
    w = Math.max(2.5, Math.min(4.8, lanes * 0.66));
    tier = "arterial";
  } else if (hw === "tertiary" || hw.endsWith("_link")) {
    lanes = explicitLanes || 2;
    w = Math.max(1.85, Math.min(2.8, lanes * 0.66));
    tier = "collector";
  } else {
    lanes = explicitLanes || 2;
    w = hw === "living_street" ? 1.3 : 1.45;
    tier = "local";
  }

  return { cls: hw, tier, w: Math.round(w * 100) / 100, lanes, oneway, isBridge: Boolean(isBridge), name };
}

function mergeOuterWays(memberWays) {
  if (!memberWays.length) return [];
  const remaining = memberWays.map((w) => w.nodes.slice());
  const rings = [];
  while (remaining.length) {
    let chain = remaining.shift();
    let changed = true;
    while (changed && chain[0] !== chain[chain.length - 1]) {
      changed = false;
      const tail = chain[chain.length - 1];
      const head = chain[0];
      for (let i = 0; i < remaining.length; i++) {
        const w = remaining[i];
        if (w[0] === tail) { chain = chain.concat(w.slice(1)); remaining.splice(i, 1); changed = true; break; }
        if (w[w.length - 1] === tail) { chain = chain.concat(w.slice(0, -1).reverse()); remaining.splice(i, 1); changed = true; break; }
        if (w[w.length - 1] === head) { chain = w.slice(0, -1).concat(chain); remaining.splice(i, 1); changed = true; break; }
        if (w[0] === head) { chain = w.slice(1).reverse().concat(chain); remaining.splice(i, 1); changed = true; break; }
      }
    }
    if (chain.length >= 4) rings.push(chain);
  }
  return rings;
}

async function bakeDistrict(district, maxBuildings = 1400) {
  const { id, name, bounds } = district;
  const [nLat, wLon] = unproject(bounds.minX, bounds.minZ);
  const [sLat, eLon] = unproject(bounds.maxX, bounds.maxZ);
  const south = Math.min(sLat, nLat);
  const north = Math.max(sLat, nLat);
  const west = Math.min(wLon, eLon);
  const east = Math.max(wLon, eLon);

  // Target tile size ~0.0085° lon x 0.0070° lat (~750m x 770m) to stay safely under 50k OSM nodes
  const cols = Math.max(1, Math.ceil((east - west) / 0.0085));
  const rows = Math.max(1, Math.ceil((north - south) / 0.0070));
  const dLon = (east - west) / cols;
  const dLat = (north - south) / rows;
  console.log(`\n[HD Bake] ${id} (${name}): ${cols}x${rows}=${cols * rows} tiles, bounds=`, bounds);

  const nodesMap = new Map();
  const waysMap = new Map();
  const relsMap = new Map();
  const tStats = { fetched: 0, cached: 0, failed: 0 };

  const jobs = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tw = west + c * dLon;
      const te = tw + dLon + 0.00015;
      const ts = south + r * dLat;
      const tn = ts + dLat + 0.00015;
      jobs.push([tw, ts, te, tn]);
    }
  }

  // Concurrency 2 to stay polite to api.openstreetmap.org
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < jobs.length) {
      const [tw, ts, te, tn] = jobs[nextIdx++];
      const chunks = await fetchTileRecursive(tw, ts, te, tn, 0, tStats);
      for (const data of chunks) {
        for (const el of data.elements || []) {
          if (el.type === "node") nodesMap.set(el.id, el);
          else if (el.type === "way") waysMap.set(el.id, el);
          else if (el.type === "relation") relsMap.set(el.id, el);
        }
      }
    }
  }
  await Promise.all([worker(), worker()]);
  console.log(`  tiles: fetched=${tStats.fetched} cached=${tStats.cached} failed=${tStats.failed} | raw nodes=${nodesMap.size} ways=${waysMap.size}`);

  const getNodeXY = (nid) => {
    const n = nodesMap.get(nid);
    return n ? project(n.lat, n.lon) : null;
  };

  // 1. Roads + intersections
  const roads = [];
  const nodeUsage = new Map();
  const TIER_RANK = { local: 1, pedestrian: 1, overpass: 1, collector: 2, arterial: 3, brt_arterial: 4 };
  let skippedMajorBridgeDupes = 0;

  for (const w of waysMap.values()) {
    const tags = w.tags || {};
    if (!tags.highway) continue;
    const spec = classifyRoad(tags);
    if (!spec) continue;
    const rawPts = [];
    for (const nid of w.nodes || []) {
      const xy = getNodeXY(nid);
      if (xy) rawPts.push(xy);
    }
    if (rawPts.length < 2) continue;
    const pts = simplifyLine(rawPts, 0.45).map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
    if (pts.length < 2) continue;

    // Skip raw OSM segments inside the 17 primary Han River/Saetgang bridge spans (avoids double-deck z-fighting)
    if (spec.isBridge && isSegmentCoveredByMajorBridge(pts, resolvedBridges, 9.0, 6.0)) {
      skippedMajorBridgeDupes++;
      continue;
    }

    // Keep roads that touch this district bounds
    const touches = pts.some(([x, z]) => x >= bounds.minX - 6 && x <= bounds.maxX + 6 && z >= bounds.minZ - 6 && z <= bounds.maxZ + 6);
    if (!touches) continue;

    roads.push({
      id: w.id,
      name: spec.name,
      cls: spec.cls,
      tier: spec.tier,
      w: spec.w,
      lanes: spec.lanes,
      oneway: spec.oneway ? 1 : 0,
      bridge: spec.isBridge ? 1 : 0,
      pts,
    });

    if (spec.tier !== "overpass" && !spec.isBridge) {
      for (const nid of w.nodes || []) {
        const xy = getNodeXY(nid);
        if (!xy) continue;
        let u = nodeUsage.get(nid);
        if (!u) {
          u = { roads: new Set(), names: new Set(), maxW: 0, maxTier: "local", maxRank: 0, x: xy[0], z: xy[1] };
          nodeUsage.set(nid, u);
        }
        u.roads.add(w.id);
        if (spec.name) u.names.add(spec.name);
        u.maxW = Math.max(u.maxW, spec.w);
        const rk = TIER_RANK[spec.tier] || 1;
        if (rk > u.maxRank) { u.maxRank = rk; u.maxTier = spec.tier; }
      }
    }
  }

  const intersections = [];
  for (const u of nodeUsage.values()) {
    if (u.x < bounds.minX || u.x > bounds.maxX || u.z < bounds.minZ || u.z > bounds.maxZ) continue;
    if (u.roads.size >= 3 || (u.names.size >= 2 && u.maxRank >= 2)) {
      intersections.push({
        x: Math.round(u.x * 10) / 10,
        z: Math.round(u.z * 10) / 10,
        r: Math.round(Math.max(1.5, Math.min(5.2, u.maxW * 0.62 + 0.55)) * 100) / 100,
        tier: u.maxTier,
      });
    }
  }

  // Nearest road frame for crosswalks & bus stops
  const nearestRoadFrame = (x, z, maxDist = 7.5) => {
    let bestD = maxDist, bestRy = 0, bestW = 3.2, bestTier = "local";
    for (const r of roads) {
      if (r.tier === "overpass" || r.tier === "pedestrian") continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
        if (d < bestD) { bestD = d; bestRy = Math.atan2(dx, dz); bestW = r.w; bestTier = r.tier; }
      }
    }
    return { ry: Math.round(bestRy * 1000) / 1000, w: bestW, tier: bestTier, dist: bestD };
  };

  // 2. Crosswalks, Bus Stops, Subway Exits
  const crosswalks = [];
  const busStops = [];
  const subwayExits = [];
  const seenCW = new Set();

  for (const n of nodesMap.values()) {
    const t = n.tags || {};
    const [wx, wz] = project(n.lat, n.lon);
    if (wx < bounds.minX || wx > bounds.maxX || wz < bounds.minZ || wz > bounds.maxZ) continue;
    if (sampleSeoulRiverCarve(wx, wz) < -0.15) continue;

    if (t.highway === "crossing") {
      const k = `${Math.round(wx)}_${Math.round(wz)}`;
      if (seenCW.has(k)) continue;
      seenCW.add(k);
      const fr = nearestRoadFrame(wx, wz, 4.5);
      if (fr.dist <= 3.0 && fr.tier !== "local") {
        crosswalks.push({
          x: Math.round(wx * 10) / 10,
          z: Math.round(wz * 10) / 10,
          ry: fr.ry,
          w: Math.round(Math.max(2.0, Math.min(5.6, fr.w)) * 100) / 100,
        });
      }
    } else if (t.highway === "bus_stop" || (t.public_transport === "platform" && t.bus === "yes")) {
      const bName = t.name || "버스정류장";
      const fr = nearestRoadFrame(wx, wz, 8.0);
      busStops.push({
        name: bName,
        x: Math.round(wx * 10) / 10,
        z: Math.round(wz * 10) / 10,
        ry: fr.ry,
        isMedian: /\(중\)|중앙/.test(bName) ? 1 : 0,
      });
    } else if (t.railway === "subway_entrance") {
      subwayExits.push({
        name: t.name || (t.ref ? `${t.ref}번 출구` : "지하철 출구"),
        ref: t.ref || "",
        line: t.line || "",
        x: Math.round(wx * 10) / 10,
        z: Math.round(wz * 10) / 10,
      });
    }
  }

  // 3. Surface Railways (e.g. Gyeongbu/Gyeongui/Line 2 elevated viaducts)
  const railways = [];
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    if (t.railway === "rail" && t.tunnel !== "yes" && t.service !== "siding") {
      const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
      if (rawPts.length >= 2) {
        const pts = simplifyLine(rawPts, 0.8).map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
        if (pts.some(([x, z]) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ)) {
          railways.push({ name: t.name || "철도", usage: t.usage || "main", pts });
        }
      }
    }
  }

  // 4. Parks & Plazas
  const parks = [];
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    if (!(t.leisure === "park" || t.landuse === "grass" || t.landuse === "recreation_ground")) continue;
    const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
    if (rawPts.length < 3) continue;
    const ring = simplifyRing(rawPts, 0.6, 18);
    if (ring.length < 3) continue;
    const area = Math.abs(signedArea(ring));
    if (area < 14) continue;
    const bc = polyBoundsAndCenter(ring);
    if (bc.maxX < bounds.minX || bc.minX > bounds.maxX || bc.maxZ < bounds.minZ || bc.minZ > bounds.maxZ) continue;
    parks.push({
      name: t.name || "근린공원",
      cx: Math.round(bc.cx * 10) / 10,
      cz: Math.round(bc.cz * 10) / 10,
      area: Math.round(area),
      pts: ring,
    });
  }

  // 5. Buildings & building:part polygons (filtered for water, road clearance, slivers, hero masks & rally clearances!)
  // Build road spatial grid so non-hero buildings do not encroach onto arterial/collector carriageways
  const roadCell = 36;
  const roadGrid = new Map();
  for (const r of roads) {
    if (r.bridge === 1 || r.tier === "local" || r.tier === "pedestrian" || r.tier === "overpass") continue;
    const hw = r.w * 0.5 + 0.45;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const x0 = Math.floor((Math.min(ax, bx) - hw) / roadCell);
      const x1 = Math.floor((Math.max(ax, bx) + hw) / roadCell);
      const z0 = Math.floor((Math.min(az, bz) - hw) / roadCell);
      const z1 = Math.floor((Math.max(az, bz) + hw) / roadCell);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          let arr = roadGrid.get(k);
          if (!arr) { arr = []; roadGrid.set(k, arr); }
          arr.push([ax, az, bx, bz, hw]);
        }
      }
    }
  }
  const isPointOnRoad = (x, z) => {
    const list = roadGrid.get(`${Math.floor(x / roadCell)},${Math.floor(z / roadCell)}`);
    if (!list) return false;
    for (const [ax, az, bx, bz, hw] of list) {
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < hw) return true;
    }
    return false;
  };

  const candidates = [];
  const seenKeys = new Set();
  let droppedSlivers = 0;
  let droppedRoadEncroach = 0;

  const pushBldg = (bid, tags, rawRing) => {
    if (seenKeys.has(bid)) return;
    seenKeys.add(bid);
    const pts = simplifyRing(rawRing, 0.35, 10);
    if (pts.length < 3) return;
    const area = Math.abs(signedArea(pts));
    if (area < 2.2) return;
    // Reject ultra-thin wafer sliver polygons (effThickness < 1.05)
    let perim = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      perim += Math.hypot(x2 - x1, z2 - z1);
    }
    const effThickness = perim > 0 ? (4 * area) / perim : 0;
    if (effThickness < 1.05) {
      droppedSlivers++;
      return;
    }
    const bc = polyBoundsAndCenter(pts);
    if (bc.cx < bounds.minX || bc.cx > bounds.maxX || bc.cz < bounds.minZ || bc.cz > bounds.maxZ) return;
    // Skip water buildings
    if (sampleSeoulRiverCarve(bc.cx, bc.cz) < -0.1) return;
    if (pts.some(([px, pz]) => sampleSeoulRiverCarve(px, pz) < -0.15)) return;
    // Skip buildings blocking Rally checkpoints / turbo pads / start line
    for (const cp of CLEAR_POINTS) {
      if (Math.hypot(bc.cx - cp.x, bc.cz - cp.z) < cp.r) return;
      if (pts.some(([px, pz]) => Math.hypot(px - cp.x, pz - cp.z) < cp.r * 0.65)) return;
    }

    const bName = (tags.name || "").trim();
    const hMeters = inferHeightMeters(tags, area, id, bc.cx, bc.cz);
    const h = Math.round(Math.max(1.4, Math.min(82, hMeters * SEOUL_PROJECTION.scale)) * 10) / 10;
    const minH = Math.round(Math.max(0, (parseFloat(String(tags.min_height || 0)) || 0) * SEOUL_PROJECTION.scale) * 10) / 10;
    const levels = parseLevels(tags) || Math.max(1, Math.round(hMeters / 3.4));
    const a = inferArchetype(tags, hMeters, id, bc.cx, bc.cz);

    let isHero = 0;
    for (const hz of HERO_ZONES) {
      if (Math.hypot(bc.cx - hz.x, bc.cz - hz.z) < hz.r) {
        isHero = 1;
        break;
      }
    }

    // Drop non-hero buildings whose centroid or >= 30% of vertices encroach onto arterial/collector roads
    if (isHero === 0) {
      let roadHits = 0;
      for (const [px, pz] of pts) {
        if (isPointOnRoad(px, pz)) roadHits++;
      }
      if (isPointOnRoad(bc.cx, bc.cz) || roadHits / pts.length >= 0.30) {
        droppedRoadEncroach++;
        return;
      }
    }

    candidates.push({
      id: bid,
      name: bName,
      h,
      minH,
      levels,
      a,
      isHero,
      cx: Math.round(bc.cx * 10) / 10,
      cz: Math.round(bc.cz * 10) / 10,
      pts,
      _score: (bName ? 45 : 0) + h * 3 + Math.sqrt(area) * 2,
    });
  };

  for (const rel of relsMap.values()) {
    const t = rel.tags || {};
    if (!t.building && !t["building:part"]) continue;
    const outerWays = [];
    for (const m of rel.members || []) {
      if (m.type === "way" && (m.role === "outer" || !m.role)) {
        const w = waysMap.get(m.ref);
        if (w) outerWays.push(w);
      }
    }
    for (const ringIds of mergeOuterWays(outerWays)) {
      const rawPts = ringIds.map(getNodeXY).filter(Boolean);
      if (rawPts.length >= 3) pushBldg(`r${rel.id}`, t, rawPts);
    }
  }
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    if (!t.building && !t["building:part"]) continue;
    const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
    if (rawPts.length >= 3) pushBldg(`w${w.id}`, t, rawPts);
  }

  // Spatial 60x60u round-robin stratified sampling: keep ALL hero-masked + named landmarks first,
  // then distribute remaining budget evenly across every occupied city block (zero blank interiors!).
  candidates.sort((a, b) => b._score - a._score);
  const priority = [];
  const cellMap = new Map();
  const S_CELL = 60;
  for (const c of candidates) {
    if (c.isHero === 1 || c.name) {
      priority.push(c);
    } else {
      const ck = `${Math.floor(c.cx / S_CELL)},${Math.floor(c.cz / S_CELL)}`;
      let arr = cellMap.get(ck);
      if (!arr) { arr = []; cellMap.set(ck, arr); }
      arr.push(c);
    }
  }
  const keptRaw = priority.slice(0, maxBuildings);
  const cellLists = Array.from(cellMap.values());
  const cellPtr = new Int32Array(cellLists.length);
  let added = true;
  while (keptRaw.length < maxBuildings && added) {
    added = false;
    for (let i = 0; i < cellLists.length && keptRaw.length < maxBuildings; i++) {
      const arr = cellLists[i];
      if (cellPtr[i] < arr.length) {
        keptRaw.push(arr[cellPtr[i]++]);
        added = true;
      }
    }
  }
  const kept = keptRaw.map(({ _score, ...rest }) => rest);

  // Deduplicated named landmarks
  const namedLandmarks = [];
  for (const b of kept) {
    if (!b.name || b.isHero === 1) continue;
    if (/^\d+$|^\d+동$|세븐일레븐|CU|GS25|이마트24|파리바게뜨/i.test(b.name)) continue;
    if (!namedLandmarks.some((o) => o.name === b.name && Math.hypot(o.x - b.cx, o.z - b.cz) < 28)) {
      namedLandmarks.push({ name: b.name, x: b.cx, z: b.cz, h: b.h, levels: b.levels });
    }
  }

  const payload = {
    schemaVersion: 1,
    district: id,
    districtName: name,
    source: "OpenStreetMap API 0.6 (ODbL) — Real 1:1 Seoul HD District",
    generatedAt: new Date().toISOString(),
    projection: SEOUL_PROJECTION,
    bounds,
    roads,
    intersections,
    crosswalks: crosswalks.slice(0, 240),
    busStops: busStops.slice(0, 140),
    subwayExits: subwayExits.slice(0, 96),
    railways: railways.slice(0, 72),
    parks: parks.slice(0, 85),
    buildings: kept,
    namedLandmarks: namedLandmarks.slice(0, 120),
    stats: {
      roads: roads.length,
      intersections: intersections.length,
      crosswalks: Math.min(240, crosswalks.length),
      busStops: Math.min(140, busStops.length),
      subwayExits: Math.min(96, subwayExits.length),
      railways: Math.min(72, railways.length),
      parks: Math.min(85, parks.length),
      buildings: kept.filter((b) => b.isHero !== 1).length,
      heroMaskedBuildings: kept.filter((b) => b.isHero === 1).length,
      namedLandmarks: Math.min(120, namedLandmarks.length),
      skippedMajorBridgeDupes,
      droppedSlivers,
      droppedRoadEncroach,
    },
  };

  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, `${id}.json`);
  fs.writeFileSync(target, JSON.stringify(payload), "utf8");
  const kb = (fs.statSync(target).size / 1024).toFixed(1);
  console.log(`  [SAVED] ${id}.json (${kb} KB)`, payload.stats);
  return { id, kb: Number(kb), stats: payload.stats };
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlySet = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;

  const targets = SEOUL_HD_DISTRICTS.filter((d) => {
    if (d.id === "yeongdeungpo") return false; // Keep existing authoritative yeongdeungpo_hd.json
    if (onlySet && !onlySet.has(d.id)) return false;
    return true;
  });

  const summary = [];
  for (const d of targets) {
    const area = (d.bounds.maxX - d.bounds.minX) * (d.bounds.maxZ - d.bounds.minZ);
    const budget = Math.min(4600, Math.max(1800, Math.round(area / 105)));
    const res = await bakeDistrict(d, budget);
    summary.push(res);
  }
  console.log("\n=== ALL HD DISTRICTS BAKED ===");
  let totalB = 0, totalR = 0, totalKB = 0;
  for (const s of summary) {
    totalB += s.stats.buildings;
    totalR += s.stats.roads;
    totalKB += s.kb;
    console.log(`  ${s.id.padEnd(20)} ${String(s.kb).padStart(6)} KB | b=${s.stats.buildings} r=${s.stats.roads} ix=${s.stats.intersections} cw=${s.stats.crosswalks} bus=${s.stats.busStops} sub=${s.stats.subwayExits}`);
  }
  console.log(`  TOTAL: ${summary.length} districts | ${totalKB.toFixed(1)} KB | buildings=${totalB} | roads=${totalR}`);
}

main().catch((err) => {
  console.error("[Seoul HD Baker Error]", err);
  process.exit(1);
});
