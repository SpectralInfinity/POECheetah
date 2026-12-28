# POE Cheetah (repo: POECheetah)

Instructions for every coding agent working here: Codex and most agents read this file
directly; Claude Code reads it through `CLAUDE.md`. Skills live in `.claude/skills/<name>/SKILL.md`;
Claude Code runs them as `/<name>`, other agents read and follow the file.

Windows desktop app that tells Path of Exile (1 and 2) players what to do next for their
build: passives, item upgrades, farming and currency, league mechanics.
Product spec: `docs/product-design.md`. §0 (decisions), §5 (stack) and §7
(session plan) are the source of truth for what to build now. Progress and
usage log: `docs/progress.md`.

## Stack

- Tauri 2 desktop app for Windows
- React + TypeScript + Vite for the UI; npm as package manager
- Path of Building Community, run headless, does all build calculations
  (design doc §5.1), and its PoE2 fork those of PoE2 builds (§3.18). Don't reimplement PoB's math.
- Tests: Vitest for TypeScript (`*.test.tsx` for components, in jsdom), `cargo test --workspace` (in `src-tauri/`) for Rust

## Layout

- `src/core/` — pure TypeScript domain logic (PoB codes, candidate
  generation, ranking, log parsing). No Tauri or DOM imports; fully unit tested.
- `src/ui/` — React screens and components.
- `src/data/` — SQLite access and migrations (when needed).
- `src-tauri/` — Rust shell: file tailing, clipboard, credentials.
- `src-tauri/pob-engine/` — PoB run headless in embedded LuaJIT (design doc
  §5.1). PoB itself is downloaded to `src-tauri/pob/` (git-ignored) by
  `scripts/fetch-pob.sh`; run it before `cargo test` or `npm run tauri dev`.
  PoE2's goes to `src-tauri/pob2/`. Bump PoB by editing `src-tauri/pob-version.txt`
  (PoE1) or `src-tauri/pob2-version.txt` (PoE2: only the repo's `v0.x` tags).
  With a PoE2 bump, run `scripts/gen-tree-changes.py` for the new patch.
- `.github/workflows/` — CI: tests on Linux; Windows installer on `windows-latest`.
  To save Actions minutes and storage, CI runs tests on pull requests only (not
  on branch pushes or merges to `main`; run the tests locally before pushing),
  skips docs-only changes, and builds the Windows installer only on `v*` tags
  and manual runs. Releasing is one manual run on `main` with "release" ticked
  (release files don't count toward storage). Don't start a branch installer
  run unless asked: it's kept 3 days as an artifact (setup .exe only). PoB
  passes between jobs as a cache, not an artifact.

## Conventions

- The app is called POE Cheetah; internal IDs keep `poecheetah` on purpose
  (bundle identifier `com.spectralinfinity.poecheetah`, `poecheetah.db`).
  Renaming them would orphan saved builds.

- The app version lives in `package.json`, `src-tauri/tauri.conf.json` and
  `src-tauri/Cargo.toml`; bump all three together (a test checks they match).
- Releasing: bump the version (three files), merge to main, then either push a
  `v<version>` tag or run the CI workflow by hand on `main` with "release"
  ticked (the cloud environment's git proxy refuses tags).
- Two games: pass a build's `Game` (`src/core/game.ts`) to anything that depends on
  its rules; a panel built on PoE1's rules stays hidden for PoE2 builds.
- Prices are in chaos orb equivalents, exalted for PoE2 (number); league names come from data,
  never hard-coded.
- UI changes: check them with `npm run dev` (browser preview: in-memory
  builds, sample stats, no PoB).
- Game rules (design doc §4): read `Client.txt`, copied item text and official
  APIs only. Never read game memory, send input to the game, or OCR the screen.
- Check each session's feature on the owner's real builds in
  `docs/test-builds/` (PoB codes; see its README) before finishing.
- Is the advice right? `npm run advice-review` writes the app's advice for every test
  build to `docs/advice-review/<date>.md` for the owner to grade (✓ / ✗ with a reason);
  `/advice-review` (`.claude/skills/advice-review/SKILL.md`) turns bad grades into fixes with tests, and `-- --check` fails while
  advice graded bad is still given. See `docs/advice-review/README.md`.
- Tests never call the network; poe.ninja / trade / PoB responses and log
  lines come from made-up fixtures in `src/core/__fixtures__/`.
- Never commit account tokens, POESESSID, OAuth secrets, or a real `Client.txt`.
- `src/conventions.test.ts` checks the league-name, pure-`src/core` and `Client.txt`
  rules; `src/test-setup.ts` makes any un-stubbed `fetch` in a test fail. When a rule
  changes, change it here and in that test together. When a session breaks a rule a
  test could catch, prefer adding the test over adding more prose here.
- Don't trust memory for league mechanics: research the current league when a
  session needs it.

## Working agreement

- One session = one row of design doc §7. Commit and push at each milestone.
- The user is on the Claude Pro plan. Keep sessions focused: read only the
  needed design-doc section; don't run Windows builds locally (this Linux
  environment can't), let GitHub Actions do it.
- At the end of a session, update `docs/progress.md` (checklist + usage row;
  the user supplies the usage percentages).
- Session loop: start every session with `sh .claude/hooks/session-start.sh` (Claude Code
  runs it automatically): the next row and `docs/learnings.md`. End each session with
  `/wrap-session` (`.claude/skills/wrap-session/SKILL.md`: progress, learnings, setup
  proposals). The owner runs `/weekly-retro` (`.claude/skills/weekly-retro/SKILL.md`) once a
  week; retros go in `docs/retros.md`.
