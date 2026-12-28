#!/usr/bin/env python3
"""
Blender 5.3 Headless Flagship Electric Hyper GT Generator: SEOUL-EV Nexus GT
Generates:
  - site/public/models/cars/seoul-ev.glb      (Hero, ~15-26k tris, <1.2 MB, 4 wheel pivots + cockpit)
  - site/public/models/cars/lod_seoul-ev.glb  (AI Traffic LOD, ~3.4k tris, <200 KB)

Coordinate convention:
  Blender -Y -> Three.js +Z (forward)
  Blender +Z -> Three.js +Y (up)
  Blender +X -> Left (LHD driver seat side)
  Grounded at minZ = 0.0, dimensions ~ 2.02m (W) x 4.78m (L) x 1.26m (H)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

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


def make_pbr_mat(name, rgb, metallic=0.0, roughness=0.4, coat=0.0, coat_rough=0.06,
                 emission=None, emit_str=0.0, alpha=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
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


def add_bevel(obj, width=0.025, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def create_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.0, bevel_segs=2):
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
    return obj


def create_lofted_shell(name, stations, mat, subsurf_levels=2):
    """
    Smooth closed cross-section loft along Y (Front = -Y, Rear = +Y).
    Each station: (y, wb, wm, wbt, wr, zb, zm, zbt, zr)
    """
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
            (wr, y, zr - 0.020),
            (0.0, y, zr),
            (-wr, y, zr - 0.020),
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
    return obj


def create_extruded_profile(name, profile_yz, x_half, mat, bevel=0.012):
    """Extrudes a 2D YZ polygon along X from -x_half to +x_half."""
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
    return obj


def create_wheel_arch(name, x_center, y_center, z_center, major_r, minor_r, maj_seg, min_seg, mat):
    """Directly generates an upper semi-circular fender arch in the Y-Z plane (zero Euler axis ambiguity!)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg + 1):
        theta = (i / maj_seg) * math.pi  # 0 (rear) -> pi/2 (top) -> pi (front)
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_seg):
            phi = (j / min_seg) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            x = x_center + minor_r * sp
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
    return obj


def create_torus_obj(name, loc, rot, major_r, minor_r, maj_seg, min_seg, mat, arc_rad=math.tau):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    closed = arc_rad >= math.tau - 1e-4
    steps = maj_seg if closed else maj_seg + 1
    for i in range(steps):
        theta = (i / maj_seg) * arc_rad
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_seg):
            phi = (j / min_seg) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            x = r * ct
            y = r * st
            z = minor_r * sp
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    seg_count = maj_seg
    for i in range(seg_count):
        inext = (i + 1) % maj_seg if closed else i + 1
        for j in range(min_seg):
            jnext = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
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


def create_hollow_tire(name, loc, outer_r, inner_r, width, segs, mat):
    """Builds a closed annular revolved tire along the X axle with open center hole for spokes."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    hw = width * 0.5
    sh = min(0.032, (outer_r - inner_r) * 0.32)
    sw = min(0.032, width * 0.14)
    profile = [
        (-hw + sw, inner_r),
        (-hw,      inner_r + sh * 0.7),
        (-hw,      outer_r - sh),
        (-hw + sw, outer_r),
        ( hw - sw, outer_r),
        ( hw,      outer_r - sh),
        ( hw,      inner_r + sh * 0.7),
        ( hw - sw, inner_r),
    ]
    n_p = len(profile)
    rings = []
    for i in range(segs):
        theta = (i / segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = [
            bm.verts.new((loc[0] + px, loc[1] + pr * ct, loc[2] + pr * st))
            for (px, pr) in profile
        ]
        rings.append(ring)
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
    return obj


def build_wheel(name, loc, radius, width, tire_mat, rim_mat, rotor_mat, caliper_mat, is_left=True):
    """Builds a forged 5-Y twin-spoke performance wheel centered around `loc`."""
    sign_x = 1.0 if is_left else -1.0
    parts = []
    rim_r = radius * 0.72

    # Hollow annular tire so spokes, brake rotor & cyan caliper are cleanly visible
    tire = create_hollow_tire(name + "_Tire", loc, radius, rim_r, width, 32, tire_mat)
    parts.append(tire)

    # Opaque dark inner barrel backing so wheel arch isn't see-through
    barrel = create_cylinder(
        name + "_Barrel",
        (loc[0] - sign_x * width * 0.18, loc[1], loc[2]),
        (0, math.pi * 0.5, 0),
        rim_r * 0.99, width * 0.42, 24, tire_mat
    )
    parts.append(barrel)

    # Outer forged lip torus
    lip = create_torus_obj(
        name + "_Lip",
        (loc[0] + sign_x * width * 0.44, loc[1], loc[2]),
        (0, math.pi * 0.5, 0),
        rim_r * 0.97, 0.024, 24, 8, rim_mat
    )
    parts.append(lip)

    # Brushed steel brake rotor disc + center hat
    rotor = create_cylinder(
        name + "_Rotor",
        (loc[0] + sign_x * width * 0.08, loc[1], loc[2]),
        (0, math.pi * 0.5, 0),
        rim_r * 0.78, 0.036, 22, rotor_mat
    )
    parts.append(rotor)
    rotor_hat = create_cylinder(
        name + "_RotorHat",
        (loc[0] + sign_x * width * 0.14, loc[1], loc[2]),
        (0, math.pi * 0.5, 0),
        rim_r * 0.36, 0.055, 16, tire_mat
    )
    parts.append(rotor_hat)

    # Center lock nut cap + lug bolts ring
    hubcap = create_cylinder(
        name + "_HubCap",
        (loc[0] + sign_x * width * 0.28, loc[1], loc[2]),
        (0, math.pi * 0.5, 0),
        rim_r * 0.22, width * 0.16, 14, rim_mat, bevel=0.008
    )
    parts.append(hubcap)
    for k in range(5):
        la = (k / 5.0) * math.tau
        lug = create_cylinder(
            f"{name}_Lug_{k}",
            (loc[0] + sign_x * width * 0.34, loc[1] + math.cos(la) * rim_r * 0.14, loc[2] + math.sin(la) * rim_r * 0.14),
            (0, math.pi * 0.5, 0),
            0.011, 0.024, 6, rotor_mat
        )
        parts.append(lug)

    # 5-Y Twin Forged Spokes (concave dish angle from hub out to forged lip)
    for k in range(5):
        base_a = (k / 5.0) * math.tau
        for off_a in (-0.17, 0.17):
            a = base_a + off_a
            cy = loc[1] + math.cos(a) * rim_r * 0.50
            cz = loc[2] + math.sin(a) * rim_r * 0.50
            sp = create_box(
                f"{name}_Spoke_{k}_{off_a:+.2f}",
                (width * 0.11, rim_r * 0.80, rim_r * 0.10),
                (loc[0] + sign_x * width * 0.34, cy, cz),
                rot=(a + off_a * 0.32, sign_x * (-0.16 if math.cos(a) >= 0 else 0.16), 0),
                mat=rim_mat,
                bevel=0.006,
                bevel_segs=1,
            )
            parts.append(sp)

    # Electric Cyan Brake Caliper (clearly visible between twin spokes)
    cal = create_box(
        name + "_Caliper",
        (width * 0.22, rim_r * 0.32, rim_r * 0.54),
        (loc[0] + sign_x * width * 0.16, loc[1] + rim_r * 0.40, loc[2] + rim_r * 0.12),
        rot=(0.18, 0, 0),
        mat=caliper_mat,
        bevel=0.014,
        bevel_segs=1,
    )
    parts.append(cal)

    return join_list(parts, name, origin_loc=loc)


def build_seoul_hyper_ev():
    clear_scene()

    # Standard PBR materials calibrated to physical albedo floors (>= sRGB 30) & restrained non-clipping LEDs
    paint_mat = make_pbr_mat("CarPaint", (0.045, 0.27, 0.58), metallic=0.80, roughness=0.13, coat=1.0, coat_rough=0.035)
    glass_mat = make_pbr_mat("CarGlass", (0.045, 0.075, 0.125), metallic=0.14, roughness=0.035, coat=1.0, coat_rough=0.02, alpha=0.46)
    carbon_mat = make_pbr_mat("CarbonTrim", (0.055, 0.060, 0.072), metallic=0.38, roughness=0.28, coat=0.72, coat_rough=0.08)
    head_mat = make_pbr_mat("LEDHeadlight", (0.94, 0.98, 1.0), metallic=0.08, roughness=0.06, emission=(0.86, 0.94, 1.0), emit_str=2.35)
    tail_mat = make_pbr_mat("LEDTaillight", (0.88, 0.05, 0.07), metallic=0.12, roughness=0.08, emission=(0.98, 0.09, 0.10), emit_str=2.65)
    cyan_led = make_pbr_mat("LEDAccentCyan", (0.10, 0.72, 0.88), metallic=0.12, roughness=0.14, emission=(0.14, 0.76, 0.94), emit_str=1.65)
    rim_mat = make_pbr_mat("WheelRim", (0.66, 0.70, 0.76), metallic=0.92, roughness=0.22, coat=0.35)
    rotor_mat = make_pbr_mat("BrakeRotor", (0.34, 0.36, 0.40), metallic=0.88, roughness=0.34)
    caliper_mat = make_pbr_mat("BrakeCaliper", (0.06, 0.68, 0.92), metallic=0.38, roughness=0.22, coat=0.90)
    tire_mat = make_pbr_mat("CarTire", (0.058, 0.062, 0.070), metallic=0.02, roughness=0.86)
    cabin_mat = make_pbr_mat("CabinInterior", (0.075, 0.082, 0.096), metallic=0.08, roughness=0.68)
    seat_trim_mat = make_pbr_mat("CabinSeatAccent", (0.08, 0.50, 0.74), metallic=0.18, roughness=0.46)
    plate_mat = make_pbr_mat("EVPlate", (0.70, 0.80, 0.90), metallic=0.12, roughness=0.36)

    chassis_parts = []

    # 1. Main Sculpted Lower Tub & Haunches (4.78m length: -2.39 front to +2.39 rear)
    # Station: (y, wb, wm, wbt, wr, zb, zm, zbt, zr)
    lower_stations = [
        (-2.36, 0.66, 0.76, 0.68, 0.44, 0.16, 0.31, 0.49, 0.53),
        (-2.12, 0.84, 0.94, 0.86, 0.58, 0.15, 0.35, 0.62, 0.68),
        (-1.68, 0.94, 1.01, 0.95, 0.66, 0.15, 0.44, 0.77, 0.82),
        (-1.26, 0.96, 1.01, 0.95, 0.68, 0.16, 0.48, 0.80, 0.84),
        (-0.80, 0.91, 0.96, 0.90, 0.72, 0.15, 0.46, 0.76, 0.80),
        (0.00,  0.90, 0.97, 0.91, 0.74, 0.15, 0.45, 0.77, 0.81),
        (0.84,  0.93, 1.01, 0.95, 0.72, 0.15, 0.47, 0.81, 0.85),
        (1.42,  0.97, 1.02, 0.97, 0.69, 0.16, 0.51, 0.85, 0.89),
        (1.96,  0.92, 0.98, 0.91, 0.62, 0.20, 0.52, 0.82, 0.86),
        (2.34,  0.76, 0.83, 0.74, 0.50, 0.28, 0.52, 0.75, 0.79),
    ]
    chassis_parts.append(create_lofted_shell("LowerBody", lower_stations, paint_mat, subsurf_levels=2))

    # 2. Fastback Glass Canopy & Panoramic Roof Arch (translucent so cockpit & 3D driver show through!)
    canopy_stations = [
        (-1.12, 0.72, 0.73, 0.69, 0.58, 0.72, 0.76, 0.79, 0.80),
        (-0.62, 0.76, 0.74, 0.68, 0.54, 0.72, 0.88, 1.05, 1.15),
        (-0.08, 0.77, 0.74, 0.67, 0.53, 0.72, 0.92, 1.12, 1.24),
        (0.56,  0.75, 0.71, 0.64, 0.50, 0.73, 0.90, 1.08, 1.19),
        (1.22,  0.69, 0.65, 0.58, 0.44, 0.76, 0.86, 0.96, 1.01),
        (1.74,  0.58, 0.55, 0.48, 0.36, 0.78, 0.82, 0.86, 0.88),
    ]
    chassis_parts.append(create_lofted_shell("GlassCanopy", canopy_stations, glass_mat, subsurf_levels=2))

    # Sculpted Painted Roof Spine + A/C Pillars framing glass canopy
    for sx in (-1, 1):
        pillar_pts = [
            (sx * 0.69, -0.98, 0.77),
            (sx * 0.55, -0.42, 1.16),
            (sx * 0.52,  0.12, 1.24),
            (sx * 0.48,  0.76, 1.15),
            (sx * 0.56,  1.48, 0.92),
        ]
        for i in range(len(pillar_pts) - 1):
            p0, p1 = Vector(pillar_pts[i]), Vector(pillar_pts[i + 1])
            mid = (p0 + p1) * 0.5
            dv = p1 - p0
            quat = Vector((0, 1, 0)).rotation_difference(dv.normalized())
            bar = create_box(
                f"RoofRail_{sx}_{i}", (0.075, dv.length + 0.05, 0.048),
                mid, rot=quat.to_euler(), mat=carbon_mat, bevel=0.012, bevel_segs=1
            )
            chassis_parts.append(bar)
    roof_panel = create_box("RoofCenterPanel", (0.96, 0.94, 0.036), (0.0, 0.16, 1.235), mat=carbon_mat, bevel=0.016)
    chassis_parts.append(roof_panel)

    # 3. Sculpted Flush-Tapered Front Aero Lip, Grille Blades & Side Character Sculpting
    # (Replaces protruding boxy plank with flush integrated supercar chin lip + aero air curtains)
    chassis_parts.append(create_box("FrontSplitterCenter", (1.28, 0.24, 0.034), (0.0, -2.26, 0.145), mat=carbon_mat, bevel=0.014))
    chassis_parts.append(create_box("LowerGrilleCavity", (1.16, 0.08, 0.15), (0.0, -2.28, 0.26), mat=carbon_mat, bevel=0.012))
    for sx in (-1, 1):
        chassis_parts.append(create_box(f"FrontLipWing_{sx}", (0.34, 0.22, 0.032), (sx * 0.66, -2.18, 0.148), rot=(0, 0, sx * -0.26), mat=carbon_mat, bevel=0.012))
        chassis_parts.append(create_box(f"SplitterEnd_{sx}", (0.032, 0.18, 0.082), (sx * 0.78, -2.14, 0.185), rot=(0, 0, sx * -0.18), mat=carbon_mat, bevel=0.008))
        chassis_parts.append(create_box(f"HoodBlade_{sx}", (0.075, 1.02, 0.026), (sx * 0.44, -1.56, 0.745), rot=(0.18, 0, sx * 0.08), mat=carbon_mat, bevel=0.008))
        # Side intake skirts + flush door character crease & recessed aero handle
        chassis_parts.append(create_box(f"SideSkirt_{sx}", (0.12, 1.96, 0.068), (sx * 0.95, 0.0, 0.17), mat=carbon_mat, bevel=0.015))
        chassis_parts.append(create_box(f"SideCyanStrip_{sx}", (0.020, 1.56, 0.016), (sx * 1.012, 0.0, 0.215), mat=cyan_led, bevel=0.004))
        chassis_parts.append(create_box(f"SideAeroVent_{sx}", (0.045, 0.34, 0.22), (sx * 0.96, -0.78, 0.48), rot=(0, 0, sx * -0.06), mat=carbon_mat, bevel=0.012))
        chassis_parts.append(create_box(f"DoorHandle_{sx}", (0.024, 0.17, 0.032), (sx * 0.965, 0.22, 0.67), mat=carbon_mat, bevel=0.008))
        # Wide sculpted upper semi-circular fender arch flares tightly hugging each wheel well
        for wy in (-1.42, 1.38):
            arch = create_wheel_arch(
                f"FenderFlare_{sx}_{wy:.1f}",
                sx * 0.96, wy, 0.365,
                0.395, 0.045, 16, 8, carbon_mat
            )
            chassis_parts.append(arch)
        # Sleek aero wing mirrors
        stalk = create_box(f"MirrorStalk_{sx}", (0.17, 0.055, 0.032), (sx * 0.94, -0.78, 0.80), rot=(0, 0, sx * -0.18), mat=carbon_mat, bevel=0.006)
        cap = create_box(f"MirrorCap_{sx}", (0.19, 0.145, 0.072), (sx * 1.04, -0.75, 0.84), rot=(0, 0, sx * -0.22), mat=paint_mat, bevel=0.022)
        chassis_parts.extend([stalk, cap])

    # 4. Recessed Smoked Optical Headlights (Flush with Tapered Nose Silhouette + Dual Projectors)
    for sx in (-1, 1):
        chassis_parts.append(create_box(f"HeadHousing_{sx}", (0.34, 0.09, 0.068), (sx * 0.50, -2.18, 0.545), rot=(0.14, sx * 0.12, sx * -0.28), mat=carbon_mat, bevel=0.014))
        chassis_parts.append(create_box(f"HeadLensCover_{sx}", (0.32, 0.020, 0.058), (sx * 0.505, -2.225, 0.550), rot=(0.14, sx * 0.12, sx * -0.28), mat=glass_mat, bevel=0.008))
        for p in range(2):
            px = sx * (0.42 + p * 0.13)
            py = -2.235 + p * 0.048
            chassis_parts.append(create_cylinder(f"HeadProjector_{sx}_{p}", (px, py, 0.552), (math.pi * 0.5, 0, sx * -0.28), 0.024, 0.042, 12, head_mat))
        # Crisp slim upper eyebrow DRL blade tucked flush into nose recess
        chassis_parts.append(create_box(f"HeadDRL_{sx}", (0.30, 0.024, 0.014), (sx * 0.49, -2.228, 0.578), rot=(0.12, sx * 0.10, sx * -0.28), mat=head_mat, bevel=0.004))
        # Lower aero intake fins
        chassis_parts.append(create_box(f"FrontIntake_{sx}", (0.36, 0.08, 0.13), (sx * 0.52, -2.20, 0.255), rot=(0, 0, sx * -0.18), mat=carbon_mat, bevel=0.01))
    # Subtle slim nose accent DRL (restrained width & emission so nose looks athletic, not toy-like)
    chassis_parts.append(create_box("FrontDRLBar", (0.62, 0.032, 0.016), (0.0, -2.345, 0.518), mat=cyan_led, bevel=0.005))

    # Full-width Rear Taillight Blade + Center Brake Bar
    chassis_parts.append(create_box("RearLightHousing", (1.72, 0.12, 0.105), (0.0, 2.33, 0.72), mat=carbon_mat, bevel=0.015))
    chassis_parts.append(create_box("RearTaillightBar", (1.64, 0.06, 0.052), (0.0, 2.37, 0.725), mat=tail_mat, bevel=0.010))
    for sx in (-1, 1):
        chassis_parts.append(create_box(f"RearPixelSlash_{sx}", (0.36, 0.07, 0.088), (sx * 0.64, 2.365, 0.725), rot=(0, 0, sx * 0.12), mat=tail_mat, bevel=0.01))

    # 5. Swan-Neck Active Aero Rear Wing & Multi-Fin Diffuser
    wing_main = create_extruded_profile(
        "RearWingAirfoil",
        [(2.02, 1.07), (2.34, 1.12), (2.42, 1.15), (2.32, 1.06), (2.06, 1.03)],
        0.92, carbon_mat, bevel=0.010
    )
    chassis_parts.append(wing_main)
    for sx in (-1, 1):
        # Swan-neck uprights
        chassis_parts.append(create_box(f"WingPylon_{sx}", (0.042, 0.24, 0.34), (sx * 0.42, 2.08, 0.94), rot=(-0.24, 0, 0), mat=carbon_mat, bevel=0.008))
        # Wing endplates with cyan accent edge
        chassis_parts.append(create_box(f"WingEndplate_{sx}", (0.032, 0.48, 0.24), (sx * 0.935, 2.22, 1.10), rot=(-0.10, 0, 0), mat=carbon_mat, bevel=0.008))
        chassis_parts.append(create_box(f"WingCyanEdge_{sx}", (0.038, 0.38, 0.024), (sx * 0.942, 2.23, 1.00), mat=cyan_led, bevel=0.004))

    # Aggressive Rear Diffuser & 6 Vertical Aero Fins
    chassis_parts.append(create_box("RearDiffuserBase", (1.46, 0.36, 0.20), (0.0, 2.20, 0.29), rot=(-0.22, 0, 0), mat=carbon_mat, bevel=0.014))
    for fx in (-0.60, -0.36, -0.12, 0.12, 0.36, 0.60):
        chassis_parts.append(create_box(f"DiffuserFin_{fx:.2f}", (0.026, 0.34, 0.22), (fx, 2.29, 0.27), rot=(-0.25, 0, 0), mat=carbon_mat, bevel=0.006))

    # Unbranded EV License Plates (front & rear)
    chassis_parts.append(create_box("FrontPlate", (0.48, 0.025, 0.11), (0.0, -2.37, 0.27), mat=plate_mat, bevel=0.005))
    chassis_parts.append(create_box("RearPlate", (0.50, 0.025, 0.115), (0.0, 2.365, 0.49), mat=plate_mat, bevel=0.005))

    # 6. Cockpit Interior (clearly visible through GlassCanopy!)
    chassis_parts.append(create_box("CabinFloor", (1.36, 1.95, 0.08), (0.0, 0.08, 0.26), mat=cabin_mat, bevel=0.01))
    chassis_parts.append(create_box("DashboardCowl", (1.38, 0.42, 0.24), (0.0, -0.68, 0.66), rot=(0.12, 0, 0), mat=cabin_mat, bevel=0.03))
    chassis_parts.append(create_box("DashDisplay", (0.58, 0.04, 0.13), (0.16, -0.52, 0.72), rot=(-0.22, 0, 0), mat=cyan_led, bevel=0.006))
    chassis_parts.append(create_box("CenterConsole", (0.24, 1.48, 0.28), (0.0, -0.02, 0.42), mat=cabin_mat, bevel=0.025))

    # Dual Racing Bucket Seats (bolstered headrests & cushions)
    for sx in (-1, 1):
        seat_x = sx * 0.37
        chassis_parts.append(create_box(f"SeatBase_{sx}", (0.44, 0.48, 0.10), (seat_x, 0.14, 0.36), rot=(-0.08, 0, 0), mat=cabin_mat, bevel=0.02))
        chassis_parts.append(create_box(f"SeatBack_{sx}", (0.42, 0.11, 0.62), (seat_x, 0.34, 0.66), rot=(-0.24, 0, 0), mat=cabin_mat, bevel=0.02))
        chassis_parts.append(create_box(f"SeatBolsterL_{sx}", (0.08, 0.22, 0.48), (seat_x - 0.19, 0.26, 0.58), rot=(-0.24, 0, 0), mat=seat_trim_mat, bevel=0.015))
        chassis_parts.append(create_box(f"SeatBolsterR_{sx}", (0.08, 0.22, 0.48), (seat_x + 0.19, 0.26, 0.58), rot=(-0.24, 0, 0), mat=seat_trim_mat, bevel=0.015))
        chassis_parts.append(create_box(f"Headrest_{sx}", (0.22, 0.10, 0.18), (seat_x, 0.42, 0.99), rot=(-0.15, 0, 0), mat=cabin_mat, bevel=0.02))

    # LHD D-Cut Racing Steering Wheel (Blender +X -> Three.js +X = car's LEFT driver side!)
    sw_loc = (0.37, -0.36, 0.68)
    chassis_parts.append(create_cylinder("SteeringCol", (0.37, -0.49, 0.65), (1.32, 0, 0), 0.036, 0.26, 10, carbon_mat))
    chassis_parts.append(create_torus_obj("SteeringWheel", sw_loc, (1.32, 0, 0), 0.155, 0.022, 18, 8, carbon_mat))
    chassis_parts.append(create_box("SteeringHub", (0.14, 0.04, 0.06), sw_loc, rot=(1.32, 0, 0), mat=seat_trim_mat, bevel=0.008))

    # Join chassis
    chassis = join_list(chassis_parts, "CarChassis", origin_loc=(0.0, 0.0, 0.0))

    # 7. Four Independent Forged Wheel Pivots (grounded at Z = 0 -> hub Z = wheel_r = 0.355)
    wheel_r = 0.355
    wheel_w = 0.275
    wheel_specs = [
        ("Wheel_FL", ( 0.90, -1.42, wheel_r), True),
        ("Wheel_FR", (-0.90, -1.42, wheel_r), False),
        ("Wheel_RL", ( 0.91,  1.38, wheel_r), True),
        ("Wheel_RR", (-0.91,  1.38, wheel_r), False),
    ]
    wheel_objs = []
    for wname, wloc, is_left in wheel_specs:
        w = build_wheel(wname, wloc, wheel_r, wheel_w, tire_mat, rim_mat, rotor_mat, caliper_mat, is_left=is_left)
        wheel_objs.append(w)

    # Smart decimate Hero only if over budget (target 16k-26k tris total!)
    chassis_tris = get_tris(chassis)
    if chassis_tris > 22000:
        decimate_obj(chassis, 20000)

    # Keep ground clearance realistic: lift chassis bottom slightly above tire contact patch if needed
    # (Already zb >= 0.135 on LowerBody/FrontSplitter!)

    # Normalize exact grounded minZ = 0 across ALL world-space vertices
    all_objs = [chassis] + wheel_objs
    bpy.context.view_layer.update()
    min_z = min((o.matrix_world @ v.co).z for o in all_objs for v in o.data.vertices)
    if abs(min_z) > 0.0005:
        for o in all_objs:
            o.location.z -= min_z
        bpy.context.view_layer.update()

    pts = [o.matrix_world @ v.co for o in all_objs for v in o.data.vertices]
    car_w = max(p.x for p in pts) - min(p.x for p in pts)
    car_l = max(p.y for p in pts) - min(p.y for p in pts)
    car_h = max(p.z for p in pts) - min(p.z for p in pts)
    hero_tris = sum(get_tris(o) for o in all_objs)

    out_hero = os.path.join(OUT_DIR, "seoul-ev.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_hero,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    hero_kb = os.path.getsize(out_hero) / 1024.0
    print(f"[HERO-EV] seoul-ev.glb: {hero_tris} tris | wheels={len(wheel_objs)} | dim=({car_w:.2f}x{car_l:.2f}x{car_h:.2f}) | minZ={min(p.z for p in pts):.3f} | {hero_kb:.1f} KB")

    # 8. Build Ultra-Lean AI Traffic LOD (~3,400 tris, 5 clean materials, <200 KB)
    lod = join_list(all_objs, "LOD_seoul-ev", origin_loc=(0.0, 0.0, 0.0))
    keep_names = {"CarPaint", "CarGlass", "LEDHeadlight", "LEDTaillight"}
    lod_trim = make_pbr_mat("LODTrim", (0.07, 0.08, 0.095), metallic=0.38, roughness=0.44, coat=0.3)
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

    decimate_obj(lod, 3400)
    out_lod = os.path.join(OUT_DIR, "lod_seoul-ev.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_lod,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    lod_kb = os.path.getsize(out_lod) / 1024.0
    print(f"[LOD-EV]  lod_seoul-ev.glb: {get_tris(lod)} tris | mats={len(lod.data.materials)} | {lod_kb:.1f} KB")


if __name__ == "__main__":
    build_seoul_hyper_ev()
