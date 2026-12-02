import { useMemo, useState } from "react";
import atlasData from "../data/atlas-3.30.0c.json";
import { buildPlan, buildStyle, contentFit, farmingPlan, PROGRESSION_330, type AtlasData, type BuildStyle } from "../core/atlas";
import { message } from "./format";
import { skills } from "./pob";

const DATA = atlasData as unknown as AtlasData;
const BUDGETS = [20, 60, 150];

/** Atlas tree advisor (design doc §3.16): sourced plans by goal and points, matched to the build's style. */
export function AtlasPanel(props: { disabled: boolean; xml: () => Promise<string> }) {
  const [style, setStyle] = useState<BuildStyle | null>(null);
  const [goal, setGoal] = useState<"progression" | "farming">("progression");
  const [budget, setBudget] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      const s = await skills(await props.xml());
      setStyle(buildStyle(s.skills.map((x) => x.name)));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const plan = style && (goal === "progression" ? PROGRESSION_330 : farmingPlan(style));
  const steps = useMemo(() => (plan ? buildPlan(DATA, plan.steps, budget) : []), [plan, budget]);
  const spent = steps.length ? steps[steps.length - 1].pointsAfter : 0;
  const fit = style ? contentFit(style) : [];

  return (
    <section className="panel">
      <h3>Atlas plan</h3>
      <p className="muted small">
        Which Atlas passives to take first, for finishing the Atlas or for farming content that suits your build. The tree is GGG's{" "}
        {DATA.version} data; Path of Building doesn't model the Atlas, so this is advice, not a calculation.
      </p>
      {!style && (
        <div className="actions">
          <button type="button" onClick={start} disabled={props.disabled || busy}>
            {busy ? "Reading your skills…" : "Plan my Atlas"}
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {style && plan && (
        <>
          <div className="actions goal">
            {(["progression", "farming"] as const).map((g) => (
              <button key={g} type="button" className={g === goal ? "" : "secondary"} onClick={() => setGoal(g)}>
                {g === "progression" ? "Finish the Atlas" : "Farm"}
              </button>
            ))}
            {BUDGETS.map((b) => (
              <button key={b} type="button" className={b === budget ? "" : "secondary"} onClick={() => setBudget(b)}>
                {b} points
              </button>
            ))}
          </div>
          <h4>{plan.title}</h4>
          <ol className="small">
            {steps.map((s) => (
              <li key={s.step.label}>
                <strong>{s.step.label}</strong> <span className="muted">({s.pointsAfter} points so far)</span>: {s.step.why}
                <ul>
                  {s.notables.map((n) => (
                    <li key={n.id}>
                      {n.name} <span className="muted">({n.cost} {n.cost === 1 ? "point" : "points"} with travel)</span>
                      <div className="muted">{n.stats.join(" ")}</div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="small">
            {spent} of {budget} points used
            {budget - spent > 0 ? `; spend the other ${budget - spent} on more notables in the same clusters or on masteries next to them.` : "."}
          </p>
          <h4>Content for your build</h4>
          <p className="small">
            {style === "close-range"
              ? "Your build kills mostly around itself (Righteous Fire), so content where monsters come to you suits it best."
              : "No close-range damage skill found, so most content suits your build about equally."}{" "}
            Best: {fit.filter((f) => f.score === fit[0].score).map((f) => f.tag).join(", ")}. Weakest:{" "}
            {fit.filter((f) => f.score === fit[fit.length - 1].score).map((f) => `${f.tag} (${f.text})`).join(", ")}.
          </p>
          <p className="muted small">
            Source: {plan.source}. Points include travel nodes and leave masteries out. The app can't read your current Atlas tree
            yet, so it plans from an empty tree; check the notables against the in-game tree.
          </p>
        </>
      )}
    </section>
  );
}
