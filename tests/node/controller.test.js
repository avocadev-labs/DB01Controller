'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createController } = require('../../device/lib/controller');
const C = require('../../device/lib/config');

function rig() {
    const out = [];
    let timers = [];
    const io = {
        emit: (...a) => out.push(a),
        setTimeout: (fn) => { timers.push(fn); return timers.length; },
        clearTimeout: () => {},
    };
    const c = createController(io);
    const runTimers = () => { const t = timers; timers = []; t.forEach((fn) => fn()); };
    const sent = () => out.filter((m) => m[0] === 'midi').map((m) => m.slice(1));
    const take = (sel) => out.filter((m) => m[0] === sel);
    const arm = () => { c.handle('ready'); runTimers(); };
    return { c, out, runTimers, sent, take, arm };
}

test('nothing is transmitted while the device loads and restores parameters', () => {
    const r = rig();
    r.c.handle('ready');
    r.c.handle('autopc', 1); r.c.handle('bank', 2); r.c.handle('ptn', 5); r.c.handle('mod', 64); r.c.handle('bend', 100);
    r.c.handle('live', 1, 0, 'No Output', 'All Ins', 1, 0);
    assert.deepEqual(r.sent(), []);
    assert.deepEqual(r.take('live'), [], 'no routing change before arming');
    assert.deepEqual(r.take('resync'), [['resync']], 'asks the patcher for cached parameter values');
});

test('step editors are Automated parameters: their recall at load never edits the pattern', () => {
    const r = rig();
    r.c.handle('ready');
    r.c.handle('note', 70); r.c.handle('gate', 100); r.c.handle('len', 3);
    assert.equal(r.c.state.slots[0].steps[0].note, C.DEFAULT_NOTE);
    assert.equal(r.c.state.slots[0].length, 16);
    r.runTimers();
    r.c.handle('note', 70);
    assert.equal(r.c.state.slots[0].steps[0].note, 70, 'once armed they edit the selected step');
});

test('after arming: auto routing of an unset track, auto PC, batched bytes', () => {
    const r = rig();
    r.c.handle('ready');
    r.c.handle('live', 1, 0, 'No Output', 'All Ins', 1, 0);
    r.c.handle('chan', 3);
    r.runTimers();                                     // arm timer
    assert.deepEqual(r.take('live'), [['live', 'route', 3]]);
    r.c.handle('autopc', 1); r.c.handle('bank', 1); r.c.handle('ptn', 4);
    r.runTimers();                                     // flush timer
    assert.deepEqual(r.sent(), [[0xB2, 0, 0, 0xB2, 32, 1, 0xC2, 0, 0xB2, 0, 0, 0xB2, 32, 1, 0xC2, 4]]);
});

test('a track already routed elsewhere is left alone until ROUTE is pressed', () => {
    const r = rig();
    r.c.handle('ready');
    r.c.handle('live', 1, 0, 'SYNTRX II', 'All Ins', 1, 0);
    r.runTimers();
    assert.deepEqual(r.take('live'), []);
    r.c.handle('route');
    assert.deepEqual(r.take('live'), [['live', 'route', 1]]);
});

test('grid edits rewrite the playback table, grid and Live Set state', () => {
    const r = rig();
    r.arm();
    r.c.handle('page', 1);
    r.out.length = 0;
    r.c.handle('toggle', 2);                           // step 19 on page 2
    assert.equal(r.c.state.sel, 18);
    assert.deepEqual(r.take('coll'), [['coll', 'clear']], 'step 19 is beyond the 16-step length');
    r.c.handle('len', 32);
    assert.deepEqual(r.take('coll').slice(-1)[0], ['coll', 18, C.DEFAULT_NOTE, C.VELOCITY, 0.5]);
    assert.deepEqual(r.take('modulo').slice(-1)[0], ['modulo', 32]);
    r.c.handle('dragnote', 2, 55);
    assert.equal(r.c.state.slots[0].steps[18].note, 55);
    const grid = r.take('grid').filter((m) => m[1] === 'steps').slice(-1)[0];
    assert.deepEqual(grid.slice(2 + 6, 2 + 9), [1, 55, 50]);
    assert.ok(r.take('state').length >= 3);
});

test('restore loads saved patterns; slots, copy/paste and clear', () => {
    const a = rig();
    a.arm();
    a.c.handle('toggle', 0); a.c.handle('note', 40);
    const saved = a.take('state').slice(-1)[0][1];
    const b = rig();
    b.c.handle('restore', saved);
    assert.equal(b.c.state.slots[0].steps[0].note, 40);
    b.c.handle('copy'); b.c.handle('slot', 3); b.c.handle('paste');
    assert.equal(b.c.state.slots[3].steps[0].on, true);
    b.c.handle('clear');
    assert.equal(b.c.state.slots[3].steps[0].on, false);
    assert.equal(b.c.state.slots[0].steps[0].on, true);
    b.c.handle('restore', 'garbage');
    assert.equal(b.c.state.slots[0].steps[0].note, 40, 'unreadable state is ignored');
});

test('playhead follows pages; stopping Live clears it', () => {
    const r = rig();
    r.arm();
    r.c.handle('len', 64);
    r.c.handle('pos', 37);
    assert.equal(r.c.state.page, 2);
    r.c.handle('follow', 0);
    r.c.handle('pos', 50);
    assert.equal(r.c.state.page, 2);
    r.c.handle('live', 1, 1, 'DB-01', 'All Ins', 1, 0);
    assert.equal(r.c.state.pos, -1);
});

test('transport buttons drive Live; panic sends CC123 + centred bend once armed', () => {
    const r = rig();
    r.c.handle('play'); r.c.handle('stop'); r.c.handle('cont');
    assert.deepEqual(r.take('live'), [['live', 'play'], ['live', 'stop'], ['live', 'cont']]);
    r.c.handle('ready'); r.runTimers();
    r.c.handle('panic'); r.runTimers();
    assert.deepEqual(r.sent(), [[0xB0, 123, 0, 0xE0, 0, 0x40]]);
});

test('helper lines feed the status rows and the IN LED', () => {
    const r = rig();
    r.c.helperLine({ type: 'status', portPresent: true, portOffline: false, assigned: true, interface: 'DOREMiDi', interfaceOnline: true, returnPath: true });
    r.c.helperLine({ type: 'midi', bytes: [0x91, 36, 127] });
    r.c.helperLine({ type: 'clock', bpm: 124.5 });
    assert.match(r.take('row4').slice(-1)[0][1], /clock 124\.5 BPM note C1 ch2/);
    assert.ok(r.take('ledin').length >= 1);
    r.c.helperGone();
    assert.match(r.take('row1').slice(-1)[0][1], /helper not running/);
});

test('helper status lines send the Identity facts to the panel as link', () => {
    const r = rig();
    r.c.helperLine({ type: 'status', portPresent: true, assigned: true, interface: 'DOREMiDi', interfaceOnline: false, returnPath: false });
    r.c.handle('live', 0, 0, 'Master', 'All Ins', 0, 0, '', 'External Instrument');
    r.c.helperLine({ type: 'status', portPresent: true, assigned: false, interface: null, interfaceOnline: false, returnPath: false });
    assert.deepEqual(r.take('link'), [['link', 1, 1, 0], ['link', 0, 0, 0]]);
});

test('return-path events reach the panel as ret (clock stop = -1)', () => {
    const r = rig();
    r.c.helperLine({ type: 'transport', state: 'start' });
    r.c.helperLine({ type: 'clock', bpm: 120 });
    r.c.helperLine({ type: 'clock', bpm: null });
    r.c.helperLine({ type: 'midi', bytes: [0x90, 36, 127] });
    assert.deepEqual(r.take('ret'), [['ret', 'transport', 'start'], ['ret', 'clock', 120], ['ret', 'clock', -1],
        ['ret', 'midi', 0x90, 36, 127]]);
});

test('External Instrument after the device: routed, never re-routed, ROUTE explains', () => {
    const r = rig();
    r.c.handle('ready'); r.runTimers();
    r.c.handle('live', 0, 0, 'Master', 'All Ins', 0, 0, '', 'External Instrument');
    assert.equal(r.c.state.live.routed, true);
    assert.deepEqual(r.take('live'), []);
    r.c.handle('route');
    assert.deepEqual(r.take('live'), []);
    assert.match(r.take('warn').slice(-1)[0][1], /External Instrument sends to the hardware/);
    assert.match(r.take('row2').slice(-1)[0][1], /→ External Instrument/);
    assert.match(r.take('row1').slice(-1)[0][1], /any — External Instrument picks it/);
});

test('a held step key sounds its note (transposed) until release; a note drag moves it; one note at a time', () => {
    const r = rig();
    r.c.handle('ready'); r.runTimers();
    r.c.handle('chan', 2); r.c.handle('transpose', 12);
    r.c.handle('hold', 3); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0x91, C.DEFAULT_NOTE + 12, C.VELOCITY]);
    assert.equal(r.c.state.sel, 3, 'holding a key selects its step');
    r.c.handle('dragnote', 3, 50); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0x91, C.DEFAULT_NOTE + 12, 0, 0x91, 62, C.VELOCITY]);
    r.c.handle('unhold'); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0x91, 62, 0]);
    r.c.handle('unhold'); r.c.handle('dragnote', 3, 40); r.runTimers();
    assert.equal(r.sent().length, 3, 'nothing sounds once released');
});

test('keyboard notes: on until released, never doubled; kbclear ends them all', () => {
    const r = rig();
    r.c.handle('ready'); r.runTimers();
    r.c.handle('kbon', 48); r.c.handle('kbon', 48); r.c.handle('kbon', 52); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0x90, 48, C.VELOCITY, 0x90, 52, C.VELOCITY]);
    r.c.handle('kboff', 48); r.c.handle('kboff', 48); r.c.handle('kbclear'); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0x90, 48, 0, 0x90, 52, 0]);
});

test('realign: DB-01 pattern change, then Stop+Start while running or Stop alone while stopped', () => {
    const r = rig();
    r.c.handle('ready'); r.runTimers();
    r.c.handle('bank', 1); r.c.handle('ptn', 3);
    r.c.handle('realign', 1); r.runTimers();
    assert.deepEqual(r.sent().pop(), [0xB0, 0, 0, 0xB0, 32, 1, 0xC0, 3, 0xFC, 0xFA]);
    r.c.handle('realign', 0); r.runTimers();
    assert.deepEqual(r.sent().pop().slice(-1), [0xFC]);
});

test('NOTE LINK: the DB-01\'s own notes land in the pattern, echoes of ours do not', () => {
    const r = rig();
    r.arm();
    r.c.handle('transpose', 2);
    r.c.handle('select', 5);
    r.c.helperLine({ type: 'midi', bytes: [0x90, 50, 127] });
    assert.deepEqual(r.c.state.slots[0].steps[5], { on: true, note: 48, gate: C.DEFAULT_GATE }, 'stopped: selected step, untransposed');
    r.c.handle('pos', 9);
    r.c.helperLine({ type: 'midi', bytes: [0x91, 60, 127] });
    assert.equal(r.c.state.slots[0].steps[9].on, true, 'running: the sounding step');
    assert.equal(r.c.state.slots[0].steps[9].note, 58);
    assert.equal(r.c.state.sel, 5, 'the selection stays where the user put it');
    r.c.helperLine({ type: 'midi', bytes: [0x90, 36, C.VELOCITY] });
    r.c.helperLine({ type: 'midi', bytes: [0x90, 36, 0] });
    r.c.helperLine({ type: 'midi', bytes: [0x80, 36, 0] });
    assert.equal(r.c.state.slots[0].steps[9].note, 58, 'our echo and note-offs change nothing');
    r.c.handle('nlink', 0);
    r.c.helperLine({ type: 'midi', bytes: [0x90, 40, 127] });
    assert.equal(r.c.state.slots[0].steps[9].note, 58, 'link off');
    assert.ok(r.take('state').length >= 2, 'captured notes reach the Live Set state');
});
