// model.js — rules and derived state for the DB-01 panel (jsui), as pure functions: no Max or Live calls, so
// tests/node/panel.test.js runs it in node. build_device.py prepends it to panel.js. ES5 (Max's classic JS engine).
// Facts and their sources: docs/DB01_MIDI.md, docs/CAPABILITIES.md.

var STEP_KEYS = 16;
var PAGES = 4;
var BANKS = 8;
var PATTERNS_PER_BANK = 16;
var SLOTS = 8;
var TIE_GATE = 100;
var MIN_GATE = 5;
var PENDING_TIMEOUT_MS = 800;       // a transport command Live hasn't confirmed by then has failed
var RETURN_FRESH_MS = 1500;         // a DB-01 OUT report older than this no longer counts as "now"
var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
var BANK_NAMES = ["A", "B", "C", "D", "E", "F", "G", "H"];

// SHIFT layer: the legends printed under the DB-01's step keys (manual p1, p5), in hardware order. kind "act" = one
// node message, "mode" = the next step key picks a value, "none" = a DB-01 internal function with no MIDI path
// (docs/CAPABILITIES.md): the legend is shown dimmed and the key does nothing.
var SHIFT_KEYS = [
    {label: "ACC", kind: "none"},
    {label: "SLIDE", kind: "none"},
    {label: "MOD", kind: "none"},
    {label: "PITCH ENV", kind: "none"},
    {label: "LAST STEP", kind: "mode", mode: "last"},
    {label: "PLAY MODE", kind: "none"},
    {label: "TRANSP", kind: "mode", mode: "transp"},
    {label: "SCALE", kind: "none"},
    {label: "ARPEGG", kind: "none"},
    {label: "LFO", kind: "none"},
    {label: "RND PATT", kind: "none"},
    {label: "CLEAR", kind: "act", node: "clear"},
    {label: "COPY", kind: "act", node: "copy"},
    {label: "PASTE", kind: "act", node: "paste"},
    {label: "BANK", kind: "mode", mode: "bank"},
    {label: "PATTERN", kind: "mode", mode: "ptn"}
];
var TRANSPOSE_RANGE = 24;
var OCTAVE = 12;
var BLACK_KEYS = [1, 3, 6, 8, 10];
var KEYBOARD_BASE = 48;                 // keyboard mode starts at C2 (Live's naming), the DB-01's default step note
// Keyboard mode, Live's computer-MIDI-keyboard layout: letter -> semitone above the base; Z / X = octave down / up.
var KEYBOARD_LAYOUT = {a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14,
    p: 15, ";": 16, "'": 17};      // semitones lit dimmer in TRANSP, like the DB-01's keyboard emulation
// Every node selector the panel sends (the patcher test checks each has a controller handler).
var NODE_ACTIONS = ["realign", "toggle", "select", "dragnote", "draggate", "hold", "unhold", "kbon", "kboff", "kbclear", "left", "right", "octdown", "octup", "clear", "copy",
    "paste", "panic", "sendpc", "route"];

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

// ------------------------------------------------------------------ notes and the 7-segment display

/** Live's note naming (60 = C3). */
function noteName(n) {
    return NOTE_NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 2);
}

var SEGMENTS = {   // a b c d e f g
    "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc",
    "8": "abcdefg", "9": "abcdfg", "A": "abcefg", "b": "cdefg", "C": "adef", "c": "deg", "d": "bcdeg", "E": "adefg",
    "F": "aefg", "G": "acdef", "H": "bcefg", "h": "cefg", "I": "ef", "J": "bcde", "L": "def", "n": "ceg", "o": "cdeg",
    "P": "abefg", "r": "eg", "S": "acdfg", "t": "defg", "U": "bcdef", "u": "cde", "y": "bcdfg", "-": "g", "_": "d",
    " ": ""
};

/**
 * Splits text into three 7-segment cells. A '.' lights the previous cell's decimal point (used for sharps: "C.3").
 * Letters the display can't draw fall back to their other case, then to blank.
 * @param text  up to three drawable characters plus dots
 * @return [{segs: "abc…", dp: bool}] × 3, right-aligned
 */
function segmentCells(text) {
    var cells = [];
    for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === "." && cells.length) {
            cells[cells.length - 1].dp = true;
            continue;
        }
        var segs = SEGMENTS[ch];
        if (segs === undefined) segs = SEGMENTS[ch.toLowerCase()];
        if (segs === undefined) segs = SEGMENTS[ch.toUpperCase()];
        cells.push({segs: segs === undefined ? "" : segs, dp: false});
    }
    while (cells.length < 3) cells.unshift({segs: "", dp: false});
    return cells.slice(cells.length - 3);
}

function pad3(n) {
    var s = String(n);
    while (s.length < 3) s = " " + s;
    return s;
}

/** A note as the display shows it: letter, '.' for sharp, octave ("C.3" = C#3; "C-2" fits too). */
function noteDisplay(n) {
    var name = NOTE_NAMES[((n % 12) + 12) % 12];
    return name.charAt(0) + (name.length > 1 ? "." : "") + String(Math.floor(n / 12) - 2);
}

function gateDisplay(g) {
    return g >= TIE_GATE ? "tIE" : "G" + (g < 10 ? " " : "") + g;
}

function patternDisplay(bank, ptn) {
    return BANK_NAMES[bank] + (ptn < 9 ? "0" : "") + (ptn + 1);
}

function bendDisplay(v) {
    return pad3(Math.round(v / 8192 * 99));
}

function transposeDisplay(v) {
    return "t" + (v < 0 ? "-" : " ") + Math.abs(v);
}

function tempoDisplay(bpm) {
    return bpm > 0 ? pad3(Math.round(bpm)) : "---";
}

// ------------------------------------------------------------------ transport: one state, three sources

/**
 * Live's transport (observed through LiveAPI), the last command sent to Live (pending until Live confirms), and what
 * the DB-01 itself reports on its MIDI OUT (the return path, when MCK is on and the OUT is cabled back).
 */
function createTransport() {
    return {
        known: false, playing: false, songTime: 0, pending: null, warning: "",
        ret: {state: "", at: -1e12, clockBpm: 0, clockAt: -1e12, heard: false}
    };
}

/**
 * Feeds an observation of Live's transport.
 * @return "start" (from the top: MIDI Start) | "continue" | "stop" | ""
 */
function observeTransport(t, playing, songTime) {
    var event = "";
    playing = !!playing;
    if (t.known && playing && !t.playing) event = t.songTime < 1e-3 ? "start" : "continue";
    else if (t.known && !playing && t.playing) event = "stop";
    t.known = true;
    t.playing = playing;
    t.songTime = songTime;
    if (t.pending && (t.pending.cmd === "stop" ? !playing : playing)) {
        t.pending = null;
        t.warning = "";
    }
    return event;
}

/** Records a command sent to Live: "start" | "continue" | "stop". */
function commandTransport(t, cmd, now) {
    t.pending = {cmd: cmd, at: now};
    t.warning = "";
}

/** @return true when a command Live never confirmed has just expired */
function expireTransport(t, now) {
    if (t.pending && now - t.pending.at > PENDING_TIMEOUT_MS) {
        t.warning = "LIVE DIDN'T " + (t.pending.cmd === "stop" ? "STOP" : "START");
        t.pending = null;
        return true;
    }
    return false;
}

/**
 * Something the DB-01 sent back (from db01-monitor through node).
 * @param kind   "transport" (value start|continue|stop) | "clock" (value BPM, or ≤ 0 when pulses stopped)
 */
function observeReturn(t, kind, value, now) {
    t.ret.heard = true;
    if (kind === "transport") {
        t.ret.state = String(value);
        t.ret.at = now;
    } else if (kind === "clock") {
        t.ret.clockBpm = value > 0 ? Number(value) : 0;
        t.ret.clockAt = now;
    }
}

/**
 * @return "unknown" | "playing" | "paused" (stopped mid-song: PLAY continues) | "stopped" (at the top)
 */
function transportState(t) {
    if (!t.known) return "unknown";
    if (t.playing) return "playing";
    return t.songTime > 1e-3 ? "paused" : "stopped";
}

/**
 * The PLAY and STOP lamps. Like the DB-01, STOP is lit while stopped and PLAY while running.
 * @return {play: "red"|"blink"|"pending"|"off", stop: "red"|"dim"|"off", source: "observed"|"commanded"|"none"}
 */
function lamps(t) {
    if (t.pending) return {play: "pending", stop: t.pending.cmd === "stop" ? "pending" : "off", source: "commanded"};
    var s = transportState(t);
    if (s === "playing") return {play: "red", stop: "off", source: "observed"};
    if (s === "paused") return {play: "blink", stop: "dim", source: "observed"};
    return {play: "off", stop: s === "stopped" ? "red" : "off", source: s === "unknown" ? "none" : "observed"};
}

/**
 * What the DB-01 itself confirms, kept apart from what Live does.
 * @return {level: "confirmed"|"conflict"|"silent"|"none", text}
 */
function confirmation(t, now) {
    var r = t.ret;
    var clockLive = r.clockBpm > 0 && now - r.clockAt < RETURN_FRESH_MS * 4;
    if (!r.heard) return {level: "none", text: "NO REPLY FROM DB-01 · ITS STATE IS ASSUMED"};
    if (r.state === "stop" && t.playing && r.at > -1e12) {
        return {level: "conflict", text: "DB-01 OUT SAYS STOP · LIVE IS PLAYING"};
    }
    if ((r.state === "start" || r.state === "continue") && !t.playing && !t.pending) {
        return {level: "conflict", text: "DB-01 OUT SAYS " + r.state.toUpperCase() + " · LIVE IS STOPPED"};
    }
    if (r.state && now - r.at < RETURN_FRESH_MS) {
        return {level: "confirmed", text: "DB-01 OUT: " + r.state.toUpperCase() + " ✓"};
    }
    if (clockLive) return {level: "confirmed", text: "DB-01 OUT CLOCK " + r.clockBpm.toFixed(1) + " BPM ✓"};
    if (t.playing) return {level: "silent", text: "DB-01 OUT SILENT · CHECK CLK=MID / MCK"};
    return {level: "confirmed", text: "DB-01 OUT: " + (r.state ? r.state.toUpperCase() : "IDLE") + " (LAST HEARD)"};
}

// ------------------------------------------------------------------ shared performance colours and readouts
// One colour language on every Avocado device (research report 2026-11-02, section 3.1): red = playing, green =
// confirmed by the unit / SYNC on, amber = pending or commanded (or the unit disagrees), ember = paused, grey = off.
// Anything only assumed (the unit can't or didn't report it) is drawn hollow: an outline in its colour.
var PERF_STYLE = {
    playing: [1.0, 0.18, 0.12, 1], confirmed: [0.38, 0.86, 0.46, 1], pending: [1.0, 0.62, 0.15, 1],
    paused: [0.9, 0.35, 0.25, 1], off: [0.55, 0.55, 0.57, 1]
};
var MIN_TEXT_PX = 8.5;              // readability floor: no label is drawn smaller; longer ones are cut with "…"

/**
 * Fits a label into maxW: shrinks it, but never below MIN_TEXT_PX, then cuts it with "…".
 * @param str      the label
 * @param size     wanted font size (px, already at least MIN_TEXT_PX)
 * @param maxW     available width, or 0 for no limit
 * @param measure  function (text, size) -> width
 * @return {text, size}
 */
function fitLabel(str, size, maxW, measure) {
    var w = measure(str, size);
    if (!maxW || w <= maxW) return {text: str, size: size};
    var smaller = Math.max(MIN_TEXT_PX, size * maxW / w);
    if (measure(str, smaller) <= maxW) return {text: str, size: smaller};
    var n = str.length - 1;
    while (n > 1 && measure(str.slice(0, n).replace(/\s+$/, "") + "…", smaller) > maxW) n--;
    return {text: str.slice(0, n).replace(/\s+$/, "") + "…", size: smaller};
}

/**
 * Live's song position as the strip shows it: 1-based "bar.beat" in the current time signature.
 * @param songTime  beats (quarter notes) from Live
 */
function barBeat(songTime, numerator, denominator) {
    var beatLen = 4 / (denominator || 4);
    var barLen = (numerator || 4) * beatLen;
    var t = Math.max(0, songTime + 1e-6);
    return (Math.floor(t / barLen) + 1) + "." + (Math.floor((t % barLen) / beatLen) + 1);
}

/**
 * The DB-01's own state for the strip: what it should be doing (it follows Live's MIDI Sync) and how sure we are.
 * @return {word, tone: key of PERF_STYLE, hollow: bool (assumed, the unit didn't report), caption}
 */
function unitState(t, now) {
    var s = transportState(t);
    if (t.pending) {
        return {word: t.pending.cmd === "stop" ? "STOPPING" : "STARTING", tone: "pending", hollow: false,
            caption: "SENT TO LIVE · WAITING"};
    }
    var word = {playing: "PLAYING", paused: "PAUSED", stopped: "STOPPED", unknown: "WAITING"}[s];
    var tone = s === "playing" ? "playing" : s === "paused" ? "paused" : "off";
    var conf = confirmation(t, now);
    if (conf.level === "confirmed") return {word: word, tone: "confirmed", hollow: false, caption: "DB-01 CONFIRMS"};
    if (conf.level === "conflict") return {word: word, tone: "pending", hollow: false, caption: "DB-01 DISAGREES"};
    if (conf.level === "silent") return {word: word, tone: "pending", hollow: true, caption: "DB-01 OUT SILENT"};
    return {word: word, tone: tone, hollow: true, caption: "ASSUMED · NO REPLY"};
}

// ------------------------------------------------------------------ is the DB-01 reachable?
// The DB-01 is DIN-only behind one DOREMiDi cable that moves between synths, so the Mac can only see the cable
// (Max's MIDI device list), Avocado MIDI Identity's naming of it (db01-monitor via node) and, best of all, MIDI the
// DB-01 itself sends back.

var LINK_STALE_MS = 5000;           // db01-monitor reports every second; older facts mean it (or node) is gone
var HEARD_MS = 5000;                // MIDI from the DB-01's OUT this recent proves it is there
var DB01_PORT = "DB-01";            // Identity's virtual port for the DB-01
var CABLE_PEERS = ["SYNTRX II", "D-THING"];   // the other synths Identity names the shared cable after

/**
 * Reduces Max's MIDI output device names (midiinfo) to what matters for the DB-01.
 * @param names  output device names
 * @return {doremidi: bool, db01Port: bool, peer: string} peer = a sibling synth's Identity port, "" if none
 */
function portFacts(names) {
    var upper = names.map(function (n) { return String(n).trim().toUpperCase(); });
    var peers = CABLE_PEERS.filter(function (p) { return upper.indexOf(p) >= 0; });
    return {
        doremidi: upper.some(function (n) { return n.indexOf("DOREMIDI") >= 0; }),
        db01Port: upper.indexOf(DB01_PORT) >= 0,
        peer: peers.length ? peers[0] : ""
    };
}

/**
 * Whether the DB-01 looks reachable, strongest signal first. Unknown counts as connected: the panel only greys out
 * on evidence.
 * @param f    {ports: string[]|null (midiinfo), helper: {identity, assigned, online, at}|null (node 'link'),
 *              heardAt: ms of the last MIDI from the DB-01's OUT}
 * @param now  ms
 * @return {connected: bool, reason: string} reason = short cause when not connected
 */
function linkStatus(f, now) {
    var up = {connected: true, reason: ""};
    if (now - f.heardAt < HEARD_MS) return up;
    var ports = f.ports ? portFacts(f.ports) : null;
    var helper = f.helper && now - f.helper.at < LINK_STALE_MS ? f.helper : null;
    if (ports && !ports.doremidi) return {connected: false, reason: "NO DOREMiDi"};
    if (helper && helper.identity && helper.assigned) return helper.online ? up : {connected: false, reason: "NO DOREMiDi"};
    // Identity names the cable after one synth at a time; its ports outlive an unplugged cable, so this only counts
    // when no DB-01 port exists at all.
    if (ports && !ports.db01Port && ports.peer) return {connected: false, reason: "CABLE ON " + ports.peer};
    return up;
}

// ------------------------------------------------------------------ SHIFT layer

/** The octave TRANSP's one-octave keyboard starts at, so the current transposition stays on the keys. */
function transposeBase(transpose) {
    return Math.floor(transpose / OCTAVE) * OCTAVE;
}

/**
 * What a step key press means in the current mode.
 * @param mode   "" | "shift" | "last" | "transp" | "bank" | "ptn"
 * @param key    0..15 on the visible page
 * @param view   {page, bank, ptn, slot, transpose, seq, follow, autopc}
 * @return {param, value} | {node: [selector, args…]} | {mode} | {} (nothing)
 */
function stepKeyAction(mode, key, view) {
    if (mode === "last") return {param: "len", value: view.page * STEP_KEYS + key + 1};
    if (mode === "transp") {
        return key <= OCTAVE ? {param: "transpose", value: clamp(transposeBase(view.transpose) + key, -TRANSPOSE_RANGE,
            TRANSPOSE_RANGE)} : {};
    }
    if (mode === "bank") return key < BANKS ? {param: "bank", value: key} : {};
    if (mode === "ptn") return {param: "ptn", value: key};
    if (mode !== "shift") return {node: ["toggle", key]};
    var f = SHIFT_KEYS[key];
    if (f.kind === "act") return {node: [f.node]};
    if (f.kind === "mode") return {mode: f.mode};
    return {mode: "shift"};
}

/** The lit state of each step key in a picking mode (value picked = full, choices = dim). */
function modeLights(mode, view) {
    var out = [];
    for (var k = 0; k < STEP_KEYS; k++) {
        var on = 0;
        if (mode === "bank") on = k === view.bank ? 1 : k < BANKS ? 0.3 : 0;
        else if (mode === "transp") on = k > OCTAVE ? 0 : k === view.transpose - transposeBase(view.transpose) ? 1
            : BLACK_KEYS.indexOf(k % OCTAVE) >= 0 ? 0.3 : 0.5;
        else if (mode === "ptn") on = k === view.ptn ? 1 : 0.3;
        else if (mode === "last") on = view.page * STEP_KEYS + k < view.length ? 0.3 : 0;
        else if (mode === "keys") on = k > OCTAVE ? 0 : (view.held || []).indexOf(view.kbBase + k) >= 0 ? 1
            : BLACK_KEYS.indexOf(k % OCTAVE) >= 0 ? 0.3 : 0.5;
        else if (mode === "shift") on = SHIFT_KEYS[k].kind === "none" ? 0 : 0.12;
        out.push(on);
    }
    return out;
}

/** The display text while a picking mode waits for a step key. */
function modeDisplay(mode, view) {
    if (mode === "bank") return "b" + BANK_NAMES[view.bank] + " ";
    if (mode === "ptn") return patternDisplay(view.bank, view.ptn);
    if (mode === "transp") return transposeDisplay(view.transpose);
    if (mode === "keys") return noteDisplay(view.kbBase);
    if (mode === "last") return "L" + (view.length < 10 ? " " : "") + view.length;
    return "";
}

/**
 * Which label the display's caption shows, so the 3 digits are never ambiguous.
 */
function displayCaption(kind) {
    return {tempo: "LIVE BPM", note: "STEP NOTE", gate: "STEP GATE", len: "LAST STEP", pattern: "DB-01 PATTERN",
        bank: "DB-01 BANK", keys: "KEYBOARD", slot: "DEVICE SLOT", transpose: "TRANSPOSE", mod: "MOD CC1", bend: "BEND %",
        page: "BAR"}[kind] || "";
}

if (typeof module !== "undefined") {
    module.exports = {
        SHIFT_KEYS: SHIFT_KEYS, NODE_ACTIONS: NODE_ACTIONS, noteName: noteName, segmentCells: segmentCells,
        noteDisplay: noteDisplay, gateDisplay: gateDisplay, patternDisplay: patternDisplay, bendDisplay: bendDisplay,
        tempoDisplay: tempoDisplay, createTransport: createTransport, observeTransport: observeTransport,
        commandTransport: commandTransport, expireTransport: expireTransport, observeReturn: observeReturn,
        transportState: transportState, lamps: lamps, confirmation: confirmation, stepKeyAction: stepKeyAction,
        modeLights: modeLights, modeDisplay: modeDisplay, transposeDisplay: transposeDisplay, KEYBOARD_LAYOUT: KEYBOARD_LAYOUT,
        KEYBOARD_BASE: KEYBOARD_BASE, displayCaption: displayCaption, portFacts: portFacts, linkStatus: linkStatus,
        PERF_STYLE: PERF_STYLE, MIN_TEXT_PX: MIN_TEXT_PX, fitLabel: fitLabel, barBeat: barBeat, unitState: unitState
    };
}
