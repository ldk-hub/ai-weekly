import * as THREE from "three";
import { SEOUL_PATHS, getClearanceToSeoulRoads } from "./SeoulMapData.js";

/**
 * Seoul Street Flow & Synchronized Signal SSOT
 *
 * Single source of truth shared by:
 *   1. SeoulVehicleEngine.js (via `this.streetFlow?.vehicleSpeedCap(agent, nominalSpeed)`)
 *   2. SeoulPedestrianEngine.js (crosswalk wait/walk/hurry + occupancy yield reporting)
 *   3. SeoulUrbanBlocks.js (synchronized overhead cantilever signal LEDs & zebra crosswalk decals)
 *
 * Cycle (25.0s total, snappy readable transitions):
 *   0.0 -  9.0  ew_green      (EW vehicles GO, NS vehicles STOP, ped across NS road WALK/BLINK)
 *   9.0 - 11.0  ew_yellow     (EW amber transition; committed vehicles clear box)
 *  11.0 - 12.5  all_red_1     (all-red clearance buffer)
 *  12.5 - 21.5  ns_green      (NS vehicles GO, EW vehicles STOP, ped across EW road WALK/BLINK)
 *  21.5 - 23.5  ns_yellow     (NS amber transition; committed vehicles clear box)
 *  23.5 - 25.0  all_red_2     (all-red clearance buffer)
 */

export const SIGNAL_CYCLE_SEC = 25.0;
const PHASE_TABLE = [
  { name: "ew_green",  start: 0.0,  end: 9.0,  ew: "green",  ns: "red",    pedAcrossNs: "walk",  pedAcrossEw: "wait" },
  { name: "ew_yellow", start: 9.0,  end: 11.0, ew: "yellow", ns: "red",    pedAcrossNs: "clear", pedAcrossEw: "wait" },
  { name: "all_red_1", start: 11.0, end: 12.5, ew: "red",    ns: "red",    pedAcrossNs: "wait",  pedAcrossEw: "wait" },
  { name: "ns_green",  start: 12.5, end: 21.5, ew: "red",    ns: "green",  pedAcrossNs: "wait",  pedAcrossEw: "walk" },
  { name: "ns_yellow", start: 21.5, end: 23.5, ew: "red",    ns: "yellow", pedAcrossNs: "wait",  pedAcrossEw: "clear" },
  { name: "all_red_2", start: 23.5, end: 25.0, ew: "red",    ns: "red",    pedAcrossNs: "wait",  pedAcrossEw: "wait" },
];

const PED_BLINK_LEAD_SEC = 2.5;
const VEHICLE_LOOKAHEAD_M = 28.0;
const COMFORT_DECEL = 11.5;
const YELLOW_DECEL = 12.5;
const STOP_EPS_M = 0.85;
const EXIT_MARGIN_M = 2.2;

// Real intersection hubs anchored directly to SEOUL_PATHS CatmullRomCurve3 geometry
const HUB_SPECS = [
  {
    id: "gangnam-station",
    name: "강남역 사거리",
    ewRoadId: "road-teheran",
    nsRoadId: "road-gangnamdaero",
    hintX: 487.0,
    hintZ: 623.3,
    // Starts green on Teheran-ro so player spawning at Gangnam faces an inviting green light
    cycleOffset: 0.0,
  },
  {
    id: "coex-samseong",
    name: "삼성역 COEX 사거리",
    ewRoadId: "road-teheran",
    nsRoadId: "road-yeongdongdaero",
    hintX: 1096.1,
    hintZ: 387.1,
    // Staggered offset creates a realistic green-wave progression down Teheran-ro
    cycleOffset: 10.5,
  },
  {
    id: "yeouido-station",
    name: "여의도역 사거리",
    ewRoadId: "road-uisadang",
    nsRoadId: "road-yeouidaero",
    hintX: -1337.1,
    hintZ: 96.2,
    cycleOffset: 13.0,
  },
];

function buildRoadCurve(roadId) {
  const road = SEOUL_PATHS.find((r) => r.id === roadId);
  if (!road || !Array.isArray(road.points) || road.points.length < 2) return null;
  const pts = road.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.3);
  const totalLen = curve.getLength();
  if (!(totalLen > 1)) return null;
  return { id: roadId, width: road.width || 10.6, curve, totalLen };
}

function findClosestIntersectionS(roadA, roadB, hintX, hintZ) {
  const sampleAround = (road, halfWindow = 140, step = 1.0) => {
    const out = [];
    const N = Math.max(20, Math.ceil(road.totalLen / 4));
    let bestS = road.totalLen * 0.5;
    let bestD = Infinity;
    for (let i = 0; i <= N; i++) {
      const u = Math.max(0.002, Math.min(0.998, i / N));
      const p = road.curve.getPointAt(u);
      const d = Math.hypot(p.x - hintX, p.z - hintZ);
      if (d < bestD) { bestD = d; bestS = u * road.totalLen; }
    }
    const s0 = Math.max(1, bestS - halfWindow);
    const s1 = Math.min(road.totalLen - 1, bestS + halfWindow);
    for (let s = s0; s <= s1; s += step) {
      const u = Math.max(0.002, Math.min(0.998, s / road.totalLen));
      const p = road.curve.getPointAt(u);
      const t = road.curve.getTangentAt(u).normalize();
      out.push({ s, x: p.x, z: p.z, tx: t.x, tz: t.z });
    }
    return out;
  };

  const aSamples = sampleAround(roadA, 120, 1.5);
  const bSamples = sampleAround(roadB, 120, 1.5);
  let best = null;
  let bestD = Infinity;
  for (const a of aSamples) {
    for (const b of bSamples) {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < bestD) { bestD = d; best = { a, b, gap: d }; }
    }
  }
  return best;
}

function sampleRoadFrame(road, s) {
  const clamped = Math.max(0.5, Math.min(road.totalLen - 0.5, s));
  const u = Math.max(0.002, Math.min(0.998, clamped / road.totalLen));
  const p = road.curve.getPointAt(u);
  const t = road.curve.getTangentAt(u).normalize();
  return { x: p.x, z: p.z, tx: t.x, tz: t.z, s: clamped };
}

function wrapDeltaS(targetS, currentS, dir, totalLen) {
  let d = (targetS - currentS) * dir;
  if (d < -totalLen * 0.5) d += totalLen;
  if (d > totalLen * 0.5) d -= totalLen;
  return d;
}

export function evaluateSignalPhase(cycleTimeSec) {
  const raw = Number.isFinite(cycleTimeSec) ? cycleTimeSec : 0;
  const t = ((raw % SIGNAL_CYCLE_SEC) + SIGNAL_CYCLE_SEC) % SIGNAL_CYCLE_SEC;
  let slot = PHASE_TABLE[0];
  for (let i = 0; i < PHASE_TABLE.length; i++) {
    if (t >= PHASE_TABLE[i].start && t < PHASE_TABLE[i].end) {
      slot = PHASE_TABLE[i];
      break;
    }
  }
  const elapsed = t - slot.start;
  const remaining = slot.end - t;
  const pedStateOf = (rawPed) => {
    if (rawPed === "walk") return remaining <= PED_BLINK_LEAD_SEC ? "blink" : "walk";
    return rawPed;
  };
  return {
    phase: slot.name,
    cycleTime: t,
    elapsed,
    remaining,
    ew: slot.ew,
    ns: slot.ns,
    pedAcrossNs: pedStateOf(slot.pedAcrossNs),
    pedAcrossEw: pedStateOf(slot.pedAcrossEw),
  };
}

function buildFlowTopology() {
  const roadCache = new Map();
  const getRoad = (id) => {
    if (!roadCache.has(id)) roadCache.set(id, buildRoadCurve(id));
    return roadCache.get(id);
  };

  const intersections = [];
  const crosswalks = [];
  const signalAnchors = [];
  const roadLegs = new Map(); // roadId -> Array<leg>

  const pushRoadLeg = (roadId, leg) => {
    let arr = roadLegs.get(roadId);
    if (!arr) { arr = []; roadLegs.set(roadId, arr); }
    arr.push(leg);
  };

  for (const spec of HUB_SPECS) {
    const ewRoad = getRoad(spec.ewRoadId);
    const nsRoad = getRoad(spec.nsRoadId);
    if (!ewRoad || !nsRoad) continue;
    const hit = findClosestIntersectionS(ewRoad, nsRoad, spec.hintX, spec.hintZ);
    if (!hit) continue;

    const cx = (hit.a.x + hit.b.x) * 0.5;
    const cz = (hit.a.z + hit.b.z) * 0.5;
    const sinAngle = Math.max(0.65, Math.abs(hit.a.tx * hit.b.tz - hit.a.tz * hit.b.tx));
    const boxHalfEW = (nsRoad.width * 0.5 + 1.4) / sinAngle;
    const boxHalfNS = (ewRoad.width * 0.5 + 1.4) / sinAngle;

    const ewCwOffset = boxHalfEW + 3.4;
    const ewStopOffset = ewCwOffset + 4.4;
    const nsCwOffset = boxHalfNS + 3.4;
    const nsStopOffset = nsCwOffset + 4.4;

    const nudgeToCurb = (px, pz, nx, nz, outX = 0, outZ = 0, minClearance = 1.25, maxSteps = 12) => {
      let x = px;
      let z = pz;
      for (let k = 0; k < maxSteps; k++) {
        if (getClearanceToSeoulRoads(x, z) >= minClearance) break;
        const cPerp = getClearanceToSeoulRoads(x + nx * 0.9, z + nz * 0.9);
        const cDiag = getClearanceToSeoulRoads(x + (nx * 0.7 + outX * 0.7) * 0.9, z + (nz * 0.7 + outZ * 0.7) * 0.9);
        const cOut = getClearanceToSeoulRoads(x + outX * 0.9, z + outZ * 0.9);
        if (cDiag >= cPerp && cDiag >= cOut) {
          x += (nx * 0.7 + outX * 0.7) * 0.9;
          z += (nz * 0.7 + outZ * 0.7) * 0.9;
        } else if (cOut > cPerp) {
          x += outX * 0.9;
          z += outZ * 0.9;
        } else {
          x += nx * 0.9;
          z += nz * 0.9;
        }
      }
      return [x, z];
    };

    const ixCrosswalkIds = [];
    const ix = {
      id: spec.id,
      name: spec.name,
      x: cx,
      z: cz,
      ewRoadId: spec.ewRoadId,
      nsRoadId: spec.nsRoadId,
      ewWidth: ewRoad.width,
      nsWidth: nsRoad.width,
      ewCenterS: hit.a.s,
      nsCenterS: hit.b.s,
      boxHalfEW,
      boxHalfNS,
      cycleOffset: spec.cycleOffset,
      crosswalkIds: ixCrosswalkIds,
      gap: Number(hit.gap.toFixed(2)),
    };

    const addAxisSide = (axis, road, centerS, cwOffset, stopOffset, sideSign) => {
      const cwS = centerS + sideSign * cwOffset;
      const stopS = centerS + sideSign * stopOffset;
      const exitS = centerS - sideSign * (cwOffset + 1.4);
      const cwFrame = sampleRoadFrame(road, cwS);
      const stopFrame = sampleRoadFrame(road, stopS);
      const dirIncoming = -sideSign; // vehicle moving toward intersection center from this side
      const perpX = -cwFrame.tz;
      const perpZ = cwFrame.tx;
      const halfSpan = road.width * 0.5 + 2.2;
      const cwId = `${spec.id}-cw-${axis}-${sideSign > 0 ? "p" : "n"}`;
      ixCrosswalkIds.push(cwId);

      // Crosswalk decal + pedestrian curb endpoints (pushed cleanly onto dry sidewalk outside both roads)
      const outTx = cwFrame.tx * sideSign;
      const outTz = cwFrame.tz * sideSign;
      const pA = nudgeToCurb(
        cwFrame.x - perpX * halfSpan,
        cwFrame.z - perpZ * halfSpan,
        -perpX,
        -perpZ,
        outTx,
        outTz,
        1.15,
        12
      );
      const pB = nudgeToCurb(
        cwFrame.x + perpX * halfSpan,
        cwFrame.z + perpZ * halfSpan,
        perpX,
        perpZ,
        outTx,
        outTz,
        1.15,
        12
      );
      const ry = Math.atan2(cwFrame.tx, cwFrame.tz);
      crosswalks.push({
        id: cwId,
        intersectionId: spec.id,
        name: spec.name,
        axis, // the road this crosswalk crosses ("ew" or "ns")
        roadId: road.id,
        x: cwFrame.x,
        z: cwFrame.z,
        tx: cwFrame.tx,
        tz: cwFrame.tz,
        px: perpX,
        pz: perpZ,
        ry,
        width: road.width + 0.8,
        depth: 4.4,
        halfSpan,
        points: [pA, pB],
        stopX: stopFrame.x,
        stopZ: stopFrame.z,
        sideSign,
      });

      // Vehicle approach leg for this side & direction
      pushRoadLeg(road.id, {
        intersectionId: spec.id,
        crosswalkId: cwId,
        axis,
        dir: dirIncoming,
        totalLen: road.totalLen,
        centerS,
        stopS,
        cwS,
        exitS,
      });

      // Overhead cantilever traffic signal pole positioned safely OUTSIDE the right curb
      // facing oncoming vehicles traveling in direction `dirIncoming`
      const inTx = cwFrame.tx * dirIncoming;
      const inTz = cwFrame.tz * dirIncoming;
      const rightX = -inTz;
      const rightZ = inTx;
      const curbDist = road.width * 0.5 + 2.2;
      const [poleX, poleZ] = nudgeToCurb(
        cwFrame.x - inTx * 2.2 + rightX * curbDist,
        cwFrame.z - inTz * 2.2 + rightZ * curbDist,
        rightX,
        rightZ,
        outTx,
        outTz,
        1.35,
        12
      );
      const actualPoleOffset = (poleX - cwFrame.x) * rightX + (poleZ - cwFrame.z) * rightZ;
      // Arm extends from right curb toward road centerline (local +X, left of oncoming heading)
      const armRy = Math.atan2(inTx, inTz);
      signalAnchors.push({
        id: `${spec.id}-sig-${axis}-${sideSign > 0 ? "p" : "n"}`,
        intersectionId: spec.id,
        crosswalkId: cwId,
        axis,
        x: poleX,
        z: poleZ,
        ry: armRy,
        armLen: Math.min(7.8, Math.max(5.0, actualPoleOffset * 0.78)),
        isHubControlled: true,
      });
    };

    // 4 approaches per intersection (2 on EW road, 2 on NS road)
    addAxisSide("ew", ewRoad, hit.a.s, ewCwOffset, ewStopOffset, -1);
    addAxisSide("ew", ewRoad, hit.a.s, ewCwOffset, ewStopOffset, 1);
    addAxisSide("ns", nsRoad, hit.b.s, nsCwOffset, nsStopOffset, -1);
    addAxisSide("ns", nsRoad, hit.b.s, nsCwOffset, nsStopOffset, 1);

    intersections.push(ix);
  }

  return { intersections, crosswalks, signalAnchors, roadLegs };
}

let _cachedTopology = null;
export function getStreetFlowTopology() {
  if (!_cachedTopology) {
    _cachedTopology = buildFlowTopology();
  }
  return _cachedTopology;
}

export class SeoulStreetFlow {
  constructor({ startTime = 0 } = {}) {
    const topo = getStreetFlowTopology();
    this.intersections = topo.intersections;
    this.crosswalks = topo.crosswalks;
    this.signalAnchors = topo.signalAnchors;
    this._roadIndex = topo.roadLegs;

    this._intersectionById = new Map(this.intersections.map((ix) => [ix.id, ix]));
    this._crosswalkById = new Map(this.crosswalks.map((cw) => [cw.id, cw]));
    this._phaseById = new Map();
    this._cwOccupants = new Map(this.crosswalks.map((cw) => [cw.id, new Set()]));
    this._phaseVersion = 1;
    this._lastPhaseKey = "";

    this.time = Number.isFinite(startTime) ? Math.max(0, startTime) : 0;
    this._stats = {
      stopsRed: 0,
      yieldsPed: 0,
      clearances: 0,
    };

    this._recomputePhases();
  }

  get phaseVersion() {
    return this._phaseVersion;
  }

  _recomputePhases() {
    let key = "";
    for (let i = 0; i < this.intersections.length; i++) {
      const ix = this.intersections[i];
      const st = evaluateSignalPhase(this.time + ix.cycleOffset);
      this._phaseById.set(ix.id, st);
      key += `${ix.id}:${st.phase}:${st.pedAcrossNs}:${st.pedAcrossEw}|`;
    }
    if (key !== this._lastPhaseKey) {
      this._lastPhaseKey = key;
      this._phaseVersion++;
    }
  }

  update(dt) {
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0;
    if (safeDt <= 0) return this._phaseVersion;
    this.time += safeDt;
    this._recomputePhases();
    return this._phaseVersion;
  }

  setTime(timeSec) {
    this.time = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
    this._recomputePhases();
  }

  getIntersectionState(intersectionId) {
    return this._phaseById.get(intersectionId) || null;
  }

  getCrosswalkState(crosswalkId) {
    const cw = this._crosswalkById.get(crosswalkId);
    if (!cw) return "walk";
    const st = this._phaseById.get(cw.intersectionId);
    if (!st) return "walk";
    // Pedestrian crossing the EW road walks during NS green (pedAcrossEw)
    // Pedestrian crossing the NS road walks during EW green (pedAcrossNs)
    return cw.axis === "ew" ? st.pedAcrossEw : st.pedAcrossNs;
  }

  getCrosswalkOccupantCount(crosswalkId) {
    const set = this._cwOccupants.get(crosswalkId);
    return set ? set.size : 0;
  }

  isCrosswalkOccupied(crosswalkId) {
    const set = this._cwOccupants.get(crosswalkId);
    return Boolean(set && set.size > 0);
  }

  updatePedestrianOccupancy(pedId, crosswalkId, inRoadway) {
    if (!pedId || !crosswalkId) return;
    const set = this._cwOccupants.get(crosswalkId);
    if (!set) return;
    if (inRoadway) set.add(pedId);
    else set.delete(pedId);
  }

  getCrosswalk(crosswalkId) {
    return this._crosswalkById.get(crosswalkId) || null;
  }

  getSignalState(intersectionId, axis) {
    const st = this._phaseById.get(intersectionId);
    if (!st) return "green";
    return axis === "ew" ? st.ew : st.ns;
  }

  /**
   * Contract called by SeoulVehicleEngine immediately after computeTrafficTargetSpeed.
   * Caps nominalSpeed for approaching AI vehicles on the 3 signalized intersections;
   * returns nominalSpeed unchanged for all non-target roads & already-committed vehicles.
   */
  vehicleSpeedCap(agent, nominalSpeed) {
    if (!Number.isFinite(nominalSpeed)) return 0;
    const safeNominal = Math.max(0, nominalSpeed);
    if (safeNominal === 0) return 0;
    if (!agent || !Number.isFinite(agent.s)) return safeNominal;

    const legs = this._roadIndex.get(agent.roadId);
    if (!legs || legs.length === 0) return safeNominal;

    const dir = (agent.dir ?? 1) < 0 ? -1 : 1;
    const curSpeed = Number.isFinite(agent.curSpeed) ? Math.max(0, agent.curSpeed) : safeNominal;
    const radius = Number.isFinite(agent.radius) ? Math.max(0.6, agent.radius) : 1.05;
    const bumperMargin = Math.max(0, radius - 1.05) * 1.4;

    let cap = safeNominal;

    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (leg.dir !== dir) continue;

      const distToStop = wrapDeltaS(leg.stopS, agent.s, dir, leg.totalLen);
      const distToExit = wrapDeltaS(leg.exitS, agent.s, dir, leg.totalLen);

      // Already past the stop line and still inside the intersection box -> clear out, never trap!
      if (distToStop < -0.25 && distToExit > -EXIT_MARGIN_M) {
        this._stats.clearances++;
        continue;
      }

      if (distToStop < -0.25 || distToStop > VEHICLE_LOOKAHEAD_M) continue;

      const effectiveDist = Math.max(0, distToStop - bumperMargin);
      const st = this._phaseById.get(leg.intersectionId);
      if (!st) continue;
      const sig = leg.axis === "ew" ? st.ew : st.ns;
      const pedOccupied = this.isCrosswalkOccupied(leg.crosswalkId);

      // 1. Pedestrian yield override takes absolute priority before the stop line
      if (pedOccupied) {
        this._stats.yieldsPed++;
        const yieldCap = effectiveDist <= STOP_EPS_M
          ? 0
          : Math.sqrt(2 * COMFORT_DECEL * (effectiveDist - STOP_EPS_M));
        if (yieldCap < cap) cap = yieldCap;
        continue;
      }

      // 2. Red signal -> brake smoothly to stop right before the stop line
      if (sig === "red") {
        this._stats.stopsRed++;
        const redCap = effectiveDist <= STOP_EPS_M
          ? 0
          : Math.sqrt(2 * COMFORT_DECEL * (effectiveDist - STOP_EPS_M));
        if (redCap < cap) cap = redCap;
        continue;
      }

      // 3. Yellow signal -> stop only if comfortably reachable; committed vehicles clear through
      if (sig === "yellow") {
        const stopDistNeeded = (curSpeed * curSpeed) / (2 * YELLOW_DECEL);
        if (effectiveDist > Math.max(2.6, stopDistNeeded * 0.88)) {
          const yCap = effectiveDist <= STOP_EPS_M
            ? 0
            : Math.sqrt(2 * YELLOW_DECEL * (effectiveDist - STOP_EPS_M));
          if (yCap < cap) cap = yCap;
        } else {
          this._stats.clearances++;
        }
        continue;
      }

      // 4. Green signal -> gentle launch ramp on freshly turned green for stopped vehicles
      if (sig === "green" && st.elapsed < 1.0 && effectiveDist < 8.0 && curSpeed < safeNominal * 0.85) {
        const ramp = 0.4 + 0.6 * (st.elapsed / 1.0);
        const gentleCap = Math.max(curSpeed + 0.5, safeNominal * ramp);
        if (gentleCap < cap) cap = gentleCap;
      }
    }

    if (!Number.isFinite(cap)) return safeNominal;
    return Math.max(0, Math.min(safeNominal, cap));
  }

  getDebugSnapshot() {
    const intersections = this.intersections.map((ix) => {
      const st = this._phaseById.get(ix.id);
      const occupants = ix.crosswalkIds.reduce((sum, id) => sum + this.getCrosswalkOccupantCount(id), 0);
      return {
        id: ix.id,
        name: ix.name,
        x: Number(ix.x.toFixed(1)),
        z: Number(ix.z.toFixed(1)),
        phase: st?.phase || "unknown",
        ew: st?.ew || "green",
        ns: st?.ns || "red",
        pedAcrossEw: st?.pedAcrossEw || "wait",
        pedAcrossNs: st?.pedAcrossNs || "wait",
        remainingSec: Number((st?.remaining ?? 0).toFixed(2)),
        pedOccupants: occupants,
      };
    });
    return {
      time: Number(this.time.toFixed(2)),
      cycleSec: SIGNAL_CYCLE_SEC,
      phaseVersion: this._phaseVersion,
      intersections,
      crosswalkCount: this.crosswalks.length,
      signalCount: this.signalAnchors.length,
      stats: { ...this._stats },
    };
  }
}
