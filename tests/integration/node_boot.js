'use strict';
// Boots the real device/db01_node.js with a stub max-api: the real helper is spawned (listen-only) and its CoreMIDI
// status must reach the PORT row. Usage: NODE_PATH=tests/integration/stub node tests/integration/node_boot.js
const path = require('path');
const maxApi = require('max-api');

require(path.join(__dirname, '..', '..', 'device', 'db01_node.js'));

setTimeout(() => {
    const rows = maxApi._outlets.filter((m) => m[0] === 'row1').map((m) => m[1]);
    const handled = ['slot', 'toggle', 'live', 'restore', 'pos'].every((n) => typeof maxApi._handlers[n] === 'function');
    const fromHelper = rows.some((r) => /PORT {2}"DB-01" (ready|missing|offline)/.test(r));
    console.log(`${handled ? 'ok  ' : 'FAIL'} handlers registered`);
    console.log(`${fromHelper ? 'ok  ' : 'FAIL'} helper status reached the PORT row (${rows[rows.length - 1]})`);
    process.exit(handled && fromHelper ? 0 : 1);
}, 2500);
