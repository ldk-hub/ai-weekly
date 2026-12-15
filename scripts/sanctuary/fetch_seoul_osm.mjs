#!/usr/bin/env node
/**
 * Fetches REAL OpenStreetMap Seoul building polygons, real heights & road polylines
 * directly from OpenFreeMap CDN (Mapbox Vector Tiles v2, z=14, ODbL, ZERO API key!)
 * and bakes a compact static JSON dataset for Realistic PBR 3D Weekly Seoul.
 *
 * Output: site/public/data/seoul_osm_world.json
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const outPath = path.join(rootDir, "site/public/data/seoul_osm_world.json");

// Real-scale uniform affine projections (zero aspect distortion!) fitting into 960m x 960m Seoul world
const ZONES = [
  {
    id: "yeouido",
    label: "여의도",
    bbox: [37.5172, 126.9125, 37.5338, 126.9415],
    lat0: 37.5245,
    lon0: 126.9245,
    x0: 12,
    z0: 232,
    scale: 0.165,
    clip: { xMin: -285, xMax: 285, zMin: 102, zMax: 356 },
    maxBuildings: 720,
  },
  {
    id: "jongno",
    label: "종로·광화문·을지로·동대문",
    bbox: [37.5642, 126.9700, 37.5818, 127.0112],
    lat0: 37.5724,
    lon0: 126.9769,
    x0: -48,
    z0: -254,
    scale: 0.155,
    clip: { xMin: -210, xMax: 420, zMin: -420, zMax: -126 },
    maxBuildings: 1050,
  },
  {
    id: "ydp",
    label: "영등포·문래",
    bbox: [37.5118, 126.8935, 37.5210, 126.9125],
    lat0: 37.5162,
    lon0: 126.9050,
    x0: -232,
    z0: 386,
    scale: 0.155,
    clip: { xMin: -430, xMax: -115, zMin: 318, zMax: 452 },
    maxBuildings: 360,
  },
];

// =========================================================================
// Minimal, Zero-Dependency Mapbox Vector Tile (MVT v2 / Protobuf) Decoder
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
  // Decode command integers into rings/lines in tile coordinates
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
  // Handle gzip-compressed PBF if present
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
// Tile Math & Projection Helpers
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

function project(lat, lon, zcfg) {
  const dxMeters = (lon - zcfg.lon0) * 88800;
  const dzMeters = -(lat - zcfg.lat0) * 111000;
  return [
    Math.round((zcfg.x0 + dxMeters * zcfg.scale) * 10) / 10,
    Math.round((zcfg.z0 + dzMeters * zcfg.scale) * 10) / 10,
  ];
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

function simplifyRing(pts, minEdge = 0.75) {
  const out = [];
  for (const pt of pts) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minEdge) {
      out.push(pt);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minEdge) {
    out.pop();
  }
  if (out.length > 18) {
    const step = out.length / 18;
    const capped = [];
    for (let i = 0; i < 18; i++) capped.push(out[Math.floor(i * step)]);
    return capped;
  }
  return out;
}

function inferHeightAndArchetype(props, areaSqM, zoneId, cx, cz) {
  const renderH = Number(props.render_height || props.height || 0);
  let realH = renderH;
  const hash = Math.abs(Math.sin(cx * 0.173 + cz * 0.291) * 43758.5453) % 1;

  // OpenMapTiles sets default render_height=5 when OSM lacks height tags; enrich realistically by Seoul district & footprint!
  if (!Number.isFinite(realH) || realH <= 6.5) {
    if (zoneId === "yeouido") {
      // Yeouido East = skyscrapers & Sibeom apartments; Yeouido West = offices & media buildings
      if (cx > 125 && cz > 240) realH = 44 + hash * 28; // 여의도 시범·대교·장미 아파트 단지!
      else if (cx > -20 && areaSqM > 45) realH = 52 + Math.min(95, areaSqM * 0.45) + hash * 35;
      else if (areaSqM > 35) realH = 32 + hash * 34;
      else realH = 14 + hash * 18;
    } else if (zoneId === "jongno") {
      // Bukchon & Ikseondong hanok district stays low-rise; Gwanghwamun/Jongno/Euljiro corridor mid/high-rise!
      if (cz < -270 && cx > 12 && cx < 235) realH = 6.5 + hash * 5.5;
      else if (cx > -120 && cx < 130 && cz > -270 && cz < -135 && areaSqM > 35) realH = 38 + Math.min(72, areaSqM * 0.4) + hash * 32;
      else if (areaSqM > 50) realH = 26 + hash * 36;
      else realH = 10 + hash * 14;
    } else {
      // Yeongdeungpo & Mullae: apartments + Times Square + brick lofts
      if (areaSqM > 55) realH = 38 + hash * 34;
      else realH = 11 + hash * 15;
    }
  }

  const worldH = Math.round(Math.max(3.6, Math.min(84, realH * 0.45)) * 10) / 10;

  // Archetypes: 0=glass_blue, 1=glass_silver_gold, 2=korean_apt, 3=granite_stone, 4=brick_urban
  let arch = 4;
  if (zoneId === "yeouido") {
    if (cx > 115 && cz > 235) arch = 2; // 시범·동여의도 아파트 단지
    else if (worldH >= 44) arch = hash < 0.55 ? 0 : 1;
    else if (worldH >= 22) arch = hash < 0.45 ? 0 : hash < 0.78 ? 2 : 3;
    else arch = 3;
  } else if (zoneId === "jongno") {
    if (cz < -270 && cx > 10 && cx < 240) arch = 4; // 북촌·익선동·인사동 전통·벽돌 저층
    else if (worldH >= 42) arch = hash < 0.5 ? 1 : 0;
    else if (worldH >= 22) arch = hash < 0.55 ? 3 : 0;
    else arch = hash < 0.6 ? 4 : 3;
  } else {
    if (worldH >= 26) arch = hash < 0.65 ? 2 : 0;
    else arch = hash < 0.7 ? 4 : 3;
  }

  return { h: worldH, a: arch };
}

async function main() {
  const tileJson = await (await fetch("https://tiles.openfreemap.org/planet")).json();
  const tmpl = tileJson.tiles[0];
  console.log("[OpenFreeMap] Using tile endpoint:", tmpl);

  const z = 14;
  const tileCache = new Map();
  async function getTile(tx, ty) {
    const key = `${z}/${tx}/${ty}`;
    if (tileCache.has(key)) return tileCache.get(key);
    const url = tmpl.replace("{z}", String(z)).replace("{x}", String(tx)).replace("{y}", String(ty));
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Tile ${key} HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const decoded = decodeMvtTile(buf);
    tileCache.set(key, decoded);
    return decoded;
  }

  const allBuildings = [];
  const allRoads = [];
  const stats = {};

  for (const zcfg of ZONES) {
    const [south, west, north, east] = zcfg.bbox;
    const [txMin, tyMin] = lonLatToTile(west, north, z);
    const [txMax, tyMax] = lonLatToTile(east, south, z);

    const zoneBuildings = [];
    const zoneRoads = [];
    const seenCentroids = new Set();

    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        const layers = await getTile(tx, ty);

        // 1. Buildings layer (iterate ALL positive-area outer rings in MultiPolygons!)
        const bLayer = layers.building;
        if (bLayer) {
          for (const rawF of bLayer.rawFeatures) {
            const f = decodeMvtFeature(rawF, bLayer.keys, bLayer.values);
            if (f.geomType !== 3 || !f.rings.length) continue;

            for (const ring of f.rings) {
              if (!ring || ring.length < 3) continue;
              // Skip interior courtyard holes (in MVT screen Y-down coords, outer rings have positive shoelace area)
              if (signedArea(ring) <= 0) continue;

              const worldPts = [];
              for (const [px, py] of ring) {
                const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, bLayer.extent);
                worldPts.push(project(lat, lon, zcfg));
              }
              const pts = simplifyRing(worldPts, 0.35);
              if (pts.length < 3) continue;

              let cx = 0, cz = 0;
              for (const [wx, wz] of pts) { cx += wx; cz += wz; }
              cx /= pts.length;
              cz /= pts.length;

              if (cx < zcfg.clip.xMin || cx > zcfg.clip.xMax || cz < zcfg.clip.zMin || cz > zcfg.clip.zMax) continue;
              const area = Math.abs(signedArea(pts));
              if (area < 1.2) continue;

              const dedupKey = `${Math.round(cx)},${Math.round(cz)}`;
              if (seenCentroids.has(dedupKey)) continue;
              seenCentroids.add(dedupKey);

              const { h, a } = inferHeightAndArchetype(f.props, area, zcfg.id, cx, cz);
              zoneBuildings.push({ p: pts, h, a, z: zcfg.id, area });
            }
          }
        }

        // 2. Transportation (real secondary/tertiary roads!)
        const tLayer = layers.transportation;
        if (tLayer) {
          for (const rawF of tLayer.rawFeatures) {
            const f = decodeMvtFeature(rawF, tLayer.keys, tLayer.values);
            if (f.geomType !== 2) continue;
            const cls = f.props.class;
            if (!["primary", "secondary", "tertiary", "minor"].includes(cls)) continue;
            for (const line of f.rings) {
              if (line.length < 2) continue;
              const worldPts = [];
              for (const [px, py] of line) {
                const [lon, lat] = tileCoordToLonLat(tx, ty, z, px, py, tLayer.extent);
                const [wx, wz] = project(lat, lon, zcfg);
                if (wx >= zcfg.clip.xMin && wx <= zcfg.clip.xMax && wz >= zcfg.clip.zMin && wz <= zcfg.clip.zMax) {
                  worldPts.push([wx, wz]);
                }
              }
              const simp = simplifyRing(worldPts, 2.5);
              if (simp.length >= 2) {
                const w = cls === "primary" ? 6.2 : cls === "secondary" ? 4.8 : cls === "tertiary" ? 3.8 : 2.8;
                zoneRoads.push({ w, t: cls, p: simp });
              }
            }
          }
        }
      }
    }

    // Keep largest & tallest real Seoul structures cleanly up to zone budget
    zoneBuildings.sort((a, b) => (b.area + b.h * 2) - (a.area + a.h * 2));
    const kept = zoneBuildings.slice(0, zcfg.maxBuildings).map(({ area, ...rest }) => rest);
    allBuildings.push(...kept);
    allRoads.push(...zoneRoads.slice(0, 180));
    stats[zcfg.id] = { totalInTiles: zoneBuildings.length, kept: kept.length, roads: zoneRoads.length };
    console.log(`[OpenFreeMap] ${zcfg.id}: decoded ${zoneBuildings.length} real buildings -> kept ${kept.length}, roads ${zoneRoads.length}`);
  }

  const payload = {
    schemaVersion: 2,
    source: "OpenFreeMap / OpenStreetMap Vector Tiles z14 (ODbL)",
    generatedAt: new Date().toISOString(),
    worldSize: 960,
    stats,
    buildings: allBuildings,
    roads: allRoads,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`[DONE] Baked ${outPath} (${sizeKb} KB, ${allBuildings.length} REAL Seoul OSM buildings, ${allRoads.length} real OSM roads)`);
}

main().catch((err) => {
  console.error("[Baker Error]", err);
  process.exit(1);
});
