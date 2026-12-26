#!/bin/bash
# Runs the app on an iPad and an iPhone simulator with the pretend transmitter: ./simtest.sh <App.app> <screenshot folder>
set -euo pipefail
APP=$1; OUT=$2; ID=com.mark.horizonlongwave; mkdir -p "$OUT"
plutil -replace UIBackgroundModes -json '["audio"]' "$APP/Info.plist"      # iOS only allows virtual MIDI ports with this
CAR="Cars.list.length||Cars.add({name:'K989',paired:1});"
fail=0
for KIND in "iPad Pro 11-inch" "iPhone 17"; do
  UDID=$(xcrun simctl list devices available | grep "$KIND" | head -1 | grep -oE '[0-9A-F-]{36}')
  N=$(echo "$KIND" | cut -d' ' -f1)
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" >/dev/null
  xcrun simctl install "$UDID" "$APP"
  shot() {   # name, script
    xcrun simctl terminate "$UDID" $ID 2>/dev/null || true
    env SIMCTL_CHILD_HLW_FAKE_TX=1 SIMCTL_CHILD_HLW_LANDSCAPE=1 ${3:+SIMCTL_CHILD_HLW_FAKE_CAM=1} "SIMCTL_CHILD_HLW_EVAL=$2" xcrun simctl launch "$UDID" $ID >/dev/null
    sleep 18; xcrun simctl io "$UDID" screenshot "$OUT/$N-$1.png" >/dev/null 2>&1
    D=$(xcrun simctl get_app_container "$UDID" $ID data)/Documents/diag.json; echo "$N $1: $(cat "$D" 2>/dev/null || echo 'no answer')"
  }
  shot 1-garage "$CAR Front.G.level='car';Front.garage()"
  shot 2-steering "$CAR Front.setupPage(Cars.list[0]);setTimeout(()=>Front.open('steering'),1200)"
  shot 3-drive "Front.setupPage(Cars.list[0]);setTimeout(()=>document.getElementById('sReady').click(),1200)" 1
  # the page reached the transmitter, heard the car (-61 dBm), every setting was acknowledged, and the car added two launches ago is still there
  grep -q '"usb":true,"car":true,"rssi":-61,"queue":0,"cars":1,"screen":"drive"' "$D" || { echo "FAILED on $N"; fail=1; }
  xcrun simctl shutdown "$UDID"
done
exit $fail
