import * as THREE from "three";

/**
 * Pure Open-World Compass Math & Waypoint Projection Helpers (Node unit-testable).
 * World coordinates follow Three.js XZ convention: -Z is North (0°), +X is East (90°), +Z is South (180°), -X is West (270°).
 */

export function normalizeDeg360(deg) {
  const n = Number(deg) || 0;
  return ((n % 360) + 360) % 360;
}

export function shortestAngleDeltaDeg(fromDeg, toDeg) {
  const diff = ((toDeg - fromDeg + 540) % 360) - 180;
  return diff;
}

/**
 * Convert world vector (dx, dz) into compass bearing degrees (0 = North/-Z, 90 = East/+X, 180 = South/+Z, 270 = West/-X).
 */
export function bearingDegFromDelta(dx, dz) {
  const rad = Math.atan2(dx, -dz);
  return normalizeDeg360((rad * 180) / Math.PI);
}

/**
 * Project nearby POIs and active waypoint onto a horizontal compass strip spanning ±halfFovDeg (default ±75°).
 */
export function computeCompassProjections(playerPos, headingDeg, markers = [], {
  halfFovDeg = 75,
  maxMarkers = 3,
  maxDist = 1400,
  minAngularGapDeg = 28,
} = {}) {
  if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return [];
  const baseHeading = normalizeDeg360(headingDeg);
  const scored = [];

  for (const m of markers) {
    if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
    const dx = m.x - playerPos.x;
    const dz = m.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (!m.pinned && dist > maxDist) continue;
    const bearing = bearingDegFromDelta(dx, dz);
    const delta = shortestAngleDeltaDeg(baseHeading, bearing);
    if (!m.pinned && Math.abs(delta) > halfFovDeg) continue;
    const clampedDelta = Math.max(-halfFovDeg, Math.min(halfFovDeg, delta));
    const normX = (clampedDelta / halfFovDeg) * 50 + 50; // 0..100%
    scored.push({
      id: m.id,
      label: m.label || m.name || "",
      kind: m.kind || "poi",
      color: m.color || "#38bdf8",
      pinned: Boolean(m.pinned),
      dist: Math.round(dist),
      delta: clampedDelta,
      normX: Number(normX.toFixed(1)),
      outOfView: Math.abs(delta) > halfFovDeg,
    });
  }

  scored.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.dist - b.dist;
  });

  // De-overlap compass pills so adjacent labels never collide horizontally
  const picked = [];
  for (const item of scored) {
    if (picked.length >= maxMarkers) break;
    if (!item.pinned && picked.some((p) => Math.abs(p.delta - item.delta) < minAngularGapDeg)) {
      continue;
    }
    picked.push(item);
  }
  return picked;
}

export function checkWaypointArrival(playerPos, waypoint, arrivalRadius = 24) {
  if (!playerPos || !waypoint) return false;
  const dist = Math.hypot(playerPos.x - waypoint.x, playerPos.z - waypoint.z);
  return dist <= arrivalRadius;
}

const CARDINAL_TICKS = [
  { deg: 0, label: "N", major: true },
  { deg: 45, label: "NE", major: false },
  { deg: 90, label: "E", major: true },
  { deg: 135, label: "SE", major: false },
  { deg: 180, label: "S", major: true },
  { deg: 225, label: "SW", major: false },
  { deg: 270, label: "W", major: true },
  { deg: 315, label: "NW", major: false },
];

export class SeoulCompassAndWaypoint {
  constructor(scene, terrainEngine, { onArrive = null, onWaypointChange = null } = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.onArrive = onArrive;
    this.onWaypointChange = onWaypointChange;

    this.barEl = typeof document !== "undefined" ? document.getElementById("wl-compass-bar") : null;
    this.ticksEl = typeof document !== "undefined" ? document.getElementById("wl-compass-ticks") : null;
    this.markersEl = typeof document !== "undefined" ? document.getElementById("wl-compass-markers") : null;
    this.hdgEl = typeof document !== "undefined" ? document.getElementById("wl-compass-hdg") : null;
    this.wpChipEl = typeof document !== "undefined" ? document.getElementById("wl-compass-wp") : null;
    this.wpClearBtn = typeof document !== "undefined" ? document.getElementById("btn-compass-wp-clear") : null;

    this.pois = [];
    this.waypoint = null;
    this._simTime = 0;
    this._lastRenderKey = "";
    this._lastVisible = false;

    this._initBeacon3D();
    this.wpClearBtn?.addEventListener("click", () => this.clearWaypoint());
  }

  setPois(poiList = []) {
    this.pois = Array.isArray(poiList) ? poiList : [];
  }

  _initBeacon3D() {
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.name = "Seoul_Waypoint_Beacon";
    this.beaconGroup.visible = false;

    // 1. Vertical sky light pillar (translucent additive cyan-gold beam, 1 draw call)
    const pillarGeo = new THREE.CylinderGeometry(1.15, 2.2, 240, 14, 1, true);
    pillarGeo.translate(0, 120, 0);
    this._pillarMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this._pillarMesh = new THREE.Mesh(pillarGeo, this._pillarMat);
    this._pillarMesh.frustumCulled = false;

    // 2. Ground pulse ring (1 draw call)
    const ringGeo = new THREE.RingGeometry(4.5, 7.2, 28);
    ringGeo.rotateX(-Math.PI * 0.5);
    this._ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._ringMesh = new THREE.Mesh(ringGeo, this._ringMat);
    this._ringMesh.position.y = 0.28;

    this.beaconGroup.add(this._pillarMesh, this._ringMesh);
    this.scene?.add?.(this.beaconGroup);
  }

  setWaypoint(x, z, label = "지정 목적지") {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const gy = this.terrain
      ? Math.max((this.terrain.waterLevel ?? -0.8) + 0.18, this.terrain.getWalkableHeightAt?.(x, z) ?? this.terrain.getHeightAt?.(x, z) ?? 0)
      : 0;
    this.waypoint = { id: "user-waypoint", x, y: gy, z, label: String(label || "목적지"), pinned: true, kind: "waypoint", color: "#facc15" };
    this.beaconGroup.position.set(x, gy, z);
    this.beaconGroup.visible = true;
    this._lastRenderKey = "";
    this.onWaypointChange?.(this.waypoint);
    return this.waypoint;
  }

  clearWaypoint({ silent = false } = {}) {
    if (!this.waypoint) return;
    this.waypoint = null;
    this.beaconGroup.visible = false;
    this._lastRenderKey = "";
    if (!silent) this.onWaypointChange?.(null);
  }

  update(dt, { visible = true, playerPos = null, headingDeg = 0, extraMarkers = [] } = {}) {
    const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    this._simTime += safeDt;

    // Animate 3D beacon pulse & check arrival even if compass bar is hidden
    if (this.waypoint && this.beaconGroup.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(this._simTime * 4.2);
      const scale = 0.88 + pulse * 0.34;
      this._ringMesh.scale.set(scale, 1, scale);
      this._ringMat.opacity = 0.42 + pulse * 0.42;
      this._pillarMat.opacity = 0.24 + pulse * 0.16;

      if (playerPos && checkWaypointArrival(playerPos, this.waypoint, 26)) {
        const arrived = this.waypoint;
        this.clearWaypoint();
        this.onArrive?.(arrived);
      }
    }

    if (!this.barEl) return;
    if (visible !== this._lastVisible) {
      this.barEl.hidden = !visible;
      this._lastVisible = visible;
    }
    if (!visible || !playerPos) return;

    const hdg = Math.round(normalizeDeg360(headingDeg));
    const allMarkers = this.waypoint
      ? [this.waypoint, ...this.pois, ...extraMarkers]
      : [...this.pois, ...extraMarkers];
    const projected = computeCompassProjections(playerPos, hdg, allMarkers, {
      halfFovDeg: 75,
      maxMarkers: 3,
      maxDist: 1450,
      minAngularGapDeg: 32,
    });

    // Quantized dirty-key avoids unnecessary innerHTML churn when heading/distances haven't meaningfully changed
    const wpKey = this.waypoint ? `${Math.round(Math.hypot(this.waypoint.x - playerPos.x, this.waypoint.z - playerPos.z) / 5)}` : "0";
    const key = `${Math.round(hdg / 2)}|${wpKey}|${projected.map((m) => `${m.id}:${Math.round(m.normX)}:${Math.round(m.dist / 10)}`).join(",")}`;
    if (key === this._lastRenderKey) return;
    this._lastRenderKey = key;

    if (this.hdgEl) {
      this.hdgEl.textContent = `${String(hdg).padStart(3, "0")}°`;
    }

    if (this.ticksEl) {
      let tickHtml = "";
      for (const t of CARDINAL_TICKS) {
        const delta = shortestAngleDeltaDeg(hdg, t.deg);
        if (Math.abs(delta) > 78) continue;
        const pct = ((delta / 75) * 50 + 50).toFixed(1);
        tickHtml += `<span class="wl-compass-tick ${t.major ? "is-major" : ""}" style="left:${pct}%">${t.label}</span>`;
      }
      this.ticksEl.innerHTML = tickHtml;
    }

    if (this.markersEl) {
      let mHtml = "";
      for (const m of projected) {
        const distTxt = m.dist >= 1000 ? `${(m.dist / 1000).toFixed(1)}km` : `${m.dist}m`;
        const cls = `wl-compass-pin ${m.pinned ? "is-waypoint" : ""} ${m.outOfView ? "is-edge" : ""}`;
        const shortLbl = m.label.split(/[·(]/)[0].trim().slice(0, 6);
        const safeLeft = Math.max(14, Math.min(86, m.normX)).toFixed(1);
        mHtml += `<span class="${cls}" style="left:${safeLeft}%;--pin-col:${m.color}"><i class="wl-compass-dot"></i><b>${shortLbl}</b><em>${distTxt}</em></span>`;
      }
      this.markersEl.innerHTML = mHtml;
    }

    if (this.wpChipEl) {
      if (this.waypoint) {
        const d = Math.round(Math.hypot(this.waypoint.x - playerPos.x, this.waypoint.z - playerPos.z));
        const dTxt = d >= 1000 ? `${(d / 1000).toFixed(1)}km` : `${d}m`;
        const textSpan = this.wpChipEl.querySelector("span");
        if (textSpan) textSpan.textContent = `${this.waypoint.label} · ${dTxt}`;
        this.wpChipEl.hidden = false;
      } else {
        this.wpChipEl.hidden = true;
      }
    }
  }

  dispose() {
    this._pillarMesh?.geometry?.dispose?.();
    this._pillarMat?.dispose?.();
    this._ringMesh?.geometry?.dispose?.();
    this._ringMat?.dispose?.();
    this.beaconGroup?.parent?.remove?.(this.beaconGroup);
  }
}
