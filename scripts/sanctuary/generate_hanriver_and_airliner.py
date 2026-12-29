"""
Generate original, unbranded Hangang Cruise Ship & Civilian Twin-Engine Airliner GLBs
plus lightweight far-LOD silhouettes using Blender 5.3 headless.

Coordinate convention:
- Nose / Bow faces Blender -Y so glTF (+Y up) exports Nose along Three.js +Z.
- Right-handed port/starboard when facing +Z (looking forward along -Y in Blender):
  * Port (Left, RED)        -> +X
  * Starboard (Right, GREEN)-> -X

Outputs (Draco-compressed GLB with separated nav-light meshes/materials):
- site/public/models/seoul/hangang_cruise.glb
- site/public/models/seoul/hangang_cruise_lod.glb
- site/public/models/seoul/civilian_airliner.glb
- site/public/models/seoul/civilian_airliner_lod.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "site", "public", "models", "seoul")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.4, metalness=0.1, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    return mat


def set_smooth(obj, smooth=True):
    if not obj.data or not hasattr(obj.data, "polygons"):
        return
    for p in obj.data.polygons:
        p.use_smooth = smooth


def add_mesh_from_bm(name, bm, mat, smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth(obj, smooth)
    return obj


def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    obj = add_mesh_from_bm(name, bm, mat, smooth=(bevel > 0))
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def add_cyl(name, radius1, radius2, depth, segs, loc, mat, rot=(0, 0, 0), smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
    )
    obj = add_mesh_from_bm(name, bm, mat, smooth=smooth)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def add_sphere(name, radius, loc, mat, segs=10, rings=8, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    obj = add_mesh_from_bm(name, bm, mat, smooth=True)
    obj.location = loc
    return obj


def get_tris(objs):
    total = 0
    for o in objs:
        if o.type != "MESH":
            continue
        mesh = o.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def export_glb(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
    )
    size = os.path.getsize(path)
    tris = get_tris(objs)
    pts = [o.matrix_world @ v.co for o in objs if o.type == "MESH" for v in o.data.vertices]
    dim = (
        round(max(p.x for p in pts) - min(p.x for p in pts), 2),
        round(max(p.y for p in pts) - min(p.y for p in pts), 2),
        round(max(p.z for p in pts) - min(p.z for p in pts), 2),
    )
    print(f"[EXPORT] {os.path.relpath(path, REPO_ROOT)} | {size:,} bytes | {tris:,} tris | dim(X,Y,Z)={dim}")
    return size, tris, dim


def build_loft_hull(name, profiles, mat, smooth=True):
    """Build closed watertight loft mesh from list of (y, [(x, z), ...]) cross-sections."""
    bm = bmesh.new()
    rings = []
    for y, pts in profiles:
        ring = [bm.verts.new((x, y, z)) for (x, z) in pts]
        rings.append(ring)
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    # Cap bow and stern
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_from_bm(name, bm, mat, smooth=smooth)


# ==============================================================================
# 1. HANGANG CRUISE SHIP (Length 15.0u, Beam 4.2u, Height 4.6u, Bow = -Y)
# ==============================================================================
def build_hangang_cruise(lod=False):
    clear_scene()
    objs = []

    mat_white = make_mat("Cruise_White", (0.93, 0.95, 0.97), roughness=0.22, metalness=0.14)
    mat_navy = make_mat("Cruise_Navy", (0.04, 0.16, 0.34), roughness=0.28, metalness=0.22)
    mat_accent = make_mat("Cruise_SkyAccent", (0.05, 0.56, 0.82), roughness=0.25, metalness=0.30)
    mat_deck = make_mat("Cruise_WoodDeck", (0.48, 0.34, 0.21), roughness=0.72, metalness=0.04)
    mat_glass = make_mat("Cruise_Glass", (0.06, 0.14, 0.24), roughness=0.06, metalness=0.55)
    mat_win_glow = make_mat("Cruise_WindowGlow", (0.98, 0.86, 0.62), roughness=0.15, metalness=0.10,
                            emission=(1.0, 0.78, 0.42), emission_strength=1.2)
    mat_steel = make_mat("Cruise_Steel", (0.65, 0.70, 0.76), roughness=0.30, metalness=0.80)
    mat_red = make_mat("NavLight_Port_Red", (1.0, 0.10, 0.08), roughness=0.18, metalness=0.05,
                       emission=(1.0, 0.10, 0.08), emission_strength=3.5)
    mat_green = make_mat("NavLight_Starboard_Green", (0.08, 0.96, 0.32), roughness=0.18, metalness=0.05,
                         emission=(0.08, 0.96, 0.32), emission_strength=3.5)
    mat_mast_w = make_mat("NavLight_Mast_White", (1.0, 0.98, 0.92), roughness=0.18, metalness=0.05,
                          emission=(1.0, 0.96, 0.88), emission_strength=3.2)

    def hull_ring(half_w, bot_z, top_z, bilge=0.78):
        return [
            (-half_w * 0.62, bot_z),
            (half_w * 0.62, bot_z),
            (half_w * bilge, bot_z + (top_z - bot_z) * 0.35),
            (half_w, top_z),
            (-half_w, top_z),
            (-half_w * bilge, bot_z + (top_z - bot_z) * 0.35),
        ]

    # Tapered sleek tour-boat hull (bow at -7.5, stern at +7.5)
    profiles = [
        (-7.5, hull_ring(0.24, -0.05, 1.35, 0.85)),
        (-6.2, hull_ring(1.25, -0.35, 1.25, 0.82)),
        (-4.0, hull_ring(1.98, -0.45, 1.15, 0.82)),
        (0.0, hull_ring(2.12, -0.48, 1.10, 0.84)),
        (4.8, hull_ring(2.05, -0.45, 1.10, 0.84)),
        (7.3, hull_ring(1.75, -0.25, 1.12, 0.82)),
    ]
    if lod:
        profiles = [profiles[0], profiles[2], profiles[3], profiles[5]]
    objs.append(build_loft_hull("Cruise_Hull", profiles, mat_white, smooth=True))

    # Navy lower waterline stripe
    stripe_profiles = [
        (-7.35, hull_ring(0.28, -0.08, 0.55, 0.88)),
        (-5.8, hull_ring(1.42, -0.38, 0.48, 0.88)),
        (0.0, hull_ring(2.16, -0.48, 0.44, 0.88)),
        (7.2, hull_ring(1.80, -0.26, 0.46, 0.86)),
    ]
    if lod:
        stripe_profiles = [stripe_profiles[0], stripe_profiles[2], stripe_profiles[3]]
    objs.append(build_loft_hull("Cruise_Waterline", stripe_profiles, mat_navy, smooth=True))

    # Main deck timber floor (size = X width, Y length, Z height in Blender)
    objs.append(add_box("Cruise_DeckFloor", (3.65, 11.4, 0.14), (0, 0.85, 1.15), mat_deck))

    # 1F Panoramic lounge cabin
    objs.append(add_box("Cruise_Cabin1F", (3.25, 8.8, 1.22), (0, 0.95, 1.72), mat_white, bevel=0.0 if lod else 0.08))
    objs.append(add_box("Cruise_Cabin1F_Windows", (3.32, 7.6, 0.56), (0, 1.0, 1.80), mat_win_glow))

    # Blue waist accent band
    objs.append(add_box("Cruise_AccentBand", (3.42, 9.2, 0.16), (0, 0.95, 2.34), mat_accent))

    # 2F Open sightseeing cabin + forward wheelhouse bridge
    objs.append(add_box("Cruise_UpperCabin", (2.65, 5.4, 1.05), (0, 1.55, 2.86), mat_white, bevel=0.0 if lod else 0.06))
    objs.append(add_box("Cruise_UpperWindows", (2.72, 4.4, 0.46), (0, 1.55, 2.94), mat_win_glow))

    # Forward angled wheelhouse bridge
    objs.append(add_box("Cruise_Bridge", (2.45, 1.75, 0.78), (0, -2.05, 2.88), mat_white, bevel=0.0 if lod else 0.05))
    objs.append(add_box("Cruise_BridgeGlass", (2.52, 1.25, 0.42), (0, -2.35, 2.96), mat_glass))

    # Upper deck roof canopy & twin sleek funnels
    objs.append(add_box("Cruise_CanopyRoof", (3.15, 7.6, 0.12), (0, 0.55, 3.44), mat_white))
    for fx in (-0.55, 0.55):
        objs.append(add_box(f"Cruise_Funnel_{'P' if fx > 0 else 'S'}", (0.34, 0.72, 0.78), (fx, 3.4, 3.76),
                            mat_accent, rot=(-0.18, 0, 0)))

    if not lod:
        # Foredeck & stern safety railings + canopy stanchions
        for sx in (-1.62, 1.62):
            objs.append(add_box(f"Cruise_Rail1F_{'P' if sx > 0 else 'S'}", (0.06, 8.8, 0.06), (sx, 1.2, 1.66), mat_steel))
            objs.append(add_box(f"Cruise_Rail2F_{'P' if sx > 0 else 'S'}", (0.06, 7.2, 0.06), (sx * 0.88, 1.2, 2.78), mat_steel))
            for sy in (-3.0, -1.0, 1.0, 3.0):
                objs.append(add_cyl(f"Cruise_Post_{sx}_{sy}", 0.035, 0.035, 1.06, 6, (sx * 0.90, sy + 0.6, 2.88), mat_steel))
        # Bow & stern guard rails
        objs.append(add_box("Cruise_BowRail", (2.1, 0.06, 0.06), (0, -5.2, 1.56), mat_steel))
        objs.append(add_box("Cruise_SternRail", (3.1, 0.06, 0.06), (0, 6.8, 1.52), mat_steel))
        # Radar mast & crossbar
        objs.append(add_cyl("Cruise_Mast", 0.07, 0.045, 1.45, 8, (0, -1.75, 4.18), mat_steel))
        objs.append(add_box("Cruise_RadarBar", (1.25, 0.08, 0.08), (0, -1.75, 4.56), mat_steel))
        # Foredeck benches
        for by in (-4.4, -3.5):
            objs.append(add_box(f"Cruise_Bench_{by}", (1.9, 0.36, 0.24), (0, by, 1.24), mat_deck))

    # Separated navigation lights (port = +X red, starboard = -X green, mast = white)
    segs = 6 if lod else 8
    objs.append(add_sphere("NavLight_Port_Red", 0.16 if lod else 0.13, (1.42, -2.0, 3.12), mat_red, segs=segs, rings=6))
    objs.append(add_sphere("NavLight_Starboard_Green", 0.16 if lod else 0.13, (-1.42, -2.0, 3.12), mat_green, segs=segs, rings=6))
    objs.append(add_sphere("NavLight_Mast_White", 0.17 if lod else 0.14, (0.0, -1.75, 4.92), mat_mast_w, segs=segs, rings=6))
    objs.append(add_sphere("NavLight_Stern_White", 0.14 if lod else 0.11, (0.0, 7.15, 1.72), mat_mast_w, segs=segs, rings=6))

    out_name = "hangang_cruise_lod.glb" if lod else "hangang_cruise.glb"
    return export_glb(os.path.join(OUT_DIR, out_name), objs)


# ==============================================================================
# 2. CIVILIAN UNBRANDED TWIN-ENGINE AIRLINER (Length 26u, Span 24u, Nose = -Y)
# ==============================================================================
def build_airliner(lod=False):
    clear_scene()
    objs = []

    # Clean unbranded matte-satin metallic civilian white + subtle silver belly
    mat_body = make_mat("Airliner_White", (0.94, 0.95, 0.96), roughness=0.26, metalness=0.18)
    mat_belly = make_mat("Airliner_BellyGray", (0.72, 0.75, 0.79), roughness=0.34, metalness=0.32)
    mat_metal = make_mat("Airliner_Titanium", (0.58, 0.62, 0.68), roughness=0.24, metalness=0.82)
    mat_dark = make_mat("Airliner_IntakeDark", (0.08, 0.10, 0.13), roughness=0.55, metalness=0.45)
    mat_cockpit = make_mat("Airliner_Cockpit", (0.05, 0.10, 0.16), roughness=0.06, metalness=0.65)
    mat_win_glow = make_mat("Airliner_WindowGlow", (0.98, 0.88, 0.66), roughness=0.16, metalness=0.10,
                            emission=(1.0, 0.82, 0.48), emission_strength=1.4)
    mat_red = make_mat("NavLight_Port_Red", (1.0, 0.08, 0.08), roughness=0.15, metalness=0.05,
                       emission=(1.0, 0.08, 0.08), emission_strength=4.5)
    mat_green = make_mat("NavLight_Starboard_Green", (0.08, 1.0, 0.34), roughness=0.15, metalness=0.05,
                         emission=(0.08, 1.0, 0.34), emission_strength=4.5)
    mat_beacon = make_mat("Beacon_Red", (1.0, 0.12, 0.06), roughness=0.15, metalness=0.05,
                          emission=(1.0, 0.12, 0.06), emission_strength=5.0)
    mat_strobe = make_mat("Strobe_White", (1.0, 0.98, 0.95), roughness=0.12, metalness=0.05,
                          emission=(1.0, 0.98, 0.95), emission_strength=5.0)

    circ_segs = 10 if lod else 18

    def fuse_ring(r, z_off, sx=1.0, sz=1.04):
        pts = []
        for i in range(circ_segs):
            a = (i / circ_segs) * math.pi * 2.0
            pts.append((math.cos(a) * r * sx, z_off + math.sin(a) * r * sz))
        return pts

    # Nose at -13.0, Tail cone tip at +13.0
    fuse_profiles = [
        (-13.0, fuse_ring(0.14, -0.18)),
        (-12.2, fuse_ring(0.72, -0.10)),
        (-10.8, fuse_ring(1.24, -0.02)),
        (-9.0, fuse_ring(1.42, 0.0)),
        (4.8, fuse_ring(1.42, 0.0)),
        (8.8, fuse_ring(1.06, 0.24)),
        (11.6, fuse_ring(0.52, 0.48)),
        (13.0, fuse_ring(0.14, 0.56)),
    ]
    if lod:
        fuse_profiles = [fuse_profiles[0], fuse_profiles[2], fuse_profiles[3], fuse_profiles[4], fuse_profiles[6], fuse_profiles[7]]
    objs.append(build_loft_hull("Airliner_Fuselage", fuse_profiles, mat_body, smooth=True))

    # Cockpit windscreen wrap
    objs.append(add_box("Airliner_CockpitGlass", (1.82, 1.35, 0.55), (0, -10.55, 0.72), mat_cockpit, rot=(-0.28, 0, 0)))

    # Lower wing-box belly fairing
    objs.append(add_box("Airliner_BellyFairing", (3.25, 5.2, 0.85), (0, -0.8, -1.05), mat_belly, bevel=0.0 if lod else 0.16))

    # Swept main wings with subtle dihedral + upturned winglets (left=+X port, right=-X starboard)
    def build_airfoil_wing(name, side_sign):
        bm = bmesh.new()
        sections = [
            (side_sign * 1.15, -3.4, 2.2, -0.78, 0.44),   # root
            (side_sign * 5.2, -0.9, 4.1, -0.45, 0.30),    # mid
            (side_sign * 11.6, 2.8, 4.5, 0.18, 0.14),     # tip
        ]
        rings = []
        for x, y_le, y_te, zc, th in sections:
            ym = y_le * 0.65 + y_te * 0.35
            pts = [
                (x, y_le, zc),
                (x, ym, zc + th),
                (x, y_te, zc + 0.02),
                (x, ym, zc - th * 0.72),
            ]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(4):
                jn = (j + 1) % 4
                bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return add_mesh_from_bm(name, bm, mat_body, smooth=False)

    objs.append(build_airfoil_wing("Airliner_Wing_Port", 1.0))
    objs.append(build_airfoil_wing("Airliner_Wing_Starboard", -1.0))

    # Upturned winglets
    for label, s in (("Port", 1.0), ("Starboard", -1.0)):
        objs.append(add_box(f"Airliner_Winglet_{label}", (0.14, 1.45, 1.65),
                            (s * 11.82, 4.05, 0.92), mat_body, rot=(0.24, s * 0.22, 0)))

    # Horizontal stabilizers (tailplanes)
    def build_tailplane(name, side_sign):
        bm = bmesh.new()
        sections = [
            (side_sign * 0.35, 9.0, 12.2, 0.56, 0.16),
            (side_sign * 4.75, 11.4, 13.0, 0.88, 0.08),
        ]
        rings = []
        for x, y_le, y_te, zc, th in sections:
            ym = (y_le + y_te) * 0.5
            rings.append([bm.verts.new(p) for p in [
                (x, y_le, zc), (x, ym, zc + th), (x, y_te, zc), (x, ym, zc - th * 0.7)
            ]])
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((rings[0][j], rings[0][jn], rings[1][jn], rings[1][j]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return add_mesh_from_bm(name, bm, mat_body, smooth=False)

    objs.append(build_tailplane("Airliner_TailH_Port", 1.0))
    objs.append(build_tailplane("Airliner_TailH_Starboard", -1.0))

    # Swept unbranded vertical tail fin
    bm_fin = bmesh.new()
    fin_sections = [
        (0.55, 7.6, 12.4, 0.22),
        (5.45, 11.2, 13.1, 0.10),
    ]
    frings = []
    for zc, y_le, y_te, hx in fin_sections:
        ym = (y_le + y_te) * 0.5
        frings.append([bm_fin.verts.new(p) for p in [
            (0, y_le, zc), (hx, ym, zc), (0, y_te, zc), (-hx, ym, zc)
        ]])
    for j in range(4):
        jn = (j + 1) % 4
        bm_fin.faces.new((frings[0][j], frings[0][jn], frings[1][jn], frings[1][j]))
    bm_fin.faces.new(frings[0][::-1])
    bm_fin.faces.new(frings[-1])
    bmesh.ops.recalc_face_normals(bm_fin, faces=bm_fin.faces)
    objs.append(add_mesh_from_bm("Airliner_VerticalFin", bm_fin, mat_body, smooth=False))

    # Twin under-wing turbofan engine nacelles + pylons
    eng_segs = 10 if lod else 16
    for label, s in (("Port", 1.0), ("Starboard", -1.0)):
        ex = s * 4.15
        objs.append(add_box(f"Airliner_Pylon_{label}", (0.28, 2.2, 0.72), (ex, -1.65, -0.96), mat_belly))
        objs.append(add_cyl(f"Airliner_Engine_{label}", 0.86, 0.78, 3.25, eng_segs, (ex, -2.15, -1.52),
                            mat_body, rot=(math.pi * 0.5, 0, 0), smooth=True))
        objs.append(add_cyl(f"Airliner_Lip_{label}", 0.88, 0.84, 0.34, eng_segs, (ex, -3.72, -1.52),
                            mat_metal, rot=(math.pi * 0.5, 0, 0), smooth=True))
        objs.append(add_cyl(f"Airliner_Intake_{label}", 0.70, 0.65, 0.25, eng_segs, (ex, -3.76, -1.52),
                            mat_dark, rot=(math.pi * 0.5, 0, 0), smooth=True))
        objs.append(add_cyl(f"Airliner_Exhaust_{label}", 0.62, 0.36, 0.95, eng_segs, (ex, -0.25, -1.52),
                            mat_metal, rot=(math.pi * 0.5, 0, 0), smooth=True))

    # Night-glowing passenger cabin window strip (single combined mesh per side)
    if not lod:
        objs.append(add_box("Airliner_CabinWindows_P", (0.10, 13.8, 0.26), (1.41, -1.8, 0.28), mat_win_glow))
        objs.append(add_box("Airliner_CabinWindows_S", (0.10, 13.8, 0.26), (-1.41, -1.8, 0.28), mat_win_glow))

    # Separated navigation lights, anti-collision beacons & strobes
    lsegs = 6 if lod else 8
    objs.append(add_sphere("NavLight_Port_Red", 0.30 if lod else 0.24, (11.98, 4.18, 0.55), mat_red, segs=lsegs, rings=6))
    objs.append(add_sphere("NavLight_Starboard_Green", 0.30 if lod else 0.24, (-11.98, 4.18, 0.55), mat_green, segs=lsegs, rings=6))
    objs.append(add_sphere("Beacon_Red_Top", 0.22, (0.0, -2.5, 1.56), mat_beacon, segs=lsegs, rings=6))
    objs.append(add_sphere("Beacon_Red_Bottom", 0.22, (0.0, -1.5, -1.58), mat_beacon, segs=lsegs, rings=6))
    objs.append(add_sphere("Strobe_White_Port", 0.20, (12.02, 4.55, 0.62), mat_strobe, segs=lsegs, rings=6))
    objs.append(add_sphere("Strobe_White_Starboard", 0.20, (-12.02, 4.55, 0.62), mat_strobe, segs=lsegs, rings=6))
    objs.append(add_sphere("Strobe_White_Tail", 0.22, (0.0, 13.2, 0.62), mat_strobe, segs=lsegs, rings=6))

    out_name = "civilian_airliner_lod.glb" if lod else "civilian_airliner.glb"
    return export_glb(os.path.join(OUT_DIR, out_name), objs)


if __name__ == "__main__":
    results = {
        "hangang_cruise": build_hangang_cruise(lod=False),
        "hangang_cruise_lod": build_hangang_cruise(lod=True),
        "civilian_airliner": build_airliner(lod=False),
        "civilian_airliner_lod": build_airliner(lod=True),
    }
    print("[SUMMARY]", results)
