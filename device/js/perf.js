// perf.js — the PERF window (jsui in the device's floating "perf" subpatcher): big BPM, pattern, bar.beat, transport
// and the DB-01's state, and 16 step LEDs, readable from across the room. build_device.py prepends model.js (for
// PERF_STYLE, the shared colour language).
// In:  "<field> <values…>" from the panel (perfSnapshot in panel.js): only fields that changed are sent. The panel
//      sends them whether or not this window is open, so it is current the moment it opens.
// The window is a subpatcher of the device: it closes with the device (reload, delete) and PERF opens it again.
autowatch = 0;
inlets = 1;
outlets = 0;
mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

var PW = 640;               // design size; the drawing scales to the window, keeping its proportions
var PH = 320;
var FIT_MS = 500;           // how often the box is fitted to its window (resizing a window sends nothing to a jsui)
var STEP_LEDS = 16;

var P = {
    bg: [0.04, 0.04, 0.045, 1], text: [0.95, 0.95, 0.96, 1], dim: [0.47, 0.47, 0.5, 1],
    ledOff: [0.16, 0.16, 0.17, 1], ink: [0.02, 0.02, 0.025, 1]
};

var perf = {
    bpm: "---", pattern: "---", slot: "1", barbeat: "1.1", run: ["off", "STOPPED"],
    unit: ["off", 1, "WAITING", "NO REPLY"], steps: [], page: [1, 1], link: ""
};
for (var s0 = 0; s0 < STEP_LEDS; s0++) perf.steps.push(0);

function anything() {
    var a = arrayfromargs(arguments);
    var field = messagename;
    if (!(field in perf)) return;
    if (field === "unit") perf.unit = [a[0], a[1], a[2], a.slice(3).join(" ")];
    else if (field === "run") perf.run = [a[0], a.slice(1).join(" ")];
    else if (field === "steps" || field === "page") perf[field] = a;
    else perf[field] = a.join(" ");
    mgraphics.redraw();
}

// ------------------------------------------------------------------ fit the box to the window
var fitTask = new Task(fitToWindow, this);
fitTask.interval = FIT_MS;
fitTask.repeat();

/** Resizes this jsui to fill its window; the patcher has no "fill window" setting of its own. */
function fitToWindow() {
    try {
        var wind = this.patcher && this.patcher.wind;
        if (!wind || !wind.visible) return;
        var size = wind.size;
        var r = this.box.rect;
        if (r[2] - r[0] === size[0] && r[3] - r[1] === size[1]) return;
        this.box.rect = [0, 0, size[0], size[1]];
        this.box.message("presentation_rect", 0, 0, size[0], size[1]);
    } catch (e) {
        // no window yet (or outside Max): nothing to fit
    }
}

// ------------------------------------------------------------------ drawing
function colour(c, alpha) {
    mgraphics.set_source_rgba(c[0], c[1], c[2], (c[3] === undefined ? 1 : c[3]) * (alpha === undefined ? 1 : alpha));
}

function label(str, x, y, size, c, align, font) {
    var g = mgraphics;
    g.select_font_face(font || "Arial Bold");
    g.set_font_size(Math.max(MIN_TEXT_PX, size));
    var w = g.text_measure(str)[0];
    colour(c);
    g.move_to(align === "center" ? x - w / 2 : align === "right" ? x - w : x, y);
    g.show_text(str);
}

function tone(name) {
    return PERF_STYLE[name] || PERF_STYLE.off;
}

function paint() {
    var g = mgraphics;
    var size = g.size;
    var k = Math.min(size[0] / PW, size[1] / PH);
    colour(P.bg);
    g.rectangle(0, 0, size[0], size[1]);
    g.fill();
    g.save();
    g.translate((size[0] - PW * k) / 2, (size[1] - PH * k) / 2);
    g.scale(k, k);
    drawTransport();
    drawReadouts();
    drawSteps();
    if (perf.link) label("NOT CONNECTED · " + perf.link, PW / 2, PH - 8, 14, PERF_STYLE.pending, "center");
    g.restore();
}

function drawTransport() {
    var g = mgraphics, run = tone(perf.run[0]);
    g.ellipse(20, 18, 24, 24);
    colour(perf.run[0] === "off" ? P.ledOff : run);
    g.fill();
    label(perf.run[1], 56, 40, 26, perf.run[0] === "off" ? P.text : run, "left");
    // the DB-01's own state: filled = it confirmed, hollow = assumed
    var u = perf.unit, c = tone(u[0]);
    g.rectangle_rounded(400, 14, 220, 32, 10, 10);
    colour(c);
    if (Number(u[1])) {
        g.set_line_width(2);
        g.stroke();
    } else {
        g.fill();
    }
    label("DB-01 " + u[2], 510, 37, 18, Number(u[1]) ? c : P.ink, "center");
    label(u[3], 510, 62, 12, P.dim, "center");
}

function drawReadouts() {
    label("BPM", 20, 96, 14, P.dim, "left");
    label(perf.bpm, 20, 150, 48, P.text, "left", "Menlo Bold");
    label("PATTERN", 250, 96, 14, P.dim, "left");
    label(perf.pattern, 250, 150, 48, PERF_STYLE.playing, "left", "Menlo Bold");
    label("SLOT " + perf.slot, 250, 172, 14, P.dim, "left");
    label("BAR.BEAT", 620, 96, 14, P.dim, "right");
    label(perf.barbeat, 620, 150, 40, perf.run[0] === "playing" ? PERF_STYLE.playing : P.text, "right", "Menlo Bold");
}

function drawSteps() {
    var g = mgraphics, pitch = (PW - 40) / STEP_LEDS;
    label("BAR " + perf.page[0] + " / " + perf.page[1], 20, 208, 14, P.dim, "left");
    for (var i = 0; i < STEP_LEDS; i++) {
        var cx = 20 + pitch * (i + 0.5), heat = Number(perf.steps[i]) || 0;
        g.ellipse(cx - 14, 236, 28, 28);
        colour(heat > 0 ? PERF_STYLE.playing : P.ledOff, heat > 0 ? 0.25 + 0.75 * heat : 1);
        g.fill();
        label(String(i + 1), cx, 284, 12, i % 4 === 0 ? P.text : P.dim, "center");
    }
}
