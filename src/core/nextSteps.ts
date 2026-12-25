import { change, pantheonAdvice, supportAdvice, type Analysis } from "./analysis";
import { freedPoints, passiveFindings, supportFindings, type CleanupResult } from "./cleanup";
import type { Game } from "./game";
import { avoidsDrawbacks, goalGain, type Goal, type Mode } from "./goals";
import { checkBuild, type Finding } from "./health";
import type { Price } from "./market";
import { dealsNoDamage, drawbacks, planPassives, type PassiveResult } from "./passives";
import type { Stats } from "./stats";
import { flaskAdvice, planUpgrades, type UpgradeResult } from "./upgrades";

/**
 * "What should I do next?" (design doc §3.20): the best few actions across
 * the panels, on one scale. Problems worth fixing first, then the goal's gain
 * against what each action costs, then tidying up that gains nothing measured.
 */

/** Tunable from real use. Costs are in "passive points": what one more level is worth paying. */
export const NEXT_STEPS = {
  limit: 5,
  /** Problems listed before the ranked actions; the health check has them all. */
  maxFixes: 2,
  /** At most this many actions of a kind while others are left, so one panel doesn't fill the list. */
  perKind: 2,
  /** An action gaining less than this (0.005 = +0.5%) isn't worth a place. */
  minGain: 0.005,
  /** One divine orb is about as much work as one more passive point. */
  pointsPerDivine: 1,
  /** An ascendancy point takes a trial. */
  ascendancyPoint: 1,
  /** An item that has to be 5- or 6-linked again to replace the current one. */
  linking: 3,
  /** A support gem whose price couldn't be loaded. */
  unknownPrice: 1,
  /** Chaos (PoE2: exalted) per divine when poe.ninja gives no rate. */
  divine: { poe1: 150, poe2: 300 } satisfies Record<Game, number>,
};

/** The panel that has the details. */
export type StepSource = "health" | "passives" | "upgrades" | "gems" | "cleanup";
type StepKind = "fix" | "passive" | "ascendancy" | "swap" | "item" | "flask" | "support" | "pantheon" | "cleanup";

export interface NextStep {
  /** Unique in the list. */
  id: string;
  kind: StepKind;
  source: StepSource;
  /** What to do, e.g. "Take Toxic Strikes". */
  title: string;
  detail: string;
  /** What it changes (0.1 = +10%); null when Path of Building measures no gain (fixes, cleanup). `dps` and `ehp` are missing when only the goal's gain is known. */
  gain: { goal: number; dps?: number; ehp?: number } | null;
  /** What it costs in words, except a price, which the UI formats. */
  cost: string;
  price?: Price;
  drawbacks: string[];
  /** For a trade link. */
  buy?: { type: "unique"; name: string; base: string } | { type: "gem"; name: string; level: number };
}

/** What the checks returned; a part that failed or doesn't apply to the game is left out. */
export interface NextStepInput {
  game: Game;
  goal: Goal;
  mode: Mode;
  level: number;
  /** The build as its Path of Building config is set, for the health check. */
  stats: Stats;
  passives?: PassiveResult;
  upgrades?: UpgradeResult;
  analysis?: Analysis;
  cleanup?: CleanupResult;
  uniquePrice?: (name: string, base: string) => Price | null;
  /** Null when gem prices couldn't be loaded. */
  gemPrice?: ((name: string, level: number) => Price | null) | null;
  divine: number | null;
}

/** Findings that make the other numbers wrong come first, then what stops the build working. */
const FIXES = ["minion-missing", "choices", "quest-rewards", "spirit", "attr-Str", "attr-Dex", "attr-Int", "mana-cost", "res-Fire", "res-Cold", "res-Lightning", "mana-sustain"];

const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;
const MAX_LEVEL = 100;

interface Ranked {
  step: NextStep;
  score: number;
  /** Only one action per key: two items for one slot can't both be worn. */
  key: string;
}

export function nextSteps(input: NextStepInput): NextStep[] {
  const { game, goal } = input;
  const ranked: Ranked[] = [];
  const divine = input.divine || NEXT_STEPS.divine[game];
  const priceEffort = (p: Price) => (p.chaos / divine) * NEXT_STEPS.pointsPerDivine;
  const add = (key: string, effort: number, step: NextStep) => {
    if (!step.gain || step.gain.goal < NEXT_STEPS.minGain) return;
    ranked.push({ key, step, score: step.gain.goal / (1 + effort) });
  };

  // Without damage from the main skill, every damage passive and support would look like it does nothing.
  const cleanup = input.cleanup && !dealsNoDamage(input.cleanup.base) ? input.cleanup : undefined;
  const dead = cleanup ? passiveFindings(cleanup).filter((p) => p.verdict === "dead" && !p.settingsOff) : [];
  // Points come from as few of them as an action needs, so what's left of one can pay for the next.
  const respec = { free: 0, names: [] as string[], queue: [...dead] };
  const respecPoints = () => respec.free + freedPoints(respec.queue);
  const takeRespec = (n: number): string[] => {
    const names = respec.free > 0 ? respec.names.slice(-1) : [];
    while (respec.free < n) {
      const p = respec.queue.shift()!;
      respec.free += p.points;
      names.push(p.name);
    }
    respec.free -= n;
    respec.names = names;
    return names;
  };

  if (input.passives) {
    const r = input.passives;
    const plan = planPassives(r, goal, 10, game);
    let spare = Math.max(0, plan.available - plan.used);
    let levels = Math.max(0, MAX_LEVEL - r.level);
    for (const p of plan.passives) {
      if (p.points > spare + respecPoints() + levels) continue;
      const fromSpare = Math.min(spare, p.points);
      const fromFreed = Math.min(respecPoints(), p.points - fromSpare);
      const toLevel = p.points - fromSpare - fromFreed;
      spare -= fromSpare;
      const from = fromFreed > 0 ? takeRespec(fromFreed) : [];
      levels -= toLevel;
      const how = [
        fromSpare > 0 && `${points(fromSpare)} you have to spend`,
        fromFreed > 0 && `${points(fromFreed)} from respeccing ${from.join(", ")} (${from.length === 1 ? "does" : "do"} nothing Path of Building measures)`,
        toLevel > 0 && `${points(toLevel)} from levelling`,
      ].filter(Boolean);
      add(`passive:${p.id}`, toLevel, {
        id: `passive:${p.id}`,
        kind: "passive",
        source: "passives",
        title: `Take ${p.name}`,
        detail: [p.lines.join("; "), p.via.length > 0 && `Path through: ${p.via.join(" → ")}`].filter(Boolean).join(". "),
        gain: { dps: p.dps, ehp: p.ehp, goal: p.score * p.points },
        cost: how.join(", "),
        drawbacks: p.drawbacks,
      });
    }
    for (const p of plan.ascendancy) {
      add("ascendancy", p.points * NEXT_STEPS.ascendancyPoint, {
        id: `ascendancy:${p.id}`,
        kind: "ascendancy",
        source: "passives",
        title: `Take ${p.name} (ascendancy)`,
        detail: p.lines.join("; "),
        gain: { dps: p.dps, ehp: p.ehp, goal: p.score * p.points },
        cost: `${p.points} ascendancy ${p.points === 1 ? "point" : "points"}`,
        drawbacks: p.drawbacks,
      });
    }
    for (const p of plan.swaps) {
      add(`swap:${p.name}`, 0, {
        id: `swap:${p.id}`,
        kind: "swap",
        source: "passives",
        title: `Change your ${p.name}`,
        detail: `To: ${p.lines.join("; ")}${p.replaces?.length ? `. Instead of: ${p.replaces.join("; ")}` : ""}`,
        gain: { dps: p.dps, ehp: p.ehp, goal: p.score },
        cost: "a respec",
        drawbacks: p.drawbacks,
      });
    }
  }

  if (input.upgrades && input.uniquePrice) {
    // The best per slot too, not only the best for the price: a big gain can be worth a big price.
    const plan = planUpgrades(input.upgrades, goal, input.uniquePrice);
    const seen = new Set<string>();
    for (const u of [...plan.best, ...plan.bySlot.flatMap((s) => s.upgrades)]) {
      const id = `item:${u.slotName}:${u.name}:${u.base}`;
      if (seen.has(id)) continue;
      seen.add(id);
      add(`slot:${u.slotName}`, priceEffort(u.price) + (u.needsLinks ? NEXT_STEPS.linking : 0), {
        id,
        kind: "item",
        source: "upgrades",
        title: `Buy ${u.name} for ${u.slot}`,
        detail: `${u.base}. Replaces ${u.replaces ?? "nothing (empty slot)"}.${u.needsLinks ? ` Its price is unlinked; yours has ${u.needsLinks} links.` : ""}`,
        gain: { dps: u.dps, ehp: u.ehp, goal: u.gain },
        cost: "",
        price: u.price,
        drawbacks: u.drawbacks,
        buy: { type: "unique", name: u.name, base: u.base },
      });
    }
  }

  if (input.upgrades) {
    const r = input.upgrades;
    for (const f of flaskAdvice(r, goal)) {
      if (!f.active) continue;
      const trial = r.flasks.find((t) => t.slot === f.slot);
      const slotName = trial?.slotName ?? f.slot;
      const mods = [f.prefix, f.suffix].filter((m) => m !== null);
      if (mods.length === 0) continue;
      add(`slot:${slotName}`, 0, {
        id: `flask:${slotName}`,
        kind: "flask",
        source: "upgrades",
        title: `Reroll ${f.slot}`,
        detail: `${f.flask}: best with ${mods.map((m) => m.lines.join("; ")).join(" and ")}. Keep its mods if you need them for speed, immunity or charges, which aren't counted.`,
        gain: { goal: f.improvement },
        cost: "crafting orbs for a magic flask",
        drawbacks: [],
      });
    }
  }

  if (input.analysis) {
    const a = input.analysis;
    const base = a[input.mode === "boss" ? "uber" : input.mode];
    const noDamage = dealsNoDamage(base);
    if (a.supports && !noDamage) {
      const priceOf = input.gemPrice ?? undefined;
      const advice = supportAdvice(a.supports, Infinity, priceOf);
      for (const b of advice.better) {
        const c = a.supports.candidates.find((x) => x.name === b.name)!;
        const after = { ...base, ...c.stats };
        const ehp = change(base.TotalEHP ?? 0, after.TotalEHP ?? 0);
        const costs = drawbacks(base, after);
        if (avoidsDrawbacks(goal) && costs.length > 0) continue;
        // A PoE2 support that isn't traded is cut from an uncut gem, which costs next to nothing.
        const cut = c.lineage === false;
        add("support", b.price ? priceEffort(b.price) : cut ? 0 : NEXT_STEPS.unknownPrice, {
          id: `support:${b.name}`,
          kind: "support",
          source: "gems",
          title: `Replace ${advice.replacing} with ${b.name}`,
          detail: `Support gem for your main skill${cut ? "" : `, at level ${b.level}`}.`,
          gain: { dps: b.gain, ehp, goal: goalGain(goal, b.gain, ehp) },
          cost: b.price ? "" : cut ? "an uncut support gem" : "price unknown",
          ...(b.price && { price: b.price, buy: { type: "gem" as const, name: b.name, level: b.level } }),
          drawbacks: costs,
        });
      }
    }
    for (const [which, group] of [["major", a.pantheonMajor], ["minor", a.pantheonMinor]] as const) {
      if (!group) continue;
      const p = pantheonAdvice(group, a.configured.TotalEHP ?? 0);
      if (!p.best) continue;
      add(`pantheon:${which}`, 0, {
        id: `pantheon:${which}`,
        kind: "pantheon",
        source: "gems",
        title: `Set your ${which} pantheon god to ${p.best.label}`,
        detail: p.current ? `Instead of ${group.options.find((o) => o.value === p.current)?.label ?? p.current}.` : "None is chosen.",
        gain: { dps: 0, ehp: p.gain, goal: noDamage ? p.gain : goalGain(goal, 0, p.gain) },
        cost: "free",
        drawbacks: [],
      });
    }
  }

  const steps = fixes(checkBuild(input.stats, input.level, game));
  ranked.sort((a, b) => b.score - a.score);
  const taken = new Set<string>();
  const kinds = new Map<StepKind, number>();
  const take = (perKind: number) => {
    for (const { key, step } of ranked) {
      if (steps.length >= NEXT_STEPS.limit) return;
      const n = kinds.get(step.kind) ?? 0;
      const buy = `buy:${step.buy?.name}`;
      if (n >= perKind || taken.has(key) || (step.buy && taken.has(buy))) continue;
      taken.add(key).add(step.buy ? buy : key);
      kinds.set(step.kind, n + 1);
      steps.push(step);
    }
  };
  take(NEXT_STEPS.perKind);
  // More of a kind only when the other checks leave room.
  take(Infinity);

  // Nothing measured to gain, but nothing to lose: only when there's room. Other skills' supports
  // stay in the cleanup panel, as Path of Building measures too little of them to act on first.
  const main = cleanup?.groups.find((g) => g.main)?.slot;
  for (const s of cleanup ? supportFindings(cleanup) : []) {
    if ((s.verdict !== "dead" && s.verdict !== "costly") || s.slot !== main) continue;
    steps.push({
      id: `cleanup:${s.name}`,
      kind: "cleanup",
      source: "cleanup",
      title: `Swap out ${s.name} (${s.slot})`,
      detail: s.text,
      gain: null,
      cost: "another support gem",
      drawbacks: [],
    });
  }
  return steps.slice(0, NEXT_STEPS.limit);
}

function fixes(findings: Finding[]): NextStep[] {
  return findings
    .filter((f) => f.severity === "warning" && FIXES.includes(f.id))
    .sort((a, b) => FIXES.indexOf(a.id) - FIXES.indexOf(b.id))
    .slice(0, NEXT_STEPS.maxFixes)
    .map((f) => ({
      id: `fix:${f.id}`,
      kind: "fix",
      source: "health",
      title: `Fix first: ${f.title}`,
      detail: f.detail,
      gain: null,
      cost: "",
      drawbacks: [],
    }));
}
