import { change } from "./analysis";
import { avoidsDrawbacks, goalGain, type Goal } from "./goals";
import type { Price } from "./market";
import { dealsNoDamage, drawbacks, unmetAttributes } from "./passives";
import type { Stats } from "./stats";
import { MAX_LOSS, MIN_GAIN, MIN_PRICE, type UniqueTrial, type UpgradeResult } from "./upgrades";

/**
 * Budget upgrade sets (design doc §3.21): the uniques that together gain the
 * goal the most for what the player can spend, and the order to put them on.
 * Items change each other's worth (one raises the resistance another costs),
 * so every set is calculated whole by Path of Building; this file only picks
 * which sets to try.
 */

/** One item of a set, as the engine takes it. */
export interface SetPiece {
  name: string;
  base: string;
  slotName: string;
}

/** What the engine's `itemSets` returns for one set. */
export interface SetTrial {
  /** Missing when the items can't be worn together. */
  stats?: Stats;
  /** Slots the set empties (an off hand a two-handed weapon doesn't allow). */
  removed: string[];
}

export type TrySets = (sets: SetPiece[][]) => Promise<SetTrial[]>;

/** Search effort: Path of Building takes about 5 ms a set, so a search is seconds. */
export const BUDGET_SET = {
  maxItems: 8,
  /** Candidates kept by gain, and by gain for the price. */
  perRanking: 25,
  perSlot: 4,
  /** Items kept because they raise resistances or attributes others cost. */
  fixers: 6,
  /** Slots tried per item (its best ones): a flask fits five. */
  slotsPerItem: 2,
  /** Sets extended each round: the best, the best for their price, and ones another item may still put right. */
  keepBest: 6,
  keepCheap: 4,
  keepBroken: 4,
  /** Rounds of improving the best set found. */
  passes: 4,
};

export interface SetPrices {
  price: (name: string, base: string) => Price | null;
  /** The price with at least that many links, for a slot that holds a 5- or 6-link now. */
  linkedPrice: (name: string, base: string, links: number) => Price | null;
}

interface Candidate extends UniqueTrial {
  price: Price;
}

interface Judged {
  dps: number;
  ehp: number;
  gain: number;
  drawbacks: string[];
  /** Requirements not met: something can't be worn like this. */
  unmet: string[];
  /** Fine for the goal as it is. */
  ok: boolean;
  removed: string[];
}

export interface SetStep {
  name: string;
  base: string;
  slot: string;
  replaces: string | null;
  price: Price;
  /** With this item and the ones before it on. */
  dps: number;
  ehp: number;
  /** What's worse than now until the next items are on (or for good, on the last step). */
  drawbacks: string[];
  /** It can't be worn until the next item is on too: put them on together. */
  withNext: boolean;
}

export interface BudgetSet {
  /** In the order to put them on; empty when nothing affordable helps. */
  steps: SetStep[];
  cost: number;
  dps: number;
  ehp: number;
  gain: number;
  drawbacks: string[];
  /** Slots left empty by the set. */
  removed: string[];
  /** The best single item for the same money, when the set has more than one. */
  single: { name: string; slot: string; gain: number } | null;
  /** Items left out because nobody sells them with the links the slot has now. */
  unlinked: number;
  noDamage: boolean;
}

/** Slots whose items may be worn twice (two of the same ring). Same flasks don't add up; many jewels are limited to one. */
const mayRepeat = (slotName: string) => /^(Ring|Weapon) /.test(slotName);

/** Flasks Path of Building gives no worth to, so a set would swap out every one of them. */
const RECOVERY = ["Life Flask", "Mana Flask"];
/** A build that has a life (or mana) flask keeps one, in the set or in a slot the set leaves alone. */
function keepsRecovery(r: UpgradeResult, set: SetPiece[]): boolean {
  const changed = new Set(set.map((c) => c.slotName));
  return RECOVERY.every((kind) => {
    const holding = r.slots.filter((s) => s.item?.includes(kind));
    return holding.length === 0 || holding.some((s) => !changed.has(s.slotName)) || set.some((c) => c.base.includes(kind));
  });
}

const RESIST_TOTALS = ["FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal"];
const raises = (before: Stats, after: Stats, keys: string[]) => keys.reduce((n, k) => n + Math.max(0, (after[k] ?? 0) - (before[k] ?? 0)), 0);

const pieceKey = (p: SetPiece) => `${p.slotName}|${p.name}|${p.base}`;
const setKey = (set: SetPiece[]) => set.map(pieceKey).sort().join("\n");
const costOf = (set: Candidate[]) => set.reduce((n, c) => n + c.price.chaos, 0);

export async function findBudgetSet(
  r: UpgradeResult,
  goal: Goal,
  prices: SetPrices,
  budget: number,
  trySets: TrySets,
): Promise<BudgetSet> {
  const { before } = r;
  const noDamage = dealsNoDamage(before);
  const gainOf = (dps: number, ehp: number) => (noDamage ? ehp : goalGain(goal, dps, ehp));

  const judge = (t: SetTrial): Judged | null => {
    if (!t.stats) return null;
    const dps = change(before.CombinedDPS ?? 0, t.stats.CombinedDPS ?? 0);
    const ehp = change(before.TotalEHP ?? 0, t.stats.TotalEHP ?? 0);
    const costs = drawbacks(before, t.stats);
    const unmet = unmetAttributes(before, t.stats);
    const ok = dps >= -MAX_LOSS && ehp >= -MAX_LOSS && unmet.length === 0 && !(avoidsDrawbacks(goal) && costs.length > 0);
    return { dps, ehp, gain: gainOf(dps, ehp), drawbacks: costs, unmet, ok, removed: t.removed };
  };

  const tried = new Map<string, Judged | null>();
  /** Calculates the sets not calculated yet. */
  const calculate = async (sets: Candidate[][]) => {
    const fresh = new Map<string, Candidate[]>();
    for (const s of sets) if (!tried.has(setKey(s))) fresh.set(setKey(s), s);
    if (fresh.size === 0) return;
    const results = await trySets([...fresh.values()].map((s) => s.map(({ name, base, slotName }) => ({ name, base, slotName }))));
    [...fresh.keys()].forEach((k, i) => tried.set(k, results[i] ? judge(results[i]) : null));
  };
  const get = (s: Candidate[]) => tried.get(setKey(s)) ?? null;
  /** Every item has to earn its place, as a single one has to be worth buying. */
  const score = (s: Candidate[]) => (get(s)?.gain ?? -Infinity) - MIN_GAIN * s.length;
  const better = (a: Candidate[], b: Candidate[]) => score(b) - score(a) || costOf(a) - costOf(b);

  const { pool, unlinked } = candidates(r, goal, gainOf, prices, budget);
  const fits = (s: Candidate[], c: Candidate) =>
    s.every((x) => x.slotName !== c.slotName && (x.name !== c.name || mayRepeat(c.slotName))) &&
    costOf(s) + c.price.chaos <= budget &&
    keepsRecovery(r, [...s, c]);

  const { maxItems, keepBest, keepCheap, keepBroken } = BUDGET_SET;
  let best: Candidate[] = [];
  let bestScore = 0;
  const consider = (sets: Candidate[][]) => {
    let improved = false;
    for (const s of sets) {
      if (!get(s)?.ok) continue;
      if (score(s) > bestScore + 1e-9 || (best.length > 0 && Math.abs(score(s) - bestScore) <= 1e-9 && costOf(s) < costOf(best))) {
        best = s;
        bestScore = score(s);
        improved = true;
      }
    }
    return improved;
  };

  /** Every way to add an item to a set of `from`, calculated. */
  const grow = async (from: Candidate[][]) => {
    const next = new Map<string, Candidate[]>();
    for (const s of from) {
      if (s.length >= maxItems) continue;
      for (const c of pool) if (fits(s, c)) next.set(setKey([...s, c]), [...s, c]);
    }
    const sets = [...next.values()];
    await calculate(sets);
    return sets;
  };
  /** The sets worth growing further. */
  const promising = (sets: Candidate[][]) => {
    const wearable = sets.filter((s) => get(s)).sort(better);
    const ok = wearable.filter((s) => get(s)!.ok);
    const perPrice = (s: Candidate[]) => get(s)!.gain / Math.max(MIN_PRICE, costOf(s));
    return [
      ...new Set([
        ...ok.slice(0, keepBest),
        ...[...ok].sort((a, b) => perPrice(b) - perPrice(a)).slice(0, keepCheap),
        ...wearable.filter((s) => !get(s)!.ok).slice(0, keepBroken),
      ]),
    ];
  };

  // Grow the most promising sets one item at a time.
  let single: BudgetSet["single"] = null;
  let frontier: Candidate[][] = [[]];
  for (let stale = 0; stale < 2 && frontier.length > 0; ) {
    const first = frontier[0].length === 0;
    const sets = await grow(frontier);
    stale = consider(sets) ? 0 : stale + 1;
    if (first && best.length === 1) single = { name: best[0].name, slot: best[0].slot, gain: get(best)!.gain };
    frontier = promising(sets);
  }

  // Growing can commit to an item too early: drop each item in turn and grow again by up to two, while that helps.
  for (let pass = 0; pass < BUDGET_SET.passes && best.length > 0; pass++) {
    const shorter = best.map((_, i) => best.filter((_c, j) => j !== i)).filter((s) => s.length > 0 && keepsRecovery(r, s));
    await calculate(shorter);
    const swapped = await grow([best, ...shorter]);
    const again = await grow(promising(swapped));
    if (!consider([...shorter, ...swapped, ...again])) break;
  }

  if (best.length === 0) {
    return { steps: [], cost: 0, dps: 0, ehp: 0, gain: 0, drawbacks: [], removed: [], single: null, unlinked, noDamage };
  }
  await calculate(subsets(best));
  const end = get(best)!;
  return {
    steps: order(best, get),
    cost: costOf(best),
    dps: end.dps,
    ehp: end.ehp,
    gain: end.gain,
    drawbacks: end.drawbacks,
    removed: end.removed,
    single: best.length > 1 ? single : null,
    unlinked,
    noDamage,
  };
}

/** The items worth combining: the best alone, the best for their price, each slot's best, and ones that make room for others. */
function candidates(r: UpgradeResult, goal: Goal, gainOf: (dps: number, ehp: number) => number, prices: SetPrices, budget: number) {
  const { before } = r;
  const slots = new Map(r.slots.map((s) => [s.slotName, s]));
  const worn = r.slots.map((s) => s.item ?? "");
  const unlinked = new Set<string>();
  const all: (Candidate & { gain: number })[] = [];
  for (const t of r.uniques) {
    if (t.level > r.level) continue;
    if (!mayRepeat(t.slotName) && worn.some((w) => w.startsWith(`${t.name},`))) continue;
    const links = slots.get(t.slotName)?.links ?? 0;
    const price = links >= 5 ? prices.linkedPrice(t.name, t.base, links) : prices.price(t.name, t.base);
    if (!price && links >= 5) unlinked.add(t.name);
    if (!price || price.chaos > budget) continue;
    const gain = gainOf(change(before.CombinedDPS ?? 0, t.stats.CombinedDPS ?? 0), change(before.TotalEHP ?? 0, t.stats.TotalEHP ?? 0));
    all.push({ ...t, price, gain });
  }

  const keep = new Map<string, Candidate>();
  const perItem = new Map<string, number>();
  const take = (list: typeof all, n: number) => {
    let taken = 0;
    for (const c of list) {
      if (taken >= n) return;
      const item = `${c.name}|${c.base}`;
      if (!keep.has(pieceKey(c))) {
        if ((perItem.get(item) ?? 0) >= BUDGET_SET.slotsPerItem) continue;
        perItem.set(item, (perItem.get(item) ?? 0) + 1);
        keep.set(pieceKey(c), c);
      }
      taken++;
    }
  };
  const byGain = all.filter((c) => c.gain >= MIN_GAIN).sort((a, b) => b.gain - a.gain || a.price.chaos - b.price.chaos);
  take(byGain, BUDGET_SET.perRanking);
  const perPrice = (c: (typeof all)[number]) => c.gain / Math.max(MIN_PRICE, c.price.chaos);
  take([...byGain].sort((a, b) => perPrice(b) - perPrice(a)), BUDGET_SET.perRanking);
  for (const s of r.slots) take(byGain.filter((c) => c.slotName === s.slotName), BUDGET_SET.perSlot);
  for (const keys of [...(avoidsDrawbacks(goal) ? [RESIST_TOTALS] : []), ["Str"], ["Dex"], ["Int"]]) {
    const raised = (c: Candidate) => raises(before, c.stats, keys);
    take(all.filter((c) => c.gain > -0.05 && raised(c) > 0).sort((a, b) => raised(b) - raised(a) || a.price.chaos - b.price.chaos), BUDGET_SET.fixers);
  }
  return { pool: [...keep.values()], unlinked: unlinked.size };
}

/** Every non-empty part of a set (at most 2^8). */
function subsets(set: Candidate[]): Candidate[][] {
  return Array.from({ length: 2 ** set.length - 1 }, (_, i) => set.filter((_c, j) => ((i + 1) >> j) & 1));
}

/**
 * The order to buy and put the items on: never one that can't be worn yet if
 * there's a way round it, then as few steps as possible that leave the build
 * worse in some way, then the most gain while saving up for the rest.
 */
function order(set: Candidate[], get: (s: Candidate[]) => Judged | null): SetStep[] {
  const full = 2 ** set.length - 1;
  const part = (mask: number) => set.filter((_, j) => (mask >> j) & 1);
  const wearable = (mask: number) => {
    const j = get(part(mask));
    return j !== null && j.unmet.length === 0;
  };
  type Path = { blocked: number; rough: number; value: number; items: number[] };
  const paths: (Path | undefined)[] = [{ blocked: 0, rough: 0, value: 0, items: [] }];
  for (let mask = 1; mask <= full; mask++) {
    const here = get(part(mask));
    for (let j = 0; j < set.length; j++) {
      if (!((mask >> j) & 1)) continue;
      const from = paths[mask ^ (1 << j)]!;
      const earlier = mask === 1 << j ? 0 : (get(part(mask ^ (1 << j)))?.gain ?? 0);
      const path: Path = {
        blocked: from.blocked + (wearable(mask) ? 0 : 1),
        rough: from.rough + (here?.ok ? 0 : 1),
        value: from.value + earlier * Math.max(MIN_PRICE, set[j].price.chaos),
        items: [...from.items, j],
      };
      const seen = paths[mask];
      const d = seen ? path.blocked - seen.blocked || path.rough - seen.rough || seen.value - path.value : -1;
      if (d < 0) paths[mask] = path;
    }
  }
  let mask = 0;
  return paths[full]!.items.map((j) => {
    mask |= 1 << j;
    const c = set[j];
    const here = get(part(mask));
    return {
      name: c.name,
      base: c.base,
      slot: c.slot,
      replaces: c.replaces ?? null,
      price: c.price,
      dps: here?.dps ?? 0,
      ehp: here?.ehp ?? 0,
      drawbacks: here?.drawbacks ?? [],
      withNext: !wearable(mask),
    };
  });
}
