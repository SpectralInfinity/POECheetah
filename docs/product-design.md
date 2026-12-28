# POE Cheetah — Product Design

Status: draft · Owner: SpectralInfinity · Last updated: 2026-10-10

## 0. Decisions (2026-10-10)

| Question | Decision | Consequence |
|---|---|---|
| Platform | **Windows desktop app** | Tauri 2 (same stack as Dancing Cabbage). Needed anyway: reading the game log, the clipboard and running Path of Building locally all require a local app |
| Game | **Path of Exile 1 and 2** (PoE2 added 2026-12-25) | Each build says which game it is for; PoB Community calculates PoE1 builds and its PoE2 fork PoE2 builds (§3.18) |
| Calculation | **Use Path of Building, don't rewrite it** | PoB runs headless inside the app; league patches arrive as PoB updates, not app releases |
| Input | PoB codes and build links first (several builds saved, §3.0), GGG account login later | Works with no login and no GGG approval |
| Plain price checking | **Not built** | Awakened PoE Trade / Exiled Exchange 2 already do it well (§4) |
| Budget | Claude **Pro** plan | Small sessions, one row of §7 each; same rules as Dancing Cabbage §15 |

## 1. Problem

Players often don't know what to do next to improve a character: which
passives to take, which items to buy, what content to farm, how to make
currency, and how to use league mechanics (e.g. 3.29 mercenaries for
Luminary). Guides are generic; PoB shows numbers but only answers "what if"
for changes you think of yourself.

**Audience:** the owner and friends; players who use PoB but don't
min-max by hand.

## 2. Core idea: rank next steps by return per cost

Every question above is "of the things I could do next, which gives the most
for the least?". The app answers it by computation:

1. **Import** the build (PoB code).
2. **Simulate** each candidate change in headless PoB and record the change in
   the goal metric: damage (PoB "Full DPS"), defence (effective HP, resists,
   life/ES) or balanced.
3. **Price** the change: passive points, or chaos from market data.
4. **Rank** by gain per cost and explain it in plain words.

The numbers always come from PoB and market data. Claude (later, optional)
only explains them; it never invents them.

## 3. Features

### 3.0 Build library and inputs (added 2026-10-10)

- **Several builds saved**, each with a name (e.g. "Main – Reliquarian",
  "League starter"), shown in a list; one is active. Re-pasting a newer code
  for the same build updates it and keeps the old version, so you can see what
  changed since last time.
- **Accepted inputs:** a PoB code; a link that holds one (pobb.in, pastebin,
  poe.ninja character pages): the app fetches the code from the link; later,
  characters from your GGG account (§4).
- **Built in session 7a (2026-11-02):** the "Compare to a build or guide"
  panel. Paste a code or a link (pobb.in and pastebin raw pages; poe.ninja
  character pages through its character data). Guides with several trees,
  item sets or skill sets start at the tree whose node count is nearest
  yours (sets matched by name, else position), and each can be changed.
  The engine (`compare`) swaps every gear slot's item both ways and diffs
  the config; mixed builds (your build with their tree, gems, all gear or
  config, `hybrid()` in `src/core/compare.ts`) give each whole's worth.
  Jewels move with the gear; skill groups granted by the tree or items are
  dropped from mixed builds so PoB's main group stays the same. The list
  "do these first" ranks the swaps by the goal's gain, with drawbacks (max
  hits included), poe.ninja prices for uniques, and what the replaced item
  and theirs carry (curses, granted skills, socketed gem levels). Their
  config is shown apart ("their assumptions"). Also: PoB's damage factors
  side by side, the target calculated in your skill part when the main
  skill is the same, and a verdict against an uber pinnacle boss (DPS and
  weakest max hit). Not yet: coupled slots swapped together (all gear
  covers them), gem prices, Maxroll planner links (copy the code).
- **Compare to a target build** (e.g. a guide or a top poe.ninja character
  with the same skill): the app lists the differences (passives, items, gems,
  ascendancy) and orders them by gain per cost, so the answer is "do these
  three things first" rather than "copy everything". Uses the same engine as
  §3.1 and §3.2.
- **Build guides** (including Maxroll): paste the guide's PoB code or link.
  Guide PoBs often hold several trees and item sets in one code (league
  start, mid, end game); the app lets you pick which one to compare against.
  Links to guide sites are fetched only where the site exposes the code at a
  stable address and its terms allow it; otherwise copy the code. The app picks the stage closest to your
  character, then (1) orders the gap as above, and (2) runs the advisors on the
  guide build itself to find cheaper or stronger choices than the guide's,
  which matters most after a patch the guide hasn't caught up with. The app
  only reads PoB codes the user pastes; it doesn't scrape or copy guide sites.
- **poe.ninja builds:** what top characters with the same skill use (share of
  players per item, keystone, ascendancy), as extra candidates for §3.1–§3.2.

### 3.1 Passive advisor (built in session 4)

- Candidates: every unallocated node adjacent to the tree (1 point), plus
  notables and keystones within 2–4 points (path cost = points on the path).
  Masteries: try each mastery effect. Ascendancy points when available.
- Score = metric gain ÷ points. Show the top 10, with the path drawn on a
  small tree view later.
- Goal switch: Damage / Defence / Balanced. Balanced must never recommend
  something that drops resists below cap or life sharply.
- Built in session 4: engine `passives` uses PoB's own paths (`node.path`)
  and item-compare calculator (`addNodes`/`removeNodes`), as its tree tooltip
  does. Damage = Combined DPS, Defence = effective HP, Balanced = their average,
  minus anything that lowers a resist or costs over 5% life, EHP or DPS (shown
  as "Costs" under the other goals). Also lists free swaps for allocated
  masteries, and ascendancy notables within the free ascendancy points (ranked
  separately: they're a different kind of point).
- **Dead passives and respec (added 2026-11-28, owner's request)**: the
  advisor only ranks adding points, so it misses points that do nothing.
  1. For each allocated notable, keystone and small node that is a leaf
     (removing it disconnects nothing), remove it with PoB's `removeNodes`
     and record the boss DPS, **mapping damage per cast** (DPS × debuff
     duration, §3.15 item 2), EHP, life, max-hit, skill cost (life and
     mana) and mana unreserved / mana sustain change. Under 0.5% on all of
     them = **dead**. A node that only changes mapping damage per cast
     (duration for a non-stacking burn) is a **mapping choice**, not dead:
     show what it gives per cast against what the freed points would give
     for bosses, and let the player's goal decide. A notable that is the only one next to an allocated mastery
     also turns that mastery off: say so and count the mastery's change
     (e.g. Dreamer holds "12% increased Mana Reservation Efficiency"). Travel nodes that only lead to dead nodes are dead too
     (free the whole branch).
  2. Say why when it can be told from the build: mana cost nodes when
     the skills that use them cost life (Lifetap moves the base cost to life
     before cost modifiers, so mana cost efficiency no longer applies to
     them), as long as the skills still paid in mana stay sustainable; charge
     nodes when nothing in the build generates that charge (look for a
     generator, e.g. Enduring Composure, Enduring Cry, Aggressive Bastion,
     before calling the config's "off" the truth).
  3. Keep nodes that meet an attribute or other requirement: dropping
     them would leave gear or gems unusable (check `Req*` against the
     attribute after removal), and say so ("keeps dexterity at 101").
  4. **Respec plan**: spend the freed points on the advisor's best
     candidates for the chosen goal (Damage / Defence / Balanced), with the
     total change before → after and the regret points to refund.
  Test build (2026-11-28): a level 91 Fireball of Radiation Reliquarian
  where Dreamer, Dynamo and Endurance each cost 0 DPS, 0 EHP and 0 life
  cost (Lifetap on the damage skills, no endurance charge generator).
  Potency of Will's cluster (with two Skill Duration nodes and the Duration
  mastery) is a mapping choice: 0 boss DPS, but the burn lasts 1.88 s
  instead of 1.25 s (+50% damage per cast on Goratha's build, corrected
  2026-11-29). Dropping Dreamer and Dynamo also turns off their mana
  masteries: mana unreserved 190 → 81 for Flammability, Flame Dash and
  Shield Charge, which still cost mana; Expertise is kept
  for the dexterity requirement, and the points buy Acrimony (+7.5% DPS)
  and the shield block cluster (Arcane Sanctuary, Sanctuary, Safeguard:
  EHP +17%). The same session found its Fireball links were worth +57%
  boss DPS (Greater Multiple Projectiles and Efficacy → Controlled
  Destruction and Swift Affliction); check that support gem
  ranking (§3.9) finds it, including two swaps at once.

### 3.2 Item upgrade advisor (built in session 5)

Built as: every unique poe.ninja prices in the chosen league, tried by PoB in
each slot it fits (cluster and timeless jewels skipped: they reshape the
tree), ranked by goal gain per chaos, with a trade link each; magic flask
mods ranked per flask (best tier, best roll, each mod alone); rares via PoB's
own weighted trade search (`TradeQueryGenerator`), opened on the trade site.
Rare prices aren't sampled from the trade API yet: the search link shows
them. Goal, the "count my situational assumptions" switch (off by default)
and the league are shared by the passive, item and gem advice.

- Per slot, candidates from: popular uniques for the build's skill, and
  weighted rare searches. PoB already contains a trade-query generator with
  per-stat weights (its "Trader" in the Items tab); reuse that logic instead
  of inventing weights.
- Prices from poe.ninja (uniques, currency) and the official trade site
  (rares, sampled sparingly within its rate limits).
- Output: "Ring: +25% DPS for ~40c" ranked by gain per chaos, with a link
  that opens the matching trade search.
- Also price the support gems §3.9 suggests (gain per chaos), at the level
  players actually buy. A gem with no poe.ninja listing in the current
  league is left out or marked "not obtainable": most Awakened supports no
  longer drop (owner's finding, 2026-10-10: only Awakened Empower, Enlighten
  and Enhance still do), yet PoB's data still has them all and the ranking
  suggested Awakened Greater Multiple Projectiles. Use market data, not a
  hard-coded list, so the next removals are caught too.
- **Bossing goal** (owner's request, 2026-10-10): a fourth goal next to
  Damage / Defence / Balanced. Same item comparisons, calculated with
  `enemyIsBoss = "Uber"` and situational assumptions cleared (the §3.9
  boss check's settings, `withConfig` in the engine). Add it to the passive
  advisor (§3.1) too.

### 3.3 Item check: "is this an upgrade for my build?" (built in session 6)

Built as: the "Item check" panel (paste, or "Watch the clipboard") and a small
always-on-top window ("Pop out on top of the game"; stays over the game in
windowed or windowed fullscreen, not exclusive fullscreen). Each copied piece
of equipment goes through PoB in every slot it fits (`tryItem`, now in the
goal's calculation mode); the answer is one line for the chosen goal
("Upgrade for Balanced: +14% DPS, +2% effective HP in Ring 2", "Not for
Balanced: Physical max hit 32k → 23k", "About the same", "Not an upgrade"),
the costs, the level requirement if too high, and a unique's poe.ninja price
with a trade link. Rares get no price (plain price checking stays with
Awakened PoE Trade, §0). The clipboard is read once a second while watching,
only item text is acted on, and nothing is kept or sent. The pop-out follows
the build selected and the goal chosen in the main window (both saved).

- In game, Ctrl+C on a hovered item copies its full text to the clipboard
  (a game feature; Ctrl+Alt+C gives the advanced text). The app notices PoE
  item text on the clipboard and runs it through PoB against the current build.
- Result in a small always-on-top window: "+14% DPS, −3% life, worth ~30c".
- The player presses the keys; the app only reads the clipboard (§4).
- First version: paste the item text into the app by hand.

**Max-hit drawback check (owner's request, 2026-10-12; built in session 6):** the
drawback check (`drawbacks()` in `src/core/passives.ts`, used by passives, item
upgrades and the item check) only looks at resistances, life, effective HP and
DPS. A prediction test on a PCOC Reliquarian showed it missing real costs:
Kintsugi (+32% EHP, "no drawback") cut the physical max hit 32k → 23k by
replacing Cloak of Flame's conversion; Replica Mistwall (+11% EHP) cut it to
19k. Add: any of the five max hits (physical, fire, cold, lightning, chaos)
dropping by more than 5% is a drawback ("Physical max hit 32k → 23k"), so
Balanced and Bossing leave such items out and Damage/Defence flag them.

### 3.4 Run tracker (game log) (built in session 8)

Built as: the "Run tracker" panel and a run overlay (2026-11-03). Rust
`log_read` reads only a file named `Client.txt`, from a byte offset (new
lines) or its last 8 MB, whole lines only; `log_candidates` checks the usual
standalone and Steam install paths. `src/core/gamelog.ts` parses "You have
entered X.", "Generating level N area "Id" with seed S" (when present: maps
are told apart by id and seed; without it, any area entered from a hideout
or town counts as a map, by name), "X has been slain.", "X (Class) is now
level N", whispers and AFK. A run is one map through any number of portals;
side areas opened from it count to it; time in hideouts and towns doesn't;
a 30-minute break starts a new session; AFK time is left out. Shown: maps
per hour, median time in a map, deaths (the character's only: named, or the
one levelling) and deaths per map, levels per hour, time in hideout/town.
The overlay (always on top, frameless, draggable, optional click-through)
follows the log live: current area and its timer, maps per hour, deaths,
level. Ideas for later from the same log: a trade sales log from whispers
(earnings without OAuth, §3.5), league encounters and boss fight times from
NPC dialogue lines.

Story and both games (2026-12-26, v0.24.1): the tracker used to stay on the one
log chosen, so PoE2 play showed PoE1's last session. Following live, it now reads
the last line's time in each game's log every 10 s and follows the newer one
(over a minute newer, so having both games open doesn't flip it); each Earnings
panel follows its own game's only. `log_candidates` looks for "Path of Exile*"
folders in the usual places on every drive, and beside the log already chosen.
Campaign areas, known by their ids (`G3_4`, `C_G3_4`, `P1_2`; PoE1 `1_3_2`), are
listed with act, time and deaths, each once however often it's visited; the
overlay shows them while the story is what's being played. The character's name
is kept per game, and gives way when the session levels another one.

- Reads `logs/Client.txt` in the game folder (standalone and Steam installs
  differ; the user picks the folder once). Tails the file; never loads it all
  (it grows to hundreds of MB).
- Lines used: area generation (area name and level), "You have entered …",
  level-ups, deaths, trade whispers.
- Gives: maps per hour, time per map, deaths per map type, leveling speed.
- The log has **no** loot, damage or gear information; earnings come from §3.5.

### 3.5 Earnings and farming advisor (session 9: earnings built)

Built as (2026-11-03): the "Earnings" panel. The owner connects their
account with their POESESSID (§4, owner's decision), chooses the stash tabs
where loot lands, and takes snapshots: each chosen tab read once
(`get-stash-items`), priced with poe.ninja (its exchange pages for
currency, fragments, cards, scarabs, essences, fossils, resonators, oils,
omens, delirium orbs, tattoos, artifacts: the item pages answer 404 for
those since about 2026-11; uniques by name and base; invitations), stored in
SQLite (`stash_snapshots`). Shown: net worth of the chosen tabs, income per
hour played over the comparable snapshots (same league, same tabs; a gap of
over 4 hours is time away and left out), the total change, and income per
map in the latest play session: the change since the last snapshot before its
first map, divided by the run tracker's maps. "After
each map": a snapshot when back in the hideout or town after a map, at
most every 3 minutes and only within GGG's rate-limit headers. Not yet: the
farming advice itself (strategy inputs and outputs, the build's clear vs
single-target), characters' inventories, a net-worth chart, rares and gems
(no poe.ninja price), the trade-whisper sales log, custom prices.

**PoE2** (added 2026-12-25, owner's request): its stash can't be read. GGG's
[API](https://www.pathofexile.com/developer/docs/reference) lists account
stashes as PoE1 only, no PoE2 access was announced up to its 1.0
([changelog](https://www.pathofexile.com/developer/docs/changelog)), and the
website's own stash address is reported to refuse or ignore PoE2. So the player
keeps a list (`src/core/holdings.ts`, `EarningsPoe2.tsx`): with "Count what I
copy" on, Ctrl+C on a stack sets its count (again: replaces it), or it's typed.
Priced in exalted orbs with every PoE2 exchange page of poe.ninja (no uniques,
gear or waystones). "Save snapshot" stores it in the same table under
`poe2/<league>`, one entry per item. An item's first count is a starting point,
not income; from then on it compares with its own last count, so adding items to
the list doesn't inflate the figures. No automatic snapshots: the counts only
change when the player copies. Considered: public tabs through the trade site
(slow, and it uses the trade search limits).

- Snapshots of stash value through GGG's official API (needs login, §4),
  priced with poe.ninja, taken between runs.
- Joined with §3.4: **currency per hour per strategy, measured on your own
  play**.
- Advice combines that with the build's numbers (clear speed vs single-target,
  map mods it can't run) and market prices for strategy inputs and outputs
  (scarabs, fragments, etc.).

### 3.6 League mechanics (e.g. 3.29 Luminary mercenaries; 3.30: §3.13)

- Researched when the session starts, not from memory: mechanics change
  every league. Simulated in PoB if PoB models them; otherwise a short
  curated guide that ranks options for the build's needs.
- Checked 2026-10-10 (PoB v2.67.2): PoB has all 28 mercenary mod lines
  (Luminary ascendancy, uniques) but parses none of them, and has no
  mercenary actor: no mercenary stats, gear or buffs on the player. Its
  Party tab (other players' auras, curses, link buffs) might stand in for a
  mercenary's effect on the player; not checked. Session 10 starts by
  checking whether a newer PoB release models mercenaries; if not, the
  recommendation comes from researched rules, not PoB numbers. Test build:
  `docs/test-builds/luminary-support-97.txt`.

### 3.13 Path of Exile 3.30 (Covens of Umbra) and what it changes here (added 2026-11-07)

Source: a community summary of the 3.30 keynote (a Google Doc the owner
shared, text and 24 of its 46 screenshots read on 2026-11-07), not GGG's
patch notes: names and numbers may change at launch (about 2026-11-13).

- **League mechanic: Fates.** Killing the pack at a Rite lets the player pick
  Fate "cards"; up to 3 go on a boss to empower it, each adding a danger and
  a reward (e.g. Crowkeeper: crow novas that leave delayed storms, "deals 30%
  increased Damage against Enemies on Low Life", reward a unique jewel;
  Conjurer: portals firing beams, "50% chance to inflict Withered for 2
  seconds on Hit"). Matching reward icons across 3 Fates unlock combo
  rewards; two copies of one Fate triple the rewards and lock the other
  slots. Killing a Fate-empowered boss can grant a **Grim Fate** for a
  pinnacle boss (e.g. Maven gains charges on hit, Sirus gets a random
  Conqueror power, the Eater of Worlds gains 30% of its life as extra
  energy shield). New pinnacle boss: the Coven Queen (Cursed Poppet).
- **The Wickerman:** 4 slots (head, torso, arm, leg) for body parts dropped
  by bosses (Lesser in the campaign, normal, Greater in the endgame), each
  a permanent effect on the character while attached, e.g. Greater Golemic
  Stone (torso): "You cannot be Stunned if you've been Stunned or Blocked a
  Stunning Hit in the past 2 seconds"; Lesser Warden's Arm (Brutus): +x to
  maximum Life; Greater Elder's Head: chilled enemies can be shattered;
  Maven's Orrery: enemies within 3 metres are Scorched. Body parts are items
  ("Take this to the Wickerman in a town or hideout to attach it").
- **Endgame:** scarabs removed, replaced by **Threads of Creation** (a
  stackable currency per mechanic, 100 per stack; up to 3 slots of up to 8
  threads); scarab effects moved to a new 150-point Atlas tree; Allflame
  removed (embers now enchant maps); Delirium and Viridian Wildwood become
  map modifiers; Mirage returns; mechanics combine (Mercenaries + Abyss,
  Strongboxes + Blight…); Heist, Delve and Vaal side area Atlas nodes gone.
- **Items:** magic and rare items drop with Tiers ("Primeval Rapier (Tier
  2)", maps "(Tier 12)"); items can be **twice corrupted** ("Twice
  Corrupted", e.g. Kaom's Heart with no sockets and +1000 life); Soul Cores
  imbue a level 20 gem with a level 1 support ("Supported by Level 1
  Increased Area of Effect"); gear item rarity no longer adds currency or
  gold (monster rarity does); new uniques Hide of the Vendigo, The Sword of
  Ages, Dreadmaidens' Sacrament (Basalt Flask), Putrid Seed Mycelium Core
  (a Large-socket item that grows 4 random passives when anointed).

**What it means for the app:**
1. **Path of Building's 3.30 release** is needed for the tree, the new
   uniques, tiered and twice-corrupted items, Soul Core gems: bump
   `src-tauri/pob-version.txt` when it ships, then check a copied tiered
   item, a twice-corrupted unique and a Soul Core gem in the item check.
2. **Earnings:** scarabs gone (poe.ninja's Scarab page will fail), Threads
   new: a failed price page is now skipped and named, not fatal (done
   2026-11-07); "Thread" is tried as a guess at poe.ninja's category.
3. **Run tracker:** new areas (The Swarmforge, the Coven Queen's arena,
   Atziri in the Temple) count to the map they're opened from; check the
   first real 3.30 log.
**Session 10, part 1 built (2026-11-07, v0.14.0): the Wickerman.** Engine
`modSets` adds sets of modifier lines to the build as a PoB custom
modifier block (removed afterwards) and lists the lines PoB's parser
doesn't understand; `src/core/wickerman.ts` reads a copied body part
(name, slot, Lesser/normal/Greater, lines: the layout is the keynote
tooltip's, to check on a real copy), keeps the attached parts per build,
and says what each is worth (all parts vs all but that one: DPS, effective
HP, life regenerated) and whether a candidate beats the part in its slot
(Balanced/Bossing refuse drawbacks, max hits included). The "Wickerman"
panel, and the Item check (panel and pop-out) answers a copied body part.
On the owner's updated Reliquarian (no assumptions): "+50 to maximum Life"
→ +88 life, +3.2% effective HP; "Regenerate 1% of Life per second" → life
regen 31.6 → 61.2/s; "Nearby Enemies are Scorched" parses but adds 0%
(poison); "You cannot be Stunned if you've been Stunned or Blocked…",
"Enemies Chilled by your Hits can be Shattered as though Frozen" and
"Enemies within 3 metres are Scorched" aren't understood by PoB 2.67.2.
Session 10 part 2 (built 2026-11-18 as v0.16.0): **Fates**. At a Rite the
player picks 1 of 4 Fate cards and at the boss up to 3, by reward, "while
avoiding empowerment effects that are difficult for your build" (Maxroll's
Covens of Umbra guide, the source for the list: 25 Fates, 11 Grim Fates;
PoB 2.68.1 has no Fate data). The Fates panel judges every Fate on the
build: the engine's `trials` recalculates against a map boss (Grim Fates: a
pinnacle boss) with what PoB can model: Doomsayer's +75% boss fire
resistance and 8% fire penetration, Conductivity and Flammability on you
(level 15 assumed), shock, Brittle, Blind, Withered (15 stacks as 90%
increased chaos damage taken: PoB applies Withered on you only when
something enables it), Gravewalker's 50% less life and energy shield, the
Exarch's scorch; Butcher's 30% increased damage scales effective HP. Immune
when the build avoids the Fate's ailment or curse; otherwise the damage
type's max hit, flagged when it's the build's lowest. Verdicts: avoid,
careful, fine, immune, can't calculate. Checked on the owner's builds:
overcapped resistances make Conductivity and Flammability harmless;
Gravewalker halves effective HP and makes Righteous Fire burn faster than it
regenerates; Doomsayer costs a fire build about 30% DPS (corrected
2026-11-28: 58–67% on the Fireball of Radiation builds; v0.16.0–v0.18.0
counted the build's own curses and exposure twice when raising the boss's
resistance, so resistance Fates looked milder than they are).

Session 10 part 3 (built 2026-11-18 as v0.17.0): **mercenaries**. PoB 2.68.1
still has no mercenary actor (mercenary lines are text only), so the
Mercenary panel works from what PoB does build: each Link skill's buff (its
modifiers, the life-based part, its buff effect bonuses), the player's life
and light radius, and GGG's stated 3.30 rules: Golden Glory adds light
radius to link buff effect on the mercenary at 50% (was 100%), Flame Link 3%
of life (was 5%). On the owner's Luminary: Flame Link (level 25) gives the
mercenary 1,927–2,346 added fire damage per hit at 244% buff effect; with
3.29's rules about 4,052–4,692 (Flame Link's flat part left at 3.30's).
Also listed: the mercenary lines PoB doesn't count, and a 3.30 checklist
(−30% / −60% resistances, 20% less attack damage at 83, more life, the 25%
Greater supports). Not done: mercenary gear and resistances themselves (PoB
can't hold a mercenary's gear), the ladder's mercenaries (§3.12 item 7).

4. **Session 10 is retargeted to 3.30:** the Wickerman (rank body parts on
   the build: PoB's config takes custom modifier lines, so a part's lines
   can be calculated before PoB knows the Wickerman; copy a part to check
   it), then Fates and Grim Fates where they can be put in numbers
   (Withered, a boss's extra energy shield), then mercenaries.

### 3.7 Build health check (added 2026-10-10, session 2)

Warnings computed from PoB's output, shown with every build and after every
"try an item". Lesson from the reference build: raw resistances mislead
(−50% cold looked bad, but damage taken as fire covers it), so checks use
PoB's **maximum hit taken per damage type**, not resist numbers alone.

- Weak spot: a damage type whose max hit is far below the build's best.
- Elemental resist below cap only when that element's max hit is also low;
  otherwise an info note ("covered by damage taken as another type").
- Negative chaos resistance.
- Mana: can't afford one use; cost per second above regen (warning) or
  covered only by leech (info).
- Hit chance below 90% for attacks.
- Attribute requirements not met (gear or gems would be disabled).
- Small life + energy shield pool for the level.
- Spell suppression partly invested but not capped.

Thresholds are named constants in `src/core/health.ts`, easy to tune from
real use.

### 3.8 Try an item (added 2026-10-10, session 2)

Paste an item's text (Ctrl+C in game, the trade site, a guide). PoB computes
the build with that item in each slot it fits (both rings, empty slots, jewel
sockets), using its own item-compare calculator. The app shows the stat
changes per slot and the health-check warnings the swap adds or removes
(e.g. "Strength requirement no longer met", "lightning resist drops below
cap"). Session 4 adds the automatic version: copy in game → result appears.

### 3.9 Honest DPS and boss check (added 2026-10-10)

PoB's DPS depends on the configuration boxes the player ticked (enemy
ignited, chilled, max stacks…). Recalculate with conservative settings and
with PoB's pinnacle-boss settings, and show both next to the configured
number. Also rank alternative support gems for the main skill, pantheon
choices and flask mods ("try every option in PoB and rank").

Note (2026-11-28): the app's "boss" mode uses PoB's **Uber** Pinnacle Boss
preset (`modeChanges` in `engine.lua`), not Guardian/Pinnacle. Boss DPS
quoted from it is uber DPS; §3.15 shows pinnacle and uber separately.

**Cross-skill effects PoB doesn't count (added 2026-11-29, owner's
request).** PoB calculates the main skill on its own, so a bonus one skill
earns for another is missing from every number the app shows. Detect the
pattern in the build, add the effect to the main skill as modifier lines
(`withLines`), and show it as "Cheetah adds" next to PoB's figure, with how
it was worked out.
1. **"If you've dealt a Critical Strike in the past 8 seconds"** (3.30
   Reliquarian's Shade of Solaris: 200% increased spell damage; critical
   strikes deal no damage). PoB sets that condition only for a skill with
   its own crit chance, so a skill that never hits (Fireball of Radiation)
   never gets it. When another enabled skill can crit (Storm Brand), take
   its crit chance and hits per second from PoB and the chance of at least
   one crit in 8 seconds, `1 − (1 − crit)^(hits/s × 8)`, and add the bonus
   scaled by that uptime. Measured: Fireball of Radiation +20–28% at full
   uptime; Storm Brand 7.8% crit (82% uptime), 22% with Increased Critical
   Strikes (99%).
2. **Combustion's −10% fire resistance on ignited enemies.** PoB applies it
   only to the supported skill. When the supported skill can ignite (fire
   damage on its hits from a plain or "to Spells" flat fire mod, an ignite
   chance; under Shade of Solaris only non-crits ignite), add "Nearby
   Enemies have −10% to Fire Resistance" for the main skill. Measured:
   +8–9% for Fireball of Radiation on three builds. When it can't ignite
   (only "to Attacks" flat fire), say why it does nothing (§3.9 dead
   supports).
3. Same approach for other effects one skill gives another, as they're
   found (e.g. exposure or shock from a skill that isn't the main one);
   keep a list with the PoB behaviour that makes each necessary.
Test builds (2026-11-29): Goratha's live build (ring "Adds 10 to 16 Fire
Damage", so Combustion works), the level 97 Reliquarian (Storm Brand with
Increased Critical Strikes and Combustion, wand "Adds Fire Damage to
Spells"), and the level 91 build (only "to Attacks" flat fire: Combustion
dead, Shade of Solaris at 82% uptime).

**Built 2026-11-29 as v0.20.0 ("Build cleanup" panel): dead passives (§3.1),
dead supports and cross-skill effects (this section), mana for every skill
(§3.14 item 8).** Engine `cleanup(xml, mode)`, run with the build's own
settings (conservative mode switches off charges and buffs like Lifetap's
the build really has, and calls their passives dead): each allocated
notable, keystone and small node removed together with PoB's `depends`
(what drops with it, masteries included) using the misc calculator; each
skill of each group as the main skill (damage, crit, hit rate, fire on
hit, ignite, costs; speed, projectiles, area, duration); each support
disabled and measured on its own group's skills and the main skill; mana
and life each skill reserves (`skillData.ManaReservedBase`); "if you've
dealt a Critical Strike in the past 8 seconds" lines with the best
critting skill's uptime; Combustion on a non-main skill that ignites
(−10% fire resistance as a line). `src/core/cleanup.ts` sorts passives
into does nothing / only mana / mapping choice / keep (attribute
requirement, a reservation that would switch an aura off), names a charge
node with no generator, explains supports (what they do, or why not, e.g.
Combustion on a skill with no fire damage), adds cross-skill effects as
"Cheetah adds", and lists every skill's cost and payer. About 7 s.
Measured: the level 91 build: Endurance, a max fire resistance and a
strength node dead; Dreamer, Dynamo, Sovereignty mana only; Potency of
Will +30% per cast; Expertise kept; Combustion dead and costs more; Shade
of Solaris +21% at 82% uptime. Goratha's: Lifetap +19% damage on every
group; Sovereignty keeps an aura on; Shade +26% (93%). Level 97: Enlighten
frees 52 mana; Shade +12%, Combustion +8%. Not done: travel nodes leading
only to a dead notable aren't freed with it (only what PoB's `depends`
drops); the respec plan points to the passive advisor instead of choosing
the new nodes itself.

**Two scores for support ranking (added 2026-11-28).** For a
non-stacking damage-over-time skill, rank each support swap by boss DPS and
by mapping damage per cast (DPS × duration, §3.15 item 2): Swift Affliction
gains boss DPS but shortens the burn, Efficacy lengthens it.

**Dead supports (added 2026-11-28, owner's request).** The ranking above
only looks at the main skill; supports elsewhere can do nothing at all.
For every support gem in every enabled group of the active skill set:
1. Remove it and recalculate the build (main skill DPS, Full DPS, EHP,
   sustain) and the skills it supports (engine `skills`). No change on
   any of them = **dead**.
2. Say why when PoB's output shows it, e.g. an ignite support (Combustion)
   on a skill with no fire damage and no "can ignite" modifier, or on
   damage-over-time skills that never hit; a hit support on a skill that
   doesn't hit; a support on a skill it can't support.
3. Where the effect is a debuff on the enemy that PoB applies to other
   skills (Combustion's −fire resistance, exposure), measure it on the
   main skill, not on the supported skill.
4. Suggest what to put in the freed socket: the best of §3.9's ranked
   supports for that group, or a gem from another group that needs a link
   (e.g. Pact of Beidat for clear in place of Greater Multiple Projectiles).
Groups on the weapon swap or disabled are listed separately ("not in
use"), not as dead.

Test build (2026-11-28, the level 91 Fireball of Radiation Reliquarian):
Combustion with Storm Brand (pure lightning, 150–449 base, no fire, so no
ignite despite PoB's 95% ignite chance) is dead; the second Combustion with
Fireball of Radiation on the weapon swap is "not in use" and would be dead
anyway (no hits).

### 3.14 Build tiers and the main skill (added 2026-11-15, owner's request; built 2026-11-18 as v0.15.0)

Found on a streamer's 3.30 build (`docs/test-builds/goratha-fireball-radiation-rf.txt`):
one PoB code can hold several passive trees, item sets and skill sets, each
with a title. Guides use them as tiers ("Leveling 1-28", "Leveling 28-60",
"Leveling 68+", "Red Maps", "Chase Setup"; same titles across all three).
The app calculates only the set that was active when the code was saved.
Switching the active tree, skill set and item set is enough for PoB to
calculate another tier (checked 2026-11-15 on that build: five tiers, 28k to
1.2M DPS).

1. **Tier picker.** List a build's tiers (trees, skill sets and item sets
   matched by title; a set with no match is listed on its own and the others
   stay as saved). Each saved build remembers its chosen tier; every panel
   (passives, items, item check, audit, Wickerman, compare) calculates that
   tier.
2. **Progression table.** One row per tier: main skill, DPS, life, effective
   HP, max hits, resists. Note when a leveling tier is calculated at the
   build's single character level (the code stores one level; gem levels as
   written).
3. **Compare by tier.** Compare panel: pick the tier on either side (your
   character against a guide's "Red Maps").
4. **Main skill picker.** List every skill group with its own DPS (PoB
   calculates triggered skills: Fireball on Spellslinger has a trigger rate,
   1.31 per second on that build). Let the player choose the main skill per
   build; flag when the saved main skill isn't the biggest damage source
   (e.g. saved with Righteous Fire or a movement skill selected while an
   auto-cast skill does the damage). Today the app uses the build's saved
   `mainSocketGroup`.
5. **Full DPS.** When the build ticks "Include in Full DPS" on several
   groups (that build's Red Maps: Fire Trap and Righteous Fire, 1.58M against
   1.22M for Fire Trap alone), show PoB's Full DPS next to the main skill's
   and let the advisors rank by it.
6. **Righteous Fire margin warning** (build audit, §3.12). A build that
   burns itself (Righteous Fire; also other self-damage PoB counts in
   `TotalBuildDegen`) lives on fire resistance at its maximum and
   regeneration above the burn. Show the margin (that build's Red Maps:
   about 1,630 life/s regenerated against about 405 burnt, +1,226 net, at
   90% fire resistance) and warn when it's thin or gone under what lowers it:
   map mods with less maximum or less fire resistance (and the mapping
   resistance penalty), Elemental Weakness / Flammability curses on you,
   losing endurance charges or a flask. Recalculate with each and say which
   ones turn the net regeneration negative, so the player knows which map
   mods to skip. Also warn when fire resistance isn't at its maximum, since
   each missing point adds to the burn. The fire mastery "1 life per second
   per 1% uncapped fire resistance" makes resistance past the cap
   regeneration too, so count both.
7. **Mana check** (added 2026-11-16). Per tier: mana left after reservations
   (Spellslinger, auras) against what the main skill costs per cast and per
   second casting non-stop, against mana regeneration. Say when the skill
   can't be cast at all, or how many seconds the free mana lasts; a skill
   paid in life (Lifetap) counts as fine. Seen on that build: two
   Spellslingers leave 96 of 768 mana and one aura at 28-60 (about 24 mana/s
   spent against 28 regenerated); one Spellslinger and two auras at 68+;
   self-cast with Lifetap and 94% reserved in Red Maps.
8. **Mana reservation check, every skill** (added 2026-11-28, owner's
   request; not built). Item 7 only looks at the main skill; a build with
   almost all mana reserved can't cast any other skill that costs mana.
   - Reservation breakdown: each aura, herald, Spellslinger, Blessing and
     the like with the mana it reserves, and what raises reservation
     efficiency (gear, gems, passives, masteries such as Dreamer's "12%
     increased Mana Reservation Efficiency").
   - Every enabled active skill in the tier (movement, curses, Pacts,
     brands, guards): its cost per use and what pays it (mana, or life via
     Lifetap / "cost life instead of mana"). Flag a skill whose mana cost
     is above the mana left after reservations ("can't be cast"), and one
     whose cost per use leaves less than a second of regeneration in
     reserve ("thin"). Fixes in order: link it to Lifetap, move it into a
     group that has Lifetap, or drop the cheapest-to-lose reservation.
   - Adding a gem: when Compare, the support ranking or a dead-support
     suggestion (§3.9) proposes a new active skill, say where it can go so
     that it can be paid ("Pact of Beidat costs 33-44 mana and only 5 is
     free: put it in the gloves with Lifetap, in place of Combustion").
   - Engine: per-group cost outputs (`ManaCost`, `LifeCost`,
     `ManaPerSecondCost`) by switching the main group, as `skills` does for
     DPS, plus `ManaReserved` per reserving skill.
   Test build: Goratha's live build, 5 of 713 mana unreserved in game
   (PoB: 5 of 727), every active skill on Lifetap, so everything is
   castable and a new Pact must join a Lifetap group; the level 91 build
   after dropping Dreamer and Dynamo (81 unreserved) still casts
   Flammability, Flame Dash and Shield Charge from mana.

Built (v0.15.0): items 1-7. Tier choice and main skill are XML edits
(`applyChoice` in `src/core/compare.ts`) applied before every calculation,
remembered per saved build (also by the item check pop-out); the engine's
`skills` lists every group's DPS; the audit's `sustain` gives items 6-7, the
map mods as PoB's own modifier lines ("of Exposure", "of Smothering") or
config options (curses on you, endurance charges). Not done: the advisors
still rank by the main skill's DPS, not Full DPS (Full DPS is shown next to
it); the progression table is calculated at the code's single character
level. Also from PoB 2.68 (3.30): a build saved on an older passive tree is
loaded on the current one, like PoB's "Convert" (only the current tree is
downloaded), and granted skill groups are pinned so the main skill stays put
(found on the owner's Reliquarian: its main skill jumped to Aspect of
Arakaali, a skill PoB 2.68 grants from its boots).

Skills PoB doesn't know yet (Fireball of Radiation in PoB 2.67.2; that build
uses plain Fireball or Fire Trap as a stand-in, labelled in the skill
group) are flagged, not guessed. Build this after PoB's 3.30 update, so the
test build calculates its real skill.

### 3.15 Endgame readiness check (added 2026-11-28, owner's request; built 2026-11-28 as v0.19.0)

"Is this build ready for X?" answered per content, from numbers the app
already calculates. Expands §3.12 item 5.

1. **Content ladder**: T16 maps, juiced T16 ("T16.5": Originator-influenced,
   can roll tier 17 mods), T17 maps, pinnacle bosses, uber pinnacle bosses.
   Each gets a verdict: **ready**, **slow** (survives, kills take long),
   **risky** (kills fast enough, a measured weak spot), or **not ready**,
   with the one or two numbers that decided it.
2. **What is measured** (all from PoB through the engine):
   - boss-mode DPS of the chosen main skill (§3.14) against each content's
     DPS threshold;
   - max hit per damage type and life against each content's big-hit
     threshold (physical slams are the usual weak spot);
   - Righteous Fire / self-damage margin (§3.14 item 6) under that content's
     typical mods; T16.5 and T17 combine two recovery or resistance mods;
   - reflect immunity: a build whose damage is all damage over time
     (average hit 0) is immune to reflect map mods;
   - deal-breaker map mods for the build, e.g. "Players cannot Regenerate
     Life, Mana or Energy Shield" for a Righteous Fire or regeneration build.
   - **mapping damage per cast** (added 2026-11-28, owner's request): for a
     damage-over-time skill whose debuff doesn't stack (Fireball of
     Radiation; not Righteous Fire, which burns around you nonstop), mapping
     is "cast once at
     the pack and move on", so score it with DPS × debuff duration (PoB's
     `Duration`), not DPS alone; bosses keep DPS (you recast before the
     debuff ends). Show both, and use the mapping number for the T16 / T16.5
     / T17 verdicts and the boss number for pinnacle and uber.
3. **Thresholds are data, not code**: a file per league with each content's
   DPS and max-hit thresholds, its source (guide or ladder) and the date
   checked. They are community rules of thumb and change each league; the
   panel shows the source next to each verdict. Research them when building
   this (CLAUDE.md: don't trust memory for league mechanics).
4. **Map check from a copied map**: Ctrl+C on a map in game (copied item
   text, allowed by §4) → its mods run as trials against the build (the
   engine already has `trials` and `withLines`) → "run it" or "skip: this
   mod makes your Righteous Fire burn faster than you regenerate".
5. **Limits shown with the verdict**: PoB doesn't model boss mechanics
   (ground degens, adds, phases), assumes full uptime on the target, and
   doesn't know the player's skill. Gear cost is §3.12 item 3.

Measured 2026-11-28 on the level 91 Fireball of Radiation Reliquarian
(conservative DPS × duration): Greater Multiple Projectiles + Efficacy 947k
per burn (151k boss DPS); Controlled Destruction + Swift Affliction 964k
(237k boss, +57%) because Swift Affliction shortens the burn to 1.22 s;
Controlled Destruction + Efficacy 1.32M (210k boss, +39%) is the best
all-round pair. Support ranking (§3.9) should rank by both numbers too, so
it doesn't call Swift Affliction a mapping upgrade.

Test builds: Goratha's live build (Fireball of Radiation Reliquarian, 234k
boss DPS, 17.3k physical max hit) should read T16 ready, pinnacle slow, uber
not ready; the stronger Reliquarian he was compared with (1.17M boss DPS,
10.4k physical max hit) pinnacle ready, uber risky on physical max hit.

Built as (v0.19.0): engine `readiness(xml, mapText)` runs the build in
conservative mode against map monsters (enemy not a boss), PoB's
Guardian/Pinnacle and Uber presets, each of PoB's 10 boss skill presets at
both strengths (`Data/BossSkills.lua`: hits to die, `NumberOfDamagingHits`),
nine common red map mods one at a time and "of Smothering" + "of Exposure"
together (PoB's own map mods, `Data/ModMap.lua`), and, for a copied map,
each of its mods PoB knows plus all of them together. PoB reads the boss and
map-tier dropdowns from their controls, so the engine sets those too.
`src/core/readiness.ts` turns it into ready / slow / risky / not ready per
content with the deciding numbers, and run / careful / skip for a map;
thresholds are `THRESHOLDS_330` with their sources (the uber figure is a
community rule of thumb, the others are marked as Cheetah's estimates).
Boss skills are split into ones to survive (Shaper Ball and Slam, Exarch
Ball, Eater Beam, Maven Fireball), ones to avoid (Atziri Flameblast, Sirus
Meteor, Maven's memory game: three hits per PoB's note) and damage over time
(skipped). The "Endgame readiness" panel has a box to paste a copied map.

Measured 2026-11-28 (conservative; per cast = DPS × duration):

| Build | Maps per cast | Pinnacle DPS | Uber DPS | T16 | Juiced | Pinnacle | Uber |
|---|---|---|---|---|---|---|---|
| Goratha's live build | 2.0M | 780k | 234k | risky ("of Smothering" while casting) | risky (Smothering + Exposure −472 life/s, −727 casting) | slow | not ready (one-shot by uber Shaper Ball, Slam, Maven Fireball) |
| The strong Reliquarian | 5.3M | 3.9M | 1.2M | risky (Smothering or Exposure while casting) | risky (−404 life/s, −717 casting) | risky (one-shot by Shaper Ball and Slam) | not ready |
| The level 91 Reliquarian | 1.4M | 503k | 151k | risky ("of Smothering" while casting) | risky (−180 life/s, −481 casting) | risky (one-shot by Shaper Ball and Slam) | not ready |

The Righteous Fire margin also counts the main skill's life cost while
cast nonstop (`LifePerSecondCost`: Lifetap Fireball of Radiation costs
255–313 life/s on these builds), added after the level 91 build's player
reported dying while standing in Ultimatum: 690 life/s over the burn, 389
while casting.

Not done: T17-only map mods and league mechanics (Ultimatum, Sanctum,
Ritual) aren't in PoB, so a copied T17 map lists those as "PoB doesn't know
this mod"; no max-hit threshold for maps (shown through map mods instead);
content fit by mechanic (monsters come to you vs chasing) is not scored.

### 3.16 Atlas tree advisor (added 2026-11-29, owner's request; first version built 2026-12-02 as v0.21.0)

3.30 rebuilt the Atlas passive tree (150 points, grown out from the centre;
scarab effects moved into it as notables; Heist, Delve and Vaal side-area
nodes gone). Path of Building doesn't model the Atlas, so this is curated
advice matched to the build, not a calculation.
1. **Plans by goal and stage**, kept as data with source and date (like
   §3.15's thresholds): progression (finish the Atlas, voidstones, reach
   T16), farming for gear, farming for currency, and the league's
   challenges; "which nodes first" at about 20, 60 and 150 points.
2. **Matched to the build**: the readiness verdicts (§3.15) and the
   content fit (monsters come to you vs chasing: a Righteous Fire build
   suits Ultimatum, Ritual, Breach; timed content less), and map mods the
   build can't run (e.g. no regeneration for Righteous Fire).
3. **Measured**: currency per hour per strategy from the run tracker (§3.4)
   and earnings (§3.5), to say whether a plan pays on the player's own runs.
Research first (don't trust memory): whether GGG publishes the 3.30 Atlas
tree data; how to read the player's tree (a planner link pasted, since the
game client can't be read, §4); which guides publish 3.30 Atlas strategies
(Maxroll is reachable from the cloud environment).

Research (2026-12-02): GGG publishes the Atlas tree as
`grindinggear/atlastree-export` (3.30.0c, 2026-11-19: 1,119 nodes, 215
notables, 18 keystones, 149 masteries, 150 points, `data.json` and
`league.json`). Maxroll's "Atlas Passive Tree Explained" was updated
2026-11-13 for 3.30: take map-drop passives first, then Ambush or Essence
(near the start, not time-consuming), then the Eater of Worlds or Searing
Exarch wheels; Synthesis and Conquerors as passive income; up to 3
loadouts. Other 3.30 Atlas guides found are from currency sellers. Planner
links are poeplanner.com short links; no official share format confirmed;
poe.ninja's atlas trees are behind its login (§3.11).

Built as (v0.21.0): `scripts/gen-atlas.py` turns GGG's `data.json` into
`src/data/atlas-3.30.0c.json` (name, kind, text, links; each cluster tagged
by content from its nodes' text, e.g. Maps, Essence, Strongbox, Breach,
Ritual, Ultimatum, Altars). `src/core/atlas.ts`: shortest paths that never
cross a mastery, plans built greedily (cheapest reachable notable of the
step's content each time) within 20 / 60 / 150 points, travel counted.
Plans: progression in Maxroll's order; farming = map drops, then the
content that suits the build's style most (monsters come to you for
Righteous Fire-type builds, ranked by Cheetah's own table, said so in the
panel), then altars. Panel "Atlas plan": goal, points, each notable with
its text and cost, the content that suits the build best and worst, and
the sources. Measured on 3.30.0c: progression reaches map drops (4
notables) at 30 points, Essence and Ambush at 47, altars at 60; farming
for Righteous Fire takes Breach, Ritual, Ultimatum by 67. Not done:
reading the player's current Atlas tree (no official share format; planner
links need their site), masteries, the league's challenges, and measuring
plans with the run tracker (§3.4).

### 3.17 Map search text (added 2026-12-25, owner's request; built 2026-12-25)

A text to paste into the stash search in game, so maps with a mod that is
bad for this build stay dark. Idea from the ExileMCP review (short search
tokens that no other mod contains, as poe.re also does); the code is ours.

Built as: engine `mapMods(xml)` runs every red map mod PoB calculates and
the four map curses one at a time in conservative mode (35 mods, 2–8 s).
`src/core/mapSearch.ts` judges every mod a map can roll:

- **avoid** (ticked): self-damage outpaces regeneration (or regeneration
  minus the skill's life cost), or the lowest max hit, effective HP or DPS
  drops by 30% or more;
- **hurts** (not ticked): any of those, or one damage type's max hit, by 5%+;
- **PoB can't judge**: listed, tier 17 mods first, for the player to tick;
- **fine**: no cost PoB can see.

Tier 17 mods with the same first line as a known mod are judged by PoB's red
map values, so they are at least that bad. The player ticks and unticks;
the text updates at once. It is `"!a|b|c"`, at most 250 characters: tokens of
7+ characters first (they clash less with map names), shorter if it wouldn't
fit. Mods it can't avoid excluding as well are named.

Data: `src/data/map-mods-3.30.0.json` from `scripts/gen-map-mods.py`: poe.re's
list of map mod texts (credited in the panel; their terms allow small free
tools), plus 3.30's new suffixes from the patch notes. poe.re's copy is from
3.29, so a mod reworded in 3.30 could be missing. Unidentified maps show no
mods, so the search never darkens them.

### 3.18 Path of Exile 2 (added 2026-12-25, owner's request; built 2026-12-25 as v0.22.0)

PoE2 stands next to PoE1; it doesn't replace it. A build's game comes from its
code (PoE2's root element is `<PathOfBuilding2>`, `src/core/game.ts`), and
decides which Path of Building calculates it, which market prices it and which
panels show. A build can't be updated with, or compared to, the other game's.

**Works for PoE2:** saved builds, tiers and main skill, stats, health check, next
passives, item upgrades, honest DPS and support gems, comparison, item check,
patch impact, run tracker, earnings (from copied currency, §3.5).

**PoE1 only for now** (built on its rules, maps or league; hidden for a PoE2
build): endgame readiness and map search text, build cleanup, build audit,
Atlas plans, ladder comparison, Wickerman, Fates, mercenaries.

How PoE2 differs in the engine and the advice:

- PathOfBuilding-PoE2 is pinned in `src-tauri/pob2-version.txt` and bundled as
  `pob2/` (~41 MB on disk). Its repository also has old PoE1 `v2.x` tags: the
  PoE2 releases are the `v0.x` ones.
- Permanent campaign rewards (Spirit, resistances, life) are tree nodes there.
  They are never recommended as passives; when a level 65+ build has five or
  more unallocated, the health check says its stats show too low.
- Some passives offer a choice of effects. A code without the choice makes PoB
  count every option, so the health check asks for it (on the owner's Null Trap
  build it cut the damage to about a third).
- 24 passive points from quests (PoE1: 23), 8 ascendancy points, weapon-set
  points counted once, no masteries, no pantheon.
- Support gems are cut from uncut gems, so only lineage supports get a price.
- No pool-size warning: the PoE1 threshold hasn't been checked on PoE2 builds.
- Prices are in exalted orbs (divines above one divine).

Assumed, to check in the installed app: poe.ninja's PoE2 price pages (written
from its API documentation; the cloud environment can't reach it), the trade
links (written the way PoB for PoE2 does), and the log's `[SCENE] Set Source
[Area]` lines (from community tools), and that copied PoE2 currency has the same
"Stack Size" line as PoE1's and the names poe.ninja uses (uncut gems may differ). A PoE2 character on poe.ninja can't be
loaded by link: its documentation keeps builds out of bounds for other apps.

Checked on the owner's Null Trap export (`docs/test-builds/`): energy shield
4,665 and effective HP 10,964. It has no traps or weapon, so no damage. For
traps PoB's combined DPS is the average hit, not hits per second.

### 3.19 Screens (added 2026-12-25, owner's request; built 2026-12-25 as v0.23.0)

A build is five screens instead of one long page (`src/ui/screens.tsx`), under a
bar that stays in view with what they share: goal, league, tier and assumptions.

| Screen | Panels |
|---|---|
| Overview | Stats, "What should I do next?" (§3.20), what changed, health check, main skill, tiers, update, versions |
| Improve | Passives, items, honest DPS and gems, cleanup, audit, meta comparison, compare |
| Item check | Paste or watch the clipboard, pop-out |
| Endgame | Readiness, map check and search text, Atlas, Fates, Wickerman, mercenary (PoE1 only, so hidden for PoE2) |
| Play | Run tracker, earnings (one per game, §3.5) |

- The other screens are hidden, not removed: results, pasted text and the
  clipboard watch survive moving between them.
- Play belongs to no build, so following the log and automatic snapshots go on
  while builds are switched or added.
- Still lost when switching builds: that build's results and the clipboard watch.

### 3.20 What should I do next? (added 2026-12-25, owner's request; built 2026-12-25, part of v0.23.0)

One button on Overview runs the checks of four Improve panels and lists the best
five actions across them (`src/core/nextSteps.ts`, `src/ui/NextSteps.tsx`): §2's
core idea in one place.

1. **Problems first**, at most two: what makes the numbers wrong (campaign
   rewards or choices missing from the code), then what stops the build working
   (Spirit, attributes, mana, elemental resistances). The health check has them all.
2. **Then gain for its cost:** the goal's gain ÷ (1 + cost), with cost in passive
   points. Points to spend, and points held by passives that do nothing, are free;
   a point from levelling costs 1, and so does a divine orb. A respec, a pantheon
   god, flask mods and an uncut PoE2 support count as free. These rates are a
   judgement (`NEXT_STEPS`), to tune from use.
3. One action per slot, and two of a kind unless there's room.
4. **Then main-skill supports that do nothing** (PoE1), if there's still room.

- PoE1: passives, uniques, flask mods, supports, pantheon, cleanup. PoE2: the
  same without pantheon and cleanup. A check that fails is named and left out.
- When the main skill deals no damage in PoB, cleanup is ignored: every damage
  passive would look dead.
- Results are shared with the Improve panels, so neither calculates twice.
- Left out: the audit (it's about PoB's settings), rares (PoB can only write the
  search, not name an item), other skills' supports (PoB measures too little of
  them). Each action is measured alone, so gains don't add up exactly.

### 3.21 Budget upgrade sets (added 2026-12-25, owner's request; built 2026-12-25 as v0.24.0)

"Best set for a budget" in the Item upgrades panel (`src/core/budgetSet.ts`,
`src/ui/BudgetSet.tsx`), for PoE1 and PoE2: the player enters what they can spend
(chaos or exalted, or divines) and gets the uniques that together gain the goal the
most, in the order to put them on. The idea is ExileMCP's joint cart; here every set
is calculated whole by Path of Building (engine `itemSets`), never added up.

- **Candidates** come from the advisor's trials (§3.2): the best by gain, by gain for
  the price and per slot, plus items that raise resistances or attributes others cost.
- **Search:** the best sets are grown one item at a time (up to 8), keeping some that
  still have a drawback another item may put right; then each item is dropped in turn
  and the set grown again. Not every set is tried. Against trying them all on 150 made-up
  cases: the best set in 144, at worst 93% of it. Doubling the effort changed nothing on
  two test builds. 1,000 to 4,500 sets, about 10 to 30 s.
- **An item has to earn 1%**, as a single one does. The finished set follows the single
  items' rules: no drawbacks for Balanced and Bossing, no loss over 30%, and always the
  attributes to wear everything.
- **Order:** never an item that can't be worn yet when there's a way round it, then as
  few steps as possible that leave the build worse, then the most gain while saving up.
- **Links (PoE1):** a slot holding a 5- or 6-link counts only listings linked like it.
- **Flasks:** a build with a life or mana flask keeps one; Path of Building gives them no
  worth, so a set would swap out every one.
- An off hand the new weapon doesn't allow comes off, and the panel says so.
- Left out: rares (no price to add up), flask mods, gems, and selling what's replaced.

### 3.22 PoE2's passive tree: in-game planner and patch changes (added 2026-12-28, owner's request; built 2026-12-28 as v0.25.0)

- **Show these in PoE2** (Improve, under "Next passives") saves a `.build` file to
  `Documents\My Games\Path of Exile 2\BuildPlanner`, which PoE2's own Build Planner
  opens. GGG documents the format (pathofexile.com/developer/docs/game, version 1,
  "experimental"), so this is within §4's rules: a file the game asks for, no input sent.
- The file holds the build's whole tree (weapon sets 1 and 2, the attribute or option
  chosen as a note) and the list on the screen: each pick's note gives its rank, gain and
  costs, and the passives on the way say what they lead to. Gains are per pick, not added
  up. Left out: class starts, campaign rewards and passives another one gives for free.
- One file per build name, replaced on each save ("POE Cheetah - <name>.build"). The app
  never creates PoE2's own folder: without it, the player is asked to start PoE2 once.
- Passive ids are PoB's `stringId`, the same as `id` in GGG's export.
- **Your passives changed by patches** (Overview): the build's passives whose text changed
  in each patch since 1.0.0, old and new. `src/data/poe2-tree-changes.json` is generated by
  `scripts/gen-tree-changes.py` from GGG's export; run it again when PoB for PoE2 is bumped.
- Not yet: gems and items in the build file, and a drawn tree in the app (GGG's export has
  the art).

### 3.10 Patch impact (added 2026-10-10; built 2026-11-18 as v0.18.0)

When the bundled PoB is updated for a patch, recalculate saved builds and
show what the patch changed for each.

Built as: every calculation records the bundled PoB release (`pobVersion`,
from `src-tauri/pob/VERSION`; migration 0003 adds `pob_version` and
`previous` to `build_versions`). When saved builds' numbers came from another
release (or from before v0.18.0 recorded it), a notice offers to recalculate
them all; the old numbers are kept as `previous` and each build shows "What
the update changed" (headline stats, and the main skill if it changed). The
same code and settings, so the difference is the patch plus, for builds
saved on the old league's tree, the tree conversion. Measured on the owner's
builds, PoB v2.67.2 → v2.68.1 (3.30): Reliquarian DPS +3%, chaos max hit
18,358 → 9,662 (chaos resistance still capped: not yet explained);
Luminary effective HP +12%, physical max hit +12% (Flame Link's buff on the
mercenary isn't in its stats: see the Mercenary panel); Goratha's Chase
Setup unchanged.

### 3.11 Meta comparison with poe.ninja (added 2026-10-10)

- Find comparable characters on poe.ninja's build pages: same main skill and
  ascendancy (optionally a similar level).
- Aggregate what they use: share of characters per unique item, keystone,
  notable, support gem, cluster jewel, anoint, pantheon, flask.
- Diff against your build: popular choices you don't have ("78% use X").
- Rank those with PoB on **your** build (try an item §3.8, passive gains
  §3.1): popularity alone isn't advice, so each suggestion shows its real gain
  for you and is marked "popular and strong for you" or "popular, small gain
  for you".
- Top characters' PoB codes double as targets for §3.0 compare.
- Caveats shown in the UI: ladder data leans to rich, late-league
  characters; only public profiles are included.
- Data access: poe.ninja has no official API. Use the JSON its own pages
  load, cached per league for hours, low request rate, app identified in
  User-Agent; check its terms when building. If that isn't allowed or
  breaks, fall back to the user pasting poe.ninja character links/codes.

**Minion builds (session 7d, 2026-11-02):** when the main skill raises
minions, PoB calculates them in `output.Minion` (per minion) and the
player's CombinedDPS is 0. The engine now reports the build's CombinedDPS as
the minions' (per minion × PoB's active minion limit) wherever it returns
stats, with `MinionDPS`, `MinionCount` and `MinionDamage` = 1, so the passive,
item, gem, compare, audit and meta advice all rank minion builds by their
minions. A minion skill with nothing to calculate (Raise Spectre with no
spectre chosen: poe.ninja's ladder exports never say which spectre, and
neither does its character data) gets `MinionMissing` = 1 and a health
check warning to choose it in PoB. Not yet: minion defences (their life,
max hits), minion skills that aren't the main skill (auras, golems as
support), Animate Guardian, mercenaries.

**Built in session 7b (2026-11-02)** as the "Meta comparison" panel (with
§3.12 items 1–2): poe.ninja's ladder for your main skill and ascendancy
(skill alone when no one plays that ascendancy), decoded in
`src/core/ladder.ts` (protobuf search, NDIC names); popular choices (≥ 20%)
you lack: uniques (generic "Rare Boots" entries left out), passives (poe.ninja's
"keypassives" mixes keystones, ascendancy and timeless-jewel nodes, so they're
matched against all your allocated names, from the engine's `passives`),
the skill's support gems, anoints. Uniques are tried in your slots (engine
`upgrades`), passives through the passive advisor (within 4 points, path
included): "popular and strong for you" or "popular, small gain for you";
gems and anoints by popularity only. Top characters with poe.ninja's
figures and links for the Compare panel. Not yet (items 3, 4, 17, 19):
gear cost of a build, budget finder, unique variants, other ascendancies.
Live check: the search takes `&skills=<main skill>` (2026-11-02); the
dimension `supportgems-<skill>` holds the skill's own supports.

**poe.ninja's build data (checked 2026-10-12, undocumented; may change):**
- League snapshot: `https://poe.ninja/poe1/api/data/index-state` → `snapshotVersions[]`
  (`url`, `type` = `exp`, `version`).
- Ladder aggregate: `GET /poe1/api/builds/{version}/search?overview={url}&type=exp&class=Luminary`
  (`&sort=dps` / `ehp` changes the top 100 rows). Protobuf, no published
  schema: field 1 = total characters; field 2 = dimensions (`items`,
  `guardianitems`, `mercenaryclass`, `mercenaryitems`, `allgems`,
  `keypassives`, `anointed`, …) as `{name, entries[{index, count}]}`; field 6 =
  per-dictionary hashes; field 12 = the 100 listed rows (name, account,
  level, EHP, DPS columns). A level filter wasn't found: filter rows client-side.
- Names: `GET /poe1/api/builds/dictionary/{hash}` → "NDIC" v2 binary: 36-byte
  header (count at byte 12, sparse-index size at 28), 8 bytes per index entry,
  one length byte per name, then the names. A second hash per type ("NOVL")
  isn't needed.
- One character: `GET /poe1/api/builds/{version}/character?account=&name=&overview=&type=exp`
  → JSON with `pathOfBuildingExport` (a PoB code), `items`, `jewels`,
  `flasks`, `guardianItems`, `mercenary` (`build` = class, `level`, `items`),
  `keyStones`, `skills`.
- Decoder scripts used for the research are summarised in `docs/progress.md`
  (2026-10-12); the app version belongs in session 7b.

### 3.12 Ideas from the 2026-10-12 ladder research (owner's request)

Done by hand in a chat ("what do I need for a Luminary that clears The
Feared, 70 div?"); each is a feature the app could do itself:

1. **Ladder snapshot for a class/ascendancy** (session 7b): share of players
   per item, mercenary class, mercenary item, Animate Guardian item, gem,
   keystone, anoint; level cap and sort (DPS / EHP) as filters.
2. **Pull top ladder characters and calculate them honestly**: their PoB
   codes through the engine with session 3's settings (configured,
   conservative, uber) and max hits, side by side. Showed that ladder DPS can
   be mostly assumptions (one Luminary: 265M configured, 80M against an uber).
3. **Gear cost of any build**: price every unique of a PoB code on
   poe.ninja (rares: trade search link); lower bound when a variant is
   unknown (e.g. Mageblood flask count).
4. **Budget build finder**: "class, goal, budget N div" → ladder characters
   whose priced gear fits, ranked by uber DPS and lowest max hit.
5. **Content readiness**: a checklist for a named fight (e.g. The Feared,
   uber pinnacles) from the boss-mode numbers: uber DPS, max hit per damage
   type, resists, block / suppression. Thresholds need research per fight. Planned in §3.15.
6. **Compare my build to a ladder build** (session 7): what to change first,
   priced.
7. **Mercenary from the ladder** (session 10): the class and items that
   players of the same build use, since PoB can't calculate mercenaries.
8. **Foulborn uniques**: price them by mutated mod and try them with PoB's
   `foulbornMap` (skipped in v0.6.0; 556 listings in Allflame).
9. **Guides**: read a guide's PoB link (pobb.in, Maxroll planner) rather
   than its video; YouTube is only useful for the link in the description.

**Built in session 7c (2026-11-02), items 13, 15, 18, 20 as the "Build
audit" panel** (engine `audit`, `src/core/audit.ts`): the charges, buffs and
Killed Recently the config sets, each tried the other way, with what in the
build grants it (item, passive or gem text; on-kill sources and nothing at
all both read "not true against a lone boss"); the stance's alternatives with
their max hits, Blood Stance flagged on damage over time, Flesh and Stone
noted; each flask's worth (PoB's `toggleFlask`), what it protects against,
life flasks kept for skills that use their charges, uniques kept (PoB may
read them without counting them, e.g. Progenesis), the slot to spare (or "no
slot is free") and plain utility bases ranked for it (bases already worn
left out); and PoB's
blind spots: its own "exceeds in game limit" warnings, "deal damage faster",
The Writhing Jar, Aspect of Arakaali, life flask charge sustain, flask
uptime. Not yet: per-content flask sets, flask enchantments and quality,
aura suggestions with reservation, the ladder's life flask count.

Two PCOC Reliquarians compared the same day (3.7M vs 5.4M in PoB; the 5.0M
poe.ninja shows is poison alone) added these checks for session 7's build
comparison (item 6):

10. **Explain a DPS gap by swapping pieces**: put the other build's items in
    one slot at a time (and its tree, gems and config as wholes) into my
    build, and knock its pieces out of it one at a time; rank what each is
    worth. Swap coupled slots together (amulet + gloves carried the curses;
    all of the other build's gear made mine worse, −5%). Found: a level 20
    Despair gem instead of the gloves' level 1 (+21%), a body armour
    corrupted with +2 to socketed projectile gems (+18%).
11. **Name PoB's damage factors side by side**: damage per poison, stacks,
    duration, enemy damage-taken multiplier (`PoisonEffMult`), average hit,
    crit, speed, curse limit; say which one makes the gap.
12. **Compare in the skill part the build plays**: PCOC's "Life" part (life
    flask charges) roughly doubles DPS over "No Flask"; compare both builds
    in the same part.
13. **Flask checks**: PoB counts only the best life flask's recovery for
    PCOC (`LifeFlaskRecovery` is a max): a second or third life flask adds
    0% in PoB, only charge sustain it doesn't model, so say that rather
    than rank it. Try utility flasks from the other build in each flask
    slot (a Silver Flask instead of a mana flask: +12.5%) and flask quality
    (28% vs 24–26%: +1.9%).
14. **Which build for a named fight**: both builds in boss mode (uber DPS,
    effective HP, max hit per damage type) side by side, with a verdict
    (with item 5's thresholds when known). A build that kills 13% slower
    with 15–40% higher max hits wins The Feared.

Snakebite / Writhing Jar follow-up the same day (PCOC Pathfinders with
Snakebite: 19–24M uber DPS but 4–8k physical max hits; the 5 Snakebite
Reliquarians: 1.3–3.5M) added:

15. **Charge and condition audit** (session 7, or earlier as part of the
    honest DPS check): list each charge and condition the config turns on
    or off with its worth (the test build had Blood Rage but frenzy charges
    off: turning them on is +19%), and whether anything in the build makes
    it true against a single boss. On-kill sources (Blood Rage's frenzy
    charge) need something to kill: The Writhing Jar's worms (PoB can't
    model them; 7 of 20 PCOC Reliquarians run it, 0 of 515 Pathfinders).
    Say "turn this on in PoB" when the build has the source but the config
    is off, and "not true on a boss" when it hasn't.
    Stances too: Flesh and Stone switches stance itself (no Blood and Sand
    needed; 0% of PCOC builds run it). Sand Stance is defence only (test
    build: effective HP 72k → 90k, every max hit +24%); Blood Stance only
    adds physical damage taken by enemies, so flag Blood Stance on a build
    whose damage isn't physical hits (poison, DoT). When suggesting an
    aura instead (Grace, Determination), check it fits the reservation
    (both left the test build at −82 mana) and compare max hits, not
    only effective HP.
16. **What an item carries before you replace it**: curses granted (Asenath's
    Despair and Temporal Chains), socketed gem levels (+2 auras, +2
    projectile gems), granted skills; shown next to the PoB result, so a
    "−29%" for swapping gloves is explained.
17. **Variants of a unique**: try the plain roll and the notable implicit or
    corruption variants (Snakebite plain −29%, with "+1 max frenzy" and
    "Enfeeble on hit" eldritch implicits +13% boss DPS; Cloak of Flame
    corrupted with +2 projectile gems +18%), and say which variant to buy.
    Needs prices per variant (rare/corrupted: trade search link).
18. **Flask set planner**: rank the whole flask set, not one flask at a
    time, and say what each flask is for (damage, defence, an immunity,
    charge sustain) so nothing needed is swapped out:
    - **Life flask count is sustain, not damage.** PoB counts only the best
      life flask (a second adds +0.6% for PCOC), but skills that use life
      flask charges (PCOC "can consume charges from a Life flask") need
      several to keep going, and PoB doesn't model charges. Keep the
      ladder's count for the same skill and ascendancy: all 6 PCOC
      Reliquarians run 2–4 life flasks; 4 of 6 Snakebite Pathfinders run
      one (their ascendancy refills charges). Never offer to replace a
      life flask below that count.
    - **Which slot is free**: the flask the build needs least (the test
      build's mana flask), with what it gave (mana sustain, ignite
      immunity) shown as the cost.
    - **What to put there**, ranked: Silver +11.8% vs Sulphur +11.3% with
      25% increased effect (+9.4% / +9.1% plain). Near-ties are broken by
      side effects PoB doesn't count: speed flasks (Silver, Onslaught)
      make a charge-using skill throw more often and drain life flasks
      faster; flat damage (Sulphur) doesn't. Say so rather than rank by
      PoB alone.
    - **Per content**: a maps set and a boss set when they differ (Sulphur
      in maps; The Writhing Jar against a single boss when on-kill charges
      matter, item 15).
    - **Suffixes that must move along**: shock immunity when
      cold/lightning resists are negative; ignite and bleed immunity.
    - **Quality**: 28% vs 24–26% life flasks +1.9% for PCOC.
    - **Enchantments** (one per flask; PoB's list is
      `Data/EnchantmentFlask.lua`): Enkindling (stat, "Gains no Charges
      during Effect") or Instilling (automatic use). PoB counts flasks as
      always on, so it overrates Enkindling's "60–70% increased effect":
      on the test build's Sulphur Flask +17.2% in PoB vs +11.3% with any
      Instilling, but the flask can't refill while active, so it pays
      only above about two-thirds uptime (17.2% × uptime vs 11.3%). Show
      the break-even uptime next to it, and default to Instilling: "Used
      when Charges reach full", or "Reused at the end of this Flask's
      effect" when the build gains charges fast enough (e.g. flask
      charges on crit). The same hidden cost as speed flasks draining
      life flask charges: PoB's number leaves out uptime.
19. **Same skill, other ascendancies**: from the ladder (item 1), each
    ascendancy's typical gear and its honest numbers side by side (uber DPS,
    max hits, block, cost of the core uniques: Svalinn ~33 div), so "should
    I switch to Pathfinder?" has an answer with a price.
20. **PoB limits flagged next to the numbers**: the damage over time cap
    (~35.8M per type; every top Snakebite Pathfinder sits at it, so their
    real DPS is higher), and things PoB doesn't model (Writhing Worms,
    flask charge sustain, mercenaries, Aspect of Arakaali: PoB
    has no data for it, so it shows 0%), so a comparison isn't read as
    exact. Also explain PoB results that look wrong but aren't: "poisons
    deal damage X% faster" adds 0% to PoB's DPS (the same total over a
    shorter time, fewer stacks); it only makes damage arrive sooner, so
    it's the implicit to trade away first.

## 4. Data sources and game rules

GGG's rule of thumb for third-party tools:

- **Allowed:** reading `Client.txt`, reading item text the player copied,
  GGG's official APIs, public sites like poe.ninja.
- **Banned:** reading game memory, sending input to the game (macros,
  automation).
- **Avoided:** reading the screen with OCR.

| Source | Used for | Notes |
|---|---|---|
| PoB code / XML | The build | No login. Code = zlib-compressed XML in URL-safe base64 (`src/core/buildCode.ts`) |
| Path of Building Community | All calculations | Open source; check its licence allows bundling (session 1) |
| poe.ninja | Prices (currency, uniques, gems), leagues, popular builds; API at `https://poe.ninja/poe1/api/` | No official API: cache (≥ 15 min), low request rate, identify the app in User-Agent |
| Official trade site API | Rare item prices | Reading search results needs GGG's OAuth login with the `account:trade` scope (as PoB's trader does, 2026); search links work logged out. The league list also refuses logged-out requests |
| GGG OAuth API | Characters, stash (§3.5) | **Requires registering the app with GGG, reviewed by hand. Apply well before session 6.** Desktop apps use the public-client flow with PKCE |
| poe.ninja (PoE2) | Leagues, currency, uniques, lineage supports: `https://poe.ninja/poe2/api/economy/` | Documented at `poe.ninja/docs/api`: economy pages only, no builds. It asks desktop apps to go through their own backend; the app has none, so it calls directly with the same 15 min cache |
| `Client.txt` | Runs (§3.4) | Local file, read only |

**Session cookie for the owner's own account (owner's decision, 2026-11-03,
replacing the 2026-10-10 rule below for this use):** the app is used
personally, locally, on the owner's account, and GGG isn't registering new
OAuth applications ("We are currently unable to process new applications",
developer docs, 2026-11-03). So §3.5 reads the account with the owner's
POESESSID, as older stash tools did: kept only in Windows Credential Manager
(Rust `account.rs`, `keyring`), never readable by the web page, never logged
or committed, sent only to `www.pathofexile.com/character-window/`
(`get-account-name`, `get-characters`, `get-items`, `get-stash-items`), at
most one request per 2.1 s and within GGG's rate-limit headers (stash reads,
2026-11-03: 30 a minute, 90 per 30 minutes, 180 per 2 hours). Logging out of
the website ends the cookie; the app then asks for it again. The OAuth flow
(public client, PKCE, 127.0.0.1 redirect) stays the way for anyone else, once
GGG registers apps again.

**No passwords, no session cookies (decided 2026-10-10).** The app never asks
for the GGG password or the `POESESSID` cookie: logging in on the user's behalf
breaks GGG's terms and risks the account, and the cookie gives full account
access. What works without them:

- Trade search and prices: the trade site's search works logged out.
- Characters: PoB-style import by account name when the profile's Characters
  tab is public.
- Stash value (§3.5) is the only part that needs the official OAuth login.
  If GGG doesn't approve the app, §3.5 falls back to the run tracker plus
  manual price checks, and the rest of the app is unaffected.

Never commit account tokens, session IDs or a real `Client.txt`. Test
fixtures are made-up builds and synthetic log lines.

## 5. Stack and architecture

- Tauri 2, React + TypeScript + Vite, npm; SQLite later (run history,
  price cache) via the Tauri SQL plugin; tokens in Windows Credential Manager.
- `src/core/` — pure TypeScript: PoB code handling, candidate generation,
  ranking, log parsing, run detection. Fully unit tested.
- `src/ui/` — React screens.
- `src-tauri/` — Rust: runs the PoB engine, file tailing, clipboard watch,
  credential store.

### 5.1 PoB engine (built in session 1)

- `src-tauri/pob-engine/`: a Rust crate that embeds LuaJIT (`mlua`, vendored)
  and runs PoB's own `HeadlessWrapper.lua` on a dedicated thread. One engine
  for the app's life (startup ~3 s, a build ~1 s); requests queue to it.
- Glue (`pob-engine/lua/engine.lua`): resolves PoB's relative file paths
  against its folder (the app's working directory is untouched), provides
  `arg`, captures PoB's console output, and keeps real zlib `Inflate`/`Deflate`
  (Rust, `flate2`) in place of the wrapper's stubs. Without them timeless
  jewel data silently fails to load and defences come out wrong.
- `lua-utf8` (MIT, vendored C) is compiled into the binary.
- The LuaJIT version matters: PoB uses syntax (`+=`, `?.`, `continue`) that needs
  a 2026 LuaJIT, which `mlua` 0.12 vendors.
- PoE1 and PoE2 builds each have their own engine (§3.18), started when the first
  build of that game is opened.
- PoB is MIT-licensed. `scripts/fetch-pob.sh` downloads the versions pinned in
  `src-tauri/pob-version.txt` (PoE1) and `src-tauri/pob2-version.txt` (PoE2) and keeps only what the engine needs (~210 MB:
  sources, data, the current tree without images). The installer bundles it
  as a resource; CI caches it.
- Checked: on the reference build the engine reproduces PoB's numbers exactly
  (DPS, EHP, life, max hits); a test checks a made-up build against PoB's
  standard headless run.
- Builds must use the current tree version (only it is bundled).
- Later: download newer PoB releases at runtime so a league patch needs no
  app release.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Headless PoB needs more native glue on Windows than expected | Session 1 is a spike with a clear done-when; fallback: point the app at the user's installed PoB folder for data and modules |
| GGG OAuth approval slow or refused | Earnings (§3.5) is late in the plan; apply early. Run tracker works without it |
| poe.ninja changes or blocks its endpoints | Cache; pricing behind one interface so a source can be swapped |
| Trade API rate limits | Sample few rares; prefer poe.ninja; cache results per league |
| Advice that is "correct" by numbers but bad in play (e.g. drops resists) | Balanced goal with hard floors (resist cap, life); user feedback after each session |
| League mechanics change every 3–4 months | Mechanics via PoB updates and per-league research, not hard-coded |

## 7. Delivery plan

One session = one row. Each ends with a pushed build you can install from CI.

| # | Session goal | Done when |
|---|---|---|
| 0 | Planning + foundations: this doc, Tauri app, CI Windows installer, PoB code reader | You install the app and it shows your build's class and level |
| 1 | PoB engine (§5.1) inside the app on Windows; saved builds (§3.0) | The app shows your build's DPS, life and EHP matching PoB |
| 2 | Build health check (§3.7) + try an item (§3.8) | Your build's warnings make sense; pasting an item shows its stat changes and new warnings |
| 3 | Honest DPS and boss check; rank support gems, pantheon, flasks (§3.9) | Configured vs conservative vs boss DPS side by side; best support swap found |
| 4 | Passive advisor (§3.1) | Top 10 next passives with gain per point; you'd take most of them |
| 5 | Item upgrade advisor (§3.2) with poe.ninja prices; Bossing goal | Per-slot buys ranked by gain per chaos, with trade links; also ranked for bossing |
| 6 | Item check from the game clipboard (§3.3); max-hit drawback check (below) | Copy an item in game → upgrade or not, for your build; an item that cuts a max hit is flagged |
| 7a | Compare to a target build / guide, incl. guide stages (§3.0) + build links; the gap explained piece by piece (§3.12 items 10–12, 14, 16) | Paste a guide's code or link → ordered list of what to change first, the DPS gap split into config, tree, gems and each gear slot, what each replaced item carries, and a verdict for an uber boss fight |
| 7c | Build audit (§3.12 items 13, 15, 18, 20): charges, conditions and stances; flask set planner; PoB limits flagged | Your build: "turn this on in PoB" / "not true on a boss" with each one's worth; a ranked flask set per content; PoB's blind spots shown next to the numbers |
| 7b | Meta comparison with poe.ninja (§3.11, §3.12 items 1–4, 17, 19) | For your build: popular items/passives you lack, ranked by real gain |
| 8 | Run tracker (§3.4) | Maps per hour and deaths from a real play session |
| 9 | Earnings and farming advisor (§3.5); needs GGG OAuth approval | Currency per hour per strategy from your own play |
| 10 | League mechanics for 3.30 (§3.13, §3.6): the Wickerman first (v0.14.0), then Fates (v0.16.0), then mercenaries (v0.17.0) | Your body parts ranked on your build; a copied body part says whether to attach it; every Fate judged on your build; what your Link skills give your mercenary |
| 7d | Minion builds (built 2026-11-02) (spectres, golems, Animate Guardian…): PoB puts their damage in the minion's output (`output.Minion`), so every advisor sees DPS 0 and ranks by effective HP only (found 2026-11-02 on a level 100 spectre Necromancer from the ladder) | A spectre build's passives, items, item check, comparison and audit are ranked by its minions' DPS |
| 11 | Next, once Path of Building's 3.30 update is out: update PoB (`src-tauri/pob-version.txt`), then build tiers and the main skill (§3.14): tier picker, progression table, compare by tier, main skill picker, Full DPS, Righteous Fire margin warning, mana check (built 2026-11-18 as v0.15.0) | The streamer test build shows all five tiers with its real Fireball of Radiation; your builds pick a tier and a main skill; an auto-cast main skill is ranked by its own DPS; the test build's audit shows its Righteous Fire margin and which map mods would make it burn faster than it regenerates |
| 12 | Endgame readiness check (§3.15, built 2026-11-28 as v0.19.0): a verdict per content from boss DPS, mapping damage per cast (DPS × debuff duration), max hits and self-damage margin; thresholds per league as data; map check from a copied map | Goratha's live build reads T16 ready, pinnacle slow, uber not ready, each with its deciding numbers; copying a "cannot regenerate" map says skip for a Righteous Fire build |
| 13 | Dead passives and respec plan (§3.1), dead supports and cross-skill effects PoB doesn't count (§3.9), and the mana reservation check for every skill (§3.14 item 8) (built 2026-11-29 as v0.20.0): allocated points and support gems that change nothing, why, and what to use instead; every skill castable with the mana left | The level 91 test build lists Dreamer, Dynamo, Endurance and Potency of Will as dead (with the masteries Dreamer and Dynamo hold), keeps Expertise for dexterity, its respec plan matches the hand-made one (Acrimony, shield block cluster), and Combustion with Storm Brand is dead with Pact of Beidat suggested for the socket; Goratha's live build shows every skill paid in life and says a new Pact must go in a Lifetap group |
| 14 | Atlas tree advisor (§3.16, first version built 2026-12-02 as v0.21.0): plans by goal and stage (progression, gear, currency, challenges) as sourced data, matched to the build's readiness and content fit, measured with the run tracker | For the owner's Righteous Fire build: a progression plan for the first 20 / 60 / 150 points and a farming plan that favours content where monsters come to you, each with its source and date |
| later | Patch impact (§3.10, built 2026-11-18 as v0.18.0); Foulborn uniques (§3.12); PoE2 (§3.18, built 2026-12-25 as v0.22.0) and its missing panels; Claude explanations | — |

## 8. Open questions

- Which build to use as the reference for checking numbers in sessions 1–2
  (your current character's PoB code)?
- Overlay vs normal window for the item check (overlays need the game in
  windowed fullscreen).
- When to apply for GGG OAuth (suggest: after session 2, once the app is real).
