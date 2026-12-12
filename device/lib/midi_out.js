'use strict';
// Byte builders for the only non-note messages the device sends. Each one is documented by Erica Synths and/or
// confirmed in the firmware 1.10 MIDI dispatcher (docs/DB01_MIDI.md). No synth-parameter CCs exist, so none are built.

const C = require('./config');

const ch = (channel) => (Math.max(1, Math.min(16, channel | 0)) - 1);
const b7 = (v) => Math.max(0, Math.min(127, Math.round(v)));

/**
 * Selects a DB-01 internal pattern: Bank Select MSB 0 + LSB bank, then Program Change (firmware 1.07+).
 * @param {number} channel 1..16, the DB-01's MIN setting
 * @param {number} bank 0..7 (A..H on the device UI)
 * @param {number} pattern 0..15
 */
function patternSelect(channel, bank, pattern) {
    const c = ch(channel);
    return [0xB0 | c, C.CC_BANK_MSB, 0, 0xB0 | c, C.CC_BANK_LSB, Math.max(0, Math.min(C.BANKS - 1, bank | 0)),
        0xC0 | c, Math.max(0, Math.min(C.PATTERNS_PER_BANK - 1, pattern | 0))];
}

/**
 * Mod wheel, 14-bit: CC1 (MSB, documented) then CC33 (LSB, handled by the firmware 1.10 dispatcher). A fractional
 * value (automation) lands between two CC1 steps; a whole value keeps CC1 = value, so 7-bit behaviour is unchanged.
 * @param {number} value 0..127, fractions allowed
 */
function modWheel(channel, value) {
    const v14 = Math.round(Math.max(0, Math.min(127, Number(value) || 0)) / 127 * 16383);
    const c = 0xB0 | ch(channel);
    return [c, C.CC_MOD_WHEEL, v14 >> 7, c, C.CC_MOD_WHEEL_LSB, v14 & 0x7F];
}

/** Pitch bend; range is the DB-01's PBR setting. @param {number} value -8192..8191 */
function pitchBend(channel, value) {
    const v = Math.max(0, Math.min(16383, Math.round(value) + C.BEND_CENTER));
    return [0xE0 | ch(channel), v & 0x7F, v >> 7];
}

/** Note on for a held step key. @param {number} note 0..127 */
const noteOn = (channel, note) => [0x90 | ch(channel), b7(note), C.VELOCITY];

/** Note off (note on, velocity 0: the form the firmware tests for). @param {number} note 0..127 */
const noteOff = (channel, note) => [0x90 | ch(channel), b7(note), 0];

/** MIDI Stop (system real-time, no channel). */
const stop = () => [0xFC];

/** Stop then Start: the firmware resets to step 1 and runs (CLK = MID). */
const restart = () => [0xFC, 0xFA];

/** CC123 All Notes Off: the firmware clears its held-note stack. Bend is re-centred with it. */
const panic = (channel) => [0xB0 | ch(channel), C.CC_ALL_NOTES_OFF, 0].concat(pitchBend(channel, 0));

module.exports = { patternSelect, modWheel, pitchBend, panic, noteOn, noteOff, stop, restart };
