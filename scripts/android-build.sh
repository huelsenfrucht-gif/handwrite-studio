#!/bin/sh
# Builds the Android app (Google Play). Usage: scripts/android-build.sh bundle|apk|debug
#   bundle: signed release bundle (.aab) for the Play Console (needs android/keystore.properties)
#   apk:    signed release APK (to try the release build on a device or emulator)
#   debug:  debug APK (Google's test ads)
# Java 21 and the Android SDK come from Homebrew (openjdk@21, android-commandlinetools) unless set otherwise.
set -e
cd "$(dirname "$0")/.."
: "${JAVA_HOME:=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
: "${ANDROID_HOME:=/opt/homebrew/share/android-commandlinetools}"
export JAVA_HOME ANDROID_HOME
npm run build
npx cap sync android
cd android
case "${1:-bundle}" in
  bundle) ./gradlew --quiet bundleRelease; echo "→ android/app/build/outputs/bundle/release/app-release.aab" ;;
  apk) ./gradlew --quiet assembleRelease; echo "→ android/app/build/outputs/apk/release/app-release.apk" ;;
  debug) ./gradlew --quiet assembleDebug; echo "→ android/app/build/outputs/apk/debug/app-debug.apk" ;;
  *) echo "bundle, apk or debug"; exit 1 ;;
esac
