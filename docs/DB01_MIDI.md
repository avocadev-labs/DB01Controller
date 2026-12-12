# DB-01 MIDI implementation (firmware 1.10)

Erica Synths publishes no MIDI implementation chart for the Bassline DB-01. This page puts together what the
manual and the firmware changelogs say, and what the 1.10 firmware code does (static analysis of the decoded image
in `~/Documents/Research/db01-firmware-re`). **Nothing below has been tested on the hardware yet.** The last column
says what the device does with each item.

1.10 (news post 2023-12-08) is still the latest firmware as of 2026-11-04.

## Sources

- **M**: English user manual, 2021-03-09, pages 4 and 18 (`ref/agent-research/DB01_manual.pdf`).
- **1.07**: changelog at https://www.ericasynths.lv/news/bassline-107/ ("Pattern switching with MIDI program change
  messages… "Bank" selects bank, "Program" selects pattern… 8 banks of 16 patterns").
- **1.10**: changelog at https://www.ericasynths.lv/news/bassline-db-01-firmware-110/. Adds the MIP setting:
  whether a pattern change received over MIDI switches at once or at the end of the current pattern.
- **C**: community reports (forums), labelled per row; not official.
- **FW**: firmware 1.10 MIDI dispatcher, reached from the `.data` initialiser through the callback at RAM
  0x20000340. The callback starts as 0x08012661 and jumps with `b.w 0x08016114`. The byte-level parser is
  `FUN_08017c3a`.

## Ports and settings

| Item | Fact | Source |
|---|---|---|
| Ports | DIN MIDI IN, DIN MIDI OUT (switchable to THRU). No USB-MIDI. | M |
| MIN | Receive channel 1–16. Turning counter-clockwise sets it to OFF. No omni. | M |
| MOT | Send channel 1–16, or THRU | M |
| CLK | INT / EXT (4 ppq on CLK IN) / MID (MIDI clock) | M |
| MCK | MIDI clock out on/off | M |
| MIP | "MIDI instant prog change": switch at once, or "after completing the pattern play-through". It is in the second settings menu (hold SHIFT + +1 OCT, press -1 OCT), next to SER CCI CCO MNO PBR DCV DGA. Values and default undocumented. **Cannot be set over MIDI.** | 1.10, C |
| PBR | Pitch bend range 0–12 semitones | German manual (Erica-hosted) |

## Received

| Message | What the DB-01 does | Source | This device |
|---|---|---|---|
| Note On / Off | Plays the voice. Held notes go on a stack with last/lowest/highest tracking. Velocity 0 = note off | M, FW | Sequencer and track MIDI |
| Velocity | **Ignored**: only tested for 0. No accent from velocity | FW | Sends a fixed 100. No accent control (no MIDI path exists) |
| Clock F8 | Drives the sequencer only when the clock source is MIDI; also feeds a tempo estimator | M, FW | Comes from Live's MIDI Sync to the "DB-01" port |
| Start FA | Resets to step 1 and runs. Acted on only in sync mode 2 (inferred = CLK MID) | FW | Live transport ▶ |
| Continue FB | Runs without resetting. Same sync-mode gate | FW | Live transport CONT |
| Stop FC | Stops. Same sync-mode gate | FW | Live transport ■ |
| Song Position F2 | Ignored | FW | — |
| Bank Select CC0 + CC32 | 14-bit bank, applied by the next Program Change. Erica support (relayed): CC32 0–7 = banks 1–8 (A–H). Working recipe: CC0=0, CC32=bank, PC | 1.07, FW, C | Sends CC0 = 0, CC32 = bank 0–7 (A–H) |
| Program Change | With the bank selected: pattern 0–15 (displayed 1–16; the 1.07 example counts from 1). Acted on only if bank ≤ 15 and program ≤ 15; PC 16+ ignored (matches Elektron reports). Display flashes "MPC" on receipt | 1.07, FW, C | PTN 1–16 + SEND / AUTO; Companion PC NOW / AT BAR |
| CC1 / CC33 | Mod wheel MSB/LSB | M, FW | MOD dial: CC1 then CC33, 14-bit (fractional automation lands between CC1 steps) |
| CC123 | All Notes Off: clears the held-note stack | FW | PANIC (with bend re-centred) |
| Any other CC | **Not handled**: the dispatcher compares only 0, 1, 32, 33, 123 | FW | **None sent.** No Cutoff/Resonance/Drive/FM CCs exist |
| Pitch bend | Stored as a signed 14-bit offset | M, FW | BEND dial |
| Aftertouch (poly/channel) | Not handled | FW | — |
| SysEx | Not handled (the SysEx callback is null) | FW | — |

## Transmitted (MIDI OUT)

Per the manual, the OUT sends clock, notes and glide. The firmware sends:
- F8 clock, FA, FB and FC; a restart is sent as FC then FA.
- Note On always at velocity 127, Note Off as 0x80 with velocity 0. Note numbers include the MIDI Note Offset
  setting.
- NOTE LINK relies on that velocity: a note-on heard on the return path at any velocity but ours (100) is the DB-01's
  own and is written into the device pattern (sounding step while running, selected step while stopped). Gates are
  not captured: the OUT sends a note-off only when the note changes.
- A note-off only when the note changes. So the DB-01's own legato reaches its OUT as overlapping notes (inferred).

No CC, PC or SysEx transmission was found; that search was not exhaustive. The device shows whatever arrives on the
interface's MIDI IN in its RETURN row. It cannot tell the DB-01's OUT from a THRU echo or another cable.

## Pattern-change timing and other sequencers (community, C)

Sources: elektronauts threads 158396, 164728, 103966; mpc-forums p=1892543; gearspace 1446172 (search snippets only).

- A PC must arrive **before** the DB-01's pattern restarts, ideally ≥ a 16th early; one sent on the loop point
  switches a loop late. The Companion's PC AT BAR sends one 16th before the next bar for this reason.
- MIP off: one MPC1000 user saw the switch a full extra loop late. MIP on: step 1 triggered twice and the pattern
  ran ~a step late; Erica support suspected a firmware bug. Unverified here.
- Analog Rytm sends PC without Bank Select: only bank A reachable. A4 / Octatrack / Machinedrum send PC 16–31 for
  bank B with CC0 only: ignored unless a Midihub/RK-002 remaps. Octatrack per-part SBNK/PROG works. Digitone
  p-locked PC works.
- Ableton clip Program Change fields count from 1: Bank 1 / Pgm 1 = CC32 0 / PC 0.

## Liveness (tested 2026-11-04)

Idle DB-01 sent nothing in 90 s: no Active Sensing, no reply to a SysEx Identity Request (SysEx is not handled).
So "DB-01 switched off" cannot be told from "on and idle" over MIDI.

## Still to verify on the hardware

1. CLK = MID with Live's MIDI Sync on the "DB-01" port: Start resets to step 1, Continue resumes, Stop halts.
2. Bank Select + PC switches A01–H16. Check both MIP settings.
3. Mod wheel: what it modulates (not documented).
4. Sequencer TIE (100 % gate into a different note): whether the DB-01 glides on overlapping MIDI notes.
