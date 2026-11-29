# Hand-made art and sound

Any file here replaces the game's built-in version of that sprite or sound. Missing files keep the
built-in one, so things can be swapped one at a time. After adding, renaming or removing files run:

    npm run assets      # rebuilds manifest.json (the game only loads files listed there)

Then reload the game (`npm run serve`, http://127.0.0.1:8090/).

## Art: `art/<name>.png` (or `.webp`)

Full-screen pictures without transparency (the `bg/...` arenas) should be `.webp`: about 40 KB instead of ~2 MB.
They are loaded only when their floor starts, so only one is in memory at a time.

Every name and size is in [ART-LIST.md](ART-LIST.md). `npm run templates` saves the current look of each
sprite to `assets-src/templates/` so you can paint over it. For pixel art, set `"pixel": true` under
`options` in `manifest.json` so files are scaled without blurring.

## Sound: `sound/sfx/<name>.ogg` and `sound/music/<track>.ogg`

(.ogg, .mp3, .wav and .m4a all work.)

Effects: `shot gate pad ring hit pop clash fortHit boom zap leak block coin champ warn shock row
fieldClear fortDown win lose click card pick set heal`.
Some take a variant, tried first: `hit-stone`, `hit-ice`, `hit-armor`, `hit-magma`, `hit-coin`, `hit-charged`
(same for `pop-...`). Frequent effects get a small random pitch change each time.

Music (loops): `title`, `menu`, `boss`, `floor`; `floor-1` ... `floor-6` give a floor its own track.
Make the loop point seamless: the file plays end-to-start without a gap.
