// Account level: every run gives XP (more for going deeper), and every level unlocks something. Cosmetics come
// mostly from here (skins.js `lvl`), plus a few small head starts. The XP needed per level grows slowly.
export const xpFor = (level) => 150 + 75 * (level - 1);   // XP from `level` to level + 1

// XP for one run: floors and bosses count most, then blocks, the best combo and Fevers
export function runXp(run, won) {
  if (!won && run.floor === 0 && run.room === 0) return 0;   // quit or lost before clearing a room: nothing (no farming)
  const floors = won ? run.floorsMax : run.floor;
  return Math.round((1 + 0.1 * (run.asc || 0)) * (40 + floors * 120 + (run.bossesBeaten || []).length * 90 + (run.totalKills || 0) * 0.15 + Math.min(150, (run.bestCombo || 0)) + (run.fevers || 0) * 15 + (won ? 250 : 0)));
}

// what each level gives (skins are looked up from skins.js by their `lvl`)
export const LEVEL_PERKS = {
  3: { coins: 10, text: '+10 coins at the start of every run' },
  6: { reroll: 1, text: 'One free shop reroll every run' },
  8: { coins: 10, text: '+10 more starting coins' },
  11: { life: 10, text: '+10 max health at the start of every run' },
  14: { coins: 15, text: '+15 more starting coins' },
  18: { life: 10, text: '+10 more max health' },
};
export function perks(level) {
  const p = { coins: 0, reroll: 0, life: 0 };
  for (const [l, v] of Object.entries(LEVEL_PERKS)) if (level >= +l) for (const k of Object.keys(p)) p[k] += v[k] || 0;
  return p;
}

// adds XP to the save; returns the levels gained (each with what it unlocked)
export function addXp(save, xp, skins) {
  save.level = save.level || 1; save.xp = (save.xp || 0) + xp;
  const gained = [];
  while (save.xp >= xpFor(save.level)) {
    save.xp -= xpFor(save.level); save.level++;
    const got = [...skins.filter((s) => s.lvl === save.level).map((s) => `${s.kind === 'trail' ? 'Trail' : 'Cannon skin'}: ${s.name}`)];
    if (LEVEL_PERKS[save.level]) got.push(LEVEL_PERKS[save.level].text);
    gained.push({ level: save.level, got });
  }
  return gained;
}
