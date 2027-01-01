import {
  SEOUL_WORLD_SIZE,
  SEOUL_BRIDGES,
  SEOUL_PATHS,
  SEOUL_SUBWAY_LINES,
  SEOUL_POIS,
  getDistanceBeyondSeoulMap,
  sampleSeoulLandmask,
} from "./SeoulMapData.js";
import { searchSeoulStations, getStationMeta } from "./SeoulSubwaySim.js";
import { getStationRoutes } from "./SeoulStationRoutes.js";

const ZOOM_STEPS = [
  { scale: 1.0, label: "전체" },
  { scale: 3.0, label: "권역" },
  { scale: 7.0, label: "동네" },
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
  constructor({ canvasId = "wl-minimap-canvas", hangangBus = null, onTeleport = null, onSetWaypoint = null, onBoardSubway = null, onExpandChange = null } = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.onTeleport = onTeleport;
    this.onSetWaypoint = onSetWaypoint;
    this.onBoardSubway = onBoardSubway;
    this.onExpandChange = onExpandChange;
    this.hangangBus = hangangBus;
    this.waypoint = null;
    this.collapsed = false;
    this.expanded = false;
    this._zoomIdx = 1;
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
      const zoomBtn = document.getElementById("btn-minimap-zoom");
      if (zoomBtn) {
        zoomBtn.textContent = ZOOM_STEPS[this._zoomIdx].label;
        zoomBtn.classList.toggle("is-active", this._zoomIdx > 0);
      }
      if (typeof window !== "undefined" && window.matchMedia) {
        const compactLayout = window.matchMedia("(max-width: 768px), (pointer: coarse) and (max-height: 500px)");
        const autoCollapseMobile = () => {
          if (compactLayout.matches && !this.collapsed) {
            this.collapsed = true;
            if (this.expanded) this.toggleExpand(false);
            this._dockEl?.classList.add("is-collapsed");
            const toggleBtn = document.getElementById("btn-minimap-toggle");
            if (toggleBtn) toggleBtn.textContent = "지도";
          }
        };
        autoCollapseMobile();
        compactLayout.addEventListener("change", autoCollapseMobile);
      }
    }
  }

  toggleExpand(force = null) {
    const next = typeof force === "boolean" ? force : !this.expanded;
    this.expanded = next;
    if (next && this.collapsed) {
      this.collapsed = false;
      this._dockEl?.classList.remove("is-collapsed");
      const toggleBtn = document.getElementById("btn-minimap-toggle");
      if (toggleBtn) toggleBtn.textContent = "숨김";
    }
    this._dockEl?.classList.toggle("is-expanded", this.expanded);
    const btn = document.getElementById("btn-minimap-expand");
    if (btn) {
      btn.textContent = this.expanded ? "축소" : "지도 M";
      btn.classList.toggle("is-active", this.expanded);
    }
    this.onExpandChange?.(this.expanded);
    return this.expanded;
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
    if (hdData) {
      if (!this._hdDistricts) this._hdDistricts = [];
      if (!this._hdDistricts.some((d) => d.district === hdData.district)) {
        this._hdDistricts.push(hdData);
      }
    }
    if (this.canvas && this.ctx) this._renderStaticBaseMap();
  }

  addHDDistrict(hdData = null, { redraw = true } = {}) {
    if (!hdData?.district) return;
    if (!this._hdDistricts) this._hdDistricts = [];
    if (this._hdDistricts.some((d) => d.district === hdData.district)) return;
    this._hdDistricts.push(hdData);
    if (redraw && this.canvas && this.ctx) this._renderStaticBaseMap();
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
    this._stationRoutes = (this._hdDistricts ?? []).flatMap(getStationRoutes);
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

    // 3b. All loaded 1:1 Seoul HD District Roads & Parks Overlays
    const hdList = this._hdDistricts?.length ? this._hdDistricts : this._ydpHD ? [this._ydpHD] : [];
    for (const hd of hdList) {
      if (hd?.parks?.length) {
        ctx.fillStyle = "rgba(45, 118, 66, 0.55)";
        for (const p of hd.parks) {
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
      if (hd?.roads?.length) {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.60)";
        for (const r of hd.roads) {
          if (r.tier === "local" || r.tier === "pedestrian") continue;
          ctx.lineWidth = r.tier === "brt_arterial" ? 1.65 : 0.9;
          ctx.beginPath();
          r.pts.forEach(([px, pz], idx) => {
            const [mx, my] = this._worldToBg(px, pz);
            if (idx === 0) ctx.moveTo(mx, my);
            else ctx.lineTo(mx, my);
          });
          ctx.stroke();
        }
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
      ["청와대", -445, -1365, "#7dd3fc"],
      ["압구정", 710, -55, "#f472b6"],
      ["가로수길", 401, 138, "#fde047"],
      ["반포·세빛", -88, 336, "#38bdf8"],
      ["예술전당", 208, 1080, "#c084fc"],
      ["뚝섬·자벌레", 1178, -86, "#38bdf8"],
      ["노들섬", -738, 206, "#4ade80"],
      ["강서·목동", -2140, -20, "#38bdf8"],
      ["상암DMC", -1860, -980, "#fb923c"],
      ["노원·태릉", 1320, -1980, "#4ade80"],
      ["청량리·중랑", 1040, -1560, "#c084fc"],
      ["강동·천호", 2140, -280, "#f472b6"],
      ["KSPO돔", 2170, 165, "#22d3ee"],
    ];
    for (const [txt, wx, wz, col] of labels) {
      const [mx, my] = this._worldToBg(wx, wz);
      ctx.fillStyle = "rgba(8, 13, 24, 0.90)";
      ctx.fillText(txt, mx + 1, my + 1);
      ctx.fillStyle = col;
      ctx.fillText(txt, mx, my);
    }

    // 7. Strategic Fountain markers + Han River Bus route dashes on minimap
    for (const poi of SEOUL_POIS) {
      if (poi.kind !== "fountain") continue;
      const [px, py] = this._worldToBg(poi.x, poi.z);
      ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
      ctx.beginPath();
      ctx.arc(px, py, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.strokeStyle = "rgba(103, 232, 249, 0.56)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 2.5]);
    for (const service of this.hangangBus?.services ?? []) {
      for (const leg of service.legs.slice(0, service.legs.length / 2)) {
        ctx.beginPath();
        const points = leg.curve.getPoints(Math.max(8, Math.ceil(leg.length / 18)));
        for (let i = 0; i < points.length; i++) {
          const [x, y] = this._worldToBg(points[i].x, points[i].z);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    this._bgCanvas = bg;
  }

  _goToPoi(poi) {
    this.onTeleport?.(poi.arrivalX ?? poi.x, poi.arrivalZ ?? poi.z + 18, poi.name);
  }

  _goToDock(dock) {
    if (dock) this.onTeleport?.(dock.land.x, dock.land.z, "한강버스 " + dock.stop.name + " 선착장");
  }

  setWaypoint(wp = null) {
    this.waypoint = wp && Number.isFinite(wp.x) && Number.isFinite(wp.z) ? wp : null;
  }

  _bindEvents() {
    const resolveCanvasTarget = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
      const target = this._screenNormToWorld(nx, ny);
      const worldPerPixel = SEOUL_WORLD_SIZE / (ZOOM_STEPS[this._zoomIdx].scale * rect.width);
      const dockRadius = Math.min(86, worldPerPixel * 10);
      let dockHit = null;
      let dockDist = dockRadius;
      for (const dock of this.hangangBus?.stops ?? []) {
        const distance = Math.hypot(dock.stop.x - target.x, dock.stop.z - target.z);
        if (distance < dockDist) { dockHit = dock; dockDist = distance; }
      }
      if (dockHit) return { dock: dockHit, x: dockHit.land.x, z: dockHit.land.z, label: `한강버스 ${dockHit.stop.name}` };
      let poiHit = null;
      let poiDist = 95;
      for (const poi of SEOUL_POIS) {
        const distance = Math.hypot(poi.x - target.x, poi.z - target.z);
        if (distance < poiDist) { poiHit = poi; poiDist = distance; }
      }
      if (poiHit) return { poi: poiHit, x: poiHit.arrivalX ?? poiHit.x, z: poiHit.arrivalZ ?? poiHit.z + 18, label: poiHit.name };
      return { x: target.x, z: target.z, label: `서울 (${Math.round(target.x)}, ${Math.round(target.z)})` };
    };

    this.canvas.addEventListener("click", (ev) => {
      const hit = resolveCanvasTarget(ev);
      if (ev.shiftKey && this.onSetWaypoint) {
        this.onSetWaypoint(hit.x, hit.z, hit.label);
        return;
      }
      if (hit.dock) return this._goToDock(hit.dock);
      if (hit.poi) return this._goToPoi(hit.poi);
      this.onTeleport?.(hit.x, hit.z, hit.label);
    });

    this.canvas.addEventListener("contextmenu", (ev) => {
      if (!this.onSetWaypoint) return;
      ev.preventDefault();
      const hit = resolveCanvasTarget(ev);
      this.onSetWaypoint(hit.x, hit.z, hit.label);
    });

    document.querySelectorAll("[data-mm-poi]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const poi = SEOUL_POIS.find((p) => p.id === btn.dataset.mmPoi);
        if (poi) this._goToPoi(poi);
      });
    });
    document.querySelectorAll("[data-mm-dock]").forEach((btn) => {
      btn.addEventListener("click", () => this._goToDock(
        this.hangangBus?.stops.find(dock => dock.stop.id === btn.dataset.mmDock)
      ));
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
      if (this.collapsed && this.expanded) this.toggleExpand(false);
      this._dockEl?.classList.toggle("is-collapsed", this.collapsed);
      const btn = document.getElementById("btn-minimap-toggle");
      if (btn) btn.textContent = this.collapsed ? "지도" : "숨김";
    });

    document.getElementById("btn-minimap-expand")?.addEventListener("click", () => {
      this.toggleExpand();
    });

    // Korean Chosung Station & POI Search right inside the Minimap Dock!
    const searchInput = document.getElementById("wl-mm-search");
    const resultsBox = document.getElementById("wl-mm-search-results");
    if (searchInput && resultsBox) {
      const searchPlaces = () => {
        const list = SEOUL_POIS.map(poi => ({ name: poi.name, poi }));
        for (const dock of this.hangangBus?.stops ?? []) {
          list.push({ name: dock.stop.name + "선착장 · 한강버스", dock });
        }
        for (const line of SEOUL_SUBWAY_LINES) {
          for (const stn of line.stations || []) {
            list.push({ ...stn, lineId: line.id, lineNo: line.lineNo, lineColor: line.color });
          }
        }
        return list;
      };
      const renderResults = (q) => {
        const trimmed = String(q || "").trim();
        if (!trimmed) {
          resultsBox.hidden = true;
          resultsBox.innerHTML = "";
          return;
        }
        const hits = searchSeoulStations(trimmed, searchPlaces()).slice(0, 8);
        if (!hits.length) {
          resultsBox.hidden = false;
          resultsBox.innerHTML = `<div class="wl-mm-search-row" style="opacity:.7;cursor:default;">일치하는 역·요충지·선착장이 없습니다 (예: ㄱㄴ · 남산 · 석촌분수 · 한강버스)</div>`;
          return;
        }
        resultsBox.hidden = false;
        const stnHtml = hits
          .map((s) => {
            if (s.dock || s.poi) {
              const target = s.dock ? `data-mm-search-dock="${s.dock.stop.id}"` : `data-mm-search-poi="${s.poi.id}"`;
              const badge = s.dock ? "버스" : s.poi.kind === "fountain" ? "분수" : "명소";
              const bgCol = s.dock ? "#0284c7" : (s.poi.color || "#38bdf8");
              return `<button type="button" class="wl-mm-search-row" ${target}><span class="wl-mm-search-main"><span class="wl-mm-search-code" style="background:${bgCol}">${badge}</span><span class="wl-mm-search-name">${s.name}</span></span></button>`;
            }
            const meta = getStationMeta(s);
            return `
            <div class="wl-mm-search-row" data-mm-stn-x="${s.exitX ?? s.x}" data-mm-stn-z="${s.exitZ ?? s.z + 18}" data-mm-stn-name="${s.lineNo} ${s.name}">
              <span class="wl-mm-search-main">
                <span class="wl-mm-search-code" style="background:${s.lineColor}">${s.code}</span>
                <span class="wl-mm-search-name">${s.name}</span>
                <span style="opacity:.65;font-size:9.5px;">${meta.level}</span>
              </span>
              <button type="button" class="wl-mm-search-board" data-mm-board-line="${s.lineId}" data-mm-board-code="${s.code}">탑승</button>
            </div>`;
          })
          .join("");
        resultsBox.innerHTML = stnHtml;
      };
      searchInput.addEventListener("input", () => renderResults(searchInput.value));
      searchInput.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Escape") {
          searchInput.value = "";
          resultsBox.hidden = true;
          searchInput.blur();
        } else if (ev.key === "Enter") {
          const firstRow = resultsBox.querySelector("[data-mm-stn-x], [data-mm-search-dock], [data-mm-search-poi]");
          if (firstRow) firstRow.click();
        }
      });
      resultsBox.addEventListener("click", (ev) => {
        const place = ev.target.closest("[data-mm-search-dock], [data-mm-search-poi]");
        if (place) {
          if (place.dataset.mmSearchDock) this._goToDock(this.hangangBus?.stops.find(dock => dock.stop.id === place.dataset.mmSearchDock));
          else {
            const poi = SEOUL_POIS.find(p => p.id === place.dataset.mmSearchPoi);
            if (poi) this._goToPoi(poi);
          }
          searchInput.value = "";
          resultsBox.hidden = true;
          return;
        }
        const boardBtn = ev.target.closest("[data-mm-board-line]");
        if (boardBtn) {
          ev.stopPropagation();
          this.onBoardSubway?.(boardBtn.dataset.mmBoardLine, boardBtn.dataset.mmBoardCode);
          searchInput.value = "";
          resultsBox.hidden = true;
          return;
        }
        const row = ev.target.closest(".wl-mm-search-row[data-mm-stn-x]");
        if (row) {
          this.onTeleport?.(Number(row.dataset.mmStnX), Number(row.dataset.mmStnZ), row.dataset.mmStnName);
          searchInput.value = "";
          resultsBox.hidden = true;
        }
      });
      document.addEventListener("click", (ev) => {
        if (!ev.target.closest(".wl-mm-search-wrap")) {
          resultsBox.hidden = true;
        }
      });
    }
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

    if (this._zoomIdx > 0) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const route of this._stationRoutes) {
        ctx.beginPath();
        for (let i = 0; i < route.points.length; i++) {
          const [x, y] = toOut(...route.points[i]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineWidth = 3.8;
        ctx.strokeStyle = "#153441";
        ctx.setLineDash([]);
        ctx.stroke();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = route.walking ? "#8df3d7" : "#f6ca91";
        if (route.walking) ctx.setLineDash([3, 3]);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.font = "700 9px sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 1.3;
    for (const { stop } of this.hangangBus?.stops ?? []) {
      const [x, y] = toOut(stop.x, stop.z);
      ctx.fillStyle = "#08334c";
      ctx.strokeStyle = "#83e8ff";
      ctx.fillRect(x - 2.65, y - 2.65, 5.3, 5.3);
      ctx.strokeRect(x - 2.65, y - 2.65, 5.3, 5.3);
      if (this._zoomIdx > 0) {
        ctx.strokeStyle = "#061924";
        ctx.lineWidth = 2.8;
        ctx.strokeText(stop.name, x, y - 6);
        ctx.fillStyle = "#c5f5ff";
        ctx.fillText(stop.name, x, y - 6);
        ctx.lineWidth = 1.3;
      }
    }
    if (this.hangangBus?.edge) {
      const [x, y] = toOut(this.hangangBus.edge.x, this.hangangBus.edge.z);
      ctx.fillStyle = "#a5eeff";
      ctx.textAlign = "left";
      ctx.fillText("← 마곡 (맵 밖)", Math.max(4, x + 3), y - 5);
    }
    for (const boat of this.hangangBus?.boats ?? []) {
      const [x, y] = toOut(boat.x, boat.z);
      ctx.fillStyle = boat.dockState === "docked" ? "#fde68a" : "#67e8f9";
      ctx.strokeStyle = "#0d293e";
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const tr of liveTrains) {
      const [tx, ty] = toOut(tr.x, tr.z);
      if (tx < -10 || tx > outW + 10 || ty < -10 || ty > outH + 10) continue;
      if (tr.isPlayer) {
        // Directional yellow arrow + glowing mint halo for player-operated Seoul Metro train!
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(-(tr.heading || 0) + Math.PI);
        ctx.fillStyle = "rgba(105, 255, 192, 0.32)";
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fde047";
        ctx.strokeStyle = "#08121c";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(5.5, 5.5);
        ctx.lineTo(0, 3);
        ctx.lineTo(-5.5, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = tr.color || "#00A84D";
        ctx.fillRect(Math.round(tx - 3), Math.round(ty - 3), 6, 6);
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.1;
        ctx.strokeRect(Math.round(tx - 3), Math.round(ty - 3), 6, 6);
      }
    }

    // Dynamic metric scale bar in bottom-left of minimap canvas (1 km / 500 m / 200 m)
    const zoomScale = ZOOM_STEPS[this._zoomIdx].scale;
    const realWorldM = SEOUL_WORLD_SIZE * 5; // 23,000m
    const viewM = realWorldM / zoomScale;
    const barMeters = viewM > 12000 ? 5000 : viewM > 4000 ? 1000 : 500;
    const barPx = Math.max(24, Math.min(84, (barMeters / viewM) * outW));
    ctx.fillStyle = "rgba(7, 18, 29, 0.78)";
    ctx.fillRect(6, outH - 20, barPx + 12, 14);
    ctx.strokeStyle = "#69ffc0";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(11, outH - 9);
    ctx.lineTo(11 + barPx, outH - 9);
    ctx.stroke();
    ctx.fillStyle = "#e2eef2";
    ctx.font = "700 9px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(barMeters >= 1000 ? `${barMeters / 1000} km` : `${barMeters} m`, 12, outH - 12);

    if (this.waypoint && playerPos) {
      const [px, py] = toOut(playerPos.x, playerPos.z);
      const [wx, wy] = toOut(this.waypoint.x, this.waypoint.z);
      ctx.save();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(wx, wy);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#08121c";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }

    if (playerPos) {
      const outsideKm = getDistanceBeyondSeoulMap(playerPos.x, playerPos.z) / 200;
      const [mapX, mapY] = toOut(playerPos.x, playerPos.z);
      const px = outsideKm ? Math.max(13, Math.min(outW - 13, mapX)) : mapX;
      const py = outsideKm ? Math.max(13, Math.min(outH - 13, mapY)) : mapY;
      const dirAngle = Math.atan2(-Math.cos(cameraAzimuth), -Math.sin(cameraAzimuth));

      ctx.save();
      ctx.translate(px, py);

      // Subtle cyan radar ping halo
      ctx.fillStyle = "rgba(34, 211, 238, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      // View cone
      ctx.fillStyle = "rgba(250, 204, 21, 0.26)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 20, dirAngle - 0.42, dirAngle + 0.42);
      ctx.closePath();
      ctx.fill();

      // Directional racing arrow chevron
      ctx.rotate(dirAngle + Math.PI / 2);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#070b14";
      ctx.lineWidth = 1.8;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6.2, 6);
      ctx.lineTo(0, 2.8);
      ctx.lineTo(-6.2, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      if (this._coordEl) {
        const distance = outsideKm < 0.1 ? `${Math.max(1, Math.round(outsideKm * 1000))} m` : `${outsideKm.toFixed(1)} km`;
        this._coordEl.textContent = outsideKm ? `지도 경계 밖 ${distance}` : `X ${Math.round(playerPos.x)} · Z ${Math.round(playerPos.z)}`;
      }
    }
    if (this._zoneEl) this._zoneEl.textContent = zoneName;
  }
}
