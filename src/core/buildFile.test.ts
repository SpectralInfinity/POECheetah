import { describe, expect, it } from "vitest";
import { buildFile } from "./buildFile";
import { planPassives, type PassiveCandidate, type PassiveResult } from "./passives";

const before = { CombinedDPS: 1000, TotalEHP: 10_000 };
const node = (id: number, name: string, dps: number, path: string[], over: Partial<PassiveCandidate> = {}): PassiveCandidate => ({
  id, kind: "notable", name, lines: [name], points: path.length, via: [], path, stats: { ...before, CombinedDPS: dps }, ...over,
});
const result = (candidates: PassiveCandidate[]): PassiveResult => ({
  before, level: 90, pointsUsed: 100, extraPoints: 0, ascendancyUsed: 6, candidates, masterySwaps: [],
  planner: {
    ascendancy: "Monk3",
    allocated: [{ id: "strength1", choice: "Strength" }, { id: "traps1", weaponSet: 2 }, { id: "traps2", weaponSet: 3 }],
  },
});
const file = (r: PassiveResult) => buildFile("Null <Trap>", planPassives(r, "damage", 10, "poe2"), r.planner, (p) => `+${Math.round(p.dps * 100)}% DPS`)!;
const notes = (r: PassiveResult) => Object.fromEntries(file(r).passives.map((p) => [p.id, p.additional_text]));

describe("build file for the in-game planner", () => {
  it("holds the tree with its weapon sets and choices", () => {
    expect(file(result([]))).toMatchObject({
      name: "Null Trap (POE Cheetah)",
      ascendancy: "Monk3",
      passives: [{ id: "strength1", additional_text: "Choose: Strength" }, { id: "traps1", weapon_set: 2 }, { id: "traps2" }],
    });
  });

  it("adds each advised passive once, with its rank, its gain and the way to it", () => {
    const r = result([
      node(1, "Far", 1200, ["shared", "far"]),
      node(2, "Near", 1300, ["shared"]),
      node(3, "Weak", 900, ["weak"]),
      node(4, "Asc", 1100, ["ascSmall", "asc"], { kind: "ascendancy" }),
    ]);
    expect(file(r).passives).toHaveLength(6 + 1);
    expect(notes(r)).toMatchObject({
      far: "<gold>{Cheetah's pick 2}: +20% DPS",
      shared: "<gold>{Cheetah's pick 1}: +30% DPS\nOn the way to Cheetah's pick 2 (Far)",
      ascSmall: "On the way to Cheetah's ascendancy pick 1 (Asc)",
      asc: "<gold>{Cheetah's ascendancy pick 1}: +10% DPS",
    });
    expect(notes(r)).not.toHaveProperty("weak");
  });

  it("says what a pick costs, and gives nothing without the engine's ids", () => {
    const r = result([node(1, "Glass", 2000, ["glass"], { stats: { CombinedDPS: 2000, TotalEHP: 5000 } })]);
    expect(notes(r).glass).toBe("<gold>{Cheetah's pick 1}: +100% DPS\nCosts: Effective HP -50%");
    expect(buildFile("x", planPassives(r, "damage"), undefined, () => "")).toBeNull();
  });
});
