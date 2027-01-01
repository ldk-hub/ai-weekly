/**
 * Standard Web Gamepad Controller (Xbox / DualSense / Switch Pro)
 * - Analog left stick steering/pitch with circular deadzone
 * - Analog RT/LT throttle & brake
 * - Edge-triggered gameplay & UI screen-stack navigation (D-pad / A / B / Start)
 * - Automatically toggles `document.body.dataset.inputDevice` ("keyboard" | "gamepad")
 */

const DEADZONE = 0.14;

export function applyStickDeadzone(raw, deadzone = DEADZONE) {
  const v = Number(raw) || 0;
  if (Math.abs(v) <= deadzone) return 0;
  const sign = v < 0 ? -1 : 1;
  return sign * Math.min(1, (Math.abs(v) - deadzone) / (1 - deadzone));
}

export class GamepadController {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.connected = false;
    this.activeDevice = "keyboard";
    this._prevButtons = new Map();
    this._navCooldown = 0;

    this.state = {
      steerX: 0,
      stickY: 0,
      throttle: 0,
      brake: 0,
      boost: false,
      drift: false,
    };

    if (typeof window !== "undefined") {
      this._onConnect = () => {
        this.connected = true;
        this._setDevice("gamepad");
        this.cb.onConnect?.();
      };
      this._onDisconnect = () => {
        this.connected = false;
        this._resetState();
        this._setDevice("keyboard");
      };
      this._onKeyPointer = () => {
        if (this.activeDevice !== "keyboard") this._setDevice("keyboard");
      };
      window.addEventListener("gamepadconnected", this._onConnect);
      window.addEventListener("gamepaddisconnected", this._onDisconnect);
      window.addEventListener("keydown", this._onKeyPointer, { passive: true });
      window.addEventListener("pointerdown", this._onKeyPointer, { passive: true });
    }
  }

  _setDevice(dev) {
    this.activeDevice = dev;
    if (typeof document !== "undefined" && document.body) {
      document.body.dataset.inputDevice = dev;
    }
  }

  _resetState() {
    this.state.steerX = 0;
    this.state.stickY = 0;
    this.state.throttle = 0;
    this.state.brake = 0;
    this.state.boost = false;
    this.state.drift = false;
  }

  _isPressed(gp, idx) {
    const b = gp?.buttons?.[idx];
    return Boolean(b && (b.pressed || b.value > 0.5));
  }

  _wasJustPressed(gp, idx) {
    const now = this._isPressed(gp, idx);
    const prev = Boolean(this._prevButtons.get(idx));
    this._prevButtons.set(idx, now);
    return now && !prev;
  }

  poll(dt, { uiActive = false } = {}) {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return this.state;
    const pads = navigator.getGamepads();
    let gp = null;
    if (pads) {
      for (const p of pads) {
        if (p && p.connected) {
          gp = p;
          break;
        }
      }
    }
    if (!gp) {
      if (this.connected) {
        this.connected = false;
        this._resetState();
      }
      return this.state;
    }

    this.connected = true;
    const lx = applyStickDeadzone(gp.axes?.[0] || 0);
    const ly = applyStickDeadzone(gp.axes?.[1] || 0);
    const rt = gp.buttons?.[7]?.value ?? 0;
    const lt = gp.buttons?.[6]?.value ?? 0;
    const anyInput = Math.abs(lx) > 0.05 || Math.abs(ly) > 0.05 || rt > 0.1 || lt > 0.1 || gp.buttons.some((b) => b?.pressed);
    if (anyInput && this.activeDevice !== "gamepad") {
      this._setDevice("gamepad");
    }

    // Standard mapping: 0=A, 1=B, 2=X, 3=Y, 4=LB, 5=RB, 8=Select/Map, 9=Start/Menu, 12=Up, 13=Down, 14=Left, 15=Right
    const aJust = this._wasJustPressed(gp, 0);
    const bJust = this._wasJustPressed(gp, 1);
    const xJust = this._wasJustPressed(gp, 2);
    const yJust = this._wasJustPressed(gp, 3);
    const lbJust = this._wasJustPressed(gp, 4);
    const rbJust = this._wasJustPressed(gp, 5);
    const selectJust = this._wasJustPressed(gp, 8);
    const startJust = this._wasJustPressed(gp, 9);
    const dUp = this._isPressed(gp, 12);
    const dDown = this._isPressed(gp, 13);
    const dLeft = this._isPressed(gp, 14);
    const dRight = this._isPressed(gp, 15);

    if (this._navCooldown > 0) this._navCooldown = Math.max(0, this._navCooldown - Math.max(0, dt || 0.016));

    if (startJust) {
      this.cb.onMenuToggle?.();
      this._resetState();
      return this.state;
    }

    if (uiActive) {
      this._resetState();
      if (this._navCooldown <= 0) {
        if (dDown || dRight || ly > 0.55 || lx > 0.55) {
          this.cb.onUiMove?.(1);
          this._navCooldown = 0.18;
        } else if (dUp || dLeft || ly < -0.55 || lx < -0.55) {
          this.cb.onUiMove?.(-1);
          this._navCooldown = 0.18;
        }
      }
      if (aJust) this.cb.onUiAccept?.();
      if (bJust) this.cb.onUiBack?.();
      return this.state;
    }

    // Gameplay inputs
    this.state.steerX = lx;
    this.state.stickY = -ly;
    this.state.throttle = rt > 0.08 ? rt : Math.max(0, -ly);
    this.state.brake = lt > 0.08 ? lt : Math.max(0, ly);
    this.state.boost = this._isPressed(gp, 2); // X button
    this.state.drift = this._isPressed(gp, 1); // B button

    if (aJust) this.cb.onJump?.();
    if (yJust) this.cb.onCycleCamera?.();
    if (rbJust || lbJust) this.cb.onCycleVehicle?.(rbJust ? 1 : -1);
    if (selectJust) this.cb.onToggleMap?.();
    if (xJust) this.cb.onBoostTap?.();
    return this.state;
  }

  dispose() {
    if (typeof window !== "undefined") {
      window.removeEventListener("gamepadconnected", this._onConnect);
      window.removeEventListener("gamepaddisconnected", this._onDisconnect);
      window.removeEventListener("keydown", this._onKeyPointer);
      window.removeEventListener("pointerdown", this._onKeyPointer);
    }
  }
}
