#!/bin/sh
# Builds the db01-monitor helper into device/bin (swiftc directly: SwiftPM is broken on this CLT install)
# and regenerates the patcher.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/device/bin"
swiftc -O -warnings-as-errors "$ROOT"/helper/Sources/*.swift -o "$ROOT/device/bin/db01-monitor"
codesign -s - --force "$ROOT/device/bin/db01-monitor" >/dev/null 2>&1
python3 -W error "$ROOT/device/build_device.py"
