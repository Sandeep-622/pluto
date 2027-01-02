#!/usr/bin/env bash
# Creates and starts an Android 15 emulator on a GitHub runner and waits until it can be used. It keeps running for the
# steps that follow. Needs ANDROID_HOME and RUNNER_TEMP.
set -euo pipefail

if [ ! -e /dev/kvm ]; then
  echo "::error::/dev/kvm is not available on this runner; cannot boot the Android emulator reliably."
  exit 1
fi
sudo chmod 666 /dev/kvm

export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
mkdir -p "$ANDROID_AVD_HOME"

image="system-images;android-35;google_apis;x86_64"
yes 2> /dev/null | sdkmanager --licenses > /dev/null 2>&1 || true
sdkmanager "platform-tools" "emulator" "$image" > /dev/null
echo "no" | avdmanager create avd -n medeula_ci -k "$image" -d "pixel_7" --force

nohup emulator -avd medeula_ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > "$RUNNER_TEMP/emulator.log" 2>&1 &

timeout 120 adb wait-for-device
booted=""
for i in $(seq 1 90); do
  booted="$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d '\r' || true)"
  if [ "$booted" = "1" ]; then
    echo "Emulator booted after about $((i * 2))s."
    break
  fi
  sleep 2
done
if [ "$booted" != "1" ]; then
  echo "::error::Android emulator did not finish booting within 180s."
  tail -n 50 "$RUNNER_TEMP/emulator.log" || true
  exit 1
fi

# A slow runner can make Android's own launcher freeze. Its message would cover the app, so such messages stay hidden. The
# tests look for crashes and freezes of Medeula in the event log instead.
adb shell settings put global hide_error_dialogs 1
# Without a graphics card the moving background of an empty chat makes every step slow. The app stands still when the
# phone has animations turned off.
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$scale" 0
done
# Maestro follows the phone's log over the emulator's debug connection, and most of that log is its own. Under that load the
# connection breaks now and then, which ends a journey.
adb shell setprop log.tag.Maestro S
