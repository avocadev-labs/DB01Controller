# DB-01 Max for Live device

Read `README.md` (layout, commands) and `docs/DECISIONS.md` first; MIDI facts and their sources are in
`docs/DB01_MIDI.md`; what is MIDI-controllable vs front-panel-only is in `docs/CAPABILITIES.md`.

| Task | Command |
|---|---|
| All checks (quiet) | `./scripts/test.sh` |
| Install into Live | `./scripts/install.sh` |
| Panel preview (PNG) | `node scripts/render_preview.js` |

Rules:
- Edit `device/build_device.py` and `device/js/`, never the generated patcher or `device/db01_panel.js`. The jsui
  panel is the only presentation object; the Live parameters stay hidden (they're the source of truth).
- Never launch Max or click-drive Live for tests; the user works in Live concurrently.
- Do not add MIDI messages that are neither documented nor confirmed in the firmware (see `docs/DB01_MIDI.md`).
- The helper must stay read-only: no CoreMIDI output port, no writes to Avocado MIDI Identity's defaults.
- Swift: `swiftc` directly (SwiftPM is broken on this machine), `-warnings-as-errors`.
