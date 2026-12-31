#!/usr/bin/env python3
"""
Blender 5.3.0 Procedural Hero Landmark Generator — Seoul Outer 4 Districts Pack
Produces 5 clean-room PBR .glb hero landmarks under site/public/models/landmarks/:
  1. sangam_worldcup_stadium.glb   (상암 서울월드컵경기장 · 전통 방패연 케이블 지붕)
  2. magok_botanic_dome.glb        (강서 마곡 서울식물원 온실 유리 돔 파빌리온)
  3. mokdong_hyperion_sbs.glb      (강서·양천 목동 하이페리온 3동 & SBS 방송센터)
  4. nowon_kyunghee_peacehall.glb  (노원·청량리 경희대 평화의전당 고딕 석조 본관)
  5. gangdong_kspo_dome.glb        (강동·올림픽공원 KSPO 돔 · 원형 케이블 아레나)
"""
import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
OUT_DIR = os.path.join(ROOT_DIR, "site/public/models/landmarks")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def solid_mat(name, rgb, roughness=0.5, metalness=0.1, emission=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if emission is not None and emit_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def add_box(bm, mat_idx, size_xyz, center_xyz, rot_euler=(0.0, 0.0, 0.0)):
    sx, sy, sz = size_xyz
    m = Matrix.Translation(center_xyz) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx


def add_cyl(bm, mat_idx, r1, r2, depth, center_xyz, segs=16, rot_euler=(0.0, 0.0, 0.0)):
    m = Matrix.Translation(center_xyz) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx


def add_sphere(bm, mat_idx, radius, center_xyz, segs=16, rings=10, scale_xyz=(1.0, 1.0, 1.0)):
    m = Matrix.Translation(center_xyz) @ Matrix.Diagonal((*scale_xyz, 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_idx


def export_glb(name, bm, mats):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.verts:
        min_z = min(v.co.z for v in bm.verts)
        if abs(min_z) > 1e-4:
            bmesh.ops.translate(bm, verts=bm.verts, vec=(0.0, 0.0, -min_z))
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * 0.1, co.y * 0.1)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * 0.1, co.z * 0.1)
            else:
                loop[uv_layer].uv = (co.x * 0.1, co.z * 0.1)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    out_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    tris = sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)
    kb = os.path.getsize(out_path) / 1024.0
    print(f"  [EXPORTED] {name}.glb | {tris} tris | {kb:.1f} KB")
    return tris, kb


def build_sangam_worldcup():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("wc_pitch", (0.16, 0.56, 0.24), roughness=0.9),
        solid_mat("wc_bowl", (0.76, 0.78, 0.82), roughness=0.72),
        solid_mat("wc_kite_roof", (0.94, 0.96, 0.99), roughness=0.28, metalness=0.18, emission=(0.75, 0.88, 1.0), emit_strength=0.45),
        solid_mat("wc_mast", (0.86, 0.88, 0.92), roughness=0.35, metalness=0.72),
        solid_mat("wc_glow", (1.0, 0.42, 0.24), roughness=0.2, emission=(1.0, 0.45, 0.22), emit_strength=1.5),
    ]
    # Rectangular football pitch + outer concrete bowl
    add_box(bm, 0, (18.0, 26.0, 0.35), (0, 0, 0.175))
    for sx, sy, w, d in [(0, 15.5, 28, 5.2), (0, -15.5, 28, 5.2), (13.0, 0, 5.2, 26), (-13.0, 0, 5.2, 26)]:
        add_box(bm, 1, (w, d, 6.2), (sx, sy, 3.1))
    # Signature Korean Shield-Kite (방패연) cantilevered white canopy roof + 16 angled steel masts
    for sx, sy, w, d in [(0, 15.5, 34, 8.6), (0, -15.5, 34, 8.6), (13.4, 0, 8.6, 26), (-13.4, 0, 8.6, 26)]:
        add_box(bm, 2, (w, d, 0.85), (sx, sy, 7.6))
    for i in range(16):
        a = (i / 16) * math.pi * 2
        mx = math.cos(a) * 16.5
        my = math.sin(a) * 19.5
        add_cyl(bm, 3, 0.24, 0.34, 12.8, (mx, my, 6.4), segs=8)
        add_sphere(bm, 4, 0.45, (mx, my, 12.9), segs=8, rings=6)
    return export_glb("sangam_worldcup_stadium", bm, mats)


def build_magok_botanic():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("mb_glass", (0.68, 0.90, 0.96), roughness=0.12, metalness=0.42, emission=(0.38, 0.82, 0.72), emit_strength=0.65),
        solid_mat("mb_rib", (0.86, 0.89, 0.92), roughness=0.32, metalness=0.72),
        solid_mat("mb_green", (0.18, 0.56, 0.26), roughness=0.88),
        solid_mat("mb_plaza", (0.66, 0.68, 0.72), roughness=0.8),
    ]
    # Bowl-shaped Seoul Botanic Park Conservatory (concave flower-petal skylight roof!)
    add_cyl(bm, 3, 16.5, 17.0, 0.6, (0, 0, 0.3), segs=28)
    add_cyl(bm, 0, 14.5, 12.8, 5.2, (0, 0, 3.2), segs=28)
    add_cyl(bm, 1, 14.9, 14.9, 0.55, (0, 0, 5.95), segs=28)
    add_sphere(bm, 2, 7.6, (0, 0, 2.4), segs=16, rings=8, scale_xyz=(1.0, 1.0, 0.48))
    for k in range(12):
        a = (k / 12) * math.pi * 2
        add_box(bm, 1, (0.35, 14.6, 5.4), (math.cos(a) * 7.2, math.sin(a) * 7.2, 3.3), rot_euler=(0, 0, a + math.pi * 0.5))
    return export_glb("magok_botanic_dome", bm, mats)


def build_mokdong_hyperion():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("mh_glass", (0.24, 0.44, 0.64), roughness=0.18, metalness=0.68, emission=(0.42, 0.72, 0.96), emit_strength=0.45),
        solid_mat("mh_silver", (0.78, 0.82, 0.86), roughness=0.32, metalness=0.72),
        solid_mat("mh_sbs", (0.94, 0.42, 0.16), roughness=0.28, metalness=0.4, emission=(0.98, 0.46, 0.14), emit_strength=1.25),
    ]
    # Mokdong Hyperion 3 Iconic Residential Skyscrapers (69F / 59F / 54F -> 48u / 42u / 38u)
    for tx, ty, h in [(-8.5, -3.0, 48.0), (0.5, 4.5, 42.0), (9.0, -2.0, 38.0)]:
        add_box(bm, 0, (6.2, 6.2, h), (tx, ty, h * 0.5))
        add_cyl(bm, 1, 1.8, 3.4, 3.6, (tx, ty, h + 1.8), segs=8)
    # SBS Broadcast Prism Center beside Hyperion
    add_box(bm, 1, (10.0, 7.2, 16.0), (-14.5, 7.5, 8.0))
    add_box(bm, 2, (10.2, 0.4, 2.2), (-14.5, 11.2, 14.2))
    return export_glb("mokdong_hyperion_sbs", bm, mats)


def build_nowon_peacehall():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("np_stone", (0.82, 0.78, 0.72), roughness=0.74),
        solid_mat("np_roof", (0.28, 0.34, 0.44), roughness=0.48, metalness=0.28),
        solid_mat("np_stained", (0.98, 0.74, 0.28), roughness=0.2, emission=(1.0, 0.76, 0.30), emit_strength=1.35),
    ]
    # Kyunghee Grand Peace Hall Gothic Stone Facade + Twin Spires
    add_box(bm, 0, (18.0, 14.0, 1.2), (0, 0, 0.6))
    add_box(bm, 0, (15.0, 11.0, 9.6), (0, -0.5, 6.0))
    for sx in (-6.6, 6.6):
        add_box(bm, 0, (3.2, 3.2, 13.5), (sx, 4.6, 7.95))
        add_cyl(bm, 1, 1.9, 0.12, 5.2, (sx, 4.6, 17.3), segs=8)
    add_cyl(bm, 2, 2.4, 2.4, 0.4, (0, 5.1, 7.6), segs=16, rot_euler=(math.pi * 0.5, 0, 0))
    add_box(bm, 1, (15.4, 11.4, 1.4), (0, -0.5, 11.5))
    return export_glb("nowon_kyunghee_peacehall", bm, mats)


def build_gangdong_kspo():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("ks_concrete", (0.76, 0.78, 0.80), roughness=0.76),
        solid_mat("ks_dome", (0.92, 0.94, 0.98), roughness=0.30, metalness=0.25, emission=(0.55, 0.82, 1.0), emit_strength=0.45),
        solid_mat("ks_led", (0.18, 0.82, 1.0), roughness=0.2, emission=(0.18, 0.82, 1.0), emit_strength=1.45),
    ]
    # Olympic Park KSPO Dome (Cable-Suspended Circular Arena)
    add_cyl(bm, 0, 15.8, 16.4, 4.8, (0, 0, 2.4), segs=32)
    add_cyl(bm, 2, 16.1, 16.1, 0.45, (0, 0, 4.9), segs=32)
    add_sphere(bm, 1, 15.6, (0, 0, 4.6), segs=32, rings=12, scale_xyz=(1.0, 1.0, 0.34))
    for k in range(16):
        a = (k / 16) * math.pi * 2
        add_cyl(bm, 0, 0.25, 0.3, 6.2, (math.cos(a) * 16.6, math.sin(a) * 16.6, 3.1), segs=6)
    return export_glb("gangdong_kspo_dome", bm, mats)


def main():
    builders = [
        build_sangam_worldcup,
        build_magok_botanic,
        build_mokdong_hyperion,
        build_nowon_peacehall,
        build_gangdong_kspo,
    ]
    print(f"=== Generating {len(builders)} Outer Seoul Hero Landmarks -> {OUT_DIR} ===")
    for fn in builders:
        fn()


if __name__ == "__main__":
    main()
