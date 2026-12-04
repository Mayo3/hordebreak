// Gameplay analytics: what to measure to place the paywall and tune difficulty (where runs end, how far
// players get, which rewards they take). No personal data: a random install id, the event and its numbers.
// Events stay on the device (last 500, see window.__bdEvents()); with CONFIG.analyticsUrl set they are
// also POSTed there in small batches.
import { CONFIG } from './config.js';

const KEY = 'bd_events', ID_KEY = 'bd_install';
let install = '';
try { install = localStorage.getItem(ID_KEY) || ''; if (!install) { install = Math.random().toString(36).slice(2, 12); localStorage.setItem(ID_KEY, install); } } catch { /* private mode */ }
const session = Math.random().toString(36).slice(2, 8);
let queue = [];

export function track(name, props = {}) {
  const e = { e: name, t: Date.now(), s: session, ...props };
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '[]');
    all.push(e); localStorage.setItem(KEY, JSON.stringify(all.slice(-500)));
  } catch { /* storage full or private mode */ }
  if (CONFIG.analyticsUrl) { queue.push(e); if (queue.length >= 10) flush(); }
}
function flush() {
  if (!queue.length || !CONFIG.analyticsUrl) return;
  const body = JSON.stringify({ install, events: queue }); queue = [];
  try { navigator.sendBeacon ? navigator.sendBeacon(CONFIG.analyticsUrl, body) : fetch(CONFIG.analyticsUrl, { method: 'POST', body, keepalive: true }); } catch { /* offline */ }
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.__bdEvents = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
