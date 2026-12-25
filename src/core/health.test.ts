import { describe, expect, it } from "vitest";
import { checkBuild, diffFindings } from "./health";

/** Shaped like the reference build: −50% cold/lightning covered by damage taken as fire. */
const covered = {
  Life: 2959,
  EnergyShield: 69,
  TotalEHP: 56898,
  PhysicalMaximumHitTaken: 31591,
  FireMaximumHitTaken: 47845,
  ColdMaximumHitTaken: 47845,
  LightningMaximumHitTaken: 45998,
  ChaosMaximumHitTaken: 22947,
  FireResist: 90,
  FireResistOverCap: 27,
  ColdResist: -50,
  ColdResistOverCap: 0,
  LightningResist: -50,
  LightningResistOverCap: 0,
  ChaosResist: 75,
  ManaCost: 25,
  ManaUnreserved: 130,
  ManaPerSecondCost: 61.8,
  ManaRegenRecovery: 17.2,
  ManaLeechGainRate: 349.8,
  HitChance: 88,
  Str: 202,
  ReqStr: 159,
  Int: 91,
  ReqInt: 98,
  EffectiveSpellSuppressionChance: 100,
};

const ids = (f: { id: string; severity: string }[]) => f.map((x) => `${x.severity}:${x.id}`);

describe("build health check", () => {
  it("flags the real problems of a build like the reference one", () => {
    expect(ids(checkBuild(covered, 95))).toEqual([
      "warning:hit-chance",
      "warning:attr-Int",
      "warning:pool",
      // Chaos resistance is capped, so the lowest max hit is only a note.
      "info:weak-Chaos",
      "info:res-Cold",
      "info:res-Lightning",
      "info:mana-sustain",
    ]);
  });

  it("warns about the weakest damage type when its resistance isn't capped", () => {
    const f = checkBuild({ ...covered, ChaosResist: 20 }, 95);
    expect(f.find((x) => x.id === "weak-Chaos")).toMatchObject({ severity: "warning", title: "Weak spot: chaos hits" });
  });

  it("warns about uncapped resistance when nothing covers it", () => {
    const f = checkBuild({ ...covered, ColdMaximumHitTaken: 9000 }, 95);
    expect(f.find((x) => x.id === "res-Cold")).toMatchObject({ severity: "warning", title: "Cold resistance -50% is below cap" });
  });

  it("warns when mana can't sustain or afford the skill", () => {
    const f = checkBuild({ ...covered, ManaLeechGainRate: 0, ManaUnreserved: 10 }, 95);
    expect(f.filter((x) => x.id.startsWith("mana")).map((x) => [x.id, x.severity])).toEqual([
      ["mana-cost", "warning"],
      ["mana-sustain", "warning"],
    ]);
  });

  it("stays quiet for a healthy build and skips the pool check at low level", () => {
    const healthy = {
      Life: 5200,
      PhysicalMaximumHitTaken: 30000,
      FireMaximumHitTaken: 40000,
      ColdMaximumHitTaken: 40000,
      LightningMaximumHitTaken: 40000,
      ChaosMaximumHitTaken: 25000,
      FireResist: 75,
      ColdResist: 75,
      LightningResist: 75,
      ChaosResist: 20,
      HitChance: 100,
    };
    expect(checkBuild(healthy, 95)).toEqual([]);
    expect(ids(checkBuild({ ...healthy, Life: 1200 }, 60))).toEqual([]);
    expect(ids(checkBuild({ ...healthy, ChaosResist: -30, EffectiveSpellSuppressionChance: 64 }, 95))).toEqual([
      "warning:res-Chaos",
      "info:suppression",
    ]);
  });

  it("says when a minion skill has no minion to calculate", () => {
    expect(checkBuild({ ...covered, MinionMissing: 1 }, 95)[0].id).toBe("minion-missing");
    expect(checkBuild(covered, 95).map((f) => f.id)).not.toContain("minion-missing");
  });

  it("checks PoE2's campaign rewards and Spirit, and leaves PoE1's pool size out", () => {
    const poe2 = { ...covered, QuestRewardsMissing: 19, SpiritUnreserved: -70 };
    const f = checkBuild(poe2, 90, "poe2");
    expect(f.find((x) => x.id === "quest-rewards")?.title).toBe("19 campaign rewards aren't in this code");
    expect(f.find((x) => x.id === "spirit")?.detail).toContain("reserve 70 more Spirit");
    expect(f.map((x) => x.id)).not.toContain("pool");
    expect(f.find((x) => x.id === "spirit")?.detail).toContain("missing campaign rewards");
    // Still in the campaign: the rewards may really be missing.
    expect(checkBuild({ ...poe2, SpiritUnreserved: 0 }, 40, "poe2").map((x) => x.id)).not.toContain("quest-rewards");
    expect(checkBuild({ ...poe2, QuestRewardsMissing: 2 }, 90, "poe2").map((x) => x.id)).not.toContain("quest-rewards");
  });

  it("says when a PoE2 code leaves out which effect of a passive was picked", () => {
    const f = checkBuild({ ...covered, ChoicesMissing: 2 }, 90, "poe2");
    expect(f.find((x) => x.id === "choices")?.title).toBe("2 passives' choices aren't in this code");
    expect(checkBuild({ ...covered, ChoicesMissing: 0 }, 90, "poe2").map((x) => x.id)).not.toContain("choices");
  });

  it("doesn't warn a Chaos Inoculation build about chaos resistance", () => {
    const { ChaosMaximumHitTaken: _, ...ci } = { ...covered, Life: 1, ChaosResist: -21 };
    expect(checkBuild(ci, 90).map((x) => x.id)).not.toContain("res-Chaos");
  });

  it("lists what an item swap adds and removes", () => {
    const before = checkBuild(covered, 95);
    const after = checkBuild({ ...covered, Int: 111, LightningMaximumHitTaken: 12000 }, 95);
    const { added, removed } = diffFindings(before, after);
    expect(added.map((f) => f.id)).toEqual(["weak-Lightning"]);
    expect(removed.map((f) => f.id)).toEqual(["attr-Int"]);
    // The resist finding changes from "covered" to a warning: same id, so not listed as added.
    expect(after.find((f) => f.id === "res-Lightning")?.severity).toBe("warning");
  });
});
