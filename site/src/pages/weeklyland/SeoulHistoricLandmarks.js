import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { projectLatLon } from "./SeoulMapData.js";
import { getGiwaRoofPBRSet, getKoreanGranitePBRSet } from "./SeoulTextureAtlas.js";

export const BLUE_HOUSE = { x: -444.3, z: -1345.8, yaw: 0.115 };
export const JONGNO_HERITAGE_BUILDINGS = new Set([
  "w279963624", // 건춘문
  "w313919889", // 학고재
  "w1138593140", "w1235076395", "w1142292111", "w1214904458", "w1138593090",
]);

// OpenStreetMap way 382428461. These are the exterior, west-facing Jongmyo wall nodes.
const JONGMYO_WEST_WALL = [
  [37.5720667, 126.9940057], [37.5721016, 126.9938989], [37.5721822, 126.9937835],
  [37.5722963, 126.9936837], [37.5725185, 126.9935023], [37.5731585, 126.9930088],
  [37.5736001, 126.9927124], [37.5740626, 126.9924528], [37.5745846, 126.9920143],
  [37.5752559, 126.9916151], [37.5757494, 126.9914455], [37.5758446, 126.9914446],
  [37.5759631, 126.9914481], [37.5765374, 126.9916523], [37.5766751, 126.9917413],
  [37.5773010, 126.9923967],
].map(([lat, lon]) => projectLatLon(lat, lon));

const stock = (color, roughness = 0.78, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function makePalette() {
  const tiles = getGiwaRoofPBRSet();
  const granite = getKoreanGranitePBRSet();
  return {
    granite: stock(0xbab4a8, 0.77, { map: granite.map, normalMap: granite.normalMap, normalScale: new THREE.Vector2(0.32, 0.32) }),
    plaster: stock(0xcfc5ac),
    stone: stock(0xffffff, 0.90, { normalMap: granite.normalMap, normalScale: new THREE.Vector2(0.23, 0.23) }),
    white: stock(0xeee7d7, 0.59),
    trim: stock(0x376157, 0.54),
    russet: stock(0x775140, 0.72),
    timber: stock(0x544235, 0.67),
    blueGiwa: stock(0x0d376b, 0.93, {
      envMapIntensity: 0.06, emissive: 0x0b3570, emissiveIntensity: 0.26,
      normalMap: tiles.normalMap, normalScale: new THREE.Vector2(0.22, 0.22), side: THREE.DoubleSide,
    }),
    charcoalGiwa: stock(0x566473, 0.89, { map: tiles.map, normalMap: tiles.normalMap, normalScale: new THREE.Vector2(0.22, 0.22), side: THREE.DoubleSide }),
    roofEnd: stock(0x674e43, 0.87, { side: THREE.DoubleSide }),
    glass: stock(0x20382e, 0.34, { metalness: 0.18 }),
    grass: stock(0x526830, 0.99, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 }),
    paving: stock(0xaaa498, 0.91, { normalMap: granite.normalMap, normalScale: new THREE.Vector2(0.25, 0.25) }),
    foliage: stock(0xffffff, 1, { vertexColors: true }),
    lamp: stock(0xeeb97b, 0.41, { emissive: 0xff9d4a, emissiveIntensity: 0.15 }),
  };
}

function box(group, name, material, dimensions, at) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), material);
  mesh.name = name;
  mesh.position.set(...at);
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function tileRoof(group, materials, { width, depth, y, rise, blue = false, frontGable = false }) {
  const roof = new THREE.Group();
  if (frontGable) roof.rotation.y = Math.PI / 2;
  group.add(roof);
  const half = (frontGable ? depth : width) / 2;
  const span = (frontGable ? width : depth) / 2;
  const material = blue ? materials.blueGiwa : materials.charcoalGiwa;
  const rim = blue ? materials.white : materials.timber;
  const profile = (u, v, side) => new THREE.Vector3(
    u * (half - (1 - v) * 0.44),
    y + rise * (1 - v) ** 1.48 + u ** 6 * (0.15 + 0.21 * v ** 3),
    side * v * span,
  );

  for (const side of [-1, 1]) {
    const positions = [], uv = [], indices = [];
    const columns = Math.ceil(half * 5);
    const rows = 12;
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      for (let col = 0; col <= columns; col++) {
        const u = col * 2 / columns - 1;
        positions.push(...profile(u, v, side));
        uv.push(col / columns * half * 0.82, v * span * 0.62);
        if (row < rows && col < columns) {
          const index = row * (columns + 1) + col;
          const next = index + columns + 1;
          if (side > 0) indices.push(index, next, index + 1, next, next + 1, index + 1);
          else indices.push(index, index + 1, next, next, index + 1, next + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const roofMesh = new THREE.Mesh(geometry, material);
    roofMesh.castShadow = true;
    roofMesh.name = blue ? "BlueGlazedGiwa" : "CharcoalGiwa";
    roof.add(roofMesh);

    const eave = [];
    for (let i = 0; i <= 10; i++) eave.push(profile(i / 5 - 1, 1, side));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(eave), 28, blue ? 0.062 : 0.037, 6);
    roof.add(new THREE.Mesh(tube, rim));
    const count = Math.ceil(half * 14);
    const ends = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.050, 0.053, 0.16, 8).rotateX(Math.PI / 2), material, count);
    const template = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      template.position.copy(profile((i + 0.5) * 2 / count - 1, 1, side));
      template.position.y -= 0.055;
      template.updateMatrix();
      ends.setMatrixAt(i, template.matrix);
    }
    ends.name = "GiwaTileEnds";
    roof.add(ends);
  }

  for (const u of [-1, 1]) {
    const contour = Array.from({ length: 17 }, (_, i) => profile(u, Math.abs(i - 8) / 8, i < 8 ? -1 : 1));
    const verts = contour.flatMap(p => [p.x * 0.995, p.y, p.z, p.x * 0.995, y - 0.10, p.z]);
    const tris = [];
    for (let i = 0; i < 32; i += 2) tris.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    if (u > 0) tris.reverse();
    const sideGeometry = new THREE.BufferGeometry();
    sideGeometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    sideGeometry.setIndex(tris);
    sideGeometry.computeVertexNormals();
    roof.add(new THREE.Mesh(sideGeometry, materials.roofEnd));
    if (blue && frontGable && u < 0) {
      const facadeX = -(half - 0.14);
      const crest = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 6, 20), materials.white);
      crest.rotation.y = -Math.PI / 2;
      crest.position.set(facadeX, y + rise * 0.49, 0);
      roof.add(crest);
    }
    roof.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(contour), 22, 0.057, 6), rim));
  }
  const ridge = [-1, -0.88, -0.5, 0, 0.5, 0.88, 1].map(u => profile(u, 0, 1));
  roof.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ridge), 24, blue ? 0.10 : 0.075, 6), rim));
  return roof;
}

function makePavilion(materials, { width, depth, height, blue = false, gable = false, bays = 4, floors = 1 }) {
  const root = new THREE.Group();
  const stone = blue ? materials.white : materials.plaster;
  const columns = blue ? materials.white : materials.timber;
  const stride = width / bays;
  box(root, "StonePlinth", materials.granite, [width + 0.45, 0.44, depth + 0.50], [0, 0.10, 0]).castShadow = true;
  box(root, "PavilionShell", stone, [width - 0.08, height, depth - 0.08], [0, 0.26 + height * 0.5, 0]).castShadow = true;
  for (const side of [-1, 1]) {
    const z = side * depth * 0.5;
    for (let i = 0; i <= bays; i++) {
      const x = width * (i / bays - 0.5);
      box(root, "Pilaster", columns, [0.13, height + 0.14, 0.23], [x, height * 0.5 + 0.24, z + side * 0.055]);
      box(root, "ColumnCapital", columns, [0.24, 0.17, 0.28], [x, height + 0.15, z + side * 0.055]);
      if (i === bays) continue;
      for (let floor = 0; floor < floors; floor++) {
        const y = 0.37 + (floor + 0.5) * height / floors;
        const paneH = height / floors * (floor === 0 ? 0.68 : 0.59);
        const paneW = stride * (blue ? 0.73 : 0.82);
        box(root, "WindowStoneFrame", columns, [paneW + 0.12, paneH + 0.10, 0.12], [x + stride * 0.5, y, z + side * 0.02]);
        box(root, "WindowInfill", materials.glass, [paneW, paneH, 0.058], [x + stride * 0.5, y, z + side * 0.09]);
        for (let k = 1; k <= 2; k++) {
          box(root, "WoodLattice", materials.timber, [0.026, paneH, 0.025], [x + (k / 3 - 0.5) * paneW + stride * 0.5, y, z + side * 0.13]);
        }
        box(root, "WoodLattice", materials.timber, [paneW, 0.036, 0.04], [x + stride * 0.5, y + paneH * 0.21, z + side * 0.13]);
      }
    }
    box(root, "GreenEaveBeam", materials.trim, [width + 0.28, 0.16, 0.31], [0, height + 0.39, z]);
    for (let x = -width / 2 + 0.18; x < width / 2; x += 0.32) {
      box(root, "RafterBracket", materials.russet, [0.090, 0.105, 0.31], [x, height + 0.29, z + side * 0.11]);
    }
  }
  tileRoof(root, materials, { width: width + 0.92, depth: depth + 0.88, y: height + 0.48, rise: blue ? height * 0.58 : height * 0.55, blue, frontGable: gable });
  return root;
}

function makeTrees(locations, materials, pruned = false) {
  const group = new THREE.Group();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.11, 1, 7), materials.timber, locations.length);
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const pos = geometry.getAttribute("position");
  const tint = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = Math.sin(14 * x + 11 * y) * Math.cos(12 * z + 7 * y) * 0.105;
    pos.setXYZ(i, x * (1 + k), y * (1 + k), z * (1 + k));
    const v = 0.78 + 0.17 * y + k * 0.85;
    tint.push(v, v, v);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  const crowns = new THREE.InstancedMesh(geometry, materials.foliage, locations.length * 5);
  const dummy = new THREE.Object3D();
  const green = new THREE.Color();
  locations.forEach(([x, y, z, scale], i) => {
    dummy.position.set(x, y + scale * 0.67, z);
    dummy.scale.set(scale, scale * 1.32, scale);
    dummy.rotation.set(0, i * 0.61, 0.1 * Math.sin(i * 1.6));
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    for (let j = 0; j < 5; j++) {
      const a = i * 2.39 + j * 2.4;
      const r = j === 0 ? 0 : 0.48;
      const height = pruned ? 1.47 : 1.72;
      dummy.position.set(x + Math.cos(a) * scale * r, y + (j === 0 ? height + 0.34 : height - j * 0.10) * scale, z + Math.sin(a) * scale * r);
      dummy.rotation.set(0, a, 0);
      const k = (j === 0 ? 0.62 : 0.55) * scale;
      dummy.scale.set(k * 1.11, k * (pruned ? 0.54 : 1.07), k);
      dummy.updateMatrix();
      const n = i * 5 + j;
      crowns.setMatrixAt(n, dummy.matrix);
      crowns.setColorAt(n, green.setHSL(0.26 + 0.035 * Math.sin(i * 0.7 + j), 0.44, 0.14 + 0.017 * j));
    }
  });
  trunks.castShadow = crowns.castShadow = true;
  group.add(trunks, crowns);
  return group;
}

export function buildBlueHouse(terrain) {
  const materials = makePalette();
  const hall = makePavilion(materials, { width: 12.6, depth: 7.6, height: 4.05, blue: true, bays: 8, floors: 2 });
  hall.name = "CheongWaDaeMainHall";
  const y0 = terrain?.getHeightAt(BLUE_HOUSE.x, BLUE_HOUSE.z) ?? 0;
  const cos = Math.cos(BLUE_HOUSE.yaw), sin = Math.sin(BLUE_HOUSE.yaw);
  const groundAt = (x, z) => {
    const px = BLUE_HOUSE.x + x * cos + z * sin;
    const pz = BLUE_HOUSE.z - x * sin + z * cos;
    return (terrain?.getExactSurfaceHeightAt?.(px, pz) ?? terrain?.getHeightAt(px, pz) ?? 0) - y0;
  };
  function foundation(x, z, width, depth, top) {
    const corners = [[x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2],
      [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2]];
    const positions = [], uv = [], faces = [];
    for (let i = 0; i < corners.length; i++) {
      const [ax, az] = corners[i];
      const [bx, bz] = corners[(i + 1) % corners.length];
      const length = Math.hypot(ax - bx, az - bz);
      const steps = Math.ceil(length);
      const offset = positions.length / 3;
      for (let j = 0; j <= steps; j++) {
        const px = THREE.MathUtils.lerp(ax, bx, j / steps);
        const pz = THREE.MathUtils.lerp(az, bz, j / steps);
        const bottom = Math.min(top - 0.18, groundAt(px, pz) - 0.13);
        positions.push(px, top, pz, px, bottom, pz);
        uv.push(j * length / steps, 0, j * length / steps, top - bottom);
        if (j < steps) {
          const n = offset + j * 2;
          faces.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const retainingWall = new THREE.Mesh(geometry, materials.granite);
    retainingWall.receiveShadow = true;
    hall.add(retainingWall);
  }
  foundation(0, 0, 12.99, 8.03, -0.10);
  for (const dir of [-1, 1]) {
    const side = makePavilion(materials, { width: 5.15, depth: 6.25, height: 2.50, blue: true, gable: true, bays: 3 });
    side.position.set(dir * 9.35, -0.15, 6.1);
    side.name = dir < 0 ? "CheongWaDaeWestPavilion" : "CheongWaDaeEastPavilion";
    hall.add(side);
    foundation(side.position.x, side.position.z, 5.54, 6.68, -0.25);
    const connection = box(hall, "CoveredConnector", materials.white, [2.89, 1.71, 2.4], [dir * 6.65, 0.39, 2.63]);
    const cap = new THREE.Group();
    cap.position.copy(connection.position);
    tileRoof(cap, materials, { width: 3.2, depth: 2.81, y: 0.98, rise: 0.43, blue: true });
    hall.add(cap);
  }
  box(hall, "GraniteTerrace", materials.granite, [19.4, 0.92, 3.0], [0, -0.28, 4.93]);
  for (let i = 0; i < 6; i++) {
    box(hall, "FormalStairTreads", materials.granite, [4.8, 0.24, 0.38], [0, 0.05 - i * 0.115, 6.59 + i * 0.31]);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      box(hall, "StoneBalustrade", materials.white, [0.16, 0.48, 0.25], [side * 2.45, 0.28 - i * 0.128, 6.42 + i * 0.38]);
    }
  }

  const grass = new THREE.PlaneGeometry(22, 17, 22, 18).rotateX(-Math.PI / 2);
  grass.translate(0, 0, 17.1);
  const pos = grass.getAttribute("position");
  const color = new THREE.Color();
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const edgeCurve = 1 - Math.max(0, z - 17) ** 2 * 0.0028;
    const curvedX = x * edgeCurve;
    pos.setXYZ(i, curvedX, groundAt(curvedX, z) + 0.066, z);
    color.setScalar(0.89 + Math.sin(z * 2.26) * 0.10 + Math.cos(x * 3.4 + z) * 0.014);
    colors.push(color.r, color.g, color.b);
  }
  grass.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  grass.computeVertexNormals();
  const garden = new THREE.Mesh(grass, materials.grass);
  garden.name = "CheongWaDaeGreatGarden";
  garden.receiveShadow = true;
  hall.add(garden);
  const treeLocations = [[-11.3, 10.6], [-8.5, 7.4], [-5.35, 6.8], [5.45, 6.9], [8.3, 8.1],
    [11.57, 11.9], [-12.5, 16.8], [12.47, 18.2], [-13.7, 22], [13.7, 23.2]];
  hall.add(makeTrees(treeLocations.map(([x, z], i) => [x, groundAt(x, z), z, 1.18 + 0.28 * Math.sin(i * 2.1)]), materials, true));
  const hillsideTrees = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 9; col++) {
      const x = (col - 4) * 4.3 + Math.sin(col * 2.75 + row) * 0.83;
      const z = -8.8 - row * 5.8 + Math.cos(col * 2.3 + row) * 1.23;
      hillsideTrees.push([x, groundAt(x, z), z, 2.15 + 0.62 * Math.sin(col * 1.66 + row)]);
    }
  }
  hall.add(makeTrees(hillsideTrees, materials));
  hall.traverse(part => { if (part.isMesh) part.userData.heritagePart = true; });
  return hall;
}

function samplePath(points, spacing) {
  const stations = [];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.001) continue;
    const dx = (bx - ax) / length, dz = (bz - az) / length;
    for (let s = carry; s < length; s += spacing) stations.push({ x: ax + dx * s, z: az + dz * s, dx, dz });
    carry = (carry - length) % spacing + spacing;
    carry %= spacing;
  }
  return stations;
}

function walls(parent, name, sections, ground, materials) {
  const palette = [0xa89d89, 0x8c8372, 0x979587, 0x7e766a, 0xb4ae9d, 0xb2a18b].map(c => new THREE.Color(c));
  const masonry = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.055), materials.stone, sections.length * 5);
  const coping = new THREE.CylinderGeometry(0.28, 0.32, 1, 10, 1, true, 0, Math.PI)
    .rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  const cap = new THREE.InstancedMesh(coping, materials.charcoalGiwa, sections.length);
  const template = new THREE.Object3D();
  for (let i = 0; i < sections.length; i++) {
    const { x, z, dx, dz } = sections[i];
    const y = ground(x, z);
    template.rotation.set(0, Math.atan2(dx, dz), 0);
    for (let row = 0; row < 5; row++) {
      const shift = row % 2 ? 0.192 : 0;
      const n = i * 5 + row;
      template.position.set(x + shift * dx, y - 0.028 + row * 0.226 + Math.sin(n * 3.71) * 0.015, z + shift * dz);
      template.scale.set(0.48 - row * 0.014 + Math.cos(n * 2.07) * 0.022, 0.24, 0.748 + 0.043 * Math.sin(n * 1.7));
      template.updateMatrix();
      masonry.setMatrixAt(n, template.matrix);
      masonry.setColorAt(n, palette[(i * 3 + row * 5 + Math.floor(i / 7)) % palette.length]);
    }
    template.position.set(x, y + 1.015, z);
    template.scale.set(1.0, 0.40, 0.795);
    template.updateMatrix();
    cap.setMatrixAt(i, template.matrix);
  }
  masonry.name = name;
  masonry.castShadow = masonry.receiveShadow = true;
  cap.name = name + "_GiwaCoping";
  parent.add(masonry, cap);
}

function paveSidewalk(parent, stations, ground, materials) {
  const positions = [], uv = [], indices = [];
  for (let i = 0; i < stations.length; i++) {
    const { x, z, dx, dz } = stations[i];
    for (const off of [1.22, 1.86]) {
      const px = x + dz * off;
      const pz = z - dx * off;
      positions.push(px, ground(px, pz) + 0.162, pz);
      uv.push(off * 1.9, i * 0.46);
    }
    if (i < stations.length - 1) {
      const n = i * 2;
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const curb = new THREE.Mesh(geometry, materials.paving);
  curb.name = "SamcheongStoneFootway";
  curb.receiveShadow = true;
  parent.add(curb);
}

export function buildJongnoHeritage(hd, terrain, nightGlowMats) {
  const materials = makePalette();
  nightGlowMats.push(materials.lamp);
  const root = new THREE.Group();
  root.name = "JongnoHeritageStreets";
  const samcheong = new THREE.Group();
  samcheong.name = "SamcheongRoad";
  const seosulla = new THREE.Group();
  seosulla.name = "SeosullaGil";
  root.add(samcheong, seosulla);
  const ground = (x, z) => terrain?.getExactSurfaceHeightAt?.(x, z) ?? terrain?.getHeightAt(x, z) ?? 0;
  const byId = new Map(hd.buildings.map(b => [b.id, b]));
  const roads = new Map(hd.roads.map(r => [r.id, r]));
  const westLane = roads.get(196079109)?.pts.toReversed() ?? [];
  const upperRoad = roads.get(551184628)?.pts ?? [];
  const facadeRoad = samplePath([...westLane, ...upperRoad], 0.73);
  const palaceWall = facadeRoad.filter(p => p.z > -1220 && p.z < -1122 &&
    Math.abs(p.z + 1157.4) > 1.7).map(p => ({ ...p, x: p.x - 2.12 }));
  walls(samcheong, "GyeongbokgungEastWall", palaceWall, ground, materials);
  const sidewalk = facadeRoad.filter(p => p.z < -1123);
  if (sidewalk.length > 1) paveSidewalk(samcheong, sidewalk, ground, materials);
  const westWall = samplePath(JONGMYO_WEST_WALL, 0.74);
  walls(seosulla, "JongmyoWestWall", westWall, ground, materials);
  const parkTrees = [];
  for (const depth of [3.6, 8.9, 14.4]) {
    westWall.forEach(({ x, z }, i) => {
      if ((i + Math.round(depth)) % 12 !== 5) return;
      const tx = x + depth + Math.cos(i * 2.41) * 1.2;
      const tz = z + Math.sin(i * 2.41) * 1.7;
      parkTrees.push([tx, ground(tx, tz), tz, 2.17 + Math.sin(i * 1.82) * 0.62]);
    });
  }
  seosulla.add(makeTrees(parkTrees, materials));

  const gate = byId.get("w279963624");
  if (gate) {
    const structure = new THREE.Group();
    structure.name = "Geonchunmun";
    structure.position.set(gate.cx, ground(gate.cx, gate.cz), gate.cz);
    structure.rotation.y = Math.PI * 0.5 + 0.06;
    for (const side of [-1, 1]) {
      box(structure, "StoneGateApproach", materials.granite, [0.72, 0.99, 1.32], [side * 0.89, 0.42, 0]);
    }
    box(structure, "StoneLintel", materials.granite, [2.48, 0.33, 1.32], [0, 1.00, 0]);
    const roof = makePavilion(materials, { width: 2.25, depth: 1.24, height: 0.69, bays: 3 });
    roof.position.y = 1.02;
    structure.add(roof);
    samcheong.add(structure);
  }
  for (const id of JONGNO_HERITAGE_BUILDINGS) {
    const b = byId.get(id);
    if (!b || b === gate) continue;
    const xs = b.pts.map(([x]) => x);
    const zs = b.pts.map(([, z]) => z);
    const width = Math.max(...zs) - Math.min(...zs) - 0.40;
    const depth = Math.max(...xs) - Math.min(...xs) - 0.42;
    const gallery = id === "w313919889";
    const group = makePavilion(materials, { width, depth, height: gallery ? 1.83 : 1.33, bays: width > 3.9 ? 4 : 3 });
    group.name = gallery ? "HakgojaeGallery" : "SeosullaHanok_" + id;
    group.position.set(b.cx, ground(b.cx, b.cz), b.cz);
    group.rotation.y = gallery ? -Math.PI / 2 + 0.23 : Math.PI / 2 + 0.1;
    box(group, "WarmPorchLantern", materials.lamp, [0.15, 0.26, 0.13], [width * 0.34, 1.25, depth / 2 + 0.16]);
    (gallery ? samcheong : seosulla).add(group);
  }
  root.traverse(part => { if (part.isMesh) part.userData.heritagePart = true; });
  return root;
}
