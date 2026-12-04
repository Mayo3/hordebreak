# Renders Blockfall Depths's 3D sprites into assets/art/.
#   blender -b --factory-startup -P tools/blender/render.py -- <what> [--draft]
#   what: blocks | blocks:magma,ice | shapes:hex,pent | bosses | boss:gatekeeper | icons | barrels | traps | yard | extras | balls | cannon | pads | wallpads[:iron] | bg | bg:ember,frost | all     (--draft = fewer samples, for quick looks)
# Look: low-poly, soft sun from the top left, a soft drop shadow (shadow catcher), seen from slightly
# in front (TILT). Objects are nudged so their top face lines up with the game's 2D footprint.
import bpy, bmesh, math, os, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ART = os.path.join(ROOT, 'assets', 'art')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--draft' in ARGS
TILT = math.radians(32)
RENDER_BOX = 2.0          # must match RENDER_BOX in src/render.js


def hexcol(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


# ---------- scene ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'CUDA'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = 24 if DRAFT else 96
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    # world: soft cool fill light
    w = bpy.data.worlds.new('World'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = hexcol('#DCE8FF'); bg.inputs[1].default_value = 0.45
    # sun high up, a little to the top left: short soft shadows down and to the right
    sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 4.6; sun.angle = math.radians(28)
    so = bpy.data.objects.new('Sun', sun); sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(24), math.radians(-14), math.radians(-25))
    # camera: orthographic, tilted towards the player
    cam = bpy.data.cameras.new('Cam'); cam.type = 'ORTHO'
    co = bpy.data.objects.new('Cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.rotation_euler = (TILT, 0, 0)
    co.location = (0, -20 * math.sin(TILT), 20 * math.cos(TILT))
    # shadow catcher floor
    bpy.ops.mesh.primitive_plane_add(size=40)
    fl = bpy.context.active_object; fl.name = 'Floor'; fl.is_shadow_catcher = True
    return sc


def frame(sc, size_units, px):
    sc.camera.data.ortho_scale = size_units
    sc.render.resolution_x = sc.render.resolution_y = px


def material(name, color, rough=0.55, metal=0.0, emit=None, emit_strength=0.0, coat=0.0, noise_bump=0.0, color2=None, world_scale=False):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = hexcol(color)
    if color2:   # blotchy two-tone colour (stone, moss ...)
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.5; n.inputs['Detail'].default_value = 4
        if world_scale:   # texture in object units, so long pieces are not smeared
            tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], n.inputs['Vector']); n.inputs['Scale'].default_value = 6
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.42; r.color_ramp.elements[1].position = 0.62
        r.color_ramp.elements[0].color = hexcol(color); r.color_ramp.elements[1].color = hexcol(color2)
        nt.links.new(n.outputs['Fac'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat: p.inputs['Coat Weight'].default_value = coat
    if emit:
        p.inputs['Emission Color'].default_value = hexcol(emit); p.inputs['Emission Strength'].default_value = emit_strength
    if noise_bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 6; n.inputs['Detail'].default_value = 6
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = noise_bump
        nt.links.new(n.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def mesh_obj(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def prism(name, outline, h, bevel=0.14):
    """extrudes a 2D outline (game coords: y down) into a block of height h with soft edges"""
    n = len(outline)
    verts = [(x, -y, 0) for x, y in outline] + [(x, -y, h) for x, y in outline]
    faces = [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    ob = mesh_obj(name, verts, faces)
    bv = ob.modifiers.new('Bevel', 'BEVEL'); bv.width = bevel; bv.segments = 4; bv.limit_method = 'ANGLE'; bv.harden_normals = True
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def place_on_footprint(ob, h):
    """the top face sits on the 2D footprint as the game sees it"""
    ob.scale.y = 1 / math.cos(TILT)
    ob.location.y -= h * math.tan(TILT) / math.cos(TILT)


def clear_objects(keep=('Sun', 'Cam', 'Floor')):
    for ob in list(bpy.data.objects):
        if ob.name not in keep: bpy.data.objects.remove(ob, do_unlink=True)


def render_to(sc, key, opaque=False):
    """sprites are transparent PNGs; opaque full-screen pictures (arenas) are WebP, ~40 KB instead of ~1.8 MB"""
    path = os.path.join(ART, *key.split('/')) + ('.webp' if opaque else '.png')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s = sc.render.image_settings
    s.file_format, s.color_mode = ('WEBP', 'RGB') if opaque else ('PNG', 'RGBA')
    if opaque: s.quality = 86
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', key)


# ---------- blocks ----------
def regular(n, r):    # n corners, the first one straight up, clockwise on screen (same as SHAPE_POLY in src/sim.js)
    return [(r * math.cos(-math.pi / 2 + i * 2 * math.pi / n), r * math.sin(-math.pi / 2 + i * 2 * math.pi / n)) for i in range(n)]


SHAPE_POLY = {'square': [(-1, -1), (1, -1), (1, 1), (-1, 1)], 'tri': [(0, -1.25), (1.18, 0.82), (-1.18, 0.82)],
              'hex': regular(6, 1.15), 'pent': regular(5, 1.2), 'rhombus': [(0, -1.35), (0.85, 0), (0, 1.35), (-0.85, 0)]}
# turns that look different (a shape repeats every 360 / its symmetry): must match SHAPE_PERIOD in src/sim.js
TURNS = {'square': [0, 22.5, 45, 67.5], 'tri': [0, 30, 60, 90], 'hex': [0, 30], 'pent': [0, 36], 'rhombus': [0, 45, 90, 135]}
BLOCK_H = 0.95
BLOCKS = {   # material look per block kind
    'stone': dict(color='#7C86C8', color2='#5E68A8', rough=0.85, noise_bump=0.35),
    'coin': dict(color='#FFC83D', rough=0.3, metal=0.6, coat=0.3),
    'key': dict(color='#FFA63D', rough=0.35, metal=0.5),
    'explosive': dict(color='#FF5A3A', rough=0.5, coat=0.4),
    'magma': dict(color='#2E0E08', color2='#4A1A0E', rough=0.8, emit='#FF5A10', emit_strength=0.12, noise_bump=0.45),
    'ice': dict(color='#BFF0FF', rough=0.08, coat=0.8),
    'armor': dict(color='#AEB6C6', rough=0.3, metal=0.85),
    'shift': dict(color='#F06AE6', rough=0.4, emit='#A0209A', emit_strength=0.3),   # pink, like BLOCK_COL in src/render.js
    'charged': dict(color='#7A88FF', rough=0.35, emit='#4A5CE0', emit_strength=0.4),
    'regrow': dict(color='#5ED67E', rough=0.6, noise_bump=0.15),
    'shielded': dict(color='#5EB4F0', rough=0.35, coat=0.5),
    'splitter': dict(color='#FF8AC8', rough=0.45),
    'heart': dict(color='#FF3F6E', rough=0.35, coat=0.6),
    'absorber': dict(color='#2A1E46', rough=0.25, coat=0.8, emit='#5A3FC2', emit_strength=0.15),
}


def rotated(poly, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return [(x * c - y * s, x * s + y * c) for x, y in poly]


def block_variants(shapes=None):
    for shape in TURNS:
        if shapes and shape not in shapes: continue
        for t in TURNS[shape]: yield shape, t
    if not shapes or 'circle' in shapes: yield 'circle', 0


def make_block(kind, shape, turn):
    m = material('blk_' + kind, **BLOCKS[kind])
    if shape == 'circle':
        poly = [(math.cos(i / 24 * 2 * math.pi), math.sin(i / 24 * 2 * math.pi)) for i in range(24)]
    else:
        poly = rotated(SHAPE_POLY[shape], turn)
        if shape == 'square' and turn == 0: poly = poly   # same outline; the game rounds its corners
    ob = prism('blk', poly, BLOCK_H, bevel=0.12 if shape in ('tri', 'rhombus') else 0.16)
    ob.data.materials.append(m)
    place_on_footprint(ob, BLOCK_H)
    return ob


def render_blocks(sc, kinds, shapes=None):
    frame(sc, 2 * RENDER_BOX, 200)   # 100 px per block radius
    for kind in kinds:
        for shape, turn in block_variants(shapes):
            clear_objects(); make_block(kind, shape, turn)
            key = f'block/{kind}@circle' if shape == 'circle' else f'block/{kind}@{shape}-{turn:g}'
            render_to(sc, key)


# ---------- balls ----------
BALLS = {'p': '#35E0B8', 'burn': '#FF9A3C', 'frost': '#9EE4FF', 'gold': '#FFD24D', 'molten': '#FF9A1F', 'steam': '#E8F6FF',
         'spectral': '#C9B4FF', 'poison': '#8CEB6A', 'plasma': '#FF5CD6', 'cryo': '#6FC8FF', 'champ': '#FFD24D', 'titan': '#7FE3FF'}


def render_balls(sc):
    for kind, col in BALLS.items():
        clear_objects()
        big = kind in ('champ', 'titan')
        # sprite box is 34 units (64 for champ/titan) and the ball fills ~72% of it
        frame(sc, 2.6, 96 if not big else 160)
        r = 0.9
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=16)
        ob = bpy.context.active_object; bpy.ops.object.shade_smooth()
        ob.data.materials.append(material('ball_' + kind, col, rough=0.32,
                                          emit=col if kind in ('burn', 'molten', 'plasma') else None, emit_strength=0.4))
        ob.location = (0, -r * math.tan(TILT), r)
        if kind == 'champ':
            # a gold crown: a ring with five spikes sitting on top of the ball
            cz = 2 * r - 0.05
            bpy.ops.mesh.primitive_torus_add(major_radius=0.42, minor_radius=0.08, location=(0, ob.location.y, cz))
            bpy.context.active_object.data.materials.append(material('crown', '#FFD84D', rough=0.2, metal=0.8))
            for i in range(5):
                a = i / 5 * 2 * math.pi
                bpy.ops.mesh.primitive_cone_add(radius1=0.12, depth=0.36, location=(math.cos(a) * 0.42, ob.location.y + math.sin(a) * 0.42, cz + 0.2))
                bpy.context.active_object.data.materials.append(material('crown', '#FFD84D', rough=0.2, metal=0.8))
        render_to(sc, 'ball/' + kind)


# ---------- cannon ----------
CANNON_PAL = {'base': '#35E0B8', 'fire': '#FF8A3A', 'ice': '#7FD8FF', 'storm': '#A88BFF', 'poison': '#8CE85A', 'gold': '#FFC83D'}


def set_view(sc, tilt, shadows):
    """tilted view with shadows for things that stand still; straight down without shadows for things the game turns"""
    cam = sc.camera
    cam.rotation_euler = (tilt, 0, 0)
    cam.location = (0, -20 * math.sin(tilt), 20 * math.cos(tilt))
    bpy.data.objects['Floor'].hide_render = not shadows


def render_cannon(sc):
    """A classic field cannon. The carriage (fixed, tilted view, with shadow) is a wooden plank deck with iron
    straps on two spoked wheels; the barrel (turns with the aim, seen from straight above) is cast iron with a
    cascabel, trunnions, reinforcing rings and a flared muzzle; its rings, muzzle and the pivot hub take the
    element colour (mint by default) so upgrades still show. Boxes match the drawn parts in render.js."""
    s = 1 / 25   # game units -> blender units
    G = lambda x, y, z=0.0: (x * s, -y * s, z)   # game coords (y down, relative to the pivot) to blender
    wood = material('cart_wood', '#8A5A33', color2='#6A4024', rough=0.75, noise_bump=0.25, world_scale=True)
    wood2 = material('cart_wood2', '#9C6A3C', rough=0.7, noise_bump=0.2)
    iron = material('cart_iron', '#3A3F55', rough=0.4, metal=0.8)
    bolt = material('cart_bolt', '#C9D0DC', rough=0.3, metal=0.9)
    # ---- platform (fixed): 120 x 84 box, pivot at (60, 40): a round plank deck with an iron rim on a stone plinth
    clear_objects(); set_view(sc, TILT, True)
    sc.render.resolution_x, sc.render.resolution_y = 360, 252
    sc.camera.data.ortho_scale = 120 * s
    sc.camera.data.shift_y = (42 - 40) / 120   # box centre (60, 42) vs the pivot
    stone = material('plinth', '#7C86A8', color2='#5E6888', rough=0.85, noise_bump=0.3)
    objs = []
    oct_ = [(math.cos(k * math.pi / 4 + math.pi / 8) * 38 * s, math.sin(k * math.pi / 4 + math.pi / 8) * 30 * s) for k in range(8)]
    pl = prism('plinth', [(x, y + 2 * s) for x, y in oct_], 0.18, bevel=0.05); pl.data.materials.append(stone); objs.append(pl)
    for o in objs: place_on_footprint(o, 0.18)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=29 * s, depth=0.2, location=G(0, 2, 0.28))
    dk = bpy.context.active_object; dk.data.materials.append(wood); bpy.ops.object.shade_smooth()
    place_on_footprint(dk, 0.38)
    bpy.ops.mesh.primitive_torus_add(major_radius=29 * s, minor_radius=1.8 * s, major_segments=64, minor_segments=8, location=G(0, 2, 0.38))
    rim = bpy.context.active_object; rim.data.materials.append(iron); bpy.ops.object.shade_smooth()
    place_on_footprint(rim, 0.38)
    for k in range(10):
        a = k * math.pi / 5
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1.5 * s, segments=10, ring_count=5, location=G(math.cos(a) * 25.5, 2 + math.sin(a) * 25.5, 0.39))
        o = bpy.context.active_object; o.scale.z = 0.6; o.data.materials.append(bolt); place_on_footprint(o, 0.39)
    render_to(sc, 'cannon/base')
    # ---- carriage (turns with the aim, from straight above): 96 x 96 box centred on the pivot
    set_view(sc, 0, False)
    clear_objects()
    sc.render.resolution_x = sc.render.resolution_y = 288
    sc.camera.data.ortho_scale = 96 * s
    sc.camera.data.shift_y = 0
    for side in (-1, 1):
        ch = prism('cheek', [(x * s, y * s) for x, y in [(side * 12, -14), (side * 19, -14), (side * 19, 12), (side * 15, 26), (side * 8, 26), (side * 12, 12)]], 0.36, bevel=0.05)
        ch.data.materials.append(wood)
        # wheel seen from above: a wooden rim in an iron tyre, hub cap pointing out
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=14 * s, depth=9 * s, location=(side * 26 * s, 0, 14 * s), rotation=(0, math.pi / 2, 0))
        o = bpy.context.active_object; o.data.materials.append(wood2); bpy.ops.object.shade_smooth()
        bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.05; bv.segments = 4
        bpy.ops.mesh.primitive_torus_add(major_radius=14.2 * s, minor_radius=1.8 * s, major_segments=48, minor_segments=8, location=(side * 26 * s, 0, 14 * s), rotation=(0, math.pi / 2, 0))
        o = bpy.context.active_object; o.scale.x = 2.9; o.data.materials.append(iron); bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=5.5 * s, depth=4 * s, location=(side * 32 * s, 0, 14 * s), rotation=(0, math.pi / 2, 0))
        o = bpy.context.active_object; o.data.materials.append(iron); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=2.4 * s, depth=46 * s, location=(0, 0, 14 * s), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(iron)
    tr = prism('trail', [(x * s, y * s) for x, y in [(-9, 14), (9, 14), (5, 40), (-5, 40)]], 0.3, bevel=0.05); tr.data.materials.append(wood)
    bpy.ops.mesh.primitive_torus_add(major_radius=3.5 * s, minor_radius=1.1 * s, location=(0, -37 * s, 0.32))
    bpy.context.active_object.data.materials.append(iron)
    render_to(sc, 'cannon/carriage')
    # ---- barrel and hub turn with the aim: from straight above, no baked shadow
    set_view(sc, 0, False)
    body = material('barrel_iron', '#3E4560', rough=0.32, metal=0.85, coat=0.3)
    z = 14 * s

    def along(kind, y0, y1, r0, r1, mat, v=32):
        mid = (y0 + y1) / 2
        if kind == 'cone': bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r0 * s, radius2=r1 * s, depth=(y1 - y0) * s, location=(0, mid * s, z), rotation=(-math.pi / 2, 0, 0))
        else: bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r0 * s, depth=(y1 - y0) * s, location=(0, mid * s, z), rotation=(-math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
        bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.02; bv.segments = 3
        return o

    def ring(y, r, w, mat):
        bpy.ops.mesh.primitive_torus_add(major_radius=r * s, minor_radius=w * s, major_segments=40, minor_segments=10, location=(0, y * s, z), rotation=(-math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()

    for el, col in CANNON_PAL.items():
        suf = '' if el == 'base' else '-' + el
        trim = material('trim_' + el, col, rough=0.25, metal=0.6, coat=0.5, emit=col if el == 'fire' else None, emit_strength=0.6)
        # barrel: 80 x 70 box, pivot at (40, 60), muzzle towards the top of the screen
        clear_objects()
        sc.render.resolution_x, sc.render.resolution_y = 240, 210
        sc.camera.data.ortho_scale = 80 * s
        sc.camera.data.shift_y = 25 / 80
        bpy.ops.mesh.primitive_uv_sphere_add(radius=4.2 * s, segments=20, ring_count=10, location=(0, -12.5 * s, z))   # cascabel
        bpy.context.active_object.data.materials.append(body); bpy.ops.object.shade_smooth()
        along('cone', -9.5, -6, 8, 12.5, body)       # rounded breech
        along('cyl', -6, 7, 12.5, 0, body)           # reinforce
        ring(-5.5, 12.4, 1.6, trim); ring(6.5, 12.4, 1.6, trim)
        along('cone', 7, 44, 11.2, 8, body)          # the chase tapers
        ring(21, 10.4, 1.3, trim)
        along('cone', 44, 51, 8, 11, body)           # muzzle swell
        along('cyl', 51, 55, 11.6, 0, trim)          # muzzle lip
        for side in (-1, 1):                          # trunnions
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=3.4 * s, depth=7 * s, location=(side * 15 * s, 0, z), rotation=(0, math.pi / 2, 0))
            bpy.context.active_object.data.materials.append(body); bpy.ops.object.shade_smooth()
        render_to(sc, 'cannon/barrel' + suf)
        # hub over the pivot: 64 x 64, centred (drawn upright, so its shine never spins)
        clear_objects()
        sc.render.resolution_x = sc.render.resolution_y = 192
        sc.camera.data.ortho_scale = 64 * s
        sc.camera.data.shift_y = 0
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=11.5 * s, depth=5 * s, location=(0, 0, 2.5 * s))
        o = bpy.context.active_object; o.data.materials.append(body); bpy.ops.object.shade_smooth()
        bv = o.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.04; bv.segments = 4
        bpy.ops.mesh.primitive_uv_sphere_add(radius=8.5 * s, segments=32, ring_count=16, location=(0, 0, 4 * s))
        o = bpy.context.active_object; o.scale.z = 0.75; o.data.materials.append(trim); bpy.ops.object.shade_smooth()
        for k in range(6):
            a = k * math.pi / 3
            bpy.ops.mesh.primitive_uv_sphere_add(radius=1.4 * s, segments=10, ring_count=5, location=(math.cos(a) * 10 * s, math.sin(a) * 10 * s, 5 * s))
            o = bpy.context.active_object; o.scale.z = 0.6; o.data.materials.append(bolt)
        render_to(sc, 'cannon/ball' + suf)
    set_view(sc, TILT, True)


# ---------- pads ----------
# Rails and flippers come in any length: one long piece is rendered per colour and the game stretches only
# its middle (the end caps keep their shape). They are turned in game, so: straight down, no baked shadow.
PAD_PX = 4   # pixels per game unit


def stadium(length, th, n=10):
    """a rounded bar outline in game units, centred: semicircle ends"""
    r = th / 2; pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n; pts.append((length / 2 - r + math.cos(a) * r, math.sin(a) * r))
    for i in range(n + 1):
        a = math.pi / 2 + math.pi * i / n; pts.append((-length / 2 + r + math.cos(a) * r, math.sin(a) * r))
    return pts


def pad_frame(sc, w, h):
    s = 1 / 25
    sc.render.resolution_x, sc.render.resolution_y = int(w * PAD_PX), int(h * PAD_PX)
    sc.camera.data.ortho_scale = max(w, h) * s
    sc.camera.data.shift_y = 0
    return s


# end caps and bolts per theme (the rail itself stays mint or gold: that colour means 'bouncy')
PAD_CAPS = {
    '': (dict(color='#C9D0DC', rough=0.25, metal=0.9), dict(color='#3A4152', rough=0.4, metal=0.6), dict(color='#8A5200', rough=0.3, metal=0.8)),
    'meadow': (dict(color='#B07A44', rough=0.7, noise_bump=0.3), dict(color='#5E3A1C', rough=0.8), dict(color='#5E3A1C', rough=0.7)),
    'ember': (dict(color='#2E2228', rough=0.5, metal=0.6, emit='#FF6A10', emit_strength=0.25), dict(color='#160C10', rough=0.6, metal=0.5), dict(color='#FF6A10', rough=0.4, emit='#FF7A1E', emit_strength=2.0)),
    'frost': (dict(color='#E6F8FF', rough=0.05, coat=1.0), dict(color='#7FB8DA', rough=0.2, coat=0.6), dict(color='#BFEFFF', rough=0.05, coat=1.0)),
    'storm': (dict(color='#C9A8FF', rough=0.15, coat=0.8, emit='#A070FF', emit_strength=1.0), dict(color='#2C3068', rough=0.5), dict(color='#B48CFF', rough=0.2, emit='#A070FF', emit_strength=1.5)),
    'iron': (dict(color='#D8B050', rough=0.25, metal=0.9), dict(color='#5A4420', rough=0.4, metal=0.7), dict(color='#C07A3A', rough=0.3, metal=0.85)),
    'heart': (dict(color='#F0B4C0', rough=0.2, metal=0.8), dict(color='#7A1840', rough=0.4, metal=0.5), dict(color='#FF6E98', rough=0.3, emit='#FF3F78', emit_strength=1.2)),
}


def render_pads(sc):
    set_view(sc, 0, False)
    for theme in PAD_CAPS: render_pad_set(sc, theme)
    # copy rings: a hoop of radius 15 in a 46 x 46 box; the game draws the dark centre and the label
    for typ, col in (('x2', '#FFC83D'), ('x3', '#FF5FA8'), ('fire', '#FF7A2E'), ('ice', '#7FE0FF'), ('storm', '#A866FF'), ('gold', '#9BE85A')):
        clear_objects(); s = pad_frame(sc, 46, 46)
        bpy.ops.mesh.primitive_torus_add(major_radius=15 * s, minor_radius=3 * s, major_segments=48, minor_segments=16, location=(0, 0, 0.2))
        t = bpy.context.active_object; bpy.ops.object.shade_smooth()
        t.data.materials.append(material('ring_' + typ, col, rough=0.25, metal=0.55, coat=0.5))
        render_to(sc, 'ring/' + typ)
    set_view(sc, TILT, True)


def render_pad_set(sc, theme):
    suf = '@' + theme if theme else ''
    cap, rim, bolt = (material(f'cap{i}_{theme}', **d) for i, d in enumerate(PAD_CAPS[theme]))
    steel, dark = cap, rim
    # bumper rail: 120 x 14 bar in a 136 x 30 box (pad 8 all round); caps centred 7 units from each end
    for name, col in (('rail', '#22C99A'), ('rail-gold', '#F2AE1E')):
        clear_objects(); s = pad_frame(sc, 136, 30)
        L, th = 120, 14
        bar = prism('rail', [(x * s, y * s) for x, y in stadium(L, th)], 0.42, bevel=0.24)
        bar.modifiers['Bevel'].segments = 8
        bar.data.materials.append(material('rubber_' + name, col, rough=0.3, coat=0.7, metal=0.4 if 'gold' in name else 0))
        for ex in (-L / 2 + th / 2, L / 2 - th / 2):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=(th / 2 - 1) * s, depth=0.1, location=(ex * s, 0, 0.4)); bpy.context.active_object.data.materials.append(dark)
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=(th / 2 - 3) * s, depth=0.1, location=(ex * s, 0, 0.44)); bpy.ops.object.shade_smooth(); bpy.context.active_object.data.materials.append(steel)
            bpy.ops.mesh.primitive_cube_add(size=1, location=(ex * s, 0, 0.5)); sl = bpy.context.active_object
            sl.scale = (5 * s, 1.4 * s, 0.02); sl.data.materials.append(dark)
        render_to(sc, 'pad/' + name + suf)
    # maze flipper: 120 x 13 gold bar with a bolt 6 units from each end, in a 140 x 33 box (pad 10)
    clear_objects(); s = pad_frame(sc, 140, 33)
    L, th = 120, 13
    fb = prism('flipper', [(x * s, y * s) for x, y in stadium(L, th)], 0.4, bevel=0.2)
    fb.modifiers['Bevel'].segments = 8
    fb.data.materials.append(material('flipper', '#F2AE1E', rough=0.25, metal=0.75, coat=0.3))
    for ex in (-L / 2 + 6, L / 2 - 6):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=2.6 * s, segments=16, ring_count=8, location=(ex * s, 0, 0.4)); bpy.ops.object.shade_smooth()
        bpy.context.active_object.scale.z = 0.5; bpy.context.active_object.data.materials.append(bolt)
    render_to(sc, 'pad/flipper' + suf)


# ---------- arena backgrounds and ceilings ----------
# game area 540 x 960 units; lane x 26..514 with walls either side; base floor below y 902
THEMES = {
    'meadow': dict(tiles=('#7CCFB0', '#70C4A5'), grout='#4A9478', out='#4E9E5E', wall='#A3ADBE', wall2='#8893A8', prop='#3F8A4E'),
    'ember': dict(tiles=('#EBA884', '#E09A76'), grout='#A85A44', out='#6A2620', wall='#6A4048', wall2='#4E2C34', prop='#FF7A2E'),
    'frost': dict(tiles=('#D2F0FF', '#C0E6F9'), grout='#8CBAD8', out='#86C6E6', wall='#EEF8FF', wall2='#C6E2F4', prop='#FFFFFF'),
    'storm': dict(tiles=('#AEB2EC', '#9EA2E0'), grout='#6A6EB8', out='#363A7C', wall='#5E62AC', wall2='#464A90', prop='#B48CFF'),
    'iron': dict(tiles=('#BEC6D2', '#B0B8C5'), grout='#788290', out='#465060', wall='#727C8C', wall2='#5A6474', prop='#E8B830'),
    'heart': dict(tiles=('#F6AECA', '#EE9EBE'), grout='#B85A80', out='#661638', wall='#A8305E', wall2='#82204A', prop='#FF5A8A'),
}
S = 1 / 40   # game units -> blender units for the arena


def gpos(x, y, z=0.0):
    """game coordinates (y down, centre of the 540x960 area) to blender"""
    return ((x - 270) * S, -(y - 480) * S, z)


def box(name, x0, y0, x1, y1, h, mat, bevel=0.02):
    ob = prism(name, [((x0 - 270) * S, (y0 - 480) * S), ((x1 - 270) * S, (y0 - 480) * S), ((x1 - 270) * S, (y1 - 480) * S), ((x0 - 270) * S, (y1 - 480) * S)], h, bevel=bevel)
    ob.data.materials.append(mat)
    return ob


def arena_root():
    """everything on the ground is parented here; squashing y by cos(tilt) keeps the floor matching the game"""
    root = bpy.data.objects.new('Root', None); bpy.context.scene.collection.objects.link(root)
    root.scale.y = 1 / math.cos(TILT)
    return root


# ---------- theme dressing: walls, ceilings and the props on them ----------
# Every theme has its own wall material and its own props. Glowing props are also written to a
# <name>.lights.json next to the picture, so the game can animate a light there (lava pulsing, lamps
# blinking ...). Light positions are game units; a prop's height moves it up the screen.
WALL_LOOK = {
    'meadow': dict(color='#9AA6B4', color2='#5E9E4A', rough=0.85, noise_bump=0.3),
    'ember': dict(color='#3A2630', color2='#24161C', rough=0.9, noise_bump=0.45),
    'frost': dict(color='#CDEFFF', rough=0.06, coat=1.0),
    'storm': dict(color='#3E4284', color2='#2C3068', rough=0.75, noise_bump=0.3),
    'iron': dict(color='#7A8494', rough=0.38, metal=0.75, noise_bump=0.05),
    'heart': dict(color='#B03A66', color2='#8A2450', rough=0.45, coat=0.6, noise_bump=0.1),
}


def wall_mats(key):
    base = WALL_LOOK[key]
    m2 = dict(base); m2['color'] = base.get('color2', base['color'])
    return [material(f'{key}_wall0', **base, world_scale=True), material(f'{key}_wall1', **m2, world_scale=True)]


class Dresser:
    """adds props to a run of blocks; each block is (x0, y0, x1, y1, top_z, (dx, dy) = the way into the lane)"""
    def __init__(self, key, R, objs, lights):
        self.key, self.R, self.objs, self.lights = key, R, objs, lights

    def put(self, op, mat, x, y, z, **kw):
        op(location=gpos(x, y, z), **kw); o = bpy.context.active_object
        if mat: o.data.materials.append(mat)
        self.objs.append(o); return o

    def light(self, x, y, z, r, c):
        self.lights.append(dict(x=round(x, 1), y=round(y - z * math.sin(TILT) / S, 1), r=r, c=c))

    def sphere(self, x, y, z, r, mat, sub=2, sz=1.0):
        o = self.put(bpy.ops.mesh.primitive_ico_sphere_add, mat, x, y, z, subdivisions=sub, radius=r)
        o.scale.z = sz; bpy.ops.object.shade_smooth(); return o

    def cone(self, x, y, z, r, d, mat, rot=(0, 0, 0), v=8):
        return self.put(bpy.ops.mesh.primitive_cone_add, mat, x, y, z, vertices=v, radius1=r, depth=d, rotation=rot)

    def tuft(self, x, y, z):
        R = self.R; g = [material('grass0', '#3F9A4A', rough=0.8), material('grass1', '#6CC85E', rough=0.8)]
        for _ in range(5):
            d = R.uniform(0.07, 0.15)
            self.cone(x + R.uniform(-2.5, 2.5), y + R.uniform(-2.5, 2.5), z + d / 2, 0.014, d, R.choice(g), (R.uniform(-.6, .6), R.uniform(-.6, .6), 0), 4)

    def flower(self, x, y, z):
        col = self.R.choice(('#FFFFFF', '#FFE16B', '#FF9AD5', '#B8A4FF'))
        pm = material('petal_' + col, col, rough=0.5)
        for i in range(5):
            a = i / 5 * 2 * math.pi
            self.sphere(x + math.cos(a) * 1.1, y + math.sin(a) * 1.1, z + 0.02, 0.022, pm, 1, 0.5)
        self.sphere(x, y, z + 0.03, 0.016, material('flower_mid', '#FFC83D', rough=0.4), 1)

    def dress(self, blocks):
        getattr(self, 'd_' + self.key)(blocks)

    # --- one per theme ---
    def d_meadow(self, blocks):
        R = self.R
        for x0, y0, x1, y1, h, (dx, dy) in blocks:
            for _ in range(R.randint(1, 3)): self.tuft(R.uniform(x0 + 3, x1 - 3), R.uniform(y0 + 3, y1 - 3), h)
            if R.random() < 0.35: self.flower(R.uniform(x0 + 4, x1 - 4), R.uniform(y0 + 4, y1 - 4), h)
            # grass along the foot of the wall, lane side
            for _ in range(2):
                fx = (x1 + R.uniform(1, 4)) if dx > 0 else (x0 - R.uniform(1, 4)) if dx < 0 else R.uniform(x0, x1)
                fy = (y1 + R.uniform(1, 4)) if dy > 0 else R.uniform(y0, y1)
                self.tuft(fx, fy, 0.06)
            if R.random() < 0.3:   # fireflies drift around here
                self.light((x0 + x1) / 2 + dx * 14, (y0 + y1) / 2 + dy * 14, 0.4, 5, '#EFFF9A')

    def d_ember(self, blocks):
        R = self.R
        lava = material('lava', '#FF6A10', rough=0.4, emit='#FF7A1E', emit_strength=4.0)
        rock = material('rubble', '#2A1C22', rough=0.9, noise_bump=0.4)
        for x0, y0, x1, y1, h, (dx, dy) in blocks:
            # a glowing seam on the far side of every block
            if dy == 0: o = box('seam', x0 + 1, y1 - 0.2, x1 - 1, y1 + 2.2, h * 0.8, lava, bevel=0.01); sx, sy = (x0 + x1) / 2, y1 + 1
            else: o = box('seam', x1 - 0.2, y0 + 1, x1 + 2.2, y1 - 1, h * 0.8, lava, bevel=0.01); sx, sy = x1 + 1, (y0 + y1) / 2
            self.objs.append(o); self.light(sx, sy, h * 0.8, 11, '#FF7A2A')
            if R.random() < 0.5:   # rubble at the foot of the wall
                fx = x1 + 2 if dx > 0 else x0 - 2 if dx < 0 else R.uniform(x0, x1)
                fy = y1 + 2 if dy > 0 else R.uniform(y0, y1)
                self.sphere(fx, fy, 0.05, R.uniform(0.04, 0.08), rock, 1, 0.7)

    def d_frost(self, blocks):
        R = self.R
        snow = material('snow', '#FFFFFF', rough=0.7, noise_bump=0.1)
        ice = material('icicle', '#E2F8FF', rough=0.05, coat=1.0)
        for x0, y0, x1, y1, h, (dx, dy) in blocks:
            w, l = (x1 - x0) * S, (y1 - y0) * S
            if R.random() < 0.7:
                o = self.sphere((x0 + x1) / 2, (y0 + y1) / 2, h, 0.5, snow, 3, 0.22); o.scale.x = w * 1.05; o.scale.y = l * 1.05
            for _ in range(R.randint(1, 3)):   # icicles pointing into the lane
                d = R.uniform(0.18, 0.38)
                if dy == 0:
                    ex = x1 if dx > 0 else x0
                    self.cone(ex + dx * d / S / 2, R.uniform(y0 + 4, y1 - 4), h * 0.75, 0.035, d, ice, (0, math.pi / 2 * dx, 0), 6)
                else:
                    self.cone(R.uniform(x0 + 4, x1 - 4), y1 + d / S / 2, h * 0.75, 0.035, d, ice, (math.pi / 2, 0, 0), 6)
            if R.random() < 0.6: self.light(R.uniform(x0, x1), R.uniform(y0, y1), h, 7, '#FFFFFF')

    def d_storm(self, blocks):
        R = self.R
        crys = material('crystal', '#C9A8FF', rough=0.15, coat=0.8, emit='#A070FF', emit_strength=2.0)
        for x0, y0, x1, y1, h, (dx, dy) in blocks:
            if R.random() > 0.45: continue
            cx, cy = R.uniform(x0 + 4, x1 - 4), R.uniform(y0 + 4, y1 - 4)
            for _ in range(R.randint(2, 3)):
                o = self.sphere(cx + R.uniform(-3, 3), cy + R.uniform(-3, 3), h + 0.06, R.uniform(0.05, 0.08), crys, 0, 2.6)
                o.rotation_euler = (R.uniform(-.5, .5), R.uniform(-.5, .5), R.uniform(0, 3))
            self.light(cx, cy, h + 0.12, 15, '#B48CFF')

    def d_iron(self, blocks):
        R = self.R
        rivet = material('rivet', '#C9D0DC', rough=0.3, metal=0.9)
        copper = material('copper', '#C07A3A', rough=0.3, metal=0.85)
        lamp = material('lamp', '#FFC040', rough=0.3, emit='#FFA010', emit_strength=3.0)
        for i, (x0, y0, x1, y1, h, (dx, dy)) in enumerate(blocks):
            for px, py in ((x0 + 3, y0 + 3), (x1 - 3, y0 + 3), (x0 + 3, y1 - 3), (x1 - 3, y1 - 3)): self.sphere(px, py, h, 0.022, rivet, 1, 0.6)
            if i % 4 == 2:   # a warning lamp on the lane side
                lx = x1 - 3 if dx > 0 else x0 + 3 if dx < 0 else (x0 + x1) / 2
                ly = y1 - 3 if dy > 0 else (y0 + y1) / 2
                self.sphere(lx, ly, h + 0.02, 0.06, lamp, 2, 0.7); self.light(lx, ly, h + 0.04, 12, '#FFB020')
        # a copper pipe along the run of blocks, with flanges
        xs = [b[0] for b in blocks] + [b[2] for b in blocks]; ys = [b[1] for b in blocks] + [b[3] for b in blocks]
        along_y = blocks[0][5][1] == 0
        h = min(b[4] for b in blocks) + 0.08
        if along_y:
            mx, my, ln = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(ys) - min(ys)) * S
            self.put(bpy.ops.mesh.primitive_cylinder_add, copper, mx, my, h, vertices=16, radius=0.07, depth=ln, rotation=(math.pi / 2, 0, 0))
            for fy in range(int(min(ys)) + 60, int(max(ys)), 120):
                self.put(bpy.ops.mesh.primitive_cylinder_add, copper, mx, fy, h, vertices=16, radius=0.095, depth=0.06, rotation=(math.pi / 2, 0, 0))
        else:
            mx, my, ln = (min(xs) + max(xs)) / 2, min(ys) + 8, (max(xs) - min(xs)) * S
            self.put(bpy.ops.mesh.primitive_cylinder_add, copper, mx, my, h, vertices=16, radius=0.07, depth=ln, rotation=(0, math.pi / 2, 0))
            for fx in range(int(min(xs)) + 60, int(max(xs)), 120):
                self.put(bpy.ops.mesh.primitive_cylinder_add, copper, fx, my, h, vertices=16, radius=0.095, depth=0.06, rotation=(0, math.pi / 2, 0))

    def d_heart(self, blocks):
        R = self.R
        vine = material('vine', '#5A1036', rough=0.6)
        bud = material('bud', '#FF6E98', rough=0.3, coat=0.5, emit='#FF3F78', emit_strength=1.5)
        along_y = blocks[0][5][1] == 0
        xs = [b[0] for b in blocks] + [b[2] for b in blocks]; ys = [b[1] for b in blocks] + [b[3] for b in blocks]
        h = min(b[4] for b in blocks) + 0.01
        a0, a1 = (min(ys), max(ys)) if along_y else (min(xs), max(xs))
        mid = (min(xs) + max(xs)) / 2 if along_y else (min(ys) + max(ys)) / 2
        amp = 6 if along_y else 5
        t = a0; ph = R.uniform(0, 6)
        while t < a1:   # a vine snaking along the top, with glowing buds
            off = math.sin(t * 0.045 + ph) * amp
            x, y = (mid + off, t) if along_y else (t, mid + off)
            self.sphere(x, y, h, 0.032, vine, 1)
            if R.random() < 0.07:
                bx, by = (x + R.choice((-4, 4)), y) if along_y else (x, y + R.choice((-4, 4)))
                self.sphere(bx, by, h + 0.03, 0.06, bud, 2); self.light(bx, by, h + 0.05, 12, '#FF6E98')
            t += 7


# ---------- wall pads: bouncy sections built into the walls and the ceiling ----------
# A pad is a stretch of wall whose lane side is a rubber cushion set in a groove, clamped by a bracket at
# each end. Rendered in the arena's tilted view (pads on walls never turn), 200 units long; the game
# stretches only the middle. Left/right pads: a 40 x 260 box (x -2..38 or 502..542, the pad's span plus
# 30 above and below). Ceiling pad: 260 x 64, lane side facing down, its bounce edge at y 168.
WP_LEN, WP_M = 200, 30


def render_wallpad(sc, key, side, gold):
    import random
    R = random.Random(key + side)
    clear_objects(); set_view(sc, TILT, False)
    root = arena_root(); objs = []
    wall = wall_mats(key)[0]
    cap, rim, bolt = (material(f'cap{i}_{key}', **d) for i, d in enumerate(PAD_CAPS[key]))
    rubber = material('cushion_gold' if gold else 'cushion', '#F2AE1E' if gold else '#22C99A', rough=0.3, coat=0.7, metal=0.35 if gold else 0)
    groove = material('groove', '#141228', rough=0.8)
    px = 2
    if side in ('L', 'R'):
        m = (lambda x: x) if side == 'L' else (lambda x: 540 - x)
        X = lambda a, b: (min(m(a), m(b)), max(m(a), m(b)))
        y0, y1 = 480 - WP_LEN / 2, 480 + WP_LEN / 2
        objs.append(box('house', *X(6, 17)[:1], y0, *X(6, 17)[1:], y1, 0.62, wall, bevel=0.04))
        objs.append(box('groove', *X(16, 27)[:1], y0, *X(16, 27)[1:], y1, 0.16, groove, bevel=0.01))
        cx = m(22)   # cushion face at x 28.5: balls bounce at 26, so it gives a little
        pts = [((cx - 270 + py) * S, (480 - 480 + qx) * S) for qx, py in stadium(WP_LEN - 4, 13)][::-1]   # x/y swapped: reverse to keep faces outward
        cu = prism('cushion', pts, 0.46, bevel=0.2); cu.modifiers['Bevel'].segments = 8; cu.data.materials.append(rubber); objs.append(cu)
        for by in (y0 - 6, y1 - 8):   # brackets clamp the ends into the wall
            objs.append(box('bracket', *X(4, 30)[:1], by, *X(4, 30)[1:], by + 14, 0.7, cap, bevel=0.05))
            for bx in (m(10), m(23)):
                bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, segments=12, ring_count=6, location=gpos(bx, by + 7, 0.7))
                o = bpy.context.active_object; o.scale.z = 0.5; o.data.materials.append(bolt); objs.append(o)
        w, h, cxg, cyg = 40, WP_LEN + 2 * WP_M, m(18), 480
    else:   # ceiling: the pad is part of the bottom brick row, cushion facing down into the lane
        x0, x1 = 270 - WP_LEN / 2, 270 + WP_LEN / 2
        objs.append(box('house', x0, 108, x1, 155, 0.5, wall, bevel=0.04))
        objs.append(box('groove', x0, 154, x1, 167, 0.14, groove, bevel=0.01))
        pts = [(qx * S, (162 - 480 + qy) * S) for qx, qy in stadium(WP_LEN - 4, 10)]
        cu = prism('cushion', pts, 0.36, bevel=0.15); cu.modifiers['Bevel'].segments = 8; cu.data.materials.append(rubber); objs.append(cu)
        for bx in (x0 - 6, x1 - 8):
            objs.append(box('bracket', bx, 106, bx + 14, 170, 0.6, cap, bevel=0.05))
            for by in (126, 160):
                bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, segments=12, ring_count=6, location=gpos(bx + 7, by, 0.6))
                o = bpy.context.active_object; o.scale.z = 0.5; o.data.materials.append(bolt); objs.append(o)
        w, h, cxg, cyg = WP_LEN + 2 * WP_M, 64, 270, 140
    for ob in objs: ob.parent = root
    sc.render.resolution_x, sc.render.resolution_y = int(w * px), int(h * px)
    sc.camera.data.ortho_scale = max(w, h) * S; sc.camera.data.shift_y = 0
    c = gpos(cxg, cyg)
    sc.camera.location = (c[0], c[1] / math.cos(TILT) - 20 * math.sin(TILT), 20 * math.cos(TILT))
    render_to(sc, f'wallpad/{side}{"-gold" if gold else ""}@{key}')


def render_wallpads(sc, keys):
    for key in keys:
        for side in ('L', 'R', 'T'):
            for gold in ((False, True) if side != 'T' else (False,)):
                render_wallpad(sc, key, side, gold)
    set_view(sc, TILT, True)


def write_lights(key, lights):
    import json
    path = os.path.join(ART, *key.split('/')) + '.lights.json'
    with open(path, 'w') as f: json.dump(lights, f, separators=(',', ':'))


def render_bg(sc, key, px_scale):
    import random
    T = THEMES[key]; R = random.Random(key)
    clear_objects(); set_view(sc, TILT, False)
    sc.render.resolution_x, sc.render.resolution_y = int(540 * px_scale), int(960 * px_scale)
    sc.camera.data.ortho_scale = 960 * S; sc.camera.data.shift_y = 0
    root = arena_root(); objs = []
    out = material(f'{key}_out', T['out'], rough=0.9, color2=T['prop'] if key == 'meadow' else None)
    objs.append(box('ground', -40, -40, 580, 1000, 0.0, out, bevel=0))
    grout = material(f'{key}_grout', T['grout'], rough=0.9)
    objs.append(box('grout', 26, -40, 514, 1000, 0.02, grout, bevel=0))
    # floor tiles: 12 across, slightly raised and bevelled, two tones with a little random variation
    tw = (514 - 26) / 12
    mats = [material(f'{key}_tile{i}', T['tiles'][i], rough=0.75, noise_bump=0.06) for i in (0, 1)]
    y = -tw
    while y < 903:   # tiles stop at the base floor (y 903), which has its own surface
        for i in range(12):
            x = 26 + i * tw
            t = box('tile', x + 0.8, y + 0.8, x + tw - 0.8, min(y + tw - 0.8, 902), 0.05 + R.random() * 0.012, mats[(i + int(y // tw)) % 2], bevel=0.02)
            t.location.z = 0.02; objs.append(t)
        y += tw
    # side walls: blocks in the theme's material, then the theme's props on them
    wall = wall_mats(key); lights = []; dresser = Dresser(key, R, objs, lights)
    for x0, x1, inward in ((6, 26, (1, 0)), (514, 534, (-1, 0))):
        blocks = []; y = -40
        while y < 1000:
            hgt = 0.55 + R.random() * 0.1
            objs.append(box('wall', x0, y + 1, x1, y + 39, hgt, wall[R.randrange(2)], bevel=0.05))
            blocks.append((x0, y + 1, x1, y + 39, hgt, inward)); y += 40
        dresser.dress(blocks)
    lights = [l for l in lights if -20 < l['y'] < 980]
    # the base floor below the leak line glows mint
    glow = material('base_glow', '#4FD8B4', rough=0.6, emit='#35E0B8', emit_strength=0.15)
    g = box('base', 26, 903, 514, 1000, 0.1, glow, bevel=0); objs.append(g)
    for ob in objs: ob.parent = root
    render_to(sc, 'bg/' + key, opaque=True)
    write_lights('bg/' + key, lights)


def render_ceiling(sc, key, px_scale):
    """the brick wall along the top of block rooms: 488 x 64 units, its bottom edge is where balls bounce"""
    import random
    T = THEMES[key]; R = random.Random(key + 'c')
    clear_objects(); set_view(sc, TILT, True)
    sc.render.resolution_x, sc.render.resolution_y = int(488 * px_scale), int(64 * px_scale)
    sc.camera.data.ortho_scale = 488 * S
    root = arena_root(); objs = []
    cx, cy = 270, 140   # centre of the strip in game units (FORT_Y - 60 .. FORT_Y + 4)
    sc.camera.data.shift_y = 0
    bricks = wall_mats(key); lights = []; low = []
    for row in range(3):
        off = 0 if row % 2 == 0 else 22
        x = 26 - off
        while x < 514:
            b = (max(26, x) + 1, 108 + row * 20 + 1, min(514, x + 44) - 1, 108 + row * 20 + 19, 0.5 + R.random() * 0.06)
            objs.append(box('brick', *b, bricks[R.randrange(2)], bevel=0.04))
            if row == 2: low.append((*b, (0, 1)))   # the props go on the row facing the lane
            x += 44
    Dresser(key, R, objs, lights).dress(low)
    for ob in objs: ob.parent = root
    # aim the camera at the strip centre on the ground plane
    c = gpos(cx, cy)
    sc.camera.location = (c[0], c[1] / math.cos(TILT) - 20 * math.sin(TILT), 20 * math.cos(TILT))
    render_to(sc, 'ceiling/' + key)
    write_lights('ceiling/' + key, lights)
    set_view(sc, TILT, True)



# ---------- bosses: tools/blender/bosses.py ----------
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bosses.py'), encoding='utf8').read())
# ---------- cannon icons and barrels, traps, the gun yard: tools/blender/extras.py ----------
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extras.py'), encoding='utf8').read())
# ---------- scenery strips above and below the room: tools/blender/scenery.py ----------
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scenery.py'), encoding='utf8').read())
# ---------- the modern cannon (replaces the field gun's pieces): tools/blender/cannon2.py ----------
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cannon2.py'), encoding='utf8').read())
# ---------- characters instead of forts for five bosses: tools/blender/bosses2.py ----------
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bosses2.py'), encoding='utf8').read())



what = ARGS[0] if ARGS else 'test'
sc = reset()
if what.startswith('blocks:'): render_blocks(sc, what.split(':', 1)[1].split(','))
# themed boss pass: bosstheme:<theme>[:id,id]  (one theme per Blender run: dressed materials stay dressed)
if what == 'scenery' or what.startswith('scenery:'): render_scenery(sc, what.split(':', 1)[1].split(',') if ':' in what else None)
if what.startswith('bosstheme:'):
    bits = what.split(':'); BOSS_THEME = bits[1]
    for key in (bits[2].split(',') if len(bits) > 2 else BOSS_RENDER): BOSS_RENDER[key](sc)
if what.startswith('boss:'):
    for key in what.split(':', 1)[1].split(','): BOSS_RENDER[key](sc)
if what in ('bosses', 'all'):
    for f in BOSS_RENDER.values(): f(sc)
if what in EXTRAS: EXTRAS[what](sc)
if what == 'extras':
    for f in EXTRAS.values(): f(sc)
if what.startswith('shapes:'): render_blocks(sc, list(BLOCKS), what.split(':', 1)[1].split(','))   # every kind, only these shapes
if what in ('test', 'blocks', 'all'): render_blocks(sc, ['stone', 'coin'] if what == 'test' else list(BLOCKS))
if what in ('test', 'balls', 'all'): render_balls(sc)
if what in ('test', 'cannon', 'all'): render_cannon(sc)
if what in ('pads', 'all'): render_pads(sc)
if what in ('wallpads', 'all'): render_wallpads(sc, list(THEMES))
if what.startswith('wallpads:'): render_wallpads(sc, what.split(':', 1)[1].split(','))
if what.startswith('bg:'):
    for key in what.split(':', 1)[1].split(','):
        render_bg(sc, key, 1 if DRAFT else 2); render_ceiling(sc, key, 1 if DRAFT else 2)
if what in ('test', 'bg', 'all'):
    for key in (['meadow'] if what == 'test' else THEMES):
        render_bg(sc, key, 1 if DRAFT else 2)
        render_ceiling(sc, key, 1 if DRAFT else 2)
