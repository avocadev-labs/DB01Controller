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
W, H = 1130, 169
INTERACTIVE = {"live.text", "live.tab", "live.numbox", "live.dial", "jsui"}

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


def main():
    p = load()
    boxes = {b["box"]["id"]: b["box"] for b in p["boxes"]}
    kinds = [b["box"]["maxclass"] for b in p["boxes"]]
    first_panel = kinds.index("panel")
    check(all(k == "panel" for k in kinds[first_panel:]), "panels are last (drawn underneath)")

    bad = []
    for ln in p["lines"]:
        (src, out), (dst, inl) = ln["patchline"]["source"], ln["patchline"]["destination"]
        if src not in boxes or dst not in boxes:
            bad.append(f"missing box {src}->{dst}")
        elif out >= boxes[src].get("numoutlets", 0) or inl >= boxes[dst].get("numinlets", 0):
            bad.append(f"{boxes[src].get('text', boxes[src]['maxclass'])}[{out}] -> {boxes[dst].get('text', boxes[dst]['maxclass'])}[{inl}]")
    check(not bad, "every patchline uses an existing outlet and inlet" + (f": {bad[:4]}" if bad else ""))

    shown = [b for b in boxes.values() if b.get("presentation")]
    outside = [b.get("text", b["maxclass"]) for b in shown
               if b["presentation_rect"][0] < 0 or b["presentation_rect"][1] < 0
               or b["presentation_rect"][0] + b["presentation_rect"][2] > W + 0.5
               or b["presentation_rect"][1] + b["presentation_rect"][3] > H + 0.5]
    check(not outside, f"everything fits the {W}×{H} device" + (f": {outside}" if outside else ""))

    controls = [b for b in shown if b["maxclass"] in INTERACTIVE]
    overlaps = []
    for i, a in enumerate(controls):
        ax, ay, aw, ah = a["presentation_rect"]
        for b in controls[i + 1:]:
            bx, by, bw, bh = b["presentation_rect"]
            if ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah:
                overlaps.append((a.get("varname"), b.get("varname")))
    check(not overlaps, "no two controls overlap" + (f": {overlaps}" if overlaps else ""))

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

    sent = {t.split()[1] for t in texts if t.startswith("prepend ") and t.split()[1] not in {"set", "textcolor"}}
    sent |= {b["text"] for b in boxes.values() if b["maxclass"] == "message"} - {"init"}
    sent |= {"toggle", "select", "dragnote", "draggate", "live"}  # from db01grid.js and db01live.js
    handled = controller_selectors()
    check(sent <= handled, "every message the patcher sends to node has a handler" + (f": {sorted(sent - handled)}" if not sent <= handled else ""))

    for f in ("db01_node.js", "db01live.js", "db01grid.js"):
        check(any(f in t for t in texts) or any(b.get("filename") == f for b in boxes.values()), f"patcher references {f}")
        check(os.path.exists(os.path.join(DEVICE, f)), f"{f} exists next to the device")

    check(any(t.startswith("metro 16n @quantize 16n") for t in texts), "playback is clocked by Live's transport")
    check(sum(t == "midiout" for t in texts) == 1, "exactly one midiout (the track's MIDI To)")

    print(f"patcher checks: {'all passed' if not failures else str(len(failures)) + ' FAILED'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
