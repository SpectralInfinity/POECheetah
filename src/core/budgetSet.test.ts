import { describe, expect, it } from "vitest";
import { findBudgetSet, type SetPiece, type SetTrial } from "./budgetSet";
import type { Goal } from "./goals";
import type { Stats } from "./stats";
import type { UniqueTrial, UpgradeResult } from "./upgrades";

const before: Stats = { CombinedDPS: 1000, TotalEHP: 10_000, FireResist: 75, FireResistTotal: 75, Str: 100, ReqStr: 100 };

interface Item {
  name: string;
  slots: string[];
  price: number;
  base?: string;
  level?: number;
  /** Relative changes, added up over a set. */
  dps?: number;
  ehp?: number;
  /** Uncapped fire resistance, strength, and the strength it needs. */
  fire?: number;
  str?: number;
  reqStr?: number;
}

/** A small game: changes add up, fire resistance caps at 75, a two-handed "Bow" doesn't go with a shield. */
function game(items: Item[], slots: Partial<UpgradeResult["slots"][number]>[] = []) {
  const find = (name: string) => items.find((i) => i.name === name)!;
  const wear = (set: string[]): Stats => {
    const own = set.map(find);
    const sum = (k: "dps" | "ehp" | "fire" | "str") => own.reduce((n, i) => n + (i[k] ?? 0), 0);
    const fire = 75 + sum("fire");
    return {
      CombinedDPS: 1000 * (1 + sum("dps")),
      TotalEHP: 10_000 * (1 + sum("ehp")),
      FireResist: Math.min(75, fire),
      FireResistTotal: fire,
      Str: 100 + sum("str"),
      ReqStr: Math.max(100, ...own.map((i) => i.reqStr ?? 0)),
    };
  };
  const names = [...new Set(items.flatMap((i) => i.slots))];
  const result: UpgradeResult = {
    mode: "conservative",
    level: 90,
    before,
    slots: names.map((n) => ({ slot: n, slotName: n, item: "Old, Thing", links: 0, ...slots.find((s) => s.slotName === n) })),
    uniques: items.flatMap((i) =>
      i.slots.map((s): UniqueTrial => ({ name: i.name, base: i.base ?? "Base", slot: s, slotName: s, replaces: "Old", level: i.level ?? 60, stats: wear([i.name]) })),
    ),
    missing: [],
    flasks: [],
  };
  const asked: SetPiece[][] = [];
  const trySets = async (sets: SetPiece[][]): Promise<SetTrial[]> => {
    asked.push(...sets);
    return sets.map((set) =>
      set.some((p) => p.name === "Bow") && set.some((p) => p.name === "Shield") ? { removed: [] } : { stats: wear(set.map((p) => p.name)), removed: [] },
    );
  };
  const prices = {
    price: (n: string) => ({ chaos: find(n).price, thin: false }),
    linkedPrice: (n: string) => (n === "Linked" ? { chaos: find(n).price * 5, thin: false, note: "6-linked" } : null),
  };
  return { asked, wear, find: (goal: Goal, budget: number) => findBudgetSet(result, goal, prices, budget, trySets) };
}

describe("budget upgrade sets", () => {
  it("combines an item with a drawback and one that makes up for it, that one first", async () => {
    const g = game([
      { name: "Hot", slots: ["Ring 1"], price: 50, dps: 0.4, fire: -30 },
      { name: "Cool", slots: ["Belt"], price: 10, fire: 35 },
      { name: "Plain", slots: ["Ring 1"], price: 50, dps: 0.1 },
    ]);
    const set = await g.find("balanced", 100);
    expect(set.steps.map((s) => s.name)).toEqual(["Cool", "Hot"]);
    expect(set).toMatchObject({ cost: 60, drawbacks: [], single: { name: "Plain" } });
    expect(set.gain).toBeCloseTo(0.2);
    expect(set.steps.every((s) => s.drawbacks.length === 0 && !s.withNext)).toBe(true);
    // Too dear together: the item that's fine alone.
    expect((await g.find("balanced", 55)).steps.map((s) => s.name)).toEqual(["Plain"]);
  });

  it("puts the strength on before the item that needs it", async () => {
    const g = game([
      { name: "Heavy", slots: ["Helmet"], price: 1, dps: 0.5, reqStr: 150 },
      { name: "Strong", slots: ["Belt"], price: 90, str: 60, dps: 0.02 },
    ]);
    expect((await g.find("damage", 100)).steps.map((s) => s.name)).toEqual(["Strong", "Heavy"]);
    expect((await g.find("damage", 50)).steps).toEqual([]);
  });

  it("says when two items only work put on together", async () => {
    const g = game([
      { name: "A", slots: ["Helmet"], price: 1, dps: 0.3, str: -20 },
      { name: "B", slots: ["Belt"], price: 1, dps: 0.3, str: 60, reqStr: 145 },
      { name: "C", slots: ["Boots"], price: 1, dps: 0.01, str: 15 },
    ]);
    const set = await g.find("damage", 10);
    expect(set.steps.at(-1)?.withNext).toBe(false);
    const blocked = game([
      { name: "A", slots: ["Helmet"], price: 1, dps: 0.3, str: 30, reqStr: 160 },
      { name: "B", slots: ["Belt"], price: 1, dps: 0.3, str: 30, reqStr: 160 },
    ]);
    expect((await blocked.find("damage", 10)).steps.map((s) => s.withNext)).toEqual([true, false]);
  });

  it("wears two of the same ring but not two of the same jewel or flask, and nothing above the character's level", async () => {
    const g = game([
      { name: "Loop", slots: ["Ring 1", "Ring 2"], price: 5, dps: 0.1 },
      { name: "Gem", slots: ["Jewel 1", "Jewel 2"], price: 5, dps: 0.1 },
      { name: "High", slots: ["Belt"], price: 5, dps: 0.9, level: 95 },
    ]);
    expect((await g.find("damage", 100)).steps.map((s) => s.name).sort()).toEqual(["Gem", "Loop", "Loop"]);
    expect((await g.find("damage", 10)).cost).toBe(10);
  });

  it("prices items for a linked slot with links, and leaves out ones not sold linked", async () => {
    const g = game(
      [
        { name: "Linked", slots: ["Body Armour"], price: 10, ehp: 0.2 },
        { name: "Bare", slots: ["Body Armour"], price: 1, ehp: 0.9 },
      ],
      [{ slotName: "Body Armour", links: 6 }],
    );
    const set = await g.find("defence", 60);
    expect(set.steps.map((s) => [s.name, s.price.chaos])).toEqual([["Linked", 50]]);
    expect(set.unlinked).toBe(1);
    expect((await g.find("defence", 40)).steps).toEqual([]);
  });

  it("leaves a life flask when the build has one", async () => {
    const items = [
      { name: "Smoke", slots: ["Flask 1", "Flask 2"], price: 1, dps: 0.2 },
      { name: "Dust", slots: ["Flask 1", "Flask 2"], price: 1, dps: 0.1 },
      { name: "Blood", slots: ["Flask 1", "Flask 2"], price: 1, dps: 0.05, base: "Divine Life Flask" },
    ];
    const life = { item: "Seething Divine Life Flask of Sealing" };
    const names = async (slots: object[]) => (await game(items, slots).find("damage", 9)).steps.map((s) => s.name).sort();
    expect(await names([{ slotName: "Flask 1", ...life }, { slotName: "Flask 2", ...life }])).toEqual(["Blood", "Smoke"]);
    expect(await names([])).toEqual(["Dust", "Smoke"]);
  });

  it("never offers items that can't be worn together, or an item that adds under 1%", async () => {
    const g = game([
      { name: "Bow", slots: ["Weapon 1"], price: 1, dps: 0.3 },
      { name: "Shield", slots: ["Weapon 2"], price: 1, dps: 0.2 },
      { name: "Trinket", slots: ["Belt"], price: 1, dps: 0.005 },
    ]);
    expect((await g.find("damage", 100)).steps.map((s) => s.name)).toEqual(["Bow"]);
  });

  it("finds the best affordable set that trying every one would, or close to it", async () => {
    // Fixed pseudo-random items: 5 slots of 4.
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 12; round++) {
      const items: Item[] = Array.from({ length: 20 }, (_, i) => ({
        name: `I${i}`,
        slots: [`S${"ABCDE"[i % 5]}`],
        price: Math.ceil(random() * 60),
        dps: random() * 0.4 - 0.05,
        ehp: random() * 0.2 - 0.05,
        fire: Math.round(random() * 60 - 35),
      }));
      const g = game(items);
      let best = 0;
      const all = (slot: number, set: Item[]) => {
        if (set.reduce((n, i) => n + i.price, 0) > 100) return;
        if (slot === 5) {
          const s = g.wear(set.map((i) => i.name));
          const ehp = s.TotalEHP / 10_000 - 1;
          if (s.FireResist >= 75 && ehp >= -0.05) best = Math.max(best, (s.CombinedDPS / 1000 - 1 + ehp) / 2 - 0.01 * set.length);
          return;
        }
        all(slot + 1, set);
        for (let i = slot; i < 20; i += 5) all(slot + 1, [...set, items[i]]);
      };
      all(0, []);
      const found = await g.find("balanced", 100);
      expect(found.cost).toBeLessThanOrEqual(100);
      expect(found.gain - 0.01 * found.steps.length).toBeGreaterThan(best * 0.93 - 1e-9);
    }
  });
});
