// The passives a PoE2 patch changed on a build's tree (design doc §3.22), from
// GGG's skill tree export (scripts/gen-tree-changes.py). Patch impact
// (`patch.ts`) says how much the totals moved; this says which passives did it.

export interface PatchChanges {
  patch: string;
  from: string;
  /** By node id; `after` is null when the patch removed the passive. */
  changes: Record<string, { name: string; before: string[]; after: string[] | null }>;
}

export interface TreeChange {
  name: string;
  before: string[];
  after: string[] | null;
  /** How many of the build's passives changed exactly like this. */
  count: number;
}

/** Node ids allocated in the build's active tree. */
export function allocatedNodes(xml: string): string[] {
  const active = Number(xml.match(/<Tree\b[^>]*\sactiveSpec="(\d+)"/)?.[1] ?? 1);
  const specs = xml.match(/<Spec\b[^>]*>/g) ?? [];
  const nodes = (specs[active - 1] ?? specs[0])?.match(/\snodes="([^"]*)"/)?.[1] ?? "";
  return nodes.split(",").filter(Boolean);
}

/** Each patch that changed passives the build has, newest first; stat lines that stayed the same are left out. */
export function treeChanges(xml: string, patches: PatchChanges[]): { patch: string; from: string; changes: TreeChange[] }[] {
  const nodes = allocatedNodes(xml);
  return patches.flatMap(({ patch, from, changes }) => {
    const found = new Map<string, TreeChange>();
    for (const id of nodes) {
      const c = changes[id];
      if (!c) continue;
      const key = JSON.stringify(c);
      const seen = found.get(key);
      if (seen) seen.count++;
      else {
        found.set(key, {
          name: c.name,
          before: c.before.filter((l) => !c.after?.includes(l)),
          after: c.after && c.after.filter((l) => !c.before.includes(l)),
          count: 1,
        });
      }
    }
    return found.size ? [{ patch, from, changes: [...found.values()] }] : [];
  });
}
