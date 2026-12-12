"""Structural checks on the generated DB-01 patcher (no Max needed).
Run after `python3 device/build_device.py`: python3 tests/device/test_patcher.py
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEVICE = os.path.join(ROOT, "device")
W, H = 1260, 169

failures = []


def check(ok, name):
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        failures.append(name)


def load():
    raw = open(os.path.join(DEVICE, "DB-01.amxd"), "rb").read()
    check(raw[:4] == b"ampf" and raw[8:12] == b"mmmm", "amxd container is a MIDI effect")
    size = int.from_bytes(raw[28:32], "little")
    check(raw[24:28] == b"ptch" and size == len(raw) - 32, "ptch chunk length matches")
    return json.loads(raw[32:])["patcher"]


def controller_selectors():
    code = ("const c=require('./device/lib/controller').createController({emit(){},setTimeout(){},clearTimeout(){}});"
            "console.log(JSON.stringify(c.selectors))")
    return set(json.loads(subprocess.check_output(["node", "-e", code], cwd=ROOT)))


def emitted_selectors():
    text = open(os.path.join(DEVICE, "lib", "controller.js")).read()
    names = set(re.findall(r"emit\('([a-z_0-9]+)'", text))
    names |= {f"row{k}" for k in range(1, 5)} | {f"dot{k}" for k in range(1, 5)} | {"ledout", "ledin"}
    return names


def node_id(boxes):
    return next(i for i, b in boxes.items() if b.get("text", "").startswith("node.script"))


def panel_node_actions():
    code = "console.log(JSON.stringify(require('./device/js/model').NODE_ACTIONS))"
    return json.loads(subprocess.check_output(["node", "-e", code], cwd=ROOT))


def main():
    p = load()
    boxes = {b["box"]["id"]: b["box"] for b in p["boxes"]}
    bad = []
    for ln in p["lines"]:
        (src, out), (dst, inl) = ln["patchline"]["source"], ln["patchline"]["destination"]
        if src not in boxes or dst not in boxes:
            bad.append(f"missing box {src}->{dst}")
        elif out >= boxes[src].get("numoutlets", 0) or inl >= boxes[dst].get("numinlets", 0):
            bad.append(f"{boxes[src].get('text', boxes[src]['maxclass'])}[{out}] -> {boxes[dst].get('text', boxes[dst]['maxclass'])}[{inl}]")
    check(not bad, "every patchline uses an existing outlet and inlet" + (f": {bad[:4]}" if bad else ""))

    shown = [b for b in boxes.values() if b.get("presentation")]
    check(len(shown) == 1 and shown[0]["maxclass"] == "jsui", "the jsui panel is the only presentation object")
    check(shown[0]["presentation_rect"] == [0, 0, W, H], f"the panel fills the {W}×{H} device")
    panel = shown[0]["id"]

    params = [b["saved_attribute_attributes"]["valueof"] for b in boxes.values() if "saved_attribute_attributes" in b]
    longs = [v["parameter_longname"] for v in params]
    shorts = [v["parameter_shortname"] for v in params]
    check(len(set(longs)) == len(longs) and len(set(shorts)) == len(shorts), f"{len(params)} Live parameters, names unique")
    check(not [b for b in boxes.values() if "@parameter_enable" in b.get("text", "")],
          "parameter_enable is a box attribute, never typed into object text")

    texts = [b.get("text", "") for b in boxes.values()]
    route = next(t for t in texts if t.startswith("route coll "))
    routed = set(route.split()[1:])
    check(emitted_selectors() <= routed, "every message node emits is routed in the patcher")

    to_panel = {t.split()[1] for t in texts if t.startswith("prepend ")}
    node_inputs = {ln["patchline"]["source"][0] for ln in p["lines"] if ln["patchline"]["destination"][0] == node_id(boxes)}
    sent = {boxes[b]["text"].split()[1] for b in node_inputs if boxes[b].get("text", "").startswith("prepend ")}
    sent |= {b["text"] for b in boxes.values() if b["maxclass"] == "message"} - {"init", "portsdone", "resynckey", "open"}
    sent |= {"live"} | set(panel_node_actions())  # from db01live.js and the panel
    handled = controller_selectors()
    check(sent <= handled, "every message the patcher sends to node has a handler" + (f": {sorted(sent - handled)}" if not sent <= handled else ""))

    to_panel_sources = {ln["patchline"]["source"][0] for ln in p["lines"] if ln["patchline"]["destination"][0] == panel}
    from_router = {boxes[b]["text"].split()[1] for b in to_panel_sources if boxes[b].get("text", "").startswith("prepend ")}
    check({"ret", "row1", "dot4", "ledout", "ledin", "info", "warn"} <= from_router, "node's UI messages reach the panel")
    echoes = {boxes[b]["text"].split()[2] for b in to_panel_sources if boxes[b].get("text", "").startswith("prepend param ")}
    panel_route = next(t for t in texts if t.startswith("route ") and t.endswith(" node"))
    check(set(panel_route.split()[1:-1]) == echoes, "every parameter the panel sets echoes back to it")
    check(to_panel >= {"param"}, "parameter echoes are prefixed 'param'")

    for f in ("db01_node.js", "db01live.js", "db01_panel.js"):
        check(any(f in t for t in texts) or any(b.get("filename") == f for b in boxes.values()), f"patcher references {f}")
        check(os.path.exists(os.path.join(DEVICE, f)), f"{f} exists next to the device")

    check(any(t.startswith("metro 16n @quantize 16n") for t in texts), "playback is clocked by Live's transport")
    edges = {(ln["patchline"]["source"][0], ln["patchline"]["source"][1], ln["patchline"]["destination"][0])
             for ln in p["lines"]}
    by_text = {b.get("text", ""): i for i, b in boxes.items()}
    panel_id = next(i for i, b in boxes.items() if b["maxclass"] == "jsui")
    check(any(t.startswith("modifiers") for t in by_text)
          and (by_text.get("modifiers 30"), 0, by_text.get("prepend shiftkey")) in edges
          and (by_text.get("prepend shiftkey"), 0, panel_id) in edges, "the Shift key reaches the panel as 'shiftkey'")
    check((by_text.get("key"), 0, by_text.get("prepend keydown")) in edges
          and (by_text.get("prepend keydown"), 0, panel_id) in edges, "typed keys reach the panel as 'keydown'")
    check((by_text.get("keyup"), 0, by_text.get("prepend keyup")) in edges
          and (by_text.get("prepend keyup"), 0, panel_id) in edges, "released keys reach the panel as 'keyup'")
    check((by_text.get("midiinfo"), 0, by_text.get("prepend outport")) in edges
          and (by_text.get("prepend outport"), 0, panel_id) in edges
          and (by_text.get("portsdone"), 0, panel_id) in edges
          and any(t.startswith("metro 2000") for t in texts), "Max's MIDI device list reaches the panel every 2 s")
    check(sum(t == "midiout" for t in texts) == 1, "exactly one midiout (the track's MIDI To)")

    automated = {v["parameter_longname"] for v in params if v.get("parameter_invisible", 0) == 0}
    banks = p.get("parameters", {}).get("parameterbanks", {})
    named = [n for bank in banks.values() for n in bank["parameters"] if n != "-"]
    check(len(banks) >= 3 and all(len(b["parameters"]) <= 8 for b in banks.values()),
          f"{len(banks)} Push banks of at most 8 parameters")
    check(set(named) <= automated, "every bank parameter exists and is Automated and Stored"
          + (f": {sorted(set(named) - automated)}" if not set(named) <= automated else ""))
    check({"Play", "Stop", "Mod Wheel", "Pitch Bend", "DB-01 Bank", "DB-01 Pattern", "Step Note", "Resync"} <= set(named),
          "the key controls are on Push")
    ids = {k for k in p["parameters"] if k.startswith("obj-")}
    check(ids == {i for i, b in boxes.items() if "saved_attribute_attributes" in b}, "the parameters block lists every parameter")
    check((by_text.get("resynckey"), 0, panel_id) in edges, "the Resync parameter reaches the panel")

    perf = next((i for i, b in boxes.items() if b.get("text") == "p perf"), None)
    sub = boxes[perf]["patcher"] if perf else {"boxes": []}
    sub_texts = [b["box"].get("text", "") for b in sub["boxes"]]
    check(perf is not None and (by_text.get("pcontrol"), 0, perf) in edges and (panel_id, 1, by_text.get("route open")) in edges,
          "PERF: the panel opens the perf subpatcher through pcontrol and feeds it from outlet 1")
    check(any("window flags float" in t and "window exec" in t for t in sub_texts) and "thispatcher" in sub_texts,
          "the PERF window is set to float before it opens")
    check(any(b["box"].get("filename") == "db01_perf.js" for b in sub["boxes"])
          and os.path.exists(os.path.join(DEVICE, "db01_perf.js")), "the PERF jsui script exists next to the device")

    print(f"patcher checks: {'all passed' if not failures else str(len(failures)) + ' FAILED'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
