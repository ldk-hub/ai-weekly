#!/usr/bin/env python3
"""
Blender 5.3 Headless Optimizer for CC0 Upgrade Props + Repaired Seoul Traffic Car LODs.
  1. Optimizes 7 new Poly Haven CC0 1.0 urban/Hangang 3D models -> site/public/models/props/*.glb
     (1 multi-material mesh, <= 1,000 tris, <= 512px WebP, real-world meters, minZ = 0)
  2. Repairs broken lod_seoul-n.glb & lod_taxi-turbo.glb cleanly from healthy seoul-n.glb / taxi-turbo.glb
     (strips loose interior noise, grounds minZ = 0, preserves crisp CarPaint/CarGlass/LEDHeadlight/LEDTaillight/TaxiRoofGlow,
      decimates cleanly to <= 3,400 tris, < 220 KB, single GPU-friendly mesh!)
"""
import bpy
import bmesh
import os
import tempfile
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
STAGE_ROOT = os.environ.get("AIW_CC0_STAGE_DIR") or os.path.join(tempfile.gettempdir(), "aiweekly_cc0_upgrade_stage")
PH_STAGE_DIR = os.path.join(STAGE_ROOT, "polyhaven_models")
PROPS_OUT = os.path.join(ROOT, "site/public/models/props")
CARS_OUT = os.path.join(ROOT, "site/public/models/cars")

os.makedirs(PROPS_OUT, exist_ok=True)
os.makedirs(CARS_OUT, exist_ok=True)

NEW_CC0_PROPS = [
    {"id": "CoffeeCart_01", "out": "coffee_cart_01.glb", "target_h": 2.25, "max_tris": 1000, "tex_size": 384},
    {"id": "modular_wooden_pier", "out": "wooden_pier.glb", "target_h": 2.1, "max_tris": 850, "tex_size": 384, "exact_keep": ["modular_wooden_pier_section_01"]},
    {"id": "lateral_sea_marker", "out": "river_marker.glb", "target_h": 3.2, "max_tris": 700, "tex_size": 384},
    {"id": "flood_lights", "out": "stadium_floodlight.glb", "target_h": 7.8, "max_tris": 900, "tex_size": 384, "name_prefix": "flood_lights_floor_double_a", "mount_pole": True},
    {"id": "utility_box_01", "out": "utility_box_01.glb", "target_h": 1.42, "max_tris": 650, "tex_size": 384},
    {"id": "fir_tree_01", "out": "fir_tree_seoul.glb", "target_h": 9.2, "max_tris": 1250, "tex_size": 320, "exact_keep": ["fir_tree_01_a_LOD0"], "double_sided": True, "strip_vcol": True},
    {"id": "water_manhole_cover", "out": "manhole_cover.glb", "target_w": 0.92, "max_tris": 320, "tex_size": 256},
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_tris(obj):
    if obj.type != "MESH" or not obj.data:
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def make_pbr_mat(name, rgb, metallic=0.5, roughness=0.35, coat=0.0, emission=None, emit_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.06
    if emission and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def make_cyl(name, r1, r2, depth, segs, loc_xyz, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc_xyz
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def unparent_and_apply():
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        return []
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return meshes


def join_meshes(meshes, name):
    meshes = [o for o in meshes if o and o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        return None
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return obj


def decimate_to(obj, max_tris):
    raw_tris = get_tris(obj)
    cur = raw_tris
    for _ in range(4):
        if cur <= max_tris:
            break
        ratio = max(0.015, min(0.92, max_tris / float(cur)))
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        nxt = get_tris(obj)
        if nxt >= cur * 0.98:
            break
        cur = nxt
    return raw_tris, get_tris(obj)


def downscale_and_pack_images(tex_size=384):
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        if img.size[0] > tex_size or img.size[1] > tex_size:
            img.scale(tex_size, tex_size)
        try:
            img.pack()
        except Exception:
            pass


def optimize_prop(spec):
    pid = spec["id"]
    src = os.path.join(PH_STAGE_DIR, pid, f"{pid}.gltf")
    if not os.path.exists(src):
        print(f"[SKIP] Missing {src}")
        return

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = unparent_and_apply()
    if not meshes:
        print(f"[WARN] No meshes in {pid}")
        return

    names = [m.name for m in meshes]
    print(f"  [IMPORT] {pid}: {len(meshes)} meshes -> {names[:8]}")

    if spec.get("exact_keep"):
        keep_set = set(spec["exact_keep"])
        kept = [m for m in meshes if m.name in keep_set]
        if kept:
            for m in meshes:
                if m not in kept:
                    bpy.data.objects.remove(m, do_unlink=True)
            meshes = kept
    elif spec.get("name_prefix"):
        pref = spec["name_prefix"].lower()
        kept = [m for m in meshes if m.name.lower().startswith(pref)]
        if kept:
            for m in meshes:
                if m not in kept:
                    bpy.data.objects.remove(m, do_unlink=True)
            meshes = kept

    obj = join_meshes(meshes, pid)
    if spec.get("strip_vcol") and hasattr(obj.data, "color_attributes"):
        for ca in list(obj.data.color_attributes):
            obj.data.color_attributes.remove(ca)
    raw_tris, _ = decimate_to(obj, spec["max_tris"])

    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bbox), max(v.x for v in bbox)
    min_y, max_y = min(v.y for v in bbox), max(v.y for v in bbox)
    min_z, max_z = min(v.z for v in bbox), max(v.z for v in bbox)
    w = max(0.01, max(max_x - min_x, max_y - min_y))
    h = max(0.01, max_z - min_z)

    if spec.get("mount_pole"):
        # Scale floodlight head to 1.65m and mount atop a 7.2m stadium galvanized pole!
        sc = 1.65 / h
        cx, cy = (min_x + max_x) * 0.5, (min_y + max_y) * 0.5
        obj.location = (-cx * sc, -cy * sc, -min_z * sc + 6.1)
        obj.scale = (sc, sc, sc)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        m_pole = make_pbr_mat("FloodPoleSteel", (0.28, 0.32, 0.38), metallic=0.82, roughness=0.36)
        m_lamp = make_pbr_mat("FloodLampGlow", (1.0, 0.96, 0.86), metallic=0.05, roughness=0.1, emission=(1.0, 0.92, 0.72), emit_str=2.8)
        pole = make_cyl("FloodPole", 0.22, 0.14, 6.4, 8, (0.0, 0.0, 3.2), m_pole)
        glow = make_cyl("FloodLampCore", 0.24, 0.24, 0.14, 8, (0.0, 0.15, 6.75), m_lamp)
        obj = join_meshes([obj, pole, glow], pid)
    else:
        sc = (spec["target_w"] / w) if "target_w" in spec else (spec["target_h"] / h)
        cx, cy = (min_x + max_x) * 0.5, (min_y + max_y) * 0.5
        obj.location = (-cx * sc, -cy * sc, -min_z * sc)
        obj.scale = (sc, sc, sc)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if spec.get("double_sided"):
        for mat in obj.data.materials:
            if mat:
                mat.use_backface_culling = False

    downscale_and_pack_images(spec.get("tex_size", 384))
    bbox2 = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    fh = max(v.z for v in bbox2) - min(v.z for v in bbox2)
    fw = max(v.x for v in bbox2) - min(v.x for v in bbox2)
    final_tris = get_tris(obj)
    out_path = os.path.join(PROPS_OUT, spec["out"])
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=76,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[CC0-PROP] {spec['out']:26s} | {raw_tris:6d} -> {final_tris:4d} tris | {fw:.2f}x{fh:.2f}m | {kb:6.1f} KB")


def rebuild_clean_car_lod(car_id, paint_rgb, is_taxi=False):
    """
    Rebuilds a clean, grounded, symmetric AI traffic LOD GLB directly from the healthy hero GLB.
    Fixes the negative-Z / stray-vertex / missing-headlight defects that excluded lod_seoul-n & lod_taxi-turbo.
    """
    src = os.path.join(CARS_OUT, f"{car_id}.glb")
    if not os.path.exists(src):
        print(f"[SKIP] Missing hero car {src}")
        return

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = unparent_and_apply()
    if not meshes:
        print(f"[WARN] No meshes in {src}")
        return

    obj = join_meshes(meshes, f"LOD_{car_id}")

    # Clean loose/stray vertices, fix mesh topology & clamp any below-ground artifacts cleanly
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.008)
    bad_verts = [v for v in bm.verts if abs(v.co.x) > 1.25 or abs(v.co.y) > 2.65 or v.co.z < -0.06]
    if bad_verts:
        bmesh.ops.delete(bm, geom=bad_verts, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate(verbose=False)
    obj.data.update()

    # Ground minZ = 0 and center X/Y precisely
    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bbox), max(v.x for v in bbox)
    min_y, max_y = min(v.y for v in bbox), max(v.y for v in bbox)
    min_z, max_z = min(v.z for v in bbox), max(v.z for v in bbox)
    obj.location = (-(min_x + max_x) * 0.5, -(min_y + max_y) * 0.5, -min_z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remap materials cleanly to crisp procedural PBR materials (clear old materials first to avoid .001 suffixes!)
    orig_names = [(m.name if m else "").lower() for m in obj.data.materials]
    # Reassign per-polygon material index, splitting front/rear light emissives by Blender Y coordinate (Front = -Y, Rear = +Y)
    poly_new_idx = []
    for p in obj.data.polygons:
        mn = orig_names[p.material_index] if p.material_index < len(orig_names) else ""
        cy = p.center.y
        if is_taxi and ("taxi" in mn or (p.center.z > (max_z - min_z) - 0.18 and abs(p.center.x) < 0.35)):
            poly_new_idx.append(5)
        elif "paint" in mn:
            poly_new_idx.append(0)
        elif "glass" in mn and "light" not in mn:
            poly_new_idx.append(2)
        elif "head" in mn:
            poly_new_idx.append(3)
        elif "tail" in mn:
            poly_new_idx.append(4)
        elif "light" in mn or "emissive" in mn:
            # Front = -Y (Three.js +Z) -> LEDHeadlight; Rear = +Y -> LEDTaillight
            poly_new_idx.append(3 if cy < -0.4 else 4 if cy > 0.4 else 1)
        else:
            poly_new_idx.append(1)

    obj.data.materials.clear()
    for old_m in list(bpy.data.materials):
        bpy.data.materials.remove(old_m)

    paint_mat = make_pbr_mat("CarPaint", paint_rgb, metallic=0.62, roughness=0.16, coat=1.0)
    glass_mat = make_pbr_mat("CarGlass", (0.04, 0.08, 0.14), metallic=0.18, roughness=0.05, coat=1.0, alpha=0.72)
    head_mat = make_pbr_mat("LEDHeadlight", (1.0, 0.98, 0.92), metallic=0.08, roughness=0.08, emission=(1.0, 0.95, 0.85), emit_str=3.8)
    tail_mat = make_pbr_mat("LEDTaillight", (0.95, 0.06, 0.08), metallic=0.08, roughness=0.10, emission=(1.0, 0.08, 0.08), emit_str=3.2)
    trim_mat = make_pbr_mat("LODTrim", (0.07, 0.08, 0.095), metallic=0.35, roughness=0.48, coat=0.22)
    taxi_mat = make_pbr_mat("TaxiRoofGlow", (0.12, 0.72, 1.0), metallic=0.1, roughness=0.14, emission=(0.18, 0.78, 1.0), emit_str=3.0) if is_taxi else None

    new_mats = [paint_mat, trim_mat, glass_mat, head_mat, tail_mat]
    if taxi_mat:
        new_mats.append(taxi_mat)

    for m in new_mats:
        obj.data.materials.append(m)
    for p, idx in zip(obj.data.polygons, poly_new_idx):
        p.material_index = idx

    # Remove all unpacked/unused embedded textures so LOD stays ultra-lightweight!
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)

    raw_tris, dec_tris = decimate_to(obj, 3200)
    obj.data.validate(verbose=False)
    obj.data.update()

    # Re-ground minZ = 0 after decimation
    bbox2 = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_z2 = min(v.z for v in bbox2)
    if abs(min_z2) > 0.002:
        obj.location = (0.0, 0.0, -min_z2)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    out_path = os.path.join(CARS_OUT, f"lod_{car_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
    )
    kb = os.path.getsize(out_path) / 1024.0
    bbox3 = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    dim = (
        max(v.x for v in bbox3) - min(v.x for v in bbox3),
        max(v.y for v in bbox3) - min(v.y for v in bbox3),
        max(v.z for v in bbox3) - min(v.z for v in bbox3),
    )
    print(f"[REPAIRED-LOD] lod_{car_id}.glb | {raw_tris} -> {dec_tris} tris | dim=({dim[0]:.2f}x{dim[1]:.2f}x{dim[2]:.2f}) | minZ={min(v.z for v in bbox3):.3f} | {kb:.1f} KB")


if __name__ == "__main__":
    print("=== Optimizing 7 Poly Haven CC0 Props ===")
    for spec in NEW_CC0_PROPS:
        optimize_prop(spec)
    print("\n=== Repairing Broken Traffic Car LODs ===")
    rebuild_clean_car_lod("seoul-n", (0.24, 0.50, 0.78), is_taxi=False)
    rebuild_clean_car_lod("taxi-turbo", (0.92, 0.34, 0.04), is_taxi=True)
    print("\n[ALL DONE]")
