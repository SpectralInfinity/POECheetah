import { useState } from "react";
import { mapCheck, readiness, THRESHOLDS_330, type ContentVerdict, type MapCheck, type Verdict } from "../core/readiness";
import { message } from "./format";
import { MapSearchBox } from "./MapSearch";
import { readinessCheck } from "./pob";

const CLASS: Record<Verdict, string> = { ready: "fixed", slow: "info", unknown: "info", risky: "warning", "not ready": "critical" };
const LABEL: Record<Verdict, string> = { ready: "Ready", slow: "Slow", unknown: "Can't judge damage", risky: "Risky", "not ready": "Not ready" };
const MAP_CLASS: Record<MapCheck["decision"], string> = { run: "fixed", careful: "warning", skip: "critical" };

/** Endgame readiness (design doc §3.15): a verdict per content, and run-or-skip for a copied map. */
export function ReadinessPanel(props: { disabled: boolean; xml: () => Promise<string> }) {
  const [verdicts, setVerdicts] = useState<ContentVerdict[] | null>(null);
  const [map, setMap] = useState<MapCheck | null>(null);
  const [mapText, setMapText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(withMap: boolean) {
    setBusy(withMap ? "Trying the map's mods…" : "Checking maps and bosses…");
    setError("");
    try {
      const r = await readinessCheck(await props.xml(), withMap ? mapText : undefined);
      setVerdicts(readiness(r, THRESHOLDS_330));
      setMap(withMap ? mapCheck(r) : null);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel">
      <h3>Endgame readiness</h3>
      <p className="muted small">
        Your build against tier 16 and juiced maps, pinnacle and uber bosses, with situational assumptions cleared.
        Damage-over-time skills are scored per cast for maps (DPS × burn duration) and by DPS for bosses. Survival uses
        Path of Building's own boss attacks and map mods.
      </p>
      <div className="actions">
        <button type="button" className={verdicts ? "secondary" : ""} onClick={() => run(false)} disabled={props.disabled || !!busy}>
          {busy || (verdicts ? "Check again" : "Check my build")}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {verdicts && (
        <ul className="findings">
          {verdicts.map((v) => (
            <li key={v.content} className={CLASS[v.verdict]}>
              <strong>
                {v.content}: {LABEL[v.verdict]}
              </strong>
              {v.reasons.map((r) => (
                <div key={r} className="small">
                  {r}
                </div>
              ))}
              {v.notes.map((n) => (
                <div key={n} className="muted small">
                  {n}
                </div>
              ))}
              <div className="muted small">Thresholds: {v.source}.</div>
            </li>
          ))}
        </ul>
      )}

      <h4>Check a map</h4>
      <p className="muted small">Hover a map in game, press Ctrl+C, and paste it here.</p>
      <textarea
        rows={5}
        value={mapText}
        onChange={(e) => setMapText(e.target.value)}
        placeholder={"Item Class: Maps\nRarity: Rare\n…\nPlayers have 60% less Recovery Rate of Life and Energy Shield"}
      />
      <div className="actions">
        <button type="button" onClick={() => run(true)} disabled={props.disabled || !!busy || !mapText.trim()}>
          Run it or skip it?
        </button>
      </div>
      {map && (
        <ul className="findings">
          <li className={MAP_CLASS[map.decision]}>
            <strong>{map.text}</strong>
            {map.mods.map((m) => (
              <div key={m.line} className="small">
                {m.line}: <span className="muted">{m.note}</span>
              </div>
            ))}
          </li>
        </ul>
      )}
      <MapSearchBox disabled={props.disabled || !!busy} xml={props.xml} />
      {verdicts && (
        <p className="muted small">
          Limits: Path of Building doesn't model boss mechanics (ground effects, adds, phases), assumes you hit the target
          all the time, and doesn't know how well you dodge. Thresholds for {THRESHOLDS_330.league} were checked{" "}
          {THRESHOLDS_330.checked}.
        </p>
      )}
    </section>
  );
}
