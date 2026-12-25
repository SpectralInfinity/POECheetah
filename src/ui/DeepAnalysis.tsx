import { useState } from "react";
import { change, pantheonAdvice, supportAdvice, type Analysis, type PantheonGroup } from "../core/analysis";
import type { Game } from "../core/game";
import type { Mode } from "../core/goals";
import { formatPrice, gemPrice, gemQuery, lineageQuery, tradeUrl, type NinjaItemLine, type Price } from "../core/market";
import { formatStat, type Stats } from "../core/stats";
import { message, MODE_TEXT, pct } from "./format";
import { loadGemPrices, loadLineagePrices, openLink } from "./market";

export function DeepAnalysis(props: { game: Game; mode: Mode; league: string; disabled: boolean; onRun: (mode: Mode) => Promise<Analysis> }) {
  const [result, setResult] = useState<{ analysis: Analysis; mode: Mode; gems: GemPrices } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      const mode = props.mode;
      const league = props.league;
      const [analysis, gems] = await Promise.all([
        props.onRun(mode),
        league
          ? (props.game === "poe2" ? loadLineagePrices(league).then(lineagePrices) : loadGemPrices(league).then(poe1GemPrices)).then(
              (g) => ({ ...g, league, error: "" }),
              (e) => ({ priceOf: null, divine: null, league, error: message(e) }),
            )
          : Promise.resolve({ priceOf: null, divine: null, league, error: "No league chosen" }),
      ]);
      setResult({ analysis, mode, gems });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const a = result?.analysis;
  const dps = (s: Stats) => s.CombinedDPS ?? 0;
  const ehp = (s: Stats) => s.TotalEHP ?? 0;
  return (
    <section className="panel">
      <h3>{props.game === "poe1" ? "Honest DPS, bosses, gems and pantheon" : "Honest DPS, bosses and gems"}</h3>
      {!a && (
        <>
          <p className="muted small">
            Recalculates your build without situational assumptions, against uber bosses
            {props.game === "poe1" ? ", with each pantheon" : ""} and with other support gems (priced on poe.ninja). Takes up to a minute on a big build.
          </p>
          <div className="actions">
            <button type="button" onClick={run} disabled={props.disabled || busy}>
              {busy ? "Analysing…" : "Analyse"}
            </button>
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      {a && result && (
        <>
          <table className="scenarios">
            <thead>
              <tr>
                <th />
                <th>Combined DPS</th>
                <th>Effective HP</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>As configured (enemy: {a.enemyIsBoss})</td>
                <td>{formatStat("number", dps(a.configured))}</td>
                <td>{formatStat("number", ehp(a.configured))}</td>
              </tr>
              <tr>
                <td>Without situational assumptions</td>
                <td>
                  {formatStat("number", dps(a.conservative))} <span className="muted">{pct(change(dps(a.configured), dps(a.conservative)))}</span>
                </td>
                <td>{formatStat("number", ehp(a.conservative))}</td>
              </tr>
              <tr>
                <td>Against uber pinnacle bosses, without those assumptions</td>
                <td>
                  {formatStat("number", dps(a.uber))} <span className="muted">{pct(change(dps(a.configured), dps(a.uber)))}</span>
                </td>
                <td>{formatStat("number", ehp(a.uber))}</td>
              </tr>
            </tbody>
          </table>
          {a.cleared.length > 0 && (
            <details>
              <summary className="small">Assumptions turned off ({a.cleared.length})</summary>
              <ul className="small">
                {a.cleared.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          )}
          <Supports game={props.game} analysis={a} mode={result.mode} gems={result.gems} />
          {a.pantheonMajor && <Pantheon title="Major god" group={a.pantheonMajor} ehp={ehp(a.configured)} />}
          {a.pantheonMinor && <Pantheon title="Minor god" group={a.pantheonMinor} ehp={ehp(a.configured)} />}
          <div className="actions">
            <button type="button" className="link" onClick={run} disabled={props.disabled || busy}>
              {busy ? "Analysing…" : result.mode !== props.mode ? "Analyse again for the settings above" : "Analyse again"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const poe1GemPrices = ({ gems, divine }: { gems: NinjaItemLine[]; divine: number | null }) => ({
  priceOf: (name: string, level: number) => gemPrice(gems, name, level),
  divine,
});

const lineagePrices = ({ lineage, divine }: { lineage: Map<string, number>; divine: number | null }) => ({
  priceOf: (name: string): Price | null => {
    const price = lineage.get(name);
    return price === undefined ? null : { chaos: price, thin: false };
  },
  divine,
});

interface GemPrices {
  /** A support's price; null when prices couldn't be loaded. */
  priceOf: ((name: string, level: number) => Price | null) | null;
  divine: number | null;
  league: string;
  error: string;
}

function Supports({ game, analysis, mode, gems }: { game: Game; analysis: Analysis; mode: Mode; gems: GemPrices }) {
  if (!analysis.supports) return <p className="muted small">No support gems to rank for the main skill.</p>;
  const priced = gems.priceOf !== null;
  const advice = supportAdvice(analysis.supports, 5, gems.priceOf ?? undefined);
  return (
    <div>
      <h4>Support gems</h4>
      <p className="muted small">Ranked {MODE_TEXT[mode]}.</p>
      {advice.better.length === 0 ? (
        <p className="small">No support {priced ? "sold this league " : ""}beats your current links.</p>
      ) : (
        <ul className="changes">
          {advice.better.map((b) => (
            <li key={b.name} className="up">
              Replace {advice.replacing} with {b.name}: {pct(b.gain)} DPS
              {b.price && (
                <>
                  {" "}
                  for ~{formatPrice(b.price.chaos, gems.divine, game)}
                  {b.price.note && <span className="muted"> ({b.price.note})</span>}
                  {b.price.thin && <span className="muted"> (few listed)</span>}{" "}
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      tradeUrl(game, gems.league, game === "poe2" ? lineageQuery(b.name) : gemQuery(b.name, b.level))
                        .then(openLink)
                        .catch(() => {})
                    }
                  >
                    Trade
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {advice.unobtainable.length > 0 && (
        <p className="muted small">
          Left out, nobody sells them in {gems.league} (no poe.ninja listing): {advice.unobtainable.join(", ")}.
        </p>
      )}
      {!priced && (
        <p className="muted small">
          Gem prices unavailable ({gems.error}){game === "poe1" ? "; gems that no longer drop may be listed" : ""}.
        </p>
      )}
      {game === "poe2" && (
        <p className="muted small">Supports without a price are cut from an uncut support gem; only lineage supports are traded.</p>
      )}
      <p className="muted small">
        What each current support is worth:{" "}
        {advice.worth.map((w) => `${w.name} ${Math.round(w.loss * 100)}%`).join(" · ")}. Candidates at their highest
        normal level, quality 0.
      </p>
    </div>
  );
}

function Pantheon(props: { title: string; group: PantheonGroup; ehp: number }) {
  const advice = pantheonAdvice(props.group, props.ehp);
  let text: string;
  if (advice.noDifference) text = "None of them changes your effective HP or max hits; choose by their other effects.";
  else if (advice.best && advice.gain > 0.005) text = `${advice.best.label} gives ${pct(advice.gain)} effective HP over your current choice.`;
  else text = "Your current choice is already the best for effective HP.";
  return (
    <p className="small">
      <strong>{props.title}:</strong> {text}
    </p>
  );
}
