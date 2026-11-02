// max_stubs.js — just enough of Max's [js]/[jsui] world to run the generated scripts in node: outlet capture, Task,
// LiveAPI (scriptable), and an mgraphics that records drawing as SVG so the panel can be checked and looked at.
"use strict";
const fs = require("fs");
const vm = require("vm");

function rgba(c) {
    return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3].toFixed(3)})`;
}

let surfaces = 0;   // unique gradient ids across the jsui and its offscreen images

class SvgGraphics {
    constructor(w, h) {
        this.prefix = `s${surfaces++}`;
        this.size = [w, h];
        this.out = [];
        this.defs = [];
        this.path = "";
        this.source = "black";
        this.lineWidth = 1;
        this.font = "Arial";
        this.fontSize = 10;
        this.stack = [];
        this.transform = "";
        this.calls = 0;
    }
    init() {}
    redraw() { this.redraws = (this.redraws || 0) + 1; }
    save() { this.stack.push(this.transform); }
    restore() { this.transform = this.stack.pop() || ""; }
    translate(x, y) { this.transform += ` translate(${x} ${y})`; }
    scale(x, y) { this.transform += ` scale(${x} ${y})`; }
    set_source_rgba(r, g, b, a) { this.check([r, g, b, a]); this.source = rgba([r, g, b, a]); this.surface = null; }
    set_source(p) { if (p.surface) { this.surface = p.surface; return; } this.surface = null; this.source = `url(#${p.id})`; }
    pattern_create_for_surface(image) { return {surface: image}; }
    set_line_width(w) { this.lineWidth = w; }
    set_line_cap() {}
    set_line_join(j) { this.lineJoin = j; }
    select_font_face(f) { this.font = f; }
    set_font_size(s) { this.fontSize = s; }
    text_measure(s) { return [String(s).length * this.fontSize * (this.font.indexOf("Menlo") >= 0 ? 0.6 : 0.56), this.fontSize]; }
    move_to(x, y) { this.num(x, y); this.path += `M${x} ${y} `; this.cursor = [x, y]; }
    line_to(x, y) { this.num(x, y); this.path += `L${x} ${y} `; }
    close_path() { this.path += "Z "; }
    rectangle(x, y, w, h) { this.num(x, y, w, h); this.path += `M${x} ${y} h${w} v${h} h${-w} Z `; }
    rectangle_rounded(x, y, w, h, ow, oh) {
        this.num(x, y, w, h, ow, oh);
        const r = Math.min(ow / 2, w / 2, h / 2);
        this.path += `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ` +
            `${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z `;
    }
    ellipse(x, y, w, h) {
        this.num(x, y, w, h);
        const rx = w / 2, ry = h / 2, cx = x + rx, cy = y + ry;
        this.path += `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z `;
    }
    pattern_create_linear(x1, y1, x2, y2) { return this.gradient(`<linearGradient gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`, "linearGradient"); }
    pattern_create_radial(cx, cy, r0, cx1, cy1, r1) { return this.gradient(`<radialGradient gradientUnits="userSpaceOnUse" cx="${cx1}" cy="${cy1}" r="${r1}" fx="${cx}" fy="${cy}"`, "radialGradient"); }
    gradient(open, tag) {
        const id = `${this.prefix}g${this.defs.length}`;
        const stops = [];
        const self = this;
        const def = {id, stops};
        this.defs.push(() => `${open} id="${id}">${stops.join("")}</${tag}>`);
        def.add_color_stop_rgba = (o, r, g, b, a) => { self.check([r, g, b, a]); stops.push(`<stop offset="${o}" stop-color="${rgba([r, g, b, a])}"/>`); };
        return def;
    }
    emit(attrs) {
        this.calls++;
        this.out.push(`<path d="${this.path}" transform="${this.transform}" ${attrs}/>`);
    }
    fill() {
        if (this.surface) {   // an offscreen Image as the source: its recorded drawing, under the current transform
            this.calls++;
            this.defs.push(...this.surface.defs);
            this.out.push(`<g transform="${this.transform}">${this.surface.out.join("\n")}</g>`);
            this.texts.push(...this.surface.texts);
        } else {
            this.emit(`fill="${this.source}"`);
        }
        this.path = "";
    }
    fill_preserve() { this.emit(`fill="${this.source}"`); }
    stroke() { this.emit(`fill="none" stroke="${this.source}" stroke-width="${this.lineWidth}" stroke-linejoin="${this.lineJoin || "miter"}"`); this.path = ""; }
    show_text(s) {
        this.calls++;
        const esc = String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
        const bold = /Bold/.test(this.font) ? "bold" : "normal";
        const fam = /Menlo/.test(this.font) ? "Menlo, monospace" : "Arial, Helvetica, sans-serif";
        this.texts.push(String(s));
        this.out.push(`<text x="${this.cursor[0]}" y="${this.cursor[1]}" transform="${this.transform}" font-family="${fam}" font-weight="${bold}" font-size="${this.fontSize}" fill="${this.source}">${esc}</text>`);
    }
    num() {
        for (const v of arguments) if (!Number.isFinite(v)) throw new Error("non-finite coordinate " + v);
    }
    check(c) {
        for (const v of c) if (!Number.isFinite(v)) throw new Error("non-finite colour " + c);
    }
    begin() { this.out = []; this.defs = []; this.texts = []; this.path = ""; this.transform = ""; }
    svg() {
        const c = this.canvas || this.size;
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${c[0]}" height="${c[1]}"><defs>` +
            this.defs.map(d => d()).join("") + `</defs><rect width="100%" height="100%" fill="#3a3a3a"/>` +
            `<g transform="translate(0 ${(c[1] - this.size[1]) / 2})">` + this.out.join("\n") + "</g></svg>";
    }
}

/**
 * Loads a generated Max script into a fresh context.
 * @param file     path to the generated .js
 * @param opts     {width, height, live: {is_playing, current_song_time, tempo}}
 * @return {ctx, out (outlet calls), live, g (SvgGraphics), paint()}
 */
function load(file, opts) {
    opts = opts || {};
    const out = [];
    const live = Object.assign({is_playing: 0, current_song_time: 0, tempo: 120, calls: [], apis: []}, opts.live || {});
    const g = new SvgGraphics(opts.width || 1130, opts.height || 169);
    const tasks = [];
    function LiveAPI(cb, path) {
        this.cb = cb;
        this.path = path;
        live.apis.push(this);
    }
    LiveAPI.prototype.get = function (prop) { return [live[prop]]; };
    LiveAPI.prototype.call = function (fn) { live.calls.push(fn); };
    LiveAPI.prototype.set = function (prop, value) { live.calls.push(`set ${prop} ${value}`); live[prop] = value; };
    Object.defineProperty(LiveAPI.prototype, "property", {set(p) { this.prop = p; }});
    live.notify = function (prop, value) {
        live[prop] = value;
        live.apis.filter(a => a.prop === prop).forEach(a => a.cb([prop, value]));
    };
    /** An offscreen MGraphics records like the jsui's; new Image(mg) snapshots what it drew. */
    function MGraphics(w, h) {
        const mg = new SvgGraphics(w, h);
        mg.begin();
        return mg;
    }
    function Image(mg) {
        this.size = mg.size.slice();
        this.out = mg.out.slice();
        this.defs = mg.defs.slice();
        this.texts = mg.texts.slice();
        images.push(this);
    }
    const images = [];
    function Task(fn, self) { this.fn = fn; this.self = self; tasks.push(this); }
    Task.prototype.repeat = function () {};
    Task.prototype.cancel = function () {};
    const ctx = {
        mgraphics: g, Task, LiveAPI, MGraphics, Image, post() {}, notifyclients() { ctx.notified = (ctx.notified || 0) + 1; },
        outlet(n) { out.push([n].concat(Array.prototype.slice.call(arguments, 1).reduce((a, x) => a.concat(x), []))); },
        arrayfromargs(args) { return Array.prototype.slice.call(args); },
        Math, Date, Number, String, Array, Object, isFinite, JSON
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx, {filename: file});
    return {
        ctx, out, live, g, tasks, images,
        frame() { tasks.forEach(t => t.fn.call(t.self)); },
        /** Delivers a Max message: the named function if there is one, else anything() with messagename set. */
        msg(name, ...args) {
            if (typeof ctx[name] === "function") return ctx[name](...args);
            ctx.messagename = name;
            return ctx.anything(...args);
        },
        paint() { g.begin(); ctx.paint(); return g; }
    };
}

module.exports = {load};
