import * as THREE from "three";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { createPixelSignTexture } from "./PixelArt3D.js";
import { SEOUL_SUBWAY_LINES, getClearanceToSeoulRoads } from "./SeoulMapData.js";

const _pbrSubwayMats = new Map();
function pbrMat(color, roughness = 0.65, metalness = 0.25) {
  const k = `${color}|${roughness}|${metalness}`;
  if (_pbrSubwayMats.has(k)) return _pbrSubwayMats.get(k);
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  m.userData.isSharedPool = true;
  _pbrSubwayMats.set(k, m);
  return m;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Pure deterministic spline sampler for Seoul Subway Lines (tested in unit tests).
 */
export function buildSubwayTrackSamples(lineDef, sampleCount = 260) {
  const pts = (lineDef?.trackPoints || []).map((p) => new THREE.Vector3(p.x, Math.max(6.8, (p.y || 5.5) + 1.8), p.z));
  if (pts.length < 4) return null;

  const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal", 0.35);
  const totalLength = curve.getLength();
  const frames = [];
  const stationStops = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, WORLD_UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    frames.push({ u, s: u * totalLength, pos, tangent, right, up });
  }

  // Locate closest arc-length s for each station along the line
  for (const stn of lineDef.stations || []) {
    let bestS = 0;
    let bestDist = Infinity;
    for (const f of frames) {
      const d = Math.hypot(f.pos.x - stn.x, f.pos.z - stn.z);
      if (d < bestDist) {
        bestDist = d;
        bestS = f.s;
      }
    }
    stationStops.push({ ...stn, s: bestS });
  }
  stationStops.sort((a, b) => a.s - b.s);

  return { lineDef, curve, totalLength, frames, stationStops };
}

/**
 * Rideable Seoul Subway Engine — Line 1 (남색 · 한강철교 지상철) & Line 5 (보라색 · 여의도·광화문·종로3가)
 * Implements the same rideable seat interface (getSeatState, setRideBoost, getStationPosition, instances)
 * so players can walk into any station or click the HUD/Minimap to board 4-car pixel-3D Seoul trains!
 */
export class SeoulSubwayEngine {
  constructor(scene, terrainEngine, { onStationAnnounce = null } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onStationAnnounce = onStationAnnounce;

    this.group = new THREE.Group();
    this.group.name = "SeoulPixel3D_Subway";
    this.scene.add(this.group);

    this.instances = new Map(); // lineId -> runtime
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
    this._lastNight = null;

    this.syncAll(SEOUL_SUBWAY_LINES);
  }

  _groundY(x, z) {
    return this.terrain ? Math.max(this.terrain.waterLevel + 0.1, this.terrain.getHeightAt(x, z)) : 0;
  }

  syncAll(lines = SEOUL_SUBWAY_LINES) {
    this._clear();
    for (const lineDef of lines || []) {
      this._buildLine(lineDef);
    }
    this._lastNight = null;
  }

  _clear() {
    while (this.group.children.length > 0) {
      const ch = this.group.children.pop();
      safeDisposeObjectTree(ch);
    }
    this.instances.clear();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
  }

  getPrimaryCoasterId() {
    return "subway-line-5";
  }

  setRideBoost(lineId, factor = 1.0) {
    const inst = this.instances.get(lineId);
    if (inst) inst.boostFactor = Math.max(1.0, Math.min(2.2, Number(factor) || 1.0));
  }

  getStationPosition(lineId) {
    const inst = this.instances.get(lineId);
    if (!inst) return new THREE.Vector3(16, 1, 132);
    const t0 = inst.trains[0];
    const stn = this._getNearestStation(inst, t0?.s || 0);
    const sx = stn?.x ?? 16;
    const sz = stn?.z ?? 132;
    return new THREE.Vector3(sx + 5.2, this._groundY(sx + 5.2, sz + 3.2), sz + 3.2);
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
          x: f.pos.x,
          z: f.pos.z,
          stationName: tr.currentStation?.name || "",
        });
      }
    }
    return list;
  }

  _buildLine(lineDef) {
    const sampled = buildSubwayTrackSamples(lineDef, 320);
    if (!sampled) return;

    const root = new THREE.Group();
    root.name = `Subway_${lineDef.id}`;
    this.group.add(root);

    this._buildViaductAndRails(root, sampled);
    if (lineDef.id === "subway-line-1") {
      this._buildHangangRailTruss(root);
    }
    for (const stn of sampled.stationStops) {
      this._buildStationPlatform(root, lineDef, stn);
    }

    const trains = [];
    const count = lineDef.trainCount || 2;
    for (let ti = 0; ti < count; ti++) {
      const cars = [];
      const carCount = lineDef.carsPerTrain || 4;
      for (let ci = 0; ci < carCount; ci++) {
        const carMesh = this._createSubwayCarMesh(lineDef, ci === 0, ci === carCount - 1);
        root.add(carMesh);
        cars.push({ mesh: carMesh, offsetS: -ci * 4.9 });
      }
      const startS = (ti / count) * sampled.totalLength;
      trains.push({
        cars,
        s: startS,
        speed: lineDef.cruiseSpeed || 22,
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
      lastAnnouncedKey: "",
    });
  }

  _buildViaductAndRails(root, sampled) {
    const { frames, lineDef } = sampled;
    const deckMat = pbrMat(0x6e7682, 0.86, 0.06);
    const trimMat = pbrMat(lineDef.color, 0.42, 0.48);
    const railMat = pbrMat(0x3a4350, 0.32, 0.82);
    const pierMat = pbrMat(0x636b76, 0.88, 0.04);

    const n = frames.length;
    const deckGeo = new THREE.BoxGeometry(3.4, 0.62, 1);
    const railGeo = new THREE.BoxGeometry(0.16, 0.18, 1);
    const sleeperGeo = new THREE.BoxGeometry(2.6, 0.14, 0.42);
    const pierGeo = new THREE.BoxGeometry(1.1, 1, 1.1);

    const deckInst = new THREE.InstancedMesh(deckGeo, deckMat, n);
    const railLInst = new THREE.InstancedMesh(railGeo, railMat, n);
    const railRInst = new THREE.InstancedMesh(railGeo, railMat, n);
    // Refined slim metallic line-color safety rail instead of bright thick plastic band!
    const trimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.48, 0.10, 1), trimMat, n);

    const dummy = new THREE.Object3D();
    const lookPos = new THREE.Vector3();
    const pierPositions = [];

    for (let i = 0; i < n; i++) {
      const f = frames[i];
      const next = frames[(i + 1) % n];
      const segLen = Math.max(0.5, f.pos.distanceTo(next.pos)) + 0.22;
      const mid = f.pos.clone().add(next.pos).multiplyScalar(0.5);
      lookPos.copy(next.pos);

      dummy.position.set(mid.x, mid.y - 0.35, mid.z);
      dummy.lookAt(lookPos.x, lookPos.y - 0.35, lookPos.z);
      dummy.scale.set(1, 1, segLen);
      dummy.updateMatrix();
      deckInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mid.x, mid.y - 0.12, mid.z);
      dummy.updateMatrix();
      trimInst.setMatrixAt(i, dummy.matrix);

      for (const [sign, inst] of [[-0.85, railLInst], [0.85, railRInst]]) {
        dummy.position.set(mid.x + f.right.x * sign, mid.y + 0.02, mid.z + f.right.z * sign);
        dummy.lookAt(lookPos.x + f.right.x * sign, lookPos.y + 0.02, lookPos.z + f.right.z * sign);
        dummy.scale.set(1, 1, segLen);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }

      if (i % 7 === 0 && getClearanceToSeoulRoads(f.pos.x, f.pos.z) >= 0.8) {
        pierPositions.push(f.pos);
      }
    }

    deckInst.instanceMatrix.needsUpdate = true;
    railLInst.instanceMatrix.needsUpdate = true;
    railRInst.instanceMatrix.needsUpdate = true;
    trimInst.instanceMatrix.needsUpdate = true;
    root.add(deckInst, railLInst, railRInst, trimInst);

    // Concrete viaduct piers grounded down into terrain/riverbed
    const pierInst = new THREE.InstancedMesh(pierGeo, pierMat, pierPositions.length);
    for (let i = 0; i < pierPositions.length; i++) {
      const p = pierPositions[i];
      const baseY = this.terrain ? this.terrain.getHeightAt(p.x, p.z) - 2.0 : -3.0;
      const h = Math.max(1.5, p.y - 0.5 - baseY);
      dummy.position.set(p.x, baseY + h * 0.5, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      pierInst.setMatrixAt(i, dummy.matrix);
    }
    pierInst.instanceMatrix.needsUpdate = true;
    root.add(pierInst);

    // Occasional pixel sleepers for texture richness
    const sleepCount = Math.floor(n / 2);
    const sleepInst = new THREE.InstancedMesh(sleeperGeo, pbrMat(0x4b5563, 0.88, 0.06), sleepCount);
    for (let i = 0; i < sleepCount; i++) {
      const f = frames[i * 2];
      const next = frames[(i * 2 + 1) % n];
      dummy.position.set(f.pos.x, f.pos.y - 0.05, f.pos.z);
      dummy.lookAt(next.pos.x, next.pos.y - 0.05, next.pos.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepInst.setMatrixAt(i, dummy.matrix);
    }
    sleepInst.instanceMatrix.needsUpdate = true;
    root.add(sleepInst);
  }

  /**
   * Iconic Han River Steel Truss Railway Bridge (한강철교) spanning x=+184, z=+6..+114 (960m scale)!
   */
  _buildHangangRailTruss(root) {
    const steelMat = pbrMat(0x28548a, 0.38, 0.78);
    const trussG = new THREE.Group();
    const x = 184;
    const y = 7.8;
    for (let z = 12; z <= 108; z += 16) {
      for (const sx of [-2.8, 2.8]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.55), steelMat);
        post.position.set(x + sx, y + 3.1, z);
        trussG.add(post);
      }
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.55, 0.55), steelMat);
      topBar.position.set(x, y + 6.0, z);
      trussG.add(topBar);
    }
    for (const sx of [-2.8, 2.8]) {
      const longTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 100), steelMat);
      longTop.position.set(x + sx, y + 6.0, 60);
      trussG.add(longTop);
    }
    const signTex = createPixelSignTexture("한강철교 · 1호선", "HANGANG RAILWAY BRIDGE", {
      bg: "#0f172a", border: "#3b82f6", fg: "#ffffff", subFg: "#fde047",
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.6), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(x, y + 7.6, 60);
    sign.rotation.y = Math.PI * 0.5;
    trussG.add(sign);
    root.add(trussG);
  }

  _buildStationPlatform(root, lineDef, stn) {
    const g = new THREE.Group();
    const gy = this._groundY(stn.x, stn.z);
    g.position.set(stn.x, gy, stn.z);

    const elevatedY = Math.max(6.8, (stn.y || 5.5) + 1.8);
    const platY = Math.max(2.4, elevatedY - gy - 0.15);
    const concrete = pbrMat(0xd4dae2, 0.82, 0.05);
    const lineMat = pbrMat(lineDef.color, 0.35, 0.52);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xcbe8ff, roughness: 0.08, metalness: 0.12, transparent: true, opacity: 0.48 });

    // Side platform deck + canopy beside the track (high clearance so cars zoom right beneath!)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 3.8), concrete);
    deck.position.set(0, platY, 3.8);
    deck.receiveShadow = true;
    g.add(deck);

    // Support columns only if off asphalt roadway
    if (getClearanceToSeoulRoads(stn.x, stn.z + 3.8) >= 0.5) {
      for (const sx of [-4.2, 4.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, platY + 1.5, 2.4), pbrMat(0x6c7582, 0.85, 0.06));
        col.position.set(sx, (platY - 1.5) * 0.5, 3.8);
        g.add(col);
      }
    }

    // Screen doors (PSD)
    const psd = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.1, 0.16), glassMat);
    psd.position.set(0, platY + 1.4, 2.1);
    g.add(psd);

    // Station Canopy Roof with official Seoul Metro Line color band
    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.42, 4.6), pbrMat(0xeef2f6, 0.45, 0.35));
    roof.position.set(0, platY + 3.6, 3.8);
    const band = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.38, 4.75), lineMat);
    band.position.set(0, platY + 3.25, 3.8);
    g.add(roof, band);

    // Crisp Station Signboard (역명판)
    const signTex = createPixelSignTexture(`${stn.code} ${stn.name}`, `SEOUL METRO ${lineDef.lineNo} · 클릭 탑승`, {
      bg: "#0f172a", border: lineDef.color, fg: "#ffffff", subFg: "#fde047", width: 208, height: 60,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.0), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(0, platY + 4.7, 3.8);
    g.add(sign);

    // Ground-level Entrance Kiosk Sign (출구 폴)
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.2, 0.32), pbrMat(0x1e293b, 0.35, 0.8));
    pole.position.set(4.8, 2.1, 6.2);
    const exitTex = createPixelSignTexture(`${lineDef.lineNo} ${stn.name}`, "SUBWAY BOARDING", {
      bg: "#0f172a", border: lineDef.color, fg: "#ffffff", subFg: "#93c5fd", width: 176, height: 52,
    });
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.3), new THREE.MeshBasicMaterial({ map: exitTex, side: THREE.DoubleSide }));
    exitSign.position.set(4.8, 4.2, 6.2);
    g.add(pole, exitSign);

    g.traverse((obj) => {
      if (obj.isMesh && !obj.userData.isToonOutline) {
        obj.userData = { pickKind: "subway", id: lineDef.id, stationId: stn.id, name: `${lineDef.lineNo} ${stn.name}` };
        this.pickables.push(obj);
      }
    });

    this.interactiveSpots.push({
      kind: "subway",
      id: lineDef.id,
      stationId: stn.id,
      label: `${lineDef.lineNo} ${stn.name} 전철 탑승`,
      pos: new THREE.Vector3(stn.x, gy, stn.z + 4.5),
      radius: 13.5,
    });
    root.add(g);
  }

  _createSubwayCarMesh(lineDef, isLead, isTail) {
    const g = new THREE.Group();
    const silver = pbrMat(0xdbe3ec, 0.24, 0.78);
    const band = pbrMat(lineDef.color, 0.32, 0.45);
    const accent = pbrMat(lineDef.accentHex || lineDef.color, 0.32, 0.45);
    const roof = pbrMat(0x7c8694, 0.48, 0.55);
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xffd57a,
      emissiveIntensity: 0.38,
      roughness: 0.10,
      metalness: 0.85,
    });
    this.nightLights.push(winMat);

    // Sleek Brushed-Stainless PBR Seoul Metro car body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.45, 4.5), silver);
    body.position.y = 1.45;
    body.receiveShadow = true;
    g.add(body);

    // Line-colored horizontal livery stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.40, 0.46, 4.54), band);
    stripe.position.y = 1.1;
    g.add(stripe);

    const upperStripe = new THREE.Mesh(new THREE.BoxGeometry(2.40, 0.22, 4.54), accent);
    upperStripe.position.y = 2.48;
    g.add(upperStripe);

    // Side reflective glass windows with warm interior lighting
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.86, 3.68), winMat);
    sideWin.position.y = 1.82;
    g.add(sideWin);

    // Rooftop AC units
    for (const az of [-1.1, 1.1]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 1.2), roof);
      ac.position.set(0, 2.82, az);
      g.add(ac);
    }

    if (isLead || isTail) {
      const fz = isLead ? 2.28 : -2.28;
      const cabWin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.9, 0.08), pbrMat(0x0f172a, 0.08, 0.9));
      cabWin.position.set(0, 1.85, fz);
      g.add(cabWin);
      const headMat = new THREE.MeshBasicMaterial({ color: isLead ? 0xfef9c3 : 0xef4444 });
      for (const hx of [-0.68, 0.68]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.1), headMat);
        hl.position.set(hx, 0.92, fz);
        g.add(hl);
      }
      if (isLead) {
        const ledTex = createPixelSignTexture(lineDef.lineNo, "SEOUL METRO", {
          bg: "#090d16", border: lineDef.color, fg: "#fde047", subFg: "#ffffff", width: 112, height: 36,
        });
        const led = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.48), new THREE.MeshBasicMaterial({ map: ledTex }));
        led.position.set(0, 2.42, fz + 0.04);
        g.add(led);
      }
    }
    return g;
  }

  _sampleFrameAtS(inst, s) {
    const len = inst.totalLength;
    const wrapped = ((s % len) + len) % len;
    const n = inst.frames.length;
    const exact = (wrapped / len) * n;
    const i0 = Math.floor(exact) % n;
    const i1 = (i0 + 1) % n;
    const frac = exact - Math.floor(exact);
    const f0 = inst.frames[i0];
    const f1 = inst.frames[i1];
    return {
      pos: f0.pos.clone().lerp(f1.pos, frac),
      tangent: f0.tangent.clone().lerp(f1.tangent, frac).normalize(),
      up: f0.up.clone().lerp(f1.up, frac).normalize(),
    };
  }

  _getNearestStation(inst, s) {
    let best = inst.stationStops[0] || null;
    let bestDist = Infinity;
    const len = inst.totalLength;
    for (const stn of inst.stationStops) {
      let d = Math.abs(stn.s - s);
      if (d > len * 0.5) d = len - d;
      if (d < bestDist) {
        bestDist = d;
        best = stn;
      }
    }
    return best;
  }

  _getNextStation(inst, s) {
    const stops = inst.stationStops;
    if (!stops.length) return null;
    for (const stn of stops) {
      if (stn.s > s + 2) return stn;
    }
    return stops[0];
  }

  getSeatState(lineId, trainIndex = 0, carIndex = 0) {
    const inst = this.instances.get(lineId);
    if (!inst || !inst.trains.length) return null;
    const tr = inst.trains[trainIndex % inst.trains.length];
    const car = tr.cars[carIndex % tr.cars.length];
    const f = this._sampleFrameAtS(inst, tr.s + car.offsetS);
    const pos = f.pos.clone().addScaledVector(f.up, 2.1);
    const kmh = tr.dwellTimer > 0 ? 0 : Math.round(tr.speed * 3.1 * inst.boostFactor);
    const segLabel = tr.dwellTimer > 0
      ? `정차 · ${tr.currentStation?.name || "역"}`
      : `다음역 · ${tr.nextStation?.name || "운행"}`;
    return {
      position: pos,
      tangent: f.tangent,
      up: f.up,
      speedKmh: kmh,
      altitudeM: Number(pos.y.toFixed(1)),
      vertG: 1.0,
      latG: 0.1,
      segment: segLabel,
      coasterName: `${inst.def.lineNo} · ${tr.nextStation?.name || inst.def.name}`,
    };
  }

  update(dt, isNight) {
    const stepDt = Math.min(dt, 0.05);

    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.2 : 0.38;
      for (const m of this.nightLights) m.emissiveIntensity = inten;
    }

    const lookTarget = new THREE.Vector3();
    for (const inst of this.instances.values()) {
      const len = inst.totalLength;
      const baseCruise = inst.def.cruiseSpeed || 22;

      for (let ti = 0; ti < inst.trains.length; ti++) {
        const tr = inst.trains[ti];
        if (tr.dwellTimer > 0) {
          tr.dwellTimer = Math.max(0, tr.dwellTimer - stepDt);
          tr.speed = 0;
        } else {
          // Check proximity to next station for smooth Seoul Metro deceleration & stop
          const nextStn = this._getNextStation(inst, tr.s);
          tr.nextStation = nextStn;
          let distToNext = nextStn ? nextStn.s - tr.s : 999;
          if (distToNext < 0) distToNext += len;

          if (nextStn && distToNext < 2.2 && tr.lastStoppedId !== nextStn.id) {
            tr.dwellTimer = 2.0;
            tr.lastStoppedId = nextStn.id;
            tr.currentStation = nextStn;
            tr.speed = 0;
            if (ti === 0 && this.onStationAnnounce) {
              this.onStationAnnounce(inst.def.id, inst.def.lineNo, nextStn);
            }
          } else {
            const targetSpd = distToNext < 16 ? Math.max(7, (distToNext / 16) * baseCruise) : baseCruise;
            tr.speed += (targetSpd - tr.speed) * Math.min(1, stepDt * 3.5);
            tr.s = (tr.s + tr.speed * inst.boostFactor * stepDt) % len;
            if (distToNext > 12) tr.lastStoppedId = null;
          }
        }

        for (const car of tr.cars) {
          const f = this._sampleFrameAtS(inst, tr.s + car.offsetS);
          car.mesh.position.copy(f.pos);
          lookTarget.copy(f.pos).add(f.tangent);
          car.mesh.up.copy(f.up);
          car.mesh.lookAt(lookTarget);
        }
      }
    }
  }

  dispose() {
    this._clear();
    this.scene.remove(this.group);
  }
}
