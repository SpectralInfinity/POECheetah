# Advice review

Is the app's advice right? Only someone who plays the game can say, so this folder
holds the app's advice for the test builds (`docs/test-builds/`), the owner's grade for
each piece, and the history of both.

- `YYYY-MM-DD.md`: a review sheet, one per run. Every piece of advice the app gives for
  each test build: build health, support gems, pantheon, next passives, ascendancy,
  mastery swaps, charges and conditions, stance, flasks, endgame readiness, dead
  passives and supports. Goal-dependent advice is listed for **Balanced** (the app's
  default, assumptions not counted) and **Bossing**.
- `grades.json`: every grade so far, collected from the sheets. Don't edit it by hand;
  grade in a sheet.

## How to grade

Open the newest sheet (on GitHub: the pencil icon). Under each piece of advice is its id
and "not graded". Replace "not graded" with:

- `✓` (or `good`) when the advice is right, or
- `✗` (or `bad`) when it's wrong, then a colon and why: `✗: Fireball of Radiation doesn't
  hit, so Elemental Overload does nothing for it`.

Grade as many as you like; ungraded ones simply stay open. Commit the sheet. The "why"
matters most: it's what turns a bad grade into a fix.

## What happens with the grades

1. `npm run advice-review` (after `scripts/fetch-pob.sh`) generates a new sheet. It reads
   the grades from every earlier sheet into `grades.json` and copies them onto the same
   advice in the new sheet, so nothing is graded twice. At the end it lists advice
   **graded bad that is still given** and grades for advice that is **no longer given**.
2. The `/advice-review` skill groups the bad grades into kinds of mistake (for example
   "recommends crit nodes to builds whose damage is all ailments") and fixes one kind
   at a time, each with a unit test on made-up stats that fails before the fix.
3. `npm run advice-review -- --check` fails while any advice graded bad is still given.
   Run it before a release.

## Not covered yet

- **Unique item upgrades**: their ranking depends on poe.ninja prices, which change daily.
  The review would need a price snapshot to be repeatable.
- **Other goals** (Damage, Defence) and choices made in the app (another tier, another
  main skill): the review uses each build as saved, the way the app opens it.
