#!/bin/sh
# Builds dist/BlockfallDepths.apk (debug, installable by sideloading)
set -e
cd "$(dirname "$0")/.."
node tools/build-web.mjs
npx cap sync android
(cd android && ./gradlew clean assembleDebug -q)   # clean: incremental debug builds keep dead space from replaced files (58 MB vs 29 MB)
mkdir -p dist && cp android/app/build/outputs/apk/debug/app-debug.apk dist/BlockfallDepths.apk
echo "dist/BlockfallDepths.apk ready"
