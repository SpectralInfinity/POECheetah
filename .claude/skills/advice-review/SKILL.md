---
name: advice-review
description: Generate POE Cheetah's advice for the owner's test builds as a sheet the owner grades, then turn bad grades into fixes and tests. Use when the owner asks for an advice review, says they graded a sheet, asks whether the advice is right, or before a release that changes ranking or advice logic.
---

# Advice review

The owner's game knowledge is the scarce part; everything else is yours. How grading
works for the owner: `docs/advice-review/README.md`.

1. **Generate.** `scripts/fetch-pob.sh` (once per container), then `npm run advice-review`.
   It writes `docs/advice-review/<today>.md`, collects every grade written into earlier
   sheets into `grades.json`, and lists advice graded bad that is still given. A build
   can take a minute; the four test builds take about three.
2. **If there are new bad grades,** read each "why". Group them into kinds of mistake
   (one cause in the code, several pieces of advice). For each kind, name the cause in
   one line and the file (`src/core/…` ranking, or the engine's Lua in
   `src-tauri/pob-engine/lua/engine.lua`).
   - Don't argue with a grade about the game; ask the owner if a "why" is unclear or
     seems to contradict PoB's numbers, and say what PoB shows.
   - Research the current league before relying on memory for mechanics (AGENTS.md).
3. **Fix one kind per pull request,** each with a unit test on made-up stats or
   candidates (tests never use the owner's builds or the network) that fails before the
   fix. Then rerun `npm run advice-review -- --check`: the fixed advice must be gone, and
   nothing graded good may disappear without a reason (the sheet lists advice that is no
   longer given).
4. **Report** to the owner: how many grades, the kinds of mistake found, what was fixed,
   what's still open, and the newest sheet to grade next. Commit the new sheet and
   `grades.json` with the fixes.

Don't hand-edit `grades.json`; grades come from the sheets.
