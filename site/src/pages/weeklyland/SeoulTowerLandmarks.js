import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bakeSurfaceMaps, surfaceHash, surfaceNoise } from "./SeoulSurfaceMaps.js";

const TAU = Math.PI * 2;
const color = (hex, roughness = 0.66, metalness = 0.12) => new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });

function add(parent, name, geometry, material, x = 0, y = 0, z = 0, casts = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = casts;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// u winds from the center of the front face; v follows the elevation so each window stays on its floor.
function cladding(rings, segments, point, v0 = 0, v1 = 1, closeNormals = true) {
  const pos = [], uv = [], indices = [];
  const stride = segments + 1;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      pos.push(...point(t, u));
      uv.push(u, THREE.MathUtils.lerp(v0, v1, t));
      if (j && i) {
        const d = j * stride + i;
        const a = d - stride - 1;
        indices.push(a, a + 1, d - 1, a + 1, d, d - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (closeNormals) {
    const normals = geo.attributes.normal;
    const n = new THREE.Vector3();
    for (let i = 0; i < normals.count; i += stride) {
      const end = i + segments;
      n.set(normals.getX(i) + normals.getX(end), normals.getY(i) + normals.getY(end), normals.getZ(i) + normals.getZ(end)).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
      normals.setXYZ(end, n.x, n.y, n.z);
    }
  }
  return geo;
}

function section(a, exponent, xRadius, zRadius, y, centerX = 0, centerZ = 0) {
  const x = Math.sin(a);
  const z = Math.cos(a);
  return [
    centerX + Math.sign(x) * Math.pow(Math.abs(x), exponent) * xRadius,
    y,
    centerZ + Math.sign(z) * Math.pow(Math.abs(z), exponent) * zRadius,
  ];
}

function curtainWall({ name, floors, bays, palette, mullion, spandrel, lit, gold = false, lotte = false }) {
  const maps = bakeSurfaceMaps({
    name, width: 512, height: floors > 80 ? 1024 : 512, wrapU: true, emissive: true,
    sample(u, v, out) {
      const floor = Math.floor(v * floors);
      const bay = Math.floor(u * bays);
      const horizontal = u * bays - bay;
      const vertical = v * floors - floor;
      const room = surfaceHash(Math.floor(bay / 2), floor, gold ? 17 : 55);
      const pane = surfaceHash(bay, floor, 73);
      const fine = surfaceNoise(u, v, 34, 51, 81);
      const stile = horizontal < 0.105 || horizontal > 0.895;
      const slab = vertical < 0.18 || vertical > 0.95;
      const mainSeam = lotte && Math.abs(u - Math.round(u * 2) * 0.5) < 0.003;
      const serviceFloor = (gold && [20, 37, 57].includes(floor)) || (lotte && [21, 39, 59, 82, 101].includes(floor));
      out.rgb = mainSeam ? 0x627486 : stile ? mullion : slab ? spandrel : palette[Math.floor(pane * palette.length) % palette.length];
      out.tint = 0.91 + fine * 0.136 - (serviceFloor ? 0.044 : 0);
      out.depth = (stile ? 0.037 : slab ? 0.016 : 0) + fine * 0.009;
      out.roughness = stile ? 0.56 : slab ? 0.45 : 0.21 + fine * 0.15;
      const closedBlind = horizontal < 0.42 && pane < 0.27;
      out.emission = !stile && !slab && !mainSeam && !serviceFloor && !closedBlind && room > (floor > floors - 5 ? 0.39 : 0.79)
        ? (0.44 + pane * 0.47) * (0.80 + 0.20 * vertical) : 0;
    },
  });
  const material = new THREE.MeshPhysicalMaterial({
    name, ...maps, roughness: 1, metalness: gold ? 0.59 : 0.28,
    envMapIntensity: gold ? 0.94 : 0.97, normalScale: new THREE.Vector2(0.82, 0.82),
    clearcoat: 0.43, clearcoatRoughness: 0.23, emissive: gold ? 0xffc789 : 0xffedd6, emissiveIntensity: 0,
  });
  material.addEventListener("dispose", () => Object.values(maps).forEach((map) => map.dispose()));
  lit.push({ material, day: 0.015, night: gold ? 1.35 : 1.75 });
  return material;
}

function withEmission(colorHex, emission, day, night, lit) {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex, roughness: 0.37, metalness: 0.19, emissive: emission, emissiveIntensity: day,
  });
  lit.push({ material: mat, day, night });
  return mat;
}

// KPF's tapered envelope flows into its paired spires. The bridge crosses the crevice at 541 m.
export function buildLotteWorldTower(lit) {
  const root = new THREE.Group();
  root.name = "Lotte World Tower";
  const height = 555 * 0.2;
  const shoulder = 0.9;
  const glaze = curtainWall({
    name: "Lotte silver-blue curtain wall", floors: 123, bays: 72, lotte: true, lit,
    palette: [0x9bb2bf, 0xa1b5c0, 0x8ba3b4, 0xbac9d0, 0x97aebb],
    mullion: 0xbecbd1, spandrel: 0x7d95a4,
  });
  const stone = color(0xc3c5c2);
  const coping = color(0xb7c4c9, 0.41, 0.34);
  const rail = color(0xabbac4, 0.43, 0.38);
  const profile = (t, a) => {
    const scale = 1 - 0.41 * t - 0.44 * Math.pow(t, 2.2);
    const notch = 0.26 * Math.pow(Math.abs(Math.cos(a)), 180) * (0.18 + t);
    const [x, y, z] = section(a, 0.66 + 0.34 * t, 8.65 * scale, 7.68 * scale, height * t);
    return [x, y, z - Math.sign(z) * notch];
  };
  add(root, "Tapered glass shaft", cladding(42, 72, (t, u) => profile(t * shoulder, u * TAU), 0, shoulder), glaze);
  for (const side of [-1, 1]) {
    const a0 = side === 1 ? 0 : Math.PI;
    const upperEdge = (t, u) => {
      const [x, y, z] = profile(shoulder + t * (1 - shoulder), a0 + u * Math.PI);
      const gap = 0.29 * Math.pow(t, 1.35);
      return [x + side * gap, y - Math.max(0, t - 0.82) * 3.2 * Math.abs(u - 0.5) * 2, z * (1 - t * 0.18)];
    };
    const spire = cladding(18, 36, upperEdge, shoulder, 1, false);
    const uv = spire.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + (side > 0 ? 0 : 1)) * 0.5);
    add(root, "Glazed split crown", spire, glaze);
    const inner = cladding(18, 1, (t, u) => upperEdge(t, side > 0 ? 1 - u : u), 0, 1, false);
    add(root, "Recessed crown cheek", inner, coping);
  }
  const bridgeY = 541 * 0.2;
  add(root, "Seoul Sky bridge", new THREE.BoxGeometry(2.2, 0.15, 0.60), rail, 0, bridgeY, 0, false);
  for (const z of [-0.30, 0.30]) {
    add(root, "Sky bridge guard", new THREE.BoxGeometry(2.2, 0.21, 0.035), rail, 0, bridgeY + 0.16, z, false);
  }
  const beacon = withEmission(0xb4493a, 0xff5742, 0.42, 2.8, lit);
  for (const side of [-1, 1]) {
    add(root, "Crown obstruction light", new THREE.SphereGeometry(0.087, 10, 6), beacon, side * 0.66, height - 0.16, 0, false);
  }
  add(root, "Tower podium", new THREE.BoxGeometry(20.2, 2.6, 19), stone, 0, 1.3);
  add(root, "Recessed lobby glazing", new THREE.BoxGeometry(19.7, 1.9, 18.8), glaze, -0.3, 2.85);
  add(root, "Lobby canopy", new THREE.BoxGeometry(21.8, 0.32, 20.0), coping, -0.4, 4.0);
  return { root, height, lightY: height - 0.1 };
}

function makeOpalGlass(lit) {
  const opal = withEmission(0xcdd6d6, 0xffdaab, 0.025, 0.56, lit);
  opal.name = "Translucent laminated museum glass";
  // Wrapped single scattering approximates light through the thin opal laminate.
  opal.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `
      #include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        vec3 incident = directionalLights[0].direction;
        float wrapped = smoothstep(-0.72, 0.08, dot(geometryNormal, incident));
        float backscatter = pow(max(0.0, dot(geometryViewDir, -incident)), 2.0);
        float thickness = 0.56 + 0.24 * abs(geometryNormal.y);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color
          * vec3(0.92, 0.96, 1.0) * exp(-thickness * 1.7) * (0.13 * wrapped + 0.36 * backscatter);
      #endif
    `);
  };
  return opal;
}

// Visit Seoul's 60 above-ground stories and the OSM base bearing set the silhouette and window grid.
export function build63Square(lit) {
  const root = new THREE.Group();
  root.name = "63 Square";
  const height = 249 * 0.2;
  const glass = curtainWall({
    name: "63 Square gold curtain wall", floors: 60, bays: 64, lit, gold: true,
    palette: [0xc59b62, 0xb38b55, 0x9e763f, 0xcbac76, 0xb8925b],
    mullion: 0xbfa783, spandrel: 0x846a4b,
  });
  const roofMat = color(0x8e8070, 0.60, 0.26);
  const shaftTop = height - 0.92;
  const point = (t, u) => {
    const taper = 1 - Math.pow(t, 0.82);
    return section(u * TAU, 0.30, 4.80 + 2.16 * taper, 3.26 + 1.16 * taper, t * shaftTop);
  };
  add(root, "Continuous tapered gold tower", cladding(30, 64, point), glass);
  add(root, "Setback mechanical crown", cladding(2, 64, (t, u) =>
    section(u * TAU, 0.30, 4.79 - 0.33 * t, 3.24 - 0.28 * t, shaftTop + t * 0.82)), roofMat);
  add(root, "Inset flat roof", cladding(1, 64, (t, u) =>
    section(u * TAU, 0.30, 4.46 * (1 - t), 2.96 * (1 - t), height - 0.10)), roofMat);
  add(root, "Roof equipment", new THREE.BoxGeometry(2.6, 0.26, 1.38), color(0x706554), -0.28, height - 0.05, 0.20);
  add(root, "Stone entrance", new THREE.BoxGeometry(15.5, 0.86, 10.4), color(0xb4a897), -0.32, 0.43);
  return { root, height, lightY: height + 0.10 };
}

export function build63Annex(lit) {
  const root = new THREE.Group();
  root.name = "Centre Pompidou Hanwha";
  const opal = makeOpalGlass(lit);
  const cap = color(0xb5bfc0);
  const wall = cladding(5, 64, (t, u) => {
    const [x, y, z] = section(u * TAU, 0.39, 13.8, 2.8, 0.55 + 3.55 * t);
    return [x, y, z + Math.cos(x * 3.5) * 0.10 * (Math.abs(z) / 2.8)];
  });
  add(root, "Opal glass double skin", wall, opal);
  add(root, "Museum parapet and roof", cladding(1, 64, (t, u) =>
    section(u * TAU, 0.39, 13.8 * (1 - t), 2.8 * (1 - t), 4.1)), cap);
  add(root, "Recessed entrance", new THREE.BoxGeometry(7.4, 1.4, 0.22), color(0x667982, 0.34), 2.7, 1.15, 2.61, false);
  return root;
}

export function buildNamsanTower(lit) {
  const root = new THREE.Group();
  root.name = "N Seoul Tower";
  const concrete = color(0xc9c8c0, 0.87, 0.03);
  const gray = color(0xbfc5c6, 0.5, 0.20);
  const dark = color(0x777e80);
  const white = color(0xd4d6cf, 0.60, 0.19);
  const red = color(0xb04e45, 0.63, 0.19);
  const deck = curtainWall({
    name: "Namsan observation windows", floors: 4, bays: 42, lit,
    palette: [0x5c7480, 0x66818c, 0x71878e], mullion: 0xc9cbd0, spandrel: 0x7c9199,
  });
  const addCylinder = (name, lower, upper, start, end, material, n = 40) =>
    add(root, name, new THREE.CylinderGeometry(upper, lower, end - start, n), material, 0, (start + end) * 0.5);
  addCylinder("Lower Seoul Tower Plaza", 5.70, 5.72, 0, 1.16, concrete);
  addCylinder("Circular upper terrace", 4.45, 4.62, 1.16, 2.42, gray);
  addCylinder("White reinforced concrete shaft", 1.92, 1.29, 1.2, 22.6, concrete);
  addCylinder("Observation undercroft", 1.37, 3.05, 20.3, 22.6, white);
  addCylinder("Observation glazing", 3.05, 3.05, 22.6, 26.04, deck);
  addCylinder("Observation roof", 3.20, 2.70, 26.04, 27.14, gray);
  const ring = withEmission(0x6b8799, 0x79bbe8, 0.015, 1.42, lit);
  addCylinder("Slim observation lightband", 3.085, 3.085, 25.94, 26.075, ring);
  addCylinder("Broadcast mast plinth", 1.3, 1.04, 27.14, 30.2, dark, 20);
  const mast = [[30.2, 33.3, 1.04, 0.60], [33.3, 36.3, 0.60, 0.48], [36.3, 39.2, 0.48, 0.39],
    [39.2, 42.5, 0.39, 0.31], [42.5, 45.3, 0.31, 0.19], [45.3, 47.34, 0.19, 0.048]];
  for (const [i, [start, end, lower, upper]] of mast.entries()) {
    addCylinder("Striped broadcast antenna", lower, upper, start, end, i % 2 ? white : red, 16);
  }
  const beacon = withEmission(0xe44245, 0xff3b36, 0.26, 2.6, lit);
  add(root, "Mast obstruction light", new THREE.SphereGeometry(0.10, 10, 6), beacon, 0, 47.25, 0, false);
  return { root, height: 47.34, lightY: 27.24 };
}

export function buildJamsilStadium() {
  const root = new THREE.Group();
  root.name = "Jamsil Olympic Stadium";
  const concrete = color(0xb3b3a9);
  const roof = color(0xd3d1c4, 0.67, 0.13);
  const dark = color(0x777d7a);
  const track = color(0x975a44, 0.92);
  const line = color(0xdcd1b9, 0.90);
  const grass = color(0x477d4f, 0.96);
  const ellipse = (u, x, y, z) => [Math.sin(u * TAU) * x, y, Math.cos(u * TAU) * z];
  const belt = (name, rings, material, shape) =>
    add(root, name, cladding(rings, 80, (t, u) => ellipse(u, ...shape(t, u))), material);
  belt("Raised concrete concourse", 3, concrete, (t) => [24 + t * 0.4, t * 3.5, 25.6 + t * 0.4]);
  belt("Recessed outer concourse band", 1, dark, (t) => [24.37, 3.4 + t * 2.0, 25.96]);
  belt("Upper bowl", 4, concrete, (t) => [24.3 + t * 1.1, 5.35 + 5.2 * t, 25.9 + t * 0.90]);
  belt("Low curved concrete canopy", 8, roof, (t, u) => [
    26.0 - 4.9 * t, 10.5 + Math.sin(u * TAU) ** 2 * 0.83 + Math.sin(t * Math.PI) * 0.65 - t * 0.70, 27.4 - 4.35 * t,
  ]);
  const seats = color(0xffffff, 0.95, 0.02);
  const seatMaps = bakeSurfaceMaps({
    name: "Jamsil seating blocks", width: 512, height: 256, wrapU: true,
    sample(u, v, out) {
      const block = Math.floor(u * 24);
      const bay = u * 24 - block;
      const seat = (u * 312) % 1;
      const row = (v * 25) % 1;
      const aisle = bay < 0.105 || v > 0.965 || Math.abs(v - 0.46) < 0.028;
      const step = row < 0.16;
      out.rgb = aisle ? 0xa8a59b : step ? 0x777d76 : block % 4 < 2 ? 0x506f73 : 0x79928f;
      out.tint = 0.94 + surfaceHash(Math.floor(u * 312), Math.floor(v * 25), 7) * 0.12 - (seat < 0.12 ? 0.10 : 0);
      out.depth = aisle ? 0.02 : step ? 0.01 : 0.038;
      out.roughness = 0.91;
    },
  });
  Object.assign(seats, seatMaps);
  seats.addEventListener("dispose", () => Object.values(seatMaps).forEach((map) => map.dispose()));
  const terraces = [[23.50, 9.85, 25.15], [22.87, 9.20, 24.45], [21.93, 8.01, 23.57],
    [20.65, 6.47, 22.25], [20.02, 5.96, 21.82], [19.55, 5.93, 21.58],
    [18.88, 5.17, 21.38], [17.38, 3.18, 20.45], [15.28, 1.35, 19.65], [12.25, 0.40, 18.97]];
  belt("Continuous stepped seating bowl", 36, seats, (t) => {
    const at = t * (terraces.length - 1);
    const i = Math.min(terraces.length - 2, Math.floor(at));
    const a = terraces[i];
    const b = terraces[i + 1];
    const row = Math.floor((at - i) * 6) / 6;
    return [THREE.MathUtils.lerp(a[0], b[0], at - i), THREE.MathUtils.lerp(a[1], b[1], row),
      THREE.MathUtils.lerp(a[2], b[2], at - i)];
  });

  const runPoint = (u, radius, y) => {
    const straight = 7.4;
    // Angles use the outer lane's distances so straights and bends stay lined up between lanes.
    const distance = u * (straight * 4 + Math.PI * 22.8);
    const turnWidth = Math.PI * 11.4;
    if (distance <= turnWidth) {
      const a = distance / turnWidth * Math.PI;
      return [-Math.cos(a) * radius, y, straight + Math.sin(a) * radius];
    }
    if (distance <= turnWidth + straight * 2) return [radius, y, straight - (distance - turnWidth)];
    if (distance <= turnWidth * 2 + straight * 2) {
      const a = (distance - turnWidth - straight * 2) / turnWidth * Math.PI;
      return [Math.cos(a) * radius, y, -straight - Math.sin(a) * radius];
    }
    return [-radius, y, -straight + Math.min(straight * 2, distance - turnWidth * 2 - straight * 2)];
  };
  add(root, "Terracotta track and straightaways", cladding(2, 144, (t, u) => runPoint(u, 11.4 - 2.66 * t, 0.24)), track);
  const turf = cladding(2, 144, (t, u) => {
    const [x, y, z] = runPoint(u, 8.74, 0.25);
    return [x * (1 - t), y, z * (1 - t)];
  });
  add(root, "Stadium grass infield", turf, grass, 0, 0, 0, false);
  const lanes = Array.from({ length: 9 }, (_, i) => cladding(1, 144, (t, u) =>
    runPoint(u, 11.35 - i * 0.317 - t * 0.032, 0.253)));
  add(root, "Lane markings", mergeGeometries(lanes), line, 0, 0, 0, false);
  lanes.forEach((g) => g.dispose());
  const turfLines = [];
  const mark = (width, length, x, z) => turfLines.push(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(x, 0.268, z));
  for (const x of [-6.80, 6.80]) mark(0.065, 21, x, 0);
  for (const z of [-10.5, 0, 10.5]) mark(13.6, 0.065, 0, z);
  for (const side of [-1, 1]) {
    for (const x of [-4.0, 4.0]) mark(0.055, 3.25, x, side * 8.875);
    mark(8.0, 0.055, 0, side * 7.25);
  }
  turfLines.push(new THREE.RingGeometry(1.65, 1.71, 44).rotateX(-Math.PI / 2).translate(0, 0.268, 0));
  add(root, "Football pitch markings", mergeGeometries(turfLines), line, 0, 0, 0, false);
  turfLines.forEach((g) => g.dispose());
  const ribPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.22, -0.37), new THREE.Vector3(0, 2.8, 0.36),
    new THREE.Vector3(0, 6.1, 0.61), new THREE.Vector3(0, 8.6, 1.13), new THREE.Vector3(0, 10.4, 1.62),
  ]);
  const ribs = new THREE.InstancedMesh(new THREE.TubeGeometry(ribPath, 10, 0.31, 5, false), concrete, 48);
  ribs.name = "Swept exterior concrete ribs";
  ribs.castShadow = true;
  ribs.receiveShadow = true;
  const pose = new THREE.Object3D();
  for (let i = 0; i < ribs.count; i++) {
    const a = i / ribs.count * TAU;
    pose.position.set(Math.sin(a) * 24.15, 0, Math.cos(a) * 25.75);
    pose.rotation.y = a;
    pose.updateMatrix();
    ribs.setMatrixAt(i, pose.matrix);
  }
  root.add(ribs);
  return root;
}
