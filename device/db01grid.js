// db01grid.js — the 16-step strip of the DB-01 device (Max "jsui", ES5, mgraphics). Draws one page of the device
// pattern; edits go out as messages to node: toggle k | select k | dragnote k note | draggate k gate (k = 0..15).
//   click = toggle step   vertical drag = note (4 px per semitone)   shift+drag = gate   option+click = select only
inlets = 1; outlets = 1;
mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

var CELLS = 16, TIE = 100, PX_PER_SEMITONE = 4, DRAG_START_PX = 3;
var NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
var BG = [0.055, 0.055, 0.06, 1], CAP = [0.17, 0.17, 0.18, 1], CAP_EDGE = [0.27, 0.27, 0.28, 1];
var LED = [0.98, 0.22, 0.16, 1], LED_DIM = [0.42, 0.11, 0.09, 1], WHITE = [0.95, 0.95, 0.95, 1], GREY = [0.5, 0.5, 0.52, 1];

var cells = [];
for (var c = 0; c < CELLS; c++) cells.push({ on: 0, note: 48, gate: 50 });
var meta = { page: 0, length: 16, sel: -1, pos: -1, first: 0 };
var drag = null;

function noteName(n) { return NAMES[n % 12] + (Math.floor(n / 12) - 2); }

function steps() {
    var a = arrayfromargs(arguments);
    for (var k = 0; k < CELLS && k * 3 + 2 < a.length; k++) cells[k] = { on: a[k * 3], note: a[k * 3 + 1], gate: a[k * 3 + 2] };
    mgraphics.redraw();
}

function view(page, length, sel, pos, first) {
    meta = { page: page, length: length, sel: sel, pos: pos, first: first };
    mgraphics.redraw();
}

// mgraphics.size follows the presentation size, which is what the user sees in Live.
function geometry() {
    var w = mgraphics.size[0], h = mgraphics.size[1];
    return { w: w, h: h, cw: w / CELLS };
}

function paint() {
    var g = geometry(), m = mgraphics;
    m.set_source_rgba(BG); m.rectangle(0, 0, g.w, g.h); m.fill();
    m.select_font_face("Arial Bold");
    for (var k = 0; k < CELLS; k++) drawCell(m, g, k);
}

function drawCell(m, g, k) {
    var s = cells[k], x = k * g.cw + 3, w = g.cw - 6, inLen = meta.first + k < meta.length;
    var capY = 14, capH = g.h - 30;
    m.set_font_size(8); m.set_source_rgba(k % 4 === 0 ? WHITE : GREY);
    m.move_to(x + 1, 10); m.show_text(String(meta.first + k + 1));
    m.set_source_rgba(s.on ? (inLen ? LED : LED_DIM) : CAP);
    m.rectangle_rounded(x, capY, w, capH, 5, 5); m.fill();
    m.set_source_rgba(k === meta.sel ? WHITE : CAP_EDGE); m.set_line_width(k === meta.sel ? 2 : 1);
    m.rectangle_rounded(x, capY, w, capH, 5, 5); m.stroke();
    if (!inLen) { m.set_source_rgba(0, 0, 0, 0.55); m.rectangle_rounded(x, capY, w, capH, 5, 5); m.fill(); }
    m.set_font_size(10); m.set_source_rgba(s.on ? WHITE : GREY);
    m.move_to(x + 4, capY + capH / 2 + 4); m.show_text(noteName(s.note));
    var barW = (w - 8) * Math.min(s.gate, TIE) / TIE;
    m.set_source_rgba(s.on ? WHITE : GREY); m.rectangle(x + 4, capY + capH - 7, barW, 3); m.fill();
    if (s.gate >= TIE) { m.set_font_size(7); m.move_to(x + w - 18, capY + 10); m.show_text("TIE"); }
    if (k === meta.pos) { m.set_source_rgba(WHITE); m.rectangle(x, g.h - 6, w, 4); m.fill(); }
}

function cellAt(x) { return Math.max(0, Math.min(CELLS - 1, Math.floor(x / geometry().cw))); }

function onclick(x, y, but, cmd, shift, capslock, option) {
    var k = cellAt(x);
    if (option) { outlet(0, "select", k); drag = null; return; }
    drag = { k: k, y: y, note: cells[k].note, gate: cells[k].gate, gateMode: !!shift, moved: false, last: null };
}

function ondrag(x, y, but) {
    if (!drag) return;
    if (!but) {
        if (!drag.moved) outlet(0, "toggle", drag.k);
        drag = null;
        return;
    }
    var dy = drag.y - y;
    if (!drag.moved && Math.abs(dy) < DRAG_START_PX) return;
    drag.moved = true;
    var value = drag.gateMode ? Math.max(5, Math.min(TIE, drag.gate + Math.round(dy)))
        : Math.max(0, Math.min(127, drag.note + Math.round(dy / PX_PER_SEMITONE)));
    if (value === drag.last) return;
    drag.last = value;
    outlet(0, drag.gateMode ? "draggate" : "dragnote", drag.k, value);
}

function onresize() { mgraphics.redraw(); }
