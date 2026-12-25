#!/usr/bin/env node
/**
 * Unified Real-Geography Seoul GIS Baker (Schema v3 — Full Line 2 Inner Circle + Gangnam + Jamsil + Noryangjin + Jongno + Yeouido)
 *
 * Fetches OpenFreeMap Vector Tiles (z=14, ODbL, ZERO API key) across 37.466..37.588°N, 126.876..127.124°E
 * and combines with OpenStreetMap Seoul Subway Line 2 Inner Circle (relation 4729409) exact 43 stations & track elevation.
 *
 * Output: site/public/data/seoul_osm_world.json
 *   - projection: single uniform affine transform (aspect=1.0, zero distortion, 1 unit = 5m, 4600x4600)
 *   - landmask: 384x384 RLE-encoded grid (0=urban, 1=water, 2=park/forest)
 *   - roads: clipped/split real motorway/trunk/primary/secondary polylines + bridge flag
 *   - buildings: ~13,000 real spaced OSM polygons with real render_height & 7 PBR archetypes
 *   - line2: exact 43 stations + ordered track polyline with tunnel(0)/viaduct(1)/river_bridge(2) flags
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { isInsideAnyHDDistrict, sampleSeoulRiverCarve } from "../../site/src/pages/weeklyland/SeoulMapData.js";
import {
  RALLY_START_POSE,
  RALLY_CHECKPOINTS,
  TURBO_PAD_SPOTS,
} from "../../site/src/pages/weeklyland/SeoulRallyEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const outPath = path.join(rootDir, "site/public/data/seoul_osm_world.json");
const line2CachePath = path.join(rootDir, "scripts/sanctuary/seoul_line2_osm.json");
const scratchLine2Path = "C:\\Users\\ok601\\.gemini\\antigravity\\brain\\13f1fd4a-e481-4061-9a4c-467ba2ce506b\\scratch\\line2_osm.json";
const tileCacheDir = "C:\\Users\\ok601\\.gemini\\antigravity\\brain\\13f1fd4a-e481-4061-9a4c-467ba2ce506b\\scratch\\osm_tiles_z14";

// Single unified distortion-free affine projection (aspect 1:1, North = -Z, East = +X)
export const PROJ = {
  originLat: 37.5260,
  originLon: 127.0000,
  mPerLat: 111000,
  mPerLon: 88284, // 111320 * cos(37.526 deg)
  scale: 0.20,    // 1 world unit = 5 real meters
  worldSize: 4600,
};
const HALF = PROJ.worldSize * 0.5; // 2300

// Real Seoul bounding box (Jamsil/Olympic Park East <-> Sindorim/Mullae West, Gyeongbokgung/Bukaksan North <-> Sadang/SNU/Gangnam South)
const BBOX = { south: 37.466, west: 126.876, north: 37.588, east: 127.124 };
const MASK_RES = 384; // 4600 / 384 ~= 12u (60m real resolution per cell)

function project(lat, lon) {
  const x = (lon - PROJ.originLon) * PROJ.mPerLon * PROJ.scale;
  const z = -(lat - PROJ.originLat) * PROJ.mPerLat * PROJ.scale;
  return [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
}

// =========================================================================
// Minimal Zero-Dependency MVT v2 / Protobuf Decoder
// =========================================================================
class PbfReader {
  constructor(buf) {
    this.buf = buf;
    this.pos = 0;
    this.end = buf.length;
  }
  readVarint() {
    let val = 0, shift = 0;
    while (this.pos < this.end) {
      const b = this.buf[this.pos++];
      val += (b & 0x7f) * Math.pow(2, shift);
      if ((b & 0x80) === 0) return val;
      shift += 7;
    }
    return val;
  }
  readSVarint() {
    const n = this.readVarint();
    return (n >>> 1) ^ -(n & 1);
  }
  readBytes() {
    const len = this.readVarint();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }
  readString() {
    return new TextDecoder().decode(this.readBytes());
  }
  readDouble() {
    const dv = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8);
    this.pos += 8;
    return dv.getFloat64(0, true);
  }
  readFloat() {
    const dv = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4);
    this.pos += 4;
    return dv.getFloat32(0, true);
  }
  skip(wireType) {
    if (wireType === 0) this.readVarint();
    else if (wireType === 1) this.pos += 8;
    else if (wireType === 2) { const len = this.readVarint(); this.pos += len; }
    else if (wireType === 5) this.pos += 4;
  }
}

function decodeMvtValue(bytes) {
  const r = new PbfReader(bytes);
  while (r.pos < r.end) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wt = tag & 7;
    if (field === 1) return r.readString();
    if (field === 2) return r.readFloat();
    if (field === 3) return r.readDouble();
    if (field === 4 || field === 5) return r.readVarint();
    if (field === 6) return r.readSVarint();
    if (field === 7) return Boolean(r.readVarint());
    r.skip(wt);
  }
  return null;
}

function decodeMvtFeature(bytes, keys, values) {
  const r = new PbfReader(bytes);
  let geomType = 0;
  const tags = [];
  const geom = [];
  while (r.pos < r.end) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wt = tag & 7;
    if (field === 2 && wt === 2) {
      const sub = new PbfReader(r.readBytes());
      while (sub.pos < sub.end) tags.push(sub.readVarint());
    } else if (field === 3) {
      geomType = r.readVarint();
    } else if (field === 4 && wt === 2) {
      const sub = new PbfReader(r.readBytes());
      while (sub.pos < sub.end) geom.push(sub.readVarint());
    } else {
      r.skip(wt);
    }
  }
  const props = {};
  for (let i = 0; i + 1 < tags.length; i += 2) {
    props[keys[tags[i]]] = values[tags[i + 1]];
  }
  const rings = [];
  let ring = [];
  let x = 0, y = 0;
  let i = 0;
  while (i < geom.length) {
    const cmdInt = geom[i++];
    const cmd = cmdInt & 0x7;
    const count = cmdInt >>> 3;
    if (cmd === 1 || cmd === 2) {
      for (let k = 0; k < count; k++) {
        const dx = geom[i++];
        const dy = geom[i++];
        x += (dx >>> 1) ^ -(dx & 1);
        y += (dy >>> 1) ^ -(dy & 1);
        if (cmd === 1) {
          if (ring.length) rings.push(ring);
          ring = [[x, y]];
        } else {
          ring.push([x, y]);
        }
      }
    } else if (cmd === 7) {
      if (ring.length) {
        rings.push(ring);
        ring = [];
      }
    }
  }
  if (ring.length) rings.push(ring);
  return { geomType, props, rings };
}

function decodeMvtLayer(bytes) {
  const r = new PbfReader(bytes);
  let name = "";
  let extent = 4096;
  const keys = [];
  const values = [];
  const rawFeatures = [];
  while (r.pos < r.end) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wt = tag & 7;
    if (field === 1) name = r.readString();
    else if (field === 2) rawFeatures.push(r.readBytes());
    else if (field === 3) keys.push(r.readString());
    else if (field === 4) values.push(decodeMvtValue(r.readBytes()));
    else if (field === 5) extent = r.readVarint();
    else r.skip(wt);
  }
  return { name, extent, keys, values, rawFeatures };
}

function decodeMvtTile(rawBuf) {
  const buf = (rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) ? zlib.gunzipSync(rawBuf) : rawBuf;
  const r = new PbfReader(buf);
  const layers = {};
  while (r.pos < r.end) {
    const tag = r.readVarint();
    const field = tag >>> 3;
    const wt = tag & 7;
    if (field === 3 && wt === 2) {
      const layer = decodeMvtLayer(r.readBytes());
      layers[layer.name] = layer;
    } else {
      r.skip(wt);
    }
  }
  return layers;
}

// =========================================================================
// Tile Math & Geometry Utilities
// =========================================================================
function lonLatToTile(lon, lat, z) {
  const n = 1 << z;
  const tx = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const ty = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return [tx, ty];
}

function tileCoordToLonLat(tx, ty, z, px, py, extent) {
  const n = 1 << z;
  const lon = ((tx + px / extent) / n) * 360 - 180;
  const mercY = Math.PI - (2 * Math.PI * (ty + py / extent)) / n;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(mercY) - Math.exp(-mercY)));
  return [lon, lat];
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

function simplifyRing(pts, minEdge = 0.55, maxVerts = 12) {
  const out = [];
  for (const pt of pts) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minEdge) {
      out.push(pt);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minEdge) {
    out.pop();
  }
  if (out.length > maxVerts) {
    const step = out.length / maxVerts;
    const capped = [];
    for (let i = 0; i < maxVerts; i++) capped.push(out[Math.floor(i * step)]);
    return capped;
  }
  return out;
}

function simplifyLine(pts, minEdge = 6.0) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= minEdge) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Splits a polyline into contiguous in-bounds chunks (fixes twisted ribbon bug when skipping outer vertices!).
 */
function splitInBoundsLine(pts, limit = HALF - 60) {
  const chunks = [];
  let cur = [];
  for (const pt of pts) {
    if (Math.abs(pt[0]) <= limit && Math.abs(pt[1]) <= limit) {
      cur.push(pt);
    } else {
      if (cur.length >= 2) chunks.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) chunks.push(cur);
  return chunks;
}

/**
 * Minimum bounding-box orientation-independent thickness check (eliminates paper-thin wafer slivers!).
 */
function polygonMetrics(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let cx = 0, cz = 0;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    cx += x; cz += z;
  }
  cx /= pts.length; cz /= pts.length;
  const area = Math.abs(signedArea(pts));
  let perim = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    perim += Math.hypot(x2 - x1, z2 - z1);
  }
  // Effective minimum width ~= 2 * area / (perimeter / 2) = 4 * area / perim (for rectangles ~= short side!)
  const effThickness = perim > 0 ? (4 * area) / perim : 0;
  const longSide = Math.max(maxX - minX, maxZ - minZ);
  return { cx, cz, area, perim, effThickness, longSide, minX, maxX, minZ, maxZ };
}

/**
 * Shrinks polygon vertices gently toward centroid to guarantee realistic Korean urban alley spacing between buildings.
 */
function insetPolygon(pts, cx, cz, insetDist = 0.28) {
  const out = [];
  for (const [x, z] of pts) {
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.hypot(dx, dz);
    if (d <= insetDist * 1.4) return null;
    const f = (d - insetDist) / d;
    out.push([Math.round((cx + dx * f) * 10) / 10, Math.round((cz + dz * f) * 10) / 10]);
  }
  return out;
}

// Fast scanline rasterizer for MultiPolygon rings onto MASK_RES x MASK_RES grid
function rasterizeMultiPolygon(grid, res, worldRings, value, { onlyIfZero = false } = {}) {
  // worldRings: array of { pts, sign } where sign=+1 outer, -1 hole
  const cellOf = (w) => ((w + HALF) / PROJ.worldSize) * res;
  // Convert to grid coordinates & gather scanline bbox
  let gMinY = res, gMaxY = -1;
  const gRings = [];
  for (const ring of worldRings) {
    const gp = ring.pts.map(([wx, wz]) => [cellOf(wx), cellOf(wz)]);
    for (const [, gy] of gp) {
      if (gy < gMinY) gMinY = gy;
      if (gy > gMaxY) gMaxY = gy;
    }
    gRings.push({ gp, sign: ring.sign });
  }
  const y0 = Math.max(0, Math.floor(gMinY));
  const y1 = Math.min(res - 1, Math.ceil(gMaxY));

  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    const xs = [];
    for (const { gp } of gRings) {
      for (let i = 0, j = gp.length - 1; i < gp.length; j = i++) {
        const [x1, y1p] = gp[j];
        const [x2, y2p] = gp[i];
        if ((y1p <= sy && y2p > sy) || (y2p <= sy && y1p > sy)) {
          const t = (sy - y1p) / (y2p - y1p);
          xs.push(x1 + t * (x2 - x1));
        }
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const rowOff = y * res;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, Math.ceil(xs[k] - 0.5));
      const xEnd = Math.min(res - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = xStart; x <= xEnd; x++) {
        const idx = rowOff + x;
        if (onlyIfZero && grid[idx] !== 0) continue;
        grid[idx] = value;
      }
    }
  }
}

function encodeRLE(arr) {
  const out = [];
  let prev = arr[0];
  let count = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === prev) {
      count++;
    } else {
      out.push(prev, count);
      prev = arr[i];
      count = 1;
    }
  }
  out.push(prev, count);
  return out;
}

// =========================================================================
// Load & Chain Real OSM Seoul Line 2 Inner Circle (43 stations + elevation)
// =========================================================================
async function loadLine2Data() {
  let raw = null;
  if (fs.existsSync(line2CachePath)) {
    raw = JSON.parse(fs.readFileSync(line2CachePath, "utf8"));
  } else if (fs.existsSync(scratchLine2Path)) {
    const txt = fs.readFileSync(scratchLine2Path, "utf8");
    fs.writeFileSync(line2CachePath, txt, "utf8");
    raw = JSON.parse(txt);
  } else {
    console.log("[Line2] Fetching Overpass relation 4729409...");
    const q = `[out:json][timeout:45];relation(4729409)->.l2;(node(r.l2:"stop");node(r.l2:"stop_entry_only");node(r.l2:"stop_exit_only");way(r.l2););out tags geom;`;
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "User-Agent": "ai-weekly-seoul3d/2.0" },
      body: "data=" + encodeURIComponent(q),
    });
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const txt = await res.text();
    fs.writeFileSync(line2CachePath, txt, "utf8");
    raw = JSON.parse(txt);
  }

  const stops = raw.elements.filter((e) => e.type === "node" && e.tags?.name);
  const ways = raw.elements.filter((e) => e.type === "way" && e.geometry?.length);
  const byId = new Map(ways.map((w) => [w.id, w]));
  const remaining = new Set(ways.map((w) => w.id));

  // Start at 시청(201) -> 을지로입구(202) way 1458437476 (or fallback to first tunnel way near City Hall)
  const startWay = byId.get(1458437476) || ways[0];
  remaining.delete(startWay.id);
  const ordered = [];
  const pushWay = (w, rev) => {
    const isTunnel = w.tags?.tunnel === "yes";
    const isBridge = w.tags?.bridge === "yes";
    const isViaduct = w.tags?.bridge === "viaduct" || isBridge;
    // e: 0=underground tunnel, 1=elevated viaduct, 2=Han River railway bridge
    const e = isBridge ? 2 : (!isTunnel && (isViaduct || Number(w.tags?.layer || 0) >= 1) ? 1 : 0);
    const pts = w.geometry.map((g) => ({ lat: g.lat, lon: g.lon, e }));
    if (rev) pts.reverse();
    for (let i = 0; i < pts.length; i++) {
      if (ordered.length && i === 0) {
        const prev = ordered[ordered.length - 1];
        if (Math.hypot((prev.lat - pts[0].lat) * 111000, (prev.lon - pts[0].lon) * 88284) < 5) continue;
      }
      ordered.push(pts[i]);
    }
  };
  pushWay(startWay, false);

  while (remaining.size > 0) {
    const tail = ordered[ordered.length - 1];
    let bestId = null, bestRev = false, bestDist = Infinity;
    for (const id of remaining) {
      const w = byId.get(id);
      const g0 = w.geometry[0];
      const g1 = w.geometry[w.geometry.length - 1];
      const d0 = Math.hypot((g0.lat - tail.lat) * 111000, (g0.lon - tail.lon) * 88284);
      const d1 = Math.hypot((g1.lat - tail.lat) * 111000, (g1.lon - tail.lon) * 88284);
      if (d0 < bestDist) { bestDist = d0; bestId = id; bestRev = false; }
      if (d1 < bestDist) { bestDist = d1; bestId = id; bestRev = true; }
    }
    remaining.delete(bestId);
    pushWay(byId.get(bestId), bestRev);
  }

  // Project and gently simplify while preserving elevation transitions!
  const track = [];
  for (let i = 0; i < ordered.length; i++) {
    const pt = ordered[i];
    const [wx, wz] = project(pt.lat, pt.lon);
    if (track.length === 0) {
      track.push([wx, wz, pt.e]);
    } else {
      const prev = track[track.length - 1];
      const mustKeep = prev[2] !== pt.e || i === ordered.length - 1;
      if (mustKeep || Math.hypot(wx - prev[0], wz - prev[1]) >= 14.0) {
        track.push([wx, wz, pt.e]);
      }
    }
  }

  // Fix station codes (Sindorim OSM node lacks ref tag -> 234)
  const stations = stops.map((s) => {
    const [wx, wz] = project(s.lat, s.lon);
    let bestI = 0, bestD = Infinity;
    for (let i = 0; i < track.length; i++) {
      const d = Math.hypot(track[i][0] - wx, track[i][1] - wz);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    const cleanName = s.tags.name.replace(/\s*\(.*?\)\s*/g, "").trim();
    const code = s.tags.ref || (cleanName === "신도림" ? "234" : "2??");
    return {
      code,
      name: cleanName,
      fullName: s.tags.name,
      x: wx,
      z: wz,
      e: track[bestI][2],
      orderIdx: bestI,
    };
  }).sort((a, b) => Number(a.code) - Number(b.code));

  console.log(`[Line2] Ordered ${track.length} track points, ${stations.length} stations (elevated=${stations.filter(s => s.e > 0).length}, tunnel=${stations.filter(s => s.e === 0).length})`);
  return { track, stations };
}

// =========================================================================
// District-Aware Archetype & Fallback Height Inference
// =========================================================================
function inferBuildingSpec(props, area, wx, wz) {
  const realH = Number(props.render_height || props.height || 0);
  const hash = Math.abs(Math.sin(wx * 0.089 + wz * 0.143) * 43758.5453) % 1;

  // Key real-world district centers in unified 4600 coords:
  // Gangnam-Teheran-COEX: X in [200..1250], Z in [300..750]
  // Jamsil: X in [1450..2050], Z in [150..500]
  // Yeouido: X in [-1560..-960], Z in [-100..220]
  // Jongno/Euljiro/Myeongdong/DDP: X in [-600..260], Z in [-1150..-740]
  // Bukchon/Ikseon Hanok: X in [-300..-20], Z in [-1260..-1040]
  // Seongsu/Seoul Forest: X in [820..1260], Z in [-520..-240]
  // Hongdae/Sinchon: X in [-1560..-900], Z in [-820..-500]
  // Yeongdeungpo/Sindorim/Guro: X in [-2100..-1450], Z in [100..1000]
  const inGangnam = wx >= 180 && wx <= 1280 && wz >= 260 && wz <= 820;
  const inJamsil = wx >= 1400 && wx <= 2050 && wz >= 100 && wz <= 580;
  const inYeouido = wx >= -1560 && wx <= -960 && wz >= -120 && wz <= 220;
  const inBukchon = wx >= -340 && wx <= 20 && wz >= -1280 && wz <= -1040;
  const inJongno = wx >= -620 && wx <= 280 && wz >= -1120 && wz <= -720;
  const inSeongsu = wx >= 800 && wx <= 1280 && wz >= -540 && wz <= -220;
  const inHongdae = wx >= -1580 && wx <= -880 && wz >= -840 && wz <= -520;
  const inAptDistrict =
    (inJamsil && wx < 1720) ||
    (wx >= -120 && wx <= 520 && wz >= 140 && wz <= 360) || // 반포/압구정
    (wx >= 600 && wx <= 1020 && wz >= 100 && wz <= 280) || // 청담/잠원
    (wx >= -1000 && wx <= -550 && wz >= -260 && wz <= 40); // 마포/용산

  let hMeters = realH;
  if (!Number.isFinite(hMeters) || hMeters <= 6.5) {
    if (inBukchon) hMeters = 6 + hash * 5;
    else if (inGangnam || inYeouido) hMeters = area > 55 ? 68 + Math.min(130, area * 0.5) + hash * 45 : 24 + hash * 30;
    else if (inJamsil) hMeters = area > 50 ? 52 + hash * 48 : 20 + hash * 28;
    else if (inJongno) hMeters = area > 60 ? 48 + hash * 54 : 14 + hash * 24;
    else if (inSeongsu) hMeters = area > 70 ? 42 + hash * 55 : 14 + hash * 20;
    else if (inHongdae) hMeters = 12 + hash * 22;
    else if (inAptDistrict) hMeters = 45 + hash * 42;
    else hMeters = area > 60 ? 32 + hash * 38 : 11 + hash * 19;
  }

  // Exact world height (1u = 5m -> Lotte World Tower 555m = 111u!)
  const worldH = Math.round(Math.max(2.2, Math.min(115, hMeters * PROJ.scale)) * 10) / 10;

  // Archetypes: 0=glass_blue, 1=glass_silver_gold, 2=korean_apt, 3=granite_stone, 4=brick_urban, 5=hanok_palace, 6=luxury_mall
  let arch = 3;
  if (inBukchon) arch = 5;
  else if (inSeongsu && worldH < 10) arch = 4;
  else if (inHongdae && worldH < 8) arch = 4;
  else if (worldH >= 24) arch = hash < 0.52 ? 0 : hash < 0.85 ? 1 : 2;
  else if (inGangnam || inYeouido) arch = hash < 0.45 ? 0 : hash < 0.72 ? 1 : hash < 0.90 ? 6 : 3;
  else if (inAptDistrict && worldH >= 9) arch = 2;
  else if (worldH >= 12) arch = hash < 0.48 ? 2 : hash < 0.76 ? 3 : 0;
  else arch = hash < 0.45 ? 4 : hash < 0.82 ? 3 : 2;

  return { h: worldH, a: arch };
}

// =========================================================================
// Main Baker
// =========================================================================
async function main() {
  const line2 = await loadLine2Data();

  // Check cached tile endpoint or query planet.json
  fs.mkdirSync(tileCacheDir, { recursive: true });
  const tileJson = await (await fetch("https://tiles.openfreemap.org/planet")).json();
  const tmpl = tileJson.tiles[0];
  console.log("[OpenFreeMap] Endpoint:", tmpl);

  const z = 14;
  const [txMin, tyMin] = lonLatToTile(BBOX.west, BBOX.north, z);
  const [txMax, tyMax] = lonLatToTile(BBOX.east, BBOX.south, z);
  const tileCoords = [];
  for (let tx = txMin; tx <= txMax; tx++) {
    for (let ty = tyMin; ty <= tyMax; ty++) tileCoords.push([tx, ty]);
  }
  console.log(`[OpenFreeMap] Fetching ${tileCoords.length} tiles (z=${z})...`);

  // Download with concurrency=8 & disk cache
  const tileBuffers = new Map();
  let nextIdx = 0;
  let downloaded = 0;
  async function worker() {
    while (nextIdx < tileCoords.length) {
      const [tx, ty] = tileCoords[nextIdx++];
      const key = `${tx}_${ty}`;
      const fpath = path.join(tileCacheDir, `${z}_${key}.pbf`);
      if (fs.existsSync(fpath) && fs.statSync(fpath).size > 200) {
        tileBuffers.set(key, new Uint8Array(fs.readFileSync(fpath)));
        continue;
      }
      const url = tmpl.replace("{z}", String(z)).replace("{x}", String(tx)).replace("{y}", String(ty));
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const ab = new Uint8Array(await res.arrayBuffer());
          fs.writeFileSync(fpath, ab);
          tileBuffers.set(key, ab);
          downloaded++;
          break;
        } catch (err) {
          if (attempt === 2) console.warn(`[Warn] Tile ${key} failed:`, err.message);
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, () => worker()));
  console.log(`[OpenFreeMap] Ready: ${tileBuffers.size}/${tileCoords.length} tiles (newly downloaded: ${downloaded})`);

  // Pass 1: Bake real water & park/forest 384x384 landmask + real major roads + bridge segments!
  const waterGrid = new Uint8Array(MASK_RES * MASK_RES);
  const parkGrid = new Uint8Array(MASK_RES * MASK_RES);
  const roadList = [];
  const rawBuildings = [];

  for (const [tx, ty] of tileCoords) {
    const buf = tileBuffers.get(`${tx}_${ty}`);
    if (!buf) continue;
    const layers = decodeMvtTile(buf);

    // 1. Water polygons (Han River, Seokchon Lake, Saetgang, Jungnangcheon, Anyangcheon, Dorimcheon)
    if (layers.water) {
      const ext = layers.water.extent;
      for (const rf of layers.water.rawFeatures) {
        const f = decodeMvtFeature(rf, layers.water.keys, layers.water.values);
        if (f.geomType !== 3) continue;
        const mRings = [];
        for (const ring of f.rings) {
          if (ring.length < 3) continue;
          const areaS = signedArea(ring);
          const pts = ring.map(([px, py]) => {
            const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, ext);
            return project(lat, lon);
          });
          mRings.push({ pts, sign: areaS >= 0 ? 1 : -1 });
        }
        if (mRings.length) rasterizeMultiPolygon(waterGrid, MASK_RES, mRings, 1);
      }
    }

    // 2. Parks & Forests (landcover=wood/grass + park layer)
    for (const lname of ["park", "landcover", "landuse"]) {
      const layer = layers[lname];
      if (!layer) continue;
      const ext = layer.extent;
      for (const rf of layer.rawFeatures) {
        const f = decodeMvtFeature(rf, layer.keys, layer.values);
        if (f.geomType !== 3) continue;
        const cls = f.props.class;
        const keep =
          lname === "park" ||
          (lname === "landcover" && (cls === "wood" || cls === "grass")) ||
          (lname === "landuse" && (cls === "cemetery" || cls === "stadium" || cls === "theme_park" || cls === "pitch"));
        if (!keep) continue;
        const mRings = [];
        for (const ring of f.rings) {
          if (ring.length < 3) continue;
          const pts = ring.map(([px, py]) => {
            const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, ext);
            return project(lat, lon);
          });
          mRings.push({ pts, sign: signedArea(ring) >= 0 ? 1 : -1 });
        }
        if (mRings.length) rasterizeMultiPolygon(parkGrid, MASK_RES, mRings, 1);
      }
    }

    // 3. Real Seoul Road Network & Bridges (motorway / trunk / primary / secondary / tertiary / minor)
    if (layers.transportation) {
      const tl = layers.transportation;
      const ext = tl.extent;
      for (const rf of tl.rawFeatures) {
        const f = decodeMvtFeature(rf, tl.keys, tl.values);
        if (f.geomType !== 2) continue;
        const cls = f.props.class;
        if (!["motorway", "trunk", "primary", "secondary", "tertiary", "minor"].includes(cls)) continue;
        if (f.props.brunnel === "tunnel") continue; // Don't paint underground tunnels on surface!
        const isBridge = f.props.brunnel === "bridge";
        const w =
          cls === "motorway" ? 7.8 :
          cls === "trunk" ? 7.2 :
          cls === "primary" ? 6.0 :
          cls === "secondary" ? 4.8 :
          cls === "tertiary" ? 3.6 : 2.8;
        const cId =
          cls === "motorway" ? 0 :
          cls === "trunk" ? 1 :
          cls === "primary" ? 2 :
          cls === "secondary" ? 3 :
          cls === "tertiary" ? 4 : 5;
        for (const line of f.rings) {
          if (line.length < 2) continue;
          const projPts = line.map(([px, py]) => {
            const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, ext);
            return project(lat, lon);
          });
          for (const chunk of splitInBoundsLine(projPts, HALF - 60)) {
            const simp = simplifyLine(chunk, cls === "minor" ? 5.0 : 4.0);
            if (simp.length >= 2) {
              roadList.push({ w, c: cId, b: isBridge ? 1 : 0, p: simp });
            }
          }
        }
      }
    }

    // 4. Raw Buildings (filtered with water + road + rail + spacing rules in Pass 2!)
    if (layers.building) {
      const bl = layers.building;
      const ext = bl.extent;
      for (const rf of bl.rawFeatures) {
        const f = decodeMvtFeature(rf, bl.keys, bl.values);
        if (f.geomType !== 3 || !f.rings.length) continue;
        if (f.props.hide_3d) continue;
        for (const ring of f.rings) {
          if (ring.length < 3 || signedArea(ring) <= 0) continue; // skip holes
          const worldPts = ring.map(([px, py]) => {
            const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, ext);
            return project(lat, lon);
          });
          const pts = simplifyRing(worldPts, 0.45, 8);
          if (pts.length < 3) continue;
          const m = polygonMetrics(pts);
          if (Math.abs(m.cx) > HALF - 90 || Math.abs(m.cz) > HALF - 90) continue;
          // 소규모 빌라·상가까지 보존하고 지나치게 얇은 파편만 제외한다.
          if (m.area < 2.1 || m.effThickness < 0.85) continue;
          const minH = Number(f.props.render_min_height || 0) * PROJ.scale;
          if (minH > 120) continue;
          const { h, a } = inferBuildingSpec(f.props, m.area, m.cx, m.cz);
          rawBuildings.push({ pts, m, h, a, minH: Math.round(minH * 10) / 10 });
        }
      }
    }
  }

  // Merge landmask: 0=urban, 1=water (priority!), 2=park/forest
  const landmask = new Uint8Array(MASK_RES * MASK_RES);
  for (let i = 0; i < landmask.length; i++) {
    landmask[i] = waterGrid[i] ? 1 : parkGrid[i] ? 2 : 0;
  }

  const isWaterWorld = (wx, wz) => {
    const gx = Math.floor(((wx + HALF) / PROJ.worldSize) * MASK_RES);
    const gz = Math.floor(((wz + HALF) / PROJ.worldSize) * MASK_RES);
    if (gx < 0 || gz < 0 || gx >= MASK_RES || gz >= MASK_RES) return false;
    return landmask[gz * MASK_RES + gx] === 1;
  };

  // Spatial grid index for major road clearance checks (matched to realistic 1u=5m split-carriageway widths!)
  const roadCell = 40;
  const roadGrid = new Map();
  const clsHalfWTable = [2.6, 2.3, 2.0, 1.65, 1.3, 1.05];
  for (const r of roadList) {
    if (r.b === 1) continue; // bridges cross water
    const pad = r.c >= 4 ? 0.18 : 0.30;
    const halfW = (clsHalfWTable[r.c] ?? 1.65) + pad;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i];
      const [bx, bz] = r.p[i + 1];
      const x0 = Math.floor((Math.min(ax, bx) - halfW) / roadCell);
      const x1 = Math.floor((Math.max(ax, bx) + halfW) / roadCell);
      const z0 = Math.floor((Math.min(az, bz) - halfW) / roadCell);
      const z1 = Math.floor((Math.max(az, bz) + halfW) / roadCell);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          let arr = roadGrid.get(k);
          if (!arr) { arr = []; roadGrid.set(k, arr); }
          arr.push([ax, az, bx, bz, halfW]);
        }
      }
    }
  }

  const isClearOfRoads = (x, z, pad = 0) => {
    const gx = Math.floor(x / roadCell);
    const gz = Math.floor(z / roadCell);
    const list = roadGrid.get(`${gx},${gz}`);
    if (!list) return true;
    for (const [ax, az, bx, bz, halfW] of list) {
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < halfW + pad) return false;
    }
    return true;
  };

  // Spatial index for elevated Line 2 viaduct segments (clear of building clipping!)
  const elevSegs = [];
  for (let i = 0; i < line2.track.length - 1; i++) {
    const a = line2.track[i];
    const b = line2.track[i + 1];
    if (a[2] > 0 || b[2] > 0) elevSegs.push([a[0], a[1], b[0], b[1]]);
  }
  const nearElevLine2 = (x, z) => {
    for (const [ax, az, bx, bz] of elevSegs) {
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < 4.5) return true;
    }
    return false;
  };

  // Pass 2: 80u x 80u spatial round-robin stratified sampling across NON-HD outer Seoul!
  // Eliminates empty urban voids in Dangsan, Songpa, Wangsimni, Apgujeong, Sillim, Guro & Gunja.
  rawBuildings.sort((a, b) => (b.h * 4 + Math.sqrt(b.m.area) * 2) - (a.h * 4 + Math.sqrt(a.m.area) * 2));

  const CELL_SIZE = 80;
  const CELL_CAP = 48;
  const TARGET_TOTAL = 31000;
  const spacingCell = 10;
  const placedCenters = new Map();
  const cellQueues = new Map();
  const heroTowers = [];

  for (const b of rawBuildings) {
    const { cx, cz } = b.m;
    // Skip buildings inside ANY of the 10 HD districts (prevents wasting outer budget on excluded zones!)
    if (isInsideAnyHDDistrict(cx, cz)) continue;
    // Skip water centroids/corners
    if (isWaterWorld(cx, cz)) continue;
    let wet = false;
    for (const [px, pz] of b.pts) {
      if (isWaterWorld(px, pz)) { wet = true; break; }
    }
    if (wet) continue;

    // 도로 중심부 침범만 제거하고 골목 인접 빌라·상가는 최대한 보존한다.
    if (!isClearOfRoads(cx, cz, 0.22)) continue;
    let roadHits = 0;
    for (const [px, pz] of b.pts) {
      if (!isClearOfRoads(px, pz, 0.0)) roadHits++;
    }
    if (roadHits / b.pts.length > 0.34) continue;

    // Skip elevated Line 2 viaduct clearance
    if (nearElevLine2(cx, cz)) continue;

    if (b.h >= 24) {
      heroTowers.push(b);
      continue;
    }
    const ck = `${Math.floor(cx / CELL_SIZE)},${Math.floor(cz / CELL_SIZE)}`;
    let q = cellQueues.get(ck);
    if (!q) { q = []; cellQueues.set(ck, q); }
    if (q.length < CELL_CAP * 2) q.push(b);
  }

  const kept = [];
  const tryPlace = (b, isMajorTower = false) => {
    const { cx, cz } = b.m;
    const sx = Math.floor(cx / spacingCell), sz = Math.floor(cz / spacingCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = placedCenters.get(`${sx + dx},${sz + dz}`);
        if (!list) continue;
        for (const [ox, oz, oR] of list) {
          const minDist = isMajorTower ? 2.2 : Math.min(3.8, (Math.sqrt(b.m.area) * 0.20 + oR * 0.20) + 0.9);
          if (Math.hypot(cx - ox, cz - oz) < minDist) return false;
        }
      }
    }
    const inset = b.m.effThickness > 4.0 ? 0.28 : 0.12;
    const spacedPts = insetPolygon(b.pts, cx, cz, inset);
    if (!spacedPts || spacedPts.length < 3) return false;

    const sk = `${sx},${sz}`;
    let sl = placedCenters.get(sk);
    if (!sl) { sl = []; placedCenters.set(sk, sl); }
    sl.push([cx, cz, Math.sqrt(b.m.area)]);

    const flat = [b.h, b.a, b.minH];
    for (const [px, pz] of spacedPts) flat.push(Math.round(px * 2) / 2, Math.round(pz * 2) / 2);
    kept.push(flat);
    return true;
  };

  // 1. Place all major skyscrapers first
  for (const b of heroTowers) {
    tryPlace(b, true);
  }

  // 2. Round-robin across ALL 80x80u cells so dense districts never starve quieter urban blocks!
  const cellArrays = Array.from(cellQueues.values());
  const cursors = new Int32Array(cellArrays.length);
  const placedPerCell = new Int32Array(cellArrays.length);
  let progressed = true;
  while (kept.length < TARGET_TOTAL && progressed) {
    progressed = false;
    for (let ci = 0; ci < cellArrays.length && kept.length < TARGET_TOTAL; ci++) {
      if (placedPerCell[ci] >= CELL_CAP) continue;
      const arr = cellArrays[ci];
      while (cursors[ci] < arr.length) {
        const cand = arr[cursors[ci]++];
        if (tryPlace(cand, false)) {
          placedPerCell[ci]++;
          progressed = true;
          break;
        }
      }
    }
  }

  // 3. 도로 정렬 도심 빈 블록 보완(OSM 미매핑 구역 전용):
  // 수역·공원·HD 구역·랠리 경로·2호선 고가·기존 건물이 없는 도로 인접 도심 대지에만
  // 결정론적 도로 정렬 소·중규모 건물을 보완하여 외곽 빈 격자를 제거한다.
  const realKeptCount = kept.length;
  const protectedPts = [RALLY_START_POSE, ...RALLY_CHECKPOINTS, ...TURBO_PAD_SPOTS];
  const getLandmaskWorld = (wx, wz) => {
    const gx = Math.floor(((wx + HALF) / PROJ.worldSize) * MASK_RES);
    const gz = Math.floor(((wz + HALF) / PROJ.worldSize) * MASK_RES);
    if (gx < 0 || gz < 0 || gx >= MASK_RES || gz >= MASK_RES) return 1;
    return landmask[gz * MASK_RES + gx];
  };
  const findNearestRoad = (x, z, maxDist = 24) => {
    const gx0 = Math.floor(x / roadCell);
    const gz0 = Math.floor(z / roadCell);
    let best = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = roadGrid.get(`${gx0 + dx},${gz0 + dz}`);
        if (!list) continue;
        for (const [ax, az, bx, bz, halfW] of list) {
          const sdx = bx - ax;
          const sdz = bz - az;
          const lenSq = sdx * sdx + sdz * sdz;
          if (lenSq < 1e-4) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * sdx + (z - az) * sdz) / lenSq));
          const dist = Math.hypot(x - (ax + sdx * t), z - (az + sdz * t));
          if (dist <= maxDist && (!best || dist < best.dist)) {
            const len = Math.sqrt(lenSq);
            best = { dist, halfW, tx: sdx / len, tz: sdz / len };
          }
        }
      }
    }
    return best;
  };
  const hasNearbyBuilding = (x, z, radius = 12.5) => {
    const span = Math.ceil(radius / spacingCell);
    const sx = Math.floor(x / spacingCell);
    const sz = Math.floor(z / spacingCell);
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const list = placedCenters.get(`${sx + dx},${sz + dz}`);
        if (!list) continue;
        for (const [ox, oz] of list) {
          if (Math.hypot(x - ox, z - oz) < radius) return true;
        }
      }
    }
    return false;
  };
  const isClearOfPlacedWithRadius = (x, z, rNew) => {
    const sx = Math.floor(x / spacingCell);
    const sz = Math.floor(z / spacingCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const list = placedCenters.get(`${sx + dx},${sz + dz}`);
        if (!list) continue;
        for (const [ox, oz, oR] of list) {
          const minDist = Math.max(4.8, rNew + oR * 0.45 + 0.8);
          if (Math.hypot(x - ox, z - oz) < minDist) return false;
        }
      }
    }
    return true;
  };

  let infillAdded = 0;
  const INFILL_CAP = 11500;
  const hash01 = (ix, iz, seed) => {
    const s = Math.sin(ix * 12.9898 + iz * 78.233 + seed * 37.719) * 43758.5453;
    return s - Math.floor(s);
  };
  const isClearOfPlacedInfill = (x, z, rNew) => {
    const sx = Math.floor(x / spacingCell);
    const sz = Math.floor(z / spacingCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = placedCenters.get(`${sx + dx},${sz + dz}`);
        if (!list) continue;
        for (const [ox, oz, oR] of list) {
          const minDist = Math.max(3.6, rNew + oR * 0.35 + 0.55);
          if (Math.hypot(x - ox, z - oz) < minDist) return false;
        }
      }
    }
    return true;
  };
  const tryPlaceInfillAt = (gx, gz, passSeed) => {
    const jx = (hash01(gx, gz, passSeed + 1) - 0.5) * 3.2;
    const jz = (hash01(gx, gz, passSeed + 2) - 0.5) * 3.2;
    const cx = Math.round((gx + jx) * 2) / 2;
    const cz = Math.round((gz + jz) * 2) / 2;

    if (Math.abs(cx) > HALF - 95 || Math.abs(cz) > HALF - 95) return false;
    if (isInsideAnyHDDistrict(cx, cz)) return false;
    if (getLandmaskWorld(cx, cz) !== 0) return false;
    if (sampleSeoulRiverCarve(cx, cz) < -0.05) return false;
    if (nearElevLine2(cx, cz)) return false;

    for (const sp of protectedPts) {
      if (Math.hypot(cx - sp.x, cz - sp.z) < 18) return false;
    }
    if (hasNearbyBuilding(cx, cz, 6.2)) return false;

    const nr = findNearestRoad(cx, cz, 28);
    if (!nr || nr.dist < nr.halfW + 1.35) return false;

    const r3 = hash01(gx, gz, passSeed + 3);
    const r4 = hash01(gx, gz, passSeed + 4);
    const nx = -nr.tz;
    const nz = nr.tx;

    // 16~24u 직교 격자 블록 내부에도 자연스럽게 들어가도록 일반/소형 2단계 필지 크기 적응
    const candidates = [
      [1.8 + r3 * 1.2, 1.3 + r4 * 0.7],
      [1.25 + r3 * 0.65, 0.95 + r4 * 0.45],
    ];
    let chosen = null;
    for (const [hl, hd] of candidates) {
      const corners = [
        [cx - nr.tx * hl - nx * hd, cz - nr.tz * hl - nz * hd],
        [cx + nr.tx * hl - nx * hd, cz + nr.tz * hl - nz * hd],
        [cx + nr.tx * hl + nx * hd, cz + nr.tz * hl + nz * hd],
        [cx - nr.tx * hl + nx * hd, cz - nr.tz * hl + nz * hd],
      ];
      let valid = true;
      for (const [px, pz] of corners) {
        if (
          isInsideAnyHDDistrict(px, pz) ||
          getLandmaskWorld(px, pz) !== 0 ||
          sampleSeoulRiverCarve(px, pz) < -0.05 ||
          !isClearOfRoads(px, pz, 0.16) ||
          nearElevLine2(px, pz)
        ) {
          valid = false;
          break;
        }
      }
      if (!valid) continue;
      const rNew = Math.hypot(hl, hd);
      if (!isClearOfPlacedInfill(cx, cz, rNew)) continue;
      chosen = { hl, hd, corners };
      break;
    }
    if (!chosen) return false;

    const area = (chosen.hl * 2) * (chosen.hd * 2);
    const spec = inferBuildingSpec({}, area, cx, cz);
    const worldH = Math.round(Math.max(3.6, Math.min(11.5, spec.h)) * 10) / 10;
    const inCommercial = (cx >= 180 && cx <= 1280 && cz >= 260 && cz <= 820) || (cx >= -1560 && cx <= -960 && cz >= -120 && cz <= 220);
    const aRoll = hash01(gx, gz, passSeed + 5);
    const arch = inCommercial
      ? (aRoll < 0.35 ? 0 : aRoll < 0.72 ? 3 : 2)
      : (aRoll < 0.42 ? 4 : aRoll < 0.78 ? 3 : 2);

    const flat = [worldH, arch, 0];
    for (const [px, pz] of chosen.corners) {
      flat.push(Math.round(px * 2) / 2, Math.round(pz * 2) / 2);
    }
    kept.push(flat);

    const sx = Math.floor(cx / spacingCell);
    const sz = Math.floor(cz / spacingCell);
    const sk = `${sx},${sz}`;
    let sl = placedCenters.get(sk);
    if (!sl) { sl = []; placedCenters.set(sk, sl); }
    sl.push([cx, cz, Math.sqrt(area)]);
    infillAdded++;
    return true;
  };

  // Pass 1 (stride 12u): 서울 전역 외곽 균형 채움
  for (let z = -1520; z <= 1520 && infillAdded < INFILL_CAP; z += 12) {
    for (let x = -2120; x <= 2120 && infillAdded < INFILL_CAP; x += 12) {
      tryPlaceInfillAt(x, z, 0);
    }
  }
  // Pass 2 (stride 8u, +4u offset): 송파·당산 등 좁은 격자 블록 내부 잔여 빈 대지 밀집 보완
  for (let z = -1516; z <= 1520 && infillAdded < INFILL_CAP; z += 8) {
    for (let x = -2116; x <= 2120 && infillAdded < INFILL_CAP; x += 8) {
      tryPlaceInfillAt(x, z, 100);
    }
  }
  console.log(`[Infill] Real OSM kept: ${realKeptCount}, road-aligned urban infill added: ${infillAdded}, total: ${kept.length}`);

  // Keep ALL real motorway/trunk/primary/secondary/tertiary/minor roads across Seoul (no west-biased slice truncation!)
  const keptRoads = [...roadList]
    .sort((a, b) => (b.b - a.b) || (a.c - b.c))
    .map((r) => {
      // [w, c, b, x0, z0, x1, z1, ...]
      const flat = [r.w, r.c, r.b];
      for (const [px, pz] of r.p) flat.push(Math.round(px * 2) / 2, Math.round(pz * 2) / 2);
      return flat;
    });

  const payload = {
    schemaVersion: 3,
    source: "OpenFreeMap / OpenStreetMap z14 + Overpass Line 2 rel:4729409 (ODbL)",
    generatedAt: new Date().toISOString(),
    projection: PROJ,
    maskRes: MASK_RES,
    landmaskRLE: encodeRLE(landmask),
    line2,
    roads: keptRoads,
    buildings: kept,
    stats: {
      rawBuildings: rawBuildings.length,
      realOsmBuildings: realKeptCount,
      infillBuildings: infillAdded,
      keptBuildings: kept.length,
      roads: keptRoads.length,
      bridges: keptRoads.filter((r) => r[2] === 1).length,
      line2Stations: line2.stations.length,
      line2TrackPts: line2.track.length,
      waterCells: landmask.reduce((a, v) => a + (v === 1 ? 1 : 0), 0),
      parkCells: landmask.reduce((a, v) => a + (v === 2 ? 1 : 0), 0),
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`[DONE] Baked ${outPath} (${kb} KB)`, payload.stats);
}

main().catch((err) => {
  console.error("[Baker Error]", err);
  process.exit(1);
});
