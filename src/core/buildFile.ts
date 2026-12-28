import type { PassiveAdvice, PassivePlan, PlannerTree } from "./passives";

// A build for PoE2's in-game build planner (design doc §3.22): the game reads
// `.build` files from Documents\My Games\Path of Exile 2\BuildPlanner and
// highlights their passives on the tree, with a note on hover. GGG documents
// the format (version 1, experimental) at pathofexile.com/developer/docs/game.

export interface BuildFilePassive {
  id: string;
  weapon_set?: number;
  additional_text?: string;
}

export interface BuildFile {
  name: string;
  author: string;
  description: string;
  ascendancy?: string;
  passives: BuildFilePassive[];
}

/** Text as the game shows it: its markup is `<tag>{text}`, so those characters are dropped; a plain minus, in case its font lacks "−". */
const plain = (s: string) => s.replace(/[<>{}]/g, "").replace(/−/g, "-");

/** The name the build has in the game's list. */
export const buildFileTitle = (build: string) => `${plain(build).trim() || "My build"} (POE Cheetah)`;

/**
 * The build's tree and the advised passives with the way to them. Each advised
 * passive's note gives its rank in the app's list and what it gains (`gain`).
 * Null when the engine gave no ids (PoE1, or an older engine).
 */
export function buildFile(build: string, plan: PassivePlan, tree: PlannerTree | undefined, gain: (p: PassiveAdvice) => string): BuildFile | null {
  if (!tree) return null;
  const passives = new Map<string, BuildFilePassive>();
  for (const { id, weaponSet, choice } of tree.allocated) {
    const p: BuildFilePassive = { id };
    // The format knows weapon sets 1 and 2 only.
    if (weaponSet === 1 || weaponSet === 2) p.weapon_set = weaponSet;
    if (choice) p.additional_text = `Choose: ${plain(choice)}`;
    passives.set(id, p);
  }
  const notes = new Map<string, string[]>();
  const note = (id: string, text: string) => notes.set(id, [...(notes.get(id) ?? []), text]);
  const advise = (list: PassiveAdvice[], label: string) =>
    list.forEach((a, i) => {
      if (!a.path?.length) return;
      const rank = `${label} ${i + 1}`;
      const costs = a.drawbacks.length ? `\nCosts: ${plain(a.drawbacks.join(", "))}` : "";
      note(a.path[a.path.length - 1], `<gold>{${rank}}: ${plain(gain(a))}${costs}`);
      for (const id of a.path.slice(0, -1)) note(id, `On the way to ${rank} (${plain(a.name)})`);
    });
  advise(plan.passives, "Cheetah's pick");
  advise(plan.ascendancy, "Cheetah's ascendancy pick");
  for (const [id, lines] of notes) passives.set(id, { ...passives.get(id), id, additional_text: lines.join("\n") });
  return {
    name: buildFileTitle(build),
    author: "POE Cheetah",
    description: "Your tree, and POE Cheetah's next passives. Hover a passive for its rank and gain. Each gain is for that pick alone.",
    ...(tree.ascendancy ? { ascendancy: tree.ascendancy } : {}),
    passives: [...passives.values()],
  };
}
