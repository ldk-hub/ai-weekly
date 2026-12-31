"""
Generate the Han River fleet and civilian airliner GLBs with Blender 5.3 headless.

Coordinate convention:
- Nose / Bow faces Blender -Y so glTF (+Y up) exports Nose along Three.js +Z.
- Right-handed port/starboard when facing +Z (looking forward along -Y in Blender):
  * Port (Left, RED)        -> +X
  * Starboard (Right, GREEN)-> -X

Outputs (Draco-compressed GLB with separated nav-light meshes/materials):
- site/public/models/seoul/hangang_cruise.glb
- site/public/models/seoul/hangang_cruise_lod.glb
- site/public/models/seoul/hanriver_yacht{,_lod}.glb
- site/public/models/seoul/hanriver_speedboat{,_lod}.glb
- site/public/models/seoul/hangang_bus{,_lod}.glb
- site/public/models/seoul/civilian_airliner.glb
- site/public/models/seoul/civilian_airliner_lod.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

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


def add_surface(name, vertices, faces, material, smooth=False):
    bm = bmesh.new()
    verts = [bm.verts.new(point) for point in vertices]
    for face in faces:
        bm.faces.new([verts[i] for i in face])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_from_bm(name, bm, material, smooth)


def join_details(name, parts):
    """Export one mesh per detail material instead of one draw per fitting."""
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    part = bpy.context.view_layer.objects.active
    part.name = name
    return part


def add_rod(name, start, end, radius, material, segments=8):
    a, b = Vector(start), Vector(end)
    direction = b - a
    rod = add_cyl(name, radius, radius, direction.length, segments, (a + b) / 2, material)
    rod.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    return rod


def add_ring(name, radius, tube, center, material, axis='X'):
    bm = bmesh.new()
    rings = []
    for i in range(14):
        theta = i * math.tau / 14
        ring = []
        for j in range(6):
            phi = j * math.tau / 6
            radial = radius + tube * math.cos(phi)
            axial = tube * math.sin(phi)
            a, b = radial * math.cos(theta), radial * math.sin(theta)
            p = (axial, a, b) if axis == 'X' else (a, axial, b)
            ring.append(bm.verts.new(Vector(center) + Vector(p)))
        rings.append(ring)
    for i in range(len(rings)):
        r0, r1 = rings[i - 1], rings[i]
        for j in range(len(r0)):
            bm.faces.new((r0[j - 1], r0[j], r1[j], r1[j - 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_from_bm(name, bm, material, smooth=True)


def boat_hull(name, stations, white, bottom, stripe, offset=0, lod=False):
    profiles = []
    for y, width, keel, deck in stations:
        # Hard chine, continuous painted boot stripe, raked deck edge.
        w = width
        profiles.append((y, [
            (offset - w * 0.29, keel), (offset + w * 0.29, keel),
            (offset + w * 0.76, keel + (deck - keel) * 0.30),
            (offset + w * 0.88, keel + (deck - keel) * 0.44),
            (offset + w * 0.91, keel + (deck - keel) * 0.53),
            (offset + w, deck), (offset - w, deck),
            (offset - w * 0.91, keel + (deck - keel) * 0.53),
            (offset - w * 0.88, keel + (deck - keel) * 0.44),
            (offset - w * 0.76, keel + (deck - keel) * 0.30),
        ]))
    hull = build_loft_hull(name, profiles, white, smooth=not lod)
    hull.data.materials.append(bottom)
    hull.data.materials.append(stripe)
    for polygon in hull.data.polygons:
        edge = polygon.index % 10
        if polygon.index < (len(profiles) - 1) * 10:
            if edge in (3, 7):
                polygon.material_index = 2
            elif edge in (0, 1, 2, 8, 9):
                polygon.material_index = 1
    return hull


def boat_windows(label, objs, half_width, first_y, length, z, height, count, frame, glass, cabin, lod):
    if lod:
        objs.append(add_box(label, (half_width * 2, length, height), (0, first_y + length / 2, z), glass))
        return
    pitch = length / count
    for side in (-1, 1):
        for i in range(count):
            y = first_y + (i + 0.5) * pitch
            x = side * half_width
            objs.append(add_box(label + "_Frame", (0.08, pitch - 0.04, height + 0.11), (x, y, z), frame, bevel=0.04))
            pane = cabin if i % 5 not in (0, 3) else glass
            objs.append(add_box(label + "_Pane", (0.032, pitch - 0.15, height - 0.04),
                                (x + side * 0.04, y, z), pane, bevel=0.012))


BOAT_PRESETS = {
    # (Hull name, stations: y/half beam/keel/deck, window tint, trim.)
    "hangang_cruise": ("Cruise_Hull", [
        (-7.55, 0.08, 0.06, 1.50), (-6.9, 0.70, -0.20, 1.44),
        (-5.6, 1.52, -0.48, 1.28), (-3.4, 2.03, -0.51, 1.17),
        (0.3, 2.14, -0.50, 1.12), (4.9, 2.11, -0.47, 1.12),
        (6.6, 1.97, -0.38, 1.13), (7.45, 1.69, -0.22, 1.12),
    ], (0.04, 0.29, 0.40), (0.02, 0.39, 0.48)),
    "hanriver_yacht": ("Yacht_Hull", [
        (-6.15, 0.06, 0.18, 1.64), (-5.5, 0.60, -0.22, 1.57),
        (-4.1, 1.28, -0.43, 1.25), (-1.9, 1.73, -0.43, 1.13),
        (1.0, 1.84, -0.38, 1.04), (4.65, 1.76, -0.30, 0.98),
        (5.75, 1.59, -0.18, 0.96),
    ], (0.035, 0.11, 0.16), (0.054, 0.145, 0.19)),
    "hanriver_speedboat": ("Speedboat_Hull", [
        (-4.23, 0.035, 0.18, 0.97), (-3.65, 0.49, -0.10, 0.92),
        (-2.4, 0.97, -0.25, 0.79), (-0.7, 1.22, -0.28, 0.68),
        (1.5, 1.26, -0.24, 0.63), (3.16, 1.24, -0.13, 0.56),
    ], (0.032, 0.11, 0.19), (0.79, 0.18, 0.058)),
    "hangang_bus": ("Bus_CatamaranHull", [
        (-7.05, 0.045, 0.04, 1.05), (-6.38, 0.35, -0.24, 1.02),
        (-5.3, 0.58, -0.45, 0.96), (-2.6, 0.63, -0.53, 0.94),
        (3.8, 0.63, -0.53, 0.94), (6.48, 0.58, -0.43, 0.93),
    ], (0.028, 0.095, 0.18), (0.035, 0.30, 0.62)),
}


def build_boat(kind, lod=False):
    clear_scene()
    name, stations, tint, accent = BOAT_PRESETS[kind]
    white = make_mat("Marine_Gelcoat", (0.91, 0.94, 0.94), 0.26, 0.12)
    dark = make_mat("Marine_Antifouling", (0.017, 0.04, 0.072), 0.58, 0.12)
    trim = make_mat("Marine_Livery", accent, 0.30, 0.22)
    deck = make_mat("Marine_Deck", (0.43, 0.25, 0.115), 0.62, 0.02)
    plank = make_mat("Marine_DeckSeams", (0.26, 0.155, 0.071), 0.78, 0.02)
    steel = make_mat("Marine_BrushedSteel", (0.39, 0.47, 0.53), 0.29, 0.74)
    rubber = make_mat("Marine_RubberFenders", (0.029, 0.034, 0.039), 0.78, 0.02)
    glass = make_mat("Marine_SmokedGlass", tint, 0.14, 0.32)
    cabin = make_mat("Marine_CabinGlow", (0.075, 0.125, 0.16), 0.17, 0.22,
                     emission=(0.85, 0.52, 0.23), emission_strength=0.14)
    coral = make_mat("Marine_SafetyOrange", (0.91, 0.16, 0.054), 0.53, 0.03)
    b = []
    if lod:
        stations = [stations[0], *stations[2:-1:2], stations[-1]]
    for offset in ((-1.22, 1.22) if kind == "hangang_bus" else (0,)):
        b.append(boat_hull(name, stations, white, dark, trim, offset, lod))

    def box(label, size, position, material, bevel=0):
        b.append(add_box(label, size, position, material, bevel=0 if lod else bevel))

    def rails(label, sides, base, top, locations):
        if lod:
            return
        for x in sides:
            for a, c in zip(locations, locations[1:]):
                b.append(add_rod(label, (x, a, top), (x, c, top), 0.042, steel))
            for y in locations:
                b.append(add_rod(label, (x, y, base), (x, y, top), 0.031, steel, 6))

    def teak(label, half, start, end, z):
        box(label, (2 * half, end - start, 0.09), (0, (start + end) / 2, z), deck, 0.03)
        if not lod:
            for i in range(-5, 6):
                box(label + "_Caulking", (0.016, end - start - 0.09, 0.014),
                    (i * half / 6, (start + end) / 2, z + 0.048), plank)

    def wheelhouse(label, nose, tail, width, bottom, top):
        house = [
            (nose, [(-width * 0.83, bottom), (width * 0.83, bottom), (width * 0.83, bottom + 0.09), (-width * 0.83, bottom + 0.09)]),
            (nose + 0.69, [(-width, bottom), (width, bottom), (width * 0.88, top), (-width * 0.88, top)]),
            (tail, [(-width, bottom), (width, bottom), (width * 0.88, top), (-width * 0.88, top)]),
        ]
        b.append(build_loft_hull(label, house, glass, smooth=False))
        box(label + "_Visor", (width * 1.87, tail - nose - 0.44, 0.12),
            (0, (tail + nose + 0.54) / 2, top + 0.045), white, 0.04)
        if not lod:
            for x in (-0.54, 0, 0.54):
                b.append(add_rod(label + "_WindshieldMullions", (x * width, nose - 0.025, bottom + 0.09),
                                 (x * width, nose + 0.67, top), 0.026, white, 6))

    if kind == "hangang_cruise":
        teak("Cruise_Promenade", 1.72, -4.67, 7.0, 1.18)
        box("Cruise_MainSalon", (3.36, 8.55, 1.13), (0, 0.20, 1.77), white, 0.10)
        boat_windows("Cruise_SalonWindows", b, 1.69, -3.84, 8.0, 1.86, 0.64, 13, rubber, glass, cabin, lod)
        box("Cruise_DeckBelt", (3.50, 9.23, 0.15), (0, 0.24, 2.38), trim, 0.04)
        teak("Cruise_OpenViewingDeck", 1.63, -3.19, 5.75, 2.50)
        wheelhouse("Cruise_Wheelhouse", -3.04, -0.94, 1.23, 2.57, 3.4)
        box("Cruise_Canopy", (2.99, 4.45, 0.17), (0, 1.96, 3.55), white, 0.060)
        box("Cruise_SternSteps", (0.89, 1.02, 0.11), (0, 5.24, 1.60), deck)
        box("Cruise_SternSteps", (0.89, 0.76, 0.11), (0, 5.11, 1.94), deck)
        box("Cruise_SternSteps", (0.89, 0.47, 0.11), (0, 4.95, 2.22), deck)
        for x in (-1.22, 1.22):
            box("Cruise_ViewingSeats", (0.38, 3.45, 0.19), (x, 1.79, 2.68), deck, 0.055)
            for y in (-0.3, 1.52, 3.76):
                box("Cruise_CanopyColumns", (0.07, 0.07, 0.99), (x, y, 3.03), steel)
        rails("Cruise_UpperRails", [-1.64, 1.64], 2.51, 2.96, [-2.67, -1.4, 0, 1.36, 2.75, 4.10, 5.48])
        rails("Cruise_SternRails", [-1.72, 1.72], 1.18, 1.67, [4.67, 5.75, 6.92])
        nav = (1.53, -2.10, 3.15, 4.27)
    elif kind == "hangang_bus":
        box("Bus_ConnectingDeck", (3.72, 11.88, 0.19), (0, 0, 0.98), white, 0.095)
        box("Bus_LowPassengerSalon", (3.53, 9.68, 1.22), (0, 0.06, 1.69), white, 0.15)
        box("Bus_BlueWaist", (3.68, 10.18, 0.28), (0, 0.02, 1.26), trim, 0.07)
        boat_windows("Bus_PanoramicWindows", b, 1.78, -4.59, 8.38, 1.81, 0.70, 10, rubber, glass, cabin, lod)
        wheelhouse("Bus_ForwardWraparoundGlass", -5.88, -4.49, 1.70, 1.37, 2.34)
        box("Bus_Roof", (3.61, 9.86, 0.19), (0, 0.04, 2.40), white, 0.065)
        box("Bus_AftBoardingDeck", (3.51, 1.38, 0.09), (0, 5.35, 1.12), rubber, 0.025)
        for x in (-0.95, 0.95):
            box("Bus_RoofServiceHatches", (0.65, 1.28, 0.095), (x, 2.19, 2.55), trim, 0.025)
        if not lod:
            for x in (-1.77, 1.77):
                box("Bus_BoardingDoor", (0.11, 0.97, 1.21), (x, 4.25, 1.72), trim, 0.07)
                box("Bus_DoorGlass", (0.035, 0.70, 0.76), (x + math.copysign(0.065, x), 4.25, 1.89), glass, 0.015)
                for y in (4.94, 5.79):
                    b.append(add_rod("Bus_BikeRacks", (x * 0.68, y, 1.12), (x * 0.68, y, 1.72), 0.04, steel))
        rails("Bus_AftRails", [-1.7, 1.7], 1.10, 1.65, [4.64, 5.28, 5.99])
        nav = (1.73, -4.56, 2.5, 3.14)
    elif kind == "hanriver_yacht":
        teak("Yacht_TeakAftDeck", 1.41, 1.58, 5.15, 1.03)
        box("Yacht_SwimPlatform", (2.55, 0.86, 0.135), (0, 5.69, 0.60), deck, 0.075)
        box("Yacht_LowerCabin", (3.02, 3.79, 0.62), (0, -0.32, 1.30), white, 0.19)
        wheelhouse("Yacht_RakedWraparoundGlazing", -2.73, 1.84, 1.42, 1.56, 2.43)
        box("Yacht_FlybridgeHardtop", (2.49, 2.68, 0.14), (0, 1.0, 3.32), white, 0.063)
        box("Yacht_Flybridge", (2.52, 2.38, 0.25), (0, 0.89, 2.62), white, 0.065)
        box("Yacht_FlybridgeScreen", (2.19, 0.29, 0.25), (0, -0.20, 2.85), glass, 0.059)
        box("Yacht_BowSunpads", (1.22, 1.65, 0.16), (0, -3.57, 1.36), white, 0.065)
        box("Yacht_AftLounge", (1.92, 0.78, 0.27), (0, 3.19, 1.29), white, 0.09)
        if not lod:
            for x in (-1.13, 1.13):
                b.append(add_rod("Yacht_RadarArch", (x, 1.92, 2.65), (x, 1.42, 3.29), 0.10, white))
            boat_windows("Yacht_StateroomPortlights", b, 1.52, -1.51, 2.73, 1.30, 0.24, 4, steel, glass, cabin, False)
            for x in (-1.43, 1.43):
                for y in (-1.56, -0.03, 1.31):
                    b.append(add_rod("Yacht_SalonMullions", (x, y, 1.57),
                                     (x * 0.88, y + 0.14, 2.43), 0.036, white))
            for x in (-0.47, 0.47):
                b.append(add_rod("Yacht_AftSlidingDoor", (x, 1.86, 1.59), (x, 1.86, 2.43), 0.037, steel))
        rails("Yacht_StainlessBowRails", [-1.29, 1.29], 1.18, 1.64, [-3.89, -3.0, -2.16])
        rails("Yacht_AftRails", [-1.52, 1.52], 1.04, 1.55, [2.07, 3.20, 4.65])
        nav = (1.26, -1.15, 2.48, 3.65)
    else:
        box("Speedboat_Deck", (2.01, 4.03, 0.11), (0, 0.69, 0.66), rubber, 0.07)
        box("Speedboat_BowHatch", (1.19, 1.48, 0.12), (0, -2.36, 0.86), white, 0.07)
        wheelhouse("Speedboat_Windscreen", -1.4, -0.34, 1.0, 0.84, 1.40)
        for x in (-0.49, 0.49):
            box("Speedboat_BolsterSeats", (0.65, 0.62, 0.30), (x, 0.27, 0.93), white, 0.11)
            box("Speedboat_Backrests", (0.65, 0.15, 0.55), (x, 0.61, 1.17), trim, 0.06)
            box("Speedboat_TwinOutboards", (0.45, 0.68, 0.90), (x * 0.88, 3.29, 0.49), dark, 0.095)
            box("Speedboat_OutboardCowl", (0.47, 0.61, 0.22), (x * 0.88, 3.29, 0.91), trim, 0.06)
        box("Speedboat_AftBench", (1.8, 0.63, 0.26), (0, 2.08, 0.82), white, 0.068)
        nav = (1.06, -0.67, 1.34, 1.88)

    x, y, nav_z, mast_h = nav
    if not lod:
        for sign in (-1, 1):
            ring_y = 4.01 if kind not in ("hanriver_speedboat", "hanriver_yacht") else 1.94
            b.append(add_ring("LifeRing", 0.19 if kind == "hanriver_speedboat" else 0.24, 0.043,
                              (sign * x * 1.02, ring_y, nav_z - 0.24), coral))
            if kind != "hanriver_speedboat":
                for fender_y in (-1.75, 2.37, 4.03):
                    b.append(add_sphere("DockFender", 0.10, (sign * x * 1.19, fender_y, 0.91),
                                        rubber, segs=8, rings=6, scale=(1, 1, 2.7)))
        b.append(add_rod("VHF_Antenna", (0.25, y, mast_h - 0.34), (0.31, y + 0.10, mast_h + 0.22), 0.022, steel))
        box("Marine_Radar", (0.62, 0.11, 0.09), (0, y, mast_h - 0.16), white, 0.035)
    b.append(add_rod("Marine_Mast", (0, y, nav_z), (0, y, mast_h), 0.044, steel))

    packed = [o for o in b if o.name.startswith(name)]
    detail_parts = {}
    for obj in b:
        if not obj.name.startswith(name):
            detail_parts.setdefault(obj.data.materials[0], []).append(obj)
    for material in (white, trim, deck, plank, steel, rubber, glass, cabin, coral, dark):
        parts = detail_parts.get(material)
        if parts:
            packed.append(join_details(material.name, parts))

    for label, color, position in (
        ("Port_Red", (1, 0.045, 0.027), (x, y, nav_z)),
        ("Starboard_Green", (0.033, 1, 0.25), (-x, y, nav_z)),
        ("Mast_White", (1, 0.97, 0.86), (0, y, mast_h)),
        ("Stern_White", (1, 0.97, 0.86), (0, stations[-1][0] - 0.05, stations[-1][3] + 0.18)),
    ):
        light = make_mat("NavLight_" + label, color, 0.24, 0.02, emission=color, emission_strength=0.85)
        packed.append(add_sphere("NavLight_" + label, 0.094 if lod else 0.083, position, light, segs=8, rings=6))
    return export_glb(os.path.join(OUT_DIR, kind + ("_lod" if lod else "") + ".glb"), packed)


def build_airliner(lod=False):
    clear_scene()
    body = make_mat("Airliner_SatinWhite", (0.91, 0.94, 0.97), 0.28, 0.17)
    belly = make_mat("Airliner_CoolGray", (0.56, 0.63, 0.68), 0.34, 0.31)
    alloy = make_mat("Airliner_BrushedAlloy", (0.49, 0.55, 0.61), 0.25, 0.73)
    ink = make_mat("Airliner_Intake", (0.035, 0.042, 0.051), 0.62, 0.38)
    cockpit = make_mat("Airliner_CockpitGlass", (0.028, 0.065, 0.093), 0.13, 0.41)
    livery = make_mat("Airliner_Livery", (0.024, 0.125, 0.25), 0.32, 0.19)
    cyan = make_mat("Airliner_LiveryAccent", (0.047, 0.53, 0.55), 0.31, 0.14)
    cabin = make_mat("Airliner_CabinGlow", (0.045, 0.085, 0.11), 0.20, 0.23,
                     emission=(0.70, 0.50, 0.27), emission_strength=0.10)
    cut = make_mat("Airliner_PanelSeams", (0.30, 0.38, 0.43), 0.55, 0.18)

    sections = [
        (-13.0, 0.05, -0.26), (-12.78, 0.45, -0.23), (-12.34, 0.81, -0.18),
        (-11.72, 1.11, -0.09), (-10.90, 1.32, -0.04), (-9.90, 1.43, 0),
        (-8.32, 1.46, 0), (5.98, 1.46, 0), (7.90, 1.23, 0.09),
        (9.81, 0.88, 0.28), (11.62, 0.47, 0.46), (12.92, 0.095, 0.63),
    ]
    if lod:
        sections = [sections[i] for i in (0, 2, 3, 5, 6, 7, 8, 10, 11)]
    segs = 16 if lod else 40

    def surface(y, degrees, lift=0.016):
        for (ya, ra, za), (yb, rb, zb) in zip(sections, sections[1:]):
            if ya <= y <= yb:
                t = (y - ya) / (yb - ya)
                r = ra + (rb - ra) * t
                z = za + (zb - za) * t
                a = math.radians(degrees)
                return ((r + lift) * math.cos(a), y, z + (r * 1.04 + lift) * math.sin(a))
        raise ValueError(y)

    profiles = [(y, [(r * math.cos(i * math.tau / segs), z + r * 1.04 * math.sin(i * math.tau / segs))
                     for i in range(segs)]) for y, r, z in sections]
    fuselage = build_loft_hull("Airliner_Fuselage", profiles, body)
    fuselage.data.materials.append(belly)
    for polygon in fuselage.data.polygons:
        if polygon.index < (len(profiles) - 1) * segs and polygon.center.z < -0.91:
            polygon.material_index = 1
    plane = [fuselage]
    planes = {}

    def skin(label, outline, material, lift=0.018):
        panel = add_surface(label, [surface(y, a, lift) for y, a in outline], [tuple(range(len(outline)))], material)
        center = panel.data.polygons[0].center
        if panel.data.polygons[0].normal.dot(Vector((center.x, 0, center.z))) < 0:
            bm = bmesh.new()
            bm.from_mesh(panel.data)
            bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
            bm.to_mesh(panel.data)
            bm.free()
        planes.setdefault(label, []).append(panel)

    def oval_outline(y, a, half_y, half_angle):
        return [(y + math.cos(i * math.tau / 12) * half_y, a + math.sin(i * math.tau / 12) * half_angle)
                for i in range(12)]

    for side in (1, -1):
        ang = (lambda a: a) if side == 1 else (lambda a: 180 - a)
        for label, corners in (
            ("CockpitFront", [(-11.90, 88), (-11.58, 47), (-10.87, 52), (-10.92, 88)]),
            ("CockpitSide", [(-11.57, 44), (-11.18, 19), (-10.10, 24), (-10.83, 49)]),
            ("CockpitRear", [(-11.16, 16), (-10.53, 9), (-9.88, 21), (-10.05, 23)]),
        ):
            # Follow the curved nose at panel edges with a gentle fan.
            outline = [(y, ang(a)) for y, a in corners]
            rim = []
            for (ya, a), (yb, b) in zip(outline, outline[1:] + outline[:1]):
                rim.extend((ya + (yb - ya) * i / 4, a + (b - a) * i / 4) for i in range(4))
            cy = sum(y for y, _ in outline) / 4
            ca = sum(a for _, a in outline) / 4
            for i in range(len(rim)):
                ya, aa = rim[i - 1]
                yb, ab = rim[i]
                prev_a = prev_b = (cy, ca)
                for step in range(1, 5):
                    t = step / 4
                    pa = (cy + (ya - cy) * t, ca + (aa - ca) * t)
                    pb = (cy + (yb - cy) * t, ca + (ab - ca) * t)
                    strip = [prev_a, pa, pb] if step == 1 else [prev_a, pa, pb, prev_b]
                    skin("Airliner_CockpitGlazing", strip, cockpit, 0.036)
                    prev_a, prev_b = pa, pb
        for i in range(28):
            y = -8.75 + i * 0.56
            if i in (0, 12, 13, 26) or (lod and i % 2):
                continue
            a = ang(11)
            skin("Airliner_CabinWindowBezels", oval_outline(y, a, 0.154, 5.3), cockpit)
            if not lod:
                skin("Airliner_CabinWindowPanes", oval_outline(y, a, 0.11, 3.9), cabin if i % 7 != 0 else cockpit, 0.025)
        if not lod:
            for y, height in ((-9.79, 31), (-2.05, 18), (-1.45, 18), (6.63, 31)):
                for yc, ac, wy, ha in ((y - 0.22, 4, 0.015, height / 2), (y + 0.22, 4, 0.015, height / 2),
                                        (y, 4 - height / 2, 0.22, 0.45), (y, 4 + height / 2, 0.22, 0.45)):
                    skin("Airliner_DoorPanelLines", [(yc - wy, ang(ac - ha)), (yc + wy, ang(ac - ha)),
                                                   (yc + wy, ang(ac + ha)), (yc - wy, ang(ac + ha))], cut, 0.026)

    def airfoil(name, cuts, material, vertical=False):
        vertices, faces = [], []
        for a, leading, trailing, center, thick in cuts:
            for chord_t, height in ((0, 0), (0.16, 0.67), (0.39, 1), (0.73, 0.58),
                                    (1, 0), (0.66, -0.42), (0.29, -0.72), (0.09, -0.42)):
                y = leading + (trailing - leading) * chord_t
                cross = center + height * thick
                vertices.append((cross, y, a) if vertical else (a, y, cross))
        for i in range(len(cuts) - 1):
            for j in range(8):
                n = (j + 1) % 8
                f = i * 8
                faces.append((f + j, f + n, f + 8 + n, f + 8 + j))
        faces.extend([tuple(reversed(range(8))), tuple(range(len(vertices) - 8, len(vertices)))])
        return add_surface(name, vertices, faces, material)

    for side, label in ((1, "Port"), (-1, "Starboard")):
        plane.append(airfoil("Airliner_Wing_" + label, [
            (side * 1.1, -3.59, 3.18, -0.69, 0.41), (side * 3.96, -1.80, 3.82, -0.54, 0.32),
            (side * 7.16, 0.22, 4.36, -0.30, 0.20), (side * 10.7, 2.17, 4.65, 0.07, 0.11),
            (side * 11.8, 2.85, 4.82, 0.24, 0.065),
        ], belly))
        plane.append(airfoil("Airliner_Sharklet_" + label, [
            (0.22, 2.92, 4.77, side * 11.68, 0.078), (0.53, 3.11, 4.78, side * 11.99, 0.085),
            (1.09, 3.65, 4.94, side * 12.22, 0.071), (1.88, 4.30, 5.11, side * 12.38, 0.035),
        ], livery, vertical=True))
        plane.append(airfoil("Airliner_Tailplane_" + label, [
            (side * 0.36, 8.55, 12.11, 0.56, 0.17), (side * 4.47, 10.74, 12.75, 0.86, 0.085),
        ], belly))
        if not lod:
            for x, y, z in ((3.12, 3.24, -0.67), (5.16, 3.75, -0.60), (7.53, 4.11, -0.37)):
                plane.append(add_sphere("Airliner_FlapTrackFairing", 0.23, (side * x, y, z), belly,
                                        segs=10, rings=8, scale=(0.68, 3.1, 0.84)))

    fin = airfoil("Airliner_VerticalFin", [
        (0.59, 7.04, 12.21, 0, 0.24), (1.96, 8.52, 12.31, 0, 0.21),
        (3.30, 9.19, 12.39, 0, 0.17), (3.65, 9.39, 12.40, 0, 0.155),
        (4.98, 10.08, 12.49, 0, 0.12), (5.48, 10.72, 12.46, 0, 0.05),
    ], livery, vertical=True)
    fin.data.materials.append(cyan)
    for polygon in fin.data.polygons[16:24]:
        polygon.material_index = 1
    plane.append(add_sphere("Airliner_Wingbox", 1.0, (0, -0.39, -0.78), belly,
                            segs=16 if lod else 24, rings=10, scale=(1.57, 4.13, 0.87)))

    def nacelle_shell(x, y, z, radii, material, label):
        n = 12 if lod else 28
        vertices = [(x + radius * math.cos(a * math.tau / n), y + longitudinal,
                     z + radius * math.sin(a * math.tau / n)) for longitudinal, radius in radii for a in range(n)]
        faces = []
        for j in range(len(radii) - 1):
            for k in range(n):
                n2 = (k + 1) % n
                faces.append((j * n + k, j * n + n2, (j + 1) * n + n2, (j + 1) * n + k))
        return add_surface(label, vertices, faces, material, smooth=True)

    for side, label in ((1, "Port"), (-1, "Starboard")):
        x, y, z = side * 4.13, -3.68, -1.64
        plane.append(add_box("Airliner_Pylon_" + label, (0.37, 2.04, 0.69), (x, -1.61, -0.89),
                             belly, rot=(-0.15, 0, 0), bevel=0.07 if not lod else 0))
        plane.append(nacelle_shell(x, y, z, [(0.06, 0.95), (0.34, 1.03), (1.35, 1.04), (2.54, 0.83), (2.91, 0.69)],
                                   body, "Airliner_Cowling_" + label))
        plane.append(nacelle_shell(x, y, z, [(0.73, 0.76), (0.17, 0.80), (0.03, 0.85),
                                   (0, 0.91), (0.06, 0.95)], alloy, "Airliner_IntakeLip_" + label))
        plane.append(add_cyl("Airliner_FanRecess_" + label, 0.78, 0.78, 0.09, segs, (x, y + 0.76, z),
                             ink, rot=(math.pi * 0.5, 0, 0)))
        plane.append(nacelle_shell(x, y, z, [(2.86, 0.68), (3.23, 0.59), (3.48, 0.47), (3.46, 0.38), (3.17, 0.47)],
                                   alloy, "Airliner_Exhaust_" + label))
        if not lod:
            blades = []
            for i in range(18):
                a = math.tau * i / 18
                vertices = [(x + r * math.cos(a + k), y + axial, z + r * math.sin(a + k))
                            for r, k, axial in ((0.17, 0.08, 0.66), (0.74, -0.30, 0.63),
                                                (0.75, -0.16, 0.65), (0.22, 0.24, 0.73))]
                blades.append(add_surface("Airliner_FanBlade", vertices, [(3, 2, 1, 0)], alloy))
            plane.append(join_details("Airliner_FanBlades_" + label, blades))
            plane.append(add_sphere("Airliner_FanSpinner_" + label, 0.23, (x, y + 0.60, z),
                                    ink, segs=14, rings=9, scale=(0.80, 1.55, 0.80)))

    for label, parts in planes.items():
        plane.append(join_details(label, parts))
    plane.append(fin)
    wing_red = (1, 0.045, 0.028)
    wing_green = (0.035, 0.98, 0.20)
    ice = (0.92, 0.98, 1)
    for label, color, pos in (
        ("NavLight_Port_Red", wing_red, (12.10, 3.81, 0.99)),
        ("NavLight_Starboard_Green", wing_green, (-12.10, 3.81, 0.99)),
        ("Beacon_Red_Top", wing_red, (0, -2.5, 1.54)),
        ("Beacon_Red_Bottom", wing_red, (0, -1.5, -1.64)),
        ("Strobe_White_Port", ice, (12.19, 4.17, 1.07)),
        ("Strobe_White_Starboard", ice, (-12.19, 4.17, 1.07)),
        ("Strobe_White_Tail", ice, (0, 12.94, 0.64)),
    ):
        mat = make_mat(label, color, 0.18, 0.06, emission=color, emission_strength=1.1)
        plane.append(add_sphere(label, 0.19 if lod else 0.15, pos, mat, segs=8, rings=6))

    return export_glb(os.path.join(OUT_DIR, "civilian_airliner" + ("_lod" if lod else "") + ".glb"), plane)


if __name__ == "__main__":
    for preset in BOAT_PRESETS:
        for is_lod in (False, True):
            build_boat(preset, is_lod)
    for is_lod in (False, True):
        build_airliner(is_lod)
