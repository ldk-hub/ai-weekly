import assert from "node:assert/strict";
import { getStreetFlowTopology, SeoulStreetFlow, evaluateSignalPhase } from "../../site/src/pages/weeklyland/SeoulStreetFlow.js";

const topology = getStreetFlowTopology();
assert.deepEqual(topology.intersections.map(hub => hub.id), ["gangnam-station", "coex-samseong", "yeouido-station"]);
assert.equal(topology.crosswalks.length, 12);
assert.equal(topology.signalAnchors.length, 12);
for (const hub of topology.intersections) assert.ok(hub.gap < 1.5, `${hub.name}: road paths do not meet`);

const flow = new SeoulStreetFlow();
for (const hub of topology.intersections) {
  const leg = topology.roadLegs.get(hub.ewRoadId).find(item => item.intersectionId === hub.id);
  const driver = { roadId: hub.ewRoadId, dir: leg.dir, s: leg.stopS - leg.dir * 0.4, curSpeed: 1 };
  const phaseTime = local => (local - hub.cycleOffset + 25) % 25;
  flow.setTime(phaseTime(14));
  assert.equal(flow.getSignalState(hub.id, "ew"), "red");
  assert.equal(flow.getCrosswalkState(leg.crosswalkId), "walk");
  assert.equal(flow.vehicleSpeedCap(driver, 8), 0, "stop before the signal");
  assert.equal(flow.vehicleSpeedCap({ ...driver, s: leg.stopS + leg.dir }, 8), 8, "vehicles that crossed the line must clear the junction");
  flow.setTime(phaseTime(4));
  assert.equal(flow.getSignalState(hub.id, "ew"), "green");
  assert.equal(flow.vehicleSpeedCap(driver, 8), 8, "drive after the signal turns green");
  flow.updatePedestrianOccupancy("walker", leg.crosswalkId, true);
  assert.equal(flow.vehicleSpeedCap(driver, 8), 0, "give way even at green if someone is crossing");
  flow.updatePedestrianOccupancy("walker", leg.crosswalkId, false);
  assert.equal(flow.vehicleSpeedCap(driver, 8), 8, "resume when the crosswalk clears");
}
assert.equal(evaluateSignalPhase(24).phase, "all_red_2");
assert.equal(evaluateSignalPhase(25).phase, "ew_green");
for (let i = 0; i < 300; i++) flow.update(0.1);
assert.ok(flow.getDebugSnapshot().intersections.every(hub => Number.isFinite(hub.remainingSec)));
console.log("[PASS] Three Seoul junctions, signal timing, stop lines, pedestrian yielding, and departure");
