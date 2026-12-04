# Making money: what is built, and what you still need to do

## The model
- **Free to play**: floors 1–2 are free. Everything after that is behind a one-time **Full game unlock** (`$4.99`), which also turns every ad into a free reward.
- **Rewarded ads only** (never forced):
  - continue once after losing
  - extra coins after a boss
  - one free reroll per shop
- **Skins**:
  - 9 cannon skins and 8 ball trails
  - some are earned by playing; the rest come in the **Skin pack** (`$1.99`)
  - they change looks only, never gameplay
- **Steam**: the same game as a paid desktop release (suggested `$6.99`–`$9.99`), with no ads and everything unlocked. See *Steam* below.

## Where it lives in the code
| File | What it does |
|---|---|
| `src/config.js` | All keys, prices and the number of free floors. **This is the file you edit.** |
| `src/monetize.js` | Purchases (RevenueCat), rewarded ads (AdMob), consent, test unlock on the web |
| `src/analytics.js` | Anonymous gameplay events (run start and end, floor reached, paywall shown, ads, purchases) |
| `src/skins.js` | Skin and trail list, unlock rules |
| `pwa/privacy.html` | Privacy policy. Fill in `[DEVELOPER NAME]` and `[CONTACT EMAIL]`. It goes live at `<your GitHub Pages URL>/pwa/privacy.html` |
| `desktop/` | Electron shell for the Steam build |

Until the keys are filled in, the game uses **Google's test ads**. "Unlock" then asks whether to unlock for testing. Nothing real is charged.

## Before any store release
- In `src/config.js`, set `devUnlockAll: false`. It is on now so test builds have everything. Also set `admob.testing: false` once real ad ids are in.

## Your to-do list (in order)

### 1. Google Play (Android)
1. Create a developer account at https://play.google.com/console ($25 one time, ID check takes a few days).
2. Create the app *Blockfall Depths*, with package `com.kobygames.blockfalldepths`. The package can never change after release.
3. Under **Monetize → Products → In-app products**, create two products:
   - `full_game` (one-time, $4.99)
   - `skin_pack` (one-time, $1.99)
4. Create an upload key. The release build needs signing; ask Claude to set up `tools/build-aab.sh` once you have the key.

### 2. AdMob (ads)
1. Create an account at https://admob.google.com and add the Android app.
2. Create one **Rewarded** ad unit.
3. Put the ids in:
   - `src/config.js`: put the **ad unit** id in `admob.rewardedAndroid` and set `testing: false`.
   - `android/app/src/main/AndroidManifest.xml`: put the **app** id in the `APPLICATION_ID` meta-data. It is currently Google's test id.
4. Set up the EU consent message in AdMob under **Privacy & messaging → GDPR**. The game already shows it when it is needed.
5. Publish an `app-ads.txt` on your website (AdMob shows the line to add).

### 3. RevenueCat (purchases)
1. Create a free account at https://app.revenuecat.com (free up to $2.5k a month in revenue).
2. Add the Play Store app and connect it with a Google service account (RevenueCat guides you through this).
3. Create the products:
   - **Entitlements**: `full` (attach `full_game`) and `cosmetics` (attach `skin_pack`).
   - **Offering** `default`: package `full` with `full_game`, and package `cosmetics` with `skin_pack`.
4. Copy the **Android public API key** into `src/config.js` → `revenuecat.androidKey`.

### 4. Store listing
- Privacy policy URL: `/pwa/privacy.html` on your GitHub Pages site. Fill in the two placeholders first.
- Content rating questionnaire and data safety form. Answers for this game:
  - It collects device ids for ads (AdMob) and purchase history.
  - It has no accounts and no location.
- Screenshots: run `node tools/smoke.mjs` and use `shots/*.png`.
- Check that the name is not taken on Google Play and the App Store, and search trademarks before you spend on marketing.

### 5. Soft launch, then measure
- Release in one or two smaller countries first (for example the Philippines or Canada).
- Watch these numbers:
  - how many players come back the next day (aim for **35%** or more)
  - how many reach floor 2
  - how many of those buy the unlock
- If few buy, move the paywall with `freeFloors` in `src/config.js`.
- To collect events from players' devices, set `analyticsUrl` in `config.js` to an endpoint that accepts JSON posts (any small server, or a free Supabase or Firebase function). Until then, events are only kept on the device: run `__bdEvents()` in the browser console to see them.

### 6. iPhone (App Store)
- Apple Developer Program: $99 a year.
- You need a Mac with Xcode, or a cloud Mac build service. Then run `npx cap add ios` and repeat steps 2–3 with the iOS ids:
  - `admob.rewardedIos` and `revenuecat.iosKey`
  - the iOS app id in `Info.plist` as `GADApplicationIdentifier`

### 7. Steam
1. Pay the Steam Direct fee ($100 per game) at https://partner.steamgames.com. Make the store page early: wishlists drive launch visibility.
2. To run the desktop build: in `desktop/`, run `npm start`. To package it: `npm run dist` (output in `dist/desktop/`).
3. Achievements and overlay: put the Steam App ID in `desktop/steam.cjs`, then run `npm i steamworks.js` in `desktop/`.
4. The desktop build counts as bought: full game and all skins unlocked, no ads (see `desktop` in `src/monetize.js`).
