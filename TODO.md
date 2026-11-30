# TODO

## Blender (for when the Blender machine is back)

Renders are made with `blender -b --factory-startup -P tools/blender/render.py -- <what>`, then `npm run assets`.
Blender is not installed on every dev machine, so these wait until then.

- [ ] **Cannon icons on "Choose your cannon"** (start of a run). They are still placeholder SVGs drawn in code
      (`cannonIcon()` in `src/main.js`): flat capsule shapes that look nothing like the real in-game cannon
      (cast-iron barrel on the wooden carriage, `assets/art/cannon/`). Render one icon per cannon from the same
      cannon model, about 256 × 256 with a transparent background, 3/4 view:
      - `standard`: the normal barrel
      - `gatling`: 2 barrels side by side
      - `shotgun`: 3 short barrels in a fan
      - `sniper`: one long, thin barrel
      - `splitter`: a barrel with a forked or split muzzle
      Then make `cannonIcon(id)` use `art('cannon/icon-<id>')` when it exists and keep the SVG as the fallback.

## Art made in code that a render could replace later

- Trap sprites (spikes, tar, lava, hole, spinner, bumper, pylon, saw blade, boss barrier) are drawn with canvas in
  `drawObstacle()` in `src/render.js`.
- Curse charm icons (Miner's Lantern, Old Compass, Still Charm, Third Eye, Holy Water) are SVG glyphs in `src/items.js`.
- Shifting block art (`assets/art/block/shift@*.png`) was recoloured to pink with a script, not re-rendered; a proper
  render in the new colour would look cleaner.
- Boss renders get their navy outline, drop shadow and brighter finish in code (`outlinedHull()` in `src/render.js`).
  Re-rendering them in the flatter cartoon style would make that code optional.
