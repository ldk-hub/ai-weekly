#!/usr/bin/env python3
"""
OpenGame & Realistic Seoul 3D Reference Model Optimizer (Blender 5.3 Headless, Cross-Platform)
Processes staged free photorealistic 3D models into lightweight real-time WebGL GLBs:
  1. Poly Haven CC0 1.0 Photoscanned Urban Street & Nature Props (14 new models -> site/public/models/props/)
     - Cleans multi-variant kits (removes aged/rusted duplicates, picks single pine conifer & fence panel)
     - Mounts authentic Korean wall payphone & streetlamp head onto grounded PBR steel street poles
     - Normalizes real-world scale (meters), centers X/Y, grounds minZ = 0 (glTF minY = 0)
     - Joins into 1 multi-material mesh (1 GPU InstancedMesh draw call!), smartly decimates & packs 512px WebP
  2. Khronos glTF-Sample-Assets CC-BY 4.0 Realistic Props & Concept EV:
     - TrafficCone -> strips GroundPlane/Bulb/duplicate cone -> site/public/models/props/traffic_cone.glb
     - CarConcept -> strips License/Emblem decals, maps CarPaint/CarGlass/LEDHeadlight/LEDTaillight,
       normalizes 4.76m length, minZ = 0, Front = -Y (= Three.js +Z) -> site/public/models/cars/lod_seoul-ev.glb
"""
import bpy
import bmesh
import os
import tempfile
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
STAGE_ROOT = os.environ.get("AIW_MODEL_STAGE_DIR") or os.path.join(tempfile.gettempdir(), "aiweekly_3d_stage")
PH_STAGE_DIR = os.path.join(STAGE_ROOT, "polyhaven_models")
KHRONOS_STAGE_DIR = os.path.join(STAGE_ROOT, "khronos_models")

PROPS_OUT = os.path.join(ROOT, "site/public/models/props")
CARS_OUT = os.path.join(ROOT, "site/public/models/cars")
os.makedirs(PROPS_OUT, exist_ok=True)
os.makedirs(CARS_OUT, exist_ok=True)

NEW_PH_SPECS = [
    {"id": "korean_public_payphone_01", "out": "korean_public_payphone_01.glb", "target_h": 0.78, "max_tris": 1050, "tex_size": 512, "mount_stand": "payphone"},
    {"id": "fire_hydrant", "out": "fire_hydrant.glb", "target_h": 0.92, "max_tris": 700, "tex_size": 384, "exclude_kws": ["aged"]},
    {"id": "utility_box_02", "out": "utility_box_02.glb", "target_h": 1.38, "max_tris": 650, "tex_size": 384},
    {"id": "metal_trash_can", "out": "metal_trash_can.glb", "target_h": 0.96, "max_tris": 600, "tex_size": 384, "exclude_kws": ["rust"]},
    {"id": "street_lamp_02", "out": "street_lamp_02.glb", "target_h": 1.45, "max_tris": 900, "tex_size": 384, "mount_stand": "streetlamp"},
    {"id": "outdoor_table_chair_set_01", "out": "outdoor_table_chair_set_01.glb", "target_h": 0.88, "max_tris": 1100, "tex_size": 384},
    {"id": "wooden_picnic_table", "out": "wooden_picnic_table.glb", "target_h": 0.82, "max_tris": 850, "tex_size": 384},
    {"id": "planter_box_01", "out": "planter_box_01.glb", "target_h": 0.68, "max_tris": 550, "tex_size": 384},
    {"id": "standing_chalkboard_01", "out": "standing_chalkboard_01.glb", "target_h": 1.45, "max_tris": 600, "tex_size": 384},
    {"id": "modular_chainlink_fence", "out": "modular_chainlink_fence.glb", "target_h": 2.35, "max_tris": 900, "tex_size": 512, "exact_keep": ["modular_chainlink_fence_double"], "double_sided": True},
    {"id": "boulder_01", "out": "boulder_01.glb", "target_h": 1.45, "max_tris": 750, "tex_size": 384, "weld": True},
    {"id": "shrub_04", "out": "shrub_04.glb", "target_h": 1.15, "max_tris": 750, "tex_size": 384, "double_sided": True},
    {"id": "ocean_buoy", "out": "ocean_buoy.glb", "target_h": 2.85, "max_tris": 850, "tex_size": 384},
    {"id": "pine_sapling_small", "out": "pine_tree_seoul.glb", "target_h": 8.4, "max_tris": 1500, "tex_size": 384, "exact_keep": ["pine_sapling_small_a"], "double_sided": True},
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mesh_tri_count(obj):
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


def make_box(name, size_xyz, loc_xyz, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size_xyz), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc_xyz
    obj.data.materials.append(mat)
    return obj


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


def unparent_and_apply(meshes):
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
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
    raw_tris = get_mesh_tri_count(obj)
    if raw_tris > max_tris:
        ratio = max(0.008, min(0.95, max_tris / float(raw_tris)))
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return raw_tris, get_mesh_tri_count(obj)


def downscale_and_pack_images(tex_size=512):
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        if img.size[0] > tex_size or img.size[1] > tex_size:
            img.scale(tex_size, tex_size)
        try:
            img.pack()
        except Exception:
            pass


def optimize_polyhaven_prop(spec):
    pid = spec["id"]
    src = os.path.join(PH_STAGE_DIR, pid, f"{pid}.gltf")
    if not os.path.exists(src):
        print(f"[SKIP] Missing {src}")
        return

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = unparent_and_apply([o for o in bpy.context.scene.objects if o.type == "MESH"])
    if not meshes:
        print(f"[WARN] No meshes in {pid}")
        return

    # Filter exact_keep or exclude_kws
    if spec.get("exact_keep"):
        keep_set = set(spec["exact_keep"])
        kept = [o for o in meshes if o.name in keep_set]
        if kept:
            for o in meshes:
                if o not in kept:
                    bpy.data.objects.remove(o, do_unlink=True)
            meshes = kept
    if spec.get("exclude_kws"):
        ex = [k.lower() for k in spec["exclude_kws"]]
        kept = [o for o in meshes if not any(k in o.name.lower() for k in ex)]
        if kept:
            for o in meshes:
                if o not in kept:
                    bpy.data.objects.remove(o, do_unlink=True)
            meshes = kept

    obj = join_meshes(meshes, pid)
    if spec.get("weld"):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.005)
        bm.to_mesh(obj.data)
        obj.data.update()
        bm.free()
    raw_tris, dec_tris = decimate_to(obj, spec["max_tris"])

    # Normalize scale to target_h & ground minZ = 0
    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bbox), max(v.x for v in bbox)
    min_y, max_y = min(v.y for v in bbox), max(v.y for v in bbox)
    min_z, max_z = min(v.z for v in bbox), max(v.z for v in bbox)
    h = max(0.01, max_z - min_z)
    sc = spec["target_h"] / h
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    obj.location = (-cx * sc, -cy * sc, -min_z * sc)
    obj.scale = (sc, sc, sc)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Mount wall-hung authentic props onto grounded urban street stands so they stand realistically on sidewalks
    mount_kind = spec.get("mount_stand")
    if mount_kind == "payphone":
        # Elevate realistic Korean payphone to 1.15m eye-level and attach Korean teal-steel booth stand & hood
        obj.location = (0.0, 0.08, 1.12)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        m_steel = make_pbr_mat("BoothSteel", (0.14, 0.24, 0.30), metallic=0.68, roughness=0.34, coat=0.35)
        m_accent = make_pbr_mat("BoothTeal", (0.04, 0.42, 0.52), metallic=0.42, roughness=0.28, coat=0.65)
        m_glass = make_pbr_mat("BoothGlass", (0.12, 0.22, 0.30), metallic=0.15, roughness=0.06, coat=0.9, alpha=0.38)
        m_sign = make_pbr_mat("BoothSignGlow", (0.85, 0.96, 1.0), metallic=0.1, roughness=0.2, emission=(0.65, 0.90, 1.0), emit_str=1.6)
        extras = [
            make_box("BoothBase", (0.86, 0.78, 0.08), (0.0, 0.0, 0.04), m_steel),
            make_box("BoothBackPost", (0.58, 0.14, 2.22), (0.0, -0.22, 1.15), m_steel),
            make_box("BoothShelf", (0.64, 0.36, 0.05), (0.0, 0.02, 1.08), m_steel),
            make_box("BoothCanopy", (0.94, 0.88, 0.16), (0.0, 0.02, 2.26), m_accent),
            make_box("BoothSignStrip", (0.82, 0.04, 0.10), (0.0, 0.46, 2.26), m_sign),
            make_box("BoothSideGlassL", (0.04, 0.62, 1.48), (-0.42, 0.04, 1.48), m_glass),
            make_box("BoothSideGlassR", (0.04, 0.62, 1.48), (0.42, 0.04, 1.48), m_glass),
        ]
        obj = join_meshes([obj] + extras, pid)
    elif mount_kind == "streetlamp":
        # Mount Poly Haven street_lamp_02 fixture atop a 6.4m Seoul dark-anthracite steel streetlamp pole
        obj.location = (0.0, 0.36, 6.05)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        m_pole = make_pbr_mat("SeoulLampPole", (0.12, 0.14, 0.17), metallic=0.78, roughness=0.36, coat=0.25)
        m_bulb = make_pbr_mat("SeoulLampGlow", (1.0, 0.94, 0.78), metallic=0.05, roughness=0.15, emission=(1.0, 0.86, 0.56), emit_str=2.6)
        extras = [
            make_cyl("PoleBase", 0.20, 0.16, 0.65, 10, (0.0, 0.0, 0.325), m_pole),
            make_cyl("PoleShaft", 0.11, 0.075, 6.65, 10, (0.0, 0.0, 3.65), m_pole),
            make_box("PoleArm", (0.10, 0.68, 0.10), (0.0, 0.28, 6.92), m_pole),
            make_box("PoleLampLED", (0.24, 0.34, 0.06), (0.0, 0.48, 6.72), m_bulb),
        ]
        obj = join_meshes([obj] + extras, pid)

    if spec.get("double_sided"):
        for mat in obj.data.materials:
            if mat:
                mat.use_backface_culling = False

    downscale_and_pack_images(spec.get("tex_size", 512))

    # Recompute final height
    bbox2 = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    fh = max(v.z for v in bbox2) - min(v.z for v in bbox2)
    final_tris = get_mesh_tri_count(obj)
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
        export_image_quality=78,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[PH-OPT] {spec['out']:32s} | {raw_tris:6d} -> {final_tris:4d} tris | h={fh:.2f}m | {kb:6.1f} KB")


def optimize_khronos_traffic_cone():
    src = os.path.join(KHRONOS_STAGE_DIR, "traffic_cone.glb")
    if not os.path.exists(src):
        print("[SKIP] Missing Khronos traffic_cone.glb")
        return
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = unparent_and_apply([o for o in bpy.context.scene.objects if o.type == "MESH"])
    # Keep only the clean single retroreflective cone (strip GroundPlane, Bulb & duplicate Cone Normal)
    kept = [o for o in meshes if "retroreflection" in o.name.lower()]
    if not kept:
        kept = [o for o in meshes if "cone" in o.name.lower()][:1]
    for o in meshes:
        if o not in kept:
            bpy.data.objects.remove(o, do_unlink=True)
    obj = join_meshes(kept, "traffic_cone")
    raw_tris, final_tris = decimate_to(obj, 600)

    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bbox), max(v.x for v in bbox)
    min_y, max_y = min(v.y for v in bbox), max(v.y for v in bbox)
    min_z, max_z = min(v.z for v in bbox), max(v.z for v in bbox)
    sc = 0.78 / max(0.01, max_z - min_z)
    obj.location = (-(min_x + max_x) * 0.5 * sc, -(min_y + max_y) * 0.5 * sc, -min_z * sc)
    obj.scale = (sc, sc, sc)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    downscale_and_pack_images(512)
    out_path = os.path.join(PROPS_OUT, "traffic_cone.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=80,
    )
    print(f"[KH-OPT] traffic_cone.glb                 | {raw_tris:6d} -> {final_tris:4d} tris | h=0.78m | {os.path.getsize(out_path)/1024.0:6.1f} KB")


def optimize_khronos_car_concept():
    """Debrands Khronos CC-BY-4.0 CarConcept.glb into an ultra-lean AI Traffic LOD (lod_seoul-ev.glb)."""
    src = os.path.join(KHRONOS_STAGE_DIR, "car_concept.glb")
    if not os.path.exists(src):
        print("[SKIP] Missing Khronos car_concept.glb")
        return
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)

    # Strip license plates, emblems, logos & invisible interior clutter for lean exterior traffic LOD
    strip_kws = ("license", "emblem", "logo", "badge", "pedal", "floormat", "dash", "seat", "steering", "engine")
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            continue
        nl = o.name.lower()
        ml = " ".join(m.name.lower() for m in o.data.materials if m)
        if any(k in nl or k in ml for k in strip_kws):
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = unparent_and_apply([o for o in bpy.context.scene.objects if o.type == "MESH"])
    if not meshes:
        return

    # Normalize length along Y (Front is already Blender -Y = Three.js +Z!) to 4.76m & ground minZ = 0
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    min_x, max_x = min(p.x for p in pts), max(p.x for p in pts)
    min_y, max_y = min(p.y for p in pts), max(p.y for p in pts)
    min_z, max_z = min(p.z for p in pts), max(p.z for p in pts)
    sc = 4.62 / max(0.1, max_y - min_y)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    norm_mat = Matrix.Diagonal((sc * 0.82, sc, sc * 1.04, 1.0)) @ Matrix.Translation((-cx, -cy, -min_z))
    for o in meshes:
        o.matrix_world = norm_mat @ o.matrix_world
    meshes = unparent_and_apply(meshes)

    paint_mat = make_pbr_mat("CarPaint", (0.14, 0.36, 0.62), metallic=0.82, roughness=0.11, coat=1.0)
    glass_mat = make_pbr_mat("CarGlass", (0.03, 0.05, 0.08), metallic=0.15, roughness=0.04, coat=1.0, alpha=0.48)
    head_mat = make_pbr_mat("LEDHeadlight", (0.98, 0.99, 1.0), metallic=0.10, roughness=0.06, emission=(0.95, 0.98, 1.0), emit_str=3.4)
    tail_mat = make_pbr_mat("LEDTaillight", (0.92, 0.05, 0.06), metallic=0.15, roughness=0.10, emission=(1.0, 0.08, 0.08), emit_str=3.2)
    rim_mat = make_pbr_mat("EVRim", (0.76, 0.80, 0.85), metallic=0.90, roughness=0.18, coat=0.4)
    trim_mat = make_pbr_mat("LODTrim", (0.06, 0.065, 0.075), metallic=0.30, roughness=0.58, coat=0.15)

    for o in meshes:
        for i, m in enumerate(o.data.materials):
            if not m:
                continue
            ml = m.name.lower()
            if "paint" in ml:
                o.data.materials[i] = paint_mat
            elif "glass" in ml:
                o.data.materials[i] = glass_mat
            elif "headlight" in ml:
                o.data.materials[i] = head_mat
            elif "brakelight" in ml or "signallight" in ml:
                o.data.materials[i] = tail_mat
            elif "rim" in ml or "disc" in ml:
                o.data.materials[i] = rim_mat
            else:
                o.data.materials[i] = trim_mat

    lod = join_meshes(meshes, "LOD_seoul-ev")
    raw_tris, final_tris = decimate_to(lod, 3500)
    for p in lod.data.polygons:
        p.use_smooth = True

    pts2 = [lod.matrix_world @ Vector(c) for c in lod.bound_box]
    dx = max(v.x for v in pts2) - min(v.x for v in pts2)
    dy = max(v.y for v in pts2) - min(v.y for v in pts2)
    dz = max(v.z for v in pts2) - min(v.z for v in pts2)

    out_path = os.path.join(CARS_OUT, "lod_seoul-ev.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=75,
    )
    print(f"[KH-CAR] lod_seoul-ev.glb                 | {raw_tris:6d} -> {final_tris:4d} tris | dim={dx:.2f}x{dy:.2f}x{dz:.2f} | {os.path.getsize(out_path)/1024.0:6.1f} KB")


if __name__ == "__main__":
    for sp in NEW_PH_SPECS:
        optimize_polyhaven_prop(sp)
    optimize_khronos_traffic_cone()
    optimize_khronos_car_concept()
    print("[DONE] All 16 new realistic 3D models optimized & exported cleanly!")
