import { useState } from "react";
import { buildFile, buildFileTitle } from "../core/buildFile";
import type { Game } from "../core/game";
import { goalLabel, type Goal, type Mode } from "../core/goals";
import { ASCENDANCY_POINTS, planPassives, type PassiveAdvice, type PassivePlan, type PassiveResult } from "../core/passives";
import { message, MODE_TEXT, signed } from "./format";
import { saveBuildFile } from "./pob";

const KIND_LABEL: Record<PassiveAdvice["kind"], string> = {
  small: "",
  notable: "notable",
  keystone: "keystone",
  mastery: "mastery",
  ascendancy: "ascendancy",
  swap: "mastery",
};


/** "+3.5% DPS per point · +7% DPS, +0.4% effective HP" (per point only when the path costs more than one). */
function gainText(p: PassiveAdvice, goal: Goal): string {
  const totals = `${signed(p.dps)} DPS, ${signed(p.ehp)} effective HP`;
  if (p.points <= 1) return totals;
  const perPoint =
    goal === "damage" ? "DPS per point" : goal === "defence" ? "effective HP per point" : "per point (DPS and EHP averaged)";
  return `${signed(p.score)} ${perPoint} · ${totals}`;
}

function PassiveItem({ p, goal, unit = "point" }: { p: PassiveAdvice; goal: Goal; unit?: string }) {
  return (
    <li className={p.drawbacks.length ? "passive warn" : "passive"}>
      <div>
        <strong>{p.name}</strong>
        {KIND_LABEL[p.kind] && <span className="muted small"> {KIND_LABEL[p.kind]}</span>}
        {p.count > 1 && (
          <span className="muted small">
            {" "}
            · {p.kind === "swap" ? `fits ${p.count} of your masteries` : `${p.count} like this within reach`}
          </span>
        )}
        {p.points > 0 && (
          <span className="muted small">
            {" "}
            · {p.points} {unit}
            {p.points > 1 ? "s" : ""}
          </span>
        )}
      </div>
      <div className="small gain">{gainText(p, goal)}</div>
      {p.replaces && <div className="muted small">Instead of: {p.replaces.join("; ")}</div>}
      <div className="muted small">{p.lines.join("; ")}</div>
      {p.via.length > 0 && <div className="muted small">Path through: {p.via.join(" → ")}</div>}
      {p.drawbacks.length > 0 && <div className="small drawback">Costs: {p.drawbacks.join(", ")}</div>}
    </li>
  );
}

/** Saves the tree and this list for PoE2's in-game build planner (design doc §3.22). */
function SendToGame({ build, plan, result, goal }: { build: string; plan: PassivePlan; result: PassiveResult; goal: Goal }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const file = buildFile(build, plan, result.planner, (p) => gainText(p, goal));
  if (!file) return null;

  async function save() {
    setBusy(true);
    setSaved("");
    setError("");
    try {
      setSaved(await saveBuildFile(build, JSON.stringify(file, null, 2)));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="actions">
        <button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Show these in PoE2"}
        </button>
      </div>
      <p className="muted small">
        Saves your tree and this list for PoE2's own Build Planner, which highlights them on the passive tree. Save again
        after the list changes.
      </p>
      {saved && (
        <p className="small" role="status">
          Saved. In PoE2, open the passive tree and choose "{buildFileTitle(build)}" in the Build Planner menu at the top
          left. Hover a highlighted passive for its rank and gain. File: {saved}
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function NextPassives(props: {
  /** The saved build's name. */
  build: string;
  game: Game;
  mainSkill: string | null;
  goal: Goal;
  mode: Mode;
  disabled: boolean;
  onRun: (mode: Mode) => Promise<PassiveResult>;
}) {
  const { goal, mode } = props;
  const [results, setResults] = useState<Partial<Record<Mode, PassiveResult>>>({});
  const [resultId, setResultId] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const r = await props.onRun(mode);
      setResults((all) => ({ ...all, [mode]: r }));
      setResultId((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const result = results[mode];
  const plan = result && planPassives(result, goal, 10, props.game);
  const ascFree = plan ? ASCENDANCY_POINTS - plan.ascendancyUsed : 0;
  return (
    <section className="panel">
      <h3>Next passives · {goalLabel(goal)}</h3>
      {!plan && (
        <>
          <p className="muted small">
            Calculates every passive next to your tree, and every notable and keystone up to 4 points away (the path
            included), with Path of Building, {MODE_TEXT[mode]}. Balanced and Bossing never suggest a passive that
            lowers a resistance or costs much life. Takes up to a minute on a big build.
          </p>
          <div className="actions">
            <button type="button" onClick={run} disabled={props.disabled || busy}>
              {busy ? "Calculating passives…" : "Find passives"}
            </button>
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {plan && (
        <>
          <p className="muted small">
            {plan.used} of {plan.available} points spent (level {result.level}, every quest done)
            {plan.available > plan.used ? ` · ${plan.available - plan.used} to spend` : ""}. Calculated {MODE_TEXT[mode]}.
          </p>
          {plan.noDamage && goal !== "defence" && (
            <p className="small">
              Your main skill{props.mainSkill ? ` (${props.mainSkill})` : ""} deals no damage in Path of Building, so
              passives are ranked by defence only. To rank damage, choose your damage skill as the main skill in Path of
              Building and paste the code again.
            </p>
          )}
          {plan.passives.length === 0 ? (
            <p className="small">No passive within reach improves this goal{goal === "balanced" ? " without a cost" : ""}.</p>
          ) : (
            <ol className="passives">
              {plan.passives.map((p) => (
                <PassiveItem key={`${p.id}`} p={p} goal={goal} />
              ))}
            </ol>
          )}
          {plan.swaps.length > 0 && (
            <>
              <h4>Better mastery effects (no points, only a respec)</h4>
              <ul className="passives">
                {plan.swaps.map((p) => (
                  <PassiveItem key={`s${p.id}`} p={p} goal={goal} />
                ))}
              </ul>
            </>
          )}
          {ascFree > 0 && plan.ascendancy.length > 0 && (
            <>
              <h4>
                Ascendancy ({plan.ascendancyUsed} of {ASCENDANCY_POINTS} points used; for your next {props.game === "poe1" ? "labyrinth" : "ascendancy trial"})
              </h4>
              <ul className="passives">
                {plan.ascendancy.map((p) => (
                  <PassiveItem key={`a${p.id}`} p={p} goal={goal} unit="ascendancy point" />
                ))}
              </ul>
            </>
          )}
          {/* Remounted when the list changes, so "Saved" always means the list shown. */}
          <SendToGame key={`${mode}-${goal}-${resultId}`} build={props.build} plan={plan} result={result} goal={goal} />
          <div className="actions">
            <button type="button" className="link" onClick={run} disabled={props.disabled || busy}>
              {busy ? "Calculating…" : "Calculate again"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
