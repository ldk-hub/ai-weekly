import * as THREE from "three";
import { getArchitecturalPBRMaterial } from "./RealisticPBRMaterials.js";

export const STATION_REPLACED_FOOTPRINTS = new Set([
  "w759569673", // Culture Station Seoul 284
  "w210309806", "w492705276", // Yongsan Station and entrance pavilion
  "w606419988", // Noryangjin Fish Market
]);

// Korail's Line 1–market passenger passage. The entrances are placed off the
// carriageway, next to the mapped station square and the market access loop.
export const NORYANGJIN_PASSAGE_ENTRANCES = [
  { id: "noryangjin-market-passage", x: -1031.1, z: 270.35, yaw: 0, exitX: -1031.1, exitZ: 271.2, label: "수산시장행 지하 연결통로" },
  { id: "noryangjin-station-passage", x: -1065.2, z: 253.5, yaw: -0.45, exitX: -1065.8, exitZ: 254.65, label: "노량진역행 지하 연결통로" },
];

function box(root, material, w, h, d, x, y, z, name = "") {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.name = name;
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

function canopy(root, width, depth, y, z, profile, material) {
  const geometry = new THREE.PlaneGeometry(width, depth, 40, 6).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const t = (position.getX(i) / width) + 0.5;
    position.setY(i, profile(t));
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
}

export function createStationPalette(concrete, metal, copper) {
  const glass = getArchitecturalPBRMaterial("glass_blue");
  const cover = metal.clone();
  cover.userData.isSharedPool = false;
  cover.side = THREE.DoubleSide;
  cover.roughness = 0.36;
  const dark = new THREE.MeshStandardMaterial({ color: 0x283c4b, roughness: 0.68, metalness: 0.24 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xc9ad68, roughness: 0.8 });
  return { glass, metal, concrete, copper, cover, dark, amber };
}

function frontMullions(root, metal, width, columns, height, base, z) {
  for (let i = 0; i <= columns; i++) {
    box(root, metal, 0.085, height, 0.11, width * (i / columns - 0.5), base + height * 0.5, z);
  }
  for (const fraction of [0.27, 0.60, 0.91]) {
    box(root, metal, width, 0.085, 0.11, 0, base + height * fraction, z);
  }
}

function entrySteps(root, concrete, width, front, count = 5) {
  for (let i = 0; i < count; i++) {
    const rise = 0.11 * (i + 1);
    box(root, concrete, width, rise, 0.31, 0, rise * 0.5, front - i * 0.30);
  }
}

export function buildSeoulRailTerminal({ glass, metal, concrete, cover, dark, amber }) {
  const root = new THREE.Group();
  root.name = "SeoulStation_KTXConcourse";
  box(root, concrete, 23.8, 0.54, 14.3, 0, 0.27, 0);
  box(root, glass, 22.9, 6.1, 12.2, 0, 3.58, -0.2, "concourse-shell");
  box(root, dark, 22.9, 1.1, 0.18, 0, 1.38, 5.98);
  box(root, metal, 23.4, 0.34, 13.0, 0, 6.57, -0.10);
  canopy(root, 24.1, 13.7, 6.7, -0.10, (t) => Math.sin(Math.PI * t) * 1.78, cover);
  frontMullions(root, metal, 22.8, 18, 5.6, 0.65, 5.98);
  box(root, metal, 15.2, 0.20, 2.8, 0, 3.02, 7.05);
  for (let i = -6; i <= 6; i += 3) {
    box(root, dark, 0.14, 2.58, 0.14, i, 1.51, 8.22);
    box(root, glass, 2.42, 2.05, 0.13, i, 1.58, 6.10);
  }
  box(root, dark, 10.2, 1.08, 0.09, 0, 5.25, 6.08);
  box(root, amber, 12.7, 0.04, 0.38, 0, 0.57, 6.90);
  entrySteps(root, concrete, 15.5, 8.40);
  return root;
}

export function buildCultureStationSeoul({ concrete, dark, copper }) {
  const root = new THREE.Group();
  root.name = "CultureStationSeoul284";
  const brick = getArchitecturalPBRMaterial("brick_urban");
  const tile = new THREE.MeshStandardMaterial({ color: 0x597971, roughness: 0.66, metalness: 0.22 });
  box(root, concrete, 18, 0.46, 8.7, 0, 0.23, 0);
  box(root, brick, 18, 4.3, 8.2, 0, 2.33, 0, "historic-front");
  box(root, brick, 6.4, 4.9, 9.2, 0, 2.62, 0.36);
  box(root, concrete, 18.4, 0.24, 8.58, 0, 4.46, 0);
  for (const x of [-5.95, 5.95]) {
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 4.65, 1.45, 4), tile);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(0.96, 1, 1.31);
    roof.position.set(x, 5.24, -0.18);
    roof.castShadow = true;
    root.add(roof);
  }
  for (const y of [1.53, 3.19]) {
    for (let i = -7.6; i <= 7.6; i += 1.90) {
      const front = Math.abs(i) < 2.85 ? 5.02 : 4.14;
      box(root, concrete, 0.94, 1.34, 0.12, i, y, front);
      box(root, dark, 0.73, 1.10, 0.13, i, y, front + 0.02);
      box(root, concrete, 0.82, 0.07, 0.16, i, y + 0.10, front + 0.10);
    }
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.83, 1.96, 1.32, 24), concrete);
  drum.position.set(0, 5.55, 0.55);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.93, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), copper);
  dome.scale.y = 0.94;
  dome.position.set(0, 6.21, 0.55);
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.29, 0.56, 12), copper);
  finial.position.set(0, 8.13, 0.55);
  root.add(drum, dome, finial);
  entrySteps(root, concrete, 5.6, 6.52, 4);
  return root;
}

export function buildYongsanRailTerminal({ glass, metal, concrete, cover, dark }) {
  const root = new THREE.Group();
  root.name = "YongsanStation_IParkAtrium";
  box(root, concrete, 24.2, 0.52, 12.9, 0, 0.26, 0);
  for (const side of [-1, 1]) {
    const x = side * 8.35;
    box(root, glass, 7.0, 6.8, 11.7, x, 3.90, -0.55);
    box(root, metal, 7.8, 0.57, 12.6, x, 7.19, -0.38);
    for (const y of [1.48, 3.14, 4.8, 6.32]) box(root, metal, 7.28, 0.15, 0.12, x, y, 5.42);
    for (let i = -2.8; i <= 2.8; i += 1.12) box(root, dark, 0.09, 5.85, 0.10, x + i, 3.64, 5.40);
  }
  box(root, glass, 9.95, 6.25, 11.25, 0, 3.7, -0.35, "atrium");
  canopy(root, 11.1, 12.1, 6.52, -0.22, (t) => 2.28 * Math.sin(Math.PI * t), cover);
  frontMullions(root, metal, 9.9, 10, 5.95, 0.67, 5.31);
  box(root, metal, 12.6, 0.28, 2.9, 0, 3.17, 6.58);
  box(root, dark, 7.68, 0.72, 0.16, 0, 4.38, 5.37);
  entrySteps(root, concrete, 10.6, 8.52);
  return root;
}

export function buildNoryangjinFishMarket({ glass, metal, concrete, cover, dark }) {
  const root = new THREE.Group();
  root.name = "NoryangjinFishMarket_TradingHall";
  box(root, concrete, 52.7, 0.42, 11.4, 0, 0.21, 0);
  box(root, concrete, 52.1, 4.46, 10.8, 0, 2.48, 0, "market-shell");
  box(root, glass, 51.7, 1.45, 0.13, 0, 3.52, 5.46);
  box(root, dark, 51.7, 0.27, 0.11, 0, 2.81, 5.53);
  canopy(root, 53.7, 12.95, 4.66, 0.05, (t) => 0.29 + Math.sin(t * Math.PI * 5) * 0.56 + Math.sin(t * Math.PI) * 0.87, cover);
  for (let i = -24.5; i <= 24.5; i += 2.9) {
    box(root, metal, 0.13, 4.35, 0.20, i, 2.39, 5.54);
    box(root, dark, 1.92, 1.48, 0.05, i + 0.75, 1.10, 5.43);
  }
  box(root, metal, 52.6, 0.18, 1.64, 0, 2.78, 5.97);
  box(root, glass, 0.12, 2.18, 5.4, 26.10, 1.52, 0);
  box(root, dark, 0.13, 0.17, 7, 26.16, 2.61, 0);
  return root;
}

export function buildNoryangjinStationEntrance({ concrete, metal, glass }) {
  const root = new THREE.Group();
  root.name = "NoryangjinStation_Entrance";
  box(root, concrete, 10.9, 0.35, 5.8, 0, 0.18, 0);
  box(root, glass, 10.15, 3.12, 5.3, 0, 1.9, 0, "entrance-shell");
  box(root, metal, 10.9, 0.34, 6.1, 0, 3.58, 0.24);
  frontMullions(root, metal, 10.1, 9, 2.84, 0.53, 2.72);
  entrySteps(root, concrete, 7.5, 3.69, 3);
  return root;
}

export function buildStationPassageEntrance({ concrete, glass, dark, metal, amber }) {
  const root = new THREE.Group();
  box(root, dark, 1.8, 0.10, 2.2, 0, 0.10, 0);
  for (const side of [-1, 1]) {
    box(root, concrete, 0.18, 0.40, 2.3, side * 0.86, 0.25, 0);
    box(root, glass, 0.09, 0.61, 2.3, side * 0.86, 0.71, 0);
    box(root, metal, 0.08, 0.065, 2.3, side * 0.86, 1.06, 0);
    box(root, metal, 0.12, 2.2, 0.12, side * 0.86, 1.10, -0.90);
  }
  box(root, amber, 1.68, 0.05, 0.31, 0, 0.08, 1.24);
  box(root, metal, 1.98, 0.16, 0.68, 0, 2.17, -0.75);
  return root;
}
