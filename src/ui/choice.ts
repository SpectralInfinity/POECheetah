import type { BuildChoice } from "../core/compare";
import { choiceKey } from "./buildSettings";

// The tier and main skill chosen for each saved build (design doc §3.14),
// shared with the item check pop-out.

export function savedChoice(buildId: number): BuildChoice {
  try {
    return JSON.parse(localStorage.getItem(choiceKey(buildId)) ?? "{}");
  } catch {
    return {};
  }
}

export function saveChoice(buildId: number, choice: BuildChoice): void {
  try {
    localStorage.setItem(choiceKey(buildId), JSON.stringify(choice));
  } catch {
    // Not remembering the choice is fine.
  }
}
