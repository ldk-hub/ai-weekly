#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SEOUL_SUBWAY_LINES, installOSMLandmask } from "../../site/src/pages/weeklyland/SeoulMapData.js";
import { buildSubwayTrackSamples } from "../../site/src/pages/weeklyland/SeoulSubwayEngine.js";
import {
  SUBWAY_M_PER_UNIT,
  SEOUL_STATION_META,
  SCENIC_JUMP_PRESETS,
  getStationMeta,
  extractChosung,
  isChosungQuery,
  searchSeoulStations,
  formatDistancePrecision,
  formatClockHMS,
  formatScheduleDelta,
  buildRouteStripWindow,
  resolveTrackZone,
  computeDockingScore,
  createPlayerTrainControl,
  stepPlayerTrainKinematics,
} from "../../site/src/pages/weeklyland/SeoulSubwaySim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
assert.equal(installOSMLandmask(osmWorld), true, "OSM landmask must install cleanly");

const line2 = SEOUL_SUBWAY_LINES.find((l) => l.id === "subway-line-2");
assert.equal(line2.stations.length, 43, "Line 2 must have 43 stations");
const line1 = SEOUL_SUBWAY_LINES.find((line) => line.id === "subway-line-1");
const line1Track = buildSubwayTrackSamples(line1);
for (const code of ["135", "136"]) {
  const stop = line1Track.stationStops.find((station) => station.code === code);
  assert.equal(stop.surface, true);
  assert.ok(stop.trackY > 0 && stop.trackY < 1.2, `${stop.name} must remain at surface grade`);
}
assert.ok(line1Track.stationStops.find((station) => station.code === "133").trackY <= -6, "Line 1 must enter Seoul Station underground");
assert.ok(line1Track.frames.some((frame) => frame.isBridge && frame.pos.y > 7), "Line 1 must retain its Han River crossing");

// 1. Verify ALL 43 Line 2 stations have authentic metadata (en, transfers, doorSide, level, exits)
for (const stn of line2.stations) {
  const meta = SEOUL_STATION_META[String(stn.code)];
  assert.ok(meta, `Missing SEOUL_STATION_META entry for Line 2 station ${stn.code} (${stn.name})`);
  assert.ok(meta.en && meta.en.length >= 3, `Missing English name for ${stn.code}`);
  assert.ok(meta.doorSide === "left" || meta.doorSide === "right", `Invalid doorSide for ${stn.code}`);
  assert.ok(Number.isInteger(meta.exits) && meta.exits >= 2, `Invalid exits for ${stn.code}`);
}
assert.ok(getStationMeta({ code: "216" }).transfers.some((t) => t.id === "8"), "Jamsil must list Line 8 transfer");
assert.ok(getStationMeta({ code: "222" }).transfers.some((t) => t.id === "신분당"), "Gangnam must list Shinbundang transfer");

// 2. Korean Chosung (초성) Search Verification ("ㄱㄴ" -> 강남, "ㅈㅅ" -> 잠실*, "ㅎㄷ" -> 홍대입구)
assert.equal(extractChosung("강남"), "ㄱㄴ");
assert.equal(extractChosung("잠실나루"), "ㅈㅅㄴㄹ");
assert.equal(isChosungQuery("ㄱㄴ"), true);
assert.equal(isChosungQuery("강남"), false);

const gnRes = searchSeoulStations("ㄱㄴ", line2.stations);
assert.ok(gnRes.length >= 1 && gnRes[0].code === "222" && gnRes[0].name === "강남", `Expected 222 강남 first for ㄱㄴ, got ${gnRes[0]?.name}`);

const jsRes = searchSeoulStations("ㅈㅅ", line2.stations);
assert.ok(jsRes.some((s) => s.code === "215") && jsRes.some((s) => s.code === "216") && jsRes.some((s) => s.code === "217"), "ㅈㅅ must match 잠실나루, 잠실, 잠실새내");

const hdRes = searchSeoulStations("ㅎㄷ", line2.stations);
assert.equal(hdRes[0]?.code, "239", "ㅎㄷ must match 239 홍대입구");

const enRes = searchSeoulStations("gangbyeon", line2.stations);
assert.equal(enRes[0]?.code, "214", "English search 'gangbyeon' must match 214 강변");

const codeRes = searchSeoulStations("216", line2.stations);
assert.equal(codeRes[0]?.name, "잠실", "Code search '216' must match 잠실");

// 3. Precision Distance & Clock Formatting
assert.equal(formatDistancePrecision(1240).text, "1,240 m");
assert.equal(formatDistancePrecision(1240).isPrecision, false);
assert.equal(formatDistancePrecision(-0.76).text, "−76 cm");
assert.equal(formatDistancePrecision(-0.76).isPrecision, true);
assert.equal(formatDistancePrecision(0.05).text, "+5 cm");
assert.equal(formatDistancePrecision(0).text, "0 cm");
assert.equal(formatClockHMS(19 * 3600 + 125), "19:02:05");
assert.equal(formatScheduleDelta(5).state, "ontime");
assert.equal(formatScheduleDelta(75).state, "early");
assert.equal(formatScheduleDelta(-40).state, "late");

// 4. 5-Station Route Strip Window Wrapping (Inner +1 and Outer -1)
const sampledL2 = buildSubwayTrackSamples(line2, 720);
const stn201 = sampledL2.stationStops.find((s) => s.code === "201");
const winInner = buildRouteStripWindow(sampledL2.stationStops, stn201, 1, true, 5);
assert.equal(winInner.nodes.length, 5);
assert.equal(winInner.nodes[0].code, "243", "Previous station before 201 (inner) must wrap to 243 충정로");
assert.equal(winInner.nodes[1].code, "201", "Active next station must be index 1 (201 시청)");
assert.equal(winInner.nodes[2].code, "202");

const stn215 = sampledL2.stationStops.find((s) => s.code === "215");
const winJamsil = buildRouteStripWindow(sampledL2.stationStops, stn215, 1, true, 5);
assert.deepEqual(
  winJamsil.nodes.map((n) => n.name),
  ["강변", "잠실나루", "잠실", "잠실새내", "종합운동장"],
  "Jamsil bridge window must match iconic 5-station sequence"
);

// 5. Auto-Pilot Full Station Run: Accelerate -> Cruise -> Precision Stop (<= 25cm) -> Doors Open -> Depart
{
  const ctrl = createPlayerTrainControl({ autoPilot: true, stopAssist: true });
  let distToNextU = 220; // 1,100 m
  const targetStn = { id: "stn-l2-215", code: "215", name: "잠실나루", elevated: true };
  let sawApproaching = false;
  let dockedRecord = null;
  let sawDoorsOpen = false;
  let sawDeparted = false;
  let maxKmh = 0;

  for (let step = 0; step < 3600; step++) {
    const zone = resolveTrackZone({ pos: { x: 1750, y: 8.6, z: 0 } }, targetStn, distToNextU * SUBWAY_M_PER_UNIT, "subway-line-2");
    const res = stepPlayerTrainKinematics(ctrl, {
      distToNextU,
      speedLimitKmh: zone.speedLimitKmh,
      nextStation: targetStn,
      closed: true,
      isRaining: false,
    }, 0.03);
    distToNextU -= res.deltaSUnits;
    if (ctrl.speedKmh > maxKmh) maxKmh = ctrl.speedKmh;
    for (const ev of res.events) {
      if (ev.type === "approaching") sawApproaching = true;
      if (ev.type === "docked") dockedRecord = ev.record;
      if (ev.type === "doors_opening") sawDoorsOpen = true;
      if (ev.type === "departed") sawDeparted = true;
    }
    if (sawDeparted) break;
  }

  assert.ok(maxKmh >= 55 && maxKmh <= 72, `Auto-pilot bridge cruise speed must obey 70 km/h limit, got ${maxKmh.toFixed(1)}`);
  assert.equal(sawApproaching, true, "Auto-pilot must emit approaching event");
  assert.ok(dockedRecord, "Auto-pilot must dock cleanly at target station");
  assert.ok(Math.abs(dockedRecord.errorCm) <= 25, `Auto-pilot stop error must be <= 25cm, got ${dockedRecord.errorCm}cm`);
  assert.ok(dockedRecord.score >= 88, `Auto-pilot docking score must be >= 88, got ${dockedRecord.score}`);
  assert.equal(sawDoorsOpen, true, "Auto-pilot must open doors after docking");
  assert.equal(sawDeparted, true, "Auto-pilot must close doors and depart after dwell");
}

// 6. Manual Driving: Door Interlock & Emergency Brake Comfort Drop
{
  const ctrl = createPlayerTrainControl({ autoPilot: false, stopAssist: true });
  ctrl.doorTargetOpen = true;
  ctrl.doorProgress = 1.0;
  ctrl.doorsOpen = true;
  ctrl.notch = 4; // P4 while doors open -> interlock MUST hold speed at 0!
  stepPlayerTrainKinematics(ctrl, { distToNextU: 200, speedLimitKmh: 80, nextStation: stn215 }, 0.05);
  assert.equal(ctrl.speedKmh, 0, "Door safety interlock must block traction while doors are open");

  // Close doors, accelerate, then pull EB -> comfort must drop with "비상제동"
  ctrl.doorTargetOpen = false;
  ctrl.doorProgress = 0;
  ctrl.doorsOpen = false;
  ctrl.speedKmh = 60;
  ctrl.notch = -7;
  for (let i = 0; i < 15; i++) {
    stepPlayerTrainKinematics(ctrl, { distToNextU: 200, speedLimitKmh: 80, nextStation: stn215 }, 0.04);
  }
  assert.ok(ctrl.comfort < 95, `Emergency brake must reduce ride comfort, got ${ctrl.comfort}`);
  assert.equal(ctrl.comfortReason, "비상제동");
}

// 7. Docking Score Grading & Scenic Presets Integrity
const perfect = computeDockingScore({ errorCm: 5, comfort: 98, deltaSec: 4 });
assert.equal(perfect.grade, "S");
assert.ok(perfect.totalScore >= 98);
const poor = computeDockingScore({ errorCm: 900, comfort: 60, deltaSec: 120 });
assert.equal(poor.grade, "C");
assert.ok(SCENIC_JUMP_PRESETS.length >= 5, "Must define 5+ scenic Line 2/1 jump presets");
for (const p of SCENIC_JUMP_PRESETS) {
  const line = SEOUL_SUBWAY_LINES.find((l) => l.id === p.lineId);
  assert.ok(line, `Preset ${p.id} references unknown line ${p.lineId}`);
  assert.ok(line.stations.some((s) => String(s.code) === String(p.stationCode)), `Preset ${p.id} station ${p.stationCode} missing`);
}

console.log("[PASS] SeoulSubwaySim pure physics, 43-station metadata, Chosung search & Auto-Pilot docking passed:", {
  line2MetaVerified: line2.stations.length,
  chosungGangnam: gnRes[0].name,
  jamsilWindow: winJamsil.nodes.map((n) => n.name),
  perfectScore: perfect,
  scenicPresets: SCENIC_JUMP_PRESETS.length,
});
