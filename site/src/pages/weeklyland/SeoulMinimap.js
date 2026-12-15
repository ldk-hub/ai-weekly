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
 * Naver/Kakao-Style Interactive 2D Pixel Seoul Side Minimap (960m City Edition)
 * Supports Full Seoul Overview (1x) AND Follow-Neighborhood Street Zoom (2.4x — 동네 한 바퀴 모드!),
 * live Subway Line 1/5/9 trains, Han River/Saetgang/Cheonggyecheon, street names, and click-to-warp!
 */
export class SeoulMinimap {
  constructor({ canvasId = "wl-minimap-canvas", onTeleport = null, onBoardSubway = null } = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.onTeleport = onTeleport;
    this.onBoardSubway = onBoardSubway;
    this.collapsed = false;
    this.expanded = false;
    this.followZoom = false; // Toggle between 1x Full Seoul & 2.4x Neighborhood Walk Zoom!
    this._bgSize = 480;
    this._bgCanvas = null;
    this._osmBuildings = [];
    this._lastFocus = { x: 24, z: 224 };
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

  setOSMBuildings(buildings = []) {
    this._osmBuildings = Array.isArray(buildings) ? buildings : [];
    if (this.canvas && this.ctx) this._renderStaticBaseMap();
  }

  _worldToBg(wx, wz) {
    const s = this._bgSize;
    const half = SEOUL_WORLD_SIZE * 0.5;
    return [((wx + half) / SEOUL_WORLD_SIZE) * s, ((wz + half) / SEOUL_WORLD_SIZE) * s];
  }

  _viewParams() {
    const s = this._bgSize;
    if (!this.followZoom) return { sx: 0, sy: 0, sw: s, sh: s };
    const [cx, cy] = this._worldToBg(this._lastFocus.x, this._lastFocus.z);
    const sw = s / 2.4;
    const sh = s / 2.4;
    const sx = Math.max(0, Math.min(s - sw, cx - sw * 0.5));
    const sy = Math.max(0, Math.min(s - sh, cy - sh * 0.5));
    return { sx, sy, sw, sh };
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
    ctx.imageSmoothingEnabled = false;

    // 1. Crisp Naver-Dark Seoul Urban Map Base
    ctx.fillStyle = "#151f30";
    ctx.fillRect(0, 0, s, s);

    // Subtle city block grid lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    for (let i = 24; i < s; i += 24) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }

    // Mountains & Parks (북악산·인왕산·낙산·남산·여의도공원·탑골공원)
    const drawPark = (wx, wz, wr, col) => {
      const [mx, my] = this._worldToBg(wx, wz);
      const mr = (wr / SEOUL_WORLD_SIZE) * s;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPark(-28, -456, 96, "#1b3a2d");
    drawPark(-224, -418, 106, "#1b3a2d");
    drawPark(214, -436, 92, "#1b3a2d");
    drawPark(106, -78, 60, "#214b36"); // 남산
    const [ypX, ypY] = this._worldToBg(-78, 134);
    ctx.fillStyle = "#1d4f37";
    ctx.fillRect(ypX, ypY, (28 / SEOUL_WORLD_SIZE) * s, (148 / SEOUL_WORLD_SIZE) * s);

    // 2. 한강 본류 (wide 78m river)
    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = (76 / SEOUL_WORLD_SIZE) * s;
    ctx.beginPath();
    for (let wx = -480; wx <= 480; wx += 14) {
      const [mx, my] = this._worldToBg(wx, getHanRiverCenterZ(wx));
      if (wx === -480) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();

    // 3. 여의도 샛강 (true Yeouido Island loop!)
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = (24 / SEOUL_WORLD_SIZE) * s;
    ctx.beginPath();
    for (let wx = -290; wx <= 268; wx += 10) {
      const [mx, my] = this._worldToBg(wx, getSaetgangCenterZ(wx));
      if (wx === -290) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.stroke();

    // 4. 청계천
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 4.5;
    const [cg1x, cg1y] = this._worldToBg(-50, -186);
    const [cg2x, cg2y] = this._worldToBg(374, -186);
    ctx.beginPath();
    ctx.moveTo(cg1x, cg1y);
    ctx.lineTo(cg2x, cg2y);
    ctx.stroke();

    // 4.5 REAL OpenStreetMap Seoul Building Footprints (authentic Naver/Kakao dark map detail!)
    if (this._osmBuildings.length) {
      ctx.fillStyle = "rgba(100, 116, 139, 0.42)";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 0.6;
      for (const b of this._osmBuildings) {
        const pts = b.p;
        if (!pts || pts.length < 3) continue;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const [bx, by] = this._worldToBg(pts[i][0], pts[i][1]);
          if (i === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // 5. 주요 서울 도로망 (세종대로·종로·을지로·여의대로·의사당대로·국제금융로 등)
    ctx.strokeStyle = "rgba(226, 232, 240, 0.42)";
    ctx.lineWidth = 3.2;
    for (const road of SEOUL_PATHS) {
      ctx.beginPath();
      road.points.forEach(([px, pz], idx) => {
        const [mx, my] = this._worldToBg(px, pz);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // 6. 한강·샛강 교량
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4.2;
    for (const br of SEOUL_BRIDGES) {
      const [x1, y1] = this._worldToBg(br.x, br.zStart);
      const [x2, y2] = this._worldToBg(br.x, br.zEnd);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 7. 서울 지하철 1호선(남색) · 5호선(보라색) · 9호선(황금색) 노선도
    for (const line of SEOUL_SUBWAY_LINES) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      line.trackPoints.forEach((pt, idx) => {
        const [mx, my] = this._worldToBg(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();

      for (const stn of line.stations) {
        const [sx, sy] = this._worldToBg(stn.x, stn.z);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(sx - 4), Math.round(sy - 4), 8, 8);
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(Math.round(sx - 4), Math.round(sy - 4), 8, 8);
      }
    }

    // 8. 핵심 지명 및 도로명 라벨 (Naver/Kakao 지도 감성)
    ctx.font = "bold 14px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    const keyLabels = [
      ["경복궁", -36, -384, "#fde047"],
      ["광화문", -36, -282, "#fef08a"],
      ["북촌한옥", 104, -346, "#fbbf24"],
      ["종각", 60, -194, "#93c5fd"],
      ["인사동", 136, -274, "#fdba74"],
      ["종로3가", 210, -194, "#d8b4fe"],
      ["광장시장", 296, -184, "#fdba74"],
      ["동대문", 376, -230, "#fde047"],
      ["시청", -36, -124, "#93c5fd"],
      ["을지로", 142, -124, "#f9a8d4"],
      ["서울역", -84, -40, "#93c5fd"],
      ["남산타워", 112, -58, "#fca5a5"],
      ["한강", -280, 62, "#bae6fd"],
      ["국회", -196, 152, "#5eead4"],
      ["여의도공원", -66, 198, "#86efac"],
      ["IFC·여의도", 20, 248, "#7dd3fc"],
      ["더현대·LG", 104, 150, "#fca5a5"],
      ["63빌딩", 210, 204, "#fde047"],
      ["시범APT", 180, 294, "#cbd5e1"],
      ["영등포", -222, 398, "#f9a8d4"],
      ["문래동", -346, 316, "#f472b6"],
    ];
    for (const [txt, wx, wz, col] of keyLabels) {
      const [mx, my] = this._worldToBg(wx, wz);
      ctx.fillStyle = "rgba(8, 13, 24, 0.88)";
      ctx.fillText(txt, mx + 1.5, my + 1.5);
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
        if (Math.hypot(poi.x - target.x, poi.z - target.z) < 30) {
          target.x = poi.x;
          target.z = poi.z + 12;
          label = poi.name;
          break;
        }
      }
      this.onTeleport?.(target.x, target.z, label);
    });

    document.querySelectorAll("[data-mm-poi]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const poi = SEOUL_POIS.find((p) => p.id === btn.dataset.mmPoi);
        if (poi) this.onTeleport?.(poi.x, poi.z + 14, poi.name);
      });
    });

    document.getElementById("btn-minimap-zoom")?.addEventListener("click", () => {
      this.followZoom = !this.followZoom;
      const btn = document.getElementById("btn-minimap-zoom");
      if (btn) {
        btn.textContent = this.followZoom ? "전체" : "동네줌";
        btn.classList.toggle("is-active", this.followZoom);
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

  update({ playerPos, cameraAzimuth = 0, zoneName = "여의도 · 한강공원", liveTrains = [] }) {
    if (!this.ctx || !this._bgCanvas || this.collapsed) return;
    if (playerPos) {
      this._lastFocus.x = playerPos.x;
      this._lastFocus.z = playerPos.z;
    }

    const outW = this.canvas.width;
    const outH = this.canvas.height;
    const { sx, sy, sw, sh } = this._viewParams();
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this._bgCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

    const toOut = (wx, wz) => {
      const [bx, by] = this._worldToBg(wx, wz);
      return [((bx - sx) / sw) * outW, ((by - sy) / sh) * outH];
    };

    // 1. Live Seoul Subway Line 1, 5 & 9 moving train blips
    for (const tr of liveTrains) {
      const [tx, ty] = toOut(tr.x, tr.z);
      if (tx < -8 || tx > outW + 8 || ty < -8 || ty > outH + 8) continue;
      ctx.fillStyle = tr.color || "#38bdf8";
      ctx.fillRect(Math.round(tx - 4), Math.round(ty - 4), 8, 8);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(Math.round(tx - 4), Math.round(ty - 4), 8, 8);
    }

    // 2. Player position + view direction FOV cone
    if (playerPos) {
      const [px, py] = toOut(playerPos.x, playerPos.z);
      const dirAngle = Math.atan2(-Math.cos(cameraAzimuth), -Math.sin(cameraAzimuth));

      ctx.fillStyle = "rgba(250, 204, 21, 0.32)";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 18, dirAngle - 0.48, dirAngle + 0.48);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#facc15";
      ctx.fillRect(Math.round(px - 4), Math.round(py - 4), 8, 8);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(Math.round(px - 4), Math.round(py - 4), 8, 8);

      if (this._coordEl) {
        this._coordEl.textContent = `X ${Math.round(playerPos.x)} · Z ${Math.round(playerPos.z)}`;
      }
    }
    if (this._zoneEl) {
      this._zoneEl.textContent = zoneName;
    }
  }
}
