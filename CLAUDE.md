# DB-01 Max for Live device

Read `README.md` (layout, commands) and `docs/DECISIONS.md` first; MIDI facts and their sources are in
`docs/DB01_MIDI.md`.

| Task | Command |
|---|---|
| All checks (quiet) | `./scripts/test.sh` |
| Install into Live | `./scripts/install.sh` |
| Layout preview | `python3 scripts/preview_layout.py > build/preview.svg` |

Rules:
- Edit `device/build_device.py`, never the generated patcher. Panels must stay last in `boxes` (z-order).
- Never launch Max or click-drive Live for tests; the user works in Live concurrently.
- Do not add MIDI messages that are neither documented nor confirmed in the firmware (see `docs/DB01_MIDI.md`).
- The helper must stay read-only: no CoreMIDI output port, no writes to Avocado MIDI Identity's defaults.
- Swift: `swiftc` directly (SwiftPM is broken on this machine), `-warnings-as-errors`.
