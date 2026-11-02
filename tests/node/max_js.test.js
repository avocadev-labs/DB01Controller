'use strict';
// Loads the two classic Max scripts (db01live.js, db01grid.js) in a sandbox with the Max globals they use.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DEVICE = path.join(__dirname, '..', '..', 'device');

function load(file, extra) {
    const out = [];
    const sandbox = Object.assign({ outlet: (...a) => out.push(a), post: () => {}, module: undefined }, extra);
    sandbox.arrayfromargs = (args) => Array.prototype.slice.call(args);
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(DEVICE, file), 'utf8'), sandbox, { filename: file });
    return { ctx: sandbox, out };
}

// ---- db01live.js with a fake Live API ------------------------------------------------------------
const TYPES = [{ display_name: 'No Output', identifier: 'none' }, { display_name: 'DB-01 2', identifier: 'p2' }, { display_name: 'DB-01', identifier: 'p1' }];
const CHANNELS = [{ display_name: 'Ch. 1', identifier: 'c1' }, { display_name: 'Ch. 12', identifier: 'c12' }];

function fakeLive(acceptForm) {
    const track = { output_routing_type: TYPES[0], input_routing_type: { display_name: 'All Ins', identifier: 'all' },
        output_routing_channel: CHANNELS[0], available_output_routing_types: TYPES, available_output_routing_channels: CHANNELS };
    const calls = [];
    function LiveAPI(cb, p) {
        this.id = p === 'this_device canonical_parent' || p === 'live_set' ? 5 : 0;
        // Live returns dict properties as JSON text split into atoms
        this.get = (prop) => (prop === 'is_playing' ? [0] : JSON.stringify({ [prop]: track[prop] }).split(' '));
        this.set = (prop, value) => {
            if (!acceptForm(value)) return;
            const id = typeof value === 'string' ? JSON.parse(value).identifier : value.identifier;
            const list = prop === 'output_routing_type' ? TYPES : CHANNELS;
            track[prop] = list.find((e) => e.identifier === id);
        };
        this.call = (fn) => calls.push(fn);
    }
    return { LiveAPI, track, calls };
}

test('db01live: picks exactly "DB-01" (not "DB-01 2") and the matching channel, verifying each set', () => {
    for (const accept of [(v) => typeof v === 'object', (v) => typeof v === 'string']) {
        const live = fakeLive(accept);
        const { ctx, out } = load('db01live.js', { LiveAPI: live.LiveAPI, Task: function () {} });
        ctx.route(12);
        assert.equal(live.track.output_routing_type.identifier, 'p1');
        assert.equal(live.track.output_routing_channel.identifier, 'c12');
        assert.deepEqual(out.slice(-1)[0], [0, 'live', 1, 1, 'DB-01', 'All Ins', 12, 0, '']);
    }
});

test('db01live: accepts "DB-01 (owner)" but never "DB-01 2"', () => {
    const { ctx } = load('db01live.js', { LiveAPI: function () {}, Task: function () {} });
    const port = ctx.findPort([{ display_name: 'DB-01 2' }, { display_name: 'DB-01 (Avocado MIDI Identity)' }]);
    assert.equal(port.display_name, 'DB-01 (Avocado MIDI Identity)');
    assert.equal(ctx.findPort([{ display_name: 'DB-01 2' }, { display_name: 'DB-010' }]), null);
});

test('db01live: a host that accepts no form reports a sticky error; transport calls Live', () => {
    const live = fakeLive(() => false);
    const { ctx, out } = load('db01live.js', { LiveAPI: live.LiveAPI, Task: function () {} });
    ctx.route(1);
    assert.match(out.slice(-1)[0][8], /route failed/);
    ctx.report();
    assert.match(out.slice(-1)[0][8], /route failed/);
    ctx.play(); ctx.stop(); ctx.cont();
    assert.deepEqual(live.calls, ['start_playing', 'stop_playing', 'continue_playing']);
});

// ---- db01grid.js with a recording mgraphics ---------------------------------------------------------
function fakeGraphics() {
    const g = { size: [580, 78], redraws: 0 };
    ['init', 'set_source_rgba', 'rectangle', 'fill', 'select_font_face', 'set_font_size', 'move_to', 'show_text',
        'rectangle_rounded', 'set_line_width', 'stroke'].forEach((n) => { g[n] = () => {}; });
    g.redraw = () => { g.redraws++; };
    return g;
}

test('db01grid: paints, click toggles, drag edits note, shift-drag edits gate, option-click selects', () => {
    const { ctx, out } = load('db01grid.js', { mgraphics: fakeGraphics() });
    const cells = []; for (let k = 0; k < 16; k++) cells.push(k === 1 ? 1 : 0, 48, k === 1 ? 100 : 50);
    ctx.steps(...cells);
    ctx.view(1, 32, 1, 3, 16);
    ctx.paint();
    ctx.onclick(40, 30, 1, 0, 0, 0, 0); ctx.ondrag(40, 30, 0);
    assert.deepEqual(out.pop(), [0, 'toggle', 1]);
    ctx.onclick(40, 30, 1, 0, 0, 0, 0); ctx.ondrag(40, 22, 1); ctx.ondrag(40, 22, 0);
    assert.deepEqual(out.pop(), [0, 'dragnote', 1, 50]);
    ctx.onclick(5, 30, 1, 0, 1, 0, 0); ctx.ondrag(5, 10, 1);
    assert.deepEqual(out.pop(), [0, 'draggate', 0, 70]);
    ctx.onclick(579, 30, 1, 0, 0, 0, 1);
    assert.deepEqual(out.pop(), [0, 'select', 15]);
});
