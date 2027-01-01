import * as THREE from "three";
import { buildCleanRoadRibbonGeo, subdividePolylineForTerrain } from "./SeoulRoadGeometry.js";
import { collectStreetDeck } from "./SeoulStreetLayout.js";

// OSM ways from the existing district snapshots. Railway yards and adjacent streets
// stay in the district data, so each approach meets its original junction.
const ROUTES = {
  jongno_gwanghwamun: [
    { id: "seoullo-7017", name: "서울로 7017", ways: [550625236], width: 2.1, rise: 3.55, ramp: [28, 32], walking: true, garden: true },
    { id: "seoullo-mallijae", name: "만리동 보행 연결로", ways: [495003434], width: 1.52, rise: 3.55, ramp: [24, 0], walking: true },
    { id: "seoullo-west", name: "중림동 보행 연결로", ways: [183272683], width: 1.52, rise: 3.55, ramp: [0, 22], walking: true },
  ],
  yeouido_noryangjin: [
    { id: "fish-market-ramp", name: "노량진수산시장 진입로", ways: [45026551, 45026992, 45026993], surface: "arterial_oneway", rise: 2.45, ramp: [22, 17] },
  ],
  yongsan_namsan: [
    { id: "yongsan-skywalk", name: "용산역 전자상가 보행교", ways: [599424766], width: 1.4, rise: 2.95, ramp: [17, 17], walking: true },
    { id: "yongsan-rear-road", name: "용산역 후면 진입로", ways: [317153961], surface: "local", rise: 1.36, ramp: [10.5, 10.5] },
  ],
};

const STATION_STREETS = {
  yeouido_noryangjin: { center: [-1050, 249], radius: 88, names: /^(노들로|노량진로|장승배기로)$/ },
  jongno_gwanghwamun: { center: [-515, -652], radius: 108, names: /^(한강대로|청파로|퇴계로|만리재로|통일로)$/ },
  yongsan_namsan: { center: [-616, -86], radius: 104, names: /^(한강대로|청파로|새창로|한강대로23길)$/ },
};

export function refineStationStreet(road, district) {
  const area = STATION_STREETS[district];
  if (!area || !area.names.test(road.name || "") || road.bridge || road.tier === "pedestrian") return road;
  const [x, z] = area.center;
  if (!road.pts?.some(([px, pz]) => Math.hypot(px - x, pz - z) < area.radius)) return road;
  const lanes = Math.max(1, Math.min(5, road.lanes || 2));
  const width = Math.min(road.oneway ? 2.55 : 4.2, lanes * 0.66 + (road.oneway ? 0.26 : 0.52));
  return width > road.w ? { ...road, w: width } : road;
}

export function getStationRoutes(hdData) {
  const specs = ROUTES[hdData?.district];
  if (!specs) return [];
  const roads = new Map(hdData.roads.map((road) => [Number(road.id), road]));
  const routes = [];
  for (const spec of specs) {
    const parts = spec.ways.map((id) => roads.get(id)?.pts);
    if (parts.some((pts) => !Array.isArray(pts) || pts.length < 2)) continue;
    const points = parts[0].slice();
    for (const part of parts.slice(1)) {
      const [x, z] = points.at(-1);
      const distance = ([px, pz]) => Math.hypot(px - x, pz - z);
      const reverse = distance(part.at(-1)) < distance(part[0]);
      const next = reverse ? part.slice().reverse() : part;
      if (distance(next[0]) > 1.2) break;
      points.push(...next.slice(distance(next[0]) < 0.12 ? 1 : 0));
    }
    const [x, z] = points.at(-1);
    if (parts.length > 1 && ![parts.at(-1)[0], parts.at(-1).at(-1)].some(([px, pz]) => x === px && z === pz)) continue;
    routes.push({ ...spec, width: spec.width ?? roads.get(spec.ways[0]).w, points });
  }
  return routes;
}

export function gradeStationRoute(route, groundHeight) {
  const points = subdividePolylineForTerrain(route.points, 1.8);
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    distances.push(distances.at(-1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = distances.at(-1);
  const [start, end] = route.ramp;
  const heights = points.map(([x, z], i) => {
    const up = start > 0 ? THREE.MathUtils.smoothstep(distances[i], 0, start) : 1;
    const down = end > 0 ? THREE.MathUtils.smoothstep(length - distances[i], 0, end) : 1;
    return groundHeight(x, z) + 0.16 + route.rise * Math.min(up, down);
  });
  return { points, heights, distances, length };
}

function addRouteFurniture(group, route, profile, groundHeight, isClear) {
  const { points, heights, distances } = profile;
  const edge = route.width * 0.5 + 0.035;
  const rails = [];
  const piers = [];
  const planters = [];
  const rotation = new THREE.Object3D();
  let lastPier = -8;
  let lastPlanter = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const [x, z] = points[i];
    const bx = points[i + 1][0], bz = points[i + 1][1];
    const dx = bx - x, dz = bz - z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2 || (heights[i] + heights[i + 1]) * 0.5 - groundHeight((x + bx) * 0.5, (z + bz) * 0.5) < 0.62) continue;
    const rx = dz / len, rz = -dx / len;
    const dy = heights[i + 1] - heights[i];
    const yaw = Math.atan2(dx, dz);
    const railHeight = route.walking ? 0.68 : 0.38;
    for (const side of [-1, 1]) {
      const sx = rx * side * edge, sz = rz * side * edge;
      rails.push({
        x: (x + bx) * 0.5 + sx, z: (z + bz) * 0.5 + sz, y: (heights[i] + heights[i + 1]) * 0.5 + railHeight,
        yaw, pitch: -Math.atan2(dy, len), w: 0.055, h: route.walking ? 0.065 : 0.19, d: Math.hypot(len, dy) + 0.045,
      });
      if (route.walking) rails.push({ x: x + sx, z: z + sz, y: heights[i] + railHeight * 0.5, yaw, pitch: 0, w: 0.065, h: railHeight, d: 0.065 });
    }
    const ground = groundHeight(x, z);
    if (distances[i] - lastPier > 9 && heights[i] > ground + 1.65 && isClear(x, z)) {
      piers.push({ x, z, ground, height: heights[i] - ground - 0.27 });
      lastPier = distances[i];
    }
    if (route.garden && distances[i] - lastPlanter > 5) {
      const side = planters.length % 2 ? -1 : 1;
      planters.push({ x: x + side * rx * (edge - 0.36), z: z + side * rz * (edge - 0.36), y: heights[i] });
      lastPlanter = distances[i];
    }
  }

  if (rails.length) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: route.walking ? 0xb2c0c6 : 0x86959f, roughness: 0.52, metalness: 0.34 }), rails.length);
    for (let i = 0; i < rails.length; i++) {
      const rail = rails[i];
      rotation.position.set(rail.x, rail.y, rail.z);
      rotation.rotation.set(rail.pitch, rail.yaw, 0, "YXZ");
      rotation.scale.set(rail.w, rail.h, rail.d);
      rotation.updateMatrix();
      mesh.setMatrixAt(i, rotation.matrix);
    }
    group.add(mesh);
  }
  if (piers.length) {
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.29, 0.35, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0xa5a8a5, roughness: 0.88 }), piers.length);
    piers.forEach(({ x, z, ground, height }, i) => {
      rotation.position.set(x, ground + height * 0.5, z);
      rotation.rotation.set(0, 0, 0);
      rotation.scale.set(1, height, 1);
      rotation.updateMatrix();
      mesh.setMatrixAt(i, rotation.matrix);
    });
    group.add(mesh);
  }
  if (planters.length) {
    const pots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.26, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: 0xc3c5bc, roughness: 0.91 }), planters.length);
    const plants = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.33, 1),
      new THREE.MeshStandardMaterial({ color: 0x507646, roughness: 0.88 }), planters.length);
    for (let i = 0; i < planters.length; i++) {
      const { x, y, z } = planters[i];
      rotation.scale.set(1, 1, 1);
      rotation.position.set(x, y + 0.17, z);
      rotation.updateMatrix();
      pots.setMatrixAt(i, rotation.matrix);
      rotation.position.y = y + 0.45;
      rotation.scale.set(0.84, 0.68 + (i % 4) * 0.13, 0.84);
      rotation.updateMatrix();
      plants.setMatrixAt(i, rotation.matrix);
    }
    group.add(pots, plants);
  }
}

export function mountStationRoutes(parent, routes, groundHeight, streetIndex, railIndex, materials) {
  const decks = [];
  for (const route of routes) {
    const profile = gradeStationRoute(route, groundHeight);
    const geometry = buildCleanRoadRibbonGeo(profile.points, route.width * 0.5, {
      elevFn: (_x, _z, i) => profile.heights[i],
      yOff: 0, uvScale: route.walking ? 0.46 : 0.15,
      isBridge: true, bridgeThickness: route.walking ? 0.33 : 0.43,
    });
    if (!geometry) continue;
    const group = new THREE.Group();
    group.name = route.id;
    const mesh = new THREE.Mesh(geometry, materials.road[route.surface ?? "pedestrian"]);
    mesh.receiveShadow = true;
    group.add(mesh);
    addRouteFurniture(group, route, profile, groundHeight, (x, z) =>
      streetIndex.clearance(x, z) > 0.66 && railIndex.clearance(x, z) > 0.9);
    parent.add(group);
    decks.push(...collectStreetDeck(profile.points, profile.heights, route.width * 0.5, Boolean(route.walking)));
  }
  return decks;
}
