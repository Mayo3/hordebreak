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


# ---- modern traps: the same boxes as extras.py TRAP_BOX, re-made in the turret's steel-and-hazard style ----
def render_traps2(sc):
    _old_traps(sc)   # tar, bumper, hole and the rest stay as they were; the six below are replaced
    M = _m2()
    chrome = material('t2_chrome', '#D8DEE8', rough=0.12, metal=1.0)
    spk = material('t2_spike', '#C9D0DC', rough=0.3, metal=0.7)
    red = material('t2_red', '#FF3B3B', rough=0.2, emit='#FF2A2A', emit_strength=2.6)
    redp = material('t2_redp', '#C8283A', rough=0.35, metal=0.4, coat=0.5)
    basalt = material('t2_basalt', '#2A2026', color2='#16101A', rough=0.85, noise_bump=0.6)
    lava = material('t2_lava', '#FF8A2A', color2='#C2361A', rough=0.4, emit='#FF5A10', emit_strength=2.0, noise_bump=0.25)
    coil = material('t2_coil', '#C9783A', rough=0.25, metal=1.0)
    orb = material('t2_orb', '#5A78FF', rough=0.05, coat=1.0, emit='#7F98FF', emit_strength=1.3)
    cyan = M['glow']

    def frame(kind, topdown=False):
        w, h, fx, fy = TRAP_BOX[kind]
        clear_objects()
        set_view(sc, 0 if topdown else TILT, not topdown)
        sc.render.resolution_x, sc.render.resolution_y = int(w * 4), int(h * 4)
        sc.camera.data.ortho_scale = max(w, h) * U
        sc.camera.data.shift_x = (0.5 - fx) * w / max(w, h)
        sc.camera.data.shift_y = (fy - 0.5) * h / max(w, h)

    def stripes(x0, x1, y0, y1, z0, z1, w=6.0):
        """diagonal hazard stripes filling the band x0..x1, y0..y1"""
        _box(x0, y0, x1, y1, z0, z1, M['dark'], 0.005)
        sk = (y1 - y0) * 0.8
        x = x0
        while x < x1:
            a, b = max(x, x0), min(x + w, x1 - sk)
            if b > a: _poly([(a, y0), (b, y0), (b + sk, y1), (a + sk, y1)], z1, z1 + 0.25, M['hazard'], 0.002)
            x += 2 * w

    def smooth(o):
        bpy.context.view_layer.objects.active = o; bpy.ops.object.shade_smooth(); return o

    # spikes: an armoured strip (84 x 30) with a row of chrome spikes and a red warning light along the front
    frame('spikes')
    _box(-43, -15, 43, 15, 0, 5, M['gun'], 0.08)
    _box(-40, -12, 40, 12, 5, 6, M['plate'], 0.04)
    stripes(-40, -30, -12, 12, 6, 6.3, 3.5); stripes(30, 40, -12, 12, 6, 6.3, 3.5)
    _box(-38, 12.5, 38, 14.5, 3, 4.6, red, 0.01)
    for i in range(6):
        x = -25 + i * 10
        bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=4.6 * U, radius2=0.2 * U, depth=24 * U, location=(x * U, 0, 18 * U))
        smooth(bpy.context.active_object).data.materials.append(spk)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=5.8 * U, depth=1.6 * U, location=(x * U, 0, 6.6 * U))
        bpy.context.active_object.data.materials.append(M['dark'])
    for x in (-36, 36):
        for y in (-8, 8):
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.4 * U, depth=1 * U, location=(x * U, y * U, 6.5 * U)); bpy.context.active_object.data.materials.append(M['light'])
    render_to(sc, 'trap/spikes')

    # saw: from straight above (the game spins it): a hooked steel blade, slotted body, hazard hub and a red core
    frame('saw', topdown=True)
    teeth = []
    for k in range(16):
        a = k * 2 * math.pi / 16
        teeth += [(math.cos(a) * 21 * U, math.sin(a) * 21 * U), (math.cos(a + 0.12) * 23.5 * U, math.sin(a + 0.12) * 23.5 * U), (math.cos(a + 0.39) * 17.5 * U, math.sin(a + 0.39) * 17.5 * U)]
    prism('blade', teeth, 2 * U, bevel=0.004).data.materials.append(chrome)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=16.5 * U, depth=1.2 * U, location=(0, 0, 2.4 * U)); bpy.context.active_object.data.materials.append(M['gun'])
    for k in range(5):
        a = k * 2 * math.pi / 5
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=2.6 * U, depth=1 * U, location=(math.cos(a) * 11 * U, math.sin(a) * 11 * U, 3.1 * U)); bpy.context.active_object.data.materials.append(M['dark'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=7.5 * U, depth=2 * U, location=(0, 0, 3.6 * U)); bpy.context.active_object.data.materials.append(M['hazard'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=5.5 * U, depth=2.4 * U, location=(0, 0, 4 * U)); bpy.context.active_object.data.materials.append(M['gun'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=3 * U, depth=3 * U, location=(0, 0, 4.4 * U)); bpy.context.active_object.data.materials.append(red)
    render_to(sc, 'trap/saw')

    # spinner: from straight above (turned and stretched by the game; 130 long): a steel beam with hazard bands and a lit spine
    frame('spinner', topdown=True)
    _box(-65, -7, 65, 7, 0, 5, M['gun'], 0.1)
    _box(-58, -1.2, -12, 1.2, 5, 5.6, cyan, 0.005); _box(12, -1.2, 58, 1.2, 5, 5.6, cyan, 0.005)
    stripes(-64, -59, -6, 6, 5, 5.2, 2.5); stripes(59, 64, -6, 6, 5, 5.2, 2.5)
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=9 * U, depth=6 * U, location=(0, 0, 3.5 * U)); bpy.context.active_object.data.materials.append(M['plate'])
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=4 * U, depth=7.5 * U, location=(0, 0, 3.8 * U)); bpy.context.active_object.data.materials.append(M['hazard'])
    for x in (-30, 30):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.5 * U, depth=6 * U, location=(x * U, -4.5 * U, 3 * U)); bpy.context.active_object.data.materials.append(M['light'])
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.5 * U, depth=6 * U, location=(x * U, 4.5 * U, 3 * U)); bpy.context.active_object.data.materials.append(M['light'])
    render_to(sc, 'trap/spinner')

    # barrier (the bosses' sweeping beam, 120 x 22): an armoured beam with a hazard face and red lights on its end posts
    frame('barrier')
    _box(-60, -11, 60, 11, 0, 7, M['gun'], 0.08)
    stripes(-50, 50, -8, 8, 7, 7.4, 6)
    for x in (-55, 55):
        _box(x - 5, -11, x + 5, 11, 0, 11, M['plate'], 0.05)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=3 * U, location=(x * U, 0, 12 * U)); smooth(bpy.context.active_object).data.materials.append(red)
    render_to(sc, 'trap/barrier')

    # pylon: a tesla tower on an armoured hex foot: copper coil with lit bands and a blue orb (not blown out)
    frame('pylon')
    hexf = [(math.cos(k * math.pi / 3) * 18, math.sin(k * math.pi / 3) * 12) for k in range(6)]
    _poly(hexf, 0, 7, M['gun'], 0.08)
    _poly([(x * 0.8, y * 0.8) for x, y in hexf], 7, 9, M['hazard'], 0.04)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=6.5 * U, depth=32 * U, location=(0, 0, 25 * U)); smooth(bpy.context.active_object).data.materials.append(M['dark'])
    for i, z in enumerate((14, 19, 24, 29, 34)):
        bpy.ops.mesh.primitive_torus_add(major_radius=7.6 * U, minor_radius=1.3 * U, major_segments=32, minor_segments=8, location=(0, 0, z * U))
        bpy.context.active_object.data.materials.append(cyan if i == 2 else coil)
    bpy.ops.mesh.primitive_torus_add(major_radius=10 * U, minor_radius=1.8 * U, major_segments=40, minor_segments=10, location=(0, 0, 41 * U)); bpy.context.active_object.data.materials.append(M['plate'])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=8 * U, location=(0, 0, 48 * U)); smooth(bpy.context.active_object).data.materials.append(orb)
    render_to(sc, 'trap/pylon')

    # lava: a glowing pool set in a ring of cut basalt slabs
    frame('lava')
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1); o = smooth(bpy.context.active_object); o.scale = (45 * U, 25 * U, 2.5 * U); o.data.materials.append(lava)
    n = 18
    for k in range(n):
        a0, a1 = k / n * 2 * math.pi + 0.02, (k + 1) / n * 2 * math.pi - 0.02
        ri, ro = 1.0, 1.0 + 0.2 + 0.06 * ((k * 7) % 3)
        pts = [(math.cos(a) * 44 * r, math.sin(a) * 25 * r * 1.1) for a, r in ((a0, ri), (a1, ri), (a1, ro), (a0, ro))]
        _poly(pts, 0, 4 + (k * 5) % 3, basalt, 0.06)
    render_to(sc, 'trap/lava')
    sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


# breakable crates (sim kind 'crate', no style): an olive steel supply crate, and a thin plank for the lid-like ones.
# Drawn stretched to the crate's own box by render.js (crate 64 x 32, slab 80 x 16, game units).
TRAP_BOX['crate'] = (76, 48, 0.5, 0.54)
TRAP_BOX['crateslab'] = (90, 30, 0.5, 0.55)


def render_crates(sc):
    M = _m2()
    olive = material('cr_olive', '#5E6B4E', color2='#4E5A40', rough=0.55, metal=0.35, noise_bump=0.15)
    oliveD = material('cr_oliveD', '#3A4432', rough=0.6, metal=0.4)
    stencil = material('cr_stencil', '#E8E2C8', rough=0.6)

    def frame(kind):
        w, h, fx, fy = TRAP_BOX[kind]
        clear_objects()
        set_view(sc, TILT, True)
        sc.render.resolution_x, sc.render.resolution_y = int(w * 4), int(h * 4)
        sc.camera.data.ortho_scale = max(w, h) * U
        sc.camera.data.shift_x = (0.5 - fx) * w / max(w, h)
        sc.camera.data.shift_y = (fy - 0.5) * h / max(w, h)

    frame('crate')
    _box(-32, -16, 32, 16, 0, 22, olive, 0.12)
    # raised panels, steel corner frame, a hazard band and latches
    _box(-27, -12, -2, 12, 22, 23.2, oliveD, 0.06); _box(2, -12, 27, 12, 22, 23.2, oliveD, 0.06)
    for x in (-32, 28):
        _box(x, -16, x + 4, 16, 0, 23.5, M['gun'], 0.05)
    _box(-2, -16, 2, 16, 0, 23.8, M['hazard'], 0.03)
    for x in (-16, 16):
        _box(x - 4, 15.5, x + 4, 17, 8, 16, M['light'], 0.02)
    for x in (-30, 30):
        for y in (-14, 14):
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=1.3 * U, depth=1 * U, location=(x * U, y * U, 24 * U)); bpy.context.active_object.data.materials.append(M['light'])
    _box(-22, -3, -8, 3, 23.2, 23.5, stencil, 0.01); _box(8, -3, 22, 3, 23.2, 23.5, stencil, 0.01)
    render_to(sc, 'trap/crate')

    frame('crateslab')
    _box(-40, -8, 40, 8, 0, 9, olive, 0.08)
    for x in (-40, 36): _box(x, -8, x + 4, 8, 0, 10, M['gun'], 0.04)
    _box(-2, -8, 2, 8, 0, 10.2, M['hazard'], 0.02)
    for x in (-21, 21): _box(x - 12, -4, x + 12, 4, 9, 9.8, oliveD, 0.03)
    render_to(sc, 'trap/crateslab')
    sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


# Special rooms: the treasure chest (closed / open / locked for vaults) and the shop's market stall.
#   room/chest-closed, room/chest-open, room/chest-locked   256 x 256, three-quarter view
#   room/shop                                                512 x 340, three-quarter view
def render_rooms(sc):
    M = _m2()
    gold = material('rm_gold', '#FFC83D', rough=0.25, metal=1.0)
    goldglow = material('rm_goldglow', '#FFD86A', rough=0.3, emit='#FFB830', emit_strength=4.0)
    gem_r = material('rm_gemr', '#FF4A6A', rough=0.05, coat=1.0, emit='#FF2A4A', emit_strength=1.2)
    gem_b = material('rm_gemb', '#4AB8FF', rough=0.05, coat=1.0, emit='#2A8AFF', emit_strength=1.2)
    red = material('rm_red', '#FF3B3B', rough=0.2, emit='#FF2A2A', emit_strength=2.6)
    teal = material('rm_teal', '#2FCFAE', rough=0.45)
    cream = material('rm_cream', '#F2EEDC', rough=0.5)
    olive = material('rm_olive', '#5E6B4E', rough=0.55, metal=0.35)

    def group(objs, rz):
        root = bpy.data.objects.new('grp', None); bpy.context.scene.collection.objects.link(root)
        for o in objs:
            if o.parent is None: o.parent = root
        root.rotation_euler = (0, 0, math.radians(rz))
        return root

    def chest(state):
        clear_objects()
        set_view(sc, math.radians(50), True)
        sc.render.resolution_x = sc.render.resolution_y = 256
        sc.camera.data.ortho_scale = 120 * U
        sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0.04
        objs = []
        W2, D2, H = 30, 19, 26
        objs.append(_box(-W2, -D2, W2, D2, 0, H, M['gun'], 0.12))
        for x in (-W2, W2 - 4): objs.append(_box(x, -D2 - 0.5, x + 4, D2 + 0.5, 0, H + 0.5, gold, 0.06))   # corner bands
        objs.append(_box(-W2, -D2 - 0.6, W2, -D2 + 1.5, H - 3, H - 1.5, M['glow'], 0.01))                # lit seam
        objs.append(_box(-W2, D2 - 1.5, W2, D2 + 0.6, H - 3, H - 1.5, M['glow'], 0.01))
        if state == 'open':
            objs.append(_box(-W2 + 3, -D2 + 3, W2 - 3, D2 - 3, H - 4, H - 0.5, goldglow, 0.02))         # the treasure glow
            for x, y, r in ((-12, -4, 4.5), (6, 3, 5), (16, -6, 4), (-2, 8, 4)):
                bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r * U, depth=1.6 * U, location=(x * U, y * U, (H + 1) * U)); bpy.context.active_object.data.materials.append(gold); objs.append(bpy.context.active_object)
            for x, y, m in ((-4, -8, gem_r), (12, 6, gem_b)):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=4 * U, location=(x * U, y * U, (H + 3) * U)); bpy.context.active_object.data.materials.append(m); objs.append(bpy.context.active_object)
            # the lid, swung up on its back hinge
            lid = _box(-W2, -2, W2, 2 * D2 - 2, 0, 9, M['plate'], 0.1)
            band = _box(-4, -2.5, 4, 2 * D2 - 1.5, 0, 9.5, gold, 0.03)
            hinge = bpy.data.objects.new('hinge', None); bpy.context.scene.collection.objects.link(hinge)
            for o in (lid, band): o.parent = hinge
            hinge.location = (0, D2 * U, H * U); hinge.rotation_euler = (math.radians(105), 0, 0)
            objs.append(hinge)
        else:
            objs.append(_box(-W2, -D2, W2, D2, H, H + 9, M['plate'], 0.1))
            objs.append(_box(-4, -D2 - 0.5, 4, D2 + 0.5, H, H + 9.5, gold, 0.03))
            objs.append(_box(-5, -D2 - 2, 5, -D2, H - 8, H + 2, gold, 0.03))                              # latch
            if state == 'locked':
                objs.append(_box(-7, -D2 - 6, 7, -D2 - 1, H - 16, H - 4, M['light'], 0.05))
                bpy.ops.mesh.primitive_torus_add(major_radius=5 * U, minor_radius=1.5 * U, location=(0, (-D2 - 3.5) * U, (H - 3) * U), rotation=(math.pi / 2, 0, 0))
                bpy.context.active_object.data.materials.append(M['light']); objs.append(bpy.context.active_object)
                bpy.ops.mesh.primitive_uv_sphere_add(radius=1.8 * U, location=(0, (-D2 - 6.2) * U, (H - 10) * U)); bpy.context.active_object.data.materials.append(red); objs.append(bpy.context.active_object)
        group(objs, -24)
        render_to(sc, 'room/chest-' + state)

    for st_ in ('closed', 'open', 'locked'): chest(st_)

    # the shop: a market stall with a striped awning, a counter and stock on the shelves
    clear_objects()
    set_view(sc, math.radians(48), True)
    sc.render.resolution_x, sc.render.resolution_y = 512, 340
    sc.camera.data.ortho_scale = 190 * U
    sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0.1
    objs = []
    objs.append(_box(-70, -14, 70, 14, 0, 30, M['gun'], 0.1))                       # counter
    objs.append(_box(-72, -16, 72, 16, 30, 34, M['plate'], 0.08))
    objs.append(_box(-66, -14.6, 66, -13.6, 8, 22, M['dark'], 0.01))
    x = -64
    while x < 64: objs.append(_poly([(x, -14.8), (x + 6, -14.8), (x + 14, -14.4), (x + 8, -14.4)], 10, 20, M['hazard'], 0.002)); x += 16
    for xx in (-68, 64): objs.append(_box(xx, 30, xx + 4, 34, 0, 92, M['plate'], 0.05))  # posts
    objs.append(_box(-70, 20, 70, 34, 30, 62, olive, 0.06))                           # back shelf
    for xx in (-56, -30, -4, 22, 48):
        objs.append(_box(xx, 21, xx + 18, 31, 62, 74, olive if xx % 2 else M['gun'], 0.06))
    for xx, m in ((-46, gem_r), (-10, goldglow), (26, gem_b), (54, M['glow'])):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=6 * U, location=(xx * U, 0, 40 * U)); bpy.context.active_object.data.materials.append(m); objs.append(bpy.context.active_object)
        objs.append(_box(xx - 7, -7, xx + 7, 7, 34, 36, M['dark'], 0.04))
    for i in range(10):                                                              # awning: striped, sloping to the front
        x0 = -80 + i * 16
        o = _poly([(x0, -30), (x0 + 16, -30), (x0 + 16, 34), (x0, 34)], 92, 94, teal if i % 2 else cream, 0.02)
        o.rotation_euler = (math.radians(-14), 0, 0); objs.append(o)
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=8 * U, depth=2 * U, location=((x0 + 8) * U, -30 * U, 90 * U), rotation=(math.pi / 2, 0, 0))
        bpy.context.active_object.data.materials.append(teal if i % 2 else cream); objs.append(bpy.context.active_object)
    group(objs, -10)
    render_to(sc, 'room/shop')
    sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0
    set_view(sc, TILT, True)


_old_traps = EXTRAS['traps']
EXTRAS.update({'traps': render_traps2, 'crates': render_crates, 'rooms': render_rooms})
