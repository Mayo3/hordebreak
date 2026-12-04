// Steam: achievements and the overlay through steamworks.js. Off until STEAM_APP_ID is set (from Steamworks,
// after paying the Steam Direct fee); then `npm i steamworks.js` in desktop/ and fill in the id.
const STEAM_APP_ID = 0;
exports.start = (win) => {
  if (!STEAM_APP_ID) return;
  try {
    const sw = require('steamworks.js');
    const client = sw.init(STEAM_APP_ID);
    sw.electronEnableSteamOverlay();
    // achievements: the game can log "STEAM_ACH:<id>" to unlock one (no achievements are defined yet)
    win.webContents.on('console-message', (_e, _lvl, msg) => { const m = /^STEAM_ACH:(\w+)/.exec(msg); if (m) client.achievement.activate(m[1]); });
  } catch (e) { console.warn('Steam not available:', e.message); }
};
