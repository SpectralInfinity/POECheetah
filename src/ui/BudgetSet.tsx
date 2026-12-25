import { useState } from "react";
import { findBudgetSet, type BudgetSet, type SetPiece, type SetTrial } from "../core/budgetSet";
import { GAMES, type Game } from "../core/game";
import { goalLabel, type Goal, type Mode } from "../core/goals";
import { formatPrice, tradeUrl, uniqueQuery } from "../core/market";
import type { UpgradeResult } from "../core/upgrades";
import { message, signed } from "./format";
import { openLink, type UniqueMarket } from "./market";

export type TrySetsFn = (mode: Mode, sets: SetPiece[][]) => Promise<SetTrial[]>;

/** The best set of uniques for what the player can spend, in the order to put them on (design doc §3.21). */
export function BudgetSetFinder(props: {
  game: Game;
  result: UpgradeResult;
  market: UniqueMarket;
  league: string;
  goal: Goal;
  mode: Mode;
  disabled: boolean;
  onTrySets: TrySetsFn;
}) {
  const { game, result, market, league, goal, mode } = props;
  const { divine, prices } = market;
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<"base" | "divine">("base");
  const [found, setFound] = useState<{ set: BudgetSet; budget: number; goal: Goal; result: UpgradeResult } | null>(null);
  const [tried, setTried] = useState<number | null>(null);
  const [error, setError] = useState("");
  const budget = Number(amount.trim().replace(",", ".")) * (unit === "divine" && divine ? divine : 1);
  const price = (chaos: number) => formatPrice(chaos, divine, game);

  async function find() {
    setError("");
    setTried(0);
    try {
      const set = await findBudgetSet(
        result,
        goal,
        { price: (n, b) => prices.price(n, b), linkedPrice: (n, b, links) => prices.linkedPrice(n, b, links) },
        budget,
        async (sets) => {
          const trials = await props.onTrySets(mode, sets);
          setTried((n) => (n ?? 0) + sets.length);
          return trials;
        },
      );
      setFound({ set, budget, goal, result });
    } catch (e) {
      setError(message(e));
    } finally {
      setTried(null);
    }
  }

  // Another goal or a new calculation makes the last set out of date.
  const shown = found && found.goal === goal && found.result === result ? found : null;
  const busy = tried !== null;

  return (
    <>
      <h4>Best set for a budget</h4>
      <p className="muted small">
        Finds the uniques that together do the most for {goalLabel(goal)}, and the order to put them on. One item can make up
        for what another costs, so whole sets are calculated. Takes up to a minute.
      </p>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          if (budget > 0 && !busy && !props.disabled) find();
        }}
      >
        <label className="small">
          I can spend{" "}
          <input className="budget" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount to spend" />
        </label>
        <select value={unit} onChange={(e) => setUnit(e.target.value as "base" | "divine")} aria-label="Currency to spend">
          <option value="base">{GAMES[game].currency.name}</option>
          {divine && <option value="divine">divine</option>}
        </select>
        <button type="submit" disabled={props.disabled || busy || !(budget > 0)}>
          {busy ? "Working…" : "Find the best set"}
        </button>
      </form>
      {busy && <p className="muted small">Trying sets with Path of Building… {tried ? `${tried.toLocaleString("en-US")} so far` : ""}</p>}
      {error && <p className="error">{error}</p>}
      {shown && !busy && <Found {...shown} price={price} game={game} league={league} />}
    </>
  );
}

function Found({ set, budget, price, game, league }: { set: BudgetSet; budget: number; price: (c: number) => string; game: Game; league: string }) {
  const unlinked = set.unlinked > 0 && (
    <p className="muted small">
      Left out: {set.unlinked} {set.unlinked === 1 ? "unique" : "uniques"} for a slot where your item has 5 or 6 links, because poe.ninja lists none
      linked like it.
    </p>
  );
  if (set.steps.length === 0) {
    return (
      <>
        <p className="small">No unique or set of uniques for {price(budget)} or less improves this goal by 1% or more an item.</p>
        {unlinked}
      </>
    );
  }
  return (
    <>
      <p className="small set-total">
        <strong className="gain">
          {signed(set.dps)} DPS, {signed(set.ehp)} effective HP
        </strong>{" "}
        for ~{price(set.cost)} of your {price(budget)}.
        {set.single && ` The best single item, ${set.single.name}, gives ${signed(set.single.gain)} for this goal; the set gives ${signed(set.gain)}.`}
      </p>
      {set.drawbacks.length > 0 && <p className="small set-total drawback">With the whole set on: {set.drawbacks.join(", ")}</p>}
      {set.removed.length > 0 && <p className="small set-total drawback">Leaves empty: {set.removed.join(", ")} (the new weapon doesn't allow what's there now)</p>}
      <ol className="passives" aria-label="Order to put them on">
        {set.steps.map((s, i) => (
          <li key={s.slot} className={s.withNext ? "passive warn" : "passive"}>
            <div>
              <strong>{s.slot}:</strong> {s.name} <span className="muted small">{s.base}</span>
            </div>
            <div className="small">
              ~{price(s.price.chaos)}
              {s.price.note && <span className="muted"> ({s.price.note})</span>}
              {s.price.thin && <span className="muted"> (few listed, price uncertain)</span>}{" "}
              <button type="button" className="link" onClick={() => tradeUrl(game, league, uniqueQuery(s.name, s.base)).then(openLink).catch(() => {})}>
                Trade
              </button>
            </div>
            <div className="small gain">
              {i === 0 ? "With it on" : "With these on"}: {signed(s.dps)} DPS, {signed(s.ehp)} effective HP
            </div>
            <div className="muted small">Replaces {s.replaces ?? "nothing (empty slot)"}</div>
            {s.withNext && <div className="small drawback">You can't meet the requirements yet: put it on together with the next one.</div>}
            {!s.withNext && i < set.steps.length - 1 && s.drawbacks.length > 0 && (
              <div className="small drawback">Until the next ones are on: {s.drawbacks.join(", ")}</div>
            )}
          </li>
        ))}
      </ol>
      {unlinked}
      <p className="muted small">
        Uniques only: rares have no set price. A build with a life or mana flask keeps one. Path of Building counts flasks as always active and gives
        no worth to movement speed or ailment immunity, so check what you'd lose.
      </p>
    </>
  );
}
