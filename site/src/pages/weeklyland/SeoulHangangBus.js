import * as THREE from "three";
import { SEOUL_HANGANG_BUS_STOPS, SEOUL_WATER_LEVEL, sampleSeoulRiverCarve } from "./SeoulMapData.js";

const CRUISE_SPEED = 17;
const CELL = 6;
const HULL_CLEARANCE = 4.2;
const START_OF_MAP = { x: -2264, z: -810 };

function makeRouter(terrain, piers) {
  // Search just the navigable Han corridor, from the west map edge to Jamsil.
  const minX = -2276;
  const minZ = -950;
  const cols = 644;
  const rows = 242;
  const open = new Uint8Array(cols * rows);
  const y = (terrain?.waterLevel ?? SEOUL_WATER_LEVEL) + 0.16;
  const height = (x, z) => terrain?.getHeightAt(x, z) ?? sampleSeoulRiverCarve(x, z);
  const isWater = (x, z, margin = 0.92) => height(x, z) < y - 0.16 - margin;
  const isClear = (x, z) => isWater(x, z) &&
    piers.every(pier => (pier.x - x) ** 2 + (pier.z - z) ** 2 > (pier.r + HULL_CLEARANCE) ** 2);

  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      if (isWater(minX + ix * CELL, minZ + iz * CELL, 1.1)) open[iz * cols + ix] = 1;
    }
  }
  for (const pier of piers) {
    const r = pier.r + HULL_CLEARANCE + 1;
    const x0 = Math.max(0, Math.floor((pier.x - r - minX) / CELL));
    const x1 = Math.min(cols - 1, Math.ceil((pier.x + r - minX) / CELL));
    const z0 = Math.max(0, Math.floor((pier.z - r - minZ) / CELL));
    const z1 = Math.min(rows - 1, Math.ceil((pier.z + r - minZ) / CELL));
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        if ((minX + ix * CELL - pier.x) ** 2 + (minZ + iz * CELL - pier.z) ** 2 < r ** 2) {
          open[iz * cols + ix] = 0;
        }
      }
    }
  }

  const cellPoint = id => new THREE.Vector3(minX + (id % cols) * CELL, y, minZ + Math.floor(id / cols) * CELL);
  const clearSegment = (a, b) => {
    const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!isClear(THREE.MathUtils.lerp(a.x, b.x, t), THREE.MathUtils.lerp(a.z, b.z, t))) return false;
    }
    return true;
  };

  function snap(point) {
    const ix = Math.round((point.x - minX) / CELL);
    const iz = Math.round((point.z - minZ) / CELL);
    let nearest = -1;
    let bestDist = Infinity;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const cx = ix + dx;
        const cz = iz + dz;
        if (cx < 0 || cx >= cols || cz < 0 || cz >= rows || !open[cz * cols + cx]) continue;
        const id = cz * cols + cx;
        const p = cellPoint(id);
        const dist = p.distanceToSquared(point);
        if (dist < bestDist && clearSegment(point, p)) {
          nearest = id;
          bestDist = dist;
        }
      }
    }
    return nearest;
  }

  const queue = new Int32Array(open.length);
  const parent = new Int32Array(open.length);
  const deltas = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

  function path(from, to) {
    if (clearSegment(from, to)) return [from, to];
    const start = snap(from);
    const end = snap(to);
    if (start < 0 || end < 0) return null;
    parent.fill(-1);
    parent[start] = start;
    queue[0] = start;
    let tail = 1;
    for (let head = 0; head < tail && parent[end] === -1; head++) {
      const id = queue[head];
      const x = id % cols;
      const z = Math.floor(id / cols);
      for (const [dx, dz] of deltas) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const next = nz * cols + nx;
        if (!open[next] || parent[next] !== -1 || !open[id + dx] || !open[id + dz * cols]) continue;
        parent[next] = id;
        queue[tail++] = next;
      }
    }
    if (parent[end] === -1) return null;

    const nodes = [to];
    for (let id = end; id !== start; id = parent[id]) nodes.push(cellPoint(id));
    nodes.push(cellPoint(start), from);
    nodes.reverse();
    const waypoints = [from];
    let anchor = 0;
    for (let i = 2; i < nodes.length; i++) {
      if (clearSegment(nodes[anchor], nodes[i])) continue;
      anchor = i - 1;
      waypoints.push(nodes[anchor]);
    }
    return [...waypoints, to];
  }

  function makeCurve(points) {
    const route = new THREE.CurvePath();
    let last = points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const prev = points[i - 1];
      const at = points[i];
      const next = points[i + 1];
      const radius = Math.min(24, at.distanceTo(prev) * 0.46, at.distanceTo(next) * 0.46);
      const a = at.clone().lerp(prev, radius / Math.max(0.001, at.distanceTo(prev)));
      const b = at.clone().lerp(next, radius / Math.max(0.001, at.distanceTo(next)));
      const bend = new THREE.QuadraticBezierCurve3(a, at, b);
      if (radius > 0.2 && bend.getPoints(Math.ceil(radius)).every(p => isClear(p.x, p.z))) {
        if (last.distanceToSquared(a) > 0.0001) route.add(new THREE.LineCurve3(last, a));
        route.add(bend);
        last = b;
      } else if (last.distanceToSquared(at) > 0.0001) {
        route.add(new THREE.LineCurve3(last, at));
        last = at;
      }
    }
    const end = points.at(-1);
    if (last.distanceToSquared(end) > 0.0001) route.add(new THREE.LineCurve3(last, end));
    return route;
  }

  return { height, isClear, clearSegment, path, makeCurve, y };
}

function berthFor(stop, router) {
  const normal = new THREE.Vector3(stop.nx, 0, stop.nz).normalize();
  const tangent = new THREE.Vector3(-normal.z, 0, normal.x);
  if (tangent.x < 0) tangent.negate();
  const pin = new THREE.Vector3(stop.x, router.y, stop.z);
  const width = 6.8;
  const length = stop.low ? 14.8 : 23.6;
  const berth = pin.clone();
  for (let shift = 0; shift <= 28; shift += 2) {
    berth.copy(pin).addScaledVector(normal, shift + width / 2 + 2.8);
    const bow = berth.clone().addScaledVector(tangent, 8);
    const stern = berth.clone().addScaledVector(tangent, -8);
    if (router.clearSegment(stern, bow)) break;
  }
  const platform = berth.clone().addScaledVector(normal, -(width / 2 + 2.8));
  const land = platform.clone();
  for (let d = 5; d <= 66; d += 1) {
    land.copy(platform).addScaledVector(normal, -d);
    if (router.height(land.x, land.z) >= router.y - 0.16) {
      land.addScaledVector(normal, -2.8);
      break;
    }
  }
  return { stop, berth, platform, tangent, normal, land, width, length };
}

function drawDock(dock, waterY, materials, glowMaterials, signTextures, terrain) {
  const { stop, platform, land, tangent, width, length } = dock;
  const root = new THREE.Group();
  root.name = "HangangBusDock_" + stop.id;
  root.position.set(stop.x, waterY, stop.z);
  const group = new THREE.Group();
  group.position.set(platform.x - stop.x, 0, platform.z - stop.z);
  group.rotation.y = Math.atan2(tangent.x, tangent.z);
  root.add(group);
  const { glass, ivory, blue, concrete, rubber, steel, warm } = materials;
  function box(name, material, w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  box("Pontoon", concrete, width, 0.72, length, 0, 0.19, 0);
  box("BlueFascia", blue, width + 0.12, 0.22, length + 0.12, 0, 0.51, 0);
  const depth = length - 4.2;
  const floor = 0.65;
  const stories = stop.low ? 1 : 2;
  for (let level = 0; level < stories; level++) {
    const y = floor + level * 2.02;
    const w = 3.55 - level * 0.38;
    box("TerminalVolume", ivory, w, 1.84, depth - level * 1.3, 0, y + 0.94, 0);
    box("PanoramicWindowBand", glass, w + 0.035, 1.13, depth - 0.8 - level * 1.3, 0, y + 0.94, 0);
    box("PassengerLobbyLights", warm, w + 0.052, 0.04, depth - 0.92 - level * 1.3, 0, y + 1.38, 0);
    for (let i = -Math.floor(depth / 4); i <= Math.floor(depth / 4); i++) {
      box("FacadeMullions", ivory, w + 0.08, 1.2, 0.065, 0, y + 0.94, i * 1.64);
    }
  }
  const roofY = floor + stories * 2.02;
  box("TerminalRoof", ivory, 4.38, 0.22, depth + 0.52, 0, roofY, 0);
  box("TerminalBlueCornice", blue, 4.48, 0.12, depth + 0.63, 0, roofY - 0.10, 0);
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 512;
  signCanvas.height = 112;
  const ctx = signCanvas.getContext("2d");
  ctx.fillStyle = "#114b77";
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = "#8ae8ff";
  ctx.fillRect(18, 21, 6, 70);
  ctx.fillStyle = "#fffaf3";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 48px 'Malgun Gothic', sans-serif";
  ctx.fillText(stop.name + " 선착장", 265, 56);
  const signMap = new THREE.CanvasTexture(signCanvas);
  signMap.colorSpace = THREE.SRGBColorSpace;
  signTextures.push(signMap);
  const signMat = new THREE.MeshStandardMaterial({ map: signMap, emissiveMap: signMap, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.68 });
  glowMaterials.push(signMat);
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.2), signMat);
    sign.name = "SeoulFacility_" + stop.id;
    sign.rotation.y = side * Math.PI / 2;
    sign.position.set(side * 1.86, roofY - 0.79, 0);
    group.add(sign);
    const x = side * (width / 2 - 0.14);
    for (let z = -length / 2 + 0.74; z < length / 2 - 0.18; z += 2.6) {
      if (Math.abs(z) < 1.9) continue;
      box("QuayRailing", steel, 0.06, 0.86, 0.06, x, 0.99, z);
      box("MooringFender", rubber, 0.18, 0.38, 0.56, side * width / 2, 0.36, z);
      if (z + 2.6 < length / 2 && z * (z + 2.6) > 0 && Math.abs(z + 2.6) >= 1.9) {
        box("QuayRailing", steel, 0.07, 0.075, 2.6, x, 1.38, z + 1.30);
      }
    }
  }
  const quay = platform.clone().addScaledVector(dock.normal, -width / 2 + 0.1);
  const shoreY = Math.max(waterY + 0.32, terrain?.getHeightAt(land.x, land.z) ?? 0) + 0.11;
  const a = new THREE.Vector3(quay.x - stop.x, floor, quay.z - stop.z);
  const b = new THREE.Vector3(land.x - stop.x, shoreY - waterY, land.z - stop.z);
  const lengthToShore = a.distanceTo(b);
  const bridge = new THREE.Group();
  bridge.name = "AccessibleGangway";
  bridge.position.copy(a).lerp(b, 0.5);
  bridge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, lengthToShore), concrete);
  bridge.add(deck);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.072, lengthToShore), steel);
    rail.position.set(side * 1.11, 0.76, 0);
    bridge.add(rail);
    for (let z = -lengthToShore / 2 + 0.3; z <= lengthToShore / 2; z += 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.74, 0.072), steel);
      post.position.set(side * 1.11, 0.38, z);
      bridge.add(post);
    }
  }
  root.add(bridge);
  return root;
}

export function buildHangangBusService(terrain, piers, nightGlowMats) {
  const waterY = terrain?.waterLevel ?? SEOUL_WATER_LEVEL;
  const router = makeRouter(terrain, piers);
  const stops = SEOUL_HANGANG_BUS_STOPS.filter(s => !s.outsideMap).map(stop => berthFor(stop, router));
  const nightBand = new THREE.MeshStandardMaterial({ color: 0xffc586, emissive: 0xffa34f, emissiveIntensity: 0.12, roughness: 0.30 });
  const materials = {
    glass: new THREE.MeshStandardMaterial({ color: 0x224458, roughness: 0.19, metalness: 0.34 }),
    ivory: new THREE.MeshStandardMaterial({ color: 0xdce3e7, roughness: 0.68, metalness: 0.10 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x1d6c9d, roughness: 0.51, metalness: 0.18 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.86 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x252e33, roughness: 0.91 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x919ca4, roughness: 0.38, metalness: 0.48 }),
    warm: nightBand,
  };
  nightGlowMats.push(nightBand);
  const group = new THREE.Group();
  group.name = "HangangBusTerminals";
  const signTextures = [];
  for (const dock of stops) {
    group.add(drawDock(dock, waterY, materials, nightGlowMats, signTextures, terrain));
  }

  const westEdge = { berth: new THREE.Vector3(START_OF_MAP.x, router.y, START_OF_MAP.z), tangent: new THREE.Vector3(1, 0, 0) };
  const yeouido = stops.find(dock => dock.stop.id === "yeouido");
  // Separate ends of the same Yeouido pontoon keep the two services from
  // occupying the boarding position at the same time.
  const westYeouido = { ...yeouido, berth: yeouido.berth.clone().addScaledVector(yeouido.tangent, -8) };
  const eastYeouido = { ...yeouido, berth: yeouido.berth.clone().addScaledVector(yeouido.tangent, 8) };

  function itinerary(sequence) {
    const legs = [];
    const loop = [...sequence, ...sequence.slice(0, -1).reverse()];
    for (let i = 1; i < loop.length; i++) {
      const from = loop[i - 1];
      const to = loop[i];
      const direction = i < sequence.length ? 1 : -1;
      const departure = from.berth.clone().addScaledVector(from.tangent, direction * 12);
      const approach = to.berth.clone().addScaledVector(to.tangent, -direction * 12);
      const hasDeparture = from.stop && router.clearSegment(from.berth, departure);
      const hasApproach = to.stop && router.clearSegment(approach, to.berth);
      const points = router.path(hasDeparture ? departure : from.berth, hasApproach ? approach : to.berth);
      if (!points) return [];
      if (hasDeparture) points.unshift(from.berth);
      if (hasApproach) points.push(to.berth);
      const curve = router.makeCurve(points);
      legs.push({ curve, length: curve.getLength(), from: from.stop?.id ?? "west-edge", to: to.stop?.id ?? "west-edge" });
    }
    return legs;
  }

  const west = itinerary([westEdge, stops[0], westYeouido]);
  const east = itinerary([eastYeouido, ...stops.slice(2)]);
  const services = [
    { id: "west", legs: west, startLeg: 2, startDistance: 0, stay: 7 },
    { id: "east", legs: east, startLeg: 0, startDistance: 32, stay: 0 },
  ].filter(service => service.legs.length);
  return {
    group, stops, services, edge: westEdge.berth,
    dispose: () => signTextures.forEach(texture => texture.dispose()),
  };
}

export function advanceHangangBus(boat, dt, position, tangent) {
  let leg = boat.service.legs[boat.legIndex];
  if (boat.dockTimer > 0) {
    boat.dockTimer = Math.max(0, boat.dockTimer - dt);
  } else {
    const remaining = Math.max(0, leg.length - boat.distance);
    const targetSpeed = Math.min(CRUISE_SPEED, Math.sqrt(2 * 6 * remaining));
    boat.currentSpeed = Math.min(targetSpeed, boat.currentSpeed + 4.5 * dt);
    boat.distance = Math.min(leg.length, boat.distance + boat.currentSpeed * dt);
    if (leg.length - boat.distance < 0.06) {
      boat.dockState = leg.to === "west-edge" ? "turning" : "docked";
      boat.dockName = leg.to;
      boat.dockTimer = boat.dockState === "docked" ? 7 : 2.5;
      boat.currentSpeed = 0;
      boat.legIndex = (boat.legIndex + 1) % boat.service.legs.length;
      boat.distance = 0;
      leg = boat.service.legs[boat.legIndex];
    } else {
      boat.dockState = remaining < 17 ? "docking" : "cruising";
      boat.dockName = leg.to;
    }
  }

  const t = THREE.MathUtils.clamp(boat.distance / leg.length, 0, 1);
  position.copy(leg.curve.getPoint(t));
  leg.curve.getTangent(t, tangent);
}
