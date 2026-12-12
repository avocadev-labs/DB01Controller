# DB-01 Max for Live device

A Max for Live MIDI Effect that plays and controls the Erica Synths Bassline DB-01 from Ableton Live, drawn as one
hardware-style panel with its own 64-step sequencer. It sends to Avocado MIDI Identity's "DB-01" virtual port and
reads the unit's replies through a read-only Swift CoreMIDI helper (`db01-monitor`).

Read first: `README.md` (features, setup), `docs/DECISIONS.md` (why things are built this way), `docs/DB01_MIDI.md`
(MIDI facts with sources), `docs/CAPABILITIES.md` (what MIDI can and cannot reach).

## Commands

| Task | Command |
|---|---|
| Build helper + regenerate device | `./scripts/build.sh` |
| All checks, quiet (CI runs this) | `./scripts/test.sh` |
| Panel preview PNGs in `build/` (no Max) | `node scripts/render_preview.js` |
| Build + install into Live's User Library | `./scripts/install.sh` |

`install.sh` copies into the user's Live library; run it only when asked. CI: `.github/workflows/ci.yml` runs
`./scripts/test.sh` on macos-15 with Node 22.

## Structure

| Path | What |
|---|---|
| `device/build_device.py` | Generates `DB-01.amxd`, `DB-01.maxpat` (gitignored), `db01_panel.js`, `db01_perf.js` |
| `device/db01_node.js` | Node for Max entry: wiring only |
| `device/lib/` | Node logic: `controller.js` (state machine), `pattern.js`, `state_codec.js`, `notes.js`, `midi_out.js`, `status.js`, `helper_client.js`; constants in `config.js` |
| `device/db01live.js` | Max classic `js`: track routing and Live transport via the Live API |
| `device/js/` | `model.js` (pure, ES5, node-tested) + `panel.js` / `perf.js` (jsui drawing and input) |
| `helper/Sources/` | `db01-monitor` (Swift, input port only, JSON lines on stdout); constants in `Config.swift` |
| `tests/` | `helper/` Swift unit tests, `node/` node:test suites, `device/` patcher structure tests, `integration/` helper smoke + node boot (stubbed `max-api`) |
| `scripts/` | `build.sh`, `test.sh`, `install.sh`, `render_preview.js` |

## Rules

- Edit `device/build_device.py`, `device/js/` and `device/lib/`. Never hand-edit `DB-01.amxd`, `db01_panel.js` or
  `db01_perf.js`: they are generated (model.js is prepended and the result escaped to ASCII).
- Never launch Max or click-drive Live for tests; the user works in Live at the same time.
- Add no MIDI message that is not documented or confirmed in the firmware (`docs/DB01_MIDI.md`).
- The helper stays read-only: no CoreMIDI output port, no writes to Avocado MIDI Identity's defaults.
- Nothing is sent to the DB-01 until the device is armed (`C.ARM_MS` after load).
- The jsui panel is the only presentation object; the hidden Live parameters are the source of truth.
- Swift is built with `swiftc` directly (SwiftPM is broken on this machine) and `-warnings-as-errors`;
  Python runs with `-W error`. Warnings are errors everywhere.
- Record new design decisions in `docs/DECISIONS.md`.

## Conventions

- Node files (`device/lib`, tests): `'use strict'`, CommonJS, 4-space indent, single quotes, frozen constants
  object in `config.js` imported as `C`. Pure modules with emit/timer functions injected.
- Max-side JS (`device/js/`, `db01live.js`): ES5 only (Max's classic engine has no modules); `model.js` exports
  via `module.exports` only when run under node.
- Every source file opens with a comment saying what it is and how it connects; comments explain why.
- Swift: `///` doc comments, tunables in `enum Config`; Swift tests are a plain `expect()` runner, not XCTest.
- Commit subjects are plain sentences describing the change (e.g. "Mod wheel in 14 bits: CC1 then CC33").
