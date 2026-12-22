import {
  SEOUL_WORLD_SIZE,
  SEOUL_BRIDGES,
  SEOUL_PATHS,
  SEOUL_SUBWAY_LINES,
  SEOUL_POIS,
  sampleSeoulLandmask,
} from "./SeoulMapData.js";

const ZOOM_STEPS = [
  { scale: 1.0, label: "권역줌" },
  { scale: 3.0, label: "동네줌" },
  { scale: 7.0, label: "전체" },
];

/**
 * Interactive 4600m (23km real-scale) Seoul Side Minimap
 * - Crisp 640x640 static base raster from REAL OSM landmask (Han River, Seokchon Lake, parks & forests!)
 * - All 18 Han River & Saetgang bridges at true rotated angles (x1,z1)->(x2,z2)
 * - Real OSM building footprints (handles Schema v3 flat arrays & { p } objects)
 * - All 4 subway lines: Line 2 Inner Circle (#00A84D, 43 stations!) + Lines 1, 5, 9
 * - 3-step zoom toggle: 전체 1x -> 권역 3x -> 동네 7x
 */
export class SeoulMinimap {
  constructor({ canvasId = "wl-minimap-canvas", onTeleport = null, onBoardSubway = null } = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.onTeleport = onTeleport;
    this.onBoardSubway = onBoardSubway;
    this.collapsed = false;
    this.expanded = false;
    this._zoomIdx = 0;
    this._bgSize = 640;
    this._bgCanvas = null;
    this._osmBuildings = [];
    this._lastFocus = { x: 487.3, z: 622.7 };
    this._coordEl = document.getElementById("wl-minimap-coords");
    this._zoneEl = document.getElementById("wl-minimap-zone");
    this._dockEl = document.getElementById("wl-minimap-dock");

    if (this.canvas && this.ctx) {
      this._renderStaticBaseMap();
      this._bindEvents();
      if (typeof window !== "undefined" && window.innerWidth <= 768) {
        this.collapsed = true;
        this._dockEl?.classList.add("is-collapsed");
        const toggleBtn = document.getElementById("btn-minimap-toggle");
        if (toggleBtn) toggleBtn.textContent = "지도";
      }
    }
  }

  refreshBaseMap() {
    if (this.canvas && this.ctx) this._renderStaticBaseMap();
  }

  setOSMBuildings(buildings = []) {
    this._osmBuildings = Array.isArray(buildings) ? buildings : [];
    if (this.canvas && this.ctx) this._renderStaticBaseMap();
  }

  setYeongdeungpoHD(hdData = null) {
    this._ydpHD = hdData || null;
    if (this.canvas && this.ctx) this._renderStaticBaseMap();
  }

  _worldToBg(wx, wz) {
    const s = this._bgSize;
    const half = SEOUL_WORLD_SIZE * 0.5;
    return [((wx + half) / SEOUL_WORLD_SIZE) * s, ((wz + half) / SEOUL_WORLD_SIZE) * s];
  }

  _viewParams() {
    const s = this._bgSize;
    const zoom = ZOOM_STEPS[this._zoomIdx].scale;
    if (zoom <= 1.01) return { sx: 0, sy: 0, sw: s, sh: s };
    const [cx, cy] = this._worldToBg(this._lastFocus.x, this._lastFocus.z);
    const sw = s / zoom;
    const sh = s / zoom;
    return {
      sx: Math.max(0, Math.min(s - sw, cx - sw * 0.5)),
      sy: Math.max(0, Math.min(s - sh, cy - sh * 0.5)),
      sw,
      sh,
    };
  }

  _screenNormToWorld(nx, ny) {
    const { sx, sy, sw, sh } = this._viewParams();
    const bx = sx + nx * sw;
    const by = sy + ny * sh;
    const half = SEOUL_WORLD_SIZE * 0.5;
    return {
      x: (bx / this._bgSize) * SEOUL_WORLD_SIZE - half,
      z: (by / this._bgSize) * SEOUL_WORLD_SIZE - half,
    };
  }

  _renderStaticBaseMap() {
    const s = this._bgSize;
    const bg = document.createElement("canvas");
    bg.width = s;
    bg.height = s;
    const ctx = bg.getContext("2d");

    // 1. Base terrain raster from real OSM landmask (urban / water / park!)
    const img = ctx.createImageData(s, s);
    const data = img.data;
    const half = SEOUL_WORLD_SIZE * 0.5;
    for (let y = 0; y < s; y++) {
      const wz = (y / s) * SEOUL_WORLD_SIZE - half;
      for (let x = 0; x < s; x++) {
        const wx = (x / s) * SEOUL_WORLD_SIZE - half;
        const m = sampleSeoulLandmask(wx, wz);
        const idx = (y * s + x) * 4;
        if (m === 1) {
          // Han River / Seokchon Lake
          data[idx] = 14; data[idx + 1] = 116; data[idx + 2] = 168; data[idx + 3] = 255;
        } else if (m === 2) {
          // Real park / mountain / forest
          data[idx] = 29; data[idx + 1] = 66; data[idx + 2] = 48; data[idx + 3] = 255;
        } else {
          // Urban dark slate
          data[idx] = 20; data[idx + 1] = 28; data[idx + 2] = 43; data[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // 2. Real OSM Building Footprints (Schema v3 flat or object)
    if (this._osmBuildings.length) {
      ctx.fillStyle = "rgba(100, 116, 139, 0.36)";
      for (const b of this._osmBuildings) {
        if (Array.isArray(b)) {
          if (b.length < 9) continue;
          ctx.beginPath();
          for (let i = 3; i + 1 < b.length; i += 2) {
            const [bx, by] = this._worldToBg(b[i], b[i + 1]);
            if (i === 3) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.closePath();
          ctx.fill();
        } else if (b?.p?.length >= 3) {
          ctx.beginPath();
          for (let i = 0; i < b.p.length; i++) {
            const [bx, by] = this._worldToBg(b.p[i][0], b.p[i][1]);
            if (i === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // 3. Major Seoul Boulevards
    ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
    ctx.lineWidth = 2.0;
    for (const road of SEOUL_PATHS) {
      ctx.beginPath();
      road.points.forEach(([px, pz], idx) => {
        const [mx, my] = this._worldToBg(px, pz);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // 3b. Real 1:1 Yeongdeungpo HD Roads & Parks Overlay
    if (this._ydpHD?.parks?.length) {
      ctx.fillStyle = "rgba(45, 118, 66, 0.55)";
      for (const p of this._ydpHD.parks) {
        if (!p.pts?.length) continue;
        ctx.beginPath();
        p.pts.forEach(([px, pz], idx) => {
          const [mx, my] = this._worldToBg(px, pz);
          if (idx === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.closePath();
        ctx.fill();
      }
    }
    if (this._ydpHD?.roads?.length) {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.65)";
      for (const r of this._ydpHD.roads) {
        if (r.tier === "local" || r.tier === "pedestrian") continue;
        ctx.lineWidth = r.tier === "brt_arterial" ? 1.8 : 1.0;
        ctx.beginPath();
        r.pts.forEach(([px, pz], idx) => {
          const [mx, my] = this._worldToBg(px, pz);
          if (idx === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.stroke();
      }
    }

    // 4. All 18 Han River & Saetgang Bridges (true rotated endpoints!)
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.8;
    for (const br of SEOUL_BRIDGES) {
      const [x1, y1] = this._worldToBg(br.x1, br.z1);
      const [x2, y2] = this._worldToBg(br.x2, br.z2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 5. All 4 Seoul Subway Lines (2호선 closed loop first on top emphasis!)
    for (const line of [...SEOUL_SUBWAY_LINES].reverse()) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.id === "subway-line-2" ? 3.8 : 2.5;
      ctx.beginPath();
      line.trackPoints.forEach((pt, idx) => {
        const [mx, my] = this._worldToBg(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      if (line.closed) ctx.closePath();
      ctx.stroke();

      for (const stn of line.stations) {
        const [sx, sy] = this._worldToBg(stn.x, stn.z);
        const r = line.id === "subway-line-2" ? 2.6 : 1.9;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
      }
    }

    // 6. Anti-overlap District Labels across the full 4600m Line 2 circle
    ctx.font = "bold 12px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    const labels = [
      ["잠실·롯데", 1746, 290, "#fde047"],
      ["COEX·삼성", 1096, 387, "#7dd3fc"],
      ["강남", 487, 623, "#4ade80"],
      ["교대", 258, 742, "#cbd5e1"],
      ["사당", -350, 1135, "#4ade80"],
      ["서울대", -834, 1035, "#cbd5e1"],
      ["신림", -1241, 965, "#cbd5e1"],
      ["신도림", -1920, 420, "#f9a8d4"],
      ["당산", -1707, -238, "#4ade80"],
      ["홍대", -1350, -715, "#fca5a5"],
      ["신촌", -1114, -678, "#cbd5e1"],
      ["성수·숲", 860, -478, "#86efac"],
      ["건대", 1241, -345, "#cbd5e1"],
      ["강변", 1663, -255, "#cbd5e1"],
      ["왕십리", 656, -818, "#cbd5e1"],
      ["동대문", 168, -1045, "#fde047"],
      ["종로", -141, -1035, "#fde047"],
      ["광화문", -408, -1085, "#fef08a"],
      ["시청", -419, -875, "#93c5fd"],
      ["서울역", -517, -650, "#93c5fd"],
      ["남산", -208, -545, "#fca5a5"],
      ["용산", -622, -105, "#93c5fd"],
      ["여의도", -1337, 96, "#7dd3fc"],
      ["노량진", -1024, 305, "#93c5fd"],
      ["영등포", -1644, 240, "#f9a8d4"],
    ];
    for (const [txt, wx, wz, col] of labels) {
      const [mx, my] = this._worldToBg(wx, wz);
      ctx.fillStyle = "rgba(8, 13, 24, 0.90)";
      ctx.fillText(txt, mx + 1, my + 1);
      ctx.fillStyle = col;
      ctx.fillText(txt, mx, my);
    }

    this._bgCanvas = bg;
  }

  _bindEvents() {
    this.canvas.addEventListener("click", (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
      const target = this._screenNormToWorld(nx, ny);

      let label = `서울 (${Math.round(target.x)}, ${Math.round(target.z)})`;
      for (const poi of SEOUL_POIS) {
        if (Math.hypot(poi.x - target.x, poi.z - target.z) < 95) {
          target.x = poi.x;
          target.z = poi.z + 18;
          label = poi.name;
          break;
        }
      }
      this.onTeleport?.(target.x, target.z, label);
    });

    document.querySelectorAll("[data-mm-poi]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const poi = SEOUL_POIS.find((p) => p.id === btn.dataset.mmPoi);
        if (poi) this.onTeleport?.(poi.x, poi.z + 18, poi.name);
      });
    });

    document.getElementById("btn-minimap-zoom")?.addEventListener("click", () => {
      this._zoomIdx = (this._zoomIdx + 1) % ZOOM_STEPS.length;
      const btn = document.getElementById("btn-minimap-zoom");
      if (btn) {
        btn.textContent = ZOOM_STEPS[this._zoomIdx].label;
        btn.classList.toggle("is-active", this._zoomIdx > 0);
      }
    });

    document.getElementById("btn-minimap-toggle")?.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      this._dockEl?.classList.toggle("is-collapsed", this.collapsed);
      const btn = document.getElementById("btn-minimap-toggle");
      if (btn) btn.textContent = this.collapsed ? "지도" : "접기";
    });

    document.getElementById("btn-minimap-expand")?.addEventListener("click", () => {
      this.expanded = !this.expanded;
      this._dockEl?.classList.toggle("is-expanded", this.expanded);
      const btn = document.getElementById("btn-minimap-expand");
      if (btn) btn.textContent = this.expanded ? "축소" : "확대";
    });
  }

  update({ playerPos, cameraAzimuth = 0, zoneName = "강남 · 삼성 COEX · 잠실 롯데타워", liveTrains = [] }) {
    if (!this.ctx || !this._bgCanvas || this.collapsed) return;
    if (playerPos) {
      this._lastFocus.x = playerPos.x;
      this._lastFocus.z = playerPos.z;
    }

    const outW = this.canvas.width;
    const outH = this.canvas.height;
    const { sx, sy, sw, sh } = this._viewParams();
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._bgCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

    const toOut = (wx, wz) => {
      const [bx, by] = this._worldToBg(wx, wz);
      return [((bx - sx) / sw) * outW, ((by - sy) / sh) * outH];
    };

    for (const tr of liveTrains) {
      const [tx, ty] = toOut(tr.x, tr.z);
      if (tx < -8 || tx > outW + 8 || ty < -8 || ty > outH + 8) continue;
      ctx.fillStyle = tr.color || "#00A84D";
      ctx.fillRect(Math.round(tx - 3), Math.round(ty - 3), 6, 6);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(Math.round(tx - 3), Math.round(ty - 3), 6, 6);
    }

    if (playerPos) {
      const [px, py] = toOut(playerPos.x, playerPos.z);
      const dirAngle = Math.atan2(-Math.cos(cameraAzimuth), -Math.sin(cameraAzimuth));

      ctx.fillStyle = "rgba(250, 204, 21, 0.30)";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 16, dirAngle - 0.45, dirAngle + 0.45);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#facc15";
      ctx.fillRect(Math.round(px - 4), Math.round(py - 4), 8, 8);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(px - 4), Math.round(py - 4), 8, 8);

      if (this._coordEl) {
        this._coordEl.textContent = `X ${Math.round(playerPos.x)} · Z ${Math.round(playerPos.z)}`;
      }
    }
    if (this._zoneEl) this._zoneEl.textContent = zoneName;
  }
}
