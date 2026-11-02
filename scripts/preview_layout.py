#!/usr/bin/env python3
"""Approximate SVG preview of the device's presentation layout, drawn from DB-01.maxpat (no Max needed).
Usage: python3 scripts/preview_layout.py > build/preview.svg
It is a layout check (positions, sizes, text fit), not a pixel-accurate rendering of Live's widgets.
"""
import json
import os
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCALE = 2


def rgb(c):
    return f"rgb({int(c[0] * 255)},{int(c[1] * 255)},{int(c[2] * 255)})"


def text(x, y, s, size, color, weight="normal", anchor="start"):
    return (f'<text x="{x}" y="{y}" font-family="Arial" font-size="{size}" font-weight="{weight}" fill="{color}" '
            f'text-anchor="{anchor}">{escape(s)}</text>')


def widget(b):
    x, y, w, h = b["presentation_rect"]
    kind = b["maxclass"]
    if kind == "panel":
        return [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{rgb(b["bgcolor"])}" stroke="{rgb(b["bordercolor"])}"/>']
    if kind == "comment":
        size = b.get("fontsize", 10)
        weight = "bold" if b.get("fontface") else "normal"
        return [text(x + 1, y + size, b.get("text", ""), size, rgb(b.get("textcolor", [1, 1, 1])), weight)]
    if kind == "live.text":
        on = b.get("mode") == 1
        fill = "rgb(242,56,41)" if on else "rgb(38,38,41)"
        return [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="{fill}" stroke="rgb(61,61,64)"/>',
                text(x + w / 2, y + h / 2 + b["fontsize"] / 3, b["text"], b["fontsize"], "white", "bold", "middle")]
    if kind == "live.tab":
        items = b["saved_attribute_attributes"]["valueof"]["parameter_enum"]
        rows = b.get("num_lines_presentation", 1)
        per = -(-len(items) // rows)
        cw, ch = w / per, h / rows
        out = []
        for i, item in enumerate(items):
            cx, cy = x + (i % per) * cw, y + (i // per) * ch
            fill = "rgb(242,56,41)" if i == 0 else "rgb(38,38,41)"
            out.append(f'<rect x="{cx + 0.5}" y="{cy + 0.5}" width="{cw - 1}" height="{ch - 1}" fill="{fill}" stroke="rgb(61,61,64)"/>')
            out.append(text(cx + cw / 2, cy + ch / 2 + 2.5, item, 7.5, "white", "bold", "middle"))
        return out
    if kind == "live.numbox":
        v = b["saved_attribute_attributes"]["valueof"]
        return [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="rgb(20,20,22)" stroke="rgb(61,61,64)"/>',
                text(x + w / 2, y + h / 2 + 3, str(v.get("parameter_initial", [""])[0]), 8, "white", "bold", "middle")]
    if kind == "live.dial":
        name = b["saved_attribute_attributes"]["valueof"]["parameter_shortname"]
        r = min(w, h - 20) / 2
        return [text(x + w / 2, y + 8, name, 8, "white", "bold", "middle"),
                f'<circle cx="{x + w / 2}" cy="{y + 10 + r}" r="{r}" fill="none" stroke="rgb(140,140,145)" stroke-width="3"/>',
                text(x + w / 2, y + h - 2, "0", 8, "white", "bold", "middle")]
    if kind == "jsui":
        out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="rgb(14,14,15)"/>']
        cw = w / 16
        for k in range(16):
            cx = x + k * cw + 3
            fill = "rgb(250,56,41)" if k in (0, 4, 8, 11, 12) else "rgb(43,43,46)"
            out.append(text(cx + 1, y + 10, str(k + 1), 8, "white" if k % 4 == 0 else "grey", "bold"))
            out.append(f'<rect x="{cx}" y="{y + 14}" width="{cw - 6}" height="{h - 30}" rx="5" fill="{fill}" stroke="rgb(69,69,71)"/>')
            out.append(text(cx + 4, y + 14 + (h - 30) / 2 + 4, "C2", 10, "white", "bold"))
            out.append(f'<rect x="{cx + 4}" y="{y + h - 23}" width="{(cw - 14) * 0.5}" height="3" fill="white"/>')
        out.append(f'<rect x="{x + 3}" y="{y + h - 6}" width="{cw - 6}" height="4" fill="white"/>')
        return out
    return []


def main():
    p = json.load(open(os.path.join(ROOT, "device", "DB-01.maxpat")))["patcher"]
    shown = [b["box"] for b in p["boxes"] if b["box"].get("presentation")]
    shown.sort(key=lambda b: b["maxclass"] != "panel")  # SVG paints in order: panels first
    w, h = p["openrect"][2], p["openrect"][3]
    body = [e for b in shown for e in widget(b)]
    print(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * SCALE}" height="{w * SCALE}" viewBox="0 0 {w} {w}">')
    print("\n".join(body))
    print("</svg>")


if __name__ == "__main__":
    main()
