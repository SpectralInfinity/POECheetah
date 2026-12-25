import { useMemo, useState } from "react";
import mapMods from "../data/map-mods-3.30.0.json";
import { baseWarning, judgeMapMods, mapSearch, SEARCH_LIMIT, type JudgedMapMod, type MapModLevel } from "../core/mapSearch";
import { message } from "./format";
import { openLink } from "./market";
import { mapModsCheck } from "./pob";

const GROUPS: { level: MapModLevel; title: string; open: boolean }[] = [
  { level: "avoid", title: "Dangerous for this build", open: true },
  { level: "hurts", title: "Costs you something", open: true },
  { level: "unknown", title: "Path of Building can't judge these: tick the ones you avoid", open: false },
  { level: "fine", title: "No cost Path of Building can see", open: false },
];

/** Map search text (design doc §3.17): a stash search that leaves maps with mods bad for this build dark. */
export function MapSearchBox(props: { disabled: boolean; xml: () => Promise<string> }) {
  const [mods, setMods] = useState<JudgedMapMod[] | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [avoid, setAvoid] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const search = useMemo(() => (mods ? mapSearch(mods, avoid) : null), [mods, avoid]);

  async function run() {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const r = await mapModsCheck(await props.xml());
      const judged = judgeMapMods(mapMods.mods, r);
      setMods(judged);
      setWarning(baseWarning(r.base));
      setAvoid(new Set(judged.filter((m) => m.level === "avoid").map((m) => m.id)));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string, on: boolean) {
    const next = new Set(avoid);
    if (on) next.add(id);
    else next.delete(id);
    setAvoid(next);
    setCopied(false);
  }

  async function copy(text: string) {
    setError("");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError("Couldn't copy: select the text and press Ctrl+C.");
    }
  }

  return (
    <>
      <h4>Search text for your maps</h4>
      <p className="muted small">
        Tries each map mod on your build and writes a search for your stash or map tab. Maps that light up have none of
        the ticked mods. Identify your maps first: an unidentified map always lights up.
      </p>
      <div className="actions">
        <button type="button" className={mods ? "secondary" : ""} onClick={run} disabled={props.disabled || busy}>
          {busy ? "Trying every map mod…" : mods ? "Try again" : "Find the mods to avoid"}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {warning && <p className="error">{warning}</p>}
      {mods && search && (
        <>
          {search.text ? (
            <>
              <div className="actions">
                <input
                  className="wide"
                  aria-label="Search text"
                  readOnly
                  value={search.text}
                  onFocus={(e) => e.target.select()}
                />
                <button type="button" onClick={() => copy(search.text)} disabled={search.tooLong}>
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className={search.tooLong ? "error" : "muted small"}>
                {search.text.length} of {SEARCH_LIMIT} characters
                {search.tooLong ? ": too long for the game, untick some mods." : ". In game, paste it into the search box."}
              </p>
              {search.also.length > 0 && (
                <p className="muted small">Also excluded, because the wording overlaps: {search.also.join("; ")}.</p>
              )}
            </>
          ) : (
            <p className="muted small">Nothing to avoid is ticked. Tick a mod below to exclude it.</p>
          )}
          {GROUPS.map((g) => {
            const list = mods.filter((m) => m.level === g.level);
            if (g.level === "unknown") list.sort((a, b) => Number(b.nightmare) - Number(a.nightmare));
            if (!list.length) return null;
            return (
              <details key={g.level} open={g.open}>
                <summary>
                  {g.title} ({list.length})
                </summary>
                {list.map((m) => (
                  <label key={m.id} className="small option">
                    <input type="checkbox" checked={avoid.has(m.id)} onChange={(e) => toggle(m.id, e.target.checked)} />
                    <span>
                      {m.id}
                      {m.nightmare && <span className="muted"> (tier 17)</span>}
                      {m.reasons.length > 0 && (
                        <span className="muted">
                          : {m.reasons.join("; ")}
                          {m.nightmare ? ", or worse" : ""}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </details>
            );
          })}
          <p className="muted small">
            Map mod list from{" "}
            <button type="button" className="link" onClick={() => openLink(mapMods.source)}>
              poe.re
            </button>
            , plus the 3.30 patch notes. A mod newer than the list isn't excluded.
          </p>
        </>
      )}
    </>
  );
}
