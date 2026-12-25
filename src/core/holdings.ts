import { readItemHeader } from "./itemCheck";
import type { Snapshot } from "./stash";

// PoE2 earnings (design doc §3.5). GGG offers no way to read a PoE2 stash, so
// the player copies the stacks that count (Ctrl+C in game) and the app keeps
// the list, prices it, and turns its value over time into income.

/** One line of the player's list: a currency or another item that poe.ninja prices by name. */
export interface Holding {
  name: string;
  count: number;
  /** When it was last copied or typed (ms). */
  at: number;
}

const EQUIPMENT_RARITY = /^(Normal|Magic|Rare|Unique)$/;

/**
 * What a copied item adds to the list. Null when it isn't an item, or is gear.
 * `stacks` tells currency from things like skill gems, which only count when
 * they have a price.
 */
export function readHolding(text: string, at: number): (Holding & { stacks: boolean }) | null {
  const header = readItemHeader(text);
  if (!header) return null;
  // "Stack Size: 1,234/5000": the thousands separator follows the computer's language.
  const stack = text.match(/^Stack Size:\s*([^/\r\n]+)\//m)?.[1].replace(/\D/g, "");
  if (!stack && EQUIPMENT_RARITY.test(header.rarity)) return null;
  return { name: header.name, count: stack ? Number(stack) : 1, at, stacks: Boolean(stack) };
}

/** The list with one line's count set. Copying a stack again replaces its count, so nothing counts twice. */
export function setHolding(list: Holding[], { name, count, at }: Holding): Holding[] {
  const next = { name, count, at };
  return list.some((h) => h.name === name) ? list.map((h) => (h.name === name ? next : h)) : [...list, next];
}

export interface ValuedHolding extends Holding {
  /** In exalted orbs; null when poe.ninja has no price. */
  value: number | null;
}

/** The list with prices, most valuable first. */
export function valueHoldings(list: Holding[], prices: Map<string, number>): ValuedHolding[] {
  return list
    .map((h) => {
      const unit = prices.get(h.name);
      return { ...h, value: unit === undefined ? null : unit * h.count };
    })
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name));
}

/** Both games have a "Standard" league, so PoE2's snapshots go under a name of their own. */
export const poe2SnapshotLeague = (league: string) => `poe2/${league}`;

/** The list's value as a snapshot, one entry per item. Items without a price are left out, not counted as zero. */
export function holdingsSnapshot(league: string, lines: ValuedHolding[], at: number): Snapshot {
  const tabs = lines.flatMap((l, index) => (l.value === null ? [] : [{ index, name: l.name, chaos: l.value }]));
  return { at, league: poe2SnapshotLeague(league), total: tabs.reduce((s, t) => s + t.chaos, 0), tabs };
}

/**
 * Snapshots (oldest first) with totals that move only by what was earned: each
 * item compares with its own last count. An item's first count is its starting
 * point, because the player may have owned it all along, and one taken off the
 * list or without a price that day isn't a loss.
 */
export function earnedSeries(snapshots: Snapshot[]): Snapshot[] {
  const known = new Map<string, number>();
  let total = 0;
  return [...snapshots]
    .sort((a, b) => a.at - b.at)
    .map((s, i) => {
      if (i === 0) total = s.total;
      for (const { name, chaos } of s.tabs) {
        const before = known.get(name);
        if (before !== undefined) total += chaos - before;
        known.set(name, chaos);
      }
      return { ...s, total };
    });
}
