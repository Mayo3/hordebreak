// Store and ad settings. Fill these in once the accounts exist (see MONETIZE.md); until then the game runs
// with Google's test ads and a test unlock, so everything can be tried without real money.
export const CONFIG = {
  // TESTING: true = the full game and all skins are unlocked (no paywall, no ads). MUST be false for store builds.
  devUnlockAll: true,

  // How many floors are free; the rest need the full-game unlock.
  freeFloors: 2,
  price: '$4.99',   // shown on the unlock screen until the store reports the real (local) price

  // AdMob (admob.google.com). The app id also goes in android/app/src/main/AndroidManifest.xml.
  // These are Google's public TEST ids: they show test ads and pay nothing.
  admob: {
    testing: true,   // set false for the release build
    rewardedAndroid: 'ca-app-pub-3940256099942544/5224354917',
    rewardedIos: 'ca-app-pub-3940256099942544/1712485313',
  },

  // RevenueCat (app.revenuecat.com) handles Google Play / App Store purchases. Empty = no store yet:
  // the unlock button then offers a test unlock instead.
  revenuecat: { androidKey: '', iosKey: '', entitlement: 'full', cosmetics: 'cosmetics' },

  // Analytics: events are kept on the device; with a URL they are also sent there in batches (JSON POST).
  analyticsUrl: '',
};
