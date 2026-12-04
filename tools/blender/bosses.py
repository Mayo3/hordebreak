# The machine bosses, loaded by render.py (shares its helpers: material, prism, render_to, set_view, ...).
#   blender -b --factory-startup -P tools/blender/render.py -- bosses | boss:gatekeeper,pyre [--draft]
# Every boss is built once from tagged pieces, then rendered in layers that share one camera so they line up:
#   boss/<id>-core   what is behind (the weak spot)
#   boss/<id>-cover  what covers it (a gate, doors, a lid ...); the game moves it as the core opens
#   boss/<id>-hull   the machine; -hull-1 and -hull-2 are the same machine more broken (pieces tagged 'b1' / 'b2'
#                    are gone, 'stub1' / 'stub2' pieces - jagged broken ends - appear, and scorch marks spread)
# Its parts that can be shot are ordinary blocks: block/<kind>@circle or @square-0, rendered like blocks.
# Seen more from the front than blocks are (BOSS_TILT), like a fortress looming over the arena.
# Units: game units (s converts), x across, y into the picture (away from the player), z up; the hull's front
# edge stands on y = 0.
BOSS_TILT = math.radians(58)
BOSS_BOX = (420, 310)   # game units the boss pictures cover; must match BOSS_BOX in src/render.js
BOSS_ORIGIN = 0.86      # the hull's front edge on the ground sits this far down the picture
s = 1 / 25


def boss_camera(sc):
    set_view(sc, BOSS_TILT, True)
    w, h = BOSS_BOX
    sc.render.resolution_x, sc.render.resolution_y = int(w * 2.5), int(h * 2.5)
    sc.camera.data.ortho_scale = w / 25
    sc.camera.data.shift_y = (BOSS_ORIGIN - 0.5) * h / w


class Kit:
    """builds a boss from tagged pieces (game units); tags decide which render layer a piece is in"""

    def __init__(self):
        self.parts = []

    def _add(self, ob, mat, tags, smooth=False, bevel=0.0):
        if mat: ob.data.materials.append(mat)
        if smooth:
            for p in ob.data.polygons: p.use_smooth = True
        if bevel:
            bv = ob.modifiers.new('Bevel', 'BEVEL'); bv.width = bevel; bv.segments = 3; bv.limit_method = 'ANGLE'
        ob['tags'] = ','.join(tags or ['hull'])
        self.parts.append(ob)
        return ob

    def box(self, x0, y0, z0, x1, y1, z1, mat, tags=None, bev=0.04, rot=None):
        ob = prism('bx', [(x0 * s, -y0 * s), (x1 * s, -y0 * s), (x1 * s, -y1 * s), (x0 * s, -y1 * s)], (z1 - z0) * s, bevel=bev)
        ob.location.z = z0 * s
        if rot:   # turn about the box centre (degrees around x, y, z)
            cx, cy, cz = (x0 + x1) / 2 * s, -(y0 + y1) / 2 * s, (z0 + z1) / 2 * s
            for v in ob.data.vertices: v.co.x -= cx; v.co.y -= cy; v.co.z -= cz - z0 * s
            ob.location = (cx, cy, cz); ob.rotation_euler = tuple(math.radians(a) for a in rot)
        return self._add(ob, mat, tags)

    def cyl(self, x, y, z, r, d, mat, tags=None, axis='z', v=32, bev=0.03, r2=None):
        rot = {'z': (0, 0, 0), 'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0)}[axis]
        if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r * s, depth=d * s, location=(x * s, y * s, z * s), rotation=rot)
        else: bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r * s, radius2=r2 * s, depth=d * s, location=(x * s, y * s, z * s), rotation=rot)
        return self._add(bpy.context.active_object, mat, tags, smooth=True, bevel=bev)

    def cone(self, x, y, z, r, d, mat, tags=None, axis='z', v=32, r2=0):
        return self.cyl(x, y, z, r, d, mat, tags, axis, v, 0, r2)

    def ball(self, x, y, z, r, mat, tags=None, sx=1, sy=1, sz=1, seg=32):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r * s, segments=seg, ring_count=seg // 2, location=(x * s, y * s, z * s))
        ob = bpy.context.active_object; ob.scale = (sx, sy, sz)
        return self._add(ob, mat, tags, smooth=True)

    def ring(self, x, y, z, r, w, mat, tags=None, axis='z'):
        rot = {'z': (0, 0, 0), 'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0)}[axis]
        bpy.ops.mesh.primitive_torus_add(major_radius=r * s, minor_radius=w * s, major_segments=48, minor_segments=10, location=(x * s, y * s, z * s), rotation=rot)
        return self._add(bpy.context.active_object, mat, tags, smooth=True)

    def cut(self, ob, cutter):
        m = ob.modifiers.new('Cut', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cutter; m.solver = 'EXACT'
        cutter['tags'] = 'cutter'
        return ob

    def rod(self, a, b, r, mat, tags=None, v=12):
        """a cylinder from point a to point b (game units)"""
        from mathutils import Vector
        A, B = Vector((a[0] * s, a[1] * s, a[2] * s)), Vector((b[0] * s, b[1] * s, b[2] * s))
        d = B - A
        bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r * s, depth=d.length, location=(A + B) / 2)
        ob = bpy.context.active_object
        ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = d.to_track_quat('Z', 'Y')
        return self._add(ob, mat, tags, smooth=True)

    def turn(self, ob, px, py, pz, rot):
        """turns ob about the pivot (game units) by rot (degrees around x, y, z)"""
        from mathutils import Matrix
        ob.data.transform(ob.matrix_basis); ob.matrix_basis = Matrix.Identity(4)
        P = (px * s, py * s, pz * s)
        ob.data.transform(Matrix.Translation((-P[0], -P[1], -P[2])))
        ob.location = P; ob.rotation_euler = tuple(math.radians(a) for a in rot)
        return ob

    def jag(self, x, y, z, r, mat, tags, n=5, seed=1):
        """a broken stump: a few tilted shards around a point (where a piece broke off)"""
        R = __import__('random').Random(seed)
        for i in range(n):
            a = i / n * 6.283 + R.random()
            self.box(x + math.cos(a) * r * 0.5 - r * 0.22, y + math.sin(a) * r * 0.3 - r * 0.22, z - r * 0.2, x + math.cos(a) * r * 0.5 + r * 0.22, y + math.sin(a) * r * 0.3 + r * 0.22,
                     z + r * (0.3 + R.random() * 0.6), mat, tags, 0.02, rot=(R.uniform(-25, 25), R.uniform(-25, 25), R.uniform(0, 90)))


def scorch():
    return material('scorch', '#2A2230', color2='#4A4058', rough=0.95)


def soot(K, x, y, z, r, tags, mat=None):
    """a soot splotch flat against a wall facing the player (y = the wall's front)"""
    return K.ball(x, y - 1, z, r, mat or scorch(), tags, sx=1.0, sy=0.1, sz=0.75, seg=16)


# ---------- floor themes: every boss is rendered once for each floor it fights on ----------
# A boss's own materials are "dressed" for the floor: their colours lean towards the floor's palette, and what faces up
# gets the floor's weather (moss, soot, snow, rust ...). Emission (glows) is left alone. Files get '@<theme>' (boss
# layers) or '.<theme>' (shootable parts: block/<kind>.<theme>@circle); the game falls back to the plain ones.
THEME_DRESS = {
    'meadow': dict(tint='#5E9E4A', amount=0.18, top='#6FBF4A', top_amt=0.55, top_rough=0.9),
    'ember':  dict(tint='#7A2818', amount=0.42, top='#1A100E', top_amt=0.65, top_rough=0.95, heat='#FF5A10'),
    'frost':  dict(tint='#4A8EC4', amount=0.35, top='#F4FCFF', top_amt=0.85, top_rough=0.35),
    'storm':  dict(tint='#4A4AA0', amount=0.38, top='#B8BAF0', top_amt=0.25, top_rough=0.6),
    'iron':   dict(tint='#4A5468', amount=0.42, top='#9A4E26', top_amt=0.28, top_rough=0.9),
    'heart':  dict(tint='#C84A7E', amount=0.38, top='#FF9AC0', top_amt=0.2, top_rough=0.4),
}
BOSS_THEME = None   # set by render.py for a themed pass


def tkey(key):
    """the file name for the current theme pass"""
    if not BOSS_THEME: return key
    if key.startswith('block/'):
        kind, rest = key[6:].split('@', 1)
        return f'block/{kind}.{BOSS_THEME}@{rest}'
    return f'{key}@{BOSS_THEME}'


def _sock(node, ident):
    return next(x for x in list(node.inputs) + list(node.outputs) if x.identifier == ident)


def dress_materials():
    """leans every not-yet-dressed material towards the floor theme (see THEME_DRESS)"""
    if not BOSS_THEME: return
    D = THEME_DRESS[BOSS_THEME]
    for m in bpy.data.materials:
        if not m.use_nodes or m.get('dressed') or m.name.startswith('Dots'): continue
        nt = m.node_tree; p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not p: continue
        m['dressed'] = 1
        base = p.inputs['Base Color']
        if base.links: src = base.links[0].from_socket
        else:
            rgb = nt.nodes.new('ShaderNodeRGB'); rgb.outputs[0].default_value = base.default_value; src = rgb.outputs[0]
        glowy = p.inputs['Emission Strength'].default_value > 0.5
        tint = nt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'COLOR'
        tint.inputs[0].default_value = D['amount'] * (0.4 if glowy else 1)
        nt.links.new(src, _sock(tint, 'A_Color')); _sock(tint, 'B_Color').default_value = hexcol(D['tint'])
        # how much a point faces up (world normal z), broken up by noise so the edge looks natural
        geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9; nz.inputs['Detail'].default_value = 3
        add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = 0.35
        nt.links.new(nz.outputs['Fac'], add.inputs[0]); nt.links.new(sep.outputs['Z'], add.inputs[2])
        ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['From Min'].default_value = 0.78; ramp.inputs['From Max'].default_value = 0.92
        ramp.inputs['To Max'].default_value = D['top_amt'] * (0 if glowy else 1)
        nt.links.new(add.outputs[0], ramp.inputs['Value'])
        top = nt.nodes.new('ShaderNodeMix'); top.data_type = 'RGBA'; top.blend_type = 'MIX'
        nt.links.new(ramp.outputs['Result'], top.inputs[0]); nt.links.new(_sock(tint, 'Result_Color'), _sock(top, 'A_Color'))
        _sock(top, 'B_Color').default_value = hexcol(D['top'])
        nt.links.new(_sock(top, 'Result_Color'), base)
        # the weather is matte (snow a little glossy), whatever is under it
        if not p.inputs['Roughness'].links:
            r0 = p.inputs['Roughness'].default_value
            rm = nt.nodes.new('ShaderNodeMix'); rm.data_type = 'FLOAT'; nt.links.new(ramp.outputs['Result'], rm.inputs[0])
            _sock(rm, 'A_Float').default_value = r0; _sock(rm, 'B_Float').default_value = D['top_rough']
            nt.links.new(_sock(rm, 'Result_Float'), p.inputs['Roughness'])
        if D.get('heat') and not glowy:   # ember: a faint red heat in the low, dark parts
            p.inputs['Emission Color'].default_value = hexcol(D['heat']); p.inputs['Emission Strength'].default_value = max(p.inputs['Emission Strength'].default_value, 0.12)


def render_layers(sc, key, kit, glow=None):
    """renders boss/<key>-core, -cover, -hull, -hull-1, -hull-2 from one tagged build"""
    boss_camera(sc)
    obs = [o for o in kit.parts if o.name in bpy.data.objects]
    tags = lambda o: set(o.get('tags', 'hull').split(','))
    lamp = None
    if glow:   # the core lights up its own recess
        lamp = bpy.data.objects.new('coreglow', bpy.data.lights.new('coreglow', 'POINT'))
        lamp.data.energy = glow[1]; lamp.data.color = hexcol(glow[0])[:3]; lamp.location = tuple(v * s for v in glow[2]); sc.collection.objects.link(lamp)

    def show(fn):
        for o in obs: o.hide_render = 'cutter' in tags(o) or not fn(tags(o))
    if lamp: lamp.hide_render = False
    dress_materials()
    show(lambda t: 'core' in t); render_to(sc, tkey(f'boss/{key}-core'))
    if lamp: lamp.hide_render = True
    if any('cover' in tags(o) for o in obs):
        show(lambda t: 'cover' in t); render_to(sc, tkey(f'boss/{key}-cover'))
    # the hull is rendered with the cover there as a holdout: wherever the closed cover stands in front of the hull,
    # the hull picture is see-through, so the cover (drawn under it) shows - and the core once the cover moves away
    covers = [o for o in obs if 'cover' in tags(o)]
    for stage in (0, 1, 2):
        gone = {'b1', 'b2'} if stage == 2 else {'b1'} if stage == 1 else set()
        want = {'stub1', 'stub2'} if stage == 2 else {'stub1'} if stage == 1 else set()
        show(lambda t: ('hull' in t or bool(t & {'b1', 'b2', 'stub1', 'stub2', 'scorch1', 'scorch2'}))
             and not (t & gone) and not (t & {'stub1', 'stub2'} - want)
             and not ('scorch1' in t and stage < 1) and not ('scorch2' in t and stage < 2))
        for o in covers: o.hide_render = False; o.is_holdout = True
        render_to(sc, tkey(f'boss/{key}-hull' + ('' if stage == 0 else f'-{stage}')))
        for o in covers: o.is_holdout = False
    if lamp: bpy.data.objects.remove(lamp, do_unlink=True)


def part_camera(sc):
    set_view(sc, TILT, True)
    frame(sc, 2 * RENDER_BOX, 200)
    sc.camera.data.shift_y = 0   # the boss framing must not leak into the block-sized parts


def render_part(sc, key, build):
    """a shootable part, rendered like a block (radius 1 = the block radius; build places objects in blender units)"""
    clear_objects(); part_camera(sc)
    objs = build() or []
    dress_materials()
    render_to(sc, tkey(key))


def pod_base(mat, rim):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=1.0, depth=0.5, location=(0, 0, 0.25))
    o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
    bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.08; bv.segments = 3
    bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.07, major_segments=48, minor_segments=8, location=(0, 0, 0.5))
    bpy.context.active_object.data.materials.append(rim)


def bx(x0, y0, z0, x1, y1, z1, mat, bev=0.03):
    """a box in blender units for parts (y away from the player, z up)"""
    ob = prism('p', [(x0, -y0), (x1, -y0), (x1, -y1), (x0, -y1)], z1 - z0, bevel=bev)
    ob.location.z = z0; ob.data.materials.append(mat)
    return ob


def prim(kind, mat, smooth=True, **kw):
    getattr(bpy.ops.mesh, 'primitive_' + kind + '_add')(**kw)
    o = bpy.context.active_object; o.data.materials.append(mat)
    if smooth: bpy.ops.object.shade_smooth()
    return o


# ======================================================================================================
# 1. Brakk the Gatekeeper (meadow): a stone gatehouse on roller wheels; the core glows behind a portcullis.
def boss_gatekeeper(sc):
    clear_objects(); K = Kit()
    stone = material('gk_stone', '#A3ACBE', color2='#7E8AA3', rough=0.85, noise_bump=0.35, world_scale=True)
    moss = material('gk_moss', '#8FA6A0', color2='#5E9E4A', rough=0.9, noise_bump=0.4, world_scale=True)
    wood = material('gk_wood', '#8A5A33', color2='#6A4024', rough=0.75, noise_bump=0.25, world_scale=True)
    wood2 = material('gk_wood2', '#A8743F', rough=0.7, noise_bump=0.2)
    iron = material('gk_iron', '#3A3F55', rough=0.4, metal=0.8)
    gold = material('gk_gold', '#FFC83D', rough=0.3, metal=0.7, coat=0.4)
    roof = material('gk_roof', '#C0533B', color2='#9C3A2B', rough=0.6, noise_bump=0.2)
    cloth = material('gk_cloth', '#2F8F5B', rough=0.8)
    dark = material('gk_dark', '#1D1F3F', rough=1.0)
    sco = scorch()
    # chassis and roller wheels
    K.box(-165, -4, 6, 165, 70, 26, wood)
    for x in range(-150, 151, 50): K.box(x - 3, -6, 6, x + 3, 70, 27, iron, bev=0.01)
    for i, x in enumerate((-128, -64, 64, 128)):
        t = ['b2'] if i == 3 else None   # one wheel is lost late in the fight
        K.cyl(x, -10, 22, 22, 12, wood2, t, axis='y', v=40, bev=0.04)
        K.ring(x, -16, 22, 22, 2.6, iron, t, axis='y')
        K.cyl(x, -18, 22, 6, 6, iron, t, axis='y', v=16)
    K.jag(128, -6, 14, 18, wood2, ['stub2'], seed=4)
    # the gatehouse with its archway cut right through (the core and cover show behind)
    gh = K.box(-74, 6, 26, 74, 60, 210, stone)
    c1 = K.box(-37, -20, 20, 37, 80, 104, stone, ['cutter'], 0)
    c2 = K.cyl(0, 30, 104, 37, 100, stone, ['cutter'], axis='y', v=40, bev=0)
    K.cut(gh, c1); K.cut(gh, c2)
    arch = K.ring(0, 4, 104, 40, 3.5, iron, axis='y')
    K.cut(arch, K.box(-50, -10, 40, 50, 20, 104, iron, ['cutter'], 0))
    for side in (-1, 1): K.box(side * 44 - 3.5, 0, 26, side * 44 + 3.5, 8, 104, iron, bev=0.01)
    for i, x in enumerate(range(-66, 67, 22)):
        K.box(x - 7, 8, 210, x + 7, 58, 228, stone, ['b1'] if i in (1, 4) else ['b2'] if i in (2, 6) else None)
    K.jag(-44, 30, 212, 12, stone, ['stub1'], seed=1); K.jag(22, 30, 212, 12, stone, ['stub1'], seed=2)
    K.box(-76, 4, 196, 76, 62, 202, moss, bev=0.02)
    K.box(-24, 2, 128, 24, 5, 186, cloth, ['b1'], 0.01)
    K.box(-24, 2, 160, 24, 5, 186, cloth, ['stub1'], 0.01)   # the banner, torn short
    K.box(-28, 0, 186, 28, 6, 190, wood2, bev=0.01)
    K.cyl(0, 1, 160, 11, 2, gold, ['b1'], axis='y', v=24)
    for x, z in ((-50, 150), (40, 120), (-20, 180)): soot(K, x, 6, z, 14, ['scorch2'])
    for side in (-1, 1):
        K.box(74 if side > 0 else -104, 14, 26, 104 if side > 0 else -74, 54, 150, stone)
        for x in (86, 98): K.box(side * x - 6, 16, 150, side * x + 6, 52, 164, stone)
        tx = side * 128
        K.cyl(tx, 34, 111, 38, 170, stone, bev=0.05)
        lost_roof = side < 0
        K.cone(tx, 34, 232, 46, 72, roof, ['b2'] if lost_roof else None)
        K.ball(tx, 34, 270, 5, gold, ['b2'] if lost_roof else None)
        if lost_roof: K.jag(tx, 34, 198, 24, roof, ['stub2'], n=6, seed=3)
        K.ring(tx, 34, 194, 39, 3, moss)
        for z in (140, 92): K.box(tx - 3, -4.5, z, tx + 3, 2, z + 22, dark, bev=0.005)
        soot(K, tx, -4, 85, 16, ['scorch1'])
    # the portcullis (cover) and the core in its recess
    for x in range(-32, 33, 11):
        K.cyl(x, 14, 76, 2.6, 96, iron, ['cover'], v=10, bev=0)
        K.cone(x, 14, 24, 3.4, 9, iron, ['cover'], v=10).rotation_euler = (math.pi, 0, 0)
    for z in range(40, 125, 17): K.box(-36, 11, z - 2.2, 36, 17, z + 2.2, iron, ['cover'], 0.01)
    K.box(-44, 40, 20, 44, 48, 150, dark, ['core'], 0.01)
    K.box(-44, 8, 20, 44, 48, 26, dark, ['core'], 0.01)
    K.ball(0, 30, 66, 20, material('gk_core', '#FFE27A', rough=0.2, emit='#FFC83D', emit_strength=6), ['core'])
    for axis in ('x', 'y', 'z'): K.ring(0, 30, 66, 24, 2, iron, ['core'], axis=axis)
    render_layers(sc, 'gatekeeper', K, glow=('#FFC83D', 60, (0, 20, 66)))

    def plate():
        objs = []
        for i in range(4):
            x0 = -1 + i * 0.5
            o = prism('plank', [(x0 + 0.03, -1), (x0 + 0.47, -1), (x0 + 0.47, 1), (x0 + 0.03, 1)], 0.42, bevel=0.06); o.data.materials.append(wood if i % 2 else wood2); objs.append(o)
        for y in (-0.55, 0.55):
            o = prism('band', [(-1.04, y - 0.12), (1.04, y - 0.12), (1.04, y + 0.12), (-1.04, y + 0.12)], 0.5, bevel=0.03); o.data.materials.append(iron); objs.append(o)
            for x in (-0.75, -0.25, 0.25, 0.75): objs.append(prim('uv_sphere', gold, radius=0.08, segments=10, ring_count=5, location=(x, -y, 0.52)))
        for o in objs: place_on_footprint(o, 0.5)
    render_part(sc, 'block/gk_plate@square-0', plate)

    def launcher():
        pod_base(stone, iron)
        for side in (-1, 1): bx(side * 0.55 - 0.1, -0.2, 0.5, side * 0.55 + 0.1, 0.2, 1.25, wood)
        bx(-0.65, -0.06, 1.12, 0.65, 0.06, 1.24, iron)
        bx(-0.09, -0.9, 1.1, 0.09, 0.5, 1.26, wood2).rotation_euler = (math.radians(-18), 0, 0)
        bx(-0.3, -1.05, 1.0, 0.3, -0.55, 1.35, wood)
        bx(-0.2, -0.95, 1.3, 0.2, -0.62, 1.62, material('gk_rock', '#A3ACBE', color2='#7E8AA3', rough=0.85, noise_bump=0.4))
    render_part(sc, 'block/gk_launcher@circle', launcher)

    def ram():
        pod_base(stone, iron)
        for side in (-1, 1): bx(side * 0.6 - 0.1, 0.2, 0.5, side * 0.6 + 0.1, 0.4, 1.5, wood)
        bx(-0.72, 0.2, 1.4, 0.72, 0.4, 1.56, wood2)
        prim('cylinder', wood, vertices=20, radius=0.24, depth=1.7, location=(0, -0.15, 1.0), rotation=(math.pi / 2, 0, 0))
        prim('cone', iron, vertices=20, radius1=0.34, radius2=0.12, depth=0.45, location=(0, -1.1, 1.0), rotation=(math.pi / 2, 0, 0))
        for y in (-0.6, 0.3): prim('torus', iron, major_radius=0.26, minor_radius=0.05, location=(0, y, 1.0), rotation=(math.pi / 2, 0, 0))
    render_part(sc, 'block/gk_ram@circle', ram)


BOSS_RENDER = {'gatekeeper': boss_gatekeeper}


# ======================================================================================================
# 2. Mother Skrell (meadow): a great armoured beetle; its wing shells part to show the glowing egg sac.
def boss_broodmother(sc):
    clear_objects(); K = Kit()
    shell = material('bm_shell', '#2E7A58', color2='#1E4F3C', rough=0.3, coat=0.8, noise_bump=0.1)
    shell2 = material('bm_shell2', '#3E9A6E', rough=0.25, coat=0.9)
    under = material('bm_under', '#3A3448', rough=0.6)
    gold = material('bm_gold', '#E8B84A', rough=0.3, metal=0.7, coat=0.4)
    eye = material('bm_eye', '#FFB13D', rough=0.2, emit='#FF8A1E', emit_strength=4)
    egg = material('bm_egg', '#FFE6B0', rough=0.35, emit='#FF9A3C', emit_strength=1.6, coat=0.5)
    dark = material('bm_dark', '#1E1A2E', rough=1.0)
    # six legs, bent at the knee
    for side in (-1, 1):
        for i, y in enumerate((10, 50, 90)):
            t = ['b2'] if (side > 0 and i == 0) else None
            K.box(side * 110, y - 5, 30, side * 168, y + 5, 42, under, t, 0.02, rot=(0, side * -25, side * (i - 1) * 18))
            K.box(side * 160, y - 5, 0, side * 172, y + 5, 40, under, t, 0.02)
            K.ball(side * 166, y, 41, 7, gold, t)
    K.jag(150, 10, 20, 14, under, ['stub2'], seed=7)
    # the body: an underside and a thorax with the egg sac in its open back; the two shell halves close over it
    K.ball(0, 60, 48, 112, under, sx=1.25, sy=0.95, sz=0.45)
    K.ball(0, 64, 70, 96, shell, sx=1.3, sy=0.95, sz=0.3)                          # a low rim of shell
    K.ball(0, 50, 100, 62, dark, ['core'], sx=1.0, sy=0.8, sz=0.3)
    for x, z in ((-28, 120), (0, 128), (28, 120), (-14, 110), (14, 110), (0, 142), (-40, 108), (40, 108)):
        K.ball(x, 46, z, 15, egg, ['core'], sx=0.85, sz=1.1)
    for side in (-1, 1):                                                          # the wing shells (cover) close over the eggs
        K.ball(side * 48, 50, 118, 84, shell2, ['cover'], sx=0.62, sy=0.9, sz=0.55)
        K.box(side * 4 - 3 if side > 0 else -7, 0, 164, side * 4 + 3 if side > 0 else -1, 110, 170, gold, ['cover'], 0.01)
        for k in range(3): K.ball(side * (30 + k * 22), 20 + k * 30, 158 - k * 8, 5, gold, ['cover'])
    K.ball(0, -24, 66, 48, shell, sx=1.15, sy=0.8, sz=0.8)                         # head
    for side in (-1, 1):
        K.ball(side * 22, -56, 80, 9, eye)
        K.cyl(side * 16, -30, 120, 2.5, 60, under, ['b1'] if side < 0 else None, v=10).rotation_euler = (math.radians(-35), math.radians(side * 20), 0)
    K.jag(-16, -40, 98, 8, under, ['stub1'], n=3, seed=2)
    for i, x in enumerate((-90, -45, 0, 45, 90)):                                 # spikes along the shell rim
        K.cone(x, 120, 170 - abs(x) * 0.6, 9, 30, gold, ['b1'] if i in (0, 3) else ['b2'] if i == 4 else None, v=12)
    for x, z in ((-70, 100), (60, 90)): soot(K, x, -40, z, 18, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'broodmother', K, glow=('#FF9A3C', 50, (0, 30, 130)))

    def jaw(side):
        def b():
            pod_base(under, gold)
            for k in (1, -1):
                o = prim('cone', shell, vertices=16, radius1=0.28, radius2=0.04, depth=1.3, location=(side * 0.25 + k * 0.32, -0.5, 0.9), rotation=(math.radians(70), 0, math.radians(k * 20)))
            prim('uv_sphere', shell2, radius=0.45, location=(0, 0.1, 0.85))
        return b
    render_part(sc, 'block/bm_jaw_l@circle', jaw(-1))
    render_part(sc, 'block/bm_jaw_r@circle', jaw(1))

    def eggb():
        prim('uv_sphere', egg, radius=0.85, location=(0, 0, 0.75)).scale = (0.9, 0.9, 1.0)
        for a in range(5): prim('uv_sphere', shell2, radius=0.16, location=(math.cos(a * 1.3) * 0.6, math.sin(a * 1.3) * 0.6, 1.0))
    render_part(sc, 'block/bm_egg@circle', eggb)


# ======================================================================================================
# 3. Kessa & Vex (meadow): twin windmill towers on one wagon; their doors open in turn.
def boss_twins(sc):
    clear_objects(); K = Kit()
    stone = material('tw_stone', '#C9C3B0', color2='#A59E88', rough=0.85, noise_bump=0.3, world_scale=True)
    wood = material('tw_wood', '#8A5A33', color2='#6A4024', rough=0.75, noise_bump=0.25, world_scale=True)
    sail = material('tw_sail', '#F4ECD8', rough=0.8)
    red = material('tw_red', '#E2483D', rough=0.5, coat=0.3)
    blue = material('tw_blue', '#3D7BE2', rough=0.5, coat=0.3)
    iron = material('tw_iron', '#3A3F55', rough=0.4, metal=0.8)
    dark = material('tw_dark', '#1D1F3F', rough=1.0)
    K.box(-170, -4, 6, 170, 70, 24, wood)
    for x in (-140, -50, 50, 140):
        K.cyl(x, -10, 20, 18, 12, wood, ['b2'] if x == -140 else None, axis='y', v=32)
        K.ring(x, -16, 20, 18, 2.2, iron, ['b2'] if x == -140 else None, axis='y')
    K.jag(-140, -6, 12, 14, wood, ['stub2'], seed=5)
    K.box(-50, 20, 120, 50, 44, 140, wood)                    # the bridge between them
    for x in range(-44, 45, 11): K.box(x - 2, 22, 140, x + 2, 42, 156, wood, ['b1'] if x in (-22, 22) else None, 0.005)
    for side, trim, glowc in ((-1, red, '#FF6A5A'), (1, blue, '#6AA8FF')):
        tx = side * 95
        tower = K.cyl(tx, 40, 110, 48, 172, stone, bev=0.04)
        K.cut(tower, K.box(tx - 22, -20, 20, tx + 22, 100, 80, stone, ['cutter'], 0))      # the doorway, right through (the core shows behind)
        K.cone(tx, 40, 226, 56, 54, trim, ['b2'] if side > 0 else None)
        if side > 0: K.jag(tx, 40, 200, 26, trim, ['stub2'], seed=9)
        K.ring(tx, 40, 196, 49, 3, trim)
        K.ball(tx, -12, 180, 8, iron)
        for k in range(4):                                     # windmill sails
            a = k * 90 + (20 if side < 0 else 65)
            K.turn(K.box(tx - 6, -16, 184, tx + 6, -12, 262, sail, ['b1'] if (k == 1 and side < 0) else None, 0.01), tx, -14, 180, (0, a, 0))
        K.box(tx - 26, -2, 82, tx + 26, 4, 88, trim)          # lintel
        K.box(tx - 22, -10, 20, tx + 22, -6, 80, wood, ['cover'], 0.01)   # the door, in the doorway's front
        K.box(tx - 22, -12, 46, tx + 22, -10, 52, iron, ['cover'], 0.005)
        K.box(tx - 26, 36, 18, tx + 26, 44, 84, dark, ['core'], 0.01)
        K.ball(tx, 28, 48, 17, material('tw_core' + str(side), glowc, rough=0.2, emit=glowc, emit_strength=6), ['core'])
        soot(K, tx + side * 20, -8, 130, 14, ['scorch1' if side < 0 else 'scorch2'])
    render_layers(sc, 'twins', K, glow=('#FFFFFF', 40, (0, 0, 50)))

    def banner(col, emblem):
        def b():
            pod_base(stone, iron)
            prim('cylinder', wood, vertices=10, radius=0.07, depth=1.6, location=(0, 0, 1.2))
            o = bx(-0.05, -0.55, 1.0, 0.05, 0.55, 1.9, col); o.rotation_euler = (0, 0, math.radians(90))
            prim('uv_sphere', emblem, radius=0.2, location=(0, -0.1, 1.5))
        return b
    render_part(sc, 'block/tw_kessa@circle', banner(red, sail))
    render_part(sc, 'block/tw_vex@circle', banner(blue, sail))


# ======================================================================================================
# 4. Varrok the Warden (ember): a furnace tank on treads; the furnace doors part when it vents.
def boss_warden(sc):
    clear_objects(); K = Kit()
    iron = material('wd_iron', '#4A4352', color2='#3A3440', rough=0.45, metal=0.7, noise_bump=0.15, world_scale=True)
    iron2 = material('wd_iron2', '#5E5568', rough=0.4, metal=0.75)
    brass = material('wd_brass', '#C8923E', rough=0.3, metal=0.85, coat=0.3)
    tread = material('wd_tread', '#24212A', rough=0.8)
    dark = material('wd_dark', '#1A1418', rough=1.0)
    for side in (-1, 1):                                       # treads
        K.box(side * 175, -8, 0, side * 90, 70, 34, tread, None, 0.06) if side > 0 else K.box(-175, -8, 0, -90, 70, 34, tread, None, 0.06)
        for k in range(5): K.cyl(side * (100 + k * 18), -10, 17, 13, 8, iron2, ['b2'] if (side > 0 and k == 4) else None, axis='y', v=20)
    K.box(-150, 0, 30, 150, 74, 120, iron, None, 0.08)       # body
    K.box(-120, 10, 120, 120, 66, 190, iron, None, 0.06)     # upper deck
    furnace = K.box(-60, -2, 30, 60, 20, 150, iron2, None, 0.04)
    K.cut(furnace, K.box(-38, -20, 40, 38, 30, 130, iron2, ['cutter'], 0))
    K.box(-62, -6, 148, 62, 4, 156, brass, None, 0.01)
    for side in (-1, 1):
        K.box(side * 2 - 2 if side > 0 else -40, 6, 40, 40 if side > 0 else -2, 10, 130, iron2, ['cover'], 0.02) if False else None
    K.box(-38, 6, 40, -1, 10, 130, iron2, ['cover'], 0.02); K.box(1, 6, 40, 38, 10, 130, iron2, ['cover'], 0.02)
    for side in (-1, 1):
        for z in (60, 90, 120): K.box(side * 30 - 4, 2, z - 3, side * 30 + 4, 6, z + 3, brass, ['cover'], 0.005)
    K.box(-40, 26, 32, 40, 34, 140, dark, ['core'], 0.01)
    K.ball(0, 22, 84, 26, material('wd_fire', '#FFB040', rough=0.3, emit='#FF6A1A', emit_strength=7), ['core'], sx=1.1, sz=1.4)
    for i, x in enumerate((-80, 80)):                         # chimneys
        K.cyl(x, 40, 230, 16, 84, iron2, ['b1'] if i == 0 else None)
        K.ring(x, 40, 272, 17, 3, brass, ['b1'] if i == 0 else None)
        if i == 0: K.jag(x, 40, 196, 16, iron2, ['stub1'], seed=11)
    K.cyl(0, 40, 214, 22, 50, iron2); K.cone(0, 40, 254, 30, 30, brass)
    for x in range(-110, 111, 44): K.ball(x, -3, 112, 5, brass)
    for x, z in ((-110, 80), (100, 150), (-30, 170)): soot(K, x, -2, z, 16, ['scorch2'] if x > 0 else ['scorch1'])
    K.box(100, -4, 140, 130, 4, 170, iron2, ['b2'])
    K.jag(115, 0, 140, 14, iron2, ['stub2'], seed=12)
    render_layers(sc, 'warden', K, glow=('#FF6A1A', 80, (0, 0, 84)))

    def blade():
        pod_base(iron2, brass)
        prim('cylinder', iron, vertices=16, radius=0.2, depth=0.6, location=(0, 0, 0.8))
        for a in range(3):
            o = bx(-0.08, -1.05, 1.0, 0.08, 0.0, 1.1, material('wd_steel', '#D8DEE8', rough=0.2, metal=0.9)); o.rotation_euler = (0, 0, math.radians(a * 120 + 15))
    render_part(sc, 'block/wd_blade@circle', blade)


# ======================================================================================================
# 5. Ignar the Pyre Lord (ember): a volcano forge; a crust of basalt seals the magma heart until its valves break.
def boss_pyre(sc):
    clear_objects(); K = Kit()
    rock = material('py_rock', '#4A2A2E', color2='#2E1A1E', rough=0.9, noise_bump=0.5, world_scale=True)
    brick = material('py_brick', '#7A4A3A', color2='#5A3428', rough=0.85, noise_bump=0.3, world_scale=True)
    lava = material('py_lava', '#FF8A2A', rough=0.4, emit='#FF5A10', emit_strength=5)
    crust = material('py_crust', '#2A1A1E', color2='#5A2A1E', rough=0.9, noise_bump=0.6)
    iron = material('py_iron', '#3A3440', rough=0.4, metal=0.8)
    K.cyl(0, 40, 22, 170, 44, brick, bev=0.06)                # forge base ring
    for x in range(-150, 151, 30): K.box(x - 9, -6, 44, x + 9, 20, 60, brick, ['b1'] if x in (-90, 60) else ['b2'] if x in (-30, 120) else None, 0.02)
    vol = K.cone(0, 40, 130, 150, 180, rock, r2=56, v=40)      # the mountain
    K.cut(vol, K.cyl(0, 40, 210, 48, 60, rock, ['cutter'], bev=0))
    # lava running down its front, from the crater rim to the foot
    for k, ang in enumerate((-50, -20, 15, 45)):
        a0, a1 = math.radians(ang - 90), math.radians(ang * 1.15 - 90)
        top = (math.cos(a0) * 58, 40 + math.sin(a0) * 58, 218)
        mid = (math.cos(a1) * 105, 40 + math.sin(a1) * 105, 128)
        bot = (math.cos(a1) * 152, 40 + math.sin(a1) * 152, 42)
        t = ['b1'] if k == 2 else None
        K.rod(top, mid, 6, lava, t); K.rod(mid, bot, 7, lava, t); K.ball(*mid, 7, lava, t)
    K.cyl(0, 40, 196, 46, 10, material('py_dark', '#1A0E10', rough=1), ['core'], bev=0)
    K.ball(0, 40, 206, 34, material('py_heart', '#FFD27A', rough=0.2, emit='#FF7A1A', emit_strength=8), ['core'], sz=0.8)
    K.cyl(0, 40, 214, 50, 10, crust, ['cover'], bev=0.04)    # the basalt crust
    for a in range(6): K.turn(K.box(-3, -8, 218, 3, 88, 222, lava, ['cover'], 0.01), 0, 40, 220, (0, 0, a * 30))   # glowing cracks in the crust
    for x, z in ((-70, 110), (70, 90)): soot(K, x, -30, z, 22, ['scorch1'] if x < 0 else ['scorch2'])
    K.jag(-90, -4, 50, 12, brick, ['stub1'], seed=21); K.jag(60, -4, 50, 12, brick, ['stub1'], seed=22)
    K.cone(-70, 0, 196, 16, 44, rock, ['b2'], r2=3)   # a rock spire on its flank
    render_layers(sc, 'pyre', K, glow=('#FF6A1A', 120, (0, 0, 206)))

    def valve():
        pod_base(brick, iron)
        prim('cylinder', iron, vertices=20, radius=0.38, depth=0.9, location=(0, 0, 0.95))
        prim('torus', material('py_wheel', '#C8423A', rough=0.4, metal=0.5), major_radius=0.55, minor_radius=0.08, location=(0, 0, 1.45))
        for a in range(4): bx(-0.04, -0.55, 1.42, 0.04, 0.55, 1.48, iron).rotation_euler = (0, 0, math.radians(a * 45))
        prim('uv_sphere', lava, radius=0.22, location=(0, -0.42, 0.9))
    render_part(sc, 'block/py_valve@circle', valve)


# ======================================================================================================
# 6. Rimeclaw the Frost King (frost): an ice-shelled crab; a frost dome over its heart thaws when its ice plates break.
def boss_frostking(sc):
    clear_objects(); K = Kit()
    shell = material('fk_shell', '#5E8EC2', color2='#3E6A9E', rough=0.25, coat=0.9, noise_bump=0.1)
    ice = material('fk_ice', '#CFF4FF', rough=0.05, coat=1.0)
    under = material('fk_under', '#2E3E64', rough=0.6)
    eye = material('fk_eye', '#BFF0FF', rough=0.1, emit='#7FDFFF', emit_strength=5)
    for side in (-1, 1):                                       # legs
        for i, y in enumerate((20, 60)):
            K.box(side * 120, y - 6, 20, side * 178, y + 6, 32, under, ['b2'] if (side < 0 and i == 1) else None, 0.02, rot=(0, side * -30, side * (i - 0.5) * 20))
    K.jag(-150, 60, 20, 12, under, ['stub2'], seed=31)
    K.ball(0, 60, 60, 140, shell, sx=1.1, sy=0.7, sz=0.45)    # the flat shell
    for i, (x, h) in enumerate(((-100, 60), (-60, 90), (60, 84), (100, 56), (-20, 70), (24, 64))):   # ice crystals on its back
        K.cone(x, 80, 90 + h / 2, 14, h, ice, ['b1'] if i in (1, 4) else ['b2'] if i == 3 else None, v=6)
    K.jag(-60, 80, 96, 12, ice, ['stub1'], seed=32)
    K.box(-50, 40, 70, 50, 60, 140, material('fk_dark', '#14203A', rough=1), ['core'], 0.01)
    K.ball(0, 36, 108, 26, material('fk_heart', '#E8FBFF', rough=0.1, emit='#8FE6FF', emit_strength=7), ['core'])
    K.ball(0, 30, 108, 42, ice, ['cover'], sx=1.2, sy=0.6, sz=1.0)   # the frost dome
    for side in (-1, 1):                                       # eyes on stalks
        K.cyl(side * 26, -30, 96, 3, 40, under, ['b1'] if side > 0 else None, v=10)
        K.ball(side * 26, -30, 118, 8, eye, ['b1'] if side > 0 else None)
    for x, z in ((-90, 70), (80, 66)): soot(K, x, -40, z, 16, ['scorch1'] if x < 0 else ['scorch2'], material('frostbite', '#203050', color2='#4A6A9A', rough=0.9))
    render_layers(sc, 'frostking', K, glow=('#8FE6FF', 60, (0, 10, 108)))

    def claw():
        pod_base(under, shell)
        for k in (1, -1): prim('cone', shell, vertices=16, radius1=0.4, radius2=0.05, depth=1.4, location=(k * 0.28, -0.4, 0.95), rotation=(math.radians(72), 0, math.radians(k * 24)))
        prim('uv_sphere', ice, radius=0.3, location=(0, 0.2, 1.1))
    render_part(sc, 'block/fk_claw@circle', claw)

    def iceplate():
        o = prism('ice', [(-0.95, -1), (0.95, -1), (1.0, 1), (-1.0, 1)], 0.6, bevel=0.12); o.data.materials.append(ice); place_on_footprint(o, 0.6)
        for x in (-0.4, 0.3):
            c = prim('cone', ice, vertices=6, radius1=0.25, radius2=0, depth=0.6, location=(x, 0.1, 0.9)); c.scale.y = 1 / math.cos(TILT)
    render_part(sc, 'block/fk_ice@square-0', iceplate)


# ======================================================================================================
# 7. The Storm Idol of Zul (frost): a floating stone totem with lightning rods; its eye opens when it discharges.
def boss_stormidol(sc):
    clear_objects(); K = Kit()
    stone = material('si_stone', '#5A5C9E', color2='#3E407A', rough=0.85, noise_bump=0.35, world_scale=True)
    gold = material('si_gold', '#FFD24D', rough=0.3, metal=0.8, coat=0.3)
    glow = material('si_glow', '#BFD0FF', rough=0.2, emit='#8FA8FF', emit_strength=5)
    K.cyl(0, 40, 20, 90, 20, stone, bev=0.05)                 # its plinth, cracked and floating rocks around
    for i, (x, z, r) in enumerate(((-150, 90, 18), (150, 120, 14), (-120, 190, 12), (130, 210, 16), (-160, 150, 10))):
        K.ball(x, 40, z, r, stone, ['b1'] if i == 2 else ['b2'] if i == 4 else None, seg=8)
    for k, (w, z0, z1) in enumerate(((150, 30, 90), (130, 90, 170), (104, 170, 240))):   # three stacked faces
        blk = K.box(-w / 2, 4, z0, w / 2, 76, z1, stone, None, 0.06)
    K.cut(blk, K.cyl(0, 0, 205, 26, 40, stone, ['cutter'], axis='y', bev=0))   # the eye socket
    for side in (-1, 1):                                       # carved brows and mouths
        K.box(side * 50 - 22, 0, 216, side * 50 + 22, 6, 226, gold, ['b1'] if side > 0 else None, 0.01, rot=(0, side * -12, 0))
        K.box(side * 30 - 16, 0, 120, side * 30 + 16, 6, 128, gold, None, 0.01)
        K.box(side * 66 - 4, -2, 30, side * 66 + 4, 4, 170, glow)                           # glowing runes
    K.jag(50, 2, 220, 10, gold, ['stub1'], seed=41)
    K.box(-30, 10, 180, 30, 20, 230, material('si_dark', '#151735', rough=1), ['core'], 0.01)
    K.ball(0, 6, 205, 20, material('si_core', '#E6ECFF', rough=0.1, emit='#9FB4FF', emit_strength=9), ['core'])
    K.cyl(0, -2, 205, 27, 6, stone, ['cover'], axis='y', bev=0.03)      # the stone eyelid (closes like an iris)
    K.ring(0, -6, 205, 26, 2.5, gold, ['cover'], axis='y')
    K.cone(0, 40, 268, 40, 50, gold, ['b2'], v=4)                        # a golden crown
    K.jag(0, 40, 244, 18, gold, ['stub2'], seed=42)
    for x, z in ((-50, 70), (40, 150)): soot(K, x, 4, z, 16, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'stormidol', K, glow=('#9FB4FF', 70, (0, -10, 205)))

    def rod():
        pod_base(stone, gold)
        prim('cylinder', gold, vertices=12, radius=0.08, depth=1.7, location=(0, 0, 1.3))
        prim('uv_sphere', glow, radius=0.24, location=(0, 0, 2.15))
        for z in (0.9, 1.4): prim('torus', gold, major_radius=0.22, minor_radius=0.04, location=(0, 0, z))
    render_part(sc, 'block/si_rod@circle', rod)


# ======================================================================================================
# 8. Nyx the Shade (storm): a haunted lantern tower that jumps about, leaving ghost copies of itself.
def boss_shade(sc):
    clear_objects(); K = Kit()
    stone = material('ny_stone', '#3E3460', color2='#2A2244', rough=0.8, noise_bump=0.3, world_scale=True)
    iron = material('ny_iron', '#2A2438', rough=0.4, metal=0.8)
    cloth = material('ny_cloth', '#5A3F8A', rough=0.9)
    glow = material('ny_glow', '#E6D6FF', rough=0.2, emit='#B58CFF', emit_strength=6)
    K.cyl(0, 40, 14, 70, 28, stone, bev=0.05)
    tower = K.cone(0, 40, 110, 52, 170, stone, r2=34, v=8)
    K.cut(tower, K.box(-26, -30, 120, 26, 60, 176, stone, ['cutter'], 0))   # the lantern window
    for side in (-1, 1):                                       # tattered banners
        K.box(side * 46 - 14, -2, 40, side * 46 + 14, 2, 150, cloth, ['b1'] if side < 0 else None, 0.01, rot=(0, side * 6, 0))
        K.box(side * 46 - 14, -2, 110, side * 46 + 14, 2, 150, cloth, ['stub1'] if side < 0 else ['hull'], 0.01) if side < 0 else None
    K.cone(0, 40, 236, 48, 60, iron, ['b2'], v=8)
    K.jag(0, 40, 200, 22, iron, ['stub2'], seed=51)
    for k in range(4): K.box(-28 + k * 18 - 2, -4, 118, -28 + k * 18 + 2, 2, 178, iron, ['cover'], 0.005)   # bars (a grate that fades)
    K.box(-28, 30, 116, 28, 44, 180, material('ny_dark', '#0E0A1A', rough=1), ['core'], 0.01)
    K.ball(0, 20, 148, 22, glow, ['core'], sz=1.3)
    for z in range(40, 200, 40): K.ball(-30 + (z % 80), -26, z, 6, glow, ['b1'] if z == 120 else None)   # wisps
    for x, z in ((-34, 80), (30, 100)): soot(K, x, -30, z, 12, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'shade', K, glow=('#B58CFF', 60, (0, 0, 148)))

    def wisp():
        prim('uv_sphere', glow, radius=0.55, location=(0, 0, 0.9))
        for a in range(3): prim('uv_sphere', cloth, radius=0.2, location=(math.cos(a * 2.1) * 0.6, math.sin(a * 2.1) * 0.6, 0.5))
    render_part(sc, 'block/ny_wisp@circle', wisp)


# ======================================================================================================
# 9. The Colossus (storm / iron): a giant stone golem torso; its chest opens only while both arms are broken.
def boss_colossus(sc):
    clear_objects(); K = Kit()
    stone = material('co_stone', '#9A9284', color2='#6E6758', rough=0.9, noise_bump=0.5, world_scale=True)
    moss = material('co_moss', '#6A9A5A', color2='#4E7A42', rough=0.9, noise_bump=0.4)
    rune = material('co_rune', '#9FFFE0', rough=0.2, emit='#3DFFC0', emit_strength=5)
    dark = material('co_dark', '#151A1A', rough=1)
    # a hunched golem of boulders rising out of rubble
    for i, (x, y, r) in enumerate(((-150, 10, 26), (-110, -10, 20), (140, 0, 24), (100, -12, 18), (-40, -14, 16), (50, -16, 14))):
        K.ball(x, y, r * 0.6, r, stone, seg=10)
    belly = K.ball(0, 50, 60, 112, stone, sx=1.15, sy=0.75, sz=0.62, seg=16)    # hips and belly
    chest = K.ball(0, 40, 130, 100, stone, sx=1.15, sy=0.7, sz=0.75, seg=16)    # chest, with a hole right through for the core
    hole = K.cyl(0, 40, 120, 44, 200, stone, ['cutter'], axis='y', bev=0)
    K.cut(chest, hole); K.cut(belly, hole)
    for side in (-1, 1):
        K.ball(side * 118, 40, 168, 50, stone, ['b2'] if side > 0 else None, seg=12)   # boulder shoulders
        K.ball(side * 118, 20, 196, 22, moss, ['b1'] if side < 0 else None, sz=0.5)
    K.jag(118, 40, 160, 34, stone, ['stub2'], n=6, seed=61)
    K.ball(0, 50, 212, 40, stone, sx=1.1, sy=0.9, sz=0.85, seg=14)              # head, low between the shoulders
    for side in (-1, 1): K.ball(side * 15, 16, 214, 7, rune)
    K.box(-22, 14, 196, 22, 20, 202, dark, None, 0.02)                           # a grim mouth
    K.ball(0, 50, 246, 24, moss, ['b1'], sz=0.45)
    for k, (x0, z0, x1, z1) in enumerate(((-80, 90, -40, 150), (60, 70, 90, 140), (-20, 40, 30, 70))):   # glowing rune cracks
        K.box(x0, -30, z0, x0 + 6, -24, z1, rune, ['scorch1'] if k == 2 else None, 0.01, rot=(0, (x1 - x0) * 0.4, 0))
    for side in (-1, 1): K.ball(side * 36, -18, 120, 46, stone, ['cover'], sx=0.75, sy=0.4, sz=1.0, seg=14)   # chest plates (part sideways)
    for side in (-1, 1): K.box(side * 30 - 3, -40, 110, side * 30 + 3, -34, 136, rune, ['cover'], 0.01)
    K.ball(0, 10, 120, 56, dark, ['core'], sx=1.0, sy=0.5, sz=0.9)
    K.ball(0, 0, 120, 28, material('co_core', '#CFFFF0', rough=0.1, emit='#3DFFC0', emit_strength=7), ['core'], sz=1.2)
    for x, z in ((-90, 100), (80, 160)): soot(K, x, -28, z, 18, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'colossus', K, glow=('#3DFFC0', 70, (0, 0, 120)))

    def fist():
        pod_base(stone, moss)
        prim('uv_sphere', stone, radius=0.75, location=(0, -0.1, 1.0), segments=12, ring_count=8)
        for k in range(4): prim('uv_sphere', stone, radius=0.24, location=(-0.45 + k * 0.3, -0.7, 1.25), segments=8, ring_count=6)
        prim('uv_sphere', rune, radius=0.12, location=(0, -0.6, 1.6))
    render_part(sc, 'block/co_fist@circle', fist)


# ======================================================================================================
# 10. Gearheart the Siege Engine (iron): clockwork; a gear shield spins in front of the mainspring, one gap in it.
def boss_siege(sc):
    clear_objects(); K = Kit()
    iron = material('sg_iron', '#6A7484', color2='#4A5262', rough=0.4, metal=0.8, noise_bump=0.1, world_scale=True)
    brass = material('sg_brass', '#D8A44A', rough=0.3, metal=0.9, coat=0.3)
    dark = material('sg_dark', '#14161E', rough=1)
    K.box(-170, -6, 0, 170, 74, 30, material('sg_tread', '#24262E', rough=0.8), None, 0.06)
    body = K.box(-150, 0, 30, 150, 70, 170, iron, None, 0.06)
    K.cut(body, K.cyl(0, 10, 100, 66, 40, iron, ['cutter'], axis='y', bev=0))
    for i, (x, z, r) in enumerate(((-110, 120, 34), (112, 90, 28), (-60, 190, 22), (90, 180, 30))):   # big gears
        K.cyl(x, -4, z, r, 8, brass, ['b1'] if i == 2 else ['b2'] if i == 3 else None, axis='y', v=24)
        for k in range(10):
            a = k * 36
            K.turn(K.box(x - 3, -6, z + r - 2, x + 3, 2, z + r + 8, brass, ['b1'] if i == 2 else ['b2'] if i == 3 else None, 0.005), x, -2, z, (0, a, 0))
    K.jag(90, 0, 176, 18, brass, ['stub2'], seed=71)
    for x in (-130, 130): K.cyl(x, 40, 220, 14, 100, iron); K.ring(x, 40, 270, 15, 3, brass)
    K.box(-60, 10, 40, 60, 20, 160, dark, ['core'], 0.01)
    K.cyl(0, 6, 100, 30, 10, material('sg_spring', '#FFE6A0', rough=0.2, emit='#FFB040', emit_strength=6), ['core'], axis='y')
    # the gear shield: a disc with one gap at the bottom (the game turns it so the gap follows the opening)
    shield = material('sg_shield', '#3E4656', color2='#2E3442', rough=0.35, metal=0.85, noise_bump=0.05)
    disc = K.cyl(0, -10, 100, 84, 10, shield, ['cover'], axis='y', v=48, bev=0.03)
    K.cut(disc, K.box(-18, -30, 6, 18, 10, 96, shield, ['cutter'], 0))        # the slot: from the hub down to the rim
    rim = K.ring(0, -16, 100, 84, 3.5, brass, ['cover'], axis='y')
    K.cut(rim, K.box(-18, -30, 6, 18, 10, 40, brass, ['cutter'], 0))
    K.cyl(0, -18, 100, 14, 8, brass, ['cover'], axis='y', v=24)               # the hub
    for k in range(16):
        a = k * 22.5
        if 160 < a < 200: continue
        K.turn(K.box(-4, -14, 182, 4, -6, 194, brass, ['cover'], 0.005), 0, -10, 100, (0, a, 0))
    for x, z in ((-120, 60), (120, 140)): soot(K, x, -2, z, 18, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'siege', K, glow=('#FFB040', 70, (0, -10, 100)))

    def piston():
        pod_base(iron, brass)
        prim('cylinder', iron, vertices=20, radius=0.4, depth=0.9, location=(0, 0, 0.95))
        prim('cylinder', brass, vertices=20, radius=0.22, depth=0.9, location=(0, 0, 1.7))
        prim('cylinder', iron, vertices=20, radius=0.5, depth=0.2, location=(0, 0, 2.15))
    render_part(sc, 'block/sg_piston@circle', piston)


# ======================================================================================================
# 11. Queen Murkla of the Hive (heart): a living hive mound; its great eye blinks open.
def boss_hive(sc):
    clear_objects(); K = Kit()
    flesh = material('hv_flesh', '#C24A7A', color2='#8A2A58', rough=0.4, coat=0.6, noise_bump=0.3)
    flesh2 = material('hv_flesh2', '#E07AA0', rough=0.35, coat=0.7)
    vein = material('hv_vein', '#5A1A4A', rough=0.5)
    sac = material('hv_sac', '#FFD0E0', rough=0.2, coat=0.8, emit='#FF5A9A', emit_strength=1.5)
    for i, (x, y, z, r) in enumerate(((-120, 40, 50, 60), (120, 40, 46, 56), (-60, 50, 110, 70), (60, 50, 100, 66), (0, 60, 160, 66), (-140, 30, 110, 30), (140, 30, 120, 34))):
        K.ball(x, y, z, r, flesh, ['b2'] if i == 6 else ['b1'] if i == 5 else None)
    K.jag(140, 10, 110, 20, flesh2, ['stub2'], seed=81); K.jag(-140, 10, 100, 18, flesh2, ['stub1'], seed=82)
    for k, (x, y, z) in enumerate(((-100, -10, 80), (-60, 0, 150), (70, -4, 140), (110, -6, 70), (-20, 10, 200), (30, 20, 190))):
        K.ball(x, y, z, 9, sac, ['b2'] if k == 3 else None)
    K.ball(0, -6, 110, 46, flesh2, sx=1.1, sy=0.6)            # the eye socket
    K.ball(0, -24, 110, 32, material('hv_white', '#FFF4F6', rough=0.15, coat=1), ['core'], sy=0.6)
    K.ball(0, -40, 110, 16, material('hv_iris', '#FFE04A', rough=0.1, emit='#FFB000', emit_strength=6), ['core'], sy=0.5)
    K.ball(0, -46, 110, 7, material('hv_pupil', '#14081A', rough=0.2), ['core'], sy=0.5)
    K.ball(0, -28, 110, 38, flesh, ['cover'], sy=0.6)         # the eyelid (closes like an iris)
    for x, z in ((-80, 60), (70, 150)): soot(K, x, -40, z, 18, ['scorch1'] if x < 0 else ['scorch2'], material('bruise', '#3A0A2A', color2='#6A1A4A', rough=0.6))
    render_layers(sc, 'hive', K, glow=('#FFB000', 50, (0, -60, 110)))

    def sacb():
        prim('uv_sphere', sac, radius=0.8, location=(0, 0, 0.8)).scale = (1, 1, 0.9)
        for a in range(4): prim('uv_sphere', vein, radius=0.12, location=(math.cos(a * 1.6) * 0.7, math.sin(a * 1.6) * 0.7, 0.9))
    render_part(sc, 'block/hv_sac@circle', sacb)


# ======================================================================================================
# 12. The Heart of the Horde (heart): a vast mechanical heart in an iron cage; it can be hurt only on the beat.
def boss_heart(sc):
    clear_objects(); K = Kit()
    heart = material('ht_heart', '#C8203E', color2='#8A1028', rough=0.35, coat=0.8, noise_bump=0.2)
    iron = material('ht_iron', '#3A3440', rough=0.4, metal=0.8)
    brass = material('ht_brass', '#D8A44A', rough=0.3, metal=0.9)
    vein = material('ht_vein', '#4A0A2A', rough=0.5)
    K.box(-160, 0, 0, 160, 70, 26, iron, None, 0.06)
    for x in (-150, 150): K.cyl(x, 40, 140, 10, 240, iron); K.ball(x, 40, 264, 14, brass)
    K.box(-160, 30, 250, 160, 50, 262, iron, ['b2'], 0.03)
    K.jag(-60, 40, 252, 16, iron, ['stub2'], seed=91)
    for k, x in enumerate((-110, -60, 60, 110)):              # pipes feeding it
        K.cyl(x, 50, 200, 9, 110, brass, ['b1'] if k == 1 else None)
        K.ring(x, 50, 220, 10, 2.5, iron, ['b1'] if k == 1 else None)
    K.jag(-60, 50, 150, 10, brass, ['stub1'], seed=92)
    K.ball(-38, 40, 160, 62, heart, ['core'], sx=1, sy=0.8)    # the heart itself (the weak spot that beats)
    K.ball(38, 40, 160, 62, heart, ['core'], sx=1, sy=0.8)
    K.cone(0, 40, 88, 80, 100, heart, ['core'], v=32).rotation_euler = (math.pi, 0, 0)
    for k in range(5): K.cyl(-50 + k * 25, -6, 140, 3, 120, vein, ['core'], v=8).rotation_euler = (0, math.radians(-30 + k * 15), 0)
    # the iron shutters in front of it (fade on the beat)
    for z in range(60, 230, 24): K.box(-100, -12, z, 100, -6, z + 14, iron, ['cover'], 0.02)
    for x in (-100, 100): K.box(x - 6, -14, 50, x + 6, -4, 230, brass, None, 0.02)
    for x, z in ((-130, 90), (130, 180)): soot(K, x, 30, z, 16, ['scorch1'] if x < 0 else ['scorch2'])
    render_layers(sc, 'heart', K, glow=('#FF3A5A', 90, (0, -30, 150)))

    def pump():
        pod_base(iron, brass)
        prim('cylinder', brass, vertices=20, radius=0.45, depth=1.0, location=(0, 0, 1.0))
        prim('uv_sphere', heart, radius=0.42, location=(0, 0, 1.6))
        for z in (0.7, 1.3): prim('torus', iron, major_radius=0.47, minor_radius=0.06, location=(0, 0, z))
    render_part(sc, 'block/ht_pump@circle', pump)


BOSS_RENDER.update({'broodmother': boss_broodmother, 'twins': boss_twins, 'warden': boss_warden, 'pyre': boss_pyre, 'frostking': boss_frostking,
                    'stormidol': boss_stormidol, 'shade': boss_shade, 'colossus': boss_colossus, 'siege': boss_siege, 'hive': boss_hive, 'heart': boss_heart})
