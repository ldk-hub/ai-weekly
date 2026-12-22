#!/usr/bin/env node
/**
 * Real-Geography 1:1 HD District Baker — Yeongdeungpo (영등포)
 *
 * Fetches full-resolution OpenStreetMap API 0.6 map.json tiles (4x3 grid, ODbL)
 * across 37.5105..37.5275°N, 126.8925..126.9175°E (2.21km x 1.89km),
 * with automatic tile disk caching and Overpass fallback.
 *
 * Output: site/public/data/yeongdeungpo_hd.json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const cacheDir = path.join(rootDir, ".tmp/yeongdeungpo_osm_tiles");
const outPath = path.join(rootDir, "site/public/data/yeongdeungpo_hd.json");

// Shared uniform distortion-free affine projection (SSOT with SeoulMapData.js)
const PROJ = {
  originLat: 37.5260,
  originLon: 127.0000,
  mPerLat: 111000,
  mPerLon: 88284,
  scale: 0.20,
  worldSize: 4600,
};

const BBOX = {
  south: 37.5105,
  north: 37.5275,
  west: 126.8925,
  east: 126.9175,
};

const COLS = 4;
const ROWS = 3;

function project(lat, lon) {
  return [
    Math.round((lon - PROJ.originLon) * PROJ.mPerLon * PROJ.scale * 100) / 100,
    Math.round(-(lat - PROJ.originLat) * PROJ.mPerLat * PROJ.scale * 100) / 100,
  ];
}

const BOUNDS = (() => {
  const [x0, z0] = project(BBOX.north, BBOX.west);
  const [x1, z1] = project(BBOX.south, BBOX.east);
  return {
    minX: Math.floor(Math.min(x0, x1)),
    maxX: Math.ceil(Math.max(x0, x1)),
    minZ: Math.floor(Math.min(z0, z1)),
    maxZ: Math.ceil(Math.max(z0, z1)),
  };
})();

const ROTARY_CENTER = { x: -1546.0, z: 169.0, r: 36.0 };

// Hero footprints reserved for custom Blender 5.3.0 complex models
const HERO_MASKS = [
  {
    name: "times_square_complex",
    minX: -1725.0,
    maxX: -1659.0,
    minZ: 177.5,
    maxZ: 212.5,
    minArea: 32,
  },
  {
    name: "yeongdeungpo_station_lotte",
    minX: -1655.0,
    maxX: -1606.0,
    minZ: 210.5,
    maxZ: 253.0,
    minArea: 35,
  },
];

// Keep small surrounding shops, Keystone, 헌혈의집, 소방서, 페어필드, 호텔 GMS visible!
const HERO_EXEMPT_NAMES = new Set(["Keystone", "헌혈의집", "영등포 소방서", "페어필드 바이 메리어트 서울", "호텔 GMS", "세븐일레븐"]);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchTileWithFallback(idx, w, s, e, n) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const cacheFile = path.join(cacheDir, `tile_${idx}_${w.toFixed(4)}_${s.toFixed(4)}.json`);
  if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 500) {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  }

  const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(6)},${s.toFixed(6)},${e.toFixed(6)},${n.toFixed(6)}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(osmUrl, {
        headers: { "User-Agent": "ai-weekly-seoul-3d-hd-baker/1.0" },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`OSM HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json.elements)) throw new Error("Missing elements array");
      fs.writeFileSync(cacheFile, JSON.stringify(json));
      return json;
    } catch (err) {
      console.warn(`[Tile ${idx}] OSM API attempt ${attempt} failed: ${err.message}`);
      await sleep(500 * attempt);
    }
  }

  // Fallback to maps.mail.ru Overpass mirror
  const q = `[out:json][timeout:30];(
    way["highway"](${s},${w},${n},${e});
    way["railway"](${s},${w},${n},${e});
    way["building"](${s},${w},${n},${e});
    way["building:part"](${s},${w},${n},${e});
    relation["building"](${s},${w},${n},${e});
    relation["type"="multipolygon"]["building"](${s},${w},${n},${e});
    way["leisure"="park"](${s},${w},${n},${e});
    way["landuse"="grass"](${s},${w},${n},${e});
    node["highway"~"^(crossing|bus_stop)$"](${s},${w},${n},${e});
    node["railway"="subway_entrance"](${s},${w},${n},${e});
  );(._;>;);out body;`;
  const ovUrl = "https://maps.mail.ru/osm/tools/overpass/api/interpreter";
  const res = await fetch(ovUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "ai-weekly-seoul-3d-hd-baker/1.0" },
    body: "data=" + encodeURIComponent(q),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Overpass fallback HTTP ${res.status}`);
  const json = await res.json();
  fs.writeFileSync(cacheFile, JSON.stringify(json));
  return json;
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
  return { minX, maxX, minZ, maxZ, cx: cx / pts.length, cz: cz / pts.length, w: maxX - minX, d: maxZ - minZ };
}

function simplifyLine(pts, tol = 0.35) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= tol) {
      out.push(pts[i]);
    }
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - out[out.length - 1][0], last[1] - out[out.length - 1][1]) >= 0.05) {
    out.push(last);
  }
  return out;
}

function simplifyRing(pts, minEdge = 0.25) {
  const open = pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.08
    ? pts.slice(0, -1)
    : pts.slice();
  const out = [];
  for (const pt of open) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minEdge) {
      out.push([Math.round(pt[0] * 100) / 100, Math.round(pt[1] * 100) / 100]);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minEdge) {
    out.pop();
  }
  return out;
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
        if (w[0] === tail) {
          chain = chain.concat(w.slice(1));
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (w[w.length - 1] === tail) {
          chain = chain.concat(w.slice(0, -1).reverse());
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (w[w.length - 1] === head) {
          chain = w.slice(0, -1).concat(chain);
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (w[0] === head) {
          chain = w.slice(1).reverse().concat(chain);
          remaining.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    if (chain.length >= 4) rings.push(chain);
  }
  return rings;
}

function parseNumericHeight(tags) {
  const raw = tags.height;
  if (raw) {
    const m = String(raw).replace(",", ".").match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const val = parseFloat(m[1]);
      if (Number.isFinite(val) && val > 2.5) return val;
    }
  }
  return 0;
}

function parseLevels(tags) {
  const raw = tags["building:levels"];
  if (!raw) return 0;
  const m = String(raw).match(/(\d+(?:\.\d+)?)/);
  return m ? Math.max(0, Math.round(parseFloat(m[1]))) : 0;
}

function inferHeightMeters(tags, areaU2, cx, cz) {
  const explicitH = parseNumericHeight(tags);
  if (explicitH > 0) return explicitH;
  const levels = parseLevels(tags);
  const bType = (tags.building || "").toLowerCase();
  const isCommercial = ["commercial", "office", "retail", "department_store", "hotel", "hospital", "public", "train_station"].includes(bType);
  if (levels > 0) {
    return levels * (isCommercial ? 3.8 : 3.1) + 1.5;
  }
  const hash = Math.abs(Math.sin(cx * 0.173 + cz * 0.251) * 43758.5453) % 1;
  // Yeongdeungpo Traditional Market & alleyways (east of Yeongjung-ro, north of Yeongdeungpo-ro)
  const inMarket = cx >= -1672 && cx <= -1600 && cz >= 70 && cz <= 155;
  if (inMarket) return 7 + hash * 6; // 2~4F
  // Mullae craft / industrial knowledge centers
  const inMullae = cx < -1760 && cz > 100;
  if (inMullae) return areaU2 > 80 ? 32 + hash * 28 : 11 + hash * 16;
  // Apartment complexes
  if (bType === "apartments" || bType === "residential") return 42 + hash * 30;
  // Commercial along Gyeongin-ro / Yeongjung-ro / Yeongdeungpo-ro
  if (areaU2 > 120) return 38 + hash * 26;
  if (areaU2 > 45) return 22 + hash * 20;
  if (areaU2 > 18) return 14 + hash * 14;
  return 9 + hash * 8;
}

function inferArchetype(tags, hMeters, cx, cz) {
  // 0=glass_blue, 1=glass_silver_gold, 2=korean_apt, 3=granite_stone, 4=brick_urban, 5=hanok_palace, 6=luxury_mall
  const bType = (tags.building || "").toLowerCase();
  const name = tags.name || "";
  if (/백화점|타임스퀘어|신세계|롯데|쇼핑|마트|몰|mall/i.test(name) || bType === "department_store" || bType === "retail") return 6;
  if (/호텔|메리어트|토요코인|GMS|오피스텔|타워|푸르지오시티|세미콜론|흥국생명|근로복지/i.test(name)) return 0;
  if (/위더스|Keystone|신한은행|하이테크/i.test(name)) return 1;
  if (bType === "apartments" || /아파트|푸르지오|아크로|포레나|현대프라자|\d+동$/i.test(name)) return 2;
  if (/구청|경찰서|세무서|소방서|구민회관|보건소|병원|철도공사|학습관|신협/i.test(name) || bType === "public" || bType === "hospital" || bType === "office") return 3;
  const inMarket = cx >= -1672 && cx <= -1600 && cz >= 70 && cz <= 155;
  if (inMarket) return 4;
  const hash = Math.abs(Math.sin(cx * 0.31 + cz * 0.19) * 43758.5453) % 1;
  if (hMeters >= 50) return hash < 0.55 ? 0 : 1;
  if (hMeters >= 30) return hash < 0.45 ? 2 : hash < 0.78 ? 3 : 0;
  if (hMeters >= 15) return hash < 0.55 ? 3 : hash < 0.82 ? 4 : 6;
  return hash < 0.62 ? 4 : 3;
}

function classifyRoad(tags) {
  const hw = tags.highway || "";
  const name = tags.name || "";
  const oneway = tags.oneway === "yes" || tags.oneway === "1" || tags.oneway === "true";
  const lanesRaw = parseInt(String(tags.lanes || ""), 10);
  const explicitLanes = Number.isFinite(lanesRaw) && lanesRaw > 0 ? lanesRaw : 0;
  let isBridge = tags.bridge === "yes" || tags.bridge === "viaduct";

  const keepHw = new Set([
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "residential", "unclassified", "living_street", "pedestrian", "service",
    "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
  ]);
  const isOverpassFootway = hw === "footway" && isBridge;
  if (!keepHw.has(hw) && !isOverpassFootway) return null;
  if (tags.layer && Number(tags.layer) < 0 && tags.tunnel === "yes") return null;
  if (tags.tunnel === "yes") return null;

  let lanes = explicitLanes;
  let w = 1.6;
  let tier = "local";

  if (isOverpassFootway) {
    tier = "overpass";
    w = 1.15;
    lanes = 1;
  } else if (hw === "pedestrian") {
    tier = "pedestrian";
    w = 1.5;
    lanes = 1;
  } else if (hw === "service") {
    if (tags.service === "parking_aisle" || tags.service === "driveway") return null;
    tier = "local";
    w = 1.25;
    lanes = 1;
  } else if (oneway && ["motorway", "trunk", "primary", "secondary"].includes(hw)) {
    // Separated carriageway (e.g. 경인로, parts of 영등포로 / 영신로 / 신길로)
    const fallbackLanes = /경인로|국회대로/.test(name) ? 3 : /영등포로/.test(name) ? 3 : 2;
    lanes = explicitLanes || fallbackLanes;
    w = Math.max(1.85, Math.min(4.0, lanes * 0.68));
    tier = /경인로|국회대로/.test(name) ? "brt_arterial" : "arterial";
  } else if (["motorway", "trunk", "primary"].includes(hw)) {
    lanes = explicitLanes || (/국회대로|경인로/.test(name) ? 8 : 6);
    w = Math.max(3.6, Math.min(5.6, lanes * 0.68));
    tier = /경인로|국회대로/.test(name) ? "brt_arterial" : "arterial";
  } else if (hw === "secondary") {
    const defLanes = /영등포로/.test(name) ? 8 : /당산로/.test(name) ? 7 : /영중로/.test(name) ? 6 : 4;
    lanes = explicitLanes || defLanes;
    w = Math.max(2.6, Math.min(5.4, lanes * 0.67));
    tier = /영등포로|영중로/.test(name) ? "brt_arterial" : "arterial";
  } else if (hw === "tertiary" || hw.endsWith("_link")) {
    lanes = explicitLanes || (hw.endsWith("_link") ? 2 : 3);
    w = Math.max(1.9, Math.min(2.9, lanes * 0.68));
    tier = "collector";
  } else {
    lanes = explicitLanes || 2;
    w = hw === "living_street" ? 1.35 : 1.45;
    tier = "local";
  }

  return { cls: hw, tier, w: Math.round(w * 100) / 100, lanes, oneway, isBridge: Boolean(isBridge), name };
}

function stitchRoadCenterline(roads, nameRegex, xMin, xMax, zMin, zMax, stepU = 22) {
  const pts = [];
  for (const r of roads) {
    if (!nameRegex.test(r.name || "")) continue;
    for (const [x, z] of r.pts) {
      if (x >= xMin && x <= xMax && z >= zMin && z <= zMax) {
        pts.push([x, z]);
      }
    }
  }
  if (!pts.length) return [];
  const xSpan = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
  const zSpan = Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]));
  const byX = xSpan >= zSpan;
  const lo = Math.min(...pts.map((p) => (byX ? p[0] : p[1])));
  const hi = Math.max(...pts.map((p) => (byX ? p[0] : p[1])));
  const out = [];
  for (let v = lo; v <= hi + stepU * 0.4; v += stepU) {
    const bin = pts.filter((p) => Math.abs((byX ? p[0] : p[1]) - v) <= stepU * 0.55);
    if (!bin.length) continue;
    const ax = bin.reduce((s, p) => s + p[0], 0) / bin.length;
    const az = bin.reduce((s, p) => s + p[1], 0) / bin.length;
    out.push([Math.round(ax * 10) / 10, Math.round(az * 10) / 10]);
  }
  return out;
}

async function main() {
  console.log(`[YDP-HD] Bounds:`, BOUNDS);
  const nodesMap = new Map();
  const waysMap = new Map();
  const relsMap = new Map();

  const dLon = (BBOX.east - BBOX.west) / COLS;
  const dLat = (BBOX.north - BBOX.south) / ROWS;

  let tileIdx = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const w = BBOX.west + c * dLon;
      const e = w + dLon + 0.0002;
      const s = BBOX.south + r * dLat;
      const n = s + dLat + 0.0002;
      const data = await fetchTileWithFallback(tileIdx, w, s, e, n);
      for (const el of data.elements || []) {
        if (el.type === "node") nodesMap.set(el.id, el);
        else if (el.type === "way") waysMap.set(el.id, el);
        else if (el.type === "relation") relsMap.set(el.id, el);
      }
      console.log(`[Tile ${tileIdx + 1}/${COLS * ROWS}] total nodes=${nodesMap.size} ways=${waysMap.size} rels=${relsMap.size}`);
      tileIdx++;
      await sleep(320);
    }
  }

  const getNodeXY = (id) => {
    const n = nodesMap.get(id);
    return n ? project(n.lat, n.lon) : null;
  };

  // 1. Roads + intersection node degree counter
  const roads = [];
  const nodeUsage = new Map(); // nodeId -> { roads: Set, names: Set, maxTierRank, x, z }
  const TIER_RANK = { local: 1, pedestrian: 1, overpass: 1, collector: 2, arterial: 3, brt_arterial: 4 };
  let flattenedRotaryCount = 0;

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

    // Demolished Yeongdeungpo Rotary overpass normalization (2025~2026 평면 교차로 개편)
    const nearRotary = rawPts.some(([px, pz]) => Math.hypot(px - ROTARY_CENTER.x, pz - ROTARY_CENTER.z) < ROTARY_CENTER.r);
    let bridge = spec.isBridge ? 1 : 0;
    if (bridge === 1 && nearRotary && spec.tier !== "overpass" && !/철교|횡단보도|육교/.test(spec.name)) {
      bridge = 0;
      flattenedRotaryCount++;
    }

    const pts = simplifyLine(rawPts, 0.35).map(([px, pz]) => [Math.round(px * 100) / 100, Math.round(pz * 100) / 100]);
    if (pts.length < 2) continue;

    roads.push({
      id: w.id,
      name: spec.name,
      cls: spec.cls,
      tier: spec.tier,
      w: spec.w,
      lanes: spec.lanes,
      oneway: spec.oneway ? 1 : 0,
      bridge,
      pts,
    });

    if (spec.tier !== "overpass" && bridge === 0) {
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
        if (rk > u.maxRank) {
          u.maxRank = rk;
          u.maxTier = spec.tier;
        }
      }
    }
  }

  // Extract real intersections (3+ ways or 2+ named major roads meeting)
  const intersections = [];
  for (const [nid, u] of nodeUsage.entries()) {
    if (u.x < BOUNDS.minX || u.x > BOUNDS.maxX || u.z < BOUNDS.minZ || u.z > BOUNDS.maxZ) continue;
    const isJunction = u.roads.size >= 3 || (u.names.size >= 2 && u.maxRank >= 2);
    if (!isJunction) continue;
    intersections.push({
      x: Math.round(u.x * 10) / 10,
      z: Math.round(u.z * 10) / 10,
      r: Math.round(Math.max(1.5, Math.min(5.2, u.maxW * 0.62 + 0.6)) * 100) / 100,
      tier: u.maxTier,
    });
  }

  // Nearest road direction helper for crosswalks & bus stops
  function nearestRoadFrame(x, z, maxDist = 8.0) {
    let bestD = maxDist;
    let bestRy = 0;
    let bestW = 3.2;
    let bestTier = "local";
    for (const r of roads) {
      if (r.tier === "overpass" || r.tier === "pedestrian") continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
        if (d < bestD) {
          bestD = d;
          bestRy = Math.atan2(dx, dz);
          bestW = r.w;
          bestTier = r.tier;
        }
      }
    }
    return { ry: Math.round(bestRy * 1000) / 1000, w: bestW, tier: bestTier, dist: bestD };
  }

  // 2. Crosswalks, Bus Stops, Subway Exits
  const crosswalks = [];
  const busStops = [];
  const subwayExits = [];
  const seenCW = new Set();

  for (const n of nodesMap.values()) {
    const t = n.tags || {};
    const [wx, wz] = project(n.lat, n.lon);
    if (wx < BOUNDS.minX || wx > BOUNDS.maxX || wz < BOUNDS.minZ || wz > BOUNDS.maxZ) continue;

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
          w: Math.round(Math.max(2.0, Math.min(5.8, fr.w)) * 100) / 100,
        });
      }
    } else if (t.highway === "bus_stop" || (t.public_transport === "platform" && t.bus === "yes")) {
      const name = t.name || "버스정류장";
      const fr = nearestRoadFrame(wx, wz, 8.0);
      busStops.push({
        name,
        x: Math.round(wx * 10) / 10,
        z: Math.round(wz * 10) / 10,
        ry: fr.ry,
        isMedian: /\(중\)|중앙/.test(name) ? 1 : 0,
      });
    } else if (t.railway === "subway_entrance") {
      subwayExits.push({
        name: t.name || (t.ref ? `${t.ref}번 출구` : "지하철 출구"),
        ref: t.ref || "",
        x: Math.round(wx * 10) / 10,
        z: Math.round(wz * 10) / 10,
      });
    }
  }

  // Fallback named station canopy entrances if OSM lacks detailed entrance nodes
  const canonicalExits = [
    { name: "영등포역 5번출구 (타임스퀘어)", ref: "5", line: "1", x: -1610.8, z: 198.4 },
    { name: "영등포역 1번출구 (영등포공원)", ref: "1", line: "1", x: -1629.2, z: 247.6 },
    { name: "영등포시장역 1번출구", ref: "1", line: "5", x: -1673.0, z: 78.5 },
    { name: "영등포시장역 3번출구", ref: "3", line: "5", x: -1679.5, z: 70.2 },
    { name: "영등포구청역 1번출구", ref: "1", line: "2·5", x: -1832.5, z: 30.3 },
    { name: "영등포구청역 4번출구", ref: "4", line: "2·5", x: -1818.0, z: 12.0 },
    { name: "문래역 4번출구", ref: "4", line: "2", x: -1862.0, z: 164.0 },
    { name: "신길역 1번출구", ref: "1", line: "1·5", x: -1463.5, z: 192.5 },
  ];
  for (const ce of canonicalExits) {
    if (!subwayExits.some((e) => Math.hypot(e.x - ce.x, e.z - ce.z) < 10)) {
      subwayExits.push(ce);
    }
  }

  // 3. Railways & Platforms (Gyeongbu Line / Line 1 surface corridor)
  const railways = [];
  const platforms = [];
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    if (t.railway === "rail" && t.tunnel !== "yes" && t.service !== "siding") {
      const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
      if (rawPts.length >= 2) {
        const pts = simplifyLine(rawPts, 0.5).map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
        railways.push({
          name: t.name || "경부선",
          usage: t.usage || "main",
          pts,
        });
      }
    } else if (t.railway === "platform" || (t.public_transport === "platform" && t.train === "yes")) {
      const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
      if (rawPts.length >= 3) {
        const ring = simplifyRing(rawPts, 0.3);
        if (ring.length >= 3 && Math.abs(signedArea(ring)) >= 4) {
          platforms.push({ name: t.name || "승강장", pts: ring });
        }
      }
    }
  }

  // 4. Parks & Green Plazas (incl. post-demolition Yeongdeungpo Rotary green traffic plaza)
  const parks = [];
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    const isPark = t.leisure === "park" || t.landuse === "grass" || t.landuse === "recreation_ground";
    if (!isPark) continue;
    const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
    if (rawPts.length < 3) continue;
    const ring = simplifyRing(rawPts, 0.4);
    if (ring.length < 3) continue;
    const area = Math.abs(signedArea(ring));
    if (area < 12) continue;
    const bc = polyBoundsAndCenter(ring);
    if (bc.maxX < BOUNDS.minX || bc.minX > BOUNDS.maxX || bc.maxZ < BOUNDS.minZ || bc.minZ > BOUNDS.maxZ) continue;
    parks.push({
      name: t.name || "근린공원",
      cx: Math.round(bc.cx * 10) / 10,
      cz: Math.round(bc.cz * 10) / 10,
      area: Math.round(area),
      pts: ring,
    });
  }
  // Add Yeongdeungpo Rotary 평면화 녹지 교통광장 (approx 7,500㎡ real planned plaza)
  parks.push({
    name: "영등포로터리 녹지광장",
    cx: -1546.0,
    cz: 169.0,
    area: 260,
    pts: [
      [-1554, 160], [-1537, 161], [-1534, 174], [-1544, 181], [-1557, 174],
    ],
  });

  // 5. ZERO-DECIMATION Buildings & building:part polygons + Multipolygon Relations
  const buildings = [];
  const namedLandmarks = [];
  const seenBuildingIds = new Set();

  function addBuildingPolygon(id, tags, rawRingPts) {
    const pts = simplifyRing(rawRingPts, 0.25);
    if (pts.length < 3) return;
    const area = Math.abs(signedArea(pts));
    if (area < 3.5) return;
    const bc = polyBoundsAndCenter(pts);
    if (bc.cx < BOUNDS.minX - 6 || bc.cx > BOUNDS.maxX + 6 || bc.cz < BOUNDS.minZ - 6 || bc.cz > BOUNDS.maxZ + 6) return;

    const name = (tags.name || "").trim();
    const hMeters = inferHeightMeters(tags, area, bc.cx, bc.cz);
    const h = Math.round(Math.max(1.2, Math.min(48, hMeters * PROJ.scale)) * 100) / 100;
    const minH = Math.round(Math.max(0, (parseFloat(String(tags.min_height || 0)) || 0) * PROJ.scale) * 100) / 100;
    const levels = parseLevels(tags) || Math.max(1, Math.round(hMeters / 3.4));
    const a = inferArchetype(tags, hMeters, bc.cx, bc.cz);

    let isHero = 0;
    if (!HERO_EXEMPT_NAMES.has(name)) {
      for (const mask of HERO_MASKS) {
        if (
          bc.cx >= mask.minX &&
          bc.cx <= mask.maxX &&
          bc.cz >= mask.minZ &&
          bc.cz <= mask.maxZ &&
          (area >= mask.minArea || tags["building:part"] || name === "영등포역")
        ) {
          isHero = 1;
          break;
        }
      }
    }

    buildings.push({
      id,
      name,
      h,
      minH,
      levels,
      a,
      isHero,
      cx: Math.round(bc.cx * 10) / 10,
      cz: Math.round(bc.cz * 10) / 10,
      pts,
    });

    if (name && !/^\d+$|^\d+동$|세븐일레븐|CU|GS25|이마트24/i.test(name) && isHero === 0) {
      namedLandmarks.push({
        name,
        x: Math.round(bc.cx * 10) / 10,
        z: Math.round(bc.cz * 10) / 10,
        h,
        levels,
        cat: tags.building || "landmark",
      });
    }
  }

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
    const rings = mergeOuterWays(outerWays);
    for (const ringNodeIds of rings) {
      const rawPts = ringNodeIds.map(getNodeXY).filter(Boolean);
      if (rawPts.length >= 3) {
        addBuildingPolygon(`r${rel.id}`, t, rawPts);
        seenBuildingIds.add(rel.id);
      }
    }
  }

  // Skip ways already covered as standalone building outlines when building:part replaces them?
  // No — keep both except HERO_MASKS so courtyard/tower volumes stay intact (parts sit cleanly above podium).
  for (const w of waysMap.values()) {
    const t = w.tags || {};
    if (!t.building && !t["building:part"]) continue;
    const rawPts = (w.nodes || []).map(getNodeXY).filter(Boolean);
    if (rawPts.length < 3) continue;
    addBuildingPolygon(`w${w.id}`, t, rawPts);
  }

  // Deduplicate named landmarks by name proximity
  const dedupedLandmarks = [];
  for (const lm of namedLandmarks) {
    if (!dedupedLandmarks.some((o) => o.name === lm.name && Math.hypot(o.x - lm.x, o.z - lm.z) < 25)) {
      dedupedLandmarks.push(lm);
    }
  }

  // Sort roads by draw priority (local -> collector -> arterial -> brt_arterial -> pedestrian -> overpass)
  const payload = {
    schemaVersion: 1,
    district: "yeongdeungpo",
    source: "OpenStreetMap API 0.6 / Overpass (ODbL) — Real 1:1 Yeongdeungpo HD",
    generatedAt: new Date().toISOString(),
    projection: PROJ,
    bounds: BOUNDS,
    roads,
    intersections,
    crosswalks,
    busStops,
    subwayExits,
    railways,
    platforms,
    parks,
    buildings,
    namedLandmarks: dedupedLandmarks,
    stats: {
      roads: roads.length,
      intersections: intersections.length,
      crosswalks: crosswalks.length,
      busStops: busStops.length,
      subwayExits: subwayExits.length,
      railways: railways.length,
      platforms: platforms.length,
      parks: parks.length,
      buildings: buildings.length,
      heroMaskedBuildings: buildings.filter((b) => b.isHero === 1).length,
      namedLandmarks: dedupedLandmarks.length,
      flattenedRotaryOverpassWays: flattenedRotaryCount,
    },
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\n[DONE] ${outPath} (${kb} KB)`);
  console.log("Stats:", payload.stats);

  // Print exact stitched centerlines for SeoulMapData.js & park_world.json alignment!
  console.log("\n--- STITCHED REAL CENTERLINES (for SeoulMapData.js) ---");
  console.log("경인로 (YDP segment):", JSON.stringify(stitchRoadCenterline(roads, /^경인로$/, -1898, -1456, 155, 345, 32)));
  console.log("영중로:", JSON.stringify(stitchRoadCenterline(roads, /^영중로$/, -1720, -1620, -30, 220, 28)));
  console.log("영등포로:", JSON.stringify(stitchRoadCenterline(roads, /^영등포로$/, -1898, -1480, 120, 240, 34)));
  console.log("당산로:", JSON.stringify(stitchRoadCenterline(roads, /^당산로$/, -1865, -1720, -33, 180, 30)));
  console.log("문래로:", JSON.stringify(stitchRoadCenterline(roads, /^문래로$/, -1898, -1700, 140, 220, 30)));
  console.log("영신로:", JSON.stringify(stitchRoadCenterline(roads, /^영신로$/, -1780, -1580, 80, 300, 30)));
  console.log("서울교/bridge ways in YDP:", roads.filter((r) => r.bridge === 1 && /경인로|영등포로|서울교/.test(r.name)).map((r) => ({ name: r.name, pts: r.pts })));
  console.log("\nNamed landmarks (" + dedupedLandmarks.length + "):");
  dedupedLandmarks.slice(0, 40).forEach((l) => console.log(`  - ${l.name} @ (${l.x}, ${l.z}) h=${l.h}u (${l.levels}F)`));
}

main().catch((err) => {
  console.error("[YDP-HD Baker Error]", err);
  process.exit(1);
});
