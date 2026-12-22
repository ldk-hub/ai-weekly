# Third-Party Notices

This project is MIT-licensed.

## Clean-Room Isometric Theme Park Engine (`site/src/pages/rct/`)
- All 2:1 dimetric isometric pixel sprites, terrain tiles, coaster tracks, rides, guests, staff, and Windows-style beveled UI assets used in `/sanctuary` (`위클리 타이쿤 · 1999 오리지널 테마파크 시뮬레이터`) are procedurally generated at runtime in clean-room JavaScript (`RctSpriteAtlas.js`, `RctAudio.js`).
- No proprietary binary assets (`g1.dat`, `css1.dat`) or GPL-3.0 sprite packs are bundled in this repository.

## Weekly Seoul Realistic PBR 3D Assets (`site/public/models/`, `site/public/textures/`)
Full machine-readable provenance is maintained in `site/public/models/ASSET_PROVENANCE.json`.

### Poly Haven (CC0 1.0 Universal — Public Domain)
- HDRI Skies: `aristea_wreck_puresky`, `belfast_sunset_puresky`, `blaubeuren_night`, `kloofendal_overcast_puresky` (`rain_overcast_1k.hdr`) (`https://polyhaven.com`)
- Ground/Road/Structural PBR Sets: `asphalt_04`, `leafy_grass`, `patterned_concrete_pavers_03`, `brick_wall_003`, `concrete_wall_008` (`concrete_*`), `blue_metal_plate` (`steel_*`), `gravel_concrete` (`gravel_*`)
- Photoscanned 3D Props & Nature Models (Blender 5.3 WebGL-optimized): `street_lamp_01`, `street_lamp_02`, `korean_public_payphone_01`, `fire_hydrant`, `utility_box_01`, `utility_box_02`, `metal_trash_can`, `outdoor_table_chair_set_01`, `wooden_picnic_table`, `planter_box_01`, `standing_chalkboard_01`, `modular_chainlink_fence`, `modular_street_seating`, `concrete_road_barrier_02`, `exterior_aircon_unit`, `boulder_01`, `shrub_04`, `ocean_buoy`, `pine_sapling_small` (`pine_tree_seoul.glb`), `island_tree_01`, `jacaranda_tree`, `CoffeeCart_01` (`coffee_cart_01.glb`), `modular_wooden_pier` (`wooden_pier.glb`), `lateral_sea_marker` (`river_marker.glb`), `flood_lights` (`stadium_floodlight.glb`), `fir_tree_01` (`fir_tree_seoul.glb`), `water_manhole_cover` (`manhole_cover.glb`)

### Meta Open Sound / Oculus Audio Pack (CC0 1.0 Universal — Public Domain)
- Studio Sound Effects & Loops (`site/public/sanctuary-assets/audio/*.mp3`, 15 tracks listed in `audio_manifest.json`): `https://github.com/facebookincubator/Meta-open-sound` (`corpora/oculus-audio-pack/ogg`, transcoded to compact mono MP3 via FFmpeg for universal WebAudio compatibility).

### KhronosGroup/glTF-Sample-Assets (CC-BY 4.0 International)
- **TrafficCone** (`site/public/models/props/traffic_cone.glb`): Original model & textures © 2024 hinndia (CC-BY 4.0), base textures © 2020 Rob Tuytel / Poly Haven (CC0 1.0). Source: `https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/TrafficCone`. Modified in Blender 5.3 (removed ground plane/bulb/duplicate cone, decimated and WebP-packed).
- **CarConcept** (`site/public/models/cars/lod_seoul-ev.glb`): Model & textures © 2024 Darmstadt Graphics Group GmbH / Eric Chadwick (CC-BY 4.0). Source: `https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept`. Modified in Blender 5.3 (removed emblems/license plate decals, remapped PBR materials, decimated into a lightweight traffic LOD).

### OpenGame Prop Kit & Open-Source Vehicle Models (MIT / CC0)
- OpenGame Built-In Prop Kit (`cargo_van.glb`, `city_bus.glb`, `rescue_speedboat.glb`, `track_ramp.glb`, `checkpoint_gantry.glb`, `credit_coin.glb`, `rooftop_module.glb`): `https://github.com/nexu-io/opengame` (MIT / CC0)
- Debranded Player & Traffic Vehicle Models (`han-v12.glb`, `ray-gt.glb`, `seoul-n.glb`, `seoul-g.glb`, `taxi-turbo.glb` & LODs): derived from MIT-licensed `mrdoob/three.js` (`ferrari.glb`) and `jiaxiantao/3d-car-viewing`, debranded and normalized in Blender 5.3.
- KayKit Adventurers Character Pack (`site/public/assets/models/characters/`): CC0 1.0 by Kay Lousberg (`www.kaylousberg.com`).
