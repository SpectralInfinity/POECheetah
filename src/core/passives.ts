import { change } from "./analysis";
import { avoidsDrawbacks, goalGain, type Goal } from "./goals";
import { GAMES, type Game } from "./game";
import type { Stats } from "./stats";

/** One passive the engine calculated (design doc §3.1). */
export interface PassiveCandidate {
  /** PoB node id; a mastery appears once per effect it can take. */
  id: number;
  kind: "small" | "notable" | "keystone" | "mastery" | "ascendancy" | "swap";
  name: string;
  /** The node's (or mastery effect's) stat lines. */
  lines: string[];
  /** Passive points (ascendancy points for `ascendancy`, 0 for a mastery swap), the path included. */
  points: number;
  /** Unallocated nodes on the way, nearest to the node last. */
  via: string[];
  /** PoE2: the game's ids of the passives to allocate, the node itself last. */
  path?: string[];
  /** For a mastery swap: the effect it replaces. */
  replaces?: string[];
  /** The build's stats with the node and its path allocated. */
  stats: Stats;
}

/** What the engine's `passives` returns. */
export interface PassiveResult {
  before: Stats;
  level: number;
  pointsUsed: number;
  /** Points from outside levels and quests that PoB counts (e.g. from items). */
  extraPoints: number;
  ascendancyUsed: number;
  /** Names of the allocated keystones, notables and ascendancy nodes (missing from older engines). */
  allocated?: string[];
  candidates: PassiveCandidate[];
  masterySwaps: PassiveCandidate[];
  /** PoE2: the tree as the game's build planner names it (`buildFile.ts`). */
  planner?: PlannerTree;
}

export interface PlannerTree {
  /** The game's ascendancy id, e.g. "Monk3"; missing without an ascendancy. */
  ascendancy?: string;
  /** The passives taken, with their weapon set and the attribute or option chosen. */
  allocated: { id: string; weaponSet?: number; choice?: string }[];
}

export const ASCENDANCY_POINTS = 8;

/** Below this relative gain a passive isn't worth listing. */
const MIN_GAIN = 0.001;
/** Losing more than this share of life, effective HP, DPS or a max hit counts as a drawback. */
const SHARP_DROP = 0.05;

/** The biggest hit of each type the build survives (PoB's "Maximum Hit Taken"). */
const MAX_HITS = [
  { key: "PhysicalMaximumHitTaken", label: "Physical max hit" },
  { key: "FireMaximumHitTaken", label: "Fire max hit" },
  { key: "ColdMaximumHitTaken", label: "Cold max hit" },
  { key: "LightningMaximumHitTaken", label: "Lightning max hit" },
  { key: "ChaosMaximumHitTaken", label: "Chaos max hit" },
];

const RESISTS = [
  { key: "FireResist", label: "Fire res" },
  { key: "ColdResist", label: "Cold res" },
  { key: "LightningResist", label: "Lightning res" },
  { key: "ChaosResist", label: "Chaos res" },
];

const ATTRIBUTE: Record<string, string> = { Str: "Strength", Dex: "Dexterity", Int: "Intelligence" };

const pct = (x: number) => `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;

/** 31591 → "32k", 8123 → "8.1k", 950 → "950". */
const hit = (x: number) =>
  x >= 9950 ? `${Math.round(x / 1000)}k` : x >= 1000 ? `${(x / 1000).toFixed(1)}k` : `${Math.round(x)}`;

/**
 * What a change costs the build: a resist going down (PoB's resist is already
 * capped, so any drop is below cap or further below it), a sharp loss of
 * life, effective HP, DPS or any max hit (effective HP can rise while one
 * damage type gets through more easily, e.g. a body armour that replaces
 * physical-to-fire conversion), or an attribute requirement no longer met.
 */
export function drawbacks(before: Stats, after: Stats): string[] {
  const out: string[] = [];
  for (const { key, label } of RESISTS) {
    const a = before[key];
    const b = after[key];
    if (a !== undefined && b !== undefined && b <= a - 1) out.push(`${label} ${Math.round(a)}% → ${Math.round(b)}%`);
  }
  for (const [key, label] of [
    ["Life", "Life"],
    ["TotalEHP", "Effective HP"],
    ["CombinedDPS", "DPS"],
  ]) {
    const c = change(before[key] ?? 0, after[key] ?? 0);
    if (c < -SHARP_DROP) out.push(`${label} ${pct(c)}`);
  }
  for (const { key, label } of MAX_HITS) {
    const a = before[key];
    const b = after[key];
    if (a !== undefined && b !== undefined && a > 0 && change(a, b) < -SHARP_DROP) out.push(`${label} ${hit(a)} → ${hit(b)}`);
  }
  out.push(...unmetAttributes(before, after));
  return out;
}

/** Attribute requirements a change leaves unmet that were met before: something can't be worn or used. */
export function unmetAttributes(before: Stats, after: Stats): string[] {
  const out: string[] = [];
  for (const attr of ["Str", "Dex", "Int"]) {
    const req = after[`Req${attr}`];
    const had = (before[attr] ?? 0) >= (before[`Req${attr}`] ?? 0);
    if (req !== undefined && after[attr] !== undefined && after[attr] < req && had) {
      out.push(`${ATTRIBUTE[attr]} ${Math.round(after[attr])} of ${Math.round(req)} needed`);
    }
  }
  return out;
}

export interface PassiveAdvice extends PassiveCandidate {
  /** Relative DPS and effective HP change (0.1 = +10%). */
  dps: number;
  ehp: number;
  /** The goal's gain: per point for passives, total for a mastery swap. */
  score: number;
  drawbacks: string[];
  /** How many reachable nodes give exactly this (e.g. two identical small nodes). */
  count: number;
}

/** The main skill deals no damage in PoB (e.g. a link or aura skill). */
export const dealsNoDamage = (s: Stats) => !((s.CombinedDPS ?? 0) > 0);

function advise(before: Stats, c: PassiveCandidate, goal: Goal): PassiveAdvice {
  const dps = change(before.CombinedDPS ?? 0, c.stats.CombinedDPS ?? 0);
  const ehp = change(before.TotalEHP ?? 0, c.stats.TotalEHP ?? 0);
  // Without damage to rank by, every goal ranks by effective HP (as in the item check).
  const gain = dealsNoDamage(before) ? ehp : goalGain(goal, dps, ehp);
  return { ...c, dps, ehp, score: gain / Math.max(1, c.points), drawbacks: drawbacks(before, c.stats), count: 1 };
}

/**
 * Best first, only real gains; Balanced and Bossing drop anything with a drawback. One
 * entry per node (a mastery keeps its best effect), and one per identical
 * choice: the same stats for the same points elsewhere on the tree, or the
 * same effect swapped onto either of two masteries of a kind (the best kept).
 */
function rank(before: Stats, list: PassiveCandidate[], goal: Goal, limit: number): PassiveAdvice[] {
  const best = new Map<number, PassiveAdvice>();
  for (const c of list) {
    const a = advise(before, c, goal);
    if (a.score * Math.max(1, a.points) < MIN_GAIN) continue;
    if (avoidsDrawbacks(goal) && a.drawbacks.length > 0) continue;
    const seen = best.get(a.id);
    if (!seen || a.score > seen.score) best.set(a.id, a);
  }
  const alike = new Map<string, PassiveAdvice>();
  for (const a of best.values()) {
    const key = JSON.stringify([a.kind, a.name, a.lines, a.points]);
    const seen = alike.get(key);
    if (!seen) alike.set(key, a);
    else {
      const keep = a.score > seen.score ? a : seen;
      alike.set(key, { ...keep, count: seen.count + 1 });
    }
  }
  return [...alike.values()].sort((a, b) => b.score - a.score || a.points - b.points).slice(0, limit);
}

export interface PassivePlan {
  /** The main skill deals no damage in PoB (e.g. a link or aura skill), so damage can't be ranked. */
  noDamage: boolean;
  /** Passive points spent, and available at this level with every quest done. */
  used: number;
  available: number;
  ascendancyUsed: number;
  /** Next passives by gain per point. */
  passives: PassiveAdvice[];
  /** Ascendancy notables within the free ascendancy points. */
  ascendancy: PassiveAdvice[];
  /** Other effects for allocated masteries (no points, only a respec). */
  swaps: PassiveAdvice[];
}

export function planPassives(r: PassiveResult, goal: Goal, limit = 10, game: Game = "poe1"): PassivePlan {
  const main = r.candidates.filter((c) => c.kind !== "ascendancy");
  const asc = r.candidates.filter((c) => c.kind === "ascendancy");
  return {
    noDamage: dealsNoDamage(r.before),
    used: r.pointsUsed,
    available: Math.max(0, Math.min(r.level, 100) - 1) + GAMES[game].questPoints + r.extraPoints,
    ascendancyUsed: r.ascendancyUsed,
    passives: rank(r.before, main, goal, limit),
    ascendancy: rank(r.before, asc, goal, 3),
    swaps: rank(r.before, r.masterySwaps, goal, 3),
  };
}
