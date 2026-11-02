# Decisions

- **Notes go out through the track, to Identity's "DB-01" port.** Avocado MIDI Identity already provides a named
  virtual destination that forwards verbatim to the DOREMiDi. The device therefore sets its own track's MIDI To to
  "DB-01" (and the channel) through the Live API, and plain `midiout` does the rest. Live keeps sample-accurate note
  timing, and Identity stays the only thing that touches the physical interface. The SYNTRX II Controller has no
  Identity port and so needs its own CoreMIDI sender; this device doesn't.
- **The helper is read-only.** `db01-monitor` has an input port only. It reports whether the "DB-01" port exists,
  whether the DOREMiDi Identity assigned to it is online (read from Identity's defaults, never written), and what
  arrives on that interface's MIDI IN. It cannot create a second route to the hardware.
- **Clock and transport come from Live.** Live's MIDI Sync on the "DB-01" port sends clock plus Start/Stop/Continue
  with Live's own latency handling. The firmware acts on those only with CLK = MID. The big transport buttons drive
  Live's transport, so the DB-01's internal sequencer and the device's sequencer always move together. A second,
  device-generated clock would risk double clocking, so there is none.
- **Playback runs in high-priority Max objects.** A `metro 16n @quantize 16n` bound to Live's transport reads Live's
  tick position. That position is turned into a step, looked up in a `coll` and sent through `makenote`. Node and
  the JS objects run in the low-priority thread: they rewrite the `coll` and draw, but never time notes.
- **Node's own MIDI is moved to the scheduler thread** (`zl.reg` + `delay 0`) and sent as one list per burst.
  This keeps its bytes from interleaving with note bytes inside `midiout`.
- **Nothing is sent while loading.** Parameters restored by Live (bank, pattern, mod, bend) don't transmit until
  1 s after Node is ready. The track's routing is only changed automatically when MIDI To is unset; otherwise the
  user presses ROUTE.
- **Ties merge into the same note.** A 100 % gate into the same pitch becomes one longer note: a second note-on
  under a pending note-off would be cut short. Into a different pitch it overlaps by 5 % of a step (legato).
- **No accent, no parameter CCs.** Firmware 1.10 ignores velocity and handles no synth-parameter CCs
  (docs/DB01_MIDI.md), so the device offers neither.
