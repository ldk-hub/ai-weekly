#!/usr/bin/env python3
"""
Blender 5.3 Headless Automotive PBR Model Generator for Weekly Seoul (RayCity Edition)
Generates 5 detailed, UNBRANDED commercial-inspired 3D cars + 1 Seoul Blue City Bus
as smooth-shaded, curved-bodywork glTF Binary (.glb) assets with named wheel pivots
(Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR) and zero brand logos/emblems.

Output directory: site/public/models/cars/
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "site", "public", "models", "cars")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, color, metallic=0.0, roughness=0.5, coat=0.0, coat_rough=0.08,
                 emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def add_bevel(obj, width=0.035, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def create_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.0):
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
        add_bevel(obj, width=bevel, segments=2)
    else:
        set_smooth(obj)
    return obj


def create_lofted_shell(name, stations, mat, subsurf_levels=2):
    """
    Creates a smooth, curved symmetric automotive body shell from longitudinal cross-section stations.
    Each station: (y_pos, half_w_bottom, half_w_mid, half_w_belt, half_w_roof, z_bottom, z_mid, z_belt, z_roof)
    Note: Blender -Y exports to Three.js +Z (forward), Blender +Z exports to Three.js +Y (up)!
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    rings = []
    for st in stations:
        y, wb, wm, wbt, wr, zb, zm, zbt, zr = st
        # 10-point symmetric closed cross-section ring (counter-clockwise looking from +Y)
        pts = [
            (0.0, y, zb - 0.015),
            (wb, y, zb),
            (wm, y, zm),
            (wbt, y, zbt),
            (wr, y, zr - 0.025),
            (0.0, y, zr),
            (-wr, y, zr - 0.025),
            (-wbt, y, zbt),
            (-wm, y, zm),
            (-wb, y, zb),
        ]
        ring = [bm.verts.new(Vector(p)) for p in pts]
        rings.append(ring)

    n_ring = len(rings[0])
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    # Cap front (-Y, rings[0]) and rear (+Y, rings[-1]) cleanly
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


def create_detailed_wheel(name, loc, radius, width, tire_mat, rim_mat, brake_mat, caliper_mat, is_left=True):
    """
    Creates a detailed commercial multi-spoke alloy wheel with rounded tire tread,
    recessed alloy barrel, 5-Y twin spokes, brake rotor disc, and painted caliper!
    Parented under an empty hub at `loc` so Three.js rotates & steers cleanly around center.
    """
    hub = bpy.data.objects.new(name, None)
    hub.location = loc
    bpy.context.collection.objects.link(hub)

    # 1. Tire body (profiled smooth cylinder + bevel shoulders)
    tire_mesh = bpy.data.meshes.new(name + "_Tire")
    tire = bpy.data.objects.new(name + "_Tire", tire_mesh)
    bpy.context.collection.objects.link(tire)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=22,
        radius1=radius, radius2=radius, depth=width
    )
    bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"), verts=bm.verts)
    bm.to_mesh(tire_mesh)
    bm.free()
    tire.data.materials.append(tire_mat)
    add_bevel(tire, width=min(0.055, width * 0.16), segments=2)
    tire.parent = hub

    # 2. Recessed Rim Barrel + Machined Outer Rim Ring + Center Hub Cap (unbranded)
    rim_r = radius * 0.69
    sign_x = -1.0 if is_left else 1.0
    rim_mesh = bpy.data.meshes.new(name + "_Rim")
    rim = bpy.data.objects.new(name + "_Rim", rim_mesh)
    bpy.context.collection.objects.link(rim)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=22,
        radius1=rim_r, radius2=rim_r, depth=width * 0.80
    )
    bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"), verts=bm.verts)
    bm.to_mesh(rim_mesh)
    bm.free()
    rim.data.materials.append(brake_mat)
    set_smooth(rim)
    rim.parent = hub

    # Recessed outer metallic rim ring (torus lip tucked cleanly inside tire bead!)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=rim_r * 0.96,
        minor_radius=0.022,
        major_segments=24,
        minor_segments=8,
        location=(sign_x * width * 0.39, 0, 0),
        rotation=(0, math.pi * 0.5, 0),
    )
    outer_ring = bpy.context.active_object
    outer_ring.name = name + "_OuterLip"
    outer_ring.data.materials.append(rim_mat)
    set_smooth(outer_ring)
    outer_ring.parent = hub

    # Center hub cap (tucked cleanly inside rim dish!)
    hubcap = create_box(name + "_HubCap", (width * 0.14, rim_r * 0.34, rim_r * 0.34),
                        (sign_x * width * 0.35, 0, 0), mat=rim_mat, bevel=0.02)
    hubcap.parent = hub

    # 5 Twin-Spoke Recessed Alloy Rim Spokes (tucked cleanly INSIDE outer lip — no protruding edges!)
    for k in range(5):
        ang = (k / 5.0) * math.pi * 2.0
        for offset_a in (-0.11, 0.11):
            a = ang + offset_a
            cy = math.cos(a) * rim_r * 0.48
            cz = math.sin(a) * rim_r * 0.48
            sp = create_box(
                f"{name}_Spoke_{k}_{offset_a:.1f}",
                (width * 0.09, rim_r * 0.86, rim_r * 0.11),
                (sign_x * width * 0.36, cy, cz),
                rot=(a, 0, 0),
                mat=rim_mat,
                bevel=0.008,
            )
            sp.parent = hub

    # Painted Performance Brake Caliper tucked behind spokes
    cal = create_box(
        name + "_Caliper",
        (width * 0.22, rim_r * 0.30, rim_r * 0.46),
        (sign_x * width * 0.18, -rim_r * 0.46, rim_r * 0.14),
        mat=caliper_mat,
        bevel=0.015,
    )
    cal.parent = hub

    return hub


def add_common_car_details(spec, mats):
    """Adds sculpted side mirrors, grilles, LED headlights, taillight bar, Korean plate, exhausts & wheels."""
    L = spec["length"]
    W = spec["width"]
    z_floor = spec["z_floor"]
    z_belt = spec["z_belt"]
    wheel_r = spec["wheel_r"]
    wheel_w = spec["wheel_w"]
    wb_f = spec["wheel_y_front"]
    wb_r = spec["wheel_y_rear"]
    track_x = W * 0.485

    # 4 Independent Named Wheels (Blender -Y = Front, +Y = Rear)
    create_detailed_wheel("Wheel_FL", (-track_x, wb_f, wheel_r), wheel_r, wheel_w,
                          mats["tire"], mats["rim"], mats["brake"], mats["caliper"], is_left=True)
    create_detailed_wheel("Wheel_FR", (track_x, wb_f, wheel_r), wheel_r, wheel_w,
                          mats["tire"], mats["rim"], mats["brake"], mats["caliper"], is_left=False)
    create_detailed_wheel("Wheel_RL", (-track_x, wb_r, wheel_r), wheel_r, wheel_w,
                          mats["tire"], mats["rim"], mats["brake"], mats["caliper"], is_left=True)
    create_detailed_wheel("Wheel_RR", (track_x, wb_r, wheel_r), wheel_r, wheel_w,
                          mats["tire"], mats["rim"], mats["brake"], mats["caliper"], is_left=False)

    # Dark Fender Wheel-Arch Liners (adds deep realistic shadow inside wheel wells!)
    for wy in (wb_f, wb_r):
        for sx in (-1, 1):
            arch = create_box(f"WheelWell_{sx}_{wy:.1f}", (0.34, wheel_r * 2.15, wheel_r * 1.15),
                              (sx * (W * 0.43), wy, wheel_r * 1.12), mat=mats["trim"], bevel=0.04)

    # Aerodynamic Side Wing Mirrors
    mirror_y = spec.get("mirror_y", -0.58)
    mirror_z = z_belt + 0.05
    for sx in (-1, 1):
        create_box(f"MirrorStalk_{sx}", (0.14, 0.08, 0.07), (sx * (W * 0.47), mirror_y, mirror_z - 0.02), mat=mats["trim"])
        create_box(f"MirrorCap_{sx}", (0.24, 0.16, 0.12), (sx * (W * 0.55), mirror_y + 0.03, mirror_z + 0.02),
                   rot=(0, 0, sx * 0.16), mat=mats["paint"], bevel=0.035)

    # Front Lower Splitter & Recessed Grille (UNBRANDED — clean slat design, zero logo!)
    front_y = -L * 0.5
    create_box("FrontSplitter", (W * 0.94, 0.34, 0.08), (0, front_y + 0.16, z_floor - 0.01), mat=mats["carbon"], bevel=0.02)
    create_box("FrontGrille", (W * 0.58, 0.12, spec["grille_h"]),
               (0, front_y + 0.06, z_floor + spec["grille_z"]), mat=mats["grille"], bevel=0.02)
    for sx in (-1, 1):
        create_box(f"FrontIntake_{sx}", (W * 0.21, 0.14, spec["grille_h"] * 0.72),
                   (sx * W * 0.36, front_y + 0.12, z_floor + spec["grille_z"] * 0.88), mat=mats["grille"], bevel=0.02)

    # Commercial-Grade LED Headlights + Thin DRL Signature Blades (no emblem!)
    hl_z = z_floor + spec["headlight_z"]
    if spec["style"] == "suv":
        # Iconic round LED halo headlamps for boxy luxury SUV
        for sx in (-1, 1):
            create_box(f"HeadlampBezel_{sx}", (0.34, 0.10, 0.34), (sx * W * 0.36, front_y + 0.04, hl_z), mat=mats["trim"], bevel=0.05)
            create_box(f"HeadlampLED_{sx}", (0.24, 0.12, 0.24), (sx * W * 0.36, front_y + 0.02, hl_z), mat=mats["headlight"], bevel=0.06)
    elif spec["style"] == "hatch":
        # Modern parametric pixel-LED horizontal light strip (EV N-style!)
        create_box("FrontPixelStrip", (W * 0.86, 0.10, 0.11), (0, front_y + 0.06, hl_z), mat=mats["trim"], bevel=0.015)
        for k in range(-4, 5):
            if abs(k) <= 1:
                continue
            create_box(f"FrontPixel_{k}", (0.14, 0.12, 0.07), (k * 0.18, front_y + 0.04, hl_z), mat=mats["headlight"], bevel=0.01)
    elif spec["style"] == "taxi":
        # Full-width seamless horizon LED DRL bar (modern Korean sedan style!)
        create_box("HorizonDRL", (W * 0.84, 0.09, 0.055), (0, front_y + 0.05, hl_z + 0.07), mat=mats["headlight"], bevel=0.012)
        for sx in (-1, 1):
            create_box(f"LowerLamp_{sx}", (0.28, 0.10, 0.10), (sx * W * 0.34, front_y + 0.07, hl_z - 0.11), mat=mats["headlight"], bevel=0.02)
    else:
        # Sharp dual-blade sculpted LED DRL headlights (GT & Supercar!)
        for sx in (-1, 1):
            create_box(f"HeadlampHousing_{sx}", (0.46, 0.24, 0.13),
                       (sx * W * 0.35, front_y + 0.14, hl_z), rot=(0, 0, sx * -0.18), mat=mats["trim"], bevel=0.025)
            create_box(f"HeadlampBlade_{sx}", (0.42, 0.18, 0.065),
                       (sx * W * 0.35, front_y + 0.10, hl_z + 0.015), rot=(0, 0, sx * -0.18), mat=mats["headlight"], bevel=0.015)

    # Rear Diffuser + Full-Width Crimson LED Taillight Bar + Korean License Plate
    rear_y = L * 0.5
    create_box("RearDiffuser", (W * 0.90, 0.24, 0.20), (0, rear_y - 0.10, z_floor + 0.05), mat=mats["carbon"], bevel=0.025)
    for k in range(-2, 3):
        create_box(f"DiffuserFin_{k}", (0.04, 0.24, 0.17), (k * 0.24, rear_y - 0.06, z_floor + 0.04), mat=mats["trim"])

    tl_z = z_floor + spec["taillight_z"]
    create_box("TaillightHousing", (W * 0.88, 0.11, 0.16), (0, rear_y - 0.04, tl_z), mat=mats["trim"], bevel=0.02)
    create_box("TaillightBar", (W * 0.84, 0.13, 0.085), (0, rear_y - 0.01, tl_z), mat=mats["taillight"], bevel=0.015)

    # Clean Unbranded Korean License Plate (white for private, yellow for Seoul taxi!)
    plate_mat = mats["plate_taxi"] if spec["style"] == "taxi" else mats["plate_white"]
    create_box("RearPlate", (0.52, 0.04, 0.13), (0, rear_y + 0.01, z_floor + 0.28), mat=plate_mat, bevel=0.008)
    create_box("FrontPlate", (0.50, 0.04, 0.12), (0, front_y - 0.01, z_floor + 0.18), mat=plate_mat, bevel=0.008)

    # Chrome Dual / Quad Exhaust Pipes
    exhaust_xs = (-0.58, -0.44, 0.44, 0.58) if spec["style"] in ("coupe", "supercar") else (-0.54, 0.54)
    for idx, ex in enumerate(exhaust_xs):
        mesh = bpy.data.meshes.new(f"Exhaust_{idx}")
        obj = bpy.data.objects.new(f"Exhaust_{idx}", mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.055, radius2=0.062, depth=0.26)
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi * 0.5, 3, "X"), verts=bm.verts)
        bm.to_mesh(mesh)
        bm.free()
        obj.location = (ex, rear_y - 0.04, z_floor + 0.04)
        obj.data.materials.append(mats["chrome"])
        set_smooth(obj)

    # Style-Specific Spoilers & Signature Commercial Accessories
    if spec["style"] == "supercar":
        # Swan-neck Carbon GT Wing + Rear Engine Glass Slats
        wing_z = z_belt + 0.34
        create_box("GTWingBlade", (W * 0.96, 0.34, 0.055), (0, rear_y - 0.22, wing_z), rot=(-0.10, 0, 0), mat=mats["carbon"], bevel=0.015)
        for sx in (-1, 1):
            create_box(f"GTWingEndplate_{sx}", (0.045, 0.42, 0.24), (sx * W * 0.49, rear_y - 0.22, wing_z - 0.02), mat=mats["carbon"], bevel=0.01)
            create_box(f"GTWingPylon_{sx}", (0.06, 0.22, 0.36), (sx * 0.42, rear_y - 0.26, wing_z - 0.18), mat=mats["carbon"], bevel=0.01)
        for i in range(4):
            create_box(f"EngineLouver_{i}", (W * 0.54, 0.09, 0.03), (0, 0.65 + i * 0.26, z_belt + 0.09 - i * 0.03),
                       rot=(0.24, 0, 0), mat=mats["trim"])
    elif spec["style"] == "coupe":
        # Sculpted Fastback Carbon Lip Spoiler + Side Skirt Aero Accent
        create_box("LipSpoiler", (W * 0.84, 0.22, 0.06), (0, rear_y - 0.14, z_belt + 0.05), rot=(-0.18, 0, 0), mat=mats["carbon"], bevel=0.018)
        for sx in (-1, 1):
            create_box(f"SideSkirt_{sx}", (0.12, 2.35, 0.10), (sx * (W * 0.48), 0.02, z_floor + 0.02), mat=mats["carbon"], bevel=0.02)
    elif spec["style"] == "hatch":
        # Performance EV Aero Roof Wing + Crimson Lower Lip Accent (N-style!)
        create_box("RoofWing", (W * 0.80, 0.34, 0.075), (0, rear_y - 0.38, spec["z_roof"] + 0.02), rot=(-0.12, 0, 0), mat=mats["carbon"], bevel=0.02)
        create_box("FrontRedLip", (W * 0.88, 0.10, 0.045), (0, front_y + 0.04, z_floor - 0.035), mat=mats["accent_red"], bevel=0.01)
        for sx in (-1, 1):
            create_box(f"SideRedStripe_{sx}", (0.06, 2.30, 0.05), (sx * (W * 0.49), 0.02, z_floor + 0.01), mat=mats["accent_red"], bevel=0.01)
    elif spec["style"] == "suv":
        # Rear Spare Tire Case + Side Running Boards + Roof Rails!
        mesh = bpy.data.meshes.new("SpareTireCase")
        spare = bpy.data.objects.new("SpareTireCase", mesh)
        bpy.context.collection.objects.link(spare)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.42, radius2=0.42, depth=0.28)
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi * 0.5, 3, "X"), verts=bm.verts)
        bm.to_mesh(mesh)
        bm.free()
        spare.location = (0, rear_y + 0.10, z_floor + 0.68)
        spare.data.materials.append(mats["paint"])
        add_bevel(spare, width=0.045, segments=2)
        for sx in (-1, 1):
            create_box(f"RunningBoard_{sx}", (0.24, 2.45, 0.08), (sx * (W * 0.51), 0.0, z_floor - 0.04), mat=mats["chrome"], bevel=0.02)
            create_box(f"RoofRail_{sx}", (0.07, 2.35, 0.08), (sx * (W * 0.37), 0.25, spec["z_roof"] + 0.06), mat=mats["trim"], bevel=0.015)
    elif spec["style"] == "taxi":
        # Iconic Illuminated Seoul Taxi Roof Sign + Subtle Rear Aero Lip!
        create_box("TaxiRoofBase", (0.58, 0.26, 0.06), (0, 0.02, spec["z_roof"] + 0.02), mat=mats["trim"], bevel=0.015)
        create_box("TaxiRoofLamp", (0.52, 0.20, 0.18), (0, 0.02, spec["z_roof"] + 0.13), mat=mats["taxi_lamp"], bevel=0.04)
        create_box("TaxiLip", (W * 0.80, 0.18, 0.055), (0, rear_y - 0.12, z_belt + 0.04), rot=(-0.15, 0, 0), mat=mats["carbon"], bevel=0.015)


def join_mesh_list(objs, target_name, origin_loc=None):
    meshes = [o for o in objs if o and o.type == "MESH"]
    if not meshes:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    if origin_loc is not None:
        bpy.context.scene.cursor.location = Vector(origin_loc)
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return joined


def consolidate_car_hierarchy(wheel_names):
    """Joins static chassis parts into 1 mesh & each wheel into 1 centered mesh -> ultra-fast WebGL draw calls!"""
    wheel_obj_set = set()
    for wname in wheel_names:
        hub = bpy.data.objects.get(wname)
        if not hub:
            continue
        loc = tuple(hub.location)
        children = [o for o in bpy.context.scene.objects if o.parent == hub]
        for ch in children:
            # Bake world transform before unparenting
            mw = ch.matrix_world.copy()
            ch.parent = None
            ch.matrix_world = mw
        bpy.data.objects.remove(hub, do_unlink=True)
        wmesh = join_mesh_list(children, wname, origin_loc=loc)
        if wmesh:
            wheel_obj_set.add(wmesh)

    chassis_parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in wheel_obj_set]
    join_mesh_list(chassis_parts, "CarChassis", origin_loc=(0.0, 0.0, 0.0))


def make_korean_plate_image(name, is_taxi=False):
    """Generates a crisp, realistic Korean license plate texture (zero brand logos!) via NumPy."""
    import numpy as np
    W, H = 256, 64
    arr = np.ones((H, W, 4), dtype=np.float32)
    if is_taxi:
        arr[:, :, 0] = 0.96
        arr[:, :, 1] = 0.72
        arr[:, :, 2] = 0.06
    else:
        arr[:, :, 0] = 0.94
        arr[:, :, 1] = 0.95
        arr[:, :, 2] = 0.97
        # Iconic modern Korean hologram blue vertical strip on left edge
        arr[4:H-4, 4:24, 0] = 0.08
        arr[4:H-4, 4:24, 1] = 0.34
        arr[4:H-4, 4:24, 2] = 0.78

    # Crisp dark metal outer border
    arr[0:3, :, 0:3] = 0.12
    arr[H-3:H, :, 0:3] = 0.12
    arr[:, 0:3, 0:3] = 0.12
    arr[:, W-3:W, 0:3] = 0.12

    # Crisp 7-segment style digit glyphs ("345 8291" / "31 5024") — pure geometric, zero logos!
    FONT = {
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
        " ": ["000", "000", "000", "000", "000"],
    }
    text = "31-5024" if is_taxi else "348-8291"
    start_x = 34 if not is_taxi else 30
    cell_w, cell_h = 7, 7
    for idx, ch in enumerate(text):
        pat = FONT.get(ch, FONT[" "])
        ox = start_x + idx * (cell_w * 3 + 6)
        oy = 14
        for r, row in enumerate(pat):
            for c, bit in enumerate(row):
                if bit == "1":
                    y0 = H - 1 - (oy + (r + 1) * cell_h)
                    y1 = H - 1 - (oy + r * cell_h)
                    x0 = ox + c * cell_w
                    x1 = ox + (c + 1) * cell_w
                    arr[max(3, y0):min(H-3, y1), max(3, x0):min(W-3, x1), 0:3] = 0.06

    img = bpy.data.images.new(name, width=W, height=H, alpha=True)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def make_plate_mat(name, is_taxi=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = 0.25
    bsdf.inputs["Roughness"].default_value = 0.28
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = make_korean_plate_image(name + "_Img", is_taxi=is_taxi)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_cabin_interior(spec, mats):
    """Adds a realistic dark sculpted cabin interior visible behind semi-transparent glossy tinted glass!"""
    W = spec["width"]
    z_floor = spec["z_floor"]
    z_belt = spec["z_belt"]
    gs = spec["glass_stations"]
    if len(gs) < 4:
        return
    y_fb = gs[0][0]
    y_rb = gs[-1][0]
    mid_y = (y_fb + y_rb) * 0.5

    # Dark interior tub floor & center console
    create_box("CabinFloor", (W * 0.76, abs(y_rb - y_fb) * 0.92, 0.12), (0, mid_y, z_floor + 0.16), mat=mats["interior"], bevel=0.02)
    create_box("CenterConsole", (0.28, abs(y_rb - y_fb) * 0.65, 0.34), (0, mid_y - 0.08, z_floor + 0.38), mat=mats["interior"], bevel=0.03)

    # Sculpted Dashboard Cowl + Glowing Infotainment Display!
    dash_y = y_fb + 0.34
    create_box("DashboardCowl", (W * 0.72, 0.48, 0.32), (0, dash_y, z_belt - 0.12), mat=mats["interior"], bevel=0.04)
    create_box("InfotainmentScreen", (0.44, 0.04, 0.18), (0.04, dash_y + 0.18, z_belt + 0.04), rot=(0.2, 0, 0), mat=mats["screen"], bevel=0.01)

    # Driver Left-Side Steering Wheel (Korean left-hand drive!)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.17,
        minor_radius=0.022,
        major_segments=18,
        minor_segments=8,
        location=(-W * 0.21, dash_y + 0.28, z_belt - 0.02),
        rotation=(math.radians(68), 0, 0),
    )
    sw = bpy.context.active_object
    sw.name = "SteeringWheel"
    sw.data.materials.append(mats["interior"])
    set_smooth(sw)

    # Twin Contoured Front Sport Bucket Seats + Headrests
    seat_y = mid_y + 0.05
    for sx in (-1, 1):
        create_box(f"SeatBase_{sx}", (0.46, 0.48, 0.16), (sx * W * 0.21, seat_y, z_floor + 0.34), mat=mats["seat"], bevel=0.04)
        create_box(f"SeatBack_{sx}", (0.44, 0.16, 0.56), (sx * W * 0.21, seat_y + 0.22, z_floor + 0.64), rot=(-0.22, 0, 0), mat=mats["seat"], bevel=0.04)
        create_box(f"Headrest_{sx}", (0.24, 0.12, 0.18), (sx * W * 0.21, seat_y + 0.30, z_floor + 0.96), rot=(-0.15, 0, 0), mat=mats["seat"], bevel=0.03)


def add_greenhouse_pillars_and_roof(spec, mats):
    """
    Adds crisp sculpted painted Roof Cap, A-Pillars (windshield frame), B-Pillars (door post),
    C-Pillars (rear quarter frame), chrome/body door handles & side sill creases!
    Ensures the dark tinted windshield, side windows & rear glass stand out like real commercial cars!
    """
    gs = spec["glass_stations"]
    if len(gs) < 4:
        return

    # Key greenhouse profile stations: (y, wb, wm, wbt, wr, zb, zm, zbt, zr)
    st_fb = gs[0]     # windshield base
    st_ft = gs[1]     # windshield top / roof front
    st_rt = gs[-2]    # roof rear / rear glass top
    st_rb = gs[-1]    # rear glass base

    y_fb, w_fb, z_fb = st_fb[0], st_fb[3], st_fb[7]
    y_ft, w_ft, z_ft = st_ft[0], st_ft[4], st_ft[8]
    y_rt, w_rt, z_rt = st_rt[0], st_rt[4], st_rt[8]
    y_rb, w_rb, z_rb = st_rb[0], st_rb[3], st_rb[7]

    # 1. Painted Outer Roof Rails + Roof Cap with Recessed Dark Panoramic Sunroof!
    roof_len = max(0.5, abs(y_rt - y_ft))
    roof_mid_y = (y_ft + y_rt) * 0.5
    roof_w = (w_ft + w_rt) * 0.5
    roof_z = max(z_ft, z_rt) + 0.018

    # Left/Right painted roof frame rails + front/rear roof header bars (leaves glossy black sunroof center!)
    for sx in (-1, 1):
        create_box(f"RoofRailFrame_{sx}", (0.14, roof_len + 0.12, 0.065),
                   (sx * (roof_w - 0.04), roof_mid_y, roof_z - 0.01), mat=mats["paint"], bevel=0.022)
    create_box("RoofHeaderFront", (roof_w * 2.0, 0.22, 0.065), (0, y_ft + 0.06, z_ft + 0.012), mat=mats["paint"], bevel=0.02)
    create_box("RoofHeaderRear", (roof_w * 2.0, 0.26, 0.065), (0, y_rt - 0.06, z_rt + 0.012), mat=mats["paint"], bevel=0.02)
    create_box("PanoramicSunroof", (roof_w * 1.62, max(0.35, roof_len - 0.28), 0.045),
               (0, roof_mid_y, roof_z + 0.008), mat=mats["glass"], bevel=0.015)

    # Helper to place a sleek strut/pillar between two 3D points
    def add_pillar(pname, p0, p1, thick_x, thick_y, mat):
        v0 = Vector(p0)
        v1 = Vector(p1)
        mid = (v0 + v1) * 0.5
        d = v1 - v0
        length = d.length
        if length < 0.05:
            return
        quat = d.normalized().to_track_quat("Z", "X")
        p = create_box(pname, (thick_x, thick_y, length + 0.04), tuple(mid), mat=mat, bevel=0.018)
        p.rotation_mode = "QUATERNION"
        p.rotation_quaternion = quat

    # 2. Left & Right Sculpted Painted A-Pillars (framing the dark front windshield!)
    for sx in (-1, 1):
        add_pillar(
            f"APillar_{sx}",
            (sx * (w_fb + 0.01), y_fb, z_fb),
            (sx * (w_ft + 0.01), y_ft, z_ft + 0.01),
            0.095, 0.10, mats["paint"],
        )
        # 3. Left & Right Sculpted Painted C-Pillars (framing the side & rear windows!)
        c_thick = 0.24 if spec["style"] in ("coupe", "suv", "hatch") else 0.16
        add_pillar(
            f"CPillar_{sx}",
            (sx * (w_rt + 0.01), y_rt, z_rt + 0.01),
            (sx * (w_rb + 0.01), y_rb, z_rb),
            0.11, c_thick, mats["paint"],
        )
        # 4. Gloss Black B-Pillar separating front & rear side windows!
        mid_by = (y_ft + y_rt) * 0.5
        mid_bw = (w_ft + w_rt) * 0.5
        mid_bot_w = (w_fb + w_rb) * 0.5
        add_pillar(
            f"BPillar_{sx}",
            (sx * (mid_bot_w + 0.01), mid_by, (z_fb + z_rb) * 0.5),
            (sx * (mid_bw + 0.01), mid_by, (z_ft + z_rt) * 0.5),
            0.06, 0.11, mats["trim"],
        )

    # 5. Flush Modern Commercial Door Handles + Side Window Chrome Beltline Trim + Roof Shark-Fin Antenna + CHMSL!
    W = spec["width"]
    z_belt = spec["z_belt"]
    handle_ys = (0.05,) if spec["style"] in ("coupe", "supercar") else (-0.18, 0.72)
    for sx in (-1, 1):
        for idx, hy in enumerate(handle_ys):
            create_box(f"DoorHandle_{sx}_{idx}", (0.06, 0.20, 0.045),
                       (sx * (W * 0.485), hy, z_belt - 0.10), mat=mats["chrome"], bevel=0.01)
        # Sleek lower window chrome/black trim strip along side beltline
        belt_len = max(0.8, abs(y_rb - y_fb) * 0.88)
        belt_mid = (y_fb + y_rb) * 0.5
        create_box(f"WindowBeltTrim_{sx}", (0.055, belt_len, 0.038),
                   (sx * ((w_fb + w_rb) * 0.5 + 0.025), belt_mid, (z_fb + z_rb) * 0.5 + 0.01),
                   mat=mats["chrome"], bevel=0.01)

    # Shark-fin roof antenna & high-mount rear brake LED bar (CHMSL)
    create_box("SharkFinAntenna", (0.04, 0.18, 0.08), (0, y_rt - 0.12, z_rt + 0.055), rot=(-0.28, 0, 0), mat=mats["paint"], bevel=0.01)
    create_box("RearCHMSL", (0.48, 0.05, 0.032), (0, y_rt - 0.02, z_rt - 0.015), mat=mats["taillight"], bevel=0.008)

    # Sculpted Fender Wheel-Arch Brow Flares (tucked neatly around wheel opening without covering alloy rims!)
    wheel_r = spec["wheel_r"]
    for wy in (spec["wheel_y_front"], spec["wheel_y_rear"]):
        for sx in (-1, 1):
            bpy.ops.mesh.primitive_torus_add(
                major_radius=wheel_r * 1.18,
                minor_radius=0.030,
                major_segments=20,
                minor_segments=8,
                location=(sx * (W * 0.435), wy, wheel_r * 1.04),
                rotation=(0, math.pi * 0.5, 0),
            )
            flare = bpy.context.active_object
            flare.name = f"ArchFlare_{sx}_{wy:.1f}"
            for v in flare.data.vertices:
                if v.co.x > 0.02:
                    v.co.x = 0.02
            flare.data.materials.append(mats["trim"] if spec["style"] in ("suv", "hatch") else mats["paint"])
            set_smooth(flare)


def build_and_export_car(spec):
    clear_scene()
    mats = {
        "paint": make_pbr_mat("CarPaint", spec["body_rgb"], metallic=spec.get("metallic", 0.78), roughness=spec.get("roughness", 0.11), coat=1.0, coat_rough=0.04),
        "glass": make_pbr_mat("CarGlass", (0.02, 0.04, 0.065), metallic=0.18, roughness=0.03, coat=1.0, coat_rough=0.02, alpha=0.52),
        "interior": make_pbr_mat("CabinInterior", (0.04, 0.042, 0.048), metallic=0.08, roughness=0.78),
        "seat": make_pbr_mat("LeatherSeat", (0.09, 0.085, 0.085), metallic=0.05, roughness=0.62),
        "screen": make_pbr_mat("DashScreen", (0.12, 0.55, 0.92), emission=(0.18, 0.62, 1.0), emission_strength=1.4),
        "trim": make_pbr_mat("GlossTrim", (0.04, 0.045, 0.055), metallic=0.38, roughness=0.22),
        "carbon": make_pbr_mat("CarbonFiber", (0.07, 0.08, 0.095), metallic=0.48, roughness=0.28, coat=0.7),
        "grille": make_pbr_mat("FrontGrille", (0.02, 0.025, 0.03), metallic=0.32, roughness=0.42),
        "chrome": make_pbr_mat("Chrome", (0.88, 0.90, 0.92), metallic=0.98, roughness=0.08),
        "tire": make_pbr_mat("RubberTire", (0.038, 0.040, 0.044), metallic=0.02, roughness=0.88),
        "rim": make_pbr_mat("AlloyRim", spec["rim_rgb"], metallic=0.94, roughness=0.14),
        "brake": make_pbr_mat("BrakeRotor", (0.30, 0.32, 0.35), metallic=0.84, roughness=0.34),
        "caliper": make_pbr_mat("BrakeCaliper", spec["caliper_rgb"], metallic=0.58, roughness=0.22, coat=0.8),
        "headlight": make_pbr_mat("LEDHeadlight", (0.96, 0.99, 1.0), metallic=0.1, roughness=0.06, emission=(0.94, 0.98, 1.0), emission_strength=4.2),
        "taillight": make_pbr_mat("LEDTaillight", (0.92, 0.05, 0.07), metallic=0.15, roughness=0.10, emission=(1.0, 0.08, 0.08), emission_strength=3.2),
        "plate_white": make_plate_mat("KoreanPlate", is_taxi=False),
        "plate_taxi": make_plate_mat("TaxiPlate", is_taxi=True),
        "accent_red": make_pbr_mat("AccentRed", (0.88, 0.10, 0.12), metallic=0.45, roughness=0.22, coat=0.85),
        "taxi_lamp": make_pbr_mat("TaxiLamp", (1.0, 0.90, 0.35), metallic=0.05, roughness=0.18, emission=(1.0, 0.85, 0.25), emission_strength=2.8),
    }

    # 1. Sculpted Curved LOWER Automotive Bodywork Shell (clamped cleanly to beltline so dark glass greenhouse is 100% exposed!)
    lower_stations = []
    for (y, wb, wm, wbt, wr, zb, zm, zbt, zr) in spec["body_stations"]:
        lower_stations.append((y, wb, wm, wbt, wbt * 0.88, zb, zm, zbt, zbt + 0.035))
    create_lofted_shell("CarBodyLower", lower_stations, mats["paint"], subsurf_levels=2)

    # 2. Dark Sculpted Cabin Interior (Dashboard, Steering Wheel, Sport Bucket Seats & Headrests!)
    add_cabin_interior(spec, mats)

    # 3. Crisp Sculpted Semi-Transparent Glossy Tinted Glass Greenhouse!
    create_lofted_shell("CarGreenhouse", spec["glass_stations"], mats["glass"], subsurf_levels=1)

    # 4. Painted Roof Rails, Panoramic Sunroof, Crisp A/B/C Pillars, Wheel-Arch Flares & Door Handles!
    add_greenhouse_pillars_and_roof(spec, mats)

    # 5. Commercial-Grade Trim, Grilles, Headlights, Taillights, Korean Plates, Exhausts & 4 Recessed Deep-Dish Wheels
    add_common_car_details(spec, mats)
    consolidate_car_hierarchy(["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"])

    out_path = os.path.join(OUT_DIR, f"{spec['id']}.glb")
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
    print(f"[Blender] Exported {out_path} ({size_kb:.1f} KB)")


def build_and_export_seoul_bus():
    """Exports a clean, unbranded modern Korean Seoul Blue City Bus (.glb) for realistic AI traffic!"""
    clear_scene()
    blue_paint = make_pbr_mat("SeoulBusBlue", (0.08, 0.28, 0.72), metallic=0.35, roughness=0.26, coat=0.85)
    white_roof = make_pbr_mat("BusRoof", (0.86, 0.88, 0.90), metallic=0.12, roughness=0.48)
    glass = make_pbr_mat("BusGlass", (0.04, 0.07, 0.11), metallic=0.82, roughness=0.06, coat=1.0)
    trim = make_pbr_mat("BusTrim", (0.08, 0.09, 0.11), metallic=0.25, roughness=0.42)
    tire = make_pbr_mat("BusTire", (0.05, 0.05, 0.055), metallic=0.02, roughness=0.88)
    rim = make_pbr_mat("BusRim", (0.72, 0.75, 0.78), metallic=0.85, roughness=0.24)
    head = make_pbr_mat("BusHead", (1.0, 0.98, 0.92), emission=(1.0, 0.96, 0.85), emission_strength=3.0)
    tail = make_pbr_mat("BusTail", (0.9, 0.08, 0.08), emission=(1.0, 0.1, 0.1), emission_strength=2.4)
    dest = make_pbr_mat("BusDestLED", (0.98, 0.56, 0.08), emission=(1.0, 0.55, 0.05), emission_strength=2.2)

    # Smooth beveled bus body (8.2m long, 2.45m wide, 2.95m tall)
    create_box("BusLower", (2.42, 8.15, 1.35), (0, 0, 1.06), mat=blue_paint, bevel=0.14)
    create_box("BusGlassBand", (2.38, 7.95, 1.15), (0, 0, 2.12), mat=glass, bevel=0.08)
    create_box("BusRoof", (2.36, 7.90, 0.34), (0, 0, 2.84), mat=white_roof, bevel=0.10)
    create_box("BusAC", (1.55, 3.10, 0.28), (0, -0.35, 3.10), mat=white_roof, bevel=0.06)
    create_box("BusDestSign", (1.35, 0.08, 0.26), (0, -4.02, 2.52), mat=dest, bevel=0.01)
    for sx in (-0.82, 0.82):
        create_box(f"BusHL_{sx}", (0.36, 0.10, 0.20), (sx, -4.08, 0.82), mat=head, bevel=0.02)
        create_box(f"BusTL_{sx}", (0.32, 0.10, 0.36), (sx, 4.08, 0.96), mat=tail, bevel=0.02)
    for wy in (-2.45, 2.35):
        for sx, is_l in ((-1.15, True), (1.15, False)):
            create_detailed_wheel(f"BusWheel_{wy:.0f}_{sx:.0f}", (sx, wy, 0.52), 0.52, 0.36, tire, rim, trim, trim, is_left=is_l)
    consolidate_car_hierarchy(["BusWheel_-2_-1", "BusWheel_-2_1", "BusWheel_2_-1", "BusWheel_2_1"])

    out_path = os.path.join(OUT_DIR, "seoul-bus.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[Blender] Exported {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")


# =========================================================================
# 5 Unbranded Commercial-Inspired Automotive Specifications
# Station tuple: (y, wb, wm, wbt, wr, zb, zm, zbt, zr)
# =========================================================================
CAR_SPECS = [
    # 1. RAY-GT Coupe (Unbranded Korean Fastback Sports GT — Stinger/Taycan proportions)
    {
        "id": "ray-gt",
        "style": "coupe",
        "body_rgb": (0.76, 0.07, 0.12),   # Metallic Crimson Red
        "rim_rgb": (0.82, 0.84, 0.87),
        "caliper_rgb": (0.92, 0.14, 0.10),
        "length": 4.78, "width": 2.02, "z_floor": 0.24, "z_belt": 0.92, "z_roof": 1.38,
        "wheel_r": 0.38, "wheel_w": 0.31, "wheel_y_front": -1.46, "wheel_y_rear": 1.44,
        "grille_h": 0.26, "grille_z": 0.22, "headlight_z": 0.48, "taillight_z": 0.62, "mirror_y": -0.56,
        "body_stations": [
            (-2.39, 0.72, 0.84, 0.78, 0.58, 0.24, 0.42, 0.62, 0.66),
            (-2.12, 0.88, 0.98, 0.92, 0.74, 0.22, 0.50, 0.78, 0.82),
            (-1.46, 0.94, 1.03, 0.96, 0.80, 0.22, 0.56, 0.88, 0.91),
            (-0.82, 0.92, 0.99, 0.94, 0.78, 0.22, 0.58, 0.92, 0.96),
            (-0.22, 0.92, 0.99, 0.93, 0.68, 0.22, 0.58, 0.93, 1.36),
            (0.45,  0.93, 1.01, 0.95, 0.66, 0.22, 0.58, 0.95, 1.38),
            (1.18,  0.96, 1.05, 0.98, 0.72, 0.22, 0.60, 0.98, 1.24),
            (1.88,  0.94, 1.02, 0.94, 0.78, 0.24, 0.62, 0.98, 1.02),
            (2.39,  0.76, 0.88, 0.82, 0.66, 0.28, 0.58, 0.94, 0.96),
        ],
        "glass_stations": [
            (-0.86, 0.72, 0.76, 0.74, 0.64, 0.88, 0.91, 0.93, 0.94),
            (-0.18, 0.76, 0.80, 0.76, 0.62, 0.88, 1.05, 1.24, 1.33),
            (0.50,  0.76, 0.80, 0.75, 0.60, 0.88, 1.06, 1.26, 1.35),
            (1.32,  0.76, 0.79, 0.74, 0.62, 0.90, 1.02, 1.14, 1.18),
            (1.84,  0.72, 0.74, 0.70, 0.60, 0.92, 0.96, 0.99, 1.00),
        ],
    },
    # 2. SEOUL-N EV (Unbranded Modern Performance Electric Hatch/Crossover — IONIQ 5 N inspired)
    {
        "id": "seoul-n",
        "style": "hatch",
        "body_rgb": (0.28, 0.52, 0.78),   # Matte-Metallic Performance Sky Blue
        "metallic": 0.42, "roughness": 0.26,
        "rim_rgb": (0.14, 0.16, 0.19),
        "caliper_rgb": (0.94, 0.12, 0.12),
        "length": 4.66, "width": 2.04, "z_floor": 0.26, "z_belt": 1.02, "z_roof": 1.56,
        "wheel_r": 0.40, "wheel_w": 0.32, "wheel_y_front": -1.48, "wheel_y_rear": 1.48,
        "grille_h": 0.24, "grille_z": 0.20, "headlight_z": 0.58, "taillight_z": 0.68, "mirror_y": -0.62,
        "body_stations": [
            (-2.33, 0.82, 0.92, 0.88, 0.72, 0.26, 0.48, 0.78, 0.82),
            (-1.95, 0.94, 1.02, 0.96, 0.80, 0.24, 0.58, 0.92, 0.96),
            (-1.42, 0.96, 1.04, 0.98, 0.82, 0.24, 0.62, 0.99, 1.02),
            (-0.78, 0.95, 1.02, 0.97, 0.80, 0.24, 0.64, 1.02, 1.06),
            (-0.18, 0.95, 1.02, 0.96, 0.74, 0.24, 0.64, 1.04, 1.54),
            (0.62,  0.96, 1.03, 0.97, 0.74, 0.24, 0.64, 1.05, 1.56),
            (1.52,  0.97, 1.04, 0.98, 0.74, 0.24, 0.66, 1.06, 1.50),
            (2.05,  0.94, 1.01, 0.95, 0.78, 0.26, 0.66, 1.04, 1.24),
            (2.33,  0.82, 0.90, 0.86, 0.74, 0.30, 0.62, 0.98, 1.02),
        ],
        "glass_stations": [
            (-0.82, 0.76, 0.80, 0.78, 0.68, 0.98, 1.02, 1.04, 1.05),
            (-0.12, 0.80, 0.84, 0.80, 0.68, 0.98, 1.20, 1.42, 1.50),
            (0.68,  0.80, 0.84, 0.80, 0.68, 0.98, 1.22, 1.44, 1.52),
            (1.56,  0.80, 0.83, 0.78, 0.68, 1.00, 1.20, 1.38, 1.46),
            (2.04,  0.76, 0.78, 0.74, 0.66, 1.02, 1.12, 1.18, 1.20),
        ],
    },
    # 3. HAN-V12 Spyder (Unbranded Low-Slung Mid-Engine Exotic Supercar)
    {
        "id": "han-v12",
        "style": "supercar",
        "body_rgb": (0.92, 0.68, 0.04),   # Metallic Giallo Gold Yellow
        "rim_rgb": (0.12, 0.13, 0.15),
        "caliper_rgb": (0.96, 0.76, 0.06),
        "length": 4.72, "width": 2.12, "z_floor": 0.18, "z_belt": 0.82, "z_roof": 1.20,
        "wheel_r": 0.37, "wheel_w": 0.34, "wheel_y_front": -1.42, "wheel_y_rear": 1.40,
        "grille_h": 0.22, "grille_z": 0.16, "headlight_z": 0.42, "taillight_z": 0.56, "mirror_y": -0.68,
        "body_stations": [
            (-2.36, 0.76, 0.88, 0.82, 0.62, 0.18, 0.32, 0.48, 0.52),
            (-1.98, 0.94, 1.04, 0.98, 0.78, 0.18, 0.44, 0.68, 0.72),
            (-1.38, 0.98, 1.07, 1.00, 0.82, 0.18, 0.48, 0.78, 0.81),
            (-0.88, 0.96, 1.04, 0.98, 0.78, 0.18, 0.50, 0.82, 0.85),
            (-0.14, 0.96, 1.05, 0.98, 0.64, 0.18, 0.50, 0.84, 1.19),
            (0.42,  0.98, 1.08, 1.02, 0.66, 0.18, 0.52, 0.88, 1.18),
            (1.12,  1.02, 1.10, 1.04, 0.78, 0.18, 0.54, 0.92, 0.98),
            (1.88,  0.98, 1.06, 1.00, 0.84, 0.20, 0.56, 0.92, 0.94),
            (2.36,  0.82, 0.92, 0.88, 0.74, 0.24, 0.52, 0.88, 0.90),
        ],
        "glass_stations": [
            (-0.94, 0.74, 0.78, 0.74, 0.62, 0.78, 0.81, 0.83, 0.84),
            (-0.14, 0.78, 0.82, 0.74, 0.58, 0.78, 0.96, 1.12, 1.17),
            (0.42,  0.78, 0.82, 0.74, 0.58, 0.80, 0.96, 1.10, 1.15),
            (1.06,  0.74, 0.78, 0.72, 0.62, 0.84, 0.90, 0.94, 0.95),
        ],
    },
    # 4. SEOUL-G SUV (Unbranded Boxy Luxury Off-Road Urban SUV — G-Class/Defender proportions)
    {
        "id": "seoul-g",
        "style": "suv",
        "body_rgb": (0.06, 0.07, 0.09),   # Obsidian Metallic Black
        "metallic": 0.65, "roughness": 0.18,
        "rim_rgb": (0.76, 0.79, 0.83),
        "caliper_rgb": (0.88, 0.14, 0.12),
        "length": 4.74, "width": 2.08, "z_floor": 0.38, "z_belt": 1.18, "z_roof": 1.92,
        "wheel_r": 0.45, "wheel_w": 0.34, "wheel_y_front": -1.48, "wheel_y_rear": 1.44,
        "grille_h": 0.40, "grille_z": 0.44, "headlight_z": 0.56, "taillight_z": 0.54, "mirror_y": -0.58,
        "body_stations": [
            (-2.37, 0.88, 0.96, 0.94, 0.84, 0.38, 0.64, 1.06, 1.10),
            (-2.05, 0.98, 1.05, 1.00, 0.88, 0.36, 0.72, 1.14, 1.16),
            (-1.42, 0.98, 1.06, 1.00, 0.88, 0.36, 0.74, 1.16, 1.18),
            (-0.76, 0.96, 1.04, 0.99, 0.86, 0.36, 0.74, 1.18, 1.22),
            (-0.46, 0.96, 1.04, 0.98, 0.84, 0.36, 0.74, 1.18, 1.88),
            (0.45,  0.96, 1.04, 0.98, 0.84, 0.36, 0.74, 1.18, 1.92),
            (1.65,  0.96, 1.04, 0.98, 0.84, 0.36, 0.74, 1.18, 1.90),
            (2.24,  0.94, 1.02, 0.96, 0.82, 0.38, 0.74, 1.16, 1.84),
            (2.37,  0.88, 0.94, 0.90, 0.78, 0.40, 0.72, 1.12, 1.72),
        ],
        "glass_stations": [
            (-0.72, 0.82, 0.86, 0.84, 0.78, 1.16, 1.20, 1.22, 1.24),
            (-0.42, 0.84, 0.88, 0.86, 0.78, 1.16, 1.44, 1.74, 1.84),
            (0.50,  0.84, 0.88, 0.86, 0.78, 1.16, 1.46, 1.76, 1.86),
            (1.68,  0.84, 0.88, 0.86, 0.78, 1.16, 1.46, 1.74, 1.84),
            (2.26,  0.80, 0.84, 0.82, 0.76, 1.18, 1.42, 1.66, 1.76),
        ],
    },
    # 5. TAXI-TURBO (Unbranded Modern Korean Mid-Size Sedan Turbo Taxi — Sonata/Grandeur proportions)
    {
        "id": "taxi-turbo",
        "style": "taxi",
        "body_rgb": (0.92, 0.34, 0.04),   # Iconic Seoul Haechi Orange Metallic
        "rim_rgb": (0.84, 0.86, 0.88),
        "caliper_rgb": (0.94, 0.22, 0.08),
        "length": 4.86, "width": 1.98, "z_floor": 0.24, "z_belt": 0.94, "z_roof": 1.44,
        "wheel_r": 0.37, "wheel_w": 0.29, "wheel_y_front": -1.46, "wheel_y_rear": 1.46,
        "grille_h": 0.28, "grille_z": 0.22, "headlight_z": 0.52, "taillight_z": 0.64, "mirror_y": -0.58,
        "body_stations": [
            (-2.43, 0.76, 0.86, 0.82, 0.64, 0.24, 0.44, 0.68, 0.72),
            (-2.08, 0.90, 0.98, 0.93, 0.76, 0.23, 0.52, 0.84, 0.88),
            (-1.46, 0.93, 1.00, 0.95, 0.78, 0.23, 0.56, 0.91, 0.94),
            (-0.82, 0.92, 0.98, 0.94, 0.78, 0.23, 0.58, 0.94, 0.98),
            (-0.18, 0.92, 0.98, 0.93, 0.70, 0.23, 0.58, 0.95, 1.42),
            (0.56,  0.92, 0.98, 0.94, 0.68, 0.23, 0.58, 0.96, 1.44),
            (1.36,  0.94, 1.00, 0.95, 0.72, 0.23, 0.60, 0.98, 1.28),
            (1.96,  0.92, 0.98, 0.93, 0.78, 0.25, 0.62, 1.00, 1.04),
            (2.43,  0.78, 0.88, 0.83, 0.68, 0.28, 0.58, 0.96, 0.98),
        ],
        "glass_stations": [
            (-0.84, 0.74, 0.78, 0.76, 0.66, 0.90, 0.94, 0.96, 0.97),
            (-0.14, 0.78, 0.82, 0.78, 0.64, 0.90, 1.12, 1.32, 1.39),
            (0.60,  0.78, 0.82, 0.78, 0.64, 0.90, 1.14, 1.34, 1.41),
            (1.42,  0.76, 0.80, 0.74, 0.64, 0.92, 1.06, 1.18, 1.22),
            (1.88,  0.72, 0.75, 0.70, 0.62, 0.94, 0.98, 1.01, 1.02),
        ],
    },
]


def main():
    for spec in CAR_SPECS:
        build_and_export_car(spec)
    build_and_export_seoul_bus()
    print("[Blender] All 5 unbranded commercial cars + 1 Seoul Blue City Bus exported cleanly!")


if __name__ == "__main__":
    main()
