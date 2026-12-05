'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../device/lib/pattern');
const codec = require('../../device/lib/state_codec');

const withSteps = (list, length) => list.reduce((p, [i, note, gate]) => P.setGate(P.setNote(P.toggle(p, i), i, note), i, gate),
    P.setLength(P.empty(), length || 16));

test('edits are immutable and clamped', () => {
    const a = P.empty();
    const b = P.setNote(P.toggle(a, 3), 3, 200);
    assert.equal(a.steps[3].on, false);
    assert.equal(b.steps[3].on, true);
    assert.equal(b.steps[3].note, 127);
    assert.equal(P.setGate(a, 0, 1).steps[0].gate, 5);
    assert.equal(P.setGate(a, 0, 400).steps[0].gate, 100);
    assert.equal(P.setLength(a, 99).length, 64);
    assert.equal(P.toggle(a, 64), a, 'out-of-range index leaves the pattern alone');
});

test('playEvents: gate fraction, transpose, steps beyond the length ignored', () => {
    const p = withSteps([[0, 48, 50], [4, 50, 25], [20, 60, 50]], 16);
    assert.deepEqual(P.playEvents(p, 12), [{ step: 0, note: 60, frac: 0.5 }, { step: 4, note: 62, frac: 0.25 }]);
    assert.equal(P.playEvents(withSteps([[0, 120, 50]]), 24)[0].note, 127);
});

test('playEvents: a tie into the same note merges into one long note', () => {
    const p = withSteps([[0, 48, 100], [1, 48, 100], [2, 48, 50]]);
    assert.deepEqual(P.playEvents(p, 0), [{ step: 0, note: 48, frac: 2.5 }]);
});

test('playEvents: a tie into a different note overlaps it (legato), into a rest it fills the step', () => {
    assert.deepEqual(P.playEvents(withSteps([[0, 48, 100], [1, 50, 50]]), 0),
        [{ step: 0, note: 48, frac: 1.05 }, { step: 1, note: 50, frac: 0.5 }]);
    assert.deepEqual(P.playEvents(withSteps([[0, 48, 100]]), 0), [{ step: 0, note: 48, frac: 1 }]);
});

test('playEvents: a tie on the last step does not wrap into step 1', () => {
    const p = withSteps([[0, 48, 50], [3, 48, 100]], 4);
    assert.deepEqual(P.playEvents(p, 0), [{ step: 0, note: 48, frac: 0.5 }, { step: 3, note: 48, frac: 1 }]);
});

test('rotate stays inside the length; shiftOctave clamps', () => {
    const p = withSteps([[0, 48, 50], [3, 50, 50]], 4);
    const r = P.rotate(p, 1);
    assert.deepEqual([0, 1, 2, 3].map((i) => r.steps[i].on), [true, true, false, false]);
    assert.equal(r.steps[0].note, 50);
    assert.equal(P.rotate(r, -1).steps[3].note, 50);
    assert.equal(P.shiftOctave(withSteps([[0, 120, 50]]), 1).steps[0].note, 127);
});

test('state codec round-trips and rejects foreign data', () => {
    const slots = Array.from({ length: 8 }, P.empty);
    slots[2] = withSteps([[5, 40, 100], [63, 70, 30]], 64);
    const back = codec.decode(codec.encode(slots));
    assert.deepEqual(back, slots);
    assert.equal(codec.decode('nope'), null);
    assert.equal(codec.decode('{"v":2,"s":[]}'), null);
    const odd = codec.decode('{"v":1,"s":[[300,1,999,0]]}');
    assert.equal(odd.length, 8);
    assert.deepEqual([odd[0].length, odd[0].steps[0].on, odd[0].steps[0].note, odd[0].steps[0].gate], [64, true, 127, 5]);
});

test('placeNote turns the step on with the note and keeps its gate', () => {
    const p = P.placeNote(P.setGate(P.empty(), 2, 80), 2, 130);
    assert.deepEqual(p.steps[2], { on: true, note: 127, gate: 80 });
    assert.equal(P.placeNote(p, 64, 50), p, 'invalid index: unchanged');
});
