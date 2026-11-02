'use strict';
// The jsui panel (device/db01_panel.js = js/model.js + js/panel.js): model rules, then the panel itself against the
// Max stubs in support/max_stubs.js (mgraphics recorded as SVG, scriptable LiveAPI).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const m = require('../../device/js/model');
const { load } = require('./support/max_stubs');

const PANEL = path.join(__dirname, '..', '..', 'device', 'db01_panel.js');
const key = (k) => [270 + k * 40 + 20, 126];
const AT = { play: [330, 90], stop: [370, 90], cont: [410, 90], shift: [290, 90], barright: [810, 90],
    note: [630, 46], gate: [572, 46], bend: [1014, 104], autopc: [1034, 44], route: [92, 116] };

function panel() {
    const d = load(PANEL);
    d.ctx.bang();
    const cells = [];
    for (let k = 0; k < 16; k++) cells.push(k % 4 === 0 ? 1 : 0, 36 + k, k === 3 ? 100 : 50);
    d.msg('steps', ...cells);
    d.msg('view', 0, 32, 2, -1, 0);
    d.paint();
    d.out.length = 0;
    return d;
}
const sent = (d) => d.out.map((o) => o.slice(1));
const click = (d, xy, mods = {}) => d.ctx.onclick(xy[0], xy[1], 1, mods.cmd ? 1 : 0, mods.shift ? 1 : 0, 0,
    mods.option ? 1 : 0, 0);
const release = (d, xy) => d.ctx.ondrag(xy[0], xy[1], 0);

// ------------------------------------------------------------------ model
test('7-segment text: right-aligned cells, "." lights the previous decimal point', () => {
    assert.deepEqual(m.segmentCells('120').map((c) => c.segs), ['bc', 'abdeg', 'abcdef']);
    const sharp = m.segmentCells('C.3');
    assert.deepEqual(sharp.map((c) => c.dp), [false, true, false]);
    assert.equal(m.segmentCells(' 7')[0].segs, '');
    assert.equal(m.segmentCells('b').length, 3);
});

test('display words: notes (Live naming, sharp = dot), gate/tie, pattern, bend, tempo', () => {
    assert.equal(m.noteDisplay(60), 'C3');
    assert.equal(m.noteDisplay(61), 'C.3');
    assert.equal(m.noteDisplay(0), 'C-2');
    assert.equal(m.gateDisplay(50), 'G50');
    assert.equal(m.gateDisplay(100), 'tIE');
    assert.equal(m.patternDisplay(0, 0), 'A01');
    assert.equal(m.patternDisplay(7, 15), 'H16');
    assert.equal(m.bendDisplay(8191), ' 99');
    assert.equal(m.bendDisplay(-8192), '-99');
    assert.equal(m.tempoDisplay(97.4), ' 97');
});

test('lamps: STOP lit when stopped (like the DB-01), PLAY lit when running, blinking when paused', () => {
    const t = m.createTransport();
    assert.deepEqual(m.lamps(t), { play: 'off', stop: 'off', source: 'none' });
    m.observeTransport(t, false, 0);
    assert.equal(m.lamps(t).stop, 'red');
    assert.equal(m.observeTransport(t, true, 0), 'start');
    assert.deepEqual(m.lamps(t), { play: 'red', stop: 'off', source: 'observed' });
    assert.equal(m.observeTransport(t, false, 3.5), 'stop');
    assert.deepEqual(m.lamps(t), { play: 'blink', stop: 'dim', source: 'observed' });
    assert.equal(m.observeTransport(t, true, 3.5), 'continue');
    m.commandTransport(t, 'stop', 1000);
    assert.equal(m.lamps(t).source, 'commanded');
    assert.ok(m.expireTransport(t, 1900));
    assert.match(t.warning, /DIDN'T STOP/);
});

test('confirmation keeps the DB-01\'s own report apart from Live', () => {
    const t = m.createTransport();
    m.observeTransport(t, false, 0);
    assert.equal(m.confirmation(t, 0).level, 'none');
    m.observeTransport(t, true, 0);
    m.observeReturn(t, 'transport', 'start', 100);
    assert.deepEqual(m.confirmation(t, 200), { level: 'confirmed', text: 'DB-01 OUT: START ✓' });
    assert.equal(m.confirmation(t, 9000).level, 'silent');
    m.observeReturn(t, 'clock', 120.04, 9000);
    assert.match(m.confirmation(t, 9100).text, /CLOCK 120\.0 BPM/);
    m.observeReturn(t, 'transport', 'stop', 9200);
    assert.equal(m.confirmation(t, 9300).level, 'conflict');
    m.observeTransport(t, false, 4);
    m.observeReturn(t, 'transport', 'start', 9400);
    assert.match(m.confirmation(t, 9500).text, /SAYS START .* LIVE IS STOPPED/);
});

test('SHIFT layer: legends map to node actions, parameters and picking modes', () => {
    const v = { page: 1, bank: 2, ptn: 5, slot: 0, transpose: 24, seq: 1, follow: 0, autopc: 0, length: 32 };
    assert.deepEqual(m.stepKeyAction('', 3, v), { node: ['toggle', 3] });
    assert.deepEqual(m.stepKeyAction('shift', 0, v), { param: 'seq', value: 0 });
    assert.deepEqual(m.stepKeyAction('shift', 6, v), { param: 'transpose', value: 24 });
    assert.deepEqual(m.stepKeyAction('shift', 8, v), { node: ['clear'] });
    assert.deepEqual(m.stepKeyAction('shift', 14, v), { mode: 'bank' });
    assert.deepEqual(m.stepKeyAction('bank', 3, v), { param: 'bank', value: 3 });
    assert.deepEqual(m.stepKeyAction('bank', 9, v), {});
    assert.deepEqual(m.stepKeyAction('last', 3, v), { param: 'len', value: 20 });
    assert.equal(m.modeLights('bank', v).filter((x) => x > 0).length, 8);
    assert.equal(m.modeDisplay('ptn', v), 'C06');
    assert.equal(m.SHIFT_KEYS.length, 16);
});

// ------------------------------------------------------------------ panel
test('init observes Live\'s transport and tempo', () => {
    const d = panel();
    assert.equal(d.live.apis.length, 2);
    assert.equal(d.tasks.length, 1);
});

test('step keys keep the grid gestures: click toggles, drag = note, cmd-drag = gate, alt-click selects', () => {
    const d = panel();
    click(d, key(5));
    assert.deepEqual(sent(d), [['node', 'toggle', 5], ['node', 'hold', 5]], 'an empty step turns on and sounds at the press');
    release(d, key(5));
    assert.deepEqual(sent(d).slice(2), [['node', 'unhold']], 'releasing only ends the note');
    click(d, key(1)); d.ctx.ondrag(key(1)[0], key(1)[1] - 8, 1);
    assert.deepEqual(sent(d).pop(), ['node', 'dragnote', 1, 39]);
    click(d, key(2), { cmd: true }); d.ctx.ondrag(key(2)[0], key(2)[1] - 10, 1);
    assert.deepEqual(sent(d).pop(), ['node', 'draggate', 2, 60]);
    click(d, key(15), { option: true });
    assert.deepEqual(sent(d).pop(), ['node', 'select', 15]);
});

test('a lit step: first click selects it, a click on the selected step removes it, a drag never removes', () => {
    const d = panel();
    click(d, key(4)); release(d, key(4));
    assert.deepEqual(sent(d), [['node', 'hold', 4], ['node', 'unhold']], 'held = sounds and selects');
    d.msg('view', 0, 32, 4, -1, 0);
    d.out.length = 0;
    click(d, key(4)); release(d, key(4));
    assert.deepEqual(sent(d), [['node', 'hold', 4], ['node', 'unhold'], ['node', 'toggle', 4]]);
    d.out.length = 0;
    click(d, key(8)); d.ctx.ondrag(key(8)[0], key(8)[1] - 8, 1); release(d, key(8));
    assert.deepEqual(sent(d), [['node', 'hold', 8], ['node', 'dragnote', 8, 46], ['node', 'unhold']]);
});

test('SHIFT + BANK, then a step key picks bank C; SHIFT + CLEAR clears', () => {
    const d = panel();
    click(d, AT.shift); d.paint();
    click(d, key(14)); d.paint();
    assert.equal(d.ctx.state.mode, 'bank');
    click(d, key(2));
    assert.deepEqual(sent(d).pop(), ['bank', 2]);
    assert.equal(d.ctx.state.mode, '');
    click(d, AT.shift); d.paint(); click(d, key(8));
    assert.deepEqual(sent(d).pop(), ['node', 'clear']);
});

test('the computer Shift key is the SHIFT key: held = SHIFT layer, shift-click runs the SHIFT function', () => {
    const d = panel();
    d.msg('shiftkey', 1);
    assert.equal(d.ctx.state.mode, 'shift');
    d.msg('shiftkey', 0);
    assert.equal(d.ctx.state.mode, '');
    click(d, key(8), { shift: true });
    assert.deepEqual(sent(d).pop(), ['node', 'clear']);
    d.msg('shiftkey', 1);
    click(d, key(14), { shift: true });
    d.msg('shiftkey', 0);
    assert.equal(d.ctx.state.mode, 'bank', 'releasing Shift keeps a picked mode open');
    click(d, key(2));
    assert.deepEqual(sent(d).pop(), ['bank', 2]);
});

test('PLAY: start, then pause, then continue; STOP while parked goes back to bar 1', () => {
    const d = panel();
    d.frame();
    click(d, AT.play);
    assert.deepEqual(d.live.calls, ['start_playing']);
    assert.equal(d.ctx.lamps(d.ctx.transport).play, 'pending');
    d.live.notify('is_playing', 1);
    d.live.current_song_time = 6;
    d.frame();
    click(d, AT.play);
    assert.equal(d.live.calls[1], 'stop_playing');
    d.live.notify('is_playing', 0);
    click(d, AT.play);
    assert.equal(d.live.calls[2], 'continue_playing');
    d.live.notify('is_playing', 1);
    click(d, AT.stop);
    d.live.notify('is_playing', 0);
    click(d, AT.stop);
    assert.deepEqual(d.live.calls.slice(3), ['stop_playing', 'set current_song_time 0']);
});

test('what the DB-01 sends back shows as confirmed, beside Live', () => {
    const d = panel();
    d.frame();
    d.live.notify('is_playing', 1);
    d.msg('ret', 'transport', 'start');
    assert.equal(d.ctx.confirmation(d.ctx.transport, Date.now()).level, 'confirmed');
    d.msg('ret', 'clock', -1);
    assert.equal(d.ctx.transport.ret.clockBpm, 0);
});

test('encoders and knobs edit the selected step, mod and bend (bend springs back)', () => {
    const d = panel();
    d.ctx.onwheel(AT.note[0], AT.note[1], 0, 1, 0, 0, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['note', 39]);
    d.ctx.onwheel(AT.gate[0], AT.gate[1], 0, -1, 0, 1, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['gate', 40]);
    click(d, AT.bend); d.ctx.ondrag(AT.bend[0], AT.bend[1] - 6, 1);
    assert.deepEqual(sent(d).pop(), ['bend', 256]);
    d.ctx.ondrag(AT.bend[0], AT.bend[1] - 6, 0);
    assert.deepEqual(sent(d).pop(), ['bend', 0]);
});

test('BAR, AUTO and ROUTE keys', () => {
    const d = panel();
    click(d, AT.barright);
    assert.deepEqual(sent(d).pop(), ['page', 1]);
    click(d, AT.autopc);
    assert.deepEqual(sent(d).pop(), ['autopc', 1]);
    click(d, AT.route);
    assert.deepEqual(sent(d).pop(), ['node', 'route']);
});

test('node status, LEDs and parameter echoes are taken in', () => {
    const d = panel();
    d.msg('row2', 'TRACK', 'MIDI', 'To', 'DB-01');
    d.msg('dot2', 0.36, 0.86, 0.45, 1);
    d.msg('ledout', 1, 0.25, 0.2, 1);
    d.msg('set_page', 2);
    d.msg('param', 'ptn', 9);
    assert.equal(d.ctx.state.rows[1], 'TRACK MIDI To DB-01');
    assert.ok(Date.now() - d.ctx.state.outAt < 1000);
    assert.equal(d.ctx.state.params.page, 2);
    assert.deepEqual([d.ctx.state.display.kind, d.ctx.state.display.text], ['pattern', 'A10']);
});

test('every mode × transport state paints, also at 1.5× size', () => {
    const d = load(PANEL, { width: 1695, height: 254 });
    d.ctx.bang();
    let n = 0;
    for (const mode of ['', 'shift', 'bank', 'ptn', 'slot', 'last']) {
        for (const playing of [0, 1]) {
            d.ctx.state.mode = mode;
            d.live.notify('is_playing', playing);
            d.live.current_song_time = playing ? 2 : 0;
            d.msg('view', 1, 40, 4, playing ? 5 : -1, 16);
            d.frame();
            d.paint();
            n++;
        }
    }
    assert.equal(n, 12);
});

test('tempo display: drag or scroll sets Live tempo (Shift x10, clamped), Live tempo changes show up', () => {
    const d = panel();
    const tempo = [497, 45];
    d.live.notify('tempo', 120);
    click(d, tempo);
    d.ctx.ondrag(tempo[0], tempo[1] - 30, 1);
    assert.equal(d.live.tempo, 130);
    release(d, tempo);
    d.ctx.onwheel(tempo[0], tempo[1], 0, -1, 0, 1, 0, 0, 0);
    assert.equal(d.live.tempo, 120);
    d.ctx.onwheel(tempo[0], tempo[1], 0, 1, 0, 0, 0, 0, 0);
    assert.equal(d.live.tempo, 121);
    d.live.notify('tempo', 999);
    d.paint();
    d.ctx.onwheel(tempo[0], tempo[1], 0, 1, 0, 0, 0, 0, 0);
    assert.equal(d.live.tempo, 999);
    d.live.notify('tempo', 87.6);
    d.paint();
    assert.equal(d.ctx.encoderValue('tempo'), 88);
    assert.equal(sent(d).length, 0, 'tempo never goes to the node or the DB-01 directly');
});
