#!/usr/bin/env python3
"""
Blender 5.3 Headless Unbranded Red Sports Sedan & Coupe PBR Generator (v3 surface-fitted)
Generates 2 distinctly proportioned, unbranded automotive GLBs + lightweight AI LODs:
  - site/public/models/cars/crimson-sedan.glb      (Hero: dark crimson 4-door sports sedan)
  - site/public/models/cars/lod_crimson-sedan.glb  (LOD: <= 4500 tris, <= 220 KB)
  - site/public/models/cars/scarlet-coupe.glb      (Hero: bright scarlet 2-door widebody coupe)
  - site/public/models/cars/lod_scarlet-coupe.glb  (LOD: <= 4500 tris, <= 220 KB)

Coordinate convention (matches generate_seoul_hyper_ev.py & SeoulVehicleEngine.js):
  Blender -Y -> Three.js +Z (forward)
  Blender +Z -> Three.js +Y (up)
  Blender +X -> Three.js +X (left / LHD driver seat side)
  Grounded at minZ = 0.0
  Named meshes: CarChassis, Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR
  Required materials: CarPaint, CarGlass, LEDHeadlight, LEDTaillight
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "site", "public", "models", "cars")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_tris(obj):
    if obj.type != "MESH" or not obj.data:
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def set_smooth(obj):
    if obj.type != "MESH" or not obj.data:
        return
    n = len(obj.data.polygons)
    if n > 0:
        obj.data.polygons.foreach_set("use_smooth", [True] * n)
    obj.data.update()


def add_subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def add_bevel(obj, width=0.018, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def ensure_box_uv(obj, scale=1.0):
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * scale, co.z * scale)
            else:
                uv_layer[li].uv = (co.x * scale, co.z * scale)


def make_packed_image(name, arr_rgba_u8):
    h, w, _ = arr_rgba_u8.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.pixels.foreach_set((arr_rgba_u8.astype(np.float32) / 255.0).ravel())
    img.pack()
    return img


def make_carbon_weave_image(name="CarbonWeaveTex"):
    size = 128
    y, x = np.mgrid[0:size, 0:size]
    cell = 8
    twill = ((x // cell) + (y // cell)) % 2
    sub_x = (x % cell) / float(cell)
    sub_y = (y % cell) / float(cell)
    sheen = np.where(twill == 0, np.sin(sub_x * math.pi), np.sin(sub_y * math.pi))
    val = (14 + sheen * 18).astype(np.uint8)
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 0] = val
    arr[:, :, 1] = np.clip(val.astype(np.int16) + 1, 0, 255).astype(np.uint8)
    arr[:, :, 2] = np.clip(val.astype(np.int16) + 3, 0, 255).astype(np.uint8)
    arr[:, :, 3] = 255
    return make_packed_image(name, arr)


def make_leather_grain_image(name="LeatherGrainTex"):
    size = 128
    rng = np.random.default_rng(42)
    y, x = np.mgrid[0:size, 0:size]
    grain = np.sin(x * 0.45) * np.cos(y * 0.45) * 3.5 + rng.normal(0.0, 2.5, (size, size))
    base = np.clip(28 + grain, 18, 44).astype(np.uint8)
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 0] = np.clip(base.astype(np.int16) + 2, 0, 255).astype(np.uint8)
    arr[:, :, 1] = base
    arr[:, :, 2] = np.clip(base.astype(np.int16) + 2, 0, 255).astype(np.uint8)
    arr[:, :, 3] = 255
    return make_packed_image(name, arr)


def make_plate_image(name, text="215-4082", bg_rgb=(236, 240, 246), stripe_rgb=(22, 86, 198)):
    w, h = 256, 64
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[:, :, 0], arr[:, :, 1], arr[:, :, 2] = bg_rgb
    arr[:, :, 3] = 255
    arr[4:h - 4, 4:24, 0:3] = stripe_rgb
    arr[0:3, :, 0:3] = 28
    arr[h - 3:h, :, 0:3] = 28
    arr[:, 0:3, 0:3] = 28
    arr[:, w - 3:w, 0:3] = 28
    font = {
        "0": ["111", "101", "101", "101", "111"],
        "1": ["010", "110", "010", "010", "111"],
        "2": ["111", "001", "111", "100", "111"],
        "3": ["111", "001", "111", "001", "111"],
        "4": ["101", "101", "111", "001", "001"],
        "5": ["111", "100", "111", "001", "111"],
        "6": ["111", "100", "111", "101", "111"],
        "7": ["111", "001", "010", "010", "010"],
        "8": ["111", "101", "111", "101", "111"],
        "9": ["111", "101", "111", "001", "111"],
        "-": ["000", "000", "111", "000", "000"],
    }
    start_x, cw, ch = 34, 7, 7
    for idx, ch_g in enumerate(text):
        pat = font.get(ch_g)
        if not pat:
            continue
        ox = start_x + idx * (cw * 3 + 6)
        oy = 14
        for r, row in enumerate(pat):
            for c, bit in enumerate(row):
                if bit == "1":
                    y0 = h - 1 - (oy + (r + 1) * ch)
                    y1 = h - 1 - (oy + r * ch)
                    x0 = ox + c * cw
                    x1 = ox + (c + 1) * cw
                    arr[max(3, y0):min(h - 3, y1), max(3, x0):min(w - 3, x1), 0:3] = 20
    return make_packed_image(name, arr)


def make_pbr_mat(name, rgb, metallic=0.0, roughness=0.4, coat=0.0, coat_rough=0.05,
                 emission=None, emit_str=0.0, alpha=1.0, base_image=None):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if base_image is not None:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = base_image
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if "Coat Roughness" in bsdf.inputs:
            bsdf.inputs["Coat Roughness"].default_value = coat_rough
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.5
        if emission is not None and emit_str > 0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emit_str
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
    mat.diffuse_color = (*rgb, alpha)
    return mat


def hit_surface(target_obj, origin, direction, max_dist=3.0):
    """Raycast against `target_obj` in world space and return hit position (or None)."""
    hit, loc, _norm, _idx = target_obj.ray_cast(Vector(origin), Vector(direction).normalized(), distance=max_dist)
    return loc if hit else None


def surface_y_front(body_obj, x, z, fallback):
    loc = hit_surface(body_obj, (x, -3.5, z), (0, 1, 0), 3.0)
    return loc.y if loc is not None else fallback


def surface_y_rear(body_obj, x, z, fallback):
    loc = hit_surface(body_obj, (x, 3.5, z), (0, -1, 0), 3.0)
    return loc.y if loc is not None else fallback


def surface_x_side(body_obj, y, z, side_sign, fallback):
    loc = hit_surface(body_obj, (side_sign * 2.5, y, z), (-side_sign, 0, 0), 2.5)
    return loc.x if loc is not None else fallback


def surface_z_top(body_obj, x, y, fallback):
    loc = hit_surface(body_obj, (x, y, 2.5), (0, 0, -1), 2.5)
    return loc.z if loc is not None else fallback


def create_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.0, bevel_segs=2, uv_scale=1.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=bevel_segs)
    else:
        set_smooth(obj)
    ensure_box_uv(obj, scale=uv_scale)
    return obj


def create_plate_quad(name, width, height, loc, rot=(0, 0, 0), mat=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    hw, hh, hd = width * 0.5, height * 0.5, 0.012
    bm = bmesh.new()
    v0 = bm.verts.new((-hw, -hd, -hh))
    v1 = bm.verts.new((hw, -hd, -hh))
    v2 = bm.verts.new((hw, -hd, hh))
    v3 = bm.verts.new((-hw, -hd, hh))
    v4 = bm.verts.new((-hw, hd, -hh))
    v5 = bm.verts.new((hw, hd, -hh))
    v6 = bm.verts.new((hw, hd, hh))
    v7 = bm.verts.new((-hw, hd, hh))
    bm.faces.new((v0, v1, v2, v3))
    bm.faces.new((v5, v4, v7, v6))
    bm.faces.new((v4, v0, v3, v7))
    bm.faces.new((v1, v5, v6, v2))
    bm.faces.new((v3, v2, v6, v7))
    bm.faces.new((v4, v5, v1, v0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    uv_layer = mesh.uv_layers.new(name="UVMap").data
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            uv_layer[li].uv = ((co.x + hw) / max(1e-4, width), (co.z + hh) / max(1e-4, height))
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def create_lofted_shell(name, stations, mat, subsurf_levels=2, uv_scale=0.6):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for y, wb, wm, wbt, wr, zb, zm, zbt, zr in stations:
        pts = [
            (0.0, y, zb - 0.012),
            (wb, y, zb),
            (wm, y, zm),
            (wbt, y, zbt),
            (wr, y, zr - 0.016),
            (0.0, y, zr),
            (-wr, y, zr - 0.016),
            (-wbt, y, zbt),
            (-wm, y, zm),
            (-wb, y, zb),
        ]
        rings.append([bm.verts.new(Vector(p)) for p in pts])
    n_ring = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        obj.data.materials.append(mat)
    if subsurf_levels > 0:
        add_subsurf(obj, levels=subsurf_levels)
    else:
        set_smooth(obj)
    ensure_box_uv(obj, scale=uv_scale)
    return obj


def create_extruded_profile(name, profile_yz, x_half, mat, bevel=0.010):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    left = [bm.verts.new((-x_half, y, z)) for (y, z) in profile_yz]
    right = [bm.verts.new((x_half, y, z)) for (y, z) in profile_yz]
    n = len(profile_yz)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((left[i], right[i], right[inext], left[inext]))
    bm.faces.new(list(reversed(left)))
    bm.faces.new(right)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    else:
        set_smooth(obj)
    ensure_box_uv(obj, scale=1.0)
    return obj


def create_wheel_arch(name, x_center, y_center, z_center, major_r, minor_r, maj_seg, min_seg, mat, width_scale=1.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg + 1):
        theta = (i / maj_seg) * math.pi
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_seg):
            phi = (j / min_seg) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            x = x_center + minor_r * sp * width_scale
            y = y_center + r * ct
            z = z_center + r * st
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(maj_seg):
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    ensure_box_uv(obj, scale=1.2)
    return obj


def create_torus_obj(name, loc, rot, major_r, minor_r, maj_seg, min_seg, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg):
        theta = (i / maj_seg) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_seg):
            phi = (j / min_seg) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            ring.append(bm.verts.new((r * ct, r * st, minor_r * sp)))
        rings.append(ring)
    for i in range(maj_seg):
        inext = (i + 1) % maj_seg
        for j in range(min_seg):
            jnext = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    ensure_box_uv(obj, scale=1.5)
    return obj


def create_cylinder(name, loc, rot, radius, depth, segs, mat, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=radius, radius2=radius, depth=depth
    )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    else:
        set_smooth(obj)
    ensure_box_uv(obj, scale=1.2)
    return obj


def create_ribbon_strip(name, pts, half_w, half_t, mat):
    """Builds a smooth flush rectangular strip connecting a polyline of 3D points (seamless pillars!)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    n_pts = len(pts)
    for i, p in enumerate(pts):
        vp = Vector(p)
        if i == 0:
            tan = (Vector(pts[1]) - vp).normalized()
        elif i == n_pts - 1:
            tan = (vp - Vector(pts[-2])).normalized()
        else:
            tan = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        ref = Vector((1, 0, 0))
        u = ref - tan * ref.dot(tan)
        u.normalize()
        v = tan.cross(u).normalized()
        corners = [
            vp - u * half_w - v * half_t,
            vp + u * half_w - v * half_t,
            vp + u * half_w + v * half_t,
            vp - u * half_w + v * half_t,
        ]
        rings.append([bm.verts.new(c) for c in corners])
    for i in range(n_pts - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        obj.data.materials.append(mat)
    add_bevel(obj, width=min(half_w, half_t) * 0.35, segments=1)
    ensure_box_uv(obj, scale=1.5)
    return obj


def create_hollow_tire(name, loc, outer_r, inner_r, width, segs, mat):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    hw = width * 0.5
    sh = min(0.032, (outer_r - inner_r) * 0.34)
    sw = min(0.030, width * 0.14)
    profile = [
        (-hw + sw, inner_r),
        (-hw,      inner_r + sh * 0.65),
        (-hw,      outer_r - sh),
        (-hw + sw, outer_r),
        (hw - sw,  outer_r),
        (hw,       outer_r - sh),
        (hw,       inner_r + sh * 0.65),
        (hw - sw,  inner_r),
    ]
    n_p = len(profile)
    rings = []
    for i in range(segs):
        theta = (i / segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        rings.append([bm.verts.new((loc[0] + px, loc[1] + pr * ct, loc[2] + pr * st)) for (px, pr) in profile])
    for i in range(segs):
        inext = (i + 1) % segs
        for j in range(n_p):
            jnext = (j + 1) % n_p
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    ensure_box_uv(obj, scale=1.0)
    return obj


def join_list(objs, name, origin_loc=None):
    meshes = [o for o in objs if o and o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        return None
    for o in meshes:
        if o.data and o.data.users > 1:
            o.data = o.data.copy()
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    if res.data:
        res.data.name = name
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


def build_wheel_turbine_10(name, loc, radius, width, tire_mat, rim_mat, rotor_mat, caliper_mat, is_left=True):
    """Sports Sedan wheel: refined 10-spoke directional turbine alloy silhouette."""
    sign_x = 1.0 if is_left else -1.0
    parts = []
    rim_r = radius * 0.70

    parts.append(create_hollow_tire(name + "_Tire", loc, radius, rim_r, width, 30, tire_mat))
    parts.append(create_cylinder(
        name + "_Barrel", (loc[0] - sign_x * width * 0.16, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.99, width * 0.44, 24, tire_mat
    ))
    parts.append(create_torus_obj(
        name + "_Lip", (loc[0] + sign_x * width * 0.42, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.96, 0.020, 24, 8, rim_mat
    ))
    parts.append(create_cylinder(
        name + "_Rotor", (loc[0] + sign_x * width * 0.08, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.78, 0.034, 20, rotor_mat
    ))
    parts.append(create_cylinder(
        name + "_HubCap", (loc[0] + sign_x * width * 0.30, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.24, width * 0.14, 16, rim_mat, bevel=0.008
    ))
    for k in range(10):
        a = (k / 10.0) * math.tau
        cy = loc[1] + math.cos(a) * rim_r * 0.55
        cz = loc[2] + math.sin(a) * rim_r * 0.55
        parts.append(create_box(
            f"{name}_Turbine_{k}",
            (width * 0.08, rim_r * 0.80, rim_r * 0.075),
            (loc[0] + sign_x * width * 0.34, cy, cz),
            rot=(a + sign_x * 0.26, 0, 0),
            mat=rim_mat, bevel=0.005, bevel_segs=1,
        ))
    parts.append(create_box(
        name + "_Caliper", (width * 0.20, rim_r * 0.28, rim_r * 0.48),
        (loc[0] + sign_x * width * 0.17, loc[1] - rim_r * 0.42, loc[2] + rim_r * 0.10),
        rot=(-0.15, 0, 0), mat=caliper_mat, bevel=0.012, bevel_segs=1,
    ))
    return join_list(parts, name, origin_loc=loc)


def build_wheel_star_5(name, loc, radius, width, tire_mat, rim_mat, rotor_mat, caliper_mat, is_left=True):
    """Sports Coupe wheel: bold deep-dish concave 5-spoke forged star silhouette."""
    sign_x = 1.0 if is_left else -1.0
    parts = []
    rim_r = radius * 0.72

    parts.append(create_hollow_tire(name + "_Tire", loc, radius, rim_r, width, 32, tire_mat))
    parts.append(create_cylinder(
        name + "_Barrel", (loc[0] - sign_x * width * 0.18, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.99, width * 0.42, 24, tire_mat
    ))
    parts.append(create_torus_obj(
        name + "_OuterLip", (loc[0] + sign_x * width * 0.46, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.96, 0.025, 24, 8, rim_mat
    ))
    parts.append(create_cylinder(
        name + "_Rotor", (loc[0] + sign_x * width * 0.06, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.80, 0.038, 22, rotor_mat
    ))
    parts.append(create_cylinder(
        name + "_HubCap", (loc[0] + sign_x * width * 0.25, loc[1], loc[2]),
        (0, math.pi * 0.5, 0), rim_r * 0.21, width * 0.14, 12, rim_mat, bevel=0.008
    ))
    for k in range(5):
        a = (k / 5.0) * math.tau
        cy = loc[1] + math.cos(a) * rim_r * 0.50
        cz = loc[2] + math.sin(a) * rim_r * 0.50
        parts.append(create_box(
            f"{name}_Star_{k}",
            (width * 0.12, rim_r * 0.86, rim_r * 0.155),
            (loc[0] + sign_x * width * 0.34, cy, cz),
            rot=(a, sign_x * (-0.22 if math.cos(a) >= 0 else 0.22), 0),
            mat=rim_mat, bevel=0.010, bevel_segs=1,
        ))
    parts.append(create_box(
        name + "_Caliper", (width * 0.22, rim_r * 0.32, rim_r * 0.56),
        (loc[0] + sign_x * width * 0.15, loc[1] + rim_r * 0.40, loc[2] + rim_r * 0.14),
        rot=(0.20, 0, 0), mat=caliper_mat, bevel=0.012, bevel_segs=1,
    ))
    return join_list(parts, name, origin_loc=loc)


def finalize_and_export(car_id, chassis, wheel_objs, target_lod_tris=3400):
    chassis_tris = get_tris(chassis)
    if chassis_tris > 24000:
        decimate_obj(chassis, 20000)

    all_objs = [chassis] + wheel_objs
    bpy.context.view_layer.update()
    min_z = min((o.matrix_world @ v.co).z for o in all_objs for v in o.data.vertices)
    if abs(min_z) > 0.0005:
        for o in all_objs:
            o.location.z -= min_z
        bpy.context.view_layer.update()

    pts = [o.matrix_world @ v.co for o in all_objs for v in o.data.vertices]
    w = max(p.x for p in pts) - min(p.x for p in pts)
    l = max(p.y for p in pts) - min(p.y for p in pts)
    h = max(p.z for p in pts) - min(p.z for p in pts)
    hero_tris = sum(get_tris(o) for o in all_objs)

    out_hero = os.path.join(OUT_DIR, f"{car_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_hero,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    hero_bytes = os.path.getsize(out_hero)
    print(f"[HERO] {car_id}.glb: {hero_tris} tris | {hero_bytes} bytes ({hero_bytes/1024:.1f} KB) | "
          f"dim=({w:.2f}x{l:.2f}x{h:.2f}) | minZ={min(p.z for p in pts):.3f} | wheels={len(wheel_objs)}")

    lod = join_list(all_objs, f"LOD_{car_id}", origin_loc=(0.0, 0.0, 0.0))
    keep_names = {"CarPaint", "CarGlass", "LEDHeadlight", "LEDTaillight"}
    lod_trim = make_pbr_mat("LODTrim", (0.06, 0.065, 0.078), metallic=0.32, roughness=0.46, coat=0.22)
    old_mats = [m if (m and m.name in keep_names) else lod_trim for m in lod.data.materials]
    uniq_mats = []
    idx_map = {}
    for old_i, m in enumerate(old_mats):
        if m not in uniq_mats:
            uniq_mats.append(m)
        idx_map[old_i] = uniq_mats.index(m)
    saved_poly_mats = [idx_map.get(p.material_index, 0) for p in lod.data.polygons]
    lod.data.materials.clear()
    for m in uniq_mats:
        lod.data.materials.append(m)
    for p, new_idx in zip(lod.data.polygons, saved_poly_mats):
        p.material_index = new_idx

    decimate_obj(lod, target_lod_tris)
    lod.data.validate(verbose=False)
    out_lod = os.path.join(OUT_DIR, f"lod_{car_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_lod,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    lod_bytes = os.path.getsize(out_lod)
    print(f"[LOD]  lod_{car_id}.glb: {get_tris(lod)} tris | {lod_bytes} bytes ({lod_bytes/1024:.1f} KB) | "
          f"mats={len(lod.data.materials)}")


def build_crimson_sedan():
    """Unbranded Dark Red 4-Door Sports Sedan (`crimson-sedan`)."""
    clear_scene()
    carbon_img = make_carbon_weave_image("CrimsonCarbonWeave")
    leather_img = make_leather_grain_image("CrimsonLeatherGrain")
    plate_img = make_plate_image("CrimsonPlateImg", text="215-4082", bg_rgb=(236, 240, 246), stripe_rgb=(24, 80, 180))

    paint = make_pbr_mat("CarPaint", (0.40, 0.028, 0.055), metallic=0.76, roughness=0.14, coat=1.0, coat_rough=0.032)
    glass = make_pbr_mat("CarGlass", (0.04, 0.065, 0.11), metallic=0.14, roughness=0.035, coat=1.0, coat_rough=0.02, alpha=0.44)
    trim = make_pbr_mat("GlossTrim", (0.045, 0.048, 0.058), metallic=0.35, roughness=0.28, coat=0.6)
    carbon = make_pbr_mat("CarbonTrim", (0.055, 0.058, 0.068), metallic=0.38, roughness=0.32, coat=0.6, base_image=carbon_img)
    gap = make_pbr_mat("PanelGap", (0.022, 0.020, 0.024), metallic=0.08, roughness=0.80)
    chrome = make_pbr_mat("ChromeTrim", (0.86, 0.88, 0.91), metallic=0.96, roughness=0.12)
    head = make_pbr_mat("LEDHeadlight", (0.96, 0.98, 1.0), metallic=0.08, roughness=0.06, emission=(0.90, 0.96, 1.0), emit_str=2.3)
    tail = make_pbr_mat("LEDTaillight", (0.90, 0.045, 0.06), metallic=0.12, roughness=0.08, emission=(0.98, 0.08, 0.09), emit_str=2.45)
    rim = make_pbr_mat("WheelRim", (0.76, 0.78, 0.82), metallic=0.94, roughness=0.19, coat=0.3)
    rotor = make_pbr_mat("BrakeRotor", (0.34, 0.36, 0.40), metallic=0.88, roughness=0.33)
    caliper = make_pbr_mat("BrakeCaliper", (0.64, 0.67, 0.72), metallic=0.65, roughness=0.26, coat=0.7)
    tire = make_pbr_mat("CarTire", (0.052, 0.055, 0.062), metallic=0.02, roughness=0.86)
    cabin = make_pbr_mat("CabinInterior", (0.08, 0.075, 0.078), metallic=0.06, roughness=0.72, base_image=leather_img)
    screen = make_pbr_mat("DashScreen", (0.12, 0.56, 0.86), emission=(0.18, 0.64, 0.94), emit_str=1.3)
    plate = make_pbr_mat("PlateMat", (0.9, 0.9, 0.9), metallic=0.20, roughness=0.30, base_image=plate_img)

    parts = []

    # 1. Sculpted 4-door sports sedan lower body (4.88m L, 1.94m W)
    lower_stations = [
        (-2.44, 0.68, 0.79, 0.74, 0.56, 0.21, 0.40, 0.62, 0.68),
        (-2.12, 0.86, 0.95, 0.89, 0.70, 0.20, 0.47, 0.77, 0.83),
        (-1.48, 0.91, 0.97, 0.92, 0.75, 0.20, 0.52, 0.84, 0.89),
        (-0.88, 0.90, 0.95, 0.90, 0.78, 0.20, 0.54, 0.86, 0.91),
        (-0.08, 0.90, 0.95, 0.90, 0.79, 0.20, 0.54, 0.87, 0.92),
        (0.76,  0.90, 0.96, 0.91, 0.79, 0.20, 0.55, 0.89, 0.94),
        (1.42,  0.92, 0.98, 0.92, 0.76, 0.20, 0.56, 0.91, 0.96),
        (2.02,  0.88, 0.94, 0.88, 0.72, 0.22, 0.55, 0.90, 0.95),
        (2.44,  0.74, 0.82, 0.76, 0.62, 0.26, 0.52, 0.84, 0.89),
    ]
    body = create_lofted_shell("LowerBody", lower_stations, paint, subsurf_levels=2)
    parts.append(body)

    # 2. Elongated 4-Door Greenhouse Glass Canopy
    glass_stations = [
        (-0.94, 0.72, 0.73, 0.70, 0.60, 0.84, 0.87, 0.89, 0.90),
        (-0.34, 0.76, 0.74, 0.69, 0.57, 0.84, 1.04, 1.24, 1.33),
        (0.30,  0.76, 0.74, 0.69, 0.57, 0.85, 1.06, 1.25, 1.35),
        (0.94,  0.74, 0.72, 0.67, 0.55, 0.86, 1.04, 1.22, 1.31),
        (1.56,  0.70, 0.68, 0.63, 0.53, 0.89, 0.96, 1.03, 1.06),
        (1.90,  0.64, 0.62, 0.57, 0.47, 0.90, 0.93, 0.96, 0.97),
    ]
    canopy = create_lofted_shell("GlassCanopy", glass_stations, glass, subsurf_levels=1)
    parts.append(canopy)
    bpy.context.view_layer.update()

    # 3. Seamless Roof Shell + Flush Panoramic Glass Panel + Continuous Side Pillar Ribbons
    roof_stations = [
        (-0.38, 0.66, 0.66, 0.64, 0.52, 1.27, 1.29, 1.32, 1.35),
        (0.28,  0.67, 0.67, 0.65, 0.53, 1.28, 1.30, 1.33, 1.37),
        (0.96,  0.64, 0.64, 0.62, 0.50, 1.25, 1.27, 1.30, 1.34),
    ]
    parts.append(create_lofted_shell("RoofCap", roof_stations, paint, subsurf_levels=1))
    parts.append(create_box("SharkFin", (0.036, 0.14, 0.065), (0, 0.80, 1.378), rot=(-0.25, 0, 0), mat=paint, bevel=0.008))

    for sx in (-1, 1):
        # Continuous A-pillar -> roof edge -> C-pillar ribbon hugging the exact canopy curve
        parts.append(create_ribbon_strip(
            f"ArchPillar_{sx}",
            [
                (sx * 0.69, -0.92, 0.86),
                (sx * 0.60, -0.34, 1.255),
                (sx * 0.60,  0.28, 1.275),
                (sx * 0.58,  0.94, 1.245),
                (sx * 0.66,  1.54, 0.93),
            ],
            0.036, 0.030, paint,
        ))
        # Flush gloss-black B-pillar separating front & rear sedan doors
        parts.append(create_ribbon_strip(
            f"BPillar_{sx}",
            [(sx * 0.73, 0.22, 0.85), (sx * 0.64, 0.22, 1.245)],
            0.020, 0.048, trim,
        ))
        # Rear quarter bar
        parts.append(create_ribbon_strip(
            f"QPillar_{sx}",
            [(sx * 0.71, 0.98, 0.87), (sx * 0.62, 0.94, 1.235)],
            0.016, 0.024, trim,
        ))

        # Surface-fitted chrome beltline, 4 door handles, rocker trim, panel gaps!
        belt_x = surface_x_side(body, 0.25, 0.84, sx, sx * 0.86)
        parts.append(create_box(f"BeltTrim_{sx}", (0.022, 2.34, 0.020), (belt_x + sx * 0.006, 0.32, 0.875), mat=chrome, bevel=0.004))

        for idx, hy in enumerate((-0.06, 0.82)):
            hx = surface_x_side(body, hy, 0.73, sx, sx * 0.92)
            parts.append(create_box(f"DoorHandle_{sx}_{idx}", (0.028, 0.18, 0.034), (hx + sx * 0.008, hy, 0.735), mat=chrome, bevel=0.006))

        mx = surface_x_side(body, -0.74, 0.82, sx, sx * 0.88)
        parts.append(create_ribbon_strip(f"MirrorStalk_{sx}", [(mx - sx * 0.02, -0.74, 0.82), (mx + sx * 0.10, -0.70, 0.88)], 0.016, 0.018, trim))
        parts.append(create_box(f"MirrorCap_{sx}", (0.17, 0.125, 0.078), (mx + sx * 0.13, -0.68, 0.90), rot=(0, 0, sx * -0.15), mat=paint, bevel=0.020))

        rx = surface_x_side(body, 0.0, 0.26, sx, sx * 0.90)
        parts.append(create_box(f"RockerSkirt_{sx}", (0.065, 2.08, 0.056), (rx + sx * 0.012, -0.02, 0.23), mat=trim, bevel=0.012))
        parts.append(create_box(f"RockerChrome_{sx}", (0.016, 1.92, 0.016), (rx + sx * 0.044, -0.02, 0.246), mat=chrome, bevel=0.004))

        for wy in (-1.48, 1.42):
            wx_arch = surface_x_side(body, wy, 0.70, sx, sx * 0.90)
            parts.append(create_wheel_arch(f"Arch_{sx}_{wy:.1f}", wx_arch - sx * 0.01, wy, 0.365, 0.395, 0.026, 18, 8, paint, width_scale=0.80))
            parts.append(create_box(f"Well_{sx}_{wy:.1f}", (0.28, 0.74, 0.42), (sx * 0.74, wy, 0.42), mat=gap, bevel=0.02))

        for gy in (-0.84, 0.22, 1.12):
            gx = surface_x_side(body, gy, 0.56, sx, sx * 0.92)
            parts.append(create_box(f"DoorGap_{sx}_{gy:.2f}", (0.014, 0.010, 0.54), (gx + sx * 0.002, gy, 0.56), mat=gap))
        hz_f = surface_z_top(body, sx * 0.56, -1.48, 0.84)
        parts.append(create_box(f"HoodGap_{sx}", (0.012, 1.00, 0.012), (sx * 0.56, -1.48, hz_f + 0.002), rot=(0.12, 0, sx * 0.08), mat=gap))

    # 4. Surface-fitted Restrained Horizontal Headlamps & Clean Slat Grille (recessed flush into nose)
    fy_mid = surface_y_front(body, 0.0, 0.44, -2.35)
    parts.append(create_box("FrontSplitter", (1.36, 0.22, 0.032), (0, fy_mid + 0.14, 0.22), mat=carbon, bevel=0.010))
    parts.append(create_box("UpperGrilleFrame", (0.90, 0.16, 0.18), (0, fy_mid + 0.065, 0.45), mat=trim, bevel=0.016))
    for i in range(4):
        parts.append(create_box(f"GrilleSlat_{i}", (0.84, 0.05, 0.015), (0, fy_mid + 0.002, 0.39 + i * 0.040), mat=chrome, bevel=0.004))
    parts.append(create_box("LowerGrille", (1.02, 0.14, 0.09), (0, surface_y_front(body, 0.0, 0.29, -2.30) + 0.055, 0.29), mat=gap, bevel=0.010))

    for sx in (-1, 1):
        hl_x = sx * 0.52
        hl_y = surface_y_front(body, hl_x, 0.62, -2.26)
        parts.append(create_box(f"HLHousing_{sx}", (0.38, 0.16, 0.072), (hl_x, hl_y + 0.065, 0.62), rot=(0.06, 0, sx * -0.18), mat=trim, bevel=0.014))
        parts.append(create_box(f"HLBlade_{sx}", (0.35, 0.05, 0.020), (hl_x, hl_y + 0.004, 0.642), rot=(0.06, 0, sx * -0.18), mat=head, bevel=0.004))
        for p in range(2):
            px = sx * (0.44 + p * 0.14)
            py = surface_y_front(body, px, 0.60, hl_y)
            parts.append(create_box(f"HLProj_{sx}_{p}", (0.084, 0.05, 0.030), (px, py + 0.002, 0.608), rot=(0.06, 0, sx * -0.18), mat=head, bevel=0.005))
        vx = sx * 0.60
        vy = surface_y_front(body, vx, 0.37, -2.24)
        parts.append(create_box(f"BumperVent_{sx}", (0.16, 0.14, 0.12), (vx, vy + 0.055, 0.37), rot=(0, 0, sx * -0.22), mat=gap, bevel=0.010))

    # 5. Surface-fitted Clean Horizontal Full-Width Rear Taillight Bar + Subtle Lip + Quad Exhausts
    ry_tl = surface_y_rear(body, 0.0, 0.77, 2.38)
    parts.append(create_box("RearLightBarTrim", (1.36, 0.16, 0.090), (0, ry_tl - 0.065, 0.77), mat=trim, bevel=0.015))
    parts.append(create_box("RearTaillightFull", (1.30, 0.05, 0.040), (0, ry_tl - 0.002, 0.774), mat=tail, bevel=0.008))
    parts.append(create_box("RearLightCenterCut", (0.42, 0.05, 0.020), (0, ry_tl + 0.008, 0.758), mat=trim, bevel=0.004))
    tz_lip = surface_z_top(body, 0.0, 2.18, 0.90)
    parts.append(create_box("RearLipSpoiler", (1.28, 0.12, 0.034), (0, 2.18, tz_lip + 0.015), rot=(-0.14, 0, 0), mat=paint, bevel=0.010))
    parts.append(create_box("RearCHMSL", (0.42, 0.04, 0.020), (0, 0.98, 1.295), mat=tail, bevel=0.005))
    ry_dif = surface_y_rear(body, 0.0, 0.30, 2.30)
    parts.append(create_box("RearDiffuser", (1.22, 0.22, 0.13), (0, ry_dif - 0.10, 0.30), mat=carbon, bevel=0.015))
    for ex in (-0.46, -0.35, 0.35, 0.46):
        ey = surface_y_rear(body, ex, 0.28, ry_dif)
        parts.append(create_cylinder(f"Exhaust_{ex:.2f}", (ex, ey - 0.02, 0.28), (math.pi * 0.5, 0, 0), 0.036, 0.14, 12, chrome))

    # Surface-fitted Unbranded Plates
    parts.append(create_plate_quad("FrontPlate", 0.46, 0.105, (0, surface_y_front(body, 0.0, 0.31, -2.35) - 0.012, 0.31), mat=plate))
    parts.append(create_plate_quad("RearPlate", 0.48, 0.11, (0, surface_y_rear(body, 0.0, 0.56, 2.38) + 0.012, 0.56), rot=(0, 0, math.pi), mat=plate))

    # 6. 4-Seat Executive Sports Cabin Interior
    parts.append(create_box("CabinFloor", (1.36, 2.28, 0.08), (0, 0.22, 0.30), mat=cabin, bevel=0.01))
    parts.append(create_box("Dashboard", (1.38, 0.42, 0.24), (0, -0.66, 0.74), mat=cabin, bevel=0.03))
    parts.append(create_box("DashDisplay", (0.60, 0.035, 0.13), (0.14, -0.49, 0.80), rot=(-0.18, 0, 0), mat=screen, bevel=0.006))
    parts.append(create_box("CenterConsole", (0.24, 1.94, 0.28), (0, 0.12, 0.46), mat=cabin, bevel=0.025))
    for sx in (-1, 1):
        parts.append(create_box(f"SeatBaseF_{sx}", (0.44, 0.46, 0.12), (sx * 0.37, -0.02, 0.44), mat=cabin, bevel=0.025))
        parts.append(create_box(f"SeatBackF_{sx}", (0.42, 0.11, 0.56), (sx * 0.37, 0.18, 0.71), rot=(-0.20, 0, 0), mat=cabin, bevel=0.025))
        parts.append(create_box(f"HeadrestF_{sx}", (0.21, 0.09, 0.15), (sx * 0.37, 0.24, 1.03), rot=(-0.14, 0, 0), mat=cabin, bevel=0.02))
    parts.append(create_box("SeatBenchR", (1.20, 0.46, 0.13), (0, 0.84, 0.46), mat=cabin, bevel=0.026))
    parts.append(create_box("SeatBackR", (1.18, 0.13, 0.50), (0, 1.05, 0.71), rot=(-0.20, 0, 0), mat=cabin, bevel=0.026))
    for sx in (-1, 1):
        parts.append(create_box(f"HeadrestR_{sx}", (0.21, 0.09, 0.14), (sx * 0.37, 1.12, 0.99), rot=(-0.12, 0, 0), mat=cabin, bevel=0.02))
    parts.append(create_torus_obj("SteeringWheel", (0.37, -0.34, 0.77), (1.24, 0, 0), 0.155, 0.020, 18, 8, trim))

    chassis = join_list(parts, "CarChassis", origin_loc=(0.0, 0.0, 0.0))

    wr, ww = 0.365, 0.265
    wheels = [
        build_wheel_turbine_10("Wheel_FL", (0.86, -1.48, wr), wr, ww, tire, rim, rotor, caliper, is_left=True),
        build_wheel_turbine_10("Wheel_FR", (-0.86, -1.48, wr), wr, ww, tire, rim, rotor, caliper, is_left=False),
        build_wheel_turbine_10("Wheel_RL", (0.87, 1.42, wr), wr, ww, tire, rim, rotor, caliper, is_left=True),
        build_wheel_turbine_10("Wheel_RR", (-0.87, 1.42, wr), wr, ww, tire, rim, rotor, caliper, is_left=False),
    ]
    finalize_and_export("crimson-sedan", chassis, wheels, target_lod_tris=3400)


def build_scarlet_coupe():
    """Unbranded Bright Red 2-Door Sports Coupe (`scarlet-coupe`)."""
    clear_scene()
    carbon_img = make_carbon_weave_image("ScarletCarbonWeave")
    leather_img = make_leather_grain_image("ScarletLeatherGrain")
    plate_img = make_plate_image("ScarletPlateImg", text="389-7104", bg_rgb=(236, 240, 246), stripe_rgb=(204, 38, 48))

    paint = make_pbr_mat("CarPaint", (0.84, 0.055, 0.072), metallic=0.72, roughness=0.12, coat=1.0, coat_rough=0.028)
    glass = make_pbr_mat("CarGlass", (0.04, 0.068, 0.11), metallic=0.15, roughness=0.032, coat=1.0, coat_rough=0.02, alpha=0.44)
    trim = make_pbr_mat("GlossTrim", (0.04, 0.044, 0.052), metallic=0.38, roughness=0.25, coat=0.65)
    carbon = make_pbr_mat("CarbonTrim", (0.050, 0.054, 0.064), metallic=0.40, roughness=0.30, coat=0.70, base_image=carbon_img)
    gap = make_pbr_mat("PanelGap", (0.020, 0.018, 0.020), metallic=0.08, roughness=0.80)
    chrome = make_pbr_mat("ChromeTrim", (0.84, 0.86, 0.90), metallic=0.95, roughness=0.12)
    head = make_pbr_mat("LEDHeadlight", (0.96, 0.99, 1.0), metallic=0.08, roughness=0.05, emission=(0.92, 0.97, 1.0), emit_str=2.4)
    tail = make_pbr_mat("LEDTaillight", (0.95, 0.04, 0.055), metallic=0.14, roughness=0.07, emission=(1.0, 0.09, 0.08), emit_str=2.6)
    rim = make_pbr_mat("WheelRim", (0.28, 0.30, 0.35), metallic=0.92, roughness=0.20, coat=0.4)
    rotor = make_pbr_mat("BrakeRotor", (0.36, 0.38, 0.42), metallic=0.88, roughness=0.32)
    caliper = make_pbr_mat("BrakeCaliper", (0.92, 0.68, 0.10), metallic=0.45, roughness=0.22, coat=0.85)
    tire = make_pbr_mat("CarTire", (0.052, 0.055, 0.062), metallic=0.02, roughness=0.86)
    cabin = make_pbr_mat("CabinInterior", (0.080, 0.078, 0.082), metallic=0.07, roughness=0.68, base_image=leather_img)
    seat_accent = make_pbr_mat("SeatAccent", (0.76, 0.08, 0.10), metallic=0.15, roughness=0.48)
    screen = make_pbr_mat("DashScreen", (0.96, 0.38, 0.16), emission=(0.98, 0.42, 0.14), emit_str=1.3)
    plate = make_pbr_mat("PlateMat", (0.9, 0.9, 0.9), metallic=0.20, roughness=0.30, base_image=plate_img)

    parts = []

    # 1. Widebody 2-door sports coupe lower shell (4.54m L, 2.04m W)
    lower_stations = [
        (-2.27, 0.68, 0.78, 0.72, 0.50, 0.17, 0.33, 0.53, 0.58),
        (-1.96, 0.88, 0.97, 0.90, 0.66, 0.16, 0.41, 0.68, 0.73),
        (-1.34, 0.95, 1.03, 0.97, 0.71, 0.16, 0.47, 0.79, 0.84),
        (-0.68, 0.89, 0.94, 0.89, 0.74, 0.16, 0.46, 0.78, 0.82),
        (0.05,  0.89, 0.95, 0.89, 0.74, 0.16, 0.46, 0.80, 0.84),
        (0.76,  0.95, 1.03, 0.96, 0.73, 0.16, 0.50, 0.85, 0.89),
        (1.30,  0.99, 1.06, 0.99, 0.72, 0.17, 0.54, 0.88, 0.92),
        (1.88,  0.93, 1.00, 0.92, 0.66, 0.21, 0.54, 0.84, 0.88),
        (2.27,  0.76, 0.85, 0.78, 0.56, 0.28, 0.52, 0.78, 0.82),
    ]
    body = create_lofted_shell("LowerBody", lower_stations, paint, subsurf_levels=2)
    parts.append(body)

    # 2. Short Low-Slung Fastback Coupe Greenhouse
    glass_stations = [
        (-0.74, 0.71, 0.72, 0.68, 0.58, 0.77, 0.80, 0.82, 0.83),
        (-0.08, 0.74, 0.72, 0.66, 0.53, 0.76, 0.96, 1.15, 1.23),
        (0.58,  0.74, 0.70, 0.64, 0.52, 0.77, 0.97, 1.15, 1.24),
        (1.24,  0.69, 0.65, 0.59, 0.46, 0.80, 0.90, 1.00, 1.04),
        (1.76,  0.60, 0.56, 0.50, 0.39, 0.81, 0.84, 0.88, 0.89),
    ]
    parts.append(create_lofted_shell("GlassCanopy", glass_stations, glass, subsurf_levels=2))
    bpy.context.view_layer.update()

    # 3. Seamless Carbon Coupe Roof + Continuous Swept Pillar Ribbons (2-door!)
    coupe_roof_stations = [
        (-0.10, 0.58, 0.58, 0.56, 0.45, 1.19, 1.205, 1.225, 1.25),
        (0.26,  0.59, 0.59, 0.57, 0.46, 1.20, 1.215, 1.235, 1.26),
        (0.60,  0.57, 0.57, 0.55, 0.44, 1.19, 1.205, 1.225, 1.25),
    ]
    parts.append(create_lofted_shell("CoupeRoof", coupe_roof_stations, carbon, subsurf_levels=1))

    for sx in (-1, 1):
        parts.append(create_ribbon_strip(
            f"ArchPillar_{sx}",
            [
                (sx * 0.67, -0.72, 0.80),
                (sx * 0.55, -0.08, 1.175),
                (sx * 0.54,  0.58, 1.175),
                (sx * 0.61,  1.24, 0.98),
                (sx * 0.63,  1.62, 0.88),
            ],
            0.036, 0.030, paint,
        ))

        hx = surface_x_side(body, 0.30, 0.68, sx, sx * 0.92)
        parts.append(create_box(f"DoorHandle_{sx}", (0.026, 0.16, 0.030), (hx + sx * 0.008, 0.30, 0.685), mat=carbon, bevel=0.006))

        mx = surface_x_side(body, -0.56, 0.78, sx, sx * 0.88)
        parts.append(create_ribbon_strip(f"MirrorStalk_{sx}", [(mx - sx * 0.02, -0.56, 0.78), (mx + sx * 0.11, -0.52, 0.84)], 0.016, 0.018, carbon))
        parts.append(create_box(f"MirrorCap_{sx}", (0.165, 0.12, 0.068), (mx + sx * 0.14, -0.50, 0.855), rot=(0, 0, sx * -0.22), mat=paint, bevel=0.018))

        rx = surface_x_side(body, 0.0, 0.22, sx, sx * 0.90)
        parts.append(create_box(f"SideSkirt_{sx}", (0.085, 1.82, 0.056), (rx + sx * 0.018, -0.02, 0.19), mat=carbon, bevel=0.012))

        gx_f = surface_x_side(body, -0.78, 0.49, sx, sx * 0.92)
        parts.append(create_box(f"FenderGill_{sx}", (0.032, 0.24, 0.18), (gx_f + sx * 0.004, -0.78, 0.49), rot=(0, 0, sx * -0.08), mat=gap, bevel=0.008))
        gx_r = surface_x_side(body, 0.72, 0.49, sx, sx * 0.94)
        parts.append(create_box(f"RearBrakeScoop_{sx}", (0.032, 0.22, 0.22), (gx_r + sx * 0.004, 0.72, 0.49), rot=(0, 0, sx * 0.08), mat=gap, bevel=0.008))

        for wy in (-1.34, 1.30):
            ax = surface_x_side(body, wy, 0.70, sx, sx * 0.95)
            parts.append(create_wheel_arch(f"Flare_{sx}_{wy:.1f}", ax - sx * 0.005, wy, 0.365, 0.400, 0.028, 18, 8, paint if wy > 0 else carbon, width_scale=0.95))
            parts.append(create_box(f"Well_{sx}_{wy:.1f}", (0.30, 0.74, 0.42), (sx * 0.78, wy, 0.42), mat=gap, bevel=0.02))

        for gy in (-0.64, 0.58):
            dgx = surface_x_side(body, gy, 0.50, sx, sx * 0.90)
            parts.append(create_box(f"DoorGap_{sx}_{gy:.2f}", (0.014, 0.010, 0.48), (dgx + sx * 0.002, gy, 0.50), mat=gap))
        hz_f = surface_z_top(body, sx * 0.50, -1.34, 0.76)
        parts.append(create_box(f"HoodGap_{sx}", (0.012, 1.12, 0.012), (sx * 0.50, -1.34, hz_f + 0.002), rot=(0.16, 0, sx * 0.08), mat=gap))
        hvz = surface_z_top(body, sx * 0.30, -1.36, 0.77)
        parts.append(create_box(f"HoodVent_{sx}", (0.16, 0.34, 0.022), (sx * 0.30, -1.36, hvz + 0.004), rot=(0.16, 0, sx * 0.12), mat=gap, bevel=0.005))

    # 4. Surface-fitted Aggressive Front: Chin Splitter, Big Intake, Canards & Chevron Dual-L LEDs (flush-embedded)
    fy_mid = surface_y_front(body, 0.0, 0.30, -2.18)
    parts.append(create_box("FrontSplitter", (1.46, 0.24, 0.032), (0, fy_mid + 0.12, 0.175), mat=carbon, bevel=0.010))
    parts.append(create_box("BigFrontIntake", (1.04, 0.16, 0.19), (0, fy_mid + 0.068, 0.30), mat=gap, bevel=0.014))
    for sx in (-1, 1):
        cx = sx * 0.76
        cy = surface_y_front(body, cx, 0.30, -2.02)
        parts.append(create_box(f"Canard_{sx}", (0.14, 0.14, 0.018), (cx, cy + 0.04, 0.30), rot=(0.22, 0, sx * -0.34), mat=carbon, bevel=0.005))
        ix = sx * 0.58
        iy = surface_y_front(body, ix, 0.30, -2.08)
        parts.append(create_box(f"CornerIntake_{sx}", (0.24, 0.14, 0.14), (ix, iy + 0.058, 0.30), rot=(0, 0, sx * -0.24), mat=gap, bevel=0.010))

        hl_x = sx * 0.51
        hl_y = surface_y_front(body, hl_x, 0.58, -2.06)
        parts.append(create_box(f"HLHousing_{sx}", (0.29, 0.16, 0.10), (hl_x, hl_y + 0.068, 0.58), rot=(0.18, sx * 0.10, sx * -0.34), mat=trim, bevel=0.016))
        parts.append(create_box(f"HLChevronA_{sx}", (0.26, 0.045, 0.022), (hl_x, hl_y + 0.004, 0.614), rot=(0.16, sx * 0.10, sx * -0.34), mat=head, bevel=0.005))
        parts.append(create_box(f"HLChevronB_{sx}", (0.028, 0.05, 0.086), (hl_x + sx * 0.10, hl_y + 0.042, 0.576), rot=(0.16, 0, sx * -0.22), mat=head, bevel=0.005))
        parts.append(create_cylinder(f"HLSpot_{sx}", (hl_x - sx * 0.03, hl_y - 0.002, 0.575), (math.pi * 0.5, 0, sx * -0.32), 0.024, 0.04, 12, head))

    # 5. Surface-fitted Split Twin-Ring LED Taillights + Sleek Low-Mount GT Wing + Dual Cannon Exhausts
    for sx in (-1, 1):
        tx = sx * 0.49
        ty = surface_y_rear(body, tx, 0.715, 2.20)
        parts.append(create_box(f"TLHousing_{sx}", (0.42, 0.14, 0.145), (tx, ty - 0.064, 0.715), rot=(0, 0, sx * 0.14), mat=trim, bevel=0.016))
        for k in range(2):
            rx = sx * (0.39 + k * 0.17)
            ry = surface_y_rear(body, rx, 0.715, ty)
            parts.append(create_torus_obj(
                f"TLRing_{sx}_{k}", (rx, max(ry + 0.018, ty + 0.008 - k * 0.024), 0.715),
                (math.pi * 0.5, 0, sx * 0.14), 0.050, 0.016, 18, 8, tail
            ))

    wing_blade = create_extruded_profile(
        "GTWingBlade",
        [(1.92, 0.99), (2.16, 1.03), (2.20, 1.055), (2.13, 0.985), (1.94, 0.96)],
        0.78, carbon, bevel=0.008
    )
    parts.append(wing_blade)
    for sx in (-1, 1):
        parts.append(create_box(f"WingPylon_{sx}", (0.036, 0.16, 0.22), (sx * 0.38, 1.96, 0.89), rot=(-0.22, 0, 0), mat=carbon, bevel=0.006))
        parts.append(create_box(f"WingEndplate_{sx}", (0.026, 0.30, 0.14), (sx * 0.79, 2.06, 1.005), rot=(-0.10, 0, 0), mat=carbon, bevel=0.006))

    ry_dif = surface_y_rear(body, 0.0, 0.29, 2.16)
    parts.append(create_box("RearDiffuser", (1.24, 0.22, 0.15), (0, ry_dif - 0.10, 0.29), rot=(-0.16, 0, 0), mat=carbon, bevel=0.014))
    for fx in (-0.48, -0.27, 0.27, 0.48):
        fy = surface_y_rear(body, fx, 0.28, ry_dif)
        parts.append(create_box(f"DiffFin_{fx:.2f}", (0.024, 0.20, 0.15), (fx, fy - 0.08, 0.28), rot=(-0.20, 0, 0), mat=carbon, bevel=0.005))
    for ex in (-0.14, 0.14):
        ey = surface_y_rear(body, ex, 0.29, ry_dif)
        parts.append(create_cylinder(f"Exhaust_{ex:.2f}", (ex, ey - 0.02, 0.29), (math.pi * 0.5, 0, 0), 0.055, 0.16, 14, chrome))

    parts.append(create_plate_quad("FrontPlate", 0.44, 0.10, (0, surface_y_front(body, 0.0, 0.26, -2.18) - 0.012, 0.26), mat=plate))
    parts.append(create_plate_quad("RearPlate", 0.46, 0.105, (0, surface_y_rear(body, 0.0, 0.51, 2.22) + 0.012, 0.51), rot=(0, 0, math.pi), mat=plate))

    # 6. Compact 2+2 Coupe Cockpit (red-bolstered bucket seats, high tunnel, LHD at +X)
    parts.append(create_box("CabinFloor", (1.28, 1.74, 0.08), (0, 0.14, 0.28), mat=cabin, bevel=0.01))
    parts.append(create_box("Dashboard", (1.30, 0.40, 0.24), (0, -0.52, 0.69), mat=cabin, bevel=0.028))
    parts.append(create_box("DashCluster", (0.46, 0.035, 0.115), (0.34, -0.34, 0.75), rot=(-0.20, 0, 0), mat=screen, bevel=0.006))
    parts.append(create_box("HighTunnel", (0.28, 1.44, 0.30), (0, 0.06, 0.45), mat=carbon, bevel=0.024))
    for sx in (-1, 1):
        parts.append(create_box(f"BucketBase_{sx}", (0.43, 0.45, 0.11), (sx * 0.36, 0.14, 0.40), rot=(-0.08, 0, 0), mat=cabin, bevel=0.022))
        parts.append(create_box(f"BucketBack_{sx}", (0.40, 0.11, 0.56), (sx * 0.36, 0.33, 0.67), rot=(-0.24, 0, 0), mat=cabin, bevel=0.022))
        parts.append(create_box(f"BucketBolster_{sx}", (0.44, 0.17, 0.20), (sx * 0.36, 0.29, 0.63), rot=(-0.24, 0, 0), mat=seat_accent, bevel=0.016))
        parts.append(create_box(f"Headrest_{sx}", (0.20, 0.085, 0.15), (sx * 0.36, 0.40, 0.97), rot=(-0.15, 0, 0), mat=cabin, bevel=0.018))
    parts.append(create_torus_obj("SteeringWheel", (0.36, -0.22, 0.73), (1.30, 0, 0), 0.15, 0.021, 18, 8, trim))

    chassis = join_list(parts, "CarChassis", origin_loc=(0.0, 0.0, 0.0))

    wr, ww = 0.365, 0.285
    wheels = [
        build_wheel_star_5("Wheel_FL", (0.89, -1.34, wr), wr, ww, tire, rim, rotor, caliper, is_left=True),
        build_wheel_star_5("Wheel_FR", (-0.89, -1.34, wr), wr, ww, tire, rim, rotor, caliper, is_left=False),
        build_wheel_star_5("Wheel_RL", (0.92, 1.30, wr), wr, ww, tire, rim, rotor, caliper, is_left=True),
        build_wheel_star_5("Wheel_RR", (-0.92, 1.30, wr), wr, ww, tire, rim, rotor, caliper, is_left=False),
    ]
    finalize_and_export("scarlet-coupe", chassis, wheels, target_lod_tris=3400)


if __name__ == "__main__":
    build_crimson_sedan()
    build_scarlet_coupe()
