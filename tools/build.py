#!/usr/bin/env python3
"""Build the single-file Framelet editor. Standard library only, no network."""
from __future__ import annotations

import argparse
from base64 import b64encode
from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
ASSETS = ROOT / "assets"
PARTS = ("core", "media", "story", "album", "encode", "app")


def b64(path):
    return b64encode(path.read_bytes()).decode("ascii")


def build(path):
    wrapper = (SRC / "index.html").read_text(encoding="utf8")
    wrapper = wrapper.replace("/* STUDIO:CSS */", (SRC / "style.css").read_text(encoding="utf8"))
    assert wrapper.count("/* STUDIO:CODE */") == 1
    demo = [ASSETS / "demo" / f"{i:02}.webp" for i in range(1, 23)]
    data = {"music": {k: b64(ASSETS / "audio" / (k + ".mp3")) for k in ("story", "album")},
            "demo": [[p.name, b64(p)] for p in demo]}
    # The share button rebuilds this exact file using immutable program text.
    # Never serialize the live DOM, which holds user data and file names.
    wrapper64 = b64encode(wrapper.encode()).decode()
    code = """(() => {
const program=document.currentScript.textContent;
const markup=new TextDecoder().decode(Uint8Array.from(atob('%s'),x=>x.charCodeAt(0)));
window.FrameletEditorFile=()=>new Blob([markup.replace('/* STUDIO:CODE */',()=>program)],{type:'text/html;charset=utf-8'});
})();
""" % wrapper64
    code += "window.FrameletAssets=" + json.dumps(data, separators=(",", ":")) + ";\n"
    code += "\n".join((SRC / (mod + ".js")).read_text(encoding="utf8") for mod in PARTS)
    if re.search(r"</script\b|<!--", code, re.I):
        raise ValueError("Unsafe inline script boundary")
    result = wrapper.replace("/* STUDIO:CODE */", code).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(result)
    print(f"{path.name}  {len(result):,} bytes  sha256 {sha256(result).hexdigest()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-o", "--out", type=Path, default=ROOT / "dist" / "Framelet.html")
    build(parser.parse_args().out)
