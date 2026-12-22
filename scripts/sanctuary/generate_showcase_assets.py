#!/usr/bin/env python3
"""
Clean-Room Blender 5.3.0 Procedural Showcase Asset Generator for AI Weekly Seoul 3D.

Generates 3 lightweight, grounded (minY = 0 in glTF Y-up), UV-mapped, multi-material
PBR .glb assets with embedded procedural WebP textures (zero external texture URLs):
  1. site/public/models/showcase/seoul_gp_gate.glb        (Seoul GP Gantry Arch, ~15m clear span)
  2. site/public/models/showcase/turbo_boost_pad.glb      (Kinetic Turbo Boost Pad, <= 0.14m tall)
  3. site/public/models/showcase/seoul_trophy_beacon.glb  (Finish-Line Podium & Seoul Trophy Spire)

Usage:
  /opt/homebrew/bin/blender --background --python scripts/sanctuary/generate_showcase_assets.py
"""
import bpy
import bmesh
import json
import math
import os
import struct
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "site", "public", "models", "showcase")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_procedural_image(name, size, pixel_fn):
    """Create a packed procedural RGBA image in memory for embedded WebP export."""
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    pixels = [0.0] * (size * size * 4)
    for y in range(size):
        v = y / float(size)
        row_off = y * size * 4
        for x in range(size):
            u = x / float(size)
            r, g, b = pixel_fn(u, v)
            idx = row_off + x * 4
            pixels[idx] = max(0.0, min(1.0, r))
            pixels[idx + 1] = max(0.0, min(1.0, g))
            pixels[idx + 2] = max(0.0, min(1.0, b))
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def make_brushed_titanium_tex():
    def fn(u, v):
        # Horizontal anisotropic brushed grain + subtle panel seam grid
        streak = (
            0.032 * math.sin(v * 180.0 + math.sin(u * 14.0) * 1.4)
            + 0.018 * math.sin(v * 410.0 + u * 6.0)
            + 0.012 * math.cos(u * 25.13)
        )
        seam = 0.0
        if abs((u % 0.5) - 0.25) > 0.242 or abs((v % 0.5) - 0.25) > 0.242:
            seam = -0.045
        base = 0.145 + streak + seam
        return (base * 0.94, base * 0.98, base * 1.08)

    return make_procedural_image("Tex_BrushedTitanium", 256, fn)


def make_carbon_weave_tex():
    def fn(u, v):
        # Crisp diagonal carbon-fiber twill pattern for boost pad deck
        gx = u * 32.0
        gy = v * 32.0
        cell_x = int(math.floor(gx))
        cell_y = int(math.floor(gy))
        fx = gx - cell_x
        fy = gy - cell_y
        diag = ((cell_x + cell_y) % 2) == 0
        weave = 0.035 * math.sin((fx if diag else fy) * math.pi)
        micro = 0.010 * math.cos((u + v) * 90.0)
        base = 0.075 + weave + micro
        return (base * 0.90, base * 0.96, base * 1.06)

    return make_procedural_image("Tex_CarbonWeave", 256, fn)


def make_basalt_marble_tex():
    def fn(u, v):
        # Dark Seoul basalt stone with subtle mineral veins
        warp = math.sin(u * 6.283 + math.cos(v * 12.566) * 0.9)
        vein = math.pow(max(0.0, 1.0 - abs(math.sin((u * 2.0 + v * 3.0 + warp * 0.35) * math.pi))), 10.0)
        grain = 0.014 * math.sin(u * 130.0) * math.cos(v * 130.0)
        base = 0.095 + grain + vein * 0.085
        return (base * 0.95, base * 0.98, base * 1.04)

    return make_procedural_image("Tex_BasaltMarble", 256, fn)


def make_pbr_mat(name, base_color=(0.5, 0.5, 0.5), metallic=0.5, roughness=0.35,
                 coat=0.0, emission=None, emit_str=0.0, tex_image=None):
    mat = bpy.data.materials.new(name=name)
    if getattr(mat, "node_tree", None) is None:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08

    if tex_image is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = tex_image
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)

    if emission is not None and emit_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_str

    return mat


def apply_box_uvs(bm, uv_scale=0.45):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            elif ay >= ax and ay >= az:
                u, v = co.x * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.y * uv_scale
            loop[uv_layer].uv = (u, v)


def finalize_bmesh_object(name, bm, mats, smooth_mat_indices=None, uv_scale=0.45):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    apply_box_uvs(bm, uv_scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)

    smooth_set = set(smooth_mat_indices or [])
    for poly in obj.data.polygons:
        poly.use_smooth = poly.material_index in smooth_set

    obj.data.validate(verbose=False)
    obj.data.update()
    return obj


def add_prism_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rot_euler=None, bevel_x=0.0, bevel_y=0.0):
    """Add an optionally chamfered/rotated rectangular prism centered at (cx, cy, cz)."""
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
        if bevel_x > 0.0 and v.co.z > 0.0:
            v.co.x *= (1.0 - bevel_x)
        if bevel_y > 0.0 and v.co.z > 0.0:
            v.co.y *= (1.0 - bevel_y)
    if rot_euler is not None:
        rmat = Matrix.Rotation(rot_euler[2], 3, "Z") @ Matrix.Rotation(rot_euler[1], 3, "Y") @ Matrix.Rotation(rot_euler[0], 3, "X")
        for v in verts:
            v.co = rmat @ v.co
    for v in verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += cz
    vset = set(verts)
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx
    return verts


def add_beam_between(bm, p0, p1, width_x, depth_y, mat_idx=0):
    """Add a structural strut connecting 3D points p0 and p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    delta = v1 - v0
    length = delta.length
    if length < 1e-4:
        return
    mid = (v0 + v1) * 0.5
    z_axis = delta.normalized()
    up_ref = Vector((0.0, 1.0, 0.0)) if abs(z_axis.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    x_axis = up_ref.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    rot = Matrix((x_axis, y_axis, z_axis)).transposed()

    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    for v in verts:
        v.co.x *= width_x
        v.co.y *= depth_y
        v.co.z *= length
        v.co = (rot @ v.co) + mid
    vset = set(verts)
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx


def add_flat_strip_between(bm, x0, y0, x1, y1, z0, z1, strip_width, mat_idx=0):
    """Add a strictly horizontal rectangular strip in XY between (x0,y0) and (x1,y1) over [z0, z1]."""
    dx = x1 - x0
    dy = y1 - y0
    length = math.hypot(dx, dy)
    if length < 1e-4:
        return
    ux, uy = dx / length, dy / length
    nx, ny = -uy * (strip_width * 0.5), ux * (strip_width * 0.5)
    pts_bot = [
        (x0 - nx, y0 - ny, z0),
        (x0 + nx, y0 + ny, z0),
        (x1 + nx, y1 + ny, z0),
        (x1 - nx, y1 - ny, z0),
    ]
    pts_top = [
        (x0 - nx, y0 - ny, z1),
        (x0 + nx, y0 + ny, z1),
        (x1 + nx, y1 + ny, z1),
        (x1 - nx, y1 - ny, z1),
    ]
    vb = [bm.verts.new(Vector(p)) for p in pts_bot]
    vt = [bm.verts.new(Vector(p)) for p in pts_top]
    faces = [
        (vb[3], vb[2], vb[1], vb[0]),
        (vt[0], vt[1], vt[2], vt[3]),
        (vb[0], vb[1], vt[1], vt[0]),
        (vb[1], vb[2], vt[2], vt[1]),
        (vb[2], vb[3], vt[3], vt[2]),
        (vb[3], vb[0], vt[0], vt[3]),
    ]
    for fv in faces:
        f = bm.faces.new(fv)
        f.material_index = mat_idx


def add_octa_prism(bm, cx, cy, z0, z1, r0, r1, segs=8, mat_idx=0):
    """Add a tapered n-sided cylinder/frustum between z0 and z1."""
    res = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=max(0.005, z1 - z0),
    )
    verts = res["verts"]
    zc = (z0 + z1) * 0.5
    for v in verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += zc
    vset = set(verts)
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx


def add_ring_torus(bm, center, major_r, minor_r, maj_segs=24, min_segs=6, rot_euler=(0.0, 0.0, 0.0), mat_idx=0):
    """Create a lightweight faceted/smooth torus ring in bmesh."""
    rmat = Matrix.Rotation(rot_euler[2], 3, "Z") @ Matrix.Rotation(rot_euler[1], 3, "Y") @ Matrix.Rotation(rot_euler[0], 3, "X")
    c = Vector(center)
    rings = []
    for i in range(maj_segs):
        theta = (2.0 * math.pi * i) / maj_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = (2.0 * math.pi * j) / min_segs
            cp, sp = math.cos(phi), math.sin(phi)
            local = Vector((
                (major_r + minor_r * cp) * ct,
                (major_r + minor_r * cp) * st,
                minor_r * sp,
            ))
            ring.append(bm.verts.new((rmat @ local) + c))
        rings.append(ring)

    for i in range(maj_segs):
        r_a = rings[i]
        r_b = rings[(i + 1) % maj_segs]
        for j in range(min_segs):
            jn = (j + 1) % min_segs
            f = bm.faces.new((r_a[j], r_b[j], r_b[jn], r_a[jn]))
            f.material_index = mat_idx


def ground_and_center(obj, center_x=True, center_y=True):
    """Shift mesh vertices directly so minZ = 0.0 (which becomes minY = 0 in glTF Y-up)."""
    me = obj.data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    dx = -0.5 * (min(xs) + max(xs)) if center_x else 0.0
    dy = -0.5 * (min(ys) + max(ys)) if center_y else 0.0
    dz = -min(zs)
    for v in me.vertices:
        v.co.x += dx
        v.co.y += dy
        v.co.z += dz
    me.update()


def export_glb(obj, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=78,
    )


# ---------------------------------------------------------------------------
# 1. SEOUL GP GATE (seoul_gp_gate.glb)
# ---------------------------------------------------------------------------
def build_seoul_gp_gate():
    clear_scene()
    tex_ti = make_brushed_titanium_tex()

    # Material slots: 0=Titanium, 1=BrassTerracotta, 2=LEDHousing, 3=CyanGlow, 4=GoldGlow
    m_ti = make_pbr_mat("GP_Titanium", metallic=0.86, roughness=0.30, coat=0.15, tex_image=tex_ti)
    m_brass = make_pbr_mat("GP_WeeklyBrass", base_color=(0.76, 0.38, 0.20), metallic=0.82, roughness=0.26, coat=0.25)
    m_led = make_pbr_mat("GP_LEDMatrix", base_color=(0.04, 0.05, 0.07), metallic=0.25, roughness=0.56)
    m_cyan = make_pbr_mat("GP_CyanStrip", base_color=(0.08, 0.92, 1.0), metallic=0.05, roughness=0.12,
                          emission=(0.08, 0.94, 1.0), emit_str=3.6)
    m_gold = make_pbr_mat("GP_GoldAccent", base_color=(1.0, 0.76, 0.24), metallic=0.10, roughness=0.14,
                          emission=(1.0, 0.76, 0.22), emit_str=3.1)
    mats = [m_ti, m_brass, m_led, m_cyan, m_gold]

    bm = bmesh.new()

    # Clear span between inner legs = 14.6m (x = +/-7.30m)
    # Pillar centers at x = +/-7.85m, outer width ~16.6m, overall height = 6.85m
    for side in (-1.0, 1.0):
        px = side * 7.85
        inner_x = side * 7.36
        outer_x = side * 8.32

        # Grounded stepped base pad (z = 0.00 .. 0.38m)
        add_prism_box(bm, px, 0.0, 0.10, 1.48, 1.75, 0.20, mat_idx=0, bevel_x=0.06, bevel_y=0.06)
        add_prism_box(bm, px, 0.0, 0.28, 1.24, 1.46, 0.16, mat_idx=1, bevel_x=0.05, bevel_y=0.05)

        # Twin titanium vertical columns per side (front & rear truss chords)
        for fy in (-0.42, 0.42):
            add_beam_between(bm, (inner_x, fy, 0.34), (inner_x - side * 0.22, fy, 5.68), 0.24, 0.26, mat_idx=0)
            add_beam_between(bm, (outer_x, fy, 0.34), (outer_x - side * 0.32, fy, 5.88), 0.22, 0.26, mat_idx=0)

        # Diagonal truss X/Z braces between inner and outer columns
        brace_z = [0.60, 1.85, 3.15, 4.45, 5.55]
        for i in range(len(brace_z) - 1):
            z_a, z_b = brace_z[i], brace_z[i + 1]
            t_a = (z_a - 0.34) / 5.34
            t_b = (z_b - 0.34) / 5.34
            ix_a = inner_x - side * 0.22 * t_a
            ox_b = outer_x - side * 0.32 * t_b
            for fy in (-0.42, 0.42):
                add_beam_between(bm, (ix_a, fy, z_a), (ox_b, fy, z_b), 0.10, 0.11, mat_idx=0)
            # Side-to-side cross tie at each node
            add_beam_between(bm, (ix_a, -0.42, z_a), (ix_a, 0.42, z_a), 0.11, 0.11, mat_idx=1)

        # Brass/terracotta architectural shoulder gusset
        add_beam_between(bm, (inner_x - side * 0.22, 0.0, 4.85), (inner_x - side * 1.45, 0.0, 5.72), 0.22, 0.96, mat_idx=1)

        # Vertical inner glowing cyan guide strip (z = 0.55 .. 5.20m)
        add_beam_between(bm, (inner_x - side * 0.14, 0.0, 0.58), (inner_x - side * 0.32, 0.0, 5.20), 0.08, 0.30, mat_idx=3)
        # Warm gold vertical edge accent
        add_prism_box(bm, outer_x - side * 0.16, 0.0, 3.10, 0.08, 0.24, 4.20, mat_idx=4,
                      rot_euler=(0.0, -side * 0.055, 0.0))

    # Overhead gantry main bridge chords (clear soffit >= 5.60m!)
    add_prism_box(bm, 0.0, 0.0, 5.72, 16.00, 1.24, 0.22, mat_idx=0)   # Lower structural deck
    add_prism_box(bm, 0.0, 0.0, 6.52, 16.10, 1.18, 0.20, mat_idx=0)   # Upper roof chord
    add_prism_box(bm, 0.0, 0.0, 6.66, 15.60, 0.92, 0.10, mat_idx=1)   # Brass/terracotta roof trim cap

    # Central LED chevron display housing (front & back faces at y = +/-0.58m)
    add_prism_box(bm, 0.0, 0.0, 6.12, 14.60, 1.04, 0.64, mat_idx=2)
    # Framing brass bezels left & right of LED screen
    for sx_b in (-7.35, 7.35):
        add_prism_box(bm, sx_b, 0.0, 6.12, 0.42, 1.18, 0.72, mat_idx=1)

    # Overhead glowing cyan & gold LED chevron array on both front (-Y) & back (+Y) fascias
    for face_y in (-0.54, 0.54):
        # Continuous cyan horizontal top/bottom header light bars
        add_prism_box(bm, 0.0, face_y, 6.40, 14.20, 0.06, 0.06, mat_idx=3)
        add_prism_box(bm, 0.0, face_y, 5.84, 14.20, 0.06, 0.06, mat_idx=4)

        # 6 directional LED chevrons (3 left pointing inward, 3 right pointing inward)
        for idx, cx in enumerate((-5.2, -3.6, -2.0, 2.0, 3.6, 5.2)):
            sign = -1.0 if cx < 0 else 1.0
            mat_i = 3 if (idx % 2 == 0) else 4
            # Upper & lower chevron arms forming crisp > / <
            add_beam_between(bm, (cx - sign * 0.38, face_y, 6.28), (cx + sign * 0.22, face_y, 6.12), 0.10, 0.06, mat_idx=mat_i)
            add_beam_between(bm, (cx + sign * 0.22, face_y, 6.12), (cx - sign * 0.38, face_y, 5.96), 0.10, 0.06, mat_idx=mat_i)

        # Center diamond Seoul GP badge
        add_prism_box(bm, 0.0, face_y, 6.12, 0.36, 0.07, 0.36, mat_idx=3, rot_euler=(0.0, math.radians(45), 0.0))

    # Underside soffit cyan strip light illuminating passing cars
    add_prism_box(bm, 0.0, 0.0, 5.59, 13.80, 0.24, 0.04, mat_idx=3)

    # Top crown crest spire accents at center (z = 6.66 .. 6.85m)
    add_prism_box(bm, 0.0, 0.0, 6.76, 3.80, 0.42, 0.16, mat_idx=1, bevel_x=0.14, bevel_y=0.14)
    add_prism_box(bm, 0.0, 0.0, 6.82, 2.60, 0.16, 0.06, mat_idx=3)

    obj = finalize_bmesh_object("SeoulGPGate", bm, mats, smooth_mat_indices=[], uv_scale=0.35)
    ground_and_center(obj)
    out_path = os.path.join(OUT_DIR, "seoul_gp_gate.glb")
    export_glb(obj, out_path)
    return out_path, obj


# ---------------------------------------------------------------------------
# 2. TURBO BOOST PAD (turbo_boost_pad.glb)
# ---------------------------------------------------------------------------
def build_turbo_boost_pad():
    clear_scene()
    tex_carbon = make_carbon_weave_tex()

    # Material slots: 0=CarbonSteel, 1=BrassTrim, 2=CyanBoost, 3=EmeraldBoost
    m_carbon = make_pbr_mat("Pad_CarbonSteel", metallic=0.78, roughness=0.34, coat=0.20, tex_image=tex_carbon)
    m_brass = make_pbr_mat("Pad_WeeklyBrass", base_color=(0.76, 0.40, 0.20), metallic=0.84, roughness=0.24)
    m_cyan = make_pbr_mat("Pad_CyanGlow", base_color=(0.06, 0.96, 1.0), metallic=0.05, roughness=0.10,
                          emission=(0.06, 0.96, 1.0), emit_str=4.0)
    m_emerald = make_pbr_mat("Pad_EmeraldGlow", base_color=(0.10, 0.98, 0.62), metallic=0.05, roughness=0.12,
                             emission=(0.10, 0.98, 0.62), emit_str=3.5)
    mats = [m_carbon, m_brass, m_cyan, m_emerald]

    bm = bmesh.new()

    # Overall footprint: 4.60m wide (-2.30..+2.30), 7.00m long (-3.50..+3.50), max height <= 0.13m!
    # Main beveled carbon-steel base ramp plate (0.00m .. 0.055m)
    add_prism_box(bm, 0.0, 0.0, 0.0275, 4.46, 7.00, 0.055, mat_idx=0, bevel_x=0.04, bevel_y=0.08)
    # Slightly raised central deck inset (0.050m .. 0.070m)
    add_prism_box(bm, 0.0, 0.0, 0.060, 3.68, 6.10, 0.020, mat_idx=0, bevel_x=0.02, bevel_y=0.03)

    # Front & rear entry threshold brass/terracotta trim bars
    for end_y in (-3.12, 3.12):
        add_prism_box(bm, 0.0, end_y, 0.058, 3.80, 0.18, 0.022, mat_idx=1, bevel_y=0.25)

    # 4 Kinetic glowing chevron strips pointing forward (-Y in Blender = +Z in glTF)
    chevron_ys = (-2.05, -0.70, 0.65, 2.00)
    for idx, cy in enumerate(chevron_ys):
        mat_i = 2 if (idx % 2 == 0) else 3
        # Left & right angled arms of V-chevron
        add_flat_strip_between(bm, -1.42, cy + 0.56, 0.0, cy - 0.54, 0.068, 0.088, 0.28, mat_idx=mat_i)
        add_flat_strip_between(bm, 0.0, cy - 0.54, 1.42, cy + 0.56, 0.068, 0.088, 0.28, mat_idx=mat_i)
        # Subtle secondary inner emerald/cyan micro-chevron tail
        alt_mat = 3 if mat_i == 2 else 2
        add_flat_strip_between(bm, -0.82, cy + 0.66, 0.0, cy - 0.02, 0.068, 0.082, 0.12, mat_idx=alt_mat)
        add_flat_strip_between(bm, 0.0, cy - 0.02, 0.82, cy + 0.66, 0.068, 0.082, 0.12, mat_idx=alt_mat)

    # Side emitter rails & 3 pairs of low-profile aerodynamic emitter fins (max height <= 0.13m!)
    for side in (-1.0, 1.0):
        # Continuous longitudinal side bevel rail (x = +/-2.08m, z = 0.00..0.095m)
        add_prism_box(bm, side * 2.06, 0.0, 0.048, 0.36, 6.50, 0.096, mat_idx=0, bevel_x=0.18, bevel_y=0.05)
        # Continuous inner emerald energy guide strip along rail
        add_prism_box(bm, side * 1.88, 0.0, 0.076, 0.07, 5.95, 0.024, mat_idx=3)

        # 3 angled low-profile emitter fins (top at z = 0.128m <= 0.14m!)
        for fy in (-2.00, 0.0, 2.00):
            add_prism_box(bm, side * 2.15, fy, 0.088, 0.28, 1.26, 0.076, mat_idx=1, bevel_x=0.22, bevel_y=0.25)
            # Glowing cyan slit on top of each side emitter fin
            add_prism_box(bm, side * 2.14, fy, 0.127, 0.10, 0.88, 0.008, mat_idx=2)

    obj = finalize_bmesh_object("TurboBoostPad", bm, mats, smooth_mat_indices=[], uv_scale=0.50)
    ground_and_center(obj)
    out_path = os.path.join(OUT_DIR, "turbo_boost_pad.glb")
    export_glb(obj, out_path)
    return out_path, obj


# ---------------------------------------------------------------------------
# 3. SEOUL TROPHY BEACON (seoul_trophy_beacon.glb)
# ---------------------------------------------------------------------------
def build_seoul_trophy_beacon():
    clear_scene()
    tex_basalt = make_basalt_marble_tex()

    # Material slots: 0=BasaltMarble, 1=BrushedGold, 2=DarkTitanium, 3=CyanBeacon, 4=GoldCoreGlow
    m_basalt = make_pbr_mat("Trophy_BasaltMarble", metallic=0.14, roughness=0.40, coat=0.35, tex_image=tex_basalt)
    m_gold = make_pbr_mat("Trophy_BrushedGold", base_color=(0.94, 0.72, 0.26), metallic=0.90, roughness=0.20, coat=0.30)
    m_ti = make_pbr_mat("Trophy_Titanium", base_color=(0.14, 0.16, 0.20), metallic=0.82, roughness=0.32)
    m_cyan = make_pbr_mat("Trophy_CyanBeacon", base_color=(0.08, 0.95, 1.0), metallic=0.05, roughness=0.10,
                          emission=(0.08, 0.95, 1.0), emit_str=3.8)
    m_gold_glow = make_pbr_mat("Trophy_GoldGlow", base_color=(1.0, 0.80, 0.28), metallic=0.15, roughness=0.14,
                               emission=(1.0, 0.78, 0.24), emit_str=2.6)
    mats = [m_basalt, m_gold, m_ti, m_cyan, m_gold_glow]

    bm = bmesh.new()

    # 3-tier stepped octagonal dark basalt/marble podium (~2.40m base diameter, z = 0.00..0.95m)
    add_octa_prism(bm, 0.0, 0.0, 0.00, 0.34, 1.24, 1.18, segs=8, mat_idx=0)
    add_octa_prism(bm, 0.0, 0.0, 0.34, 0.39, 1.18, 1.14, segs=8, mat_idx=1)  # Brass inlay step
    add_octa_prism(bm, 0.0, 0.0, 0.39, 0.68, 1.04, 0.96, segs=8, mat_idx=0)
    add_octa_prism(bm, 0.0, 0.0, 0.68, 0.72, 0.96, 0.92, segs=8, mat_idx=3)  # Cyan plinth perimeter glow
    add_octa_prism(bm, 0.0, 0.0, 0.72, 0.96, 0.82, 0.74, segs=8, mat_idx=0)

    # Central brass/gold chalice pedestal & tapered geometric Seoul spire (z = 0.96..4.48m)
    add_octa_prism(bm, 0.0, 0.0, 0.96, 1.28, 0.56, 0.34, segs=8, mat_idx=1)
    # Flared trophy chalice cup (z = 1.28..2.18m)
    add_octa_prism(bm, 0.0, 0.0, 1.28, 1.62, 0.24, 0.36, segs=8, mat_idx=1)
    add_octa_prism(bm, 0.0, 0.0, 1.62, 2.18, 0.36, 0.66, segs=8, mat_idx=1)
    # Inner dark titanium cup collar
    add_octa_prism(bm, 0.0, 0.0, 2.18, 2.26, 0.66, 0.58, segs=8, mat_idx=2)

    # 4 structural dark-titanium buttress ribs rising around the trophy cup
    for i in range(4):
        ang = (math.pi * 0.25) + i * (math.pi * 0.5)
        ca, sa = math.cos(ang), math.sin(ang)
        p0 = (0.76 * ca, 0.76 * sa, 0.96)
        p1 = (0.64 * ca, 0.64 * sa, 2.38)
        p2 = (0.28 * ca, 0.28 * sa, 3.35)
        add_beam_between(bm, p0, p1, 0.11, 0.12, mat_idx=2)
        add_beam_between(bm, p1, p2, 0.08, 0.09, mat_idx=1)

    # Holographic glowing cyan geometric crystal core suspended above chalice (z = 2.22..3.05m)
    add_octa_prism(bm, 0.0, 0.0, 2.22, 2.64, 0.08, 0.30, segs=6, mat_idx=3)
    add_octa_prism(bm, 0.0, 0.0, 2.64, 3.06, 0.30, 0.06, segs=6, mat_idx=3)

    # Upper geometric Seoul spire needle & warm gold finial (z = 3.06..4.50m)
    add_octa_prism(bm, 0.0, 0.0, 3.06, 3.55, 0.18, 0.11, segs=8, mat_idx=1)
    add_octa_prism(bm, 0.0, 0.0, 3.55, 4.30, 0.11, 0.025, segs=6, mat_idx=4)
    add_octa_prism(bm, 0.0, 0.0, 4.30, 4.50, 0.06, 0.005, segs=6, mat_idx=3)

    # Interlocking brushed-gold gimbal ring & tilted glowing cyan energy beacon ring
    add_ring_torus(bm, (0.0, 0.0, 2.64), major_r=0.86, minor_r=0.045, maj_segs=24, min_segs=6,
                   rot_euler=(math.radians(18), math.radians(-12), 0.0), mat_idx=1)
    add_ring_torus(bm, (0.0, 0.0, 3.30), major_r=0.72, minor_r=0.052, maj_segs=24, min_segs=6,
                   rot_euler=(math.radians(-14), math.radians(16), 0.0), mat_idx=3)
    add_ring_torus(bm, (0.0, 0.0, 1.00), major_r=0.74, minor_r=0.032, maj_segs=20, min_segs=5,
                   rot_euler=(0.0, 0.0, 0.0), mat_idx=4)

    obj = finalize_bmesh_object("SeoulTrophyBeacon", bm, mats, smooth_mat_indices=[1, 3, 4], uv_scale=0.55)
    ground_and_center(obj)
    out_path = os.path.join(OUT_DIR, "seoul_trophy_beacon.glb")
    export_glb(obj, out_path)
    return out_path, obj


# ---------------------------------------------------------------------------
# GLB BINARY + JSON VALIDATION
# ---------------------------------------------------------------------------
def validate_glb(glb_path, rules):
    assert os.path.isfile(glb_path), f"Missing file: {glb_path}"
    size_bytes = os.path.getsize(glb_path)
    size_kb = size_bytes / 1024.0

    with open(glb_path, "rb") as f:
        data = f.read()

    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", f"Invalid GLB magic in {glb_path}: {magic}"
    assert version == 2, f"Unsupported glTF version {version} in {glb_path}"
    assert total_len == len(data), f"GLB total length mismatch: {total_len} != {len(data)}"

    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A, f"First chunk is not JSON: {hex(json_type)}"
    gltf = json.loads(data[20:20 + json_len].decode("utf-8"))

    accessors = gltf.get("accessors", [])
    meshes = gltf.get("meshes", [])
    materials = gltf.get("materials", [])
    images = gltf.get("images", [])

    # Check zero external URIs
    for buf in gltf.get("buffers", []):
        assert "uri" not in buf, f"External buffer URI forbidden: {buf['uri']}"
    for img in images:
        assert "uri" not in img, f"External image URI forbidden: {img['uri']}"

    total_tris = 0
    min_xyz = [float("inf")] * 3
    max_xyz = [float("-inf")] * 3

    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            assert "POSITION" in attrs, "Primitive missing POSITION"
            assert "NORMAL" in attrs, "Primitive missing NORMAL"
            assert "TEXCOORD_0" in attrs, "Primitive missing TEXCOORD_0"

            pos_acc = accessors[attrs["POSITION"]]
            pmin = pos_acc["min"]
            pmax = pos_acc["max"]
            for i in range(3):
                assert math.isfinite(pmin[i]) and math.isfinite(pmax[i]), "Non-finite position bound"
                min_xyz[i] = min(min_xyz[i], pmin[i])
                max_xyz[i] = max(max_xyz[i], pmax[i])

            if "indices" in prim:
                idx_acc = accessors[prim["indices"]]
                total_tris += idx_acc["count"] // 3
            else:
                total_tris += pos_acc["count"] // 3

    dims = [max_xyz[i] - min_xyz[i] for i in range(3)]
    assert len(materials) >= 3, f"Expected multi-material (>=3), got {len(materials)}"
    assert 10.0 <= size_kb <= 180.0, f"{glb_path} size {size_kb:.1f} KB outside [10, 180] KB"
    assert total_tris < 1500, f"{glb_path} tris {total_tris} >= 1500"
    assert abs(min_xyz[1]) <= 0.015, f"{glb_path} minY={min_xyz[1]:.4f} not grounded at 0"
    if "max_y" in rules:
        assert max_xyz[1] <= rules["max_y"], f"{glb_path} maxY={max_xyz[1]:.4f} > {rules['max_y']}"
    if "min_y_span" in rules:
        assert dims[1] >= rules["min_y_span"], f"{glb_path} height={dims[1]:.2f} < {rules['min_y_span']}"

    return {
        "file": os.path.basename(glb_path),
        "bytes": size_bytes,
        "kb": round(size_kb, 2),
        "tris": total_tris,
        "materials": len(materials),
        "images": [img.get("mimeType") for img in images],
        "min": [round(v, 4) for v in min_xyz],
        "max": [round(v, 4) for v in max_xyz],
        "dims": [round(v, 3) for v in dims],
    }


def main():
    specs = [
        ("seoul_gp_gate.glb", build_seoul_gp_gate, {"min_y_span": 6.0}),
        ("turbo_boost_pad.glb", build_turbo_boost_pad, {"max_y": 0.14}),
        ("seoul_trophy_beacon.glb", build_seoul_trophy_beacon, {"min_y_span": 4.2}),
    ]
    reports = []
    for fname, builder, rules in specs:
        out_path, _ = builder()
        rep = validate_glb(out_path, rules)
        reports.append(rep)
        print(
            f"[SHOWCASE-GLB] {rep['file']:24s} | {rep['tris']:4d} tris | "
            f"mats={rep['materials']} | imgs={rep['images']} | "
            f"dims=({rep['dims'][0]:.2f}x{rep['dims'][1]:.2f}x{rep['dims'][2]:.2f}m) | "
            f"minY={rep['min'][1]:.4f} | {rep['kb']:6.2f} KB"
        )
    print("\n[VALIDATION-JSON]")
    print(json.dumps(reports, indent=2))


if __name__ == "__main__":
    main()
