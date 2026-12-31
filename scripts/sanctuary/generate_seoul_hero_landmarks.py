#!/usr/bin/env python3
"""
Blender 5.3.0 Procedural Hero Landmark Generator — Seoul 14 Strategic Hero Packs
Produces 14 clean-room, multi-material PBR .glb assets grounded at minY = 0 (glTF Y-up)
with embedded procedural textures and zero external URIs under site/public/models/landmarks/:
  1. cheongwadae_main.glb          (청와대 본관 · 청기와 팔작지붕 · 좌우 별채)
  2. ddp_complex.glb               (DDP 동대문디자인플라자 · 3중 곡면 쉘 · 어울림광장)
  3. myeongdong_cathedral.glb      (명동성당 · 고딕 적벽돌 라틴십자형 · 45m 첨탑 · 장미창)
  4. deoksugung_seokjojeon.glb     (덕수궁 석조전 · 신고전주의 이오니아 열주 · 정원 분수)
  5. namsan_plaza_complex.glb      (남산 정상 8각 광장 · 사랑의 자물쇠 펜스 · 봉수대 5구 · 상부승강장)
  6. national_museum_kr.glb        (국립중앙박물관 · 중앙 열린마당 · 수평 대칭 석재 매스)
  7. sebit_island.glb              (반포 세빛섬 · 가빛/채빛/솔빛 연꽃 돔 + 예빛섬 스크린)
  8. gangnam_kyobo_tower.glb       (신논현 교보타워 · 마리오 보타 적벽돌 트윈타워 · 브릿지)
  9. apgujeong_galleria.glb        (압구정 갤러리아 · 유리 디스크 파사드)
 10. sac_opera_house.glb           (예술의전당 오페라하우스 · 전통 갓 지붕)
 11. jamsil_baseball_stadium.glb   (잠실야구장 · 다이아몬드 내야 · 녹색 외야 · 전광판 · 6조명탑)
 12. magic_island_castle.glb       (롯데월드 매직아일랜드 성 · 7첨탑 · 성문 · 자이로드롭)
 13. seongsu_dior_daelim.glb       (성수 연무장길 · 디올 성수 유리궁전 + 붉은벽돌 대림창고)
 14. ttukseom_jbug.glb             (뚝섬한강공원 자벌레 · 은빛 곡면 전망 통로)

Run:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python scripts/sanctuary/generate_seoul_hero_landmarks.py
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
OUT_DIR = os.path.join(ROOT_DIR, "site/public/models/landmarks")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_image_texture(name, width, height, pixel_fn, srgb=True):
    img = bpy.data.images.new(name=name, width=width, height=height, alpha=True)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    buf = [0.0] * (width * height * 4)
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixel_fn(x, y, width, height)
            i = (y * width + x) * 4
            buf[i] = max(0.0, min(1.0, r))
            buf[i + 1] = max(0.0, min(1.0, g))
            buf[i + 2] = max(0.0, min(1.0, b))
            buf[i + 3] = max(0.0, min(1.0, a))
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def solid_mat(name, rgb, roughness=0.55, metalness=0.1, emission=None, emit_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
    if emission is not None and emit_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def grid_facade_mat(name, base_rgb, win_rgb, cols, rows, roughness=0.4, metalness=0.2, emit_strength=0.45, seed=1):
    def pix(x, y, w, h):
        u = (x / w) * cols
        v = (y / h) * rows
        fu = u - math.floor(u)
        fv = v - math.floor(v)
        if fu < 0.12 or fu > 0.88 or fv < 0.25 or fv > 0.92:
            return (*base_rgb, 1.0)
        hv = math.sin(math.floor(u) * 91.7 + math.floor(v) * 213.3 + seed * 17.1) * 43758.5453
        frac = hv - math.floor(hv)
        if emit_strength > 0 and frac < 0.42:
            return (win_rgb[0] * 0.4 + 0.58, win_rgb[1] * 0.4 + 0.48, win_rgb[2] * 0.4 + 0.30, 1.0)
        t = 0.82 + 0.28 * frac
        return (win_rgb[0] * t, win_rgb[1] * t, win_rgb[2] * t, 1.0)

    def epix(x, y, w, h):
        u = (x / w) * cols
        v = (y / h) * rows
        fu = u - math.floor(u)
        fv = v - math.floor(v)
        if fu < 0.14 or fu > 0.86 or fv < 0.28 or fv > 0.90:
            return (0.0, 0.0, 0.0, 1.0)
        hv = math.sin(math.floor(u) * 91.7 + math.floor(v) * 213.3 + seed * 17.1) * 43758.5453
        frac = hv - math.floor(hv)
        if frac < 0.42:
            return (0.98, 0.82, 0.52, 1.0)
        return (0.0, 0.0, 0.0, 1.0)

    diff = make_image_texture(f"{name}_d", 64, 64, pix, True)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = diff
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if emit_strength > 0:
        em = make_image_texture(f"{name}_e", 64, 64, epix, True)
        en = nt.nodes.new("ShaderNodeTexImage")
        en.image = em
        nt.links.new(en.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def add_box(bm, mat_idx, size_xyz, center_xyz, rot_euler=(0.0, 0.0, 0.0)):
    sx, sy, sz = size_xyz
    m = (
        Matrix.Translation(center_xyz)
        @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    faces = {f for v in res["verts"] for f in v.link_faces}
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_cyl(bm, mat_idx, r1, r2, depth, center_xyz, segs=16, rot_euler=(0.0, 0.0, 0.0)):
    m = Matrix.Translation(center_xyz) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m
    )
    faces = {f for v in res["verts"] for f in v.link_faces}
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_sphere(bm, mat_idx, radius, center_xyz, segs=16, rings=10, scale_xyz=(1.0, 1.0, 1.0)):
    m = Matrix.Translation(center_xyz) @ Matrix.Diagonal((*scale_xyz, 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)
    faces = {f for v in res["verts"] for f in v.link_faces}
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_gable_roof(bm, mat_idx, w, d, h, base_xyz, overhang=0.6):
    """Creates a hipped/paljak-like trapezoidal roof mass grounded at base_xyz.z."""
    x0, y0, z0 = base_xyz
    hw = w * 0.5 + overhang
    hd = d * 0.5 + overhang
    tw = max(0.4, w * 0.34)
    td = max(0.25, d * 0.08)
    v0 = bm.verts.new((x0 - hw, y0 - hd, z0))
    v1 = bm.verts.new((x0 + hw, y0 - hd, z0))
    v2 = bm.verts.new((x0 + hw, y0 + hd, z0))
    v3 = bm.verts.new((x0 - hw, y0 + hd, z0))
    v4 = bm.verts.new((x0 - tw, y0 - td, z0 + h))
    v5 = bm.verts.new((x0 + tw, y0 - td, z0 + h))
    v6 = bm.verts.new((x0 + tw, y0 + td, z0 + h))
    v7 = bm.verts.new((x0 - tw, y0 + td, z0 + h))
    quads = [
        (v0, v1, v5, v4),
        (v1, v2, v6, v5),
        (v2, v3, v7, v6),
        (v3, v0, v4, v7),
        (v4, v5, v6, v7),
        (v3, v2, v1, v0),
    ]
    for q in quads:
        try:
            f = bm.faces.new(q)
            f.material_index = mat_idx
        except ValueError:
            pass


def finalize_and_export(name, bm, mats):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Ground mesh cleanly at minZ = 0 in Blender (becomes minY = 0 in glTF Y-up)
    if bm.verts:
        min_z = min(v.co.z for v in bm.verts)
        if abs(min_z) > 1e-4:
            bmesh.ops.translate(bm, verts=bm.verts, vec=(0.0, 0.0, -min_z))
    # Simple box-projected UVs for clean procedural texture mapping
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * 0.12, co.y * 0.12)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * 0.12, co.z * 0.12)
            else:
                loop[uv_layer].uv = (co.x * 0.12, co.z * 0.12)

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


# -------------------------------------------------------------------------
# 1. 청와대 본관 (Cheongwadae)
# -------------------------------------------------------------------------
def build_cheongwadae():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("cwd_granite", (0.78, 0.77, 0.74), roughness=0.78),          # 0
        grid_facade_mat("cwd_wall", (0.86, 0.85, 0.82), (0.28, 0.36, 0.44), 10, 4, emit_strength=0.45, seed=11),  # 1
        solid_mat("cwd_blue_tile", (0.09, 0.34, 0.64), roughness=0.34, metalness=0.18),  # 2 청기와!
        solid_mat("cwd_lawn", (0.20, 0.48, 0.24), roughness=0.92),             # 3
        solid_mat("cwd_gold_trim", (0.86, 0.72, 0.34), roughness=0.32, metalness=0.65, emission=(0.9, 0.75, 0.35), emit_strength=0.35),  # 4
    ]
    # Courtyard lawn & granite terrace
    add_box(bm, 3, (34.0, 22.0, 0.25), (0, 2.0, 0.125))
    add_box(bm, 0, (28.0, 14.0, 0.9), (0, -2.0, 0.45))
    add_box(bm, 0, (8.0, 5.0, 0.45), (0, 5.5, 0.225))
    # Main central building (2-story) + colonnade
    add_box(bm, 1, (16.0, 8.6, 5.2), (0, -2.0, 3.5))
    for i in range(-5, 6):
        add_cyl(bm, 0, 0.24, 0.28, 5.2, (i * 1.45, 2.45, 3.5), segs=10)
    # Grand layered blue-tile Paljak roof
    add_gable_roof(bm, 2, 17.6, 9.8, 3.1, (0, -2.0, 6.05), overhang=1.1)
    add_box(bm, 4, (11.2, 0.45, 0.45), (0, -2.0, 9.35))
    # Symmetrical left & right wings (Sejong-sil, Chungmu-sil)
    for sx in (-12.8, 12.8):
        add_box(bm, 1, (7.4, 6.2, 3.6), (sx, 0.6, 2.5))
        add_gable_roof(bm, 2, 8.0, 6.8, 2.1, (sx, 0.6, 4.25), overhang=0.6)
    return finalize_and_export("cheongwadae_main", bm, mats)


# -------------------------------------------------------------------------
# 2. DDP 동대문디자인플라자
# -------------------------------------------------------------------------
def build_ddp():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("ddp_alum", (0.82, 0.85, 0.89), roughness=0.28, metalness=0.78),      # 0
        solid_mat("ddp_plaza", (0.52, 0.56, 0.62), roughness=0.80),                     # 1
        solid_mat("ddp_glass", (0.14, 0.22, 0.34), roughness=0.14, metalness=0.55, emission=(0.55, 0.78, 1.0), emit_strength=0.6),  # 2
        solid_mat("ddp_rose_led", (0.98, 0.96, 0.92), roughness=0.25, emission=(0.95, 0.90, 0.78), emit_strength=1.45),  # 3
    ]
    add_box(bm, 1, (30.0, 18.0, 0.4), (0, 0, 0.2))
    # Flowing 3-lobe Zaha Hadid aluminum shell
    lobes = [(-7.5, -1.2, 8.2, 5.4, 5.6), (0.5, 0.6, 9.6, 6.6, 6.4), (8.2, -0.8, 7.6, 5.0, 5.0)]
    for lx, ly, rx, ry, h in lobes:
        add_sphere(bm, 0, 1.0, (lx, ly, h * 0.42), segs=22, rings=10, scale_xyz=(rx, ry, h * 0.58))
        # Ribbon window cut-in band
        add_cyl(bm, 2, rx * 0.92, rx * 0.96, 1.25, (lx, ly, h * 0.32), segs=20)
    # Sunken courtyard ramp & canopy
    add_box(bm, 0, (12.0, 3.2, 0.6), (0.0, 6.2, 1.8), rot_euler=(0.14, 0, 0))
    # LED Rose Garden cluster on east terrace
    for ix in range(-4, 5):
        for iy in range(-2, 3):
            add_cyl(bm, 3, 0.14, 0.18, 0.7, (11.2 + ix * 0.75, 5.6 + iy * 0.75, 0.75), segs=6)
    return finalize_and_export("ddp_complex", bm, mats)


# -------------------------------------------------------------------------
# 3. 명동성당 (Gothic Red-Brick Cathedral)
# -------------------------------------------------------------------------
def build_myeongdong():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("md_brick", (0.58, 0.24, 0.18), roughness=0.78),                       # 0
        solid_mat("md_roof", (0.26, 0.30, 0.35), roughness=0.52, metalness=0.25),        # 1
        solid_mat("md_granite", (0.74, 0.72, 0.68), roughness=0.82),                     # 2
        solid_mat("md_stained", (0.95, 0.62, 0.24), roughness=0.18, emission=(1.0, 0.68, 0.28), emit_strength=1.35),  # 3
        solid_mat("md_gold", (0.92, 0.76, 0.32), roughness=0.28, metalness=0.8),         # 4
    ]
    # Elevated church plaza & steps
    add_box(bm, 2, (16.0, 24.0, 1.0), (0, 0, 0.5))
    add_box(bm, 2, (8.0, 3.0, 0.5), (0, 12.6, 0.25))
    # Main Latin-cross nave & transept
    add_box(bm, 0, (9.4, 18.6, 7.6), (0, -0.5, 4.8))
    add_box(bm, 0, (14.2, 6.2, 6.8), (0, -2.5, 4.4))
    # Steep pitched Gothic roofs
    add_gable_roof(bm, 1, 9.8, 19.0, 3.8, (0, -0.5, 8.6), overhang=0.3)
    add_gable_roof(bm, 1, 14.6, 6.6, 3.0, (0, -2.5, 7.8), overhang=0.3)
    # 45m (9u -> 16.5u dramatic) bell tower & spire
    add_box(bm, 0, (4.2, 4.2, 12.2), (0, 8.8, 7.1))
    add_cyl(bm, 1, 2.35, 0.14, 6.2, (0, 8.8, 16.3), segs=8)
    # Cross atop spire
    add_box(bm, 4, (0.22, 0.22, 1.8), (0, 8.8, 20.1))
    add_box(bm, 4, (1.1, 0.22, 0.22), (0, 8.8, 20.5))
    # Glowing Gothic Rose Window & arched side windows
    add_cyl(bm, 3, 1.25, 1.25, 0.35, (0, 10.95, 7.8), segs=16, rot_euler=(math.pi * 0.5, 0, 0))
    for sy in (-6.5, -2.5, 1.5, 5.2):
        add_box(bm, 3, (9.62, 1.1, 3.2), (0, sy, 5.4))
    return finalize_and_export("myeongdong_cathedral", bm, mats)


# -------------------------------------------------------------------------
# 4. 덕수궁 석조전 (Neoclassical Granite Palace + Garden Fountain)
# -------------------------------------------------------------------------
def build_seokjojeon():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("sj_granite", (0.82, 0.80, 0.76), roughness=0.72),                     # 0
        grid_facade_mat("sj_wall", (0.84, 0.82, 0.78), (0.22, 0.30, 0.38), 10, 4, emit_strength=0.5, seed=4),  # 1
        solid_mat("sj_roof", (0.34, 0.38, 0.42), roughness=0.58, metalness=0.22),        # 2
        solid_mat("sj_water", (0.14, 0.52, 0.72), roughness=0.12, metalness=0.25),       # 3
    ]
    # Raised terrace & double steps
    add_box(bm, 0, (20.0, 11.0, 1.2), (0, -2.0, 0.6))
    add_box(bm, 0, (7.0, 2.8, 0.65), (0, 4.4, 0.32))
    # Main 3-story Neoclassical body
    add_box(bm, 1, (18.4, 8.6, 6.2), (0, -2.0, 4.3))
    # 8 Ionic front columns + triangular pediment
    for i in range(-3, 5):
        cx = (i - 0.5) * 1.65
        add_cyl(bm, 0, 0.24, 0.26, 5.8, (cx, 2.8, 4.1), segs=12)
    add_box(bm, 0, (13.6, 1.4, 0.7), (0, 2.8, 7.25))
    add_gable_roof(bm, 0, 13.4, 2.0, 1.8, (0, 2.5, 7.55), overhang=0.2)
    add_box(bm, 2, (18.8, 8.8, 0.6), (0, -2.0, 7.7))
    # Front Western Garden Fountain Basin
    add_cyl(bm, 0, 3.2, 3.4, 0.45, (0, 8.4, 0.225), segs=20)
    add_cyl(bm, 3, 2.8, 2.8, 0.48, (0, 8.4, 0.24), segs=20)
    add_cyl(bm, 0, 0.45, 0.65, 1.6, (0, 8.4, 1.0), segs=12)
    return finalize_and_export("deoksugung_seokjojeon", bm, mats)


# -------------------------------------------------------------------------
# 5. 남산 정상 광장 · 사랑의 자물쇠 펜스 · 남산 봉수대 · 케이블카 상부승강장
# -------------------------------------------------------------------------
def build_namsan_plaza():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("ns_stone", (0.64, 0.62, 0.58), roughness=0.84),                       # 0
        solid_mat("ns_wood", (0.58, 0.42, 0.28), roughness=0.80),                        # 1
        solid_mat("ns_pink_lock", (0.95, 0.28, 0.54), roughness=0.32, metalness=0.55, emission=(0.95, 0.25, 0.55), emit_strength=0.45),  # 2
        solid_mat("ns_cyan_lock", (0.16, 0.78, 0.96), roughness=0.32, metalness=0.55, emission=(0.15, 0.75, 0.95), emit_strength=0.45),  # 3
        solid_mat("ns_gold_lock", (0.98, 0.78, 0.20), roughness=0.28, metalness=0.65, emission=(0.98, 0.76, 0.20), emit_strength=0.55),  # 4
        solid_mat("ns_fire", (1.0, 0.42, 0.08), roughness=0.25, emission=(1.0, 0.45, 0.06), emit_strength=2.2),  # 5 봉수대 화염!
        solid_mat("ns_steel", (0.28, 0.34, 0.42), roughness=0.38, metalness=0.72),       # 6
    ]
    # Wide 2-tier wooden & granite observation deck around N Seoul Tower base (leaves center r=9.5 clear)
    for i in range(12):
        ang = (i / 12) * math.pi * 2
        cx = math.cos(ang) * 12.2
        cy = math.sin(ang) * 12.2
        add_box(bm, 1, (5.2, 6.2, 0.55), (cx, cy, 0.275), rot_euler=(0, 0, ang))
        # Love-lock colorful observation fence panels on perimeter
        fx = math.cos(ang) * 14.8
        fy = math.sin(ang) * 14.8
        add_box(bm, 6, (0.18, 5.8, 1.35), (fx, fy, 1.2), rot_euler=(0, 0, ang))
        add_box(bm, 2 + (i % 3), (0.34, 4.9, 0.78), (fx, fy, 1.22), rot_euler=(0, 0, ang))
    # Giant Glowing Heart Photo Arch on south lookout
    for sx in (-1.2, 1.2):
        add_cyl(bm, 2, 0.22, 0.22, 3.2, (sx, 13.8, 2.2), segs=10, rot_euler=(0, sx * 0.22, 0))
    add_sphere(bm, 2, 0.85, (-0.75, 13.8, 3.7), segs=12, rings=8)
    add_sphere(bm, 2, 0.85, (0.75, 13.8, 3.7), segs=12, rings=8)
    # 5-Hearth Namsan Beacon Mound (봉수대) on east terrace
    add_box(bm, 0, (12.0, 4.2, 1.2), (18.5, 4.0, 0.6))
    for bi in range(-2, 3):
        bx = 18.5 + bi * 2.1
        add_cyl(bm, 0, 0.72, 0.86, 1.6, (bx, 4.0, 2.0), segs=10)
        add_cyl(bm, 5, 0.12, 0.55, 1.1, (bx, 4.0, 3.2), segs=8)
    # Upper Cable Car Station terminal on NW terrace
    add_box(bm, 0, (7.6, 5.2, 3.6), (-12.5, -10.5, 1.8))
    add_box(bm, 6, (8.4, 5.8, 0.45), (-12.5, -10.5, 3.8))
    return finalize_and_export("namsan_plaza_complex", bm, mats)


# -------------------------------------------------------------------------
# 6. 국립중앙박물관 (National Museum of Korea)
# -------------------------------------------------------------------------
def build_national_museum():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("nm_sandstone", (0.76, 0.72, 0.64), roughness=0.76),                   # 0
        grid_facade_mat("nm_glass", (0.72, 0.69, 0.62), (0.20, 0.28, 0.36), 14, 4, emit_strength=0.45, seed=6),  # 1
        solid_mat("nm_dark", (0.24, 0.26, 0.30), roughness=0.52, metalness=0.45),        # 2
    ]
    # Stepped granite foundation
    add_box(bm, 0, (44.0, 14.0, 0.8), (0, 0, 0.4))
    # East & West Monumental Wings separated by Open Plaza (열린마당!)
    add_box(bm, 1, (16.5, 11.2, 8.8), (-13.0, 0, 5.2))
    add_box(bm, 1, (16.5, 11.2, 8.8), (13.0, 0, 5.2))
    # Iconic continuous horizontal roof canopy spanning across the Open Plaza
    add_box(bm, 0, (44.4, 12.6, 1.35), (0, 0, 10.2))
    add_box(bm, 2, (10.0, 11.0, 0.45), (0, 0, 9.4))
    # Framing columns in Open Plaza
    for sx in (-4.2, 4.2):
        for sy in (-4.2, 0.0, 4.2):
            add_cyl(bm, 0, 0.42, 0.45, 8.8, (sx, sy, 5.2), segs=10)
    return finalize_and_export("national_museum_kr", bm, mats)


# -------------------------------------------------------------------------
# 7. 반포 세빛섬 (Sebitseom — 3 Lotus Glass Islands + Yevit Screen)
# -------------------------------------------------------------------------
def build_sebit_island():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("sb_deck", (0.36, 0.40, 0.46), roughness=0.72, metalness=0.25),        # 0
        solid_mat("sb_cyan", (0.22, 0.78, 0.96), roughness=0.14, metalness=0.45, emission=(0.18, 0.76, 1.0), emit_strength=1.15),   # 1
        solid_mat("sb_magenta", (0.94, 0.32, 0.72), roughness=0.14, metalness=0.45, emission=(0.96, 0.28, 0.72), emit_strength=1.15), # 2
        solid_mat("sb_gold", (0.98, 0.76, 0.26), roughness=0.14, metalness=0.45, emission=(0.98, 0.74, 0.24), emit_strength=1.15),   # 3
        solid_mat("sb_glass", (0.16, 0.26, 0.38), roughness=0.10, metalness=0.62),       # 4
    ]
    islands = [
        (-11.0, 1.5, 6.2, 4.6, 1),  # 가빛섬 (largest)
        (0.5, -2.5, 4.8, 3.8, 2),   # 채빛섬
        (10.2, 1.0, 3.8, 3.2, 3),   # 솔빛섬
    ]
    for ix, iy, rad, h, m_idx in islands:
        add_cyl(bm, 0, rad * 1.15, rad * 1.18, 0.55, (ix, iy, 0.275), segs=20)
        add_sphere(bm, 4, rad * 0.85, (ix, iy, h * 0.42), segs=18, rings=8, scale_xyz=(1.0, 0.92, h / (rad * 1.35)))
        # Glowing lotus-petal vertical ribs
        for k in range(8):
            a = (k / 8) * math.pi * 2
            add_box(bm, m_idx, (0.28, rad * 1.72, h * 0.78), (ix, iy, h * 0.45), rot_euler=(0, 0, a))
    # Connecting floating bridges
    add_box(bm, 0, (12.0, 1.6, 0.35), (-5.2, -0.5, 0.45), rot_euler=(0, 0, -0.32))
    add_box(bm, 0, (10.5, 1.6, 0.35), (5.3, -0.8, 0.45), rot_euler=(0, 0, 0.34))
    # Yevit outdoor media art arch screen
    add_box(bm, 0, (6.4, 3.2, 0.5), (0.0, 6.2, 0.25))
    add_box(bm, 1, (5.4, 0.35, 3.2), (0.0, 6.2, 2.2))
    return finalize_and_export("sebit_island", bm, mats)


# -------------------------------------------------------------------------
# 8. 신논현 교보타워 (Mario Botta Twin Red-Brick Towers)
# -------------------------------------------------------------------------
def build_kyobo_tower():
    clear_scene()
    bm = bmesh.new()
    mats = [
        grid_facade_mat("kb_brick", (0.64, 0.25, 0.18), (0.22, 0.28, 0.34), 8, 18, roughness=0.68, emit_strength=0.45, seed=8),  # 0
        solid_mat("kb_glass", (0.22, 0.42, 0.58), roughness=0.14, metalness=0.65, emission=(0.45, 0.72, 0.96), emit_strength=0.45),  # 1
        solid_mat("kb_stone", (0.48, 0.46, 0.44), roughness=0.78),  # 2
    ]
    add_box(bm, 2, (16.5, 13.5, 0.8), (0, 0, 0.4))
    # Twin striped red-brick towers A & B
    add_box(bm, 0, (6.2, 11.2, 23.5), (-4.4, 0, 12.55))
    add_box(bm, 0, (6.2, 11.2, 23.5), (4.4, 0, 12.55))
    # Iconic central glass atrium & upper connecting skybridge
    add_cyl(bm, 1, 2.4, 2.4, 15.5, (0, 0, 8.55), segs=16)
    add_box(bm, 1, (4.0, 6.5, 4.2), (0, 0, 21.8))
    add_box(bm, 0, (15.2, 2.2, 1.4), (0, 0, 24.4))
    return finalize_and_export("gangnam_kyobo_tower", bm, mats)


# -------------------------------------------------------------------------
# 9. 압구정 갤러리아 명품관 (Iridescent Disc Facade)
# -------------------------------------------------------------------------
def build_galleria():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("gal_base", (0.20, 0.22, 0.28), roughness=0.42, metalness=0.55),       # 0
        solid_mat("gal_disc1", (0.95, 0.78, 0.56), roughness=0.18, metalness=0.65, emission=(0.98, 0.76, 0.46), emit_strength=0.95),  # 1
        solid_mat("gal_disc2", (0.58, 0.84, 0.98), roughness=0.18, metalness=0.65, emission=(0.45, 0.82, 1.0), emit_strength=0.95),   # 2
        solid_mat("gal_disc3", (0.96, 0.54, 0.78), roughness=0.18, metalness=0.65, emission=(0.96, 0.44, 0.76), emit_strength=0.95),  # 3
    ]
    add_box(bm, 0, (22.0, 14.0, 9.6), (0, 0, 4.8))
    # Iconic 3D iridescent circular glass-disc skin along front & side facades
    for ix in range(-9, 10, 2):
        for iz in range(1, 5):
            m_idx = 1 + ((ix + iz) % 3)
            add_cyl(bm, m_idx, 0.76, 0.76, 0.24, (ix * 1.05, 7.12, iz * 1.95), segs=10, rot_euler=(math.pi * 0.5, 0, 0))
            add_cyl(bm, m_idx, 0.76, 0.76, 0.24, (ix * 1.05, -7.12, iz * 1.95), segs=10, rot_euler=(math.pi * 0.5, 0, 0))
    # Luxury entrance glass marquee
    add_box(bm, 2, (8.0, 2.2, 0.35), (0, 8.0, 3.2))
    return finalize_and_export("apgujeong_galleria", bm, mats)


# -------------------------------------------------------------------------
# 10. 예술의전당 오페라하우스 (Korean Traditional 'Gat' Roof)
# -------------------------------------------------------------------------
def build_sac_opera():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("sac_stone", (0.82, 0.78, 0.72), roughness=0.72),                      # 0
        grid_facade_mat("sac_drum", (0.76, 0.72, 0.66), (0.24, 0.30, 0.38), 16, 4, emit_strength=0.6, seed=10),  # 1
        solid_mat("sac_gat_roof", (0.58, 0.52, 0.44), roughness=0.45, metalness=0.35),   # 2
        solid_mat("sac_warm_led", (1.0, 0.85, 0.56), roughness=0.2, emission=(1.0, 0.82, 0.48), emit_strength=1.1),  # 3
    ]
    # Stepped circular plaza
    add_cyl(bm, 0, 12.2, 12.8, 0.9, (0, 0, 0.45), segs=28)
    # Main circular drum & colonnade
    add_cyl(bm, 1, 9.6, 9.8, 6.2, (0, 0, 4.0), segs=28)
    for k in range(16):
        a = (k / 16) * math.pi * 2
        add_cyl(bm, 0, 0.28, 0.32, 6.2, (math.cos(a) * 10.6, math.sin(a) * 10.6, 4.0), segs=8)
    # Signature Korean Gat (갓) wide circular brim + tapered top crown
    add_cyl(bm, 2, 11.4, 13.8, 1.4, (0, 0, 7.6), segs=32)
    add_cyl(bm, 3, 10.8, 10.8, 0.28, (0, 0, 6.95), segs=28)
    add_cyl(bm, 2, 5.2, 6.8, 4.4, (0, 0, 10.5), segs=28)
    add_cyl(bm, 0, 5.3, 5.3, 0.4, (0, 0, 12.8), segs=28)
    return finalize_and_export("sac_opera_house", bm, mats)


# -------------------------------------------------------------------------
# 11. 잠실야구장 (Jamsil Baseball Stadium)
# -------------------------------------------------------------------------
def build_jamsil_baseball():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("jb_grass", (0.18, 0.52, 0.22), roughness=0.90),                       # 0
        solid_mat("jb_dirt", (0.72, 0.54, 0.36), roughness=0.92),                        # 1
        solid_mat("jb_concrete", (0.76, 0.78, 0.80), roughness=0.78),                    # 2
        solid_mat("jb_seats", (0.16, 0.36, 0.72), roughness=0.68),                       # 3
        solid_mat("jb_board", (0.06, 0.12, 0.24), roughness=0.25, emission=(0.24, 0.76, 1.0), emit_strength=1.25),  # 4
        solid_mat("jb_light", (0.98, 0.98, 0.92), roughness=0.18, emission=(1.0, 0.98, 0.88), emit_strength=2.2),   # 5
        solid_mat("jb_steel", (0.28, 0.32, 0.38), roughness=0.42, metalness=0.68),       # 6
    ]
    # Outfield circular grass + infield dirt diamond
    add_cyl(bm, 0, 14.5, 14.5, 0.35, (0, 0, 0.175), segs=28)
    add_box(bm, 1, (8.2, 8.2, 0.38), (0, -4.5, 0.19), rot_euler=(0, 0, math.pi * 0.25))
    add_cyl(bm, 0, 3.8, 3.8, 0.40, (0, -4.5, 0.20), segs=16)
    # Curved stadium grandstand bowl (240-deg arc + outfield fence)
    segs = 20
    for i in range(segs):
        a = (i / segs) * math.pi * 2
        is_outfield = (math.sin(a) > 0.45)
        h = 3.2 if is_outfield else 6.8
        d = 2.6 if is_outfield else 5.2
        r = 15.2 + d * 0.4
        cx = math.cos(a) * r
        cy = math.sin(a) * r
        add_box(bm, 2, (d, 5.4, h), (cx, cy, h * 0.5), rot_euler=(0, 0, a))
        add_box(bm, 3, (d * 0.65, 5.1, h * 0.55), (math.cos(a) * (r - 1.1), math.sin(a) * (r - 1.1), h * 0.38), rot_euler=(0, 0, a))
    # Giant Center-Field LED Scoreboard
    add_box(bm, 6, (10.2, 1.2, 5.2), (0, 16.2, 5.8))
    add_box(bm, 4, (9.4, 0.35, 4.4), (0, 15.5, 5.8))
    # 6 Tall Stadium Floodlight Towers
    for ang_deg in (35, 90, 145, 215, 270, 325):
        a = math.radians(ang_deg)
        lx = math.cos(a) * 18.2
        ly = math.sin(a) * 18.2
        add_cyl(bm, 6, 0.32, 0.45, 13.5, (lx, ly, 6.75), segs=8)
        add_box(bm, 5, (3.2, 0.7, 1.6), (lx, ly, 13.8), rot_euler=(0, 0, a + math.pi * 0.5))
    return finalize_and_export("jamsil_baseball_stadium", bm, mats)


# -------------------------------------------------------------------------
# 12. 롯데월드 매직아일랜드 매직캐슬 + 자이로드롭
# -------------------------------------------------------------------------
def build_magic_castle():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("mc_stone", (0.88, 0.87, 0.84), roughness=0.58),                       # 0
        solid_mat("mc_blue_roof", (0.12, 0.32, 0.78), roughness=0.32, metalness=0.35),   # 1
        solid_mat("mc_gold", (0.96, 0.78, 0.24), roughness=0.25, metalness=0.82, emission=(0.95, 0.75, 0.25), emit_strength=0.45),  # 2
        solid_mat("mc_win", (1.0, 0.88, 0.55), roughness=0.2, emission=(1.0, 0.84, 0.45), emit_strength=1.4),  # 3
        solid_mat("mc_plinth", (0.56, 0.58, 0.62), roughness=0.82),                      # 4
        solid_mat("mc_gyro", (0.88, 0.22, 0.28), roughness=0.36, metalness=0.55),        # 5
    ]
    # Island stone terrace
    add_cyl(bm, 4, 12.5, 13.2, 1.1, (0, 0, 0.55), segs=24)
    # Castle fortified base + arched front gate
    add_box(bm, 0, (10.5, 9.2, 4.6), (0, 0, 3.4))
    add_box(bm, 3, (2.2, 0.5, 2.8), (0, 4.7, 2.5))
    # 7 Royal-Blue Spire Turrets (central tall keep + 6 perimeter turrets)
    turrets = [
        (0.0, 0.0, 2.1, 10.2, 5.2),
        (-3.8, 3.2, 1.25, 6.8, 3.6),
        (3.8, 3.2, 1.25, 6.8, 3.6),
        (-4.2, -2.8, 1.15, 6.2, 3.2),
        (4.2, -2.8, 1.15, 6.2, 3.2),
        (0.0, -4.2, 1.3, 7.6, 3.8),
        (0.0, 4.1, 1.05, 5.8, 3.0),
    ]
    for tx, ty, r, h, rh in turrets:
        add_cyl(bm, 0, r * 0.92, r, h, (tx, ty, 1.1 + h * 0.5), segs=12)
        add_cyl(bm, 1, r * 1.18, 0.06, rh, (tx, ty, 1.1 + h + rh * 0.5), segs=12)
        add_sphere(bm, 2, 0.28, (tx, ty, 1.1 + h + rh + 0.15), segs=8, rings=6)
        add_box(bm, 3, (r * 0.55, r * 2.04, 1.4), (tx, ty, 1.1 + h * 0.72))
    # Gyro Drop tower silhouette next to castle
    add_cyl(bm, 4, 0.72, 0.85, 16.0, (9.2, -5.2, 9.1), segs=12)
    add_cyl(bm, 5, 2.3, 2.3, 0.85, (9.2, -5.2, 13.8), segs=16)
    add_cyl(bm, 2, 1.5, 1.5, 1.2, (9.2, -5.2, 17.5), segs=12)
    return finalize_and_export("magic_island_castle", bm, mats)


# -------------------------------------------------------------------------
# 13. 성수 연무장길 디올 성수 + 대림창고
# -------------------------------------------------------------------------
def build_seongsu_dior_daelim():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("ss_glass", (0.86, 0.92, 0.98), roughness=0.10, metalness=0.45, emission=(0.98, 0.90, 0.72), emit_strength=0.65),  # 0
        solid_mat("ss_champagne", (0.88, 0.80, 0.64), roughness=0.28, metalness=0.72),   # 1
        solid_mat("ss_redbrick", (0.62, 0.26, 0.19), roughness=0.82),                    # 2 대림창고 붉은벽돌!
        solid_mat("ss_darksteel", (0.18, 0.20, 0.24), roughness=0.42, metalness=0.75),   # 3
        solid_mat("ss_garden", (0.24, 0.52, 0.28), roughness=0.88),                      # 4
    ]
    # Courtyard garden + Dior Seongsu Parisian glass pavilion (left side)
    add_box(bm, 4, (10.5, 11.5, 0.28), (-5.2, 0, 0.14))
    add_box(bm, 0, (7.6, 8.4, 6.2), (-5.4, -0.8, 3.3))
    # Classical champagne-gold louver frame ribs
    for ix in range(-3, 4):
        add_box(bm, 1, (0.26, 8.65, 6.4), (-5.4 + ix * 1.15, -0.8, 3.35))
    add_gable_roof(bm, 1, 7.8, 8.6, 2.2, (-5.4, -0.8, 6.45), overhang=0.25)
    # Adjacent Seongsu Daelim Warehouse (붉은벽돌 + 톱니 공장 지붕)
    add_box(bm, 2, (9.2, 11.0, 5.4), (5.2, 0, 2.7))
    for iy in (-3.2, 0.0, 3.2):
        add_gable_roof(bm, 3, 9.4, 3.4, 1.8, (5.2, iy, 5.4), overhang=0.15)
    # Warm steel-frame gallery windows
    add_box(bm, 0, (9.4, 6.8, 2.6), (5.2, 0, 2.6))
    for iy in (-2.4, 0.0, 2.4):
        add_box(bm, 3, (9.5, 0.22, 2.8), (5.2, iy, 2.6))
    return finalize_and_export("seongsu_dior_daelim", bm, mats)


# -------------------------------------------------------------------------
# 14. 뚝섬한강공원 자벌레 (서울생각마루)
# -------------------------------------------------------------------------
def build_ttukseom_jbug():
    clear_scene()
    bm = bmesh.new()
    mats = [
        solid_mat("jb_silver", (0.84, 0.87, 0.91), roughness=0.26, metalness=0.80),      # 0
        solid_mat("jb_glass", (0.18, 0.36, 0.52), roughness=0.12, metalness=0.55, emission=(0.45, 0.82, 1.0), emit_strength=0.85),  # 1
        solid_mat("jb_pier", (0.58, 0.62, 0.66), roughness=0.78),                        # 2
    ]
    # Undulating 11-segment silver caterpillar tube (length ~28u)
    segs = 11
    for i in range(segs):
        t = i / (segs - 1)
        x = (t - 0.5) * 26.0
        y = math.sin(t * math.pi * 1.4) * 2.4
        z = 3.2 + math.sin(t * math.pi) * 1.4
        r = 1.65 + math.sin(t * math.pi) * 0.75
        add_sphere(bm, 0 if i % 2 == 0 else 1, r, (x, y, z), segs=14, rings=8, scale_xyz=(1.35, 1.0, 0.92))
        if i % 2 == 0:
            add_cyl(bm, 2, 0.42, 0.52, z, (x, y, z * 0.5), segs=8)
    return finalize_and_export("ttukseom_jbug", bm, mats)


BUILDERS = [
    build_cheongwadae,
    build_ddp,
    build_myeongdong,
    build_seokjojeon,
    build_namsan_plaza,
    build_national_museum,
    build_sebit_island,
    build_kyobo_tower,
    build_galleria,
    build_sac_opera,
    build_jamsil_baseball,
    build_magic_castle,
    build_seongsu_dior_daelim,
    build_ttukseom_jbug,
]


def main():
    print(f"=== Generating {len(BUILDERS)} Seoul Hero Landmarks -> {OUT_DIR} ===")
    total_tris = 0
    total_kb = 0.0
    for fn in BUILDERS:
        tris, kb = fn()
        total_tris += tris
        total_kb += kb
    print(f"=== DONE: {len(BUILDERS)} GLBs | total {total_tris} tris | {total_kb:.1f} KB ===")


if __name__ == "__main__":
    main()
