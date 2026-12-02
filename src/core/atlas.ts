// Atlas tree advisor (design doc §3.16). Path of Building doesn't model the
// Atlas, so this is advice from sourced plans matched to the build: the
// tree itself comes from GGG's export (src/data/atlas-<version>.json, made
// by scripts/gen-atlas.py), point costs are shortest paths on it.

export interface AtlasNode {
  name: string;
  /** "start": the free node at the centre that the tree grows from. */
  kind: "root" | "start" | "keystone" | "notable" | "mastery" | "small";
  stats: string[];
  group: number | null;
  links: string[];
  /** Content of the node's cluster (Maps, Essence, Breach…), from its text. */
  tags: string[];
}

export interface AtlasData {
  version: string;
  source: string;
  points: number;
  nodes: Record<string, AtlasNode>;
}

/** The cheapest path from any allocated node to `target`: the nodes to add, in order. Masteries are never travelled through. */
export function pathTo(data: AtlasData, allocated: Set<string>, target: string): string[] | null {
  if (allocated.has(target)) return [];
  const prev = new Map<string, string | null>();
  const queue: string[] = [];
  for (const id of allocated) {
    prev.set(id, null);
    queue.push(id);
  }
  while (queue.length) {
    const u = queue.shift()!;
    for (const v of data.nodes[u]?.links ?? []) {
      if (prev.has(v) || !data.nodes[v] || data.nodes[v].kind === "mastery") continue;
      prev.set(v, u);
      if (v === target) {
        const path = [v];
        for (let p: string | null = u; p !== null && !allocated.has(p); p = prev.get(p) ?? null) path.unshift(p);
        return path;
      }
      queue.push(v);
    }
  }
  return null;
}

/** One step of a plan: take notables of these content tags, cheapest first. */
export interface PlanStep {
  label: string;
  tags: string[];
  /** How many notables to take for this step. */
  notables: number;
  why: string;
}

export interface PlannedNotable {
  id: string;
  name: string;
  stats: string[];
  /** Points this notable cost, travel included. */
  cost: number;
}

export interface PlannedStep {
  step: PlanStep;
  notables: PlannedNotable[];
  /** Points spent once this step is done. */
  pointsAfter: number;
}

/** Allocates each step's notables greedily (the cheapest reachable one each time) until `budget` points are spent. */
export function buildPlan(data: AtlasData, steps: PlanStep[], budget: number = data.points): PlannedStep[] {
  const allocated = new Set<string>(Object.keys(data.nodes).filter((id) => ["root", "start"].includes(data.nodes[id].kind)));
  let spent = 0;
  const out: PlannedStep[] = [];
  for (const step of steps) {
    const taken: PlannedNotable[] = [];
    while (taken.length < step.notables && spent < budget) {
      let best: { id: string; path: string[] } | null = null;
      for (const [id, n] of Object.entries(data.nodes)) {
        if (allocated.has(id) || (n.kind !== "notable" && n.kind !== "keystone") || !n.tags.some((t) => step.tags.includes(t))) continue;
        const path = pathTo(data, allocated, id);
        if (path && (!best || path.length < best.path.length)) best = { id, path };
      }
      if (!best || spent + best.path.length > budget) break;
      for (const id of best.path) allocated.add(id);
      spent += best.path.length;
      const n = data.nodes[best.id];
      taken.push({ id: best.id, name: n.name, stats: n.stats, cost: best.path.length });
    }
    if (taken.length) out.push({ step, notables: taken, pointsAfter: spent });
    if (spent >= budget) break;
  }
  return out;
}

export type ContentStyle = "comes to you" | "neutral" | "chase" | "timed";

/** How each content plays: whether monsters come to you, you chase them, or a timer runs. Cheetah's own reading. */
export const CONTENT_STYLE: Record<string, ContentStyle> = {
  Ultimatum: "comes to you",
  Ritual: "comes to you",
  Breach: "comes to you",
  Strongbox: "comes to you",
  Essence: "neutral",
  Harbinger: "neutral",
  Expedition: "neutral",
  Harvest: "neutral",
  Torment: "neutral",
  Shrines: "neutral",
  "Rogue Exiles": "neutral",
  Bestiary: "neutral",
  Settlers: "neutral",
  Mercenaries: "neutral",
  Wildwood: "neutral",
  Mirage: "neutral",
  Threads: "neutral",
  Blight: "neutral",
  Altars: "neutral",
  Exarch: "neutral",
  Eater: "neutral",
  "Map bosses": "neutral",
  Abyss: "chase",
  Betrayal: "chase",
  Legion: "timed",
  Delirium: "timed",
  Incursion: "timed",
};

export type BuildStyle = "close-range" | "general";

/** A build that kills mostly around itself (Righteous Fire and the like) wants monsters to come to it. */
export function buildStyle(skillNames: string[]): BuildStyle {
  return skillNames.some((s) => /Righteous Fire|Scorching Ray|Death Aura|Herald of Agony/i.test(s)) ? "close-range" : "general";
}

const STYLE_SCORE: Record<BuildStyle, Record<ContentStyle, number>> = {
  "close-range": { "comes to you": 3, neutral: 2, chase: 1, timed: 0 },
  general: { "comes to you": 2, neutral: 2, chase: 2, timed: 1 },
};

export interface Fit {
  tag: string;
  style: ContentStyle;
  score: number;
  text: string;
}

/** Content on the Atlas ranked by how well it suits the build's style. */
export function contentFit(style: BuildStyle): Fit[] {
  const text: Record<ContentStyle, string> = {
    "comes to you": style === "close-range" ? "monsters come to you: your burn does the work" : "monsters come to you",
    neutral: "plays the same for any build",
    chase: style === "close-range" ? "you chase monsters: slow for a close-range build" : "you chase monsters",
    timed: style === "close-range" ? "against a timer: damage over time and close range lose time" : "against a timer: wants fast kills",
  };
  return Object.entries(CONTENT_STYLE)
    .map(([tag, s]) => ({ tag, style: s, score: STYLE_SCORE[style][s], text: text[s] }))
    .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag));
}

export interface AtlasPlan {
  id: "progression" | "farming";
  title: string;
  steps: PlanStep[];
  source: string;
}

/** Maxroll's 3.30 order (updated 2026-11-13): map drops first, then a cheap mechanic, then the Exarch or Eater wheels. */
export const PROGRESSION_330: AtlasPlan = {
  id: "progression",
  title: "Progression: finish the Atlas",
  steps: [
    { label: "Map drops", tags: ["Maps"], notables: 4, why: "Higher tier maps and more of them carry the whole Atlas." },
    { label: "Essence", tags: ["Essence"], notables: 2, why: "Near the start and quick to run (Ambush is the alternative)." },
    { label: "Strongboxes (Ambush)", tags: ["Strongbox"], notables: 2, why: "Near the start and not time-consuming." },
    { label: "Searing Exarch or Eater of Worlds", tags: ["Altars", "Exarch", "Eater"], notables: 4, why: "More influenced monsters and altars in every map." },
    { label: "Conquerors and Synthesis (optional)", tags: ["Conquerors", "Synthesis"], notables: 2, why: "Guardian and Conqueror maps as income while mapping." },
  ],
  source: "Maxroll, Atlas Passive Tree Explained (updated 2026-11-13 for 3.30)",
};

/** A farming plan: the progression core, then the content that fits the build best, three notables each. */
export function farmingPlan(style: BuildStyle, count = 4): AtlasPlan {
  const fits = contentFit(style).filter((f) => f.score >= 2 && !["Altars", "Exarch", "Eater", "Map bosses", "Essence", "Strongbox"].includes(f.tag));
  return {
    id: "farming",
    title: style === "close-range" ? "Farming: content where monsters come to you" : "Farming: content that suits any build",
    steps: [
      PROGRESSION_330.steps[0],
      ...fits.slice(0, count).map((f) => ({ label: f.tag, tags: [f.tag], notables: 3, why: `${f.text}.` })),
      PROGRESSION_330.steps[3],
    ],
    source: "Map drops and altars from Maxroll (2026-11-13); the content chosen by Cheetah from how each one plays, not from a farming guide",
  };
}
