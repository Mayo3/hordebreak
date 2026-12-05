// Game flow, meta progression (unlocks), input, HUD and screens.
import {
  W, LANE_L, LANE_R, CANNON_Y, LEAK_Y, FORT_Y, DANGER_Y, FLOORS, STEPS, ROW_H, BOSSES, CURSES, SIDE_ROOMS, floorCurses, rawFloorCurses, DMG_LABEL, ELITE_MODS, PUZZLES, REWARDS, chooseDoor, previewDoor, shopStock, doorDanger, refreshLife, healLife, lowLife, newRun, newStage, step, draftOptions, addItem, roomReward, roomCoins, rewardCoins, doorPayout, gainCoins,
  INTENTS, SIGNATURE, advanceRoom, roomDef, autoAim, shopPrice, unplacedRunes, previewStage, slotPos, SHARDS, ASCENSION, ascOn, LEVEL_UPS, levelUpOptions, takeLevelUp, recalc, serializeRun, deserializeRun, seedToStr, strToSeed, dailySeed, randomSeed, BLOCKS, forceArena, floorOf, floorMap } from './sim.js';
import { CANNONS, CANNON_BY_ID, ITEMS, ITEM_BY_ID, TAGS, RARITY, iconSvg, tagCounts, activeSets, LOCKED_AT_START, UNLOCK_HINT, SYNERGIES, SYN_BY_ID, activeSynergies, COMBOS, ITEM_NEEDS, ELEMENT_OF, lifeChange } from './items.js';
import { addCrit, addCallout, setCannonSkin, setTrail, draw, FX, VIEW, THEMES, drawPreview, QUALITY, warmTheme, showBanner, clearBanner, drawBanner, prewarm, blockColors } from './render.js';
import { initAudio, sfx, setMuted, setVolumes, music, setSoundFloor } from './audio.js';
import { loadAssets, art } from './assets.js';
import { initMonetize, ownsFull, ownsCosmetics, buy, restore, rewardedAd, priceOf, onOwnedChange } from './monetize.js';
import { track } from './analytics.js';
import { CONFIG } from './config.js';
import { CANNON_SKINS, TRAILS, skinOpen, skinHint, LEVEL_SKINS } from './skins.js';
import { runXp, addXp, perks, xpFor } from './levels.js';
import { chunkySvg, tileIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const stageEl = $('stage'), canvas = $('game'), ctx = canvas.getContext('2d');

// ---------- save / meta ----------
const SAVE_KEY = 'hordebreak.v2'; // old name kept so existing saves still load
const DEFAULT_SAVE = { synergies: [], bestScore: 0, daily: null, bosses: 0, best: 0, runs: 0, wins: 0, losses: 0, kills: 0, shopBuys: 0, seen: [], unlocked: [], floorsUnlocked: 3, muted: false, current: null };
const save = (() => {
  try { return Object.assign({}, DEFAULT_SAVE, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch { return { ...DEFAULT_SAVE }; }
})();
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };
const markSeen = (ids) => { let ch = false; for (const id of ids) if (!save.seen.includes(id)) { save.seen.push(id); ch = true; } if (ch) persist(); };
const isUnlocked = (id) => !LOCKED_AT_START.includes(id) || save.unlocked.includes(id);
// volumes (0-100); an old "sound off" save starts with both at 0
if (save.musicVol === undefined) { save.musicVol = save.muted ? 0 : 100; save.sfxVol = save.muted ? 0 : 100; }
save.muted = false;
setMuted(false);
setVolumes(save.musicVol / 100, save.sfxVol / 100);

// ---------- layout ----------
let scale = 1;
// The room is 540 x 960. Screens taller than 9:16 (most phones) get a taller stage instead of empty
// bars: the extra height becomes a band above and below the room, where the HUD sits on animated
// scenery (see VIEW / drawBands in render.js).
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const stageH = Math.round(Math.max(960, Math.min(1240, W * vh / vw)));
  const extra = stageH - 960;
  VIEW.top = Math.round(extra * 0.35); VIEW.bot = extra - VIEW.top;
  stageEl.style.height = stageH + 'px';
  stageEl.style.setProperty('--band-top', VIEW.top + 'px');
  stageEl.style.setProperty('--band-bot', VIEW.bot + 'px');
  scale = Math.min(vw / W, vh / stageH);
  stageEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
  // the HUD is drawn in stage units, so on a phone it shrinks with the stage: grow it back (1 on tablets)
  const hudK = Math.min(1.85, Math.max(1, 1.25 / scale));
  stageEl.style.setProperty('--hud', hudK.toFixed(3));
  document.body.classList.toggle('compact-hud', hudK > 1.25);   // big HUD on phones: shorter labels so the top row fits
  // menus too: on a phone every screen is laid out smaller and magnified, so cards and buttons are bigger
  stageEl.style.setProperty('--ui', Math.min(1.45, Math.max(1, 1.0 / scale)).toFixed(3));
  // low quality renders at a lower resolution (the biggest win on tablets)
  const k = Math.min(QUALITY.low ? 1.25 : 2.5, scale * (window.devicePixelRatio || 1)) * (QUALITY.res || 1);
  canvas.width = Math.round(W * k); canvas.height = Math.round(stageH * k);
  QUALITY.k = k;
  ctx.setTransform(k, 0, 0, k, 0, 0);
}
window.addEventListener('resize', layout);
layout();

for (const el of document.querySelectorAll('#pauseBtn svg, svg.key-ico, .ms-key svg')) {
  const keep = ['class', 'width', 'height'].filter((a) => el.hasAttribute(a)).map((a) => `${a}="${el.getAttribute(a)}"`).join(' ');
  el.outerHTML = chunkySvg(el.innerHTML, 24, keep, { w: 2.4, d: 1.2 });
}

// ---------- state ----------
let mode = 'title';      // title | map | play | draft | shop | over | paused | codex | seed
let run = null, st = null, fx = new FX();
let timeScale = 1, slowT = 0, endTimer = 0, loseSlowDone = false;
let hintShown = false;
const input = { aimX: W / 2, firing: false, surge: false };

// ---------- input ----------
let drag = null;
stageEl.addEventListener('pointerdown', (e) => {
  initAudio();
  if (mode !== 'play' || e.target.closest('button')) return;
  const p = toLocal(e);
  // the cannon stays in the middle: hold anywhere to aim at your finger and fire
  drag = { id: e.pointerId, t0: performance.now(), x0: p.x, y0: p.y, moved: 0 };
  aimAt(p);
  input.firing = false;
  if (st) st.aiming = true;
  try { stageEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  hideHint();
});
stageEl.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = toLocal(e);
  drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.x0, p.y - drag.y0));
  aimAt(p);
});
function aimAt(p) {
  const cx = st ? st.cannon.x : W / 2;
  input.angle = Math.max(-1.48, Math.min(1.48, Math.atan2(p.x - cx, Math.max(4, CANNON_Y - p.y))));
}
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  // puzzles: release to fire one aimed shot, but not during the intro and not on a quick accidental tap
  const held = performance.now() - drag.t0;
  if (st && st.puzzle && mode === 'play' && st.t > 1.6 && (held > 180 || drag.moved > 14)) input.shoot = true;
  drag = null; input.firing = false;
  if (st) st.aiming = false;
};
stageEl.addEventListener('pointerup', endDrag);
stageEl.addEventListener('pointercancel', endDrag);
function toLocal(e) { const r = stageEl.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale - VIEW.top }; }
let hintTimer = 0;
function hideHint() {
  if (!hintShown) return;
  const el = $('hint');
  if (!el.classList.contains('hidden') && !save.aimHint) { save.aimHint = true; persist(); }   // seen it: never again
  el.classList.add('hidden'); hintShown = false; clearTimeout(hintTimer);
}

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') { if (e.code === 'Enter') $('seedGo').click(); return; }
  initAudio();
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'paused') resume(); }
  if ((e.code === 'Space' || e.code === 'Enter') && mode === 'intro') $('introScreen').click();
  if (e.code === 'KeyE' || e.code === 'ShiftLeft') input.surge = true;
  if (e.code === 'Space' && st && st.puzzle && mode === 'play') input.shoot = true;
  if (mode === 'play' && (e.code === 'Space' || e.code.startsWith('Arrow'))) hideHint();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); if (mode === 'play') pause(); });
$('surgeBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); initAudio(); input.surge = true; });
document.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) sfx.click(); });

// ---------- screens ----------
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id);
  // a menu screen is slightly see-through: a room banner still fading out would show through it
  if (id) clearBanner();
}
function hud(on) { $('hud').classList.toggle('hidden', !on); $('bottomHud').classList.toggle('hidden', !on); $('statsHud').classList.toggle('hidden', !on); if (on) renderStats(true); }

function titleScreen() {
  mode = 'title';
  music.play('title');
  $('frame').style.background = '';
  hud(false);
  $('continueBtn').style.display = save.current ? '' : 'none';
  $('unlockBtn').style.display = ownsFull() ? 'none' : '';
  const lv = save.level || 1;
  $('titleLvl').innerHTML = `<b>LEVEL ${lv}</b><div class="xp-bar"><i style="width:${Math.min(100, ((save.xp || 0) / xpFor(lv)) * 100).toFixed(1)}%"></i></div>`;
  show('titleScreen');
}

const syncFx = () => {
  QUALITY.low = save.lowFx;
  document.body.classList.toggle('lowfx', !!QUALITY.low);
  for (const id of ['fxBtn', 'fxBtn2']) { const b = $(id); if (b) b.textContent = 'EFFECTS: ' + (QUALITY.low ? 'LOW' : 'HIGH'); }
  layout();
};
for (const id of ['fxBtn', 'fxBtn2']) { const b = $(id); if (b) b.onclick = () => { save.lowFx = !save.lowFx; persist(); syncFx(); }; }
// every device starts on LOW (the player can turn effects up)
if (save.lowFx === undefined) save.lowFx = true;
syncFx();
// volume sliders: the same pair on the title and pause screens
const syncSound = () => {
  for (const [cls, v] of [['music', save.musicVol], ['sfx', save.sfxVol]]) {
    for (const el of document.querySelectorAll('.vol-' + cls)) { el.value = v; el.style.setProperty('--v', v + '%'); }
    for (const el of document.querySelectorAll('.vol-' + cls + '-n')) el.textContent = v;
  }
};
for (const cls of ['music', 'sfx']) for (const el of document.querySelectorAll('.vol-' + cls)) {
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); initAudio(); });
  el.addEventListener('input', () => {
    save[cls + 'Vol'] = +el.value;
    setVolumes(save.musicVol / 100, save.sfxVol / 100);
    syncSound();
  });
  el.addEventListener('change', () => { persist(); if (cls === 'sfx') sfx.click(); });
}
syncSound();

// ---------- stats ----------
function statsScreen() {
  mode = 'codex';
  const unlocked = ITEMS.filter((i) => isUnlocked(i.id)).length;
  const today = save.daily && save.daily.date === new Date().toISOString().slice(0, 10) ? save.daily.score.toLocaleString() : '-';
  const tile = (label, value, wide) => `<div${wide ? ' class="wide"' : ''}><small>${label}</small><b>${value}</b></div>`;
  $('statsGrid').innerHTML = [
    tile('Best score', (save.bestScore || 0).toLocaleString(), true),
    tile('Deepest floor', save.best || 0),
    tile("Today's daily", today),
    tile('Runs', save.runs || 0),
    tile('Wins', save.wins || 0),
    tile('Losses', save.losses || 0),
    tile('Bosses beaten', save.bosses || 0),
    tile('Blocks destroyed', (save.kills || 0).toLocaleString()),
    tile('Items bought', save.shopBuys || 0),
    tile('Floors unlocked', `${save.floorsUnlocked}/${FLOORS.length}`),
    tile('Items unlocked', `${unlocked}/${ITEMS.length}`),
    tile('Synergies found', `${(save.synergies || []).length}/${SYNERGIES.length}`),
    tile('Items discovered', `${(save.seen || []).length}/${ITEMS.length}`),
  ].join('');
  show('statsScreen');
}
$('statsBtn').onclick = statsScreen;
$('statsBack').onclick = () => titleScreen();

$('playBtn').onclick = () => startRun('normal');
$('dailyBtn').onclick = () => startRun('daily', dailySeed());
$('seedBtn').onclick = () => { mode = 'seed'; show('seedScreen'); setTimeout(() => $('seedInput').focus(), 300); };
$('seedBack').onclick = () => { mode = 'codex'; show('settingsScreen'); };
$('seedGo').onclick = () => { const v = $('seedInput').value.trim(); if (v) startRun('seeded', strToSeed(v)); };
$('continueBtn').onclick = () => {
  if (!save.current) return;
  try { run = deserializeRun(save.current); refreshLife(run, false); } catch { save.current = null; persist(); return titleScreen(); }
  initAudio(); renderStrip(); openMap();
};
$('againBtn').onclick = () => startRun(run && run.kind !== 'normal' ? run.kind : 'normal', run && run.kind === 'seeded' ? run.seed : run && run.kind === 'daily' ? dailySeed() : undefined);
$('menuBtn').onclick = () => titleScreen();
$('codexBtn').onclick = () => openCodex();
// how to play: everything explained in one place, opened from the title screen or the pause menu
let helpFrom = 'title';
function openHelp(from) {
  helpFrom = from; mode = from === 'pause' ? 'paused' : 'codex';
  const blocks = Object.entries(BLOCKS).filter(([, b]) => b.tip).map(([k, b]) => `<div class="blk"><i style="background:${blockColors(k)[0]}"></i><span><b>${b.name}</b> (from floor ${b.floor + 1}): ${b.tip}</span></div>`).join('');
  $('helpBody').innerHTML = `
    <h3>The basics</h3>
    <p>Drag anywhere to aim. The cannon fires by itself, all the time. Break every block in the room to clear it.</p>
    <p>The blocks slowly creep down. A block that reaches the <b>red dashed line</b> hurts you by the <b>number on it</b>, so it pays to chip at a block even if you can't finish it. You start with 100 health and it has to last the whole run; when it runs out, the run is over. Max health only goes up through a Vital Core from the shop or an item.</p>
    <p>Some things shoot back. <b>Turrets</b> fire at your cannon, and from the third room on the ceiling drops shards at it now and then (a flash shows where). Hit a shot with a ball to pop it, or it takes a bite out of your health.</p>
    <p>New rows of blocks slide in from the top as the field moves down. The chip next to your health shows how many blocks and rows are left. Break every block on screen before the next row arrives for a <b>FIELD CLEAR</b> coin bonus.</p>
    <h3>Bouncing and splitting</h3>
    <ul>
      <li>The side walls and the ceiling swallow balls. Only the <b>pads</b> bounce them, and every pad bounce splits a ball in two.</li>
      <li>Wall pads and the top pad patrol back and forth, so time your shots. A <b>gold pad</b> splits a ball into three.</li>
      <li><b>Bounce bars</b> low on the field catch falling balls: balls fly up through them and bounce off their tops.</li>
      <li>Balls that fall back to the cannon are lost, and every ball fades after a few seconds.</li>
    </ul>
    <h3>Blocks</h3>
    <p>Blocks come in different shapes. Squares bounce balls straight back, circles deflect them smoothly, and diamonds and triangles throw them off to the side.</p>
    <p><b>Elements:</b> fire does double damage to <b>Ice</b> blocks (burning balls, burns and fire explosions), and ice does double damage to <b>Magma</b> blocks (frosty balls and chill bursts).</p>
    <p><b>Damage:</b> every ball hit does 1 damage to start with. Items change that: some add damage, and a few trade damage away (Hair Trigger, Scattergun, Overcharge...). A hit can then do less than 1, such as 0.7, and the number on a block is rounded up: 13 takes a hit and shows 13 still (it is really 12.3). The hit counted; the number catches up on the next one.</p>
    ${blocks}
    <h3>Bosses</h3>
    <p>The last room of every floor is a boss. Hitting its body does nothing: break its <b>numbered parts</b> (plates, towers, fists, valves...) and each one takes a chunk off its health bar. Broken parts grow back, so keep breaking them. Above the field it shows its <b>next move</b> and a countdown: summoning a row, slamming the blocks down, guarding (its parts take less damage), healing, fortifying its blocks or shuffling them. At two thirds and one third of its health it changes form and builds new defences.</p>
    <h3>Your cannon</h3>
    <p>Every run starts with a choice of cannon. The <b>Standard Cannon</b> is balanced; the others trade one strength for a weakness: the <b>Gatling</b> fires fast but weak, the <b>Shotgun</b> fires a fan of 3, the <b>Sniper</b> hits hard but slowly, and the <b>Splitter</b> multiplies on every pad. You unlock them by getting further.</p>
    <h3>The run</h3>
    <ul>
      <li>Between rooms you choose a door, and each door shows its reward. Fights give coins or a key. Elite rooms are tougher and always drop a key, and so does every boss.</li>
      <li>Halfway through each floor you pick a <b>shop</b> (items cost coins and a key; repairs) or a <b>treasure room</b> (choose 1 of 3 items).</li>
      <li>Every floor has a <b>signature</b>: one kind of block shows up much more often (fire, ice, storm, iron, living). The floor card tells you which.</li>
      <li><b>Locked vaults</b> need a key and hold better items. Locked chests on the field open when a ball hits them while you carry a key.</li>
      <li>Beating a boss gives an item and restores 20% health.</li>
      <li><b>Combo:</b> hits less than about a second apart chain together (the ×N counter). Every hit in a chain fills the <b>Fever</b> bar under it; when it is full you get 5 s of Fever: double damage, double coin blocks, and balls smash through what they break. Chains of 25, 50 and 100 pay bonus coins. One ball breaking 4 blocks in one flight is a Trick Shot.</li>
      <li><b>Level-ups:</b> broken blocks fill the bar at the bottom of the field. When it is full the room pauses and you pick 1 of 3 upgrades for the rest of the run.</li>
      <li><b>Crits:</b> any hit can crit for big damage (the gold numbers). Some items raise the chance or the damage.</li>
      <li><b>Ball evolutions:</b> two exact items fuse into a new kind of ball with its own look and power. The codex lists them; undiscovered ones show as ???.</li>
      <li><b>The floor map:</b> the icons under the room numbers show what lies ahead: shops, treasure rooms, vaults (need a key) and elites.</li>
      <li><b>Ascension:</b> win a run to unlock Ascension 1, a harder mode picked before the run. Each win unlocks the next level, up to 10, and higher levels give more XP.</li>
    </ul>
    <h3>Items</h3>
    <p>Your power comes from items. They raise fire rate or damage, add balls and splits, or give your shots fire, ice, lightning or poison, and they stack for the rest of the run.</p>
    <p>Many items cost you something, like a slower fire rate, a wobbly aim or faster blocks. A few exact combinations of items unlock a named <b>synergy</b>, and the god synergies among them can break the game wide open. An item card tells you when picking it would complete one.</p>
    <h3>Score</h3>
    <p>Every run ends with a score: floors and bosses count most, then blocks broken, synergies, and health left if you win. Your best score and today's best daily score show on the title screen.</p>`;
  show('helpScreen');
  $('helpBody').scrollTop = 0;
}
$('helpBtn').onclick = () => openHelp('title');
$('helpBtn2').onclick = () => openHelp('pause');
$('helpBack').onclick = () => { if (helpFrom === 'pause') { mode = 'paused'; show('pauseScreen'); } else { mode = 'codex'; show('settingsScreen'); } };
$('codexBack').onclick = () => titleScreen();
$('pauseBtn').onclick = () => pause();
// Rooms run at BASE_SPEED (a brisker pace than real time); the 2x button doubles it. Kept between rooms and runs.
const BASE_SPEED = 1.4;
let gameSpeed = save.speed === 2 ? 2 : 1;
const showSpeed = () => { $('speedBtn').textContent = gameSpeed + '×'; $('speedBtn').classList.toggle('on', gameSpeed === 2); };
$('speedBtn').onclick = () => { gameSpeed = gameSpeed === 2 ? 1 : 2; save.speed = gameSpeed; persist(); showSpeed(); };
showSpeed();
$('resumeBtn').onclick = () => resume();
$('quitBtn').onclick = () => endRun(false, true);
$('goBtn').style.display = 'none';
$('boardBtn').style.display = 'none';
$('boardDone').onclick = () => { const next = boardNext; boardNext = null; saveCurrent(); (next || openMap)(); };

// ---------- rune board editor ----------
let boardNext = null, boardSel = null; // boardSel: { from: 'slot' | 'tray', i, id }
function openBoard(next, highlightId) {
  mode = 'board';
  hud(false);
  boardNext = next;
  boardSel = null;
  if (highlightId) {
    const k = run.board.lastIndexOf(highlightId);
    if (k >= 0) boardSel = { from: 'slot', i: k, id: highlightId };
  }
  renderBoard();
  show('boardScreen');
}
function runeInfo(id) {
  const it = ITEM_BY_ID[id];
  return `${it.name}<small>${it.desc}</small>`;
}
function renderBoard() {
  const grid = $('boardGrid');
  grid.innerHTML = '';
  const pv = previewDoor(run, (run.doors || [])[selDoor]) || previewStage(run);
  drawPreview($('boardPreview'), pv);
  const nextDef = pv ? pv.def : null;
  $('boardHint').textContent = nextDef ? `Showing: ${nextDef.type === 'boss' ? nextDef.name : pv.puzzle ? pv.puzzle.name : nextDef.type === 'elite' ? 'Elite' : 'Battle'} (the selected door). Tap a rune, then a slot.` : 'Tap a rune, then tap a slot.';
  const k = 252 / 540;
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3), col = i % 3, id = run.board[i];
    const b = document.createElement('button');
    const [sx, sy] = slotPos(i);
    b.style.left = sx * k + 'px'; b.style.top = sy * k + 'px';
    if (!id && pv && pv.hexSlots.includes(i)) b.classList.add('hexwarn');
    b.className += ' slot' + (id ? '' : ' empty') + (boardSel && boardSel.from === 'slot' && boardSel.i === i ? ' sel' : '') + (boardSel && !(boardSel.from === 'slot' && boardSel.i === i) ? ' target' : '');
    b.innerHTML = '';
    if (id) b.classList.add('filled');
    b.title = id ? ITEM_BY_ID[id].name : 'Empty slot';
    b.onclick = () => tapSlot(i);
    grid.appendChild(b);
  }
  const tray = $('boardTray');
  const left = unplacedRunes(run);
  tray.innerHTML = left.length ? '' : '<span class="none">All runes are on the board.</span>';
  left.forEach((id, k) => {
    const b = document.createElement('button');
    b.className = boardSel && boardSel.from === 'tray' && boardSel.i === k ? 'sel' : '';
    b.innerHTML = iconSvg(ITEM_BY_ID[id], 46);
    b.onclick = () => { boardSel = boardSel && boardSel.from === 'tray' && boardSel.i === k ? null : { from: 'tray', i: k, id }; renderBoard(); };
    tray.appendChild(b);
  });
  $('boardInfo').innerHTML = boardSel ? runeInfo(boardSel.id) + (boardSel.from === 'slot' ? '<small>Tap another slot to move or swap it. Tap it again to take it off the board.</small>' : '<small>Tap a slot to place it.</small>') : 'Tap a rune to see what it does.';
}
function tapSlot(i) {
  const id = run.board[i];
  if (!boardSel) { if (id) boardSel = { from: 'slot', i, id }; renderBoard(); return; }
  if (boardSel.from === 'slot') {
    if (boardSel.i === i) run.board[i] = null;                       // take it off
    else { const t = run.board[i]; run.board[i] = run.board[boardSel.i]; run.board[boardSel.i] = t; }
  } else {
    run.board[i] = boardSel.id;                                      // replaced rune goes back to the tray automatically
  }
  sfx.click();
  boardSel = null;
  renderBoard();
}
$('mapMenuBtn').onclick = () => { saveCurrent(); titleScreen(); };

function startRun(kind, seed) {
  initAudio();
  demo = null;   // the title screen's demo game is dropped
  const fixed = kind !== 'normal';
  // Seeded and daily runs use every item and floor so a seed means the same thing for everyone.
  run = newRun(seed !== undefined ? seed : randomSeed(), {
    floorsMax: fixed ? FLOORS.length : save.floorsUnlocked,
    pool: fixed ? ITEMS.map((i) => i.id) : ITEMS.filter((i) => isUnlocked(i.id)).map((i) => i.id),
    custom: kind === 'seeded', daily: kind === 'daily',
    bossSeen: fixed ? null : save.bossSeen,   // normal runs meet the bosses you have seen least
  });
  run.kind = kind;
  run.newUnlocks = [];
  run.champOk = kind === 'normal' && (save.wins || 0) > 0;   // Champion bosses after your first win
  if (kind === 'normal') {   // account level head starts (levels.js)
    const pk = perks(save.level || 1);
    run.coins += pk.coins; run.freeRerolls = pk.reroll;
    if (pk.life) lifeChange(run, pk.life, true);
  }
  track('run_start', { kind, owned: ownsFull() });
  save.runs++; persist();
  renderStrip();
  openCannonPick();
}
// the starting cannon: shapes the whole run
function openCannonPick() {
  mode = 'draft'; draftKind = 'cannon';
  hud(false);
  $('draftTitle').textContent = 'CHOOSE YOUR CANNON';
  $('draftKicker').textContent = 'START OF THE RUN';
  $('draftKicker').className = 'screen-kicker';
  $('draftSets').innerHTML = '';
  // Ascension: from the first win on, pick how hard (sim.js ASCENSION)
  if (run.kind === 'normal' && (save.ascUnlocked || 0) > 0) {
    run.asc = Math.min(save.ascUnlocked, save.ascLast || 0);
    const paint = () => {
      const n = run.asc;
      $('draftSets').className = 'asc-pick';
      $('draftSets').innerHTML = `<div class="asc-row"><button id="ascDown">◀</button><b>${n ? 'ASCENSION ' + n : 'NORMAL'}</b><button id="ascUp">▶</button></div>`
        + `<div class="asc-rules">${n ? ASCENSION.slice(0, n).map((r, i) => `<span${i === n - 1 ? ' class="new"' : ''}>${i + 1}. ${r}</span>`).join('') : 'Win at a level to unlock the next one (up to 10). Higher levels give more XP.'}</div>`;
      $('ascDown').onclick = () => { run.asc = Math.max(0, run.asc - 1); save.ascLast = run.asc; persist(); paint(); };
      $('ascUp').onclick = () => { run.asc = Math.min(save.ascUnlocked, run.asc + 1); save.ascLast = run.asc; persist(); paint(); };
    };
    paint();
  }
  const box = $('cards');
  box.innerHTML = '';
  CANNONS.forEach((c, i) => {
    const open = !c.unlock || c.unlock(save) || run.kind !== 'normal';
    const b = document.createElement('button');
    b.className = 'card' + (open ? '' : ' locked');
    b.innerHTML = `<span class="ic cannon-ic">${cannonIcon(c.id)}</span><span class="body"><div class="nm">${c.name}</div><div class="ds">${open ? c.desc : '🔒 ' + c.hint}</div>${open && c.cons ? `<div class="cons">▼ ${c.cons}</div>` : ''}</span>`;
    b.style.animationDelay = (0.1 + i * 0.08) + 's';
    b.onclick = () => {
      if (!open) { restartAnim(b, 'shake'); return; }
      run.cannon = c.id; recalc(run);
      if (ascOn(run, 6)) lifeChange(run, -20);
      saveCurrent();
      sfx.pick(); openMap();
    };
    box.appendChild(b);
    requestAnimationFrame(() => b.classList.add('in'));
  });
  $('draftBack').style.display = '';
  show('draftScreen');
}
// back out of the cannon choice: the run never started (it doesn't count, and an earlier saved run is kept)
$('draftBack').onclick = () => {
  if (draftKind !== 'cannon') return;
  save.runs = Math.max(0, save.runs - 1); persist();
  run = null;
  titleScreen();
};
function cannonIcon(id) {
  const pic = art('cannon/icon-' + id);   // rendered from the real cannon model (tools/blender/extras.py)
  if (pic) return `<img src="${pic.src}" width="76" height="76" alt="" style="margin:-6px">`;
  const barrels = id === 'shotgun' ? 3 : id === 'gatling' ? 2 : 1, wide = id === 'sniper' ? 14 : 10, col = { standard: '#35E0B8', gatling: '#FFC83D', shotgun: '#FF8A3A', sniper: '#7FD8FF', splitter: '#A88BFF' }[id];
  let tubes = '';
  for (let k = 0; k < barrels; k++) { const x = 24 + (k - (barrels - 1) / 2) * 11; tubes += `<rect x="${x - wide / 2}" y="${id === 'sniper' ? 4 : 9}" width="${wide}" height="${id === 'sniper' ? 26 : 20}" rx="4" fill="${col}" stroke="#1D2147" stroke-width="2.5"/>`; }
  return `<svg viewBox="0 0 48 48" width="64" height="64">${tubes}<circle cx="24" cy="32" r="11" fill="${col}" stroke="#1D2147" stroke-width="3"/><rect x="11" y="38" width="26" height="7" rx="3" fill="#5561D0" stroke="#1D2147" stroke-width="2.5"/></svg>`;
}

function saveCurrent() { if (run && mode !== 'over') { save.current = serializeRun(run); persist(); } }

// ---------- floor map ----------
const NODE_ICON = {
  battle: '<svg viewBox="0 0 24 24"><path d="M4 20l6-6M14 4h6v6L9 21l-6-6z"/></svg>',
  treasure: '<svg viewBox="0 0 24 24"><path d="M3 10a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v1H3zM3 12h18v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><rect x="10" y="10" width="4" height="5" rx="1" fill="#1D2147"/></svg>',
  elite: '<svg viewBox="0 0 24 24"><path d="M12 2C7 2 4 5.5 4 10c0 3 1.5 5 3 6v3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3c1.5-1 3-3 3-6 0-4.5-3-8-8-8z"/><circle cx="9" cy="11" r="2" fill="#1D2147"/><circle cx="15" cy="11" r="2" fill="#1D2147"/></svg>',
  shop: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" stroke="#fff" stroke-width="2" fill="#fff"/></svg>',
  boss: '<svg viewBox="0 0 24 24"><path d="M3 18l2-11 4 4 3-7 3 7 4-4 2 11z"/><rect x="3" y="19" width="18" height="3" rx="1"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24"><path d="M12 2l8 8-8 12-8-12z"/></svg>',
  locked: '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="#fff" stroke-width="2.5" fill="none"/></svg>',
};
// door icons in the chunky style (outline, drop shadow, lit gradient)
for (const k of Object.keys(NODE_ICON)) NODE_ICON[k] = chunkySvg(NODE_ICON[k].replace(/^<svg[^>]*>|<\/svg>$/g, ''), 24);
const BLIND_ICON = chunkySvg('<path d="M8.6 9.2a3.5 3.5 0 1 1 5.1 3.1c-1.1.6-1.7 1.3-1.7 2.7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.2" r="1.9" fill="#fff"/>', 24);
const LOCK_ICON = chunkySvg('<rect x="5" y="10" width="14" height="11" rx="3" fill="#FFD84D"/><path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" stroke="#FFD84D" stroke-width="2.6" fill="none"/><circle cx="12" cy="15.5" r="1.6" fill="#8A5600"/>', 24, 'class="lock-ico"');
const ROOM_LABEL = { battle: 'Battle', treasure: 'Treasure', elite: 'Elite', shop: 'Shop', boss: 'Boss' };

const CURSE_ICON = { darkness: '🌑', maze: '🧱', haste: '💨', blind: '🙈' };
function openFloorIntro() {
  mode = 'floor';
  hud(false);
  run.introFloor = run.floor;
  track('floor', { floor: run.floor, kind: run.kind });
  const f = floorOf(run), T = THEMES[f.theme];
  $('floorScreen').style.background = `radial-gradient(circle at 50% 35%, ${T.outA}ee, ${T.tint}f2 55%, #0B0C26f5)`;
  $('flKicker').textContent = `FLOOR ${run.floor + 1} OF ${run.floorsMax}`;
  $('flTitle').textContent = f.name.toUpperCase();
  { const B = BOSSES[run.bossOrder[run.floor]]; $('flSub').innerHTML = `Boss: <b>${B.name}</b>`; }
  const cs = floorCurses(run), sig = SIGNATURE[run.floor] || SIGNATURE[0];
  $('flCurses').innerHTML = `<div class="curse sig"><i>★</i><div><b>${sig.name.toUpperCase()}</b></div></div>` + (cs.length ? cs.map((c) => `<div class="curse"><i>${CURSE_ICON[c]}</i><div><b>${CURSES[c].name}</b><br><span>${CURSES[c].desc}</span></div></div>`).join('') : '');
  show('floorScreen');
  sfx.set();
  setTimeout(() => { if (run) warmTheme(floorOf(run).theme); }, 600);
}
$('flGo').onclick = () => { const b = $('flGo'); if (b.dataset.busy) return; pressThen(b, b, () => { b.classList.remove('pressed'); openMap(true); }); };

function openMap(skipIntro) {
  if (run && run.floor >= CONFIG.freeFloors && !ownsFull()) return openPaywall('run');
  if (!skipIntro && run.room === 0 && !run.side && run.introFloor !== run.floor) return openFloorIntro();
  mode = 'map';
  hud(false);
  saveCurrent();
  const f = floorOf(run);
  $('mapKicker').textContent = `FLOOR ${run.floor + 1} OF ${run.floorsMax}` + (run.daily ? ' · DAILY' : run.custom ? ' · SEEDED' : '') + (run.asc ? ' · ASC ' + run.asc : '');
  $('mapTitle').textContent = f.name.toUpperCase();
  const T = THEMES[f.theme];
  $('mapScreen').style.background = `radial-gradient(circle at 50% 30%, ${T.outA}cc, ${T.tint}ee 55%, #0E1030f2)`;
  $('frame').style.background = `radial-gradient(circle at 50% 30%, ${T.outA}, ${T.tint} 60%, #0E1030)`;
  $('floorTrack').innerHTML = FLOORS.map((_, i) => `<span class="${i < run.floor ? 'done' : i === run.floor ? 'cur' : i >= run.floorsMax ? 'locked' : ''}"></span>`).join('');
  $('mapStepLabel').innerHTML = run.room >= STEPS - 1 ? 'NEXT: <b>BOSS FIGHT</b>' : `ROOM <b>${run.room + 1}</b> OF ${STEPS}` + (run.side ? ' · side room done' : '');
  const live = floorCurses(run);
  $('mapCurses').innerHTML = rawFloorCurses(run).map((c) => live.includes(c) ? `<span class="curse-chip">${CURSE_ICON[c]} ${CURSES[c].name}</span>` : `<span class="curse-chip warded">${CURSE_ICON[c]} <s>${CURSES[c].name}</s> WARDED</span>`).join('');
  // the whole floor (sim.js floorMap): under every step still ahead, what it holds besides plain fights
  const fmap = floorMap(run), used = run.floorUsed || {};
  { const B = BOSSES[run.bossOrder[run.floor]]; $('mapBoss').innerHTML = `<b>♛ ${B.name}</b>`; }
  $('mapSteps').innerHTML = Array.from({ length: STEPS }, (_, i) => {
    const kinds = i < run.room ? [] : [...new Set(fmap[i].map((d) => d.type).filter((t) => ['shop', 'treasure', 'locked', 'elite'].includes(t) && !(i === run.room && (run.stepUsed || []).includes(t)) && !(t === 'locked' && used.locked)))];
    const ico = kinds.map((t) => `<b class="mk mk-${t}" title="${ROOM_LABEL[t] || 'Vault'}">${NODE_ICON[t] || ''}</b>`).join('');
    return `<span class="st-col"><i class="${i === STEPS - 1 ? 'boss ' : ''}${i < run.room ? 'done' : i === run.room ? 'cur' : ''}">${i < run.room ? '✓' : i === STEPS - 1 ? '♛' : i + 1}</i><em>${ico}</em></span>`;
  }).join('');
  if (selDoor >= (run.doors || []).length) selDoor = 0;
  renderDoors();
  $('mapCore').textContent = `${Math.max(0, Math.ceil(run.coreHp)).toLocaleString()}/${run.coreMax.toLocaleString()}`;
  $('mapCoins').textContent = run.coins;
  $('mapKeys').textContent = run.keys || 0;
  $('mapLuck').textContent = run.luck || 0;
  $('mapLuck').style.display = 'none';
  renderOwned($('mapItems'), false);
  show('mapScreen');
  setTimeout(() => { if (run && mode === 'map') warmTheme(floorOf(run).theme); }, 450);
}

const DOOR_INFO = {
  battle: ['Battle', ''], elite: ['Elite', 'Risky · better loot'], boss: ['Boss', ''], treasure: ['Treasure', 'Free item'],
  shop: ['Shop', 'Buy & repair'], puzzle: ['Puzzle', 'No enemies'], locked: ['Locked Vault', 'Needs a key · better items'],
};
let selDoor = 0;
function renderDoors() {
  const box = $('mapDoors');
  const doors = run.doors || [];
  box.className = 'doors' + (doors.length === 1 ? ' one' : doors.length >= 4 ? ' four' : '');
  $('doorsH').textContent = doors.length > 1 ? 'CHOOSE YOUR PATH' : run.room >= STEPS - 1 ? 'THE BOSS AWAITS' : 'NEXT ROOM';
  box.innerHTML = ''; delete box.dataset.busy;
  doors.forEach((d, i) => {
    const b = document.createElement('button');
    const noKey = d.type === 'locked' && !(run.keys > 0);
    b.className = 'door' + (noKey ? ' nokey' : '');
    const blind = floorCurses(run).includes('blind') && d.type !== 'boss';
    const em = d.mod && ELITE_MODS[d.mod];
    const name = blind ? '???' : d.type === 'boss' ? BOSSES[run.bossOrder[run.floor]].name : d.type === 'puzzle' && d.reward === 'item' ? 'Perfect Shot' : em ? `${em.name} Elite` : DOOR_INFO[d.type][0];
    const sub = d.type === 'boss' ? '' : d.cross ? ({ shop: 'Items (coins + key), repairs', treasure: 'Choose 1 of 3 items', puzzle: 'Solve it: random item' })[d.type] : em ? em.desc : DOOR_INFO[d.type][1];
    if (blind) b.classList.add('blind');
    const payout = doorPayout(run, d), danger = doorDanger(run, d);
    b.innerHTML = `<div class="dbig">${blind ? BLIND_ICON : NODE_ICON[d.type] || ''}</div>`
      + `<div class="dt ${d.type}">${name}</div>` + (payout && !blind ? `<div class="dr">${payout}</div>` : '') + (danger && !blind ? `<div class="dd d${danger}">DANGER ${'●'.repeat(danger)}<i>${'●'.repeat(4 - danger)}</i></div>` : '') + (sub && !blind ? `<div class="dr" style="background:rgba(255,255,255,.08);color:#fff">${sub}</div>` : '');
    b.onclick = () => {
      if (noKey) { toast('<div class="t-k">LOCKED VAULT</div><div class="t-t">YOU NEED A KEY</div><div class="t-d">Keys drop from bosses, elite rooms, some battles, crates and pickups.</div>', 1800); nope(b); return; }
      if (box.dataset.busy) return;
      selDoor = i; pressThen(b, box, enterRoom);
    };
    box.appendChild(b);
  });
  const d = doors[selDoor];
  $('goBtn').textContent = !d ? 'GO!' : d.type === 'boss' ? 'FIGHT!' : d.type === 'treasure' ? 'OPEN' : d.type === 'locked' ? 'UNLOCK (1 KEY)' : d.type === 'shop' ? 'ENTER' : 'GO!';
}

// Building a room can take a moment on a phone: show the press at once, then do the work after the next paint,
// so a tap never looks ignored (and a second tap can't start it twice).
function pressThen(btn, group, fn) {
  group.dataset.busy = '1';
  btn.classList.add('pressed');
  requestAnimationFrame(() => requestAnimationFrame(() => { delete group.dataset.busy; fn(); }));
}
function enterRoom() {
  const sel = (run.doors || [])[selDoor];
  if (sel && sel.type === 'locked' && !(run.keys > 0)) { toast('<div class="t-k">LOCKED VAULT</div><div class="t-t">YOU NEED A KEY</div>', 1500); return; }
  const type = chooseDoor(run, selDoor).type;
  selDoor = 0;
  saveCurrent();
  if (type === 'treasure') openDraft('treasure');
  else if (type === 'locked') { updateHud(true); openDraft('locked'); }
  else if (type === 'shop') openShop();
  else startStage();
}

// opened chests give an item pick before moving on
let pendingChests = 0;
let pendingDraft = null;
function afterRoom() {
  if (pendingChests > 0) { pendingChests--; openDraft('chest'); return; }
  if (pendingDraft) { const k = pendingDraft; pendingDraft = null; openDraft(k); return; }
  finishRoom();
}

function finishRoom() {
  const won = advanceRoom(run);
  if (won) return endRun(true);
  openMap();
}

// ---------- combat ----------
function startStage() {
  if (run && roomDef(run).type === 'boss') { const b = run.bossOrder[run.floor]; save.bossSeen = { ...(save.bossSeen || {}), [b]: ((save.bossSeen || {})[b] || 0) + 1 }; persist(); }
  pendingLvl = 0;
  st = newStage(run);
  music.play(st.def.boss ? 'boss' : 'floor', { seed: run.floor + 1 });
  setSoundFloor(run.floor + 1);
  fx = new FX();
  input.aimX = W / 2; input.angle = 0; input.firing = false; input.surge = false; drag = null;
  timeScale = 1; slowT = 0; endTimer = 0; loseSlowDone = false;
  mode = 'play';
  show(null);
  hud(true);
  const compact = document.body.classList.contains('compact-hud');
  $('stageNum').textContent = compact ? (run.room >= STEPS - 1 ? `F${run.floor + 1} · BOSS` : `F${run.floor + 1} · ${run.room + 1}/${STEPS}`)
    : run.room >= STEPS - 1 ? `${run.floor + 1} · BOSS` : `${run.floor + 1} · ROOM ${run.room + 1}/${STEPS}`;
  updateHud(true);
  const def = st.def;
  const kick = def.type === 'boss' ? 'BOSS' : def.type === 'elite' ? 'ELITE' : def.type === 'puzzle' ? 'PUZZLE' : `FLOOR ${def.floor + 1} · ROOM ${def.room + 1}`;
  if (st.puzzle) { banner(kick, st.puzzle.name.toUpperCase(), st.puzzle.tip + (save.puzzleHint ? '' : ' · drag to aim, release to shoot'), 'boss', 2600); if (!save.puzzleHint) { save.puzzleHint = true; persist(); } }
  // (no room-name banner: rooms just start)
  hintShown = true; hideHint();
  // first room ever: show how to aim once the room banner has gone
  clearTimeout(hintTimer);
  if (!save.aimHint && !st.puzzle) hintTimer = setTimeout(() => { if (mode === 'play' && !drag) { $('hint').classList.remove('hidden'); hintShown = true; hintTimer = setTimeout(hideHint, 8000); } }, 1900);
  if (st.blocksTotal) {
    // first-time cards for new block kinds and maze pieces, at most two per room so they don't pile up.
    // (tipsShown replaces the old blockTips, which marked tips as seen without ever showing them)
    save.tipsShown = save.tipsShown || [];
    const kinds = [...new Set(st.enemies.filter((e) => e.block).map((e) => e.block))].filter((k) => BLOCKS[k].tip && !save.tipsShown.includes(k));
    // mazes and their special rings get the same first-time card
    const mazeKinds = [];
    for (const o of st.obstacles) { if (o.kind === 'deflector') mazeKinds.push('maze'); if (o.kind === 'ring') mazeKinds.push('ring_' + o.type); }
    if (st.enemies.some((e) => e.stack)) mazeKinds.push('stack');
    const newMaze = [...new Set(mazeKinds)].filter((k) => MAZE_TIPS[k] && !save.tipsShown.includes(k));
    const pic = (k) => { const a = art(`block/${k}@square-0`); return a ? `<img src="${a.src}" alt="">` : ''; };
    const cards = [...kinds.map((k) => [k, `<div class="ic-card">${pic(k)}<div><div class="t-k">NEW BLOCK</div><div class="t-t">${BLOCKS[k].name.toUpperCase()}</div><div class="t-d">${BLOCKS[k].tip}</div></div></div>`]),
      ...newMaze.map((k) => [k, `<div class="ic-card"><div><div class="t-k">NEW</div><div class="t-t">${MAZE_TIPS[k][0]}</div><div class="t-d">${MAZE_TIPS[k][1]}</div></div></div>`])].slice(0, 4);
    if (cards.length) {
      save.tipsShown.push(...cards.map(([k]) => k)); persist();
      showIntro(cards.map(([, html]) => html));
    }
  }

}

// What is new in this room is explained before it starts: the room waits behind the cards until you tap.
function showIntro(cards) {
  mode = 'intro'; input.firing = false; drag = null;
  menuT = 0;   // draw the new room a few frames, so it shows behind the cards
  $('introCards').innerHTML = cards.join('');
  show('introScreen');
  const go = () => {
    if (mode !== 'intro') return;
    mode = 'play'; show(null);
    clearTimeout(hintTimer);
    if (!save.aimHint && !st.puzzle) hintTimer = setTimeout(() => { if (mode === 'play' && !drag) { $('hint').classList.remove('hidden'); hintShown = true; hintTimer = setTimeout(hideHint, 8000); } }, 900);
  };
  // a short wait first, so a tap meant for the door does not skip the cards
  setTimeout(() => { $('introScreen').onclick = go; }, 350);
}

function roomWon() {
  const def = st.def;
  const reward = roomReward(run);
  gainCoins(run, reward);
  if (def.type === 'boss') {
    run.bossesBeaten.push(def.floor);
    run.bossIds = [...(run.bossIds || []), def.boss];   // the final boss borrows these bosses' rules
    run.relicFor = def.boss;                             // its relic is one of the reward choices
    healLife(run);
    run.keys = (run.keys || 0) + 1;   // every boss drops a key (shop items need one)
    const bonus = [];
    if (st.flawless) { lifeChange(run, 15, true); bonus.push('FLAWLESS: +15 max health'); }
    if (st.champion) { gainCoins(run, 30); run.keys = (run.keys || 0) + 1; bonus.push('CHAMPION SLAIN: +30 coins, +1 key'); }
    const secret = (def.boss === 'broodmother' && !st.secretFail) ? 'No egg hatched' : (def.boss === 'colossus' && !st.secretFail) ? 'No boulder landed' : (def.boss === 'hive' && (st.bursts || 0) >= 2) ? 'Every sac burst' : '';
    if (secret) { gainCoins(run, 25); run.keys = (run.keys || 0) + 1; bonus.push(`SECRET: ${secret}! +25 coins, +1 key`); }
    if (bonus.length) toast(`<div class="t-k">BOSS BONUS</div>${bonus.map((b) => `<div class="t-d">${b}</div>`).join('')}`, 4000);
  }
  pendingChests = st.chests || 0;
  // leftover time turns into coins
  const timeCoins = st.timeLimit && !st.turnMode && !st.creep ? Math.floor(Math.max(0, st.timeLeft) / 2) : 0;
  if (timeCoins) gainCoins(run, timeCoins);
  const fast = false;
  let fastText = '';
  if (fast) { const n = 6 + 2 * run.floor; gainCoins(run, n); fastText = `FAST CLEAR +${n}`; if (st.timeLeft >= st.timeLimit * 0.66 && Math.random() < 0.35 + 0.05 * (run.luck || 0)) { run.keys = (run.keys || 0) + 1; fastText += ' · +1 KEY'; } }
  const statLine = st.creep ? [`${Math.round(st.t)}s`, st.fieldClears ? `${st.fieldClears} FIELD CLEAR${st.fieldClears > 1 ? 'S' : ''}` : '', st.hurtTurns ? '' : 'NO DAMAGE TAKEN', `${st.maxBalls} balls`, st.bestCombo ? `best combo ×${st.bestCombo}` : ''].filter(Boolean).join(' · ') : '';
  if (run.stats.piggy) gainCoins(run, Math.min(4, Math.floor(run.coins / 25)));   // Piggy Bank
  const rw = run.cur && run.cur.reward;
  let rwText = '';
  pendingDraft = null;
  if (def.type !== 'boss' && rw) {
    if (rw === 'coins') { const n = rewardCoins(run.floor); gainCoins(run, n); rwText = `+${n} COINS`; }
    else if (rw === 'key') { run.keys = (run.keys || 0) + 1; rwText = '+1 KEY'; }
    else if (rw === 'clover') { run.luck = (run.luck || 0) + 1; rwText = '+1 LUCK'; }
    else if (rw === 'shard') { const k = ['dmg', 'rate'][Math.floor(Math.random() * 2)]; run.bonus[k] += SHARDS[k].add; recalc(run); rwText = SHARDS[k].label; }
    else if (rw === 'item') pendingDraft = def.type === 'elite' ? 'elite' : 'chest';
    else if (rw === 'randitem') {
      // puzzle reward: a random item, no choice
      const opts = draftOptions(run, 'treasure', 1);
      if (opts[0]) { addItem(run, opts[0].id || opts[0]); recalc(run); renderStrip(); const it = ITEM_BY_ID[opts[0].id || opts[0]]; rwText = 'NEW ITEM: ' + it.name.toUpperCase(); }
    }
    else if (rw === 'rune') pendingDraft = 'rune';
  }
  if (def.type === 'elite') { run.keys = (run.keys || 0) + 1; rwText = (rwText ? rwText + ' · ' : '') + '+1 KEY'; }
  updateHud();
  checkUnlocks();
  saveKillsLive();
  if (def.type === 'boss') {
    const last = run.floor + 1 >= run.floorsMax;
    if (last) { advanceRoom(run); return endRun(true); }
    openDraft('boss');
    void statLine;   // (no banner: the boss reward pick opens straight away)
  } else {
    // no banner when a room is cleared: the game just moves on (coins and keys show in the map's top bar)
    void rwText; void statLine;
    mode = 'cleared';
    setTimeout(() => { if (mode === 'cleared') afterRoom(); }, 900);
  }
}

let bannerTimer = 0;
function banner(kicker, title, sub = '', type = '', ms = 1500, win = false) {
  showBanner(kicker, title, sub, type, ms, win);
  void bannerTimer;
}

let toastTimer = 0;
const toastQueue = [];
function toast(html, ms = 2600) {
  toastQueue.push([html, ms]);
  if (toastQueue.length === 1) nextToast();
}
function nextToast() {
  const t = $('toast');
  if (!toastQueue.length) return;
  if (mode === 'draft' || mode === 'shop') { clearTimeout(toastTimer); toastTimer = setTimeout(nextToast, 700); return; }
  const [html, ms] = toastQueue[0];
  t.innerHTML = html;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add('hidden'); toastQueue.shift(); setTimeout(nextToast, 350); }, ms);
}

function pause() {
  if (mode !== 'play') return;
  mode = 'paused'; input.firing = false; drag = null;
  $('pauseSeed').textContent = 'SEED ' + seedToStr(run.seed);
  renderOwned($('ownedList'), true);
  const syns = activeSynergies(run.items, run.active);
  // synergies you are close to: how many pieces you have, and which are missing
  const owned = [...run.items, ...(run.active ? [run.active] : [])];
  const near = SYNERGIES.filter((sy) => !syns.includes(sy.id)).map((sy) => {
    const have = sy.needs.filter((g) => g.any.some((id) => owned.includes(id))).length;
    const miss = sy.needs.filter((g) => !g.any.some((id) => owned.includes(id))).map((g) => g.any.map((id) => ITEM_BY_ID[id] ? ITEM_BY_ID[id].name : id).join(' or '));
    return { sy, have, miss };
  }).filter((x) => x.have > 0).sort((a, b) => (b.have / b.sy.needs.length) - (a.have / a.sy.needs.length)).slice(0, 4);
  if (near.length) $('ownedList').insertAdjacentHTML('afterbegin', `<div class="near-syn"><div class="near-h">CLOSE TO</div>${near.map(({ sy, have, miss }) =>
    `<div class="near-row"><b>${sy.name}${sy.god ? ' ✦' : ''}</b><em>${have}/${sy.needs.length}</em><small>needs ${miss.join(', ')}</small></div>`).join('')}</div>`);
  if (syns.length) $('ownedList').insertAdjacentHTML('afterbegin', `<div id="pauseSyn" class="syn-list">${syns.map((x) => synHtml(SYN_BY_ID[x], true)).join('')}</div>`);
  const act = ITEM_BY_ID[run.active];
  if (act) $('ownedList').insertAdjacentHTML('afterbegin', `<div class="active-row">${iconSvg(act, 40)}<div><div class="t">ACTIVE: ${act.name}</div><div class="d">${act.desc}</div></div></div>`);
  const ownedTags = Object.keys(tagCounts(run.items));
  $('pauseSets').innerHTML = ownedTags.length ? setsPanel({ only: ownedTags }) + '<div class="sets-more">All sets: Codex → Sets</div>' : '<div class="sets-more">Collect 3 items with the same tag to complete a set. All sets: Codex → Sets</div>';
  show('pauseScreen');
}
function resume() { mode = 'play'; show(null); }

// ---------- unlocks ----------
const SET_UNLOCK = { gate: 'fork', fire: 'bigbang', swarm: 'recycler', titan: 'overflow', guard: 'vampire', storm: 'magnetgate', frost: 'permafrost' };
const BOSS_UNLOCK = [['brood', 'queen'], ['colossus', 'twinchamp', 'brushfire'], ['inferno', 'chain', 'aftershock'], ['coldsnap', 'tri', 'faultline'], ['secondwind', 'jackpot']];

function unlockItem(id) {
  if (save.unlocked.includes(id) || !LOCKED_AT_START.includes(id)) return;
  save.unlocked.push(id);
  run.newUnlocks.push({ kind: 'item', id });
  const it = ITEM_BY_ID[id];
  toast(`<div class="t-k">NEW ITEM UNLOCKED</div><div class="t-t">${it.name.toUpperCase()}</div><div class="t-d">${UNLOCK_HINT[id]}</div>`, 2400);
  sfx.set();
}

function checkUnlocks(atEnd = false) {
  if (!run || run.kind !== 'normal') return;
  for (const f of run.bossesBeaten) {
    for (const id of BOSS_UNLOCK[f] || []) unlockItem(id);
    if (f + 1 >= save.floorsUnlocked && save.floorsUnlocked < FLOORS.length) {
      save.floorsUnlocked = f + 2;
      run.newUnlocks.push({ kind: 'floor', floor: f + 1 });
      toast(`<div class="t-k">NEW FLOOR UNLOCKED</div><div class="t-t">${FLOORS[f + 1].name.toUpperCase()}</div><div class="t-d">Your next runs go one floor deeper.</div>`, 2800);
    }
  }
  for (const t of run.setsDone) if (SET_UNLOCK[t]) unlockItem(SET_UNLOCK[t]);
  const kills = save.kills + run.totalKills - (run.killsSaved || 0);
  if (kills >= 500) unlockItem('bloodlust');
  if (kills >= 3000) unlockItem('echo');
  if (save.shopBuys + run.shopBuys - (run.buysSaved || 0) >= 5) unlockItem('coupon');
  if (run.flawlessFloors > 0) unlockItem('glass');
  if ((save.fieldClears || 0) + (run.fieldClears || 0) - (run.clearsSaved || 0) >= 25) unlockItem('earthquake');
  if (atEnd && save.losses >= 3) unlockItem('laststand');
  persist();
}
// keep lifetime counters in the save as the run goes, so quitting doesn't lose them
function saveKillsLive() {
  if (!run || run.kind !== 'normal') return;
  save.kills += run.totalKills - (run.killsSaved || 0); run.killsSaved = run.totalKills;
  save.shopBuys += run.shopBuys - (run.buysSaved || 0); run.buysSaved = run.shopBuys;
  save.fieldClears = (save.fieldClears || 0) + (run.fieldClears || 0) - (run.clearsSaved || 0); run.clearsSaved = run.fieldClears || 0;
  persist();
}

// ---------- HUD ----------
const HEART_FULL = '<path d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z" fill="#FF4F6E" stroke="#1D2147" stroke-width="2"/><path d="M7.5 8.5a2.2 2.2 0 0 1 2.8-1.2" stroke="#FFC2CC" stroke-width="2" stroke-linecap="round" fill="none"/>';
const HEART_EMPTY = '<path d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z" fill="#3A3F7A" stroke="#1D2147" stroke-width="2"/>';
let lastHearts = -1, lastFireN = -1, lastCore = -1, lastCoins = -1, lastKeys = -1, lastSurgeReady = false, lastActive = null, lastSurge = -1, lastStatsT = 0;
function updateHud(force) {
  if (!run) return;
  if (st && !st.creep) $('core').classList.remove('turns');
  if (st && st.creep) {
    const left = st.enemies.reduce((n, e) => n + (e.block && !e.dead ? (e.stack ? 2 : 1) : 0), 0);
    const key = run.coreHp * 1000 + run.coreMax * 10 + left * 100000 + (st.rowsLeft || 0) * 1e8;
    if (key !== lastCore || force) {
      const core = $('core');
      if (!core.classList.contains('turns')) core.classList.add('turns');
      const hk = run.coreHp + run.coreMax * 1e-7;
      if (hk !== lastHearts || force) {
        const hp = Math.max(0, Math.ceil(run.coreHp)), pct = Math.max(0, Math.min(100, (hp / run.coreMax) * 100));
        const hurt = lastHearts >= 0 && hk < lastHearts;
        $('heartRow').innerHTML = `<svg viewBox="0 0 24 24" class="${hurt ? 'pop' : ''}">${HEART_FULL}</svg><span class="hp-bar"><i style="width:${pct}%"></i></span><b class="hp-n">${hp.toLocaleString()}</b>`;
        lastHearts = hk;
      }
      $('turnChip').textContent = st.def.boss ? 'BOSS' : st.rowsLeft > 0 ? `${left} LEFT · +${st.rowsLeft} ROWS` : `${left} LEFT`;
      lastCore = key;
    }
    $('core').classList.toggle('low', lowLife(run));
  } else if (st && st.timeLimit) {
    // the room timer
    const left = Math.max(0, st.timeLeft), pct = Math.min(100, (left / st.timeLimit) * 100);
    $('coreFill').style.width = pct + '%';
    $('coreLag').style.width = pct + '%';
    const sec = Math.ceil(left);
    if (sec !== lastCore || force) {
      $('coreTxt').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      if (lastCore > sec && sec <= 5 && sec > 0 && mode === 'play') { sfx.warn(); vibrate(15); }
      lastCore = sec;
    }
    $('core').classList.toggle('low', left <= 5);
  } else if (force) { $('coreFill').style.width = '100%'; $('coreLag').style.width = '100%'; $('coreTxt').textContent = st && st.puzzle ? 'PUZZLE' : '--'; $('core').classList.remove('low'); }
  if (force || run.keys !== lastKeys) {
    $('keyNum').textContent = run.keys || 0;
    if (!force && lastKeys >= 0) restartAnim($('keyPill'), 'bump');
    lastKeys = run.keys;
  }
  if (force || run.coins !== lastCoins) {
    $('coinNum').textContent = run.coins;
    if (!force) restartAnim($('coinPill'), 'bump');
    lastCoins = run.coins;
  }
  if (force || run.active !== lastActive) {
    lastActive = run.active;
    const a = ITEM_BY_ID[run.active];
    $('activeIco').innerHTML = a ? iconSvg(a, 46) : '';
    $('activeLbl').textContent = a ? a.name.toUpperCase() : '';
  }
  if (st && Math.abs(st.surge - lastSurge) > 0.004) {
    lastSurge = st.surge;
    $('surgeRing').style.strokeDashoffset = 276.5 * (1 - st.surge);
    const ready = st.surge >= 1;
    if (ready !== lastSurgeReady) { $('surgeBtn').classList.toggle('ready', ready); lastSurgeReady = ready; }
  }
  // the stats column changes rarely: a few updates a second are plenty
  const nowT = performance.now();
  if (force || nowT - lastStatsT > 160) { lastStatsT = nowT; renderStats(force); }
}
// ---------- stats column (like Isaac): updates and flashes when a stat changes ----------
const STAT_ROWS = [
  ['dmg', 'Damage per hit', '<path d="M4 20l6-6M14 4h6v6L9 21l-6-6z" fill="#FF9A7A"/>', (s) => (s.unitHp * s.siege / 1.5 + s.blockDmg).toFixed(1)],
  ['balls', 'Balls on screen', '<circle cx="8" cy="14" r="5" fill="#7CFFD0"/><circle cx="16" cy="9" r="4" fill="#7CFFD0"/><circle cx="17" cy="18" r="3" fill="#7CFFD0"/>', () => String(st && st.players ? st.players.length : 0)],
  ['rate', 'Shots per second', '<path d="M13 2L4 14h7l-2 8 9-12h-7z" fill="#FFE36B"/>', (s) => (s.fireRate * s.shots).toFixed(1)],
  ['hp', 'Ball power', '<path d="M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z" fill="#7FE3FF"/>', (s) => String(s.unitHp)],
  ['mult', 'Splits: wall splits / copies per split', '<path d="M12 22V12M12 12L5 3M12 12l7-9" stroke="#8FB4FF" stroke-width="3" fill="none" stroke-linecap="round"/>', (s) => (s.wallSplits > 50 ? '∞' : s.wallSplits) + '×' + (1 + s.mulBonus)],
];
let lastStats = {};
function renderStats(force) {
  if (!run) return;
  const s = run.stats, box = $('statsHud');
  if (force || !box.children.length) {
    box.innerHTML = STAT_ROWS.map(([k, name, ico]) => `<div class="st" id="st_${k}" title="${name}">${chunkySvg(ico, 24, '', { w: 2.6, d: 1.3 })}<b></b></div>`).join('');
  }
  for (const [k, , , f] of STAT_ROWS) {
    const v = f(s, run), row = $('st_' + k), b = row.querySelector('b');
    if (b.textContent !== v) {
      const old = parseFloat(lastStats[k]), nv = parseFloat(v);
      b.textContent = v;
      if (!force && k !== 'balls' && lastStats[k] !== undefined && !isNaN(old) && nv !== old) {
        row.querySelector('i')?.remove();
        const d = nv - old;
        row.insertAdjacentHTML('beforeend', `<i class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${Math.abs(d) < 1 ? d.toFixed(2) : d.toFixed(d % 1 ? 1 : 0)}</i>`);
        restartAnim(row, 'flash');
        const tag = row.querySelector('i');
        setTimeout(() => tag && tag.remove(), 2200);
      }
    }
    lastStats[k] = v;
  }
}

// restart a CSS animation without forcing a layout (reading offsetWidth stalls the tablet)
const animT = new WeakMap();
function restartAnim(el, cls) {
  const now = performance.now();
  if (now - (animT.get(el) || 0) < 220) return;   // at most a few restarts per second
  animT.set(el, now);
  el.classList.remove(cls);
  requestAnimationFrame(() => el.classList.add(cls));
}

let stripKey = '';
function renderStrip() {
  const ids = run.items.filter((id) => !ITEM_BY_ID[id].rune).slice(-9), key = ids.join(',');
  if (key === stripKey) return;
  const old = new Set(stripKey ? stripKey.split(',') : []);
  stripKey = key;
  $('itemStrip').innerHTML = ids.map((id) => iconSvg(ITEM_BY_ID[id], 26).replace('<svg', old.has(id) || !old.size && ids.length > 1 ? '<svg' : '<svg class="new"')).join('');
}

function renderOwned(el, withDesc) {
  if (!run || !run.items.length) { el.innerHTML = '<div class="empty">No items yet</div>'; return; }
  el.innerHTML = run.items.map((id) => {
    const it = ITEM_BY_ID[id];
    return withDesc ? `<div class="o">${iconSvg(it, 38)}<div><div class="t">${it.name}</div><div class="d">${it.desc}</div></div></div>` : `<div class="o">${iconSvg(it, 34)}</div>`;
  }).join('');
}

// Every set: progress pips, what the bonus does, and which of its items you own.
function setsPanel() { return ''; }
function setsPanelOld(opts = {}) {
  const owned = run ? tagCounts(run.items) : {};
  const hot = opts.hot || [];
  return Object.entries(TAGS).filter(([k]) => !opts.only || opts.only.includes(k)).map(([k, t]) => {
    const n = owned[k] || 0, on = n >= 3;
    const pips = [0, 1, 2].map((i) => `<i class="${i < n ? 'f' : ''}"></i>`).join('');
    const items = ITEMS.filter((i) => i.tags.includes(k));
    const icons = opts.catalog
      ? items.map((i) => (isUnlocked(i.id) && save.seen.includes(i.id) ? iconSvg(i, 22) : '<span class="q">?</span>')).join('')
      : run ? run.items.filter((id) => ITEM_BY_ID[id].tags.includes(k)).map((id) => iconSvg(ITEM_BY_ID[id], 22)).join('') : '';
    return `<div class="set ${on ? 'on' : ''} ${hot.includes(k) ? 'hot' : ''}" style="--c:${t.color}">
      <span class="sn">${t.set.toUpperCase()} <small style="opacity:.7">· ${t.name}</small></span><span class="pips">${pips}</span>
      <span class="sb">${on ? 'ACTIVE: ' : 'At 3 ' + t.name + ' items: '}${t.bonus}</span>
      ${icons ? `<span class="si">${icons}</span>` : ''}</div>`;
  }).join('');
}

function setsHtml(inner = false) {
  const c = tagCounts(run.items);
  const chips = Object.entries(TAGS).map(([k, t]) => {
    const n = Math.min(3, c[k] || 0);
    return `<span class="set-chip ${n >= 3 ? 'on' : ''}" style="${n >= 3 ? `background:${t.color}` : n ? `box-shadow: inset 0 0 0 2px ${t.color}` : ''}">${t.set} ${n}/3</span>`;
  }).join('');
  return inner ? chips : `<div class="sets-row">${chips}</div>`;
}

// the shop shows one item at a time; rerolling (coins) swaps it for another
const SHOP_ITEMS = 1;

// ---------- draft ----------
const price = (it) => shopPrice(run, it.id);

function cardHtml(it, extra = '') {
  const c = tagCounts(run.items);
  const rar = RARITY[it.rarity];
  const owned = run.items.filter((x) => x === it.id).length;
  const nowSyn = activeSynergies(run.items, run.active);
  const withIt = it.active ? activeSynergies(run.items, it.id) : activeSynergies([...run.items, it.id], run.active);
  const newSyn = withIt.filter((x) => !nowSyn.includes(x)).map((x) => SYN_BY_ID[x]);
  const synNote = newSyn.length ? `<div class="synnote">✦ Synergy: ${newSyn.map((x) => x.name).join(' & ')}!${newSyn.map((x) => `<small>${x.desc}</small>`).join('')}</div>` : '';
  const repl = it.active && run.active && ITEM_BY_ID[run.active] ? `<div class="replaces">Replaces your ${ITEM_BY_ID[run.active].name}</div>` : '';
  const chips = (it.rune ? `<span class="chip rune">RUNE${owned ? ' · own ' + owned : ''}</span>` : '') + it.tags.map((t) => `<span class="chip" style="background:${TAGS[t].color}">${TAGS[t].name}</span>`).join('');
  const completes = [];
  void rar;
  return `<span class="ic">${iconSvg(it, 64)}</span>
    <span class="body"><div class="nm">${it.name}</div><div class="ds">${it.desc}</div>${it.cons ? `<div class="cons">▼ ${it.cons}</div>` : ''}
    ${chips || it.active ? `<div class="chips">${it.active ? '<span class="chip active">ACTIVE · ' + it.charge + ' kills</span>' : ''}${chips}</div>` : ''}${repl}${synNote}
    ${completes.length ? `<div class="setnote">★ Completes ${completes.join(' & ')}!${it.tags.filter((t) => (c[t] || 0) === 2).map((t) => `<small>${TAGS[t].bonus}</small>`).join('')}</div>` : ''}</span>${extra}`;
}

let draftKind = 'treasure';
function openDraft(kind) {
  mode = 'draft';
  draftKind = kind;
  hud(false);
  const opts = draftOptions(run, kind);
  markSeen(opts);
  $('draftBack').style.display = 'none';   // only the cannon choice can be backed out of
  $('draftTitle').textContent = kind === 'ability' ? 'CHOOSE YOUR START' : 'CHOOSE AN ITEM';
  $('draftKicker').textContent = kind === 'ability' ? 'START OF THE RUN' : kind === 'locked' ? 'LOCKED VAULT' : kind === 'boss' ? 'BOSS REWARD' : kind === 'elite' ? 'ELITE REWARD' : kind === 'rune' ? 'RUNE REWARD' : kind === 'chest' ? (run.cur && run.cur.reward === 'item' && !pendingChests ? 'ROOM REWARD' : 'CHEST OPENED') : 'TREASURE ROOM';
  $('draftKicker').className = 'screen-kicker ' + (kind === 'boss' || kind === 'elite' ? 'boss' : '');
  const box = $('cards');
  box.innerHTML = '';
  opts.forEach((id, i) => {
    const it = ITEM_BY_ID[id];
    const b = document.createElement('button');
    b.className = 'card';
    b.innerHTML = cardHtml(it);
    b.style.animationDelay = (0.12 + i * 0.12) + 's';
    b.onclick = () => pickItem(id, b);
    box.appendChild(b);
    requestAnimationFrame(() => b.classList.add('in'));
    sfx.card(i);
  });
  if (!opts.length) setTimeout(kind === 'chest' || kind === 'rune' ? afterRoom : finishRoom, 600);
  const offerTags = [...new Set(opts.flatMap((id) => ITEM_BY_ID[id].tags))];
  const ownedTags = Object.keys(tagCounts(run.items));
  const only = [...new Set([...ownedTags, ...offerTags])];
  $('draftSets').className = 'sets-panel';
  $('draftSets').innerHTML = only.length ? setsPanel({ only, hot: offerTags }) : '';
  const bonus = kind === 'boss' ? Math.max(20, (st && st.coins) || 0) : 0, adb = $('draftAd');
  adb.style.display = bonus ? '' : 'none';
  if (bonus) {
    adb.disabled = false;
    adb.innerHTML = `${ownsFull() ? '' : '<span class="ad-tag">AD</span> '}+${bonus} COINS`;
    adb.onclick = async () => { adb.disabled = true; if (await rewardedAd('bossCoins')) { gainCoins(run, bonus); adb.style.display = 'none'; sfx.coin(); saveCurrent(); } else adb.disabled = false; };
  }
  show('draftScreen');
}

let picking = false;
function pickItem(id, el) {
  if (picking) return;
  picking = true;
  for (const c of $('cards').children) {
    c.style.animationDelay = '0s';
    c.classList.remove('in');
    c.style.opacity = 1;
    c.classList.add(c === el ? 'chosen' : 'gone');
  }
  const fresh = addItem(run, id);
  sfx.pick();
  renderStrip();
  setTimeout(() => {
    picking = false;
    if (fresh.length) announceSets(fresh);
    announceSyns();
    checkUnlocks();
    const next = draftKind === 'ability' ? openMap : draftKind === 'chest' || draftKind === 'elite' || draftKind === 'rune' ? afterRoom : finishRoom;
    if (ITEM_BY_ID[id].rune) openBoard(next, id);
    else next();
  }, 620);
}

function announceSyns() {
  for (const id of run.lastSyns || []) {
    const sy = SYN_BY_ID[id];
    if (!save.synergies.includes(id)) { save.synergies.push(id); persist(); }
    sfx.set();
    if (sy.evo) { fx.flash = 0.4; vibrate([30, 40, 80]); }
    toast(`<div class="t-k">${sy.evo ? 'BALL EVOLUTION!' : sy.god ? 'GOD SYNERGY' : 'SYNERGY'}</div><div class="t-t" style="color:${sy.evo ? sy.color : sy.god ? '#FF7AA8' : '#FFC83D'}">${sy.name.toUpperCase()}</div><div class="t-d">${sy.desc.replace(/^EVOLUTION: /, '')}</div>`, sy.evo ? 4200 : 3400);
  }
  run.lastSyns = [];
}

function announceSets(tags) {
  sfx.set();
  for (const k of tags) {
    const t = TAGS[k];
    toast(`<div class="t-k">SET COMPLETE</div><div class="t-t" style="color:${t.color}">${t.set.toUpperCase()}</div><div class="t-d">${t.bonus}</div>`, 3000);
  }
}

// ---------- shop ----------
let shopOffers = [];
function openShop() {
  mode = 'shop';
  hud(false);
  $('shopStage').textContent = `${run.floor + 1} · ROOM ${run.room + 1}`;
  $('shopTitle').textContent = 'SHOP';
  shopOffers = shopStock(run, SHOP_ITEMS).map((id) => ({ id, sold: false }));
  markSeen(shopOffers.map((o) => o.id));
  run.healBought = 0; run.containerBought = false; run.vitalBought = false; run.adReroll = false; run.keysBought = 0;
  renderShop(true);
  show('shopScreen');
}

function renderShop(animate) {
  $('shopCoins').textContent = run.coins;
  const list = $('shopList');
  list.innerHTML = '';
  const healPrice = shopPrice(run, 'heal');
  const heal = document.createElement('button');
  const util = document.createElement('div');
  util.className = 'util-row';
  const HOURGLASS = '<path d="M14 8h20M14 40h20M16 8c0 10 16 10 16 16S16 30 16 40M32 8c0 10-16 10-16 16s16 6 16 16" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>';
  const full = run.coreHp >= run.coreMax;
  heal.className = 'card mini' + (run.healBought >= 2 || full ? ' sold' : '') + (run.coins < healPrice ? ' cant' : '');
  heal.innerHTML = `<span class="ic">${tileIcon('<path d="M24 38s-13-8.6-13-17.9a7.3 7.3 0 0 1 13-4.5 7.3 7.3 0 0 1 13 4.5C37 29.4 24 38 24 38z" fill="#fff"/>', '#FF5A6A', '#E8364F', 56)}</span>
    <span class="body"><div class="nm">Repair</div><div class="ds">${full ? 'Your health is full' : 'Restore 20% health'}</div></span>
    <span class="price"><i class="coin-ico"></i>${healPrice}</span>`;
  heal.onclick = () => {
    if (run.coins < healPrice || run.healBought >= 2 || run.coreHp >= run.coreMax) return nope(heal);
    run.coins -= healPrice; run.healBought++;
    healLife(run);
    sfx.heal(); renderShop(); renderStats();
  };
  util.appendChild(heal);
  list.appendChild(util);
  const cp = shopPrice(run, 'container');
  const cont = document.createElement('button');
  cont.className = 'card mini' + (run.containerBought ? ' sold' : '') + (run.coins < cp ? ' cant' : '');
  cont.innerHTML = `<span class="ic">${tileIcon('<path d="M24 36s-11-6.8-13.7-13.6C8.2 17.3 11.5 12 16.6 12c2.9 0 5.2 1.6 7.4 4.4 2.1-2.8 4.4-4.4 7.4-4.4 5.1 0 8.4 5.3 6.3 10.4C35 29.2 24 36 24 36z" fill="#fff"/><path d="M24 18v12M18 24h12" stroke="#C2305A" stroke-width="3.5" stroke-linecap="round"/>', '#E0457A', '#C2305A', 56)}</span>
    <span class="body"><div class="nm">Time Crystal</div><div class="ds">+2 s on every timer, all run</div></span>
    <span class="price"><i class="coin-ico"></i>${cp}</span>`;
  cont.onclick = () => {
    if (run.containerBought || run.coins < cp) return nope(cont);
    run.coins -= cp; run.containerBought = true;
    run.timeCrystals = (run.timeCrystals || 0) + 1; recalc(run);
    sfx.heal(); renderShop(); renderStats();
  };
  // max health only grows through items and this: one Vital Core per shop
  const vp = shopPrice(run, 'vital');
  const vit = document.createElement('button');
  vit.className = 'card mini' + (run.vitalBought ? ' sold' : '') + (run.coins < vp ? ' cant' : '');
  vit.innerHTML = `<span class="ic">${tileIcon('<path d="M24 36s-11-6.8-13.7-13.6C8.2 17.3 11.5 12 16.6 12c2.9 0 5.2 1.6 7.4 4.4 2.1-2.8 4.4-4.4 7.4-4.4 5.1 0 8.4 5.3 6.3 10.4C35 29.2 24 36 24 36z" fill="#fff"/><path d="M24 18v12M18 24h12" stroke="#2E9A5A" stroke-width="3.5" stroke-linecap="round"/>', '#3CC878', '#2E9A5A', 56)}</span>
    <span class="body"><div class="nm">Vital Core</div><div class="ds">+20 max health, and heals 20</div></span>
    <span class="price"><i class="coin-ico"></i>${vp}</span>`;
  vit.onclick = () => {
    if (run.vitalBought || run.coins < vp) return nope(vit);
    run.coins -= vp; run.vitalBought = true; lifeChange(run, 20, true);
    sfx.heal(); renderShop(); renderStats();
  };
  util.appendChild(vit);
  shopOffers.forEach((o) => {
    const it = ITEM_BY_ID[o.id];
    const p = price(it);
    const b = document.createElement('button');
    // items cost coins AND a key: keys only come from play, so the shop can't be farmed with coins alone
    const noKey = !(run.keys > 0);
    b.className = 'card' + (o.sold ? ' sold' : '') + (run.coins < p || noKey ? ' cant' : '');
    b.innerHTML = cardHtml(it, `<span class="price"><i class="coin-ico"></i>${p} + <svg viewBox="0 0 24 24" class="key-ico"><circle cx="7" cy="12" r="5" fill="none" stroke="#FFD84D" stroke-width="3"/><path d="M12 12h10M18 12v5M21 12v3" stroke="#FFD84D" stroke-width="3"/></svg>1</span>`);
    b.onclick = () => {
      if (o.sold || run.coins < p) return nope(b);
      if (noKey) { toast('<div class="t-k">SHOP</div><div class="t-t">ITEMS NEED A KEY</div>', 1400); return nope(b); }
      run.coins -= p; run.keys--; o.sold = true; run.shopBuys++;
      const fresh = addItem(run, o.id);
      sfx.pick(); renderStrip();
      if (fresh.length) announceSets(fresh);
      announceSyns();
      checkUnlocks();
      renderShop();
    };
    list.appendChild(b);
  });
  for (const [i, c] of [...list.querySelectorAll('.card')].entries()) {
    if (animate) { c.style.animationDelay = (0.1 + i * 0.08) + 's'; c.classList.add('in'); } else c.style.opacity = 1;
  }
  const rp = shopPrice(run, 'reroll');
  const free = (run.freeRerolls || 0) > 0;
  $('rerollBtn').textContent = free ? 'REROLL FREE' : `REROLL ${rp}`;
  $('rerollBtn').disabled = !free && run.coins < rp;
  const ab = $('adRerollBtn');
  ab.style.display = run.adReroll ? 'none' : '';
  ab.innerHTML = `${ownsFull() ? '' : '<span class="ad-tag">AD</span> '}FREE REROLL`;
}
$('adRerollBtn').onclick = async () => {
  if (run.adReroll) return;
  if (!(await rewardedAd('reroll'))) return;
  run.adReroll = true;
  shopOffers = shopStock(run, SHOP_ITEMS).map((id) => ({ id, sold: false }));
  markSeen(shopOffers.map((o) => o.id));
  renderShop(true);
};
function nope(el) { el.animate([{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'none' }], { duration: 300 }); }
$('rerollBtn').onclick = () => {
  const rp = shopPrice(run, 'reroll');
  if (run.freeRerolls > 0) run.freeRerolls--;
  else { if (run.coins < rp) return; run.coins -= rp; run.shopRerolls++; }
  shopOffers = shopStock(run, SHOP_ITEMS).map((id) => ({ id, sold: false }));
  markSeen(shopOffers.map((o) => o.id));
  renderShop(true);
};
$('leaveShopBtn').onclick = () => { renderStrip(); finishRoom(); };

// ---------- end ----------
function endRun(won, quit = false) {
  if (st) run.bestCombo = Math.max(run.bestCombo || 0, st.bestCombo || 0);
  track('run_end', { won, quit, floor: run.floor, room: run.room, kind: run.kind, revived: !!run.revived, items: run.items.length });
  music.play('menu');
  const normal = run.kind === 'normal';
  const reachedFloor = Math.min(run.floorsMax, run.floor + (won ? 0 : 1));
  if (normal) {
    if (!won && !quit) save.losses++;
    if (won) save.wins++;
    save.bosses = (save.bosses || 0) + (run.bossesBeaten || []).length;
    save.best = Math.max(save.best, won ? run.floorsMax : run.floor + 1);
    saveKillsLive();
    checkUnlocks(true);
  }
  mode = 'over';
  hud(false);
  toastQueue.length = 0; clearTimeout(toastTimer); $('toast').classList.add('hidden');   // no leftover tip cards over the results
  save.current = null;
  markSeen(run.items);
  persist();
  $('overTitle').textContent = won ? 'VICTORY!' : quit ? 'RUN ENDED' : 'DEFEATED';
  $('overTitle').className = 'over-title' + (won ? ' win' : '');
  const syns = activeSynergies(run.items, run.active).map((id) => SYN_BY_ID[id].name);
  const def = run.floor < FLOORS.length ? roomDef(run) : null;
  $('overSub').textContent = won ? (run.floorsMax < FLOORS.length ? `You cleared all ${run.floorsMax} floors!` : 'The Heart has fallen!')
    : !def ? ''
    : quit ? `Ended on floor ${run.floor + 1}, ${def.type === 'boss' ? 'at the boss' : `room ${run.room + 1}`}`
    : def.type === 'boss' ? `Fell to ${BOSSES[run.bossOrder[run.floor]].name} on floor ${run.floor + 1}`
    : `Overrun on floor ${run.floor + 1}, room ${run.room + 1}`;
  // score: floors and bosses count most, then blocks, health left and synergies
  const score = (won ? run.floorsMax : run.floor) * 1000 + (run.bossesBeaten || []).length * 1500 + (run.totalKills || 0) * 5 + (won ? Math.round(1500 * Math.max(0, run.coreHp) / run.coreMax) : 0) + syns.length * 400;
  // Ascension: a win unlocks the next level
  if (won && run.kind === 'normal' && (run.asc || 0) >= (save.ascUnlocked || 0) && (save.ascUnlocked || 0) < ASCENSION.length) {
    save.ascUnlocked = (run.asc || 0) + 1; run.newUnlocks = [...(run.newUnlocks || []), { kind: 'asc', n: save.ascUnlocked }];
  }
  const today = new Date().toISOString().slice(0, 10);
  let best = '';
  if (normal) { if (score > (save.bestScore || 0)) { save.bestScore = score; best = 'NEW BEST!'; } }
  if (run.daily) { if (!save.daily || save.daily.date !== today || score > save.daily.score) { save.daily = { date: today, score }; best = 'BEST TODAY!'; } }
  persist();
  $('overStats').innerHTML = `<div><b>${score.toLocaleString()}</b><span>${best || 'SCORE'}</span></div><div><b>${won ? run.floorsMax : run.floor + 1}</b><span>FLOOR</span></div><div><b>${run.totalKills}</b><span>BLOCKS</span></div><div><b>${syns.length}</b><span>${syns.length ? 'SYNERGIES' : 'SYNERGIES'}</span></div>`;
  renderOwned($('overItems'), false);
  // account XP (levels.js): the bar fills from where it was, level-ups list what they unlocked
  {
    const lv0 = save.level || 1, xp0 = save.xp || 0, gain = runXp(run, won), ups = addXp(save, gain, LEVEL_SKINS);
    persist();
    const pct = (lv, xp) => Math.min(100, (xp / xpFor(lv)) * 100).toFixed(1);
    $('overXp').innerHTML = `<div class="xp-row"><b class="xp-lv">LV ${lv0}</b><div class="xp-bar"><i style="width:${pct(lv0, xp0)}%"></i></div><span>+${gain} XP</span></div>`
      + ups.map((u) => `<div class="lvl-up"><b>LEVEL ${u.level}!</b>${u.got.length ? '<span>' + u.got.join(' · ') + '</span>' : ''}</div>`).join('');
    const bar = $('overXp').querySelector('.xp-bar i'), lab = $('overXp').querySelector('.xp-lv');
    setTimeout(() => {
      bar.style.width = (ups.length ? 100 : pct(save.level, save.xp)) + '%';
      if (ups.length) setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0%'; lab.textContent = 'LV ' + save.level; void bar.offsetWidth; bar.style.transition = ''; bar.style.width = pct(save.level, save.xp) + '%'; sfx.pick(); }, 900);
    }, 400);
  }
  // where the damage came from, biggest first
  const by = run.dmgBy || {}, tot = Object.values(by).reduce((a, b) => a + b, 0);
  $('overDmg').innerHTML = tot > 0 ? '<div class="sub-h">DAMAGE</div>' + Object.entries(by).filter(([, v]) => v / tot >= 0.005).sort((a, b) => b[1] - a[1]).map(([k, v]) => {
    const [name, col] = DMG_LABEL[k] || [k, '#fff'], pct = Math.round((v / tot) * 100);
    return `<div class="dmg-row"><span>${name}</span><i><b style="width:${Math.max(2, pct)}%;background:${col}"></b></i><em>${pct}%</em></div>`;
  }).join('') : '';
  $('overUnlocks').innerHTML = (run.newUnlocks || []).map((u) => u.kind === 'asc'
    ? `<div class="u"><div><div class="k">NEW CHALLENGE</div><div class="n">Ascension ${u.n}: ${ASCENSION[u.n - 1]}</div></div></div>`
    : u.kind === 'floor'
    ? `<div class="u"><div><div class="k">NEW FLOOR</div><div class="n">${FLOORS[u.floor].name}</div></div></div>`
    : `<div class="u">${iconSvg(ITEM_BY_ID[u.id], 34)}<div><div class="k">NEW ITEM</div><div class="n">${ITEM_BY_ID[u.id].name}</div></div></div>`).join('');
  $('overSeed').textContent = (run.daily ? 'DAILY · ' : run.custom ? 'SEEDED · ' : '') + 'SEED ' + seedToStr(run.seed) + (normal ? '' : ' · no unlocks');
  $('againBtn').textContent = won ? 'PLAY AGAIN' : 'TRY AGAIN';
  show('overScreen');
  if (won) { fx.confettiBurst(); sfx.set(); }
  void reachedFloor;
}

// ---------- codex ----------
function openCodex() {
  mode = 'codex';
  show('codexScreen');
  $('codexCount').textContent = `${save.seen.length} discovered · ${ITEMS.filter((i) => isUnlocked(i.id)).length}/${ITEMS.length} unlocked`;
  const grid = $('codexGrid');
  grid.innerHTML = '';
  for (const it of ITEMS) {
    const b = document.createElement('button');
    const unlocked = isUnlocked(it.id), seen = unlocked && save.seen.includes(it.id);
    b.className = seen ? '' : unlocked ? 'unk' : 'lock';
    b.innerHTML = seen ? iconSvg(it, 48) : unlocked ? '?' : LOCK_ICON;
    b.onclick = () => {
      $('codexDetail').innerHTML = seen
        ? `${it.name} ${it.tags.map((t) => `<span class="chip" style="background:${TAGS[t].color}">${TAGS[t].name}</span>`).join(' ')}<small>${it.desc}${ITEM_NEEDS[it.id] ? ` <i>(offered once you have ${ELEMENT_OF[ITEM_NEEDS[it.id]]})</i>` : ''}</small>`
        : unlocked ? 'Undiscovered<small>Find this item in a run to learn what it does.</small>'
          : `Locked<small>${UNLOCK_HINT[it.id]}</small>`;
    };
    grid.appendChild(b);
  }
  $('codexDetail').textContent = 'Tap an item';
  $('codexSets').innerHTML = setsPanel({ catalog: true });
  codexTab('items');
}
function codexTab(which) {
  const sets = which === 'sets';
  $('tabItems').classList.toggle('on', !sets); $('tabSets').classList.toggle('on', sets);
  $('codexGrid').style.display = sets ? 'none' : '';
  $('codexDetail').style.display = sets ? 'none' : '';
  $('codexCount').style.display = sets ? 'none' : '';
  $('codexSets').style.display = sets ? '' : 'none';
  const syn = which === 'syn';
  $('tabSyn').classList.toggle('on', syn);
  if (syn) { $('tabItems').classList.remove('on'); $('codexGrid').style.display = 'none'; $('codexDetail').style.display = 'none'; $('codexCount').style.display = 'none'; }
  $('codexSyn').style.display = syn ? '' : 'none';
  if (syn) $('codexSyn').innerHTML = `<div class="codex-count">${save.synergies.length} / ${SYNERGIES.length} discovered</div>` + SYNERGIES.map((sy) => synHtml(sy, false, save.synergies.includes(sy.id))).join('');
}
$('tabItems').onclick = () => codexTab('items');
$('tabSets').onclick = () => codexTab('sets');
$('tabSyn').onclick = () => codexTab('syn');

function synHtml(sy, on, known = true) {
  const recipe = sy.needs.map((g) => g.any.map((id) => (known ? iconSvg(ITEM_BY_ID[id], 24) : '')).join('<span class="or">or</span>') + (g.n > 1 ? ` ×${g.n}` : '')).join('<span class="plus">+</span>');
  return `<div class="syn ${on ? 'on' : ''} ${sy.god ? 'god' : ''} ${sy.evo ? 'evo' : ''} ${known ? '' : 'unk'}"${sy.evo ? ` style="--evo:${sy.color}"` : ''}><div class="sn">${sy.evo ? '<small>BALL EVOLUTION</small> ' : ''}${known ? sy.name : '???'}</div>
    <div class="sd">${known ? sy.desc : 'Undiscovered. Hint: needs ' + ITEM_BY_ID[sy.needs[0].any[0]].name + '…'}</div>${known ? `<div class="rec">${recipe}</div>` : ''}</div>`;
}

// ---------- events → juice ----------
const C = { mint: '#35E0B8', coral: '#FF6A4D', gold: '#FFC83D', fire: '#FF8A2E', white: '#FFFFFF', storm: '#B57CFF', blue: '#8FB4FF', green: '#22C97E', ice: '#9BE3FF' };
const MAZE_TIPS = {
  stack: ['STACKED BLOCKS', 'Some blocks sit on top of another one. Break the top block and the one underneath is left behind.'],
  maze: ['PAD MAZE', 'Aim along the maze line until the pads light up: your volley bounces pad to pad and doubles at every ring. Other shots pass straight through.'],
  ring_x3: ['TRIPLE RING', 'Makes 2 copies instead of 1.'],
  ring_fire: ['FIRE RING', 'Copies, and sets the balls on fire.'],
  ring_ice: ['ICE RING', 'Copies, and gives the balls frost.'],
  ring_storm: ['STORM RING', 'Copies, and charges the balls with lightning.'],
  ring_gold: ['GOLD RING', 'Copies like a ×2 ring, and pays coins as balls pass (up to 6 per room).'],
};
// one broken effect must never stop the queue from clearing (that piled events up until the app died)
function handleEvents(s, live) {
  try { handleEventList(s, live); } catch (err) { if (!handleEvents.warned) { handleEvents.warned = true; console.error('effect error', err); } }
  s.events.length = 0;
}
function handleEventList(s, live) {
  for (const e of s.events) {
    try { switch (e.t) {
      case 'shot': if (live) sfx.shot(); fx.burst(e.x, e.y - 10, C.mint, 2, 80, 3, 0.25); break;
      case 'gate': if (live) sfx.gate(); if (Math.random() < 0.35) fx.burst(e.x, e.y, e.div ? C.coral : C.blue, 2, 90, 3, 0.3); break;
      case 'pdie': fx.burst(e.x, e.y, e.burn ? C.fire : e.frost ? C.ice : C.mint, 4, 110, 3.5, 0.4); break;   // silent: balls fade all the time
      case 'edie': if (e.block) {
        const [b1, b2] = blockColors(e.block); fx.chunks(e.x, e.y, b1, b2, e.cause === 'end' ? 5 : e.big ? 12 : 7); fx.burst(e.x, e.y, '#FFFFFF', e.big ? 8 : 3, e.big ? 220 : 140, 3, 0.25); if (live) sfx.pop(e.block);
        // hit-stop: a big block or a boss part freezes the game for a blink, with a ring and a kick of shake
        if (e.big && live && timeScale === 1 && e.cause !== 'end') { timeScale = 0.12; slowT = 0.07; fx.addShake(4); fx.ring(e.x, e.y, 46, '#FFFFFF', 0.25, 6); }
        break;
      }
      case 'roomClear': if (live) { timeScale = 0.25; slowT = 0.9; fx.flash = 0.35; fx.ring(e.x, e.y, 160, '#FFE16B', 0.7, 10); fx.burst(e.x, e.y, '#FFE16B', 40, 360, 5, 0.9); fx.confettiBurst(); sfx.fieldClear && sfx.fieldClear(); vibrate([30, 30, 60]); } break;
        fx.burst(e.x, e.y, e.type === 'warded' ? C.storm : C.coral, e.cause === 'end' ? 8 : 5, e.cause === 'end' ? 240 : 120, 4, 0.45); if (live) sfx.pop(); break;
      case 'clash': if (live) sfx.clash(); break;
      case 'boom': {
        const col = e.cause === 'enemy' ? C.storm : e.cause === 'ice' ? C.ice : e.cause === 'thorn' ? '#F2557A' : C.fire;
        fx.ring(e.x, e.y, e.r, col, 0.35, 6); fx.burst(e.x, e.y, col, 6, 160, 4, 0.4); if (live) sfx.boom();
        break;
      }
      case 'chill': if (e.r > 100 || Math.random() < 0.4) fx.ring(e.x, e.y, Math.min(e.r, 260), C.ice, 0.4, 4); break;
      case 'freeze': fx.flash = 0.35; fx.text(W / 2, 520, 'FREEZE!', C.ice, 34); if (live) sfx.zap(); break;
      case 'zap': fx.zap(e.pts); if (live) sfx.zap(); break;
      case 'dmgNum': if (!QUALITY.low || Math.random() < 0.4) fx.text(e.x + (Math.random() - 0.5) * 14, e.y, String(e.n), e.n >= 8 ? '#FF7AD9' : '#FFE16B', 14 + Math.min(10, e.n), 0.5); break;
      case 'comboMile': if (live) { addCallout({ 25: 'NICE!', 50: 'SMASHING!', 100: 'UNSTOPPABLE!', 200: 'GODLIKE!' }[e.n] || 'COMBO!', e.x, e.y - 30, e.n >= 100 ? 36 : 30); fx.burst(e.x, e.y, '#FFD84D', 14 + e.n / 10, 260, 4, 0.6); sfx.coin(); if (e.n >= 50) vibrate(25); } break;
      case 'trick': if (live) { addCallout(e.k >= 8 ? 'INSANE SHOT!' : 'TRICK SHOT!', e.x, e.y - 24, 26); fx.ring(e.x, e.y, 60, '#7FD8FF', 0.4, 5); sfx.coin(); } break;
      case 'crit': if (live) { addCrit(e.x, e.y, e.n); if (e.n >= 20) fx.shake = Math.max(fx.shake || 0, 4); } break;
      case 'levelUp': if (live) { pendingLvl++; sfx.set(); vibrate(30); } break;
      case 'fever': if (run) run.fevers = (run.fevers || 0) + 1; if (live && !save.tipFever) { save.tipFever = true; persist(); toast('<b>FEVER!</b> 5 s of double damage and double coins. Keep your hits chaining to fill the bar again.', 3800); } if (live) { fx.flash = 0.3; fx.confettiBurst(); timeScale = 0.35; slowT = 0.35; sfx.fieldClear && sfx.fieldClear(); vibrate([20, 40, 20, 40, 60]); } break;
      case 'timePlus': fx.text(e.x || 270, (e.y || 500) - 10, `+${e.n}s`, '#FFB0C8', 22); break;
      case 'timeUp': if (live) banner('TIME', "TIME'S UP!", 'The run is over', 'boss', 1600); break;
      case 'blockHit': if (live) sfx.hit(e.mat); break;
      case 'ping': fx.burst(e.x, e.y, '#E6EAFF', 2, 80, 2, 0.15); break;
      case 'blink': fx.burst(e.x, e.y, '#F06AE6', 6, 90, 3, 0.3); fx.burst(e.x2, e.y2, '#F06AE6', 6, 90, 3, 0.3); break;
      case 'swallow': fx.burst(e.x, e.y, '#9A5CFF', 4, 60, 3, 0.3); break;
      case 'absorbed': fx.burst(e.x, e.y, '#3A2A5A', 3, 60, 3, 0.25); break;
      case 'weak': fx.text(e.x, e.y - 22, e.kind === 'melt' ? 'MELT ×2' : 'QUENCH ×2', e.kind === 'melt' ? '#FF9A4A' : '#8FE0FF', 15, 0.6); break;
      case 'quake': fx.addShake(16); fx.text(W / 2, 470, e.fire ? 'MAGMA QUAKE!' : 'EARTHQUAKE!', e.fire ? '#FF8A2E' : '#E8C48A', 30, 0.9); if (live) { sfx.shock(); vibrate([30, 30, 60]); } break;
      case 'spread': if (!QUALITY.low || Math.random() < 0.4) fx.burst(e.x, e.y, '#FF8A2E', 4, 70, 3, 0.35); break;
      case 'mazeTired': fx.text(W / 2, 520, e.lvl === 2 ? `MAZE WORN OUT · ${e.pct}%` : `MAZE TIRING · ${e.pct}%`, e.lvl === 2 ? '#FF7A8C' : '#FFC83D', 24, 1.6); break;
      case 'partHit': fx.text(e.x, e.y - 26, '-' + e.n, '#FF5A6A', 26, 0.8); fx.addShake(5); break;
      case 'pop': fx.burst(e.x, e.y, '#FF6B6B', 3, 80, 2.5, 0.2); break;
      case 'ceil': break;
      case 'mazeRing': if (!QUALITY.low || Math.random() < 0.4) fx.text(e.x, e.y - 14, '×' + e.n, '#FFE16B', 15, 0.4); if (Math.random() < 0.4) fx.burst(e.x, e.y, '#FFC83D', 3, 80, 3, 0.25); if (live) sfx.ring(st ? (st.mazeMade || 0) >> 2 : 0); break;
      case 'mazeIn': if (Math.random() < 0.5) fx.ring(e.x, e.y, 22, '#FFC83D', 0.2, 3); break;
      case 'barHit': fx.burst(e.x, e.y, '#7CFFD0', 3, 90, 3, 0.25); if (live) sfx.pad(); break;
      case 'floorBounce': fx.burst(e.x, e.y, '#FFFFFF', 2, 60, 2.5, 0.2); break;
      case 'combo': {
        const c = COMBOS.find((q) => q.id === e.id);
        fx.burst(e.x, e.y, c.color, 10, 160, 4, 0.5); fx.ring && fx.ring(e.x, e.y, e.r, c.color);
        if (live && run && !(run.combosSeen || []).includes(e.id)) {
          run.combosSeen = [...(run.combosSeen || []), e.id];
          toast(`<div class="t-k">BULLET COMBO</div><div class="t-t" style="color:${c.color}">${c.name.toUpperCase()}</div><div class="t-d">${c.desc}</div>`, 2600);
        }
        break;
      }
      case 'strike': fx.zap([[e.x + 20, 0], [e.x, e.y]]); fx.ring(e.x, e.y, 50, C.storm, 0.3, 6); fx.addShake(3); break;
      case 'warnCol': if (live) sfx.warn(); break;
      case 'column': fx.addShake(7); fx.burst(e.x, 600, C.storm, 14, 260, 5, 0.5); if (live) { sfx.zap(); sfx.boom(); vibrate(30); } break;
      case 'burst': fx.addShake(4); break;
      case 'lucky': fx.text(e.x, e.y - 24, 'LUCKY!', '#5CFF9D', 22); break;
      case 'secondwind': if (live) { fx.addShake(8); sfx.heal(); } break;
      case 'breach': fx.burst(e.x, DANGER_Y, '#FF5A6A', 12, 200, 5, 0.5); fx.ring(e.x, DANGER_Y, 40, '#FF5A6A', 0.35, 5); break;
      case 'heartLost': if (live) { fx.addShake(10); sfx.leak(); vibrate(60); fx.text(W / 2, DANGER_Y - 30, `-${e.n.toLocaleString()}`, '#FF5A6A', 30, 0.9); restartAnim($('core'), 'hit'); } break;
      case 'volley': if (live) sfx.shot(); break;
      case 'fieldClear': if (live) { fx.text(W / 2, 470, 'FIELD CLEAR!', '#FFE16B', 34, 1.2); fx.text(W / 2, 512, `+${e.n} COINS`, '#FFC83D', 22, 1.2); fx.confettiBurst && e.k === 1 && fx.confettiBurst(); sfx.fieldClear(); vibrate(25); } break;
      case 'newRow': if (live) sfx.row(); break;
      case 'slam': if (live) { fx.addShake(14); sfx.shock(); vibrate(40); } break;
      case 'bossHeal': fx.text(st ? st.fort.x : W / 2, FORT_Y + 40, '+' + e.n, '#5CFF9D', 26, 0.8); if (live) sfx.heal(); break;
      case 'unstack': fx.burst(e.x, e.y, '#E6EAFF', 6, 120, 3, 0.35); if (live) sfx.block(); break;
      case 'intent': {   // the boss's move happens: its name pops at the boss, with a sound for the quiet ones
        const it = INTENTS[e.k];
        if (it) fx.text(st ? st.fort.x : W / 2, FORT_Y + 64, it.label + '!', it.color, 24, 0.9);
        if (live) { if (e.k === 'guard' || e.k === 'fortify') sfx.clash(); else if (e.k === 'summon') sfx.row(); else if (e.k === 'shuffle') sfx.zap(); }
        break;
      }
      case 'turn': if (live && e.step > 0) sfx.block(); break;
      case 'pushBack': fx.text(e.x, e.y - 20, 'PUSH BACK', '#7FE0FF', 18, 0.6); break;
      case 'secondwindX': if (live) { toast('<div class="t-k">SECOND WIND</div><div class="t-t" style="color:#5CFF9D">STILL STANDING!</div>', 2000); sfx.heal(); fx.flash = 0.6; } break;
      case 'fortHit':
        fx.burst(e.x, FORT_Y, C.white, e.big ? 12 : 2, e.big ? 220 : 120, 4, 0.35);
        if (e.big) { fx.text(e.x, FORT_Y + 10, '-' + Math.round(e.dmg), C.gold, 30); fx.addShake(6); }
        if (live) sfx.fortHit(e.big);
        break;
      case 'fortDown':
        fx.flash = 1; fx.addShake(18);
        for (let i = 0; i < 10; i++) fx.burst(40 + i * 50, 60 + Math.random() * 100, i % 2 ? C.coral : C.gold, 14, 320, 6, 0.9, 400);
        fx.confettiBurst();
        if (live) { sfx.fortDown(); vibrate([40, 40, 80]); timeScale = 0.25; slowT = 0.9; }
        break;
      case 'leak':
        fx.addShake(10); fx.vignette = 1; fx.text(e.x, LEAK_Y - 14, '-' + e.dmg, '#FF5A6A', 30);
        fx.burst(e.x, LEAK_Y, '#FF5A6A', 10, 200, 5, 0.5);
        if (live) { sfx.leak(); vibrate(60); }
        break;
      case 'block': fx.ring(e.x, LEAK_Y, 40, '#1FB8D6', 0.4, 6); fx.text(e.x, LEAK_Y - 14, 'BLOCKED', '#7FF0FF', 20); if (live) sfx.block(); break;
      case 'coin': fx.text(e.x, e.y - 20, '+' + e.n, C.gold, 22); if (live) sfx.coin(); break;
      case 'champ': fx.ring(e.x, CANNON_Y - 40, 90, C.gold, 0.5, 8); fx.text(e.x, CANNON_Y - 100, 'CHAMPION!', C.gold, 32, 1.1); fx.addShake(5); if (live) sfx.champ(); break;
      case 'warn': if (live) sfx.warn(); break;
      // machine bosses
      case 'coreWarn': fx.text(e.x, FORT_Y + 70, 'GATE OPENING', '#FFE16B', 20, 0.8); if (live) sfx.warn(); break;
      case 'coreHit': fx.burst(e.x, FORT_Y - 10, '#FFE16B', 6, 180, 4, 0.4); break;
      case 'coreExposed':
        fx.text(e.x, FORT_Y + 70, 'CORE EXPOSED!', '#FFE16B', 28, 1.2); fx.ring(e.x, FORT_Y - 30, 90, '#FFE16B', 0.5, 8);
        if (live) { sfx.champ(); vibrate(30); }
        break;
      case 'podDown': {
        const it = INTENTS[e.intent];
        if (!e.name) { fx.burst(e.x, e.y, '#E6F6FF', 12, 180, 4, 0.5); if (live) sfx.block(); break; }
        fx.burst(e.x, e.y, '#FFB35C', 22, 260, 6, 0.7); fx.addShake(12);
        fx.text(e.x, e.y + 40, `${e.name.toUpperCase()} DOWN`, '#FFE16B', 24, 1.2);
        if (it) fx.text(e.x, e.y + 66, e.regrow ? `no ${it.label} for now` : `no more ${it.label}`, '#FFFFFF', 16, 1.4);
        if (live) { sfx.fortDown(); vibrate([30, 30, 60]); }
        break;
      }
      case 'plates': fx.burst(e.x, e.y, '#C9A27A', 10, 140, 4, 0.4); if (live) sfx.block(); break;
      case 'bossTrans': {   // a machine changes form: it shudders, stone and splinters rain off it, a roar
        if (live) { timeScale = 0.3; slowT = 0.5; vibrate([20, 30, 60]); }   // a hit-stop beat that marks the new phase
        const T = THEMES[st.def.theme % THEMES.length], [c1, c2] = [T.boss[0], T.boss[1]];
        fx.addShake(16); fx.flash = 0.35;
        for (let k = 0; k < 9; k++) fx.chunks(e.x + (Math.random() - 0.5) * 220, FORT_Y - 30 - Math.random() * 90, k % 2 ? c1 : '#A3ACBE', c2, 5);
        fx.ring(e.x, FORT_Y - 40, 160, '#FFE16B', 0.6, 10);
        if (live) { sfx.shock(); setTimeout(() => sfx.warn(), 180); vibrate([60, 40, 90]); }
        break;
      }
      case 'hatch': fx.text(e.x, FORT_Y + 90, `${e.n} EGG${e.n > 1 ? 'S' : ''} HATCHED`, '#FFB35C', 20, 1); if (live) sfx.row(); break;
      case 'discharge': fx.flash = 0.25; fx.ring(e.x, FORT_Y - 30, 120, '#9FB4FF', 0.5, 8); fx.text(e.x, FORT_Y + 80, 'CORE DISCHARGING!', '#9FB4FF', 22, 1); if (live) sfx.zap(); break;
      case 'swap': fx.ring(e.x, FORT_Y - 30, 110, '#FFE16B', 0.4, 6); if (live) sfx.clash(); break;
      case 'partBack': fx.burst(e.x, e.y, '#7CF29A', 12, 160, 4, 0.5); if (e.name) fx.text(e.x, e.y + 40, `${e.name.toUpperCase()} REBUILT`, '#7CF29A', 18, 1); if (live) sfx.heal(); break;
      case 'phase':
        fx.addShake(8); fx.ring(st ? st.fort.x : W / 2, FORT_Y - 40, 220, '#C9A8FF', 0.5, 8);
        if (live) sfx.shock();
        break;
      case 'pickupSpawn': if (live) sfx.coin(); break;
      case 'pickup': {
        const SH = { dmg: ['+10% DAMAGE', '#FF9A7A'], rate: ['+0.3 FIRE RATE', '#FFE36B'], spd: ['+7% SPEED', '#8FE8FF'] };
        const txt = e.type === 'shard' ? SH[e.stat][0] : e.type === 'clover' ? '+1 LUCK' : e.type === 'key' ? '+1 KEY' : `+${e.amount} COINS`;
        const col = e.type === 'shard' ? SH[e.stat][1] : e.type === 'clover' ? '#7CF29A' : e.type === 'key' ? '#FFD84D' : C.gold;
        fx.ring(e.x, e.y, 60, col, 0.45, 8); fx.burst(e.x, e.y, col, 16, 220, 5, 0.6); fx.text(e.x, e.y - 30, txt, col, 28, 1.2);
        if (live) { sfx.coin(); sfx.pick(); updateHud(); }
        break;
      }
      case 'warnCurse': if (live) sfx.warn(); break;
      case 'curse': fx.ring(e.x, e.y, 90, '#A846FF', 0.45, 7); fx.burst(e.x, e.y, '#A846FF', 10, 160, 4, 0.5); if (live) sfx.zap(); break;
      case 'warnStun': if (live) sfx.warn(); break;
      case 'stun': fx.addShake(12); fx.ring(st ? st.cannon.x : W / 2, CANNON_Y, 120, '#FFE16B', 0.5, 8); if (live) { sfx.shock(); vibrate(80); } break;
      case 'bzap': fx.zap(e.pts, true); fx.addShake(5); if (live) sfx.zap(); break;
      case 'shieldBreak': fx.burst(e.x, FORT_Y + 40, '#C9A8FF', 24, 260, 5, 0.6); fx.text(e.x, FORT_Y + 80, 'SHIELD BROKEN!', '#C9A8FF', 24); fx.addShake(6); if (live) sfx.boom(); break;
      case 'shieldUp': if (live) sfx.block(); break;
      case 'forge': fx.ring(e.x, e.y, 70, C.gold, 0.4, 7); fx.burst(e.x, e.y, '#FFB347', 14, 200, 5, 0.5); fx.text(e.x, e.y - 50, 'TITAN!', C.gold, 24); if (live) sfx.champ(); break;
      case 'active': {
        const a = ITEM_BY_ID[e.id];
        if (live && a) { fx.text(W / 2, CANNON_Y - 130, a.name.toUpperCase() + '!', C.gold, 30, 1.1); sfx.champ(); vibrate(40); }
        break;
      }
      case 'meteor': fx.flash = 0.5; fx.addShake(16); fx.ring(e.x, e.y, 150, '#FF8A2E', 0.55, 12); fx.burst(e.x, e.y, '#FF8A2E', 40, 380, 7, 0.8, 200); if (live) { sfx.boom(); sfx.shock(); } break;
      case 'boost': if (Math.random() < 0.3) fx.ring(e.x, e.y, 36, '#7CFFD0', 0.25, 4); if (live) sfx.gate(); break;
      case 'miss': fx.burst(e.x, FORT_Y - 20, '#9AA6C8', 4, 60, 3, 0.4); break;
      case 'locked': fx.text(e.x, e.y - 34, 'NEED A KEY', '#FFD84D', 18, 0.9); if (live) sfx.block(); break;
      case 'chestOpen': fx.ring(e.x, e.y, 70, C.gold, 0.5, 8); fx.burst(e.x, e.y, C.gold, 30, 260, 5, 0.7, 200); fx.text(e.x, e.y - 40, 'CHEST OPENED!', C.gold, 26, 1.3); if (live) { sfx.set(); vibrate(40); } break;
      case 'wall': if (Math.random() < 0.25) fx.burst(e.x, e.y, '#FFFFFF', 3, 90, 2.5, 0.25); break;
      case 'crystal': fx.burst(e.x, e.y, '#C9A8FF', 24, 260, 5, 0.6); fx.ring(e.x, e.y, 60, '#C9A8FF', 0.4, 7); if (live) { sfx.boom(); sfx.coin(); } break;
      case 'crystalHit': if (Math.random() < 0.4) fx.burst(e.x, e.y, '#E9DBFF', 3, 80, 3, 0.3); if (live) sfx.clash(); break;
      case 'wrong': fx.text(e.x, e.y - 30, 'WRONG ORDER!', '#FF7A8C', 22); fx.addShake(4); if (live) sfx.leak(); break;
      case 'puzzleDone': fx.flash = 0.6; fx.confettiBurst(); if (live) sfx.fortDown(); break;
      case 'puzzleFail': if (live) sfx.lose(); break;
      case 'formStep': fx.addShake(2); if (live) sfx.fortHit(false); break;
      case 'enemyHeal': fx.ring(e.x, e.y, 80, '#5CD68A', 0.4, 4); break;
      case 'summon': fx.ring(e.x, e.y, 40, '#9A7CFF', 0.35, 4); break;
      case 'mortar': if (live) sfx.shot(); break;
      case 'chargeWarn': fx.text(e.x, e.y - 24, '!', '#FF9A3D', 30, 0.8); if (live) sfx.warn(); break;
      case 'shieldBlock': if (Math.random() < 0.3) fx.burst(e.x, e.y, '#E6E9EF', 3, 80, 3, 0.25); break;
      case 'glance': if (Math.random() < 0.4) fx.ring(e.x, e.y, 18, '#FFFFFF', 0.2, 3); break;
      case 'fortBurn': if (Math.random() < 0.5) fx.burst(s.fort.x + (Math.random() - 0.5) * s.fort.w, FORT_Y - 30, '#FF8A2E', 3, 70, 3, 0.4, -60); break;
      case 'portal': fx.ring(e.x, e.y, 34, '#7FD0FF', 0.25, 4); fx.ring(e.x2, e.y2, 34, '#FFB347', 0.25, 4); if (live && Math.random() < 0.3) sfx.zap(); break;
      case 'switch': fx.ring(e.x, e.y, 60, '#35E0B8', 0.4, 6); fx.text(e.x, e.y - 26, 'DOOR OPEN!', '#35E0B8', 20); if (live) { sfx.block(); sfx.coin(); } break;
      case 'absorb': fx.burst(e.x, e.y, '#8E97AA', 3, 60, 2.5, 0.3); break;
      case 'tunnel': {
        const now = performance.now() / 1000; s.tunFlash = s.tunFlash || {}; s.tunFlash[0] = s.tunFlash[1] = now + 0.15;
        if (Math.random() < 0.35) { fx.ring(e.x, e.y, 26, e.id ? '#FFB347' : '#7FD0FF', 0.25, 4); fx.ring(e.x2, e.y2, 26, e.id ? '#7FD0FF' : '#FFB347', 0.25, 4); }
        if (live && Math.random() < 0.3) sfx.zap();
        break;
      }
      case 'boltPop': fx.burst(e.x, e.y, e.kind === 'acid' ? '#B8FF7A' : e.kind === 'crate' ? '#C8913A' : '#FFE0B8', 8, 140, 3.5, 0.35); if (live) sfx.clash(); break;
      case 'turretShot': fx.ring(e.x, e.y + 16, 16, '#FF8A5A', 0.2, 4); if (live) sfx.turret(); break;
      case 'caveIn': fx.addShake(3); if (live) sfx.clash(); break;
      case 'boltHit': fx.ring(e.x, e.y, 40, '#FF5A6A', 0.3, 6); fx.text(e.x, e.y - 30, '-' + e.n, '#FF7A8C', 22); fx.addShake(5); if (live) { sfx.leak(); vibrate(40); } break;
      case 'boltMiss': fx.burst(e.x, e.y, '#8E97AA', 4, 70, 2.5, 0.3); break;
      case 'boltLand': fx.burst(e.x, e.y, '#C8913A', 8, 110, 3, 0.35); fx.addShake(2); if (live) sfx.fortHit(false); break;
      case 'ramHit': fx.addShake(9); fx.flash = 0.25; if (live) { sfx.boom(); vibrate(60); } break;
      case 'wallUp': fx.ring(e.x, e.y, 60, '#7FB2FF', 0.35, 5); if (live) sfx.block(); break;
      case 'lay': fx.ring(e.x, FORT_Y + 40, 60, '#FFD08A', 0.35, 5); break;
      case 'twinWait': fx.text(e.x, e.y - 30, 'THE OTHER ONE - QUICK!', '#FFE16B', 18, 1.4); break;
      case 'overheat': fx.ring(e.x, FORT_Y, 140, '#FF6A1A', 0.6, 10); fx.burst(e.x, FORT_Y + 20, '#FFB347', 40, 300, 5, 0.8); fx.text(e.x, FORT_Y + 90, 'OVERHEAT! -' + e.n, '#FFC83D', 28, 1.4); fx.addShake(12); fx.flash = 0.4; if (live) { sfx.boom(); sfx.fortDown(); vibrate([60, 40, 90]); } break;
      case 'conduct': fx.zap([[e.x, e.y], [e.x2, e.y2]]); if (e.n) fx.text(e.x2, e.y2 + 60, '-' + e.n, '#FFE16B', 22); if (live) sfx.zap(); break;
      case 'bolt': fx.zap([[e.x, e.y0], [e.x, (e.y0 + e.y1) / 2], [e.x, e.y1]]); fx.ring(e.x, e.y1 - 40, 50, '#FFE16B', 0.25, 6); fx.flash = 0.2; if (live) sfx.shock(); break;
      case 'freeze': fx.flash = 0.15; if (live) sfx.block(); break;
      case 'burst': fx.ring(e.x, e.y, 80, '#FFD84D', 0.45, 8); fx.burst(e.x, e.y, '#FFB020', 30, 260, 5, 0.6); fx.text(e.x, e.y - 40, 'BURST! -' + e.n, '#FFD84D', 24, 1.2); fx.addShake(8); if (live) { sfx.boom(); vibrate(60); } break;
      case 'boulderBack': fx.ring(e.x, e.y, 50, '#FFE16B', 0.3, 6); fx.text(e.x, e.y - 30, 'RETURN!', '#FFE16B', 20); if (live) sfx.fortHit(true); break;
      case 'boulderHit': fx.burst(e.x, e.y + 20, '#C9B8A0', 30, 260, 6, 0.7); fx.text(e.x, e.y + 70, '-' + e.n, '#FFE16B', 26, 1.2); fx.addShake(12); if (live) { sfx.boom(); vibrate([50, 30, 70]); } break;
      case 'darkness': if (live) sfx.warn(); break;
      case 'hands': if (live) sfx.warn(); break;
      case 'pulse': fx.addShake(4); if (live) sfx.fortHit(true); break;
      case 'echo': break;
      case 'spiked': fx.burst(e.x, e.y, '#FF4A5A', 5, 110, 3, 0.3); if (live) sfx.clash(); break;
      case 'padHit': st && (st.padFlash = st.padFlash || {}, st.padFlash[e.top ? 'T' : e.left ? 'L' : 'R'] = performance.now() / 1000 + 0.12); if (live) sfx.pad(); break;
      case 'arena': break;
      case 'wardPop': fx.ring(e.x, e.y, 22, '#F2557A', 0.25, 4); break;
      case 'crate': {
        const col = e.style === 'hedge' ? '#7CD86A' : e.style === 'ice' ? '#CFEFFF' : e.style === 'flesh' ? '#FF7FA8' : '#E0A35A';
        fx.burst(e.x, e.y, col, 16, 220, 5, 0.55, 300); fx.ring(e.x, e.y, 46, col, 0.3, 5);
        fx.text(e.x, e.y - 20, '+' + (2 + (st ? st.def.floor : 0)), C.gold, 20);
        if (live) { sfx.boom(); sfx.coin(); }
        break;
      }
      case 'bump': if (Math.random() < 0.3) fx.ring(e.x, e.y, 30, '#FF9AD5', 0.25, 4); if (live) sfx.block(); break;
      case 'regrow': fx.burst(e.x, e.y, '#FF7FA8', 8, 100, 4, 0.4); break;
      case 'shock': fx.addShake(8); if (live) { sfx.shock(); vibrate(30); } break;
      case 'split': if (Math.random() < 0.5) fx.burst(e.x, e.y, C.green, 2, 70, 3, 0.3); break;
      case 'pod': fx.ring(e.x, e.y, 46, C.green, 0.35, 5); fx.burst(e.x, e.y, C.green, 8, 160, 4, 0.4); break;
      case 'heal': fx.text(70, LEAK_Y + 6, '+1', '#5CFF9D', 24); if (live) sfx.heal(); break;
      case 'enrage': if (live) { toast(`<div class="t-k">${e.name ? e.name.toUpperCase() : 'THE BOSS'} IS</div><div class="t-t" style="color:#FF6A4D">ENRAGED</div><div class="t-d">It uses its strongest move over and over now. Finish it quickly.</div>`, 2400); vibrate([40, 40, 80]); } break;
      case 'enrageWarn': if (live) toast('<div class="t-k">15 SECONDS</div><div class="t-t" style="color:#FFC83D">UNTIL IT ENRAGES</div>', 2000); break;
      case 'staggered': if (live) { addCallout('STAGGERED', e.x, 210, 26); sfx.clash && sfx.clash(); } break;
      case 'meltdown': if (live) { addCallout('MELTDOWN!', e.x, 230, 32); fx.flash = 0.35; vibrate([30, 30, 60]); } break;
      case 'rotate': if (live) addCallout('VALVES TURN', e.x, 230, 22); break;
      case 'borrow': if (live && st.machine && (st.machine.borrow || st.machine.def.guard === 'pair')) toast(`<div class="t-k">THE HEART REMEMBERS</div><div class="t-t" style="color:#FF5A8A">${st.machine.borrow === 'bank' ? 'ONLY BANK SHOTS HURT ITS PUMPS' : 'BREAK BOTH PUMPS TOGETHER'}</div>`, 3200); break;
    } } catch (err) { if (!handleEvents.warned) { handleEvents.warned = true; console.error('effect error', e.t, err); } }
  }
}
// Installed web app (Add to Home Screen): a service worker keeps the game playable offline.
// Only on the real website: never on the local dev server (it would serve stale code) or inside the Android app.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor && !/^(localhost|127\.)/.test(location.hostname)) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch { /* ignore */ } }

// ---------- loop ----------
const DT = 1 / 60;
let acc = 0, lastT = performance.now(), menuT = 0, keyShot = false, musicT = 0;
// adaptive resolution: if frames run long for a while the canvas renders a bit smaller;
// it climbs back only while aiming, after a calm stretch, so it never jumps mid-volley
let ema = 16.7, slowFor = 0, calmFor = 0;
function adaptRes(ms, real) {
  if (document.hidden || mode !== 'play') return;
  ema += (Math.min(ms, 100) - ema) * 0.08;
  slowFor = ema > 21 ? slowFor + real : 0;
  calmFor = ema < 17.5 ? calmFor + real : 0;
  const r = QUALITY.res || 1;
  if (QUALITY.lockRes) return;   // benchmarks: keep the resolution fixed so runs compare
  if (slowFor > 1.2 && r > 0.6) { QUALITY.res = Math.max(0.6, r * 0.85); slowFor = 0; calmFor = 0; layout(); }
  else if (calmFor > 6 && r < 1 && st) { QUALITY.res = Math.min(1, r / 0.85); calmFor = 0; layout(); }
}
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.1, (now - lastT) / 1000);
  adaptRes(now - lastT, real);
  lastT = now;
  const tsec = now / 1000;
  if (slowT > 0) { slowT -= real; if (slowT <= 0) timeScale = 1; }

  // title screen: a live demo game behind the logo (falls back to a still backdrop)
  if (mode === 'title' && titleDemo(real, tsec)) return;
  if (mode === 'title') {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#2A2F7A'); g.addColorStop(0.55, '#1B1640'); g.addColorStop(1, '#0E0C26');
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    return;
  }

  if (st && (mode === 'play' || mode === 'cleared')) {
    const kbFire = keys.has('Space') || keys.has('ArrowUp') || keys.has('KeyW');
    const kl = keys.has('KeyZ') || keys.has('ArrowLeft') || keys.has('KeyA'), kr = keys.has('KeyX') || keys.has('ArrowRight') || keys.has('KeyD');
    if (kl) input.angle = Math.max(-1.48, (input.angle || 0) - 1.6 * real);
    if (kr) input.angle = Math.min(1.48, (input.angle || 0) + 1.6 * real);
    st.aiming = !!drag || kl || kr || !!st.puzzle || !!st.creep;
    void kbFire;
    // the cannon fires all the time (after the room intro); you only aim
    const inp = { aimX: input.aimX, angle: input.angle, firing: !st.puzzle && st.t > 0.9, shoot: input.shoot, surge: false };
    const ff = gameSpeed * BASE_SPEED;
    acc += real * timeScale * ff;
    let n = 0;
    // the simulation gets a time budget per frame: on a slow device a busy volley plays a little
    // slower instead of stuttering while it tries to catch up
    const budget = performance.now() + 9;
    while (acc >= DT && n++ < 5 * ff) {
      acc -= DT;
      step(st, DT, inp);
      inp.surge = false; input.surge = false; inp.shoot = false; input.shoot = false;
      handleEvents(st, true);
      if (performance.now() > budget) { acc = Math.min(acc, DT); break; }
    }
    if (n >= 5 * ff) acc = 0;
    if (pendingLvl > 0 && mode === 'play' && !st.result) openLevelUp();
    if (st.result && !endTimer) endTimer = 0.0001;
    if (endTimer && mode === 'play') {
      endTimer += real;
      if (st.result === 'win' && endTimer > 1.6) roomWon();
      else if (st.result === 'fail') { mode = 'cleared'; banner('OUT OF SHOTS', 'PUZZLE FAILED', 'No reward this time', 'boss', 1300); setTimeout(() => { if (mode === 'cleared') finishRoom(); }, 1400); }
      else if (st.result === 'lose') {
        if (!loseSlowDone) { loseSlowDone = true; timeScale = 0.3; slowT = 1.2; sfx.lose(); }
        if (endTimer > 1.8 && mode === 'play') { if (!run.revived) openRevive(); else endRun(false); }
      }
    }
    updateHud();
    if (st.creep && (musicT += real) > 0.5) {
      musicT = 0;
      let low = 0; for (const e of st.enemies) if (e.block && !e.dead) low = Math.max(low, e.y);
      music.setIntensity(Math.min(1, st.players.length / 160 + (low > DANGER_Y - 140 ? 0.5 : 0) + (st.def.boss ? 0.3 : 0)));
    }
  }
  // menus sit on top of a still picture of the room: after a short settle we stop redrawing it,
  // so the tablet only has to composite the menu (this was the menu and transition lag)
  const live = mode === 'play' || mode === 'cleared';
  menuT = live ? 0 : menuT + real;
  if (live || menuT < 0.45) {
    fx.update(real * (mode === 'play' ? timeScale * gameSpeed * BASE_SPEED : 1));
    if (st && mode !== 'title') { draw(ctx, st, fx, tsec, VIEW); drawBanner(ctx); }
  }
}

titleScreen();
requestAnimationFrame(frame);
loadAssets().then(() => prewarm(FLOORS[0].theme));

// hooks for automated tests and screenshots
window.__hb = {
  get st() { return st; }, get run() { return run; }, get mode() { return mode; }, save,
  // game point -> screen point (for test drivers that tap like a player)
  toScreen(x, y) { const r = stageEl.getBoundingClientRect(); return { x: r.left + x * scale, y: r.top + (y + VIEW.top) * scale }; },
  startRun, enterRoom, input,
  win() { if (st && !st.result) { st.fort.hp = 0; st.result = 'win'; } },
  lose() { if (run) run.coreHp = 0; },
  give(id) { addItem(run, id); renderStrip(); },
  // Look at any room: a throwaway run (never saved) enters floor `floor` (0-5), room `room` (STEPS - 1 is the boss, `boss` picks which).
  // every room uses this arena: { L: [top, bottom], R: [top, bottom], stones } (see WALL_TOPS / WALL_BOTTOMS / STONE_SETS in sim.js); null = normal
  arena(name) { forceArena(name); },
  preview(floor = 0, room = 2, seed = 4242, boss = null) {
    run = newRun(seed, { floorsMax: FLOORS.length });
    run.floor = floor; run.room = room; run.cur = null; refreshLife(run);
    if (boss) run.bossOrder[floor] = boss;   // with room STEPS - 1: fight this boss
    show('mapScreen'); startStage();
  },
  quality: QUALITY,
  // Room-start benchmark: a throwaway run (never saved) enters a room the normal way; reports frame times.
  benchStart(sec = 3, floor = 1) {
    if (mode !== 'title') return Promise.resolve({ error: 'open the title screen first' });
    run = newRun(777 + Math.floor(Math.random() * 1000), { floorsMax: 3 });
    run.floor = floor; run.room = 2;
    show('mapScreen');
    return new Promise((res) => {
      setTimeout(() => {
        const ft = [], t0 = performance.now(); let last = t0;
        const s0 = performance.now(); startStage(); const startMs = performance.now() - s0;
        const f = (t) => {
          ft.push(+(t - last).toFixed(1)); last = t;
          if (t - t0 < sec * 1000) { requestAnimationFrame(f); return; }
          const big = ft.filter((x) => x > 20);
          run = null; st = null; titleScreen();
          res({ startStageMs: +startMs.toFixed(1), frames: ft.length, first10: ft.slice(0, 10), over20ms: big.length, worst: Math.max(...ft) });
        };
        requestAnimationFrame(f);
      }, 600);
    });
  },
  // Performance benchmark from the title screen: a throwaway run (never saved) fires busy volleys
  // at the wall pads for `sec` seconds and reports frame times. Restores the title screen after.
  bench(sec = 8, items = ['hotglass', 'multiball', 'twin', 'ember', 'staticrounds', 'superball', 'twinpads', 'padext', 'longlife', 'springs']) {
    if (mode !== 'title') return Promise.resolve({ error: 'open the title screen first' });
        run = newRun(12345, { floorsMax: 3 });
    for (const id of items) addItem(run, id);
    run.coreHp = run.coreMax = 99; run.floor = 2; run.room = 2;
    st = newStage(run);
    for (const e of st.enemies) { e.hp = e.maxHp = 600; }
    run.stats.siege = 0.001;
    fx = new FX(); mode = 'play'; show(null); hud(true); updateHud(true);
    let k = 0;
    const drive = setInterval(() => { if (st && st.pads && st.pads.length) { const p = st.pads[Math.floor(k++ / 20) % st.pads.length]; input.angle = Math.atan2((p.left ? LANE_L : LANE_R) - W / 2, CANNON_Y - (p.y0 + p.y1) / 2); } }, 100);
    return new Promise((res) => {
      const ft = []; let last = performance.now(), maxB = 0; const t0 = last;
      const f = (t) => {
        ft.push(t - last); last = t; if (st) maxB = Math.max(maxB, st.players.length);
        if (t - t0 < sec * 1000) { requestAnimationFrame(f); return; }
        clearInterval(drive);
        ft.sort((a, b) => a - b);
        const q = (p) => +ft[Math.floor(ft.length * p)].toFixed(1);
        const out = { frames: ft.length, fps: +(ft.length / sec).toFixed(1), med: q(0.5), p90: q(0.9), p99: q(0.99), max: +ft[ft.length - 1].toFixed(0), maxBalls: maxB, canvas: [canvas.width, canvas.height], lowFx: !!save.lowFx, res: +(QUALITY.res || 1).toFixed(2) };
        run = null; st = null; titleScreen();
        res(out);
      };
      requestAnimationFrame(f);
    });
  },
  goto(f, r, type = 'battle') { run.floor = f; run.room = r; run.cur = { type, reward: 'coins' }; startStage(); },
  winPuzzle() { if (st && st.puzzle) for (const t of st.puzzle.targets) { t.hp = 0; } },
};

// ---------- money: full-game unlock, second chance, skins (monetize.js, skins.js) ----------
let paywallFrom = 'title';
function openPaywall(from) {
  paywallFrom = from; mode = 'paywall'; hud(false);
  $('pwKicker').textContent = from === 'run' ? `FLOORS 1-${CONFIG.freeFloors} CLEARED` : 'BLOCKFALL DEPTHS';
  $('pwPrice').textContent = priceOf('full');
  $('pwLater').textContent = from === 'run' ? 'NOT NOW (KEEP MY RUN)' : 'BACK';
  track('paywall', { from, floor: run ? run.floor : -1 });
  show('paywallScreen');
}
const afterPaywall = () => { if (paywallFrom === 'run' && run && ownsFull()) openMap(); else if (paywallFrom === 'run') { saveCurrent(); run = null; titleScreen(); } else titleScreen(); };
$('pwBuy').onclick = async () => { if (await buy('full')) { sfx.pick(); afterPaywall(); } };
$('pwRestore').onclick = async () => { if (await restore()) afterPaywall(); else toast('No purchase found for this account.'); };
$('pwLater').onclick = () => afterPaywall();
$('unlockBtn').onclick = () => openPaywall('title');

function openRevive() {
  mode = 'revive';
  $('reviveAd').innerHTML = `${ownsFull() ? '' : '<span class="ad-tag">AD</span> '}CONTINUE`;
  $('reviveAd').disabled = false;
  show('reviveScreen');
}
$('reviveAd').onclick = async () => {
  $('reviveAd').disabled = true;
  if (!(await rewardedAd('revive'))) { $('reviveAd').disabled = false; return; }
  run.revived = true;
  run.coreHp = Math.max(1, Math.round(run.coreMax * 0.5));
  // breathing room: the rows nearest the line are cleared
  for (const e of st.enemies) if (e.block && !e.fixed && !e.part && e.y > DANGER_Y - ROW_H * 4) e.dead = true;
  st.enemies = st.enemies.filter((e) => !e.dead);
  st.result = null; endTimer = 0; loseSlowDone = false; timeScale = 1; slowT = 0;
  mode = 'play'; show(null); updateHud();
  sfx.heal();
};
$('reviveNo').onclick = () => endRun(false);

// skins
let skinTab = 'cannon';
function applySkins() {
  setCannonSkin(CANNON_SKINS.find((k) => k.id === save.skin) || null);
  setTrail(TRAILS.find((k) => k.id === save.trail) || null);
}
function openSkins() {
  mode = 'codex';
  const list = skinTab === 'cannon' ? CANNON_SKINS : TRAILS, cur = skinTab === 'cannon' ? save.skin || 'steel' : save.trail || 'none';
  $('skTabCannon').classList.toggle('on', skinTab === 'cannon'); $('skTabTrail').classList.toggle('on', skinTab === 'trail');
  const grid = $('skinsGrid'); grid.innerHTML = '';
  for (const sk of list) {
    const open = skinOpen(sk, save, ownsCosmetics());
    const b = document.createElement('button');
    b.className = 'skin' + (sk.id === cur ? ' on' : '') + (open ? '' : ' locked');
    const sw = skinTab === 'cannon' ? (sk.tint || '#8A93A8') : sk.cols === 'rainbow' ? 'linear-gradient(90deg,#f55,#fd4,#5e5,#5cf,#a6f)' : sk.cols ? `linear-gradient(90deg,${sk.cols[0]},${sk.cols[1]})` : 'transparent';
    b.innerHTML = `<i style="background:${sw}"></i><b>${sk.name}</b><small>${open ? (sk.id === cur ? 'ON' : 'USE') : skinHint(sk)}</small>`;
    b.onclick = () => {
      if (!open) { restartAnim(b, 'shake'); return; }
      if (skinTab === 'cannon') save.skin = sk.id; else save.trail = sk.id;
      persist(); applySkins(); sfx.pick(); openSkins();
    };
    grid.appendChild(b);
  }
  $('skBuy').style.display = ownsCosmetics() ? 'none' : '';
  $('skPrice').textContent = priceOf('cosmetics');
  show('skinsScreen');
}
$('skinsBtn').onclick = () => { skinTab = 'cannon'; openSkins(); };
$('skTabCannon').onclick = () => { skinTab = 'cannon'; openSkins(); };
$('skTabTrail').onclick = () => { skinTab = 'trail'; openSkins(); };
$('skBuy').onclick = async () => { if (await buy('cosmetics')) openSkins(); };
$('skBack').onclick = () => titleScreen();
applySkins();
onOwnedChange(() => { if (mode === 'title') titleScreen(); });
initMonetize();

// ---------- live title screen ----------
// A throwaway run plays itself behind the logo: the cannon sweeps, balls split, blocks break. Every ~35 s it moves
// to another floor so the themes show. It never touches the real run or save.
let demo = null, demoBroken = false;
const DEMO_ITEMS = ['mitosis', 'twin', 'prism'];
function newDemo() {
  const k = demo ? demo.k + 1 : Math.floor(Math.random() * 3);
  const r = newRun(1000 + k * 97 + Math.floor(Math.random() * 900), { floorsMax: FLOORS.length });
  r.floor = 1 + (k % 3); r.room = 2; r.cur = null; refreshLife(r);
  for (const id of DEMO_ITEMS) if (ITEM_BY_ID[id]) addItem(r, id);
  recalc(r);
  demo = { k, run: r, st: newStage(r), fx: new FX(), acc: 0 }; demo.st.demo = true;   // (no combo counter behind the logo)
  warmTheme(floorOf(r).theme);
}
function titleDemo(real, tsec) {
  if (demoBroken) return false;
  try {
    if (!demo || demo.st.result || demo.st.t > 35) newDemo();
    const D = demo, S = D.st;
    // the cannon sweeps back and forth, a little faster than a player would
    const inp = { aimX: W / 2, angle: Math.sin(S.t * 0.7) * 0.95 + Math.sin(S.t * 1.9) * 0.15, firing: S.t > 0.6, shoot: false, surge: false };
    D.acc += real * BASE_SPEED;
    let n = 0;
    while (D.acc >= DT && n++ < 6) {
      D.acc -= DT; step(S, DT, inp);
      // its effects play through the normal handler, with the real game's state swapped out for a moment
      const keep = [st, run, fx]; st = S; run = D.run; fx = D.fx;
      try { handleEvents(S, false); } finally { [st, run, fx] = keep; }
      S.run.coreHp = S.run.coreMax;   // the demo never loses
    }
    D.fx.update(real * BASE_SPEED);
    draw(ctx, S, D.fx, tsec, VIEW);
    return true;
  } catch (e) { console.warn('title demo off:', e); demoBroken = true; demo = null; return false; }
}

// settings (gear on the title screen)
$('settingsBtn').onclick = () => { mode = 'codex'; show('settingsScreen'); };
$('settingsBack').onclick = () => titleScreen();
$('restoreBtn').onclick = async () => { toast((await restore()) ? 'Purchases restored.' : 'No purchases found for this account.'); };

// ---------- level-up during a room ----------
let pendingLvl = 0;
function openLevelUp() {
  pendingLvl--;
  mode = 'lvlup';
  $('lvlKicker').textContent = `LEVEL ${run.lvl} · ROOM PAUSED`;
  const box = $('lvlCards'); box.innerHTML = '';
  levelUpOptions(run).forEach((k, i) => {
    const L = LEVEL_UPS[k], b = document.createElement('button');
    b.className = 'lvl-card'; b.style.setProperty('--c', L.color); b.style.animationDelay = (0.05 + i * 0.08) + 's';
    b.innerHTML = `<b>${L.name}</b><span>${L.desc}</span>`;
    b.onclick = () => {
      takeLevelUp(run, k); sfx.pick(); updateHud(); renderStats();
      if (pendingLvl > 0 && !st.result) openLevelUp(); else { mode = 'play'; show(null); }
    };
    box.appendChild(b);
  });
  show('lvlScreen');
}
