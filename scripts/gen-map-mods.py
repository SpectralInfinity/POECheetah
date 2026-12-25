#!/usr/bin/env python3
"""Generates src/data/map-mods-<version>.json: the text of every modifier a
PoE1 map can roll, for the map search text (design doc §3.17).

The list comes from poe.re's map mods (https://poe.re; the data is free to use
in small free tools with a credit and a link, see DATA-LICENSE.md in
https://github.com/veiset/poe.re). Only the game's own mod text is kept, not
poe.re's search tokens. `ADDED` holds mods newer than that list, from the
patch notes: drop them once poe.re's list has them.

Usage: python3 -I scripts/gen-map-mods.py <Generated.Map.ENGLISH.json> <version>
"""
import json, os, sys

# Content Update 3.30.0 patch notes: new suffixes on rare maps.
ADDED = [
    "Area contains a buried Pandemonium Sentinel",
    "Area contains a buried Apex Sentinel",
    "Area contains a buried Stalker Sentinel",
    "Area contains a Mirage",
    "Area contains the Viridian Wildwood",
    "Area contains a Evocator of Beidat",
    "Area contains a Evocator of K'Tash",
    "Area contains a Evocator of Ghorr",
    "Area contains a Mirror of Delirium",
]

source, version = sys.argv[1], sys.argv[2]
with open(source, encoding="utf-8") as f:
    tokens = json.load(f)["tokens"]

mods = [{"lines": t["rawText"].split("|"), "nightmare": t["options"]["nm"]} for t in tokens]
known = {line for m in mods for line in m["lines"]}
mods += [{"lines": [line], "nightmare": False} for line in ADDED if line not in known]
mods.sort(key=lambda m: (m["nightmare"], m["lines"]))

out = os.path.join(os.path.dirname(__file__), "..", "src", "data", f"map-mods-{version}.json")
with open(out, "w", encoding="utf-8") as f:
    f.write('{\n  "source": "https://poe.re",\n  "mods": [\n')
    f.write(",\n".join("    " + json.dumps(m, ensure_ascii=False) for m in mods))
    f.write("\n  ]\n}\n")
print(f"{len(mods)} map mods, {sum(m['nightmare'] for m in mods)} of them tier 17 only")
