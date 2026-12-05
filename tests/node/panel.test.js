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
const AT = { octup: [890, 90], octdown: [850, 90], play: [330, 90], stop: [370, 90], cont: [410, 90], shift: [290, 90], barright: [810, 90],
    note: [642, 46], gate: [576, 46], bend: [1014, 104], autopc: [1034, 44], route: [92, 116] };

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
const sent = (d) => d.out.filter((o) => o[0] === 0).map((o) => o.slice(1));
const toPerf = (d) => d.out.filter((o) => o[0] === 1).map((o) => o.slice(1));
const PERF = path.join(__dirname, '..', '..', 'device', 'db01_perf.js');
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

test('SHIFT layer: the DB-01 legends; hardware-only keys keep SHIFT and do nothing', () => {
    const v = { page: 1, bank: 2, ptn: 5, slot: 0, transpose: 24, seq: 1, follow: 0, autopc: 0, length: 32 };
    assert.deepEqual(m.SHIFT_KEYS.map((f) => f.label), ['ACC', 'SLIDE', 'MOD', 'PITCH ENV', 'LAST STEP', 'PLAY MODE',
        'TRANSP', 'SCALE', 'ARPEGG', 'LFO', 'RND PATT', 'CLEAR', 'COPY', 'PASTE', 'BANK', 'PATTERN']);
    assert.deepEqual(m.stepKeyAction('', 3, v), { node: ['toggle', 3] });
    assert.deepEqual(m.stepKeyAction('shift', 0, v), { mode: 'shift' });
    assert.deepEqual(m.stepKeyAction('shift', 6, v), { mode: 'transp' });
    assert.deepEqual(m.stepKeyAction('shift', 11, v), { node: ['clear'] });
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
    assert.equal(d.live.apis.length, 4, 'transport, tempo, time signature');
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
    click(d, AT.shift); d.paint(); click(d, key(11));
    assert.deepEqual(sent(d).pop(), ['node', 'clear']);
});

test('the computer Shift key is the SHIFT key: held = SHIFT layer, shift-click runs the SHIFT function', () => {
    const d = panel();
    d.msg('shiftkey', 1);
    assert.equal(d.ctx.state.mode, 'shift');
    d.msg('shiftkey', 0);
    assert.equal(d.ctx.state.mode, '');
    click(d, key(11), { shift: true });
    assert.deepEqual(sent(d).pop(), ['node', 'clear']);
    d.msg('shiftkey', 1);
    click(d, key(14), { shift: true });
    d.msg('shiftkey', 0);
    assert.equal(d.ctx.state.mode, 'bank', 'releasing Shift keeps a picked mode open');
    click(d, key(2));
    assert.deepEqual(sent(d).pop(), ['bank', 2]);
});

test('TRANSP: one-octave keyboard from the current octave; black keys dimmer; OCT keys move by an octave', () => {
    const v = { page: 0, transpose: 3, length: 16 };
    assert.deepEqual(m.stepKeyAction('transp', 7, v), { param: 'transpose', value: 7 });
    assert.deepEqual(m.stepKeyAction('transp', 13, v), {});
    assert.deepEqual(m.stepKeyAction('transp', 2, { ...v, transpose: -5 }), { param: 'transpose', value: -10 });
    const lights = m.modeLights('transp', v);
    assert.equal(lights[3], 1);
    assert.ok(lights[1] < lights[0], 'C# dimmer than C');
    assert.equal(lights[14], 0);
    assert.equal(m.modeDisplay('transp', { ...v, transpose: -12 }), 't-12');
    const d = panel();
    d.msg('param', 'transpose', 5);
    click(d, AT.shift); d.paint(); click(d, key(6));
    assert.equal(d.ctx.state.mode, 'transp');
    click(d, AT.octup);
    assert.deepEqual(sent(d).pop(), ['transpose', 17]);
});

test('moved SHIFT functions: SHIFT + BAR rotates, SHIFT + OCT steps the slot, SEQ/FOLLOW click toggles', () => {
    const d = panel();
    d.msg('shiftkey', 1);
    click(d, AT.barright);
    assert.deepEqual(sent(d).pop(), ['node', 'right']);
    click(d, AT.octup);
    assert.deepEqual(sent(d).pop(), ['slot', 1]);
    click(d, AT.octdown);
    assert.deepEqual(sent(d).pop(), ['slot', 0]);
    d.msg('shiftkey', 0);
    click(d, AT.barright);
    assert.deepEqual(sent(d).pop(), ['page', 1], 'without SHIFT the BAR key still changes bars');
    d.paint();
    const follow = d.ctx.hits.find((h) => h.id === 'follow');
    const seq = d.ctx.hits.find((h) => h.id === 'seq');
    d.ctx.onclick((follow.x + 4) * d.ctx.geom.scale + d.ctx.geom.ox, (follow.y + 4) * d.ctx.geom.scale + d.ctx.geom.oy, 1, 0, 0, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['follow', 0]);
    d.ctx.onclick((seq.x + 4) * d.ctx.geom.scale + d.ctx.geom.ox, (seq.y + 4) * d.ctx.geom.scale + d.ctx.geom.oy, 1, 0, 0, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['seq', 0]);
});

test('computer keyboard: Shift + arrow keys rotate the pattern; arrows alone do nothing', () => {
    const d = panel();
    d.msg('keydown', 29);
    assert.equal(sent(d).length, 0);
    d.msg('shiftkey', 1);
    d.msg('keydown', 28);
    d.msg('keydown', 29);
    assert.deepEqual(sent(d), [['node', 'left'], ['node', 'right']]);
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
    for (const mode of ['', 'shift', 'bank', 'ptn', 'transp', 'last']) {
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

test('redraw diet: nothing repaints while idle; changes, beats and blinks do; the poll slows down when idle', () => {
    const d = panel();
    d.frame(); d.frame();
    const idle = d.g.redraws;
    d.frame(); d.frame(); d.frame();
    assert.equal(d.g.redraws, idle, 'no repaint without a change');
    assert.equal(d.tasks[0].interval, d.ctx.IDLE_MS, 'idle: Live is polled slowly');
    d.msg('param', 'ptn', 3);
    assert.equal(d.g.redraws, idle + 1, 'a state change repaints at once');
    assert.equal(d.tasks[0].interval, d.ctx.FRAME_MS, 'and polls fast again');
    d.live.notify('is_playing', 1);
    d.msg('view', 0, 32, 2, 5, 0);
    d.frame();
    const playing = d.g.redraws;
    d.frame();
    assert.equal(d.g.redraws, playing, 'playing, same beat, same blink phase: no repaint');
});

test('redraw diet: the static shell is drawn once (2x) and reused; hit rects rebuild only after a change', () => {
    const d = panel();
    assert.equal(d.images.length, 1);
    assert.equal(d.images[0].size[0], 2 * d.ctx.VW, 'the shell image is 2x for Retina');
    assert.match(d.paint().svg(), /ROUTE/, 'static legends come from the shell image');
    const hits = d.ctx.hits;
    d.paint();
    assert.equal(d.ctx.hits, hits, 'an animation-only repaint keeps the hit rects');
    d.msg('param', 'bank', 1);
    d.paint();
    assert.notEqual(d.ctx.hits, hits, 'a change rebuilds them');
    assert.equal(d.images.length, 1, 'the shell is not redrawn for a change');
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

test('keyboard mode: Shift+Enter toggles; Live layout plays with note off on key up; Z/X octave; piano keys; Esc', () => {
    const d = panel();
    const A = 'a'.charCodeAt(0), W = 'w'.charCodeAt(0), X = 'x'.charCodeAt(0);
    d.msg('keydown', 13);
    assert.equal(d.ctx.state.mode, '', 'Enter alone does nothing');
    d.msg('shiftkey', 1); d.msg('keydown', 13); d.msg('shiftkey', 0);
    assert.equal(d.ctx.state.mode, 'keys');
    d.msg('keydown', A); d.msg('keydown', A);
    assert.deepEqual(sent(d), [['node', 'kbon', 48]], 'key repeat does not retrigger');
    d.msg('keydown', X);
    d.msg('keyup', A);
    assert.deepEqual(sent(d).pop(), ['node', 'kboff', 48], 'the note that sounded is the one released');
    d.msg('keydown', W);
    assert.deepEqual(sent(d).pop(), ['node', 'kbon', 61]);
    assert.equal(d.ctx.modeLights('keys', d.ctx.displayView())[1], 1, 'the playing key lights up');
    d.out.length = 0;
    click(d, key(4)); release(d, key(4));
    assert.deepEqual(sent(d), [['node', 'kbon', 64], ['node', 'kboff', 64]]);
    d.msg('keydown', 27);
    assert.equal(d.ctx.state.mode, '');
    assert.deepEqual(sent(d).pop(), ['node', 'kbclear']);
    d.paint();
});

test('DB-01 PATTERN: bank buttons A-H pick the bank, the current one lit; scrolling the display steps the pattern', () => {
    const d = panel();
    d.msg('param', 'bank', 2); d.msg('param', 'ptn', 4); d.paint();
    const banks = d.ctx.hits.filter((h) => h.id === 'bankbtn');
    assert.equal(banks.length, 8);
    const at = (h) => [(h.x + 3) * d.ctx.geom.scale + d.ctx.geom.ox, (h.y + 3) * d.ctx.geom.scale + d.ctx.geom.oy];
    click(d, at(banks[6]));
    assert.deepEqual(sent(d).pop(), ['bank', 6]);
    const seg = d.ctx.hits.find((h) => h.id === 'ptnseg');
    d.ctx.onwheel(...at(seg), 0, 1, 0, 0, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['ptn', 5]);
    d.msg('param', 'ptn', 15);
    d.ctx.onwheel(...at(seg), 0, 1, 0, 0, 0, 0, 0);
    assert.deepEqual(sent(d).pop(), ['ptn', 15], 'clamped at pattern 16');
});

test('SYNC keys: BPM link off makes the readout inert; RUN = sequencer; RESYNC now when stopped, next bar when playing', () => {
    const d = panel();
    const keyAt = (id) => { const h = d.ctx.hits.find((x) => x.id === id);
        return [(h.x + 3) * d.ctx.geom.scale + d.ctx.geom.ox, (h.y + 3) * d.ctx.geom.scale + d.ctx.geom.oy]; };
    click(d, keyAt('tlink'));
    assert.deepEqual(sent(d).pop(), ['tlink', 0]);
    click(d, keyAt('nlink'));
    assert.deepEqual(sent(d).pop(), ['nlink', 0]);
    d.msg('param', 'tlink', 0);
    d.live.notify('tempo', 120);
    d.ctx.onwheel(497, 45, 0, 1, 0, 0, 0, 0, 0);
    assert.equal(d.live.tempo, 120, 'unlinked: the readout does not change Live');
    click(d, keyAt('seq'));
    assert.deepEqual(sent(d).pop(), ['seq', 0]);
    d.paint();
    click(d, keyAt('realign'));
    assert.deepEqual(sent(d).pop(), ['node', 'realign', 0], 'stopped: reset at once');
    Object.assign(d.live, { signature_numerator: 4, signature_denominator: 4, current_song_time: 5.5 });
    d.live.notify('is_playing', 1);
    d.out.length = 0;
    click(d, keyAt('realign'));
    assert.equal(d.ctx.state.realignAt, 8, 'waits for the next 4/4 bar line');
    d.live.current_song_time = 7.9; d.frame();
    assert.equal(sent(d).length, 0);
    d.live.current_song_time = 8.01; d.frame();
    assert.deepEqual(sent(d), [['node', 'realign', 1]]);
});

// ------------------------------------------------------------------ readability floor + SYNC strip
test('fitLabel: shrinks to the 8.5 px floor at most, then cuts with "…"', () => {
    const measure = (str, size) => str.length * size * 0.5;
    assert.deepEqual(m.fitLabel('SHORT', 9, 40, measure), { text: 'SHORT', size: 9 });
    assert.deepEqual(m.fitLabel('ABCDEFGHIJ', 9, 43, measure), { text: 'ABCDEFGHIJ', size: 8.6 });
    const cut = m.fitLabel('PITCH ENVELOPE', 9, 40, measure);
    assert.equal(cut.size, m.MIN_TEXT_PX);
    assert.ok(cut.text.endsWith('…') && measure(cut.text, cut.size) <= 40, cut.text);
    assert.equal(m.fitLabel('PITCH ENV', 9, 0, measure).text, 'PITCH ENV', 'no limit, no cut');
});

test('bar.beat follows the time signature; the unit state word is filled only when the DB-01 confirms', () => {
    assert.equal(m.barBeat(0, 4, 4), '1.1');
    assert.equal(m.barBeat(5.5, 4, 4), '2.2');
    assert.equal(m.barBeat(2.5, 6, 8), '1.6');
    assert.equal(m.barBeat(3, 3, 4), '2.1');
    const t = m.createTransport();
    m.observeTransport(t, true, 0);
    assert.deepEqual(m.unitState(t, 0), { word: 'PLAYING', tone: 'playing', hollow: true, caption: 'ASSUMED · NO REPLY' });
    m.observeReturn(t, 'transport', 'start', 0);
    assert.deepEqual(m.unitState(t, 100), { word: 'PLAYING', tone: 'confirmed', hollow: false, caption: 'DB-01 CONFIRMS' });
    m.commandTransport(t, 'stop', 200);
    assert.equal(m.unitState(t, 300).tone, 'pending');
});

test('readability floor: no text under 8.5 px in any mode; BPM at 18 px or more; SYNC keys 16 px or taller', () => {
    const d = panel();
    for (const mode of ['', 'shift', 'bank', 'ptn', 'transp', 'last', 'keys']) {
        d.ctx.state.mode = mode;
        d.msg('param', 'bank', 1);
        const sizes = [...d.paint().svg().matchAll(/font-size="([\d.]+)"/g)].map((x) => Number(x[1]));
        assert.ok(Math.min(...sizes) >= 8.5, `mode "${mode}": smallest text ${Math.min(...sizes)} px`);
    }
    const svg = d.paint().svg();
    assert.match(svg, /font-size="(1[89]|[2-9]\d)(\.\d+)?"[^>]*>120\.00</, 'BPM readout in the strip');
    for (const id of ['tlink', 'seq', 'realign']) {
        const h = d.ctx.hits.find((x) => x.id === id && x.x >= 1128);
        assert.ok(h && h.h >= 16, `${id} is a key in the right-edge strip, 16 px or taller`);
    }
});

// ------------------------------------------------------------------ PERF window
test('PERF: the key opens the window; the panel feeds it only the fields that changed', () => {
    const d = panel();
    const perfKey = d.ctx.hits.find((h) => h.id === 'perf');
    click(d, [perfKey.x + 4, perfKey.y + 4]);
    assert.deepEqual(toPerf(d), [['open']]);
    d.out.length = 0;
    d.msg('param', 'ptn', 6);
    assert.deepEqual(toPerf(d), [['pattern', 'A07']], 'one change, one field');
    d.out.length = 0;
    d.msg('param', 'ptn', 6);
    assert.deepEqual(toPerf(d), [], 'nothing changed, nothing sent');
    d.live.notify('is_playing', 1);
    const fields = toPerf(d).map((m) => m[0]);
    assert.ok(fields.includes('run') && fields.includes('unit'), fields.join());
});

test('PERF window: big readouts, step LEDs, no text under 8.5 px, fits any window size', () => {
    for (const [w, h] of [[640, 320], [1200, 400], [320, 500]]) {
        const p = load(PERF, { width: w, height: h });
        p.msg('bpm', '128.00'); p.msg('pattern', 'C05'); p.msg('barbeat', '17.3'); p.msg('run', 'playing', 'PLAYING');
        p.msg('unit', 'confirmed', 0, 'PLAYING', 'DB-01', 'CONFIRMS');
        p.msg('steps', 1, 0, 0.42, ...Array(13).fill(0)); p.msg('link', '');
        const svg = p.paint().svg();
        for (const s of ['128.00', 'C05', '17.3', 'DB-01 PLAYING', 'DB-01 CONFIRMS']) assert.ok(svg.includes(s), s);
        assert.match(svg, /font-size="48"[^>]*>128\.00</);
        const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((x) => Number(x[1]));
        assert.ok(Math.min(...sizes) >= 8.5);
        assert.doesNotMatch(svg, /NOT CONNECTED/);
        p.msg('link', 'NO', 'DOREMiDi');
        assert.match(p.paint().svg(), /NOT CONNECTED · NO DOREMiDi/);
        p.frame();   // the window-fit task copes with having no window
    }
});

// ------------------------------------------------------------------ connection status
const NOW = 100000;
const fresh = (over) => Object.assign({ identity: true, assigned: true, online: true, at: NOW - 1000 }, over);
const facts = (over) => Object.assign({ ports: null, helper: null, heardAt: -1e9 }, over);

test('port facts: any DOREMiDi, Identity\'s DB-01 port, a sibling synth\'s port (names trimmed, any case)', () => {
    assert.deepEqual(m.portFacts(['IAC Bus 1', 'DOREMiDi UMH-30 Port 1', ' d-thing ']), { doremidi: true, db01Port: false, peer: 'D-THING' });
    assert.deepEqual(m.portFacts(['DB-01', 'SYNTRX II']), { doremidi: false, db01Port: true, peer: 'SYNTRX II' });
    assert.deepEqual(m.portFacts([]), { doremidi: false, db01Port: false, peer: '' });
});

test('link status: unknown = connected; no DOREMiDi; Identity says offline; cable named after another synth', () => {
    const down = (reason) => ({ connected: false, reason });
    assert.deepEqual(m.linkStatus(facts(), NOW), { connected: true, reason: '' });
    assert.deepEqual(m.linkStatus(facts({ ports: ['IAC Bus 1'] }), NOW), down('NO DOREMiDi'));
    assert.deepEqual(m.linkStatus(facts({ ports: ['DOREMiDi', 'DB-01'] }), NOW).connected, true);
    assert.deepEqual(m.linkStatus(facts({ ports: ['DOREMiDi', 'D-THING'] }), NOW), down('CABLE ON D-THING'));
    // Identity's ports outlive the cable: with a DB-01 port the peer's port proves nothing
    assert.equal(m.linkStatus(facts({ ports: ['DOREMiDi', 'D-THING', 'DB-01'] }), NOW).connected, true);
    const both = ['DOREMiDi UMH-30 Port 1', 'D-THING', 'DB-01'];
    assert.deepEqual(m.linkStatus(facts({ ports: both, helper: fresh({ online: false }) }), NOW), down('NO DOREMiDi'));
    assert.equal(m.linkStatus(facts({ ports: both, helper: fresh() }), NOW).connected, true);
});

test('link status: helper facts expire, External Instrument ignores Identity, MIDI from the DB-01 wins', () => {
    const offline = fresh({ online: false });
    assert.equal(m.linkStatus(facts({ helper: offline }), NOW).connected, false);
    assert.equal(m.linkStatus(facts({ helper: Object.assign({}, offline, { at: NOW - 6000 }) }), NOW).connected, true);
    assert.equal(m.linkStatus(facts({ helper: fresh({ online: false, identity: false }) }), NOW).connected, true);
    assert.equal(m.linkStatus(facts({ ports: [], helper: offline, heardAt: NOW - 2000 }), NOW).connected, true);
    assert.equal(m.linkStatus(facts({ ports: [], heardAt: NOW - 6000 }), NOW).connected, false);
});

test('panel: midiinfo scan greys the face with a label, controls still answer, DB-01 MIDI clears it', () => {
    const d = panel();
    const scan = (...names) => {
        d.msg('outport', 'clear');
        names.forEach((n) => d.msg('outport', 'append', ...n.split(' ')));
        d.msg('portsdone');
    };
    assert.doesNotMatch(d.paint().svg(), /NOT CONNECTED/);
    scan('IAC Bus 1', 'Midihub MH-04DM4S6 Port A');
    assert.deepEqual([...d.ctx.state.link.ports], ['IAC Bus 1', 'Midihub MH-04DM4S6 Port A']);
    assert.match(d.paint().svg(), /NOT CONNECTED .* NO DOREMiDi/);
    click(d, key(1));
    release(d, key(1));
    assert.ok(sent(d).some((o) => o[0] === 'node' && o[1] === 'toggle'), 'step keys still work while greyed');
    d.msg('ret', 'clock', -1);
    assert.match(d.paint().svg(), /NOT CONNECTED/, 'clock stopped is not proof');
    d.msg('ret', 'midi', 0x90, 36, 127);
    assert.doesNotMatch(d.paint().svg(), /NOT CONNECTED/);
    d.ctx.state.link.heardAt = -1e9;
    scan('DOREMiDi', 'D-THING');
    assert.match(d.paint().svg(), /CABLE ON D-THING/);
    d.msg('link', 1, 1, 1);
    scan('DOREMiDi', 'D-THING', 'DB-01');
    assert.doesNotMatch(d.paint().svg(), /NOT CONNECTED/);
});
