import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bakeSurfaceMaps, surfaceNoise } from "./SeoulSurfaceMaps.js";
import { createHeadlightVolumetricMaterial } from "./VolumetricLightEngine.js";

const KF_BODY = [
  [-0.96, 0.87, 0.35, 0.27], [-0.84, 0.98, 0.41, 0.28], [-0.63, 1.04, 0.50, 0.33],
  [-0.35, 1.02, 0.58, 0.38], [-0.05, 0.99, 0.61, 0.40], [0.19, 0.94, 0.58, 0.40],
  [0.40, 0.78, 0.52, 0.32], [0.52, 0.62, 0.41, 0.25], [0.63, 0.49, 0.31, 0.19],
  [0.74, 0.34, 0.22, 0.14], [0.83, 0.22, 0.146, 0.088], [0.90, 0.137, 0.090, 0.057],
  [0.95, 0.065, 0.047, 0.034], [0.982, 0.025, 0.019, 0.016], [1, 0.005, 0.005, 0.004],
];
const T_BODY = [
  [-0.96, 0.40, 0.32, 0.29], [-0.82, 0.54, 0.44, 0.34], [-0.58, 0.68, 0.51, 0.42],
  [-0.23, 0.77, 0.55, 0.47], [0.10, 0.77, 0.55, 0.45], [0.34, 0.67, 0.52, 0.37],
  [0.54, 0.51, 0.42, 0.28], [0.66, 0.40, 0.32, 0.22], [0.76, 0.30, 0.24, 0.16],
  [0.86, 0.19, 0.148, 0.104], [0.94, 0.086, 0.072, 0.059], [0.98, 0.025, 0.024, 0.021],
  [1, 0.006, 0.006, 0.005],
];

// Higher UV density along the recessed panel seams, flat paint colors elsewhere.
function makeSkin(isKF, part) {
  const body = part === "fuselage";
  const fin = part === "tail";
  return bakeSurfaceMaps({
    width: 512, height: 512, wrapU: body, name: (isKF ? "KF-21 " : "T-50B ") + part,
    sample(u, v, out) {
      const top = Math.abs(u - 0.5);
      const curve = body ? top - (0.138 + 0.125 * v * v) : fin
        ? v - (0.66 - u * 0.21) : v - (0.48 - u * 0.25 + 0.32 * u * u);
      const radome = body && v >= 0.804 + 0.017 * Math.cos(u * Math.PI * 2);
      const coat = isKF
        ? (radome ? 0x353f48 : curve > 0 ? 0x63747f : 0x4a5965)
        : (curve > 0.19 ? 0xe2e7ec : curve > 0.174 ? 0x252932 : curve > 0.035 ? 0xf0b923 : 0x1c242c);
      const seamX = Math.abs(((u * (body ? 8 : 4)) % 1) - 0.5);
      const bayY = (v * (body ? 9 : 6) + (body ? top * 2.1 : u * 0.45)) % 1;
      const hatch = Math.max(Math.abs(u - 0.55) * 4.8, Math.abs(v - 0.52) * 6.4);
      const seam = (seamX < 0.014 && bayY > 0.24 && bayY < 0.82)
        || (Math.abs(bayY - 0.18) < 0.010 && seamX < 0.45)
        || (isKF && body && v > 0.77 && Math.abs(v - 0.804 - 0.017 * Math.cos(u * Math.PI * 2)) < 0.003)
        || (isKF && !fin && Math.abs(hatch - 0.49) < 0.012);
      const fastener = !fin && Math.abs(bayY - 0.218) < 0.009 && Math.abs((u * 48) % 1 - 0.5) < 0.10;
      const aftVent = body && top > 0.10 && top < 0.19 && v > 0.137 && v < 0.222
        && Math.abs(((v * 67 + top * 3.4) % 1) - 0.5) < 0.125;
      const hinge = fin && Math.abs(u - (0.34 - 0.19 * v)) < 0.005;
      const chineTrim = isKF && body && v > 0.47 && v < 0.85 && Math.abs(top - (0.143 + v * 0.012)) < 0.003;
      const cloud = surfaceNoise(u, v, 12, 9, 7) - 0.5;
      const grain = surfaceNoise(u, v, 174, 240, 13) - 0.5;
      const grime = body ? Math.pow(1 - v, 7) * (0.07 + Math.abs(cloud) * 0.26) : 0;
      const edgeTrim = (fin && v > 0.88) || (!body && !fin && v < 0.055);
      out.rgb = chineTrim ? 0x8496a1 : edgeTrim ? (isKF ? 0x8799a4 : 0xe4ae26) : coat;
      out.tint = 1 + cloud * (isKF ? 0.085 : 0.043) + grain * 0.025 - grime
        - (aftVent ? 0.59 : hinge || seam ? 0.26 : 0) + (fastener ? 0.11 : 0);
      out.depth = cloud * 0.014 + grain * 0.008 - (aftVent ? 0.105 : hinge || seam ? 0.066 : 0) + (fastener ? 0.024 : 0);
      out.roughness = (radome ? 0.64 : edgeTrim || chineTrim ? 0.31 : isKF ? 0.52 : 0.30)
        + cloud * 0.16 + grain * 0.08 + (hinge || seam ? 0.21 : 0) + grime;
      if (!body && !fin) {
        const dx = (u - 0.68) * 1.35;
        const dy = (v - 0.34) * 1.1;
        const radius = Math.hypot(dx, dy);
        if (radius < 0.070) {
          const reverse = dy > (dx < 0 ? Math.sqrt(Math.max(0, 0.027 ** 2 - (dx + 0.027) ** 2))
            : -Math.sqrt(Math.max(0, 0.027 ** 2 - (dx - 0.027) ** 2)));
          out.rgb = radius > 0.054 ? 0xe4e6e3 : reverse ? 0xb73345 : 0x244d92;
          out.tint = 0.97 + cloud * 0.04;
          out.roughness += 0.04;
        }
      }
    },
  });
}

function loft(sections, { arc = Math.PI * 2, sides = 32, chine = 0, halfLength = 1, baseY = 0 } = {}) {
  const pos = [], uv = [], indices = [];
  const firstZ = sections[0][0];
  const lastZ = sections.at(-1)[0];
  for (const [z, width, top, bottom] of sections) {
    for (let i = 0; i <= sides; i++) {
      const u = i / sides;
      const a = (u - 0.5) * arc;
      const x = Math.sin(a);
      const y = Math.cos(a);
      const shoulder = Math.max(0, 1 - Math.abs(Math.abs(x) - 0.71) * 4.0) * (y > 0 ? 0.105 : 0.032);
      pos.push(
        x * width * (1 + chine * (0.055 * Math.abs(x) + shoulder)),
        baseY + y * (y < 0 ? bottom : top) * (1 - chine * 0.31 * Math.abs(x)),
        z * halfLength,
      );
      uv.push(u, Math.abs(z - firstZ) / Math.abs(lastZ - firstZ));
    }
  }
  const stride = sides + 1;
  for (let row = 0; row < sections.length - 1; row++) {
    for (let i = 0; i < sides; i++) {
      const a = row * stride + i;
      const c = a + stride;
      if (firstZ < lastZ) indices.push(a, c, a + 1, a + 1, c, c + 1);
      else indices.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (arc === Math.PI * 2) {
    const normals = geo.attributes.normal;
    const n = new THREE.Vector3();
    for (let i = 0; i < normals.count; i += stride) {
      n.set(normals.getX(i) + normals.getX(i + sides), normals.getY(i) + normals.getY(i + sides), normals.getZ(i) + normals.getZ(i + sides)).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
      normals.setXYZ(i + sides, n.x, n.y, n.z);
    }
  }
  return geo;
}

function extrude(points, depth, bevel, isFin = false, mirrorUV = false) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
  const position = geo.attributes.position;
  const uv = geo.attributes.uv;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const width = max.x - min.x;
  const height = max.y - min.y;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i) - depth * 0.5;
    const u = (x - min.x) / width;
    uv.setXY(i, mirrorUV ? 1 - u : u, (y - min.y) / height);
    if (isFin) position.setXYZ(i, -z, y, x);
    else position.setXYZ(i, x, z, -y);
  }
  geo.boundingBox = null;
  geo.computeVertexNormals();
  return geo;
}

function mesh(parent, name, geo, mat, x = 0, y = 0, z = 0, shadow = true) {
  const result = new THREE.Mesh(geo, mat);
  result.name = name;
  result.position.set(x, y, z);
  result.castShadow = shadow;
  result.receiveShadow = shadow;
  parent.add(result);
  return result;
}

function taperedWing(points, mirrorUV) {
  const geo = extrude(points, 0.068, 0.012, false, mirrorUV);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const span = uv.getX(i);
    position.setY(i, position.getY(i) * (1 - 0.63 * span) + 0.032 * span * span);
  }
  geo.computeVertexNormals();
  return geo;
}

function tube(path, radius, segments = 20) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), segments, radius, 6, false);
}

function addIntake(root, side, isKF, hull, trim, cavity) {
  const front = isKF ? 2.28 : 2.04;
  const x = isKF ? 0.99 : 0.70;
  const y = isKF ? -0.13 : -0.20;
  const shell = loft([
    [front - 2.9, 0.21, 0.24, 0.17], [front - 1.70, 0.35, 0.32, 0.26],
    [front - 0.34, 0.34, 0.32, 0.28], [front, 0.31, 0.28, 0.244],
    [front + 0.055, 0.274, 0.246, 0.213],
  ], { sides: isKF ? 10 : 20, chine: isKF ? 1 : 0.25 });
  mesh(root, "Intake fairing", shell, hull, side * x, y);
  const duct = loft([
    [front + 0.055, 0.274, 0.246, 0.213], [front - 0.18, 0.234, 0.205, 0.181],
    [front - 0.46, 0.145, 0.14, 0.12], [front - 0.53, 0.005, 0.005, 0.005],
  ], { sides: isKF ? 10 : 20, chine: isKF ? 1 : 0.25 });
  mesh(root, "Recessed intake duct", duct, cavity, side * x, y, 0, false);
  mesh(root, "Intake lip", tube([
    [side * (x - 0.21), y + 0.17, front - 0.03],
    [side * x, y + 0.259, front + 0.035],
    [side * (x + 0.21), y + 0.13, front + 0.01],
  ], 0.023), trim);
}

function addCockpit(root, spec, isKF, trim, glass) {
  const group = new THREE.Group();
  group.name = "Cockpit";
  root.add(group);
  const z = isKF ? 2.10 : 1.66;
  const sections = isKF
    ? [[-1.35, 0.04, 0.03, 0], [-1.12, 0.35, 0.23, 0], [-0.64, 0.51, 0.51, 0], [-0.05, 0.52, 0.61, 0], [0.43, 0.46, 0.54, 0], [0.87, 0.30, 0.31, 0], [1.27, 0.05, 0.035, 0]]
    : [[-1.59, 0.04, 0.04, 0], [-1.26, 0.37, 0.36, 0], [-0.83, 0.45, 0.57, 0], [-0.28, 0.47, 0.60, 0], [0.25, 0.44, 0.51, 0], [0.72, 0.39, 0.47, 0], [1.21, 0.26, 0.26, 0], [1.62, 0.04, 0.034, 0]];
  const baseY = 0.48;
  mesh(group, "Canopy glazing", loft(sections, { arc: Math.PI, sides: 36, baseY }), glass, 0, 0, z, false);
  const frames = [];
  for (const side of [-1, 1]) {
    frames.push(tube(sections.map(([s, w]) => [w * side, baseY, s + z]), 0.026, 24));
  }
  for (const [s, w, h] of sections.filter((_, i) => isKF ? i === 4 : i === 3 || i === 5)) {
    const arch = Array.from({ length: 13 }, (_, i) => {
      const a = i * Math.PI / 12;
      return [Math.cos(a) * w, baseY + Math.sin(a) * h, s + z];
    });
    frames.push(tube(arch, 0.018, 32));
  }
  const frame = mergeGeometries(frames);
  frames.forEach((g) => g.dispose());
  mesh(group, "Canopy frame", frame, trim);
  const seat = new THREE.MeshStandardMaterial({ color: 0x31383a, roughness: 0.9 });
  for (const s of (isKF ? [z - 0.25] : [z + 0.32, z - 0.64])) {
    const back = mesh(group, "Seat back", new THREE.BoxGeometry(0.29, 0.37, 0.16), seat, 0, 0.67, s, false);
    back.rotation.x = -0.22;
    mesh(group, "Seat headrest", new THREE.BoxGeometry(0.18, 0.14, 0.15), seat, 0, 0.87, s - 0.045, false);
  }
  const eye = spec.cockpitEye;
  const dash = mesh(group, "Instrument coaming", new THREE.SphereGeometry(0.36, 18, 10), trim, 0, eye.y - 0.35, eye.z + 0.56, false);
  dash.scale.set(1, 0.56, 0.66);
  const display = new THREE.MeshBasicMaterial({ color: 0x4fbd9e, side: THREE.DoubleSide });
  const glassHUD = new THREE.MeshBasicMaterial({ color: 0x68d3aa, transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide });
  mesh(group, "Combiner glass", new THREE.PlaneGeometry(0.24, 0.15), glassHUD, 0, eye.y - 0.16, eye.z + 0.50, false).rotation.x = -0.22;
  mesh(group, "Instrument display", new THREE.PlaneGeometry(0.23, 0.055), display, 0, eye.y - 0.28, eye.z + 0.382, false);
  const reticle = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.055, -0.012, 0), new THREE.Vector3(-0.016, -0.012, 0),
    new THREE.Vector3(0.016, -0.012, 0), new THREE.Vector3(0.055, -0.012, 0),
    new THREE.Vector3(0, -0.018, 0), new THREE.Vector3(0, -0.031, 0),
  ]);
  const mark = new THREE.LineSegments(reticle, new THREE.LineBasicMaterial({ color: 0x7cf1bd, transparent: true, opacity: 0.5 }));
  mark.position.set(0, eye.y - 0.14, eye.z + 0.46);
  group.add(mark);
}

function addNozzle(root, offset, isKF, metal, lining, lip, glow) {
  const { x, y, z } = offset;
  const r = isKF ? 0.335 : 0.368;
  const profile = [[r * 1.16, 0.51], [r * 1.07, 0.26], [r, -0.29], [r * 0.83, -0.29], [r * 0.72, 0.31]];
  const shell = mesh(root, "Hollow titanium nozzle", new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 32), metal, x, y, z);
  shell.rotation.x = Math.PI * 0.5;
  const petals = [];
  const petalOutline = extrude([
    [-0.061, -0.22], [0.054, -0.22], [0.041, 0.13], [0.011, 0.255], [-0.031, 0.216], [-0.051, 0.095],
  ], 0.017, 0.006);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const petal = petalOutline.clone().rotateZ(a - Math.PI * 0.5);
    petal.translate(x + Math.cos(a) * (r + 0.023), y + Math.sin(a) * (r + 0.023), z - 0.06 + (i % 2) * 0.037);
    petals.push(petal);
  }
  petalOutline.dispose();
  const petalGeo = mergeGeometries(petals);
  petals.forEach((g) => g.dispose());
  mesh(root, "Nozzle petals", petalGeo, lining);
  mesh(root, "Heat-tinted nozzle lip", new THREE.RingGeometry(r * 0.80, r * 1.04, 32), lip,
    x, y, z - 0.304).rotation.y = Math.PI;
  const core = mesh(root, "Recessed flame holder", new THREE.RingGeometry(r * 0.42, r * 0.64, 32), glow, x, y, z + 0.045, false);
  core.rotation.y = Math.PI;
  const throat = mesh(root, "Shadowed nozzle interior", new THREE.CircleGeometry(r * 0.75, 32), lining, x, y, z + 0.055, false);
  throat.rotation.y = Math.PI;
  return z - 0.30;
}

export function buildJetVisual(spec, plumeShader, vaporShader) {
  const root = new THREE.Group();
  root.name = "SeoulJet_" + spec.id;
  root.scale.setScalar(spec.modelScale ?? 1);
  const isKF = spec.twinEngine;
  const textures = [];
  const skinMats = ["fuselage", "wing", "tail"].map((part) => {
    const maps = makeSkin(isKF, part);
    textures.push(...Object.values(maps));
    return new THREE.MeshPhysicalMaterial({
      ...maps, roughness: 1, metalness: isKF ? 0.37 : 0.10, envMapIntensity: isKF ? 0.84 : 0.92,
      normalScale: new THREE.Vector2(0.71, 0.71), clearcoat: isKF ? 0.19 : 0.62, clearcoatRoughness: isKF ? 0.34 : 0.22,
    });
  });
  const [hull, wing, tail] = skinMats;
  const trim = new THREE.MeshStandardMaterial({ color: isKF ? 0x686e72 : 0x2c3036, roughness: 0.53, metalness: 0.30 });
  const duct = new THREE.MeshStandardMaterial({ color: 0x151c22, side: THREE.BackSide, roughness: 0.89, envMapIntensity: 0.35 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: isKF ? 0x38434b : 0x25384d,
    roughness: 0.12, metalness: 0.45, clearcoat: 0.94, clearcoatRoughness: 0.085,
    iridescence: isKF ? 0.49 : 0.26, iridescenceIOR: 1.4, iridescenceThicknessRange: [235, 350],
    envMapIntensity: 1.18,
  });
  mesh(root, "Fuselage", loft(isKF ? KF_BODY : T_BODY, { halfLength: spec.lengthU * 0.5, sides: 48, chine: isKF ? 1 : 0.20 }), hull);
  addCockpit(root, spec, isKF, trim, glass);

  const span = spec.spanU / 2;
  const ailerons = [], stabilizers = [];
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xcbd6dd });
  const formationMat = new THREE.MeshStandardMaterial({
    color: isKF ? 0xa2b297 : 0xf3d280, emissive: isKF ? 0xa6d0b2 : 0xe9a43e, emissiveIntensity: 0.30, roughness: 0.41,
  });
  const engineShoulder = isKF ? loft([
    [-5.35, 0.29, 0.23, 0.14], [-4.45, 0.40, 0.41, 0.20], [-3.25, 0.43, 0.49, 0.21],
    [-1.7, 0.37, 0.47, 0.17], [-0.4, 0.18, 0.30, 0.10], [0.72, 0.03, 0.06, 0.03],
  ], { sides: 24, chine: 0.72 }) : null;
  if (!isKF) {
    mesh(root, "Canopy-to-tail dorsal fairing", loft([
      [-3.45, 0.13, 0.35, 0.08], [-2.35, 0.20, 0.37, 0.12], [-1.06, 0.24, 0.45, 0.12], [0.32, 0.042, 0.13, 0.06],
    ], { sides: 24, baseY: 0.27 }), hull);
  }
  const rail = new THREE.CapsuleGeometry(isKF ? 0.052 : 0.079, isKF ? 1.18 : 0.99, 4, 10);
  rail.rotateX(Math.PI * 0.5);
  for (const side of [-1, 1]) {
    addIntake(root, side, isKF, hull, trim, duct);
    if (engineShoulder) mesh(root, "Blended engine shoulder", engineShoulder, hull, side * 0.64);
    const shape = (points) => points.map(([x, z]) => [side * x, -z]);
    mesh(root, "Leading-edge root extension", extrude(shape([
      [0.57, isKF ? 3.21 : 2.97], [1.04, 1.63], [1.63, 0.63], [0.80, -0.18],
    ]), 0.069, 0.019), trim, 0, 0.027);
    mesh(root, "Swept wing", taperedWing(shape([
      [0.78, isKF ? 1.49 : 1.15], [1.37, isKF ? 0.93 : 0.59], [span - 0.09, isKF ? -1.36 : -1.08],
      [span - 0.025, isKF ? -1.91 : -1.55], [span - 0.18, isKF ? -2.38 : -1.98],
      [span * 0.81, isKF ? -2.28 : -1.95], [span * 0.53, isKF ? -2.08 : -1.72], [0.78, isKF ? -2.49 : -2.28],
    ]), side < 0), wing, 0, -0.015);
    const stripeZ = isKF ? -1.56 : -1.27;
    mesh(root, "Inset wing formation light", extrude(shape([
      [span * 0.82, stripeZ + 0.18], [span * 0.96, stripeZ],
      [span * 0.96, stripeZ - 0.084], [span * 0.82, stripeZ + 0.096],
    ]), 0.009, 0.004), formationMat, 0, 0.036, 0, false);
    const z = isKF ? -2.24 : -1.92;
    ailerons.push(mesh(root, "Hinged flaperon", extrude(shape([
      [-span * 0.17, 0.095], [span * 0.17, -0.145], [span * 0.156, -0.39], [-span * 0.17, -0.30],
    ]), 0.06, 0.017), trim, side * span * 0.70, -0.018, z));
    stabilizers.push(mesh(root, "All-moving horizontal tail", extrude(shape([
      [0, 0.50], [isKF ? 1.63 : 1.39, -0.45], [isKF ? 1.59 : 1.35, -0.98], [0.04, -0.71],
    ]), 0.071, 0.014), wing, side * (isKF ? 0.65 : 0.40), -0.05, isKF ? -4.36 : -3.55));
    mesh(root, isKF ? "Wingtip rail" : "Wingtip smoke pod", rail, trim, side * span, -0.015, spec.wingtipZ - 0.04);
    const nav = new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff5242 : 0x54ffd1 });
    mesh(root, "Wingtip navigation lens", new THREE.SphereGeometry(0.071, 10, 6).scale(0.76, 0.55, 1.65), nav,
      side * (span - 0.02), 0.035, spec.wingtipZ + 0.38, false);
  }

  for (const side of (isKF ? [-1, 1] : [0])) {
    const height = isKF ? 1.99 : 2.22;
    const fin = mesh(root, "Swept vertical tail", extrude([
      [-1.12, 0], [1.11, 0], [0.14, height * 0.76], [-0.35, height], [-0.60, height * 0.985], [-0.88, height * 0.83], [-1.05, height * 0.61],
    ], 0.064, 0.015, true), tail, side * 0.77, isKF ? 0.38 : 0.49, isKF ? -3.83 : -3.04);
    fin.rotation.z = -side * 0.35;
    mesh(fin, "Tail navigation lens", new THREE.SphereGeometry(0.046, 8, 6), strobeMat, 0, height - 0.041, -0.545, false);
  }

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xc75745 });
  mesh(root, "Belly beacon lens", new THREE.SphereGeometry(0.078, 10, 8), beaconMat, 0, -0.43, 0.21, false);
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x646064, metalness: 0.78, roughness: 0.41 });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x413b3c, metalness: 0.55, roughness: 0.63 });
  const nozzleLipMat = new THREE.MeshStandardMaterial({ color: 0x887262, metalness: 0.80, roughness: 0.33 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xcb572d });
  const abMaterials = [];
  for (const offset of spec.nozzleOffsets) {
    const nozzleEnd = addNozzle(root, offset, isKF, nozzleMat, linerMat, nozzleLipMat, glow);
    const length = isKF ? 2.3 : 2.8;
    const plumeGeo = new THREE.CylinderGeometry(isKF ? 0.256 : 0.29, 0.02, length, 20, 14, true);
    plumeGeo.translate(0, -length * 0.5, 0).rotateX(Math.PI * 0.5);
    const abMat = new THREE.ShaderMaterial({
      name: "Jet afterburner", ...plumeShader,
      uniforms: {
        uTime: { value: 0 }, uThrottle: { value: 0 },
        uInnerColor: { value: new THREE.Color(0xffe9be) }, uOuterColor: { value: new THREE.Color(isKF ? 0x927bff : 0xf16d37) },
      },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    mesh(root, "Afterburner plume", plumeGeo, abMat, offset.x, offset.y, nozzleEnd, false);
    abMaterials.push(abMat);
  }

  const landingBeamMat = createHeadlightVolumetricMaterial();
  landingBeamMat.uniforms.uColor.value.setHex(0xffe7bd);
  const lightGroup = new THREE.Group();
  lightGroup.name = "Jet landing light scattering";
  lightGroup.visible = false;
  root.add(lightGroup);
  const landingLens = new THREE.MeshBasicMaterial({ color: 0xffead2 });
  const spotGeo = new THREE.ConeGeometry(2.6, 21, 20, 6, true);
  spotGeo.translate(0, -10.5, 0).rotateX(-Math.PI * 0.59);
  for (const side of [-1, 1]) {
    mesh(lightGroup, "Landing beam", spotGeo, landingBeamMat, side * 0.73, -0.43, 1.05, false);
    mesh(lightGroup, "Landing lamp", new THREE.SphereGeometry(0.065, 8, 6), landingLens, side * 0.73, -0.43, 1.05, false);
  }
  const vaporMat = new THREE.ShaderMaterial({
    name: "Mach condensation", ...vaporShader,
    uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 }, uProgress: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
  const vaporGeo = new THREE.ConeGeometry(3.55, 4.9, 56, 10, true);
  vaporGeo.rotateX(Math.PI * 0.5);
  const vaporCone = mesh(root, "Mach condensation cone", vaporGeo, vaporMat, 0, 0.05, -0.60, false);
  vaporCone.visible = false;
  vaporCone.renderOrder = 17;

  return {
    root, textures, abMaterials, glow, ailerons, stabilizers, strobeMat, beaconMat,
    vaporCone, vaporMat, lightGroup, landingBeamMat,
  };
}
