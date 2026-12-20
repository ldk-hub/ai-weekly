#!/usr/bin/env node
/**
 * OpenGame & Realistic Seoul 3D Reference Asset Downloader (Cross-Platform Windows/macOS)
 * Sources 100% free, legally verified photorealistic 3D models & PBR textures:
 *  1. Poly Haven CC0 1.0 HDRIs & Ground PBR texture sets (existing baseline)
 *  2. Poly Haven CC0 1.0 Photoscanned 3D Models (20 urban street, Korean city, park & nature models)
 *  3. KhronosGroup/glTF-Sample-Assets CC-BY 4.0 realistic props & concept vehicle (TrafficCone, CarConcept)
 *  4. OpenGame Official Built-In Prop Kit GLBs (MIT / CC0, including rooftop_module.glb)
 * Writes complete license & source provenance to site/public/models/ASSET_PROVENANCE.json.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const HDRI_DIR = path.join(ROOT, "site/public/textures/hdri");
const PBR_DIR = path.join(ROOT, "site/public/textures/pbr");
const OG_PROPS_DIR = path.join(ROOT, "site/public/models/opengame");
const STAGE_ROOT = process.env.AIW_MODEL_STAGE_DIR || path.join(os.tmpdir(), "aiweekly_3d_stage");
const PH_STAGE_DIR = path.join(STAGE_ROOT, "polyhaven_models");
const KHRONOS_STAGE_DIR = path.join(STAGE_ROOT, "khronos_models");

for (const d of [HDRI_DIR, PBR_DIR, OG_PROPS_DIR, PH_STAGE_DIR, KHRONOS_STAGE_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const UA = { "User-Agent": "ai-weekly-opengame/1.1 (https://github.com/ldk-hub/ai-weekly)" };

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 200) {
    return { skipped: true, bytes: fs.statSync(dest).size };
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return { skipped: false, bytes: buf.length };
}

async function fetchPolyHavenFiles(id) {
  const res = await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA });
  if (!res.ok) throw new Error(`PolyHaven API ${res.status} for ${id}`);
  return res.json();
}

export const NEW_POLYHAVEN_MODELS = [
  { id: "korean_public_payphone_01", out: "korean_public_payphone_01.glb", note: "Authentic Korean street payphone booth" },
  { id: "fire_hydrant", out: "fire_hydrant.glb", note: "Urban cast-iron fire hydrant" },
  { id: "utility_box_02", out: "utility_box_02.glb", note: "Roadside electrical/signal utility cabinet" },
  { id: "metal_trash_can", out: "metal_trash_can.glb", note: "Street perforated metal trash bin" },
  { id: "street_lamp_02", out: "street_lamp_02.glb", note: "Boulevard modern streetlamp variant" },
  { id: "outdoor_table_chair_set_01", out: "outdoor_table_chair_set_01.glb", note: "Sidewalk cafe table & chair set" },
  { id: "wooden_picnic_table", out: "wooden_picnic_table.glb", note: "Hangang & Seoul Forest park picnic table" },
  { id: "planter_box_01", out: "planter_box_01.glb", note: "Plaza & sidewalk planter box" },
  { id: "standing_chalkboard_01", out: "standing_chalkboard_01.glb", note: "Urban cafe sidewalk A-frame sign" },
  { id: "modular_chainlink_fence", out: "modular_chainlink_fence.glb", note: "Urban safety & riverside chainlink fence" },
  { id: "boulder_01", out: "boulder_01.glb", note: "Namsan & Hangang natural landscape boulder" },
  { id: "shrub_04", out: "shrub_04.glb", note: "Photoscanned park & street-tree under-shrub" },
  { id: "ocean_buoy", out: "ocean_buoy.glb", note: "Han River navigation channel buoy" },
  { id: "pine_sapling_small", out: "pine_tree_seoul.glb", note: "Photoscanned conifer/pine for Namsan & Seoul Forest" },
];

const EXISTING_POLYHAVEN_MODELS = [
  "street_lamp_01",
  "island_tree_01",
  "jacaranda_tree",
  "concrete_road_barrier_02",
  "modular_street_seating",
  "exterior_aircon_unit",
];

const KHRONOS_MODELS = [
  {
    id: "traffic_cone",
    remote: "Models/TrafficCone/glTF-Binary/TrafficCone.glb",
    outAsset: "models/props/traffic_cone.glb",
    author: "hinndia (model & textures), Rob Tuytel / Poly Haven (CC0 base textures)",
    license: "CC-BY-4.0 (KhronosGroup/glTF-Sample-Assets)",
  },
  {
    id: "car_concept",
    remote: "Models/CarConcept/glTF-Binary/CarConcept.glb",
    outAsset: "models/cars/lod_seoul-ev.glb",
    author: "Darmstadt Graphics Group GmbH / Eric Chadwick (debranded & LOD-optimized in Blender 5.3)",
    license: "CC-BY-4.0 (KhronosGroup/glTF-Sample-Assets)",
  },
];

async function main() {
  const onlyNew = process.argv.includes("--new-only");
  const provenance = [];

  // 1. Poly Haven CC0 1K HDRIs
  const hdris = [
    { id: "aristea_wreck_puresky", out: "day_puresky_1k.hdr" },
    { id: "belfast_sunset_puresky", out: "sunset_puresky_1k.hdr" },
    { id: "blaubeuren_night", out: "night_urban_1k.hdr" },
  ];
  for (const h of hdris) {
    const dest = path.join(HDRI_DIR, h.out);
    if (!onlyNew || !fs.existsSync(dest)) {
      const f = await fetchPolyHavenFiles(h.id);
      const url = f.hdri?.["1k"]?.hdr?.url;
      if (!url) throw new Error(`No 1k HDR for ${h.id}`);
      const r = await downloadFile(url, dest);
      console.log(`[HDRI] ${h.id} -> ${h.out} (${(r.bytes / 1024).toFixed(1)} KB, skipped=${r.skipped})`);
    }
    provenance.push({ asset: `textures/hdri/${h.out}`, source: `https://polyhaven.com/a/${h.id}`, license: "CC0 1.0" });
  }

  // 2. Poly Haven CC0 1K PBR Texture Sets
  const pbrSets = [
    { id: "asphalt_04", prefix: "asphalt" },
    { id: "leafy_grass", prefix: "grass" },
    { id: "patterned_concrete_pavers_03", prefix: "paver" },
    { id: "brick_wall_003", prefix: "brick" },
  ];
  for (const p of pbrSets) {
    const diffDest = path.join(PBR_DIR, `${p.prefix}_diff.jpg`);
    if (!onlyNew || !fs.existsSync(diffDest)) {
      const f = await fetchPolyHavenFiles(p.id);
      const diffUrl = f.Diffuse?.["1k"]?.jpg?.url || f.Diffuse?.["1k"]?.png?.url;
      const norUrl = f.nor_gl?.["1k"]?.jpg?.url || f.nor_gl?.["1k"]?.png?.url;
      const roughUrl = f.Rough?.["1k"]?.jpg?.url || f.Rough?.["1k"]?.png?.url;
      for (const [kind, url] of [["diff", diffUrl], ["nor", norUrl], ["rough", roughUrl]]) {
        if (!url) continue;
        const r = await downloadFile(url, path.join(PBR_DIR, `${p.prefix}_${kind}.jpg`));
        console.log(`[PBR] ${p.id} ${kind} -> ${p.prefix}_${kind}.jpg (${(r.bytes / 1024).toFixed(1)} KB)`);
      }
    }
    provenance.push({ asset: `textures/pbr/${p.prefix}_*.jpg`, source: `https://polyhaven.com/a/${p.id}`, license: "CC0 1.0" });
  }

  // 3a. Existing Poly Haven CC0 Models (provenance preserved)
  for (const id of EXISTING_POLYHAVEN_MODELS) {
    provenance.push({ asset: `models/props/${id}.glb`, source: `https://polyhaven.com/a/${id}`, license: "CC0 1.0" });
  }

  // 3b. New Poly Haven CC0 Photoscanned 3D Models (staged as glTF 1K + textures for Blender 5.3 GLB packing)
  for (const spec of NEW_POLYHAVEN_MODELS) {
    const id = spec.id;
    const f = await fetchPolyHavenFiles(id);
    const gltfEntry = f.gltf?.["1k"]?.gltf;
    if (!gltfEntry?.url) {
      console.warn(`[WARN] No gltf 1k for ${id}`);
      continue;
    }
    const modelDir = path.join(PH_STAGE_DIR, id);
    fs.mkdirSync(modelDir, { recursive: true });
    await downloadFile(gltfEntry.url, path.join(modelDir, `${id}.gltf`));
    let totalBytes = 0;
    for (const [relPath, meta] of Object.entries(gltfEntry.include || {})) {
      const r = await downloadFile(meta.url, path.join(modelDir, relPath));
      totalBytes += r.bytes;
    }
    console.log(`[PH-3D] ${id} -> ${spec.out} staged (${(totalBytes / 1024).toFixed(1)} KB across ${Object.keys(gltfEntry.include || {}).length + 1} files)`);
    provenance.push({
      asset: `models/props/${spec.out}`,
      source: `https://polyhaven.com/a/${id}`,
      license: "CC0 1.0",
      note: spec.note,
    });
  }

  // 4. Khronos glTF-Sample-Assets (CC-BY 4.0)
  for (const km of KHRONOS_MODELS) {
    const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/${km.remote}`;
    const dest = path.join(KHRONOS_STAGE_DIR, `${km.id}.glb`);
    const r = await downloadFile(url, dest);
    console.log(`[KHRONOS] ${km.id} -> ${dest} (${(r.bytes / 1024).toFixed(1)} KB, skipped=${r.skipped})`);
    provenance.push({
      asset: km.outAsset,
      source: `https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/${km.remote}`,
      author: km.author,
      license: km.license,
    });
  }

  // 5. OpenGame Official Built-In Prop Kit GLBs (MIT / CC0)
  const ogProps = [
    { remote: "vehicles/cargo_van.glb", out: "cargo_van.glb" },
    { remote: "vehicles/city_bus.glb", out: "city_bus.glb" },
    { remote: "vehicles/rescue_speedboat.glb", out: "rescue_speedboat.glb" },
    { remote: "obstacles/track_ramp.glb", out: "track_ramp.glb" },
    { remote: "obstacles/checkpoint_gantry.glb", out: "checkpoint_gantry.glb" },
    { remote: "pickups/credit_coin.glb", out: "credit_coin.glb" },
    { remote: "environment/rooftop_module.glb", out: "rooftop_module.glb" },
  ];
  for (const item of ogProps) {
    const url = `https://raw.githubusercontent.com/nexu-io/opengame/main/templates/game-kits/props/glb/${item.remote}`;
    const r = await downloadFile(url, path.join(OG_PROPS_DIR, item.out));
    console.log(`[OPENGAME-KIT] ${item.remote} -> ${item.out} (${(r.bytes / 1024).toFixed(1)} KB, skipped=${r.skipped})`);
    provenance.push({
      asset: `models/opengame/${item.out}`,
      source: `https://github.com/nexu-io/opengame/blob/main/templates/game-kits/props/glb/${item.remote}`,
      license: "OpenGame MIT / CC0 Prop Kit",
    });
  }

  // 6. Existing debranded MIT cars & project-original facade PBR maps
  provenance.push(
    {
      asset: "models/cars/han-v12.glb (+ lod_han-v12.glb)",
      source: "https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/ferrari.glb (debranded & normalized in Blender 5.3)",
      license: "MIT License",
    },
    {
      asset: "models/cars/ray-gt.glb (+ lod_ray-gt.glb)",
      source: "https://github.com/jiaxiantao/3d-car-viewing (debranded & normalized in Blender 5.3)",
      license: "MIT License",
    },
    {
      asset: "models/cars/seoul-n.glb, taxi-turbo.glb",
      source: "https://github.com/jiaxiantao/3d-car-viewing (debranded & normalized in Blender 5.3)",
      license: "MIT License",
    },
    {
      asset: "models/cars/seoul-g.glb (+ lod_seoul-g.glb)",
      source: "https://github.com/jiaxiantao/3d-car-viewing (debranded & normalized in Blender 5.3)",
      license: "MIT License",
    },
    {
      asset: "models/cars/seoul-bus.glb",
      source: "https://github.com/nexu-io/opengame/blob/main/templates/game-kits/props/glb/vehicles/city_bus.glb (Seoul Blue Bus PBR conversion)",
      license: "OpenGame MIT / CC0 Prop Kit",
    },
    {
      asset: "textures/facades/facade_{glass_blue,glass_gold,korean_apt,granite_office,brick_urban,hanok_palace,luxury_mall}_{diff,nor,rough,emit}.jpg",
      source: "Nano Banana (Gemini Image Generation) + OpenGame game-textures.md toroidal Sobel PBR derivation",
      license: "Project Original",
    }
  );

  fs.writeFileSync(
    path.join(ROOT, "site/public/models/ASSET_PROVENANCE.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), workflow: "nexu-io/opengame + PolyHaven CC0 + Khronos CC-BY-4.0", assets: provenance }, null, 2) + "\n"
  );
  console.log(`[DONE] Staged all realistic free 3D assets cleanly in ${STAGE_ROOT}!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
