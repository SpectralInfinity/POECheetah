import { useMemo } from "react";
import { treeChanges, type PatchChanges } from "../core/treeChanges";
import patches from "../data/poe2-tree-changes.json";

/** The build's passives that PoE2's patches changed (design doc §3.22); nothing when none did. */
export function TreeChangesPanel({ xml }: { xml: string }) {
  const found = useMemo(() => treeChanges(xml, patches as unknown as PatchChanges[]), [xml]);
  if (found.length === 0) return null;
  return (
    <section className="panel">
      <h3>Your passives changed by patches</h3>
      {found.map(({ patch, from, changes }) => (
        <div key={patch}>
          <h4>
            Patch {patch} (from {from})
          </h4>
          <ul className="passives">
            {changes.map((c, i) => (
              <li key={i} className="passive">
                <strong>{c.name}</strong>
                {c.count > 1 && <span className="muted small"> · {c.count} of yours</span>}
                {c.after === null ? (
                  <div className="small">Removed from the tree. Was: {c.before.join("; ")}</div>
                ) : (
                  <>
                    {c.before.length > 0 && <div className="muted small">{c.after.length ? "Was" : "Gone"}: {c.before.join("; ")}</div>}
                    {c.after.length > 0 && <div className="small">{c.before.length ? "Now" : "Added"}: {c.after.join("; ")}</div>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="muted small">From GGG's published passive tree. Some changes are only a new wording.</p>
    </section>
  );
}
