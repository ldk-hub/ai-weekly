#!/usr/bin/env python3
"""
Blender 5.3 Headless Pedestrian Street Variant Parts Generator
Creates an additive lightweight GLB without altering original pedestrian_parts.glb:
  site/public/models/characters/pedestrian_variants.glb

Parts (aligned with pedestrian_parts.glb, height ~1.22u in Three.js Y-up, front=-Y -> +Z):
  - Ped_Torso_Coat  (longer tailored trench/overcoat with flared hem & lapels)
  - Ped_Backpack    (rounded commuter backpack resting cleanly on upper/mid back)
  - Ped_Tote        (compact shoulder/crossbody tote bag silhouette)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "site", "public", "models", "characters")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj):
    if obj.type != "MESH" or not obj.data:
        return
    n = len(obj.data.polygons)
    if n > 0:
        obj.data.polygons.foreach_set("use_smooth", [True] * n)
    obj.data.update()


def make_neutral_mat(name="PedVariantBase"):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.74
        bsdf.inputs["Metallic"].default_value = 0.04
    return mat


def make_loft(name, rings, segs=12, cap_bottom=True, cap_top=True):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vrings = []
    for ring in rings:
        z, rx, ry = ring[0], ring[1], ring[2]
        cy = ring[3] if len(ring) > 3 else 0.0
        vr = []
        for s in range(segs):
            a = (s / segs) * math.tau
            vr.append(bm.verts.new((math.cos(a) * rx, cy + math.sin(a) * ry, z)))
        vrings.append(vr)
    for i in range(len(vrings) - 1):
        r0, r1 = vrings[i], vrings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    if cap_bottom and vrings:
        bm.faces.new(list(reversed(vrings[0])))
    if cap_top and vrings:
        bm.faces.new(vrings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    return obj


def add_rounded_box(name, center, half_extents, bevel_width=0.018, segments=2):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    scale_m = Matrix.Diagonal((half_extents[0], half_extents[1], half_extents[2], 1.0))
    bmesh.ops.transform(bm, matrix=scale_m, verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:],
        offset=bevel_width,
        segments=segments,
        profile=0.55,
        affect="EDGES",
        clamp_overlap=True,
    )
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    return obj


def join_parts(parts, name, mat):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    if obj.data:
        obj.data.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def build_variants():
    clear_scene()
    mat = make_neutral_mat("PedVariantBase")
    parts_out = []

    # 1. Ped_Torso_Coat (matches Ped_Torso origin, extends slightly lower for trench/overcoat silhouette)
    coat_shell = make_loft("Coat_Shell", [
        (-0.34, 0.168, 0.114, 0.008),
        (-0.24, 0.148, 0.100, 0.006),
        (-0.12, 0.128, 0.088, 0.003),
        (-0.02, 0.130, 0.090, 0.001),
        ( 0.08, 0.152, 0.098, -0.003),
        ( 0.17, 0.160, 0.090, 0.000),
        ( 0.21, 0.110, 0.068, 0.002),
        ( 0.23, 0.062, 0.056, 0.002),
    ], segs=14)
    coat_collar = make_loft("Coat_Collar", [
        (0.180, 0.088, 0.076, -0.004),
        (0.228, 0.078, 0.068, 0.002),
    ], segs=12, cap_top=False)
    coat_belt = make_loft("Coat_Belt", [
        (-0.08, 0.134, 0.093, 0.002),
        (-0.04, 0.136, 0.094, 0.002),
    ], segs=14)
    parts_out.append(join_parts([coat_shell, coat_collar, coat_belt], "Ped_Torso_Coat", mat))

    # 2. Ped_Backpack (centered around local origin so placement is offset behind torso at z=-0.12)
    bp_body = add_rounded_box("BP_Body", (0.0, 0.0, 0.0), (0.098, 0.062, 0.145), bevel_width=0.028, segments=2)
    bp_pocket = add_rounded_box("BP_Pocket", (0.0, 0.056, -0.058), (0.078, 0.024, 0.064), bevel_width=0.016, segments=2)
    bp_top = add_rounded_box("BP_Flap", (0.0, 0.012, 0.125), (0.086, 0.052, 0.032), bevel_width=0.016, segments=2)
    parts_out.append(join_parts([bp_body, bp_pocket, bp_top], "Ped_Backpack", mat))

    # 3. Ped_Tote (compact commuter tote / crossbody bag hanging beside hip)
    tote_body = add_rounded_box("Tote_Body", (0.0, 0.0, -0.04), (0.032, 0.105, 0.118), bevel_width=0.014, segments=2)
    tote_strap = make_loft("Tote_Strap", [
        (0.06, 0.018, 0.072, 0.0),
        (0.14, 0.014, 0.062, 0.0),
        (0.19, 0.012, 0.030, 0.0),
    ], segs=8)
    parts_out.append(join_parts([tote_body, tote_strap], "Ped_Tote", mat))

    out_path = os.path.join(OUT_DIR, "pedestrian_variants.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    total_tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in parts_out)
    print(f"[PED-VARIANTS] pedestrian_variants.glb: {len(parts_out)} parts | {total_tris} tris | {size_kb:.1f} KB")


if __name__ == "__main__":
    build_variants()
