'use strict';
// Turns what the helper sees in CoreMIDI and what Live reports about the track into the four status rows.
// Wording rule: the Mac can verify ports and interfaces, never the DB-01 itself (a USB–MIDI cable can't tell).

const C = require('./config');

const GREEN = [0.36, 0.86, 0.45];
const AMBER = [0.98, 0.66, 0.18];
const RED = [0.95, 0.27, 0.22];
const GREY = [0.45, 0.46, 0.47];

const row = (color, text) => ({ color, text });

function portRow(helper, live) {
    if (live && live.ext) return row(GREEN, `PORT  any — ${live.ext} picks it`);
    if (!helper) return row(AMBER, 'PORT  helper not running');
    if (!helper.portPresent) return row(RED, `PORT  "${C.PORT_NAME}" missing — open Avocado MIDI Identity`);
    return helper.portOffline ? row(AMBER, `PORT  "${C.PORT_NAME}" offline`) : row(GREEN, `PORT  "${C.PORT_NAME}" ready`);
}

function trackRow(live, channel) {
    if (!live) return row(GREY, 'TRACK  reading Live routing…');
    if (live.ext) return row(GREEN, `TRACK  → ${live.ext} (its MIDI To = the DB-01's interface)`);
    if (live.error) return row(RED, `TRACK  ${live.error}`);
    if (live.routed) return row(GREEN, `TRACK  MIDI To ${C.PORT_NAME} · Ch ${live.channel || channel}`);
    if (!live.available) return row(RED, `TRACK  ${C.PORT_NAME} not in Live outputs: Prefs ▸ MIDI ▸ Track ON`);
    return row(AMBER, `TRACK  MIDI To "${live.outName}" — press ROUTE`);
}

function interfaceRow(helper) {
    if (!helper || !helper.assigned) return row(GREY, 'IFACE  not declared in Identity');
    const name = helper.interface || 'DOREMiDi';
    return helper.interfaceOnline ? row(GREEN, `IFACE  ${name} online`) : row(RED, `IFACE  ${name} unplugged (dropped)`);
}

function returnRow(helper, monitor) {
    if (!helper || !helper.returnPath) return row(GREY, 'RETURN  no MIDI IN path');
    if (monitor.clockBpm) return row(GREEN, `RETURN  clock ${monitor.clockBpm.toFixed(1)} BPM ${monitor.last || ''}`.trim());
    if (monitor.last) return row(GREEN, `RETURN  ${monitor.last}`);
    return row(GREY, 'RETURN  listening — nothing heard');
}

/** A track input on the DB-01's own return would loop its OUT (or THRU) back into it. */
function loopWarning(live, helper) {
    if (!live || !live.inName) return '';
    const input = live.inName.toLowerCase();
    const risky = [C.PORT_NAME, helper && helper.interface, 'doremidi'].filter(Boolean).some((n) => input.includes(String(n).toLowerCase()));
    return risky ? `⚠ MIDI From "${live.inName}" can loop the DB-01 OUT back in — pick another input` : '';
}

/**
 * @param {object|null} helper last helper status line, null when the helper isn't running
 * @param {object|null} live last Live routing report from db01live.js
 * @param {{last:string, clockBpm:number|null}} monitor what arrived on the return path
 * @param {number} channel selected MIDI channel
 * @returns {{rows:{color:number[],text:string}[], warning:string}}
 */
function compose(helper, live, monitor, channel) {
    return {
        rows: [portRow(helper, live), trackRow(live, channel), interfaceRow(helper), returnRow(helper, monitor)],
        warning: loopWarning(live, helper),
    };
}

module.exports = { compose, GREEN, AMBER, RED, GREY };
