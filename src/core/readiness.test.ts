import { describe, expect, it } from "vitest";
import { hitShare, mapCheck, mappingScore, readiness, type ReadinessResult } from "./readiness";

// Made-up numbers shaped like the engine's `readiness` result.
const hits = { PhysicalMaximumHitTaken: 9000, FireMaximumHitTaken: 40000, ColdMaximumHitTaken: 30000, LightningMaximumHitTaken: 30000, ChaosMaximumHitTaken: 12000 };
const burnBuild = (over: Record<string, number> = {}) => ({
  CombinedDPS: 800_000,
  TotalDot: 800_000,
  TotalDPS: 0,
  Duration: 1.5,
  Life: 5000,
  NetLifeRegen: 900,
  TotalBuildDegen: 400,
  TotalEHP: 50_000,
  ...hits,
  ...over,
});
const skill = (name: string, pinnacleHits: number, uberHits: number) => ({
  name,
  damageType: "Spell",
  pinnacle: { NumberOfDamagingHits: pinnacleHits, totalTakenHit: 5000 / pinnacleHits },
  uber: { NumberOfDamagingHits: uberHits, totalTakenHit: 5000 / uberHits },
});

function result(over: Partial<ReadinessResult> = {}): ReadinessResult {
  return {
    mapping: burnBuild(),
    pinnacle: burnBuild({ CombinedDPS: 600_000, TotalDot: 600_000 }),
    uber: burnBuild({ CombinedDPS: 200_000, TotalDot: 200_000 }),
    bossSkills: [
      skill("Shaper Slam", 1.5, 0.6),
      skill("Exarch Ball", 4, 3.8),
      skill("Sirus Meteor", 0.5, 0.3),
      skill("Shaper Beam", 0, 0),
    ],
    mapMods: [
      { key: "of Smothering", stats: burnBuild({ NetLifeRegen: 100 }) },
      { key: "of Exposure", stats: burnBuild({ NetLifeRegen: 400 }) },
      { key: "of Stasis", stats: burnBuild({ NetLifeRegen: -400 }) },
    ],
    juiced: burnBuild({ NetLifeRegen: -300 }),
    map: null,
    ...over,
  };
}

describe("mappingScore", () => {
  it("scores a burn by damage per cast and a hit skill by DPS", () => {
    expect(mappingScore(burnBuild())).toEqual({ score: 1_200_000, perCast: true });
    expect(mappingScore({ CombinedDPS: 500_000, TotalDPS: 500_000, Duration: 4 })).toEqual({ score: 500_000, perCast: false });
  });

  it("counts only hits for reflect", () => {
    expect(hitShare(burnBuild())).toBe(0);
    expect(hitShare({ CombinedDPS: 100, TotalDPS: 60 })).toBeCloseTo(0.6);
  });
});

describe("readiness", () => {
  it("gives a verdict per content with the numbers that decided it", () => {
    const [t16, juiced, pinnacle, uber] = readiness(result());
    expect(t16.verdict).toBe("ready");
    expect(t16.notes.join(" ")).toMatch(/cannot Regenerate/);
    expect(t16.notes.join(" ")).toMatch(/Reflect maps are safe/);
    expect(juiced.verdict).toBe("risky");
    expect(juiced.reasons[0]).toMatch(/Smothering.*Exposure.*300 life\/s/);
    expect(pinnacle.verdict).toBe("slow");
    expect(pinnacle.notes.join(" ")).toMatch(/Avoid Sirus Meteor/);
    expect(uber.verdict).toBe("not ready");
    expect(uber.reasons[0]).toMatch(/One hit kills you: Shaper Slam/);
  });

  it("says when self-damage outpaces regeneration without any map mod", () => {
    const [t16] = readiness(result({ mapping: burnBuild({ NetLifeRegen: -50 }) }));
    expect(t16.verdict).toBe("not ready");
    expect(t16.reasons[0]).toMatch(/50 life\/s with no map mods/);
  });

  it("flags a single red map mod that makes the build burn", () => {
    const r = result({ mapMods: [{ key: "of Smothering", stats: burnBuild({ NetLifeRegen: -20 }) }] });
    expect(readiness(r)[0].verdict).toBe("risky");
    expect(readiness(r)[0].reasons[0]).toMatch(/"of Smothering": reroll/);
  });

  it("counts the life a Lifetap skill costs while casting", () => {
    const cost = { LifePerSecondCost: 300 };
    const r = result({
      mapping: burnBuild(cost),
      juiced: burnBuild({ ...cost, NetLifeRegen: 200 }),
      mapMods: [{ key: "of Smothering", stats: burnBuild({ ...cost, NetLifeRegen: 100 }) }],
    });
    const [t16, juiced] = readiness(r);
    expect(t16.verdict).toBe("risky");
    expect(t16.reasons[0]).toMatch(/"of Smothering" you lose life while casting nonstop \(your skill costs 300 life\/s\)/);
    expect(t16.notes[0]).toBe("Casting nonstop costs 300 life/s: 900 life/s of regeneration over your burn, 600 while casting.");
    expect(juiced.reasons[0]).toMatch(/you lose 100 life\/s while casting nonstop/);
    expect(readiness(result({ mapping: burnBuild({ LifePerSecondCost: 1000 }) }))[0].reasons[0]).toMatch(/lose 100 life\/s while casting nonstop.*even with no map mods/);
  });

  it("doesn't judge damage when the main skill deals none, but still judges survival", () => {
    const none = (over = {}) => burnBuild({ CombinedDPS: 0, TotalDot: 0, TotalBuildDegen: 0, ...over });
    const r = result({ mapping: none(), pinnacle: none(), uber: none(), juiced: none(), bossSkills: [skill("Shaper Slam", 1.5, 0.6)] });
    const [t16, juiced, pinnacle, uber] = readiness(r);
    expect([t16.verdict, juiced.verdict, pinnacle.verdict]).toEqual(["unknown", "unknown", "unknown"]);
    expect(t16.reasons[0]).toMatch(/deals no damage in Path of Building/);
    expect(t16.notes.join(" ")).not.toMatch(/Reflect/);
    expect(uber.verdict).toBe("risky");
    expect(uber.reasons[0]).toMatch(/One hit kills you/);
    expect(readiness({ ...r, mapping: none({ TotalBuildDegen: 400, NetLifeRegen: -50 }) })[0].verdict).toBe("not ready");
  });

  it("ignores sustain for a build without self-damage", () => {
    const calm = burnBuild({ TotalBuildDegen: 0, NetLifeRegen: 0 });
    const [t16, juiced] = readiness(result({ mapping: calm, juiced: calm }));
    expect(t16.verdict).toBe("ready");
    expect(juiced.verdict).toBe("slow");
  });
});

describe("mapCheck", () => {
  const base = burnBuild();
  const map = (all: Record<string, number>) =>
    result({
      map: {
        tier: 16,
        mods: [
          { line: "Players have 60% less Recovery Rate of Life and Energy Shield", key: "of Smothering", slot: "Suffix", modelled: true },
          { line: "Monsters reflect 18% of Elemental Damage", key: "Mirrored", modelled: false },
        ],
        unmatched: ["Monsters have 70% increased Area of Effect"],
        each: [{ key: "of Smothering", stats: burnBuild({ NetLifeRegen: 100, TotalEHP: 30_000 }) }],
        all: burnBuild(all),
        base,
      },
    });

  it("says skip when the mods together make the build burn", () => {
    const c = mapCheck(map({ NetLifeRegen: -200 }))!;
    expect(c.decision).toBe("skip");
    expect(c.mods.map((m) => m.note)).toEqual([
      "net regeneration 900 → 100 life/s; effective HP 50k → 30k",
      "Safe: your damage is over time, and only hits are reflected.",
      "PoB doesn't know this mod.",
    ]);
  });

  it("says careful when casting would drain the life the map leaves", () => {
    const r = map({ NetLifeRegen: 250 });
    r.map!.base = burnBuild({ LifePerSecondCost: 300 });
    expect(mapCheck(r)!.text).toBe("Careful: casting nonstop costs 300 life/s, so you lose 50 life/s while casting on this map.");
  });

  it("says careful when little regeneration is left, and run otherwise", () => {
    expect(mapCheck(map({ NetLifeRegen: 100 }))!.decision).toBe("careful");
    expect(mapCheck(map({ NetLifeRegen: 800 }))!.decision).toBe("run");
    expect(mapCheck(result())).toBeNull();
  });
});
