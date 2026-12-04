# Extra renders, loaded by render.py (shares its helpers: material, prism, render_to, set_view, frame, ...).
#   blender -b --factory-startup -P tools/blender/render.py -- icons | barrels | traps | yard | extras [--draft]
#   cannon/icon-<id>            the cannon picker icons (256 x 256, three-quarter view, the whole gun)
#   cannon/barrel-<id>-<el>     the in-game barrel of each cannon type in each element colour (80 x 70 box, pivot 40,60,
#                               seen from straight above: the game turns it with the aim)
#   trap/<kind>                 trap sprites (see TRAP_BOX: game units each picture covers)
#   cannon/yard-left, -right    the gun emplacement either side of the cannon (crates, shot, kegs, sandbags)
from mathutils import Vector

CANNON_IDS = ['standard', 'gatling', 'shotgun', 'sniper', 'splitter']
ICON_TRIM = {'standard': '#35E0B8', 'gatling': '#FFC83D', 'shotgun': '#FF8A3A', 'sniper': '#7FD8FF', 'splitter': '#A88BFF'}
U = 1 / 25   # game units -> blender units


def _mats():
    return dict(
        body=material('ex_iron', '#3E4560', rough=0.32, metal=0.85, coat=0.3),
        wood=material('ex_wood', '#8A5A33', color2='#6A4024', rough=0.75, noise_bump=0.25, world_scale=True),
        wood2=material('ex_wood2', '#A8743F', rough=0.7, noise_bump=0.2),
        iron=material('ex_iron2', '#3A3F55', rough=0.4, metal=0.8),
        bolt=material('ex_bolt', '#C9D0DC', rough=0.3, metal=0.9),
        brass=material('ex_brass', '#D8A44A', rough=0.3, metal=0.9, coat=0.3),
    )


def _cyl_y(y0, y1, r0, r1, mat, x=0.0, z=0.0, v=32):
    """a tube along +y (towards the top of the screen in a top-down view) from y0 to y1, radius r0 -> r1 (game units)"""
    mid = (y0 + y1) / 2
    if r0 == r1: bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r0 * U, depth=(y1 - y0) * U, location=(x * U, mid * U, z * U), rotation=(-math.pi / 2, 0, 0))
    else: bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r0 * U, radius2=r1 * U, depth=(y1 - y0) * U, location=(x * U, mid * U, z * U), rotation=(-math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.02; bv.segments = 3
    return o


def _ring_y(y, r, w, mat, x=0.0, z=0.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=r * U, minor_radius=w * U, major_segments=40, minor_segments=10, location=(x * U, y * U, z * U), rotation=(-math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    return o


def _group(objs, rz=0.0, sx=0.0):
    """turns a set of objects together about the origin (degrees) - used to fan barrels"""
    root = bpy.data.objects.new('grp', None); bpy.context.scene.collection.objects.link(root)
    for o in objs: o.parent = root
    root.rotation_euler = (0, 0, math.radians(rz)); root.location.x = sx * U
    return root


def build_barrel(cid, trim, M, z=14):
    """the barrel of cannon type cid, muzzle towards +y, its pivot (the trunnions) at the origin; returns its objects"""
    made = []

    def add(fn, *a, **k):
        o = fn(*a, **k); made.append(o); return o

    body = M['body']
    # breech and trunnions, shared by all
    bpy.ops.mesh.primitive_uv_sphere_add(radius=4.2 * U, segments=20, ring_count=10, location=(0, -12.5 * U, z * U))
    o = bpy.context.active_object; o.data.materials.append(body); bpy.ops.object.shade_smooth(); made.append(o)
    add(_cyl_y, -9.5, -6, 8, 12.5, body, z=z)
    add(_cyl_y, -6, 7, 12.5, 12.5, body, z=z)
    add(_ring_y, -5.5, 12.4, 1.6, trim, z=z)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=3.4 * U, depth=7 * U, location=(side * 15 * U, 0, z * U), rotation=(0, math.pi / 2, 0))
        o = bpy.context.active_object; o.data.materials.append(body); bpy.ops.object.shade_smooth(); made.append(o)

    def tube(x0, length, r0, r1, rz=0.0, muzzle=True, rings=(0.35,)):
        parts = [_cyl_y(7, 7 + length, r0, r1, body, x=x0, z=z)]
        for f in rings: parts.append(_ring_y(7 + length * f, r0 - (r0 - r1) * f + 0.4, 1.3, trim, x=x0, z=z))
        if muzzle:
            parts.append(_cyl_y(7 + length, 7 + length + 6, r1, r1 + 2.5, body, x=x0, z=z))
            parts.append(_cyl_y(7 + length + 6, 7 + length + 9, r1 + 3, r1 + 3, trim, x=x0, z=z))
        if rz: _group(parts, rz)
        made.extend(parts)

    if cid == 'standard':
        tube(0, 37, 11.2, 8, rings=(0.38,))
    elif cid == 'gatling':   # two barrels side by side, clamped by bands
        for side in (-1, 1): tube(side * 6.2, 38, 5.6, 4.8, rings=())
        for y in (16, 30): made.append(add(_ring_y, y, 13, 2.0, trim, z=z))
        for y in (16, 30):
            o = prism('band', [(-12.5 * U, -(y - 1.5) * U), (12.5 * U, -(y - 1.5) * U), (12.5 * U, -(y + 1.5) * U), (-12.5 * U, -(y + 1.5) * U)], 2 * U, bevel=0.01)
            o.location.z = (z - 1) * U; o.data.materials.append(M['iron']); made.append(o)
    elif cid == 'shotgun':   # three short barrels in a fan
        for a in (-20, 0, 20): tube(0, 26, 6.8, 6.2, rz=a, rings=(0.5,))
    elif cid == 'sniper':   # one long thin barrel with a scope and a muzzle brake
        tube(0, 46, 8.5, 5.6, rings=(0.25, 0.6))
        made.append(add(_cyl_y, 4, 24, 3.2, 3.2, M['iron'], x=9.5, z=z + 7))
        for y in (4, 24): made.append(add(_cyl_y, y - 1.5, y + 1.5, 4.2, 4.2, trim, x=9.5, z=z + 7))
        for y in (8, 20):
            o = prism('mount', [(5 * U, -(y - 1.5) * U), (9.5 * U, -(y - 1.5) * U), (9.5 * U, -(y + 1.5) * U), (5 * U, -(y + 1.5) * U)], 7 * U, bevel=0.005)
            o.location.z = z * U; o.data.materials.append(M['iron']); made.append(o)
    elif cid == 'splitter':   # one barrel that forks into two
        made.append(add(_cyl_y, 7, 30, 11, 9.5, body, z=z))
        made.append(add(_ring_y, 18, 11, 1.4, trim, z=z))
        made.append(add(_cyl_y, 27, 34, 11.5, 11.5, trim, z=z))
        for a in (-16, 16):
            parts = [_cyl_y(30, 52, 5.8, 5.2, body, z=z), _cyl_y(52, 56, 6.6, 6.6, trim, z=z)]
            _group(parts, a)
            made.extend(parts)
    return made


def render_barrels(sc):
    """cannon/barrel-<id>-<el>: same box as cannon/barrel (80 x 70 game units, pivot 40,60), from straight above"""
    M = _mats()
    set_view(sc, 0, False)
    for el, col in CANNON_PAL.items():
        trim = material('trim_' + el, col, rough=0.25, metal=0.6, coat=0.5, emit=col if el == 'fire' else None, emit_strength=0.6)
        for cid in CANNON_IDS:
            clear_objects()
            sc.render.resolution_x, sc.render.resolution_y = 240, 210
            sc.camera.data.ortho_scale = 80 * U
            sc.camera.data.shift_y = 25 / 80
            build_barrel(cid, trim, M)
            render_to(sc, f'cannon/barrel-{cid}-{el}')
    set_view(sc, TILT, True); sc.camera.data.shift_y = 0


def render_icons(sc):
    """cannon/icon-<id>: the whole gun - plank platform, carriage, wheels, its own barrel - in a three-quarter view"""
    M = _mats()
    for cid in CANNON_IDS:
        clear_objects()
        set_view(sc, math.radians(52), True)
        sc.render.resolution_x = sc.render.resolution_y = 256
        sc.camera.data.ortho_scale = 120 * U
        sc.camera.data.shift_y = 0.06
        trim = material('icon_trim_' + cid, ICON_TRIM[cid], rough=0.25, metal=0.6, coat=0.5)
        objs = []
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=34 * U, depth=8 * U, location=(0, 0, 4 * U))
        o = bpy.context.active_object; o.data.materials.append(M['wood']); bpy.ops.object.shade_smooth(); objs.append(o)
        bpy.ops.mesh.primitive_torus_add(major_radius=34 * U, minor_radius=2 * U, major_segments=64, minor_segments=8, location=(0, 0, 8 * U))
        o = bpy.context.active_object; o.data.materials.append(M['iron']); objs.append(o)
        for side in (-1, 1):   # carriage cheeks and spoked wheels
            o = prism('cheek', [(side * 11 * U, 14 * U), (side * 18 * U, 14 * U), (side * 18 * U, -12 * U), (side * 14 * U, -26 * U), (side * 8 * U, -26 * U), (side * 11 * U, -12 * U)], 16 * U, bevel=0.03)
            o.location.z = 8 * U; o.data.materials.append(M['wood']); objs.append(o)
            bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=15 * U, depth=5 * U, location=(side * 24 * U, 0, 16 * U), rotation=(0, math.pi / 2, 0))
            o = bpy.context.active_object; o.data.materials.append(M['wood2']); bpy.ops.object.shade_smooth(); objs.append(o)
            bpy.ops.mesh.primitive_torus_add(major_radius=15 * U, minor_radius=1.6 * U, location=(side * 26.5 * U, 0, 16 * U), rotation=(0, math.pi / 2, 0))
            o = bpy.context.active_object; o.data.materials.append(M['iron']); objs.append(o)
            for k in range(4):
                bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.1 * U, depth=28 * U, location=(side * 27 * U, 0, 16 * U), rotation=(k * math.pi / 4, 0, 0))
                o = bpy.context.active_object; o.data.materials.append(M['wood']); objs.append(o)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=3.5 * U, location=(side * 29 * U, 0, 16 * U))
            o = bpy.context.active_object; o.data.materials.append(trim); objs.append(o)
        barrel = build_barrel(cid, trim, M, z=0)
        tilt = bpy.data.objects.new('aim', None); sc.collection.objects.link(tilt)
        for o in barrel:
            if o.parent is None: o.parent = tilt
        for o in [x for x in bpy.data.objects if x.name.startswith('grp') and x.parent is None]: o.parent = tilt
        tilt.location = (0, 0, 22 * U); tilt.rotation_euler = (math.radians(22), 0, 0)   # the barrel lifted a little
        root = bpy.data.objects.new('gun', None); sc.collection.objects.link(root)
        for o in objs: o.parent = root
        tilt.parent = root
        root.rotation_euler = (0, 0, math.radians(-32))   # three-quarter view
        render_to(sc, f'cannon/icon-{cid}')
    set_view(sc, TILT, True); sc.camera.data.shift_y = 0


# trap pictures: (width, height) in game units, and where the trap's own (x, y) sits in it (fraction of width, height)
TRAP_BOX = {'spikes': (110, 70, 0.5, 0.6), 'tar': (124, 72, 0.5, 0.5), 'lava': (108, 70, 0.5, 0.5), 'bumper': (56, 60, 0.5, 0.52),
            'pylon': (60, 84, 0.5, 0.62), 'saw': (56, 56, 0.5, 0.5), 'spinner': (140, 28, 0.5, 0.5), 'barrier': (136, 40, 0.5, 0.5), 'hole': (84, 84, 0.5, 0.5)}


def render_traps(sc):
    M = _mats()
    steel = material('tr_steel', '#E6E9F2', rough=0.2, metal=0.9)
    hazard = material('tr_hazard', '#FFC83D', rough=0.5)
    stripe = material('tr_stripe', '#2A2E4A', rough=0.6)
    tar = material('tr_tar', '#3A2E4E', color2='#5B4A6E', rough=0.15, coat=1.0)
    lava = material('tr_lava', '#FF8A2A', color2='#B8341A', rough=0.4, emit='#FF6A1A', emit_strength=1.6, noise_bump=0.3)
    rock = material('tr_rock', '#4A2A2E', color2='#2E1A1E', rough=0.9, noise_bump=0.5)
    pink = material('tr_pink', '#FF5AB4', rough=0.25, coat=0.8)
    pink2 = material('tr_pink2', '#8A1460', rough=0.4)
    white = material('tr_white', '#FFFFFF', rough=0.3, coat=0.6)
    blue = material('tr_blue', '#5A5FC0', rough=0.4, metal=0.4)
    glass = material('tr_glass', '#C9D8FF', rough=0.1, emit='#9FB4FF', emit_strength=3)
    orange = material('tr_orange', '#FFB84D', rough=0.35, coat=0.4)
    red = material('tr_red', '#E8463C', rough=0.4, coat=0.3)

    def frame_trap(kind, topdown=False):
        w, h, fx, fy = TRAP_BOX[kind]
        clear_objects()
        set_view(sc, 0 if topdown else TILT, not topdown)
        sc.render.resolution_x, sc.render.resolution_y = int(w * 4), int(h * 4)
        sc.camera.data.ortho_scale = max(w, h) * U
        # put the trap's own point at (fx, fy) of the picture
        sc.camera.data.shift_x = (0.5 - fx) * w / max(w, h)
        sc.camera.data.shift_y = (fy - 0.5) * h / max(w, h)

    def box(x0, y0, x1, y1, z0, z1, mat, bev=0.03):
        o = prism('b', [(x0 * U, y0 * U), (x1 * U, y0 * U), (x1 * U, y1 * U), (x0 * U, y1 * U)], (z1 - z0) * U, bevel=bev)
        o.location.z = z0 * U; o.data.materials.append(mat); place_on_footprint(o, (z1 - z0) * U)
        return o

    # spikes: a hazard-striped plate (84 x 30) with a row of steel spikes
    frame_trap('spikes')
    box(-42, -15, 42, 15, 0, 6, hazard)
    for i in range(6): box(-42 + i * 15 + 3, -15, -42 + i * 15 + 9, 15, 6, 6.6, stripe, 0.005)
    for i in range(5):
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=9 * U, radius2=0, depth=20 * U, location=((-32 + i * 16) * U, 0, 16 * U), rotation=(0, 0, math.pi / 4))
        o = bpy.context.active_object; o.data.materials.append(steel); place_on_footprint(o, 24 * U)
    render_to(sc, 'trap/spikes')
    # tar: a glossy puddle with bubbles
    frame_trap('tar')
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 0)); o = bpy.context.active_object
    o.scale = (55 * U, 28 * U, 4 * U); o.data.materials.append(tar); bpy.ops.object.shade_smooth()
    for x, y, r in ((-24, 4, 6), (14, -6, 5), (30, 8, 4), (-6, -10, 3.5)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * U, location=(x * U, y * U, 3 * U)); b = bpy.context.active_object; b.scale.z = 0.7; b.data.materials.append(tar); bpy.ops.object.shade_smooth()
    render_to(sc, 'trap/tar')
    # lava: a pool in a ring of dark rock
    frame_trap('lava')
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1); o = bpy.context.active_object; o.scale = (46 * U, 26 * U, 3 * U); o.data.materials.append(lava); bpy.ops.object.shade_smooth()
    for k in range(14):
        a = k / 14 * 2 * math.pi
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=(6 + (k * 7) % 4) * U, location=(math.cos(a) * 48 * U, math.sin(a) * 28 * U, 2 * U))
        b = bpy.context.active_object; b.scale.z = 0.7; b.data.materials.append(rock)
    render_to(sc, 'trap/lava')
    # bumper: a pink mushroom cap with a white star
    frame_trap('bumper')
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=18 * U, depth=8 * U, location=(0, 0, 4 * U)); o = bpy.context.active_object; o.data.materials.append(pink2); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=20 * U, location=(0, 0, 10 * U)); o = bpy.context.active_object; o.scale.z = 0.55; o.data.materials.append(pink); bpy.ops.object.shade_smooth()
    star = [(math.cos(-math.pi / 2 + k * math.pi / 5) * (9 if k % 2 == 0 else 4) * U, math.sin(-math.pi / 2 + k * math.pi / 5) * (9 if k % 2 == 0 else 4) * U) for k in range(10)]
    o = prism('star', [(x, -y) for x, y in star], 2 * U, bevel=0.005); o.location.z = 20.5 * U; o.data.materials.append(white)
    render_to(sc, 'trap/bumper')
    # pylon: a tesla coil on an iron foot
    frame_trap('pylon')
    box(-17, -9, 17, 9, 0, 10, M['iron'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=8 * U, depth=34 * U, location=(0, 0, 27 * U)); o = bpy.context.active_object; o.data.materials.append(blue); bpy.ops.object.shade_smooth()
    for z in (16, 24, 32, 40): bpy.ops.mesh.primitive_torus_add(major_radius=9 * U, minor_radius=1.4 * U, location=(0, 0, z * U)); bpy.context.active_object.data.materials.append(M['brass'])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=10 * U, location=(0, 0, 52 * U)); o = bpy.context.active_object; o.data.materials.append(glass); bpy.ops.object.shade_smooth()
    render_to(sc, 'trap/pylon')
    # saw blade, from straight above (the game spins it)
    frame_trap('saw', topdown=True)
    teeth = []
    for k in range(12):
        a = k * 2 * math.pi / 12
        teeth += [(math.cos(a) * 23 * U, math.sin(a) * 23 * U), (math.cos(a + 0.26) * 18 * U, math.sin(a + 0.26) * 18 * U)]
    o = prism('blade', teeth, 3 * U, bevel=0.005); o.data.materials.append(steel)
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=12 * U, depth=4 * U, location=(0, 0, 3 * U)); bpy.context.active_object.data.materials.append(M['bolt'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=5 * U, depth=6 * U, location=(0, 0, 4 * U)); bpy.context.active_object.data.materials.append(red)
    render_to(sc, 'trap/saw')
    # spinner bar, from straight above (the game turns it and stretches it to its length): 130 long
    frame_trap('spinner', topdown=True)
    o = prism('bar', [(-65 * U, -7 * U), (65 * U, -7 * U), (65 * U, 7 * U), (-65 * U, 7 * U)], 6 * U, bevel=0.05); o.data.materials.append(orange)
    for x in (-56, 56): bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=2.6 * U, depth=8 * U, location=(x * U, 0, 4 * U)); bpy.context.active_object.data.materials.append(M['iron'])
    render_to(sc, 'trap/spinner')
    # the bosses' sweeping barrier: a red-and-white striped steel beam (120 x 22)
    frame_trap('barrier')
    for i in range(8): box(-60 + i * 15, -11, -60 + (i + 1) * 15, 11, 0, 10, red if i % 2 else white, 0.02)
    for x in (-54, 54):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=3 * U, depth=4 * U, location=(x * U, 0, 12 * U)); b = bpy.context.active_object; b.data.materials.append(M['bolt']); place_on_footprint(b, 14 * U)
    render_to(sc, 'trap/barrier')
    # the black hole: a ring of stones round a funnel that sinks into violet light (r 24; the game spins its arms)
    frame_trap('hole', topdown=True)
    well = material('tr_well', '#5A5470', color2='#3A3450', rough=0.85, noise_bump=0.5)
    void = material('tr_void', '#120830', rough=0.5, emit='#3A1488', emit_strength=0.12)
    rim = material('tr_rim', '#B48CFF', rough=0.2, emit='#A070FF', emit_strength=2.5)
    for k in range(12):
        a = k / 12 * 2 * math.pi
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=(7.5 + (k * 5) % 3) * U, location=(math.cos(a) * 31 * U, math.sin(a) * 31 * U, 3 * U))
        b = bpy.context.active_object; b.scale.z = 0.6; b.data.materials.append(well)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=27 * U, radius2=4 * U, depth=26 * U, location=(0, 0, -11 * U), rotation=(math.pi, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(void); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_torus_add(major_radius=25 * U, minor_radius=1.6 * U, major_segments=48, location=(0, 0, 1.5 * U))
    bpy.context.active_object.data.materials.append(rim)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=4 * U, location=(0, 0, -20 * U)); bpy.context.active_object.data.materials.append(rim)
    render_to(sc, 'trap/hole')
    sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


YARD_BOX = (190, 110)   # game units each yard picture covers; the cannon side of it touches the platform


def render_yard(sc):
    """cannon/yard-left / -right: what stands either side of the gun - ammo crates, a pyramid of shot, powder kegs, sandbags"""
    M = _mats()
    shot = material('yd_shot', '#2E3246', rough=0.35, metal=0.8)
    sand = material('yd_sand', '#C8B07A', color2='#A88E5A', rough=0.95, noise_bump=0.3)
    rope = material('yd_rope', '#B89A64', rough=0.9)
    red = material('yd_red', '#C8423A', rough=0.6)
    lid = material('yd_lid', '#6A4024', rough=0.8)
    w, h = YARD_BOX
    for side in ('left', 'right'):
        clear_objects(); set_view(sc, TILT, True)
        sc.render.resolution_x, sc.render.resolution_y = int(w * 3), int(h * 3)
        sc.camera.data.ortho_scale = w * U
        sc.camera.data.shift_x = 0; sc.camera.data.shift_y = -0.16
        m = 1 if side == 'left' else -1          # the right one is the left one mirrored

        def put(o, top):
            place_on_footprint(o, top * U)
            return o

        def crate(x, y, z, sz):
            x0, x1 = sorted((m * (x - sz), m * (x + sz)))
            o = prism('crate', [(x0 * U, -(y - sz) * U), (x1 * U, -(y - sz) * U), (x1 * U, -(y + sz) * U), (x0 * U, -(y + sz) * U)], 2 * sz * U, bevel=0.05)
            o.location.z = z * U; o.data.materials.append(M['wood']); put(o, z + 2 * sz)
            o = prism('lid', [((x0 + 2) * U, -(y - sz + 2) * U), ((x1 - 2) * U, -(y - sz + 2) * U), ((x1 - 2) * U, -(y + sz - 2) * U), ((x0 + 2) * U, -(y + sz - 2) * U)], 1.2 * U, bevel=0.01)
            o.location.z = (z + 2 * sz) * U; o.data.materials.append(lid); put(o, z + 2 * sz + 1.2)

        def keg(x, y, r=9, hgt=20):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r * U, depth=hgt * U, location=(m * x * U, -y * U, hgt / 2 * U))
            b = bpy.context.active_object; b.data.materials.append(M['wood2']); bpy.ops.object.shade_smooth(); put(b, hgt)
            for zz in (3, hgt - 3):
                bpy.ops.mesh.primitive_torus_add(major_radius=r * 1.04 * U, minor_radius=1.1 * U, location=(m * x * U, -y * U, zz * U))
                t = bpy.context.active_object; t.data.materials.append(M['iron']); put(t, hgt)
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=2.4 * U, depth=1.5 * U, location=(m * x * U, -y * U, (hgt + 0.5) * U))
            c = bpy.context.active_object; c.data.materials.append(red); put(c, hgt + 1)

        def pyramid(x, y, r=4.6):
            for layer, n in enumerate((4, 3, 2, 1)):
                for i in range(n):
                    for j in range(n):
                        px = x + (i - (n - 1) / 2) * 2 * r; py = y + (j - (n - 1) / 2) * 2 * r
                        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * U, segments=14, ring_count=8, location=(m * px * U, -py * U, (r + layer * r * 1.42) * U))
                        b = bpy.context.active_object; b.data.materials.append(shot); bpy.ops.object.shade_smooth(); put(b, 2 * r + layer * r * 1.42)

        def sandbag(x, y, z):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=16, ring_count=8, location=(m * x * U, -y * U, (z + 3.4) * U))
            b = bpy.context.active_object; b.scale = (7 * U, 4.6 * U, 3.4 * U)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)   # its shape into the mesh: the footprint fix sets scale.y
            b.data.materials.append(sand); bpy.ops.object.shade_smooth(); put(b, z + 6.8)

        # away from the gun: crates and kegs; nearer the gun: the shot pyramid and a rope coil; along the front: sandbags
        # the picture spans x -95..95 (the wall side at -95, the platform at +95 for the left yard)
        crate(-68, -10, 0, 12); crate(-68, -10, 24, 9); crate(-40, -18, 0, 10)
        keg(-82, 16); keg(-58, 20, 7.5, 16)
        pyramid(10, -8)
        bpy.ops.mesh.primitive_torus_add(major_radius=6 * U, minor_radius=1.7 * U, location=(m * 46 * U, -14 * U, 1.7 * U))
        r = bpy.context.active_object; r.data.materials.append(rope); put(r, 3.4)
        keg(70, -10, 7, 15)
        for i in range(13): sandbag(-86 + i * 14, 36, 0)
        for i in range(12): sandbag(-79 + i * 14, 36, 6.4)
        render_to(sc, f'cannon/yard-{side}')
    sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


EXTRAS = {'icons': render_icons, 'barrels': render_barrels, 'traps': render_traps, 'yard': render_yard}
