import { useEffect, useRef, useState } from "react";
import type { Analysis } from "../core/analysis";
import type { CleanupResult } from "../core/cleanup";
import type { Game } from "../core/game";
import { goalLabel, type Goal, type Mode } from "../core/goals";
import { formatPrice, gemQuery, lineageQuery, tradeUrl, uniqueQuery } from "../core/market";
import { nextSteps, type NextStep, type StepSource } from "../core/nextSteps";
import { dealsNoDamage, type PassiveResult } from "../core/passives";
import type { Stats } from "../core/stats";
import type { UpgradeResult } from "../core/upgrades";
import { message, MODE_TEXT, signed } from "./format";
import { loadSupportPrices, loadUniqueMarket, openLink, type SupportPrices, type UniqueMarket } from "./market";
import type { ScreenId } from "./screens";

/** Where each action's details are; the health check is on the same screen as this list. */
const DETAILS: Record<StepSource, { screen: ScreenId; panel: string } | null> = {
  health: null,
  passives: { screen: "improve", panel: "Next passives" },
  upgrades: { screen: "improve", panel: "Item upgrades" },
  gems: { screen: "improve", panel: "Honest DPS" },
  cleanup: { screen: "improve", panel: "Build cleanup" },
};

interface Found {
  league: string;
  passives?: PassiveResult;
  upgrades?: UpgradeResult;
  market?: UniqueMarket;
  analysis?: Analysis;
  gems?: SupportPrices;
  cleanup?: CleanupResult;
  /** Checks that failed, with why: the list is made from the others. */
  failed: { what: string; why: string }[];
}

/** "What should I do next?": one button, the best few actions across the panels (design doc §3.20). */
export function NextStepsPanel(props: {
  game: Game;
  goal: Goal;
  mode: Mode;
  league: string;
  level: number;
  stats: Stats;
  mainSkill: string | null;
  disabled: boolean;
  onPassives: (mode: Mode) => Promise<PassiveResult>;
  onUpgrades: (mode: Mode, uniques: string[]) => Promise<UpgradeResult>;
  onAnalyse: (mode: Mode) => Promise<Analysis>;
  onCleanup: () => Promise<CleanupResult>;
  onScreen: (s: ScreenId) => void;
}) {
  const { game, goal, mode, league } = props;
  const [results, setResults] = useState<Partial<Record<Mode, Found>>>({});
  const [busy, setBusy] = useState("");
  // Another tier or build replaces this panel: don't start the checks that are left.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  async function run() {
    const found: Found = { league, failed: [] };
    const checks: { what: string; doing: string; go: () => Promise<void> }[] = [
      {
        what: "passives",
        doing: "Trying passives…",
        go: async () => {
          found.passives = await props.onPassives(mode);
        },
      },
      {
        what: "item upgrades",
        doing: "Trying every priced unique in your slots…",
        go: async () => {
          if (!league) throw new Error("choose a league for prices first");
          const market = await loadUniqueMarket(league, game);
          found.upgrades = await props.onUpgrades(mode, market.prices.names());
          found.market = market;
        },
      },
      {
        what: game === "poe1" ? "support gems and pantheon" : "support gems",
        doing: game === "poe1" ? "Trying support gems and pantheon gods…" : "Trying support gems…",
        go: async () => {
          [found.analysis, found.gems] = await Promise.all([props.onAnalyse(mode), loadSupportPrices(league, game)]);
        },
      },
      // Built on PoE1's rules (design doc §3.18).
      ...(game === "poe1"
        ? [
            {
              what: "build cleanup",
              doing: "Looking for passives and gems that do nothing…",
              go: async () => {
                found.cleanup = await props.onCleanup();
              },
            },
          ]
        : []),
    ];
    for (const [i, c] of checks.entries()) {
      if (gone.current) return;
      setBusy(`${i + 1} of ${checks.length}: ${c.doing}`);
      try {
        await c.go();
      } catch (e) {
        found.failed.push({ what: c.what, why: message(e) });
      }
    }
    if (gone.current) return;
    setResults((all) => ({ ...all, [mode]: found }));
    setBusy("");
  }

  const found = results[mode];
  const divine = found?.market?.divine ?? found?.gems?.divine ?? null;
  const steps =
    found &&
    nextSteps({
      game,
      goal,
      mode,
      level: props.level,
      stats: props.stats,
      passives: found.passives,
      upgrades: found.upgrades,
      analysis: found.analysis,
      cleanup: found.cleanup,
      uniquePrice: found.market && ((n, b) => found.market!.prices.price(n, b)),
      gemPrice: found.gems?.priceOf,
      divine,
    });
  const noDamage = goal !== "defence" && dealsNoDamage(props.stats);

  return (
    <section className="panel">
      <h3>What should I do next? · {goalLabel(goal)}</h3>
      {!found && (
        <p className="muted small">
          Checks passives, items, support gems{game === "poe1" ? ", pantheon and build cleanup" : ""} together and lists the five best things to
          do now: problems first, then what gains most for its cost. Takes up to a few minutes on a big build.
        </p>
      )}
      {found && steps && (
        <>
          {noDamage && (
            <p className="small">
              Your main skill{props.mainSkill ? ` (${props.mainSkill})` : ""} deals no damage in Path of Building, so only effective HP counts here.
              Choose your damage skill under Main skill below to rank damage.
            </p>
          )}
          {steps.length === 0 ? (
            <p className="small">Nothing found that improves this goal{found.failed.length > 0 ? " in the checks that worked" : ""}.</p>
          ) : (
            <ol className="passives next-steps">
              {steps.map((s) => (
                <Step key={s.id} s={s} game={game} league={found.league} divine={divine} onScreen={props.onScreen} />
              ))}
            </ol>
          )}
          {found.failed.map((f) => (
            <p key={f.what} className="error small">
              Left out {f.what}: {f.why}
            </p>
          ))}
          <p className="muted small">
            Calculated {MODE_TEXT[mode]}, each action on its own.{found.market ? ` Prices from poe.ninja (${found.league}).` : ""} To compare costs, a
            divine orb counts as much as one more passive point.
          </p>
        </>
      )}
      <div className="actions">
        <button type="button" className={found ? "secondary" : ""} onClick={run} disabled={props.disabled || busy !== ""}>
          {busy ? "Checking…" : found ? "Check again" : "Show my next steps"}
        </button>
        {busy && (
          <span className="muted small" role="status">
            {busy}
          </span>
        )}
      </div>
    </section>
  );
}

function Step({ s, game, league, divine, onScreen }: { s: NextStep; game: Game; league: string; divine: number | null; onScreen: (s: ScreenId) => void }) {
  const details = DETAILS[s.source];
  const { buy, gain, price } = s;
  const shown = (x: number | undefined, label: string) => (x !== undefined && Math.abs(x) >= 0.0005 ? [`${signed(x)} ${label}`] : []);
  const totals = gain && [...shown(gain.dps, "DPS"), ...shown(gain.ehp, "effective HP")].join(", ");
  function trade() {
    if (!buy) return;
    const query = buy.type === "unique" ? uniqueQuery(buy.name, buy.base) : game === "poe2" ? lineageQuery(buy.name) : gemQuery(buy.name, buy.level);
    tradeUrl(game, league, query).then(openLink).catch(() => {});
  }
  return (
    <li className={s.drawbacks.length || s.kind === "fix" ? "passive warn" : "passive"}>
      <div>
        <strong>{s.title}</strong>
      </div>
      {gain && <div className="small gain">{totals || `About ${signed(gain.goal)} for your goal`}</div>}
      {(price || s.cost) && (
        <div className="small">
          Cost: {price ? `~${formatPrice(price.chaos, divine, game)}` : s.cost}
          {price?.note && <span className="muted"> ({price.note})</span>}
          {price?.thin && <span className="muted"> (few listed, price uncertain)</span>}{" "}
          {buy && (
            <button type="button" className="link" onClick={trade}>
              Trade
            </button>
          )}
        </div>
      )}
      {s.drawbacks.length > 0 && <div className="small drawback">Costs you: {s.drawbacks.join(", ")}</div>}
      <div className="muted small">
        {s.detail}{" "}
        {details && (
          <button type="button" className="link" onClick={() => onScreen(details.screen)}>
            More in {details.panel}
          </button>
        )}
      </div>
    </li>
  );
}
