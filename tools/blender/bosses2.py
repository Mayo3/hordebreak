# Characters instead of forts: new looks for the five bosses that read as buildings on wheels. Loaded by render.py
# after bosses.py and replaces their entries in BOSS_RENDER. Every weak spot (core) and what covers it stay exactly
# where the game expects them, so the fights are unchanged; their shootable parts keep their existing pictures.
#   blender -b --factory-startup -P tools/blender/render.py -- boss:gatekeeper,twins,warden,siege,heart


def _mats(prefix, **cols):
    return {k: material(f'{prefix}_{k}', *v[:1], **v[1]) for k, v in cols.items()}


# 1. Brakk the Gatekeeper: an armoured ogre knight; a lantern heart glows in his chest behind a grille.
def boss_gatekeeper2(sc):
    clear_objects(); K = Kit()
    skin = material('gk2_skin', '#7FAF6A', color2='#5E8F4E', rough=0.7, noise_bump=0.25, world_scale=True)
    bronze = material('gk2_bronze', '#C08C4E', color2='#B07E44', rough=0.28, metal=0.9, noise_bump=0.04)
    iron = material('gk2_iron', '#3A3F55', rough=0.4, metal=0.8)
    leather = material('gk2_leather', '#6A4024', rough=0.8, noise_bump=0.2)
    horn = material('gk2_horn', '#EDE2C4', rough=0.5)
    eye = material('gk2_eye', '#FFE27A', rough=0.2, emit='#FFC83D', emit_strength=5)
    dark = material('gk2_dark', '#1D1F3F', rough=1.0)
    sco = scorch()
    # legs planted wide, knee guards
    for side in (-1, 1):
        K.cyl(side * 62, 34, 26, 30, 52, leather, v=24)
        K.ball(side * 62, 30, 56, 26, bronze, sy=0.8)
        K.box(side * 62 - 34, -8, 0, side * 62 + 34, 64, 12, iron, bev=0.05)        # iron boots
    # the barrel chest with the lantern hole cut through it
    chest = K.ball(0, 36, 100, 92, bronze, sx=1.15, sy=0.75, sz=0.85)
    K.cut(chest, K.box(-37, -40, 20, 37, 80, 104, bronze, ['cutter'], 0))
    K.cut(chest, K.cyl(0, 30, 104, 37, 100, bronze, ['cutter'], axis='y', v=40, bev=0))
    K.ring(0, 8, 104, 40, 4, iron, axis='y')
    K.ring(0, 36, 40, 88, 6, leather)                                                # belt
    K.box(-16, -36, 30, 16, -28, 52, bronze, bev=0.02)                              # buckle
    for i, x in enumerate((-70, -40, 40, 70)):
        K.ball(x, -18, 150, 5, iron, ['b1'] if i == 1 else None)                     # rivets
    # shoulders: spiked pauldrons
    for side in (-1, 1):
        K.ball(side * 108, 34, 160, 42, bronze, sy=0.8, sz=0.75)
        for k, (dx, dz) in enumerate(((0, 30), (18, 22), (-18, 22))):
            K.cone(side * 108 + dx, 34, 160 + dz + 14, 8, 30, horn, ['b2'] if side < 0 and k == 0 else None, v=12)
        K.cyl(side * 132, 34, 110, 20, 70, skin, v=20)                                # arms hanging down (the pods ride on his fists)
        K.ball(side * 134, 30, 70, 24, leather)                                       # gauntlets
    K.jag(-108, 34, 196, 10, horn, ['stub2'], seed=7)
    # the head: a bucket helm with horns, a crest and two burning eyes in the visor slit
    K.ball(0, 40, 214, 50, bronze, sz=1.05)
    K.box(-34, -8, 208, 34, 4, 218, dark, bev=0.01)
    for side in (-1, 1):
        K.ball(side * 16, -4, 213, 6, eye)
        h = K.cone(side * 44, 40, 252, 11, 52, horn, ['b1'] if side > 0 else None, v=16)
        h.rotation_euler = (0, math.radians(side * -38), 0)
    K.jag(44, 40, 240, 9, horn, ['stub1'], seed=8)
    K.box(-5, 20, 256, 5, 64, 272, material('gk2_crest', '#C0533B', rough=0.6), ['b2'], 0.02)   # plume crest
    for side in (-1, 1): K.cone(side * 14, -6, 186, 5, 22, horn, v=12)                 # tusks under the visor
    for x, z in ((-60, 130), (50, 90), (-20, 180)): soot(K, x, -14, z, 14, ['scorch2'])
    soot(K, 70, -10, 150, 12, ['scorch1'])
    # the grille over his chest (cover) and the lantern heart behind it (core)
    for x in range(-32, 33, 11):
        K.cyl(x, 14, 64, 2.6, 80, iron, ['cover'], v=10, bev=0)
    for z in range(32, 110, 17): K.box(-36, 11, z - 2.2, 36, 17, z + 2.2, iron, ['cover'], 0.01)
    K.box(-44, 40, 20, 44, 48, 150, dark, ['core'], 0.01)
    K.ball(0, 30, 66, 20, material('gk2_core', '#FFE27A', rough=0.2, emit='#FFC83D', emit_strength=6), ['core'])
    for axis in ('x', 'y', 'z'): K.ring(0, 30, 66, 24, 2, iron, ['core'], axis=axis)
    render_layers(sc, 'gatekeeper', K, glow=('#FFC83D', 60, (0, 20, 66)))


# 3. Kessa & Vex: two floating masked spirits joined by a chain; a core burns in each mouth behind its jaw plate.
def boss_twins2(sc):
    clear_objects(); K = Kit()
    iron = material('tw2_iron', '#3A3F55', rough=0.4, metal=0.8)
    dark = material('tw2_dark', '#1D1F3F', rough=1.0)
    bone = material('tw2_bone', '#EDE6D2', color2='#CFC6AE', rough=0.6, noise_bump=0.15)
    gold = material('tw2_gold', '#FFC83D', rough=0.3, metal=0.8)
    for side, col, glowc in ((-1, '#E2483D', '#FF6A5A'), (1, '#3D7BE2', '#6AA8FF')):
        tx = side * 95
        robe = material('tw2_robe' + str(side), col, rough=0.75, noise_bump=0.1)
        # a hooded robe tapering into a wisp (they float)
        K.cone(tx, 40, 70, 62, 120, robe, v=32, r2=24)
        K.cone(tx, 40, -2, 24, 26, robe, v=24, r2=4).rotation_euler = (math.pi, 0, 0)
        K.ball(tx, 46, 150, 56, robe, sy=0.85)                                       # the hood
        # the mask: a bone face with the mouth cut through it (the core shows behind)
        mask = K.ball(tx, 8, 104, 46, bone, sy=0.38, sz=1.15)
        K.cut(mask, K.box(tx - 22, -40, 20, tx + 22, 100, 80, bone, ['cutter'], 0))
        for ex in (-16, 16):
            K.ball(tx + ex, -6, 124, 7, material('tw2_eye' + str(side), glowc, rough=0.2, emit=glowc, emit_strength=6))
        for k in range(3):                                                           # painted stripes on the mask
            K.box(tx - 30 + k * 26, -10, 140, tx - 24 + k * 26, -6, 156, robe, ['b1'] if k == 1 else None, 0.005)
        # a crown of points
        for k in range(5):
            a = math.radians(-50 + k * 25)
            K.cone(tx + math.sin(a) * 40, 34, 196 + math.cos(a) * 8, 7, 28, gold, ['b2'] if k == 0 else None, v=12)
        K.ring(tx, 40, 190, 42, 4, gold)
        K.jag(tx - 30, 34, 200, 8, gold, ['stub2'], seed=9 + side)
        # the jaw plate (cover) and the burning core in the mouth
        K.box(tx - 22, -10, 20, tx + 22, -6, 80, bone, ['cover'], 0.01)
        K.box(tx - 22, -12, 46, tx + 22, -10, 52, iron, ['cover'], 0.005)
        K.box(tx - 26, 36, 18, tx + 26, 44, 84, dark, ['core'], 0.01)
        K.ball(tx, 28, 48, 17, material('tw2_core' + str(side), glowc, rough=0.2, emit=glowc, emit_strength=6), ['core'])
        soot(K, tx + side * 20, -12, 150, 12, ['scorch2'])
    # the chain that binds them
    for k in range(9):
        K.ring(-48 + k * 12, 40, 150 + math.sin(k / 8 * math.pi) * -14, 6, 1.8, iron, ['b1'] if k == 4 else None, axis='x' if k % 2 else 'y')
    render_layers(sc, 'twins', K, glow=('#FFFFFF', 30, (0, 20, 48)))


# 4. Varrok the Warden: a pot-bellied iron jailer; a furnace burns in his belly behind grate doors.
def boss_warden2(sc):
    clear_objects(); K = Kit()
    iron = material('wd2_iron', '#4A4F63', color2='#363A4C', rough=0.45, metal=0.85, noise_bump=0.2, world_scale=True)
    iron2 = material('wd2_iron2', '#5E6478', rough=0.35, metal=0.9)
    brass = material('wd2_brass', '#D8A44A', rough=0.3, metal=0.9)
    chain = material('wd2_chain', '#7A8094', rough=0.3, metal=1.0)
    dark = material('wd2_dark', '#1D1F3F', rough=1.0)
    eye = material('wd2_eye', '#FFB040', rough=0.2, emit='#FF6A1A', emit_strength=6)
    for side in (-1, 1):   # stubby legs
        K.cyl(side * 56, 36, 24, 32, 48, iron, v=24)
        K.box(side * 56 - 36, -6, 0, side * 56 + 36, 70, 14, iron2, bev=0.05)
    belly = K.ball(0, 40, 96, 96, iron, sx=1.1, sy=0.8, sz=0.9)
    K.cut(belly, K.box(-40, -60, 32, 40, 80, 140, iron, ['cutter'], 0))
    K.ring(0, 2, 86, 46, 4, brass, axis='y')
    for k in range(10):   # rivets round the furnace mouth
        a = k / 10 * 2 * math.pi
        K.ball(math.cos(a) * 56, -6, 86 + math.sin(a) * 62, 4, brass, ['b1'] if k in (2, 7) else None)
    # chimney pipes from his back
    for side in (-1, 1):
        K.cyl(side * 50, 70, 200, 12, 90, iron2, ['b2'] if side < 0 else None, v=20)
        K.ring(side * 50, 70, 246, 13, 3, brass, ['b2'] if side < 0 else None)
    K.jag(-50, 70, 158, 10, iron2, ['stub2'], seed=11)
    # arms with shackles and dangling chains
    for side in (-1, 1):
        K.ball(side * 112, 36, 160, 34, iron2, sy=0.8)
        K.cyl(side * 128, 36, 108, 18, 72, iron, v=20)
        K.ring(side * 128, 36, 78, 22, 5, brass)
        for k in range(4): K.ring(side * 128, 30, 64 - k * 11, 5, 1.6, chain, ['b1'] if (side > 0 and k == 3) else None, axis='x' if k % 2 else 'y')
    # the head: a small horned helm with a burning visor slit
    K.ball(0, 44, 200, 36, iron2)
    K.box(-26, 10, 196, 26, 16, 204, eye, bev=0.005)
    for side in (-1, 1): K.cone(side * 34, 44, 228, 8, 36, iron, ['b1'] if side < 0 else None, v=14).rotation_euler = (0, math.radians(side * -30), 0)
    K.jag(-34, 44, 214, 8, iron, ['stub1'], seed=12)
    for x, z in ((-70, 150), (60, 120)): soot(K, x, -20, z, 16, ['scorch1'])
    soot(K, -20, -24, 170, 14, ['scorch2'])
    # grate doors (cover) and the furnace (core)
    K.box(-38, 6, 40, -1, 10, 130, iron2, ['cover'], 0.02); K.box(1, 6, 40, 38, 10, 130, iron2, ['cover'], 0.02)
    for side in (-1, 1):
        for z in (60, 90, 120): K.box(side * 30 - 4, 2, z - 3, side * 30 + 4, 6, z + 3, brass, ['cover'], 0.005)
    K.box(-40, 26, 32, 40, 34, 140, dark, ['core'], 0.01)
    K.ball(0, 22, 84, 26, material('wd2_fire', '#FFB040', rough=0.3, emit='#FF6A1A', emit_strength=7), ['core'], sx=1.1, sz=1.4)
    render_layers(sc, 'warden', K, glow=('#FF6A1A', 80, (0, 14, 84)))


# 10. Gearheart the Siege Engine: a clockwork spider; its mainspring sits behind a spinning gear shield.
def boss_siege2(sc):
    clear_objects(); K = Kit()
    brass = material('sg2_brass', '#D8A44A', color2='#B07A2E', rough=0.3, metal=0.9, noise_bump=0.1)
    steel = material('sg2_steel', '#6E7890', rough=0.3, metal=0.9)
    dark = material('sg2_dark', '#1D1F3F', rough=1.0)
    shield = material('sg2_shield', '#8A93A8', rough=0.35, metal=0.9)
    glow = material('sg2_glow', '#35E0B8', rough=0.2, emit='#35E0B8', emit_strength=4)
    # a clockwork spider: a body behind its gear shield, eight jointed legs fanned out round it, a domed head on top
    K.ball(0, 60, 100, 92, steel, sy=0.6)
    for side in (-1, 1):
        for k in range(4):
            zc = 100 + (k - 1.5) * 52
            knee = (side * 150, 20, zc + 40 - k * 6)
            foot = (side * 178, 0, zc - 40 + k * 4) if k < 3 else (side * 160, -4, 0)
            t = ['b2'] if (side < 0 and k == 0) else ['b1'] if (side > 0 and k == 2) else None
            K.rod((side * 70, 40, zc), knee, 8, brass, t)
            K.ball(*knee, 10, steel, t)
            K.rod(knee, foot, 6, steel, t)
            K.cone(foot[0], foot[1], foot[2] - 6, 6, 14, brass, t, v=12).rotation_euler = (math.pi, 0, 0)
    K.jag(-150, 20, 62, 9, brass, ['stub2'], seed=13)
    K.ball(0, 40, 196, 44, brass, sz=0.8)                                              # the head dome
    K.ring(0, 40, 188, 44, 3, steel)
    for ex, ez in ((-16, 200), (16, 200), (-28, 186), (28, 186)): K.ball(ex, 2, ez, 6, glow)   # four eyes
    K.cyl(0, 40, 238, 5, 30, steel, ['b2'], v=12); K.ball(0, 40, 256, 7, glow, ['b2'])   # antenna
    K.jag(0, 40, 228, 7, steel, ['stub2'], seed=14)
    for side in (-1, 1):                                                                   # mandibles under the shield
        K.cone(side * 22, -20, 12, 9, 30, steel, ['b1'] if side < 0 else None, v=14).rotation_euler = (math.radians(200), 0, math.radians(side * 15))
    soot(K, -40, -10, 180, 14, ['scorch1']); soot(K, 50, -10, 200, 14, ['scorch2'])
    # the mainspring (core) and the gear shield in front of it (cover)
    K.box(-60, 10, 40, 60, 20, 160, dark, ['core'], 0.01)
    K.cyl(0, 6, 100, 30, 10, material('sg2_spring', '#FFE6A0', rough=0.2, emit='#FFB040', emit_strength=6), ['core'], axis='y')
    disc = K.cyl(0, -10, 100, 84, 10, shield, ['cover'], axis='y', v=48, bev=0.03)
    K.cut(disc, K.box(-24, -30, 10, 24, 10, 60, shield, ['cutter'], 0))
    K.ring(0, -16, 100, 84, 3.5, brass, ['cover'], axis='y')
    K.cyl(0, -18, 100, 14, 8, brass, ['cover'], axis='y', v=24)
    for k in range(12):
        a = k * 30
        K.turn(K.box(-4, -14, 182, 4, -6, 194, brass, ['cover'], 0.005), 0, -10, 100, (0, a, 0))
    render_layers(sc, 'siege', K, glow=('#FFB040', 60, (0, 0, 100)))


# 12. The Heart of the Horde: a living heart in a ribcage, laced with arteries; membranes close over it between beats.
def boss_heart2(sc):
    clear_objects(); K = Kit()
    heart = material('ht2_heart', '#D23A5A', color2='#A0203E', rough=0.35, coat=0.6, noise_bump=0.3, emit='#FF2A4A', emit_strength=0.4)
    vein = material('ht2_vein', '#7A1830', rough=0.4, coat=0.4)
    bone = material('ht2_bone', '#EDE6D2', color2='#CFC6AE', rough=0.6, noise_bump=0.2)
    flesh = material('ht2_flesh', '#B0465E', color2='#8A2E44', rough=0.6, noise_bump=0.35, world_scale=True)
    membrane = material('ht2_membrane', '#E8A0B0', rough=0.4, coat=0.5)
    # a mound of flesh it grows from
    K.ball(0, 50, 20, 170, flesh, sy=0.6, sz=0.3)
    # the ribcage: curved bones rising round the heart like a cradle, a spine behind
    for k in range(4):
        for side in (-1, 1):
            t = ['b1'] if (side < 0 and k == 2) else ['b2'] if (side > 0 and k == 1) else None
            y0 = 70 - k * 16
            pts = [(side * (70 + k * 6), y0, 30), (side * (140 - k * 4), y0 - 10, 120), (side * (118 - k * 6), y0 - 16, 210), (side * (60 - k * 4), y0 - 18, 250 - k * 6)]
            for a, b in zip(pts, pts[1:]): K.rod(a, b, 7 - k * 0.6, bone, t)
            for q in pts[1:3]: K.ball(*q, 7 - k * 0.6, bone, t)
    K.cyl(0, 100, 150, 14, 260, bone, v=16)
    K.jag(-100, 40, 172, 10, bone, ['stub1'], seed=15); K.jag(96, 40, 104, 10, bone, ['stub2'], seed=16)
    # arteries rising out of it
    for side, h in ((-1, 280), (1, 300), (0, 320)):
        K.rod((side * 30, 40, 200), (side * 90, 60, h), 14 if side == 0 else 11, vein)
        K.ball(side * 90, 60, h, 16 if side == 0 else 13, vein)
    # the heart itself (core)
    K.ball(-38, 40, 160, 62, heart, ['core'], sx=1, sy=0.8)
    K.ball(38, 40, 160, 62, heart, ['core'], sx=1, sy=0.8)
    K.cone(0, 40, 88, 80, 100, heart, ['core'], v=32).rotation_euler = (math.pi, 0, 0)
    for k in range(5): K.cyl(-50 + k * 25, -6, 140, 3, 120, vein, ['core'], v=8).rotation_euler = (0, math.radians(-30 + k * 15), 0)
    # membranes over it (cover; they fade on the beat)
    for z in range(60, 230, 24): K.box(-100, -12, z, 100, -6, z + 14, membrane, ['cover'], 0.04)
    for x, z in ((-80, 120), (70, 200)): soot(K, x, -14, z, 16, ['scorch2'])
    render_layers(sc, 'heart', K, glow=('#FF2A4A', 70, (0, 10, 160)))


BOSS_RENDER.update({'gatekeeper': boss_gatekeeper2, 'twins': boss_twins2, 'warden': boss_warden2, 'siege': boss_siege2, 'heart': boss_heart2})
