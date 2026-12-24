#!/usr/bin/env python3
"""
Blender 5.3 Headless Sculpted Pedestrian Parts Generator for InstancedMesh Crowds
Replaces primitive Box/Sphere geometry in SeoulPedestrianEngine.js with smooth,
anatomically sculpted, lightweight parts exported as a single GLB:
  site/public/models/characters/pedestrian_parts.glb (< 90 KB)

Parts (normalized for total pedestrian height ~1.22u in Three.js Y-up):
  - Ped_Head        (radius ~0.115, tapered chin, ears, subtle nose)
  - Ped_Hair_Short  (textured multi-lock sculpted dome)
  - Ped_Hair_Long   (layered bob/shoulder lock silhouette)
  - Ped_Torso       (sloped shoulders, waist taper, collar rim, height 0.44)
  - Ped_Arm         (tapered sleeve + cuffed wrist + rounded hand, height 0.38)
  - Ped_Leg         (tapered trouser + sneaker toe/sole, height 0.44)
  - Ped_Umbrella    (curved scalloped canopy dome + tip, radius 0.46)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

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


def make_neutral_mat(name="PedBase"):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.72
        bsdf.inputs["Metallic"].default_value = 0.04
    return mat


def make_loft(name, rings, segs=12, cap_bottom=True, cap_top=True):
    """Creates a smooth lofted mesh centered along Z (Blender up -> Three.js Y up)."""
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


def add_ellipsoid(name, center, radii, segs=10, rings=7):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    return obj


def build_all_parts():
    clear_scene()
    mat = make_neutral_mat("PedBase")
    parts_out = []

    # 1. Ped_Head (centered around Z=0, total height ~0.23, front=-Y -> Three.js +Z)
    head_base = make_loft("Ped_Head_Base", [
        (-0.11, 0.036, 0.038, -0.015),
        (-0.07, 0.078, 0.080, -0.008),
        (-0.02, 0.106, 0.104,  0.000),
        ( 0.04, 0.112, 0.114,  0.005),
        ( 0.09, 0.092, 0.098,  0.006),
        ( 0.12, 0.042, 0.046,  0.004),
    ], segs=14)
    nose = add_ellipsoid("Ped_Nose", (0.0, -0.105, -0.015), (0.012, 0.016, 0.016), segs=6, rings=5)
    ear_l = add_ellipsoid("Ped_EarL", (-0.108, 0.008, -0.005), (0.016, 0.020, 0.028), segs=6, rings=5)
    ear_r = add_ellipsoid("Ped_EarR", ( 0.108, 0.008, -0.005), (0.016, 0.020, 0.028), segs=6, rings=5)
    parts_out.append(join_parts([head_base, nose, ear_l, ear_r], "Ped_Head", mat))

    # 2. Ped_Hair_Short (sculpted dome + front tuft + nape volume)
    hs_cap = make_loft("HS_Cap", [
        (-0.03, 0.106, 0.112, 0.024),
        ( 0.02, 0.122, 0.126, 0.010),
        ( 0.08, 0.112, 0.120, 0.008),
        ( 0.118, 0.058, 0.064, 0.005),
    ], segs=12)
    hs_bang_l = add_ellipsoid("HS_BangL", (-0.048, -0.095, 0.045), (0.048, 0.032, 0.032), segs=8, rings=5)
    hs_bang_r = add_ellipsoid("HS_BangR", ( 0.042, -0.098, 0.050), (0.052, 0.032, 0.032), segs=8, rings=5)
    hs_crown = add_ellipsoid("HS_Crown", (0.0, 0.015, 0.096), (0.095, 0.105, 0.035), segs=8, rings=5)
    parts_out.append(join_parts([hs_cap, hs_bang_l, hs_bang_r, hs_crown], "Ped_Hair_Short", mat))

    # 3. Ped_Hair_Long (sculpted dome + shoulder-swept locks)
    hl_cap = make_loft("HL_Cap", [
        (-0.04, 0.114, 0.118, 0.022),
        ( 0.02, 0.125, 0.130, 0.010),
        ( 0.08, 0.114, 0.122, 0.008),
        ( 0.12, 0.056, 0.062, 0.006),
    ], segs=12)
    hl_back = make_loft("HL_Back", [
        (-0.18, 0.120, 0.058, 0.080),
        (-0.10, 0.128, 0.066, 0.072),
        (-0.02, 0.122, 0.062, 0.066),
    ], segs=10)
    hl_side_l = add_ellipsoid("HL_SideL", (-0.106, -0.015, -0.055), (0.032, 0.045, 0.095), segs=7, rings=5)
    hl_side_r = add_ellipsoid("HL_SideR", ( 0.106, -0.015, -0.055), (0.032, 0.045, 0.095), segs=7, rings=5)
    parts_out.append(join_parts([hl_cap, hl_back, hl_side_l, hl_side_r], "Ped_Hair_Long", mat))

    # 4. Ped_Torso (centered around Z=0, total height ~0.44, sloped shoulders + coat collar)
    torso = make_loft("Torso_Shell", [
        (-0.22, 0.132, 0.090, 0.004),
        (-0.14, 0.118, 0.082, 0.002),
        (-0.04, 0.124, 0.088, 0.000),
        ( 0.08, 0.148, 0.096, -0.004),
        ( 0.17, 0.156, 0.088, 0.000),
        ( 0.21, 0.108, 0.066, 0.002),
        ( 0.23, 0.060, 0.056, 0.002),
    ], segs=14)
    collar = make_loft("Torso_Collar", [
        (0.185, 0.076, 0.068, -0.004),
        (0.228, 0.064, 0.058, -0.002),
    ], segs=12, cap_top=False)
    parts_out.append(join_parts([torso, collar], "Ped_Torso", mat))

    # 5. Ped_Arm (centered around Z=0, length ~0.38, shoulder sleeve taper -> wrist -> hand)
    arm_sleeve = make_loft("Arm_Sleeve", [
        (-0.13, 0.036, 0.034, 0.0),
        (-0.02, 0.044, 0.042, 0.0),
        ( 0.09, 0.050, 0.048, 0.0),
        ( 0.17, 0.046, 0.044, 0.0),
        ( 0.195, 0.030, 0.028, 0.0),
    ], segs=10)
    arm_hand = add_ellipsoid("Arm_Hand", (0.0, -0.004, -0.165), (0.028, 0.022, 0.036), segs=7, rings=5)
    parts_out.append(join_parts([arm_sleeve, arm_hand], "Ped_Arm", mat))

    # 6. Ped_Leg (centered around Z=0, height ~0.44, thigh/shin taper + sneaker toe)
    leg_pant = make_loft("Leg_Pant", [
        (-0.155, 0.042, 0.044, 0.0),
        (-0.05,  0.048, 0.050, 0.0),
        ( 0.08,  0.058, 0.058, 0.0),
        ( 0.21,  0.064, 0.062, 0.0),
    ], segs=10)
    shoe = make_loft("Leg_Shoe", [
        (-0.220, 0.048, 0.078, -0.028),
        (-0.185, 0.050, 0.080, -0.030),
        (-0.155, 0.042, 0.056, -0.012),
    ], segs=10)
    parts_out.append(join_parts([leg_pant, shoe], "Ped_Leg", mat))

    # 7. Ped_Umbrella (curved dome canopy + top finial, radius 0.46)
    umb_dome = make_loft("Umb_Dome", [
        (-0.08, 0.46, 0.46, 0.0),
        (-0.02, 0.41, 0.41, 0.0),
        ( 0.04, 0.29, 0.29, 0.0),
        ( 0.09, 0.14, 0.14, 0.0),
        ( 0.12, 0.025, 0.025, 0.0),
    ], segs=12, cap_bottom=False)
    umb_tip = make_loft("Umb_Tip", [
        (0.11, 0.018, 0.018, 0.0),
        (0.17, 0.008, 0.008, 0.0),
    ], segs=6)
    parts_out.append(join_parts([umb_dome, umb_tip], "Ped_Umbrella", mat))

    out_path = os.path.join(OUT_DIR, "pedestrian_parts.glb")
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
    print(f"[PED-PARTS] pedestrian_parts.glb: {len(parts_out)} parts | {total_tris} tris | {size_kb:.1f} KB")


if __name__ == "__main__":
    build_all_parts()
