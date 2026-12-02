import { describe, expect, it } from "vitest";
import { crossFindings, freedPoints, manaForEverySkill, passiveFindings, supportFindings, type CleanupResult } from "./cleanup";

// Made-up numbers shaped like the engine's `cleanup` result.
const base = {
  CombinedDPS: 500_000,
  Duration: 1.9,
  AreaOfEffectRadius: 20,
  TotalEHP: 30_000,
  Life: 3400,
  PhysicalMaximumHitTaken: 8600,
  FireMaximumHitTaken: 35_000,
  ColdMaximumHitTaken: 22_000,
  LightningMaximumHitTaken: 21_000,
  ChaosMaximumHitTaken: 10_000,
  NetLifeRegen: 700,
  ManaUnreserved: 190,
  ManaRegenRecovery: 48,
  Dex: 124,
  ReqDex: 101,
};
const passive = (name: string, lines: string[], change: Record<string, number>, masteries: string[] = []) => ({
  id: name.length,
  name,
  kind: "Notable" as const,
  lines,
  dropped: [name],
  masteries,
  points: 1 + masteries.length,
  stats: { ...base, ...change },
});
const skill = (name: string, over: Partial<CleanupResult["groups"][0]["skills"][0]> = {}) => ({
  name,
  dps: 0,
  crit: 0,
  hits: false,
  hitRate: 0,
  fireOnHit: false,
  igniteChance: 0,
  ignites: false,
  manaCost: 0,
  lifeCost: 0,
  manaPerSecond: 0,
  lifePerSecond: 0,
  ...over,
});

function result(over: Partial<CleanupResult> = {}): CleanupResult {
  return {
    base,
    passives: [
      passive("Endurance", ["+1 to Maximum Endurance Charges"], {}),
      passive("Dreamer", ["30% increased Mana Regeneration Rate"], { ManaUnreserved: 94, ManaRegenRecovery: 41 }, ["12% increased Mana Reservation Efficiency of Skills"]),
      passive("Potency of Will", ["25% increased Skill Effect Duration"], { Duration: 1.25 }),
      passive("Expertise", ["+30 to Dexterity"], { Dex: 94 }),
      passive("Hearty", ["+20 to maximum Life"], { NetLifeRegen: 450 }),
      passive("Acrimony", ["+15% to Damage over Time Multiplier"], { CombinedDPS: 460_000 }),
    ],
    groups: [
      { index: 1, slot: "Helmet", main: true, gems: [], own: [{ name: "Fireball", dps: 500_000, Duration: 1.9, LifeCost: 167, ManaCost: 0, ProjectileCount: 5 }], skills: [skill("Fireball", { dps: 500_000, lifeCost: 167 })] },
      { index: 2, slot: "Gloves", main: false, gems: [], own: [{ name: "Storm Brand", dps: 15_000, LifeCost: 81, ManaCost: 0 }], skills: [skill("Storm Brand", { dps: 15_000, crit: 7.8, hits: true, hitRate: 2.6, lifeCost: 81 })] },
      { index: 3, slot: "Body Armour", main: false, gems: [], own: [], skills: [skill("Flammability", { manaCost: 25 }), skill("Big Spell", { manaCost: 400 })] },
      { index: 4, slot: "Weapon 2 Swap", main: false, gems: [], own: [], skills: [skill("Frost Bomb", { manaCost: 30 })] },
    ],
    supports: [
      { group: 2, slot: "Gloves", name: "Combustion", own: [{ name: "Storm Brand", dps: 15_000, LifeCost: 63, ManaCost: 0 }], mainWithout: base },
      { group: 1, slot: "Helmet", name: "Lifetap", own: [{ name: "Fireball", dps: 500_000, Duration: 1.9, LifeCost: 8, ManaCost: 28, ProjectileCount: 5 }], mainWithout: base },
      { group: 1, slot: "Helmet", name: "Greater Multiple Projectiles", own: [{ name: "Fireball", dps: 500_000, Duration: 1.9, LifeCost: 111, ManaCost: 0, ProjectileCount: 1 }], mainWithout: base },
      { group: 4, slot: "Weapon 2 Swap", name: "Efficacy", own: [], mainWithout: base },
    ],
    reserved: [{ name: "Purity of Fire", mana: 304, life: 0 }],
    cross: [
      { kind: "critRecently", line: "200% increased Spell Damage if you've dealt a Critical Strike in the past 8 seconds", effect: "200% increased Spell Damage", source: { skill: "Storm Brand", crit: 7.8, hitRate: 2.6, uptime: 0.8 }, dps: 500_000, dpsWith: 650_000 },
      { kind: "combustion", line: "Nearby Enemies have -10% to Fire Resistance", skill: "Storm Brand", works: false, dps: 500_000, dpsWith: 500_000 },
    ],
    charges: { endurance: false, frenzy: false, power: false },
    lines: ["+1 to Maximum Endurance Charges"],
    ...over,
  };
}

describe("passiveFindings", () => {
  it("sorts passives into dead, mana, mapping and requirement, and leaves out the ones that matter", () => {
    const f = passiveFindings(result());
    expect(f.map((x) => [x.verdict, x.name])).toEqual([
      ["dead", "Endurance"],
      ["mana", "Dreamer"],
      ["mapping", "Potency of Will"],
      ["requirement", "Expertise"],
    ]);
    expect(f[0].text).toMatch(/Nothing in your build generates endurance charges/);
    expect(f[1].text).toMatch(/96 less mana free \(94 left\).*holds the mastery "12% increased Mana Reservation Efficiency of Skills".*Keep it: Big Spell costs 400/);
    expect(f[2].text).toMatch(/\+52% damage per cast while mapping/);
    expect(f[3].text).toMatch(/^Without it dexterity drops to 94, below the 101/);
    expect(freedPoints(f)).toBe(1);
  });

  it("says when a charge generator exists but PoB has the charges off", () => {
    const f = passiveFindings(result({ lines: ["+1 to Maximum Endurance Charges", "Gain 1 Endurance Charge every second if you've been Hit Recently"] }));
    expect(f[0].text).toMatch(/can generate endurance charges but PoB's settings have them off/);
  });

  it("says a mana passive is safe to drop when the mana left still pays every skill", () => {
    const r = result();
    r.groups[2].skills[1].manaCost = 20;
    expect(passiveFindings(r).find((x) => x.name === "Dreamer")!.text).toMatch(/Safe to drop if mana feels fine: your most expensive mana skill \(Flammability\) costs 25/);
  });
});

describe("passiveFindings with full reservations", () => {
  it("says a passive keeps an aura on when mana is fully reserved", () => {
    const r = result({ passives: [passive("Sovereignty", ["10% increased effect of Non-Curse Auras from your Skills"], { ManaUnreserved: -69 })] });
    expect(passiveFindings(r)[0]).toMatchObject({ verdict: "requirement" });
    expect(passiveFindings(r)[0].text).toMatch(/would need 69 more mana than you have, so one would switch off/);
  });
});

describe("supportFindings", () => {
  it("explains a support that does nothing, what useful ones do, and weapon swap gems", () => {
    const f = supportFindings(result());
    expect(f.map((x) => [x.verdict, x.name])).toEqual([
      ["costly", "Combustion"],
      ["unused", "Efficacy"],
      ["useful", "Lifetap"],
      ["useful", "Greater Multiple Projectiles"],
    ]);
    expect(f[0].text).toMatch(/Storm Brand can't ignite.*"…to Attacks" doesn't count.*only makes the skill cost more/);
    expect(f[2].text).toBe("Fireball: pays its cost with life (28 mana without it)");
    expect(f[3].text).toBe("Fireball: +400% projectiles");
  });

  it("counts a support that lowers reservation", () => {
    const r = result();
    r.supports = [{ group: 3, slot: "Boots", name: "Enlighten", own: [], mainWithout: { ...base, ManaUnreserved: 120 } }];
    expect(supportFindings(r)[0]).toMatchObject({ verdict: "useful", text: "reserves 70 less mana (120 free without it)" });
  });
});

describe("crossFindings and mana", () => {
  it("adds another skill's crit bonus at its uptime, and skips a Combustion that can't ignite", () => {
    const f = crossFindings(result());
    expect(f).toHaveLength(1);
    expect(Math.round(f[0].gain)).toBe(24);
    expect(f[0].text).toMatch(/Storm Brand's crits \(7.8% crit, 2.6 hits a second: a crit in 80% of 8-second windows\)/);
  });

  it("doesn't add Combustion when PoB already counts it on the main skill", () => {
    const r = result();
    r.cross[1] = { ...r.cross[1], works: true, dpsWith: 540_000 };
    expect(crossFindings(r).some((f) => /Combustion/.test(f.text))).toBe(true);
    r.supports[0] = { ...r.supports[0], mainWithout: { ...base, CombinedDPS: 460_000 } };
    expect(crossFindings(r).some((f) => /Combustion/.test(f.text))).toBe(false);
  });

  it("lists what each skill costs and what pays it, skipping the weapon swap", () => {
    const m = manaForEverySkill(result());
    expect(m.skills.map((s) => [s.name, s.payer, s.severity])).toEqual([
      ["Fireball", "life", "ok"],
      ["Storm Brand", "life", "ok"],
      ["Flammability", "mana", "ok"],
      ["Big Spell", "mana", "cannot"],
    ]);
    expect(m.skills[3].text).toMatch(/Costs 400 mana but only 190 is free: you can't cast it. Link it to Lifetap/);
  });
});
