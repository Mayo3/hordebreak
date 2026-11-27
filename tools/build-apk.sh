#!/bin/sh
# Builds dist/Hordebreak.apk (debug, installable by sideloading)
set -e
cd "$(dirname "$0")/.."
node tools/build-web.mjs
npx cap sync android
(cd android && ./gradlew assembleDebug -q)
mkdir -p dist && cp android/app/build/outputs/apk/debug/app-debug.apk dist/Hordebreak.apk
echo "dist/Hordebreak.apk ready"
