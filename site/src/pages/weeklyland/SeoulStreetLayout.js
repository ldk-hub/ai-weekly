import { sampleResolvedBridgesHeight } from "./SeoulMapData.js";

const STREET_CELL = 24;

export function unpackOSMRoad(raw) {
  if (!Array.isArray(raw)) {
    return { w: Number(raw?.w) || 4, cls: 2, isBridge: false, pts: raw?.p || [] };
  }
  const pts = [];
  for (let i = 3; i + 1 < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
  return { w: Number(raw[0]) || 4, cls: Number(raw[1] ?? 2), isBridge: raw[2] === 1, pts };
}

export function isStreetLink(road) {
  return typeof road.cls === "string" && road.cls.endsWith("_link");
}

export function roadHalfWidth(road) {
  return Math.max(0.44, Math.min(5.6, (Number(road.w) || 1.8) * 0.5));
}

export function buildStreetIndex(roads) {
  const cells = new Map();
  for (const road of roads) {
    if (road.tier === "pedestrian" || road.tier === "overpass") continue;
    const halfW = roadHalfWidth(road);
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1];
      const [bx, bz] = road.pts[i];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.3) continue;
      const segment = { ax, az, bx, bz, ux: dx / length, uz: dz / length, length, halfW, road };
      for (let ix = Math.floor(Math.min(ax, bx) / STREET_CELL); ix <= Math.floor(Math.max(ax, bx) / STREET_CELL); ix++) {
        for (let iz = Math.floor(Math.min(az, bz) / STREET_CELL); iz <= Math.floor(Math.max(az, bz) / STREET_CELL); iz++) {
          const key = `${ix},${iz}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(segment);
        }
      }
    }
  }

  function near(x, z, radius) {
    const matches = new Set();
    for (let ix = Math.floor((x - radius) / STREET_CELL); ix <= Math.floor((x + radius) / STREET_CELL); ix++) {
      for (let iz = Math.floor((z - radius) / STREET_CELL); iz <= Math.floor((z + radius) / STREET_CELL); iz++) {
        for (const segment of cells.get(`${ix},${iz}`) || []) matches.add(segment);
      }
    }
    return matches;
  }

  function clearance(x, z, shouldCheck = () => true) {
    let best = Infinity;
    for (const segment of near(x, z, 10)) {
      if (!shouldCheck(segment.road)) continue;
      const p = projectOnStreet(segment, x, z);
      best = Math.min(best, Math.hypot(x - p[0], z - p[1]) - segment.halfW);
    }
    return best;
  }

  return { near, clearance };
}

function projectOnStreet(segment, x, z) {
  const s = (x - segment.ax) * segment.ux + (z - segment.az) * segment.uz;
  const along = Math.max(0, Math.min(segment.length, s));
  return [segment.ax + along * segment.ux, segment.az + along * segment.uz];
}

/** Join a straight bridge touchdown to a nearby mapped road along its heading. */
export function resolveBridgeAccess(bridges, streetIndex, ground, waterLevel) {
  const accesses = [];
  for (const bridge of bridges) {
    for (const side of [-1, 1]) {
      const s = side < 0 ? bridge.rampStart : bridge.rampEnd;
      const start = [bridge.x1 + bridge.ux * s, bridge.z1 + bridge.uz * s];
      const ux = bridge.ux * side;
      const uz = bridge.uz * side;
      const targetX = start[0] + ux * 10;
      const targetZ = start[1] + uz * 10;
      let best = null;
      for (const segment of streetIndex.near(targetX, targetZ, 84)) {
        const end = projectOnStreet(segment, targetX, targetZ);
        const dx = end[0] - start[0];
        const dz = end[1] - start[1];
        const along = dx * ux + dz * uz;
        const across = Math.abs(dx * uz - dz * ux);
        const distance = Math.hypot(dx, dz);
        if (along < -8 || across > 70 || distance > 88 || ground(...end) < waterLevel + 0.04) continue;
        const alignment = Math.abs(segment.ux * ux + segment.uz * uz);
        const bias = segment.road.cls >= 4 ? 4 : 0;
        const cost = distance + across * 0.85 + (1 - alignment) * 13 + bias + Math.max(0, -along) * 5;
        if (!best || cost < best.cost) best = { end, distance, cost, segment, along };
      }
      if (!best) continue;

      const { end, distance, segment, along } = best;
      // A road that already contains the touchdown needs no overlapping asphalt.
      if (distance < Math.min(segment.halfW * 0.65, 1.6)) {
        accesses.push({ bridgeId: bridge.id, side, start, end, points: [], heights: [] });
        continue;
      }

      const width = Math.min(bridge.width, Math.max(3, segment.halfW * 2));
      const count = Math.max(3, Math.ceil(distance / 2.5));
      const tangent = Math.max(distance * 0.14, Math.min(distance * 0.42, along * 0.7));
      const control = [start[0] + ux * tangent, start[1] + uz * tangent];
      const startHeight = (side < 0 ? bridge.hStart : bridge.hEnd) + 0.14;
      const endHeight = ground(...end) + 0.18;
      const points = [];
      const heights = [];
      const halfWidths = [];
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const u = 1 - t;
        const x = u * u * start[0] + 2 * u * t * control[0] + t * t * end[0];
        const z = u * u * start[1] + 2 * u * t * control[1] + t * t * end[1];
        points.push([x, z]);
        heights.push(Math.max(ground(x, z) + 0.14, startHeight * u + endHeight * t));
        halfWidths.push((bridge.width * u + width * t) * 0.5);
      }
      accesses.push({ bridgeId: bridge.id, side, start, end, width, points, heights, halfWidths });
    }
  }
  return accesses;
}

/** Grade existing mapped ramp and viaduct ways, anchoring their ends to the junction they serve. */
export function resolveStreetGrade(road, pts, ground, bridges) {
  if (!(road.isBridge || road.bridge || isStreetLink(road) || road.tier === "overpass")) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const ends = [
    sampleResolvedBridgesHeight(bridges, ...first, 0.65),
    sampleResolvedBridgesHeight(bridges, ...last, 0.65),
  ];
  if (ends[0] === null && ends[1] === null && !(road.isBridge || road.bridge || road.tier === "overpass")) return null;

  const distances = [0];
  for (let i = 1; i < pts.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const length = distances[distances.length - 1];
  if (length < 0.5) return null;
  const peak = road.tier === "overpass" ? 1.85 : 2.65;
  const rise = ends[0] === null && ends[1] === null ? Math.min(peak, length * 0.058) : 0;
  const fromGround = ground(...first);
  const toGround = ground(...last);
  let from = (ends[0] ?? fromGround + 0.16) - fromGround;
  let to = (ends[1] ?? toGround + 0.16) - toGround;
  const maxGradeRise = length * 0.11;
  if (Math.abs(from - to) > maxGradeRise) {
    // At an unconnected grade-separated crossing, a nearby high deck is not a ramp endpoint.
    from = 0.16;
    to = 0.16;
  }
  if (!rise && from === 0.16 && to === 0.16 && !road.isBridge && !road.bridge && road.tier !== "overpass") return null;
  return pts.map(([x, z], i) => {
    const t = distances[i] / length;
    const u = t * t * (3 - 2 * t);
    const bump = Math.sin(Math.PI * t) ** 2;
    return ground(x, z) + from * (1 - u) + to * u + rise * bump;
  });
}

export function collectStreetDeck(pts, heights, halfW, pedestrian = false) {
  return pts.slice(1).map(([bx, bz], i) => ({
    ax: pts[i][0], az: pts[i][1], ay: heights[i], bx, bz, by: heights[i + 1],
    halfW: Array.isArray(halfW) ? Math.min(halfW[i], halfW[i + 1]) : halfW, pedestrian,
  }));
}
