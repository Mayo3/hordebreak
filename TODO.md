# TODO

## Gameplay

- [ ] **Wall teleporters.** Linked portal pairs set into the side walls (and maybe the ceiling): a ball that hits one
      comes out of its partner on another wall, with the same speed, heading back into the room. Shots then arrive
      from unexpected sides, and you can aim at a portal on purpose to hit blocks you can't reach directly.
      Field portals already exist (`portalPair()` in `src/sim.js`); a wall version needs exits that point into the
      room, and its own sprite in the wall art.
- [ ] **Wall spikes / wall traps.** Short stretches of the side walls covered in spikes (or saws) that destroy balls
      that touch them, instead of bouncing them. They should be clearly marked and never cover the whole wall. They
      appear **from the first floor on**, outside the per-room trap budget (`trapCap` in `makeObstacles()`), so they
      don't push out other traps. They could move up and down the wall like the wall pads do.

## Blender (for when the Blender machine is back)

Renders are made with `blender -b --factory-startup -P tools/blender/render.py -- <what>`, then `npm run assets`.
Blender is not installed on every dev machine, so these wait until then.

- [x] **Cannon icons on "Choose your cannon"** (done: `tools/blender/extras.py`, plus a barrel per cannon type in-game) (start of a run). They are still placeholder SVGs drawn in code
      (`cannonIcon()` in `src/main.js`): flat capsule shapes that look nothing like the real in-game cannon
      (cast-iron barrel on the wooden carriage, `assets/art/cannon/`). Render one icon per cannon from the same
      cannon model, about 256 × 256 with a transparent background, 3/4 view:
      - `standard`: the normal barrel
      - `gatling`: 2 barrels side by side
      - `shotgun`: 3 short barrels in a fan
      - `sniper`: one long, thin barrel
      - `splitter`: a barrel with a forked or split muzzle
      Then make `cannonIcon(id)` use `art('cannon/icon-<id>')` when it exists and keep the SVG as the fallback.

- [ ] **Tunnels in the arena stones.** Stones (Pillars, Three Pillars, Island, Fins in `STONE_SETS`, `src/sim.js`)
      are one-way now: balls fly up through them and bounce only when they fall onto them. They still look solid,
      so it reads as a bug. Give them a see-through tunnel / archway look (an opening through the stone, darker
      inside, maybe a faint upward arrow or glow) so it is clear that shots pass up through and the top is the
      bouncy side. Render it with the arena parts (`tools/blender/render.py`, `bg` / walls), or draw it in code over
      the stones as a stand-in.

## Art made in code that a render could replace later

- Trap sprites: spikes, tar, lava, spinner, bumper, pylon, saw and boss barrier are now rendered (`trap/*`, `drawTrapArt()`);
  the hole is still drawn with canvas in `drawObstacle()` in `src/render.js`.
- Curse charm icons (Miner's Lantern, Old Compass, Still Charm, Third Eye, Holy Water) are SVG glyphs in `src/items.js`.
- Shifting block art (`assets/art/block/shift@*.png`) was recoloured to pink with a script, not re-rendered; a proper
  render in the new colour would look cleaner.
- Boss renders get their navy outline, drop shadow and brighter finish in code (`outlinedHull()` in `src/render.js`).
  Re-rendering them in the flatter cartoon style would make that code optional.
