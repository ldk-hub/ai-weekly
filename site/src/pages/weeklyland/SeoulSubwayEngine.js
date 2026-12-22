import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { createPixelSignTexture } from "./PixelArt3D.js";
import {
  getRealisticBridgeConcreteMat,
  getRealisticSteelTrussMat,
  getRealisticBallastMat,
} from "./RealisticPBRMaterials.js";
import { SEOUL_SUBWAY_LINES } from "./SeoulMapData.js";

const _pbrSubwayMats = new Map();
function pbrMat(color, roughness = 0.65, metalness = 0.25, extra = {}) {
  const k = `${color}|${roughness}|${metalness}|${extra.transparent ? 1 : 0}|${extra.opacity ?? 1}|${extra.emissive ?? ""}`;
  if (_pbrSubwayMats.has(k)) return _pbrSubwayMats.get(k);
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  m.userData.isSharedPool = true;
  _pbrSubwayMats.set(k, m);
  return m;
}

const _basicSubwayMats = new Map();
function basicMat(color) {
  if (_basicSubwayMats.has(color)) return _basicSubwayMats.get(color);
  const m = new THREE.MeshBasicMaterial({ color });
  m.userData.isSharedPool = true;
  _basicSubwayMats.set(color, m);
  return m;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Pure deterministic spline sampler for Seoul Subway Lines (unit-tested in Node).
 * Supports both closed inner-circle loops (Line 2) and open linear corridors (Lines 1, 5, 9),
 * smoothly ramping elevation between underground tunnel (`y < 0`) and elevated viaduct (`y > 0`)!
 */
export function buildSubwayTrackSamples(lineDef, sampleCount = 320) {
  const rawPts = lineDef?.trackPoints || [];
  if (rawPts.length < 4) return null;

  // Smooth elevation transitions at tunnel portals so trains never snap vertically
  const nRaw = rawPts.length;
  const smoothY = rawPts.map((p, i) => {
    const prev = rawPts[(i - 1 + nRaw) % nRaw];
    const next = rawPts[(i + 1) % nRaw];
    if (!lineDef.closed && (i === 0 || i === nRaw - 1)) return p.y ?? -6.0;
    const py = p.y ?? -6.0;
    return py * 0.6 + (prev.y ?? py) * 0.2 + (next.y ?? py) * 0.2;
  });

  const pts = rawPts.map((p, i) => new THREE.Vector3(p.x, smoothY[i], p.z));
  const isClosed = Boolean(lineDef.closed);
  const curve = new THREE.CatmullRomCurve3(pts, isClosed, "centripetal", 0.35);
  const totalLength = curve.getLength();
  const frames = [];
  const stationStops = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = isClosed ? i / sampleCount : i / Math.max(1, sampleCount - 1);
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const flatT = new THREE.Vector3(tangent.x, 0, tangent.z);
    if (flatT.lengthSq() < 1e-6) flatT.set(0, 0, 1);
    flatT.normalize();
    const right = new THREE.Vector3().crossVectors(flatT, WORLD_UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    frames.push({
      u,
      s: u * totalLength,
      pos,
      tangent,
      right,
      up,
      elevated: pos.y > 1.2,
      surfaceRail: pos.y >= 0.1 && pos.y <= 1.2,
      isBridge: pos.y > 6.8,
    });
  }

  for (const stn of lineDef.stations || []) {
    let bestFrame = frames[0];
    let bestDist = Infinity;
    for (const f of frames) {
      const d = Math.hypot(f.pos.x - stn.x, f.pos.z - stn.z);
      if (d < bestDist) {
        bestDist = d;
        bestFrame = f;
      }
    }
    stationStops.push({
      ...stn,
      s: bestFrame.s,
      yaw: Math.atan2(bestFrame.tangent.x, bestFrame.tangent.z),
      trackY: bestFrame.pos.y,
      trackRightX: bestFrame.right.x,
      trackRightZ: bestFrame.right.z,
    });
  }
  stationStops.sort((a, b) => a.s - b.s);

  return { lineDef, curve, totalLength, frames, stationStops, closed: isClosed };
}

/**
 * Generates crisp procedural rounded stainless-steel Seoul Metro 2000-series EMU car body profile
 * via ExtrudeGeometry (curved roof shoulder + tumblehome waist — replaces flat brick boxes!).
 */
function buildCarShellGeometry(width = 2.0, height = 2.15, length = 4.2) {
  const hw = width * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw * 0.94, 0.34);
  s.lineTo(-hw, 0.65);
  s.lineTo(-hw, height - 0.16);
  s.quadraticCurveTo(-hw, height + 0.18, -hw * 0.62, height + 0.28);
  s.lineTo(hw * 0.62, height + 0.28);
  s.quadraticCurveTo(hw, height + 0.18, hw, height - 0.16);
  s.lineTo(hw, 0.65);
  s.lineTo(hw * 0.94, 0.34);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -length * 0.5);
  return geo;
}

/**
 * Photorealistic Seoul Subway Engine:
 * - Line 2 Inner Circle (ALL 43 real OSM stations, parallel double-track inner & outer trains!)
 * - Line 1 (Sindorim -> Yeongdeungpo -> Noryangjin -> Hangang Rail Truss -> Yongsan -> Seoul Stn -> Jongno -> Dongdaemun)
 * - Line 5 & Line 9 (Underground with authentic street-level Seoul Metro glass canopies!)
 * - Real concrete box-girder viaducts, T-piers, acoustic glass walls, ballast/sleepers/twin rails,
 *   overhead catenary masts & wires, concrete tunnel portals, Warren/Pratt steel Han River truss bridges,
 *   tangent-aligned elevated platforms, and a live underground POV tunnel shell!
 */
export class SeoulSubwayEngine {
  constructor(scene, terrainEngine, { onStationAnnounce = null } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onStationAnnounce = onStationAnnounce;

    this.group = new THREE.Group();
    this.group.name = "SeoulRealistic_Subway";
    this.scene.add(this.group);

    this.instances = new Map();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
    this._lastNight = null;
    this._sharedTrainWinMat = new THREE.MeshStandardMaterial({
      color: 0x0d1624,
      emissive: 0xffd584,
      emissiveIntensity: 0.04,
      roughness: 0.08,
      metalness: 0.88,
    });
    this._sharedTrainWinMat.userData.isSharedPool = true;
    this._glassMatElev = new THREE.MeshPhysicalMaterial({ color: 0x4b7fa3, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.36, depthWrite: false });
    this._glassMatElev.userData.isSharedPool = true;
    this._glassMatCanopy = new THREE.MeshPhysicalMaterial({ color: 0x3b6e94, roughness: 0.14, metalness: 0.32, transparent: true, opacity: 0.38, depthWrite: false });
    this._glassMatCanopy.userData.isSharedPool = true;
    this._pickHitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this._pickHitboxMat.userData.isSharedPool = true;
    this._carShellGeo = buildCarShellGeometry(1.96, 2.02, 4.1);
    this._tunnelSleeve = this._buildUndergroundPovSleeve();
    this.group.add(this._tunnelSleeve);

    this.syncAll(SEOUL_SUBWAY_LINES);
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.14, this.terrain.getHeightAt(x, z)) : 0;
  }

  syncAll(lines = SEOUL_SUBWAY_LINES) {
    this._clear();
    this.group.add(this._tunnelSleeve);
    for (const lineDef of lines || []) {
      this._buildLine(lineDef);
    }
    this._mergeStaticSubwayMeshes();
    this._lastNight = null;
  }

  _mergeStaticSubwayMeshes() {
    this.group.updateMatrixWorld(true);
    const buckets = new Map();
    const isDynamic = (obj) => {
      let cur = obj;
      while (cur && cur !== this.group) {
        if (cur.userData?.isDynamic || cur === this._tunnelSleeve) return true;
        cur = cur.parent;
      }
      return false;
    };
    this.group.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || Array.isArray(obj.material)) return;
      if (!obj.geometry || !obj.material) return;
      if (obj.userData?.pickKind) return;
      if (isDynamic(obj)) return;
      const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) {
        list = { mat: obj.material, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, meshes: [] };
        buckets.set(key, list);
      }
      list.meshes.push(obj);
    });
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      for (const m of bucket.meshes) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        for (const attr of Object.keys(g.attributes)) {
          if (attr !== "position" && attr !== "normal" && attr !== "uv") g.deleteAttribute(attr);
        }
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        geos.push(g);
      }
      const mergedGeo = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!mergedGeo) continue;
      const merged = new THREE.Mesh(mergedGeo, bucket.mat);
      merged.castShadow = bucket.castShadow;
      merged.receiveShadow = bucket.receiveShadow;
      for (const m of bucket.meshes) {
        if (m.parent) m.parent.remove(m);
      }
      this.group.add(merged);
    }
  }

  _clear() {
    while (this.group.children.length > 0) {
      const ch = this.group.children.pop();
      if (ch === this._tunnelSleeve) continue;
      safeDisposeObjectTree(ch);
    }
    this.instances.clear();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [this._sharedTrainWinMat];
  }

  getPrimaryCoasterId() {
    return "subway-line-2";
  }

  setRideBoost(lineId, factor = 1.0) {
    const inst = this.instances.get(lineId);
    if (inst) inst.boostFactor = Math.max(1.0, Math.min(2.4, Number(factor) || 1.0));
  }

  getStationPosition(lineId) {
    const inst = this.instances.get(lineId);
    if (!inst) return new THREE.Vector3(487.3, 1, 622.7);
    const t0 = inst.trains[0];
    const stn = this._getNearestStation(inst, t0?.s || 0);
    const sx = stn?.x ?? 487.3;
    const sz = stn?.z ?? 622.7;
    return new THREE.Vector3(sx + 8, this._groundY(sx + 8, sz + 8), sz + 8);
  }

  findNearestInteractable(worldPos) {
    let best = null;
    let bestDist = Infinity;
    for (const spot of this.interactiveSpots) {
      const d = worldPos.distanceTo(spot.pos);
      if (d <= spot.radius && d < bestDist) {
        bestDist = d;
        best = spot;
      }
    }
    return best;
  }

  getLiveTrainPositions() {
    const list = [];
    for (const inst of this.instances.values()) {
      for (const tr of inst.trains) {
        const f = this._sampleFrameAtS(inst, tr.s);
        list.push({
          lineId: inst.def.id,
          lineNo: inst.def.lineNo,
          color: inst.def.color,
          x: f.pos.x + f.right.x * tr.trackOffset,
          z: f.pos.z + f.right.z * tr.trackOffset,
          stationName: tr.currentStation?.name || "",
        });
      }
    }
    return list;
  }

  /** Local moving subway tunnel shell shown only when camera rides an underground section! */
  _buildUndergroundPovSleeve() {
    const g = new THREE.Group();
    g.visible = false;
    const wallMat = pbrMat(0x28303b, 0.90, 0.08, { side: THREE.BackSide });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(8.6, 5.4, 90), wallMat);
    tube.position.set(0, 1.8, 0);
    g.add(tube);
    // Glowing overhead Seoul Metro fluorescent light strips
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xeef6ff });
    for (let z = -38; z <= 38; z += 12) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 5.5), stripMat);
      lamp.position.set(0, 4.35, z);
      g.add(lamp);
      // Concrete tunnel ring ribs
      const rib = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.25, 0.45), pbrMat(0x475569, 0.85, 0.1));
      rib.position.set(0, 4.3, z);
      g.add(rib);
    }
    // Dual rails & sleepers inside tunnel
    for (const rx of [-0.75, 0.75]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 90), pbrMat(0x64748b, 0.3, 0.85));
      rail.position.set(rx, -0.1, 0);
      g.add(rail);
    }
    return g;
  }

  _buildLine(lineDef) {
    const sampleCount = lineDef.id === "subway-line-2" ? 720 : 320;
    const sampled = buildSubwayTrackSamples(lineDef, sampleCount);
    if (!sampled) return;

    const root = new THREE.Group();
    root.name = `Subway_${lineDef.id}`;
    this.group.add(root);

    this._buildElevatedViaductsAndPortals(root, sampled);
    if (lineDef.id === "subway-line-1") {
      this._buildSteelTrussBridge(root, -865.2, 233.1, -759.2, 44.4, 7.8, 0x26548c, "한강철교 · 1호선");
    } else if (lineDef.id === "subway-line-2") {
      // 당산철교 (Dangsan Railway Bridge — iconic emerald steel Warren truss!)
      this._buildSteelTrussBridge(root, -1704.5, -217.8, -1550.6, -464.1, 8.6, 0x15803d, "당산철교 · 2호선");
      // 잠실철교 (Jamsil Railway Bridge — double-deck steel truss!)
      this._buildSteelTrussBridge(root, 1672.4, -202.4, 1815.9, 80.3, 8.6, 0x475569, "잠실철교 · 2호선");
    }

    for (const stn of sampled.stationStops) {
      if (stn.elevated) {
        this._buildElevatedStationPlatform(root, lineDef, stn);
      } else {
        this._buildUndergroundEntranceCanopy(root, lineDef, stn);
      }
    }

    const trains = [];
    const count = lineDef.trainCount || 2;
    const carCount = lineDef.carsPerTrain || 4;
    const showcaseFrame = sampled.frames.find((f) => f.isBridge) || sampled.frames.find((f) => f.elevated) || sampled.frames[0];
    const baseStartS = showcaseFrame ? showcaseFrame.s : 0;
    for (let ti = 0; ti < count; ti++) {
      // Parallel double-track on Line 2: alternate inner clockwise (+1) and outer counter-clockwise (-1)!
      const dir = lineDef.doubleTrack ? (ti % 2 === 0 ? 1 : -1) : 1;
      const trackOffset = lineDef.doubleTrack ? (dir > 0 ? 1.25 : -1.25) : 0;
      const cars = [];
      for (let ci = 0; ci < carCount; ci++) {
        const isMotorPanto = ci === 1 || ci === carCount - 2;
        const carMesh = this._createMetro2000CarMesh(lineDef, ci === 0, ci === carCount - 1, isMotorPanto, dir > 0 ? "내선순환" : "외선순환");
        carMesh.userData.isDynamic = true;
        root.add(carMesh);
        cars.push({ mesh: carMesh, offsetS: -ci * 4.55 * dir });
      }
      const startS = lineDef.closed
        ? (baseStartS + (ti / count) * sampled.totalLength) % sampled.totalLength
        : Math.min(sampled.totalLength * 0.92, Math.max(sampled.totalLength * 0.08, ti === 0 ? baseStartS : (ti / count) * sampled.totalLength));
      trains.push({
        cars,
        dir,
        trackOffset,
        s: startS,
        speed: lineDef.cruiseSpeed || 40,
        dwellTimer: 0,
        lastStoppedId: null,
        currentStation: null,
        nextStation: sampled.stationStops[0] || null,
      });
    }

    this.instances.set(lineDef.id, {
      def: lineDef,
      ...sampled,
      root,
      trains,
      boostFactor: 1.0,
    });
  }

  /**
   * Builds concrete box-girder double-track viaducts, flared T-piers, acoustic glass walls,
   * steel rails, ballast sleepers, catenary masts & wires ONLY where `elevated === true`,
   * plus concrete box tunnel portals where tracks dive underground!
   */
  _buildElevatedViaductsAndPortals(root, sampled) {
    const { frames, lineDef, closed } = sampled;
    const elevFrames = [];
    const surfFrames = [];
    const n = frames.length;
    for (let i = 0; i < n; i++) {
      const f = frames[i];
      if (!f.elevated) {
        if (f.surfaceRail) surfFrames.push({ f, next: frames[(i + 1) % n], idx: i });
        continue;
      }
      elevFrames.push({ f, next: frames[(i + 1) % n], idx: i });

      // Detect portal transitions ONLY between elevated & deep underground tunnels (not surface rails!)
      const prev = frames[(i - 1 + n) % n];
      const next = frames[(i + 1) % n];
      if ((prev.pos.y < -0.5 && (closed || i > 0)) || (next.pos.y < -0.5 && (closed || i < n - 1))) {
        this._buildTunnelPortal(root, f, lineDef.color);
      }
    }
    if (surfFrames.length) {
      const sCount = surfFrames.length;
      const bMat = getRealisticBallastMat(0x7c828a, { repeatX: 4, repeatY: 2 });
      const rMat = pbrMat(0x3a4350, 0.30, 0.85);
      const ballastInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.24, 1), bMat, sCount);
      const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.15, 1), rMat, sCount * 2);
      const sd = new THREE.Object3D();
      let ri = 0;
      for (let i = 0; i < sCount; i++) {
        const { f, next } = surfFrames[i];
        const segLen = Math.min(36, Math.max(0.8, f.pos.distanceTo(next.pos)) + 0.35);
        const mid = f.pos.clone().add(next.pos).multiplyScalar(0.5);
        sd.position.set(mid.x, Math.max(0.08, mid.y - 0.18), mid.z);
        sd.lookAt(next.pos.x, Math.max(0.08, next.pos.y - 0.18), next.pos.z);
        sd.scale.set(1, 1, segLen);
        sd.updateMatrix();
        ballastInst.setMatrixAt(i, sd.matrix);
        for (const rOff of [-0.62, 0.62]) {
          sd.position.set(mid.x + f.right.x * rOff, Math.max(0.22, mid.y - 0.02), mid.z + f.right.z * rOff);
          sd.lookAt(next.pos.x + f.right.x * rOff, Math.max(0.22, next.pos.y - 0.02), next.pos.z + f.right.z * rOff);
          sd.updateMatrix();
          railInst.setMatrixAt(ri++, sd.matrix);
        }
      }
      ballastInst.instanceMatrix.needsUpdate = true;
      railInst.instanceMatrix.needsUpdate = true;
      ballastInst.receiveShadow = true;
      root.add(ballastInst, railInst);
    }
    if (!elevFrames.length) return;

    const m = elevFrames.length;
    const deckW = lineDef.doubleTrack ? 5.6 : 3.4;
    const deckMat = getRealisticBridgeConcreteMat(0xbcc4cf, { repeatX: 2, repeatY: 2 });
    const ballastMat = getRealisticBallastMat(0x888d94, { repeatX: 4, repeatY: 2 });
    const wallMat = pbrMat(0xbfe3f7, 0.14, 0.18, { transparent: true, opacity: 0.42 });
    const railMat = pbrMat(0x3a4350, 0.30, 0.85);
    const lineMat = pbrMat(lineDef.color, 0.38, 0.45);
    const pierMat = getRealisticBridgeConcreteMat(0xa8b1bd, { repeatX: 2, repeatY: 3 });
    const steelMat = getRealisticSteelTrussMat(0x4b5c70, { repeatX: 2, repeatY: 2 });

    const deckInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW, 0.95, 1), deckMat, m);
    const ballastInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW - 0.8, 0.22, 1), ballastMat, m);
    const bandInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW + 0.24, 0.22, 1), lineMat, m);
    const wallLInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.35, 1), wallMat, m);
    const wallRInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.35, 1), wallMat, m);
    const trackOffsets = lineDef.doubleTrack ? [-1.25, 1.25] : [0];
    const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.16, 1), railMat, m * trackOffsets.length * 2);
    const dummy = new THREE.Object3D();

    const pierPoints = [];
    const catenaryPoints = [];
    let railIdx = 0;

    for (let i = 0; i < m; i++) {
      const { f, next, idx } = elevFrames[i];
      const segLen = Math.min(36, Math.max(0.8, f.pos.distanceTo(next.pos)) + 0.35);
      const mid = f.pos.clone().add(next.pos).multiplyScalar(0.5);

      dummy.position.set(mid.x, mid.y - 0.52, mid.z);
      dummy.lookAt(next.pos.x, next.pos.y - 0.52, next.pos.z);
      dummy.scale.set(1, 1, segLen);
      dummy.updateMatrix();
      deckInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mid.x, mid.y - 0.02, mid.z);
      dummy.updateMatrix();
      ballastInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mid.x, mid.y - 0.28, mid.z);
      dummy.updateMatrix();
      bandInst.setMatrixAt(i, dummy.matrix);

      // Translucent acoustic noise barrier glass walls flanking city viaduct
      for (const [sign, inst] of [[-deckW * 0.49, wallLInst], [deckW * 0.49, wallRInst]]) {
        dummy.position.set(mid.x + f.right.x * sign, mid.y + 0.65, mid.z + f.right.z * sign);
        dummy.lookAt(next.pos.x + f.right.x * sign, next.pos.y + 0.65, next.pos.z + f.right.z * sign);
        dummy.scale.set(1, 1, segLen);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }

      // Standard-gauge twin steel rails (1,435mm proportional!)
      for (const tOff of trackOffsets) {
        for (const rOff of [-0.62, 0.62]) {
          const lat = tOff + rOff;
          dummy.position.set(mid.x + f.right.x * lat, mid.y + 0.14, mid.z + f.right.z * lat);
          dummy.lookAt(next.pos.x + f.right.x * lat, next.pos.y + 0.14, next.pos.z + f.right.z * lat);
          dummy.scale.set(1, 1, segLen);
          dummy.updateMatrix();
          railInst.setMatrixAt(railIdx++, dummy.matrix);
        }
      }

      if (idx % 4 === 0 && !f.isBridge) pierPoints.push(f);
      if (idx % 3 === 0) catenaryPoints.push(f);
    }

    deckInst.instanceMatrix.needsUpdate = true;
    ballastInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    wallLInst.instanceMatrix.needsUpdate = true;
    wallRInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    deckInst.receiveShadow = true;
    root.add(deckInst, ballastInst, bandInst, wallLInst, wallRInst, railInst);

    // Flared Concrete T-Piers (column + crosshead cap!) grounded deep into terrain
    if (pierPoints.length) {
      const colInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.68, 0.85, 1, 8), pierMat, pierPoints.length);
      const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW * 0.92, 0.95, 1.85), pierMat, pierPoints.length);
      pierPoints.forEach((f, idx) => {
        const baseY = this.terrain ? this.terrain.getHeightAt(f.pos.x, f.pos.z) - 2.0 : -3.0;
        const h = Math.max(1.5, f.pos.y - 1.1 - baseY);
        dummy.position.set(f.pos.x, baseY + h * 0.5, f.pos.z);
        dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        colInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(f.pos.x, f.pos.y - 1.25, f.pos.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        capInst.setMatrixAt(idx, dummy.matrix);
      });
      colInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      root.add(colInst, capInst);
    }

    // Overhead Catenary H-beam Portals (DC 1,500V!)
    if (catenaryPoints.length) {
      const mastInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 4.4, 0.18), steelMat, catenaryPoints.length * 2);
      const beamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW + 0.4, 0.16, 0.16), steelMat, catenaryPoints.length);
      let mi = 0;
      catenaryPoints.forEach((f, idx) => {
        const yaw = Math.atan2(f.tangent.x, f.tangent.z);
        for (const sx of [-deckW * 0.5, deckW * 0.5]) {
          dummy.position.set(f.pos.x + f.right.x * sx, f.pos.y + 2.2, f.pos.z + f.right.z * sx);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mastInst.setMatrixAt(mi++, dummy.matrix);
        }
        dummy.position.set(f.pos.x, f.pos.y + 4.3, f.pos.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beamInst.setMatrixAt(idx, dummy.matrix);
      });
      mastInst.instanceMatrix.needsUpdate = true;
      beamInst.instanceMatrix.needsUpdate = true;
      root.add(mastInst, beamInst);
    }
  }

  /** Concrete box tunnel portal where tracks transition between elevated viaduct & underground tube! */
  _buildTunnelPortal(root, frame, lineColor) {
    const g = new THREE.Group();
    const gy = this._groundY(frame.pos.x, frame.pos.z);
    g.position.set(frame.pos.x, gy, frame.pos.z);
    g.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);

    const wallMat = getRealisticBridgeConcreteMat(0x9ca6b3, { repeatX: 2, repeatY: 2 });
    const darkMat = basicMat(0x050810);
    const leftW = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.6, 8.0), wallMat);
    leftW.position.set(-3.4, 2.3, 0);
    const rightW = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.6, 8.0), wallMat);
    rightW.position.set(3.4, 2.3, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(8.0, 1.4, 8.0), wallMat);
    head.position.set(0, 4.6, 0);
    const band = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.4, 0.5), pbrMat(lineColor, 0.35, 0.45));
    band.position.set(0, 4.8, 4.1);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.0), darkMat);
    mouth.position.set(0, 2.0, 3.8);
    g.add(leftW, rightW, head, band, mouth);
    root.add(g);
  }

  /**
   * True Multi-Span Warren/Pratt Steel Truss Han River Railway Bridge!
   * Used for 한강철교 (Line 1), 당산철교 (Line 2), and 잠실철교 (Line 2).
   */
  _buildSteelTrussBridge(root, x1, z1, x2, z2, deckY, colorHex, title) {
    const g = new THREE.Group();
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;
    const yaw = Math.atan2(dx, dz);
    g.position.set(midX, deckY, midZ);
    g.rotation.y = yaw;

    const steelMat = getRealisticSteelTrussMat(colorHex, { repeatX: 4, repeatY: 2 });
    const pierMat = getRealisticBridgeConcreteMat(0x9ba4b2, { repeatX: 2, repeatY: 3 });
    const trussH = 7.4;
    const trussW = 7.2;
    const bays = Math.max(8, Math.round(len / 18));
    const bayLen = len / bays;
    const diagLen = Math.hypot(bayLen, trussH);
    const diagAng = Math.atan2(trussH, bayLen);

    // Top & bottom chords + vertical posts + diagonal Warren X-bracing on both sides
    for (const sx of [-trussW * 0.5, trussW * 0.5]) {
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, len), steelMat);
      topChord.position.set(sx, trussH, 0);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, len), steelMat);
      botChord.position.set(sx, 0, 0);
      g.add(topChord, botChord);

      for (let i = 0; i <= bays; i++) {
        const z = -len * 0.5 + i * bayLen;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, trussH, 0.45), steelMat);
        post.position.set(sx, trussH * 0.5, z);
        g.add(post);
        if (i < bays) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, diagLen), steelMat);
          diag.position.set(sx, trussH * 0.5, z + bayLen * 0.5);
          diag.rotation.x = i % 2 === 0 ? diagAng : -diagAng;
          g.add(diag);
        }
      }
    }
    // Overhead cross-girders & river piers
    for (let i = 0; i <= bays; i++) {
      const z = -len * 0.5 + i * bayLen;
      const cross = new THREE.Mesh(new THREE.BoxGeometry(trussW + 0.4, 0.45, 0.45), steelMat);
      cross.position.set(0, trussH, z);
      g.add(cross);
      if (i > 0 && i < bays && i % 2 === 0) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(trussW * 1.15, deckY + 4.5, 2.8), pierMat);
        pier.position.set(0, -(deckY + 4.5) * 0.5, z);
        g.add(pier);
      }
    }

    const signTex = createPixelSignTexture(title, "SEOUL METRO RAIL BRIDGE", {
      bg: "#0f172a", border: `#${colorHex.toString(16).padStart(6, "0")}`, fg: "#ffffff", subFg: "#fde047", width: 220, height: 56,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.8), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(0, trussH + 2.2, 0);
    sign.rotation.y = Math.PI * 0.5;
    g.add(sign);
    root.add(g);
  }

  /**
   * Tangent-aligned elevated subway station platform (FIXES diagonal track clipping bug!)
   * Includes concrete deck, yellow tactile edge, glass PSD screen doors, steel canopy,
   * staircase tower connecting down to street, and crisp Seoul Metro roundel signage!
   */
  _buildElevatedStationPlatform(root, lineDef, stn) {
    const g = new THREE.Group();
    const gy = this._groundY(stn.x, stn.z);
    g.position.set(stn.x, gy, stn.z);
    g.rotation.y = stn.yaw || 0;

    const platY = Math.max(1.8, (stn.trackY || 5.6) - gy);
    const len = 19.0;
    const platW = 3.2;
    const offsetX = lineDef.doubleTrack ? 4.4 : 2.9;

    const concrete = pbrMat(0xd4dae2, 0.82, 0.05);
    const lineMat = pbrMat(lineDef.color, 0.34, 0.45);
    const tactile = pbrMat(0xfacc15, 0.72, 0.05);
    const glassMat = this._glassMatElev;

    // Dual-side platforms cleanly aligned alongside the double track!
    for (const side of lineDef.doubleTrack ? [-offsetX, offsetX] : [offsetX]) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(platW, 0.75, len), concrete);
      deck.position.set(side, platY - 0.1, 0);
      deck.receiveShadow = true;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, len - 0.4), tactile);
      edge.position.set(side - Math.sign(side) * (platW * 0.42), platY + 0.30, 0);
      const psd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.0, len - 1.2), glassMat);
      psd.position.set(side - Math.sign(side) * (platW * 0.46), platY + 1.3, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.8, 0.34, len + 0.8), pbrMat(0xedf2f7, 0.42, 0.32));
      roof.position.set(side, platY + 3.4, 0);
      const band = new THREE.Mesh(new THREE.BoxGeometry(platW + 1.0, 0.36, len + 0.9), lineMat);
      band.position.set(side, platY + 3.1, 0);
      g.add(deck, edge, psd, roof, band);

      // Enclosed glass stair/elevator shaft descending flush to street ground!
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.6, platY + 0.8, 4.2), pbrMat(0x64748b, 0.72, 0.25));
      shaft.position.set(side, platY * 0.5 - 0.2, 0);
      g.add(shaft);
    }

    // Properly padded Station Nameplate (zero text clipping!)
    const signTex = createPixelSignTexture(`${stn.code} ${stn.name}`, `SEOUL METRO ${lineDef.lineNo}`, {
      bg: "#0f172a", border: lineDef.color, fg: "#ffffff", subFg: "#fde047", width: 256, height: 64,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 2.2), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(offsetX + 0.2, platY + 4.9, 0);
    g.add(sign);

    this._registerStationPicking(g, lineDef, stn, gy, { w: 12, h: platY + 6, d: len, y: (platY + 4) * 0.5 });
    root.add(g);
  }

  /**
   * Authentic Street-Level Seoul Metro Underground Entrance Canopy (curved glass roof + glowing line badge)!
   */
  _buildUndergroundEntranceCanopy(root, lineDef, stn) {
    const g = new THREE.Group();
    const gy = this._groundY(stn.x, stn.z);
    // Shift slightly to sidewalk edge so underground station entrances never block the driving lane center!
    const sideX = stn.x + (stn.trackRightX || 1) * 10.6;
    const sideZ = stn.z + (stn.trackRightZ || 0) * 10.6;
    const eg = this._groundY(sideX, sideZ);
    g.position.set(sideX, eg, sideZ);
    g.rotation.y = stn.yaw || 0;

    const frameMat = pbrMat(0x1f2937, 0.35, 0.78);
    const bandMat = pbrMat(lineDef.color, 0.32, 0.45);
    const glassMat = this._glassMatCanopy;

    // Concrete curb surround + dark descending stairwell + glass side walls + arched canopy
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 5.4), pbrMat(0x94a3b8, 0.85, 0.06));
    base.position.y = 0.22;
    const stairHole = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 4.4), basicMat(0x0b0f18));
    stairHole.position.y = 0.26;
    for (const sx of [-1.45, 1.45]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 5.0), glassMat);
      wall.position.set(sx, 1.4, 0);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.18), frameMat);
      post.position.set(sx, 1.5, 2.4);
      g.add(wall, post);
    }
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 4.9, 10, 1, false, 0, Math.PI), glassMat);
    canopy.rotation.z = Math.PI * 0.5;
    canopy.rotation.y = Math.PI * 0.5;
    canopy.scale.set(1, 0.42, 1);
    canopy.position.set(0, 2.55, -0.05);
    const lineHeader = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 0.35), bandMat);
    lineHeader.position.set(0, 2.75, 2.55);

    const totemTex = createPixelSignTexture(`${stn.code} ${stn.name}`, `${lineDef.lineNo} 탑승`, {
      bg: "#0f172a", border: lineDef.color, fg: "#ffffff", subFg: "#fde047", width: 224, height: 60,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.15), new THREE.MeshBasicMaterial({ map: totemTex, side: THREE.DoubleSide }));
    sign.position.set(0, 3.85, 2.68);
    g.add(base, stairHole, canopy, lineHeader, sign);

    this._registerStationPicking(g, lineDef, stn, gy, { w: 4.4, h: 4.8, d: 6.4, y: 2.2 });
    root.add(g);
  }

  _registerStationPicking(g, lineDef, stn, gy, box = { w: 6, h: 6, d: 8, y: 3 }) {
    // Use a single zero-draw-call hitbox so _mergeStaticSubwayMeshes merges all static station parts across Seoul.
    const hitBox = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), this._pickHitboxMat);
    hitBox.position.set(0, box.y, 0);
    hitBox.userData = { pickKind: "subway", id: lineDef.id, stationId: stn.id, name: `${lineDef.lineNo} ${stn.name}` };
    g.add(hitBox);
    this.pickables.push(hitBox);
    this.interactiveSpots.push({
      kind: "subway",
      id: lineDef.id,
      stationId: stn.id,
      label: `${lineDef.lineNo} ${stn.name} 전철 탑승`,
      pos: new THREE.Vector3(stn.x, gy, stn.z),
      radius: 18,
    });
  }

  /**
   * Realistic Seoul Metro 2000-series VVVF 4th/5th-Gen Stainless Steel EMU Train Car!
   * Includes sculpted rounded roof, recessed UV windows, 4 twin sliding door pairs per side,
   * bogies/wheelsets, accordion gangway bellows, rooftop HVAC pods, single-arm pantograph,
   * black curved cab mask, twin LED headlights/tail lamps, and LED destination bar!
   */
  _createMetro2000CarMesh(lineDef, isLead, isTail, hasPantograph, destText = "내선순환") {
    const g = new THREE.Group();
    const steel = pbrMat(0xd6dde5, 0.22, 0.84);
    const darkMetal = pbrMat(0x1f2733, 0.42, 0.72);
    const stripeMat = pbrMat(lineDef.color, 0.30, 0.45);
    const accentMat = pbrMat(lineDef.accentHex || lineDef.color, 0.30, 0.45);
    const hvacMat = pbrMat(0x7c8694, 0.46, 0.58);
    const winMat = this._sharedTrainWinMat;

    // 1. Sculpted rounded stainless-steel car shell
    const shell = new THREE.Mesh(this._carShellGeo, steel);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    // 2. Underframe dark chassis skirt + dual 4-wheel bogies/trucks on the rails!
    const under = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.34, 3.85), darkMetal);
    under.position.y = 0.24;
    g.add(under);
    for (const bz of [-1.22, 1.22]) {
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.28, 0.92), darkMetal);
      bogie.position.set(0, 0.14, bz);
      g.add(bogie);
      for (const wz of [-0.3, 0.3]) {
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.48, 8), pbrMat(0x3a4350, 0.35, 0.85));
        axle.rotation.z = Math.PI * 0.5;
        axle.position.set(0, 0.10, bz + wz);
        g.add(axle);
      }
    }

    // 3. Official Seoul Metro waist livery stripe & roof drip accent
    const waist = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.28, 4.18), stripeMat);
    waist.position.y = 0.96;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 4.16), accentMat);
    upper.position.y = 2.02;
    g.add(waist, upper);

    // 4. Individual recessed tinted UV windows + 3 pairs of double sliding doors per side!
    for (const sx of [-0.99, 0.99]) {
      for (const dz of [-1.26, 0, 1.26]) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.50, 0.56), pbrMat(0xc3ccd6, 0.26, 0.82));
        door.position.set(sx, 1.18, dz);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.50, 0.03), darkMetal);
        seam.position.set(sx, 1.18, dz);
        const doorWin = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.62, 0.38), winMat);
        doorWin.position.set(sx, 1.44, dz);
        g.add(door, seam, doorWin);
      }
      for (const wz of [-0.63, 0.63]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.66, 0.56), winMat);
        win.position.set(sx, 1.46, wz);
        g.add(win);
      }
    }

    // 5. Accordion rubber gangway bellows coupling to the next car
    if (!isTail) {
      const bellow = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.65, 0.44), darkMetal);
      bellow.position.set(0, 1.25, -2.26);
      g.add(bellow);
    }

    // 6. Dual streamlined rooftop HVAC pods + single-arm pantograph on M' motor cars!
    for (const az of [-0.95, 0.95]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.24, 1.05), hvacMat);
      ac.position.set(0, 2.38, az);
      g.add(ac);
    }
    if (hasPantograph) {
      const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.10, 0.8), darkMetal);
      pBase.position.set(0, 2.36, 0);
      const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.08), darkMetal);
      arm1.position.set(0, 2.65, -0.18);
      arm1.rotation.x = 0.55;
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.64, 0.07), darkMetal);
      arm2.position.set(0, 3.05, 0.02);
      arm2.rotation.x = -0.62;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.18), pbrMat(0x94a3b8, 0.28, 0.85));
      shoe.position.set(0, 3.32, 0.16);
      g.add(pBase, arm1, arm2, shoe);
    }

    // 7. Sleek black curved cab mask on lead/tail cars
    if (isLead || isTail) {
      const fz = isLead ? 2.13 : -2.13;
      const mask = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.65, 0.16), darkMetal);
      mask.position.set(0, 1.32, fz);
      const cabWin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.78, 0.18), pbrMat(0x0b1220, 0.06, 0.92));
      cabWin.position.set(0, 1.56, fz + (isLead ? 0.02 : -0.02));
      const bumperBar = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.22), stripeMat);
      bumperBar.position.set(0, 0.56, fz + (isLead ? 0.03 : -0.03));
      g.add(mask, cabWin, bumperBar);

      const lampCol = isLead ? 0xfefce8 : 0xff2233;
      const lampMat = basicMat(lampCol);
      for (const hx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.12), lampMat);
        hl.position.set(hx, 0.82, fz + (isLead ? 0.09 : -0.09));
        g.add(hl);
      }
      if (isLead) {
        const ledTex = createPixelSignTexture(lineDef.lineNo, destText, {
          bg: "#090d16", border: lineDef.color, fg: "#fde047", subFg: "#4ade80", width: 128, height: 40,
        });
        const led = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.36), new THREE.MeshBasicMaterial({ map: ledTex }));
        led.position.set(0, 2.02, fz + 0.12);
        g.add(led);
      }
    }

    // Merge all static child meshes inside this car by shared material (~52 meshes -> ~8!)
    g.updateMatrixWorld(true);
    const buckets = new Map();
    for (const ch of [...g.children]) {
      if (!ch.isMesh || Array.isArray(ch.material) || !ch.geometry) continue;
      const key = `${ch.material.uuid}|${ch.castShadow ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) { list = { mat: ch.material, castShadow: ch.castShadow, meshes: [] }; buckets.set(key, list); }
      list.meshes.push(ch);
    }
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      for (const m of bucket.meshes) {
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        geo.applyMatrix4(m.matrix);
        for (const attr of Object.keys(geo.attributes)) {
          if (attr !== "position" && attr !== "normal" && attr !== "uv") geo.deleteAttribute(attr);
        }
        if (!geo.attributes.normal) geo.computeVertexNormals();
        if (!geo.attributes.uv) geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
        geos.push(geo);
      }
      const mergedGeo = mergeGeometries(geos, false);
      for (const geo of geos) geo.dispose();
      if (!mergedGeo) continue;
      const merged = new THREE.Mesh(mergedGeo, bucket.mat);
      merged.castShadow = bucket.castShadow;
      merged.receiveShadow = true;
      for (const m of bucket.meshes) g.remove(m);
      g.add(merged);
    }

    return g;
  }

  _sampleFrameAtS(inst, s) {
    const len = inst.totalLength;
    const n = inst.frames.length;
    const wrapped = inst.closed ? (((s % len) + len) % len) : Math.max(0, Math.min(len - 0.01, s));
    const exact = (wrapped / len) * (inst.closed ? n : n - 1);
    const i0 = Math.floor(exact) % n;
    const i1 = inst.closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
    const frac = exact - Math.floor(exact);
    const f0 = inst.frames[i0];
    const f1 = inst.frames[i1];
    return {
      pos: f0.pos.clone().lerp(f1.pos, frac),
      tangent: f0.tangent.clone().lerp(f1.tangent, frac).normalize(),
      right: f0.right.clone().lerp(f1.right, frac).normalize(),
      up: f0.up.clone().lerp(f1.up, frac).normalize(),
    };
  }

  _getNearestStation(inst, s) {
    let best = inst.stationStops[0] || null;
    let bestDist = Infinity;
    const len = inst.totalLength;
    for (const stn of inst.stationStops) {
      let d = Math.abs(stn.s - s);
      if (inst.closed && d > len * 0.5) d = len - d;
      if (d < bestDist) { bestDist = d; best = stn; }
    }
    return best;
  }

  _getNextStation(inst, s, dir = 1) {
    const stops = inst.stationStops;
    if (!stops.length) return null;
    if (dir >= 0) {
      for (const stn of stops) if (stn.s > s + 3) return stn;
      return stops[0];
    }
    for (let i = stops.length - 1; i >= 0; i--) if (stops[i].s < s - 3) return stops[i];
    return stops[stops.length - 1];
  }

  getSeatState(lineId, trainIndex = 0, carIndex = 0) {
    const inst = this.instances.get(lineId);
    if (!inst || !inst.trains.length) return null;
    const tr = inst.trains[trainIndex % inst.trains.length];
    const car = tr.cars[carIndex % tr.cars.length];
    const f = this._sampleFrameAtS(inst, tr.s + car.offsetS);
    const pos = f.pos.clone().addScaledVector(f.right, tr.trackOffset).addScaledVector(f.up, 2.0);
    const tan = tr.dir >= 0 ? f.tangent : f.tangent.clone().negate();
    const kmh = tr.dwellTimer > 0 ? 0 : Math.round(tr.speed * 2.2 * inst.boostFactor);
    const segLabel = tr.dwellTimer > 0
      ? `정차 · ${tr.currentStation?.name || "역"}`
      : pos.y < 0
        ? `지하 터널 · 다음역 ${tr.nextStation?.name || ""}`
        : `지상 고가 · 다음역 ${tr.nextStation?.name || ""}`;
    return {
      position: pos,
      tangent: tan,
      up: f.up,
      speedKmh: kmh,
      altitudeM: Number(pos.y.toFixed(1)),
      vertG: 1.0,
      latG: 0.05,
      segment: segLabel,
      coasterName: `${inst.def.lineNo} · ${tr.nextStation?.name || inst.def.name}`,
      underground: pos.y < -0.5,
    };
  }

  update(dt, isNight, ridingSeat = null) {
    const stepDt = Math.min(dt, 0.05);
    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.25 : 0.04;
      for (const m of this.nightLights) m.emissiveIntensity = inten;
    }

    // Show local fluorescent-lit Seoul Metro underground tunnel shell when player rides underground!
    if (this._tunnelSleeve) {
      if (ridingSeat && ridingSeat.underground) {
        this._tunnelSleeve.visible = true;
        this._tunnelSleeve.position.copy(ridingSeat.position);
        const look = ridingSeat.position.clone().add(ridingSeat.tangent);
        this._tunnelSleeve.lookAt(look);
      } else {
        this._tunnelSleeve.visible = false;
      }
    }

    const lookTarget = new THREE.Vector3();
    for (const inst of this.instances.values()) {
      const len = inst.totalLength;
      const baseCruise = inst.def.cruiseSpeed || 40;

      for (let ti = 0; ti < inst.trains.length; ti++) {
        const tr = inst.trains[ti];
        if (tr.dwellTimer > 0) {
          tr.dwellTimer = Math.max(0, tr.dwellTimer - stepDt);
          tr.speed = 0;
        } else {
          const nextStn = this._getNextStation(inst, tr.s, tr.dir);
          tr.nextStation = nextStn;
          let distToNext = nextStn ? (tr.dir >= 0 ? nextStn.s - tr.s : tr.s - nextStn.s) : 999;
          if (inst.closed && distToNext < 0) distToNext += len;

          if (nextStn && Math.abs(distToNext) < 4.5 && tr.lastStoppedId !== nextStn.id) {
            tr.dwellTimer = 1.6;
            tr.lastStoppedId = nextStn.id;
            tr.currentStation = nextStn;
            tr.speed = 0;
            if (ti === 0 && this.onStationAnnounce) {
              this.onStationAnnounce(inst.def.id, inst.def.lineNo, nextStn);
            }
          } else {
            const targetSpd = distToNext < 26 && distToNext > 0 ? Math.max(10, (distToNext / 26) * baseCruise) : baseCruise;
            tr.speed += (targetSpd - tr.speed) * Math.min(1, stepDt * 3.5);
            tr.s += tr.dir * tr.speed * inst.boostFactor * stepDt;
            if (inst.closed) {
              tr.s = ((tr.s % len) + len) % len;
            } else if (tr.s >= len - 2) {
              tr.s = len - 2;
              tr.dir = -1;
            } else if (tr.s <= 2) {
              tr.s = 2;
              tr.dir = 1;
            }
            if (Math.abs(distToNext) > 20) tr.lastStoppedId = null;
          }
        }

        const ridingUnderground = Boolean(ridingSeat && ridingSeat.underground);
        for (const car of tr.cars) {
          const f = this._sampleFrameAtS(inst, tr.s + car.offsetS);
          const isSubmerged = f.pos.y < -1.0;
          car.mesh.visible = !isSubmerged || ridingUnderground;
          if (!car.mesh.visible) continue;
          const wx = f.pos.x + f.right.x * tr.trackOffset;
          const wz = f.pos.z + f.right.z * tr.trackOffset;
          car.mesh.position.set(wx, f.pos.y + 0.14, wz);
          const tan = tr.dir >= 0 ? f.tangent : f.tangent.clone().negate();
          lookTarget.set(wx + tan.x, f.pos.y + 0.14 + tan.y, wz + tan.z);
          car.mesh.up.copy(f.up);
          car.mesh.lookAt(lookTarget);
        }
      }
    }
  }

  dispose() {
    this._clear();
    this._carShellGeo?.dispose();
    this._glassMatElev?.dispose();
    this._glassMatCanopy?.dispose();
    this._pickHitboxMat?.dispose();
    this.scene.remove(this.group);
  }
}
