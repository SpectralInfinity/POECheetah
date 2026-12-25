import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  divinePrice,
  gemPrice,
  ninjaCurrencyUrl,
  ninjaItemsUrl,
  ninjaPoe2ExchangeUrl,
  ninjaPoe2ItemsUrl,
  parseNinjaLines,
  parsePoe2Exchange,
  parsePoe2Items,
  parsePoe2Leagues,
  parsePoe2Rates,
  pickLeagues,
  NINJA_LEAGUES_URL,
  NINJA_POE2_LEAGUES_URL,
  POE2_EXCHANGE_TYPES,
  POE2_UNIQUE_TYPES,
  UNIQUE_TYPES,
  UniquePrices,
  type NinjaCurrencyLine,
  type NinjaItemLine,
  type Price,
} from "../core/market";
import { mergePrices } from "../core/stash";
import type { Game } from "../core/game";
import { message } from "./format";
import { isTauri } from "../data/db";
import { dictionaryUrl, ladderFor, ladderSearchUrl, parseDictionary, parseLadderSearch, type LadderSearch } from "../core/ladder";
// Browser preview (`npm run dev`) has no network access through the app: the made-up test data stands in.
import previewCurrency from "../core/__fixtures__/ninja-currency.json";
import previewGems from "../core/__fixtures__/ninja-gems.json";
import previewUniques from "../core/__fixtures__/ninja-uniques.json";
import previewPoe2Currency from "../core/__fixtures__/ninja-poe2-currency.json";
import previewPoe2Leagues from "../core/__fixtures__/ninja-poe2-leagues.json";
import previewPoe2Lineage from "../core/__fixtures__/ninja-poe2-lineage.json";
import previewPoe2Uniques from "../core/__fixtures__/ninja-poe2-uniques.json";
import previewLeagues from "../core/__fixtures__/ninja-index-state.json";

/** poe.ninja updates hourly-ish; the design doc asks for at least 15 minutes of caching (§4). */
const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; data: Promise<unknown> }>();

function preview(url: string): unknown {
  if (url === NINJA_LEAGUES_URL) return previewLeagues;
  if (url === NINJA_POE2_LEAGUES_URL) return previewPoe2Leagues;
  if (url.includes("/poe2/")) {
    if (url.includes("type=Currency")) return previewPoe2Currency;
    if (url.includes("type=LineageSupportGems")) return previewPoe2Lineage;
    return url.includes("type=UniqueArmours") ? previewPoe2Uniques : { lines: [] };
  }
  if (url.includes("/currency/overview")) return previewCurrency;
  if (url.includes("type=SkillGem")) return previewGems;
  if (url.includes("type=UniqueArmour")) return previewUniques;
  return { lines: [] };
}

/** Public market JSON, fetched by the Rust shell (identified in its User-Agent) and cached. */
export function getJson(url: string): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = isTauri()
    ? invoke<string>("market_get", { url }).then((text) => JSON.parse(text) as unknown)
    : Promise.resolve(preview(url));
  data.catch(() => cache.delete(url));
  cache.set(url, { at: Date.now(), data });
  return data;
}

export async function loadLeagues(game: Game = "poe1"): Promise<{ current: string | null; all: string[] }> {
  if (game === "poe2") {
    const all = parsePoe2Leagues(await getJson(NINJA_POE2_LEAGUES_URL)).map((l) => l.name);
    return { current: all[0] ?? null, all };
  }
  return pickLeagues(await getJson(NINJA_LEAGUES_URL));
}

/** poe.ninja's id for a PoE2 league the player chose by name, and that league's exalted and divine rates. */
async function poe2Economy(league: string) {
  const id = parsePoe2Leagues(await getJson(NINJA_POE2_LEAGUES_URL)).find((l) => l.name === league)?.id ?? league;
  return { id, rates: parsePoe2Rates(await getJson(ninjaPoe2ExchangeUrl(id, "Currency"))) };
}

export interface UniqueMarket {
  prices: UniquePrices;
  /** Chaos (PoE2: exalted) per divine orb, for showing big prices. */
  divine: number | null;
}

/** Every unique's price in `league` (some poe.ninja pages, one after another) and the divine price. */
export async function loadUniqueMarket(league: string, game: Game = "poe1"): Promise<UniqueMarket> {
  const lines: NinjaItemLine[] = [];
  if (game === "poe2") {
    const { id, rates } = await poe2Economy(league);
    for (const type of POE2_UNIQUE_TYPES) lines.push(...parsePoe2Items(await getJson(ninjaPoe2ItemsUrl(id, type)), rates));
    return { prices: new UniquePrices(lines), divine: rates.divine };
  }
  for (const type of UNIQUE_TYPES) lines.push(...parseNinjaLines<NinjaItemLine>(await getJson(ninjaItemsUrl(league, type))));
  const currency = parseNinjaLines<NinjaCurrencyLine>(await getJson(ninjaCurrencyUrl(league)));
  return { prices: new UniquePrices(lines), divine: divinePrice(currency) };
}

/** Skill and support gem prices in `league`. */
export async function loadGemPrices(league: string): Promise<{ gems: NinjaItemLine[]; divine: number | null }> {
  const gems = parseNinjaLines<NinjaItemLine>(await getJson(ninjaItemsUrl(league, "SkillGem")));
  const divine = divinePrice(parseNinjaLines<NinjaCurrencyLine>(await getJson(ninjaCurrencyUrl(league))));
  return { gems, divine };
}

/** PoE2's lineage support prices by name, in exalted orbs. The other supports are cut from uncut gems, not traded. */
export async function loadLineagePrices(league: string): Promise<{ lineage: Map<string, number>; divine: number | null }> {
  const { id, rates } = await poe2Economy(league);
  return { lineage: parsePoe2Exchange(await getJson(ninjaPoe2ExchangeUrl(id, "LineageSupportGems")), rates), divine: rates.divine };
}

export interface SupportPrices {
  /** A support's price; null when prices couldn't be loaded. */
  priceOf: ((name: string, level: number) => Price | null) | null;
  divine: number | null;
  league: string;
  error: string;
}

/** What support gems cost in `league`. Never fails: without prices the supports are still ranked. */
export async function loadSupportPrices(league: string, game: Game): Promise<SupportPrices> {
  if (!league) return { priceOf: null, divine: null, league, error: "No league chosen" };
  try {
    if (game === "poe2") {
      const { lineage, divine } = await loadLineagePrices(league);
      const priceOf = (name: string): Price | null => {
        const price = lineage.get(name);
        return price === undefined ? null : { chaos: price, thin: false };
      };
      return { priceOf, divine, league, error: "" };
    }
    const { gems, divine } = await loadGemPrices(league);
    return { priceOf: (name, level) => gemPrice(gems, name, level), divine, league, error: "" };
  } catch (e) {
    return { priceOf: null, divine: null, league, error: message(e) };
  }
}

export interface Poe2Prices {
  /** Exalted orbs by item name. */
  byName: Map<string, number>;
  divine: number | null;
  /** The poe.ninja pages that failed: what they price counts as unpriced. */
  skipped: string[];
}

/** Everything PoE2's currency exchange trades in `league`: currency, runes, essences, uncut gems and the like. */
export async function loadPoe2Prices(league: string): Promise<Poe2Prices> {
  const { id, rates } = await poe2Economy(league);
  const pages = [];
  for (const type of POE2_EXCHANGE_TYPES) {
    try {
      pages.push({ type, prices: parsePoe2Exchange(await getJson(ninjaPoe2ExchangeUrl(id, type)), rates) });
    } catch (e) {
      pages.push({ type, prices: e instanceof Error ? e : new Error(String(e)) });
    }
  }
  const { prices, skipped } = mergePrices(pages);
  if (prices.size === 0) throw new Error(`poe.ninja has no prices for ${league} yet.`);
  // The currencies prices are given in may have no price line of their own.
  prices.set("Exalted Orb", 1);
  if (rates.divine) prices.set("Divine Orb", rates.divine);
  return { byName: prices, divine: rates.divine, skipped };
}

/** Opens a web page (a trade search) in the player's browser. */
export async function openLink(url: string): Promise<void> {
  if (isTauri()) await openUrl(url);
  else window.open(url, "_blank", "noopener");
}

/** The games have their own leagues, so each remembers its own. */
const leagueKey = (game: Game) => (game === "poe1" ? "poecheetah.league" : `poecheetah.league.${game}`);

/** The league the player chose last time, if any. */
export function savedLeague(game: Game = "poe1"): string | null {
  try {
    return localStorage.getItem(leagueKey(game));
  } catch {
    return null;
  }
}

export function saveLeague(league: string, game: Game = "poe1"): void {
  try {
    localStorage.setItem(leagueKey(game), league);
  } catch {
    // Not remembering the league is fine.
  }
}

/** The league the main window is using: the player's choice, or the current one when they never chose. */
export const LEAGUE_IN_USE_KEY = "poecheetah.leagueInUse";

/**
 * For the item check pop-out, a window of its own. Kept apart from the
 * player's choice, so the automatic league still follows a new league.
 */
export function leagueInUse(game: Game = "poe1"): string | null {
  try {
    return localStorage.getItem(LEAGUE_IN_USE_KEY) ?? savedLeague(game);
  } catch {
    return null;
  }
}

export function saveLeagueInUse(league: string): void {
  try {
    localStorage.setItem(LEAGUE_IN_USE_KEY, league);
  } catch {
    // The pop-out then shows no prices.
  }
}

const bytesCache = new Map<string, { at: number; data: Promise<Uint8Array> }>();

/** Public binary market data (poe.ninja's ladder search and name lists), fetched by the Rust shell and cached. */
function getBytes(url: string): Promise<Uint8Array> {
  const hit = bytesCache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = invoke<number[]>("market_get_bytes", { url }).then((b) => new Uint8Array(b));
  data.catch(() => bytesCache.delete(url));
  bytesCache.set(url, { at: Date.now(), data });
  return data;
}

export interface Ladder {
  search: LadderSearch;
  /** Names by dictionary type (item, keypassive, gem, anointed). */
  names: Map<string, string[]>;
  /** The ladder's name in poe.ninja's addresses, for character links. */
  overview: string;
  /** The filter that found characters: the skill with the ascendancy, else the skill alone. */
  filter: { ascendancy?: string; skill: string };
}

const DICTIONARIES = ["item", "keypassive", "gem", "anointed"];

/** poe.ninja's ladder for characters using `skill` (with `ascendancy` when any do), and the names it needs. */
export async function loadLadder(league: string, ascendancy: string, skill: string): Promise<Ladder> {
  if (!isTauri()) return previewLadder(ascendancy, skill);
  const index = await getJson(NINJA_LEAGUES_URL);
  if (!(index as { snapshotVersions?: unknown })?.snapshotVersions)
    throw new Error(
      "poe.ninja no longer lets other apps read its ladders (since 3.30 its build data needs a login, and it says those pages aren't for third-party use). To compare with a ladder character, open them on poe.ninja, copy their Path of Building code, and paste it into Compare.",
    );
  const ladder = ladderFor(index, league);
  if (!ladder) throw new Error(`poe.ninja has no ladder for ${league}.`);
  let filter: Ladder["filter"] = { ascendancy, skill };
  let search = parseLadderSearch(await getBytes(ladderSearchUrl(ladder, filter)));
  if (search.total === 0) {
    filter = { skill };
    search = parseLadderSearch(await getBytes(ladderSearchUrl(ladder, filter)));
  }
  const names = new Map<string, string[]>();
  for (const type of DICTIONARIES) {
    const hash = search.dictionaries.get(type);
    if (hash) names.set(type, parseDictionary(await getBytes(dictionaryUrl(hash))));
  }
  return { search, names, overview: ladder.overview, filter };
}

/** Browser preview: a made-up ladder of 20 characters. */
function previewLadder(ascendancy: string, skill: string): Ladder {
  const entries = (counts: number[]) => counts.map((count, index) => ({ index, count }));
  const search: LadderSearch = {
    total: 20,
    dimensions: new Map([
      ["items", { dictionary: "item", entries: entries([18, 9, 7, 5]) }],
      ["keypassives", { dictionary: "keypassive", entries: entries([18, 11]) }],
      [`supportgems-${skill}`, { dictionary: "gem", entries: entries([19, 4]) }],
      ["anointed", { dictionary: "anointed", entries: entries([4]) }],
    ]),
    dictionaries: new Map(),
    characters: [
      { name: "Preview_One", account: "Someone-1234", level: 98, dps: "4.4M", ehp: "74k" },
      { name: "Preview_Two", account: "Other-0001", level: 97, dps: "2.1M", ehp: "179k" },
    ],
  };
  const names = new Map([
    ["item", ["Cloak of Flame", "Asenath's Gentle Touch", "The Writhing Jar", "Snakebite"]],
    ["keypassive", ["Armour Display", "Magebane"]],
    ["gem", ["Unbound Ailments Support", "Vicious Projectiles Support"]],
    ["anointed", ["Whispers of Doom"]],
  ]);
  return { search, names, overview: "preview", filter: { ascendancy, skill } };
}
