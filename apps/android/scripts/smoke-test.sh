#!/usr/bin/env bash
# Installs an APK on the connected emulator and checks that it really works.
# Usage: smoke-test.sh path/to/app.apk
set -euo pipefail

apk="$1"
package="dev.dino.browser"
activity="$package/.MainActivity"
shots="${DINO_SHOTS:-}"
failed=0

say() {
  if [[ "$2" == 0 ]]; then echo "PASS $1"; else echo "FAIL $1"; failed=1; fi
}
shot() {
  if [[ -n "$shots" ]]; then adb exec-out screencap -p >"$shots/android-$1.png"; fi
}
# Text and labels currently on screen.
screen() {
  adb shell uiautomator dump /sdcard/dino-ui.xml >/dev/null 2>&1 || true
  adb shell cat /sdcard/dino-ui.xml 2>/dev/null || true
}
wait_for() {
  for _ in $(seq 1 "${2:-20}"); do
    if grep -qE "$1" <<<"$(screen)"; then return 0; fi
    sleep 1
  done
  return 1
}
# Taps the middle of the first item whose text or label matches.
tap() {
  local bounds
  bounds="$(screen | tr '>' '\n' | grep -E "(text|content-desc)=\"$1\"" | head -1 | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | grep -oE '[0-9]+' | tr '\n' ' ')" || true
  read -r left top right bottom <<<"$bounds" || true
  [[ -n "${bottom:-}" ]] || return 1
  adb shell input tap $(((left + right) / 2)) $(((top + bottom) / 2))
}
alive() { adb shell pidof "$package" >/dev/null; }
check() { if "${@:2}"; then say "$1" 0; else say "$1" 1; fi; }

adb wait-for-device
until [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; do sleep 2; done
adb uninstall "$package" >/dev/null 2>&1 || true
adb logcat -c || true

if adb install "$apk"; then
  say "installs" 0
else
  say "installs" 1
  # Nothing else can be tested.
  exit 1
fi
check "installs again as an update" adb install -r "$apk"

adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard || true
adb shell am start -W -n "$activity" >/dev/null
check "starts with the game" wait_for "Catch her to wake the browser" 40
shot game
check "shows the whole game, including its Jump button" wait_for 'text="Jump"'
sleep 2
check "keeps running" alive

# Three falls unlock Skip, then the catch and blood lead to the browser.
check "offers Skip after three falls" wait_for 'text="Skip"' 60
tap Skip || true
check "opens the browser after the catch" wait_for "Browser menu" 25
shot browser

adb shell settings put system accelerometer_rotation 0
before="$(adb shell pidof "$package" | tr -d '\r')"
adb shell settings put system user_rotation 1
sleep 3
shot landscape
check "survives turning the phone" wait_for "Browser menu"
if [[ "$(adb shell pidof "$package" | tr -d '\r')" == "$before" ]]; then say "does not restart when turned" 0; else say "does not restart when turned" 1; fi
adb shell settings put system user_rotation 0
sleep 2

# Android only accepts this for apps that fully qualify as a browser.
adb shell cmd role add-role-holder --user 0 android.app.role.BROWSER "$package" >/dev/null 2>&1 || true
check "can be the default browser" bash -c "adb shell cmd role get-role-holders --user 0 android.app.role.BROWSER | grep -q '$package'"
adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d "http://127.0.0.1:9/from-another-app" >/dev/null
check "opens a link from another app in a new tab" wait_for "Tabs, 2 open"
sleep 3
shot offline
check "keeps running after a page fails to load" alive

adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am force-stop "$package"
adb shell am start -W -n "$activity" >/dev/null
check "skips the game and keeps open tabs after a restart" wait_for "Tabs, 2 open" 30
shot restored

tap "Browser menu" || true
check "opens the menu" wait_for "New private window"
shot menu
tap "Settings" || true
check "opens settings" wait_for "Theme"
shot settings
adb shell input keyevent KEYCODE_BACK
sleep 1
tap "Browser menu" || true
wait_for "New private window" || true
tap "New private window" || true
check "opens a private window" wait_for "Private browsing avoids" 25
check "keeps running at the end" alive

if adb logcat -d -s AndroidRuntime:E | grep -A12 "FATAL EXCEPTION" | grep -q "$package"; then
  adb logcat -d -s AndroidRuntime:E | tail -40
  say "has no crashes" 1
else
  say "has no crashes" 0
fi

exit "$failed"
