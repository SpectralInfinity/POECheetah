import type { Stats } from "./stats";

// Endgame readiness (design doc §3.15): a verdict per content from the
// engine's `readiness` call, which runs the build in conservative mode
// against map monsters, PoB's pinnacle and uber boss presets, PoB's named
// boss skills, red map mods, and optionally a copied map.

export interface BossSkillResult {
  name: string;
  damageType: string;
  pinnacle: Stats;
  uber: Stats;
}

export interface MapModResult {
  key: string;
  slot?: string;
  line?: string;
  stats: Stats;
}

export interface CopiedMapMod {
  line: string;
  key: string;
  slot?: string;
  curse?: string;
  /** False when PoB lists the mod but doesn't calculate it (reflect) or doesn't know it. */
  modelled: boolean;
}

export interface CopiedMap {
  tier?: number;
  mods: CopiedMapMod[];
  /** Mod lines PoB doesn't know at all. */
  unmatched: string[];
  each: MapModResult[];
  all: Stats;
  base: Stats;
}

export interface ReadinessResult {
  /** Conservative mode against map monsters (not a boss). */
  mapping: Stats;
  /** PoB's Guardian/Pinnacle boss preset. */
  pinnacle: Stats;
  /** PoB's Uber pinnacle boss preset. */
  uber: Stats;
  bossSkills: BossSkillResult[];
  /** Common red map mods, one at a time, against map monsters. */
  mapMods: MapModResult[];
  /** "of Smothering" and "of Exposure" together, as juiced maps roll. */
  juiced: Stats;
  map?: CopiedMap | null;
}

export interface DpsBand {
  ready: number;
  slow: number;
}

/** What a boss skill means for a verdict: one you must survive, one you avoid, or not a hit. */
export type BossSkillRole = "tank" | "avoid" | "skip";

export interface Thresholds {
  league: string;
  /** When the figures and their sources were last checked. */
  checked: string;
  /** Damage per cast against map monsters (see `mappingScore`). */
  t16: DpsBand;
  juiced: DpsBand;
  mapSource: string;
  /** PoB's Guardian/Pinnacle preset DPS. */
  pinnacle: DpsBand;
  pinnacleSource: string;
  /** PoB's Uber preset DPS. */
  uber: DpsBand;
  uberSource: string;
  bossSkills: Record<string, BossSkillRole>;
  /** Hits a skill lands before you can step out (PoB: Maven's memory game is three). */
  hitsNeeded: Record<string, number>;
  bossSkillSource: string;
}

// Checked 2026-11-28. GGG publishes no DPS requirement; the uber figure is a
// community rule of thumb, the others are Cheetah's own estimates and say so.
export const THRESHOLDS_330: Thresholds = {
  league: "3.30",
  checked: "2026-11-28",
  t16: { ready: 1_000_000, slow: 300_000 },
  juiced: { ready: 3_000_000, slow: 1_000_000 },
  mapSource: "Cheetah's estimate (no published 3.30 figure found)",
  pinnacle: { ready: 2_000_000, slow: 500_000 },
  pinnacleSource: "Cheetah's estimate on PoB's Guardian/Pinnacle preset (no published 3.30 figure found)",
  uber: { ready: 6_000_000, slow: 3_000_000 },
  uberSource:
    "Community rule of thumb on PoB's Uber preset: about 3M bare minimum, 3–6M comfortable (timesaver.gg uber DPS guide, 3.29)",
  bossSkills: {
    "Shaper Ball": "tank",
    "Shaper Slam": "tank",
    "Exarch Ball": "tank",
    "Eater Beam": "tank",
    "Maven Fireball": "tank",
    "Atziri Flameblast": "avoid",
    "Sirus Meteor": "avoid",
    "Maven Memory Game": "avoid",
    "Shaper Beam": "skip",
    "Cortex Ground Degen": "skip",
  },
  hitsNeeded: { "Maven Memory Game": 3 },
  bossSkillSource: "PoB's boss skill presets and their notes (Data/BossSkills.lua)",
};

/** "unknown": PoB calculates no damage for the main skill, so there is no DPS to judge. */
export type Verdict = "ready" | "slow" | "unknown" | "risky" | "not ready";

const ORDER: Verdict[] = ["ready", "slow", "unknown", "risky", "not ready"];
const worst = (a: Verdict, b: Verdict): Verdict => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

export interface ContentVerdict {
  content: string;
  verdict: Verdict;
  /** The numbers that decided it, worst first. */
  reasons: string[];
  /** Things to know that don't change the verdict. */
  notes: string[];
  source: string;
}

const n = (s: Stats | undefined, key: string) => s?.[key] ?? 0;
const short = (x: number) =>
  x >= 1e6 ? `${(x / 1e6).toFixed(x >= 1e7 ? 0 : 1)}M` : x >= 1e3 ? `${Math.round(x / 1e3)}k` : `${Math.round(x)}`;

/** True when nearly all the main skill's damage is its own damage over time (a burn or other debuff). */
export function isDotSkill(s: Stats): boolean {
  const total = n(s, "CombinedDPS");
  return total > 0 && n(s, "TotalDot") >= total * 0.9;
}

/**
 * Damage per cast against map monsters: for a damage-over-time skill whose
 * debuff doesn't stack you cast once at a pack and move on, so DPS × the
 * debuff's duration; for anything else, one second of DPS.
 */
export function mappingScore(s: Stats): { score: number; perCast: boolean } {
  const dps = n(s, "CombinedDPS");
  const duration = n(s, "Duration");
  if (isDotSkill(s) && duration > 0) return { score: dps * duration, perCast: true };
  return { score: dps, perCast: false };
}

/** Share of the damage that comes from hits: only hits are reflected. */
export function hitShare(s: Stats): number {
  const total = n(s, "CombinedDPS");
  return total > 0 ? Math.min(1, n(s, "TotalDPS") / total) : 0;
}

const selfDamage = (s: Stats) => n(s, "TotalBuildDegen") > 0;

/** Life a second the main skill costs while cast nonstop (Lifetap, life costs). */
export const castingCost = (s: Stats) => n(s, "LifePerSecondCost");

function dpsVerdict(value: number, band: DpsBand, label: string): { verdict: Verdict; reason: string } {
  if (value <= 0)
    return {
      verdict: "unknown",
      reason:
        "The main skill deals no damage in Path of Building, so damage can't be judged. If another skill does your damage, choose it as the main skill.",
    };
  if (value >= band.ready) return { verdict: "ready", reason: `${label} ${short(value)} (ready at ${short(band.ready)})` };
  if (value >= band.slow)
    return { verdict: "slow", reason: `${label} ${short(value)}: slow (ready at ${short(band.ready)})` };
  return { verdict: "not ready", reason: `${label} ${short(value)}: below ${short(band.slow)}` };
}

function reflectNote(s: Stats): string {
  return hitShare(s) < 0.01
    ? "Reflect maps are safe: the damage is over time, and only hits are reflected."
    : `Reflect: ${Math.round(hitShare(s) * 100)}% of the damage is hits, and PoB doesn't calculate reflected damage.`;
}

function mapVerdict(
  r: ReadinessResult,
  t: Thresholds,
  content: string,
  band: DpsBand,
  juiced: boolean,
): ContentVerdict {
  const { score, perCast } = mappingScore(r.mapping);
  const label = perCast ? "Damage per cast" : "DPS";
  const dps = dpsVerdict(score, band, label);
  let verdict = dps.verdict;
  const reasons = [dps.reason];
  const notes: string[] = [];
  if (selfDamage(r.mapping)) {
    const net = n(r.mapping, "NetLifeRegen");
    const cost = castingCost(r.mapping);
    const casting = cost > 0 ? ` while casting nonstop (your skill costs ${short(cost)} life/s)` : "";
    const juicedNet = n(r.juiced, "NetLifeRegen");
    const bad = r.mapMods.filter((m) => m.key !== "of Stasis" && n(m.stats, "NetLifeRegen") < 0);
    const badCasting = r.mapMods.filter(
      (m) => m.key !== "of Stasis" && n(m.stats, "NetLifeRegen") >= 0 && n(m.stats, "NetLifeRegen") < cost,
    );
    if (net < 0) {
      verdict = worst(verdict, "not ready");
      reasons.unshift(`Your self-damage outpaces regeneration by ${short(-net)} life/s with no map mods.`);
    } else if (net < cost) {
      verdict = worst(verdict, "risky");
      reasons.unshift(`You lose ${short(cost - net)} life/s${casting}, even with no map mods.`);
    } else if (juiced && juicedNet < cost) {
      verdict = worst(verdict, "risky");
      reasons.unshift(
        juicedNet < 0
          ? `With "of Smothering" and "of Exposure" together, you burn ${short(-juicedNet)} life/s more than you regenerate${cost > 0 ? `, ${short(cost - juicedNet)} life/s while casting` : ""}.`
          : `With "of Smothering" and "of Exposure" together, you lose ${short(cost - juicedNet)} life/s${casting}.`,
      );
    } else if (bad.length) {
      verdict = worst(verdict, "risky");
      reasons.unshift(`You burn faster than you regenerate with ${bad.map((m) => `"${m.key}"`).join(", ")}: reroll those maps.`);
    } else if (badCasting.length) {
      verdict = worst(verdict, "risky");
      reasons.unshift(
        `With ${badCasting.map((m) => `"${m.key}"`).join(", ")} you lose life${casting}: reroll those maps or cast less.`,
      );
    }
    if (cost > 0)
      notes.push(`Casting nonstop costs ${short(cost)} life/s: ${short(net)} life/s of regeneration over your burn, ${short(net - cost)} while casting.`);
    const stasis = r.mapMods.find((m) => m.key === "of Stasis");
    if (stasis && n(stasis.stats, "NetLifeRegen") < 0)
      notes.push('Skip maps with "Players cannot Regenerate Life, Mana or Energy Shield": your self-damage would kill you.');
  }
  if (score > 0) notes.push(reflectNote(r.mapping));
  return { content, verdict, reasons, notes, source: t.mapSource };
}

function bossVerdict(r: ReadinessResult, t: Thresholds, level: "pinnacle" | "uber"): ContentVerdict {
  const band = level === "pinnacle" ? t.pinnacle : t.uber;
  const dps = dpsVerdict(n(r[level], "CombinedDPS"), band, "Boss DPS");
  let verdict = dps.verdict;
  const reasons = [dps.reason];
  const notes: string[] = [];
  const oneShots: string[] = [];
  for (const skill of r.bossSkills) {
    const role = t.bossSkills[skill.name] ?? "skip";
    if (role === "skip") continue;
    const hits = n(skill[level], "NumberOfDamagingHits");
    const taken = n(skill[level], "totalTakenHit");
    if (hits <= 0 || taken <= 0) continue;
    const needed = t.hitsNeeded[skill.name] ?? 1;
    if (role === "tank" && hits <= needed) oneShots.push(`${skill.name} (${short(taken)} damage)`);
    if (role === "avoid" && hits <= needed) notes.push(`Avoid ${skill.name}: it would deal ${short(taken)} and kill you.`);
  }
  if (oneShots.length) {
    verdict = worst(verdict, "risky");
    reasons.unshift(`One hit kills you: ${oneShots.join(", ")}.`);
  }
  return {
    content: level === "pinnacle" ? "Pinnacle bosses" : "Uber pinnacle bosses",
    verdict,
    reasons,
    notes,
    source: `${level === "pinnacle" ? t.pinnacleSource : t.uberSource}; hits: ${t.bossSkillSource}`,
  };
}

/** A verdict for each kind of content, easiest first. */
export function readiness(r: ReadinessResult, t: Thresholds = THRESHOLDS_330): ContentVerdict[] {
  return [
    mapVerdict(r, t, "Tier 16 maps", t.t16, false),
    mapVerdict(r, t, "Juiced maps (T16.5, T17)", t.juiced, true),
    bossVerdict(r, t, "pinnacle"),
    bossVerdict(r, t, "uber"),
  ];
}

const MAX_HITS = [
  "PhysicalMaximumHitTaken",
  "FireMaximumHitTaken",
  "ColdMaximumHitTaken",
  "LightningMaximumHitTaken",
  "ChaosMaximumHitTaken",
];
const lowestMaxHit = (s: Stats) => Math.min(...MAX_HITS.map((k) => n(s, k) || Infinity));

export interface MapCheck {
  decision: "run" | "careful" | "skip";
  text: string;
  mods: { line: string; note: string }[];
}

/** "Run it" or "skip it" for a copied map, from each of its mods on the build. */
export function mapCheck(r: ReadinessResult): MapCheck | null {
  const map = r.map;
  if (!map) return null;
  const base = map.base;
  const burns = selfDamage(base);
  const mods = map.mods.map((mod) => {
    if (!mod.modelled) {
      const reflect = /reflect/i.test(mod.line);
      return {
        line: mod.line,
        note: reflect
          ? hitShare(base) < 0.01
            ? "Safe: your damage is over time, and only hits are reflected."
            : "PoB doesn't calculate reflected damage."
          : "PoB doesn't calculate this mod.",
      };
    }
    const each = map.each.find((e) => e.key === mod.key);
    const parts: string[] = [];
    if (each) {
      if (burns && n(each.stats, "NetLifeRegen") < n(base, "NetLifeRegen"))
        parts.push(`net regeneration ${short(n(base, "NetLifeRegen"))} → ${short(n(each.stats, "NetLifeRegen"))} life/s`);
      const hitBefore = lowestMaxHit(base);
      const hitAfter = lowestMaxHit(each.stats);
      if (hitAfter < hitBefore * 0.95) parts.push(`lowest max hit ${short(hitBefore)} → ${short(hitAfter)}`);
      const ehpBefore = n(base, "TotalEHP");
      const ehpAfter = n(each.stats, "TotalEHP");
      if (ehpBefore > 0 && ehpAfter < ehpBefore * 0.95)
        parts.push(`effective HP ${short(ehpBefore)} → ${short(ehpAfter)}`);
      const dpsBefore = n(base, "CombinedDPS");
      const dpsAfter = n(each.stats, "CombinedDPS");
      if (dpsBefore > 0 && dpsAfter < dpsBefore * 0.95) parts.push(`DPS ${Math.round((dpsAfter / dpsBefore - 1) * 100)}%`);
    }
    return { line: mod.line, note: parts.length ? parts.join("; ") : "No effect PoB can see." };
  });
  for (const line of map.unmatched) mods.push({ line, note: "PoB doesn't know this mod." });

  const net = n(map.all, "NetLifeRegen");
  const cost = castingCost(base);
  const hitDrop = lowestMaxHit(map.all) / lowestMaxHit(base);
  let decision: MapCheck["decision"] = "run";
  let text = "Run it: none of the mods PoB knows hurts this build much.";
  if (burns && net < 0) {
    decision = "skip";
    text = `Skip it: together these mods make your self-damage outpace regeneration by ${short(-net)} life/s.`;
  } else if (burns && net < cost) {
    decision = "careful";
    text = `Careful: casting nonstop costs ${short(cost)} life/s, so you lose ${short(cost - net)} life/s while casting on this map.`;
  } else if (hitDrop < 0.7) {
    decision = "careful";
    text = `Careful: your lowest max hit drops to ${short(lowestMaxHit(map.all))} (${Math.round((1 - hitDrop) * 100)}% lower).`;
  } else if (burns && net < n(base, "NetLifeRegen") * 0.25) {
    decision = "careful";
    text = `Careful: only ${short(net)} life/s of regeneration is left over your self-damage.`;
  }
  return { decision, text, mods };
}
