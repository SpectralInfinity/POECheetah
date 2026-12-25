import { GOALS, type Goal } from "../core/goals";
import { choiceKey } from "./buildSettings";
import { LEAGUE_IN_USE_KEY } from "./market";

// Advice settings, remembered between runs and shared with the item check window.
const GOAL_KEY = "poecheetah.goal";
const ASSUMPTIONS_KEY = "poecheetah.countAssumptions";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembering a setting is fine.
  }
}

export function savedGoal(): Goal {
  const g = read(GOAL_KEY);
  return GOALS.find((x) => x.id === g)?.id ?? "balanced";
}

export const saveGoal = (goal: Goal) => write(GOAL_KEY, goal);

export const savedCountAssumptions = () => read(ASSUMPTIONS_KEY) === "true";

export const saveCountAssumptions = (on: boolean) => write(ASSUMPTIONS_KEY, String(on));

const SHARED_KEYS = [GOAL_KEY, ASSUMPTIONS_KEY, LEAGUE_IN_USE_KEY];

/** Calls `fn` when another window changes a setting the item check uses, `buildId`'s tier and main skill included. */
export function onSettingsChanged(fn: () => void, buildId: () => number | null): () => void {
  const listener = (e: StorageEvent) => {
    const id = buildId();
    if (e.key !== null && (SHARED_KEYS.includes(e.key) || (id !== null && e.key === choiceKey(id)))) fn();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
