Made-up responses shaped like the real services, for tests (tests never call
the network). Names are real game items; prices and counts are invented.

Shapes checked against the live API on 2026-10-10 (`https://poe.ninja/poe1/api/`).

- `ninja-index-state.json`: `data/index-state` (leagues; `snapshotVersions`, the
  ladders, shaped like the live response on 2026-11-02).
- `ninja-gems.json`: `economy/stash/current/item/overview?type=SkillGem`.
- `ninja-uniques.json`: the same with `type=UniqueArmour` (and alike).
- `ninja-currency.json`: `economy/stash/current/currency/overview?type=Currency`.
- `client-log.txt`: lines shaped like the game's `logs/Client.txt` (made up:
  characters, times and seeds are invented; never commit a real log).
- `ninja-exchange-currency.json`: `economy/exchange/current/overview` (lines with
  ids and chaos values, joined to items by id; shape checked live 2026-11-03).
- `stash-tabs.json`, `stash-items.json`: pathofexile.com's
  `character-window/get-stash-items` (tab list; one tab's items), made up.
- `ninja-poe2-*.json`: poe.ninja's PoE2 economy, shaped after its own API page
  (https://poe.ninja/docs/api, read 2026-12-25; not yet compared with a live
  response): `economy/leagues`, `economy/exchange/current/overview`
  (`Currency`, `LineageSupportGems`) and `economy/stash/current/item/overview`.
- `client-log-poe2.txt`: PoE2 log lines, made up as above. The area generation
  line's shape is from a player's log on the official forum; the `[SCENE]` line's
  is from community tools and not yet confirmed on a real log.
- `client-log-poe2-campaign.txt`: the same for the campaign (Act 3), made up;
  the shapes are those community tools report from real 1.0 logs.
