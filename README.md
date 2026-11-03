# DB-01 Controller (Max for Live)

A Max for Live **MIDI Effect** for the Erica Synths Bassline DB-01. The whole device is one jsui panel drawn after the
unit's face: red 7-segment display (also Live's tempo control), SHIFT layer, 16 step keys, and a 64-step sequencer that
follows Live's transport. It sends to the "DB-01" virtual port created by Avocado MIDI Identity.

**Status:** work in progress. The usable code is on branch `hardware-ui` (`main` is an empty commit). Installed to Live's
User Library, but the hardware response is not yet confirmed.

## Build and install

    ./scripts/test.sh        # helper + node + patcher checks
    ./scripts/install.sh     # builds, copies into User Library/Presets/MIDI Effects/Max MIDI Effect/DB-01

After installing, delete an already-loaded device in Live and drag it in again.

## Requirements

- macOS, Ableton Live with Max for Live, Xcode command line tools (`swiftc`), Python 3, Node.
- Erica Synths Bassline DB-01 (firmware 1.10) on a USB-MIDI interface (DOREMiDi), set to CLK = MID to follow Live.

See `docs/CAPABILITIES.md` and `docs/DB01_MIDI.md` on the `hardware-ui` branch for what MIDI can and cannot do.
