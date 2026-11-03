# CLAUDE.md — DB01Controller

Coding guidelines: @~/private-projects/claude-infra/global/guidelines/max-for-live.md, @~/private-projects/claude-infra/global/guidelines/hardware.md, @~/private-projects/claude-infra/global/guidelines/swift.md

Max for Live **MIDI Effect** for the Erica Synths Bassline DB-01: one jsui panel drawn after the unit's face, with its own
64-step sequencer, Live-transport sync and a read-only Swift CoreMIDI helper. Sends via the "DB-01" virtual port made by
Avocado MIDI Identity. Stack: Max for Live (jsui + Node for Max), Python generator, Swift helper.

Team rules (clean code, structure, token efficiency, git workflow) come from the global `CLAUDE.md`; this file only adds
what is specific to this project.

## Branches

The default branch `main` is an empty initial commit and lags far behind. Most advanced and INSTALLED: `hardware-ui`
(db7cbc0). In flight: `connection-status` (b7830b7, NOT CONNECTED overlay), `worktree-db01-device` (a58ee86, superseded).
All unmerged, no remote. Check `git for-each-ref --sort=-committerdate refs/heads` before branching.

## Commands (quiet variants — always use these)

| Task | Command |
|---|---|
| Build helper + regenerate patcher | `./scripts/build.sh >/dev/null` |
| All checks (helper, node, patcher) | `./scripts/test.sh 2>&1 \| tail -n 40` |
| Install into Live's User Library | `./scripts/install.sh` |
| Panel preview PNGs | `node scripts/render_preview.js` |

## Architecture (one line)

`device/js/{model,panel}.js` → concatenated by `device/build_device.py` into `db01_panel.js` + the patcher/.amxd; `db01_node.js` (Node for Max) talks to a read-only Swift helper `db01-monitor`; output goes through Live track routing (MIDI To "DB-01").

## Where things live

```
device/   build_device.py (generator), js/ (panel sources), db01_node.js, db01live.js, lib/, DB-01.amxd (generated)
helper/   Sources/*.swift (db01-monitor, read-only CoreMIDI)
scripts/  build.sh, test.sh, install.sh, render_preview.js
tests/    node/, helper/, integration/, device/
docs/     CAPABILITIES.md (what MIDI can control), DB01_MIDI.md (firmware facts), DECISIONS.md
```

## Conventions specific to this project

- Edit `device/build_device.py` and `device/js/`; never the generated patcher, `.amxd` or `db01_panel.js`.
- Only documented/firmware-confirmed MIDI (see `docs/DB01_MIDI.md`). The helper stays read-only: no CoreMIDI output port.
- Swift is built with `swiftc -warnings-as-errors` directly (SwiftPM is broken on this machine).
- Never launch Max or GUI-drive Live: the user works in Live concurrently.

## Workflow

- Decisions: `docs/DECISIONS.md`. Plan: `docs/PLAN.md` once created by /plan-project.

## Gotchas

- The .amxd is unfrozen: `db01_*.js`, `lib/`, `bin/` must sit next to it. Live keeps the old copy loaded; delete the device and drag it in again after `install.sh`.
- Panels must be last in the patcher's `boxes` (Max draws the first box on top).
- Installed but never confirmed in Live: `[key]`/`[modifiers]` focus behaviour, hardware response (DOREMiDi cable was assigned to D-THING in MIDI Identity; Live's DOREMiDi output Track/Sync were off).
- Firmware 1.10 facts: CC0/1/32/33/123 only, SPP ignored, start/stop only in CLK MID mode.
