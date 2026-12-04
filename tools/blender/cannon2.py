# The modern cannon: an armoured turret instead of the old field gun. Loaded by render.py after extras.py and
# replaces its cannon pieces; every picture keeps the old file name and box, so the game draws it unchanged.
#   cannon/base               120 x 84, pivot (60, 40), tilted view: an armoured octagonal pad with a lit turret ring
#   cannon/carriage           96 x 96, centred on the pivot, from straight above: the turret housing (turns with the aim)
#   cannon/barrel-<id>-<el>   80 x 70, pivot (40, 60), from straight above: each cannon type's barrel in each element
#   cannon/icon-<id>          256 x 256, three-quarter view of the whole turret
#   cannon/yard-left/-right   190 x 110: steel ammo crates, a shell rack, drums and concrete barriers
#   blender -b --factory-startup -P tools/blender/render.py -- cannon | barrels | icons | yard

def _m2():
    return dict(
        gun=material('m2_gun', '#2E3448', rough=0.28, metal=0.9, coat=0.4),
        plate=material('m2_plate', '#6E7890', rough=0.32, metal=0.85, coat=0.3),
        light=material('m2_light', '#AEB6C6', rough=0.3, metal=0.85),
        dark=material('m2_dark', '#14161F', rough=0.6, metal=0.3),
        rubber=material('m2_rubber', '#22252F', rough=0.85),
        hazard=material('m2_hazard', '#FFC83D', rough=0.45),
        concrete=material('m2_concrete', '#9EA4B0', color2='#868C99', rough=0.9, noise_bump=0.25),
        glow=material('m2_glow', '#35E0B8', rough=0.2, emit='#35E0B8', emit_strength=3.0),
        glass=material('m2_glass', '#1A2A3A', rough=0.05, coat=1.0, emit='#3AC8FF', emit_strength=0.6),
    )


def _trim(el, col):
    return material('m2_trim_' + el, col, rough=0.2, metal=0.4, emit=col, emit_strength=2.2)


def _box(x0, y0, x1, y1, z0, z1, mat, bev=0.04, U_=None):
    """an axis box in game units (y down on screen) from z0 to z1"""
    u = U_ or U
    o = prism('bx', [(x0 * u, y0 * u), (x1 * u, y0 * u), (x1 * u, y1 * u), (x0 * u, y1 * u)], (z1 - z0) * u, bevel=bev)
    o.location.z = z0 * u; o.data.materials.append(mat)
    return o


def _poly(pts, z0, z1, mat, bev=0.04):
    o = prism('pl', [(x * U, y * U) for x, y in pts], (z1 - z0) * U, bevel=bev)
    o.location.z = z0 * U; o.data.materials.append(mat)
    return o


def _tube(x, y0, y1, r, z, mat, v=24):
    """a tube along the screen's up direction (towards smaller game y): from y0 to y1 (game units, y1 < y0)"""
    bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r * U, depth=abs(y0 - y1) * U, location=(x * U, -(y0 + y1) / 2 * U, z * U), rotation=(-math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.015; bv.segments = 2
    return o


def _ring(x, y, r, w, z, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=r * U, minor_radius=w * U, major_segments=32, minor_segments=8, location=(x * U, -y * U, z * U), rotation=(-math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    return o


def build_barrel(cid, trim, M_unused=None, z=14):
    """the barrel of a cannon type, muzzle towards the top of the screen, pivot at the origin; returns its objects.
    Game y grows down, so the muzzle is at negative y."""
    M = _m2(); made = []
    add = made.append
    # breech block and trunnion housing, shared by all
    add(_box(-11, -4, 11, 12, z - 7, z + 6, M['gun'], 0.05))
    add(_box(-8, 6, 8, 13, z - 5, z + 7, M['plate'], 0.03))
    add(_box(-12.5, -1, -10, 8, z - 3, z + 4, trim, 0.01)); add(_box(10, -1, 12.5, 8, z - 3, z + 4, trim, 0.01))

    def shroud(x, y0, y1, w, h=10):   # a squared barrel shroud with a lit seam on top
        add(_box(x - w / 2, y1, x + w / 2, y0, z - h / 2, z + h / 2, M['plate'], 0.04))
        add(_box(x - 1, y1 + 3, x + 1, y0 - 3, z + h / 2, z + h / 2 + 0.6, trim, 0.005))

    def brake(x, y, w):   # a muzzle brake: a block with side vents
        add(_box(x - w / 2, y - 7, x + w / 2, y, z - 4.5, z + 4.5, M['gun'], 0.03))
        for k in range(2): add(_box(x - w / 2 - 0.3, y - 5.5 + k * 3, x + w / 2 + 0.3, y - 4.5 + k * 3, z - 2, z + 2, M['dark'], 0.004))

    def coils(x, ys, r):
        for y in ys: add(_ring(x, y, r, 1.1, z, trim))

    if cid == 'standard':
        shroud(0, -4, -26, 15)
        add(_tube(0, -26, -42, 5, z, M['gun'])); coils(0, (-30, -36), 5.2)
        brake(0, -42, 12)
    elif cid == 'gatling':   # a rotary cluster: three barrels in a ring housing, clamped twice
        add(_tube(0, -4, -20, 9.5, z, M['plate']))
        for x in (-5.5, 0, 5.5): add(_tube(x, -20, -44, 2.6, z + (1.5 if x == 0 else 0), M['gun'], 16))
        for y in (-28, -40): add(_box(-9.5, y - 1.5, 9.5, y + 1.5, z - 4, z + 4, M['plate'], 0.01)); add(_box(-9.5, y - 0.5, 9.5, y + 0.5, z + 4, z + 4.4, trim, 0.003))
        coils(0, (-12,), 9.8)
    elif cid == 'shotgun':   # a wide, flat triple-bore block
        add(_poly([(-17, -4), (17, -4), (20, -30), (-20, -30)], z - 5, z + 5, M['plate'], 0.04))
        for a in (-0.28, 0, 0.28):
            x1 = math.sin(a) * 30
            add(_tube(x1, -28, -34, 4.2, z, M['gun'], 20))
        add(_box(-18, -16, 18, -14, z + 5, z + 5.6, trim, 0.004))
    elif cid == 'sniper':   # a long rail gun: two rails with a lit channel and a side scope
        add(_box(-8, -4, 8, -14, z - 5, z + 5, M['plate'], 0.04))
        for x in (-4.5, 4.5): add(_box(x - 2, -52, x + 2, -10, z - 3, z + 3, M['gun'], 0.02))
        add(_box(-1.2, -50, 1.2, -12, z - 1, z + 1, trim, 0.003))
        for y in (-22, -36, -50): add(_box(-7, y - 1.2, 7, y + 1.2, z - 3.5, z + 3.5, M['light'], 0.01))
        add(_tube(10, -2, -22, 2.8, z + 5, M['dark'], 16)); add(_ring(10, -21, 3, 0.8, z + 5, trim))
    elif cid == 'splitter':   # one shroud that splits into two angled rails
        shroud(0, -4, -22, 16)
        for side in (-1, 1):
            add(_poly([(side * 2, -22), (side * 8, -22), (side * 15, -44), (side * 10, -45)], z - 3, z + 3, M['gun'], 0.02))
            add(_poly([(side * 4.5, -23), (side * 5.5, -23), (side * 12.5, -43), (side * 11.5, -43.5)], z + 3, z + 3.6, trim, 0.003))
        add(_box(-9, -24, 9, -21, z - 4, z + 4, M['plate'], 0.02))
    return made


def render_cannon(sc):
    M = _m2()
    s = U
    # ---- base (fixed): 120 x 84, pivot (60, 40); an armoured octagon with corner blocks and a lit turret ring
    clear_objects(); set_view(sc, TILT, True)
    sc.render.resolution_x, sc.render.resolution_y = 360, 252
    sc.camera.data.ortho_scale = 120 * s
    sc.camera.data.shift_y = (42 - 40) / 120
    oct_ = [(math.cos(k * math.pi / 4 + math.pi / 8) * 39, math.sin(k * math.pi / 4 + math.pi / 8) * 30 + 2) for k in range(8)]
    o = _poly(oct_, 0, 5, M['concrete'], 0.05); place_on_footprint(o, 5 * s)
    o = _poly([(x * 0.9, (y - 2) * 0.9 + 2) for x, y in oct_], 5, 8, M['plate'], 0.04); place_on_footprint(o, 8 * s)
    for sx in (-1, 1):
        for sy in (-1, 1):
            o = _box(sx * 33 - 5, sy * 20 + 2 - 4, sx * 33 + 5, sy * 20 + 2 + 4, 5, 11, M['gun'], 0.03); place_on_footprint(o, 11 * s)
            o = _box(sx * 33 - 3.5, sy * 20 + 2 - 0.6, sx * 33 + 3.5, sy * 20 + 2 + 0.6, 11, 11.4, M['dark'], 0.003); place_on_footprint(o, 11.4 * s)
    # hazard chevrons on the front edge
    for k in range(5):
        x = -16 + k * 8
        o = _poly([(x, 28), (x + 4, 28), (x + 7, 31), (x + 3, 31)], 5, 5.5, M['hazard'], 0.003); place_on_footprint(o, 5.5 * s)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=26 * s, depth=3 * s, location=(0, -2 * s, 9.5 * s))
    o = bpy.context.active_object; o.data.materials.append(M['dark']); bpy.ops.object.shade_smooth(); place_on_footprint(o, 11 * s)
    bpy.ops.mesh.primitive_torus_add(major_radius=26 * s, minor_radius=1.2 * s, major_segments=64, minor_segments=8, location=(0, -2 * s, 11 * s))
    o = bpy.context.active_object; o.data.materials.append(M['glow']); place_on_footprint(o, 11.5 * s)
    render_to(sc, 'cannon/base')
    # ---- carriage = the turret housing (turns with the aim, from straight above): 96 x 96 centred on the pivot
    clear_objects(); set_view(sc, 0, False)
    sc.render.resolution_x = sc.render.resolution_y = 288
    sc.camera.data.ortho_scale = 96 * s
    sc.camera.data.shift_y = 0
    # sloped armour body (a stepped hull), side canisters, rear vents, a sensor strip
    _poly([(-20, -12), (20, -12), (24, 4), (22, 24), (-22, 24), (-24, 4)], 0, 12, M['gun'], 0.06)
    _poly([(-15, -9), (15, -9), (18, 4), (16, 20), (-16, 20), (-18, 4)], 12, 18, M['plate'], 0.05)
    _box(-10, 12, 10, 19, 18, 19.5, M['dark'], 0.01)
    for k in range(4): _box(-8 + k * 4.5, 13, -6 + k * 4.5, 18, 19.5, 19.8, M['light'], 0.003)
    _box(-12, -8, 12, -5.5, 18, 18.8, M['glass'], 0.005)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=7 * s, depth=26 * s, location=(side * 29 * s, -5 * s, 8 * s), rotation=(-math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(M['plate']); bpy.ops.object.shade_smooth()
        bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.05; bv.segments = 3
        for y in (-12, 2): _ring(side * 29, y + 5, 7.1, 0.9, 8, M['glow'])
        _box(side * 23 - 2, -4, side * 23 + 2, 8, 6, 11, M['dark'], 0.01)
    render_to(sc, 'cannon/carriage')
    set_view(sc, TILT, True); sc.camera.data.shift_y = 0


def render_barrels(sc):
    """cannon/barrel-<id>-<el> and the plain cannon/barrel(-el): 80 x 70 game units, pivot (40, 60), from straight above"""
    set_view(sc, 0, False)
    for el, col in CANNON_PAL.items():
        trim = _trim(el, col)
        for cid in CANNON_IDS:
            clear_objects()
            sc.render.resolution_x, sc.render.resolution_y = 240, 210
            sc.camera.data.ortho_scale = 80 * U
            sc.camera.data.shift_y = 25 / 80
            build_barrel(cid, trim)
            render_to(sc, f'cannon/barrel-{cid}-{el}')
            if cid == 'standard': render_to(sc, 'cannon/barrel' + ('' if el == 'base' else '-' + el))
    set_view(sc, TILT, True); sc.camera.data.shift_y = 0


def render_icons(sc):
    """cannon/icon-<id>: the turret on its pad with its own barrel, three-quarter view"""
    M = _m2()
    for cid in CANNON_IDS:
        clear_objects()
        set_view(sc, math.radians(52), True)
        sc.render.resolution_x = sc.render.resolution_y = 256
        sc.camera.data.ortho_scale = 120 * U
        sc.camera.data.shift_y = 0.06
        trim = _trim('icon_' + cid, ICON_TRIM[cid])
        objs = []
        oct_ = [(math.cos(k * math.pi / 4 + math.pi / 8) * 36, math.sin(k * math.pi / 4 + math.pi / 8) * 36) for k in range(8)]
        objs.append(_poly(oct_, 0, 6, M['plate'], 0.05))
        bpy.ops.mesh.primitive_torus_add(major_radius=27 * U, minor_radius=1.3 * U, major_segments=64, minor_segments=8, location=(0, 0, 6.5 * U))
        o = bpy.context.active_object; o.data.materials.append(trim); objs.append(o)
        objs.append(_poly([(-20, -12), (20, -12), (24, 4), (22, 24), (-22, 24), (-24, 4)], 6, 18, M['gun'], 0.06))
        objs.append(_poly([(-15, -9), (15, -9), (18, 4), (16, 20), (-16, 20), (-18, 4)], 18, 24, M['plate'], 0.05))
        objs.append(_box(-12, -8, 12, -5.5, 24, 24.8, M['glass'], 0.005))
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=7 * U, depth=26 * U, location=(side * 29 * U, 5 * U, 14 * U), rotation=(-math.pi / 2, 0, 0))
            o = bpy.context.active_object; o.data.materials.append(M['plate']); bpy.ops.object.shade_smooth(); objs.append(o)
        barrel = build_barrel(cid, trim, z=0)
        tilt = bpy.data.objects.new('aim', None); sc.collection.objects.link(tilt)
        for o in barrel:
            if o.parent is None: o.parent = tilt
        tilt.location = (0, 0, 20 * U); tilt.rotation_euler = (math.radians(14), 0, 0)
        root = bpy.data.objects.new('gun', None); sc.collection.objects.link(root)
        for o in objs: o.parent = root
        tilt.parent = root
        root.rotation_euler = (0, 0, math.radians(-32))
        render_to(sc, f'cannon/icon-{cid}')


def render_yard(sc):
    """cannon/yard-left / -right: what stands either side of the turret - steel ammo crates, a rack of shells,
    fuel drums, concrete barriers along the front (see YARD_BOX)"""
    M = _m2()
    olive = material('yd2_olive', '#4E5A44', rough=0.55, metal=0.3)
    brass = material('yd2_brass', '#D8A44A', rough=0.25, metal=0.9)
    drum_b = material('yd2_drum', '#3E6AA8', rough=0.4, metal=0.5)
    drum_r = material('yd2_drumr', '#B8423A', rough=0.4, metal=0.5)
    w, h = YARD_BOX
    for side in ('left', 'right'):
        clear_objects(); set_view(sc, TILT, True)
        sc.render.resolution_x, sc.render.resolution_y = int(w * 3), int(h * 3)
        sc.camera.data.ortho_scale = w * U
        sc.camera.data.shift_x = 0; sc.camera.data.shift_y = -0.16
        m = 1 if side == 'left' else -1

        def put(o, top): place_on_footprint(o, top * U); return o

        def crate(x, y, z, sx, sy, sz):
            x0, x1 = sorted((m * (x - sx), m * (x + sx)))
            put(_box(x0, y - sy, x1, y + sy, z, z + sz, olive, 0.03), z + sz)
            put(_box(x0 - 0.4, y - 1.5, x1 + 0.4, y + 1.5, z + sz - 0.2, z + sz + 0.4, M['hazard'], 0.004), z + sz + 0.4)
            for cx in (x0 + 2.5, x1 - 2.5): put(_box(cx - 1, y - sy - 0.3, cx + 1, y + sy + 0.3, z, z + sz + 0.2, M['gun'], 0.004), z + sz + 0.2)

        def drum(x, y, mat, r=8, hgt=19):
            bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r * U, depth=hgt * U, location=(m * x * U, -y * U, hgt / 2 * U))
            b = bpy.context.active_object; b.data.materials.append(mat); bpy.ops.object.shade_smooth(); put(b, hgt)
            for zz in (5, hgt - 5):
                bpy.ops.mesh.primitive_torus_add(major_radius=r * 1.02 * U, minor_radius=0.8 * U, location=(m * x * U, -y * U, zz * U))
                put(bpy.context.active_object, hgt).data.materials.append(M['gun'])

        def shells(x, y):   # a low rack with brass shells standing in it
            put(_box(m * x - 16, y - 6, m * x + 16, y + 6, 0, 4, M['gun'], 0.02), 4)
            for i in range(6):
                for j in range(2):
                    sx, sy = m * x - 12.5 + i * 5, y - 2.5 + j * 5
                    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=2 * U, depth=10 * U, location=(sx * U, -sy * U, 9 * U))
                    b = bpy.context.active_object; b.data.materials.append(brass); bpy.ops.object.shade_smooth(); put(b, 14)
                    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=2 * U, radius2=0.4 * U, depth=4 * U, location=(sx * U, -sy * U, 16 * U))
                    b = bpy.context.active_object; b.data.materials.append(M['gun']); bpy.ops.object.shade_smooth(); put(b, 18)

        def barrier(x, y):   # a concrete jersey barrier with a hazard band
            put(_poly([(m * x - 12, y - 3.5), (m * x + 12, y - 3.5), (m * x + 12, y + 3.5), (m * x - 12, y + 3.5)], 0, 11, M['concrete'], 0.06), 11)
            put(_box(m * x - 12.2, y - 3.7, m * x + 12.2, y + 3.7, 6, 7.5, M['hazard'], 0.004), 7.5)

        crate(-70, -10, 0, 12, 10, 18); crate(-70, -10, 18, 9, 8, 12); crate(-44, -16, 0, 9, 8, 14)
        drum(-84, 16, drum_b); drum(-64, 20, drum_r, 7, 16)
        shells(10, -10)
        crate(58, -14, 0, 8, 7, 11)
        drum(76, 4, drum_b, 6.5, 15)
        for i in range(7): barrier(-80 + i * 26, 36)
        render_to(sc, f'cannon/yard-{side}')
    sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


EXTRAS.update({'icons': render_icons, 'barrels': render_barrels, 'yard': render_yard})
