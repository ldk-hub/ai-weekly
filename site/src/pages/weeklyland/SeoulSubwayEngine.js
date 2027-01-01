import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { createPixelSignTexture } from "./PixelArt3D.js";
import {
  getRealisticBridgeConcreteMat,
  getRealisticSteelTrussMat,
  getRealisticBallastMat,
} from "./RealisticPBRMaterials.js";
import { SEOUL_SUBWAY_LINES, SEOUL_RAIL_BRIDGES, SEOUL_WATER_LEVEL, getClearanceToSeoulRoads, isInsideAnyHDDistrict, resolveRailBridgePiers, sampleSeoulRiverCarve } from "./SeoulMapData.js";
import {
  SUBWAY_M_PER_UNIT,
  SPEED_MULTIPLIERS,
  NOTCH_LABELS,
  SCENIC_JUMP_PRESETS,
  getStationMeta,
  formatDistancePrecision,
  formatClockHMS,
  formatScheduleDelta,
  buildRouteStripWindow,
  resolveTrackZone,
  createPlayerTrainControl,
  stepPlayerTrainKinematics,
} from "./SeoulSubwaySim.js";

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

function _makeCanvas(w, h) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Authentic white Seoul Metro overhead station signboard: ← 이전역 | (214) 강변 Gangbyeon | 다음역 → */
function createMetroStationBoardTexture(lineDef, stn, prevStn, nextStn) {
  const c = _makeCanvas(512, 112);
  if (!c) return createPixelSignTexture(`${stn.code} ${stn.name}`, `SEOUL METRO ${lineDef.lineNo}`, { bg: "#0f172a", border: lineDef.color });
  const ctx = c.getContext("2d");
  const col = lineDef.color || "#00A84D";

  // Crisp off-white illuminated sign face with dark steel bezel
  ctx.fillStyle = "#18222e";
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = "#f4f7f9";
  ctx.fillRect(6, 6, 500, 100);

  // Signature bottom line-color horizontal band
  ctx.fillStyle = col;
  ctx.fillRect(6, 86, 500, 20);

  // Center line-colored pill roundel with station code
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.roundRect(148, 16, 72, 54, 27);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 26px 'JetBrains Mono', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(stn.code || "200"), 184, 44);

  // Main Korean + English station name
  const meta = getStationMeta(stn);
  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "left";
  ctx.font = "800 32px 'Malgun Gothic', sans-serif";
  ctx.fillText(String(stn.name || ""), 230, 38);
  ctx.fillStyle = "#475569";
  ctx.font = "600 16px Arial, sans-serif";
  ctx.fillText(String(meta.en || "").slice(0, 22), 232, 66);

  // Previous & Next station arrows
  ctx.fillStyle = "#334155";
  ctx.font = "700 15px 'Malgun Gothic', sans-serif";
  ctx.textAlign = "left";
  if (prevStn) ctx.fillText(`← ${prevStn.name}`, 18, 44);
  ctx.textAlign = "right";
  if (nextStn) ctx.fillText(`${nextStn.name} →`, 494, 44);

  // White footer line label inside green band
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = "700 12px 'JetBrains Mono', sans-serif";
  ctx.fillText(`SEOUL METRO · ${lineDef.lineNo} · ${meta.level}`, 256, 97);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Iconic Seoul Metro black-bordered white "10 / 정지 / STOP" platform stop marker board. */
function createStopMarkerTexture() {
  const c = _makeCanvas(128, 160);
  if (!c) return null;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 128, 160);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(8, 8, 112, 144);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 100, 132);

  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 44px 'JetBrains Mono', Arial, sans-serif";
  ctx.fillText("10", 64, 52);

  ctx.fillRect(22, 82, 84, 3);
  ctx.font = "800 28px 'Malgun Gothic', sans-serif";
  ctx.fillText("정지", 64, 108);
  ctx.font = "700 16px Arial, sans-serif";
  ctx.fillText("STOP", 64, 133);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  constructor(scene, terrainEngine, { onStationAnnounce = null, onSubwayEvent = null } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onStationAnnounce = onStationAnnounce;
    this.onSubwayEvent = onSubwayEvent;

    this.group = new THREE.Group();
    this.group.name = "SeoulRealistic_Subway";
    this.scene.add(this.group);

    this.instances = new Map();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
    this._lastNight = null;
    this._tmpLookTarget = new THREE.Vector3();
    this._tmpTan = new THREE.Vector3();
    this.activeLineId = null;
    this.playerCtrl = createPlayerTrainControl({ autoPilot: true, stopAssist: true });
    this._cabCanvasTimer = 0;
    this._cabinCanvasKey = "";
    this._stopMarkerTex = createStopMarkerTexture();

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
    this._cabRig = this._buildDriverCabRig();
    this._cabinRig = this._buildPassengerCabinRig();
    this.group.add(this._tunnelSleeve, this._cabRig.root, this._cabinRig.root);

    this.syncAll(SEOUL_SUBWAY_LINES);
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.14, this.terrain.getHeightAt(x, z)) : 0;
  }

  syncAll(lines = SEOUL_SUBWAY_LINES) {
    this._clear();
    this.group.add(this._tunnelSleeve, this._cabRig.root, this._cabinRig.root);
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
        if (
          cur.userData?.isDynamic ||
          cur === this._tunnelSleeve ||
          cur === this._cabRig?.root ||
          cur === this._cabinRig?.root
        ) return true;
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
      if (ch === this._tunnelSleeve || ch === this._cabRig?.root || ch === this._cabinRig?.root) continue;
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
    const sx = stn?.exitX ?? (stn?.x ?? 487.3) + 8;
    const sz = stn?.exitZ ?? (stn?.z ?? 622.7) + 8;
    return new THREE.Vector3(sx, this._groundY(sx, sz), sz);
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
      for (let ti = 0; ti < inst.trains.length; ti++) {
        const tr = inst.trains[ti];
        const f = this._sampleFrameAtS(inst, tr.s);
        const direction = tr.dir >= 0 ? 1 : -1;
        const isPlayerTrain = this.activeLineId === inst.def.id && ti === 0;
        list.push({
          lineId: inst.def.id,
          lineNo: inst.def.lineNo,
          color: inst.def.color,
          x: f.pos.x + f.right.x * tr.trackOffset,
          z: f.pos.z + f.right.z * tr.trackOffset,
          heading: Math.atan2(direction * f.tangent.x, direction * f.tangent.z),
          isPlayer: isPlayerTrain,
          stationName: tr.currentStation?.name || tr.nextStation?.name || "",
        });
      }
    }
    return list;
  }

  /** Flattened index of all stations across Lines 2, 1, 5, 9 for instant Chosung search. */
  getAllStationsIndex() {
    const out = [];
    for (const inst of this.instances.values()) {
      for (const stn of inst.stationStops || []) {
        out.push({
          ...stn,
          lineId: inst.def.id,
          lineNo: inst.def.lineNo,
          lineColor: inst.def.color,
          meta: getStationMeta(stn),
        });
      }
    }
    return out;
  }

  startPlayerControl(lineId, { stationCode = null, dir = null, autoPilot = null } = {}) {
    const inst = this.instances.get(lineId);
    if (!inst || !inst.trains.length) return false;
    this.activeLineId = lineId;
    const ctrl = this.playerCtrl;
    if (typeof autoPilot === "boolean") ctrl.autoPilot = autoPilot;
    if (stationCode) {
      this.jumpToStation(lineId, stationCode, dir ?? 1);
      return true;
    }
    const tr = inst.trains[0];
    if (dir === 1 || dir === -1) {
      tr.dir = dir;
      if (inst.def.doubleTrack) tr.trackOffset = dir > 0 ? 1.25 : -1.25;
    }
    // If boarding Line 2 for the first time with no station specified, place cleanly at Gangbyeon -> Jamsil Bridge showcase!
    if (lineId === "subway-line-2" && ctrl.records.length === 0 && ctrl.speedKmh < 1) {
      this.jumpToStation("subway-line-2", "214", 1, { launchMoving: false });
      return true;
    }
    ctrl.speedKmh = Math.max(ctrl.speedKmh, tr.speed * 1.4);
    ctrl.dockedPhase = "running";
    ctrl.doorTargetOpen = false;
    this._syncScheduleForNextStation(inst, tr);
    return true;
  }

  stopPlayerControl() {
    this.activeLineId = null;
    if (this._cabRig?.root) this._cabRig.root.visible = false;
    if (this._cabinRig?.root) this._cabinRig.root.visible = false;
    if (this._tunnelSleeve) this._tunnelSleeve.visible = false;
    for (const inst of this.instances.values()) {
      for (const tr of inst.trains) {
        if (tr.cars[0]?.mesh) tr.cars[0].mesh.visible = true;
      }
    }
  }

  jumpToStation(lineId, stationCode, dir = 1, { launchMoving = false } = {}) {
    const inst = this.instances.get(lineId);
    if (!inst || !inst.trains.length) return null;
    const stn = inst.stationStops.find((s) => String(s.code) === String(stationCode)) || inst.stationStops[0];
    if (!stn) return null;

    this.activeLineId = lineId;
    const tr = inst.trains[0];
    const safeDir = dir === -1 ? -1 : 1;
    tr.dir = safeDir;
    if (inst.def.doubleTrack) {
      tr.trackOffset = safeDir > 0 ? 1.25 : -1.25;
      for (let ci = 0; ci < tr.cars.length; ci++) {
        tr.cars[ci].offsetS = -ci * 4.55 * safeDir;
      }
    }
    // Spawn slightly past the departure station stop board so nextStation is the upcoming station!
    const len = inst.totalLength;
    const rawS = stn.s + safeDir * 4.0;
    tr.s = inst.closed ? ((rawS % len) + len) % len : Math.max(4, Math.min(len - 4, rawS));
    tr.currentStation = stn;
    tr.nextStation = this._getNextStation(inst, tr.s, safeDir);
    tr.lastStoppedId = stn.id;

    // Position oncoming train just ahead on double-track lines (iconic Jamsil/Dangsan bridge passby!)
    if (inst.def.doubleTrack && inst.trains.length > 1) {
      const opp = inst.trains[1];
      opp.dir = -safeDir;
      opp.trackOffset = opp.dir > 0 ? 1.25 : -1.25;
      const oppS = stn.s + safeDir * 175;
      opp.s = inst.closed ? ((oppS % len) + len) % len : Math.max(6, Math.min(len - 6, oppS));
      opp.dwellTimer = 0;
    }

    const ctrl = this.playerCtrl;
    ctrl.speedKmh = launchMoving ? 36 : 0;
    ctrl.notch = launchMoving ? 2 : 0;
    ctrl.dockedPhase = "running";
    ctrl.dockedStationId = null;
    ctrl.doorTargetOpen = false;
    ctrl.doorProgress = 0;
    ctrl.doorsOpen = false;
    ctrl.lastScoredStationId = stn.id;
    ctrl.approachingAnnouncedId = null;
    this._syncScheduleForNextStation(inst, tr);
    return { lineId, station: stn, nextStation: tr.nextStation, dir: safeDir };
  }

  jumpToPreset(presetId) {
    const preset = SCENIC_JUMP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return null;
    return this.jumpToStation(preset.lineId, preset.stationCode, preset.dir, { launchMoving: false });
  }

  setDirection(lineId, dir) {
    const inst = this.instances.get(lineId || this.activeLineId);
    if (!inst || !inst.trains.length) return;
    const tr = inst.trains[0];
    const nearest = this._getNearestStation(inst, tr.s);
    this.jumpToStation(inst.def.id, nearest?.code, dir);
  }

  adjustNotch(delta) {
    const ctrl = this.playerCtrl;
    if (ctrl.autoPilot) ctrl.autoPilot = false;
    ctrl.notch = Math.max(-7, Math.min(4, ctrl.notch + delta));
    return ctrl.notch;
  }

  setNotch(targetNotch) {
    const ctrl = this.playerCtrl;
    if (ctrl.autoPilot) ctrl.autoPilot = false;
    ctrl.notch = Math.max(-7, Math.min(4, Number(targetNotch) || 0));
    return ctrl.notch;
  }

  toggleAutoPilot(force = null) {
    const ctrl = this.playerCtrl;
    ctrl.autoPilot = typeof force === "boolean" ? force : !ctrl.autoPilot;
    return ctrl.autoPilot;
  }

  toggleDoors(force = null) {
    const ctrl = this.playerCtrl;
    if (ctrl.speedKmh > 1.8) return { ok: false, reason: "moving", open: ctrl.doorsOpen };
    const next = typeof force === "boolean" ? force : !ctrl.doorTargetOpen;
    ctrl.doorTargetOpen = next;
    ctrl.dockedPhase = next ? "docked_open" : "departing";
    return { ok: true, open: next };
  }

  cycleSpeedMult() {
    const ctrl = this.playerCtrl;
    const idx = SPEED_MULTIPLIERS.indexOf(ctrl.speedMult);
    ctrl.speedMult = SPEED_MULTIPLIERS[(idx + 1) % SPEED_MULTIPLIERS.length];
    return ctrl.speedMult;
  }

  toggleWiper(force = null) {
    const ctrl = this.playerCtrl;
    ctrl.wiperOn = typeof force === "boolean" ? force : !ctrl.wiperOn;
    return ctrl.wiperOn;
  }

  setStopAssist(on) {
    this.playerCtrl.stopAssist = Boolean(on);
    return this.playerCtrl.stopAssist;
  }

  setTtsEnabled(on) {
    this.playerCtrl.ttsEnabled = Boolean(on);
    return this.playerCtrl.ttsEnabled;
  }

  getPlayerControlState() {
    return this.playerCtrl;
  }

  _syncScheduleForNextStation(inst, tr) {
    const ctrl = this.playerCtrl;
    const nextStn = this._getNextStation(inst, tr.s, tr.dir);
    tr.nextStation = nextStn;
    const distU = this._signedDistToStationU(inst, tr, nextStn);
    const distM = Math.max(80, Math.abs(distU) * SUBWAY_M_PER_UNIT);
    ctrl.segmentTotalM = distM;
    // Schedule realistic target travel time (~52 km/h average incl. accel/brake)
    const expectedSec = Math.max(18, Math.round(distM / ((52 / 3.6) * 1.65) + 8));
    ctrl.scheduledArrivalSec = ctrl.simClockSec + expectedSec;
  }

  _signedDistToStationU(inst, tr, stn) {
    if (!stn) return 999;
    const len = inst.totalLength;
    let d = tr.dir >= 0 ? stn.s - tr.s : tr.s - stn.s;
    if (inst.closed) {
      while (d < -len * 0.5) d += len;
      while (d > len * 0.5) d -= len;
      if (d < -25) d += len; // wrapped far behind -> full loop ahead
    }
    return d;
  }

  /** Rich concrete underground tunnel + illuminated underground station chamber sleeve! */
  _buildUndergroundPovSleeve() {
    const g = new THREE.Group();
    g.visible = false;
    const wallMat = pbrMat(0x202936, 0.88, 0.08, { side: THREE.BackSide });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(9.2, 5.8, 110), wallMat);
    tube.position.set(0, 2.0, 0);
    g.add(tube);

    // Side utility cable conduits + Seoul Metro Line 2 emerald wall accent stripes
    const conduitMat = pbrMat(0x3b4858, 0.65, 0.35);
    const lineBandMat = pbrMat(0x00a84d, 0.35, 0.3, { emissive: 0x005c2a, emissiveIntensity: 0.45 });
    for (const sx of [-4.45, 4.45]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 110), lineBandMat);
      band.position.set(sx, 1.85, 0);
      const cable = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 110), conduitMat);
      cable.position.set(sx, 0.85, 0);
      g.add(band, cable);
    }

    // Glowing overhead Seoul Metro LED fluorescent strips + concrete ceiling ribs + emergency sign dots
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff });
    const emergMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const ribMat = pbrMat(0x3d4b5e, 0.85, 0.12);
    for (let z = -48; z <= 48; z += 10) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 4.6), stripMat);
      lamp.position.set(0, 4.72, z);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.28, 0.42), ribMat);
      rib.position.set(0, 4.65, z);
      const emer = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.52), emergMat);
      emer.position.set(4.42, 2.55, z + 3);
      g.add(lamp, rib, emer);
    }
    // Dual rails & concrete sleepers inside tunnel
    const sleeperMat = pbrMat(0x525d6d, 0.9, 0.05);
    for (let z = -46; z <= 46; z += 2.2) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.28), sleeperMat);
      tie.position.set(0, -0.22, z);
      g.add(tie);
    }
    for (const rx of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 110), pbrMat(0x7c8a9e, 0.28, 0.85));
      rail.position.set(rx, -0.10, 0);
      g.add(rail);
    }
    return g;
  }

  /**
   * Diegetic 3D Driver Cab Interior Rig (shown ONLY in ride_pov / ride_windshield):
   * - Dark metallic A-pillars, upper sun visor, tilted console cowl
   * - Live 768x160 dynamic CanvasTexture dashboard (TCMS + Annunciator Lamps + Analog Speedo/Brake + Radio)
   * - Animated Windshield Wiper arm!
   */
  _buildDriverCabRig() {
    const root = new THREE.Group();
    root.name = "SeoulMetro_DriverCabRig";
    root.visible = false;
    root.userData.isDynamic = true;

    const cowlMat = new THREE.MeshStandardMaterial({ color: 0x111824, roughness: 0.48, metalness: 0.52 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.68 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.3, metalness: 0.8 });

    // Cab windshield frame: slim left/right A-pillars + top visor header + lower dashboard cowl
    for (const sx of [-1.24, 1.24]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.65, 0.22), cowlMat);
      pillar.position.set(sx, 0.44, 1.62);
      pillar.rotation.z = sx > 0 ? 0.05 : -0.05;
      root.add(pillar);
    }
    const visor = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.22, 0.38), cowlMat);
    visor.position.set(0, 1.22, 1.56);
    root.add(visor);

    // Lower curved dashboard console body sitting cleanly behind the tilted instrument panel
    const dashBase = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.72, 0.36), cowlMat);
    dashBase.position.set(0, -0.36, 1.54);
    const dashLip = new THREE.Mesh(new THREE.BoxGeometry(2.60, 0.05, 0.32), trimMat);
    dashLip.position.set(0, -0.01, 1.52);
    root.add(dashBase, dashLip);

    // Live CanvasTexture Dashboard Screen (placed cleanly in front of dashBase so TCMS + Analog Speedo + Radio shine 100% unobstructed!)
    const canvas = _makeCanvas(768, 160);
    let tex = null;
    let screenMat = null;
    if (canvas) {
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      screenMat = new THREE.MeshBasicMaterial({ map: tex });
    } else {
      screenMat = new THREE.MeshBasicMaterial({ color: 0x0b171b });
    }
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 0.44), screenMat);
    screen.position.set(0, -0.22, 1.24);
    screen.rotation.set(-0.34, Math.PI, 0);
    root.add(screen);

    // Sleek Animated Windshield Wiper (pivots neatly from lower-left sill, never obstructing center track!)
    const wiperPivot = new THREE.Group();
    wiperPivot.position.set(0.74, -0.02, 1.68);
    const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.64, 0.018), metalMat);
    wiperArm.position.set(0, 0.32, 0);
    const wiperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.44, 0.024), metalMat);
    wiperBlade.position.set(-0.02, 0.42, 0.01);
    wiperPivot.add(wiperArm, wiperBlade);
    wiperPivot.rotation.z = 0.62;
    root.add(wiperPivot);

    return { root, canvas, tex, wiperPivot };
  }

  _redrawCabConsole(seat) {
    const cab = this._cabRig;
    if (!cab?.canvas || !cab.tex || !seat) return;
    const ctx = cab.canvas.getContext("2d");
    const W = 768;
    const H = 160;
    ctx.fillStyle = "#081018";
    ctx.fillRect(0, 0, W, H);

    const col = seat.lineColor || "#00A84D";

    // ---- 1. Left Panel: TCMS Display (0..268) ----
    ctx.fillStyle = "#0a1924";
    ctx.fillRect(10, 10, 256, 140);
    ctx.strokeStyle = "#264657";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 256, 140);

    // TCMS top bar
    ctx.fillStyle = "#112836";
    ctx.fillRect(11, 11, 254, 22);
    ctx.fillStyle = "#69ffc0";
    ctx.font = "700 11px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`TCMS · ${seat.directionLabel || "내선순환"}`, 18, 26);
    ctx.fillStyle = "#cbd5e1";
    ctx.textAlign = "right";
    ctx.fillText(seat.simClockText || "19:00:00", 258, 26);

    // Station roundel + name + precision distance
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(40, 68, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 13px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(seat.nextStation?.code || "215"), 40, 73);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 22px 'Malgun Gothic', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(String(seat.nextStation?.name || "잠실나루").slice(0, 7), 66, 68);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 11px Arial, sans-serif";
    ctx.fillText(String(seat.nextStation?.meta?.en || "").slice(0, 18), 66, 86);

    ctx.fillStyle = "#69ffc0";
    ctx.font = "800 18px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(seat.distanceDisplay?.text || "0 m", 258, 72);

    // 5-station mini route line inside TCMS
    const nodes = seat.routeWindow?.nodes || [];
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(28, 120);
    ctx.lineTo(248, 120);
    ctx.stroke();
    nodes.forEach((n, idx) => {
      const nx = 28 + (idx / Math.max(1, nodes.length - 1)) * 220;
      ctx.fillStyle = n.isNext ? "#69ffc0" : n.isDone ? col : "#1e293b";
      ctx.beginPath();
      ctx.arc(nx, 120, n.isNext ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = n.isNext ? "#ffffff" : "#94a3b8";
      ctx.font = "600 9.5px 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(n.name || "").slice(0, 4), nx, 138);
    });

    // ---- 2. Center-Left Panel: Annunciator Lamp Grid (278..396) ----
    const lamps = [
      ["운전", seat.speedKmh > 0.5, "#34d399"],
      ["출입문", seat.doorsOpen, "#facc15"],
      ["보조", seat.stopAssist, "#fbbf24"],
      ["자동", seat.autoPilot, "#38bdf8"],
      ["전원", true, "#22c55e"],
      ["비상", seat.notch === -7, "#ef4444"],
      [seat.notchLabel || "N", seat.notch !== 0, seat.notch > 0 ? "#69ffc0" : seat.notch < 0 ? "#fb923c" : "#64748b"],
      [`${seat.speedMult || 1}x`, (seat.speedMult || 1) > 1, "#a78bfa"],
    ];
    lamps.forEach(([label, on, lCol], i) => {
      const colIdx = i % 2;
      const rowIdx = Math.floor(i / 2);
      const lx = 280 + colIdx * 58;
      const ly = 14 + rowIdx * 34;
      ctx.fillStyle = on ? lCol : "#17202c";
      ctx.fillRect(lx, ly, 52, 28);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, 52, 28);
      ctx.fillStyle = on ? "#071018" : "#64748b";
      ctx.font = "800 12px 'Malgun Gothic', 'JetBrains Mono', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, lx + 26, ly + 18);
    });

    // ---- 3. Center-Right: Analog Speedometer & Brake Gauge (408..636) ----
    const drawGauge = (cx, cy, r, val, maxVal, unit, title, accent) => {
      ctx.fillStyle = "#0b141e";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 3;
      ctx.stroke();

      const startA = Math.PI * 0.78;
      const sweep = Math.PI * 1.44;
      for (let t = 0; t <= 12; t++) {
        const a = startA + (t / 12) * sweep;
        const inner = t % 2 === 0 ? r - 12 : r - 7;
        ctx.strokeStyle = t % 2 === 0 ? "#e2e8f0" : "#64748b";
        ctx.lineWidth = t % 2 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
        ctx.stroke();
      }
      const frac = Math.max(0, Math.min(1, val / maxVal));
      const na = startA + frac * sweep;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 20px 'JetBrains Mono', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(Math.round(val)), cx, cy + 20);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 9px Arial, sans-serif";
      ctx.fillText(unit, cx, cy + 33);
      ctx.fillText(title, cx, cy - 18);
    };

    drawGauge(468, 82, 56, seat.speedKmh || 0, 120, "km/h", "속도계", "#fb923c");
    const brakeBar = seat.notch < 0 ? Math.abs(seat.notch) * 1.2 : 0.4;
    drawGauge(582, 82, 50, brakeBar, 10, "bar", "제동압", "#ef4444");

    // ---- 4. Far-Right: Train Radio CH 02 종합관제 (646..758) ----
    ctx.fillStyle = "#0e1722";
    ctx.fillRect(646, 14, 112, 132);
    ctx.strokeStyle = "#334155";
    ctx.strokeRect(646, 14, 112, 132);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 10px 'Malgun Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("열차무선 장치", 702, 30);
    ctx.fillStyle = "#fbbf24";
    ctx.font = "800 24px 'JetBrains Mono', sans-serif";
    ctx.fillText("CH 02", 702, 62);
    ctx.fillStyle = "#34d399";
    ctx.font = "700 11px 'Malgun Gothic', sans-serif";
    ctx.fillText("종합관제 정상", 702, 82);
    // Mini keypad grid
    ctx.fillStyle = "#1e293b";
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillRect(658 + c * 23, 96 + r * 20, 18, 14);
      }
    }

    cab.tex.needsUpdate = true;
  }

  /**
   * Authentic 3D Seoul Metro Passenger Cabin Interior Rig (key Q -> ride_cabin):
   * - Stainless walls, blue regular seats + pink pregnant priority seat, luggage rack, hanging straps
   * - Animated double sliding doors + live overhead LED route strip
   * - Station PSD header, yellow tactile floor, transfer signage & waiting passengers visible when docked!
   */
  _buildPassengerCabinRig() {
    const root = new THREE.Group();
    root.name = "SeoulMetro_PassengerCabinRig";
    root.visible = false;
    root.userData.isDynamic = true;

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.52 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x3f4754, roughness: 0.78, metalness: 0.12 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.88 });
    const blueSeatMat = new THREE.MeshStandardMaterial({ color: 0x1d6fd6, roughness: 0.58, metalness: 0.1 });
    const pinkSeatMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.54, metalness: 0.1 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ea, roughness: 0.28, metalness: 0.74 });
    const doorGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x1e293b, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.28 });
    const warnYellow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    // Floor & ceiling with bright Seoul Metro fluorescent ceiling panels
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 4.4), floorMat);
    floor.position.set(0, -1.02, 0);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 4.4), wallMat);
    ceiling.position.set(0, 1.15, 0);
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.8), new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
    lamp.rotation.x = Math.PI * 0.5;
    lamp.position.set(0, 1.08, 0);
    root.add(floor, ceiling, lamp);

    // Door-side interior walls (at +X = 1.18, leaving a 1.38m doorway opening in the center Z in [-0.69, 0.69])
    for (const sz of [-1.45, 1.45]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.52), wallMat);
      sideWall.position.set(1.18, 0.06, sz);
      root.add(sideWall);
      // Yellow "손 끼임 주의" safety sticker flanking doorway
      const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.10, 0.24), warnYellow);
      sticker.rotation.y = -Math.PI * 0.5;
      sticker.position.set(1.10, 0.22, sz > 0 ? 0.76 : -0.76);
      root.add(sticker);
    }
    const headerWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 4.4), wallMat);
    headerWall.position.set(1.18, 0.94, 0);
    root.add(headerWall);

    // Opposite interior wall behind camera so looking around stays enclosed
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 4.4), wallMat);
    backWall.position.set(-1.18, 0.06, 0);
    root.add(backWall);

    // Right-side seating bench (Pink pregnant priority seat closest to door + Blue regular seats!)
    const pinkSeatBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.52), pinkSeatMat);
    pinkSeatBase.position.set(0.88, -0.52, 1.08);
    const pinkSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.48, 0.52), pinkSeatMat);
    pinkSeatBack.position.set(1.06, -0.24, 1.08);
    const blueSeatBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.78), blueSeatMat);
    blueSeatBase.position.set(0.88, -0.52, 1.74);
    const blueSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.48, 0.78), blueSeatMat);
    blueSeatBack.position.set(1.06, -0.24, 1.74);
    // Metallic grab stanchion & overhead luggage rail + hanging hand straps (손잡이)
    const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.1, 8), poleMat);
    stanchion.position.set(0.68, 0.05, 0.78);
    const grabBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 3.6, 8), poleMat);
    grabBar.rotation.x = Math.PI * 0.5;
    grabBar.position.set(0.62, 0.78, 0);
    root.add(pinkSeatBase, pinkSeatBack, blueSeatBase, blueSeatBack, stanchion, grabBar);

    for (const hz of [-1.2, -0.6, 0, 0.6, 1.2]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 12), poleMat);
      strap.position.set(0.62, 0.58, hz);
      strap.rotation.y = Math.PI * 0.5;
      root.add(strap);
    }

    // Animated Double Sliding Doors (leftDoor moves -Z, rightDoor moves +Z)
    const makeDoorLeaf = (sign) => {
      const g = new THREE.Group();
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.88, 0.68), doorMat);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.78, 0.44), doorGlassMat);
      glass.position.set(0, 0.22, 0);
      const seal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.88, 0.05), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
      seal.position.set(0, 0, -sign * 0.33);
      g.add(panel, glass, seal);
      g.position.set(1.22, -0.04, sign * 0.34);
      return g;
    };
    const leftDoor = makeDoorLeaf(-1);
    const rightDoor = makeDoorLeaf(1);
    root.add(leftDoor, rightDoor);

    // Live Overhead LED Route Strip above doors
    const routeCanvas = _makeCanvas(512, 96);
    const routeTex = routeCanvas ? new THREE.CanvasTexture(routeCanvas) : null;
    if (routeTex) routeTex.colorSpace = THREE.SRGBColorSpace;
    const routeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.76, 0.28),
      routeTex ? new THREE.MeshBasicMaterial({ map: routeTex }) : new THREE.MeshBasicMaterial({ color: 0x00a84d })
    );
    routeMesh.rotation.y = -Math.PI * 0.5;
    routeMesh.position.set(1.09, 0.88, 0);
    root.add(routeMesh);

    // Platform & PSD Station Backdrop outside the open sliding doors (shown when approaching/docked!)
    const platformGroup = new THREE.Group();
    platformGroup.position.set(1.42, 0, 0);
    platformGroup.visible = false;

    const platFloor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 4.4), new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.75 }));
    platFloor.position.set(1.3, -1.04, 0);
    // Yellow T-shaped tactile paving strip (점자블록)
    const tactileMain = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 3.6), warnYellow);
    tactileMain.position.set(0.32, -1.03, 0);
    const tactileCross = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.13, 0.28), warnYellow);
    tactileCross.position.set(1.2, -1.03, 0);
    platformGroup.add(platFloor, tactileMain, tactileCross);

    // Station PSD Header & Transfer Signage Backdrop (framed cleanly inside open sliding doors!)
    const psdCanvas = _makeCanvas(512, 320);
    const psdTex = psdCanvas ? new THREE.CanvasTexture(psdCanvas) : null;
    if (psdTex) psdTex.colorSpace = THREE.SRGBColorSpace;
    const psdBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.92),
      psdTex ? new THREE.MeshBasicMaterial({ map: psdTex }) : new THREE.MeshBasicMaterial({ color: 0xe5dec9 })
    );
    psdBackdrop.rotation.y = -Math.PI * 0.5;
    psdBackdrop.position.set(2.35, -0.12, 0);
    platformGroup.add(psdBackdrop);

    // Two stylized 3D clay-tone waiting passengers flanking doorway (clear view of exit & transfer signs!)
    const makePassenger = (zPos, coatCol, hasPack) => {
      const pg = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: coatCol, roughness: 0.82, metalness: 0.04 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.82, 10), mat);
      body.position.y = -0.35;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat);
      head.position.y = 0.22;
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.16), mat);
      legs.position.y = -0.82;
      pg.add(body, head, legs);
      if (hasPack) {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.24), new THREE.MeshStandardMaterial({ color: 0x94b8c4, roughness: 0.78 }));
        pack.position.set(0.16, -0.24, 0);
        pg.add(pack);
      }
      pg.position.set(0.95, 0.0, zPos);
      return pg;
    };
    platformGroup.add(makePassenger(-0.74, 0xd9cbb8, false), makePassenger(0.76, 0xbcd4dc, true));
    root.add(platformGroup);

    return { root, leftDoor, rightDoor, routeCanvas, routeTex, psdCanvas, psdTex, platformGroup };
  }

  _redrawCabinSignage(seat) {
    const cb = this._cabinRig;
    if (!cb || !seat) return;
    const stn = seat.currentStation && seat.dockedPhase !== "running" ? seat.currentStation : seat.nextStation;
    const key = `${seat.lineId}|${stn?.code}|${seat.doorsOpen ? 1 : 0}|${seat.dir}`;
    if (this._cabinCanvasKey === key) return;
    this._cabinCanvasKey = key;

    const col = seat.lineColor || "#00A84D";
    if (cb.routeCanvas && cb.routeTex) {
      const ctx = cb.routeCanvas.getContext("2d");
      ctx.fillStyle = "#f4f7f9";
      ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = col;
      ctx.fillRect(0, 76, 512, 20);
      // Blinking door status indicator lamps on both ends
      ctx.fillStyle = seat.doorsOpen ? "#22c55e" : "#ef4444";
      ctx.fillRect(14, 24, 24, 18);
      ctx.fillRect(474, 24, 24, 18);

      const nodes = seat.routeWindow?.nodes || [];
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(76, 40);
      ctx.lineTo(436, 40);
      ctx.stroke();
      nodes.forEach((n, idx) => {
        const nx = 76 + (idx / Math.max(1, nodes.length - 1)) * 360;
        ctx.fillStyle = n.isNext ? "#facc15" : "#ffffff";
        ctx.beginPath();
        ctx.arc(nx, 40, n.isNext ? 8 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.font = n.isNext ? "800 13px 'Malgun Gothic', sans-serif" : "600 11px 'Malgun Gothic', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(String(n.name || "").slice(0, 5), nx, 64);
      });
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 11px 'JetBrains Mono', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`SEOUL METRO ${seat.lineNo} · ${seat.directionLabel}`, 256, 89);
      cb.routeTex.needsUpdate = true;
    }

    if (cb.psdCanvas && cb.psdTex && stn) {
      const ctx = cb.psdCanvas.getContext("2d");
      const meta = getStationMeta(stn);
      // Warm Seoul underground station ceramic tile wall
      ctx.fillStyle = "#dfd7c3";
      ctx.fillRect(0, 0, 512, 320);
      ctx.strokeStyle = "rgba(100,90,75,0.22)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 320); ctx.stroke(); }
      for (let y = 0; y <= 320; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }

      // White & Green illuminated PSD Station Header Banner
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(42, 24, 428, 76);
      ctx.fillStyle = col;
      ctx.fillRect(42, 92, 428, 10);
      ctx.beginPath();
      ctx.arc(178, 60, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 18px 'JetBrains Mono', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(stn.code || "216"), 178, 66);

      ctx.fillStyle = "#0f172a";
      ctx.font = "800 32px 'Malgun Gothic', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(String(stn.name || "잠실"), 216, 62);
      ctx.fillStyle = "#64748b";
      ctx.font = "600 15px Arial, sans-serif";
      ctx.fillText(String(meta.en || "").slice(0, 20), 218, 84);

      // Authentic Exit & Transfer Overhead Sign (↑ 나가는 곳 | (8) 갈아타는 곳 Transfer)
      ctx.fillStyle = "#16202a";
      ctx.fillRect(96, 132, 320, 48);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(102, 138, 126, 36);
      ctx.fillStyle = "#0f172a";
      ctx.font = "800 15px 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("↑ 나가는 곳", 165, 161);

      const tf = meta.transfers?.[0];
      if (tf) {
        ctx.fillStyle = tf.color;
        ctx.beginPath();
        ctx.arc(254, 156, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 12px 'JetBrains Mono', sans-serif";
        ctx.fillText(String(tf.id).slice(0, 2), 254, 160);
        ctx.font = "800 15px 'Malgun Gothic', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("갈아타는 곳", 276, 154);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 11px Arial, sans-serif";
        ctx.fillText(`Transfer · ${tf.label}`, 276, 170);
      } else {
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "700 14px 'Malgun Gothic', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(`출구 1~${meta.exits || 4}번`, 246, 161);
      }
      cb.psdTex.needsUpdate = true;
    }
  }

  _buildLine(lineDef) {
    const sampleCount = lineDef.id === "subway-line-2" ? 720 : 320;
    const sampled = buildSubwayTrackSamples(lineDef, sampleCount);
    if (!sampled) return;

    const root = new THREE.Group();
    root.name = `Subway_${lineDef.id}`;
    this.group.add(root);

    this._buildElevatedViaductsAndPortals(root, sampled);
    for (const bridge of SEOUL_RAIL_BRIDGES) {
      if (lineDef.id === `subway-line-${bridge.line}`) this._buildSteelTrussBridge(root, bridge);
    }

    for (let si = 0; si < sampled.stationStops.length; si++) {
      const stn = sampled.stationStops[si];
      const nStn = sampled.stationStops.length;
      const prevStn = sampled.closed ? sampled.stationStops[(si - 1 + nStn) % nStn] : sampled.stationStops[si - 1] || null;
      const nextStn = sampled.closed ? sampled.stationStops[(si + 1) % nStn] : sampled.stationStops[si + 1] || null;
      if (stn.elevated) {
        this._buildElevatedStationPlatform(root, lineDef, stn, prevStn, nextStn);
      } else if (stn.surface) {
        this._buildSurfaceStationPlatform(root, lineDef, stn);
      } else {
        this._buildUndergroundEntranceCanopy(root, lineDef, stn);
      }
    }

    const trains = [];
    const count = lineDef.trainCount || 2;
    const carCount = lineDef.carsPerTrain || 4;
    // Line 2 iconic showcase spawn: Gangbyeon(214) facing South across Jamsil Bridge -> Lotte World Tower!
    const gangbyeonStop = lineDef.id === "subway-line-2"
      ? sampled.stationStops.find((s) => String(s.code) === "214")
      : null;
    const showcaseFrame = sampled.frames.find((f) => f.isBridge) || sampled.frames.find((f) => f.elevated) || sampled.frames[0];
    const baseStartS = gangbyeonStop ? gangbyeonStop.s + 4.0 : (showcaseFrame ? showcaseFrame.s : 0);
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
      // Put Train 1 (oncoming outer-loop) right across Jamsil Railway Bridge for dramatic pass-by!
      const startS = lineDef.closed
        ? (ti === 1 && gangbyeonStop
          ? (baseStartS + 175) % sampled.totalLength
          : (baseStartS + (ti / count) * sampled.totalLength) % sampled.totalLength)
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

      // Standard-gauge twin steel rails (1,435mm proportional, cleanly proud of concrete sleepers!)
      for (const tOff of trackOffsets) {
        for (const rOff of [-0.62, 0.62]) {
          const lat = tOff + rOff;
          dummy.position.set(mid.x + f.right.x * lat, mid.y + 0.19, mid.z + f.right.z * lat);
          dummy.lookAt(next.pos.x + f.right.x * lat, next.pos.y + 0.19, next.pos.z + f.right.z * lat);
          dummy.scale.set(1, 1, segLen);
          dummy.updateMatrix();
          railInst.setMatrixAt(railIdx++, dummy.matrix);
        }
      }

      const waterLevel = this.terrain?.waterLevel ?? SEOUL_WATER_LEVEL;
      if (idx % 4 === 0 && this._groundY(f.pos.x, f.pos.z) > waterLevel + 0.35) pierPoints.push(f);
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

    // Flared Concrete T-Piers OR Portal-Frame (문형 라멘) Piers when crossing arterial roads!
    // Keeps roadway centers 100% unobstructed under Line 2 elevated viaducts (Seongsu, Dangsan, Konkuk, etc.)
    if (pierPoints.length) {
      const centerPiers = [];
      const portalPiers = [];
      const clearance = (x, z) => this.terrain?.streetIndex?.clearance(x, z) ?? getClearanceToSeoulRoads(x, z);
      for (const f of pierPoints) {
        const centerY = this._groundY(f.pos.x, f.pos.z);
        if (f.pos.y - centerY < 2.4) continue;
        if (clearance(f.pos.x, f.pos.z) >= 1.65) {
          centerPiers.push(f);
          continue;
        }
        const findFoot = (side) => {
          for (let span = Math.max(deckW * 0.64, 3.8); span <= 13; span += 0.75) {
            const offset = side * span;
            const x = f.pos.x + f.right.x * offset;
            const z = f.pos.z + f.right.z * offset;
            if (clearance(x, z) > 1.35 && f.pos.y - this._groundY(x, z) > 2.4) return offset;
          }
          return null;
        };
        const left = findFoot(-1);
        const right = findFoot(1);
        if (left !== null && right !== null) portalPiers.push({ f, left, right });
      }

      if (centerPiers.length) {
        const colInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.68, 0.85, 1, 8), pierMat, centerPiers.length);
        const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW * 0.92, 0.95, 1.85), pierMat, centerPiers.length);
        centerPiers.forEach((f, idx) => {
          const baseY = this._groundY(f.pos.x, f.pos.z) - 1.5;
          const h = Math.max(1.5, f.pos.y - 1.1 - baseY);
          dummy.position.set(f.pos.x, baseY + h * 0.5, f.pos.z);
          dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
          dummy.scale.set(1, h, 1);
          dummy.updateMatrix();
          colInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(f.pos.x, f.pos.y - 1.42, f.pos.z);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          capInst.setMatrixAt(idx, dummy.matrix);
        });
        colInst.instanceMatrix.needsUpdate = true;
        capInst.instanceMatrix.needsUpdate = true;
        root.add(colInst, capInst);
      }

      if (portalPiers.length) {
        const pColInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 1, 1.35), pierMat, portalPiers.length * 2);
        const pBeamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.82, 1.65), pierMat, portalPiers.length);
        const pFootInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, 0.75, 1.95), pierMat, portalPiers.length * 2);
        let ci = 0;
        portalPiers.forEach(({ f, left, right }, idx) => {
          const yaw = Math.atan2(f.tangent.x, f.tangent.z);
          const beamY = f.pos.y - 1.40;
          const offset = (left + right) * 0.5;

          dummy.position.set(f.pos.x + f.right.x * offset, beamY, f.pos.z + f.right.z * offset);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(right - left + 1.25, 1, 1);
          dummy.updateMatrix();
          pBeamInst.setMatrixAt(idx, dummy.matrix);

          for (const side of [left, right]) {
            const lx = f.pos.x + f.right.x * side;
            const lz = f.pos.z + f.right.z * side;
            const ground = this._groundY(lx, lz);
            const lbY = ground - 1.5;
            const lh = beamY - lbY;
            dummy.position.set(lx, lbY + lh * 0.5, lz);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, lh, 1);
            dummy.updateMatrix();
            pColInst.setMatrixAt(ci, dummy.matrix);

            dummy.position.set(lx, ground - 0.22, lz);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            pFootInst.setMatrixAt(ci, dummy.matrix);
            ci++;
          }
        });
        pColInst.instanceMatrix.needsUpdate = true;
        pBeamInst.instanceMatrix.needsUpdate = true;
        pFootInst.instanceMatrix.needsUpdate = true;
        pColInst.name = "SubwayPortalColumns";
        pBeamInst.name = "SubwayPortalBeams";
        root.add(pColInst, pBeamInst, pFootInst);
      }
    }

    // Overhead Catenary H-beam Portals + Contact/Messenger Wires + Concrete Railway Sleepers!
    const wireMat = pbrMat(0x283240, 0.35, 0.82);
    const sleeperMat = pbrMat(0x9ca3af, 0.86, 0.06);
    const wireInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.045, 1), wireMat, m * trackOffsets.length * 2);
    const sleeperCountPerSeg = 4;
    const sleeperInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.76, 0.10, 0.24), sleeperMat, m * trackOffsets.length * sleeperCountPerSeg);
    let wireIdx = 0;
    let sleeperIdx = 0;
    for (let i = 0; i < m; i++) {
      const { f, next } = elevFrames[i];
      const segLen = Math.min(36, Math.max(0.8, f.pos.distanceTo(next.pos)) + 0.35);
      const mid = f.pos.clone().add(next.pos).multiplyScalar(0.5);
      for (const tOff of trackOffsets) {
        // Dual overhead DC 1,500V contact + messenger catenary wires
        for (const wy of [3.78, 4.22]) {
          dummy.position.set(mid.x + f.right.x * tOff, mid.y + wy, mid.z + f.right.z * tOff);
          dummy.lookAt(next.pos.x + f.right.x * tOff, next.pos.y + wy, next.pos.z + f.right.z * tOff);
          dummy.scale.set(1, 1, segLen);
          dummy.updateMatrix();
          wireInst.setMatrixAt(wireIdx++, dummy.matrix);
        }
        // Concrete sleepers (침목) crisply visible proud of ballast bed under twin rails!
        for (let k = 0; k < sleeperCountPerSeg; k++) {
          const tFrac = (k + 0.5) / sleeperCountPerSeg;
          const sx = THREE.MathUtils.lerp(f.pos.x, next.pos.x, tFrac) + f.right.x * tOff;
          const sy = THREE.MathUtils.lerp(f.pos.y, next.pos.y, tFrac) + 0.125;
          const sz = THREE.MathUtils.lerp(f.pos.z, next.pos.z, tFrac) + f.right.z * tOff;
          dummy.position.set(sx, sy, sz);
          dummy.lookAt(next.pos.x + f.right.x * tOff, next.pos.y + 0.125, next.pos.z + f.right.z * tOff);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sleeperInst.setMatrixAt(sleeperIdx++, dummy.matrix);
        }
      }
    }
    wireInst.instanceMatrix.needsUpdate = true;
    sleeperInst.instanceMatrix.needsUpdate = true;
    root.add(wireInst, sleeperInst);

    if (catenaryPoints.length) {
      const mastInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 4.4, 0.18), steelMat, catenaryPoints.length * 2);
      const beamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(deckW + 0.4, 0.16, 0.16), steelMat, catenaryPoints.length);
      let mi = 0;
      const signalPoints = [];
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
        if (idx % 4 === 0) signalPoints.push(f);
      });
      mastInst.instanceMatrix.needsUpdate = true;
      beamInst.instanceMatrix.needsUpdate = true;
      root.add(mastInst, beamInst);

      // Trackside railway block signal heads (glowing green LED aspect!)
      if (signalPoints.length) {
        const sigBoxInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.38, 0.92, 0.32), pbrMat(0x111827, 0.45, 0.65), signalPoints.length);
        const sigLedInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), basicMat(0x22c55e), signalPoints.length);
        signalPoints.forEach((f, idx) => {
          const yaw = Math.atan2(f.tangent.x, f.tangent.z);
          const ox = deckW * 0.46;
          dummy.position.set(f.pos.x + f.right.x * ox, f.pos.y + 2.45, f.pos.z + f.right.z * ox);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sigBoxInst.setMatrixAt(idx, dummy.matrix);
          dummy.position.set(f.pos.x + f.right.x * ox - f.tangent.x * 0.16, f.pos.y + 2.66, f.pos.z + f.right.z * ox - f.tangent.z * 0.16);
          dummy.updateMatrix();
          sigLedInst.setMatrixAt(idx, dummy.matrix);
        });
        sigBoxInst.instanceMatrix.needsUpdate = true;
        sigLedInst.instanceMatrix.needsUpdate = true;
        root.add(sigBoxInst, sigLedInst);
      }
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
  _buildSteelTrussBridge(root, bridge) {
    const { x1, z1, x2, z2, y: deckY, color: colorHex, name: title } = bridge;
    const g = new THREE.Group();
    g.name = bridge.id;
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

    const steelMembers = [];
    const pierMembers = [];
    const columns = [];
    for (const sx of [-trussW * 0.5, trussW * 0.5]) {
      steelMembers.push({ x: sx, y: trussH, z: 0, rx: 0, sx: 0.55, sy: 0.55, sz: len });
      steelMembers.push({ x: sx, y: 0, z: 0, rx: 0, sx: 0.65, sy: 0.65, sz: len });
      for (let i = 0; i <= bays; i++) {
        const z = -len * 0.5 + i * bayLen;
        steelMembers.push({ x: sx, y: trussH * 0.5, z, rx: 0, sx: 0.45, sy: trussH, sz: 0.45 });
        if (i < bays) {
          steelMembers.push({ x: sx, y: trussH * 0.5, z: z + bayLen * 0.5, rx: i % 2 === 0 ? diagAng : -diagAng, sx: 0.32, sy: 0.36, sz: diagLen });
        }
      }
    }
    for (let i = 0; i <= bays; i++) {
      const z = -len * 0.5 + i * bayLen;
      steelMembers.push({ x: 0, y: trussH, z, rx: 0, sx: trussW + 0.4, sy: 0.45, sz: 0.45 });
    }
    const waterLevel = this.terrain?.waterLevel ?? SEOUL_WATER_LEVEL;
    const groundAt = (x, z) => this.terrain?.getExactSurfaceHeightAt?.(x, z) ?? 0;
    for (const pier of resolveRailBridgePiers(bridge, groundAt, waterLevel)) {
      const ground = groundAt(pier.x, pier.z);
      const isEnd = pier.s < 0.1 || pier.s > len - 0.1;
      const z = pier.s - len * 0.5;
      const base = ground - deckY - 0.9;
      const top = -0.9;
      if (base >= top) continue;
      columns.push({ x: 0, y: (base + top) * 0.5, z, rx: 0, sx: trussW * (isEnd ? 1.10 : 0.88), sy: top - base, sz: isEnd ? 4.3 : 3.1 });
      pierMembers.push({ x: 0, y: -0.66, z, rx: 0, sx: trussW * 1.18, sy: 0.92, sz: isEnd ? 4.6 : 3.5 });
      pierMembers.push({ x: 0, y: base + 0.45, z, rx: 0, sx: trussW * 1.26, sy: 1.0, sz: isEnd ? 5.1 : 3.9 });
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    const steelInst = new THREE.InstancedMesh(unitBox, steelMat, steelMembers.length);
    for (let i = 0; i < steelMembers.length; i++) {
      const m = steelMembers[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(m.rx, 0, 0);
      dummy.scale.set(m.sx, m.sy, m.sz);
      dummy.updateMatrix();
      steelInst.setMatrixAt(i, dummy.matrix);
    }
    steelInst.instanceMatrix.needsUpdate = true;
    g.add(steelInst);
    if (columns.length) {
      const columnInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.44, 0.50, 1, 8), pierMat, columns.length);
      columns.forEach((m, i) => {
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(0, Math.PI / 8, 0);
        dummy.scale.set(m.sx, m.sy, m.sz);
        dummy.updateMatrix();
        columnInst.setMatrixAt(i, dummy.matrix);
      });
      columnInst.instanceMatrix.needsUpdate = true;
      columnInst.name = "RailBridgeCutwaterPiers";
      g.add(columnInst);
    }
    if (pierMembers.length > 0) {
      const pierInst = new THREE.InstancedMesh(unitBox, pierMat, pierMembers.length);
      for (let i = 0; i < pierMembers.length; i++) {
        const m = pierMembers[i];
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(m.sx, m.sy, m.sz);
        dummy.updateMatrix();
        pierInst.setMatrixAt(i, dummy.matrix);
      }
      pierInst.instanceMatrix.needsUpdate = true;
      g.add(pierInst);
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
  _buildElevatedStationPlatform(root, lineDef, stn, prevStn = null, nextStn = null) {
    const g = new THREE.Group();
    const gy = this._groundY(stn.x, stn.z);
    g.position.set(stn.x, gy, stn.z);
    g.rotation.y = stn.yaw || 0;

    const platY = Math.max(1.8, (stn.trackY || 5.6) - gy);
    const len = 21.0;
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
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, len - 0.4), tactile);
      edge.position.set(side - Math.sign(side) * (platW * 0.40), platY + 0.30, 0);
      const psd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, len - 1.2), glassMat);
      psd.position.set(side - Math.sign(side) * (platW * 0.46), platY + 1.32, 0);
      // Signature line-colored PSD top strip
      const psdStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, len - 1.2), lineMat);
      psdStrip.position.set(side - Math.sign(side) * (platW * 0.46), platY + 2.38, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(platW + 0.8, 0.34, len + 0.8), pbrMat(0xedf2f7, 0.42, 0.32));
      roof.position.set(side, platY + 3.45, 0);
      const band = new THREE.Mesh(new THREE.BoxGeometry(platW + 1.0, 0.36, len + 0.9), lineMat);
      band.position.set(side, platY + 3.12, 0);
      g.add(deck, edge, psd, psdStrip, roof, band);

      // Iconic "10 / 정지 / STOP" stop marker board hanging at head of platform!
      if (this._stopMarkerTex) {
        const stopBoard = new THREE.Mesh(
          new THREE.PlaneGeometry(0.92, 1.15),
          new THREE.MeshBasicMaterial({ map: this._stopMarkerTex, side: THREE.DoubleSide })
        );
        stopBoard.position.set(side - Math.sign(side) * (platW * 0.34), platY + 2.55, side > 0 ? len * 0.42 : -len * 0.42);
        g.add(stopBoard);
      }

      // Slim glass + steel elevator/stair core shifted outside roadway lanes (±8.4u) with skybridge access!
      const coreSide = Math.sign(side) * 8.4;
      const coreGlass = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, platY + 0.5, 2.8),
        pbrMat(0xbae6fd, 0.14, 0.25, { transparent: true, opacity: 0.42 })
      );
      coreGlass.position.set(coreSide, platY * 0.5 + 0.1, 0);
      const coreFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 3.0), pbrMat(0x334155, 0.45, 0.65));
      coreFrame.position.set(coreSide, platY + 0.4, 0);
      const coreBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 3.2), pbrMat(0x64748b, 0.82, 0.12));
      coreBase.position.set(coreSide, 0.05, 0);
      const skySpan = Math.abs(coreSide - side) + 0.6;
      const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(skySpan, 0.45, 2.6), concrete);
      skyBridge.position.set((coreSide + side) * 0.5, platY - 0.12, 0);
      const skyRail = new THREE.Mesh(new THREE.BoxGeometry(skySpan, 1.15, 2.68), glassMat);
      skyRail.position.set((coreSide + side) * 0.5, platY + 0.68, 0);
      g.add(coreGlass, coreFrame, coreBase, skyBridge, skyRail);
    }

    // Authentic Seoul Metro White-and-Green Station Roundel Signboard (← 이전역 | (214) 강변 | 다음역 →)
    const signTex = createMetroStationBoardTexture(lineDef, stn, prevStn, nextStn);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.1), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(offsetX + 0.2, platY + 4.95, 0);
    g.add(sign);

    this._registerStationPicking(g, lineDef, stn, { w: 12, h: platY + 6, d: len, y: (platY + 4) * 0.5 });
    root.add(g);
  }

  _buildSurfaceStationPlatform(root, lineDef, stn) {
    const g = new THREE.Group();
    g.position.set(stn.x, stn.trackY, stn.z);
    g.rotation.y = stn.yaw;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.66, 22), pbrMat(0xa3aab0, 0.85, 0.06));
    deck.position.set(2.45, 0.07, 0);
    deck.receiveShadow = true;
    const tactile = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 21.5), pbrMat(0xe9b940, 0.77, 0.03));
    tactile.position.set(1.43, 0.414, 0);
    g.add(deck, tactile);
    root.add(g);
    this._addStationSpot(lineDef, stn);
  }

  /**
   * Authentic Street-Level Seoul Metro Underground Entrance Canopy (curved glass roof + glowing line badge)!
   */
  _buildUndergroundEntranceCanopy(root, lineDef, stn) {
    // Inside HD districts where real OSM subway exits already exist, register the boarding prompt without placing a duplicate synthetic canopy on roads
    if (isInsideAnyHDDistrict(stn.x, stn.z, 2)) {
      this._addStationSpot(lineDef, stn);
      return;
    }

    const rx = stn.trackRightX || 1;
    const rz = stn.trackRightZ || 0;
    const offsets = [10.6, -10.6, 15.5, -15.5, 20.5, -20.5];
    let sideX = null;
    let sideZ = null;
    for (const off of offsets) {
      const cx = stn.x + rx * off;
      const cz = stn.z + rz * off;
      if (sampleSeoulRiverCarve(cx, cz) < -0.05) continue;
      if (getClearanceToSeoulRoads(cx, cz) < 5.2) continue;
      sideX = cx;
      sideZ = cz;
      break;
    }
    if (sideX === null || sideZ === null) {
      this._addStationSpot(lineDef, stn);
      return;
    }

    const g = new THREE.Group();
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

    this._registerStationPicking(g, lineDef, stn, { w: 4.4, h: 4.8, d: 6.4, y: 2.2 });
    root.add(g);
  }

  _registerStationPicking(g, lineDef, stn, box) {
    // Use a single zero-draw-call hitbox so _mergeStaticSubwayMeshes merges all static station parts across Seoul.
    const hitBox = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), this._pickHitboxMat);
    hitBox.position.set(0, box.y, 0);
    hitBox.userData = { pickKind: "subway", id: lineDef.id, stationId: stn.id, name: `${lineDef.lineNo} ${stn.name}` };
    g.add(hitBox);
    this.pickables.push(hitBox);
    this._addStationSpot(lineDef, stn);
  }

  _addStationSpot(lineDef, stn) {
    const x = stn.exitX ?? stn.x;
    const z = stn.exitZ ?? stn.z;
    this.interactiveSpots.push({
      kind: "subway",
      id: lineDef.id,
      stationId: stn.id,
      stationCode: stn.exitX !== undefined ? stn.code : null,
      label: `${lineDef.lineNo} ${stn.name} 전철 탑승`,
      pos: new THREE.Vector3(x, this._groundY(x, z), z),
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
    const isPlayerDriven = this.activeLineId === lineId && trainIndex === 0;
    const ctrl = this.playerCtrl;

    const nextStn = tr.nextStation || this._getNextStation(inst, tr.s, tr.dir);
    const distU = this._signedDistToStationU(inst, tr, nextStn);
    const distM = distU * SUBWAY_M_PER_UNIT;
    const signedErrorM = -distM; // negative = short (전), positive = past (초과)
    const { zoneName, speedLimitKmh } = resolveTrackZone(f, nextStn, distM, lineId);
    const kmh = isPlayerDriven
      ? Math.round(ctrl.speedKmh)
      : (tr.dwellTimer > 0 ? 0 : Math.round(tr.speed * 2.2 * inst.boostFactor));

    const nextMeta = getStationMeta(nextStn);
    const curMeta = getStationMeta(tr.currentStation || nextStn);
    const activeStation = isPlayerDriven && ctrl.dockedPhase !== "running" && tr.currentStation ? tr.currentStation : nextStn;
    const activeMeta = getStationMeta(activeStation);
    const routeWindow = buildRouteStripWindow(inst.stationStops, nextStn, tr.dir, inst.closed, 5);
    const segTotal = Math.max(80, ctrl.segmentTotalM || 1000);
    const progress01 = Math.max(0, Math.min(1, 1 - Math.max(0, distM) / segTotal));
    routeWindow.progress01 = progress01;

    const directionLabel = inst.closed
      ? (tr.dir >= 0 ? "내선순환" : "외선순환")
      : (tr.dir >= 0 ? "상행" : "하행");
    const distanceDisplay = isPlayerDriven && ctrl.dockedPhase !== "running" && ctrl.lastDockingSummary
      ? formatDistancePrecision(ctrl.lastDockingSummary.errorCm / 100)
      : formatDistancePrecision(Math.abs(distM) < 10 ? signedErrorM : distM);

    const deltaSec = Math.round((ctrl.scheduledArrivalSec || 0) - (ctrl.simClockSec || 0));
    const avgScore = ctrl.records.length
      ? Math.round(ctrl.totalPoints / ctrl.records.length)
      : 0;
    const segLabel = isPlayerDriven
      ? (ctrl.dockedPhase !== "running" ? `정차 · ${activeStation?.name || ""}` : zoneName)
      : (tr.dwellTimer > 0 ? `정차 · ${tr.currentStation?.name || "역"}` : zoneName);

    return {
      position: pos,
      tangent: tan,
      up: f.up,
      right: tr.dir >= 0 ? f.right : f.right.clone().negate(),
      speedKmh: kmh,
      altitudeM: Number(pos.y.toFixed(1)),
      vertG: 1.0,
      latG: 0.04,
      segment: segLabel,
      coasterName: `${inst.def.lineNo} · ${activeStation?.name || inst.def.name}`,
      underground: pos.y < -0.5,
      lineId: inst.def.id,
      lineNo: inst.def.lineNo,
      lineColor: inst.def.color,
      dir: tr.dir,
      directionLabel,
      nextStation: nextStn ? { ...nextStn, meta: nextMeta } : null,
      currentStation: tr.currentStation ? { ...tr.currentStation, meta: curMeta } : null,
      activeStation: activeStation ? { ...activeStation, meta: activeMeta } : null,
      distM,
      signedErrorM,
      distanceDisplay,
      speedLimitKmh,
      zoneName,
      notch: ctrl.notch,
      notchLabel: NOTCH_LABELS[String(ctrl.notch)] || "N",
      autoPilot: ctrl.autoPilot,
      stopAssist: ctrl.stopAssist,
      speedMult: ctrl.speedMult,
      wiperOn: ctrl.wiperOn,
      ttsEnabled: ctrl.ttsEnabled,
      comfort: Math.round(ctrl.comfort),
      comfortReason: ctrl.comfortReason,
      doorsOpen: ctrl.doorsOpen,
      doorTargetOpen: ctrl.doorTargetOpen,
      doorProgress: ctrl.doorProgress,
      dockedPhase: ctrl.dockedPhase,
      doorSide: activeMeta.doorSide || "right",
      simClockText: formatClockHMS(ctrl.simClockSec),
      scheduledText: formatClockHMS(ctrl.scheduledArrivalSec),
      scheduleDelta: formatScheduleDelta(deltaSec),
      routeWindow,
      lastDockingSummary: ctrl.lastDockingSummary,
      records: ctrl.records,
      totalPoints: ctrl.totalPoints,
      avgScore,
      streak: ctrl.streak,
      bestStreak: ctrl.bestStreak,
      isPlayerDriven,
    };
  }

  update(dt, isNight, ridingSeat = null, { cameraMode = "ride_pov", isRaining = false, cameraPos = null } = {}) {
    const stepDt = Math.min(dt, 0.05);
    const camX = cameraPos ? cameraPos.x : NaN;
    const camZ = cameraPos ? cameraPos.z : NaN;
    const hasCam = Number.isFinite(camX) && Number.isFinite(camZ);
    const trainCullSq = 680 * 680;
    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.25 : 0.04;
      for (const m of this.nightLights) m.emissiveIntensity = inten;
    }

    const lookTarget = this._tmpLookTarget;
    for (const inst of this.instances.values()) {
      const len = inst.totalLength;
      const baseCruise = inst.def.cruiseSpeed || 40;

      for (let ti = 0; ti < inst.trains.length; ti++) {
        const tr = inst.trains[ti];
        const isPlayerTrain = this.activeLineId === inst.def.id && ti === 0;

        if (isPlayerTrain) {
          const ctrl = this.playerCtrl;
          const nextStn = this._getNextStation(inst, tr.s, tr.dir);
          tr.nextStation = nextStn;
          const fNow = this._sampleFrameAtS(inst, tr.s);
          const distU = this._signedDistToStationU(inst, tr, nextStn);
          const { speedLimitKmh } = resolveTrackZone(fNow, nextStn, distU * SUBWAY_M_PER_UNIT, inst.def.id);

          const simRes = stepPlayerTrainKinematics(
            ctrl,
            {
              distToNextU: distU,
              speedLimitKmh,
              nextStation: nextStn,
              closed: inst.closed,
              isRaining,
            },
            stepDt
          );

          tr.speed = ctrl.speedKmh * 0.45;
          if (simRes.deltaSUnits > 0) {
            tr.s += tr.dir * simRes.deltaSUnits * inst.boostFactor;
            if (inst.closed) {
              tr.s = ((tr.s % len) + len) % len;
            } else if (tr.s >= len - 3) {
              tr.s = len - 3;
              tr.dir = -1;
              ctrl.speedKmh = 0;
            } else if (tr.s <= 3) {
              tr.s = 3;
              tr.dir = 1;
              ctrl.speedKmh = 0;
            }
          }

          for (const ev of simRes.events) {
            if (ev.type === "docked") {
              tr.currentStation = ev.station;
              if (this.onStationAnnounce && ev.station) {
                this.onStationAnnounce(inst.def.id, inst.def.lineNo, ev.station, ev.record);
              }
            } else if (ev.type === "departed") {
              // Advance target schedule to the new next station
              const nudgeS = tr.s + tr.dir * 3.5;
              tr.s = inst.closed ? ((nudgeS % len) + len) % len : Math.max(3, Math.min(len - 3, nudgeS));
              this._syncScheduleForNextStation(inst, tr);
            }
            this.onSubwayEvent?.(inst.def.id, inst.def.lineNo, ev);
          }
        } else if (tr.dwellTimer > 0) {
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
        const insideLeadCab = isPlayerTrain && (cameraMode === "ride_pov" || cameraMode === "ride_windshield" || cameraMode === "ride_cabin");
        for (let ci = 0; ci < tr.cars.length; ci++) {
          const car = tr.cars[ci];
          const f = this._sampleFrameAtS(inst, tr.s + car.offsetS);
          const isSubmerged = f.pos.y < -1.0;
          const wx = f.pos.x + f.right.x * tr.trackOffset;
          const wz = f.pos.z + f.right.z * tr.trackOffset;
          const inRange = !hasCam || isPlayerTrain || ((wx - camX) * (wx - camX) + (wz - camZ) * (wz - camZ) <= trainCullSq);
          car.mesh.visible = inRange && (!isSubmerged || ridingUnderground) && !(insideLeadCab && ci === 0);
          if (!car.mesh.visible) continue;
          car.mesh.position.set(wx, f.pos.y + 0.14, wz);
          this._tmpTan.copy(f.tangent);
          if (tr.dir < 0) this._tmpTan.negate();
          lookTarget.set(wx + this._tmpTan.x, f.pos.y + 0.14 + this._tmpTan.y, wz + this._tmpTan.z);
          car.mesh.up.copy(f.up);
          car.mesh.lookAt(lookTarget);
        }
      }
    }

    // Position 3D Underground Tunnel Sleeve, 3D Driver Cab Cockpit, and 3D Passenger Cabin!
    const liveSeat = this.activeLineId ? this.getSeatState(this.activeLineId, 0, 0) : ridingSeat;
    if (this._tunnelSleeve) {
      if (liveSeat && liveSeat.underground && cameraMode !== "ride_cabin") {
        this._tunnelSleeve.visible = true;
        this._tunnelSleeve.position.copy(liveSeat.position);
        lookTarget.copy(liveSeat.position).add(liveSeat.tangent);
        this._tunnelSleeve.lookAt(lookTarget);
      } else {
        this._tunnelSleeve.visible = false;
      }
    }

    const showCab = Boolean(this.activeLineId && liveSeat && (cameraMode === "ride_pov" || cameraMode === "ride_windshield"));
    if (this._cabRig?.root) {
      this._cabRig.root.visible = showCab;
      if (showCab) {
        const railVibY = Math.sin(this.playerCtrl.simClockSec * 22) * Math.min(0.012, (liveSeat.speedKmh || 0) * 0.00018);
        this._cabRig.root.position.copy(liveSeat.position);
        this._cabRig.root.position.y += 0.22 + railVibY;
        lookTarget.copy(this._cabRig.root.position).add(liveSeat.tangent);
        this._cabRig.root.up.copy(liveSeat.up || WORLD_UP);
        this._cabRig.root.lookAt(lookTarget);
        // Animate windshield wiper smoothly from parked lower-left (+0.62) across windshield (-0.52)
        const wipeActive = this.playerCtrl.wiperOn || isRaining;
        const targetAngle = wipeActive ? 0.62 - Math.abs(Math.sin(this.playerCtrl.wiperPhase)) * 1.14 : 0.62;
        this._cabRig.wiperPivot.rotation.z += (targetAngle - this._cabRig.wiperPivot.rotation.z) * Math.min(1, stepDt * 12);

        this._cabCanvasTimer += stepDt;
        if (this._cabCanvasTimer >= 0.12) {
          this._cabCanvasTimer = 0;
          this._redrawCabConsole(liveSeat);
        }
      }
    }

    const showCabin = Boolean(this.activeLineId && liveSeat && cameraMode === "ride_cabin");
    if (this._cabinRig?.root) {
      this._cabinRig.root.visible = showCabin;
      if (showCabin) {
        this._cabinRig.root.position.copy(liveSeat.position);
        this._cabinRig.root.position.y += 0.20;
        const doorSign = liveSeat.doorSide === "left" ? -1 : 1;
        // Align cabin +X to point toward platform door side (+right when doorSign > 0 requires +Z = -fwd)
        const baseFwd = doorSign > 0 ? liveSeat.tangent.clone().negate() : liveSeat.tangent;
        lookTarget.copy(this._cabinRig.root.position).add(baseFwd);
        this._cabinRig.root.up.copy(WORLD_UP);
        this._cabinRig.root.lookAt(lookTarget);

        const openShift = (liveSeat.doorProgress || 0) * 0.64;
        this._cabinRig.leftDoor.position.z = -0.34 - openShift;
        this._cabinRig.rightDoor.position.z = 0.34 + openShift;

        const atStation = liveSeat.dockedPhase !== "running" || Math.abs(liveSeat.distM || 999) < 42;
        this._cabinRig.platformGroup.visible = atStation;
        this._redrawCabinSignage(liveSeat);
      }
    }
  }

  dispose() {
    this._clear();
    this._carShellGeo?.dispose();
    this._glassMatElev?.dispose();
    this._glassMatCanopy?.dispose();
    this._pickHitboxMat?.dispose();
    this._stopMarkerTex?.dispose();
    this._cabRig?.tex?.dispose();
    this._cabinRig?.routeTex?.dispose();
    this._cabinRig?.psdTex?.dispose();
    this.scene.remove(this.group);
  }
}
