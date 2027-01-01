import assert from "node:assert/strict";
import { ScreenStackModel } from "../../site/src/pages/weeklyland/UiScreenStack.js";
import { StyleChainEngine, STYLE_CHAIN_WINDOW_SEC, STYLE_MAX_MULTIPLIER } from "../../site/src/pages/weeklyland/StyleChainHud.js";
import {
  normalizeDeg360,
  shortestAngleDeltaDeg,
  bearingDegFromDelta,
  computeCompassProjections,
  checkWaypointArrival,
} from "../../site/src/pages/weeklyland/SeoulCompassAndWaypoint.js";
import { applyStickDeadzone } from "../../site/src/pages/weeklyland/GamepadController.js";
import { clampVolume, sliderToGain, selectAdaptiveBgmId, ParkAudioEngine } from "../../site/src/pages/weeklyland/ParkAudioEngine.js";

// 1. UiScreenStack deterministic LIFO stack behavior
{
  const stack = new ScreenStackModel();
  assert.equal(stack.size, 0);
  stack.push({ id: "game-menu" });
  stack.push({ id: "perf-panel" });
  assert.equal(stack.size, 2);
  assert.equal(stack.top().id, "perf-panel");

  // Re-pushing existing moves it to top without duplicates
  stack.push({ id: "game-menu" });
  assert.equal(stack.size, 2);
  assert.deepEqual(stack.ids(), ["perf-panel", "game-menu"]);

  const popped = stack.pop();
  assert.equal(popped.id, "game-menu");
  assert.equal(stack.top().id, "perf-panel");

  stack.remove("perf-panel");
  assert.equal(stack.size, 0);
  assert.equal(stack.pop(), null);
}

// 2. StyleChainEngine multiplier cap, banking & crash break
{
  let bankedTotal = 0;
  const chain = new StyleChainEngine({
    onBank: (total) => { bankedTotal += total; },
  });

  for (let i = 0; i < 12; i++) {
    chain.addTrick("NEAR MISS", 100);
  }
  const snap = chain.getSnapshot();
  assert.equal(snap.active, true);
  assert.equal(snap.basePoints, 1200);
  assert.equal(snap.multiplier, STYLE_MAX_MULTIPLIER);

  // Advance timer past window in 0.1s frame steps -> banks total = basePoints * multiplier
  for (let i = 0; i < Math.ceil((STYLE_CHAIN_WINDOW_SEC + 0.2) / 0.1); i++) {
    chain.update(0.1);
  }
  assert.equal(bankedTotal, 1200 * STYLE_MAX_MULTIPLIER);
  assert.equal(chain.getSnapshot().active, false);

  // Crash breaks active chain without banking
  const prevBanked = bankedTotal;
  chain.addTrick("DRIFT BOOST", 250);
  assert.equal(chain.breakChain(), true);
  for (let i = 0; i < Math.ceil((STYLE_CHAIN_WINDOW_SEC + 0.2) / 0.1); i++) {
    chain.update(0.1);
  }
  assert.equal(bankedTotal, prevBanked);
}

// 3. Open-world compass angle wrapping, projection & waypoint arrival
{
  assert.equal(normalizeDeg360(-90), 270);
  assert.equal(normalizeDeg360(450), 90);
  assert.equal(shortestAngleDeltaDeg(350, 10), 20);
  assert.equal(shortestAngleDeltaDeg(10, 350), -20);
  assert.equal(Math.round(bearingDegFromDelta(0, -100)), 0);   // North (-Z)
  assert.equal(Math.round(bearingDegFromDelta(100, 0)), 90);   // East (+X)
  assert.equal(Math.round(bearingDegFromDelta(0, 100)), 180);  // South (+Z)
  assert.equal(Math.round(bearingDegFromDelta(-100, 0)), 270); // West (-X)

  const markers = [
    { id: "far-north", label: "광화문", x: 0, z: -500 },
    { id: "behind-south", label: "사당", x: 0, z: 500 },
    { id: "pinned-east", label: "목적지", x: 800, z: 0, pinned: true },
  ];
  const proj = computeCompassProjections({ x: 0, z: 0 }, 0, markers, { halfFovDeg: 75, maxMarkers: 4 });
  assert.equal(proj[0].id, "pinned-east");
  assert.equal(proj[0].outOfView, true); // 90 deg > 75 deg -> clamped to right edge
  assert.equal(proj[0].normX, 100);
  assert.equal(proj.some((p) => p.id === "far-north" && Math.abs(p.normX - 50) < 0.2), true);
  assert.equal(proj.some((p) => p.id === "behind-south"), false);

  assert.equal(checkWaypointArrival({ x: 100, z: 100 }, { x: 112, z: 112 }, 24), true);
  assert.equal(checkWaypointArrival({ x: 100, z: 100 }, { x: 140, z: 140 }, 24), false);
}

// 4. Gamepad deadzone clamping
{
  assert.equal(applyStickDeadzone(0.10), 0);
  assert.equal(applyStickDeadzone(-0.13), 0);
  assert.equal(applyStickDeadzone(1.0), 1);
  assert.equal(applyStickDeadzone(-1.0), -1);
  assert.ok(applyStickDeadzone(0.57) > 0.45 && applyStickDeadzone(0.57) < 0.55);
}

// 5. ParkAudioEngine volume clamping, exponential slider curve, adaptive BGM selection & saved-mute respect
{
  assert.equal(clampVolume(1.5), 1);
  assert.equal(clampVolume(-0.2), 0);
  assert.equal(clampVolume(NaN, 0.75), 0.75);
  assert.equal(sliderToGain(0), 0.0001);
  assert.equal(sliderToGain(1), 1);
  assert.ok(Math.abs(sliderToGain(0.5) - 0.25) < 0.001, "Exponential slider^2 curve expected");

  assert.equal(selectAdaptiveBgmId({ isNight: false, isRacing: false, isFlying: false }), "bgm_seoul_day");
  assert.equal(selectAdaptiveBgmId({ isNight: true, isRacing: false, isFlying: false }), "bgm_seoul_night");
  assert.equal(selectAdaptiveBgmId({ isNight: false, isRacing: true, isFlying: false }), "bgm_seoul_race");
  assert.equal(selectAdaptiveBgmId({ isNight: true, isRacing: false, isFlying: true }), "bgm_seoul_race");

  const audio = new ParkAudioEngine();
  audio._prefs.muted = true;
  assert.equal(audio.unlockFromUserGesture({ respectSavedMute: true }), false);
  assert.equal(audio.enabled, false);

  audio._prefs.muted = false;
  assert.equal(audio.unlockFromUserGesture({ respectSavedMute: true }), true);
  assert.equal(audio.enabled, true);
  assert.equal(audio.setChannelVolume("music", 0.6), 0.6);
}

console.log("[PASS] Game UI/UX & Game Feel unit tests passed (ScreenStack, StyleChain, Compass/Waypoint, Gamepad, AudioPrefs)");
