# Blockfall Depths: game design (prototype v0.1)

> A one-finger crowd shooter where every run is a roguelike. You fire a stream of tiny soldiers, multiply them through gates and break the enemy fort. Between stages you draft items that rewrite how gates, soldiers and deaths work. If your build has no synergy, or you play badly, the run ends.

Platforms: mobile (portrait, touch) and web (mouse). Plain HTML5 canvas + JS. It can later be wrapped for Android and iOS (Capacitor) without changes.

## 1. Core loop (what we keep from the genre)

- **Cannon** at the bottom of the lane. **Drag** left and right to aim; **hold** to fire a steady stream of soldiers.
- **Gates** in the middle of the lane: `x2`, `x3` multiply every soldier that passes through. Red `÷2` gates kill every second one. Some gates move.
- **Enemy fort** at the top with HP. Each soldier that reaches it deals damage equal to its HP. The fort also sends enemy waves down the lane.
- **Fights are 1-for-1 by HP**: a 1-HP soldier trades with a 1-HP enemy, and a 6-HP brute eats six of your soldiers.
- **Enemies that reach the bottom hurt your Core.** Core HP *carries through the whole run* and healing is rare. That's what makes every leak matter.
- **Surge**: kills fill a meter. Tap it to fire a Champion (a big unit that plows through crowds).
- **Overflow**: above 450 soldiers on the field, new copies merge into existing soldiers and make them bigger, so the screen never chokes.

## 2. Our twist: the run is a roguelike (floors like Isaac)

A run is a set of **floors**. Each floor has 6 rooms:

| Room | What happens |
|---|---|
| 1, 2 Battle | break the fort; coins |
| 3 **Treasure** | pick 1 of 3 items, free (the mid-floor reward) |
| 4 **Elite** | tougher enemy mix; big coin reward |
| 5 **Shop** | buy items, repair the Core, reroll |
| 6 **Boss** | random boss from the floor's pool; +3 Core and pick 1 of 3 rare items (the end-of-floor reward) |

- **Floors** (each harder): Meadow Outpost, Ember Canyon, Frost Keep, Storm Spire, Iron Citadel, The Heart.
- **Bosses**: Gatekeeper (shockwaves), Brood Mother (runner swarms), Warden (shockwaves + brutes), Storm Idol (lightning columns aimed at your army), Colossus (heavy shockwaves + twin brutes), The Heart (all of it).
- **Unlocks (Isaac-style)**: new players get 3 floors. Beating the last boss you have unlocked opens the next floor, up to 6. 22 of the 54 items start locked and unlock through bosses, sets, kill milestones, shop purchases, flawless floors and losses. Unlocks add content, never raw power.
- **Seeds**: every run has a seed (`ABCD-EFG`). The same seed gives the same rooms, gates, bosses and item offers. Seeded and daily runs use all floors and items and don't unlock anything.
- **Continue**: the run is saved between rooms.
- **Rules that keep it hard**: Core HP carries through the run, healing is scarce, the fort enrages after 25 s, each soldier can be multiplied by at most 2 gates (3 with Gatesmith), and copies past the field cap are lost.

## 3. Items (Isaac-style: they change rules, not only numbers)

Each item has a **rarity** (common, uncommon, rare) and 0–2 **tags**. There are 27 items in v0.1. Examples:

- **Hot Glass**: every `x` gate multiplies by 1 more (`x2` becomes `x3`). *[Gate]*
- **Prism**: red `÷2` gates turn into `x2`. *[Gate]*
- **Mitosis**: soldiers killed in a fight have a 35 % chance to split into 2 minis. *[Swarm]*
- **Brood Cannon**: every 8th shot is a pod that bursts into 6 minis. *[Swarm]*
- **Ember Rounds / Inferno Engine**: soldiers burn and explode when they die. *[Fire]*
- **Static Coil / Conduit / Chain Reactor**: deaths and gate passes zap nearby enemies, and zaps chain. *[Storm]*
- **Colossus Core**: every 12th shot is a Titan. *[Titan]*
- **Glass Cannon**: much more firepower, but your Core's max HP drops by 40 %. A risky pick.

Full list: `src/items.js`.

**Sets (like Isaac's transformations)**: owning 3 items with the same tag unlocks a set bonus:

| Set | Tag | Bonus |
|---|---|---|
| Gatesmith | Gate | every `x` gate +1, and a bonus `x2` gate appears in every stage |
| Hivemind | Swarm | every death has an extra +30 % chance to split; minis move faster |
| Inferno | Fire | death explosions are twice as big and deal 2 damage |
| Tempest | Storm | every 1.5 s lightning hits the densest enemy group and chains 4 times |
| Juggernaut | Titan | Titans every 6th shot; Titans take half damage |
| Fortress | Guard | +6 max Core, and each stage blocks the first 4 leaks |

Synergies emerge from the hooks: *Hot Glass + Gate Charger + Midas Gate* turns gates into an economy. *Mitosis + Static Coil + Ember* makes every death set off a chain of splits, zaps and explosions. *Thick Hide + Colossus + Juggernaut* means a few huge units that ignore shockwaves.

## 4. Difficulty targets

- With **no items**, a good player should die between stages 4 and 7.
- With **random items**, most runs die between stages 5 and 9. Wins are rare.
- With **a working set or synergy**, a good player wins. Bosses are where weak builds die.
- A headless balance bot (`tools/sim.mjs`) plays hundreds of runs to check these targets after every balance change.

## 5. Meta (after the prototype proves the run is fun)

These come later. They are the hybrid-casual retention layer the research points to:
- **Codex** of discovered items (in the prototype already)
- Unlock new items into the pool by reaching milestones
- Starting **Commanders** (characters with a starting item and a perk)
- **Daily seeded run** with a leaderboard
- Cosmetic cannon and soldier skins, and a season pass
- Ads: rewarded only ("revive once", "reroll the draft"), never forced in the middle of a run

## 6. Look and feel

- **Modern, bright, chunky.** Rounded shapes, thick outlines, a bold display font (Lilita One, OFL licence) and glossy buttons with a bottom shadow. Our own palette: mint soldiers vs coral enemies on a soft periwinkle arena.
- **Juice** everywhere: squash-and-stretch walk cycles, pop-in when gates multiply, particles when units die, cannon recoil, muzzle flash, the fort flashing and shaking as its HP bar drains, cracks, hit-stop and slow motion when the fort breaks, screen shake and a red vignette when the Core is hit, and haptics on mobile.
- **UI motion**: staggered cards that flip in, rarity glow, press-scale on every button, eased screen transitions, a stage-clear banner with confetti.
- **Sound**: synthesised effects (no copyrighted audio), throttled so that big crowds stay pleasant.

## 7. Prototype goal

Play 10 runs. Is the first minute instantly fun? Does the draft create "this run I'm going fire" moments? Do deaths feel fair ("I should have taken Prism")? If yes, we build the meta and the Android build next.
