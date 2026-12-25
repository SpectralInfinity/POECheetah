import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import currency from "./__fixtures__/ninja-currency.json";
import gems from "./__fixtures__/ninja-gems.json";
import uniques from "./__fixtures__/ninja-uniques.json";
import leagues from "./__fixtures__/ninja-index-state.json";
import poe2Currency from "./__fixtures__/ninja-poe2-currency.json";
import poe2Leagues from "./__fixtures__/ninja-poe2-leagues.json";
import poe2Lineage from "./__fixtures__/ninja-poe2-lineage.json";
import poe2Uniques from "./__fixtures__/ninja-poe2-uniques.json";
import {
  divinePrice,
  formatPrice,
  gemPrice,
  ninjaCurrencyUrl,
  ninjaItemsUrl,
  gemQuery,
  lineageQuery,
  ninjaPoe2ExchangeUrl,
  ninjaPoe2ItemsUrl,
  parseNinjaLines,
  parsePoe2Exchange,
  parsePoe2Items,
  parsePoe2Leagues,
  parsePoe2Rates,
  pickLeagues,
  tradeSearchUrl,
  tradeUrl,
  UniquePrices,
  uniqueQuery,
  type NinjaCurrencyLine,
  type NinjaItemLine,
} from "./market";

const gemLines = parseNinjaLines<NinjaItemLine>(gems);
const prices = new UniquePrices(parseNinjaLines<NinjaItemLine>(uniques));

describe("market data", () => {
  it("picks the current challenge league from poe.ninja's league list", () => {
    const { current, all } = pickLeagues(leagues);
    expect(current).toBe("Mercenaries");
    expect(all).toEqual(["Mercenaries", "Hardcore Mercenaries", "Standard", "Hardcore"]);
    expect(pickLeagues({ economyLeagues: [{ name: "SSF Allflame" }, { name: "Standard" }] }).current).toBeNull();
    expect(() => pickLeagues({ error: "x" })).toThrow(/league list/);
  });

  it("uses poe.ninja's PoE 1 API addresses", () => {
    expect(ninjaItemsUrl("Hardcore Allflame", "SkillGem")).toBe(
      "https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=Hardcore%20Allflame&type=SkillGem",
    );
    expect(ninjaCurrencyUrl("Allflame")).toBe(
      "https://poe.ninja/poe1/api/economy/stash/current/currency/overview?league=Allflame&type=Currency",
    );
  });

  it("drops malformed poe.ninja rows and rejects a page without lines", () => {
    expect(gemLines).toHaveLength(6);
    expect(() => parseNinjaLines({})).toThrow(/price list/);
  });

  it("prices uniques by name and base, unlinked and not relics", () => {
    expect(prices.price("Kaom's Heart", "Glorious Plate")).toEqual({ chaos: 150, thin: false });
    expect(prices.price("Precursor's Emblem", "Two-Stone Ring")?.chaos).toBe(25);
    expect(prices.price("Precursor's Emblem", "Topaz Ring")).toEqual({ chaos: 8, thin: true });
    expect(prices.price("Tabula Rasa", "Simple Robe")).toEqual({ chaos: 10, thin: false, note: "6-linked" });
    expect(prices.price("Headhunter", "Leather Belt")).toBeNull();
    // Foulborn (mutated) uniques aren't in Path of Building's list.
    expect(prices.names()).toEqual(["Kaom's Heart", "Le Heup of All", "Precursor's Emblem", "Tabula Rasa"]);
    expect(prices.foulborn).toBe(1);
  });

  it("prices support gems uncorrupted at the calculated level, and finds those nobody sells", () => {
    expect(gemPrice(gemLines, "Unbound Ailments Support", 20)?.chaos).toBe(4);
    // PoB's gem names leave out "Support".
    expect(gemPrice(gemLines, "Unbound Ailments", 20)?.chaos).toBe(4);
    expect(gemPrice(gemLines, "Awakened Deadly Ailments Support", 5)).toEqual({
      chaos: 30,
      thin: false,
      note: "level 1; level it to 5",
    });
    expect(gemPrice(gemLines, "Awakened Empower Support", 4)).toEqual({ chaos: 900, thin: true });
    // Only a corrupted copy with no listings: not obtainable this league.
    expect(gemPrice(gemLines, "Awakened Greater Multiple Projectiles Support", 5)).toBeNull();
    expect(gemPrice(gemLines, "Made Up Support", 20)).toBeNull();
  });

  it("formats prices in chaos or divines", () => {
    const divine = divinePrice(parseNinjaLines<NinjaCurrencyLine>(currency));
    expect(divine).toBe(200);
    expect(formatPrice(0.5, divine)).toBe("0.5c");
    expect(formatPrice(42.4, divine)).toBe("42c");
    expect(formatPrice(300, divine)).toBe("1.5 div");
    expect(formatPrice(4000, divine)).toBe("20 div");
    expect(formatPrice(4000, null)).toBe("4000c");
  });

  it("builds trade site search links", () => {
    const url = tradeSearchUrl("Hardcore Mercenaries", uniqueQuery("Kaom's Heart", "Glorious Plate"));
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Hardcore%20Mercenaries?q=")).toBe(true);
    const q = JSON.parse(decodeURIComponent(url.split("?q=")[1]));
    expect(q.query).toMatchObject({ name: "Kaom's Heart", type: "Glorious Plate", status: { option: "available" } });
    const gem = gemQuery("Unbound Ailments", 20).query;
    expect(gem.type).toBe("Unbound Ailments Support");
    expect(gem.filters.misc_filters.filters.gem_level.min).toBe(20);
    expect(tradeSearchUrl("Standard", '{"query":{}}')).toContain("?q=%7B%22query%22");
  });
});

describe("PoE2 market data", () => {
  const rates = parsePoe2Rates(poe2Currency);

  it("reads the leagues, the current one first", () => {
    expect(parsePoe2Leagues(poe2Leagues)[0]).toEqual({ id: "Made-up League", name: "Made-up League" });
    expect(() => parsePoe2Leagues({ error: "x" })).toThrow(/league list/);
  });

  it("uses poe.ninja's PoE2 API addresses", () => {
    expect(ninjaPoe2ItemsUrl("HC Made-up League", "UniqueArmours")).toBe(
      "https://poe.ninja/poe2/api/economy/stash/current/item/overview?league=HC%20Made-up%20League&type=UniqueArmours",
    );
    expect(ninjaPoe2ExchangeUrl("Standard", "Currency")).toBe("https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Standard&type=Currency");
  });

  it("turns prices into exalted orbs, whichever currency the league is priced in", () => {
    expect(rates).toEqual({ exalted: 250, divine: 250 });
    expect(parsePoe2Rates({ core: { primary: "exalted", rates: { divine: 0.004, chaos: 0.1 } } })).toEqual({ exalted: 1, divine: 250 });
    expect(parsePoe2Rates({ core: { primary: "chaos", rates: { exalted: 10, divine: 0.05 } } })).toEqual({ exalted: 10, divine: 200 });
    expect(() => parsePoe2Rates({ core: { primary: "chaos", rates: {} } })).toThrow(/exalted orb rate/);
  });

  it("prices uniques and lineage supports", () => {
    const uniques = new UniquePrices(parsePoe2Items(poe2Uniques, rates));
    expect(uniques.price("Kaom's Heart", "Conqueror Plate")?.chaos).toBe(500); // not the corrupted one
    expect(uniques.price("Le Heup of All", "Iron Ring")?.chaos).toBe(5);
    expect(uniques.price("No Price", "Iron Ring")).toBeNull();
    expect([...parsePoe2Exchange(poe2Lineage, rates)]).toEqual([["Esh's Radiance", 750]]);
    expect(formatPrice(5, rates.divine, "poe2")).toBe("5 ex");
    expect(formatPrice(750, rates.divine, "poe2")).toBe("3.0 div");
  });

  it("links to PoE2's trade site with the query gzipped in the path", async () => {
    const url = await tradeUrl("poe2", "HC Made-up League", lineageQuery("Esh's Radiance"));
    expect(url).toMatch(/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/HC%20Made-up%20League\/[\w-]+=*$/);
    const packed = Buffer.from(url.split("/").pop()!, "base64url");
    expect(JSON.parse(gunzipSync(packed).toString())).toEqual(lineageQuery("Esh's Radiance").query);
    expect(await tradeUrl("poe1", "Standard", gemQuery("X", 1))).toBe(tradeSearchUrl("Standard", gemQuery("X", 1)));
  });
});
