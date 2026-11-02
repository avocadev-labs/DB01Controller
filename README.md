# DB-01 (Max for Live)

A Max for Live **MIDI Effect** for the Erica Synths **Bassline DB-01**. It sends to the **"DB-01"** virtual port
that Avocado MIDI Identity creates. Identity forwards that port to the DOREMiDi USB–MIDI interface cabled to the
DB-01.

- **Sequencer:** 64 steps (4 pages × 16) with per-step note, gate and on/off, plus TIE at 100 % gate. It has eight
  patterns saved in the Live Set, page follow, length, rotate, octave, transpose, clear and copy/paste. It
  **generates its own notes** from Live's transport. It does not read or edit the DB-01's internal sequencer.
- **DB-01 internal patterns:** Bank A–H and pattern 1–16, selected by Bank Select + Program Change (firmware 1.07+).
- **Documented controls:** mod wheel, pitch bend and PANIC (All Notes Off). There are no Cutoff/Resonance/Drive/FM
  knobs, because the firmware has no CCs for them (`docs/DB01_MIDI.md`).
- **Transport:** large PLAY / STOP / CONT buttons drive Live. The DB-01 follows through Live's MIDI Sync.
- **Status:** the port, the track's MIDI To, the DOREMiDi interface, and the return path (whatever arrives on the
  interface's MIDI IN, including the clock tempo), plus OUT/IN activity LEDs.

## Layout

| Path | What |
|---|---|
| `device/build_device.py` | Generates `DB-01.amxd` (and a `.maxpat` for diffing). **Edit this, never the patcher** |
| `device/db01_node.js`, `device/lib/` | Node for Max: entry wiring; controller, pattern model, codec, status, MIDI bytes, constants (`config.js`) |
| `device/db01live.js` | Max `js`: the track's routing and Live's transport through the Live API |
| `device/db01grid.js` | Max `jsui`: the 16-step strip |
| `helper/Sources/` | `db01-monitor`, a read-only Swift CoreMIDI helper (JSON lines on stdout) |
| `tests/` | Helper unit tests, a listen-only helper smoke test, Node tests, patcher structure tests |
| `scripts/preview_layout.py` | SVG preview of the panel layout (no Max needed) |
| `docs/` | MIDI reference with sources (`DB01_MIDI.md`) and decisions (`DECISIONS.md`) |

## Commands

| Task | Command |
|---|---|
| Build the helper and the device | `./scripts/build.sh` |
| All checks (CI runs this) | `./scripts/test.sh` |
| Build and install into Live's User Library | `./scripts/install.sh` |

The device installs into `User Library/Presets/MIDI Effects/Max MIDI Effect/DB-01/`. The `.amxd` is unfrozen, so
the `.js` files, `lib/` and `bin/db01-monitor` must stay next to it.

## Setup

1. In **Avocado MIDI Identity**, declare the DB-01 on its DOREMiDi. The "DB-01" port appears.
2. In Live, open **Preferences ▸ Link, Tempo & MIDI**. Under the output **DB-01**, turn **Track** on (notes) and
   **Sync** on (clock + Start/Stop/Continue).
3. On the DB-01, open SHIFT + CONFIG and set **CLK = MID** and **MIN** = the device's CH. For the RETURN row, set
   **MCK** on and cable the DB-01's MIDI OUT to the DOREMiDi's MIDI IN.
4. Drop the device on a MIDI track. It routes MIDI To = DB-01 by itself when the track has no output yet;
   otherwise press **ROUTE**.

Avoid setting the track's **MIDI From** to the DOREMiDi. The DB-01's OUT/THRU would loop back into it, and the
device warns about this.
