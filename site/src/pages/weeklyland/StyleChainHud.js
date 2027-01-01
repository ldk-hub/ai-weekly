/**
 * Event-Driven Style Chain & Arcade Combo HUD (Free Drive, Grand Prix & Supersonic Jet)
 * Pure deterministic StyleChainEngine is unit-testable in Node; StyleChainHud updates DOM only on change.
 */

export const STYLE_CHAIN_WINDOW_SEC = 4.0;
export const STYLE_MAX_MULTIPLIER = 5;

export class StyleChainEngine {
  constructor({ onBank = null, onChange = null } = {}) {
    this.onBank = onBank;
    this.onChange = onChange;
    this.reset();
  }

  reset() {
    this.active = false;
    this.basePoints = 0;
    this.multiplier = 1;
    this.timerSec = 0;
    this.eventCount = 0;
    this.lastLabel = "";
    this.lastTone = "cyan";
    this.brokenFlashSec = 0;
    this.bankedFlashSec = 0;
    this.lastBankedTotal = 0;
    this._driftAccum = 0;
    this._airAccum = 0;
    this._topSpeedCooldown = 0;
    this._lowFlybyCooldown = 0;
  }

  /**
   * Add a discrete style trick (near miss, drift boost, sonic boom, barrel roll, air landing, low flyby).
   */
  addTrick(label, points, { tone = "cyan", boostMultiplier = true } = {}) {
    const pts = Math.max(10, Math.round(Number(points) || 0));
    this.active = true;
    this.brokenFlashSec = 0;
    this.bankedFlashSec = 0;
    this.basePoints += pts;
    this.eventCount += 1;
    if (boostMultiplier) {
      this.multiplier = Math.min(STYLE_MAX_MULTIPLIER, 1 + Math.floor(this.eventCount / 2));
    }
    this.timerSec = STYLE_CHAIN_WINDOW_SEC;
    this.lastLabel = String(label || "STYLE");
    this.lastTone = tone;
    this.onChange?.(this.getSnapshot(), { pop: true });
    return this.getSnapshot();
  }

  /**
   * Accumulate continuous trick points (drifting, airtime) without spamming multiplier jumps.
   */
  addContinuous(label, deltaPoints, { tone = "amber" } = {}) {
    const pts = Number(deltaPoints) || 0;
    if (pts <= 0) return;
    this.active = true;
    this.brokenFlashSec = 0;
    this.bankedFlashSec = 0;
    this.basePoints += pts;
    this.timerSec = Math.max(this.timerSec, STYLE_CHAIN_WINDOW_SEC * 0.85);
    if (!this.lastLabel || this.lastLabel === label || this.timerSec < STYLE_CHAIN_WINDOW_SEC * 0.9) {
      this.lastLabel = label;
      this.lastTone = tone;
    }
    this.onChange?.(this.getSnapshot(), { pop: false });
  }

  /**
   * Break the active chain on hard collision.
   */
  breakChain(reason = "CRASH · 체인 종료") {
    if (!this.active || this.basePoints < 20) return false;
    this.active = false;
    this.basePoints = 0;
    this.multiplier = 1;
    this.timerSec = 0;
    this.eventCount = 0;
    this.lastLabel = reason;
    this.lastTone = "danger";
    this.brokenFlashSec = 1.15;
    this.onChange?.(this.getSnapshot(), { pop: true });
    return true;
  }

  /**
   * Step timer; banks points into score when chain window expires cleanly.
   */
  update(dt) {
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    if (this._topSpeedCooldown > 0) this._topSpeedCooldown = Math.max(0, this._topSpeedCooldown - safeDt);
    if (this._lowFlybyCooldown > 0) this._lowFlybyCooldown = Math.max(0, this._lowFlybyCooldown - safeDt);

    if (this.brokenFlashSec > 0) {
      this.brokenFlashSec = Math.max(0, this.brokenFlashSec - safeDt);
      if (this.brokenFlashSec === 0) this.onChange?.(this.getSnapshot(), { pop: false });
    }
    if (this.bankedFlashSec > 0) {
      this.bankedFlashSec = Math.max(0, this.bankedFlashSec - safeDt);
      if (this.bankedFlashSec === 0) this.onChange?.(this.getSnapshot(), { pop: false });
    }

    if (!this.active) return;
    this.timerSec = Math.max(0, this.timerSec - safeDt);
    if (this.timerSec <= 0) {
      const total = Math.round(this.basePoints) * this.multiplier;
      const summary = {
        total,
        basePoints: Math.round(this.basePoints),
        multiplier: this.multiplier,
        eventCount: this.eventCount,
      };
      this.active = false;
      this.basePoints = 0;
      this.multiplier = 1;
      this.eventCount = 0;
      this.lastBankedTotal = total;
      this.lastLabel = `BANKED +${total.toLocaleString("ko-KR")}`;
      this.lastTone = "emerald";
      this.bankedFlashSec = 1.35;
      if (total > 0) this.onBank?.(total, summary);
      this.onChange?.(this.getSnapshot(), { pop: true });
    } else {
      this.onChange?.(this.getSnapshot(), { pop: false });
    }
  }

  sampleVehicleFrame(dt, tele) {
    if (!tele?.active || tele.inWater) return;
    const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    if (tele.drifting && tele.kmh > 34) {
      this._driftAccum += safeDt;
      if (this._driftAccum >= 0.14) {
        const chunk = Math.round(this._driftAccum * 135);
        this._driftAccum = 0;
        this.addContinuous("DRIFT", chunk, { tone: "amber" });
      }
    } else {
      this._driftAccum = 0;
    }

    if (!tele.grounded && tele.airTime > 0.35) {
      this._airAccum += safeDt;
      if (this._airAccum >= 0.16) {
        const chunk = Math.round(this._airAccum * 150);
        this._airAccum = 0;
        this.addContinuous("AIR TIME", chunk, { tone: "cyan" });
      }
    } else {
      this._airAccum = 0;
    }

    if (tele.kmh >= 158 && this._topSpeedCooldown <= 0) {
      this._topSpeedCooldown = 3.2;
      this.addTrick(`TOP SPEED ${tele.kmh} KM/H`, 120, { tone: "cyan", boostMultiplier: true });
    }
  }

  sampleJetFrame(dt, tele) {
    if (!tele?.active) return;
    if (tele.altitude > 4 && tele.altitude < 36 && tele.kmh >= 720 && this._lowFlybyCooldown <= 0) {
      this._lowFlybyCooldown = 3.4;
      this.addTrick(`LOW FLYBY ${tele.altitude}m`, 250, { tone: "amber", boostMultiplier: true });
    }
  }

  getSnapshot() {
    return {
      visible: this.active || this.brokenFlashSec > 0 || this.bankedFlashSec > 0,
      active: this.active,
      basePoints: Math.round(this.basePoints),
      multiplier: this.multiplier,
      totalPreview: Math.round(this.basePoints) * this.multiplier,
      timer01: this.active ? Math.max(0, Math.min(1, this.timerSec / STYLE_CHAIN_WINDOW_SEC)) : 0,
      label: this.lastLabel,
      tone: this.lastTone,
      state: this.brokenFlashSec > 0 ? "broken" : this.bankedFlashSec > 0 ? "banked" : "active",
      lastBankedTotal: this.lastBankedTotal,
    };
  }
}

export class StyleChainHud {
  constructor({ onBank = null } = {}) {
    this.reduceFlashing = false;
    this.el = typeof document !== "undefined" ? document.getElementById("wl-style-chain") : null;
    this.labelEl = typeof document !== "undefined" ? document.getElementById("wl-style-label") : null;
    this.ptsEl = typeof document !== "undefined" ? document.getElementById("wl-style-points") : null;
    this.multEl = typeof document !== "undefined" ? document.getElementById("wl-style-mult") : null;
    this.barEl = typeof document !== "undefined" ? document.getElementById("wl-style-timer-fill") : null;

    this._lastVisible = false;
    this._lastLabel = "";
    this._lastPts = "";
    this._lastMult = "";
    this._lastTone = "";
    this._lastState = "";
    this._lastBarPct = -1;

    this.engine = new StyleChainEngine({
      onBank,
      onChange: (snap, opts) => this._render(snap, opts),
    });
  }

  setReduceFlashing(flag) {
    this.reduceFlashing = Boolean(flag);
    this.el?.classList.toggle("is-reduced-flash", this.reduceFlashing);
  }

  addTrick(label, points, opts) {
    return this.engine.addTrick(label, points, opts);
  }

  breakChain(reason) {
    return this.engine.breakChain(reason);
  }

  sampleVehicleFrame(dt, tele) {
    this.engine.sampleVehicleFrame(dt, tele);
  }

  sampleJetFrame(dt, tele) {
    this.engine.sampleJetFrame(dt, tele);
  }

  update(dt) {
    this.engine.update(dt);
  }

  hide() {
    this.engine.reset();
    if (this.el) this.el.hidden = true;
    this._lastVisible = false;
  }

  _render(snap, { pop = false } = {}) {
    if (!this.el) return;
    if (snap.visible !== this._lastVisible) {
      this.el.hidden = !snap.visible;
      this._lastVisible = snap.visible;
    }
    if (!snap.visible) return;

    if (snap.label !== this._lastLabel) {
      this._lastLabel = snap.label;
      if (this.labelEl) this.labelEl.textContent = snap.label;
    }

    const ptsText = snap.state === "active"
      ? `+${snap.basePoints.toLocaleString("ko-KR")}`
      : snap.state === "banked"
        ? `★ ${snap.lastBankedTotal.toLocaleString("ko-KR")}`
        : "0";
    if (ptsText !== this._lastPts) {
      this._lastPts = ptsText;
      if (this.ptsEl) this.ptsEl.textContent = ptsText;
    }

    const multText = snap.state === "active" ? `×${snap.multiplier}` : snap.state === "banked" ? "OK" : "×0";
    if (multText !== this._lastMult) {
      this._lastMult = multText;
      if (this.multEl) this.multEl.textContent = multText;
    }

    if (snap.tone !== this._lastTone || snap.state !== this._lastState) {
      this._lastTone = snap.tone;
      this._lastState = snap.state;
      this.el.dataset.tone = snap.tone;
      this.el.dataset.state = snap.state;
    }

    const barPct = Math.round(snap.timer01 * 100);
    if (barPct !== this._lastBarPct) {
      this._lastBarPct = barPct;
      if (this.barEl) this.barEl.style.width = `${barPct}%`;
    }

    if (pop && !this.reduceFlashing) {
      this.el.classList.remove("is-pop");
      void this.el.offsetWidth;
      this.el.classList.add("is-pop");
    }
  }
}
