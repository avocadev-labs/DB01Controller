'use strict';
// Minimal stand-in for Node for Max's max-api: records outlets, exposes handlers to the boot test.
const outlets = [];
const handlers = {};
module.exports = {
    outlet: (...atoms) => outlets.push(atoms),
    post: () => {},
    addHandler: (name, fn) => { handlers[name] = fn; },
    MESSAGE_TYPES: { ALL: 'all' },
    _outlets: outlets,
    _handlers: handlers,
};
