'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const midi = require('../../device/lib/midi_out');
const status = require('../../device/lib/status');
const notes = require('../../device/lib/notes');

test('pattern select = CC0 0, CC32 bank, Program Change pattern on the chosen channel', () => {
    assert.deepEqual(midi.patternSelect(1, 3, 1), [0xB0, 0, 0, 0xB0, 32, 3, 0xC0, 1]);
    assert.deepEqual(midi.patternSelect(16, 99, 99), [0xBF, 0, 0, 0xBF, 32, 7, 0xCF, 15]);
});

test('mod wheel, pitch bend and panic bytes', () => {
    assert.deepEqual(midi.modWheel(2, 200), [0xB1, 1, 127, 0xB1, 33, 127]);
    assert.deepEqual(midi.modWheel(1, 0), [0xB0, 1, 0, 0xB0, 33, 0]);
    for (let v = 0; v <= 127; v++) assert.equal(midi.modWheel(1, v)[2], v, 'a whole value keeps CC1 = value');
    assert.deepEqual(midi.modWheel(1, 63.25).slice(2, 3).concat(midi.modWheel(1, 63.25)[5] > 0), [63, true],
        'a fraction lands between CC1 steps through CC33');
    assert.deepEqual(midi.pitchBend(1, 0), [0xE0, 0x00, 0x40]);
    assert.deepEqual(midi.pitchBend(1, -8192), [0xE0, 0, 0]);
    assert.deepEqual(midi.pitchBend(1, 8191), [0xE0, 0x7F, 0x7F]);
    assert.deepEqual(midi.panic(1), [0xB0, 123, 0, 0xE0, 0x00, 0x40]);
});

test('note names follow Live (60 = C3)', () => {
    assert.equal(notes.name(60), 'C3');
    assert.equal(notes.name(48), 'C2');
    assert.equal(notes.describe([0x91, 61, 100]), 'note C#3 ch2');
    assert.equal(notes.describe([0x90, 61, 0]), 'off C#3 ch1');
});

const monitor = { last: '', clockBpm: null };
const helperOk = { portPresent: true, portOffline: false, assigned: true, interface: 'DOREMiDi', interfaceOnline: true, returnPath: true };

test('status: everything in place', () => {
    const live = { available: true, routed: true, outName: 'DB-01', inName: 'All Ins', channel: 1 };
    const v = status.compose(helperOk, live, { last: 'note C2 ch2', clockBpm: 120 }, 1);
    assert.deepEqual(v.rows.map((r) => r.color), [status.GREEN, status.GREEN, status.GREEN, status.GREEN]);
    assert.match(v.rows[3].text, /clock 120\.0 BPM note C2/);
    assert.equal(v.warning, '');
});

test('status: missing port, port not enabled in Live, unplugged interface, no helper', () => {
    const v = status.compose({ portPresent: false, assigned: true, interface: 'DOREMiDi', interfaceOnline: false }, { available: false, routed: false, outName: 'No Output', inName: 'All Ins' }, monitor, 1);
    assert.match(v.rows[0].text, /missing — open Avocado MIDI Identity/);
    assert.match(v.rows[1].text, /not in Live outputs/);
    assert.match(v.rows[2].text, /unplugged/);
    assert.deepEqual(status.compose(null, null, monitor, 1).rows[0].color, status.AMBER);
});

test('status: track input on the DOREMiDi warns about a THRU loop', () => {
    const v = status.compose(helperOk, { available: true, routed: true, outName: 'DB-01', inName: 'DOREMiDi' }, monitor, 1);
    assert.match(v.warning, /loop/);
});
