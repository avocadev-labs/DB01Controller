'use strict';
// Encodes the eight device patterns as one compact JSON string for the pattr blob saved in the Live Set,
// and validates it on the way back in (a hand-edited or older Set must not break the device).

const C = require('./config');
const P = require('./pattern');

/**
 * @param {object[]} slots patterns
 * @returns {string} {"v":1,"s":[[length, on,note,gate, on,note,gate, ...], ...]}
 */
function encode(slots) {
    const s = slots.map((p) => [p.length].concat(...p.steps.map((st) => [st.on ? 1 : 0, st.note, st.gate])));
    return JSON.stringify({ v: C.STATE_VERSION, s });
}

/**
 * @param {string} text saved state
 * @returns {object[]|null} exactly C.SLOTS patterns, or null when the text is not a state this device wrote
 */
function decode(text) {
    let data;
    try { data = JSON.parse(String(text)); } catch (e) { return null; }
    if (!data || data.v !== C.STATE_VERSION || !Array.isArray(data.s)) return null;
    const slots = [];
    for (let k = 0; k < C.SLOTS; k++) slots.push(decodeSlot(data.s[k]));
    return slots;
}

function decodeSlot(row) {
    if (!Array.isArray(row)) return P.empty();
    let p = P.setLength(P.empty(), row[0]);
    for (let i = 0; i < C.MAX_STEPS; i++) {
        const at = 1 + i * 3;
        if (row.length < at + 3) break;
        p = P.setGate(P.setNote(p, i, row[at + 1]), i, row[at + 2]);
        if (row[at] === 1) p = P.toggle(p, i);
    }
    return p;
}

module.exports = { encode, decode };
