#!/usr/bin/env python3
"""Generates src/data/poe2-tree-changes.json: the passives each PoE2 patch
changed, from GGG's skill tree export
(https://github.com/grindinggear/poe2-skilltree-export, a full clone).

Usage: python3 -I scripts/gen-tree-changes.py <path to poe2-skilltree-export> <patch>=<commit or tag>...
Oldest patch first; the first is only what the second is compared with.
Made with: 1.0.0=1.0.0 1.0.0c=c3f507b 1.0.1=1a72b08
"""
import json, os, re, subprocess, sys

def text(line):
    """A stat line without the export's markup: "[Trap|Traps]" is "Traps"."""
    line = re.sub(r"\[(?:[^|\]]*\|)?([^\]]*)\]", r"\1", line)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>|[{}]", "", line)).strip()

def tree(repo, ref):
    raw = subprocess.check_output(["git", "-C", repo, "show", f"{ref}:data.json"])
    return {i: (text(n["name"]), [text(s) for s in n["stats"]]) for i, n in json.loads(raw)["nodes"].items() if i != "root"}

def main(repo, *patches):
    versions = [(p.split("=")[0], tree(repo, p.split("=")[1])) for p in patches]
    out = []
    for (before_name, before), (name, after) in zip(versions, versions[1:]):
        changes = {}
        for i, (title, stats) in before.items():
            now = after.get(i)
            # An empty node that gained text is the export filling a gap, not a change.
            if stats and (now is None or sorted(now[1]) != sorted(stats)):
                changes[i] = {"name": title, "before": stats, "after": now[1] if now else None}
        out.insert(0, {"patch": name, "from": before_name, "changes": changes})
        print(f"{before_name} -> {name}: {len(changes)} passives")
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "data", "poe2-tree-changes.json")
    with open(path, "w") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")

main(*sys.argv[1:])
