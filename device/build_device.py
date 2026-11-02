#!/usr/bin/env python3
"""build_device.py — generates 'DB-01.maxpat' and 'DB-01.amxd' (Max MIDI Effect). Edit this, never the patcher.

Signal paths (docs/DECISIONS.md):
  notes      transport-quantized metro -> Live tick position -> step -> coll (written by node) -> makenote -> midiformat
             -> midiout -> the track's MIDI To = "DB-01" (Avocado MIDI Identity's virtual port, set by db01live.js)
  PC/CC/bend node (armed only) -> one list per burst -> delay 0 (scheduler thread, so bytes never interleave) -> midiout
  track MIDI clips/keyboards on the track pass straight through midiin -> midiout
  status     db01-monitor (read-only CoreMIDI) -> node; Live routing -> db01live.js -> node
"""
import json
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "DB-01"
W, H = 1130, 169
PY = 700  # patching y offset for UI boxes, so logic stays below the presentation area

BG = [0.06, 0.06, 0.065, 1.0]
METAL = [0.105, 0.105, 0.11, 1.0]
EDGE = [0.24, 0.24, 0.25, 1.0]
CAP = [0.15, 0.15, 0.16, 1.0]
WHITE = [0.95, 0.95, 0.95, 1.0]
GREY = [0.55, 0.55, 0.57, 1.0]
RED = [0.95, 0.22, 0.16, 1.0]
AMBER = [0.98, 0.66, 0.18, 1.0]
OFF = [0.22, 0.22, 0.23, 1.0]

boxes, lines = [], []
_count = [0]


def box(maxclass, x, y, w, h, text=None, pres=None, **attrs):
    _count[0] += 1
    bid = f"obj-{_count[0]}"
    b = {"id": bid, "maxclass": maxclass, "patching_rect": [x, y, w, h]}
    if text is not None:
        b["text"] = text
    if pres:
        b["presentation"] = 1
        b["presentation_rect"] = list(pres)
    b.update(attrs)
    boxes.append({"box": b})
    return bid


def line(src, dst, outlet=0, inlet=0):
    lines.append({"patchline": {"source": [src, outlet], "destination": [dst, inlet]}})


def newobj(text, x, y, nin, nout, outlettype=None, w=None, **attrs):
    return box("newobj", x, y, w or max(40, 7 * len(text)), 22, text, numinlets=nin, numoutlets=nout,
               outlettype=outlettype if outlettype is not None else [""] * nout, **attrs)


def message(text, x, y):
    return box("message", x, y, max(30, 7 * len(text)), 22, text, numinlets=2, numoutlets=1, outlettype=[""])


# ------------------------------------------------------------------ presentation widgets
def panel(x, y, w, h, color, border=EDGE):
    return box("panel", x, y + PY, w, h, pres=[x, y, w, h], mode=0, bgcolor=color, bgfillcolor_type="color",
               bgfillcolor_color=color, bordercolor=border, border=1, rounded=4)


def label(text, x, y, w, size=7.0, color=GREY, bold=0, h=None):
    return box("comment", x, y + PY, w, h or size + 6, text, pres=[x, y, w, h or size + 6], fontsize=size,
               fontname="Arial", fontface=bold, textcolor=color, numinlets=1, numoutlets=0)


def param(short, long, ptype, enum=None, initial=None, extra=None, invisible=0):
    v = {"parameter_shortname": short, "parameter_longname": long, "parameter_type": ptype, "parameter_invisible": invisible}
    if enum is not None:
        v["parameter_enum"] = enum
    if initial is not None:
        v["parameter_initial_enable"] = 1
        v["parameter_initial"] = initial
    if extra:
        v.update(extra)
    return {"valueof": v}


TEXT_COLORS = dict(bgcolor=CAP, bgoncolor=CAP, activebgcolor=CAP, activebgoncolor=RED, textcolor=WHITE, textoncolor=WHITE,
                   bordercolor=EDGE, focusbordercolor=WHITE)


def button(text, x, y, w, h, name, long, size=8.0, mappable=False):
    """Momentary live.text. Transport buttons are visible to Live (MIDI/Push mappable); the rest are hidden."""
    return box("live.text", x, y + PY, w, h, pres=[x, y, w, h], mode=0, text=text, texton=text, fontsize=size,
               fontname="Arial Bold", numinlets=1, numoutlets=2, outlettype=["", ""], parameter_enable=1, varname=name,
               saved_attribute_attributes=param(name, long, 2, ["0", "1"], invisible=0 if mappable else 1), **TEXT_COLORS)


def toggle(off, on, x, y, w, h, name, long, initial, size=8.0, invisible=0):
    return box("live.text", x, y + PY, w, h, pres=[x, y, w, h], mode=1, text=off, texton=on, fontsize=size,
               fontname="Arial Bold", numinlets=1, numoutlets=2, outlettype=["", ""], parameter_enable=1, varname=name,
               saved_attribute_attributes=param(name, long, 2, ["off", "on"], [initial], invisible=invisible), **TEXT_COLORS)


def tab(items, x, y, w, h, name, long, rows=1, invisible=0):
    return box("live.tab", x, y + PY, w, h, pres=[x, y, w, h], fontsize=7.5, fontname="Arial Bold", numinlets=1,
               numoutlets=3, outlettype=["", "", "float"], parameter_enable=1, num_lines_patching=rows,
               num_lines_presentation=rows, mode=0, spacing_x=1.0, spacing_y=1.0, varname=name,
               saved_attribute_attributes=param(name, long, 2, items, [0], invisible=invisible),
               bgcolor=CAP, bgoncolor=RED, activebgcolor=CAP, activebgoncolor=RED, textcolor=WHITE, textoncolor=WHITE,
               bordercolor=EDGE, focusbordercolor=WHITE)


def numbox(x, y, w, h, name, long, lo, hi, initial, unit=0, invisible=0):
    return box("live.numbox", x, y + PY, w, h, pres=[x, y, w, h], fontsize=8.0, fontname="Arial Bold", numinlets=1,
               numoutlets=2, outlettype=["", "float"], parameter_enable=1, varname=name, textcolor=WHITE,
               activeslidercolor=RED, tricolor=GREY, bordercolor=EDGE, focusbordercolor=WHITE,
               saved_attribute_attributes=param(name, long, 1, None, [initial], {"parameter_mmin": lo, "parameter_mmax": hi,
                                                                               "parameter_unitstyle": unit}, invisible))


def dial(x, y, w, h, name, long, lo, hi, initial):
    return box("live.dial", x, y + PY, w, h, pres=[x, y, w, h], fontsize=8.0, fontname="Arial Bold", numinlets=1,
               numoutlets=2, outlettype=["", "float"], parameter_enable=1, varname=name, showname=1, shownumber=1,
               textcolor=WHITE, activedialcolor=WHITE, dialcolor=GREY, activeneedlecolor=RED, needlecolor=WHITE,
               saved_attribute_attributes=param(name, long, 1, None, [initial], {"parameter_mmin": lo, "parameter_mmax": hi,
                                                                               "parameter_unitstyle": 0}))


# ================================================================== engine
node = newobj("node.script db01_node.js @autostart 1 @watch 0", 20, 20, 1, 2, w=300)
NODE_OUT = ["coll", "grid", "set_note", "set_gate", "set_len", "set_page", "row1", "row2", "row3", "row4",
            "dot1", "dot2", "dot3", "dot4", "warn", "info", "ledout", "ledin", "live", "midi", "state",
            "modulo", "run", "channel", "resync"]
router = newobj("route " + " ".join(NODE_OUT), 20, 60, 1, len(NODE_OUT) + 1, w=1300)
line(node, router)
OUT = {name: i for i, name in enumerate(NODE_OUT)}


def to_node(src, outlet=0):
    line(src, node, outlet, 0)


def node_selector(sel, x, y):
    """[prepend sel] -> node. Returns the prepend box."""
    p = newobj(f"prepend {sel}", x, y, 1, 1)
    to_node(p)
    return p


# --- Live API and lifecycle
thisdevice = newobj("live.thisdevice", 20, 120, 1, 3, ["bang", "int", "int"], w=100)
init = message("init", 20, 150)
line(thisdevice, init)
live_js = newobj("js db01live.js", 20, 180, 1, 1, w=110)
line(init, live_js)
line(router, live_js, OUT["live"])
to_node(live_js)

# --- high-priority playback: Live's transport drives the step position
metro = newobj("metro 16n @quantize 16n @active 1", 360, 120, 2, 1, ["bang"], w=220)
transport = newobj("transport", 360, 150, 2, 9, ["int", "int", "float", "float", "float", "", "int", "float", ""], w=80)
line(metro, transport)
step = newobj("expr int($f1 / 120. + 0.5)", 360, 180, 1, 1, ["int"], w=160)
line(transport, step, 7)
modulo = newobj("% 16", 360, 210, 2, 1, ["int"])
line(step, modulo)
line(router, modulo, OUT["modulo"], 1)
run_gate = newobj("gate 1 1", 360, 240, 2, 1, [""])
line(router, run_gate, OUT["run"], 0)
line(modulo, run_gate, 0, 1)
fan = newobj("t i i", 360, 270, 1, 2, ["int", "int"])
line(run_gate, fan)
pos = node_selector("pos", 460, 300)
line(fan, pos, 1)
coll = newobj("coll db01steps", 360, 300, 1, 4, ["", "", "", "bang"], w=100)
line(fan, coll, 0)
line(router, coll, OUT["coll"])
unpack = newobj("unpack 0 0 0.", 360, 330, 1, 3, ["int", "int", "float"], w=90)
line(coll, unpack)
step_ms = newobj("!/ 15000.", 600, 180, 2, 1, ["float"], w=70)
line(transport, step_ms, 4)
dur = newobj("* 125.", 460, 360, 2, 1, ["float"])
line(unpack, dur, 2)
line(step_ms, dur, 0, 1)
makenote = newobj("makenote 100 125", 360, 390, 3, 2, ["float", "float"], w=110)
line(dur, makenote, 0, 2)
line(unpack, makenote, 1, 1)
line(unpack, makenote, 0, 0)
pair = newobj("pack 0 0", 360, 420, 2, 1, [""])
line(makenote, pair, 0, 0)
line(makenote, pair, 1, 1)
midiformat = newobj("midiformat", 360, 450, 7, 2, ["int", ""], w=80)
line(pair, midiformat)
line(router, midiformat, OUT["channel"], 6)
midiout = newobj("midiout", 360, 520, 1, 0, [], w=60)
line(midiformat, midiout)

# --- node's MIDI (PC, bank, mod, bend, panic): moved to the scheduler thread as one list, then out byte by byte
burst = newobj("t b l", 700, 420, 1, 2, ["bang", ""])
line(router, burst, OUT["midi"])
held = newobj("zl.reg @zlmaxsize 1024", 700, 480, 2, 2, ["", ""], w=150)
line(burst, held, 1, 1)
later = newobj("delay 0", 700, 450, 2, 1, ["bang"])
line(burst, later, 0)
line(later, held)
bytes_out = newobj("iter", 700, 510, 1, 1, [""])
line(held, bytes_out)
line(bytes_out, midiout)

# --- track MIDI (clips, keyboards) passes through unchanged
midiin = newobj("midiin", 560, 450, 1, 1, ["int"], w=50)
line(midiin, midiout)

# --- OUT activity LED: anything heading to midiout
activity = newobj("t b", 820, 520, 1, 1, ["bang"])
for src in (midiformat, bytes_out, midiin):
    line(src, activity)
limit = newobj("speedlim 60", 820, 550, 2, 1, [""], w=80)
line(activity, limit)
outact = message("outact", 820, 580)
line(limit, outact)
to_node(outact)

# --- persistence: device patterns live in a pattr blob saved with the Live Set
store = newobj("pattr db01_patterns", 1000, 420, 1, 3, ["", "", ""], w=140, parameter_enable=1,
               saved_attribute_attributes=param("Patterns", "DB-01 Patterns", 3, invisible=1))
state_set = newobj("prepend set", 1000, 390, 1, 1)
line(router, state_set, OUT["state"])
line(state_set, store)
restore = node_selector("restore", 1000, 450)
line(store, restore)

# ================================================================== UI
# backgrounds (sorted last at the end of the file: Max draws the first box on top)
panel(0, 0, W, H, BG, BG)
SECTIONS = {"id": (4, 182), "seq": (190, 598), "transport": (792, 154), "db01": (950, 176)}
for x, w in SECTIONS.values():
    panel(x, 2, w, H - 4, METAL)

# --- identity / connection
label("DB-01", 12, 2, 110, 22.0, WHITE, 1, 30)
label("BASSLINE  ·  ERICA SYNTHS", 12, 30, 170, 6.5, GREY, 1)
label("via Avocado MIDI Identity", 106, 14, 80, 6.0, GREY)
dots, rows = [], []
for k in range(4):
    dots.append(label("●", 10, 44 + k * 14, 12, 8.0, OFF))
    rows.append(label("…", 22, 45 + k * 14, 162, 6.5, WHITE))
label("CH", 10, 106, 16, 7.0, GREY, 1)
chan = numbox(26, 104, 34, 15, "Channel", "MIDI Channel", 1, 16, 1, invisible=1)
route_btn = button("ROUTE", 64, 104, 48, 15, "Route", "Route to DB-01", 7.5)
led_out = label("●", 116, 103, 12, 9.0, OFF)
label("OUT", 127, 106, 22, 6.5, GREY, 1)
led_in = label("●", 148, 103, 12, 9.0, OFF)
label("IN", 159, 106, 20, 6.5, GREY, 1)
warn = label("", 10, 123, 172, 6.5, AMBER, 0, 42)

# --- sequencer
label("SEQUENCER", 198, 4, 80, 9.0, WHITE, 1)
label("NOTES GENERATED BY THIS DEVICE — NOT THE DB-01'S INTERNAL SEQUENCER", 270, 6, 290, 6.0, GREY, 1)
label("PAGE", 562, 6, 26, 6.5, GREY, 1)
page = tab(["1", "2", "3", "4"], 588, 3, 92, 15, "Page", "Page", invisible=1)
follow = toggle("FOLLOW", "FOLLOW", 684, 3, 46, 15, "Follow", "Page Follow", 1, 7.0, invisible=1)
label("LEN", 736, 6, 18, 6.5, GREY, 1)
length = numbox(754, 3, 30, 15, "Length", "Length", 1, 64, 16, invisible=2)
grid = box("jsui", 198, PY + 21, 586, 80, pres=[198, 21, 586, 80], filename="db01grid.js", parameter_enable=0, border=0,
           numinlets=1, numoutlets=1, outlettype=[""], varname="grid")
info = label("STEP 01", 198, 104, 160, 7.5, WHITE, 1)
label("click: on/off · drag ↕: note · ⇧drag: gate (100% = TIE) · ⌥click: select", 430, 104, 354, 6.5, GREY)
label("NOTE", 198, 123, 24, 6.5, GREY, 1)
note = numbox(222, 120, 40, 15, "Note", "Step Note", 0, 127, 48, unit=8, invisible=2)
label("GATE", 268, 123, 24, 6.5, GREY, 1)
gate = numbox(292, 120, 38, 15, "Gate", "Step Gate", 5, 100, 50, unit=5, invisible=2)
tools = [("◀", "left", 22), ("▶", "right", 22), ("OCT−", "octdown", 34), ("OCT+", "octup", 34), ("CLR", "clear", 32),
         ("COPY", "copy", 36), ("PASTE", "paste", 40)]
x = 338
tool_buttons = []
for text, sel, w in tools:
    tool_buttons.append((button(text, x, 120, w, 15, f"T{sel}", f"Tool {sel}", 7.5), sel))
    x += w + 4
label("TRANSP", 600, 123, 34, 6.5, GREY, 1)
transpose = numbox(634, 120, 40, 15, "Transpose", "Transpose", -24, 24, 0, unit=7)
label("PATTERN", 198, 145, 40, 6.5, GREY, 1)
slot = tab([str(i) for i in range(1, 9)], 240, 141, 220, 16, "Slot", "Pattern Slot")
label("8 device patterns, saved in the Live Set. Slot is automatable.", 466, 144, 318, 6.5, GREY)

# --- transport
label("TRANSPORT", 800, 4, 80, 9.0, WHITE, 1)
play = button("▶", 800, 20, 44, 40, "Play", "Play", 18.0, mappable=True)
stop = button("■", 848, 20, 44, 40, "Stop", "Stop", 18.0, mappable=True)
cont = button("▶❙", 896, 20, 44, 40, "Continue", "Continue", 15.0, mappable=True)
for text, x0 in (("PLAY", 811), ("STOP", 859), ("CONT", 906)):
    label(text, x0, 61, 30, 6.5, GREY, 1)
seq = toggle("SEQUENCER OFF", "SEQUENCER ON", 800, 76, 140, 20, "Sequencer", "Sequencer On", 1, 8.0)
label("Buttons drive Live. Clock + Start/Stop/Continue reach the DB-01 via Live's MIDI Sync on the "
      "\"DB-01\" port (Prefs ▸ Link, Tempo & MIDI ▸ Output DB-01 ▸ Sync). Set the DB-01 to CLK = MID.",
      800, 100, 142, 6.0, GREY, 0, 64)

# --- DB-01 internal patterns + documented controls
label("DB-01 PATTERN", 958, 4, 90, 9.0, WHITE, 1)
label("PC · fw 1.07+", 1062, 6, 60, 6.0, GREY, 1)
label("BANK", 958, 23, 26, 6.5, GREY, 1)
bank = tab(list("ABCDEFGH"), 986, 20, 134, 15, "Bank", "DB-01 Bank")
label("PTN", 958, 44, 26, 6.5, GREY, 1)
ptn = tab([str(i) for i in range(1, 17)], 986, 38, 134, 30, "Ptn", "DB-01 Pattern", rows=2)
send_pc = button("SEND", 958, 72, 50, 16, "SendPC", "Send Pattern Change", 7.5)
autopc = toggle("AUTO", "AUTO", 1012, 72, 50, 16, "AutoPC", "Auto Pattern Change", 0, 7.5, invisible=1)
panic = button("PANIC", 1066, 72, 54, 16, "Panic", "All Notes Off", 7.5)
mod = dial(956, 94, 50, 48, "Mod", "Mod Wheel", 0, 127, 0)
bend = dial(1008, 94, 50, 48, "Bend", "Pitch Bend", -8192, 8191, 0)
label("Mod (CC1) and bend are documented. No synth-parameter CCs exist in fw 1.10.", 1060, 96, 62, 6.0, GREY, 0, 62)

# ================================================================== wiring: UI -> node
CACHED = [(slot, "slot"), (page, "page"), (follow, "follow"), (seq, "seq"), (transpose, "transpose"), (chan, "chan"),
          (bank, "bank"), (ptn, "ptn"), (autopc, "autopc"), (mod, "mod"), (bend, "bend")]
resync = newobj("t " + " ".join(["b"] * (len(CACHED) + 1)), 1000, 120, 1, len(CACHED) + 1, ["bang"] * (len(CACHED) + 1), w=260)
line(router, resync, OUT["resync"])
line(resync, store, len(CACHED))          # rightmost fires first: patterns restore before parameters
for i, (ui, sel) in enumerate(CACHED):
    # zl.reg keeps each parameter's latest value: Live recalls parameters before node has started,
    # and banging a live.text toggle would flip it, so node gets the cached value after its ready handshake.
    p = newobj(f"prepend {sel}", 1000 + 90 * (i % 6), 160 + 60 * (i // 6), 1, 1)
    line(ui, p)
    reg = newobj("zl.reg", 1000 + 90 * (i % 6), 185 + 60 * (i // 6), 2, 2, ["", ""])
    line(p, reg)
    line(resync, reg, len(CACHED) - 1 - i)
    to_node(reg)

for ui, sel in ((note, "note"), (gate, "gate"), (length, "len")):
    line(ui, node_selector(sel, 1000 + 90 * ["note", "gate", "len"].index(sel), 300))


def press(ui, sel, x, y):
    """live.text button -> 'sel' to node (live.text sends 1 on press; bang covers mapped triggers)."""
    r = newobj("route 1 bang", x, y, 1, 3, w=80)
    line(ui, r)
    m = message(sel, x, y + 28)
    line(r, m, 0)
    line(r, m, 1)
    to_node(m)


press_buttons = [(route_btn, "route"), (play, "play"), (stop, "stop"), (cont, "cont"), (send_pc, "sendpc"), (panic, "panic")]
for i, (ui, sel) in enumerate(press_buttons + tool_buttons):
    press(ui, sel, 20 + 100 * (i % 7), 600 + 70 * (i // 7))

# grid <-> node
line(router, grid, OUT["grid"])
to_node(grid)

# ================================================================== wiring: node -> UI
for sel, target in (("set_note", note), ("set_gate", gate), ("set_len", length), ("set_page", page),
                    ("row1", rows[0]), ("row2", rows[1]), ("row3", rows[2]), ("row4", rows[3]), ("warn", warn), ("info", info)):
    s = newobj("prepend set", 20 + 90 * OUT[sel], 90, 1, 1)
    line(router, s, OUT[sel])
    line(s, target)
for sel, target in (("dot1", dots[0]), ("dot2", dots[1]), ("dot3", dots[2]), ("dot4", dots[3]),
                    ("ledout", led_out), ("ledin", led_in)):
    c = newobj("prepend textcolor", 20 + 90 * OUT[sel], 90, 1, 1, w=110)
    line(router, c, OUT[sel])
    line(c, target)

# ================================================================== write
DESC = ("DB-01 — Erica Synths Bassline DB-01 controller. A 64-step sequencer (4 pages × 16) that generates notes from "
        "Live, DB-01 internal pattern selection (Bank Select + Program Change, firmware 1.07+), mod wheel, pitch bend and "
        "All Notes Off. Sends through the track's MIDI To = \"DB-01\", the virtual port of Avocado MIDI Identity; "
        "clock and Start/Stop/Continue come from Live's MIDI Sync. Shows port, interface and return-path status. "
        "Nothing is sent while the device loads.")
patcher = {"patcher": {
    "fileversion": 1, "appversion": {"major": 9, "minor": 1, "revision": 5, "architecture": "x64", "modernui": 1},
    "classnamespace": "box", "rect": [80.0, 80.0, 1500.0, 1000.0], "openrect": [0.0, 0.0, float(W), float(H)],
    "bglocked": 0, "openinpresentation": 1, "default_fontsize": 10.0, "default_fontface": 0, "default_fontname": "Arial",
    "gridonopen": 1, "gridsize": [15.0, 15.0], "gridsnaponopen": 1, "objectsnaponopen": 1, "statusbarvisible": 2,
    "toolbarvisible": 1, "lefttoolbarpinned": 0, "toptoolbarpinned": 0, "righttoolbarpinned": 0, "bottomtoolbarpinned": 0,
    "toolbars_unpinned_last_save": 0, "tallnewobj": 0, "boxanimatetime": 200, "enablehscroll": 1, "enablevscroll": 1,
    "devicewidth": float(W), "description": DESC, "digest": "Erica Synths DB-01 sequencer and controller",
    "tags": "Erica Synths DB-01 Bassline sequencer MIDI", "style": "", "subpatcher_template": "",
    "boxes": boxes, "lines": lines, "dependency_cache": [], "autosave": 0}}

# Max draws the FIRST box on top: background panels must come last or they hide every control in Live.
boxes.sort(key=lambda b: b["box"]["maxclass"] == "panel")


def write():
    """Writes the .maxpat (for reading/diffing) and the unfrozen .amxd next to this script."""
    text = json.dumps(patcher, indent=1)
    with open(os.path.join(HERE, f"{NAME}.maxpat"), "w") as f:
        f.write(text)
    body = text.encode()
    amxd = (b"ampf" + struct.pack("<I", 4) + b"mmmm" + b"meta" + struct.pack("<I", 4) + struct.pack("<I", 0)
            + b"ptch" + struct.pack("<I", len(body)) + body)
    with open(os.path.join(HERE, f"{NAME}.amxd"), "wb") as f:
        f.write(amxd)
    print(f"wrote {NAME}.amxd ({len(boxes)} boxes, {len(lines)} lines, {len(amxd)} bytes)")


if __name__ == "__main__":
    write()
