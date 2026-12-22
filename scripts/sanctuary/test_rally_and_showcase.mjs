#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  RALLY_START_POSE,
  RALLY_CHECKPOINTS,
  TURBO_PAD_SPOTS,
  computeRallyRank,
  evalCheckpointPass,
  SeoulRallyEngine,
} from "../../site/src/pages/weeklyland/SeoulRallyEngine.js";
import {
  MISSIONS,
  createDefaultQuestState,
  evaluateMissionProgress,
} from "../../site/src/pages/weeklyland/OpenGameCraftEngine.js";
import {
  installOSMLandmask,
  sampleSeoulRiverCarve,
  getClearanceToSeoulRoads,
  isPolygonClearOfRoads,
} from "../../site/src/pages/weeklyland/SeoulMapData.js";
import {
  buildCollisionIndex,
  resolveCarCollisions,
  rectToPolygon,
} from "../../site/src/pages/weeklyland/CarCollision.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

// 1. SeoulRallyEngine Pure Math & State Machine
assert.equal(RALLY_CHECKPOINTS.length, 10, "RALLY_CHECKPOINTS must have exactly 10 gates");
assert.equal(TURBO_PAD_SPOTS.length, 6, "TURBO_PAD_SPOTS must have exactly 6 turbo pads");

assert.equal(computeRallyRank(80, 7600), "S");
assert.equal(computeRallyRank(84, 6100), "S");
assert.equal(computeRallyRank(110, 5200), "A");
assert.equal(computeRallyRank(130, 6600), "A");
assert.equal(computeRallyRank(150, 2000), "B");
assert.equal(computeRallyRank(180, 3600), "B");
assert.equal(computeRallyRank(190, 2000), "C");
assert.equal(computeRallyRank(0, 9999), "C");
assert.equal(computeRallyRank(Number.NaN, 9999), "C");

// Anti-tunneling segment-to-circle test
const sampleGate = RALLY_CHECKPOINTS[0];
assert.equal(
  evalCheckpointPass(
    { x: sampleGate.x - 40, z: sampleGate.z },
    { x: sampleGate.x + 40, z: sampleGate.z },
    sampleGate,
    sampleGate.radius
  ),
  true,
  "Fast segment crossing gate center must pass (anti-tunneling)"
);
assert.equal(
  evalCheckpointPass(
    { x: sampleGate.x - 40, z: sampleGate.z + 30 },
    { x: sampleGate.x + 40, z: sampleGate.z + 30 },
    sampleGate,
    sampleGate.radius
  ),
  false,
  "Segment passing 30m away from gate center must not pass"
);
assert.equal(
  evalCheckpointPass(null, { x: sampleGate.x + 5, z: sampleGate.z }, sampleGate, sampleGate.radius),
  true,
  "Null prevPos within radius must pass"
);

// Engine lifecycle & boost pad impulse in headless Node
{
  const engine = new SeoulRallyEngine(null, null);
  assert.equal(engine.gates.length, 10);
  assert.equal(engine.pads.length, 6);
  const startSnap = engine.start({ skipCountdown: true });
  assert.equal(startSnap.phase, "racing");
  assert.equal(startSnap.gateIndex, 0);

  const pad0 = TURBO_PAD_SPOTS[0];
  const vState = { x: pad0.x, z: pad0.z, speed: 20, nitro: 30, heading: pad0.yaw, grounded: true, drifting: false };
  engine.update(0.03, vState);
  assert.equal(vState.speed, 34, "Boost pad must add +14 speed");
  assert.equal(vState.nitro, 55, "Boost pad must add +25 nitro");

  assert.equal(engine.recordNearMiss(vState), true);
  assert.equal(engine.recordDriftBoost(vState), true);
  const gSnap = engine.triggerGate(0);
  assert.equal(gSnap.gateIndex, 1);
  const finSnap = engine.forceFinish();
  assert.equal(finSnap.phase, "finished");
  assert.ok(["S", "A", "B", "C"].includes(finSnap.rank), `Unexpected rank ${finSnap.rank}`);

  const reSnap = engine.restart({ skipCountdown: false });
  assert.equal(reSnap.phase, "countdown");
  assert.equal(reSnap.gateIndex, 0);
}

// 2. Dry-Road & Zero-Collision Placement for ALL 10 Gates & ALL 6 Turbo Pads
const allSpots = [
  ...RALLY_CHECKPOINTS.map((g) => ({ label: `Gate ${g.index + 1} (${g.id})`, x: g.x, z: g.z })),
  ...TURBO_PAD_SPOTS.map((p) => ({ label: `TurboPad (${p.id})`, x: p.x, z: p.z })),
];
allSpots.push({ label: "RallyStartPose", x: RALLY_START_POSE.x, z: RALLY_START_POSE.z });

// 2a. Pre-OSM landmask water check
for (const sp of allSpots) {
  const preCarve = sampleSeoulRiverCarve(sp.x, sp.z);
  assert.ok(
    preCarve >= -0.05,
    `${sp.label} at (${sp.x}, ${sp.z}) failed pre-mask river carve check: ${preCarve}`
  );
}

// 2b. Install OSM landmask and verify post-mask water + road clearance + zero OSM building overlap
const osmWorld = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/data/seoul_osm_world.json"), "utf8"));
assert.equal(installOSMLandmask(osmWorld), true, "OSM landmask must install cleanly");

const osmPolys = [];
for (const rawB of osmWorld.buildings) {
  if (!Array.isArray(rawB) || rawB.length < 9) continue;
  const h = Number(rawB[0]) || 10;
  if (h < 3.4) continue;
  const pts = [];
  for (let i = 3; i + 1 < rawB.length; i += 2) pts.push([rawB[i], rawB[i + 1]]);
  if (pts.length < 3) continue;
  let cx = 0;
  let cz = 0;
  for (const [px, pz] of pts) {
    cx += px;
    cz += pz;
  }
  cx /= pts.length;
  cz /= pts.length;
  if (sampleSeoulRiverCarve(cx, cz) < -0.05) continue;
  if (pts.some(([px, pz]) => sampleSeoulRiverCarve(px, pz) < -0.05)) continue;
  if (!isPolygonClearOfRoads(pts, 1.4)) continue;
  osmPolys.push({ pts, topY: h });
}
const osmIndex = buildCollisionIndex(osmPolys);

// Key Seoul landmark colliders along Gangnam -> COEX -> Jamsil -> Olympic corridor
// (Mirroring SeoulLandmarkEngine.js placements & footprints)
const landmarkPolys = [
  { id: "lm-gt-tower", x: 436.1, z: 623.8, hw: 7, hd: 7, h: 30 },
  { id: "lm-samsung-1", x: 454, z: 658, hw: 6, hd: 6, h: 42 },
  { id: "lm-samsung-2", x: 472, z: 668, hw: 6, hd: 6, h: 36 },
  { id: "lm-samsung-3", x: 490, z: 662, hw: 6, hd: 6, h: 34 },
  { id: "lm-gfc", x: 644.5, z: 577.2, hw: 8, hd: 7, h: 44 },
  { id: "lm-coex", x: 1040, z: 313, hw: 8, hd: 8, h: 48 },
  { id: "lm-parnas", x: 1068, z: 336, hw: 7, hd: 7, h: 38 },
  { id: "lm-asem", x: 1018, z: 286, hw: 7, hd: 7, h: 37 },
  { id: "lm-coex-hall", x: 1046, z: 354, hw: 14, hd: 10, h: 10 },
  { id: "lm-lotte-tower", x: 1813.4, z: 297.5, hw: 16, hd: 12, h: 112 },
  { id: "lm-lotte-world", x: 1732.1, z: 328.6, hw: 12, hd: 10, h: 16 },
  { id: "lm-olympic-stadium", x: 1290.7, z: 239.8, hw: 24, hd: 20, h: 12 },
].map((lm) => ({
  id: lm.id,
  pts: rectToPolygon(lm.x - lm.hw, lm.x + lm.hw, lm.z - lm.hd, lm.z + lm.hd),
  topY: lm.h,
}));
const lmIndex = buildCollisionIndex(landmarkPolys);

for (const sp of allSpots) {
  const postCarve = sampleSeoulRiverCarve(sp.x, sp.z);
  assert.ok(
    postCarve >= -0.05,
    `${sp.label} at (${sp.x}, ${sp.z}) failed post-OSM river carve check: ${postCarve}`
  );
  const roadClear = getClearanceToSeoulRoads(sp.x, sp.z);
  assert.ok(
    roadClear <= 1.0,
    `${sp.label} at (${sp.x}, ${sp.z}) is off-road (clearance=${roadClear.toFixed(2)} > 1.0)`
  );
  const osmHit = resolveCarCollisions(osmIndex, { x: sp.x, y: 0, z: sp.z, heading: 0, speed: 0 }, 2.2);
  assert.equal(
    osmHit.hit,
    false,
    `${sp.label} at (${sp.x}, ${sp.z}) overlaps an OSM building!`
  );
  const lmHit = resolveCarCollisions(lmIndex, { x: sp.x, y: 0, z: sp.z, heading: 0, speed: 0 }, 2.2);
  assert.equal(
    lmHit.hit,
    false,
    `${sp.label} at (${sp.x}, ${sp.z}) overlaps a Seoul Landmark collider!`
  );
}

// 3. OpenGameCraftEngine 6-Mission Non-Tautological Verification
assert.equal(MISSIONS.length, 6, "MISSIONS must have 6 entries");
const guestSocialMission = MISSIONS.find((m) => m.id === "guest_social");
assert.ok(guestSocialMission, "guest_social mission must exist");
assert.ok(!guestSocialMission.desc.includes("AI 서울 시민"), "guest_social must not require removed AI guests");

const incompleteProbe = evaluateMissionProgress({
  ...createDefaultQuestState(),
  boostUsedCount: 1,
  visitedRealms: ["sunlit-meadow", "tropical-lagoon", "spooky-halloween", "alpine-winter"],
  collectedIds: Array.from({ length: 10 }, (_, i) => `coin-${i}`),
  pavilionOpenedCount: 1,
  guestSocialCount: 0,
  fireworkCount: 1,
});
assert.equal(incompleteProbe.newlyCompleted.length, 5, "Without guestSocialCount, only 5/6 complete");
assert.equal(incompleteProbe.vipJustUnlocked, false);

const completeProbe = evaluateMissionProgress({
  ...createDefaultQuestState(),
  boostUsedCount: 1,
  visitedRealms: ["sunlit-meadow", "tropical-lagoon", "spooky-halloween", "alpine-winter"],
  collectedIds: Array.from({ length: 10 }, (_, i) => `coin-${i}`),
  pavilionOpenedCount: 1,
  guestSocialCount: 1,
  fireworkCount: 1,
});
assert.equal(completeProbe.newlyCompleted.length, 6, "With guestSocialCount=1, all 6/6 missions must complete");
assert.equal(completeProbe.vipJustUnlocked, true, "VIP crown must unlock at 6/6");

// 4. Blender 5.3.0 Showcase GLB Verification
const showcaseGlbs = [
  "site/public/models/showcase/seoul_gp_gate.glb",
  "site/public/models/showcase/turbo_boost_pad.glb",
  "site/public/models/showcase/seoul_trophy_beacon.glb",
];
const glbMetrics = {};
for (const rel of showcaseGlbs) {
  const fullPath = path.join(rootDir, rel);
  assert.ok(fs.existsSync(fullPath), `Missing Blender showcase GLB: ${rel}`);
  const buf = fs.readFileSync(fullPath);
  assert.ok(
    buf.length >= 10 * 1024 && buf.length <= 180 * 1024,
    `${rel} size ${buf.length} bytes out of 10KB-180KB budget`
  );
  assert.equal(buf.toString("utf8", 0, 4), "glTF", `${rel} invalid glTF magic`);
  assert.equal(buf.readUInt32LE(4), 2, `${rel} must be glTF version 2`);

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));

  let totalTris = 0;
  let globalMinY = Infinity;
  let globalMaxY = -Infinity;
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const posAcc = gltf.accessors?.[prim.attributes?.POSITION];
      assert.ok(posAcc?.min && posAcc?.max, `${rel} primitive missing POSITION bounds`);
      for (const v of [...posAcc.min, ...posAcc.max]) {
        assert.ok(Number.isFinite(v), `${rel} non-finite vertex bound`);
      }
      if (posAcc.min[1] < globalMinY) globalMinY = posAcc.min[1];
      if (posAcc.max[1] > globalMaxY) globalMaxY = posAcc.max[1];

      if (Number.isInteger(prim.indices)) {
        totalTris += Math.round((gltf.accessors[prim.indices]?.count || 0) / 3);
      } else {
        totalTris += Math.round((posAcc.count || 0) / 3);
      }
    }
  }
  assert.ok(totalTris > 0 && totalTris < 1500, `${rel} triangle count ${totalTris} must be < 1500`);
  assert.ok(Math.abs(globalMinY) <= 0.05, `${rel} minY must be ~0 (grounded), got ${globalMinY}`);
  glbMetrics[path.basename(rel)] = {
    bytes: buf.length,
    kb: Number((buf.length / 1024).toFixed(2)),
    tris: totalTris,
    minY: Number(globalMinY.toFixed(4)),
    maxY: Number(globalMaxY.toFixed(4)),
  };
}

// 5. Built dist/sanctuary.html + SEO / GEO / Provenance / Docs Checks
const distHtmlPath = path.join(rootDir, "dist/sanctuary.html");
assert.ok(fs.existsSync(distHtmlPath), "dist/sanctuary.html must exist (run npm run build first)");
const distHtml = fs.readFileSync(distHtmlPath, "utf8");

assert.ok(distHtml.includes('class="ssr-snapshot"'), "dist/sanctuary.html must contain .ssr-snapshot");
assert.ok(!distHtml.includes("2D 픽셀 3D 시티"), "Stale '2D 픽셀 3D 시티' metadata must be gone");
assert.ok(!distHtml.includes("3D 스플라인 롤러코스터 빌더"), "Stale '롤러코스터 빌더' JSON-LD must be gone");

const titleMatch = distHtml.match(/<title>([\s\S]*?)<\/title>/i);
assert.ok(titleMatch && titleMatch[1].includes("위클리 서울 3D"), "Title must match Weekly Seoul 3D");
assert.ok(distHtml.includes('property="og:title"'), "Missing og:title");
assert.ok(distHtml.includes('property="og:description"'), "Missing og:description");
assert.ok(distHtml.includes('property="og:image:width" content="1200"'), "Missing og:image:width=1200");
assert.ok(distHtml.includes('property="og:image:height" content="630"'), "Missing og:image:height=630");
assert.ok(distHtml.includes('property="og:image:alt"'), "Missing og:image:alt");
assert.ok(distHtml.includes('name="twitter:card" content="summary_large_image"'), "Missing twitter:card");
assert.ok(distHtml.includes('name="twitter:title"'), "Missing twitter:title");
assert.ok(distHtml.includes('name="twitter:description"'), "Missing twitter:description");
assert.ok(distHtml.includes('name="twitter:image"'), "Missing twitter:image");

const ldBlocks = [...distHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
assert.ok(ldBlocks.length >= 1, "dist/sanctuary.html must contain JSON-LD");
const ldParsed = JSON.parse(ldBlocks[0][1]);
const graphTypes = new Set(
  (ldParsed["@graph"] || []).flatMap((node) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]))
);
assert.ok(graphTypes.has("VideoGame"), "JSON-LD @graph must include VideoGame");
assert.ok(graphTypes.has("BreadcrumbList"), "JSON-LD @graph must include BreadcrumbList");
assert.ok(graphTypes.has("FAQPage"), "JSON-LD @graph must include FAQPage");

// Public discovery & provenance files
const robotsTxt = fs.readFileSync(path.join(rootDir, "site/public/robots.txt"), "utf8");
for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"]) {
  assert.ok(robotsTxt.includes(bot), `robots.txt missing ${bot}`);
}
assert.ok(robotsTxt.includes("llms.txt"), "robots.txt must reference llms.txt");

const llmsTxt = fs.readFileSync(path.join(rootDir, "site/public/llms.txt"), "utf8");
assert.ok(llmsTxt.includes("/sanctuary") && llmsTxt.includes("그랑프리"), "llms.txt must describe Seoul GP & /sanctuary");

const sitemapXml = fs.readFileSync(path.join(rootDir, "site/public/sitemap.xml"), "utf8");
assert.ok(sitemapXml.includes("/sanctuary"), "sitemap.xml must include /sanctuary");

const ardJson = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/.well-known/ard.json"), "utf8"));
assert.ok(
  (ardJson.entries || []).some((e) => String(e.url || "").endsWith("/sanctuary")),
  "ard.json must include /sanctuary interactive entry"
);

const provenance = JSON.parse(fs.readFileSync(path.join(rootDir, "site/public/models/ASSET_PROVENANCE.json"), "utf8"));
for (const rel of ["models/showcase/seoul_gp_gate.glb", "models/showcase/turbo_boost_pad.glb", "models/showcase/seoul_trophy_beacon.glb"]) {
  assert.ok(
    (provenance.assets || []).some((a) => a.asset === rel),
    `ASSET_PROVENANCE.json missing ${rel}`
  );
}

const notices = fs.readFileSync(path.join(rootDir, "THIRD_PARTY_NOTICES.md"), "utf8");
for (const name of ["seoul_gp_gate.glb", "turbo_boost_pad.glb", "seoul_trophy_beacon.glb"]) {
  assert.ok(notices.includes(name), `THIRD_PARTY_NOTICES.md missing ${name}`);
}

const docMd = fs.readFileSync(path.join(rootDir, "docs/sanctuary-improvement-showcase.md"), "utf8");
assert.ok(docMd.length > 1500 && docMd.includes("SeoulRallyEngine.js"), "docs/sanctuary-improvement-showcase.md incomplete");

const docHtml = fs.readFileSync(path.join(rootDir, "docs/sanctuary-showcase.html"), "utf8");
assert.ok(docHtml.length > 4000, "docs/sanctuary-showcase.html incomplete");
assert.ok(!/<(script|link)[^>]+src=["']https?:\/\//i.test(docHtml) && !/<link[^>]+href=["']https?:\/\//i.test(docHtml), "sanctuary-showcase.html must have zero external CDN scripts/styles");

console.log("[PASS] Rally, Dry-Road/Collision, Missions, Blender GLBs & SEO/GEO Showcase checks passed:", {
  checkpoints: RALLY_CHECKPOINTS.length,
  turboPads: TURBO_PAD_SPOTS.length,
  osmPolysChecked: osmPolys.length,
  missions: MISSIONS.length,
  glbMetrics,
  jsonLdGraphTypes: [...graphTypes],
});
