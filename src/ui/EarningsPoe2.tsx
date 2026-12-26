import { useCallback, useEffect, useState } from "react";
import { earnedSeries, holdingsSnapshot, poe2SnapshotLeague, readHolding, setHolding, valueHoldings, type Holding } from "../core/holdings";
import { income, type Snapshot } from "../core/stash";
import { memorySnapshotStore, sqlSnapshotStore, type SnapshotStore } from "../data/snapshots";
import { isTauri, openDb } from "../data/db";
import { money } from "./account";
import { message } from "./format";
import { IncomeFigures } from "./IncomeFigures";
import { loadPoe2Prices, type Poe2Prices } from "./market";
import { savedCharacters, savedLogPath, useRunTracker } from "./runTracker";
import { useClipboardText } from "./useClipboardText";

const LIST_KEY = (league: string) => `poecheetah.holdings.poe2.${league}`;
const readList = (league: string): Holding[] => {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY(league)) ?? "[]");
  } catch {
    return [];
  }
};

/**
 * PoE2 earnings (design doc §3.5): the player copies their currency in game,
 * the app prices it with poe.ninja and works out income per hour and per map.
 * Give it `key={league}`: each league has its own list.
 */
export function EarningsPoe2({ league, active }: { league: string; /** On screen, so prices are worth loading. */ active: boolean }) {
  const [store, setStore] = useState<SnapshotStore | null>(null);
  const [list, setList] = useState<Holding[]>(() => readList(league));
  const [prices, setPrices] = useState<Poe2Prices | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [watch, setWatch] = useState(false);
  const [name, setName] = useState("");
  const [count, setCount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => setStore(isTauri() ? sqlSnapshotStore(await openDb()) : memorySnapshotStore()))().catch((e) => setError(message(e)));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LIST_KEY(league), JSON.stringify(list));
    } catch {
      // The list then lasts until the app closes.
    }
  }, [league, list]);

  const refresh = useCallback(async () => {
    if (store && league) setSnapshots(await store.list(poe2SnapshotLeague(league)));
  }, [store, league]);
  useEffect(() => {
    refresh().catch((e) => setError(message(e)));
  }, [refresh]);

  const wanted = (active || watch) && league !== "";
  useEffect(() => {
    if (!wanted) return;
    let stopped = false;
    loadPoe2Prices(league).then(
      (p) => !stopped && setPrices(p),
      (e) => !stopped && setError(message(e)),
    );
    return () => {
      stopped = true;
    };
  }, [wanted, league]);

  const path = savedLogPath();
  const { session, load: loadLog } = useRunTracker(path, savedCharacters(), active && path !== "", "poe2");
  useEffect(() => {
    if (active && path) void loadLog(true);
  }, [active, path, loadLog]);

  useClipboardText(watch, (text) => {
    const h = readHolding(text, Date.now());
    if (!h || (!h.stacks && !prices?.byName.has(h.name))) return;
    setList((old) => setHolding(old, h));
    setNote(`Counted ${h.count.toLocaleString()}× ${h.name}.`);
  });

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const add = () => {
    setList((old) => setHolding(old, { name: name.trim(), count: Math.max(0, Math.round(Number(count))), at: Date.now() }));
    setName("");
    setCount("");
  };

  const snapshot = () =>
    run(async () => {
      const latest = await loadPoe2Prices(league);
      setPrices(latest);
      const s = holdingsSnapshot(league, valueHoldings(list, latest.byName), Date.now());
      if (s.tabs.length === 0) throw new Error("poe.ninja has no price for anything on your list.");
      await store!.add(s);
      await refresh();
    });

  const lines = valueHoldings(list, prices?.byName ?? new Map());
  const earned = earnedSeries(snapshots);
  const show = (amount: number) => money(amount, prices?.divine ?? null, "poe2");

  return (
    <section className="panel">
      <h3>Earnings</h3>
      <p className="muted small">
        What your currency is worth, and what you earn per hour and per map, priced with poe.ninja. Path of Exile 2
        doesn't let apps read your stash, so you copy the currency you want counted.
      </p>
      <ol className="small">
        <li>Turn on counting, then in game point at each stack in your stash and press Ctrl+C.</li>
        <li>Press "Save snapshot".</li>
        <li>After some maps, copy the stacks that changed and save another. The difference is what you earned.</li>
      </ol>

      <div className="actions">
        <label className="small">
          <input type="checkbox" checked={watch} onChange={(e) => (setWatch(e.target.checked), setNote(""))} /> Count what I copy
        </label>
        <button type="button" onClick={snapshot} disabled={busy || !store || !league || list.length === 0}>
          Save snapshot
        </button>
      </div>
      {!league && <p className="muted small">Choose a league first.</p>}
      {note && (
        <p className="small" role="status">
          {note}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {prices && prices.skipped.length > 0 && (
        <p className="muted small">poe.ninja had no prices for: {prices.skipped.join(", ")}.</p>
      )}

      {lines.length > 0 && (
        <table className="scenarios small">
          <thead>
            <tr>
              <th>Item</th>
              <th>Count</th>
              <th>Worth</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.name}>
                <td>{l.name}</td>
                <td>{l.count.toLocaleString()}</td>
                <td>{l.value !== null ? show(l.value) : prices ? "No price" : ""}</td>
                <td>
                  <button type="button" className="link" aria-label={`Remove ${l.name}`} onClick={() => setList((old) => old.filter((h) => h.name !== l.name))}>
                    remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input list="poe2-priced-items" value={name} onChange={(e) => setName(e.target.value)} placeholder="Or type an item" aria-label="Item to count" />
        <datalist id="poe2-priced-items">{[...(prices?.byName.keys() ?? [])].map((n) => <option key={n} value={n} />)}</datalist>
        <input type="number" min="0" step="1" value={count} onChange={(e) => setCount(e.target.value)} placeholder="Count" aria-label="How many" />
        <button type="submit" className="secondary" disabled={!name.trim() || count === ""}>
          Set count
        </button>
      </form>

      {snapshots.length > 0 && (
        <div className="compare">
          <IncomeFigures
            game="poe2"
            covers="your list"
            snapshots={snapshots}
            earned={earned}
            income={income(earned, session?.runs ?? [])}
            divine={prices?.divine ?? null}
            onRemove={(id) => void run(async () => (await store!.remove(id), await refresh()))}
          />
          <p className="muted small">
            An item's first count is its starting point, not income. Used up all of something? Set its count to 0.
            Trading and price changes count too. A gap of over 4 hours between snapshots is time away, so the hourly
            figure needs two snapshots in one play session.{!path && " Set the game log in the Run tracker to see income per map."}
          </p>
        </div>
      )}
    </section>
  );
}
