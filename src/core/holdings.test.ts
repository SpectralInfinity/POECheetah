import { describe, expect, it } from "vitest";
import { earnedSeries, holdingsSnapshot, readHolding, setHolding, valueHoldings } from "./holdings";
import { income } from "./stash";

const HOUR = 3_600_000;
const copied = (name: string, stack: string) => `Item Class: Stackable Currency\r\nRarity: Currency\r\n${name}\r\n--------\r\nStack Size: ${stack}\r\n--------\r\nMade-up text\r\n`;
const prices = new Map([["Divine Orb", 250], ["Exalted Orb", 1], ["Made-up Rune", 5]]);
const snap = (at: number, counts: Record<string, number>, p = prices) =>
  holdingsSnapshot("Standard", valueHoldings(Object.entries(counts).map(([name, count]) => ({ name, count, at })), p), at);

describe("copied stacks", () => {
  it("reads the name and count, whatever the thousands separator", () => {
    expect(readHolding(copied("Divine Orb", "12/10"), 5)).toEqual({ name: "Divine Orb", count: 12, at: 5, stacks: true });
    for (const n of ["1,234/5,000", "1.234/5000", "1\u00a0234/5000"]) expect(readHolding(copied("Exalted Orb", n), 0)?.count).toBe(1234);
  });

  it("leaves out gear and other text, and marks what doesn't stack", () => {
    expect(readHolding("Item Class: Rings\nRarity: Unique\nMade-up Loop\nRuby Ring\n--------\nItem Level: 80", 0)).toBeNull();
    expect(readHolding("just some text", 0)).toBeNull();
    expect(readHolding("Item Class: Support Gems\nRarity: Gem\nMade-up Lineage\n--------\nSupport", 0)).toMatchObject({ count: 1, stacks: false });
  });

  it("replaces a stack copied again instead of adding it", () => {
    let list = setHolding([], { name: "Divine Orb", count: 2, at: 1 });
    list = setHolding(list, { name: "Exalted Orb", count: 9, at: 2 });
    list = setHolding(list, { name: "Divine Orb", count: 3, at: 3 });
    expect(list).toEqual([{ name: "Divine Orb", count: 3, at: 3 }, { name: "Exalted Orb", count: 9, at: 2 }]);
  });
});

describe("the list's value", () => {
  it("prices each line, best first, and leaves unpriced items out of the snapshot", () => {
    const lines = valueHoldings([{ name: "Mystery", count: 4, at: 0 }, { name: "Exalted Orb", count: 9, at: 0 }, { name: "Divine Orb", count: 2, at: 0 }], prices);
    expect(lines.map((l) => [l.name, l.value])).toEqual([["Divine Orb", 500], ["Exalted Orb", 9], ["Mystery", null]]);
    const s = holdingsSnapshot("Standard", lines, 7);
    expect(s).toMatchObject({ at: 7, league: "poe2/Standard", total: 509 });
    expect(s.tabs.map((t) => t.name)).toEqual(["Divine Orb", "Exalted Orb"]);
  });
});

describe("what was earned", () => {
  it("doesn't count an item's first count as income", () => {
    const series = earnedSeries([
      snap(0, { "Exalted Orb": 10 }),
      snap(HOUR, { "Exalted Orb": 30, "Divine Orb": 4 }),
      snap(2 * HOUR, { "Exalted Orb": 30, "Divine Orb": 5 }),
    ]);
    expect(series.map((s) => s.total)).toEqual([10, 30, 280]);
    expect(income(series)).toMatchObject({ change: 270, perHour: 135 });
  });

  it("counts a stack used up, but not one taken off the list or unpriced for a day", () => {
    const noDivine = new Map([...prices].filter(([n]) => n !== "Divine Orb"));
    const series = earnedSeries([
      snap(0, { "Exalted Orb": 10, "Divine Orb": 1, "Made-up Rune": 2 }),
      snap(1, { "Exalted Orb": 0, "Divine Orb": 1 }, noDivine),
      snap(2, { "Exalted Orb": 0, "Divine Orb": 2 }),
    ]);
    expect(series.map((s) => s.total - series[0].total)).toEqual([0, -10, 240]);
  });
});
