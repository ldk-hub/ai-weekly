#!/usr/bin/env python3
"""
OpenGame Photorealistic 3D Prop Optimizer (Blender 5.3 Headless)
Imports raw Poly Haven CC0 glTF 1K scans from scratch staging, normalizes orientation/scale
with minY = 0 (OpenGame game-3d-animation.md contract), smartly decimates to real-time WebGL
triangle budgets, resizes textures to 512px, and exports lean single-file .glb with WebP
textures into site/public/models/props/!
"""
import bpy
import os
import math
from mathutils import Vector

STAGE_DIR = "/Users/nhn/.gemini/antigravity/brain/dfaecfaa-74fe-4516-8f16-59d0b42e57ac/scratch/polyhaven_models"
OUT_DIR = "/Users/nhn/Desktop/ai-weekly/site/public/models/props"
os.makedirs(OUT_DIR, exist_ok=True)

# Target height (meters) & target total triangles per prop for crisp 60fps WebGL InstancedMesh!
PROP_SPECS = [
    {"id": "street_lamp_01", "target_h": 7.6, "max_tris": 2200, "tex_size": 512, "is_tree": False},
    {"id": "concrete_road_barrier_02", "target_h": 1.05, "max_tris": 900, "tex_size": 512, "is_tree": False},
    {"id": "modular_street_seating", "target_h": 0.88, "max_tris": 1800, "tex_size": 512, "is_tree": False},
    {"id": "exterior_aircon_unit", "target_h": 1.15, "max_tris": 1400, "tex_size": 512, "is_tree": False},
    {"id": "island_tree_01", "target_h": 8.6, "max_tris": 7500, "tex_size": 512, "is_tree": True},
    {"id": "jacaranda_tree", "target_h": 8.2, "max_tris": 7500, "tex_size": 512, "is_tree": True},
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mesh_tri_count(obj):
    if obj.type != "MESH" or not obj.data:
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def optimize_prop(spec):
    pid = spec["id"]
    src = os.path.join(STAGE_DIR, pid, f"{pid}.gltf")
    if not os.path.exists(src):
        print(f"[SKIP] Missing {src}")
        return

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=src)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        print(f"[WARN] No meshes in {pid}")
        return

    # Unparent & apply transforms cleanly
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remove non-mesh empties
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # For modular_street_seating or multi-variant kits, keep only the primary hero cluster if wildly wide
    if pid == "modular_street_seating" and len(meshes) > 1:
        # Keep the first 3 closest objects to origin for a clean park bench unit
        meshes_sorted = sorted(meshes, key=lambda o: o.bound_box[0][0] ** 2 + o.bound_box[0][1] ** 2)
        keep = set(meshes_sorted[:3])
        for o in meshes:
            if o not in keep:
                bpy.data.objects.remove(o, do_unlink=True)
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]

    if pid == "exterior_aircon_unit" and len(meshes) > 1:
        # Keep 1 clean aircon unit (not the rusted duplicate next to it!)
        meshes_sorted = sorted(meshes, key=lambda o: ("rusted" in o.name.lower(), len(o.name)))
        keep = meshes_sorted[0]
        for o in meshes:
            if o != keep:
                bpy.data.objects.remove(o, do_unlink=True)
        meshes = [keep]

    # Join into 1 multi-material mesh (so Three.js InstancedMesh renders entire prop in 1 draw call!)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = pid

    raw_tris = get_mesh_tri_count(obj)
    # Smart Decimate if above budget
    if raw_tris > spec["max_tris"]:
        ratio = max(0.02, min(0.95, spec["max_tris"] / float(raw_tris)))
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Normalize scale to target height & ground minZ = 0 (Blender +Z -> glTF +Y)
    bbox = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    min_x = min(v.x for v in bbox)
    max_x = max(v.x for v in bbox)
    min_y = min(v.y for v in bbox)
    max_y = max(v.y for v in bbox)
    min_z = min(v.z for v in bbox)
    max_z = max(v.z for v in bbox)

    h = max(0.01, max_z - min_z)
    sc = spec["target_h"] / h
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    obj.location = (-cx * sc, -cy * sc, -min_z * sc)
    obj.scale = (sc, sc, sc)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Ensure crisp foliage alpha / double-sided materials for trees
    for mat in obj.data.materials:
        if not mat:
            continue
        if spec["is_tree"] and ("leaf" in mat.name.lower() or "leaves" in mat.name.lower() or "branch" in mat.name.lower()):
            mat.use_backface_culling = False

    # Downscale packed/linked textures cleanly to tex_size (e.g., 512px) for lightweight WebGL payload!
    tex_size = spec["tex_size"]
    for img in bpy.data.images:
        if img.size[0] > tex_size or img.size[1] > tex_size:
            img.scale(tex_size, tex_size)
        try:
            img.pack()
        except Exception:
            pass

    final_tris = get_mesh_tri_count(obj)
    out_path = os.path.join(OUT_DIR, f"{pid}.glb")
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
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[PROP-OPT] {pid}: {raw_tris} -> {final_tris} tris | height={spec['target_h']}m | {kb:.1f} KB")


for sp in PROP_SPECS:
    optimize_prop(sp)
print("[DONE] All Poly Haven CC0 photorealistic 3D props optimized & exported!")
