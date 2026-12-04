// Money: the full-game unlock, the cosmetics pack (both one-time purchases through RevenueCat) and rewarded ads
// (AdMob). Only the Android/iOS app has the native plugins; the web version has no store and no ads, so there
// the unlock is a test switch and an "ad" is a short placeholder card. Settings live in config.js.
import { CONFIG } from './config.js';
import { track } from './analytics.js';

const cap = () => window.Capacitor;
export const isNative = () => !!(cap() && cap().isNativePlatform && cap().isNativePlatform());
const platform = () => (cap() && cap().getPlatform ? cap().getPlatform() : 'web');
const plugin = (name) => (isNative() && cap().Plugins ? cap().Plugins[name] : null);

// what the player owns, kept on the device (and refreshed from the store on start)
const KEY = 'bd_owned';
let owned = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(owned)); } catch { /* private mode */ } };
// the desktop (Steam) build is bought up front: everything is unlocked and there are no ads
const desktop = /Electron/.test(navigator.userAgent) || CONFIG.devUnlockAll;   // (devUnlockAll: testing builds)
export const ownsFull = () => desktop || !!owned.full;
export const ownsCosmetics = () => desktop || !!(owned.cosmetics || owned.supporter);
const listeners = [];
export function onOwnedChange(fn) { listeners.push(fn); }
function setOwned(patch) { owned = { ...owned, ...patch }; keep(); for (const fn of listeners) fn(owned); }

let storeReady = false, prices = {};
export const priceOf = (what) => prices[what] || (what === 'full' ? CONFIG.price : '$1.99');
const rcKey = () => (platform() === 'ios' ? CONFIG.revenuecat.iosKey : CONFIG.revenuecat.androidKey);

export async function initMonetize() {
  const ads = plugin('AdMob');
  if (ads) {
    try {
      await ads.initialize({ initializeForTesting: CONFIG.admob.testing });
      // EU/UK consent (Google's UMP form): asked once, the answer is remembered by the SDK
      const info = await ads.requestConsentInfo();
      if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') await ads.showConsentForm();
    } catch (e) { console.warn('ads init failed', e); }
  }
  const P = plugin('Purchases');
  if (P && rcKey()) {
    try {
      await P.configure({ apiKey: rcKey() });
      storeReady = true;
      await refreshOwned();
      const off = await P.getOfferings();
      for (const pk of (off && off.current && off.current.availablePackages) || []) prices[pk.identifier] = pk.product && pk.product.priceString;
    } catch (e) { console.warn('store init failed', e); }
  }
}
function applyInfo(info) {
  const act = (info && info.entitlements && info.entitlements.active) || {};
  setOwned({ full: !!act[CONFIG.revenuecat.entitlement] || !!owned.testFull, cosmetics: !!act[CONFIG.revenuecat.cosmetics] || !!owned.testCos });
}
async function refreshOwned() { const P = plugin('Purchases'); if (!P || !storeReady) return; const r = await P.getCustomerInfo(); applyInfo(r && r.customerInfo); }

// buy 'full' (the whole game, no ads) or 'cosmetics' (every skin). Resolves true when it is owned afterwards.
export async function buy(what) {
  track('purchase_start', { what });
  const P = plugin('Purchases');
  if (P && storeReady) {
    try {
      const off = await P.getOfferings();
      const pk = ((off && off.current && off.current.availablePackages) || []).find((p) => p.identifier === what);
      if (!pk) throw new Error('no package "' + what + '" in the current offering');
      const r = await P.purchasePackage({ aPackage: pk });
      applyInfo(r && r.customerInfo);
    } catch (e) { if (!(e && e.userCancelled)) console.warn('purchase failed', e); track('purchase_fail', { what }); return what === 'full' ? ownsFull() : ownsCosmetics(); }
  } else {
    // no store connected (web, or keys not set yet): a test unlock so the flow can be tried
    if (!confirm('The store is not connected yet.\nUnlock "' + (what === 'full' ? 'Full game' : 'Cosmetics pack') + '" for testing?')) return false;
    setOwned(what === 'full' ? { full: true, testFull: true } : { cosmetics: true, testCos: true });
  }
  const ok = what === 'full' ? ownsFull() : ownsCosmetics();
  if (ok) track('purchase', { what });
  return ok;
}
export async function restore() {
  const P = plugin('Purchases');
  if (!P || !storeReady) return false;
  try { const r = await P.restorePurchases(); applyInfo(r && r.customerInfo); } catch (e) { console.warn('restore failed', e); }
  return ownsFull() || ownsCosmetics();
}

// ---- rewarded ads ----
// Players who bought the game get the reward straight away (no ad). Resolves true if the reward is earned.
let adBusy = false;
export async function rewardedAd(reason) {
  if (ownsFull()) { track('reward_free', { reason }); return true; }
  if (adBusy) return false;
  adBusy = true;
  try {
    const ads = plugin('AdMob');
    let ok = false;
    if (ads) {
      const adId = platform() === 'ios' ? CONFIG.admob.rewardedIos : CONFIG.admob.rewardedAndroid;
      try {
        await ads.prepareRewardVideoAd({ adId, isTesting: CONFIG.admob.testing });
        const reward = await ads.showRewardVideoAd();
        ok = !!reward;
      } catch (e) { console.warn('ad failed', e); ok = false; }
    } else ok = await placeholderAd();
    track(ok ? 'ad_reward' : 'ad_skip', { reason });
    return ok;
  } finally { adBusy = false; }
}
// web: a 3-second card in place of an ad (there are no web ads)
function placeholderAd() {
  return new Promise((done) => {
    const el = document.createElement('div');
    el.className = 'ad-card';
    el.innerHTML = '<div><small>AD</small><b>Thanks for playing Blockfall Depths!</b><span>Your reward in <i>3</i>…</span></div>';
    document.body.appendChild(el);
    let n = 3;
    const t = setInterval(() => { n--; el.querySelector('i').textContent = n; if (n <= 0) { clearInterval(t); el.remove(); done(true); } }, 1000);
  });
}
