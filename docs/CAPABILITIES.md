# DB-01 capability matrix

What this device can do with an Erica Synths **Bassline DB-01** (firmware 1.10, the latest as of 2026-11-02), split
the way the panel shows it. MIDI byte-level facts and their sources are in [DB01_MIDI.md](DB01_MIDI.md).

Sources:
- **M**: English user manual, 2021-03-09 (still the current English edition), page numbers = PDF pages.
- **CL**: firmware changelogs 1.07 and 1.10 on ericasynths.lv. Firmware 1.08 (2022-01-28) is also listed; its
  changelog wasn't found.
- **FW**: static analysis of the 1.10 image (`~/Documents/Research/db01-firmware-re`).
- Erica Synths publishes no MIDI implementation chart. A new German manual (2026-08-31) exists and wasn't reviewed.
- Nothing below has been tested on the hardware.

The DB-01 has DIN MIDI IN and MIDI OUT. The OUT is switchable to THRU (MOT setting); there is no USB-MIDI (M p4).
Unlike a receive-only unit, the DB-01 **can answer**. With MCK on and its OUT cabled back to the DOREMiDi's MIDI IN,
it sends clock F8, FA/FB/FC and its own notes (M p4, FW). The panel shows that as **confirmed**. Without the return
cable the DB-01's state is only **assumed**.

## 1. Directly controllable over MIDI

| Feature | Message | Condition | Source |
|---|---|---|---|
| Play notes | Note On/Off (velocity ignored except 0) | MIN = the device's channel | M p4, FW |
| Run from step 1 / continue / stop the internal sequencer | MIDI Start / Continue / Stop, plus clock F8 (Live's MIDI Sync) | **CLK = MID** (SHIFT+CONFIG) | M p18, FW |
| Internal pattern A01–H16 | Bank Select CC0 + CC32, then Program Change | fw ≥ 1.07. MIP decides whether it switches at once or at the pattern's end (fw 1.10) | CL, FW |
| Mod wheel | CC1 (+ CC33 LSB) | — | M p4, FW |
| Pitch bend | Pitch bend, range = PBR 0–12 | — | M p4, FW |
| All notes off | CC123 | — | FW |

Not available: velocity/accent, any synth-parameter CC (cutoff, resonance, drive, envelopes, LFO, FM…), SysEx,
aftertouch and Song Position. The firmware only compares CC 0, 1, 32, 33 and 123.

## 2. Front panel only (no MIDI path)

- **Sound:** DRIVE, DETUNE, VCA ENV, VCO wave, VCF BP/LP, VCF ENV, RESONANCE, CUTOFF, FM/SUB/NOISE LVL, LFO RATE/LVL,
  ENV/CV LVL (M p4–p5).
- **Sequencer tracks:** accent, slide, mod and pitch envelope; step probability; play mode FWD/BWD/RND/PP/PPZ; master
  shuffle (M p6–p10).
- **Scales** (8 factory + 16 user, microtonal), **arpeggiator**, **RND PATT**, the LFO menu (M p11–p14).
- **Saving and pattern work:** saving patterns (REC), deleting, pattern chaining (not saved), pattern reload, live
  automation record (M p15–p17).
- **The DB-01's own transport:** PLAY = pause/resume, STOP = reset, SHIFT+PLAY = restart/keyboard mode (M p5–p8).
  The DB-01 only reports these when MCK is on and its OUT is cabled back.
- **CONFIG:**
  - MIDI settings: CLK, MIN, MOT, MCK, MIP, PBR.
  - Other settings: BRF bar follow, VOL, TUN 430–450 Hz, BKP audio backup, CAL, VER, RST.
  - Sources: M p18–p19, CL.
- **Jacks:** CLK IN/OUT (4 ppq), CV/GATE IN/OUT, C.OFF CV, MAIN OUT.

## 3. Provided by this device (sequenced or simulated in Live)

| Feature | How | Shown as |
|---|---|---|
| Transport | **Live's** transport is the one state. ▷ = start, or pause/resume like the DB-01's PLAY. □ = stop, or (when already stopped) back to bar 1 like the DB-01's STOP. ▷❙ = continue. Live's MIDI Sync sends F8/FA/FB/FC to the "DB-01" port | Lamps: PLAY red = playing, blinking = paused, amber ring = sent to Live and not yet confirmed; STOP red = stopped |
| DB-01 confirmation | db01-monitor listens on the DOREMiDi's MIDI IN: FA/FB/FC, clock BPM, notes | Green "DB-01 OUT: START ✓", amber on conflict (DB-01 says STOP while Live plays) or silence |
| 64-step sequencer | 16 step keys × 4 bars, per-step on, note, gate, TIE; 8 slots saved with the Live Set; rotate, octave, transpose, clear, copy/paste, page follow | Step lights: half lit = active, full = playhead (notes this device sends) |
| Accent-free sequencing | Notes at fixed velocity, because the DB-01 ignores velocity | — |
| Hardware-style editing | SELECT/GATE and BACK/NOTE encoders edit the selected step. SHIFT + step key = the DB-01's own legend under it; LAST STEP, TRANSP, CLEAR, COPY, PASTE, BANK and PATTERN work, ACC/SLIDE/MOD/PITCH ENV/PLAY MODE/SCALE/ARPEGG/LFO/RND PATT are shown dimmed (no MIDI path). ROT = SHIFT + BAR or Shift + arrows, SLOT = SHIFT + OCT | 7-segment display + caption |

The DB-01's internal sequencer and this device's sequencer run together on Live's clock. The device can't read or edit
the internal one.

## 4. Pending verification on the hardware

1. CLK = MID with Live's Sync on "DB-01": Start resets to step 1, Continue resumes, Stop halts (FW: sync-mode gate).
2. Whether the DB-01 echoes FA/FB/FC on its OUT when slaved to MIDI (the panel's "confirmed" depends on it), and
   whether its clock out runs while stopped.
3. Bank Select + PC across A01–H16, with both MIP settings.
4. What the mod wheel modulates (not documented).
5. TIE into a different note: does the DB-01 glide on overlapping MIDI notes?
6. The jsui panel inside Live (drawing, LiveAPI observers, `current_song_time` set by STOP). It has only been run in
   node with Max stubs.
