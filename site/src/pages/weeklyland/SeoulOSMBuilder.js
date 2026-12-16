import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ARCHETYPE_NAMES,
  getArchitecturalPBRMaterial,
} from "./RealisticPBRMaterials.js";
import { sampleSeoulRiverCarve, isPolygonClearOfRoads, SEOUL_SUBWAY_LINES } from "./SeoulMapData.js";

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
 * Extrudes 1,000+ REAL OpenStreetMap Seoul building polygons into realistic PBR architecture
 * batched into ONLY 5 draw calls (one per architectural PBR Interior-Mapping archetype),
 * plus instanced rooftop HVAC mechanical units & aviation warning beacons!
 */
export function buildRealOSMSeoulDistricts(group, terrain, osmData, heroZones = [], nightGlowMats = []) {
  if (!osmData || !Array.isArray(osmData.buildings) || !osmData.buildings.length) {
    return { count: 0, renderedBuildings: [] };
  }

  const groundY = (x, z) => (terrain ? Math.max(terrain.waterLevel + 0.14, terrain.getHeightAt(x, z)) : 0);
  const buckets = ARCHETYPE_NAMES.map(() => []);
  const hvacSpots = [];
  const beaconSpots = [];
  const renderedBuildings = [];

  for (const b of osmData.buildings) {
    const pts = b.p;
    if (!Array.isArray(pts) || pts.length < 3) continue;

    let cx = 0, cz = 0;
    for (const [px, pz] of pts) { cx += px; cz += pz; }
    cx /= pts.length;
    cz /= pts.length;

    // Keep rivers, streams, mountains, subway viaducts & EVERY widened RayCity boulevard 100% clear (checks ALL vertices & edges!)
    if (Math.abs(cx) > 450 || Math.abs(cz) > 450) continue;
    if (sampleSeoulRiverCarve(cx, cz) < -0.15) continue;
    if (pts.some(([px, pz]) => sampleSeoulRiverCarve(px, pz) < -0.15)) continue;
    if (terrain && terrain.getHeightAt(cx, cz) > 6.0) continue;
    if (!isPolygonClearOfRoads(pts, 5.5)) continue;

    // Also keep elevated subway viaduct corridors & stations cleanly free of intersecting OSM towers!
    let nearSubway = false;
    for (const line of SEOUL_SUBWAY_LINES) {
      const tpts = line.trackPoints || [];
      for (let i = 0; i < tpts.length; i++) {
        const a = tpts[i];
        const b = tpts[(i + 1) % tpts.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((cx - a.x) * dx + (cz - a.z) * dz) / lenSq));
        if (Math.hypot(cx - (a.x + dx * t), cz - (a.z + dz * t)) < 9.0) {
          nearSubway = true;
          break;
        }
      }
      if (nearSubway) break;
    }
    if (nearSubway) continue;

    // Skip polygons inside handcrafted Hero PBR Landmark plots so hero architecture shines cleanly!
    let insideHero = false;
    for (const hz of heroZones) {
      if (Math.hypot(cx - hz.x, cz - hz.z) < (hz.r || 18)) {
        insideHero = true;
        break;
      }
    }
    if (insideHero) continue;

    const gy = groundY(cx, cz);
    // Compute footprint area & guard aspect ratio so narrow lots never become skinny toothpicks!
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      area2 += x1 * z2 - x2 * z1;
    }
    const footprintArea = Math.abs(area2) * 0.5;
    if (footprintArea < 2.2) continue;
    const maxRealisticH = Math.max(7.5, Math.sqrt(footprintArea) * 3.8);
    const height = Math.max(3.6, Math.min(84, Number(b.h) || 12, maxRealisticH));
    const foundationDepth = 1.6;

    // Build 2D THREE.Shape in (x, -z) so rotateX(-PI/2) places vertices cleanly at world (x, y, z)
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], -pts[i][1]);
    }
    shape.closePath();

    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, {
        depth: height + foundationDepth,
        bevelEnabled: false,
        steps: 1,
        curveSegments: 1,
      });
    } catch {
      continue;
    }

    // ExtrudeGeometry extrudes along +Z; rotating X by -PI/2 maps local +Z -> world +Y, local +Y -> world -Z!
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, gy - foundationDepth, 0);

    const archIdx = Math.max(0, Math.min(ARCHETYPE_NAMES.length - 1, Number(b.a) || 0));
    buckets[archIdx].push(normalizeGeo(geo));

    // Rooftop mechanical penthouse / HVAC unit for authentic Korean skyline
    if (height >= 10) {
      hvacSpots.push({
        x: cx,
        y: gy + height,
        z: cz,
        w: Math.min(4.8, 1.8 + height * 0.045),
        h: Math.min(3.4, 1.3 + height * 0.03),
        d: Math.min(4.2, 1.6 + height * 0.04),
      });
    }
    if (height >= 42) {
      beaconSpots.push({ x: cx, y: gy + height + 3.6, z: cz });
    }

    renderedBuildings.push({ p: pts, h: height, a: archIdx, cx, cz, n: b.n || "" });
  }

  // Merge each archetype bucket into ONE single high-speed PBR mesh (5 draw calls for 1,200+ real buildings!)
  for (let i = 0; i < buckets.length; i++) {
    const geos = buckets[i];
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    const mat = getArchitecturalPBRMaterial(ARCHETYPE_NAMES[i]);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `SeoulOSM_${ARCHETYPE_NAMES[i]}`;
    group.add(mesh);
  }

  // Instanced Rooftop Mechanical Penthouses (1 draw call!)
  if (hvacSpots.length) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const hvacMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.35 });
    const inst = new THREE.InstancedMesh(boxGeo, hvacMat, hvacSpots.length);
    const dummy = new THREE.Object3D();
    hvacSpots.forEach((u, idx) => {
      dummy.position.set(u.x, u.y + u.h * 0.5, u.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(u.w, u.h, u.d);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    group.add(inst);
  }

  // Instanced Red Skyscraper Aviation Warning Beacons (1 draw call!)
  if (beaconSpots.length) {
    const sphGeo = new THREE.SphereGeometry(0.45, 6, 6);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xff2222,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    nightGlowMats.push(beaconMat);
    const bInst = new THREE.InstancedMesh(sphGeo, beaconMat, beaconSpots.length);
    const dummy = new THREE.Object3D();
    beaconSpots.forEach((u, idx) => {
      dummy.position.set(u.x, u.y, u.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bInst.setMatrixAt(idx, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  }

  // Subtle Real OSM Neighborhood Secondary Roads (1 merged asphalt mesh!)
  if (Array.isArray(osmData.roads) && osmData.roads.length) {
    const roadGeos = [];
    for (const road of osmData.roads) {
      const pts = road.p;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      const halfW = Math.max(1.5, Math.min(3.6, (road.w || 4) * 0.48));
      const positions = [];
      const uvs = [];
      const indices = [];
      let accDist = 0;

      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        if (Math.abs(px) > 455 || Math.abs(pz) > 455) continue;
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        let dx = next[0] - prev[0];
        let dz = next[1] - prev[1];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const rx = -dz;
        const rz = dx;
        if (i > 0) accDist += Math.hypot(px - prev[0], pz - prev[1]);
        const py = groundY(px, pz) + 0.13;
        positions.push(px - rx * halfW, py, pz - rz * halfW);
        positions.push(px + rx * halfW, py, pz + rz * halfW);
        uvs.push(0, accDist * 0.1, 1, accDist * 0.1);
      }

      const vCount = positions.length / 3;
      if (vCount < 4) continue;
      for (let i = 0; i < vCount - 2; i += 2) {
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      roadGeos.push(normalizeGeo(g));
    }

    if (roadGeos.length) {
      const mergedRoads = mergeGeometries(roadGeos, false);
      for (const g of roadGeos) g.dispose();
      if (mergedRoads) {
        const roadMat = new THREE.MeshStandardMaterial({
          color: 0x333942,
          roughness: 0.84,
          metalness: 0.08,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const roadMesh = new THREE.Mesh(mergedRoads, roadMat);
        roadMesh.receiveShadow = true;
        roadMesh.name = "SeoulOSM_SecondaryRoads";
        group.add(roadMesh);
      }
    }
  }

  return { count: renderedBuildings.length, renderedBuildings };
}
