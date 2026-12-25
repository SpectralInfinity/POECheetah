import type { Stats } from "./stats";

// Build cleanup (design doc §3.1 dead passives, §3.9 dead supports and
// cross-skill effects, §3.14 item 8 mana for every skill), from the engine's
// `cleanup` call in conservative mode.

export interface PassiveRemoval {
  id: number;
  name: string;
  kind: "Notable" | "Keystone" | "Normal";
  lines: string[];
  /** Nodes that drop with it (itself, what depends on it, masteries it holds). */
  dropped: string[];
  masteries: string[];
  points: number;
  stats: Stats;
}

export interface SkillFacts {
  name: string;
  dps: number;
  crit: number;
  hits: boolean;
  hitRate: number;
  fireOnHit: boolean;
  igniteChance: number;
  ignites: boolean;
  manaCost: number;
  lifeCost: number;
  manaPerSecond: number;
  lifePerSecond: number;
}

/** A skill's stats a support can change, as the main skill. */
export type OwnFacts = { name?: string } & Record<string, number | string | undefined>;
const own = (o: OwnFacts | undefined, k: string) => Number(o?.[k] ?? 0) || 0;

export interface SkillGroup {
  index: number;
  slot: string;
  gems: { name: string; support: boolean; enabled: boolean }[];
  skills: SkillFacts[];
  own: OwnFacts[];
  main: boolean;
}

export interface SupportRemoval {
  group: number;
  slot: string;
  name: string;
  own: OwnFacts[];
  mainWithout: Stats;
}

export interface CrossEffect {
  kind: "critRecently" | "combustion";
  line: string;
  effect?: string;
  skill?: string;
  works?: boolean;
  source?: { skill: string; crit: number; hitRate: number; uptime: number } | null;
  dps: number;
  dpsWith: number;
}

export interface CleanupResult {
  base: Stats;
  passives: PassiveRemoval[];
  groups: SkillGroup[];
  supports: SupportRemoval[];
  reserved: { name: string; mana: number; life: number }[];
  cross: CrossEffect[];
  charges: { endurance: boolean; frenzy: boolean; power: boolean };
  /** Lines on equipped items and allocated passives (to find charge generators). */
  lines: string[];
}

const n = (s: Stats | undefined, k: string) => s?.[k] ?? 0;
const round = (x: number) => Math.round(x).toLocaleString("en-US");
const pct = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x)}%`;
const changed = (before: number, after: number, rel = 0.005, abs = 0.5) =>
  Math.abs(after - before) > Math.max(abs, Math.abs(before) * rel);

const MAX_HITS = ["PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken"];
const lowestMaxHit = (s: Stats) => Math.min(...MAX_HITS.map((k) => n(s, k) || Infinity));
const perCast = (s: Stats) => n(s, "CombinedDPS") * (n(s, "Duration") || 1);

/** The most mana any skill paid with mana costs per use. */
function largestManaCost(r: CleanupResult): { name: string; cost: number } {
  let best = { name: "", cost: 0 };
  for (const g of r.groups) {
    if (/Swap/.test(g.slot)) continue;
    for (const s of g.skills) if (s.manaCost > best.cost) best = { name: s.name, cost: s.manaCost };
  }
  return best;
}

const CHARGE_LINE: Record<"endurance" | "frenzy" | "power", RegExp> = {
  endurance: /maximum endurance charges/i,
  frenzy: /maximum frenzy charges/i,
  power: /maximum power charges/i,
};
const GENERATOR: Record<"endurance" | "frenzy" | "power", RegExp> = {
  endurance: /(gain|grant)s?\b[^.]*endurance charge|enduring (composure|cry)|aggressive bastion/i,
  frenzy: /(gain|grant)s?\b[^.]*frenzy charge/i,
  power: /(gain|grant)s?\b[^.]*power charge/i,
};

export type PassiveVerdict = "dead" | "mana" | "mapping" | "requirement";

export interface PassiveFinding {
  name: string;
  points: number;
  verdict: PassiveVerdict;
  text: string;
  masteries: string[];
  /** Dead only because a charge the build generates is off in PoB's settings: not one to respec. */
  settingsOff?: boolean;
}

/**
 * Allocated passives that change nothing PoB measures (dead), only mana,
 * only mapping (damage per cast, area), or that keep an attribute
 * requirement met. Passives that change damage or defences aren't listed.
 */
export function passiveFindings(r: CleanupResult): PassiveFinding[] {
  const b = r.base;
  const mana = largestManaCost(r);
  const out: PassiveFinding[] = [];
  for (const p of r.passives) {
    const a = p.stats;
    if (p.kind === "Normal" && p.points > 1) continue;
    const req = (["Str", "Dex", "Int"] as const).find((k) => n(a, k) < n(a, `Req${k}`) && n(b, k) >= n(b, `Req${k}`));
    const real =
      changed(n(b, "CombinedDPS"), n(a, "CombinedDPS")) ||
      changed(n(b, "TotalEHP"), n(a, "TotalEHP")) ||
      changed(n(b, "Life"), n(a, "Life")) ||
      changed(lowestMaxHit(b), lowestMaxHit(a)) ||
      changed(n(b, "NetLifeRegen"), n(a, "NetLifeRegen"), 0.01, 5) ||
      changed(n(b, "LifePerSecondCost"), n(a, "LifePerSecondCost"), 0.01, 5);
    const base = { name: p.name, points: p.points, masteries: p.masteries };
    if (real) continue;
    if (req) {
      out.push({ ...base, verdict: "requirement", text: `Without it ${req === "Str" ? "strength" : req === "Dex" ? "dexterity" : "intelligence"} drops to ${round(n(a, req))}, below the ${round(n(a, `Req${req}`))} your gear or gems need.` });
      continue;
    }
    // What the passive gives: with it against without it.
    const castCh = perCast(a) > 0 ? (perCast(b) / perCast(a) - 1) * 100 : 0;
    const aoeCh = n(a, "AreaOfEffectRadius") > 0 ? (n(b, "AreaOfEffectRadius") / n(a, "AreaOfEffectRadius") - 1) * 100 : 0;
    if (Math.abs(castCh) >= 0.5 || Math.abs(aoeCh) >= 0.5) {
      const parts = [];
      if (Math.abs(castCh) >= 0.5) parts.push(`${pct(castCh)} damage per cast while mapping (the burn lasts longer)`);
      if (Math.abs(aoeCh) >= 0.5) parts.push(`${pct(aoeCh)} area`);
      out.push({ ...base, verdict: "mapping", text: `No boss damage, but ${parts.join(" and ")}. Keep it if you mostly map.` });
      continue;
    }
    const manaDrop = n(b, "ManaUnreserved") - n(a, "ManaUnreserved");
    const regenDrop = n(b, "ManaRegenRecovery") - n(a, "ManaRegenRecovery");
    if (manaDrop > 0.5 || regenDrop > 0.5) {
      const left = n(a, "ManaUnreserved");
      const held = p.masteries.length ? ` It also holds the mastery "${p.masteries[0]}".` : "";
      if (left < 0) {
        out.push({
          ...base,
          verdict: "requirement",
          text: `Without it your auras and other reservations would need ${round(-left)} more mana than you have, so one would switch off.${held}`,
        });
        continue;
      }
      const fine = left >= mana.cost;
      const what = [manaDrop > 0.5 ? `${round(manaDrop)} less mana free (${round(left)} left)` : "", regenDrop > 0.5 ? `${regenDrop.toFixed(1)} less mana regeneration a second` : ""]
        .filter(Boolean)
        .join(", ");
      const advice = mana.cost <= 0
        ? "Safe to drop if mana feels fine: none of your skills is paid with mana."
        : fine
          ? `Safe to drop if mana feels fine: your most expensive mana skill (${mana.name}) costs ${round(mana.cost)}.`
          : `Keep it: ${mana.name} costs ${round(mana.cost)} mana and only ${round(left)} would be left.`;
      out.push({ ...base, verdict: "mana", text: `${what[0].toUpperCase()}${what.slice(1)}.${held} ${advice}` });
      continue;
    }
    let text = "Changes nothing Path of Building measures (damage, defences, regeneration, mana).";
    let settingsOff = false;
    for (const kind of ["endurance", "frenzy", "power"] as const) {
      if (p.lines.some((l) => CHARGE_LINE[kind].test(l)) && !r.charges[kind]) {
        const generator = r.lines.some((l) => GENERATOR[kind].test(l));
        settingsOff ||= generator;
        text = generator
          ? `Your build can generate ${kind} charges but PoB's settings have them off: turn them on in PoB to see this point's worth.`
          : `Nothing in your build generates ${kind} charges, so more maximum charges do nothing.`;
      }
    }
    out.push({ ...base, verdict: "dead", text, ...(settingsOff && { settingsOff }) });
  }
  const order: PassiveVerdict[] = ["dead", "mana", "mapping", "requirement"];
  return out.sort((x, y) => order.indexOf(x.verdict) - order.indexOf(y.verdict) || x.name.localeCompare(y.name));
}

export type SupportVerdict = "dead" | "costly" | "useful" | "unused";

export interface SupportFinding {
  slot: string;
  name: string;
  verdict: SupportVerdict;
  text: string;
}

const OWN_LABEL: Record<string, string> = {
  dps: "damage",
  Speed: "speed",
  ProjectileCount: "projectiles",
  AreaOfEffectRadius: "area",
  Duration: "duration",
};

/** Each support gem: what it does (damage, speed, projectiles, area, duration, paying with life), or that it does nothing. */
export function supportFindings(r: CleanupResult): SupportFinding[] {
  const out: SupportFinding[] = [];
  for (const s of r.supports) {
    const group = r.groups.find((g) => g.index === s.group);
    if (/Swap/.test(s.slot)) {
      out.push({ slot: s.slot, name: s.name, verdict: "unused", text: "On your weapon swap: not in use unless you swap." });
      continue;
    }
    const does: string[] = [];
    let costsMore = false;
    (group?.own ?? []).forEach((before, i) => {
      const after = s.own[i] ?? {};
      for (const [k, label] of Object.entries(OWN_LABEL)) {
        if (changed(own(before, k), own(after, k), 0.005, 1e-6)) {
          const ch = own(after, k) > 0 ? (own(before, k) / own(after, k) - 1) * 100 : 100;
          does.push(`${before.name}: ${pct(ch)} ${label}`);
        }
      }
      if (own(before, "LifeCost") > 0 && own(after, "ManaCost") > own(before, "ManaCost")) does.push(`${before.name}: pays its cost with life (${round(own(after, "ManaCost"))} mana without it)`);
      else if (own(before, "LifeCost") > own(after, "LifeCost") || own(before, "ManaCost") > own(after, "ManaCost")) costsMore = true;
    });
    const freed = n(r.base, "ManaUnreserved") - n(s.mainWithout, "ManaUnreserved");
    if (freed > 0.5) does.push(`reserves ${round(freed)} less mana (${round(n(s.mainWithout, "ManaUnreserved"))} free without it)`);
    const mainCh = n(r.base, "CombinedDPS") > 0 ? (n(r.base, "CombinedDPS") / (n(s.mainWithout, "CombinedDPS") || 1) - 1) * 100 : 0;
    if (!group?.main && Math.abs(mainCh) >= 0.5) does.push(`your main skill: ${pct(mainCh)} damage`);
    if (does.length) {
      out.push({ slot: s.slot, name: s.name, verdict: "useful", text: does.join("; ") });
      continue;
    }
    let text = "Changes nothing Path of Building measures for its skills or your main skill.";
    if (s.name === "Combustion") {
      const c = r.cross.find((x) => x.kind === "combustion" && !x.works);
      if (c) text = `${c.skill} can't ignite: its hits have no fire damage. A plain "Adds # to # Fire Damage" or "…Fire Damage to Spells" mod would fix it ("…to Attacks" doesn't count).`;
    }
    out.push({ slot: s.slot, name: s.name, verdict: costsMore ? "costly" : "dead", text: costsMore ? `${text} It only makes the skill cost more.` : text });
  }
  const order: SupportVerdict[] = ["dead", "costly", "unused", "useful"];
  return out.sort((x, y) => order.indexOf(x.verdict) - order.indexOf(y.verdict));
}

export interface CrossFinding {
  text: string;
  /** Main skill DPS with the effect, at its uptime. */
  dps: number;
  gain: number;
}

/** True when disabling this Combustion already lowers the main skill's DPS in PoB, so adding it again would count it twice. */
function pobCountsIt(r: CleanupResult, c: CrossEffect): boolean {
  const s = r.supports.find((x) => x.name === "Combustion" && r.groups.find((g) => g.index === x.group)?.skills.some((k) => k.name === c.skill));
  return !!s && n(s.mainWithout, "CombinedDPS") < n(r.base, "CombinedDPS") * 0.995;
}

/** Effects one skill gives the main skill that Path of Building leaves out ("Cheetah adds"). */
export function crossFindings(r: CleanupResult): CrossFinding[] {
  const out: CrossFinding[] = [];
  for (const c of r.cross) {
    if (c.kind === "critRecently") {
      if (!c.source) {
        out.push({ text: `"${c.line}": nothing else in your build can crit, so your main skill never gets it.`, dps: c.dps, gain: 0 });
        continue;
      }
      const dps = c.dps + c.source.uptime * (c.dpsWith - c.dps);
      out.push({
        text: `"${c.effect}" from ${c.source.skill}'s crits (${c.source.crit.toFixed(1)}% crit, ${c.source.hitRate.toFixed(1)} hits a second: a crit in ${Math.round(c.source.uptime * 100)}% of 8-second windows). PoB leaves it out because your main skill can't crit.`,
        dps,
        gain: (dps / c.dps - 1) * 100,
      });
    } else if (c.works && !pobCountsIt(r, c)) {
      out.push({
        text: `Combustion on ${c.skill}: its ignites give enemies −10% fire resistance for your other fire skills too. PoB only counts it for ${c.skill}.`,
        dps: c.dpsWith,
        gain: (c.dpsWith / c.dps - 1) * 100,
      });
    }
  }
  return out;
}

export interface ManaSkill {
  name: string;
  slot: string;
  payer: "mana" | "life" | "both";
  cost: number;
  severity: "ok" | "thin" | "cannot";
  text: string;
}

/** Every skill's cost and what pays it, against the mana left after reservations. */
export function manaForEverySkill(r: CleanupResult): { free: number; regen: number; skills: ManaSkill[]; reserved: CleanupResult["reserved"] } {
  const free = n(r.base, "ManaUnreserved");
  const regen = n(r.base, "ManaRegenRecovery");
  const skills: ManaSkill[] = [];
  for (const g of r.groups) {
    if (/Swap/.test(g.slot)) continue;
    for (const s of g.skills) {
      if (s.manaCost <= 0 && s.lifeCost <= 0) continue;
      const payer = s.manaCost > 0 && s.lifeCost > 0 ? "both" : s.manaCost > 0 ? "mana" : "life";
      if (payer === "life") {
        skills.push({ name: s.name, slot: g.slot, payer, cost: s.lifeCost, severity: "ok", text: `Costs ${round(s.lifeCost)} life.` });
        continue;
      }
      const severity = s.manaCost > free ? "cannot" : free - s.manaCost < regen ? "thin" : "ok";
      const text =
        severity === "cannot"
          ? `Costs ${round(s.manaCost)} mana but only ${round(free)} is free: you can't cast it. Link it to Lifetap or move it into a group with Lifetap.`
          : severity === "thin"
            ? `Costs ${round(s.manaCost)} mana of ${round(free)} free: one cast leaves less than a second of regeneration (${regen.toFixed(0)} a second).`
            : `Costs ${round(s.manaCost)} mana of ${round(free)} free.`;
      skills.push({ name: s.name, slot: g.slot, payer, cost: s.manaCost, severity, text });
    }
  }
  return { free, regen, skills, reserved: r.reserved };
}

/** Points the dead passives free (each counted once), for the respec plan. */
export function freedPoints(findings: PassiveFinding[]): number {
  return findings.filter((f) => f.verdict === "dead").reduce((sum, f) => sum + f.points, 0);
}
