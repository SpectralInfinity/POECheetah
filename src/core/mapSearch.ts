import { castingCost } from "./readiness";
import type { Stats } from "./stats";

// Map search text (design doc §3.17): which map mods are bad for the build,
// from the engine's `mapMods` call, and the text to paste into the stash
// search so maps with those mods stay dark. The idea of short tokens that no
// other mod contains follows ExileMCP and poe.re.

/** A mod a map can roll, from src/data/map-mods-*.json; numbers as ranges, "(20-60)% less …". */
export interface MapMod {
  lines: string[];
  /** Rolls on tier 17 maps only. */
  nightmare: boolean;
}

/** One of PoB's map mods on the build; its lines have PoB's `%d` placeholders. */
export interface MapModTrial {
  key: string;
  lines: string[];
  stats: Stats;
}

export interface MapModsResult {
  /** Conservative mode against map monsters, no map mods. */
  base: Stats;
  mods: MapModTrial[];
}

/** avoid: dangerous; hurts: a measured cost; fine: PoB sees no real cost; unknown: PoB doesn't calculate it. */
export type MapModLevel = "avoid" | "hurts" | "fine" | "unknown";

export interface JudgedMapMod extends MapMod {
  /** The mod's text, which is also its identity. */
  id: string;
  level: MapModLevel;
  reasons: string[];
}

/** The game's stash search takes this many characters. */
export const SEARCH_LIMIT = 250;

/** A loss from one mod that makes it worth avoiding, and one worth mentioning. */
const AVOID = 0.3;
const MENTION = 0.05;

const HIT_TYPES = ["Physical", "Fire", "Cold", "Lightning", "Chaos"];

const n = (s: Stats, key: string) => s[key] ?? 0;
const short = (x: number) =>
  Math.abs(x) >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : Math.abs(x) >= 1e4 ? `${Math.round(x / 1e3)}k` : `${Math.round(x)}`;
const loss = (before: number, after: number) => (before > 0 ? 1 - after / before : 0);

/** A mod line with every number, range and sign replaced by "#", so PoB's text and the game's match. */
export function lineKey(line: string): string {
  return line
    .toLowerCase()
    .replace(/%%/g, "%")
    .replace(/\(%d to %d\)|%d/g, "#")
    .replace(/\([\d.]+-[\d.]+\)|\d+(?:\.\d+)?/g, "#")
    .replace(/minus #|[+-]#/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

function judge(base: Stats, s: Stats): { level: MapModLevel; reasons: string[] } {
  const reasons: string[] = [];
  let avoid = false;

  const net = n(s, "NetLifeRegen");
  const netBefore = n(base, "NetLifeRegen");
  const cost = castingCost(base);
  if (n(base, "TotalBuildDegen") > 0 && netBefore - net > Math.abs(netBefore) * MENTION) {
    const casting = net >= 0 && net < cost;
    avoid = net < cost;
    reasons.push(
      net < 0
        ? `you burn ${short(-net)} life/s more than you regenerate`
        : casting
          ? `you lose ${short(cost - net)} life/s while casting`
          : `net regeneration ${short(netBefore)} → ${short(net)} life/s`,
    );
  }

  const hits = HIT_TYPES.map((type) => {
    const key = `${type}MaximumHitTaken`;
    return { type, before: n(base, key), after: n(s, key) };
  }).filter((h) => h.before > 0 && h.after > 0);
  if (hits.length) {
    const lowest = (pick: (h: (typeof hits)[number]) => number) => Math.min(...hits.map(pick));
    if (loss(lowest((h) => h.before), lowest((h) => h.after)) >= AVOID) avoid = true;
    const worst = hits.reduce((a, b) => (loss(b.before, b.after) > loss(a.before, a.after) ? b : a));
    if (loss(worst.before, worst.after) >= MENTION)
      reasons.push(`${worst.type.toLowerCase()} max hit ${short(worst.before)} → ${short(worst.after)}`);
  }

  for (const [key, label] of [
    ["TotalEHP", "effective HP"],
    ["CombinedDPS", "DPS"],
  ]) {
    const lost = loss(n(base, key), n(s, key));
    if (lost >= AVOID) avoid = true;
    if (lost >= MENTION) reasons.push(`${label} −${Math.round(lost * 100)}%`);
  }
  return { level: avoid ? "avoid" : reasons.length ? "hurts" : "fine", reasons };
}

/** A warning when the build already loses life with no map mods, which every map would then make worse. */
export function baseWarning(base: Stats): string | null {
  const net = n(base, "NetLifeRegen");
  const cost = castingCost(base);
  if (n(base, "TotalBuildDegen") <= 0 || net >= cost) return null;
  return net < 0
    ? `This build burns ${short(-net)} life/s more than it regenerates with no map mods at all.`
    : `This build loses ${short(cost - net)} life/s while casting, with no map mods at all.`;
}

const LEVELS: MapModLevel[] = ["avoid", "hurts", "unknown", "fine"];

/**
 * Every mod a map can roll, judged on the build, most dangerous first. A mod
 * is judged by each PoB mod whose first line it has, so tier 17 mods that
 * bundle or strengthen known ones are caught too; PoB's red map values stand
 * in for their higher ones, so a tier 17 mod is at least as bad as it says.
 */
export function judgeMapMods(pool: MapMod[], r: MapModsResult): JudgedMapMod[] {
  const trials = r.mods.map((t) => ({ key: lineKey(t.lines[0] ?? ""), ...judge(r.base, t.stats) }));
  return pool
    .map((mod) => {
      const keys = new Set(mod.lines.map(lineKey));
      const known = trials.filter((t) => keys.has(t.key));
      const level = known.length ? LEVELS[Math.min(...known.map((t) => LEVELS.indexOf(t.level)))] : "unknown";
      return { ...mod, id: mod.lines.join(" / "), level, reasons: [...new Set(known.flatMap((t) => t.reasons))] };
    })
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.id.localeCompare(b.id));
}

// Everything else a map's tooltip says: a search token found here would hide every map.
const TOOLTIP = [
  "Item Class: Maps",
  "Rarity: Normal",
  "Rarity: Magic",
  "Rarity: Rare",
  "Map Tier: 16",
  "Atlas Drops: +90% (augmented)",
  "Item Quantity: +90% (augmented)",
  "Item Rarity: +50% (augmented)",
  "Monster Pack Size: +30% (augmented)",
  "More Maps: +50% (augmented)",
  "More Scarabs: +50% (augmented)",
  "More Currency: +50% (augmented)",
  "More Divination Cards: +50% (augmented)",
  "Quality: +20% (augmented)",
  "Item Level: 83",
  "Monster Level: 83",
  "Unidentified",
  "Corrupted",
  "Mirrored",
  "Split",
  "Prefix Modifier",
  "Suffix Modifier",
  "Area is influenced by The Shaper",
  "Area is influenced by The Elder",
  "Area is influenced by the Originator's Memories",
  "Travel to this Map by using it in a personal Map Device. Maps can only be used once.",
].map((l) => l.toLowerCase());

export interface MapSearch {
  /** The text to paste, empty when nothing is excluded. */
  text: string;
  /** Mods left out on purpose that the text excludes as well: they share their wording with an excluded one. */
  also: string[];
  tooLong: boolean;
}

const MAX_TOKEN = 24;

/** The parts of a line that never change: no numbers, and only characters the search takes literally. */
const literals = (line: string) => lineKey(line).split(/[^a-z', ]+/).filter(Boolean);

/** A mod's literal text, one part per line, so no token can run across two parts. */
const literalText = (mod: MapMod) => mod.lines.flatMap(literals).join("\n");

function tokens(text: string, min: number): string[] {
  const out = new Set<string>();
  for (const part of text.split("\n"))
    for (let i = 0; i < part.length; i++)
      for (let len = min; len <= MAX_TOKEN && i + len <= part.length; len++) {
        const token = part.slice(i, i + len);
        if (token.trim() === token) out.add(token);
      }
  return [...out];
}

/** Tokens that together match every text in `bad`, and nothing in `good` where the wording allows it. */
function cover(bad: string[], good: string[], min: number): string[] {
  const goodText = good.join("\n");
  const tooltip = TOOLTIP.join("\n");
  const candidates = new Set<string>();
  for (const text of bad) {
    const usable = tokens(text, min).filter((t) => !tooltip.includes(t));
    const unique = usable.filter((t) => !goodText.includes(t));
    if (unique.length) {
      for (const token of unique) candidates.add(token);
    } else if (usable.length) {
      // No wording of its own: hide the mod anyway, with whatever clashes least.
      const clashes = new Map(usable.map((t) => [t, good.filter((g) => g.includes(t)).length]));
      candidates.add(usable.reduce((a, b) => (clashes.get(b)! < clashes.get(a)! ? b : a)));
    }
  }
  // Greedy set cover: the token that excludes the most remaining mods per character.
  const chosen: string[] = [];
  let left = bad;
  while (left.length) {
    let best = "";
    let bestScore = 0;
    for (const token of candidates) {
      if (left.length / (token.length + 1) <= bestScore) continue;
      const score = left.filter((text) => text.includes(token)).length / (token.length + 1);
      if (score > bestScore) [best, bestScore] = [token, score];
    }
    if (!best) break;
    chosen.push(best);
    left = left.filter((text) => !text.includes(best));
  }
  return chosen;
}

/**
 * The stash search that leaves maps with any of the `avoid` mods (by id) dark.
 * Longer tokens are tried first: they clash less with map names and mods the
 * list lacks. Shorter ones are used only when the text wouldn't fit.
 */
export function mapSearch(mods: JudgedMapMod[], avoid: ReadonlySet<string>): MapSearch {
  const bad = mods.filter((m) => avoid.has(m.id));
  const good = mods.filter((m) => !avoid.has(m.id));
  if (!bad.length) return { text: "", also: [], tooLong: false };
  let chosen: string[] = [];
  let text = "";
  for (const min of [7, 5, 3]) {
    chosen = cover(bad.map(literalText), good.map(literalText), min);
    text = `"!${chosen.join("|")}"`;
    if (text.length <= SEARCH_LIMIT) break;
  }
  const also = good.filter((g) => chosen.some((t) => literalText(g).includes(t))).map((g) => g.id);
  return { text, also, tooLong: text.length > SEARCH_LIMIT };
}
