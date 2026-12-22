#!/usr/bin/env python3
"""
Blender 5.3.0 Procedural Hero Landmark Generator — Real 1:1 Yeongdeungpo (영등포)
Produces 4 clean-room, multi-material PBR .glb assets with embedded procedural textures
and zero external URIs, grounded at minY = 0 (glTF Y-up):
  1. times_square_complex.glb        (world center -1694.7, 194.9, ~58x33u real block)
  2. yeongdeungpo_station_lotte.glb  (world center -1630.4, 231.7, piloti rail portal!)
  3. yeongdeungpo_market_arch.glb    (영등포전통시장 아케이드 아치 & 입구 게이트)
  4. yeongdeungpo_park_fountain.glb  (영등포공원 원형 분수광장 & OB맥주 순동 담금솥)

Run: blender --background --python scripts/sanctuary/generate_yeongdeungpo_landmarks.py
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../.."))
OUT_DIR = os.path.join(ROOT_DIR, "site/public/models/yeongdeungpo")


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


def create_textured_facade_mat(name, base_rgb, glass_rgb, mullion_rgb, cols, rows,
                               metalness=0.25, roughness=0.42, emit_strength=0.0,
                               seed=1, alpha=1.0, emit_prob=0.35):
    def pix(x, y, w, h):
        u = (x / w) * cols
        v = (y / h) * rows
        fu = u - math.floor(u)
        fv = v - math.floor(v)
        cell_x = int(math.floor(u))
        cell_y = int(math.floor(v))
        is_spandrel = fv < 0.28 or fv > 0.94
        is_mullion = fu < 0.08 or fu > 0.92
        if is_mullion:
            return (*mullion_rgb, alpha)
        if is_spandrel:
            shade = 0.94 + 0.06 * math.sin((cell_x * 13 + cell_y * 7 + seed) * 0.8)
            return (base_rgb[0] * shade, base_rgb[1] * shade, base_rgb[2] * shade, alpha)
        # Window pane subtle tint variation
        hval = math.sin(cell_x * 127.1 + cell_y * 311.7 + seed * 19.3) * 43758.5453
        frac = hval - math.floor(hval)
        lit = frac < emit_prob
        if emit_strength > 0 and lit:
            warm = (0.98, 0.84, 0.58)
            return (
                glass_rgb[0] * 0.35 + warm[0] * 0.65,
                glass_rgb[1] * 0.35 + warm[1] * 0.65,
                glass_rgb[2] * 0.35 + warm[2] * 0.65,
                alpha,
            )
        t = 0.85 + 0.24 * frac
        return (glass_rgb[0] * t, glass_rgb[1] * t, glass_rgb[2] * t, alpha)

    def emit_pix(x, y, w, h):
        u = (x / w) * cols
        v = (y / h) * rows
        fu = u - math.floor(u)
        fv = v - math.floor(v)
        if fv < 0.30 or fv > 0.92 or fu < 0.10 or fu > 0.90:
            return (0.0, 0.0, 0.0, 1.0)
        hval = math.sin(math.floor(u) * 127.1 + math.floor(v) * 311.7 + seed * 19.3) * 43758.5453
        frac = hval - math.floor(hval)
        if frac < emit_prob:
            k = 0.45 + 0.55 * frac
            return (0.98 * k, 0.78 * k, 0.44 * k, 1.0)
        return (0.0, 0.0, 0.0, 1.0)

    diff_img = make_image_texture(f"{name}_diff", 128, 128, pix, srgb=True)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metalness
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = diff_img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    if emit_strength > 0:
        em_img = make_image_texture(f"{name}_emit", 128, 128, emit_pix, srgb=True)
        em_node = nt.nodes.new("ShaderNodeTexImage")
        em_node.image = em_img
        nt.links.new(em_node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def create_solid_mat(name, rgb, roughness=0.55, metalness=0.1, emission=None, emit_strength=0.0, alpha=1.0):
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


def add_box(bm, mat_idx, size_xyz, center_xyz, rot_z=0.0):
    sx, sy, sz = size_xyz
    m = Matrix.Translation(center_xyz) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = res["verts"]
    faces = set()
    for v in verts:
        for f in v.link_faces:
            faces.add(f)
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_cylinder(bm, mat_idx, radius1, radius2, depth, center_xyz, segments=12, rot_euler=(0.0, 0.0, 0.0)):
    m = Matrix.Translation(center_xyz) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        matrix=m,
    )
    verts = res["verts"]
    faces = set()
    for v in verts:
        for f in v.link_faces:
            faces.add(f)
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_barrel_vault(bm, mat_glass, mat_rib, length_x, span_y, base_z, rise_z, center_xy, rot_z=0.0, segs=10, rib_count=5):
    cx, cy = center_xy
    xf = Matrix.Translation((cx, cy, base_z)) @ Matrix.Rotation(rot_z, 4, "Z")
    rings = []
    for ix in range(rib_count):
        tx = -0.5 + ix / max(1, rib_count - 1)
        x = tx * length_x
        ring = []
        for s in range(segs + 1):
            ang = (s / segs) * math.pi
            y = math.cos(ang) * (span_y * 0.5)
            z = math.sin(ang) * rise_z
            ring.append(bm.verts.new(xf @ Vector((x, y, z))))
        rings.append(ring)
    for ix in range(rib_count - 1):
        for s in range(segs):
            f = bm.faces.new([rings[ix][s], rings[ix + 1][s], rings[ix + 1][s + 1], rings[ix][s + 1]])
            f.material_index = mat_glass
    # Steel arched ribs along barrel vault
    for ix in range(rib_count):
        tx = -0.5 + ix / max(1, rib_count - 1)
        x = tx * length_x
        for s in range(segs):
            a0 = (s / segs) * math.pi
            a1 = ((s + 1) / segs) * math.pi
            ym = 0.5 * (math.cos(a0) + math.cos(a1)) * (span_y * 0.5)
            zm = 0.5 * (math.sin(a0) + math.sin(a1)) * rise_z + 0.08
            dy = (math.cos(a1) - math.cos(a0)) * (span_y * 0.5)
            dz = (math.sin(a1) - math.sin(a0)) * rise_z
            seg_len = math.hypot(dy, dz) + 0.06
            pitch = math.atan2(dz, dy)
            m = (
                xf
                @ Matrix.Translation((x, ym, zm))
                @ Matrix.Rotation(pitch, 4, "X")
                @ Matrix.Diagonal((0.26, seg_len, 0.22, 1.0))
            )
            res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            for v in res["verts"]:
                for f in v.link_faces:
                    f.material_index = mat_rib


def apply_box_uv(bm, uv_scale=0.14):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
            else:
                loop[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)


def finalize_and_export(bm, mats, obj_name, filename):
    apply_box_uv(bm, uv_scale=0.14)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(obj_name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    tris = sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format="WEBP",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORTED] {filename}: {tris} tris, {kb:.1f} KB")
    return tris, kb


# =========================================================================
# 1. 타임스퀘어 + 신세계백화점 + 경방 오피스 A/B + 코트야드 메리어트 + 구 사무동
#    World center = (-1694.7, 194.9)
#    Coordinate helper: world (wx, wz) -> Blender (wx - cx, -(wz - cz))
# =========================================================================
def build_times_square():
    clear_scene()
    cx, cz = -1694.7, 194.9
    w2b = lambda wx, wz: (wx - cx, -(wz - cz))

    mats = [
        create_solid_mat("TS_GraniteBase", (0.14, 0.15, 0.17), roughness=0.62, metalness=0.14),       # 0
        create_textured_facade_mat("TS_MallFacade", (0.56, 0.52, 0.46), (0.14, 0.21, 0.30), (0.24, 0.22, 0.20), 6, 4, metalness=0.22, roughness=0.40, emit_strength=0.42, seed=3, emit_prob=0.50),  # 1
        create_textured_facade_mat("TS_Shinsegae", (0.64, 0.58, 0.50), (0.16, 0.22, 0.30), (0.46, 0.40, 0.30), 5, 5, metalness=0.18, roughness=0.44, emit_strength=0.38, seed=7, emit_prob=0.44),   # 2
        create_textured_facade_mat("TS_OfficeBlue", (0.14, 0.20, 0.28), (0.12, 0.24, 0.40), (0.44, 0.50, 0.58), 6, 8, metalness=0.65, roughness=0.24, emit_strength=0.58, seed=11, emit_prob=0.36),  # 3
        create_textured_facade_mat("TS_Marriott", (0.50, 0.49, 0.48), (0.15, 0.20, 0.28), (0.30, 0.32, 0.36), 5, 8, metalness=0.38, roughness=0.34, emit_strength=0.62, seed=17, emit_prob=0.48),    # 4
        create_solid_mat("TS_AtriumGlass", (0.24, 0.48, 0.68), roughness=0.14, metalness=0.42, emission=(0.72, 0.62, 0.38), emit_strength=0.10, alpha=0.80),  # 5
        create_solid_mat("TS_SteelSilver", (0.50, 0.54, 0.60), roughness=0.32, metalness=0.82),       # 6
        create_solid_mat("TS_BurgundyAccent", (0.42, 0.09, 0.12), roughness=0.42, metalness=0.22),    # 7
        create_solid_mat("TS_RoofGreen", (0.16, 0.34, 0.18), roughness=0.88, metalness=0.02),         # 8
        create_solid_mat("TS_RoofDeck", (0.24, 0.26, 0.29), roughness=0.84, metalness=0.05),          # 9
        create_solid_mat("TS_HeritageBrick", (0.46, 0.20, 0.15), roughness=0.76, metalness=0.05),     # 10
        create_solid_mat("TS_LEDFacade", (0.10, 0.48, 0.82), roughness=0.18, metalness=0.20, emission=(0.20, 0.62, 0.94), emit_strength=1.15),  # 11
        create_solid_mat("TS_BeaconRed", (0.95, 0.16, 0.16), roughness=0.22, metalness=0.15, emission=(1.0, 0.16, 0.14), emit_strength=1.8),   # 12
    ]

    bm = bmesh.new()
    angle = -0.36  # ~ -20.6° matches real Gyeongin-ro orientation along south edge!

    # 1. Ground-floor dark granite podium skirt (5F mall footprint)
    px, py = w2b(-1695.0, 193.5)
    add_box(bm, 0, (44.0, 21.0, 1.2), (px, py, 0.6), rot_z=angle)
    # 2. Main 5F Hybrid Shopping Mall Podium (w635031851)
    add_box(bm, 1, (43.2, 20.2, 2.8), (px, py, 2.6), rot_z=angle)
    # 5F Roof Deck + Ecological Rooftop Garden strips
    add_box(bm, 9, (43.8, 20.8, 0.3), (px, py, 4.15), rot_z=angle)
    add_box(bm, 8, (14.0, 6.2, 0.28), (px + 2.5, py + 2.8, 4.42), rot_z=angle)
    add_box(bm, 8, (9.5, 4.8, 0.28), (px - 10.5, py + 3.2, 4.42), rot_z=angle)

    # 3. Signature Vaulted Curved Glass Atrium across center-west mall roof!
    ax, ay = w2b(-1701.0, 196.0)
    add_barrel_vault(bm, 5, 6, length_x=22.0, span_y=10.4, base_z=4.22, rise_z=2.35, center_xy=(ax, ay), rot_z=angle, segs=10, rib_count=6)
    # Vertical glass atrium front wall facing SE main plaza
    fx, fy = w2b(-1689.5, 201.5)
    add_box(bm, 5, (0.8, 10.2, 4.0), (fx, fy, 2.0), rot_z=angle)
    # Curved main entrance canopy & bright LED media screen facing Gyeongin-ro
    add_box(bm, 6, (9.0, 2.6, 0.28), (fx + 3.0, fy - 1.5, 1.85), rot_z=angle)
    add_box(bm, 11, (7.4, 0.35, 1.8), (fx + 2.6, fy - 0.8, 3.0), rot_z=angle)

    # 4. Shinsegae Dept Store A-Wing (Living Hall, w635031852: 7F, NE corner)
    sax, say = w2b(-1673.2, 185.8)
    add_box(bm, 0, (12.8, 11.4, 1.1), (sax, say, 0.55), rot_z=angle)
    add_box(bm, 2, (12.4, 11.0, 6.2), (sax, say, 4.2), rot_z=angle)
    add_box(bm, 7, (12.7, 11.3, 0.45), (sax, say, 7.5), rot_z=angle)  # Burgundy crown cornice
    add_box(bm, 9, (9.4, 8.2, 0.8), (sax, say, 8.1), rot_z=angle)

    # 5. Shinsegae Dept Store B-Wing (Fashion Hall, w344435370: 7F, SE corner along Yeongjung-ro)
    sbx, sby = w2b(-1666.0, 195.8)
    add_box(bm, 0, (11.2, 8.8, 1.1), (sbx, sby, 0.55), rot_z=angle)
    add_box(bm, 2, (10.8, 8.4, 7.0), (sbx, sby, 4.6), rot_z=angle)
    add_box(bm, 7, (11.1, 8.7, 0.45), (sbx, sby, 8.3), rot_z=angle)
    add_box(bm, 9, (8.2, 6.2, 0.85), (sbx, sby, 8.9), rot_z=angle)

    # Skybridges connecting Shinsegae A-Wing <-> B-Wing & Mall
    add_box(bm, 5, (2.2, 5.2, 1.1), (0.5 * (sax + sbx) + 0.6, 0.5 * (say + sby), 3.9), rot_z=angle)
    add_box(bm, 6, (2.4, 5.4, 0.2), (0.5 * (sax + sbx) + 0.6, 0.5 * (say + sby), 4.5), rot_z=angle)

    # 6. Kyungbang Times Square Office Tower A (20F, w1451662261, ~19.0u)
    oax, oay = w2b(-1701.2, 204.2)
    add_box(bm, 3, (9.4, 7.4, 14.8), (oax, oay, 11.4), rot_z=angle)
    add_box(bm, 6, (9.7, 7.7, 0.45), (oax, oay, 18.85), rot_z=angle)
    add_box(bm, 9, (6.0, 4.6, 1.25), (oax, oay, 19.65), rot_z=angle)
    add_cylinder(bm, 12, 0.24, 0.24, 0.48, (oax + 1.8, oay, 20.5), segments=8)

    # 7. Kyungbang Times Square Office Tower B (16F, w635031856, ~14.8u)
    obx, oby = w2b(-1691.5, 186.6)
    add_box(bm, 3, (14.6, 9.0, 10.6), (obx, oby, 9.3), rot_z=angle)
    add_box(bm, 6, (14.9, 9.3, 0.42), (obx, oby, 14.7), rot_z=angle)
    add_box(bm, 9, (9.6, 5.6, 1.1), (obx, oby, 15.45), rot_z=angle)
    add_cylinder(bm, 12, 0.22, 0.22, 0.44, (obx - 3.0, oby, 16.2), segments=8)

    # 8. Courtyard by Marriott Seoul Times Square (16F, w635031853, west-north)
    mx, my = w2b(-1714.6, 188.6)
    add_box(bm, 4, (11.2, 7.6, 10.2), (mx, my, 9.1), rot_z=angle)
    add_box(bm, 6, (11.5, 7.9, 0.4), (mx, my, 14.3), rot_z=angle)
    add_box(bm, 9, (7.2, 4.8, 0.9), (mx, my, 14.9), rot_z=angle)

    # 9. West Commercial Wing (w635031855, 14F, west-south)
    wx, wy = w2b(-1715.2, 200.6)
    add_box(bm, 1, (10.6, 10.2, 8.6), (wx, wy, 8.3), rot_z=angle)
    add_box(bm, 6, (10.9, 10.5, 0.36), (wx, wy, 12.7), rot_z=angle)
    add_box(bm, 9, (7.0, 6.2, 0.75), (wx, wy, 13.25), rot_z=angle)

    # 10. Historic Kyungbang Old Office (등록문화재 제135호 — red brick 2F heritage building)
    hx, hy = w2b(-1673.0, 202.0)
    add_box(bm, 10, (5.2, 3.6, 2.2), (hx, hy, 1.1), rot_z=angle)
    add_box(bm, 9, (5.5, 3.9, 0.28), (hx, hy, 2.3), rot_z=angle)

    # Ensure grounded at minZ = 0
    return finalize_and_export(bm, mats, "TimesSquareComplex", "times_square_complex.glb")


# =========================================================================
# 2. 영등포 민자역사 & 롯데백화점 영등포점 (선상역사 + 하부 경부선 철도 필로티!)
#    Built aligned along local X = Gyeongbu track axis, Y = perpendicular (Gyeongin-ro = +Y in Blender)
#    Rotated in Three.js so tracks pass straight through the open ground-level piloti portal!
# =========================================================================
def build_yeongdeungpo_station_lotte():
    clear_scene()

    mats = [
        create_solid_mat("YDP_ConcretePier", (0.36, 0.38, 0.42), roughness=0.84, metalness=0.06),     # 0
        create_textured_facade_mat("YDP_IvoryMarble", (0.64, 0.61, 0.56), (0.14, 0.26, 0.42), (0.52, 0.50, 0.46), 8, 5, metalness=0.22, roughness=0.42, emit_strength=0.32, seed=21, emit_prob=0.42),  # 1
        create_solid_mat("YDP_BlueGlass", (0.12, 0.26, 0.44), roughness=0.16, metalness=0.72, emission=(0.35, 0.55, 0.78), emit_strength=0.16),  # 2
        create_solid_mat("YDP_LotteCrimson", (0.62, 0.08, 0.12), roughness=0.34, metalness=0.18, emission=(0.76, 0.14, 0.18), emit_strength=0.75),  # 3
        create_solid_mat("YDP_KorailBlue", (0.04, 0.26, 0.56), roughness=0.32, metalness=0.24, emission=(0.10, 0.42, 0.80), emit_strength=0.65),  # 4
        create_solid_mat("YDP_RoofSlab", (0.25, 0.27, 0.30), roughness=0.86, metalness=0.06),         # 5
        create_solid_mat("YDP_SteelCanopy", (0.46, 0.50, 0.56), roughness=0.36, metalness=0.76),      # 6
        create_solid_mat("YDP_Platform", (0.38, 0.40, 0.43), roughness=0.88, metalness=0.04),         # 7
        create_solid_mat("YDP_SafetyYellow", (0.82, 0.66, 0.08), roughness=0.60, metalness=0.05),     # 8
        create_solid_mat("YDP_AtriumGlow", (0.88, 0.78, 0.58), roughness=0.20, metalness=0.20, emission=(0.86, 0.72, 0.46), emit_strength=0.45),    # 9
    ]

    bm = bmesh.new()

    # 1. Open Piloti Rail Portal Colonnade (z = 0..2.0u, tracks run along local X through center!)
    # Outer pier rows at y = -7.8 and y = +7.8 (slim 18.0u N-S footprint clears Yeongsin-ro on south!)
    for ix in range(-4, 5):
        px = ix * 4.8
        for side_y in (-7.8, 7.8):
            add_box(bm, 0, (1.15, 1.3, 2.15), (px, side_y, 1.075))
    # Concrete platform decks extending along rail corridor (-36..+36)
    for py in (-6.6, 6.6):
        add_box(bm, 7, (68.0, 2.0, 0.42), (0.0, py, 0.21))
        add_box(bm, 8, (68.0, 0.22, 0.44), (0.0, py + (0.86 if py < 0 else -0.86), 0.22))
    # Extended platform canopies outside main station hall (west & east)
    for sx in (-28.0, 28.0):
        for py in (-6.6, 6.6):
            add_box(bm, 6, (15.0, 2.2, 0.22), (sx, py, 1.95))
            for ox in (-5.5, 0.0, 5.5):
                add_cylinder(bm, 0, 0.14, 0.14, 1.55, (sx + ox, py, 1.15), segments=8)

    # 2. Structural Transfer Deck Slab above tracks (y = -9.0..+9.0, z = 2.05..2.55)
    add_box(bm, 0, (42.0, 18.0, 0.55), (0.0, 0.0, 2.30))

    # 3. Main Lotte Dept Store & Private Station Upper Mass (2F~9F, z = 2.55..8.85)
    add_box(bm, 1, (40.4, 17.6, 6.2), (0.0, 0.0, 5.65))
    # Iconic blue horizontal ribbon curtain-wall bands wrapping upper facade
    for zband in (3.7, 5.2, 6.7, 8.0):
        add_box(bm, 2, (40.75, 17.95, 0.52), (0.0, 0.0, zband))

    # 4. North (Gyeongin-ro side, +Y in Blender) Central Glass Atrium Lobby + Korail Blue Arch
    add_box(bm, 2, (11.6, 2.2, 6.4), (0.0, 8.6, 5.65))
    add_box(bm, 9, (8.4, 0.4, 4.6), (0.0, 9.65, 4.9))
    add_box(bm, 4, (13.0, 3.0, 0.72), (0.0, 9.2, 8.75))  # Korail blue station lintel
    # Curved glass canopy at ground entry
    add_box(bm, 6, (12.4, 3.4, 0.25), (0.0, 10.6, 2.45))

    # 5. West/East Lotte Dept Store Side Wings & Elevated 2F Drop-off Apron
    add_box(bm, 1, (9.8, 15.6, 7.6), (-15.0, -0.4, 6.35))
    add_box(bm, 1, (9.8, 15.6, 7.2), (15.0, -0.4, 6.15))
    # Elevated 2F taxi/car drop-off ramp deck along North front (visual architectural signature!)
    add_box(bm, 0, (24.0, 3.0, 0.36), (0.0, 10.1, 1.85))
    add_box(bm, 6, (24.0, 0.25, 0.6), (0.0, 11.6, 2.25))

    # 6. Rooftop Mechanical Penthouse + LOTTE Crimson Crown Sign Box
    add_box(bm, 5, (39.6, 16.8, 0.35), (0.0, 0.0, 8.95))
    add_box(bm, 5, (18.0, 8.0, 1.35), (0.0, -1.2, 9.75))
    # Lotte crimson roof signs facing Gyeongin-ro (+Y) and Gyeongbu south (-Y)
    add_box(bm, 3, (12.5, 0.7, 1.5), (-11.0, 7.8, 10.1))
    add_box(bm, 3, (12.5, 0.7, 1.5), (11.0, -7.8, 10.1))
    # Korail blue station crown sign
    add_box(bm, 4, (10.8, 0.6, 1.25), (0.0, 8.5, 9.8))

    return finalize_and_export(bm, mats, "YeongdeungpoStationLotte", "yeongdeungpo_station_lotte.glb")


# =========================================================================
# 3. 영등포전통시장 아케이드 아치 지붕 & 입구 게이트
# =========================================================================
def build_market_arch():
    clear_scene()
    mats = [
        create_solid_mat("Mkt_Steel", (0.28, 0.34, 0.42), roughness=0.42, metalness=0.72),          # 0
        create_solid_mat("Mkt_PolyRoof", (0.76, 0.86, 0.94), roughness=0.22, metalness=0.10, emission=(0.98, 0.86, 0.60), emit_strength=0.22, alpha=0.80),  # 1
        create_solid_mat("Mkt_CrimsonGate", (0.70, 0.14, 0.16), roughness=0.42, metalness=0.15),    # 2
        create_solid_mat("Mkt_GoldTrim", (0.86, 0.66, 0.22), roughness=0.28, metalness=0.82),       # 3
        create_solid_mat("Mkt_WarmLantern", (1.0, 0.84, 0.46), roughness=0.22, metalness=0.05, emission=(1.0, 0.78, 0.32), emit_strength=1.4),  # 4
    ]
    bm = bmesh.new()
    # Side arcade columns (32u long along local Y, span 7.4u wide along X)
    length = 28.0
    half_w = 3.7
    for iy in range(6):
        py = -length * 0.5 + (iy / 5.0) * length
        for side in (-1, 1):
            add_cylinder(bm, 0, 0.16, 0.16, 4.1, (side * half_w, py, 2.05), segments=8)
        # Hanging warm market lantern between columns
        if iy < 5:
            add_cylinder(bm, 4, 0.24, 0.24, 0.42, (0.0, py + length / 10.0, 3.85), segments=10)
    # Translucent arched polycarbonate canopy rotated to run along Y
    add_barrel_vault(bm, 1, 0, length_x=length, span_y=half_w * 2.08, base_z=4.05, rise_z=1.55, center_xy=(0.0, 0.0), rot_z=math.pi * 0.5, segs=10, rib_count=6)

    # Ornate front & rear Traditional Market entrance gate arches
    for gy in (-length * 0.5, length * 0.5):
        for side in (-1, 1):
            add_box(bm, 2, (0.65, 0.65, 5.2), (side * (half_w + 0.15), gy, 2.6))
            add_box(bm, 3, (0.8, 0.8, 0.35), (side * (half_w + 0.15), gy, 0.18))
        add_box(bm, 2, (half_w * 2.32, 0.72, 1.15), (0.0, gy, 5.05))
        add_box(bm, 3, (half_w * 2.42, 0.84, 0.22), (0.0, gy, 5.68))
        add_box(bm, 3, (half_w * 2.42, 0.84, 0.20), (0.0, gy, 4.44))

    return finalize_and_export(bm, mats, "YeongdeungpoMarketArch", "yeongdeungpo_market_arch.glb")


# =========================================================================
# 4. 영등포공원 중앙 분수대 & OB맥주 순동 담금솥 기념 조형물
# =========================================================================
def build_park_fountain():
    clear_scene()
    mats = [
        create_solid_mat("Pk_Granite", (0.42, 0.41, 0.39), roughness=0.78, metalness=0.06),         # 0
        create_solid_mat("Pk_Water", (0.10, 0.44, 0.64), roughness=0.10, metalness=0.25, emission=(0.10, 0.42, 0.64), emit_strength=0.10),  # 1
        create_solid_mat("Pk_Copper", (0.72, 0.38, 0.18), roughness=0.28, metalness=0.88),          # 2
        create_solid_mat("Pk_DarkBronze", (0.24, 0.19, 0.15), roughness=0.46, metalness=0.72),      # 3
        create_solid_mat("Pk_LightJet", (0.62, 0.78, 0.90), roughness=0.16, metalness=0.05, emission=(0.45, 0.72, 0.92), emit_strength=0.32),  # 4
    ]
    bm = bmesh.new()
    # Stepped circular granite basin (minZ = 0)
    add_cylinder(bm, 0, 7.2, 6.9, 0.35, (0.0, 0.0, 0.175), segments=24)
    add_cylinder(bm, 0, 6.2, 6.2, 0.65, (0.0, 0.0, 0.50), segments=24)
    add_cylinder(bm, 1, 5.65, 5.65, 0.48, (0.0, 0.0, 0.52), segments=24)
    # Central tiered fountain spire & water jet plumes
    add_cylinder(bm, 0, 1.85, 1.45, 0.95, (0.0, 0.0, 0.85), segments=16)
    add_cylinder(bm, 0, 2.35, 1.15, 0.36, (0.0, 0.0, 1.48), segments=16)
    add_cylinder(bm, 3, 0.62, 0.38, 1.3, (0.0, 0.0, 2.2), segments=12)
    add_cylinder(bm, 4, 0.18, 0.72, 1.9, (0.0, 0.0, 3.65), segments=10)
    # Surrounding park bollards
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        add_cylinder(bm, 3, 0.18, 0.16, 0.82, (math.cos(ang) * 7.8, math.sin(ang) * 7.8, 0.41), segments=8)

    # Preserved OB Beer Copper Brewing Kettle monument beside the fountain!
    kx, ky = 9.8, 0.0
    add_box(bm, 0, (4.2, 4.2, 0.65), (kx, ky, 0.325))
    add_cylinder(bm, 2, 1.65, 1.75, 1.85, (kx, ky, 1.55), segments=18)
    add_cylinder(bm, 2, 1.75, 0.65, 1.05, (kx, ky, 3.00), segments=18)
    add_cylinder(bm, 2, 0.36, 0.32, 1.65, (kx, ky, 4.25), segments=12)
    add_cylinder(bm, 3, 0.46, 0.46, 0.22, (kx, ky, 5.12), segments=12)

    return finalize_and_export(bm, mats, "YeongdeungpoParkFountain", "yeongdeungpo_park_fountain.glb")


def main():
    print(f"[YDP Blender] Generating 4 hero GLBs into {OUT_DIR}")
    results = {
        "times_square_complex.glb": build_times_square(),
        "yeongdeungpo_station_lotte.glb": build_yeongdeungpo_station_lotte(),
        "yeongdeungpo_market_arch.glb": build_market_arch(),
        "yeongdeungpo_park_fountain.glb": build_park_fountain(),
    }
    print("[YDP Blender] Summary:")
    for k, (tris, kb) in results.items():
        print(f"  - {k}: {tris} tris, {kb:.1f} KB")


if __name__ == "__main__":
    main()
