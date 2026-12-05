'use strict';
// Runs db01-monitor and turns its stdout into parsed lines. Restarts it with back-off if it dies; closing our end of
// its stdin (Node for Max quitting) makes it exit, so no orphan is left behind.

const { spawn } = require('child_process');
const C = require('./config');

/** @param {string} text one stdout line @returns {object|null} the JSON object, or null for anything else */
function parseLine(text) {
    try {
        const value = JSON.parse(text);
        return value && typeof value.type === 'string' ? value : null;
    } catch (e) { return null; }
}

/**
 * @param {string} binary path to db01-monitor
 * @param {{onLine: function(object), onExit: function(string)}} handlers
 * @returns {{stop: function()}}
 */
function startHelper(binary, handlers) {
    let child = null;
    let attempt = 0;
    let stopped = false;
    let buffered = '';

    function launch() {
        child = spawn(binary, [], { stdio: ['pipe', 'pipe', 'ignore'] });
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            attempt = 0;
            const parts = (buffered + chunk).split('\n');
            buffered = parts.pop();
            parts.map(parseLine).filter(Boolean).forEach(handlers.onLine);
        });
        child.on('error', (e) => handlers.onExit(e.message));
        child.on('exit', (code) => {
            child = null;
            if (stopped) return;
            handlers.onExit(`exited ${code}`);
            const delay = C.HELPER_RESTART_MS[Math.min(attempt, C.HELPER_RESTART_MS.length - 1)];
            attempt++;
            setTimeout(launch, delay);
        });
    }

    launch();
    return { stop() { stopped = true; if (child) child.stdin.end(); } };
}

module.exports = { parseLine, startHelper };
