'use strict';
// The device's state machine. Receives every message from the patcher (UI, Live routing reports, helper lines),
// keeps the eight device patterns, and emits messages back. Pure apart from the injected emit/timer functions.
//
// Rule: nothing reaches the DB-01 until the device is armed (C.ARM_MS after the patcher is ready), so loading a
// Live Set or restoring parameters never sends a Program Change, mod wheel or bend.

const C = require('./config');
const P = require('./pattern');
const codec = require('./state_codec');
const midi = require('./midi_out');
const notes = require('./notes');
const status = require('./status');

const LED_ON = [1.0, 0.25, 0.2, 1];
const LED_OFF = [0.22, 0.22, 0.23, 1];

/**
 * @param {{emit: function(string, ...*), setTimeout: function, clearTimeout: function}} io
 * @returns {{handle: function(string, ...*), state: object}}
 */
function createController(io) {
    const S = {
        slots: Array.from({ length: C.SLOTS }, P.empty), slot: 0, page: 0, follow: true, seq: true, transpose: 0,
        channel: 1, bank: 0, ptn: 0, autopc: false, tlink: true, nlink: true, mod: 0, bend: 0, sel: 0, pos: -1, clipboard: null,
        armed: false, helper: null, live: null, monitor: { last: '', clockBpm: null },
        pending: [], flushTimer: null, leds: {}, held: null, keyboard: new Set(),
    };
    const emit = io.emit;

    // ---------------------------------------------------------------- output helpers
    const current = () => S.slots[S.slot];

    function send(bytes) {
        if (!S.armed) return;
        S.pending = S.pending.concat(bytes);
        if (!S.flushTimer) S.flushTimer = io.setTimeout(flush, C.FLUSH_MS);
    }

    function flush() {
        S.flushTimer = null;
        if (S.pending.length) emit('midi', ...S.pending);
        S.pending = [];
    }

    function flash(led) {
        if (S.leds[led]) io.clearTimeout(S.leds[led]);
        else emit(led, ...LED_ON);
        S.leds[led] = io.setTimeout(() => { S.leds[led] = null; emit(led, ...LED_OFF); }, C.LED_MS);
    }

    function writeColl() {
        emit('coll', 'clear');
        P.playEvents(current(), S.transpose).forEach((e) => emit('coll', e.step, e.note, C.VELOCITY, e.frac));
        emit('modulo', current().length);
    }

    function drawGrid() {
        const p = current();
        const first = S.page * C.STEPS_PER_PAGE;
        const cells = [];
        for (let k = 0; k < C.STEPS_PER_PAGE; k++) {
            const s = p.steps[first + k];
            cells.push(s.on ? 1 : 0, s.note, s.gate);
        }
        const rel = (i) => (i >= first && i < first + C.STEPS_PER_PAGE ? i - first : -1);
        emit('grid', 'steps', ...cells);
        emit('grid', 'view', S.page, p.length, rel(S.sel), rel(S.pos), first);
    }

    function drawEditors() {
        const s = current().steps[S.sel];
        emit('set_note', s.note);
        emit('set_gate', s.gate);
        emit('set_len', current().length);
        emit('set_page', S.page);
        const gate = s.gate >= C.TIE_GATE ? 'TIE' : `GATE ${s.gate}%`;
        emit('info', `STEP ${String(S.sel + 1).padStart(2, '0')}  ${s.on ? 'ON' : 'off'}  ${notes.name(s.note)}  ${gate}`);
    }

    function drawStatus() {
        const view = status.compose(S.helper, S.live, S.monitor, S.channel);
        view.rows.forEach((r, k) => { emit(`row${k + 1}`, r.text); emit(`dot${k + 1}`, ...r.color, 1); });
        emit('warn', view.warning || (S.armed ? '' : 'arming — nothing is sent while the device loads'));
    }

    /** Applies a pattern change everywhere: playback table, grid, editors, Live Set state. */
    function commit(next) {
        S.slots = S.slots.map((p, k) => (k === S.slot ? next : p));
        writeColl();
        drawGrid();
        drawEditors();
        emit('state', codec.encode(S.slots));
    }

    // A held step key sounds its note (transposed like playback) until it is released; one note at a time.
    function holdNote() {
        const n = Math.max(0, Math.min(127, current().steps[S.sel].note + S.transpose));
        if (n === S.held) return;
        unholdNote();
        send(midi.noteOn(S.channel, n));
        S.held = n;
    }

    function unholdNote() {
        if (S.held === null) return;
        send(midi.noteOff(S.channel, S.held));
        S.held = null;
    }

    function selectPage(page) {
        S.page = Math.max(0, Math.min(C.PAGES - 1, page | 0));
        drawGrid();
        drawEditors();
    }

    const cell = (k) => S.page * C.STEPS_PER_PAGE + (k | 0);

    function route() {
        if (S.live && S.live.ext) { emit('warn', `${S.live.ext} sends to the hardware — set its MIDI To instead`); return; }
        if (S.armed) emit('live', 'route', S.channel);
    }

    function sendPattern() {
        send(midi.patternSelect(S.channel, S.bank, S.ptn));
    }

    // ---------------------------------------------------------------- inbound handlers
    const handlers = {
        // patcher lifecycle
        ready() {
            writeColl(); drawGrid(); drawEditors(); drawStatus();
            emit('resync');
            io.setTimeout(() => { S.armed = true; drawStatus(); if (S.live && S.live.available && S.live.unset) route(); }, C.ARM_MS);
        },
        restore(text) {
            const slots = codec.decode(text);
            if (!slots) return;
            S.slots = slots;
            writeColl(); drawGrid(); drawEditors();
        },
        // Live parameters
        slot(v) { S.slot = Math.max(0, Math.min(C.SLOTS - 1, v | 0)); S.sel = Math.min(S.sel, C.MAX_STEPS - 1); writeColl(); drawGrid(); drawEditors(); },
        page(v) { selectPage(v); },
        follow(v) { S.follow = !!v; },
        seq(v) { S.seq = !!v; emit('run', S.seq ? 1 : 0); },
        transpose(v) { S.transpose = Math.max(-24, Math.min(24, v | 0)); writeColl(); },
        chan(v) { unholdNote(); handlers.kbclear(); S.channel = Math.max(1, Math.min(16, v | 0)); emit('channel', S.channel); if (S.live && S.live.routed) route(); drawStatus(); },
        bank(v) { S.bank = Math.max(0, Math.min(C.BANKS - 1, v | 0)); if (S.autopc) sendPattern(); },
        ptn(v) { S.ptn = Math.max(0, Math.min(C.PATTERNS_PER_BANK - 1, v | 0)); if (S.autopc) sendPattern(); },
        autopc(v) { S.autopc = !!v; },
        tlink(v) { S.tlink = !!v; },
        nlink(v) { S.nlink = !!v; },
        mod(v) { S.mod = v; send(midi.modWheel(S.channel, v)); },
        bend(v) { S.bend = v; send(midi.pitchBend(S.channel, v)); },
        // selected-step editors and pattern tools
        // The step editors are Automated parameters: Live recalls them at load, which must never edit the pattern.
        note(v) { if (S.armed) commit(P.setNote(current(), S.sel, v)); },
        gate(v) { if (S.armed) commit(P.setGate(current(), S.sel, v)); },
        len(v) { if (S.armed) commit(P.setLength(current(), v)); },
        clear() { commit(P.clear(current())); },
        copy() { S.clipboard = current(); emit('warn', `pattern ${S.slot + 1} copied`); },
        paste() { if (S.clipboard) commit(S.clipboard); },
        left() { commit(P.rotate(current(), -1)); },
        right() { commit(P.rotate(current(), 1)); },
        octdown() { commit(P.shiftOctave(current(), -1)); },
        octup() { commit(P.shiftOctave(current(), 1)); },
        // step grid (cell index 0..15 on the visible page)
        toggle(k) { S.sel = cell(k); commit(P.toggle(current(), S.sel)); },
        select(k) { S.sel = cell(k); drawGrid(); drawEditors(); },
        dragnote(k, v) { S.sel = cell(k); commit(P.setNote(current(), S.sel, v)); if (S.held !== null) holdNote(); },
        hold(k) { S.sel = cell(k); drawGrid(); drawEditors(); holdNote(); },
        unhold() { unholdNote(); },
        // keyboard mode: notes played from the computer keyboard or the piano keys, on until released
        kbon(n) { if (!S.keyboard.has(n)) { S.keyboard.add(n); send(midi.noteOn(S.channel, n)); } },
        kboff(n) { if (S.keyboard.delete(n)) send(midi.noteOff(S.channel, n)); },
        kbclear() { S.keyboard.forEach((n) => send(midi.noteOff(S.channel, n))); S.keyboard.clear(); },
        draggate(k, v) { S.sel = cell(k); commit(P.setGate(current(), S.sel, v)); },
        // DB-01 messages and transport (explicit presses: allowed once armed)
        sendpc() { sendPattern(); },
        panic() { send(midi.panic(S.channel)); },
        // RESYNC: the panel times it to Live's bar line; Stop then Start makes the unit restart from step 1
        realign(running) { sendPattern(); send(running ? midi.restart() : midi.stop()); },
        route() { route(); },
        play() { emit('live', 'play'); },
        stop() { emit('live', 'stop'); },
        cont() { emit('live', 'cont'); },
        // high-priority playhead (absolute step inside the pattern length)
        pos(i) {
            S.pos = i | 0;
            const page = Math.floor(S.pos / C.STEPS_PER_PAGE);
            if (S.follow && page !== S.page) selectPage(page); else drawGrid();
        },
        stopped() { S.pos = -1; drawGrid(); },
        outact() { flash('ledout'); },
        // Live routing report from db01live.js: available routed outName inName channel playing error external
        live(available, routed, outName, inName, channel, playing, error, external) {
            const ext = external ? String(external) : '';
            S.live = { available: !!available, routed: !!routed || !!ext, outName: String(outName), inName: String(inName),
                channel: channel | 0, playing: !!playing, unset: !ext && /^(none|no output)$/i.test(String(outName)),
                error: error && !ext ? String(error) : '', ext };
            if (!S.live.playing && S.pos >= 0) handlers.stopped();
            drawStatus();
        },
    };

    /**
     * NOTE LINK: a note the DB-01 plays itself lands in the device pattern, at the sounding step while running and at
     * the selected step while stopped. The DB-01's own note-ons arrive at velocity 127; our notes echo back through its
     * THRU at the velocity we sent, so only velocities other than ours count. Stored untransposed, so playback repeats
     * what the unit played.
     */
    function captureNote(bytes) {
        if (!S.nlink || bytes.length < 3 || (bytes[0] & 0xf0) !== 0x90 || bytes[2] === 0 || bytes[2] === C.VELOCITY) return;
        const step = S.pos >= 0 ? S.pos : S.sel;
        commit(P.placeNote(current(), step, bytes[1] - S.transpose));
    }

    /**
     * Lines from db01-monitor (already parsed JSON). Return-path events also go to the panel as 'ret', which shows them
     * as the DB-01's own report beside Live's transport (clock bpm -1 = pulses stopped).
     */
    function helperLine(line) {
        if (line.type === 'status') { S.helper = line; emitLink(); }
        else if (line.type === 'midi') { S.monitor.last = notes.describe(line.bytes); flash('ledin'); emit('ret', 'midi', ...line.bytes); captureNote(line.bytes); }
        else if (line.type === 'clock') { S.monitor.clockBpm = line.bpm; emit('ret', 'clock', line.bpm === null ? -1 : line.bpm); }
        else if (line.type === 'transport') { S.monitor.last = `DB-01 OUT ${line.state}`; emit('ret', 'transport', line.state); }
        drawStatus();
    }

    /** Identity facts for the panel's connection check; an External Instrument on the track bypasses Identity's port. */
    function emitLink() {
        const viaIdentity = !(S.live && S.live.ext);
        emit('link', viaIdentity ? 1 : 0, S.helper.assigned ? 1 : 0, S.helper.interfaceOnline ? 1 : 0);
    }

    function helperGone() { S.helper = null; drawStatus(); }

    return {
        state: S,
        selectors: Object.keys(handlers),
        handle(selector, ...args) { if (handlers[selector]) handlers[selector](...args); },
        helperLine,
        helperGone,
    };
}

module.exports = { createController, LED_ON, LED_OFF };
