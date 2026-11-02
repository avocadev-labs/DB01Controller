// render_preview.js — draws the jsui panel in a few states to build/preview-*.png (SVG + Quick Look + sips), so the
// panel can be looked at without Max. Usage: node scripts/render_preview.js
"use strict";
const fs = require("fs");
const path = require("path");
const {execFileSync} = require("child_process");
const {load} = require("../tests/node/support/max_stubs");

const ROOT = path.dirname(__dirname);
const OUT = path.join(ROOT, "build");
const W = 1260;
const H = 169;
const ZOOM = 2;    // PNG pixels per panel pixel
fs.mkdirSync(OUT, {recursive: true});

// A pattern with a few steps on, one tie, the way node sends a page: on note gate × 16.
function pageMessage() {
    const notes = [36, 36, 48, 39, 36, 43, 36, 46, 36, 36, 48, 39, 41, 43, 48, 36];
    const cells = [];
    notes.forEach((n, k) => cells.push([0, 2, 3, 6, 8, 10, 11, 14].includes(k) ? 1 : 0, n, k === 10 ? 100 : 50));
    return cells.flat();
}

function device() {
    const dev = load(path.join(ROOT, "device", "db01_panel.js"), {width: W, height: H});
    dev.g.canvas = [W, W];
    dev.ctx.bang();
    dev.msg("steps", ...pageMessage());
    dev.msg("view", 0, 32, 3, -1, 0);
    dev.msg("info", "STEP 04  ON  D#2  GATE 50%");
    dev.msg("row1", 'PORT  "DB-01" ready');
    dev.msg("dot1", 0.36, 0.86, 0.45, 1);
    dev.msg("row2", "TRACK  MIDI To DB-01 · Ch 1");
    dev.msg("dot2", 0.36, 0.86, 0.45, 1);
    dev.msg("row3", "IFACE  DOREMiDi online");
    dev.msg("dot3", 0.36, 0.86, 0.45, 1);
    dev.msg("row4", "RETURN  listening — nothing heard");
    dev.msg("dot4", 0.45, 0.46, 0.47, 1);
    return dev;
}

function shot(name, setup) {
    const dev = device();
    setup(dev);
    dev.frame();
    const svg = path.join(OUT, `preview-${name}.svg`);
    fs.writeFileSync(svg, dev.paint().svg());
    try {
        execFileSync("qlmanage", ["-t", "-s", String(W * ZOOM), "-o", OUT, svg], {stdio: "ignore"});
        execFileSync("sips", ["-c", String((H + 3) * ZOOM), String(W * ZOOM), `${svg}.png`, "--out",
            path.join(OUT, `preview-${name}.png`)], {stdio: "ignore"});
        fs.unlinkSync(`${svg}.png`);
    } catch (e) {
        // Quick Look unavailable: the SVG is still written
    }
    console.log(svg);
}

shot("stopped", () => {});
shot("playing", dev => {
    dev.live.current_song_time = 0;
    dev.frame();
    dev.live.notify("is_playing", 1);
    dev.live.current_song_time = 3.2;
    dev.msg("view", 0, 32, 3, 6, 0);
    dev.msg("ret", "transport", "start");
    dev.msg("ret", "clock", 120.1);
});
shot("shift-bank", dev => {
    dev.ctx.state.mode = "bank";
    dev.msg("param", "bank", 2);
    dev.msg("param", "ptn", 4);
});
shot("shift-legends", dev => {
    dev.ctx.state.mode = "shift";
    dev.live.current_song_time = 5;
    dev.frame();
});
const scanPorts = (dev, ...names) => {
    dev.msg("outport", "clear");
    names.forEach(n => dev.msg("outport", "append", ...n.split(" ")));
    dev.msg("portsdone");
};
shot("connected", dev => {
    scanPorts(dev, "DOREMiDi", "DB-01");
    dev.msg("link", 1, 1, 1);
});
shot("no-doremidi", dev => scanPorts(dev, "IAC Bus 1", "Midihub MH-04DM4S6 Port A"));
shot("cable-on-dthing", dev => scanPorts(dev, "DOREMiDi", "D-THING"));

// The PERF window, fed what the panel sends from its outlet 1 while playing.
(function perfShot() {
    const dev = device();
    dev.live.notify("is_playing", 1);
    dev.live.current_song_time = 21;
    dev.frame();
    dev.msg("view", 0, 32, 3, 6, 0);
    dev.msg("ret", "transport", "start");
    const PW = 640, PH = 320;
    const win = load(path.join(ROOT, "device", "db01_perf.js"), {width: PW, height: PH});
    win.g.canvas = [PW, PW];   // square, like the panel shots: Quick Look thumbnails square, sips crops the middle
    dev.out.filter(o => o[0] === 1 && o[1] !== "open").forEach(o => win.msg(...o.slice(1)));
    const svg = path.join(OUT, "preview-perf.svg");
    fs.writeFileSync(svg, win.paint().svg());
    try {
        execFileSync("qlmanage", ["-t", "-s", String(PW * ZOOM), "-o", OUT, svg], {stdio: "ignore"});
        execFileSync("sips", ["-c", String(PH * ZOOM), String(PW * ZOOM), `${svg}.png`, "--out",
            path.join(OUT, "preview-perf.png")], {stdio: "ignore"});
        fs.unlinkSync(`${svg}.png`);
    } catch (e) {
        // Quick Look unavailable: the SVG is still written
    }
    console.log(svg);
})();
