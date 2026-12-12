#!/bin/sh
# Builds and installs the device into Live's User Library. The .amxd is unfrozen: its scripts, lib/ and bin/ must
# stay next to it. In Live, delete an already-loaded DB-01 device and drag it in again to pick up a new build.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/Music/Music Production/Samples/User Library/Presets/MIDI Effects/Max MIDI Effect/DB-01"
"$ROOT/scripts/build.sh" >/dev/null
mkdir -p "$DEST/lib" "$DEST/bin"
cp "$ROOT/device/DB-01.amxd" "$ROOT/device/db01_node.js" "$ROOT/device/db01live.js" "$ROOT/device/db01_panel.js" "$ROOT/device/db01_perf.js" "$DEST/"
cp "$ROOT"/device/lib/*.js "$DEST/lib/"
cp "$ROOT/device/bin/db01-monitor" "$DEST/bin/"
echo "installed -> $DEST"
