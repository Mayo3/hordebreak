// Item pool, tags, sets and how items change the run's stats.
// Pure data + functions: no DOM, so the balance bot can use it in Node.
import { chunkyGlyph, tileIcon } from './icons.js';

export const TAGS = {
  gate:  { name: 'Split', color: '#4D8BFF', set: 'Splitmaster', bonus: '15% of splits make 1 more copy' },
  swarm: { name: 'Swarm', color: '#22C97E', set: 'Hivemind',   bonus: 'Balls that fade out get +10% chance to split' },
  fire:  { name: 'Fire',  color: '#FF7A2E', set: 'Inferno',    bonus: 'Death explosions are 30% bigger' },
  storm: { name: 'Storm', color: '#A866FF', set: 'Tempest',    bonus: 'Lightning strikes the biggest group of blocks every 4 s while balls fly' },
  titan: { name: 'Titan', color: '#F5A400', set: 'Juggernaut', bonus: 'A Giant Ball every 10th shot' },
  guard: { name: 'Time', color: '#F2557A', set: 'Fortress',   bonus: 'Blocks wait 4 s longer before they start to creep down' },
  frost: { name: 'Frost', color: '#4CC3FF', set: 'Glacier',    bonus: 'Chilled blocks take +1 damage' },
};

export const RARITY = {
  common:   { name: 'Common',   color: '#9AA6C8', price: 35 },
  uncommon: { name: 'Uncommon', color: '#3FD0FF', price: 55 },
  rare:     { name: 'Rare',     color: '#FFC83D', price: 80 },
};

// apply(s) changes stats; pick(run) runs once when the item is taken.
// Max health changes (20 = one old heart); max health doesn't grow by floor. Never below 40.
export function lifeChange(run, d, heal) {
  if (run.lifeMax0 === undefined) return;
  const before = run.coreMax;
  run.lifeMax0 = Math.max(40, run.lifeMax0 + d);
  run.coreMax = Math.round(run.lifeMax0);
  if (heal) run.coreHp += run.coreMax - before;
  run.coreHp = Math.max(1, Math.min(run.coreHp, run.coreMax));
}

export const ITEMS = [
  { id: 'rapid', name: 'Rapid Feeder', rarity: 'common', tags: [], desc: 'Fire rate +15%.', apply: (s) => { s.rateAdd += 0.15; } },
  { id: 'twin', name: 'Twin Barrel', rarity: 'uncommon', tags: [], desc: 'Every shot fires 2 balls side by side.', cons: 'Fire rate -10%', apply: (s) => { s.shots += 1; s.fireRate *= 0.9; } },
  { id: 'boots', name: 'Quick Hands', rarity: 'common', tags: [], desc: 'Fire rate +20%.', apply: (s) => { s.rateAdd += 0.2; } },
  { id: 'magnet', name: 'Scrap Magnet', rarity: 'common', tags: [], desc: '+60% coins from blocks.', apply: (s) => { s.coinMult *= 1.6; } },
  { id: 'siege', name: 'Siege Rounds', rarity: 'common', tags: [], desc: 'Balls deal +60% damage.', apply: (s) => { s.dmgAdd += 0.6; } },
  { id: 'overcharge', name: 'Overcharge', rarity: 'uncommon', tags: [], desc: 'Fire rate +25%.', cons: 'Damage -15%', apply: (s) => { s.rateAdd += 0.25; s.siege *= 0.85; } },
  { id: 'homing', name: 'Hunter Instinct', rarity: 'uncommon', tags: [], desc: 'Balls steer toward nearby blocks.', apply: (s) => { s.homing += 1; } },
  { id: 'glass', name: 'Glass Cannon', rarity: 'rare', tags: [], desc: 'Fire rate +35%, damage +40%.', cons: 'Blocks creep down 25% faster', apply: (s) => { s.rateAdd += 0.35; s.dmgAdd += 0.4; s.stepMul *= 1.25; }, },

  { id: 'hotglass', name: 'Hot Glass', rarity: 'rare', tags: ['gate'], desc: 'Every split makes 1 more copy.', apply: (s) => { s.mulBonus += 1; } },
  { id: 'prism', name: 'Prism Lens', rarity: 'uncommon', tags: ['gate'], desc: '15% of splits make 2 extra copies.', apply: (s) => { s.prismChance += 0.15; } },
  { id: 'midas', name: 'Gold Leaf', rarity: 'uncommon', tags: ['gate'], desc: 'Every 8 balls created by splits drop a coin.', apply: (s) => { s.midas += 1; } },
  { id: 'anchor', name: 'Hex Ward', rarity: 'common', tags: ['guard'], desc: 'Boss Guard and Heal do nothing.', apply: (s) => { s.anchor = true; } },
  { id: 'charger', name: 'Split Charger', rarity: 'uncommon', tags: ['gate', 'titan'], desc: 'Every split gives +1 damage to both halves.', apply: (s) => { s.gateHp += 1; } },
  { id: 'conduit', name: 'Conduit', rarity: 'uncommon', tags: ['gate', 'storm'], desc: 'Splits may fire a lightning bolt.', apply: (s) => { s.gateZap += 0.15; } },

  { id: 'mitosis', name: 'Mitosis', rarity: 'common', tags: ['swarm'], desc: 'Balls that fade out: 25% to split into 2 mini balls.', apply: (s) => { s.splitChance += 0.25; } },
  { id: 'pool', name: 'Ball Pit', rarity: 'common', tags: ['swarm'], desc: 'Every shot also releases a fast mini.', apply: (s) => { s.miniPerShot += 1; } },
  { id: 'brood', name: 'Cluster Cannon', rarity: 'uncommon', tags: ['swarm'], desc: 'Every 8th shot is a pod that bursts into 6 mini balls.', apply: (s) => { s.broodEvery = 8; } },
  { id: 'queen', name: 'Ball Queen', rarity: 'rare', tags: ['swarm'], desc: 'Mini balls can split again. +10% split chance.', apply: (s) => { s.splitDepth += 1; s.splitChance += 0.1; } },

  { id: 'ember', name: 'Ember Rounds', rarity: 'common', tags: ['fire'], desc: '25% of balls burn and explode when they die.', apply: (s) => { s.burnChance += 0.25; } },
  { id: 'napalm', name: 'Napalm', rarity: 'common', tags: ['fire'], desc: 'Explosions 50% bigger. +10% burning balls.', apply: (s) => { s.burnRadius *= 1.5; s.burnChance += 0.1; } },
  { id: 'wildfire', name: 'Wildfire', rarity: 'uncommon', tags: ['fire'], desc: 'Blocks killed by explosions explode too.', apply: (s) => { s.wildfire = true; } },
  { id: 'inferno', name: 'Inferno Engine', rarity: 'rare', tags: ['fire'], desc: '+75% burning balls.', apply: (s) => { s.burnChance += 0.75; } },

  { id: 'static', name: 'Static Coil', rarity: 'common', tags: ['storm'], desc: 'Fallen balls: 30% to zap the nearest block.', apply: (s) => { s.zapOnDeath += 0.3; } },
  { id: 'tesla', name: 'Tesla Cannon', rarity: 'uncommon', tags: ['storm'], desc: 'The cannon zaps the nearest blocks every 2 s.', apply: (s) => { s.teslaEvery = s.teslaEvery ? s.teslaEvery * 0.7 : 2; } },
  { id: 'chain', name: 'Chain Reactor', rarity: 'rare', tags: ['storm'], desc: 'Zaps chain to 2 more blocks. +10% zap chance.', apply: (s) => { s.zapChain += 2; s.zapOnDeath += 0.1; } },

  { id: 'hide', name: 'Dense Core', rarity: 'common', tags: ['titan'], desc: 'Balls +1 damage.', cons: 'Fire rate -10%', apply: (s) => { s.unitHp += 1; s.fireRate *= 0.9; } },
  { id: 'oath', name: "Champion's Oath", rarity: 'uncommon', tags: ['titan'], desc: 'Giant Balls deal double damage.', apply: (s) => { s.titanHp *= 2; } },
  { id: 'colossus', name: 'Colossus Core', rarity: 'rare', tags: ['titan'], desc: 'Every 12th shot is a Giant Ball (8 damage).', apply: (s) => { s.titanEvery = s.titanEvery ? Math.min(s.titanEvery, 12) : 12; } },

  { id: 'patch', name: 'Patch Kit', rarity: 'common', tags: ['guard'], desc: 'Blocks creep down 15% slower.', apply: (s) => { s.stepMul *= 0.85; } },
  { id: 'bulwark', name: 'Bulwark', rarity: 'uncommon', tags: ['guard'], desc: '+20% max health, and heals that much.', apply: () => {}, pick: (run) => lifeChange(run, 20, true) },
  { id: 'vampire', name: 'Vampire Fang', rarity: 'rare', tags: ['guard'], desc: 'Every 30 blocks destroyed push all blocks back up one step.', apply: (s) => { s.vampire += 1; } },
  // limits (computeStats): items that raise the ball limit and the copies a split may make
  { id: 'fieldexpander', name: 'Field Expander', rarity: 'uncommon', tags: ['swarm'], desc: '+60 balls allowed on the field.', apply: (s) => { s.cap += 60; } },
  { id: 'fissioncore', name: 'Fission Core', rarity: 'rare', tags: ['gate'], desc: 'Splits may make 1 more extra copy (the limit is 1), and every split makes 1 more.', apply: (s) => { s.mulCap += 1; s.mulBonus += 1; } },
  { id: 'overdrive', name: 'Overdrive', rarity: 'rare', tags: [], desc: 'Fire rate is no longer soft-capped at 5 shots/s (still at most 9).', apply: (s) => { s.noSoftCap = true; } },
  // build-shaping items (no extra balls): where and how balls hit
  { id: 'tungsten', name: 'Tungsten Core', rarity: 'common', tags: ['titan'], desc: 'Balls +1 damage.', cons: 'Balls 10% slower', apply: (s) => { s.blockDmg = (s.blockDmg || 0) + 1; s.speed *= 0.9; } },
  { id: 'bankshot', name: 'Bank Shot', rarity: 'uncommon', tags: [], desc: '+40% damage after a ball has bounced off a wall.', apply: (s) => { s.bankShot = true; } },
  { id: 'firstblood', name: 'First Blood', rarity: 'common', tags: [], desc: "+2 damage on each ball's first hit.", apply: (s) => { s.firstBlood = (s.firstBlood || 0) + 2; } },
  { id: 'executioner', name: 'Executioner', rarity: 'uncommon', tags: [], desc: 'Blocks under 20% health break at once.', apply: (s) => { s.executioner = true; } },
  { id: 'giantslayer', name: 'Giant Slayer', rarity: 'uncommon', tags: [], desc: "+40% damage to a boss's parts.", apply: (s) => { s.partDmg = (s.partDmg || 1) * 1.4; } },
  { id: 'thickskin', name: 'Thick Skin', rarity: 'common', tags: ['guard'], desc: 'Blocks that reach the line hurt you 25% less.', apply: (s) => { s.hurtMul = (s.hurtMul || 1) * 0.75; } },
  { id: 'scholar', name: 'Scholar', rarity: 'common', tags: [], desc: '+30% XP toward level-ups.', apply: (s) => { s.xpBoost = (s.xpBoost || 0) + 0.3; } },
  { id: 'topshelf', name: 'Top Shelf', rarity: 'uncommon', tags: [], desc: '+50% damage to blocks in the top half of the field.', apply: (s) => { s.topShelf = true; } },
  { id: 'frontline', name: 'Front Line', rarity: 'common', tags: ['guard'], desc: '+40% damage to blocks close to the red line.', apply: (s) => { s.frontLine = true; } },
  { id: 'piggybank', name: 'Piggy Bank', rarity: 'uncommon', tags: [], desc: 'After each room: 1 coin for every 25 you hold (up to 4).', apply: (s) => { s.piggy = true; } },
  // boss relics (relic: true): never in shops or chests; beating a boss always offers its own
  { id: 'r_plank', relic: 'gatekeeper', name: "Brakk's Plank", rarity: 'rare', tags: [], desc: "+40% damage to a boss's parts.", apply: (s) => { s.partDmg = (s.partDmg || 1) * 1.4; } },
  { id: 'r_egg', relic: 'broodmother', name: "Skrell's Egg", rarity: 'rare', tags: ['swarm'], desc: 'Balls that fade out: +15% chance to split into minis.', apply: (s) => { s.splitChance += 0.15; } },
  { id: 'r_banner', relic: 'twins', name: 'Twin Banners', rarity: 'rare', tags: [], desc: 'Fire rate +20% and +5% crit chance.', apply: (s) => { s.rateAdd += 0.2; s.critChance += 0.05; } },
  { id: 'r_furnace', relic: 'warden', name: 'Furnace Heart', rarity: 'rare', tags: ['fire'], desc: '25% of balls are fire balls; explosions +20% bigger.', apply: (s) => { s.burnChance += 0.25; s.burnRadius *= 1.2; } },
  { id: 'r_valve', relic: 'pyre', name: 'Magma Valve', rarity: 'rare', tags: ['fire'], desc: 'Burning blocks take double burn damage.', apply: (s) => { s.burnDmg += 1; s.burnChance += 0.1; } },
  { id: 'r_lens', relic: 'frostking', name: 'Rimeclaw Lens', rarity: 'rare', tags: ['frost'], desc: 'After a wall bounce, balls deal +40% damage and crit 10% more often.', apply: (s) => { s.bankShot = true; s.critChance += 0.1; } },
  { id: 'r_eye', relic: 'stormidol', name: 'Eye of Zul', rarity: 'rare', tags: ['storm'], desc: '30% of balls are charged with lightning.', apply: (s) => { s.chargedChance += 0.3; } },
  { id: 'r_lantern', relic: 'shade', name: "Nyx's Lantern", rarity: 'rare', tags: [], desc: '+12% crit chance; crits deal x3.', apply: (s) => { s.critChance += 0.12; s.critMul = Math.max(s.critMul, 3); } },
  { id: 'r_fist', relic: 'colossus', name: "Ograth's Fist", rarity: 'rare', tags: ['titan'], desc: 'Every 8th shot is a Giant Ball.', apply: (s) => { s.titanEvery = s.titanEvery ? Math.min(s.titanEvery, 8) : 8; } },
  { id: 'r_spring', relic: 'siege', name: 'Mainspring', rarity: 'rare', tags: [], desc: 'Fire rate +25%.', apply: (s) => { s.rateAdd += 0.25; } },
  { id: 'r_jelly', relic: 'hive', name: 'Royal Jelly', rarity: 'rare', tags: ['guard'], desc: '+25 max health, and heals that much.', apply: () => {}, pick: (run) => lifeChange(run, 25, true) },
  // crits (sim.js blockHit): a hit can crit for big damage
  { id: 'keenedge', name: 'Keen Edge', rarity: 'common', tags: [], desc: '+7% chance to crit.', apply: (s) => { s.critChance += 0.07; } },
  { id: 'assassin', name: "Assassin's Mark", rarity: 'uncommon', tags: [], desc: 'Crits deal x4 damage instead of x2.5.', apply: (s) => { s.critMul = Math.max(s.critMul, 4); } },
  { id: 'luckyseven', name: 'Lucky Seven', rarity: 'rare', tags: [], desc: "Every 7th block a ball hits is a sure crit, and crits split the ball.", apply: (s) => { s.critSeven = true; } },
  // combo / Fever (sim.js comboHit): the meter fills while a chain runs
  { id: 'combokeep', name: 'Rhythm', rarity: 'common', tags: [], desc: 'Combos last 0.6 s longer between hits.', apply: (s) => { s.comboKeep = (s.comboKeep || 0) + 0.6; } },
  { id: 'hotstreak', name: 'Hot Streak', rarity: 'uncommon', tags: [], desc: 'The Fever meter fills 40% faster.', apply: (s) => { s.feverGain = (s.feverGain || 0) + 0.4; } },
  { id: 'adrenaline', name: 'Adrenaline', rarity: 'uncommon', tags: [], desc: 'Fever lasts 60% longer.', apply: (s) => { s.feverLen = (s.feverLen || 0) + 0.6; } },
  { id: 'feverdream', name: 'Fever Dream', rarity: 'rare', tags: [], desc: 'Fever starts with a shockwave: every block loses 15% of its health.', apply: (s) => { s.feverBlast = (s.feverBlast || 0) + 1; } },
  { id: 'laststand', name: 'Last Stand', rarity: 'common', tags: ['guard'], desc: 'Fire rate +50% while you are below 20% health.', apply: (s) => { s.lastStand = true; } },
  { id: 'secondwind', name: 'Second Wind', rarity: 'rare', tags: ['guard'], desc: 'Once per run, a hit that would end the run leaves you on 20% health instead.', apply: (s) => { s.secondWind = true; } },
  { id: 'thorns', name: 'Thorn Line', rarity: 'common', tags: ['guard'], desc: 'Blocks in the lower half take 1 damage every second.', apply: (s) => { s.thorns = true; } },

  { id: 'frost', name: 'Frost Rounds', rarity: 'common', tags: ['frost'], desc: '25% of balls chill nearby blocks when they die.', apply: (s) => { s.frostChance += 0.25; } },
  { id: 'permafrost', name: 'Permafrost', rarity: 'uncommon', tags: ['frost'], desc: 'Chilled blocks shatter on death and hurt their neighbours.', apply: (s) => { s.shatter = true; } },
  { id: 'icewall', name: 'Ice Wall', rarity: 'uncommon', tags: ['frost', 'guard'], desc: 'Blocks in the lower half take +1 damage per hit.', apply: (s) => { s.iceLine = true; } },
  { id: 'coldsnap', name: 'Cold Snap', rarity: 'rare', tags: ['frost'], desc: 'Every 7 s all blocks freeze for a moment and take extra damage.', apply: (s) => { s.coldSnap = true; } },
  { id: 'glacial', name: 'Glacial Core', rarity: 'common', tags: ['frost'], desc: 'The lowest blocks are chilled every 3 s.', apply: (s) => { s.frostPulse = true; } },

  { id: 'lucky', name: 'Lucky Clover', rarity: 'common', tags: [], desc: '12% of splits happen twice.', apply: (s) => { s.luckyGate += 0.12; } },
  { id: 'jackpot', name: 'Jackpot', rarity: 'uncommon', tags: ['gate'], desc: 'Every 10th shot is a golden ball that splits on every bounce.', apply: (s) => { s.jackpot = true; } },
  { id: 'fork', name: 'Fork Shot', rarity: 'uncommon', tags: ['gate'], desc: 'Balls split in two after flying a short distance.', apply: (s) => { s.forkDist = 260; } },
  { id: 'magnetgate', name: 'Wide Pads', rarity: 'common', tags: ['gate'], desc: 'Bounce pads on the walls are 60% longer.', apply: (s) => { s.gatePull += 1; } },
  { id: 'momentum', name: 'Momentum', rarity: 'common', tags: [], desc: 'Balls move 35% faster after their first split.', apply: (s) => { s.momentum = true; } },
  { id: 'tri', name: 'Tri-Shot', rarity: 'rare', tags: [], desc: 'Every shot fires 3 balls.', cons: 'Fire rate -20%', apply: (s) => { s.shots += 2; s.fireRate *= 0.8; } },
  { id: 'echo', name: 'Echo Barrel', rarity: 'uncommon', tags: [], desc: '20% of shots fire twice.', apply: (s) => { s.echo += 0.2; } },
  { id: 'bloodlust', name: 'Bloodlust', rarity: 'uncommon', tags: [], desc: '+2% fire rate for every block destroyed in this room (up to +50%).', apply: (s) => { s.bloodlust += 1; } },
  { id: 'coupon', name: 'Coupon', rarity: 'common', tags: [], desc: 'Shop prices -30%.', apply: (s) => { s.discount = 0.7; } },
  { id: 'thunder', name: 'Thunderhead', rarity: 'common', tags: ['storm'], desc: 'Zaps deal +1 damage.', apply: (s) => { s.zapDmg += 1; } },
  { id: 'recycler', name: 'Recycler', rarity: 'uncommon', tags: ['swarm'], desc: 'Balls that hit blocks or the boss sometimes respawn at the cannon.', apply: (s) => { s.recycle += 0.15; } },
  { id: 'overflow', name: 'Overflow', rarity: 'uncommon', tags: ['titan', 'swarm'], desc: '+80 balls allowed on the field; when the field is full, new balls add +2 damage to existing ones instead.', apply: (s) => { s.cap += 80; s.mergeHp = 2; } },
  { id: 'veteran', name: 'Hardened Balls', rarity: 'common', tags: ['titan'], desc: '20% of balls have +2 damage.', apply: (s) => { s.vetChance += 0.2; } },
  { id: 'twinchamp', name: 'Twin Giants', rarity: 'uncommon', tags: ['titan'], desc: 'Every 15th shot is a Giant Ball; with Colossus Core they come twice as often.', apply: (s) => { s.titanEvery = s.titanEvery ? Math.max(4, Math.ceil(s.titanEvery / 2)) : 15; } },
  { id: 'bigbang', name: 'Big Bang', rarity: 'uncommon', tags: ['fire', 'titan'], desc: 'Giant Balls explode when they die.', apply: (s) => { s.bigBang = true; } },
];

// ---- unlocks (Isaac-style: content unlocks, never raw power) ----
// Items not listed here are in the pool from the first run.
export const UNLOCKS = [
  { id: 'brood', hint: 'Beat the floor 1 boss' }, { id: 'queen', hint: 'Beat the floor 1 boss' },
  { id: 'colossus', hint: 'Beat the floor 2 boss' }, { id: 'twinchamp', hint: 'Beat the floor 2 boss' },
  { id: 'inferno', hint: 'Beat the floor 3 boss' }, { id: 'chain', hint: 'Beat the floor 3 boss' },
  { id: 'coldsnap', hint: 'Beat the floor 4 boss' }, { id: 'tri', hint: 'Beat the floor 4 boss' },
  { id: 'secondwind', hint: 'Beat the floor 5 boss' }, { id: 'jackpot', hint: 'Beat the floor 5 boss' },
  { id: 'bloodlust', hint: 'Defeat 500 enemies (all runs)' }, { id: 'echo', hint: 'Defeat 3000 enemies (all runs)' },
  { id: 'fork', hint: 'Complete the Splitmaster set' }, { id: 'bigbang', hint: 'Complete the Inferno set' },
  { id: 'recycler', hint: 'Complete the Hivemind set' }, { id: 'overflow', hint: 'Complete the Juggernaut set' },
  { id: 'vampire', hint: 'Complete the Fortress set' }, { id: 'magnetgate', hint: 'Complete the Tempest set' },
  { id: 'permafrost', hint: 'Complete the Glacier set' }, { id: 'laststand', hint: 'Lose 3 runs' },
  { id: 'coupon', hint: 'Buy 5 items in shops' }, { id: 'glass', hint: 'Clear a floor without a leak' },
  { id: 'earthquake', hint: 'Clear the field 25 times (all runs)' }, { id: 'brushfire', hint: 'Beat the floor 2 boss' },
  { id: 'aftershock', hint: 'Beat the floor 3 boss' }, { id: 'faultline', hint: 'Beat the floor 4 boss' },
];
export const LOCKED_AT_START = UNLOCKS.map((u) => u.id);
export const UNLOCK_HINT = Object.fromEntries(UNLOCKS.map((u) => [u.id, u.hint]));

// ---- runes: placed on your board, stay all run, can be owned several times ----
const R_ = (id, name, rarity, tags, desc) => ({ id, name, rarity, tags, desc, rune: true, apply: () => {} });
export const RUNES = [
  R_('r_split', 'Splitter', 'common', [], 'Each soldier that passes becomes 2.'),
  R_('r_trident', 'Trident', 'rare', ['gate'], 'Each soldier that passes becomes 3.'),
  R_('r_mirror', 'Mirror', 'uncommon', ['gate'], 'Adds a copy on the opposite side of the lane.'),
  R_('r_prism', 'Prism', 'uncommon', ['swarm'], 'Fans a soldier into 3, each with half its HP.'),
  R_('r_brood', 'Brood Sigil', 'common', ['swarm'], 'Each passing soldier drops a fast mini.'),
  R_('r_fire', 'Fire Sigil', 'common', ['fire'], 'Soldiers catch fire and explode when they die.'),
  R_('r_frost', 'Frost Sigil', 'common', ['frost'], 'Soldiers turn frosty and chill enemies when they die.'),
  R_('r_storm', 'Storm Sigil', 'uncommon', ['storm'], 'Soldiers are charged: the first enemy they hit takes chain lightning.'),
  R_('r_growth', 'Growth Sigil', 'common', ['titan'], 'Soldiers gain +1 HP.'),
  R_('r_forge', 'Forge', 'rare', ['titan'], 'Absorbs 4 soldiers, then releases a Titan with 1.5x their HP.'),
  R_('r_ward', 'Ward Sigil', 'uncommon', ['guard'], 'Soldiers get a shield that blocks one hit.'),
  R_('r_haste', 'Haste Sigil', 'common', [], 'Soldiers move 40% faster.'),
  R_('r_gold', 'Gold Sigil', 'common', [], 'Every 6 soldiers that pass drop a coin.'),
  R_('r_echo', 'Echo Sigil', 'uncommon', [], 'Soldiers strike the fort twice.'),
];
// wall-bounce items and trade-off items (a good side and a bad side, shown in red)
ITEMS.push(
  { id: 'rubbersoldiers', name: 'Wrecking Balls', rarity: 'uncommon', tags: ['titan'], desc: 'Balls smash through the first block they destroy and keep going.', apply: (s) => { s.glance = Math.max(s.glance || 0, 1); } },
  { id: 'pinball', name: 'Pinball Core', rarity: 'rare', tags: ['swarm'], desc: 'Balls smash through up to 3 blocks they destroy.', apply: (s) => { s.glance = 3; } },
  // ---- platform modifiers ----
  { id: 'scaffold', name: 'Scaffolding', rarity: 'common', tags: ['gate'], desc: '+1 bounce bar low in every room: it catches falling balls.', apply: (s) => { s.extraBars += 1; } },
  { id: 'twinpads', name: 'Twin Pads', rarity: 'uncommon', tags: ['gate'], desc: 'A second bounce pad on each side wall.', apply: (s) => { s.twinPads = true; } },
  { id: 'skypad', name: 'Sky Pad', rarity: 'common', tags: ['gate'], desc: 'The top pad is twice as wide.', apply: (s) => { s.skyPad *= 2; } },
  { id: 'frostpads', name: 'Frost Pads', rarity: 'common', tags: ['frost'], desc: 'Balls that bounce off a pad or bar turn into ice balls.', apply: (s) => { s.frostPads = true; } },
  { id: 'chargepads', name: 'Charged Pads', rarity: 'common', tags: ['storm'], desc: 'Every pad or bar bounce recharges the ball\'s lightning.', apply: (s) => { s.chargePads = true; } },
  { id: 'boostpads', name: 'Booster Pads', rarity: 'common', tags: [], desc: 'Each pad or bar bounce makes the ball 12% faster (up to 3 times).', apply: (s) => { s.boostPads = true; } },
  { id: 'goldpads', name: 'Gold Pads', rarity: 'common', tags: [], desc: 'Every 12 pad or bar bounces drop a coin.', apply: (s) => { s.goldPads = true; } },
  { id: 'slidebars', name: 'Sliding Bars', rarity: 'uncommon', tags: ['gate'], desc: 'Bounce bars slide side to side, catching more balls.', apply: (s) => { s.slideBars = true; } },
  { id: 'growbars', name: 'Overgrowth', rarity: 'uncommon', tags: ['gate'], desc: 'Bounce bars grow 4% wider with every bounce.', apply: (s) => { s.growBars = true; } },
  { id: 'freshbounce', name: 'Fresh Bounce', rarity: 'common', tags: [], desc: 'Each pad or bar bounce gives the ball 2 s more before it fades.', apply: (s) => { s.freshBounce += 2; } },
  // ---- cannon modifiers ----
  { id: 'longbarrel', name: 'Long Barrel', rarity: 'common', tags: [], desc: 'Balls deal +1 damage.', cons: 'Fire rate -15%', apply: (s) => { s.longBarrel = true; s.blockDmg += 1; s.fireRate *= 0.85; } },
  { id: 'scatter', name: 'Scatter Cannon', rarity: 'uncommon', tags: ['swarm'], desc: 'Every 4th shot also fires a fan of 5 mini balls.', apply: (s) => { s.scatterEvery = s.scatterEvery ? Math.max(2, s.scatterEvery - 1) : 4; } },
  { id: 'spinup', name: 'Spin-Up', rarity: 'uncommon', tags: [], desc: 'Fire rate rises 1% with every shot in a room (up to +50%).', apply: (s) => { s.spinUp = true; } },
  { id: 'magazine', name: 'Big Magazine', rarity: 'rare', tags: [], desc: 'Every 10th shot fires 5 balls at once.', apply: (s) => { s.magazineEvery = s.magazineEvery ? Math.max(5, s.magazineEvery - 3) : 10; } },
  { id: 'hotbarrel', name: 'Hot Barrel', rarity: 'common', tags: ['fire'], desc: 'Every 3rd shot is a fire ball.', apply: (s) => { s.hotBarrel = true; } },
  { id: 'cryobarrel', name: 'Cryo Barrel', rarity: 'common', tags: ['frost'], desc: 'Every 3rd shot is an ice ball.', apply: (s) => { s.cryoBarrel = true; } },
  { id: 'fireball', name: 'Fire Ball', rarity: 'rare', tags: ['fire'], desc: 'Every ball is a fire ball: sets blocks on fire and explodes when it fades.', apply: (s) => { s.fireBall = true; } },
  { id: 'iceball', name: 'Ice Ball', rarity: 'rare', tags: ['frost'], desc: 'Every ball is an ice ball: blocks it hits are chilled and take +1 damage.', apply: (s) => { s.iceBall = true; } },
  { id: 'stormball', name: 'Storm Ball', rarity: 'rare', tags: ['storm'], desc: 'Every ball is charged: its first hit sends chain lightning.', apply: (s) => { s.stormBall = true; } },
  { id: 'spectral', name: 'Spectral Ball', rarity: 'rare', tags: [], desc: 'Balls are ghostly: they pass through the first 2 blocks they hit, damaging them.', apply: (s) => { s.spectral += 2; } },
  { id: 'poisonball', name: 'Poison Ball', rarity: 'uncommon', tags: ['swarm'], desc: 'Hits poison blocks: each stack deals 1 damage per second (up to 10).', apply: (s) => { s.poisonBall = true; } },
  { id: 'bigballs', name: 'Big Balls', rarity: 'uncommon', tags: ['titan'], desc: 'Balls are 35% bigger and deal +1 damage.', apply: (s) => { s.bigBall += 1; } },
  { id: 'powercore', name: 'Power Core', rarity: 'uncommon', tags: ['titan'], desc: 'Ball damage +40%.', apply: (s) => { s.dmgAdd += 0.4; } },
  { id: 'widebars', name: 'Wide Bars', rarity: 'common', tags: ['gate'], desc: 'Bounce bars are 50% wider.', apply: (s) => { s.barWidth *= 1.5; } },
  { id: 'cluster', name: 'Cluster Bounce', rarity: 'uncommon', tags: ['gate', 'swarm'], desc: 'Every split also throws out a mini ball.', apply: (s) => { s.cluster = true; } },
  { id: 'multiball', name: 'Multiball', rarity: 'rare', tags: ['gate'], desc: 'Pad and bar bounces split balls 1 more time, and every split makes 1 more copy.', apply: (s) => { s.wallSplits += 1; s.mulBonus += 1; } },
  { id: 'gatling', name: 'Gatling Cannon', rarity: 'rare', tags: [], desc: 'Fire rate +40%.', cons: 'Shots spread wider', apply: (s) => { s.rateAdd += 0.4; s.spread *= 2.2; } },
  { id: 'stopwatch', name: 'Stopwatch', rarity: 'common', tags: ['guard'], desc: 'Blocks wait 4 s longer before they start to creep down.', apply: (s) => { s.graceTurns += 1; } },
  { id: 'overclock', name: 'Overclock', rarity: 'uncommon', tags: [], desc: 'Fire rate x2 while you are below 20% health.', apply: (s) => { s.overclock = true; } },
  { id: 'timethief', name: 'Time Thief', rarity: 'uncommon', tags: ['guard'], desc: 'Every 15 blocks destroyed nudge all blocks back up a little.', apply: (s) => { s.timeThief = true; } },
  { id: 'demolisher', name: 'Demolisher', rarity: 'common', tags: ['titan'], desc: '+1 damage to blocks per hit.', apply: (s) => { s.blockDmg += 1; } },
  { id: 'wrecking', name: 'Wrecking Crew', rarity: 'rare', tags: ['swarm'], desc: '+1 damage per hit for every 50 balls on screen.', apply: (s) => { s.wreck = true; } },
  { id: 'shrapnel', name: 'Shrapnel', rarity: 'common', tags: ['swarm'], desc: 'Destroyed blocks fire 3 mini balls.', apply: (s) => { s.shrapnel = true; } },
  { id: 'cracked', name: 'Cracked Stone', rarity: 'uncommon', tags: [], desc: 'Blocks start with 15% less HP.', apply: (s) => { s.crack *= 0.85; } },
  { id: 'longlife', name: 'Endurance', rarity: 'common', tags: ['titan'], desc: 'Balls last 3 s longer before fading.', apply: (s) => { s.life += 3; } },
  { id: 'hotter', name: 'Hotter Flames', rarity: 'common', tags: ['fire'], desc: 'Fire explosions deal +1 damage.', apply: (s) => { s.burnDmg += 1; } },
  { id: 'voltage', name: 'High Voltage', rarity: 'common', tags: ['storm'], desc: 'Lightning deals +1 damage.', apply: (s) => { s.zapDmg += 1; } },
  { id: 'deepfreeze', name: 'Deep Freeze', rarity: 'common', tags: ['frost'], desc: 'Chilled blocks take +1 more damage.', apply: (s) => { s.brittle += 1; } },
  { id: 'sharp', name: 'Sharpened Steel', rarity: 'uncommon', tags: [], desc: 'Balls +1 damage.', apply: (s) => { s.unitHp += 1; } },
  { id: 'quickload', name: 'Quick Loader', rarity: 'common', tags: [], desc: 'Fire rate +15%.', apply: (s) => { s.rateAdd += 0.15; } },
  { id: 'padext', name: 'Pad Extender', rarity: 'uncommon', tags: ['gate'], desc: 'Wall bounce pads are twice as long.', apply: (s) => { s.gatePull += 1.7; } },
  { id: 'pipefit', name: 'Ring Master', rarity: 'common', tags: ['gate'], desc: 'The first ring of every pad maze makes 2 copies instead of 1.', apply: (s) => { s.mazeFirst += 1; } },
  { id: 'pressure', name: 'Pressure Valve', rarity: 'uncommon', tags: ['gate', 'titan'], desc: 'Balls that pass the last ring of a pad maze get 25% faster with +1 damage.', apply: (s) => { s.mazeBoost += 1; } },
  { id: 'plumbing', name: 'Extra Rings', rarity: 'uncommon', tags: ['gate'], desc: 'A pad maze in every room, and pad mazes get 1 more ring.', apply: (s) => { s.extraMaze += 1; s.mazeRings += 1; } },
  // ---- trade-offs: a clear upside, a real cost ----
  { id: 'choke', name: 'Shotgun Choke', rarity: 'rare', tags: [], desc: '+2 balls per shot.', cons: 'Shots spread much wider', apply: (s) => { s.shots += 2; s.spread *= 2.5; } },
  { id: 'loosebarrel', name: 'Loose Barrel', rarity: 'uncommon', tags: [], desc: 'Fire rate +30%.', cons: 'Your aim wobbles', apply: (s) => { s.rateAdd += 0.3; s.wobble += 0.12; } },
  { id: 'hairtrigger', name: 'Hair Trigger', rarity: 'uncommon', tags: [], desc: 'Fire rate +45%.', cons: 'Damage -30%', apply: (s) => { s.rateAdd += 0.45; s.siege *= 0.7; } },
  { id: 'leadcore', name: 'Lead Core', rarity: 'common', tags: ['titan'], desc: 'Damage +80%.', cons: 'Fire rate -30%', apply: (s) => { s.dmgAdd += 0.8; s.fireRate *= 0.7; } },
  { id: 'glassballs', name: 'Glass Balls', rarity: 'uncommon', tags: [], desc: 'Damage x2.', cons: 'Fire rate -35%', apply: (s) => { s.dmgAdd += 1.0; s.fireRate *= 0.65; } },
  { id: 'rubberballs', name: 'Bouncy Rubber', rarity: 'common', tags: [], desc: 'Balls last 4 s longer.', cons: 'Damage -20%', apply: (s) => { s.life += 4; s.siege *= 0.8; } },
  { id: 'greedy', name: 'Greedy Gloves', rarity: 'common', tags: [], desc: 'Double coins.', cons: 'Blocks creep down 20% faster', apply: (s) => { s.coinMult *= 2; s.stepMul *= 1.2; } },
  { id: 'ironwill', name: 'Iron Will', rarity: 'uncommon', tags: ['guard'], desc: '+40% max health, and heals that much.', cons: 'Fire rate -15%', apply: (s) => { s.fireRate *= 0.85; }, pick: (run) => lifeChange(run, 40, true) },
  { id: 'bloodmoney', name: 'Blood Money', rarity: 'common', tags: [], desc: 'Shop prices -40%.', cons: '-20% max health', apply: (s) => { s.discount *= 0.6; }, pick: (run) => lifeChange(run, -20) },
  { id: 'slowtime', name: 'Slow Time', rarity: 'uncommon', tags: ['guard'], desc: 'Blocks creep down 35% slower.', cons: 'Fire rate -20%', apply: (s) => { s.stepMul *= 0.65; s.fireRate *= 0.8; } },
  { id: 'scattergun', name: 'Scattergun', rarity: 'uncommon', tags: ['swarm'], desc: 'Every shot fires 4 balls in a wide fan.', cons: 'Damage -40%', apply: (s) => { s.shots += 3; s.spread *= 1.8; s.siege *= 0.6; } },
  { id: 'scope', name: 'Sniper Scope', rarity: 'uncommon', tags: [], desc: 'The full aim line, and damage +30%.', cons: 'Fire rate -25%', apply: (s) => { s.sight += 1; s.dmgAdd += 0.3; s.fireRate *= 0.75; } },
  { id: 'chaosbarrel', name: 'Chaos Barrel', rarity: 'uncommon', tags: ['fire', 'frost'], desc: '40% of balls are born with fire, ice or lightning.', cons: 'Your aim wobbles a little', apply: (s) => { s.burnChance += 0.14; s.frostChance += 0.13; s.chargedChance += 0.13; s.wobble += 0.07; } },
  { id: 'volatile', name: 'Volatile Core', rarity: 'rare', tags: ['fire'], desc: 'Every ball explodes when it fades.', cons: 'Damage -25%', apply: (s) => { s.burnChance = 1; s.siege *= 0.75; } },
  { id: 'floorspring', name: 'Floor Springs', rarity: 'uncommon', tags: ['gate'], desc: 'Balls bounce off the floor twice before they are lost.', cons: 'Fire rate -10%', apply: (s) => { s.floorBounces += 2; s.fireRate *= 0.9; } },
  { id: 'magnetcore', name: 'Magnet Core', rarity: 'uncommon', tags: [], desc: 'Balls curve toward blocks.', cons: 'Fire rate -10%', apply: (s) => { s.homing += 1.5; s.fireRate *= 0.9; } },
  { id: 'frenzy', name: 'Frenzy', rarity: 'uncommon', tags: [], desc: '+12% fire rate for every 20% of health you are missing (up to +60%).', apply: (s) => { s.frenzy += 1; } },
  { id: 'lastbreath', name: 'Last Breath', rarity: 'rare', tags: ['guard'], desc: 'Double damage while you are below 20% health.', apply: (s) => { s.lastBreath = true; } },
  { id: 'gamblersdie', name: "Gambler's Die", rarity: 'uncommon', tags: [], desc: '25% of splits happen twice.', cons: 'Blocks creep down 10% faster', apply: (s) => { s.luckyGate += 0.25; s.stepMul *= 1.1; } },
  { id: 'wideload', name: 'Wide Load', rarity: 'common', tags: ['titan'], desc: 'Balls are 50% bigger with +1 damage.', cons: 'Fire rate -10%', apply: (s) => { s.bigBall += 1.4; s.fireRate *= 0.9; } },
  { id: 'peashooter', name: 'Pea Shooter', rarity: 'uncommon', tags: ['swarm'], desc: 'Fire rate +40%.', cons: 'Smaller balls, damage -25%', apply: (s) => { s.rateAdd += 0.4; s.siege *= 0.75; s.bigBall -= 0.4; } },
  { id: 'pinballwiz', name: 'Pinball Wizard', rarity: 'uncommon', tags: ['gate'], desc: '+2 bounce bars in every room.', cons: 'Wall pads 30% shorter', apply: (s) => { s.extraBars += 2; s.gatePull -= 0.5; } },
  { id: 'echochamber', name: 'Echo Chamber', rarity: 'rare', tags: ['gate'], desc: 'Every split makes 1 more copy.', cons: 'Fire rate -25%', apply: (s) => { s.mulBonus += 1; s.fireRate *= 0.75; } },
  { id: 'hothands', name: 'Hot Hands', rarity: 'uncommon', tags: ['fire'], desc: 'Every ball is a fire ball.', cons: 'Blocks creep down 15% faster', apply: (s) => { s.fireBall = true; s.stepMul *= 1.15; } },
  { id: 'coldfeet', name: 'Cold Feet', rarity: 'uncommon', tags: ['frost'], desc: 'Every ball is an ice ball.', cons: 'Fire rate -20%', apply: (s) => { s.iceBall = true; s.fireRate *= 0.8; } },
  { id: 'overvolt', name: 'Overvolt', rarity: 'uncommon', tags: ['storm'], desc: 'Lightning +2 damage, and 30% of balls are charged.', cons: 'Blocks creep down 15% faster', apply: (s) => { s.zapDmg += 2; s.chargedChance += 0.3; s.stepMul *= 1.15; } },
  { id: 'springs', name: 'Spring Coils', rarity: 'uncommon', tags: ['gate'], desc: 'Bounce bars split balls 2 more times.', apply: (s) => { s.springs = true; } },
  { id: 'superball', name: 'Super Ball', rarity: 'rare', tags: ['gate'], desc: 'Balls bounce off the floor 3 times instead of being lost.', apply: (s) => { s.floorBounces += 3; } },
  { id: 'ricochet', name: 'Ricochet Rounds', rarity: 'uncommon', tags: ['gate'], desc: 'Balls split on 1 more wall bounce.', apply: (s) => { s.wallSplits += 1; } },
  { id: 'bounty', name: 'Bounty Split', rarity: 'common', tags: ['swarm'], desc: 'A ball that destroys a block splits in two.', apply: (s) => { s.bountySplit = true; } },
  { id: 'mirrorshot', name: 'Mirror Shot', rarity: 'uncommon', tags: ['gate'], desc: 'Every shot also fires a mirrored shot at the opposite angle.', apply: (s) => { s.mirrorShot = true; } },
  { id: 'staticrounds', name: 'Static Rounds', rarity: 'common', tags: ['storm'], desc: '30% of balls are charged: their first hit sets off chain lightning.', apply: (s) => { s.chargedChance += 0.3; } },
  { id: 'wardshells', name: 'Ward Shells', rarity: 'uncommon', tags: ['guard'], desc: '30% of balls carry a shield: their first wall or ceiling hit bounces instead of killing them.', apply: (s) => { s.wardChance += 0.3; } },
  { id: 'echostrike', name: 'Echo Strike', rarity: 'rare', tags: [], desc: 'Balls hit blocks and the boss twice.', apply: (s) => { s.echoAll = true; } },
  { id: 'sparkwall', name: 'Spark Walls', rarity: 'uncommon', tags: ['storm'], desc: 'Wall bounces fire a bolt at the nearest block.', apply: (s) => { s.wallZap = true; } },
  { id: 'firewall', name: 'Firewalls', rarity: 'common', tags: ['fire'], desc: 'Balls catch fire when they bounce off a wall.', apply: (s) => { s.wallFire = true; } },
  { id: 'rubber', name: 'Rubber Coating', rarity: 'common', tags: ['titan'], desc: 'Each wall bounce gives +1 damage (up to 3).', apply: (s) => { s.wallHp = true; } },
  { id: 'heavy', name: 'Heavy Shells', rarity: 'common', tags: ['titan'], desc: '+2 ball damage.', cons: 'Fire rate -35%', apply: (s) => { s.unitHp += 2; s.fireRate *= 0.65; } },
  { id: 'berserk', name: 'Overheat', rarity: 'uncommon', tags: [], desc: '+45% damage to blocks and the boss.', cons: '-20% max health', apply: (s) => { s.dmgAdd += 0.45; },
    pick: (run) => lifeChange(run, -20) },
  { id: 'spring', name: 'Rusty Spring', rarity: 'common', tags: [], desc: 'Fire rate +40%.', cons: 'Damage -15%', apply: (s) => { s.rateAdd += 0.4; s.siege *= 0.85; } },
  { id: 'laser', name: 'Laser Sight', rarity: 'uncommon', tags: [], desc: 'The aim line shows the whole path, with every bounce.', apply: (s) => { s.sight += 1; } },
  { id: 'pact', name: 'Swarm Pact', rarity: 'rare', tags: ['swarm'], desc: 'Every shot fires 3 balls.', cons: 'Damage -35%', apply: (s) => { s.shots += 2; s.siege *= 0.65; } },
  { id: 'cursedcoin', name: 'Cursed Coin', rarity: 'common', tags: [], desc: 'Double coins from everything.', cons: 'Blocks have 15% more HP', apply: (s) => { s.coinMult *= 2; s.crack *= 1.15; } },
  { id: 'bloodpact', name: 'Blood Pact', rarity: 'rare', tags: ['gate'], desc: 'Every split makes 1 more copy.', cons: '-40% max health', apply: (s) => { s.mulBonus += 1; },
    pick: (run) => lifeChange(run, -40) },
);
// Runes were replaced by shot modifiers; their data stays for old saves but is not in the pool.

// ---- active items: one slot, charged by kills, swapped when you take a new one ----
const A_ = (id, name, rarity, charge, desc) => ({ id, name, rarity, tags: [], desc, active: true, charge, apply: () => {} });
export const ACTIVES = [
  A_('a_banner', 'Mega Ball', 'common', 48, 'Fire a Mega Ball where you aim: it smashes through blocks.'),
  A_('a_meteor', 'Meteor', 'uncommon', 40, 'A meteor crashes where you aim, hitting every block in a wide blast.'),
  A_('a_timestop', 'Chronoshard', 'rare', 60, 'Blocks do not advance after this volley and freeze for 5 s, taking extra damage.'),
  A_('a_overdrive', 'Overdrive', 'uncommon', 45, 'Your next volley is 3 times bigger.'),
  A_('a_blackhole', 'Black Hole', 'rare', 60, 'A vortex opens where you aim and grinds the blocks around it for 3 s.'),
  A_('a_runesurge', 'Split Storm', 'rare', 55, 'For 5 s every wall bounce splits, without limit.'),
  A_('a_barrage', 'Bomb Barrage', 'uncommon', 45, '7 bombs land along your aim line.'),
  A_('a_twin', 'Twin Cannon', 'uncommon', 50, 'Your next volley fires from two cannons side by side, both where you aim.'),
  A_('a_repair', 'Repair Drone', 'uncommon', 120, 'Restore 20% health.'),
  A_('a_goldrush', 'Gold Rush', 'common', 50, 'Blocks destroyed in your next volley drop coins.'),
];
// active powers were removed from the game; their data stays so old saves still load

// Hidden quality tier 0-4 (never shown). Rarity decides the base; pieces of a god synergy are one tier
// higher, so god runs need luck with the better pools (bosses, vaults) instead of turning up every run.
const GOD_PIECES = new Set();
// Items that make extra balls out of splits, rings and bounces: the engine of every god build, so they sit in
// the top tier (mostly boss and vault offers) instead of turning up in every treasure room.
export const SPLIT_ITEMS = new Set(['hotglass', 'prism', 'jackpot', 'fork', 'multiball', 'springs', 'ricochet', 'mirrorshot',
  'echochamber', 'bloodpact', 'pipefit', 'pressure', 'plumbing', 'cluster', 'lucky', 'gamblersdie']);

// Boosters for an element are offered only once the run has a source of it (no "+1 fire damage" without fire balls).
export const ELEMENT_OF = { fire: 'fire balls', frost: 'ice balls', storm: 'lightning', giant: 'Giant Balls', quake: 'the Tremor Core' };
export const ITEM_NEEDS = { hotter: 'fire', wildfire: 'fire', deepfreeze: 'frost', permafrost: 'frost',
  voltage: 'storm', thunder: 'storm', chain: 'storm', chargepads: 'storm', oath: 'giant', bigbang: 'giant',
  brushfire: 'fire', faultline: 'quake', aftershock: 'quake' };
export function hasElement(s, el) {
  if (el === 'fire') return s.burnChance > 0 || !!s.fireBall || !!s.hotBarrel || !!s.wallFire;
  if (el === 'frost') return s.frostChance > 0 || !!s.iceBall || !!s.cryoBarrel || !!s.frostPads || !!s.coldSnap || !!s.frostPulse;
  if (el === 'storm') return s.chargedChance > 0 || !!s.stormBall || s.zapOnDeath > 0 || !!s.teslaEvery || s.gateZap > 0 || !!s.wallZap;
  if (el === 'giant') return !!s.titanEvery;
  if (el === 'quake') return !!s.quakeEvery;
  return true;
}
export function itemAllowed(it, s) { const el = ITEM_NEEDS[it.id]; return !el || !s || hasElement(s, el); }
export function itemQuality(it) {
  if (it.quality !== undefined) return it.quality;
  if (!GOD_PIECES.size) for (const sy of SYNERGIES) if (sy.god) for (const g of sy.needs) for (const id of g.any) GOD_PIECES.add(id);
  let q = { common: 1, uncommon: 2, rare: 3 }[it.rarity] ?? 1;
  if (it.cons && q > 0) q -= 1;            // items with a downside sit one tier lower
  if (SPLIT_ITEMS.has(it.id)) q = 4;        // items that multiply balls are the rarest tier
  void GOD_PIECES;
  it.quality = Math.max(0, Math.min(4, q));
  return it.quality;
}

// ---- spreading fire and earthquakes ----
ITEMS.push(
  { id: 'brushfire', name: 'Brushfire', rarity: 'uncommon', tags: ['fire'], desc: 'Burning blocks set the blocks next to them on fire.', apply: (s) => { s.brushfire += 1; } },
  { id: 'earthquake', name: 'Tremor Core', rarity: 'rare', tags: ['titan'], desc: 'Every 8 s an earthquake hits every block on the field for 20% of a normal block\'s HP.', apply: (s) => { s.quakeEvery = 8; } },
  { id: 'faultline', name: 'Fault Line', rarity: 'uncommon', tags: ['titan'], desc: 'Earthquakes come 40% more often and hit 50% harder.', apply: (s) => { s.quakeFast *= 0.6; s.quakeDmg *= 1.5; } },
  { id: 'aftershock', name: 'Aftershock', rarity: 'uncommon', tags: ['titan'], desc: 'Clearing the field, or breaking a boss part, sets off an earthquake.', apply: (s) => { s.aftershock = true; } },
);

// ---- curse wards: each cancels a curse for the rest of the run ----
ITEMS.push(
  { id: 'lantern', name: "Miner's Lantern", rarity: 'common', tags: [], curse: 'darkness', desc: 'Curse of Darkness has no effect on you.', apply: (s) => { s.wardCurses.push('darkness'); } },
  { id: 'compass', name: 'Old Compass', rarity: 'common', tags: [], curse: 'maze', desc: 'Curse of the Maze has no effect on you.', apply: (s) => { s.wardCurses.push('maze'); } },
  { id: 'stillcharm', name: 'Still Charm', rarity: 'common', tags: [], curse: 'haste', desc: 'Curse of Haste has no effect on you.', apply: (s) => { s.wardCurses.push('haste'); } },
  { id: 'thirdeye', name: 'Third Eye', rarity: 'common', tags: [], curse: 'blind', desc: 'Curse of the Blind has no effect on you.', apply: (s) => { s.wardCurses.push('blind'); } },
  { id: 'holywater', name: 'Holy Water', rarity: 'rare', tags: [], curse: 'all', desc: 'No curse has any effect on you.', apply: (s) => { s.wardAll = true; } },
);
// a ward is offered only while a curse it blocks still lies ahead (this floor or a later one) and is not warded yet
export function wardUseful(it, run) {
  if (!it.curse) return true;
  const s = run.stats || {};
  if (s.wardAll) return false;
  const ahead = (run.curses || []).slice(run.floor, run.floorsMax || undefined).flat().filter((c) => !(s.wardCurses || []).includes(c));
  return it.curse === 'all' ? new Set(ahead).size >= 2 : ahead.includes(it.curse);
}

// runes are kept here so runs saved before the change still load
export const ITEM_BY_ID = Object.fromEntries([...ITEMS, ...RUNES, ...ACTIVES].map((it) => [it.id, it]));
// near-duplicates retired from the pool (data kept so old saves load)
// pad-maze items went with the mazes (Dec 2026: mazes felt out of place)
for (const id of ['thunder', 'quickload', 'boots', 'spring', 'pipefit', 'pressure', 'plumbing', 'compass']) { const i = ITEMS.findIndex((it) => it.id === id); if (i >= 0) ITEMS.splice(i, 1); }

export function baseStats() {
  return {
    fireRate: 2.2, shots: 1, spread: 0.09, unitHp: 1, speed: 260, siege: 1.5, coinMult: 1, critChance: 0.05, critMul: 2.5, rateAdd: 0, dmgAdd: 0, mulCap: 0,
    splitChance: 0, splitDepth: 1, miniSpeed: 1.25, miniPerShot: 0,
    burnChance: 0, burnRadius: 34, burnDmg: 1, wildfire: false,
    zapOnDeath: 0, zapChain: 0, gateZap: 0, teslaEvery: 0, tempest: false,
    mulBonus: 0, divToMul: false, gateHp: 0, midas: 0, anchor: false, gateWidth: 1, bonusGate: false,
    broodEvery: 0, titanEvery: 0, titanHp: 8, titanHalf: false, champMult: 1,
    homing: 0, bulwark: 0, vampire: 0, surgeRate: 1,
    frostChance: 0, shatter: false, iceLine: false, coldSnap: false, frostPulse: false, chill: 0.5, enemySlow: 1,
    luckyGate: 0, jackpot: false, extraGates: 0, gatePull: 0, momentum: false, echo: 0, bloodlust: 0, discount: 1,
    zapDmg: 2, floorBounces: 0, springs: false, life: 7, brittle: 1, extraBars: 0, twinPads: false, skyPad: 1, frostPads: false, chargePads: false, boostPads: false, goldPads: false, slideBars: false, growBars: false, freshBounce: 0, perpetual: false, longBarrel: false, scatterEvery: 0, spinUp: false, magazineEvery: 0, hotBarrel: false, cryoBarrel: false, fireBall: false, iceBall: false, stormBall: false, spectral: 0, poisonBall: false, bigBall: 0, barWidth: 1, cluster: false, comet: false, phantom: false, toxic: false, timeBonus: 0, timeMult: 1, crack: 1, blockDmg: 0, wreck: false, shrapnel: false, timeThief: false, overclock: false, recycle: 0, cap: 140, mergeHp: 0, wallSplits: 1, prismChance: 0, forkDist: 0, bountySplit: false, mirrorShot: false, chargedChance: 0, wardChance: 0, echoAll: false, bloodCap: 0.5, thornDmg: 2, superCount: 1, vetChance: 0, champCount: 1, bigBang: false, lastStand: false, secondWind: false, thorns: false,
    stepMul: 1, volleyBonus: 0, sight: 0, wobble: 0, frenzy: 0, lastBreath: false, bonusHearts: 0, graceTurns: 0, mazeFirst: 0, mazeBoost: 0, extraMaze: 0, mazeRings: 0, mazeAll: 0, mazeRuns: 1, wardCurses: [], wardAll: false, brushfire: 0, quakeEvery: 0, quakeFast: 1, quakeDmg: 0.2, aftershock: false, quakeFire: false,
  };
}

// ---- starting cannons: picked at the start of a run; four are unlocked by playing ----
export const CANNONS = [
  { id: 'standard', name: 'Standard Cannon', desc: 'The plain cannon, with nothing traded away.', apply: () => {} },
  { id: 'gatling', name: 'Gatling', desc: 'Fire rate x1.8.', cons: 'Damage -40%, aim wobbles a little', apply: (s) => { s.fireRate *= 1.8; s.siege *= 0.6; s.wobble += 0.04; },
    unlock: (sv) => (sv.best || 0) >= 2, hint: 'Reach floor 2' },
  { id: 'shotgun', name: 'Shotgun', desc: 'Every shot fires 3 balls in a fan.', cons: 'Fire rate -40%, damage -15%', apply: (s) => { s.shots += 2; s.spread *= 2.2; s.fireRate *= 0.6; s.siege *= 0.85; },
    unlock: (sv) => (sv.bosses || 0) >= 1, hint: 'Beat a boss' },
  { id: 'sniper', name: 'Sniper', desc: 'Damage x2.4, bigger balls and the full aim line.', cons: 'Fire rate -55%', apply: (s) => { s.siege *= 2.4; s.fireRate *= 0.45; s.sight += 1; s.bigBall += 0.6; },
    unlock: (sv) => (sv.best || 0) >= 3, hint: 'Reach floor 3' },
  { id: 'splitter', name: 'Splitter', desc: 'Pad bounces split balls one more time, and every split makes 1 more copy.', cons: 'Damage -40%, fire rate -15%', apply: (s) => { s.wallSplits += 1; s.mulBonus += 1; s.siege *= 0.6; s.fireRate *= 0.85; },
    unlock: (sv) => (sv.best || 0) >= 4, hint: 'Reach floor 4' },
];
export const CANNON_BY_ID = Object.fromEntries(CANNONS.map((c) => [c.id, c]));

export function tagCounts(itemIds) {
  const c = {};
  for (const id of new Set(itemIds)) for (const t of ITEM_BY_ID[id].tags) c[t] = (c[t] || 0) + 1;
  return c;
}

// sets were merged into named synergies: tags still group items, but three of a tag no longer adds a bonus
export function activeSets() { return []; }

// ---- named synergies: specific combos that unlock a new effect (some break the game on purpose) ----
// needs: every group must be satisfied; a group is a list of ids (any one) and an optional copy count n.
export const SYNERGIES = [
  { id: 'waterworks', name: 'Waterworks', god: true, needs: [{ any: ['pipefit'] }, { any: ['pressure'] }, { any: ['plumbing'] }],
    desc: 'Every maze ring makes 2 copies, and balls can pass each ring twice. GOD SYNERGY', apply: (s) => { s.mazeAll += 1; s.mazeRuns = 2; } },
  { id: 'magmaquake', name: 'Magma Quake', needs: [{ any: ['earthquake'] }, { any: ['brushfire'] }],
    desc: 'Earthquakes set every block they hit on fire.', apply: (s) => { s.quakeFire = true; } },
  { id: 'palace', name: 'Pinball Palace', needs: [{ any: ['scaffold'] }, { any: ['slidebars', 'growbars', 'widebars'] }],
    desc: '+2 more bounce bars in every room, and bars split balls 1 more time.', apply: (s) => { s.extraBars += 2; s.wallSplits += 1; } },
  { id: 'prismpads', name: 'Prism Pads', needs: [{ any: ['frostpads'] }, { any: ['chargepads'] }, { any: ['firewall'] }],
    desc: 'Pad and bar bounces give balls fire, ice and lightning all at once.', apply: (s) => { s.wallFire = true; s.frostPads = true; s.chargePads = true; } },
  { id: 'perpetual', name: 'Perpetual Motion', god: true, needs: [{ any: ['freshbounce'] }, { any: ['boostpads'] }, { any: ['padext'] }],
    desc: 'Balls never fade while they keep bouncing off pads and bars. GOD SYNERGY', apply: (s) => { s.perpetual = true; } },
  { id: 'artillery', name: 'Artillery', needs: [{ any: ['magazine', 'scatter'] }, { any: ['gatling', 'spinup', 'rapid'] }],
    desc: 'Scatter fans and magazine volleys come twice as often.', apply: (s) => { if (s.scatterEvery) s.scatterEvery = Math.max(2, Math.ceil(s.scatterEvery / 2)); if (s.magazineEvery) s.magazineEvery = Math.max(4, Math.ceil(s.magazineEvery / 2)); } },
  { id: 'comet', name: 'Comet', needs: [{ any: ['fireball'] }, { any: ['bigballs', 'powercore'] }],
    desc: 'Fire balls explode on every block they hit.', apply: (s) => { s.comet = true; } },
  { id: 'phantom', name: 'Phantom Storm', needs: [{ any: ['spectral'] }, { any: ['stormball', 'chain', 'tesla'] }],
    desc: 'Spectral balls zap every block they pass through.', apply: (s) => { s.phantom = true; s.spectral += 1; } },
  { id: 'toxic', name: 'Toxic Fire', needs: [{ any: ['poisonball'] }, { any: ['fireball', 'ember', 'inferno'] }],
    desc: 'Burning blocks are poisoned too, and poison ticks twice as fast.', apply: (s) => { s.toxic = true; } },
  { id: 'glacier', name: 'Shatter Point', needs: [{ any: ['iceball'] }, { any: ['bigballs', 'demolisher', 'powercore'] }],
    desc: 'Chilled blocks below 25% HP shatter instantly.', apply: (s) => { s.shatterPoint = true; } },
  { id: 'ballstorm', name: 'Ball Storm', god: true, needs: [{ any: ['multiball'] }, { any: ['widebars'] }, { any: ['cluster'] }],
    desc: 'Every pad and bar bounce splits, with no limit. GOD SYNERGY', apply: (s) => { s.wallSplits = 99; s.cap = Math.max(s.cap, 260); } },
  { id: 'phoenix', name: 'Phoenix', needs: [{ any: ['mitosis', 'queen', 'bounty'] }, { any: ['ember', 'inferno', 'napalm', 'firewall'] }],
    desc: 'Mini balls are born burning, and burning balls split more often.', apply: (s) => { s.phoenix = true; s.splitChance += 0.15; } },
  { id: 'thundergod', name: 'Thunder God', god: true, needs: [{ any: ['chain'] }, { any: ['staticrounds'] }, { any: ['tesla'] }],
    desc: 'Lightning jumps up to 20 times and hits harder. GOD SYNERGY', apply: (s) => { s.zapChain += 18; s.zapDmg += 1; s.zapOnDeath = Math.max(s.zapOnDeath, 0.5); } },
  { id: 'zero', name: 'Absolute Zero', needs: [{ any: ['permafrost'] }, { any: ['coldsnap', 'frost', 'glacial'] }],
    desc: 'Shatters are twice as big, deal 2 damage and chill everything they touch.', apply: (s) => { s.zero = true; } },
  { id: 'hydra', name: 'Hydra', god: true, needs: [{ any: ['hotglass'] }, { any: ['ricochet'] }, { any: ['prism'] }],
    desc: 'Every wall bounce splits, with no limit. GOD SYNERGY', apply: (s) => { s.wallSplits = 99; s.cap += 80; } },
  { id: 'midas', name: 'Midas Touch', needs: [{ any: ['midas', 'cursedcoin'] }, { any: ['magnet'] }],
    desc: 'Double coins from blocks, and +8% damage to bosses for every 50 coins you hold.', apply: (s) => { s.coinMult *= 2; s.midasTouch = true; } },
  { id: 'bloodengine', name: 'Blood Engine', god: true, needs: [{ any: ['vampire'] }, { any: ['bloodlust'] }, { any: ['laststand'] }],
    desc: 'Bloodlust has no limit and Vampire Fang pushes blocks back twice as often. GOD SYNERGY', apply: (s) => { s.bloodCap = 99; s.vampire *= 2; } },
  { id: 'juggernaut', name: 'Juggernaut Prime', needs: [{ any: ['colossus'] }, { any: ['oath', 'twinchamp'] }, { any: ['hide', 'heavy', 'veteran'] }],
    desc: 'A Giant Ball every 3rd shot. Giant Balls split like normal balls.', apply: (s) => { s.titanEvery = 3; } },
  { id: 'echostorm', name: 'Echo Storm', needs: [{ any: ['echo', 'echostrike'] }, { any: ['tri', 'twin', 'mirrorshot'] }],
    desc: 'Every shot fires twice.', apply: (s) => { s.echo = 1; } },
  { id: 'glassgod', name: 'Glass God', god: true, needs: [{ any: ['glass'] }, { any: ['secondwind'] }, { any: ['overclock'] }],
    desc: 'Below 20% health: fire rate x3 and balls +2 damage. GOD SYNERGY', apply: (s) => { s.glassGod = true; } },
  { id: 'swarm', name: 'Infinite Swarm', god: true, needs: [{ any: ['overflow'] }, { any: ['fork'] }, { any: ['brood'] }],
    desc: 'Field cap 300, and every ball over it adds +3 damage to the others. GOD SYNERGY', apply: (s) => { s.cap = Math.max(s.cap, 300); s.mergeHp = 3; } },
  { id: 'wildstorm', name: 'Firestorm', needs: [{ any: ['wildfire'] }, { any: ['inferno', 'firewall'] }, { any: ['napalm', 'ember'] }],
    desc: 'Every burning death explodes, explosions are 30% bigger and deal +1 damage.', apply: (s) => { s.burnChance = 1; s.burnRadius *= 1.3; s.burnDmg += 1; } },
  { id: 'ironwall', name: 'Iron Wall', needs: [{ any: ['bulwark'] }, { any: ['thorns', 'icewall'] }],
    desc: 'Blocks creep down 30% slower and Thorn Line hits 3x harder.', apply: (s) => { s.stepMul *= 0.7; s.thornDmg = 6; } },
  { id: 'runelord', name: 'Golden Age', needs: [{ any: ['jackpot'] }, { any: ['lucky'] }],
    desc: 'Every 3rd shot is a golden ball.', apply: (s) => { s.goldenEvery = 3; } },
  { id: 'timelord', name: 'Time Lord', needs: [{ any: ['iceball', 'deepfreeze'] }, { any: ['coldsnap', 'permafrost'] }],
    desc: 'Frozen blocks take double damage.', apply: (s) => { s.frozenDouble = true; } },
];
// Ball evolutions: two exact items fuse into a new kind of ball (its own look and behaviour, see sim.js evo*).
// They live with the synergies (found, announced and listed the same way) but are marked evo.
SYNERGIES.push(
  { id: 'evo_meteor', evo: true, color: '#FF7A2E', name: 'Meteor Swarm', needs: [{ any: ['fireball'] }, { any: ['mitosis'] }],
    desc: 'EVOLUTION: mini balls become meteors that explode on the first block they hit.', apply: (s) => { s.evoMeteor = true; } },
  { id: 'evo_glacier', evo: true, color: '#9BE3FF', name: 'Glacier Lance', needs: [{ any: ['iceball'] }, { any: ['spectral'] }],
    desc: 'EVOLUTION: balls pierce 2 more blocks and freeze every block they pass through.', apply: (s) => { s.evoGlacier = true; } },
  { id: 'evo_thunder', evo: true, color: '#FFE16B', name: 'Thunder Titan', needs: [{ any: ['stormball'] }, { any: ['colossus'] }],
    desc: 'EVOLUTION: Giant Balls call lightning onto 5 blocks with every hit.', apply: (s) => { s.evoThunder = true; } },
  { id: 'evo_midas', evo: true, color: '#FFD84D', name: 'Midas Orb', needs: [{ any: ['jackpot'] }, { any: ['prism'] }],
    desc: 'EVOLUTION: golden balls deal triple damage, and blocks they break drop a coin.', apply: (s) => { s.evoMidas = true; } },
  { id: 'evo_plague', evo: true, color: '#7CFF5A', name: 'Plague', needs: [{ any: ['poisonball'] }, { any: ['chain'] }],
    desc: 'EVOLUTION: a poisoned block that breaks spreads its poison to every block nearby.', apply: (s) => { s.evoPlague = true; } },
  { id: 'evo_supernova', evo: true, color: '#FF9A3D', name: 'Supernova', needs: [{ any: ['bigbang'] }, { any: ['volatile'] }],
    desc: 'EVOLUTION: 1 ball in 12 is a supernova that blows up huge on its first hit.', apply: (s) => { s.evoSupernova = true; } },
  { id: 'evo_railgun', evo: true, color: '#7FE0FF', name: 'Railgun', needs: [{ any: ['laser'] }, { any: ['scope'] }],
    desc: 'EVOLUTION: full-size balls pierce 4 blocks and deal +50% damage.', apply: (s) => { s.evoRailgun = true; } },
  { id: 'evo_cerberus', evo: true, color: '#C46BFF', name: 'Cerberus', needs: [{ any: ['tri'] }, { any: ['fork'] }],
    desc: 'EVOLUTION: every ball splits into three on the first block it hits.', apply: (s) => { s.evoCerberus = true; } },
  { id: 'evo_quick', evo: true, color: '#D8E0F0', name: 'Quicksilver', needs: [{ any: ['rubberballs'] }, { any: ['superball'] }],
    desc: 'EVOLUTION: balls fly 30% faster and gain +1 damage with every wall bounce (up to +5).', apply: (s) => { s.evoQuick = true; } },
  { id: 'evo_solar', evo: true, color: '#FFB020', name: 'Solar Flare', needs: [{ any: ['hotbarrel'] }, { any: ['hothands'] }],
    desc: 'EVOLUTION: burning balls set every block near their hit on fire.', apply: (s) => { s.evoSolar = true; } },
  { id: 'evo_blizzard', evo: true, color: '#BFF4FF', name: 'Blizzard', needs: [{ any: ['cryobarrel'] }, { any: ['coldfeet'] }],
    desc: 'EVOLUTION: icy balls chill every block near their hit.', apply: (s) => { s.evoBlizzard = true; } },
  { id: 'evo_overload', evo: true, color: '#B88BFF', name: 'Overload', needs: [{ any: ['overvolt'] }, { any: ['voltage'] }],
    desc: 'EVOLUTION: charged balls zap 3 blocks on every hit instead of 1.', apply: (s) => { s.evoOverload = true; } },
  { id: 'evo_goldrush', evo: true, color: '#FFE066', name: 'Gold Rush', needs: [{ any: ['greedy'] }, { any: ['goldpads'] }],
    desc: 'EVOLUTION: coin blocks pay triple, and 1 block in 10 drops a coin.', apply: (s) => { s.evoGoldRush = true; } },
  { id: 'evo_bloodmoon', evo: true, color: '#FF3B5C', name: 'Blood Moon', needs: [{ any: ['pact'] }, { any: ['lastbreath'] }],
    desc: 'EVOLUTION: every 40 blocks you break heal 3 health.', apply: (s) => { s.evoBloodMoon = true; } },
  { id: 'evo_hive', evo: true, color: '#5CE08A', name: 'Hive Mind', needs: [{ any: ['recycler'] }, { any: ['pool'] }],
    desc: 'EVOLUTION: mini balls deal +2 damage and pierce 1 block.', apply: (s) => { s.evoHive = true; } },
  { id: 'evo_ricochet', evo: true, color: '#FF6AD5', name: 'Ricochet King', needs: [{ any: ['pinball'] }, { any: ['springs'] }],
    desc: 'EVOLUTION: each block a ball bounces off makes it hit 20% harder (up to +100%).', apply: (s) => { s.evoRicochet = true; } },
  { id: 'evo_cluster', evo: true, color: '#FF7A4A', name: 'Cluster Bomb', needs: [{ any: ['shrapnel'] }, { any: ['wrecking'] }],
    desc: 'EVOLUTION: every block that breaks bursts into shrapnel that hits the blocks around it.', apply: (s) => { s.evoCluster = true; } },
  { id: 'evo_diamond', evo: true, color: '#E8F8FF', name: 'Diamond', needs: [{ any: ['glassballs'] }, { any: ['sharp'] }],
    desc: "EVOLUTION: a ball's first hit deals triple damage.", apply: (s) => { s.evoDiamond = true; } },
  { id: 'evo_prismatic', evo: true, color: '#FF8AF0', name: 'Prismatic', needs: [{ any: ['chaosbarrel'] }, { any: ['gamblersdie'] }],
    desc: 'EVOLUTION: every ball carries a random element: fire, ice, lightning or poison.', apply: (s) => { s.evoPrismatic = true; } },
);
export const EVO_COLOR = Object.fromEntries(SYNERGIES.filter((x) => x.evo).map((x) => [x.id.slice(4), x.color]));
export const SYN_BY_ID = Object.fromEntries(SYNERGIES.map((x) => [x.id, x]));
{ const i = SYNERGIES.findIndex((x) => x.id === 'waterworks'); if (i >= 0) SYNERGIES.splice(i, 1); }   // needs the retired maze items

// Bullet combos: own items of two elements and half the soldiers carrying one element carry both.
// A soldier with two elements gets a mixed effect (Isaac-style tear combos).
export const COMBOS = [
  { id: 'steam', name: 'Steam Shot', a: 'burn', b: 'frost', color: '#E8F6FF',
    desc: 'Fire + Frost: dies in a cloud of scalding steam that both burns and freezes everything around it.' },
  { id: 'plasma', name: 'Plasma Shot', a: 'burn', b: 'charged', color: '#FF5CD6',
    desc: 'Fire + Storm: its lightning sets every block it jumps to on fire and hits +1 harder.' },
  { id: 'cryobolt', name: 'Cryo Bolt', a: 'frost', b: 'charged', color: '#7FD8FF',
    desc: 'Frost + Storm: its lightning freezes every block it jumps to.' },
  { id: 'goldfire', name: 'Molten Gold', a: 'golden', b: 'burn', color: '#FFB21F',
    desc: 'Golden + Fire: a golden ball\'s explosion is huge and drops coins.' },
];
export function activeCombos(s) {
  const has = { burn: s.burnChance > 0, frost: s.frostChance > 0, charged: s.chargedChance > 0, golden: !!(s.goldenEvery || s.jackpot) };
  return COMBOS.filter((c) => has[c.a] && has[c.b]).map((c) => c.id);
}

export function activeSynergies(itemIds, active) {
  const owned = [...itemIds, ...(active ? [active] : [])];
  const count = (id) => owned.filter((x) => x === id).length;
  return SYNERGIES.filter((sy) => sy.needs.every((g) => g.any.reduce((n, id) => n + count(id), 0) >= (g.n || 1))).map((sy) => sy.id);
}

export function computeStats(itemIds, active, cannon, bonus = {}) {
  const s = baseStats();
  if (cannon && CANNON_BY_ID[cannon]) CANNON_BY_ID[cannon].apply(s);
  for (const id of itemIds) ITEM_BY_ID[id].apply(s);
  for (const t of activeSets(itemIds)) {
    if (t === 'gate') { s.prismChance += 0.15; }
    if (t === 'frost') { s.brittle += 1; }
    if (t === 'swarm') { s.splitChance += 0.1; }
    if (t === 'fire') { s.burnRadius *= 1.3; }
    if (t === 'storm') { s.tempest = true; }
    if (t === 'titan') { s.titanEvery = s.titanEvery ? Math.min(s.titanEvery, 10) : 10; }
    if (t === 'guard') { s.graceTurns += 1; }
  }
  for (const id of activeSynergies(itemIds, active)) SYN_BY_ID[id].apply(s);
  s.combos = activeCombos(s);
  // diminishing returns (Isaac-style): damage and fire-rate bonuses add up instead of multiplying, damage follows a
  // square root, fire rate is soft-capped at 5 shots/s and hard-capped at 9; a split makes at most 1 extra copy
  // unless an item raises that (mulCap)
  s.dmgAdd += bonus.dmg || 0; s.rateAdd += bonus.rateMul || 0;
  s.siege *= Math.sqrt(1 + 2 * Math.max(0, s.dmgAdd));
  s.fireRate = s.fireRate * (1 + Math.max(0, s.rateAdd)) + (bonus.rate || 0);
  if (s.fireRate > 5 && !s.noSoftCap) s.fireRate = 5 + (s.fireRate - 5) * 0.5;
  s.fireRate = Math.min(9, s.fireRate);
  s.mulBonus = Math.min(s.mulBonus, 1 + s.mulCap);
  s.burnChance = Math.min(1, s.burnChance);
  s.life = Math.max(2, s.life);
  s.fireRate = Math.max(0.6, s.fireRate);
  s.splitChance = Math.min(0.95, s.splitChance);
  return s;
}

// ---- icons: 48x48 SVG drawn in white on a tag-coloured tile ----
const G = {
  brushfire: '<path d="M24 6c6 7 10 12 10 19a10 10 0 0 1-20 0c0-4 2-7 4-9 0 4 2 6 4 6-1-6 0-11 2-16z" fill="#fff"/><path d="M10 40c4-5 7-5 10 0M28 40c4-5 7-5 10 0" stroke="#FFC83D" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  earthquake: '<path d="M6 30h8l4-8 5 14 5-18 4 12h10" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 40h32" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M16 12l3 4M32 12l-3 4M24 8v5" stroke="#FFC83D" stroke-width="3" stroke-linecap="round"/>',
  faultline: '<path d="M6 36h36" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M26 6l-6 12h8l-8 12 3-1-3 7" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 42l4-4M38 42l-4-4" stroke="#FFC83D" stroke-width="3" stroke-linecap="round"/>',
  aftershock: '<circle cx="24" cy="24" r="5" fill="#FFC83D"/><circle cx="24" cy="24" r="11" fill="none" stroke="#fff" stroke-width="3.5"/><circle cx="24" cy="24" r="18" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 5"/>',
  lantern: '<path d="M18 10h12M20 10v-3h8v3" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/><rect x="14" y="12" width="20" height="26" rx="5" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M24 20c4 4 4 8 0 12c-4-4-4-8 0-12z" fill="#FFC83D"/><path d="M16 42h16" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>',
  compass: '<circle cx="24" cy="24" r="17" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M24 10l5 14h-10z" fill="#FF5A6A"/><path d="M24 38l-5-14h10z" fill="#fff"/><circle cx="24" cy="24" r="2.5" fill="#1D2147"/>',
  stillcharm: '<path d="M14 8h20M14 40h20" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M16 8c0 10 8 12 8 16s-8 6-8 16M32 8c0 10-8 12-8 16s8 6 8 16" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M19 36h10l-5-6z" fill="#FFC83D"/><path d="M8 24h4M36 24h4" stroke="#FF5A6A" stroke-width="3.5" stroke-linecap="round"/>',
  thirdeye: '<path d="M6 24c8-10 28-10 36 0c-8 10-28 10-36 0z" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/><circle cx="24" cy="24" r="6" fill="#B57CFF"/><circle cx="24" cy="24" r="2.5" fill="#1D2147"/><path d="M24 6v5M13 9l3 4M35 9l-3 4" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  holywater: '<path d="M20 6h8v8l8 10v14a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V24l8-10z" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/><path d="M15 28h18v9a2 2 0 0 1-2 2H17a2 2 0 0 1-2-2z" fill="#4CC3FF"/><path d="M24 17v8M20 21h8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  choke: '<path d="M8 20h14l18-10v28L22 28H8z" fill="#fff"/><circle cx="42" cy="12" r="3" fill="#fff"/><circle cx="44" cy="24" r="3" fill="#fff"/><circle cx="42" cy="36" r="3" fill="#fff"/>',
  loosebarrel: '<rect x="8" y="18" width="26" height="12" rx="5" fill="#fff" transform="rotate(-10 21 24)"/><path d="M36 14c4 4 4 16 0 20M41 10c6 6 6 22 0 28" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>',
  hairtrigger: '<path d="M10 30h20l6-10h6" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M20 30c0 8 4 10 8 10" stroke="#fff" stroke-width="3.5" fill="none"/><path d="M30 6l-6 10h6l-4 8" stroke="#fff" stroke-width="3" fill="none"/>',
  leadcore: '<circle cx="24" cy="24" r="15" fill="#fff"/><circle cx="24" cy="24" r="7" fill="#5A6280"/>',
  glassballs: '<circle cx="24" cy="24" r="15" fill="none" stroke="#fff" stroke-width="4"/><path d="M16 16l6 6M26 30l6 4M30 14l-4 8" stroke="#fff" stroke-width="2.5"/>',
  rubberballs: '<circle cx="18" cy="16" r="9" fill="#fff"/><path d="M8 40q10-16 22-2t12-10" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  greedy: '<path d="M10 22c0-8 6-12 14-12s14 4 14 12v14H10z" fill="#fff"/><circle cx="24" cy="26" r="6" fill="#FFC83D"/>',
  ironwill: '<path d="M24 42s-15-9-15-20a8.5 8.5 0 0 1 15-5.3A8.5 8.5 0 0 1 39 22c0 11-15 20-15 20z" fill="#fff"/><rect x="18" y="20" width="12" height="10" rx="2" fill="#8E97AA"/>',
  bloodmoney: '<circle cx="20" cy="24" r="12" fill="#fff"/><path d="M36 10c4 6 6 10 6 13a6 6 0 0 1-12 0c0-3 2-7 6-13z" fill="#fff"/><text x="20" y="29" font-size="14" text-anchor="middle" fill="#C0392B" font-family="sans-serif" font-weight="bold">$</text>',
  slowtime: '<path d="M12 8h24M12 40h24M15 8c0 10 18 10 18 16s-18 6-18 16M33 8c0 10-18 10-18 16" stroke="#fff" stroke-width="3.5" fill="none"/><path d="M38 30l6 6-6 6" stroke="#fff" stroke-width="3" fill="none"/>',
  scattergun: '<path d="M8 24h12" stroke="#fff" stroke-width="7" stroke-linecap="round"/><circle cx="34" cy="10" r="4" fill="#fff"/><circle cx="40" cy="20" r="4" fill="#fff"/><circle cx="40" cy="30" r="4" fill="#fff"/><circle cx="34" cy="40" r="4" fill="#fff"/>',
  scope: '<circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 6v12M24 30v12M6 24h12M30 24h12" stroke="#fff" stroke-width="3"/>',
  chaosbarrel: '<circle cx="16" cy="16" r="7" fill="#FFB35C"/><circle cx="32" cy="18" r="7" fill="#A8E6FF"/><circle cx="24" cy="32" r="7" fill="#C9B8FF"/><path d="M8 40l32-32" stroke="#fff" stroke-width="2.5" stroke-dasharray="4 3"/>',
  volatile: '<circle cx="24" cy="26" r="13" fill="#fff"/><path d="M28 13c2-6 8-6 10-2" stroke="#fff" stroke-width="3" fill="none"/><path d="M38 8l2 3 3-1-1 3 3 2-3 1" fill="#FFE16B"/>',
  floorspring: '<path d="M8 40h32" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M16 38l4-6-4-6 4-6-4-6" stroke="#fff" stroke-width="3" fill="none"/><circle cx="32" cy="14" r="7" fill="#fff"/>',
  magnetcore: '<path d="M12 10v14a12 12 0 0 0 24 0V10h-8v14a4 4 0 0 1-8 0V10z" fill="#fff"/><rect x="12" y="10" width="8" height="6" fill="#FF6B6B"/><rect x="28" y="10" width="8" height="6" fill="#6BB8FF"/>',
  frenzy: '<path d="M24 40s-13-8-13-18a7.5 7.5 0 0 1 13-4.7A7.5 7.5 0 0 1 37 22c0 10-13 18-13 18z" fill="#fff"/><path d="M26 14l-7 12h6l-3 10 9-14h-6z" fill="#FF4F6E"/>',
  lastbreath: '<path d="M24 42s-15-9-15-20a8.5 8.5 0 0 1 15-5.3A8.5 8.5 0 0 1 39 22c0 11-15 20-15 20z" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M14 26h6l3-6 4 12 3-6h4" stroke="#fff" stroke-width="3" fill="none"/>',
  gamblersdie: '<rect x="10" y="10" width="28" height="28" rx="6" fill="#fff"/><circle cx="18" cy="18" r="3" fill="#5A6280"/><circle cx="30" cy="30" r="3" fill="#5A6280"/><circle cx="24" cy="24" r="3" fill="#5A6280"/>',
  wideload: '<circle cx="24" cy="24" r="17" fill="#fff"/><path d="M4 24h6M38 24h6" stroke="#fff" stroke-width="3"/>',
  peashooter: '<rect x="6" y="20" width="22" height="8" rx="4" fill="#fff"/><circle cx="34" cy="24" r="3" fill="#fff"/><circle cx="41" cy="24" r="3" fill="#fff"/>',
  pinballwiz: '<rect x="6" y="12" width="16" height="6" rx="3" fill="#fff"/><rect x="26" y="22" width="16" height="6" rx="3" fill="#fff"/><rect x="10" y="32" width="16" height="6" rx="3" fill="#fff"/><circle cx="36" cy="10" r="4" fill="#fff"/>',
  echochamber: '<circle cx="14" cy="24" r="6" fill="#fff"/><circle cx="26" cy="24" r="6" fill="#fff" opacity=".7"/><circle cx="38" cy="24" r="6" fill="#fff" opacity=".4"/>',
  hothands: '<path d="M24 6c8 9 12 14 12 21a12 12 0 0 1-24 0c0-6 4-9 6-11 0 4 2 6 4 6-1-8 1-12 2-16z" fill="#fff"/>',
  coldfeet: '<path d="M24 6v36M9 15l30 18M39 15L9 33" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  overvolt: '<path d="M27 4L12 27h10l-4 17 17-25H25z" fill="#fff"/><circle cx="38" cy="10" r="4" fill="#FFE16B"/>',
  pipefit: '<path d="M8 36V20a8 8 0 0 1 8-8h16" stroke="#fff" stroke-width="7" fill="none"/><circle cx="34" cy="12" r="7" fill="#fff"/><path d="M28 34l12 0M34 28v12" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  pressure: '<path d="M6 30h14l6-12 6 12h10" stroke="#fff" stroke-width="5" fill="none" stroke-linejoin="round"/><circle cx="26" cy="12" r="6" fill="#fff"/><path d="M34 38l8-4-8-4" fill="#fff"/>',
  plumbing: '<path d="M10 40V28h28V16H10V6" stroke="#fff" stroke-width="6" fill="none" stroke-linejoin="round"/><circle cx="24" cy="28" r="4" fill="#FFC83D"/><circle cx="24" cy="16" r="4" fill="#FFC83D"/>',
  laser: '<circle cx="24" cy="24" r="15" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M24 4v12M24 32v12M4 24h12M32 24h12" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><circle cx="24" cy="24" r="3.5" fill="#FF5A6A"/>',
  scaffold: '<rect x="6" y="30" width="36" height="8" rx="4" fill="#fff"/><path d="M12 30V14M36 30V14M12 14h24M12 22h24" stroke="#fff" stroke-width="3"/>',
  twinpads: '<rect x="4" y="6" width="7" height="14" rx="3" fill="#fff"/><rect x="4" y="28" width="7" height="14" rx="3" fill="#fff"/><rect x="37" y="6" width="7" height="14" rx="3" fill="#fff"/><rect x="37" y="28" width="7" height="14" rx="3" fill="#fff"/>',
  skypad: '<rect x="4" y="6" width="40" height="8" rx="4" fill="#fff"/><path d="M14 20l10 10 10-10" stroke="#fff" stroke-width="4" fill="none"/><circle cx="24" cy="38" r="5" fill="#fff"/>',
  frostpads: '<rect x="6" y="30" width="36" height="9" rx="4.5" fill="#fff"/><path d="M24 4v20M15 9l18 10M33 9L15 19" stroke="#fff" stroke-width="3"/>',
  chargepads: '<rect x="6" y="32" width="36" height="9" rx="4.5" fill="#fff"/><path d="M27 4l-9 14h7l-4 10 10-15h-7z" fill="#fff"/>',
  boostpads: '<rect x="6" y="32" width="36" height="9" rx="4.5" fill="#fff"/><path d="M14 24l10-12 10 12M14 16l10-12 10 12" stroke="#fff" stroke-width="3.5" fill="none"/>',
  goldpads: '<rect x="6" y="32" width="36" height="9" rx="4.5" fill="#fff"/><circle cx="24" cy="16" r="10" fill="#fff"/><path d="M24 11v10" stroke="#F5A400" stroke-width="3"/>',
  slidebars: '<rect x="12" y="20" width="24" height="9" rx="4.5" fill="#fff"/><path d="M8 14l-5 10 5 10M40 14l5 10-5 10" stroke="#fff" stroke-width="3" fill="none"/>',
  growbars: '<rect x="4" y="30" width="40" height="9" rx="4.5" fill="#fff"/><path d="M24 26V8M16 14c4 0 8 2 8 6M32 12c-4 0-8 2-8 6" stroke="#fff" stroke-width="3" fill="none"/>',
  freshbounce: '<rect x="6" y="34" width="36" height="8" rx="4" fill="#fff"/><circle cx="24" cy="16" r="10" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M24 10v6l4 3" stroke="#fff" stroke-width="3"/>',
  longbarrel: '<rect x="4" y="20" width="40" height="9" rx="4" fill="#fff"/><rect x="4" y="16" width="12" height="17" rx="3" fill="#fff"/>',
  scatter: '<rect x="4" y="20" width="16" height="10" rx="3" fill="#fff"/><circle cx="32" cy="10" r="4" fill="#fff"/><circle cx="38" cy="20" r="4" fill="#fff"/><circle cx="38" cy="32" r="4" fill="#fff"/><circle cx="32" cy="40" r="4" fill="#fff"/><circle cx="26" cy="25" r="4" fill="#fff"/>',
  spinup: '<circle cx="24" cy="24" r="15" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="20 8"/><path d="M24 16v8l6 4" stroke="#fff" stroke-width="3.5"/>',
  magazine: '<rect x="14" y="6" width="20" height="36" rx="4" fill="#fff"/><circle cx="24" cy="14" r="3.5" fill="#5A6280"/><circle cx="24" cy="24" r="3.5" fill="#5A6280"/><circle cx="24" cy="34" r="3.5" fill="#5A6280"/>',
  hotbarrel: '<rect x="4" y="22" width="28" height="10" rx="4" fill="#fff"/><path d="M38 14c3 4 4 7 4 10a5 5 0 0 1-10 0c0-3 2-6 6-10z" fill="#fff"/>',
  cryobarrel: '<rect x="4" y="22" width="28" height="10" rx="4" fill="#fff"/><path d="M38 12v20M32 17l12 10M44 17L32 27" stroke="#fff" stroke-width="2.5"/>',
  fireball: '<circle cx="24" cy="28" r="12" fill="#fff"/><path d="M14 22c2-8 6-12 10-16 0 6 4 8 6 4 4 5 6 9 4 14" fill="#fff" opacity=".7"/>',
  iceball: '<circle cx="24" cy="24" r="13" fill="#fff"/><path d="M24 14v20M15 19l18 10M33 19L15 29" stroke="#4CC3FF" stroke-width="2.5"/>',
  stormball: '<circle cx="24" cy="24" r="13" fill="#fff"/><path d="M26 13l-7 12h6l-3 10 8-13h-6z" fill="#A866FF"/>',
  spectral: '<path d="M12 40V22a12 12 0 0 1 24 0v18l-4-4-4 4-4-4-4 4-4-4z" fill="#fff" opacity=".85"/><circle cx="19" cy="22" r="2.5" fill="#5A6280"/><circle cx="29" cy="22" r="2.5" fill="#5A6280"/>',
  poisonball: '<circle cx="24" cy="26" r="12" fill="#fff"/><circle cx="20" cy="24" r="2.5" fill="#22C97E"/><circle cx="28" cy="29" r="2" fill="#22C97E"/><path d="M24 4c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z" fill="#fff"/>',
  bigballs: '<circle cx="28" cy="26" r="14" fill="#fff"/><circle cx="10" cy="36" r="5" fill="#fff" opacity=".7"/>',
  powercore: '<circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-width="4"/><circle cx="24" cy="24" r="7" fill="#fff"/><path d="M24 2v6M24 40v6M2 24h6M40 24h6" stroke="#fff" stroke-width="3"/>',
  widebars: '<rect x="4" y="20" width="40" height="9" rx="4.5" fill="#fff"/><path d="M10 14l-6 6 6 6M38 14l6 6-6 6" stroke="#fff" stroke-width="3" fill="none"/>',
  cluster: '<circle cx="24" cy="20" r="9" fill="#fff"/><circle cx="12" cy="34" r="5" fill="#fff"/><circle cx="24" cy="38" r="4" fill="#fff"/><circle cx="36" cy="34" r="5" fill="#fff"/>',
  multiball: '<circle cx="16" cy="18" r="8" fill="#fff"/><circle cx="32" cy="18" r="8" fill="#fff"/><circle cx="24" cy="33" r="8" fill="#fff"/>',
  gatling: '<rect x="6" y="18" width="26" height="14" rx="4" fill="#fff"/><path d="M32 20h12M32 25h12M32 30h12" stroke="#fff" stroke-width="3"/>',
  stopwatch: '<circle cx="24" cy="27" r="15" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 27V17M24 27l7 5M19 6h10" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  overclock: '<circle cx="24" cy="26" r="15" fill="none" stroke="#fff" stroke-width="4"/><path d="M26 13l-8 14h7l-3 10 9-15h-7z" fill="#fff"/>',
  timethief: '<path d="M10 8h28M10 40h28M14 8c0 10 20 10 20 16s-20 6-20 16M34 8c0 10-20 10-20 16" stroke="#fff" stroke-width="3.5" fill="none"/><circle cx="36" cy="34" r="6" fill="#fff"/>',
  demolisher: '<rect x="8" y="26" width="16" height="14" rx="2" fill="#fff"/><rect x="26" y="30" width="14" height="10" rx="2" fill="#fff"/><path d="M30 6l8 8-12 12-8-8z" fill="#fff"/>',
  wrecking: '<circle cx="30" cy="30" r="11" fill="#fff"/><path d="M8 6l16 18" stroke="#fff" stroke-width="3.5"/><circle cx="12" cy="36" r="3" fill="#fff"/><circle cx="18" cy="42" r="2.5" fill="#fff"/>',
  shrapnel: '<rect x="16" y="16" width="16" height="16" rx="2" fill="#fff"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8M10 10l5 5M38 38l-5-5M38 10l-5 5M10 38l5-5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  cracked: '<rect x="8" y="8" width="32" height="32" rx="4" fill="#fff"/><path d="M22 8l4 10-6 6 8 6-4 10" stroke="#5A6280" stroke-width="3" fill="none"/>',
  longlife: '<circle cx="24" cy="24" r="10" fill="#fff"/><path d="M24 4a20 20 0 1 1-20 20" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M4 16v8h8" stroke="#fff" stroke-width="3.5" fill="none"/>',
  hotter: '<path d="M24 5c9 10 13 15 13 22a13 13 0 0 1-26 0c0-6 4-9 6-11 0 4 2 6 4 6-1-8 1-13 3-17z" fill="#fff"/><path d="M20 30h8M24 26v8" stroke="#FF7A2E" stroke-width="3.5" stroke-linecap="round"/>',
  voltage: '<path d="M27 4L12 27h10l-4 17 17-25H25z" fill="#fff"/><path d="M34 34h8M38 30v8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  deepfreeze: '<path d="M24 5v38M8 14l32 20M40 14L8 34" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="24" r="6" fill="#fff"/>',
  sharp: '<path d="M24 4l6 26h-12z" fill="#fff"/><rect x="14" y="30" width="20" height="5" rx="2" fill="#fff"/><rect x="21" y="35" width="6" height="9" rx="2" fill="#fff"/>',
  quickload: '<rect x="9" y="16" width="22" height="16" rx="4" fill="#fff"/><path d="M31 20h8M31 28h8" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M4 12h8M2 24h8M4 36h8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  padext: '<rect x="6" y="8" width="8" height="32" rx="4" fill="#fff"/><rect x="34" y="8" width="8" height="32" rx="4" fill="#fff"/><path d="M24 10v28M19 15l5-5 5 5M19 33l5 5 5-5" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  springs: '<path d="M10 12h28M10 36h28" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M16 16l16 4-16 4 16 4-16 4" stroke="#fff" stroke-width="3.5" fill="none" stroke-linejoin="round"/>',
  superball: '<circle cx="24" cy="18" r="11" fill="#fff"/><path d="M8 42h32" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M14 36l4-5M34 36l-4-5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  rapid: '<path d="M10 30h16l-3 8 15-16H22l3-8z" fill="#fff"/>',
  twin: '<rect x="11" y="10" width="9" height="24" rx="4" fill="#fff"/><rect x="28" y="10" width="9" height="24" rx="4" fill="#fff"/><rect x="8" y="32" width="32" height="7" rx="3" fill="#fff"/>',
  boots: '<path d="M14 10h10v16l12 4v8H12z" fill="#fff"/><path d="M6 18h6M4 25h8" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  magnet: '<path d="M12 12v12a12 12 0 0 0 24 0V12h-8v12a4 4 0 0 1-8 0V12z" fill="#fff"/><rect x="12" y="8" width="8" height="6" fill="#ffd35c"/><rect x="28" y="8" width="8" height="6" fill="#ffd35c"/>',
  siege: '<path d="M24 6l6 10h-4v12h-4V16h-4z" fill="#fff"/><rect x="10" y="30" width="28" height="12" rx="2" fill="#fff"/><path d="M14 30v-4h4v4M22 30v-4h4v4M30 30v-4h4v4" fill="#fff"/>',
  overcharge: '<circle cx="24" cy="24" r="15" fill="none" stroke="#fff" stroke-width="4"/><path d="M26 12l-8 14h7l-3 10 9-15h-7z" fill="#fff"/>',
  homing: '<circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-width="3.5"/><circle cx="24" cy="24" r="6" fill="#fff"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8" stroke="#fff" stroke-width="3.5"/>',
  glass: '<path d="M16 8h16l-2 18a6 6 0 0 1-12 0z" fill="#fff"/><path d="M24 32v8M17 41h14" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M20 12l4 6-3 4" stroke="#8A93B8" stroke-width="2" fill="none"/>',
  hotglass: '<rect x="9" y="10" width="30" height="28" rx="5" fill="none" stroke="#fff" stroke-width="4"/><path d="M17 18l14 12M31 18L17 30" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M36 4c3 4-1 5 2 9" stroke="#ffd35c" stroke-width="3" fill="none"/>',
  prism: '<path d="M24 7l15 28H9z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M2 26h12M34 22l12-5M34 27l12 0M34 32l12 5" stroke="#fff" stroke-width="3"/>',
  midas: '<circle cx="24" cy="24" r="15" fill="#fff"/><circle cx="24" cy="24" r="10" fill="none" stroke="#F5A400" stroke-width="3"/><path d="M20 20l8 8M28 20l-8 8" stroke="#F5A400" stroke-width="3"/>',
  anchor: '<circle cx="24" cy="10" r="4" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M24 14v26M16 20h16M10 28a14 12 0 0 0 28 0" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  charger: '<rect x="8" y="12" width="7" height="26" rx="3" fill="#fff"/><rect x="33" y="12" width="7" height="26" rx="3" fill="#fff"/><path d="M24 15v18M15 24h18" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  conduit: '<rect x="8" y="10" width="7" height="28" rx="3" fill="#fff"/><rect x="33" y="10" width="7" height="28" rx="3" fill="#fff"/><path d="M26 10l-7 14h7l-4 14 9-17h-7z" fill="#fff"/>',
  mitosis: '<circle cx="17" cy="24" r="10" fill="#fff"/><circle cx="31" cy="24" r="10" fill="#fff"/><path d="M24 15v18" stroke="#22C97E" stroke-width="3"/>',
  pool: '<ellipse cx="24" cy="34" rx="16" ry="6" fill="#fff"/><circle cx="18" cy="20" r="5" fill="#fff"/><circle cx="30" cy="16" r="4" fill="#fff"/><circle cx="25" cy="9" r="3" fill="#fff"/>',
  brood: '<ellipse cx="24" cy="25" rx="12" ry="15" fill="#fff"/><circle cx="20" cy="22" r="3" fill="#22C97E"/><circle cx="28" cy="27" r="3" fill="#22C97E"/><circle cx="23" cy="32" r="2.5" fill="#22C97E"/>',
  queen: '<path d="M8 34l4-20 7 9 5-13 5 13 7-9 4 20z" fill="#fff"/><rect x="8" y="36" width="32" height="5" rx="2" fill="#fff"/>',
  ember: '<path d="M24 6c8 9 12 14 12 21a12 12 0 0 1-24 0c0-5 3-8 5-10 0 4 2 6 4 6-1-7 1-12 3-17z" fill="#fff"/>',
  napalm: '<path d="M24 42c-9 0-14-6-14-12 0-8 8-10 8-20 6 4 6 9 6 12 2-2 3-5 2-8 6 4 10 10 10 16 0 6-5 12-12 12z" fill="#fff"/><circle cx="24" cy="32" r="5" fill="#FF7A2E"/>',
  wildfire: '<path d="M14 40c-5 0-8-4-8-8 0-5 5-7 5-13 4 3 4 6 4 8 3-2 3-5 2-7 4 3 6 6 6 11 0 5-4 9-9 9z" fill="#fff"/><path d="M34 40c-5 0-8-4-8-8 0-5 5-7 5-13 4 3 4 6 4 8 3-2 3-5 2-7 4 3 6 6 6 11 0 5-4 9-9 9z" fill="#fff"/><path d="M24 22c0-6 3-10 5-14" stroke="#fff" stroke-width="3" fill="none"/>',
  inferno: '<circle cx="24" cy="26" r="15" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 12c6 7 9 10 9 15a9 9 0 0 1-18 0c0-4 2-6 4-8 0 3 1 5 3 5-1-5 0-9 2-12z" fill="#fff"/>',
  static: '<path d="M13 10h22l-4 8h-14z" fill="#fff"/><path d="M26 18l-8 13h7l-4 11 11-15h-7l4-9z" fill="#fff"/>',
  tesla: '<rect x="18" y="26" width="12" height="16" rx="3" fill="#fff"/><circle cx="24" cy="16" r="8" fill="#fff"/><path d="M10 6l5 6M38 6l-5 6M6 18h6M42 18h-6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  chain: '<circle cx="10" cy="34" r="5" fill="#fff"/><circle cx="24" cy="14" r="5" fill="#fff"/><circle cx="38" cy="32" r="5" fill="#fff"/><path d="M12 30l4-6-3-1 7-6M27 18l3 6 2-1 3 6" stroke="#fff" stroke-width="3" fill="none"/>',
  hide: '<path d="M24 6l15 6v10c0 10-7 17-15 20-8-3-15-10-15-20V12z" fill="#fff"/><path d="M24 16v14M17 23h14" stroke="#F5A400" stroke-width="4"/>',
  oath: '<path d="M10 40l20-20M30 20l4-12 6 6-12 4" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="#fff"/><path d="M8 32l8 8" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  colossus: '<circle cx="24" cy="15" r="8" fill="#fff"/><path d="M8 42c0-12 7-17 16-17s16 5 16 17z" fill="#fff"/><path d="M18 14h12" stroke="#F5A400" stroke-width="3"/>',
  patch: '<rect x="8" y="8" width="32" height="32" rx="9" fill="#fff"/><path d="M24 15v18M15 24h18" stroke="#ff5a6a" stroke-width="6" stroke-linecap="round"/>',
  bulwark: '<rect x="6" y="18" width="36" height="22" rx="3" fill="#fff"/><path d="M6 18v-8h7v8M17 18v-8h7v8M28 18v-8h7v8" fill="#fff"/><path d="M6 29h36M18 18v11M30 29v11" stroke="#1FB8D6" stroke-width="2.5"/>',
  frost: '<path d="M24 5v38M7.5 14.5l33 19M7.5 33.5l33-19" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M18 8l6 5 6-5M18 40l6-5 6 5" stroke="#fff" stroke-width="3" fill="none"/>',
  permafrost: '<path d="M24 4l16 20-16 20L8 24z" fill="#fff"/><path d="M24 4v40M8 24h32" stroke="#4CC3FF" stroke-width="2.5"/>',
  icewall: '<rect x="6" y="22" width="36" height="18" rx="3" fill="#fff"/><path d="M10 22l4-12 4 12M22 22l3-15 3 15M33 22l4-10 3 10" fill="#fff"/>',
  coldsnap: '<circle cx="24" cy="24" r="16" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 12v12l8 6" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M40 6l-4 6M44 14l-6 2" stroke="#fff" stroke-width="3"/>',
  glacial: '<circle cx="24" cy="30" r="12" fill="#fff"/><path d="M24 4v10M14 8l4 7M34 8l-4 7" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M18 30h12M24 24v12" stroke="#4CC3FF" stroke-width="3"/>',
  lucky: '<circle cx="17" cy="17" r="8" fill="#fff"/><circle cx="31" cy="17" r="8" fill="#fff"/><circle cx="17" cy="31" r="8" fill="#fff"/><circle cx="31" cy="31" r="8" fill="#fff"/>',
  jackpot: '<rect x="6" y="10" width="36" height="28" rx="6" fill="#fff"/><path d="M13 18l8 12M21 18l-8 12" stroke="#4D8BFF" stroke-width="3.5" stroke-linecap="round"/><path d="M35 17h-8l-1 6c4-2 9 0 9 4s-5 6-9 3" stroke="#4D8BFF" stroke-width="3" fill="none" stroke-linecap="round"/>',
  fork: '<path d="M24 42V24M24 24L12 8M24 24l12-16" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="12" cy="8" r="4" fill="#fff"/><circle cx="36" cy="8" r="4" fill="#fff"/>',
  magnetgate: '<rect x="8" y="8" width="6" height="32" rx="3" fill="#fff"/><rect x="34" y="8" width="6" height="32" rx="3" fill="#fff"/><path d="M18 24h12M25 19l5 5-5 5" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>',
  momentum: '<path d="M8 34l12-10-12-10M22 34l12-10-12-10" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="24" r="4" fill="#fff"/>',
  tri: '<rect x="6" y="12" width="8" height="24" rx="4" fill="#fff"/><rect x="20" y="6" width="8" height="30" rx="4" fill="#fff"/><rect x="34" y="12" width="8" height="24" rx="4" fill="#fff"/><rect x="4" y="36" width="40" height="6" rx="3" fill="#fff"/>',
  echo: '<circle cx="18" cy="24" r="8" fill="#fff"/><path d="M28 14a14 14 0 0 1 0 20M34 9a20 20 0 0 1 0 30" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  bloodlust: '<path d="M24 6c7 10 12 16 12 23a12 12 0 0 1-24 0c0-7 5-13 12-23z" fill="#fff"/><path d="M19 30a5 5 0 0 0 5 5" stroke="#ff5a6a" stroke-width="3" fill="none"/>',
  coupon: '<path d="M6 14h36v7a4 4 0 0 0 0 8v7H6v-7a4 4 0 0 0 0-8z" fill="#fff"/><path d="M18 30l12-12" stroke="#7C86AE" stroke-width="3"/><circle cx="19" cy="19" r="2.5" fill="#7C86AE"/><circle cx="29" cy="29" r="2.5" fill="#7C86AE"/>',
  thunder: '<path d="M14 22a10 10 0 0 1 10-12 10 10 0 0 1 10 8 7 7 0 0 1 0 14H14a6 6 0 0 1 0-10z" fill="#fff"/><path d="M26 30l-5 8h5l-3 7" stroke="#A866FF" stroke-width="3" fill="none"/>',
  recycler: '<path d="M24 8a16 16 0 1 1-15 10" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M4 12l6 8 8-5z" fill="#fff"/>',
  overflow: '<path d="M8 20h32v18a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#fff"/><circle cx="18" cy="13" r="4" fill="#fff"/><circle cx="28" cy="10" r="4" fill="#fff"/><circle cx="35" cy="15" r="3" fill="#fff"/>',
  veteran: '<path d="M24 6l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#fff"/>',
  twinchamp: '<path d="M4 30l3-14 5 6 4-10 4 10 5-6 3 14z" fill="#fff"/><path d="M20 40l3-14 5 6 4-10 4 10 5-6 3 14z" fill="#fff" opacity=".8"/>',
  bigbang: '<path d="M24 4l4 12 12-6-6 12 12 4-12 4 6 12-12-6-4 12-4-12-12 6 6-12-12-4 12-4-6-12 12 6z" fill="#fff"/>',
  combokeep: '<path d="M8 30h20M12 22h20M16 14h20" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="30" r="5" fill="#fff"/>',
  hotstreak: '<path d="M24 5c3 8 12 12 12 22a12 12 0 0 1-24 0c0-6 4-9 6-13 1 4 3 6 5 6-1-6 0-11 1-15z" fill="#fff"/><path d="M24 26c2 3 5 4 5 8a5 5 0 0 1-10 0c0-3 3-5 5-8z" fill="#FF7A2E"/>',
  adrenaline: '<path d="M4 26h9l4-10 6 20 5-14 3 4h13" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  feverdream: '<circle cx="24" cy="24" r="7" fill="#fff"/><circle cx="24" cy="24" r="13" stroke="#fff" stroke-width="3.5" fill="none" opacity=".8"/><circle cx="24" cy="24" r="19" stroke="#fff" stroke-width="2.5" fill="none" opacity=".5"/>',
  tungsten: '<rect x="12" y="12" width="24" height="24" rx="5" fill="#fff"/><rect x="18" y="18" width="12" height="12" rx="2" fill="#7C86AE"/>',
  bankshot: '<path d="M8 40L24 12l16 28" stroke="#fff" stroke-width="5" fill="none" stroke-linejoin="round"/><circle cx="24" cy="12" r="5" fill="#fff"/>',
  firstblood: '<path d="M24 6c6 10 12 16 12 23a12 12 0 0 1-24 0c0-7 6-13 12-23z" fill="#fff"/>',
  executioner: '<path d="M10 38l22-22M28 8l12 12-8 8-12-12z" stroke="#fff" stroke-width="5" fill="#fff" stroke-linejoin="round"/>',
  giantslayer: '<path d="M24 6l5 12 13 1-10 8 4 13-12-7-12 7 4-13-10-8 13-1z" fill="#fff"/>',
  thickskin: '<path d="M24 6l15 6v10c0 10-7 17-15 20-8-3-15-10-15-20V12z" fill="#fff"/>',
  scholar: '<path d="M4 18l20-9 20 9-20 9z" fill="#fff"/><path d="M12 22v9c4 4 20 4 24 0v-9" stroke="#fff" stroke-width="4" fill="none"/>',
  topshelf: '<path d="M24 8l12 14H12z" fill="#fff"/><rect x="10" y="30" width="28" height="6" rx="3" fill="#fff"/>',
  frontline: '<rect x="6" y="30" width="36" height="6" rx="3" fill="#fff"/><path d="M24 26V8M16 16l8-8 8 8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>',
  piggybank: '<ellipse cx="24" cy="26" rx="16" ry="12" fill="#fff"/><rect x="20" y="10" width="8" height="5" rx="2" fill="#fff"/>',
  fieldexpander: '<rect x="6" y="10" width="36" height="28" rx="5" stroke="#fff" stroke-width="4" fill="none"/><circle cx="17" cy="24" r="4" fill="#fff"/><circle cx="31" cy="24" r="4" fill="#fff"/><circle cx="24" cy="17" r="3" fill="#fff"/>',
  fissioncore: '<circle cx="24" cy="24" r="7" fill="#fff"/><circle cx="10" cy="12" r="5" fill="#fff"/><circle cx="38" cy="12" r="5" fill="#fff"/><circle cx="24" cy="42" r="4" fill="#fff"/>',
  overdrive: '<path d="M8 34a16 16 0 1 1 32 0" stroke="#fff" stroke-width="5" fill="none"/><path d="M24 34l10-12" stroke="#fff" stroke-width="5" stroke-linecap="round"/>',
  r_plank: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_egg: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_banner: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_furnace: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_valve: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_lens: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_eye: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_lantern: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_fist: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_spring: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  r_jelly: '<path d="M6 36l4-20 8 8 6-14 6 14 8-8 4 20z" fill="#fff"/><rect x="6" y="38" width="36" height="5" rx="2" fill="#fff"/>',
  keenedge: '<path d="M10 38L34 6l4 4-28 32z" fill="#fff"/><path d="M8 40l6-2-4-4z" fill="#fff"/>',
  assassin: '<circle cx="24" cy="24" r="14" stroke="#fff" stroke-width="4" fill="none"/><circle cx="24" cy="24" r="4" fill="#fff"/><path d="M24 4v10M24 34v10M4 24h10M34 24h10" stroke="#fff" stroke-width="4"/>',
  luckyseven: '<path d="M12 10h24l-12 30" stroke="#fff" stroke-width="7" fill="none" stroke-linejoin="round" stroke-linecap="round"/>',
  laststand: '<path d="M24 6l15 6v10c0 10-7 17-15 20-8-3-15-10-15-20V12z" fill="#fff"/><path d="M26 13l-7 12h6l-3 10 9-14h-6z" fill="#F2557A"/>',
  secondwind: '<path d="M24 38s-13-8-16-16c-2-6 2-12 8-12 3 0 6 2 8 5 2-3 5-5 8-5 6 0 10 6 8 12-3 8-16 16-16 16z" fill="#fff"/><path d="M38 4v8M34 8h8" stroke="#fff" stroke-width="3"/>',
  thorns: '<path d="M4 40h40L38 28l-4 6-4-14-4 12-4-18-4 18-4-12-4 14-4-6z" fill="#fff"/>',
  r_split: '<path d="M24 42V26M24 26L12 10M24 26l12-16" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="12" cy="9" r="5" fill="#fff"/><circle cx="36" cy="9" r="5" fill="#fff"/>',
  r_trident: '<path d="M24 44V12M12 22V8M36 22V8M12 22c0 6 24 6 24 0" stroke="#fff" stroke-width="4.5" stroke-linecap="round" fill="none"/><path d="M24 4l-4 8h8zM12 4l-3 6h6zM36 4l-3 6h6z" fill="#fff"/>',
  r_mirror: '<path d="M24 6v36" stroke="#fff" stroke-width="3" stroke-dasharray="4 4"/><circle cx="12" cy="24" r="7" fill="#fff"/><circle cx="36" cy="24" r="7" fill="#fff" opacity=".7"/>',
  r_prism: '<path d="M24 40V24M24 24L10 8M24 24l14-16M24 24V6" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="26" r="5" fill="#fff"/>',
  r_brood: '<circle cx="20" cy="24" r="11" fill="#fff"/><circle cx="36" cy="32" r="5" fill="#fff"/><circle cx="34" cy="14" r="4" fill="#fff"/>',
  r_fire: '<path d="M24 5c8 9 12 14 12 21a12 12 0 0 1-24 0c0-5 3-8 5-10 0 4 2 6 4 6-1-7 1-12 3-17z" fill="#fff"/>',
  r_frost: '<path d="M24 5v38M7.5 14.5l33 19M7.5 33.5l33-19" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  r_storm: '<path d="M27 4l-12 22h9l-5 18 15-25h-9l5-15z" fill="#fff"/>',
  r_growth: '<path d="M24 42V20" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M24 22c-10 0-14-8-14-14 8 0 14 4 14 14zM24 28c8 0 12-6 12-12-7 0-12 4-12 12z" fill="#fff"/>',
  r_forge: '<path d="M8 22h32l-4 8H12zM14 30h20v10H14z" fill="#fff"/><path d="M18 18c0-6 3-9 6-12 3 3 6 6 6 12" stroke="#fff" stroke-width="3" fill="none"/>',
  r_ward: '<path d="M24 5l15 6v10c0 10-7 17-15 21-8-4-15-11-15-21V11z" fill="#fff"/>',
  r_haste: '<path d="M6 34l14-10L6 14M22 34l14-10-14-10" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  r_gold: '<circle cx="24" cy="24" r="15" fill="#fff"/><text x="24" y="31" font-size="20" text-anchor="middle" fill="#7C86AE" font-family="Lilita,sans-serif">$</text>',
  r_echo: '<path d="M10 24h10M24 10v28" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M30 14a12 12 0 0 1 0 20M36 9a19 19 0 0 1 0 30" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  a_banner: '<path d="M14 42V6" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M16 8h22l-6 8 6 8H16z" fill="#fff"/>',
  a_meteor: '<circle cx="30" cy="30" r="11" fill="#fff"/><path d="M6 6l16 16M12 4l14 14M4 12l14 14" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
  a_timestop: '<circle cx="24" cy="26" r="16" fill="none" stroke="#fff" stroke-width="4"/><path d="M24 16v10" stroke="#fff" stroke-width="4" stroke-linecap="round"/><rect x="19" y="3" width="10" height="5" rx="2" fill="#fff"/><path d="M18 34h4v-6M26 34h4v-6" stroke="#fff" stroke-width="3"/>',
  a_overdrive: '<path d="M8 36a18 18 0 1 1 32 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M24 30l10-12" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="30" r="4" fill="#fff"/>',
  a_blackhole: '<circle cx="24" cy="24" r="8" fill="#fff"/><path d="M24 6a18 18 0 0 1 18 18M42 24a18 18 0 0 1-18 18M24 42A18 18 0 0 1 6 24M6 24A18 18 0 0 1 24 6" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="10 8"/>',
  a_runesurge: '<circle cx="24" cy="24" r="16" fill="none" stroke="#fff" stroke-width="3.5" stroke-dasharray="6 5"/><path d="M27 8l-10 18h8l-4 14 12-20h-8l4-12z" fill="#fff"/>',
  a_barrage: '<circle cx="14" cy="30" r="8" fill="#fff"/><circle cx="34" cy="30" r="8" fill="#fff"/><path d="M14 22l4-10M34 22l-4-10" stroke="#fff" stroke-width="3"/><circle cx="24" cy="12" r="4" fill="#fff"/>',
  a_twin: '<rect x="8" y="14" width="10" height="22" rx="4" fill="#fff"/><rect x="30" y="14" width="10" height="22" rx="4" fill="#fff" opacity=".7"/><path d="M24 8v34" stroke="#fff" stroke-width="2" stroke-dasharray="3 4"/>',
  a_repair: '<rect x="10" y="18" width="28" height="16" rx="6" fill="#fff"/><path d="M6 14h12M30 14h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M24 22v8M20 26h8" stroke="#2EC9E6" stroke-width="3"/>',
  a_goldrush: '<circle cx="18" cy="28" r="10" fill="#fff"/><circle cx="30" cy="20" r="10" fill="#fff" opacity=".8"/><path d="M38 6v8M34 10h8" stroke="#fff" stroke-width="3"/>',
  hex: '<circle cx="24" cy="22" r="13" fill="#fff"/><circle cx="19" cy="21" r="3" fill="#2E0A5C"/><circle cx="29" cy="21" r="3" fill="#2E0A5C"/><path d="M17 36h14v6H17z" fill="#fff"/>',
  bounty: '<circle cx="24" cy="20" r="10" fill="#fff"/><path d="M14 36l10-6 10 6" stroke="#fff" stroke-width="4" fill="none"/><path d="M20 20h8M24 16v8" stroke="#22C97E" stroke-width="3"/>',
  mirrorshot: '<path d="M24 6v36" stroke="#fff" stroke-width="3" stroke-dasharray="4 4"/><path d="M20 38L8 10M28 38l12-28" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  staticrounds: '<circle cx="24" cy="24" r="14" fill="#fff"/><path d="M26 12l-8 13h6l-3 11 9-14h-6z" fill="#A866FF"/>',
  wardshells: '<circle cx="24" cy="26" r="10" fill="#fff"/><path d="M24 4l14 5v8c0 8-6 14-14 17" stroke="#fff" stroke-width="3" fill="none"/>',
  echostrike: '<rect x="8" y="8" width="14" height="32" rx="3" fill="#fff"/><path d="M28 14a12 12 0 0 1 0 20M34 9a19 19 0 0 1 0 30" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  rubbersoldiers: '<circle cx="24" cy="30" r="10" fill="#fff"/><path d="M10 18c4-8 10-12 14-12s10 4 14 12" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>',
  pinball: '<circle cx="24" cy="24" r="9" fill="#fff"/><path d="M6 40l8-8M42 40l-8-8M6 8l8 8M42 8l-8 8" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  ricochet: '<path d="M6 40L24 8l18 32" stroke="#fff" stroke-width="4" fill="none" stroke-linejoin="round"/><circle cx="24" cy="8" r="5" fill="#fff"/><path d="M38 4v40" stroke="#fff" stroke-width="3" stroke-dasharray="4 4"/>',
  sparkwall: '<rect x="4" y="6" width="8" height="36" rx="3" fill="#fff"/><path d="M28 8l-10 16h8l-4 16 14-20h-8l4-12z" fill="#fff"/>',
  firewall: '<rect x="4" y="6" width="8" height="36" rx="3" fill="#fff"/><path d="M30 6c7 8 10 12 10 18a10 10 0 0 1-20 0c0-4 2-7 4-9 0 3 2 5 3 5-1-6 1-10 3-14z" fill="#fff"/>',
  rubber: '<rect x="4" y="6" width="8" height="36" rx="3" fill="#fff"/><path d="M40 10c-14 0-22 6-22 14s8 14 22 14" stroke="#fff" stroke-width="4" fill="none"/><path d="M28 20v8M24 24h8" stroke="#fff" stroke-width="3"/>',
  heavy: '<circle cx="24" cy="28" r="14" fill="#fff"/><path d="M18 10h12l-2 6h-8z" fill="#fff"/>',
  berserk: '<path d="M14 8h20l-3 30a7 7 0 0 1-14 0z" fill="#fff"/><path d="M20 20l8 6-8 6" stroke="#FF5A6A" stroke-width="3" fill="none"/>',
  spring: '<path d="M10 40h28M14 34c20-2 20-6 0-8s-20-6 0-8 20-6 0-8" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  pact: '<circle cx="14" cy="18" r="6" fill="#fff"/><circle cx="34" cy="18" r="6" fill="#fff"/><circle cx="24" cy="32" r="6" fill="#fff"/><path d="M8 42h32" stroke="#fff" stroke-width="3"/>',
  cursedcoin: '<circle cx="24" cy="24" r="16" fill="#fff"/><circle cx="19" cy="22" r="3" fill="#7A2BD0"/><circle cx="29" cy="22" r="3" fill="#7A2BD0"/><path d="M18 31h12" stroke="#7A2BD0" stroke-width="3"/>',
  bloodpact: '<path d="M24 6c8 10 12 16 12 22a12 12 0 0 1-24 0c0-6 4-12 12-22z" fill="#fff"/><path d="M24 22v12M18 28h12" stroke="#FF5A6A" stroke-width="3"/>',
  vampire: '<path d="M8 12c6 4 26 4 32 0-2 14-8 22-16 28-8-6-14-14-16-28z" fill="#fff"/><path d="M16 18l3 9 3-9M26 18l3 9 3-9" fill="#ff5a6a"/>',
};

export function itemColor(item) {
  if (item.id === 'r_split') return '#3D7BFF';
  if (['combokeep', 'hotstreak', 'adrenaline', 'feverdream'].includes(item.id)) return '#FF4FA8';   // combo / Fever
  if (['keenedge', 'assassin', 'luckyseven'].includes(item.id)) return '#E8B020';   // crits
  if (item.relic) return '#C0392B';   // boss relics
  return item.tags.length ? TAGS[item.tags[0]].color : '#7C86AE';
}

// Just the glyph, no tile (used for the rune sigils on the battlefield), in the chunky style.
export function glyphSvg(item, size = 48) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}"><g transform="translate(5 4) scale(.79)">${chunkyGlyph(G[item.id] || '', { vb: 48, w: 5, d: 2.6 })}</g></svg>`;
}

export function iconSvg(item, size = 48) {
  const c1 = itemColor(item);
  const c2 = item.tags[1] ? TAGS[item.tags[1]].color : c1;
  return tileIcon(G[item.id] || '', c1, c2, size);
}
