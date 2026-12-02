#!/usr/bin/env python3
"""Generates src/data/atlas-<version>.json from GGG's Atlas tree export
(https://github.com/grindinggear/atlastree-export, data.json): every node's
name, kind, text and links, and each notable cluster's content tags.

Usage: python3 -I scripts/gen-atlas.py <path to atlastree-export> <version>
"""
import json, re, sys, collections

TAGS = {
    "Maps": r"Map Tier|higher Tier|tier of Maps|Maps found|Maps? drop|Shaping the",
    "Essence": r"Essence|Imprisoned Monster",
    "Strongbox": r"Strongbox|Ambush",
    "Exarch": r"Searing Exarch",
    "Eater": r"Eater of Worlds",
    "Altars": r"Eldritch Altar",
    "Conquerors": r"Conqueror|Sirus",
    "Synthesis": r"Synthesis|Memory|Memories",
    "Breach": r"Breach",
    "Ritual": r"Ritual",
    "Ultimatum": r"Ultimatum",
    "Delirium": r"Delirium|Delirious",
    "Legion": r"Legion",
    "Harbinger": r"Harbinger",
    "Abyss": r"Abyss",
    "Blight": r"Blight",
    "Expedition": r"Expedition",
    "Harvest": r"Harvest|Sacred Grove|Sacred Flora|Sacred Fauna|Lifeforce",
    "Settlers": r"Ore Deposit|Kalguur",
    "Betrayal": r"Syndicate|Betrayal",
    "Bestiary": r"Einhar|Beast",
    "Incursion": r"Incursion|Alva",
    "Torment": r"Tormented",
    "Shrines": r"Shrine",
    "Rogue Exiles": r"Rogue Exile",
    "Mercenaries": r"Mercenar",
    "Wildwood": r"Wildwood",
    "Mirage": r"Mirage",
    "Threads": r"Thread",
    "Map bosses": r"Unique Boss|Map Boss|Unique Monster",
}

def main(src, version):
    d = json.load(open(f"{src}/data.json"))
    raw = d["nodes"]
    out = {}
    group_text = collections.defaultdict(list)
    for nid, n in raw.items():
        kind = ("root" if nid == "root" else "start" if not n.get("name") else "keystone" if n.get("isKeystone") else "notable" if n.get("isNotable")
                else "mastery" if n.get("isMastery") else "small")
        links = sorted({str(x) for x in n.get("out", []) + n.get("in", [])})
        out[nid] = {"name": n.get("name", ""), "kind": kind, "stats": n.get("stats", []), "group": n.get("group"), "links": links}
        group_text[n.get("group")].append(" ".join(n.get("stats", [])) + " " + n.get("name", ""))
    tags = {}
    for g, texts in group_text.items():
        found = [t for t, p in TAGS.items() if re.search(p, " ".join(texts), re.I)]
        if found:
            tags[str(g)] = found
    for nid, n in out.items():
        n["tags"] = tags.get(str(n["group"]), [])
    data = {"version": version, "source": "https://github.com/grindinggear/atlastree-export (data.json)",
            "points": d["points"]["totalPoints"], "nodes": out}
    path = f"src/data/atlas-{version}.json"
    json.dump(data, open(path, "w"), separators=(",", ":"))
    print(path, len(out), "nodes")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
