import {
  SEOUL_WORLD_SIZE,
  SEOUL_BRIDGES,
  SEOUL_PATHS,
  SEOUL_SUBWAY_LINES,
  SEOUL_POIS,
  getHanRiverCenterZ,
  getSaetgangCenterZ,
} from "./SeoulMapData.js";

/**
 * Interactive 2D Pixel-Styled Real-Time Seoul Side Minimap
 * Renders Han River, Yeouido Island, Saetgang, Cheonggyecheon, Bridges, Seoul Subway Lines 1 & 5,
 * live moving trains, landmark pins, and player position/facing cone. Clicking anywhere teleports!
 */
export class SeoulMinimap {
  constructor({ canvasId = "wl-minimap-canvas", onTeleport = null, onBoardSubway = null } = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.onTeleport = onTeleport;
    this.onBoardSubway = onBoardSubway;
    this.collapsed = false;
    this.expanded = false;
    this._bgCanvas = null;
    this._coordEl = document.getElementById("wl-minimap-coords");
    this._zoneEl = document.getElementById("wl-minimap-zone");
    this._dockEl = document.getElementById("wl-minimap-dock");

    if (this.canvas && this.ctx) {
      this._renderStaticBaseMap();
      this._bindEvents();
    }
  }

  _worldToMap(wx, wz, size) {
    const half = SEOUL_WORLD_SIZE * 0.5;
    return [
      ((wx + half) / SEOUL_WORLD_SIZE) * size,
      ((wz + half) / SEOUL_WORLD_SIZE) * size,
    ];
  }

  _mapToWorld(mx, my, size) {
    const half = SEOUL_WORLD_SIZE * 0.5;
    return {
      x: (mx / size) * SEOUL_WORLD_SIZE - half,
      z: (my / size) * SEOUL_WORLD_SIZE - half,
    };
  }

  _renderStaticBaseMap() {
    const s = this.canvas.width;
    const bg = document.createElement("canvas");
    bg.width = s;
    bg.height = s;
    const ctx = bg.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    // 1. Seoul urban land base + subtle district shading
    ctx.fillStyle = "#182234";
    ctx.fillRect(0, 0, s, s);

    // North Mountains (북악산·인왕산) & Namsan green patches
    const drawHill = (wx, wz, wr, col) => {
      const [mx, my] = this._worldToMap(wx, wz, s);
      const mr = (wr / SEOUL_WORLD_SIZE) * s;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    };
    drawHill(-12, -244, 52, "#1f3a2e");
    drawHill(-116, -224, 56, "#1f3a2e");
    drawHill(118, -234, 48, "#1f3a2e");
    drawHill(58, -42, 32, "#234a35"); // 남산
    // 여의도공원 녹지띠
    const [ypX, ypY] = this._worldToMap(-40, 74, s);
    ctx.fillStyle = "#1d4a34";
    ctx.fillRect(ypX, ypY, (16 / SEOUL_WORLD_SIZE) * s, (84 / SEOUL_WORLD_SIZE) * s);

    // 2. 한강 본류 (Han River)
    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = (44 / SEOUL_WORLD_SIZE) * s;
    ctx.beginPath();
    for (let wx = -260; wx <= 260; wx += 10) {
      const [mx, my] = this._worldToMap(wx, getHanRiverCenterZ(wx), s);
      if (wx === -260) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();

    // 3. 여의도 샛강 (Saetgang wrapping south of Yeouido Island!)
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = (13 / SEOUL_WORLD_SIZE) * s;
    ctx.beginPath();
    for (let wx = -158; wx <= 144; wx += 8) {
      const [mx, my] = this._worldToMap(wx, getSaetgangCenterZ(wx), s);
      if (wx === -158) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();

    // 4. 청계천 (Cheonggyecheon stream)
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    const [cg1x, cg1y] = this._worldToMap(-26, -98, s);
    const [cg2x, cg2y] = this._worldToMap(210, -98, s);
    ctx.beginPath();
    ctx.moveTo(cg1x, cg1y);
    ctx.lineTo(cg2x, cg2y);
    ctx.stroke();

    // 5. 주요 서울 도로망
    ctx.strokeStyle = "rgba(226, 232, 240, 0.36)";
    ctx.lineWidth = 2;
    for (const road of SEOUL_PATHS) {
      ctx.beginPath();
      road.points.forEach(([px, pz], idx) => {
        const [mx, my] = this._worldToMap(px, pz, s);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // 6. 한강 교량 강조
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.6;
    for (const br of SEOUL_BRIDGES) {
      const [x1, y1] = this._worldToMap(br.x, br.zStart, s);
      const [x2, y2] = this._worldToMap(br.x, br.zEnd, s);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 7. 서울 지하철 1호선(남색) & 5호선(보라색) 노선도
    for (const line of SEOUL_SUBWAY_LINES) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      line.trackPoints.forEach((pt, idx) => {
        const [mx, my] = this._worldToMap(pt.x, pt.z, s);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();

      // Station nodes
      for (const stn of line.stations) {
        const [sx, sy] = this._worldToMap(stn.x, stn.z, s);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(sx - 2.5), Math.round(sy - 2.5), 5, 5);
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.round(sx - 2.5), Math.round(sy - 2.5), 5, 5);
      }
    }

    // 8. 핵심 지명 라벨 (픽셀 가독성)
    ctx.font = "bold 9px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    const keyLabels = [
      ["경복궁", -18, -206, "#fde047"],
      ["광화문", -18, -152, "#fef08a"],
      ["북촌", 58, -178, "#fbbf24"],
      ["종각", 34, -104, "#93c5fd"],
      ["종로3가", 118, -104, "#d8b4fe"],
      ["광장시장", 174, -84, "#fdba74"],
      ["남산타워", 64, -30, "#fca5a5"],
      ["한강", -154, 38, "#bae6fd"],
      ["국회", -108, 108, "#5eead4"],
      ["여의도", 18, 144, "#7dd3fc"],
      ["63빌딩", 114, 134, "#fde047"],
      ["영등포", -134, 224, "#f9a8d4"],
    ];
    for (const [txt, wx, wz, col] of keyLabels) {
      const [mx, my] = this._worldToMap(wx, wz, s);
      ctx.fillStyle = "rgba(8, 13, 24, 0.82)";
      ctx.fillText(txt, mx + 1, my + 1);
      ctx.fillStyle = col;
      ctx.fillText(txt, mx, my);
    }

    this._bgCanvas = bg;
  }

  _bindEvents() {
    // Click anywhere on minimap canvas -> warp directly to that real Seoul location!
    this.canvas.addEventListener("click", (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
      const target = this._mapToWorld(nx * this.canvas.width, ny * this.canvas.height, this.canvas.width);

      // Snap to nearest named POI if clicked within 18m
      let label = `서울 (${Math.round(target.x)}, ${Math.round(target.z)})`;
      for (const poi of SEOUL_POIS) {
        if (Math.hypot(poi.x - target.x, poi.z - target.z) < 20) {
          target.x = poi.x;
          target.z = poi.z + 8;
          label = poi.name;
          break;
        }
      }
      this.onTeleport?.(target.x, target.z, label);
    });

    // Quick station & landmark warp chips under minimap
    document.querySelectorAll("[data-mm-poi]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const poi = SEOUL_POIS.find((p) => p.id === btn.dataset.mmPoi);
        if (poi) this.onTeleport?.(poi.x, poi.z + 10, poi.name);
      });
    });

    document.getElementById("btn-minimap-toggle")?.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      this._dockEl?.classList.toggle("is-collapsed", this.collapsed);
      const btn = document.getElementById("btn-minimap-toggle");
      if (btn) btn.textContent = this.collapsed ? "지도 열기" : "접기";
    });

    document.getElementById("btn-minimap-expand")?.addEventListener("click", () => {
      this.expanded = !this.expanded;
      this._dockEl?.classList.toggle("is-expanded", this.expanded);
      const btn = document.getElementById("btn-minimap-expand");
      if (btn) btn.textContent = this.expanded ? "축소" : "확대";
    });
  }

  update({ playerPos, cameraAzimuth = 0, zoneName = "여의도 · 한강공원", liveTrains = [] }) {
    if (!this.ctx || !this._bgCanvas || this.collapsed) return;
    const s = this.canvas.width;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this._bgCanvas, 0, 0);

    // 1. Live moving Seoul Subway 1 & 5 train blips!
    for (const tr of liveTrains) {
      const [tx, ty] = this._worldToMap(tr.x, tr.z, s);
      ctx.fillStyle = tr.color || "#38bdf8";
      ctx.fillRect(Math.round(tx - 3.5), Math.round(ty - 3.5), 7, 7);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(Math.round(tx - 3.5), Math.round(ty - 3.5), 7, 7);
    }

    // 2. Player position + camera view direction cone
    if (playerPos) {
      const [px, py] = this._worldToMap(playerPos.x, playerPos.z, s);
      // Camera forward vector is (-sin(az), -cos(az)) in XZ
      const dirAngle = Math.atan2(-Math.cos(cameraAzimuth), -Math.sin(cameraAzimuth));

      ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 16, dirAngle - 0.48, dirAngle + 0.48);
      ctx.closePath();
      ctx.fill();

      // Player crisp pixel marker
      ctx.fillStyle = "#facc15";
      ctx.fillRect(Math.round(px - 3.5), Math.round(py - 3.5), 7, 7);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(px - 3.5), Math.round(py - 3.5), 7, 7);

      if (this._coordEl) {
        this._coordEl.textContent = `X ${Math.round(playerPos.x)} · Z ${Math.round(playerPos.z)}`;
      }
    }
    if (this._zoneEl) {
      this._zoneEl.textContent = zoneName;
    }
  }
}
