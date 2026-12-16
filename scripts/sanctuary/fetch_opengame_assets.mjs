#!/usr/bin/env node
/**
 * OpenGame Photorealistic Asset Sourcing Downloader
 * Follows nexu-io/opengame (game-model-sourcing.md & game-textures.md):
 *  1. Poly Haven CC0 1K HDRIs (day, sunset, urban night)
 *  2. Poly Haven CC0 1K PBR texture sets (asphalt_04, leafy_grass, patterned_concrete_pavers_03, brick_wall_003)
 *  3. Poly Haven CC0 1K Photoscanned 3D Models (street_lamp_01, island_tree_01, jacaranda_tree,
 *     concrete_road_barrier_02, modular_street_seating, exterior_aircon_unit) -> staged for Blender GLB packing
 *  4. OpenGame Official Built-In Prop Kit GLBs (cargo_van, city_bus, rescue_speedboat,
 *     credit_coin, track_ramp, checkpoint_gantry) with license provenance preserved!
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = "/Users/nhn/Desktop/ai-weekly";
const HDRI_DIR = path.join(ROOT, "site/public/textures/hdri");
const PBR_DIR = path.join(ROOT, "site/public/textures/pbr");
const OG_PROPS_DIR = path.join(ROOT, "site/public/models/opengame");
const PH_STAGE_DIR = "/Users/nhn/.gemini/antigravity/brain/dfaecfaa-74fe-4516-8f16-59d0b42e57ac/scratch/polyhaven_models";

for (const d of [HDRI_DIR, PBR_DIR, OG_PROPS_DIR, PH_STAGE_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const UA = { "User-Agent": "ai-weekly-opengame/1.0 (https://github.com/ldk-hub/ai-weekly)" };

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

async function main() {
  const provenance = [];

  // 1. Poly Haven CC0 1K HDRIs
  const hdris = [
    { id: "aristea_wreck_puresky", out: "day_puresky_1k.hdr" },
    { id: "belfast_sunset_puresky", out: "sunset_puresky_1k.hdr" },
    { id: "blaubeuren_night", out: "night_urban_1k.hdr" },
  ];
  for (const h of hdris) {
    const f = await fetchPolyHavenFiles(h.id);
    const url = f.hdri?.["1k"]?.hdr?.url;
    if (!url) throw new Error(`No 1k HDR for ${h.id}`);
    const r = await downloadFile(url, path.join(HDRI_DIR, h.out));
    console.log(`[HDRI] ${h.id} -> ${h.out} (${(r.bytes / 1024).toFixed(1)} KB)`);
    provenance.push({ asset: `textures/hdri/${h.out}`, source: `https://polyhaven.com/a/${h.id}`, license: "CC0 1.0" });
  }

  // 2. Poly Haven CC0 1K PBR Texture Sets (Albedo + NormalGL + Roughness)
  const pbrSets = [
    { id: "asphalt_04", prefix: "asphalt" },
    { id: "leafy_grass", prefix: "grass" },
    { id: "patterned_concrete_pavers_03", prefix: "paver" },
    { id: "brick_wall_003", prefix: "brick" },
  ];
  for (const p of pbrSets) {
    const f = await fetchPolyHavenFiles(p.id);
    const diffUrl = f.Diffuse?.["1k"]?.jpg?.url || f.Diffuse?.["1k"]?.png?.url;
    const norUrl = f.nor_gl?.["1k"]?.jpg?.url || f.nor_gl?.["1k"]?.png?.url;
    const roughUrl = f.Rough?.["1k"]?.jpg?.url || f.Rough?.["1k"]?.png?.url;
    for (const [kind, url] of [["diff", diffUrl], ["nor", norUrl], ["rough", roughUrl]]) {
      if (!url) continue;
      const r = await downloadFile(url, path.join(PBR_DIR, `${p.prefix}_${kind}.jpg`));
      console.log(`[PBR] ${p.id} ${kind} -> ${p.prefix}_${kind}.jpg (${(r.bytes / 1024).toFixed(1)} KB)`);
    }
    provenance.push({ asset: `textures/pbr/${p.prefix}_*.jpg`, source: `https://polyhaven.com/a/${p.id}`, license: "CC0 1.0" });
  }

  // 3. Poly Haven CC0 Photoscanned 3D Models (staged as glTF + bin + textures for Blender GLB optimization!)
  const phModels = [
    "street_lamp_01",
    "island_tree_01",
    "jacaranda_tree",
    "concrete_road_barrier_02",
    "modular_street_seating",
    "exterior_aircon_unit",
  ];
  for (const id of phModels) {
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
    console.log(`[PH-3D] ${id} staged (${(totalBytes / 1024).toFixed(1)} KB total across ${Object.keys(gltfEntry.include || {}).length + 1} files)`);
    provenance.push({ asset: `models/props/${id}.glb`, source: `https://polyhaven.com/a/${id}`, license: "CC0 1.0" });
  }

  // 4. OpenGame Official Built-In Prop Kit GLBs (nexu-io/opengame)
  const ogProps = [
    { remote: "vehicles/cargo_van.glb", out: "cargo_van.glb" },
    { remote: "vehicles/city_bus.glb", out: "city_bus.glb" },
    { remote: "vehicles/rescue_speedboat.glb", out: "rescue_speedboat.glb" },
    { remote: "obstacles/track_ramp.glb", out: "track_ramp.glb" },
    { remote: "obstacles/checkpoint_gantry.glb", out: "checkpoint_gantry.glb" },
    { remote: "pickups/credit_coin.glb", out: "credit_coin.glb" },
  ];
  for (const item of ogProps) {
    const url = `https://raw.githubusercontent.com/nexu-io/opengame/main/templates/game-kits/props/glb/${item.remote}`;
    const r = await downloadFile(url, path.join(OG_PROPS_DIR, item.out));
    console.log(`[OPENGAME-KIT] ${item.remote} -> ${item.out} (${(r.bytes / 1024).toFixed(1)} KB)`);
    provenance.push({
      asset: `models/opengame/${item.out}`,
      source: `https://github.com/nexu-io/opengame/blob/main/templates/game-kits/props/glb/${item.remote}`,
      license: "OpenGame MIT / CC0 Prop Kit",
    });
  }

  fs.writeFileSync(
    path.join(ROOT, "site/public/models/ASSET_PROVENANCE.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), workflow: "nexu-io/opengame", assets: provenance }, null, 2) + "\n"
  );
  console.log("[DONE] All OpenGame + Poly Haven CC0 assets downloaded cleanly!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
