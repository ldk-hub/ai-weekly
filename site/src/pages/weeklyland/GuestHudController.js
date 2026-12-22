/**
 * WeeklyLand Guest Mode HUD & Ride Telemetry Controller
 * Manages top warp/ride bar, live Ride POV telemetry strip, camera view switches,
 * atmosphere/audio toggles, and toast notifications.
 */
export class GuestHudController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.toastTimer = null;
    this.avatarIdx = 0;

    this.els = {
      povHud: document.getElementById("wl-pov-hud"),
      subwayHud: document.getElementById("wl-subway-hud"),
      subRoundel: document.getElementById("btn-sub-roundel"),
      subEyebrow: document.getElementById("wl-sub-eyebrow"),
      subStation: document.getElementById("wl-sub-station"),
      subDist: document.getElementById("wl-sub-dist"),
      subSchedule: document.getElementById("wl-sub-schedule"),
      subDelta: document.getElementById("wl-sub-delta"),
      subRoute: document.getElementById("wl-sub-route"),
      subStrip: document.getElementById("wl-sub-strip"),
      subTrackFill: document.getElementById("wl-sub-track-fill"),
      subNodes: document.getElementById("wl-sub-nodes"),
      subDockBanner: document.getElementById("wl-sub-dock-banner"),
      subDockTitle: document.getElementById("wl-sub-dock-title"),
      subDockSub: document.getElementById("wl-sub-dock-sub"),
      subRecenter: document.getElementById("wl-sub-recenter"),
      subSpeedArc: document.getElementById("wl-sub-speed-arc"),
      subDialPin: document.getElementById("wl-sub-dial-pin"),
      subLimitPtr: document.getElementById("wl-sub-limit-ptr"),
      subSpeed: document.getElementById("wl-sub-speed"),
      subLimit: document.getElementById("wl-sub-limit"),
      subPilotLamp: document.getElementById("wl-sub-pilot-lamp"),
      subModeLbl: document.getElementById("wl-sub-mode-lbl"),
      subZoneLbl: document.getElementById("wl-sub-zone-lbl"),
      subNotchTxt: document.getElementById("wl-sub-notch-txt"),
      subNotchBars: document.getElementById("wl-sub-notch-bars"),
      subNotchState: document.getElementById("wl-sub-notch-state"),
      subComfortPct: document.getElementById("wl-sub-comfort-pct"),
      subComfortReason: document.getElementById("wl-sub-comfort-reason"),
      subComfortFill: document.getElementById("wl-sub-comfort-fill"),
      btnSubDoor: document.getElementById("btn-sub-door"),
      btnSubAuto: document.getElementById("btn-sub-auto"),
      btnSubCabin: document.getElementById("btn-sub-cabin"),
      btnSubView: document.getElementById("btn-sub-view"),
      btnSubMult: document.getElementById("btn-sub-mult"),
      btnSubWiper: document.getElementById("btn-sub-wiper"),
      btnSubAccel: document.getElementById("btn-sub-accel"),
      btnSubBrake: document.getElementById("btn-sub-brake"),
      povRideName: document.getElementById("wl-pov-ride-name"),
      povSpeed: document.getElementById("wl-pov-speed"),
      povAlt: document.getElementById("wl-pov-alt"),
      povG: document.getElementById("wl-pov-g"),
      povSeg: document.getElementById("wl-pov-seg"),
      povScore: document.getElementById("wl-pov-score"),
      btnTurbo: document.getElementById("btn-wl-turbo"),
      turboFill: document.getElementById("wl-turbo-fill"),
      turboLabel: document.getElementById("wl-turbo-label"),
      btnCamPov: document.getElementById("btn-wl-cam-pov"),
      btnCamChase: document.getElementById("btn-wl-cam-chase"),
      btnLeaveRide: document.getElementById("btn-wl-leave-ride"),
      btnDrone: document.getElementById("btn-wl-drone"),
      btnArchitect: document.getElementById("btn-wl-architect"),
      btnAvatar: document.getElementById("btn-wl-avatar"),
      avatarLabel: document.getElementById("wl-avatar-label"),
      btnAudio: document.getElementById("btn-wl-audio"),
      audioLabel: document.getElementById("wl-audio-label"),
      guestStat: document.getElementById("wl-park-stat"),
      toast: document.getElementById("wl-toast"),
    };
    this._lastRouteNodesKey = "";
    this._notchBarEls = this.els.subNotchBars
      ? [...this.els.subNotchBars.querySelectorAll("i[data-notch]")]
      : [];

    this._bindEvents();
  }

  _bindEvents() {
    document.querySelectorAll("[data-wl-ride]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.wlKind || "ride";
        const id = btn.dataset.wlRide;
        this.cb.onBoardRide?.(kind, id);
      });
    });

    document.querySelectorAll("[data-wl-pavilion]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cb.onOpenPavilion?.(btn.dataset.wlPavilion);
      });
    });

    this.els.btnCamPov?.addEventListener("click", () => this.cb.onSetCameraMode?.("ride_pov"));
    this.els.btnCamChase?.addEventListener("click", () => this.cb.onSetCameraMode?.("ride_chase"));
    this.els.btnLeaveRide?.addEventListener("click", () => this.cb.onLeaveRide?.());
    this.els.btnTurbo?.addEventListener("click", () => this.cb.onTurboBoost?.());
    this.els.btnDrone?.addEventListener("click", () => this.cb.onToggleDrone?.());
    this.els.btnArchitect?.addEventListener("click", () => this.cb.onToggleArchitect?.());

    this.els.btnAvatar?.addEventListener("click", () => {
      this.cb.onChangeAvatar?.();
    });

    this.els.btnAudio?.addEventListener("click", () => {
      const enabled = this.cb.onToggleAudio?.();
      if (this.els.audioLabel) this.els.audioLabel.textContent = enabled ? "사운드 켜짐" : "사운드 꺼짐";
      this.els.btnAudio?.classList.toggle("is-active", Boolean(enabled));
    });
  }

  syncMode(mode, cameraMode) {
    const isArch = mode === "architect";
    this.els.btnArchitect?.classList.toggle("is-active", isArch);
    this.els.btnDrone?.classList.toggle("is-active", cameraMode === "drone");
    this.els.btnCamPov?.classList.toggle("is-active", cameraMode === "ride_pov");
    this.els.btnCamChase?.classList.toggle("is-active", cameraMode === "ride_chase");
  }

  updateRideTelemetry(seat, craftStats = null, { cameraMode = "ride_pov", lookOffset = false } = {}) {
    if (this.els.povHud) this.els.povHud.hidden = true;
    const subHud = this.els.subwayHud;
    if (!subHud) return;
    if (!seat) {
      subHud.hidden = true;
      return;
    }
    subHud.hidden = false;

    const lineNum = String(seat.lineNo || "2호선").replace(/[^0-9]/g, "") || "2";
    const col = seat.lineColor || "#00A84D";
    if (this.els.subRoundel) {
      this.els.subRoundel.textContent = lineNum;
      this.els.subRoundel.style.background = col;
    }

    const isDocked = seat.dockedPhase && seat.dockedPhase !== "running";
    const displayStn = isDocked && seat.currentStation ? seat.currentStation : seat.nextStation;
    if (this.els.subEyebrow) {
      this.els.subEyebrow.textContent = `${isDocked ? "이번 역" : "다음 역"} · ${displayStn?.code || "215"} · ${seat.directionLabel || "내선순환"}`;
    }
    if (this.els.subStation) {
      this.els.subStation.textContent = displayStn?.name || "잠실나루";
    }
    if (this.els.subDist) {
      this.els.subDist.textContent = seat.distanceDisplay?.text || "0 m";
      this.els.subDist.classList.toggle("is-precision", Boolean(seat.distanceDisplay?.isPrecision));
    }
    if (this.els.subSchedule) {
      this.els.subSchedule.textContent = seat.scheduledText || seat.simClockText || "19:00:00";
    }
    if (this.els.subDelta && seat.scheduleDelta) {
      this.els.subDelta.textContent = seat.scheduleDelta.text;
      this.els.subDelta.classList.toggle("is-late", seat.scheduleDelta.state === "late");
    }

    // Top-Center: 5-Station Route Strip vs Precision Docking Banner
    const showDockBanner = Boolean(isDocked || (seat.distM != null && seat.distM < 28 && seat.distM > -12 && seat.speedKmh < 32));
    if (this.els.subRoute) this.els.subRoute.classList.toggle("is-docking", showDockBanner);
    if (this.els.subStrip) this.els.subStrip.hidden = showDockBanner;
    if (this.els.subDockBanner) {
      this.els.subDockBanner.hidden = !showDockBanner;
      if (showDockBanner) {
        const sideTxt = seat.doorSide === "left" ? "왼쪽" : "오른쪽";
        const rec = seat.lastDockingSummary;
        if (this.els.subDockTitle) {
          this.els.subDockTitle.textContent = seat.doorsOpen
            ? `${sideTxt} 문이 열립니다 · ${displayStn?.name || ""}`
            : isDocked
              ? `${displayStn?.name || ""} 정차 완료`
              : `${displayStn?.name || ""} · ${seat.distanceDisplay?.text || ""} · 정차 제어 중`;
        }
        if (this.els.subDockSub) {
          if (isDocked && rec && rec.code === displayStn?.code) {
            const errTxt = rec.errorCm === 0 ? "정위치 0 cm" : rec.errorCm > 0 ? `+${rec.errorCm} cm 초과` : `${Math.abs(rec.errorCm)} cm 전`;
            this.els.subDockSub.textContent = `${errTxt} · ${rec.score}점 (${rec.grade}) · 승차감 ${rec.comfort}% · ${rec.mode}`;
          } else {
            this.els.subDockSub.textContent = `목표 정지선까지 ${seat.distanceDisplay?.text || ""} · 제한 ${seat.speedLimitKmh || 55} km/h`;
          }
        }
      }
    }
    if (!showDockBanner && seat.routeWindow?.nodes && this.els.subNodes) {
      const nodes = seat.routeWindow.nodes;
      const key = nodes.map((n) => `${n.code}:${n.isNext ? 1 : 0}:${n.isDone ? 1 : 0}`).join("|");
      if (key !== this._lastRouteNodesKey) {
        this._lastRouteNodesKey = key;
        this.els.subNodes.innerHTML = nodes
          .map(
            (n) => `
          <div class="wl-sub-node ${n.isDone ? "is-done" : ""} ${n.isNext ? "is-next" : ""}">
            <span class="wl-sub-node-dot"></span>
            <span class="wl-sub-node-lbl">${n.name}</span>
          </div>`
          )
          .join("");
      }
      if (this.els.subTrackFill) {
        const pct = Math.max(4, Math.min(100, (seat.routeWindow.progress01 || 0) * 25));
        this.els.subTrackFill.style.width = `${pct.toFixed(1)}%`;
      }
    }

    // Bottom-Center Free-Look Recenter Pill
    if (this.els.subRecenter) {
      this.els.subRecenter.hidden = !lookOffset;
    }

    // Bottom-Left: SVG Speedometer Dial, Limit Pointer, 12-Notch LEDs & Comfort Meter
    const kmh = Math.max(0, Math.min(100, Number(seat.speedKmh) || 0));
    const lim = Math.max(40, Math.min(100, Number(seat.speedLimitKmh) || 75));
    if (this.els.subSpeed) this.els.subSpeed.textContent = String(Math.round(seat.speedKmh || 0));
    if (this.els.subLimit) this.els.subLimit.textContent = String(lim);
    if (this.els.subSpeedArc) {
      this.els.subSpeedArc.setAttribute("stroke-dashoffset", String((100 - kmh).toFixed(1)));
      this.els.subSpeedArc.setAttribute("stroke", kmh > lim + 2 ? "#f87171" : "#69ffc0");
    }
    if (this.els.subDialPin) {
      const deg = -126 + (kmh / 100) * 252;
      this.els.subDialPin.setAttribute("transform", `rotate(${deg.toFixed(1)} 90 80)`);
    }
    if (this.els.subLimitPtr) {
      const lDeg = -126 + (lim / 100) * 252;
      this.els.subLimitPtr.setAttribute("transform", `rotate(${lDeg.toFixed(1)} 90 80)`);
    }
    if (this.els.subPilotLamp) {
      this.els.subPilotLamp.classList.toggle("is-manual", !seat.autoPilot);
    }
    if (this.els.subModeLbl) {
      this.els.subModeLbl.textContent = seat.autoPilot ? "자동 운전" : (seat.stopAssist ? "직접 · 보조" : "직접 운전");
    }
    if (this.els.subZoneLbl) {
      this.els.subZoneLbl.textContent = seat.zoneName || "서울 구간";
    }
    const notch = Number(seat.notch) || 0;
    if (this.els.subNotchTxt) {
      this.els.subNotchTxt.textContent = seat.notchLabel || "N";
      this.els.subNotchTxt.style.color = notch === -7 ? "#f87171" : notch < 0 ? "#fb923c" : notch > 0 ? "#69ffc0" : "#ffffff";
    }
    if (this.els.subNotchState) {
      this.els.subNotchState.textContent = seat.doorsOpen
        ? "문 열림"
        : notch === -7
          ? "비상제동"
          : notch < 0
            ? "제동"
            : notch > 0
              ? "역행"
              : kmh < 0.5
                ? "정차"
                : "타력";
    }
    for (const bar of this._notchBarEls) {
      const v = Number(bar.dataset.notch);
      bar.classList.toggle("is-eb", notch === -7 && v === -7);
      bar.classList.toggle("is-brake", notch < 0 && v < 0 && v > -7 && v >= notch);
      bar.classList.toggle("is-power", notch > 0 && v > 0 && v <= notch);
    }
    const comfort = Math.max(0, Math.min(100, Number(seat.comfort) || 100));
    if (this.els.subComfortPct) this.els.subComfortPct.textContent = `${comfort}%`;
    if (this.els.subComfortReason) this.els.subComfortReason.textContent = seat.comfortReason || "";
    if (this.els.subComfortFill) {
      this.els.subComfortFill.style.width = `${comfort}%`;
      this.els.subComfortFill.style.background = comfort < 70 ? "#fb923c" : "linear-gradient(90deg, #0bd88b, #69ffc0)";
    }

    // Bottom-Right Control Button Live States
    if (this.els.btnSubDoor) {
      const canDoor = (seat.speedKmh || 0) < 1.8;
      this.els.btnSubDoor.disabled = !canDoor;
      this.els.btnSubDoor.classList.toggle("is-active", Boolean(seat.doorsOpen));
      this.els.btnSubDoor.innerHTML = `${seat.doorsOpen ? "문 닫기" : "문 열기"} <kbd>D</kbd>`;
    }
    if (this.els.btnSubAuto) {
      this.els.btnSubAuto.classList.toggle("is-mint", Boolean(seat.autoPilot));
      this.els.btnSubAuto.setAttribute("aria-pressed", String(Boolean(seat.autoPilot)));
      this.els.btnSubAuto.innerHTML = `${seat.autoPilot ? "자동 운전 중" : "자동 운전"} <kbd>A</kbd>`;
    }
    if (this.els.btnSubCabin) {
      const inCabin = cameraMode === "ride_cabin";
      this.els.btnSubCabin.classList.toggle("is-active", inCabin);
      this.els.btnSubCabin.innerHTML = `${inCabin ? "운전실 복귀" : "객실"} <kbd>Q</kbd>`;
    }
    if (this.els.btnSubView) {
      const vLabel = cameraMode === "ride_windshield" ? "앞창" : cameraMode === "ride_chase" ? "체이스" : "운전실";
      this.els.btnSubView.innerHTML = `${vLabel} <kbd>V</kbd>`;
    }
    if (this.els.btnSubMult) {
      this.els.btnSubMult.textContent = `${seat.speedMult || 1}×`;
      this.els.btnSubMult.classList.toggle("is-active", (seat.speedMult || 1) > 1);
    }
    if (this.els.btnSubWiper) {
      this.els.btnSubWiper.classList.toggle("is-active", Boolean(seat.wiperOn));
    }
    if (this.els.btnSubAccel) {
      this.els.btnSubAccel.disabled = Boolean(seat.doorsOpen);
    }
  }

  updateParkStat(onlineUsers, aiVehicles) {
    if (this.els.guestStat) {
      this.els.guestStat.textContent = `드라이버 ${onlineUsers} · AI 차량 ${aiVehicles}`;
    }
  }

  showToast(message, durationMs = 2800) {
    if (!this.els.toast) return;
    this.els.toast.textContent = message;
    this.els.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      if (this.els.toast) this.els.toast.hidden = true;
    }, durationMs);
  }
}
