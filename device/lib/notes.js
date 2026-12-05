'use strict';
// Note names in Live's convention (60 = C3) and a one-line description of a received message.

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** @param {number} n MIDI note 0..127 @returns {string} e.g. "C3" */
const name = (n) => NAMES[n % 12] + (Math.floor(n / 12) - 2);

/**
 * @param {number[]} bytes one channel message from the return path
 * @returns {string} short text for the RETURN row
 */
function describe(bytes) {
    const [status, d1, d2] = bytes;
    const chan = (status & 0x0F) + 1;
    switch (status & 0xF0) {
    case 0x90: return d2 > 0 ? `note ${name(d1)} ch${chan}` : `off ${name(d1)} ch${chan}`;
    case 0x80: return `off ${name(d1)} ch${chan}`;
    case 0xB0: return `CC${d1}=${d2} ch${chan}`;
    case 0xC0: return `PC ${d1} ch${chan}`;
    case 0xE0: return `bend ch${chan}`;
    default: return `0x${status.toString(16)} ch${chan}`;
    }
}

module.exports = { name, describe };
