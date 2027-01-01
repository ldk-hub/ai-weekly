import * as THREE from "three";
import earcut from "earcut";

/**
 * Shared precision road/bridge geometry engine for both SeoulOSMBuilder
 * and SeoulHDDistrictBuilder (including Yeongdeungpo and all 9 new HD districts).
 *
 * Pure helpers (cleanPolyline, stitchRoadPolylines, subdividePolylineForTerrain,
 * detectRoadIntersections, isSegmentCoveredByMajorBridge) have zero DOM/WebGL
 * dependency so they can be unit-tested directly in Node.
 */

function isFinitePt(pt) {
  return Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]);
}

/**
 * Removes NaN/duplicate vertices and eliminates 180-degree spike reversals
 * that otherwise invert ribbon winding (bow-tie glitches).
 */
export function cleanPolyline(pts, minDist = 0.2) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const dedup = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!isFinitePt(p)) continue;
    const x = Number(p[0]);
    const z = Number(p[1]);
    if (dedup.length === 0) {
      dedup.push([x, z]);
      continue;
    }
    const prev = dedup[dedup.length - 1];
    if (Math.hypot(x - prev[0], z - prev[1]) >= minDist) {
      dedup.push([x, z]);
    }
  }
  if (dedup.length < 2) return [];

  // Remove back-and-forth hairpin spikes (dot < -0.94 on short reversals)
  const out = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const dx1 = b[0] - a[0];
    const dz1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dz2 = c[1] - b[1];
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const dot = (dx1 * dx2 + dz1 * dz2) / (l1 * l2);
    if (dot < -0.94 && Math.min(l1, l2) < 8.0) {
      continue;
    }
    out.push(b);
  }
  const last = dedup[dedup.length - 1];
  if (Math.hypot(last[0] - out[out.length - 1][0], last[1] - out[out.length - 1][1]) >= minDist * 0.5) {
    out.push(last);
  }
  return out.length >= 2 ? out : [];
}

function getRoadKey(road) {
  const cls = road.tier ?? road.cls ?? 0;
  const br = road.isBridge ? 1 : road.bridge ? 1 : 0;
  const ow = road.oneway ? 1 : 0;
  return `${cls}|${road.cls ?? cls}|${br}|${ow}|${Math.round((road.w || 0) * 4)}`;
}

function getRoadPts(road) {
  return Array.isArray(road.pts) ? road.pts : Array.isArray(road.p) ? road.p : [];
}

function endpointDir(pts, atStart) {
  if (pts.length < 2) return [1, 0];
  const a = atStart ? pts[0] : pts[pts.length - 1];
  const b = atStart ? pts[1] : pts[pts.length - 2];
  // Outward tangent pointing away from the road into the junction
  const dx = a[0] - b[0];
  const dz = a[1] - b[1];
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/**
 * Welds split MVT tile-boundary polylines sharing the same (cls/tier, isBridge, oneway)
 * only at non-junction degree-2 endpoints so intersections are preserved intact.
 */
export function stitchRoadPolylines(roads, { tol = 0.75, minDot = 0.35 } = {}) {
  if (!Array.isArray(roads) || roads.length === 0) return [];
  const items = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const pts = cleanPolyline(getRoadPts(r), 0.18);
    if (pts.length < 2) continue;
    items.push({
      ...r,
      pts,
      key: getRoadKey(r),
      used: false,
    });
  }
  if (items.length <= 1) return items.map(({ key, used, ...rest }) => rest);

  const cell = Math.max(tol * 2, 1.5);
  const endGrid = new Map();
  const addEnd = (idx, isStart, x, z) => {
    const gx = Math.floor(x / cell);
    const gz = Math.floor(z / cell);
    const k = `${gx},${gz}`;
    let arr = endGrid.get(k);
    if (!arr) {
      arr = [];
      endGrid.set(k, arr);
    }
    arr.push({ idx, isStart, x, z });
  };

  for (let i = 0; i < items.length; i++) {
    const pts = items[i].pts;
    addEnd(i, true, pts[0][0], pts[0][1]);
    addEnd(i, false, pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }

  const findCandidates = (idx, isStart, x, z) => {
    const gx0 = Math.floor(x / cell);
    const gz0 = Math.floor(z / cell);
    const out = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = endGrid.get(`${gx0 + dx},${gz0 + dz}`);
        if (!list) continue;
        for (const e of list) {
          if (Math.hypot(e.x - x, e.z - z) <= tol) {
            out.push(e);
          }
        }
      }
    }
    return out;
  };

  // Precompute global endpoint degree (across ALL classes) to protect intersections
  const degreeCache = new Map();
  const isDegree2Match = (idxA, startA, idxB, startB) => {
    const itemA = items[idxA];
    const itemB = items[idxB];
    if (itemA.used || itemB.used || idxA === idxB) return false;
    if (itemA.key !== itemB.key) return false;
    const pA = startA ? itemA.pts[0] : itemA.pts[itemA.pts.length - 1];
    const pB = startB ? itemB.pts[0] : itemB.pts[itemB.pts.length - 1];
    const kA = `${idxA}:${startA ? 0 : 1}`;
    let degA = degreeCache.get(kA);
    if (degA === undefined) {
      degA = findCandidates(idxA, startA, pA[0], pA[1]).length;
      degreeCache.set(kA, degA);
    }
    const kB = `${idxB}:${startB ? 0 : 1}`;
    let degB = degreeCache.get(kB);
    if (degB === undefined) {
      degB = findCandidates(idxB, startB, pB[0], pB[1]).length;
      degreeCache.set(kB, degB);
    }
    if (degA !== 2 || degB !== 2) return false;

    // Outward tangents must point nearly opposite (dot(outA, -outB) >= minDot)
    const dirA = endpointDir(itemA.pts, startA);
    const dirB = endpointDir(itemB.pts, startB);
    const alignDot = -(dirA[0] * dirB[0] + dirA[1] * dirB[1]);
    return alignDot >= minDot;
  };

  const results = [];
  for (let i = 0; i < items.length; i++) {
    const seed = items[i];
    if (seed.used) continue;
    seed.used = true;
    let chain = seed.pts.slice();

    // Extend forward from tail
    let extending = true;
    while (extending) {
      extending = false;
      const tail = chain[chain.length - 1];
      const prev = chain[chain.length - 2];
      const outDir = (() => {
        const dx = tail[0] - prev[0];
        const dz = tail[1] - prev[1];
        const l = Math.hypot(dx, dz) || 1;
        return [dx / l, dz / l];
      })();
      const cands = findCandidates(i, false, tail[0], tail[1]);
      if (cands.length !== 2) break;
      for (const c of cands) {
        if (c.idx === i || items[c.idx].used) continue;
        const other = items[c.idx];
        if (other.key !== seed.key) continue;
        // Skip reversing oneway streets
        if (seed.oneway && !c.isStart) continue;
        const dirB = endpointDir(other.pts, c.isStart);
        const alignDot = -(outDir[0] * dirB[0] + outDir[1] * dirB[1]);
        if (alignDot < minDot) continue;
        const pB = c.isStart ? other.pts[0] : other.pts[other.pts.length - 1];
        const kB = `${c.idx}:${c.isStart ? 0 : 1}`;
        let degB = degreeCache.get(kB);
        if (degB === undefined) {
          degB = findCandidates(c.idx, c.isStart, pB[0], pB[1]).length;
          degreeCache.set(kB, degB);
        }
        if (degB !== 2) continue;

        other.used = true;
        const seg = c.isStart ? other.pts.slice(1) : other.pts.slice(0, -1).reverse();
        chain.push(...seg);
        extending = true;
        break;
      }
    }

    // Extend backward from head
    extending = true;
    while (extending) {
      extending = false;
      const head = chain[0];
      const next = chain[1];
      const outDir = (() => {
        const dx = head[0] - next[0];
        const dz = head[1] - next[1];
        const l = Math.hypot(dx, dz) || 1;
        return [dx / l, dz / l];
      })();
      const cands = findCandidates(i, true, head[0], head[1]);
      if (cands.length !== 2) break;
      for (const c of cands) {
        if (c.idx === i || items[c.idx].used) continue;
        const other = items[c.idx];
        if (other.key !== seed.key) continue;
        if (seed.oneway && c.isStart) continue;
        const dirB = endpointDir(other.pts, c.isStart);
        const alignDot = -(outDir[0] * dirB[0] + outDir[1] * dirB[1]);
        if (alignDot < minDot) continue;
        const pB = c.isStart ? other.pts[0] : other.pts[other.pts.length - 1];
        const kB = `${c.idx}:${c.isStart ? 0 : 1}`;
        let degB = degreeCache.get(kB);
        if (degB === undefined) {
          degB = findCandidates(c.idx, c.isStart, pB[0], pB[1]).length;
          degreeCache.set(kB, degB);
        }
        if (degB !== 2) continue;

        other.used = true;
        const seg = c.isStart ? other.pts.slice(1).reverse() : other.pts.slice(0, -1);
        chain = seg.concat(chain);
        extending = true;
        break;
      }
    }

    const { key, used, ...rest } = seed;
    const cleaned = cleanPolyline(chain, 0.18);
    if (cleaned.length >= 2) {
      if (Array.isArray(rest.p) && !Array.isArray(rest.pts)) {
        results.push({ ...rest, p: cleaned });
      } else {
        results.push({ ...rest, pts: cleaned });
      }
    }
  }

  return results;
}

/**
 * Subdivides long road segments on sloped or water-adjacent terrain so road
 * ribbons conform smoothly to hills (Namsan/Bugaksan) and river embankments.
 */
export function subdividePolylineForTerrain(pts, maxSegLen = 10, shouldSubdivideFn = null) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist > maxSegLen && (!shouldSubdivideFn || shouldSubdivideFn(a[0], a[1], b[0], b[1], dist))) {
      const steps = Math.min(24, Math.ceil(dist / maxSegLen));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    out.push(b);
  }
  return out;
}

/** Cut only the submerged portions of a surface way and keep both banks. */
export function splitStreetOnDryLand(pts, sampleWater) {
  const dense = subdividePolylineForTerrain(pts, 7);
  if (!dense.some(([x, z]) => sampleWater(x, z) < -0.55)) return [pts];
  const pieces = [];
  let piece = [];
  let prev = null;
  let wasDry = false;
  for (const p of dense) {
    const dry = sampleWater(p[0], p[1]) >= -0.55;
    if (prev && dry !== wasDry) {
      let land = dry ? p : prev;
      let water = dry ? prev : p;
      for (let step = 0; step < 6; step++) {
        const mid = [(land[0] + water[0]) * 0.5, (land[1] + water[1]) * 0.5];
        if (sampleWater(mid[0], mid[1]) >= -0.55) land = mid;
        else water = mid;
      }
      piece.push(land);
      if (!dry) {
        if (piece.length > 1) pieces.push(piece);
        piece = [];
      }
    }
    if (dry) piece.push(p);
    prev = p;
    wasDry = dry;
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

function normalizeGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== "position" && attr !== "normal" && attr !== "uv") {
      g.deleteAttribute(attr);
    }
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

/**
 * Clips a polyline outside a list of axis-aligned boxes (shrunk inward by borderPad so
 * outer roads cleanly butt-join HD district roads without deep overlapping corridors).
 */
export function clipPolylineOutsideBoxes(pts, boxes, borderPad = 2.0) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  if (!Array.isArray(boxes) || !boxes.length) return [pts];

  const isInsideAny = (x, z) => {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b) continue;
      if (x > b.minX + borderPad && x < b.maxX - borderPad && z > b.minZ + borderPad && z < b.maxZ - borderPad) {
        return true;
      }
    }
    return false;
  };

  // Sample each segment into sub-pieces when crossing a box boundary so roads stop cleanly at borders
  const chunks = [];
  let cur = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = dist > 6 ? Math.min(20, Math.ceil(dist / 4)) : 1;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const in0 = isInsideAny(p0[0], p0[1]);
      const in1 = isInsideAny(p1[0], p1[1]);
      if (!in0 && !in1) {
        if (!cur.length) cur.push(p0);
        cur.push(p1);
      } else if (!in0 && in1) {
        // Binary search exact crossing exit point
        let lo = 0, hi = 1;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) * 0.5;
          if (isInsideAny(p0[0] + (p1[0] - p0[0]) * mid, p0[1] + (p1[1] - p0[1]) * mid)) hi = mid;
          else lo = mid;
        }
        const edge = [p0[0] + (p1[0] - p0[0]) * lo, p0[1] + (p1[1] - p0[1]) * lo];
        if (!cur.length) cur.push(p0);
        cur.push(edge);
        if (cur.length >= 2) chunks.push(cur);
        cur = [];
      } else if (in0 && !in1) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) * 0.5;
          if (isInsideAny(p0[0] + (p1[0] - p0[0]) * mid, p0[1] + (p1[1] - p0[1]) * mid)) lo = mid;
          else hi = mid;
        }
        const edge = [p0[0] + (p1[0] - p0[0]) * hi, p0[1] + (p1[1] - p0[1]) * hi];
        cur = [edge, p1];
      }
    }
  }
  if (cur.length >= 2) chunks.push(cur);
  return chunks.map((c) => cleanPolyline(c, 0.25)).filter((c) => c.length >= 2);
}

/**
 * Removes tiny disconnected dead-end micro-stubs (length < minLen with endpoint degree <= 1)
 * that otherwise clutter roads with flickering scraps.
 */
export function filterMicroRoadStubs(roads, minLen = 3.5) {
  if (!Array.isArray(roads) || !roads.length) return [];
  const degMap = new Map();
  const keyOf = (pt) => `${Math.round(pt[0])},${Math.round(pt[1])}`;
  for (let i = 0; i < roads.length; i++) {
    const pts = getRoadPts(roads[i]);
    if (pts.length < 2) continue;
    const k0 = keyOf(pts[0]);
    const k1 = keyOf(pts[pts.length - 1]);
    degMap.set(k0, (degMap.get(k0) || 0) + 1);
    degMap.set(k1, (degMap.get(k1) || 0) + 1);
  }
  const out = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const pts = getRoadPts(r);
    if (pts.length < 2) continue;
    if (!r.isBridge && !r.bridge) {
      let len = 0;
      for (let j = 0; j < pts.length - 1; j++) len += Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
      if (len < minLen) {
        const d0 = degMap.get(keyOf(pts[0])) || 0;
        const d1 = degMap.get(keyOf(pts[pts.length - 1])) || 0;
        if (d0 <= 1 && d1 <= 1) continue;
      }
    }
    out.push(r);
  }
  return out;
}

/**
 * Builds a twist-free, miter-clamped road or 3D box-deck bridge ribbon BufferGeometry
 * with bevel corner fans at sharp bends (dot < 0.25), cross-slope clamping, optional
 * side curb skirts, guaranteed +Y top normals, and continuous metric UVs.
 */
export function buildCleanRoadRibbonGeo(
  rawPts,
  halfW,
  {
    elevFn = null,
    groundHFn = null,
    yOff = 0.16,
    yJitter = 0,
    uvScale = 0.12,
    maxMiter = 1.65,
    halfWidths = null,
    addSkirt = false,
    skirtDepth = 0.55,
    isBridge = false,
    bridgeThickness = 0.55,
  } = {}
) {
  const pts = cleanPolyline(rawPts, 0.15);
  if (pts.length < 2) return null;
  const effYOff = yOff + (Number.isFinite(yJitter) ? yJitter : 0);

  const n = pts.length;
  const hw = Math.max(0.25, Number(halfW) || 1.5);
  const sourceIndices = [];
  if (elevFn || halfWidths) {
    let source = 0;
    for (const [x, z] of pts) {
      while (source < rawPts.length - 1 && (rawPts[source]?.[0] !== x || rawPts[source]?.[1] !== z)) source++;
      sourceIndices.push(source);
    }
  }
  const widthAt = (i) => Math.max(0.25, halfWidths?.[sourceIndices[i]] ?? hw);
  const segDirs = [];
  const segRight = [];
  const cumDist = new Float64Array(n);

  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dz = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    segDirs.push([tx, tz]);
    // Right vector in XZ so top face winding gives +Y normal
    segRight.push([-tz, tx]);
    cumDist[i + 1] = cumDist[i] + len;
  }

  const sampleCenterY = (x, z, idx) => {
    if (elevFn) return Number(elevFn(x, z, sourceIndices[idx])) + effYOff;
    if (groundHFn) return Number(groundHFn(x, z)) + effYOff;
    return effYOff;
  };

  const sampleEdgeHeights = (lx, lz, rx, rz, cx, cz, idx) => {
    const cy = sampleCenterY(cx, cz, idx);
    if (isBridge || !groundHFn) {
      return [cy, cy];
    }
    const gL = Number(groundHFn(lx, lz)) + effYOff;
    const gR = Number(groundHFn(rx, rz)) + effYOff;
    const maxTilt = widthAt(idx) * 0.16;
    // Slight adaptive lift on steeper side slopes prevents terrain triangle poke-through
    const crossSlope = Math.abs(gL - gR) / Math.max(0.5, hw * 2);
    const slopeLift = crossSlope > 0.04 ? Math.min(0.24, crossSlope * 1.4) : 0;
    const yL = Math.max(gL - 0.035, cy - maxTilt, Math.min(cy + maxTilt, gL)) + slopeLift;
    const yR = Math.max(gR - 0.035, cy - maxTilt, Math.min(cy + maxTilt, gR)) + slopeLift;
    return [yL, yR];
  };

  const positions = [];
  const normals = [];
  const uvs = [];

  const pushTri = (a, b, c, nrm, ua, ub, uc) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    normals.push(nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  const pushQuadUp = (l0, r0, l1, r1, v0, v1) => {
    // Verify upward winding via cross((l1-l0), (r0-l0)) -> should have positive Y
    const ux = r0[0] - l0[0];
    const uz = r0[2] - l0[2];
    const vx = l1[0] - l0[0];
    const vz = l1[2] - l0[2];
    const crossY = vz * ux - vx * uz;
    const dy = (l1[1] + r1[1] - l0[1] - r0[1]) * 0.5;
    const crossRise = (r0[1] + r1[1] - l0[1] - l1[1]) * 0.5;
    const signedY = Math.abs(crossY);
    const normalX = (uz * dy - vz * crossRise) * Math.sign(crossY);
    const normalZ = (vx * crossRise - ux * dy) * Math.sign(crossY);
    const length = Math.hypot(normalX, signedY, normalZ);
    const nrm = length > 1e-5 ? [normalX / length, signedY / length, normalZ / length] : [0, 1, 0];
    if (crossY >= 0) {
      pushTri(l0, l1, r1, nrm, [0, v0], [0, v1], [1, v1]);
      pushTri(l0, r1, r0, nrm, [0, v0], [1, v1], [1, v0]);
    } else {
      pushTri(l0, r1, l1, nrm, [0, v0], [1, v1], [0, v1]);
      pushTri(l0, r0, r1, nrm, [0, v0], [1, v0], [1, v1]);
    }
  };

  const pushSideQuad = (top0, top1, bot0, bot1, outNx, outNz, v0, v1) => {
    const nrm = [outNx, 0, outNz];
    const ux = top1[0] - top0[0];
    const uy = top1[1] - top0[1];
    const uz = top1[2] - top0[2];
    const vx = bot0[0] - top0[0];
    const vy = bot0[1] - top0[1];
    const vz = bot0[2] - top0[2];
    const cx = uy * vz - uz * vy;
    const cz = ux * vy - uy * vx;
    if (cx * outNx + cz * outNz >= 0) {
      pushTri(top0, top1, bot1, nrm, [0, v0], [0, v1], [1, v1]);
      pushTri(top0, bot1, bot0, nrm, [0, v0], [1, v1], [1, v0]);
    } else {
      pushTri(top0, bot1, top1, nrm, [0, v0], [1, v1], [0, v1]);
      pushTri(top0, bot0, bot1, nrm, [0, v0], [1, v0], [1, v1]);
    }
  };

  // Precompute per-segment endpoints (left/right) with clamped miter at gentle bends
  // and split bevel corners at sharp bends (dot < 0.25)
  const segLeftPts = new Array(n - 1);
  const segRightPts = new Array(n - 1);
  const sharpCorners = [];

  for (let i = 0; i < n - 1; i++) {
    const [r0x, r0z] = segRight[i];
    const a = pts[i];
    const b = pts[i + 1];
    const aWidth = widthAt(i);
    const bWidth = widthAt(i + 1);
    segLeftPts[i] = [[a[0] - r0x * aWidth, a[1] - r0z * aWidth], [b[0] - r0x * bWidth, b[1] - r0z * bWidth]];
    segRightPts[i] = [[a[0] + r0x * aWidth, a[1] + r0z * aWidth], [b[0] + r0x * bWidth, b[1] + r0z * bWidth]];
  }

  for (let i = 1; i < n - 1; i++) {
    const [t0x, t0z] = segDirs[i - 1];
    const [t1x, t1z] = segDirs[i];
    const dot = t0x * t1x + t0z * t1z;
    const [cx, cz] = pts[i];

    if (dot >= 0.25) {
      // Miter normal = normalized average of adjacent right normals
      const [r0x, r0z] = segRight[i - 1];
      const [r1x, r1z] = segRight[i];
      let mx = r0x + r1x;
      let mz = r0z + r1z;
      const mLen = Math.hypot(mx, mz);
      if (mLen > 1e-4) {
        mx /= mLen;
        mz /= mLen;
        const cosHalf = Math.max(1 / maxMiter, mx * r0x + mz * r0z);
        const cornerWidth = widthAt(i);
        const miterW = Math.min(cornerWidth * maxMiter, cornerWidth / cosHalf);
        const lx = cx - mx * miterW;
        const lz = cz - mz * miterW;
        const rx = cx + mx * miterW;
        const rz = cz + mz * miterW;
        segLeftPts[i - 1][1] = [lx, lz];
        segLeftPts[i][0] = [lx, lz];
        segRightPts[i - 1][1] = [rx, rz];
        segRightPts[i][0] = [rx, rz];
      }
    } else {
      // Sharp corner: leave segment ends clean and insert a rounded bevel fan on the outer edge
      const crossY = t0z * t1x - t0x * t1z;
      sharpCorners.push({ idx: i, cx, cz, crossY, v: cumDist[i] * uvScale });
    }
  }

  const downDepth = isBridge ? bridgeThickness : skirtDepth;

  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const l0xz = segLeftPts[i][0];
    const r0xz = segRightPts[i][0];
    const l1xz = segLeftPts[i][1];
    const r1xz = segRightPts[i][1];

    const [yL0, yR0] = sampleEdgeHeights(l0xz[0], l0xz[1], r0xz[0], r0xz[1], a[0], a[1], i);
    const [yL1, yR1] = sampleEdgeHeights(l1xz[0], l1xz[1], r1xz[0], r1xz[1], b[0], b[1], i + 1);

    const l0 = [l0xz[0], yL0, l0xz[1]];
    const r0 = [r0xz[0], yR0, r0xz[1]];
    const l1 = [l1xz[0], yL1, l1xz[1]];
    const r1 = [r1xz[0], yR1, r1xz[1]];

    const v0 = cumDist[i] * uvScale;
    const v1 = cumDist[i + 1] * uvScale;
    pushQuadUp(l0, r0, l1, r1, v0, v1);

    if (addSkirt || isBridge) {
      const [rx, rz] = segRight[i];
      const bl0 = [l0[0], l0[1] - downDepth, l0[2]];
      const br0 = [r0[0], r0[1] - downDepth, r0[2]];
      const bl1 = [l1[0], l1[1] - downDepth, l1[2]];
      const br1 = [r1[0], r1[1] - downDepth, r1[2]];
      pushSideQuad(l0, l1, bl0, bl1, -rx, -rz, v0, v1);
      pushSideQuad(r0, r1, br0, br1, rx, rz, v0, v1);

      if (isBridge) {
        // Underside face (-Y normal)
        const nDown = [0, -1, 0];
        pushTri(bl0, br1, bl1, nDown, [0, v0], [1, v1], [0, v1]);
        pushTri(bl0, br0, br1, nDown, [0, v0], [1, v0], [1, v1]);
      }
    }
  }

  // Insert smooth bevel/arc fans on sharp outer corners (dot < 0.25)
  for (const sc of sharpCorners) {
    const i = sc.idx;
    const cy = sampleCenterY(sc.cx, sc.cz, i);
    const center = [sc.cx, cy, sc.cz];
    const [r0x, r0z] = segRight[i - 1];
    const [r1x, r1z] = segRight[i];
    const cornerWidth = widthAt(i);
    // Choose outer normal side
    const side = sc.crossY >= 0 ? 1 : -1;
    const a0 = Math.atan2(r0z * side, r0x * side);
    const a1 = Math.atan2(r1z * side, r1x * side);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      const ang0 = a0 + (da * s) / steps;
      const ang1 = a0 + (da * (s + 1)) / steps;
      const p0x = sc.cx + Math.cos(ang0) * cornerWidth;
      const p0z = sc.cz + Math.sin(ang0) * cornerWidth;
      const p1x = sc.cx + Math.cos(ang1) * cornerWidth;
      const p1z = sc.cz + Math.sin(ang1) * cornerWidth;
      const p0 = [p0x, cy, p0z];
      const p1 = [p1x, cy, p1z];
      const ux = p0[0] - center[0];
      const uz = p0[2] - center[2];
      const vx = p1[0] - center[0];
      const vz = p1[2] - center[2];
      const nY = vz * ux - vx * uz;
      if (nY >= 0) {
        pushTri(center, p1, p0, [0, 1, 0], [0.5, sc.v], [0.85, sc.v], [0.15, sc.v]);
      } else {
        pushTri(center, p0, p1, [0, 1, 0], [0.5, sc.v], [0.15, sc.v], [0.85, sc.v]);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return normalizeGeo(geo);
}

/** Paved sidewalk strips stop at carriageways instead of running across junctions. */
export function buildRoadsideWalkways(road, pts, halfW, walkWidth, height, streetIndex) {
  const walkingGeos = [];
  const offset = halfW + walkWidth * 0.5 + 0.02;
  const canIntersect = (other) => other !== road && !other.isBridge && !other.bridge;
  for (const side of [-1, 1]) {
    let strip = [];
    const flush = () => {
      const g = buildCleanRoadRibbonGeo(strip, walkWidth * 0.5, {
        groundHFn: height, yOff: 0.235, uvScale: 0.5, maxMiter: 1.45, addSkirt: true, skirtDepth: 0.15,
      });
      if (g) walkingGeos.push(g);
      strip = [];
    };
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.15) continue;
      const x = pts[i][0] - (dz / len) * offset * side;
      const z = pts[i][1] + (dx / len) * offset * side;
      const blocked = streetIndex.clearance(x, z, canIntersect) < walkWidth * 0.52;
      if (blocked) flush();
      else strip.push([x, z]);
    }
    flush();
  }
  return walkingGeos;
}

/**
 * Detects real street intersections (3+ meeting road segments or 2+ major arterials)
 * via 1.0u grid snapping so asphalt junction pads cleanly bridge V-gaps.
 */
export function detectRoadIntersections(roads, bounds = null) {
  if (!Array.isArray(roads) || roads.length === 0) return [];
  const buckets = new Map();
  const snap = (v) => Math.round(v);

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    const isBridge = Boolean(r.isBridge || r.bridge);
    const tier = r.tier || (r.cls !== undefined ? (r.cls <= 1 ? "brt_arterial" : r.cls <= 3 ? "arterial" : "local") : "local");
    if (isBridge || tier === "overpass" || tier === "pedestrian") continue;
    const w = Number(r.w) || 3.2;
    const pts = getRoadPts(r);
    if (pts.length < 2) continue;

    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (bounds && (px < bounds.minX || px > bounds.maxX || pz < bounds.minZ || pz > bounds.maxZ)) continue;
      const isEndpoint = i === 0 || i === pts.length - 1;
      const k = `${snap(px)},${snap(pz)}`;
      let entry = buckets.get(k);
      if (!entry) {
        entry = { sumX: 0, sumZ: 0, count: 0, roadSet: new Set(), majorCount: 0, maxW: 0, maxRank: 0, tier: "local" };
        buckets.set(k, entry);
      }
      entry.sumX += px;
      entry.sumZ += pz;
      entry.count++;
      if (!entry.roadSet.has(rIdx)) {
        entry.roadSet.add(rIdx);
        // Weight degree higher when meeting at an interior vertex
        entry.deg = (entry.deg || 0) + (isEndpoint ? 1 : 2);
        const rk = tier === "brt_arterial" ? 4 : tier === "arterial" ? 3 : tier === "collector" ? 2 : 1;
        if (rk >= 3) entry.majorCount++;
        if (rk > entry.maxRank) {
          entry.maxRank = rk;
          entry.tier = tier;
        }
        if (w > entry.maxW) entry.maxW = w;
      }
    }
  }

  const out = [];
  for (const e of buckets.values()) {
    if (e.roadSet.size < 2) continue;
    const isJunction = (e.deg || 0) >= 3 || e.majorCount >= 2;
    if (!isJunction) continue;
    out.push({
      x: Math.round((e.sumX / e.count) * 10) / 10,
      z: Math.round((e.sumZ / e.count) * 10) / 10,
      r: Math.round(Math.max(1.5, Math.min(5.8, e.maxW * 0.56 + 0.55)) * 100) / 100,
      tier: e.tier,
    });
  }
  return out;
}

/**
 * Checks whether a road/bridge polyline segment overlaps one of the 17 primary
 * Han River / Saetgang resolved bridges (inside the bridge span + small pad).
 * Used to suppress duplicate OSM bridge slivers without dropping approach roads.
 */
export function isSegmentCoveredByMajorBridge(pts, resolvedBridges, lateralPad = 9.0, endPad = 6.0) {
  if (!Array.isArray(pts) || pts.length < 2 || !Array.isArray(resolvedBridges) || !resolvedBridges.length) {
    return false;
  }
  let insideCount = 0;
  let sampleCount = 0;
  const checkPt = (x, z) => {
    sampleCount++;
    for (const rb of resolvedBridges) {
      if (
        x < rb.minX - lateralPad ||
        x > rb.maxX + lateralPad ||
        z < rb.minZ - lateralPad ||
        z > rb.maxZ + lateralPad
      ) {
        continue;
      }
      const rx = x - rb.x1;
      const rz = z - rb.z1;
      const s = rx * rb.ux + rz * rb.uz;
      if (s < rb.deckStart - endPad || s > rb.deckEnd + endPad) continue;
      const perp = Math.abs(rx * -rb.uz + rz * rb.ux);
      if (perp <= (rb.width || 10.6) * 0.5 + lateralPad) {
        insideCount++;
        return;
      }
    }
  };

  for (let i = 0; i < pts.length; i++) {
    checkPt(pts[i][0], pts[i][1]);
    if (i < pts.length - 1) {
      checkPt((pts[i][0] + pts[i + 1][0]) * 0.5, (pts[i][1] + pts[i + 1][1]) * 0.5);
    }
  }
  return sampleCount > 0 && insideCount / sampleCount >= 0.55;
}

/**
 * Checks whether an OSM water-crossing bridge/ramp segment sits parallel to or
 * overlapping one of the 17 primary Han River / Saetgang bridges so split dual
 * carriageways and IC ramps do not render as ghost secondary decks over water.
 */
export function isWaterBridgeRedundantWithMajor(
  pts,
  resolvedBridges,
  sampleRiverFn,
  { lateralPad = 36, endPad = 20 } = {}
) {
  if (!Array.isArray(pts) || pts.length < 2 || !Array.isArray(resolvedBridges) || !resolvedBridges.length) {
    return false;
  }
  const hasWaterFn = typeof sampleRiverFn === "function";
  for (let i = 0; i < pts.length; i++) {
    const check = (x, z) => {
      if (hasWaterFn && sampleRiverFn(x, z) >= -0.35) return false;
      for (const rb of resolvedBridges) {
        if (
          x < rb.minX - lateralPad ||
          x > rb.maxX + lateralPad ||
          z < rb.minZ - lateralPad ||
          z > rb.maxZ + lateralPad
        ) {
          continue;
        }
        const rx = x - rb.x1;
        const rz = z - rb.z1;
        const s = rx * rb.ux + rz * rb.uz;
        if (s < rb.deckStart - endPad || s > rb.deckEnd + endPad) continue;
        const perp = Math.abs(rx * -rb.uz + rz * rb.ux);
        if (perp <= (rb.width || 10.6) * 0.5 + lateralPad) return true;
      }
      return false;
    };
    if (check(pts[i][0], pts[i][1])) return true;
    if (i < pts.length - 1 && check((pts[i][0] + pts[i + 1][0]) * 0.5, (pts[i][1] + pts[i + 1][1]) * 0.5)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an OSM bridge ribbon (not matched to any of the 17 primary bridges)
 * is a stray riverside viaduct running across carved deep Han River water
 * (e.g. Olympicdaero viaduct parallel to Yeouido/Mapo/Seogang north shoreline).
 */
export function isStrayDeepRiverBridge(pts, sampleRiverFn, { deepThreshold = -0.75, minDeepFrac = 0.4 } = {}) {
  if (!Array.isArray(pts) || pts.length < 2 || typeof sampleRiverFn !== "function") return false;
  let deep = 0;
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    total++;
    if (sampleRiverFn(pts[i][0], pts[i][1]) < deepThreshold) deep++;
    if (i < pts.length - 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      const mz = (pts[i][1] + pts[i + 1][1]) * 0.5;
      total++;
      if (sampleRiverFn(mx, mz) < deepThreshold) deep++;
    }
  }
  return total > 0 && deep / total >= minDeepFrac;
}

/**
 * Andrew's monotone chain 2D convex hull (CCW) for clean dual-carriageway intersection pads.
 */
function convexHull2D(pts) {
  if (pts.length <= 3) return pts.slice();
  const sorted = pts.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Builds true polygonized intersection asphalt patches (3-to-6-way road arm corners)
 * with nearby dual-carriageway corner clustering (clusterDist) + convex hull + `earcut`,
 * cleanly masking crossing lane markings inside 4-way dual-carriageway junctions!
 */
export function buildIntersectionPolygonGeo(
  intersections,
  roads,
  groundHFn = null,
  { yOff = 0.232, uvScale = 0.12, maxCount = 3000, armPad = 0.08, clusterDist = 6.5, maxClusterRadius = 8.5 } = {}
) {
  if (!Array.isArray(intersections) || !intersections.length) return null;
  const roadList = Array.isArray(roads) ? roads : [];
  const validNodes = [];
  const cap = Math.min(intersections.length, maxCount);
  for (let i = 0; i < cap; i++) {
    const ix = intersections[i];
    if (ix && Number.isFinite(ix.x) && Number.isFinite(ix.z)) validNodes.push(ix);
  }
  if (!validNodes.length) return null;

  // Spatial grid of road segments for fast O(1) junction-arm gathering
  const cell = 14;
  const segGrid = new Map();
  for (let i = 0; i < roadList.length; i++) {
    const r = roadList[i];
    if (r?.isBridge || r?.bridge || r?.tier === "overpass" || r?.tier === "pedestrian") continue;
    const pts = getRoadPts(r);
    if (pts.length < 2) continue;
    const hw = Math.max(0.8, Math.min(4.8, (Number(r.w) || 3.2) * 0.5));
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j];
      const b = pts[j + 1];
      if (!isFinitePt(a) || !isFinitePt(b)) continue;
      const minGx = Math.floor((Math.min(a[0], b[0]) - hw - 4) / cell);
      const maxGx = Math.floor((Math.max(a[0], b[0]) + hw + 4) / cell);
      const minGz = Math.floor((Math.min(a[1], b[1]) - hw - 4) / cell);
      const maxGz = Math.floor((Math.max(a[1], b[1]) + hw + 4) / cell);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const k = `${gx},${gz}`;
          let arr = segGrid.get(k);
          if (!arr) { arr = []; segGrid.set(k, arr); }
          arr.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw });
        }
      }
    }
  }

  // 계층별 교차로 클러스터링: 간선/분리차로 사거리는 하나의 아스팔트 패드로 통합하고,
  // 이면도로/골목 노드는 인접 대지·보도를 덮지 않도록 좁은 반경으로만 병합한다.
  const isMajorNode = (nd) =>
    nd.tier === "brt_arterial" || nd.tier === "arterial" || (Number(nd.r) || 0) >= 3.2;

  const useCluster = Number.isFinite(clusterDist) && clusterDist > 0;
  const clusters = [];
  if (useCluster) {
    const nCell = Math.max(6, clusterDist);
    const nodeGrid = new Map();
    for (let i = 0; i < validNodes.length; i++) {
      const k = `${Math.floor(validNodes[i].x / nCell)},${Math.floor(validNodes[i].z / nCell)}`;
      let arr = nodeGrid.get(k);
      if (!arr) { arr = []; nodeGrid.set(k, arr); }
      arr.push(i);
    }
    const visited = new Uint8Array(validNodes.length);
    for (let i = 0; i < validNodes.length; i++) {
      if (visited[i]) continue;
      visited[i] = 1;
      const seed = validNodes[i];
      const seedIsMajor = isMajorNode(seed);
      const mergeDist = seedIsMajor ? clusterDist : Math.min(clusterDist, 3.2);
      const maxRadius = seedIsMajor ? maxClusterRadius : 4.2;
      const maxGroup = seedIsMajor ? 4 : 2;
      const group = [seed];
      const q = [i];
      while (q.length && group.length < maxGroup) {
        const curIdx = q.shift();
        const cur = validNodes[curIdx];
        const gx0 = Math.floor(cur.x / nCell);
        const gz0 = Math.floor(cur.z / nCell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = nodeGrid.get(`${gx0 + dx},${gz0 + dz}`);
            if (!list) continue;
            for (const ni of list) {
              if (visited[ni] || group.length >= maxGroup) continue;
              const cand = validNodes[ni];
              if (isMajorNode(cand) !== seedIsMajor) continue;
              if (
                Math.hypot(cand.x - cur.x, cand.z - cur.z) <= mergeDist &&
                Math.hypot(cand.x - seed.x, cand.z - seed.z) <= maxRadius
              ) {
                visited[ni] = 1;
                group.push(cand);
                q.push(ni);
              }
            }
          }
        }
      }
      clusters.push(group);
    }
  } else {
    for (const nd of validNodes) clusters.push([nd]);
  }

  const positions = [];
  const normals = [];
  const uvs = [];

  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const group = clusters[cIdx];
    let sumX = 0, sumZ = 0;
    for (const nd of group) {
      sumX += nd.x;
      sumZ += nd.z;
    }
    const gcx = sumX / group.length;
    const gcz = sumZ / group.length;
    const cy = (groundHFn ? Number(groundHFn(gcx, gcz)) : 0) + yOff;

    const ringPts = [];
    for (const ix of group) {
      const cx = ix.x;
      const cz = ix.z;
      const baseR = Math.max(1.4, Math.min(5.8, Number(ix.r) || 2.8));
      const major = isMajorNode(ix);
      const list = segGrid.get(`${Math.floor(cx / cell)},${Math.floor(cz / cell)}`) || [];
      const armDirs = [];
      for (let s = 0; s < list.length; s++) {
        const seg = list[s];
        const dx = seg.bx - seg.ax;
        const dz = seg.bz - seg.az;
        const len = Math.hypot(dx, dz);
        if (len < 0.25) continue;
        const ux = dx / len;
        const uz = dz / len;
        const along = Math.max(0, Math.min(len, (cx - seg.ax) * ux + (cz - seg.az) * uz));
        const x = seg.ax + ux * along;
        const z = seg.az + uz * along;
        const tolerance = major ? Math.min(1.65, seg.hw * 0.65 + 0.25) : 0.62;
        if (Math.hypot(x - cx, z - cz) > tolerance) continue;
        for (const [side, available] of [[-1, along], [1, len - along]]) {
          if (available < 0.22 || armDirs.some((d) => (d.ux * ux + d.uz * uz) * side > 0.94)) continue;
          const reach = Math.min(available + 0.10, major ? Math.min(3.2, Math.max(baseR * 0.65, seg.hw + 0.20)) : seg.hw + 0.22);
          armDirs.push({ x, z, ux: ux * side, uz: uz * side, hw: seg.hw, reach });
        }
      }
      if (!major && group.length === 1 && armDirs.length === 2
        && armDirs[0].ux * armDirs[1].ux + armDirs[0].uz * armDirs[1].uz < -0.96) continue;
      for (const { x, z, ux, uz, hw, reach } of armDirs) {
        const rx = -uz;
        const rz = ux;
        const edgeW = hw + armPad;
        ringPts.push([x + ux * reach - rx * edgeW, z + uz * reach - rz * edgeW]);
        ringPts.push([x + ux * reach + rx * edgeW, z + uz * reach + rz * edgeW]);
      }

      if (armDirs.length === 1 || !roadList.length) {
        const radius = armDirs[0] ? Math.min(baseR, armDirs[0].hw + 0.12) : baseR;
        const sides = 6;
        for (let k = 0; k < sides; k++) {
          const ang = (k / sides) * Math.PI * 2;
          ringPts.push([cx + Math.cos(ang) * radius, cz + Math.sin(ang) * radius]);
        }
      }
    }

    // Use Andrew's convex hull for multi-node clusters (covers central cross-hole cleanly!)
    let poly;
    if (group.length >= 2) {
      poly = convexHull2D(ringPts);
    } else {
      ringPts.sort((a, b) => Math.atan2(a[1] - gcz, a[0] - gcx) - Math.atan2(b[1] - gcz, b[0] - gcx));
      poly = [];
      for (let k = 0; k < ringPts.length; k++) {
        const p = ringPts[k];
        if (!poly.length || Math.hypot(p[0] - poly[poly.length - 1][0], p[1] - poly[poly.length - 1][1]) >= 0.25) {
          poly.push(p);
        }
      }
      if (poly.length >= 3 && Math.hypot(poly[0][0] - poly[poly.length - 1][0], poly[0][1] - poly[poly.length - 1][1]) < 0.25) {
        poly.pop();
      }
    }
    if (!poly || poly.length < 3) continue;

    // Flatten for earcut triangulation
    const flat = new Float64Array(poly.length * 2);
    for (let k = 0; k < poly.length; k++) {
      flat[k * 2] = poly[k][0];
      flat[k * 2 + 1] = poly[k][1];
    }
    const indices = earcut(flat, null, 2);
    if (!indices || indices.length < 3) continue;

    for (let t = 0; t < indices.length; t += 3) {
      const p0 = poly[indices[t]];
      const p1 = poly[indices[t + 1]];
      const p2 = poly[indices[t + 2]];
      const ux = p1[0] - p0[0];
      const uz = p1[1] - p0[1];
      const vx = p2[0] - p0[0];
      const vz = p2[1] - p0[1];
      // 오른손 법칙 기준 (p1 - p0) × (p2 - p0)의 Y 성분 = uz * vx - ux * vz 가 양수여야 +Y 상향면(FrontSide)으로 렌더링된다.
      const normalY = uz * vx - ux * vz;
      if (Math.abs(normalY) < 1e-6) continue;
      const tri = normalY >= 0 ? [p0, p1, p2] : [p0, p2, p1];
      for (const p of tri) {
        const py = groundHFn
          ? Math.max(cy - 0.65, Math.min(cy + 0.65, Number(groundHFn(p[0], p[1])) + yOff))
          : cy;
        positions.push(p[0], py, p[1]);
        normals.push(0, 1, 0);
        uvs.push(p[0] * uvScale, p[1] * uvScale);
      }
    }
  }

  if (!positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return normalizeGeo(geo);
}

/**
 * Snaps street furniture (bus shelters, subway exits) off driving lanes onto the nearest
 * curb/sidewalk edge so zero props intrude into arterial/collector carriageways.
 * Handles dual-carriageway medians by scanning outward along road normals if trapped.
 * Returns { x, z, ry, snapped, roadW, valid }.
 */
export function snapToSidewalkCurb(x, z, roads, { extraClear = 1.45, maxPasses = 6 } = {}) {
  let sx = Number(x);
  let sz = Number(z);
  if (!Number.isFinite(sx) || !Number.isFinite(sz) || !Array.isArray(roads) || !roads.length) {
    return { x: sx, z: sz, ry: 0, snapped: false, roadW: 0, valid: Number.isFinite(sx) && Number.isFinite(sz) };
  }

  const isOnRoad = (tx, tz, minExtra = 1.05) => {
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || r.bridge || r.isBridge) continue;
      if (r.tier !== "brt_arterial" && r.tier !== "arterial" && r.tier !== "collector") continue;
      const pts = getRoadPts(r);
      if (pts.length < 2) continue;
      const req = (Number(r.w) || 6.0) * 0.5 + minExtra;
      for (let j = 0; j < pts.length - 1; j++) {
        const a = pts[j];
        const b = pts[j + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((tx - a[0]) * dx + (tz - a[1]) * dz) / lenSq));
        if (Math.hypot(tx - (a[0] + dx * t), tz - (a[1] + dz * t)) < req) {
          return true;
        }
      }
    }
    return false;
  };

  let bestRy = 0;
  let bestRoadW = 0;
  let snapped = false;
  let nearestNx = 0;
  let nearestNz = 1;

  for (let pass = 0; pass < maxPasses; pass++) {
    let pushed = false;
    let closestDist = Infinity;
    let pushX = 0;
    let pushZ = 0;
    let hitW = 0;
    let hitRy = 0;
    let hitNx = 0;
    let hitNz = 1;

    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || r.bridge || r.isBridge) continue;
      if (r.tier !== "brt_arterial" && r.tier !== "arterial" && r.tier !== "collector") continue;
      const pts = getRoadPts(r);
      if (pts.length < 2) continue;
      const roadW = Number(r.w) || 6.0;
      const reqClear = roadW * 0.5 + extraClear;

      for (let j = 0; j < pts.length - 1; j++) {
        const a = pts[j];
        const b = pts[j + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sz - a[1]) * dz) / lenSq));
        const px = a[0] + dx * t;
        const pz = a[1] + dz * t;
        const vx = sx - px;
        const vz = sz - pz;
        const d = Math.hypot(vx, vz);
        if (d < reqClear && d < closestDist) {
          closestDist = d;
          const len = Math.sqrt(lenSq);
          let nx, nz;
          if (d > 0.05) {
            nx = vx / d;
            nz = vz / d;
          } else {
            nx = -dz / len;
            nz = dx / len;
          }
          const delta = reqClear - d + 0.12;
          pushX = nx * delta;
          pushZ = nz * delta;
          hitW = roadW;
          hitRy = Math.atan2(dx, dz);
          hitNx = -dz / len;
          hitNz = dx / len;
          pushed = true;
        }
      }
    }

    if (!pushed) break;
    sx += pushX;
    sz += pushZ;
    bestRoadW = Math.max(bestRoadW, hitW);
    bestRy = hitRy;
    nearestNx = hitNx;
    nearestNz = hitNz;
    snapped = true;
  }

  // Record heading of closest arterial/collector road even if already on sidewalk
  if (!snapped) {
    let minD = 12;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r || r.bridge || r.isBridge) continue;
      if (r.tier !== "brt_arterial" && r.tier !== "arterial" && r.tier !== "collector") continue;
      const pts = getRoadPts(r);
      for (let j = 0; j < pts.length - 1; j++) {
        const a = pts[j];
        const b = pts[j + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sz - a[1]) * dz) / lenSq));
        const d = Math.hypot(sx - (a[0] + dx * t), sz - (a[1] + dz * t));
        if (d < minD) {
          minD = d;
          const len = Math.sqrt(lenSq);
          bestRy = Math.atan2(dx, dz);
          bestRoadW = Number(r.w) || 6.0;
          nearestNx = -dz / len;
          nearestNz = dx / len;
        }
      }
    }
  }

  // Guard against dual-carriageway median ping-pong: scan outward along both perpendicular sides
  const strictExtra = Math.min(extraClear, 1.05);
  let valid = !isOnRoad(sx, sz, strictExtra);
  if (!valid && maxPasses > 0) {
    const offsets = [3, -3, 5, -5, 7, -7, 9, -9, 11, -11, 13, -13];
    for (const off of offsets) {
      const cx = sx + nearestNx * off;
      const cz = sz + nearestNz * off;
      if (!isOnRoad(cx, cz, strictExtra)) {
        sx = cx;
        sz = cz;
        snapped = true;
        valid = true;
        break;
      }
    }
  }

  return { x: sx, z: sz, ry: bestRy, snapped, roadW: bestRoadW, valid };
}
