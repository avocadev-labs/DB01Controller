'use strict';
// One device pattern: up to 64 steps of {on, note, gate}. Every function returns a new pattern; nothing mutates.
// These patterns live in the Live Set. They are not the DB-01's internal patterns.

const C = require('./config');

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const isIndex = (i) => Number.isInteger(i) && i >= 0 && i < C.MAX_STEPS;

/** @returns {{length:number, steps:{on:boolean,note:number,gate:number}[]}} an empty 16-step pattern */
function empty() {
    const steps = [];
    for (let i = 0; i < C.MAX_STEPS; i++) steps.push({ on: false, note: C.DEFAULT_NOTE, gate: C.DEFAULT_GATE });
    return { length: C.STEPS_PER_PAGE, steps };
}

/**
 * Applies a change to one step.
 * @param {object} p pattern
 * @param {number} i step index 0..63
 * @param {object} change fields to replace
 * @returns {object} new pattern (the same one when the index is invalid)
 */
function updateStep(p, i, change) {
    if (!isIndex(i)) return p;
    const steps = p.steps.slice();
    steps[i] = Object.assign({}, steps[i], change);
    return Object.assign({}, p, { steps });
}

const toggle = (p, i) => (isIndex(i) ? updateStep(p, i, { on: !p.steps[i].on }) : p);
const setNote = (p, i, note) => updateStep(p, i, { note: clamp(note, 0, 127) });
/** Writes a note heard from the DB-01 into a step: the step turns on and takes the note; its gate is kept. */
const placeNote = (p, i, note) => updateStep(p, i, { on: true, note: clamp(note, 0, 127) });
const setGate = (p, i, gate) => updateStep(p, i, { gate: clamp(gate, C.MIN_GATE, C.TIE_GATE) });
const setLength = (p, n) => Object.assign({}, p, { length: clamp(n, 1, C.MAX_STEPS) });
const clear = (p) => Object.assign(empty(), { length: p.length });

/**
 * Rotates the steps inside the pattern length.
 * @param {object} p pattern
 * @param {number} dir +1 moves every step one later, -1 one earlier
 */
function rotate(p, dir) {
    const n = p.length;
    const inside = p.steps.slice(0, n);
    const moved = inside.map((_, i) => inside[(i - dir + n) % n]);
    return Object.assign({}, p, { steps: moved.concat(p.steps.slice(n)) });
}

/** Moves every note an octave up (+1) or down (-1), clamped to the MIDI range. */
function shiftOctave(p, dir) {
    return Object.assign({}, p, { steps: p.steps.map((s) => Object.assign({}, s, { note: clamp(s.note + 12 * dir, 0, 127) })) });
}

/**
 * Steps to play, as the high-priority Max chain needs them: one entry per note-on, its length in steps.
 * A tied step (gate 100 %) followed by the same note merges into one long note, because a repeated note-on
 * under a pending note-off would be cut short; followed by a different note it overlaps it slightly (legato).
 * @param {object} p pattern
 * @param {number} transpose semitones added to every note
 * @returns {{step:number, note:number, frac:number}[]}
 */
function playEvents(p, transpose) {
    const events = [];
    const n = p.length;
    let i = 0;
    while (i < n) {
        const s = p.steps[i];
        if (!s.on) { i++; continue; }
        let end = i;
        while (p.steps[end].gate >= C.TIE_GATE && end + 1 < n && p.steps[end + 1].on && p.steps[end + 1].note === s.note) end++;
        const last = p.steps[end];
        const next = end + 1 < n ? p.steps[end + 1] : null;
        const tail = last.gate >= C.TIE_GATE ? 1 + (next && next.on ? C.TIE_OVERLAP : 0) : last.gate / 100;
        events.push({ step: i, note: clamp(s.note + (transpose || 0), 0, 127), frac: Math.round((end - i + tail) * 1000) / 1000 });
        i = end + 1;
    }
    return events;
}

module.exports = { empty, toggle, setNote, placeNote, setGate, setLength, clear, rotate, shiftOctave, playEvents, isIndex };
