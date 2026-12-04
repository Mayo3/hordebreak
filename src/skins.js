// Cosmetics: cannon skins (a tint over the rendered cannon) and ball trails. Some unlock with the account level, the
// rest come with the cosmetics pack (one purchase, see monetize.js). They change looks only, never the game.
// cannon: tint = colour the steel takes on, amt = how much, hue = how far the lit trim and stripes turn (degrees)
export const CANNON_SKINS = [
  { id: 'steel', name: 'Steel', tint: null },
  { id: 'crimson', name: 'Crimson', tint: '#FF4A4A', amt: 0.55, hue: 160, lvl: 4 },
  { id: 'jade', name: 'Jade', tint: '#3CE08A', amt: 0.5, hue: -20, lvl: 7 },
  { id: 'royal', name: 'Royal', tint: '#7A6BFF', amt: 0.55, hue: 70, lvl: 10 },
  { id: 'gold', name: 'Gold', tint: '#FFC83D', amt: 0.65, hue: 200, lvl: 13 },
  { id: 'midnight', name: 'Midnight', tint: '#2A2E48', amt: 0.6, hue: 120, pack: true },
  { id: 'sakura', name: 'Sakura', tint: '#FF8AC8', amt: 0.55, hue: 140, pack: true },
  { id: 'arctic', name: 'Arctic', tint: '#E6F4FF', amt: 0.6, hue: 20, pack: true },
  { id: 'magma', name: 'Magma', tint: '#FF6A1A', amt: 0.6, hue: 180, pack: true },
];
// trails: colours along the tail (newest first); rainbow cycles
export const TRAILS = [
  { id: 'none', name: 'None', cols: null },
  { id: 'comet', name: 'Comet', cols: ['#FFFFFF', '#BFD8FF'] },
  { id: 'ember', name: 'Ember', cols: ['#FFE08A', '#FF6A1A'], lvl: 2 },
  { id: 'frost', name: 'Frost', cols: ['#E6FAFF', '#5AC8FF'], lvl: 5 },
  { id: 'toxic', name: 'Toxic', cols: ['#E6FFD2', '#5CE85A'], lvl: 9 },
  { id: 'neon', name: 'Neon', cols: ['#FFFFFF', '#FF4AD8'], pack: true },
  { id: 'void', name: 'Void', cols: ['#C8A8FF', '#3A1488'], pack: true },
  { id: 'rainbow', name: 'Rainbow', cols: 'rainbow', pack: true },
];
// open: free ones, the pack ones with the pack, the rest from their account level (levels.js)
export const skinOpen = (sk, save, pack) => (sk.pack ? pack : !sk.lvl || (save.level || 1) >= sk.lvl);
export const skinHint = (sk) => (sk.pack ? 'SKIN PACK' : 'LEVEL ' + sk.lvl);
// every skin that a level unlocks, for the level-up list
export const LEVEL_SKINS = [...CANNON_SKINS.map((s) => ({ ...s, kind: 'cannon' })), ...TRAILS.map((s) => ({ ...s, kind: 'trail' }))].filter((s) => s.lvl);
