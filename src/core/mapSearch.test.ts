import { describe, expect, it } from "vitest";
import data from "../data/map-mods-3.30.0.json";
import { baseWarning, judgeMapMods, lineKey, mapSearch, SEARCH_LIMIT, type JudgedMapMod, type MapModsResult } from "./mapSearch";
import type { Stats } from "./stats";

const pool = data.mods;
const base: Stats = {
  CombinedDPS: 100_000, TotalEHP: 50_000, NetLifeRegen: 900, TotalBuildDegen: 400, LifePerSecondCost: 250,
  PhysicalMaximumHitTaken: 15_000, FireMaximumHitTaken: 60_000, ColdMaximumHitTaken: 40_000,
  LightningMaximumHitTaken: 55_000, ChaosMaximumHitTaken: 19_000,
};
const result = (mods: [string[], Stats][], from: Stats = base): MapModsResult => ({
  base: from,
  mods: mods.map(([lines, change]) => ({ key: lines[0], lines, stats: { ...from, ...change } })),
});
const NO_REGEN = "Players cannot Regenerate Life, Mana or Energy Shield";
const MAX_RES = "Players have minus (%d to %d)%% to all maximum Resistances";
const byText = (mods: JudgedMapMod[], text: string) => mods.filter((m) => m.id.includes(text));

/** What the game does with `"!a|b"`: a map lights up unless its text has one of the parts. */
const lightsUp = (search: string, map: string) => !new RegExp(search.slice(2, -1), "i").test(map);

/** A mod's lines as a map shows them, with real numbers. */
const rolled = (lines: string[]) => lines.join("\n").replace(/\((\d+)-\d+\)/g, "$1");

const HEADER = `Item Class: Maps
Rarity: Rare
Fate Solitude
Strand Map
--------
Map Tier: 16
Atlas Drops: +90% (augmented)
Item Rarity: +50% (augmented)
Monster Pack Size: +30% (augmented)
--------
Item Level: 83
--------
`;

describe("judging map mods", () => {
  it("matches PoB's text to the game's, whatever the numbers", () => {
    expect(lineKey(MAX_RES)).toBe(lineKey("Players have -(5-12)% to all maximum Resistances"));
    expect(lineKey(MAX_RES)).toBe(lineKey("Players have -20% to all maximum Resistances"));
    expect(lineKey("+(%d to %d)%% to Monster Critical Strike Multiplier")).toBe(lineKey("+45% to Monster Critical Strike Multiplier"));
  });

  it("avoids mods that make self-damage outpace regeneration, also while casting", () => {
    const mods = judgeMapMods(pool, result([
      [[NO_REGEN], { NetLifeRegen: -400 }],
      [["Players have %d%% less Recovery Rate of Life and Energy Shield"], { NetLifeRegen: 100 }],
    ]));
    expect(byText(mods, NO_REGEN)[0]).toMatchObject({ level: "avoid", reasons: ["you burn 400 life/s more than you regenerate"] });
    expect(byText(mods, "less Recovery Rate")[0]).toMatchObject({ level: "avoid", reasons: ["you lose 150 life/s while casting"] });
  });

  it("ignores regeneration on a build that doesn't damage itself", () => {
    const calm = { ...base, TotalBuildDegen: 0 };
    expect(byText(judgeMapMods(pool, result([[[NO_REGEN], { NetLifeRegen: 0 }]], calm)), NO_REGEN)[0].level).toBe("fine");
  });

  it("separates dangerous losses from small ones, and says what PoB can't judge", () => {
    const mods = judgeMapMods(pool, result([
      [["(%d to %d)%% increased Monster Damage"], { TotalEHP: 40_000 }],
      [["Players are Cursed with Enfeeble"], { CombinedDPS: 60_000 }],
      [["Monsters are Hexproof"], {}],
    ]));
    expect(byText(mods, "increased Monster Damage")[0]).toMatchObject({ level: "hurts", reasons: ["effective HP −20%"] });
    expect(byText(mods, "Cursed with Enfeeble")[0]).toMatchObject({ level: "avoid", reasons: ["DPS −40%"] });
    expect(byText(mods, "Hexproof")[0].level).toBe("fine");
    expect(byText(mods, "Drowning Orbs")[0].level).toBe("unknown");
    expect(mods[0].level, "dangerous first").toBe("avoid");
  });

  it("judges tier 17 versions of a known mod", () => {
    const withered = "Monsters Inflict Withered for %d seconds on Hit";
    const mods = judgeMapMods(pool, result([
      [["Monsters gain (%d to %d)%% of their Physical Damage as Extra Chaos Damage", withered], { TotalEHP: 30_000 }],
      [[MAX_RES], { NetLifeRegen: -50 }],
    ]));
    expect(byText(mods, "as Extra Chaos Damage").map((m) => [m.nightmare, m.level])).toEqual(
      expect.arrayContaining([[false, "avoid"], [true, "avoid"]]),
    );
    expect(byText(mods, "to all maximum Resistances").map((m) => m.level)).toEqual(["avoid", "avoid"]);
  });

  it("warns when the build already loses life without map mods", () => {
    expect(baseWarning(base)).toBeNull();
    expect(baseWarning({ ...base, NetLifeRegen: -200 })).toContain("200 life/s");
    expect(baseWarning({ ...base, NetLifeRegen: 100 })).toContain("150 life/s while casting");
  });
});

describe("the search text", () => {
  const mods = judgeMapMods(pool, result([]));

  it("darkens every map with an avoided mod and lights up the others", () => {
    // Every ninth mod avoided (14 of them): more than a real build, in three mixes of wording.
    for (const start of [0, 1, 2]) {
      const bad = mods.filter((_, i) => i % 9 === start);
      const { text, also, tooLong } = mapSearch(mods, new Set(bad.map((m) => m.id)));
      expect(tooLong).toBe(false);
      expect(lightsUp(text, HEADER), text).toBe(true);
      for (const m of mods) {
        const expected = !bad.includes(m) && !also.includes(m.id);
        expect(lightsUp(text, HEADER + rolled(m.lines)), `${text} on ${m.id}`).toBe(expected);
      }
    }
  });

  it("excludes each mod on its own without darkening a plain map", () => {
    for (const m of mods) {
      const { text } = mapSearch(mods, new Set([m.id]));
      expect(lightsUp(text, HEADER + rolled(m.lines)), `${text} on ${m.id}`).toBe(false);
      expect(lightsUp(text, HEADER), text).toBe(true);
    }
  });

  it("names mods it can't tell apart from an avoided one", () => {
    const single = mods.find((m) => m.id === "Monsters gain a Frenzy Charge on Hit")!;
    expect(mapSearch(mods, new Set([single.id])).also).toEqual([
      "Monsters gain a Frenzy Charge on Hit / Monsters have +1 to Maximum Frenzy Charges",
    ]);
  });

  it("is empty with nothing to avoid, and says when it is too long", () => {
    expect(mapSearch(mods, new Set())).toEqual({ text: "", also: [], tooLong: false });
    const all = mapSearch(mods, new Set(mods.map((m) => m.id)));
    expect(all.tooLong).toBe(all.text.length > SEARCH_LIMIT);
  });
});
