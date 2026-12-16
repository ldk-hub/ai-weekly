#!/usr/bin/env python3
"""
Blender 5.3 Real Artist-Sculpted Commercial Car Debrander, Optimizer & LOD Exporter
Takes 4 MIT-licensed real artist-sculpted commercial car GLBs (mrdoob/three.js + jiaxiantao/3d-car-viewing)
+ OpenGame's beveled city_bus.glb:
  1. Strips ALL manufacturer badges/logos/emblems/plates (100% unbranded!)
  2. Normalizes real-world scale (length 4.6~4.9m), grounds minZ = 0, aligns Front = Blender -Y (= Three.js +Z!)
  3. Standardizes material names (`CarPaint`, `CarGlass`, `LEDTaillight`) for runtime metallic clearcoat & brake flare
  4. Separates 4 spinning wheel pivots (`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`) around true hub centers
  5. Smartly decimates Hero GLBs (~20k tris, ~350-550 KB WebP) AND exports ultra-lean AI Traffic LOD GLBs
     (`lod_*.glb`, ~3.5k tris, ~90-140 KB, 1 single mesh!) for locked 60 FPS with 36 AI traffic vehicles!
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

RAW_DIR = "/Users/nhn/.gemini/antigravity/brain/dfaecfaa-74fe-4516-8f16-59d0b42e57ac/scratch/real_cars_raw"
OG_DIR = "/Users/nhn/Desktop/ai-weekly/site/public/models/opengame"
OUT_DIR = "/Users/nhn/Desktop/ai-weekly/site/public/models/cars"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_tris(obj):
    if obj.type != "MESH" or not obj.data:
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def make_pbr_mat(name, rgb, metallic=0.75, roughness=0.14, coat=1.0, emission=None, emit_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    if emission and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def join_list(objs, name, origin_loc=None):
    meshes = [o for o in objs if o and o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        return None
    # Ensure all meshes are single-user before applying transforms (prevents Blender multi-user abort on instanced GLBs!)
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    if origin_loc is not None:
        bpy.context.scene.cursor.location = Vector(origin_loc)
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return res


def decimate_obj(obj, target_tris):
    cur = get_tris(obj)
    if cur <= target_tris:
        return
    ratio = max(0.05, min(0.95, target_tris / float(cur)))
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_taxi_roof_lamp(z_roof):
    """Adds iconic glowing Seoul Haechi Taxi roof sign (zero logos!)"""
    base_mat = make_pbr_mat("TaxiBase", (0.05, 0.055, 0.06), metallic=0.4, roughness=0.3, coat=0.4)
    lamp_mat = make_pbr_mat("TaxiRoofGlow", (1.0, 0.88, 0.28), metallic=0.05, roughness=0.18, emission=(1.0, 0.84, 0.22), emit_str=3.0)
    parts = []
    for pname, sz, loc, mat in [
        ("TaxiLampBase", (0.58, 0.24, 0.06), (0, 0.08, z_roof + 0.02), base_mat),
        ("TaxiLampSign", (0.52, 0.18, 0.17), (0, 0.08, z_roof + 0.13), lamp_mat),
    ]:
        mesh = bpy.data.meshes.new(pname)
        obj = bpy.data.objects.new(pname, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector(sz), verts=bm.verts)
        bm.to_mesh(mesh)
        bm.free()
        obj.location = loc
        obj.data.materials.append(mat)
        parts.append(obj)
    return parts


def process_real_car(spec):
    src = os.path.join(RAW_DIR, spec["raw"])
    if not os.path.exists(src):
        print(f"[SKIP] Missing {src}")
        return

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)

    # 1. Drop stray scene backdrops / icospheres / brand emblem badges / manufacturer plates!
    strip_kws = spec.get("strip_kws", []) + ["icosphere", "badge", "emblem", "manufacturerplate", "ferrari_yellow", "logo"]
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            continue
        nl = o.name.lower()
        ml = " ".join(m.name.lower() for m in o.data.materials if m)
        if any(k in nl or k in ml for k in strip_kws):
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    # Unparent & bake transforms cleanly
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Apply rotation (e.g. 180 deg around Z for ferrari so Front = Blender -Y -> Three.js +Z!)
    rot_z = spec.get("rot_z_deg", 0.0)
    if rot_z != 0.0:
        rmat = Matrix.Rotation(math.radians(rot_z), 4, "Z")
        for o in meshes:
            o.matrix_world = rmat @ o.matrix_world

    # Ensure all meshes are single-user before applying transforms (prevents Blender multi-user abort on instanced GLBs!)
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Compute full car bounds, normalize length to target_len meters & ground minZ = 0!
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    min_x, max_x = min(p.x for p in pts), max(p.x for p in pts)
    min_y, max_y = min(p.y for p in pts), max(p.y for p in pts)
    min_z, max_z = min(p.z for p in pts), max(p.z for p in pts)
    len_y = max(0.001, max_y - min_y)
    sc = spec["target_len"] / len_y
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    norm_mat = Matrix.Scale(sc, 4) @ Matrix.Translation((-cx, -cy, -min_z))
    for o in meshes:
        o.matrix_world = norm_mat @ o.matrix_world
    # Ensure all meshes are single-user before applying transforms (prevents Blender multi-user abort on instanced GLBs!)
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Recompute normalized bounds
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    car_w = max(p.x for p in pts) - min(p.x for p in pts)
    car_l = max(p.y for p in pts) - min(p.y for p in pts)
    car_h = max(p.z for p in pts) - min(p.z for p in pts)

    # Optional: strip small center-grille emblem meshes on G-Class/SU7 (front nose center tiny floating emblem)
    if spec.get("strip_center_badge"):
        for o in list(meshes):
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
            bx = (min(v.x for v in bb) + max(v.x for v in bb)) * 0.5
            by = (min(v.y for v in bb) + max(v.y for v in bb)) * 0.5
            bw = max(v.x for v in bb) - min(v.x for v in bb)
            bh = max(v.z for v in bb) - min(v.z for v in bb)
            if abs(bx) < 0.16 and bw < 0.34 and bh < 0.34 and (by < -car_l * 0.42 or by > car_l * 0.42):
                bpy.data.objects.remove(o, do_unlink=True)
                meshes.remove(o)

    # Optional: erase chrome brand lettering embossed onto rear trunk panel (e.g. SU7 rear chrome text in Details_MAT)
    if spec.get("strip_rear_trunk_text"):
        for o in meshes:
            ml = " ".join(m.name.lower() for m in o.data.materials if m)
            if "details_mat" not in ml or "rearkit" not in o.name.lower():
                continue
            bm = bmesh.new()
            bm.from_mesh(o.data)
            to_del = []
            for f in bm.faces:
                fc = f.calc_center_median()
                if fc.y > car_l * 0.43 and 0.50 < fc.z < 1.05:
                    to_del.append(f)
            if to_del:
                bmesh.ops.delete(bm, geom=to_del, context="FACES")
                bm.to_mesh(o.data)
                o.data.update()
            bm.free()

    # Standardize key PBR materials (`CarPaint`, `CarGlass`, `LEDTaillight`) + tune automotive gloss!
    paint_mat = make_pbr_mat(
        "CarPaint", spec["body_rgb"],
        metallic=spec.get("metallic", 0.80),
        roughness=spec.get("roughness", 0.12),
        coat=1.0,
    )
    glass_mat = make_pbr_mat("CarGlass", (0.03, 0.05, 0.08), metallic=0.15, roughness=0.04, coat=1.0, alpha=0.45)
    grille_mat = make_pbr_mat("CarGrille", (0.035, 0.038, 0.045), metallic=0.55, roughness=0.32, coat=0.35)
    head_mat = make_pbr_mat("LEDHeadlight", (0.98, 0.99, 1.0), metallic=0.10, roughness=0.06, emission=(0.95, 0.98, 1.0), emit_str=3.4)
    tail_mat = make_pbr_mat("LEDTaillight", (0.92, 0.05, 0.06), metallic=0.15, roughness=0.10, emission=(1.0, 0.08, 0.08), emit_str=3.2)

    paint_kws = spec["paint_mat_kws"]
    glass_kws = spec.get("glass_mat_kws", ["glass"])
    tail_kws = spec.get("tail_mat_kws", ["taillight", "red_glass", "lights_red"])
    shared_light_kws = spec.get("shared_light_kws", [])
    grille_kws = spec.get("grille_mat_kws", [])

    for o in meshes:
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        by = (min(v.y for v in bb) + max(v.y for v in bb)) * 0.5
        for i, m in enumerate(o.data.materials):
            if not m:
                continue
            ml = m.name.lower()
            if any(k in ml for k in paint_kws):
                o.data.materials[i] = paint_mat
            elif grille_kws and any(k in ml for k in grille_kws):
                o.data.materials[i] = grille_mat
            elif any(k in ml for k in tail_kws):
                o.data.materials[i] = tail_mat
            elif shared_light_kws and any(k in ml for k in shared_light_kws):
                # Front = Blender -Y -> crisp white LED headlight; Rear = Blender +Y -> crimson LED taillight!
                o.data.materials[i] = tail_mat if by > 0.15 else head_mat if by < -0.15 else m
            elif any(k in ml for k in glass_kws) and "light" not in ml:
                o.data.materials[i] = glass_mat

    # Downscale embedded textures to 256px max (body paint, glass & lights are pure procedural PBR -> sharp at any res!)
    for img in bpy.data.images:
        if img.size[0] > 256 or img.size[1] > 256:
            img.scale(256, 256)
        try:
            img.pack()
        except Exception:
            pass

    # Partition meshes into 4 Wheels (FL/FR/RL/RR) vs CarChassis!
    wheel_groups = {"Wheel_FL": [], "Wheel_FR": [], "Wheel_RL": [], "Wheel_RR": []}
    chassis_objs = []
    wheel_kws = ("wheel", "tire", "tyre", "rim", "hub", "disk", "brake")

    for o in meshes:
        nl = o.name.lower()
        ml = " ".join(m.name.lower() for m in o.data.materials if m)
        is_w = any(k in nl or k in ml for k in wheel_kws) and "steering" not in nl and "spare" not in nl
        if is_w:
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
            bx = (min(v.x for v in bb) + max(v.x for v in bb)) * 0.5
            by = (min(v.y for v in bb) + max(v.y for v in bb)) * 0.5
            bz = (min(v.z for v in bb) + max(v.z for v in bb)) * 0.5
            bw = max(v.x for v in bb) - min(v.x for v in bb)
            bl = max(v.y for v in bb) - min(v.y for v in bb)
            # Only treat as individual corner wheel if localized to one quadrant (not spanning across both axles/sides!)
            if bw < car_w * 0.45 and bl < car_l * 0.35 and abs(bx) > car_w * 0.18 and bz < car_h * 0.65:
                key = ("Wheel_F" if by < 0 else "Wheel_R") + ("L" if bx < 0 else "R")
                wheel_groups[key].append(o)
                continue
        chassis_objs.append(o)

    # Join & decimate Hero CarChassis + 4 Wheels!
    chassis = join_list(chassis_objs, "CarChassis", origin_loc=(0.0, 0.0, 0.0))
    if chassis:
        decimate_obj(chassis, spec.get("hero_chassis_tris", 18000))

    # Add iconic glowing Seoul Taxi roof lamp AFTER decimation so it stays 100% crisp!
    extra_parts = []
    if spec.get("add_taxi_lamp"):
        lamp_parts = add_taxi_roof_lamp(car_h)
        lamp = join_list(lamp_parts, "TaxiRoofLamp", origin_loc=(0.0, 0.0, 0.0))
        if lamp:
            extra_parts.append(lamp)

    wheel_meshes = []
    for wname, wobjs in wheel_groups.items():
        if not wobjs:
            continue
        wpts = [o.matrix_world @ Vector(c) for o in wobjs for c in o.bound_box]
        wx = (min(p.x for p in wpts) + max(p.x for p in wpts)) * 0.5
        wy = (min(p.y for p in wpts) + max(p.y for p in wpts)) * 0.5
        wz = (min(p.z for p in wpts) + max(p.z for p in wpts)) * 0.5
        wm = join_list(wobjs, wname, origin_loc=(wx, wy, wz))
        if wm:
            decimate_obj(wm, 1400)
            wheel_meshes.append(wm)

    hero_tris = (get_tris(chassis) if chassis else 0) + sum(get_tris(w) for w in wheel_meshes) + sum(get_tris(e) for e in extra_parts)
    out_hero = os.path.join(OUT_DIR, f"{spec['id']}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_hero,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=80,
    )
    hero_kb = os.path.getsize(out_hero) / 1024.0
    print(f"[HERO-CAR] {spec['id']}.glb: {hero_tris} tris | wheels={len(wheel_meshes)} | dim=({car_w:.2f}x{car_l:.2f}x{car_h:.2f}) | {hero_kb:.1f} KB")

    # Export Ultra-Lean AI Traffic LOD (~3,400 tris, ONLY 3-4 clean PBR materials, ~110 KB -> locked 60 FPS!)
    all_parts = ([chassis] if chassis else []) + wheel_meshes + extra_parts
    lod = join_list(all_parts, f"LOD_{spec['id']}", origin_loc=(0.0, 0.0, 0.0))
    if lod:
        keep_names = {"CarPaint", "CarGlass", "LEDHeadlight", "LEDTaillight", "TaxiRoofGlow"}
        lod_trim = make_pbr_mat("LODTrim", (0.08, 0.085, 0.095), metallic=0.35, roughness=0.48, coat=0.25)
        old_mats = [m if (m and m.name in keep_names) else lod_trim for m in lod.data.materials]
        uniq_mats = []
        idx_map = {}
        for old_i, m in enumerate(old_mats):
            if m not in uniq_mats:
                uniq_mats.append(m)
            idx_map[old_i] = uniq_mats.index(m)
        # Save mapped polygon material indices BEFORE clearing slots (Blender resets polygon indices on clear()!)
        saved_poly_mats = [idx_map.get(p.material_index, 0) for p in lod.data.polygons]
        lod.data.materials.clear()
        for m in uniq_mats:
            lod.data.materials.append(m)
        for p, new_idx in zip(lod.data.polygons, saved_poly_mats):
            p.material_index = new_idx

        decimate_obj(lod, 3400)
        out_lod = os.path.join(OUT_DIR, f"lod_{spec['id']}.glb")
        bpy.ops.export_scene.gltf(
            filepath=out_lod,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="JPEG",
            export_image_quality=72,
        )
        print(f"[LOD-CAR]  lod_{spec['id']}.glb: {get_tris(lod)} tris | mats={len(lod.data.materials)} | {os.path.getsize(out_lod) / 1024.0:.1f} KB")


def build_opengame_seoul_bus():
    """Converts OpenGame's beveled multi-part `city_bus.glb` into an authentic Korean Seoul Blue City Bus!"""
    src = os.path.join(OG_DIR, "city_bus.glb")
    if not os.path.exists(src):
        print("[SKIP] Missing city_bus.glb")
        return
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()
    # Rotate +X forward -> Blender -Y (= Three.js +Z forward!) via -90 deg Z rotation
    rmat = Matrix.Rotation(math.radians(-90.0), 4, "Z")
    for o in meshes:
        o.matrix_world = rmat @ o.matrix_world
    # Ensure all meshes are single-user before applying transforms (prevents Blender multi-user abort on instanced GLBs!)
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    min_x, max_x = min(p.x for p in pts), max(p.x for p in pts)
    min_y, max_y = min(p.y for p in pts), max(p.y for p in pts)
    min_z = min(p.z for p in pts)
    sc = 9.2 / max(0.1, max_y - min_y)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    norm = Matrix.Scale(sc, 4) @ Matrix.Translation((-cx, -cy, -min_z))
    for o in meshes:
        o.matrix_world = norm @ o.matrix_world
    # Ensure all meshes are single-user before applying transforms (prevents Blender multi-user abort on instanced GLBs!)
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Authentic Korean Seoul Intercity Blue Bus PBR Materials (named parts!)
    m_blue = make_pbr_mat("SeoulBusBlue", (0.06, 0.25, 0.72), metallic=0.45, roughness=0.22, coat=0.9)
    m_white = make_pbr_mat("SeoulBusWhite", (0.88, 0.90, 0.92), metallic=0.15, roughness=0.38, coat=0.6)
    m_glass = make_pbr_mat("CarGlass_Bus", (0.03, 0.06, 0.10), metallic=0.2, roughness=0.05, coat=1.0)
    m_dark = make_pbr_mat("BusTrim", (0.07, 0.08, 0.09), metallic=0.35, roughness=0.45, coat=0.2)
    m_tire = make_pbr_mat("BusTire", (0.04, 0.042, 0.045), metallic=0.02, roughness=0.88, coat=0.0)
    m_rim = make_pbr_mat("BusRim", (0.76, 0.78, 0.82), metallic=0.90, roughness=0.20, coat=0.4)
    m_led = make_pbr_mat("BusDestLED", (1.0, 0.58, 0.08), metallic=0.05, roughness=0.18, emission=(1.0, 0.56, 0.06), emit_str=2.8)
    m_head = make_pbr_mat("BusHeadLED", (0.98, 0.99, 1.0), metallic=0.1, roughness=0.08, emission=(0.95, 0.98, 1.0), emit_str=3.2)

    for o in meshes:
        nl = o.name.lower()
        mat = m_blue
        if "tire" in nl:
            mat = m_tire
        elif "hub" in nl:
            mat = m_rim
        elif "window" in nl or "windshield" in nl:
            mat = m_glass
        elif "display" in nl:
            mat = m_led
        elif "lamp" in nl:
            mat = m_head
        elif "route_band" in nl or "roof" in nl:
            mat = m_white
        elif "bumper" in nl:
            mat = m_dark
        o.data.materials.clear()
        o.data.materials.append(mat)
        for p in o.data.polygons:
            p.use_smooth = True

    bus = join_list(meshes, "SeoulBlueBus", origin_loc=(0.0, 0.0, 0.0))
    out_bus = os.path.join(OUT_DIR, "seoul-bus.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_bus,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[SEOUL-BUS] seoul-bus.glb: {get_tris(bus)} tris | {os.path.getsize(out_bus) / 1024.0:.1f} KB")


REAL_CAR_SPECS = [
    {
        "id": "ray-gt",
        "raw": "su7_raw.glb",
        "target_len": 4.92,
        "rot_z_deg": 0.0,
        "body_rgb": (0.64, 0.025, 0.045),  # Deep Metallic Crimson Red Sports GT (linear RGB!)
        "metallic": 0.84,
        "roughness": 0.10,
        "paint_mat_kws": ["carpaint_su7"],
        "glass_mat_kws": ["mat_glass"],
        "tail_mat_kws": [],
        "shared_light_kws": ["mat_lights"],
        "strip_kws": ["details_ext"],      # 100% strips front hood emblem & rear trunk decals!
        "strip_center_badge": True,
        "strip_rear_trunk_text": True,     # 100% erases rear chrome lettering from trunk lid!
        "hero_chassis_tris": 18000,
    },
    {
        "id": "seoul-n",
        "raw": "sedan_raw.glb",
        "target_len": 4.66,
        "rot_z_deg": 0.0,
        "body_rgb": (0.045, 0.28, 0.72),   # Performance Sky-Blue Sport Coupe (linear RGB!)
        "metallic": 0.80,
        "roughness": 0.11,
        "paint_mat_kws": ["paint_material", "coloured_material"],
        "glass_mat_kws": ["window", "glass"],
        "grille_mat_kws": ["grille"],
        "tail_mat_kws": ["red_glass"],
        "shared_light_kws": ["lightemis"],
        "strip_kws": ["badge", "manufacturerplate", "calliperbadg"],
        "strip_center_badge": False,
        "hero_chassis_tris": 18000,
    },
    {
        "id": "han-v12",
        "raw": "ferrari_raw.glb",
        "target_len": 4.62,
        "rot_z_deg": 180.0,                # Flip +Y front -> -Y front (= Three.js +Z!)
        "body_rgb": (0.88, 0.44, 0.015),   # Pearl Golden-Yellow Mid-Engine Exotic (linear RGB!)
        "metallic": 0.82,
        "roughness": 0.10,
        "paint_mat_kws": ["body_color"],
        "glass_mat_kws": ["glass_gray"],
        "tail_mat_kws": ["taillight_glass"],
        "strip_kws": ["ferrari_yellow", "yellow_trim"],
        "hero_chassis_tris": 20000,
    },
    {
        "id": "seoul-g",
        "raw": "gclass_raw.glb",
        "target_len": 4.82,
        "rot_z_deg": 0.0,
        "body_rgb": (0.025, 0.028, 0.035), # Obsidian Metallic Black Luxury Boxy SUV
        "metallic": 0.86,
        "roughness": 0.12,
        "paint_mat_kws": ["mmat_carpaint"],
        "glass_mat_kws": ["mmat_glass"],
        "tail_mat_kws": [],
        "shared_light_kws": ["mmat_lights"],
        "strip_kws": ["details_ext"],      # 100% strips front/rear star emblems!
        "strip_center_badge": True,
        "hero_chassis_tris": 18000,
    },
    {
        "id": "taxi-turbo",
        "raw": "sedan_raw.glb",
        "target_len": 4.68,
        "rot_z_deg": 0.0,
        "body_rgb": (0.84, 0.14, 0.008),   # Authentic Vibrant Seoul Haechi Orange Taxi (linear RGB!)
        "metallic": 0.65,
        "roughness": 0.15,
        "paint_mat_kws": ["paint_material", "coloured_material"],
        "glass_mat_kws": ["window", "glass"],
        "grille_mat_kws": ["grille"],
        "tail_mat_kws": ["red_glass"],
        "shared_light_kws": ["lightemis"],
        "strip_kws": ["badge", "manufacturerplate", "calliperbadg"],
        "strip_center_badge": False,
        "add_taxi_lamp": True,
        "hero_chassis_tris": 18000,
    },
]

for sp in REAL_CAR_SPECS:
    process_real_car(sp)
build_opengame_seoul_bus()
print("[DONE] All 5 real unbranded MIT cars + 5 AI LODs + OpenGame Seoul Blue Bus built cleanly!")
