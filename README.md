# DB-01 (Max for Live)

A Max for Live **MIDI Effect** for the Erica Synths **Bassline DB-01**. It sends to the **"DB-01"** virtual port
that Avocado MIDI Identity creates. Identity forwards that port to the DOREMiDi USB–MIDI interface cabled to the
DB-01.

The whole device is one **hardware-style panel** drawn after the Bassline's own face. It has a red 7-segment display,
SELECT/GATE and BACK/NOTE encoders, round SHIFT / ▷ / □ / ▷❙ keys, BAR ◂ ▸ and ±1 OCT keys, 16 translucent step
keys, and glossy MOD/BEND knobs.

- **Transport:** ▷ starts Live, pauses (stops in place) and resumes, like the DB-01's PLAY. □ stops; pressed again,
  it returns to bar 1, like the DB-01's STOP. ▷❙ continues. The PLAY lamp is red while playing and blinks while
  paused; the STOP lamp is red while stopped; an amber ring means the command was sent and Live hasn't confirmed it.
  The DB-01 follows through Live's MIDI Sync. Next to Live's state the panel shows what the **DB-01 itself sends
  back** on its MIDI OUT (Start/Stop, clock BPM): green when it confirms, amber when it disagrees or stays silent.
- **SHIFT:** the computer's Shift key works as the DB-01's SHIFT. Hold it to light SHIFT and show the SHIFT layer,
  click a step key to run its SHIFT function (LAST STEP, TRANSP, CLEAR, BANK …), release to leave it. Shift + ← / →
  rotates the pattern. Clicking the panel's SHIFT key still toggles the layer.
- **Tempo:** the red display shows Live's BPM and is also its tempo control. Drag it up/down or scroll on it
  (Shift = 10 BPM steps) to set Live's tempo, and a tempo change in Live shows up there. The DB-01 follows through
  Live's MIDI clock (CLK = MID); its own tempo setting is ignored in that mode.
- **SYNC strip** (right edge, the same on every Avocado device): RUN lamp, Live's BPM, the SYNC keys, bar.beat and
  the DB-01's own state word. Colours: red = playing, green = confirmed by the DB-01 (or SYNC on), amber = sent and
  waiting (or the DB-01 disagrees), ember = paused, grey = off. A hollow outline means **assumed**: the DB-01 didn't
  report it. **SYNC BPM** links the tempo readout to Live's tempo (off = the readout only shows it).
  **SYNC RUN** lets this device's sequencer play with Live's transport. **RESYNC** resends the DB-01 pattern and
  restarts the unit from step 1 on Live's next bar line (at once, as a Stop, while Live is stopped). The unit's own
  start/stop still comes from Live's MIDI Sync on its port and CLK = MID, which a device cannot switch.
- **Sequencer:** 64 steps (4 bars × 16 keys) with per-step note, gate and on/off, plus TIE at 100 % gate.
  - Half-lit keys are active steps; a fully lit key is the playhead. The selected step is named in the step info.
  - Click an empty key to add a step (it turns on at the press). Click a lit key to select it, click the
    selected key again to remove it. Drag up/down to change the note, ⌘-drag to change the gate, Alt-click to select.
    Holding a key plays its note on the DB-01 for as long as you hold it (a note drag bends it along).
    The mouse wheel works on keys and encoders.
  - Eight patterns are saved in the Live Set, with page follow, length, rotate, octave, transpose, clear and
    copy/paste. The sequencer **generates its own notes** from Live's transport; it does not read or edit the DB-01's
    internal sequencer.
- **Step keys** are drawn like triggers: 1, 5, 9 and 13 solid white, the rest black with a thin white outline. The
  round cap on top shows what is on, playing or selected.
- **SHIFT layer:** the step keys carry the DB-01's own legends (manual p1): ACC, SLIDE, MOD, PITCH ENV, LAST STEP,
  PLAY MODE, TRANSP, SCALE, ARPEGG, LFO, RND PATT, CLEAR, COPY, PASTE, BANK, PATTERN.
  - Working (amber): LAST STEP, TRANSP, CLEAR, COPY, PASTE, BANK, PATTERN. TRANSP turns the keys into a one-octave
    keyboard (keys 1–13 = 0 to +12 semitones) and ±1 OCT moves it by an octave, as on the DB-01.
  - Dimmed: the DB-01's internal functions, which have no MIDI path (see docs/CAPABILITIES.md). They do nothing.
  - Moved: ◂ ROT / ROT ▸ = SHIFT + BAR ◂ ▸ (or Shift + ← / →), SLOT = SHIFT + −1 / +1 OCT, SEQ and FOLLOW = click
    their words in the step info. PANIC, AUTO PC and SEND PC are the round keys on the right.
- **DB-01 internal patterns:** Bank A–H and pattern 1–16 by Bank Select + Program Change (firmware 1.07+).
  The A–H buttons under the DB-01 PATTERN display pick the bank (the current one is lit); scroll on the display to
  step through patterns 1–16. SEND sends the choice, or AUTO sends every change.
- **Keyboard mode** (the DB-01's SHIFT + PLAY): click the panel, then Shift + Enter. Live's computer-keyboard layout
  plays the DB-01 (A W S E D F T G Y H U J K O L P ; '), Z / X or ±1 OCT change octave, and step keys 1–13 are a
  one-octave piano. Notes sound until the key is released. Shift + Enter or Esc leaves it. Typed keys only reach
  the device while it has focus; Live's own computer MIDI keyboard on the armed track also plays the DB-01.
- **Documented controls:** mod wheel (CC1 + CC33 LSB, 14-bit: the Mod Wheel parameter is a float, so automation moves
  between CC1 steps; what the DB-01's mod wheel modulates isn't documented), pitch bend (springs back) and PANIC. There are no Cutoff/Resonance/Drive
  knobs, because the firmware has no CCs for them ([docs/CAPABILITIES.md](docs/CAPABILITIES.md)).
- **PERF window:** PERF (next to RESYNC) opens a floating, resizable window with big BPM, pattern, bar.beat, the
  transport, the DB-01's state and 16 step LEDs, for playing from a distance. It closes when the device reloads
  (press PERF again) and doesn't remember where it was.
- **Push:** four parameter banks (Transport, Step Edit, Pattern, Mod / Bend). Everything in them is a normal
  automatable Live parameter, so Macros and automation reach it too.
- **Status:** the port, the track's MIDI To, the DOREMiDi interface and the return path, with ▼ MIDI IN / ▲ MIDI OUT /
  CLK lights. The arrows are the DB-01's own: ▼ is what this device sends to it, ▲ is what it sends back.

## Layout

| Path | What |
|---|---|
| `device/build_device.py` | Generates `DB-01.amxd` (and a `.maxpat` for diffing). **Edit this, never the patcher** |
| `device/db01_node.js`, `device/lib/` | Node for Max: entry wiring; controller, pattern model, codec, status, MIDI bytes, constants (`config.js`) |
| `device/db01live.js` | Max `js`: the track's routing and Live's transport through the Live API |
| `device/js/model.js`, `device/js/panel.js`, `device/js/perf.js` | The jsui panel and the PERF window: pure rules (7-segment text, transport lamps, DB-01 confirmation, SHIFT layer) and the drawing/input. Built into `device/db01_panel.js` and `device/db01_perf.js` (generated, ASCII) |
| `helper/Sources/` | `db01-monitor`, a read-only Swift CoreMIDI helper (JSON lines on stdout) |
| `tests/` | Helper unit tests, a listen-only helper smoke test, Node tests, patcher structure tests |
| `scripts/render_preview.js` | Draws the panel in a few states to `build/preview-*.png` (no Max needed) |
| `docs/` | MIDI reference with sources (`DB01_MIDI.md`), capability matrix (`CAPABILITIES.md`), decisions (`DECISIONS.md`) |

## Commands

| Task | Command |
|---|---|
| Build the helper and the device | `./scripts/build.sh` |
| All checks (CI runs this) | `./scripts/test.sh` |
| Build and install into Live's User Library | `./scripts/install.sh` |

The device installs into `User Library/Presets/MIDI Effects/Max MIDI Effect/DB-01/`. The `.amxd` is unfrozen, so
`db01_node.js`, `db01live.js`, `db01_panel.js`, `db01_perf.js`, `lib/` and `bin/db01-monitor` must stay next to it.

## Setup

1. In **Avocado MIDI Identity**, declare the DB-01 on its DOREMiDi. The "DB-01" port appears.
2. In Live, open **Preferences ▸ Link, Tempo & MIDI**. Under the output **DB-01**, turn **Track** on (notes) and
   **Sync** on (clock + Start/Stop/Continue).
3. On the DB-01, open SHIFT + CONFIG and set **CLK = MID** and **MIN** = the device's CH. For the RETURN row, set
   **MCK** on and cable the DB-01's MIDI OUT to the DOREMiDi's MIDI IN.
4. Drop the device on a MIDI track. It routes MIDI To = DB-01 by itself when the track has no output yet;
   otherwise press **ROUTE** (left of the panel).

**Or, without Avocado MIDI Identity (External Instrument):** put the DB-01 device first on a MIDI track and Live's
**External Instrument** after it. Set External Instrument's **MIDI To** to the DOREMiDi the DB-01 is on (and its
channel to the DB-01's MIN), and its **Audio From** to the input the DB-01's MAIN OUT is plugged into. Everything the
device sends (sequencer notes, pattern changes, mod wheel, bend, PANIC) passes through External Instrument to the
hardware. The status rows then read "via External Instrument" and ROUTE isn't needed. For clock and Start/Stop, turn
**Sync** on for that DOREMiDi output in Preferences.

Avoid setting the track's **MIDI From** to the DOREMiDi. The DB-01's OUT/THRU would loop back into it, and the
device warns about this.
