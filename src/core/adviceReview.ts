// Advice review (docs/advice-review/README.md): the advice the app gives for a build,
// as a flat list the owner can grade, from the engine dump of
// src-tauri/pob-engine/examples/advice.rs. Each item has a stable id
// (build/goal/family/subject), so a grade still applies when the advice is
// generated again, and a "bad" grade can be checked on every later run.
//
// The wording is close to the app's, not identical: the owner grades what is advised.

import { pantheonAdvice, supportAdvice, type Analysis } from "./analysis";
import { adviseOptions, adviseStance, planFlasks, type AuditResult } from "./audit";
import { passiveFindings, supportFindings, type CleanupResult } from "./cleanup";
import type { Game } from "./game";
import { goalLabel, type Goal } from "./goals";
import { checkBuild } from "./health";
import { planPassives, type PassiveAdvice, type PassiveResult } from "./passives";
import { readiness, type ReadinessResult } from "./readiness";
import type { Stats } from "./stats";

/** What advice.rs writes; a part that failed holds `{ error }` instead. */
export interface AdviceDump {
  build: { stats: Stats; mainSkill: string | null } | { error: string };
  conservative: ModeDump;
  boss: ModeDump;
  audit: AuditResult | { error: string };
  readiness: ReadinessResult | { error: string };
  cleanup: CleanupResult | { error: string };
}
interface ModeDump {
  analysis: Analysis | { error: string };
  passives: PassiveResult | { error: string };
}

export type Family =
  | "health"
  | "supports"
  | "pantheon"
  | "passives"
  | "ascendancy"
  | "mastery-swap"
  | "conditions"
  | "stance"
  | "flasks"
  | "readiness"
  | "dead-passives"
  | "dead-supports"
  | "error";

export interface ReviewItem {
  /** build/goal/family/subject, e.g. "luminary-support-97/bossing/passives/Heart of Flame". */
  id: string;
  build: string;
  /** null for advice that doesn't depend on the goal (health, readiness, cleanup). */
  goal: Goal | null;
  family: Family;
  /** The advice in one line. */
  text: string;
  /** Rank within its family (1 = shown first). */
  rank: number;
}

/** The goals reviewed: the app's default (Balanced, assumptions not counted) and Bossing. */
export const REVIEW_GOALS: { goal: Goal; mode: "conservative" | "boss" }[] = [
  { goal: "balanced", mode: "conservative" },
  { goal: "bossing", mode: "boss" },
];

const failed = (x: unknown): x is { error: string } => typeof x === "object" && x !== null && "error" in x;
const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;

function passiveText(a: PassiveAdvice, noDamage: boolean): string {
  const effect = [noDamage ? null : `${pct(a.dps)} DPS`, `${pct(a.ehp)} eHP`].filter(Boolean).join(", ");
  const cost = a.kind === "swap" ? "respec only" : `${a.points} point${a.points === 1 ? "" : "s"}`;
  const via = a.via.length > 0 ? `; via ${a.via.join(", ")}` : "";
  const swap = a.replaces?.length ? `; replaces “${a.replaces.join(" / ")}”` : "";
  const alike = a.count > 1 ? ` (${a.count} alike)` : "";
  const what = a.lines.length > 0 ? ` (${a.lines.join("; ")})` : "";
  return `${a.name}${alike} [${a.kind}, ${cost}]${what}: ${effect}${via}${swap}`;
}

/** Every piece of advice for one build. PoE2 builds get only the parts the app shows for them (design doc §3.17). */
export function reviewItems(build: string, dump: AdviceDump, level: number, game: Game = "poe1"): ReviewItem[] {
  const items: ReviewItem[] = [];
  const add = (goal: Goal | null, family: Family, subject: string, text: string, rank: number) =>
    items.push({ id: [build, goal ?? "any", family, subject].join("/"), build, goal, family, text, rank });
  const error = (part: string, e: { error: string }) => add(null, "error", part, `${part} failed: ${e.error}`, 1);

  if (failed(dump.build)) error("build", dump.build);
  else checkBuild(dump.build.stats, level, game).forEach((f, i) => add(null, "health", f.id, `${f.severity}: ${f.title}. ${f.detail}`, i + 1));

  for (const { goal, mode } of REVIEW_GOALS) {
    const m = dump[mode];
    if (failed(m.analysis)) error(`${mode} analysis`, m.analysis);
    else {
      const a = m.analysis;
      if (a.supports) {
        const s = supportAdvice(a.supports);
        s.better.forEach((b, i) =>
          add(goal, "supports", `${s.replacing} -> ${b.name}`, `Replace ${s.replacing} with ${b.name} (level ${b.level}): ${pct(b.gain)} DPS`, i + 1),
        );
        if (s.better.length === 0) add(goal, "supports", "none better", `No support beats the current links (weakest: ${s.replacing})`, 1);
      }
      const ehp = a.configured?.TotalEHP ?? 0;
      for (const [kind, group] of [["major", a.pantheonMajor], ["minor", a.pantheonMinor]] as const) {
        if (!group) continue;
        const p = pantheonAdvice(group, ehp);
        const text = p.noDifference
          ? `Pantheon ${kind}: no option changes effective HP (current ${p.current || "none"})`
          : p.best && p.gain > 0
            ? `Pantheon ${kind}: ${p.best.label} instead of ${p.current || "none"}: ${pct(p.gain)} eHP`
            : `Pantheon ${kind}: keep ${p.current || "none"}`;
        add(goal, "pantheon", kind, text, 1);
      }
    }
    if (failed(m.passives)) error(`${mode} passives`, m.passives);
    else {
      const plan = planPassives(m.passives, goal, 10, game);
      plan.passives.forEach((a, i) => add(goal, "passives", a.name, passiveText(a, plan.noDamage), i + 1));
      plan.ascendancy.forEach((a, i) => add(goal, "ascendancy", a.name, passiveText(a, plan.noDamage), i + 1));
      plan.swaps.forEach((a, i) => add(goal, "mastery-swap", a.name, passiveText(a, plan.noDamage), i + 1));
      if (plan.passives.length === 0) add(goal, "passives", "none", "No passive within reach improves this goal", 1);
    }
    if (game === "poe1" && !failed(dump.audit)) {
      adviseOptions(dump.audit, goal)
        .filter((o) => o.verdict !== "ok" && o.verdict !== "off")
        .forEach((o, i) => add(goal, "conditions", o.var, `${o.label} (${o.verdict}): ${o.text}`, i + 1));
      const stance = adviseStance(dump.audit, goal);
      if (stance) {
        const others = stance.others.map((o) => `${o.value}: ${o.text}`).join("; ");
        const notes = [stance.bloodOnDot ? "Blood Stance on a damage-over-time build" : "", stance.fleshAndStone ? "Flesh and Stone switches by itself" : ""]
          .filter(Boolean)
          .join("; ");
        add(goal, "stance", "stance", `Stance ${stance.current}. ${others}${notes ? `. ${notes}` : ""}`, 1);
      }
      const flasks = planFlasks(dump.audit, goal);
      flasks.flasks.forEach((f, i) =>
        add(goal, "flasks", f.slot, `${f.name} (${f.kind}, ${f.role}): without it ${pct(-f.dps)} DPS, ${pct(-f.ehp)} eHP${f.protects.length ? `; protects: ${f.protects.join(", ")}` : ""}`, i + 1),
      );
      if (flasks.free) {
        const options = flasks.options.slice(0, 3).map((o) => `${o.base} ${pct(o.gain)}${o.note ? ` (${o.note})` : ""}`).join(", ");
        add(goal, "flasks", "free slot", `Least needed: ${flasks.free.name} in ${flasks.free.slot}${flasks.noneFree ? " (still measurable)" : ""}. Instead: ${options || "nothing better"}`, flasks.flasks.length + 1);
      }
    }
  }
  if (game === "poe2") return items;
  if (failed(dump.audit)) error("audit", dump.audit);

  if (failed(dump.readiness)) error("readiness", dump.readiness);
  else
    readiness(dump.readiness).forEach((v, i) =>
      add(null, "readiness", v.content, `${v.content}: ${v.verdict}${v.reasons.length ? ` (${v.reasons.join("; ")})` : ""}`, i + 1),
    );

  const cleanup = dump.cleanup;
  if (failed(cleanup)) error("cleanup", cleanup);
  else {
    passiveFindings(cleanup).forEach((f, i) => add(null, "dead-passives", f.name, `${f.name} (${f.points} point${f.points === 1 ? "" : "s"}, ${f.verdict}): ${f.text}`, i + 1));
    supportFindings(cleanup)
      .filter((f) => f.verdict !== "useful")
      .forEach((f, i) => add(null, "dead-supports", `${f.slot}: ${f.name}`, `${f.name} in ${f.slot} (${f.verdict}): ${f.text}`, i + 1));
  }

  // Two pieces of advice with the same id (e.g. two flasks of a kind) keep both.
  const seen = new Map<string, number>();
  return items.map((it) => {
    const n = (seen.get(it.id) ?? 0) + 1;
    seen.set(it.id, n);
    return n === 1 ? it : { ...it, id: `${it.id}#${n}` };
  });
}

export type Grade = { verdict: "good" | "bad"; note?: string; date?: string };

/** What a new run says about earlier grades: bad advice still given, and advice not graded yet. */
export function checkGrades(items: ReviewItem[], grades: Record<string, Grade>): { stillBad: { item: ReviewItem; grade: Grade }[]; ungraded: ReviewItem[]; gone: string[] } {
  const ids = new Set(items.map((i) => i.id));
  return {
    stillBad: items.filter((i) => grades[i.id]?.verdict === "bad").map((item) => ({ item, grade: grades[item.id] })),
    ungraded: items.filter((i) => grades[i.id] == null),
    gone: Object.keys(grades).filter((id) => !ids.has(id)),
  };
}

/**
 * Grades written into a review sheet: after an item's id, "✓" or "good", or "✗" or
 * "bad", then optionally ": why". "not graded" (or anything else) is skipped.
 */
export function parseGrades(sheet: string): Record<string, Grade> {
  const grades: Record<string, Grade> = {};
  for (const line of sheet.split("\n")) {
    const m = line.match(/^\s*`([^`]+)` · (.+?)\s*$/);
    if (!m) continue;
    const mark = m[2].trim();
    const verdict = /^(✓|good\b)/i.test(mark) ? "good" : /^(✗|bad\b)/i.test(mark) ? "bad" : null;
    if (!verdict) continue;
    const note = mark.replace(/^(✓|✗)?\s*(good|bad)?\s*:?\s*/i, "").trim();
    grades[m[1]] = note ? { verdict, note } : { verdict };
  }
  return grades;
}

const FAMILY_TITLE: Record<Family, string> = {
  health: "Build health",
  supports: "Support gems",
  pantheon: "Pantheon",
  passives: "Next passives",
  ascendancy: "Ascendancy",
  "mastery-swap": "Mastery swaps",
  conditions: "Charges and conditions",
  stance: "Stance",
  flasks: "Flasks",
  readiness: "Endgame readiness",
  "dead-passives": "Dead passives",
  "dead-supports": "Supports that don't help",
  error: "Errors",
};

/** The review sheet: one section per build and goal, each item with its id and grade. */
export function renderReview(items: ReviewItem[], grades: Record<string, Grade>, header: string): string {
  const out = [header, ""];
  const builds = [...new Set(items.map((i) => i.build))];
  for (const build of builds) {
    out.push(`## ${build}`, "");
    const groups = [null, ...REVIEW_GOALS.map((g) => g.goal)];
    for (const goal of groups) {
      const mine = items.filter((i) => i.build === build && i.goal === goal);
      if (mine.length === 0) continue;
      out.push(`### ${goal ? `Goal: ${goalLabel(goal)}` : "Any goal"}`, "");
      for (const family of Object.keys(FAMILY_TITLE) as Family[]) {
        const list = mine.filter((i) => i.family === family).sort((a, b) => a.rank - b.rank);
        if (list.length === 0) continue;
        out.push(`**${FAMILY_TITLE[family]}**`, "");
        for (const it of list) {
          const g = grades[it.id];
          const mark = g ? (g.verdict === "good" ? "✓ good" : `✗ bad${g.note ? `: ${g.note}` : ""}`) : "not graded";
          out.push(`- ${it.text}  \n  \`${it.id}\` · ${mark}`);
        }
        out.push("");
      }
    }
  }
  return out.join("\n");
}
