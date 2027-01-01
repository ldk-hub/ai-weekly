import * as THREE from "three";

/**
 * Pure deterministic hit-stop & real-time trauma decay step (unit-tested in Node).
 * Ensures trauma always decays to 0 even during hit-stop freezes and restores timeScale to 1.0.
 */
export function stepHitStopAndTrauma(state, realDt, { reducedMotion = false } = {}) {
  const safeDt = Number.isFinite(realDt) ? Math.max(0, Math.min(0.05, realDt)) : 0;
  const decay = Number.isFinite(state.traumaDecay) ? Math.max(0.1, state.traumaDecay) : 1.9;
  if (reducedMotion) {
    state.hitStopTimer = 0;
    state.trauma = 0;
    return { simDt: safeDt, timeScale: 1.0, shake: 0 };
  }
  let timeScale = 1.0;
  if (state.hitStopTimer > 0) {
    state.hitStopTimer = Math.max(0, state.hitStopTimer - safeDt);
    timeScale = state.hitStopTimer > 0 ? Math.max(0.05, Math.min(1.0, state.hitStopScale || 0.16)) : 1.0;
  }
  if (state.trauma > 0) {
    state.trauma = Math.max(0, state.trauma - safeDt * decay);
  }
  return {
    simDt: safeDt * timeScale,
    timeScale,
    shake: state.trauma * state.trauma,
  };
}

/**
 * Unified 4-Mode 3D Park Camera Controller
 * - guest_third: Smooth 3rd-person avatar follow with orbit & zoom
 * - ride_pov: 1st-person coaster/ride seat POV synced to banked track up-vector
 * - ride_chase: 3rd-person dynamic chase camera behind coaster train
 * - drone / architect: Free Planet-Coaster god camera (WASD pan + right-drag orbit/pitch + zoom)
 */
export class ParkCameraRig {
  constructor(domElement, aspect = 16 / 9) {
    this.domElement = domElement;
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.2, 6800);
    this.worldBound = 2270;

    this.mode = "guest_third"; // guest_third | drone | architect | ride_pov | ride_windshield | ride_cabin | ride_chase
    this.rideLookYaw = 0;
    this.targetRideLookYaw = 0;
    this.rideLookPitch = 0;
    this.targetRideLookPitch = 0;
    this.azimuth = 0.0;
    this.targetAzimuth = 0.0;
    this.pitch = 0.42;
    this.targetPitch = 0.42;
    this.distance = 16.5;
    this.targetDistance = 16.5;

    this.focus = new THREE.Vector3(0, 1.8, 124);
    this.targetFocus = new THREE.Vector3(0, 1.8, 124);
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._smoothedUp = new THREE.Vector3(0, 1, 0);
    this._lookTarget = new THREE.Vector3();
    this._jetChaseOffset = new THREE.Vector3();
    this._hasJetChaseOffset = false;

    this.isOrbitDragging = false;
    this.isPanDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this._touchPointers = new Map();
    this._pinchDist = 0;
    this._touchStartPos = null;
    this._justDragged = false;

    this.trauma = 0;
    this.shakeScale = 1.0;
    this.hitStopTimer = 0;
    this.hitStopScale = 0.16;
    this.traumaDecay = 1.9;
    this._lastRealDt = 0.016;
    this._bankRoll = 0;
    this.boostFovFactor = 0;
    this._boostPadPunch = 0;
    this._speedFovFactor = 0;
    this._baseFov = 52;
    this._shakeTime = 0;
    this._reducedMotion = typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false
      : false;

    this._bindEvents();
  }

  setShakeScale(scale01 = 1.0) {
    const s = Number(scale01);
    this.shakeScale = Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : 1.0;
  }

  getMotionScale() {
    return this._reducedMotion ? 0 : this.shakeScale;
  }

  addTrauma(amount = 0.25) {
    if (this._reducedMotion || this.shakeScale <= 0.001) return;
    const safe = Number.isFinite(amount) ? amount : 0;
    this.trauma = Math.max(0, Math.min(1, this.trauma + safe));
  }

  triggerHitStop(durationSec = 0.045, slowScale = 0.16) {
    if (this._reducedMotion) return;
    const dur = Number.isFinite(durationSec) ? Math.max(0, Math.min(0.18, durationSec)) : 0;
    this.hitStopTimer = Math.max(this.hitStopTimer, dur);
    this.hitStopScale = Math.max(0.05, Math.min(0.8, Number(slowScale) || 0.16));
  }

  getSimDt(realDt) {
    this._lastRealDt = Number.isFinite(realDt) ? Math.max(0, Math.min(0.05, realDt)) : 0.016;
    const res = stepHitStopAndTrauma(this, this._lastRealDt, { reducedMotion: this._reducedMotion });
    return res.simDt;
  }

  setSpeedBoostFactor(factor01 = 0) {
    const clamped = Number.isFinite(factor01) ? Math.max(0, Math.min(1, factor01)) : 0;
    this.boostFovFactor = clamped;
  }

  triggerBoostPadPulse(intensity = 1.0) {
    const safe = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 1.0;
    this._boostPadPunch = Math.max(this._boostPadPunch, safe);
    this.addTrauma(0.14 * safe);
  }

  consumeJustDragged() {
    if (!this._justDragged) return false;
    this._justDragged = false;
    return true;
  }

  setWorldSize(size) {
    this.worldBound = Math.max(140, (size || 4600) * 0.5 - 30);
  }

  setAspect(w, h) {
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  recenterRideLook() {
    this.targetRideLookYaw = 0;
    this.targetRideLookPitch = 0;
  }

  isRideLookOffset() {
    return (
      (this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin") &&
      (Math.abs(this.targetRideLookYaw) > 0.04 || Math.abs(this.targetRideLookPitch) > 0.04)
    );
  }

  setMode(nextMode) {
    this.mode = nextMode;
    this._hasJetChaseOffset = false;
    this.rideLookYaw = 0;
    this.targetRideLookYaw = 0;
    this.rideLookPitch = 0;
    this.targetRideLookPitch = 0;
    if (nextMode === "drone" || nextMode === "architect") {
      this.targetPitch = Math.max(0.32, Math.min(1.26, this.targetPitch));
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance, 24, 420);
      this._baseFov = 48;
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "ride_pov") {
      this._baseFov = 62;
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "ride_windshield") {
      this._baseFov = 70;
      this.camera.fov = 70;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "ride_cabin") {
      this._baseFov = 64;
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "jet_chase") {
      this.targetDistance = 17.6;
      this.targetPitch = 0.16;
      this._baseFov = 60;
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "jet_cockpit") {
      this._baseFov = 74;
      this.camera.fov = 74;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "car_chase") {
      this.targetDistance = 5.45;
      this.targetPitch = 0.155;
      this._baseFov = 56;
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "car_hood") {
      this._baseFov = 68;
      this.camera.fov = 68;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "car_far") {
      this.targetDistance = 8.4;
      this.targetPitch = 0.225;
      this._baseFov = 54;
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
    } else if (nextMode === "ride_chase") {
      this._baseFov = 58;
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    } else {
      this.targetDistance = 15.5;
      this.targetPitch = 0.38;
      this._baseFov = 52;
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
  }

  focusOn(pos, dist = 68) {
    this.targetFocus.copy(pos);
    this.targetDistance = THREE.MathUtils.clamp(dist, 12, 420);
  }

  getGroundBasis() {
    this._forward.set(-Math.sin(this.azimuth), 0, -Math.cos(this.azimuth)).normalize();
    this._right.set(Math.cos(this.azimuth), 0, -Math.sin(this.azimuth)).normalize();
    return { forward: this._forward, right: this._right };
  }

  _applyDynamicFovAndTrauma(stepDt, fovOffset = 0) {
    const realStep = Math.max(stepDt, this._lastRealDt || stepDt);
    this._shakeTime += realStep;
    if (this._boostPadPunch > 0) {
      this._boostPadPunch = Math.max(0, this._boostPadPunch - realStep * 1.45);
    }
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * this.shakeScale;
      if (shake > 0.001 && !this._reducedMotion) {
        const amp = (this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin" || this.mode === "jet_cockpit" || this.mode === "car_hood") ? 0.06 : 0.28;
        this.camera.position.x += Math.sin(this._shakeTime * 47.0) * amp * shake;
        this.camera.position.y += Math.cos(this._shakeTime * 53.0) * amp * 0.75 * shake;
        this.camera.position.z += Math.sin(this._shakeTime * 41.0) * amp * 0.6 * shake;
      }
    }
    const extraFov = this.mode === "ride_windshield" ? 10 : this.mode === "ride_pov" ? 6 : this.mode === "ride_cabin" ? 2 : this.mode === "car_chase" ? 18 : this.mode === "car_hood" ? 14 : this.mode === "car_far" ? 15 : this.mode === "jet_chase" ? 18 : this.mode === "jet_cockpit" ? 8 : this.mode === "ride_chase" ? 10 : this.mode === "guest_third" ? 6 : 0;
    const isCarMode = this.mode === "car_chase" || this.mode === "car_hood" || this.mode === "car_far";
    const dynamicBoost = isCarMode
      ? Math.min(1.15, Math.max(this.boostFovFactor, this._boostPadPunch * 0.85) + this._speedFovFactor * 0.22)
      : this.boostFovFactor;
    const targetFov = Math.min(82, this._baseFov + extraFov * dynamicBoost + fovOffset);
    if (Number.isFinite(targetFov) && Math.abs(this.camera.fov - targetFov) > 0.05) {
      const blend = fovOffset ? 1 - Math.exp(-22 * stepDt) : Math.min(1, stepDt * 8.5);
      this.camera.fov += (targetFov - this.camera.fov) * blend;
      this.camera.updateProjectionMatrix();
    }
  }

  update(dt, { playerPos, rideSeat, carState, jetState, festivalTarget, panInput, presentationDt }) {
    const stepDt = Math.min(dt, 0.05);
    const damp = 1 - Math.exp(-10 * stepDt);

    if ((this.mode === "jet_chase" || this.mode === "jet_cockpit") && jetState) {
      if (!Number.isFinite(jetState.x) || !Number.isFinite(jetState.y) || !Number.isFinite(jetState.z)) {
        return;
      }
      const heading = Number.isFinite(jetState.heading) ? jetState.heading : 0;
      const pitch = Number.isFinite(jetState.pitch) ? jetState.pitch : 0;
      const bank = Number.isFinite(jetState.bankRoll) ? jetState.bankRoll : 0;
      const abBoost = jetState.abActive ? 1.0 : 0.0;
      const cosP = Math.cos(pitch);
      const fwdX = Math.sin(heading) * cosP;
      const fwdY = Math.sin(pitch);
      const fwdZ = Math.cos(heading) * cosP;
      const { smoothstep } = THREE.MathUtils;
      const progress = jetState.sonicProgress;
      const booming = Number.isFinite(progress);
      const motion = this.getMotionScale();
      const fxDt = Math.max(stepDt, Math.min(0.12, presentationDt ?? stepDt));
      const pushIn = motion * (booming ? 1 - smoothstep(progress, 0.034, 0.125) : (jetState.sonicApproach ?? 0));
      const pullBack = motion * (booming ? smoothstep(progress, 0.044, 0.143) * (1 - smoothstep(progress, 0.24, 0.88)) : 0);

      if (this.mode === "jet_cockpit") {
        const eyeLocal = jetState.cockpitEye || { x: 0, y: 0.9, z: 2.2 };
        const eyePos = this._tmpJetEye || (this._tmpJetEye = new THREE.Vector3());
        eyePos.set(eyeLocal.x, eyeLocal.y, eyeLocal.z);
        if (jetState.rootMatrixWorld) eyePos.applyMatrix4(jetState.rootMatrixWorld);
        else eyePos.set(jetState.x, jetState.y + eyeLocal.y, jetState.z);
        this.camera.position.copy(eyePos);
        this._lookTarget.set(eyePos.x + fwdX * 80, eyePos.y + fwdY * 80, eyePos.z + fwdZ * 80);
        const upRoll = this._reducedMotion ? 0 : THREE.MathUtils.clamp(bank * 0.45, -0.55, 0.55);
        this.camera.up.set(-Math.sin(upRoll) * Math.cos(heading), Math.cos(upRoll), Math.sin(upRoll) * Math.sin(heading)).normalize();
        this.camera.lookAt(this._lookTarget);
        this._applyDynamicFovAndTrauma(fxDt, pullBack * 4 - pushIn * 5);
        return;
      }

      if (festivalTarget) {
        this._frameFestivalFlight(jetState, festivalTarget, fwdX, fwdZ, stepDt);
        return;
      }

      const behindDist = Math.max(10.25, (this.targetDistance || 17.6) + abBoost * 0.9 - pushIn * 8.5 + pullBack * 11.2);
      const liftY = 5.05 - fwdY * 0.7 - pushIn * 1.5 + pullBack * 2.15;
      const sideOffset = (this.camera.aspect < 0.85 ? 4.2 : 6.2) + bank * 0.75 + pushIn * 1.6 + pullBack * 2.6;
      const idealOffset = this._tmpJetCam ??= new THREE.Vector3();
      idealOffset.set(
        -fwdX * behindDist + Math.cos(heading) * sideOffset,
        -fwdY * behindDist + liftY,
        -fwdZ * behindDist - Math.sin(heading) * sideOffset,
      );
      // Smooth the offset around the jet so forward speed cannot widen the framing on its own.
      if (this._hasJetChaseOffset) this._jetChaseOffset.lerp(idealOffset, 1 - Math.exp(-(booming ? 31 : 10) * fxDt));
      else this._jetChaseOffset.copy(idealOffset);
      this._hasJetChaseOffset = true;
      this.camera.position.set(jetState.x, jetState.y, jetState.z).add(this._jetChaseOffset);
      this.camera.position.y = Math.max(4.5, this.camera.position.y);
      const lookAhead = 1.65 - pushIn * 0.95 + pullBack * 1.25;
      this.targetFocus.set(jetState.x + fwdX * lookAhead, jetState.y + fwdY * lookAhead, jetState.z + fwdZ * lookAhead);
      this.focus.copy(this.targetFocus);
      const targetBank = this._reducedMotion ? 0 : THREE.MathUtils.clamp(bank * 0.24 + pullBack * 0.045, -0.26, 0.26);
      this._bankRoll += (targetBank - this._bankRoll) * Math.min(1, stepDt * 6.0);
      this.camera.up.set(-Math.sin(this._bankRoll) * Math.cos(heading), Math.cos(this._bankRoll), Math.sin(this._bankRoll) * Math.sin(heading)).normalize();
      this.camera.lookAt(this.focus);
      this._applyDynamicFovAndTrauma(fxDt, pullBack * 13 - pushIn * 13);
      return;
    }

    if (this.mode === "title_showcase" && carState) {
      if (!Number.isFinite(carState.x) || !Number.isFinite(carState.y) || !Number.isFinite(carState.z)) {
        return;
      }
      // Cinematic boulevard hero framing: stays cleanly on the open road axis (zero building-wall clipping!)
      // with a gentle low-angle breathing sway around the front-3/4 of the hero vehicle
      if (!this.isOrbitDragging && !this._reducedMotion) {
        this._showcaseTime = (this._showcaseTime || 0) + stepDt;
      }
      const sway = this._reducedMotion ? 0 : Math.sin((this._showcaseTime || 0) * 0.42) * 0.22;
      const desiredAz = this.targetAzimuth + sway;
      this.azimuth += (desiredAz - this.azimuth) * Math.min(1, stepDt * 4.5);
      const targetP = THREE.MathUtils.clamp(this.targetPitch || 0.20, 0.12, 0.40);
      this.pitch += (targetP - this.pitch) * Math.min(1, stepDt * 4.5);
      const targetD = THREE.MathUtils.clamp(this.targetDistance || 6.4, 4.8, 10.5);
      this.distance += (targetD - this.distance) * Math.min(1, stepDt * 4.5);

      const horiz = Math.cos(this.pitch) * this.distance;
      const vert = Math.sin(this.pitch) * this.distance;
      const camX = carState.x + Math.sin(this.azimuth) * horiz;
      const camY = Math.max(carState.y + 1.25, carState.y + 0.95 + vert);
      const camZ = carState.z + Math.cos(this.azimuth) * horiz;

      // Subtle screen-right hero placement so the vehicle + boulevard skyline shine beside the floating left dock
      const rightX = Math.cos(this.azimuth);
      const rightZ = -Math.sin(this.azimuth);
      const frameOffset = this.camera.aspect > 1.15 ? 1.15 : 0.0;
      this.targetFocus.set(
        carState.x - rightX * frameOffset,
        carState.y + 1.02,
        carState.z - rightZ * frameOffset
      );
      if (this._snapNextShowcase) {
        this._snapNextShowcase = false;
        this.focus.copy(this.targetFocus);
        this.camera.position.set(camX, camY, camZ);
      } else {
        this.focus.lerp(this.targetFocus, 1 - Math.exp(-6.5 * stepDt));
        this.camera.position.lerp(
          (this._tmpShowcasePos || (this._tmpShowcasePos = new THREE.Vector3())).set(camX, camY, camZ),
          1 - Math.exp(-6.5 * stepDt)
        );
      }
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.focus);
      this._applyDynamicFovAndTrauma(stepDt);
      return;
    }

    if (this.mode === "car_hood" && carState) {
      if (!Number.isFinite(carState.x) || !Number.isFinite(carState.y) || !Number.isFinite(carState.z)) {
        return;
      }
      const rawSpeed = Number.isFinite(carState.speed) ? carState.speed : 0;
      const speed01 = Math.min(1, Math.abs(rawSpeed) / 48);
      this._speedFovFactor += (speed01 - this._speedFovFactor) * Math.min(1, stepDt * 6.5);
      const heading = Number.isFinite(carState.heading) ? carState.heading : 0;
      const driftAngle = Number.isFinite(carState.driftAngle) ? carState.driftAngle : 0;
      const fwdX = Math.sin(heading);
      const fwdZ = Math.cos(heading);
      this.azimuth = heading + Math.PI;
      this.targetAzimuth = this.azimuth;

      const eyeX = carState.x + fwdX * 0.92;
      const eyeY = carState.y + 1.24;
      const eyeZ = carState.z + fwdZ * 0.92;
      this.camera.position.set(eyeX, eyeY, eyeZ);

      const lookYaw = heading + driftAngle * 0.42;
      const lx = Math.sin(lookYaw);
      const lz = Math.cos(lookYaw);
      this.focus.set(eyeX + lx * 32, eyeY - 0.55 + (carState.bodyPitch || 0) * 4.5, eyeZ + lz * 32);
      const targetBank = this._reducedMotion
        ? 0
        : THREE.MathUtils.clamp((carState.bodyRoll || 0) * 0.35 + driftAngle * 0.04, -0.045, 0.045);
      this._bankRoll += (targetBank - this._bankRoll) * Math.min(1, stepDt * 10);
      this.camera.up.set(Math.sin(this._bankRoll), Math.cos(this._bankRoll), 0).normalize();
      this.camera.lookAt(this.focus);
      this._applyDynamicFovAndTrauma(stepDt);
      return;
    }

    if ((this.mode === "car_chase" || this.mode === "car_far") && carState) {
      if (!Number.isFinite(carState.x) || !Number.isFinite(carState.y) || !Number.isFinite(carState.z)) {
        return;
      }
      // Raycity-style low heroic rear chase camera with smooth speed look-ahead, drift framing & boost punch!
      const rawSpeed = Number.isFinite(carState.speed) ? carState.speed : 0;
      const speed01 = Math.min(1, Math.abs(rawSpeed) / 48);
      this._speedFovFactor += (speed01 - this._speedFovFactor) * Math.min(1, stepDt * 6.0);
      const driftSwing = Number.isFinite(carState.driftAngle) ? carState.driftAngle * 0.36 : 0;
      const heading = Number.isFinite(carState.heading) ? carState.heading : 0;
      const velHeading = Number.isFinite(carState.velHeading) ? carState.velHeading : heading;
      const behindAzimuth = heading + Math.PI - driftSwing;
      if (!this.isOrbitDragging && Math.abs(rawSpeed) > 1.2) {
        let diff = ((behindAzimuth - this.targetAzimuth + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.targetAzimuth += diff * Math.min(1, stepDt * (4.4 + speed01 * 5.0));
      }
      this.azimuth += (this.targetAzimuth - this.azimuth) * Math.min(1, stepDt * 10);
      this.pitch += (THREE.MathUtils.clamp(this.targetPitch, 0.10, 0.88) - this.pitch) * damp;
      const boostPullback = (carState.boosting || (carState.driftBoostTimer || 0) > 0) ? 1.15 : 0;
      const padPullback = this._boostPadPunch * 1.1;
      const desiredDist = THREE.MathUtils.clamp(this.targetDistance + speed01 * 1.45 + boostPullback + padPullback, 4.2, 16);
      this.distance += (desiredDist - this.distance) * Math.min(1, stepDt * 6.5);

      const lookYaw = heading + ((velHeading - heading) * 0.35);
      const fwdX = Math.sin(lookYaw);
      const fwdZ = Math.cos(lookYaw);
      const lookAhead = (rawSpeed < -1.0 ? -0.45 : 1.0) * (1.7 + speed01 * 3.4);
      this.targetFocus.set(
        carState.x + fwdX * lookAhead,
        carState.y + 0.86 + speed01 * 0.14,
        carState.z + fwdZ * lookAhead
      );
      this.focus.lerp(this.targetFocus, 1 - Math.exp(-14 * stepDt));

      const horiz = Math.cos(this.pitch) * this.distance;
      const vert = Math.sin(this.pitch) * this.distance;
      this.camera.position.set(
        this.focus.x + Math.sin(this.azimuth) * horiz,
        Math.max(carState.y + 0.98, this.focus.y + vert),
        this.focus.z + Math.cos(this.azimuth) * horiz
      );
      const targetBank = this._reducedMotion
        ? 0
        : THREE.MathUtils.clamp(((carState.driftAngle || 0) * 0.055) + ((carState.bodyRoll || 0) * 0.14), -0.032, 0.032);
      this._bankRoll += (targetBank - this._bankRoll) * Math.min(1, stepDt * 8.0);
      this.camera.up.set(Math.sin(this._bankRoll), Math.cos(this._bankRoll), 0).normalize();
      this.camera.lookAt(this.focus);
      this._applyDynamicFovAndTrauma(stepDt);
      return;
    }

    if ((this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin") && rideSeat) {
      this.rideLookYaw += (this.targetRideLookYaw - this.rideLookYaw) * damp;
      this.rideLookPitch += (this.targetRideLookPitch - this.rideLookPitch) * damp;

      const fwd = rideSeat.tangent.clone().normalize();
      const up = (rideSeat.up || new THREE.Vector3(0, 1, 0)).clone().normalize();
      const right = new THREE.Vector3().crossVectors(fwd, up).normalize();

      if (this.mode === "ride_cabin") {
        // Seated passenger viewpoint looking across carriage toward the platform-side sliding doors
        const doorSign = rideSeat.doorSide === "left" ? -1 : 1;
        const eyePos = rideSeat.position
          .clone()
          .addScaledVector(up, 0.24)
          .addScaledVector(right, -doorSign * 0.42);
        this.camera.position.lerp(eyePos, 1 - Math.exp(-26 * stepDt));
        this.camera.up.set(0, 1, 0);
        const baseDir = right.clone().multiplyScalar(doorSign);
        const cy = Math.cos(this.rideLookYaw);
        const sy = Math.sin(this.rideLookYaw);
        const lookDir = baseDir
          .clone()
          .multiplyScalar(cy)
          .addScaledVector(fwd, sy * doorSign)
          .addScaledVector(up, Math.sin(this.rideLookPitch) - 0.04)
          .normalize();
        this._lookTarget.copy(eyePos).addScaledVector(lookDir, 12);
        this.camera.lookAt(this._lookTarget);
        this._applyDynamicFovAndTrauma(stepDt);
        return;
      }

      // Driver Cab POV (shows full TCMS console & wiper cleanly in lower-third) vs Forward Windshield Panoramic View
      const isWindshield = this.mode === "ride_windshield";
      const eyePos = rideSeat.position
        .clone()
        .addScaledVector(up, isWindshield ? 0.56 : 0.44)
        .addScaledVector(fwd, isWindshield ? 0.85 : 0.04);
      this.camera.position.lerp(eyePos, 1 - Math.exp(-26 * stepDt));
      this._smoothedUp.lerp(up, 1 - Math.exp(-14 * stepDt)).normalize();
      this.camera.up.copy(this._smoothedUp);

      const cy = Math.cos(this.rideLookYaw);
      const sy = Math.sin(this.rideLookYaw);
      const basePitch = isWindshield ? -0.04 : -0.145;
      const lookDir = fwd
        .clone()
        .multiplyScalar(cy)
        .addScaledVector(right, sy)
        .addScaledVector(up, Math.sin(this.rideLookPitch + basePitch))
        .normalize();
      this._lookTarget.copy(eyePos).addScaledVector(lookDir, 18);
      this.camera.lookAt(this._lookTarget);
      this._applyDynamicFovAndTrauma(stepDt);
      return;
    }

    if (this.mode === "ride_chase" && rideSeat) {
      if (rideSeat.underground) {
        // Keep chase camera cleanly inside the fluorescent-lit underground tunnel (never clip through ground!)
        const eyePos = rideSeat.position.clone().addScaledVector(rideSeat.up, 0.52).addScaledVector(rideSeat.tangent, 0.35);
        this.camera.position.lerp(eyePos, 1 - Math.exp(-26 * stepDt));
        this.camera.up.set(0, 1, 0);
        this._lookTarget.copy(eyePos).addScaledVector(rideSeat.tangent, 18);
        this.camera.lookAt(this._lookTarget);
        this._applyDynamicFovAndTrauma(stepDt);
        return;
      }
      // Dynamic orbitable 3/4 action cam showing the seated rider's face, pose, and ride motion!
      this.azimuth += (this.targetAzimuth - this.azimuth) * damp;
      this.pitch += (this.targetPitch - this.pitch) * damp;
      const chaseDist = THREE.MathUtils.clamp(this.distance, 3.8, 12.0);
      this.distance += (THREE.MathUtils.clamp(this.targetDistance, 3.8, 12.0) - this.distance) * damp;

      // Default offset is side-front 3/4 view (55 deg) so player clearly sees bent seated knees, lapbar, arms & face!
      const fwd = rideSeat.tangent;
      const up = rideSeat.up || new THREE.Vector3(0, 1, 0);
      const side = new THREE.Vector3().crossVectors(up, fwd).normalize();
      const yawOff = this.azimuth;
      const cY = Math.cos(yawOff);
      const sY = Math.sin(yawOff);
      const camDir = new THREE.Vector3()
        .addScaledVector(fwd, cY * 0.55 - sY * 0.83)
        .addScaledVector(side, sY * 0.55 + cY * 0.83)
        .normalize();

      const desiredPos = rideSeat.position
        .clone()
        .addScaledVector(camDir, chaseDist)
        .addScaledVector(new THREE.Vector3(0, 1, 0), 1.15 + Math.sin(this.pitch) * 1.1);

      this.camera.position.lerp(desiredPos, 1 - Math.exp(-11 * stepDt));
      this.camera.up.set(0, 1, 0);
      this._lookTarget.copy(rideSeat.position).addScaledVector(up, 0.08);
      this.camera.lookAt(this._lookTarget);
      this._applyDynamicFovAndTrauma(stepDt);
      return;
    }

    this.camera.up.set(0, 1, 0);

    if (this.mode === "guest_third" && playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      this.targetFocus.set(playerPos.x, playerPos.y + 1.5, playerPos.z);
    } else if ((this.mode === "drone" || this.mode === "architect") && panInput) {
      const moveX = (panInput.right ? 1 : 0) - (panInput.left ? 1 : 0);
      const moveZ = (panInput.forward ? 1 : 0) - (panInput.backward ? 1 : 0);
      if (moveX !== 0 || moveZ !== 0) {
        const { forward, right } = this.getGroundBasis();
        const panSpeed = (panInput.sprint ? 160 : 78) * stepDt;
        this.targetFocus.addScaledVector(forward, moveZ * panSpeed);
        this.targetFocus.addScaledVector(right, moveX * panSpeed);
        this.targetFocus.x = THREE.MathUtils.clamp(this.targetFocus.x, -this.worldBound, this.worldBound);
        this.targetFocus.z = THREE.MathUtils.clamp(this.targetFocus.z, -this.worldBound, this.worldBound);
      }
    }

    this.azimuth += (this.targetAzimuth - this.azimuth) * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;
    this.distance += (this.targetDistance - this.distance) * damp;
    this.focus.lerp(this.targetFocus, damp);

    const horiz = Math.cos(this.pitch) * this.distance;
    const vert = Math.sin(this.pitch) * this.distance;
    this.camera.position.set(
      this.focus.x + Math.sin(this.azimuth) * horiz,
      Math.max(1.2, this.focus.y + vert),
      this.focus.z + Math.cos(this.azimuth) * horiz
    );
    this.camera.lookAt(this.focus);
    this._applyDynamicFovAndTrauma(stepDt);
  }

  _frameFestivalFlight(jet, target, fwdX, fwdZ, dt) {
    const outward = this._festivalOutward ??= new THREE.Vector3();
    const desired = this._festivalCamera ??= new THREE.Vector3();
    const toJet = this._festivalJetSight ??= new THREE.Vector3();
    outward.set(jet.x - target.x, 0, jet.z - target.z).normalize();
    const portrait = this.camera.aspect < 0.85;
    const trailing = portrait ? 3.5 : 5;
    desired.set(jet.x - fwdX * trailing, jet.y + 4.6, jet.z - fwdZ * trailing);
    desired.addScaledVector(outward, portrait ? 32 : 22);
    // Skip interpolation on entry from a different district, then follow the moving pair.
    if (this.camera.position.distanceToSquared(desired) > 42 * 42) this.camera.position.copy(desired);
    else this.camera.position.lerp(desired, 1 - Math.exp(-9 * dt));
    this._jetChaseOffset.set(this.camera.position.x - jet.x, this.camera.position.y - jet.y, this.camera.position.z - jet.z);
    this._hasJetChaseOffset = true;
    toJet.set(jet.x, jet.y + 1.6, jet.z).sub(this.camera.position).normalize();
    this._lookTarget.copy(target).sub(this.camera.position).normalize().lerp(toJet, portrait ? 0.61 : 0.43).normalize();
    this.targetFocus.copy(this.camera.position).addScaledVector(this._lookTarget, 80);
    this.focus.copy(this.targetFocus);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.focus);
    this._applyDynamicFovAndTrauma(dt);
  }

  _bindEvents() {
    this._onContext = (ev) => ev.preventDefault();
    this._onPointerDown = (ev) => {
      if (ev.pointerType === "touch") {
        this._touchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (this._touchPointers.size === 1) {
          this._touchStartPos = { x: ev.clientX, y: ev.clientY };
          this.lastX = ev.clientX;
          this.lastY = ev.clientY;
          this._justDragged = false;
        } else if (this._touchPointers.size === 2) {
          const pts = [...this._touchPointers.values()];
          this._pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          this._justDragged = true;
        }
        return;
      }

      const isCabLook = this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin";
      if (ev.button === 2 || (ev.button === 0 && (ev.altKey || isCabLook))) {
        this.isOrbitDragging = true;
        this.lastX = ev.clientX;
        this.lastY = ev.clientY;
        this.domElement.setPointerCapture?.(ev.pointerId);
      } else if (ev.button === 1) {
        this.isPanDragging = true;
        this.lastX = ev.clientX;
        this.lastY = ev.clientY;
        this.domElement.setPointerCapture?.(ev.pointerId);
      }
    };
    this._onPointerMove = (ev) => {
      if (ev.pointerType === "touch" && this._touchPointers.has(ev.pointerId)) {
        this._touchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (this._touchPointers.size === 1) {
          const dx = ev.clientX - this.lastX;
          const dy = ev.clientY - this.lastY;
          this.lastX = ev.clientX;
          this.lastY = ev.clientY;
          if (this._touchStartPos && Math.hypot(ev.clientX - this._touchStartPos.x, ev.clientY - this._touchStartPos.y) > 8) {
            this._justDragged = true;
          }
          const isCabLook = this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin";
          if (this._justDragged && isCabLook) {
            this.targetRideLookYaw = THREE.MathUtils.clamp(this.targetRideLookYaw - dx * 0.006, -1.15, 1.15);
            this.targetRideLookPitch = THREE.MathUtils.clamp(this.targetRideLookPitch - dy * 0.0045, -0.35, 0.42);
          } else if (this._justDragged) {
            this.targetAzimuth -= dx * 0.0085;
            this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0065, 0.14, 1.32);
          }
        } else if (this._touchPointers.size === 2 && this.mode !== "ride_pov" && this.mode !== "ride_windshield" && this.mode !== "ride_cabin") {
          const pts = [...this._touchPointers.values()];
          const nextDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this._pinchDist > 0) {
            const delta = this._pinchDist - nextDist;
            const minD = this.mode === "ride_chase" ? 3.8 : this.mode === "guest_third" ? 6 : 12;
            const maxD = this.mode === "ride_chase" ? 12 : this.mode === "guest_third" ? 56 : 420;
            this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + delta * 0.08, minD, maxD);
          }
          this._pinchDist = nextDist;
          this._justDragged = true;
        }
        return;
      }

      const dx = ev.clientX - this.lastX;
      const dy = ev.clientY - this.lastY;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;

      if (this.isOrbitDragging) {
        const isCabLook = this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin";
        if (isCabLook) {
          if (Math.hypot(dx, dy) > 1.5) this._justDragged = true;
          this.targetRideLookYaw = THREE.MathUtils.clamp(this.targetRideLookYaw - dx * 0.0055, -1.15, 1.15);
          this.targetRideLookPitch = THREE.MathUtils.clamp(this.targetRideLookPitch - dy * 0.0042, -0.35, 0.42);
        } else {
          this.targetAzimuth -= dx * 0.007;
          this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.006, 0.14, 1.32);
        }
      } else if (this.isPanDragging && (this.mode === "drone" || this.mode === "architect")) {
        const { forward, right } = this.getGroundBasis();
        const scale = this.distance * 0.0022;
        this.targetFocus.addScaledVector(right, -dx * scale);
        this.targetFocus.addScaledVector(forward, dy * scale);
      }
    };
    this._onPointerUp = (ev) => {
      if (ev?.pointerType === "touch") {
        this._touchPointers.delete(ev.pointerId);
        if (this._touchPointers.size < 2) this._pinchDist = 0;
        if (this._touchPointers.size === 0) this._touchStartPos = null;
      }
      this.isOrbitDragging = false;
      this.isPanDragging = false;
    };
    this._onWheel = (ev) => {
      if (this.mode === "ride_pov" || this.mode === "ride_windshield" || this.mode === "ride_cabin") {
        ev.preventDefault();
        this._baseFov = THREE.MathUtils.clamp(this._baseFov + ev.deltaY * 0.02, 42, 78);
        return;
      }
      ev.preventDefault();
      const minD = this.mode === "ride_chase" ? 3.8 : this.mode === "guest_third" ? 6 : 12;
      const maxD = this.mode === "ride_chase" ? 12 : this.mode === "guest_third" ? 56 : 240;
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + ev.deltaY * 0.03, minD, maxD);
    };

    this.domElement.addEventListener("contextmenu", this._onContext);
    this.domElement.addEventListener("pointerdown", this._onPointerDown);
    window.addEventListener("pointermove", this._onPointerMove);
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerUp);
    this.domElement.addEventListener("wheel", this._onWheel, { passive: false });
  }

  dispose() {
    this.domElement.removeEventListener("contextmenu", this._onContext);
    this.domElement.removeEventListener("pointerdown", this._onPointerDown);
    window.removeEventListener("pointermove", this._onPointerMove);
    window.removeEventListener("pointerup", this._onPointerUp);
    window.removeEventListener("pointercancel", this._onPointerUp);
    this.domElement.removeEventListener("wheel", this._onWheel);
  }
}
