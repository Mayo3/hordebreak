# The scenery strips above and below the room (src/scenery.js scrolls them sideways): one picture per theme for the
# flowing surface (scenery/<theme>-base, opaque) and one for what floats on it (scenery/<theme>-over, see-through).
# 640 x 183 game units at 2.1 px each (1344 x 384), three times the old code-made noise. They must tile sideways:
# every texture is sampled on a ring (cos/sin of the x position), so the left and right edges meet seamlessly.
#   blender -b --factory-startup -P tools/blender/render.py -- scenery[:ember,frost]
SC_W, SC_H, SC_PX = 640, 183, (1344, 384)


def _ringco(nt, R, vk):
    """a vector that wraps around once across the picture's width: (R cos 2pi u, R sin 2pi u, v * vk)"""
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
    a = nt.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = 2 * math.pi; nt.links.new(sep.outputs['X'], a.inputs[0])
    c = nt.nodes.new('ShaderNodeMath'); c.operation = 'COSINE'; nt.links.new(a.outputs[0], c.inputs[0])
    s_ = nt.nodes.new('ShaderNodeMath'); s_.operation = 'SINE'; nt.links.new(a.outputs[0], s_.inputs[0])
    cr = nt.nodes.new('ShaderNodeMath'); cr.operation = 'MULTIPLY'; cr.inputs[1].default_value = R; nt.links.new(c.outputs[0], cr.inputs[0])
    sr = nt.nodes.new('ShaderNodeMath'); sr.operation = 'MULTIPLY'; sr.inputs[1].default_value = R; nt.links.new(s_.outputs[0], sr.inputs[0])
    vv = nt.nodes.new('ShaderNodeMath'); vv.operation = 'MULTIPLY'; vv.inputs[1].default_value = vk; nt.links.new(sep.outputs['Y'], vv.inputs[0])
    co = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(cr.outputs[0], co.inputs[0]); nt.links.new(sr.outputs[0], co.inputs[1]); nt.links.new(vv.outputs[0], co.inputs[2])
    return co.outputs[0]


def _noise(nt, vec, scale, detail=6, rough=0.55, distort=0.0):
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = distort
    nt.links.new(vec, n.inputs['Vector'])
    return n.outputs['Fac']


def _voronoi(nt, vec, scale, feature='F1', out='Distance', rand=1.0):
    v = nt.nodes.new('ShaderNodeTexVoronoi'); v.feature = feature; v.inputs['Scale'].default_value = scale
    v.inputs['Randomness'].default_value = rand; nt.links.new(vec, v.inputs['Vector'])
    return v.outputs[out]


def _ramp(nt, fac, stops):
    r = nt.nodes.new('ShaderNodeValToRGB'); el = r.color_ramp.elements
    el[0].position, el[0].color = stops[0][0], hexcol(stops[0][1]); el[1].position, el[1].color = stops[-1][0], hexcol(stops[-1][1])
    for pos, col in stops[1:-1]:
        e = el.new(pos); e.color = hexcol(col)
    nt.links.new(fac, r.inputs['Fac'])
    return r.outputs['Color']


def _math(nt, op, a, b=None, clampit=False):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = op; m.use_clamp = clampit
    for i, x in enumerate((a, b)):
        if x is None: continue
        if isinstance(x, (int, float)): m.inputs[i].default_value = x
        else: nt.links.new(x, m.inputs[i])
    return m.outputs[0]


def _mat(name, build):
    """build(nt, p) wires a Principled BSDF p; returns the material"""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    build(nt, p)
    return m


def _bump(nt, p, height, strength):
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength
    nt.links.new(height, b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])


# ---- one look per theme: base(nt, p) and over(nt, p); over sets its own Alpha ----
def _ember_base(nt, p):
    co = _ringco(nt, 1, 1.8)
    cells = _voronoi(nt, co, 2.3, 'DISTANCE_TO_EDGE')
    warp = _noise(nt, co, 1.6, 8, 0.6, 1.2)
    glow = _math(nt, 'POWER', _math(nt, 'SUBTRACT', 1, _math(nt, 'MULTIPLY', cells, 9, True)), 4)
    heat = _math(nt, 'ADD', _math(nt, 'MULTIPLY', glow, 0.85), _math(nt, 'MULTIPLY', warp, 0.3))
    col = _ramp(nt, heat, [(0.0, '#0E0404'), (0.3, '#2E0A06'), (0.55, '#B8300A'), (0.8, '#FF8A1E'), (1.0, '#FFE8A0')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(col, p.inputs['Emission Color'])
    nt.links.new(_math(nt, 'MULTIPLY', _math(nt, 'POWER', heat, 2.5), 4), p.inputs['Emission Strength']); p.inputs['Roughness'].default_value = 0.7
    _bump(nt, p, _math(nt, 'SUBTRACT', 1, glow), 0.6)


def _ember_over(nt, p):
    co = _ringco(nt, 1, 1.8)
    cells = _voronoi(nt, co, 1.7, 'DISTANCE_TO_EDGE'); n = _noise(nt, co, 2.5, 8, 0.65)
    crust = _math(nt, 'GREATER_THAN', _math(nt, 'ADD', _math(nt, 'MULTIPLY', n, 0.6), _math(nt, 'MULTIPLY', cells, 2.2)), 0.62)
    rim = _math(nt, 'SUBTRACT', _math(nt, 'GREATER_THAN', _math(nt, 'ADD', _math(nt, 'MULTIPLY', n, 0.6), _math(nt, 'MULTIPLY', cells, 2.2)), 0.55), crust)
    col = _ramp(nt, n, [(0.3, '#1A0E0E'), (0.7, '#3E2420')])
    nt.links.new(col, p.inputs['Base Color'])
    nt.links.new(_math(nt, 'MAXIMUM', crust, rim), p.inputs['Alpha'])
    p.inputs['Emission Color'].default_value = hexcol('#FF6A1A'); nt.links.new(_math(nt, 'MULTIPLY', rim, 4), p.inputs['Emission Strength'])
    p.inputs['Roughness'].default_value = 0.9; _bump(nt, p, n, 0.8)


def _water_base(nt, p, deep, mid, light, caustic_scale=3.2):
    co = _ringco(nt, 1, 1.8)
    n = _noise(nt, co, 1.1, 6, 0.55, 0.8)
    caus = _voronoi(nt, _ringco(nt, 1, 1.8), caustic_scale, 'DISTANCE_TO_EDGE')
    lines = _math(nt, 'POWER', _math(nt, 'SUBTRACT', 1, _math(nt, 'MULTIPLY', caus, 12, True)), 3)
    col = _ramp(nt, _math(nt, 'ADD', _math(nt, 'MULTIPLY', n, 0.7), _math(nt, 'MULTIPLY', lines, 0.6)), [(0.0, deep), (0.45, mid), (1.0, light)])
    nt.links.new(col, p.inputs['Base Color']); p.inputs['Roughness'].default_value = 0.08; p.inputs['Coat Weight'].default_value = 0.6
    nt.links.new(col, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 0.35
    _bump(nt, p, n, 0.25)


def _frost_base(nt, p): _water_base(nt, p, '#123E70', '#2E78B8', '#C8F0FF')
def _meadow_base(nt, p): _water_base(nt, p, '#145A70', '#2A9AAA', '#D8FFF4', 4)


def _floes(nt, p, scale, thresh, colA, colB, bump=0.6, rough=0.4):
    co = _ringco(nt, 1, 1.8)
    v = nt.nodes.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = scale; nt.links.new(co, v.inputs['Vector'])
    vf = nt.nodes.new('ShaderNodeTexVoronoi'); vf.inputs['Scale'].default_value = scale; nt.links.new(co, vf.inputs['Vector'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(vf.outputs['Color'], sp.inputs[0])
    keep = _math(nt, 'GREATER_THAN', sp.outputs[0], 0.45)
    cells = v.outputs['Distance']; n = _noise(nt, co, 4, 6, 0.6)
    m = _math(nt, 'ADD', _math(nt, 'MULTIPLY', cells, 3.0), _math(nt, 'MULTIPLY', n, 0.35))
    mask = _math(nt, 'MULTIPLY', _math(nt, 'MINIMUM', _math(nt, 'MULTIPLY', _math(nt, 'SUBTRACT', m, thresh), 14), 1), keep)
    col = _ramp(nt, n, [(0.35, colA), (0.75, colB)])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(_math(nt, 'MAXIMUM', mask, 0), p.inputs['Alpha'])
    p.inputs['Roughness'].default_value = rough; _bump(nt, p, m, bump)
    return n


def _frost_over(nt, p): _floes(nt, p, 1.9, 0.2, '#DDF2FF', '#FFFFFF', 0.9, 0.25)


def _meadow_over(nt, p):   # lily pads and leaves drifting on the stream
    co = _ringco(nt, 1, 1.8)
    vc = nt.nodes.new('ShaderNodeTexVoronoi'); vc.inputs['Scale'].default_value = 1.7; nt.links.new(co, vc.inputs['Vector'])
    cell = vc.outputs['Distance']; n = _noise(nt, co, 4, 4, 0.5)
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(vc.outputs['Color'], sp.inputs[0])
    pad = _math(nt, 'MULTIPLY', _math(nt, 'LESS_THAN', _math(nt, 'ADD', cell, _math(nt, 'MULTIPLY', n, 0.06)), 0.3), _math(nt, 'GREATER_THAN', sp.outputs[0], 0.4))
    col = _ramp(nt, _math(nt, 'ADD', n, _math(nt, 'MULTIPLY', cell, 2)), [(0.2, '#1E6A2A'), (0.6, '#3E9A3E'), (0.9, '#7CC85E')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(pad, p.inputs['Alpha'])
    p.inputs['Roughness'].default_value = 0.45; _bump(nt, p, cell, 0.5)


def _storm_base(nt, p):
    co = _ringco(nt, 1, 1.8)
    n = _noise(nt, co, 0.9, 10, 0.62, 1.2)
    col = _ramp(nt, n, [(0.25, '#0C0E2E'), (0.5, '#22266A'), (0.75, '#4A4EA8'), (1.0, '#8C90E0')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(col, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 0.5
    p.inputs['Roughness'].default_value = 0.9; _bump(nt, p, n, 0.6)


def _storm_over(nt, p):
    co = _ringco(nt, 1, 1.8)
    n = _noise(nt, co, 1.1, 10, 0.6, 0.8)
    a = _math(nt, 'MULTIPLY', _math(nt, 'SUBTRACT', n, 0.5), 3.5, True)
    col = _ramp(nt, n, [(0.5, '#5A5EB0'), (0.8, '#D0D0FF')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(a, p.inputs['Alpha'])
    nt.links.new(col, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 0.4; p.inputs['Roughness'].default_value = 1.0


def _iron_base(nt, p):   # a steel conveyor: plates with seams and rivets (20 plates across, so it tiles)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
    u = _math(nt, 'FRACT', _math(nt, 'MULTIPLY', sep.outputs['X'], 20))
    seam = _math(nt, 'LESS_THAN', u, 0.06)
    v = sep.outputs['Y']
    edge = _math(nt, 'MAXIMUM', _math(nt, 'LESS_THAN', v, 0.08), _math(nt, 'GREATER_THAN', v, 0.92))
    riv = _math(nt, 'LESS_THAN', _math(nt, 'ADD', _math(nt, 'POWER', _math(nt, 'SUBTRACT', u, 0.5), 2), _math(nt, 'POWER', _math(nt, 'SUBTRACT', _math(nt, 'FRACT', _math(nt, 'MULTIPLY', v, 3)), 0.5), 2)), 0.006)
    n = _noise(nt, _ringco(nt, 1, 1.8), 3, 6, 0.6)
    k = _math(nt, 'SUBTRACT', _math(nt, 'ADD', _math(nt, 'MULTIPLY', n, 0.35), 0.45), _math(nt, 'MULTIPLY', _math(nt, 'MAXIMUM', seam, edge), 0.35))
    col = _ramp(nt, _math(nt, 'ADD', k, _math(nt, 'MULTIPLY', riv, 0.4)), [(0.1, '#1A1E28'), (0.5, '#3E4656'), (0.9, '#8E97AA')])
    nt.links.new(col, p.inputs['Base Color']); p.inputs['Metallic'].default_value = 0.85; p.inputs['Roughness'].default_value = 0.35
    _bump(nt, p, _math(nt, 'SUBTRACT', riv, _math(nt, 'MAXIMUM', seam, edge)), 0.6)


def _iron_over(nt, p):   # steam drifting over the belt
    n = _noise(nt, _ringco(nt, 1, 1.8), 1.2, 8, 0.6, 1)
    nt.links.new(_math(nt, 'MULTIPLY', _math(nt, 'SUBTRACT', n, 0.55), 1.4, True), p.inputs['Alpha'])
    p.inputs['Base Color'].default_value = (0.95, 0.96, 1, 1); p.inputs['Roughness'].default_value = 1


def _heart_base(nt, p):
    co = _ringco(nt, 1, 1.8)
    w = nt.nodes.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 0.9; w.inputs['Distortion'].default_value = 6; w.inputs['Detail'].default_value = 6
    nt.links.new(co, w.inputs['Vector'])
    n = _noise(nt, co, 2, 6, 0.6)
    col = _ramp(nt, _math(nt, 'ADD', _math(nt, 'MULTIPLY', w.outputs['Fac'], 0.6), _math(nt, 'MULTIPLY', n, 0.4)), [(0.1, '#2E0618'), (0.45, '#7A1240'), (0.75, '#C83A6E'), (1.0, '#FF9AB8')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(col, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 0.45
    p.inputs['Roughness'].default_value = 0.25; p.inputs['Coat Weight'].default_value = 0.7
    _bump(nt, p, w.outputs['Fac'], 0.5)


def _heart_over(nt, p):   # blood cells: red discs with a dimple
    co = _ringco(nt, 1, 1.8)
    vc = nt.nodes.new('ShaderNodeTexVoronoi'); vc.inputs['Scale'].default_value = 3.2; nt.links.new(co, vc.inputs['Vector'])
    cell = vc.outputs['Distance']; sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(vc.outputs['Color'], sp.inputs[0])
    disc = _math(nt, 'MULTIPLY', _math(nt, 'LESS_THAN', cell, 0.2), _math(nt, 'GREATER_THAN', sp.outputs[0], 0.6))
    dimple = _math(nt, 'MULTIPLY', _math(nt, 'LESS_THAN', cell, 0.09), disc)
    col = _ramp(nt, _math(nt, 'SUBTRACT', 1, _math(nt, 'MULTIPLY', dimple, 0.5)), [(0.4, '#A0102E'), (1.0, '#FF4A68')])
    nt.links.new(col, p.inputs['Base Color']); nt.links.new(disc, p.inputs['Alpha']); p.inputs['Roughness'].default_value = 0.3
    _bump(nt, p, _math(nt, 'SUBTRACT', disc, dimple), 0.6)


SCENERY = {'ember': (_ember_base, _ember_over), 'frost': (_frost_base, _frost_over), 'meadow': (_meadow_base, _meadow_over),
           'storm': (_storm_base, _storm_over), 'iron': (_iron_base, _iron_over), 'heart': (_heart_base, _heart_over)}


def render_scenery(sc, keys=None):
    for key in keys or SCENERY:
        for which, fn in zip(('base', 'over'), SCENERY[key]):
            clear_objects(); set_view(sc, 0, which == 'over')
            sc.render.resolution_x, sc.render.resolution_y = SC_PX
            sc.camera.data.ortho_scale = SC_W * U; sc.camera.data.shift_x = 0; sc.camera.data.shift_y = 0
            bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.02))
            pl = bpy.context.active_object; pl.scale = (SC_W * U, SC_H * U, 1)
            pl.data.materials.append(_mat(f'sc_{key}_{which}', fn))
            render_to(sc, f'scenery/{key}-{which}', opaque=(which == 'base'))
    set_view(sc, TILT, True)
