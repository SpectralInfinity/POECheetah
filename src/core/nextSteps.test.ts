import { describe, expect, it } from "vitest";
import type { Analysis } from "./analysis";
import type { CleanupResult, PassiveRemoval } from "./cleanup";
import type { Price } from "./market";
import { NEXT_STEPS, nextSteps, type NextStepInput } from "./nextSteps";
import type { PassiveCandidate, PassiveResult } from "./passives";
import type { Stats } from "./stats";
import type { UniqueTrial, UpgradeResult } from "./upgrades";

const before: Stats = { CombinedDPS: 1_000_000, TotalEHP: 50_000, Life: 5000 };
const with_ = (dps: number, ehp: number, extra: Stats = {}): Stats => ({ ...before, CombinedDPS: before.CombinedDPS * (1 + dps), TotalEHP: before.TotalEHP * (1 + ehp), ...extra });

let id = 0;
const passive = (name: string, points: number, dps: number, ehp = 0, kind: PassiveCandidate["kind"] = "notable"): PassiveCandidate => ({
  id: ++id, kind, name, lines: [`${name} line`], points, via: [], stats: with_(dps, ehp),
});
/** Level 90 has 112 points. */
const passives = (candidates: PassiveCandidate[], pointsUsed = 112, extra: Partial<PassiveResult> = {}): PassiveResult => ({
  before, level: 90, pointsUsed, extraPoints: 0, ascendancyUsed: 8, candidates, masterySwaps: [], ...extra,
});
const unique = (name: string, slot: string, dps: number, ehp = 0): UniqueTrial => ({
  name, base: "Made-up Base", slot, slotName: slot, replaces: "Old", level: 1, stats: with_(dps, ehp),
});
const upgrades = (uniques: UniqueTrial[], extra: Partial<UpgradeResult> = {}): UpgradeResult => ({
  mode: "conservative", level: 90, before, uniques, missing: [], flasks: [],
  slots: [...new Set(uniques.map((u) => u.slotName))].map((s) => ({ slot: s, slotName: s, item: "Old", links: 0 })), ...extra,
});
const analysis = (extra: Partial<Analysis> = {}): Analysis => ({
  configured: before, conservative: before, cleared: [], enemyIsBoss: "Boss", uber: before, supports: null, ...extra,
});
const supports = (candidates: NonNullable<Analysis["supports"]>["candidates"]) => ({ baseDps: before.CombinedDPS, current: [], replacing: "Weak Support", candidates });
const removal = (name: string, points = 1, lines: string[] = []): PassiveRemoval => ({ id: ++id, name, kind: "Notable", lines, dropped: [name], masteries: [], points, stats: before });
const cleanup = (removed: PassiveRemoval[], extra: Partial<CleanupResult> = {}): CleanupResult => ({
  base: before, passives: removed, groups: [], supports: [], reserved: [], cross: [], charges: { endurance: false, frenzy: false, power: false }, lines: [], ...extra,
});
const prices = (list: Record<string, number>) => (name: string): Price | null => (name in list ? { chaos: list[name], thin: false } : null);

const steps = (extra: Partial<NextStepInput>) =>
  nextSteps({ game: "poe1", goal: "damage", mode: "conservative", level: 90, stats: before, divine: 100, ...extra });
const titles = (extra: Partial<NextStepInput>) => steps(extra).map((s) => s.title);

describe("nextSteps", () => {
  it("ranks passives, items, gems and pantheon together by gain for their cost", () => {
    const god = (value: string, ehp: number) => ({ value, label: `Soul of ${value}`, stats: with_(0, ehp) });
    expect(
      titles({
        goal: "balanced",
        passives: passives([passive("Three Points", 3, 0.12)]), // 6% / 4
        upgrades: upgrades([unique("Cheap", "Ring 1", 0.06), unique("Dear", "Belt", 0.4)]), // 3% / 1.1, 20% / 11
        uniquePrice: prices({ Cheap: 10, Dear: 1000 }),
        analysis: analysis({
          supports: supports([{ name: "Better", level: 20, stats: { CombinedDPS: 1_100_000 } }]), // 5% / 1.05
          pantheonMajor: { current: "A", options: [god("A", 0), god("B", 0.08)] }, // 4%
        }),
        gemPrice: prices({ Better: 5 }),
      }),
    ).toEqual(["Replace Weak Support with Better", "Set your major pantheon god to Soul of B", "Buy Cheap for Ring 1", "Buy Dear for Belt", "Take Three Points"]);
  });

  it("puts what stops the build working first, and leaves the rest to the health check", () => {
    const list = steps({
      stats: { ...before, Str: 50, ReqStr: 100, Dex: 50, ReqDex: 100, Int: 50, ReqInt: 100, ChaosResist: -60 },
      passives: passives([passive("A", 1, 0.1)]),
    });
    expect(list.map((s) => s.source)).toEqual(["health", "health", "passives"]);
    expect(list[0]).toMatchObject({ title: "Fix first: Not enough strength: 50 / 100", gain: null });
  });

  it("lists at most five, and two of a kind unless there's room", () => {
    const many = passives([1, 2, 3, 4, 5, 6].map((n) => passive(`P${n}`, 1, n / 100)));
    const items = { upgrades: upgrades([unique("X", "Ring 1", 0.01), unique("Y", "Belt", 0.011), unique("Z", "Amulet", 0.012)]), uniquePrice: prices({ X: 100, Y: 100, Z: 100 }) };
    expect(titles({ passives: many })).toEqual(["Take P6", "Take P5", "Take P4", "Take P3", "Take P2"]);
    expect(titles({ passives: many, ...items })).toEqual(["Take P6", "Take P5", "Buy Z for Amulet", "Buy Y for Belt", "Take P4"]);
  });

  it("suggests one item per slot, and an item once", () => {
    const u = upgrades([unique("X", "Ring 1", 0.1), unique("Y", "Ring 1", 0.09), unique("X", "Ring 2", 0.08)]);
    expect(titles({ upgrades: u, uniquePrice: prices({ X: 1, Y: 1 }) })).toEqual(["Buy X for Ring 1"]);
  });

  it("counts points to spend as free and points from levelling as a cost", () => {
    const list = steps({ passives: passives([passive("A", 2, 0.2)], 111) });
    expect(list[0].cost).toBe("1 point you have to spend, 1 point from levelling");
    // At level 100 there are no more points to come (99 + 23 from quests).
    expect(titles({ passives: passives([passive("A", 2, 0.2)], 122, { level: 100 }) })).toEqual([]);
    expect(titles({ passives: passives([passive("A", 2, 0.2)], 120, { level: 100 }) })).toEqual(["Take A"]);
  });

  it("pays with passives that do nothing, naming only the ones it needs", () => {
    const p = passives([passive("A", 1, 0.2), passive("B", 1, 0.1)]);
    const list = steps({ passives: p, cleanup: cleanup([removal("Dead One", 2), removal("Dead Two")]) });
    const cost = "1 point from respeccing Dead One (does nothing Path of Building measures)";
    expect(list.map((s) => s.cost)).toEqual([cost, cost]);
  });

  it("never respecs passives that only look dead", () => {
    const p = passives([passive("A", 1, 0.2, 0.2)]);
    // No damage from the main skill: every damage passive changes nothing.
    const noDamage = cleanup([removal("Damage Node")], { base: { ...before, CombinedDPS: 0 } });
    expect(steps({ passives: p, cleanup: noDamage })[0].cost).toBe("1 point from levelling");
    // The charge is only switched off in Path of Building.
    const charge = cleanup([removal("Endurance", 1, ["+1 to Maximum Endurance Charges"])], { lines: ["Gain an Endurance Charge every second"] });
    expect(steps({ passives: p, cleanup: charge })[0].cost).toBe("1 point from levelling");
  });

  it("ranks by the goal, and only Damage and Defence list something with a drawback", () => {
    const support = analysis({ supports: supports([{ name: "Glass", level: 20, stats: with_(0.2, -0.1) }]) });
    expect(titles({ goal: "damage", analysis: support })).toEqual(["Replace Weak Support with Glass"]);
    expect(steps({ goal: "damage", analysis: support })[0].drawbacks).toEqual(["Effective HP −10%"]);
    expect(titles({ goal: "balanced", analysis: support })).toEqual([]);
    expect(titles({ goal: "defence", analysis: support })).toEqual([]);
  });

  it("prices PoE2 supports: lineage ones are traded, the others cut from an uncut gem", () => {
    const a = analysis({
      supports: supports([
        { name: "Lineage", level: 1, lineage: true, stats: with_(0.3, 0) },
        { name: "Plain", level: 1, lineage: false, stats: with_(0.1, 0) },
      ]),
    });
    const poe2 = { game: "poe2" as const, analysis: a, divine: 300 };
    // Only one support is replaced, so only one is suggested: the plain one unless the lineage one is cheap.
    expect(steps({ ...poe2, gemPrice: prices({ Lineage: 3000 }) })).toMatchObject([{ title: "Replace Weak Support with Plain", cost: "an uncut support gem" }]);
    expect(steps({ ...poe2, gemPrice: prices({ Lineage: 30 }) })).toMatchObject([{ title: "Replace Weak Support with Lineage", buy: { type: "gem" } }]);
  });

  it("suggests better flask mods, for active flasks only", () => {
    const flask = (slot: string, active: boolean) => ({
      slot, slotName: slot, flask: "Silver Flask", active, plain: before,
      prefixes: [{ modId: "a", lines: ["made-up prefix"], stats: with_(0.04, 0) }], suffixes: [],
    });
    const list = steps({ upgrades: upgrades([], { flasks: [flask("Flask 1", true), flask("Flask 2", false)] }) });
    expect(list.map((s) => s.title)).toEqual(["Reroll Flask 1"]);
    expect(list[0].gain!.goal).toBeCloseTo(0.04);
  });

  it("uses the uber boss stats for Bossing", () => {
    const uber = with_(-0.7, -0.5);
    const a = analysis({ uber, supports: { ...supports([{ name: "S", level: 20, stats: { ...uber, CombinedDPS: uber.CombinedDPS * 1.1 } }]), baseDps: uber.CombinedDPS } });
    const [s] = steps({ goal: "bossing", mode: "boss", analysis: a });
    expect(s.gain!.dps).toBeCloseTo(0.1);
    expect(s.gain!.ehp).toBe(0);
  });

  it("returns nothing when no check has anything worth doing", () => {
    expect(steps({})).toEqual([]);
    expect(steps({ passives: passives([passive("Tiny", 1, NEXT_STEPS.minGain / 2)]) })).toEqual([]);
  });
});
