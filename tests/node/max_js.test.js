'use strict';
// Loads db01live.js (classic Max js) in a sandbox with the Max globals it uses. The panel: panel.test.js.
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
        assert.deepEqual(out.slice(-1)[0], [0, 'live', 1, 1, 'DB-01', 'All Ins', 12, 0, '', '']);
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

test('db01live: an External Instrument after this device is reported; one before it is not', () => {
    const devices = { 'this_device canonical_parent': ['id', 3, 'id', 7, 'id', 9] };
    const info = { 3: ['ProxyInstrumentDevice', 'External Instrument', 'Before'], 7: ['MxDeviceMidiEffect', 'Max MIDI Effect', 'DB-01'],
        9: ['ProxyInstrumentDevice', 'External Instrument', 'DB-01 Hardware'] };
    function LiveAPI(cb, p) {
        const id = p === 'this_device' ? 7 : /^id (\d+)$/.test(p) ? Number(p.slice(3)) : 5;
        this.id = id;
        this.get = (prop) => {
            if (prop === 'devices') return devices[p];
            if (prop === 'class_name') return [info[id][0]];
            if (prop === 'class_display_name') return info[id][1].split(' ');
            if (prop === 'name') return info[id][2].split(' ');
            return [0];
        };
    }
    const { ctx } = load('db01live.js', { LiveAPI, Task: function () {} });
    assert.equal(ctx.externalAfterMe(new LiveAPI(null, 'this_device canonical_parent')), 'DB-01 Hardware');
    info[9] = ['MidiArpeggiator', 'Arpeggiator', 'Arp'];
    assert.equal(ctx.externalAfterMe(new LiveAPI(null, 'this_device canonical_parent')), '');
});
