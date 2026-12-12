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
- **One jsui panel over hidden Live parameters.** The panel is drawn after the DB-01's own face (red 7-segment display,
  round keys, translucent step keys with the SHIFT legends printed under them), so the controls work like the
  instrument's. The Live parameters keep their names and stay the source of truth: the panel sets them, they echo
  back to it, and node still gets them through zl.reg. The transport parameters stay automatable and mappable, but
  hidden parameters can't be clicked in Live's MIDI-map mode.
- **The panel observes Live's transport itself** (LiveAPI), so its lamps don't wait on node. The DB-01's own report
  (db01-monitor → node → `ret`) is shown next to Live's state and never replaces it. Live is what drives the DB-01;
  the return path only confirms it, or contradicts it.
- **PLAY/STOP behave like the DB-01's.** PLAY while running pauses (Live stops in place) and PLAY again resumes with
  Continue. STOP while stopped sets `current_song_time` to 0, so the next PLAY is a Start from step 1.
- **The SHIFT layer replaces the old row of tool buttons.** The DB-01 reaches its functions through SHIFT + step keys,
  so the panel does too. The tools stay available as Live parameters.
- **Model / panel split, concatenated at build.** `device/js/model.js` is pure and node-tested. `build_device.py`
  prepends it to `panel.js` and escapes the result to ASCII, because Max's classic JS has no module loader.
- **Not-connected wash.** The panel greys over (controls stay live) with "NOT CONNECTED · <cause>" only on evidence
  (`linkStatus` in model.js): MIDI from the DB-01's OUT in the last 5 s always means connected; Max's own MIDI
  device list ([midiinfo], polled every 2 s, no node) without any DOREMiDi = "NO DOREMiDi"; db01-monitor's Identity
  facts (node `link`, ignored when older than 5 s or when an External Instrument bypasses Identity) with the DB-01's
  interface offline = "NO DOREMiDi"; no "DB-01" port but a SYNTRX II / D-THING one = "CABLE ON …" (Identity's ports
  outlive the cable, so a peer port next to a DB-01 port proves nothing). Anything else, or nothing known, = connected.
- **Redraw on change only.** The panel used to repaint everything 30 times a second. Now every message that changes
  what is drawn calls `invalidate()` (repaint + rebuild the hit rects), and the 33 ms task only polls Live's song
  time and repaints when a time-driven thing changes (`frameKey`: blink phase, bar.beat, display/LED timeouts, the
  link check) or while a short animation runs (pending pulse, key press, LED fade). With nothing moving it slows to
  250 ms and paints nothing. The never-changing layer (case, wordmarks, printed legends, triggers, knob scales) is
  drawn once into an offscreen image at 2x (sharp on Retina) and blitted; it is redrawn only when the box is scaled.
- **Readability floor, 1260 px.** No text is drawn under 8.5 px (`MIN_TEXT_PX`): a label that doesn't fit shrinks
  to that floor and is then cut with "…" (`fitLabel`). State words are 12 px or more, keys 16 px tall or more, lamps
  r ≥ 3.5. On the SHIFT layer the note names give way to the legends, two-word legends on two lines, so none is cut
  there. The extra 130 px over the old 1130 hold the shared SYNC/transport strip, not more controls.
- **Push banks; key controls Automated.** The patcher's `parameters.parameterbanks` (what Max's Parameter Banks
  window writes, by parameter long name) gives Push four banks of eight: Transport (Play, Stop, Continue, SYNC RUN,
  SYNC BPM, Resync, Mod, Bend), Step Edit (Note, Gate, Page, Follow, Length, Transpose, Rotate ◂ ▸), Pattern (Slot,
  Copy, Paste, Clear, DB-01 Bank/Pattern, Send/Auto PC) and Mod / Bend. Every parameter in them is Automated and
  Stored; only MIDI Channel and ROUTE stay stored-only. RESYNC became a parameter (`Resync`) that presses the panel's
  key. The step editors are Automated too, so node ignores note/gate/len until armed: Live's recall at load must not
  edit the selected step. Not verified on a Push yet.
- **PERF window = a subpatcher, not a file.** PERF (in the SYNC strip) sends "open" to a `[pcontrol]` on the
  device's own `[p perf]`: a jsui (`db01_perf.js` = model.js + perf.js) with big BPM, pattern, bar.beat, Live's
  transport, the DB-01's state word and 16 step LEDs. Being part of the device, it needs no send/receive names
  (several instances never cross), and the panel's outlet 1 feeds it the changed fields all the time, so it is
  current the moment it opens. `window flags float` is sent to its `[thispatcher]` at load, before it can open, so
  it floats over Live and doesn't pull Live out of full screen; the jsui fits itself to the window every 500 ms.
  Limits (not yet tried in Live): it closes when the device reloads or is deleted (press PERF again), its position
  and size aren't saved, it only draws while open, and freezing the device is untested.
