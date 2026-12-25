// Settings kept per saved build in localStorage, outside the database.
export const choiceKey = (buildId: number) => `poecheetah.choice.${buildId}`;
export const wickermanKey = (buildId: number) => `poecheetah.wickerman.${buildId}`;

/**
 * Forgets a build's settings: when it is deleted, and when a build is added,
 * because SQLite gives the id of a deleted build to the next one.
 */
export function forgetBuildSettings(buildId: number): void {
  for (const key of [choiceKey(buildId), wickermanKey(buildId)]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Without localStorage nothing was kept.
    }
  }
}
