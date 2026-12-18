#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SDK_DIR="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$SDK_DIR/platform-tools/adb"
EMULATOR="$SDK_DIR/emulator/emulator"
AVD_NAME="${ANDROID_AVD:-Pixel_3a_API_34_extension_level_7_arm64-v8a}"

if [ -z "${JAVA_HOME:-}" ] && [ -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
fi

ensure_device() {
  if ! "$ADB" devices | awk 'NR>1 && $2=="device" { found=1 } END { exit !found }'; then
    echo "Starting emulator ($AVD_NAME)…"
    nohup "$EMULATOR" -avd "$AVD_NAME" -no-snapshot-load >/tmp/bt-emulator.log 2>&1 &
    "$ADB" wait-for-device
    echo "Waiting for Android boot to complete…"
    while [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != "1" ]; do
      sleep 1
    done
  fi
}

build_and_launch() {
  echo "Building & installing Quick Capture…"
  (cd "$SCRIPT_DIR" && ./gradlew assembleDebug --console=plain)
  "$ADB" install -r "$SCRIPT_DIR/app/build/outputs/apk/debug/app-debug.apk"
  "$ADB" shell am force-stop com.budgettracker.companion || true
  "$ADB" shell am start -n com.budgettracker.companion/.MainActivity >/dev/null
  echo "Launched Quick Capture on emulator."
}

snapshot_hash() {
  find "$SCRIPT_DIR/app/src" "$SCRIPT_DIR/app/build.gradle.kts" -type f -exec stat -f "%m %N" {} + 2>/dev/null | sort | shasum | awk '{print $1}'
}

ensure_device
build_and_launch

if [ "${1:-}" = "--watch" ]; then
  echo "Watching android/app/src for changes (Ctrl+C to stop)…"
  LAST_HASH="$(snapshot_hash)"
  while true; do
    sleep 2
    CUR_HASH="$(snapshot_hash)"
    if [ "$CUR_HASH" != "$LAST_HASH" ]; then
      LAST_HASH="$CUR_HASH"
      echo ""
      echo "Change detected — rebuilding & relaunching…"
      build_and_launch || echo "Build failed — waiting for next edit…"
    fi
  done
fi
