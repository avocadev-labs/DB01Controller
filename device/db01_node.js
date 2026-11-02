'use strict';
// Node for Max entry point: wiring only. Logic lives in lib/controller.js.

const path = require('path');
const maxApi = require('max-api');
const { createController } = require('./lib/controller');
const { startHelper } = require('./lib/helper_client');

const controller = createController({
    emit: (...args) => maxApi.outlet(...args),
    setTimeout,
    clearTimeout,
});

const helper = startHelper(path.join(__dirname, 'bin', 'db01-monitor'), {
    onLine: controller.helperLine,
    onExit: (why) => { controller.helperGone(); maxApi.post(`db01-monitor ${why}`); },
});

controller.selectors.forEach((name) => maxApi.addHandler(name, (...args) => controller.handle(name, ...args)));
process.on('exit', () => helper.stop());
controller.handle('ready');
