# Progress

## Sessions (design doc §7)

- [x] 0. Planning + foundations: design doc, Tauri app, CI Windows installer,
      PoB code reader. *Done when* you install the app and it shows your
      build's class and level. (Built 2026-10-10 as v0.1.0; tick once installed
      from the CI artifact and a real PoB code reads correctly.)
- [x] 1. PoB engine (headless PoB inside the app) + saved builds.
      (Built 2026-10-10 as v0.2.0; tick once the installed app shows your
      build's stats matching PoB.)
- [x] 2. Build health check + try an item.
      (Built 2026-10-10 as v0.3.0; tick once the warnings on your build make
      sense and trying an item from the game works.)
- [x] 3. Honest DPS and boss check; support gem and pantheon ranking.
      (Built 2026-10-10 as v0.4.0; flask ranking moved to session 5 with
      item upgrades. Tick once the analysis on your build makes sense.)
- [x] 4. Passive advisor.
      (Built 2026-10-10 as v0.5.0; tick once the top 10 on your build are
      passives you'd take.)
- [x] 5. Item upgrade advisor; Bossing goal; priced support gems; flasks.
      (Built 2026-10-10 as v0.6.0; tick once the top buys on your build
      make sense and the poe.ninja prices load in the installed app.)
- [x] 6. Item check from the game clipboard; max-hit drawback check.
      (Built 2026-10-12 as v0.7.0; tick once copying an item in game shows
      the verdict in the pop-out and the max-hit flags make sense.)
- [x] 7a. Compare to a target build / guide (incl. guide stages); build links;
      the gap explained piece by piece.
      (Built 2026-11-02 as v0.8.0; tick once comparing to a guide or a
      ladder character gives a list you'd follow.)
- [x] 7c. Build audit: charges, conditions, stances; flask set planner; PoB
      limits flagged. (Split from 7 on 2026-11-02: too big for one session.)
      (Built 2026-11-02 as v0.9.0; tick once the audit of your build says
      things you agree with.)
- [x] 7d. Minion builds: rank spectre/golem builds by their minions' DPS.
      (Built 2026-11-02 as v0.11.0; tick once a spectre build of yours,
      spectres chosen in PoB, shows their DPS and advice for it.)
- [x] 7b. Meta comparison with poe.ninja.
      (Built 2026-11-02 as v0.10.0; tick once the ladder loads in the
      installed app and the list matches what you see on poe.ninja.)
- [x] 8. Run tracker (game log), with a run overlay and leveling speed.
      (Built 2026-11-03 as v0.12.0; tick once a real play session shows
      sensible maps per hour and deaths, in the panel and the overlay.)
- [x] 9. Earnings: stash snapshots with the owner's session cookie, income
      per hour and per map. (Built 2026-11-03 as v0.13.0; tick once your
      stash's value and income look right in the installed app. The farming
      advice part of §3.5 is still to do.)
- [ ] 10. League mechanics, retargeted to 3.30 (design doc §3.13): the
      Wickerman (built 2026-11-07 as v0.14.0; check once 3.30 is out:
      copy a real body part and see the app read it), then Fates (built
      2026-11-18 as v0.16.0: tick once the verdicts match what bosses do to
      you in game), then mercenaries (built 2026-11-18 as v0.17.0: tick once
      the mercenary panel's Flame Link numbers look right on your Luminary).
- [x] 11. Path of Building 3.30 (v2.68.1), build tiers and the main skill
      (design doc §3.14): tier picker, progression table, compare by tier,
      main skill picker, Full DPS, Righteous Fire margin and mana check.
      (Built 2026-11-18 as v0.15.0; test build
      `docs/test-builds/goratha-fireball-radiation-rf.txt`.)
- [x] Patch impact (design doc §3.10, from the "later" row). (Built
      2026-11-18 as v0.18.0; check once: install, open the app and use
      "Recalculate all" once; builds saved before v0.18.0 count as calculated
      by an earlier Path of Building. Released 2026-11-28.)
- [x] 12. Endgame readiness check (design doc §3.15): a verdict per
      content (T16, T16.5, T17, pinnacle, uber) from boss DPS, mapping
      damage per cast (DPS × debuff duration), max hits and the Righteous
      Fire margin; thresholds per league as data; map check
      from a copied map. (Built 2026-11-28 as v0.19.0; check once: paste a
      real copied map from the game and see that its mods are read.)
- [x] 13. Dead passives and respec plan (design doc §3.1) and dead supports
      (§3.9): allocated points and support gems that change nothing, why,
      and what to use instead; cross-skill effects PoB doesn't count
      (Shade of Solaris from another skill's crit, Combustion's −fire
      resistance; §3.9); mana reservation check for every skill (§3.14
      item 8) (Built 2026-11-29 as v0.20.0, "Build cleanup" panel;
      check once on your build in the app.)
- [x] 14. Atlas tree advisor (design doc §3.16): 3.30 Atlas plans by goal
      and stage as sourced data, matched to the build, measured with the
      run tracker. (First version built 2026-12-02 as v0.21.0: plans and
      build fit from GGG's 3.30.0c Atlas data; reading your own Atlas tree,
      masteries, challenges and run tracker measurement are still to do.)

## Session notes

- **Screens (§3.19, built 2026-12-25 as v0.23.0):** not a session row; owner's
  request after the UX review. The build page is now Overview, Improve, Item
  check, Endgame (PoE1) and Play, and `App.tsx` is split up (`BuildView`,
  `Overview`, `Passives`, `DeepAnalysis`). The smallest window no longer cuts
  the page off. Checked in the browser preview with a PoE1 and a PoE2 test
  build. Check once in the installed app: the log is still followed after
  switching builds.

- **"What should I do next?" (§3.20, built 2026-12-25, part of v0.23.0):** not a
  session row; owner's request. Ranked with the engine's real results for Goratha,
  the poison Reliquarian, the Luminary and the Null Trap build; that showed a build
  without damage being told to respec its damage passives, now fixed. Item prices
  were made up there (the cloud can't reach poe.ninja). Check in the installed app:
  the item prices load, and whether the order feels right.

- **PoE2 earnings (§3.5, built 2026-12-25, part of v0.23.0):** not a session
  row; owner's request. PoE2's stash can't be read, so the player copies
  currency stacks in game. Checked with made-up data and the browser preview.
  Check in the installed app: copied PoE2 currency is counted and gets a price.

- **Review bug fixes (2026-12-25, v0.21.1):** ten bugs from a code and UX review,
  each with a test. Numbers: the uber row in "Honest DPS" now clears the
  assumptions like the Bossing goal (Reliquarian 1.67M → 881k, Goratha 32.0k →
  27.9k); Recalculate no longer stores another tier's stats as the build's
  (stats already overwritten are right again after one more Recalculate);
  earnings leave out hours away and count maps only against their own play
  session; GGG's rate limit is counted down as its windows pass; a build whose
  main skill deals no damage gets advice by effective HP under every goal, and
  readiness says it can't judge the damage. State: a deleted build's tier and
  Wickerman parts don't pass to the next build; the item check keeps its text
  and checks again on a tier change, and clears the old answer on an error;
  the pop-out uses the main window's league; a tier PoB can't calculate shows
  the error with "Try again"; "Save new version" keeps a code it couldn't save.
  React components now have tests (`src/ui/*.test.tsx`, jsdom).

- **0:** Stack and CI copied from Dancing Cabbage (same versions). The
  installer is the CI run's `poecheetah-windows-<sha>` artifact (unsigned:
  SmartScreen warns). The Rust shell is only checked in CI: this Linux
  environment has no WebKitGTK. PoB codes are decoded in TypeScript
  (`src/core/buildCode.ts`, `DecompressionStream("deflate")`), so the Lua
  engine can be handed XML.
- **Reference build for sessions 1–2** (the user's character; its code is
  now in `docs/test-builds/reliquarian-poison-95.txt`): level 95 Scion / Reliquarian, PoB tree 3_29,
  main skill Poisonous Concoction of Bouncing (body armour group). PoB's own
  numbers to match: Combined DPS 5,358,662 (hit 345,272 + poison), Total EHP
  56,898, life 2,959, armour 2,685, evasion 1,453, block 47%, suppression 100%,
  phys max hit 31,591. Cold/lightning resist show −50% (two Betrayal's Sting).
  Damage shifted to fire (90% res): cold 50% and lightning 54% (Reliquarian
  Dawnbreaker display 25/25, Dawnbreaker shield 11/15, Watcher's Eye 14/14 with
  Purity of Fire); physical 91% (+ Cloak of Flame 40%, a jewel 6%). Yet PoB
  shows cold max hit = fire max hit (47,845) and lightning 45,998: unexplained
  by the shifts alone. Check PoB's breakdown for these once the engine runs.

- **1:** Engine = `src-tauri/pob-engine` (LuaJIT via mlua, PoB's
  HeadlessWrapper, real zlib; see design doc §5.1). Run
  `scripts/fetch-pob.sh` once before `cargo test` or `npm run tauri dev`
  (CI does it, cached). `cargo run --release --example stats -- build.xml` in
  `src-tauri/pob-engine` prints a build's stats. Matches the reference build
  exactly. Saved builds: SQLite (`src/data/builds.ts`, migration 0001), each
  pasted code is a version; the UI shows changes since the previous version.
  Browser preview uses an in-memory store and sample numbers. This Linux
  environment can compile the Tauri shell after
  `apt-get install libwebkit2gtk-4.1-dev librsvg2-dev`.
  Not done yet: why cold max hit = fire max hit on the reference build
  (inspect with the engine in session 2).

- **2:** Health check = `src/core/health.ts` (rules + `THRESHOLDS`, tested
  on numbers shaped like the reference build). Versions now store PoB's full
  numeric output (≈650 stats), not just the headline ones; builds saved by
  v0.2.0 need "Recalculate" for the health check. Try an item = engine
  `tryItem` (PoB's own item-compare calculator, `GetMiscCalculator` with
  `repSlotName`/`repItem`), every valid slot of the active weapon set, jewel
  sockets included. Limitation: timeless/cluster jewels that change the tree
  aren't re-planned (PoB's tooltip does that with private helpers). Dev tool:
  `cargo run --release --example stats -- build.xml --item item.txt`.
  On the reference build the check found: weak to chaos hits, 88% hit
  chance, intelligence 91/98, small pool; cold/lightning "covered".

- **3:** Engine `analyse` (Lua, `engine.lua`): changes config inputs or the
  weakest support gem, recalculates (`configTab:BuildModList`, `buildFlag`,
  `OnFrame`), restores the build exactly. "Conservative" clears the options
  in PoB's "When In Combat" and "For Effective DPS" sections that the player
  changed (not list modes, not PoB's own defaults); boss = `enemyIsBoss`
  "Uber" (PoB's default is Pinnacle); pantheon ranked by effective HP;
  supports: each current one's worth, then every compatible support
  replacing the least valuable (level 20, quality 0). ~30 s on the reference
  build. Reference results: 5.36M → 2.82M without assumptions (−47%), 1.63M
  vs uber; Awakened Deadly Ailments for GMP +5.9%; Lunaris already best.
  Also v0.3.1: app renamed "POE Cheetah" (IDs unchanged); a capped-resist
  weakest damage type is a note, uncapped or negative stays a warning.

- **4:** Engine `passives` (Lua): every unallocated node next to the tree,
  notables/keystones up to 4 points away (path included, PoB's `node.path`),
  each free effect of reachable masteries, ascendancy notables within the free
  ascendancy points, and other effects for allocated masteries (free swaps).
  Calculated with PoB's misc calculator (`addNodes`/`removeNodes`), the build
  untouched. Ranking in `src/core/passives.ts` (goal switch, drawbacks,
  one entry per mastery). Points available assume every quest done
  (level − 1 + 23 + PoB's extra points). Test fixture
  `elementalist-tree.xml` is made up (116 points around the Witch start).
  ~2 s on both test builds (`docs/test-builds/`, added this session):
  Reliquarian 220 candidates + 43 mastery swaps; the Luminary's main skill
  (Flame Link) deals no damage, so the app ranks by defence and says why.
  Identical choices (same stats elsewhere, same swap on two masteries)
  show once with a count. To check on the Reliquarian: "+12% DoT multi for
  poison on Bleeding Enemies" (+6.4%) counts because the build's own PoB
  config ticks "Is the enemy Bleeding?" (the owner says it shouldn't). The
  passive advisor and gem ranking use the config as set; a switch to drop
  situational assumptions there (session 3's code) is a candidate v0.5.1.
  Support ranking suggested Awakened gems that no longer drop: see §3.2.
  Dev tool: `cargo run --release --example stats -- build.xml --passives`.
  Not done: minion DPS (Combined DPS only, like session 3), the small tree
  view with the path drawn, cluster jewel notables not yet socketed.

- **5:** Calculation modes in the engine (`inMode` in `engine.lua`):
  `configured`, `conservative` (session 3's assumption clearing) and `boss`
  (cleared + `enemyIsBoss = "Uber"`); passives, support ranking and item
  upgrades take one. Goals now Damage / Defence / Balanced / Bossing
  (`src/core/goals.ts`); Bossing = boss mode, DPS and EHP averaged, no
  drawbacks. "Count my situational assumptions" is off by default, so the
  Reliquarian's "+12% DoT multi for poison on Bleeding Enemies" no longer
  ranks (it did at +6.4%). Item upgrades: engine `upgrades` tries each named
  unique (PoB's unique DB by title) in every active slot; ~36 s on the
  Reliquarian (2,484 trials, every unique PoB knows), ~48 s on the Luminary.
  Flask mods: each prefix/suffix alone on the same base, against the base
  without mods. Rares: engine `rareSearch` runs PoB's `TradeQueryGenerator`
  (~3 s per slot) and the app opens the trade site with the weighted query.
  Market data: Rust `market_get` (allowlist: poe.ninja API, trade site's
  `api/trade/data/`), cached 30 min; league from the trade site's league
  list. Gem prices: uncorrupted at the calculated level, else level 1 ("level
  it"); no listing → left out as not sold (catches Awakened GMP). PoB gem
  names lack " Support"; prices and trade links add it.
  Checked against live poe.ninja (Allflame, once the environment allowed
  it): its API moved to `https://poe.ninja/poe1/api/` (old `/api/data/`
  answers "not found"); fields as expected. Leagues now come from poe.ninja's
  `data/index-state`: the trade site's league list answers 403 without a
  login. Foulborn uniques (556 listings) aren't in PoB's list and are skipped.
  Only Awakened Empower/Enhance/Enlighten are listed, so the rule catches the
  rest (Reliquarian: Awakened Deadly Ailments, GMP, Vicious Projectiles left
  out; Cruelty +3% for ~37c suggested). Best buys keep two per kind of slot
  and drop anything losing > 30% DPS or EHP (any main-hand weapon kills
  Poisonous Concoction: DPS −100%).
  On the Reliquarian (bossing) only flask uniques pass without drawbacks
  (most items lower max fire res or EHP > 5%); Damage shows Qotra's
  Regulator +27% DPS, The Covenant +33% (−66% EHP). Path of Building values
  life flasks' mods at nothing and counts flasks as always up; the UI says so.
  Not done: sampling rare prices from the trade API; a combined best
  prefix + suffix calculation (summed from each alone).

- **6:** Max-hit drawback: `drawbacks()` (`src/core/passives.ts`) adds any
  of the five max hits falling by more than 5% ("Physical max hit 32k →
  23k"), so passives, item upgrades and the item check leave them out for
  Balanced/Bossing and flag them for Damage/Defence. Item check:
  `src/core/itemCheck.ts` (item text header, what counts as equipment,
  verdict per goal) and `src/ui/ItemCheck.tsx` (panel, clipboard watch,
  pop-out window `item-check`, `index.html#item-check`). Engine `tryItem`
  takes a mode and returns PoB's level requirement (PoB trusts the copied
  "Level:" only for items without sockets; else the base's). Clipboard via
  `tauri-plugin-clipboard-manager`, read only (`clipboard-manager:allow-read-text`).
  Goal and the assumptions switch are now saved, so the pop-out uses them.
  PoB reads the game's advanced copy (Ctrl+Alt+C, `{ Prefix Modifier … }`
  lines) too. Checked on the Reliquarian with made-up copies of real
  uniques: Kintsugi (config as set) DPS −15%, EHP −29%, physical max hit
  32k → 11k (the prediction test's roll gave +32% EHP; same conversion
  loss); bossing: EHP +11% but physical max hit 25k → 16k → "Not for
  Bossing". Replica Mistwall: EHP −19%, cold/lightning max hit 48k → 21k.
  A rare ring (advanced copy) +125 life but DPS −24% (loses Betrayal's
  Sting): upgrade only for Defence, with the cost shown. Luminary: judged by
  effective HP (no damage), the same ring −8%. Not checked here: the
  Windows clipboard and the pop-out window itself (no Windows in this
  environment; the shell compiles on Linux).
  Dev tool: `cargo run --release --example stats -- build.xml --item item.txt --mode boss [--json out.json]`.

- **7a:** Engine `compare` (my build and a target, each gear slot's item
  swapped both ways, config diff; ~10 s on two real Reliquarians) and
  `calculate` (one build in a mode, optionally another skill part); TS in
  `src/core/compare.ts` (stages, mixed builds, plan, damage factors, fight
  verdict) and `src/core/buildLink.ts`; UI `src/ui/Compare.tsx`. Rust:
  `pob_compare`, `pob_calculate_mode`, `build_link_get` (pobb.in and
  pastebin raw pages only; poe.ninja via `market_get`). Fixed on the way: a
  missing skill part reached Lua as JSON null (a truthy light userdata),
  which crashed PoB's skill part code or left a stale result. Mixed builds
  drop granted skill groups (`source="Tree:…"`/items), else PoB's main
  group index shifts (their tree made "Summon Spectral Tiger" the main skill).
  Checked against live poe.ninja: the ladder search takes
  `&skills=Poisonous+Concoction+of+Bouncing` (20 PCOC Reliquarians of
  2,890). The owner's Reliquarian against the 4th (4.82M configured,
  poe.ninja's number): without assumptions theirs is 2.49M vs 2.82M, +25%
  effective HP; uber boss 746k vs 856k DPS, weakest max hit 25k vs 23k chaos
  ("yours kills faster, theirs survives 11% bigger hits"). Their Cloak of
  Flame is −15% in the owner's build (the owner's in theirs +19%); their
  gems −40%, all their gear −46%; Asenath's Gentle Touch +3% DPS but every
  max hit down (Damage only); for Balanced only Phoenix Goad (+7% EHP), with
  "yours gives: Aspect of Arakaali" shown (PoB values it at 0%). Factors:
  curse limit ×2, damage per poison ×0.61, speed ×1.3. Not checked here:
  pobb.in and pastebin (not reachable from this environment) and the panel
  in the installed app. Dev tool: `stats -- mine.xml --compare target.xml
  --mode conservative --json out.json` and `--calc --mode boss`.

- **7c:** Engine `audit` (config toggles for charges, buffs, Killed
  Recently and the stance; each flask off via PoB's `toggleFlask`; 16 plain
  utility bases in every active flask slot; PoB's `BuildDisplayStats`
  warnings, only where its `condFunc` holds, else every stat warns; the
  build's item, passive and gem text) ~7 s on the Reliquarian. Judging in
  `src/core/audit.ts`, UI `src/ui/Audit.tsx`. On the Reliquarian: frenzy
  charges off and nothing grants them (on would be +19%, the figure the
  design doc noted); Sand Stance, Blood Stance would cost 20% effective HP
  and every max hit (Flesh and Stone sets it anyway); the three life flasks
  kept for PCOC's charges; the Silver Flask gives +12% DPS and carries the
  curse-effect suffix; Progenesis is kept (the owner's pick: PoB reads its
  "life loss over 4 seconds" but it isn't in effective HP or max hits, so
  uniques are never offered as the slot to spare), so no slot is free; blind
  spots: "deal damage faster" on the tree, Watcher's Eye and Rapture Shard,
  Pain Spur's Aspect of Arakaali, life flask charges, flask uptime. Its one
  PoB warning is the Intelligence requirement (no DoT cap: 5M). Luminary:
  power charges on from Assassin's Mark; judged by effective HP.
  Owner's feedback, same day: Progenesis is kept on purpose (uniques are no
  longer offered as the slot to spare); "Rage grants frenzy charges": PoB's
  data has Rage as a melee support granting rage, and Blood Rage as the
  frenzy-on-kill skill (already a source, marked on kill); the updated build
  (`docs/test-builds/reliquarian-poison-95-update.txt`) has neither, and no
  other frenzy source. On it the stance is unset, which PoB treats as Blood
  Stance (the audit showed "nil" before the fix): Sand Stance would give
  +25% effective HP and physical max hit 25.6k → 31.6k for 0% DPS, and
  Blood Stance is flagged (94% of the damage is poison).
  Dev tool: `stats -- build.xml --audit --json out.json`.

- **7b:** `src/core/ladder.ts` (protobuf reader, NDIC dictionaries,
  popularity, gaps, ranking), `src/ui/Meta.tsx`; Rust `market_get_bytes`
  (same poe.ninja allowlist, binary); engine `passives` now lists the
  allocated keystones, notables and ascendancy nodes (`allocated`). Live on
  2026-11-02 (Allflame): 20 PCOC Reliquarians. For the owner's updated
  build, without assumptions: Unnatural Instinct +5% DPS but −11% effective
  HP (Damage only); Ralakesh's Impatience +2.4% DPS, −35% effective HP;
  Asenath's Gentle Touch (45%) and Snakebite (25%) −1.5% DPS and every max
  hit down; Olesya's Delight −12% DPS; The Writhing Jar 0% (worms not
  modelled, said so); for Balanced nothing popular gains. Popular passives
  the owner lacks (Arakaali's Fang 90%, Magebane 55%, Polaric Devastation
  35%…) are all more than 4 points away; Vicious Projectiles (20%) and
  Whispers of Doom (20%) shown by popularity. The item dictionary's hash
  changed between two searches the same day: the app reads the hashes from
  each search. Not checked: the panel in the installed app.

- **7d:** Engine `withMinions` (in `numericStats` and `pick`, so every
  result) and `minionMissing`; health check "No minion for Path of Building
  to calculate"; the build view says when DPS is the minions'. On a level
  100 spectre Necromancer from the Allflame ladder: poe.ninja's export has
  no `skillMinion` and no `<Spectre>` list, so PoB has no minion (DPS 0, now
  flagged); with a spectre chosen by hand (Metadata/Monsters/Axis/AxisCaster,
  arbitrary) PoB gives 7.0k per spectre × 14 = 98.4k, and the passive
  advisor ranks minion nodes. Engine tests: Summon Raging Spirit on the test
  witch (DPS = per minion × count), Raise Spectre with none chosen
  (MinionMissing). The owner's builds are unchanged (PCOC deals its own
  damage; the Luminary's Flame Link isn't a minion skill).

- **8:** Rust `log_read`/`log_candidates` (tested on a temp file: whole
  lines, offsets, tail, a replaced file, other files refused);
  `src/core/gamelog.ts` with a made-up `client-log.txt` fixture; UI
  `src/ui/Runs.tsx` (panel and `#run-overlay` window), `src/ui/runTracker.ts`
  (reads the last 8 MB, then follows every 2 s; both the panel and the
  overlay read the file themselves). Line formats: "You have entered",
  "has been slain", "is now level" and whispers match the open-source
  poe-log-monitor's patterns; the "Generating level … area … with seed"
  line (area ids and seeds) isn't in that parser; the owner's Client.txt
  has it (2026-11-03: `[DEBUG Client N] Generating level 83 area
  "MapWorldsPark" with seed N`), so maps are told apart by id and seed. The
  name-only fallback (a Delve node entered from its hub would look like a
  map) is only for logs without those lines. Fixed in the preview: following live
  after a long break stretched the old session to now (the overlay showed a
  36-hour map): a session now ends after 30 minutes without log lines.
  Overlay window: frameless, transparent, always on top, no taskbar entry;
  permissions `core:window:allow-start-dragging`,
  `allow-set-ignore-cursor-events`, `allow-close` (the shell builds with them).

- **9:** GGG isn't registering OAuth apps (developer docs, 2026-11-03), so
  the owner chose their own POESESSID (design doc §4). Rust `account.rs`:
  `keyring` (Windows Credential Manager; a mock store on Linux, so CI
  compiles), `poe_session_set/clear/status` (the page can't read it back),
  `poe_account_get` for four `character-window` pages only, one request per
  2.1 s, GGG's `X-Rate-Limit-Ip` headers passed back (stash reads 30/min,
  90/30 min, 180/2 h; seen live 2026-11-03, logged out: the pages answer
  with the login page, which the app reads as "cookie expired").
  poe.ninja: stackables moved to `economy/exchange/current/overview`
  (`lines` id → `primaryValue` in chaos, joined to `items` id → name; Divine
  400.7c on 2026-11-03); its item pages answer 404 for cards, scarabs and
  the like now. `src/core/stash.ts` (prices, tab value, income, rate-limit
  budget), migration 0002 `stash_snapshots`, `src/data/snapshots.ts`,
  `src/ui/account.ts`, `src/ui/Earnings.tsx`. Not checked here: the live
  account pages with a real cookie (only the owner can), the panel in the
  installed app. A new league starts around 2026-11-13: league names come
  from poe.ninja, prices will be thin at first, PoB needs its update (bump
  `pob-version.txt`), and session 10 should follow that league.

- **10 (part 1, Wickerman):** 3.30 summary from the owner's Google Doc
  (keynote notes; text plus 24 of 46 screenshots; docs.google.com and
  lh7-rt.googleusercontent.com added to the cloud environment to read it),
  written up as design doc §3.13. Earnings now skip a poe.ninja page that
  fails (scarabs go in 3.30) and name it. Engine `modSets` (tested: life
  added, an invented line reported as not understood, the build unchanged
  afterwards), `LifeRegenRecovery` added to the swap stats; dev tool
  `stats -- build.xml --mods lines.txt` (blank line between sets). Results
  on the owner's build are in §3.13. Not checked: a real 3.30 body part's
  copied text (the reader follows the keynote tooltip's layout).

- **Research 2026-10-12 (not a session):** "a Luminary that clears The
  Feared for 70 div". Read poe.ninja's ladder (design doc §3.11 has the
  endpoints; decoders in `scripts/research/poe_ninja_builds.py`): 29,537
  Allflame Luminaries; mercenary Kineticist 32%, Manyshot 30%, Combatant 13%;
  Flame Link support with Animate Guardian is the norm. Four characters below
  level 96 through the engine (configured → uber DPS, EHP, lowest max hit):
  Lightning Tendrils of Eccentricity 265M → 80M, 73k, 8k phys;
  Facebreaker Doryani's Touch 36M → 11M, 175k, 7k phys; Eccentricity 44M →
  13M, 27k, 10k phys; Kineticist aurabot 0 (merc not in PoB), 4.7M, 67k phys.
  Reliquarian for comparison: 5.4M → 1.6M, 57k, 23k chaos. Ideas: §3.12.

- **11:** Path of Building v2.68.1 (3.30): it uses compound assignments
  (`x += 1`) that the stock LuaJIT can't read, so `scripts/fetch-pob.sh`
  rewrites them (three lines) and fails if any are left; objects are now
  created as `new("Item"):Item(text)`; the trade query comes back as a table
  (wrapped with its sort as before). Only the current tree is downloaded, so a
  build saved on an older tree loads on 3.30's (PoB's "Convert"). The owner's
  Reliquarian showed why the main skill must be pinned: PoB 2.68 grants Aspect
  of Arakaali from its boots and the tree-granted group changed, so the saved
  main group pointed at Aspect (0 DPS); `applyChoice` pins granted groups
  before every calculation. Tiers, main skill picker, Full DPS, Righteous
  Fire margin and mana check as in design doc §3.14; on Goratha's Red Maps
  (3.30 tree): Fire Trap 1.22M, Full DPS 1.62M, Righteous Fire +1,263 life/s
  net, "of Smothering" leaves +227, "of Exposure" +707. CI now tests pull
  requests only and builds the installer only for releases (manual run on
  main) and tags, to save Actions minutes and storage.
- **10 part 2 (Fates):** the Fate list comes from Maxroll's Covens of Umbra
  farming guide (the other guide sites are outside this environment's network
  allowlist; PoB 2.68.1 has no Fate data). New engine call `trials`: shared
  config (a map or pinnacle boss) plus per-trial config, modifier lines and a
  raised enemy resistance. Fixed in v0.19.0: the raise started from the
  enemy's total resistance, which already includes the build's curses and
  exposure, so PoB applied those twice; it now starts from the config value
  or the boss preset's placeholder (`configNumber`). Doomsayer on the Fireball
  of Radiation builds: −16% / −34% before, −58% / −67% after. PoB applies
  Withered on the player only with "CanBeWithered", so Conjurer is
  calculated as 90% increased chaos damage taken (15 stacks). On the owner's
  builds and Goratha's: Conductivity, Flammability and Scorch change nothing
  with overcapped resistances; Gravewalker halves effective HP (Goratha's
  Righteous Fire then burns faster than it regenerates); Doomsayer −30% DPS on
  Fire Trap.
- **10 part 3 (mercenaries):** PoB 2.68.1 still has no mercenary actor. New
  engine call `mercenary` reads each Link skill's buff from PoB's own buff
  list (`activeSkill.buffList`, type "Link": modifier values, PercentStat
  Life parts, LinkEffect/BuffEffect sums), life, light radius and the lines
  about a mercenary. Golden Glory's tree text spans two lines in
  `node.sd`; the share is read from "at 50% of their value". On the owner's
  Luminary: Flame Link level 25 (21 + 4 from gear), 345–517 base plus 3% of
  14,885 life, +15% buff effect, +257% light radius: 1,927–2,346 fire damage
  to the mercenary's hits (about 4,052–4,692 with 3.29's rules).
- **Patch impact:** the engine returns `pobVersion` (read once from
  `../VERSION`, written by `fetch-pob.sh`); the shell's `pob_version` reads
  the same file without starting PoB. `setStats` keeps the old stats as
  `previous` when another release recalculates them (and keeps the first
  `previous` across repeated recalculations with the same release).
  Measured 2.67.2 → 2.68.1 with both PoB downloads on the test builds (main
  group pinned): Reliquarian DPS 5.36M → 5.52M, chaos max hit 18,358 → 9,662
  with chaos resistance capped (cause not found yet); Luminary effective HP
  366,940 → 412,356, physical max hit 14,339 → 16,038; Goratha's unchanged.
- **14 (Atlas plan):** GGG's Atlas export is a public GitHub repository
  (cloned through the session's git proxy; regenerate the data with
  `python3 -I scripts/gen-atlas.py <atlastree-export> <version>`). The
  start node has no name and is free; plans that skipped it came out
  empty. 3.30 Atlas strategy guides are mostly from currency sellers;
  Maxroll's progression order is the only sourced plan, the farming plan's
  content choice is Cheetah's own and says so.
- **13 (build cleanup):** engine `cleanup` runs with the build's own PoB
  settings: in conservative mode, charges and buffs the build really has
  (endurance charges, Lifetap's buff) are off and their passives and gems
  looked dead. Passive removal uses PoB's `node.depends` with the misc
  calculator; supports are measured on every skill of their group (speed,
  projectiles, area, duration and costs, not only damage), else Lifetap,
  Greater Multiple Projectiles and Faster Attacks looked dead. The panel's
  React key had to be unique (it clashed with Compare's and rendered four
  times). Also in this version: real 3.30 body part copies read (slot from
  PoB's 164 body part bases, advanced copies cleaned); poe.ninja's ladder
  is no longer readable by other apps (data behind its own login since
  3.30; its docs reportedly say not for third-party use), so the meta
  comparison says so.
- **12 (endgame readiness):** engine `readiness` uses PoB's own boss skill
  presets (`Data/BossSkills.lua`) and map mods (`Data/ModMap.lua`). Two
  PoB quirks: the boss and map-tier dropdowns are read from their controls
  (`varControls[...].selIndex`), not the config input, so the engine sets
  both; and PoB's default enemy is already "Guardian/Pinnacle", so maps run
  with "not a boss". Found on the way: the app's "boss" mode is PoB's Uber
  preset, so earlier "boss DPS" figures were uber DPS. About 7 s a check.
  The margin counts the main skill's life cost while casting nonstop
  (Lifetap: 255–313 life/s on the test builds), which turned T16 from ready
  to risky for all three ("of Smothering" goes negative while casting).
  Test builds: Goratha's live build T16 risky, juiced risky, pinnacle slow,
  uber not ready; a made-up copied T16 map with "of Smothering", "of
  Exposure", elemental reflect and Elemental Weakness says skip for all
  three Righteous Fire builds.

- **Map search text (§3.17, built 2026-12-25, held until PoE2 support is
  in):** not a session row; from the ExileMCP review. On the test builds (as the
  app calculates them): Goratha's build avoids 8 mods in 42 characters
  (`"!ster ch|with el|o all m|annot r|less re"`), the poison Reliquarian 8
  (among them "chance to avoid Poison", −46% DPS), the
  Luminary 1. Not checked: the text in the game itself.

- **PoE2 support (§3.18, built 2026-12-25 as v0.22.0):** not a session row; owner's
  request. The owner's Null Trap export and a made-up Stormweaver run through
  every panel shown for PoE2. Also fixed: Chaos Inoculation builds were warned
  about chaos resistance. Check once in the installed app: PoE2 prices load, a
  trade link opens the right search, and the run tracker sees PoE2 areas.

- **Budget upgrade sets (§3.21, built 2026-12-25 as v0.24.0):** not a session row;
  owner's request. Checked on the test builds with made-up prices (the cloud can't reach
  poe.ninja), so the gains below say the search works, not what to buy: Reliquarian at
  1,000c +134% for Balanced against +28% for the best single item; the PoE2 Null Trap
  build at 100 ex +56% for Damage against +20%. Check once in the installed app: real prices, and that the search
  takes under a minute.

- **Live tracking in PoE2's story (§3.4, built 2026-12-26 as v0.24.1):** not a session
  row; the owner's report. Check once in the installed app: in PoE2's campaign, the
  overlay names the area you're in, its act and your deaths within a few seconds.

- **PoE2's in-game Build Planner and patch changes (§3.22, built 2026-12-28 as v0.25.0):**
  not a session row; owner's request. Check once in the installed app: "Show these in
  PoE2" saves the file, PoE2 lists it, and the picks are highlighted with their notes.

## Usage log (claude.ai → Settings → Usage)

| Date | Session | Window before → after | Weekly before → after | Notes |
|---|---|---|---|---|
| 2026-10-10 | 0. Planning + foundations | ? → 31% | ~0% → 5% | Started in a Dancing Cabbage session; repo attached mid-session |
| 2026-10-10 | 1–2. PoB engine + saved builds; health check + try an item | 31% → 89% | 5% → 14% | Same conversation as session 0, so not separable; another session ran at the same time, so these overstate the cost |
| 2026-10-10 | 3. Honest DPS, boss check, gem + pantheon ranking (+ v0.3.1 rename) | 3% → 9% | 17% → 18% | New 5-hour window, still the same long conversation |
| 2026-10-10 | 4. Passive advisor | ? → 32% | 18% → 21% | New conversation; includes checking the two test builds |
| 2026-10-10 | 5. Item upgrade advisor, Bossing goal, gem prices, flasks | ? → 74% | 21% → 27% | New conversation; includes checking against live poe.ninja once the environment allowed it |
| 2026-10-12 | 6. Item check from the clipboard, max-hit drawback | ? → 40% | ? → 21% | Read 2026-11-02 after the follow-ups (CI artifact cleanup and re-run, roadmap question), weeks later, so it doesn't isolate session 6; also the "before" of session 7a |
| 2026-11-02 | 7a. Compare to a build or guide, build links | 40% → 84% | 21% → 27% | Same conversation as session 6's follow-ups; includes the roadmap split and checking against live poe.ninja ladder characters |
| 2026-11-02 | 7c, 7b, 7d. Build audit; meta comparison; minion builds | 84% → (reset) → 66% | 27% → 39% | Same conversation, three sessions back to back; the 5-hour window reset in between, so only the weekly figure covers all three; includes the owner's feedback round on 7c and live poe.ninja checks |
| 2026-11-03 – 11-07 | 8, 9, 10 (part 1). Run tracker and overlay; earnings; 3.30 prep and the Wickerman | not recorded | not recorded | Same long conversation; the owner didn't log these |
| 2026-11-18 | 11. PoB 3.30 (v2.68.1), build tiers, main skill, Righteous Fire and mana checks | ? → 69% | ? → 29% | Same conversation, after a weekly reset; includes the 3.30 patch-note and build research, the GitHub storage investigation, and the release |
| 2026-11-18 – 11-28 | 10 (parts 2, 3), patch impact; roadmap rows 12–13 | ? → 69% | (weekly reset) → 13% | Same conversation; Fates (v0.16.0), mercenaries (v0.17.0), patch impact (v0.18.0, released 2026-11-28); includes comparing three Fireball of Radiation builds with the engine (gem, passive and gear tests) that led to rows 12 and 13 |
| 2026-12-25 | PoE2 support (v0.22.0) | not recorded | not recorded | Owner's request, alongside the bug fixes (v0.21.1) and the map search text |
| 2026-12-25 | Budget upgrade sets (v0.24.0) | not recorded | not recorded | Owner's request |
| 2026-12-28 | PoE2 Build Planner file, patch changes (v0.25.0) | not recorded | not recorded | Owner's request |
