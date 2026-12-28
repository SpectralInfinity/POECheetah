import { invoke } from "@tauri-apps/api/core";
import type { Analysis } from "../core/analysis";
import type { Trial } from "../core/fates";
import type { MercenaryResult } from "../core/mercenary";
import type { AuditResult } from "../core/audit";
import type { Calculated, CompareResult } from "../core/compare";
import type { Mode } from "../core/goals";
import type { ItemTrial } from "../core/itemCheck";
import type { PassiveCandidate, PassiveResult } from "../core/passives";
import type { MapModsResult } from "../core/mapSearch";
import type { ReadinessResult } from "../core/readiness";
import type { CleanupResult } from "../core/cleanup";
import type { SetPiece, SetTrial } from "../core/budgetSet";
import type { UniqueTrial, UpgradeResult } from "../core/upgrades";
import type { Stats } from "../core/stats";
import { gameOf, type Game } from "../core/game";
import { isTauri } from "../data/db";

export interface PobResult {
  stats: Stats;
  mainSkill: string | null;
  messages: string[];
  /** The bundled Path of Building release that calculated it. */
  pobVersion?: string | null;
}

/** The bundled Path of Building release for a game (e.g. "v2.68.1"), without starting it. */
export async function bundledPobVersion(game: Game): Promise<string | null> {
  if (!isTauri()) return "preview";
  return invoke<string>("pob_version", { game });
}

/** Starts a game's Path of Building in the background (it takes a few seconds). */
export function warmPob(game: Game): void {
  if (isTauri()) invoke("pob_warm", { game }).catch(() => {});
}

/** Calculates build XML with the Path of Building engine in the Rust shell. */
export async function calculate(xml: string): Promise<PobResult> {
  if (!isTauri()) return previewResult(xml);
  return invoke<PobResult>("pob_calculate", { xml });
}

/** Calculates the build with an item (copied item text) in each slot it fits, in `mode`. */
export async function tryItem(xml: string, item: string, mode: Mode): Promise<ItemTrial> {
  if (!isTauri()) return previewTrial(xml, item);
  return invoke<ItemTrial>("pob_try_item", { xml, item, mode });
}

/** Honest DPS, boss check, pantheon and support gem ranking in `mode` (about 30 s on a big build). */
export async function analyse(xml: string, mode: Mode): Promise<Analysis> {
  if (!isTauri()) return previewAnalysis(xml);
  return invoke<Analysis>("pob_analyse", { xml, mode });
}

/** Every passive worth taking next, each calculated with its path, in `mode` (seconds to a minute). */
export async function passives(xml: string, mode: Mode): Promise<PassiveResult> {
  if (!isTauri()) return previewPassives(xml, mode);
  return invoke<PassiveResult>("pob_passives", { xml, mode });
}

/** Saves a build file in PoE2's build planner folder; returns its path. */
export async function saveBuildFile(name: string, content: string): Promise<string> {
  if (!isTauri()) return "preview (nothing is saved in the browser)";
  return invoke<string>("build_file_save", { name, content });
}

/** Each named unique tried in every slot it fits, and flask mods, in `mode` (up to a minute). */
export async function upgrades(xml: string, mode: Mode, uniques: string[]): Promise<UpgradeResult> {
  if (!isTauri()) return previewUpgrades(xml, mode, uniques);
  return invoke<UpgradeResult>("pob_upgrades", { xml, mode, uniques });
}

/** Sets of uniques, each worn together, in `mode` (milliseconds a set). */
export async function itemSets(xml: string, mode: Mode, sets: SetPiece[][]): Promise<SetTrial[]> {
  if (!isTauri()) return previewItemSets(xml, mode, sets);
  return invoke<SetTrial[]>("pob_item_sets", { xml, mode, sets });
}

/** PoB's weighted trade search for a rare in one slot (a few seconds); the trade query as JSON. */
export async function rareSearch(
  xml: string,
  mode: Mode,
  slot: string,
  weights: { stat: string; weightMult: number }[],
): Promise<{ slot: string; query: string }> {
  if (!isTauri()) {
    const query = { query: { status: { option: "available" }, stats: [{ type: "weight", filters: [], value: { min: 1 } }] } };
    return { slot, query: JSON.stringify(query) };
  }
  return invoke<{ slot: string; query: string }>("pob_rare_search", { xml, mode, slot, weights });
}

/** A build's numbers in `mode`, its main skill in part `skillPart` (PoB's 1-based number) if given. */
export async function calculateIn(xml: string, mode: Mode, skillPart?: number): Promise<Calculated> {
  if (!isTauri()) return previewCalculated(xml, mode);
  return invoke<Calculated>("pob_calculate_mode", { xml, mode, skillPart: skillPart ?? null });
}

/** My build against a target build, each gear slot swapped both ways (10–30 s). */
export async function compareBuilds(xml: string, target: string, mode: Mode, targetSkillPart?: number): Promise<CompareResult> {
  if (!isTauri()) return previewCompare(xml, target, mode);
  return invoke<CompareResult>("pob_compare", { xml, target, mode, targetSkillPart: targetSkillPart ?? null });
}

/** The build audit with the config as set: charges, conditions, stance, flasks, PoB's warnings (seconds). */
export async function audit(xml: string): Promise<AuditResult> {
  if (!isTauri()) return previewAudit(xml);
  return invoke<AuditResult>("pob_audit", { xml });
}

/** One skill group's main skill and DPS when it is the main skill (design doc §3.14). */
export interface SkillDps {
  slot: string;
  label: string;
  gems: string[];
  source?: string;
  name: string;
  dps: number;
  /** Ticked "Include in Full DPS" in PoB. */
  fullDps: boolean;
  main: boolean;
}

/** Every skill group's DPS as the main skill, and PoB's Full DPS (one recalculation per group). */
export async function skills(xml: string): Promise<{ skills: SkillDps[]; fullDps: number }> {
  if (!isTauri()) return previewSkills(xml);
  return invoke("pob_skills", { xml });
}

/** Link skill buffs as PoB builds them, life, light radius and the lines about a mercenary (3.30). */
export async function mercenary(xml: string): Promise<MercenaryResult> {
  if (!isTauri()) return previewMercenary();
  return invoke<MercenaryResult>("pob_mercenary", { xml });
}

/** The build in `mode` with shared config changes, then each trial on top (3.30 Fates). */
export async function trials(
  xml: string,
  mode: Mode,
  shared: Record<string, string | number | boolean>,
  list: Trial[],
): Promise<{ before: Stats; results: { stats: Stats; unparsed: string[] }[] }> {
  if (!isTauri()) return previewTrials(xml, list);
  return invoke("pob_trials", { xml, mode, shared, trials: list });
}

/** Endgame readiness (design doc §3.15): maps, PoB's boss presets and boss skills, red map mods, and a copied map. */
export async function readinessCheck(xml: string, mapText?: string): Promise<ReadinessResult> {
  if (!isTauri()) return previewReadiness(xml, mapText);
  return invoke<ReadinessResult>("pob_readiness", { xml, mapText: mapText || null });
}

/** Every map mod PoB calculates, one at a time on the build (design doc §3.17). */
export async function mapModsCheck(xml: string): Promise<MapModsResult> {
  if (!isTauri()) return previewMapMods(xml);
  return invoke<MapModsResult>("pob_map_mods", { xml });
}

/** Build cleanup (design doc §3.1, §3.9, §3.14 item 8): passives and supports that do nothing, cross-skill effects, skill costs. */
export async function cleanupCheck(xml: string, mode: Mode): Promise<CleanupResult> {
  if (!isTauri()) return previewCleanup(xml);
  return invoke<CleanupResult>("pob_cleanup", { xml, mode });
}

/** The build in `mode` with each set of modifier lines added (3.30 Wickerman parts), and lines PoB doesn't understand. */
export async function modSets(xml: string, mode: Mode, sets: string[][]): Promise<{ before: Stats; results: { stats: Stats; unparsed: string[] }[] }> {
  if (!isTauri()) return previewModSets(xml, mode, sets);
  return invoke("pob_mod_sets", { xml, mode, sets });
}

/** Browser preview (`npm run dev`) has no engine: sample numbers that change with level. */
function previewResult(xml: string): PobResult {
  const level = Number(xml.match(/<Build\b[^>]*\slevel="(\d+)"/)?.[1] ?? 90);
  return {
    pobVersion: "preview",
    mainSkill: "Preview skill",
    messages: ["Browser preview: sample numbers, not Path of Building"],
    stats: {
      CombinedDPS: level * 52_000,
      TotalEHP: level * 600,
      Life: level * 31,
      EnergyShield: 69,
      Mana: 792,
      Armour: 2685,
      Evasion: 1453,
      EffectiveBlockChance: 47,
      EffectiveSpellSuppressionChance: 100,
      ...(gameOf(xml) === "poe2" ? { Spirit: 160, DeflectChance: 34, QuestRewardsMissing: 0 } : {}),
      FireResist: 90,
      FireResistOverCap: 27,
      ColdResist: -50,
      LightningResist: 75,
      ChaosResist: 40,
      PhysicalMaximumHitTaken: 31_591,
      FireMaximumHitTaken: 47_845,
      ColdMaximumHitTaken: 47_845,
      LightningMaximumHitTaken: 45_998,
      ChaosMaximumHitTaken: 22_947,
      HitChance: 88,
      Int: 91,
      ReqInt: 98,
      ManaCost: 25,
      ManaUnreserved: 130,
      ManaPerSecondCost: 61.8,
      ManaRegenRecovery: 17.2,
      ManaLeechGainRate: 349.8,
    },
  };
}

function previewTrial(xml: string, item: string): ItemTrial {
  const before = previewResult(xml).stats;
  if (!/Rarity:/i.test(item)) throw new Error("Path of Building couldn't read that item. Copy it with Ctrl+C in game or from the trade site.");
  const name = item.split(/\r?\n/).filter((l) => l.trim() && !/^(Item Class|Rarity):/i.test(l))[0] ?? "Item";
  // Sample numbers: rings gain, body armours trade the physical max hit for effective HP (as Kintsugi does).
  const body = /Body Armour|Leather|Plate|Robe|Vest|Coat/i.test(item);
  const after = body
    ? { ...before, TotalEHP: before.TotalEHP * 1.32, PhysicalMaximumHitTaken: before.PhysicalMaximumHitTaken * 0.73 }
    : { ...before, Life: before.Life + 88, Int: before.Int + 20, CombinedDPS: before.CombinedDPS * 1.06 };
  const slots = body ? ["Body Armour"] : ["Ring 1", "Ring 2"];
  return {
    item: name,
    requiredLevel: Number(item.match(/^Level:\s*(\d+)/m)?.[1] ?? 1),
    before,
    slots: slots.map((slot) => ({ slot, replaces: body ? "Cloak of Flame, Scholar's Robe" : "Betrayal's Sting, Steel Ring", stats: after })),
  };
}

function previewAnalysis(xml: string): Analysis {
  const configured = previewResult(xml).stats;
  const scaled = (k: number) => ({ ...configured, CombinedDPS: configured.CombinedDPS * k, TotalEHP: configured.TotalEHP * (0.5 + k / 2) });
  const god = (value: string, ehp: number) => ({ value, label: `Soul of ${value}`, stats: { TotalEHP: ehp } });
  return {
    configured,
    conservative: scaled(0.53),
    cleared: ["Is the enemy Ignited?", "Is the enemy Chilled?", "# of Withered Stacks: 15"],
    enemyIsBoss: "Guardian/Pinnacle Boss",
    uber: scaled(0.3),
    ...(gameOf(xml) === "poe1" && {
      pantheonMajor: {
        current: "Lunaris",
        options: [god("Lunaris", configured.TotalEHP), god("Solaris", configured.TotalEHP * 0.91)],
      },
      pantheonMinor: { current: "Ryslatha", options: [god("Gruthkul", configured.TotalEHP), god("Yugul", configured.TotalEHP)] },
    }),
    supports: {
      baseDps: configured.CombinedDPS,
      current: [
        { name: "Greater Multiple Projectiles", dpsWithout: configured.CombinedDPS * 0.74 },
        { name: "Unbound Ailments", dpsWithout: configured.CombinedDPS * 0.64 },
      ],
      replacing: "Greater Multiple Projectiles",
      candidates: [
        { name: "Awakened Greater Multiple Projectiles", level: 5, stats: { CombinedDPS: configured.CombinedDPS * 1.08 } },
        { name: "Awakened Deadly Ailments", level: 5, stats: { CombinedDPS: configured.CombinedDPS * 1.059 } },
      ],
    },
  };
}

function previewPassives(xml: string, mode: Mode): PassiveResult {
  const full = previewResult(xml).stats;
  const before: Stats = { ...full, CombinedDPS: full.CombinedDPS * (mode === "configured" ? 1 : mode === "conservative" ? 0.53 : 0.3) };
  const poe2 = gameOf(xml) === "poe2";
  let id = 0;
  const node = (
    kind: PassiveCandidate["kind"],
    name: string,
    lines: string[],
    points: number,
    dps: number,
    ehp: number,
    extra: Partial<PassiveCandidate> = {},
  ): PassiveCandidate => ({
    id: ++id,
    kind,
    name,
    lines,
    points,
    via: Array.from({ length: Math.max(0, points - 1) }, (_, i) => (i === 0 ? "Intelligence" : "Poison Damage")),
    ...(poe2 ? { path: Array.from({ length: points }, (_, i) => `preview${id}_${i}`) } : {}),
    stats: { ...before, CombinedDPS: before.CombinedDPS * (1 + dps), TotalEHP: before.TotalEHP * (1 + ehp) },
    ...extra,
  });
  return {
    before,
    ...(poe2 ? { planner: { ascendancy: "Monk3", allocated: [{ id: "preview_start", choice: "Dexterity" }] } } : {}),
    level: Number(xml.match(/<Build\b[^>]*\slevel="(\d+)"/)?.[1] ?? 90),
    pointsUsed: 112,
    extraPoints: 0,
    ascendancyUsed: 8,
    candidates: [
      node("notable", "Toxic Strikes", ["20% increased Poison Duration", "Poisons you inflict deal Damage 10% faster"], 2, 0.07, 0),
      node("small", "Poison Damage", ["12% increased Damage with Poison"], 1, 0.021, 0),
      node("notable", "Fending", ["+5% Chance to Block Attack Damage", "+15% to all Elemental Resistances"], 3, 0, 0.09),
      node("mastery", "Life Mastery", ["+50 to maximum Life"], 1, 0, 0.018),
      node("keystone", "Chaos Inoculation", ["Maximum Life becomes 1, Immune to Chaos Damage"], 3, 0.02, -0.6, {
        stats: { ...before, Life: 1, TotalEHP: before.TotalEHP * 0.4, CombinedDPS: before.CombinedDPS * 1.02 },
      }),
      node("notable", "Constitution", ["+20 to Strength", "8% increased maximum Life", "+15% to Cold Resistance"], 4, 0, 0.11, {
        stats: { ...before, ColdResist: -35, TotalEHP: before.TotalEHP * 1.11 },
      }),
    ],
    masterySwaps: [
      node("swap", "Poison Mastery", ["Poisons on you expire 50% faster"], 0, 0, 0.004, {
        replaces: ["Poisons you inflict deal Damage 10% faster"],
        via: [],
      }),
      node("swap", "Poison Mastery", ["40% increased Damage with Poison"], 0, 0.028, 0, {
        replaces: ["Poisons you inflict deal Damage 10% faster"],
        via: [],
      }),
    ],
  };
}

/** Browser preview: each item's own change, added up. */
function previewItemSets(xml: string, mode: Mode, sets: SetPiece[][]): SetTrial[] {
  const { before, uniques } = previewUpgrades(xml, mode, [...new Set(sets.flat().map((p) => p.name))]);
  return sets.map((set) => {
    const stats: Stats = { ...before };
    for (const p of set) {
      const one = uniques.find((u) => u.name === p.name && u.base === p.base && u.slotName === p.slotName);
      if (!one) return { removed: [] };
      for (const k of Object.keys(stats)) stats[k] += (one.stats[k] ?? before[k]) - before[k];
    }
    return { stats, removed: [] };
  });
}

function previewUpgrades(xml: string, mode: Mode, names: string[]): UpgradeResult {
  const full = previewResult(xml).stats;
  const before: Stats = { ...full, CombinedDPS: full.CombinedDPS * (mode === "configured" ? 1 : mode === "conservative" ? 0.53 : 0.3) };
  const level = previewResult(xml).stats.Life / 31;
  const slots = [
    { slot: "Body Armour", slotName: "Body Armour", item: "Cloak of Flame, Scholar's Robe", rarity: "UNIQUE", links: 6 },
    { slot: "Ring 1", slotName: "Ring 1", item: "Betrayal's Sting, Steel Ring", rarity: "UNIQUE", links: 0 },
    { slot: "Ring 2", slotName: "Ring 2", item: "Betrayal's Sting, Steel Ring", rarity: "UNIQUE", links: 0 },
    { slot: "Flask 2", slotName: "Flask 2", item: "Quicksilver Flask of Adrenaline", rarity: "MAGIC", links: 0 },
  ];
  const tried = (name: string, base: string, slot: string, dps: number, ehp: number, extra: Partial<UniqueTrial> = {}): UniqueTrial => ({
    name,
    base,
    slot,
    slotName: slot,
    replaces: slots.find((s) => s.slot === slot)?.item ?? null,
    level: 60,
    stats: { ...before, CombinedDPS: before.CombinedDPS * (1 + dps), TotalEHP: before.TotalEHP * (1 + ehp) },
    ...extra,
  });
  const all = [
    tried("Kaom's Heart", "Glorious Plate", "Body Armour", -0.2, 0.25, { stats: { ...before, TotalEHP: before.TotalEHP * 1.25, CombinedDPS: before.CombinedDPS * 0.8 } }),
    tried("Le Heup of All", "Iron Ring", "Ring 1", 0.04, 0.02),
    tried("Le Heup of All", "Iron Ring", "Ring 2", 0.04, 0.02),
    tried("Precursor's Emblem", "Topaz Ring", "Ring 1", 0.09, 0.03),
    tried("Dying Sun", "Ruby Flask", "Flask 2", 0.13, 0),
  ];
  const plain = { ...before, CombinedDPS: before.CombinedDPS * 0.97 };
  return {
    mode,
    level: Math.round(level),
    before,
    slots,
    uniques: all.filter((u) => names.includes(u.name)),
    missing: names.filter((n) => n === "Made Up Unique"),
    flasks: [
      {
        slot: "Flask 2",
        slotName: "Flask 2",
        flask: "Quicksilver Flask of Adrenaline",
        active: true,
        plain,
        prefixes: [{ modId: "a", lines: ["25% increased effect", "(33-25)% reduced Duration"], stats: { ...plain, CombinedDPS: plain.CombinedDPS * 1.04 } }],
        suffixes: [{ modId: "b", lines: ["(14-20)% increased Attack Speed during Effect"], stats: { ...plain, CombinedDPS: plain.CombinedDPS * 1.06 } }],
      },
    ],
  };
}

const MODE_DPS: Record<Mode, number> = { configured: 1, conservative: 0.53, boss: 0.3 };

/** Sample numbers: a target build is the preview build scaled by its level, a mixed build by its XML length. */
function previewCalculated(xml: string, mode: Mode): Calculated {
  const s = previewResult(xml).stats;
  const wobble = 0.9 + (xml.length % 23) / 100;
  return {
    stats: { ...s, CombinedDPS: s.CombinedDPS * MODE_DPS[mode] * wobble, TotalEHP: s.TotalEHP * (2 - wobble) },
    skill: { name: "Poisonous Concoction of Bouncing", part: "No Flask", partIndex: 1 },
  };
}

function previewCompare(xml: string, target: string, mode: Mode): CompareResult {
  const mine = previewCalculated(xml, mode);
  const theirs = previewCalculated(target, mode);
  const scaled = (dps: number, extra: Stats = {}) => ({ ...mine.stats, CombinedDPS: mine.stats.CombinedDPS * dps, ...extra });
  const item = (name: string, rarity: string, raw = "") => ({ name, rarity, raw: `Rarity: ${rarity}\n${name}\n${raw}` });
  return {
    mode,
    mine,
    target: theirs,
    slots: [
      {
        slot: "Gloves",
        mine: item("Plain Gloves, Vaal Gauntlets", "RARE"),
        target: item("Asenath's Gentle Touch, Silk Gloves", "UNIQUE", "Curse Enemies with Temporal Chains on Hit"),
        intoMine: scaled(0.97),
        intoTarget: scaled(1.1),
      },
      {
        slot: "Body Armour",
        mine: item("Cloak of Flame, Scholar's Robe", "UNIQUE"),
        target: item("Cloak of Flame, Scholar's Robe", "UNIQUE", "+2 to Level of Socketed Projectile Gems"),
        intoMine: scaled(1.18),
        intoTarget: scaled(1.05),
      },
      {
        slot: "Weapon 2",
        mine: item("Dawnbreaker, Colossal Tower Shield", "UNIQUE"),
        target: item("Replica Mistwall, Lacquered Buckler", "UNIQUE"),
        intoMine: scaled(1.04, { TotalEHP: mine.stats.TotalEHP * 1.3, PhysicalMaximumHitTaken: mine.stats.PhysicalMaximumHitTaken * 0.7 }),
      },
    ],
    config: [
      { var: "conditionEnemyIgnited", label: "Is the enemy Ignited?", target: "true" },
      { var: "multiplierWitheredStackCount", label: "# of Withered Stacks", mine: "5", target: "15" },
    ],
  };
}

function previewAudit(xml: string): AuditResult {
  const before = previewResult(xml).stats;
  const scaled = (dps: number, extra: Stats = {}) => ({ ...before, CombinedDPS: before.CombinedDPS * dps, ...extra });
  const flask = (slot: string, name: string, kind: string, without: Stats, raw = "", alternatives: AuditResult["flasks"][number]["alternatives"] = []) => ({
    slot,
    name,
    base: name.replace(/^.*?(\w+ Flask).*$/, "$1"),
    kind,
    active: true,
    raw: `Rarity: MAGIC\n${name}\n${raw}`,
    without,
    alternatives,
  });
  return {
    before: { ...before, TotalDPS: before.CombinedDPS * 0.06 },
    skill: { name: "Poisonous Concoction of Bouncing", part: "No Flask" },
    options: [
      { var: "useFrenzyCharges", label: "Do you use Frenzy Charges?", kind: "check", current: "false", tries: [{ value: "true", stats: scaled(1.185) }] },
      { var: "usePowerCharges", label: "Do you use Power Charges?", kind: "check", current: "true", tries: [{ value: "false", stats: scaled(0.976) }] },
      { var: "buffTailwind", label: "Do you have Tailwind?", kind: "check", current: "false", tries: [{ value: "true", stats: scaled(1.08) }] },
      {
        var: "bloodSandStance",
        label: "Stance",
        kind: "list",
        current: "Sand Stance",
        tries: [{ value: "Blood Stance", stats: scaled(1, { TotalEHP: before.TotalEHP * 0.8, PhysicalMaximumHitTaken: 26_000 }) }],
      },
    ],
    flasks: [
      flask("Flask 1", "Saturated Divine Life Flask of Incessance", "Life", before),
      flask("Flask 2", "Saturated Divine Life Flask of Quashing", "Life", before, "Grants Immunity to Ignite for 9 seconds if used while Ignited"),
      flask("Flask 4", "Dabbler's Silver Flask of the Owl", "Utility", scaled(0.879), "61% reduced Effect of Curses on you during Effect"),
      flask("Flask 5", "Progenesis, Amethyst Flask", "Utility", before, "", [
        { base: "Sulphur Flask", stats: scaled(1.083) },
        { base: "Diamond Flask", stats: scaled(1.016) },
      ]),
    ],
    warnings: [{ stat: "ReqInt", text: "You do not meet the Intelligence requirement of Malevolence" }],
    dotCap: 35_791_394,
    sustain: {
      base: { Life: 6306, LifeRegenRecovery: 1726, TotalBuildDegen: 463, FireResist: 90, FireResistOverCap: 208, ManaUnreserved: 50, ManaCost: 0, LifeCost: 121, LifePerSecondCost: 210, ManaRegenRecovery: 40 },
      scenarios: [
        { label: 'Map mod "of Exposure" (red maps: −12% to all maximum resistances)', stats: { LifeRegenRecovery: 1630, TotalBuildDegen: 923 } },
        { label: 'Map mod "of Smothering" (red maps: 60% less life recovery rate)', stats: { LifeRegenRecovery: 690, TotalBuildDegen: 463 } },
        { label: "No endurance charges", stats: { LifeRegenRecovery: 1519, TotalBuildDegen: 463 } },
      ],
    },
    text: {
      items: [
        { slot: "Boots", name: "Pain Spur, Wyrmscale Boots", raw: "Grants Level 20 Aspect of Arakaali Skill" },
        { slot: "Gloves", name: "Gloves", raw: "Gain a Power Charge on Critical Strike" },
      ],
      nodes: ["Poisons you inflict deal Damage 20% faster"],
      gems: ["Poisonous Concoction of Bouncing", "Flesh and Stone"],
    },
  };
}

/** Sample data shaped like the owner's Luminary. */
function previewMercenary(): MercenaryResult {
  return {
    life: 14_885,
    lightRadiusInc: 257,
    links: [{ name: "Flame Link", level: 25, quality: 20, inc: 15, more: 1, mods: [
      { name: "FireMin", type: "BASE", value: 345 },
      { name: "FireMax", type: "BASE", value: 517 },
      { name: "FireMin", type: "BASE", value: 3, percentOf: "Life" },
      { name: "FireMax", type: "BASE", value: 3, percentOf: "Life" },
    ] }],
    nodes: [
      { line: "You can hire a Mercenary permanently", parsed: false },
      { line: "your Link Skill Buffs on your Mercenary at 50% of their value", parsed: false },
      { line: "If your Linked Mercenary dies, the Link owner does not also die", parsed: false },
    ],
    items: [{ slot: "Helmet", line: "Link Skills can target Damageable Minions", parsed: true }],
  };
}

/** Sample numbers: an enemy resistance costs DPS, less life costs effective HP, the rest changes nothing. */
function previewTrials(xml: string, list: Trial[]) {
  const before: Stats = { ...previewResult(xml).stats, PhysicalMaximumHitTaken: 18_000, FireMaximumHitTaken: 100_000, ColdMaximumHitTaken: 100_000, LightningMaximumHitTaken: 100_000, ChaosMaximumHitTaken: 39_000, LifeRegenRecovery: 1700, TotalBuildDegen: 460, ShockAvoidChance: 100 };
  return {
    before,
    results: list.map((t) => {
      const stats = { ...before };
      if (t.enemyResist) stats.CombinedDPS = (before.CombinedDPS ?? 0) * 0.7;
      if (t.lines?.some((l) => /less maximum Life/.test(l))) Object.assign(stats, { TotalEHP: (before.TotalEHP ?? 0) * 0.25, FireMaximumHitTaken: 50_000, LifeRegenRecovery: 300 });
      return { stats, unparsed: [] as string[] };
    }),
  };
}

/** Sample cleanup shaped like the level 91 Fireball of Radiation test build. */
function previewCleanup(xml: string): CleanupResult {
  const dps = previewResult(xml).stats.CombinedDPS ?? 0;
  const base: Stats = {
    CombinedDPS: dps, Duration: 1.88, AreaOfEffectRadius: 20, TotalEHP: 30_000, Life: 3400, PhysicalMaximumHitTaken: 8600,
    FireMaximumHitTaken: 35_000, ColdMaximumHitTaken: 22_700, LightningMaximumHitTaken: 21_600, ChaosMaximumHitTaken: 10_500,
    NetLifeRegen: 690, ManaUnreserved: 190, ManaRegenRecovery: 48, Dex: 124, ReqDex: 101,
  };
  const without = (extra: Stats) => ({ ...base, ...extra });
  const passive = (id: number, name: string, lines: string[], stats: Stats, masteries: string[] = [], points = 1) => ({
    id, name, kind: "Notable" as const, lines, dropped: [name], masteries, points, stats,
  });
  const fireball = { name: "Fireball of Radiation", dps, Duration: 1.88, LifeCost: 167, ManaCost: 0, ProjectileCount: 5 };
  return {
    base,
    passives: [
      passive(1, "Endurance", ["+1 to Maximum Endurance Charges"], without({})),
      passive(2, "Dreamer", ["30% increased Mana Regeneration Rate"], without({ ManaUnreserved: 94, ManaRegenRecovery: 41 }), ["12% increased Mana Reservation Efficiency of Skills"], 2),
      passive(3, "Potency of Will", ["25% increased Skill Effect Duration"], without({ Duration: 1.25 }), ["10% more Skill Effect Duration"], 2),
      passive(4, "Expertise", ["+30 to Dexterity"], without({ Dex: 94 })),
    ],
    groups: [
      { index: 1, slot: "Helmet", main: true, gems: [], own: [fireball],
        skills: [{ name: "Fireball of Radiation", dps, crit: 0, hits: false, hitRate: 1.8, fireOnHit: false, igniteChance: 0, ignites: false, manaCost: 0, lifeCost: 167, manaPerSecond: 0, lifePerSecond: 300 }] },
      { index: 2, slot: "Gloves", main: false, gems: [], own: [{ name: "Storm Brand", dps: 15_000, LifeCost: 81 }],
        skills: [{ name: "Storm Brand", dps: 15_000, crit: 7.8, hits: true, hitRate: 2.6, fireOnHit: false, igniteChance: 83, ignites: false, manaCost: 0, lifeCost: 81, manaPerSecond: 0, lifePerSecond: 0 }] },
      { index: 3, slot: "Body Armour", main: false, gems: [], own: [],
        skills: [{ name: "Flammability", dps: 0, crit: 0, hits: false, hitRate: 0, fireOnHit: false, igniteChance: 0, ignites: false, manaCost: 25, lifeCost: 0, manaPerSecond: 0, lifePerSecond: 0 }] },
    ],
    supports: [
      { group: 2, slot: "Gloves", name: "Combustion", own: [{ name: "Storm Brand", dps: 15_000, LifeCost: 63 }], mainWithout: base },
      { group: 1, slot: "Helmet", name: "Lifetap", own: [{ ...fireball, LifeCost: 8, ManaCost: 28 }], mainWithout: base },
      { group: 1, slot: "Helmet", name: "Greater Multiple Projectiles", own: [{ ...fireball, ProjectileCount: 1, LifeCost: 111 }], mainWithout: base },
    ],
    reserved: [{ name: "Summon Skitterbots", mana: 365, life: 0 }, { name: "Purity of Fire", mana: 304, life: 0 }],
    cross: [
      { kind: "critRecently", line: "200% increased Spell Damage if you've dealt a Critical Strike in the past 8 seconds", effect: "200% increased Spell Damage",
        source: { skill: "Storm Brand", crit: 7.8, hitRate: 2.6, uptime: 0.82 }, dps, dpsWith: dps * 1.26 },
      { kind: "combustion", line: "Nearby Enemies have -10% to Fire Resistance", skill: "Storm Brand", works: false, dps, dpsWith: dps },
    ],
    charges: { endurance: false, frenzy: false, power: false },
    lines: ["+1 to Maximum Endurance Charges"],
  };
}

/** Sample readiness shaped like a Fireball of Radiation and Righteous Fire build. */
function previewReadiness(xml: string, mapText?: string): ReadinessResult {
  const dps = previewResult(xml).stats.CombinedDPS ?? 0;
  const base: Stats = {
    CombinedDPS: dps, TotalDot: dps, TotalDPS: 0, Duration: 1.9, Life: 5100, TotalEHP: 50_000,
    PhysicalMaximumHitTaken: 15_000, FireMaximumHitTaken: 60_000, ColdMaximumHitTaken: 40_000,
    LightningMaximumHitTaken: 55_000, ChaosMaximumHitTaken: 19_000, NetLifeRegen: 980, TotalBuildDegen: 400,
  };
  const at = (x: number, extra: Stats = {}): Stats => ({ ...base, CombinedDPS: dps * x, TotalDot: dps * x, ...extra });
  const skill = (name: string, pinnacle: number, uber: number) => ({
    name, damageType: "Spell",
    pinnacle: { totalTakenHit: pinnacle, NumberOfDamagingHits: 5100 / pinnacle },
    uber: { totalTakenHit: uber, NumberOfDamagingHits: 5100 / uber },
  });
  const smothering = { NetLifeRegen: 100 };
  return {
    mapping: at(1.4),
    pinnacle: at(1),
    uber: at(0.3),
    bossSkills: [skill("Shaper Slam", 5000, 9400), skill("Exarch Ball", 1300, 1400), skill("Sirus Meteor", 9900, 16000)],
    mapMods: [
      { key: "of Smothering", stats: at(1.4, smothering) },
      { key: "of Exposure", stats: at(1.4, { NetLifeRegen: 400 }) },
      { key: "of Stasis", stats: at(1.4, { NetLifeRegen: -480 }) },
    ],
    juiced: at(1.4, { NetLifeRegen: -470 }),
    map: mapText
      ? {
          tier: 16,
          mods: [{ line: "Players have 60% less Recovery Rate of Life and Energy Shield", key: "of Smothering", slot: "Suffix", modelled: true }],
          unmatched: [],
          each: [{ key: "of Smothering", stats: at(1.4, smothering) }],
          all: at(1.4, smothering),
          base: at(1.4),
        }
      : null,
  };
}

/** Sample map mods on the same build. */
function previewMapMods(xml: string): MapModsResult {
  const base = previewReadiness(xml).mapping;
  const mod = (key: string, line: string, extra: Stats = {}) => ({ key, lines: [line], stats: { ...base, ...extra } });
  return {
    base,
    mods: [
      mod("of Smothering", "Players have %d%% less Recovery Rate of Life and Energy Shield", { NetLifeRegen: -120 }),
      mod("of Exposure", "Players have minus (%d to %d)%% to all maximum Resistances", { NetLifeRegen: -40, FireMaximumHitTaken: 31_000 }),
      mod("of Stasis", "Players cannot Regenerate Life, Mana or Energy Shield", { NetLifeRegen: -480 }),
      mod("Savage", "(%d to %d)%% increased Monster Damage", { PhysicalMaximumHitTaken: 12_000, TotalEHP: 37_000 }),
      mod("Hexproof", "Monsters are Hexproof"),
    ],
  };
}

/** Sample skills shaped like a Righteous Fire build with an auto-cast Fireball. */
function previewSkills(xml: string): { skills: SkillDps[]; fullDps: number } {
  const dps = previewResult(xml).stats.CombinedDPS ?? 0;
  const s = (slot: string, gems: string[], name: string, x: number, main = false, fullDps = false) => ({ slot, label: "", gems, name, dps: dps * x, fullDps, main });
  return {
    skills: [
      s("Body Armour", ["Righteous Fire", "Efficacy", "Fire Trap"], "Righteous Fire", 0.3, true, true),
      s("Helmet", ["Fireball of Radiation", "Spellslinger", "Burning Damage"], "Fireball of Radiation", 1, false, true),
      s("Boots", ["Shield Charge", "Faster Attacks"], "Shield Charge", 0.001),
    ],
    fullDps: dps * 1.3,
  };
}

/** Sample numbers: "+N to maximum Life" adds effective HP, "Regenerate N% of Life" regen; other lines aren't understood. */
function previewModSets(xml: string, mode: Mode, sets: string[][]) {
  const before = previewCalculated(xml, mode).stats;
  const results = sets.map((lines) => {
    const stats = { ...before };
    const unparsed: string[] = [];
    for (const line of lines) {
      const life = line.match(/^\+(\d+) to maximum Life$/);
      const regen = line.match(/^Regenerate ([\d.]+)% of Life per second$/i);
      if (life) stats.TotalEHP = (stats.TotalEHP ?? 0) + Number(life[1]) * 18;
      else if (regen) stats.LifeRegenRecovery = (stats.LifeRegenRecovery ?? 0) + Number(regen[1]) * 30;
      else unparsed.push(line);
    }
    return { stats, unparsed };
  });
  return { before, results };
}
