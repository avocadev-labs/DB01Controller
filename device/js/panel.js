// panel.js — the DB-01 hardware panel (jsui, mgraphics): the whole device face, drawn after the Bassline's own panel
// (black case, red 7-segment display, round grey transport keys, 16 translucent step keys, SELECT/GATE + BACK/NOTE
// encoders, BAR keys). build_device.py prepends model.js.
// In:  node's UI messages (steps, view, set_*, info, row1-4, dot1-4, warn, ledout, ledin, ret), "param <name> <value>"
//      echoes of the hidden Live parameters, and a bang from live.thisdevice.
// Out: outlet 0: "<param> <value>" -> the hidden Live parameters (which echo back and reach node), "node <selector> …"
//      -> node. Outlet 1: "<field> <values…>" -> the PERF window (only what changed), "open" -> opens it.
// Transport is observed here through LiveAPI: Live's MIDI Sync is what reaches the DB-01, so Live's state is the one
// state; what the DB-01 reports on its MIDI OUT (the return path) is shown beside it, never mixed into it.
autowatch = 0;
inlets = 1;
outlets = 2;
mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

var VW = 1260;          // design size; the drawing scales to the box
var VH = 169;
var FRAME_MS = 33;          // poll + animation rate while something moves (playing, pulses, presses)
var IDLE_MS = 250;          // poll rate while nothing moves; nothing is painted then
var BLINK_MS = 400;
var SHELL_DENSITY = 2;      // shell image pixels per panel unit at scale 1 (Retina)
var PRESS_MS = 140;
var FLASH_MS = 160;
var DISPLAY_MS = 1500;
var DRAG_START_PX = 3;
var PX_PER_SEMITONE = 4;
var FONT_BUMP = 2;          // every label two points above its design size, for legibility at Live's device height
var DOME_LABEL_W = 62;      // the two encoders sit 66 apart
var ENC_X = 576;            // SELECT/GATE encoder; BACK/NOTE sits ENC_PITCH to its right
var ENC_PITCH = 66;
var INFO_X = 686;           // step info column, up to the PATTERN section rule
var INFO_W = 226;
var ROUND_R = 8;            // round keys: 16 px tall
var LED_R = 3.5;            // every lamp at least this big
var STATUS_W = 178;         // transport text column, up to the red display
var ENCODER_DRAG_PX = 3;    // vertical pixels per encoder unit
var MIN_TEMPO = 20;         // Live's tempo range
var MAX_TEMPO = 999;
var KEY_X = 270;            // first step key
var KEY_PITCH = 40;
var KEY_Y = 104;
var RULES = [264, 916, 1128];   // printed section rules: status | panel | DB-01 PATTERN | SYNC strip
var STRIP_X = 1136;         // the shared SYNC/transport strip along the right edge (same on every Avocado device)
var STRIP_W = 116;
var SYNC_H = 18;            // SYNC keys
var LINK_H = 15;            // NOTE LINK key (notes the DB-01 plays itself land in the pattern)
var PERF_W = 40;            // PERF key (opens the floating performance window), beside RESYNC
var BANK_X = 926;           // bank A–H buttons under the DB-01 PATTERN display
var BANK_Y = 62;
var BANK_W = 20;
var BANK_H = 16;
var BANK_PITCH = 23;
var KEY_LEFT = 28;          // Max [key] codes for the arrow keys
var KEY_RIGHT = 29;
var KEY_ENTER = 13;
var KEY_ESC = 27;
var BEAT_KEYS = 4;          // every 4th trigger is a white beat key
var KEYROW_Y = 88;          // round transport/BAR/OCT keys above the step keys
var BEZEL = 32;
var CAP_R = 10.5;           // the round cap on a step key, small enough to leave the step number readable
var LINK_DIM = 0.45;        // grey wash alpha while the DB-01 isn't reachable
var LINK_X = 760;           // NOT CONNECTED label, on the BASSLINE wordmark
var LINK_Y = 3;
var LINK_W = 290;
var LINK_H = 19;

var C = {
    shellTop: [0.075, 0.075, 0.08, 1], shellBottom: [0.035, 0.035, 0.04, 1], legend: [0.86, 0.86, 0.88, 1],
    dim: [0.47, 0.47, 0.5, 1], faint: [0.30, 0.30, 0.32, 1], white: [0.95, 0.95, 0.96, 1],
    red: PERF_STYLE.playing, redGlow: [1.0, 0.12, 0.06, 1], amber: PERF_STYLE.pending,
    green: PERF_STYLE.confirmed, ember: PERF_STYLE.paused, segOff: [0.20, 0.04, 0.03, 1],
    capOff: [0.62, 0.62, 0.64, 1], capOffEdge: [0.38, 0.38, 0.40, 1],
    coral: [1.0, 0.42, 0.34, 1], coralGlow: [1.0, 0.32, 0.22, 1],   // lit step keys and lamps, as on the unit
    grey: PERF_STYLE.off, black: [0.02, 0.02, 0.025, 1]
};

var state = {
    ready: false, tempo: 120, mode: "", cells: [], meta: {page: 0, length: 16, sel: -1, pos: -1, first: 0},
    params: {slot: 0, page: 0, follow: 1, seq: 1, transpose: 0, chan: 1, bank: 0, ptn: 0, autopc: 0, mod: 0,
        bend: 0, note: 48, gate: 50, len: 16, tlink: 1, nlink: 1},
    realignAt: null, shiftHeld: false, kbBase: KEYBOARD_BASE, held: [], typed: {},
    rows: ["", "", "", ""], dots: [C.faint, C.faint, C.faint, C.faint], warn: "", info: "",
    outAt: -1e9, inAt: -1e9, pressAt: {}, display: {text: "", kind: "", at: -1e9},
    link: {ports: null, scanning: [], helper: null, heardAt: -1e9},   // linkStatus() input
    sig: {num: 4, den: 4}       // Live's time signature, for bar.beat
};
for (var c0 = 0; c0 < STEP_KEYS; c0++) state.cells.push({on: 0, note: 48, gate: 50});
var transport = createTransport();
var song = null;
var hits = [];
var hitsDirty = true;       // hit rects are rebuilt by the next paint only after a change (or a resize)
var collecting = false;     // hit() records only during a paint that rebuilds the hit rects
var G = mgraphics;          // where the drawing helpers draw: the jsui, or the offscreen shell while it is built
var shellPass = false;      // true while the static layer is drawn into the shell image
var shell = {image: null, density: 0};
var frameTask = null;
var lastFrameKey = "";
var lastPerf = {};          // what the PERF window was last sent, per field
var drag = null;
var geom = {scale: 1, ox: 0, oy: 0};   // panel scale and offset inside the box

function now() {
    return new Date().getTime();
}

function send() {
    outlet(0, arrayfromargs(arguments));
}

function toNode() {
    outlet(0, ["node"].concat(arrayfromargs(arguments)));
}

function show(kind, text) {
    state.display = {text: text, kind: kind, at: now()};
}

// ================================================================== inputs

// live.thisdevice: the Live API is ready.
function bang() {
    if (state.ready) return;
    state.ready = true;
    song = new LiveAPI(onSong, "live_set");
    song.property = "is_playing";
    var tempoApi = new LiveAPI(onTempo, "live_set");
    tempoApi.property = "tempo";
    var numApi = new LiveAPI(onSignature, "live_set");
    numApi.property = "signature_numerator";
    var denApi = new LiveAPI(onSignature, "live_set");
    denApi.property = "signature_denominator";
    frameTask = new Task(frame, this);
    frameTask.interval = FRAME_MS;
    frameTask.repeat();
}

/** Something drawn changed: repaint, rebuild the hit rects with it, and poll fast until things settle. */
function invalidate() {
    sendPerf();
    hitsDirty = true;
    mgraphics.redraw();
    if (frameTask && frameTask.interval !== FRAME_MS) frameTask.interval = FRAME_MS;
}

/**
 * Time-driven changes only: what a repaint would look different for without any message arriving (lamp blink,
 * bar.beat, display/LED timeouts, the link check). Equal keys = nothing to repaint.
 */
function frameKey(t) {
    var l = lamps(transport);
    var s = transportState(transport);
    var blinks = s === "paused" || (s === "playing" && state.meta.pos >= 0);
    return [s, l.play, l.stop, transport.warning, confirmation(transport, t).text, blinks ? Math.floor(t / BLINK_MS) % 2 : "",
        t - state.display.at < DISPLAY_MS, state.realignAt, songPosition(), transport.ret.clockBpm > 0, linkStatus(state.link, t).reason,
        animating(t)].join("|");
}

function songPosition() {
    return barBeat(transport.songTime, state.sig.num, state.sig.den);
}

/** Continuous animations (pending pulse, key press, LED flash fade): these need every frame while they last. */
function animating(t) {
    if (transport.pending) return true;
    if (t - state.outAt < FLASH_MS || t - state.inAt < FLASH_MS) return true;
    for (var id in state.pressAt) if (t - state.pressAt[id] < PRESS_MS) return true;
    return false;
}

function onSong(args) {
    if (args[0] !== "is_playing") return;
    observeTransport(transport, args[1] === 1, transport.songTime);
    invalidate();
}

function onTempo(args) {
    if (args[0] !== "tempo") return;
    state.tempo = Number(args[1]);
    invalidate();
}

function onSignature(args) {
    if (args[0] === "signature_numerator") state.sig.num = Number(args[1]);
    else if (args[0] === "signature_denominator") state.sig.den = Number(args[1]);
    else return;
    invalidate();
}

// The display doubles as Live's tempo control; the DB-01 follows through Live's MIDI clock (CLK = MID).
function setTempo(bpm) {
    if (!song || !state.params.tlink) return;
    song.set("tempo", bpm);
    state.tempo = bpm;
}

/**
 * The computer's Shift key (patcher [modifiers] poll) acts as the DB-01's SHIFT: held = SHIFT layer, released = off.
 * @param on  1 while Shift is held
 */
function shiftkey(on) {
    state.shiftHeld = !!on;
    if (on && !state.mode) state.mode = "shift";
    else if (!on && state.mode === "shift") state.mode = "";
    invalidate();
}

/**
 * A key typed while the device has focus (patcher [key], first outlet). Shift + ← / → rotates the pattern, the
 * keyboard twin of SHIFT + BAR ◂ ▸.
 * @param code  Max's key code: 28 = ←, 29 = →
 */
function keydown(code) {
    if (code === KEY_ENTER && state.shiftHeld) {
        setKeyboardMode(state.mode !== "keys");
    } else if (state.mode === "keys") {
        keyboardKey(code, true);
    } else if (state.mode === "shift" && (code === KEY_LEFT || code === KEY_RIGHT)) {
        toNode(code === KEY_LEFT ? "left" : "right");
        state.pressAt[code === KEY_LEFT ? "barleft" : "barright"] = now();
    }
    invalidate();
}

/** A key released while the device has focus (patcher [keyup]): ends a keyboard-mode note. */
function keyup(code) {
    if (state.mode === "keys") keyboardKey(code, false);
    invalidate();
}

// Keyboard mode, like the DB-01's SHIFT + PLAY: the computer keyboard (Live's layout) and the step keys as a
// one-octave piano play the DB-01 directly. Shift + Enter toggles it, Esc leaves it.
function setKeyboardMode(on) {
    if (!on && state.mode === "keys") {
        toNode("kbclear");
        state.held = [];
        state.typed = {};
    }
    state.mode = on ? "keys" : "";
}

function keyboardKey(code, down) {
    if (code === KEY_ESC) { if (down) setKeyboardMode(false); return; }
    var ch = String.fromCharCode(code).toLowerCase();
    if (down && (ch === "z" || ch === "x")) { shiftKeyboard(ch === "x" ? OCTAVE : -OCTAVE); return; }
    if (!(ch in KEYBOARD_LAYOUT)) return;
    if (down && state.typed[ch] === undefined) {
        state.typed[ch] = state.kbBase + KEYBOARD_LAYOUT[ch];   // remember the note so an octave change can't strand it
        playKey(state.typed[ch], true);
    } else if (!down && state.typed[ch] !== undefined) {
        playKey(state.typed[ch], false);
        delete state.typed[ch];
    }
}

function playKey(note, on) {
    if (note < 0 || note > 127) return;
    toNode(on ? "kbon" : "kboff", note);
    if (on) { state.held.push(note); show("keys", noteDisplay(note)); }
    else state.held = state.held.filter(function (n) { return n !== note; });
}

function shiftKeyboard(by) {
    state.kbBase = clamp(state.kbBase + by, 0, 127 - OCTAVE);
    show("keys", noteDisplay(state.kbBase));
}

function frame() {
    if (song) {
        var beat = Number(song.get("current_song_time")[0]);
        observeTransport(transport, transport.playing, beat);
        checkRealign(beat);
    }
    var t = now();
    expireTransport(transport, t);
    var key = frameKey(t);
    if (key !== lastFrameKey) {
        lastFrameKey = key;
        invalidate();
    } else if (animating(t)) {
        mgraphics.redraw();
    } else if (!transport.playing && state.realignAt === null) {
        frameTask.interval = IDLE_MS;   // nothing moves: poll Live slowly, paint nothing
    }
}

// node -> grid
function steps() {
    var a = arrayfromargs(arguments);
    for (var k = 0; k < STEP_KEYS && k * 3 + 2 < a.length; k++) state.cells[k] = {on: a[k * 3], note: a[k * 3 + 1], gate: a[k * 3 + 2]};
    invalidate();
}

function anything() {
    var a = arrayfromargs(arguments);
    var sel = messagename;
    if (sel === "view") {
        state.meta = {page: a[0], length: a[1], sel: a[2], pos: a[3], first: a[4]};
    } else if (/^row[1-4]$/.test(sel)) {
        state.rows[Number(sel.charAt(3)) - 1] = a.join(" ");
    } else if (/^dot[1-4]$/.test(sel)) {
        state.dots[Number(sel.charAt(3)) - 1] = [a[0], a[1], a[2], 1];
    } else if (sel === "warn") {
        state.warn = a.join(" ");
    } else if (sel === "info") {
        state.info = a.join(" ");
    } else if (sel === "ledout" && a[0] > 0.5) {
        state.outAt = now();
    } else if (sel === "ledin" && a[0] > 0.5) {
        state.inAt = now();
    } else if (/^set_(note|gate|len|page)$/.test(sel)) {
        state.params[sel === "set_page" ? "page" : sel.slice(4)] = a[0];
    }
    invalidate();
}

/**
 * What the DB-01 sent back on its MIDI OUT (db01-monitor -> node).
 * @param kind  transport (start|continue|stop) | clock (BPM, ≤ 0 = pulses stopped) | midi (bytes)
 */
function ret(kind, value) {
    observeReturn(transport, kind, value, now());
    state.inAt = now();
    if (!(kind === "clock" && value <= 0)) state.link.heardAt = now();
    invalidate();
}

/** midiinfo's output device list, one "clear" / "append <name>" message at a time. */
function outport(cmd) {
    if (cmd === "clear") state.link.scanning = [];
    else if (cmd === "append") state.link.scanning.push(arrayfromargs(arguments).slice(1).join(" "));
}

/** The device scan is complete: midiinfo runs synchronously, so every name has arrived. */
function portsdone() {
    state.link.ports = state.link.scanning;
    invalidate();
}

/**
 * db01-monitor's Identity facts via node (absent when node or the helper isn't running).
 * @param identity  1 when the track sends through Identity's "DB-01" port (no External Instrument)
 */
function link(identity, assigned, online) {
    state.link.helper = {identity: identity === 1, assigned: assigned === 1, online: online === 1, at: now()};
    invalidate();
}

var PARAM_DISPLAY = {
    note: function (v) { return ["note", noteDisplay(v)]; },
    gate: function (v) { return ["gate", gateDisplay(v)]; },
    len: function (v) { return ["len", "L" + (v < 10 ? " " : "") + v]; },
    bank: function (v) { return ["pattern", patternDisplay(v, state.params.ptn)]; },
    ptn: function (v) { return ["pattern", patternDisplay(state.params.bank, v)]; },
    slot: function (v) { return ["slot", "SL" + (v + 1)]; },
    transpose: function (v) { return ["transpose", transposeDisplay(v)]; },
    mod: function (v) { return ["mod", String(Math.round(v))]; },
    bend: function (v) { return ["bend", bendDisplay(v)]; },
    page: function (v) { return ["page", "br" + (v + 1)]; }
};

// Echo of a hidden Live parameter (click, automation or recall).
function param(name, value) {
    state.params[name] = value;
    if (state.ready && PARAM_DISPLAY[name]) {
        var d = PARAM_DISPLAY[name](value);
        show(d[0], d[1]);
    }
    invalidate();
}

// ================================================================== drawing helpers

function setc(c, alpha) {
    G.set_source_rgba(c[0], c[1], c[2], (c[3] === undefined ? 1 : c[3]) * (alpha === undefined ? 1 : alpha));
}

function mix(a, b, k) {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, 1];
}

function gradient(p, stops) {
    for (var i = 0; i < stops.length; i++) {
        var c = stops[i][1];
        p.add_color_stop_rgba(stops[i][0], c[0], c[1], c[2], c[3] === undefined ? 1 : c[3]);
    }
    G.set_source(p);
}

function linear(x1, y1, x2, y2, stops) {
    gradient(G.pattern_create_linear(x1, y1, x2, y2), stops);
}

function radial(cx, cy, r0, r1, stops) {
    gradient(G.pattern_create_radial(cx, cy, r0, cx, cy, r1), stops);
}

function roundRect(x, y, w, h, r) {
    G.rectangle_rounded(x, y, w, h, r * 2, r * 2);
}

function circle(cx, cy, r) {
    G.ellipse(cx - r, cy - r, r * 2, r * 2);
}

/**
 * Draws one label at its design size + FONT_BUMP, never below MIN_TEXT_PX. A label wider than maxW (optional) is set
 * smaller down to that floor, then cut with "…", so it never runs into its neighbour.
 * @return the drawn width
 */
function text(str, x, y, size, color, align, font, maxW) {
    var g = G;
    g.select_font_face(font || "Arial Bold");
    var fit = fitLabel(String(str), Math.max(MIN_TEXT_PX, size + FONT_BUMP), maxW || 0, measureText);
    g.set_font_size(fit.size);
    str = fit.text;
    var w = g.text_measure(str)[0];
    setc(color);
    g.move_to(align === "center" ? x - w / 2 : align === "right" ? x - w : x, y);
    g.show_text(str);
    return w;
}

function measureText(str, size) {
    G.set_font_size(size);
    return G.text_measure(str)[0];
}

function glow(cx, cy, r, color, strength) {
    radial(cx, cy, 0, r, [[0, [color[0], color[1], color[2], 0.55 * strength]],
        [0.45, [color[0], color[1], color[2], 0.2 * strength]], [1, [color[0], color[1], color[2], 0]]]);
    circle(cx, cy, r);
    G.fill();
}

function led(cx, cy, r, color, on) {
    if (on > 0) glow(cx, cy, r * 3, color, on);
    radial(cx - r * 0.3, cy - r * 0.3, 0, r * 1.4, [[0, on > 0 ? mix(color, C.white, 0.5) : [0.2, 0.2, 0.22, 1]],
        [1, on > 0 ? mix(color, [0, 0, 0, 1], 1 - on * 0.85) : [0.06, 0.06, 0.07, 1]]]);
    circle(cx, cy, r);
    G.fill();
}

function hit(id, x, y, w, h, arg) {
    if (collecting) hits.push({id: id, x: x, y: y, w: w, h: h, arg: arg});
}

function pressed(id, t) {
    return t - (state.pressAt[id] || -1e9) < PRESS_MS;
}

// A small round grey key like the DB-01's SHIFT/PLAY/STOP/REC/BAR keys; lit = how strongly its lamp glows.
function roundKey(id, cx, cy, symbol, label, lit, color, t) {
    var g = G;
    if (shellPass) {   // the printed legend under the key never changes
        if (symbol) drawSymbol(symbol, cx, cy + ROUND_R + 8);
        if (label) text(label, cx, cy + ROUND_R + (symbol ? 18 : 11), 6.5, C.legend, "center");
        return;
    }
    var press = pressed(id, t) ? 1 : 0;
    if (lit > 0) glow(cx, cy, 15, color, lit);
    setc([0, 0, 0, 0.6]);
    circle(cx, cy + 1.2, ROUND_R + 0.5);
    g.fill();
    var top = lit > 0 ? mix(C.capOff, mix(color, C.white, 0.35), lit) : [0.50, 0.50, 0.52, 1];
    var bottom = lit > 0 ? mix([0.25, 0.25, 0.27, 1], color, lit) : [0.27, 0.27, 0.29, 1];
    radial(cx - 2, cy - 2.5 + press, 0.5, ROUND_R + 3, [[0, top], [1, bottom]]);
    circle(cx, cy + press, ROUND_R - press * 0.4);
    g.fill();
    hit(id, cx - ROUND_R - 3, cy - ROUND_R - 3, ROUND_R * 2 + 6, ROUND_R * 2 + 6);
}

// Panel legends drawn as shapes (the DB-01 prints ▷ □ ○ and ◂ ▸ under its keys).
function drawSymbol(symbol, cx, cy) {
    var g = G;
    setc(C.legend);
    g.set_line_width(0.9);
    if (symbol === "play" || symbol === "cont") {
        var x0 = symbol === "cont" ? cx - 4.5 : cx - 2.5;
        g.move_to(x0, cy - 3);
        g.line_to(x0 + 5, cy);
        g.line_to(x0, cy + 3);
        g.close_path();
        g.stroke();
        if (symbol === "cont") {
            g.move_to(cx + 3, cy - 3);
            g.line_to(cx + 3, cy + 3);
            g.stroke();
        }
    } else if (symbol === "stop") {
        g.rectangle(cx - 2.8, cy - 2.8, 5.6, 5.6);
        g.stroke();
    } else if (symbol === "left" || symbol === "right") {
        var d = symbol === "left" ? -1 : 1;
        g.move_to(cx - d * 2, cy - 2.5);
        g.line_to(cx + d * 2, cy);
        g.line_to(cx - d * 2, cy + 2.5);
        g.close_path();
        g.fill();
    } else if (symbol === "shift") {
        g.rectangle(cx - 15, cy - 5, 30, 10.5);
        g.stroke();
        text("SHIFT", cx, cy + 3, 6.5, C.legend, "center");
    }
}

// A glossy black dome knob with a white pointer and a printed tick scale, like the DB-01's.
function dome(id, cx, cy, r, value01, label, sub, t) {
    var g = G;
    if (!shellPass) {
        domeKnob(cx, cy, r, value01);
        if (sub) text(sub, cx, cy + r + 23, 6.5, C.dim, "center", null, DOME_LABEL_W);
        hit(id, cx - r - 6, cy - r - 6, r * 2 + 12, r * 2 + 14);
        return;
    }
    setc(C.faint);
    for (var i = 0; i <= 10; i++) {
        var a = (0.75 + 1.5 * i / 10) * Math.PI;
        g.set_line_width(i % 5 === 0 ? 1.1 : 0.7);
        g.move_to(cx + Math.cos(a) * (r + 2.5), cy + Math.sin(a) * (r + 2.5));
        g.line_to(cx + Math.cos(a) * (r + (i % 5 === 0 ? 5.5 : 4.5)), cy + Math.sin(a) * (r + (i % 5 === 0 ? 5.5 : 4.5)));
        g.stroke();
    }
    text(label, cx, cy + r + 14, 7, C.legend, "center", null, DOME_LABEL_W);
}

function domeKnob(cx, cy, r, value01) {
    var g = G;
    setc([0, 0, 0, 0.7]);
    circle(cx, cy + 2, r);
    g.fill();
    radial(cx - r * 0.35, cy - r * 0.45, 0.5, r * 1.3, [[0, [0.40, 0.40, 0.43, 1]], [0.35, [0.12, 0.12, 0.13, 1]],
        [1, [0.02, 0.02, 0.025, 1]]]);
    circle(cx, cy, r);
    g.fill();
    setc([1, 1, 1, 0.18]);       // the specular highlight of a glossy dome
    g.ellipse(cx - r * 0.55, cy - r * 0.75, r * 0.7, r * 0.38);
    g.fill();
    var a0 = (0.75 + 1.5 * clamp(value01, 0, 1)) * Math.PI;
    setc(C.white);
    g.set_line_width(2);
    g.set_line_cap("round");
    g.move_to(cx + Math.cos(a0) * r * 0.35, cy + Math.sin(a0) * r * 0.35);
    g.line_to(cx + Math.cos(a0) * (r - 2), cy + Math.sin(a0) * (r - 2));
    g.stroke();
}

// One 7-segment digit cell (segments a-g + decimal point).
function segmentDigit(x, y, w, h, cell, color) {
    var g = G;
    var t = Math.max(2, w * 0.17), m = h / 2;
    var bars = {
        a: [x + t, y, w - 2 * t, t], d: [x + t, y + h - t, w - 2 * t, t], g: [x + t, y + m - t / 2, w - 2 * t, t],
        f: [x, y + t * 0.6, t, m - t], b: [x + w - t, y + t * 0.6, t, m - t],
        e: [x, y + m + t * 0.4, t, m - t], c: [x + w - t, y + m + t * 0.4, t, m - t]
    };
    for (var s in bars) {
        var on = cell.segs.indexOf(s) >= 0;
        var b = bars[s];
        if (on) {
            setc(color, 0.35);
            roundRect(b[0] - 1, b[1] - 1, b[2] + 2, b[3] + 2, t / 2 + 1);
            g.fill();
        }
        setc(on ? color : C.segOff);
        roundRect(b[0], b[1], b[2], b[3], t / 2);
        g.fill();
    }
    setc(cell.dp ? color : C.segOff);
    circle(x + w + t * 0.9, y + h - t / 2, t / 2);
    g.fill();
}

function sevenSegment(x, y, cw, ch, str, color) {
    var cells = segmentCells(str);
    setc([0.02, 0, 0, 1]);
    roundRect(x - 6, y - 5, cells.length * (cw + cw * 0.45) + 8, ch + 10, 3);
    G.fill();
    for (var i = 0; i < cells.length; i++) segmentDigit(x + i * (cw + cw * 0.45), y, cw, ch, cells[i], color);
}

// ================================================================== sections

function drawShell() {
    if (!shellPass) return;
    var g = G;
    linear(0, 0, 0, VH, [[0, C.shellTop], [1, C.shellBottom]]);
    roundRect(0.5, 0.5, VW - 1, VH - 1, 6);
    g.fill();
    setc([1, 1, 1, 0.07]);
    g.set_line_width(1);
    g.move_to(8, 1.2);
    g.line_to(VW - 8, 1.2);
    g.stroke();
    setc([0.28, 0.28, 0.3, 1]);
    roundRect(0.5, 0.5, VW - 1, VH - 1, 6);
    g.stroke();
    // section rules, like the panel's printed groups
    setc([1, 1, 1, 0.06]);
    for (var i = 0; i < RULES.length; i++) {
        g.move_to(RULES[i], 10);
        g.line_to(RULES[i], VH - 10);
    }
    g.stroke();
}

// The unit's lettering ("DB-01", "BASSLINE"): wide squared outline letters, 45° chamfers on outer corners. Drawn as
// strokes, since jsui can't rely on a custom font. Each glyph is built for a width w and stroke s (cap height = 1,
// a = half the stroke, so lines are stroke centrelines); paths are [closed, points]. Two styles, the same as the
// Companion's DbFont: the wordmark and the tighter one for printed labels.
var WORDMARK = {wide: 1.15, stroke: 0.2, gap: 0.38};
var DB_LABEL = {wide: 0.68, stroke: 0.16, gap: 0.24};
var DB_CAP = 0.72;          // cap height per point size, so DB labels sit on the sans labels' baseline
var CHAMFER = 0.27;

function glyphPaths(ch, w, s) {
    var a = s / 2, c = CHAMFER, m = 0.13, R = w - a, mid = w / 2;
    switch (ch) {
        case "D": return [[true, [[a, a], [w - c, a], [R, c], [R, 1 - c], [w - c, 1 - a], [a, 1 - a]]]];
        case "B": return [[true, [[a, a], [w - c, a], [R, c], [R, 0.5 - m], [w - m - a, 0.5], [R, 0.5 + m],
            [R, 1 - c], [w - c, 1 - a], [a, 1 - a]]], [false, [[a, 0.5], [w - m - a, 0.5]]]];
        case "-": return [[false, [[0.05, 0.5], [w - 0.05, 0.5]]]];
        case "0": return [[true, [[a, a], [R, a], [R, 1 - a], [a, 1 - a]]]];
        case "1": case "I": return [[false, [[a, 0], [a, 1]]]];
        case "A": return [[false, [[a, 1], [a, c], [c, a], [w - c, a], [R, c], [R, 1]]], [false, [[a, 0.56], [R, 0.56]]]];
        case "C": return [[false, [[w, a], [c, a], [a, c], [a, 1 - c], [c, 1 - a], [w, 1 - a]]]];
        case "E": return [[false, [[w, a], [a, a], [a, 1 - a], [w, 1 - a]]], [false, [[a, 0.5], [w - 0.12, 0.5]]]];
        case "H": return [[false, [[a, 0], [a, 1]]], [false, [[R, 0], [R, 1]]], [false, [[a, 0.5], [R, 0.5]]]];
        case "L": return [[false, [[a, 0], [a, 1 - a], [w, 1 - a]]]];
        case "N": return [[false, [[a, 1], [a, a], [w - c, a], [R, c], [R, 1]]]];
        case "R": return [[false, [[a, 1], [a, a], [w - c, a], [R, c], [R, 0.5 - c / 2], [w - c / 2, 0.5], [a, 0.5]]],
            [false, [[w * 0.6, 0.5], [R, 0.5 + c], [R, 1]]]];
        case "S": return [[false, [[w, a], [c, a], [a, c], [a, 0.5 - c / 2], [c / 2 + a, 0.5], [w - c / 2 - a, 0.5],
            [R, 0.5 + c / 2], [R, 1 - c], [w - c, 1 - a], [0, 1 - a]]]];
        case "T": return [[false, [[0, a], [w, a]]], [false, [[mid, a], [mid, 1]]]];
        case "Y": return [[false, [[a, 0], [mid, 0.5], [R, 0]]], [false, [[mid, 0.5], [mid, 1]]]];
        case "·": return [[false, [[a, 0.5 - a], [a, 0.5 + a]]]];
        default: return [];
    }
}

function glyphWidth(ch, style) {
    if (ch === "1" || ch === "I" || ch === "·") return style.stroke;
    if (ch === " ") return 0.55;
    if (ch === "-") return Math.min(1.3, style.wide * 1.13);
    if (ch === "0") return Math.min(1.1, style.wide);
    return style.wide;
}

/** @return the width of a word in the lettering, cap height h, panel units */
function dbWidth(word, h, style) {
    var total = 0;
    for (var i = 0; i < word.length; i++) total += (glyphWidth(word.charAt(i), style) + (i ? style.gap : 0)) * h;
    return total;
}

/**
 * Draws a word in the unit's lettering, top-left corner at (x, y), cap height h.
 * @param style  WORDMARK or DB_LABEL, with an optional `wide` override already applied
 * @return the drawn width
 */
function drawGlyphs(word, x, y, h, color, style) {
    var g = G, cx = x;
    g.set_line_width(style.stroke * h);
    g.set_line_cap("butt");
    g.set_line_join("miter");
    setc(color);
    for (var i = 0; i < word.length; i++) {
        var ch = word.charAt(i), w = glyphWidth(ch, style), paths = glyphPaths(ch, w, style.stroke);
        for (var p = 0; p < paths.length; p++) {
            var pts = paths[p][1];
            for (var k = 0; k < pts.length; k++) {
                if (k === 0) g.move_to(cx + pts[k][0] * h, y + pts[k][1] * h);
                else g.line_to(cx + pts[k][0] * h, y + pts[k][1] * h);
            }
            if (paths[p][0]) g.close_path();
            g.stroke();
        }
        cx += (w + style.gap) * h;
    }
    return dbWidth(word, h, style);
}

/**
 * Draws a word in the wordmark style, as printed on the unit.
 * @param x, y   top-left corner (panel units); align "center" makes x the centre
 * @param h      cap height
 * @param wide   width of the broad letters, in cap heights (1.45 for "DB-01", 1.15 for "BASSLINE")
 * @return the drawn width
 */
function drawWordmark(word, x, y, h, color, wide, align) {
    var style = {wide: wide, stroke: WORDMARK.stroke, gap: WORDMARK.gap};
    var total = dbWidth(word, h, style);
    return drawGlyphs(word, align === "center" ? x - total / 2 : x, y, h, color, style);
}

/** A printed label in the unit's lettering (the Companion's Face::db); y is the baseline, like text(). */
function dbText(str, x, y, size, color, align) {
    var word = String(str).toUpperCase(), h = Math.max(MIN_TEXT_PX, size + FONT_BUMP) * DB_CAP;
    var w = dbWidth(word, h, DB_LABEL);
    return drawGlyphs(word, align === "center" ? x - w / 2 : align === "right" ? x - w : x, y - h, h, color, DB_LABEL);
}

function drawIdentity(t) {
    roundKey("chdown", 34, 116, "left", "", 0, C.amber, t);
    roundKey("chup", 66, 116, "right", "", 0, C.amber, t);
    roundKey("route", 92, 116, "", "ROUTE", 0, C.amber, t);
    if (shellPass) {
        drawWordmark("DB-01", 13, 9, 12, C.white, 1.45);
        dbText("BASSLINE  ·  ERICA SYNTHS", 12, 32, 6.5, C.dim, "left");
        text("CH", 12, 119, 7, C.dim, "left");
        text("DRAG ↕ NOTE · CMD-DRAG GATE · SHIFT + KEY = LEGEND", 12, 154, 6.5, C.dim, "left", null, RULES[0] - 18);
        return;
    }
    for (var k = 0; k < 4; k++) {
        var y = 46 + k * 13;
        led(16, y - 3, LED_R, state.dots[k], 0.9);
        text(state.rows[k] || "…", 24, y, 7, C.legend, "left", null, RULES[0] - 30);
    }
    if (state.warn) text(state.warn, 12, 101, 6.5, C.amber, "left", null, RULES[0] - 18);
    text(String(state.params.chan), 50, 119, 9, C.white, "center", "Menlo Bold");
}

// The jack legends along the top edge. The arrows are the DB-01's own: ▼ into it, ▲ out of it.
function drawLegends(t) {
    var items = [
        ["▼ MIDI IN", C.amber, Math.max(0, 1 - (t - state.outAt) / FLASH_MS), "what this device sends"],
        ["▲ MIDI OUT", C.green, Math.max(0, 1 - (t - state.inAt) / FLASH_MS), "what the DB-01 sends back"],
        ["CLK", C.red, transport.ret.clockBpm > 0 ? 0.8 : 0, "DB-01 OUT clock heard"]
    ];
    for (var i = 0; i < items.length; i++) {
        var x = 282 + i * 92;
        if (shellPass) text(items[i][0], x + 7, 13, 6.5, C.legend, "left");
        else led(x, 9.5, LED_R, items[i][1], items[i][2]);
    }
    if (shellPass) drawWordmark("BASSLINE", LINK_X, 7, 10, C.legend, 1.15, "center");
}

/** Live's transport as a word and a colour-language tone. */
function liveRun() {
    var s = transportState(transport);
    if (transport.pending) return {word: transport.pending.cmd === "stop" ? "STOPPING" : "STARTING", tone: "pending"};
    return {word: {playing: "PLAYING", paused: "PAUSED", stopped: "STOPPED", unknown: "WAITING"}[s],
        tone: s === "playing" ? "playing" : s === "paused" ? "paused" : "off"};
}

function drawTransportText(t) {
    if (shellPass) return;
    var l = lamps(transport);
    var run = liveRun();
    text(run.word, 276, 42, 11, run.tone === "off" ? C.legend : PERF_STYLE[run.tone], "left");
    text(l.source === "commanded" ? "SENT TO LIVE · WAITING" : l.source === "observed"
        ? "LIVE TRANSPORT · OBSERVED" : "NO TRANSPORT YET", 276, 53, 6.5, C.dim, "left");
    var conf = confirmation(transport, t);
    var cc = conf.level === "confirmed" ? C.green : conf.level === "none" ? C.dim : C.amber;
    // a long report goes on two lines at its " · " rather than being cut
    var parts = conf.text.split(" · ");
    G.select_font_face("Arial Bold");
    var wrap = parts.length > 1 && measureText(conf.text, MIN_TEXT_PX) > STATUS_W;
    text(wrap ? parts[0] + " ·" : conf.text, 276, 63, 6.5, cc, "left", null, STATUS_W);
    if (wrap) text(parts.slice(1).join(" · "), 276, 72, 6.5, cc, "left", null, STATUS_W);
    if (transport.warning) text(transport.warning, 276, wrap ? 81 : 73, 6.5, C.amber, "left", null, STATUS_W);
}

function drawDisplay(t) {
    if (shellPass) return;
    var d = state.display;
    var kind = "tempo", str = tempoDisplay(state.tempo);
    if (state.mode === "keys" && t - d.at < DISPLAY_MS) {
        str = d.text;
        kind = "keys";
    } else if (state.mode && state.mode !== "shift") {
        str = modeDisplay(state.mode, displayView());
        kind = {bank: "bank", ptn: "pattern", transp: "transpose", last: "len", keys: "keys"}[state.mode];
    } else if (t - d.at < DISPLAY_MS) {
        str = d.text;
        kind = d.kind;
    }
    sevenSegment(462, 30, 17, 30, str, C.red);
    if (kind === "tempo") hit("tempo", 455, 24, 84, 44);
    text(displayCaption(kind), 497, 76, 6.5, C.dim, "center");
}

function drawEncoders(t) {
    var cell = state.meta.sel >= 0 ? state.cells[state.meta.sel] : null;
    var gate = cell ? cell.gate : state.params.gate, note = cell ? cell.note : state.params.note;
    dome("enc-gate", ENC_X, 46, 14, (gate - MIN_GATE) / (TIE_GATE - MIN_GATE), "SELECT/GATE", gate >= TIE_GATE ? "TIE"
        : gate + "%", t);
    dome("enc-note", ENC_X + ENC_PITCH, 46, 14, note / 127, "BACK/NOTE", noteName(note), t);
}

function drawStepInfo() {
    if (shellPass) return;
    var x = INFO_X;
    text(state.info || "STEP --", x, 30, 7.5, C.white, "left", null, INFO_W);
    var p = state.params;
    text("SLOT " + (p.slot + 1) + " · LEN " + state.meta.length + " · TRANSP " + (p.transpose > 0 ? "+" : "")
        + p.transpose, x, 44, 6.5, C.legend, "left", null, INFO_W);
    // FOLLOW and SEQ are click toggles (their SHIFT keys became the DB-01's own legends)
    var fw = text("FOLLOW " + (p.follow ? "ON" : "OFF"), x, 57, 6.5, p.follow ? C.white : C.legend, "left");
    hit("follow", x - 2, 48, fw + 4, 12);
    var sx = x + fw + 14;
    var sw = text(!p.seq ? "SEQUENCER OFF" : transport.playing ? "SEQUENCER PLAYING" : "SEQUENCER READY", sx, 57, 6.5,
        p.seq && transport.playing ? C.green : C.dim, "left", null, x + INFO_W - sx);
    hit("seq", sx - 2, 48, sw + 4, 12);
}

function keyCenter(k) {
    return KEY_X + k * KEY_PITCH + KEY_PITCH / 2;
}

function drawKeyRow(t) {
    var l = lamps(transport);
    var blink = (Math.floor(t / BLINK_MS) % 2) ? 1 : 0.25;
    roundKey("shift", keyCenter(0), KEYROW_Y, "shift", "", state.mode ? 1 : 0, C.amber, t);
    roundKey("play", keyCenter(1), KEYROW_Y, "play", "", l.play === "red" ? 1 : l.play === "blink" ? blink * 0.8
        : l.play === "pending" ? 0.5 + 0.5 * Math.sin(t / 70) : 0, l.play === "pending" ? C.amber : C.coral, t);
    roundKey("stop", keyCenter(2), KEYROW_Y, "stop", "", l.stop === "red" ? 1 : l.stop === "dim" ? 0.35
        : l.stop === "pending" ? 0.5 + 0.5 * Math.sin(t / 70) : 0, l.stop === "pending" ? C.amber : C.coral, t);
    roundKey("cont", keyCenter(3), KEYROW_Y, "cont", "", 0, C.red, t);
    roundKey("barleft", keyCenter(12), KEYROW_Y, "left", "", 0, C.red, t);
    roundKey("barright", keyCenter(13), KEYROW_Y, "right", "", 0, C.red, t);
    roundKey("octdown", keyCenter(14), KEYROW_Y, "", "-1 OCT", 0, C.red, t);
    roundKey("octup", keyCenter(15), KEYROW_Y, "", "+1 OCT", 0, C.red, t);
    // bar LEDs: the page shown (lit) and the bar playing (blinks, like the DB-01's BAR keys)
    if (shellPass) {
        text("BAR", (keyCenter(12) + keyCenter(13)) / 2, 106, 6.5, C.legend, "center");
        return;
    }
    var playingPage = state.meta.pos >= 0 ? Math.floor((state.meta.first + state.meta.pos) / STEP_KEYS) : -1;
    var pages = Math.ceil(state.meta.length / STEP_KEYS);
    for (var p = 0; p < PAGES; p++) {
        var x = keyCenter(5) + p * 22;   // clear of the SELECT/GATE encoder's value
        var on = p === state.meta.page ? 1 : p === playingPage && transport.playing ? blink : p < pages ? 0.15 : 0;
        led(x, 86, LED_R, C.red, on);
        text(String(p + 1), x, 99, 6.5, p < pages ? C.legend : C.faint, "center");
        hit("bar", x - 9, 80, 18, 20, p);
    }
}

// The trigger itself: beat keys (1, 5, 9, 13) solid white, the rest black with a thin white outline.
function drawTrigger(bx, by, beat) {
    setc(beat ? C.white : C.black);
    roundRect(bx, by, BEZEL, BEZEL, 2);
    G.fill();
    setc(beat ? [0, 0, 0, 0.35] : C.white);
    roundRect(bx + 0.4, by + 0.4, BEZEL - 0.8, BEZEL - 0.8, 2);
    G.set_line_width(0.8);
    G.stroke();
}

/** How lit step key k is, like the DB-01: active steps half-dimmed, the playhead fully lit. */
function stepHeat(k) {
    var cell = state.cells[k];
    var playing = k === state.meta.pos && transport.playing;
    return playing ? (cell.on ? 1 : 0.55) : cell.on && state.meta.first + k < state.meta.length ? 0.42 : 0;
}

/**
 * Under a step key: its note name and, dimmed, the DB-01's SHIFT legend (cut to fit). On the SHIFT layer the note
 * names give way to the legends, two-word ones on two lines, so none has to be cut there.
 */
function drawKeyLegend(k, cx, y, lit) {
    var legend = SHIFT_KEYS[k].label;
    if (state.mode !== "shift") {
        text(noteName(state.cells[k].note), cx, y + 9, 7, lit ? C.white : C.dim, "center");
        text(legend, cx, y + 18.5, 6.5, C.dim, "center", null, KEY_PITCH - 3);
        return;
    }
    var colour = SHIFT_KEYS[k].kind === "none" ? C.faint : C.amber;
    var words = legend.split(" ");
    if (words.length > 1) text(words[0], cx, y + 9, 6.5, colour, "center", null, KEY_PITCH - 3);
    text(words.slice(words.length > 1 ? 1 : 0).join(" "), cx, y + 18.5, 6.5, colour, "center", null, KEY_PITCH - 3);
}

function drawStepKeys(t) {
    var g = G;
    var lights = state.mode ? modeLights(state.mode, displayView()) : null;
    for (var k = 0; k < STEP_KEYS; k++) {
        var cx = keyCenter(k), bx = cx - BEZEL / 2, by = KEY_Y + 6;
        var cell = state.cells[k];
        var abs = state.meta.first + k;
        var inLen = abs < state.meta.length;
        var press = pressed("key" + k, t) ? 1 : 0;
        var heat = lights ? lights[k] : stepHeat(k);
        // what is on or playing is shown by the cap and glow on top of the (static) trigger, never by the trigger
        var beat = k % BEAT_KEYS === 0;
        if (shellPass) {
            drawTrigger(bx, by, beat);
            continue;
        }
        if (heat > 0) glow(cx, by + BEZEL / 2, 22, C.coralGlow, heat * 0.8);
        var r = CAP_R - press * 0.6;
        var hot = mix(C.coral, C.white, 0.55);
        radial(cx - 3, by + BEZEL / 2 - 4 + press, 0.5, r * 1.5, [[0, heat > 0 ? mix(C.capOff, hot, heat) : [0.80, 0.80, 0.82, 1]],
            [0.6, heat > 0 ? mix(C.capOff, C.coral, heat) : C.capOff], [1, heat > 0 ? mix(C.capOffEdge, [0.62, 0.12, 0.08, 1], heat)
            : C.capOffEdge]]);
        circle(cx, by + BEZEL / 2 + press, r);
        g.fill();
        if (!inLen && !state.mode) {
            setc([0, 0, 0, 0.5]);
            roundRect(bx, by, BEZEL, BEZEL, 2);
            g.fill();
        }
        text(String(abs + 1), bx + 1.5, by + 8.5, 6.5, beat ? [0.3, 0.3, 0.32, 1] : C.legend, "left");
        // gate bar along the bezel's bottom edge; TIE = full width plus a link to the next key
        setc(cell.on ? [0.85, 0.12, 0.08, 1] : [0.35, 0.35, 0.37, 1]);
        g.rectangle(bx + 3, by + BEZEL - 3.5, (BEZEL - 6) * Math.min(cell.gate, TIE_GATE) / TIE_GATE, 1.6);
        g.fill();
        if (cell.gate >= TIE_GATE && cell.on) {
            setc(C.amber);
            g.set_line_width(1.2);
            g.move_to(bx + BEZEL - 2, by + BEZEL - 2.6);
            g.line_to(bx + KEY_PITCH + 2, by + BEZEL - 2.6);
            g.stroke();
        }
        drawKeyLegend(k, cx, by + BEZEL, cell.on && inLen);
        hit("key", bx, by, BEZEL, BEZEL, k);
    }
}

function drawRight(t) {
    var p = state.params;
    roundKey("sendpc", 1002, 37, "", "SEND", 0, C.red, t);
    roundKey("autopc", 1036, 37, "", "AUTO", p.autopc ? 1 : 0, C.amber, t);
    roundKey("panic", 1070, 37, "", "PANIC", 0, C.red, t);
    dome("mod", 954, 104, 16, p.mod / 127, "MOD", "CC1+33 · " + modText(p.mod), t);
    dome("bend", 1014, 104, 16, (p.bend + 8192) / 16383, "BEND", "PITCH BEND", t);
    if (shellPass) {
        text("DB-01 PATTERN", 926, 22, 7.5, C.legend, "left");
        return;
    }
    sevenSegment(934, 36, 10, 18, patternDisplay(p.bank, p.ptn), C.red);
    hit("ptnseg", 926, 26, 66, 34);
    drawBankButtons(t);
}

/** The mod value as the knob's caption: whole steps as is, a 14-bit in-between value with one decimal. */
function modText(v) {
    return v === Math.round(v) ? String(v) : v.toFixed(1);
}

// Bank A–H as buttons under the pattern display; the current bank is lit.
function drawBankButtons(t) {
    for (var b = 0; b < BANKS; b++) {
        rectKey("bankbtn", BANK_X + b * BANK_PITCH, BANK_Y, BANK_W, BANK_H, BANK_NAMES[b], b === state.params.bank,
            C.red, t, b);
    }
}

/** A small square-cornered key with its label inside: lit = filled in `color` with a glow. */
function rectKey(id, x, y, w, h, label, lit, color, t, arg) {
    if (shellPass) return;
    var press = pressed(arg === undefined ? id : id + arg, t) ? 1 : 0;
    if (lit) glow(x + w / 2, y + h / 2, 12, color, 0.5);
    setc(lit ? color : press ? C.grey : C.faint);
    roundRect(x, y, w, h, 2);
    G.fill();
    text(label, x + w / 2, y + h / 2 + 3, 6.5, lit ? C.white : C.legend, "center", null, w - 4);
    hit(id, x, y, w, h, arg);
}

// The shared SYNC/transport strip (same place, order and colours on every Avocado device): RUN lamp, Live's BPM,
// SYNC BPM (the tempo readout sets Live's tempo), SYNC RUN (the device's sequencer and transport keys follow Live),
// RESYNC (resend the DB-01 pattern and restart the unit on the next bar, now if Live is stopped), bar.beat and the
// DB-01's own state word: filled = the unit confirmed it, hollow = assumed (it didn't report).
function drawStrip(t) {
    var x = STRIP_X, w = STRIP_W, p = state.params;
    if (shellPass) {
        text("BPM", x + w, 29, 6.5, C.dim, "right");
        text("BAR.BEAT", x, 114, 6.5, C.dim, "left");
        return;
    }
    var l = lamps(transport);
    var lamp = l.play === "pending" ? 0.5 + 0.5 * Math.sin(t / 70) : l.play === "red" ? 1
        : l.play === "blink" ? (Math.floor(t / BLINK_MS) % 2 ? 0.8 : 0.2) : 0;
    led(x + 6, 21, 5, l.play === "pending" ? C.amber : l.play === "blink" ? C.ember : C.red, lamp);
    text(state.tempo > 0 ? state.tempo.toFixed(2) : "---", x + 16, 29, 18, C.white, "left", "Menlo Bold", w - 36);
    var half = (w - 4) / 2;
    rectKey("tlink", x, 38, half, SYNC_H, "SYNC BPM", p.tlink, C.green, t);
    rectKey("seq", x + half + 4, 38, half, SYNC_H, "SYNC RUN", p.seq, C.green, t);
    rectKey("realign", x, 60, w - PERF_W - 4, SYNC_H, state.realignAt !== null ? "NEXT BAR" : "RESYNC",
        state.realignAt !== null, C.amber, t);
    rectKey("perf", x + w - PERF_W, 60, PERF_W, SYNC_H, "PERF", false, C.amber, t);
    rectKey("nlink", x, 82, w, LINK_H, "NOTE LINK", p.nlink, C.green, t);
    text(songPosition(), x + w, 115, 16, transport.playing ? C.red : C.legend, "right", "Menlo Bold");
    drawUnitState(unitState(transport, t), x, 124, w, 22);
}

/** The DB-01's state word as a pill in the shared colour language; hollow when only assumed. */
function drawUnitState(u, x, y, w, h) {
    var g = G, colour = PERF_STYLE[u.tone];
    roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 4);
    if (u.hollow) {
        setc(colour);
        g.set_line_width(1.5);
        g.stroke();
    } else {
        setc(colour);
        g.fill();
    }
    text(u.word, x + w / 2, y + h / 2 + 4.5, 10, u.hollow ? colour : C.black, "center", null, w - 8);
    text(u.caption, x + w / 2, y + h + 14, 6.5, C.dim, "center", null, w);
}

/** The Resync Live parameter (Push, Macro, automation): same as clicking RESYNC. */
function resynckey() {
    startRealign();
    invalidate();
}

// ================================================================== PERF window

/** Everything the PERF window shows, as message fields (perf.js). */
function perfSnapshot(t) {
    var u = unitState(transport, t), run = liveRun(), heats = [];
    for (var k = 0; k < STEP_KEYS; k++) heats.push(Math.round(stepHeat(k) * 100) / 100);
    return {
        bpm: [state.tempo > 0 ? state.tempo.toFixed(2) : "---"],
        pattern: [patternDisplay(state.params.bank, state.params.ptn)],
        slot: [state.params.slot + 1],
        barbeat: [songPosition()],
        run: [run.tone, run.word],
        unit: [u.tone, u.hollow ? 1 : 0, u.word, u.caption],
        steps: heats,
        page: [state.meta.page + 1, Math.ceil(state.meta.length / STEP_KEYS)],
        link: [linkStatus(state.link, t).reason]
    };
}

/** Sends the PERF window the fields that changed since the last call. */
function sendPerf() {
    var snap = perfSnapshot(now());
    for (var field in snap) {
        var key = snap[field].join(" ");
        if (lastPerf[field] === key) continue;
        lastPerf[field] = key;
        outlet(1, [field].concat(snap[field]));
    }
}

/** RESYNC: the unit restarts on Live's next bar line while playing, or is reset at once while stopped. */
function startRealign() {
    if (!song) return;
    if (!transport.playing) { toNode("realign", 0); return; }
    var beat = Number(song.get("current_song_time")[0]);
    var barBeats = Number(song.get("signature_numerator")[0]) * 4 / Number(song.get("signature_denominator")[0]);
    state.realignAt = (Math.floor(beat / barBeats) + 1) * barBeats;
}

function checkRealign(beat) {
    if (state.realignAt === null) return;
    if (!transport.playing) state.realignAt = null;
    else if (beat >= state.realignAt) { toNode("realign", 1); state.realignAt = null; }
}

function displayView() {
    var p = state.params;
    return {kbBase: state.kbBase, held: state.held,page: state.meta.page, bank: p.bank, ptn: p.ptn, slot: p.slot, transpose: p.transpose, seq: p.seq,
        follow: p.follow, autopc: p.autopc, length: state.meta.length};
}

function paint() {
    var g = mgraphics;
    var t = now();
    var size = g.size;
    var scale = Math.min(size[0] / VW, size[1] / VH);
    if (scale !== geom.scale) hitsDirty = true;   // resized
    geom = {scale: scale, ox: (size[0] - VW * scale) / 2, oy: (size[1] - VH * scale) / 2};
    var density = SHELL_DENSITY * Math.max(1, scale);
    if (!shell.image || shell.density !== density) buildShell(density);
    collecting = hitsDirty;
    if (collecting) hits = [];
    g.save();
    g.translate(geom.ox, geom.oy);
    g.scale(scale, scale);
    blitShell();
    drawSections(t);
    drawLink(linkStatus(state.link, t));
    g.restore();
    collecting = false;
    hitsDirty = false;
}

/** Every section, once per layer: the shell pass draws only what never changes, the live pass everything else. */
function drawSections(t) {
    drawShell();
    drawIdentity(t);
    drawLegends(t);
    drawTransportText(t);
    drawDisplay(t);
    drawEncoders(t);
    drawStepInfo();
    drawKeyRow(t);
    drawStepKeys(t);
    drawRight(t);
    drawStrip(t);
}

/**
 * Draws the static layer once into an offscreen image, `density` pixels per panel unit (2x and up, so it stays sharp
 * on Retina, where a 1x cached image would blur).
 */
function buildShell(density) {
    var mg = new MGraphics(Math.ceil(VW * density), Math.ceil(VH * density));
    mg.relative_coords = 0;
    mg.autofill = 0;
    mg.scale(density, density);
    G = mg;
    shellPass = true;
    try {
        drawSections(now());
    } finally {
        G = mgraphics;
        shellPass = false;
    }
    shell = {image: new Image(mg), density: density};
}

function blitShell() {
    var g = mgraphics;
    var size = shell.image.size;
    g.save();
    g.scale(1 / shell.density, 1 / shell.density);
    g.rectangle(0, 0, size[0], size[1]);
    g.set_source(g.pattern_create_for_surface(shell.image));
    g.fill();
    g.restore();
}

/** Not connected: grey wash over the whole face (controls stay live) and a small cause label on the wordmark. */
function drawLink(status) {
    if (status.connected) return;
    var g = G;
    setc(C.grey, LINK_DIM);
    g.rectangle(0, 0, VW, VH);
    g.fill();
    var label = "NOT CONNECTED  ·  " + status.reason;
    setc(C.black, 0.85);
    roundRect(LINK_X - LINK_W / 2, LINK_Y, LINK_W, LINK_H, LINK_H / 2);
    g.fill();
    text(label, LINK_X, LINK_Y + LINK_H / 2 + 4, 10, C.amber, "center", undefined, LINK_W - 12);
}

// ================================================================== input

function findHit(x, y) {
    var vx = (x - geom.ox) / geom.scale, vy = (y - geom.oy) / geom.scale;
    for (var i = hits.length - 1; i >= 0; i--) {
        var h = hits[i];
        if (vx >= h.x && vx <= h.x + h.w && vy >= h.y && vy <= h.y + h.h) return h;
    }
    return null;
}

function transportPress(id) {
    if (!song) return;
    var s = transportState(transport);
    if (id === "play") {
        // like the DB-01's PLAY: running -> pause on the current step, paused -> resume
        var cmd = s === "playing" ? "stop" : s === "paused" ? "continue" : "start";
        commandTransport(transport, cmd, now());
        song.call(cmd === "stop" ? "stop_playing" : cmd === "continue" ? "continue_playing" : "start_playing");
    } else if (id === "stop") {
        if (s === "playing") {
            commandTransport(transport, "stop", now());
            song.call("stop_playing");
        } else {
            song.set("current_song_time", 0);   // like the DB-01's STOP: back to the first step
        }
    } else if (id === "cont" && s !== "playing") {
        commandTransport(transport, "continue", now());
        song.call("continue_playing");
    }
}

function pressStepKey(k) {
    var action = stepKeyAction(state.mode, k, displayView());
    if (action.mode) {
        state.mode = action.mode;
        return;
    }
    if (action.param) send(action.param, action.value);
    if (action.node) toNode.apply(null, action.node);
    state.mode = "";
}

// An empty step turns on at the press, so letting go can never take it away again. A lit step is selected by its
// first click (the encoders then edit it) and removed by a click once it is already selected. Dragging only edits.
// The step's note sounds on the DB-01 from press to release, following a note drag.
function pressKey(k, y, gateMode) {
    var cell = state.cells[k];
    var added = !cell.on;
    if (added) toNode("toggle", k);
    toNode("hold", k);
    drag = {id: "key", k: k, y: y, note: cell.note, gate: cell.gate, gateMode: gateMode, moved: false, last: null,
        added: added, wasSelected: state.meta.sel === k};
}

function releaseKey(d) {
    if (d.added || !d.wasSelected) return;
    toNode("toggle", d.k);
}

function onclick(x, y, button, cmd, shift, capslock, option, ctrl) {
    var h = findHit(x, y);
    drag = null;
    if (!h) return;
    var t = now();
    if (shift && h.id === "key" && !state.mode) state.mode = "shift";   // a click can beat the next modifier poll
    state.pressAt[h.id === "key" || h.id === "bankbtn" ? h.id + h.arg : h.id] = t;
    if (h.id === "key" && state.mode === "keys") {
        if (h.arg <= OCTAVE) { drag = {id: "piano", note: state.kbBase + h.arg}; playKey(drag.note, true); }
    } else if (h.id === "key") {
        if (state.mode) pressStepKey(h.arg);
        else if (option) toNode("select", h.arg);
        else pressKey(h.arg, y, !!cmd);
    } else if (h.id === "play" || h.id === "stop" || h.id === "cont") {
        transportPress(h.id);
    } else if (h.id === "shift") {
        if (state.mode === "keys") setKeyboardMode(false);
        else state.mode = state.mode ? "" : "shift";
    } else if ((h.id === "barleft" || h.id === "barright") && state.mode === "shift") {
        toNode(h.id === "barleft" ? "left" : "right");   // SHIFT + BAR = rotate the pattern
    } else if (h.id === "barleft" || h.id === "barright") {
        send("page", clamp(state.params.page + (h.id === "barleft" ? -1 : 1), 0, PAGES - 1));
    } else if ((h.id === "octdown" || h.id === "octup") && state.mode === "keys") {
        shiftKeyboard(h.id === "octup" ? OCTAVE : -OCTAVE);
    } else if ((h.id === "octdown" || h.id === "octup") && state.mode === "transp") {
        send("transpose", clamp(state.params.transpose + (h.id === "octup" ? OCTAVE : -OCTAVE), -TRANSPOSE_RANGE,
            TRANSPOSE_RANGE));
    } else if ((h.id === "octdown" || h.id === "octup") && state.mode === "shift") {
        send("slot", clamp(state.params.slot + (h.id === "octup" ? 1 : -1), 0, SLOTS - 1));   // SHIFT + OCT = slot
    } else if (h.id === "tlink") {
        send("tlink", state.params.tlink ? 0 : 1);
    } else if (h.id === "realign") {
        startRealign();
    } else if (h.id === "perf") {
        outlet(1, "open");
    } else if (h.id === "bankbtn") {
        send("bank", h.arg);
    } else if (h.id === "seq" || h.id === "follow" || h.id === "nlink") {
        send(h.id, state.params[h.id] ? 0 : 1);
    } else if (h.id === "bar") {
        send("page", h.arg);
    } else if (h.id === "octdown" || h.id === "octup" || h.id === "sendpc" || h.id === "panic" || h.id === "route") {
        toNode(h.id);
    } else if (h.id === "autopc") {
        send("autopc", state.params.autopc ? 0 : 1);
    } else if (h.id === "chdown" || h.id === "chup") {
        send("chan", clamp(state.params.chan + (h.id === "chup" ? 1 : -1), 1, 16));
    } else if (ENCODERS[h.id]) {
        drag = {id: h.id, y: y, start: encoderValue(h.id)};
    }
    invalidate();
}
onclick.local = 1;

var ENCODERS = {
    "enc-gate": {param: "gate", lo: MIN_GATE, hi: TIE_GATE, step: 1},
    "enc-note": {param: "note", lo: 0, hi: 127, step: 1},
    mod: {param: "mod", lo: 0, hi: 127, step: 1},
    bend: {param: "bend", lo: -8192, hi: 8191, step: 128},
    tempo: {lo: MIN_TEMPO, hi: MAX_TEMPO, step: 1, set: setTempo}
};

function encoderValue(id) {
    var e = ENCODERS[id];
    if (id === "tempo") return Math.round(state.tempo);
    var cell = state.meta.sel >= 0 ? state.cells[state.meta.sel] : null;
    if (id === "enc-gate" && cell) return cell.gate;
    if (id === "enc-note" && cell) return cell.note;
    return state.params[e.param];
}

function setEncoder(id, value) {
    var e = ENCODERS[id];
    var v = clamp(Math.round(value), e.lo, e.hi);
    if (e.set) e.set(v);
    else send(e.param, v);
}

function ondrag(x, y, button, cmd, shift, capslock, option, ctrl) {
    if (!drag) return;
    if (drag.id === "piano") {
        if (!button) { playKey(drag.note, false); drag = null; }
        return;
    }
    if (drag.id !== "key") {
        if (!button) {
            if (drag.id === "bend") send("bend", 0);   // bend springs back like a wheel
            drag = null;
            return;
        }
        var e = ENCODERS[drag.id];
        setEncoder(drag.id, drag.start + Math.round((drag.y - y) / (ENCODER_DRAG_PX * geom.scale)) * e.step);
        return;
    }
    if (!button) {
        toNode("unhold");
        if (!drag.moved) releaseKey(drag);
        drag = null;
        return;
    }
    var dy = (drag.y - y) / geom.scale;
    if (!drag.moved && Math.abs(dy) < DRAG_START_PX) return;
    drag.moved = true;
    var value = drag.gateMode ? clamp(drag.gate + Math.round(dy), MIN_GATE, TIE_GATE)
        : clamp(drag.note + Math.round(dy / PX_PER_SEMITONE), 0, 127);
    if (value === drag.last) return;
    drag.last = value;
    toNode(drag.gateMode ? "draggate" : "dragnote", drag.k, value);
    show(drag.gateMode ? "gate" : "note", drag.gateMode ? gateDisplay(value) : noteDisplay(value));
}
ondrag.local = 1;

function onwheel(x, y, wheelX, wheelY, cmd, shift, capslock, option, ctrl) {
    var h = findHit(x, y);
    if (!h || wheelY === 0) return;
    var dir = wheelY > 0 ? 1 : -1;
    if (h.id === "ptnseg") {
        send("ptn", clamp(state.params.ptn + dir, 0, PATTERNS_PER_BANK - 1));
    } else if (ENCODERS[h.id]) {
        setEncoder(h.id, encoderValue(h.id) + dir * ENCODERS[h.id].step * (shift ? 10 : 1));
    } else if (h.id === "key" && !state.mode) {
        var cell = state.cells[h.arg];
        if (cmd) toNode("draggate", h.arg, clamp(cell.gate + dir * 5, MIN_GATE, TIE_GATE));
        else toNode("dragnote", h.arg, clamp(cell.note + dir, 0, 127));
    }
    invalidate();
}
onwheel.local = 1;

function onresize() {
    invalidate();
}
onresize.local = 1;
